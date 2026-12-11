// ============================================================
// Données de l'appli : "d'abord sur le téléphone, ensuite sur Supabase"
//
// Principe :
//  1. Chaque action (vente, produit, client) est enregistrée tout de suite
//     sur le téléphone ET ajoutée à une file d'attente.
//  2. Dès que le réseau est là, la file est envoyée à Supabase, dans l'ordre.
//  3. Quand tout est envoyé, on recharge les données depuis Supabase.
//
// Chaque élément reçoit un identifiant créé sur le téléphone : si un envoi
// est répété (coupure réseau), il ne crée jamais de doublon.
// ============================================================
window.Donnees = (function () {
  'use strict';

  const U = window.Outils;
  const LIMITE_PRODUITS = 30;
  const LIMITE_CLIENTS = 20;

  let sb = null;
  let boutiqueId = function () { return null; };
  let plan = function () { return 'gratuit'; };
  let enCours = false;
  let compteurs = { enAttente: 0, erreurs: [] };
  const abonnes = [];

  function configurer(options) {
    sb = options.sb;
    boutiqueId = options.boutiqueId;
    plan = options.plan;
  }

  // Les écrans s'abonnent pour savoir quand quelque chose change.
  // type = 'etat' (file d'attente) ou 'donnees' (données rechargées depuis Supabase)
  function surChangement(fn) { abonnes.push(fn); }
  function emettre(type) {
    abonnes.forEach(function (fn) {
      try { fn(type); } catch (e) { /* un écran en panne ne bloque pas les autres */ }
    });
  }

  function etat() {
    return { enAttente: compteurs.enAttente, erreurs: compteurs.erreurs, enCours: enCours };
  }

  async function majCompteurs() {
    const file = await Local.tous('file');
    compteurs = {
      enAttente: file.filter(function (o) { return !o.erreur; }).length,
      erreurs: file.filter(function (o) { return o.erreur; }).sort(function (a, b) { return a.n - b.n; })
    };
    emettre('etat');
  }

  // Si un autre compte utilise le même téléphone, on repart de zéro
  async function pourUtilisateur(userId) {
    if (U.lire('proprietaire_local') !== userId) {
      await Local.viderTout();
      U.ecrire('proprietaire_local', userId);
    }
    await majCompteurs();
  }

  async function viderTout() {
    await Local.viderTout();
    U.effacer('proprietaire_local');
    await majCompteurs();
  }

  // ---------- Lecture (toujours depuis le téléphone) ----------
  async function produits() {
    const l = await Local.tous('produits');
    return l.sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
  }
  async function clients() {
    const l = await Local.tous('clients');
    return l.sort(function (a, b) { return a.nom.localeCompare(b.nom, 'fr'); });
  }

  function exigerBoutique() {
    const id = boutiqueId();
    if (!id) throw new Error('Boutique introuvable : connecte-toi une première fois avec internet.');
    return id;
  }

  // ---------- Écriture (téléphone + file d'attente) ----------
  async function creerProduit(c) {
    const bid = exigerBoutique();
    const existants = await Local.tous('produits');
    if (plan() === 'gratuit' && existants.length >= LIMITE_PRODUITS) {
      throw new Error('Limite du plan gratuit atteinte : ' + LIMITE_PRODUITS + ' produits. Passe au plan Pro dans l\'onglet Compte.');
    }
    const serveur = {
      id: U.uuid(), boutique_id: bid, nom: c.nom, prix_vente: c.prix_vente,
      quantite: c.quantite, seuil_alerte: c.seuil_alerte, photo: c.photo || null
    };
    const local = Object.assign({ created_at: new Date().toISOString() }, serveur);
    await Local.transaction(['produits', 'file'], async function (s) {
      s.produits.put(local);
      s.file.add({ type: 'produit_creer', payload: serveur, creeLe: Date.now() });
    });
    declencher();
    return local;
  }

  async function modifierProduit(id, patch) {
    if (!Object.keys(patch).length) return;
    await Local.transaction(['produits', 'file'], async function (s, req) {
      const p = await req(s.produits.get(id));
      if (p) s.produits.put(Object.assign({}, p, patch));
      s.file.add({ type: 'produit_modifier', payload: { id: id, patch: patch }, creeLe: Date.now() });
    });
    declencher();
  }

  async function creerClient(c) {
    const bid = exigerBoutique();
    const existants = await Local.tous('clients');
    if (plan() === 'gratuit' && existants.length >= LIMITE_CLIENTS) {
      throw new Error('Limite du plan gratuit atteinte : ' + LIMITE_CLIENTS + ' clients. Passe au plan Pro dans l\'onglet Compte.');
    }
    const serveur = { id: U.uuid(), boutique_id: bid, nom: c.nom, telephone: c.telephone || null };
    const local = Object.assign({ solde_du: 0, created_at: new Date().toISOString() }, serveur);
    await Local.transaction(['clients', 'file'], async function (s) {
      s.clients.put(local);
      s.file.add({ type: 'client_creer', payload: serveur, creeLe: Date.now() });
    });
    declencher();
    return local;
  }

  // lignes : [{ produit_id, quantite, prix_unitaire }]
  async function enregistrerVente(v) {
    const bid = exigerBoutique();
    if (!v.lignes || !v.lignes.length) throw new Error('Ajoute au moins un article.');

    const total = v.lignes.reduce(function (s, l) { return s + l.quantite * l.prix_unitaire; }, 0);
    const montantPaye = Math.min(Math.max(0, v.montant_paye), total);
    const reste = total - montantPaye;
    if (reste > 0 && !v.client_id) throw new Error('Choisis un client pour une vente à crédit.');

    const vente = {
      id: U.uuid(),
      boutique_id: bid,
      client_id: v.client_id || null,
      total: total,
      montant_paye: montantPaye,
      mode: v.mode,
      date_vente: new Date().toISOString(),
      lignes: v.lignes.map(function (l) {
        return { id: U.uuid(), produit_id: l.produit_id, quantite: l.quantite, prix_unitaire: l.prix_unitaire };
      })
    };

    await Local.transaction(['produits', 'clients', 'file'], async function (s, req) {
      for (const l of vente.lignes) {
        const p = await req(s.produits.get(l.produit_id));
        if (p) { p.quantite -= l.quantite; s.produits.put(p); }
      }
      if (vente.client_id && reste > 0) {
        const c = await req(s.clients.get(vente.client_id));
        if (c) { c.solde_du = (c.solde_du || 0) + reste; s.clients.put(c); }
      }
      s.file.add({ type: 'vente', payload: vente, creeLe: Date.now() });
    });
    declencher();
    return vente;
  }

  async function modifierClient(id, patch) {
    if (!Object.keys(patch).length) return;
    await Local.transaction(['clients', 'file'], async function (s, req) {
      const c = await req(s.clients.get(id));
      if (c) s.clients.put(Object.assign({}, c, patch));
      s.file.add({ type: 'client_modifier', payload: { id: id, patch: patch }, creeLe: Date.now() });
    });
    declencher();
  }

  // Un client rembourse une partie (ou la totalité) de sa dette
  async function enregistrerRemboursement(r) {
    const bid = exigerBoutique();
    const montant = Number(r.montant);
    if (!Number.isInteger(montant) || montant <= 0) throw new Error('Indique un montant valide.');
    const rembours = {
      id: U.uuid(), boutique_id: bid, client_id: r.client_id,
      montant: montant, date_paiement: new Date().toISOString()
    };
    await Local.transaction(['clients', 'file'], async function (s, req) {
      const c = await req(s.clients.get(r.client_id));
      if (!c) throw new Error('Client introuvable.');
      if (montant > (c.solde_du || 0)) {
        throw new Error('Le montant dépasse la dette (' + U.fcfa(c.solde_du || 0) + ').');
      }
      c.solde_du -= montant;
      s.clients.put(c);
      s.file.add({ type: 'remboursement', payload: rembours, creeLe: Date.now() });
    });
    declencher();
    return rembours;
  }

  async function clientParId(id) {
    const liste = await Local.tous('clients');
    return liste.find(function (c) { return c.id === id; }) || null;
  }

  // Historique d'un client : crédits et remboursements (déjà reçus + en attente d'envoi)
  async function historiqueClient(clientId) {
    const r = await Promise.all([Local.tous('ventes'), Local.tous('remboursements'), Local.tous('file')]);
    const items = [];
    r[0].forEach(function (v) {
      if (v.client_id === clientId && v.total > v.montant_paye) {
        items.push({ type: 'vente', date: v.date_vente, montant: v.total - v.montant_paye, total: v.total, verse: v.montant_paye, enAttente: false });
      }
    });
    r[1].forEach(function (p) {
      if (p.client_id === clientId) {
        items.push({ type: 'remboursement', date: p.date_paiement, montant: p.montant, enAttente: false });
      }
    });
    r[2].forEach(function (op) {
      if (op.erreur) return;
      const p = op.payload;
      if (op.type === 'vente' && p.client_id === clientId && p.total > p.montant_paye) {
        items.push({ type: 'vente', date: p.date_vente, montant: p.total - p.montant_paye, total: p.total, verse: p.montant_paye, enAttente: true });
      }
      if (op.type === 'remboursement' && p.client_id === clientId) {
        items.push({ type: 'remboursement', date: p.date_paiement, montant: p.montant, enAttente: true });
      }
    });
    return items.sort(function (a, b) { return new Date(b.date) - new Date(a.date); });
  }

  // ---------- Envoi vers Supabase ----------
  function envoyer(op) {
    switch (op.type) {
      case 'produit_creer':
        return sb.from('produits').insert(op.payload);
      case 'produit_modifier':
        return sb.from('produits').update(op.payload.patch).eq('id', op.payload.id);
      case 'client_creer':
        return sb.from('clients').insert(op.payload);
      case 'client_modifier':
        return sb.from('clients').update(op.payload.patch).eq('id', op.payload.id);
      case 'remboursement':
        return sb.from('remboursements').insert(op.payload);
      case 'vente':
        return sb.rpc('enregistrer_vente', { p: op.payload });
      default:
        return { error: { message: 'Opération inconnue' } };
    }
  }

  function messageErreur(err) {
    if (err && err.code === 'PGRST202') {
      return "La fonction enregistrer_vente n'existe pas dans Supabase : exécute le fichier etape2.sql.";
    }
    if (err && err.code === '42501') {
      return 'Accès refusé par Supabase (droits ou sécurité de la boutique).';
    }
    return (err && err.message) || 'Refusé par le serveur';
  }

  async function declencher() {
    try { await majCompteurs(); } catch (e) { /* rien */ }
    vider();
  }

  async function vider() {
    if (enCours || !sb || !navigator.onLine) return;
    enCours = true;
    emettre('etat');
    try {
      const file = (await Local.tous('file')).sort(function (a, b) { return a.n - b.n; });
      for (const op of file) {
        if (op.erreur) continue;
        let res;
        try { res = await envoyer(op); } catch (e) { res = { error: { message: String((e && e.message) || e) } }; }
        const err = res && res.error;
        // Réussi, ou déjà reçu lors d'un envoi précédent (doublon) : on l'enlève de la file
        if (!err || err.code === '23505') { await Local.supprimer('file', op.n); continue; }
        // Réseau coupé : on s'arrête, on réessaiera plus tard
        if (U.estErreurReseau(err)) break;
        // Refusé par le serveur : on le marque, il ne bloque pas les suivants
        op.erreur = messageErreur(err);
        await Local.mettre('file', op);
      }
      const restant = (await Local.tous('file')).filter(function (o) { return !o.erreur; });
      if (restant.length === 0) await tirer();
    } catch (e) {
      /* on réessaiera */
    } finally {
      enCours = false;
      await majCompteurs();
    }
  }

  // Recharge produits et clients depuis Supabase (seulement si rien n'est en attente)
  async function tirer() {
    const r = await Promise.all([
      sb.from('produits').select('*').order('nom'),
      sb.from('clients').select('*').order('nom'),
      sb.from('ventes').select('id,client_id,total,montant_paye,mode,date_vente')
        .not('client_id', 'is', null).order('date_vente', { ascending: false }).limit(300),
      sb.from('remboursements').select('*').order('date_paiement', { ascending: false }).limit(300)
    ]);
    if (r[0].error || r[1].error) return;
    const enAttente = (await Local.tous('file')).filter(function (o) { return !o.erreur; });
    if (enAttente.length) return; // une action vient d'être faite : on ne l'écrase pas
    await Local.remplacer('produits', r[0].data || []);
    await Local.remplacer('clients', r[1].data || []);
    // L'historique est un confort : s'il ne charge pas, le reste fonctionne quand même
    if (!r[2].error) await Local.remplacer('ventes', r[2].data || []);
    if (!r[3].error) await Local.remplacer('remboursements', r[3].data || []);
    emettre('donnees');
  }

  async function reessayer() {
    const file = await Local.tous('file');
    for (const op of file) {
      if (op.erreur) { delete op.erreur; await Local.mettre('file', op); }
    }
    await majCompteurs();
    vider();
  }

  async function abandonner() {
    const file = await Local.tous('file');
    for (const op of file) {
      if (op.erreur) await Local.supprimer('file', op.n);
    }
    await majCompteurs();
    vider();
  }

  return {
    configurer: configurer, surChangement: surChangement, etat: etat,
    pourUtilisateur: pourUtilisateur, viderTout: viderTout,
    produits: produits, clients: clients,
    creerProduit: creerProduit, modifierProduit: modifierProduit,
    creerClient: creerClient, modifierClient: modifierClient, enregistrerVente: enregistrerVente,
    enregistrerRemboursement: enregistrerRemboursement, historiqueClient: historiqueClient,
    client: clientParId,
    synchroniser: vider, reessayer: reessayer, abandonner: abandonner
  };
})();
