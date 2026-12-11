// ============================================================
// Petits outils partagés par tous les écrans
// ============================================================
window.Outils = (function () {
  'use strict';

  const $ = (id) => document.getElementById(id);

  function lire(cle) {
    try { return JSON.parse(localStorage.getItem(cle)); } catch (e) { return null; }
  }
  function ecrire(cle, valeur) {
    try { localStorage.setItem(cle, JSON.stringify(valeur)); } catch (e) { /* stockage plein ou bloqué */ }
  }
  function effacer(cle) {
    try { localStorage.removeItem(cle); } catch (e) { /* rien */ }
  }

  const fcfa = (n) => Number(n || 0).toLocaleString('fr-FR') + ' FCFA';

  // Crée un élément HTML : h('div', { class: 'x', texte: 'Salut', onclick: f }, [enfants])
  // (texte est inséré en toute sécurité, jamais comme du HTML)
  function h(tag, attrs, enfants) {
    const el = document.createElement(tag);
    const a = attrs || {};
    Object.keys(a).forEach(function (k) {
      const v = a[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'texte') el.textContent = v;
      else if (k === 'value') el.value = v;
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    (enfants || []).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      el.append(c.nodeType ? c : document.createTextNode(String(c)));
    });
    return el;
  }

  // Identifiant unique créé sur le téléphone (permet d'enregistrer sans réseau)
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const x = Array.from(b, function (v) { return v.toString(16).padStart(2, '0'); }).join('');
    return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
  }

  function estErreurReseau(err) {
    if (!navigator.onLine) return true;
    const m = String((err && err.message) || err || '').toLowerCase();
    return m.indexOf('failed to fetch') >= 0 || m.indexOf('networkerror') >= 0 ||
      m.indexOf('network request failed') >= 0 || m.indexOf('load failed') >= 0 ||
      m.indexOf('fetch failed') >= 0;
  }

  let minuteur = null;
  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(minuteur);
    minuteur = setTimeout(function () { el.hidden = true; }, 3500);
  }

  // Réduit une photo (200 px, JPEG) pour qu'elle reste légère
  function reduirePhoto(fichier, cote) {
    const max = cote || 200;
    return new Promise(function (resolve, reject) {
      const url = URL.createObjectURL(fichier);
      const img = new Image();
      img.onload = function () {
        const echelle = Math.min(1, max / Math.max(img.width, img.height));
        const largeur = Math.max(1, Math.round(img.width * echelle));
        const hauteur = Math.max(1, Math.round(img.height * echelle));
        const canvas = document.createElement('canvas');
        canvas.width = largeur;
        canvas.height = hauteur;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, largeur, hauteur);
        ctx.drawImage(img, 0, 0, largeur, hauteur);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Photo illisible. Essaie une autre image.'));
      };
      img.src = url;
    });
  }

  function photoValide(s) { return typeof s === 'string' && s.indexOf('data:image/') === 0; }

  // Pastille : photo du produit, sinon sa première lettre
  function vignette(produit, grande) {
    const classe = 'vignette' + (grande ? ' grande' : '');
    if (produit && photoValide(produit.photo)) {
      return h('div', { class: classe }, [h('img', { src: produit.photo, alt: '' })]);
    }
    const lettre = (((produit && produit.nom) || '+').trim().charAt(0) || '+').toUpperCase();
    return h('div', { class: classe, 'aria-hidden': 'true' }, [lettre]);
  }

  // Numéro au format WhatsApp (international, sans + ni espaces).
  // Réglages dans config.js : INDICATIF_PAYS (229 par défaut) et RETIRER_ZERO_INITIAL.
  function numeroWhatsApp(tel) {
    const cfg = window.APP_CONFIG || {};
    const indicatif = String(cfg.INDICATIF_PAYS || '229');
    let d = String(tel || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.indexOf('00') === 0) {
      d = d.slice(2); // 00229... -> 229...
    } else if (d.indexOf(indicatif) === 0 && d.length >= indicatif.length + 8) {
      // déjà avec l'indicatif du pays
    } else {
      if (cfg.RETIRER_ZERO_INITIAL && d.charAt(0) === '0') d = d.slice(1);
      d = indicatif + d;
    }
    return d;
  }

  // Montant avec de simples espaces (pour les messages WhatsApp)
  function montantTexte(n) {
    return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' FCFA';
  }

  // Plan réellement valable : un abonnement expiré retombe en « gratuit »
  function planEffectif(b) {
    if (!b || !b.plan || b.plan === 'gratuit') return 'gratuit';
    const fin = b.plan_expire_le ? new Date(b.plan_expire_le).getTime() : 0;
    return fin > Date.now() ? b.plan : 'gratuit';
  }

  return {
    planEffectif: planEffectif, numeroWhatsApp: numeroWhatsApp, montantTexte: montantTexte,
    $: $, lire: lire, ecrire: ecrire, effacer: effacer, fcfa: fcfa, h: h, uuid: uuid,
    estErreurReseau: estErreurReseau, toast: toast, reduirePhoto: reduirePhoto,
    photoValide: photoValide, vignette: vignette
  };
})();
