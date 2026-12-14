import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { format } from 'date-fns';

// Socle commun de tous les exports PDF de l'app agence (même design que le
// backoffice : backoffice-app/src/utils/pdfHelper.js). Chaque export
// assemble ces briques via un contexte `ctx` ({ doc, y, ... }) dont `y`
// avance au fil des blocs dessinés.

export const PDF_COLORS = {
  ink: [15, 23, 42],
  muted: [100, 116, 139],
  line: [226, 232, 240],
  soft: [248, 250, 252],
  white: [255, 255, 255],
  backoffice: [5, 150, 105],
  agence: [37, 99, 235],
  livreurs: [79, 70, 229],
  autres: [203, 213, 225],
  entree: [5, 150, 105],
  sortie: [220, 38, 38],
  attente: [217, 119, 6],
};

const C = PDF_COLORS;
const M = 12;

export const formatPDFNumber = (value) => {
  // Arrondi à 2 décimales + espace simple : Intl.NumberFormat('fr-FR')
  // produit une espace fine insécable que helvetica affiche cassée ("/").
  const [entier, decimales] = (Math.round((Number(value) || 0) * 100) / 100).toFixed(2).split('.');
  const groupe = entier.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return decimales === '00' ? groupe : `${groupe},${decimales}`;
};

export const formatPDFPercent = (part, total) =>
  (total > 0 ? `${((part / total) * 100).toFixed(1).replace('.', ',')} %` : '0 %');

export const pdfFileSlug = (value) =>
  String(value).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');

const text = (doc, value, x, y, { size = 8, bold = false, color = C.ink, ...opts } = {}) => {
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(Array.isArray(value) ? value : String(value), x, y, opts);
};

const hline = (doc, x1, x2, y, color = C.line, width = 0.2) => {
  doc.setDrawColor(...color);
  doc.setLineWidth(width);
  doc.line(x1, y, x2, y);
};

const fitFontSize = (doc, value, maxWidth, start, min) => {
  let size = start;
  doc.setFontSize(size);
  while (size > min && doc.getTextWidth(value) > maxWidth) {
    size -= 0.5;
    doc.setFontSize(size);
  }
  return size;
};

const loadImage = (url) => new Promise((resolve) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      canvas.getContext('2d').drawImage(img, 0, 0);
      resolve({ data: canvas.toDataURL('image/png'), ratio: img.width / img.height });
    } catch {
      resolve(null);
    }
  };
  img.onerror = () => resolve(null);
  img.src = url;
});

const drawRunningHeader = (ctx) => {
  const { doc, W, title, subtitle } = ctx;
  text(doc, title, M, 10, { size: 8, bold: true });
  if (subtitle) text(doc, subtitle, W - M, 10, { size: 8, color: C.muted, align: 'right' });
  hline(doc, M, W - M, 13);
};

const ensureSpace = (ctx, height) => {
  if (ctx.y + height <= ctx.H - 16) return;
  ctx.doc.addPage();
  drawRunningHeader(ctx);
  ctx.y = 20;
};

/**
 * Ouvre un rapport et dessine son en-tête. `brand` : nom affiché au-dessus
 * du titre (nom de l'agence), `logo` : URL optionnelle du logo agence.
 * `meta` : [{ label, value }] en colonnes à droite, ou sous le titre si la
 * place manque.
 */
export const startReport = async ({ title, subtitle = '', brand = 'Tour Shop', logo = null, meta = [], orientation = 'portrait' }) => {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const ctx = { doc, title, subtitle, brand, W, H, CW: W - M * 2, y: 0 };

  doc.setFillColor(...C.ink);
  doc.rect(0, 0, W, 3, 'F');

  let x0 = M;
  const image = logo ? await loadImage(logo) : null;
  if (image) {
    const h = 18;
    const w = Math.min(h * image.ratio, 36);
    doc.addImage(image.data, 'PNG', M, 9, w, w / image.ratio);
    x0 = M + w + 5;
  }

  text(doc, brand.toUpperCase(), x0, 14, { size: 8, bold: true, color: C.muted, charSpace: 1.2 });
  text(doc, title, x0, 24, { size: 20, bold: true });
  if (subtitle) text(doc, subtitle, x0, 31, { size: 9, color: C.muted });

  const items = [...meta, { label: 'Édité le', value: format(new Date(), 'dd/MM/yyyy HH:mm') }];
  doc.setFont('helvetica', 'bold');
  const cols = items.map((m) => {
    doc.setFontSize(9);
    const vw = doc.getTextWidth(String(m.value));
    doc.setFontSize(6.5);
    return { ...m, w: Math.max(vw, doc.getTextWidth(m.label.toUpperCase())) + 8 };
  });
  const metaW = cols.reduce((s, c) => s + c.w, 0);
  doc.setFontSize(20);
  const titleW = doc.getTextWidth(title);

  const inline = x0 + titleW + 12 + metaW <= W - M;
  let x = inline ? W - M - metaW : M;
  const labelY = inline ? 17 : 39;
  cols.forEach((c) => {
    text(doc, c.label.toUpperCase(), x, labelY, { size: 6.5, color: C.muted, charSpace: 0.4 });
    text(doc, c.value, x, labelY + 6, { size: 9, bold: true });
    x += c.w;
  });

  const dividerY = inline ? 37 : 50;
  hline(doc, M, W - M, dividerY, C.line, 0.3);
  ctx.y = dividerY + 6;
  return ctx;
};

/** Cartes chiffrées : [{ label, value, devise?, color?, sub?, highlight? }]. */
export const drawKpis = (ctx, kpis) => {
  const { doc, CW } = ctx;
  const gap = 4;
  const h = 25;
  const w = (CW - gap * (kpis.length - 1)) / kpis.length;
  ensureSpace(ctx, h);
  const y = ctx.y;

  kpis.forEach((k, i) => {
    const x = M + i * (w + gap);
    const color = k.color || C.ink;
    const dark = !!k.highlight;

    doc.setFillColor(...(dark ? C.ink : C.soft));
    doc.setDrawColor(...(dark ? C.ink : C.line));
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, w, h, 1.5, 1.5, 'FD');
    if (!dark) {
      doc.setFillColor(...color);
      doc.rect(x, y + 3, 1.2, h - 6, 'F');
    }

    text(doc, k.label.toUpperCase(), x + 5, y + 7, { size: 6.5, color: dark ? C.autres : C.muted, charSpace: 0.4 });

    const value = String(k.value);
    const devise = k.devise ? ` ${k.devise}` : '';
    doc.setFont('helvetica', 'bold');
    const size = fitFontSize(doc, value + devise, w - 10, 15, 8);
    text(doc, value, x + 5, y + 15.5, { size, bold: true, color: dark ? C.white : color });
    if (devise) {
      doc.setFontSize(size);
      doc.setFont('helvetica', 'bold');
      const vw = doc.getTextWidth(value);
      text(doc, devise, x + 5 + vw, y + 15.5, { size: Math.max(size * 0.55, 6), color: dark ? C.autres : C.muted });
    }
    if (k.sub) text(doc, k.sub, x + 5, y + 21.5, { size: 7, color: dark ? C.autres : C.muted });
  });

  ctx.y = y + h + 8;
};

export const drawSectionTitle = (ctx, title, right = []) => {
  const { doc, W } = ctx;
  ensureSpace(ctx, 12);
  text(doc, title, M, ctx.y, { size: 9, bold: true });
  let x = W - M;
  [...right].reverse().forEach((r) => {
    text(doc, r.text, x, ctx.y, { size: 7.5, color: r.color || C.muted, align: 'right' });
    doc.setFontSize(7.5);
    x -= doc.getTextWidth(r.text) + 6;
  });
  ctx.y += 4;
};

/** Barre empilée + légende : segments [{ label, value, color }] sur `total`. */
export const drawBreakdown = (ctx, { total, segments, devise = '' }) => {
  const { doc, CW } = ctx;
  ensureSpace(ctx, 14);
  const barY = ctx.y;
  const reste = Math.max(total - segments.reduce((s, x) => s + x.value, 0), 0);
  const all = reste > total * 0.001 ? [...segments, { label: 'Autres', value: reste, color: C.autres }] : segments;

  doc.setFillColor(...C.line);
  doc.rect(M, barY, CW, 4, 'F');
  if (total > 0) {
    let x = M;
    all.forEach((s) => {
      const w = (s.value / total) * CW;
      if (w <= 0) return;
      doc.setFillColor(...s.color);
      doc.rect(x, barY, w, 4, 'F');
      x += w;
    });
  }

  let lx = M;
  const ly = barY + 9;
  all.forEach((s) => {
    doc.setFillColor(...s.color);
    doc.rect(lx, ly - 2.2, 2.5, 2.5, 'F');
    const label = `${s.label} `;
    text(doc, label, lx + 4, ly, { size: 7, bold: true });
    doc.setFont('helvetica', 'bold');
    const lw = doc.getTextWidth(label);
    const detail = `${formatPDFPercent(s.value, total)} · ${formatPDFNumber(s.value)}${devise ? ` ${devise}` : ''}`;
    text(doc, detail, lx + 4 + lw, ly, { size: 7, color: C.muted });
    lx += 4 + lw + doc.getTextWidth(detail) + 10;
  });

  ctx.y = ly + 8;
};

/** Petits chiffres alignés sur une ligne : [{ label, value }]. */
export const drawFigures = (ctx, figures) => {
  const { doc, CW } = ctx;
  ensureSpace(ctx, 14);
  const w = CW / figures.length;
  figures.forEach((f, i) => {
    const x = M + i * w;
    text(doc, f.label, x, ctx.y, { size: 7, color: C.muted });
    text(doc, f.value, x, ctx.y + 5.5, { size: 9.5, bold: true, color: f.color || C.ink });
  });
  ctx.y += 13;
};

export const drawNote = (ctx, value) => {
  const { doc, CW } = ctx;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const lines = doc.splitTextToSize(value, CW);
  ensureSpace(ctx, lines.length * 3.5 + 2);
  text(doc, lines, M, ctx.y, { size: 7.5, color: C.muted, lineHeightFactor: 1.4 });
  ctx.y += lines.length * 3.5 + 4;
};

/** Zone de signature à droite (bons de réception). */
export const drawSignature = (ctx, label) => {
  const { doc, W } = ctx;
  ensureSpace(ctx, 30);
  const y = ctx.y + 18;
  hline(doc, W - M - 70, W - M, y, C.muted, 0.3);
  text(doc, label, W - M - 35, y + 5, { size: 7.5, color: C.muted, align: 'center' });
  ctx.y = y + 10;
};

/** Tableau au style commun (options jspdf-autotable habituelles acceptées). */
export const drawTable = (ctx, options) => {
  const { doc } = ctx;
  autoTable(doc, {
    startY: ctx.y,
    showHead: 'everyPage',
    showFoot: 'lastPage',
    rowPageBreak: 'avoid',
    theme: 'plain',
    margin: { top: 18, left: M, right: M, bottom: 16 },
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2, textColor: C.ink, valign: 'middle', lineColor: C.line },
    headStyles: { fillColor: C.ink, textColor: 255, fontStyle: 'bold', fontSize: 7 },
    footStyles: { fillColor: C.soft, textColor: C.ink, fontStyle: 'bold', fontSize: 8, lineWidth: { top: 0.4 }, lineColor: C.ink },
    bodyStyles: { lineWidth: { bottom: 0.1 } },
    alternateRowStyles: { fillColor: C.soft },
    ...options,
    didDrawPage: (data) => {
      if (data.pageNumber > 1) drawRunningHeader(ctx);
      options.didDrawPage?.(data);
    },
  });
  ctx.y = doc.lastAutoTable.finalY + 8;
};

/** Pied de page numéroté sur chaque page, puis téléchargement. */
export const finishReport = (ctx, filename) => {
  const { doc, W, H, title, brand } = ctx;
  const total = doc.getNumberOfPages();
  const edition = format(new Date(), "dd/MM/yyyy 'à' HH:mm");
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    hline(doc, M, W - M, H - 10);
    text(doc, `${brand} · ${title} · Généré le ${edition}`, M, H - 5.5, { size: 7, color: C.muted });
    text(doc, `Page ${i} / ${total}`, W - M, H - 5.5, { size: 7, color: C.muted, align: 'right' });
  }
  const fileName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
  doc.save(fileName);
  return fileName;
};

export const emptyRow = (colSpan, message = 'Aucune donnée.') =>
  [[{ content: message, colSpan, styles: { halign: 'center', textColor: C.muted, fontStyle: 'italic' } }]];
