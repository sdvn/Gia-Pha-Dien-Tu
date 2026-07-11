/**
 * FamilyGroupCard — Renders a patriarch + all spouses as a single unified card.
 *
 * Layout:
 *  ┌──────────────────────────────┐
 *  │  [avatar] Patriarch Name     │  ← top row (male card style)
 *  │  birth — death   Đời N      │
 *  ├──────┬──────────┬────────────┤
 *  │ Wife1│  Wife 2  │  Wife 3   │  ← lower row (blue spouse cards)
 *  │      │          │           │
 *  └──────┴──────────┴────────────┘
 *
 * Width scales with number of spouses.
 */

'use client';

import { memo } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { CARD_W, CARD_H } from '@/lib/tree-layout';
import type { PositionedNode, ZoomLevel, TreeNode } from '../tree-types';
import { extractInitials } from '../tree-utils';

// ── Types ──

export interface FamilyGroupData {
    patrilineal: PositionedNode;
    spouses: PositionedNode[];
    /** Overall group width in px (computed by layout engine) */
    groupWidth: number;
    /** Overall group height in px */
    groupHeight: number;
    /** Handles of wives in render order */
    spouseHandles: string[];
}

interface FamilyGroupCardProps {
    group: FamilyGroupData;
    highlightHandles: Set<string>;
    focusPerson: string | null;
    hoveredHandle: string | null;
    selectedCard: string | null;
    zoomLevel: ZoomLevel;
    clanHandles: Set<string>;
    showCollapseToggle: boolean;
    isCollapsed: boolean;
    onHover: (handle: string | null) => void;
    onClick: (handle: string, x: number, y: number) => void;
    onSetFocus: (handle: string) => void;
    onToggleCollapse: (handle: string) => void;
}

// ── Sizing constants ──
const SPOUSE_CARD_W = 160;
const SPOUSE_CARD_H = 70;
const SPOUSE_GAP = 6;
const PADDING = 6;
const PATRIARCH_H = CARD_H;

export function calcGroupWidth(numSpouses: number): number {
    if (numSpouses <= 0) return CARD_W;
    const spousesWidth = numSpouses * SPOUSE_CARD_W + (numSpouses - 1) * SPOUSE_GAP + PADDING * 2;
    return Math.max(CARD_W, spousesWidth);
}

export function calcGroupHeight(numSpouses: number): number {
    if (numSpouses <= 0) return CARD_H;
    return PATRIARCH_H + SPOUSE_CARD_H + PADDING;
}

// ═══ Main Component ═══

function FamilyGroupCard({
    group, highlightHandles, focusPerson, hoveredHandle, selectedCard,
    zoomLevel, clanHandles, showCollapseToggle, isCollapsed,
    onHover, onClick, onSetFocus, onToggleCollapse,
}: FamilyGroupCardProps) {
    const { patrilineal, spouses, groupWidth, groupHeight } = group;
    const patriNode = patrilineal.node;
    const { x, y, generation } = patrilineal;
    const isFemalePatri = patriNode.gender === 2;

    const isPatriHighlighted = highlightHandles.has(patriNode.handle);
    const isPatriFocused = focusPerson === patriNode.handle;
    const isPatriHovered = hoveredHandle === patriNode.handle;
    const isPatriSelected = selectedCard === patriNode.handle;

    // ── MINI zoom → show only patriarch dot ──
    if (zoomLevel === 'mini') {
        return (
            <div
                className="absolute group"
                style={{ left: x + groupWidth / 2 - 6, top: y + groupHeight / 2 - 6, width: 12, height: 12 }}
                onMouseEnter={() => onHover(patriNode.handle)}
                onMouseLeave={() => onHover(null)}
                onClick={(e) => { e.stopPropagation(); onClick(patriNode.handle, x + groupWidth, y + groupHeight / 2); }}
            >
                <div className={`w-3 h-3 rounded-full shadow-sm ${isFemalePatri ? 'bg-yellow-400' : 'bg-amber-500'}`} />
                <div className="hidden group-hover:block absolute -top-8 left-1/2 -translate-x-1/2 z-50
                    bg-slate-900 text-white text-[10px] px-2 py-1 rounded shadow-lg whitespace-nowrap pointer-events-none">
                    {patriNode.displayName} · Đời {generation + 1} · {spouses.length} {isFemalePatri ? 'chồng' : 'vợ'}
                </div>
            </div>
        );
    }

    // ── Glow class ──
    const glowClass = isPatriSelected
        ? 'ring-2 ring-blue-500 ring-offset-2 shadow-blue-200 shadow-lg'
        : isPatriHighlighted ? 'ring-2 ring-amber-400 ring-offset-2'
            : isPatriFocused ? 'ring-2 ring-indigo-400 ring-offset-2'
                : isPatriHovered ? 'ring-1 ring-indigo-200' : '';

    // ── COMPACT zoom ──
    if (zoomLevel === 'compact') {
        const initials = extractInitials(patriNode.displayName);
        return (
            <div
                className={`absolute rounded-lg border bg-gradient-to-br ${isFemalePatri
                    ? 'from-amber-50 to-amber-100 border-amber-300'
                    : 'from-amber-50 to-amber-100 border-amber-300'
                    } shadow-sm transition-all duration-200 cursor-pointer hover:shadow-md ${glowClass}`}
                style={{ left: x, top: y, width: groupWidth, height: groupHeight }}
                onMouseEnter={() => onHover(patriNode.handle)}
                onMouseLeave={() => onHover(null)}
                onClick={(e) => { e.stopPropagation(); onClick(patriNode.handle, x + groupWidth, y + CARD_H / 2); }}
            >
                <div className="px-2 py-1.5 flex items-center gap-2">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-[9px]
                        shadow-sm ring-1 ring-black/5 flex-shrink-0 ${isFemalePatri ? 'bg-rose-400 text-white' : 'bg-indigo-400 text-white'}`}>
                        {initials}
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="font-semibold text-[10px] leading-tight text-slate-800 truncate">{patriNode.displayName}</p>
                        <div className="flex gap-1 mt-0.5">
                            <span className="text-[8px] font-semibold px-0.5 py-px rounded bg-amber-100 text-amber-700">Đời {generation + 1}</span>
                            <span className="text-[8px] text-slate-500">{spouses.length} {isFemalePatri ? 'chồng' : 'vợ'}</span>
                        </div>
                    </div>
                </div>
                {showCollapseToggle && (
                    <CollapseButton isCollapsed={isCollapsed} size="small"
                        onToggle={(e) => { e.stopPropagation(); onToggleCollapse(patriNode.handle); }} />
                )}
            </div>
        );
    }

    // ── FULL zoom → patriarch + spouse columns ──
    return (
        <div
            className={`absolute rounded-xl border-[1.5px] ${isFemalePatri
                ? 'border-amber-300/60'
                : 'border-amber-400/60'
                } bg-white/80 backdrop-blur-sm shadow-md transition-all duration-200 ${glowClass}`}
            style={{ left: x, top: y, width: groupWidth, height: groupHeight }}
            onMouseLeave={() => onHover(null)}
        >
            {/* ── Patriarch (top row) ── */}
            <div
                className={`rounded-t-xl bg-gradient-to-br border-b cursor-pointer transition-colors ${isFemalePatri
                        ? 'from-amber-50 to-amber-100 border-amber-300/30 hover:from-amber-100 hover:to-amber-200'
                        : 'from-amber-400 to-amber-500 border-amber-500/30 hover:from-amber-500 hover:to-amber-600'
                    }`}
                style={{ height: PATRIARCH_H }}
                onMouseEnter={() => onHover(patriNode.handle)}
                onClick={(e) => { e.stopPropagation(); onClick(patriNode.handle, x + groupWidth, y + CARD_H / 2); }}
                onContextMenu={(e) => { e.preventDefault(); onSetFocus(patriNode.handle); }}
            >
                <PatriarchRow node={patriNode} generation={generation} isFemale={isFemalePatri} />
            </div>

            {/* ── Spouses (bottom row, columns) ── */}
            {spouses.length > 0 && (
                <div className="flex gap-[6px] p-[6px]" style={{ height: SPOUSE_CARD_H + PADDING }}>
                    {spouses.map(sp => (
                        <SpouseCell
                            key={sp.node.handle}
                            node={sp.node}
                            generation={sp.generation}
                            isHighlighted={highlightHandles.has(sp.node.handle)}
                            isHovered={hoveredHandle === sp.node.handle}
                            isSelected={selectedCard === sp.node.handle}
                            isClanMember={clanHandles.has(sp.node.handle)}
                            onHover={onHover}
                            onClick={onClick}
                            parentX={x}
                            parentY={y}
                        />
                    ))}
                </div>
            )}

            {/* ── Collapse toggle ── */}
            {showCollapseToggle && (
                <CollapseButton isCollapsed={isCollapsed} size="normal"
                    onToggle={(e) => { e.stopPropagation(); onToggleCollapse(patriNode.handle); }} />
            )}
        </div>
    );
}

// ═══ Sub-components ═══

function PatriarchRow({ node, generation, isFemale }: { node: TreeNode; generation: number; isFemale?: boolean }) {
    const initials = extractInitials(node.displayName);
    const isDead = !node.isLiving;

    // Female patrilineal uses rose avatar + dark text; Male uses indigo avatar + white text
    const avatarClass = isFemale
        ? (isDead ? 'bg-rose-300 text-rose-800 opacity-60' : 'bg-rose-400 text-white')
        : (isDead ? 'bg-indigo-300 text-indigo-800 opacity-60' : 'bg-indigo-400 text-white');

    const nameColor = isFemale ? 'text-slate-800' : 'text-white drop-shadow-sm';
    const lifespanColor = isFemale ? 'text-slate-500' : 'text-amber-100';
    const badgeBg = isFemale ? 'bg-amber-100 text-amber-700' : 'bg-white/20 text-white';
    const deadBadge = isFemale
        ? 'bg-slate-200 text-slate-600'
        : 'bg-black/10 text-white/80';
    const aliveBadge = isFemale
        ? 'bg-emerald-100 text-emerald-700'
        : 'bg-emerald-500/30 text-white';

    return (
        <div className="px-3 py-2 h-full flex items-center gap-2.5">
            <div className={`w-11 h-11 rounded-full flex items-center justify-center font-bold text-sm
                shadow-sm ring-1 ${isFemale ? 'ring-black/5' : 'ring-white/30'} ${avatarClass} flex-shrink-0`}>
                {initials}
            </div>
            <div className="flex-1 min-w-0">
                <p className={`font-semibold text-[12px] leading-tight truncate ${nameColor}`}>
                    {node.displayName}
                </p>
                <p className={`text-[10px] mt-0.5 ${lifespanColor}`}>
                    {formatLifespan(node.birthYear, node.deathYear, node.isLiving)}
                </p>
                <div className="mt-0.5 flex items-center gap-1">
                    <span className={`inline-flex h-[16px] items-center rounded px-1 text-[8px] font-semibold ${badgeBg}`}>
                        Đời {generation + 1}
                    </span>
                    {isDead ? (
                        <span className={`inline-flex h-[16px] items-center rounded px-1 text-[8px] ${deadBadge}`}>✝ Đã mất</span>
                    ) : (
                        <span className={`inline-flex h-[16px] items-center rounded px-1 text-[8px] font-medium ${aliveBadge}`}>● Còn sống</span>
                    )}
                </div>
            </div>
        </div>
    );
}

function SpouseCell({
    node, generation, isHighlighted, isHovered, isSelected, isClanMember,
    onHover, onClick, parentX, parentY,
}: {
    node: TreeNode;
    generation: number;
    isHighlighted: boolean;
    isHovered: boolean;
    isSelected: boolean;
    isClanMember: boolean;
    onHover: (handle: string | null) => void;
    onClick: (handle: string, x: number, y: number) => void;
    parentX: number;
    parentY: number;
}) {
    const initials = extractInitials(node.displayName);
    const isDead = !node.isLiving;
    const isFemale = node.gender === 2;

    const borderClass = isSelected ? 'ring-2 ring-blue-400'
        : isHighlighted ? 'ring-2 ring-amber-400'
            : isHovered ? 'ring-1 ring-indigo-200' : '';

    const bg = isClanMember
        ? 'from-amber-50 to-amber-100 border-amber-300'
        : 'from-blue-50 to-blue-100 border-blue-300';

    return (
        <div
            className={`flex-1 rounded-lg border bg-gradient-to-br ${bg} ${borderClass}
                cursor-pointer hover:shadow-md transition-all duration-150 min-w-0`}
            style={{ width: SPOUSE_CARD_W, height: SPOUSE_CARD_H }}
            onMouseEnter={() => onHover(node.handle)}
            onMouseLeave={() => onHover(null)}
            onClick={(e) => { e.stopPropagation(); onClick(node.handle, parentX + SPOUSE_CARD_W, parentY + CARD_H); }}
        >
            <div className="px-2 py-1.5 h-full flex items-center gap-2">
                <div className={`w-9 h-9 rounded-full flex items-center justify-center font-bold text-xs
                    shadow-sm ring-1 ring-black/5 flex-shrink-0
                    ${isFemale
                        ? (isDead ? 'bg-rose-300 text-rose-800' : 'bg-rose-400 text-white')
                        : (isDead ? 'bg-stone-300 text-stone-600' : 'bg-stone-400 text-white')
                    } ${isDead ? 'opacity-60' : ''}`}>
                    {initials}
                </div>
                <div className="flex-1 min-w-0">
                    <p className="font-semibold text-[10px] leading-tight text-slate-800 truncate">{node.displayName}</p>
                    <p className="text-[9px] text-slate-500 mt-0.5">
                        {formatLifespan(node.birthYear, node.deathYear, node.isLiving)}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1">
                        <span className="inline-flex h-[14px] items-center rounded bg-amber-100 px-0.5 text-[7px] font-semibold text-amber-700">
                            Đời {generation + 1}
                        </span>
                        {isDead ? (
                            <span className="inline-flex h-[14px] items-center rounded bg-slate-200 px-0.5 text-[7px] text-slate-600">✝</span>
                        ) : (
                            <span className="inline-flex h-[14px] items-center rounded bg-emerald-100 px-0.5 text-[7px] text-emerald-700">●</span>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

function CollapseButton({ isCollapsed, size, onToggle }: {
    isCollapsed: boolean;
    size: 'small' | 'normal';
    onToggle: (e: React.MouseEvent) => void;
}) {
    const sizeClass = size === 'small' ? 'w-5 h-5 -bottom-2.5' : 'w-6 h-6 -bottom-3';
    const iconClass = size === 'small' ? 'w-3 h-3 text-slate-500' : 'w-3.5 h-3.5';
    const hoverClass = size === 'normal' ? 'hover:bg-amber-50 hover:border-amber-400' : 'hover:bg-slate-100';
    const iconColor = size === 'normal' && isCollapsed ? 'text-amber-600' : 'text-slate-500';

    return (
        <button
            className={`absolute ${sizeClass} left-1/2 -translate-x-1/2 z-10 rounded-full
                bg-white border border-slate-300 shadow-sm flex items-center justify-center
                ${hoverClass} transition-colors`}
            onClick={onToggle}
            title={isCollapsed ? 'Mở rộng nhánh' : 'Thu gọn nhánh'}
        >
            {isCollapsed
                ? <ChevronRight className={`${iconClass} ${iconColor}`} />
                : <ChevronDown className={`${iconClass} ${iconColor}`} />}
        </button>
    );
}

// ── Helpers ──

function formatLifespan(birthYear?: number, deathYear?: number, isLiving?: boolean): string {
    if (!birthYear) return '—';
    if (deathYear) return `${birthYear} — ${deathYear}`;
    if (isLiving) return `${birthYear} — nay`;
    return `${birthYear}`;
}

// ═══ Export ═══

export const MemoFamilyGroupCard = memo(FamilyGroupCard, (prev, next) =>
    prev.group === next.group &&
    prev.highlightHandles === next.highlightHandles &&
    prev.focusPerson === next.focusPerson &&
    prev.hoveredHandle === next.hoveredHandle &&
    prev.selectedCard === next.selectedCard &&
    prev.zoomLevel === next.zoomLevel &&
    prev.clanHandles === next.clanHandles &&
    prev.showCollapseToggle === next.showCollapseToggle &&
    prev.isCollapsed === next.isCollapsed
);
