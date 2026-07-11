/**
 * Supabase data layer for the genealogy tree
 * Replaces localStorage-based persistence with Supabase PostgreSQL
 */
import { supabase } from './supabase';
import type { TreeNode, TreeFamily } from './tree-layout';

export type { TreeNode, TreeFamily };

// ── Convert snake_case DB rows to camelCase ──

function dbRowToTreeNode(row: Record<string, unknown>): TreeNode {
    return {
        handle: row.handle as string,
        displayName: row.display_name as string,
        gender: row.gender as number,
        birthYear: row.birth_year as number | undefined,
        deathYear: row.death_year as number | undefined,
        generation: row.generation as number,
        isLiving: row.is_living as boolean,
        isPrivacyFiltered: row.is_privacy_filtered as boolean,
        isPatrilineal: row.is_patrilineal as boolean,
        families: (row.families as string[]) || [],
        parentFamilies: (row.parent_families as string[]) || [],
    };
}

function dbRowToTreeFamily(row: Record<string, unknown>): TreeFamily {
    return {
        handle: row.handle as string,
        fatherHandle: row.father_handle as string | undefined,
        motherHandle: row.mother_handle as string | undefined,
        children: (row.children as string[]) || [],
    };
}

// ── Read operations ──

/** Fetch all people from Supabase */
export async function fetchPeople(): Promise<TreeNode[]> {
    const { data, error } = await supabase
        .from('people')
        .select('handle, display_name, gender, birth_year, death_year, generation, is_living, is_privacy_filtered, is_patrilineal, families, parent_families')
        .order('generation')
        .order('handle');

    if (error) {
        console.error('Failed to fetch people:', error.message);
        return [];
    }
    return (data || []).map(dbRowToTreeNode);
}

/** Fetch all families from Supabase */
export async function fetchFamilies(): Promise<TreeFamily[]> {
    const { data, error } = await supabase
        .from('families')
        .select('handle, father_handle, mother_handle, children')
        .order('handle');

    if (error) {
        console.error('Failed to fetch families:', error.message);
        return [];
    }

    const legacyFamilies = (data || []).map(dbRowToTreeFamily);
    const [{ data: parents, error: parentError }, { data: children, error: childError }] = await Promise.all([
        supabase.from('family_parents').select('family_handle, person_handle, parent_role'),
        supabase.from('family_children').select('family_handle, person_handle, child_order').order('child_order'),
    ]);

    // Keep compatibility with databases before the normalized migration.
    if (parentError || childError || !parents || !children) return legacyFamilies;

    const parentMap = new Map<string, { fatherHandle?: string; motherHandle?: string }>();
    for (const row of parents as Array<{ family_handle: string; person_handle: string; parent_role: string }>) {
        const entry = parentMap.get(row.family_handle) ?? {};
        if (row.parent_role === 'father') entry.fatherHandle = row.person_handle;
        if (row.parent_role === 'mother') entry.motherHandle = row.person_handle;
        parentMap.set(row.family_handle, entry);
    }
    const childMap = new Map<string, string[]>();
    for (const row of children as Array<{ family_handle: string; person_handle: string }>) {
        const list = childMap.get(row.family_handle) ?? [];
        list.push(row.person_handle);
        childMap.set(row.family_handle, list);
    }
    return legacyFamilies.map(family => {
        const normalizedParents = parentMap.get(family.handle);
        return {
            ...family,
            fatherHandle: normalizedParents?.fatherHandle,
            motherHandle: normalizedParents?.motherHandle,
            children: childMap.get(family.handle) ?? [],
        };
    });
}

/** Fetch both people and families in parallel */
export async function fetchTreeData(): Promise<{ people: TreeNode[]; families: TreeFamily[] }> {
    const [people, families] = await Promise.all([fetchPeople(), fetchFamilies()]);
    return { people, families };
}

// ── Write operations (editor mode) ──

/** Update children order for a family */
export async function updateFamilyChildren(
    familyHandle: string,
    newChildrenOrder: string[]
): Promise<void> {
    const { error } = await supabase
        .from('families')
        .update({ children: newChildrenOrder })
        .eq('handle', familyHandle);

    if (error) console.error('Failed to update family children:', error.message);
}

/** Move a child from one family to another */
export async function moveChildToFamily(
    childHandle: string,
    fromFamilyHandle: string,
    toFamilyHandle: string
): Promise<void> {
    const { error: rpcError } = await supabase.rpc('move_child_transaction', {
        p_child_handle: childHandle,
        p_from_family_handle: fromFamilyHandle,
        p_to_family_handle: toFamilyHandle,
    });
    if (!rpcError) return;

    throw new Error(`Transactional move_child RPC failed: ${rpcError.message}`);
}

/** Remove a child from a family */
export async function removeChildFromFamily(
    childHandle: string,
    familyHandle: string,
    currentFamilies: TreeFamily[]
): Promise<void> {
    const fam = currentFamilies.find(f => f.handle === familyHandle);
    const updates: Promise<unknown>[] = [];

    if (fam) {
        updates.push(
            updateFamilyChildren(familyHandle, fam.children.filter(ch => ch !== childHandle))
        );
    }

    // Also update people.parent_families on the child
    const { data: personData } = await supabase
        .from('people')
        .select('parent_families')
        .eq('handle', childHandle)
        .single();

    if (personData) {
        const currentPF = (personData.parent_families as string[]) || [];
        const newPF = currentPF.filter(pf => pf !== familyHandle);
        updates.push(
            (async () => { await supabase.from('people').update({ parent_families: newPF, updated_at: new Date().toISOString() }).eq('handle', childHandle); })()
        );
    }

    await Promise.all(updates);
}

export async function removeChildTransaction(childHandle: string, familyHandle: string): Promise<{ error: string | null }> {
    const { error } = await supabase.rpc('remove_child_transaction', {
        p_child_handle: childHandle, p_family_handle: familyHandle,
    });
    return { error: error?.message ?? null };
}

/** Update a person's isLiving status */
export async function updatePersonLiving(
    handle: string,
    isLiving: boolean
): Promise<void> {
    const { error } = await supabase
        .from('people')
        .update({ is_living: isLiving })
        .eq('handle', handle);

    if (error) console.error('Failed to update person living status:', error.message);
}

/** Update a person's editable fields */
export async function updatePerson(
    handle: string,
    fields: {
        displayName?: string;
        birthYear?: number | null;
        deathYear?: number | null;
        isLiving?: boolean;
        phone?: string | null;
        email?: string | null;
        currentAddress?: string | null;
        hometown?: string | null;
        occupation?: string | null;
        education?: string | null;
        notes?: string | null;
    }
): Promise<void> {
    // Convert camelCase → snake_case for DB
    const dbFields: Record<string, unknown> = {};
    if (fields.displayName !== undefined) dbFields.display_name = fields.displayName;
    if (fields.birthYear !== undefined) dbFields.birth_year = fields.birthYear;
    if (fields.deathYear !== undefined) dbFields.death_year = fields.deathYear;
    if (fields.isLiving !== undefined) dbFields.is_living = fields.isLiving;
    if (fields.phone !== undefined) dbFields.phone = fields.phone;
    if (fields.email !== undefined) dbFields.email = fields.email;
    if (fields.currentAddress !== undefined) dbFields.current_address = fields.currentAddress;
    if (fields.hometown !== undefined) dbFields.hometown = fields.hometown;
    if (fields.occupation !== undefined) dbFields.occupation = fields.occupation;
    if (fields.education !== undefined) dbFields.education = fields.education;
    if (fields.notes !== undefined) dbFields.notes = fields.notes;
    dbFields.updated_at = new Date().toISOString();

    const { error } = await supabase
        .from('people')
        .update(dbFields)
        .eq('handle', handle);

    if (error) console.error('Failed to update person:', error.message);
}

export async function updatePersonTransaction(handle: string, fields: {
    displayName?: string; birthYear?: number | null; deathYear?: number | null; isLiving?: boolean;
}): Promise<{ error: string | null }> {
    const { error } = await supabase.rpc('update_person_transaction', {
        p_handle: handle, p_display_name: fields.displayName ?? null,
        p_birth_year: fields.birthYear ?? null, p_death_year: fields.deathYear ?? null,
        p_is_living: fields.isLiving ?? null,
        p_update_birth_year: Object.prototype.hasOwnProperty.call(fields, 'birthYear'),
        p_update_death_year: Object.prototype.hasOwnProperty.call(fields, 'deathYear'),
    });
    return { error: error?.message ?? null };
}

export async function reorderChildrenTransaction(familyHandle: string, children: string[]): Promise<{ error: string | null }> {
    const { error } = await supabase.rpc('reorder_children_transaction', {
        p_family_handle: familyHandle, p_children: children,
    });
    return { error: error?.message ?? null };
}

/** Add a new person to the tree */
export async function addPerson(person: {
    handle: string;
    displayName: string;
    gender: number;
    generation: number;
    birthYear?: number | null;
    deathYear?: number | null;
    isLiving?: boolean;
    isPatrilineal?: boolean;
    families?: string[];
    parentFamilies?: string[];
}): Promise<{ error: string | null }> {
    const { error } = await supabase
        .from('people')
        .insert({
            handle: person.handle,
            display_name: person.displayName,
            gender: person.gender,
            generation: person.generation,
            birth_year: person.birthYear || null,
            death_year: person.deathYear || null,
            is_living: person.isLiving ?? true,
            is_privacy_filtered: false,
            is_patrilineal: person.isPatrilineal ?? (person.gender === 1),
            families: person.families || [],
            parent_families: person.parentFamilies || [],
        });

    if (error) {
        console.error('Failed to add person:', error.message);
        return { error: error.message };
    }
    return { error: null };
}

export async function addChildTransaction(input: {
    handle: string; displayName: string; gender: number; generation: number;
    birthYear?: number | null; isPatrilineal: boolean; familyHandle: string;
}): Promise<{ error: string | null }> {
    const { error } = await supabase.rpc('add_child_transaction', {
        p_child_handle: input.handle, p_display_name: input.displayName,
        p_gender: input.gender, p_generation: input.generation,
        p_birth_year: input.birthYear ?? null, p_is_patrilineal: input.isPatrilineal,
        p_family_handle: input.familyHandle,
    });
    return { error: error?.message ?? null };
}

export async function addSpouseTransaction(input: {
    spouseHandle: string; spouseName: string; spouseGender: number;
    generation: number; birthYear?: number | null; targetHandle: string; familyHandle: string;
}): Promise<{ error: string | null }> {
    const { error } = await supabase.rpc('add_spouse_transaction', {
        p_spouse_handle: input.spouseHandle, p_spouse_name: input.spouseName,
        p_spouse_gender: input.spouseGender, p_generation: input.generation,
        p_birth_year: input.birthYear ?? null, p_target_handle: input.targetHandle,
        p_family_handle: input.familyHandle,
    });
    return { error: error?.message ?? null };
}

/** Delete a person from the tree */
export async function deletePerson(handle: string): Promise<{ error: string | null }> {
    const { error } = await supabase
        .from('people')
        .delete()
        .eq('handle', handle);

    if (error) {
        console.error('Failed to delete person:', error.message);
        return { error: error.message };
    }
    return { error: null };
}

/** Delete a person and clean family links first (admin editor flow) */
export async function deletePersonCascade(
    handle: string
): Promise<{ error: string | null }> {
    const { error: rpcError } = await supabase.rpc('delete_person_transaction', {
        p_handle: handle,
    });
    if (!rpcError) return { error: null };
    return { error: rpcError.message };
}

/** Add a new family */
export async function addFamily(family: {
    handle: string;
    fatherHandle?: string;
    motherHandle?: string;
    children?: string[];
}): Promise<{ error: string | null }> {
    const { error } = await supabase
        .from('families')
        .insert({
            handle: family.handle,
            father_handle: family.fatherHandle || null,
            mother_handle: family.motherHandle || null,
            children: family.children || [],
        });

    if (error) {
        console.error('Failed to add family:', error.message);
        return { error: error.message };
    }
    return { error: null };
}

/** Append a family handle to a person.families array (if not already present) */
export async function appendPersonFamily(handle: string, familyHandle: string): Promise<void> {
    const { data, error } = await supabase
        .from('people')
        .select('families')
        .eq('handle', handle)
        .single();

    if (error || !data) {
        console.error('Failed to load person families:', error?.message);
        return;
    }

    const current = (data.families as string[]) || [];
    if (current.includes(familyHandle)) return;

    const { error: updateError } = await supabase
        .from('people')
        .update({
            families: [...current, familyHandle],
            updated_at: new Date().toISOString(),
        })
        .eq('handle', handle);

    if (updateError) {
        console.error('Failed to append person family:', updateError.message);
    }
}
