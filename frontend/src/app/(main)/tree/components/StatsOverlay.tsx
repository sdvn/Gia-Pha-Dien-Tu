/**
 * StatsOverlay — Displays tree statistics in zoomed-out (mini) view.
 * Shows member counts, generation distribution chart, and status breakdown.
 */

'use client';

import { BarChart3, X } from 'lucide-react';
import type { TreeStats } from '../tree-types';

interface StatsOverlayProps {
    stats: TreeStats;
    onClose: () => void;
}

export function StatsOverlay({ stats, onClose }: StatsOverlayProps) {
    const maxCount = Math.max(...stats.perGeneration.map(g => g.count));

    return (
        <div className="absolute top-3 right-3 w-64 bg-white/95 backdrop-blur-lg border border-slate-200
            rounded-xl shadow-xl animate-in slide-in-from-right-5 fade-in duration-300 z-40 pointer-events-auto">
            {/* Header */}
            <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
                <div className="flex items-center gap-1.5">
                    <BarChart3 className="w-4 h-4 text-indigo-500" />
                    <span className="font-semibold text-sm text-slate-800">Tổng quan</span>
                </div>
                <button onClick={onClose} className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-slate-600">
                    <X className="w-3.5 h-3.5" />
                </button>
            </div>

            <div className="p-3 space-y-3">
                {/* Summary numbers */}
                <div className="grid grid-cols-3 gap-2 text-center">
                    <StatNumber value={stats.total} label="Thành viên" />
                    <StatNumber value={stats.totalGenerations} label="Thế hệ" />
                    <StatNumber value={stats.totalFamilies} label="Gia đình" />
                </div>

                {/* Generation distribution */}
                <div>
                    <p className="text-[10px] font-semibold text-slate-600 mb-1.5">Phân bố theo đời</p>
                    <div className="space-y-1">
                        {stats.perGeneration.map(({ gen, count }) => (
                            <GenerationBar key={gen} gen={gen} count={count} maxCount={maxCount} />
                        ))}
                    </div>
                </div>

                {/* Status breakdown */}
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] pt-1 border-t border-slate-100">
                    <StatusItem color="bg-emerald-400" label="Còn sống" value={stats.livingCount} />
                    <StatusItem color="bg-slate-300" label="Đã mất" value={stats.deceasedCount} />
                    <StatusItem color="bg-indigo-400" label="Chính tộc" value={stats.patrilinealCount} />
                    <StatusItem color="bg-stone-300" label="Ngoại tộc" value={stats.nonPatrilinealCount} />
                </div>
            </div>
        </div>
    );
}

// ═══ Sub-components ═══

function StatNumber({ value, label }: { value: number; label: string }) {
    return (
        <div>
            <p className="text-lg font-bold text-slate-800">{value}</p>
            <p className="text-[9px] text-slate-500">{label}</p>
        </div>
    );
}

function GenerationBar({ gen, count, maxCount }: { gen: number; count: number; maxCount: number }) {
    return (
        <div className="flex items-center gap-1.5 text-[10px]">
            <span className="w-6 text-right text-slate-500 font-mono">Đ{gen}</span>
            <div className="flex-1 h-3 bg-slate-100 rounded-sm overflow-hidden">
                <div
                    className="h-full bg-gradient-to-r from-indigo-400 to-violet-500 rounded-sm transition-all"
                    style={{ width: `${(count / maxCount) * 100}%` }}
                />
            </div>
            <span className="w-6 text-slate-600 font-medium">{count}</span>
        </div>
    );
}

function StatusItem({ color, label, value }: { color: string; label: string; value: number }) {
    return (
        <div className="flex items-center gap-1">
            <span className={`w-2 h-2 rounded-full ${color}`} />
            <span className="text-slate-600">{label}</span>
            <span className="ml-auto font-medium text-slate-800">{value}</span>
        </div>
    );
}
