// ============================================================
// Écran Stock : liste des produits, ajout et modification
// ============================================================
(function () {
  'use strict';

  const U = window.Outils;
  const $ = U.$;
  const h = U.h;
  window.Vues = window.Vues || {};

  let conteneur = null;
  let form = { id: null, original: null, photo: null };

  function ligne(p) {
    const classe = p.quantite <= 0 ? 'badge-rouge' : p.quantite <= p.seuil_alerte ? 'badge-ambre' : 'badge-vert';
    const texte = p.quantite <= 0 ? 'Épuisé' : 'Stock ' + p.quantite;
    return h('button', { type: 'button', class: 'produit produit-bouton', onclick: function () { ouvrir(p); } }, [
      U.vignette(p),
      h('div', { class: 'produit-texte' }, [
        h('span', { class: 'produit-nom', texte: p.nom }),
        h('span', { class: 'produit-sous', texte: U.fcfa(p.prix_vente) })
      ]),
      h('span', { class: 'badge ' + classe, texte: texte })
    ]);
  }

  async function dessiner() {
    const cible = conteneur;
    if (!cible) return;
    const produits = await Donnees.produits();
    if (cible.dataset.vue !== 'stock') return; // l'utilisateur a changé d'écran entre-temps

    const faibles = produits.filter(function (p) { return p.quantite <= p.seuil_alerte; }).length;
    const resume = produits.length + (produits.length > 1 ? ' produits' : ' produit') +
      (faibles ? ' · ' + faibles + ' en stock faible' : '');

    cible.replaceChildren(
      h('div', { class: 'ligne-titre' }, [
        h('h2', { class: 'titre-vue', texte: 'Stock' }),
        h('button', { type: 'button', class: 'btn-petit', onclick: function () { ouvrir(null); }, texte: '+ Ajouter' })
      ]),
      produits.length
        ? h('p', { class: 'note gauche', texte: resume })
        : null,
      produits.length
        ? h('div', { class: 'liste' }, produits.map(ligne))
        : h('p', { class: 'bientot', texte: "Aucun produit pour l'instant. Touche « + Ajouter » pour créer ton premier produit." })
    );
  }

  // ---------- Fenêtre produit ----------
  function montrerErreur(message) {
    const p = $('produit-erreur');
    p.textContent = message || '';
    p.hidden = !message;
  }

  function majApercu() {
    const modele = { nom: $('produit-nom').value || '+', photo: form.photo };
    $('produit-apercu').replaceChildren(U.vignette(modele, true));
  }

  function ouvrir(p) {
    form = { id: p ? p.id : null, original: p || null, photo: p ? p.photo || null : null };
    $('dlg-produit-titre').textContent = p ? 'Modifier le produit' : 'Nouveau produit';
    $('produit-nom').value = p ? p.nom : '';
    $('produit-prix').value = p ? p.prix_vente : '';
    $('produit-qte').value = p ? p.quantite : '';
    $('produit-seuil').value = p ? p.seuil_alerte : 5;
    $('produit-photo').value = '';
    montrerErreur('');
    majApercu();
    $('dlg-produit').showModal();
  }

  function entier(id) {
    const brut = $(id).value.trim();
    if (brut === '') return NaN;
    const n = Number(brut);
    return Number.isInteger(n) && n >= 0 ? n : NaN;
  }

  async function enregistrer(e) {
    e.preventDefault();
    montrerErreur('');

    const nom = $('produit-nom').value.trim();
    const prix = entier('produit-prix');
    const qte = entier('produit-qte');
    const seuil = entier('produit-seuil');

    if (nom.length < 1) return montrerErreur('Indique le nom du produit.');
    if (Number.isNaN(prix)) return montrerErreur('Indique un prix de vente (nombre entier, sans virgule).');
    if (Number.isNaN(qte)) return montrerErreur('Indique la quantité en stock (nombre entier).');
    if (Number.isNaN(seuil)) return montrerErreur("Indique le seuil d'alerte (nombre entier).");

    const bouton = $('produit-valider');
    bouton.disabled = true;
    try {
      if (form.id) {
        // On n'envoie que ce qui a changé, pour ne pas écraser le stock d'une vente récente
        const o = form.original;
        const patch = {};
        if (nom !== o.nom) patch.nom = nom;
        if (prix !== o.prix_vente) patch.prix_vente = prix;
        if (qte !== o.quantite) patch.quantite = qte;
        if (seuil !== o.seuil_alerte) patch.seuil_alerte = seuil;
        if ((form.photo || null) !== (o.photo || null)) patch.photo = form.photo || null;
        await Donnees.modifierProduit(form.id, patch);
        U.toast('Produit modifié');
      } else {
        await Donnees.creerProduit({ nom: nom, prix_vente: prix, quantite: qte, seuil_alerte: seuil, photo: form.photo });
        U.toast('Produit ajouté');
      }
      $('dlg-produit').close();
      dessiner();
    } catch (err) {
      montrerErreur(err.message || "Impossible d'enregistrer le produit.");
    } finally {
      bouton.disabled = false;
    }
  }

  $('form-produit').addEventListener('submit', enregistrer);
  $('produit-annuler').addEventListener('click', function () { $('dlg-produit').close(); });
  $('produit-nom').addEventListener('input', majApercu);
  $('produit-photo').addEventListener('change', function () {
    const f = this.files && this.files[0];
    if (!f) return;
    montrerErreur('');
    U.reduirePhoto(f).then(function (url) {
      form.photo = url;
      majApercu();
    }).catch(function (err) {
      montrerErreur(err.message);
    });
  });

  window.Vues.stock = function (c) {
    conteneur = c;
    dessiner();
  };

  // Quand les données sont rechargées depuis Supabase, on met la liste à jour
  Donnees.surChangement(function (type) {
    if (type === 'donnees' && conteneur && conteneur.dataset.vue === 'stock') dessiner();
  });
})();
