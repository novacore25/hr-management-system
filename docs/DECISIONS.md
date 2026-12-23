# Keputusan Arsitektur

Kenapa pilihan ini dibuat, dan apa yang dikorbankan. Kalau suatu saat
sesuatu perlu diubah, baca dulu bagian ini supaya tidak mengulang
percobaan yang sama.

---

## 1. Otorisasi di server (DAL), bukan RLS

**Pilihan:** semua cek izin di `src/server/dal/guards.ts`.

**Alasan:** RLS Supabase yang lama bocor di beberapa tempat:
- `payrolls` memakai `USING (true)` — semua orang bisa baca semua gaji
- RPC leaveapprove/leave-reject `SECURITY DEFINER` tanpa cek admin
- `/absensi/admin/**` tidak dijaga sama sekali di sisi database

Semua query sudah lewat DAL sekarang, jadi RLS tidak menambah nilai —
cuma menambah tempat kebenaran kedua yang bisa tidak sinkron.

**Dampak:** menambah endpoint baru wajib memanggil guard. Kalau lupa,
`withAuth` minimal menolak request tanpa session.

---

## 2. Session JWT, bukan database

**Pilihan:** `strategy: "jwt"`, `maxAge` 8 jam, dideklarasikan hanya di
`src/server/auth-config.ts` (dipakai bersama middleware + app).

**Alasan:** dua alasan yang saling mengunci:

1. **Middleware tidak bisa pakai database.** Middleware = edge runtime
   tanpa adapter dan tanpa koneksi Postgres. Token database yang opaque
   mustahil di-resolve di sana.
2. **Split-brain berbahaya.** Kalau app dan middleware beda strategi, keduanya
   menulis cookie `authjs.session-token` dengan nama sama tapi format
   beda. Middleware gagal decode → anggap belum login → bounce ke
   `/login`. Ini benar-benar terjadi dan wasting satu siklus deploy.

**Dikorbankan:** sesi tidak bisa dicabut dari server. Tidak ada "logout
semua perangkat" instan. Cookie lama tetap valid sampai kedaluwarsa
walaupun akunnya dihapus atau `absensi_status` diubah jadi `deleted`.

**Mitigasi:** `maxAge` diturunkan 12 jam → 8 jam. Kalau nanti butuh
revocation, tambahkan kolom `sessions_revoked_at` di `users` lalu
periksa di DAL — **jangan** kembalikan ke database session tanpa
mempertimbangkan ulang masalah split-brain.

**Tabel `sessions`** sekarang tidak terpakai. Dibiarkan karena tidak
merusak dan berguna kalau keputusan ini ditinjau ulang.

---

## 3. Polling 30 detik, bukan Realtime

**Pilihan:** `useApiQuery` dengan `pollMs` default 30 detik + refresh
saat tab regain focus.

**Alasan:** Supabase Realtime butuh kanal yang terbuka terus-menerus per klien.
Di VPS 2 vCPU itu boros, dan butuh Lisensi untuk volume tinggi kalau
skalanya naik.

**Dikorbankan:** "realtime" jadi "maksimal 30 detik stale". Untuk absensi
ini cukup — tidak ada keputusan yang bergantung pada data < 30 detik.

`usePolling` di `src/lib/use-polling.ts` juga handle `visibilitychange`.

---

## 4. `output: "standalone"` + skip type-check saat build

**Pilihan:** Dockerfile multi-stage, `output: "standalone"`,
`typescript.ignoreBuildErrors: true`, `eslint.ignoreDuringBuilds: true`.

**Alasan:** build di VPS cuma 2 vCPU. Type-check + linteatnyawxRn
30–90 detik CPU murni yang tidak masuk image. Image turun dari ~1,4 GB
(railpack) ke ~250 MB.

**Konsekuensi yang harus diingat:** build **tidak** menangkap error
tipe. Jalankan `npm run typecheck` sebelum `npm run verify:build`.

---

## 5. Guard build untuk middleware

**Pilihan:** `npm run verify:build` + guard `node -e` inline di
Dockerfile yang membaca `middleware-manifest.json`.

**Alasan:** `next build` **tidak pernah gagal** saat middleware hilang.
Dia hanya menulis `middleware: {}`. Build hijau, log kosong, proteksi
route hilang. Ini sudah terjadi sekali.

**Aturan:** kalau guard ini gagal, **jangan deploy**. Perbaiki
lokasinya (`src/middleware.ts`, bukan root) atau rantai import-nya
(jangan menarik `server-only`).

---

## 6. `strategy: "database"` untuk DAL absensi

**Pilihan:** semua logika absensi (lateness, geofence, kuota, konflik
divisi) di server; client hanya mengoleksi lokasi dan menampilkan
hasil.

**Alasan:** validasi client bisa dilewati dengan request langsung. Yang
sudah dipindahkan dan dampaknya nyata:

| Validasi | Dulu bisa dilewati? |
|---|---|
| Maksimal 2 orang cuti/tanggal bila divisi ≥ 3 | ✅ ya |
| Bobot KPI harus total 100 | ✅ ya |
| `achievement_percentage` nilai kualitas | ✅ ya, bisa > 100 |
| Reset penalti saat alasan disetujui | ✅ ya, UI menampilkan berhasil tapi penalti tetap ada |
| Geofence check-in | ✅ ya, koordinat palsu |
| `actor` audit trail | ✅ ya, nama bisa dipalsukan |

**Pola:** client boleh menentukan *tampilan* (misal "anda perlu
mengisi alasan"), tapi angka yang tersimpan selalu dihitung ulang server.

---

## 7. Normalisasi kolom profil

**Pilihan:** pakai kolom yang sudah ada di schema —
`birthPlace` + `birthDate`, `address`, `city`, `province`, `postalCode`,
`phone`, `emergencyName` + `emergencyPhone`.

Bukan yang lama: `ttl` (gabungan tempat+tanggal), `address_ktp`,
`phone_wa`, `emergency_contact`.

**Alasan:** kolom lama **tidak pernah ada** di schema Drizzle. Form
menulis ke sana dan errornya hilang — setiap edit profil diam-diam tidak
tersimpan.

Tambahan: `religion` (nullable) ditambahkan lewat migrasi 0007, dan
`join_date` / `employment_status` / `contract_end_date` lewat 0009.

---

## 8. Penomoran surat

**Pilihan:** urutan per `(company, letter_type_id, year)`, format
`001/ST/HR-TNT/X/2026` — bulan memakai angka Romawi.

**Alasan:** itu yang sebenarnya terjadi di aplikasi lama, tapi
terbentuk-bentuk dan tersebar di beberapa tempat. Sekarang di satu
fungsi (`formatFullNumber` di `src/server/dal/letters.ts`).

**Bug yang ditemukan & diperbaiki:** unique index lama ada di
`(company, year, month, running_number)`. Dua tipe surat berbeda di bulan
yang sama bisa sama-sama dapat `running_number = 1` → insert kedua gagal.
Index dipindah ke `(company, year, letter_type_id, running_number)`
(migrasi 0008).

Race condition `MAX(running_number)` juga dipindah ke server, dengan
retry sampai 3× saat kena unique violation.

---

## 9. Migrasi manual, bukan migration runner

**Pilihan:** file SQL idempotent di `drizzle/`, dijalankan manual via
`docker exec` di VPS.

**Alasan:** Coolify tidak menjalankan migrasi saat build, dan koneksi
database dari build sebenarnya tidak perlu. Manual lebih mudah diaudit.

**Konsekuensi:** mudah **lupa** menjalankan salah satu. Sudah terjadi
sekali — `0009` terlewat. Kalau ada kolom yang "seharusnya tidak ada",
cek daftar migrasi yang dijalankan lebih dulu.

---

## 10. Scoping dari server, bukan dari `AuthContext`

**Pilihan:** setiap filter yang membatasi "user bisa melihat siapa" dibaca
dari database di DAL, bukan dikirim dari browser.

**Alasan:** `AuthContext` adalah state di browser. Nilai `managedDepartments`
di sana bisa diubah Head tanpa tooling apa pun, dan halaman lama memakainya
untuk menentukan `user_id` mana yang ditanyakan — jadi bukan hanya
membaca, tapi juga **menilai** KPI orang lain.

Route Handler menerima `scope=self|managed|all`, dan `managed` berarti
"divisi yang dikelola dari `users.managed_departments` milik aktornya".
Per-property pun diperiksa lagi di DAL (`assertCanScore`) saat menyimpan,
karena pembagian read dan write bisa berbeda.

**Detail yang mudah terlewat:** assignment milik Head sendiri sering tidak
punya `department_id`, jadi filter `IN (divisi)` menyembunyikan KPI-nya
sendiri. Karena itu perlu `OR user_id = aktornya`. Kalau tidak, Head
melihat seluruh tim tapi tidak dirinya sendiri.

## 11. Penugasan KPI: satu request, validasi di DAL

**Pilihan:** `POST /api/assignments` menerima `{ year, month, rows[] }`,
dan DAL yang sekaligus mengaktifkan KPI draft serta menghitung ulang
target.

**Alasan:** versi lama melakukan tiga hal dari browser: insert assignment,
cari `department_id` dari tabel `departments` berdasarkan NAMA, lalu update
`kpis.status`. Failure di tengah menyisakan keadaan setengah jadi — KPI
draft padahal ada assignment aktif, atau assignment tanpa divisi karena
nama divisi tidak cocok persis.

**Yang decidesisi server:**
- `department_id` dari `users.department_id`, bukan dari nama
- divisi target harus di `managed_departments` aktornya (kalau Head)
- `year`/`month` harus cocok dengan periode baris `kpis`
- `monthly_target` harus > 0 dan finite
- KPI dan user harus benar-benar ada

**Sisa duplikat** tetap `onConflictDoNothing` dan dilaporkan sebagai
`skipped`, bukan error — supaya bulk import tidak gagal di tengah jalan.
UI sudah menghitung kombinasinya sendiri, jadi `skipped` ini lapisan kedua.

---

## 12. Data asli belum dipindahkan

Keputusan sadar: **direct cutover**, bukan dual-sync.

**Alasan:** aplikasi lama (Supabase/Vercel) tetap jalan untuk user
sampai UI/UX selesai. Menjalankan dua sumber data sekaligus berarti
dua tempat harus konsisten — dan tidak ada tooling untuk itu.

**Yang harus diputuskan sebelum migrasi data:**
- `public.users.id` di Supabase itu UUID, sedangkan Auth.js pakai string
  TEXT. Butuh peta id.
- Tabel `auth.users` tidak ikut; user login ulang dengan Google.
- `session.strategy` sudah JWT, jadi tidak ada sesi lama yang dibawa.
- `users.email` adalah identitas login — harus tetap unik dan cocok
  dengan email Google yang dipakai user.

---

## 13. Dynamic A4 Pagination Engine & Arsitektur Profil Klien

**Pilihan:**
1. Dynamic measured DOM pagination (`DynamicPksPaginator.tsx`) mengukur tinggi aktual setiap blok DOM legal (`offsetHeight`) pada container terisolasi `159.2mm` dan mengalirkan konten dinamis ke lembar halaman baru saat mencapai batas batas toleransi aman `870px` (~230mm at 96 DPI).
2. Master profil perusahaan (`clients`) dipisahkan dari daftar varian penandatangan (`client_contacts`) dengan relasi One-to-Many cascade. Setiap kontrak digital (`client_contracts`) menyimpan snapshot payload utuh (`document_payload` JSONB) serta foreign key ke master klien dan nomor surat resmi.

**Alasan:**
1. Pendekatan statis hardcoded pembagian pasal per halaman sebelumnya menyebabkan dua masalah fatal: timbulnya ruang kosong (*blank space*) artifisial yang tidak wajar pada pasal pendek, dan *text overflow* terpotong pada pasal yang memiliki rincian panjang. Dengan engine dinamis berbasis akumulasi tinggi, dokumen mengisi lembaran A4 secara natural tanpa memaksakan potong halaman, menghasilkan dokumen legal formal yang rapi dan profesional.
2. Banyak klien perusahaan menunjuk perwakilan penandatangan yang berbeda-beda untuk program yang berbeda (misal Direktur Utama untuk PKS MCN, CMO / Brand Manager untuk PKS TNT). Jika kontak di-overwrite pada level klien, histori penandatangan lama akan hilang. Dengan tabel `client_contacts`, sistem menyajikan dropdown pilihan kontak tersimpan sekaligus opsi input kontak baru dengan auto write-back idempoten.

---

## 14. Pemisahan Halaman Wajib (Forced Page Break) untuk Lampiran & Kalender Roster Resmi PKS

**Pilihan:**
1. Engine `DynamicPksPaginator.tsx` mendeteksi atribut `data-page-break="true"`. Saat blok dengan atribut ini diproses, engine langsung menutup halaman berjalan dan mengalokasikan lembar halaman baru terisolasi.
2. Lampiran I pada PKS MCN mengadopsi struktur visual **Monthly Calendar Grid** per Creator persis seperti dokumen acuan resmi (TAVI x TNT Hal 14/14), lengkap dengan header bulan, nama creator + target sesi, header 7 hari, kotak tanggal berslot live streaming, dan daftar catatan promo (*Note:).

**Alasan:**
1. Dalam kaidah penyusunan dokumen hukum dan kontrak kerjasama korporat, bagian Lampiran (*Appendix / Schedule*) merupakan adendum terpisah yang tidak boleh disambung secara canggung di bawah kolom tanda tangan para pihak, melainkan harus dicetak pada lembaran kertas berikutnya. Deteksi `data-page-break="true"` memberikan fleksibilitas gabungan: alur dinamis tanpa ruang kosong untuk pasal-pasal perjanjian utama, sekaligus isolasi tegas untuk dokumen lampiran.
2. Format kalender bulanan per creator memberikan kejelasan visual langsung bagi brand dan talent mengenai jadwal siaran langsung dan momentum promo penting (Payday, Mega Sales, Weekly events) dibandingkan tabel daftar linear biasa.

---

## 15. Visibilitas Brand & Tipe KPI pada Seluruh Antarmuka User serta Perpanjangan Sesi JWT 30 Hari

**Pilihan:**
1. DAL `assignments.ts` memetakan kolom `kpis.brand` ke objek `kpi` di seluruh query penugasan. Seluruh antarmuka staf (`tim/input`, `tim/page`, `DailyInputForm`, `tim/kpi`) dan antarmuka Head (`head/kpi`) wajib menampilkan badge Brand (dengan fallback `"Umum"`) dan badge Tipe KPI (`Result`, `Activity`, `Quality`, `Lead Tim`, `HR`) dengan skema warna yang terstandarisasi.
2. Sesi login Auth.js v5 (`auth-config.ts`) dinaikkan dari `maxAge: 8 jam` menjadi `maxAge: 30 hari` (`2.592.000` detik) dengan `updateAge: 24 jam`.

**Alasan:**
1. Karyawan sering memegang tugas KPI untuk berbagai brand/klien sekaligus (misal `TNT`, `Hype`, `Iswhite`, `Msglow`, dll.) dengan deskripsi pekerjaan yang serupa. Tanpa identitas brand di daftar input harian dan kartu tugas, karyawan kebingungan membedakan target capaian antar-brand. Selain itu, sebelumnya field `brand` tidak di-select saat join penugasan sehingga kartu user tidak pernah menampilkan label brand meskipun data di database terisi.
2. Konfigurasi 8 jam sebelumnya menyebabkan staf ter-logout setiap pergantian hari kerja (saat jeda semalam dari sore ke pagi), sehingga mengganggu alur operasional absensi dan pelaporan harian yang semestinya langsung siap digunakan di browser masing-masing tanpa harus login Google berulang kali.




---

## 16. Normalisasi Skema Rencana Tugas & Laporan Lembur (Dual-Compatibility: UI `task` vs API/DAL `name`)

**Pilihan:**
1. Di layer DAL `src/server/dal/overtime.ts` (fungsi `toOvertime`, `createOvertimeRequest`, dan `submitOvertimeReport`), seluruh array `tasks` dan `taskReports` dinormalisasi secara dua arah (*bidirectional mapping*):
   - Properti judul tugas selalu dipetakan ke `task: t.task ?? t.name` dan `name: t.name ?? t.task`.
   - Properti detail target selalu dipetakan ke `target: t.target ?? t.detail` dan `detail: t.detail ?? t.target`.
   - Di fungsi `submitOvertimeReport`, `taskReports` dinormalisasi dengan field lengkap: `id`, `task`, `name`, `target`, `detail`, `actualResult`, `progress`, `status`, dan `note`.
2. Di API Route `src/app/api/overtime/route.ts`, filter parsial `b.tasks.filter((t: { name?: string }) => t?.name?.trim())` dihapus dan seluruh array `tasks` diteruskan ke DAL untuk dinormalisasi dan divalidasi di server.

**Alasan:**
1. Komponen form frontend staf (`OvertimeStaffSection.tsx`) menggunakan model interface `OvertimeTask` dengan properti `{ id, task, target, note }`. Sementara itu, implementasi DAL dan API Route versi migrasi awal berasumsi field bernama `{ name, detail }`. Akibatnya, filter di API Route membuang semua task dari UI, menghasilkan array kosong, dan memicu error penolakan DAL: `"Isi minimal 1 rencana tugas lembur."` sehingga pengajuan lembur dari web tidak pernah bisa dikirim.
2. Di sisi tampilan admin (`/absensi/admin/overtime/page.tsx`), baris 225 menjalankan fungsi pencarian: `it.tasks.some((t) => t.task.toLowerCase().includes(q))`. Jika data tersimpan tanpa properti `task`, halaman admin akan langsung crash (*unhandled TypeError*). Normalisasi dua arah di DAL menjamin keamanan penuh bagi komponen UI modern sekaligus kompatibilitas penuh dengan skrip testing/API lama (`scripts/verify-overtime.mjs`).


---

## 17. Aktivasi Penyimpanan Foto Bukti Lembur di VPS Disk & Kuota Wajib 2–3 Foto

**Pilihan:**
1. **Penyimpanan Lokal VPS**: Mengaktifkan fallback lokal disk VPS (`/app/data/uploads/overtime` di Docker container atau `data/uploads/overtime` di development) sebagai default storage foto bukti lembur sebelum Cloudflare R2 diaktifkan.
2. **Serving & Upload Endpoints**:
   - `POST /api/overtime/upload`: Menerima multipart `FormData`, memvalidasi tipe file (`image/webp`, `image/jpeg`, `image/png`) dan ukuran (maks 5MB), menghasilkan nama file aman unik via crypto, dan menyimpan ke disk VPS.
   - `GET /api/uploads/overtime/[filename]`: Melayani streaming file gambar dengan deteksi MIME aman dan header HTTP caching `Cache-Control: public, max-age=31536000, immutable`. Mencegah directory traversal melalui `path.basename`.
3. **Aturan Bisnis Kuota Foto (Min 2 & Maks 3 Foto)**:
   - Di sisi UI form pelaporan staf (`OvertimeStaffSection.tsx`): Menampilkan kuota 3 slot, memberi panduan foto (contoh: Foto 1 saat mulai/proses tugas & Foto 2 saat tuntas/selesai), serta menolak pengiriman form jika foto bukti kurang dari 2 atau lebih dari 3.
   - Di sisi Server DAL (`src/server/dal/overtime.ts` - `submitOvertimeReport`): Memvalidasi jumlah array foto bukti valid (`startsWith("/api/uploads/")`, `https://`, atau `http://`). Jika kurang dari 2 atau lebih dari 3, melempar `ValidationError`.

**Alasan:**
1. Mengaktifkan penyimpanan lokal di VPS memungkinkan operasional pelaporan lembur berjalan 100% tanpa hambatan dan tanpa ketergantungan konfigurasi R2 pihak ketiga. Dengan kompresi client-side WebP (~100-150KB), 3 foto per lembur hanya memakan ~350-450KB disk space sehingga sangat aman bagi VPS.
2. Aturan minimal 2 foto memastikan integritas dan akuntabilitas pelaporan staf (mencegah klaim fiktif), sedangkan batasan maksimal 3 foto mencegah upload berlebihan yang membebani disk dan memperlambat evaluasi HR.

---

## 18. Pemisahan Hakiki Upah Lembur Sah vs Jadwal Pencairan Payroll (Kebijakan Lembur Cair > 30 Hari)

**Pilihan:**
1. **Pemisahan Validitas vs Pencairan**:
   - Status `finalized` oleh HR bertindak mutlak sebagai pengesahan jam lembur riil dan perhitungan tarif gaji ("SAH").
   - Lembur yang difinalisasi **tidak otomatis** masuk ke slip gaji bulan berjalan lembur. Sebaliknya, masuk ke status penampungan `payout_status = 'pending_payout'`.
   - Lembur hanya masuk ke tabel payroll ketika HR secara eksplisit menjadwalkannya (`payout_month` & `payout_year`) melalui modal aksi `[ Cairkan di Payroll ]` di antarmuka admin overtime.
2. **Batas Transisi Kebijakan (Cut-off 1 Oktober 2026)**:
   - Lembur historis sebelum 1 Oktober 2026 (`overtime_date < '2026-10-01'`): Mengikuti kebijakan lama di mana lembur cair pada bulan lembur itu sendiri (`payout_status = 'paid'`, `payout_month = bulan lembur`, `payout_year = tahun lembur`).
   - Lembur per 1 Oktober 2026 ke depan (`overtime_date >= '2026-10-01'`): Wajib mengikuti kebijakan baru (>30 hari), memerlukan penjadwalan eksplisit dari HR sebelum ditarik ke dalam draft payroll.
3. **Pemberian Status Lunas Otomatis (Auto-Paid on Publish)**:
   - Saat HR mempublikasikan slip gaji bulan tertentu (`publishPayrolls`), DAL `src/server/dal/payroll.ts` secara otomatis memperbarui status seluruh lembur yang terjadwal pada bulan tersebut menjadi `payout_status = 'paid'`. Lembur yang lunas tidak dapat diubah lagi jadwalnya untuk menjaga rekonsiliasi audit finansial.
4. **Perlindungan Privasi Nominal Lembur**:
   - Menghilangkan pemajangan nominal Rupiah terbuka secara vulgar pada kartu dan riwayat umum ("gausah ada nominalnya cukup sah aja"), digantikan dengan status "FINAL SAH" dan status penjadwalan slip gaji (misal: "Akan cair pada Slip Gaji November 2026" atau "Menunggu Jadwal Pencairan HR").

**Alasan:**
1. Kebijakan operasional perusahaan memperbolehkan pencairan lembur melebihi siklus 30 hari (misal lembur terjadi di Oktober, namun karena pertimbangan cashflow/approval manajemen baru dicairkan di slip gaji November atau Desember). Tanpa pemisahan ini, modul payroll otomatis menyedot lembur berdasarkan `overtime_date`, memaksa finance membayar lembur yang belum disetujui waktu pembayarannya.
2. Menghindari kebocoran nominal upah antar-staf saat layar admin/staf terbuka, menjaga kerahasiaan nominal sebelum slip resmi diterbitkan.

---

## 19. Normalisasi Tanggal Rentang Laporan Harian KPI & Proteksi Nilai Evaluasi (Period Range Rekap)

**Pilihan:**
1. **Normalisasi Format Tanggal di Server DAL (`src/server/dal/period.ts`)**:
   - Fungsi `rekapFromReports` menormalisasi parameter `from` dan `to` menjadi format tanggal ISO penuh (`YYYY-MM-DD`). Jika string hanya berformat 7 karakter (`YYYY-MM`), `from` dinormalisasi ke `${from}-01`, dan `to` dinormalisasi ke hari terakhir bulan tersebut (`${to}-${lastDay}`).
   - Menghilangkan pemotongan tanggal `.slice(0, 7)` di sisi hook client `useAssignmentsForPeriod.ts`, sehingga parameter tanggal harian spesifik diteruskan secara presisi.
2. **Proteksi Nilai KPI Evaluasi & Rekap Manual**:
   - Untuk KPI tipe evaluasi (`quality`, `lead_tim`, `hr`), jika tidak ditemukan skor di tabel `monthly_scores` pada bulan akhir rentang, sistem mempertahankan nilai asli yang tersimpan pada assignment (`a.actualTotal`), bukan menimpanya dengan nol (`sums[a.id] ?? 0`).
   - Untuk KPI tipe aktivitas dan hasil (`activity`, `result`), jika tidak memiliki baris rincian di tabel `daily_reports` (misal data historis atau rekap nilai bulanan), sistem mempertahankan nilai `a.actualTotal` tersimpan.

**Alasan:**
1. Kolom `daily_reports.date` pada PostgreSQL bertipe `date`. Query perbandingan string 7 karakter (`date >= '2026-10'`) memicu fatal error PostgreSQL: `invalid input syntax for type date: "2026-10"`. Hal ini menyebabkan endpoint `/api/assignments/period` crash (500 Error) dan membuat seluruh tampilan overview KPI pada mode rentang tanggal kosong (*"Belum ada KPI"* / *0.0% Critical*).
2. KPI kualitatif tidak menggunakan tabel `daily_reports`, sehingga operasi `sums[a.id]` selalu `undefined`. Fallback ke nilai assignment mencegah hilangnya capaian performa karyawan saat diinspeksi dalam mode rentang.


---

## 20. Penyederhanaan Pemilihan Periode KPI: Penggantian Rentang Tanggal dengan Dropdown Pilihan Bulan (Month Dropdown)

**Pilihan:**
1. **Penghapusan Antarmuka Rentang Tanggal Harian di `PeriodPicker.tsx`**:
   - Menghilangkan input tanggal harian ("Dari tanggal", "Sampai tanggal", tanda panah "→", dan tombol reset) yang membingungkan alur kerja manajerial.
   - Menggantikannya dengan elemen `<select>` dropdown bulan elegan dan ringkas dengan ikon kalender dan chevron dropdown.
   - Menyediakan pilihan bulan mundur hingga 28 bulan ke belakang dan 1 bulan ke depan secara dinamis, otomatis menandai bulan berjalan dengan label `(Bulan Ini)`.
   - Menyediakan tombol pemulihan cepat satu klik `[ ⟲ Bulan Ini ]` ketika pengguna memilih bulan selain bulan berjalan.
2. **Sinkronisasi Parameter Periode Bulan di Hook & Seluruh Halaman Dashboard**:
   - Memperbarui interface `Period` untuk menyimpan `year` dan `month`:
     `export type Period = | { type: "month"; year?: number; month?: number } | { type: "range"; start: string; end: string; year?: number; month?: number };`
   - Memperbarui `useAssignmentsForPeriod.ts` agar menyertakan `period.year` dan `period.month` terpilih ke parameter API `/api/assignments/period?type=month&year=YYYY&month=M`.
   - Menghubungkan state dinamis `selectedYear` dan `selectedMonth` pada seluruh 9 halaman konsumen KPI (`dashboard/executive/overview`, `dashboard/executive`, `dashboard/executive/reports`, `dashboard/executive/team`, `dashboard/head`, `dashboard/head/reports`, `dashboard/head/team`, `dashboard/hr/reports`, `dashboard/tim`).

**Alasan:**
1. Sesuai arahan eksplisit pengguna (*"ganti aja gausah rentang deh gausah ada fitur itu langsung aja dropdown bulan"*), peninjauan KPI staf dan evaluasi performa perusahaan berbasis pada siklus bulanan resmi, bukan irisan tanggal arbitrary.
2. Memudahkan eksekutif dan HR untuk langsung melompat ke bulan tertentu (misalnya Oktober 2026 yang memiliki 958 penugasan dan 514 evaluasi kualitatif) hanya dengan satu klik dropdown tanpa perlu mengisi dua input tanggal manual.
3. Seluruh kalkulasi performa, bobot, dan data riil langsung ditarik dari database server secara instan dan akurat.

---

## 21. Standardisasi dan Pembaruan Sistem Kontrak PKS Hype Draft 10 November 2026

**Pilihan:**
1. **Pendaftaran Kode Surat Resmi `PKS-HMI`**:
   - Menambahkan migrasi SQL `0024_pks_hype_letter_type.sql` untuk meregistrasikan tipe surat `PKS-HMI` ('PKS Klien Hype') ke tabel `letter_types` di database PostgreSQL.
   - Mengalihkan penomoran otomatis PKS Hype pada DAL `src/server/dal/clients.ts` ke format `.../PKS-HMI/NHN/[BulanRomawi]/[Tahun]`, membedakannya dari PKS TNT (`PKS-TNT`) dan MCN (`PKS-MCN`).
2. **Kepatuhan Terhadap 12 Pasal Resmi Draft 10 November 2026**:
   - **Komparisi Pihak**: Menambahkan dukungan tipe badan usaha Perseroan Terbatas (PT), CV (Perseroan Komanditer), dan Perorangan beserta dasar kewenangan tanda tangan (`signeeBasis`: Direksi / Kuasa Direksi / Dirinya Sendiri).
   - **Pasal 1 (Ruang Lingkup)**: Klausul eksplisit penegasan bahwa PIHAK KEDUA tidak menjamin target penayangan (views), keterjangkauan (reach), atau kenaikan penjualan, serta penegasan bahwa perubahan fitur/kebijakan teknis platform TikTok berada di luar kendali PARA PIHAK.
   - **Pasal 2 (Jangka Waktu & Pengakhiran)**: Penyusunan 11 ayat komprehensif mencakup masa persiapan (default 30 hari), masa running (default 30 hari), batas somasi/pemulihan wanprestasi (14 hari kalender), pemberitahuan tertulis perpanjangan dan pengakhiran (30 hari kalender), serta pengesampingan resmi Pasal 1266 dan Pasal 1267 KUHPerdata untuk pengakhiran sepihak tanpa putusan pengadilan.
   - **Pasal 3 (Total Pembayaran & Pajak)**: Rekening resmi BCA CV Hype Media Indonesia (`8833278078`), serta klausul pemenuhan kekurangan target (deficit fulfillment) tanpa kompensasi finansial atau pengembalian dana (non-refundable).
   - **Pasal 5 (Approval)**: Batas review list kreator & drafting video (3 hari kerja), maksimal 3 kali revisi, deemed approved klausul, dan perpanjangan waktu otomatis tanpa addendum jika terjadi keterlambatan approval oleh klien.
   - **Pasal 6 (Pelaporan & SLA)**: Penegasan pelaporan pengerjaan berjalan secara paralel via Spreadsheet live link (Ayat 10) dan SLA presentasi Final Report maksimal 7 hari kalender setelah campaign berakhir (Ayat 11).
   - **Pasal 7 (Force Majeure)**: Menambahkan penutupan/pembatasan akun/API resmi TikTok serta perubahan kebijakan platform sepihak ke dalam cakupan Keadaan Kahar.
   - **Pasal 8-12**: Kerahasiaan, Non-Circumvention (3 bulan), Penyelesaian Sengketa (30 hari musyawarah, PN Tangerang), dan Penutup formal.
3. **Penyelarasan Komponen Generator & Export**:
   - Menambahkan input field untuk entitas klien, nama paket, batas waktu notice, SLA Final Report, spreadsheet paralel toggle, serta penomoran otomatis dan export cetak/PDF A4 yang rapi dan terstandarisasi.

**Alasan:**
1. Surat perjanjian kerjasama Hype memiliki karakteristik legal khusus (agensi influencer TikTok GO dengan live spreadsheet dan SLA ketat) yang berbeda dari kontrak TNT dan MCN.
2. Memastikan perlindungan hukum agensi dari fluktuasi algoritma TikTok, penundaan approval klien, dan pembatasan platform sepihak.

---

## 22. Eliminasi Kesenjangan Ruang Kosong (Block Quantization Gaps) Dokumen Kontrak dengan Dekomposisi Ayat Paragraf Granular dan Kalibrasi Margin Word

**Pilihan:**
1. **Dekomposisi Struktur Pasal Menjadi Sub-Blok Berukuran 1–3 Ayat**:
   - Membongkar pengelompokan satu pasal penuh menjadi sub-blok modular mandiri (misal: Pasal 6 dipecah 4 bagian: Ayat 1–3, Ayat 4–5, Ayat 6–7, Ayat 8–9).
   - Penomoran ayat kontinu dijaga menggunakan atribut `<ol start={X}>`.
2. **Kalibrasi Kapasitas Paginator (`maxPageHeightPx = 890`)**:
   - Menghitung kapasitas lembar cetak A4 (1122.5px @ 96 DPI) dikurangi margin Word 1 inci (25.4mm = 96px atas dan 96px bawah), menghasilkan ruang usable ~930px.
   - Menetapkan `maxPageHeightPx = 890px` sebagai ambang batas aman untuk toleransi render font lintas browser dan print driver fisik.
   - Menghapus double-counting `blockGapPx` yang memicu 100px tinggi semu (*phantom height*).
3. **Penyelarasan Margin Fisik Cetak 1 Inci (`padding: 25.4mm !important`)**:
   - Standar margin hukum Microsoft Word diterapkan pada CSS `.pks-page` baik di mode kanvas layar maupun dialog cetak fisik (`@media print`).

**Alasan:**
1. **Mengatasi Block Quantization Void**: Ketika blok teks berukuran besar (misal 450px) tidak muat pada sisa lembar 350px, paginator terpaksa membuang seluruh blok ke lembar berikutnya, meninggalkan ruang kosong 40%–50% yang tampak seperti kesalahan format ("bolong di tengah"). Memecah pasal menjadi unit 1–3 ayat (80px–180px) membuat aliran teks mengisi halaman hingga 90%–98% persis seperti Microsoft Word.
2. Memenuhi instruksi langsung pengguna (*"di pasing aja sesuai margin bro beneran kayak world aja"*) pada dokumen PKS TNT dan Hype tanpa mengorbankan integritas hukum klausul perjanjian.

---

## 23. Hardening Penanganan Nilai Tanggal/Bulan dan Isolasi Error Boundary Klien (18 November 2026)

**Pilihan:**
1. **Hardening Fungsi Utilitas `monthName` dan `formatDateDisplay` di `src/lib/utils.ts`**:
   - Menghapus ketergantungan instansiasi `new Date(2024, month - 1, 1)` dengan `Intl.DateTimeFormat` di dalam `monthName` yang melempar `RangeError: Invalid time value` fatal ketika menerima parameter `undefined`, `null`, `NaN`, `0`, atau string kosong.
   - Menggantikannya dengan lookup array statis cepat `INDONESIAN_MONTHS` yang aman dan mengembalikan string kosong `""` secara anggun untuk nilai yang tidak valid.
   - Menyelimuti `formatDateDisplay` dengan try-catch dan validasi `isNaN(d.getTime())` dengan fallback aman string asli/`"-"`.
2. **Defensive Guards di Modal dan Tampilan Sesi Lembur**:
   - Di `OvertimePayoutScheduleModal`: Menambahkan pengecekan `selectedPeriod && selectedPeriod.includes("-")` sebelum pemisahan `split("-")` agar tidak menghasilkan `[0, undefined]`.
   - Di `OvertimeFinalizeModal`: Menyelaraskan fallback `baseSalary` aman (`safeSalary = Math.max(0, Number(baseSalary) || 0)`) dan guarding pemisahan string periode payroll.
   - Di `AdminOvertimePage`: Mengganti formatting tanggal langsung dengan parser defensif `[y, m, d]` untuk menghindari hydration mismatch dan bug pergeseran zona waktu; menjaga filter pencarian task `(t?.task || t?.name || "")`.
3. **Penyediaan Lapisan Error Boundary Resmi (`src/app/absensi/error.tsx` & `src/app/error.tsx`)**:
   - Menyediakan komponen penangkap error klien resmi Next.js App Router dengan opsi coba lagi (`reset()`) dan tautan pemulihan ke Dashboard/Lembur, sehingga jika terjadi runtime exception pada komponen anak, antarmuka tidak ambruk ke layar putih default Next.js (*"Application error: a client-side exception has occurred"*).

**Alasan:**
1. Pengguna tablet Android melaporkan layar putih penuh saat mengakses `/absensi/admin/overtime` untuk melakukan finalisasi lembur Oktober.
2. Kerentanan fatal `RangeError: Invalid time value` dari fungsi formatting tanggal yang tidak didefensifkan menyebabkan seluruh pohon komponen React unmount tanpa menyisakan informasi diagnostik maupun tombol pemulihan bagi pengguna.

---

### [2026-11-20] Penataan Ulang React Hooks di OvertimeFinalizeModal & Penyediaan Root Global Error Handler

**Konteks:**
Pengguna tetap mengalami crash layar putih (*Application error: a client-side exception has occurred*) saat hendak memfinalisasi lembur di `/absensi/admin/overtime`. Investigasi mendalam menemukan pelanggaran React Rules of Hooks di `OvertimeFinalizeModal.tsx` di mana hook `useMemo` diletakkan setelah conditional return `if (!mounted) return null`.

**Keputusan:**
1. **Unconditional Top-Level React Hooks**:
   Semua hook (`useState`, `useEffect`, `useMemo`, `useApiMutation`) di seluruh komponen modal WAJIB dieksekusi di bagian teratas komponen secara konsisten tanpa ada conditional return di antaranya. Deklarasi `payoutOptions` dipindahkan ke atas sebelum guard mount.
2. **Penyediaan `src/app/global-error.tsx`**:
   Menyediakan error boundary paling luar di tingkat root Next.js App Router dengan tag `<html>` dan `<body>` tersendiri agar setiap error unhandled tidak pernah menampilkan layar putih default Next.js lagi.
3. **Hardening Snippet Card Overtime**:
   Menyelimuti akses array `tasks` dan `proofImages` dengan pengecekan aman agar tidak ada throw TypeError pada sesi lembur tanpa task valid.

---

### [2026-11-23] Kustomisasi Dinamis Rasio Bobot Pilar KPI (Grup Performance vs Personality)

**Konteks:**
Sebelumnya, rasio pilar utama penilaian KPI terkunci statis (*hardcoded*) pada 70% Grup Performance dan 30% Grup Personality di rumus perhitungan `calcWeightedScore` (`src/lib/utils.ts`) dan antarmuka UI. Kantor memberlakukan pembaruan kebijakan di mana porsi antara grup Performance dan Personality harus dapat di-custom secara bebas (misal 50:50, 60:40, 80:20), baik secara global ke seluruh staf aktif maupun individual per staf.

**Keputusan:**
1. **Migrasi Database PostgreSQL & Drizzle Schema (`0025_kpi_settings_group_weights.sql`)**:
   - Menambahkan kolom `performance_weight` (integer NOT NULL DEFAULT 70) dan `personality_weight` (integer NOT NULL DEFAULT 30) pada tabel `kpi_settings`.
2. **Perhitungan Server Dinamis (`src/lib/utils.ts` & `src/server/dal/assignments.ts`)**:
   - Rumus akhir KPI `calcWeightedScore` diperbarui:
     $$\text{finalTotal} = \left(\text{performanceTotal} \times \frac{\text{weights.performance}}{100}\right) + \left(\text{personalityTotal} \times \frac{\text{weights.personality}}{100}\right)$$
     dengan fallback default aman 70% dan 30%.
   - Validasi ketat di DAL dan API (`PUT /api/kpi-settings`): rasio utama harus bilangan bulat 0..100 dan `performance_weight + personality_weight === 100`.
3. **Antarmuka Interaktif Pengaturan Rasio**:
   - Di modal Bobot KPI Global & Individual (`/absensi/admin/staff` & `/dashboard/hr/employees`): Ditambahkan kontrol rasio pilar utama interaktif yang otomatis menyeimbangkan persentase pilar (total selalu 100%).
   - Teks label header grup berubah secara dinamis mengikuti persentase aktif: `Grup Performance (X%)` dan `Grup Personality (Y%)`.
   - Grid rincian penilaian (`ExpandableStaffGrid.tsx`) menampilkan label persentase dinamis untuk masing-masing pilar.

---

### [2026-11-25] Sinkronisasi Otomatis Mutasi Divisi Staf ke Penugasan KPI Aktif

**Konteks:**
Staf Noah Jeremy dipindahkan ke divisi HYPE di pertengahan bulan November 2026 melalui menu Data Staf (`/absensi/admin/staff`), namun di dashboard KPI Kualitas Eksekutif (`/dashboard/executive/quality`), staf masih terdaftar di bawah divisi Project Campaign. Investigasi menemukan bahwa penugasan KPI bulanan (`kpi_assignments`) menyimpan kolom `department_id` tersendiri yang tidak otomatis tersinkron saat profil karyawan dimutasi di tabel `users`.

**Keputusan:**
1. **Perbaikan Data Historis Berjalan**:
   Meng-update 49 baris `kpi_assignments` Noah Jeremy di bulan November 2026 langsung ke UUID divisi HYPE di database VPS (`db_hr_system`).
2. **Sinkronisasi Otomatis di Level DAL (`updateStaff`)**:
   Fungsi `updateStaff` di `src/server/dal/staff.ts` kini otomatis memperbarui kolom `departmentId` pada seluruh record `kpi_assignments` milik staf tersebut untuk bulan aktif (`year = currentYear AND month = currentMonth`) setiap kali `departmentId` diubah.
3. **Preservasi Riwayat Bulan Lampau**:
   Data penugasan KPI untuk bulan-bulan sebelum bulan berjalan tetap dipertahankan sesuai snapshot historis aslinya agar riwayat evaluasi masa lalu tidak terdistorsi.

---

### [2026-11-30] Fitur Koreksi Laporan KPI Khusus Executive dengan Audit Trail Lengkap

**Konteks:**
Sebelumnya, Executive hanya dapat memonitor realisasi harian staf secara pasif (read-only) pada halaman Aktivitas Harian (`/dashboard/executive/activity`). Jika terdapat kesalahan input data aktual di tanggal tertentu (misalnya tanggal 27 November terisi 27 dan ingin dikoreksi menjadi 30), Executive harus meminta staf untuk merevisi mandiri lewat akun staf. Di sisi lain, bila ada koreksi langsung dari manajemen tingkat atas, dibutuhkan mekanisme pencatatan audit log yang transparan agar setiap perubahan angka, aktor, dan alasannya dapat ditelusuri per baris laporan.

**Keputusan:**
1. **Tabel Audit Log Terisolasi (`daily_report_audit_logs`) via Migrasi 0026**:
   - Dibuat tabel `daily_report_audit_logs` untuk mencatat riwayat perubahan nilai laporan harian.
   - Kolom mencakup: `id`, `daily_report_id`, `assignment_id`, `actor_id`, `actor_name`, `actor_role`, `previous_value`, `new_value`, `previous_notes`, `new_notes`, `reason`, dan `created_at`.
   - Foreign key cascading delete ke `daily_reports`, `kpi_assignments`, dan `users`.
2. **Backend DAL & Otomatisasi Perhitungan (`src/server/dal/assignments.ts` & `PATCH /api/daily-reports`)**:
   - Fungsi `updateDailyReport` menerima metadata `actor` dan secara otomatis meng-insert record ke `daily_report_audit_logs`.
   - Total assignment (`actual_total`, capaian %, dan kategori performa) langsung dihitung ulang via `recalcAssignmentTotals(assignmentId)`.
   - Query `listReportsInRange` dan `listReportsForAssignment` menyertakan relasi `auditLogs` dalam satu batch query (bebas masalah N+1).
4. **Penghapusan Riwayat Audit & Rollback ke Normal (`DELETE /api/daily-reports/audit-logs`)**:
   - Disediakan endpoint `DELETE /api/daily-reports/audit-logs` dengan otorisasi khusus `executive` dan `developer`.
   - Mengambil log pertama (`asc(createdAt)`) untuk mengetahui nilai asli semula (`previous_value`).
   - Jika opsi `revertValue: true` dipilih, nilai laporan di-rollback ke angka asli sebelum diedit dan total capaian KPI dihitung ulang (`recalcAssignmentTotals`). Seluruh riwayat audit log laporan dihapus sehingga badge riwayat hilang dan baris laporan kembali bersih/normal seperti semula.

---

### [2026-11-30] Sinkronisasi Target dan Persentase KPI Evaluasi (Quality, Lead Tim, HR)

**Konteks:**
Terdapat anomali pada KPI Lead Tim dan Kualitas di mana staf dengan nilai aktual 4 pada target 5 (skala 1–5) menampilkan persentase `4.0%` (Critical) alih-alih `80.0%` (Good). Selain itu, di halaman Evaluasi Kualitas (`/dashboard/executive/quality`), baris KPI tersebut menampilkan `Aktual 4.0% / 100.0%` padahal target penugasan yang sebenarnya adalah 5.

**Akar Masalah:**
1. Di database `monthly_scores`, kolom `monthly_target` tersimpan bernilai `100.00` (akibat default template form penilaian lama), sedangkan di `kpi_assignments` targetnya sudah diselaraskan ke `5.00`.
2. Di DAL `src/server/dal/quality.ts`, `listQualityRows` memprioritaskan `scoreTarget` dari `monthly_scores` di atas `monthlyTarget` dari `kpi_assignments`, sehingga mengunci target ke 100 dan menghitung $4 / 100 = 4\%$.
3. Di DAL `src/server/dal/assignments.ts`, `mapAssignmentRow` mengambil `achievementPercentage` langsung dari `monthlyScores` tanpa memeriksa apakah `target > 0`.
4. Di `ExpandableStaffGrid.tsx`, `displayPct` untuk KPI tipe evaluasi (`isEval`) memotong kalkulasi `(actual / target) * 100` dan mengandalkan persentase denormalisasi `a.achievementPercentage`.
5. Format teks di antarmuka Evaluasi Kualitas selalu memanggil `formatPercentage()` terlepas dari unit KPI (angka skala 1–5 diformat menjadi `4.0% / 5.0%`).

**Keputusan:**
1. **Migrasi Database 0027 (`0027_sync_monthly_scores_targets.sql`)**:
   - Menyelaraskan target seluruh KPI Lead Tim skala 1–5 ke `5.00`.
   - Menyelaraskan `monthly_scores.monthly_target` ke `kpi_assignments.monthly_target` dan menghitung ulang `achievement_percentage` secara presisi: `ROUND((actual_total / monthly_target) * 100, 2)`.
   - Menyinkronkan denormalisasi `kpi_assignments.actual_total`, `achievement_percentage`, dan `performance_category` dari `monthly_scores`.
2. **Koreksi Logika DAL Terpusat**:
   - `src/server/dal/quality.ts`: `listQualityRows` kini selalu menjadikan `kpi_assignments.monthly_target` sebagai target utama. `setQualityScore` otomatis memperbarui `performanceCategory` di `kpi_assignments`.
   - `src/server/dal/assignments.ts`: Jika `target > 0`, `achievementPercentage` selalu dihitung ulang `(actualTotal / target) * 100`. Fungsi `recalcAssignmentTotals` kini menangani KPI evaluasi dari `monthlyScores` dan menjaga tabel `monthly_scores` tetap sinkron bila target diubah.
   - `src/server/dal/period.ts`: Mode periode dan bulan kini menghitung `pct` evaluasi secara konsisten dari target penugasan.
3. **Format Presisi di UI**:
   - `ExpandableStaffGrid.tsx`: `displayPct` dihitung dari `(displayActual / monthlyTarget) * 100` bila `monthlyTarget > 0` untuk semua tipe KPI.
   - Halaman Evaluasi Kualitas (`executive/quality`, `head/quality`, `hr/quality`, `hr/evaluasi-hr`): Menyesuaikan format tampilan dengan unit KPI (`formatScoreValue`), sehingga skala 1–5 tampil `4 / 5` dan placeholder `Skala 1-5`, sedangkan persentase tampil `90.7% / 100.0%` dan placeholder `Nilai %`.

---

### [2026-12-23] Pemisahan Struktur Perusahaan (NovaCore Holding, TNT, HYPE) dan Divisi Per Perusahaan

**Konteks:**
Sebelumnya seluruh entitas organisasi disimpan datar di tabel `departments` tanpa pemisahan perusahaan, sehingga divisi lintas perusahaan (seperti `Project Campaign`, `Sales`, `Account Executive`, `Campaign Admin` yang ada di TNT maupun HYPE) tidak bisa dibedakan, sementara `HYPE` tersimpan sebagai satu nama divisi.

**Keputusan:**
1. **Memanfaatkan `companyEnum` Eksisting (`Nova`, `TNT`, `Hype`) via Migrasi 0028**:
   - Menambahkan kolom `company` dan `is_active` pada tabel `departments`, serta `company` pada tabel `users`.
   - Mengganti unique constraint global `departments_name_unique` menjadi unik per `(company, name)` (`departments_company_name_unique`).
2. **Preservasi 100% History KPI, Absensi, & Cuti**:
   - Record `departments` lama tidak pernah di-`DELETE` jika masih memiliki referensi di `kpi_assignments` atau `users` (`deleteDepartment` otomatis melakukan soft-archive `is_active = false`).
   - Divisi lama `HYPE` & `GOAT` diarsipkan (`is_active = false`), `Finance & HR` di-rename menjadi `Finance` (Holding `Nova`), `BRAND` menjadi `Project Brand` (`TNT`), dan dibuatkan divisi baru `HR & Legal`, `IT` (`Nova`), `Content Creator Lampung`, `Campaign Admin`, `Sales` (`TNT`), serta `Project Campaign`, `Account Executive`, `Recruitment`, `Campaign Admin` (`Hype`).
   - Marcella Dian Mutiara & Nadya Hairulnisa dipindahkan ke `HR & Legal` (`Nova`) tanpa mengubah history KPI bulan-bulan sebelumnya.
3. **Sinkronisasi Otomatis & Pencegahan Tabrakan Nama Divisi**:
   - `updateStaff` otomatis menyinkronkan `users.company` dan `payroll_staff_settings.company` saat divisi staf diubah.
   - Overview KPI, Evaluasi Kualitas, Divisi, Pengaturan Lokasi Absensi, dan Kelola Karyawan kini menampilkan label `[Perusahaan] · [Divisi]` serta filter perusahaan agar divisi bernama sama di TNT dan HYPE tidak tergabung.




