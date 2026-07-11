-- Gia pha import tu PDF: /Users/sdvn/Downloads/giapha.pdf
-- Nguon OCR tu anh render 6000px, do chinh xac cao o doi 1-3.
-- File nay dung schema people/families trong database-setup-v2.sql
-- Co the chay truc tiep tren Supabase SQL Editor.

begin;

-- 1) Xoa du lieu mau demo (neu dang dung bo demo mac dinh)
delete from public.families where handle like 'F%';
delete from public.people where handle like 'P%';

-- 2) Chen thanh vien (doi 1-3 + vo/chong OCR doc ro)
insert into public.people (
  handle,
  display_name,
  gender,
  generation,
  birth_year,
  death_year,
  is_living,
  is_patrilineal,
  families,
  parent_families,
  notes
) values
-- Doi 1
('P001', 'Pham Quang Giam', 1, 1, null, null, true,  true,  '{"F001"}', '{}', 'Cu to (OCR)'),
('P002', 'Dinh Thi Gam',    2, 1, null, null, true,  false, '{}',       '{}', 'Cu ba (OCR)'),

-- Doi 2
('P003', 'Pham Quang San',  1, 2, null, null, true,  true,  '{"F002","F003"}', '{"F001"}', 'Cu ong (OCR)'),
('P004', 'Pham Quang Dong', 1, 2, null, null, true,  true,  '{"F004","F005"}', '{"F001"}', 'Cu ong (OCR)'),
('P005', 'Nguyen Thi Pho',  2, 2, null, null, true,  false, '{}', '{}', 'Cu ba (OCR)'),
('P006', 'Nguyen Thi Rieu', 2, 2, null, null, true,  false, '{}', '{}', 'Cu ba (OCR)'),
('P007', 'Nguyen Thi Hang', 2, 2, null, null, true,  false, '{}', '{}', 'Cu ba (OCR)'),
('P008', 'Pham Thi Thoai',  2, 2, null, null, true,  false, '{}', '{}', 'Cu ba (OCR)'),

-- Doi 3 (nhom ten OCR doc ro)
('P009',  'Pham Quang Huy',   1, 3, null, null, true, true, '{"F006"}', '{"F002"}', 'OCR'),
('P010',  'Pham Quang Quynh', 1, 3, null, null, true, true, '{"F007"}', '{"F002"}', 'OCR'),
('P011',  'Pham Quang Trong', 1, 3, null, null, true, true, '{"F008"}', '{"F002"}', 'OCR'),
('P012',  'Pham Quang Nha',   1, 3, null, null, true, true, '{"F009"}', '{"F004"}', 'OCR'),
('P013',  'Pham Quang Can',   1, 3, null, null, true, true, '{"F010"}', '{"F004"}', 'OCR'),

-- Vo/chong o doi 3 (ngoai toc)
('P014',  'Pham Thi Mau',     2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P015',  'Pham Thi Tiu',     2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P016',  'Pham Thi Rom',     2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P017',  'Pham Thi Giong',   2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P018',  'Pham Thi Luot',    2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P019',  'Pham Thi Thuan',   2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P020',  'Pham Thi Thao',    2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P021',  'Dong Thi Cam',     2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P022',  'Pham Thi Dinh',    2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P023',  'Nguyen Thi Khoa',  2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P024',  'Pham Thi Rop',     2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P025',  'Bui Thi Ra',       2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P026',  'Dang Thi Quat',    2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P027',  'Le Thi Duyen',     2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P028',  'Hoang Thi Khoa',   2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P029',  'Pham Thi Ky',      2, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P030',  'Dang Van Kim',     1, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P031',  'Tran Van Thoai',   1, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P032',  'Vu Van Tiem',      1, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P033',  'Pham Trong Thuy',  1, 3, null, null, true, false, '{}', '{}', 'OCR'),
('P034',  'Bui Ngoc Kiem',    1, 3, null, null, true, false, '{}', '{}', 'OCR')
on conflict (handle) do update
set display_name = excluded.display_name,
    gender = excluded.gender,
    generation = excluded.generation,
    is_living = excluded.is_living,
    is_patrilineal = excluded.is_patrilineal,
    families = excluded.families,
    parent_families = excluded.parent_families,
    notes = excluded.notes;

-- 3) Chen gia dinh (phan quan he doc chac chan tu OCR)
insert into public.families (
  handle,
  father_handle,
  mother_handle,
  children
) values
('F001', 'P001', 'P002', '{"P003","P004"}'),
('F002', 'P003', 'P005', '{"P009","P010","P011"}'),
('F003', 'P003', 'P006', '{}'),
('F004', 'P004', 'P007', '{"P012","P013"}'),
('F005', 'P004', 'P008', '{}'),
('F006', 'P009', 'P014', '{}'),
('F007', 'P010', 'P015', '{}'),
('F008', 'P011', 'P016', '{}'),
('F009', 'P012', 'P019', '{}'),
('F010', 'P013', 'P020', '{}')
on conflict (handle) do update
set father_handle = excluded.father_handle,
    mother_handle = excluded.mother_handle,
    children = excluded.children;

commit;

-- Ghi chu:
-- - PDF co rat nhieu ten doi 4-7, nhung OCR hien tai van co nhieu ky tu loi.
-- - Neu ban muon, co the gui file text ro hon (Excel/CSV/anh crop tung nhanh),
--   minh se bo sung tiep SQL day du doi 4-7 trong 1 file tiep theo.
