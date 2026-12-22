import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, IconButton, Segmented } from '@/components/controls';
import { ChevronBack, ChevronDown, ChevronUp, Close, Filter, Locate, Minus, Plus, Search, Shrink, Tree, UserPlus } from '@/components/icons';
import { Empty, Loading, Sheet, SheetScroll, useWide } from '@/components/layout';
import { Avatar, personSpan } from '@/components/person';
import { Text } from '@/components/Text';
import { readPreference, writePreference } from '@/data/treeLibrary';
import { PersonPicker } from '@/features/edit/pickers';
import { layoutTree, type TreeMode, type TreeNode, type TreeOrientation } from '@/features/tree/layout';
import { TreeCanvas, type TreeCanvasHandle } from '@/features/tree/TreeCanvas';
import { useApp } from '@/state/preferences';
import { useTree } from '@/state/tree';
import { radius, space } from '@/theme/type';

interface TreeSettings {
  mode: TreeMode;
  orientation: TreeOrientation;
  up: number;
  down: number;
}

const DEFAULTS: TreeSettings = { mode: 'hourglass', orientation: 'vertical', up: 3, down: 2 };
const NOTHING: ReadonlySet<string> = new Set();

export default function TreeScreen() {
  const app = useApp();
  const { t, colors, rtl, number } = app;
  const { tree, model, ready } = useTree();
  const { focus } = useLocalSearchParams<{ focus?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const wide = useWide();
  const canvas = useRef<TreeCanvasHandle>(null);

  const [settings, setSettings] = useState(DEFAULTS);
  const [chosen, setChosen] = useState<string | null>(focus ?? null);
  const [history, setHistory] = useState<string[]>([]);
  const [open, setOpen] = useState<{ expanded: ReadonlySet<string>; collapsed: ReadonlySet<string> }>({ expanded: NOTHING, collapsed: NOTHING });
  const [selected, setSelected] = useState<TreeNode | null>(null);
  const [sheet, setSheet] = useState(false);
  const [picking, setPicking] = useState(false);
  const [topHeight, setTopHeight] = useState(110);
  const [panelHeight, setPanelHeight] = useState(0);

  const home = useMemo(() => model.defaultPersonId(), [model]);
  const root = model.person(chosen) ?? model.person(home);

  useEffect(() => {
    void readPreference<TreeSettings>('tree').then((saved) => {
      if (saved) setSettings({ ...DEFAULTS, ...saved });
    });
  }, []);

  const change = (changes: Partial<TreeSettings>) => {
    const next = { ...settings, ...changes };
    setSettings(next);
    setOpen({ expanded: NOTHING, collapsed: NOTHING });
    void writePreference('tree', next);
  };

  const focusOn = useCallback((id: string, remember = true) => {
    if (remember && root && root.id !== id) setHistory((past) => [...past.slice(-20), root.id]);
    setChosen(id);
    setSelected(null);
    setOpen({ expanded: NOTHING, collapsed: NOTHING });
  }, [root]);

  // Arriving from a person page asks for that person, each time.
  const asked = useRef(focus);
  useEffect(() => {
    if (!focus) return;
    if (asked.current !== focus) focusOn(focus);
    asked.current = focus;
    // Cleared so that asking for the same person again is a new request.
    router.setParams({ focus: undefined });
    asked.current = undefined;
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  const layout = useMemo(() => (root ? layoutTree(model, root.id, {
    mode: settings.mode,
    orientation: settings.orientation,
    rtl,
    ancestorDepth: settings.up,
    descendantDepth: settings.down,
    ...open,
  }) : null), [model, root, settings, rtl, open]);

  const toggle = useCallback((node: TreeNode, side: 'up' | 'down') => {
    const key = `${side}:${node.personId}`;
    const isOpen = node[side]?.open;
    setOpen((current) => {
      const expanded = new Set(current.expanded);
      const collapsed = new Set(current.collapsed);
      if (isOpen) {
        expanded.delete(key);
        collapsed.add(key);
      } else {
        collapsed.delete(key);
        expanded.add(key);
      }
      return { expanded, collapsed };
    });
    setSelected(node);
  }, []);

  const select = useCallback((node: TreeNode | null) => {
    setSelected(node);
    if (node) canvas.current?.centre(node.key);
  }, []);
  const focusNode = useCallback((node: TreeNode) => focusOn(node.personId), [focusOn]);

  if (!ready) return <View style={[styles.fill, { backgroundColor: colors.bg }]}><Loading /></View>;
  if (!root || !layout) {
    return (
      <View style={[styles.fill, { backgroundColor: colors.bg }]}>
        <Empty icon={Tree} title={t('home.emptyTitle')} body={t('home.emptyBody')} action={<Button icon={UserPlus} label={t('home.addFirst')} onPress={() => router.push('/person/edit')} />} />
      </View>
    );
  }

  const node = selected ? layout.nodes.find((entry) => entry.key === selected.key) ?? null : null;
  const person = node ? model.person(node.personId) : undefined;
  const describe = (id: string) => {
    const descendants = model.descendantCount(id);
    return descendants ? t('home.descendants', { count: descendants }) : t('home.ancestors', { count: model.ancestorCount(id) });
  };
  const canvasInsets = { top: topHeight, bottom: person ? panelHeight + space.lg : 0 };

  return (
    <View style={[styles.fill, { backgroundColor: colors.bg }]}>
      <TreeCanvas
        ref={canvas}
        layout={layout}
        model={model}
        selectedKey={node?.key ?? null}
        insets={canvasInsets}
        frame={`${tree?.id}:${root.id}:${settings.mode}:${settings.orientation}:${settings.up}:${settings.down}:${rtl}`}
        onSelect={select}
        onFocus={focusNode}
        onToggle={toggle}
      />

      <View
        pointerEvents="box-none"
        style={[styles.top, { paddingTop: insets.top + space.sm }]}
        onLayout={(event) => setTopHeight(event.nativeEvent.layout.height + space.sm)}
      >
        <View style={[styles.bar, { backgroundColor: colors.surface }, wide && styles.barWide]}>
          {history.length ? (
            <IconButton
              icon={ChevronBack}
              directional
              label={t('tree.previous', { name: model.person(history[history.length - 1])?.name })}
              onPress={() => {
                focusOn(history[history.length - 1]!, false);
                setHistory((past) => past.slice(0, -1));
              }}
            />
          ) : null}
          <Text weight="semibold" numberOfLines={1} style={[styles.title, !history.length && { paddingStart: space.md }]}>{root.name}</Text>
          <IconButton icon={Search} label={t('tree.find')} onPress={() => setPicking(true)} />
          <IconButton icon={Filter} label={t('tree.options')} onPress={() => setSheet(true)} />
        </View>
        <View style={[styles.modes, wide && styles.modesWide]}>
          <Segmented
            label={t('tree.mode')}
            value={settings.mode}
            onChange={(mode) => change({ mode })}
            options={(['hourglass', 'ancestors', 'descendants'] as const).map((value) => ({ value, label: t(`tree.${value}`) }))}
          />
        </View>
      </View>

      <View pointerEvents="box-none" style={[styles.zoom, { bottom: (person && !wide ? panelHeight : 0) + space.lg + (wide ? insets.bottom : 0) }]}>
        {wide ? <IconButton filled icon={Plus} label={t('tree.zoomIn')} onPress={() => canvas.current?.zoomBy(1.35)} /> : null}
        {wide ? <IconButton filled icon={Minus} label={t('tree.zoomOut')} onPress={() => canvas.current?.zoomBy(1 / 1.35)} /> : null}
        <IconButton filled icon={Shrink} label={t('tree.fit')} onPress={() => canvas.current?.fit()} />
        <IconButton filled icon={Locate} label={t('tree.toRoot')} onPress={() => canvas.current?.centre(layout.nodes.find((entry) => entry.role === 'root')!.key, 0.9)} />
      </View>

      {node && person ? (
        <View
          style={[styles.panel, wide && styles.panelWide, { backgroundColor: colors.surface }]}
          onLayout={(event) => setPanelHeight(event.nativeEvent.layout.height)}
        >
          <View style={styles.panelHead}>
            <Avatar person={person} size={48} />
            <View style={styles.fill}>
              <Text weight="semibold" numberOfLines={2}>{person.name}</Text>
              <Text variant="small" tone="secondary" numberOfLines={1}>
                {[personSpan(person, app), describe(person.id)].filter(Boolean).join(t('list.dot'))}
              </Text>
            </View>
            <IconButton icon={Close} label={t('close')} onPress={() => setSelected(null)} />
          </View>
          <View style={styles.panelActions}>
            <Button label={t('tree.openPerson')} onPress={() => router.push({ pathname: '/person/[id]', params: { id: person.id } })} style={styles.fill} />
            {person.id !== root.id ? <Button kind="secondary" icon={Locate} label={t('tree.focus')} onPress={() => focusOn(person.id)} style={styles.fill} /> : null}
          </View>
          {node.up || node.down ? (
            <View style={styles.panelActions}>
              {node.up ? <Button kind="secondary" icon={node.up.open ? ChevronDown : ChevronUp} label={t(node.up.open ? 'tree.hideParents' : 'tree.showParents')} onPress={() => toggle(node, 'up')} style={styles.fill} /> : null}
              {node.down ? <Button kind="secondary" icon={node.down.open ? ChevronUp : ChevronDown} label={t(node.down.open ? 'tree.hideChildren' : 'tree.showChildren', { count: node.down.count })} onPress={() => toggle(node, 'down')} style={styles.fill} /> : null}
            </View>
          ) : null}
        </View>
      ) : null}

      <PersonPicker visible={picking} onClose={() => setPicking(false)} title={t('tree.find')} onPick={(choice) => focusOn(choice.id)} />
      <Sheet visible={sheet} onClose={() => setSheet(false)} title={t('tree.options')}>
        <SheetScroll>
          <View style={styles.group}>
            <Text variant="label" tone="secondary">{t('tree.orientation')}</Text>
            <Segmented
              label={t('tree.orientation')}
              value={settings.orientation}
              onChange={(orientation) => change({ orientation })}
              options={(['vertical', 'sideways'] as const).map((value) => ({ value, label: t(`tree.${value}`) }))}
            />
          </View>
          {settings.mode !== 'descendants' ? <Stepper label={t('tree.generationsUp')} value={settings.up} onChange={(up) => change({ up })} format={number} /> : null}
          {settings.mode !== 'ancestors' ? <Stepper label={t('tree.generationsDown')} value={settings.down} onChange={(down) => change({ down })} format={number} /> : null}
          <Text variant="small" tone="secondary">{t('tree.hint')}</Text>
          <Button label={t('done')} onPress={() => setSheet(false)} />
        </SheetScroll>
      </Sheet>
    </View>
  );
}

function Stepper({ label, value, onChange, format }: { label: string; value: number; onChange: (value: number) => void; format: (value: number) => string }) {
  const { t, colors } = useApp();
  return (
    <View style={styles.stepper}>
      <Text style={styles.fill}>{label}</Text>
      <View style={[styles.stepperButtons, { backgroundColor: colors.sunken }]}>
        <IconButton icon={Minus} label={t('tree.fewer')} disabled={value <= 1} onPress={() => onChange(value - 1)} />
        <Text weight="semibold" align="center" style={styles.count} accessibilityLiveRegion="polite">{format(value)}</Text>
        <IconButton icon={Plus} label={t('tree.moreGenerations')} disabled={value >= 12} onPress={() => onChange(value + 1)} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  top: { position: 'absolute', top: 0, start: 0, end: 0, paddingHorizontal: space.md, gap: space.sm },
  bar: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.lg, minHeight: 52, paddingHorizontal: 2 },
  barWide: { maxWidth: 440 },
  title: { flex: 1 },
  modes: { alignSelf: 'stretch' },
  modesWide: { width: 440 },
  zoom: { position: 'absolute', end: space.md, gap: space.sm },
  panel: { position: 'absolute', start: space.md, end: space.md, bottom: space.md, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  panelWide: { end: undefined, width: 440 },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginEnd: -space.sm },
  panelActions: { flexDirection: 'row', gap: space.sm },
  group: { gap: space.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  stepperButtons: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md },
  count: { minWidth: 28 },
});
