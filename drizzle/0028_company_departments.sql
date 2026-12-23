-- Migration 0028: Pemisahan Perusahaan (Holding NovaCore, TNT, HYPE) pada departments dan users
-- Prinsip: Tidak menghapus record departments lama agar seluruh history KPI, absensi, dan cuti sebelumnya tetap utuh.

ALTER TABLE departments ADD COLUMN IF NOT EXISTS company company NOT NULL DEFAULT 'Nova';
ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN IF NOT EXISTS company company NOT NULL DEFAULT 'Nova';

-- Ganti unique constraint nama divisi global menjadi unik per (company, name)
ALTER TABLE departments DROP CONSTRAINT IF EXISTS departments_name_unique;
DROP INDEX IF EXISTS departments_name_unique;
CREATE UNIQUE INDEX IF NOT EXISTS departments_company_name_unique ON departments (company, name);

-- 1. Update divisi eksisting (pertahankan UUID agar history KPI lama tidak putus)
UPDATE departments SET name = 'Finance', company = 'Nova', is_active = true WHERE id = 'c41913be-8304-49fe-aa24-bf8be1eb4a42';
UPDATE departments SET company = 'Nova', is_active = true WHERE id = '45f6c606-2e31-489c-92cc-77548cd2c0eb'; -- Personal Assistant

UPDATE departments SET company = 'TNT', is_active = true WHERE id = 'ab29cd27-9ad5-4a68-9a7c-a4db2dc95ed3'; -- MCN & TAP
UPDATE departments SET name = 'Project Brand', company = 'TNT', is_active = true WHERE id = 'a950666d-1c6d-4f50-9509-bb10475c0c50'; -- BRAND -> Project Brand
UPDATE departments SET company = 'TNT', is_active = true WHERE id = '8816939d-31ab-4671-8b06-0e7ce9cd9361'; -- Project Campaign
UPDATE departments SET company = 'TNT', is_active = true WHERE id = 'e43907e9-fad4-4083-96d2-84f59e1bae47'; -- Content Creator
UPDATE departments SET company = 'TNT', is_active = true WHERE id = '9ce82dc4-b56a-4e5e-b9c1-37898fae7542'; -- Account Executive

UPDATE departments SET company = 'Hype', is_active = true WHERE id = '9b2bd9b8-d7a8-4530-b053-5b9859e0c185'; -- Sales (mayoritas Hype & managed by Jeffrey)
UPDATE departments SET company = 'Hype', is_active = false WHERE id = 'b4d144fa-e1a9-4eae-8da6-977795bb3fcd'; -- Arsipkan divisi lama 'HYPE'
UPDATE departments SET company = 'TNT', is_active = false WHERE id = 'c43aaccc-9840-4ec6-82cc-5a89f6231704'; -- Arsipkan divisi lama 'GOAT'

-- 2. Tambah divisi baru sesuai struktur Holding NovaCore, TNT, dan HYPE (idempoten)
INSERT INTO departments (name, company, is_active)
SELECT v.name, v.company::company, true
FROM (VALUES
  ('HR & Legal', 'Nova'),
  ('IT', 'Nova'),
  ('Content Creator Lampung', 'TNT'),
  ('Campaign Admin', 'TNT'),
  ('Sales', 'TNT'),
  ('Project Campaign', 'Hype'),
  ('Account Executive', 'Hype'),
  ('Recruitment', 'Hype'),
  ('Campaign Admin', 'Hype')
) AS v(name, company)
WHERE NOT EXISTS (
  SELECT 1 FROM departments d WHERE d.name = v.name AND d.company = v.company::company
);

-- 3. Pindahkan Marcella & Nadya (aktif di Finance & HR sebelumnya) ke HR & Legal (NovaCore Holding)
--    History KPI bulan-bulan sebelumnya di kpi_assignments tidak diubah agar tetap utuh.
UPDATE users u
SET department_id = d.id,
    company = 'Nova',
    department = 'HR & Legal',
    updated_at = NOW()
FROM departments d
WHERE d.name = 'HR & Legal'
  AND d.company = 'Nova'
  AND u.id IN ('4b1ec701-5c67-4139-8272-b4c3128b4275', '54115c83-984a-4969-9320-06aac5a80bd3');

-- 4. Sinkronkan users.company dengan divisi atau payroll_staff_settings
UPDATE users u
SET company = d.company
FROM departments d
WHERE u.department_id = d.id
  AND u.company <> d.company;

UPDATE users u
SET company = p.company
FROM payroll_staff_settings p
WHERE u.id = p.user_id
  AND u.department_id IS NULL
  AND u.company <> p.company;
