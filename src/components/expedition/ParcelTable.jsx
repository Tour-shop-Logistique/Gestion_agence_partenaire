import React from 'react';
import { Package } from 'lucide-react';
import ColisPhoto from '../common/ColisPhoto';
import { getCurrencyLabel } from '../../utils/format';

const fmt = (n) => new Intl.NumberFormat('fr-FR').format(Number(n) || 0);
const num = (n) => parseFloat(n || 0) || 0;

// Paire libellé / valeur, masquée si la valeur est vide.
const Info = ({ label, children, className = '' }) => (children ? (
    <div className={`min-w-0 ${className}`}>
        <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</dt>
        <dd className="text-sm font-medium text-slate-800 mt-0.5 break-words">{children}</dd>
    </div>
) : null);

/**
 * Colis de l'expédition. Chaque carte se lit en trois blocs :
 * identité (nom, code, total), caractéristiques, détail du prix.
 * montant_colis_total = tarif + prestation, l'emballage est facturé à part.
 */
const ParcelTable = ({ colis = [], devise }) => {
    const cur = getCurrencyLabel(devise);
    const totalWeight = colis.reduce((sum, c) => sum + num(c.poids), 0);

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[#e6f6f8] border-b border-[#c4e8ed]">
                <h2 className="flex items-center gap-3 text-base sm:text-lg font-semibold text-slate-900">
                    <span className="w-9 h-9 rounded-xl bg-[#007a8a] text-white flex items-center justify-center shrink-0">
                        <Package className="w-5 h-5" />
                    </span>
                    Colis
                    <span className="px-2.5 py-0.5 rounded-full bg-[#007a8a] text-white text-sm font-semibold">{colis.length}</span>
                </h2>
                <span className="text-sm font-semibold text-[#005566]">{totalWeight.toFixed(1)} kg au total</span>
            </div>

            {colis.length === 0 ? (
                <p className="py-10 text-center text-base text-slate-500">Aucun colis enregistré</p>
            ) : (
                <ul className="divide-y divide-slate-200">
                    {colis.map((parcel, idx) => {
                        const articles = Array.isArray(parcel.articles)
                            ? parcel.articles.map((a) => (typeof a === 'string' ? a : a?.designation)).filter(Boolean)
                            : [];
                        const pct = num(parcel.pourcentage_prestation);
                        const prix = [
                            ['Tarif', parcel.montant_colis_base],
                            [`Prest.${pct > 0 ? ` ${pct}%` : ''}`, parcel.montant_colis_prestation],
                            ['Emb.', parcel.prix_emballage],
                        ];
                        const photo = parcel.photo_url ? (
                            <ColisPhoto colis={parcel} size="md" />
                        ) : (
                            <div className="w-14 h-14 shrink-0 rounded-lg bg-slate-100 flex items-center justify-center text-slate-400">
                                <Package className="w-6 h-6" strokeWidth={1.5} />
                            </div>
                        );
                        const dims = num(parcel.longueur) + num(parcel.largeur) + num(parcel.hauteur) > 0
                            ? `${num(parcel.longueur)}×${num(parcel.largeur)}×${num(parcel.hauteur)} cm`
                            : null;
                        const total = num(parcel.montant_colis_total) + num(parcel.prix_emballage);
                        return (
                            <li key={parcel.id || idx}>
                                {/* Mobile : en-tête, infos en lignes pleine largeur, bandeau de prix. */}
                                <div className="lg:hidden px-4 py-4 space-y-3">
                                    <div className="flex items-start gap-3">
                                        {photo}
                                        <div className="min-w-0 flex-1">
                                            <p className="text-base font-semibold text-slate-900 break-words leading-snug">{parcel.designation || `Colis ${idx + 1}`}</p>
                                            <p className="text-xs font-mono text-slate-500 mt-0.5">{parcel.code_colis || `COL-${idx + 1}`}</p>
                                        </div>
                                        <p className="text-base font-semibold text-orange-600 tabular-nums whitespace-nowrap">
                                            {fmt(total)} <span className="text-xs font-medium">{cur}</span>
                                        </p>
                                    </div>
                                    {articles.length > 0 && (
                                        <p className="text-sm text-slate-600 break-words">{articles.join(', ')}</p>
                                    )}
                                    <dl className="divide-y divide-slate-100 text-sm">
                                        {[
                                            ['Poids · Dimensions', `${num(parcel.poids)} kg${dims ? ` · ${dims}` : ''}`],
                                            ['Catégorie', parcel.category?.nom || '—'],
                                            ['Valeur', num(parcel.prix_estimation) > 0 ? `${fmt(parcel.prix_estimation)} ${cur}` : '—'],
                                        ].map(([label, value]) => (
                                            <div key={label} className="flex items-start justify-between gap-4 py-1.5">
                                                <dt className="text-slate-500 shrink-0">{label}</dt>
                                                <dd className="font-medium text-slate-800 text-right break-words min-w-0">{value}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                    <dl className="grid grid-cols-3 rounded-lg bg-slate-50 border border-slate-200 divide-x divide-slate-200 text-center">
                                        {prix.map(([label, value]) => (
                                            <div key={label} className="px-2 py-2">
                                                <dt className="text-xs text-slate-500">{label}</dt>
                                                <dd className="text-sm font-semibold text-slate-800 tabular-nums">{fmt(value)}</dd>
                                            </div>
                                        ))}
                                    </dl>
                                </div>

                                {/* Ordinateur : deux lignes, chaque colonne = libellé/valeur. */}
                                <div className="hidden lg:flex px-5 py-4 gap-4">
                                {photo}
                                <div className="min-w-0 flex-1 grid grid-cols-12 gap-x-4 gap-y-2.5 items-start">
                                    <div className="col-span-4 min-w-0">
                                        <p className="text-base font-semibold text-slate-900 break-words leading-snug">
                                            {parcel.designation || `Colis ${idx + 1}`}
                                            <span className="ml-2 text-xs font-mono font-normal text-slate-500">{parcel.code_colis || `COL-${idx + 1}`}</span>
                                        </p>
                                        {articles.length > 0 && (
                                            <p className="text-sm text-slate-500 mt-0.5 break-words">{articles.join(', ')}</p>
                                        )}
                                    </div>
                                    <Info label="Poids · Dimensions" className="col-span-2">
                                        {`${num(parcel.poids)} kg`}
                                        {dims && <span className="block text-xs text-slate-500">{dims}</span>}
                                    </Info>
                                    <Info label="Catégorie" className="col-span-2">{parcel.category?.nom || '—'}</Info>
                                    <Info label="Valeur" className="col-span-1">{num(parcel.prix_estimation) > 0 ? `${fmt(parcel.prix_estimation)} ${cur}` : '—'}</Info>
                                    <div className="col-span-3 text-right">
                                        <p className="text-lg font-semibold text-orange-600 tabular-nums whitespace-nowrap">
                                            {fmt(total)} <span className="text-sm font-medium">{cur}</span>
                                        </p>
                                        <p className="text-xs text-slate-500 tabular-nums">
                                            {prix.map(([label, value], i) => (
                                                <span key={label}>{i > 0 && ' · '}{label} <span className="font-medium text-slate-700">{fmt(value)}</span></span>
                                            ))}
                                        </p>
                                    </div>
                                </div>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            )}
        </section>
    );
};

export default ParcelTable;
