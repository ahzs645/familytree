/**
 * PageSetupSheet — paper, margins and image settings for printing or saving a
 * chart. Nothing changes until onApply(pageSetup, exportSettings) is called.
 */
import React, { useRef, useState } from 'react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { Button } from './ui/Button.jsx';
import { Input } from './ui/Input.jsx';
import { Select } from './ui/Select.jsx';
import { Sheet } from './ui/Sheet.jsx';
import { Switch } from './ui/Switch.jsx';

const PAPERS = ['a4', 'a3', 'a5', 'letter', 'legal', 'tabloid'];
const FORMATS = ['png', 'jpeg', 'svg', 'pdf'];
const SIDES = ['Top', 'Bottom', 'Right', 'Left'];

export function PageSetupSheet({ pageSetup, exportSettings, onApply, onCancel, title }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  useSheetBehavior(dialogRef, onCancel);
  const [draft, setDraft] = useState(() => ({
    paperSize: pageSetup?.paperSize || 'letter',
    orientation: pageSetup?.orientation || 'portrait',
    marginTop: pageSetup?.margins?.top ?? 36,
    marginRight: pageSetup?.margins?.right ?? 36,
    marginBottom: pageSetup?.margins?.bottom ?? 36,
    marginLeft: pageSetup?.margins?.left ?? 36,
    printMarginTop: pageSetup?.printMargins?.top ?? pageSetup?.margins?.top ?? 36,
    printMarginRight: pageSetup?.printMargins?.right ?? pageSetup?.margins?.right ?? 36,
    printMarginBottom: pageSetup?.printMargins?.bottom ?? pageSetup?.margins?.bottom ?? 36,
    printMarginLeft: pageSetup?.printMargins?.left ?? pageSetup?.margins?.left ?? 36,
    overlap: pageSetup?.overlap ?? 0,
    spreadPages: !!pageSetup?.spreadPages,
    omitEmptyPages: pageSetup?.omitEmptyPages !== false,
    cutMarks: !!pageSetup?.cutMarks,
    printPageNumbers: !!pageSetup?.printPageNumbers,
    watermark: pageSetup?.watermark || '',
    backgroundColor: pageSetup?.backgroundColor || '',
    exportFormat: exportSettings?.format || 'png',
    exportScale: exportSettings?.scale ?? 1,
    exportJpegQuality: exportSettings?.jpegQuality ?? 0.92,
    exportIncludeBackground: exportSettings?.includeBackground !== false,
  }));

  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  const apply = () => {
    onApply({
      paperSize: draft.paperSize,
      orientation: draft.orientation,
      margins: {
        top: Number(draft.marginTop) || 0,
        right: Number(draft.marginRight) || 0,
        bottom: Number(draft.marginBottom) || 0,
        left: Number(draft.marginLeft) || 0,
      },
      printMargins: {
        top: Number(draft.printMarginTop) || 0,
        right: Number(draft.printMarginRight) || 0,
        bottom: Number(draft.printMarginBottom) || 0,
        left: Number(draft.printMarginLeft) || 0,
      },
      overlap: Number(draft.overlap) || 0,
      spreadPages: !!draft.spreadPages,
      omitEmptyPages: !!draft.omitEmptyPages,
      cutMarks: !!draft.cutMarks,
      printPageNumbers: !!draft.printPageNumbers,
      watermark: draft.watermark || '',
      backgroundColor: draft.backgroundColor || '',
    }, {
      format: draft.exportFormat,
      scale: Number(draft.exportScale) || 1,
      jpegQuality: Number(draft.exportJpegQuality) || 0.92,
      includeBackground: !!draft.exportIncludeBackground,
    });
  };

  const text = (key) => t(`charts.pageSetup.${key}`);
  const heading = title || text('title');
  const select = (key, label, options) => (
    <div>
      <div className="mb-1 text-sm">{label}</div>
      <Select value={draft[key]} onChange={(value) => set(key, value)} ariaLabel={label} options={options} />
    </div>
  );
  const input = (key, label, props) => (
    <label className="block">
      <span className="mb-1 block text-sm">{label}</span>
      <Input value={draft[key]} onChange={(event) => set(key, event.target.value)} {...props} />
    </label>
  );
  const toggle = (key, label) => <Switch label={label} checked={draft[key]} onChange={(value) => set(key, value)} />;
  const sides = (prefix, legend) => (
    <fieldset>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SIDES.map((side) => (
          <React.Fragment key={side}>
            {input(`${prefix}${side}`, text(`side.${side.toLowerCase()}`), { type: 'number', min: 0 })}
          </React.Fragment>
        ))}
      </div>
    </fieldset>
  );

  return (
    <Sheet
      dialogRef={dialogRef}
      title={heading}
      ariaLabel={heading}
      scroll="card"
      maxWidth="max-w-md"
      bodyClassName="p-4 space-y-4"
      footer={(
        <>
          <Button size="md" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button variant="primary" size="md" onClick={apply}>{t('common.apply')}</Button>
        </>
      )}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        {select('paperSize', text('paperSize'), PAPERS.map((id) => ({ value: id, label: text(`paper.${id}`) })))}
        {select('orientation', text('orientation'), ['portrait', 'landscape'].map((id) => ({ value: id, label: text(id) })))}
      </div>
      {sides('margin', text('margins'))}
      {sides('printMargin', text('printMargins'))}
      <div>
        {toggle('spreadPages', text('spread'))}
        <p className="mt-1 text-xs text-muted-foreground">{text('spreadHint')}</p>
      </div>
      {draft.spreadPages ? input('overlap', text('overlap'), { type: 'number', min: 0, max: 200 }) : null}
      <div className="space-y-2">
        {draft.spreadPages ? toggle('omitEmptyPages', text('omitEmpty')) : null}
        {toggle('cutMarks', text('cutMarks'))}
        {toggle('printPageNumbers', text('pageNumbers'))}
      </div>
      {input('watermark', text('watermark'), { dir: 'auto', placeholder: text('watermarkPlaceholder') })}
      {input('backgroundColor', text('backgroundColor'), { placeholder: text('backgroundPlaceholder') })}
      <section className="space-y-3 border-t border-border pt-4">
        <h3 className="text-base font-semibold">{text('exportSettings')}</h3>
        <div className="grid grid-cols-2 gap-3">
          {select('exportFormat', text('format'), FORMATS.map((id) => ({ value: id, label: text(`formatName.${id}`) })))}
          {input('exportScale', text('scale'), { type: 'number', min: 0.25, max: 4, step: 0.25 })}
        </div>
        {draft.exportFormat === 'jpeg' ? input('exportJpegQuality', text('jpegQuality'), { type: 'number', min: 0.1, max: 1, step: 0.05 }) : null}
        {toggle('exportIncludeBackground', text('includeBackground'))}
      </section>
    </Sheet>
  );
}

export default PageSetupSheet;
