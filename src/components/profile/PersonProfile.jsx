/**
 * A person, for reading: who they are, their closest family, their life in
 * order, and what else is recorded. Empty parts are left out; "Add" offers
 * them instead.
 *
 * Shown beside the Persons list and as /person/:id until Edit is pressed.
 */
import React, { useMemo } from 'react';
import { Link } from 'react-router';
import { Bookmark, House, Lock, Plus } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { eventTypeLabel } from '../../lib/catalogs.js';
import { loadPersonProfile } from '../../lib/personProfile.js';
import { Gender } from '../../models/index.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { OldestAncestorsWidget } from '../editors/OldestAncestorsWidget.jsx';
import { Disclosure } from '../ui/Disclosure.jsx';
import { ToolbarOverflow } from '../ui/ToolbarOverflow.jsx';
import {
  AddChips, Avatar, Card, DetailsCard, Marks, MediaCard, NotesCard, PersonLink, RelativeGroup, SourcesCard, TimelineCard,
} from './parts.jsx';
import { useProfile } from './useProfile.js';

const loadWithPrivate = (id) => loadPersonProfile(id, { includePrivate: true });

/** The profile for `personId`, or undefined while loading, or null if none. */
export function usePersonProfile(personId, reloadKey) {
  return useProfile(loadWithPrivate, personId, reloadKey);
}

function childNote(t, gender) {
  if (gender === Gender.Male) return t('profile.son');
  if (gender === Gender.Female) return t('profile.daughter');
  return t('editor.person.relation.child');
}

function siblingNote(t, gender) {
  if (gender === Gender.Male) return t('profile.brother');
  if (gender === Gender.Female) return t('profile.sister');
  return t('editor.person.relation.sibling');
}

function FamilyCard({ profile, addPath }) {
  const { t, localization } = useTranslation();
  const { parents, siblings, unions } = profile;
  const none = !parents.length && !siblings.length && !unions.length;
  return (
    <Card
      title={t('glossary.family')}
      action={(
        <ToolbarOverflow label={t('profile.addRelative')} icon={Plus}>
          {({ close }) => ['father', 'mother', 'partner', 'son', 'daughter', 'brother', 'sister'].map((relation) => (
            <Link key={relation} to={addPath(relation)} onClick={close} className="block rounded-md px-2 py-2 text-sm hover:bg-accent">
              {t(`profile.add.${relation}`)}
            </Link>
          ))}
        </ToolbarOverflow>
      )}
    >
      {none ? <p className="text-sm text-muted-foreground">{t('profile.noFamily')}</p> : null}
      <div className="grid gap-4">
        {parents.map((family) => (
          <RelativeGroup key={family.familyId} title={t('persons.parents')}>
            <PersonLink person={family.father} note={t('glossary.father')} missing={t(family.fatherHidden ? 'profile.hidden' : 'profile.fatherUnknown')} />
            <PersonLink person={family.mother} note={t('glossary.mother')} missing={t(family.motherHidden ? 'profile.hidden' : 'profile.motherUnknown')} />
          </RelativeGroup>
        ))}
        {unions.map((union) => (
          <div key={union.familyId} className="grid gap-2">
            <RelativeGroup
              title={t('editor.person.relation.spouse')}
              action={(
                <Link to={`/family/${encodeURIComponent(union.familyId)}`} className="-my-1 py-1 text-sm text-interactive hover:underline">
                  {t('persons.openFamily')}
                </Link>
              )}
            >
              <PersonLink
                person={union.partner}
                note={union.marriageDate ? t('profile.married', { date: formatEventDate(union.marriageDate, localization) }) : ''}
                missing={t(union.partnerHidden ? 'profile.hidden' : 'editor.person.unknownPartner')}
              />
            </RelativeGroup>
            {union.children.length ? (
              <RelativeGroup title={t('profile.children', { count: union.children.length })}>
                {union.children.map((child) => <PersonLink key={child.recordName} person={child} note={childNote(t, child.gender)} />)}
              </RelativeGroup>
            ) : null}
          </div>
        ))}
        {siblings.length ? (
          <RelativeGroup title={t('profile.siblings', { count: siblings.length })}>
            {siblings.map((person) => <PersonLink key={person.recordName} person={person} note={siblingNote(t, person.gender)} />)}
          </RelativeGroup>
        ) : null}
      </div>
    </Card>
  );
}

function PersonDetails({ profile }) {
  const { t } = useTranslation();
  const rows = [
    ...profile.names.map((name) => ({ id: name.id, label: eventTypeLabel(name.type, t('editor.person.nameType')), value: name.value })),
    ...profile.facts.map((fact) => ({ id: fact.id, label: eventTypeLabel(fact.type, t('glossary.fact')), value: fact.value })),
    ...[['cemetery', profile.grave.cemetery], ['cemeteryLocation', profile.grave.location], ['graveNumber', profile.grave.number]]
      .filter(([, value]) => value)
      .map(([key, value]) => ({ id: key, label: t(`editor.person.${key}`), value })),
    ...profile.milk.flatMap((row) => [['nursingMother', row.nursingMotherId, row.nursingMotherName], ['milkFather', row.milkFatherId, row.milkFatherName], ['breastfedChild', row.childId, row.childName]]
      .filter(([, id]) => id && id !== profile.summary.recordName)
      .map(([key, id, value]) => ({ id: `${row.recordName}-${key}`, label: t(`persons.${key}`), value, to: `/person/${encodeURIComponent(id)}` }))),
    ...profile.tribes.map((item) => ({ id: item.id, label: t('nav.tribalAffiliations'), value: item.title, to: '/tribal-affiliations' })),
    ...profile.groups.map((item) => ({ id: item.id, label: t('profile.group'), value: item.title, to: '/groups' })),
    ...profile.stories.map((item) => ({ id: item.id, label: t('nav.stories'), value: item.title, to: '/stories' })),
    ...profile.todos.map((item) => ({ id: item.id, label: t('nav.todos'), value: item.title, to: '/todos' })),
    ...profile.references.map((item) => ({ id: item.id, label: t(`editor.person.refField.${item.id}`), value: item.value })),
  ];
  return <DetailsCard rows={rows} />;
}

/**
 *   profile   from usePersonProfile
 *   lineage   the patrilineal name line, when the reader wants it
 *   relation  how this person is related to the reader ("grandfather")
 *   actions   the page's buttons, drawn beside the name
 *   footer    more cards for the end of the first column
 *   editPath  (section) => where "Add a note" etc. lead
 */
export function PersonProfile({ profile, lineage, relation, actions, editPath, footer }) {
  const { t, localization } = useTranslation();
  const { summary } = profile;
  const id = summary.recordName;
  const addPath = useMemo(() => (kind) => `/person/new?relation=${kind}&anchor=${encodeURIComponent(id)}`, [id]);
  const dates = [
    summary.birthDate && t('profile.born', { date: formatEventDate(summary.birthDate, localization) }),
    summary.deathDate
      ? t('profile.died', { date: formatEventDate(summary.deathDate, localization) })
      : profile.isDeceased && t('profile.deceased'),
  ].filter(Boolean);
  const marks = [
    relation && { label: relation, strong: true },
    profile.isStartPerson && { icon: House, label: t('persons.startPerson') },
    profile.isBookmarked && { icon: Bookmark, label: t('persons.bookmarked') },
    profile.isPrivate && { icon: Lock, label: t('editor.person.private') },
    profile.outsideFamily && { label: t('persons.outsideFamily') },
    ...profile.labels.map((label) => ({ label: t(`labels.${label.id}`, { defaultValue: label.label }), color: label.color })),
  ].filter(Boolean);
  const addable = [
    ['events', 'event', profile.timeline], ['facts', 'fact', profile.facts], ['notes', 'note', profile.notes],
    ['sourceCitations', 'source', profile.sources], ['media', 'media', profile.media], ['additionalNames', 'name', profile.names],
  ].filter(([, , recorded]) => !recorded.length);

  return (
    <article className="@container mx-auto grid w-full max-w-5xl gap-4 p-4 md:p-6">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <Avatar summary={summary} size="lg" />
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-2xl font-semibold leading-snug text-balance">
            <bdi>{summary.fullName}</bdi>
          </h2>
          {lineage ? <p className="text-sm text-muted-foreground"><bdi>{lineage}</bdi></p> : null}
          <p className="mt-1 text-sm text-muted-foreground">
            {dates.length ? dates.map((line, index) => <span key={line}>{index ? ' · ' : ''}<bdi>{line}</bdi></span>) : t('profile.noDates')}
          </p>
          <Marks items={marks} />
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2 max-md:w-full">{actions}</div> : null}
      </header>

      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <FamilyCard profile={profile} addPath={addPath} />
          <MediaCard media={profile.media} ownerId={id} ownerType="Person" />
          {footer}
          {profile.parents.length ? (
            <Disclosure title={t('editor.person.oldestAncestors')}><OldestAncestorsWidget recordName={id} /></Disclosure>
          ) : null}
        </div>
        <div className="grid min-w-0 gap-4">
          <TimelineCard timeline={profile.timeline} />
          <PersonDetails profile={profile} />
          <NotesCard notes={profile.notes} />
          <SourcesCard sources={profile.sources} />
          <AddChips items={addable} editPath={editPath} />
        </div>
      </div>
    </article>
  );
}

export default PersonProfile;
