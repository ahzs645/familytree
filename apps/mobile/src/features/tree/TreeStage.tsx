/**
 * The tree as a 3D board. Layout, scene, camera and gestures are the shared
 * core in src/lib/tree3d of the web app; this gives it the family, the look of
 * the app and a surface to draw on (src/platform/stage).
 */
import { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { createTree3D, lookFromOptions } from '@core/tree3d/index.js';
import { defaultViewerOptions } from '@core-src/components/interactive/threeDTree/viewerOptions.js';
import { Button } from '@/components/controls';
import { Tree as TreeIcon } from '@/components/icons';
import { Empty, useRail } from '@/components/layout';
import { personSpan, portraitUri } from '@/components/person';
import { translate } from '@/i18n/messages';
import { StageSurface, type Graphics, type StageHost } from '@/platform/stage';
import { useApp } from '@/state/preferences';
import { signOf, stageGraph } from './graph';
import type { TreeViewProps } from './views';

type Tree = ReturnType<typeof createTree3D>;

/** Room for the zoom buttons when nothing else covers the lower edge. */
const EDGE = 16;

export function TreeStage({ ref, model, layout, focusId, selected, insets, frame, onSelect, onRefocus, onToggle, onUnavailable }: TreeViewProps) {
  const app = useApp();
  const { t, colors, dark, rtl, year, localization } = app;
  const compact = !useRail();
  const still = useReducedMotion();
  const tree = useRef<Tree | null>(null);
  const [graphics, setGraphics] = useState<Graphics>('ready');
  /** Counts the surfaces: a new one starts empty and is told everything again. */
  const [surface, setSurface] = useState(0);

  const latest = useRef({ layout, onSelect, onRefocus, onToggle });
  useEffect(() => {
    latest.current = { layout, onSelect, onRefocus, onToggle };
  });

  const [create] = useState(() => (host: StageHost) => {
    const pick = (id: string | null) => latest.current.onSelect(id ? { personId: id } : null);
    tree.current = createTree3D({
      ...host,
      on: {
        ...host.on,
        select: pick,
        menu: ({ id }: { id: string }) => pick(id),
        focus: (id: string) => latest.current.onRefocus(id),
        expand: (id: string, { side }: { side: 'older' | 'younger' }) => {
          const sign = signOf(latest.current.layout, id, side);
          if (sign) latest.current.onToggle(sign.node, sign.side);
        },
      },
    });
    setSurface((count) => count + 1);
    return tree.current;
  });

  const graph = useMemo(() => stageGraph(model, layout, focusId, !compact), [model, layout, focusId, compact]);
  const sideways = layout.orientation === 'sideways';

  useEffect(() => {
    const words = (key: string, params = {}) => translate(`canvas.generation.${key}`, params, { localization: localization as never }) as string;
    const generationName = (generation: number) => {
      const distance = Math.abs(generation);
      if (!distance) return words('own');
      const side = generation < 0 ? 'ancestor' : 'descendant';
      return distance <= 3 ? words(`${side}${distance}`) : words(`${side}N`, { value: app.number(distance) });
    };
    const spans = new Map(graph.nodes.map(({ id }) => [id, personSpan(model.person(id)!, app)]));
    tree.current?.update({
      graph,
      focusId,
      selectedId: null,
      insetTop: insets.top,
      inset: EDGE,
      look: {
        ...lookFromOptions(defaultViewerOptions({ compact }), { dark, rtl, compact }),
        direction: sideways ? 'leftToRight' : 'topToBottom',
        detailRows: [...spans.values()].some(Boolean) ? 1 : 0,
        markRow: false,
      },
      describe: ({ id }: { id: string }) => {
        const person = model.person(id)!;
        return { name: person.name, details: [spans.get(id)].filter(Boolean), marks: [], photo: portraitUri(person.thumbnail) };
      },
      title: ({ generation, years }: { generation: number; years: { from: number; to: number } | null }) => ({
        // Isolated, so that a span of years reads from left to right in Arabic too.
        years: !years ? '' : years.from === years.to ? year(years.from) : `\u2066${year(years.from)} – ${year(years.to)}\u2069`,
        name: generationName(generation),
      }),
    });
  }, [surface, graph, focusId, model, app, localization, year, insets.top, dark, rtl, compact, sideways]);

  // Something else is shown now (ancestors only, more generations): frame it anew.
  const framed = useRef(`${frame}|${focusId}`);
  useEffect(() => {
    const next = `${frame}|${focusId}`;
    const [, before] = framed.current.split('|');
    if (framed.current !== next && before === focusId) tree.current?.reset();
    framed.current = next;
  }, [frame, focusId]);

  const selectedId = selected?.personId ?? null;
  useEffect(() => {
    tree.current?.select(selectedId, { coveredBottom: insets.bottom } as object);
  }, [surface, graph, selectedId, insets.bottom]);

  useEffect(() => {
    tree.current?.setReducedMotion(still);
  }, [surface, still]);

  useImperativeHandle(ref, () => ({
    fit: () => tree.current?.fit(),
    zoomBy: (factor) => tree.current?.zoomBy(factor),
    // A chosen person is brought into view by the stage itself.
    centre: (target) => { if (!target) tree.current?.reset(); },
  }), []);

  return (
    <View style={[styles.fill, { backgroundColor: colors.bg }]}>
      <StageSurface label={t('tree.stage')} create={create} onGraphics={setGraphics} />
      {graphics !== 'ready' ? (
        <View style={[StyleSheet.absoluteFill, styles.message, { backgroundColor: colors.bg }]} accessibilityLiveRegion="polite">
          <Empty
            icon={TreeIcon}
            title={t(graphics === 'lost' ? 'tree.lostTitle' : 'tree.missingTitle')}
            body={t(graphics === 'lost' ? 'tree.lostBody' : 'tree.missingBody')}
            action={<Button label={t('tree.openFlat')} onPress={onUnavailable} />}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  message: { justifyContent: 'center' },
});

export default TreeStage;
