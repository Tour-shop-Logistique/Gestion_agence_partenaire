import React from 'react';
import { useNavigate } from 'react-router-dom';
import { EyeIcon, MapPinIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { STATUS_CONFIG } from './StatusFilter';
import { getStatusLabel, formatRelativeDate } from '../../utils/expeditionHelpers';
import { getCountryName } from '../../utils/countries';
import ConvertedAmount from '../common/ConvertedAmount';
import ColisPhoto from "../common/ColisPhoto";

/**
 * 📋 LIGNE DE LISTE EXPÉDITION + COLIS
 * Design inspiré d'une vue de suivi colis :
 * - Ligne expédition compacte (référence, client, pays, type, montant, statut, accès rapide)
 * - Sous-lignes colis (code, désignation, statut de réception) pour un accès direct au détail
 */

const getStatusStyle = (status) => {
    const key = status === 'delivered' ? 'termined' : status;
    return STATUS_CONFIG[key] || {
        bgColor: 'bg-slate-50',
        textColor: 'text-slate-600',
        borderColor: 'border-slate-200'
    };
};

const getColisReceptionStatus = (colis) => {
    if (colis.is_collected_by_client) {
        return { label: 'Retiré client', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    }
    if (colis.is_received) {
        return { label: 'Réceptionné', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    }
    if (colis.is_received_by_backoffice) {
        return { label: 'Reçu backoffice', className: 'bg-green-50 text-green-700 border-green-200' };
    }
    return { label: 'En transit', className: 'bg-amber-50 text-amber-700 border-amber-200' };
};

const ExpeditionListItem = ({
    expedition,
    getTypeStyle,
    getTypeLabel,
    onSelectColis
}) => {
    const navigate = useNavigate();
    const colisList = Array.isArray(expedition.colis) ? expedition.colis : [];
    const statusStyle = getStatusStyle(expedition.statut_expedition);
    const clientName = expedition.expediteur?.nom_prenom || expedition.destinataire?.nom_prenom || '—';

    const goToDetails = () => navigate(`/expeditions/${expedition.id}`);

    return (
        <div className="group/exp">
            {/* Ligne expédition */}
            <div
                onClick={goToDetails}
                className="flex flex-wrap lg:flex-nowrap items-center gap-3 lg:gap-4 px-4 py-3.5 cursor-pointer hover:bg-indigo-50/30 transition-colors"
            >
                {/* Icône + référence + sous-titre */}
                <div className="flex items-center gap-3 min-w-0 w-full lg:w-[220px] flex-shrink-0 basis-full lg:basis-auto">
                    <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-base flex-shrink-0">
                        📦
                    </div>
                    <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{expedition.reference}</p>
                        <p className="text-xs text-slate-500 truncate">
                            {clientName} · {formatRelativeDate(expedition.created_at)}
                        </p>
                    </div>
                </div>

                {/* Trajet : Interville affiche communes départ → arrivée
                    (même pays des deux côtés, sans ça rien ne distingue le
                    trajet) ; les autres types gardent le pays unique. */}
                <div className="hidden md:flex items-center gap-1.5 text-xs font-semibold text-slate-600 flex-1 min-w-0">
                    <MapPinIcon className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                    {expedition.type_expedition === 'interville' ? (
                        <span className="truncate">
                            {expedition.commune_depart_nom || '—'} → {expedition.commune_arrivee_nom || '—'}
                        </span>
                    ) : (
                        <span className="truncate">{getCountryName(expedition.code_pays_destination) || getCountryName(expedition.code_pays_depart) || expedition.pays_destination || expedition.pays_depart || '—'}</span>
                    )}
                </div>

                {/* Badge type */}
                <div className="hidden lg:block w-[110px] flex-shrink-0">
                    <span className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${getTypeStyle(expedition.type_expedition)}`}>
                        {getTypeLabel(expedition.type_expedition)}
                    </span>
                </div>

                {/* Montant */}
                <span className="text-sm font-bold text-slate-900 tabular-nums w-24 flex-shrink-0 text-right">
                    <ConvertedAmount amount={expedition.montant_expedition} sourceCurrency={expedition.devise_origine} />
                </span>

                {/* Badge statut */}
                <div className="w-[150px] flex-shrink-0">
                    <span className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold border ${statusStyle.bgColor} ${statusStyle.textColor} ${statusStyle.borderColor}`}>
                        {getStatusLabel(expedition.statut_expedition)}
                    </span>
                </div>

                {/* Compteur colis (mobile) */}
                <span className="lg:hidden text-[10px] font-semibold text-slate-400">
                    {colisList.length} colis
                </span>

                {/* Voir détails */}
                <button
                    onClick={(e) => { e.stopPropagation(); goToDetails(); }}
                    className="ml-auto lg:ml-0 w-8 h-8 rounded-full bg-sky-50 text-sky-600 border border-sky-100 flex items-center justify-center hover:bg-sky-100 transition-all flex-shrink-0"
                    title="Voir les détails"
                >
                    <EyeIcon className="w-4 h-4" />
                </button>
            </div>

            {/* Sous-lignes colis : uniquement utiles quand il y a plusieurs
                colis à distinguer - avec un seul colis, le statut de
                l'expédition suffit déjà et répéter la ligne n'ajoute rien. */}
            {colisList.length > 1 && (
                <div className="bg-slate-50/60 border-t border-slate-100">
                    {colisList.map((item) => {
                        const receptionStatus = getColisReceptionStatus(item);
                        return (
                            <div
                                key={item.id || item.code_colis}
                                onClick={() => onSelectColis?.(item)}
                                className="flex items-center gap-2 pl-8 pr-4 py-2 border-t border-slate-100 first:border-t-0 hover:bg-white cursor-pointer transition-colors"
                            >
                                <span className="text-slate-300 text-xs flex-shrink-0">└</span>
                                <ColisPhoto colis={item} size="xs" />
                                <span className="text-xs font-bold text-indigo-600 truncate">{item.code_colis}</span>
                                {item.designation && (
                                    <span className="text-xs text-slate-400 truncate hidden sm:inline">· {item.designation}</span>
                                )}
                                <span className={`ml-auto px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border flex-shrink-0 ${receptionStatus.className}`}>
                                    {receptionStatus.label}
                                </span>
                                <ChevronRightIcon className="w-4 h-4 text-slate-300 flex-shrink-0" />
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default ExpeditionListItem;
