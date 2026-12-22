/** OpenStreetMap-based vector styles that need no key. The web app uses the same. */
export const mapStyleUrl = (dark: boolean) => (
  `https://basemaps.cartocdn.com/gl/${dark ? 'dark-matter' : 'positron'}-gl-style/style.json`
);

export interface MapPlace {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  count: number;
}

export interface PlacesMapProps {
  places: MapPlace[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
}

/** West, south, east, north, with a margin so that one place is not a zoomed-in dot. */
export function boundsOf(places: MapPlace[]): [number, number, number, number] {
  const longitudes = places.map((place) => place.longitude);
  const latitudes = places.map((place) => place.latitude);
  const pad = (low: number, high: number) => Math.max((high - low) * 0.15, 0.4);
  const [w, e] = [Math.min(...longitudes), Math.max(...longitudes)];
  const [s, n] = [Math.min(...latitudes), Math.max(...latitudes)];
  return [Math.max(-179, w - pad(w, e)), Math.max(-84, s - pad(s, n)), Math.min(179, e + pad(w, e)), Math.min(84, n + pad(s, n))];
}

export const markerSize = (count: number) => 18 + Math.min(18, Math.sqrt(count) * 5);
