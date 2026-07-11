# Gia Pha Dien Tu - Project Intelligence Report

Cap nhat: 2026-02-23
Repo: `0xAstroAlpha/Gia-Pha-Dien-Tu`

## 1) Tong quan nhanh
- Day la ung dung web gia pha viet bang Next.js App Router (frontend monolith).
- Trong code hien tai, phan "frontend" vua la UI, vua truy cap truc tiep Supabase tu client (khong co backend API day du).
- Chuc nang co do hoan thien cao nhat: `Cay gia pha` + `Sach gia pha`.
- Nhieu module khac (feed, media, notifications, invite links, audit) da co UI + query, nhung SQL setup trong repo chua tao du bang can thiet.

## 2) Cau truc thu muc va vai tro
- `README.md`: mo ta tong quan, huong dan setup/deploy.
- `frontend/`: ung dung Next.js chinh.
- `frontend/src/app/`: route App Router.
- `frontend/src/lib/`: data layer, layout engine, type helper.
- `frontend/src/components/`: UI dung chung, auth, comment, dong gop.
- `frontend/supabase/database-setup.sql`: schema + du lieu mau (partial, chua phu het tat ca bang code dang goi).

## 3) Stack cong nghe (xac thuc tu code)
- Framework: Next.js 16.1.6
- React: 19.2.3
- TypeScript: 5.x
- UI: Tailwind CSS 4 + shadcn/ui + Radix primitives
- State/Data: React Query, Zustand (Zustand co cai dat dependency, dung trong code hien tai rat it)
- Auth/DB: Supabase JS v2
- Form/Validation: React Hook Form + Zod

Nguon: `frontend/package.json`

## 4) Kien truc van hanh hien tai

### 4.1 Kien truc ung dung
- Mot frontend Next.js, da so route la client components (`'use client'`).
- Truy cap Supabase truc tiep tu browser qua `supabase.from(...)`.
- Co mot API route local: `frontend/src/app/api/tree-overrides/route.ts` de luu override vao file JSON tren disk (`data/tree-overrides.json`). API nay doc/ghi local filesystem, tach biet voi Supabase.

### 4.2 Auth va phan quyen
- `AuthProvider` duy tri session user + profile role.
- Logic app dang dung role `admin | member`.
- SQL setup trong repo lai dinh nghia role `admin | viewer`.
- Day la diem lech quan trong: role trong UI va role trong DB script khong dong bo.

Nguon:
- `frontend/src/components/auth-provider.tsx`
- `frontend/supabase/database-setup.sql`

### 4.3 Data source/fallback
- Cay gia pha uu tien 3 nguon theo thu tu:
1. API ben ngoai (`NEXT_PUBLIC_API_URL` + accessToken localStorage)
2. Supabase (`people`, `families`)
3. Mock data noi bo (`frontend/src/lib/mock-data.ts`)

Nguon: `frontend/src/app/(main)/tree/tree-client.tsx`

## 5) Trai tim du an: module Cay gia pha

### 5.1 Tinh nang da co
- Toan canh / To tien / Hau due (filter mode).
- Zoom/pan chuot + touch pinch.
- Search nhanh, highlight, focus card.
- Tu dong collapse nhanhh sau mot muc doi sau (auto-collapse).
- Collapse/expand tung nhanh + thong ke nhanh bi thu gon.
- Context menu tren moi card (xem chi tiet, copy link, dong gop...).
- Editor mode cho admin: cap nhat trang thai song/mat, sua thong tin, chinh thu tu con, doi parent family.
- Viewport culling de toi uu render cay lon.

### 5.2 Thuat toan layout
- File `tree-layout.ts` trien khai anchor-based layout:
- Quy tac 1 con: can giua theo parent.
- Nhieu con: contour-based spacing tranh chong lan.
- Line noi cha-con theo kieu orthogonal (doc-ngang-doc), khong cheo.
- Co loc theo to tien/hau due.

Nguon:
- `frontend/src/lib/tree-layout.ts`
- `frontend/src/app/(main)/tree/tree-client.tsx`

## 6) Module Sach gia pha
- Tao du lieu sach tu cay (`generateBookData`).
- Co phan trang dong theo chieu cao du kien A4.
- Co preview gallery, theme mau, in (print CSS).
- Co phu luc index ten noi toc/ngoai toc.

Nguon:
- `frontend/src/lib/book-generator.ts`
- `frontend/src/app/(main)/book/page.tsx`

## 7) Ma tran route va muc do hoan thien

### 7.1 Da dung tot voi schema hien co (people/families/profiles/contributions/comments)
- `/tree`: rat day du, la module manh nhat.
- `/book`: day du, fallback mock khi thieu du lieu.
- `/people`, `/people/[handle]`: xem danh sach/chi tiet nguoi.
- `/admin/edits`: duyet dong gop (`contributions`).
- Comment cho profile: dung bang `comments` theo `person_handle`.

### 7.2 Co UI + logic, nhung phu thuoc bang CHUA CO trong `database-setup.sql`
- `/feed`: can bang `posts`; comments o feed can cot `post_id`.
- `/events`, `/events/[id]`: can `events`, `event_rsvps`.
- `/media`: can `media`.
- `/notifications` + bell: can `notifications`.
- `/admin/users`: can `invite_links`, cot `status` trong `profiles`.
- `/admin/audit`: can `audit_logs`.
- `/admin/backup`: thong ke them `posts/comments/events/notifications`.
- `/directory`: filter `profiles.status = 'active'` (cot `status` khong co trong SQL setup hien tai).

Ket luan: SQL script hien co chua du de chay full app nhu UI dang trien khai.

## 8) Schema SQL hien co trong repo (thuc te)

### 8.1 Bang duoc tao
- `people`
- `families`
- `profiles`
- `contributions`
- `comments`

### 8.2 RLS co khai bao
- SELECT public cho nhieu bang.
- Update/insert/delete theo auth/admin cho cac bang tren.

### 8.3 Demo data
- Co seed 15 nguoi, 6 family (ho Nguyen Van) de test nhanh.

Nguon: `frontend/supabase/database-setup.sql`

## 9) Cac diem lech/rui ro ky thuat quan trong

1. Lech role giua app va SQL
- App: `member`
- SQL: `viewer`
- Co the lam sai phan quyen/condition UI.

2. SQL setup khong bao phu bang app dang goi
- Thieu nhieu bang cot loi (`posts`, `events`, `media`, ...).
- Hieu ung: nhieu trang co the hien rong, loi query, hoac silent fail.

3. Bang `comments` dang bi dung cho 2 nghiep vu khac nhau
- Comment profile: dung `person_handle`, `content`.
- Comment feed: dung `post_id`, `body`.
- Schema hien tai chi phu hop profile comments, khong phu hop feed comments.

4. Supabase client fallback no-op
- `lib/supabase.ts` tra object gia khi thieu env.
- Giup tranh crash build, nhung de che mat loi cau hinh (silent no-op).

5. Auth flow co 2 cach register
- `/login` co che do dang ky truc tiep.
- `/register` yeu cau invite code.
- Khong nhat quan chinh sach onboarding.

6. Co API ghi file local tren server route
- `api/tree-overrides` doc/ghi local file system.
- Khong dong bo voi Supabase; can lam ro muc dich (debug, cache, hay feature chinh).

## 10) Bien moi truong bat buoc
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Nguon: `frontend/.env.local.example`

## 11) Cach chay local
```bash
cd frontend
npm install
cp .env.local.example .env.local
npm run dev
```

## 12) Danh gia muc do "hieu du an"

### 12.1 Domain model dang ap dung
- Nguoi (`people`) va gia dinh (`families`) duoc model theo handle string.
- Moi nguoi co:
- `families`: cac family ma nguoi do dong vai tro parent
- `parent_families`: cac family ma nguoi do dong vai tro child
- `is_patrilineal` de tach noi toc/ngoai toc trong UI va sach.

### 12.2 Luong su dung chinh
1. User vao `/tree` de xem toan canh.
2. Chon nguoi de xem to tien/hau due.
3. Admin bat editor mode de chinh du lieu truc tiep.
4. Thanh vien gui `contributions`; admin duyet o `/admin/edits`.
5. Co the trich xuat sach gia pha o `/book` va in.

## 13) Danh sach file can doc dau tien neu tiep tuc phat trien
1. `frontend/src/app/(main)/tree/tree-client.tsx`
2. `frontend/src/lib/tree-layout.ts`
3. `frontend/src/lib/supabase-data.ts`
4. `frontend/src/lib/book-generator.ts`
5. `frontend/supabase/database-setup.sql`
6. `frontend/src/components/auth-provider.tsx`

## 14) De xuat huong xu ly tiep (uu tien cao den thap)
1. Dong bo lai schema SQL voi toan bo route dang co.
2. Chuan hoa role (`member` vs `viewer`) va status profile.
3. Tach `comments` thanh 2 bang ro nghia hoac chuan hoa schema chung co discriminator.
4. Chot mot auth onboarding flow duy nhat (invite-only hoac open signup).
5. Quyet dinh giu/bo `api/tree-overrides` de tranh data source tranh chap.

---
Bao cao nay duoc tong hop tu ma nguon thuc te trong repo, khong chi dua tren README.
