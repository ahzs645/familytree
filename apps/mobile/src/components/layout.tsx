/** Screens, sections, rows and overlays. */
import { useEffect, type ReactNode } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, useWindowDimensions, View,
  type StyleProp, type ViewStyle,
} from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useShortcuts } from '@/platform/shortcuts';
import { keyboardBehavior } from '@/platform/system';
import { useApp } from '@/state/preferences';
import { HIT, radius, space } from '@/theme/type';
import { Button, Icon, IconButton, type Touch } from './controls';
import { ChevronBack, ChevronForward, Close, type LucideIcon } from './icons';
import { Text } from './Text';

export const CONTENT_WIDTH = 760;
/** Room for the navigation beside the page: tablets, phones on their side, desktop windows. */
export const RAIL = 700;
/** Room for a list beside its detail as well. */
export const WIDE = 900;

export const useRail = () => useWindowDimensions().width >= RAIL;
export const useWide = () => useWindowDimensions().width >= WIDE;

/** Goes back, or home when the screen was opened directly from a link. */
export function useGoBack() {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace('/'));
}

export function Header({ title, back = true, actions, onBack, large }: {
  title: string; back?: boolean; actions?: ReactNode; onBack?: () => void; large?: boolean;
}) {
  const { t, colors } = useApp();
  const insets = useSafeAreaInsets();
  const goBack = useGoBack();
  return (
    <View style={{ paddingTop: insets.top, backgroundColor: colors.bg }}>
      <View style={[styles.header, !back && styles.headerRoot]}>
        {back ? <IconButton icon={ChevronBack} directional label={t('back')} onPress={onBack ?? goBack} /> : null}
        <Text accessibilityRole="header" variant={large ? 'title' : 'heading'} numberOfLines={1} style={styles.grow}>{title}</Text>
        {actions}
      </View>
    </View>
  );
}

/** A page with a header. Content keeps a readable width on wide windows. */
export function Screen({ title, back, actions, onBack, large, children, scroll = true, footer, onSubmit }: {
  title: string; back?: boolean; actions?: ReactNode; onBack?: () => void; large?: boolean;
  children: ReactNode; scroll?: boolean; footer?: ReactNode;
  /** Saves the form; Enter does the same on a keyboard. */
  onSubmit?: () => void;
}) {
  const { colors } = useApp();
  const insets = useSafeAreaInsets();
  const goBack = useGoBack();
  const showing = useIsFocused();
  useShortcuts({ ...(back !== false && { Escape: onBack ?? goBack }), ...(onSubmit && { Enter: onSubmit }) }, { enabled: showing });
  return (
    <View style={[styles.fill, { backgroundColor: colors.bg }]}>
      <Header title={title} back={back} actions={actions} onBack={onBack} large={large} />
      <KeyboardAvoidingView style={styles.fill} behavior={keyboardBehavior}>
        {scroll ? (
          <ScrollView
            style={styles.fill}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={[styles.page, { paddingBottom: footer ? space.xl : insets.bottom + space.xxl }]}
          >
            {children}
          </ScrollView>
        ) : children}
        {footer ? <View style={[styles.footer, { backgroundColor: colors.bg, paddingBottom: insets.bottom + space.md }]}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </View>
  );
}

export function Section({ title, action, children, plain }: { title?: string; action?: ReactNode; children: ReactNode; plain?: boolean }) {
  const { colors } = useApp();
  return (
    <View style={styles.section}>
      {title ? (
        <View style={styles.sectionHead}>
          <Text variant="heading" accessibilityRole="header" style={styles.grow}>{title}</Text>
          {action}
        </View>
      ) : null}
      {plain ? children : <View style={[styles.surface, { backgroundColor: colors.surface }]}>{children}</View>}
    </View>
  );
}

export function TextAction({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={({ pressed }) => [styles.textAction, pressed && styles.pressed]}>
      <Text variant="label" tone="accent">{label}</Text>
    </Pressable>
  );
}

export function Row({ title, subtitle, detail, icon, iconColor, leading, trailing, onPress, chevron = Boolean(onPress), selected, tone, label, titleLines = 2 }: {
  title: string; subtitle?: string; detail?: string; icon?: LucideIcon; iconColor?: string; leading?: ReactNode; trailing?: ReactNode;
  onPress?: () => void; chevron?: boolean; selected?: boolean; tone?: 'danger'; label?: string; titleLines?: number;
}) {
  const { colors } = useApp();
  const body = (
    <>
      {leading ?? (icon ? (
        <View style={styles.rowIcon}><Icon icon={icon} color={iconColor ?? (tone === 'danger' ? colors.danger : colors.secondary)} /></View>
      ) : null)}
      <View style={styles.grow}>
        <Text tone={tone ?? 'text'} numberOfLines={titleLines}>{title}</Text>
        {subtitle ? <Text variant="small" tone="secondary" numberOfLines={3}>{subtitle}</Text> : null}
      </View>
      {detail ? <Text variant="label" tone="secondary" weight="regular">{detail}</Text> : null}
      {trailing}
      {chevron ? <Icon icon={ChevronForward} size={18} color={colors.secondary} directional /> : null}
    </>
  );
  if (!onPress) return <View style={styles.row}>{body}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed, hovered }: Touch) => [styles.row, hovered && { backgroundColor: colors.hover }, selected && { backgroundColor: colors.accentTint }, pressed && { backgroundColor: colors.sunken }]}
    >
      {body}
    </Pressable>
  );
}

export function Empty({ icon, title, body, action }: { icon: LucideIcon; title: string; body?: string; action?: ReactNode }) {
  const { colors } = useApp();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.sunken }]}><Icon icon={icon} size={28} color={colors.secondary} /></View>
      <Text variant="heading" align="center">{title}</Text>
      {body ? <Text tone="secondary" align="center" style={styles.emptyBody}>{body}</Text> : null}
      {action}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const { colors } = useApp();
  return (
    <View style={styles.empty} accessibilityLiveRegion="polite">
      <ActivityIndicator color={colors.accent} size="large" />
      {label ? <Text tone="secondary" align="center">{label}</Text> : null}
    </View>
  );
}

/** A bottom sheet on phones, a centred dialog on wide windows. */
export function Sheet({ visible, onClose, title, children, footer, tall }: {
  visible: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; tall?: boolean;
}) {
  const { colors, rtl, t } = useApp();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const wide = useRail();
  useShortcuts({ Escape: onClose }, { enabled: visible, modal: true });

  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      {/* A modal is a tree of its own, so the reading direction is set again. */}
      <KeyboardAvoidingView
        behavior={keyboardBehavior}
        style={[styles.sheetRoot, wide && styles.sheetRootWide, { direction: rtl ? 'rtl' : 'ltr' }]}
      >
        <Pressable accessibilityLabel={t('close')} accessibilityRole="button" style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} onPress={onClose} />
        <View
          accessibilityViewIsModal
          style={[
            styles.sheet, wide && styles.sheetWide,
            { backgroundColor: colors.bg, maxHeight: height * 0.88 },
            tall && { height: height * (wide ? 0.75 : 0.88) },
          ]}
        >
          <View style={styles.sheetHead}>
            <Text variant="heading" accessibilityRole="header" style={styles.grow} numberOfLines={2}>{title}</Text>
            <IconButton icon={Close} label={t('close')} onPress={onClose} />
          </View>
          {children}
          {footer ? <View style={styles.sheetFooter}>{footer}</View> : null}
          <View style={{ height: wide ? space.sm : Math.max(insets.bottom, space.md) }} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function SheetScroll({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={styles.shrink} contentContainerStyle={[styles.sheetBody, style]}>{children}</ScrollView>
  );
}

export function Confirm({ visible, title, body, action, onConfirm, onClose, danger, busy }: {
  visible: boolean; title: string; body: string; action: string; onConfirm: () => void; onClose: () => void; danger?: boolean; busy?: boolean;
}) {
  const { t } = useApp();
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <View style={styles.sheetBody}>
        <Text tone="secondary">{body}</Text>
        <View style={styles.buttons}>
          <Button kind="secondary" label={t('cancel')} onPress={onClose} style={styles.grow} />
          <Button kind={danger ? 'danger' : 'primary'} label={action} onPress={onConfirm} busy={busy} style={styles.grow} />
        </View>
      </View>
    </Sheet>
  );
}

export const styles = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  header: { width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', minHeight: 60, paddingHorizontal: space.xs, gap: space.xs },
  headerRoot: { paddingStart: space.lg },
  page: { width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.xl },
  footer: { width: '100%', maxWidth: CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: space.lg, paddingTop: space.md },
  section: { gap: space.sm },
  sectionHead: { flexDirection: 'row', alignItems: 'center', minHeight: 32, gap: space.md },
  surface: { borderRadius: radius.lg, overflow: 'hidden' },
  textAction: { minHeight: 32, justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingVertical: 10, paddingHorizontal: space.lg },
  rowIcon: { width: 28, alignItems: 'center' },
  empty: { alignItems: 'center', justifyContent: 'center', gap: space.md, paddingVertical: 56, paddingHorizontal: space.xl, flexGrow: 1 },
  emptyIcon: { width: 64, height: 64, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  emptyBody: { maxWidth: 380 },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  sheetRootWide: { justifyContent: 'center', alignItems: 'center' },
  sheet: { width: '100%', borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  sheetWide: { width: 520, borderRadius: 24 },
  sheetHead: { flexDirection: 'row', alignItems: 'center', paddingStart: space.xl, paddingEnd: space.sm, paddingTop: space.md, minHeight: HIT + space.md, gap: space.sm },
  sheetBody: { paddingHorizontal: space.xl, paddingTop: space.sm, paddingBottom: space.md, gap: space.lg },
  sheetFooter: { paddingHorizontal: space.xl, paddingTop: space.md },
  buttons: { flexDirection: 'row', gap: space.md },
});
