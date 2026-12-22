/** The buttons on a map: zoom, reset, and a menu for the background and a picture of the map. */
import { useState } from 'react';
import { Layers } from 'lucide-react';
import { distanceKm } from '@pgmaps/geo-toolkit/calculations/geo';
import { useMap } from '@pgmaps/geo-toolkit/map/map-context';
import { useTranslation } from '../../contexts/LocalizationContext.jsx';
import { useModal } from '../../contexts/ModalContext.jsx';
import { CanvasControls } from '../ui/CanvasControls.jsx';
import { PopoverDivider, PopoverHeading, PopoverItem, PopoverMenu } from '../ui/PopoverMenu.jsx';

const BASEMAPS = [['auto', 'basemapAuto'], ['positron', 'basemapLight'], ['voyager', 'basemapVoyager'], ['dark', 'basemapDark']];
/** Fewer pins than this are never gathered only for being close. */
export const CLUSTER_FROM = 60;

export function MapControls({ pins, preferences, onPreference, onFit, picture }) {
  const { map, isLoaded } = useMap();
  const { t } = useTranslation();
  const modal = useModal();
  const [saving, setSaving] = useState(false);

  const goToNearestPin = () => {
    const center = map.getCenter();
    const distance = (pin) => distanceKm([center.lng, center.lat], [pin.lng, pin.lat]);
    const nearest = pins.reduce((best, pin) => (distance(pin) < distance(best) ? pin : best));
    map.easeTo({
      center: [nearest.lng, nearest.lat],
      zoom: Math.max(map.getZoom(), Math.min(Number(preferences.defaultZoom) || 9, 10)),
      duration: 350,
    });
  };

  const savePicture = async () => {
    setSaving(true);
    try {
      const { saveMapPicture } = await import('./mapPicture.js');
      await saveMapPicture(map, { ...picture(), title: t('map.pictureFile') });
    } catch {
      modal.toast(t('map.pictureFailed'));
    } finally {
      setSaving(false);
    }
  };

  return (
    // Above the credit of the map's makers, which has to stay readable and can be
    // as wide as the map. geo-toolkit publishes how tall it is, open or folded.
    <CanvasControls
      onZoomIn={() => map.zoomIn()}
      onZoomOut={() => map.zoomOut()}
      onFit={onFit}
      className="bottom-[calc(var(--map-bottom-right-controls-height,0px)+0.75rem)]"
    >
      <PopoverMenu
        label={t('map.settings')}
        variant="ghost"
        className="h-9 rounded-lg px-2 max-md:h-11 max-md:px-3"
        trigger={<Layers size={17} aria-hidden="true" />}
      >
        {({ close }) => (
          <>
            <PopoverHeading>{t('map.controls.basemap')}</PopoverHeading>
            {BASEMAPS.map(([id, key]) => (
              <PopoverItem key={id} checked={preferences.basemap === id} onClick={() => onPreference({ basemap: id })}>
                {t(`map.controls.${key}`)}
              </PopoverItem>
            ))}
            <PopoverDivider />
            <PopoverItem checked={preferences.showLabels} onClick={() => onPreference({ showLabels: !preferences.showLabels })}>
              {t('map.controls.labels')}
            </PopoverItem>
            {pins.length >= CLUSTER_FROM ? (
              <PopoverItem checked={preferences.markerClustering} onClick={() => onPreference({ markerClustering: !preferences.markerClustering })}>
                {t('map.controls.clusterHint')}
              </PopoverItem>
            ) : null}
            <PopoverItem disabled={pins.length === 0} onClick={() => { goToNearestPin(); close(); }}>
              {t('map.controls.nearCenterHint')}
            </PopoverItem>
            <PopoverDivider />
            <PopoverItem disabled={saving || !isLoaded} onClick={() => { close(); savePicture(); }}>
              {t(saving ? 'map.savingPicture' : 'map.savePicture')}
            </PopoverItem>
          </>
        )}
      </PopoverMenu>
    </CanvasControls>
  );
}
