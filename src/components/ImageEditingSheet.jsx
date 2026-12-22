import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Crop, FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from 'lucide-react';
import { useTranslation } from '../contexts/LocalizationContext.jsx';
import { formatInteger } from '../lib/i18n.js';
import { cropRect } from '../lib/imageCrop.js';
import { useSheetBehavior } from './editors/useSheetBehavior.js';
import { Button } from './ui/Button.jsx';
import { Sheet } from './ui/Sheet.jsx';

const ORIGINAL = { rotation: 0, flipH: false, flipV: false, brightness: 100, contrast: 100, saturation: 100, grayscale: 0 };
const LEVELS = [['brightness', 200], ['contrast', 200], ['saturation', 200], ['grayscale', 100]];

/** The whole picture, turned and coloured as asked. Cropping comes after. */
function render(canvas, image, edits) {
  const sideways = edits.rotation % 180 !== 0;
  canvas.width = sideways ? image.height : image.width;
  canvas.height = sideways ? image.width : image.height;
  const context = canvas.getContext('2d');
  context.save();
  context.filter = `brightness(${edits.brightness}%) contrast(${edits.contrast}%) saturate(${edits.saturation}%) grayscale(${edits.grayscale}%)`;
  context.translate(canvas.width / 2, canvas.height / 2);
  context.scale(edits.flipH ? -1 : 1, edits.flipV ? -1 : 1);
  context.rotate((edits.rotation * Math.PI) / 180);
  context.drawImage(image, -image.width / 2, -image.height / 2);
  context.restore();
}

/** Dim what cropping will take away. */
function shadeOutside(canvas, area) {
  const context = canvas.getContext('2d');
  context.save();
  context.fillStyle = 'rgba(0, 0, 0, 0.55)';
  context.beginPath();
  context.rect(0, 0, canvas.width, canvas.height);
  context.rect(area.x, area.y, area.w, area.h);
  context.fill('evenodd');
  context.restore();
}

/**
 * Edit one picture: turn, mirror, crop and adjust its colours. `onApply`
 * receives a PNG data URL.
 */
export function ImageEditingSheet({ src, onApply, onCancel, title }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const canvasRef = useRef(null);
  const dragStart = useRef(null);
  const [image, setImage] = useState(null);
  const [failed, setFailed] = useState(false);
  const [edits, setEdits] = useState(ORIGINAL);
  const [cropping, setCropping] = useState(false);
  // In the pixels of the turned picture, so it is what was drawn over.
  const [area, setArea] = useState(null);
  useSheetBehavior(dialogRef, onCancel);

  useEffect(() => {
    if (!src) return undefined;
    let cancelled = false;
    const next = new Image();
    next.crossOrigin = 'anonymous';
    next.onload = () => { if (!cancelled) setImage(next); };
    next.onerror = () => { if (!cancelled) setFailed(true); };
    next.src = src;
    return () => { cancelled = true; };
  }, [src]);

  useEffect(() => {
    if (!image || !canvasRef.current) return;
    render(canvasRef.current, image, edits);
    if (area) shadeOutside(canvasRef.current, area);
  }, [image, edits, area]);

  const adjust = (patch) => setEdits((current) => ({ ...current, ...patch }));
  // Turning the picture moves it from under the area that was marked.
  const turn = (patch) => { setArea(null); adjust(patch); };

  // A mirrored picture turns the other way under the mirror.
  const rotate = (degrees) => turn({ rotation: (edits.rotation + (edits.flipH !== edits.flipV ? 360 - degrees : degrees)) % 360 });

  const pointAt = useCallback((event) => {
    const canvas = canvasRef.current;
    const box = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) * canvas.width) / box.width,
      y: ((event.clientY - box.top) * canvas.height) / box.height,
    };
  }, []);

  const apply = () => {
    const whole = document.createElement('canvas');
    render(whole, image, edits);
    if (!area) {
      onApply(whole.toDataURL('image/png'));
      return;
    }
    const cut = document.createElement('canvas');
    cut.width = area.w;
    cut.height = area.h;
    cut.getContext('2d').drawImage(whole, area.x, area.y, area.w, area.h, 0, 0, area.w, area.h);
    onApply(cut.toDataURL('image/png'));
  };

  const tools = [
    { key: 'rotateLeft', icon: RotateCcw, onClick: () => rotate(270) },
    { key: 'rotateRight', icon: RotateCw, onClick: () => rotate(90) },
    { key: 'flipHorizontal', icon: FlipHorizontal2, onClick: () => turn({ flipH: !edits.flipH }), pressed: edits.flipH },
    { key: 'flipVertical', icon: FlipVertical2, onClick: () => turn({ flipV: !edits.flipV }), pressed: edits.flipV },
    { key: 'crop', icon: Crop, onClick: () => { setCropping(!cropping); setArea(null); }, pressed: cropping },
  ];

  return (
    <Sheet
      dialogRef={dialogRef}
      title={title || t('imageEditor.title')}
      ariaLabel={title || t('imageEditor.title')}
      align="center"
      maxWidth="max-w-3xl"
      scroll="card"
      maxHeight="max-h-[92vh]"
      bodyClassName="flex flex-col p-0 md:flex-row"
      footer={(
        <>
          <Button size="md" variant="ghost" className="me-auto" onClick={() => { setEdits(ORIGINAL); setArea(null); setCropping(false); }}>{t('common.reset')}</Button>
          <Button size="md" onClick={onCancel}>{t('common.cancel')}</Button>
          <Button size="md" variant="primary" onClick={apply} disabled={!image}>{t('common.apply')}</Button>
        </>
      )}
    >
      <div className="flex min-h-40 flex-1 items-center justify-center bg-muted p-4 md:min-h-80">
        {image ? (
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={t('imageEditor.preview')}
            onPointerDown={(event) => {
              if (!cropping) return;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              dragStart.current = pointAt(event);
            }}
            onPointerMove={(event) => {
              if (!dragStart.current) return;
              const canvas = canvasRef.current;
              const next = cropRect(dragStart.current, pointAt(event), canvas.width, canvas.height);
              if (next) setArea(next);
            }}
            onPointerUp={() => { dragStart.current = null; }}
            onPointerCancel={() => { dragStart.current = null; }}
            className={cropping ? 'max-h-[40vh] max-w-full cursor-crosshair touch-none md:max-h-[60vh]' : 'max-h-[40vh] max-w-full md:max-h-[60vh]'}
          />
        ) : (
          <p className="text-sm text-muted-foreground">{failed ? t('imageEditor.failed') : t('common.loading')}</p>
        )}
      </div>
      <div className="flex w-full flex-col gap-4 p-4 md:w-64">
        <div className="flex gap-2">
          {tools.map(({ key, icon: Icon, onClick, pressed }) => (
            <Button key={key} size="icon" className={pressed ? 'h-11 flex-1 bg-selected text-interactive' : 'h-11 flex-1'} aria-pressed={pressed} aria-label={t(`imageEditor.${key}`)} title={t(`imageEditor.${key}`)} onClick={onClick} disabled={!image}>
              <Icon size={18} aria-hidden="true" />
            </Button>
          ))}
        </div>
        {cropping ? <p className="text-xs text-muted-foreground">{t('imageEditor.cropHint')}</p> : null}
        {LEVELS.map(([name, max]) => (
          <label key={name} className="block text-sm">
            <span className="flex justify-between gap-3">
              {t(`imageEditor.${name}`)}
              <span className="text-muted-foreground tabular-nums">{t('imageEditor.percent', { value: formatInteger(edits[name]) })}</span>
            </span>
            <input type="range" min={0} max={max} value={edits[name]} onChange={(event) => adjust({ [name]: Number(event.target.value) })} className="mt-1 h-8 w-full accent-primary" />
          </label>
        ))}
      </div>
    </Sheet>
  );
}

export default ImageEditingSheet;
