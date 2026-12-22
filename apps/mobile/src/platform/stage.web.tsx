/** A 3D drawing surface in a page: the host the web app uses, with this app's fonts. */
import { useEffect, useRef, type ComponentRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Asset } from 'expo-asset';
import { loadImage, measureText, mountTree, paint } from '@core-src/components/interactive/threeDTree/webHost.js';
import { fontFiles } from '@/theme/type';
import type { StageSurfaceProps } from './stage';

/**
 * The shared host paints names with one family in several weights, while the
 * app registers every weight as a family of its own.
 */
function shareFonts() {
  for (const [name, file] of Object.entries(fontFiles)) {
    const [family, face] = name.split('_') as [string, string];
    const shared = new FontFace(
      family === 'IBMPlexSansArabic' ? 'IBM Plex Sans Arabic' : 'IBM Plex Sans Variable',
      `url(${Asset.fromModule(file as number).uri})`,
      { weight: face.slice(0, 3) },
    );
    document.fonts.add(shared);
    void shared.load().catch(() => undefined);
  }
}
let fontsShared = false;

export function StageSurface({ label, create, onGraphics }: StageSurfaceProps) {
  const box = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (!fontsShared) shareFonts();
    fontsShared = true;
    const element = box.current as unknown as HTMLElement;
    const mount = mountTree(element, (renderer: unknown) => create({
      renderer, paint, measureText, loadImage, setCursor: (cursor: string) => { element.style.cursor = cursor; },
    } as never), onGraphics);
    return () => mount?.unmount();
  }, [create, onGraphics]);

  return <View ref={box} style={StyleSheet.absoluteFill} accessibilityLabel={label} role={'application' as never} tabIndex={0} />;
}
