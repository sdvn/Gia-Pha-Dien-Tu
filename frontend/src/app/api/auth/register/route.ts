import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase';

const registerSchema = z.object({
    inviteCode: z.string().trim().min(1).max(128),
    email: z.string().email().max(320),
    displayName: z.string().trim().min(2).max(100),
    password: z.string().min(8).max(128),
});

export async function POST(request: NextRequest) {
    let input: z.infer<typeof registerSchema>;
    try {
        input = registerSchema.parse(await request.json());
    } catch {
        return NextResponse.json({ error: 'Thông tin đăng ký không hợp lệ.' }, { status: 400 });
    }

    let admin: ReturnType<typeof createServiceClient>;
    try {
        admin = createServiceClient();
    } catch {
        return NextResponse.json({ error: 'Máy chủ chưa được cấu hình đăng ký.' }, { status: 503 });
    }

    const { data: role, error: consumeError } = await admin.rpc('consume_invite', {
        p_code: input.inviteCode,
    });

    if (consumeError || !role) {
        return NextResponse.json({ error: 'Mã mời không hợp lệ, đã hết hạn hoặc hết lượt dùng.' }, { status: 400 });
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: input.email,
        password: input.password,
        email_confirm: true,
        user_metadata: { display_name: input.displayName },
    });

    if (createError || !created.user) {
        await admin.rpc('release_invite', { p_code: input.inviteCode });
        return NextResponse.json({ error: 'Không thể tạo tài khoản với thông tin đã cung cấp.' }, { status: 400 });
    }

    const { error: profileError } = await admin
        .from('profiles')
        .upsert({
            id: created.user.id,
            email: input.email,
            display_name: input.displayName,
            role,
            status: 'active',
        });

    if (profileError) {
        await admin.rpc('release_invite', { p_code: input.inviteCode });
        await admin.auth.admin.deleteUser(created.user.id);
        return NextResponse.json({ error: 'Không thể tạo hồ sơ thành viên.' }, { status: 500 });
    }

    return NextResponse.json({ ok: true }, { status: 201 });
}
