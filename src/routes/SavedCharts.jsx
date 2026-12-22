/** Saved charts — charts with their people, saved layouts, and charts that came with an imported file. */
import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ChartNetwork, Copy, Pencil, Trash2 } from 'lucide-react';
import { BdiText } from '../components/BdiText.jsx';
import { ChartThumbnail, THUMBNAIL_TYPES } from '../components/charts/ChartThumbnail.jsx';
import { EmptyState } from '../components/ui/EmptyState.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { PopoverItem, PopoverMenu } from '../components/ui/PopoverMenu.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { deleteChartDocument, listChartDocuments, saveChartDocument } from '../lib/chartDocuments.js';
import { deleteChartTemplate, listChartTemplates, newTemplateId, saveChartTemplate } from '../lib/chartTemplates.js';
import { confirmDelete } from '../lib/confirmDelete.js';
import { useRecords } from '../lib/data/useRecords.js';
import { formatDateTime } from '../lib/i18n.js';

function importedLayoutStatus(view, t) {
  const decodedRaw = view.fields?.chartObjectsContainerDataDecoded?.value;
  if (decodedRaw) {
    try {
      const decoded = JSON.parse(decodedRaw);
      if (decoded.status === 'decoded') return t('savedCharts.importStatus.decoded');
      if (decoded.status === 'unsupported-binary') return t('savedCharts.importStatus.binary');
    } catch {
      // Fall through to byte-preservation wording.
    }
  }
  if (view.fields?.chartObjectsContainerData?.value) return t('savedCharts.importStatus.archived');
  return t('savedCharts.importStatus.metadataOnly');
}

export default function SavedCharts() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const [templates, setTemplates] = useState(null);
  const [documents, setDocuments] = useState([]);

  const { records: importedViews } = useRecords('SavedChart');
  const reloadAll = useCallback(async () => {
    const [savedTemplates, savedDocuments] = await Promise.all([listChartTemplates(), listChartDocuments()]);
    setDocuments(savedDocuments);
    setTemplates(savedTemplates);
  }, []);
  useEffect(() => { reloadAll(); }, [reloadAll]);

  const onDelete = async (id) => {
    if (!(await confirmDelete(modal, t('savedCharts.deleteTemplateConfirm'), { title: t('savedCharts.deleteChartTitle'), okLabel: t('savedCharts.delete'), destructive: true }))) return;
    await deleteChartTemplate(id);
    reloadAll();
  };

  const onDeleteDocument = async (id) => {
    if (!(await confirmDelete(modal, t('savedCharts.deleteDocumentConfirm'), { title: t('savedCharts.deleteDocumentTitle'), okLabel: t('savedCharts.delete'), destructive: true }))) return;
    await deleteChartDocument(id);
    reloadAll();
  };

  const onDuplicate = async (tpl) => {
    const name = await modal.prompt(t('savedCharts.copyPrompt'), t('savedCharts.copyName', { name: tpl.name }), { title: t('savedCharts.copyTitle') });
    if (!name) return;
    await saveChartTemplate({ ...tpl, id: newTemplateId(), name });
    reloadAll();
  };

  const onRenameTemplate = async (template) => {
    const name = await modal.prompt(t('savedCharts.renamePrompt'), template.name || '', { title: t('savedCharts.renameTitle') });
    if (!name?.trim() || name.trim() === template.name) return;
    await saveChartTemplate({ ...template, name: name.trim() });
    reloadAll();
  };

  const onRenameDocument = async (document) => {
    const name = await modal.prompt(t('savedCharts.renamePrompt'), document.name || '', { title: t('savedCharts.renameTitle') });
    if (!name?.trim() || name.trim() === document.name) return;
    await saveChartDocument({ ...document, name: name.trim() });
    reloadAll();
  };

  if (templates == null) return <div className="p-6 text-sm text-muted-foreground">{t('savedCharts.loading')}</div>;

  const about = (chart) => [
    THUMBNAIL_TYPES.includes(chart.chartType) ? t(`charts.chartType.${chart.chartType}`) : null,
    chart.savedAt ? formatDateTime(new Date(chart.savedAt), localization, { dateStyle: 'medium' }) : null,
  ].filter(Boolean).join(' · ');
  const total = templates.length + documents.length + importedViews.length;

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('savedCharts.title')} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {total === 0 ? (
          <EmptyState
            icon={ChartNetwork}
            title={t('savedCharts.emptyTitle')}
            description={t('savedCharts.emptyHint')}
            action={{ label: t('charts.allCharts'), to: '/charts' }}
          />
        ) : (
          <div className="mx-auto flex max-w-6xl flex-col gap-7 px-4 pb-10 pt-2 md:px-6">
            <Shelf title={t('savedCharts.charts')}>
              {documents.map((chart) => (
                <ChartCard
                  key={chart.id}
                  name={chart.name}
                  type={chart.chartType}
                  about={about(chart)}
                  to={`/charts?document=${encodeURIComponent(chart.id)}`}
                  onRename={() => onRenameDocument(chart)}
                  onDelete={() => onDeleteDocument(chart.id)}
                />
              ))}
            </Shelf>
            <Shelf title={t('savedCharts.layouts')}>
              {templates.map((chart) => (
                <ChartCard
                  key={chart.id}
                  name={chart.name}
                  type={chart.chartType}
                  about={about(chart)}
                  to={`/charts?type=${encodeURIComponent(chart.chartType)}&template=${encodeURIComponent(chart.id)}`}
                  onRename={() => onRenameTemplate(chart)}
                  onDuplicate={() => onDuplicate(chart)}
                  onDelete={() => onDelete(chart.id)}
                />
              ))}
            </Shelf>
            <Shelf title={t('savedCharts.imported')}>
              {importedViews.map((view) => (
                <ChartCard
                  key={view.recordName}
                  name={view.fields?.title?.value || view.fields?.name?.value || t('chartFile.untitled')}
                  about={importedLayoutStatus(view, t)}
                  to={`/charts?imported=${encodeURIComponent(view.recordName)}`}
                />
              ))}
            </Shelf>
          </div>
        )}
      </div>
    </div>
  );
}

function Shelf({ title, children }) {
  if (!React.Children.count(children)) return null;
  return (
    <section>
      <h2 className="mb-2.5 text-base font-semibold">{title}</h2>
      <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(17rem,1fr))] md:gap-3">{children}</ul>
    </section>
  );
}

function ChartCard({ name, type, about, to, onRename, onDuplicate, onDelete }) {
  const { t } = useTranslation();
  const actions = [
    onRename && [Pencil, t('savedCharts.renameAction'), onRename],
    onDuplicate && [Copy, t('savedCharts.duplicate'), onDuplicate],
    onDelete && [Trash2, t('savedCharts.delete'), onDelete, true],
  ].filter(Boolean);
  return (
    <li className="flex items-center rounded-xl bg-card pe-2 hover:bg-accent">
      <Link to={to} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 rounded-xl p-3">
        {THUMBNAIL_TYPES.includes(type)
          ? <ChartThumbnail type={type} className="h-10 w-14 shrink-0" />
          : <ChartNetwork size={22} aria-hidden="true" className="mx-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium"><BdiText>{name}</BdiText></span>
          <span className="block text-xs text-muted-foreground">{about}</span>
        </span>
      </Link>
      {actions.length ? (
        <PopoverMenu label={t('savedCharts.actionsFor', { name })} variant="ghost" className="max-md:h-11 max-md:w-11">
          {({ close }) => actions.map(([icon, label, run, destructive]) => (
            <PopoverItem key={label} icon={icon} destructive={Boolean(destructive)} onClick={() => { close(); run(); }}>{label}</PopoverItem>
          ))}
        </PopoverMenu>
      ) : null}
    </li>
  );
}
