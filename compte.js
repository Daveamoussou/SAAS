// ============================================================
// Écran Compte : plan, utilisation, abonnement Pro par Mobile Money
// ============================================================
(function () {
  'use strict';

  const U = window.Outils;
  const h = U.h;
  const fcfa = U.fcfa;
  window.Vues = window.Vues || {};

  const LIMITE_PRODUITS = 30;
  const LIMITE_CLIENTS = 20;
  let cont = null;

  function actif() { return !!cont && cont.dataset.vue === 'compte'; }

  function dateLongue(iso) {
    return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  }

  function ligne(libelle, valeur) {
    return h('div', { class: 'ligne-compte' }, [
      h('span', { texte: libelle }),
      h('strong', { texte: valeur })
    ]);
  }

  function blocPlan(b) {
    const plan = U.planEffectif(b);
    if (plan === 'gratuit') {
      const expire = b && b.plan !== 'gratuit' && b.plan_expire_le;
      return h('section', { class: 'bloc-compte' }, [
        h('div', { class: 'ligne-titre' }, [
          h('h3', { texte: 'Plan Gratuit' }),
          h('span', { class: 'badge badge-ambre', texte: 'Limité' })
        ]),
        expire ? h('p', { class: 'note gauche', texte: 'Ton abonnement Pro a pris fin le ' + dateLongue(b.plan_expire_le) + '.' }) : null
      ]);
    }
    const jours = Math.max(0, Math.ceil((new Date(b.plan_expire_le).getTime() - Date.now()) / 86400000));
    const bientot = jours <= 7;
    return h('section', { class: 'bloc-compte' }, [
      h('div', { class: 'ligne-titre' }, [
        h('h3', { texte: 'Plan ' + (b.plan === 'business' ? 'Business' : 'Pro') }),
        h('span', { class: 'badge ' + (bientot ? 'badge-ambre' : 'badge-vert'), texte: 'Actif' })
      ]),
      ligne('Valable jusqu’au', dateLongue(b.plan_expire_le)),
      ligne('Jours restants', String(jours)),
      bientot ? h('p', { class: 'note gauche', texte: 'Ton abonnement se termine bientôt : renouvelle-le ci-dessous.' }) : null
    ]);
  }

  function blocUsage(b, nbProduits, nbClients) {
    const gratuit = U.planEffectif(b) === 'gratuit';
    return h('section', { class: 'bloc-compte' }, [
      h('h3', { texte: 'Utilisation' }),
      ligne('Produits', gratuit ? nbProduits + ' / ' + LIMITE_PRODUITS : nbProduits + ' (illimité)'),
      ligne('Clients', gratuit ? nbClients + ' / ' + LIMITE_CLIENTS : nbClients + ' (illimité)')
    ]);
  }

  function messageWhatsApp(b) {
    const cfg = window.APP_CONFIG || {};
    return "Bonjour, j'ai payé l'abonnement Pro (" + U.montantTexte(cfg.PRIX_PRO) + ") pour la boutique « " +
      (b ? b.nom : '') + " » (numéro " + ((b && b.telephone) || '?') + '). Merci de l’activer.';
  }

  function blocPaiement(b) {
    const cfg = window.APP_CONFIG || {};
    const configure = !!String(cfg.NUMERO_PAIEMENT || '').trim();
    const titre = U.planEffectif(b) === 'gratuit' ? 'Passer au plan Pro' : 'Renouveler le plan Pro';
    const enfants = [
      h('h3', { texte: titre }),
      h('p', { class: 'note gauche', texte: 'Produits et clients illimités.' })
    ];
    if (!configure) {
      enfants.push(h('p', { class: 'bientot', texte: "Le paiement n'est pas encore configuré dans l'appli." }));
      return h('section', { class: 'bloc-compte' }, enfants);
    }
    enfants.push(
      ligne('Prix', fcfa(cfg.PRIX_PRO) + ' / mois'),
      h('ol', { class: 'etapes-paiement' }, [
        h('li', { texte: 'Envoie ' + U.montantTexte(cfg.PRIX_PRO) + ' par Mobile Money au ' + cfg.NUMERO_PAIEMENT +
          (cfg.NOM_BENEFICIAIRE ? ' (' + cfg.NOM_BENEFICIAIRE + ')' : '') + '.' }),
        h('li', { texte: 'Touche « J’ai payé » pour nous prévenir sur WhatsApp.' }),
        h('li', { texte: 'Ton abonnement est activé après vérification. Reviens ici et ouvre cet écran avec internet.' })
      ])
    );
    const num = U.numeroWhatsApp(cfg.WHATSAPP_ADMIN || cfg.NUMERO_PAIEMENT);
    if (num) {
      enfants.push(h('a', {
        class: 'btn', texte: 'J’ai payé (WhatsApp)', target: '_blank', rel: 'noopener',
        href: 'https://wa.me/' + num + '?text=' + encodeURIComponent(messageWhatsApp(b))
      }));
    }
    return h('section', { class: 'bloc-compte' }, enfants);
  }

  async function afficher() {
    const b = window.App ? window.App.boutique() : null;
    const produits = await Donnees.produits();
    const clients = await Donnees.clients();
    if (!actif()) return;
    cont.replaceChildren(
      h('h2', { class: 'titre-vue', texte: b ? b.nom : 'Mon compte' }),
      b && b.telephone ? h('p', { class: 'note gauche', texte: 'Téléphone : ' + b.telephone }) : null,
      blocPlan(b),
      blocUsage(b, produits.length, clients.length),
      blocPaiement(b)
    );
  }

  // Données rechargées depuis Supabase : on met à jour les compteurs
  Donnees.surChangement(function (type) {
    if (type === 'donnees' && actif()) afficher();
  });

  window.Vues.compte = function (c) {
    cont = c;
    afficher();
    // Reprend l'état d'abonnement depuis le serveur (activation faite entre-temps)
    if (window.App && navigator.onLine) {
      const avant = JSON.stringify(window.App.boutique());
      window.App.rafraichirBoutique().then(function () {
        if (actif() && JSON.stringify(window.App.boutique()) !== avant) afficher();
      });
    }
  };
})();
