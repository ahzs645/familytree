/**
 * Render a report AST to a standalone HTML document.
 */
import { getCurrentLocalization } from '../../i18n.js';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bdi(s, dir = 'auto') {
  return `<bdi dir="${dir}">${esc(s)}</bdi>`;
}

function renderBlock(b) {
  const bookClass = b.bookSectionKind === 'cover' || b.bookSectionKind === 'title'
    ? ' class="book-title-page"'
    : '';
  switch (b.kind) {
    case 'title': {
      const tag = b.level === 3 ? 'h3' : b.level === 2 ? 'h2' : 'h1';
      return `<${tag}${bookClass}>${bdi(b.text, b.dir)}</${tag}>`;
    }
    case 'paragraph':
      return `<p>${bdi(b.text, b.dir)}</p>`;
    case 'list':
      return `<ul>${b.items.map((i) => `<li>${bdi(i)}</li>`).join('')}</ul>`;
    case 'table': {
      const head = `<thead><tr>${b.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>`;
      const body = `<tbody>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${bdi(c)}</td>`).join('')}</tr>`).join('')}</tbody>`;
      return `<table>${head}${body}</table>`;
    }
    case 'pageBreak':
      return `<div style="page-break-after:always"></div>`;
    case 'spacer':
      return `<div style="height:${Math.max(0, b.size || 12)}px"></div>`;
    case 'image':
      return b.src
        ? `<figure style="margin:12px 0;text-align:center"><img src="${esc(b.src)}" alt="${esc(b.caption || '')}" style="max-width:100%;border-radius:6px"/>${b.caption ? `<figcaption style="font-size:12px;color:#667085;margin-top:4px">${bdi(b.caption)}</figcaption>` : ''}</figure>`
        : '';
    default:
      return '';
  }
}

export function renderHTML(report, { theme, localization: requestedLocalization } = {}) {
  const localization = requestedLocalization || report.localization || getCurrentLocalization();
  const pageStyle = report.pageStyle || {};
  const pageBackground = pageStyle.background === 'sepia' ? '#fbf6e8' : pageStyle.background === 'soft' ? '#f7f8fb' : '#fff';
  const css = theme?.css || (theme?.id === 'sepia'
    ? `body{background:${pageBackground};color:#3a2a14}`
    : `body{background:${pageBackground};color:#1a1d27}`);
  const pageSize = pageStyle.pageSize === 'a4' ? 'A4' : pageStyle.pageSize === 'legal' ? 'legal' : 'letter';
  const orientation = pageStyle.orientation === 'landscape' ? 'landscape' : 'portrait';
  const margin = Number.isFinite(pageStyle.margin) ? Math.max(24, Math.min(96, pageStyle.margin)) : 48;
  const authorMeta = reportAuthorMeta(report.author);
  const authorFooter = reportAuthorFooter(report.author);
  const watermark = String(pageStyle.watermarkText || '').trim();
  const watermarkOpacity = Number.isFinite(Number(pageStyle.watermarkOpacity)) ? Number(pageStyle.watermarkOpacity) : 0.12;
  const grid = pageStyle.tableGridLines || 'horizontal';
  const tableBorder = grid === 'all' ? 'border:1px solid currentColor' : grid === 'none' ? 'border:0' : 'border-bottom:1px solid currentColor';
  return `<!doctype html>
<html lang="${esc(localization.locale)}" dir="${esc(localization.direction)}"><head><meta charset="utf-8"><title>${esc(report.title)}</title>${authorMeta}
<style>
  ${css}
  @page{size:${pageSize} ${orientation};margin:${margin}px}
  body{font-family:-apple-system,system-ui,"Noto Naskh Arabic",Tahoma,sans-serif;padding:${margin}px;max-width:${orientation === 'landscape' ? 1080 : 820}px;margin:0 auto;line-height:1.6;text-align:start;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  h1{font-size:28px;margin:0 0 10px}
  h2{font-size:20px;margin:24px 0 10px;border-bottom:1px solid currentColor;padding-bottom:4px;opacity:.85}
  h3{font-size:16px;margin:20px 0 8px}
  p{margin:8px 0}
  ul{margin:8px 0;padding-inline-start:24px}
  table{width:100%;border-collapse:collapse;margin:12px 0;font-size:13px}
  th,td{text-align:start;padding:6px 8px;${tableBorder};opacity:.95}
  th{font-weight:600;opacity:.7;font-size:11px;text-transform:uppercase;letter-spacing:.3px}
  thead{display:${pageStyle.repeatTableHeader === false ? 'table-row-group' : 'table-header-group'}}
  ${pageStyle.stripeTableRows ? 'tbody tr:nth-child(even){background:rgba(100,100,100,.08)}' : ''}
  bdi{unicode-bidi:isolate}
  .report-watermark{position:fixed;inset:35% -10% auto -10%;z-index:20;pointer-events:none;text-align:center;font-size:72px;font-weight:700;letter-spacing:.08em;opacity:${watermarkOpacity};transform:rotate(-32deg);transform-origin:center;color:currentColor}
  .report-author-footer{margin-top:32px;padding-top:12px;border-top:1px solid currentColor;font-size:11px;opacity:.7;text-align:center}
  @media print{body{padding:0;background:#fff;color:#000}}
</style></head><body>
${watermark ? `<div class="report-watermark" aria-hidden="true">${bdi(watermark)}</div>` : ''}
${report.blocks.map(renderBlock).join('\n')}
${authorFooter}
</body></html>`;
}

function reportAuthorMeta(author) {
  if (!author) return '';
  const parts = [];
  if (author.authorName) parts.push(`<meta name="author" content="${esc(author.authorName)}">`);
  if (author.copyright) parts.push(`<meta name="copyright" content="${esc(author.copyright)}">`);
  return parts.join('');
}

function reportAuthorFooter(author) {
  if (!author) return '';
  const parts = [];
  if (author.authorName) parts.push(bdi(author.authorName));
  if (author.organization) parts.push(bdi(author.organization));
  if (author.email) parts.push(bdi(author.email));
  if (author.copyright) parts.push(bdi(author.copyright));
  if (!parts.length) return '';
  return `<footer class="report-author-footer">${parts.join(' · ')}</footer>`;
}
