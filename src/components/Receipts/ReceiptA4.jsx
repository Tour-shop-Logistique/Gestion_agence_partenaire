import React from 'react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import CompanyLogo from '../../assets/logo_transparent.png';
import AppLogo from '../../assets/logo_blanc_shop.jpg';
import { getCountryName } from '../../utils/countries';
import { getCurrencyLabel } from '../../utils/format';
import { useExchangeRate } from '../../hooks/useExchangeRate';

const TYPE_LABELS = {
    simple: 'Livraison directe',
    groupage_dhd_aerien: 'DHD Aérien',
    groupage_dhd_maritime: 'DHD Maritime',
    groupage_afrique: 'Groupage Afrique',
    groupage_ca: 'Colis accompagné',
    interville: 'Interville',
};

// Mise en page impression : l'en-tête (thead) et le pied (tfoot) du tableau
// principal sont répétés par le navigateur sur chaque page imprimée.
const PRINT_CSS = `
.receipt-a4, .receipt-a4 * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.receipt-a4 .no-break { break-inside: avoid; page-break-inside: avoid; }
@media print {
  .receipt-a4 { width: auto !important; min-height: 0 !important; padding: 0 !important; }
}
`;

const fmt = (n) => (Number(n) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });

// Contact expéditeur/destinataire : objet imbriqué ou champs à plat selon la source.
const contactFrom = (expedition, key, paysFallback) => {
    const o = expedition[key] || {};
    const get = (f) => o[f] || expedition[`${key}_${f}`] || '';
    return {
        nom: get('nom_prenom'),
        telephone: get('telephone'),
        email: get('email'),
        adresse: get('adresse'),
        quartier: get('quartier'),
        ville: get('ville'),
        codePostal: get('code_postal'),
        pays: paysFallback,
    };
};

// Articles regroupés par produit avec leur quantité (absente = 1).
const groupArticles = (articles) => {
    const map = new Map();
    (articles || []).forEach((a) => {
        const nom = typeof a === 'string' ? a : a?.designation;
        if (!nom) return;
        const key = (typeof a === 'object' && a.produit_id) || nom;
        const q = (typeof a === 'object' && Number(a.quantite)) || 1;
        const prev = map.get(key);
        map.set(key, { nom, quantite: (prev?.quantite || 0) + q });
    });
    return [...map.values()];
};

const Label = ({ children }) => (
    <p className="text-[8px] font-semibold uppercase tracking-[0.12em] text-slate-400 leading-none mb-1">{children}</p>
);

const ContactBlock = ({ title, contact, accent }) => (
    <div className="no-break flex-1 border border-slate-200 rounded-md px-3 py-2">
        <div className="flex items-center gap-1.5 mb-1.5">
            <span className={`w-1 h-3 rounded-sm ${accent}`} />
            <span className="text-[8px] font-semibold uppercase tracking-[0.12em] text-slate-500">{title}</span>
        </div>
        <p className="text-[11.5px] font-bold text-slate-900 leading-tight uppercase">{contact.nom || '—'}</p>
        <div className="text-[10px] text-slate-600 leading-snug mt-0.5">
            {contact.telephone && <p>{contact.telephone}</p>}
            {contact.email && <p>{contact.email}</p>}
            {(contact.adresse || contact.quartier) && (
                <p>{[contact.adresse, contact.quartier].filter(Boolean).join(', ')}</p>
            )}
            {(contact.ville || contact.codePostal || contact.pays) && (
                <p className="font-semibold text-slate-700">
                    {[[contact.codePostal, contact.ville].filter(Boolean).join(' '), contact.pays].filter(Boolean).join(', ')}
                </p>
            )}
        </div>
    </div>
);

const ReceiptA4 = React.forwardRef(({ expedition, agency }, ref) => {
    const deviseOrigine = expedition?.devise_origine || 'XOF';
    // Hook appelé avant tout retour anticipé (règle des hooks).
    const tauxConversion = useExchangeRate(deviseOrigine, 'EUR');

    if (!expedition) return null;

    const devise = getCurrencyLabel(deviseOrigine);
    const colis = expedition.colis || [];

    const montantExpedition = parseFloat(expedition.montant_expedition) || 0;
    const frais = [
        ['Montant d\'expédition', montantExpedition, true],
        ['Frais annexes', parseFloat(expedition.frais_annexes) || 0],
        ['Frais d\'emballage', parseFloat(expedition.frais_emballage) || 0],
        ['Enlèvement à domicile', parseFloat(expedition.frais_enlevement_domicile) || 0],
        ['Livraison à domicile', parseFloat(expedition.frais_livraison_domicile) || 0],
        ['Frais de retard de retrait', parseFloat(expedition.frais_retard_retrait) || 0],
    ].filter(([, montant, always]) => always || montant > 0);
    const totalAPayer = frais.reduce((s, [, m]) => s + m, 0);

    const paysDepart = getCountryName(expedition.code_pays_depart)
        || expedition.expediteur?.pays || expedition.expediteur_pays || expedition.pays_depart || '';
    const paysDestination = getCountryName(expedition.code_pays_destination)
        || expedition.destinataire?.pays || expedition.destinataire_pays || expedition.pays_destination || '';
    const isFrance = paysDestination.toLowerCase().includes('france');
    const totalEnEuros = tauxConversion ? totalAPayer * tauxConversion : null;

    const expediteur = contactFrom(expedition, 'expediteur', paysDepart);
    const destinataire = contactFrom(expedition, 'destinataire', paysDestination);

    const typeKey = String(expedition.type_expedition || '').toLowerCase();
    const isInterville = typeKey === 'interville';
    const typeLabel = TYPE_LABELS[typeKey] || typeKey.replace(/_/g, ' ') || '—';
    const trajet = isInterville
        ? `${expediteur.ville || '—'} → ${destinataire.ville || '—'}`
        : `${paysDepart || '—'} → ${paysDestination || '—'}`;

    const date = expedition.created_at ? new Date(expedition.created_at) : new Date();
    const invoiceNumber = expedition.reference || `REF-${expedition.id || '0000'}`;
    const isPaid = expedition.statut_paiement === 'paye';

    const logoSrc = agency?.logo || CompanyLogo;
    const agencyName = agency?.nom_agence || agency?.name || agency?.nom || 'Votre agence';
    const agencyAddress = [agency?.adresse || agency?.address, agency?.ville || agency?.city, agency?.pays || agency?.country]
        .filter(Boolean).join(', ');
    const agencyPhone = agency?.telephone || agency?.telephone_agence || agency?.phone || agency?.agence?.telephone || '';
    const agencyEmail = agency?.email || '';

    const lignes = colis.map((c, i) => ({
        code: c.code_colis || `C-${i + 1}`,
        designation: c.designation,
        categorie: c.category?.nom,
        articles: groupArticles(c.articles),
        poids: parseFloat(c.poids) || 0,
        dims: (c.longueur || c.largeur || c.hauteur) ? `${fmt(c.longueur)}×${fmt(c.largeur)}×${fmt(c.hauteur)}` : '—',
        montant: parseFloat(c.montant_colis_total) || 0,
    }));
    const totalArticles = lignes.reduce((s, l) => s + l.articles.reduce((t, a) => t + a.quantite, 0), 0);
    const totalPoids = lignes.reduce((s, l) => s + l.poids, 0);
    const totalColisMontant = lignes.reduce((s, l) => s + l.montant, 0);

    const th = 'px-2 py-1.5 text-[8px] font-semibold uppercase tracking-[0.1em]';
    const td = 'px-2 py-1 align-top';

    return (
        <div
            ref={ref}
            className="receipt-a4 bg-white text-slate-900 font-sans"
            style={{ width: '210mm', minHeight: '297mm', padding: '12mm' }}
        >
            <style>{PRINT_CSS}</style>
            <table className="w-full border-collapse">
                {/* En-tête répété sur chaque page */}
                <thead>
                    <tr>
                        <td className="p-0 pb-3">
                            <div className="flex items-start justify-between gap-6 pb-3 border-b-2 border-slate-900">
                                <div className="flex items-start gap-3 min-w-0">
                                    <img src={logoSrc} alt="" className="h-12 w-12 object-contain shrink-0" />
                                    <div className="min-w-0">
                                        <p className="text-[15px] font-bold uppercase tracking-tight leading-tight">{agencyName}</p>
                                        <div className="text-[9.5px] text-slate-500 leading-snug mt-0.5">
                                            {agencyAddress && <p>{agencyAddress}</p>}
                                            {(agencyPhone || agencyEmail) && <p>{[agencyPhone && `Tél. ${agencyPhone}`, agencyEmail].filter(Boolean).join(' · ')}</p>}
                                        </div>
                                    </div>
                                </div>
                                <div className="text-right shrink-0">
                                    <div className="flex items-center justify-end gap-2">
                                        <img src={AppLogo} alt="Tour Shop" className="h-7 w-auto object-contain rounded" />
                                        <p className="text-[20px] font-bold tracking-[0.18em] leading-none">FACTURE</p>
                                    </div>
                                    <p className="text-[10.5px] font-bold font-mono mt-1.5">N° {invoiceNumber}</p>
                                    <p className="text-[9.5px] text-slate-500 leading-snug">{format(date, 'dd MMMM yyyy à HH:mm', { locale: fr })}</p>
                                </div>
                            </div>
                        </td>
                    </tr>
                </thead>

                {/* Pied répété sur chaque page */}
                <tfoot>
                    <tr>
                        <td className="p-0 pt-3">
                            <div className="border-t border-slate-300 pt-2 text-[7.5px] leading-snug text-slate-500">
                                <p className="text-[8.5px] font-bold text-slate-800 mb-1">
                                    Important : en cas de saisie des colis par les autorités douanières d'un pays tiers, aucun remboursement n'est effectué.
                                </p>
                                <p>
                                    <span className="font-semibold text-slate-600">Conditions générales — </span>
                                    Les marchandises sont transportées aux risques et périls de l'expéditeur sauf déclaration de valeur. Toute réclamation doit être faite à la réception du colis. Les délais de livraison sont donnés à titre indicatif et ne constituent pas un engagement ferme. En cas de perte ou d'avarie, notre responsabilité est strictement limitée à la valeur déclarée ou au barème en vigueur. La signature du bordereau de remise vaut acceptation pleine et entière de nos conditions générales de transport.
                                </p>
                                <div className="flex justify-between mt-1.5 text-[8px] text-slate-400">
                                    <span>{agencyName}{agencyPhone ? ` · ${agencyPhone}` : ''}</span>
                                    <span>Facture N° {invoiceNumber} · Tour Shop</span>
                                </div>
                            </div>
                        </td>
                    </tr>
                </tfoot>

                <tbody>
                    <tr>
                        <td className="p-0">
                            {/* Bandeau d'informations */}
                            <div className="no-break grid grid-cols-5 border border-slate-200 rounded-md divide-x divide-slate-200 mb-3">
                                {[
                                    ['Référence', invoiceNumber, 'font-mono'],
                                    ['Code de suivi', expedition.code_suivi_expedition || '—', 'font-mono'],
                                    ['Type', typeLabel, 'capitalize'],
                                    ['Trajet', trajet, ''],
                                ].map(([label, value, cls]) => (
                                    <div key={label} className="px-2.5 py-1.5 min-w-0">
                                        <Label>{label}</Label>
                                        <p className={`text-[10px] font-semibold leading-tight break-words ${cls}`}>{value}</p>
                                    </div>
                                ))}
                                <div className={`px-2.5 py-1.5 ${isPaid ? 'bg-emerald-50' : 'bg-amber-50'}`}>
                                    <Label>Paiement</Label>
                                    <p className={`text-[10px] font-bold leading-tight uppercase ${isPaid ? 'text-emerald-700' : 'text-amber-700'}`}>
                                        {isPaid ? 'Payé' : 'À l\'arrivée'}
                                    </p>
                                    {isPaid && expedition.mode_paiement && (
                                        <p className="text-[8.5px] text-emerald-700 leading-tight mt-0.5">{expedition.mode_paiement}</p>
                                    )}
                                </div>
                            </div>

                            {/* Expéditeur / destinataire */}
                            <div className="flex gap-3 mb-3">
                                <ContactBlock title="Expéditeur · facturé à" contact={expediteur} accent="bg-slate-900" />
                                <ContactBlock title="Destinataire" contact={destinataire} accent="bg-blue-600" />
                            </div>

                            {/* Détail des colis */}
                            <table className="w-full border-collapse text-[10px] mb-3">
                                <thead>
                                    <tr className="bg-slate-900 text-white text-left">
                                        <th className={`${th} w-[7%]`}>N°</th>
                                        <th className={`${th} w-[24%]`}>Colis</th>
                                        <th className={th}>Contenu</th>
                                        <th className={`${th} w-[7%] text-center`}>Qté</th>
                                        <th className={`${th} w-[9%] text-right`}>Poids kg</th>
                                        <th className={`${th} w-[12%] text-center`}>Dim. cm</th>
                                        <th className={`${th} w-[13%] text-right`}>Montant {devise}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {lignes.map((l, i) => (
                                        <tr key={l.code} className={`no-break border-b border-slate-200 ${i % 2 ? 'bg-slate-50' : ''}`}>
                                            <td className={`${td} text-slate-400 font-semibold`}>{i + 1}</td>
                                            <td className={td}>
                                                <p className="font-mono font-bold text-[9.5px] leading-tight">{l.code}</p>
                                                {l.designation && <p className="text-slate-600 leading-tight">{l.designation}</p>}
                                                {l.categorie && <p className="text-[8.5px] text-blue-700 uppercase leading-tight">{l.categorie}</p>}
                                            </td>
                                            <td className={`${td} leading-snug`}>
                                                {l.articles.length > 0
                                                    ? l.articles.map((a, j) => (
                                                        <span key={j} className="inline-block mr-2">
                                                            <span className="font-bold tabular-nums">{a.quantite}</span>
                                                            <span className="text-slate-400"> × </span>
                                                            {a.nom}
                                                        </span>
                                                    ))
                                                    : <span className="text-slate-400">—</span>}
                                            </td>
                                            <td className={`${td} text-center font-semibold tabular-nums`}>
                                                {l.articles.reduce((t, a) => t + a.quantite, 0) || '—'}
                                            </td>
                                            <td className={`${td} text-right tabular-nums`}>{fmt(l.poids)}</td>
                                            <td className={`${td} text-center text-[9px] text-slate-500 tabular-nums`}>{l.dims}</td>
                                            <td className={`${td} text-right font-semibold tabular-nums`}>{fmt(l.montant)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr className="no-break border-t-2 border-slate-900 bg-slate-100 font-bold">
                                        <td className={td} colSpan={3}>{lignes.length} colis</td>
                                        <td className={`${td} text-center tabular-nums`}>{totalArticles || '—'}</td>
                                        <td className={`${td} text-right tabular-nums`}>{fmt(totalPoids)}</td>
                                        <td className={td} />
                                        <td className={`${td} text-right tabular-nums`}>{fmt(totalColisMontant)}</td>
                                    </tr>
                                </tfoot>
                            </table>

                            {/* Récapitulatif */}
                            <div className="no-break flex justify-end">
                                <div className="w-[48%] border border-slate-200 rounded-md overflow-hidden">
                                    <div className="px-3 py-2 space-y-1">
                                        {frais.map(([label, montant]) => (
                                            <div key={label} className="flex justify-between text-[10px] leading-tight">
                                                <span className="text-slate-600">{label}</span>
                                                <span className="font-semibold tabular-nums">{fmt(montant)} {devise}</span>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="bg-slate-900 text-white px-3 py-2 flex items-center justify-between">
                                        <span className="text-[9px] font-semibold uppercase tracking-[0.12em]">Total à payer</span>
                                        <div className="text-right">
                                            <p className="text-[15px] font-bold tabular-nums leading-none">{fmt(totalAPayer)} {devise}</p>
                                            {isFrance && totalEnEuros !== null && (
                                                <p className="text-[9.5px] text-slate-300 tabular-nums mt-1">
                                                    ≈ {totalEnEuros.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EUR
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    );
});

export default ReceiptA4;
