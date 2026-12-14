import React from 'react';

/** Article d'un colis avec un bouton de retrait. */
const ArticleChip = ({ article, onRemove, className = 'bg-indigo-100 text-indigo-700' }) => (
    <span className={`inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-full text-xs font-semibold ${className}`}>
        {article.designation}
        <button
            type="button"
            aria-label={`Retirer l'article ${article.designation}`}
            className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-black/10"
            onClick={onRemove}
        >
            <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
        </button>
    </span>
);

export default ArticleChip;
