/**
 * Share actions for the current chart: build the compressed read-only share
 * URL from the serialized document, copy it, hand it to the system share
 * sheet, open a mailto draft, or render it as a QR code (`qrShare` holds the
 * open QR dialog's payload).
 */
import { useCallback, useState } from 'react';
import { buildShareUrl } from '../../../lib/chartShareLink.js';
import { copyTextToClipboard } from '../../../lib/clipboard.js';
import { useTranslation } from '../../../contexts/LocalizationContext.jsx';
import { useModal } from '../../../contexts/ModalContext.jsx';

export function useChartSharing({ rootId, chartTitle, currentDocumentId, currentDocumentName, currentDocumentState }) {
  const modal = useModal();
  const { t } = useTranslation();
  const [qrShare, setQrShare] = useState(null);

  const buildChartShareUrl = useCallback(async () => {
    const doc = currentDocumentState(currentDocumentName || 'Shared Chart', currentDocumentId || 'shared');
    return buildShareUrl(doc, {
      baseUrl: window.location.origin,
      basePath: import.meta.env?.BASE_URL || '/',
    });
  }, [currentDocumentState, currentDocumentName, currentDocumentId]);

  const title = currentDocumentName || chartTitle || t('chartFile.defaultTitle');

  /** Build the link and hand it to `use`; says so when there is nobody to draw or it fails. */
  const withLink = useCallback(async (use) => {
    if (!rootId) {
      await modal.alert(t('chartFile.shareNeedsPerson'));
      return;
    }
    try {
      const { url } = await buildChartShareUrl();
      await use(url);
    } catch (error) {
      if (error?.name === 'AbortError') return;
      console.error('[ChartsApp] sharing failed', error);
      await modal.alert(t('chartFile.shareFailed'));
    }
  }, [rootId, buildChartShareUrl, modal, t]);

  const copyLink = useCallback(async (url) => {
    if (await copyTextToClipboard(url)) modal.toast(t('chartFile.linkCopied'), { kind: 'success' });
    // The clipboard is not available everywhere; show the link instead.
    else await modal.prompt(t('chartFile.linkManual'), url, { title: t('chartFile.copyLink') });
  }, [modal, t]);

  const onCopyShareLink = useCallback(() => withLink(copyLink), [withLink, copyLink]);

  const onShareChart = useCallback(() => withLink(async (url) => {
    if (navigator.share) await navigator.share({ title, text: t('chartFile.shareText', { title }), url });
    else await copyLink(url);
  }), [withLink, copyLink, title, t]);

  const onShareByEmail = useCallback(() => withLink((url) => {
    window.location.href = `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(`${title}\n\n${url}`)}`;
  }), [withLink, title]);

  const onShowShareQr = useCallback(() => withLink(async (url) => {
    const QRCode = (await import('qrcode')).default;
    const dataUrl = await QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 2, width: 240 });
    setQrShare({ url, dataUrl, title });
  }), [withLink, title]);

  return {
    qrShare,
    setQrShare,
    buildChartShareUrl,
    onCopyShareLink,
    onShareChart,
    onShareByEmail,
    onShowShareQr,
  };
}
