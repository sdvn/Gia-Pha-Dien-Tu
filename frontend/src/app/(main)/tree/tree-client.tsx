'use client';

/**
 * TreeViewPage — Main orchestrator for the genealogy tree view.
 *
 * Responsibilities:
 * - Coordinate sub-components and hooks
 * - Manage view mode, focus person, and search state
 * - Compute layout and pass data to child components
 *
 * All heavy logic lives in extracted hooks & utilities:
 * - tree-utils.ts: pure computation functions
 * - hooks/use-tree-data.ts: data fetching
 * - hooks/use-tree-transform.ts: zoom/pan state
 * - components/: UI sub-components
 */

import { startTransition, useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/components/auth-provider';
import { ContributeDialog } from '@/components/contribute-dialog';
import {
    Search, ZoomIn, ZoomOut, Maximize2, TreePine, Eye, Users,
    GitBranch, Pencil, ChevronsDownUp, ChevronsUpDown, Copy,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';

import {
    moveChildToFamily as supaMoveChild,
    removeChildTransaction as supaRemoveChildTransaction,
    updatePersonLiving as supaUpdatePersonLiving,
    addChildTransaction as supaAddChildTransaction,
    addSpouseTransaction as supaAddSpouseTransaction,
    updatePersonTransaction as supaUpdatePersonTransaction,
    reorderChildrenTransaction as supaReorderChildrenTransaction,
    deletePersonCascade as supaDeletePersonCascade,
} from '@/lib/supabase-data';
import {
    computeLayout, filterAncestors, filterDescendants,
    CARD_W, CARD_H,
} from '@/lib/tree-layout';
import type { LayoutResult, PositionedCouple } from '@/lib/tree-layout';

// ── Feature modules ──
import type { ViewMode, TreeNode, TreeFamily } from './tree-types';
import { AUTO_COLLAPSE_GEN, CULL_PADDING, LINK_COPIED_DURATION_MS, getZoomLevel } from './tree-types';
import {
    computeBranchSummary, computeTreeStats, computePersonGenerations,
    buildClanHandles, buildWifeOfPatriHandles, getDescendantHandles,
    personHasChildren, generateNextHandle,
} from './tree-utils';
import { useTreeData } from './hooks/use-tree-data';
import { useTreeTransform } from './hooks/use-tree-transform';
import { MemoPersonCard } from './components/PersonCard';
import { MemoFamilyGroupCard, type FamilyGroupData } from './components/FamilyGroupCard';
import { BranchSummaryCard } from './components/BranchSummaryCard';
import { CardContextMenu } from './components/CardContextMenu';
import { GenerationHeaders } from './components/GenerationHeaders';
import { StatsOverlay } from './components/StatsOverlay';
import { EditorPanel } from './components/EditorPanel';

// ═══ Constants ═══

const MAX_SEARCH_RESULTS = 8;

// ═══ Main Component ═══

export default function TreeViewPage() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const viewportRef = useRef<HTMLDivElement>(null);
    const [viewportSize, setViewportSize] = useState({ width: 1200, height: 900 });

    useEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport) return;
        const updateSize = () => setViewportSize({ width: viewport.clientWidth, height: viewport.clientHeight });
        updateSize();
        const observer = new ResizeObserver(updateSize);
        observer.observe(viewport);
        return () => observer.disconnect();
    }, []);

    // ── Data ──
    const { treeData, setTreeData, loading, refreshData } = useTreeData();

    // ── View state ──
    const [viewMode, setViewMode] = useState<ViewMode>('full');
    const [focusPerson, setFocusPerson] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [showSearch, setShowSearch] = useState(false);
    const [hoveredHandle, setHoveredHandle] = useState<string | null>(null);
    const [contextMenu, setContextMenu] = useState<{ handle: string; x: number; y: number } | null>(null);
    const [contributePerson, setContributePerson] = useState<{ handle: string; name: string } | null>(null);
    const [linkCopied, setLinkCopied] = useState(false);
    const [collapsedBranches, setCollapsedBranches] = useState<Set<string>>(new Set());
    const [statsHidden, setStatsHidden] = useState(false);

    // ── Editor mode ──
    const [editorMode, setEditorMode] = useState(false);
    const [selectedCard, setSelectedCard] = useState<string | null>(null);
    const { isAdmin } = useAuth();

    // ── Collapse logic ──
    const autoCollapseForPanoramic = useCallback(() => {
        if (!treeData) return;
        const gens = computePersonGenerations(treeData.people, treeData.families);
        const toCollapse = new Set<string>();
        for (const family of treeData.families) {
            if (family.children.length === 0) continue;
            const parentHandle = family.fatherHandle || family.motherHandle;
            if (!parentHandle) continue;
            const gen = gens.get(parentHandle);
            if (gen !== undefined && gen >= AUTO_COLLAPSE_GEN) toCollapse.add(parentHandle);
        }
        setCollapsedBranches(toCollapse);
    }, [treeData]);

    const autoCollapseForDescendant = useCallback((person: string) => {
        if (!treeData) return;
        const personMap = new Map(treeData.people.map(p => [p.handle, p]));
        const toCollapse = new Set<string>();
        const depthMap = new Map<string, number>();
        const queue: string[] = [person];
        depthMap.set(person, 0);
        while (queue.length > 0) {
            const h = queue.shift()!;
            const depth = depthMap.get(h)!;
            const p = personMap.get(h);
            if (!p) continue;
            for (const fId of p.families) {
                const fam = treeData.families.find(f => f.handle === fId);
                if (!fam || fam.children.length === 0) continue;
                if (depth >= AUTO_COLLAPSE_GEN) {
                    toCollapse.add(h);
                } else {
                    for (const ch of fam.children) {
                        if (!depthMap.has(ch)) { depthMap.set(ch, depth + 1); queue.push(ch); }
                    }
                }
            }
        }
        setCollapsedBranches(toCollapse);
    }, [treeData]);

    // ── URL sync ──
    const urlInitialized = useRef(false);
    useEffect(() => {
        if (urlInitialized.current || !treeData) return;
        urlInitialized.current = true;
        const viewParam = searchParams.get('view') as ViewMode | null;
        const personParam = searchParams.get('person');
        startTransition(() => {
            if (viewParam && ['full', 'ancestor', 'descendant'].includes(viewParam)) setViewMode(viewParam);
            if (personParam && treeData.people.some(p => p.handle === personParam)) setFocusPerson(personParam);
        });
        if (!viewParam || viewParam === 'full') {
            void Promise.resolve().then(autoCollapseForPanoramic);
        } else if (viewParam === 'descendant' && personParam) {
            void Promise.resolve().then(() => autoCollapseForDescendant(personParam));
        }
    }, [searchParams, treeData, autoCollapseForPanoramic, autoCollapseForDescendant]);

    useEffect(() => {
        if (!urlInitialized.current) return;
        const params = new URLSearchParams();
        if (viewMode !== 'full') params.set('view', viewMode);
        if (focusPerson && viewMode !== 'full') params.set('person', focusPerson);
        const qs = params.toString();
        router.replace(`/tree${qs ? '?' + qs : ''}`, { scroll: false });
    }, [viewMode, focusPerson, router]);

    // ── Hidden handles from collapsed branches ──
    const hiddenHandles = useMemo(() => {
        if (!treeData) return new Set<string>();
        const hidden = new Set<string>();
        for (const h of collapsedBranches) {
            const descendants = getDescendantHandles(h, treeData);
            for (const d of descendants) hidden.add(d);
        }
        // Cascade: hide people whose ALL parent families have hidden parents
        const familyMap = new Map(treeData.families.map(f => [f.handle, f]));
        let changed = true;
        while (changed) {
            changed = false;
            for (const p of treeData.people) {
                if (hidden.has(p.handle) || p.parentFamilies.length === 0) continue;
                const allParentsHidden = p.parentFamilies.every(pfId => {
                    const pf = familyMap.get(pfId);
                    if (!pf) return true;
                    return (pf.fatherHandle ? hidden.has(pf.fatherHandle) : true)
                        && (pf.motherHandle ? hidden.has(pf.motherHandle) : true);
                });
                if (allParentsHidden) { hidden.add(p.handle); changed = true; }
            }
        }
        return hidden;
    }, [collapsedBranches, treeData]);

    // ── Display data (filtered by view mode) ──
    const displayData = useMemo(() => {
        if (!treeData) return null;
        if (viewMode === 'full' || !focusPerson) return treeData;
        if (viewMode === 'ancestor') return filterAncestors(focusPerson, treeData.people, treeData.families);
        if (viewMode === 'descendant') return filterDescendants(focusPerson, treeData.people, treeData.families);
        return treeData;
    }, [treeData, viewMode, focusPerson]);

    // ── Layout computation ──
    const layout = useMemo<LayoutResult | null>(() => {
        if (!displayData) return null;
        const d = 'filteredPeople' in displayData
            ? { people: (displayData as { filteredPeople: TreeNode[]; filteredFamilies: TreeFamily[] }).filteredPeople, families: (displayData as { filteredPeople: TreeNode[]; filteredFamilies: TreeFamily[] }).filteredFamilies }
            : displayData;
        const visiblePeople = d.people.filter(p => !hiddenHandles.has(p.handle));
        const visibleFamilies = d.families.filter(f => {
            const fatherHidden = f.fatherHandle ? hiddenHandles.has(f.fatherHandle) : true;
            const motherHidden = f.motherHandle ? hiddenHandles.has(f.motherHandle) : true;
            return !(fatherHidden && motherHidden);
        });
        return computeLayout(visiblePeople, visibleFamilies);
    }, [displayData, hiddenHandles]);

    // ── Transform (zoom/pan) ──
    const {
        transform, fitAll, panToNode, zoomAtCenter,
        handleMouseDown, handleMouseMove, handleMouseUp,
    } = useTreeTransform({ viewportRef, layout, loading });

    const zoomLevel = useMemo(() => getZoomLevel(transform.scale), [transform.scale]);

    // ── Derived sets ──
    const wifeOfPatriHandles = useMemo(() => treeData ? buildWifeOfPatriHandles(treeData) : new Set<string>(), [treeData]);
    const clanHandles = useMemo(() => treeData ? buildClanHandles(treeData) : new Set<string>(), [treeData]);
    const branchSummaries = useMemo(() => {
        if (!treeData) return new Map();
        const map = new Map();
        for (const h of collapsedBranches) map.set(h, computeBranchSummary(h, treeData.people, treeData.families));
        return map;
    }, [collapsedBranches, treeData]);
    const treeStats = useMemo(() => {
        if (!layout || !treeData) return null;
        return computeTreeStats(layout.nodes, treeData.families);
    }, [layout, treeData]);
    const generationStats = useMemo(() => {
        if (!layout) return new Map<number, number>();
        const map = new Map<number, number>();
        for (const n of layout.nodes) { const gen = n.generation + 1; map.set(gen, (map.get(gen) ?? 0) + 1); }
        return map;
    }, [layout]);

    // ── Viewport culling ──
    const allVisibleNodes = useMemo(() => {
        if (!layout) return [];
        const { width: vw, height: vh } = viewportSize;
        const { x: tx, y: ty, scale } = transform;
        const left = (-tx / scale) - CULL_PADDING;
        const top = (-ty / scale) - CULL_PADDING;
        const right = ((vw - tx) / scale) + CULL_PADDING;
        const bottom = ((vh - ty) / scale) + CULL_PADDING;
        return layout.nodes.filter(n =>
            n.x + CARD_W >= left && n.x <= right &&
            n.y + CARD_H >= top && n.y <= bottom
        );
    }, [layout, transform, viewportSize]);

    // ── Build family group card data ──
    const { familyGroupCards, groupedHandles } = useMemo(() => {
        if (!layout) return { familyGroupCards: [] as FamilyGroupData[], groupedHandles: new Set<string>() };
        const nodeMap = new Map(layout.nodes.map(n => [n.node.handle, n]));
        const cards: FamilyGroupData[] = [];
        const handled = new Set<string>();

        for (const fg of layout.familyGroups) {
            const patriNode = nodeMap.get(fg.patrilinealHandle);
            if (!patriNode) continue;
            const spouseNodes = fg.spouseHandles
                .map(h => nodeMap.get(h))
                .filter((n): n is typeof patriNode => !!n);
            if (spouseNodes.length === 0) continue;

            cards.push({
                patrilineal: patriNode,
                spouses: spouseNodes,
                groupWidth: fg.groupWidth,
                groupHeight: fg.groupHeight,
                spouseHandles: fg.spouseHandles,
            });
            handled.add(fg.patrilinealHandle);
            for (const sh of fg.spouseHandles) handled.add(sh);
        }
        return { familyGroupCards: cards, groupedHandles: handled };
    }, [layout]);

    // Filter out nodes that are rendered inside a FamilyGroupCard
    const visibleNodes = useMemo(() =>
        allVisibleNodes.filter(n => !groupedHandles.has(n.node.handle)),
        [allVisibleNodes, groupedHandles]
    );

    const visibleHandles = useMemo(() => {
        const set = new Set(allVisibleNodes.map(n => n.node.handle));
        return set;
    }, [allVisibleNodes]);

    // ── SVG paths (batched) ──
    const { parentPaths, couplePaths, visibleCouples } = useMemo(() => {
        if (!layout) return { parentPaths: '', couplePaths: '', visibleCouples: [] as PositionedCouple[] };
        let parentPathData = '';
        let couplePathData = '';
        const couples: PositionedCouple[] = [];

        const { width: vw, height: vh } = viewportSize;
        const { x: tx, y: ty, scale } = transform;
        const left = (-tx / scale) - CULL_PADDING;
        const top = (-ty / scale) - CULL_PADDING;
        const right = ((vw - tx) / scale) + CULL_PADDING;
        const bottom = ((vh - ty) / scale) + CULL_PADDING;
        const inView = (x: number, y: number) => x >= left && x <= right && y >= top && y <= bottom;

        for (const c of layout.connections) {
            if (!inView(c.fromX, c.fromY) && !inView(c.toX, c.toY)) continue;
            if (c.type === 'couple') {
                couplePathData += `M${c.fromX},${c.fromY}L${c.toX},${c.toY}`;
            } else {
                parentPathData += `M${c.fromX},${c.fromY}L${c.toX},${c.toY}`;
            }
        }
        for (const c of layout.couples) {
            // Skip ❤ for couples rendered inside a FamilyGroupCard
            const fh = c.fatherPos?.node.handle ?? '';
            const mh = c.motherPos?.node.handle ?? '';
            if (groupedHandles.has(fh) && groupedHandles.has(mh)) continue;
            if (visibleHandles.has(fh) || visibleHandles.has(mh)) {
                couples.push(c);
            }
        }
        return { parentPaths: parentPathData, couplePaths: couplePathData, visibleCouples: couples };
    }, [layout, transform, viewportSize, visibleHandles, groupedHandles]);

    // ── Card callbacks ──
    const handleCardHover = useCallback((h: string | null) => setHoveredHandle(h), []);
    const handleCardClick = useCallback((handle: string, x: number, y: number) => {
        if (editorMode) { setSelectedCard(handle); return; }
        setContextMenu({ handle, x, y });
    }, [editorMode]);
    const handleCardFocus = useCallback((handle: string) => setFocusPerson(handle), []);

    // ── Search ──
    const highlightHandles = useMemo(() => {
        if (!searchQuery || !treeData) return new Set<string>();
        const q = searchQuery.toLowerCase();
        return new Set(treeData.people.filter(p => p.displayName.toLowerCase().includes(q)).map(p => p.handle));
    }, [searchQuery, treeData]);

    const searchResults = useMemo(() => {
        if (!searchQuery || !treeData) return [];
        const q = searchQuery.toLowerCase();
        return treeData.people.filter(p => p.displayName.toLowerCase().includes(q)).slice(0, MAX_SEARCH_RESULTS);
    }, [searchQuery, treeData]);

    // ── Collapse callbacks ──
    const toggleCollapse = useCallback((handle: string) => {
        if (!treeData) return;
        setCollapsedBranches(prev => {
            const next = new Set(prev);
            if (next.has(handle)) {
                next.delete(handle);
                const person = treeData.people.find(p => p.handle === handle);
                if (person) {
                    for (const fId of person.families) {
                        const fam = treeData.families.find(f => f.handle === fId);
                        if (!fam) continue;
                        for (const ch of fam.children) {
                            const childPerson = treeData.people.find(p => p.handle === ch);
                            if (childPerson?.families.some(cfId => treeData.families.find(f => f.handle === cfId)?.children.length ?? 0 > 0)) {
                                next.add(ch);
                            }
                        }
                    }
                }
            } else {
                next.add(handle);
            }
            return next;
        });
    }, [treeData]);

    const expandAll = useCallback(() => setCollapsedBranches(new Set()), []);
    const collapseAll = useCallback(() => {
        if (!treeData) return;
        const allParents = new Set<string>();
        for (const f of treeData.families) {
            if (f.children.length > 0) {
                if (f.fatherHandle) allParents.add(f.fatherHandle);
                if (f.motherHandle) allParents.add(f.motherHandle);
            }
        }
        setCollapsedBranches(allParents);
    }, [treeData]);

    // ── View mode change ──
    const changeViewMode = (mode: ViewMode) => {
        if (mode !== 'full' && !focusPerson && treeData?.people[0]) setFocusPerson(treeData.people[0].handle);
        setViewMode(mode);
        if (mode === 'full') autoCollapseForPanoramic();
        else if (mode === 'descendant') {
            const person = focusPerson || treeData?.people[0]?.handle;
            if (person) autoCollapseForDescendant(person);
        } else setCollapsedBranches(new Set());
    };

    // ── Copy link ──
    const copyTreeLink = useCallback((handle: string) => {
        const url = `${window.location.origin}/tree?view=descendant&person=${handle}`;
        navigator.clipboard.writeText(url).then(() => {
            setLinkCopied(true);
            setTimeout(() => setLinkCopied(false), LINK_COPIED_DURATION_MS);
        });
    }, []);

    // ═══ Editor callbacks (Supabase operations) ═══

    const handleReorderChildren = useCallback((familyHandle: string, newOrder: string[]) => {
        setTreeData(prev => prev ? {
            ...prev,
            families: prev.families.map(f => f.handle === familyHandle ? { ...f, children: newOrder } : f)
        } : null);
        void supaReorderChildrenTransaction(familyHandle, newOrder).then(result => {
            if (result.error) void refreshData();
        });
    }, [setTreeData, refreshData]);

    const handleMoveChild = useCallback((childHandle: string, fromFamily: string, toFamily: string) => {
        setTreeData(prev => {
            if (!prev) return null;
            const families = prev.families.map(f => {
                if (f.handle === fromFamily) return { ...f, children: f.children.filter(c => c !== childHandle) };
                if (f.handle === toFamily) return { ...f, children: [...f.children, childHandle] };
                return f;
            });
            void supaMoveChild(childHandle, fromFamily, toFamily).catch((error: unknown) => {
                console.error('Failed to move child:', error);
                void refreshData();
            });
            return { ...prev, families };
        });
    }, [setTreeData, refreshData]);

    const handleRemoveChild = useCallback((childHandle: string, familyHandle: string) => {
        setTreeData(prev => {
            if (!prev) return null;
            const families = prev.families.map(f =>
                f.handle === familyHandle ? { ...f, children: f.children.filter(c => c !== childHandle) } : f
            );
            void supaRemoveChildTransaction(childHandle, familyHandle).then(result => {
                if (result.error) void refreshData();
            });
            return { ...prev, families };
        });
    }, [setTreeData, refreshData]);

    const handleToggleLiving = useCallback((handle: string, isLiving: boolean) => {
        setTreeData(prev => prev ? {
            ...prev,
            people: prev.people.map(p => p.handle === handle ? { ...p, isLiving } : p)
        } : null);
        supaUpdatePersonLiving(handle, isLiving);
    }, [setTreeData]);

    const handleUpdatePerson = useCallback(async (handle: string, fields: Record<string, unknown>): Promise<{ error: string | null }> => {
        const previousPerson = treeData?.people.find(person => person.handle === handle);
        setTreeData(prev => {
            if (!prev) return null;
            return { ...prev, people: prev.people.map(p => p.handle === handle ? { ...p, ...fields } : p) };
        });
        const result = await supaUpdatePersonTransaction(handle, fields as {
            displayName?: string; birthYear?: number | null; deathYear?: number | null; isLiving?: boolean;
        });
        if (result.error) {
            if (previousPerson) {
                setTreeData(prev => prev ? {
                    ...prev,
                    people: prev.people.map(person => person.handle === handle ? previousPerson : person),
                } : null);
            } else {
                await refreshData();
            }
        }
        return result;
    }, [treeData, setTreeData, refreshData]);

    const handleAddSpouse = useCallback(async (
        targetHandle: string,
        spouseName: string,
        spouseBirthYear: number | undefined,
        spouseGender: 1 | 2,
    ): Promise<{ error: string | null }> => {
        if (!treeData) return { error: 'Chưa có dữ liệu cây.' };
        const target = treeData.people.find(p => p.handle === targetHandle);
        if (!target) return { error: 'Không tìm thấy người được chọn.' };

        const spouseHandle = generateNextHandle(treeData.people.map(p => p.handle), 'P');
        const familyHandle = generateNextHandle(treeData.families.map(f => f.handle), 'F');
        const generation = target.generation ?? 1;
        const isFather = spouseGender === 1;

        setTreeData(prev => {
            if (!prev) return null;
            const spouseNode: TreeNode = {
                handle: spouseHandle, displayName: spouseName, gender: spouseGender,
                generation, birthYear: spouseBirthYear, isLiving: true,
                isPrivacyFiltered: false, isPatrilineal: false,
                families: [familyHandle], parentFamilies: [],
            };
            return {
                ...prev,
                people: [
                    ...prev.people.map(p => p.handle === targetHandle
                        ? { ...p, families: [...new Set([...(p.families || []), familyHandle])] } : p),
                    spouseNode,
                ],
                families: [
                    ...prev.families,
                    {
                        handle: familyHandle,
                        fatherHandle: isFather ? spouseHandle : targetHandle,
                        motherHandle: isFather ? targetHandle : spouseHandle,
                        children: [],
                    },
                ],
            };
        });

        const result = await supaAddSpouseTransaction({
            spouseHandle, spouseName, spouseGender, generation,
            birthYear: spouseBirthYear ?? null, targetHandle, familyHandle,
        });
        if (result.error) { await refreshData(); return { error: result.error }; }
        return { error: null };
    }, [treeData, setTreeData, refreshData]);

    const handleAddChild = useCallback(async (
        familyHandle: string, childName: string, childGender: number, childBirthYear?: number
    ): Promise<{ error: string | null }> => {
        if (!treeData) return { error: 'Chưa có dữ liệu cây.' };
        const family = treeData.families.find(f => f.handle === familyHandle);
        if (!family) return { error: 'Không tìm thấy gia đình.' };

        const childHandle = generateNextHandle(treeData.people.map(p => p.handle), 'P');
        const parent = treeData.people.find(p => p.handle === (family.fatherHandle || family.motherHandle || ''));
        const generation = (parent?.generation ?? 1) + 1;
        const nextChildren = [...family.children, childHandle];
        const fatherNode = family.fatherHandle ? treeData.people.find(p => p.handle === family.fatherHandle) : null;
        const childIsPatrilineal = !!fatherNode?.isPatrilineal;

        setTreeData(prev => {
            if (!prev) return null;
            const childNode: TreeNode = {
                handle: childHandle, displayName: childName, gender: childGender,
                generation, birthYear: childBirthYear, isLiving: true,
                isPrivacyFiltered: false, isPatrilineal: childIsPatrilineal,
                families: [], parentFamilies: [familyHandle],
            };
            return {
                ...prev,
                people: [...prev.people, childNode],
                families: prev.families.map(f => f.handle === familyHandle ? { ...f, children: nextChildren } : f),
            };
        });

        const childRes = await supaAddChildTransaction({
            handle: childHandle, displayName: childName, gender: childGender,
            generation, birthYear: childBirthYear ?? null,
            isPatrilineal: childIsPatrilineal, familyHandle,
        });
        if (childRes.error) { await refreshData(); return { error: childRes.error }; }
        return { error: null };
    }, [treeData, setTreeData, refreshData]);

    const handleDeletePerson = useCallback(async (handle: string): Promise<{ error: string | null }> => {
        if (!isAdmin) return { error: 'Chỉ admin mới có quyền xoá người.' };
        if (!treeData) return { error: 'Chưa có dữ liệu cây.' };
        const previous = treeData;
        const nextFamilies = previous.families.map(f => ({
            ...f,
            fatherHandle: f.fatherHandle === handle ? undefined : f.fatherHandle,
            motherHandle: f.motherHandle === handle ? undefined : f.motherHandle,
            children: f.children.filter(ch => ch !== handle),
        }));
        const nextPeople = previous.people.filter(p => p.handle !== handle);
        setTreeData({ people: nextPeople, families: nextFamilies });
        if (selectedCard === handle) setSelectedCard(null);
        const result = await supaDeletePersonCascade(handle);
        if (result.error) setTreeData(previous);
        return result;
    }, [isAdmin, treeData, setTreeData, selectedCard]);

    // ═══ Render ═══

    return (
        <div className="flex flex-col h-[calc(100vh-80px)]">
            {/* Header */}
            <div className="flex items-center justify-between flex-wrap gap-2 px-1 pb-2">
                <div>
                    <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
                        <TreePine className="h-5 w-5" /> Cây gia phả
                    </h1>
                    <p className="text-muted-foreground text-xs">
                        {layout ? `${layout.nodes.length} thành viên` : 'Đang tải...'}
                        {viewMode !== 'full' && focusPerson && (
                            <span className="ml-1 text-blue-500">
                                • {viewMode === 'ancestor' ? 'Tổ tiên' : 'Hậu duệ'} của{' '}
                                {treeData?.people.find(p => p.handle === focusPerson)?.displayName}
                            </span>
                        )}
                    </p>
                </div>
                <div className="flex items-center gap-1.5 flex-wrap">
                    {/* View modes */}
                    <div className="flex rounded-lg border overflow-hidden text-xs">
                        {([['full', 'Toàn cảnh', Eye], ['ancestor', 'Tổ tiên', Users], ['descendant', 'Hậu duệ', GitBranch]] as const).map(([mode, label, Icon]) => (
                            <button key={mode} onClick={() => changeViewMode(mode)}
                                className={`px-2.5 py-1.5 font-medium flex items-center gap-1 transition-colors ${mode !== 'full' ? 'border-l' : ''} ${viewMode === mode ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>
                                <Icon className="h-3.5 w-3.5" /> {label}
                            </button>
                        ))}
                    </div>
                    {/* Search */}
                    <div className="relative">
                        <div className="relative w-44">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                            <Input placeholder="Tìm kiếm..." value={searchQuery}
                                onChange={e => { setSearchQuery(e.target.value); setShowSearch(true); }}
                                onFocus={() => setShowSearch(true)} className="pl-8 h-8 text-xs" />
                        </div>
                        {showSearch && searchResults.length > 0 && (
                            <Card className="absolute z-50 w-56 right-0 top-10 shadow-lg">
                                <CardContent className="p-1 max-h-52 overflow-y-auto">
                                    {searchResults.map(p => (
                                        <button key={p.handle} onClick={() => {
                                            setFocusPerson(p.handle); setViewMode('descendant');
                                            autoCollapseForDescendant(p.handle);
                                            setShowSearch(false); setSearchQuery('');
                                        }}
                                            className="w-full text-left px-2.5 py-1.5 rounded text-xs hover:bg-accent transition-colors flex justify-between">
                                            <span className="font-medium">{p.displayName}</span>
                                            <span className="text-muted-foreground">{p.isPrivacyFiltered ? ' 🔒' : ''}</span>
                                        </button>
                                    ))}
                                </CardContent>
                            </Card>
                        )}
                    </div>
                    {/* Controls */}
                    <div className="flex gap-0.5">
                        <Button variant="outline" size="icon" className="h-8 w-8" title="Thu gọn tất cả" onClick={collapseAll}><ChevronsDownUp className="h-3.5 w-3.5" /></Button>
                        <Button variant="outline" size="icon" className="h-8 w-8" title="Mở rộng tất cả" onClick={expandAll}><ChevronsUpDown className="h-3.5 w-3.5" /></Button>
                        <div className="w-px bg-border mx-0.5" />
                        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => zoomAtCenter('in')}><ZoomIn className="h-3.5 w-3.5" /></Button>
                        <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => zoomAtCenter('out')}><ZoomOut className="h-3.5 w-3.5" /></Button>
                        <Button variant="outline" size="icon" className="h-8 w-8" onClick={fitAll}><Maximize2 className="h-3.5 w-3.5" /></Button>
                        <div className="w-px bg-border mx-0.5" />
                        {isAdmin && (
                            <Button
                                variant={editorMode ? 'default' : 'outline'} size="icon"
                                className={`h-8 w-8 ${editorMode ? 'bg-blue-600 hover:bg-blue-700 text-white' : ''}`}
                                title={editorMode ? 'Tắt chỉnh sửa' : 'Chế độ chỉnh sửa'}
                                onClick={() => { setEditorMode(m => !m); setSelectedCard(null); }}
                            >
                                <Pencil className="h-3.5 w-3.5" />
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {/* Tree viewport + Editor panel row */}
            <div className="flex-1 flex gap-0 min-h-0">
                <div ref={viewportRef}
                    className="flex-1 relative overflow-hidden rounded-xl border-2 bg-gradient-to-br from-background to-muted/30 cursor-grab active:cursor-grabbing select-none"
                    onMouseDown={handleMouseDown} onMouseMove={handleMouseMove}
                    onMouseUp={handleMouseUp} onMouseLeave={handleMouseUp}
                    onClick={() => { setShowSearch(false); setContextMenu(null); if (editorMode) setSelectedCard(null); }}
                >
                    {loading ? (
                        <div className="flex items-center justify-center h-full">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
                        </div>
                    ) : layout && (
                        <div style={{
                            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
                            transformOrigin: '0 0', width: layout.width, height: layout.height,
                            position: 'absolute', top: 0, left: 0,
                        }}>
                            {/* SVG connections */}
                            <svg className="absolute inset-0 pointer-events-none" width={layout.width} height={layout.height}
                                style={{ overflow: 'visible' }}>
                                {parentPaths && <path d={parentPaths} stroke="#94a3b8" strokeWidth={1.5} fill="none" />}
                                {couplePaths && <path d={couplePaths} stroke="#cbd5e1" strokeWidth={1.5} fill="none" strokeDasharray="4,3" />}
                                {visibleCouples.map(c => (
                                    <text key={c.familyHandle} x={c.midX} y={c.y + CARD_H / 2 + 4}
                                        textAnchor="middle" fontSize="10" fill="#e11d48">❤</text>
                                ))}
                            </svg>

                            {/* Family group cards (patriarch + spouses) */}
                            {familyGroupCards.map(group => (
                                <MemoFamilyGroupCard key={`fg-${group.patrilineal.node.handle}`}
                                    group={group}
                                    highlightHandles={highlightHandles}
                                    focusPerson={focusPerson}
                                    hoveredHandle={hoveredHandle}
                                    selectedCard={editorMode ? selectedCard : null}
                                    zoomLevel={zoomLevel}
                                    clanHandles={clanHandles}
                                    showCollapseToggle={personHasChildren(group.patrilineal.node.handle, treeData?.families ?? [])}
                                    isCollapsed={collapsedBranches.has(group.patrilineal.node.handle)}
                                    onHover={handleCardHover} onClick={handleCardClick}
                                    onSetFocus={handleCardFocus} onToggleCollapse={toggleCollapse}
                                />
                            ))}

                            {/* Individual person cards (not in a group) */}
                            {visibleNodes.map(item => (
                                <MemoPersonCard key={item.node.handle} item={item}
                                    isHighlighted={highlightHandles.has(item.node.handle)}
                                    isFocused={focusPerson === item.node.handle}
                                    isHovered={hoveredHandle === item.node.handle}
                                    isSelected={editorMode && selectedCard === item.node.handle}
                                    zoomLevel={zoomLevel}
                                    isWifeOfPatri={wifeOfPatriHandles.has(item.node.handle)}
                                    isClanMember={clanHandles.has(item.node.handle)}
                                    showCollapseToggle={personHasChildren(item.node.handle, treeData?.families ?? [])}
                                    isCollapsed={collapsedBranches.has(item.node.handle)}
                                    onHover={handleCardHover} onClick={handleCardClick}
                                    onSetFocus={handleCardFocus} onToggleCollapse={toggleCollapse}
                                />
                            ))}

                            {/* Branch summaries */}
                            {Array.from(branchSummaries.entries()).map(([handle, summary]) => {
                                const parentNode = layout.nodes.find(n => n.node.handle === handle);
                                if (!parentNode) return null;
                                return (
                                    <BranchSummaryCard key={`summary-${handle}`}
                                        summary={summary} parentNode={parentNode}
                                        zoomLevel={zoomLevel}
                                        onExpand={() => toggleCollapse(handle)}
                                    />
                                );
                            })}

                            {/* Context menu */}
                            {contextMenu && (() => {
                                const person = treeData?.people.find(p => p.handle === contextMenu.handle);
                                if (!person) return null;
                                return (
                                    <CardContextMenu person={person} x={contextMenu.x} y={contextMenu.y}
                                        onViewDetail={() => { router.push(`/people/${person.handle}`); setContextMenu(null); }}
                                        onShowDescendants={() => { setFocusPerson(person.handle); setViewMode('descendant'); setContextMenu(null); }}
                                        onShowAncestors={() => { setFocusPerson(person.handle); setViewMode('ancestor'); setContextMenu(null); }}
                                        onSetFocus={() => { panToNode(person.handle); setFocusPerson(person.handle); setContextMenu(null); }}
                                        onShowFull={() => { setViewMode('full'); setContextMenu(null); }}
                                        onCopyLink={() => { copyTreeLink(person.handle); setContextMenu(null); }}
                                        onContribute={() => { setContributePerson({ handle: person.handle, name: person.displayName }); setContextMenu(null); }}
                                        onClose={() => setContextMenu(null)}
                                    />
                                );
                            })()}
                        </div>
                    )}

                    {/* Generation headers */}
                    {layout && <GenerationHeaders generationStats={generationStats} transform={transform} cardH={CARD_H} />}

                    {/* Stats overlay */}
                    {treeStats && zoomLevel === 'mini' && !statsHidden && (
                        <StatsOverlay stats={treeStats} onClose={() => setStatsHidden(true)} />
                    )}

                    {/* Zoom indicator */}
                    <div className="absolute bottom-2 left-2 bg-background/80 backdrop-blur border rounded px-1.5 py-0.5 text-[10px] text-muted-foreground flex gap-1.5">
                        <span>{Math.round(transform.scale * 100)}%</span>
                        {layout && <span className="opacity-60">·</span>}
                        {layout && <span>{visibleNodes.length}/{layout.nodes.length} nodes</span>}
                    </div>

                    {/* Focus person selector */}
                    {viewMode !== 'full' && treeData && (
                        <div className="absolute bottom-2 right-2 bg-background/90 backdrop-blur border rounded-lg px-2 py-1.5 flex items-center gap-1.5 text-xs">
                            <span className="text-muted-foreground">Gốc:</span>
                            <select value={focusPerson || ''} onChange={e => setFocusPerson(e.target.value)}
                                className="border rounded px-1.5 py-0.5 text-xs bg-background max-w-[140px]">
                                {treeData.people.map(p => (
                                    <option key={p.handle} value={p.handle}>{p.displayName}</option>
                                ))}
                            </select>
                        </div>
                    )}

                    {/* Link copied toast */}
                    {linkCopied && (
                        <div className="absolute bottom-12 left-1/2 -translate-x-1/2 bg-green-600 text-white px-4 py-2 rounded-lg shadow-lg text-xs font-medium flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 z-50">
                            <Copy className="w-3.5 h-3.5" /> Đã sao chép link!
                        </div>
                    )}
                </div>

                {/* Editor sidebar */}
                {editorMode && (
                    <EditorPanel
                        selectedCard={selectedCard}
                        canDeletePerson={isAdmin}
                        treeData={treeData}
                        onReorderChildren={handleReorderChildren}
                        onMoveChild={handleMoveChild}
                        onRemoveChild={handleRemoveChild}
                        onToggleLiving={handleToggleLiving}
                        onUpdatePerson={handleUpdatePerson}
                        onAddWife={(fatherHandle, wifeName, wifeBirthYear) =>
                            handleAddSpouse(fatherHandle, wifeName, wifeBirthYear, 2)}
                        onAddHusband={(wifeHandle, husbandName, husbandBirthYear) =>
                            handleAddSpouse(wifeHandle, husbandName, husbandBirthYear, 1)}
                        onAddChild={handleAddChild}
                        onDeletePerson={handleDeletePerson}
                        onReset={refreshData}
                        onClose={() => { setEditorMode(false); setSelectedCard(null); }}
                    />
                )}
            </div>

            {/* Legend */}
            <div className="flex gap-3 text-[10px] text-muted-foreground pt-1.5 px-1 flex-wrap">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-blue-100 border border-blue-400" /> Nam (chính tộc)</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-pink-100 border border-pink-400" /> Nữ (chính tộc)</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-sm bg-slate-100 border border-dashed border-slate-300" /> Ngoại tộc</span>
                <span className="flex items-center gap-1"><span className="text-red-500">❤</span> Vợ chồng</span>
                <span className="flex items-center gap-1 opacity-60"><span className="w-2.5 h-2.5 rounded-sm bg-slate-200 border border-slate-400" /> Đã mất</span>
                <span className="ml-auto opacity-50">Cuộn để zoom • Kéo để di chuyển • Nhấn để xem</span>
            </div>

            {/* Contribute dialog */}
            {contributePerson && (
                <ContributeDialog
                    personHandle={contributePerson.handle}
                    personName={contributePerson.name}
                    onClose={() => setContributePerson(null)}
                />
            )}
        </div>
    );
}
