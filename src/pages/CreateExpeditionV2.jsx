import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import CameraCapture from "../components/common/CameraCapture";
import { useNavigate } from "react-router-dom";

import { useExpedition } from "../hooks/useExpedition";
import { useTarifs } from "../hooks/useTarifs";
import { useAgency } from "../hooks/useAgency";
import { useDashboard } from "../hooks/useDashboard";
import PrintSuccessModal from "../components/Receipts/PrintSuccessModal";
import ArticleChip from "../components/common/ArticleChip";
import SearchableDropdown from "../components/common/SearchableDropdown";
import Spinner from "../components/common/Spinner";
import Skeleton from "../components/common/Skeleton";
import ConfirmationModal from "../components/ConfirmationModal";
import { getLogoUrl } from "../utils/apiConfig";
import { getCurrencyLabel } from "../utils/format";
import { toast } from "../utils/toast";
import { markAsRecentlyCreated } from "../hooks/useWebSocket";
import { expeditionsApi } from "../utils/api/expeditions";
import { getCountryName } from "../utils/countries";
import { compressImage } from "../utils/compressImage";
import PageHeader from "../components/ui/PageHeader";

// Aperçu d'une photo choisie (File) : l'URL objet est libérée au démontage
// ou au changement de fichier pour éviter les fuites mémoire.
const PhotoThumb = ({ file }) => {
    const [url, setUrl] = useState(null);
    useEffect(() => {
        if (!file) return undefined;
        const objectUrl = URL.createObjectURL(file);
        setUrl(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [file]);
    return url ? <img src={url} alt="" className="w-full h-full object-cover" /> : null;
};

// Correspondance entre la valeur de type_expedition du formulaire
// Correspondance entre la valeur de type_expedition du formulaire
// et la valeur "type_expedition" renvoyée par l'API (dashboard/expéditions)
const FORM_TYPE_TO_API_TYPE = {
    SIMPLE: "simple",
    GROUPAGE_DHD_AERIEN: "groupage_dhd_aerien",
    GROUPAGE_DHD_MARITIME: "groupage_dhd_maritime",
    GROUPAGE_CA: "groupage_ca",
    INTERVILLE: "interville",
};

// Options affichées à l'étape 1 (sélection du type) - extraites en
// constante pour être réutilisées comme rappel du type choisi à l'étape 2
// (Colis), où le type d'expédition n'était sinon plus visible à l'écran.
const TYPE_EXPEDITION_OPTIONS = [
    { value: 'SIMPLE',                label: 'Livraison à domicile',   icon: '📦' },
    { value: 'GROUPAGE_DHD_AERIEN',   label: 'DHD Aérien',             icon: '✈️' },
    { value: 'GROUPAGE_DHD_MARITIME', label: 'DHD Maritime',           icon: '🚢' },
    { value: 'GROUPAGE_CA',           label: 'CA',                     icon: '📮' },
    { value: 'INTERVILLE',            label: 'Interville (National)',  icon: '🏙️' },
];

// Un colis est valide pour la simulation/soumission s'il a un poids,
// une désignation et au moins un article
// Téléphone/tablette (doigt comme pointeur principal) : l'input capture y ouvre l'appareil photo natif
// Ligne "Frais d'expédition" : prix barré + badge si une promotion du
// backoffice s'applique (tarif.promotion, montant déjà réduit côté serveur).
const FraisExpeditionLigne = ({ tarif, montant }) => {
    const promo = tarif?.promotion;
    const remise = parseFloat(tarif?.montant_remise_promotion || 0);
    return (
        <>
            <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Frais d'expédition</dt>
                <dd className="font-medium text-slate-900 whitespace-nowrap">
                    {promo && remise > 0 && (
                        <span className="mr-2 text-slate-400 line-through font-normal">{parseFloat(tarif.montant_avant_promotion || 0).toLocaleString()}</span>
                    )}
                    {parseFloat(montant || 0).toLocaleString()} {getCurrencyLabel()}
                </dd>
            </div>
            {promo && remise > 0 && (
                <div className="flex justify-between gap-3">
                    <dt className="min-w-0"><span className="inline-block max-w-full truncate rounded-full bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-700">Promo : {promo.titre}</span></dt>
                    <dd className="text-teal-700 font-medium whitespace-nowrap">−{remise.toLocaleString()} {getCurrencyLabel()}</dd>
                </div>
            )}
        </>
    );
};

const estEcranTactile = () => window.matchMedia?.('(pointer: coarse)').matches;

const isColisComplete =(c) => Boolean(c.poids && c.designation && c.articles && c.articles.length > 0);

// Les entrées Zone.pays sont au format "Nom(CODE)" (ex: "France(FR)") - on
// n'affiche ce format qu'à l'écran (dropdown), jamais en base : pays_destination
// doit rester un nom de pays "propre" ("France"), sinon les comparaisons
// backend (recherche du backoffice/agence de destination par pays) échouent
// silencieusement dès que le format diffère de celui stocké sur le backoffice.
const extractCountryName = (label) => (label || '').replace(/\s*\([^)]*\)\s*$/, '').trim();

// Input ville avec autocomplétion : saisie libre immédiate + suggestions dès que la liste arrive
const CityAutocomplete = ({ id, value, onChange, cities, loading, inputCls }) => {
    const [suggestions, setSuggestions] = React.useState([]);
    const [showSuggestions, setShowSuggestions] = React.useState(false);
    const wrapperRef = React.useRef(null);

    React.useEffect(() => {
        const handleClickOutside = (e) => {
            if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
                setShowSuggestions(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleChange = (e) => {
        const val = e.target.value;
        onChange(val);
        if (val.length >= 1 && cities.length > 0) {
            const q = val.toLowerCase();
            setSuggestions(cities.filter(c => c.label.toLowerCase().includes(q)).slice(0, 8));
            setShowSuggestions(true);
        } else {
            setShowSuggestions(false);
        }
    };

    const handleSelect = (city) => {
        onChange(city.label);
        setShowSuggestions(false);
    };

    return (
        <div ref={wrapperRef} className="relative">
            <input
                id={id}
                type="text"
                value={value}
                onChange={handleChange}
                onFocus={() => {
                    if (value.length >= 1 && cities.length > 0) {
                        const q = value.toLowerCase();
                        setSuggestions(cities.filter(c => c.label.toLowerCase().includes(q)).slice(0, 8));
                        setShowSuggestions(true);
                    }
                }}
                placeholder={loading ? "Chargement…" : "Saisir une ville"}
                className={`${inputCls(value, true)} ${loading ? 'pr-9' : ''}`}
            />
            {loading && (
                <span className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 border-2 border-slate-200 border-t-[#007a8a] rounded-full animate-spin" />
            )}
            {showSuggestions && suggestions.length > 0 && (
                <div className="absolute z-50 top-full mt-1 left-0 right-0 bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                    {suggestions.map(city => (
                        <button
                            key={city.id}
                            type="button"
                            onMouseDown={() => handleSelect(city)}
                            className="w-full text-left px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                        >
                            {city.label}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

const CreateExpeditionV2 = () => {
    const navigate = useNavigate();
    const {
        createExpedition,
        simulateExpedition,
        loadProducts,
        loadCategories,
        products,
        categories,
        status,
        simulationStatus,
        simulationResult,
        simulating,
        productStatus,
        productError,
        error,
        message,
        resetStatus,
        cleanSimulation,
        clearCurrentExpedition,
        currentExpedition,
        recordTransaction
    } = useExpedition();

    const {
        existingGroupageTarifs, fetchTarifGroupageAgence, existingTarifs, flatExistingTarifs, fetchAgencyTarifs,
        // Tarifs de base du backoffice - utilisés en complément des tarifs
        // personnalisés de l'agence pour proposer aussi les destinations que
        // l'agence n'a pas encore configurées elle-même (le calcul retombe
        // automatiquement sur ces tarifs de base, voir resoudreTarif* côté backend).
        tarifs: baseTarifs, fetchTarifs: fetchBaseTarifs,
        groupageTarifs: baseGroupageTarifs, fetchTarifsGroupageBase: fetchBaseGroupageTarifs,
        // Tarifs interville (trajet commune à commune, intra-pays) - lecture
        // seule, déjà filtrés par le backend aux lignes concernant la
        // commune de l'agence connectée (départ ou arrivée).
        intervilleTarifs, fetchTarifsInterville,
        // Formats de colis (Petit/Moyen/Grand par défaut, extensible) : le
        // format est désormais déduit automatiquement du poids/volume
        // (jamais choisi manuellement par l'agence) - voir
        // ExpeditionTarificationService::determinerFormatColis() côté
        // backend, qui reste l'autorité finale à la création ; ce calcul
        // local sert uniquement à l'affichage instantané avant soumission.
        formatsColis, fetchFormatsColis,
        loading: tarifsLoading
    } = useTarifs();
    const { data: agencyData, fetchAgencyData, status: agencyStatus } = useAgency();
    const { logistics, fetchDashboard } = useDashboard();

    // Villes du pays de destination (LD, Afrique, CA) — chargées via CountriesNow
    const [citiesForDestination, setCitiesForDestination] = useState([]);
    const [citiesLoading, setCitiesLoading] = useState(false);

    // État pour la navigation interne (4 étapes)
    const [step, setStep] = useState(1);
    const [paymentMethod, setPaymentMethod] = useState("cash");
    const [paymentReference, setPaymentReference] = useState("");
    const [showSuccessModal, setShowSuccessModal] = useState(false);
    const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
    // Index du colis pour lequel la webcam est ouverte (ordinateur), null sinon
    const [cameraColisIndex, setCameraColisIndex] = useState(null);
    const fermerCamera = useCallback(() => setCameraColisIndex(null), []);
    const [selectedRouteId, setSelectedRouteId] = useState("");
    const [selectedRoute, setSelectedRoute] = useState(null);
    // Pays choisi en amont pour DHD (couvre desormais tous les pays hors
    // Afrique) - filtre ensuite les trajets proposes a ceux de ce pays.
    const [selectedDhdCountryCode, setSelectedDhdCountryCode] = useState("");
    const [selectedCaCountryCode, setSelectedCaCountryCode] = useState("");
    // Snapshot des colis au moment de la dernière simulation, pour détecter
    // si le tarif affiché est devenu obsolète suite à une modification
    const lastSimulatedColisRef = useRef(null);
    // Prochain numéro séquentiel de colis pour le type sélectionné,
    // déduit du dernier colis du même type trouvé dans les "dernières expéditions" du dashboard
    // Ignore le tout premier passage de l'effet "Gestion des pays par défaut
    // selon le type" ci-dessous (déclenché au montage avec la valeur initiale
    // de type_expedition, pas un vrai changement fait par l'utilisateur) -
    // sans cette garde, le colis vide par défaut serait écrasé par un
    // colis vide identique à chaque montage, inutilement.
    const isFirstTypeEffect = useRef(true);

    const [formData, setFormData] = useState({
        type_expedition: "SIMPLE",
        pays_depart: "Côte d'Ivoire",
        code_pays_depart: "CI",
        pays_destination: "",
        code_pays_destination: "",
        is_paiement_credit: false,
        is_livraison_domicile: true,
        statut_paiement: "paye",

        // Expéditeur
        expediteur_nom_prenom: "",
        expediteur_telephone: "",
        expediteur_email: "",
        expediteur_adresse: "",
        expediteur_ville: "Abidjan",
        expediteur_pays: getCountryName("CI"),
        expediteur_numero_piece_identite: "",
        expediteur_date_expiration_piece_identite: "",
        expediteur_whatsapp_number: "",
        expediteur_societe: "",
        expediteur_quartier: "",
        expediteur_code_postal: "",

        // Destinataire
        destinataire_nom_prenom: "",
        destinataire_telephone: "",
        destinataire_email: "",
        destinataire_adresse: "",
        destinataire_ville: "",
        destinataire_code_postal: "",
        destinataire_whatsapp_number: "",
        destinataire_societe: "",
        destinataire_quartier: "",
        destinataire_etat: "",
        // Commune de destination (interville uniquement) - remplace la
        // notion de pays/trajet pour ce type, intra-pays par nature.
        destinataire_commune_id: "",

        colis: [
            {
                designation: "",
                category_id: "",
                // Format (interville uniquement) - déduit automatiquement du
                // poids/volume (voir determinerFormatColisLocal ci-dessous),
                // jamais choisi manuellement : pas de valeur par défaut ici.
                format_colis_id: null,
                poids: "",
                longueur: "",
                largeur: "",
                hauteur: "",
                prix_emballage: 0,
                prix_estimation: 0,
                articles: [],
                photo: null
            }
        ]
    });

    // Nettoyage immédiat au montage du composant
    useEffect(() => {
        // Nettoyage synchrone dès le montage
        resetStatus();
        clearCurrentExpedition();
        cleanSimulation();
        
        // Chargement des données
        loadProducts();
        loadCategories();
        fetchTarifGroupageAgence();
        fetchAgencyTarifs(); // Charger aussi les tarifs simples
        fetchBaseTarifs(); // Tarifs de base backoffice (fallback destinations)
        fetchBaseGroupageTarifs(); // Idem pour le groupage
        fetchTarifsInterville(); // Trajets interville concernant la commune de l'agence
        fetchFormatsColis(); // Seuils de formats de colis (interville uniquement)
        fetchAgencyData();
        fetchDashboard(); // Nécessaire pour déduire le prochain numéro de code colis
            }, []);

    // Nettoyage au démontage
    useEffect(() => {
        return () => {
            resetStatus();
            clearCurrentExpedition();
            cleanSimulation();
        };
    }, []);

    // Le pays de départ est toujours celui de l'agence connectée (verrouillé
    // en lecture seule côté UI - voir le champ correspondant) : les tarifs
    // LD sont configurés par le backoffice de rattachement de l'agence, une
    // expédition "depuis" un autre pays n'aurait pas de tarif cohérent.
    // La ville de départ par défaut est celle de la commune réelle de
    // l'agence (plutôt qu'une valeur en dur type "Abidjan") - l'utilisateur
    // reste libre de la corriger si besoin (champ texte, pas verrouillé).
    useEffect(() => {
        const agence = agencyData?.agence || agencyData;
        const codePays = agence?.code_pays;
        if (!codePays) return;

        const paysName = getCountryName(codePays) || agence?.pays || codePays;
        const villeAgence = agence?.commune?.nom;
        setFormData(prev => ({
            ...prev,
            pays_depart: paysName,
            code_pays_depart: codePays,
            expediteur_pays: paysName,
            ...(villeAgence ? { expediteur_ville: villeAgence } : {}),
        }));
    }, [agencyData]);

    // Gestion des pays par défaut selon le type
    useEffect(() => {
        const type = formData.type_expedition;
        // Ville de départ = commune réelle de l'agence si connue, sinon on
        // garde la valeur déjà présente (ne jamais régresser vers une valeur
        // en dur comme "Abidjan" qui ne correspond à aucune agence en particulier).
        const agence = agencyData?.agence || agencyData;
        const villeAgence = agence?.commune?.nom;
        // SIMPLE (LD) reste forcé sur la France (comportement existant,
        // hors scope de la règle géographique DHD/CA/Afrique). DHD couvre
        // désormais tous les pays hors Afrique : plus de valeur par défaut,
        // le pays est choisi explicitement via le nouveau dropdown dédié.
        if (type === "SIMPLE") {
            setFormData(prev => ({
                ...prev,
                pays_destination: "France",
                code_pays_destination: "FR",
                destinataire_ville: "",
                destinataire_commune_id: "",
                expediteur_ville: villeAgence || prev.expediteur_ville
            }));
        } else if (type === "INTERVILLE") {
            // Trajet intra-pays : le pays de destination est toujours celui
            // du départ (l'agence), seule la commune d'arrivée varie - voir
            // le dropdown dédié dans le step "Trajet".
            setFormData(prev => ({
                ...prev,
                pays_destination: prev.pays_depart,
                code_pays_destination: prev.code_pays_depart,
                destinataire_ville: "",
                destinataire_commune_id: "",
                expediteur_ville: villeAgence || prev.expediteur_ville
            }));
        } else {
            setFormData(prev => ({
                ...prev,
                pays_destination: "",
                code_pays_destination: "",
                destinataire_ville: "",
                destinataire_commune_id: "",
                expediteur_ville: villeAgence || prev.expediteur_ville
            }));
        }
        // Réinitialiser la route sélectionnée lorsque le type change
        setSelectedRoute(null);
        setSelectedRouteId(""); // Réinitialiser aussi l'ID pour le select
        setSelectedDhdCountryCode(""); // Réinitialiser le pays DHD choisi
        setSelectedCaCountryCode("");
        cleanSimulation();

        // Vide aussi les colis déjà saisis : poids/dimensions/catégorie/
        // articles d'un type ne sont pas forcément valides pour un autre
        // (ex. catégorie DHD Aérien incompatible avec CA), et le backend
        // validerait sur des champs qui n'ont plus le même sens une fois le
        // type changé. Sans ça, revenir en arrière dans le formulaire
        // (changer de type sans recharger la page) laissait les anciens
        // colis du type précédent affichés comme s'ils appartenaient au
        // nouveau type.
        if (!isFirstTypeEffect.current) {
            setFormData(prev => ({
                ...prev,
                colis: [{
                    designation: "",
                    category_id: "",
                    format_colis_id: null,
                    poids: "",
                    longueur: "",
                    largeur: "",
                    hauteur: "",
                    prix_emballage: 0,
                    prix_estimation: 0,
                    articles: []
                }]
            }));
        }
        isFirstTypeEffect.current = false;
    }, [formData.type_expedition]);

        useEffect(() => {
        if (message && status !== 'succeeded') {
            toast.success(message);
            resetStatus();
        }
    }, [message, status, resetStatus]);

    useEffect(() => {
        if (productError) {
            toast.error("Erreur produits: " + productError);
        }
    }, [productError]);

    useEffect(() => {
        if (error) {
            toast.error(error);
            resetStatus();
        }
    }, [error, resetStatus]);

    // Fetch des villes via CountriesNow quand le pays de destination change (LD, Afrique, CA)
    useEffect(() => {
        const typesAvecVillesApi = ['SIMPLE', 'GROUPAGE_CA'];
        const codeISO = formData.code_pays_destination;
        if (!typesAvecVillesApi.includes(formData.type_expedition) || !codeISO) {
            setCitiesForDestination([]);
            return;
        }
        let cancelled = false;
        setCitiesLoading(true);
        setCitiesForDestination([]);
        fetch('https://countriesnow.space/api/v0.1/countries/cities', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ iso2: codeISO.toUpperCase() }),
        })
            .then(r => r.json())
            .then(data => {
                if (cancelled) return;
                const villes = Array.isArray(data?.data) ? data.data : [];
                setCitiesForDestination(villes.map(v => ({ id: v, label: v.toUpperCase() })));
            })
            .catch(() => { if (!cancelled) setCitiesForDestination([]); })
            .finally(() => { if (!cancelled) setCitiesLoading(false); });
        return () => { cancelled = true; };
    }, [formData.code_pays_destination, formData.type_expedition]);

    // Raccourcis clavier pour saisie rapide
    useEffect(() => {
        const handleKeyPress = (e) => {
            // Ctrl + S pour simuler (étape 2)
            if (e.ctrlKey && e.key === 's') {
                e.preventDefault();
                if (step === 2 && !simulating) {
                    handleSimulate();
                }
            }
            // Ctrl + Enter pour valider (étape 4)
            if (e.ctrlKey && e.key === 'Enter') {
                e.preventDefault();
                if (step === 4 && status !== 'loading') {
                    setShowSubmitConfirm(true);
                }
            }
            // Ctrl + → pour passer à l'étape suivante
            if (e.ctrlKey && e.key === 'ArrowRight') {
                e.preventDefault();
                handleNextStep();
            }
            // Ctrl + ← pour revenir à l'étape précédente
            if (e.ctrlKey && e.key === 'ArrowLeft') {
                e.preventDefault();
                if (step > 1) {
                    setStep(step - 1);
                }
            }
        };

        window.addEventListener('keydown', handleKeyPress);
        return () => window.removeEventListener('keydown', handleKeyPress);
    }, [step, simulationResult, simulating, status]);


    // Liste des trajets disponibles pour le type sélectionné : tarifs
    // personnalisés de l'agence en priorité, complétés par les trajets de
    // base du backoffice (fallback) - évite les champs texte libre non
    // validés qui échouaient tardivement à la simulation.
    const availableRoutes = useMemo(() => {
        const currentType = formData.type_expedition.toLowerCase();

        const agenceTarifs = Array.isArray(existingGroupageTarifs) ? existingGroupageTarifs : [];
        const backofficeTarifs = Array.isArray(baseGroupageTarifs) ? baseGroupageTarifs : [];

        // Tarifs agence d'abord (priorité), puis tarifs backoffice en complément
        let tarifsByType = [
            ...agenceTarifs.filter(t => t.type_expedition === currentType),
            ...backofficeTarifs.filter(t => t.type_expedition === currentType),
        ];

        // DHD : filtrer par pays choisi en amont
        if (currentType.includes('dhd') && selectedDhdCountryCode) {
            tarifsByType = tarifsByType.filter(
                t => (t.code_pays || '').toUpperCase() === selectedDhdCountryCode.toUpperCase()
            );
        }

        // CA : filtrer par pays choisi en amont
        if (currentType === 'groupage_ca' && selectedCaCountryCode) {
            tarifsByType = tarifsByType.filter(
                t => (t.code_pays || '').toUpperCase() === selectedCaCountryCode.toUpperCase()
            );
        }

        // Dédupliquer les trajets
        const uniqueRoutes = [];
        const seenKeys = new Set();
        const duplicatesInfo = {}; // Pour tracer les doublons
        
        for (const tarif of tarifsByType) {
            let key;
            let displayValue; // Pour le debug
            
            // Créer une clé unique selon le type
            if (currentType.includes('dhd')) {
                // Pour DHD, la clé est la ligne (ex: "abidjan-marseille")
                const rawLigne = tarif.ligne || "";
                key = rawLigne.toLowerCase().trim();
                displayValue = rawLigne;
                
            } else if (currentType === 'groupage_ca') {
                // Pour CA, la clé est ligne + pays
                const rawLigne = tarif.ligne || "";
                const rawPays = tarif.pays || "";
                key = `${rawLigne.toLowerCase().trim()}|${rawPays.toLowerCase().trim()}`;
                displayValue = `${rawLigne} (${rawPays})`;
                
            } else {
                // Fallback: utiliser l'ID
                key = String(tarif.id);
                displayValue = tarif.id;
            }
            
            // Si cette clé n'a pas encore été vue, ajouter le tarif
            if (key && !seenKeys.has(key)) {
                seenKeys.add(key);
                uniqueRoutes.push(tarif);
            } else {
                
                // Tracer les doublons pour statistiques
                if (!duplicatesInfo[key]) {
                    duplicatesInfo[key] = [];
                }
                duplicatesInfo[key].push(tarif.id);
            }
        }
        
        
        return uniqueRoutes;
    }, [existingGroupageTarifs, baseGroupageTarifs, formData.type_expedition, selectedDhdCountryCode, selectedCaCountryCode]);

    // Options formatées (id + label en majuscules) pour le SearchableDropdown
    // de sélection de trajet (DHD Aérien/Maritime, Groupage Afrique).
    const availableRouteOptions = useMemo(() => {
        return availableRoutes.map(r => ({
            id: r.id,
            label: (
                (formData.type_expedition === 'GROUPAGE_DHD_AERIEN' || formData.type_expedition === 'GROUPAGE_DHD_MARITIME')
                    ? r.ligne
                    : `${r.ligne} (${getCountryName(r.code_pays) || r.pays}) - ${r.mode}`
            )?.toUpperCase() || '',
        }));
    }, [availableRoutes, formData.type_expedition]);

    // Pays disponibles pour les tarifs simples (LD) : fusionne les tarifs
    // personnalisés de l'agence (prioritaires, montant déjà connu) et les
    // tarifs de base du backoffice (fallback - le montant sera obtenu via la
    // simulation API classique, le calcul retombant automatiquement dessus
    // côté backend si l'agence n'a pas de tarif personnalisé).
    const availableCountriesForLD = useMemo(() => {
        if (formData.type_expedition !== 'SIMPLE') {
            return [];
        }

        // Clé de dédoublonnage : le code ISO si connu, sinon le nom brut en
        // repli (zones pas encore migrées) - évite d'afficher deux entrées
        // ("France" et "France(FR)") pour un même pays selon l'écriture
        // historique stockée dans zone.pays[].
        const countryByKey = {};

        // zone.pays[] (noms) et zone.pays_codes[] (codes ISO) sont deux
        // tableaux parallèles de même longueur/ordre - on les zippe pour
        // retrouver le code ISO exact de chaque pays affiché.
        const addFromTarifs = (tarifs, tarifIsAgence) => {
            (tarifs || []).forEach((tarif) => {
                const prixZones = tarif.prix_zones;
                if (!Array.isArray(prixZones)) return;

                prixZones.forEach((prixZone) => {
                    const zone = prixZone.zone;
                    const paysZone = zone?.pays;
                    const codesZone = zone?.pays_codes;
                    if (!Array.isArray(paysZone)) return;

                    paysZone.forEach((pays, idx) => {
                        if (!pays) return;
                        const code = Array.isArray(codesZone) ? codesZone[idx] : null;
                        const key = code || pays;
                        if (tarifIsAgence || !countryByKey[key]) {
                            countryByKey[key] = {
                                zone,
                                code,
                                label: code ? getCountryName(code) : extractCountryName(pays),
                                // Tarif complet avec montants si personnalisé par
                                // l'agence, sinon null (passera par la simulation).
                                tarif: tarifIsAgence ? prixZone : null,
                                tarifGroup: tarifIsAgence ? tarif : null,
                            };
                        }
                    });
                });
            });
        };

        // 1. Tarifs personnalisés de l'agence (priorité - montant déjà connu)
        addFromTarifs(existingTarifs, true);
        // 2. Tarifs de base du backoffice (fallback - complète la liste avec
        // les destinations que l'agence n'a pas encore personnalisées)
        addFromTarifs(baseTarifs, false);

        // Convertir en tableau d'objets pour le SearchableDropdown
        const countriesList = Object.entries(countryByKey).map(([key, info]) => ({
            id: key,
            ...info,
            label: (info.label || '').toUpperCase(),
        })).sort((a, b) => a.label.localeCompare(b.label));

        return countriesList;
    }, [existingTarifs, flatExistingTarifs, baseTarifs, formData.type_expedition]);

    // Pays réellement couverts par des tarifs DHD configurés (agence ou
    // backoffice) pour le type courant - contrairement à allKnownCountries
    // (dérivé des zones LD), on ne veut proposer que des pays où une ligne
    // DHD existe vraiment, pour ensuite filtrer availableRoutes par ce pays.
    const dhdAvailableCountries = useMemo(() => {
        const currentType = formData.type_expedition.toLowerCase();
        if (!currentType.includes('dhd')) return [];

        const agenceTarifs = Array.isArray(existingGroupageTarifs) ? existingGroupageTarifs : [];
        const backofficeTarifs = Array.isArray(baseGroupageTarifs) ? baseGroupageTarifs : [];
        const all = [...agenceTarifs, ...backofficeTarifs].filter(t => t.type_expedition === currentType);

        const byCode = {};
        all.forEach((t) => {
            if (!t.code_pays) return;
            const code = t.code_pays.toUpperCase();
            if (!byCode[code]) {
                byCode[code] = { id: code, code, label: (getCountryName(code) || t.pays || code).toUpperCase() };
            }
        });
        return Object.values(byCode).sort((a, b) => a.label.localeCompare(b.label));
    }, [existingGroupageTarifs, baseGroupageTarifs, formData.type_expedition]);

    // Pays réellement couverts par des tarifs CA configurés (agence ou
    // backoffice) - même logique que dhdAvailableCountries : on ne propose
    // que les pays où un tarif CA existe vraiment, jamais tous les pays hors
    // Afrique.
    const caAvailableCountries = useMemo(() => {
        const currentType = formData.type_expedition.toLowerCase();
        if (currentType !== 'groupage_ca') return [];

        const agenceTarifs = Array.isArray(existingGroupageTarifs) ? existingGroupageTarifs : [];
        const backofficeTarifs = Array.isArray(baseGroupageTarifs) ? baseGroupageTarifs : [];
        const all = [...agenceTarifs, ...backofficeTarifs].filter(t => t.type_expedition === currentType);

        const byCode = {};
        all.forEach((t) => {
            if (!t.code_pays) return;
            const code = t.code_pays.toUpperCase();
            if (!byCode[code]) {
                byCode[code] = { id: code, code, label: (getCountryName(code) || t.pays || code).toUpperCase() };
            }
        });
        return Object.values(byCode).sort((a, b) => a.label.localeCompare(b.label));
    }, [existingGroupageTarifs, baseGroupageTarifs, formData.type_expedition]);

    // Pays réellement couverts par des tarifs Afrique configurés (agence ou
    // backoffice) - Afrique n'est pas basé sur des lignes ville-à-ville, donc
    // afriqueAvailableCountries supprimé (GROUPAGE_AFRIQUE retiré du projet)

    // Commune de départ = celle de l'agence connectée, jamais choisie
    // (verrouillée, comme pays_depart) - dérivée directement des données
    // agence, pas du formulaire.
    const communeDepartId = agencyData?.agence?.commune_id || agencyData?.commune_id || null;

    // Communes d'arrivée valides pour Interville = celles apparaissant, aux
    // côtés de communeDepartId, dans un TarifInterville actif - dérivé de
    // /agence/list-tarifs-interville (déjà filtré par le backend aux lignes
    // concernant la commune de l'agence). Pas de saisie libre : seuls les
    // trajets réellement configurés sont proposables.
    const intervilleAvailableCommunes = useMemo(() => {
        if (!communeDepartId) return [];
        const tarifs = Array.isArray(intervilleTarifs) ? intervilleTarifs : [];
        const byId = {};
        tarifs.forEach((t) => {
            if (t.commune_a_id === communeDepartId && t.commune_b) {
                byId[t.commune_b.id] = { id: t.commune_b.id, label: t.commune_b.nom };
            } else if (t.commune_b_id === communeDepartId && t.commune_a) {
                byId[t.commune_a.id] = { id: t.commune_a.id, label: t.commune_a.nom };
            }
        });
        return Object.values(byId).sort((a, b) => a.label.localeCompare(b.label));
    }, [intervilleTarifs, communeDepartId]);

    // Filtrage des catégories en fonction du type d'expédition ET de la ligne sélectionnée
    const filteredCategories = useMemo(() => {
        if (!categories || !Array.isArray(categories)) return [];
        
        const currentType = formData.type_expedition.toLowerCase();
        const isDHD = currentType.includes('dhd');

        // Pour SIMPLE, CA et les autres types non-DHD, retourner toutes les catégories SANS filtrage
        if (!isDHD) {
            return categories;
        }

        // === À partir d'ici, uniquement pour DHD (AERIEN et MARITIME) ===

        // Filtrer par les category_id présents dans les tarifs groupage -
        // tarifs agence ET tarifs backoffice combinés (même source que
        // availableRoutes ci-dessus) : un trajet peut n'avoir aucun tarif
        // personnalisé par l'agence sur cette ligne précise (uniquement des
        // tarifs de base du backoffice), auquel cas ne regarder que
        // existingGroupageTarifs le laissait passer à tort comme "aucun
        // tarif" et affichait toutes les catégories sans filtrage.
        const agenceTarifsCat = Array.isArray(existingGroupageTarifs) ? existingGroupageTarifs : [];
        const backofficeTarifsCat = Array.isArray(baseGroupageTarifs) ? baseGroupageTarifs : [];
        const allGroupageTarifs = [...agenceTarifsCat, ...backofficeTarifsCat];

        if (allGroupageTarifs.length === 0) {
            return categories;
        }

        // Récupérer tous les tarifs correspondant au type sélectionné
        let filteredTarifs = allGroupageTarifs
            .filter(tarif => tarif.type_expedition === currentType);
        
        // Si une ligne est sélectionnée, filtrer aussi par la ligne
        if (selectedRoute) {
            const routeLigne = selectedRoute.ligne;
            
            // Filtrer les tarifs qui correspondent à la ligne sélectionnée
            filteredTarifs = filteredTarifs.filter(tarif => {
                const tarifLigne = (tarif.ligne || "").toLowerCase().trim();
                const selectedLigne = (routeLigne || "").toLowerCase().trim();
                const match = tarifLigne === selectedLigne;
                return match;
            });
        }
        
        // Extraire les category_id (en ignorant les null)
        const categoryIds = filteredTarifs
            .map(tarif => tarif.category_id)
            .filter(id => id !== null && id !== undefined);
        
        // Éliminer les doublons
        const uniqueCategoryIds = [...new Set(categoryIds)];
        
        // Si aucune catégorie spécifique trouvée (tous les tarifs ont category_id null)
        // Cela signifie que le tarif est universel pour toutes les catégories
        if (uniqueCategoryIds.length === 0) {
            return categories;
        }
        
        // Catégories issues des tarifs
        const fromTarifs = categories.filter(cat => uniqueCategoryIds.includes(cat.id));

        // Catégories qui ont au moins un produit éligible au type DHD (ex: Colis Accompagné
        // avec eligible_dhd_aerien=true), même sans tarif dédié sur cette ligne
        const eligibleFlag = currentType === 'groupage_dhd_aerien' ? 'eligible_dhd_aerien' : 'eligible_dhd_maritime';
        const catIdsFromProducts = new Set(
            (products || []).filter(p => p[eligibleFlag]).map(p => p.category_id).filter(Boolean)
        );
        const fromProducts = categories.filter(cat => catIdsFromProducts.has(cat.id));

        // Union sans doublon
        const merged = [...fromTarifs];
        fromProducts.forEach(cat => { if (!merged.find(c => c.id === cat.id)) merged.push(cat); });

        return merged;
    }, [categories, products, existingGroupageTarifs, baseGroupageTarifs, formData.type_expedition, selectedRoute]);

    // Sélection automatique des infos depuis un trajet configuré
    const handleRouteSelect = (routeId) => {
        // Mettre à jour l'ID de la route sélectionnée
        setSelectedRouteId(routeId);

        if (!routeId) {
            setSelectedRoute(null);
            return;
        }

        const route = availableRoutes.find(r => String(r.id) === String(routeId));

        if (route) {
            // Sauvegarder la route sélectionnée pour le filtrage des catégories
            setSelectedRoute(route);
            
            const isDHD = formData.type_expedition.toUpperCase().includes('DHD');

            let depVille = "Abidjan";
            let destVille = "";

            if (route.ligne && route.ligne.includes('-')) {
                const parts = route.ligne.split('-');
                depVille = parts[0]?.trim() || "Abidjan";
                destVille = parts[1]?.trim() || "";
            } else {
                destVille = isDHD ? "" : (route.pays || "");
            }

            // DHD couvre tous les pays hors Afrique (pas seulement la
            // France) - le pays vient donc du tarif de la ligne choisie,
            // comme pour CA et Afrique, et non plus force en dur.
            const isSimpleType = formData.type_expedition === 'SIMPLE';
            const paysDestination = isSimpleType ? "France" : extractCountryName(route.pays || "");
            const codePaysDestination = isSimpleType ? "FR" : (route.code_pays || "");

            setFormData(prev => ({
                ...prev,
                pays_destination: paysDestination,
                code_pays_destination: codePaysDestination,
                destinataire_ville: destVille,
                expediteur_ville: depVille,
            }));
        }
    };

    const handleInputChange = (e) => {
        const { name, value, type, checked } = e.target;
        // Téléphone / WhatsApp : chiffres uniquement, "+" autorisé seulement en tête
        if (/_(telephone|whatsapp_number)$/.test(name)) {
            const nettoye = value.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
            setFormData(prev => ({ ...prev, [name]: nettoye }));
            return;
        }
        setFormData(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    };

    // Copie les coordonnées de l'expéditeur vers le destinataire (cas d'un envoi entre
    // deux adresses de la même personne, ou d'un point relais local)
    const handleCopySenderToRecipient = () => {
        setFormData(prev => ({
            ...prev,
            destinataire_nom_prenom: prev.expediteur_nom_prenom,
            destinataire_telephone: prev.expediteur_telephone,
            destinataire_email: prev.expediteur_email,
            destinataire_adresse: prev.expediteur_adresse,
            destinataire_whatsapp_number: prev.expediteur_whatsapp_number,
            destinataire_societe: prev.expediteur_societe,
            destinataire_quartier: prev.expediteur_quartier,
        }));
    };

    // Champs numériques du colis sans sens négatif possible (poids,
    // dimensions, montants) - min="0" sur l'<input> seul n'empêche pas de
    // taper "-5" au clavier, seulement les flèches du spinner natif.
    const CHAMPS_COLIS_POSITIFS = ['poids', 'longueur', 'largeur', 'hauteur', 'prix_emballage', 'prix_estimation'];

    const handleColisPhoto = async (index, file) => {
        handleColisChange(index, 'photo', file ? await compressImage(file) : null);
    };

    const handleColisChange = (index, field, value) => {
        const valeurFinale = CHAMPS_COLIS_POSITIFS.includes(field) && value !== '' && Number(value) < 0
            ? '0'
            : value;
        const newColis = [...formData.colis];
        const updated = { ...newColis[index], [field]: valeurFinale };
        // Changer de catégorie invalide la sélection des articles
        if (field === 'category_id') updated.articles = [];
        newColis[index] = updated;
        setFormData(prev => ({ ...prev, colis: newColis }));
    };

    /**
     * Déduit localement le format d'un colis à partir de son poids/volume,
     * en miroir de ExpeditionTarificationService::determinerFormatColis()
     * côté backend (poids et volume résolus séparément, le plus contraignant
     * gagne) - sert uniquement à l'affichage instantané avant soumission, le
     * backend reste l'autorité finale à la création de l'expédition. Pas de
     * rang manuel ("ordre") : le classement du plus petit au plus grand se
     * déduit du poids_max croissant (illimité/null en dernier), volume_max
     * en départage - voir FormatColis::scopeParTailleCroissante().
     */
    const determinerFormatColisLocal = (poids, longueur, largeur, hauteur) => {
        const grille = [...(formatsColis || [])].sort((a, b) => {
            const poidsA = a.poids_max ?? Infinity;
            const poidsB = b.poids_max ?? Infinity;
            if (poidsA !== poidsB) return poidsA - poidsB;
            return (a.volume_max ?? Infinity) - (b.volume_max ?? Infinity);
        });
        if (grille.length === 0) return null;

        const volume = (parseFloat(longueur) || 0) * (parseFloat(largeur) || 0) * (parseFloat(hauteur) || 0);
        const poidsNum = parseFloat(poids) || 0;

        const resoudre = (valeur, cle) => {
            for (const format of grille) {
                if (format[cle] == null || valeur <= format[cle]) return format;
            }
            return grille[grille.length - 1];
        };

        const formatParPoids = resoudre(poidsNum, 'poids_max');
        const formatParVolume = resoudre(volume, 'volume_max');

        const rangParPoids = grille.indexOf(formatParPoids);
        const rangParVolume = grille.indexOf(formatParVolume);

        return rangParPoids >= rangParVolume ? formatParPoids : formatParVolume;
    };

    // Grille des formats triée du plus petit au plus grand (même ordre que
    // determinerFormatColisLocal), pour l'affichage des cartes sélectionnables.
    const grilleFormatsColis = [...(formatsColis || [])].sort((a, b) => {
        const poidsA = a.poids_max ?? Infinity;
        const poidsB = b.poids_max ?? Infinity;
        if (poidsA !== poidsB) return poidsA - poidsB;
        return (a.volume_max ?? Infinity) - (b.volume_max ?? Infinity);
    });

    /**
     * Valeurs de poids/dimensions suggérées quand l'utilisateur sélectionne
     * un format directement (plutôt que de saisir poids/dimensions à la
     * main) - prend la borne haute du format (poids_max/volume_max), avec un
     * repli raisonnable si la borne est illimitée (null, dernier format de
     * la grille). Les dimensions suggérées forment un cube dont le volume
     * correspond à volume_max, pour rester cohérent si l'utilisateur les
     * ajuste ensuite.
     */
    const valeursSuggereesPourFormat = (format, grille) => {
        const rang = grille.indexOf(format);
        const formatPrecedent = rang > 0 ? grille[rang - 1] : null;

        const poidsMin = formatPrecedent?.poids_max ?? 0;
        const poids = format.poids_max != null ? format.poids_max : poidsMin + 5;

        const volumeMin = formatPrecedent?.volume_max ?? 0;
        const volume = format.volume_max != null ? format.volume_max : volumeMin + 10000;
        const cote = Math.round(Math.cbrt(volume));

        return {
            poids: String(poids),
            longueur: String(cote),
            largeur: String(cote),
            hauteur: String(cote),
        };
    };

    /**
     * Sélection explicite d'un format par l'utilisateur (cartes cliquables,
     * interville) : pré-remplit poids/dimensions avec des valeurs
     * représentatives du format et fixe format_colis_id - l'utilisateur
     * peut ensuite ajuster les champs, ce qui redéduira le format via
     * determinerFormatColisLocal (même logique qu'avant cette fonctionnalité).
     */
    const handleSelectFormatColis = (index, format) => {
        const suggestions = valeursSuggereesPourFormat(format, grilleFormatsColis);
        const newColis = [...formData.colis];
        newColis[index] = { ...newColis[index], ...suggestions, format_colis_id: format.id };
        setFormData(prev => ({ ...prev, colis: newColis }));
    };

    const handleAddArticle = (colisIndex, option) => {
        if (!option || !option.id || !option.label) return;
        // {produit_id, designation} - et non le seul libellé texte : le
        // backend exige colis.*.articles.*.produit_id (required|uuid|exists),
        // voir handleSubmit()/handleSimulate() plus bas qui envoient ces
        // objets tels quels. Stocker uniquement option.label ici faisait
        // échouer la validation côté serveur malgré un article bien
        // sélectionné à l'écran.
        const newColis = [...formData.colis];
        const currentArticles = newColis[colisIndex].articles || [];

        if (!currentArticles.some(a => a.produit_id === option.id)) {
            newColis[colisIndex] = {
                ...newColis[colisIndex],
                articles: [...currentArticles, { produit_id: option.id, designation: option.label }]
            };
            setFormData(prev => ({ ...prev, colis: newColis }));
        }
    };

    const handleRemoveArticle = (colisIndex, articleIndex) => {
        const newColis = [...formData.colis];
        newColis[colisIndex] = {
            ...newColis[colisIndex],
            articles: newColis[colisIndex].articles.filter((_, i) => i !== articleIndex)
        };
        setFormData(prev => ({ ...prev, colis: newColis }));
    };

    const addColis = () => {
        setFormData(prev => ({
            ...prev,
            colis: [...prev.colis, { designation: "", category_id: "", format_colis_id: null, poids: "", longueur: "", largeur: "", hauteur: "", prix_emballage: 0, prix_estimation: 0, articles: [], photo: null }]
        }));
    };

    const removeColis = (index) => {
        if (formData.colis.length > 1) {
            const newColis = formData.colis.filter((_, i) => i !== index);
            setFormData(prev => ({ ...prev, colis: newColis }));
        }
    };

    // Duplique un colis existant (pratique pour des envois multi-colis similaires)
    const duplicateColis = (index) => {
        setFormData(prev => {
            const newColis = [...prev.colis];
            newColis.splice(index + 1, 0, { ...prev.colis[index], articles: [...(prev.colis[index].articles || [])] });
            return { ...prev, colis: newColis };
        });
    };

    // Fonction pour obtenir les produits filtrés par catégorie ET type d'expédition.
    // Un produit apparaît s'il appartient à la catégorie sélectionnée OU s'il a
    // le flag d'éligibilité correspondant au type (ex: eligible_dhd_aerien=true
    // sur un produit de catégorie CA l'inclut dans une expédition DHD Aérien).
    const getFilteredProducts = (categoryId) => {
        if (!products || products.length === 0) {
            return [];
        }

        // CA : produits éligibles CA, toutes catégories confondues (comme LD).
        // eligible_ca absent = ancien produit avant migration : éligible par défaut.
        if (formData.type_expedition === 'GROUPAGE_CA') {
            return products.filter(p => p.eligible_ca !== false);
        }

        // INTERVILLE : pas de sélecteur de catégorie, tous les produits
        if (formData.type_expedition === 'INTERVILLE') {
            return products;
        }

        // LD (SIMPLE) : produits éligibles LD
        if (formData.type_expedition === 'SIMPLE') {
            return products.filter(p => p.eligible_ld);
        }

        // AFRIQUE : produits éligibles Afrique
        if (formData.type_expedition === 'GROUPAGE_AFRIQUE') {
            return products.filter(p => p.eligible_afrique || p.category_id === categoryId);
        }

        // DHD Aérien : produits DANS la catégorie choisie ET éligibles DHD aérien
        // (le flag eligible_dhd_aerien filtre parmi la catégorie, pas en cross-catégorie)
        if (formData.type_expedition === 'GROUPAGE_DHD_AERIEN') {
            if (!categoryId) return [];
            return products.filter(p => p.category_id === categoryId && p.eligible_dhd_aerien);
        }

        // DHD Maritime : produits DANS la catégorie choisie ET éligibles DHD maritime
        if (formData.type_expedition === 'GROUPAGE_DHD_MARITIME') {
            if (!categoryId) return [];
            return products.filter(p => p.category_id === categoryId && p.eligible_dhd_maritime);
        }

        if (!categoryId) return [];
        return products.filter(p => p.category_id === categoryId);
    };

    const handleSimulate = async () => {
        if (!formData.pays_destination || !formData.destinataire_ville) {
            toast.info("Veuillez renseigner le pays et la ville de destination.");
            return;
        }
        if (formData.type_expedition === 'INTERVILLE' && !formData.destinataire_commune_id) {
            toast.info("Veuillez sélectionner la commune de destination.");
            return;
        }

        // Vérifier que chaque colis est complet (poids, désignation, au moins un article)
        const colisIncompletIndex = formData.colis.findIndex(c => !isColisComplete(c));
        if (colisIncompletIndex !== -1) {
            const c = formData.colis[colisIncompletIndex];
            const message = (!c.articles || c.articles.length === 0)
                ? `Colis #${colisIncompletIndex + 1} : veuillez sélectionner au moins un article.`
                : `Colis #${colisIncompletIndex + 1} : veuillez renseigner le poids et la désignation.`;
            toast.error(message);
            return;
        }

        const simulationPayload = {
            type_expedition: formData.type_expedition.toLowerCase(),
            pays_depart: formData.pays_depart,
            pays_destination: formData.pays_destination,
            code_pays_depart: formData.code_pays_depart || undefined,
            code_pays_destination: formData.code_pays_destination || undefined,
            is_paiement_credit: formData.is_paiement_credit,
            is_livraison_domicile: formData.is_livraison_domicile,
            expediteur_ville: formData.expediteur_ville,
            destinataire_ville: formData.destinataire_ville,
            destinataire_commune_id: formData.destinataire_commune_id || undefined,
            statut_paiement: formData.statut_paiement,
            colis: formData.colis.map((c, index) => {
                const item = {
                    designation: c.designation,
                    poids: parseFloat(c.poids) || 0,
                    longueur: parseFloat(c.longueur) || 0,
                    largeur: parseFloat(c.largeur) || 0,
                    hauteur: parseFloat(c.hauteur) || 0,
                    prix_emballage: parseFloat(c.prix_emballage) || 0,
                    prix_estimation: parseFloat(c.prix_estimation) || 0,
                };

                // Format (interville uniquement, le tarif de ce trajet en
                // dépend) : l'utilisateur choisit le format directement via
                // les cartes (handleSelectFormatColis), mais on redéduit
                // toujours depuis le poids/volume réels avant envoi - si un
                // ajustement manuel après sélection fait sortir le colis du
                // format choisi, c'est le format réel qui est facturé,
                // jamais un format figé incohérent avec les dimensions
                // saisies (même règle que côté backend, voir
                // ExpeditionTarificationService::determinerFormatColis()).
                if (formData.type_expedition === 'INTERVILLE') {
                    const formatDeduit = determinerFormatColisLocal(c.poids, c.longueur, c.largeur, c.hauteur);
                    if (formatDeduit) item.format_colis_id = formatDeduit.id;
                }

                // N'envoyer articles que s'il y en a - déjà sous forme
                // d'objets {produit_id, designation} (voir handleAddArticle()).
                if (c.articles && c.articles.length > 0) {
                    item.articles = c.articles;
                }

                if (c.category_id) item.category_id = c.category_id;

                return item;
            })
        };
        simulateExpedition(simulationPayload);
        lastSimulatedColisRef.current = JSON.stringify(formData.colis);
    };

    const handleSubmit = async () => {
        const payload = {
            ...formData,
            type_expedition: formData.type_expedition.toLowerCase(),
            colis: formData.colis.map((c, index) => {
                const item = {
                    designation: c.designation,
                    poids: parseFloat(c.poids) || 0,
                    longueur: parseFloat(c.longueur) || 0,
                    largeur: parseFloat(c.largeur) || 0,
                    hauteur: parseFloat(c.hauteur) || 0,
                    prix_emballage: parseFloat(c.prix_emballage) || 0,
                    prix_estimation: parseFloat(c.prix_estimation) || 0,
                };

                // Format (interville uniquement, le tarif de ce trajet en
                // dépend) : l'utilisateur choisit le format directement via
                // les cartes (handleSelectFormatColis), mais on redéduit
                // toujours depuis le poids/volume réels avant envoi - si un
                // ajustement manuel après sélection fait sortir le colis du
                // format choisi, c'est le format réel qui est facturé,
                // jamais un format figé incohérent avec les dimensions
                // saisies (même règle que côté backend, voir
                // ExpeditionTarificationService::determinerFormatColis()).
                if (formData.type_expedition === 'INTERVILLE') {
                    const formatDeduit = determinerFormatColisLocal(c.poids, c.longueur, c.largeur, c.hauteur);
                    if (formatDeduit) item.format_colis_id = formatDeduit.id;
                }

                // N'envoyer articles que s'il y en a - déjà sous forme
                // d'objets {produit_id, designation} (voir handleAddArticle()).
                if (c.articles && c.articles.length > 0) {
                    item.articles = c.articles;
                }

                if (c.category_id) item.category_id = c.category_id;
                if (c.photo instanceof File) item.photo = c.photo;

                return item;
            })
        };

        // Le backend attend le WhatsApp au format +XXXXXXXX (regex stricte) : on retire espaces/tirets/points
        ['expediteur_whatsapp_number', 'destinataire_whatsapp_number'].forEach(k => {
            payload[k] = (payload[k] || '').replace(/[\s.-]/g, '');
        });

        console.log("creation Payload (Clean):", payload);
        const result = await createExpedition(payload);

        // Si la création a réussi, activer le modal
        if (result?.payload && !result?.type?.includes('rejected')) {
            setShowSuccessModal(true);
        }

        // result est l'action Redux : { type, payload } en fulfilled, ou { type, error } en rejected
        if (result?.type?.includes('rejected')) {
            // L'erreur est déjà gérée par le slice (state.error) et affichée via useEffect
            return;
        }

        // Extraire l'expédition depuis la réponse — plusieurs structures possibles
        const rawPayload = result?.payload;
        const expeditionData =
            rawPayload?.expedition ||
            rawPayload?.data?.expedition ||
            rawPayload?.data ||
            rawPayload;

        // Marquer la référence comme récemment créée pour éviter notification auto-générée
        if (expeditionData?.reference) {
            markAsRecentlyCreated(expeditionData.reference);
        }

        if (!formData.is_paiement_credit) {
            if (!expeditionData?.id) {
                console.error("Pas d'ID d'expédition trouvé dans:", rawPayload);
                toast.error("Expédition créée mais impossible d'enregistrer le paiement (ID manquant)");
                return;
            }

            const montantExpedition = parseFloat(
                simulationTarif?.montant_expedition ||
                simulationResult?.total_price ||
                simulationResult?.amount ||
                0
            );
            const montantTotal = montantExpedition + totalEmballage;

            try {
                const transactionData = {
                    expedition_id: expeditionData.id,
                    amount: montantTotal,
                    payment_method: paymentMethod,
                    payment_object: "montant_expedition",
                    type: "encaissement",
                    description: `Paiement expédition ${expeditionData.reference || ''}`,
                };

                if (paymentMethod === 'mobile_money' && paymentReference) {
                    transactionData.reference = paymentReference;
                }

                await recordTransaction(transactionData);
            } catch (error) {
                console.error("Erreur lors de l'enregistrement de la transaction:", error);
                toast.error("Expédition créée mais erreur lors de l'enregistrement du paiement");
            }
        }
    };

    const totalWeight = formData.colis.reduce((sum, c) => sum + (parseFloat(c.poids) || 0), 0);
    const totalEmballage = formData.colis.reduce((sum, c) => sum + (parseFloat(c.prix_emballage) || 0), 0);

    const simulationTarif = useMemo(() => {
        if (!simulationResult) return null;
        return simulationResult.tarif || simulationResult.data?.tarif || null;
    }, [simulationResult]);

    // Le tarif simulé devient obsolète dès que les colis changent après coup
    // (poids, dimensions, articles…) : il faut alors recalculer avant de continuer
    const colisDirty = useMemo(() => {
        if (!simulationResult) return false;
        return JSON.stringify(formData.colis) !== lastSimulatedColisRef.current;
    }, [formData.colis, simulationResult]);

    // Chargement initial des données nécessaires au formulaire (produits, catégories,
    // tarifs, agence, dashboard) : évite d'afficher des listes vides le temps du fetch
    // Stale-while-revalidate : si les données sont déjà en cache Redux (visite
    // précédente), le formulaire s'affiche aussitôt et se rafraîchit en
    // arrière-plan. Le dashboard n'est jamais bloquant : il sert seulement à
    // déduire le prochain numéro de colis, recalculé dès qu'il arrive.
    const isSettled = (s) => s === 'succeeded' || s === 'failed';
    const hasCachedTarifs = [baseTarifs, existingTarifs, baseGroupageTarifs, existingGroupageTarifs, intervilleTarifs]
        .some((t) => (Array.isArray(t) ? t.length > 0 : !!t && Object.keys(t).length > 0));
    const initialLoading =
        (!(products?.length > 0) && !isSettled(productStatus)) ||
        (!agencyData && !isSettled(agencyStatus)) ||
        (tarifsLoading && !hasCachedTarifs);

    const getInputBorderClass = (value, isRequired = false, isDisabled = false) => {
        if (isDisabled) {
            return 'border-slate-200 bg-slate-50';
        }
        // Bordure sobre : l'astérisque des libellés signale déjà les champs requis.
        if (value) {
            return 'border border-slate-300 bg-white focus:border-[#007a8a] focus:ring-2 focus:ring-[#007a8a]/20';
        }
        return `border ${isRequired ? 'border-slate-400' : 'border-slate-300'} bg-white focus:border-[#007a8a] focus:ring-2 focus:ring-[#007a8a]/20`;
    };

    // Validation des étapes
    const canProceedToStep2 = () => {
        if (formData.type_expedition === 'INTERVILLE') {
            return formData.pays_destination && formData.destinataire_ville && formData.destinataire_commune_id;
        }
        return formData.type_expedition && formData.pays_destination && formData.destinataire_ville;
    };

    // Liste lisible des champs qui bloquent encore le passage à l'étape 2
    // DHD / CA : pays et ville viennent du trajet choisi, on demande donc "le trajet"
    const estTypeATrajet = ['GROUPAGE_DHD_AERIEN', 'GROUPAGE_DHD_MARITIME', 'GROUPAGE_CA'].includes(formData.type_expedition);
    const missingStep1Fields = estTypeATrajet
        ? [!formData.destinataire_ville && "pays et trajet"].filter(Boolean)
        : [
            !formData.pays_destination && "pays de destination",
            !formData.destinataire_ville && (formData.type_expedition === 'INTERVILLE' ? "commune de destination" : "ville de destination"),
        ].filter(Boolean);

    const canProceedToStep3 = () => {
        // La photo n'est pas exigée pour estimer le tarif, seulement pour continuer
        return formData.colis.every(c => isColisComplete(c) && c.photo) && simulationResult && !colisDirty;
    };

    const canProceedToStep4 = () => {
        // Adresses requises par le backend (validation 'required' à la création)
        return formData.expediteur_nom_prenom && formData.expediteur_telephone &&
               formData.expediteur_adresse?.trim() &&
               formData.expediteur_numero_piece_identite && formData.expediteur_date_expiration_piece_identite &&
               formData.destinataire_nom_prenom && formData.destinataire_telephone &&
               formData.destinataire_adresse?.trim();
    };

    const handleNextStep = () => {
        if (step === 1 && !canProceedToStep2()) {
            toast.info("Veuillez compléter le type d'expédition et la destination");
            return;
        }
        if (step === 2 && !canProceedToStep3()) {
            const sansPhoto = formData.colis.findIndex(c => !c.photo);
            toast.info(sansPhoto !== -1 && simulationResult && !colisDirty
                ? `Colis #${sansPhoto + 1} : la photo du colis est obligatoire`
                : colisDirty
                ? "Les colis ont été modifiés : veuillez recalculer le tarif avant de continuer"
                : "Veuillez enregistrer les colis et simuler le tarif");
            return;
        }
        if (step === 3 && !canProceedToStep4()) {
            toast.info("Veuillez identifier l'expéditeur et le destinataire");
            return;
        }
        setStep(step + 1);
    };


    // Classes communes pour les inputs — touch-friendly (h-11 = 44px)
    const inputCls = (value, required = false) =>
        `w-full rounded-lg text-sm font-medium h-11 px-3 outline-none transition-colors ${getInputBorderClass(value, required)}`;

    // Champ texte simple de l'étape Clients (lié à formData par son name)
    const renderClientField = (name, label, { type = 'text', placeholder = '', required = false, hint = '' } = {}) => (
        <div className="space-y-1.5 min-w-0">
            <label htmlFor={name} className="block text-sm font-medium text-slate-700">
                {label}{required && <span className="text-amber-600"> *</span>}
            </label>
            <input
                id={name}
                type={type}
                name={name}
                value={formData[name] ?? ''}
                onChange={handleInputChange}
                placeholder={placeholder}
                className={inputCls(formData[name], required)}
            />
            {hint && <p className="text-xs text-slate-400">{hint}</p>}
        </div>
    );

    // Champ numérique de colis avec unité affichée dans le champ (kg, cm, devise).
    const renderColisNum = (index, colis, field, label, unit, { required = false, step = '0.1', className = '' } = {}) => (
        <div className={`space-y-1.5 min-w-0 ${className}`}>
            <label className="block text-sm font-medium text-slate-700 truncate">
                {label}{required && <span className="text-amber-600"> *</span>}
            </label>
            <div className="relative">
                <input
                    type="number"
                    step={step}
                    min="0"
                    inputMode="decimal"
                    value={colis[field]}
                    onChange={(e) => handleColisChange(index, field, e.target.value)}
                    onFocus={(e) => e.target.select()}
                    placeholder="0"
                    className={`${inputCls(colis[field], required)} ${unit.length > 2 ? 'pr-12' : 'pr-8'} [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none`}
                />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-400">{unit}</span>
            </div>
        </div>
    );

    const steps = [
        { num: 1, label: "Trajet",   short: "1" },
        { num: 2, label: "Colis",    short: "2" },
        { num: 3, label: "Clients",  short: "3" },
        { num: 4, label: "Paiement", short: "4" },
    ];

    // Évite d'afficher un formulaire avec des listes vides (pays, catégories, tarifs…)
    // pendant que les données nécessaires sont encore en cours de chargement
    if (initialLoading) {
        return (
            <div className="min-h-screen">
                <div className="max-w-7xl mx-auto px-3 sm:px-4 py-4 sm:py-8">
                    <div className="flex items-center justify-between mb-4 sm:mb-8 gap-3">
                        <div className="space-y-2">
                            <Skeleton className="h-5 w-40" />
                            <Skeleton className="h-3 w-56 hidden sm:block" />
                        </div>
                        <Skeleton className="h-10 w-48 rounded-lg" />
                    </div>
                    <div className="space-y-5 pt-4">
                        <Skeleton className="h-20 w-full" />
                        <Skeleton className="h-11 w-full" />
                        <div className="grid grid-cols-2 gap-3">
                            <Skeleton className="h-11 w-full" />
                            <Skeleton className="h-11 w-full" />
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Longueur/largeur/hauteur n'ont de sens que pour LD (indice de
    // tarification par poids/volume) et Interville (format de colis déduit
    // du volume, voir determinerFormatColisLocal) - les types groupage
    // (DHD Aérien/Maritime, Afrique, CA) tarifient uniquement sur le poids
    // agrégé par catégorie, ces champs y seraient sans effet.
    const showDimensions = formData.type_expedition === 'SIMPLE' || formData.type_expedition === 'INTERVILLE';

    return (
        <>
            <CameraCapture
                open={cameraColisIndex !== null}
                onClose={fermerCamera}
                onCapture={(file) => handleColisPhoto(cameraColisIndex, file)}
            />

            <div className="min-h-screen">
                {/* ── Header sticky ── */}
                <div className="sticky top-0 z-20 border-b border-slate-200/60">
                    <div className="max-w-7xl mx-auto px-3 sm:px-4 py-2 sm:py-3">
                        <PageHeader
                            title="Nouvelle expédition"
                            subtitle={
                                <p className="hidden sm:block">Enregistrement et tarification des envois clients</p>
                            }
                            actions={
                                /* Stepper — compact sur mobile, complet sur desktop */
                                <div className="w-full sm:w-auto flex items-center bg-white border border-slate-200 rounded-lg p-1 shadow-sm">
                                    {steps.map((s, idx) => (
                                        <React.Fragment key={s.num}>
                                            <button
                                                type="button"
                                                onClick={() => { if (step > s.num) setStep(s.num); }}
                                                className={`flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-2 sm:px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                                                    step === s.num
                                                        ? 'bg-[#007a8a] text-white'
                                                        : step > s.num
                                                            ? 'text-emerald-600 hover:bg-emerald-50 cursor-pointer'
                                                            : 'text-slate-400 cursor-default'
                                                }`}
                                            >
                                                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold border flex-shrink-0 ${
                                                    step === s.num
                                                        ? 'border-white/30 bg-white/10'
                                                        : step > s.num
                                                            ? 'border-emerald-500 bg-emerald-100 text-emerald-700'
                                                            : 'border-slate-300 text-slate-400'
                                                }`}>
                                                    {step > s.num ? '✓' : s.num}
                                                </span>
                                                {/* Mobile : seul le libellé de l'étape en cours est affiché, faute de place */}
                                                <span className={step === s.num ? 'inline' : 'hidden sm:inline'}>{s.label}</span>
                                            </button>
                                            {idx < 3 && (
                                                <svg className="w-3 h-3 text-slate-300 mx-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                                </svg>
                                            )}
                                        </React.Fragment>
                                    ))}
                                </div>
                            }
                        />
                    </div>
                </div>
                {/* ── Contenu scrollable ── */}
                <div className="max-w-7xl mx-auto px-0 sm:px-4 py-4 sm:py-6">
                    <div className="space-y-4 sm:space-y-6">
                        {/* ÉTAPE 1: CHOISIR LE TRAJET */}
                        {step === 1 && (
                            <>
                                <div className="px-3 sm:px-0 py-3 sm:py-4 flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-[#007a8a] flex items-center justify-center flex-shrink-0">
                                        <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                                        </svg>
                                    </div>
                                    <div>
                                        <h2 className="text-base sm:text-lg font-semibold text-slate-900">Étape 1 — Trajet</h2>
                                        <p className="text-sm text-slate-500">Type d'expédition et destination</p>
                                    </div>
                                </div>
                                <div className="space-y-4">

                                    {/* Types d'expédition */}
                                    <section className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm p-4 sm:p-5 space-y-3">
                                        <h3 className="text-sm font-semibold text-slate-900">
                                            Type d'expédition <span className="text-amber-600">*</span>
                                        </h3>
                                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3">
                                            {TYPE_EXPEDITION_OPTIONS.map(type => {
                                                const estChoisi = formData.type_expedition === type.value;
                                                return (
                                                    <button
                                                        key={type.value}
                                                        type="button"
                                                        // DHD et CA : livraison à domicile décochée par défaut (option payante à choisir)
                                                        onClick={() => setFormData(prev => ({
                                                            ...prev,
                                                            type_expedition: type.value,
                                                            is_livraison_domicile: !type.value.startsWith('GROUPAGE_'),
                                                        }))}
                                                        aria-pressed={estChoisi}
                                                        className={`flex items-center gap-2.5 p-2.5 sm:p-3 rounded-xl border text-left transition-all active:scale-[0.98] ${
                                                            estChoisi
                                                                ? 'border-[#007a8a] bg-[#e6f6f8] ring-1 ring-[#007a8a]'
                                                                : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                                                        }`}
                                                    >
                                                        <span className={`w-9 h-9 rounded-lg flex items-center justify-center text-lg shrink-0 ${estChoisi ? 'bg-white' : 'bg-slate-100'}`}>
                                                            {type.icon}
                                                        </span>
                                                        <span className={`text-sm font-medium leading-tight ${estChoisi ? 'text-[#005566]' : 'text-slate-700'}`}>
                                                            {type.label}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </section>

                                    {/* Trajet : départ (agence, fixe) à gauche, destination à droite */}
                                    <section className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm">
                                        <div className="grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)]">
                                            <div className="p-4 sm:p-5 bg-slate-50 border-b md:border-b-0 md:border-r border-slate-200 sm:rounded-t-2xl md:rounded-tr-none md:rounded-l-2xl">
                                                <p className="text-sm font-semibold text-slate-900">Départ</p>
                                                <div className="mt-3 flex items-center gap-3">
                                                    <span className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[#007a8a] shrink-0">
                                                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                                        </svg>
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="text-base font-semibold text-slate-900 truncate uppercase">{formData.expediteur_ville || '—'}</p>
                                                        <p className="text-sm text-slate-500 truncate capitalize">{(formData.pays_depart || '—').toLowerCase()}</p>
                                                    </div>
                                                </div>
                                                <p className="mt-2 text-xs text-slate-400">Fixé par votre agence</p>
                                            </div>

                                            <div className="p-4 sm:p-5 space-y-4 min-w-0">
                                                <p className="text-sm font-semibold text-slate-900">Destination</p>

                                    {/* Trajet — DHD : pays puis trajet ville-à-ville */}
                                    {(formData.type_expedition === 'GROUPAGE_DHD_AERIEN' || formData.type_expedition === 'GROUPAGE_DHD_MARITIME') && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="space-y-1.5">
                                                <label htmlFor="dhd-country-select" className="block text-sm font-medium text-slate-700">
                                                    Pays de destination <span className="text-amber-600">*</span>
                                                </label>
                                                <SearchableDropdown
                                                    id="dhd-country-select"
                                                    options={dhdAvailableCountries}
                                                    onSelect={(country) => {
                                                        setSelectedDhdCountryCode(country.code || country.id);
                                                        setSelectedRouteId("");
                                                        setSelectedRoute(null);
                                                    }}
                                                    placeholder={selectedDhdCountryCode
                                                        ? dhdAvailableCountries.find(c => c.code === selectedDhdCountryCode)?.label || "Rechercher un pays..."
                                                        : "Rechercher un pays..."}
                                                    className="w-full"
                                                    buttonClassName="h-11 text-sm font-medium"
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="route-select" className="block text-sm font-medium text-slate-700">
                                                    Trajet disponible <span className="text-amber-600">*</span>
                                                </label>
                                                <SearchableDropdown
                                                    id="route-select"
                                                    options={availableRouteOptions}
                                                    onSelect={(option) => handleRouteSelect(option.id)}
                                                    disabled={!selectedDhdCountryCode}
                                                    placeholder={!selectedDhdCountryCode
                                                        ? "Choisissez d'abord un pays"
                                                        : selectedRouteId
                                                            ? availableRouteOptions.find(r => r.id === selectedRouteId)?.label || "Rechercher un trajet..."
                                                            : "Rechercher un trajet..."}
                                                    className="w-full"
                                                    buttonClassName="h-11 text-sm font-medium"
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {/* Trajet — CA : pays puis trajet (même pattern que DHD) */}
                                    {formData.type_expedition === 'GROUPAGE_CA' && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="space-y-1.5">
                                                <label htmlFor="ca-country-select" className="block text-sm font-medium text-slate-700">
                                                    Pays de destination <span className="text-amber-600">*</span>
                                                </label>
                                                <SearchableDropdown
                                                    id="ca-country-select"
                                                    options={caAvailableCountries}
                                                    onSelect={(country) => {
                                                        setSelectedCaCountryCode(country.code || country.id);
                                                        setSelectedRouteId("");
                                                        setSelectedRoute(null);
                                                    }}
                                                    placeholder={selectedCaCountryCode
                                                        ? caAvailableCountries.find(c => c.code === selectedCaCountryCode)?.label || "Rechercher un pays..."
                                                        : "Rechercher un pays..."}
                                                    className="w-full"
                                                    buttonClassName="h-11 text-sm font-medium"
                                                />
                                                {caAvailableCountries.length === 0 && (
                                                    <p className="text-xs text-amber-600">⚠️ Aucun pays CA configuré pour cette agence</p>
                                                )}
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="ca-route-select" className="block text-sm font-medium text-slate-700">
                                                    Trajet disponible <span className="text-amber-600">*</span>
                                                </label>
                                                <SearchableDropdown
                                                    id="ca-route-select"
                                                    options={availableRouteOptions}
                                                    onSelect={(option) => handleRouteSelect(option.id)}
                                                    disabled={!selectedCaCountryCode}
                                                    placeholder={!selectedCaCountryCode
                                                        ? "Choisissez d'abord un pays"
                                                        : selectedRouteId
                                                            ? availableRouteOptions.find(r => r.id === selectedRouteId)?.label || "Rechercher un trajet..."
                                                            : "Rechercher un trajet..."}
                                                    className="w-full"
                                                    buttonClassName="h-11 text-sm font-medium"
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {/* Destination LD : pays puis ville libre */}
                                    {formData.type_expedition === 'SIMPLE' && (
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="space-y-1.5">
                                                <label htmlFor="pays_destination" className="block text-sm font-medium text-slate-700">
                                                    Pays de destination <span className="text-amber-600">*</span>
                                                </label>
                                                <>
                                                    {/* Sélecteur de pays pour LD avec recherche */}
                                                    <SearchableDropdown
                                                        id="pays_destination"
                                                        options={availableCountriesForLD}
                                                        onSelect={(country) => {
                                                            setSelectedRouteId(country.id);

                                                            if (!country.zone) return;

                                                            // country.tarif peut être null si le pays n'est couvert
                                                            // que par le tarif de base du backoffice (pas encore
                                                            // personnalisé par l'agence) - le montant sera alors
                                                            // obtenu via la simulation API, qui applique déjà le
                                                            // même fallback côté backend.
                                                            setSelectedRoute(country.tarif || null);

                                                            // Utiliser getCountryName(code) pour avoir le nom en casse
                                                            // correcte indépendamment du label affiché (qui est en majuscules).
                                                            const paysName = country.code ? getCountryName(country.code) : extractCountryName(country.label);

                                                            setFormData(prev => ({
                                                                ...prev,
                                                                pays_destination: paysName,
                                                                code_pays_destination: country.code || "",
                                                                destinataire_ville: "",
                                                            }));
                                                        }}
                                                        placeholder={selectedRouteId
                                                            ? availableCountriesForLD.find(c => c.id === selectedRouteId)?.label || "Rechercher un pays..."
                                                            : formData.pays_destination
                                                                ? formData.pays_destination.toUpperCase()
                                                                : "Rechercher un pays..."}
                                                        className="w-full"
                                                        buttonClassName="h-11 text-sm font-medium"
                                                    />
                                                    
                                                    {availableCountriesForLD.length === 0 && (
                                                        <p className="text-[10px] text-amber-600 mt-1 flex items-center gap-1">
                                                            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                            </svg>
                                                            Aucun pays configuré
                                                        </p>
                                                    )}
                                                </>
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="destinataire_ville" className="block text-sm font-medium text-slate-700">
                                                    Ville de destination <span className="text-amber-600">*</span>
                                                </label>
                                                <CityAutocomplete
                                                    id="destinataire_ville"
                                                    value={formData.destinataire_ville}
                                                    onChange={(val) => setFormData(prev => ({ ...prev, destinataire_ville: val }))}
                                                    cities={citiesForDestination}
                                                    loading={citiesLoading}
                                                    inputCls={inputCls}
                                                />
                                            </div>
                                        </div>
                                    )}

                                    {/* Destination Interville : commune dans le pays de l'agence */}
                                    {formData.type_expedition === 'INTERVILLE' && (
                                        <div className="space-y-1.5">
                                            <label htmlFor="destinataire_ville" className="block text-sm font-medium text-slate-700">
                                                Commune de destination <span className="text-amber-600">*</span>
                                            </label>
                                                <>
                                                    <SearchableDropdown
                                                        id="destinataire_ville"
                                                        options={intervilleAvailableCommunes.map(c => ({ ...c, label: c.label.toUpperCase() }))}
                                                        onSelect={(commune) => {
                                                            setFormData(prev => ({
                                                                ...prev,
                                                                destinataire_commune_id: commune.id,
                                                                destinataire_ville: commune.label,
                                                            }));
                                                        }}
                                                        disabled={intervilleAvailableCommunes.length === 0}
                                                        placeholder={formData.destinataire_commune_id
                                                            ? (intervilleAvailableCommunes.find(c => c.id === formData.destinataire_commune_id)?.label || "").toUpperCase() || "Rechercher une commune..."
                                                            : "Rechercher une commune..."}
                                                        className="w-full"
                                                        buttonClassName="h-11 text-sm font-medium"
                                                    />
                                                    {intervilleAvailableCommunes.length === 0 && (
                                                        <p className="text-xs text-amber-600 mt-1">Aucune commune configurée.</p>
                                                    )}
                                                </>
                                        </div>
                                    )}

                                    {/* DHD / CA : la ville d'arrivée est déduite du trajet choisi */}
                                    {(formData.type_expedition === 'GROUPAGE_DHD_AERIEN' || formData.type_expedition === 'GROUPAGE_DHD_MARITIME' || formData.type_expedition === 'GROUPAGE_CA') && formData.destinataire_ville && (
                                        <div className="flex items-center gap-3 p-3 rounded-xl bg-[#e6f6f8] border border-[#007a8a]/20">
                                            <span className="w-9 h-9 rounded-lg bg-white flex items-center justify-center text-[#007a8a] shrink-0">
                                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                                </svg>
                                            </span>
                                            <div className="min-w-0">
                                                <p className="text-xs text-[#005566]/70">Arrivée</p>
                                                <p className="text-sm font-semibold text-[#005566] uppercase break-words">
                                                    {formData.destinataire_ville}{formData.pays_destination ? `, ${formData.pays_destination}` : ''}
                                                </p>
                                            </div>
                                        </div>
                                    )}
                                            </div>
                                        </div>
                                    </section>

                                    {/* Navigation */}
                                    <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                                        <p className={`flex-1 text-sm ${missingStep1Fields.length > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                                            {missingStep1Fields.length > 0
                                                ? `À compléter : ${missingStep1Fields.join(', ')}`
                                                : 'Trajet complet'}
                                        </p>
                                        <button
                                            type="button"
                                            onClick={handleNextStep}
                                            disabled={!canProceedToStep2()}
                                            className={`h-11 px-6 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2 active:scale-95 ${
                                                canProceedToStep2()
                                                    ? 'bg-[#007a8a] text-white hover:bg-[#005566] shadow-sm'
                                                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                            }`}
                                        >
                                            Suivant : Colis
                                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                            </svg>
                                        </button>
                                    </div>
                                </div>
                            </>
                        )}


                        {/* ÉTAPE 2: ENREGISTRER LES COLIS */}
                        {step === 2 && (
                            <div className={simulationResult ? "grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6" : "space-y-4 sm:space-y-6"}>
                                <div className={simulationResult ? "lg:col-span-2 space-y-4 sm:space-y-6" : "space-y-4 sm:space-y-6"}>
                                    <section>
                                        <div className="px-3 sm:px-0 py-3 sm:py-4 flex items-center justify-between gap-3 flex-wrap">
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-xl bg-[#007a8a] flex items-center justify-center flex-shrink-0">
                                                    <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                                                    </svg>
                                                </div>
                                                <div>
                                                    <h2 className="text-base sm:text-lg font-semibold text-slate-900">Étape 2 — Colis</h2>
                                                    <p className="text-sm text-slate-500">Poids, dimensions, contenu</p>
                                                </div>
                                            </div>
                                            {/* Rappel du type d'expédition choisi à l'étape 1 - invisible sinon
                                                une fois passé à cette étape. */}
                                            {(() => {
                                                const typeChoisi = TYPE_EXPEDITION_OPTIONS.find(t => t.value === formData.type_expedition);
                                                return typeChoisi ? (
                                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-50 border border-cyan-100 text-xs font-semibold text-cyan-800">
                                                        <span>{typeChoisi.icon}</span>
                                                        {typeChoisi.label}
                                                    </span>
                                                ) : null;
                                            })()}
                                        </div>
                                        <div className="space-y-4 sm:space-y-5">
                                            {formData.colis.map((colis, index) => (
                                                <div key={index} className="bg-white sm:rounded-2xl border-y sm:border border-slate-200 shadow-sm overflow-hidden">
                                                    <div className="flex items-center gap-3 px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200">
                                                        <span className="w-8 h-8 rounded-lg bg-[#007a8a] text-white text-sm font-semibold flex items-center justify-center shrink-0">{index + 1}</span>
                                                        <div className="min-w-0 flex-1">
                                                            <p className="text-sm font-semibold text-slate-900 truncate">{colis.designation?.trim() || `Colis ${index + 1}`}</p>
                                                            <p className="text-xs text-slate-500">
                                                                {parseFloat(colis.poids) > 0 ? `${colis.poids} kg` : 'Poids à saisir'}
                                                                {' · '}
                                                                {colis.articles?.length || 0} article{(colis.articles?.length || 0) > 1 ? 's' : ''}
                                                            </p>
                                                        </div>
                                                        <div className="flex items-center gap-1 shrink-0">
                                                            <button
                                                                type="button"
                                                                onClick={() => duplicateColis(index)}
                                                                title="Dupliquer ce colis"
                                                                className="h-9 px-2.5 rounded-lg text-sm font-medium text-slate-600 flex items-center gap-1.5 hover:bg-white hover:text-[#007a8a] border border-transparent hover:border-slate-200 transition-colors"
                                                            >
                                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                                </svg>
                                                                <span className="hidden sm:inline">Dupliquer</span>
                                                            </button>
                                                            {formData.colis.length > 1 && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => removeColis(index)}
                                                                    title="Supprimer ce colis"
                                                                    className="h-9 px-2.5 rounded-lg text-sm font-medium text-red-600 flex items-center gap-1.5 hover:bg-red-50 transition-colors"
                                                                >
                                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                                                    </svg>
                                                                    <span className="hidden sm:inline">Supprimer</span>
                                                                </button>
                                                            )}
                                                        </div>
                                                    </div>

                                                    <div className="grid lg:grid-cols-[minmax(0,1fr)_240px]">
                                                    <div className="p-4 sm:p-5 space-y-4 min-w-0">

                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                        <div className="space-y-1.5">
                                                            <label className="block text-sm font-medium text-slate-700">
                                                                Désignation <span className="text-amber-600">*</span>
                                                            </label>
                                                            <input
                                                                type="text"
                                                                value={colis.designation}
                                                                onChange={(e) => handleColisChange(index, 'designation', e.target.value)}
                                                                placeholder="Ex: Carton de vêtements…"
                                                                className={inputCls(colis.designation, true)}
                                                            />
                                                        </div>
                                                        
                                                        {/* Catégorie - Uniquement pour DHD (AERIEN et MARITIME) */}
                                                        {formData.type_expedition.includes('DHD') && (
                                                            <div className="space-y-1.5">
                                                                <label className="block text-sm font-medium text-slate-700">
                                                                    Catégorie <span className="text-amber-600">*</span>
                                                                    <span className="text-xs text-slate-400 ml-2">
                                                                        ({filteredCategories.length} disponible{filteredCategories.length > 1 ? 's' : ''})
                                                                    </span>
                                                                </label>
                                                                <select
                                                                    value={colis.category_id}
                                                                    onChange={(e) => handleColisChange(index, 'category_id', e.target.value)}
                                                                    className={`w-full rounded-lg text-sm font-medium h-11 px-3 ${getInputBorderClass(colis.category_id, false)}`}
                                                                >
                                                                    <option value="">Sélectionner…</option>
                                                                    {filteredCategories?.map(cat => (
                                                                        <option key={cat.id} value={cat.id}>{cat.nom}</option>
                                                                    ))}
                                                                </select>
                                                                {filteredCategories.length === 0 ? (
                                                                    <p className="text-xs text-amber-600 mt-1">⚠️ Aucune catégorie disponible pour ce trajet</p>
                                                                ) : !colis.category_id && (
                                                                    <p className="text-xs text-amber-600 mt-1">⚠️ Catégorie obligatoire pour DHD</p>
                                                                )}
                                                            </div>
                                                        )}
                                                    </div>

                                                    {/* Formats de colis - Uniquement pour Interville (tarif forfaitaire par format/trajet) :
                                                        sélection directe du format au lieu de saisir poids/dimensions à la main, qui
                                                        pré-remplit les champs ci-dessous (ajustables ensuite). */}
                                                    {formData.type_expedition === 'INTERVILLE' && grilleFormatsColis.length > 0 && (
                                                        <div className="space-y-1.5">
                                                            <label className="block text-sm font-medium text-slate-700">
                                                                Format du colis <span className="text-amber-600">*</span>
                                                            </label>
                                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                                {grilleFormatsColis.map((format, rangFormat) => {
                                                                    const estSelectionne = colis.format_colis_id === format.id;
                                                                    // Taille de l'icône croissante selon le rang dans la grille (plus
                                                                    // petit format = icône la plus petite) - repère visuel rapide.
                                                                    const tailleIcone = 14 + rangFormat * 3;
                                                                    return (
                                                                        <button
                                                                            key={format.id}
                                                                            type="button"
                                                                            onClick={() => handleSelectFormatColis(index, format)}
                                                                            className={`flex flex-col items-center gap-1 p-2.5 rounded-lg border text-center transition ${
                                                                                estSelectionne
                                                                                    ? 'border-cyan-600 bg-cyan-50 ring-1 ring-cyan-600'
                                                                                    : 'border-slate-200 bg-white hover:border-cyan-300 hover:bg-cyan-50/50'
                                                                            }`}
                                                                        >
                                                                            <svg
                                                                                width={tailleIcone} height={tailleIcone}
                                                                                className={estSelectionne ? 'text-cyan-700' : 'text-slate-400'}
                                                                                fill="none" viewBox="0 0 24 24" stroke="currentColor"
                                                                            >
                                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                                                                            </svg>
                                                                            <span className={`text-xs font-semibold ${estSelectionne ? 'text-cyan-800' : 'text-slate-600'}`}>
                                                                                {format.nom}
                                                                            </span>
                                                                            <span className="text-[10px] text-slate-400 leading-tight">
                                                                                {format.poids_max != null ? `≤ ${format.poids_max} kg` : 'illimité'}
                                                                            </span>
                                                                        </button>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* Mesures et montants - mobile : poids (+ dimensions) sur une ligne,
                                                        emballage / estimation côte à côte ; desktop : tout sur une ligne. */}
                                                    <div className={`grid gap-2 sm:gap-3 ${showDimensions ? 'grid-cols-4 sm:grid-cols-6' : 'grid-cols-2 sm:grid-cols-3'}`}>
                                                        {renderColisNum(index, colis, 'poids', 'Poids', 'kg', { required: true, className: showDimensions ? '' : 'col-span-2 sm:col-span-1' })}
                                                        {showDimensions && renderColisNum(index, colis, 'longueur', 'Long.', 'cm')}
                                                        {showDimensions && renderColisNum(index, colis, 'largeur', 'Larg.', 'cm')}
                                                        {showDimensions && renderColisNum(index, colis, 'hauteur', 'Haut.', 'cm')}
                                                        {renderColisNum(index, colis, 'prix_emballage', 'Emballage', getCurrencyLabel(), { step: 'any', className: showDimensions ? 'col-span-2 sm:col-span-1' : '' })}
                                                        {renderColisNum(index, colis, 'prix_estimation', 'Valeur estimée', getCurrencyLabel(), { step: 'any', className: showDimensions ? 'col-span-2 sm:col-span-1' : '' })}
                                                    </div>

                                                    {/* Format du colis - Uniquement pour Interville (tarif dépendant du format) : alerte si
                                                        l'ajustement manuel du poids/des dimensions fait sortir le colis du format choisi
                                                        via les cartes ci-dessus (le backend facture toujours selon poids/dimensions réels,
                                                        jamais le format figé - voir determinerFormatColis côté serveur). */}
                                                    {formData.type_expedition === 'INTERVILLE' && (() => {
                                                        const formatDeduit = determinerFormatColisLocal(colis.poids, colis.longueur, colis.largeur, colis.hauteur);
                                                        const formatChoisi = grilleFormatsColis.find(f => f.id === colis.format_colis_id);
                                                        const incoherent = formatChoisi && formatDeduit && formatChoisi.id !== formatDeduit.id;

                                                        if (!colis.format_colis_id) {
                                                            return (
                                                                <p className="text-xs text-amber-600">⚠️ Sélectionnez un format de colis ci-dessus.</p>
                                                            );
                                                        }

                                                        return (
                                                            <div className={`flex items-center gap-2 p-2.5 rounded-lg border ${incoherent ? 'bg-amber-50 border-amber-200' : 'bg-cyan-50 border-cyan-100'}`}>
                                                                <svg className={`w-4 h-4 shrink-0 ${incoherent ? 'text-amber-500' : 'text-cyan-600'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4" />
                                                                </svg>
                                                                <p className={`text-xs ${incoherent ? 'text-amber-700' : 'text-cyan-800'}`}>
                                                                    {incoherent ? (
                                                                        <>Poids/dimensions ajustés : le format facturé sera <span className="font-semibold">{formatDeduit.nom}</span>, pas {formatChoisi.nom}.</>
                                                                    ) : (
                                                                        <>Format sélectionné : <span className="font-semibold">{formatChoisi.nom}</span></>
                                                                    )}
                                                                </p>
                                                            </div>
                                                        );
                                                    })()}

                                                    {/* Articles */}
                                                    <div className="space-y-2">
                                                        <div className="flex items-center justify-between">
                                                            <label className="block text-sm font-medium text-slate-700">
                                                                Articles contenus <span className="text-amber-600">*</span>
                                                            </label>
                                                            {(!colis.articles || colis.articles.length === 0) && (
                                                                <span className="text-[11px] font-medium text-amber-600 flex items-center gap-1">
                                                                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
                                                                    </svg>
                                                                    Requis
                                                                </span>
                                                            )}
                                                        </div>
                                                        <div className={`flex gap-2 rounded-lg border ${(!colis.articles || colis.articles.length === 0) ? 'border-amber-300 bg-amber-50/40' : 'border-transparent'}`}>
                                                            <SearchableDropdown
                                                                options={getFilteredProducts(colis.category_id).map(p => ({ 
                                                                    id: p.id,
                                                                    label: p.designation 
                                                                }))}
                                                                onSelect={(option) => handleAddArticle(index, option)}
                                                                placeholder={
                                                                    formData.type_expedition === 'GROUPAGE_CA'
                                                                        ? "Rechercher un article éligible CA (toutes catégories)..."
                                                                        : (formData.type_expedition === 'SIMPLE')
                                                                            ? "Rechercher un article..."
                                                                            : (colis.category_id ? "Rechercher un article..." : "Sélectionnez d'abord une catégorie")
                                                                }
                                                                className="flex-1"
                                                            />
                                                        </div>
                                                        {colis.articles && colis.articles.length > 0 ? (
                                                            <div className="flex flex-wrap gap-2 mt-2">
                                                                {colis.articles.map((article, artIdx) => (
                                                                    <ArticleChip
                                                                        key={artIdx}
                                                                        article={article}
                                                                        onRemove={() => handleRemoveArticle(index, artIdx)}
                                                                    />
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <p className="text-xs text-amber-600 mt-1">
                                                                Ajoutez au moins un article pour pouvoir calculer le tarif.
                                                            </p>
                                                        )}
                                                    </div>
                                                    </div>

                                                    {/* Photo du colis - colonne de droite sur desktop, bande en bas sur mobile */}
                                                    <aside className="border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50/70 p-4 sm:p-5 flex lg:flex-col items-center lg:items-stretch gap-3">
                                                        <div className={`relative w-20 h-20 lg:w-full lg:h-auto lg:aspect-square shrink-0 rounded-xl border border-dashed ${colis.photo ? 'border-slate-300' : 'border-amber-400'} bg-white overflow-hidden flex items-center justify-center`}>
                                                            {colis.photo ? (
                                                                <>
                                                                    <PhotoThumb file={colis.photo} />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleColisChange(index, 'photo', null)}
                                                                        title="Retirer la photo"
                                                                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-white/90 shadow flex items-center justify-center text-slate-600 hover:text-red-600"
                                                                    >
                                                                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                                                        </svg>
                                                                    </button>
                                                                </>
                                                            ) : (
                                                                <div className="flex flex-col items-center gap-1 text-slate-300">
                                                                    <svg className="w-7 h-7 lg:w-10 lg:h-10" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                                    </svg>
                                                                    <span className="hidden lg:block text-xs text-slate-400">Aucune photo</span>
                                                                </div>
                                                            )}
                                                        </div>
                                                        <div className="flex-1 w-full min-w-0 space-y-2">
                                                            <p className="text-sm font-medium text-slate-700">
                                                                Photo <span className="text-amber-600">*</span>
                                                            </p>
                                                            {!colis.photo && (
                                                                <p className="text-xs text-amber-600">Obligatoire pour continuer.</p>
                                                            )}
                                                            <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
                                                                {/* Mobile : capture="environment" ouvre l'appareil photo natif. Ordinateur : capture
                                                                    est ignoré par le navigateur, on ouvre la webcam dans une fenêtre (CameraCapture). */}
                                                                <label
                                                                    onClick={(e) => {
                                                                        if (!estEcranTactile() && navigator.mediaDevices?.getUserMedia) {
                                                                            e.preventDefault();
                                                                            setCameraColisIndex(index);
                                                                        }
                                                                    }}
                                                                    className="h-10 flex items-center justify-center gap-2 cursor-pointer rounded-lg bg-[#007a8a] hover:bg-[#005566] text-white text-sm font-medium transition-colors"
                                                                >
                                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                                                                    </svg>
                                                                    Appareil
                                                                    <input
                                                                        type="file"
                                                                        accept="image/*"
                                                                        capture="environment"
                                                                        className="sr-only"
                                                                        onChange={(e) => { handleColisPhoto(index, e.target.files[0] || null); e.target.value = ''; }}
                                                                    />
                                                                </label>
                                                                <label className="h-10 flex items-center justify-center gap-2 cursor-pointer rounded-lg border border-slate-300 bg-white hover:border-[#007a8a] hover:text-[#007a8a] text-slate-700 text-sm font-medium transition-colors">
                                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                                                                    </svg>
                                                                    Galerie
                                                                    <input
                                                                        type="file"
                                                                        accept="image/jpeg,image/png,image/webp"
                                                                        className="sr-only"
                                                                        onChange={(e) => { handleColisPhoto(index, e.target.files[0] || null); e.target.value = ''; }}
                                                                    />
                                                                </label>
                                                            </div>
                                                        </div>
                                                    </aside>
                                                    </div>
                                                </div>
                                            ))}

                                            <button
                                                type="button"
                                                onClick={addColis}
                                                className="w-full h-12 border-y-2 sm:border-2 border-dashed border-slate-300 sm:rounded-2xl text-sm font-semibold text-slate-600 hover:border-[#007a8a] hover:text-[#007a8a] hover:bg-[#e6f6f8] transition-all flex items-center justify-center gap-2"
                                            >
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                                                </svg>
                                                Ajouter un colis
                                            </button>

                                            {/* DHD Maritime : minimum 50 kg (règle appliquée aussi côté backend) */}
                                            {formData.type_expedition === 'GROUPAGE_DHD_MARITIME' && totalWeight < 50 && (
                                                <div className="p-3 bg-amber-50 rounded-lg border border-amber-200 text-xs font-medium text-amber-800">
                                                    Le DHD Maritime nécessite un poids total d'au moins 50 kg (actuellement {totalWeight.toFixed(2)} kg). En dessous, utilisez le DHD Aérien.
                                                </div>
                                            )}

                                            {/* Récapitulatif + actions */}
                                            <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3 lg:sticky lg:bottom-4 z-10">
                                                <div className="grid grid-cols-3 sm:flex sm:items-center gap-2 sm:gap-8 flex-1 min-w-0">
                                                    <div>
                                                        <p className="text-xs text-slate-500">Colis</p>
                                                        <p className="text-base font-semibold text-slate-900">{formData.colis.length}</p>
                                                    </div>
                                                    <div>
                                                        <p className="text-xs text-slate-500">Poids total</p>
                                                        <p className="text-base font-semibold text-slate-900">{totalWeight.toFixed(2)} kg</p>
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs text-slate-500">Emballage</p>
                                                        <p className="text-base font-semibold text-orange-600 truncate">{totalEmballage.toLocaleString()} {getCurrencyLabel()}</p>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-[auto_1fr] sm:flex gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setStep(1)}
                                                    className="h-11 px-4 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                                >
                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                                                    </svg>
                                                    Retour
                                                </button>
                                                {/* Une fois le tarif calculé (et à jour), l'action suivante est dans le bloc tarif */}
                                                {(!simulationResult || colisDirty) && (
                                                <button
                                                    type="button"
                                                    onClick={handleSimulate}
                                                    disabled={simulating || !formData.colis.every(isColisComplete)}
                                                    className={`h-11 px-5 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2 active:scale-95 ${
                                                        simulating || !formData.colis.every(isColisComplete)
                                                            ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                                            : 'bg-[#007a8a] text-white hover:bg-[#005566] shadow-sm'
                                                    }`}
                                                >
                                                    {simulating ? (
                                                        <>
                                                            <Spinner size="sm" color="current" />
                                                            Calcul en cours...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                                                            </svg>
                                                            {simulationResult ? 'Recalculer le tarif' : 'Calculer le tarif'}
                                                            <kbd className="hidden lg:inline text-[11px] font-medium opacity-70">Ctrl+S</kbd>
                                                        </>
                                                    )}
                                                </button>
                                                )}
                                                </div>
                                            </div>
                                        </div>
                                    </section>
                                </div>

                                {/* Panneau de tarification */}
                                {simulationResult && (
                                    <div className="lg:col-span-1">
                                        <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm lg:sticky lg:top-4 overflow-hidden">
                                            <div className="flex items-center gap-2 px-4 py-3 bg-[#e6f6f8] border-b border-[#007a8a]/15">
                                                <svg className="w-5 h-5 text-[#007a8a]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                                                </svg>
                                                <h3 className="text-sm font-semibold text-[#005566]">Tarif estimé</h3>
                                            </div>
                                            <div className="p-4 space-y-3">
                                                {colisDirty && (
                                                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-800">
                                                        Colis modifiés depuis ce calcul : le montant n'est plus à jour, recalculez le tarif.
                                                    </div>
                                                )}
                                                <dl className={`space-y-2 text-sm ${colisDirty ? 'opacity-50' : ''}`}>
                                                    <FraisExpeditionLigne tarif={simulationTarif} montant={simulationTarif?.montant_expedition || simulationResult?.total_price} />
                                                    <div className="flex justify-between gap-3">
                                                        <dt className="text-slate-500">Frais d'emballage</dt>
                                                        <dd className="font-medium text-slate-900 whitespace-nowrap">{totalEmballage.toLocaleString()} {getCurrencyLabel()}</dd>
                                                    </div>
                                                    <div className="flex justify-between items-baseline gap-3 pt-3 border-t border-slate-200">
                                                        <dt className="font-semibold text-slate-900">Total</dt>
                                                        <dd className="text-xl font-semibold text-orange-600 whitespace-nowrap">{(parseFloat(simulationTarif?.montant_expedition || simulationResult?.total_price || 0) + totalEmballage).toLocaleString()} {getCurrencyLabel()}</dd>
                                                    </div>
                                                </dl>
                                                {!colisDirty && (
                                                    <>
                                                        {formData.colis.some(c => !c.photo) && (
                                                            <p className="text-xs text-amber-700">Ajoutez la photo de chaque colis pour continuer.</p>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={handleNextStep}
                                                            disabled={!canProceedToStep3()}
                                                            className={`w-full h-11 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                                                                canProceedToStep3()
                                                                    ? 'bg-[#007a8a] text-white hover:bg-[#005566] shadow-sm'
                                                                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                                            }`}
                                                        >
                                                            Suivant : Clients
                                                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                                            </svg>
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        )}


                        {/* Étape 3: Identifier les clients avec inputs uniformisés */}
                        {step === 3 && (
                            <section>
                                <div className="px-3 sm:px-0 py-3 sm:py-4 flex items-center gap-3">
                                    <div className="w-10 h-10 rounded-xl bg-[#007a8a] flex items-center justify-center flex-shrink-0">
                                        <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
                                        </svg>
                                    </div>
                                    <div>
                                        <h2 className="text-base sm:text-lg font-semibold text-slate-900">Étape 3 — Clients</h2>
                                        <p className="text-sm text-slate-500">Expéditeur et destinataire</p>
                                    </div>
                                </div>
                                <div className="space-y-4">
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                                    {/* Expéditeur */}
                                    <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm">
                                        <div className="flex items-center gap-3 px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 sm:rounded-t-2xl">
                                            <span className="w-9 h-9 rounded-lg bg-[#e6f6f8] text-[#007a8a] flex items-center justify-center shrink-0">
                                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                                                </svg>
                                            </span>
                                            <div className="min-w-0">
                                                <h3 className="text-sm font-semibold text-slate-900">Expéditeur</h3>
                                                <p className="text-xs text-slate-500">Client qui dépose les colis</p>
                                            </div>
                                        </div>
                                        <div className="p-4 sm:p-5">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="space-y-1.5">
                                                <label htmlFor="expediteur_nom_prenom" className="block text-sm font-medium text-slate-700">
                                                    Nom complet <span className="text-amber-600">*</span>
                                                </label>
                                                <input
                                                    id="expediteur_nom_prenom"
                                                    type="text"
                                                    name="expediteur_nom_prenom"
                                                    value={formData.expediteur_nom_prenom}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: Jean Kouassi..."
                                                    className={inputCls(formData.expediteur_nom_prenom, true)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="expediteur_telephone" className="block text-sm font-medium text-slate-700">
                                                    Téléphone <span className="text-amber-600">*</span>
                                                </label>
                                                <input
                                                    id="expediteur_telephone"
                                                    type="tel"
                                                    name="expediteur_telephone"
                                                    value={formData.expediteur_telephone}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: +225 07 XX XX XX XX..."
                                                    className={inputCls(formData.expediteur_telephone, true)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="expediteur_email" className="block text-sm font-medium text-slate-700">Email</label>
                                                <input
                                                    id="expediteur_email"
                                                    type="email"
                                                    name="expediteur_email"
                                                    value={formData.expediteur_email}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: jean@example.com..."
                                                    className={inputCls(formData.expediteur_email, false)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="expediteur_adresse" className="block text-sm font-medium text-slate-700">Adresse <span className="text-amber-600">*</span></label>
                                                <input
                                                    id="expediteur_adresse"
                                                    type="text"
                                                    name="expediteur_adresse"
                                                    value={formData.expediteur_adresse}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: Cocody, Angré..."
                                                    className={inputCls(formData.expediteur_adresse, true)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="expediteur_numero_piece_identite" className="block text-sm font-medium text-slate-700">
                                                    N° pièce d'identité <span className="text-amber-600">*</span>
                                                </label>
                                                <input
                                                    id="expediteur_numero_piece_identite"
                                                    type="text"
                                                    name="expediteur_numero_piece_identite"
                                                    value={formData.expediteur_numero_piece_identite}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: CI001234567..."
                                                    className={inputCls(formData.expediteur_numero_piece_identite, true)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="expediteur_date_expiration_piece_identite" className="block text-sm font-medium text-slate-700">
                                                    Expiration de la pièce <span className="text-amber-600">*</span>
                                                </label>
                                                <input
                                                    id="expediteur_date_expiration_piece_identite"
                                                    type="date"
                                                    name="expediteur_date_expiration_piece_identite"
                                                    value={formData.expediteur_date_expiration_piece_identite}
                                                    onChange={handleInputChange}
                                                    min={new Date(Date.now() + 86400000).toISOString().split('T')[0]}
                                                    className={inputCls(formData.expediteur_date_expiration_piece_identite, true)}
                                                />
                                            </div>
                                            {renderClientField('expediteur_whatsapp_number', 'WhatsApp', { type: 'tel', placeholder: '+2250700000000', hint: 'Format international, sans espaces' })}
                                            {renderClientField('expediteur_societe', 'Société', { placeholder: 'Ex: Ets Kouassi' })}
                                            {renderClientField('expediteur_quartier', 'Quartier', { placeholder: 'Ex: Angré 8e tranche' })}
                                            {renderClientField('expediteur_code_postal', 'Code postal', { placeholder: 'Ex: 01 BP 1234' })}
                                        </div>
                                        </div>
                                    </div>

                                    {/* Destinataire */}
                                    <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm">
                                        <div className="flex items-center gap-3 px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 sm:rounded-t-2xl">
                                            <span className="w-9 h-9 rounded-lg bg-[#e6f6f8] text-[#007a8a] flex items-center justify-center shrink-0">
                                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
                                                </svg>
                                            </span>
                                            <div className="min-w-0 flex-1">
                                                <h3 className="text-sm font-semibold text-slate-900">Destinataire</h3>
                                                <p className="text-xs text-slate-500 truncate">Reçoit les colis à {formData.destinataire_ville || 'destination'}</p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={handleCopySenderToRecipient}
                                                disabled={!formData.expediteur_nom_prenom && !formData.expediteur_telephone}
                                                title="Reprendre les informations de l'expéditeur"
                                                className="h-9 px-2.5 rounded-lg text-sm font-medium text-[#007a8a] hover:bg-white border border-transparent hover:border-slate-200 disabled:text-slate-300 disabled:hover:bg-transparent disabled:hover:border-transparent disabled:cursor-not-allowed flex items-center gap-1.5 shrink-0"
                                            >
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                                                </svg>
                                                <span className="hidden sm:inline">Même que l'expéditeur</span>
                                            </button>
                                        </div>
                                        <div className="p-4 sm:p-5">
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                            <div className="space-y-1.5">
                                                <label htmlFor="destinataire_nom_prenom" className="block text-sm font-medium text-slate-700">
                                                    Nom complet <span className="text-amber-600">*</span>
                                                </label>
                                                <input
                                                    id="destinataire_nom_prenom"
                                                    type="text"
                                                    name="destinataire_nom_prenom"
                                                    value={formData.destinataire_nom_prenom}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: Marie Dupont..."
                                                    className={inputCls(formData.destinataire_nom_prenom, true)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="destinataire_telephone" className="block text-sm font-medium text-slate-700">
                                                    Téléphone <span className="text-amber-600">*</span>
                                                </label>
                                                <input
                                                    id="destinataire_telephone"
                                                    type="tel"
                                                    name="destinataire_telephone"
                                                    value={formData.destinataire_telephone}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: +33 6 XX XX XX XX..."
                                                    className={inputCls(formData.destinataire_telephone, true)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="destinataire_email" className="block text-sm font-medium text-slate-700">Email</label>
                                                <input
                                                    id="destinataire_email"
                                                    type="email"
                                                    name="destinataire_email"
                                                    value={formData.destinataire_email}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: marie@example.com..."
                                                    className={inputCls(formData.destinataire_email, false)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="destinataire_adresse" className="block text-sm font-medium text-slate-700">Adresse <span className="text-amber-600">*</span></label>
                                                <input
                                                    id="destinataire_adresse"
                                                    type="text"
                                                    name="destinataire_adresse"
                                                    value={formData.destinataire_adresse}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: 12 rue de la Paix..."
                                                    className={inputCls(formData.destinataire_adresse, true)}
                                                />
                                            </div>
                                            <div className="space-y-1.5">
                                                <label htmlFor="destinataire_code_postal" className="block text-sm font-medium text-slate-700">Code postal</label>
                                                <input
                                                    id="destinataire_code_postal"
                                                    type="text"
                                                    name="destinataire_code_postal"
                                                    value={formData.destinataire_code_postal}
                                                    onChange={handleInputChange}
                                                    placeholder="Ex: 75001..."
                                                    className={inputCls(formData.destinataire_code_postal, false)}
                                                />
                                            </div>
                                            {renderClientField('destinataire_whatsapp_number', 'WhatsApp', { type: 'tel', placeholder: '+33600000000', hint: 'Format international, sans espaces' })}
                                            {renderClientField('destinataire_societe', 'Société', { placeholder: 'Ex: SARL Dupont' })}
                                            {renderClientField('destinataire_quartier', 'Quartier', { placeholder: 'Ex: Plateau' })}
                                            {renderClientField('destinataire_etat', 'État / Région', { placeholder: 'Ex: Île-de-France' })}
                                        </div>
                                        </div>
                                    </div>
                                </div>

                                    {/* Navigation */}
                                    {(() => {
                                        const manquants = [
                                            !formData.expediteur_nom_prenom && "nom de l'expéditeur",
                                            !formData.expediteur_telephone && "téléphone de l'expéditeur",
                                            !formData.expediteur_adresse?.trim() && "adresse de l'expéditeur",
                                            !formData.expediteur_numero_piece_identite && "n° de pièce",
                                            !formData.expediteur_date_expiration_piece_identite && "expiration de la pièce",
                                            !formData.destinataire_nom_prenom && "nom du destinataire",
                                            !formData.destinataire_telephone && "téléphone du destinataire",
                                            !formData.destinataire_adresse?.trim() && "adresse du destinataire",
                                        ].filter(Boolean);
                                        return (
                                            <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3 lg:sticky lg:bottom-4 z-10">
                                                <p className={`flex-1 text-sm ${manquants.length ? 'text-amber-700' : 'text-emerald-700'}`}>
                                                    {manquants.length ? `À compléter : ${manquants.join(', ')}` : 'Clients identifiés'}
                                                </p>
                                                <div className="grid grid-cols-[auto_1fr] sm:flex gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => setStep(2)}
                                                        className="h-11 px-4 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                                    >
                                                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                                                        </svg>
                                                        Retour
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={handleNextStep}
                                                        disabled={!canProceedToStep4()}
                                                        className={`h-11 px-5 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2 active:scale-95 ${
                                                            canProceedToStep4()
                                                                ? 'bg-[#007a8a] text-white hover:bg-[#005566] shadow-sm'
                                                                : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                                        }`}
                                                    >
                                                        Suivant : Paiement
                                                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                                                        </svg>
                                                    </button>
                                                </div>
                                            </div>
                                        );
                                    })()}
                                </div>
                            </section>
                        )}


                        {/* ÉTAPE 4: ENCAISSER ET VALIDER */}
                        {step === 4 && (
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
                                <div className="lg:col-span-2">
                                    <section className="overflow-hidden">
                                        <div className="px-3 sm:px-0 py-3 sm:py-4 flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-xl bg-[#007a8a] flex items-center justify-center flex-shrink-0">
                                                <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                                                </svg>
                                            </div>
                                            <div>
                                                <h2 className="text-base sm:text-lg font-semibold text-slate-900">Étape 4 — Paiement</h2>
                                                <p className="text-sm text-slate-500">Mode de paiement et finalisation</p>
                                            </div>
                                        </div>
                                        <div className="space-y-4">
                                            {/* Récapitulatif de l'expédition */}
                                            <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm">
                                                <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 sm:rounded-t-2xl">
                                                    <h3 className="text-sm font-semibold text-slate-900">Récapitulatif</h3>
                                                    <span className="px-2.5 py-1 rounded-lg bg-[#e6f6f8] text-xs font-medium text-[#005566] truncate">
                                                        {TYPE_EXPEDITION_OPTIONS.find(t => t.value === formData.type_expedition)?.label || formData.type_expedition}
                                                    </span>
                                                </div>
                                                <div className="p-4 sm:p-5 space-y-4">
                                                    {/* Trajet */}
                                                    <div className="flex items-center gap-3">
                                                        <div className="min-w-0 flex-1">
                                                            <p className="text-xs text-slate-500">Départ</p>
                                                            <p className="text-sm font-semibold text-slate-900 uppercase break-words">{formData.expediteur_ville || '—'}</p>
                                                        </div>
                                                        <div className="flex items-center gap-1 text-[#007a8a] shrink-0">
                                                            <span className="w-8 sm:w-16 border-t-2 border-dashed border-[#007a8a]/40" />
                                                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                                                            </svg>
                                                        </div>
                                                        <div className="min-w-0 flex-1 text-right">
                                                            <p className="text-xs text-slate-500">Arrivée</p>
                                                            <p className="text-sm font-semibold text-slate-900 uppercase break-words">{formData.destinataire_ville || '—'}</p>
                                                        </div>
                                                    </div>
                                                    {/* Chiffres */}
                                                    <div className="grid grid-cols-3 gap-2 py-3 border-y border-slate-100">
                                                        <div>
                                                            <p className="text-xs text-slate-500">Colis</p>
                                                            <p className="text-sm font-semibold text-slate-900">{formData.colis.length}</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs text-slate-500">Poids total</p>
                                                            <p className="text-sm font-semibold text-slate-900">{totalWeight.toFixed(2)} kg</p>
                                                        </div>
                                                        <div>
                                                            <p className="text-xs text-slate-500">Articles</p>
                                                            <p className="text-sm font-semibold text-slate-900">{formData.colis.reduce((n, c) => n + (c.articles?.length || 0), 0)}</p>
                                                        </div>
                                                    </div>
                                                    {/* Clients */}
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                        {[
                                                            { titre: 'Expéditeur', nom: formData.expediteur_nom_prenom, tel: formData.expediteur_telephone },
                                                            { titre: 'Destinataire', nom: formData.destinataire_nom_prenom, tel: formData.destinataire_telephone },
                                                        ].map(p => (
                                                            <div key={p.titre} className="p-3 rounded-xl bg-slate-50 border border-slate-200 min-w-0">
                                                                <p className="text-xs text-slate-500">{p.titre}</p>
                                                                <p className="text-sm font-semibold text-slate-900 break-words">{p.nom || '—'}</p>
                                                                <p className="text-sm text-slate-600">{p.tel || '—'}</p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>

                                            {/* Options de service — masquées pour LD (SIMPLE) */}
                                            {formData.type_expedition !== 'SIMPLE' && <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm p-4 sm:p-5 space-y-3">
                                                <h3 className="text-sm font-semibold text-slate-900">Options de service</h3>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                    {/* Livraison à domicile */}
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData(prev => ({ ...prev, is_livraison_domicile: !prev.is_livraison_domicile }))}
                                                        aria-pressed={formData.is_livraison_domicile}
                                                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                                                            formData.is_livraison_domicile
                                                                ? 'border-cyan-600 bg-cyan-50'
                                                                : 'border-slate-200 bg-white hover:border-slate-300'
                                                        }`}
                                                    >
                                                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                                                            formData.is_livraison_domicile ? 'bg-cyan-100' : 'bg-slate-100'
                                                        }`}>
                                                            <svg className={`w-5 h-5 ${formData.is_livraison_domicile ? 'text-cyan-700' : 'text-slate-400'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                                                            </svg>
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <p className={`text-sm font-medium ${formData.is_livraison_domicile ? 'text-cyan-800' : 'text-slate-600'}`}>
                                                                Livraison à domicile
                                                            </p>
                                                            <p className="text-xs text-slate-500 mt-0.5">
                                                                {formData.is_livraison_domicile ? 'Activée' : 'Désactivée'}
                                                            </p>
                                                        </div>
                                                        <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${
                                                            formData.is_livraison_domicile
                                                                ? 'border-cyan-600 bg-cyan-600'
                                                                : 'border-slate-300'
                                                        }`}>
                                                            {formData.is_livraison_domicile && (
                                                                <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                                </svg>
                                                            )}
                                                        </div>
                                                    </button>

                                                    {/* Paiement à crédit */}
                                                    <button
                                                        type="button"
                                                        onClick={() => setFormData(prev => ({ 
                                                            ...prev, 
                                                            is_paiement_credit: !prev.is_paiement_credit,
                                                            statut_paiement: !prev.is_paiement_credit ? 'en_attente' : 'paye'
                                                        }))}
                                                        aria-pressed={formData.is_paiement_credit}
                                                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-all ${
                                                            formData.is_paiement_credit
                                                                ? 'border-amber-500 bg-amber-50'
                                                                : 'border-slate-200 bg-white hover:border-slate-300'
                                                        }`}
                                                    >
                                                        <div className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${
                                                            formData.is_paiement_credit ? 'bg-amber-100' : 'bg-slate-100'
                                                        }`}>
                                                            <svg className={`w-5 h-5 ${formData.is_paiement_credit ? 'text-amber-600' : 'text-slate-400'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                                                            </svg>
                                                        </div>
                                                        <div className="flex-1 min-w-0">
                                                            <p className={`text-sm font-medium ${formData.is_paiement_credit ? 'text-amber-700' : 'text-slate-600'}`}>
                                                                Paiement à crédit
                                                            </p>
                                                            <p className="text-xs text-slate-500 mt-0.5">
                                                                {formData.is_paiement_credit ? 'Sans encaissement immédiat' : 'Paiement immédiat'}
                                                            </p>
                                                        </div>
                                                        <div className={`w-4 h-4 rounded-full border-2 flex-shrink-0 flex items-center justify-center ${
                                                            formData.is_paiement_credit
                                                                ? 'border-amber-500 bg-amber-500'
                                                                : 'border-slate-300'
                                                        }`}>
                                                            {formData.is_paiement_credit && (
                                                                <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                                </svg>
                                                            )}
                                                        </div>
                                                    </button>
                                                </div>
                                            </div>}

                                            {/* Mode de paiement */}
                                            {!formData.is_paiement_credit && (
                                                <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm p-4 sm:p-5 space-y-3">
                                                    <h3 className="text-sm font-semibold text-slate-900">Mode de paiement</h3>
                                                    <div className="grid grid-cols-3 gap-2 sm:gap-3">
                                                        <button
                                                            onClick={() => setPaymentMethod('cash')}
                                                            aria-pressed={paymentMethod === 'cash'}
                                                            className={`p-3 rounded-xl border transition-all active:scale-95 ${
                                                                paymentMethod === 'cash'
                                                                    ? 'border-cyan-600 bg-cyan-50'
                                                                    : 'border-slate-200 hover:border-slate-300'
                                                            }`}
                                                        >
                                                            <div className="flex flex-col items-center gap-2">
                                                                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                                                                    paymentMethod === 'cash' ? 'bg-cyan-100' : 'bg-slate-100'
                                                                }`}>
                                                                    <svg className={`w-5 h-5 ${paymentMethod === 'cash' ? 'text-cyan-700' : 'text-slate-500'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                                                                    </svg>
                                                                </div>
                                                                <span className={`text-xs sm:text-sm font-medium text-center leading-tight ${paymentMethod === 'cash' ? 'text-cyan-800' : 'text-slate-600'}`}>
                                                                    Espèces
                                                                </span>
                                                            </div>
                                                        </button>
                                                        <button
                                                            onClick={() => setPaymentMethod('mobile_money')}
                                                            aria-pressed={paymentMethod === 'mobile_money'}
                                                            className={`p-3 rounded-xl border transition-all active:scale-95 ${
                                                                paymentMethod === 'mobile_money'
                                                                    ? 'border-cyan-600 bg-cyan-50'
                                                                    : 'border-slate-200 hover:border-slate-300'
                                                            }`}
                                                        >
                                                            <div className="flex flex-col items-center gap-2">
                                                                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                                                                    paymentMethod === 'mobile_money' ? 'bg-cyan-100' : 'bg-slate-100'
                                                                }`}>
                                                                    <svg className={`w-5 h-5 ${paymentMethod === 'mobile_money' ? 'text-cyan-700' : 'text-slate-500'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z" />
                                                                    </svg>
                                                                </div>
                                                                <span className={`text-xs sm:text-sm font-medium text-center leading-tight ${paymentMethod === 'mobile_money' ? 'text-cyan-800' : 'text-slate-600'}`}>
                                                                    Mobile Money
                                                                </span>
                                                            </div>
                                                        </button>
                                                        <button
                                                            onClick={() => setPaymentMethod('bank_transfer')}
                                                            aria-pressed={paymentMethod === 'bank_transfer'}
                                                            className={`p-3 rounded-xl border transition-all active:scale-95 ${
                                                                paymentMethod === 'bank_transfer'
                                                                    ? 'border-cyan-600 bg-cyan-50'
                                                                    : 'border-slate-200 hover:border-slate-300'
                                                            }`}
                                                        >
                                                            <div className="flex flex-col items-center gap-2">
                                                                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                                                                    paymentMethod === 'bank_transfer' ? 'bg-cyan-100' : 'bg-slate-100'
                                                                }`}>
                                                                    <svg className={`w-5 h-5 ${paymentMethod === 'bank_transfer' ? 'text-cyan-700' : 'text-slate-500'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
                                                                    </svg>
                                                                </div>
                                                                <span className={`text-xs sm:text-sm font-medium text-center leading-tight ${paymentMethod === 'bank_transfer' ? 'text-cyan-800' : 'text-slate-600'}`}>
                                                                    Virement
                                                                </span>
                                                            </div>
                                                        </button>
                                                    </div>

                                                    {/* Référence pour Mobile Money */}
                                                    {paymentMethod === 'mobile_money' && (
                                                        <div className="space-y-1.5">
                                                            <label htmlFor="payment_reference" className="block text-sm font-medium text-slate-700">
                                                                Référence de transaction
                                                            </label>
                                                            <input
                                                                id="payment_reference"
                                                                type="text"
                                                                value={paymentReference}
                                                                onChange={(e) => setPaymentReference(e.target.value)}
                                                                placeholder="Ex: MM123456789..."
                                                                className={inputCls(paymentReference, false)}
                                                            />
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {formData.is_paiement_credit && (
                                                <div className="p-4 bg-amber-50 rounded-lg border border-amber-200 flex items-start gap-3">
                                                    <svg className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                                                    </svg>
                                                    <div>
                                                        <p className="text-sm font-semibold text-amber-800">Paiement à crédit</p>
                                                        <p className="text-sm text-amber-700 mt-0.5">Cette expédition sera enregistrée sans encaissement immédiat.</p>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Retour (la validation est dans le bloc montant) */}
                                            <div className="hidden lg:flex">
                                                <button
                                                    type="button"
                                                    onClick={() => setStep(3)}
                                                    className="h-11 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                                >
                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                                                    </svg>
                                                    Retour
                                                </button>
                                            </div>
                                        </div>
                                    </section>
                                </div>

                                {/* Bloc montant + validation */}
                                <div className="lg:col-span-1 lg:pt-[72px]">
                                    <div className="bg-white border-y sm:border border-slate-200 sm:rounded-2xl shadow-sm lg:sticky lg:top-4">
                                        <div className="flex items-center gap-2 px-4 py-3 bg-[#e6f6f8] border-b border-[#007a8a]/15 sm:rounded-t-2xl">
                                            <svg className="w-5 h-5 text-[#007a8a]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                                            </svg>
                                            <h3 className="text-sm font-semibold text-[#005566]">
                                                {formData.is_paiement_credit ? 'Montant à crédit' : 'Montant à encaisser'}
                                            </h3>
                                        </div>
                                        <div className="p-4 space-y-3">
                                            <dl className="space-y-2 text-sm">
                                                <FraisExpeditionLigne tarif={simulationTarif} montant={simulationTarif?.montant_expedition || simulationResult?.total_price} />
                                                <div className="flex justify-between gap-3">
                                                    <dt className="text-slate-500">Frais d'emballage</dt>
                                                    <dd className="font-medium text-slate-900 whitespace-nowrap">{totalEmballage.toLocaleString()} {getCurrencyLabel()}</dd>
                                                </div>
                                                <div className="flex justify-between items-baseline gap-3 pt-3 border-t border-slate-200">
                                                    <dt className="font-semibold text-slate-900">Total</dt>
                                                    <dd className="text-xl font-semibold text-orange-600 whitespace-nowrap">{(parseFloat(simulationTarif?.montant_expedition || simulationResult?.total_price || 0) + totalEmballage).toLocaleString()} {getCurrencyLabel()}</dd>
                                                </div>
                                            </dl>
                                            <p className="text-xs text-slate-500">
                                                {formData.is_paiement_credit
                                                    ? 'Aucun encaissement maintenant'
                                                    : `Paiement par ${paymentMethod === 'cash' ? 'espèces' : paymentMethod === 'mobile_money' ? 'Mobile Money' : 'virement'}`}
                                            </p>
                                            <div className="grid grid-cols-[auto_1fr] lg:grid-cols-1 gap-2">
                                                <button
                                                    type="button"
                                                    onClick={() => setStep(3)}
                                                    className="lg:hidden h-11 px-4 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2"
                                                >
                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                                                    </svg>
                                                    Retour
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setShowSubmitConfirm(true)}
                                                    disabled={status === 'loading'}
                                                    className={`h-11 px-4 rounded-lg text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
                                                        status === 'loading'
                                                            ? 'bg-slate-200 text-slate-400 cursor-not-allowed'
                                                            : 'bg-[#007a8a] text-white hover:bg-[#005566] shadow-sm'
                                                    }`}
                                                >
                                                    {status === 'loading' ? (
                                                        <>
                                                            <Spinner size="sm" color="current" />
                                                            Création en cours...
                                                        </>
                                                    ) : (
                                                        <>
                                                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                                                            </svg>
                                                            Valider l'expédition
                                                            <kbd className="hidden lg:inline text-[11px] font-medium opacity-70">Ctrl+Entrée</kbd>
                                                        </>
                                                    )}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </div> {/* fin max-w-7xl contenu scrollable */}
            </div>

            {/* Confirmation avant création définitive de l'expédition */}
            <ConfirmationModal
                isOpen={showSubmitConfirm}
                onClose={() => setShowSubmitConfirm(false)}
                onConfirm={() => {
                    setShowSubmitConfirm(false);
                    handleSubmit();
                }}
                title="Confirmer l'expédition"
                message={
                    formData.is_paiement_credit
                        ? "Cette expédition sera enregistrée à crédit, sans encaissement immédiat. Confirmez-vous la création ?"
                        : `Un encaissement de ${(parseFloat(simulationTarif?.montant_expedition || simulationResult?.total_price || 0) + totalEmballage).toLocaleString()} ${getCurrencyLabel()} sera enregistré. Confirmez-vous la création de cette expédition ?`
                }
                confirmText="Confirmer et créer"
                cancelText="Annuler"
                type="success"
                isLoading={status === 'loading'}
            />

            {/* Modal de succès */}
            {showSuccessModal && currentExpedition && (
                <PrintSuccessModal
                    expedition={currentExpedition}
                    agency={{
                        ...(agencyData?.agence || agencyData || {}),
                        logo: getLogoUrl(agencyData?.agence?.logo || agencyData?.logo)
                    }}
                    onClose={() => {
                        setShowSuccessModal(false);
                        resetStatus();
                        cleanSimulation();
                        clearCurrentExpedition();
                        navigate('/expeditions');
                    }}
                />
            )}
        </>
    );
};

export default CreateExpeditionV2;
