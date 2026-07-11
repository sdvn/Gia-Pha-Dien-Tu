'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/auth-provider';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const { loading, isAdmin } = useAuth();

    useEffect(() => {
        if (!loading && !isAdmin) router.replace('/tree');
    }, [loading, isAdmin, router]);

    if (loading || !isAdmin) {
        return <div className="flex items-center justify-center h-48 text-sm text-muted-foreground">Đang kiểm tra quyền truy cập...</div>;
    }
    return children;
}
