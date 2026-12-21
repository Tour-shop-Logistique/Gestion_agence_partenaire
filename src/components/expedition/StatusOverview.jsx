import React from 'react';
import {
    FileText,
    CheckCircle2,
    Package,
    Plane,
    Ship,
    MapPin,
    Truck,
    ShieldCheck,
    AlertTriangle,
    Check,
    Route,
} from 'lucide-react';
import { getCountryName } from '../../utils/countries';

/**
 * Étapes du cycle de l'expédition. Ordinateur : frise horizontale complète.
 * Mobile : barre segmentée + étape en cours et suivante.
 */
const StatusOverview = ({ expedition, statusInfo }) => {
    const status = expedition.statut_expedition;
    const typeKey = String(expedition.type_expedition || '').toLowerCase();
    const isInterville = typeKey === 'interville';

    const hasFraisAnnexes = parseFloat(expedition.frais_annexes || 0) > 0;
    // Bloquant uniquement si des frais existent ET que l'agence n'a pas encore
    // choisi entre "payé maintenant" et "à percevoir à l'arrivée".
    const decisionAgenceEnAttente = hasFraisAnnexes && !expedition.frais_decision_agence_prise;

    // Interville (cahier des charges §8.1) : pas d'étape HUB ni Arrivée
    // backoffice, le cycle va de la réception en agence de départ à la
    // réception par l'agence de destination.
    const steps = [
        { id: 'registration', label: 'Enregistrement', icon: FileText, completed: true, active: status === 'en_attente' },
        {
            id: 'acceptance', label: 'Validation', icon: CheckCircle2,
            completed: !['en_attente', 'refused'].includes(status),
            active: status === 'accepted',
            blocked: status === 'refused',
        },
        {
            id: 'reception', label: 'Réception', icon: Package,
            completed: ['recu_agence_depart', 'en_transit_entrepot', 'depart_expedition_succes', 'arrivee_expedition_succes', 'recu_agence_destination', 'en_cours_livraison', 'termined'].includes(status),
            active: ['recu_agence_depart', 'en_cours_enlevement', 'en_cours_depot'].includes(status),
        },
        ...(isInterville ? [] : [{
            id: 'hub', label: 'Contrôle HUB', icon: ShieldCheck,
            completed: ['depart_expedition_succes', 'arrivee_expedition_succes', 'recu_agence_destination', 'en_cours_livraison', 'termined'].includes(status),
            active: status === 'en_transit_entrepot',
            blocked: decisionAgenceEnAttente,
        }]),
        {
            id: 'transit', label: isInterville ? 'Départ confirmé' : 'Transit',
            icon: isInterville ? Truck : typeKey.includes('maritime') ? Ship : Plane,
            completed: ['arrivee_expedition_succes', 'recu_agence_destination', 'en_cours_livraison', 'termined'].includes(status),
            active: status === 'depart_expedition_succes',
        },
        ...(isInterville ? [] : [{
            id: 'arrival', label: 'Arrivée', icon: MapPin,
            completed: ['recu_agence_destination', 'en_cours_livraison', 'termined'].includes(status),
            active: status === 'arrivee_expedition_succes',
        }]),
        {
            id: 'end', label: isInterville ? 'Reçue à destination' : 'Livraison',
            icon: isInterville ? MapPin : Truck,
            completed: isInterville
                ? ['recu_agence_destination', 'en_cours_livraison', 'termined'].includes(status)
                : ['termined', 'delivered'].includes(status),
            active: status === (isInterville ? 'recu_agence_destination' : 'en_cours_livraison'),
        },
    ];

    const firstOpen = steps.findIndex((s) => s.active || s.blocked);
    const doneCount = steps.filter((s) => s.completed).length;
    const currentIndex = Math.min(firstOpen >= 0 ? firstOpen : doneCount, steps.length - 1);
    const current = steps[currentIndex];
    const next = steps[currentIndex + 1];

    const exp = expedition.expediteur || {};
    const dest = expedition.destinataire || {};
    const depart = {
        ville: exp.ville || expedition.expediteur_ville,
        pays: getCountryName(expedition.code_pays_depart) || expedition.pays_depart,
    };
    const arrivee = {
        ville: dest.ville || expedition.destinataire_ville,
        pays: getCountryName(expedition.code_pays_destination) || expedition.pays_destination,
    };
    const TransportIcon = isInterville ? Truck : typeKey.includes('maritime') ? Ship : Plane;

    const dotClass = (s) => s.blocked
        ? 'bg-red-500 text-white ring-4 ring-red-100'
        : s.completed
            ? 'bg-emerald-500 text-white'
            : s.active
                ? 'bg-[#007a8c] text-white ring-4 ring-cyan-100'
                : 'bg-white text-slate-400 border-2 border-slate-200';

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center gap-3 px-5 sm:px-6 py-4 bg-slate-50 border-b border-slate-200">
                <span className="w-10 h-10 rounded-xl bg-cyan-100 text-[#005566] flex items-center justify-center shrink-0">
                    <Route className="w-5 h-5" />
                </span>
                <h2 className="text-base sm:text-lg font-semibold text-slate-900">Trajet et suivi</h2>
                {statusInfo && (
                    <span className={`ml-auto px-2.5 py-1 rounded-lg border text-sm font-semibold text-right ${statusInfo.tone}`}>
                        {statusInfo.label}
                    </span>
                )}
            </div>

            {/* Trajet */}
            <div className="px-5 sm:px-6 pt-5">
                <div className="flex items-center gap-3 sm:gap-5">
                    <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Départ</p>
                        <p className="text-base sm:text-lg font-semibold text-slate-900 break-words leading-tight">{depart.ville || '—'}</p>
                        {depart.pays && <p className="text-sm text-slate-500">{depart.pays}</p>}
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-[#007a8c]">
                        <span className="hidden sm:block w-12 lg:w-24 border-t-2 border-dashed border-cyan-300" />
                        <span className="w-10 h-10 rounded-full bg-cyan-100 flex items-center justify-center">
                            <TransportIcon className="w-5 h-5" />
                        </span>
                        <span className="hidden sm:block w-12 lg:w-24 border-t-2 border-dashed border-cyan-300" />
                    </div>
                    <div className="min-w-0 flex-1 text-right">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Arrivée</p>
                        <p className="text-base sm:text-lg font-semibold text-slate-900 break-words leading-tight">{arrivee.ville || '—'}</p>
                        {arrivee.pays && <p className="text-sm text-slate-500">{arrivee.pays}</p>}
                    </div>
                </div>
                {isInterville && expedition.agence_arrivee && (
                    <p className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-50 border border-cyan-200 text-sm text-[#005566]">
                        <MapPin className="w-4 h-4" /> Agence d'arrivée : <span className="font-semibold">{expedition.agence_arrivee.nom_agence}</span>
                    </p>
                )}
            </div>

            {/* Mobile */}
            <div className="sm:hidden px-5 py-5">
                <div className="flex gap-1">
                    {steps.map((s) => (
                        <span
                            key={s.id}
                            className={`h-2 flex-1 rounded-full ${s.blocked ? 'bg-red-500' : s.completed ? 'bg-emerald-500' : s.active ? 'bg-[#007a8c]' : 'bg-slate-200'}`}
                        />
                    ))}
                </div>
                <div className="flex items-center gap-3 mt-4">
                    <span className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${dotClass(current)}`}>
                        {current.completed && !current.blocked ? <Check className="w-5 h-5" strokeWidth={3} /> : <current.icon className="w-5 h-5" />}
                    </span>
                    <div className="min-w-0">
                        <p className="text-sm text-slate-500">Étape {currentIndex + 1} sur {steps.length}</p>
                        <p className={`text-base font-semibold ${current.blocked ? 'text-red-700' : 'text-slate-900'}`}>{current.label}</p>
                    </div>
                    {next && (
                        <p className="ml-auto text-right text-sm text-slate-500">
                            Ensuite<br /><span className="font-semibold text-slate-700">{next.label}</span>
                        </p>
                    )}
                </div>
            </div>

            {/* Ordinateur */}
            <div className="hidden sm:block px-6 py-6">
                <ol className="flex items-start">
                    {steps.map((s, i) => (
                        <li key={s.id} className="flex-1 flex flex-col items-center relative">
                            {i > 0 && (
                                <span className={`absolute top-[21px] right-1/2 w-full h-1 rounded-full ${steps[i - 1].completed ? 'bg-emerald-400' : 'bg-slate-200'}`} />
                            )}
                            <span className={`relative z-10 w-11 h-11 rounded-full flex items-center justify-center ${dotClass(s)}`}>
                                {s.completed && !s.blocked ? <Check className="w-5 h-5" strokeWidth={3} /> : <s.icon className="w-5 h-5" />}
                            </span>
                            <span className={`mt-2.5 text-sm text-center leading-tight px-1 ${s.blocked ? 'font-semibold text-red-600' : s.active ? 'font-semibold text-[#005566]' : s.completed ? 'font-semibold text-slate-700' : 'text-slate-400'}`}>
                                {s.label}
                            </span>
                        </li>
                    ))}
                </ol>
            </div>

            {decisionAgenceEnAttente && (
                <div className="flex items-start gap-3 px-5 sm:px-6 py-3.5 bg-red-50 border-t border-red-200 text-sm sm:text-base text-red-800">
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                    <span>Des frais annexes ont été ajoutés : choisissez s'ils sont payés maintenant ou à l'arrivée.</span>
                </div>
            )}
        </section>
    );
};

export default StatusOverview;
