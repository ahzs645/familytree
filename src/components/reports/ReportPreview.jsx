/**
 * Renders a report AST to the DOM for live preview.
 * Mirrors the HTML exporter but styled locally for the app shell.
 */
import React from 'react';
import { X } from 'lucide-react';
import { BdiText } from '../BdiText.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

export function ReportPreview({ report, zoom = 'fit', emptyLabel = '', pageBreakLabel = '', onDeleteBlock }) {
  const { t } = useTranslation();
  if (!report) return <div className="p-6 text-center text-sm text-muted-foreground">{emptyLabel || t('books.preview.configureForPreview')}</div>;
  const scale = zoom === 'fit' ? 1 : Math.max(0.5, Math.min(2, Number(zoom) || 1));
  const scaled = zoom !== 'fit';
  const breakLabel = pageBreakLabel || t('books.preview.pageBreak');
  // The report preview always renders as a paper page — white/sepia background
  // and dark body text — regardless of the app theme, so it matches what
  // HTML/PDF exports produce. Width, background, and padding are computed from
  // the report's page style, so they stay inline.
  return (
    <div className="mx-auto" style={scaled ? scaledWrapperStyle(report.pageStyle, scale) : undefined}>
      <div
        className="relative mx-auto overflow-x-auto overflow-y-hidden rounded text-start leading-[1.55] ring-1 ring-border"
        style={{ ...styleFor(report.pageStyle, report.bookTheme, scaled), ...(scaled ? { transform: `scale(${scale})`, transformOrigin: 'top center' } : {}) }}
        lang={report.localization?.locale}
        dir={report.localization?.direction}
      >
        {report.pageStyle?.watermarkText && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-[-15%] top-[38%] z-10 rotate-[-32deg] text-center text-6xl font-bold tracking-widest text-[#1a1d27]"
            style={{ opacity: report.pageStyle.watermarkOpacity ?? 0.12 }}
          >
            <BdiText>{report.pageStyle.watermarkText}</BdiText>
          </div>
        )}
        <div className="relative z-0">
          {report.blocks.map((b, i) => {
            const content = <Block key={i} block={b} pageStyle={report.pageStyle} theme={report.bookTheme} pageBreakLabel={breakLabel} />;
            if (!onDeleteBlock) return content;
            return (
              <div key={i} className="flex items-center gap-2 rounded hover:bg-black/5">
                <div className="min-w-0 flex-1">{content}</div>
                <button type="button" onClick={() => onDeleteBlock(i)} className="grid size-9 shrink-0 place-items-center rounded-md text-[#5b6072] hover:bg-black/10 max-md:size-11" aria-label={t('reports.ui.deleteBlock')} title={t('reports.ui.deleteBlock')}>
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Dates, numbers and short names stay on one line; the sheet scrolls sideways. */
function isShort(cell) {
  return String(cell ?? '').length <= 18;
}

function Block({ block: b, pageStyle = {}, theme, pageBreakLabel = '' }) {
  const accentStyle = theme?.preview?.accent ? { borderColor: theme.preview.accent, color: theme.preview.accent } : undefined;
  const coverStyle = (b.bookSectionKind === 'cover' || b.bookSectionKind === 'title') && theme?.preview
    ? { background: theme.preview.accent, color: theme.id === 'BlackAndWhite' || theme.id === 'Pure' ? theme.preview.foreground : '#ffffff', padding: 20, borderRadius: 8 }
    : undefined;
  switch (b.kind) {
    case 'title': {
      // The preview is a document nested inside the page, so its headings start
      // one level down — the page's own h1 stays the only h1.
      if (b.level === 1) return <h2 className="mb-2.5 mt-0 text-[28px] font-bold" style={coverStyle}><BdiText dir={b.dir}>{b.text}</BdiText></h2>;
      if (b.level === 2) return <h3 className="mb-2.5 mt-6 border-b pb-1 text-xl font-semibold" style={accentStyle}><BdiText dir={b.dir}>{b.text}</BdiText></h3>;
      return <h4 className="mb-2 mt-[18px] text-base font-semibold"><BdiText dir={b.dir}>{b.text}</BdiText></h4>;
    }
    case 'paragraph':
      return <p className="my-2 text-sm"><BdiText dir={b.dir}>{b.text}</BdiText></p>;
    case 'list':
      return (
        <ul className="my-2 ps-[22px] text-sm">
          {b.items.map((it, i) => <li key={i}><BdiText>{it}</BdiText></li>)}
        </ul>
      );
    case 'table':
      {
      const grid = pageStyle.tableGridLines || 'horizontal';
      const cellBorder = grid === 'all' ? 'border border-[#c8cad2]' : grid === 'horizontal' ? 'border-b border-[#e5e7ed]' : '';
      return (
        <table className="my-3.5 w-full border-collapse text-sm max-md:text-xs">
          <thead>
            <tr>{b.columns.map((c) => <th key={c} className={`${cellBorder} px-2 py-1.5 text-start text-xs font-semibold text-[#5b6072]`}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {b.rows.map((r, i) => (
              <tr key={i} className={pageStyle.stripeTableRows && i % 2 ? 'bg-[#eef0f4]' : ''}>{r.map((c, j) => <td key={j} className={`${cellBorder} px-2 py-1.5${isShort(c) ? ' whitespace-nowrap' : ''}`}><BdiText>{c}</BdiText></td>)}</tr>
            ))}
          </tbody>
        </table>
      );
      }
    case 'pageBreak':
      return <div className="my-[18px] border-y border-dashed border-[#aab] py-2.5 text-center text-xs text-[#aab]">— {pageBreakLabel} —</div>;
    case 'image':
      return (
        <figure className="my-4 text-center">
          <img src={b.src} alt={b.caption || b.alt || ''} className="mx-auto max-h-96 max-w-full" />
          {b.caption ? <figcaption className="mt-1.5 text-xs opacity-75"><BdiText>{b.caption}</BdiText></figcaption> : null}
        </figure>
      );
    case 'spacer':
      return <div style={{ height: b.size || 12 }} />;
    default:
      return null;
  }
}

function styleFor(pageStyle = {}, bookTheme, fixedWidth = false) {
  // maxWidth is bounded by the preview pane, not the viewport. With
  // `calc(100vw - 48px)` the page could be wider than the pane it sits in, and
  // because the page is centred with `margin: auto` the overflow lands outside
  // the scrollable range — in RTL that put the last table column at a negative
  // offset, clipped and unreachable.
  const maxWidth = fixedWidth ? undefined : '100%';
  const size = pageStyle.pageSize === 'a4'
    ? { width: 794, maxWidth }
    : pageStyle.pageSize === 'legal'
      ? { width: pageStyle.orientation === 'landscape' ? 1344 : 816, maxWidth }
      : { width: pageStyle.orientation === 'landscape' ? 1056 : 816, maxWidth };
  const background = bookTheme?.preview?.background || (pageStyle.background === 'sepia'
    ? '#fbf6e8'
    : pageStyle.background === 'soft'
      ? '#f7f8fb'
      : '#fff');
  return {
    ...size,
    background,
    color: bookTheme?.preview?.foreground || '#1a1d27',
    // Less margin where the page is drawn narrower than it prints.
    padding: `min(${Math.max(24, Math.min(96, pageStyle.margin || 48))}px, 6%)`,
  };
}

function scaledWrapperStyle(pageStyle = {}, scale) {
  const baseWidth = pageStyle.pageSize === 'a4' ? 794 : pageStyle.pageSize === 'legal' ? (pageStyle.orientation === 'landscape' ? 1344 : 816) : (pageStyle.orientation === 'landscape' ? 1056 : 816);
  return { width: baseWidth * scale, minHeight: 400 * scale };
}

export default ReportPreview;
