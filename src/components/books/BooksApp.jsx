/**
 * Books — an outline of sections on one side, the book as it will print on the
 * other. Choosing a book, setting up its pages and exporting are sheets.
 */
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useBeforeUnload, useNavigate } from 'react-router';
import { CircleAlert, FileCog, FolderOpen, Plus, Trash2, TriangleAlert } from 'lucide-react';
import { listAllPersons, findStartPerson } from '../../lib/treeQuery.js';
import {
  SECTION_KINDS,
  listBooks,
  saveBook,
  deleteBook,
  compileBook,
  newBookId,
  downloadBookHTML,
  downloadBookBundle,
  validateBook,
  normalizeBookPresentationSettings,
  BOOK_THEME_PRESETS,
  DEFAULT_BOOK_THEME_ID,
  bookEditSignature,
} from '../../lib/books.js';
import { useRecords } from '../../lib/data/useRecords.js';
import { readField } from '../../lib/schema.js';
import { downloadReport } from '../../lib/reports/export.js';
import { updatePageStyle } from '../../lib/presentationSettings.js';
import { compareStrings, formatDateTime, formatInteger } from '../../lib/i18n.js';
import { familySummary, sourceSummary } from '../../models/index.js';
import { listSavedReports } from '../../lib/reports/savedReports.js';
import { listChartDocuments } from '../../lib/chartDocuments.js';
import { SectionEditor } from './SectionEditor.jsx';
import { SectionConfigurationSheet } from './SectionConfigurationSheet.jsx';
import { BookHasErrorsSheet } from './BookHasErrorsSheet.jsx';
import { NewBookAssistant } from './NewBookAssistant.jsx';
import { PresentationSettingsControls } from '../presentation/PresentationSettingsControls.jsx';
import { ExportSheet } from '../reports/ExportSheet.jsx';
import { ReportPreview } from '../reports/ReportPreview.jsx';
import { LanguageSelect } from '../LanguageSelect.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { useActivePerson } from '../../contexts/ActivePersonContext.jsx';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { SegmentedButtons } from '../ui/SegmentedButtons.jsx';
import { Select } from '../ui/Select.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { Switch } from '../ui/Switch.jsx';
import { MenuItem, ToolbarOverflow } from '../ui/ToolbarOverflow.jsx';
import { cn } from '../../lib/utils.js';
import { NoDataYet } from '../NoDataYet.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

function blankBook(title = 'My Family Book', outputLanguage = 'en') {
  return {
    id: null,
    title,
    outputLanguage,
    themeId: DEFAULT_BOOK_THEME_ID,
    presentationSettings: normalizeBookPresentationSettings(),
    sections: [
      { kind: 'cover', text: title, subtitle: '', author: '', date: '' },
      { kind: 'toc', tocStyle: 'numbered' },
    ],
  };
}

const SECTION_ORDER = [
  'chapter', 'custom-page', 'title', 'cover', 'toc',
  'person-summary', 'family-group-sheet', 'person-group', 'source-insert',
  'ancestor-narrative', 'descendant-narrative', 'narrative-report', 'ahnentafel-report', 'register-report', 'descendancy-report',
  'persons-list', 'places-list', 'sources-list', 'bibliography', 'footnotes', 'media-gallery', 'media-page',
  'saved-report', 'saved-chart',
];
const SECTION_CHOICES = [...SECTION_KINDS].sort((a, b) => (SECTION_ORDER.indexOf(a.id) + 1 || 99) - (SECTION_ORDER.indexOf(b.id) + 1 || 99));

export function BooksApp() {
  const modal = useModal();
  const navigate = useNavigate();
  const { t, localization } = useTranslation();
  const { recordName: activePersonId, setActivePerson } = useActivePerson();
  const [persons, setPersons] = useState([]);
  const { records: familyRecords } = useRecords('Family');
  const { records: groupRecords } = useRecords('PersonGroup');
  const { records: sourceRecords } = useRecords('Source');
  const { records: mediaRecords } = useRecords('Media');
  const groups = useMemo(() => groupRecords.map((group) => ({
    recordName: group.recordName,
    label: readField(group, ['name', 'title'], group.recordName),
  })).sort((a, b) => compareStrings(a.label, b.label)), [groupRecords]);
  const sources = useMemo(() => sourceRecords.map((source) => ({
    recordName: source.recordName,
    label: sourceSummary(source)?.title || source.recordName,
  })).sort((a, b) => compareStrings(a.label, b.label)), [sourceRecords]);
  const media = useMemo(() => mediaRecords.map((record) => ({
    recordName: record.recordName,
    label: readField(record, ['caption', 'title', 'filename', 'fileName'], record.recordName),
  })).sort((a, b) => compareStrings(a.label, b.label)), [mediaRecords]);
  const families = useMemo(() => {
    const personNames = new Map(persons.map((person) => [person.recordName, person.fullName]));
    return familyRecords.map((record) => {
      const summary = familySummary(record);
      const names = [personNames.get(summary?.manRecordName), personNames.get(summary?.womanRecordName)].filter(Boolean);
      return {
        recordName: record.recordName,
        label: names.join(' & ') || summary?.familyName || record.recordName,
        primaryPersonRecordName: summary?.manRecordName || summary?.womanRecordName || '',
      };
    }).sort((a, b) => compareStrings(a.label, b.label));
  }, [familyRecords, persons]);
  const [book, setBook] = useState(() => blankBook(t('books.defaultTitle'), localization.locale));
  const [cleanSignature, setCleanSignature] = useState(() => bookEditSignature(blankBook(t('books.defaultTitle'), localization.locale)));
  const [compiled, setCompiled] = useState(null);
  const [savedBooks, setSavedBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [empty, setEmpty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [validation, setValidation] = useState({ errors: [], warnings: [] });
  const [sheet, setSheet] = useState(null); // 'open' | 'pages' | 'export'
  const [editing, setEditing] = useState(null); // index of the section being set up
  const [pane, setPane] = useState('outline'); // phones show one at a time
  const [includeWebsite, setIncludeWebsite] = useState(true);
  const [issueSheet, setIssueSheet] = useState(null);
  const [pendingExport, setPendingExport] = useState(null);
  const controllerRef = React.useRef(null);
  const [savedReports, setSavedReports] = useState([]);
  const [savedCharts, setSavedCharts] = useState([]);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const dirty = useMemo(() => bookEditSignature(book) !== cleanSignature, [book, cleanSignature]);

  useEffect(() => {
    (async () => {
      const [list, startPerson, reports, charts] = await Promise.all([
        listAllPersons(),
        findStartPerson(),
        listSavedReports(),
        listChartDocuments(),
      ]);
      setPersons(list);
      setSavedReports(reports);
      setSavedCharts(charts);
      const initialPersonId = list.some((person) => person.recordName === activePersonId)
        ? activePersonId
        : startPerson?.recordName || list[0]?.recordName || null;
      if (initialPersonId) setActivePerson(initialPersonId);
      setSavedBooks(await listBooks());
      setLoading(false);
      if (list.length === 0) setEmpty(true);
    })();
    // Initial defaults only; book edits own later target changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useBeforeUnload((event) => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = '';
  }, { capture: true });

  useEffect(() => {
    if (!dirty || window.localStorage?.getItem('cloudtreeweb:disable-unsaved-guard') === '1') return undefined;
    const onDocumentClick = (event) => {
      const anchor = event.target?.closest?.('a[href]');
      if (!anchor || (anchor.target && anchor.target !== '_self')) return;
      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#')) return;
      const next = new URL(href, window.location.href);
      if (next.origin !== window.location.origin) return;
      if (next.pathname === window.location.pathname && next.search === window.location.search && next.hash === window.location.hash) return;
      event.preventDefault();
      event.stopPropagation();
      modal.confirm(t('books.dirty.message'), {
        title: t('books.dirty.title'),
        okLabel: t('books.dirty.discard'),
        destructive: true,
      }).then((confirmed) => {
        if (confirmed) navigate(`${next.pathname}${next.search}${next.hash}`);
      });
    };
    document.addEventListener('click', onDocumentClick, true);
    return () => document.removeEventListener('click', onDocumentClick, true);
  }, [dirty, modal, navigate, t]);

  const confirmDiscardIfDirty = useCallback(async () => {
    if (!dirty || window.localStorage?.getItem('cloudtreeweb:disable-unsaved-guard') === '1') return true;
    return modal.confirm(t('books.dirty.switchMessage'), {
      title: t('books.dirty.title'),
      okLabel: t('books.dirty.discard'),
      destructive: true,
    });
  }, [dirty, modal, t]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [r, v] = await Promise.all([compileBook(book), validateBook(book)]);
      if (!cancelled) {
        setCompiled(r);
        setValidation(v);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [book]);

  const guardedExport = useCallback(async (next) => {
    if (validation.errors.length > 0) {
      setPendingExport(null);
      setIssueSheet(validation);
      return;
    }
    if (validation.warnings.length > 0) {
      // Warnings only: show the sheet and defer the export so the user can
      // review the warnings and choose "Export anyway".
      setPendingExport(() => next);
      setIssueSheet(validation);
      return;
    }
    await next();
  }, [validation]);

  const updateSection = useCallback((i, next) => {
    setBook((b) => ({ ...b, sections: b.sections.map((s, j) => (j === i ? next : s)) }));
  }, []);

  const buildDefaultSection = useCallback((kind) => {
    const def = SECTION_KINDS.find((k) => k.id === kind);
    const section = { kind };
    if (def?.needsPerson) {
      section.targetRecordName = persons.some((person) => person.recordName === activePersonId)
        ? activePersonId
        : persons.find((person) => person.isStartPerson)?.recordName || persons[0]?.recordName;
    }
    if (def?.needsGenerations) section.generations = 5;
    if (def?.needsGroup) section.groupRecordName = groups[0]?.recordName || '';
    if (def?.needsSource) section.sourceRecordName = sources[0]?.recordName || '';
    if (def?.needsSavedReport) section.savedReportId = savedReports[0]?.id || '';
    if (def?.needsSavedChart) section.savedChartId = savedCharts[0]?.id || '';
    if (def?.needsMedia) section.targetRecordName = media[0]?.recordName || '';
    if (kind === 'title' || kind === 'cover' || kind === 'chapter' || kind === 'custom-page') section.text = kind === 'cover' ? book.title : t('books.newSection');
    if (kind === 'chapter') section.chapterType = 'content';
    if (kind === 'toc') section.tocStyle = 'numbered';
    return section;
  }, [activePersonId, book.title, groups, media, persons, savedCharts, savedReports, sources, t]);

  const addSection = (kind) => {
    setBook((b) => ({ ...b, sections: [...b.sections, buildDefaultSection(kind)] }));
    setEditing(book.sections.length);
  };

  /** The cover follows the title, unless it was given its own. */
  const onTitle = (title) => setBook((b) => ({
    ...b,
    title,
    sections: b.sections.map((section) => (section.kind === 'cover' && section.text === b.title ? { ...section, text: title } : section)),
  }));

  /** Another kind of section in the same place keeps the title it had. */
  const sectionOfKind = useCallback((kind, previous = {}) => {
    const next = buildDefaultSection(kind);
    if (next.text !== undefined && previous.text) next.text = previous.text;
    if (next.text !== undefined && previous.subtitle) next.subtitle = previous.subtitle;
    return next;
  }, [buildDefaultSection]);

  const removeSection = useCallback((i) => {
    setBook((b) => ({ ...b, sections: b.sections.filter((_, j) => j !== i) }));
  }, []);

  const moveSection = useCallback((i, dir) => {
    setBook((b) => {
      const next = [...b.sections];
      const j = i + dir;
      if (j < 0 || j >= next.length) return b;
      [next[i], next[j]] = [next[j], next[i]];
      return { ...b, sections: next };
    });
  }, []);

  const updateBookPageStyle = useCallback((pageStyle) => {
    setBook((current) => ({
      ...current,
      presentationSettings: updatePageStyle(current.presentationSettings, pageStyle),
    }));
  }, []);

  const onSave = async () => {
    const toSave = {
      ...book,
      id: book.id || newBookId(),
      title: book.title.trim() || t('books.defaultTitle'),
      presentationSettings: normalizeBookPresentationSettings(book.presentationSettings),
    };
    await saveBook(toSave);
    setBook(toSave);
    setCleanSignature(bookEditSignature(toSave));
    setSavedBooks(await listBooks());
    modal.toast(t('books.saved'), { kind: 'success' });
  };

  const onLoad = useCallback(async (id) => {
    const entry = savedBooks.find((b) => b.id === id);
    if (!entry) return;
    if (!(await confirmDiscardIfDirty())) return;
    const loaded = { ...entry, presentationSettings: normalizeBookPresentationSettings(entry.presentationSettings) };
    setBook(loaded);
    setCleanSignature(bookEditSignature(loaded));
    setSheet(null);
  }, [confirmDiscardIfDirty, savedBooks]);

  const onNewBook = useCallback(async (next) => {
    if (!(await confirmDiscardIfDirty())) return false;
    setBook(next);
    setCleanSignature(null);
    setAssistantOpen(false);
    return true;
  }, [confirmDiscardIfDirty]);

  const onDelete = useCallback(async (id) => {
    if (!(await modal.confirm(t('books.deletePrompt'), { title: t('books.deleteBook'), okLabel: t('common.delete'), destructive: true }))) return;
    await deleteBook(id);
    setSavedBooks(await listBooks());
  }, [modal, t]);

  const closeSection = useCallback(() => setEditing(null), []);
  const closeAssistant = useCallback(() => setAssistantOpen(false), []);
  const closeIssues = useCallback(() => { setPendingExport(null); setIssueSheet(null); }, []);

  const bundle = async () => {
    const controller = new AbortController();
    controllerRef.current = controller;
    setBusy(true);
    try {
      await downloadBookBundle(book, { includeWebsite, siteOptions: { siteTitle: book.title }, signal: controller.signal, onProgress: setProgress });
    } finally {
      controllerRef.current = null;
      setBusy(false);
      setProgress(null);
    }
  };

  const onExport = (format) => {
    setSheet(null);
    guardedExport(async () => {
      try {
        if (format === 'bundle') await bundle();
        else if (format === 'html') await downloadBookHTML(book, { filenameBase: book.title });
        else await downloadReport(format, compiled, { filenameBase: book.title, theme: compiled.bookTheme });
      } catch (error) {
        if (error.name !== 'AbortError') modal.toast(t('books.exportFailed', { message: error.message }), { kind: 'error' });
      }
    });
  };

  if (loading) return <div className="p-6 text-sm text-muted-foreground">{t('common.loading')}</div>;
  if (empty) return <NoDataYet />;

  const personNames = new Map(persons.map((person) => [person.recordName, person.fullName]));
  const issues = validation.errors.length || validation.warnings.length;
  const IssueIcon = validation.errors.length ? CircleAlert : TriangleAlert;

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.books')}
        actions={(
          <>
            <ToolbarOverflow label={t('changeLogPage.more')} size="md">
              {({ close }) => (
                <>
                  <MenuItem icon={Plus} onClick={() => { close(); setAssistantOpen(true); }}>{t('books.newBook')}</MenuItem>
                  {savedBooks.length ? <MenuItem icon={FolderOpen} onClick={() => { close(); setSheet('open'); }}>{t('books.openBook')}</MenuItem> : null}
                  <MenuItem icon={FileCog} onClick={() => { close(); setSheet('pages'); }}>{t('books.pageSetup')}</MenuItem>
                </>
              )}
            </ToolbarOverflow>
            <Button size="md" disabled={!dirty} onClick={onSave}>{t('common.save')}</Button>
            <Button size="md" variant="primary" disabled={busy || !compiled} onClick={() => setSheet('export')}>{t('books.export')}</Button>
          </>
        )}
      >
        <Input
          aria-label={t('books.bookTitle')}
          value={book.title}
          onChange={(event) => onTitle(event.target.value)}
          className="min-w-0 flex-1 basis-full font-medium sm:max-w-sm sm:basis-0"
        />
      </PageHeader>

      {busy ? (
        <div className="mx-4 mb-2 flex items-center gap-3 rounded-xl bg-card px-4 py-2 text-sm md:mx-6" role="status">
          <span className="min-w-0 flex-1">{t('books.exporting')}</span>
          {progress?.total ? <span className="text-muted-foreground tabular-nums">{formatInteger(Math.round((progress.completed / progress.total) * 100), localization)}%</span> : null}
          <Button size="md" onClick={() => controllerRef.current?.abort()}>{t('common.cancel')}</Button>
        </div>
      ) : null}

      <SegmentedButtons
        value={pane}
        onChange={setPane}
        ariaLabel={t('books.show')}
        className="mx-4 mb-2 shrink-0 md:hidden"
        options={[{ value: 'outline', label: t('books.outline') }, { value: 'preview', label: t('books.preview.title') }]}
      />

      <div className="flex min-h-0 flex-1 gap-4 px-4 pb-4 md:px-6">
        <section className={cn('w-full shrink-0 flex-col self-start overflow-y-auto rounded-xl bg-card max-h-full md:flex md:w-80 xl:w-96', pane === 'outline' ? 'flex' : 'hidden')} aria-label={t('books.outline')}>
          {issues ? (
            <button type="button" onClick={() => { setPendingExport(null); setIssueSheet(validation); }} className="flex min-h-11 items-center gap-2 border-b border-border px-4 py-2 text-start text-sm hover:bg-accent">
              <IssueIcon size={16} aria-hidden="true" className={validation.errors.length ? 'shrink-0 text-destructive-text' : 'shrink-0 text-warning-text'} />
              {validation.errors.length
                ? t('books.validation.verifySections', { count: validation.errors.length, formatted: formatInteger(validation.errors.length, localization) })
                : t('books.validation.warningCount', { count: validation.warnings.length, formatted: formatInteger(validation.warnings.length, localization) })}
            </button>
          ) : null}
          <ol className="p-1.5">
            {book.sections.map((section, i) => (
              // Sections have no id of their own; the list is short and redrawn whole.
              <li key={i}>
                <SectionEditor
                  section={section}
                  index={i}
                  total={book.sections.length}
                  personName={SECTION_KINDS.find((kind) => kind.id === section.kind)?.needsPerson ? personNames.get(section.targetRecordName) : ''}
                  onOpen={() => setEditing(i)}
                  onRemove={() => removeSection(i)}
                  onMoveUp={() => moveSection(i, -1)}
                  onMoveDown={() => moveSection(i, 1)}
                />
              </li>
            ))}
          </ol>
          <div className="px-3 pb-3">
            <Select
              value=""
              onChange={addSection}
              placeholder={t('books.addElements')}
              ariaLabel={t('books.addElements')}
              options={SECTION_CHOICES.map((kind) => ({ value: kind.id, label: t(kind.labelKey) }))}
            />
          </div>
        </section>
        <section className={cn('min-w-0 flex-1 overflow-auto md:block', pane === 'preview' ? 'block' : 'hidden')} aria-label={t('books.preview.title')}>
          <ReportPreview report={compiled} />
        </section>
      </div>

      {editing != null && book.sections[editing] ? (
        <SectionConfigurationSheet
          section={book.sections[editing]}
          persons={persons}
          families={families}
          groups={groups}
          sources={sources}
          media={media}
          savedReports={savedReports}
          savedCharts={savedCharts}
          sectionOfKind={sectionOfKind}
          onApply={(next) => { updateSection(editing, next); setEditing(null); }}
          onCancel={closeSection}
        />
      ) : null}
      {sheet === 'open' ? (
        <Sheet title={t('books.openBook')} ariaLabel={t('books.openBook')} scroll="card" bodyClassName="p-2" footer={<Button size="md" onClick={() => setSheet(null)}>{t('common.close')}</Button>}>
          <ul>
            {savedBooks.map((entry) => (
              <li key={entry.id} className="flex items-center rounded-md hover:bg-accent">
                <button type="button" onClick={() => onLoad(entry.id)} className="min-h-12 min-w-0 flex-1 px-3 py-1.5 text-start">
                  <span className="block truncate text-sm font-medium"><bdi>{entry.title}</bdi></span>
                  {entry.savedAt ? <span className="block text-xs text-muted-foreground">{formatDateTime(entry.savedAt, localization)}</span> : null}
                </button>
                <Button size="md" variant="ghost" className="w-11 px-0 text-muted-foreground" onClick={() => onDelete(entry.id)} aria-label={t('books.deleteNamed', { title: entry.title })} title={t('common.delete')}><Trash2 size={16} /></Button>
              </li>
            ))}
          </ul>
        </Sheet>
      ) : null}
      {sheet === 'pages' ? (
        <Sheet title={t('books.pageSetup')} ariaLabel={t('books.pageSetup')} scroll="card" bodyClassName="p-4 space-y-4" footer={<Button size="md" variant="primary" onClick={() => setSheet(null)}>{t('books.closeSetup')}</Button>}>
          <div>
            <div className="mb-1 text-sm">{t('books.bookTheme')}</div>
            <Select
              value={book.themeId || DEFAULT_BOOK_THEME_ID}
              onChange={(themeId) => setBook((current) => ({ ...current, themeId }))}
              ariaLabel={t('books.bookTheme')}
              options={BOOK_THEME_PRESETS.map((theme) => ({ value: theme.id, label: t(theme.labelKey) }))}
            />
          </div>
          <div>
            <div className="mb-1 text-sm">{t('books.assistant.outputLanguage')}</div>
            <LanguageSelect
              value={book.outputLanguage || localization.locale}
              onChange={(outputLanguage) => setBook((current) => ({ ...current, outputLanguage }))}
              ariaLabel={t('books.assistant.outputLanguage')}
              align="start"
            />
          </div>
          <PresentationSettingsControls value={normalizeBookPresentationSettings(book.presentationSettings).pageStyle} onChange={updateBookPageStyle} />
        </Sheet>
      ) : null}
      {sheet === 'export' ? (
        <ExportSheet
          title={t('books.exportTitle')}
          onPick={onExport}
          onClose={() => setSheet(null)}
          formats={['pdf', 'html', 'rtf', 'text', 'csv', 'bundle'].map((id) => ({ id, label: t(`books.formats.${id}.label`), hint: t(`books.formats.${id}.hint`) }))}
        >
          <Switch label={t('books.includeWebsite')} checked={includeWebsite} onChange={setIncludeWebsite} />
        </ExportSheet>
      ) : null}
      {issueSheet ? (
        <BookHasErrorsSheet
          errors={issueSheet.errors}
          warnings={issueSheet.warnings}
          onProceedAnyway={pendingExport ? () => {
            const run = pendingExport;
            closeIssues();
            run();
          } : undefined}
          onJumpToSection={(index) => { closeIssues(); setEditing(index); }}
          onClose={closeIssues}
        />
      ) : null}
      {assistantOpen ? (
        <NewBookAssistant
          persons={persons}
          families={families}
          initialPersonId={activePersonId}
          outputLanguage={book.outputLanguage || localization.locale}
          onFinish={onNewBook}
          onCancel={closeAssistant}
        />
      ) : null}
    </div>
  );
}

export default BooksApp;
