import { useCallback } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
    createExpedition as createExpeditionThunk,
    simulateExpedition as simulateExpeditionThunk,
    fetchExpeditions,
    fetchColis,
    fetchExpeditionById,
    clearSimulation,
    clearExpeditionStatus,
    setCurrentExpedition,
    fetchDemandesClients,
    acceptDemandeClient,
    refuseDemandeClient,
    clearCurrentExpedition,
    confirmExpeditionReception,
    receiveColisDepart as receiveColisDepartThunk,
    updateExpeditionControl as updateExpeditionControlThunk,
    fetchExpeditionsReception,
    receiveColisDestination as receiveColisDestinationThunk,
    sendColisToEntrepot as sendColisToEntrepotThunk,
    initiateRecupColis as initiateRecupColisThunk,
    verifyRecupColis as verifyRecupColisThunk,
    recordTransaction as recordTransactionThunk
} from "../store/slices/expeditionSlice";
import { fetchProducts, fetchCategories } from "../store/slices/productSlice";

// Requêtes de liste en cours, par type + paramètres. Remplace l'ancien test
// `status === 'loading'` : ce status est partagé par toutes les requêtes du
// slice (demandes du Header, détail, actions…), donc une page qui arrivait
// pendant un autre chargement sautait le sien et restait vide.
const inflight = new Map();
const dedupe = (key, run) => {
    if (inflight.has(key)) return inflight.get(key);
    const promise = Promise.resolve(run()).finally(() => inflight.delete(key));
    inflight.set(key, promise);
    return promise;
};

/**
 * Hook personnalisé pour gérer les expéditions
 */
export const useExpedition = () => {
    const dispatch = useDispatch();

    // Sélecteurs de l'état
    const {
        expeditions, meta, status,
        colis, colisMeta, colisStatus,
        simulationStatus, simulationResult,
        currentExpedition, error, message,
        lastFilters, lastColisFilters, lastDemandesFilters,
        demandes, demandesMeta,
        reception, receptionMeta, lastReceptionFilters, stale
    } = useSelector(state => state.expedition);
    const { list: products, categories, status: productStatus, error: productError } = useSelector(state => state.products);

    // Actions
    const createExpedition = useCallback((data) => dispatch(createExpeditionThunk(data)), [dispatch]);
    const simulateExpedition = useCallback((data) => dispatch(simulateExpeditionThunk(data)), [dispatch]);

    const loadExpeditions = useCallback((params = { page: 1 }, forceRefresh = false) => {
        // Optimisation : ne pas recharger si les filtres sont identiques et qu'on a déjà réussi
        const isSameParams = lastFilters &&
            String(params.page) === String(lastFilters.page) &&
            String(params.date_debut) === String(lastFilters.date_debut) &&
            String(params.date_fin) === String(lastFilters.date_fin) &&
            String(params.mode || '') === String(lastFilters.mode || '');

        if (!forceRefresh && !stale.expeditions && lastFilters && isSameParams && status === 'succeeded') {
            return Promise.resolve();
        }
        return dedupe(`expeditions:${JSON.stringify(params)}`, () => dispatch(fetchExpeditions(params)));
    }, [dispatch, lastFilters, status, stale.expeditions]);

    const loadColis = useCallback((params = { page: 1 }, forceRefresh = false) => {
        const isSameParams = lastColisFilters &&
            String(params.page) === String(lastColisFilters.page) &&
            params.date_debut === lastColisFilters.date_debut &&
            params.date_fin === lastColisFilters.date_fin;

        if (!forceRefresh && !stale.colis && lastColisFilters && isSameParams && colisStatus === 'succeeded') {
            return Promise.resolve();
        }
        return dedupe(`colis:${JSON.stringify(params)}`, () => dispatch(fetchColis(params)));
    }, [dispatch, lastColisFilters, colisStatus, stale.colis]);

    const getExpeditionDetails = useCallback((id) => {
        // Optimisation : si l'expédition est déjà dans l'une des listes, on l'utilise directement
        // Note: on évite d'inclure expeditions et demandes dans les dépendances pour éviter les boucles
        // Le dispatch va gérer la logique de mise en cache
        return dispatch(fetchExpeditionById(id));
    }, [dispatch]);

    const cleanSimulation = useCallback(() => dispatch(clearSimulation()), [dispatch]);

    const loadProducts = useCallback((forceRefresh = false) => {
        if (!forceRefresh && productStatus === 'succeeded') {
            return;
        }
        return dispatch(fetchProducts());
    }, [dispatch, productStatus]);

    const loadCategories = useCallback((forceRefresh = false) => {
        if (!forceRefresh && productStatus === 'succeeded') {
            return;
        }
        return dispatch(fetchCategories());
    }, [dispatch, productStatus]);

    return {
        // État
        expeditions,
        meta,
        colis,
        colisMeta,
        colisStatus,
        products,
        categories,
        status,
        simulationStatus,
        simulationResult,
        currentExpedition,
        productStatus,
        productError,
        error,
        message,
        demandes,
        demandesMeta,
        reception,
        receptionMeta,
        lastReceptionFilters,
        lastFilters,
        lastColisFilters,
        lastDemandesFilters,
        loading: status === 'loading',
        loadingColis: colisStatus === 'loading',
        simulating: simulationStatus === 'loading',

        // Actions
        createExpedition,
        simulateExpedition,
        loadExpeditions,
        loadColis,
        getExpeditionDetails,
        cleanSimulation,
        clearCurrentExpedition: useCallback(() => dispatch(clearCurrentExpedition()), [dispatch]),
        loadProducts,
        loadCategories,
        loadDemandes: useCallback((params = { page: 1 }, forceRefresh = false) => {
            const isSameParams = lastDemandesFilters &&
                String(params.page) === String(lastDemandesFilters.page);

            // ❌ SUPPRESSION de la vérification sur demandes.length qui cause la boucle
            // Car demandes change à chaque fois, ce qui recréé le callback
            if (!forceRefresh && !stale.demandes && lastDemandesFilters && isSameParams && status === 'succeeded') {
                console.log('✅ Demandes déjà chargées avec les mêmes paramètres, skip');
                return Promise.resolve();
            }

            return dedupe(`demandes:${JSON.stringify(params)}`, () => dispatch(fetchDemandesClients(params)));
        }, [dispatch, lastDemandesFilters, status, stale.demandes]), // ❌ RETRAIT de 'demandes' des dépendances
        acceptDemande: useCallback((id) => dispatch(acceptDemandeClient(id)), [dispatch]),
        refuseDemande: useCallback((id, data) => dispatch(refuseDemandeClient({ id, data })), [dispatch]),
        confirmReception: useCallback((id) => dispatch(confirmExpeditionReception(id)), [dispatch]),
        receiveColisDepart: useCallback((codes) => dispatch(receiveColisDepartThunk(codes)), [dispatch]),
        updateExpedition: useCallback((expeditionId, data) => dispatch(updateExpeditionControlThunk({ expeditionId, data })), [dispatch]),
        loadReception: useCallback((params = { page: 1 }, forceRefresh = false) => {
            const isSameParams = lastReceptionFilters &&
                String(params.page) === String(lastReceptionFilters.page);

            if (!forceRefresh && !stale.reception && lastReceptionFilters && isSameParams && status === 'succeeded') {
                return Promise.resolve({ payload: { data: reception, meta: receptionMeta } });
            }
            return dedupe(`reception:${JSON.stringify(params)}`, () => dispatch(fetchExpeditionsReception(params)));
        }, [dispatch, reception, receptionMeta, lastReceptionFilters, status, stale.reception]),
        receiveColisDestination: useCallback((codes) => dispatch(receiveColisDestinationThunk(codes)), [dispatch]),
        sendColisToEntrepot: useCallback((codes) => dispatch(sendColisToEntrepotThunk(codes)), [dispatch]),
        initiateRecupColis: useCallback((codes) => dispatch(initiateRecupColisThunk(codes)), [dispatch]),
        verifyRecupColis: useCallback((data) => dispatch(verifyRecupColisThunk(data)), [dispatch]),
        recordTransaction: useCallback((data) => dispatch(recordTransactionThunk(data)), [dispatch]),
        resetStatus: useCallback(() => dispatch(clearExpeditionStatus()), [dispatch]),
    };
};
