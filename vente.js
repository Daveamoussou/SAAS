// ============================================================
// Écran Vente : panier, paiement comptant ou à crédit, nouveau client
// Le panier est gardé en mémoire : on peut changer d'onglet sans le perdre.
// ============================================================
(function () {
  'use strict';

  const U = window.Outils;
  const $ = U.$;
  const h = U.h;
  const fcfa = U.fcfa;
  window.Vues = window.Vues || {};

  const panier = { qty: {}, mode: 'comptant', clientId: '', verse: 0 };
  let cont = null;
  let produits = [];
  let clients = [];
  let refs = {};

  function total() {
    return produits.reduce(function (s, p) { return s + p.prix_vente * (panier.qty[p.id] || 0); }, 0);
  }
  function nbArticles() {
    return produits.reduce(function (s, p) { return s + (panier.qty[p.id] || 0); }, 0);
  }

  function erreur(message) {
    if (!refs.erreur) return;
    refs.erreur.textContent = message || '';
    refs.erreur.hidden = !message;
  }

  // ---------- Construction de l'écran ----------
  function ligneProduit(p) {
    const qte = h('span', { class: 'qte', 'aria-live': 'polite', texte: String(panier.qty[p.id] || 0) });
    const sous = h('span', { class: 'produit-sous', texte: fcfa(p.prix_vente) + ' · stock ' + p.quantite });
    const ligne = h('div', { class: 'produit', 'data-nom': p.nom.toLowerCase() }, [
      U.vignette(p),
      h('div', { class: 'produit-texte' }, [h('span', { class: 'produit-nom', texte: p.nom }), sous]),
      h('div', { class: 'compteur' }, [
        h('button', { type: 'button', class: 'btn-qty', 'aria-label': 'Retirer un ' + p.nom, texte: '−', onclick: function () { changer(p.id, -1); } }),
        qte,
        h('button', { type: 'button', class: 'btn-qty btn-qty-plus', 'aria-label': 'Ajouter un ' + p.nom, texte: '+', onclick: function () { changer(p.id, 1); } })
      ])
    ]);
    refs.lignes[p.id] = { ligne: ligne, qte: qte, sous: sous };
    return ligne;
  }

  function dessiner() {
    refs = { lignes: {} };

    refs.recherche = h('input', {
      type: 'search', class: 'recherche', placeholder: 'Rechercher un produit',
      'aria-label': 'Rechercher un produit', oninput: filtrer
    });

    const liste = h('div', { class: 'liste' }, produits.length
      ? produits.map(ligneProduit)
      : [h('p', { class: 'bientot', texte: "Aucun produit pour l'instant. Ajoute d'abord tes produits dans l'onglet Stock." })]);

    refs.bComptant = h('button', { type: 'button', texte: 'Payé comptant', onclick: function () { choisirMode('comptant'); } });
    refs.bCredit = h('button', { type: 'button', texte: 'À crédit', onclick: function () { choisirMode('credit'); } });

    refs.client = h('select', { id: 'vente-client', onchange: function () { panier.clientId = refs.client.value; } });
    refs.verse = h('input', {
      id: 'vente-verse', type: 'number', inputmode: 'numeric', min: '0', placeholder: '0',
      oninput: function () {
        let v = Math.max(0, parseInt(refs.verse.value, 10) || 0);
        const t = total();
        if (v > t) { v = t; refs.verse.value = String(v); }
        panier.verse = v;
        majTotaux();
      }
    });
    refs.reste = h('span', { class: 'reste-valeur' });
    refs.credit = h('div', { class: 'panel-credit', hidden: true }, [
      h('div', { class: 'champ' }, [
        h('label', { for: 'vente-client', texte: 'Client' }),
        refs.client
      ]),
      h('button', { type: 'button', class: 'btn-discret', texte: '+ Nouveau client', onclick: ouvrirClient }),
      h('div', { class: 'ligne-champ' }, [
        h('label', { for: 'vente-verse', texte: 'Montant versé' }),
        refs.verse
      ]),
      h('div', { class: 'ligne-reste' }, [h('span', { texte: 'Reste à crédit' }), refs.reste])
    ]);

    refs.erreur = h('p', { class: 'erreur', role: 'alert', hidden: true });
    refs.nb = h('span', { class: 'barre-nb' });
    refs.total = h('strong', { class: 'barre-total' });
    refs.bouton = h('button', { type: 'button', class: 'btn', texte: 'Enregistrer la vente', onclick: enregistrer });

    cont.replaceChildren(
      h('h2', { class: 'titre-vue', texte: 'Nouvelle vente' }),
      refs.recherche,
      liste,
      h('div', { class: 'bloc-paiement' }, [
        h('div', { class: 'onglets' }, [refs.bComptant, refs.bCredit]),
        refs.credit
      ]),
      refs.erreur,
      h('div', { class: 'barre-vente' }, [
        h('div', { class: 'barre-ligne' }, [refs.nb, refs.total]),
        refs.bouton
      ])
    );

    remplirClients();
    majTotaux();
  }

  function remplirClients(selection) {
    const sel = refs.client;
    sel.replaceChildren(h('option', { value: '', texte: 'Choisir un client…' }));
    clients.forEach(function (c) {
      sel.append(h('option', {
        value: c.id,
        texte: c.nom + (c.solde_du > 0 ? ' — doit ' + fcfa(c.solde_du) : '')
      }));
    });
    sel.value = selection || panier.clientId || '';
    panier.clientId = sel.value;
  }

  // ---------- Mises à jour de l'affichage ----------
  function filtrer() {
    const q = refs.recherche.value.trim().toLowerCase();
    produits.forEach(function (p) {
      const r = refs.lignes[p.id];
      if (r) r.ligne.hidden = q !== '' && p.nom.toLowerCase().indexOf(q) < 0;
    });
  }

  function changer(id, delta) {
    panier.qty[id] = Math.max(0, (panier.qty[id] || 0) + delta);
    erreur('');
    majTotaux();
  }

  function choisirMode(mode) {
    panier.mode = mode;
    erreur('');
    majTotaux();
    // Montre le panneau crédit (client, montant versé) sans que l'utilisateur ait à défiler
    if (mode === 'credit') refs.credit.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function majTotaux() {
    const t = total();
    const n = nbArticles();
    const credit = panier.mode === 'credit';

    produits.forEach(function (p) {
      const r = refs.lignes[p.id];
      if (!r) return;
      const q = panier.qty[p.id] || 0;
      r.qte.textContent = String(q);
      r.ligne.classList.toggle('actif', q > 0);
      r.sous.classList.toggle('alerte', q > p.quantite);
    });

    refs.nb.textContent = n + (n > 1 ? ' articles' : ' article');
    refs.total.textContent = fcfa(t);
    refs.bComptant.setAttribute('aria-pressed', String(!credit));
    refs.bCredit.setAttribute('aria-pressed', String(credit));
    refs.credit.hidden = !credit;

    if (credit) {
      if (panier.verse > t) panier.verse = t;
      if (document.activeElement !== refs.verse) refs.verse.value = panier.verse ? String(panier.verse) : '';
      refs.reste.textContent = fcfa(t - panier.verse);
    }
    refs.bouton.disabled = n === 0;
  }

  // ---------- Enregistrement ----------
  async function enregistrer() {
    erreur('');
    const lignes = produits
      .filter(function (p) { return (panier.qty[p.id] || 0) > 0; })
      .map(function (p) { return { produit_id: p.id, quantite: panier.qty[p.id], prix_unitaire: p.prix_vente }; });

    if (!lignes.length) return erreur('Ajoute au moins un article.');
    const credit = panier.mode === 'credit';
    if (credit && !panier.clientId) return erreur('Choisis un client pour une vente à crédit (ou crée-en un).');

    const t = total();
    refs.bouton.disabled = true;
    try {
      await Donnees.enregistrerVente({
        client_id: credit ? panier.clientId : null,
        mode: panier.mode,
        montant_paye: credit ? Math.min(panier.verse, t) : t,
        lignes: lignes
      });
      panier.qty = {};
      panier.mode = 'comptant';
      panier.clientId = '';
      panier.verse = 0;
      U.toast(navigator.onLine ? 'Vente enregistrée' : 'Vente enregistrée — envoi dès que le réseau revient');
      await recharger();
    } catch (e) {
      erreur(e.message || "Impossible d'enregistrer la vente.");
      refs.bouton.disabled = false;
    }
  }

  // ---------- Nouveau client ----------
  function erreurClient(message) {
    const p = $('client-erreur');
    p.textContent = message || '';
    p.hidden = !message;
  }

  function ouvrirClient() {
    $('client-nom').value = '';
    $('client-tel').value = '';
    erreurClient('');
    $('dlg-client').showModal();
  }

  async function validerClient(e) {
    e.preventDefault();
    erreurClient('');
    const nom = $('client-nom').value.trim();
    if (nom.length < 2) return erreurClient('Indique le nom du client.');
    const bouton = $('client-valider');
    bouton.disabled = true;
    try {
      const c = await Donnees.creerClient({ nom: nom, telephone: $('client-tel').value.replace(/\s+/g, '') });
      clients = await Donnees.clients();
      remplirClients(c.id);
      $('dlg-client').close();
    } catch (err) {
      erreurClient(err.message || "Impossible d'ajouter le client.");
    } finally {
      bouton.disabled = false;
    }
  }

  $('form-client').addEventListener('submit', validerClient);
  $('client-annuler').addEventListener('click', function () { $('dlg-client').close(); });

  // ---------- Chargement ----------
  async function recharger() {
    const r = await Promise.all([Donnees.produits(), Donnees.clients()]);
    produits = r[0];
    clients = r[1];
    if (cont && cont.dataset.vue === 'vente') dessiner();
  }

  window.Vues.vente = function (c) {
    cont = c;
    recharger();
  };

  // Si les données arrivent de Supabase pendant que l'écran est ouvert et vide, on le met à jour
  Donnees.surChangement(function (type) {
    if (type !== 'donnees' || !cont || cont.dataset.vue !== 'vente') return;
    const vide = nbArticles() === 0 && (!refs.recherche || refs.recherche.value === '');
    if (vide && !$('dlg-client').open) recharger();
  });
})();
