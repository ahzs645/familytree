/**
 * A 3D drawing surface on iOS and Android: OpenGL through expo-gl, and names as
 * native text laid over it, because there is no 2D canvas to paint them on.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, PixelRatio, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { PCFShadowMap, WebGLRenderer } from 'three';
import { createStageLabels, StageLabels, type StageLabel } from './stageLabels';

/** 'missing': this device draws no 3D. 'lost': the picture went away for a moment. */
export type Graphics = 'ready' | 'missing' | 'lost';

/** What a tree of the shared core is created with; see its README. */
export interface StageHost {
  renderer: WebGLRenderer;
  shadowSize?: number;
  on?: { labels?(labels: StageLabel[]): void; render?(): void };
}

export interface StageTree {
  resize(width: number, height: number, ratio: number): void;
  pointer(event: { type: string; id: string | number; x: number; y: number; touch: boolean; time: number }): void;
  pause(value?: boolean): void;
  invalidate(): void;
  dispose(): void;
}

export interface StageSurfaceProps {
  label: string;
  create(host: StageHost): StageTree;
  onGraphics(state: Graphics): void;
}

/** How long a device gets to open a context before the app says it cannot. */
const PATIENCE = 8000;

function makeRenderer(gl: ExpoWebGLRenderingContext) {
  // expo-gl knows two of these settings and logs a line for every other one,
  // several times per texture. The rest concern pictures from a page.
  const store = gl.pixelStorei.bind(gl);
  gl.pixelStorei = (name, value) => {
    if (name === gl.UNPACK_ALIGNMENT || name === gl.UNPACK_FLIP_Y_WEBGL) store(name, value);
  };
  const canvas = {
    width: gl.drawingBufferWidth, height: gl.drawingBufferHeight, style: {}, addEventListener() {}, removeEventListener() {}, getContext: () => gl,
  };
  const renderer = new WebGLRenderer({ canvas: canvas as unknown as HTMLCanvasElement, context: gl as unknown as WebGL2RenderingContext, antialias: true });
  renderer.shadowMap.type = PCFShadowMap;
  // The buffer always has the pixels of the screen, so the picture must too.
  const setPixelRatio = renderer.setPixelRatio.bind(renderer);
  renderer.setPixelRatio = () => setPixelRatio(PixelRatio.get());
  return renderer;
}

export function StageSurface({ label, create, onGraphics }: StageSurfaceProps) {
  const tree = useRef<StageTree | null>(null);
  const renderer = useRef<WebGLRenderer | null>(null);
  const size = useRef<{ width: number; height: number } | null>(null);
  const [labels] = useState(createStageLabels);

  const resize = () => {
    if (tree.current && size.current) tree.current.resize(size.current.width, size.current.height, PixelRatio.get());
  };

  const start = useCallback((gl: ExpoWebGLRenderingContext) => {
    try {
      if (!('supportsWebGL2' in gl && gl.supportsWebGL2)) throw new Error('OpenGL ES 3 is needed');
      renderer.current = makeRenderer(gl);
      tree.current = create({
        renderer: renderer.current,
        shadowSize: 1024,
        on: { labels: labels.show, render: () => gl.endFrameEXP() },
      });
      resize();
      onGraphics('ready');
    } catch (reason) {
      console.warn('No 3D surface:', reason);
      onGraphics('missing');
    }
  }, [create, labels, onGraphics]);

  useEffect(() => {
    const waiting = setTimeout(() => {
      if (!tree.current) onGraphics('missing');
    }, PATIENCE);
    // Nothing may be drawn while the app is in the background.
    const state = AppState.addEventListener('change', (now) => tree.current?.pause(now === 'background'));
    return () => {
      clearTimeout(waiting);
      state.remove();
      tree.current?.dispose();
      renderer.current?.dispose();
      labels.dispose();
      tree.current = null;
    };
  }, [labels, onGraphics]);

  const touch = (type: string) => ({ nativeEvent }: GestureResponderEvent) => {
    for (const finger of nativeEvent.changedTouches) {
      tree.current?.pointer({ type, id: finger.identifier, x: finger.locationX, y: finger.locationY, touch: true, time: finger.timestamp });
    }
  };

  return (
    <View
      accessible
      accessibilityLabel={label}
      style={styles.surface}
      onLayout={({ nativeEvent }: LayoutChangeEvent) => {
        size.current = nativeEvent.layout;
        resize();
      }}
      onTouchStart={touch('down')}
      onTouchMove={touch('move')}
      onTouchEnd={touch('up')}
      onTouchCancel={touch('cancel')}
    >
      <GLView style={StyleSheet.absoluteFill} pointerEvents="none" msaaSamples={4} onContextCreate={start} />
      <StageLabels labels={labels} />
    </View>
  );
}

const styles = StyleSheet.create({
  surface: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, overflow: 'hidden', direction: 'ltr' },
});
