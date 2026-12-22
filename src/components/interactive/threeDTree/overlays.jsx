import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Crosshair, ExternalLink, GitFork, Info, Network, Pencil, Trash2, UserPlus, UsersRound } from 'lucide-react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { lifeSpanLabel } from '../../../models/index.js';
import { localizeNoName } from '../../../lib/personDisplayName.js';
import { cn } from '../../../lib/utils.js';
import { BdiText, LtrText } from '../../BdiText.jsx';
import { PopoverDivider, PopoverItem } from '../../ui/PopoverMenu.jsx';
import { AddRelativeItems } from '../AddRelativeItems.jsx';

function PersonLines({ person }) {
  const { t } = useTranslation();
  return (
    <>
      <span className="block truncate text-sm font-medium"><BdiText>{localizeNoName(person?.fullName)}</BdiText></span>
      <span className="block text-xs text-muted-foreground"><LtrText>{lifeSpanLabel(person) || t('interactiveTree.noLifeDates')}</LtrText></span>
    </>
  );
}

export function PersonHoverCard({ person, x, y }) {
  const position = clampMenuToViewport(x + 14, y + 14, 220, 56);
  return (
    <div
      className="pointer-events-none fixed z-40 max-w-[220px] rounded-lg bg-popover px-3 py-2 text-popover-foreground shadow-lg"
      style={position}
    >
      <PersonLines person={person} />
    </div>
  );
}

const MENU_WIDTH = 256;
const MENU_MAX_HEIGHT = 420;
const MENU_GUTTER = 8;

/**
 * Keep a point-anchored menu fully on screen. Flips to the other side of the
 * anchor when there is no room, then clamps, so it never hangs off an edge.
 */
export function clampMenuToViewport(x, y, width, height, viewport = null) {
  const view = viewport || {
    width: typeof window === 'undefined' ? width + MENU_GUTTER * 2 : window.innerWidth,
    height: typeof window === 'undefined' ? height + MENU_GUTTER * 2 : window.innerHeight,
  };
  const maxLeft = Math.max(MENU_GUTTER, view.width - width - MENU_GUTTER);
  const maxTop = Math.max(MENU_GUTTER, view.height - height - MENU_GUTTER);
  const left = x + width + MENU_GUTTER > view.width ? x - width : x;
  const top = y + height + MENU_GUTTER > view.height ? y - height : y;
  return {
    left: Math.round(Math.min(Math.max(left, MENU_GUTTER), maxLeft)),
    top: Math.round(Math.min(Math.max(top, MENU_GUTTER), maxTop)),
  };
}

/** Right click, or a long press, on a person in any of the tree views. */
export function PersonContextMenu({ node, person, x, y, actions, onClose }) {
  const { t } = useTranslation();
  const [addOpen, setAddOpen] = useState(false);
  const menuRef = useRef(null);
  useEffect(() => {
    menuRef.current?.focus();
    const onPress = (event) => { if (!menuRef.current?.contains(event.target)) onClose?.(); };
    const onKey = (event) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onClose?.();
    };
    document.addEventListener('pointerdown', onPress);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', onPress);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);
  const id = person?.recordName;
  const familyId = selectableFamilyId(node);
  const run = (action, value = id) => () => {
    onClose?.();
    action?.(value);
  };
  return (
    <div
      ref={menuRef}
      tabIndex={-1}
      className="fixed z-50 outline-none max-h-[min(420px,80dvh)] w-64 overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-xl"
      style={clampMenuToViewport(x, y, MENU_WIDTH, MENU_MAX_HEIGHT)}
      onPointerDown={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.preventDefault()}
      role="dialog"
      aria-label={localizeNoName(person?.fullName)}
    >
      <div className="px-2.5 pb-1.5 pt-1"><PersonLines person={person} /></div>
      <PopoverItem icon={Info} onClick={run(actions.select)}>{t('interactiveTree.showInfo')}</PopoverItem>
      <PopoverItem icon={Crosshair} onClick={run(actions.focus)}>{t('interactiveTree.makeFocus')}</PopoverItem>
      <PopoverItem icon={ExternalLink} onClick={run(actions.open)}>{t('interactiveTree.openPerson')}</PopoverItem>
      <PopoverItem icon={Pencil} onClick={run(actions.edit)}>{t('common.edit')}</PopoverItem>
      {familyId ? <PopoverItem icon={UsersRound} onClick={run(actions.openFamily, familyId)}>{t('interactiveTree.openFamily')}</PopoverItem> : null}
      <PopoverDivider />
      <button
        type="button"
        aria-expanded={addOpen}
        onClick={() => setAddOpen((open) => !open)}
        className="flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-sm hover:bg-accent max-md:min-h-11"
      >
        <UserPlus size={16} aria-hidden="true" className="shrink-0 text-muted-foreground" />
        <span className="flex-1">{t('interactiveTree.addRelative')}</span>
        <ChevronDown size={14} aria-hidden="true" className={cn('text-muted-foreground transition-transform', addOpen && 'rotate-180')} />
      </button>
      {addOpen ? (
        <div className="ps-6"><AddRelativeItems personId={id} onAdd={(request) => { onClose?.(); actions.addRelative(request); }} /></div>
      ) : null}
      <PopoverDivider />
      <PopoverItem icon={Network} onClick={run(actions.ancestorChart)}>{t('interactiveTree.ancestorChart')}</PopoverItem>
      <PopoverItem icon={GitFork} onClick={run(actions.descendantChart)}>{t('interactiveTree.descendantChart')}</PopoverItem>
      <PopoverItem onClick={run(actions.editInfluential)} className="ps-9">{t('interactiveTree.editInfluential')}</PopoverItem>
      {node?.status?.familySearch ? (
        <PopoverItem onClick={run(actions.familySearch)} className="ps-9">{t('interactiveTree.displayFamilySearch')}</PopoverItem>
      ) : null}
      <PopoverDivider />
      <PopoverItem icon={Trash2} destructive onClick={run(actions.deletePerson)}>{t('interactiveTree.deletePerson')}</PopoverItem>
      {familyId ? <PopoverItem destructive className="ps-9" onClick={run(actions.deleteFamily, familyId)}>{t('interactiveTree.deleteFamily')}</PopoverItem> : null}
    </div>
  );
}

function selectableFamilyId(node) {
  const id = node?.familyBlockId;
  if (!id || id === 'root' || id.startsWith?.('leaf:')) return null;
  return id;
}
