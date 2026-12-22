import React, { useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  ArrowLeft, ChevronRight, CloudUpload, ExternalLink, FileSearch, GitCompare, Globe, History, Link2, ListPlus, MessageSquare, Network, UserRound, UserSearch,
} from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { saveWithChangeLog } from '../../lib/changeLog.js';
import { getAppDataClient } from '../../lib/data/AppDataClient.js';
import {
  addFamilySearchDiscussionComment,
  applyFamilySearchSyncAction,
  buildFamilySearchSyncRows,
  createFamilySearchDiscussion,
  familySearchPersonWebUrl,
  findFamilySearchMatchesByExample,
  listFamilySearchDiscussions,
  listFamilySearchRecordMatches,
  markFamilySearchRecordMatchesSeen,
  normalizeChangeHistoryFeed,
  normalizeRecordMatchFeed,
  readFamilySearchChangeHistory,
  readFamilySearchPerson,
  setFamilySearchRecordMatchStatus,
  uploadFamilySearchPerson,
} from '../../lib/familySearchApi.js';
import { saveFamilySearchId, saveRemoteValue } from '../../lib/familySearchImport.js';
import { formatDateTime, formatInteger } from '../../lib/i18n.js';
import { generateId } from '../../lib/ids.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { useSheetBehavior } from '../editors/useSheetBehavior.js';
import { Button, buttonClasses } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { familySearchErrorText } from './errorText.js';
import { TASK_TYPES } from './tasks.js';

const HISTORY_ROWS = 30;

/**
 * Everything the page can do with one person. It opens on a list of actions;
 * what FamilySearch answers replaces the list until the reader goes back.
 */
export function PersonSheet({
  entry, config, connected, placesById, defaultTaskType, onConnect, onChanged, onAddTask, onExtendTree, onPlace, onClose,
}) {
  const { t, localization } = useTranslation();
  const modal = useModal();
  const dialogRef = useRef(null);
  const [view, setView] = useState('menu');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [idDraft, setIdDraft] = useState(entry.familySearchID);
  const [taskType, setTaskType] = useState(defaultTaskType);
  // An answer that arrives after the reader went back must not be shown.
  const request = useRef(0);
  useSheetBehavior(dialogRef, () => (view === 'menu' ? onClose() : back()));

  const personId = entry.record.recordName;
  const name = entry.summary.fullName;
  const remoteId = entry.familySearchID;

  function back() {
    request.current += 1;
    setView('menu');
    setData(null);
    setBusy(false);
    setProblem('');
  }
  const run = async (work) => {
    const mine = ++request.current;
    const show = (next) => { if (request.current === mine) setData(next); };
    setBusy(true);
    setProblem('');
    try {
      await work(show);
    } catch (error) {
      const text = familySearchErrorText(error, t);
      if (request.current === mine) setProblem(text);
    } finally {
      if (request.current === mine) setBusy(false);
    }
  };
  const open = (nextView, load) => {
    if (!connected) {
      onConnect();
      return;
    }
    setView(nextView);
    setData(null);
    run(async (show) => show(await load()));
  };
  const askReason = (title) => modal.prompt(t('familySearch.reason'), '', { title });
  const done = (key) => modal.toast(t(`familySearch.${key}`), { kind: 'success' });

  const loadComparison = async () => {
    const { records } = getAppDataClient();
    const [remote, local, { records: personEvents }] = await Promise.all([
      readFamilySearchPerson(config, remoteId),
      records.get(personId),
      records.query('PersonEvent', { referenceField: 'person', referenceValue: personId, limit: 100000 }),
    ]);
    return { local, rows: buildFamilySearchSyncRows(local, remote, { placesById, personEvents }) };
  };
  const loadDiscussions = async () => {
    const feed = await listFamilySearchDiscussions(config, remoteId);
    const refs = feed?.persons?.[0]?.['discussion-references'] || feed?.discussions || [];
    return Array.isArray(refs) ? refs : [];
  };

  const onLink = (id) => run(async () => {
    await saveFamilySearchId(personId, id);
    await onChanged();
    done(id ? 'id.saved' : 'id.removed');
    back();
  });

  const onUpload = async () => {
    if (!connected) {
      onConnect();
      return;
    }
    const title = t('familySearch.actions.upload');
    if (!(await modal.confirm(t('familySearch.upload.question', { name }), { title, okLabel: t('familySearch.upload.ok') }))) return;
    const reason = await askReason(title);
    if (reason === null) return;
    await run(async () => {
      const created = await uploadFamilySearchPerson(config, entry.record, { reason });
      if (!created.personId) {
        setProblem(t('familySearch.upload.noId'));
        return;
      }
      await saveFamilySearchId(personId, created.personId);
      await onChanged();
      done('upload.done');
    });
  };

  const onSync = async (row, action) => {
    if (action === 'download') {
      if (row.conclusion.endsWith('Place')) {
        onPlace(personId, row);
        return;
      }
      await run(async (show) => {
        await saveRemoteValue(personId, row.conclusion, row.remote);
        await onChanged();
        show(await loadComparison());
      });
      return;
    }
    // FamilySearch keeps the reason with every change to its shared tree.
    const reason = await askReason(t(`familySearch.compare.actions.${action}`));
    if (!reason?.trim()) return;
    await run(async (show) => {
      await applyFamilySearchSyncAction(config, { personId: remoteId, row, direction: action, localPerson: data.local, reason });
      show(await loadComparison());
    });
  };

  const onRecord = async (match, status) => {
    const reason = status === 'pending' ? '' : await askReason(t(`familySearch.records.${status}`));
    if (reason === null) return;
    await run(async (show) => {
      await setFamilySearchRecordMatchStatus(config, { personId: remoteId, matchId: match.id, status, reason });
      show(data.map((row) => (row.id === match.id ? { ...row, status } : row)));
    });
  };
  const onSaveSource = (match) => run(async () => {
    const text = (value) => ({ value, type: 'STRING' });
    await saveWithChangeLog({
      recordName: generateId('src'),
      recordType: 'Source',
      fields: {
        title: text(match.title || 'FamilySearch'),
        ...(match.url ? { url: text(match.url) } : {}),
        ...(match.collection ? { citation: text(match.collection) } : {}),
        note: text(t('familySearch.records.sourceNote')),
      },
    });
    done('records.sourceSaved');
  });
  const onAllSeen = () => run(async () => {
    await markFamilySearchRecordMatchesSeen(config, remoteId);
    done('records.allSeen');
  });

  const onNewDiscussion = async () => {
    const title = t('familySearch.discussions.new');
    const subject = await modal.prompt(t('familySearch.discussions.titleLabel'), '', { title });
    if (!subject?.trim()) return;
    const details = await modal.prompt(t('familySearch.discussions.text'), '', { title });
    if (details === null) return;
    await run(async (show) => {
      await createFamilySearchDiscussion(config, { title: subject, details });
      done('discussions.created');
      show(await loadDiscussions());
    });
  };
  const onComment = async (discussionId) => {
    const text = await modal.prompt(t('familySearch.discussions.comment'), '', { title: t('familySearch.discussions.addComment') });
    if (!text?.trim()) return;
    await run(async () => {
      await addFamilySearchDiscussionComment(config, discussionId, text);
      done('discussions.commented');
    });
  };

  const label = (key) => t(`familySearch.actions.${key}`);
  const menu = (
    <div className="p-2">
      <Action icon={UserRound} label={label('open')} to={`/person/${personId}`} />
      <Action icon={Globe} label={label('search')} to={`/web-search?provider=familysearch&personId=${encodeURIComponent(personId)}`} />
      <Action icon={UserSearch} label={label('matches')} onClick={() => open('matches', async () => normalizeRecordMatchFeed(await findFamilySearchMatchesByExample(config, entry.record)))} />
      {remoteId ? (
        <>
          <Action icon={GitCompare} label={label('compare')} onClick={() => open('compare', loadComparison)} />
          <Action icon={FileSearch} label={label('records')} onClick={() => open('records', async () => normalizeRecordMatchFeed(await listFamilySearchRecordMatches(config, remoteId)))} />
          <Action icon={MessageSquare} label={label('discussions')} onClick={() => open('discussions', loadDiscussions)} />
          <Action icon={History} label={label('history')} onClick={() => open('history', async () => normalizeChangeHistoryFeed(await readFamilySearchChangeHistory(config, remoteId)))} />
          <Action icon={Network} label={label('relatives')} onClick={() => (connected ? onExtendTree(remoteId) : onConnect())} />
          <Action icon={ExternalLink} label={label('website')} href={familySearchPersonWebUrl(config, remoteId)} />
        </>
      ) : <Action icon={CloudUpload} label={label('upload')} onClick={onUpload} disabled={busy} />}
      <Action icon={Link2} label={label(remoteId ? 'changeId' : 'setId')} onClick={() => { setIdDraft(remoteId); setView('id'); }} />
      <Action icon={ListPlus} label={label('addTask')} onClick={() => setView('task')} />
    </div>
  );

  const list = Array.isArray(data) ? data : [];
  const title = view === 'menu' ? name : t(`familySearch.views.${view}`);

  let mainButton = <Button size="md" onClick={onClose}>{t('common.close')}</Button>;
  if (view === 'id') {
    mainButton = <Button size="md" variant="primary" disabled={busy || idDraft.trim() === remoteId} onClick={() => onLink(idDraft.trim())}>{t('common.save')}</Button>;
  } else if (view === 'task') {
    mainButton = <Button size="md" variant="primary" onClick={async () => { if (await onAddTask(entry, taskType)) back(); }}>{t('common.add')}</Button>;
  } else if (view === 'discussions') {
    mainButton = <Button size="md" disabled={busy} onClick={onNewDiscussion}>{t('familySearch.discussions.new')}</Button>;
  } else if (view === 'records' && list.length) {
    mainButton = <Button size="md" disabled={busy} onClick={onAllSeen}>{t('familySearch.records.markSeen')}</Button>;
  }

  return (
    <Sheet
      dialogRef={dialogRef}
      title={<bdi>{title}</bdi>}
      subtitle={view !== 'menu' ? <bdi>{name}</bdi> : remoteId ? <bdi dir="ltr">{remoteId}</bdi> : t('familySearch.notLinked')}
      ariaLabel={title}
      scroll="card"
      bodyClassName=""
      footerClassName="flex items-center justify-between gap-2"
      footer={(
        <>
          {view === 'menu' ? <span /> : (
            <Button size="md" onClick={back}>
              <ArrowLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
              {t('common.back')}
            </Button>
          )}
          {mainButton}
        </>
      )}
    >
      {problem ? <p role="alert" className="px-4 pt-4 text-sm text-destructive-text">{problem}</p> : null}
      {view === 'menu' ? menu : null}
      {view !== 'menu' && busy && !data ? <p role="status" className="p-4 text-sm text-muted-foreground">{t('familySearch.asking')}</p> : null}
      {Array.isArray(data) && !data.length ? <p className="p-4 text-sm text-muted-foreground">{t(`familySearch.empty.${view}`)}</p> : null}

      {view === 'id' ? (
        <label className="block p-4">
          <span className="mb-1 block text-sm">{t('familySearch.id.label')}</span>
          <Input dir="ltr" value={idDraft} placeholder="KW1-ABC" onChange={(event) => setIdDraft(event.target.value)} />
          <span className="mt-1 block text-xs text-muted-foreground">{t('familySearch.id.hint')}</span>
        </label>
      ) : null}

      {view === 'task' ? (
        <label className="block p-4">
          <span className="mb-1 block text-sm">{t('familySearch.tasks.kind')}</span>
          <Select value={taskType} onChange={setTaskType} ariaLabel={t('familySearch.tasks.kind')} options={TASK_TYPES.map((id) => ({ value: id, label: t(`settingsPage.connections.tasks.${id}`) }))} />
        </label>
      ) : null}

      {view === 'compare' && data ? (
        <ul className="divide-y divide-border px-4">
          {data.rows.map((row) => <CompareRow key={row.conclusion} row={row} busy={busy} onSync={onSync} />)}
        </ul>
      ) : null}

      {view === 'matches' && list.length ? (
        <ul className="divide-y divide-border px-4">
          {list.map((match) => (
            <li key={match.id} className="flex items-center gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium"><bdi>{match.title || t('familySearch.untitled')}</bdi></div>
                <div className="text-xs text-muted-foreground"><bdi dir="ltr">{match.personId || match.id}</bdi></div>
              </div>
              {match.personId && match.personId !== remoteId ? (
                <Button size="md" disabled={busy} onClick={() => onLink(match.personId)}>{t('familySearch.id.link')}</Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {view === 'records' && list.length ? (
        <ul className="divide-y divide-border px-4">
          {list.map((match) => (
            <li key={match.id} className="py-3">
              <div className="text-sm font-medium"><bdi>{match.title || t('familySearch.untitled')}</bdi></div>
              <Meta parts={[
                match.collection,
                match.score == null ? '' : t('familySearch.records.score', { score: match.score }),
                match.status ? t(`familySearch.records.status.${match.status}`) : '',
              ]} />
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="md" disabled={busy} onClick={() => onRecord(match, 'accepted')}>{t('familySearch.records.accepted')}</Button>
                <Button size="md" disabled={busy} onClick={() => onRecord(match, 'rejected')}>{t('familySearch.records.rejected')}</Button>
                <Button size="md" disabled={busy || match.status === 'pending'} onClick={() => onRecord(match, 'pending')}>{t('familySearch.records.pending')}</Button>
                <Button size="md" disabled={busy} onClick={() => onSaveSource(match)}>{t('familySearch.records.saveSource')}</Button>
                {/^https?:/i.test(match.url) ? (
                  <a href={match.url} target="_blank" rel="noopener noreferrer" className={buttonClasses({ size: 'md' })}>{t('common.open')}</a>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {view === 'discussions' && list.length ? (
        <ul className="divide-y divide-border px-4">
          {list.map((discussion, index) => {
            const id = discussion.resourceId || discussion.id || String(discussion.resource || '').split('/').pop();
            return (
              <li key={id || index} className="flex items-center gap-3 py-3">
                <span className="min-w-0 flex-1 text-sm font-medium"><bdi>{discussion.title || id || t('familySearch.untitled')}</bdi></span>
                {id ? <Button size="md" disabled={busy} onClick={() => onComment(id)}>{t('familySearch.discussions.addComment')}</Button> : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {view === 'history' && list.length ? (
        <>
          <ul className="divide-y divide-border px-4">
            {list.slice(0, HISTORY_ROWS).map((change) => (
              <li key={change.id} className="py-3">
                <div className="text-sm font-medium"><bdi>{change.title || t('familySearch.untitled')}</bdi></div>
                <Meta parts={[change.contributor, formatDateTime(change.updated || NaN, localization)]} />
              </li>
            ))}
          </ul>
          {list.length > HISTORY_ROWS ? (
            <p className="px-4 pb-4 text-xs text-muted-foreground">{t('familySearch.historyLimit', { limit: formatInteger(HISTORY_ROWS, localization) })}</p>
          ) : null}
        </>
      ) : null}
    </Sheet>
  );
}

function Meta({ parts }) {
  return (
    <div className="text-xs text-muted-foreground">
      {parts.filter(Boolean).map((part, index) => (
        <React.Fragment key={part}>{index ? ' · ' : ''}<bdi>{part}</bdi></React.Fragment>
      ))}
    </div>
  );
}

function CompareRow({ row, busy, onSync }) {
  const { t, localization } = useTranslation();
  const show = (raw) => {
    if (!raw) return <span className="text-muted-foreground">{t('familySearch.compare.nothing')}</span>;
    if (row.conclusion === 'gender') return t(raw === 'Female' ? 'familySearch.compare.female' : 'familySearch.compare.male');
    if (row.conclusion === 'birth' || row.conclusion === 'death') return <bdi>{formatEventDate(raw, localization) || raw}</bdi>;
    return <bdi>{raw}</bdi>;
  };
  // Where FamilySearch already has a value, sending ours replaces it.
  const actions = row.status === 'same' ? [] : row.actions.filter((action) => action !== 'upload' || !row.actions.includes('replace'));
  return (
    <li className="py-3 text-sm">
      <div className="font-medium">{t(`familySearch.sync.fields.${row.conclusion}`)}</div>
      {row.status === 'same' ? (
        <div className="mt-1 text-muted-foreground">{show(row.local)} · {t('familySearch.compare.same')}</div>
      ) : (
        <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
          <dt className="text-muted-foreground">{t('familySearch.compare.here')}</dt>
          <dd>{show(row.local)}</dd>
          <dt className="text-muted-foreground"><bdi>FamilySearch</bdi></dt>
          <dd>{show(row.remote)}</dd>
        </dl>
      )}
      {actions.length ? (
        <div className="mt-2 flex flex-wrap gap-2">
          {actions.map((action) => (
            <Button key={action} size="md" variant={action === 'delete' ? 'destructiveOutline' : 'secondary'} disabled={busy} onClick={() => onSync(row, action)}>
              {t(`familySearch.compare.actions.${action}`)}
            </Button>
          ))}
        </div>
      ) : null}
    </li>
  );
}

function Action({ icon: Icon, label, to, href, ...props }) {
  const className = 'flex min-h-12 w-full items-center gap-3 rounded-md px-3 py-2 text-start text-sm hover:bg-accent disabled:opacity-60';
  const content = (
    <>
      <Icon size={18} aria-hidden="true" className="shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">{label}</span>
      <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted-foreground rtl:rotate-180" />
    </>
  );
  if (to) return <Link to={to} className={className}>{content}</Link>;
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" className={className}>{content}</a>;
  return <button type="button" className={className} {...props}>{content}</button>;
}
