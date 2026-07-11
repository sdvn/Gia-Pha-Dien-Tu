/**
 * BranchSummaryCard — Shows a summary when a branch is collapsed.
 * Displays descendant count, generation range, and living/deceased breakdown.
 */

'use client';

import { Package } from 'lucide-react';
import { CARD_W, CARD_H } from '@/lib/tree-layout';
import type { BranchSummary, PositionedNode, ZoomLevel } from '../tree-types';

interface BranchSummaryCardProps {
    summary: BranchSummary;
    parentNode: PositionedNode;
    zoomLevel: ZoomLevel;
    onExpand: () => void;
}

const CARD_OFFSET_Y = 40;

export function BranchSummaryCard({ summary, parentNode, zoomLevel, onExpand }: BranchSummaryCardProps) {
    const x = parentNode.x;
    const y = parentNode.y + CARD_H + CARD_OFFSET_Y;

    if (zoomLevel === 'mini') {
        return (
            <div
                className="absolute group cursor-pointer"
                style={{ left: x + CARD_W / 2 - 8, top: y + CARD_H / 2 - 8, width: 16, height: 16 }}
                onClick={(e) => { e.stopPropagation(); onExpand(); }}
            >
                <div className="w-4 h-4 rounded bg-amber-400 shadow-sm flex items-center justify-center">
                    <span className="text-[7px] text-white font-bold">{summary.totalDescendants}</span>
                </div>
                <div className="hidden group-hover:block absolute -top-10 left-1/2 -translate-x-1/2 z-50
                    bg-slate-900 text-white text-[10px] px-2 py-1 rounded shadow-lg whitespace-nowrap pointer-events-none">
                    📦 {summary.totalDescendants} người · Đời {summary.generationRange[0]}→{summary.generationRange[1]}
                </div>
            </div>
        );
    }

    return (
        <div
            className="absolute rounded-xl border-2 border-amber-400 bg-gradient-to-br from-amber-50 to-orange-50
                shadow-md cursor-pointer hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200"
            style={{ left: x, top: y, width: CARD_W, height: CARD_H }}
            onClick={(e) => { e.stopPropagation(); onExpand(); }}
        >
            <div className="px-2.5 py-2 h-full flex items-center gap-2.5">
                <div className="w-11 h-11 rounded-full bg-gradient-to-br from-amber-400 to-orange-500
                    flex items-center justify-center shadow-sm flex-shrink-0">
                    <Package className="w-5 h-5 text-white" />
                </div>
                <div className="flex-1 min-w-0">
                    <p className="font-semibold text-[11px] leading-tight text-amber-900">
                        📦 {summary.totalDescendants} người
                    </p>
                    <p className="text-[10px] text-amber-700 mt-0.5">
                        Đời {summary.generationRange[0]} → {summary.generationRange[1]}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[9px]">
                        <span className="text-emerald-600 font-medium">● {summary.livingCount}</span>
                        <span className="text-slate-400">✝ {summary.deceasedCount}</span>
                        <span className="text-amber-600 ml-auto text-[8px] font-medium">▶ Mở</span>
                    </div>
                </div>
            </div>
        </div>
    );
}
