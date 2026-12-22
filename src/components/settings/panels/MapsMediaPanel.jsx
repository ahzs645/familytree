import React from 'react';
import { useSettings } from '../SettingsContext.jsx';
import { Group, NumberRow, SelectRow, SwitchRow } from '../sharedUI.jsx';
import { OfflinePlaces } from '../OfflinePlaces.jsx';

export default function MapsMediaPanel() {
  const { prefs, update, mapPrefs, updateMap, t } = useSettings();
  const { slideshow } = prefs.media;
  const setSlideshow = (key, value) => update('media', 'slideshow', { ...slideshow, [key]: value });
  const options = (values, key) => values.map((value) => ({ value, label: t(`${key}.${value}`) }));
  return (
    <>
      <Group title={t('settingsPage.mapsMedia.mapsGroup')}>
        <SelectRow
          label={t('settingsPage.mapsMedia.style')}
          value={mapPrefs.basemap}
          onChange={(value) => updateMap('basemap', value)}
          options={options(['auto', 'positron', 'voyager', 'dark'], 'settingsPage.mapsMedia.styles')}
        />
        <SwitchRow
          label={t('settingsPage.mapsMedia.labels')}
          checked={mapPrefs.showLabels}
          onChange={(value) => updateMap('showLabels', value)}
        />
        <SwitchRow
          label={t('settingsPage.mapsMedia.clustering')}
          hint={t('settingsPage.mapsMedia.clusteringHint')}
          checked={mapPrefs.markerClustering}
          onChange={(value) => updateMap('markerClustering', value)}
        />
        <NumberRow
          label={t('settingsPage.mapsMedia.zoom')}
          hint={t('settingsPage.mapsMedia.zoomHint')}
          value={mapPrefs.defaultZoom}
          onChange={(value) => updateMap('defaultZoom', value)}
          min={1}
          max={18}
        />
        <NumberRow
          label={t('settingsPage.mapsMedia.batch')}
          hint={t('settingsPage.mapsMedia.batchHint')}
          value={mapPrefs.batchLimit}
          onChange={(value) => updateMap('batchLimit', value)}
          min={1}
          max={50}
        />
      </Group>
      <OfflinePlaces />
      <Group title={t('settingsPage.mapsMedia.slideshowGroup')} description={t('settingsPage.mapsMedia.slideshowHint')}>
        <NumberRow
          label={t('settingsPage.mapsMedia.interval')}
          value={slideshow.interval}
          onChange={(value) => setSlideshow('interval', value)}
          min={1}
          max={60}
          suffix={t('settingsPage.mapsMedia.seconds')}
        />
        <SelectRow
          label={t('settingsPage.mapsMedia.show')}
          value={slideshow.filter}
          onChange={(value) => setSlideshow('filter', value)}
          options={options(['all', 'MediaPicture', 'MediaPDF', 'MediaURL', 'MediaAudio', 'MediaVideo'], 'settingsPage.mapsMedia.kinds')}
        />
        <SelectRow
          label={t('settingsPage.mapsMedia.fit')}
          value={slideshow.fit}
          onChange={(value) => setSlideshow('fit', value)}
          options={options(['contain', 'cover', 'actual'], 'settingsPage.mapsMedia.fits')}
        />
        <SelectRow
          label={t('settingsPage.mapsMedia.background')}
          value={slideshow.background}
          onChange={(value) => setSlideshow('background', value)}
          options={options(['dark', 'light', 'soft'], 'settingsPage.mapsMedia.backgrounds')}
        />
        <SwitchRow label={t('settingsPage.mapsMedia.captions')} checked={slideshow.showCaption} onChange={(value) => setSlideshow('showCaption', value)} />
        <SwitchRow label={t('settingsPage.mapsMedia.details')} checked={slideshow.showMetadata} onChange={(value) => setSlideshow('showMetadata', value)} />
        <SwitchRow label={t('settingsPage.mapsMedia.loop')} checked={slideshow.loop} onChange={(value) => setSlideshow('loop', value)} />
        <SwitchRow label={t('settingsPage.mapsMedia.shuffle')} checked={slideshow.random} onChange={(value) => setSlideshow('random', value)} />
      </Group>
    </>
  );
}
