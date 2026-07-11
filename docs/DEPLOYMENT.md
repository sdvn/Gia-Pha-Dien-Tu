# Hướng dẫn triển khai Gia Phả Điện Tử

Tài liệu này là quy trình chuẩn để triển khai ứng dụng lên Supabase và Vercel. Các lệnh được chạy từ thư mục gốc repository, trừ khi có ghi chú khác.

## 1. Kiến trúc triển khai

- Frontend và API route: Next.js 16, triển khai trên Vercel với Root Directory là `frontend`.
- Database và Authentication: Supabase.
- Đăng ký: chỉ qua mã mời; API `/api/auth/register` dùng service-role key ở phía server.
- Nhánh production: `main`.

## 2. Yêu cầu

- Node.js 20.9 trở lên.
- npm đi kèm Node.js.
- Một project Supabase.
- Một tài khoản Vercel có quyền đọc repository GitHub.
- Quyền quản trị Supabase để chạy SQL migration và cấu hình Authentication.

## 3. Chuẩn bị local

```bash
git clone https://github.com/sdvn/Gia-Pha-Dien-Tu.git
cd Gia-Pha-Dien-Tu/frontend
npm ci
cp .env.local.example .env.local
```

Điền ba biến sau vào `.env.local`:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_ANON_OR_PUBLISHABLE_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```

Quy tắc bảo mật:

- `NEXT_PUBLIC_*` được gửi xuống trình duyệt, không đặt secret vào các biến này.
- `SUPABASE_SERVICE_ROLE_KEY` chỉ dùng trong API route phía server.
- Không commit `.env.local` và không đưa service-role key vào log, ảnh chụp hoặc issue.

Kiểm tra local:

```bash
npm run lint
npx tsc --noEmit
npm run build
npm run dev
```

Mở `http://localhost:3000/tree`.

## 4. Khởi tạo Supabase

### 4.1 Chọn email admin đầu tiên

Trước khi chạy schema trên project mới, mở `frontend/supabase/database-setup-v2.sql` và thay:

```text
your-admin@example.com
```

bằng email thật của quản trị viên đầu tiên. Email phải được viết giống hệt email sẽ tạo trong Supabase Authentication.

### 4.2 Chạy schema nền

Trong Supabase Dashboard, vào SQL Editor và chạy toàn bộ file:

```text
frontend/supabase/database-setup-v2.sql
```

Không dùng `database-setup.sql` cho triển khai mới; file đó chỉ được giữ để tham chiếu schema cũ.

### 4.3 Chạy migration

Chạy lần lượt, đúng thứ tự tên file:

1. `202607100001_security_hardening.sql`
2. `202607100002_genealogy_mutations.sql`
3. `202607110003_normalize_family_links.sql`
4. `202607110004_sync_normalized_family_links.sql`
5. `202607110005_nullable_person_years.sql`
6. `202607110006_lock_down_function_privileges.sql`
7. `202607110007_database_advisor_cleanup.sql`
8. `202607110008_event_rsvp_policy_cleanup.sql`

Mỗi file phải hoàn thành không lỗi trước khi chạy file tiếp theo. Với Codex có connector Supabase, dùng thao tác apply migration thay vì execute SQL thô để lịch sử migration được ghi nhận.

### 4.4 Tạo admin đầu tiên

Do ứng dụng chỉ cho đăng ký bằng mã mời, hãy tạo tài khoản đầu tiên trong Supabase Dashboard:

1. Vào Authentication → Users → Add user.
2. Dùng đúng email admin đã đặt trong `database-setup-v2.sql`.
3. Chọn tự động xác nhận email nếu đây là tài khoản production đã được kiểm soát.
4. Kiểm tra bảng `public.profiles`: tài khoản phải có `role = 'admin'` và `status = 'active'`.
5. Đăng nhập `/login`, vào `/admin/users` và tạo mã mời cho các thành viên tiếp theo.

Nếu trigger đã được chạy với email placeholder sai, sửa role bằng SQL Editor sau khi xác nhận đúng UUID/email:

```sql
update public.profiles
set role = 'admin', status = 'active', updated_at = now()
where email = 'admin@example.com';
```

Chỉ chạy câu lệnh này cho tài khoản do bạn kiểm soát.

### 4.5 Cấu hình Authentication

- Đặt Site URL thành domain production.
- Thêm `http://localhost:3000` vào Redirect URLs cho môi trường phát triển.
- Thêm domain preview nếu cần kiểm thử luồng email trên Vercel Preview.
- Bật Leaked Password Protection trong Authentication → Password Security nếu gói Supabase hỗ trợ.
- Không bật đăng ký công khai ngoài luồng mã mời của ứng dụng.

## 5. Triển khai Vercel

1. Import repository `sdvn/Gia-Pha-Dien-Tu` vào Vercel.
2. Chọn Framework Preset: Next.js.
3. Đặt Root Directory: `frontend`.
4. Build Command: giữ mặc định `npm run build`.
5. Install Command: `npm ci`.
6. Thêm đủ ba biến môi trường cho Production; thêm cho Preview nếu preview cần dùng Supabase.
7. Deploy và gắn domain production.
8. Cập nhật Supabase Site URL/Redirect URLs theo domain vừa gắn.

Không dùng production service-role key cho một Supabase project thử nghiệm không được kiểm soát. Nếu cần tách staging, dùng project/branch Supabase riêng và bộ biến môi trường Preview riêng.

## 6. Kiểm tra sau triển khai

Kiểm tra theo thứ tự:

- `/tree` tải được cây và không có lỗi console nghiêm trọng.
- `/login` đăng nhập admin thành công.
- Người chưa đăng nhập không gọi được RPC mutation.
- Admin mở được `/admin/users`; user thường bị chuyển khỏi `/admin/*`.
- Tạo mã mời một lượt, đăng ký một tài khoản thử, sau đó mã không thể dùng lại.
- Editor thêm/sửa một bản ghi thử; `audit_logs` có bản ghi tương ứng.
- Xóa năm sinh/năm mất hoạt động và giữ nguyên các trường không chỉnh sửa.
- `family_parents` và `family_children` đồng bộ với quan hệ hiển thị trên cây.

Sau thay đổi database, chạy Supabase Security Advisor và Performance Advisor. Phân loại cảnh báo trước khi sửa: một số RPC `SECURITY DEFINER` được cấp cho `authenticated` có chủ đích và tự kiểm tra role ở đầu hàm.

## 7. CI và quy trình phát hành

Workflow `.github/workflows/ci.yml` chạy trên push vào `main` và pull request:

```bash
npm ci
npm run lint
npm run build
```

Khuyến nghị bảo vệ nhánh `main` và chỉ deploy production khi CI đạt. Vercel tự động tạo deployment mới khi `main` được cập nhật.

## 8. Backup và rollback

Trước migration có thay đổi dữ liệu:

- Tạo backup hoặc kiểm tra khả năng Point-in-Time Recovery của Supabase.
- Xuất dữ liệu quan trọng từ trang `/admin/backup`.
- Không chỉnh sửa migration đã áp dụng; tạo migration mới để sửa tiếp.

Rollback frontend:

- Chọn deployment ổn định trước đó trong Vercel và Promote/Rollback.

Rollback database:

- Các migration hiện tại được quản lý theo hướng tiến tới; không có rollback tự động.
- Tạo migration bù sau khi đánh giá dữ liệu, hoặc khôi phục backup nếu có mất dữ liệu.
- Không xóa bảng/cột production chỉ để khớp một phiên bản frontend cũ.

## 9. Xử lý sự cố nhanh

### Build thiếu biến môi trường

Kiểm tra biến đã được đặt đúng Environment trong Vercel và redeploy sau khi thay đổi.

### Đăng ký báo mã mời không hợp lệ

Kiểm tra `invite_links`: `revoked_at`, `expires_at`, `used_count` và `max_uses`. Không gọi trực tiếp `consume_invite` từ browser.

### User đăng nhập được nhưng không có quyền

Kiểm tra `profiles.role`, `profiles.status = 'active'` và email/UUID có khớp `auth.users` hay không.

### Chỉnh sửa cây thất bại

Kiểm tra migration đã chạy đủ, quyền EXECUTE của RPC, Postgres logs và bản ghi `audit_logs`. Không cấp quyền mutation trực tiếp cho `anon` để chữa lỗi tạm thời.

### Dữ liệu quan hệ không đồng bộ

Xác nhận migration `202607110004_sync_normalized_family_links.sql` đã chạy và trigger `families_sync_normalized_links` còn tồn tại.
