import { StyleSheet, View } from 'react-native';
import { Camera, Map, Marker } from '@maplibre/maplibre-react-native';
import { useApp } from '@/state/preferences';
import { boundsOf, mapStyleUrl, markerSize, type PlacesMapProps } from './mapStyle';

export function PlacesMap({ places, selectedId, onSelect }: PlacesMapProps) {
  const { colors, dark } = useApp();
  return (
    <Map style={StyleSheet.absoluteFill} mapStyle={mapStyleUrl(dark)} touchRotate={false} touchPitch={false} logo={false} attribution attributionPosition={{ bottom: 8, left: 8 }}>
      <Camera initialViewState={{ bounds: boundsOf(places) }} />
      {places.map((place) => {
        const size = markerSize(place.count);
        return (
          <Marker key={place.id} id={place.id} lngLat={[place.longitude, place.latitude]} onPress={() => onSelect?.(place.id)}>
            <View
              accessible
              accessibilityRole="button"
              accessibilityLabel={place.name}
              style={[styles.marker, {
                width: size, height: size, borderRadius: size / 2, borderColor: colors.surface, backgroundColor: place.id === selectedId ? colors.bands[2] : colors.accent,
              }]}
            />
          </Marker>
        );
      })}
    </Map>
  );
}

const styles = StyleSheet.create({ marker: { borderWidth: 2 } });
