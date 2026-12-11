// ============================================================
// Base de données du téléphone (IndexedDB)
//  - produits, clients : copie locale des données
//  - ventes, remboursements : historique des crédits (copie de Supabase)
//  - file : actions faites sur le téléphone, en attente d'envoi
// ============================================================
window.Local = (function () {
  'use strict';

  const NOM = 'commerce';
  const VERSION = 2;
  const TOUS = ['produits', 'clients', 'ventes', 'remboursements', 'file'];
  let ouverture = null;

  function ouvrir() {
    if (ouverture) return ouverture;
    ouverture = new Promise(function (resolve, reject) {
      const r = indexedDB.open(NOM, VERSION);
      // Création des tables manquantes (fonctionne aussi pour une mise à jour depuis l'étape 2)
      r.onupgradeneeded = function () {
        const db = r.result;
        ['produits', 'clients', 'ventes', 'remboursements'].forEach(function (n) {
          if (!db.objectStoreNames.contains(n)) db.createObjectStore(n, { keyPath: 'id' });
        });
        if (!db.objectStoreNames.contains('file')) {
          db.createObjectStore('file', { keyPath: 'n', autoIncrement: true });
        }
      };
      r.onsuccess = function () { resolve(r.result); };
      r.onerror = function () { ouverture = null; reject(r.error); };
    });
    return ouverture;
  }

  function req(requete) {
    return new Promise(function (resolve, reject) {
      requete.onsuccess = function () { resolve(requete.result); };
      requete.onerror = function () { reject(requete.error); };
    });
  }

  // Exécute plusieurs lectures/écritures d'un seul bloc : tout réussit ou rien n'est enregistré
  async function transaction(noms, fn) {
    const db = await ouvrir();
    const t = db.transaction(noms, 'readwrite');
    const stores = {};
    noms.forEach(function (n) { stores[n] = t.objectStore(n); });
    const fini = new Promise(function (resolve, reject) {
      t.oncomplete = function () { resolve(); };
      t.onerror = function () { reject(t.error); };
      t.onabort = function () { reject(t.error || new Error('Transaction annulée')); };
    });
    fini.catch(function () { /* l'erreur est relancée plus bas */ });
    let valeur;
    try {
      valeur = await fn(stores, req);
    } catch (e) {
      try { t.abort(); } catch (x) { /* déjà terminée */ }
      throw e;
    }
    await fini;
    return valeur;
  }

  async function tous(nom) {
    const db = await ouvrir();
    return req(db.transaction(nom, 'readonly').objectStore(nom).getAll());
  }

  function mettre(nom, objet) {
    return transaction([nom], async function (s) { s[nom].put(objet); });
  }

  function supprimer(nom, cle) {
    return transaction([nom], async function (s) { s[nom].delete(cle); });
  }

  function remplacer(nom, liste) {
    return transaction([nom], async function (s) {
      s[nom].clear();
      liste.forEach(function (o) { s[nom].put(o); });
    });
  }

  function viderTout() {
    return transaction(TOUS, async function (s) {
      TOUS.forEach(function (n) { s[n].clear(); });
    });
  }

  return {
    transaction: transaction, tous: tous, mettre: mettre, supprimer: supprimer,
    remplacer: remplacer, viderTout: viderTout
  };
})();
