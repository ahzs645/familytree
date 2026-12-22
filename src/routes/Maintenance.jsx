/**
 * Maintenance — look for a kind of problem, see what would change, then apply
 * it. Nothing here writes before the person has seen the list.
 */
import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ExternalLink } from 'lucide-react';
import {
  auditEmptyEntries,
  auditFamilyGenderMismatch,
  auditUnreadableDates,
  mediaSizeReport,
  optimizeMedia,
  reformatAllDates,
  reformatNames,
  removeEmptyEntries,
} from '../lib/maintenance.js';
import { scanPlaceCoordinateCoverage } from '../lib/placeCoordinateCoverage.js';
import { clearBackupHistory } from '../lib/backup.js';
import { getAppDataClient } from '../lib/data/AppDataClient.js';
import { clearTreeSnapshots } from '../lib/treeLibrary.js';
import { formatDecimal, formatInteger } from '../lib/i18n.js';
import { recordTitle, recordTypeName } from '../lib/recordText.js';
import { readRef } from '../lib/schema.js';
import { useDatabaseStatus } from '../contexts/DatabaseStatusContext.jsx';
import { useModal } from '../contexts/ModalContext.jsx';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { BatchPlaceLookupSheet } from '../components/BatchPlaceLookupSheet.jsx';
import { Button } from '../components/ui/Button.jsx';
import { PageHeader } from '../components/ui/PageHeader.jsx';
import { Select } from '../components/ui/Select.jsx';

const HELP_LINKS = {
  manual: 'https://www.macfamilytree.com/manuals/',
  tutorials: 'https://www.macfamilytree.com/videos/',
  faq: 'https://www.macfamilytree.com/faq/',
  feedback: 'https://www.macfamilytree.com/contact/',
  website: 'https://www.macfamilytree.com/',
};
const OTHER_TOOLS = [
  ['/search-and-replace', 'nav.searchAndReplace'],
  ['/places?focus=missing-coordinates', 'nav.places'],
  ['/labels', 'nav.labels'],
  ['/custom-types', 'nav.customTypes'],
  ['/smart-filters', 'nav.smartFilters'],
];
const LIST_LIMIT = 200;

export default function Maintenance() {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const navigate = useNavigate();
  const { hasData, refresh, clear } = useDatabaseStatus();
  const [searchParams] = useSearchParams();
  const [busy, setBusy] = useState('');
  const [found, setFound] = useState({});
  const [dateFormat, setDateFormat] = useState('YYYY-MM-DD');
  const [nameField, setNameField] = useState('lastName');
  const [nameMode, setNameMode] = useState('TITLE');
  const [placeLookupOpen, setPlaceLookupOpen] = useState(false);
  const num = (value) => formatInteger(value, localization);
  const megabytes = (bytes) => t('maintenancePage.megabytes', { size: formatDecimal(bytes / 1024 / 1024, localization) });

  const focus = searchParams.get('focus');
  useEffect(() => { if (focus) document.getElementById(focus)?.scrollIntoView({ block: 'start' }); }, [focus]);

  const show = (tool, result) => setFound((current) => ({ ...current, [tool]: result }));
  const run = async (tool, work) => {
    setBusy(tool);
    try {
      await work();
    } catch (error) {
      modal.toast(t('maintenancePage.failed', { message: error?.message || String(error) }), { kind: 'error' });
    } finally {
      setBusy('');
    }
  };
  const find = (tool, work) => () => run(tool, async () => show(tool, await work()));
  /** Ask, change, then clear the list that was previewed. */
  const apply = (tool, { message, title, okLabel, destructive = false, work }) => async () => {
    if (!(await modal.confirm(message, { title, okLabel, destructive }))) return;
    run(tool, async () => {
      await work();
      show(tool, null);
      await refresh();
      modal.toast(t('maintenancePage.applied'), { kind: 'success' });
    });
  };

  const scanPlaces = find('places', async () => {
    const coverage = await scanPlaceCoordinateCoverage();
    return {
      ...coverage,
      rows: coverage.missingPlaces.map((place) => ({
        title: place.label || t('maintenancePage.places.unnamed'),
        to: `/places?placeId=${encodeURIComponent(place.recordName)}`,
      })),
    };
  });

  const onEraseAll = async () => {
    if (!(await modal.confirm(t('maintenancePage.erase.confirm'), {
      title: t('maintenancePage.erase.title'), okLabel: t('maintenancePage.erase.action'), destructive: true,
    }))) return;
    run('erase', async () => {
      await clear();
      await Promise.all([clearTreeSnapshots(), clearBackupHistory()]);
      await refresh();
      navigate('/');
      modal.toast(t('maintenancePage.erase.done'), { kind: 'success' });
    });
  };

  const tool = (id, props) => ({ id, t, num, busy: Boolean(busy), working: busy === id, disabled: !hasData, ...props });

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={t('nav.maintenance')} />
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-1 md:px-6">
        <div className="mx-auto max-w-3xl">
          <p className="mb-4 text-sm text-muted-foreground">{t('maintenancePage.intro')}</p>

          <Group title={t('maintenancePage.group.dates')}>
            <Tool
              {...tool('unreadable')}
              onFind={find('unreadable', async () => ({ rows: await eventRows(await auditUnreadableDates(), t, (item) => item.value) }))}
              result={found.unreadable}
            />
            <Tool
              {...tool('dates')}
              options={(
                <Select
                  value={dateFormat}
                  onChange={(value) => { setDateFormat(value); show('dates', null); }}
                  ariaLabel={t('maintenancePage.dates.format')}
                  options={[
                    { value: 'YYYY-MM-DD', label: t('maintenancePage.dates.iso') },
                    { value: 'DD MM YYYY', label: t('maintenancePage.dates.dayFirst') },
                  ]}
                />
              )}
              onFind={find('dates', async () => ({ rows: await eventRows(await reformatAllDates(dateFormat), t, (item) => becomes(item, t)) }))}
              result={found.dates}
              applyLabel={t('maintenancePage.dates.apply')}
              onApply={apply('dates', {
                message: t('maintenancePage.dates.confirm', { count: num(found.dates?.rows.length || 0) }),
                title: t('maintenancePage.dates.title'),
                okLabel: t('maintenancePage.dates.apply'),
                work: () => reformatAllDates(dateFormat, { dryRun: false }),
              })}
            />
          </Group>

          <Group title={t('maintenancePage.group.records')}>
            <Tool
              {...tool('names')}
              options={(
                <>
                  <Select
                    value={nameField}
                    onChange={(value) => { setNameField(value); show('names', null); }}
                    ariaLabel={t('maintenancePage.names.field')}
                    options={['firstName', 'nameMiddle', 'lastName'].map((id) => ({ value: id, label: t(`record.field.${id}`) }))}
                  />
                  <Select
                    value={nameMode}
                    onChange={(value) => { setNameMode(value); show('names', null); }}
                    ariaLabel={t('maintenancePage.names.mode')}
                    options={['TITLE', 'UPPER', 'LOWER', 'TRIM'].map((id) => ({ value: id, label: t(`maintenancePage.names.modes.${id}`) }))}
                  />
                </>
              )}
              onFind={find('names', async () => ({
                rows: (await reformatNames({ field: nameField, mode: nameMode })).map((item) => ({
                  title: becomes(item, t), to: `/person/${encodeURIComponent(item.recordName)}`,
                })),
              }))}
              result={found.names}
              applyLabel={t('maintenancePage.names.apply')}
              onApply={apply('names', {
                message: t('maintenancePage.names.confirm', { count: num(found.names?.rows.length || 0) }),
                title: t('maintenancePage.names.title'),
                okLabel: t('maintenancePage.names.apply'),
                work: () => reformatNames({ field: nameField, mode: nameMode, dryRun: false }),
              })}
            />
            <Tool
              {...tool('empty')}
              onFind={find('empty', async () => ({
                rows: (await auditEmptyEntries()).map((item) => ({
                  title: t('changeLogPage.unnamed', { type: recordTypeName(t, item.recordType) }),
                  to: `/${item.recordType === 'Family' ? 'family' : 'person'}/${encodeURIComponent(item.recordName)}`,
                })),
              }))}
              result={found.empty}
              destructive
              applyLabel={t('maintenancePage.empty.apply')}
              onApply={apply('empty', {
                message: t('maintenancePage.empty.confirm', { count: num(found.empty?.rows.length || 0) }),
                title: t('maintenancePage.empty.title'),
                okLabel: t('common.delete'),
                destructive: true,
                work: () => removeEmptyEntries({ dryRun: false }),
              })}
            />
            <Tool
              {...tool('gender')}
              onFind={find('gender', async () => ({ rows: await genderRows(await auditFamilyGenderMismatch(), t) }))}
              result={found.gender}
            />
          </Group>

          <Group title={t('maintenancePage.group.placesMedia')}>
            {/* The lookup is the reviewed batch the map pages open, not a blind write. */}
            <Tool
              {...tool('places')}
              onFind={scanPlaces}
              result={found.places}
              summary={found.places ? [
                t('maintenancePage.places.coverage', { plotted: num(found.places.plotted), total: num(found.places.total) }),
                found.places.missing > found.places.lookupable
                  ? t('maintenancePage.places.nameless', { count: num(found.places.missing - found.places.lookupable) })
                  : '',
              ].filter(Boolean).join(' ') : null}
              applyLabel={t('maintenancePage.places.apply')}
              onApply={found.places?.lookupable ? () => setPlaceLookupOpen(true) : null}
            />
            <Tool
              {...tool('mediaSize')}
              onFind={find('mediaSize', mediaSizeReport)}
              result={found.mediaSize}
              summary={found.mediaSize ? t('maintenancePage.mediaSize.result', {
                count: num(found.mediaSize.count), size: megabytes(found.mediaSize.totalBytes),
              }) : null}
            />
            <Tool
              {...tool('shrink')}
              onFind={find('shrink', () => optimizeMedia({ dryRun: true }))}
              result={found.shrink}
              summary={found.shrink ? (found.shrink.count ? t('maintenancePage.shrink.result', {
                count: num(found.shrink.count), size: megabytes(found.shrink.savedBytes),
              }) : t('maintenancePage.nothing')) : null}
              applyLabel={t('maintenancePage.shrink.apply')}
              onApply={found.shrink?.count ? apply('shrink', {
                message: t('maintenancePage.shrink.confirm', { count: num(found.shrink.count) }),
                title: t('maintenancePage.shrink.title'),
                okLabel: t('maintenancePage.shrink.apply'),
                destructive: true,
                work: () => optimizeMedia({ dryRun: false }),
              }) : null}
            />
          </Group>

          <Group title={t('maintenancePage.group.more')}>
            <div className="p-4">
              <h3 className="text-sm font-medium">{t('maintenancePage.otherTools')}</h3>
              <p className="mt-1 flex flex-wrap gap-x-5 text-sm">
                {OTHER_TOOLS.map(([to, key]) => (
                  <Link key={to} to={to} className="inline-flex min-h-11 items-center text-interactive hover:underline md:min-h-8">{t(key)}</Link>
                ))}
              </p>
            </div>
            <div id="help" className="p-4">
              <h3 className="text-sm font-medium">{t('maintenancePage.help.title')}</h3>
              <p className="text-sm text-muted-foreground">{t('maintenancePage.help.body')}</p>
              <p className="mt-1 flex flex-wrap gap-x-5 text-sm">
                {Object.entries(HELP_LINKS).map(([id, href]) => (
                  <a key={id} href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 text-interactive hover:underline md:min-h-8">
                    {t(`maintenancePage.help.${id}`)}
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                ))}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1 basis-60">
                <h3 className="text-sm font-medium">{t('maintenancePage.erase.title')}</h3>
                <p className="text-sm text-muted-foreground">{t('maintenancePage.erase.body')}</p>
              </div>
              <Button variant="destructiveOutline" size="md" onClick={onEraseAll} disabled={Boolean(busy)}>
                {t('maintenancePage.erase.open')}
              </Button>
            </div>
          </Group>
        </div>
      </div>
      {placeLookupOpen ? (
        <BatchPlaceLookupSheet
          onClose={() => setPlaceLookupOpen(false)}
          onDone={async () => {
            await scanPlaces();
            await refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function Group({ title, children }) {
  return (
    <section className="mb-6">
      <h2 className="mb-2 text-base font-semibold">{title}</h2>
      <div className="divide-y divide-border rounded-xl bg-card">{children}</div>
    </section>
  );
}

/**
 * One tool: what it looks for, Check, then the findings and what to do.
 * `summary` replaces the default count for tools that report a figure.
 */
function Tool({ id, t, num, busy, working, disabled, options, onFind, result, summary, applyLabel, onApply, destructive }) {
  const rows = result?.rows;
  const canApply = onApply && (rows ? rows.length > 0 : Boolean(result));
  return (
    <div className="p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-sm font-medium">{t(`maintenancePage.${id}.title`)}</h3>
          <p className="text-sm text-muted-foreground">{t(`maintenancePage.${id}.body`)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
          {options}
          <Button size="md" onClick={onFind} disabled={busy || disabled}>
            {t(working ? 'maintenancePage.checking' : 'maintenancePage.check')}
          </Button>
        </div>
      </div>
      {result ? (
        <div className="mt-3" aria-live="polite">
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-sm font-medium">
              {summary || (rows.length ? t('maintenancePage.found', { count: rows.length, formatted: num(rows.length) }) : t('maintenancePage.nothing'))}
            </p>
            {canApply ? (
              <Button size="md" variant={destructive ? 'destructiveOutline' : 'secondary'} onClick={onApply} disabled={busy}>{applyLabel}</Button>
            ) : null}
          </div>
          {rows?.length ? (
            <ul className="mt-2 max-h-72 divide-y divide-border overflow-auto rounded-md bg-background px-3">
              {rows.slice(0, LIST_LIMIT).map((row, index) => (
                <li key={index} className="py-2 text-sm">
                  <Link to={row.to} className="block hover:underline"><bdi>{row.title}</bdi></Link>
                  {row.detail ? <span className="block text-xs text-muted-foreground"><bdi>{row.detail}</bdi></span> : null}
                </li>
              ))}
              {rows.length > LIST_LIMIT ? (
                <li className="py-2 text-sm text-muted-foreground">{t('import.review.more', { formatted: num(rows.length - LIST_LIMIT) })}</li>
              ) : null}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function becomes({ before, after }, t) {
  return t('maintenancePage.becomes', { before, after });
}

/** Events named by whose they are: "Ada Oak, Birth". */
async function eventRows(items, t, detail) {
  const db = getAppDataClient().records;
  const events = new Map((await db.getMany(items.map((item) => item.recordName))).map((event) => [event.recordName, event]));
  const ownerId = (event) => readRef(event?.fields?.person) || readRef(event?.fields?.family);
  const owners = await recordsWithPartners([...events.values()].map(ownerId));
  return items.map((item) => {
    const event = events.get(item.recordName);
    const owner = owners.get(ownerId(event));
    const { date: _date, description: _description, ...fields } = event?.fields || {};
    return {
      title: [recordTitle(owner, { people: owners, t }), recordTitle({ ...event, fields }, { t })].filter(Boolean).join(', '),
      detail: detail(item),
      to: owner ? `/${owner.recordType === 'Family' ? 'family' : 'person'}/${encodeURIComponent(owner.recordName)}` : '/events',
    };
  });
}

async function genderRows(items, t) {
  const records = await recordsWithPartners(items.map((item) => item.familyRecordName));
  return items.map((item) => ({
    title: recordTitle(records.get(item.familyRecordName), { people: records, t }) || recordTypeName(t, 'Family'),
    detail: t(`maintenancePage.gender.${item.role}`, { name: recordTitle(records.get(item.personRecordName), { t }) }),
    to: `/family/${encodeURIComponent(item.familyRecordName)}`,
  }));
}

/** The records with these ids, plus both partners of any family among them. */
async function recordsWithPartners(ids) {
  const db = getAppDataClient().records;
  const records = await db.getMany([...new Set(ids.filter(Boolean))]);
  const partners = records.filter((record) => record.recordType === 'Family')
    .flatMap((family) => [readRef(family.fields?.man), readRef(family.fields?.woman)]).filter(Boolean);
  const more = partners.length ? await db.getMany([...new Set(partners)]) : [];
  return new Map([...records, ...more].map((record) => [record.recordName, record]));
}
