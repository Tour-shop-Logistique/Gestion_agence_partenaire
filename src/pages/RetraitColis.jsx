import React, { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import {
    MagnifyingGlassIcon,
    ArrowPathIcon,
    UserIcon,
    PhoneIcon,
    CubeIcon,
    InformationCircleIcon,
    CheckIcon,
    UserCircleIcon,
    ArrowRightCircleIcon,
    ShieldCheckIcon,
    ChevronRightIcon,
    XMarkIcon,
    MapPinIcon
} from "@heroicons/react/24/outline";
import { useExpedition } from "../hooks/useExpedition";
import { useRealtimeRefetch } from "../hooks/useRealtimeRefetch";
import { toast } from "../utils/toast";
import ConfirmationModal from "../components/ConfirmationModal";
import ColisDetailsDrawer from "../components/common/ColisDetailsDrawer";
import useHasPermission from "../hooks/useHasPermission";
import { getCurrencyLabel } from "../utils/format";
import PageHeader from "../components/ui/PageHeader";
import { getCountryName } from "../utils/countries";
import ColisPhoto from "../components/common/ColisPhoto";

const RetraitColis = () => {
    const canInitiate = useHasPermission("retrait_colis.initiate");
    const canValidate = useHasPermission("retrait_colis.validate");
    const [searchQuery, setSearchQuery] = useState("");
    // Par défaut on ne montre que les colis reçus en agence pas encore
    // retirés (ce qu'il reste à traiter) - ce toggle permet d'inclure
    // aussi l'historique des retraits déjà effectués dans la recherche.
    const [showCollected, setShowCollected] = useState(false);
    const [selectedColis, setSelectedColis] = useState([]);
    const [localLoading, setLocalLoading] = useState(false);
    const [searchResults, setSearchResults] = useState([]);
    const [hasSearched, setHasSearched] = useState(false);
    const [isOtpModalOpen, setIsOtpModalOpen] = useState(false);
    const [otp, setOtp] = useState("");
    const [isPaid, setIsPaid] = useState(false);
    const [paymentMethod, setPaymentMethod] = useState("cash");
    const [paymentReference, setPaymentReference] = useState("");
    const [detailsColis, setDetailsColis] = useState(null);

    const hasPendingPayment = useMemo(() => {
        return searchResults.some(item => 
            selectedColis.includes(item.code_colis) && 
            item.expedition?.statut_paiement !== 'paye'
        );
    }, [searchResults, selectedColis]);

    const totalAmountToPay = useMemo(() => {
        const uniqueExpeditions = new Map();
        searchResults.forEach(item => {
            if (selectedColis.includes(item.code_colis)) {
                const exp = item.expedition;
                if (!exp) return;

                // Si le statut de paiement n'est pas "paye", calculer le montant dû
                if (exp.statut_paiement !== 'paye') {
                    let due = parseFloat(exp.montant_expedition || 0);
                    uniqueExpeditions.set(exp.id, due);
                }
            }
        });
        return Array.from(uniqueExpeditions.values()).reduce((sum, amount) => sum + amount, 0);
    }, [searchResults, selectedColis]);

    // Coordonnées du destinataire qui reçoit le code OTP - dérivées des colis
    // sélectionnés au moment de l'ouverture du modal (un seul destinataire
    // dans l'usage normal, tous les colis d'un même retrait appartenant au
    // même client).
    const otpRecipient = useMemo(() => {
        const first = searchResults.find(item => selectedColis.includes(item.code_colis));
        return first?.expedition?.destinataire || null;
    }, [searchResults, selectedColis]);

    // Un seul code OTP est envoyé à un seul destinataire (voir otpRecipient
    // ci-dessus) : si la sélection mélange des colis de destinataires
    // différents, ce code ne parviendrait qu'à l'un d'eux mais validerait
    // quand même le retrait des colis de l'autre - le backend refuse déjà
    // cette situation (initierRetraitColis), on la détecte ici en amont
    // pour bloquer le bouton et expliquer pourquoi avant l'échec serveur.
    const hasMultipleDestinataires = useMemo(() => {
        const telephones = new Set(
            searchResults
                .filter(item => selectedColis.includes(item.code_colis))
                .map(item => item.expedition?.destinataire?.telephone)
                .filter(Boolean)
        );
        return telephones.size > 1;
    }, [searchResults, selectedColis]);

    const {
        loadColis,
        initiateRecupColis,
        verifyRecupColis,
        recordTransaction,
        loading,
        message,
        error,
        resetStatus
    } = useExpedition();

    // Handle toast messages
    useEffect(() => {
        if (message) {
            toast.success(message);
            resetStatus();
        }
        if (error) {
            toast.error(error);
            resetStatus();
        }
    }, [message, error, resetStatus]);

    // silent : rechargement déclenché par un événement temps réel, sans
    // spinner ni perte de la sélection en cours.
    const handleSearch = async (e, { silent = false } = {}) => {
        if (e?.preventDefault) e.preventDefault();

        if (!silent) {
            setLocalLoading(true);
            setHasSearched(true);
        }
        const result = await loadColis({
            retrait: 1,
            ...(searchQuery ? { search: searchQuery } : {}),
            // Toggle actif : pas de filtre is_collected, on veut aussi
            // l'historique des retraits déjà effectués.
            ...(showCollected ? {} : { is_collected: false }),
        }, true);

        if (result && result.payload) {
            setSearchResults(result.payload.data || []);
            if (!silent) setSelectedColis([]);
        }
        if (!silent) setLocalLoading(false);
    };

    useRealtimeRefetch(() => handleSearch(null, { silent: true }));

    // Charge la liste dès l'arrivée sur la page (colis reçus en agence, pas
    // encore retirés) - pas besoin de taper une recherche pour voir quoi que
    // ce soit, cohérent avec les autres écrans de colis de l'agence.
    useEffect(() => {
        handleSearch();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Relance la recherche si le toggle change après le premier chargement,
    // pour ne pas laisser des résultats obtenus avec l'ancien filtre.
    useEffect(() => {
        if (hasSearched) {
            handleSearch();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [showCollected]);

    const handleInitiateRecup = async () => {
        if (selectedColis.length === 0) return;
        if (hasMultipleDestinataires) {
            toast.error('Les colis sélectionnés appartiennent à des destinataires différents. Initiez un retrait séparé pour chacun.');
            return;
        }
        setLocalLoading(true);
        const res = await initiateRecupColis(selectedColis);
        setLocalLoading(false);
        if (res?.meta?.requestStatus === 'fulfilled') {
            setIsPaid(false); // Reset for modal
            setPaymentMethod("cash");
            setPaymentReference("");
            setIsOtpModalOpen(true);
        }
    };

    const handleVerifyOtp = async () => {
        if (!otp) {
            toast.error("Veuillez saisir le code OTP");
            return;
        }
        setLocalLoading(true);

        // Si le paiement est à confirmer, on enregistre d'abord la transaction
        if (isPaid && hasPendingPayment) {
            const uniqueExpeditions = [];
            const processedIds = new Set();
            const amountsMap = new Map();

            searchResults.forEach(item => {
                if (selectedColis.includes(item.code_colis) && 
                    !processedIds.has(item.expedition?.id)) {
                    
                    const exp = item.expedition;
                    if (exp.statut_paiement !== 'paye') {
                        const due = parseFloat(exp.montant_expedition || 0);
                        uniqueExpeditions.push(exp);
                        processedIds.add(exp.id);
                        amountsMap.set(exp.id, due);
                    }
                }
            });

            for (const exp of uniqueExpeditions) {
                await recordTransaction({
                    expedition_id: exp.id,
                    amount: amountsMap.get(exp.id),
                    payment_method: paymentMethod,
                    payment_object: "montant_expedition",
                    type: "encaissement",
                    reference: paymentMethod === 'mobile_money' ? paymentReference : null,
                    description: "Paiement à la livraison finalisé"
                });
            }
        }

        const res = await verifyRecupColis({ 
            codes: selectedColis, 
            otp,
            statut_paiement: isPaid ? 'paye' : null
        });
        setLocalLoading(false);
        if (res?.meta?.requestStatus === 'fulfilled') {
            setIsOtpModalOpen(false);
            setOtp("");
            setSelectedColis([]);
            handleSearch();
        }
    };

    const toggleSelection = (code_colis) => {
        setSelectedColis(prev =>
            prev.includes(code_colis)
                ? prev.filter(c => c !== code_colis)
                : [...prev, code_colis]
        );
    };

    const selectAll = () => {
        // Un colis déjà retiré par le client ne peut plus être sélectionné
        // pour un nouveau retrait (visible seulement si le toggle historique
        // est actif).
        const selectable = searchResults.filter(c => !c.is_collected_by_client).map(c => c.code_colis);
        if (selectedColis.length === selectable.length && selectable.length > 0) {
            setSelectedColis([]);
        } else {
            setSelectedColis(selectable);
        }
    };

    const isRefreshing = loading || localLoading;

    return (
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-6 animate-fade-in">
            {/* Header Section */}
            <PageHeader
                title="Colis à retirer"
                subtitle="Validation de la remise physique des colis aux clients après authentification."
                actions={
                    <div className="flex flex-col md:flex-row md:items-center gap-2 md:gap-3 w-full md:w-auto">
                        <label className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-600 cursor-pointer select-none whitespace-nowrap">
                            <input
                                type="checkbox"
                                checked={showCollected}
                                onChange={(e) => setShowCollected(e.target.checked)}
                                className="w-4 h-4 text-slate-900 border-slate-300 rounded focus:ring-slate-500 cursor-pointer"
                            />
                            Voir aussi les colis déjà retirés
                        </label>
                        <form onSubmit={handleSearch} className="flex items-center gap-3 w-full md:w-auto">
                            <div className="relative flex-1 md:w-80">
                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                    <MagnifyingGlassIcon className="h-4 w-4 text-slate-400" />
                                </div>
                                <input
                                    type="text"
                                    className="block w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-slate-400 focus:border-slate-400"
                                    placeholder="Code, référence, expéditeur, destinataire..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                            </div>
                            <button
                                type="submit"
                                disabled={isRefreshing}
                                className="inline-flex items-center justify-center px-4 py-2 bg-slate-900 text-white rounded-lg text-sm font-semibold hover:bg-slate-800 transition-colors disabled:opacity-50"
                            >
                                {isRefreshing ? <ArrowPathIcon className="w-4 h-4 animate-spin mr-2" /> : <ArrowPathIcon className="w-4 h-4 mr-2" />}
                                Actualiser
                            </button>
                        </form>
                    </div>
                }
            />

            {/* Results Section */}
            {searchResults.length > 0 ? (
                <div className="space-y-4">
                    {/* Bulk Action Header */}
                    <div className="flex flex-col gap-3 px-4 py-3 bg-slate-50 border border-slate-200 rounded-lg">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                            <input
                                type="checkbox"
                                checked={selectedColis.length > 0 && selectedColis.length === searchResults.length}
                                onChange={selectAll}
                                className="w-4 h-4 text-slate-900 border-slate-300 rounded focus:ring-slate-500 cursor-pointer"
                            />
                            <span className="text-xs font-semibold text-slate-700">
                                {selectedColis.length} colis sélectionné(s) sur {searchResults.length}
                            </span>
                        </div>
                        {selectedColis.length > 0 && canInitiate && (
                            <button
                                onClick={handleInitiateRecup}
                                disabled={isRefreshing || hasMultipleDestinataires}
                                title={hasMultipleDestinataires ? 'Les colis sélectionnés appartiennent à des destinataires différents' : undefined}
                                className="w-full sm:w-auto justify-center px-4 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded hover:bg-slate-800 transition-colors flex items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {isRefreshing ? (
                                    <>
                                        <ArrowPathIcon className="w-4 h-4 animate-spin" />
                                        Initiation en cours...
                                    </>
                                ) : (
                                    <>
                                        Initier le retrait ({selectedColis.length})
                                        <ArrowRightCircleIcon className="w-4 h-4" />
                                    </>
                                )}
                            </button>
                        )}
                      </div>
                      {hasMultipleDestinataires && (
                        <p className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                          Les colis sélectionnés appartiennent à des destinataires différents : un seul code de retrait ne peut être envoyé qu'à une seule personne. Sélectionnez uniquement les colis d'un même destinataire.
                        </p>
                      )}
                    </div>

                    {/* Grouped List of Colis (Same style as ColisAReceptionner) */}
                    <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                        <div className="divide-y-0">
                            {(() => {
                                // Grouper les colis par expédition
                                const groupedByExpedition = {};
                                searchResults.forEach(item => {
                                    const expId = item.expedition?.id || item.expedition_id;
                                    if (!expId) return;
                                    
                                    if (!groupedByExpedition[expId]) {
                                        groupedByExpedition[expId] = {
                                            expedition: item.expedition,
                                            colis: []
                                        };
                                    }
                                    groupedByExpedition[expId].colis.push(item);
                                });

                                return Object.entries(groupedByExpedition).map(([expId, group], groupIndex) => (
                                    <React.Fragment key={expId}>
                                        {/* ══ SÉPARATEUR ENTRE EXPÉDITIONS ══ */}
                                        {groupIndex > 0 && (
                                            <div className="h-3 bg-gradient-to-r from-slate-100 via-slate-50 to-slate-100 border-t-4 border-slate-200"></div>
                                        )}

                                        {/* 📦 EXPEDITION HEADER - Design Card-like avec ombre */}
                                        <div className="bg-gradient-to-r from-[#005566] via-[#007a8c] to-[#005566] shadow-lg px-5 py-3.5">
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-4">
                                                    {/* Badge référence */}
                                                    <div className="flex items-center gap-2.5">
                                                        <svg className="w-5 h-5 text-white/80" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
                                                        </svg>
                                                        <span className="text-sm font-bold text-white tracking-wide">
                                                            {group.expedition?.reference || 'N/A'}
                                                        </span>
                                                    </div>
                                                    
                                                    {/* Séparateur vertical */}
                                                    <div className="w-px h-5 bg-white/30"></div>
                                                    
                                                    {/* Trajet */}
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-xs font-medium text-white/90">{getCountryName(group.expedition?.code_pays_depart) || group.expedition?.pays_depart || '?'}</span>
                                                        <svg className="w-4 h-4 text-white/60" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                                                        </svg>
                                                        <span className="text-xs font-medium text-white">{getCountryName(group.expedition?.code_pays_destination) || group.expedition?.pays_destination || '?'}</span>
                                                    </div>
                                                </div>

                                                <div className="flex items-center gap-2">
                                                    {/* Compteur colis */}
                                                    <div className="flex items-center gap-2 px-3 py-1.5 bg-white/20 rounded-lg backdrop-blur-sm border border-white/30">
                                                        <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
                                                        </svg>
                                                        <span className="text-xs font-bold text-white">{group.colis.length}</span>
                                                        <span className="text-xs font-medium text-white/80">colis</span>
                                                    </div>
                                                    {expId && (
                                                        <Link
                                                            to={`/expeditions/${expId}`}
                                                            title="Voir les détails de l'expédition"
                                                            className="inline-flex items-center gap-1 px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-lg text-xs font-bold text-white transition-all"
                                                        >
                                                            Détails
                                                            <ChevronRightIcon className="w-3.5 h-3.5" />
                                                        </Link>
                                                    )}
                                                </div>
                                            </div>
                                        </div>

                                        {/* ── Ligne de transition header → colis (bordure fine) ── */}
                                        <div className="h-0.5 bg-[#007a8c]/10 border-b border-[#007a8c]/20"></div>

                                        {/* 📋 COLIS ROWS */}
                                        {group.colis.map((item, idx) => {
                                            const isSelected = selectedColis.includes(item.code_colis);
                                            const isLastColis = idx === group.colis.length - 1;
                                            const isAlreadyCollected = !!item.is_collected_by_client;

                                            return (
                                                <div
                                                    key={item.id}
                                                    onClick={() => !isAlreadyCollected && toggleSelection(item.code_colis)}
                                                    className={`flex items-center gap-3 sm:gap-4 p-3 sm:p-4 transition-all ${
                                                        isAlreadyCollected
                                                            ? 'bg-slate-50 opacity-60 cursor-not-allowed'
                                                            : 'cursor-pointer'
                                                    } ${
                                                        isSelected
                                                            ? 'bg-indigo-50 ring-2 ring-inset ring-indigo-200'
                                                            : !isAlreadyCollected && 'bg-white hover:bg-slate-50'
                                                    } ${
                                                        isLastColis
                                                            ? 'border-b-2 border-slate-200'
                                                            : 'border-b border-slate-100'
                                                    }`}
                                                >
                                                    {/* Checkbox */}
                                                    <div className="flex-shrink-0">
                                                        {isAlreadyCollected ? (
                                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-slate-200 text-slate-600 whitespace-nowrap">
                                                                Retiré
                                                            </span>
                                                        ) : (
                                                            <input
                                                                type="checkbox"
                                                                checked={isSelected}
                                                                readOnly
                                                                className="w-4 h-4 text-indigo-600 border-slate-300 rounded focus:ring-indigo-500 cursor-pointer"
                                                            />
                                                        )}
                                                    </div>

                                                    <ColisPhoto colis={item} size="sm" />
                                                    {/* Colis Info */}
                                                    <div className="flex flex-col min-w-[140px] sm:min-w-[180px]">
                                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight leading-none mb-0.5">Colis</span>
                                                        <span className="text-xs sm:text-sm font-bold text-indigo-600 leading-tight">{item.code_colis}</span>
                                                        <span className="text-[10px] sm:text-xs font-semibold text-slate-600 truncate mt-0.5">{item.designation || 'Sans désignation'}</span>
                                                    </div>

                                                    {/* Destinataire - jamais le code OTP lui-même : il n'a de
                                                        valeur que secret côté agence (envoyé au client par
                                                        SMS/email), l'afficher ici permettrait de valider un
                                                        retrait sans que le client ait rien reçu. */}
                                                    <div className="flex flex-col min-w-[130px] sm:min-w-[160px]">
                                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight leading-none mb-0.5">Destinataire</span>
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <UserIcon className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                                            <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                                                                {item.expedition?.destinataire?.nom_prenom || item.expedition?.destinataire?.telephone || '—'}
                                                            </span>
                                                        </div>
                                                        {item.expedition?.destinataire?.telephone && (
                                                            <span className="text-[10px] text-slate-500 font-medium mt-0.5 truncate">
                                                                {item.expedition.destinataire.telephone}
                                                            </span>
                                                        )}
                                                    </div>

                                                    {/* Trajet + statut du code de retrait */}
                                                    <div className="flex flex-col flex-1 min-w-[120px]">
                                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight leading-none mb-0.5">Trajet</span>
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <MapPinIcon className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                                                            <span className="text-xs sm:text-sm font-semibold text-slate-700 truncate">
                                                                {getCountryName(item.expedition?.code_pays_depart) || item.expedition?.pays_depart || '—'}
                                                                {' → '}
                                                                {getCountryName(item.expedition?.code_pays_destination) || item.expedition?.pays_destination || '—'}
                                                            </span>
                                                        </div>
                                                        {item.date_limite_retrait ? (
                                                            <span className="inline-flex items-center gap-1 text-[9px] text-emerald-600 font-bold uppercase mt-1">
                                                                <ShieldCheckIcon className="w-3 h-3" /> Code envoyé · Limite {new Date(item.date_limite_retrait).toLocaleDateString('fr-FR')}
                                                            </span>
                                                        ) : (
                                                            <span className="text-[9px] text-slate-400 font-medium mt-1">Code non généré</span>
                                                        )}
                                                    </div>

                                                    {/* Poids */}
                                                    <div className="flex flex-col items-end min-w-[70px]">
                                                        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-tight leading-none mb-0.5">Poids</span>
                                                        <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums">
                                                            {parseFloat(item.poids || 0).toFixed(2)} kg
                                                        </span>
                                                    </div>

                                                    {/* Statut Paiement */}
                                                    <div className="flex-shrink-0 flex items-center justify-center min-w-[80px]">
                                                        <span className={`px-2.5 py-1 text-[10px] font-bold uppercase rounded-full border-2 whitespace-nowrap ${
                                                            item.expedition?.statut_paiement === 'paye'
                                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                : 'bg-amber-50 text-amber-700 border-amber-200'
                                                        }`}>
                                                            {item.expedition?.statut_paiement === 'paye' ? 'PAYÉ' : 'IMPAYÉ'}
                                                        </span>
                                                    </div>

                                                    {/* Blocage physique (distinct du paiement) */}
                                                    {item.is_blocked && (
                                                        <div className="flex-shrink-0 flex items-center justify-center min-w-[80px]">
                                                            <span
                                                                className="px-2.5 py-1 text-[10px] font-bold uppercase rounded-full border-2 whitespace-nowrap bg-rose-50 text-rose-700 border-rose-200"
                                                                title={item.motif_blocage || undefined}
                                                            >
                                                                BLOQUÉ
                                                            </span>
                                                        </div>
                                                    )}

                                                    {/* Détails du colis seul (pas l'expédition entière) : ouvre un
                                                        tiroir latéral pour identifier physiquement le bon carton à
                                                        aller chercher en stock avant la remise au client. */}
                                                    <div className="flex-shrink-0">
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                setDetailsColis(item);
                                                            }}
                                                            className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 hover:border-slate-400 transition-colors whitespace-nowrap"
                                                        >
                                                            <InformationCircleIcon className="w-4 h-4" />
                                                            Détails
                                                        </button>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </React.Fragment>
                                ));
                            })()}
                        </div>
                    </div>
                </div>
            ) : hasSearched ? (
                <div className="flex flex-col items-center justify-center py-20 bg-white border border-slate-200 rounded-lg">
                    <div className="w-14 h-14 rounded-full bg-amber-50 flex items-center justify-center mb-4">
                        <InformationCircleIcon className="w-7 h-7 text-amber-500" />
                    </div>
                    <p className="text-sm font-semibold text-slate-700 mb-1">
                        Aucun colis trouvé
                    </p>
                    <p className="text-xs text-slate-500 text-center max-w-md">
                        {searchQuery
                            ? "Ce contact n'a pas de colis en agence ou le numéro/code saisi est incorrect."
                            : showCollected
                                ? "Aucun colis reçu par votre agence pour l'instant."
                                : "Aucun colis en attente de retrait pour l'instant."}
                    </p>
                </div>
            ) : (
                <div className="flex flex-col items-center justify-center py-20 bg-white border border-slate-200 rounded-lg">
                    <CubeIcon className="w-10 h-10 text-slate-200 mb-4" />
                    <p className="text-sm font-medium text-slate-500">
                        Chargement des colis...
                    </p>
                </div>
            )}

            {/* OTP Modal (Professional Version) */}
            {isOtpModalOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40">
                    <div className="w-full max-w-md bg-white rounded-lg shadow-xl border border-slate-200 overflow-hidden" onClick={(e) => e.stopPropagation()}>
                        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                            <h3 className="text-base font-bold text-slate-900">Validation Sécurisée</h3>
                            <button onClick={() => setIsOtpModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                                <XMarkIcon className="w-5 h-5" />
                            </button>
                        </div>
                        
                        <div className="p-6 space-y-6">
                            <div className="text-xs text-slate-600 leading-relaxed font-medium">
                                Un code OTP à 6 chiffres a été envoyé au client par email{otpRecipient?.telephone ? ' et SMS' : ''}. Saisissez-le ci-dessous pour confirmer la remise physique des colis.
                            </div>

                            {otpRecipient?.email && (
                                <div className="flex items-center gap-2 px-3 py-2 bg-indigo-50 border border-indigo-100 rounded-lg">
                                    <InformationCircleIcon className="w-4 h-4 text-indigo-500 shrink-0" />
                                    <p className="text-xs text-indigo-700 font-medium">
                                        Demandez au client de consulter <span className="font-bold">{otpRecipient.email}</span> pour retrouver le code.
                                    </p>
                                </div>
                            )}

                            <div className="space-y-3">
                                <label className="text-[10px] font-bold text-slate-400 uppercase">Code de validation (OTP)</label>
                                <input
                                    type="text"
                                    maxLength={6}
                                    value={otp}
                                    onChange={(e) => setOtp(e.target.value)}
                                    className="w-full text-center text-3xl font-mono py-3 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-slate-400 tracking-[0.2em]"
                                    placeholder="000000"
                                />
                            </div>

                            {hasPendingPayment && (
                                <div className="pt-4 border-t border-slate-100 space-y-4">
                                    <label className="flex items-center gap-3 cursor-pointer group">
                                        <input 
                                            type="checkbox"
                                            checked={isPaid}
                                            onChange={() => setIsPaid(!isPaid)}
                                            className="w-4 h-4 text-emerald-600 border-slate-300 rounded focus:ring-emerald-500"
                                        />
                                        <div className="flex flex-col">
                                            <span className="text-xs font-bold text-slate-800">Confirmer le paiement reçu</span>
                                            <span className="text-[10px] text-slate-500 font-medium tracking-tight">
                                                Total à encaisser : <span className="text-emerald-600 font-bold">{new Intl.NumberFormat('fr-FR').format(totalAmountToPay)} {getCurrencyLabel()}</span>
                                            </span>
                                        </div>
                                    </label>

                                    {isPaid && (
                                        <div className="mt-2 p-4 bg-slate-50 rounded-lg border border-slate-200 space-y-4">
                                            <div className="space-y-3">
                                                 <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Mode de paiement</label>
                                                 <div className="grid grid-cols-2 gap-2">
                                                     <button
                                                        type="button"
                                                        onClick={() => setPaymentMethod('cash')}
                                                        className={`py-2 text-[10px] font-bold uppercase rounded border transition-all ${paymentMethod === 'cash' ? 'bg-slate-900 text-white border-slate-900 shadow-md shadow-slate-200' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                                                     >
                                                         Cash / Espèces
                                                     </button>
                                                     <button
                                                        type="button"
                                                        onClick={() => setPaymentMethod('mobile_money')}
                                                        className={`py-2 text-[10px] font-bold uppercase rounded border transition-all ${paymentMethod === 'mobile_money' ? 'bg-indigo-600 text-white border-indigo-600 shadow-md shadow-indigo-100' : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300'}`}
                                                     >
                                                         Mobile Money
                                                     </button>
                                                 </div>
                                            </div>

                                            {paymentMethod === 'mobile_money' && (
                                                <div className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-200">
                                                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Référence Transaction</label>
                                                    <input 
                                                        type="text"
                                                        value={paymentReference}
                                                        onChange={(e) => setPaymentReference(e.target.value)}
                                                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-1 focus:ring-indigo-400"
                                                        placeholder="Ex: OM-123456789"
                                                    />
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
                            <button 
                                onClick={() => setIsOtpModalOpen(false)}
                                className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 transition-colors"
                            >
                                Annuler
                            </button>
                            {canValidate && (
                                <button
                                    onClick={handleVerifyOtp}
                                    disabled={isRefreshing || !otp}
                                    className="px-5 py-2 bg-slate-900 text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-slate-800 disabled:opacity-50"
                                >
                                    {isRefreshing ? "Validation..." : "Confirmer le retrait"}
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}

            <ColisDetailsDrawer colis={detailsColis} onClose={() => setDetailsColis(null)} />
        </div>
    );
};

export default RetraitColis;
