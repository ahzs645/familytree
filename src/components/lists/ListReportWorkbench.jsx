import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Braces, FileDown, FileText, Settings2, Share2, Sheet } from 'lucide-react';
import { formatInteger, getCurrentLocalization, languageCode, resolveLocalization, SUPPORTED_LOCALES } from '../../lib/i18n.js';
import { getDefaultPageStyle } from '../../lib/presentationSettings.js';
import { loadCatalog } from '../../lib/translate.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { Select } from '../ui/Select.jsx';
import { Button } from '../ui/Button.jsx';
import { OverflowMenu } from './OverflowMenu.jsx';
import { downloadRowsAsCsv, downloadRowsAsJson, downloadRowsAsWorkbook } from '../../lib/listExport.js';
import { copyTextToClipboard } from '../../lib/clipboard.js';
import { AnchoredPopover } from '../ui/AnchoredPopover.jsx';

const REPORT_COLUMN_SLOTS = 6;

const CITATION_OPTIONS = [
  ['short', 'lists.citationShort'],
  ['full', 'lists.citationFull'],
  ['footnotes', 'lists.citationFootnotes'],
];

const DEFAULT_LIST_REPORT_OPTIONS = Object.freeze({
  previewMode: false,
  sorting: 'current',
  separateSections: true,
  sortAscending: true,
  hidePrivate: false,
  personPictureColumn: false,
  // Empty means the list's own first columns. Naming person fields here gave
  // every other list a report of blank birth dates and birth places.
  informationColumns: [],
  localization: 'system',
  sourceCitations: false,
  citationMode: 'short',
  orientation: 'portrait',
});

export function useListReportOptions(initial = {}) {
  const [options, setOptions] = useState(() => ({ ...DEFAULT_LIST_REPORT_OPTIONS, ...initial }));
  const update = (key, value) => setOptions((current) => ({ ...current, [key]: value }));
  return { options, setOptions, update };
}

/**
 * The "…" menu of a list page: the page's own actions, then everything that
 * turns the list into a file or a printed page.
 *
 *   items     page actions, in OverflowMenu's item shape
 *   sections  further groups of page actions
 *   report    from useListReportOptions(); omit for lists with no report view
 */
export function ListActionsMenu({ title, filename, rows = [], columns = [], report = null, items = [], sections = [], label }) {
  const { t } = useTranslation();
  const modal = useModal();
  const [showOptions, setShowOptions] = useState(false);
  const triggerRef = useRef(null);
  const options = report?.options || DEFAULT_LIST_REPORT_OPTIONS;
  const previewing = Boolean(report && options.previewMode);
  const base = filename || 'list';
  const save = (write) => write().catch((error) => {
    console.error('Saving the list failed', error);
    modal.alert(t('lists.exportFailed'));
  });

  return (
    <OverflowMenu
      label={label}
      triggerRef={triggerRef}
      sections={[
        { key: 'page', items },
        ...sections,
        columns.length ? {
          key: 'export',
          label: t('lists.exportHeading'),
          items: [
            { key: 'xlsx', label: t('books.formats.xlsx.label'), icon: Sheet, onSelect: () => save(() => downloadRowsAsWorkbook(base, rows, columns, { title })) },
            ...(report ? ['pdf', 'docx', 'html'] : []).map((format) => ({
              key: format, label: t(`books.formats.${format}.label`), icon: FileDown, onSelect: () => save(() => saveListReport(format, title, rows, columns, options)),
            })),
            { key: 'csv', label: t('lists.exportCsv'), icon: Sheet, onSelect: () => downloadRowsAsCsv(base, rows, columns) },
            { key: 'json', label: t('lists.exportJson'), icon: Braces, onSelect: () => downloadRowsAsJson(base, rows, columns) },
            report && { key: 'share', label: t('lists.share'), icon: Share2, onSelect: () => shareReport(title, t('lists.entries', { count: rows.length, shown: formatInteger(rows.length) })) },
            report && {
              key: 'preview',
              label: t('lists.previewReport'),
              icon: FileText,
              checked: previewing,
              onSelect: () => report.update('previewMode', !previewing),
            },
            report && { key: 'options', label: t('lists.reportOptions'), icon: Settings2, onSelect: () => setShowOptions(true) },
          ],
        } : null,
      ]}
    >
      {showOptions && report ? (
        <ListReportOptionsPanel
          anchorRef={triggerRef}
          columns={columns}
          options={options}
          update={report.update}
          onClose={() => setShowOptions(false)}
        />
      ) : null}
    </OverflowMenu>
  );
}

/** The report menu on its own, for a page that builds its own toolbar. */
export function ListReportToolbar({ title, rows = [], columns = [], options, update }) {
  const { t } = useTranslation();
  return <ListActionsMenu label={t('lists.report')} title={title} rows={rows} columns={columns} report={{ options, update }} />;
}

export function ListReportPreview({ title, rows = [], columns = [], options = DEFAULT_LIST_REPORT_OPTIONS }) {
  const { t } = useTranslation();
  const localization = getCurrentLocalization();
  const visibleColumns = useMemo(() => reportColumns(columns, options), [columns, options]);
  const preparedRows = useMemo(() => prepareRows(rows, options), [rows, options]);
  const grouped = useMemo(() => {
    if (!options.separateSections) return [{ key: '', label: '', rows: preparedRows }];
    const map = new Map();
    for (const row of preparedRows) {
      const value = String(row.fullName || row.name || row.label || row.title || row.id || '').trim();
      const key = value ? value[0].toLocaleUpperCase() : '#';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, groupRows]) => ({
      key,
      label: key === '#' ? t('lists.unknownGroup') : key,
      rows: groupRows,
    }));
  }, [preparedRows, options.separateSections, t]);

  const reportLanguage = options.localization === 'system' ? languageCode(localization.locale) : options.localization;
  const languageLabel = new Intl.DisplayNames([localization.locale], { type: 'language' }).of(reportLanguage);
  const citationKey = CITATION_OPTIONS.find(([value]) => value === options.citationMode)?.[1];
  const headerLine = options.sourceCitations
    ? t('lists.rowsWithCitations', {
      count: formatInteger(preparedRows.length, localization),
      language: languageLabel,
      mode: citationKey ? t(citationKey) : options.citationMode,
    })
    : t('lists.rowsCount', { count: formatInteger(preparedRows.length, localization), language: languageLabel });

  return (
    <div className="h-full overflow-auto p-4 md:p-8">
      {/* White in dark mode too: this is the sheet that comes out of the printer. */}
      <article className={`mx-auto min-h-full max-w-5xl rounded-xl bg-white p-6 text-slate-950 ${options.orientation === 'landscape' ? 'aspect-[11/8.5]' : 'aspect-[8.5/11]'}`}>
        <header className="mb-5 border-b border-slate-200 pb-4">
          <div className="text-xs text-slate-500">{t('lists.reportPreview')}</div>
          <h2 className="mt-1 text-xl font-semibold">{title}</h2>
          <div className="mt-1 text-xs text-slate-500">{headerLine}</div>
        </header>
        {grouped.map((group) => (
          <section key={group.key || 'all'} className="mb-6 break-inside-avoid">
            {group.label && <h3 className="mb-2 text-sm font-semibold text-slate-700">{group.label}</h3>}
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50">
                  {options.personPictureColumn && <th className="w-16 px-2 py-2 text-start font-semibold text-slate-600">{t('lists.picture')}</th>}
                  {visibleColumns.map((column) => <th key={column.key} className="px-2 py-2 text-start font-semibold text-slate-600">{column.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {group.rows.map((row, index) => (
                  <tr key={`${row.id || row.recordName || 'row'}-${index}`} className="border-b border-slate-100">
                    {options.personPictureColumn && (
                      <td className="px-2 py-2">
                        <div className="h-8 w-8 rounded-sm bg-slate-100" />
                      </td>
                    )}
                    {visibleColumns.map((column) => (
                      <td key={column.key} className="px-2 py-2 align-top">{renderCell(row, column)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </article>
    </div>
  );
}

function ListReportOptionsPanel({ anchorRef, columns, options, update, onClose }) {
  const { t } = useTranslation();
  const panelRef = useRef(null);
  const selectedKeys = effectiveColumnKeys(columns, options);
  const columnChoices = [
    ['', t('lists.infoDoNotShow')],
    ...columns.filter((column) => column.export !== false).map((column) => [column.key, column.label]),
  ];

  useEffect(() => {
    panelRef.current?.focus();
    const onDocClick = (event) => {
      if (!anchorRef.current?.contains(event.target)) onClose();
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [anchorRef, onClose]);

  const setColumn = (index, value) => {
    const next = Array.from({ length: REPORT_COLUMN_SLOTS }, (_, slot) => selectedKeys[slot] || '');
    next[index] = value;
    update('informationColumns', next);
  };

  return (
    <AnchoredPopover
      ref={panelRef}
      anchorRef={anchorRef}
      align="end"
      gap={6}
      maxHeight="80vh"
      role="dialog"
      tabIndex={-1}
      aria-label={t('lists.reportOptions')}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        onClose();
        anchorRef.current?.focus();
      }}
      className="w-[min(22rem,calc(100vw-1.5rem))] rounded-xl border border-border bg-popover p-4 text-sm text-popover-foreground shadow-xl outline-none"
    >
      <div className="mb-3 flex items-center gap-3">
        <h3 className="me-auto text-base font-semibold">{t('lists.reportOptions')}</h3>
        <Button variant="ghost" onClick={onClose}>{t('lists.close')}</Button>
      </div>
      <div className="space-y-5">
        <OptionGroup title={t('lists.general')}>
          <SelectField label={t('lists.sorting')} value={options.sorting} onChange={(value) => update('sorting', value)} options={[
            ['current', t('lists.sortCurrent')],
            ['lastName', t('lists.sortLastName')],
            ['birthDate', t('lists.sortBirthDate')],
            ['recordId', t('lists.sortRecordId')],
          ]} />
          <CheckField label={t('lists.separateSections')} checked={options.separateSections} onChange={(value) => update('separateSections', value)} />
          <CheckField label={t('lists.sortAscending')} checked={options.sortAscending} onChange={(value) => update('sortAscending', value)} />
          <CheckField label={t('lists.hidePrivate')} checked={options.hidePrivate} onChange={(value) => update('hidePrivate', value)} />
        </OptionGroup>
        <OptionGroup title={t('lists.columnsHeading')}>
          <CheckField label={t('lists.personPictureColumn')} checked={options.personPictureColumn} onChange={(value) => update('personPictureColumn', value)} />
          {Array.from({ length: REPORT_COLUMN_SLOTS }, (_, index) => (
            <SelectField
              key={index}
              label={t('lists.informationColumn', { index: formatInteger(index + 1) })}
              value={selectedKeys[index] || ''}
              onChange={(next) => setColumn(index, next)}
              options={columnChoices}
            />
          ))}
        </OptionGroup>
        <OptionGroup title={t('lists.localization')}>
          <SelectField label={t('lists.localization')} value={options.localization} onChange={(value) => update('localization', value)} options={[['system', t('lists.langSystem')], ...SUPPORTED_LOCALES.map((entry) => [entry.value, entry.nativeLabel])]} />
        </OptionGroup>
        <OptionGroup title={t('lists.citations')}>
          <CheckField label={t('lists.sourceCitations')} checked={options.sourceCitations} onChange={(value) => update('sourceCitations', value)} />
          <SelectField label={t('lists.citationsMode')} value={options.citationMode} onChange={(value) => update('citationMode', value)} options={CITATION_OPTIONS.map(([value, key]) => [value, t(key)])} />
        </OptionGroup>
        <OptionGroup title={t('lists.page')}>
          <SelectField label={t('lists.orientation')} value={options.orientation} onChange={(value) => update('orientation', value)} options={[
            ['portrait', t('lists.orientationPortrait')],
            ['landscape', t('lists.orientationLandscape')],
          ]} />
        </OptionGroup>
      </div>
    </AnchoredPopover>
  );
}

// Maps a `sorting` option value to the row field used for comparison.
// `current`/`none` (or anything unrecognized) means "leave order unchanged".
const SORT_KEY_BY_OPTION = {
  lastName: 'lastName',
  birthDate: 'birthYear',
  recordId: 'id',
};

// Returns a copy of `rows` filtered (hidePrivate) and sorted per options.
// Never mutates the incoming array.
function prepareRows(rows, options) {
  let prepared = rows;
  if (options.hidePrivate) {
    prepared = prepared.filter((row) => !row.private);
  }
  const sortKey = SORT_KEY_BY_OPTION[options.sorting];
  if (sortKey) {
    const direction = options.sortAscending === false ? -1 : 1;
    prepared = [...prepared].sort((a, b) => compareValues(a[sortKey], b[sortKey]) * direction);
  } else if (prepared === rows) {
    // Ensure callers always get a fresh array they can safely reuse.
    prepared = [...prepared];
  }
  return prepared;
}

// Stable, locale-aware comparison: numeric where both sides are numbers,
// otherwise a locale-aware string compare. Nullish values sort last.
function compareValues(a, b) {
  const aMissing = a == null || a === '';
  const bMissing = b == null || b === '';
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  const aNum = Number(a);
  const bNum = Number(b);
  if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) return aNum - bNum;
  return String(a).localeCompare(String(b));
}

/** The columns a report prints: the ones picked, or the list's first six. */
function effectiveColumnKeys(columns, options) {
  if (options.informationColumns?.length) return options.informationColumns;
  return columns.filter((column) => column.export !== false).slice(0, REPORT_COLUMN_SLOTS).map((column) => column.key);
}

export function reportColumns(columns, options) {
  const byKey = new Map(columns.map((column) => [column.key, column]));
  return effectiveColumnKeys(columns, options).map((key) => byKey.get(key)).filter(Boolean);
}

// Text rather than the column's own rendering: links and muted placeholders are
// coloured for the app's theme, and in dark mode they vanish on white paper.
function renderCell(row, column) {
  return exportCellValue(row, column) || '—';
}

/**
 * One cell as plain text. What the column draws comes first, because that is
 * the formatted, translated form; the raw value is the fallback.
 */
export function exportCellValue(row, column) {
  if (column.export === false) return '';
  try {
    if (column.render) {
      const drawn = stringifyCell(column.render(row));
      if (drawn) return drawn;
    }
    const value = typeof column.exportValue === 'function' ? column.exportValue(row) : row[column.key];
    if (typeof value === 'boolean') return value ? String(column.label) : '';
    return stringifyCell(value);
  } catch {
    return '';
  }
}

// Best-effort text extraction from a cell value, including React elements
// produced by a `render` function (pull readable strings out of children).
function stringifyCell(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map(stringifyCell).join('');
  if (typeof value === 'object') {
    if ('props' in value && value.props && 'children' in value.props) {
      return stringifyCell(value.props.children);
    }
    return '';
  }
  return String(value);
}

function OptionGroup({ title, children }) {
  return (
    <section>
      <h4 className="mb-2 text-sm font-medium">{title}</h4>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

function SelectField({ label, value, onChange, options }) {
  return (
    <div className="grid gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <Select
        value={value}
        onChange={onChange}
        ariaLabel={label}
        options={options.map(([optionValue, optionLabel]) => ({ value: optionValue, label: optionLabel }))}
      />
    </div>
  );
}

function CheckField({ label, checked, onChange }) {
  return (
    <label className="flex min-h-8 cursor-pointer items-center gap-2.5 text-sm">
      <input type="checkbox" checked={Boolean(checked)} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** The list as the report preview shows it, as a document of its own. */
async function saveListReport(format, title, rows, columns, options) {
  if (options.localization !== 'system') await loadCatalog(options.localization);
  const { block, emptyReport } = await import('../../lib/reports/ast.js');
  const { downloadReport } = await import('../../lib/reports/export.js');
  const exportColumns = reportColumns(columns, options);
  const report = {
    ...emptyReport(title),
    ...(options.localization !== 'system' ? { localization: resolveLocalization({ locale: options.localization }) } : {}),
    pageStyle: { ...getDefaultPageStyle(), ...(exportColumns.length > 6 ? { orientation: 'landscape' } : {}) },
    blocks: [
      block.title(title, 1),
      block.table(
        exportColumns.map((column) => column.label),
        prepareRows(rows, options).map((row) => exportColumns.map((column) => exportCellValue(row, column))),
      ),
    ],
  };
  await downloadReport(format, report);
}

async function shareReport(title, summary) {
  const text = `${title}\n${summary}`;
  if (navigator.share) {
    // Closing the share sheet rejects; that is not an error.
    await navigator.share({ title, text }).catch(() => {});
    return;
  }
  await copyTextToClipboard(text);
}
