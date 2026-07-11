/**
 * Anchor-Based Tree Layout — Strict Vertical Lines
 *
 * RULES (bắt buộc):
 *  1. Single child → directly below parent couple center
 *  2. N children → evenly distributed around parent couple center,
 *     with the parent at the center of the children block
 *  3. All parent-child connections are strictly orthogonal
 *     (vertical stub → horizontal bus → vertical drops)
 *  4. No diagonal or angled lines
 *  5. Spouse cards are accounted for in width calculations
 *  6. Sibling order is preserved (elder → younger, left → right)
 */

export interface TreeNode {
    handle: string;
    displayName: string;
    gender: number;
    generation: number;
    birthYear?: number;
    deathYear?: number;
    isLiving: boolean;
    isPrivacyFiltered: boolean;
    isPatrilineal: boolean;
    families: string[];
    parentFamilies: string[];
}

export interface TreeFamily {
    handle: string;
    fatherHandle?: string;
    motherHandle?: string;
    children: string[];
}

export interface PositionedNode {
    node: TreeNode;
    x: number;
    y: number;
    generation: number;
}

export interface PositionedCouple {
    familyHandle: string;
    fatherPos?: PositionedNode;
    motherPos?: PositionedNode;
    midX: number;
    y: number;
}

export interface Connection {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    type: 'parent-child' | 'couple';
}

export interface FamilyGroup {
    patrilinealHandle: string;
    spouseHandles: string[];
    groupWidth: number;
    groupHeight: number;
}

export interface LayoutResult {
    nodes: PositionedNode[];
    couples: PositionedCouple[];
    connections: Connection[];
    familyGroups: FamilyGroup[];
    /** Handles of spouses that belong to a group (skip individual rendering) */
    groupedSpouseHandles: Set<string>;
    width: number;
    height: number;
    generations: number;
}

// ── Sizing constants ──
export const CARD_W = 180;
export const CARD_H = 80;
export const H_SPACE = 24;
export const V_SPACE = 80;

// Family group card sizing
const SPOUSE_CARD_W = 160;
const SPOUSE_CARD_H = 70;
const GROUP_PADDING = 6;
const SPOUSE_GAP = 6;

export function calcFamilyGroupWidth(numSpouses: number): number {
    if (numSpouses <= 0) return CARD_W;
    const spousesWidth = numSpouses * SPOUSE_CARD_W + (numSpouses - 1) * SPOUSE_GAP + GROUP_PADDING * 2;
    return Math.max(CARD_W, spousesWidth);
}

export function calcFamilyGroupHeight(numSpouses: number): number {
    if (numSpouses <= 0) return CARD_H;
    return CARD_H + SPOUSE_CARD_H + GROUP_PADDING;
}
export const COUPLE_GAP = 8;
const SPOUSE_ROW_OFFSET = 36;

// Minimum separation between sibling subtrees must account for the fact
// that a child node may get a spouse card placed beside it after layout.
// We add CARD_W + COUPLE_GAP as extra buffer so spouse cards never collide.
const MIN_SIBLING_SEP = H_SPACE + CARD_W + COUPLE_GAP;

// ═══ Internal subtree structure ═══

interface Contour { left: number[]; right: number[] }

interface Subtree {
    family: TreeFamily;
    father?: TreeNode;
    mother?: TreeNode;
    patrilineal?: TreeNode;
    spouse?: TreeNode;
    children: ChildItem[];
    width: number;
    anchorX: number;
    contour: Contour;
    _childOffsets?: number[];
    _blockLeft?: number;
}

interface ChildItem {
    subtree?: Subtree;
    leaf?: TreeNode;
    width: number;
    anchorX: number;
    contour: Contour;
}

// ── Contour helpers ──

function minSeparation(leftContour: Contour, rightContour: Contour): number {
    const maxDepth = Math.min(leftContour.right.length, rightContour.left.length);
    let minSep = 0;
    for (let d = 0; d < maxDepth; d++) {
        const needed = leftContour.right[d] - rightContour.left[d] + MIN_SIBLING_SEP;
        minSep = Math.max(minSep, needed);
    }
    return Math.max(minSep, MIN_SIBLING_SEP);
}

function mergeContours(leftContour: Contour, rightContour: Contour, offset: number): Contour {
    const maxDepth = Math.max(leftContour.left.length, rightContour.left.length);
    const merged: Contour = { left: [], right: [] };
    for (let d = 0; d < maxDepth; d++) {
        const ll = d < leftContour.left.length ? leftContour.left[d] : Infinity;
        const rl = d < rightContour.left.length ? rightContour.left[d] + offset : Infinity;
        merged.left.push(Math.min(ll, rl));

        const lr = d < leftContour.right.length ? leftContour.right[d] : -Infinity;
        const rr = d < rightContour.right.length ? rightContour.right[d] + offset : -Infinity;
        merged.right.push(Math.max(lr, rr));
    }
    return merged;
}

// ═══ Step 1: Build subtree recursively, compute widths bottom-up ═══

function buildSubtree(
    family: TreeFamily,
    personMap: Map<string, TreeNode>,
    familyMap: Map<string, TreeFamily>,
    visited: Set<string>,
): Subtree | null {
    if (visited.has(family.handle)) return null;
    visited.add(family.handle);

    const father = family.fatherHandle ? personMap.get(family.fatherHandle) : undefined;
    const mother = family.motherHandle ? personMap.get(family.motherHandle) : undefined;
    const patrilineal = father?.isPatrilineal ? father : mother?.isPatrilineal ? mother : (father || mother);
    const spouse = patrilineal === father ? mother : father;

    const children: ChildItem[] = [];
    // IMPORTANT: keep sibling order exactly as stored in family.children.
    // Left → right follows elder-to-younger order.
    const childHandles = [...family.children];

    for (const childHandle of childHandles) {
        const child = personMap.get(childHandle);
        if (!child) continue;

        // Find child's own family (where child is a parent)
        const childFamily = Array.from(familyMap.values()).find(f =>
            !visited.has(f.handle) &&
            (f.fatherHandle === childHandle || f.motherHandle === childHandle)
        );

        if (childFamily) {
            const sub = buildSubtree(childFamily, personMap, familyMap, visited);
            if (sub) {
                children.push({
                    subtree: sub, width: sub.width, anchorX: sub.anchorX,
                    contour: sub.contour,
                });
                continue;
            }
        }

        // Leaf node — check if this leaf has a spouse (would get a spouse card)
        const hasLeafSpouse = Array.from(familyMap.values()).some(f =>
            (f.fatherHandle === childHandle || f.motherHandle === childHandle) &&
            f.fatherHandle && f.motherHandle
        );
        const leafWidth = hasLeafSpouse ? 2 * CARD_W + COUPLE_GAP : CARD_W;
        const leafAnchor = CARD_W / 2; // anchor is always the patrilineal center
        const leafRight = hasLeafSpouse ? CARD_W / 2 + COUPLE_GAP + CARD_W : CARD_W / 2;
        const leafContour: Contour = {
            left: [-leafAnchor],
            right: [leafRight],
        };
        children.push({ leaf: child, width: leafWidth, anchorX: leafAnchor, contour: leafContour });
    }

    // ── Compute width and anchorX ──
    const hasCouple = patrilineal && spouse;
    const coupleWidth = hasCouple ? 2 * CARD_W + COUPLE_GAP : CARD_W;
    const halfCard = CARD_W / 2;
    const coupleRight = hasCouple ? halfCard + COUPLE_GAP + CARD_W : halfCard;

    if (children.length === 0) {
        const parentContour: Contour = {
            left: [-halfCard],
            right: [coupleRight],
        };
        return {
            family, father, mother, patrilineal, spouse, children,
            width: coupleWidth,
            anchorX: halfCard,
            contour: parentContour,
        };
    }

    if (children.length === 1) {
        const child = children[0];
        const childAnchor = child.anchorX;

        const leftExtent = Math.max(halfCard, childAnchor);
        const childRightExtent = child.width - childAnchor;
        const rightExtent = Math.max(coupleRight, childRightExtent);

        const combinedContour: Contour = {
            left: [Math.min(-halfCard, -leftExtent)],
            right: [Math.max(coupleRight, rightExtent)],
        };
        for (let d = 0; d < child.contour.left.length; d++) {
            combinedContour.left.push(child.contour.left[d]);
            combinedContour.right.push(child.contour.right[d]);
        }

        return {
            family, father, mother, patrilineal, spouse, children,
            width: leftExtent + rightExtent,
            anchorX: leftExtent,
            contour: combinedContour,
        };
    }

    // ═══ N children → contour-based minimum separation ═══
    const childOffsets: number[] = [0];
    let mergedChildContour: Contour = {
        left: [...children[0].contour.left],
        right: [...children[0].contour.right],
    };

    for (let i = 1; i < children.length; i++) {
        const sep = minSeparation(mergedChildContour, children[i].contour);
        childOffsets.push(sep);
        mergedChildContour = mergeContours(mergedChildContour, children[i].contour, sep);
    }

    const firstAnchor = childOffsets[0];
    const lastAnchor = childOffsets[childOffsets.length - 1];
    const midpointOfAnchors = (firstAnchor + lastAnchor) / 2;

    let blockLeft = Infinity, blockRight = -Infinity;
    for (let i = 0; i < children.length; i++) {
        const childLeft = childOffsets[i] - children[i].anchorX;
        const childRight = childOffsets[i] + (children[i].width - children[i].anchorX);
        blockLeft = Math.min(blockLeft, childLeft);
        blockRight = Math.max(blockRight, childRight);
    }

    const adjustedAnchorX = midpointOfAnchors - blockLeft;
    const leftExtent = Math.max(halfCard, adjustedAnchorX);
    const childrenRight = (blockRight - blockLeft) - adjustedAnchorX;
    const rightExtent = Math.max(coupleRight, childrenRight);

    const combinedContour: Contour = {
        left: [Math.min(-halfCard, -adjustedAnchorX)],
        right: [Math.max(coupleRight, childrenRight)],
    };
    for (let d = 0; d < mergedChildContour.left.length; d++) {
        combinedContour.left.push(mergedChildContour.left[d] - midpointOfAnchors);
        combinedContour.right.push(mergedChildContour.right[d] - midpointOfAnchors);
    }

    return {
        family, father, mother, patrilineal, spouse, children,
        width: leftExtent + rightExtent,
        anchorX: leftExtent,
        contour: combinedContour,
        _childOffsets: childOffsets,
        _blockLeft: blockLeft,
    };
}

// ═══ Step 2: Assign positions top-down ═══

function assignPositions(
    subtree: Subtree,
    startX: number,
    generation: number,
    allNodes: PositionedNode[],
    placed: Set<string>,
) {
    const { patrilineal, spouse, children, anchorX } = subtree;
    const y = generation * (CARD_H + V_SPACE);
    const patriCenterX = startX + anchorX;

    // Place patrilineal person
    if (patrilineal && !placed.has(patrilineal.handle)) {
        allNodes.push({ node: patrilineal, x: patriCenterX - CARD_W / 2, y, generation });
        placed.add(patrilineal.handle);
    }

    // Place spouse (right of patrilineal)
    if (spouse && !placed.has(spouse.handle)) {
        allNodes.push({ node: spouse, x: patriCenterX + CARD_W / 2 + COUPLE_GAP, y, generation });
        placed.add(spouse.handle);
    }

    // Place children
    if (children.length === 0) return;

    if (children.length === 1) {
        const item = children[0];
        const cx = patriCenterX - item.anchorX;
        if (item.subtree) {
            assignPositions(item.subtree, cx, generation + 1, allNodes, placed);
        } else if (item.leaf && !placed.has(item.leaf.handle)) {
            const childY = (generation + 1) * (CARD_H + V_SPACE);
            allNodes.push({ node: item.leaf, x: cx, y: childY, generation: generation + 1 });
            placed.add(item.leaf.handle);
        }
        return;
    }

    // N children → use contour-based offsets
    const storedOffsets = subtree._childOffsets;
    const storedBlockLeft = subtree._blockLeft;

    if (storedOffsets && storedBlockLeft !== undefined) {
        const firstAnch = storedOffsets[0];
        const lastAnch = storedOffsets[storedOffsets.length - 1];
        const midpoint = (firstAnch + lastAnch) / 2;

        for (let i = 0; i < children.length; i++) {
            const item = children[i];
            const childAnchorX = patriCenterX - midpoint + storedOffsets[i];
            const childStartX = childAnchorX - item.anchorX;

            if (item.subtree) {
                assignPositions(item.subtree, childStartX, generation + 1, allNodes, placed);
            } else if (item.leaf && !placed.has(item.leaf.handle)) {
                const childY = (generation + 1) * (CARD_H + V_SPACE);
                allNodes.push({ node: item.leaf, x: childStartX, y: childY, generation: generation + 1 });
                placed.add(item.leaf.handle);
            }
        }
    }
}

// ═══ Post-layout adjustments ═══

/**
 * Move all non-patrilineal spouses to a lower sub-row within the same generation band.
 */
function placeSpousesOnLowerRow(allNodes: PositionedNode[], families: TreeFamily[]) {
    const nodeMap = new Map(allNodes.map(n => [n.node.handle, n]));
    const spousesByPatrilineal = new Map<string, string[]>();

    for (const fam of families) {
        if (!fam.fatherHandle || !fam.motherHandle) continue;
        const fatherNode = nodeMap.get(fam.fatherHandle);
        const motherNode = nodeMap.get(fam.motherHandle);
        if (!fatherNode || !motherNode) continue;

        const father = fatherNode.node;
        const mother = motherNode.node;
        const patrilineal = father.isPatrilineal ? father : mother.isPatrilineal ? mother : father;
        const spouseHandle = patrilineal.handle === father.handle ? mother.handle : father.handle;

        const list = spousesByPatrilineal.get(patrilineal.handle) ?? [];
        if (!list.includes(spouseHandle)) list.push(spouseHandle);
        spousesByPatrilineal.set(patrilineal.handle, list);
    }

    for (const [patrilinealHandle, spouseHandles] of spousesByPatrilineal) {
        const patrilinealNode = nodeMap.get(patrilinealHandle);
        if (!patrilinealNode) continue;

        const spouses = spouseHandles
            .map(h => nodeMap.get(h))
            .filter((n): n is PositionedNode => !!n);

        if (spouses.length === 0) continue;

        const spouseY = patrilinealNode.y + SPOUSE_ROW_OFFSET;
        for (let i = 0; i < spouses.length; i++) {
            spouses[i].x = patrilinealNode.x + i * (CARD_W + COUPLE_GAP);
            spouses[i].y = spouseY;
        }
    }
}

function shiftHandles(nodeMap: Map<string, PositionedNode>, handles: Set<string>, dx: number) {
    if (Math.abs(dx) < 0.01) return;
    for (const h of handles) {
        const node = nodeMap.get(h);
        if (node) node.x += dx;
    }
}

function getBounds(nodeMap: Map<string, PositionedNode>, handles: Set<string>) {
    let minX = Infinity;
    let maxX = -Infinity;
    for (const h of handles) {
        const n = nodeMap.get(h);
        if (!n) continue;
        minX = Math.min(minX, n.x);
        maxX = Math.max(maxX, n.x + CARD_W);
    }
    return { minX, maxX, centerX: (minX + maxX) / 2 };
}

/**
 * For one father with multiple families, keep each children group close to its mother.
 */
function arrangeChildrenByFamilyGroups(allNodes: PositionedNode[], families: TreeFamily[]) {
    const nodeMap = new Map(allNodes.map(n => [n.node.handle, n]));
    const familiesByFather = new Map<string, TreeFamily[]>();
    const familiesByParent = new Map<string, TreeFamily[]>();

    for (const fam of families) {
        if (fam.fatherHandle) {
            const list = familiesByFather.get(fam.fatherHandle) ?? [];
            list.push(fam);
            familiesByFather.set(fam.fatherHandle, list);
        }
        if (fam.fatherHandle) {
            const list = familiesByParent.get(fam.fatherHandle) ?? [];
            list.push(fam);
            familiesByParent.set(fam.fatherHandle, list);
        }
        if (fam.motherHandle) {
            const list = familiesByParent.get(fam.motherHandle) ?? [];
            list.push(fam);
            familiesByParent.set(fam.motherHandle, list);
        }
    }

    const GROUP_GAP = H_SPACE * 3;

    function collectGroupHandles(fam: TreeFamily): Set<string> {
        const handles = new Set<string>();
        const q = [...fam.children];
        const seen = new Set<string>();

        while (q.length > 0) {
            const current = q.shift()!;
            if (seen.has(current)) continue;
            seen.add(current);
            handles.add(current);

            const childFamilies = familiesByParent.get(current) ?? [];
            for (const cf of childFamilies) {
                if (cf.fatherHandle) handles.add(cf.fatherHandle);
                if (cf.motherHandle) handles.add(cf.motherHandle);
                for (const gc of cf.children) q.push(gc);
            }
        }
        return handles;
    }

    for (const fams of familiesByFather.values()) {
        const validFamilies = fams.filter(f => f.motherHandle && f.children.length > 0);
        if (validFamilies.length <= 1) continue;

        const groups = validFamilies.map(f => {
            const handles = collectGroupHandles(f);
            const motherNode = f.motherHandle ? nodeMap.get(f.motherHandle) : undefined;
            return { family: f, handles, motherNode };
        }).filter(g => g.motherNode && g.handles.size > 0);

        if (groups.length <= 1) continue;

        // Center each children group under its mother
        for (const g of groups) {
            const b = getBounds(nodeMap, g.handles);
            if (!Number.isFinite(b.centerX)) continue;
            const motherCX = (g.motherNode as PositionedNode).x + CARD_W / 2;
            shiftHandles(nodeMap, g.handles, motherCX - b.centerX);
        }

        // Keep visible gap between family groups
        groups.sort((a, b) => (a.motherNode as PositionedNode).x - (b.motherNode as PositionedNode).x);
        let prevMax = -Infinity;
        for (const g of groups) {
            const b = getBounds(nodeMap, g.handles);
            if (!Number.isFinite(b.minX)) continue;
            if (prevMax !== -Infinity && b.minX < prevMax + GROUP_GAP) {
                shiftHandles(nodeMap, g.handles, (prevMax + GROUP_GAP) - b.minX);
            }
            const after = getBounds(nodeMap, g.handles);
            prevMax = Math.max(prevMax, after.maxX);
        }
    }
}

/**
 * Bottom-up pass: recenter parents above their children's midpoint.
 */
function recenterParentsAboveChildren(allNodes: PositionedNode[], families: TreeFamily[]) {
    const nodeMap = new Map(allNodes.map(n => [n.node.handle, n]));
    const fatherFamilyCount = new Map<string, number>();
    for (const fam of families) {
        if (!fam.fatherHandle) continue;
        fatherFamilyCount.set(fam.fatherHandle, (fatherFamilyCount.get(fam.fatherHandle) ?? 0) + 1);
    }

    const maxGen = allNodes.reduce((m, n) => Math.max(m, n.generation), 0);

    for (let gen = maxGen - 1; gen >= 0; gen--) {
        const familiesAtGen = families.filter(f => {
            const parent = (f.fatherHandle ? nodeMap.get(f.fatherHandle) : undefined)
                ?? (f.motherHandle ? nodeMap.get(f.motherHandle) : undefined);
            return !!parent && parent.generation === gen && f.children.length > 0;
        });

        for (const fam of familiesAtGen) {
            const fatherNode = fam.fatherHandle ? nodeMap.get(fam.fatherHandle) : undefined;
            const motherNode = fam.motherHandle ? nodeMap.get(fam.motherHandle) : undefined;
            if (!fatherNode && !motherNode) continue;

            const childNodes = fam.children
                .map(ch => nodeMap.get(ch))
                .filter((n): n is PositionedNode => !!n);
            if (childNodes.length === 0) continue;

            // Compute children center
            const childCenters = childNodes.map(n => n.x + CARD_W / 2);
            const childCenter = (Math.min(...childCenters) + Math.max(...childCenters)) / 2;

            // Current couple center
            const patriNode = fatherNode ?? motherNode;
            if (!patriNode) continue;
            const currentCenter = patriNode.x + CARD_W / 2;
            const dx = childCenter - currentCenter;
            if (Math.abs(dx) < 0.5) continue;

            if (fatherNode && motherNode) {
                const fatherHasManyFamilies = (fatherFamilyCount.get(fatherNode.node.handle) ?? 0) > 1;
                if (fatherHasManyFamilies) {
                    motherNode.x += dx;
                } else {
                    fatherNode.x += dx;
                    motherNode.x += dx;
                }
            } else if (fatherNode) {
                fatherNode.x += dx;
            } else if (motherNode) {
                motherNode.x += dx;
            }
        }
    }
}

/**
 * Resolve overlapping cards within the same generation.
 * Groups spouses and siblings together so they shift as a unit.
 */
function resolveGenerationOverlaps(allNodes: PositionedNode[], families: TreeFamily[]) {
    const rows = new Map<number, PositionedNode[]>();
    for (const n of allNodes) {
        const list = rows.get(n.generation) ?? [];
        list.push(n);
        rows.set(n.generation, list);
    }

    const nodeByHandle = new Map(allNodes.map(n => [n.node.handle, n]));
    const ROW_GAP = 8;

    for (const [gen, row] of rows.entries()) {
        // Union-Find to group coupled/sibling nodes
        const parent = new Map<string, string>();
        const find = (h: string): string => {
            const p = parent.get(h);
            if (!p || p === h) return h;
            const root = find(p);
            parent.set(h, root);
            return root;
        };
        const union = (a: string, b: string) => {
            const ra = find(a);
            const rb = find(b);
            if (ra !== rb) parent.set(ra, rb);
        };

        for (const n of row) parent.set(n.node.handle, n.node.handle);

        // Keep spouse nodes in one collision group
        for (const fam of families) {
            if (!fam.fatherHandle || !fam.motherHandle) continue;
            const f = nodeByHandle.get(fam.fatherHandle);
            const m = nodeByHandle.get(fam.motherHandle);
            if (!f || !m) continue;
            if (f.generation !== gen || m.generation !== gen) continue;
            union(f.node.handle, m.node.handle);
        }

        // Keep siblings in one cluster
        const byParentFamily = new Map<string, string[]>();
        for (const n of row) {
            const pf = n.node.parentFamilies?.[0];
            if (!pf) continue;
            const list = byParentFamily.get(pf) ?? [];
            list.push(n.node.handle);
            byParentFamily.set(pf, list);
        }
        for (const handles of byParentFamily.values()) {
            if (handles.length <= 1) continue;
            const base = handles[0];
            for (let i = 1; i < handles.length; i++) {
                union(base, handles[i]);
            }
        }

        const groups = new Map<string, PositionedNode[]>();
        for (const n of row) {
            const root = find(n.node.handle);
            const list = groups.get(root) ?? [];
            list.push(n);
            groups.set(root, list);
        }

        const orderedGroups = Array.from(groups.values())
            .map(nodes => {
                let minX = Infinity;
                let maxX = -Infinity;
                const parentFamilyKeys = new Set<string>();
                for (const n of nodes) {
                    minX = Math.min(minX, n.x);
                    maxX = Math.max(maxX, n.x + CARD_W);
                    const pf = n.node.parentFamilies?.[0];
                    if (pf) parentFamilyKeys.add(pf);
                }
                return { nodes, minX, maxX, parentFamilyKeys };
            })
            .sort((a, b) => a.minX - b.minX);

        let nextMinX = -Infinity;
        let prevGroup: { parentFamilyKeys: Set<string> } | null = null;
        const FAMILY_GAP = H_SPACE * 2;
        const INNER_GAP = ROW_GAP;
        for (const g of orderedGroups) {
            let requiredMin = nextMinX;
            if (prevGroup) {
                const shareParentFamily = [...g.parentFamilyKeys].some(k => prevGroup!.parentFamilyKeys.has(k));
                requiredMin += shareParentFamily ? INNER_GAP : FAMILY_GAP;
            }
            if (g.minX < requiredMin) {
                const dx = requiredMin - g.minX;
                for (const n of g.nodes) n.x += dx;
                g.minX += dx;
                g.maxX += dx;
            }
            nextMinX = g.maxX;
            prevGroup = g;
        }
    }
}

// ═══ Main layout ═══

export function computeLayout(people: TreeNode[], families: TreeFamily[]): LayoutResult {
    const personMap = new Map(people.map(p => [p.handle, p]));
    const familyMap = new Map(families.map(f => [f.handle, f]));

    const gens = assignGenerations(people, families);

    // Find root families (parents NOT children of any family)
    const childOfAnyFamily = new Set<string>();
    for (const f of families) {
        for (const ch of f.children) childOfAnyFamily.add(ch);
    }
    const rootFamilies = families.filter(f => {
        const fh = f.fatherHandle ? personMap.get(f.fatherHandle) : null;
        const mh = f.motherHandle ? personMap.get(f.motherHandle) : null;
        return (fh && !childOfAnyFamily.has(fh.handle)) || (mh && !childOfAnyFamily.has(mh.handle));
    });

    const allNodes: PositionedNode[] = [];
    const visited = new Set<string>();
    const placed = new Set<string>();
    let cursorX = 0;

    for (const fam of rootFamilies) {
        const subtree = buildSubtree(fam, personMap, familyMap, visited);
        if (!subtree) continue;
        const father = fam.fatherHandle ? personMap.get(fam.fatherHandle) : undefined;
        const mother = fam.motherHandle ? personMap.get(fam.motherHandle) : undefined;
        const anchor = father?.isPatrilineal ? father : mother?.isPatrilineal ? mother : (father || mother);
        const startGen = anchor ? (gens.get(anchor.handle) ?? 0) : 0;
        assignPositions(subtree, cursorX, startGen, allNodes, placed);
        cursorX += subtree.width + H_SPACE;
    }

    // Place orphans
    for (const p of people) {
        if (!placed.has(p.handle)) {
            const gen = gens.get(p.handle) ?? 0;
            allNodes.push({
                node: p,
                x: cursorX,
                y: gen * (CARD_H + V_SPACE),
                generation: gen,
            });
            placed.add(p.handle);
            cursorX += CARD_W + H_SPACE;
        }
    }

    // ═══ Normalize: shift all nodes so min X = 0 ═══
    normalizeX(allNodes);

    // Layout adjustment pipeline:
    // 1. Move spouses to sub-row
    placeSpousesOnLowerRow(allNodes, families);
    // 2. Group children by mother (for multi-wife scenarios)
    arrangeChildrenByFamilyGroups(allNodes, families);
    // 3. Bottom-up: recenter parents above their children
    recenterParentsAboveChildren(allNodes, families);
    // 4. Re-apply spouse placement after recentering
    placeSpousesOnLowerRow(allNodes, families);
    // 5. Final overlap resolution
    resolveGenerationOverlaps(allNodes, families);
    // 6. One more recenter pass after overlap resolution
    recenterParentsAboveChildren(allNodes, families);
    placeSpousesOnLowerRow(allNodes, families);

    // Final normalize
    normalizeX(allNodes);

    // ═══ Step 7: Adjust generation Y for family group card heights ═══
    // Compute how many spouses each patriarch has (needed for group height)
    const patriSpouseCount = new Map<string, number>();
    for (const fam of families) {
        if (!fam.fatherHandle || !fam.motherHandle) continue;
        const fp = people.find(p => p.handle === fam.fatherHandle);
        const mp = people.find(p => p.handle === fam.motherHandle);
        if (fp?.isPatrilineal) {
            patriSpouseCount.set(fp.handle, (patriSpouseCount.get(fp.handle) ?? 0) + 1);
        } else if (mp?.isPatrilineal) {
            patriSpouseCount.set(mp.handle, (patriSpouseCount.get(mp.handle) ?? 0) + 1);
        }
    }

    // Find the max card height per generation
    const genMaxHeight = new Map<number, number>();
    for (const n of allNodes) {
        const spCount = patriSpouseCount.get(n.node.handle) ?? 0;
        const nodeH = spCount > 0 ? calcFamilyGroupHeight(spCount) : CARD_H;
        const prev = genMaxHeight.get(n.generation) ?? CARD_H;
        genMaxHeight.set(n.generation, Math.max(prev, nodeH));
    }

    // Compute cumulative Y offsets for each generation
    const maxGen = Math.max(...allNodes.map(n => n.generation), 0);
    const genYStart = new Map<number, number>();
    let cumulativeY = 0;
    for (let g = 0; g <= maxGen; g++) {
        genYStart.set(g, cumulativeY);
        const rowH = genMaxHeight.get(g) ?? CARD_H;
        cumulativeY += rowH + V_SPACE;
    }

    // Reassign Y positions based on the new cumulative offsets
    for (const n of allNodes) {
        const baseY = genYStart.get(n.generation) ?? 0;
        // Check if this node is a spouse sub-row (has y offset from generation base)
        const standardY = n.generation * (CARD_H + V_SPACE);
        const yOffset = n.y - standardY; // sub-row offset (e.g., spouse offset)
        n.y = baseY + yOffset;
    }

    // Move grouped spouses back to patriarch's Y (they render inside the group card)
    const nodeMap2 = new Map(allNodes.map(n => [n.node.handle, n]));
    for (const fam of families) {
        if (!fam.fatherHandle || !fam.motherHandle) continue;
        const fp = people.find(p => p.handle === fam.fatherHandle);
        const mp = people.find(p => p.handle === fam.motherHandle);
        const fatherPos = nodeMap2.get(fam.fatherHandle);
        const motherPos = nodeMap2.get(fam.motherHandle);

        if (fp?.isPatrilineal && fatherPos && motherPos) {
            // Patrilineal father: place wife at same position (inside the group card)
            motherPos.x = fatherPos.x + CARD_W / 2 + COUPLE_GAP;
            motherPos.y = fatherPos.y;
        } else if (mp?.isPatrilineal && fatherPos && motherPos) {
            // Patrilineal mother: place husband at same position (inside the group card)
            fatherPos.x = motherPos.x + CARD_W / 2 + COUPLE_GAP;
            fatherPos.y = motherPos.y;
        }
    }

    // ═══ Compute strictly orthogonal connections ═══
    const nodeMap = new Map(allNodes.map(n => [n.node.handle, n]));

    // ── Build family groups (patriarch + spouses as one card) ──
    const familyGroups: FamilyGroup[] = [];
    const groupedSpouseHandles = new Set<string>();
    const groupedPatriHandles = new Set<string>();

    const spousesByPatri = new Map<string, Set<string>>();
    for (const fam of families) {
        if (!fam.fatherHandle || !fam.motherHandle) continue;
        const fNode = nodeMap.get(fam.fatherHandle);
        const mNode = nodeMap.get(fam.motherHandle);
        if (!fNode || !mNode) continue;
        const father = fNode.node;
        const mother = mNode.node;

        if (father.isPatrilineal) {
            // Patrilineal male → wife is spouse
            const set = spousesByPatri.get(father.handle) ?? new Set();
            set.add(fam.motherHandle);
            spousesByPatri.set(father.handle, set);
        } else if (mother.isPatrilineal) {
            // Patrilineal female → husband is spouse
            const set = spousesByPatri.get(mother.handle) ?? new Set();
            set.add(fam.fatherHandle);
            spousesByPatri.set(mother.handle, set);
        }
    }

    for (const [patriHandle, spouseSet] of spousesByPatri) {
        const spouseHandles = [...spouseSet];
        if (spouseHandles.length === 0) continue;
        const numSpouses = spouseHandles.length;
        const gw = calcFamilyGroupWidth(numSpouses);
        const gh = calcFamilyGroupHeight(numSpouses);
        familyGroups.push({
            patrilinealHandle: patriHandle,
            spouseHandles,
            groupWidth: gw,
            groupHeight: gh,
        });
        groupedPatriHandles.add(patriHandle);
        for (const sh of spouseHandles) groupedSpouseHandles.add(sh);
    }

    // ── Connection lines ──
    const connections: Connection[] = [];
    const couples: PositionedCouple[] = [];
    const occupiedBusSegments: { y: number; left: number; right: number }[] = [];
    const BUS_FANOUT_STEP = 12;
    const EPS_Y = 1;

    const pickBusY = (baseY: number, left: number, right: number) => {
        const overlaps = (y: number) =>
            occupiedBusSegments.some(seg =>
                Math.abs(seg.y - y) < EPS_Y &&
                !(right < seg.left || left > seg.right)
            );
        const candidates: number[] = [0];
        for (let i = 1; i <= 8; i++) {
            candidates.push(i * BUS_FANOUT_STEP, -i * BUS_FANOUT_STEP);
        }
        for (const offset of candidates) {
            const y = baseY + offset;
            if (!overlaps(y)) {
                occupiedBusSegments.push({ y, left, right });
                return y;
            }
        }
        const fallback = baseY + BUS_FANOUT_STEP * 9;
        occupiedBusSegments.push({ y: fallback, left, right });
        return fallback;
    };

    const familiesOrdered = [...families].sort((a, b) => {
        const aConnector = (a.motherHandle ? nodeMap.get(a.motherHandle) : undefined) ?? (a.fatherHandle ? nodeMap.get(a.fatherHandle) : undefined);
        const bConnector = (b.motherHandle ? nodeMap.get(b.motherHandle) : undefined) ?? (b.fatherHandle ? nodeMap.get(b.fatherHandle) : undefined);
        const ay = aConnector?.y ?? 0;
        const by = bConnector?.y ?? 0;
        if (ay !== by) return ay - by;
        return (aConnector?.x ?? 0) - (bConnector?.x ?? 0);
    });

    for (const fam of familiesOrdered) {
        const fatherNode = fam.fatherHandle ? nodeMap.get(fam.fatherHandle) : undefined;
        const motherNode = fam.motherHandle ? nodeMap.get(fam.motherHandle) : undefined;
        if (!fatherNode && !motherNode) continue;

        // For grouped families, the patriarch card is the visual anchor
        const fatherIsPatriGrouped = fam.fatherHandle ? groupedPatriHandles.has(fam.fatherHandle) : false;
        // Connector is the mother (shows which wife bore which children)
        const connectorNode = (motherNode ?? fatherNode!);

        // Couple line — skip if rendered inside a FamilyGroupCard
        const fatherIsGrouped = fam.fatherHandle ? (groupedSpouseHandles.has(fam.fatherHandle) || groupedPatriHandles.has(fam.fatherHandle)) : false;
        const motherIsGrouped = fam.motherHandle ? (groupedSpouseHandles.has(fam.motherHandle) || groupedPatriHandles.has(fam.motherHandle)) : false;
        if (fatherNode && motherNode && fatherIsGrouped && motherIsGrouped) {
            // Still register the couple for the couples array (needed for context menus etc.)
            couples.push({
                familyHandle: fam.handle,
                fatherPos: fatherNode, motherPos: motherNode,
                midX: (fatherNode.x + CARD_W / 2 + motherNode.x + CARD_W / 2) / 2,
                y: Math.min(fatherNode.y + CARD_H / 2, motherNode.y + CARD_H / 2),
            });
        } else if (fatherNode && motherNode) {
            const fatherCX = fatherNode.x + CARD_W / 2;
            const motherCX = motherNode.x + CARD_W / 2;
            const fatherCY = fatherNode.y + CARD_H / 2;
            const motherCY = motherNode.y + CARD_H / 2;

            if (Math.abs(fatherNode.y - motherNode.y) < 1) {
                // Same row — horizontal line
                const left = fatherNode.x < motherNode.x ? fatherNode : motherNode;
                const right = fatherNode.x < motherNode.x ? motherNode : fatherNode;
                connections.push({
                    fromX: left.x + CARD_W, fromY: left.y + CARD_H / 2,
                    toX: right.x, toY: right.y + CARD_H / 2,
                    type: 'couple',
                });
            } else if (Math.abs(fatherCX - motherCX) < 1) {
                // Same column — vertical line
                connections.push({
                    fromX: fatherCX, fromY: fatherNode.y + CARD_H,
                    toX: motherCX, toY: motherNode.y,
                    type: 'couple',
                });
            } else {
                // L-shape connection for spouse on lower row
                const midY = fatherNode.y + CARD_H + 8;
                connections.push({
                    fromX: fatherCX, fromY: fatherNode.y + CARD_H,
                    toX: fatherCX, toY: midY,
                    type: 'couple',
                });
                connections.push({
                    fromX: fatherCX, fromY: midY,
                    toX: motherCX, toY: midY,
                    type: 'couple',
                });
                connections.push({
                    fromX: motherCX, fromY: midY,
                    toX: motherCX, toY: motherNode.y,
                    type: 'couple',
                });
            }

            couples.push({
                familyHandle: fam.handle,
                fatherPos: fatherNode, motherPos: motherNode,
                midX: (fatherCX + motherCX) / 2,
                y: Math.min(fatherCY, motherCY),
            });
        }

        // Parent-child connections: strictly orthogonal bus-line
        if (connectorNode && fam.children.length > 0) {
            // Determine connection start point
            let parentCX: number;
            let parentBottomY: number;

            // Check if the patrilineal person leads a group card
            const motherIsPatriGrouped = fam.motherHandle ? groupedPatriHandles.has(fam.motherHandle) : false;

            if (fatherIsPatriGrouped && fam.motherHandle && groupedSpouseHandles.has(fam.motherHandle)) {
                // Patrilineal father's group: Mother is inside group card → connection drops from her cell
                const patriNode = fatherNode!;
                const groupFg = familyGroups.find(fg => fg.patrilinealHandle === patriNode.node.handle);
                if (groupFg) {
                    const spouseIndex = groupFg.spouseHandles.indexOf(fam.motherHandle);
                    if (spouseIndex >= 0) {
                        const groupX = patriNode.x;
                        const cellCenterX = groupX + GROUP_PADDING + spouseIndex * (SPOUSE_CARD_W + SPOUSE_GAP) + SPOUSE_CARD_W / 2;
                        parentCX = cellCenterX;
                    } else {
                        parentCX = connectorNode.x + CARD_W / 2;
                    }
                    parentBottomY = patriNode.y + groupFg.groupHeight;
                } else {
                    parentCX = connectorNode.x + CARD_W / 2;
                    parentBottomY = connectorNode.y + CARD_H;
                }
            } else if (motherIsPatriGrouped && fam.fatherHandle && groupedSpouseHandles.has(fam.fatherHandle)) {
                // Patrilineal mother's group: Father is inside group card → connection drops from mother's (patriarch) position
                const patriNode = motherNode!;
                const groupFg = familyGroups.find(fg => fg.patrilinealHandle === patriNode.node.handle);
                if (groupFg) {
                    // For patrilineal mother groups, the connector is the mother herself
                    // Connection drops from the bottom center of the group card
                    parentCX = patriNode.x + groupFg.groupWidth / 2;
                    parentBottomY = patriNode.y + groupFg.groupHeight;
                } else {
                    parentCX = connectorNode.x + CARD_W / 2;
                    parentBottomY = connectorNode.y + CARD_H;
                }
            } else if (groupedPatriHandles.has(connectorNode.node.handle)) {
                // Connector is a group lead without a matched spouse in this family
                const groupFg = familyGroups.find(fg => fg.patrilinealHandle === connectorNode.node.handle);
                if (groupFg) {
                    parentCX = connectorNode.x + CARD_W / 2;
                    parentBottomY = connectorNode.y + groupFg.groupHeight;
                } else {
                    parentCX = connectorNode.x + CARD_W / 2;
                    parentBottomY = connectorNode.y + CARD_H;
                }
            } else {
                parentCX = connectorNode.x + CARD_W / 2;
                parentBottomY = connectorNode.y + CARD_H;
            }

            const placedChildren = fam.children
                .map(ch => nodeMap.get(ch))
                .filter((n): n is PositionedNode => !!n);
            if (placedChildren.length === 0) continue;

            const childTopY = placedChildren[0].y;
            const baseBusY = parentBottomY + (childTopY - parentBottomY) * 0.5;

            if (placedChildren.length === 1) {
                const childCX = placedChildren[0].x + CARD_W / 2;

                if (Math.abs(childCX - parentCX) < 1) {
                    // Straight vertical
                    connections.push({
                        fromX: parentCX, fromY: parentBottomY,
                        toX: parentCX, toY: childTopY,
                        type: 'parent-child',
                    });
                } else {
                    // L-shape
                    const busLeft = Math.min(parentCX, childCX);
                    const busRight = Math.max(parentCX, childCX);
                    const busY = pickBusY(baseBusY, busLeft, busRight);
                    connections.push({
                        fromX: parentCX, fromY: parentBottomY,
                        toX: parentCX, toY: busY,
                        type: 'parent-child',
                    });
                    connections.push({
                        fromX: parentCX, fromY: busY,
                        toX: childCX, toY: busY,
                        type: 'parent-child',
                    });
                    connections.push({
                        fromX: childCX, fromY: busY,
                        toX: childCX, toY: childTopY,
                        type: 'parent-child',
                    });
                }
            } else {
                // Bus-line for multiple children
                const childCenters = placedChildren
                    .map(c => c.x + CARD_W / 2)
                    .sort((a, b) => a - b);
                const busLeft = Math.min(parentCX, childCenters[0]);
                const busRight = Math.max(parentCX, childCenters[childCenters.length - 1]);
                const busY = pickBusY(baseBusY, busLeft, busRight);

                // Vertical stub from parent to bus
                connections.push({
                    fromX: parentCX, fromY: parentBottomY,
                    toX: parentCX, toY: busY,
                    type: 'parent-child',
                });
                // Horizontal bus
                connections.push({
                    fromX: busLeft, fromY: busY,
                    toX: busRight, toY: busY,
                    type: 'parent-child',
                });
                // Vertical drops to each child
                for (const child of placedChildren) {
                    const cx = child.x + CARD_W / 2;
                    connections.push({
                        fromX: cx, fromY: busY,
                        toX: cx, toY: childTopY,
                        type: 'parent-child',
                    });
                }
            }
        }
    }

    // Bounds
    let maxX = 0, maxY = 0;
    for (const n of allNodes) {
        maxX = Math.max(maxX, n.x + CARD_W);
        maxY = Math.max(maxY, n.y + CARD_H);
    }

    return {
        nodes: allNodes,
        couples,
        connections,
        familyGroups,
        groupedSpouseHandles,
        width: maxX + H_SPACE,
        height: maxY + V_SPACE / 2,
        generations: Math.max(...Array.from(gens.values())) + 1,
    };
}

// ── Helpers ──

function normalizeX(allNodes: PositionedNode[]) {
    let minX = Infinity;
    for (const n of allNodes) minX = Math.min(minX, n.x);
    if (minX !== 0 && minX !== Infinity) {
        for (const n of allNodes) n.x -= minX;
    }
}

// ═══ Generation assignment ═══

function assignGenerations(people: TreeNode[], families: TreeFamily[]): Map<string, number> {
    const gens = new Map<string, number>();
    const familyMap = new Map(families.map(f => [f.handle, f]));

    function setGen(handle: string, gen: number) {
        const current = gens.get(handle);
        if (current !== undefined && current <= gen) return;
        gens.set(handle, gen);
        const person = people.find(p => p.handle === handle);
        if (!person) return;
        for (const famId of person.families) {
            const fam = familyMap.get(famId);
            if (!fam) continue;
            if (fam.fatherHandle && fam.fatherHandle !== handle) setGen(fam.fatherHandle, gen);
            if (fam.motherHandle && fam.motherHandle !== handle) setGen(fam.motherHandle, gen);
            for (const ch of fam.children) setGen(ch, gen + 1);
        }
    }

    const primaryRoots = people.filter(p => p.isPatrilineal && p.parentFamilies.length === 0);
    const fallbackRoots = people.filter(p => p.parentFamilies.length === 0);

    for (const p of primaryRoots) {
        if (!gens.has(p.handle)) setGen(p.handle, 0);
    }
    for (const p of fallbackRoots) {
        if (!gens.has(p.handle)) setGen(p.handle, 0);
    }
    for (const p of people) {
        if (!gens.has(p.handle)) setGen(p.handle, 0);
    }

    return gens;
}

// ═══ Filter functions ═══

export function filterAncestors(handle: string, people: TreeNode[], families: TreeFamily[]) {
    const result = new Set<string>();
    const familyMap = new Map(families.map(f => [f.handle, f]));
    const personMap = new Map(people.map(p => [p.handle, p]));

    function walk(h: string) {
        if (result.has(h)) return;
        result.add(h);
        const person = personMap.get(h);
        if (!person) return;
        for (const pfId of person.parentFamilies) {
            const fam = familyMap.get(pfId);
            if (fam) {
                if (fam.fatherHandle) walk(fam.fatherHandle);
                if (fam.motherHandle) walk(fam.motherHandle);
            }
        }
    }
    walk(handle);

    return {
        filteredPeople: people.filter(p => result.has(p.handle)),
        filteredFamilies: families.filter(f =>
            (f.fatherHandle && result.has(f.fatherHandle)) || (f.motherHandle && result.has(f.motherHandle))
        ),
    };
}

export function filterDescendants(handle: string, people: TreeNode[], families: TreeFamily[]) {
    const result = new Set<string>();
    const familyMap = new Map(families.map(f => [f.handle, f]));
    const personMap = new Map(people.map(p => [p.handle, p]));
    const includedFamilies = new Set<string>();

    function walk(h: string) {
        if (result.has(h)) return;
        result.add(h);
        const person = personMap.get(h);
        if (!person) return;
        for (const fId of person.families) {
            const fam = familyMap.get(fId);
            if (fam) {
                includedFamilies.add(fam.handle);
                if (fam.fatherHandle) result.add(fam.fatherHandle);
                if (fam.motherHandle) result.add(fam.motherHandle);
                for (const ch of fam.children) walk(ch);
            }
        }
    }
    walk(handle);

    return {
        filteredPeople: people.filter(p => result.has(p.handle)),
        filteredFamilies: families.filter(f => includedFamilies.has(f.handle)),
    };
}
