import React, { useEffect } from 'react';
import { useDispatch } from 'react-redux';
import Spinner from '../components/common/Spinner';
import { useParams, useNavigate } from 'react-router-dom';
import ConfirmationModal from '../components/ConfirmationModal';
import { useExpedition } from '../hooks/useExpedition';
import { useAgency } from '../hooks/useAgency';
import { useAuth } from '../hooks/useAuth';
import { useWebSocket } from '../hooks/useWebSocket';
import { useRealtimeRefetch } from '../hooks/useRealtimeRefetch';
import { realtimeExpeditionPatched } from '../store/slices/expeditionSlice';
import PrintSuccessModal from '../components/Receipts/PrintSuccessModal';
import { getLogoUrl } from '../utils/apiConfig';
import { getCurrencyLabel } from '../utils/format';
import ConvertedAmount from '../components/common/ConvertedAmount';
import { toast } from '../utils/toast';
import { Copy, Loader2, MapPinned } from 'lucide-react';
import { Button, PageHeader } from "../components/ui";
import { getCountryName } from '../utils/countries';
import {
    StatusOverview,
    ParcelTable,
    ContactCard,
    FinanceCard
} from '../components/expedition';
import FraisDecisionModal from '../components/transaction/FraisDecisionModal';
import PreuvesPaiementCard from '../components/paiements/PreuvesPaiementCard';
import useHasPermission from '../hooks/useHasPermission';
import SearchableDropdown from '../components/common/SearchableDropdown';
import { expeditionsApi } from '../utils/api/expeditions';
import { agencesApi } from '../utils/api/agences';

/**
 * 🚀 PAGE DÉTAIL EXPÉDITION - VERSION REFACTORISÉE
 * 
 * Objectifs :
 * - Ultra lisible (< 3 secondes)
 * - Orientée ACTION
 * - Structurée par logique métier
 * - Design moderne SaaS
 */
const ExpeditionDetails = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const { currentUser } = useAuth();
    const canAccept = useHasPermission("demandes.accept");
    const canRefuse = useHasPermission("demandes.refuse");
    const canControl = useHasPermission("expeditions.control");
    const {
        currentExpedition,
        expeditions: listeExpeditions,
        demandes: listeDemandes,
        getExpeditionDetails,
        acceptDemande,
        refuseDemande,
        confirmReception,
        message,
        error,
        resetStatus,
        recordTransaction
    } = useExpedition();
    const { data: agencyData, fetchAgencyData } = useAgency();

    // L'API est toujours appelée à l'ouverture ; les données de la liste
    // d'origine ne servent que si ce chargement échoue.
    const [chargement, setChargement] = React.useState('loading'); // 'loading' | 'ok' | 'failed'
    const expedition = chargement === 'ok'
        ? (String(currentExpedition?.id) === String(id) ? currentExpedition : null)
        : chargement === 'failed'
            ? ([...(listeExpeditions || []), ...(listeDemandes || [])].find((e) => String(e.id) === String(id)) || null)
            : null;

    // Cette page affiche state.expedition.currentExpedition, un state distinct
    // de celui patché par le hook websocket global (App.jsx) - sans cette
    // écoute dédiée, les frais annexes/statut/paiement affichés ici restaient
    // figés sur l'ancienne valeur tant que la page n'était pas rechargée.
    useWebSocket(
        currentUser?.agence_id,
        {
            onExpeditionFraisUpdated: (data) => {
                const updated = Array.isArray(data) ? data[0] : data;
                if (updated) dispatch(realtimeExpeditionPatched(updated));
            },
            onExpeditionStatusChanged: (data) => {
                const updated = Array.isArray(data) ? data[0] : data;
                if (updated) dispatch(realtimeExpeditionPatched(updated));
            },
            onExpeditionPaymentConfirmed: (data) => {
                const updated = Array.isArray(data) ? data[0] : data;
                if (updated) dispatch(realtimeExpeditionPatched(updated));
            },
        },
        !!currentUser?.agence_id
    );

    // Recharge le détail quand un événement concerne CETTE expédition (ou l'un
    // de ses colis), y compris les actions sans handler dédié ci-dessus
    // (réception de colis, dépôt livreur, retrait...).
    useRealtimeRefetch(() => getExpeditionDetails(id), {
        enabled: !!id,
        match: (p) => (p.ids || []).includes(id)
            || (p.data || []).some((d) => d?.expedition_id === id || d?.id === id),
    });

    // États des modales
    const [isRefuseModalOpen, setIsRefuseModalOpen] = React.useState(false);
    const [isAcceptModalOpen, setIsAcceptModalOpen] = React.useState(false);
    const [isConfirmReceptionModalOpen, setIsConfirmReceptionModalOpen] = React.useState(false);
    const [isTransactionModalOpen, setIsTransactionModalOpen] = React.useState(false);
    const [showPrintModal, setShowPrintModal] = React.useState(false);
    const [transactionType, setTransactionType] = React.useState(null);
    const [paymentMethod, setPaymentMethod] = React.useState('cash');
    const [paymentReference, setPaymentReference] = React.useState("");
    const [isProcessing, setIsProcessing] = React.useState(false);
    const [motifRefus, setMotifRefus] = React.useState("");
    const [isFraisDecisionModalOpen, setIsFraisDecisionModalOpen] = React.useState(false);

    // Agence d'arrivée (Interville uniquement) : choisie par l'agence de
    // départ parmi les agences actives de la commune de destination déjà
    // choisie par le client - affichée ici (page systématiquement visitée)
    // plutôt que seulement dans l'écran Contrôle (optionnel), le départ
    // étant bloqué côté backend tant qu'elle n'est pas renseignée.
    const [agencesArrivee, setAgencesArrivee] = React.useState([]);
    const [isLoadingAgencesArrivee, setIsLoadingAgencesArrivee] = React.useState(false);
    const [isSavingAgenceArrivee, setIsSavingAgenceArrivee] = React.useState(false);

    // Chargement des données
    useEffect(() => {
        if (!id) return;
        setChargement('loading');
        getExpeditionDetails(id).then((action) => {
            setChargement(action.meta?.requestStatus === 'rejected' ? 'failed' : 'ok');
        });
    }, [id, getExpeditionDetails]);

    useEffect(() => {
        fetchAgencyData();
    }, [fetchAgencyData]);

    const communeArriveeId = expedition?.destinataire?.commune_id;
    useEffect(() => {
        if (expedition?.type_expedition !== 'interville' || !communeArriveeId) {
            setAgencesArrivee([]);
            return;
        }
        setIsLoadingAgencesArrivee(true);
        agencesApi.getAgencesByCommune(communeArriveeId).then((result) => {
            if (result.success) setAgencesArrivee(result.data);
            else toast.error(result.message);
        }).finally(() => setIsLoadingAgencesArrivee(false));
    }, [expedition?.type_expedition, communeArriveeId]);

    const saveAgenceArrivee = async (agenceId) => {
        setIsSavingAgenceArrivee(true);
        try {
            const result = await expeditionsApi.choisirAgenceArrivee(expedition.id, agenceId);
            if (result.success) {
                toast.success(result.message);
                getExpeditionDetails(id);
            } else {
                toast.error(result.message);
            }
        } finally {
            setIsSavingAgenceArrivee(false);
        }
    };

    const [isConfirmingDepart, setIsConfirmingDepart] = React.useState(false);
    const handleConfirmerDepart = async () => {
        setIsConfirmingDepart(true);
        try {
            const result = await expeditionsApi.confirmerDepart(expedition.id);
            if (result.success) {
                toast.success(result.message);
                getExpeditionDetails(id);
            } else {
                toast.error(result.message);
            }
        } finally {
            setIsConfirmingDepart(false);
        }
    };

    const [isConfirmingReceptionArrivee, setIsConfirmingReceptionArrivee] = React.useState(false);

    // Modifier contact
    const [isModifierContactOpen, setIsModifierContactOpen] = React.useState(false);
    const [contactForm, setContactForm] = React.useState({ type: 'expediteur', nom_prenom: '', telephone: '', email: '' });
    const [isSavingContact, setIsSavingContact] = React.useState(false);

    const handleOpenModifierContact = (type) => {
        const src = type === 'expediteur' ? expediteur : destinataire;
        setContactForm({ type, nom_prenom: src?.nom_prenom || '', telephone: src?.telephone || '', email: src?.email || '' });
        setIsModifierContactOpen(true);
    };

    const handleSaveContact = async () => {
        setIsSavingContact(true);
        try {
            const payload = { [contactForm.type]: { nom_prenom: contactForm.nom_prenom, telephone: contactForm.telephone, email: contactForm.email || null } };
            const result = await expeditionsApi.modifierContact(expedition.id, payload);
            if (result.success) {
                toast.success(result.message);
                getExpeditionDetails(id);
                setIsModifierContactOpen(false);
            } else {
                toast.error(result.message);
            }
        } finally {
            setIsSavingContact(false);
        }
    };

    // Annulation
    const [isAnnulationOpen, setIsAnnulationOpen] = React.useState(false);
    const [motifAnnulation, setMotifAnnulation] = React.useState('');
    const [isSubmittingAnnulation, setIsSubmittingAnnulation] = React.useState(false);

    const handleDemandeAnnulation = async () => {
        if (!motifAnnulation.trim()) return;
        setIsSubmittingAnnulation(true);
        try {
            const result = await expeditionsApi.demandeAnnulation(expedition.id, motifAnnulation.trim());
            if (result.success) {
                toast.success(result.message);
                getExpeditionDetails(id);
                setIsAnnulationOpen(false);
                setMotifAnnulation('');
            } else {
                toast.error(result.message);
            }
        } finally {
            setIsSubmittingAnnulation(false);
        }
    };

    // Valider/rejeter annulation client (agence a le colis)
    const [isValidationAnnulationOpen, setIsValidationAnnulationOpen] = React.useState(false);
    const [motifRefusAnnulation, setMotifRefusAnnulation] = React.useState('');
    const [isValidatingAnnulation, setIsValidatingAnnulation] = React.useState(false);

    const handleValiderAnnulation = async (action) => {
        setIsValidatingAnnulation(true);
        try {
            const result = await expeditionsApi.validerAnnulationClient(expedition.id, action, action === 'rejeter' ? motifRefusAnnulation : null);
            if (result.success) {
                toast.success(result.message);
                getExpeditionDetails(id);
                setIsValidationAnnulationOpen(false);
                setMotifRefusAnnulation('');
            } else {
                toast.error(result.message);
            }
        } finally {
            setIsValidatingAnnulation(false);
        }
    };
    const handleConfirmerReceptionArrivee = async () => {
        setIsConfirmingReceptionArrivee(true);
        try {
            const result = await expeditionsApi.confirmerReceptionArrivee(expedition.id);
            if (result.success) {
                toast.success(result.message);
                getExpeditionDetails(id);
            } else {
                toast.error(result.message);
            }
        } finally {
            setIsConfirmingReceptionArrivee(false);
        }
    };

    // Gestion des transactions
    const handleRecordTransaction = (type) => {
        setTransactionType(type);
        setPaymentReference("");
        setIsTransactionModalOpen(true);
    };

    const confirmTransaction = async () => {
        setIsProcessing(true);
        try {
            const amount = transactionType === 'frais_annexes' 
                ? expedition.frais_annexes 
                : expedition.montant_expedition;

            const result = await recordTransaction({
                expedition_id: expedition.id,
                amount: amount,
                payment_method: paymentMethod,
                reference: paymentMethod === 'mobile_money' ? paymentReference : null,
                payment_object: transactionType,
                type: "encaissement"
            });

            if (result.payload?.success || !result.error) {
                toast.success("Transaction enregistrée avec succès");
                getExpeditionDetails(expedition.id);
                setIsTransactionModalOpen(false);
            }
        } catch (err) {
            console.error(err);
        } finally {
            setIsProcessing(false);
        }
    };

    // Gestion des messages
    useEffect(() => {
        if (message) {
            toast.success(message);
            resetStatus();
        }
    }, [message, resetStatus]);

    useEffect(() => {
        if (error) {
            toast.error(error);
            resetStatus();
        }
    }, [error, resetStatus]);

    // Formatage
    const formatDate = (dateString) => {
        if (!dateString) return "N/A";
        return new Date(dateString).toLocaleDateString('fr-FR', {
            day: '2-digit', month: '2-digit', year: 'numeric',
            hour: '2-digit', minute: '2-digit'
        });
    };

    // Montant dans sa devise d'origine (celle du pays de départ de cette
    // expédition, voir expedition.devise_origine) - utilisé dans du texte
    // simple (modals de confirmation) où <ConvertedAmount> ne peut pas
    // s'utiliser (hooks React impossibles hors JSX).
    const formatCurrency = (amount) => {
        return `${new Intl.NumberFormat('fr-FR').format(amount || 0)} ${getCurrencyLabel(expedition?.devise_origine)}`;
    };

    // Normalisation des données
    const expediteur = expedition?.expediteur || {
        nom_prenom: expedition?.expediteur_nom_prenom,
        telephone: expedition?.expediteur_telephone,
        email: expedition?.expediteur_email,
        adresse: expedition?.expediteur_adresse,
        quartier: expedition?.expediteur_quartier,
        code_postal: expedition?.expediteur_code_postal,
        ville: expedition?.expediteur_ville,
        numero_piece_identite: expedition?.expediteur_numero_piece_identite,
        date_expiration_piece_identite: expedition?.expediteur_date_expiration_piece_identite
    };

    const destinataire = expedition?.destinataire || {
        nom_prenom: expedition?.destinataire_nom_prenom,
        telephone: expedition?.destinataire_telephone,
        email: expedition?.destinataire_email,
        adresse: expedition?.destinataire_adresse,
        quartier: expedition?.destinataire_quartier,
        code_postal: expedition?.destinataire_code_postal,
        ville: expedition?.destinataire_ville
    };

    // Loading state : uniquement au tout premier chargement (pas d'expédition
    // en mémoire). `status` est partagé par toutes les actions du slice
    // (transaction, accept/refuse, etc.) - s'y fier ici ferait disparaître
    // toute la page à chaque refetch silencieux déclenché après une action
    // annexe (ex: enregistrement d'une transaction de paiement).
    if (!expedition) {
        if (chargement === 'failed') {
            return (
                <div className="flex flex-col items-center justify-center min-h-[400px] gap-3">
                    <p className="text-sm font-medium text-slate-600">Impossible de charger cette expédition.</p>
                    <button onClick={() => navigate(-1)} className="text-sm font-semibold text-indigo-600">Retour</button>
                </div>
            );
        }
        return (
            <div className="flex flex-col items-center justify-center min-h-[400px]">
                <Spinner size="xl" color="indigo" />
                <p className="mt-4 text-sm font-medium text-slate-500">Chargement des données...</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-transparent">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6">

                {/* 🎯 HEADER COMPACT - Mobile Optimized */}
                <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
                    <div className="px-4 sm:px-6 py-3 sm:py-4">
                        <div className="flex items-start gap-3 sm:gap-4">
                            <PageHeader
                                className="flex-1 min-w-0"
                                onBack={() => navigate(-1)}
                                eyebrow={`Expédition • ${expedition.type_expedition?.replace(/_/g, ' ') || ''}`}
                                title={
                                    <span className="inline-flex items-center gap-2">
                                        {expedition.reference}
                                        <button
                                            className="flex-shrink-0 text-gray-400 hover:text-indigo-600 transition-colors p-1"
                                            onClick={() => {
                                                navigator.clipboard.writeText(expedition.reference);
                                                toast.success('Référence copiée');
                                            }}
                                        >
                                            <Copy className="w-4 h-4" />
                                        </button>
                                    </span>
                                }
                                subtitle={
                                    <>
                                        {expedition.code_suivi_expedition && (
                                            <div className="flex items-center gap-2">
                                                <span>Code de suivi:</span>
                                                <span className="text-xs font-mono font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                                    {expedition.code_suivi_expedition}
                                                </span>
                                                <button
                                                    className="flex-shrink-0 text-gray-400 hover:text-emerald-600 transition-colors p-1"
                                                    onClick={() => {
                                                        navigator.clipboard.writeText(expedition.code_suivi_expedition);
                                                        toast.success('Code de suivi copié');
                                                    }}
                                                >
                                                    <Copy className="w-3 h-3" />
                                                </button>
                                            </div>
                                        )}
                                        <div className="mt-1">Créé le {formatDate(expedition.created_at)}</div>
                                    </>
                                }
                            />

                            {/* Actions rapides inline */}
                            <div className="flex-shrink-0 flex flex-wrap items-center gap-2">
                                {/* Reçu imprimable seulement une fois les colis réceptionnés à
                                    l'agence de départ : rien à imprimer tant que la demande est
                                    juste "acceptée" mais pas encore physiquement en agence. */}
                                {!['en_attente', 'accepted'].includes(expedition.statut_expedition) && (
                                    <button
                                        onClick={() => setShowPrintModal(true)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                                        title="Imprimer les reçus"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                                        </svg>
                                        <span className="hidden sm:inline">Reçu</span>
                                    </button>
                                )}
                                {expedition.statut_expedition === 'en_attente' && (
                                    <>
                                        {canRefuse && (
                                            <button
                                                onClick={() => setIsRefuseModalOpen(true)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 transition-colors"
                                            >
                                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                                <span className="hidden sm:inline">Refuser</span>
                                            </button>
                                        )}
                                        {canAccept && (
                                            <button
                                                onClick={() => setIsAcceptModalOpen(true)}
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition-colors"
                                            >
                                                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>
                                                <span className="hidden sm:inline">Accepter</span>
                                            </button>
                                        )}
                                    </>
                                )}

                                {['accepted', 'en_cours_enlevement'].includes(expedition.statut_expedition) && (
                                    <button
                                        onClick={() => setIsConfirmReceptionModalOpen(true)}
                                        disabled={expedition.depot_livreur_attendu}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 shadow-sm transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                        title={expedition.depot_livreur_attendu
                                            ? "Le livreur doit d'abord déclarer avoir récupéré et déposé le colis à l'agence"
                                            : "Confirmer que les colis enlevés chez le client sont arrivés à l'agence, avant de pouvoir les contrôler"}
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8 8-4-4" /></svg>
                                        <span className="hidden sm:inline">{expedition.depot_livreur_attendu ? 'Attente dépôt livreur' : 'Confirmer réception'}</span>
                                    </button>
                                )}

                                {expedition.statut_expedition === 'recu_agence_depart' && canControl && expedition.statut_paiement_expedition !== 'paye' && (
                                    <button
                                        onClick={() => navigate(`/expeditions/${expedition.id}/controle`)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors"
                                        title="Corriger poids/dimensions et scinder les colis avant départ"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.075-.124l-1.217.456a1.125 1.125 0 01-1.37-.49l-1.296-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.28z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /></svg>
                                        <span className="hidden sm:inline">Contrôler</span>
                                    </button>
                                )}

                                {/* Encaisser suppose que les colis ont été réceptionnés à l'agence
                                    (montant encore susceptible de changer avant). */}
                                {!['en_attente', 'accepted', 'en_cours_enlevement', 'en_cours_depot'].includes(expedition.statut_expedition)
                                    && expedition.statut_paiement_expedition !== 'paye'
                                    && !expedition.is_paiement_credit && (
                                    <button
                                        onClick={() => handleRecordTransaction('montant_expedition')}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                        <span className="hidden sm:inline">Encaisser expédition</span>
                                    </button>
                                )}

                                {/* Décision non prise -> "Décider annexes". Une fois la décision
                                    "à percevoir à l'arrivée" prise, statut_paiement_frais reste
                                    en_attente mais il n'y a plus rien à encaisser ici : c'est
                                    l'agence de destination qui règlera avec le destinataire.
                                    Le bouton ne réapparaît donc que si aucune décision n'a
                                    encore été prise (statut_paiement_frais passe directement à
                                    "paye" côté backend pour le choix "payé maintenant", donc ce
                                    cas ne peut plus se présenter une fois décidé). Comme pour le
                                    transport, cette décision n'a de sens qu'une fois la demande
                                    acceptée. */}
                                {expedition.statut_expedition !== 'en_attente'
                                    && parseFloat(expedition.frais_annexes || 0) > 0
                                    && expedition.statut_paiement_frais !== 'paye'
                                    && !expedition.frais_decision_agence_prise && (
                                    <button
                                        onClick={() => setIsFraisDecisionModalOpen(true)}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                        <span className="hidden sm:inline">Décider annexes</span>
                                    </button>
                                )}

                                {/* Modifier contact : disponible tant que pas annulée/livrée */}
                                {!['annulee', 'livree'].includes(expedition.statut_expedition) && (
                                    <button
                                        onClick={() => handleOpenModifierContact('expediteur')}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-50 text-slate-700 border border-slate-200 hover:bg-slate-100 transition-colors"
                                        title="Modifier les informations de l'expéditeur ou du destinataire"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                                        <span className="hidden sm:inline">Modifier contact</span>
                                    </button>
                                )}

                                {/* Demande d'annulation / annulation directe */}
                                {!['annulee', 'livree', 'depart_expedition_succes'].includes(expedition.statut_expedition)
                                    && expedition.demande_annulation_statut !== 'en_attente' && (
                                    <button
                                        onClick={() => { setMotifAnnulation(''); setIsAnnulationOpen(true); }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 transition-colors"
                                        title="Annuler cette expédition"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                        <span className="hidden sm:inline">Annuler expédition</span>
                                    </button>
                                )}

                                {/* Valider/rejeter une demande d'annulation du client */}
                                {expedition.demande_annulation_statut === 'en_attente'
                                    && expedition.demande_annulation_par === 'client' && (
                                    <button
                                        onClick={() => { setMotifRefusAnnulation(''); setIsValidationAnnulationOpen(true); }}
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-orange-50 text-orange-700 border border-orange-200 hover:bg-orange-100 transition-colors"
                                        title="Le client demande l'annulation de cette expédition"
                                    >
                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                                        <span className="hidden sm:inline">Annulation client</span>
                                    </button>
                                )}

                            </div>
                        </div>
                    </div>
                </div>

                {/* 🧭 VUE D'ENSEMBLE (statut + timeline + chiffres clés) */}
                <StatusOverview expedition={expedition} />

                {/* 📍 AGENCE D'ARRIVÉE (Interville uniquement) : le départ est
                    bloqué côté backend tant qu'elle n'est pas renseignée, donc
                    affichée ici même si tout le reste (poids, frais...) est
                    déjà correct et que l'agence n'a aucune raison d'aller dans
                    l'écran Contrôle. N'a de sens qu'une fois la demande
                    acceptée (et idéalement déjà reçue) - rien à choisir tant
                    que le colis n'est même pas encore accepté. */}
                {canControl
                    && expedition.type_expedition === 'interville'
                    && ['accepted', 'recu_agence_depart'].includes(expedition.statut_expedition) && (
                    <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3">
                        <div className="flex items-center gap-2">
                            <MapPinned className="w-4 h-4 text-indigo-600" />
                            <span className="text-sm font-bold text-slate-800">Agence d'arrivée</span>
                            {!expedition.agence_arrivee && (
                                <span className="px-2 py-0.5 bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold uppercase rounded">
                                    À renseigner
                                </span>
                            )}
                        </div>
                        <p className="text-xs text-slate-500">
                            Choisissez l'agence qui réceptionnera ce colis dans la commune de destination.
                            Le départ de l'expédition ne pourra pas être confirmé tant qu'elle n'est pas renseignée.
                        </p>
                        {isLoadingAgencesArrivee ? (
                            <div className="flex items-center gap-2 text-sm text-slate-500">
                                <Loader2 className="w-4 h-4 animate-spin" /> Chargement des agences...
                            </div>
                        ) : agencesArrivee.length === 0 ? (
                            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800">
                                Aucune agence active n'est disponible dans la commune de destination. Contactez le backoffice.
                            </div>
                        ) : (
                            <SearchableDropdown
                                options={agencesArrivee.map((a) => ({ id: a.id, label: `${a.nom_agence} (${a.commune?.nom || a.pays})` }))}
                                onSelect={(option) => saveAgenceArrivee(option.id)}
                                placeholder={
                                    expedition.agence_arrivee
                                        ? `${expedition.agence_arrivee.nom_agence} (${expedition.agence_arrivee.commune?.nom || ''})`
                                        : "Sélectionner une agence..."
                                }
                                disabled={isSavingAgenceArrivee}
                            />
                        )}

                        {/* Confirmer le départ : par l'agence de départ elle-même
                            (cahier des charges §8.1), jamais le backoffice pour
                            Interville. Nécessite l'agence d'arrivée renseignée. */}
                        {['accepted', 'recu_agence_depart'].includes(expedition.statut_expedition)
                            && (expedition.colis || []).some((c) => !c.is_received_by_agence_depart) && (
                            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                Tous les colis doivent être réceptionnés à l'agence avant de confirmer le départ.
                            </p>
                        )}
                        {['accepted', 'recu_agence_depart'].includes(expedition.statut_expedition) && (
                            <Button
                                onClick={handleConfirmerDepart}
                                disabled={
                                    !expedition.agence_arrivee
                                    || isConfirmingDepart
                                    || (expedition.colis || []).some((c) => !c.is_received_by_agence_depart)
                                }
                                className="w-full sm:w-auto"
                            >
                                {isConfirmingDepart ? (
                                    <span className="inline-flex items-center gap-2">
                                        <Loader2 className="w-4 h-4 animate-spin" /> Confirmation...
                                    </span>
                                ) : "Confirmer le départ"}
                            </Button>
                        )}
                    </div>
                )}

                {/* 📍 RÉCEPTION À L'ARRIVÉE (Interville uniquement, côté agence de
                    destination) : cahier des charges §8.1 étape 5 - l'agence
                    d'arrivée réceptionne et valide elle-même, jamais le
                    backoffice. Distinct du bloc ci-dessus (agence de départ). */}
                {canControl
                    && expedition.type_expedition === 'interville'
                    && expedition.agence_arrivee?.id === currentUser?.agence_id
                    && expedition.statut_expedition === 'depart_expedition_succes' && (
                    <div className="bg-white border border-slate-200 rounded-lg p-4 sm:p-5 space-y-3">
                        <div className="flex items-center gap-2">
                            <MapPinned className="w-4 h-4 text-indigo-600" />
                            <span className="text-sm font-bold text-slate-800">Réception à l'arrivée</span>
                        </div>
                        <p className="text-xs text-slate-500">
                            Ce colis vous a été envoyé par l'agence de départ. Confirmez sa réception
                            une fois arrivé physiquement dans votre agence pour le rendre disponible au retrait.
                        </p>
                        <Button
                            onClick={handleConfirmerReceptionArrivee}
                            disabled={isConfirmingReceptionArrivee}
                            className="w-full sm:w-auto"
                        >
                            {isConfirmingReceptionArrivee ? (
                                <span className="inline-flex items-center gap-2">
                                    <Loader2 className="w-4 h-4 animate-spin" /> Confirmation...
                                </span>
                            ) : "Confirmer la réception"}
                        </Button>
                    </div>
                )}

                {/* 💰 FINANCE - pleine largeur */}
                <FinanceCard
                    expedition={expedition}
                    formatCurrency={formatCurrency}
                    onRecordTransaction={handleRecordTransaction}
                    onOpenFraisDecision={() => setIsFraisDecisionModalOpen(true)}
                />

                {/* 🧾 PREUVES DE PAIEMENT - paiements hors plateforme */}
                <PreuvesPaiementCard
                    expeditionId={expedition.id}
                    missions={expedition.missions || []}
                    formatCurrency={formatCurrency}
                    canDecide={canControl}
                />

                {/* 📦 COLIS - pleine largeur */}
                <ParcelTable
                    colis={expedition.colis || []}
                    formatCurrency={formatCurrency}
                    devise={expedition.devise_origine}
                />

                {/* 💼 COMMISSIONS AGENCE (si disponible) */}
                {expedition.commission_details && Object.keys(expedition.commission_details).length > 0 && (
                    <div className="bg-gray-900 border border-gray-800 rounded-lg overflow-hidden shadow-sm">
                        <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-gray-800 flex items-center justify-between">
                            <h2 className="text-sm font-semibold text-indigo-400 uppercase">
                                Ma Commission
                            </h2>
                            <span className="px-2 py-1 bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 text-xs font-medium rounded">
                                Interne
                            </span>
                        </div>
                        <div className="p-4 sm:p-6 space-y-4">
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
                                <div className="p-3 sm:p-4 bg-white/5 rounded-lg border border-white/10">
                                    <p className="text-xs font-medium text-gray-400 mb-1 sm:mb-2">Enlèvement</p>
                                    <p className="text-base sm:text-lg font-semibold text-white">
                                        {new Intl.NumberFormat('fr-FR').format(expedition.commission_details.enlevement?.agence || 0)}
                                        <span className="text-xs text-indigo-400 ml-1">{getCurrencyLabel(expedition?.devise_origine)}</span>
                                    </p>
                                </div>
                                <div className="p-3 sm:p-4 bg-white/5 rounded-lg border border-white/10">
                                    <p className="text-xs font-medium text-gray-400 mb-1 sm:mb-2">Livraison</p>
                                    <p className="text-base sm:text-lg font-semibold text-white">
                                        {new Intl.NumberFormat('fr-FR').format(expedition.commission_details.livraison?.agence || 0)}
                                        <span className="text-xs text-indigo-400 ml-1">{getCurrencyLabel(expedition?.devise_origine)}</span>
                                    </p>
                                </div>
                                <div className="p-3 sm:p-4 bg-white/5 rounded-lg border border-white/10">
                                    <p className="text-xs font-medium text-gray-400 mb-1 sm:mb-2">Emballage</p>
                                    <p className="text-base sm:text-lg font-semibold text-white">
                                        {new Intl.NumberFormat('fr-FR').format(expedition.commission_details.emballage?.agence || 0)}
                                        <span className="text-xs text-indigo-400 ml-1">{getCurrencyLabel(expedition?.devise_origine)}</span>
                                    </p>
                                </div>
                                <div className="p-3 sm:p-4 bg-white/5 rounded-lg border border-white/10">
                                    <p className="text-xs font-medium text-gray-400 mb-1 sm:mb-2">Retards</p>
                                    <p className="text-base sm:text-lg font-semibold text-white">
                                        {new Intl.NumberFormat('fr-FR').format(expedition.commission_details.retard?.agence || 0)}
                                        <span className="text-xs text-indigo-400 ml-1">{getCurrencyLabel(expedition?.devise_origine)}</span>
                                    </p>
                                </div>
                            </div>

                            <div className="h-px bg-white/10"></div>

                            <div className="text-right">
                                <p className="text-xs font-medium text-indigo-400 uppercase mb-2">Total Commission</p>
                                <p className="text-2xl sm:text-3xl font-bold text-white">
                                    <ConvertedAmount
                                        amount={
                                            (expedition.commission_details.enlevement?.agence || 0) +
                                            (expedition.commission_details.livraison?.agence || 0) +
                                            (expedition.commission_details.emballage?.agence || 0) +
                                            (expedition.commission_details.retard?.agence || 0)
                                        }
                                        sourceCurrency={expedition?.devise_origine}
                                    />
                                </p>
                            </div>
                        </div>
                    </div>
                )}

                {/* 👤 CONTACTS - en fin de page, côte à côte sur toute la largeur */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                    <ContactCard
                        type="shipper"
                        contact={expediteur}
                        country={getCountryName(expedition.code_pays_depart) || expedition.pays_depart}
                    />
                    <ContactCard
                        type="receiver"
                        contact={destinataire}
                        country={getCountryName(expedition.code_pays_destination) || expedition.pays_destination}
                    />
                </div>

            </div>

            {/* MODALES - Mobile Optimized */}
            <ConfirmationModal
                isOpen={isRefuseModalOpen}
                onClose={() => {
                    setIsRefuseModalOpen(false);
                    setMotifRefus("");
                }}
                onConfirm={async () => {
                    setIsProcessing(true);
                    await refuseDemande(expedition.id, { motif_refus: motifRefus });
                    await getExpeditionDetails(expedition.id);
                    setIsProcessing(false);
                    setIsRefuseModalOpen(false);
                    setMotifRefus("");
                }}
                title="Refuser la demande"
                message="Êtes-vous sûr de vouloir refuser cette demande ? Veuillez indiquer le motif du refus ci-dessous."
                confirmText="Confirmer le refus"
                type="danger"
                isLoading={isProcessing}
            >
                <div className="space-y-2">
                    <label className="text-xs font-medium text-gray-600 uppercase">
                        Motif du refus
                    </label>
                    <textarea
                        value={motifRefus}
                        onChange={(e) => setMotifRefus(e.target.value)}
                        placeholder="Ex: Articles non autorisés, poids incorrect, etc..."
                        className="w-full h-24 px-3 sm:px-4 py-2 sm:py-3 bg-gray-50 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500 focus:border-transparent transition-all resize-none"
                    />
                </div>
            </ConfirmationModal>

            <ConfirmationModal
                isOpen={isAcceptModalOpen}
                onClose={() => setIsAcceptModalOpen(false)}
                onConfirm={async () => {
                    setIsProcessing(true);
                    await acceptDemande(expedition.id);
                    await getExpeditionDetails(expedition.id);
                    setIsProcessing(false);
                    setIsAcceptModalOpen(false);
                }}
                title="Accepter la demande"
                message="Voulez-vous accepter cette demande d'expédition ? Elle passera en statut 'Acceptée'."
                confirmText="Accepter la demande"
                type="success"
                isLoading={isProcessing}
            />

            <ConfirmationModal
                isOpen={isConfirmReceptionModalOpen}
                onClose={() => setIsConfirmReceptionModalOpen(false)}
                onConfirm={async () => {
                    setIsProcessing(true);
                    await confirmReception(expedition.id);
                    await getExpeditionDetails(expedition.id);
                    setIsProcessing(false);
                    setIsConfirmReceptionModalOpen(false);
                }}
                title="Confirmer la réception"
                message="Confirmez-vous que les colis de cette expédition ont bien été reçus à l'agence de départ ?"
                confirmText="Confirmer la réception"
                type="info"
                isLoading={isProcessing}
            />

            <ConfirmationModal
                isOpen={isTransactionModalOpen}
                onClose={() => setIsTransactionModalOpen(false)}
                onConfirm={confirmTransaction}
                title="Enregistrer un encaissement"
                message={`Confirmez-vous l'encaissement de ${formatCurrency(
                    transactionType === 'frais_annexes'
                        ? expedition.frais_annexes
                        : expedition.montant_expedition
                )} au titre de : ${
                    transactionType === 'frais_annexes'
                        ? 'Frais annexes / HUB'
                        : "Frais d'expédition"
                } ?`}
                confirmText="Confirmer"
                type="success"
                isLoading={isProcessing}
            >
                <div className="space-y-4 sm:space-y-5">
                    <div className="border border-gray-200 rounded-lg px-3 sm:px-4 py-2 sm:py-3 bg-white">
                        <div className="flex items-center justify-between">
                            <span className="text-xs text-gray-500 font-medium">Montant</span>
                            <span className="text-sm sm:text-base font-semibold text-gray-900">
                                {formatCurrency(
                                    transactionType === 'frais_annexes'
                                        ? expedition.frais_annexes
                                        : expedition.montant_expedition
                                )}
                            </span>
                        </div>
                    </div>

                    <div className="flex items-center justify-between text-xs text-gray-500">
                        <span>Type</span>
                        <span className="font-medium text-gray-700">
                            {transactionType === 'frais_annexes'
                                ? 'Frais annexes / HUB'
                                : "Frais d'expédition"}
                        </span>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-medium text-gray-600">
                            Méthode de paiement
                        </label>
                        <select
                            value={paymentMethod}
                            onChange={(e) => setPaymentMethod(e.target.value)}
                            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm bg-white
                            focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition"
                        >
                            <option value="cash">Espèces</option>
                            <option value="mobile_money">Mobile Money</option>
                        </select>
                    </div>

                    {paymentMethod === 'mobile_money' && (
                        <div className="space-y-1.5">
                            <label className="text-xs font-medium text-gray-600">
                                Référence transaction
                            </label>
                            <input
                                type="text"
                                value={paymentReference}
                                onChange={(e) => setPaymentReference(e.target.value)}
                                placeholder="Ex: OM-123456789"
                                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm font-mono
                                focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent transition"
                            />
                        </div>
                    )}

                    <div className="text-xs sm:text-sm text-gray-500 border-t border-gray-200 pt-3">
                        Vérifiez que le paiement a bien été reçu avant validation.
                    </div>
                </div>
            </ConfirmationModal>
            {showPrintModal && expedition && (
                <PrintSuccessModal
                    expedition={expedition}
                    agency={{
                        ...(agencyData?.agence || agencyData),
                        logo: getLogoUrl(agencyData?.agence?.logo || agencyData?.logo)
                    }}
                    onClose={() => setShowPrintModal(false)}
                />
            )}
            {isFraisDecisionModalOpen && expedition && (
                <FraisDecisionModal
                    expedition={expedition}
                    onClose={() => {
                        setIsFraisDecisionModalOpen(false);
                        getExpeditionDetails(expedition.id);
                    }}
                />
            )}

            {/* Modal modifier contact */}
            {isModifierContactOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
                        <h3 className="text-base font-bold text-slate-900">Modifier le contact</h3>
                        <div className="flex gap-2">
                            {['expediteur', 'destinataire'].map((t) => (
                                <button key={t}
                                    onClick={() => handleOpenModifierContact(t)}
                                    className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${contactForm.type === t ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                                >
                                    {t === 'expediteur' ? 'Expéditeur' : 'Destinataire'}
                                </button>
                            ))}
                        </div>
                        <div className="space-y-3">
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">Nom & Prénom</label>
                                <input type="text" value={contactForm.nom_prenom}
                                    onChange={(e) => setContactForm(f => ({ ...f, nom_prenom: e.target.value }))}
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">Téléphone</label>
                                <input type="text" value={contactForm.telephone}
                                    onChange={(e) => setContactForm(f => ({ ...f, telephone: e.target.value }))}
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">Email (optionnel)</label>
                                <input type="email" value={contactForm.email}
                                    onChange={(e) => setContactForm(f => ({ ...f, email: e.target.value }))}
                                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>
                        <div className="flex gap-3 pt-2">
                            <button onClick={() => setIsModifierContactOpen(false)}
                                className="flex-1 py-2 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
                            >Annuler</button>
                            <button onClick={handleSaveContact} disabled={isSavingContact || !contactForm.nom_prenom || !contactForm.telephone}
                                className="flex-1 py-2 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed"
                            >{isSavingContact ? 'Enregistrement...' : 'Enregistrer'}</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal demande d'annulation */}
            {isAnnulationOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
                        <h3 className="text-base font-bold text-slate-900">Annuler l'expédition</h3>
                        <p className="text-sm text-slate-600">
                            {['en_attente', 'accepted', 'en_cours_enlevement', 'recu_agence_depart'].includes(expedition.statut_expedition)
                                ? "Le colis est encore en agence. L'annulation sera immédiate."
                                : "Le colis est en transit. Une demande sera envoyée au backoffice pour validation."}
                        </p>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Motif de l'annulation <span className="text-red-500">*</span></label>
                            <textarea value={motifAnnulation}
                                onChange={(e) => setMotifAnnulation(e.target.value)}
                                rows={3} placeholder="Expliquez la raison de l'annulation..."
                                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-500 resize-none"
                            />
                        </div>
                        <div className="flex gap-3 pt-2">
                            <button onClick={() => setIsAnnulationOpen(false)}
                                className="flex-1 py-2 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
                            >Annuler</button>
                            <button onClick={handleDemandeAnnulation} disabled={isSubmittingAnnulation || !motifAnnulation.trim()}
                                className="flex-1 py-2 rounded-lg text-sm font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed"
                            >{isSubmittingAnnulation ? 'Envoi...' : 'Confirmer'}</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modal valider/rejeter demande annulation client */}
            {isValidationAnnulationOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
                    <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6 space-y-4">
                        <h3 className="text-base font-bold text-slate-900">Demande d'annulation client</h3>
                        <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 text-sm text-orange-800">
                            <span className="font-semibold">Motif :</span> {expedition.demande_annulation_motif || '—'}
                        </div>
                        <p className="text-sm text-slate-600">
                            Accepter annulera immédiatement l'expédition. Rejeter la maintient en cours.
                        </p>
                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">Motif de refus (si rejet)</label>
                            <input type="text" value={motifRefusAnnulation}
                                onChange={(e) => setMotifRefusAnnulation(e.target.value)}
                                placeholder="Optionnel"
                                className="w-full px-3 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>
                        <div className="flex gap-3 pt-2">
                            <button onClick={() => setIsValidationAnnulationOpen(false)}
                                className="flex-1 py-2 rounded-lg text-sm font-medium border border-slate-200 text-slate-700 hover:bg-slate-50"
                            >Fermer</button>
                            <button onClick={() => handleValiderAnnulation('rejeter')} disabled={isValidatingAnnulation}
                                className="flex-1 py-2 rounded-lg text-sm font-semibold bg-slate-600 text-white hover:bg-slate-700 disabled:opacity-50"
                            >{isValidatingAnnulation ? '...' : 'Rejeter'}</button>
                            <button onClick={() => handleValiderAnnulation('accepter')} disabled={isValidatingAnnulation}
                                className="flex-1 py-2 rounded-lg text-sm font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50"
                            >{isValidatingAnnulation ? '...' : 'Accepter'}</button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ExpeditionDetails;
