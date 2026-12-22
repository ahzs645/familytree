/**
 * The charts page. Without a chart in the address it is a gallery of every
 * type; with one (`type`, `document`, `template` or `imported`) it is the
 * chart, one toolbar, and one panel at a time beside it.
 *
 * State lives in the hooks under ./hooks/; this file wires them together and
 * hands drawing to ChartStage.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Download, FileText, FolderOpen, LayoutGrid, PencilLine, SlidersHorizontal, Users, UsersRound } from 'lucide-react';
import { useActivePerson } from '../../contexts/ActivePersonContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { useTheme } from '../../contexts/ThemeContext.jsx';
import { chartsUseDark } from '../../lib/appPreferences.js';
import { useRecords } from '../../lib/data/useRecords.js';
import { formatInteger, matchesSearchText } from '../../lib/i18n.js';
import { colorForCompleteness } from '../../lib/researchCompleteness.js';
import { familySummary } from '../../models/index.js';
import { FamilyPicker } from '../editors/FamilyPickerSheet.jsx';
import { RelativesSelectionSheet } from '../editors/RelativesSelectionSheet.jsx';
import { NoDataYet } from '../NoDataYet.jsx';
import { PageSetupSheet } from '../PageSetupSheet.jsx';
import { Button } from '../ui/Button.jsx';
import { EmptyState } from '../ui/EmptyState.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { PopoverDivider, PopoverHeading, PopoverItem, PopoverMenu } from '../ui/PopoverMenu.jsx';
import { CHART_GROUPS, CHART_TYPES, chartTypeInfo, mirrorsChart, opensChart, rememberChartType } from './chartCatalog.js';
import { ChartContentProvider } from './ChartContentContext.jsx';
import { ChartGallery } from './ChartGallery.jsx';
import { ChartSelectionProvider } from './ChartSelectionContext.jsx';
import { ChartStage } from './ChartStage.jsx';
import { chartColorForPerson } from './coloring.js';
import { useChartData } from './hooks/useChartData.js';
import { useChartDocument } from './hooks/useChartDocument.js';
import { useChartDocumentIO } from './hooks/useChartDocumentIO.js';
import { useChartLibrary } from './hooks/useChartLibrary.js';
import { useChartsBootstrap } from './hooks/useChartsBootstrap.js';
import { useChartSelection } from './hooks/useChartSelection.js';
import { useChartSharing } from './hooks/useChartSharing.js';
import { useChartTheming } from './hooks/useChartTheming.js';
import { useExportSettings } from './hooks/useExportSettings.js';
import { usePageSetup } from './hooks/usePageSetup.js';
import { useRelationshipPaths } from './hooks/useRelationshipPaths.js';
import { useVirtualTreeOptions } from './hooks/useVirtualTreeOptions.js';
import { ChartDrawPanel } from './parts/ChartDrawPanel.jsx';
import { isAncestorChartEmpty } from './parts/chartEmptyRules.js';
import { ChartExportPanel } from './parts/ChartExportPanel.jsx';
import { ChartOptionsPanel } from './parts/ChartOptionsPanel.jsx';
import { ChartPagePanel } from './parts/ChartPagePanel.jsx';
import { ChartPersonBrowser } from './parts/ChartPersonBrowser.jsx';
import { ChartSavedPanel } from './parts/ChartSavedPanel.jsx';
import { ChartShareQrDialog } from './parts/ChartShareQrDialog.jsx';
import { GenerationFields } from './parts/GenerationFields.jsx';
import { PersonPicker } from './PersonPicker.jsx';
import { PersonSidePanel } from './PersonSidePanel.jsx';
import { getTheme } from './theme.js';
import { useChartObjectCommands } from './useChartObjectCommands.js';

const setterName = (key) => `set${key[0].toUpperCase()}${key.slice(1)}`;

export function ChartsApp() {
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();
  if (opensChart(searchParams)) return <ChartEditor />;
  const person = searchParams.get('person');
  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.charts')} />
      <div className="min-h-0 flex-1">
        <ChartGallery hrefFor={(type) => `/charts?${new URLSearchParams({ type, ...(person ? { person } : {}) })}`} />
      </div>
    </div>
  );
}

function ChartEditor() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { recordName: sharedRootId, setActivePerson } = useActivePerson();
  const { theme: appTheme } = useTheme();
  const { records: familyRecords } = useRecords('Family');

  const selection = useChartSelection(searchParams, sharedRootId);
  const { rootId, setRootId, secondId, setSecondId, chartType, setChartType, generations, chartClickAction, ancestorConfig, fanConfig } = selection;
  const theming = useChartTheming();
  const { coloringMode, completenessColorMode, completenessRowsByPerson, chartContent, chartPhotos } = theming;
  const virtualOptions = useVirtualTreeOptions();
  const chartDoc = useChartDocument();
  const exportState = useExportSettings();
  const pageSetup = usePageSetup();
  const relationship = useRelationshipPaths();
  const overlayCommands = useChartObjectCommands([]);
  const { overlays, objectStyles, connectionStyles, selectedOverlayId, selectedObject } = overlayCommands;

  // One panel at a time: options | page | saved | draw | export | people | person.
  const [panel, setPanel] = useState(null);
  const [panelPersonId, setPanelPersonId] = useState(null);
  const [relativePickerOpen, setRelativePickerOpen] = useState(false);
  const [browser, setBrowser] = useState({ query: '', group: 'lastName', onlyBookmarked: false });
  const [chartSpacing, setChartSpacing] = useState({ horizontal: 24, vertical: 110, branch: 44 });
  const [showKinships, setShowKinships] = useState(false);
  const [collapseDuplicates, setCollapseDuplicates] = useState(true);
  // On by default: the chart data already leaves out records marked private.
  const [hidePrivateChartInfo, setHidePrivateChartInfo] = useState(true);
  const chartCanvasRef = useRef(null);
  const closePanel = useCallback(() => setPanel(null), []);
  const togglePanel = (id) => setPanel((current) => (current === id ? null : id));

  const type = chartTypeInfo(chartType);
  const { needsSecond } = type;
  const theme = getTheme(theming.themeId, chartsUseDark(appTheme));
  const chartPage = {
    title: pageSetup.chartTitle,
    note: pageSetup.chartNote,
    size: pageSetup.pageSize,
    paperSize: pageSetup.pageSize,
    orientation: pageSetup.pageOrientation,
    backgroundColor: pageSetup.chartBackground || theme.background,
    margins: pageSetup.pageMargins,
    printMargins: pageSetup.pagePrintMargins,
    overlap: pageSetup.pageOverlap,
    cutMarks: pageSetup.pageCutMarks,
    printPageNumbers: pageSetup.pagePrintPageNumbers,
    spreadPages: pageSetup.pageSpread,
    omitEmptyPages: pageSetup.pageOmitEmptyPages,
    watermark: pageSetup.pageWatermark,
  };

  const documentIO = useChartDocumentIO({
    selection, theming, virtualOptions, pageSetup, exportSettings: exportState, relationship, overlayCommands, chartDoc, setActivePerson,
  });
  const library = useChartLibrary({ selection, theming, pageSetup, chartDoc, overlayCommands, documentIO });
  const sharing = useChartSharing({
    rootId,
    chartTitle: pageSetup.chartTitle,
    currentDocumentId: chartDoc.currentDocumentId,
    currentDocumentName: chartDoc.currentDocumentName,
    currentDocumentState: documentIO.currentDocumentState,
  });
  const { persons, privateIds, loading, empty } = useChartsBootstrap({
    searchParams,
    rootId,
    setRootId,
    setActivePerson,
    setCompletenessRowsByPerson: theming.setCompletenessRowsByPerson,
    setTemplates: library.setTemplates,
    setDocuments: library.setDocuments,
    applyDocumentState: documentIO.applyDocumentState,
  });
  const data = useChartData({
    selection,
    needsSecond,
    relationship,
    virtualOptions,
    persons,
    privateIds,
    hidePrivateChartInfo,
    showPortraits: chartContent.showPortraits || Object.values(objectStyles).some((style) => style?.showPhoto === true),
    setChartPhotos: theming.setChartPhotos,
  });
  const { ancestorTree, chartPersons, generationIndex } = data;

  useEffect(() => {
    if (loading) return;
    const next = new URLSearchParams(searchParams);
    // Kept even for the first type: an address without one is the gallery.
    next.set('type', chartType);
    setOrDelete(next, 'person', rootId);
    setOrDelete(next, 'second', needsSecond ? secondId : null);
    setOrDelete(next, 'gen', generations === 5 ? null : String(generations));
    setOrDelete(next, 'click', chartClickAction === 'panel' ? null : chartClickAction);
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true });
  }, [chartClickAction, chartType, generations, loading, needsSecond, rootId, searchParams, secondId, setSearchParams]);

  useEffect(() => { rememberChartType(chartType); }, [chartType]);

  const drawFor = useCallback((id) => {
    if (!id) return;
    setRootId(id);
    setActivePerson(id);
  }, [setActivePerson, setRootId]);

  const openPerson = useCallback((person) => {
    if (!person?.recordName) return;
    setPanelPersonId(person.recordName);
    setPanel('person');
  }, []);

  const pressPerson = useCallback((person) => {
    if (chartClickAction === 'reroot') drawFor(person?.recordName);
    else openPerson(person);
  }, [chartClickAction, drawFor, openPerson]);

  // The drawings mark what was pressed as selected. A line opens its settings;
  // a person does what the chart is set to do with people.
  const onSelectChartObject = useCallback((object) => {
    overlayCommands.selectObject(object);
    if (!object?.id) return;
    if (object.kind === 'person') pressPerson({ recordName: object.personId || object.id });
    else setPanel('draw');
  }, [overlayCommands.selectObject, pressPerson]);

  const colorForPerson = useCallback((person) => {
    if (!person?.recordName) return null;
    const chosen = chartColorForPerson(coloringMode, person, generationIndex);
    if (chosen) return chosen;
    if (completenessColorMode === 'gender') return null;
    return colorForCompleteness(completenessRowsByPerson.get(person.recordName), completenessColorMode);
  }, [coloringMode, generationIndex, completenessColorMode, completenessRowsByPerson]);

  const { setOverlaysCommit, setOverlaysPreview, selectOverlay } = overlayCommands;
  const overlayChartProps = useMemo(() => ({
    onOverlaysChange: (next, meta = {}) => {
      if (meta.finalize) setOverlaysCommit(next, { selectedId: selectedOverlayId });
      else setOverlaysPreview(next);
    },
    onOverlaysPreview: setOverlaysPreview,
    onOverlaysCommit: setOverlaysCommit,
    selectedOverlayId,
    onSelectOverlay: (id) => {
      selectOverlay(id);
      if (id) setPanel('draw');
    },
    filename: pageSetup.chartTitle || 'chart',
    exportSettings: {
      format: exportState.exportFormat,
      scale: exportState.exportScale,
      includeBackground: exportState.exportIncludeBackground,
      jpegQuality: exportState.exportJpegQuality,
      fileNameTemplate: exportState.exportFileNameTemplate,
    },
  }), [
    setOverlaysCommit, setOverlaysPreview, selectedOverlayId, selectOverlay, pageSetup.chartTitle, exportState.exportFormat,
    exportState.exportScale, exportState.exportIncludeBackground, exportState.exportJpegQuality, exportState.exportFileNameTemplate,
  ]);

  const addText = async () => {
    const text = await modal.prompt(t('chartDraw.textPrompt'), '', { title: t('chartDraw.textTitle') });
    if (text) overlayCommands.addText({ text, x: 96, y: 120, fontSize: 20, color: theme.text });
  };
  const addLine = () => overlayCommands.addLine({ x1: 120, y1: 160, x2: 300, y2: 160, strokeWidth: 3, color: theme.connector });
  const addImage = async () => {
    const href = await modal.prompt(t('chartDraw.imagePrompt'), '', { title: t('chartDraw.imageTitle'), placeholder: 'https://' });
    if (href) overlayCommands.addImage(href, { x: 120, y: 140, width: 180, height: 120 });
  };
  const updateOverlay = (id, next) => {
    if (id) setOverlaysCommit(overlays.map((overlay) => (overlay?.id === id ? { ...overlay, ...next } : overlay)), { selectedId: id });
  };

  const pictureFormat = exportState.exportFormat === 'jpeg' ? 'JPEG' : 'PNG';
  const exportFormats = [['pdf', 'PDF'], ['picture', pictureFormat], ['svg', 'SVG']];
  const exportAs = (id) => {
    const canvas = chartCanvasRef.current;
    if (id === 'pdf') canvas?.exportPdf?.();
    else if (id === 'svg') canvas?.exportSvg?.();
    else canvas?.exportPng?.();
  };
  // The tree in space is not a drawing that can be written to a page.
  const canExport = !(chartType === 'virtual' && virtualOptions.virtualViewMode === '3d');

  const openGallery = async () => {
    const hasWork = chartDoc.isDirty && (chartDoc.currentDocumentId || overlays.length);
    if (hasWork && !(await documentIO.confirmDiscardIfDirty())) return;
    navigate(rootId ? `/charts?person=${encodeURIComponent(rootId)}` : '/charts');
  };

  const browserRows = useMemo(() => {
    const query = browser.query.trim();
    const sortKey = (person) => (browser.group === 'firstName' ? person.firstName : person.lastName) || person.fullName || '';
    return chartPersons
      .filter((person) => !browser.onlyBookmarked || person.bookmarked)
      .filter((person) => !query || matchesSearchText(String(person.fullName || `${person.firstName || ''} ${person.lastName || ''}`), query))
      .sort((a, b) => (browser.group === 'birth'
        ? (a.birthYear || 99999) - (b.birthYear || 99999)
        : sortKey(a).localeCompare(sortKey(b), localization.locale)));
  }, [browser, chartPersons, localization.locale]);
  const selectedFamilyId = useMemo(() => familyRecords.find((record) => {
    const summary = familySummary(record);
    return summary?.manRecordName === rootId || summary?.womanRecordName === rootId;
  })?.recordName || '', [familyRecords, rootId]);

  if (loading) return <div className="flex h-full items-center justify-center text-sm text-muted-foreground">{t('charts.loading')}</div>;
  if (empty) return <NoDataYet />;

  const depths = type.generations.map(([key, label, min, max]) => ({
    key, label: t(`charts.${label}`), min, max, value: selection[key], onChange: selection[setterName(key)],
  }));
  const exportItems = (close) => (
    <>
      {exportFormats.map(([id, label]) => (
        <PopoverItem key={id} icon={Download} onClick={() => { close(); exportAs(id); }}>{t('charts.exportAs', { format: label })}</PopoverItem>
      ))}
      <PopoverItem icon={SlidersHorizontal} onClick={() => { close(); setPanel('export'); }}>{t('charts.exportSettings')}</PopoverItem>
    </>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('nav.charts')}
        className="flex-nowrap max-lg:flex-wrap"
        actions={(
          <>
            <Button size="sm" aria-pressed={panel === 'options'} className={`max-md:hidden ${panel === 'options' ? 'bg-selected text-interactive' : ''}`} onClick={() => togglePanel('options')}>
              <SlidersHorizontal size={15} aria-hidden="true" />
              {t('chartOptions.title')}
            </Button>
            {canExport ? (
              <PopoverMenu label={t('common.export')} className="max-md:hidden" trigger={<><Download size={15} aria-hidden="true" />{t('common.export')}</>}>
                {({ close }) => exportItems(close)}
              </PopoverMenu>
            ) : null}
            <PopoverMenu label={t('charts.more')} variant="ghost">
              {({ close }) => {
                const open = (id) => () => { close(); setPanel(id); };
                return (
                  <>
                    <div className="md:hidden">
                      <PopoverItem icon={SlidersHorizontal} onClick={open('options')}>{t('chartOptions.title')}</PopoverItem>
                    </div>
                    <PopoverItem icon={FolderOpen} onClick={open('saved')}>{t('charts.savedPanel')}</PopoverItem>
                    <PopoverItem icon={FileText} onClick={open('page')}>{t('charts.pagePanel')}</PopoverItem>
                    <PopoverItem icon={PencilLine} onClick={open('draw')}>{t('charts.drawPanel')}</PopoverItem>
                    <PopoverDivider />
                    <PopoverItem icon={Users} onClick={open('people')}>{t('charts.browsePeople')}</PopoverItem>
                    <PopoverItem icon={UsersRound} onClick={() => { close(); setRelativePickerOpen(true); }}>{t('relativeSelection.chartButton')}</PopoverItem>
                    {canExport ? <div className="md:hidden"><PopoverDivider />{exportItems(close)}</div> : null}
                  </>
                );
              }}
            </PopoverMenu>
          </>
        )}
      >
        <PopoverMenu
          label={t('charts.changeType')}
          align="start"
          chevron
          className="max-w-44 max-md:max-w-32"
          trigger={<span className="truncate font-medium">{t(`charts.chartType.${type.id}`)}</span>}
        >
          {({ close }) => (
            <>
              <PopoverItem icon={LayoutGrid} onClick={() => { close(); openGallery(); }}>{t('charts.allCharts')}</PopoverItem>
              {CHART_GROUPS.map((group) => (
                <React.Fragment key={group}>
                  <PopoverHeading>{t(`charts.group.${group}`)}</PopoverHeading>
                  {CHART_TYPES.filter((item) => item.group === group).map((item) => (
                    <PopoverItem key={item.id} checked={item.id === type.id} onClick={() => { close(); setChartType(item.id); }}>
                      {t(`charts.chartType.${item.id}`)}
                    </PopoverItem>
                  ))}
                </React.Fragment>
              ))}
            </>
          )}
        </PopoverMenu>
        {type.everyone ? null : (
          <PersonPicker persons={chartPersons} value={rootId} onChange={drawFor} ariaLabel={t('charts.person')} className="w-56 max-md:w-auto max-md:max-w-none max-md:flex-1" triggerClassName="h-9 max-md:h-10" />
        )}
        {chartType === 'family-chart' ? (
          <div className="w-56 max-md:hidden">
            <FamilyPicker
              value={selectedFamilyId}
              families={familyRecords}
              persons={chartPersons}
              ariaLabel={t('familyPicker.family')}
              onChange={(_familyId, family) => family?.primaryPersonRecordName && drawFor(family.primaryPersonRecordName)}
            />
          </div>
        ) : null}
        {needsSecond ? (
          <PersonPicker
            persons={chartPersons}
            value={secondId}
            onChange={setSecondId}
            ariaLabel={t('charts.secondPerson')}
            placeholder={t('charts.secondPerson')}
            className="w-56 max-md:w-full max-md:max-w-none"
            triggerClassName="h-9 max-md:h-10"
          />
        ) : null}
        {depths.length ? (
          <PopoverMenu
            label={t('charts.generationsLabel')}
            align="start"
            chevron
            className="max-md:hidden"
            panelClassName="w-64 p-4"
            trigger={(
              <>
                {t('charts.generationsLabel')}
                {depths.length === 1 ? <span className="tabular-nums text-muted-foreground">{formatInteger(depths[0].value, localization)}</span> : null}
              </>
            )}
          >
            <GenerationFields depths={depths} />
          </PopoverMenu>
        ) : null}
      </PageHeader>

      <ChartSelectionProvider
        openPerson={(person) => drawFor(person?.recordName)}
        selectedObject={selectedObject}
        selectObject={onSelectChartObject}
        objectStyles={objectStyles}
        connectionStyles={connectionStyles}
      >
        <ChartContentProvider content={chartContent} photosById={chartPhotos}>
          <div className="relative flex min-h-0 min-w-0 flex-1">
            {isAncestorChartEmpty(chartType, ancestorTree, fanConfig) ? (
              // Without this, someone with no recorded ancestors got a lattice
              // of thirty empty boxes.
              <div className="min-w-0 flex-1 overflow-auto">
                <EmptyState
                  icon={Users}
                  title={t('charts.noAncestors.title')}
                  description={t('charts.noAncestors.description')}
                  action={{
                    label: t('charts.noAncestors.addParents'),
                    onClick: () => rootId && navigate(`/person/${encodeURIComponent(rootId)}?addRelative=existingParent`),
                  }}
                  secondaryAction={{ label: t('charts.noAncestors.showDescendants'), onClick: () => setChartType('descendant') }}
                />
              </div>
            ) : (
              <ChartStage
                chartCanvasRef={chartCanvasRef}
                theme={theme}
                chartPage={chartPage}
                overlays={overlays}
                colorForPerson={colorForPerson}
                overlayChartProps={overlayChartProps}
                onPersonClick={pressPerson}
                openPersonInPanel={openPerson}
                onEditPerson={(person) => person?.recordName && navigate(`/person/${encodeURIComponent(person.recordName)}?edit=1`)}
                selection={selection}
                data={data}
                compact={Boolean(ancestorConfig.compact)}
                mirrored={mirrorsChart(ancestorConfig, localization)}
                relationshipPaths={relationship.relationshipPaths}
                chartSpacing={chartSpacing}
                showKinships={showKinships}
                collapseDuplicates={collapseDuplicates}
                isReadOnly={chartDoc.isReadOnly}
                virtualOptions={virtualOptions}
              />
            )}

            {panel === 'options' ? (
              <ChartOptionsPanel
                onClose={closePanel}
                depths={depths}
                selection={selection}
                theming={theming}
                virtualOptions={virtualOptions}
                relationship={relationship}
                spacing={chartSpacing}
                onSpacingChange={setChartSpacing}
                showKinships={showKinships}
                onShowKinshipsChange={setShowKinships}
                collapseDuplicates={collapseDuplicates}
                onCollapseDuplicatesChange={setCollapseDuplicates}
                hidePrivateChartInfo={hidePrivateChartInfo}
                onHidePrivateChartInfoChange={setHidePrivateChartInfo}
              />
            ) : null}
            {panel === 'saved' ? <ChartSavedPanel onClose={closePanel} library={library} sharing={sharing} document={chartDoc} rootId={rootId} /> : null}
            {panel === 'page' ? <ChartPagePanel onClose={closePanel} pageSetup={pageSetup} /> : null}
            {panel === 'export' ? <ChartExportPanel onClose={closePanel} settings={exportState} formats={exportFormats} onExport={exportAs} /> : null}
            {panel === 'draw' ? (
              <ChartDrawPanel
                onClose={closePanel}
                commands={overlayCommands}
                isReadOnly={chartDoc.isReadOnly}
                pageSize={pageSetup.pageSize}
                pageOrientation={pageSetup.pageOrientation}
                onAddText={addText}
                onAddLine={addLine}
                onAddImage={addImage}
                onMoveAway={() => overlayCommands.moveAwayFromPageCuts(chartPage, chartCanvasRef.current?.measurePageBreakObjects?.())}
                onUpdateOverlay={updateOverlay}
              />
            ) : null}
            {panel === 'people' ? (
              <ChartPersonBrowser
                persons={browserRows}
                rootId={rootId}
                query={browser.query}
                onQueryChange={(query) => setBrowser((current) => ({ ...current, query }))}
                group={browser.group}
                onGroupChange={(group) => setBrowser((current) => ({ ...current, group }))}
                onlyBookmarked={browser.onlyBookmarked}
                onOnlyBookmarkedChange={(onlyBookmarked) => setBrowser((current) => ({ ...current, onlyBookmarked }))}
                onPick={openPerson}
                onClose={closePanel}
              />
            ) : null}
            {panel === 'person' && panelPersonId ? (
              <PersonSidePanel
                recordName={panelPersonId}
                isRoot={panelPersonId === rootId}
                onClose={closePanel}
                onSelect={openPerson}
                onDrawFor={drawFor}
                onStyle={selectedObject?.kind === 'person' && !chartDoc.isReadOnly ? () => setPanel('draw') : null}
              />
            ) : null}
          </div>
        </ChartContentProvider>
      </ChartSelectionProvider>

      <ChartShareQrDialog qrShare={sharing.qrShare} onClose={() => sharing.setQrShare(null)} />
      {pageSetup.pageSetupSheetOpen ? <PageSheet pageSetup={pageSetup} exportState={exportState} /> : null}
      <RelativesSelectionSheet
        open={relativePickerOpen}
        onClose={() => setRelativePickerOpen(false)}
        persons={chartPersons}
        initialPersonId={rootId}
        onApply={(_ids, chosen) => {
          drawFor(chosen.personId);
          if (chosen.relationSet === 'ancestors') setChartType('ancestor');
          if (chosen.relationSet === 'descendants') setChartType('descendant');
        }}
      />
    </div>
  );
}

function PageSheet({ pageSetup, exportState }) {
  const { t } = useTranslation();
  const close = () => pageSetup.setPageSetupSheetOpen(false);
  return (
    <PageSetupSheet
      title={t('charts.pageSetup.title')}
      pageSetup={{
        paperSize: pageSetup.pageSize,
        orientation: pageSetup.pageOrientation,
        margins: pageSetup.pageMargins,
        printMargins: pageSetup.pagePrintMargins,
        overlap: pageSetup.pageOverlap,
        cutMarks: pageSetup.pageCutMarks,
        printPageNumbers: pageSetup.pagePrintPageNumbers,
        spreadPages: pageSetup.pageSpread,
        omitEmptyPages: pageSetup.pageOmitEmptyPages,
        watermark: pageSetup.pageWatermark,
        backgroundColor: pageSetup.chartBackground,
      }}
      exportSettings={{
        format: exportState.exportFormat,
        scale: exportState.exportScale,
        jpegQuality: exportState.exportJpegQuality,
        includeBackground: exportState.exportIncludeBackground,
      }}
      onCancel={close}
      onApply={(page, exported) => {
        pageSetup.setPageSize(page.paperSize || 'letter');
        pageSetup.setPageOrientation(page.orientation || 'landscape');
        pageSetup.setPageMargins(page.margins || pageSetup.pageMargins);
        pageSetup.setPagePrintMargins(page.printMargins || pageSetup.pagePrintMargins);
        pageSetup.setPageOverlap(Number(page.overlap) || 0);
        pageSetup.setPageCutMarks(Boolean(page.cutMarks));
        pageSetup.setPagePrintPageNumbers(Boolean(page.printPageNumbers));
        pageSetup.setPageSpread(Boolean(page.spreadPages));
        pageSetup.setPageOmitEmptyPages(page.omitEmptyPages !== false);
        pageSetup.setPageWatermark(page.watermark || '');
        if (page.backgroundColor !== undefined) pageSetup.setChartBackground(page.backgroundColor);
        if (exported) {
          exportState.setExportFormat(exported.format || 'png');
          exportState.setExportScale(Number(exported.scale) || 1);
          exportState.setExportJpegQuality(Number(exported.jpegQuality) || 0.92);
          exportState.setExportIncludeBackground(exported.includeBackground !== false);
        }
        close();
      }}
    />
  );
}

function setOrDelete(params, key, value) {
  if (value == null || value === '') params.delete(key);
  else params.set(key, String(value));
}

export default ChartsApp;
