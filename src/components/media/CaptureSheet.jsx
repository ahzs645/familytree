import React, { useRef } from 'react';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useSheetBehavior } from '../editors/useSheetBehavior.js';
import { Button } from '../ui/Button.jsx';
import { Sheet } from '../ui/Sheet.jsx';

/** The camera picture or the running recording. Props come from useMediaCapture. */
export function CaptureSheet({ mode, recording, videoRef, onCapturePhoto, onStop, onCancel }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  useSheetBehavior(dialogRef, onCancel);
  const title = t(`mediaManager.capture.${mode}`);
  const status = recording
    ? t(mode === 'video' ? 'mediaManager.capture.recordingVideo' : 'mediaManager.capture.recordingAudio')
    : t('mediaManager.capture.preparing');
  return (
    <Sheet
      dialogRef={dialogRef}
      title={title}
      ariaLabel={title}
      align="center"
      maxWidth="max-w-2xl"
      scroll="card"
      maxHeight="max-h-[92vh]"
      footer={(
        <>
          <Button size="md" onClick={onCancel}>{t('common.cancel')}</Button>
          {mode === 'camera'
            ? <Button size="md" variant="primary" onClick={onCapturePhoto}>{t('mediaManager.capture.photo')}</Button>
            : <Button size="md" variant="primary" onClick={onStop} disabled={!recording}>{t('mediaManager.capture.stopSave')}</Button>}
        </>
      )}
    >
      {mode === 'audio' ? null : <video ref={videoRef} muted playsInline className="max-h-[60vh] w-full rounded-lg bg-black" />}
      {mode === 'camera' ? null : (
        <p className="flex items-center gap-2.5 text-sm" role="status">
          <span aria-hidden="true" className="h-3 w-3 rounded-full bg-destructive motion-safe:animate-pulse" />
          {status}
        </p>
      )}
    </Sheet>
  );
}
