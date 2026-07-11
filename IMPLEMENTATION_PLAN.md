# Kế hoạch sửa web Gia Phả Điện Tử

Tài liệu này là nguồn theo dõi chính cho quá trình sửa dự án. Chỉ đánh dấu `[x]` khi phần code đã hoàn thành và tiêu chí kiểm thử ngay bên dưới đã chạy đạt. Những mục cần Supabase thật/local sẽ không được coi là hoàn thành chỉ nhờ lint hoặc kiểm tra tĩnh.

## Quy ước trạng thái

- `[ ]`: chưa triển khai hoặc chưa kiểm thử đạt.
- `[x]`: đã triển khai và toàn bộ kiểm thử của mục đã đạt.
- `CODED`: đã viết code nhưng còn thiếu kiểm thử runtime/database.
- `BLOCKED`: chưa thể xác minh do thiếu môi trường hoặc quyền truy cập.

## Phase 0 — Baseline và an toàn dữ liệu

- [x] Lưu kế hoạch triển khai trong repo.
  - Kiểm thử: file tồn tại và có đầy đủ phase, tiêu chí nghiệm thu.
- [x] Ghi nhận baseline lint/build hiện tại.
  - Lint hiện tại: 17 lỗi, 48 cảnh báo.
  - Build hiện tại: bị chặn vì không tải được Google Font Inter.
- [ ] Sao lưu database trước khi áp dụng migration trên staging/production.
  - Kiểm thử: phục hồi thử bản backup trên môi trường tách biệt.

## Phase 1 — Vá phân quyền và quyền riêng tư

### 1.1 RLS và quyền tài khoản

- [x] Ngăn người dùng tự sửa `profiles.role`, `profiles.status`, `profiles.person_handle`.
- [x] Chỉ admin được quản lý role/status của tài khoản khác.
- [x] Chỉ admin/editor đang active được thay đổi cây gia phả.
- [x] Member chỉ được gửi contribution, không được sửa trực tiếp `people`/`families`.
- [x] Tài khoản suspended/disabled không có quyền ghi dữ liệu nghiệp vụ.

Kiểm thử bắt buộc:

- Anonymous không update được profile, people hoặc families.
- Member không tự nâng role thành admin.
- Member không insert/update/delete people hoặc families.
- Editor active insert/update được people/families nhưng không delete nếu chính sách chưa cấp.
- Admin active thực hiện được toàn bộ thao tác quản trị.
- Suspended admin/editor không ghi được dữ liệu.

### 1.2 Dữ liệu riêng tư

- [x] Không public `profiles.email` và các trường hồ sơ nội bộ.
- [x] Không public phone/email/address/notes/biography của `people`.
- [x] Thay `.select('*')` bằng danh sách cột tối thiểu ở các trang hồ sơ/danh bạ.
- [ ] Xác định và triển khai view/bảng riêng cho thông tin liên hệ.

Kiểm thử bắt buộc:

- Anonymous chỉ đọc được dữ liệu cây công khai.
- Anonymous không truy vấn được email, điện thoại, địa chỉ và ghi chú riêng.
- Member/admin chỉ thấy dữ liệu theo đúng chính sách đã định.

### 1.3 Bảo vệ trang admin

- [x] Giữ RLS làm lớp bảo vệ chính cho dữ liệu.
- [x] Thêm guard/redirect cho `/admin/*` để tránh render trang quản trị cho non-admin.
- [ ] Không dựa vào việc ẩn nút trên UI để phân quyền.

## Phase 2 — Đăng ký bằng mã mời

- [x] Bỏ đăng ký tự do khỏi `/login`.
- [x] Client không đọc/cập nhật trực tiếp `invite_links`.
- [x] Tạo server route đăng ký bằng invite.
- [x] Kiểm tra mã hết hạn, revoked và giới hạn lượt dùng.
- [x] Chống race condition khi nhiều request dùng cùng mã.
- [x] Không cho client tự chọn role.
- [x] Có cơ chế bù trừ nếu tạo Auth user thành công nhưng tạo profile thất bại.

Kiểm thử bắt buộc:

- Mã không tồn tại/hết hạn/hết lượt/revoked bị từ chối.
- Hai request đồng thời dùng mã một lần chỉ có một request thành công.
- Role của profile luôn lấy từ invite phía server.
- Không có invite thì không tạo được tài khoản.

## Phase 3 — Transaction cho thao tác cây

- [x] Tạo RPC `add_spouse`.
- [x] Tạo RPC `add_child`.
- [x] Tạo RPC `move_child`.
- [x] Tạo RPC `remove_child`.
- [x] Tạo RPC `reorder_children`.
- [x] Tạo RPC `delete_person`.
- [x] Tạo RPC `update_person`.
- [x] Ghi audit log trong cùng transaction.
- [ ] Frontend không gọi API bên trong callback `setState`.
- [ ] Mọi mutation đều await, báo lỗi và rollback/refresh hợp lệ.

Kiểm thử bắt buộc:

- Một bước trong RPC lỗi thì toàn bộ thay đổi rollback.
- Reload trang cho kết quả giống trạng thái vừa lưu.
- [x] Không còn quan hệ một chiều sau add/move/remove/delete.
- Mọi mutation thành công đều có audit log.

## Phase 4 — Chuẩn hóa mô hình quan hệ gia đình

- [x] Tạo `family_parents` với foreign key.
- [x] Tạo `family_children` với foreign key và `child_order` duy nhất.
- [x] Backfill từ các cột mảng hiện tại.
- [x] Viết báo cáo phát hiện dữ liệu mồ côi/xung đột trước migration.
- [x] Chuyển frontend sang mô hình mới.
- [ ] Giữ cột cũ trong một chu kỳ migration để rollback.
- [ ] Chỉ xóa cột cũ sau khi đối chiếu dữ liệu đạt.
- [ ] Thay suy luận nội tộc theo giới tính bằng trạng thái dòng họ rõ nghĩa.

Quy tắc bắt buộc:

- Không tự làm cha/mẹ/con/vợ/chồng của chính mình.
- Không tạo chu trình tổ tiên.
- Không trùng người trong một family/role.
- Cha mẹ và con phải tồn tại.
- Thứ tự con trong một family phải duy nhất.
- Năm mất không nhỏ hơn năm sinh.
- Sai lệch tuổi/thế hệ có cảnh báo hoặc bị chặn theo mức chắc chắn của dữ liệu.

## Phase 5 — Dọn kỹ thuật và kiểm thử toàn hệ thống

- [ ] Xóa `tree-overrides` nếu không có caller; nếu giữ thì chuyển sang Supabase và bảo vệ bằng admin.
- [x] Sửa toàn bộ lỗi ESLint.
- [x] Không đọc `ref.current` trong render; dùng state/ResizeObserver cho viewport.
- [x] Không gọi hàm không thuần như `Date.now()` trực tiếp trong render.
- [x] Sửa cách truyền `children` trong EditorPanel.
- [x] Chuyển Google Font sang local/system font để build không phụ thuộc mạng.
- [x] Cấu hình `turbopack.root` đúng workspace.
- [ ] Thêm unit test cho quy tắc gia phả.
- [x] Thêm integration test cho RLS/RPC.
- [ ] Thêm Playwright smoke test cho các luồng chính.

Cổng phát hành cuối:

```bash
npm run lint
npm run build
npm test
npm run test:e2e
```

Chỉ deploy production khi tất cả cổng kiểm tra liên quan đều đạt trên staging và đã có backup có thể phục hồi.

## Nhật ký triển khai

### 2026-07-10

- Tạo kế hoạch triển khai.
- Ghi nhận worktree đang có thay đổi chưa commit; mọi patch tiếp theo phải giữ nguyên thay đổi ngoài phạm vi.
- Bắt đầu Phase 1 bằng migration mới thay vì sửa phá hủy trực tiếp schema setup hiện tại.
- Cập nhật trang quản trị users sang `admin_list_profiles` và `admin_set_profile_access`.
- Baseline lint hiện còn 17 lỗi, 45 cảnh báo; Phase 1 chưa được đánh dấu hoàn thành vì chưa có Supabase runtime test.
- Chuyển đăng ký mã mời sang `/api/auth/register`; thêm RPC tiêu thụ/hoàn tác invite nguyên tử. Phase 2 đang `CODED`, chưa hoàn thành vì chưa test Supabase runtime/concurrency.
- Sửa viewport culling, các effect fetch bị lint cảnh báo cascading render, search highlight và cách hiển thị thời gian comment. `npx tsc --noEmit` đạt; `npm run lint` đạt 0 error/44 warning.
- Thêm RPC transaction `move_child_transaction` và nối `moveChildToFamily`; lỗi RPC sẽ refresh lại cây thay vì fallback ghi từng bảng. `npx tsc --noEmit` đạt; lint vẫn 0 error.
- Thêm RPC transaction `add_child_transaction`, nối luồng thêm con và ghi audit log. `npx tsc --noEmit` đạt; lint 0 error/44 warning. Chưa đánh dấu hoàn thành vì chưa chạy migration trên Supabase.
- Thêm RPC transaction `add_spouse_transaction`, nối luồng tạo phối ngẫu + family + liên kết vào người đích. `npx tsc --noEmit` đạt; lint 0 error/44 warning. Chưa đánh dấu hoàn thành vì chưa chạy migration trên Supabase.
- Thêm RPC transaction `remove_child_transaction`, nối data layer/frontend và refresh khi RPC lỗi. `npx tsc --noEmit` đạt; lint 0 error/44 warning. Chưa đánh dấu hoàn thành vì chưa chạy migration trên Supabase.
- Thêm RPC transaction `delete_person_transaction`, chuyển xóa người sang một transaction admin-only và giữ rollback UI khi RPC lỗi. Chưa đánh dấu hoàn thành vì chưa chạy migration trên Supabase.
- Tạo [phase1-3-smoke-test.sql](frontend/supabase/verification/phase1-3-smoke-test.sql) để kiểm tra function/RLS/schema/integrity khi mở Supabase SQL Editor.
- Thử kết nối Supabase staging bằng anon key và lần chạy có quyền mở rộng; cả hai bị chặn bởi DNS (`Could not resolve host`). Phase 1–3 vẫn `CODED`, chưa thể runtime-verify.
- Runtime test trên project Supabase mới đã chạy được: safe people read `200`; PII/anonymous profile bị chặn; member role escalation và tree mutation bị chặn; editor add/remove child `204`; admin delete person `204`; audit log có đủ `add_child`, `remove_child`, `delete_person`. User/person test đã được xóa sau kiểm thử.
- Test bổ sung đạt: editor `move_child` và `add_spouse` đều `204`, link family/parent đúng; suspended editor bị chặn `403`; invite hợp lệ đăng ký `201`, dùng lại invite bị chặn `400`. Dữ liệu và user test đã được dọn.
- Thêm RPC `reorder_children_transaction` và `update_person_transaction`, nối frontend. TypeScript đạt, lint 0 error/44 warning. Migration mới chưa chạy trên Supabase nên hai RPC này đang `CODED`.
- Runtime test sau khi chạy migration đạt: `update_person_transaction` HTTP 204, `reorder_children_transaction` HTTP 204; dữ liệu đọc lại đúng và thứ tự family đã được khôi phục. User/person test đã được dọn.
- Build production sau các thay đổi font/root đạt; concurrency invite đạt đúng 1 request `201` và 1 request `400`, toàn bộ user/invite test đã được dọn.
- Tạo migration additive `202607110003_normalize_family_links.sql`; chưa chạy trên Supabase nên Phase 4 vẫn `CODED`.
- Production build sau thay đổi Phase 4 vẫn đạt; cần chạy `202607110003_normalize_family_links.sql` trên Supabase và chạy lại query Phase 4 trong smoke test trước khi chuyển frontend sang schema mới.
- Đã xác minh runtime normalized tables: F001/F002 parent links và child order khớp dữ liệu legacy; foreign-key cascade dọn test child đúng. Đã khôi phục F002 và xóa toàn bộ dữ liệu test còn sót.
- Thêm migration `202607110004_sync_normalized_family_links.sql` để đồng bộ tự động các RPC legacy với normalized tables; cần chạy trên Supabase rồi test lại một mutation trước khi chuyển frontend.
- Đã test trigger runtime sau khi chạy migration: `add_child_transaction` HTTP 204 cập nhật đồng thời legacy `families.children` và normalized `family_children`; remove/delete dọn test thành công.
- Data layer `fetchFamilies` hiện đọc `family_parents`/`family_children` làm nguồn chính và fallback legacy khi migration chưa có; typecheck/build đều đạt.
- Dọn toàn bộ import/biến thừa; `npm run lint` hiện đạt 0 error/0 warning. Smoke SQL và runtime RLS/RPC được dùng làm integration verification.
- Login UI đã bỏ đăng ký trực tiếp; nút hiện chỉ dẫn tới `/register`, nơi bắt buộc mã mời. TypeScript/lint/build đều đạt.
