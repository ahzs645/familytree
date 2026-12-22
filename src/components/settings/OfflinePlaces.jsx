import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSettings } from './SettingsContext.jsx';
import { Group, TextRow } from './sharedUI.jsx';
import { Button } from '../ui/Button.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { formatDecimal } from '../../lib/i18n.js';
import {
  GEOGRAPHIC_PACKAGE_MANIFESTS,
  installGeographicPackage,
  listInstalledGeographicPackages,
  removeGeographicPackage,
} from '../../lib/geographicPackages.js';

/**
 * Place-name lists that make place search work offline. They come from a
 * server the reader names, so until there is one there is nothing to list.
 */
export function OfflinePlaces() {
  const { prefs, update } = useSettings();
  const { t, localization } = useTranslation();
  const modal = useModal();
  const [installed, setInstalled] = useState([]);
  const [busyId, setBusyId] = useState('');
  const [errors, setErrors] = useState({});
  const baseUrl = prefs.contentDownload.geographicPackageBaseUrl;
  const hasServer = /^https?:\/\/\S+$/.test(baseUrl.trim());

  const refresh = useCallback(async () => setInstalled(await listInstalledGeographicPackages()), []);
  useEffect(() => {
    refresh().catch(() => setErrors({ list: t('settingsPage.offline.loadFailed') }));
  }, [refresh, t]);

  const installedById = useMemo(() => new Map(installed.map((asset) => [asset.packageId, asset])), [installed]);
  const packages = GEOGRAPHIC_PACKAGE_MANIFESTS.filter((manifest) => hasServer || installedById.has(manifest.id));

  const download = async (id) => {
    setBusyId(id);
    setErrors((current) => ({ ...current, [id]: '' }));
    try {
      await installGeographicPackage(id, baseUrl);
      await refresh();
    } catch {
      setErrors((current) => ({ ...current, [id]: t('settingsPage.offline.downloadFailed') }));
    } finally {
      setBusyId('');
    }
  };

  const remove = async (id, name) => {
    const confirmed = await modal.confirm(t('settingsPage.offline.removeConfirm', { name }), {
      title: t('settingsPage.offline.removeTitle'),
      okLabel: t('common.remove'),
      destructive: true,
    });
    if (!confirmed) return;
    setBusyId(id);
    try {
      await removeGeographicPackage(id);
      await refresh();
    } finally {
      setBusyId('');
    }
  };

  return (
    <Group title={t('settingsPage.offline.group')} description={t('settingsPage.offline.description')}>
      <TextRow
        wide
        type="url"
        dir="ltr"
        label={t('settingsPage.offline.server')}
        value={baseUrl}
        placeholder="https://example.org/places/"
        onChange={(value) => update('contentDownload', 'geographicPackageBaseUrl', value)}
      />
      {errors.list ? <p role="alert" className="text-sm text-destructive-text">{errors.list}</p> : null}
      {packages.length ? (
        <ul className="flex flex-col gap-2">
          {packages.map(({ id, size }) => {
            const asset = installedById.get(id);
            const name = t(`settingsPage.offline.regions.${id}`);
            const megabytes = formatDecimal((asset?.byteSize || size) / 1024 ** 2, localization, 0);
            const busy = busyId === id;
            return (
              <li key={id} className="flex flex-wrap items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-sm">{name}</div>
                  <div className="text-xs text-muted-foreground">
                    {t(asset ? 'settingsPage.offline.installed' : 'settingsPage.offline.size', { size: megabytes })}
                  </div>
                  {errors[id] ? <div role="alert" className="text-xs text-destructive-text">{errors[id]}</div> : null}
                </div>
                {asset ? (
                  <Button size="md" variant="destructiveOutline" disabled={busy} onClick={() => remove(id, name)}>{t('common.remove')}</Button>
                ) : (
                  <Button size="md" disabled={busy} onClick={() => download(id)}>
                    {t(busy ? 'settingsPage.offline.downloading' : 'settingsPage.offline.download')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </Group>
  );
}

export default OfflinePlaces;
