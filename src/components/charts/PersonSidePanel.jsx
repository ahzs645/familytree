/**
 * The person pressed in a chart: their dates, closest relatives, events and
 * facts, and "draw for this person". Everything else is on their own page.
 */
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Palette, UserRound } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { eventTypeLabel } from '../../lib/catalogs.js';
import { buildPersonContext } from '../../lib/personContext.js';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { readConclusionType, readField } from '../../lib/schema.js';
import { genderLabel, lifeSpanLabel } from '../../models/index.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { BdiText, LtrText } from '../BdiText.jsx';
import { Button, buttonClasses } from '../ui/Button.jsx';
import { SidePanel } from '../ui/SidePanel.jsx';

export function PersonSidePanel({ recordName, isRoot, onClose, onSelect, onDrawFor, onStyle }) {
  const { t } = useTranslation();
  // undefined while loading, null when there is no such person.
  const [context, setContext] = useState(undefined);

  useEffect(() => {
    let cancelled = false;
    buildPersonContext(recordName)
      .then((result) => { if (!cancelled) setContext(result || null); })
      .catch(() => { if (!cancelled) setContext(null); });
    return () => { cancelled = true; };
  }, [recordName]);

  const self = context?.selfSummary;
  if (!self) return <SidePanel title={context === undefined ? t('common.loading') : t('charts.personNotFound')} onClose={onClose} />;

  const parents = context.parents.flatMap((family) => [family.man, family.woman]);
  const partners = context.families.map((family) => family.partner);
  const children = context.families.flatMap((family) => family.children);

  return (
    <SidePanel
      onClose={onClose}
      className="max-wide:max-h-[52%]"
      label={localizeNoName(self.fullName)}
      title={(
        <>
          <span className="line-clamp-2"><BdiText>{localizeNoName(self.fullName)}</BdiText></span>
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
            {lifeSpanLabel(self) ? <><LtrText>{lifeSpanLabel(self)}</LtrText> · </> : null}{genderLabel(self.gender)}
          </span>
        </>
      )}
    >
      <div className="flex flex-wrap gap-2">
        {isRoot ? null : <Button variant="primary" className="max-md:h-11" onClick={() => onDrawFor(recordName)}>{t('charts.useThisPerson')}</Button>}
        <Link to={`/person/${encodeURIComponent(recordName)}`} className={buttonClasses({ className: 'max-md:h-11' })}>
          <UserRound size={15} aria-hidden="true" />
          {t('common.open')}
        </Link>
        {onStyle ? (
          <Button className="max-md:h-11" onClick={onStyle}><Palette size={15} aria-hidden="true" />{t('charts.styleBox')}</Button>
        ) : null}
      </div>
      <Relatives title={t('interactiveTree.navSection.parents')} people={parents} onSelect={onSelect} />
      <Relatives title={t('interactiveTree.navSection.partners')} people={partners} onSelect={onSelect} />
      <Relatives title={t('interactiveTree.navSection.children')} people={children} onSelect={onSelect} />
      <Records title={t('editor.person.events')} records={context.events} valueOf={(event) => formatEventDate(readField(event, 'date')) || readField(event, 'date')} />
      <Records title={t('charts.facts')} records={context.facts} valueOf={(fact) => readField(fact, ['value', 'description'])} />
    </SidePanel>
  );
}

function Group({ title, children }) {
  return (
    <section className="mt-5">
      <h3 className="mb-1 text-xs text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Relatives({ title, people, onSelect }) {
  const known = [...new Map(people.filter(Boolean).map((person) => [person.recordName, person])).values()];
  if (!known.length) return null;
  return (
    <Group title={title}>
      <ul className="-mx-2">
        {known.map((person) => (
          <li key={person.recordName}>
            <button
              type="button"
              onClick={() => onSelect(person)}
              className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2 text-start text-sm hover:bg-accent max-md:min-h-11"
            >
              <span className="min-w-0 flex-1 truncate"><BdiText>{localizeNoName(person.fullName)}</BdiText></span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground"><LtrText>{lifeSpanLabel(person)}</LtrText></span>
            </button>
          </li>
        ))}
      </ul>
    </Group>
  );
}

function Records({ title, records, valueOf }) {
  if (!records?.length) return null;
  return (
    <Group title={title}>
      <dl className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-3 gap-y-1.5 text-sm">
        {records.map((record) => (
          <React.Fragment key={record.recordName}>
            <dt className="text-muted-foreground">{eventTypeLabel(readConclusionType(record))}</dt>
            <dd className="min-w-0 break-words"><BdiText>{String(valueOf(record) || '')}</BdiText></dd>
          </React.Fragment>
        ))}
      </dl>
    </Group>
  );
}

export default PersonSidePanel;
