/**
 * EditorPanel — Admin sidebar for editing tree data.
 * Handles: editing person fields, adding spouse/child, reordering children,
 * changing parent, and deleting persons.
 */

'use client';

import { useState, useEffect, useRef } from 'react';
import {
    Pencil, RotateCcw, X, Save, Trash2,
    ArrowUp, ArrowDown, GripVertical,
} from 'lucide-react';
import type { TreeNode, TreeFamily, TreeData } from '../tree-types';

// ═══ Props ═══

export interface EditorPanelProps {
    selectedCard: string | null;
    canDeletePerson: boolean;
    treeData: TreeData | null;
    onReorderChildren: (familyHandle: string, newOrder: string[]) => void;
    onMoveChild: (childHandle: string, fromFamily: string, toFamily: string) => void;
    onRemoveChild: (childHandle: string, familyHandle: string) => void;
    onToggleLiving: (handle: string, isLiving: boolean) => void;
    onUpdatePerson: (handle: string, fields: Record<string, unknown>) => Promise<{ error: string | null }>;
    onAddWife: (fatherHandle: string, wifeName: string, wifeBirthYear?: number) => Promise<{ error: string | null }>;
    onAddHusband: (wifeHandle: string, husbandName: string, husbandBirthYear?: number) => Promise<{ error: string | null }>;
    onAddChild: (familyHandle: string, childName: string, childGender: number, childBirthYear?: number) => Promise<{ error: string | null }>;
    onDeletePerson: (handle: string) => Promise<{ error: string | null }>;
    onReset: () => void;
    onClose: () => void;
}

// ═══ Component ═══

export function EditorPanel({
    selectedCard, canDeletePerson, treeData,
    onReorderChildren, onMoveChild, onRemoveChild,
    onToggleLiving, onUpdatePerson,
    onAddWife, onAddHusband, onAddChild,
    onDeletePerson, onReset, onClose,
}: EditorPanelProps) {
    // ── Edit fields ──
    const [editName, setEditName] = useState('');
    const [editBirthYear, setEditBirthYear] = useState('');
    const [editDeathYear, setEditDeathYear] = useState('');
    const [dirty, setDirty] = useState(false);
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState('');

    // ── Parent search ──
    const [parentSearch, setParentSearch] = useState('');
    const [showParentDropdown, setShowParentDropdown] = useState(false);
    const parentSearchRef = useRef<HTMLDivElement>(null);

    // ── Add wife ──
    const [wifeName, setWifeName] = useState('');
    const [wifeBirthYear, setWifeBirthYear] = useState('');
    const [addingWife, setAddingWife] = useState(false);
    const [addWifeError, setAddWifeError] = useState('');

    // ── Add husband ──
    const [husbandName, setHusbandName] = useState('');
    const [husbandBirthYear, setHusbandBirthYear] = useState('');
    const [addingHusband, setAddingHusband] = useState(false);
    const [addHusbandError, setAddHusbandError] = useState('');

    // ── Add child ──
    const [childName, setChildName] = useState('');
    const [childBirthYear, setChildBirthYear] = useState('');
    const [childGender, setChildGender] = useState(1);
    const [childFamilyHandle, setChildFamilyHandle] = useState('');
    const [addingChild, setAddingChild] = useState(false);
    const [addChildError, setAddChildError] = useState('');

    // ── Delete ──
    const [deletingPerson, setDeletingPerson] = useState(false);

    if (!treeData) return null;

    const person = selectedCard ? treeData.people.find(p => p.handle === selectedCard) : null;

    // ── Sync state when selection changes ──
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => {
        if (person) {
            setEditName(person.displayName || '');
            setEditBirthYear(person.birthYear?.toString() || '');
            setEditDeathYear(person.deathYear?.toString() || '');
            setDirty(false);
            setSaveError('');
            setParentSearch('');
            setShowParentDropdown(false);
            setWifeName(''); setWifeBirthYear(''); setAddWifeError('');
            setHusbandName(''); setHusbandBirthYear(''); setAddHusbandError('');
            setChildName(''); setChildBirthYear(''); setChildGender(1); setAddChildError('');
            setDeletingPerson(false);
        }
    }, [person?.handle]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Close dropdown on outside click ──
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => {
        const handleClickOutside = (e: MouseEvent) => {
            if (parentSearchRef.current && !parentSearchRef.current.contains(e.target as Node)) {
                setShowParentDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // ── Derived data ──
    const parentFamily = person
        ? treeData.families.find(f => f.fatherHandle === person.handle || f.motherHandle === person.handle)
        : null;
    const motherFamilies = person ? treeData.families.filter(f => f.motherHandle === person.handle) : [];
    const isClanByFather = !!(person && (
        (person.isPatrilineal && (person.parentFamilies?.length ?? 0) === 0) ||
        person.parentFamilies.some(pfId => {
            const pf = treeData.families.find(f => f.handle === pfId);
            if (!pf?.fatherHandle) return false;
            const father = treeData.people.find(p => p.handle === pf.fatherHandle);
            return !!father?.isPatrilineal;
        })
    ));
    const canAddHusband = !!(person && person.gender === 2 && isClanByFather);
    const childOfFamily = person
        ? treeData.families.find(f => f.children.includes(person.handle))
        : null;
    const fatherPerson = childOfFamily?.fatherHandle
        ? treeData.people.find(p => p.handle === childOfFamily.fatherHandle)
        : null;
    const motherPerson = childOfFamily?.motherHandle
        ? treeData.people.find(p => p.handle === childOfFamily.motherHandle)
        : null;
    const parentPerson = fatherPerson ?? motherPerson;
    const children = parentFamily
        ? parentFamily.children.map(ch => treeData.people.find(p => p.handle === ch)).filter(Boolean) as TreeNode[]
        : [];
    const allParentFamilies = treeData.families.filter(f => f.fatherHandle || f.motherHandle);
    const parentFamiliesWithLabels = allParentFamilies.map(f => {
        const father = treeData.people.find(p => p.handle === f.fatherHandle);
        return { ...f, label: father?.displayName ?? f.handle, gen: father?.generation ?? '' };
    });
    const filteredParentFamilies = parentSearch.trim()
        ? parentFamiliesWithLabels.filter(f =>
            f.label.toLowerCase().includes(parentSearch.toLowerCase()) ||
            f.handle.toLowerCase().includes(parentSearch.toLowerCase())
        )
        : parentFamiliesWithLabels;

    // ── Default child family ──
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useEffect(() => {
        if (motherFamilies.length > 0) {
            setChildFamilyHandle(motherFamilies[0].handle);
        } else {
            setChildFamilyHandle('');
        }
    }, [person?.handle, motherFamilies[0]?.handle]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Handlers ──
    const handleSave = async () => {
        if (!person || !dirty) return;
        setSaving(true);
        setSaveError('');
        const fields: Record<string, unknown> = {};
        if (editName !== person.displayName) fields.displayName = editName;
        const newBirth = editBirthYear ? parseInt(editBirthYear) : null;
        if (newBirth !== (person.birthYear ?? null)) fields.birthYear = newBirth;
        const newDeath = editDeathYear ? parseInt(editDeathYear) : null;
        if (newDeath !== (person.deathYear ?? null)) fields.deathYear = newDeath;
        if (Object.keys(fields).length > 0) {
            const result = await onUpdatePerson(person.handle, fields);
            if (result.error) {
                setSaveError(result.error);
                setSaving(false);
                return;
            }
        }
        setDirty(false);
        setSaving(false);
    };

    const parseOptionalYear = (value: string): number | undefined => {
        if (!value.trim()) return undefined;
        const parsed = parseInt(value, 10);
        return Number.isNaN(parsed) ? undefined : parsed;
    };

    const handleAddWife = async () => {
        if (!person) return;
        const name = wifeName.trim();
        if (!name) { setAddWifeError('Nhập tên người vợ.'); return; }
        setAddingWife(true); setAddWifeError('');
        const result = await onAddWife(person.handle, name, parseOptionalYear(wifeBirthYear));
        if (result.error) { setAddWifeError(result.error); } else { setWifeName(''); setWifeBirthYear(''); }
        setAddingWife(false);
    };

    const handleAddHusband = async () => {
        if (!person) return;
        const name = husbandName.trim();
        if (!name) { setAddHusbandError('Nhập tên người chồng.'); return; }
        setAddingHusband(true); setAddHusbandError('');
        const result = await onAddHusband(person.handle, name, parseOptionalYear(husbandBirthYear));
        if (result.error) { setAddHusbandError(result.error); } else { setHusbandName(''); setHusbandBirthYear(''); }
        setAddingHusband(false);
    };

    const handleAddChild = async () => {
        const name = childName.trim();
        if (!person || !name) { setAddChildError('Nhập tên người con.'); return; }
        const familyHandle = childFamilyHandle || motherFamilies[0]?.handle || '';
        if (!familyHandle) { setAddChildError('Không tìm thấy gia đình để thêm con.'); return; }
        setAddingChild(true); setAddChildError('');
        const result = await onAddChild(familyHandle, name, childGender, parseOptionalYear(childBirthYear));
        if (result.error) { setAddChildError(result.error); } else { setChildName(''); setChildBirthYear(''); setChildGender(1); }
        setAddingChild(false);
    };

    const handleDeletePerson = async () => {
        if (!person || !canDeletePerson) return;
        const confirmed = confirm(`Xoá "${person.displayName}" khỏi gia phả? Hành động này không thể hoàn tác.`);
        if (!confirmed) return;
        setDeletingPerson(true);
        const result = await onDeletePerson(person.handle);
        setDeletingPerson(false);
        if (result.error) alert(`Không thể xoá người này: ${result.error}`);
    };

    // ═══ Render ═══
    return (
        <div className="w-72 bg-background border-l flex flex-col overflow-hidden flex-shrink-0">
            {/* Header */}
            <div className="flex items-center justify-between px-3 py-2 border-b bg-blue-50">
                <div className="flex items-center gap-2">
                    <Pencil className="h-4 w-4 text-blue-600" />
                    <span className="text-sm font-semibold text-blue-800">Chỉnh sửa</span>
                </div>
                <div className="flex gap-1">
                    <button onClick={onReset} title="Khôi phục gốc" className="p-1 rounded hover:bg-blue-100 text-blue-600">
                        <RotateCcw className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={onClose} className="p-1 rounded hover:bg-blue-100 text-blue-600">
                        <X className="h-3.5 w-3.5" />
                    </button>
                </div>
            </div>

            {!person ? (
                <div className="flex-1 flex items-center justify-center p-4">
                    <p className="text-sm text-muted-foreground text-center">
                        Nhấn vào một card trên cây để chọn và chỉnh sửa
                    </p>
                </div>
            ) : (
                <div className="flex-1 overflow-y-auto">
                    {/* Editable person info */}
                    <div className="p-3 border-b space-y-2">
                        <p className="text-xs text-muted-foreground">Đời {person.generation ?? '?'} · {person.handle}</p>
                        {parentPerson && (
                            <p className="text-xs text-muted-foreground">
                                Cha: <span className="font-medium text-foreground">{parentPerson.displayName}</span>
                            </p>
                        )}
                        <div>
                            <label className="text-xs text-muted-foreground">Họ tên</label>
                            <input className="w-full border rounded px-2 py-1 text-sm bg-background" value={editName}
                                onChange={e => { setEditName(e.target.value); setDirty(true); }} />
                        </div>
                        <div className="flex gap-2">
                            <div className="flex-1">
                                <label className="text-xs text-muted-foreground">Năm sinh</label>
                                <input type="number" className="w-full border rounded px-2 py-1 text-sm bg-background" value={editBirthYear}
                                    onChange={e => { setEditBirthYear(e.target.value); setDirty(true); }} placeholder="—" />
                            </div>
                            <div className="flex-1">
                                <label className="text-xs text-muted-foreground">Năm mất</label>
                                <input type="number" className="w-full border rounded px-2 py-1 text-sm bg-background" value={editDeathYear}
                                    onChange={e => { setEditDeathYear(e.target.value); setDirty(true); }} placeholder="—" />
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">Trạng thái:</span>
                            <button
                                className={`text-xs px-2 py-0.5 rounded-full font-medium transition-colors ${person.isLiving
                                    ? 'bg-green-100 text-green-700 hover:bg-green-200'
                                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                                onClick={() => onToggleLiving(person.handle, !person.isLiving)}
                            >
                                {person.isLiving ? '● Còn sống' : '○ Đã mất'}
                            </button>
                        </div>
                        {dirty && (
                            <button
                                className="w-full flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                                onClick={handleSave} disabled={saving}
                            >
                                <Save className="h-3.5 w-3.5" />{saving ? 'Đang lưu...' : 'Lưu thay đổi → Supabase'}
                            </button>
                        )}
                        {saveError && <p className="text-xs text-red-600" role="alert">Không thể lưu: {saveError}</p>}
                        {canDeletePerson && (
                            <button
                                className="w-full flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-60"
                                onClick={handleDeletePerson} disabled={deletingPerson}
                            >
                                <Trash2 className="h-3.5 w-3.5" />{deletingPerson ? 'Đang xoá...' : 'Xoá người này'}
                            </button>
                        )}
                    </div>

                    {/* Add wife section */}
                    {person.gender === 1 && person.isPatrilineal && (
                        <AddSpouseSection
                            label="Thêm vợ tiếp theo"
                            name={wifeName} onNameChange={setWifeName}
                            birthYear={wifeBirthYear} onBirthYearChange={setWifeBirthYear}
                            error={addWifeError} loading={addingWife}
                            buttonLabel="Thêm vợ mới"
                            placeholder="Họ tên vợ"
                            onSubmit={handleAddWife}
                        />
                    )}

                    {/* Add husband section */}
                    {canAddHusband && (
                        <AddSpouseSection
                            label="Thêm chồng"
                            name={husbandName} onNameChange={setHusbandName}
                            birthYear={husbandBirthYear} onBirthYearChange={setHusbandBirthYear}
                            error={addHusbandError} loading={addingHusband}
                            buttonLabel="Thêm chồng"
                            placeholder="Họ tên chồng"
                            onSubmit={handleAddHusband}
                        />
                    )}

                    {/* Add child section */}
                    {person.gender === 2 && motherFamilies.length > 0 && (
                        <div className="p-3 border-b space-y-2">
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Thêm con</p>
                            {motherFamilies.length > 1 && (
                                <select className="w-full border rounded px-2 py-1 text-sm bg-background"
                                    value={childFamilyHandle} onChange={e => setChildFamilyHandle(e.target.value)}>
                                    {motherFamilies.map(f => {
                                        const father = treeData.people.find(p => p.handle === f.fatherHandle);
                                        return (
                                            <option key={f.handle} value={f.handle}>
                                                {father ? `Gia đình với ${father.displayName}` : f.handle}
                                            </option>
                                        );
                                    })}
                                </select>
                            )}
                            <input className="w-full border rounded px-2 py-1 text-sm bg-background"
                                value={childName} onChange={e => setChildName(e.target.value)} placeholder="Họ tên con" />
                            <div className="flex gap-2">
                                <select className="flex-1 border rounded px-2 py-1 text-sm bg-background"
                                    value={childGender} onChange={e => setChildGender(parseInt(e.target.value, 10))}>
                                    <option value={1}>Nam</option>
                                    <option value={2}>Nữ</option>
                                </select>
                                <input type="number" className="flex-1 border rounded px-2 py-1 text-sm bg-background"
                                    value={childBirthYear} onChange={e => setChildBirthYear(e.target.value)} placeholder="Năm sinh" />
                            </div>
                            {addChildError && <p className="text-[11px] text-red-500">{addChildError}</p>}
                            <button
                                className="w-full flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-emerald-600 text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
                                onClick={handleAddChild} disabled={addingChild}
                            >
                                {addingChild ? 'Đang thêm...' : 'Thêm con mới'}
                            </button>
                        </div>
                    )}

                    {/* Children reorder */}
                    {parentFamily && children.length > 0 && (
                        <ChildrenReorderSection
                            parentFamily={parentFamily}
                            childNodes={children}
                            onReorderChildren={onReorderChildren}
                            onRemoveChild={onRemoveChild}
                        />
                    )}

                    {/* Change parent */}
                    {childOfFamily && person && (
                        <ChangeParentSection
                            ref={parentSearchRef}
                            personHandle={person.handle}
                            currentFamilyHandle={childOfFamily.handle}
                            currentParentName={fatherPerson?.displayName ?? parentPerson?.displayName ?? childOfFamily.handle}
                            parentSearch={parentSearch}
                            showDropdown={showParentDropdown}
                            filteredFamilies={filteredParentFamilies}
                            onSearchChange={(v) => { setParentSearch(v); setShowParentDropdown(true); }}
                            onFocus={() => setShowParentDropdown(true)}
                            onSelect={(familyHandle) => {
                                if (familyHandle !== childOfFamily.handle) {
                                    onMoveChild(person.handle, childOfFamily.handle, familyHandle);
                                }
                                setShowParentDropdown(false);
                                setParentSearch('');
                            }}
                        />
                    )}
                </div>
            )}
        </div>
    );
}

// ═══ Reusable Sub-components ═══

function AddSpouseSection({ label, name, onNameChange, birthYear, onBirthYearChange, error, loading, buttonLabel, placeholder, onSubmit }: {
    label: string;
    name: string; onNameChange: (v: string) => void;
    birthYear: string; onBirthYearChange: (v: string) => void;
    error: string; loading: boolean;
    buttonLabel: string; placeholder: string;
    onSubmit: () => void;
}) {
    return (
        <div className="p-3 border-b space-y-2">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{label}</p>
            <input className="w-full border rounded px-2 py-1 text-sm bg-background"
                value={name} onChange={e => onNameChange(e.target.value)} placeholder={placeholder} />
            <input type="number" className="w-full border rounded px-2 py-1 text-sm bg-background"
                value={birthYear} onChange={e => onBirthYearChange(e.target.value)} placeholder="Năm sinh (tuỳ chọn)" />
            {error && <p className="text-[11px] text-red-500">{error}</p>}
            <button
                className="w-full flex items-center justify-center gap-1 px-3 py-1.5 text-xs font-medium rounded bg-emerald-600 text-white hover:bg-emerald-700 transition-colors disabled:opacity-60"
                onClick={onSubmit} disabled={loading}
            >
                {loading ? 'Đang thêm...' : buttonLabel}
            </button>
        </div>
    );
}

function ChildrenReorderSection({ parentFamily, childNodes, onReorderChildren, onRemoveChild }: {
    parentFamily: TreeFamily;
    childNodes: TreeNode[];
    onReorderChildren: (familyHandle: string, newOrder: string[]) => void;
    onRemoveChild: (childHandle: string, familyHandle: string) => void;
}) {
    return (
        <div className="p-3 border-b">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">
                Con ({childNodes.length})
            </p>
            <div className="space-y-1">
                {childNodes.map((child, idx) => (
                    <div key={child.handle} className="flex items-center gap-1 group">
                        <GripVertical className="h-3 w-3 text-muted-foreground/40" />
                        <span className="flex-1 text-xs truncate">{child.displayName}</span>
                        <div className="flex gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                            {idx > 0 && (
                                <button className="p-0.5 rounded hover:bg-muted" title="Lên"
                                    onClick={() => {
                                        const newOrder = [...parentFamily.children];
                                        [newOrder[idx - 1], newOrder[idx]] = [newOrder[idx], newOrder[idx - 1]];
                                        onReorderChildren(parentFamily.handle, newOrder);
                                    }}>
                                    <ArrowUp className="h-3 w-3" />
                                </button>
                            )}
                            {idx < childNodes.length - 1 && (
                                <button className="p-0.5 rounded hover:bg-muted" title="Xuống"
                                    onClick={() => {
                                        const newOrder = [...parentFamily.children];
                                        [newOrder[idx], newOrder[idx + 1]] = [newOrder[idx + 1], newOrder[idx]];
                                        onReorderChildren(parentFamily.handle, newOrder);
                                    }}>
                                    <ArrowDown className="h-3 w-3" />
                                </button>
                            )}
                            <button className="p-0.5 rounded hover:bg-red-100 text-red-500" title="Xóa liên kết"
                                onClick={() => {
                                    if (confirm(`Xóa "${child.displayName}" khỏi danh sách con?`)) {
                                        onRemoveChild(child.handle, parentFamily.handle);
                                    }
                                }}>
                                <Trash2 className="h-3 w-3" />
                            </button>
                        </div>
                    </div>
                ))}
            </div>
        </div>
    );
}

import { forwardRef } from 'react';

interface ChangeParentSectionProps {
    personHandle: string;
    currentFamilyHandle: string;
    currentParentName: string;
    parentSearch: string;
    showDropdown: boolean;
    filteredFamilies: { handle: string; label: string; gen: string | number }[];
    onSearchChange: (value: string) => void;
    onFocus: () => void;
    onSelect: (familyHandle: string) => void;
}

const ChangeParentSection = forwardRef<HTMLDivElement, ChangeParentSectionProps>(
    function ChangeParentSection({
        currentFamilyHandle, currentParentName,
        parentSearch, showDropdown, filteredFamilies,
        onSearchChange, onFocus, onSelect,
    }, ref) {
        return (
            <div className="p-3 border-b" ref={ref}>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-2">Đổi cha</p>
                <p className="text-xs text-muted-foreground mb-1">
                    Hiện tại: <span className="font-medium text-foreground">{currentParentName}</span>
                </p>
                <div className="relative">
                    <input type="text"
                        className="w-full border rounded px-2 py-1 text-xs bg-background placeholder:text-muted-foreground/60"
                        placeholder="🔍 Tìm cha mới..."
                        value={parentSearch}
                        onChange={e => onSearchChange(e.target.value)}
                        onFocus={onFocus}
                    />
                    {showDropdown && (
                        <div className="absolute z-50 top-full left-0 right-0 mt-1 bg-background border rounded shadow-lg max-h-48 overflow-y-auto">
                            {filteredFamilies.length === 0 ? (
                                <div className="px-2 py-2 text-xs text-muted-foreground text-center">Không tìm thấy</div>
                            ) : (
                                filteredFamilies.map(f => {
                                    const isSelected = f.handle === currentFamilyHandle;
                                    return (
                                        <button key={f.handle}
                                            className={`w-full text-left px-2 py-1.5 text-xs hover:bg-blue-50 flex items-center gap-1 transition-colors ${isSelected ? 'bg-blue-100 font-semibold text-blue-700' : ''}`}
                                            onClick={() => onSelect(f.handle)}
                                        >
                                            <span className="truncate flex-1">{f.label}</span>
                                            <span className="text-muted-foreground/60 shrink-0">Đ{f.gen}</span>
                                            {isSelected && <span className="text-blue-600 shrink-0">✓</span>}
                                        </button>
                                    );
                                })
                            )}
                        </div>
                    )}
                </div>
            </div>
        );
    }
);
