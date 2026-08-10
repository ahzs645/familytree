import React, { useId } from 'react';
import { cn } from '../../lib/utils.js';
import { normalizePageStyle } from '../../lib/presentationSettings.js';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';

/**
 * Shared toolbar control chrome. Native <select> elements are kept (instead of
 * ui/Select) because these live in width-sensitive flex-wrap toolbars and rely
 * on the browser auto-sizing to translated option labels.
 */
const controlClass = 'h-10 cursor-pointer rounded-md border border-border bg-secondary text-secondary-foreground px-2.5 text-sm outline-none';
/** Per-control caption. One rung below the group caption so the group still reads as the heading. */
const captionClass = 'text-2xs text-muted-foreground';

/**
 * Page-style controls (pagination, paper, orientation, background tint, margin)
 * for the Reports inspector and the Books toolbar.
 *
 * Every control carries a visible caption *and* a programmatic name. The group
 * caption ("Page") names the row, not the controls inside it, so on its own it
 * left a select reading "White" and a number reading "48" with nothing on
 * screen saying what either one sets.
 */
export function PresentationSettingsControls({ value, onChange, label }) {
  const { t } = useTranslation();
  const groupId = useId();
  const pageStyle = normalizePageStyle(value);
  const update = (patch) => onChange?.(normalizePageStyle({ ...pageStyle, ...patch }));

  return (
    <div role="group" aria-labelledby={groupId} className="flex min-w-0 flex-col">
      <span id={groupId} className="mb-1 text-xs text-muted-foreground">{label ?? t('presentation.page')}</span>
      <div className="flex flex-wrap items-end gap-1.5">
        {/* The one control that already says what it does in its own words. */}
        <label className={cn(controlClass, 'flex items-center gap-1.5')}>
          <input
            type="checkbox"
            checked={pageStyle.paginate}
            onChange={(event) => update({ paginate: event.target.checked })}
          /> {t('presentation.breaks')}
        </label>
        <ControlField label={t('presentation.pageSize')}>
          <select
            value={pageStyle.pageSize}
            onChange={(event) => update({ pageSize: event.target.value })}
            className={controlClass}
            aria-label={t('presentation.pageSize')}
          >
            <option value="letter">{t('presentation.letter')}</option>
            <option value="a4">A4</option>
            <option value="legal">{t('presentation.legal')}</option>
          </select>
        </ControlField>
        <ControlField label={t('presentation.orientation')}>
          <select
            value={pageStyle.orientation}
            onChange={(event) => update({ orientation: event.target.value })}
            className={controlClass}
            aria-label={t('presentation.orientation')}
          >
            <option value="portrait">{t('presentation.portrait')}</option>
            <option value="landscape">{t('presentation.landscape')}</option>
          </select>
        </ControlField>
        <ControlField label={t('presentation.background')}>
          <select
            value={pageStyle.background}
            onChange={(event) => update({ background: event.target.value })}
            className={controlClass}
            aria-label={t('presentation.background')}
          >
            <option value="none">{t('presentation.white')}</option>
            <option value="soft">{t('presentation.soft')}</option>
            <option value="sepia">{t('presentation.sepia')}</option>
          </select>
        </ControlField>
        <ControlField label={t('presentation.margin')}>
          {/* The unit rides inside the control: "48" alone read as a count. */}
          <span className={cn(controlClass, 'inline-flex cursor-auto items-center gap-1')}>
            <input
              type="number"
              min={24}
              max={96}
              value={pageStyle.margin}
              onChange={(event) => update({ margin: event.target.value })}
              className="w-10 min-w-0 border-0 bg-transparent p-0 text-sm text-inherit outline-none"
              title={t('presentation.margin')}
              aria-label={t('presentation.margin')}
            />
            <span className={captionClass}>{t('presentation.marginUnit', { defaultValue: 'px' })}</span>
          </span>
        </ControlField>
      </div>
    </div>
  );
}

/**
 * Caption above the control, in a real <label> wrapping it — a <span> beside
 * the control would be visible but leave the control unnamed.
 */
function ControlField({ label, children }) {
  return (
    <label className="flex min-w-0 flex-col gap-0.5">
      <span className={captionClass}>{label}</span>
      {children}
    </label>
  );
}

export default PresentationSettingsControls;
