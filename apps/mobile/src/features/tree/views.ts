/**
 * The ways to draw the tree. Both take the same props and offer the same
 * handle, so the screen around them (search, modes, panel, zoom buttons) does
 * not care which one is showing.
 */
import { lazy, type ComponentType, type Ref } from 'react';
import type { FamilyModel } from '@/data/family';
import type { TreeLayout, TreeNode } from './layout';
import { TreeCanvas } from './TreeCanvas';

/** `key` tells apart two cards of the same person; a view without cards leaves it out. */
export interface TreeSelection {
  personId: string;
  key?: string;
}

export interface TreeViewHandle {
  fit(animated?: boolean): void;
  /** A person id or a card key; without one, the person the tree is about. */
  centre(target?: string, scale?: number): void;
  zoomBy(factor: number): void;
}

export interface TreeViewProps {
  ref?: Ref<TreeViewHandle>;
  model: FamilyModel;
  /** The person the tree is about. */
  focusId: string;
  /** Who is shown, in which generation, linked how; with flat positions a 3D view may ignore. */
  layout: TreeLayout;
  selected: TreeSelection | null;
  /** Space covered by the controls above and the panel below. */
  insets: { top: number; bottom: number };
  /** Changes when the tree is about someone or something else and should be framed anew. */
  frame: string;
  onSelect(selection: TreeSelection | null): void;
  onRefocus(personId: string): void;
  /** Opens or closes the relatives behind a card. */
  onToggle(node: TreeNode, side: 'up' | 'down'): void;
  /** Someone wants the flat tree because this view cannot be drawn here. */
  onUnavailable(): void;
}

export type TreeViewKind = '2d' | '3d';

export const TREE_VIEWS: Record<TreeViewKind, ComponentType<TreeViewProps>> = {
  '2d': TreeCanvas,
  // Loaded when first opened: three.js is large, and many never need it.
  '3d': lazy(() => import('./TreeStage')),
};
