// ============================================================
// Écran Clients : liste des dettes, fiche client, remboursements, WhatsApp
// ============================================================
(function () {
  'use strict';

  const U = window.Outils;
  const $ = U.$;
  const h = U.h;
  const fcfa = U.fcfa;
  window.Vues = window.Vues || {};

  const etat = { filtre: 'dette', recherche: '', ouvert: null };
  let cont = null;
  let tous = [];
  let refs = {};
  let clientRemb = null;

  function actif() { return !!cont && cont.dataset.vue === 'clients'; }

  // ---------- Liste ----------
  function majListe() {
    const endettes = tous.filter(function (c) { return c.solde_du > 0; });
    const totalDu = endettes.reduce(function (s, c) { return s + c.solde_du; }, 0);
    const q = etat.recherche.trim().toLowerCase();

    let liste = (etat.filtre === 'dette' ? endettes : tous).filter(function (c) {
      return !q || c.nom.toLowerCase().indexOf(q) >= 0;
    });
    liste = liste.slice().sort(function (a, b) {
      return (b.solde_du - a.solde_du) || a.nom.localeCompare(b.nom, 'fr');
    });

    refs.bDette.textContent = 'Avec dette (' + endettes.length + ')';
    refs.bTous.textContent = 'Tous (' + tous.length + ')';
    refs.bDette.setAttribute('aria-pressed', String(etat.filtre === 'dette'));
    refs.bTous.setAttribute('aria-pressed', String(etat.filtre === 'tous'));
    refs.total.textContent = endettes.length ? 'Total dû : ' + fcfa(totalDu) : 'Aucune dette en cours';

    if (!liste.length) {
      const message = !tous.length
        ? "Aucun client pour l'instant. Touche « + Ajouter », ou crée-en un pendant une vente à crédit."
        : q ? 'Aucun client ne correspond à ta recherche.'
          : 'Aucun client avec une dette. Tout le monde est à jour.';
      refs.liste.replaceChildren(h('p', { class: 'bientot', texte: message }));
      return;
    }

    refs.liste.replaceChildren.apply(refs.liste, liste.map(function (c) {
      return h('button', { type: 'button', class: 'produit produit-bouton', onclick: function () { afficherFiche(c.id); } }, [
        U.vignette(c),
        h('div', { class: 'produit-texte' }, [
          h('span', { class: 'produit-nom', texte: c.nom }),
          h('span', { class: 'produit-sous', texte: c.telephone || 'Pas de numéro' })
        ]),
        c.solde_du > 0
          ? h('span', { class: 'badge badge-ambre', texte: fcfa(c.solde_du) })
          : h('span', { class: 'badge badge-vert', texte: 'À jour' })
      ]);
    }));
  }

  async function afficherListe() {
    etat.ouvert = null;
    tous = await Donnees.clients();
    if (!actif() || etat.ouvert) return;

    refs = {};
    refs.recherche = h('input', {
      type: 'search', class: 'recherche', placeholder: 'Rechercher un client',
      'aria-label': 'Rechercher un client', value: etat.recherche,
      oninput: function () { etat.recherche = refs.recherche.value; majListe(); }
    });
    refs.total = h('p', { class: 'note gauche' });
    refs.bDette = h('button', { type: 'button', onclick: function () { etat.filtre = 'dette'; majListe(); } });
    refs.bTous = h('button', { type: 'button', onclick: function () { etat.filtre = 'tous'; majListe(); } });
    refs.liste = h('div', { class: 'liste' });

    cont.replaceChildren(
      h('div', { class: 'ligne-titre' }, [
        h('h2', { class: 'titre-vue', texte: 'Clients' }),
        h('button', { type: 'button', class: 'btn-petit', texte: '+ Ajouter', onclick: ajouterClient })
      ]),
      refs.total,
      h('div', { class: 'onglets espace' }, [refs.bDette, refs.bTous]),
      refs.recherche,
      refs.liste
    );
    majListe();
  }

  function ajouterClient() {
    DlgClient.ouvrir({ apres: function () { return afficherListe(); } });
  }

  // ---------- Fiche client ----------
  function dateFr(iso) {
    return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  }

  function ligneHistorique(it) {
    const vente = it.type === 'vente';
    const detail = dateFr(it.date) +
      (vente ? ' · total ' + fcfa(it.total) + ' · versé ' + fcfa(it.verse) : '') +
      (it.enAttente ? ' · en attente' : '');
    return h('div', { class: 'histo' }, [
      h('div', { class: 'produit-texte' }, [
        h('span', { class: 'produit-nom', texte: vente ? 'Vente à crédit' : 'Remboursement' }),
        h('span', { class: 'produit-sous', texte: detail })
      ]),
      h('strong', { class: vente ? 'montant-dette' : 'montant-paye', texte: (vente ? '+ ' : '− ') + fcfa(it.montant) })
    ]);
  }

  async function afficherFiche(id) {
    etat.ouvert = id;
    const c = await Donnees.client(id);
    if (!actif()) return;
    if (!c) return afficherListe();
    const histo = await Donnees.historiqueClient(id);
    if (!actif() || etat.ouvert !== id) return;

    const nomBoutique = (U.lire('boutique') || {}).nom || 'la boutique';
    const numero = U.numeroWhatsApp(c.telephone);
    const dette = c.solde_du > 0;

    let relance = null;
    if (dette && numero) {
      const message = 'Bonjour ' + c.nom + ", c'est " + nomBoutique + '. Il vous reste ' +
        U.montantTexte(c.solde_du) + ' à régler chez nous. Merci !';
      relance = h('a', {
        class: 'btn btn-lien', target: '_blank', rel: 'noopener', texte: 'Relancer sur WhatsApp',
        href: 'https://wa.me/' + numero + '?text=' + encodeURIComponent(message)
      });
    } else if (dette) {
      relance = h('button', {
        type: 'button', class: 'btn-discret', texte: 'Ajouter un numéro pour relancer par WhatsApp',
        onclick: function () { modifier(c); }
      });
    }

    cont.replaceChildren(
      h('button', { type: 'button', class: 'btn-retour', texte: '← Clients', onclick: afficherListe }),
      h('div', { class: 'fiche-tete' }, [
        U.vignette(c),
        h('div', { class: 'produit-texte' }, [
          h('h2', { class: 'fiche-nom', texte: c.nom }),
          h('span', { class: 'produit-sous', texte: c.telephone || 'Pas de numéro' })
        ]),
        h('button', { type: 'button', class: 'btn-discret', texte: 'Modifier', onclick: function () { modifier(c); } })
      ]),
      h('div', { class: dette ? 'carte-solde' : 'carte-solde ok' }, [
        h('span', { texte: dette ? 'Solde dû' : 'Situation' }),
        h('strong', { texte: dette ? fcfa(c.solde_du) : 'À jour' })
      ]),
      h('div', { class: 'fiche-actions' }, [
        relance,
        h('button', {
          type: 'button', class: 'btn-contour', texte: 'Enregistrer un remboursement',
          disabled: !dette, onclick: function () { ouvrirRemboursement(c); }
        })
      ]),
      h('h3', { class: 'sous-titre-vue', texte: 'Historique' }),
      histo.length
        ? h('div', { class: 'liste' }, histo.map(ligneHistorique))
        : h('p', { class: 'bientot', texte: "Aucun mouvement pour l'instant." })
    );
    cont.scrollTop = 0;
  }

  function modifier(c) {
    DlgClient.ouvrir({ client: c, apres: function () { return afficherFiche(c.id); } });
  }

  // ---------- Remboursement ----------
  function erreurRemb(message) {
    const p = $('remb-erreur');
    p.textContent = message || '';
    p.hidden = !message;
  }

  function ouvrirRemboursement(c) {
    clientRemb = c;
    $('remb-info').textContent = c.nom + ' doit ' + fcfa(c.solde_du) + '.';
    $('remb-montant').value = '';
    erreurRemb('');
    $('dlg-remb').showModal();
  }

  async function validerRemboursement(e) {
    e.preventDefault();
    erreurRemb('');
    const brut = $('remb-montant').value.trim();
    const montant = Number(brut);
    if (brut === '' || !Number.isInteger(montant) || montant <= 0) {
      return erreurRemb('Indique un montant (nombre entier, sans virgule).');
    }
    if (montant > clientRemb.solde_du) {
      return erreurRemb('Le montant dépasse la dette (' + fcfa(clientRemb.solde_du) + ').');
    }
    const bouton = $('remb-valider');
    bouton.disabled = true;
    try {
      await Donnees.enregistrerRemboursement({ client_id: clientRemb.id, montant: montant });
      $('dlg-remb').close();
      U.toast(navigator.onLine ? 'Remboursement enregistré' : 'Remboursement enregistré — envoi dès que le réseau revient');
      await afficherFiche(clientRemb.id);
    } catch (err) {
      erreurRemb(err.message || "Impossible d'enregistrer le remboursement.");
    } finally {
      bouton.disabled = false;
    }
  }

  $('form-remb').addEventListener('submit', validerRemboursement);
  $('remb-annuler').addEventListener('click', function () { $('dlg-remb').close(); });
  $('remb-tout').addEventListener('click', function () {
    if (clientRemb) $('remb-montant').value = String(clientRemb.solde_du);
  });

  window.Vues.clients = function (c) {
    cont = c;
    afficherListe();
  };

  // Données rechargées depuis Supabase : on met à jour ce qui est affiché
  Donnees.surChangement(function (type) {
    if (type !== 'donnees' || !actif()) return;
    if ($('dlg-remb').open || $('dlg-client').open) return;
    if (etat.ouvert) afficherFiche(etat.ouvert);
    else if (!refs.recherche || document.activeElement !== refs.recherche) afficherListe();
  });
})();
