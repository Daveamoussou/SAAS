// ============================================================
// Appli stock + crédits : connexion, navigation, accueil, synchronisation
// Les écrans Stock et Vente sont dans stock.js et vente.js.
// ============================================================
(function () {
  'use strict';

  const cfg = window.APP_CONFIG || {};
  const U = window.Outils;
  const $ = U.$;
  const h = U.h;
  const fcfa = U.fcfa;

  // Mémoire de l'appli
  const etat = { mode: 'inscription', user: null, boutique: null };
  let sb = null; // client Supabase

  function configOk() {
    return cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY &&
      !cfg.SUPABASE_URL.startsWith('COLLE') && !cfg.SUPABASE_ANON_KEY.startsWith('COLLE');
  }

  // Le téléphone devient un identifiant interne : 0197000000@tel.mon-saas.app
  function chiffres(tel) { return String(tel || '').replace(/\D/g, ''); }
  function telVersEmail(tel) { return chiffres(tel) + '@' + (cfg.EMAIL_DOMAIN || 'tel.mon-saas.app'); }

  function erreurFr(err) {
    const m = ((err && err.message) || '').toLowerCase();
    if (!navigator.onLine || m.includes('failed to fetch') || m.includes('network')) {
      return 'Pas de connexion internet. Réessaie quand le réseau revient.';
    }
    if (m.includes('invalid login')) return 'Numéro ou mot de passe incorrect.';
    if (m.includes('already registered') || m.includes('already been registered')) {
      return 'Ce numéro a déjà un compte. Utilise « Se connecter ».';
    }
    if (m.includes('password') && m.includes('at least')) return 'Mot de passe trop court (6 caractères minimum).';
    if (m.includes('not confirmed')) {
      return 'Compte non confirmé : dans Supabase, désactive « Confirm email » (Authentication > Sign In / Providers > Email).';
    }
    if (m.includes('rate limit') || m.includes('too many')) return 'Trop de tentatives. Attends quelques minutes.';
    if (m.includes('signups not allowed') || m.includes('signup is disabled')) {
      return 'Les inscriptions sont désactivées dans Supabase.';
    }
    if (m.includes('invalid') && m.includes('email')) {
      return 'Identifiant refusé par Supabase : change EMAIL_DOMAIN dans config.js.';
    }
    return 'Une erreur est survenue : ' + ((err && err.message) || 'inconnue');
  }

  // ---------- Écrans ----------
  function montrerEcran(nom) {
    $('ecran-auth').hidden = nom !== 'auth';
    $('ecran-app').hidden = nom !== 'app';
  }

  function montrerErreur(message) {
    const p = $('auth-erreur');
    p.textContent = message || '';
    p.hidden = !message;
  }

  function choisirMode(mode) {
    etat.mode = mode;
    const inscription = mode === 'inscription';
    $('onglet-inscription').setAttribute('aria-pressed', String(inscription));
    $('onglet-connexion').setAttribute('aria-pressed', String(!inscription));
    $('champ-boutique').hidden = !inscription;
    $('auth-note').hidden = !inscription;
    $('auth-titre').textContent = inscription ? 'Gérez votre boutique, simplement' : 'Content de vous revoir';
    $('auth-sous-titre').textContent = inscription
      ? 'Stock, ventes et crédits clients dans une seule application.'
      : 'Connectez-vous pour retrouver vos ventes et vos clients.';
    $('auth-bouton').textContent = inscription ? 'Créer mon compte' : 'Se connecter';
    $('mdp').setAttribute('autocomplete', inscription ? 'new-password' : 'current-password');
    montrerErreur('');
  }

  // ---------- Inscription / connexion ----------
  async function soumettre(e) {
    e.preventDefault();
    montrerErreur('');

    const nom = $('boutique').value.trim();
    const tel = $('tel').value;
    const mdp = $('mdp').value;
    const inscription = etat.mode === 'inscription';

    if (inscription && nom.length < 2) return montrerErreur('Indique le nom de ta boutique.');
    if (chiffres(tel).length < 8) return montrerErreur('Le numéro de téléphone semble incomplet.');
    if (mdp.length < 6) return montrerErreur('Le mot de passe doit avoir au moins 6 caractères.');

    const bouton = $('auth-bouton');
    bouton.disabled = true;
    try {
      const email = telVersEmail(tel);
      let session = null;

      if (inscription) {
        const res = await sb.auth.signUp({
          email: email,
          password: mdp,
          options: { data: { boutique_nom: nom, telephone: chiffres(tel) } }
        });
        if (res.error) throw res.error;
        session = res.data.session;
        if (!session) {
          return montrerErreur('Compte créé, mais Supabase demande une confirmation par e-mail. Désactive « Confirm email » (Authentication > Sign In / Providers > Email), puis connecte-toi.');
        }
      } else {
        const res = await sb.auth.signInWithPassword({ email: email, password: mdp });
        if (res.error) throw res.error;
        session = res.data.session;
      }

      $('mdp').value = '';
      await demarrerSession(session.user);
    } catch (err) {
      montrerErreur(erreurFr(err));
    } finally {
      bouton.disabled = false;
    }
  }

  // Crée la boutique si elle n'existe pas encore (première connexion)
  async function assurerBoutique(user) {
    let res = await sb.from('boutiques').select('*').maybeSingle();
    if (res.error) throw res.error;
    let boutique = res.data;
    if (!boutique) {
      const meta = user.user_metadata || {};
      res = await sb.from('boutiques')
        .insert({
          proprietaire_id: user.id,
          nom: meta.boutique_nom || 'Ma boutique',
          telephone: meta.telephone || null
        })
        .select()
        .single();
      if (res.error) throw res.error;
      boutique = res.data;
    }
    etat.boutique = boutique;
    U.ecrire('boutique', boutique);
    afficherEntete();
    return boutique;
  }

  // Recharge la boutique depuis le serveur (plan, date de fin)
  async function rafraichirBoutique() {
    if (!etat.user || !navigator.onLine) return etat.boutique;
    try { await assurerBoutique(etat.user); } catch (e) { /* on garde la version mémorisée */ }
    return etat.boutique;
  }
  window.App = { rafraichirBoutique: rafraichirBoutique, boutique: function () { return etat.boutique; } };

  async function demarrerSession(user) {
    etat.user = user;

    // Affichage immédiat avec la boutique mémorisée (fonctionne hors connexion)
    const memo = U.lire('boutique');
    etat.boutique = memo && memo.proprietaire_id === user.id ? memo : null;

    try { await Donnees.pourUtilisateur(user.id); } catch (e) { /* stockage local indisponible */ }

    afficherEntete();
    montrerEcran('app');
    majSync();
    route();

    if (navigator.onLine) {
      try { await assurerBoutique(user); } catch (e) { /* on garde la version mémorisée */ }
      Donnees.synchroniser();
    }
  }

  function afficherEntete() {
    $('nom-boutique').textContent = etat.boutique ? etat.boutique.nom : 'Ma boutique';
    $('date-jour').textContent = new Date().toLocaleDateString('fr-FR', {
      weekday: 'long', day: 'numeric', month: 'long'
    });
  }

  async function deconnecter() {
    const e = Donnees.etat();
    const nonEnvoye = e.enAttente + e.erreurs.length;
    if (nonEnvoye > 0 && !window.confirm(
      nonEnvoye + " action(s) n'ont pas encore été envoyées. Si tu te déconnectes maintenant, elles seront perdues.\n\nSe déconnecter quand même ?")) {
      return;
    }
    try { await sb.auth.signOut({ scope: 'local' }); } catch (err) { /* rien */ }
    await quitterSession();
  }

  async function quitterSession() {
    etat.user = null;
    etat.boutique = null;
    U.effacer('boutique');
    U.effacer('accueil');
    try { await Donnees.viderTout(); } catch (e) { /* rien */ }
    location.hash = '';
    choisirMode('connexion');
    montrerEcran('auth');
  }

  // ---------- Navigation ----------
  const ROUTES = ['accueil', 'vente', 'stock', 'clients', 'compte'];

  function route() {
    if (!etat.user) return;
    let nom = (location.hash || '').replace('#/', '');
    if (!ROUTES.includes(nom)) nom = 'accueil';

    document.querySelectorAll('.menu a').forEach(function (a) {
      const actif = a.dataset.route === nom;
      a.classList.toggle('actif', actif);
      if (actif) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });

    const vue = $('vue');
    vue.dataset.vue = nom;
    vue.replaceChildren();
    if (nom === 'stock' || nom === 'vente' || nom === 'clients' || nom === 'compte') {
      if (window.Vues && window.Vues[nom]) window.Vues[nom](vue);
    } else {
      vue.append($('vue-' + nom).content.cloneNode(true));
      if (nom === 'accueil') chargerAccueil();
    }
    vue.scrollTop = 0;
  }

  // ---------- Barre de synchronisation ----------
  function majSync() {
    const zone = $('sync');
    const e = Donnees.etat();

    if (e.erreurs.length) {
      zone.className = 'sync sync-erreur';
      zone.replaceChildren(
        h('span', { texte: e.erreurs.length + (e.erreurs.length > 1 ? ' actions refusées : ' : ' action refusée : ') + e.erreurs[0].erreur }),
        h('div', { class: 'sync-actions' }, [
          h('button', { type: 'button', class: 'btn-discret', texte: 'Réessayer', onclick: function () { Donnees.reessayer(); } }),
          h('button', { type: 'button', class: 'btn-discret', texte: 'Abandonner', onclick: function () { Donnees.abandonner(); } })
        ])
      );
      zone.hidden = false;
    } else if (e.enAttente > 0) {
      zone.className = 'sync';
      zone.replaceChildren(h('span', {
        texte: e.enAttente + (e.enAttente > 1 ? ' actions en attente' : ' action en attente') +
          (navigator.onLine ? " d'envoi…" : ' — envoi dès que le réseau revient')
      }));
      zone.hidden = false;
    } else {
      zone.hidden = true;
    }
  }

  // ---------- Accueil ----------
  function remplirAccueil(d, dateIso) {
    const vue = $('vue');
    if (!vue.querySelector('[data-champ]')) return; // l'utilisateur a changé d'écran
    const champ = function (nom) { return vue.querySelector('[data-champ="' + nom + '"]'); };

    champ('ventes_du_jour').textContent = fcfa(d.ventes_du_jour);
    champ('credits_en_cours').textContent = fcfa(d.credits_en_cours);
    const n = Number(d.clients_endettes || 0);
    champ('clients_endettes').textContent = n + (n > 1 ? ' clients' : ' client');
    champ('produits_stock_faible').textContent = Number(d.produits_stock_faible || 0);

    const maj = vue.querySelector('#maj');
    if (maj && dateIso) {
      maj.textContent = 'Mis à jour à ' + new Date(dateIso).toLocaleTimeString('fr-FR', {
        hour: '2-digit', minute: '2-digit'
      });
    }
  }

  async function chargerAccueil() {
    const memo = U.lire('accueil');
    if (memo) remplirAccueil(memo.donnees, memo.date);
    if (!navigator.onLine) return;

    try {
      const res = await sb.from('v_accueil').select('*').maybeSingle();
      if (res.error) throw res.error;
      if (res.data) {
        const date = new Date().toISOString();
        U.ecrire('accueil', { donnees: res.data, date: date });
        remplirAccueil(res.data, date);
      }
    } catch (e) {
      const msg = $('vue').querySelector('#vue-message');
      if (msg && !memo) {
        msg.textContent = "Impossible de charger les chiffres pour l'instant.";
        msg.hidden = false;
      }
    }
  }

  // ---------- Démarrage ----------
  function majBandeau() { $('bandeau').hidden = navigator.onLine; }

  async function demarrer() {
    const nomAppli = cfg.NOM_APPLI || 'Mon commerce';
    document.title = nomAppli;
    $('marque').textContent = nomAppli;
    $('logo').textContent = (nomAppli.replace(/[^A-Za-zÀ-ÿ0-9]/g, '').charAt(0) || 'M').toUpperCase();

    $('onglet-inscription').addEventListener('click', function () { choisirMode('inscription'); });
    $('onglet-connexion').addEventListener('click', function () { choisirMode('connexion'); });
    $('form-auth').addEventListener('submit', soumettre);
    $('btn-deconnexion').addEventListener('click', deconnecter);
    window.addEventListener('hashchange', route);
    window.addEventListener('online', function () {
      majBandeau();
      majSync();
      if (etat.user) Donnees.synchroniser();
    });
    window.addEventListener('offline', function () { majBandeau(); majSync(); });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && etat.user) Donnees.synchroniser();
    });
    // Filet de sécurité : on retente régulièrement s'il reste des actions à envoyer
    setInterval(function () {
      if (etat.user && Donnees.etat().enAttente > 0) Donnees.synchroniser();
    }, 30000);
    majBandeau();

    choisirMode('inscription');
    montrerEcran('auth');

    if (!configOk()) {
      montrerErreur("L'appli n'est pas encore reliée à Supabase : ouvre le fichier config.js et colle l'URL du projet et la clé.");
      $('auth-bouton').disabled = true;
      return;
    }
    if (!window.supabase) {
      montrerErreur('Impossible de charger Supabase. Vérifie ta connexion internet et recharge la page.');
      $('auth-bouton').disabled = true;
      return;
    }

    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    Donnees.configurer({
      sb: sb,
      boutiqueId: function () { return etat.boutique ? etat.boutique.id : null; },
      plan: function () { return U.planEffectif(etat.boutique); }
    });

    // Rafraîchit la barre de synchro ; recharge les chiffres de l'accueil après un envoi
    let etaitEnCours = false;
    Donnees.surChangement(function (type) {
      if (type !== 'etat') return;
      majSync();
      const e = Donnees.etat();
      if (etaitEnCours && !e.enCours && etat.user && $('vue').dataset.vue === 'accueil') chargerAccueil();
      etaitEnCours = e.enCours;
    });

    // Session expirée ou révoquée ailleurs
    sb.auth.onAuthStateChange(function (evenement) {
      if (evenement === 'SIGNED_OUT' && etat.user) quitterSession();
    });

    const res = await sb.auth.getSession();
    if (res.data && res.data.session) {
      await demarrerSession(res.data.session.user);
    }
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* pas bloquant */ });
    });
  }

  demarrer();
})();
