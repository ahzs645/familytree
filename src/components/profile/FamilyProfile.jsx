/** A family, for reading: the couple, their children, and what is recorded. */
import React from 'react';
import { Link } from 'react-router';
import { Bookmark, Lock, Plus } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { labelForCatalogType, CHILD_RELATION_TYPES } from '../../lib/catalogs.js';
import { loadFamilyProfile } from '../../lib/familyProfile.js';
import { isNoName } from '../../lib/noName.js';
import { formatEventDate } from '../../utils/formatDate.js';
import { buttonClasses } from '../ui/Button.jsx';
import {
  AddChips, Card, DetailsCard, Marks, MediaCard, NotesCard, PersonLink, RelativeGroup, SourcesCard, TimelineCard,
} from './parts.jsx';
import { useProfile } from './useProfile.js';

export function useFamilyProfile(familyId, reloadKey) {
  return useProfile(loadFamilyProfile, familyId, reloadKey);
}

/** "Adoptive" when the child is not theirs by birth; both sides when they differ. */
function childNote(t, { fatherRelation, motherRelation }) {
  const name = (type) => (type && type !== 'Biological'
    ? t(`editor.family.childRelation.${type}`, { defaultValue: labelForCatalogType(CHILD_RELATION_TYPES, type) })
    : '');
  const father = name(fatherRelation);
  const mother = name(motherRelation);
  if (father === mother) return father;
  return [father && `${t('glossary.father')}: ${father}`, mother && `${t('glossary.mother')}: ${mother}`].filter(Boolean).join(' · ');
}

export function FamilyProfile({ profile, actions, editPath }) {
  const { t, localization } = useTranslation();
  const { id, man, woman, children } = profile;
  const names = [man.person, woman.person].filter((person) => person && !isNoName(person.fullName));
  const wedding = profile.marriageDate || profile.timeline.find((entry) => entry.type === 'Marriage' && entry.date)?.date;
  const anchor = man.person || woman.person;
  const addChild = (relation) => `/person/new?${new URLSearchParams({
    relation,
    anchor: anchor.recordName,
    ...(man.person && woman.person ? { partner: woman.person.recordName } : null),
  })}`;
  const marks = [
    profile.isBookmarked && { icon: Bookmark, label: t('persons.bookmarked') },
    profile.isPrivate && { icon: Lock, label: t('editor.person.private') },
    ...profile.labels.map((label) => ({ label: t(`labels.${label.id}`, { defaultValue: label.label }), color: label.color })),
  ].filter(Boolean);

  return (
    <article className="@container mx-auto grid w-full max-w-5xl gap-4 p-4 md:p-6">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <h2 className="text-2xl font-semibold leading-snug text-balance">
            {names.length
              ? names.map((person, index) => <React.Fragment key={person.recordName}>{index ? ' & ' : ''}<bdi>{person.fullName}</bdi></React.Fragment>)
              : t('families.family')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {[
              wedding ? t('profile.marriedOn', { date: formatEventDate(wedding, localization) }) : profile.isMarried && t('profile.marriedUndated'),
              t('profile.children', { count: children.length }),
            ].filter(Boolean).join(' · ')}
          </p>
          <Marks items={marks} />
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2 max-md:w-full">{actions}</div> : null}
      </header>

      <div className="grid items-start gap-4 @4xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <Card title={t('glossary.family')}>
            <div className="grid gap-4">
              <RelativeGroup title={t('editor.person.partners')}>
                <PersonLink person={man.person} missing={t(man.hidden ? 'profile.hidden' : 'editor.person.unknownPartner')} />
                <PersonLink person={woman.person} missing={t(woman.hidden ? 'profile.hidden' : 'editor.person.unknownPartner')} />
              </RelativeGroup>
              <RelativeGroup title={t('profile.children', { count: children.length })}>
                {children.map((child) => <PersonLink key={child.person.recordName} person={child.person} note={childNote(t, child)} />)}
              </RelativeGroup>
              {anchor ? (
                <div className="flex flex-wrap gap-2 px-2">
                  {['son', 'daughter'].map((relation) => (
                    <Link key={relation} to={addChild(relation)} className={buttonClasses({ size: 'sm', className: 'max-md:min-h-11' })}>
                      <Plus size={14} aria-hidden="true" />
                      {t(`profile.add.${relation}`)}
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          </Card>
          <MediaCard media={profile.media} ownerId={id} ownerType="Family" />
        </div>
        <div className="grid min-w-0 gap-4">
          <TimelineCard timeline={profile.timeline} title={t('eventEditor.familyEvents')} />
          <DetailsCard rows={profile.references.map((item) => ({ id: item.id, label: t(`editor.person.refField.${item.id}`), value: item.value }))} />
          <NotesCard notes={profile.notes} />
          <SourcesCard sources={profile.sources} />
          <AddChips
            editPath={editPath}
            items={[
              ['familyEvents', 'event', profile.timeline], ['notes', 'note', profile.notes], ['sourceCitations', 'source', profile.sources], ['media', 'media', profile.media],
            ].filter(([, , recorded]) => !recorded.length)}
          />
        </div>
      </div>
    </article>
  );
}

export default FamilyProfile;
