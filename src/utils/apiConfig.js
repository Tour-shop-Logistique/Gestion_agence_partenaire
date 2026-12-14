/**
 * Configuration de l'API pour l'application Agence Partenaire
 */

// Configuration de base de l'API : en dev, on passe par le proxy Vite (/api,
// voir vite.config.js) ; en prod, on appelle directement l'URL du backend,
// en ajoutant le préfixe /api ici plutôt que de l'exiger dans VITE_API_URL
// (source d'erreurs silencieuses si oublié). Même pattern que backoffice-app.
export const API_BASE_URL = import.meta.env.DEV ? "/api" : `${import.meta.env.VITE_API_URL}/api`;

// Endpoints de l'API
export const API_ENDPOINTS = {
  // Authentification
  AUTH: {
    LOGIN: "/login",
    LOGOUT: "/logout",
    REGISTER: "/register",
    VERIFY_EMAIL: "/verify-email",
    RESEND_EMAIL_VERIFICATION: "/resend-email-verification",
    FORGOT_PASSWORD: "/forgot-password",
    VERIFY_RESET_CODE: "/verify-reset-code",
    RESET_PASSWORD: "/reset-password",
    CHANGE_PASSWORD: "/change-password",
    ME: "/profil",
  },

  // Divers / utilitaires
  MISC: {
    TEST_CORS: "/test-cors",
  },

  // Agences
  AGENCIES: {
    SETUP: "/agence/setup",
    SHOW: "/agence/show",
    UPDATE: "/agence/update",
    // LOGO: "/agence/upload-logo",

    // Liste d'agences actives dans une commune (choix de l'agence
    // d'arrivée pour une expédition Interville) - query params commune_id
    // et actif ajoutés par le caller.
    LIST: "/agence/list",

    LIST_USERS: "/agence/list-users",
    CREATE_USER: "/agence/create-user",
    EDIT_USER: "/agence/edit-user/:user",
    DELETE_USER: "/agence/delete-user/:user",
    SHOW_USER: "/agence/show-user/:user",
    STATUS_USER: "/agence/status-user/:user",
    RECORD_TRANSACTION: "/agence/record-transaction",
    LIST_TRANSACTIONS: "/agence/list-transactions",

    // Pays disposant d'un backoffice actif - restreint le sélecteur de pays
    // du formulaire agence à des choix qui ne seront pas rejetés à la
    // sauvegarde (une agence doit toujours être rattachable à un backoffice
    // de son pays). Public, hors /agence/... (voir routes/api.php backend).
    PAYS_DISPONIBLES: "/agences/pays-disponibles",
  },

  // Promotions et offres spéciales
  PROMOTIONS: {
    LIST: "/agence/promotions",
    CREATE: "/agence/promotions",
    UPDATE: "/agence/promotions/:id",
    DELETE: "/agence/promotions/:id",
  },

  // Moyens de paiement de l'agence, visibles par les clients qui paient
  // à distance (mobile money, virement...).
  MOYENS_PAIEMENT: {
    LIST: "/agence/moyens-paiement",
    CREATE: "/agence/moyens-paiement",
    UPDATE: "/agence/moyens-paiement/:id",
    DELETE: "/agence/moyens-paiement/:id",
  },

  // Preuves de paiement : le paiement se fait hors plateforme, seule la
  // preuve est tracée ici (voir PreuvePaiementController backend).
  PREUVES_PAIEMENT: {
    BY_EXPEDITION: "/agence/preuves-paiement/expedition/:expeditionId",
    DECISION: "/agence/preuves-paiement/:id/decision",
    PAYER_LIVREUR: "/agence/preuves-paiement/payer-livreur",
  },

  // Flux financiers agence <-> backoffice (commissions à reverser/recevoir)
  FLUX_FINANCIERS: {
    LIST: "/agence/flux-financiers",
    PAYER: "/agence/flux-financiers/:id/payer",
  },

  // Rôles et permissions
  ROLES: {
    LIST: "/agence/roles",
    CREATE: "/agence/roles",
    UPDATE: "/agence/roles/:id",
    DELETE: "/agence/roles/:id",
    AVAILABLE_PERMISSIONS: "/agence/roles/available-permissions",
  },

  // Facturation
  FACTURES: {
    LIST: "/agence/factures",
    GENERATE: "/agence/factures/expedition/:expeditionId",
    DOWNLOAD: "/agence/factures/:id/download",
    UPDATE_STATUT: "/agence/factures/:id/statut",
    SEND_EMAIL: "/agence/factures/:id/send-email",
  },

  // Tarifs
  TARIFS: {
    LIST_BASE: "/tarification/list-simple",
    LIST: "/agence/list-tarifs-simple",
    CREATE_SIMPLE: "/agence/add-tarif-simple",
    UPDATE_SIMPLE: "/agence/edit-tarif-simple/:tarif",
    SHOW: "/agence/show-tarif-simple/:tarif",
    DELETE: "/agence/delete-tarif-simple/:tarif",
    STATUS: "/agence/status-tarif-simple/:tarif",
    List_GROUPAGE_Base: "/tarification/list-groupage",
    List_GROUPAGE: "/agence/list-tarifs-groupage",
    Create_GROUPAGE: "/agence/add-tarif-groupage",
    Update_GROUPAGE: "/agence/edit-tarif-groupage/:tarif",
    Show_GROUPAGE: "/agence/show-tarif-groupage/:tarif",
    Delete_GROUPAGE: "/agence/delete-tarif-groupage/:tarif",
    Status_GROUPAGE: "/agence/status-tarif-groupage/:tarif",
    // Interville : lecture seule, aucune action de modification côté agence
    // (les commissions départ/arrivée sont fixées uniquement par le backoffice).
    LIST_INTERVILLE: "/agence/list-tarifs-interville",
    // Formats de colis (Petit/Moyen/Grand par défaut, extensible) : lecture
    // seule, purement informatif - le format est déduit automatiquement à
    // la création (voir ExpeditionTarificationService::determinerFormatColis()).
    LIST_FORMATS_COLIS: "/agence/list-formats-colis",
  },

  // Communes (référentiel géographique, lecture seule côté agence)
  COMMUNES: {
    // Authentifié, résout le backoffice via l'agence déjà rattachée à
    // l'utilisateur connecté - inutilisable tant que l'agence n'existe pas
    // encore (configuration initiale, voir LIST_PUBLIC).
    LIST: "/communes/list",
    // Public, filtré par ?code_pays= explicite : seul moyen de lister les
    // communes AVANT que l'agence ne soit créée (le pays vient d'être
    // choisi dans le formulaire, pas encore persisté en base).
    LIST_PUBLIC: "/communes",
  },

  EXPEDITIONS: {
    CREATE: "/expedition/agence/create",
    SIMULATE: "/expedition/agence/simulate",
    LIST: "/expedition/agence/list",
    LIST_DEMANDES: "/expedition/agence/list?is_demande_client=true&status=en_attente",
    ACCEPT: "/expedition/agence/accept/:id",
    REFUSE: "/expedition/agence/refuse/:id",
    CONFIRM_RECEPTION: "/expedition/agence/confirm-reception-depart/:id",
    RECEIVE_COLIS_DEPART: "/agence/receive-colis-depart",
    LIST_COLIS: "/agence/list-colis",
    LIST_RECEPTION: "/agence/list-colis?a_receptionner=true",
    RECEIVE_COLIS_DESTINATION: "/agence/receive-colis-destination",
    SEND_COLIS_TO_ENTREPOT: "/agence/send-colis-to-entrepot",
    INITIATE_RECUP: "/agence/initier-retrait-colis",
    VERIFY_RECUP: "/agence/valider-retrait-colis",
    SHOW: "/expedition/agence/show/:id",
    DECISION_FRAIS: "/expedition/agence/decision-frais/:id",
    SEND_RECEIPT_PDF: "/agence/factures/expedition/:expeditionId/send-receipt-pdf",
    UPDATE_COLIS: "/expedition/agence/:expeditionId/colis/:colisId",
    SPLIT_COLIS: "/expedition/agence/:expeditionId/colis/:colisId/split",
    RECALCULATE_TARIF: "/expedition/agence/:expeditionId/recalculer-tarif",
    NOTIFY_CLIENT: "/expedition/agence/:expeditionId/notifier-client",
    UPDATE_EXPEDITION_CONTROL: "/expedition/agence/:id/controle",
    // Choix de l'agence d'arrivée (Interville uniquement), par l'agence de
    // départ au contrôle - voir AgenceExpeditionController::choisirAgenceArrivee.
    CHOISIR_AGENCE_ARRIVEE: "/expedition/agence/:id/choisir-agence-arrivee",
    // Confirmation du départ (Interville uniquement) : par l'agence de
    // départ elle-même, jamais le backoffice - voir cahier des charges §8.1
    // et AgenceExpeditionController::confirmerDepart.
    CONFIRMER_DEPART: "/expedition/agence/:id/confirmer-depart",
    // Confirmation de réception à l'arrivée (Interville uniquement) : par
    // l'agence de destination elle-même - voir cahier des charges §8.1
    // et AgenceExpeditionController::confirmReceptionArrivee.
    CONFIRMER_RECEPTION_ARRIVEE: "/expedition/agence/:id/confirmer-reception-arrivee",
    MODIFIER_CONTACT: "/agence/expedition/:id/modifier-contact",
    DEMANDE_ANNULATION: "/agence/expedition/:id/demande-annulation",
    VALIDER_ANNULATION_CLIENT: "/agence/expedition/:id/valider-annulation-client",
  },

  // Produits
  PRODUCTS: {
    LIST: "/produits/list",
    LIST_CATEGORIES: "/produits/list-categories",
  },

  // Comptabilité
  ACCOUNTING: {
    GET_STATS: "/agence/accounting",
  },

  // Notifications / annonces reçues du backoffice
  NOTIFICATIONS: {
    LIST: "/agence/notifications",
    MARK_READ: "/agence/notifications/:id/lue",
    MARK_ALL_READ: "/agence/notifications/marquer-toutes-lues",
    DELETE: "/agence/notifications/:id",
  },

  // Messagerie avec le backoffice
  MESSAGES: {
    SHOW: "/agence/messages",
    SEND: "/agence/messages",
    SEARCH: "/agence/messages/search",
    UPDATE: "/agence/messages/:id",
    DELETE: "/agence/messages/:id",
  },
};

/**
 * Utilitaire pour formater l'URL du logo
 * @param {string} path - Chemin relatif du logo
 * @returns {string|null} - URL complète du logo
 */
export const getLogoUrl = (path) => {
  if (!path) return null;

  // Sécurité: si path n'est pas une chaîne (ex: objet File lors d'un upload en cours)
  if (typeof path !== 'string') {
    if (path instanceof File || path instanceof Blob) {
      try {
        return URL.createObjectURL(path);
      } catch (e) {
        return null;
      }
    }
    return null;
  }

  // Si c'est une URL absolue (contient http)
  if (path.startsWith("http")) {
    // Si c'est une URL Supabase, on la laisse telle quelle
    if (path.includes("supabase.co")) {
      return path;
    }
    // Si l'URL contient /storage/, on la transforme en chemin relatif pour passer par notre proxy local
    // Cela règle les problèmes de certificats SSL non valides sur les hostnames AWS EC2 par défaut
    if (path.includes("/storage/")) {
      const storageMatch = path.match(/\/storage\/(.*)/);
      if (storageMatch && storageMatch[1]) {
        return `/storage/${storageMatch[1]}`;
      }
    }
    return path;
  }

  if (path.startsWith("data:")) return path; // Pour les previews base64

  // Nettoyer le chemin pour éviter les doublons de /storage/
  let cleanPath = path;
  if (cleanPath.startsWith("/storage/")) {
    cleanPath = cleanPath.substring(9);
  } else if (cleanPath.startsWith("storage/")) {
    cleanPath = cleanPath.substring(8);
  }

  // S'assurer qu'il n'y a pas de slash au début de cleanPath
  if (cleanPath.startsWith("/")) {
    cleanPath = cleanPath.substring(1);
  }

  // Retourner un chemin relatif vers le proxy Vite (/storage/...)
  // Le proxy se chargera d'ajouter les headers nécessaires
  return `/storage/${cleanPath}`;
};


