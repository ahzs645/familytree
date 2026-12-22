import { useEffect, useRef, type ComponentRef } from 'react';
import { View } from 'react-native';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibregl from 'maplibre-gl';
import { useApp } from '@/state/preferences';
import { boundsOf, mapStyleUrl, markerSize, type PlacesMapProps } from './mapStyle';

/** MapLibre GL for browsers, in the place of the native SDK. */
export function PlacesMap({ places, selectedId, onSelect }: PlacesMapProps) {
  const { colors, dark } = useApp();
  const host = useRef<ComponentRef<typeof View>>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    const [west, south, east, north] = boundsOf(places);
    const instance = new maplibregl.Map({
      container: host.current as unknown as HTMLElement,
      style: mapStyleUrl(dark),
      bounds: [[west, south], [east, north]],
      dragRotate: false,
      attributionControl: { compact: true },
    });
    map.current = instance;
    return () => {
      map.current = null;
      instance.remove();
    };
  }, [dark]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const markers = places.map((place) => {
      const element = document.createElement('button');
      const size = markerSize(place.count);
      Object.assign(element.style, {
        width: `${size}px`, height: `${size}px`, borderRadius: '50%', padding: '0', cursor: 'pointer', border: `2px solid ${colors.surface}`,
        background: place.id === selectedId ? colors.bands[2] : colors.accent,
      });
      element.setAttribute('aria-label', place.name);
      element.addEventListener('click', () => select.current?.(place.id));
      return new maplibregl.Marker({ element }).setLngLat([place.longitude, place.latitude]).addTo(map.current!);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [places, selectedId, colors, dark]);

  return <View ref={host} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, direction: 'ltr' }} />;
}
