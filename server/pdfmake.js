/**
 * Générateur PDF minimaliste (sans dépendance) pour créer les documents
 * d'exemple livrés avec MASOANDRO PDF. Produit des PDF 1.4 valides avec
 * texte extractible (recherche dans le lecteur).
 */

function esc(s) {
  return String(s)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrap(line, width = 86) {
  const words = String(line).split(/\s+/);
  const out = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > width) {
      if (cur) out.push(cur);
      cur = w;
    } else {
      cur = (cur + ' ' + w).trim();
    }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * @param {Array<{title: string, lines: string[]}>} pages
 * @returns {Buffer}
 */
export function buildPdf(pages) {
  const n = pages.length;
  const objs = [];
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  const kids = [];
  for (let i = 0; i < n; i += 1) kids.push(`${4 + 2 * i} 0 R`);
  objs[2] = `<< /Type /Pages /Count ${n} /Kids [${kids.join(' ')}] >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';

  for (let i = 0; i < n; i += 1) {
    const pageNum = 4 + 2 * i;
    const contNum = 5 + 2 * i;
    objs[pageNum] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ` +
      `/Resources << /Font << /F1 3 0 R >> >> /Contents ${contNum} 0 R >>`;
    const p = pages[i];
    const parts = [];
    parts.push(`BT /F1 16 Tf 56 790 Td (${esc(p.title)}) Tj ET`);
    let y = 754;
    for (const raw of p.lines) {
      for (const line of raw === '' ? [''] : wrap(raw)) {
        parts.push(`BT /F1 11 Tf 56 ${y} Td (${esc(line)}) Tj ET`);
        y -= 17;
      }
    }
    const stream = parts.join('\n');
    objs[contNum] = `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  }

  const max = 3 + n * 2;
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets = [];
  for (let i = 1; i <= max; i += 1) {
    offsets[i] = Buffer.byteLength(out, 'latin1');
    out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
  }
  const xrefPos = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${max + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= max; i += 1) {
    out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  out += `trailer\n<< /Size ${max + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
