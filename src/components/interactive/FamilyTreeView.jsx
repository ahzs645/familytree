import React from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { cn } from '../../lib/utils.js';
import { PersonTile } from './PersonTile.jsx';
import { usePersonPress } from './usePersonPress.js';

/** Parents, siblings, partners and children around one person, as tiles. */
export function FamilyTreeView({ model, selectedId, actions, menu }) {
  const { t } = useTranslation();
  const press = usePersonPress({ onSelect: actions.select, onFocus: actions.focus });
  if (!model) return <div className="grid h-full place-items-center p-6 text-sm text-muted-foreground">{t('familyTreeView.pickPerson')}</div>;

  const siblings = model.siblings.filter((person) => person.recordName !== model.subject.recordName);
  const tile = (person, props) => (
    <PersonTile
      key={person.recordName}
      person={person}
      node={{ familyBlockId: person.familyRecordName }}
      note={person.relationToSubject && person.relationToSubject !== 'Self' ? t(`relations.${person.relationToSubject}`, { defaultValue: person.relationToSubject }) : ''}
      selected={person.recordName === selectedId}
      onPress={press}
      menu={menu}
      {...props}
    />
  );

  return (
    <div className="@container h-full overflow-y-auto">
      <div className="mx-auto flex min-h-full max-w-6xl flex-col justify-center gap-6 px-4 pb-8 pt-4 @3xl:gap-0 md:px-6">
        <Group title={t('interactiveTree.navSection.parents')} empty={t('editor.person.noParents')} center>
          {model.parents.map((person) => tile(person, { className: '@md:w-60' }))}
        </Group>
        <Line show={model.parents.length > 0} />
        <div className="grid items-center gap-6 @3xl:grid-cols-[minmax(0,1fr)_15rem_minmax(0,1fr)]">
          <Group title={t('familyTreeView.siblings')} empty={t('familyTreeView.noSiblings')} className="max-@3xl:order-2">
            {siblings.map((person) => tile(person, { className: '@md:w-56' }))}
          </Group>
          {tile(model.subject, { emphasis: true, className: 'min-h-20 max-@3xl:order-1' })}
          <Group title={t('familyTreeView.spouses')} empty={t('familyTreeView.noSpouses')} className="max-@3xl:order-3">
            {model.spouses.map((person) => (
              <div key={`${person.familyRecordName}:${person.recordName}`} className="flex w-full min-w-0 flex-col gap-1">
                {tile(person)}
                <span className="flex flex-wrap items-center gap-x-2 px-3 text-xs text-muted-foreground">
                  <span>{person.dateOfMarriage ? t('familyTreeView.married', { date: person.dateOfMarriage }) : t('familyTreeView.noMarriageDate')}</span>
                  {person.dateOfDivorce ? <span>{t('familyTreeView.divorced', { date: person.dateOfDivorce })}</span> : null}
                  {person.familyRecordName ? (
                    <button type="button" className="py-1 text-interactive hover:underline" onClick={() => actions.openFamily(person.familyRecordName)}>
                      {t('interactiveTree.openFamily')}
                    </button>
                  ) : null}
                </span>
              </div>
            ))}
          </Group>
        </div>
        <Line show={model.children.length > 0} />
        <Group title={t('interactiveTree.navSection.children')} empty={t('familyTreeView.noChildren')} center>
          {model.children.map((person) => tile(person, { className: '@md:w-60' }))}
        </Group>
      </div>
    </div>
  );
}

function Group({ title, empty, center = false, className, children }) {
  const people = React.Children.toArray(children);
  return (
    <section className={className}>
      <h2 className={cn('mb-2 text-sm text-muted-foreground', center && '@3xl:text-center')}>{title}</h2>
      {people.length ? (
        <div className={cn('grid gap-2 @md:flex @md:flex-wrap', center && '@3xl:justify-center')}>{people}</div>
      ) : (
        <p className={cn('text-sm text-muted-foreground', center && '@3xl:text-center')}>{empty}</p>
      )}
    </section>
  );
}

/** The line from one generation to the next, where they are drawn one above the other. */
function Line({ show }) {
  return <div aria-hidden="true" className={cn('mx-auto hidden h-8 w-px @3xl:my-2 @3xl:block', show && 'bg-input')} />;
}

export default FamilyTreeView;
