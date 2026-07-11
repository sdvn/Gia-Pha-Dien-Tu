/**
 * Pure utility functions for tree data computations.
 * No React, no side effects — purely functional.
 */

import type {
    TreeNode, TreeFamily, PositionedNode,
    BranchSummary, TreeStats, TreeData,
} from './tree-types';

// ═══ Handle Generation ═══

export function generateNextHandle(existingHandles: string[], prefix: 'P' | 'F'): string {
    const pattern = new RegExp(`^${prefix}(\\d+)$`);
    let maxId = 0;
    for (const handle of existingHandles) {
        const match = handle.match(pattern);
        if (!match) continue;
        const id = parseInt(match[1], 10);
        if (!Number.isNaN(id) && id > maxId) maxId = id;
    }
    return `${prefix}${String(maxId + 1).padStart(3, '0')}`;
}

// ═══ Initials Extraction ═══

export function extractInitials(displayName: string): string {
    const parts = displayName.split(' ');
    if (parts.length >= 2) {
        return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return displayName.slice(0, 2).toUpperCase();
}

// ═══ Branch Summary ═══

export function computeBranchSummary(
    handle: string,
    people: TreeNode[],
    families: TreeFamily[],
): BranchSummary {
    const personMap = new Map(people.map(p => [p.handle, p]));
    const familyMap = new Map(families.map(f => [f.handle, f]));
    const visited = new Set<string>();
    let livingCount = 0;
    let deceasedCount = 0;
    let patrilinealCount = 0;
    let minGen = Infinity;
    let maxGen = -Infinity;

    function walkDescendants(h: string, gen: number) {
        if (visited.has(h)) return;
        visited.add(h);
        const person = personMap.get(h);
        if (!person) return;
        if (gen < minGen) minGen = gen;
        if (gen > maxGen) maxGen = gen;
        if (person.isLiving) livingCount++; else deceasedCount++;
        if (person.isPatrilineal) patrilinealCount++;
        for (const familyId of person.families) {
            const family = familyMap.get(familyId);
            if (!family) continue;
            for (const child of family.children) walkDescendants(child, gen + 1);
        }
    }

    const person = personMap.get(handle);
    if (person) {
        for (const familyId of person.families) {
            const family = familyMap.get(familyId);
            if (!family) continue;
            // Count spouses
            for (const spouseHandle of [family.motherHandle, family.fatherHandle]) {
                if (spouseHandle && spouseHandle !== handle && !visited.has(spouseHandle)) {
                    const spouse = personMap.get(spouseHandle);
                    if (spouse) {
                        visited.add(spouseHandle);
                        if (spouse.isLiving) livingCount++; else deceasedCount++;
                    }
                }
            }
            for (const child of family.children) walkDescendants(child, 1);
        }
    }

    return {
        parentHandle: handle,
        totalDescendants: visited.size,
        generationRange: [
            minGen === Infinity ? 0 : minGen,
            maxGen === -Infinity ? 0 : maxGen,
        ],
        livingCount,
        deceasedCount,
        patrilinealCount,
    };
}

// ═══ Tree Stats ═══

export function computeTreeStats(nodes: PositionedNode[], families: TreeFamily[]): TreeStats {
    const generationCounts = new Map<number, number>();
    let livingCount = 0;
    let deceasedCount = 0;
    let patrilinealCount = 0;
    let nonPatrilinealCount = 0;

    for (const node of nodes) {
        const gen = node.generation + 1;
        generationCounts.set(gen, (generationCounts.get(gen) ?? 0) + 1);
        if (node.node.isLiving) livingCount++; else deceasedCount++;
        if (node.node.isPatrilineal) patrilinealCount++; else nonPatrilinealCount++;
    }

    const perGeneration = Array.from(generationCounts.entries())
        .map(([gen, count]) => ({ gen, count }))
        .sort((a, b) => a.gen - b.gen);

    return {
        total: nodes.length,
        totalFamilies: families.length,
        totalGenerations: perGeneration.length,
        perGeneration,
        livingCount,
        deceasedCount,
        patrilinealCount,
        nonPatrilinealCount,
    };
}

// ═══ Generation Computation ═══

export function computePersonGenerations(people: TreeNode[], families: TreeFamily[]): Map<string, number> {
    const childOfAnyFamily = new Set<string>();
    for (const family of families) {
        for (const child of family.children) childOfAnyFamily.add(child);
    }

    const roots = people.filter(p => p.isPatrilineal && !childOfAnyFamily.has(p.handle));
    const generations = new Map<string, number>();
    const familyMap = new Map(families.map(f => [f.handle, f]));

    const queue: { handle: string; gen: number }[] = roots.map(r => ({ handle: r.handle, gen: 0 }));

    while (queue.length > 0) {
        const { handle, gen } = queue.shift()!;
        if (generations.has(handle)) continue;
        generations.set(handle, gen);

        const person = people.find(p => p.handle === handle);
        if (!person) continue;

        for (const familyId of person.families) {
            const family = familyMap.get(familyId);
            if (!family) continue;
            // Spouse gets same generation
            if (family.fatherHandle && !generations.has(family.fatherHandle)) {
                generations.set(family.fatherHandle, gen);
            }
            if (family.motherHandle && !generations.has(family.motherHandle)) {
                generations.set(family.motherHandle, gen);
            }
            for (const child of family.children) {
                if (!generations.has(child)) {
                    queue.push({ handle: child, gen: gen + 1 });
                }
            }
        }
    }

    return generations;
}

// ═══ Clan Set (patrilineal members) ═══

export function buildClanHandles(treeData: TreeData): Set<string> {
    const result = new Set<string>();
    const familiesByFather = new Map<string, TreeFamily[]>();

    for (const family of treeData.families) {
        if (!family.fatherHandle) continue;
        const list = familiesByFather.get(family.fatherHandle) ?? [];
        list.push(family);
        familiesByFather.set(family.fatherHandle, list);
    }

    const roots = treeData.people.filter(
        p => p.isPatrilineal && (p.parentFamilies?.length ?? 0) === 0
    );
    const queue: string[] = roots.map(r => r.handle);
    roots.forEach(r => result.add(r.handle));

    while (queue.length > 0) {
        const fatherHandle = queue.shift()!;
        const families = familiesByFather.get(fatherHandle) ?? [];
        for (const family of families) {
            for (const child of family.children) {
                if (!result.has(child)) {
                    result.add(child);
                    queue.push(child);
                }
            }
        }
    }

    return result;
}

// ═══ Wife-of-Patrilineal Detection ═══

export function buildWifeOfPatriHandles(treeData: TreeData): Set<string> {
    const peopleMap = new Map(treeData.people.map(p => [p.handle, p]));
    const result = new Set<string>();

    for (const family of treeData.families) {
        if (!family.fatherHandle || !family.motherHandle) continue;
        const father = peopleMap.get(family.fatherHandle);
        if (father?.isPatrilineal) {
            result.add(family.motherHandle);
        }
    }

    return result;
}

// ═══ Descendant Handles ═══

export function getDescendantHandles(handle: string, treeData: TreeData): Set<string> {
    const personMap = new Map(treeData.people.map(p => [p.handle, p]));
    const familyMap = new Map(treeData.families.map(f => [f.handle, f]));
    const result = new Set<string>();

    function walk(h: string) {
        const person = personMap.get(h);
        if (!person) return;
        for (const familyId of person.families) {
            const family = familyMap.get(familyId);
            if (!family) continue;
            // Include spouse
            if (family.motherHandle && family.motherHandle !== h) result.add(family.motherHandle);
            if (family.fatherHandle && family.fatherHandle !== h) result.add(family.fatherHandle);
            for (const child of family.children) {
                result.add(child);
                walk(child);
            }
        }
    }

    walk(handle);
    return result;
}

// ═══ Has Children Check ═══

export function personHasChildren(handle: string, families: TreeFamily[]): boolean {
    return families.some(f =>
        (f.fatherHandle === handle || f.motherHandle === handle) && f.children.length > 0
    );
}
