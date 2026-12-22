import React, { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../../lib/i18n.js';
import { cn } from '../../../lib/utils.js';
import { Button } from '../../ui/Button.jsx';
import { Select } from '../../ui/Select.jsx';
import { SidePanel } from '../../ui/SidePanel.jsx';
import {
  APPEARANCE_MODES,
  BOTTOM_PLANE_MODES,
  BOX_ALIGNMENTS,
  CAMERA_MODES,
  CHILD_SORTING_MODES,
  CONNECTION_COLOR_MODES,
  FLAT_BACKGROUND_STYLES,
  GENERATION_BAND_COLOR_MODES,
  GENERATION_BAND_STYLES,
  GENERATION_DIRECTIONS,
  GROUND_COLOR_MODES,
  LIGHTING_MODES,
  MAX_ANCESTOR_GENERATIONS,
  MAX_DESCENDANT_GENERATIONS,
  MAX_MINIFICATION_START,
  MAX_SIBLING_GENERATIONS,
  MIN_GENERATIONS,
  NUMBERING_SYSTEMS,
  OPTIONS_PANEL_STATE_STORAGE_KEY,
  ORDINANCES_MODES,
  PERSON_COLORING_MODES,
  PERSON_IMAGE_STYLES,
  PERSON_STYLES,
} from './constants.js';

const select = (key, list, choices, extra) => ({ type: 'select', key, list, choices, ...extra });
const slider = (key, min, max, step, unit, extra) => ({ type: 'slider', key, min, max, step, unit, ...extra });
const toggle = (key, extra) => ({ type: 'toggle', key, ...extra });
const color = (key, when) => ({ type: 'color', key, when });
/** Read by the flat view as well; everything unmarked is 3D only. */
const FLAT = { flat: true };

// Every row's name is `treeOptions.<key>`, every choice's
// `treeOptions.<list>.<id>`.
const GROUPS = [
  ['people', [
    select('personStyle', 'personStyles', PERSON_STYLES),
    select('personImageStyle', 'personImageStyles', PERSON_IMAGE_STYLES, FLAT),
    select('personColoringMode', 'personColors', PERSON_COLORING_MODES, FLAT),
    { ...color('personCustomColor', (o) => o.personColoringMode === 'customColor'), ...FLAT },
    select('childSortingMode', 'childSorting', CHILD_SORTING_MODES, FLAT),
    slider('personWidth', 0.6, 1.6, 0.05, 'percent'),
    slider('personSaturation', 0, 1.5, 0.05, 'percent', FLAT),
    toggle('highlightLivingPersons'),
    toggle('desaturatePartnerAncestors'),
  ]],
  ['information', [
    toggle('displayLabels'),
    toggle('displayBirthDate', FLAT),
    toggle('displayDeathDate', FLAT),
    toggle('displayKinships', FLAT),
    toggle('displayPersonGroups', FLAT),
    toggle('displayEventDescription', FLAT),
    toggle('displayNumberingSystem', FLAT),
    { ...select('numberingSystem', 'numbering', NUMBERING_SYSTEMS, FLAT), when: (o) => o.displayNumberingSystem },
    toggle('displayNotesIcon'),
    toggle('displayMediaIcon'),
    toggle('displayInfluentialIcon'),
    toggle('displayFamilySearchIcons'),
    toggle('displayFurtherPersonsIndicators'),
    select('ordinancesMode', 'ordinances', ORDINANCES_MODES),
    slider('fontSize', 0.7, 1.5, 0.05, 'percent'),
  ]],
  ['generations', [
    slider('ancestorGenerations', MIN_GENERATIONS, MAX_ANCESTOR_GENERATIONS, 1, 'count', FLAT),
    slider('descendantGenerations', 0, MAX_DESCENDANT_GENERATIONS, 1, 'count', FLAT),
    slider('siblingGenerations', 0, MAX_SIBLING_GENERATIONS, 1, 'count', FLAT),
    slider('ancestorScaleStartLevel', 0, MAX_MINIFICATION_START, 1, 'countOrOff'),
    slider('descendantScaleStartLevel', 0, MAX_MINIFICATION_START, 1, 'countOrOff'),
    slider('siblingMinification', 0, 0.8, 0.05, 'percentOrOff'),
    slider('otherSiblingMinification', 0, 0.8, 0.05, 'percentOrOff'),
  ]],
  ['layout', [
    select('generationDirection', 'directions', GENERATION_DIRECTIONS),
    select('boxAlignment', 'alignments', BOX_ALIGNMENTS),
    toggle('adjustParentPositions'),
    slider('parentsChildrenSpacing', 0.6, 1.8, 0.05, 'percent', FLAT),
    slider('partnerSpacing', 0.6, 1.8, 0.05, 'percent'),
    slider('branchSpacing', 0.6, 1.8, 0.05, 'percent', FLAT),
  ]],
  ['bands', [
    select('generationBandStyle', 'bandStyles', GENERATION_BAND_STYLES, FLAT),
    select('generationBandColorMode', 'bandColors', GENERATION_BAND_COLOR_MODES, { flat: true, flatOnly: true }),
    select('stageBandColorMode', 'bandColors', GENERATION_BAND_COLOR_MODES),
    { ...color('generationBandCustomColor', (o, mode) => (mode === 'flat' ? o.generationBandColorMode : o.stageBandColorMode) === 'customColor'), ...FLAT },
    slider('generationBandOpacity', 0, 1, 0.02, 'percent', FLAT),
    toggle('generationBandsFullWidth', { flat: true, flatOnly: true }),
    toggle('generationBandsShowGenerations', FLAT),
    toggle('generationBandsShowBirthDates', FLAT),
    toggle('generationBandsSegmentByPedigree'),
    toggle('keepLabelsVisible'),
  ]],
  ['connections', [
    select('connectionColorMode', 'lineColors', CONNECTION_COLOR_MODES),
    color('connectionCustomColor', (o) => o.connectionColorMode === 'customColor'),
    slider('connectionThickness', 0.4, 2.5, 0.05, 'percent', FLAT),
  ]],
  ['background', [
    select('flatBackgroundStyle', 'flatBackgrounds', FLAT_BACKGROUND_STYLES, { flat: true, flatOnly: true }),
    { ...color('flatBackgroundCustomColor', (o) => String(o.flatBackgroundStyle).startsWith('custom')), flat: true, flatOnly: true },
    select('appearanceMode', 'appearances', APPEARANCE_MODES),
    select('bottomPlaneMode', 'grounds', BOTTOM_PLANE_MODES),
    select('groundColorMode', 'groundColors', GROUND_COLOR_MODES),
    color('groundCustomColor', (o) => o.groundColorMode === 'customColor'),
  ]],
  ['camera', [
    select('cameraMode', 'cameras', CAMERA_MODES),
    select('lightingMode', 'lights', LIGHTING_MODES),
    slider('illuminationStrength', 0.2, 2, 0.05, 'percent'),
    slider('shadowStrength', 0, 2, 0.05, 'percent'),
    slider('shadowRadius', 0, 4, 0.05, 'percent'),
    slider('shadowDistance', 0, 40, 1, 'count'),
    slider('shadowAngle', 0, 360, 5, 'degrees'),
  ]],
  ['movement', [
    slider('animationDuration', 0, 2, 0.05, 'percentOrOff'),
    toggle('liftPersonsOnMouseOver'),
    toggle('enlargeNameBadgesOnMouseOver'),
    toggle('scrollSelectedToVisible'),
  ]],
];

function readOpenGroup() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(OPTIONS_PANEL_STATE_STORAGE_KEY) || 'null');
    if (typeof stored?.open === 'string') return stored.open;
  } catch {
    // Fall through to the first group.
  }
  return GROUPS[0][0];
}

/** The look of the tree. `mode` leaves out what the flat view does not draw. */
export function OptionsPanel({ options, onChange, onClose, onReset, mode = 'three' }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(readOpenGroup);
  const set = (patch) => onChange((current) => ({ ...current, ...patch }));
  const show = (row) => (mode === 'flat' ? row.flat : !row.flatOnly) && (!row.when || row.when(options, mode));

  const toggleGroup = (id) => {
    const next = open === id ? '' : id;
    setOpen(next);
    try {
      window.localStorage.setItem(OPTIONS_PANEL_STATE_STORAGE_KEY, JSON.stringify({ open: next }));
    } catch {
      // Optional persistence.
    }
  };

  return (
    <SidePanel
      title={t('treeOptions.title')}
      onClose={onClose}
      footer={<Button size="md" className="w-full" onClick={onReset}>{t('treeOptions.reset')}</Button>}
    >
      {GROUPS.map(([id, rows]) => {
        const visible = rows.filter(show);
        if (!visible.length) return null;
        const expanded = open === id;
        return (
          <section key={id}>
            <button
              type="button"
              className="-mx-2 flex min-h-11 w-[calc(100%+1rem)] items-center justify-between gap-2 rounded-md px-2 text-start text-sm font-medium hover:bg-accent"
              onClick={() => toggleGroup(id)}
              aria-expanded={expanded}
            >
              {t(`treeOptions.group.${id}`)}
              <ChevronDown size={16} aria-hidden="true" className={cn('text-muted-foreground transition-transform', expanded && 'rotate-180')} />
            </button>
            {expanded ? (
              <div className="flex flex-col gap-3 pb-4 pt-1">
                {visible.map((row) => (
                  <Row key={row.key} row={row} value={options[row.key]} onChange={(value) => set({ [row.key]: value })} />
                ))}
              </div>
            ) : null}
          </section>
        );
      })}
    </SidePanel>
  );
}

function Row({ row, value, onChange }) {
  const { t, localization } = useTranslation();
  const label = t(`treeOptions.${row.key}`);

  if (row.type === 'toggle') {
    return (
      <label className="flex min-h-7 cursor-pointer items-center gap-2.5 text-sm max-md:min-h-11">
        <input type="checkbox" checked={!!value} onChange={(event) => onChange(event.target.checked)} />
        <span>{label}</span>
      </label>
    );
  }
  if (row.type === 'select') {
    return (
      <div className="flex flex-col gap-1.5">
        <span className="text-sm">{label}</span>
        <Select
          value={value}
          onChange={onChange}
          options={row.choices.map((choice) => ({ value: choice.id, label: t(`treeOptions.${row.list}.${choice.id}`) }))}
          ariaLabel={label}
        />
      </div>
    );
  }
  if (row.type === 'color') {
    return (
      <label className="flex min-h-9 items-center justify-between gap-3 text-sm">
        {label}
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 w-12 cursor-pointer rounded-md border border-input bg-transparent p-0.5"
        />
      </label>
    );
  }
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="flex items-baseline justify-between gap-3">
        {label}
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatValue(value, row.unit, t, localization)}</span>
      </span>
      <input
        type="range"
        min={row.min}
        max={row.max}
        step={row.step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-6 w-full accent-primary"
      />
    </label>
  );
}

function formatValue(value, unit, t, localization) {
  if (unit.endsWith('OrOff') && !value) return t('treeOptions.off');
  if (unit.startsWith('percent')) return t('canvas.percent', { value: formatInteger(Math.round(value * 100), localization) });
  if (unit === 'degrees') return t('treeOptions.degrees', { value: formatInteger(value, localization) });
  return formatInteger(value, localization);
}

export default OptionsPanel;
