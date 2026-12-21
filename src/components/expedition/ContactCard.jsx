import React from 'react';
import { Phone, MapPin, Mail, IdCard, Home, Pencil, Send, PackageOpen } from 'lucide-react';

// Bloc d'information masqué si la valeur est vide.
const Field = ({ icon: Icon, label, children, href, tone }) => {
    if (!children) return null;
    return (
        <div className="flex items-start gap-3 min-w-0">
            <span className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${tone}`}>
                <Icon className="w-4 h-4" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-sm text-slate-500">{label}</p>
                {href ? (
                    <a href={href} className="text-base font-semibold text-slate-900 hover:underline break-words">{children}</a>
                ) : (
                    <p className="text-base font-semibold text-slate-900 break-words">{children}</p>
                )}
            </div>
        </div>
    );
};

/**
 * Fiche expéditeur ou destinataire, en pleine largeur. La pièce
 * d'identité n'est demandée qu'à l'expéditeur.
 */
const ContactCard = ({ type, contact = {}, country, onEdit }) => {
    const isShipper = type === 'shipper';
    const theme = isShipper
        ? { head: 'bg-sky-50 border-sky-100', badge: 'bg-sky-600', icon: 'bg-sky-100 text-sky-700', Icon: Send }
        : { head: 'bg-teal-50 border-teal-100', badge: 'bg-teal-600', icon: 'bg-teal-100 text-teal-700', Icon: PackageOpen };
    const adresse = [contact.adresse, contact.quartier, contact.code_postal].filter(Boolean).join(', ');
    const piece = isShipper && contact.numero_piece_identite
        ? `${contact.numero_piece_identite}${contact.date_expiration_piece_identite ? ` · expire le ${new Date(contact.date_expiration_piece_identite).toLocaleDateString('fr-FR')}` : ''}`
        : null;

    return (
        <section className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden h-full">
            <div className={`flex flex-wrap items-center gap-3 px-5 sm:px-6 py-4 border-b ${theme.head}`}>
                <span className={`w-10 h-10 rounded-xl text-white flex items-center justify-center shrink-0 ${theme.badge}`}>
                    <theme.Icon className="w-5 h-5" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">{isShipper ? 'Expéditeur' : 'Destinataire'}</p>
                    <p className="text-lg sm:text-xl font-semibold text-slate-900 break-words leading-tight">{contact.nom_prenom || 'Non renseigné'}</p>
                </div>
                {onEdit && (
                    <button
                        type="button"
                        onClick={onEdit}
                        className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 shadow-sm transition-colors w-full sm:w-auto justify-center"
                    >
                        <Pencil className="w-4 h-4" /> Modifier
                    </button>
                )}
            </div>
            <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2 gap-x-6 gap-y-4">
                <Field icon={Phone} label="Téléphone" tone={theme.icon} href={contact.telephone ? `tel:${contact.telephone}` : null}>{contact.telephone}</Field>
                <Field icon={Mail} label="Email" tone={theme.icon} href={contact.email ? `mailto:${contact.email}` : null}>{contact.email}</Field>
                <Field icon={MapPin} label="Ville / Pays" tone={theme.icon}>{[contact.ville, country].filter(Boolean).join(', ')}</Field>
                <Field icon={Home} label="Adresse" tone={theme.icon}>{adresse}</Field>
                <Field icon={IdCard} label="Pièce d'identité" tone={theme.icon}>{piece}</Field>
            </div>
        </section>
    );
};

export default ContactCard;
