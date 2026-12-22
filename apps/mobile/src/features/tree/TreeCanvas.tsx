/**
 * The moving picture: a plane of plain native views under one transform.
 *
 * Panning and zooming only change that transform, on the UI thread, so the
 * JavaScript side is idle while a finger is down. React re-renders in two
 * cases: when the view nears the edge of the cards drawn so far, and when the
 * zoom crosses a level of detail. Names stay text, not pixels, at every zoom.
 */
import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation, Easing, useAnimatedReaction, useAnimatedStyle, useReducedMotion, useSharedValue, withDecay, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Avatar, personSpan } from '@/components/person';
import { Text } from '@/components/Text';
import type { FamilyModel, Person } from '@/data/family';
import { useApp } from '@/state/preferences';
import { radius } from '@/theme/type';
import { bandIndex, LINE, type TreeBand, type TreeLayout, type TreeLink, type TreeNode } from './layout';

const MIN_SCALE = 0.05;
const MAX_SCALE = 1.7;
const EASE = { duration: 320, easing: Easing.out(Easing.cubic) };
/** Small trees are drawn whole; culling would only add work. */
const DRAW_ALL = 140;
const CORNER = 10;
const BADGE = 26;

type Detail = 'full' | 'names' | 'blocks';
const detailFor = (scale: number): Detail => {
  'worklet';
  return scale >= 0.52 ? 'full' : scale >= 0.2 ? 'names' : 'blocks';
};

export interface TreeCanvasHandle {
  fit(animated?: boolean): void;
  centre(key: string, scale?: number): void;
  zoomBy(factor: number): void;
}

export interface Insets {
  top: number;
  bottom: number;
}

interface Props {
  ref?: Ref<TreeCanvasHandle>;
  layout: TreeLayout;
  model: FamilyModel;
  selectedKey: string | null;
  /** Space covered by the controls above and the panel below. */
  insets: Insets;
  /** Changes when the tree is about someone or something else and should be framed anew. */
  frame: string;
  onSelect(node: TreeNode | null): void;
  onFocus(node: TreeNode): void;
  onToggle(node: TreeNode, side: 'up' | 'down'): void;
}

const clamp = (value: number, low: number, high: number) => {
  'worklet';
  return Math.min(high, Math.max(low, value));
};

export function TreeCanvas({ ref, layout, model, selectedKey, insets, frame, onSelect, onFocus, onToggle }: Props) {
  const { colors } = useApp();
  const still = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [detail, setDetail] = useState<Detail>('full');
  const [windowRect, setWindowRect] = useState<Rect | null>(null);

  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const scale = useSharedValue(1);
  const start = useSharedValue({ x: 0, y: 0, scale: 1, focalX: 0, focalY: 0 });
  const view = useSharedValue({ width: 0, height: 0 });
  const plane = useSharedValue({ width: layout.width, height: layout.height });
  /** The part of the plane currently drawn, and whether that is all of it. */
  const drawn = useSharedValue<Rect & { all: boolean }>({ left: 0, top: 0, right: 0, bottom: 0, all: true });

  // -- Camera --

  const moveTo = useCallback((nextX: number, nextY: number, nextScale: number, animated: boolean) => {
    for (const [value, target] of [[x, nextX], [y, nextY], [scale, nextScale]] as const) {
      cancelAnimation(value);
      value.set(animated && !still ? withTiming(target, EASE) : target);
    }
  }, [x, y, scale, still]);

  const usableHeight = Math.max(120, size.height - insets.top - insets.bottom);

  const fit = useCallback((animated = true) => {
    if (!size.width) return;
    const margin = 44;
    const next = clamp(Math.min(size.width / (layout.width - margin * 2), usableHeight / (layout.height - margin * 2)), MIN_SCALE, 1);
    moveTo((size.width - layout.width * next) / 2, insets.top + (usableHeight - layout.height * next) / 2, next, animated);
  }, [size.width, usableHeight, insets.top, layout, moveTo]);

  const centreAt = useCallback((point: { x: number; y: number }, nextScale: number, animated = true) => {
    moveTo(size.width / 2 - point.x * nextScale, insets.top + usableHeight / 2 - point.y * nextScale, nextScale, animated);
  }, [size.width, usableHeight, insets.top, moveTo]);

  const centre = useCallback((key: string, nextScale?: number) => {
    const node = layout.nodes.find((entry) => entry.key === key);
    if (!node) return;
    centreAt({ x: node.x + layout.card.width / 2, y: node.y + layout.card.height / 2 }, nextScale ?? clamp(scale.get(), 0.75, MAX_SCALE));
  }, [layout, centreAt, scale]);

  const zoomBy = useCallback((factor: number) => {
    const next = clamp(scale.get() * factor, MIN_SCALE, MAX_SCALE);
    const ratio = next / scale.get();
    const cx = size.width / 2;
    const cy = insets.top + usableHeight / 2;
    moveTo(cx - (cx - x.get()) * ratio, cy - (cy - y.get()) * ratio, next, true);
  }, [scale, size.width, insets.top, usableHeight, moveTo, x, y]);

  useImperativeHandle(ref, () => ({ fit, centre, zoomBy }), [fit, centre, zoomBy]);

  // Frame a new tree: everything if it stays readable, otherwise around the root.
  const framed = useRef<{ frame: string; layout: TreeLayout } | null>(null);
  useEffect(() => {
    if (!size.width) return;
    const previous = framed.current;
    framed.current = { frame, layout };
    plane.set({ width: layout.width, height: layout.height });
    if (previous?.frame === frame) {
      if (previous.layout === layout) return;
      // A branch opened or closed: hold the root (or the selected card) in place.
      const at = (from: TreeLayout) => {
        const node = from.nodes.find((entry) => entry.key === selectedKey);
        return node ? { x: node.x, y: node.y } : from.root;
      };
      const before = at(previous.layout);
      const after = at(layout);
      const s = scale.get();
      cancelAnimation(x);
      cancelAnimation(y);
      x.set(x.get() + (before.x - after.x) * s);
      y.set(y.get() + (before.y - after.y) * s);
      return;
    }
    const whole = Math.min(size.width / (layout.width - 88), usableHeight / (layout.height - 88));
    if (whole >= 0.62) fit(false);
    else {
      // Around the root, but without leaving half the screen empty when the
      // tree only grows one way from them.
      const s = size.width < 600 ? 0.8 : 0.9;
      const along = (at: number, content: number, start: number, room: number) => {
        const centred = start + room / 2 - at * s;
        const first = start;
        const last = start + room - content * s;
        return last >= first ? (first + last) / 2 : clamp(centred, last, first);
      };
      moveTo(along(layout.root.x, layout.width, 0, size.width), along(layout.root.y, layout.height, insets.top, usableHeight), s, false);
    }
  }, [frame, layout, size.width]); // eslint-disable-line react-hooks/exhaustive-deps

  // -- What to draw --

  const drawAll = layout.nodes.length <= DRAW_ALL;
  const redraw = useCallback((left: number, top: number, right: number, bottom: number, nextDetail: Detail) => {
    setDetail(nextDetail);
    setWindowRect({ left, top, right, bottom });
  }, []);

  useAnimatedReaction(
    () => {
      const s = scale.get();
      const left = -x.get() / s;
      const top = -y.get() / s;
      return { left, top, right: left + view.get().width / s, bottom: top + view.get().height / s, detail: detailFor(s) };
    },
    (now, before) => {
      const have = drawn.get();
      const inside = have.all || (now.left >= have.left && now.top >= have.top && now.right <= have.right && now.bottom <= have.bottom);
      if (inside && before && before.detail === now.detail) return;
      const width = now.right - now.left;
      const height = now.bottom - now.top;
      const next = { left: now.left - width * 0.75, top: now.top - height * 0.75, right: now.right + width * 0.75, bottom: now.bottom + height * 0.75 };
      drawn.set({ ...next, all: have.all });
      scheduleOnRN(redraw, next.left, next.top, next.right, next.bottom, now.detail);
    },
  );
  useEffect(() => {
    drawn.set({ ...drawn.get(), all: drawAll });
  }, [drawAll, drawn]);

  const nodes = useMemo(() => (
    drawAll || !windowRect ? layout.nodes : layout.nodes.filter((node) => (
      node.x < windowRect.right && node.x + layout.card.width > windowRect.left && node.y < windowRect.bottom && node.y + layout.card.height > windowRect.top
    ))
  ), [layout, windowRect, drawAll]);
  const links = useMemo(() => (
    drawAll || !windowRect ? layout.links : layout.links.filter((link) => (
      link.x < windowRect.right && link.x + link.width > windowRect.left && link.y < windowRect.bottom && link.y + link.height > windowRect.top
    ))
  ), [layout, windowRect, drawAll]);

  // -- Touch --

  const lastTap = useRef<{ key: string; at: number } | null>(null);
  const tapped = useCallback((screenX: number, screenY: number) => {
    const s = scale.get();
    const px = (screenX - x.get()) / s;
    const py = (screenY - y.get()) / s;
    const slop = 10 / s;
    const { width, height } = layout.card;
    for (const node of layout.nodes) {
      for (const side of ['up', 'down'] as const) {
        const toggle = node[side];
        if (!toggle || (toggle.open && node.key !== selectedKey) || detailFor(s) !== 'full') continue;
        const at = badgeCentre(layout, node, side);
        if (Math.hypot(px - at.x, py - at.y) < BADGE / 2 + slop) {
          onToggle(node, side);
          return;
        }
      }
    }
    const node = layout.nodes.find((entry) => px >= entry.x && px <= entry.x + width && py >= entry.y && py <= entry.y + height);
    if (!node) {
      onSelect(null);
      return;
    }
    const now = Date.now();
    if (lastTap.current?.key === node.key && now - lastTap.current.at < 350) {
      lastTap.current = null;
      onFocus(node);
      return;
    }
    lastTap.current = { key: node.key, at: now };
    onSelect(node);
  }, [layout, selectedKey, onToggle, onSelect, onFocus, scale, x, y]);

  const gesture = useMemo(() => {
    // Keeps some of the tree in sight however far it is thrown.
    const boundsX = () => {
      'worklet';
      const w = plane.get().width * scale.get();
      return [Math.min(0, view.get().width - w) - view.get().width * 0.5, Math.max(0, view.get().width - w) + view.get().width * 0.5] as [number, number];
    };
    const boundsY = () => {
      'worklet';
      const h = plane.get().height * scale.get();
      return [Math.min(0, view.get().height - h) - view.get().height * 0.5, Math.max(0, view.get().height - h) + view.get().height * 0.5] as [number, number];
    };
    const pan = Gesture.Pan()
      .averageTouches(true)
      .minDistance(4)
      .onStart(() => {
        cancelAnimation(x);
        cancelAnimation(y);
      })
      .onChange((event) => {
        x.set(clamp(x.get() + event.changeX, ...boundsX()));
        y.set(clamp(y.get() + event.changeY, ...boundsY()));
      })
      .onEnd((event) => {
        x.set(withDecay({ velocity: event.velocityX, clamp: boundsX(), deceleration: 0.996 }));
        y.set(withDecay({ velocity: event.velocityY, clamp: boundsY(), deceleration: 0.996 }));
      });
    const pinch = Gesture.Pinch()
      .onStart((event) => {
        cancelAnimation(x);
        cancelAnimation(y);
        cancelAnimation(scale);
        start.set({ x: x.get(), y: y.get(), scale: scale.get(), focalX: event.focalX, focalY: event.focalY });
      })
      .onUpdate((event) => {
        const next = clamp(start.get().scale * event.scale, MIN_SCALE, MAX_SCALE);
        const ratio = next / scale.get();
        x.set(event.focalX - (event.focalX - x.get()) * ratio);
        y.set(event.focalY - (event.focalY - y.get()) * ratio);
        scale.set(next);
      });
    const tap = Gesture.Tap().maxDuration(260).maxDistance(10).onEnd((event, success) => {
      if (success) scheduleOnRN(tapped, event.x, event.y);
    });
    return Gesture.Race(tap, Gesture.Simultaneous(pan, pinch));
  }, [tapped, x, y, scale, start, view, plane]);

  // Mouse wheel and trackpad, for browsers and desktop windows.
  const surface = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    const element = surface.current as unknown as HTMLElement | null;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      cancelAnimation(x);
      cancelAnimation(y);
      cancelAnimation(scale);
      if (event.ctrlKey || event.metaKey) {
        const box = element!.getBoundingClientRect();
        const next = clamp(scale.get() * Math.exp(-event.deltaY * 0.006), MIN_SCALE, MAX_SCALE);
        const ratio = next / scale.get();
        const px = event.clientX - box.left;
        const py = event.clientY - box.top;
        x.set(px - (px - x.get()) * ratio);
        y.set(py - (py - y.get()) * ratio);
        scale.set(next);
      } else {
        x.set(x.get() - (event.shiftKey ? event.deltaY : event.deltaX));
        y.set(y.get() - (event.shiftKey ? 0 : event.deltaY));
      }
    };
    element?.addEventListener('wheel', wheel, { passive: false });
    return () => element?.removeEventListener('wheel', wheel);
  }, [x, y, scale]);

  const planeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }],
  }));

  return (
    <GestureDetector gesture={gesture}>
      <View
        ref={surface}
        collapsable={false}
        style={[styles.surface, { backgroundColor: colors.bg }]}
        onLayout={(event: LayoutChangeEvent) => {
          const { width, height } = event.nativeEvent.layout;
          view.set({ width, height });
          setSize({ width, height });
        }}
      >
        <Bands layout={layout} x={x} y={y} scale={scale} size={size} />
        <Animated.View style={[styles.plane, { width: layout.width, height: layout.height }, planeStyle]}>
          {links.map((link) => <Link key={link.key} link={link} color={colors.bands[bandIndex(link.generation)]!} thick={detail === 'blocks'} />)}
          {nodes.map((node) => {
            const person = model.person(node.personId);
            return person ? (
              <Card
                key={node.key}
                node={node}
                person={person}
                width={layout.card.width}
                height={layout.card.height}
                sideways={layout.orientation === 'sideways'}
                detail={detail}
                selected={node.key === selectedKey}
                onSelect={onSelect}
              />
            ) : null;
          })}
          {detail === 'full' ? nodes.map((node) => (['up', 'down'] as const).map((side) => {
            const toggle = node[side];
            if (!toggle || (toggle.open && node.key !== selectedKey)) return null;
            return <Badge key={`${node.key}${side}`} at={badgeCentre(layout, node, side)} color={colors.bands[bandIndex(node.generation + (side === 'up' ? -1 : 1))]!} count={toggle.count} open={toggle.open} />;
          })) : null}
        </Animated.View>
        <BandLabels layout={layout} x={x} y={y} scale={scale} insets={insets} />
      </View>
    </GestureDetector>
  );
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Where the open/close badge of a card sits: on the edge its relatives attach to. */
function badgeCentre(layout: TreeLayout, node: TreeNode, side: 'up' | 'down') {
  const { width, height } = layout.card;
  if (layout.orientation === 'vertical') return { x: node.x + width / 2, y: side === 'up' ? node.y : node.y + height };
  // Sideways, relatives sit left or right depending on mode and direction; the bands tell which.
  const self = layout.bands.find((band) => band.generation === node.generation)!;
  const next = layout.bands.find((band) => band.generation === node.generation + (side === 'up' ? -1 : 1));
  const other = layout.bands.find((band) => band.generation === node.generation + (side === 'up' ? 1 : -1));
  const right = next ? next.start > self.start : other ? other.start < self.start : side === 'down';
  return { x: right ? node.x + width : node.x, y: node.y + height / 2 };
}

const Link = memo(function Link({ link, color, thick }: { link: TreeLink; color: string; thick: boolean }) {
  const width = thick ? LINE * 2 : LINE;
  const has = (edge: TreeLink['edges'][number]) => (link.edges.includes(edge) ? width : 0);
  const corner = Math.min(CORNER, link.width - LINE, link.height - LINE);
  return (
    <View
      style={{
        position: 'absolute',
        left: link.x,
        top: link.y,
        width: link.width,
        height: link.height,
        borderColor: color,
        opacity: link.faint ? 0.45 : 1,
        borderTopWidth: has('top'),
        borderBottomWidth: has('bottom'),
        borderLeftWidth: has('left'),
        borderRightWidth: has('right'),
        ...(link.corner && corner > 0 ? { [`border${link.corner[0]!.toUpperCase()}${link.corner.slice(1)}Radius`]: corner } : {}),
      }}
    />
  );
});

const Card = memo(function Card({ node, person, width, height, sideways, detail, selected, onSelect }: {
  node: TreeNode; person: Person; width: number; height: number; sideways: boolean; detail: Detail; selected: boolean; onSelect: (node: TreeNode) => void;
}) {
  const app = useApp();
  const { colors, rtl, t } = app;
  const root = node.role === 'root';
  const box = {
    left: node.x,
    top: node.y,
    width,
    height,
    direction: rtl ? 'rtl' as const : 'ltr' as const,
    backgroundColor: root ? colors.accent : detail === 'full' ? colors.surface : colors[`${person.sex}Tint`],
  };
  if (detail === 'blocks') {
    return <View style={[styles.card, box, !root && { backgroundColor: colors[person.sex] }]} />;
  }
  const span = personSpan(person, app);
  const ink = root ? colors.onAccent : colors.text;
  return (
    <View
      accessible
      accessibilityRole="button"
      accessibilityLabel={[person.name, span].filter(Boolean).join(t('list.separator'))}
      accessibilityState={{ selected }}
      onAccessibilityTap={() => onSelect(node)}
      {...(Platform.OS === 'web' ? {
        tabIndex: 0,
        onKeyDown: (event: { key: string; preventDefault: () => void }) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          onSelect(node);
        },
      } as object : {})}
      style={[styles.card, sideways || detail === 'names' ? styles.cardRow : styles.cardColumn, box, selected && [styles.selected, { borderColor: root ? colors.bands[3] : colors.accent }]]}
    >
      {detail === 'names' ? (
        <Text weight="semibold" align="center" numberOfLines={2} style={[styles.bigName, { color: ink }]}>{person.shortName}</Text>
      ) : (
        <>
          <Avatar person={person} size={sideways ? 34 : 36} />
          <View style={sideways ? styles.cardText : styles.cardTextTall}>
            <Text variant="small" weight="medium" align={sideways ? undefined : 'center'} numberOfLines={span && sideways ? 1 : 2} style={[styles.name, { color: person.named || root ? ink : colors.secondary }]}>{person.name}</Text>
            {span ? <Text variant="small" align={sideways ? undefined : 'center'} numberOfLines={1} style={[styles.span, { color: root ? colors.onAccent : colors.secondary }]}>{span}</Text> : null}
          </View>
        </>
      )}
      {node.repeated ? <View style={[styles.repeated, { backgroundColor: colors.bands[3] }]} /> : null}
    </View>
  );
});

function Badge({ at, color, count, open }: { at: { x: number; y: number }; color: string; count: number; open: boolean }) {
  const { colors, number } = useApp();
  return (
    <View pointerEvents="none" style={[styles.badge, { left: at.x - BADGE / 2, top: at.y - BADGE / 2, backgroundColor: colors.surface, borderColor: color }]}>
      <Text align="center" weight="semibold" style={styles.badgeText}>{open ? '−' : number(count)}</Text>
    </View>
  );
}

// -- Generation bands --

interface BandProps {
  layout: TreeLayout;
  x: SharedValue<number>;
  y: SharedValue<number>;
  scale: SharedValue<number>;
}

/** One coloured stripe per generation, always as long as the window. */
function Bands({ layout, x, y, scale, size }: BandProps & { size: { width: number; height: number } }) {
  const { colors } = useApp();
  const vertical = layout.orientation === 'vertical';
  const style = useAnimatedStyle(() => ({
    transform: vertical ? [{ translateY: y.get() }, { scaleY: scale.get() }] : [{ translateX: x.get() }, { scaleX: scale.get() }],
  }), [vertical]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.plane, vertical ? { width: size.width, height: layout.height } : { width: layout.width, height: size.height }, style]}
    >
      {layout.bands.map((band) => (
        <View
          key={band.generation}
          style={[
            styles.band,
            vertical ? { top: band.start, height: band.size, left: 0, right: 0 } : { left: band.start, width: band.size, top: 0, bottom: 0 },
            { backgroundColor: colors.bandTints[bandIndex(band.generation)] },
          ]}
        />
      ))}
    </Animated.View>
  );
}

function BandLabels({ layout, x, y, scale, insets }: BandProps & { insets: Insets }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {layout.bands.filter((band) => band.generation !== 0).map((band) => (
        <BandLabel key={band.generation} band={band} vertical={layout.orientation === 'vertical'} x={x} y={y} scale={scale} top={insets.top} />
      ))}
    </View>
  );
}

function BandLabel({ band, vertical, x, y, scale, top }: Omit<BandProps, 'layout'> & { band: TreeBand; vertical: boolean; top: number }) {
  const { colors, t, rtl } = useApp();
  const style = useAnimatedStyle(() => {
    const at = band.start * scale.get();
    // Stripes thinner than the label would make them collide.
    const opacity = band.size * scale.get() > (vertical ? 34 : 84) ? 1 : 0;
    return vertical
      ? { opacity, transform: [{ translateY: y.get() + at + 5 }] }
      : { opacity, transform: [{ translateX: x.get() + at + 6 }, { translateY: top }] };
  }, [band, vertical, top]);
  const steps = Math.abs(band.generation);
  const label = steps <= 2 ? t(`tree.${band.generation < 0 ? 'up' : 'down'}${steps}`) : t(band.generation < 0 ? 'tree.upMany' : 'tree.downMany', { count: steps });
  return (
    <Animated.View style={[styles.bandLabel, { backgroundColor: colors.bandTints[bandIndex(band.generation)] }, vertical && (rtl ? { right: 8 } : { left: 8 }), !vertical && { left: 0 }, style]}>
      <Text variant="small" weight="semibold" style={[styles.bandText, { color: colors.text }]}>{label}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  surface: { flex: 1, overflow: 'hidden', direction: 'ltr', ...(Platform.OS === 'web' ? { touchAction: 'none', userSelect: 'none', cursor: 'grab' } as object : {}) },
  plane: { position: 'absolute', left: 0, top: 0, transformOrigin: 'top left' },
  band: { position: 'absolute' },
  card: { position: 'absolute', borderRadius: radius.md },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 9, justifyContent: 'center' },
  cardColumn: { alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 5 },
  selected: { borderWidth: 3, paddingHorizontal: 4 },
  cardText: { flex: 1, minWidth: 0 },
  cardTextTall: { width: '100%' },
  name: { fontSize: 12.5, lineHeight: 20 },
  span: { fontSize: 11, lineHeight: 16 },
  bigName: { fontSize: 22, lineHeight: 30, flexShrink: 1 },
  repeated: { position: 'absolute', top: 6, end: 6, width: 7, height: 7, borderRadius: 4 },
  badge: { position: 'absolute', width: BADGE, height: BADGE, borderRadius: BADGE / 2, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 12, lineHeight: 17 },
  bandLabel: { position: 'absolute', top: 0, paddingHorizontal: 7, borderRadius: radius.sm },
  bandText: { fontSize: 12 },
});
