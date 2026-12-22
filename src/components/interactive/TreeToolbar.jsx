import React, { useEffect, useState } from 'react';
import { Check, Download, GitFork, Layers, List, Maximize, Minus, Network, Plus, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { cn } from '../../lib/utils.js';
import { PersonPicker } from '../charts/PersonPicker.jsx';
import { Button } from '../ui/Button.jsx';
import { PageHeader } from '../ui/PageHeader.jsx';
import { PopoverDivider, PopoverItem, PopoverMenu } from '../ui/PopoverMenu.jsx';
import { Select } from '../ui/Select.jsx';
import { MAX_ANCESTOR_GENERATIONS, MAX_DESCENDANT_GENERATIONS, MAX_SIBLING_GENERATIONS, MIN_GENERATIONS } from './threeDTree/constants.js';
import { GRAPH_VIEW_MODES, MORE_VIEW_MODES, PRIMARY_VIEW_MODES, TREE_VIEW_MODES } from './treeViewMode.js';

/**
 * The one bar above every tree view: which view, whose tree, how many
 * generations, and everything rarer behind the overflow button.
 */
export function TreeToolbar({
  isMobile,
  viewMode,
  onViewMode,
  persons,
  activeId,
  onFocus,
  options,
  onOptions,
  onShowOptions,
  showPeople,
  onTogglePeople,
  onFullScreen,
  onSaveImage,
  actions,
}) {
  const { t } = useTranslation();
  const viewName = (id) => t(`interactiveTree.view.${id}`);
  const more = MORE_VIEW_MODES.includes(viewMode);
  const hasOptions = viewMode === 'three' || viewMode === 'flat';

  return (
    <PageHeader title={t('interactiveTree.heading')} className="max-md:flex-nowrap max-md:py-2">
      {isMobile ? (
        <Select
          value={viewMode}
          onChange={onViewMode}
          options={TREE_VIEW_MODES.map((id) => ({ value: id, label: viewName(id) }))}
          ariaLabel={t('interactiveTree.viewMode')}
          className="w-28 shrink-0"
        />
      ) : (
        <div className="flex items-center gap-0.5 rounded-lg bg-secondary p-0.5" role="group" aria-label={t('interactiveTree.viewMode')}>
          {PRIMARY_VIEW_MODES.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={viewMode === id}
              onClick={() => onViewMode(id)}
              className={cn(
                'h-7 rounded-md px-3 text-sm',
                viewMode === id ? 'bg-background font-medium text-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {viewName(id)}
            </button>
          ))}
          <PopoverMenu
            label={t('interactiveTree.moreViews')}
            align="start"
            chevron
            variant="ghost"
            className={cn('h-7 px-3 text-sm font-normal', more ? 'bg-background font-medium text-foreground' : 'text-muted-foreground')}
            trigger={more ? viewName(viewMode) : t('interactiveTree.moreViews')}
          >
            {({ close }) => MORE_VIEW_MODES.map((id) => (
              <PopoverItem key={id} checked={viewMode === id} onClick={() => { close(); onViewMode(id); }}>
                <span className="block">{viewName(id)}</span>
                <span className="block text-xs text-muted-foreground">{t(`interactiveTree.viewHint.${id}`)}</span>
              </PopoverItem>
            ))}
          </PopoverMenu>
        </div>
      )}

      <PersonPicker
        persons={persons}
        value={activeId}
        onChange={onFocus}
        ariaLabel={t('interactiveTree.jumpTo')}
        placeholder={t('interactiveTree.jumpTo')}
        className="max-w-none flex-1 md:max-w-64"
        triggerClassName="md:h-8"
      />

      <div className="ms-auto flex items-center gap-2">
        {GRAPH_VIEW_MODES.includes(viewMode) ? (
          <PopoverMenu
            label={t('treeOptions.group.generations')}
            trigger={<><Layers size={16} aria-hidden="true" /><span className="max-lg:hidden">{t('treeOptions.group.generations')}</span></>}
            className="max-md:w-10 max-md:px-0"
          >
            <GenerationSteppers options={options} onOptions={onOptions} siblings={viewMode !== 'canvas'} />
          </PopoverMenu>
        ) : null}
        <PopoverMenu label={t('interactiveTree.treeMenu')}>
          {({ close }) => {
            const run = (action) => () => { close(); action(); };
            return (
              <>
                {hasOptions ? <PopoverItem icon={SlidersHorizontal} onClick={run(onShowOptions)}>{t('treeOptions.title')}</PopoverItem> : null}
                <PopoverItem icon={List} checked={showPeople} onClick={run(onTogglePeople)}>{t('interactiveTree.showPeople')}</PopoverItem>
                <PopoverItem icon={Maximize} onClick={run(onFullScreen)}>{t('interactiveTree.fullScreen')}</PopoverItem>
                {viewMode === 'three' ? <PopoverItem icon={Download} onClick={run(onSaveImage)}>{t('interactiveTree.saveAsImage')}</PopoverItem> : null}
                <PopoverDivider />
                <PopoverItem icon={Network} onClick={run(() => actions.ancestorChart(activeId))}>{t('interactiveTree.ancestorChart')}</PopoverItem>
                <PopoverItem icon={GitFork} onClick={run(() => actions.descendantChart(activeId))}>{t('interactiveTree.descendantChart')}</PopoverItem>
              </>
            );
          }}
        </PopoverMenu>
      </div>
    </PageHeader>
  );
}

function GenerationSteppers({ options, onOptions, siblings }) {
  const rows = [
    ['ancestorGenerations', MIN_GENERATIONS, MAX_ANCESTOR_GENERATIONS],
    ['descendantGenerations', 0, MAX_DESCENDANT_GENERATIONS],
    ...(siblings ? [['siblingGenerations', 0, MAX_SIBLING_GENERATIONS]] : []),
  ];
  return (
    <div className="flex w-64 flex-col gap-1 p-1.5">
      {rows.map(([key, min, max]) => (
        <Stepper
          key={key}
          name={key}
          value={options[key]}
          min={min}
          max={max}
          onChange={(value) => onOptions((current) => ({ ...current, [key]: value }))}
        />
      ))}
    </div>
  );
}

function Stepper({ name, value, min, max, onChange }) {
  const { t, localization } = useTranslation();
  const label = t(`treeOptions.${name}`);
  return (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <span className="min-w-0 flex-1 text-sm">{label}</span>
      <Button size="icon" className="max-md:h-11 max-md:w-11" disabled={value <= min} aria-label={t('interactiveTree.fewer', { name: label })} onClick={() => onChange(value - 1)}>
        <Minus size={15} aria-hidden="true" />
      </Button>
      <span className="w-7 text-center text-sm tabular-nums" aria-live="polite">{formatInteger(value, localization)}</span>
      <Button size="icon" className="max-md:h-11 max-md:w-11" disabled={value >= max} aria-label={t('interactiveTree.moreOf', { name: label })} onClick={() => onChange(value + 1)}>
        <Plus size={15} aria-hidden="true" />
      </Button>
    </div>
  );
}

/** Set once the hint has been dismissed, on this device. */
const HINT_KEY = 'cloudtreeweb:tree-hint-seen';

/** How the tree is used, said once in words instead of on every canvas. */
export function TreeHint({ hidden }) {
  const { t } = useTranslation();
  const [seen, setSeen] = useState(() => {
    try { return window.localStorage.getItem(HINT_KEY) === '1'; } catch { return true; }
  });
  const dismiss = () => {
    setSeen(true);
    try { window.localStorage.setItem(HINT_KEY, '1'); } catch { /* shown again next time */ }
  };
  useEffect(() => {
    if (hidden && !seen) dismiss();
  }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps
  if (seen) return null;
  return (
    <div className="absolute bottom-3 start-3 z-20 flex max-w-[min(24rem,calc(100%-1.5rem))] max-sm:bottom-[4.75rem] items-center gap-2 rounded-xl bg-popover py-1 ps-3 pe-1 text-sm text-popover-foreground shadow-md">
      <span className="min-w-0 flex-1">{t('interactiveTree.hint')}</span>
      <Button variant="ghost" size="icon" className="max-md:h-11 max-md:w-11" aria-label={t('common.dismiss')} onClick={dismiss}>
        <Check size={16} aria-hidden="true" />
      </Button>
    </div>
  );
}

export default TreeToolbar;
