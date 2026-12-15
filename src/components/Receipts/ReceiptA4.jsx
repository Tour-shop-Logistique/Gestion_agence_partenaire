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
// :where() garde la spécificité d'un simple "p" : neutralise la règle globale
// "p { text-body text-gray-700 }" (index.css) sans écraser les classes Tailwind.
// Conçu pour l'impression noir et blanc : texte noir, aucun aplat foncé.
const PRINT_CSS = `
:where(.receipt-a4) p { font-size: inherit; color: inherit; line-height: inherit; margin: 0; }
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

// Palette imprimable en noir et blanc : texte quasi noir, secondaire gris
// moyen (jamais plus clair que zinc-500), fonds très clairs uniquement.
const Label = ({ children, className = '' }) => (
    <p className={`text-[7.5px] font-semibold uppercase tracking-[0.16em] text-zinc-500 leading-none ${className}`}>{children}</p>
);

const ContactBlock = ({ title, contact }) => (
    <div className="no-break flex-1 min-w-0">
        <Label className="mb-2">{title}</Label>
        <p className="text-[11.5px] font-bold text-zinc-900 leading-tight">{contact.nom || '—'}</p>
        <div className="text-[9.5px] text-zinc-700 leading-[1.6] mt-1">
            {contact.telephone && <p>{contact.telephone}</p>}
            {contact.email && <p className="break-all">{contact.email}</p>}
            {(contact.adresse || contact.quartier) && (
                <p>{[contact.adresse, contact.quartier].filter(Boolean).join(', ')}</p>
            )}
            {(contact.ville || contact.codePostal || contact.pays) && (
                <p className="font-semibold text-zinc-900">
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
        dims: (Number(c.longueur) || Number(c.largeur) || Number(c.hauteur)) ? `${fmt(c.longueur)}×${fmt(c.largeur)}×${fmt(c.hauteur)}` : '—',
        montant: parseFloat(c.montant_colis_total) || 0,
    }));
    const totalPoids = lignes.reduce((s, l) => s + l.poids, 0);
    const totalColisMontant = lignes.reduce((s, l) => s + l.montant, 0);

    const th = 'px-3 py-2 text-[7.5px] font-semibold uppercase tracking-[0.14em] text-zinc-600';
    const td = 'px-3 py-2.5 align-top text-zinc-900';

    return (
        <div
            ref={ref}
            className="receipt-a4 bg-white text-zinc-900 font-sans text-[10px] leading-normal"
            style={{ width: '210mm', minHeight: '297mm', padding: '14mm 15mm' }}
        >
            <style>{PRINT_CSS}</style>
            <table className="w-full border-collapse">
                {/* En-tête répété sur chaque page */}
                <thead>
                    <tr>
                        <td className="p-0 pb-7">
                            <div className="flex items-center justify-between gap-8">
                                <div className="flex items-center gap-3.5 min-w-0">
                                    <img src={logoSrc} alt="" className="h-12 w-12 object-contain shrink-0" />
                                    <div className="min-w-0">
                                        <p className="text-[13px] font-bold text-zinc-900 leading-tight">{agencyName}</p>
                                        <div className="text-[8.5px] text-zinc-600 leading-[1.6] mt-0.5">
                                            {agencyAddress && <p>{agencyAddress}</p>}
                                            {(agencyPhone || agencyEmail) && <p>{[agencyPhone, agencyEmail].filter(Boolean).join('   ·   ')}</p>}
                                        </div>
                                    </div>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="text-[24px] font-light tracking-[0.06em] text-zinc-900 leading-none">Facture</p>
                                    <p className="text-[10px] font-semibold font-mono text-zinc-900 mt-2">N° {invoiceNumber}</p>
                                    <p className="text-[8.5px] text-zinc-600 mt-0.5">{format(date, 'dd MMMM yyyy · HH:mm', { locale: fr })}</p>
                                </div>
                            </div>
                        </td>
                    </tr>
                </thead>

                {/* Pied répété sur chaque page */}
                <tfoot>
                    <tr>
                        <td className="p-0 pt-6">
                            <div className="border border-zinc-400 rounded-lg px-4 py-3 text-center">
                                <p className="text-[8.5px] font-bold text-zinc-900 uppercase tracking-[0.04em] leading-[1.6]">
                                    Je certifie et j'assume toutes les conséquences en cas d'avarie et de fausse déclaration sur la nature des colis
                                </p>
                                <p className="text-[8px] font-semibold text-zinc-700 uppercase tracking-[0.04em] leading-[1.6] mt-1">
                                    NB : en cas de saisie douanière pour des contrôles de non-conformité, aucun remboursement n'est envisagé
                                </p>
                            </div>
                            <div className="flex items-center justify-between mt-3 text-[7.5px] text-zinc-500">
                                <span>{agencyName}{agencyPhone ? `   ·   ${agencyPhone}` : ''}</span>
                                <span className="flex items-center gap-1.5">
                                    Facture N° {invoiceNumber}
                                    <img src={AppLogo} alt="Tour Shop" className="h-3.5 w-auto object-contain" />
                                </span>
                            </div>
                        </td>
                    </tr>
                </tfoot>

                <tbody>
                    <tr>
                        <td className="p-0">
                            {/* Informations clés */}
                            <div className="no-break grid grid-cols-5 gap-4 bg-zinc-100 rounded-lg px-5 py-3.5 mb-7">
                                {[
                                    ['Référence', invoiceNumber, 'font-mono'],
                                    ['Code de suivi', expedition.code_suivi_expedition || '—', 'font-mono'],
                                    ['Service', typeLabel, ''],
                                    ['Trajet', trajet, ''],
                                ].map(([label, value, cls]) => (
                                    <div key={label} className="min-w-0">
                                        <Label className="mb-1.5">{label}</Label>
                                        <p className={`text-[10px] font-semibold text-zinc-900 leading-snug break-words ${cls}`}>{value}</p>
                                    </div>
                                ))}
                                <div className="min-w-0">
                                    <Label className="mb-1.5">Paiement</Label>
                                    <span className="inline-block border border-zinc-900 rounded-full px-2 py-0.5 text-[8.5px] font-bold uppercase tracking-wide text-zinc-900">
                                        {isPaid ? 'Payé' : 'À l\'arrivée'}
                                    </span>
                                    {isPaid && expedition.mode_paiement && (
                                        <p className="text-[8px] text-zinc-600 mt-1 capitalize">{expedition.mode_paiement}</p>
                                    )}
                                </div>
                            </div>

                            {/* Expéditeur / destinataire */}
                            <div className="flex items-stretch gap-8 mb-8 px-1">
                                <ContactBlock title="Expéditeur" contact={expediteur} />
                                <div className="w-px bg-zinc-300 shrink-0" />
                                <ContactBlock title="Destinataire" contact={destinataire} />
                            </div>

                            {/* Détail des colis */}
                            <Label className="mb-2.5 px-1">Détail des colis</Label>
                            <table className="w-full border-collapse text-[9.5px] mb-6">
                                <thead>
                                    <tr className="text-left bg-zinc-100">
                                        <th className={`${th} w-[34%] rounded-l-md`}>Colis</th>
                                        <th className={th}>Contenu</th>
                                        <th className={`${th} w-[10%] text-right`}>Poids</th>
                                        <th className={`${th} w-[14%] text-center`}>Dimensions</th>
                                        <th className={`${th} w-[16%] text-right rounded-r-md`}>Montant</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {lignes.map((l) => (
                                        <tr key={l.code} className="no-break border-b border-zinc-200">
                                            <td className={td}>
                                                <p className="font-semibold leading-snug">{l.designation || '—'}</p>
                                                <p className="font-mono text-[8.5px] text-zinc-600 mt-0.5">
                                                    {l.code}{l.categorie ? `  ·  ${l.categorie}` : ''}
                                                </p>
                                            </td>
                                            <td className={`${td} text-zinc-700 leading-[1.6]`}>
                                                {l.articles.length > 0
                                                    ? l.articles.map((a) => (a.quantite > 1 ? `${a.nom} (×${a.quantite})` : a.nom)).join(', ')
                                                    : '—'}
                                            </td>
                                            <td className={`${td} text-right tabular-nums whitespace-nowrap`}>{fmt(l.poids)} kg</td>
                                            <td className={`${td} text-center tabular-nums text-zinc-700 whitespace-nowrap`}>{l.dims === '—' ? '—' : `${l.dims} cm`}</td>
                                            <td className={`${td} text-right font-semibold tabular-nums whitespace-nowrap`}>{fmt(l.montant)} {devise}</td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot>
                                    <tr className="no-break">
                                        <td className={`${td} text-zinc-600`} colSpan={2}>{lignes.length} colis</td>
                                        <td className={`${td} text-right font-semibold tabular-nums whitespace-nowrap`}>{fmt(totalPoids)} kg</td>
                                        <td className={td} />
                                        <td className={`${td} text-right font-semibold tabular-nums whitespace-nowrap`}>{fmt(totalColisMontant)} {devise}</td>
                                    </tr>
                                </tfoot>
                            </table>

                            {/* Récapitulatif */}
                            <div className="no-break flex justify-end">
                                <div className="w-[46%]">
                                    <div className="space-y-1.5 px-4 pb-3">
                                        {frais.map(([label, montant]) => (
                                            <div key={label} className="flex justify-between text-[9.5px] text-zinc-700">
                                                <span>{label}</span>
                                                <span className="font-medium text-zinc-900 tabular-nums">{fmt(montant)} {devise}</span>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="bg-zinc-100 rounded-lg px-4 py-3.5 flex items-center justify-between">
                                        <span className="text-[8.5px] font-semibold uppercase tracking-[0.16em] text-zinc-700">Total à payer</span>
                                        <div className="text-right">
                                            <p className="text-[17px] font-bold text-zinc-900 tabular-nums leading-none">{fmt(totalAPayer)} {devise}</p>
                                            {isFrance && totalEnEuros !== null && (
                                                <p className="text-[8.5px] text-zinc-700 tabular-nums mt-1.5">
                                                    soit environ {totalEnEuros.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EUR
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
