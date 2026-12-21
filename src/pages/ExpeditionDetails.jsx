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
import {
    ArrowLeft, Copy, Loader2, MapPinned, Printer, Check, X, PackageCheck,
    SlidersHorizontal, Pencil, Ban, AlertTriangle, Calendar, Hash, Clock,
    Percent,
} from 'lucide-react';
import { Button } from "../components/ui";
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

const TYPE_LABELS = {
    simple: 'Livraison directe (LD)',
    groupage_dhd_aerien: 'DHD Aérien',
    groupage_dhd_maritime: 'DHD Maritime',
    groupage_afrique: 'Groupage Afrique',
    groupage_ca: 'Colis accompagné',
    interville: 'Interville',
};

const STATUS = {
    en_attente: { label: 'En attente de validation', tone: 'bg-amber-50 text-amber-700 border-amber-200' },
    accepted: { label: 'Acceptée, en préparation', tone: 'bg-blue-50 text-blue-700 border-blue-200' },
    en_cours_enlevement: { label: "En cours d'enlèvement", tone: 'bg-blue-50 text-blue-700 border-blue-200' },
    en_cours_depot: { label: 'Dépôt en cours', tone: 'bg-blue-50 text-blue-700 border-blue-200' },
    recu_agence_depart: { label: "Reçue à l'agence de départ", tone: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
    en_transit_entrepot: { label: 'Au contrôle HUB', tone: 'bg-cyan-50 text-cyan-800 border-cyan-200' },
    depart_expedition_succes: { label: 'En transit', tone: 'bg-violet-50 text-violet-700 border-violet-200' },
    arrivee_expedition_succes: { label: 'Arrivée à destination', tone: 'bg-violet-50 text-violet-700 border-violet-200' },
    recu_agence_destination: { label: 'Reçue à destination', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    en_cours_livraison: { label: 'En cours de livraison', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    termined: { label: 'Terminée', tone: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    refused: { label: 'Refusée', tone: 'bg-red-50 text-red-700 border-red-200' },
    cancelled: { label: 'Annulée', tone: 'bg-red-50 text-red-700 border-red-200' },
    annulee: { label: 'Annulée', tone: 'bg-red-50 text-red-700 border-red-200' },
};

// Bouton d'action de l'en-tête : libellé toujours visible (mobile compris).
const ActionButton = ({ icon: Icon, children, variant = 'secondary', className = '', ...props }) => {
    const variants = {
        primary: 'bg-[#007a8a] text-white hover:bg-[#006575] shadow-sm',
        success: 'bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm',
        secondary: 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50 shadow-sm',
        danger: 'bg-red-50 text-red-700 border border-red-300 hover:bg-red-100',
    };
    return (
        <button
            type="button"
            className={`inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-3 rounded-xl text-sm sm:text-[15px] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${variants[variant]} ${className}`}
            {...props}
        >
            {Icon && <Icon className="w-5 h-5 shrink-0" />}
            <span className="text-center leading-tight">{children}</span>
        </button>
    );
};

// Fenêtre simple : feuille du bas sur mobile, centrée sur ordinateur.
const Sheet = ({ title, children, onClose }) => (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/50" onClick={onClose}>
        <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-xl max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="sticky top-0 z-10 bg-white flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200">
                <h3 className="text-base font-semibold text-slate-900">{title}</h3>
                <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100" aria-label="Fermer">
                    <X className="w-4 h-4" />
                </button>
            </div>
            <div className="px-4 pt-3 pb-3 space-y-3">{children}</div>
        </div>
    </div>
);

const inputClass = 'w-full px-3 py-2 border border-slate-300 rounded-lg text-[15px] text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#007a8a]/30 focus:border-[#007a8a]';

// Montant encaissé au titre du transport : tarif + prestation de tous les
// colis + emballage (recomposé comme total_client_due côté backend, car
// montant_expedition n'inclut pas l'emballage).
const montantTransport = (exp) => {
    const n = (v) => parseFloat(v || 0) || 0;
    const colis = exp?.montant_base != null ? n(exp.montant_base) + n(exp.montant_prestation) : n(exp?.montant_expedition);
    return colis + n(exp?.frais_emballage);
};

// Champs modifiables du contact ; la pièce d'identité ne concerne que l'expéditeur.
const CONTACT_FIELDS = ['nom_prenom', 'telephone', 'email', 'adresse', 'quartier', 'ville', 'code_postal'];
const PIECE_FIELDS = ['numero_piece_identite', 'date_expiration_piece_identite'];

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
    // Au retour sur la page (même expédition déjà en mémoire), on affiche
    // tout de suite la version connue pendant le rechargement silencieux.
    const expedition = chargement !== 'failed'
        ? (String(currentExpedition?.id) === String(id) ? currentExpedition : null)
        : ([...(listeExpeditions || []), ...(listeDemandes || [])].find((e) => String(e.id) === String(id)) || null);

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
    const [contactForm, setContactForm] = React.useState({ type: 'expediteur' });
    const [isSavingContact, setIsSavingContact] = React.useState(false);

    const handleOpenModifierContact = (type) => {
        const src = (type === 'expediteur' ? expediteur : destinataire) || {};
        const fields = type === 'expediteur' ? [...CONTACT_FIELDS, ...PIECE_FIELDS] : CONTACT_FIELDS;
        const form = { type };
        fields.forEach((f) => { form[f] = src[f] || ''; });
        // <input type="date"> n'accepte que AAAA-MM-JJ.
        if (form.date_expiration_piece_identite) form.date_expiration_piece_identite = String(form.date_expiration_piece_identite).slice(0, 10);
        setContactForm(form);
        setIsModifierContactOpen(true);
    };

    const handleSaveContact = async () => {
        setIsSavingContact(true);
        try {
            const { type, ...fields } = contactForm;
            const values = Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, String(v).trim() || null]));
            const payload = { [type]: values };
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
                : montantTransport(expedition);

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

    const copy = (text, label) => {
        navigator.clipboard.writeText(text);
        toast.success(`${label} copié`);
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
        // La barre du haut (bouton retour) reste utilisable pendant le chargement.
        return (
            <div className="max-w-7xl mx-auto px-0 sm:px-2 py-3 sm:py-5 space-y-4">
                <section className="bg-white rounded-2xl shadow-sm border border-slate-200 border-t-4 border-t-[#007a8a] p-4 sm:p-5 flex items-center gap-3">
                    <button
                        type="button"
                        onClick={() => navigate(-1)}
                        className="p-2.5 rounded-xl border border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0"
                        aria-label="Retour"
                    >
                        <ArrowLeft className="w-5 h-5" />
                    </button>
                    {chargement === 'failed'
                        ? <p className="text-sm font-medium text-slate-600">Impossible de charger cette expédition.</p>
                        : <div className="h-6 w-48 rounded-lg bg-slate-100 animate-pulse" />}
                </section>
                {chargement !== 'failed' && (
                    <div className="flex flex-col items-center justify-center py-20">
                        <Spinner size="xl" color="indigo" />
                        <p className="mt-4 text-sm font-medium text-slate-500">Chargement des données...</p>
                    </div>
                )}
            </div>
        );
    }

    const statut = expedition.statut_expedition;
    const statusInfo = STATUS[statut] || { label: statut?.replace(/_/g, ' '), tone: 'bg-slate-50 text-slate-700 border-slate-200' };
    const typeKey = String(expedition.type_expedition || '').toLowerCase();
    const typeLabel = TYPE_LABELS[typeKey] || typeKey.replace(/_/g, ' ');
    // Mêmes statuts que le backend (modifierContact) : jusqu'au départ des colis.
    const contactModifiable = ['en_attente', 'accepted', 'en_cours_enlevement', 'en_cours_depot', 'recu_agence_depart', 'en_transit_entrepot'].includes(statut);
    const annulationClientEnAttente = expedition.demande_annulation_statut === 'en_attente' && expedition.demande_annulation_par === 'client';
    const annulationAgenceEnAttente = expedition.demande_annulation_statut === 'en_attente' && expedition.demande_annulation_par !== 'client';
    const commission = expedition.commission_details && Object.keys(expedition.commission_details).length > 0
        ? expedition.commission_details
        : null;

    // Action principale du moment (une seule mise en avant).
    const primaryActions = [];
    if (statut === 'en_attente') {
        if (canAccept) primaryActions.push(
            <ActionButton key="accept" icon={Check} variant="success" onClick={() => setIsAcceptModalOpen(true)}>Accepter la demande</ActionButton>
        );
        if (canRefuse) primaryActions.push(
            <ActionButton key="refuse" icon={X} variant="danger" onClick={() => setIsRefuseModalOpen(true)}>Refuser</ActionButton>
        );
    }
    if (['accepted', 'en_cours_enlevement'].includes(statut)) {
        primaryActions.push(
            <ActionButton
                key="reception"
                icon={PackageCheck}
                variant="primary"
                onClick={() => setIsConfirmReceptionModalOpen(true)}
                disabled={expedition.depot_livreur_attendu}
                title={expedition.depot_livreur_attendu
                    ? "Le livreur doit d'abord déclarer avoir récupéré et déposé le colis à l'agence"
                    : "Confirmer que les colis sont arrivés à l'agence, avant de pouvoir les contrôler"}
            >
                {expedition.depot_livreur_attendu ? 'En attente du dépôt livreur' : 'Confirmer la réception des colis'}
            </ActionButton>
        );
    }
    if (statut === 'recu_agence_depart' && canControl && expedition.statut_paiement_expedition !== 'paye') {
        primaryActions.push(
            <ActionButton
                key="controle"
                icon={SlidersHorizontal}
                variant="primary"
                onClick={() => navigate(`/expeditions/${expedition.id}/controle`)}
                title="Corriger poids/dimensions et scinder les colis avant départ"
            >
                Contrôler les colis
            </ActionButton>
        );
    }

    // Actions secondaires, toujours avec leur libellé.
    const secondaryActions = [];
    // Reçu imprimable une fois les colis physiquement en agence.
    if (!['en_attente', 'accepted'].includes(statut)) {
        secondaryActions.push(
            <ActionButton key="print" icon={Printer} onClick={() => setShowPrintModal(true)}>Facture & étiquettes</ActionButton>
        );
    }
    if (contactModifiable) {
        secondaryActions.push(
            <ActionButton key="contact" icon={Pencil} onClick={() => handleOpenModifierContact('expediteur')}>Modifier contact</ActionButton>
        );
    }
    if (!['annulee', 'livree', 'depart_expedition_succes'].includes(statut) && expedition.demande_annulation_statut !== 'en_attente') {
        secondaryActions.push(
            <ActionButton key="cancel" icon={Ban} variant="danger" onClick={() => { setMotifAnnulation(''); setIsAnnulationOpen(true); }}>
                Annuler l'expédition
            </ActionButton>
        );
    }

    return (
        <div className="min-h-screen bg-transparent">
            <div className="max-w-7xl mx-auto px-0 sm:px-2 py-3 sm:py-5 space-y-4">

                {/* En-tête : identité de l'expédition + actions */}
                <section className="bg-white rounded-2xl shadow-sm border border-slate-200 border-t-4 border-t-[#007a8a] p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center gap-4">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                        <button
                            type="button"
                            onClick={() => navigate(-1)}
                            className="p-2.5 rounded-xl border border-slate-300 text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors shrink-0"
                            aria-label="Retour"
                        >
                            <ArrowLeft className="w-5 h-5" />
                        </button>
                        <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                                <h1 className="flex items-center gap-1.5 text-xl sm:text-2xl font-bold font-mono tracking-tight text-slate-900 break-all">
                                    {expedition.reference}
                                    <button
                                        type="button"
                                        onClick={() => copy(expedition.reference, 'Référence')}
                                        className="p-1.5 rounded-lg text-slate-400 hover:text-[#007a8a] hover:bg-[#e6f6f8] transition-colors"
                                        aria-label="Copier la référence"
                                    >
                                        <Copy className="w-4 h-4" />
                                    </button>
                                </h1>
                                <span className="px-2.5 py-1 rounded-lg bg-[#e6f6f8] text-sm font-semibold text-[#005566]">{typeLabel}</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 mt-2 text-sm text-slate-600">
                                <span className="inline-flex items-center gap-1.5">
                                    <Calendar className="w-4 h-4 text-slate-400" />
                                    Créée le {formatDate(expedition.created_at)}
                                </span>
                                {expedition.code_suivi_expedition && (
                                    <button
                                        type="button"
                                        onClick={() => copy(expedition.code_suivi_expedition, 'Code de suivi')}
                                        className="inline-flex items-center gap-1.5 hover:text-slate-900 transition-colors"
                                        title="Copier le code de suivi"
                                    >
                                        <Hash className="w-4 h-4 text-slate-400" />
                                        Suivi <span className="font-mono font-semibold text-slate-900">{expedition.code_suivi_expedition}</span>
                                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>

                    {(primaryActions.length > 0 || secondaryActions.length > 0) && (
                        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 xl:justify-end">
                            {primaryActions.length > 0 && (
                                <div className="flex flex-col sm:flex-row gap-2 [&>button]:w-full sm:[&>button]:w-auto">
                                    {primaryActions}
                                </div>
                            )}
                            {secondaryActions.length > 0 && (
                                <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:ml-auto [&>button:last-child:nth-child(odd)]:col-span-2">
                                    {secondaryActions}
                                </div>
                            )}
                        </div>
                    )}
                </section>

                {/* Demandes d'annulation en cours */}
                {annulationClientEnAttente && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-4 rounded-xl bg-orange-50 border border-orange-200">
                        <AlertTriangle className="w-5 h-5 text-orange-600 shrink-0" />
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-orange-900">Le client demande l'annulation de cette expédition</p>
                            {expedition.demande_annulation_motif && (
                                <p className="text-sm text-orange-800 mt-0.5">Motif : {expedition.demande_annulation_motif}</p>
                            )}
                        </div>
                        <ActionButton
                            icon={Check}
                            variant="secondary"
                            className="w-full sm:w-auto"
                            onClick={() => { setMotifRefusAnnulation(''); setIsValidationAnnulationOpen(true); }}
                        >
                            Traiter la demande
                        </ActionButton>
                    </div>
                )}
                {annulationAgenceEnAttente && (
                    <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200">
                        <Clock className="w-5 h-5 text-amber-600 shrink-0" />
                        <p className="text-sm text-amber-900">
                            <span className="font-semibold">Annulation demandée.</span> En attente de validation par le backoffice.
                        </p>
                    </div>
                )}

                {/* Suivi : trajet + étapes */}
                <StatusOverview expedition={expedition} statusInfo={statusInfo} />

                {/* AGENCE D'ARRIVÉE (Interville uniquement) : le départ est bloqué
                    côté backend tant qu'elle n'est pas renseignée. */}
                {canControl
                    && typeKey === 'interville'
                    && ['accepted', 'recu_agence_depart'].includes(statut) && (
                    <section className="bg-white border border-slate-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <MapPinned className="w-4 h-4 text-[#007a8a]" />
                            <h2 className="text-sm font-semibold text-slate-900">Agence d'arrivée</h2>
                            {!expedition.agence_arrivee && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-semibold">À renseigner</span>
                            )}
                        </div>
                        <p className="text-sm text-slate-500">
                            Choisissez l'agence qui réceptionnera ce colis dans la commune de destination.
                            Le départ ne pourra pas être confirmé tant qu'elle n'est pas renseignée.
                        </p>
                        {isLoadingAgencesArrivee ? (
                            <div className="flex items-center gap-2 text-sm text-slate-500">
                                <Loader2 className="w-4 h-4 animate-spin" /> Chargement des agences...
                            </div>
                        ) : agencesArrivee.length === 0 ? (
                            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-sm text-amber-800">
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
                            (cahier des charges §8.1). Nécessite l'agence d'arrivée. */}
                        {(expedition.colis || []).some((c) => !c.is_received_by_agence_depart) && (
                            <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                                Tous les colis doivent être réceptionnés à l'agence avant de confirmer le départ.
                            </p>
                        )}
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
                    </section>
                )}

                {/* RÉCEPTION À L'ARRIVÉE (Interville, agence de destination) :
                    cahier des charges §8.1 étape 5. */}
                {canControl
                    && typeKey === 'interville'
                    && expedition.agence_arrivee?.id === currentUser?.agence_id
                    && statut === 'depart_expedition_succes' && (
                    <section className="bg-white border border-cyan-200 rounded-xl shadow-sm p-4 sm:p-5 space-y-3">
                        <div className="flex items-center gap-2">
                            <MapPinned className="w-4 h-4 text-[#007a8a]" />
                            <h2 className="text-sm font-semibold text-slate-900">Réception à l'arrivée</h2>
                        </div>
                        <p className="text-sm text-slate-500">
                            Ce colis vous a été envoyé par l'agence de départ. Confirmez sa réception
                            une fois arrivé dans votre agence pour le rendre disponible au retrait.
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
                    </section>
                )}

                {/* Sections empilées en pleine largeur : colis, paiement, contacts. */}
                <ParcelTable colis={expedition.colis || []} devise={expedition.devise_origine} />

                <FinanceCard
                    expedition={expedition}
                    montantTransport={montantTransport(expedition)}
                    onRecordTransaction={handleRecordTransaction}
                    onOpenFraisDecision={() => setIsFraisDecisionModalOpen(true)}
                />

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                    <ContactCard
                        type="shipper"
                        contact={expediteur}
                        country={getCountryName(expedition.code_pays_depart) || expedition.pays_depart}
                        onEdit={contactModifiable ? () => handleOpenModifierContact('expediteur') : null}
                    />
                    <ContactCard
                        type="receiver"
                        contact={destinataire}
                        country={getCountryName(expedition.code_pays_destination) || expedition.pays_destination}
                        onEdit={contactModifiable ? () => handleOpenModifierContact('destinataire') : null}
                    />
                </div>

                {commission && (
                    <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
                        <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-amber-50 border-b border-amber-100">
                            <h2 className="flex items-center gap-3 text-base sm:text-lg font-bold text-slate-900">
                                <span className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                                    <Percent className="w-5 h-5" />
                                </span>
                                Ma commission
                            </h2>
                            <span className="px-2.5 py-1 rounded-full bg-white border border-amber-200 text-sm font-semibold text-amber-800">Interne</span>
                        </div>
                        <div className="grid grid-cols-2 lg:grid-cols-5">
                            {[
                                ['Enlèvement', commission.enlevement?.agence],
                                ['Livraison', commission.livraison?.agence],
                                ['Emballage', commission.emballage?.agence],
                                ['Retards', commission.retard?.agence],
                            ].map(([label, value]) => (
                                <div key={label} className="px-5 py-4 border-b lg:border-b-0 border-r border-slate-100">
                                    <p className="text-sm text-slate-500">{label}</p>
                                    <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">{formatCurrency(value || 0)}</p>
                                </div>
                            ))}
                            <div className="col-span-2 lg:col-span-1 px-5 py-4 bg-amber-500 text-white">
                                <p className="text-sm font-semibold text-amber-50">Total</p>
                                <p className="text-lg font-semibold tabular-nums mt-0.5">
                                    <ConvertedAmount
                                        amount={
                                            (commission.enlevement?.agence || 0) +
                                            (commission.livraison?.agence || 0) +
                                            (commission.emballage?.agence || 0) +
                                            (commission.retard?.agence || 0)
                                        }
                                        sourceCurrency={expedition?.devise_origine}
                                    />
                                </p>
                            </div>
                        </div>
                    </section>
                )}

                {/* Preuves de paiement - paiements hors plateforme */}
                <PreuvesPaiementCard
                    expeditionId={expedition.id}
                    missions={expedition.missions || []}
                    formatCurrency={formatCurrency}
                    canDecide={canControl}
                />
            </div>

            {/* MODALES */}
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
                    <label className="text-xs font-medium text-slate-600">Motif du refus</label>
                    <textarea
                        value={motifRefus}
                        onChange={(e) => setMotifRefus(e.target.value)}
                        placeholder="Ex: Articles non autorisés, poids incorrect, etc..."
                        className={`${inputClass} h-24 resize-none`}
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
                        : montantTransport(expedition)
                )} au titre de : ${
                    transactionType === 'frais_annexes'
                        ? 'Frais annexes / HUB'
                        : "Frais d'expédition (colis + emballage)"
                } ?`}
                confirmText="Confirmer"
                type="success"
                isLoading={isProcessing}
            >
                <div className="space-y-4">
                    <div className="flex items-center justify-between rounded-lg border border-slate-200 px-4 py-3">
                        <span className="text-sm text-slate-500">Montant</span>
                        <span className="text-base font-semibold text-slate-900">
                            {formatCurrency(
                                transactionType === 'frais_annexes'
                                    ? expedition.frais_annexes
                                    : montantTransport(expedition)
                            )}
                        </span>
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-medium text-slate-600">Méthode de paiement</label>
                        <div className="grid grid-cols-2 gap-2">
                            {[['cash', 'Espèces'], ['mobile_money', 'Mobile Money']].map(([value, label]) => (
                                <button
                                    key={value}
                                    type="button"
                                    onClick={() => setPaymentMethod(value)}
                                    className={`px-3 py-2.5 rounded-lg border text-sm font-semibold transition-colors ${paymentMethod === value ? 'border-[#007a8a] bg-[#e6f6f8] text-[#005566]' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {paymentMethod === 'mobile_money' && (
                        <div className="space-y-1.5">
                            <label className="text-xs font-medium text-slate-600">Référence transaction</label>
                            <input
                                type="text"
                                value={paymentReference}
                                onChange={(e) => setPaymentReference(e.target.value)}
                                placeholder="Ex: OM-123456789"
                                className={`${inputClass} font-mono`}
                            />
                        </div>
                    )}

                    <p className="text-sm text-slate-500 border-t border-slate-100 pt-3">
                        Vérifiez que le paiement a bien été reçu avant validation.
                    </p>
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

            {/* Modifier contact */}
            {isModifierContactOpen && (
                <Sheet title="Modifier le contact" onClose={() => setIsModifierContactOpen(false)}>
                    <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100">
                        {['expediteur', 'destinataire'].map((t) => (
                            <button key={t}
                                type="button"
                                onClick={() => handleOpenModifierContact(t)}
                                className={`py-2.5 rounded-md text-base font-semibold transition-colors ${contactForm.type === t ? 'bg-white text-[#005566] shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                            >
                                {t === 'expediteur' ? 'Expéditeur' : 'Destinataire'}
                            </button>
                        ))}
                    </div>
                    <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                        {[
                            ['nom_prenom', 'Nom & prénom', 'text', 'col-span-2'],
                            ['telephone', 'Téléphone', 'tel', 'col-span-2 sm:col-span-1'],
                            ['email', 'Email (optionnel)', 'email', 'col-span-2 sm:col-span-1'],
                            ['adresse', 'Adresse', 'text', 'col-span-2'],
                            ['quartier', 'Quartier', 'text'],
                            ['ville', 'Ville', 'text'],
                            ...(contactForm.type === 'expediteur' ? [
                                ['numero_piece_identite', "N° pièce d'identité (CNI)", 'text'],
                                ['date_expiration_piece_identite', "Expiration de la pièce", 'date'],
                            ] : []),
                            ['code_postal', 'Code postal', 'text'],
                        ].map(([field, label, type, span = '']) => (
                            <label key={field} className={`block ${span}`}>
                                <span className="block text-xs font-semibold text-slate-600 mb-1">{label}</span>
                                <input type={type} value={contactForm[field] || ''}
                                    onChange={(e) => setContactForm(f => ({ ...f, [field]: e.target.value }))}
                                    className={inputClass}
                                />
                            </label>
                        ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 pb-1 sticky bottom-0 bg-white">
                        <ActionButton className="flex-1" onClick={() => setIsModifierContactOpen(false)}>Annuler</ActionButton>
                        <ActionButton className="flex-1" variant="primary" onClick={handleSaveContact} disabled={isSavingContact || !contactForm.nom_prenom || !contactForm.telephone}>
                            {isSavingContact ? 'Enregistrement...' : 'Enregistrer'}
                        </ActionButton>
                    </div>
                </Sheet>
            )}

            {/* Demande d'annulation */}
            {isAnnulationOpen && (
                <Sheet title="Annuler l'expédition" onClose={() => setIsAnnulationOpen(false)}>
                    <p className="text-sm text-slate-600">
                        {['en_attente', 'accepted', 'en_cours_enlevement', 'recu_agence_depart'].includes(statut)
                            ? "Le colis est encore en agence. L'annulation sera immédiate."
                            : "Le colis est en transit. Une demande sera envoyée au backoffice pour validation."}
                    </p>
                    <label className="block">
                        <span className="block text-xs font-medium text-slate-600 mb-1">Motif de l'annulation <span className="text-red-500">*</span></span>
                        <textarea value={motifAnnulation}
                            onChange={(e) => setMotifAnnulation(e.target.value)}
                            rows={3} placeholder="Expliquez la raison de l'annulation..."
                            className={`${inputClass} resize-none`}
                        />
                    </label>
                    <div className="grid grid-cols-2 gap-2 pt-2 pb-1 sticky bottom-0 bg-white">
                        <ActionButton className="flex-1" onClick={() => setIsAnnulationOpen(false)}>Retour</ActionButton>
                        <button
                            type="button"
                            onClick={handleDemandeAnnulation}
                            disabled={isSubmittingAnnulation || !motifAnnulation.trim()}
                            className="flex-1 px-4 py-2.5 rounded-lg text-sm font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                            {isSubmittingAnnulation ? 'Envoi...' : "Confirmer l'annulation"}
                        </button>
                    </div>
                </Sheet>
            )}

            {/* Valider/rejeter demande annulation client */}
            {isValidationAnnulationOpen && (
                <Sheet title="Demande d'annulation du client" onClose={() => setIsValidationAnnulationOpen(false)}>
                    <div className="bg-orange-50 border border-orange-200 rounded-lg p-3 text-sm text-orange-800">
                        <span className="font-semibold">Motif :</span> {expedition.demande_annulation_motif || '—'}
                    </div>
                    <p className="text-sm text-slate-600">
                        Accepter annulera immédiatement l'expédition. Rejeter la maintient en cours.
                    </p>
                    <label className="block">
                        <span className="block text-xs font-medium text-slate-600 mb-1">Motif de refus (si rejet)</span>
                        <input type="text" value={motifRefusAnnulation}
                            onChange={(e) => setMotifRefusAnnulation(e.target.value)}
                            placeholder="Optionnel"
                            className={inputClass}
                        />
                    </label>
                    <div className="grid grid-cols-2 gap-2 pt-1">
                        <ActionButton onClick={() => handleValiderAnnulation('rejeter')} disabled={isValidatingAnnulation}>
                            {isValidatingAnnulation ? '...' : 'Rejeter'}
                        </ActionButton>
                        <button
                            type="button"
                            onClick={() => handleValiderAnnulation('accepter')}
                            disabled={isValidatingAnnulation}
                            className="px-4 py-2.5 rounded-lg text-sm font-semibold bg-red-600 text-white hover:bg-red-700 disabled:opacity-50 transition-colors"
                        >
                            {isValidatingAnnulation ? '...' : "Accepter l'annulation"}
                        </button>
                    </div>
                </Sheet>
            )}
        </div>
    );
};

export default ExpeditionDetails;
