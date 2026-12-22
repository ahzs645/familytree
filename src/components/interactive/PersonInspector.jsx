import React, { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Crosshair, Ellipsis, GitFork, Network, Pencil, Trash2, UserPlus } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { localizeNoName } from '../../lib/personDisplayName.js';
import { buildPersonContext, getSiblings } from '../../lib/personContext.js';
import { cn } from '../../lib/utils.js';
import { Gender, lifeSpanLabel } from '../../models/index.js';
import { BdiText, LtrText } from '../BdiText.jsx';
import { Button, buttonClasses } from '../ui/Button.jsx';
import { PopoverDivider, PopoverItem, PopoverMenu } from '../ui/PopoverMenu.jsx';
import { SidePanel } from '../ui/SidePanel.jsx';
import { AddRelativeItems } from './AddRelativeItems.jsx';

const GENDER_DOT = {
  [Gender.Male]: 'bg-[hsl(var(--male))]',
  [Gender.Female]: 'bg-[hsl(var(--female))]',
};

function usePersonDetails(personId, version) {
  const [details, setDetails] = useState(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      buildPersonContext(personId, { onScreen: true, includeSelf: true }),
      getSiblings(personId, { onScreen: true }),
    ]).then(([context, siblings]) => { if (!cancelled) setDetails(context ? { ...context, siblings } : null); });
    return () => { cancelled = true; };
  }, [personId, version]);
  return details;
}

const uniquePeople = (people) => [...new Map(people.filter(Boolean).map((person) => [person.recordName, person])).values()];

/**
 * Who the selected person is, their closest relatives, and what can be done
 * with them. Beside the canvas on a desktop, a sheet over it on a phone.
 *
 *   relation   what they are to the focus person, when known
 *   actions    see InteractiveTreeApp
 */
export function PersonInspector({ personId, isFocus, relation, version = 0, actions, onSelect, onClose }) {
  const { t } = useTranslation();
  const details = usePersonDetails(personId, version);
  if (!details) return <SidePanel title={t('common.loading')} label={t('interactiveTree.details')} onClose={onClose} />;

  const self = details.selfSummary;
  const partners = uniquePeople(details.families.map((family) => family.partner));
  const familyOf = new Map(details.families.map((family) => [family.partner?.recordName, family.family.recordName]));
  const about = [lifeSpanLabel(self) ? <LtrText key="dates">{lifeSpanLabel(self)}</LtrText> : t('interactiveTree.noLifeDates')];
  if (isFocus) about.push(t('interactiveTree.isFocus'));
  else if (relation) about.push(relation);

  return (
    <SidePanel
      label={t('interactiveTree.details')}
      onClose={onClose}
      className="max-wide:max-h-[52%]"
      title={(
        <>
          <span className="line-clamp-2"><BdiText>{localizeNoName(self.fullName)}</BdiText></span>
          <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
            {about.map((part, index) => <React.Fragment key={index}>{index ? ' · ' : null}{part}</React.Fragment>)}
          </span>
        </>
      )}
    >
      <div className="flex flex-wrap gap-2">
        <Link to={`/person/${encodeURIComponent(personId)}`} className={buttonClasses({ variant: 'primary', className: 'max-md:h-11' })}>
          {t('common.open')}
        </Link>
        <Button className="max-md:h-11" onClick={() => actions.edit(personId)}>
          <Pencil size={15} aria-hidden="true" />
          {t('common.edit')}
        </Button>
        <PopoverMenu
          label={t('interactiveTree.addRelative')}
          align="start"
          className="max-md:h-11"
          trigger={<><UserPlus size={15} aria-hidden="true" />{t('interactiveTree.addRelative')}</>}
        >
          {({ close }) => <AddRelativeItems personId={personId} onAdd={(request) => { close(); actions.addRelative(request); }} />}
        </PopoverMenu>
        {isFocus ? null : (
          <Button className="max-md:h-11" onClick={() => actions.focus(personId)}>
            <Crosshair size={15} aria-hidden="true" />
            {t('interactiveTree.makeFocus')}
          </Button>
        )}
        <PopoverMenu label={t('interactiveTree.moreActions')} className="max-md:h-11 max-md:w-11">
          {({ close }) => {
            const run = (action) => () => { close(); action(personId); };
            return (
              <>
                <PopoverItem icon={Network} onClick={run(actions.ancestorChart)}>{t('interactiveTree.ancestorChart')}</PopoverItem>
                <PopoverItem icon={GitFork} onClick={run(actions.descendantChart)}>{t('interactiveTree.descendantChart')}</PopoverItem>
                <PopoverItem icon={Ellipsis} onClick={run(actions.editInfluential)}>{t('interactiveTree.editInfluential')}</PopoverItem>
                <PopoverDivider />
                <PopoverItem icon={Trash2} destructive onClick={run(actions.deletePerson)}>{t('interactiveTree.deletePerson')}</PopoverItem>
              </>
            );
          }}
        </PopoverMenu>
      </div>

      <Relatives title={t('interactiveTree.navSection.parents')} people={uniquePeople(details.parents.flatMap((family) => [family.man, family.woman]))} onSelect={onSelect} />
      <Relatives
        title={t('interactiveTree.navSection.partners')}
        people={partners}
        onSelect={onSelect}
        aside={(person) => (
          <Link to={`/family/${encodeURIComponent(familyOf.get(person.recordName))}`} className="shrink-0 px-2 py-2 text-xs text-interactive hover:underline">
            {t('interactiveTree.familyLink')}
          </Link>
        )}
      />
      <Relatives title={t('interactiveTree.navSection.children')} people={uniquePeople(details.families.flatMap((family) => family.children))} onSelect={onSelect} />
      <Relatives title={t('interactiveTree.brothersAndSisters')} people={details.siblings} onSelect={onSelect} />
    </SidePanel>
  );
}

/** Links, so a relative can be opened in a new tab; a plain press selects. */
function Relatives({ title, people, onSelect, aside }) {
  const { localization } = useTranslation();
  if (!people.length) return null;
  return (
    <section className="mt-5">
      <h3 className="mb-1 text-xs text-muted-foreground">
        {title}
        {people.length > 1 ? <span className="ms-1.5 tabular-nums">{formatInteger(people.length, localization)}</span> : null}
      </h3>
      <ul className="-mx-2">
        {people.map((person) => (
          <li key={person.recordName} className="flex items-center">
            <Link
              to={`/tree?person=${encodeURIComponent(person.recordName)}`}
              onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                event.preventDefault();
                onSelect(person.recordName);
              }}
              className="flex min-h-9 min-w-0 flex-1 items-center gap-2.5 rounded-md px-2 py-1 hover:bg-accent max-md:min-h-11"
            >
              <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full', GENDER_DOT[person.gender] || 'bg-[hsl(var(--unknown))]')} />
              <span className="min-w-0 flex-1 truncate text-sm"><BdiText>{localizeNoName(person.fullName)}</BdiText></span>
              <span className="shrink-0 text-xs tabular-nums text-muted-foreground"><LtrText>{lifeSpanLabel(person)}</LtrText></span>
            </Link>
            {aside?.(person)}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default PersonInspector;
