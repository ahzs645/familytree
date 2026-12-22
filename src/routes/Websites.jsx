/**
 * Websites — turn the tree into a website: what it says, who is on it, how it
 * looks and where the finished file goes.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ListChecks } from 'lucide-react';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { buildSite, validateSiteExport, websiteFileName } from '../lib/websiteExport.js';
import { listAllScopes } from '../lib/smartScopes.js';
import { DIRECTION_OPTIONS, SUPPORTED_LOCALES, compareStrings, formatDateTime, formatInteger } from '../lib/i18n.js';
import { saveFile } from '../lib/saveFile.js';
import { useRecords } from '../lib/data/useRecords.js';
import { personSummary } from '../models/index.js';
import { DEFAULT_SITE_OPTIONS, getWebsiteOptions, saveWebsiteOptions } from '../lib/websiteOptions.js';
import {
  DEFAULT_PUBLISH_TARGET,
  clearPublishHistory,
  getPublishTarget,
  isUploadMode,
  listPublishHistory,
  postWebsiteToWebhook,
  recordPublishHistoryEntry,
  savePublishTarget,
  validatePublishTarget,
} from '../lib/publishTargets.js';
import { NoDataYet } from '../components/NoDataYet.jsx';
import { PersonPicker } from '../components/charts/PersonPicker.jsx';
import { WebsiteThemeSheet, websiteThemeName } from '../components/website/WebsiteThemeSheet.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Input, Textarea } from '../components/ui/Input.jsx';
import { MenuItem, ToolbarOverflow } from '../components/ui/ToolbarOverflow.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';
import { Switch } from '../components/ui/Switch.jsx';

const PAGES = ['people', 'families', 'places', 'sources', 'media', 'stories', 'personGroups', 'savedCharts', 'author'];
const ON_PEOPLE = ['charts', 'dna', 'relatedMedia', 'relatedSources', 'relatedStories'];
const MEDIA_KINDS = ['MediaPicture', 'MediaPDF', 'MediaAudio', 'MediaVideo', 'MediaURL'];
const METHODS = ['download', 'webhook', 'sftp', 'ftp'];
const AUTOSAVE_DELAY = 600;

export default function Websites() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const { hasData, loading: statusLoading } = useDatabaseStatus();
  const { records: personRecords } = useRecords('Person');
  const [options, setOptions] = useState(null);
  const [target, setTarget] = useState(DEFAULT_PUBLISH_TARGET);
  const [history, setHistory] = useState([]);
  const [scopes, setScopes] = useState([]);
  const [progress, setProgress] = useState(null);
  const [check, setCheck] = useState(null);
  const [problem, setProblem] = useState('');
  const [themeOpen, setThemeOpen] = useState(false);
  const controllerRef = useRef(null);
  const defaultTitle = t('websites.defaultTitle');

  const persons = useMemo(() => personRecords
    .map(personSummary)
    .filter(Boolean)
    .sort((a, b) => compareStrings(a.fullName, b.fullName, localization)), [personRecords, localization]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [savedOptions, savedTarget, past, filters] = await Promise.all([
        getWebsiteOptions(), getPublishTarget(), listPublishHistory(), listAllScopes('Person').catch(() => []),
      ]);
      if (cancelled) return;
      setOptions(savedOptions);
      setTarget(savedTarget);
      setHistory(past);
      setScopes(filters);
    })();
    return () => { cancelled = true; controllerRef.current?.abort(); };
  }, []);

  // Choices are kept as they are made; only what the person changed is saved.
  const unsaved = useRef({});
  const flush = useRef(() => {});
  flush.current = () => {
    if (unsaved.current.options) saveWebsiteOptions(unsaved.current.options);
    if (unsaved.current.target) savePublishTarget(unsaved.current.target);
    unsaved.current = {};
  };
  useEffect(() => {
    const timer = setTimeout(() => flush.current(), AUTOSAVE_DELAY);
    return () => clearTimeout(timer);
  }, [options, target]);
  useEffect(() => () => flush.current(), []);

  const change = (patch) => {
    const next = { ...options, ...patch };
    unsaved.current.options = next;
    setOptions(next);
    setCheck(null);
    setProblem('');
  };
  const changeTarget = (patch) => {
    const next = { ...target, ...patch };
    unsaved.current.target = next;
    setTarget(next);
    setProblem('');
  };

  if (!statusLoading && !hasData) {
    return (
      <div className="flex h-full flex-col">
        <PageHeader title={t('websites.title')} />
        <NoDataYet />
      </div>
    );
  }
  if (!options) return <PageHeader title={t('websites.title')} />;

  const busy = Boolean(progress);
  // The stored default is English; show and use it in the reader's language.
  const siteTitle = options.siteTitle === DEFAULT_SITE_OPTIONS.siteTitle ? defaultTitle : options.siteTitle;
  const site = { ...options, siteTitle: siteTitle.trim() || defaultTitle };
  const living = !options.hideLiving ? 'show' : options.hideLivingDetailsOnly ? 'names' : 'hide';
  const theme = options.siteThemes.find((item) => item.id === options.theme) || options.siteThemes[0];

  const note = async (entry) => {
    await recordPublishHistoryEntry({ mode: target.mode, targetName: target.name, siteTitle: site.siteTitle, ...entry });
    setHistory(await listPublishHistory());
  };

  const onCheck = async () => {
    setProblem('');
    setCheck({ loading: true });
    setCheck(await validateSiteExport(site));
  };

  const onCreate = async () => {
    const { errors } = validatePublishTarget(target);
    if (errors.length) {
      setProblem(t(`websites.target.${errors[0]}`));
      return;
    }
    flush.current();
    setProblem('');
    setCheck(null);
    const ready = await validateSiteExport(site);
    if (!ready.canExport) {
      setCheck(ready);
      return;
    }
    const controller = new AbortController();
    controllerRef.current = controller;
    setProgress({ message: t('websites.progress.loading') });
    try {
      const { blob, stats } = await buildSite({ ...site, signal: controller.signal, onProgress: setProgress });
      let message = t('websites.created', { count: stats.pages, formatted: formatInteger(stats.pages, localization) });
      if (target.mode === 'webhook') {
        try {
          await postWebsiteToWebhook({ blob, target, siteTitle: site.siteTitle });
        } catch (error) {
          console.error('Sending the website failed', error);
          setProblem(t('websites.sendFailed'));
          await note({ status: 'failed', message: t('websites.sendFailed') });
          return;
        }
        message = t('websites.sent');
      } else {
        await saveFile(blob, websiteFileName());
      }
      modal.toast(message);
      await note({ status: 'success', message });
    } catch (error) {
      if (error.name === 'AbortError') {
        modal.toast(t('websites.canceled'));
        await note({ status: 'canceled', message: '' });
      } else {
        console.error('Creating the website failed', error);
        setProblem(error.userMessage || t('websites.failed'));
        await note({ status: 'failed', message: error.userMessage || t('websites.failed') });
      }
    } finally {
      controllerRef.current = null;
      setProgress(null);
    }
  };

  const onClearHistory = async () => {
    const ok = await modal.confirm(t('websites.history.clearQuestion'), { title: t('websites.history.clear'), okLabel: t('common.clear'), destructive: true });
    if (!ok) return;
    await clearPublishHistory();
    setHistory([]);
  };

  const text = (key, label, props = {}) => (
    <Field label={label}>
      <Input value={target[key]} onChange={(event) => changeTarget({ [key]: event.target.value })} dir={key === 'name' ? 'auto' : 'ltr'} {...props} />
    </Field>
  );

  return (
    <div className="flex h-full flex-col">
      <PageHeader
        title={t('websites.title')}
        actions={(
          <>
            <ToolbarOverflow label={t('changeLogPage.more')} size="md">
              {({ close }) => (
                <MenuItem icon={ListChecks} disabled={busy} onClick={() => { close(); onCheck(); }}>{t('websites.check')}</MenuItem>
              )}
            </ToolbarOverflow>
            {busy
              ? <Button size="md" onClick={() => controllerRef.current?.abort()}>{t('common.cancel')}</Button>
              : <Button size="md" variant="primary" onClick={onCreate}>{t(target.mode === 'webhook' ? 'websites.send' : 'websites.create')}</Button>}
          </>
        )}
      />
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        <div className="mx-auto max-w-2xl space-y-4">
          {progress ? <Progress progress={progress} /> : null}
          {problem ? <p role="alert" className="rounded-xl bg-card p-4 text-sm text-destructive-text">{problem}</p> : null}
          {check ? <CheckResult check={check} t={t} /> : null}

          <Section title={t('websites.section.front')}>
            <Field label={t('websites.siteTitle')}>
              <Input dir="auto" value={siteTitle} onChange={(event) => change({ siteTitle: event.target.value })} />
            </Field>
            <Field label={t('websites.tagline')}>
              <Input dir="auto" value={options.tagline} placeholder={t('websites.optional')} onChange={(event) => change({ tagline: event.target.value })} />
            </Field>
            <Field label={t('websites.introduction')} wide>
              <Textarea
                dir="auto"
                rows={4}
                value={options.introduction || ''}
                placeholder={t('websites.introductionHint')}
                onChange={(event) => change({ introduction: event.target.value })}
              />
            </Field>
            <div>
              <span className="mb-1 block text-sm">{t('websites.startPerson')}</span>
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <PersonPicker
                    className="max-w-none"
                    persons={persons}
                    value={options.startPersonId}
                    placeholder={t('websites.noStartPerson')}
                    ariaLabel={t('websites.startPerson')}
                    onChange={(startPersonId) => change({ startPersonId })}
                  />
                </div>
                {options.startPersonId ? <Button size="md" variant="ghost" onClick={() => change({ startPersonId: '' })}>{t('common.clear')}</Button> : null}
              </div>
            </div>
            <Field label={t('websites.language')}>
              <Select
                value={options.locale}
                onChange={(locale) => change({ locale, direction: 'auto' })}
                ariaLabel={t('websites.language')}
                options={SUPPORTED_LOCALES.map((item) => ({ value: item.value, label: item.nativeLabel }))}
              />
            </Field>
            <Field label={t('websites.direction')}>
              <Select
                value={options.direction}
                onChange={(direction) => change({ direction })}
                ariaLabel={t('websites.direction')}
                options={DIRECTION_OPTIONS.map((item) => ({ value: item.value, label: t(`constants.direction.${item.value}`) }))}
              />
            </Field>
            <Toggle wide label={t('websites.showBookmarks')} checked={options.includeBookmarks !== false} onChange={(includeBookmarks) => change({ includeBookmarks })} />
          </Section>

          <Section title={t('websites.section.who')}>
            <Field label={t('websites.persons')}>
              <Select
                value={options.exportPersonsMode || 'all'}
                onChange={(exportPersonsMode) => change({ exportPersonsMode })}
                ariaLabel={t('websites.persons')}
                options={[{ value: 'all', label: t('websites.everyone') }, { value: 'smartFilter', label: t('websites.onlyFilter') }]}
              />
            </Field>
            {options.exportPersonsMode === 'smartFilter' ? (
              <Field label={t('websites.filter')}>
                <Select
                  value={options.exportScopeId || ''}
                  onChange={(exportScopeId) => change({ exportScopeId })}
                  placeholder={t('websites.chooseFilter')}
                  ariaLabel={t('websites.filter')}
                  options={scopes.filter((scope) => scope.executable !== false).map((scope) => ({ value: scope.id, label: t(`smartScopes.${scope.id}`, { defaultValue: scope.label || scope.id }) }))}
                />
              </Field>
            ) : null}
            <Field label={t('websites.living')}>
              <Select
                value={living}
                onChange={(value) => change({ hideLiving: value !== 'show', hideLivingDetailsOnly: value === 'names' })}
                ariaLabel={t('websites.living')}
                options={[
                  { value: 'hide', label: t('websites.livingHide') },
                  { value: 'names', label: t('websites.livingNames') },
                  { value: 'show', label: t('websites.livingShow') },
                ]}
              />
            </Field>
            {living === 'show' ? (
              <p className="text-sm text-muted-foreground wide:col-span-2">{t('websites.livingWarning')}</p>
            ) : (
              <Field label={t('websites.livingYears')}>
                <Input type="number" min="1" max="150" value={options.livingThresholdYears} onChange={(event) => change({ livingThresholdYears: event.target.value })} />
              </Field>
            )}
            <Toggle wide label={t('websites.includePrivate')} checked={options.includePrivate} onChange={(includePrivate) => change({ includePrivate })} />
          </Section>

          <Section title={t('websites.section.what')}>
            <Checks
              names={[...PAGES, 'statistics']}
              label={(name) => t(`websites.content.${name}`)}
              checked={(name) => (name === 'statistics' ? options.includeStatisticsPage !== false : Boolean(options.contentSections[name]))}
              onChange={(name, on) => change(name === 'statistics' ? { includeStatisticsPage: on } : { contentSections: { ...options.contentSections, [name]: on } })}
            />
            <Checks
              title={t('websites.onPeople')}
              names={ON_PEOPLE}
              label={(name) => t(`websites.content.${name}`)}
              checked={(name) => Boolean(options.contentSections[name])}
              onChange={(name, on) => change({ contentSections: { ...options.contentSections, [name]: on } })}
            />
            {options.contentSections.media ? (
              <>
                <Checks
                  title={t('websites.mediaKinds')}
                  names={MEDIA_KINDS}
                  label={(name) => t(`websites.media.${name}`)}
                  checked={(name) => options.mediaTypes?.[name] !== false}
                  onChange={(name, on) => change({ mediaTypes: { ...options.mediaTypes, [name]: on } })}
                />
                <Toggle wide label={t('websites.includeAssets')} checked={options.includeAssets} onChange={(includeAssets) => change({ includeAssets })} />
              </>
            ) : null}
          </Section>

          <Section title={t('websites.section.look')}>
            <Field label={t('websites.theme')}>
              <Select
                value={theme.id}
                onChange={(id) => change({ theme: id })}
                ariaLabel={t('websites.theme')}
                options={options.siteThemes.map((item) => ({ value: item.id, label: websiteThemeName(item, t) }))}
              />
            </Field>
            <div className="flex items-end gap-3">
              <span className="flex h-11 items-center gap-1" aria-hidden="true">
                {['background', 'text', 'link'].map((name) => (
                  <span key={name} className="size-6 rounded-full ring-1 ring-border" style={{ background: theme.colors?.[name] }} />
                ))}
              </span>
              <Button size="md" onClick={() => setThemeOpen(true)}>{t('websites.changeTheme')}</Button>
            </div>
          </Section>

          <Section title={t('websites.section.where')}>
            <Field label={t('websites.method')}>
              <Select value={target.mode} onChange={(mode) => changeTarget({ mode })} ariaLabel={t('websites.method')} options={METHODS.map((mode) => ({ value: mode, label: t(`websites.methods.${mode}`) }))} />
            </Field>
            {target.mode === 'download' ? null : text('name', t('websites.target.name'), { placeholder: t('websites.optional') })}
            <p className="text-sm text-muted-foreground wide:col-span-2">{t(`websites.methodHint.${target.mode}`)}</p>
            {isUploadMode(target.mode) ? (
              <>
                {text('host', t('websites.target.host'))}
                {text('port', t('websites.target.port'), { inputMode: 'numeric' })}
                {text('remotePath', t('websites.target.remotePath'))}
                {text('username', t('websites.target.username'), { autoComplete: 'off' })}
              </>
            ) : null}
            {target.mode === 'webhook' ? (
              <>
                {text('webhookUrl', t('websites.target.webhookUrl'), { type: 'url', placeholder: 'https://' })}
                <div>
                  {text('webhookHeader', t('websites.target.webhookHeader'), { placeholder: 'Authorization: Bearer …', autoComplete: 'off' })}
                  <p className="mt-1 text-xs text-muted-foreground">{t('websites.target.headerHint')}</p>
                </div>
              </>
            ) : null}
          </Section>

          {history.length ? (
            <section className="rounded-xl bg-card p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold">{t('websites.section.history')}</h2>
                <Button size="md" variant="ghost" onClick={onClearHistory}>{t('common.clear')}</Button>
              </div>
              <ul className="mt-1 divide-y divide-border">
                {history.map((entry) => (
                  <li key={entry.id} className="py-2.5">
                    <div className="text-sm font-medium"><bdi>{entry.siteTitle || defaultTitle}</bdi></div>
                    <div className="text-xs text-muted-foreground">
                      {[historyStatus(entry, t), entry.targetName, formatDateTime(entry.timestamp, localization)].filter(Boolean).map((part, index) => (
                        <React.Fragment key={index}>{index ? ' · ' : ''}<bdi>{part}</bdi></React.Fragment>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
      {themeOpen ? <WebsiteThemeSheet options={options} onChange={change} onClose={() => setThemeOpen(false)} /> : null}
    </div>
  );
}

function historyStatus(entry, t) {
  if (entry.status === 'success' || entry.status === 'canceled') return t(`websites.history.${entry.status}`);
  return t('websites.history.failed');
}

function Section({ title, children }) {
  return (
    <section className="rounded-xl bg-card p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="mt-3 grid gap-3 wide:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({ label, wide = false, children }) {
  return (
    <label className={wide ? 'block wide:col-span-2' : 'block'}>
      <span className="mb-1 block text-sm">{label}</span>
      {children}
    </label>
  );
}

function Toggle({ wide = false, ...props }) {
  return <Switch className={`border-0 bg-transparent px-0 hover:bg-transparent${wide ? ' wide:col-span-2' : ''}`} {...props} />;
}

function Checks({ title, names, label, checked, onChange }) {
  return (
    <fieldset className="wide:col-span-2">
      {title ? <legend className="mb-1 text-sm font-medium">{title}</legend> : null}
      <div className="grid grid-cols-2 gap-x-4 max-sm:grid-cols-1">
        {names.map((name) => (
          <label key={name} className="flex min-h-9 cursor-pointer items-center gap-3 text-sm max-md:min-h-11">
            <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={checked(name)} onChange={(event) => onChange(name, event.target.checked)} />
            {label(name)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Progress({ progress }) {
  const percent = progress.total ? Math.min(100, Math.round((progress.completed / progress.total) * 100)) : 0;
  return (
    <div className="rounded-xl bg-card p-4" role="status">
      <p className="text-sm">{progress.message}</p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function CheckResult({ check, t }) {
  const { localization } = useTranslation();
  if (check.loading) return <p className="rounded-xl bg-card p-4 text-sm text-muted-foreground">{t('websites.checking')}</p>;
  const people = check.counts.persons;
  return (
    <section role="status" className="rounded-xl bg-card p-4 text-sm">
      <h2 className="text-base font-semibold">{t(check.canExport ? 'websites.ready' : 'websites.notReady')}</h2>
      {check.canExport ? <p className="mt-1">{t('websites.people', { count: people, formatted: formatInteger(people, localization) })}</p> : null}
      {check.errors.map((message) => <p key={message} className="mt-1 text-destructive-text">{message}</p>)}
      {check.warnings.map((message) => <p key={message} className="mt-1 text-muted-foreground">{message}</p>)}
    </section>
  );
}
