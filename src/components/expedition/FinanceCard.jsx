import React from 'react';
import { Wallet, CheckCircle2, Clock, AlertTriangle, Receipt, HandCoins } from 'lucide-react';
import ConvertedAmount from '../common/ConvertedAmount';

const num = (n) => parseFloat(n || 0) || 0;

/**
 * Carte "Paiement" pleine largeur : à gauche le détail du montant
 * (tarif, prestation, emballage, frais), à droite l'état de chaque
 * règlement suivi (transport, frais annexes) avec son bouton d'action.
 */
const FinanceCard = ({ expedition, montantTransport, onRecordTransaction, onOpenFraisDecision }) => {
    const montantExpedition = num(expedition.montant_expedition);
    const montantPrestation = num(expedition.montant_prestation);
    // Anciennes expéditions sans montant_base : on le déduit du transport.
    const montantBase = expedition.montant_base != null
        ? num(expedition.montant_base)
        : Math.max(montantExpedition - montantPrestation, 0);
    const fraisEmballage = num(expedition.frais_emballage);
    const fraisAnnexes = num(expedition.frais_annexes);
    const fraisEnlevement = num(expedition.frais_enlevement_domicile);
    const fraisLivraison = num(expedition.frais_livraison_domicile);
    // Même composition que total_client_due côté backend (Expedition::accounting_details).
    const totalAmount = montantBase + montantPrestation + fraisEmballage + fraisEnlevement + fraisLivraison + fraisAnnexes;
    // Seuls le transport et les frais annexes ont un statut de paiement.
    // Transport encaissé = colis + emballage (calculé par la page).
    const transport = montantTransport ?? montantExpedition + num(expedition.frais_emballage);
    const totalSuivi = transport + fraisAnnexes;

    const expeditionPaid = expedition.statut_paiement_expedition === 'paye';
    const annexesPaid = expedition.statut_paiement_frais === 'paye';
    const isCredit = expedition.is_paiement_credit;
    // Rien ne se décide tant que la demande n'a pas été acceptée.
    const expeditionAcceptee = expedition.statut_expedition !== 'en_attente';
    // Le transport ne s'encaisse qu'une fois les colis réceptionnés à l'agence.
    const colisRecus = !['en_attente', 'accepted', 'en_cours_enlevement', 'en_cours_depot'].includes(expedition.statut_expedition);
    // Décision prise (payé maintenant OU à percevoir à l'arrivée) : plus rien à faire ici.
    const decisionAgencePrise = expedition.frais_decision_agence_prise;

    const amountPaid = (expeditionPaid ? transport : 0) + (annexesPaid ? fraisAnnexes : 0);
    const percentPaid = totalSuivi > 0 ? Math.round((amountPaid / totalSuivi) * 100) : 0;
    const devise = expedition.devise_origine;

    const Amount = ({ value }) => <ConvertedAmount amount={value} sourceCurrency={devise} />;

    const tones = {
        paid: { box: 'border-emerald-200 bg-emerald-50', pill: 'bg-emerald-600 text-white', icon: CheckCircle2, text: 'Payé' },
        pending: { box: 'border-amber-200 bg-amber-50', pill: 'bg-amber-500 text-white', icon: Clock, text: 'À encaisser' },
        decision: { box: 'border-red-200 bg-red-50', pill: 'bg-red-600 text-white', icon: AlertTriangle, text: 'Décision requise' },
        arrival: { box: 'border-slate-200 bg-slate-50', pill: 'bg-slate-600 text-white', icon: Clock, text: "À l'arrivée" },
        credit: { box: 'border-rose-200 bg-rose-50', pill: 'bg-rose-600 text-white', icon: Clock, text: 'À crédit' },
    };

    // Règlement suivi : libellé, montant, statut et action éventuelle.
    const PaidLine = ({ label, amount, state, hint, action }) => {
        const t = tones[state];
        return (
            <div className={`rounded-xl border p-4 ${t.box}`}>
                <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-700">{label}</p>
                        <p className="text-xl font-semibold text-slate-900 tabular-nums mt-0.5"><Amount value={amount} /></p>
                    </div>
                    <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold whitespace-nowrap ${t.pill}`}>
                        <t.icon className="w-4 h-4" />
                        {t.text}
                    </span>
                </div>
                {hint && <p className="text-sm text-slate-600 mt-2">{hint}</p>}
                {action && (
                    <button
                        type="button"
                        onClick={action.onClick}
                        className={`mt-3 w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-base font-semibold text-white shadow-sm transition-colors ${action.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                    >
                        <HandCoins className="w-5 h-5" />
                        {action.label}
                    </button>
                )}
            </div>
        );
    };

    const transportState = expeditionPaid ? 'paid' : isCredit ? 'credit' : 'pending';
    const annexesState = annexesPaid ? 'paid' : !decisionAgencePrise ? 'decision' : 'arrival';

    // montant_base est déjà diminué de la remise promo (financée par le
    // backoffice) : on affiche le tarif d'origine puis la remise.
    const remisePromo = num(expedition.montant_remise_promotion);
    const lines = [
        ['Tarif calculé', montantBase + remisePromo, true],
        ['Remise promotion', -remisePromo, remisePromo > 0],
        ['Prestation', montantPrestation, true],
        ['Emballage', fraisEmballage, true],
        ['Enlèvement à domicile', fraisEnlevement, fraisEnlevement > 0],
        ['Livraison à domicile', fraisLivraison, fraisLivraison > 0],
        ['Frais annexes', fraisAnnexes, fraisAnnexes > 0],
    ].filter(([, , show]) => show);

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-emerald-50 border-b border-emerald-100">
                <h2 className="flex items-center gap-3 text-base sm:text-lg font-semibold text-slate-900">
                    <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Wallet className="w-5 h-5" />
                    </span>
                    Paiement
                </h2>
                <div className="flex items-center gap-3 min-w-[160px]">
                    <div className="flex-1 h-2.5 bg-white border border-emerald-200 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-500 rounded-full transition-all duration-500" style={{ width: `${percentPaid}%` }} />
                    </div>
                    <span className="text-sm font-semibold text-emerald-800 whitespace-nowrap">{percentPaid}% réglé</span>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2">
                {/* Détail du montant */}
                <div className="p-5 sm:p-6 lg:border-r border-slate-200">
                    <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500 mb-3">
                        <Receipt className="w-4 h-4" /> Détail du montant
                    </p>
                    <dl className="divide-y divide-slate-100">
                        {lines.map(([label, value]) => (
                            <div key={label} className="flex items-center justify-between gap-3 py-2.5 text-base">
                                <dt className="text-slate-600">{label}</dt>
                                <dd className="font-semibold text-slate-900 tabular-nums text-right"><Amount value={value} /></dd>
                            </div>
                        ))}
                    </dl>
                    <div className="mt-3 rounded-xl bg-slate-900 px-4 py-4 flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold uppercase tracking-wider text-slate-300">Total à payer</span>
                        <span className="text-xl sm:text-2xl font-semibold text-white tabular-nums text-right"><Amount value={totalAmount} /></span>
                    </div>
                </div>

                {/* Règlements */}
                <div className="p-5 sm:p-6 space-y-3 border-t lg:border-t-0 border-slate-200">
                    <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-slate-500">
                        <HandCoins className="w-4 h-4" /> Règlements
                    </p>
                    <PaidLine
                        label="Transport (colis + emballage)"
                        amount={transport}
                        state={transportState}
                        hint={!expeditionPaid && !isCredit && !colisRecus ? "Encaissement possible après réception des colis à l'agence." : null}
                        action={!expeditionPaid && !isCredit && colisRecus
                            ? { label: 'Encaisser le transport', onClick: () => onRecordTransaction('montant_expedition') }
                            : null}
                    />
                    {fraisAnnexes > 0 && (
                        <PaidLine
                            label="Frais annexes"
                            amount={fraisAnnexes}
                            state={annexesState}
                            hint={annexesState === 'arrival' ? "Réglés par le destinataire auprès de l'agence d'arrivée." : null}
                            action={!annexesPaid && !decisionAgencePrise && expeditionAcceptee
                                ? { label: 'Décider des frais annexes', onClick: onOpenFraisDecision, danger: true }
                                : null}
                        />
                    )}
                </div>
            </div>
        </section>
    );
};

export default FinanceCard;
