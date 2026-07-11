/**
 * Custom hook for zoom, pan, and pinch-to-zoom interactions.
 * Encapsulates all viewport transform state and event handlers.
 */

'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import type { RefObject } from 'react';
import { CARD_W, CARD_H } from '@/lib/tree-layout';
import type { TransformState, LayoutResult } from '../tree-types';
import { MIN_SCALE, MAX_SCALE, FIT_ALL_DELAY_MS } from '../tree-types';

interface UseTreeTransformOptions {
    viewportRef: RefObject<HTMLDivElement | null>;
    layout: LayoutResult | null;
    loading: boolean;
}

export function useTreeTransform({ viewportRef, layout, loading }: UseTreeTransformOptions) {
    const [transform, setTransform] = useState<TransformState>({ x: 0, y: 0, scale: 1 });
    const [isDragging, setIsDragging] = useState(false);
    const dragRef = useRef({ startX: 0, startY: 0, startTx: 0, startTy: 0 });
    const pinchRef = useRef({ initialDist: 0, initialScale: 1 });

    // ── Fit all nodes into viewport ──
    const fitAll = useCallback(() => {
        if (!layout || !viewportRef.current) return;
        const viewportWidth = viewportRef.current.clientWidth;
        const viewportHeight = viewportRef.current.clientHeight;
        const padding = 40;
        const treeWidth = layout.width + padding * 2;
        const treeHeight = layout.height + padding * 2;
        const scale = Math.max(Math.min(viewportWidth / treeWidth, viewportHeight / treeHeight, 1.2), MIN_SCALE);
        setTransform({
            x: (viewportWidth - layout.width * scale) / 2,
            y: (viewportHeight - layout.height * scale) / 2,
            scale,
        });
    }, [layout, viewportRef]);

    // ── Auto-fit on first load ──
    useEffect(() => {
        if (layout && !loading) {
            const timer = setTimeout(fitAll, FIT_ALL_DELAY_MS);
            return () => clearTimeout(timer);
        }
    }, [layout, loading]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Pan to specific node ──
    const panToNode = useCallback((handle: string) => {
        if (!layout || !viewportRef.current) return;
        const node = layout.nodes.find(n => n.node.handle === handle);
        if (!node) return;
        const viewportWidth = viewportRef.current.clientWidth;
        const viewportHeight = viewportRef.current.clientHeight;
        setTransform(prev => ({
            ...prev,
            x: viewportWidth / 2 - (node.x + CARD_W / 2) * prev.scale,
            y: viewportHeight / 2 - (node.y + CARD_H / 2) * prev.scale,
        }));
    }, [layout, viewportRef]);

    // ── Zoom helpers ──
    const zoomAtCenter = useCallback((direction: 'in' | 'out') => {
        const viewportWidth = viewportRef.current?.clientWidth ?? 0;
        const viewportHeight = viewportRef.current?.clientHeight ?? 0;
        const centerX = viewportWidth / 2;
        const centerY = viewportHeight / 2;
        const factor = direction === 'in' ? 1.3 : 1 / 1.3;

        setTransform(prev => {
            const newScale = Math.min(Math.max(prev.scale * factor, MIN_SCALE), MAX_SCALE);
            const ratio = newScale / prev.scale;
            return {
                scale: newScale,
                x: centerX - (centerX - prev.x) * ratio,
                y: centerY - (centerY - prev.y) * ratio,
            };
        });
    }, [viewportRef]);

    // ── Mouse handlers ──
    const handleMouseDown = useCallback((e: React.MouseEvent) => {
        if (e.button !== 0) return;
        setIsDragging(true);
        dragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            startTx: transform.x,
            startTy: transform.y,
        };
    }, [transform.x, transform.y]);

    const handleMouseMove = useCallback((e: React.MouseEvent) => {
        if (!isDragging) return;
        const deltaX = e.clientX - dragRef.current.startX;
        const deltaY = e.clientY - dragRef.current.startY;
        setTransform(prev => ({
            ...prev,
            x: dragRef.current.startTx + deltaX,
            y: dragRef.current.startTy + deltaY,
        }));
    }, [isDragging]);

    const handleMouseUp = useCallback(() => setIsDragging(false), []);

    // ── Scroll-wheel zoom ──
    useEffect(() => {
        const element = viewportRef.current;
        if (!element) return;

        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            const rect = element.getBoundingClientRect();
            const mouseX = e.clientX - rect.left;
            const mouseY = e.clientY - rect.top;
            const factor = e.deltaY > 0 ? 0.9 : 1.1;

            setTransform(prev => {
                const newScale = Math.min(Math.max(prev.scale * factor, MIN_SCALE), MAX_SCALE);
                const ratio = newScale / prev.scale;
                return {
                    scale: newScale,
                    x: mouseX - (mouseX - prev.x) * ratio,
                    y: mouseY - (mouseY - prev.y) * ratio,
                };
            });
        };

        element.addEventListener('wheel', onWheel, { passive: false });
        return () => element.removeEventListener('wheel', onWheel);
    }, [viewportRef]);

    // ── Touch handlers (pinch-to-zoom) ──
    useEffect(() => {
        const element = viewportRef.current;
        if (!element) return;

        let touching = false;

        const onTouchStart = (e: TouchEvent) => {
            if (e.touches.length === 1) {
                touching = true;
                const touch = e.touches[0];
                dragRef.current = {
                    startX: touch.clientX,
                    startY: touch.clientY,
                    startTx: transform.x,
                    startTy: transform.y,
                };
            } else if (e.touches.length === 2) {
                const dist = Math.hypot(
                    e.touches[0].clientX - e.touches[1].clientX,
                    e.touches[0].clientY - e.touches[1].clientY,
                );
                pinchRef.current = { initialDist: dist, initialScale: transform.scale };
            }
        };

        const onTouchMove = (e: TouchEvent) => {
            e.preventDefault();
            if (e.touches.length === 1 && touching) {
                const touch = e.touches[0];
                const deltaX = touch.clientX - dragRef.current.startX;
                const deltaY = touch.clientY - dragRef.current.startY;
                setTransform(prev => ({
                    ...prev,
                    x: dragRef.current.startTx + deltaX,
                    y: dragRef.current.startTy + deltaY,
                }));
            } else if (e.touches.length === 2) {
                const dist = Math.hypot(
                    e.touches[0].clientX - e.touches[1].clientX,
                    e.touches[0].clientY - e.touches[1].clientY,
                );
                const ratio = dist / pinchRef.current.initialDist;
                const newScale = Math.min(Math.max(pinchRef.current.initialScale * ratio, MIN_SCALE), MAX_SCALE);

                const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
                const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
                const rect = element.getBoundingClientRect();
                const mouseX = midX - rect.left;
                const mouseY = midY - rect.top;

                setTransform(prev => {
                    const r = newScale / prev.scale;
                    return {
                        scale: newScale,
                        x: mouseX - (mouseX - prev.x) * r,
                        y: mouseY - (mouseY - prev.y) * r,
                    };
                });
            }
        };

        const onTouchEnd = () => { touching = false; };

        element.addEventListener('touchstart', onTouchStart, { passive: false });
        element.addEventListener('touchmove', onTouchMove, { passive: false });
        element.addEventListener('touchend', onTouchEnd);
        return () => {
            element.removeEventListener('touchstart', onTouchStart);
            element.removeEventListener('touchmove', onTouchMove);
            element.removeEventListener('touchend', onTouchEnd);
        };
    }, [transform.x, transform.y, transform.scale, viewportRef]);

    return {
        transform,
        setTransform,
        isDragging,
        fitAll,
        panToNode,
        zoomAtCenter,
        handleMouseDown,
        handleMouseMove,
        handleMouseUp,
    };
}
