import { apiService } from "../apiService";
import { API_ENDPOINTS } from "../apiConfig";

// Réception en masse par lots : une seule requête pour ~170 colis dépasse le
// délai serveur (30 s).
const RECEPTION_LOT = 40;

async function envoyerParLots(endpoint, codes, messageSucces, messageErreur) {
    let faits = 0;
    let derniere = null;
    for (let i = 0; i < codes.length; i += RECEPTION_LOT) {
        const lot = codes.slice(i, i + RECEPTION_LOT);
        let erreur = null;
        try {
            derniere = await apiService.put(endpoint, { codes: lot });
            if (derniere?.success === false) erreur = derniere.message;
        } catch (e) {
            erreur = e.message;
        }
        if (erreur !== null) {
            return {
                success: false,
                message: faits > 0
                    ? `${faits} colis réceptionnés sur ${codes.length}, puis échec : ${erreur || messageErreur}. Réessayez pour les colis restants.`
                    : (erreur || messageErreur),
            };
        }
        faits += lot.length;
    }
    return {
        success: true,
        data: derniere?.data || derniere,
        message: codes.length > RECEPTION_LOT ? `${codes.length} colis réceptionnés.` : (derniere?.message || messageSucces),
    };
}

/**
 * Module de gestion des expéditions
 */
export const expeditionsApi = {
    /**
     * Créer une nouvelle expédition
     * @param {Object} expeditionData - Données de l'expédition et des colis
     * @returns {Promise<Object>}
     */
    async createExpedition(expeditionData) {
        try {
            const hasPhotos = (expeditionData.colis || []).some((c) => c.photo instanceof File);

            let payload = expeditionData;
            if (hasPhotos) {
                // Notation crochets (colis[0][poids], colis[0][articles][0][produit_id]...) :
                // un objet envoyé en JSON string serait écrasé côté Laravel par le tableau
                // des fichiers colis[i][photo] (array_replace_recursive), perdant poids/articles.
                const fd = new FormData();
                const append = (key, val) => {
                    if (val === null || val === undefined) return;
                    if (val instanceof File) fd.append(key, val);
                    // FormData transforme false en "false", refusé par la règle Laravel 'boolean'
                    else if (typeof val === 'boolean') fd.append(key, val ? '1' : '0');
                    else if (typeof val === 'object') Object.entries(val).forEach(([k, v]) => append(`${key}[${k}]`, v));
                    else fd.append(key, val);
                };
                Object.entries(expeditionData).forEach(([key, val]) => append(key, val));
                payload = fd;
            }

            const response = await apiService.post(
                API_ENDPOINTS.EXPEDITIONS.CREATE,
                payload
            );

            // console.log("API Response for createExpedition:", response);

            return {
                success: response.success !== false,
                data: response.data || response,
                message: response.message || "Expédition créée avec succès",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la création de l'expédition",
            };
        }
    },

    /**
     * Simuler le tarif d'une expédition
     * @param {Object} expeditionData - Données de simulation
     * @returns {Promise<Object>}
     */
    async simulateExpedition(expeditionData) {
        try {
            const response = await apiService.post(
                API_ENDPOINTS.EXPEDITIONS.SIMULATE,
                expeditionData
            );

            return {
                success: response.success !== false,
                data: response.data || response,
                message: response.message,
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la simulation",
            };
        }
    },

    /**
     * Lister les expéditions de l'agence avec pagination et filtres
     * @param {Object} params - Paramètres de filtrage (page, date_debut, date_fin, mode)
     *   mode: 'depart' (créées par l'agence) | 'reception' (agence destinataire) |
     *         omis = toutes (union des deux, comportement par défaut du backend)
     * @returns {Promise<Object>}
     */
    async listExpeditions(params = {}) {
        try {
            const queryParams = new URLSearchParams();
            if (params.page) queryParams.append('page', params.page);
            if (params.date_debut) queryParams.append('date_debut', params.date_debut);
            if (params.date_fin) queryParams.append('date_fin', params.date_fin);
            if (params.mode) queryParams.append('mode', params.mode);
            if (params.status) queryParams.append('status', params.status);
            if (params.type_expedition) queryParams.append('type_expedition', params.type_expedition);
            if (params.per_page) queryParams.append('per_page', params.per_page);
            if (params.search) queryParams.append('search', params.search);

            const queryString = queryParams.toString();
            const url = `${API_ENDPOINTS.EXPEDITIONS.LIST}${queryString ? `?${queryString}` : ''}`;

            const response = await apiService.get(url);
            console.log("response Liste Expeditions", response);

            return {
                success: response.success !== false,
                data: response.data || [],
                meta: response.meta || null,
                message: response.message
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la récupération des expéditions",
            };
        }
    },

    /**
     * Récupérer les détails d'une expédition
     * @param {string} id - ID de l'expédition
     * @returns {Promise<Object>}
     */
    async getExpedition(id) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.SHOW.replace(':id', id);
            console.log(`🔍 Chargement des détails de l'expédition ${id}...`);
            const response = await apiService.get(url);

            console.log(`✅ Détails de l'expédition ${id} chargés avec succès`);
            // L'API retourne {success, message, expedition}
            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                message: response.message
            };
        } catch (error) {
            console.error(`❌ Erreur lors du chargement de l'expédition ${id}:`, error);
            
            // Gestion spécifique des erreurs 520 (Cloudflare/Render)
            if (error.status === 520) {
                return {
                    success: false,
                    message: "Le serveur est temporairement indisponible. Veuillez réessayer dans quelques instants.",
                    error: error
                };
            }
            
            return {
                success: false,
                message: error.message || "Erreur lors de la récupération des détails",
                error: error
            };
        }
    },

    /**
     * Lister tous les colis de l'agence avec pagination et filtres
     * @param {Object} params - Paramètres de filtrage (page, date_debut, date_fin)
     * @returns {Promise<Object>}
     */
    async listColis(params = {}) {
        try {
            const queryParams = new URLSearchParams();
            // Append all params to query string
            Object.keys(params).forEach(key => {
                if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
                    queryParams.append(key, params[key]);
                }
            });

            const queryString = queryParams.toString();
            const url = `${API_ENDPOINTS.EXPEDITIONS.LIST_COLIS}${queryString ? `?${queryString}` : ''}`;

            const response = await apiService.get(url);
             console.log("response Liste Colis", response);

            return {
                success: response.success !== false,
                data: response.data || [],
                meta: response.meta || null,
                message: response.message
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la récupération des colis",
            };
        }
    },

    /**
     * Lister les demandes d'expédition des clients
     * @param {Object} params - Paramètres de filtrage (page)
     * @returns {Promise<Object>}
     */
    async listDemandes(params = {}) {
        try {
            const queryParams = new URLSearchParams();
            if (params.page) queryParams.append('page', params.page);

            const queryString = queryParams.toString();
            // L'URL LIST_DEMANDES contient déjà les filtres is_demande_client=true&status=en_attente
            const url = `${API_ENDPOINTS.EXPEDITIONS.LIST_DEMANDES}${queryString ? `&${queryString}` : ''}`;

            console.log("🔍 Appel API Demandes - URL:", url);
            const response = await apiService.get(url);
            console.log("✅ Réponse API Demandes:", response);

            return {
                success: response.success !== false,
                data: response.data || [],
                meta: response.meta || null,
                message: response.message
            };
        } catch (error) {
            console.error("❌ Erreur API Demandes:", error);
            return {
                success: false,
                message: error.message || "Erreur lors de la récupération des demandes",
            };
        }
    },

    /**
     * Accepter une demande d'expédition
     * @param {string} id - ID de l'expédition
     * @returns {Promise<Object>}
     */
    async acceptDemande(id) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.ACCEPT.replace(':id', id);
            const response = await apiService.put(url, {});

            return {
                success: response.success !== false,
                data: response.data || response,
                message: response.message || "Demande acceptée avec succès"
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de l'acceptation de la demande",
            };
        }
    },

    /**
     * Refuser une demande d'expédition
     * @param {string} id - ID de l'expédition
     * @returns {Promise<Object>}
     */
    async refuseDemande(id, data = {}) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.REFUSE.replace(':id', id);
            const response = await apiService.put(url, data);

            return {
                success: response.success !== false,
                data: response.data || response,
                message: response.message || "Demande refusée avec succès"
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors du refus de la demande",
            };
        }
    },

    /**
     * Confirmer la réception d'une expédition
     * @param {string} id - ID de l'expédition
     * @returns {Promise<Object>}
     */
    async confirmReception(id) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.CONFIRM_RECEPTION.replace(':id', id);
            const response = await apiService.put(url, {});

            return {
                success: response.success !== false,
                data: response.data || response,
                message: response.message || "Réception confirmée avec succès"
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la confirmation de la réception",
            };
        }
    },

    /**
     * Choisir comment les frais annexes (fixés par le backoffice) sont réglés :
     * payés maintenant par le client, ou à percevoir à l'arrivée.
     * @param {string} id - ID de l'expédition
     * @param {'paye_maintenant'|'a_percevoir_arrivee'} decision
     * @returns {Promise<Object>}
     */
    async decisionFraisAnnexes(id, decision) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.DECISION_FRAIS.replace(':id', id);
            const response = await apiService.put(url, { decision });

            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                message: response.message || "Décision enregistrée avec succès"
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de l'enregistrement de la décision",
            };
        }
    },

    /**
     * Marquer des colis comme reçus à l'agence pour le départ
     * @param {Array<string>} codes - Liste des codes colis
     * @returns {Promise<Object>}
     */
    async receiveColisDepart(codes) {
        return envoyerParLots(API_ENDPOINTS.EXPEDITIONS.RECEIVE_COLIS_DEPART, codes, "Colis marqués comme reçus", "Erreur lors de la réception des colis");
    },

    /**
     * Lister les expéditions à réceptionner
     * @param {Object} params - Paramètres de filtrage (page)
     * @returns {Promise<Object>}
     */
    async listExpeditionsReception(params = {}) {
        try {
            const queryParams = new URLSearchParams();
            // Append all params to query string
            Object.keys(params).forEach(key => {
                if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
                    queryParams.append(key, params[key]);
                }
            });

            const queryString = queryParams.toString();
            const url = `${API_ENDPOINTS.EXPEDITIONS.LIST_RECEPTION}${queryString ? `&${queryString}` : ''}`;

            const response = await apiService.get(url);
            console.log("response Liste Expeditions Reception", response);

            return {
                success: response.success !== false,
                data: response.data || [],
                meta: response.meta || null,
                message: response.message
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la récupération des expéditions à réceptionner",
            };
        }
    },

    /**
     * Valider la réception des colis à destination
     * @param {Array<string>} codes - Liste des codes colis
     * @returns {Promise<Object>}
     */
    async receiveColisDestination(codes) {
        return envoyerParLots(API_ENDPOINTS.EXPEDITIONS.RECEIVE_COLIS_DESTINATION, codes, "Colis marqués comme reçus à destination", "Erreur lors de la réception des colis à destination");
    },

    /**
     * Envoyer des colis à l'entrepôt
     * @param {Array<string>} codes - Liste des codes colis
     * @returns {Promise<Object>}
     */
    async sendColisToEntrepot(codes) {
        try {
            const response = await apiService.put (
                API_ENDPOINTS.EXPEDITIONS.SEND_COLIS_TO_ENTREPOT,
                { codes }
            );

            return {
                success: response.success !== false,
                data: response.data || response,
                message: response.message || "Colis envoyés à l'entrepôt"
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de l'envoi des colis à l'entrepôt",
            };
        }
    },

    /**
     * Initier le retrait de colis (Envoi OTP)
     * @param {Array<string>} codes - Liste des codes colis
     * @returns {Promise<Object>}
     */
    async initiateRecupColis(codes) {
        try {
            const response = await apiService.post(
                API_ENDPOINTS.EXPEDITIONS.INITIATE_RECUP,
                { codes }
            );
            return {
                success: response.success !== false,
                data: response.data || response,
                message: response.message || "Code de validation envoyé au client"
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de l'envoi du code de validation",
            };
        }
    },

    /**
     * Valider le retrait de colis avec OTP
     * @param {Array<string>} codes - Liste des codes colis
     * @param {string} otp - Code OTP
     * @returns {Promise<Object>}
     */
    async verifyRecupColis(codes, otp, statut_paiement = null) {
        try {
            const body = { codes, otp };
            if (statut_paiement) {
                body.statut_paiement = statut_paiement;
            }
            const response = await apiService.post(
                API_ENDPOINTS.EXPEDITIONS.VERIFY_RECUP,
                body
            );
            return {
                success: response.success !== false,
                data: response.data || response,
                message: response.message || "Colis marqués comme retirés avec succès"
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la validation du retrait",
            };
        }
    },

    /**
     * Envoie par email le reçu PDF (déjà généré côté frontend, identique à
     * celui imprimé) au destinataire d'une expédition.
     * @param {string} expeditionId
     * @param {Blob} pdfBlob - Le PDF généré via utils/domToPdf.js
     * @returns {Promise<Object>}
     */
    async sendReceiptPdf(expeditionId, pdfBlob) {
        try {
            const formData = new FormData();
            formData.append('pdf', pdfBlob, 'recu.pdf');

            const url = API_ENDPOINTS.EXPEDITIONS.SEND_RECEIPT_PDF.replace(':expeditionId', expeditionId);
            const response = await apiService.post(url, formData);

            return {
                success: response.success !== false,
                message: response.message || "Reçu envoyé par email",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de l'envoi du reçu par email",
            };
        }
    },

    /**
     * Modifier poids/dimensions/frais d'emballage d'un colis (contrôle physique)
     * @param {string} expeditionId
     * @param {string} colisId
     * @param {Object} data - champs a modifier (poids, longueur, largeur, hauteur, prix_emballage, designation, category_id)
     * @returns {Promise<Object>}
     */
    async updateColis(expeditionId, colisId, data) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.UPDATE_COLIS
                .replace(':expeditionId', expeditionId)
                .replace(':colisId', colisId);
            const response = await apiService.put(url, data);

            return {
                success: response.success !== false,
                data: response.colis || response.data || response,
                message: response.message || "Colis mis à jour",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la mise à jour du colis",
            };
        }
    },

    /**
     * Scinder un colis en plusieurs colis distincts
     * @param {string} expeditionId
     * @param {string} colisId
     * @param {Array<Object>} colis - liste des nouveaux colis (poids, longueur, largeur, hauteur, prix_emballage, designation)
     * @returns {Promise<Object>}
     */
    async splitColis(expeditionId, colisId, colis) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.SPLIT_COLIS
                .replace(':expeditionId', expeditionId)
                .replace(':colisId', colisId);
            const response = await apiService.post(url, { colis });

            return {
                success: response.success !== false,
                data: response.colis || response.data || response,
                message: response.message || "Colis scindé avec succès",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la scission du colis",
            };
        }
    },

    /**
     * Recalculer le tarif de l'expédition après contrôle des colis
     * @param {string} expeditionId
     * @returns {Promise<Object>}
     */
    async recalculateTarif(expeditionId) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.RECALCULATE_TARIF.replace(':expeditionId', expeditionId);
            const response = await apiService.post(url, {});

            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                montantAvant: response.montant_avant,
                montantApres: response.montant_apres,
                message: response.message || "Tarif recalculé",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors du recalcul du tarif",
            };
        }
    },

    /**
     * Notifier le client du montant final après contrôle
     * @param {string} expeditionId
     * @param {number} [montantAvant] montant que le client connaissait avant le contrôle
     * @returns {Promise<Object>}
     */
    async notifyClient(expeditionId, montantAvant) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.NOTIFY_CLIENT.replace(':expeditionId', expeditionId);
            const response = await apiService.post(url, montantAvant !== undefined ? { montant_avant: montantAvant } : {});
            return { success: response.success !== false, message: response.message };
        } catch (error) {
            return { success: false, message: error.message || "Erreur lors de l'envoi de la notification" };
        }
    },

    /**
     * Modifier l'expédition complète (type, expéditeur, destinataire, pays,
     * paiement/livraison) avec recalcul automatique du tarif dans le même appel.
     * @param {string} expeditionId
     * @param {Object} data - champs à modifier (voir formulaire de création),
     *   plus éventuellement colis_categories: { [colisId]: categoryId } pour
     *   renseigner la catégorie d'un colis existant si le nouveau type l'exige.
     * @returns {Promise<Object>}
     */
    async updateExpedition(expeditionId, data) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.UPDATE_EXPEDITION_CONTROL.replace(':id', expeditionId);
            const response = await apiService.put(url, data);

            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                montantAvant: response.montant_avant,
                montantApres: response.montant_apres,
                message: response.message || "Expédition mise à jour",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la mise à jour de l'expédition",
                errors: error.errors || error.response?.data?.errors,
            };
        }
    },

    /**
     * Choix de l'agence d'arrivée pour une expédition Interville (par
     * l'agence de départ, au contrôle, parmi les agences actives de la
     * commune de destination déjà choisie par le client).
     * @param {string} expeditionId
     * @param {string} agenceArriveeId
     * @returns {Promise<Object>}
     */
    async choisirAgenceArrivee(expeditionId, agenceArriveeId) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.CHOISIR_AGENCE_ARRIVEE.replace(':id', expeditionId);
            const response = await apiService.post(url, { agence_arrivee_id: agenceArriveeId });

            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                message: response.message || "Agence d'arrivée renseignée",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors du choix de l'agence d'arrivée",
                errors: error.errors || error.response?.data?.errors,
            };
        }
    },

    /**
     * Confirme le départ d'une expédition Interville, par l'agence de
     * départ elle-même.
     * @param {string} expeditionId
     * @returns {Promise<Object>}
     */
    async confirmerDepart(expeditionId) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.CONFIRMER_DEPART.replace(':id', expeditionId);
            const response = await apiService.put(url);

            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                message: response.message || "Départ confirmé",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la confirmation du départ",
                errors: error.errors || error.response?.data?.errors,
            };
        }
    },

    /**
     * Confirme la réception d'une expédition Interville à l'arrivée, par
     * l'agence de destination elle-même.
     * @param {string} expeditionId
     * @returns {Promise<Object>}
     */
    async confirmerReceptionArrivee(expeditionId) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.CONFIRMER_RECEPTION_ARRIVEE.replace(':id', expeditionId);
            const response = await apiService.put(url);

            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                message: response.message || "Réception confirmée",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la confirmation de réception",
                errors: error.errors || error.response?.data?.errors,
            };
        }
    },

    async modifierContact(expeditionId, data) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.MODIFIER_CONTACT.replace(':id', expeditionId);
            const response = await apiService.put(url, data);
            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                message: response.message || "Contact modifié",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la modification",
                errors: error.errors || error.response?.data?.errors,
            };
        }
    },

    async demandeAnnulation(expeditionId, motif) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.DEMANDE_ANNULATION.replace(':id', expeditionId);
            const response = await apiService.post(url, { motif });
            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                message: response.message || "Demande envoyée",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la demande d'annulation",
                errors: error.errors || error.response?.data?.errors,
            };
        }
    },

    async validerAnnulationClient(expeditionId, action, motifRefus = null) {
        try {
            const url = API_ENDPOINTS.EXPEDITIONS.VALIDER_ANNULATION_CLIENT.replace(':id', expeditionId);
            const response = await apiService.post(url, { action, motif_refus: motifRefus });
            return {
                success: response.success !== false,
                data: response.expedition || response.data || response,
                message: response.message || "Décision enregistrée",
            };
        } catch (error) {
            return {
                success: false,
                message: error.message || "Erreur lors de la validation",
                errors: error.errors || error.response?.data?.errors,
            };
        }
    },
};
