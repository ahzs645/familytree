/**
 * Options of the virtual tree: flat or in space, who is in it, and how it is
 * spaced. Props are the useVirtualTreeOptions() result.
 */
import React from 'react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { formatInteger } from '../../../lib/i18n.js';
import { COLOR_MODES, SYMBOL_MODES } from '../VirtualTree3D.jsx';
import { CheckOption, RangeField, SelectOption } from './FormFields.jsx';

const MAX_APERTURE = 0.001;
const MAX_BLUR = 0.05;

export function VirtualTreeOptionsPanel({
  virtualViewMode, setVirtualViewMode,
  virtualSymbolMode, setVirtualSymbolMode,
  virtualColorMode, setVirtualColorMode,
  virtualShowGenerationBands, setVirtualShowGenerationBands,
  virtualDof, setVirtualDof,
  virtualSource, setVirtualSource,
  virtualOrientation, setVirtualOrientation,
  virtualHSpacing, setVirtualHSpacing,
  virtualVSpacing, setVirtualVSpacing,
}) {
  const { t, localization } = useTranslation();
  const text = (key) => t(`chartOptions.virtual.${key}`);
  const choices = (list, ids) => ids.map((id) => [id, text(`${list}.${id}`)]);
  const setBlur = (patch) => setVirtualDof((current) => ({ ...current, ...patch }));
  const shareOf = (max) => (value) => t('canvas.percent', { value: formatInteger(Math.round((value / max) * 100), localization) });
  return (
    <>
      <SelectOption label={text('view')} value={virtualViewMode} onChange={setVirtualViewMode} options={[['3d', text('view3d')], ['2d', text('view2d')]]} />
      <SelectOption label={text('source')} value={virtualSource} onChange={setVirtualSource} options={choices('sources', ['descendant', 'ancestor', 'hourglass'])} />
      <SelectOption label={text('orientation')} value={virtualOrientation} onChange={setVirtualOrientation} options={choices('orientations', ['vertical', 'horizontal'])} />
      <RangeField label={t('chartOptions.horizontal')} min={8} max={80} value={virtualHSpacing} onChange={setVirtualHSpacing} />
      <RangeField label={t('chartOptions.vertical')} min={50} max={200} value={virtualVSpacing} onChange={setVirtualVSpacing} />
      {virtualViewMode === '3d' ? (
        <>
          <SelectOption label={text('symbol')} value={virtualSymbolMode} onChange={setVirtualSymbolMode} options={choices('symbols', SYMBOL_MODES)} />
          <SelectOption label={text('color')} value={virtualColorMode} onChange={setVirtualColorMode} options={choices('colors', COLOR_MODES)} />
          <CheckOption label={text('bands')} checked={virtualShowGenerationBands} onChange={setVirtualShowGenerationBands} />
          <CheckOption label={text('blur')} checked={virtualDof.enabled} onChange={(enabled) => setBlur({ enabled })} />
          {virtualDof.enabled ? (
            <>
              <RangeField label={text('focus')} min={100} max={2000} step={10} value={virtualDof.focus} onChange={(focus) => setBlur({ focus })} />
              <RangeField label={text('aperture')} min={0} max={MAX_APERTURE} step={0.00005} value={virtualDof.aperture} format={shareOf(MAX_APERTURE)} onChange={(aperture) => setBlur({ aperture })} />
              <RangeField label={text('maxblur')} min={0} max={MAX_BLUR} step={0.001} value={virtualDof.maxblur} format={shareOf(MAX_BLUR)} onChange={(maxblur) => setBlur({ maxblur })} />
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}
