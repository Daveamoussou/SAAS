// ============================================================
// Fenêtre "Nouveau client" / "Modifier le client"
// Partagée par l'écran Vente et l'écran Clients.
//   DlgClient.ouvrir({ client: <client à modifier>, apres: function (client) {...} })
// ============================================================
(function () {
  'use strict';

  const U = window.Outils;
  const $ = U.$;

  let apres = null;
  let edition = null;

  function erreur(message) {
    const p = $('client-erreur');
    p.textContent = message || '';
    p.hidden = !message;
  }

  function ouvrir(options) {
    const o = options || {};
    apres = o.apres || null;
    edition = o.client || null;
    $('dlg-client-titre').textContent = edition ? 'Modifier le client' : 'Nouveau client';
    $('client-valider').textContent = edition ? 'Enregistrer' : 'Ajouter';
    $('client-nom').value = edition ? edition.nom : '';
    $('client-tel').value = edition ? edition.telephone || '' : '';
    erreur('');
    $('dlg-client').showModal();
  }

  async function valider(e) {
    e.preventDefault();
    erreur('');
    const nom = $('client-nom').value.trim();
    const tel = $('client-tel').value.replace(/\s+/g, '');
    if (nom.length < 2) return erreur('Indique le nom du client.');

    const bouton = $('client-valider');
    bouton.disabled = true;
    try {
      let client;
      if (edition) {
        const patch = {};
        if (nom !== edition.nom) patch.nom = nom;
        if ((tel || null) !== (edition.telephone || null)) patch.telephone = tel || null;
        await Donnees.modifierClient(edition.id, patch);
        client = Object.assign({}, edition, patch);
      } else {
        client = await Donnees.creerClient({ nom: nom, telephone: tel });
      }
      $('dlg-client').close();
      if (apres) await apres(client);
    } catch (err) {
      erreur(err.message || "Impossible d'enregistrer le client.");
    } finally {
      bouton.disabled = false;
    }
  }

  $('form-client').addEventListener('submit', valider);
  $('client-annuler').addEventListener('click', function () { $('dlg-client').close(); });

  window.DlgClient = { ouvrir: ouvrir };
})();
