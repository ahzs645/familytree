/**
 * Chart background editor — mirrors MacFamilyTree's `EditChartPane_EditBackgroundButton`.
 *
 * Supports none / solid color / linear gradient / image. Returns a CSS-ready
 * string the chart renderer can drop straight into `background:`.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../lib/i18n.js';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { RangeField, TextOption } from './parts/FormFields.jsx';

const BG_TYPES = ['none', 'color', 'gradient', 'image'];

function parseBackgroundSpec(value) {
  if (!value) return { type: 'none' };
  if (typeof value === 'object') return { type: 'none', ...value };
  const trimmed = String(value).trim();
  if (!trimmed) return { type: 'none' };
  if (/^linear-gradient\(/i.test(trimmed)) {
    const match = trimmed.match(/^linear-gradient\(\s*([-\d.]+)deg\s*,\s*([^,]+)\s*,\s*([^)]+)\)/i);
    if (match) {
      return {
        type: 'gradient',
        angle: Number(match[1]) || 180,
        colorStart: match[2].trim(),
        colorEnd: match[3].trim(),
      };
    }
  }
  if (/^url\(/i.test(trimmed)) {
    const match = trimmed.match(/^url\(['"]?([^'"]+)['"]?\)/i);
    if (match) return { type: 'image', image: match[1] };
  }
  return { type: 'color', color: trimmed };
}

function serializeBackgroundSpec(spec) {
  if (!spec) return '';
  if (spec.type === 'color' && spec.color) return String(spec.color);
  if (spec.type === 'gradient' && spec.colorStart && spec.colorEnd) {
    const angle = Number(spec.angle);
    const safe = Number.isFinite(angle) ? angle : 180;
    return `linear-gradient(${safe}deg, ${spec.colorStart}, ${spec.colorEnd})`;
  }
  if (spec.type === 'image' && spec.image) {
    return `url('${spec.image}') center / cover no-repeat`;
  }
  return '';
}

export function ChartBackgroundSheet({ open, value, onApply, onClose }) {
  const { t, localization } = useTranslation();
  const initial = useMemo(() => parseBackgroundSpec(value), [value]);
  const [spec, setSpec] = useState(initial);
  useEffect(() => { if (open) setSpec(initial); }, [open, initial]);
  if (!open) return null;

  const update = (patch) => setSpec((prev) => ({ ...prev, ...patch }));
  const preview = serializeBackgroundSpec(spec);

  const onImageFile = async (file) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => update({ image: String(reader.result || '') });
    reader.readAsDataURL(file);
  };

  const colorField = (key, label, fallback) => (
    <label className="flex items-center gap-3 text-sm">
      <span className="w-24 shrink-0">{label}</span>
      <input type="color" aria-label={label} value={asHex(spec[key]) || fallback} onChange={(event) => update({ [key]: event.target.value })} className="h-9 w-12 shrink-0 cursor-pointer rounded-md border border-input bg-transparent p-0.5" />
      <Input dir="ltr" aria-label={label} value={spec[key] || ''} onChange={(event) => update({ [key]: event.target.value })} className="min-w-0 flex-1" />
    </label>
  );

  return (
    <Sheet
      title={t('chartPage.background')}
      maxWidth="max-w-md"
      footer={(
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button variant="primary" onClick={() => onApply(serializeBackgroundSpec(spec))}>{t('common.apply')}</Button>
        </>
      )}
    >
      <Select value={spec.type} onChange={(type) => update({ type })} options={BG_TYPES.map((id) => ({ value: id, label: t(`chartPage.bg.${id}`) }))} ariaLabel={t('chartPage.background')} />
      {spec.type === 'color' ? colorField('color', t('chartPage.bg.color'), '#ffffff') : null}
      {spec.type === 'gradient' ? (
        <>
          {colorField('colorStart', t('chartPage.colorStart'), '#ffffff')}
          {colorField('colorEnd', t('chartPage.colorEnd'), '#cccccc')}
          <RangeField label={t('chartPage.angle')} min={0} max={360} value={Number(spec.angle) || 0} format={(value) => t('treeOptions.degrees', { value: formatInteger(value, localization) })} onChange={(angle) => update({ angle })} />
        </>
      ) : null}
      {spec.type === 'image' ? (
        <>
          <label className="flex flex-col gap-1.5 text-sm">
            {t('chartPage.imageFile')}
            <input type="file" accept="image/*" onChange={(event) => onImageFile(event.target.files?.[0])} className="text-xs" />
          </label>
          <TextOption label={t('chartPage.imageUrl')} dir="ltr" value={spec.image || ''} onChange={(image) => update({ image })} />
        </>
      ) : null}
      <div className="flex h-24 items-center justify-center overflow-hidden rounded-lg bg-muted text-xs text-muted-foreground" style={preview ? { background: preview } : undefined}>
        {preview ? null : t('chartPage.noBackground')}
      </div>
    </Sheet>
  );
}

function asHex(value) {
  if (!value) return null;
  const str = String(value).trim();
  if (/^#[0-9a-fA-F]{6}$/.test(str)) return str;
  if (/^#[0-9a-fA-F]{3}$/.test(str)) {
    return `#${str[1]}${str[1]}${str[2]}${str[2]}${str[3]}${str[3]}`;
  }
  return null;
}

export default ChartBackgroundSheet;
