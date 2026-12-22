import React, { useRef } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, X } from 'lucide-react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import {
  SITE_FONT_FAMILIES,
  SITE_THEME_PRESETS,
  addSiteTheme,
  moveSiteTheme,
  setDefaultSiteTheme,
  updateSiteTheme,
} from '../../lib/websiteOptions.js';
import { Button } from '../ui/Button.jsx';
import { Input } from '../ui/Input.jsx';
import { Select } from '../ui/Select.jsx';
import { Sheet } from '../ui/Sheet.jsx';
import { Switch } from '../ui/Switch.jsx';

const COLORS = ['background', 'card', 'text', 'link', 'linkActive', 'maleTint', 'femaleTint'];
const ALIGNMENTS = ['start', 'center', 'end', 'justify'];
const LAYOUTS = ['stacked', 'sidebar'];

/** A built-in theme goes by its translated name until somebody renames it. */
export function websiteThemeName(theme, t) {
  const preset = SITE_THEME_PRESETS.find((item) => item.id === theme.id);
  return preset && preset.label === theme.label ? t(`websites.themes.${theme.id}`, { defaultValue: theme.label }) : theme.label;
}

/** The colours, fonts and pictures of the website's themes. */
export function WebsiteThemeSheet({ options, onChange, onClose }) {
  const { t } = useTranslation();
  const theme = options.siteThemes.find((item) => item.id === options.theme) || options.siteThemes[0];
  const position = options.siteThemes.indexOf(theme);
  const update = (patch) => onChange({ siteThemes: updateSiteTheme(options.siteThemes, theme.id, patch) });
  const choices = (ids, prefix) => ids.map((id) => ({ value: id, label: t(`${prefix}.${id}`) }));

  const onAdd = () => {
    const siteThemes = addSiteTheme(options.siteThemes, {
      ...theme,
      id: undefined,
      label: t('websites.customTheme', { number: options.siteThemes.length + 1 }),
    });
    onChange({ siteThemes, theme: siteThemes[siteThemes.length - 1]?.id || theme.id });
  };

  return (
    <Sheet
      title={t('websites.themeTitle')}
      ariaLabel={t('websites.themeTitle')}
      scroll="card"
      bodyClassName="space-y-5 p-4"
      footer={<Button size="md" variant="primary" onClick={onClose}>{t('common.done')}</Button>}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t('websites.theme')}>
          <Select
            value={theme.id}
            onChange={(id) => onChange({ theme: id })}
            ariaLabel={t('websites.theme')}
            options={options.siteThemes.map((item) => ({ value: item.id, label: websiteThemeName(item, t) }))}
          />
        </Field>
        <Field label={t('websites.themeName')}>
          <Input value={websiteThemeName(theme, t)} onChange={(event) => update({ label: event.target.value })} />
        </Field>
        <div className="flex flex-wrap gap-2 sm:col-span-2">
          <Button size="md" onClick={onAdd}>{t('websites.addTheme')}</Button>
          <Button size="md" className="w-10 px-0 max-md:w-11" disabled={position === 0} aria-label={t('websites.moveUp')} title={t('websites.moveUp')} onClick={() => onChange({ siteThemes: moveSiteTheme(options.siteThemes, theme.id, 'up') })}>
            <ArrowUp size={16} aria-hidden="true" />
          </Button>
          <Button size="md" className="w-10 px-0 max-md:w-11" disabled={position === options.siteThemes.length - 1} aria-label={t('websites.moveDown')} title={t('websites.moveDown')} onClick={() => onChange({ siteThemes: moveSiteTheme(options.siteThemes, theme.id, 'down') })}>
            <ArrowDown size={16} aria-hidden="true" />
          </Button>
          <Button size="md" disabled={position === 0} onClick={() => onChange({ siteThemes: setDefaultSiteTheme(options.siteThemes, theme.id) })}>
            {t('websites.makeFirst')}
          </Button>
        </div>
      </div>

      <section>
        <h3 className="mb-1 text-sm font-semibold">{t('websites.colors')}</h3>
        <div className="grid gap-x-6 sm:grid-cols-2">
          {COLORS.map((name) => (
            <ColorRow key={name} label={t(`websites.color.${name}`)} value={theme.colors?.[name]} onChange={(value) => update({ colors: { [name]: value } })} />
          ))}
          <ColorRow label={t('websites.color.accent')} value={options.accentColor} onChange={(accentColor) => onChange({ accentColor })} />
        </div>
        <Switch
          className="border-0 bg-transparent px-0"
          label={t('websites.genderTint')}
          checked={theme.genderTint === true}
          onChange={(genderTint) => update({ genderTint })}
        />
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <Field label={t('websites.font')}>
          <Select value={theme.font || 'system'} onChange={(font) => update({ font })} ariaLabel={t('websites.font')} options={choices(SITE_FONT_FAMILIES.map((font) => font.id), 'websites.fonts')} />
        </Field>
        <Field label={t('websites.align')}>
          <Select value={theme.textAlign || 'start'} onChange={(textAlign) => update({ textAlign })} ariaLabel={t('websites.align')} options={choices(ALIGNMENTS, 'websites.aligns')} />
        </Field>
        <Field label={t('websites.layout')}>
          <Select value={theme.sectionPlacement || 'stacked'} onChange={(sectionPlacement) => update({ sectionPlacement })} ariaLabel={t('websites.layout')} options={choices(LAYOUTS, 'websites.layouts')} />
        </Field>
        <Field label={t('websites.blur')}>
          <Input type="number" min="0" max="24" value={theme.blur ?? 0} onChange={(event) => update({ blur: Number(event.target.value) })} />
        </Field>
        <PictureField label={t('websites.backgroundImage')} value={theme.backgroundImage} onChange={(backgroundImage) => update({ backgroundImage })} />
        <PictureField label={t('websites.headerImage')} value={theme.headerImage} onChange={(headerImage) => update({ headerImage })} />
      </section>
    </Sheet>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm">{label}</span>
      {children}
    </label>
  );
}

function ColorRow({ label, value, onChange }) {
  return (
    <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
      {label}
      <input type="color" value={value || '#ffffff'} onChange={(event) => onChange(event.target.value)} className="h-9 w-14 cursor-pointer rounded-md bg-secondary p-1" />
    </label>
  );
}

function PictureField({ label, value, onChange }) {
  const { t } = useTranslation();
  const fileRef = useRef(null);
  const onFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onChange(await readDataUrl(file));
  };
  return (
    <div>
      <span className="mb-1 block text-sm">{label}</span>
      <div className="flex items-center gap-2">
        {value ? <img src={value} alt="" className="h-11 w-16 rounded-md object-cover" /> : null}
        <Button size="md" onClick={() => fileRef.current?.click()}>
          <ImagePlus size={16} aria-hidden="true" />
          {t('websites.choosePicture')}
        </Button>
        {value ? (
          <Button size="icon" variant="ghost" aria-label={t('websites.removePicture')} title={t('websites.removePicture')} onClick={() => onChange('')}>
            <X size={16} aria-hidden="true" />
          </Button>
        ) : null}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label={label} onChange={onFile} />
      </div>
    </div>
  );
}

function readDataUrl(file) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}
