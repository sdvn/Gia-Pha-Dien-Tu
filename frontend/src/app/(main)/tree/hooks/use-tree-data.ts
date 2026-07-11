/**
 * Custom hook for fetching tree data with fallback chain:
 * API → Supabase → Mock data
 */

'use client';

import { useState, useEffect } from 'react';
import { fetchTreeData } from '@/lib/supabase-data';
import { getMockTreeData } from '@/lib/mock-data';
import type { TreeData } from '../tree-types';

export function useTreeData() {
    const [treeData, setTreeData] = useState<TreeData | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        async function loadTreeData() {
            // 1. Try API endpoint
            try {
                const token = localStorage.getItem('accessToken');
                const apiUrl = process.env.NEXT_PUBLIC_API_URL;
                if (token && apiUrl) {
                    const response = await fetch(`${apiUrl}/genealogy/tree`, {
                        headers: { Authorization: `Bearer ${token}` },
                        signal: AbortSignal.timeout(3000),
                    });
                    if (response.ok) {
                        const json = await response.json();
                        setTreeData(json.data);
                        setLoading(false);
                        return;
                    }
                }
            } catch {
                console.warn('API endpoint unavailable, falling back to Supabase');
            }

            // 2. Try Supabase
            try {
                const data = await fetchTreeData();
                if (data.people.length > 0) {
                    setTreeData(data);
                    setLoading(false);
                    return;
                }
            } catch {
                console.warn('Supabase unavailable, falling back to mock data');
            }

            // 3. Fallback to mock data (demo mode)
            setTreeData(getMockTreeData());
            setLoading(false);
        }

        loadTreeData();
    }, []);

    /** Refresh data from Supabase */
    const refreshData = async () => {
        const data = await fetchTreeData();
        setTreeData(data);
    };

    return { treeData, setTreeData, loading, refreshData };
}
