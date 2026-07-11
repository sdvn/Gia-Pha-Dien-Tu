/**
 * GenerationHeaders — Floating labels on the left edge showing generation numbers.
 */

'use client';

import { V_SPACE } from '@/lib/tree-layout';
import type { TransformState } from '../tree-types';

interface GenerationHeadersProps {
    generationStats: Map<number, number>;
    transform: TransformState;
    cardH: number;
}

const VIEWPORT_OVERFLOW_LIMIT = 2000;
const HEADER_CLIP_TOP = -60;

export function GenerationHeaders({ generationStats, transform, cardH }: GenerationHeadersProps) {
    const entries = Array.from(generationStats.entries()).sort((a, b) => a[0] - b[0]);
    if (entries.length === 0) return null;

    return (
        <div className="absolute left-0 top-0 bottom-0 overflow-hidden pointer-events-none" style={{ width: 100 }}>
            {entries.map(([gen, count]) => {
                const rowY = (gen - 1) * (cardH + V_SPACE);
                const screenY = rowY * transform.scale + transform.y;

                if (screenY < HEADER_CLIP_TOP || screenY > VIEWPORT_OVERFLOW_LIMIT) return null;

                return (
                    <div
                        key={gen}
                        className="absolute left-0 flex items-center text-[10px] transition-transform duration-100"
                        style={{ top: screenY + (cardH * transform.scale) / 2 - 10, height: 20 }}
                    >
                        <div className="bg-slate-800/70 backdrop-blur text-white px-2 py-0.5 rounded-r-md
                            font-medium whitespace-nowrap shadow-sm">
                            Đ{gen} <span className="opacity-70">· {count}</span>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}
