/**
 * Normalise une chaîne pour une recherche insensible à la casse et aux accents.
 */
export function normalizeSearch(value) {
  return (value || '')
    .toString()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

const stripPhone = (v) => (v || '').toString().replace(/[\s.\-+()]/g, '');

/**
 * Vrai si la recherche correspond à l'expédition : référence, code de suivi,
 * nom ou téléphone de l'expéditeur / du destinataire (objet imbriqué ou
 * champs à plat). Insensible à la casse et aux accents ; les espaces sont
 * ignorés pour les téléphones.
 */
export function expeditionMatchesSearch(exp, search) {
  const term = normalizeSearch(search);
  if (!term || !exp) return !term;
  const party = (key, field) => exp[key]?.[field] || exp[`${key}_${field}`];
  const texts = [
    exp.reference,
    exp.code_suivi_expedition,
    party('expediteur', 'nom_prenom'),
    party('destinataire', 'nom_prenom'),
    ...(Array.isArray(exp.colis) ? exp.colis.map((c) => c.code_colis) : []),
  ];
  const digits = stripPhone(term);
  return (
    texts.some((t) => normalizeSearch(t).includes(term)) ||
    (digits.length > 0 && [party('expediteur', 'telephone'), party('destinataire', 'telephone')]
      .some((p) => stripPhone(p).includes(digits)))
  );
}
