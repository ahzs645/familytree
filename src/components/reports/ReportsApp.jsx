/**
 * Reports — a catalogue at /reports; ?type= opens one of them, with its
 * settings behind the options button and its page setup in a sheet.
 */
import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { BookPlus, ChevronLeft, FileCog, Pencil, Redo2, Save, SaveAll, Square, Undo2, Volume2 } from 'lucide-react';
import { listAllPersons, findStartPerson } from '../../lib/treeQuery.js';
import { getAppDataClient } from '../../lib/data/AppDataClient.js';
import { compareStrings, formatInteger, resolveLocalization, SUPPORTED_LOCALES } from '../../lib/i18n.js';
import { loadCatalog, translate } from '../../lib/translate.js';
import { readField } from '../../lib/schema.js';
import {
  REPORT_BUILDERS,
  getReportBuilder,
  getReportBuilderCategories,
  defaultOptionsForBuilder,
  normalizeReportOptions,
  createSavedReportPayload,
  stateFromSavedReport,
  applyReportContentOptions,
} from '../../lib/reports/config.js';
import { applyPageStyle, listSavedReports, saveReport, deleteSavedReport, renameSavedReport } from '../../lib/reports/savedReports.js';
import { downloadReport, exportFormatChoices } from '../../lib/reports/export.js';
import { getAuthorInfo } from '../../lib/authorInfo.js';
import { listBooks, saveBook, newBookId, normalizeBookPresentationSettings } from '../../lib/books.js';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { MenuItem, MenuRow, ToolbarOverflow } from '../ui/ToolbarOverflow.jsx';
import { FiltersMenu } from '../lists/FiltersMenu.jsx';
import { NoDataYet } from '../NoDataYet.jsx';
import { PersonPicker } from '../charts/PersonPicker.jsx';
import { ExportSheet } from './ExportSheet.jsx';
import { ReportCatalogue } from './ReportCatalogue.jsx';
import { ReportPageSetupSheet } from './ReportPageSetupSheet.jsx';
import { ReportPreview } from './ReportPreview.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useActivePerson } from '../../contexts/ActivePersonContext.jsx';
import { localizeReportAst } from '../../lib/reports/localizeReport.js';
import { REPORT_LANGUAGE_APP, normalizeReportLanguage, normalizeReportPageStyle, reportConfigurationSignature, reportContainsTables } from '../../lib/reports/presentationSettings.js';
import { CSVExportSheet } from './CSVExportSheet.jsx';
import { UnsavedReportSheet } from './UnsavedReportSheet.jsx';
import {
  reportOptionCheckbox,
  reportOptionLabel,
  reportSubjectLabel,
} from '../../lib/reports/reportLabels.js';

// Re-exported for compatibility; the canonical home of the report registry
// and its pure helpers is src/lib/reports/config.js.
export { normalizeReportPageStyle as normalizePageStyle };
export {
  REPORT_BUILDERS,
  getReportBuilder,
  getReportBuilderCategories,
  defaultOptionsForBuilder,
  normalizeReportOptions,
  createSavedReportPayload,
  stateFromSavedReport,
  applyReportContentOptions,
};

export function ReportsApp() {
  const { t, localization } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { recordName: activePersonId, setActivePerson } = useActivePerson();
  const modal = useModal();
  const [persons, setPersons] = useState([]);
  const [stories, setStories] = useState([]);
  const [targetId, setTargetId] = useState(null);
  const [secondTargetId, setSecondTargetId] = useState(null);
  /** The report on screen; without one the catalogue shows. */
  const openId = getReportBuilder(searchParams.get('type'))?.id || '';
  const [builderId, setBuilderId] = useState(openId || 'person-summary');
  const [options, setOptions] = useState(() => defaultOptionsForBuilder(openId || 'person-summary'));
  const [pageStyle, setPageStyle] = useState(() => normalizeReportPageStyle());
  const [themeId, setThemeId] = useState('plain');
  const [reportLanguage, setReportLanguage] = useState(REPORT_LANGUAGE_APP);
  const [previewZoom, setPreviewZoom] = useState('fit');
  const [sheet, setSheet] = useState(null); // 'pages' | 'export' | 'csv' | 'book'
  const [currentSavedId, setCurrentSavedId] = useState(null);
  const [baselineSignature, setBaselineSignature] = useState(null);
  const [dirtyDecision, setDirtyDecision] = useState(null);
  const [report, setReport] = useState(null);
  const [customReport, setCustomReport] = useState(null);
  const [customizing, setCustomizing] = useState(false);
  const [undoStack, setUndoStack] = useState([]);
  const [redoStack, setRedoStack] = useState([]);
  const [savedList, setSavedList] = useState([]);
  const [savedBooks, setSavedBooks] = useState([]);
  const [bookTargetId, setBookTargetId] = useState('');
  const [bookSectionName, setBookSectionName] = useState('');
  const [empty, setEmpty] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reportLoading, setReportLoading] = useState(false);
  const [generationError, setGenerationError] = useState(false);
  const [authorInfo, setAuthorInfo] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const generationRequestRef = useRef(0);
  const speechSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => () => {
    if (speechSupported) window.speechSynthesis.cancel();
  }, [speechSupported]);

  useEffect(() => {
    let cancelled = false;
    getAuthorInfo()
      .then((info) => {
        if (!cancelled) setAuthorInfo(info);
      })
      .catch(() => {
        if (!cancelled) setAuthorInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const builder = useMemo(() => getReportBuilder(builderId) || REPORT_BUILDERS[0], [builderId]);
  const needsSubject = builder?.needsSubject !== false;
  const needsSecondSubject = !!builder?.needsSecondSubject;
  const usesGenerations = !!builder?.usesGenerations;
  const generationValue = Number(options.generations ?? builder?.defaultOptions?.generations ?? 5);
  const subjectItems = useMemo(() => getSubjectItemsForBuilder(builder, { persons, stories }), [builder, persons, stories]);
  const toggleOptions = useMemo(() => (builder?.optionsSchema || []).filter((option) => option.type === 'boolean'), [builder]);
  const valueOptions = useMemo(() => (builder?.optionsSchema || []).filter((option) => option.type !== 'boolean'), [builder]);
  const displayReport = customReport || report;
  const reportLocalization = useMemo(() => (
    reportLanguage === REPORT_LANGUAGE_APP
      ? localization
      : resolveLocalization({ ...localization, locale: reportLanguage, direction: 'auto' })
  ), [localization, reportLanguage]);
  const reportT = useCallback((key, params = {}) => translate(key, params, { localization: reportLocalization }), [reportLocalization]);
  const configuration = useMemo(() => ({ builderId, targetId, secondTargetId, options, pageStyle, themeId, reportLanguage }), [builderId, options, pageStyle, reportLanguage, secondTargetId, targetId, themeId]);
  const configurationSignature = useMemo(() => reportConfigurationSignature(configuration), [configuration]);
  // Trying things out is not work to protect; changing a saved report is.
  const dirty = !!currentSavedId && baselineSignature != null && baselineSignature !== configurationSignature;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [personList, storyList, savedReports, books, start] = await Promise.all([
          listAllPersons(),
          listAllStories(t),
          listSavedReports(),
          listBooks(),
          findStartPerson(),
        ]);
        if (cancelled) return;
        setPersons(personList);
        setStories(storyList);
        setSavedList(savedReports);
        setSavedBooks(books);
        setBookTargetId(books[0]?.id || '');
        setEmpty(personList.length === 0 && storyList.length === 0);

        const requestedPersonId = searchParams.get('person');
        const firstTarget = personList.some((person) => person.recordName === requestedPersonId)
          ? requestedPersonId
          : personList.some((person) => person.recordName === activePersonId)
            ? activePersonId
          : start?.recordName || personList[0]?.recordName || storyList[0]?.recordName || null;
        setTargetId(firstTarget);
        if (firstTarget && personList.some((person) => person.recordName === firstTarget)) setActivePerson(firstTarget);
        setSecondTargetId(personList.find((person) => person.recordName !== firstTarget)?.recordName || personList[0]?.recordName || null);
      } catch (error) {
        if (!cancelled) setGenerationError(error?.message || t('reports.errors.loadSubjects'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Initial report defaults only; changing report subjects should not reload saved lists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!loading && baselineSignature == null) setBaselineSignature(configurationSignature);
  }, [baselineSignature, configurationSignature, loading]);

  useEffect(() => {
    if (loading || !needsSubject) return;
    if (subjectItems.length === 0) {
      if (targetId !== null) setTargetId(null);
      return;
    }
    if (!subjectItems.some((item) => item.recordName === targetId)) {
      setTargetId(subjectItems[0].recordName);
      if (builder.subjectType !== 'Story') setActivePerson(subjectItems[0].recordName);
    }
  }, [builder.subjectType, loading, needsSubject, setActivePerson, subjectItems, targetId]);

  useEffect(() => {
    if (loading || !needsSecondSubject) return;
    if (persons.length === 0) {
      if (secondTargetId !== null) setSecondTargetId(null);
      return;
    }
    if (!persons.some((person) => person.recordName === secondTargetId)) {
      setSecondTargetId(persons.find((person) => person.recordName !== targetId)?.recordName || persons[0].recordName);
    }
  }, [loading, needsSecondSubject, persons, targetId, secondTargetId]);

  useEffect(() => {
    if (loading || !builder || openId !== builder.id) return;
    const normalizedOptions = normalizeReportOptions(builder, options);
    const missingSubject = builder.needsSubject !== false && !targetId;
    const missingSecondSubject = builder.needsSecondSubject && !secondTargetId;
    if (missingSubject || missingSecondSubject) {
      setReport(null);
      setReportLoading(false);
      return;
    }

    let cancelled = false;
    const requestId = ++generationRequestRef.current;
    setReportLoading(true);
    setGenerationError(false);

    (async () => {
      try {
        await loadCatalog(reportLocalization.locale);
        const ast = await builder.run(targetId, { ...normalizedOptions, localization: reportLocalization }, secondTargetId);
        const optioned = applyReportContentOptions(ast, normalizedOptions);
        const localized = localizeReportAst(optioned, reportT, reportLocalization);
        const styled = applyPageStyle({ ...localized, localization: reportLocalization }, pageStyle);
        if (!cancelled && generationRequestRef.current === requestId) {
          setReport(styled);
          if (!customizing) {
            setCustomReport(null);
            setUndoStack([]);
            setRedoStack([]);
          }
        }
      } catch (error) {
        if (!cancelled && generationRequestRef.current === requestId) {
          setReport(null);
          console.error('Report failed', error);
          setGenerationError(true);
        }
      } finally {
        if (!cancelled && generationRequestRef.current === requestId) setReportLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loading, builder, openId, targetId, secondTargetId, options, pageStyle, reportT, reportLocalization, customizing]);

  const updateOption = useCallback((key, value) => {
    setOptions((current) => ({ ...current, [key]: value }));
  }, []);

  const applyBuilderChange = useCallback((nextBuilderId) => {
    const nextOptions = defaultOptionsForBuilder(nextBuilderId);
    setBuilderId(nextBuilderId);
    setOptions(nextOptions);
    setCurrentSavedId(null);
    setBaselineSignature(reportConfigurationSignature({ ...configuration, builderId: nextBuilderId, options: nextOptions }));
    setGenerationError(false);
    setCustomizing(false);
    setCustomReport(null);
    setUndoStack([]);
    setRedoStack([]);
  }, [configuration]);

  const builderLabel = (entry) => t(`reports.builders.${entry.id}`);
  const selectedBuilderLabel = builderLabel(builder);

  const saveCurrent = useCallback(async (saveAsNew = false) => {
    const existing = !saveAsNew && currentSavedId ? savedList.find((entry) => entry.id === currentSavedId) : null;
    const name = existing?.name || await modal.prompt(t('reports.prompts.name'), '', { title: t('reports.saveReport') });
    if (!name) return false;
    const saved = await saveReport(createSavedReportPayload({
      id: existing?.id,
      name,
      builderId,
      targetId,
      secondTargetId,
      options,
      pageStyle,
      themeId,
      reportLanguage,
    }));
    setSavedList(await listSavedReports());
    setCurrentSavedId(saved.id);
    setBaselineSignature(configurationSignature);
    modal.toast(t('reports.ui.reportSaved'), { kind: 'success' });
    return true;
  }, [builderId, configurationSignature, currentSavedId, modal, options, pageStyle, reportLanguage, savedList, secondTargetId, t, targetId, themeId]);

  const requestDirtyDecision = useCallback(() => new Promise((resolve) => {
    setDirtyDecision({ resolve });
  }), []);

  const confirmDirty = useCallback(async () => {
    if (!dirty) return true;
    const choice = await requestDirtyDecision();
    if (choice === 'cancel') return false;
    if (choice === 'save') return saveCurrent(false);
    return true;
  }, [dirty, requestDirtyDecision, saveCurrent]);

  // The address says which report is open, so links and the browser's Back work.
  useEffect(() => {
    if (openId && openId !== builderId) applyBuilderChange(openId);
  }, [applyBuilderChange, builderId, openId]);

  const openReport = (id) => {
    if (id === builderId) applyBuilderChange(id);
    setSearchParams({ type: id });
  };
  const closeReport = async () => {
    if (!(await confirmDirty())) return;
    window.speechSynthesis?.cancel();
    setSpeaking(false);
    setSearchParams({});
  };

  const onApplySaved = useCallback(async (id) => {
    const entry = savedList.find((r) => r.id === id);
    if (!entry || !(await confirmDirty())) return;
    const state = stateFromSavedReport(entry);
    setBuilderId(state.builderId);
    setTargetId(state.targetId);
    setSecondTargetId(state.secondTargetId);
    setOptions(state.options);
    setPageStyle(state.pageStyle);
    setThemeId(state.themeId);
    setReportLanguage(state.reportLanguage);
    setCurrentSavedId(entry.id);
    setBaselineSignature(reportConfigurationSignature({
      builderId: state.builderId,
      targetId: state.targetId,
      secondTargetId: state.secondTargetId,
      options: state.options,
      pageStyle: state.pageStyle,
      themeId: state.themeId,
      reportLanguage: state.reportLanguage,
    }));
    setCustomizing(false);
    setCustomReport(null);
    setSearchParams({ type: state.builderId });
  }, [confirmDirty, savedList, setSearchParams]);

  const onDirtyChoice = useCallback((choice) => {
    const resolver = dirtyDecision?.resolve;
    setDirtyDecision(null);
    resolver?.(choice);
  }, [dirtyDecision]);

  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return undefined;
    const onClick = async (event) => {
      const anchor = event.target?.closest?.('a[href]');
      if (!anchor || (anchor.target && anchor.target !== '_self')) return;
      const href = anchor.getAttribute('href') || '';
      if (!href || href.startsWith('#')) return;
      const next = new URL(href, window.location.href);
      if (next.origin !== window.location.origin) return;
      if (next.pathname === window.location.pathname && next.search === window.location.search && next.hash === window.location.hash) return;
      event.preventDefault();
      event.stopPropagation();
      if (await confirmDirty()) navigate(`${next.pathname}${next.search}${next.hash}`);
    };
    document.addEventListener('click', onClick, true);
    return () => document.removeEventListener('click', onClick, true);
  }, [confirmDirty, dirty, navigate]);

  const onDelete = useCallback(async (id) => {
    if (!(await modal.confirm(t('reports.prompts.delete'), { title: t('reports.deleteReport'), okLabel: t('common.delete'), destructive: true }))) return;
    await deleteSavedReport(id);
    setSavedList(await listSavedReports());
  }, [modal, t]);

  const onRename = useCallback(async (id) => {
    const entry = savedList.find((r) => r.id === id);
    if (!entry) return;
    const name = await modal.prompt(t('reports.prompts.rename'), entry.name || '', { title: t('reports.ui.renameReport') });
    if (!name || name === entry.name) return;
    await renameSavedReport(id, name);
    setSavedList(await listSavedReports());
  }, [modal, savedList, t]);

  const currentReportPayload = useCallback((name) => createSavedReportPayload({
    name,
    builderId,
    targetId,
    secondTargetId,
    options,
    pageStyle,
    themeId,
    reportLanguage,
  }), [builderId, targetId, secondTargetId, options, pageStyle, themeId, reportLanguage]);

  const onAddToBook = useCallback(async () => {
    setSheet(null);
    const savedReport = await saveReport(currentReportPayload(bookSectionName.trim() || selectedBuilderLabel));
    const books = await listBooks();
    const existing = books.find((book) => book.id === bookTargetId);
    const targetBook = existing || {
      id: newBookId(),
      title: t('reports.book.defaultTitle'),
      presentationSettings: normalizeBookPresentationSettings(),
      sections: [
        { kind: 'cover', text: t('reports.book.defaultTitle'), subtitle: '', author: '', date: '' },
        { kind: 'toc', tocStyle: 'numbered' },
      ],
    };
    const nextBook = {
      ...targetBook,
      sections: [...(targetBook.sections || []), { kind: 'saved-report', savedReportId: savedReport.id }],
    };
    await saveBook(nextBook);
    setSavedList(await listSavedReports());
    const nextBooks = await listBooks();
    setSavedBooks(nextBooks);
    setBookTargetId(nextBook.id);
    modal.toast(t('reports.ui.addedToBook', { title: nextBook.title }), { kind: 'success' });
  }, [bookSectionName, bookTargetId, currentReportPayload, modal, selectedBuilderLabel, t]);

  const beginCustomize = useCallback(() => {
    if (!displayReport) return;
    setCustomReport(cloneReport(displayReport));
    setCustomizing(true);
    setUndoStack([]);
    setRedoStack([]);
  }, [displayReport]);

  const finishCustomize = useCallback(() => {
    setCustomizing(false);
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const discardCustomize = useCallback(() => {
    setCustomReport(null);
    setCustomizing(false);
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const pushCustomReport = useCallback((next) => {
    setCustomReport((current) => {
      if (!current) return next;
      setUndoStack((stack) => [...stack, cloneReport(current)].slice(-30));
      setRedoStack([]);
      return next;
    });
  }, []);

  const deleteCustomBlock = useCallback((index) => {
    if (!customReport?.blocks?.length) return;
    pushCustomReport({
      ...customReport,
      blocks: customReport.blocks.filter((_, blockIndex) => blockIndex !== index),
    });
  }, [customReport, pushCustomReport]);

  const onUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (!stack.length) return stack;
      const previous = stack[stack.length - 1];
      setCustomReport((current) => {
        if (current) setRedoStack((redo) => [...redo, cloneReport(current)].slice(-30));
        return previous;
      });
      return stack.slice(0, -1);
    });
  }, []);

  const onRedo = useCallback(() => {
    setRedoStack((stack) => {
      if (!stack.length) return stack;
      const next = stack[stack.length - 1];
      setCustomReport((current) => {
        if (current) setUndoStack((undo) => [...undo, cloneReport(current)].slice(-30));
        return next;
      });
      return stack.slice(0, -1);
    });
  }, []);

  const performExport = useCallback(async (fmt, csvOptions) => {
    if (!displayReport) return;
    try {
      await downloadReport(fmt, displayReport, {
        filenameBase: displayReport.title,
        author: authorInfo,
        theme: themeId === 'plain' ? null : { id: themeId },
        csvOptions,
      });
    } catch (error) {
      console.error('Exporting the report failed', error);
      modal.alert(t('reports.ui.exportFailed'));
    }
  }, [displayReport, authorInfo, modal, t, themeId]);

  const onExport = useCallback((fmt) => {
    setSheet(fmt === 'csv' ? 'csv' : null);
    if (fmt !== 'csv') performExport(fmt);
  }, [performExport]);

  const onSpeak = useCallback(() => {
    if (!speechSupported) return;
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    const text = reportToSpeech(displayReport);
    if (!text) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    synth.cancel();
    synth.speak(utterance);
    setSpeaking(true);
  }, [displayReport, speaking, speechSupported]);

  if (loading) return <div className="p-6 text-sm text-muted-foreground">{t('common.loading')}</div>;
  if (empty) return <NoDataYet />;
  if (!openId) {
    return (
      <>
        <ReportCatalogue saved={savedList} onOpen={openReport} onOpenSaved={onApplySaved} onRename={onRename} onDelete={onDelete} />
        {dirtyDecision ? <UnsavedReportSheet onChoose={onDirtyChoice} /> : null}
      </>
    );
  }

  const defaults = defaultOptionsForBuilder(builder);
  const changed = Object.keys(options).filter((key) => options[key] !== defaults[key]).length + Number(reportLanguage !== REPORT_LANGUAGE_APP);
  const resetOptions = () => {
    setOptions(defaults);
    setReportLanguage(REPORT_LANGUAGE_APP);
  };
  const number = (key, value, { min, max, fallback, label }) => (
    <label key={key}>
      <span>{label}</span>
      <Input
        type="number"
        min={min}
        max={max}
        value={value}
        onChange={(event) => updateOption(key, Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Number(event.target.value) || fallback)))}
      />
    </label>
  );

  const subjectPickers = (
    <>
      {needsSubject ? (
        <div className="min-w-0 flex-1 md:max-w-64">
          {builder.subjectType === 'Story' ? (
            <Select
              value={targetId || ''}
              onChange={setTargetId}
              placeholder={t('reports.selectStory')}
              ariaLabel={t('reports.subjects.story')}
              options={stories.map((item) => ({ value: item.recordName, label: item.label }))}
            />
          ) : (
            <PersonPicker
              persons={persons}
              value={targetId}
              ariaLabel={reportSubjectLabel(t, builder.subjectLabel) || t('reports.ui.subject')}
              onChange={(id) => { setTargetId(id); setActivePerson(id); }}
            />
          )}
        </div>
      ) : null}
      {needsSecondSubject ? (
        <div className="min-w-0 flex-1 md:max-w-64">
          <PersonPicker
            persons={persons}
            value={secondTargetId}
            ariaLabel={reportSubjectLabel(t, builder.secondSubjectLabel) || t('reports.ui.secondSubject')}
            onChange={setSecondTargetId}
          />
        </div>
      ) : null}
    </>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={selectedBuilderLabel}
        actions={customizing ? (
          <>
            <Button size="md" className="w-11 px-0" onClick={onUndo} disabled={undoStack.length === 0} aria-label={t('reports.ui.undo')} title={t('reports.ui.undo')}><Undo2 size={16} /></Button>
            <Button size="md" className="w-11 px-0" onClick={onRedo} disabled={redoStack.length === 0} aria-label={t('reports.ui.redo')} title={t('reports.ui.redo')}><Redo2 size={16} /></Button>
            <Button size="md" onClick={discardCustomize}>{t('common.cancel')}</Button>
            <Button size="md" variant="primary" onClick={finishCustomize}>{t('books.closeSetup')}</Button>
          </>
        ) : (
          <>
            <ToolbarOverflow label={t('changeLogPage.more')} size="md">
              {({ close }) => (
                <>
                  {currentSavedId ? (
                    <MenuItem icon={Save} disabled={!dirty} onClick={() => { close(); saveCurrent(false); }}>{t('reports.dirty.save')}</MenuItem>
                  ) : null}
                  <MenuItem icon={SaveAll} onClick={() => { close(); saveCurrent(true); }}>{currentSavedId ? t('reports.ui.saveAsNew') : t('reports.ui.saveReport')}</MenuItem>
                  <MenuItem icon={BookPlus} onClick={() => { close(); setBookSectionName(selectedBuilderLabel); setSheet('book'); }}>{t('reports.ui.addToBook')}</MenuItem>
                  <MenuItem icon={FileCog} onClick={() => { close(); setSheet('pages'); }}>{t('books.pageSetup')}</MenuItem>
                  <MenuItem icon={Pencil} onClick={() => { close(); beginCustomize(); }}>{t('reports.ui.editReport')}</MenuItem>
                  {speechSupported ? (
                    <MenuItem icon={speaking ? Square : Volume2} onClick={() => { close(); onSpeak(); }}>{speaking ? t('reports.ui.stopSpeaking') : t('reports.ui.readAloud')}</MenuItem>
                  ) : null}
                  <MenuRow label={t('reports.preview.zoom')}>
                    <Select
                      value={String(previewZoom)}
                      onChange={(value) => setPreviewZoom(value === 'fit' ? 'fit' : Number(value))}
                      ariaLabel={t('reports.preview.zoom')}
                      className="w-32"
                      options={[
                        { value: 'fit', label: t('reports.preview.fitWidth') },
                        ...[0.5, 0.75, 1, 1.25, 1.5, 2].map((value) => ({ value: String(value), label: `${formatInteger(value * 100, localization)}%` })),
                      ]}
                    />
                  </MenuRow>
                </>
              )}
            </ToolbarOverflow>
            <Button size="md" variant="primary" disabled={!displayReport || reportLoading} onClick={() => setSheet('export')}>{t('reports.export')}</Button>
          </>
        )}
      >
        <Button size="md" variant="ghost" className="max-md:-ms-2 max-md:w-10 max-md:px-0" onClick={closeReport} aria-label={t('reports.ui.allReports')} title={t('reports.ui.allReports')}>
          <ChevronLeft size={18} aria-hidden="true" className="rtl:rotate-180" />
          <span className="max-md:sr-only">{t('reports.ui.allReports')}</span>
        </Button>
        {customizing ? <span className="text-sm text-muted-foreground">{t('reports.ui.editHint')}</span> : (
          <>
            {needsSecondSubject ? null : subjectPickers}
            <FiltersMenu label={t('reports.ui.options')} activeCount={changed} onReset={resetOptions}>
              {usesGenerations ? number('generations', generationValue, { min: 2, max: 10, fallback: builder.defaultOptions.generations || 5, label: t('reports.generations') }) : null}
              {valueOptions.map((option) => {
                const label = reportOptionLabel(t, option);
                const current = options[option.key] ?? option.default;
                if (option.type === 'number') return number(option.key, current, { min: option.min, max: option.max, fallback: option.default, label });
                if (option.type === 'select') {
                  return (
                    <label key={option.key}>
                      <span>{label}</span>
                      <Select
                        value={current}
                        ariaLabel={label}
                        onChange={(next) => updateOption(option.key, next)}
                        options={option.choices.map(([value, text]) => ({ value, label: t(`reports.optionChoices.${option.key}.${value}`, { defaultValue: text }) }))}
                      />
                    </label>
                  );
                }
                return (
                  <label key={option.key}>
                    <span>{label}</span>
                    <Input
                      value={current || ''}
                      placeholder={option.placeholder ? t(`reports.optionPlaceholders.${option.key}`, { defaultValue: option.placeholder }) : ''}
                      onChange={(event) => updateOption(option.key, event.target.value)}
                    />
                  </label>
                );
              })}
              <fieldset>
                <legend className="text-xs text-muted-foreground">{t('reports.ui.contentOptions')}</legend>
                <OptionCheckbox label={t('reports.title')} checked={options.includeHeader !== false} onChange={(value) => updateOption('includeHeader', value)} />
                {toggleOptions.map((option) => (
                  <OptionCheckbox
                    key={option.key}
                    label={reportOptionCheckbox(t, option)}
                    checked={(options[option.key] ?? option.default) !== false}
                    onChange={(value) => updateOption(option.key, value)}
                  />
                ))}
              </fieldset>
              <label>
                <span>{t('reports.presentation.language')}</span>
                <Select
                  value={reportLanguage}
                  onChange={(value) => setReportLanguage(normalizeReportLanguage(value))}
                  ariaLabel={t('reports.presentation.language')}
                  options={[
                    { value: REPORT_LANGUAGE_APP, label: t('reports.presentation.appLanguage') },
                    ...SUPPORTED_LOCALES.map((entry) => ({ value: entry.value, label: entry.nativeLabel })),
                  ]}
                />
              </label>
            </FiltersMenu>
          </>
        )}
      </PageHeader>
      {needsSecondSubject && !customizing ? <div className="flex gap-2 px-4 pb-2 md:px-6">{subjectPickers}</div> : null}

      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6" aria-busy={reportLoading}>
        {generationError ? <p role="alert" className="mb-3 rounded-xl bg-card p-4 text-sm text-destructive-text">{t('reports.errors.generation')}</p> : null}
        {reportLoading && !displayReport ? <p className="p-4 text-sm text-muted-foreground">{t('common.loading')}</p> : null}
        {displayReport ? (
          <ReportPreview
            report={displayReport}
            zoom={previewZoom}
            pageBreakLabel={t('reports.preview.pageBreak')}
            onDeleteBlock={customizing ? deleteCustomBlock : undefined}
          />
        ) : null}
        {!displayReport && !reportLoading && !generationError ? (
          <p className="p-4 text-sm text-muted-foreground">{builder.subjectType === 'Story' && !stories.length ? t('reports.ui.noStories') : t('reports.preview.empty')}</p>
        ) : null}
      </div>

      {sheet === 'pages' ? (
        <ReportPageSetupSheet
          pageStyle={pageStyle}
          onPageStyle={setPageStyle}
          themeId={themeId}
          onTheme={setThemeId}
          hasTables={reportContainsTables(displayReport)}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {sheet === 'export' ? (
        <ExportSheet
          title={t('reports.ui.exportTitle')}
          onPick={onExport}
          onClose={() => setSheet(null)}
          formats={exportFormatChoices(t)}
        />
      ) : null}
      {sheet === 'csv' ? (
        <CSVExportSheet
          onCancel={() => setSheet(null)}
          onExport={(csvOptions) => {
            setSheet(null);
            performExport('csv', csvOptions);
          }}
        />
      ) : null}
      {sheet === 'book' ? (
        <Sheet
          title={t('reports.ui.addToBook')}
          ariaLabel={t('reports.ui.addToBook')}
          bodyClassName="p-4 space-y-4"
          footer={(
            <>
              <Button size="md" onClick={() => setSheet(null)}>{t('common.cancel')}</Button>
              <Button size="md" variant="primary" onClick={onAddToBook}>{t('common.add')}</Button>
            </>
          )}
        >
          <div>
            <div className="mb-1 text-sm">{t('reports.ui.book')}</div>
            <Select
              value={bookTargetId}
              onChange={setBookTargetId}
              ariaLabel={t('reports.ui.book')}
              options={[
                { value: '', label: t('books.newBook') },
                ...savedBooks.map((book) => ({ value: book.id, label: book.title || t('reports.book.untitled') })),
              ]}
            />
          </div>
          <label className="block text-sm">
            {t('reports.ui.sectionName')}
            <Input className="mt-1" value={bookSectionName} onChange={(event) => setBookSectionName(event.target.value)} />
          </label>
        </Sheet>
      ) : null}
      {dirtyDecision ? <UnsavedReportSheet onChoose={onDirtyChoice} /> : null}
    </div>
  );
}

function OptionCheckbox({ label, checked, onChange }) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm max-md:min-h-11">
      <input type="checkbox" className="shrink-0" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="min-w-0">{label}</span>
    </label>
  );
}

function getSubjectItemsForBuilder(builder, { persons, stories }) {
  if (builder?.needsSubject === false) return [];
  if (builder?.subjectType === 'Story') return stories;
  return persons;
}

async function listAllStories(t) {
  const { records } = await getAppDataClient().records.query('Story', { limit: 100000 });
  return records
    .map((record) => storySubject(record, t))
    .filter(Boolean)
    .sort((a, b) => compareStrings(a.label, b.label));
}

function reportToSpeech(report) {
  if (!report?.blocks?.length) return '';
  const lines = [];
  if (report.title) lines.push(report.title);
  for (const block of report.blocks) {
    switch (block.kind) {
      case 'title':
        if (block.text) lines.push(block.text);
        break;
      case 'paragraph':
        if (block.text) lines.push(block.text);
        break;
      case 'list':
        for (const item of block.items || []) if (item) lines.push(item);
        break;
      case 'table':
        for (const row of block.rows || []) {
          const cells = row.filter((c) => c != null && String(c).trim());
          if (cells.length) lines.push(cells.join(', '));
        }
        break;
      default:
        break;
    }
  }
  return lines.join('. ').slice(0, 32000);
}

function cloneReport(report) {
  return {
    ...report,
    blocks: (report?.blocks || []).map((block) => ({ ...block })),
    pageStyle: report?.pageStyle ? { ...report.pageStyle } : report?.pageStyle,
  };
}

function storySubject(record, t) {
  if (!record) return null;
  return {
    recordName: record.recordName,
    label: readField(record, ['title', 'name'], record.recordName || t('reports.subjects.story')),
  };
}

export default ReportsApp;
