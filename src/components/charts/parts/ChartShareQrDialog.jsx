/** The QR code of a chart's link. `qrShare` is { url, dataUrl, title }. */
import React from 'react';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { copyTextToClipboard } from '../../../lib/clipboard.js';
import { BdiText } from '../../BdiText.jsx';
import { Button } from '../../ui/Button.jsx';
import { Sheet } from '../../ui/Sheet.jsx';

export function ChartShareQrDialog({ qrShare, onClose }) {
  const { t } = useTranslation();
  if (!qrShare) return null;
  return (
    <Sheet
      title={<BdiText>{qrShare.title}</BdiText>}
      ariaLabel={t('chartFile.qr')}
      maxWidth="max-w-sm"
      footer={(
        <>
          <Button onClick={() => copyTextToClipboard(qrShare.url)}>{t('chartFile.copyLink')}</Button>
          <Button variant="primary" onClick={onClose}>{t('common.close')}</Button>
        </>
      )}
    >
      {/* White whatever the theme: a scanner needs the contrast. */}
      <img src={qrShare.dataUrl} alt={t('chartFile.qrAlt')} className="mx-auto h-60 w-60 rounded-lg bg-white p-2" />
      <p className="text-xs text-muted-foreground">{t('chartFile.shareHint')}</p>
    </Sheet>
  );
}
