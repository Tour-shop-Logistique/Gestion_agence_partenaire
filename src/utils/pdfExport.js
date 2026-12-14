import { format } from 'date-fns';
import {
  PDF_COLORS as C, formatPDFNumber, startReport, drawKpis, drawTable,
  drawNote, drawSignature, finishReport, emptyRow,
} from './pdfReport';

const poidsOf = (c) => parseFloat(c.poids || 0) || 0;
const kg = (value) => `${formatPDFNumber(value)} kg`;

/**
 * Export générique d'un tableau de configuration (agents, rôles, tarifs
 * affichés) : filet de sécurité pour reconstituer la donnée à la main en
 * cas d'incident, pas un rapport. `columns` : [{ header, key }], `rows` :
 * objets déjà aplatis.
 */
export const exportTableToPDF = async (columns, rows, options = {}) => {
  const { title = 'Export', subtitle = '', filename = 'export' } = options;
  const ctx = await startReport({
    title,
    subtitle,
    meta: [{ label: 'Lignes', value: String(rows.length) }],
    orientation: columns.length > 6 ? 'landscape' : 'portrait',
  });
  drawTable(ctx, {
    head: [columns.map((c) => c.header)],
    body: rows.length ? rows.map((row) => columns.map((c) => String(row[c.key] ?? ''))) : emptyRow(columns.length),
  });
  const fileName = finishReport(ctx, `${filename}-${format(new Date(), 'yyyy-MM-dd')}`);
  return { success: true, fileName, count: rows.length };
};

/** Fiche profil de l'agence (un seul enregistrement : format fiche). */
export const exportAgencyProfilePDF = async (agency) => {
  const ctx = await startReport({
    title: 'Fiche agence',
    subtitle: agency.name || '',
    brand: agency.name || 'Tour Shop',
    logo: agency.logo || null,
    meta: [
      ...(agency.code_agence ? [{ label: 'Code', value: agency.code_agence }] : []),
      ...(agency.pays ? [{ label: 'Pays', value: agency.pays }] : []),
    ],
  });

  const section = (label) => [{ content: label, colSpan: 2, styles: { fontStyle: 'bold', fillColor: C.line, fontSize: 7 } }];
  const champ = (label, value) => [label, value === null || value === undefined || value === '' ? '—' : String(value)];

  drawTable(ctx, {
    head: [['Champ', 'Valeur']],
    body: [
      section('IDENTITÉ'),
      champ('Code agence', agency.code_agence),
      champ('Nom', agency.name),
      champ('Description', agency.description),
      section('CONTACT'),
      champ('Téléphone', agency.telephone),
      champ('WhatsApp', agency.whatsapp),
      champ('Email', agency.email),
      section('LOCALISATION'),
      champ('Adresse', agency.address),
      champ('Commune', agency.commune),
      champ('Ville', agency.ville),
      champ('Pays', agency.pays),
      champ('Coordonnées GPS', agency.latitude != null && agency.longitude != null ? `${agency.latitude}, ${agency.longitude}` : null),
    ],
    alternateRowStyles: {},
    columnStyles: { 0: { cellWidth: 45, textColor: C.muted }, 1: { fontStyle: 'bold' } },
  });

  const horaires = agency.horaires || [];
  drawTable(ctx, {
    head: [['Jour', 'Horaires d\'ouverture']],
    body: horaires.length
      ? horaires.map((h) => [h.jour || '—', h.ferme ? 'Fermé' : `${h.ouverture || '—'} - ${h.fermeture || '—'}`])
      : emptyRow(2, 'Aucun horaire renseigné.'),
    columnStyles: { 0: { cellWidth: 45, fontStyle: 'bold' } },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 1 && data.cell.raw === 'Fermé') data.cell.styles.textColor = C.sortie;
    },
  });

  const fileName = finishReport(ctx, `fiche-agence-${format(new Date(), 'yyyy-MM-dd')}`);
  return { success: true, fileName };
};

/** Liste des colis à réceptionner par l'agence. */
export const exportColisAReceptionnerPDF = async (colis, options = {}) => {
  const {
    agenceName = 'Agence Partenaire',
    title = 'Colis à réceptionner',
    includeReceivedColis = false,
  } = options;

  // Par défaut : arrivés au backoffice mais pas encore réceptionnés ici.
  const liste = includeReceivedColis
    ? colis
    : colis.filter((c) => c.is_received_by_backoffice === true && c.is_received === false);

  if (liste.length === 0) {
    throw new Error('Aucun colis à exporter');
  }

  const totalPoids = liste.reduce((s, c) => s + poidsOf(c), 0);
  const nbExpeditions = new Set(liste.map((c) => c.expedition?.reference).filter(Boolean)).size;

  const ctx = await startReport({
    title,
    subtitle: agenceName,
    brand: agenceName,
    meta: [{ label: 'Colis', value: String(liste.length) }],
  });

  drawKpis(ctx, [
    { label: 'Colis', value: String(liste.length), highlight: true },
    { label: 'Expéditions', value: String(nbExpeditions) },
    { label: 'Poids total', value: formatPDFNumber(totalPoids), devise: 'kg', color: C.agence },
  ]);

  drawTable(ctx, {
    head: [['#', 'Code colis', 'Désignation', 'Expédition', 'Provenance', { content: 'Poids', styles: { halign: 'right' } }, { content: 'Reçu', styles: { halign: 'center' } }]],
    body: liste.map((c, i) => [
      i + 1,
      c.code_colis || '—',
      c.designation || 'Sans désignation',
      c.expedition?.reference || '—',
      c.expedition?.pays_depart || '—',
      kg(poidsOf(c)),
      '',
    ]),
    foot: [[
      { content: `TOTAL · ${liste.length} colis`, colSpan: 5 },
      { content: kg(totalPoids), styles: { halign: 'right' } },
      '',
    ]],
    columnStyles: {
      0: { cellWidth: 9, halign: 'center', textColor: C.muted },
      1: { cellWidth: 34, fontStyle: 'bold' },
      3: { cellWidth: 30 },
      4: { cellWidth: 28 },
      5: { cellWidth: 20, halign: 'right' },
      6: { cellWidth: 12 },
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 6) return;
      const s = 3.5;
      data.doc.setDrawColor(...C.muted);
      data.doc.setLineWidth(0.25);
      data.doc.rect(data.cell.x + (data.cell.width - s) / 2, data.cell.y + (data.cell.height - s) / 2, s, s);
    },
  });

  drawNote(ctx, 'Vérifiez chaque colis à la réception, scannez son code pour le réceptionner et cochez la case correspondante. Contactez le support en cas d\'écart.');

  finishReport(ctx, `colis-a-receptionner-${format(new Date(), 'yyyy-MM-dd-HHmm')}`);
  return { success: true, count: liste.length, totalPoids };
};

/** Bon de réception des colis sélectionnés, avec zone de signature. */
export const exportBonReceptionPDF = async (selectedColis, options = {}) => {
  const { agenceName = 'Agence Partenaire', receiverName = '', receiverSignature = false } = options;

  if (selectedColis.length === 0) {
    throw new Error('Aucun colis sélectionné');
  }

  const totalPoids = selectedColis.reduce((s, c) => s + poidsOf(c), 0);
  const ctx = await startReport({
    title: 'Bon de réception',
    subtitle: agenceName,
    brand: agenceName,
    meta: [
      { label: 'Date', value: format(new Date(), 'dd/MM/yyyy HH:mm') },
      ...(receiverName ? [{ label: 'Réceptionné par', value: receiverName }] : []),
    ],
  });

  drawKpis(ctx, [
    { label: 'Colis reçus', value: String(selectedColis.length), highlight: true },
    { label: 'Poids total', value: formatPDFNumber(totalPoids), devise: 'kg', color: C.agence },
  ]);

  drawTable(ctx, {
    head: [['#', 'Code colis', 'Désignation', 'Expédition', { content: 'Poids', styles: { halign: 'right' } }, { content: 'Vérifié', styles: { halign: 'center' } }]],
    body: selectedColis.map((c, i) => [
      i + 1,
      c.code_colis || '—',
      c.designation || 'Sans désignation',
      c.expedition?.reference || '—',
      kg(poidsOf(c)),
      '',
    ]),
    foot: [[
      { content: `TOTAL · ${selectedColis.length} colis`, colSpan: 4 },
      { content: kg(totalPoids), styles: { halign: 'right' } },
      '',
    ]],
    columnStyles: {
      0: { cellWidth: 9, halign: 'center', textColor: C.muted },
      1: { cellWidth: 34, fontStyle: 'bold' },
      3: { cellWidth: 32 },
      4: { cellWidth: 22, halign: 'right' },
      5: { cellWidth: 16 },
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index !== 5) return;
      const s = 3.5;
      data.doc.setDrawColor(...C.muted);
      data.doc.setLineWidth(0.25);
      data.doc.rect(data.cell.x + (data.cell.width - s) / 2, data.cell.y + (data.cell.height - s) / 2, s, s);
    },
  });

  if (receiverSignature) drawSignature(ctx, receiverName ? `Signature : ${receiverName}` : 'Signature du réceptionnaire');

  finishReport(ctx, `bon-reception-${format(new Date(), 'yyyy-MM-dd-HHmm')}`);
  return { success: true, count: selectedColis.length };
};
