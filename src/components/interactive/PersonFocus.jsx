/**
 * The "Details" view: the focus person on one page, with their relatives and
 * events as text instead of a drawing. Pressing a relative moves the focus.
 */
import React from 'react';
import { Link } from 'react-router';
import { Pencil, UserPlus } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { eventTypeLabel } from '../../lib/catalogs.js';
import { formatInteger } from '../../lib/i18n.js';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { genderLabel, lifeSpanLabel } from '../../models/index.js';
import { BdiText, LtrText } from '../BdiText.jsx';
import { MiniTimeline } from '../MiniTimeline.jsx';
import { Button, buttonClasses } from '../ui/Button.jsx';
import { PopoverMenu } from '../ui/PopoverMenu.jsx';
import { AddRelativeItems } from './AddRelativeItems.jsx';
import { PersonTile } from './PersonTile.jsx';

const eventName = (event) => eventTypeLabel(event.fields?.conclusionType?.value || event.fields?.eventType?.value);

export function PersonFocus({ context, actions }) {
  const { t } = useTranslation();
  if (!context) return <p className="p-6 text-sm text-muted-foreground">{t('interactiveTree.pickFromList')}</p>;

  const self = context.selfSummary;
  const id = self.recordName;
  const parents = context.parents.flatMap((family) => [family.man, family.woman]).filter(Boolean);
  const partners = context.families.filter((family) => family.partner);
  const children = context.families.flatMap((family) => family.children).filter(Boolean);
  const tiles = (people) => people.map((person) => <PersonTile key={person.recordName} person={person} onPress={actions.focus} />);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-6 px-4 pb-8 pt-4 md:px-6">
        <header>
          <h2 className="text-xl font-semibold"><BdiText>{localizeNoName(self.fullName)}</BdiText></h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            <LtrText>{lifeSpanLabel(self) || t('interactiveTree.noLifeDates')}</LtrText> · {genderLabel(self.gender)}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link to={`/person/${encodeURIComponent(id)}`} className={buttonClasses({ variant: 'primary', className: 'max-md:h-11' })}>{t('common.open')}</Link>
            <Button className="max-md:h-11" onClick={() => actions.edit(id)}><Pencil size={15} aria-hidden="true" />{t('common.edit')}</Button>
            <PopoverMenu
              label={t('interactiveTree.addRelative')}
              align="start"
              className="max-md:h-11"
              trigger={<><UserPlus size={15} aria-hidden="true" />{t('interactiveTree.addRelative')}</>}
            >
              {({ close }) => <AddRelativeItems personId={id} onAdd={(request) => { close(); actions.addRelative(request); }} />}
            </PopoverMenu>
            <Button className="max-md:h-11" onClick={() => actions.ancestorChart(id)}>{t('interactiveTree.ancestorChart')}</Button>
            <Button className="max-md:h-11" onClick={() => actions.descendantChart(id)}>{t('interactiveTree.descendantChart')}</Button>
          </div>
        </header>

        <Section title={t('interactiveTree.navSection.parents')} count={parents.length} empty={t('editor.person.noParents')}>
          <Grid>{tiles(parents)}</Grid>
        </Section>
        <Section title={t('interactiveTree.navSection.partners')} count={partners.length} empty={t('personFocus.noPartners')}>
          <Grid>
            {partners.map(({ partner, family }) => (
              <div key={family.recordName} className="flex min-w-0 flex-col items-start gap-1">
                <PersonTile person={partner} onPress={actions.focus} className="w-full" />
                <button type="button" className="px-3 py-1 text-xs text-interactive hover:underline" onClick={() => actions.openFamily(family.recordName)}>
                  {t('interactiveTree.openFamily')}
                </button>
              </div>
            ))}
          </Grid>
        </Section>
        <Section title={t('interactiveTree.navSection.children')} count={children.length} empty={t('familyTreeView.noChildren')}>
          <Grid>{tiles(children)}</Grid>
        </Section>
        <Section title={t('editor.person.events')} count={context.events.length} empty={t('personFocus.noEvents')}>
          <MiniTimeline events={context.events.map((event) => ({ label: eventName(event), date: event.fields?.date?.value }))} />
          <ul className="mt-3 rounded-xl bg-card px-4 py-2">
            {context.events.map((event) => (
              <li key={event.recordName} className="flex flex-wrap gap-x-4 py-1.5 text-sm">
                <span className="w-40 shrink-0">{eventName(event)}</span>
                <span className="w-32 shrink-0 text-muted-foreground"><BdiText>{event.fields?.date?.value || ''}</BdiText></span>
                <span className="min-w-0 flex-1 text-muted-foreground"><BdiText>{event.fields?.description?.value || ''}</BdiText></span>
              </li>
            ))}
          </ul>
        </Section>
      </div>
    </div>
  );
}

function Section({ title, count, empty, children }) {
  const { localization } = useTranslation();
  return (
    <section>
      <h3 className="mb-2 text-base font-semibold">
        {title}
        {count ? <span className="ms-2 text-sm font-normal tabular-nums text-muted-foreground">{formatInteger(count, localization)}</span> : null}
      </h3>
      {count ? children : <p className="text-sm text-muted-foreground">{empty}</p>}
    </section>
  );
}

function Grid({ children }) {
  return <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,15rem),1fr))] gap-2">{children}</div>;
}

export default PersonFocus;
