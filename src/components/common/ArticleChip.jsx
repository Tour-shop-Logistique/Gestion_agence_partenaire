import React from 'react';

/**
 * Article d'un colis avec sa quantité (−/+) et un bouton de retrait.
 * La quantité est stockée dans article.quantite (absente = 1, anciennes expéditions).
 */
const ArticleChip = ({ article, onQuantiteChange, onRemove, className = 'bg-indigo-100 text-indigo-700' }) => {
    const qte = Number(article.quantite) || 1;
    const btn = 'w-5 h-5 rounded-full flex items-center justify-center hover:bg-black/10 disabled:opacity-30 leading-none';

    return (
        <span className={`inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full text-xs font-semibold ${className}`}>
            {article.designation}
            <span className="inline-flex items-center gap-0.5 ml-1 bg-white/70 rounded-full px-0.5">
                <button type="button" aria-label={`Diminuer la quantité de ${article.designation}`} className={btn} disabled={qte <= 1} onClick={() => onQuantiteChange(qte - 1)}>−</button>
                <span className="min-w-[1.25rem] text-center tabular-nums">{qte}</span>
                <button type="button" aria-label={`Augmenter la quantité de ${article.designation}`} className={btn} onClick={() => onQuantiteChange(qte + 1)}>+</button>
            </span>
            <button type="button" aria-label={`Retirer l'article ${article.designation}`} className={btn} onClick={onRemove}>
                <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
            </button>
        </span>
    );
};

export default ArticleChip;
