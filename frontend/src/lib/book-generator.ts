/**
 * Book Generator — Transforms genealogy tree data into a structured book format.
 *
 * Produces chapters by generation, with each patrilineal person getting
 * a full entry showing parents, spouse, and children.
 */

import type { TreeNode, TreeFamily } from './tree-layout';

// ═══ Book Data Types ═══

export interface BookPerson {
    handle: string;
    name: string;
    gender: number;
    birthYear?: number;
    deathYear?: number;
    isLiving: boolean;
    isPatrilineal: boolean;
    generation: number;
    fatherName?: string;
    motherName?: string;
    spouseName?: string;
    spouseYears?: string;
    spouseNote?: string; // "(Ngoại tộc)"
    children: { name: string; years: string; note?: string }[];
    childIndex?: number; // thứ tự con trong gia đình (1, 2, 3...)
}

export interface BookChapter {
    generation: number;
    title: string;         // "ĐỜI THỨ I — THỦY TỔ"
    romanNumeral: string;  // "I", "II", etc.
    members: BookPerson[];
}

export interface BookData {
    familyName: string;
    exportDate: string;
    totalGenerations: number;
    totalMembers: number;
    totalPatrilineal: number;
    chapters: BookChapter[];
    nameIndex: { name: string; generation: number; isPatrilineal: boolean }[];
}

// ═══ Helpers ═══

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
    'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];

const GEN_NAMES: Record<number, string> = {
    0: 'THỦY TỔ',
};

function romanNumeral(n: number): string {
    return ROMAN[n] || `${n + 1}`;
}

function genTitle(gen: number): string {
    const roman = romanNumeral(gen);
    const name = GEN_NAMES[gen] || '';
    return name ? `ĐỜI THỨ ${roman} — ${name}` : `ĐỜI THỨ ${roman}`;
}

function formatYears(birth?: number, death?: number, isLiving?: boolean): string {
    if (!birth) return '—';
    if (death) return `${birth} – ${death}`;
    if (isLiving) return `${birth} – nay`;
    return `${birth}`;
}

function buildClanSet(people: TreeNode[], families: TreeFamily[]): Set<string> {
    const clan = new Set<string>();
    const familiesByFather = new Map<string, TreeFamily[]>();
    for (const f of families) {
        if (!f.fatherHandle) continue;
        const list = familiesByFather.get(f.fatherHandle) ?? [];
        list.push(f);
        familiesByFather.set(f.fatherHandle, list);
    }

    const roots = people.filter(p => p.isPatrilineal && (p.parentFamilies?.length ?? 0) === 0);
    const queue: string[] = roots.map(r => r.handle);
    roots.forEach(r => clan.add(r.handle));

    while (queue.length > 0) {
        const fatherHandle = queue.shift()!;
        const fams = familiesByFather.get(fatherHandle) ?? [];
        for (const fam of fams) {
            for (const ch of fam.children) {
                if (!clan.has(ch)) {
                    clan.add(ch);
                    queue.push(ch);
                }
            }
        }
    }

    return clan;
}

// ═══ Main Generator ═══

export function generateBookData(
    people: TreeNode[],
    families: TreeFamily[],
    familyName: string = 'Lê Huy',
): BookData {
    const personMap = new Map(people.map(p => [p.handle, p]));
    const familyMap = new Map(families.map(f => [f.handle, f]));
    const clanSet = buildClanSet(people, families);

    // ── Step 1: Assign generations via BFS from roots ──
    const generations = new Map<string, number>();
    const childOfFamily = new Set<string>();
    for (const f of families) {
        for (const ch of f.children) childOfFamily.add(ch);
    }

    // Find root persons (not a child of any family)
    const roots = people.filter(p => !childOfFamily.has(p.handle));

    function setGen(handle: string, gen: number) {
        if (generations.has(handle)) return;
        generations.set(handle, gen);
        const person = personMap.get(handle);
        if (!person) return;
        for (const famId of person.families) {
            const fam = familyMap.get(famId);
            if (!fam) continue;
            // Spouse gets same generation
            if (fam.fatherHandle && fam.fatherHandle !== handle) {
                if (!generations.has(fam.fatherHandle)) generations.set(fam.fatherHandle, gen);
            }
            if (fam.motherHandle && fam.motherHandle !== handle) {
                if (!generations.has(fam.motherHandle)) generations.set(fam.motherHandle, gen);
            }
            // Children get gen+1
            for (const ch of fam.children) setGen(ch, gen + 1);
        }
    }

    for (const r of roots) {
        setGen(r.handle, 0);
    }
    // Catch any unassigned
    for (const p of people) {
        if (!generations.has(p.handle)) generations.set(p.handle, 0);
    }

    // ── Step 2: Build person entries ──
    const bookPersons: BookPerson[] = [];

    // Group by generation
    const genGroups = new Map<number, TreeNode[]>();
    for (const p of people) {
        const gen = generations.get(p.handle) ?? 0;
        if (!genGroups.has(gen)) genGroups.set(gen, []);
        genGroups.get(gen)!.push(p);
    }

    // Only include clan members under strict patrilineal rule.
    for (const p of people) {
        if (!clanSet.has(p.handle)) continue;

        const gen = generations.get(p.handle) ?? 0;

        // Find parent info
        let fatherName: string | undefined;
        let motherName: string | undefined;
        for (const pfId of p.parentFamilies) {
            const pf = familyMap.get(pfId);
            if (pf) {
                if (pf.fatherHandle) {
                    const father = personMap.get(pf.fatherHandle);
                    if (father) fatherName = father.displayName;
                }
                if (pf.motherHandle) {
                    const mother = personMap.get(pf.motherHandle);
                    if (mother) motherName = mother.displayName;
                }
            }
        }

        // Find spouse and children from families where this person is a parent
        const spouseDisplay: string[] = [];
        const children: BookPerson['children'] = [];

        for (const famId of p.families) {
            const fam = familyMap.get(famId);
            if (!fam) continue;

            // Determine spouse
            const spouseHandle = fam.fatherHandle === p.handle ? fam.motherHandle : fam.fatherHandle;
            if (spouseHandle) {
                const spouse = personMap.get(spouseHandle);
                if (spouse) {
                    const spouseYears = formatYears(spouse.birthYear, spouse.deathYear, spouse.isLiving);
                    const spouseIsClan = clanSet.has(spouse.handle);
                    spouseDisplay.push(
                        `${spouse.displayName}${spouseYears ? ` (${spouseYears})` : ''}${spouseIsClan ? '' : ' [Ngoại tộc]'}`
                    );
                }
            }

            // Children
            for (let i = 0; i < fam.children.length; i++) {
                const childHandle = fam.children[i];
                const child = personMap.get(childHandle);
                if (child) {
                    const childIsClan = clanSet.has(child.handle);
                    children.push({
                        name: child.displayName,
                        years: formatYears(child.birthYear, child.deathYear, child.isLiving),
                        note: !childIsClan ? 'Ngoại tộc' : undefined,
                    });
                }
            }
        }

        // Find child index within parent family
        let childIndex: number | undefined;
        if (p.parentFamilies.length > 0) {
            const pf = familyMap.get(p.parentFamilies[0]);
            if (pf) {
                const idx = pf.children.indexOf(p.handle);
                if (idx >= 0) childIndex = idx + 1;
            }
        }

        bookPersons.push({
            handle: p.handle,
            name: p.displayName,
            gender: p.gender,
            birthYear: p.birthYear,
            deathYear: p.deathYear,
            isLiving: p.isLiving,
            isPatrilineal: p.isPatrilineal,
            generation: gen,
            fatherName,
            motherName,
            spouseName: spouseDisplay.length > 0 ? spouseDisplay.join('; ') : undefined,
            spouseYears: undefined,
            spouseNote: undefined,
            children,
            childIndex,
        });
    }

    // ── Step 3: Build chapters ──
    const maxGen = Math.max(...Array.from(generations.values()));
    const chapters: BookChapter[] = [];

    for (let g = 0; g <= maxGen; g++) {
        const members = bookPersons
            .filter(bp => bp.generation === g)
            .sort((a, b) => (a.childIndex ?? 99) - (b.childIndex ?? 99));

        if (members.length === 0) continue;

        chapters.push({
            generation: g,
            title: genTitle(g),
            romanNumeral: romanNumeral(g),
            members,
        });
    }

    return {
        familyName,
        exportDate: new Date().toLocaleDateString('vi-VN', {
            year: 'numeric', month: 'long', day: 'numeric',
        }),
        totalGenerations: maxGen + 1,
        totalMembers: people.length,
        totalPatrilineal: clanSet.size,
        chapters,
        nameIndex: people
            .map(p => ({
                name: p.displayName,
                generation: generations.get(p.handle) ?? 0,
                isPatrilineal: clanSet.has(p.handle),
            }))
            .sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    };
}
