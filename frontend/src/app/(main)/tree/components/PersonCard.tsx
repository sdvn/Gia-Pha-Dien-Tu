/**
 * PersonCard — Renders a single person node on the genealogy tree.
 * Three rendering modes based on zoom level: mini (dot), compact, full.
 */

'use client';

import { memo } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { CARD_W, CARD_H } from '@/lib/tree-layout';
import type { PositionedNode, ZoomLevel } from '../tree-types';
import { extractInitials } from '../tree-utils';

interface PersonCardProps {
    item: PositionedNode;
    isHighlighted: boolean;
    isFocused: boolean;
    isHovered: boolean;
    isSelected: boolean;
    zoomLevel: ZoomLevel;
    isWifeOfPatri: boolean;
    isClanMember: boolean;
    showCollapseToggle: boolean;
    isCollapsed: boolean;
    onHover: (handle: string | null) => void;
    onClick: (handle: string, x: number, y: number) => void;
    onSetFocus: (handle: string) => void;
    onToggleCollapse: (handle: string) => void;
}

function PersonCard({
    item, isHighlighted, isFocused, isHovered, isSelected,
    zoomLevel, isWifeOfPatri, isClanMember,
    showCollapseToggle, isCollapsed,
    onHover, onClick, onSetFocus, onToggleCollapse,
}: PersonCardProps) {
    const { node, x, y } = item;
    const isMale = node.gender === 1;
    const isFemale = node.gender === 2;
    const isDead = !node.isLiving;

    const dotColor = getDotColor(isWifeOfPatri, isClanMember, isMale, isFemale);
    const initials = extractInitials(node.displayName);
    const avatarBg = getAvatarBackground(isClanMember, isMale, isFemale, isDead);
    const bgClass = getCardBackground(isWifeOfPatri, isClanMember, isMale, isFemale);
    const glowClass = getGlowClass(isSelected, isHighlighted, isFocused, isHovered);

    // ── MINI zoom → colored dot with tooltip ──
    if (zoomLevel === 'mini') {
        return (
            <div
                className="absolute group"
                style={{ left: x + CARD_W / 2 - 6, top: y + CARD_H / 2 - 6, width: 12, height: 12 }}
                onMouseEnter={() => onHover(node.handle)}
                onMouseLeave={() => onHover(null)}
                onClick={(e) => { e.stopPropagation(); onClick(node.handle, x + CARD_W, y + CARD_H / 2); }}
            >
                <div className="w-3 h-3 rounded-full shadow-sm" style={{ backgroundColor: dotColor }} />
                <div className="hidden group-hover:block absolute -top-8 left-1/2 -translate-x-1/2 z-50
                    bg-slate-900 text-white text-[10px] px-2 py-1 rounded shadow-lg whitespace-nowrap pointer-events-none">
                    {node.displayName} · Đời {item.generation + 1}
                </div>
            </div>
        );
    }

    // ── COMPACT zoom → smaller card with name + generation ──
    if (zoomLevel === 'compact') {
        return (
            <div
                className={`absolute rounded-lg border bg-gradient-to-br shadow-sm transition-all duration-200
                    cursor-pointer hover:shadow-md ${bgClass} ${glowClass}
                    ${isDead ? 'opacity-70' : ''}`}
                style={{ left: x, top: y, width: CARD_W, height: CARD_H }}
                onMouseEnter={() => onHover(node.handle)}
                onMouseLeave={() => onHover(null)}
                onClick={(e) => { e.stopPropagation(); onClick(node.handle, x + CARD_W, y + CARD_H / 2); }}
            >
                <div className="px-2 py-1.5 h-full flex items-center gap-2">
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center
                        font-bold text-[9px] shadow-sm ring-1 ring-black/5 ${avatarBg} flex-shrink-0`}>
                        {initials}
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className="font-semibold text-[10px] leading-tight text-slate-800 truncate">{node.displayName}</p>
                        <span className="text-[8px] font-semibold px-0.5 py-px rounded bg-amber-100 text-amber-700">Đời {item.generation + 1}</span>
                    </div>
                </div>
                {showCollapseToggle && (
                    <CollapseButton
                        isCollapsed={isCollapsed}
                        size="small"
                        onToggle={(e) => { e.stopPropagation(); onToggleCollapse(node.handle); }}
                    />
                )}
            </div>
        );
    }

    // ── FULL zoom → detailed card with all info ──
    return (
        <div
            className={`absolute rounded-xl border-[1.5px] bg-gradient-to-br shadow-sm transition-all duration-200
                cursor-pointer hover:shadow-md hover:-translate-y-0.5 ${bgClass} ${glowClass}
                ${isDead ? 'opacity-70' : ''}`}
            style={{ left: x, top: y, width: CARD_W, height: CARD_H }}
            onMouseEnter={() => onHover(node.handle)}
            onMouseLeave={() => onHover(null)}
            onClick={(e) => { e.stopPropagation(); onClick(node.handle, x + CARD_W, y + CARD_H / 2); }}
            onContextMenu={(e) => { e.preventDefault(); onSetFocus(node.handle); }}
        >
            <div className="px-2.5 py-2 h-full flex items-center gap-2.5">
                <div className="relative flex-shrink-0">
                    <div className={`w-11 h-11 rounded-full flex items-center justify-center
                        font-bold text-sm shadow-sm ring-1 ring-black/5 ${avatarBg} ${isDead ? 'opacity-60' : ''}`}>
                        {initials}
                    </div>
                </div>
                <div className="flex-1 min-w-0">
                    <p className="font-semibold text-[11px] leading-tight text-slate-800 truncate">
                        {node.displayName}
                    </p>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                        {formatLifespan(node.birthYear, node.deathYear, node.isLiving)}
                    </p>
                    <div className="mt-0.5 flex min-w-0 items-center gap-1 overflow-hidden">
                        <span className="inline-flex h-[18px] shrink-0 items-center justify-center rounded border border-amber-200/60 bg-amber-100 px-1 text-[8px] font-semibold leading-none text-amber-700">
                            Đời {item.generation + 1}
                        </span>
                        {isDead ? (
                            <span className="inline-flex h-[18px] shrink-0 items-center justify-center rounded border border-slate-300/80 bg-slate-200 px-1 text-[8px] leading-none text-slate-700">✝ Đã mất</span>
                        ) : (
                            <span className="inline-flex h-[18px] shrink-0 items-center justify-center rounded border border-emerald-200/70 bg-emerald-100 px-1 text-[8px] font-medium leading-none text-emerald-700">● Còn sống</span>
                        )}
                    </div>
                </div>
            </div>

            {showCollapseToggle && (
                <CollapseButton
                    isCollapsed={isCollapsed}
                    size="normal"
                    onToggle={(e) => { e.stopPropagation(); onToggleCollapse(node.handle); }}
                />
            )}
        </div>
    );
}

// ═══ Sub-components ═══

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

// ═══ Style Helpers ═══

function getDotColor(isWifeOfPatri: boolean, isClanMember: boolean, isMale: boolean, isFemale: boolean): string {
    if (isWifeOfPatri) return '#93c5fd';
    if (!isClanMember) return '#94a3b8';
    if (isMale) return '#f59e0b';
    if (isFemale) return '#fcd34d';
    return '#94a3b8';
}

function getAvatarBackground(isClanMember: boolean, isMale: boolean, isFemale: boolean, isDead: boolean): string {
    if (!isClanMember) return 'bg-stone-300 text-stone-600';
    if (isMale) return isDead ? 'bg-indigo-300 text-indigo-800' : 'bg-indigo-400 text-white';
    if (isFemale) return isDead ? 'bg-rose-300 text-rose-800' : 'bg-rose-400 text-white';
    return 'bg-slate-300 text-slate-600';
}

function getCardBackground(isWifeOfPatri: boolean, isClanMember: boolean, isMale: boolean, isFemale: boolean): string {
    if (isWifeOfPatri) return 'from-blue-50 to-blue-100 border-blue-300';
    if (!isClanMember) return 'from-transparent to-transparent border-slate-300/80 border-dashed';
    if (isMale) return 'from-amber-400 to-amber-500 border-amber-700';
    if (isFemale) return 'from-amber-50 to-amber-100 border-amber-300';
    return 'from-amber-100 to-amber-200 border-amber-400';
}

function getGlowClass(isSelected: boolean, isHighlighted: boolean, isFocused: boolean, isHovered: boolean): string {
    if (isSelected) return 'ring-2 ring-blue-500 ring-offset-2 shadow-blue-200 shadow-lg';
    if (isHighlighted) return 'ring-2 ring-amber-400 ring-offset-2';
    if (isFocused) return 'ring-2 ring-indigo-400 ring-offset-2';
    if (isHovered) return 'ring-1 ring-indigo-200';
    return '';
}

function formatLifespan(birthYear?: number, deathYear?: number, isLiving?: boolean): string {
    if (!birthYear) return '—';
    if (deathYear) return `${birthYear} — ${deathYear}`;
    if (isLiving) return `${birthYear} — nay`;
    return `${birthYear}`;
}

// ═══ Memoized Export ═══

export const MemoPersonCard = memo(PersonCard, (prev, next) =>
    prev.item === next.item &&
    prev.isHighlighted === next.isHighlighted &&
    prev.isFocused === next.isFocused &&
    prev.isHovered === next.isHovered &&
    prev.isSelected === next.isSelected &&
    prev.zoomLevel === next.zoomLevel &&
    prev.isWifeOfPatri === next.isWifeOfPatri &&
    prev.isClanMember === next.isClanMember &&
    prev.showCollapseToggle === next.showCollapseToggle &&
    prev.isCollapsed === next.isCollapsed
);
