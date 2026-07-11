/**
 * Shared types and constants for the tree view feature.
 * Single source of truth — all sub-components import from here.
 */

import type { TreeNode, TreeFamily, LayoutResult, PositionedNode, PositionedCouple, Connection, FamilyGroup } from '@/lib/tree-layout';

export type { TreeNode, TreeFamily, LayoutResult, PositionedNode, PositionedCouple, Connection, FamilyGroup };

// ═══ View & Zoom Types ═══

export type ViewMode = 'full' | 'ancestor' | 'descendant';
export type ZoomLevel = 'full' | 'compact' | 'mini';

// ═══ Transform State ═══

export interface TransformState {
    x: number;
    y: number;
    scale: number;
}

// ═══ Tree Data ═══

export interface TreeData {
    people: TreeNode[];
    families: TreeFamily[];
}

// ═══ Branch Summary ═══

export interface BranchSummary {
    parentHandle: string;
    totalDescendants: number;
    generationRange: [number, number];
    livingCount: number;
    deceasedCount: number;
    patrilinealCount: number;
}

// ═══ Tree Stats ═══

export interface TreeStats {
    total: number;
    totalFamilies: number;
    totalGenerations: number;
    perGeneration: { gen: number; count: number }[];
    livingCount: number;
    deceasedCount: number;
    patrilinealCount: number;
    nonPatrilinealCount: number;
}

// ═══ Constants ═══

export const AUTO_COLLAPSE_GEN = 8;
export const CULL_PADDING = 300;
export const MIN_SCALE = 0.15;
export const MAX_SCALE = 3;
export const FIT_ALL_DELAY_MS = 50;
export const LINK_COPIED_DURATION_MS = 2000;

// ═══ Zoom Level Detection ═══

export function getZoomLevel(scale: number): ZoomLevel {
    if (scale > 0.6) return 'full';
    if (scale > 0.3) return 'compact';
    return 'mini';
}
