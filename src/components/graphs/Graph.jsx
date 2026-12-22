/**
 * Graph — one data graph on a page: heading, note, picture or table, and a
 * menu to switch between the two and to save it.
 *
 *   graph    plain data and words, see lib/graphs/spec.js
 *   onOpen   (series, index) => void, lists the records behind a value
 *   heading  what stands beside the menu
 *
 * It takes the width of its container and is drawn again when that changes.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ChartColumn, Download, Table2 } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { saveGraph } from '../../lib/graphs/saveGraph.js';
import { graphTable } from '../../lib/graphs/spec.js';
import { useIsMobile } from '../../lib/useIsMobile.js';
import { PopoverItem, PopoverMenu } from '../ui/PopoverMenu.jsx';
import { useGraphArtwork, useGraphKit, useGraphTheme } from './graphKit.js';
import { GraphMarks } from './GraphMarks.jsx';

/** Before the first measurement, and where there is no layout at all. */
const FIRST_WIDTH = 360;

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const measure = () => setWidth(Math.floor(node.getBoundingClientRect().width) || FIRST_WIDTH);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

const SAVE = [['png', 'graphs.savePng'], ['svg', 'graphs.saveSvg'], ['csv', 'graphs.saveCsv']];

export function Graph({ graph, heading, note = true, height = 260, onOpen }) {
  const { t, localization } = useTranslation();
  const isMobile = useIsMobile();
  const theme = useGraphTheme();
  const { kit, failed } = useGraphKit();
  const [ref, width] = useWidth();
  const [asTable, setAsTable] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const artwork = useGraphArtwork(kit, graph, { theme, localization, width, height, rowHeight: isMobile ? 44 : 32, transparent: true });
  const undrawable = failed || Boolean(kit && width && !artwork);
  const table = asTable || undrawable;

  const save = async (format, close) => {
    close();
    setSaveFailed(false);
    try {
      await saveGraph(graph, format, { localization });
    } catch (error) {
      console.error(error);
      setSaveFailed(true);
    }
  };

  return (
    <>
      <div className="mb-2 flex items-start gap-2">
        <div className="min-w-0 flex-1">{heading}</div>
        <PopoverMenu label={t('graphs.menu', { title: graph.title })} variant="ghost" className="-me-2 -mt-1.5 max-md:h-11 max-md:w-11">
          {({ close }) => (
            <>
              {undrawable ? null : (
                <PopoverItem icon={asTable ? ChartColumn : Table2} onClick={() => { setAsTable(!asTable); close(); }}>
                  {t(asTable ? 'graphs.showGraph' : 'graphs.showTable')}
                </PopoverItem>
              )}
              {SAVE.map(([format, label]) => <PopoverItem key={format} icon={Download} onClick={() => save(format, close)}>{t(label)}</PopoverItem>)}
            </>
          )}
        </PopoverMenu>
      </div>
      <div ref={ref} className="min-w-0">
        {table ? <GraphTable graph={graph} onOpen={onOpen} /> : artwork ? (
          <svg width={artwork.width} height={artwork.height} viewBox={`0 0 ${artwork.width} ${artwork.height}`} className="block max-w-full overflow-visible">
            <GraphMarks graph={graph} artwork={artwork} theme={theme} onOpen={onOpen} openLabel={t('graphs.showList')} />
          </svg>
        ) : <div style={{ height }} />}
      </div>
      {saveFailed ? <p role="alert" className="mt-2 text-sm text-destructive-text">{t('graphs.saveFailed')}</p> : null}
      {note && graph.note ? <p className="mt-2 text-xs text-muted-foreground">{graph.note}</p> : null}
    </>
  );
}

/** The same numbers as rows. A number that stands for people opens their list. */
export function GraphTable({ graph, onOpen }) {
  const { t, localization } = useTranslation();
  const { columns, text } = graphTable(graph, localization);
  const matrix = graph.kind === 'matrix';
  // The count behind a box stands in its last column.
  const place = (row, column) => (matrix ? [row, column - 1] : graph.kind === 'box' ? (column === columns.length - 1 ? [0, row] : null) : [column - 1, row]);
  return (
    <div className="max-h-96 overflow-auto" tabIndex={0} role="region" aria-label={graph.title}>
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr>{columns.map((column, index) => <th key={index} scope="col" className={`sticky top-0 bg-card px-2 py-2 font-medium ${index ? 'text-end' : 'text-start'}`}>{column}</th>)}</tr>
        </thead>
        <tbody>
          {text.map((cells, row) => (
            <tr key={row} className="border-t border-border">
              <th scope="row" className="px-2 py-1 text-start font-normal"><bdi>{cells[0]}</bdi></th>
              {cells.slice(1).map((value, at) => {
                const spot = place(row, at + 1);
                const open = onOpen && spot && graph.series[spot[0]]?.ids?.[spot[1]]?.length;
                return (
                  <td key={at} className="px-2 text-end tabular-nums">
                    {open ? (
                      <button type="button" className="min-h-8 min-w-8 rounded-md px-1 text-end text-interactive hover:underline max-md:min-h-11 max-md:min-w-11" aria-label={`${cells[0]}, ${columns[at + 1]}: ${value}, ${t('graphs.showList')}`} onClick={() => onOpen(...spot)}>{value}</button>
                    ) : <span className="inline-block py-2">{value}</span>}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
