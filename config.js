// ============================================================
// CONFIGURATION : c'est le seul fichier que tu dois modifier
// ============================================================
// 1. Supabase > Project Settings > API
// 2. Copie "Project URL" et la clé "anon public" ci-dessous.
//    (Ne mets JAMAIS la clé "service_role" ici.)

window.APP_CONFIG = {
  SUPABASE_URL: "https://wabbvfupuxnabjwbsrff.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_YYPNbOIuoGL0d1LK6Zy08A_uhCwYDE9",

  // Le numéro de téléphone devient un identifiant interne du type
  // 0197000000@tel.mon-saas.app (aucun e-mail n'est envoyé).
  EMAIL_DOMAIN: "tel.mon-saas.app",

  // Nom affiché dans l'appli (à remplacer quand tu auras choisi le nom)
  NOM_APPLI: "Mon commerce",

  // Relance WhatsApp : indicatif du pays (229 = Bénin). Les numéros du Bénin
  // gardent leur "01" (ex. 01 97 12 34 56 -> 229 01 97 12 34 56).
  // Si ton pays écrit les numéros internationaux SANS le 0 du début,
  // mets RETIRER_ZERO_INITIAL à true.
  INDICATIF_PAYS: "229",
  RETIRER_ZERO_INITIAL: false,

  // ---------- Abonnement Pro (écran « Compte ») ----------
  PRIX_PRO: 3000,                 // prix par mois en FCFA : à ajuster
  NUMERO_PAIEMENT: "2290191102578",            // ton numéro Mobile Money (MTN / Moov), ex. "0197000000"
  NOM_BENEFICIAIRE: "AMOUSSOU_EMMANUEL",           // nom affiché sur le compte Mobile Money
  WHATSAPP_ADMIN: "2290191102578"              // ton numéro WhatsApp pour recevoir les « J'ai payé » (souvent le même)
};
