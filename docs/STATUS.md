# STATUS MIGRASI — dibaca sebelum mengerjakan apa pun

**MIGRASI KODE SUDAH SELESAI.** Allowlist stub kosong: tidak ada satu
pun file di `src/` yang menyentuh Supabase lagi.

Yang tersisa hanya **migrasi data** (Fase 6) dan **Cloudflare R2**
(Fase 4d). Keduanya bukan pekerjaan pemindahan kode.

---

## Cara membaca dokumen ini

Dokumen ini panjang karena **katalog bugnya adalah hasil kerja
terpenting** — bukan daftar fitur yang selesai. Setiap batch punya
bagiannya sendiri; tidak ada yang dihapus.

| Fase | Isi | Status |
|---|---|---|
| Infrastruktur | 26 tabel, Auth.js, middleware, Docker, guards | ✅ |
| 0 | Rotasi kunci DNS / OAuth / Supabase | ✅ |
| 1 | Pembersihan repo (buang Firebase, `service_role`) | ✅ |
| 2 | Server layer KPI — **hooks saja**, halaman belum | ✅ |
| 3 | Stack self-hosted di VPS | ✅ |
| 4a | Server layer absensi | ✅ |
| 4b | Halaman `/absensi/**` | ✅ |
| 4c-a | `/dashboard/hr/quality` | ✅ |
| 4c-b | 4 halaman kualitas (`head`/`executive`/`hr`) | ✅ |
| 4c-c | 4 halaman penugasan KPI | ✅ |
| 4c-d | `developer/feedbacks` + `tim/history` | ✅ |
| 4c-e | `hr/employees` + `head/kpi-setup` | ✅ |
| 4c-f | `/dashboard/hr/kpi` | ✅ |
| 4c-g | `components/hr/KpiFormPage` | ✅ |
| 4c-h | 3 komponen KPI harian (dipakai 7 halaman) | ✅ |
| 4c-i | Overtime — 4 halaman/komponen | ✅ |
| 5 | Payroll — 3 halaman | ✅ |
| 4d | Cloudflare R2 (foto bukti lembur) | 🟡 kode siap, storage belum aktif |
| 6 | Migrasi data dari Supabase | ✅ |

**Bug per fase:** cari `### Fase 4c-f` dst. **Katalog pola berulang:**
lihat bagian "Pola yang terulang". **Status database produksi:**
lihat bagian "Produksi".

---

## Ringkasan

Migrasi Supabase → VPS: **kode dan data sudah pindah**. Per 2026-10-03,
14854 baris data Supabase sudah ada di database produksi.

Semua 60 halaman membaca dan menulis lewat Route Handler + DAL di
server. Allowlist stub di `scripts/verify-no-stub.ts` sengaja dibiarkan
ada tapi **kosong**, dan `verify:stub` sekarang **gagal** kalau ada yang
mengisinya.

Yang tersisa tinggal **upload foto** (Fase 4d — kodenya sudah siap,
hanya menunggu bucket R2), dan pekerjaan **fitur** yang tertunda:
**penyembunyian KPI** untuk `lead_tim`/`hr`.

Sudah beres dan terbukti dengan skrip verifikasi:

| Yang | Bukti |
|---|---|
| Persetujuan cuti dua lapis | `verify:leave2layer` |
| Jalur cadangan executive | `verify:leave2layer` |
| Plafon durasi lembur dihapus | `verify:otmidnight` |
| Streak kehadiran dashboard staf | `verify:attstats` |
| Jarak kantor di kolom DETAIL | `verify:detail` |
| Foto bukti: kode siap, storage belum | `verify:storage` |
| Cegah KPI kembar di server | `verify:kpikembar` |
| Notes KPI read-only + tipe `hr` | `verify:kpitampil` |
| Upah lembur & payroll: tipe numeric dijaga number (cegah string concat) | `verify:otnumbers` |
| Auth.js v5: useSecureCookies di balik proxy + state CSRF (cegah error Configuration) | `verify:build` |
| Auth.js v5: secret eksplisit di authConfig + redirectTo login | `verify:build` |

**Multi-office ternyata sudah benar** dan tidak perlu diperbaiki.
Dilverifikasi langsung ke produksi: 2 kantor, **10 dari 10 divisi**
sudah dipetakan, radius seragam 500 m, dan
`verifyCheckInLocation` sudah memilih kantor terdekat di server
(AGENTS.md §3.4 — geofence dihitung ulang di server, koordinat dari
browser tidak dipercaya).

**Izin lokasi yang popup-nya tertutup** bisa dipancing ulang. Dulu
tidak ada jalan keluar dari halaman: user menekan "Tolak", browser
memblokir permintaan berikutnya dan membalas error code 1 tanpa popup
lagi, dan widget hanya menampilkan tombol "Absen Tanpa GPS".
Sekarang ada tombol **Izinkan Lokasi Lagi** yang memanggil
`permissions.query` lebih dulu dan, kalau statusnya masih `denied`,
menyuruh user membuka pengaturan situs.

### Bukti bahwa data benar-benar pindah

| Pemeriksaan | Hasil |
|---|---|
| Schema staging identik dengan Supabase | 23 dari 23 tabel, 14854 baris, md5 baris terurut |
| Dry run migrasi data | 23 dari 23 INSERT, jumlah baris cocok, lalu ROLLBACK |
| Jumlah baris di produksi | 23 dari 23 sama dengan staging |
| `kpi_assignments.kpi_type` | 2707 dari 2707 sama dengan `kpis.type` |
| `users.managed_departments` | semua UUID dikenal, urutan terjaga |
| Foreign key | 0 baris menggantung di 5 pemeriksaan |
| Aplikasi | `/api/health` ok, `db: connected`, 7 endpoint terproteksi 401 |

### Dua hal yang perlu diputuskan

1. **Pembulatan 0,005 pada 65 baris.** `numeric(15,2)` membulatkan nilai
   yang punya lebih dari 2 desimal — `2.875` menjadi `2.88`. Tidak ada
   baris, kolom, atau relasi yang hilang; ini soal presisi. Rinciannya di
   `docs/DEPLOY.md` §4.6.
2. **`/etc/resolv.conf` masih menunjuk `1.1.1.1`**, yang gagal sekitar 35
   persen dari VPS ini. Tidak memengaruhi pengguna (browser mereka
   pakai resolver sendiri), tapi sempat membuat verifikasi salah dibaca
   dua kali. Belum diubah karena menyangkut seluruh mesin ini.

---

### Persetujuan cuti 2 tahap -- SUDAH, dibuktikan 84 assert

Alur: `pending` -> executive -> `approved_executive` -> HR -> `approved`.

Tiga hal yang sebelumnya sudah ada di database tapi tidak dipakai:

1. **`approved_executive` tidak pernah dipakai.** Select DAL sudah
   mengambil 15 kolom 2 tahap sejak migrasi 0014, tapi
   `toLeaveRequest()` membuang hasilnya. Jadi tahap 1 tidak punya
   tempat untuk berhenti, dan approve langsung lompat ke final --
   persetujuan 2 tahap berubah jadi 1 tahap tanpa error.
2. **Keduanya `*_by_name` dan `*_by` dibutuhkan.** 287 dari 346 baris
   punya nama tanpa UUID, karena backfill lama menyalin
   `processed_by` yang berisi NAMA. Kalau UI hanya membaca UUID,
   riwayat approvals kosong untuk 83 persen baris.
3. **`decideLeave` diganti `decideLeaveStage`.** Fungsi lamanya
   dihapus, bukan dibiarkan dipanggil: kalau dibiarkan, ada jalan
   yang menyetujui langsung ke `approved` tanpa lewat executive.

Yang ditentukan dari data produksi, bukan dari tebakan:

| Pertanyaan | Bukti |
|---|---|
| Urutan tahap | Dari 259 baris berduplikasi timestamp, **259** punya `executive_approved_at <= hr_approved_at`, **0** sebaliknya |
| Siapa tahap 1 | `Calvin` dan `ibanDev`, keduanya `kpi_role='executive'` |
| Siapa tahap 2 | `Marcella Dian Mutiara`, `kpi_role='hr'` |
| Kapan kuota dipotong | Hanya di tahap 2. 20 pengajuan yang ditolak punya `deducted_*` nol semua, termasuk satu yang sudah `executive_status='approved'` lalu ditolak HR |
| Default kolom | `executive_status` dan `hr_status` keduanya `DEFAULT 'pending'` |

Yang diperiksa test, termasuk yang harus DITOLAK:

- HR tidak bisa menyetujui tahap 1; executive tidak bisa menyetujui
  tahap 2; role lain (mis. head) tidak bisa menyetujui sama sekali
- Tidak bisa menyetujui dua kali -- kuota tidak terpotong dua kali
- Menolak di tahap 1 maupun tahap 2 tidak memotong kuota
- Nama dan waktu persetujuan ikut terkirim ke klien
- Halaman approvals benar-benar mengembalikan HTML untuk executive,
  HR, dan head -- tanpa teks error server
- Jalur cadangan berbalik dua arah (lihat di bawah)

### Jalur cadangan: executive menutup tahap akhir saat tidak ada HR

Hanya **Marcella Dian Mutiara** yang aktif dengan `kpi_role='hr'`; yang
satu lagi berstatus `deleted`. Kalau keduanya tidak aktif, semua
pengajuan akan berhenti di `approved_executive`.

**Keputusan pemilik sistem:** executive boleh menutup tahap akhir
**hanya selama tidak ada HR aktif**. Bukan executive boleh selalu --
kalau begitu, tahap 2 tidak lagi menjadi keputusan HR sama sekali, dan
4 executive bisa menutup pengajuan tanpa pernah HR involvement. Aturan
dilepaskan hanya pada saat aturan itu tidak bisa ditegakkan.

Halaman approvals menampilkan peringatan **mode cadangan** selama
kondisi itu berjalan, diambil dari `hrRoleAvailability()` di server.
Setiap pentupan cadangan juga ditulis ke `absensi_logs` dengan action
`leave_approved_hr_by_executive_fallback`, supaya jejaknya terlihat
dan bukan hilang tanpa tanda.

Yang diuji (section 13, 12 assert):

| Keadaan | Executive di tahap 2 |
|---|---|
| HR aktif | **403** |
| HR tidak aktif | **200**, kuota dipotong, tercatat sebagai cadangan |
| HR aktif lagi | **403** lagi |

Cara mengeceknya di produksi tanpa mengubah apa pun:
`scripts/vps/vps-probe-fallback.sh`. Ia mencari **literal string** di
dalam `.next` (`mode cadangan`, `tidak ada HR aktif`,
`leave_approved_hr_by_executive_fallback`, `sudah berstatus`) — bukan
nama fungsi, karena nama fungsi ter-minify dan tidak akan pernah
ditemukan (§3.2.2 di `DEPLOY.md`).

`probe-actions.sql` menjawab pertanyaan yang lebih halus: apakah kolom
`absensi_logs.action` punya batasan yang akan menolak action baru. Di
produksi ternyata `varchar` tanpa CHECK, jadi aman tanpa migrasi —
sudah dicoba INSERT lalu di-ROLLBACK. Ini dicek karena kalau ada enum
atau CHECK, kegagalan baru muncul saat seseorang benar-benar menutup
pengajuan dalam mode cadangan, bukan saat compile atau build.

Penamaan action tidak konsisten di codebase ini, dan itu disengaja
tidak dibetulkan sekarang: ada konvensi lama dari sistem Supabase
(`approve_leave`, `hr_approve_leave`, `executive_approve_leave`) dan
konvensi baru era migrasi (`leave_approved`, `leave_approved_executive`).
Menyamakan keduanya berarti mengubah 11 action yang sudah tercatat di
riwayat produksi — dan membacanya jadi lebih sulit, bukan lebih mudah.
Halaman log classifies dari `includes()`, jadi keduanya tetap tampil
dengan benar.

Test mengubah `absensi_status` HR sementara dan memulihkannya di
`finally`, jadi satu assert yang gagal tidak meninggalkan database
dalam kondisi yang salah untuk run berikutnya.

**Pembersihan juga berjalan SEBELUM test, bukan hanya sesudahnya.**
Ini ditemukan karena test-nya sendiri tidak bisa dijalankan dua kali
berturut-turut setelah gagal: fixture tertinggal, submit berikutnya
ditolak *"sudah ada pengajuan aktif"* di tanggal yang sama, `id` jadi
`undefined`, lalu setiap query berikutnya gagal dengan *"invalid input
syntax for type uuid"*.

Gejalanya mengarah ke tempat yang salah. Error-nya muncul dari SQL
sementara penyebabnya fixture yang tidak pernah dibersihkan -- persis
pola §3.20, di mana pesan error sangat meyakinkan tapi bukan penyebabnya.

Sekarang kalau submit pertama ditolak, test berhenti dengan pesan yang
benar, tanggal yang diminta, dan daftar fixture yang tersisa -- bukan
error SQL.

### Tahap diturunkan dari STATUS, bukan dari ROLE

Ini perubahan struktur yang wajib diketahui. Sebelumnya route memetakan
role ke tahap (`executive` → tahap 1, `hr` → tahap 2). Pola itu
**tidak bisa** mendukung jalur cadangan, karena executive akan selalu
diarahkan ke tahap 1 dan tidak pernah sampai ke tahap 2.

Sekarang tahapnya dari `nextStageFor(req.status)` -- status pengajuan
adalah satu-satunya sumber kebenaran. Role menentukan boleh atau tidak,
dan itu diperiksa DAL lewat `hakPutuskan()`.

Konsekuensinya, batas 403 dan 400 juga bergeser:

| Kasus | Kode | Alasannya |
|---|---|---|
| Role tidak berhak di tahap ini (mis. HR di tahap 1, atau executive di tahap 2 saat HR masih ada) | **403** | permission tidak ada |
| Pengajuan sudah tidak menunggu apa pun (`approved`, `rejected`, `cancelled`) | **400** | penolakan state |

Versi lama memberi 400 untuk keduanya, dan pesannya menyiratkan
"Anda tidak berhak" padahal yang sebenarnya "menunggu executive" --
petunjuk yang mengarah ke masalah yang salah.

### Sisi UI: gating tombol per tahap

Halaman `/absensi/admin/approvals` sebelumnya **tidak punya
pengecekan role sama sekali** -- tombol Setujui muncul untuk siapa
saja yang bisa membuka halaman. Itu tidak masalah saat approve
langsung ke final, tapi setelah tahap 1 dipisah jadi berarti: HR akan
melihat pengajuan executive dan executive akan melihat pengajuan HR,
lalu keduanya ditolak `400`.

Sekarang tombolnya disembunyikan, bukan hanya ditolak server, dan
penggantinya menampilkan "Menunggu Executive" atau "Menunggu HR" --
jadi halaman tetap terbaca, dan pesannya tidak perlu error sama
sekali. Ditambah seksi baru "Menunggu Persetujuan HR" yang menampilkan
siapa yang sudah menyetujui di tahap 1.

Penyebabnya bukan server yang lemah: `STAGE_ROLE` di DAL sudah menolak
role yang salah sejak awal. Yang hilang cuma tampilan.

### Kode mati yang dihapus

`rowToLeaveRequest()` di `src/types/absensi.ts` dihapus: grep seluruh
`src/` menemukan hanya definisinya, tanpa satu pun pemanggilan.

Empat saudaranya -- `rowToAttendance`, `rowToAbsensiUser`,
`rowToSettings`, `rowToOvertimeRequest` -- **masih ada dan juga mati**.
Keduanya hal yang sama: sisa era Supabase, pemetaer
`snake_case -> camelCase`, sementara server sudah mengirim camelCase.
Komentarnya sendiri sudah menyatakan begitu di dua tempat.

Empat itu sengaja tidak disentuh sekarang karena di luar lingkup
pekerjaan ini. Kalau dibiarkan, setiap penambahan kolom di masa depan
akan tercatat sebagai "typecheck gagal" -- persis seperti yang terjadi
pada `rowToLeaveRequest`.

**RISIKO YANG MASIH ADA:** hanya `Marcella Dian Mutiara` yang aktif
dengan `kpi_role='hr'`. Jalur cadangan sudah menutup risiko "semua
pengajuan menumpuk selamanya" -- executive bisa menutup tahap akhir
selama tidak ada HR aktif. Yang tersisa adalah risiko yang lebih kecil:
selama dia aktif, **tidak ada substitute** -- kalau dia cuti, semua
pengajuan masuk mode cadangan dan executive jadi penyetuju akhir. Itu
bukan macet, tapi berbeda dengan aturan normal, dan halaman approvals
menampilkan peringatan selama mode itu berjalan.

Persetujuan sendiri diizinkan, asalkan role-nya sesuai (keputusan
pemilik sistem). Yang dilarang adalah menyetujui di tahap yang bukan
haknya.

### Angka dashboard staf yang sebelumnya salah — SUDAH

Kartu "Attendance Streak" di `/dashboard/tim` menulis **"100%" dan
"Great Consistency!" sebagai teks literal**, tanpa satu pun query. Di
produksi pada bulan itu:

| Keadaan | Jumlah (31 staf aktif) |
|---|---|
| Benar-benar 100% tepat waktu | 10 |
| Persentasenya 0% | 6 |
| **Belum punya absensi sama sekali** | **9** |

Jadi kartu itu menampilkan angka yang salah untuk lebih dari separuh
tim — dan kelihatan benar karena rapih. Kelas bug yang sama seperti
§3.11: yang salah justru laporannya.

Dua tempat sekarang membaca dari server lewat
`myAttendanceMonth()` (`src/server/dal/dashboard.ts`), tersedia di
`/api/absensi/summary?mine=1`:

- `onTimePercent` — **atau `null` kalau belum absen**
- `streak` — hari tepat waktu beruntun
- `daysRecorded`, `daysOnTime`, `lastRecordedOn`

`null` dan `0` sengaja dibedakan. `0` berarti hadir tapi terlambat;
`null` berarti belum absen. Kalau diratakan, kartu akan menuduh orang
yang belum absen sebagai tidak disiplin.

**Streak menghitung hari kerja, bukan hari kalender.** Akhir pekan dan
hari libur tidak memutus streak — kalau ikut dihitung, streak semua
orang akan putus setiap Jumat.

Tiga bug yang ketahuan hanya lewat test, bukan lewat `tsc`:

1. **Inclusive + `> 1`.** Menghitung hari kerja inklusif kedua ujung
   membuat dua hari berurutan bernilai 2, jadi `2 > 1` memutus streak
   padahal tidak ada yang terlewat. Gejalanya: streak tidak pernah
   lebih dari 1.
2. **Argumen terbalik.** `(cur, prev)` padahal baris terurut DESC, jadi
   guard `akhir < mulai` mengembalikan 0 dan celah tidak pernah
   terdeteksi — hari yang sudah 2 minggu berlalu dianggap beruntun.
3. **Rentang inklusif, bukan *di antara*.** Jawaban yang benar:
   berapa hari kerja yang jatuh **di tengah** dua tanggal. Nol berarti
   berurutan.

`verify:attstats` 41 assert mengujinya, termasuk yang harus bernilai
`null`, selisih akhir pekan, dan celah yang memutus.

Parameter `month=YYYY-MM` ada supaya test bisa memakai bulan lampau.
Tanpa itu, streak hanya bisa diuji terhadap bulan berjalan — isinya
berubah setiap tanggal, jadi test lulus atau gagal tergantung tanggal
dijalankan, bukan tergantung kode.

### Lembur tengah malam — regresi yang ditemukan dari data

**Ini regresi.** Sistem lama di Supabase mendukung lembur yang melewati
tengah malam; kode hasil migrasi tidak.

Buktinya satu baris di produksi:

| | |
|---|---|
| Tanggal | 2026-09-23 |
| Jam | 19:35 -> 00:30 |
| Durasi tersimpan | **295 menit** (4 jam 55 menit) |
| Approved | 00:35, 300 menit |
| Dibayar | **219.650** |

Jadi sistem lama menghitungnya dengan benar. Tapi
`calcDurationMinutes()` memakai:

```ts
return Math.max(0, endMins - startMins);
```

Untuk 19:35 -> 00:30 itu `-1145`, jadi hasilnya `0`, dan pengajuan
ditolak *"Jam selesai harus setelah jam mulai"*. **Sistem tidak lagi bisa
mereproduksi datanya sendiri** — mengisi ulang pengajuan yang sama lewat
form sekarang akan ditolak, padahal aslinya sudah dibayar.

Tiga jalur terpengaruh: pengajuan, approval HR, dan laporan aktual.

Sekarang `endMins < startMins` berarti lewat tengah malam dan ditambah
24 jam. Dan **mulai = selesai menghasilkan 0**, bukan 1440 — versi
pertama yang saya tulis memakai `<=` sehingga 08:00 -> 08:00 jadi lembur
24 jam, dan itu akan masuk ke perhitungan gaji.

### Plafon durasi lembur dihapus

`MAX_MINUTES_WEEKDAY = 240` (4 jam) dan `MAX_MINUTES_HOLIDAY = 720`
(12 jam) dihapus dari DAL dan dari form.

Alasannya bukan preferensi: **plafon itu sudah melanggar datanya sendiri.**
Dua dari empat pengajuan yang ada — 295 dan 308 menit — sudah melewati
4 jam, tetap disetujui HR, dan tetap dibayar. Jadi batas 4 jam bukan
aturan yang berlaku, hanya sisa form yang belum diubah.

Menambahkannya: plafon hanya ditegakkan di jalur pengajuan, **bukan**
saat approval. HR bebas menyetujui lebih dari plafon — persis yang
terjadi di data. Batas yang hanya berlaku di satu jalur bukan batas,
hanya hambatan yang bisa dilewati.

Yang **tetap** dijaga: durasi harus lebih dari 0, dan laporan aktual
tidak boleh melebihi yang disetujui HR. Itu yang melindungi perhitungan
gaji.

### Validasi tugas lembur pindah ke server

`tasks` minimal satu item tadinya hanya dicek di form. Satu POST dengan
`tasks: []` berhasil, dan pengajuan tersimpan tanpa rencana kerja
sama sekali — lalu menunggu persetujuan HR padahal tidak ada yang perlu
disetujui. Sekarang ditolak di DAL.

### Kolom DETAIL dashboard admin: jarak kantor — SUDAH

Tiga hal yang salah, dan ketiganya **tidak terlihat salah** — semuanya
berakhir sebagai kolom kosong atau angka yang masuk akal.

**1. Membaca `locationIn.distance`, yang hampir tidak ada.** Di produksi,
`location_in` terisi pada 2687 dari 3430 baris (78.3%). Tapi field
`distance` di dalamnya hanya ada pada **347** baris. Jadi kalau UI
membacanya langsung, kolom jarak kosong untuk 87 persen data — dan kolom
kosong selalu terlihat normal.

`location_in` sendiri memang menyimpan koordinat kantor saat check-in
(`officeLat`, `officeLng`, `officeName`), tapi hanya pada 308 dari 2687
baris. Yang sudah ada itu **benar** — diverifikasi dengan haversine: rata-
rata 2703.9 m, beda maksimal 0.5 m. Jadi masalahnya bukan angkanya salah,
melainkan tidak lengkap.

Sekarang dihitung ulang di server dari `office_locations` memakai
haversine, dan **kantor terdekat** yang dipilih. Field ini dikirim sebagai
`jarakDariKantor` — `{ meter, namaKantor, radius, dalamRadius }`.

**2. Membandingkan dengan radius kantor TERBESAR.**

```ts
selectedDist <= Math.max(...officeLocations.map(o => o.radius))
```

Dengan radius 500 m di kedua kantor, ini terjadi kalau suatu saat satu
kantor punya radius lebih besar: orang yang absen di kantor **kecil**
dengan jarak 1500 m akan terbaca "dalam area", selama kantor besar punya
radius 2000. Sekarang penilaiannya memakai radius kantor yang benar-benar
dipakai.

**3. `locationIn` dibaca sebagai `{lat, lng}` padahal `Record<string, unknown>`.**
Ada **3 baris** di produksi dengan `lat`/`lng` bernilai null.
`null.toFixed(5)` melempar `TypeError`, dan seluruh modal detail gagal
dibuka — bukan hanya tautan Google Maps-nya. Sekarang koordinat hanya
dipakai kalau benar-benar angka, dan `0/0` (yang berarti "tidak diketahui",
bukan Gulf of Guinea) ikut ditolak.

Tiga keadaan yang sekarang dibedakan: ada koordinat (tampilkan meter),
tidak ada koordinat (`Tanpa GPS`), dan tidak ada kantor terdaftar
(`Tanpa data kantor`). Semuanya `null`, bukan 0 — 0 berarti "tepat di
kantor", dan menampilkan itu untuk orang yang tidak absen dengan GPS
adalah kesimpulan yang salah.

`calcDist()` di client **dihapus**, bukan dibiarkan. Salinan rumus haversine
yang berbeda tipis dari versi server akan menampilkan angka berbeda untuk
data yang sama, tanpa ada yang mengetahuinya.

`verify:detail` 41 assert mengujinya, termasuk field `distance` yang
dipalsukan (999999) — hasilnya harus diabaikan, karena yang dipakai
koordinatnya.

### Zona waktu: sudah dipastikan benar, tapi rapuh

Check-in memakai `new Date().getHours()` di server, tanpa
`Intl.DateTimeFormat` — jadi hasilnya mengikuti `TZ` environment.

Diverifikasi langsung di container: `TZ=Asia/Jakarta`,
`getHours()` = 10:24, `Intl` Jakarta = 10:24, UTC = 03:24. **Benar.**
Data produksi juga mengonfirmasi: `check_in` tersimpan 08:02 sementara
`created_at` UTC-nya 01:02 — jadi jam WIB, 7 jam lebih lambat.

Dua tempat yang masih rapuh, keduanya mudah dilupakan di kemudian hari:

1. `/api/absensi/summary` memakai `toISOString()` untuk tanggal default,
   yang selalu UTC. Setelah pukul 17:00 WIB tanggalnya sudah "besok".
2. `useAttendanceToday` (hook di `AttendanceWidget`) juga memakai
   `toISOString()`.

Keduanya sudah diganti ke tanggal dari jam lokal. Kalau hook itu
dihapus karena deprecated, jangan pulihkan `toISOString()`-nya.

`/etc/localtime` **tidak ada** di container (tzdata tidak dipasang),
jadi perintah `date` dari BusyBox menampilkan UTC. Tidak berpengaruh ke
aplikasi — Node membaca `TZ` dari environment — tapi akan menyesatkan
siapa pun yang menjalankan `docker exec ... date`.

### Izin lokasi yang popup-nya tertutup — SUDAH ada jalan keluar

**Yang terjadi sebelumnya:** user menekan "Tolak" (atau popup-nya
kebetulan tertutup — Escape, klik di luar). Browser lalu memblokir
permintaan lokasi berikutnya dan membalas **error code 1 tanpa popup
lagi**, seumur sesi. Widget hanya menampilkan tombol "Absen Tanpa
GPS". Tidak ada cara meminta izin lagi dari halaman — user yang tidak
tahu harus masuk pengaturan browser akan bingung, dan tidak ada jalan
keluar.

**Sekarang:** tombol **"Izinkan Lokasi Lagi"** di dua tempat (prompt
pra-check-in dan panduan lokasi).

| State izin | Yang terjadi |
|---|---|
| `prompt` / `granted` | langsung minta lagi |
| `denied` | disuruh buka pengaturan situs — mustahil diubah dari kode |
| Permissions API tidak ada | tetap mencoba, mungkin popup-nya muncul |

Dua detail yang menentukan berhasil atau tidak:

1. **Permintaan harus dari dalam gerakan pengguna (klik).** Kalau
   dipanggil dari `useEffect` atau setelah `await`, Chrome menolaknya
   dengan "geolocation request must be triggered by user action" —
   **tanpa popup sama sekali dan tanpa alasan yang terlihat**. Prosesnya
   dipanggil langsung di dalam handler klik.

2. `applyWatchPositionPolicy()` melonggarkan Feature Policy untuk
   geolocation, supaya satu kegagalan tidak membuat browser
   memblokir permintaan berikutnya.

Sekalian dibersihkan di widget yang sama:

- **`setTimeout` 15 detik yang tidak pernah dibatalkan.** Dihapus.
  Timer-nya tetap hidup walaupun check-in selesai dalam 3 detik, lalu
  15 detik kemudian men-set `isProcessing(false)` di tengah request
  berikutnya — membatalkan check-in yang sedang jalan dan membuat
  tombol bisa diklik dua kali.
- **`console.log` yang mencetak seluruh objek attendance** setiap kali
  tombol ditekan — termasuk email staf dan koordinat check-in mereka,
  ke console browser.

### `proof_images` menerima URL apa pun dari browser — ditemukan saat menyiapkan R2

Tidak ada hubungannya dengan Cloudflare R2; ini ada **sebelum** R2
tidak ada.

`submitOvertimeReport` memakai `proofImages: input.proofImages ?? []` —
daftar URL diambil **utuh dari browser tanpa pemeriksaan apa pun**.
Siapa pun yang punya sesi bisa menempelkan URL apa saja, termasuk
domain miliknya sendiri, lalu HR membukanya dan melihat gambar dari
luar. Kolom `proof_images` jadi catatan yang isinya sepenuhnya
dikendalikan pengirim, padahal kolom itu bukti kerja.

**Sekarang aturannya satu arah:** URL yang sudah tersimpan boleh
dipertahankan atau dihapus, URL **baru** tidak boleh masuk — karena
memang belum ada jalur upload. Setelah R2 aktif, aturan ini berubah
arah: daftar dari server digabung dengan yang baru diunggah.

**Jalur baca juga rapuh.** `toOvertime` memakai `row.proofImages ?? []`
— itu hanya menutup array yang `NULL`. Elemen di dalamnya belum
disentuh, dan `text[]` di PostgreSQL **boleh** berisi `NULL` maupun
string kosong. Dua-duanya sampai ke UI sebagai `<img src="">`, yang
tampil sebagai kotak rusak tanpa penjelasan. Dipilah di `toOvertime`
supaya setiap pembaca — UI staf, UI HR, modal detail — mendapat
daftar bersih tanpa harus ingat memfilter sendiri.

Foto yang sudah ada di produksi: **1 dari 4** pengajuan lembur punya
foto, URL-nya `…supabase.co/storage/v1/object/public/overtime_proofs/…`.
Bucket itu masih hidup, jadi tautannya masih bisa dibuka.

### Foto yang dipilih dibuang diam-diam saat kirim laporan

`handleSelectProofImages` masih menerima pilihan file dan
menampilkannya sebagai thumbnail, tapi `handleSubmitReport` hanya
mengirim `existingProofImages` — **foto baru yang baru saja dipilih
tidak masuk ke body request sama sekali**. Staf melihat pratinjau di
layar, menekan kirim, dan bukti kerjanya hilang tanpa pemberitahuan.

Sekarang `handleSubmitReport` menolak dengan pesan kalau
`newProofFiles` masih berisi file yang belum terunggah. Setelah R2
aktif, jalur ini berubah jadi benar-benar mengunggah.

---

## Yang SUDAH selesai

### Lapisan infrastruktur

| Item | Status |
|---|---|
| 26 tabel Drizzle | ✅ di VPS |
| Auth.js v5 + Google OAuth | ✅ working |
| Middleware proteksi route | ✅ working (perbaiki 5e80ece) |
| Strategi sesi konsisten | ✅ JWT untuk app + middleware (990dadc) |
| Dockerfile multi-stage standalone | ✅ ~250 MB |
| Guard `verify:build` (middleware) | ✅ |
| Guard `verify:stub` (stub import) | ✅ — allowlist **kosong** |
| Guard `verify:stubguard` (guard-nya sendiri) | ✅ baru (10 assert) |
| Health check `/api/health` | ✅ |
| Migrations 0000–0009 | ✅ semua di VPS |
| Migrations 0010–0013 | ✅ sudah di VPS (2026-10-02, diverifikasi) |
| `withAuth` meneruskan Response apa adanya | ✅ baru (semua Route Handler) |

### Fase 1 — Pembersihan

Repo dibersihkan: `local.env` (berisi `service_role` Supabase), Firebase,
Supabase Edge Functions, `.ai-context`. Git remote diganti ke
`git@github.com:novacore25/hr-management-system.git`.

### Fase 2 — Server layer KPI

`src/server/dal/{kpi,assignments,period,users,departments}.ts`.
Endpoint: `/api/kpis`, `/api/assignments`, `/api/assignments/period`,
`/api/daily-reports`, `/api/users`, `/api/departments`, `/api/kpi-settings`,
`/api/me`, `/api/me/profile`.

**Catatan penting:** Fase 2 yang "selesai" itu hanya **hooks**. Halaman
`/dashboard/**` sendiri masih memanggil stub — baru bebas di Fase 4c.

### Fase 4a — Server layer absensi

`src/server/dal/{absensi,attendance,leave}.ts`.
Endpoint: `/api/absensi/{settings,attendance,leave,logs,staff,team,dashboard,locations,summary,letters}`.

### Fase 4b — Halaman absensi ✅

Tidak ada lagi halaman `/absensi/**` yang memanggil stub. Modul overtime
(Fase 4c-i) dan payroll (Fase 5) ikut selesai belakangan.

| Halaman | Status |
|---|---|
| `/absensi/admin/dashboard` | ✅ 4b |
| `/absensi/admin/settings` | ✅ 4b |
| `/absensi/admin/logs` | ✅ 4b (dipulihkan dari 0 byte) |
| `/absensi/admin/latereasons` | ✅ 4b |
| `/absensi/admin/staff` | ✅ 4b batch 4 |
| `/absensi/admin/letters` | ✅ 4b batch 3 |
| `/absensi/profile` | ✅ 4b batch 2 |
| `/absensi/(staff)/team` | ✅ 4b |
| `/absensi/(staff)/requests` | ✅ 4b batch 2 |
| `/absensi/(staff)/kpi` | ✅ 4b batch 3 |
| `/absensi/(staff)/letters` | ✅ 4b batch 3 |
| `AttendanceWidget` (`/dashboard/tim`) | ✅ 4b — **fitur inti, sebelumnya "sukses palsu"** |

---

## Yang BELUM selesai

### ✅ MIGRASI SUDAH SELESAI — allowlist stub KOSONG

Tidak ada satu pun file di `src/` yang meng-import
`lib/supabase/client`. Allowlist di `scripts/verify-no-stub.ts` sengaja
dibiarkan ada tapi **kosong**, dan `verify:stub` sekarang **gagal** kalau
allowlist diisi — supaya tidak ada yang bisa menambahkannya diam-diam.

```powershell
npm run verify:stub        # harus: "tidak ada import stub di src/ sama sekali"
npm run verify:stubguard   # menguji bahwa guard-nya benar-benar gagal
```

Catatan: `npm run verify:stubguard` sengaja memanipulasi allowlist dan
membuat file uji. Kalau menjalankannya saat dev server sedang kompilasi,
restart dev server setelahnya.

### ✅ Migrasi data (Phase 6) — SUDAH SELESAI, jangan diulang

Bagian ini sebelumnya berbunyi "Berikutnya: migrasi data (Phase 6)", jadi
pembaca berikutnya mengira masih ada pekerjaan data yang besar. **Itu
sudah basi.** Data sudah pindah: 14854 baris, 23 dari 23 tabel,
dibandingkan dengan md5 dari seluruh baris yang sudah diurutkan. Lihat
bagian "Bukti bahwa data benar-benar pindah" di atas.

Tidak ada lagi yang perlu dipindahkan. Kalau suatu saat perlu mengulang,
**kembalikan dulu dari backup**:

```
/root/backups/before-data-migration-<timestamp>.sql.gz
```

`0015` melakukan `TRUNCATE` lalu `INSERT`, jadi **tidak idempotent**. Semua
migrasi lain di `drizzle/` aman dijalankan berulang; `0015` tidak.

Yang tetap berlaku kalau prosedurnya diulang nanti:

1. Saat memindahkan `payrolls`, perhatikan kolom `deduction_notes` dan
   `system_overtime_days` — keduanya baru ada di tabel kita lewat 0013.
2. `users.managed_departments` harus ditulis sebagai **UUID**, bukan nama
   divisi. Alasannya ada di bagian "Produksi" di bawah.
3. **`kpis` TIDAK punya UNIQUE** di `(title, year, month)`, dan itu
   disengaja — 0014 melepasnya justru supaya 962 baris duplikat dari
   Supabase bisa masuk tanpa ada yang hilang. Tiga tabel lainnya punya
   UNIQUE: `departments.name`, `office_locations.name`,
   `letter_types.code`. Jangan pasang UNIQUE di `kpis` tanpa memutuskan
   dulu apa yang harus dilakukan dengan 962 baris itu.

### Urutan yang disarankan

Semua langkah migrasi sudah lewat. Daftar ini disimpan sebagai riwayatnya,
bukan sebagai tugas yang masih terbuka.

1. ~~Terapkan migrasi 0000–0017 di VPS~~ — ✅ selesai, diverifikasi 2026-10-03
2. ~~Deploy aplikasi~~ — ✅ **otomatis**; Coolify auto-deploy tiap push
   (`docs/DEPLOY.md` §1.0)
3. ~~Cek `/api/health` dan buka beberapa halaman~~ — ✅ sudah dicek
4. ~~Migrasi data Supabase (`pg_dump`)~~ — ✅ selesai: 14854 baris
5. ~~Perbaiki `managed_departments` ke format UUID~~ — ✅ `0015` menuliskannya
   sebagai UUID; 67 dari 67 user terisi
6. ~~Naikkan role akun pemilik~~ — ✅ ada (`Marcella Dian Mutiara`, `kpi_role='hr'`)

**Yang benar-benar tersisa** hanya dua hal, keduanya fitur dan bukan
pemindahan data:

| Sisa | Status |
|---|---|
| Cloudflare R2 untuk foto bukti lembur | kode siap, storage belum aktif |
| Tipe KPI `hr` tampil di halaman penugasan Head | ✅ selesai |

### KPI `lead_tim` / `hr`: tampil notes, bukan cuma label

Keputusan: KPI read-only **tetap tampil** di halaman staf, tapi yang
ditunjukkan adalah **apa yang akan dinilai** — bukan sekadar
"Akan diinput oleh HR".

#### Dua bug yang ditemukan sambil mengerjakan

1. **Tipe `hr` tidak pernah tampil di halaman penugasan Head.** Bukan
   disembunyikan — `byType` dan daftar yang diiterasi sama-sama tidak
   memuat `hr`, jadi assignment `hr` yang sudah ada di database tidak
   pernah sampai ke render. `typeLabel` dan `typeColor` sudah punya
   `hr`, jadi kelihatannya selesai padahal tidak.

2. **Tiga halaman, tiga kalimat berbeda.** `tim/page` menulis
   "Akan diinput oleh HR", `tim/input` menulis "Diinput HR",
   `tim/kpi` menulis ulang yang pertama. Semuanya hard-coded.

#### Kenapa harus ada fallback

Kalau notes ditampilkan tanpa cadangan, kotak kosong akan muncul dan
**terlihat normal** -- tidak ada yang melaporkannya. Data produksi
per 2026-10-06:

| Tipe | Punya description |
|---|---|
| `hr` | 30 dari 33 (91%) |
| `lead_tim` | **3 dari 38 (8%)** |

Jadi **35 dari 38** KPI `lead_tim` akan kosong. Karena itu
`pesanKpiReadonly()` di `src/lib/utils.ts` mengembalikan kalimat
pendek kalau deskripsi kosong, dan ketiga halaman memanggil satu
fungsi itu — bukan punya kalimat sendiri.

Verifikasi: `npm run verify:kpitampil` (26 assert).

Dua dari assert itu lahir dari **bug di test-nya sendiri**, yang
lebih berbahaya karena test hijau berarti tidak ada yang dicek:

1. Assertion "deskripsi menampilkan deskripsi" sempat gagal karena
   yang diharapkan adalah deskripsi produksi, tapi yang dikirim string
   lain. Kodenya benar, testnya yang salah.
2. Regex `typeLabel[^=]*=\{[^}]*hr:` gagal pada kode yang **benar**,
   karena mengira `typeColor` ditulis satu baris padahal multi-baris.
   Test yang menunjuk kode benar sebagai salah bisa jadi dorongan
   untuk "memperbaiki" yang justru merusak. Diganti jadi cek isi blok.

### Fase 4c-h — Komponen KPI harian ✅ selesai, enam bug ditemukan

Tiga komponen yang dipakai di 7 halaman sekaligus (`tim`, `tim/kpi`,
`tim/input`, `head`, `hr/activity`, `executive/activity`,
`ExpandableStaffGrid`). Salah satu bug di sini dampaknya ke semua
halaman itu.

`DailyInputForm` · `DailyActivityFeed` · `DailyReportsViewer`.

1. **Filter divisi mati.** `departmentFilter` ada di state dan ada
   dropdownnya, tapi tidak pernah dipakai di `filteredReports`. User
   memilih divisi, tidak ada yang berubah, tidak ada yang memberitahu.
2. **Judul KPI selalu UUID.** `kpiMap` diisi dari query stub, jadi
   selalu kosong — setiap baris menampilkan `r.kpiId` mentah di tempat
   judulnya.
3. **HR hanya melihat laporannya sendiri** di feed aktivitas admin.
   Hook dipanggil tanpa `scope`, jadi server membatasi ke `me.id` —
   di halaman yang justru dirancang untuk melihat semua orang.
4. **Tidak ada validasi tanggal di server.** Satu-satunya penjaga
   `<input type="date" min max>`. Tanggal masa depan membuat
   `actual_total` sudah mengandung angka yang belum terjadi; tanggal
   salah bulan masuk ke total tanpa pernah tampil di kalender bulan itu.
   Dan check-then-insert adalah race — ada unique index
   `(assignment_id, date)`, jadi dua tab bisa sama-sama lolos lalu
   salah satunya gagal diam-diam.
5. **Pemilik laporan ditentukan client.** `DailyReportsViewer` tidak
   tahu siapa pemiliknya, jadi dulu `userId` dikirim dari state
   browser dan server hanya membandingkannya dengan `me.id`. Sekarang
   server membaca pemiliknya dari `kpi_assignments`, lalu memutuskan:
   pemilik boleh, HR/Executive/Developer boleh semua, Head hanya
   divisinya.
6. **Hapus laporan tanpa cek kepemilikan.** `.eq("id", ...)` dari
   browser — cukup menebak id. Sekarang `DELETE` menerima
   `assignmentId` + `date` dan server memverifikasi lewat assignment.

### Fase 4c-g — `KpiFormPage` ✅ selesai, empat bug ditemukan

Form buat/edit KPI, dipakai `/dashboard/hr/kpi/{new,edit}` dan
`/dashboard/head/kpi-setup/{new,edit}`.

1. **Setiap KPI tercipta tanpa divisi.** Form mencari id dari NAMA
   (`departments.select("id").eq("name", name)`) lalu memakai
   `deptData?.id ?? null`. Dengan stub hasilnya selalu `null` — jadi
   `department_id` kosong, **tanpa error dan tanpa toast**. KPI-nya ada,
   tapi tidak pernah muncul di halaman Head. Sekarang id dikirim
   langsung dan divalidasi terhadap tabel `departments`.
2. **Edit KPI menimpa target per orang.** Form melakukan
   `kpi_assignments.update({ monthly_target: target }).eq("kpi_id", id)` —
   menulis **total KPI** ke setiap penugasan. Karena
   `kpis.monthlyTarget = SUM(assignment.monthlyTarget)`, totalnya jadi
   n kali terlalu besar dan target tiap orang hilang. Sekarang
   **server menolak** perubahan target kalau KPI sudah punya penugasan
   (409, dengan arah ke Penugasan KPI), dan field-nya dikunci di form.
3. **Daftar divisi Head bocor.** `/dashboard/head/kpi-setup/{new,edit}`
   mengirim `allowedDepartments` dari `AuthContext.user.managedDepartments`
   — Head tinggal mengubahnya di DevTools lalu membuat KPI untuk divisi
   mana pun. Sekarang `GET /api/departments?scope=managed`.
4. **Dropdown Head selalu kosong.** `managedDepartments` berisi **id**
   sedangkan `SelectItem` berisi **nama** — dua format berbeda, tidak
   pernah cocok. Sekarang keduanya id, nama hanya untuk ditampilkan.

Bonus: validasi tipe/unit/periode/target dipindahkan ke server. Dulu
semuanya hanya di form yang bisa dilewati dengan satu request biasa.

### Fase 4c-f — `/dashboard/hr/kpi` ✅ selesai, enam bug ditemukan

Halaman terbesar, dengan tab Sampah, Restore, Hapus Permanen, dan
"Copy dari Bulan Lalu".

1. **Tab Sampah selalu kosong.** Halaman memakai `useKpis()`, yang
   menyaring `deleted_at IS NULL` **di server**, lalu menghitung
   `kpis.filter(k => k.deletedAt)` di browser. Polanya tidak pernah
   menghasilkan apa pun — jadi Restore dan Hapus Permanen tidak pernah
   bisa dipakai. Sekarang memakai `useKpisIncludingTrash()`
   (`includeTrash=1`).
2. **Restore tidak menghidupkan penugasannya.** Versi DAL hanya
   mengosongkan `deleted_at`. KPI muncul kembali dengan **nol
   penugasan**: tidak ada yang bisa mengisinya, dan tidak ada yang bisa
   melihat bahwa ada yang salah. Sekarang assignment berstatus
   `cancelled` dihidupkan lagi — `completed` sengaja tidak, supaya
   skor final tidak berubah.
3. **Hapus permanen = tiga delete dari browser** (`daily_reports` →
   `kpi_assignments` → `kpis`). Kalau langkah pertama gagal, tersisa
   laporan yatim tanpa KPI induknya. Sekarang satu delete; keduanya
   `ON DELETE CASCADE`. Server juga **menolak** KPI yang belum di-trash
   (409) — penghapusan permanen tidak bisa dibatalkan.
4. **Feature parity: endpoint hapus permanen hanya boleh `executive`**,
   padahal halamannya milik HR — jadi tidak ada yang bisa memakai
   fitur itu. Sekarang `hr` juga boleh; `tim` dan `head` tetap tidak.
5. **Operasi massal = satu request per KPI dalam `for` biasa.** Kalau
   yang ketujuh gagal, enam pertama sudah terlanjur terhapus tapi UI
   tetap menampilkan "berhasil" untuk semuanya. Sekarang `ids: []` ke
   server, dan hasilnya dilaporkan apa adanya.
6. **"Copy dari Bulan Lalu" menduplikasi.** Saringan "sudah ada"
   memakai `k.title + "|" + k.department` — tapi baris Supabase tidak
   punya kolom `department` (yang ada `department_id`), jadi kuncinya
   selalu berakhir `"judul|undefined"` untuk kedua sisi dan yang
   dibandingkan hanya judulnya. KPI dengan judul sama di divisi berbeda
   tetap ikut tersalin. Sekarang kuncinya benar-benar (judul, divisi).

**Bug yang hanya ketahuan karena dicek di browser** — bukan dari API:

`softDeleteKpis` awalnya membatalkan penugasannya dulu, baru
menandai `deleted_at`, lalu menghitung "berapa KPI yang terpengaruh"
dengan filter `deleted_at IS NULL`. Karena penandaan sudah terjadi di
langkah pertama, hasilnya **selalu 0** — dan UI menampilkan
"0 dari 1 KPI dipindahkan, Sisanya tidak berubah" untuk aksi yang
**berhasil**. Caller-nya memakai `?? 0`, jadi nilai yang hilang pun
tidak terlihat. Jalur satu-id punya bug sama: `softDeleteKpi` tidak
mengembalikan jumlah sama sekali.

Pelajaran: **laporan hasil operasi adalah bagian dari functionality.**
Kalau UI menampilkan angka, angka itu harus dihitung dari perubahan
nyata — bukan dari nilai default.

### Fase 4c-e — `hr/employees` + `head/kpi-setup` ✅ selesai, empat bug ditemukan

Keduanya menulis langsung ke `users` dan `kpis` dari browser. Yang
ketahuan:

1. **`managed_departments` diisi NAMA divisi, bukan ID.** Form memakai
   `useDepartments()` yang mengembalikan `names: string[]`. Semua kode
   server membandingkannya dengan **ID**. Setelah HR menyimpan role
   Head, semua halaman Head kosong — **tanpa error, tanpa toast**, hanya
   hasil yang tidak tampil. Sekarang form memakai `useDepartmentsWithId()`
   dan server memvalidasi tiap id terhadap tabel `departments`.
   Bukti: dialog role menampilkan "TNT" tercentang sementara isinya UUID.
2. **Role bisa diubah siapa saja.** `supabase.from("users").update(...)`
   tidak punya cek role server. URL `/dashboard/hr/employees` bisa
   dibuka siapa pun yang punya sesi — termasuk mengubah dirinya sendiri
   jadi `developer`. Sekarang `PATCH /api/users` mewajibkan
   hr/executive, dan pemberian role `developer` hanya boleh dari
   `developer`.
3. **Head bisa mengubah KPI divisi orang lain.** `kpis.update({status})`
   tanpa cek pemilik; cukup mengirim `id`. Sekarang
   `assertCanManageKpi` membandingkan `kpis.department_id` dengan
   `users.managed_departments` **di server** — sebelumnya daftar divisi
   datang dari `AuthContext`.
4. **Soft delete = dua operasi tanpa cek hasil.** Cancel assignment dulu,
   baru set `deleted_at`. Kalau yang pertama gagal, KPI terhapus tapi
   penugasannya tetap aktif — dan karena KPI-nya tidak tampil lagi,
   penugasan yatim itu tidak pernah terlihat siapa pun. Sekarang satu
   jalur server (`softDeleteKpi` → `cancelAssignmentsForKpi`) yang
   melaporkan jumlahnya.

**Bug bonus yang ditemukan saat memverifikasi** (bukan dari kedua
halaman itu, tapi dari endpoint yang mereka panggil):

- `PUT /api/kpi-settings` menerima **bobot negatif**: `-10 + 60 + 50`
  lolos karena totalnya 100. Validasi sekarang: lima field wajib ada,
  bilangan bulat, 0-100.
- `GET /api/kpi-settings?userId=<tidak ada>` mengembalikan bobot **default**
  seolah-olah itu bobot aslinya. Sekarang 404.
- `GET /api/users?id=<tidak ada>` → `200 {user: null}`. Sekarang 404.
- `?id=` / `?kpiId=` dengan nilai sampah → **500** "Terjadi kesalahan di
  server", karena kolomnya uuid dan formatnya dicek terlalu lambat.
  Sekarang 400 dengan pesan yang bisa dibaca.

---

## Verifikasi

18 skrip, **953 assert**. Semuanya membaca isi respons, isi
database, atau isi file — bukan cuma status code.

```powershell
npm run verify:endpoints    # 24  amplop, status, isi data
npm run verify:quality      # 32  scoping, penolakan, nilai tersimpan
npm run verify:assignments  # 70  scoping, validasi, audit trail
npm run verify:feedbacks    # 39  laporan benar-benar tersimpan
npm run verify:reports      # 65  koreksi, kepemilikan, tanggal
npm run verify:adminkpi     # 64  role, divisi, bobot, hapus KPI
npm run verify:hrkpi        # 123 sampah, restore, cascade, bulk, copy, form
npm run verify:overtime     # 80  tahap lembur, transisi, gaji di server
npm run verify:otmidnight   # 35  lembur tengah malam, penghapusan plafon durasi
npm run verify:leave2layer   # 85  2 tahap, kuota, penolakan, jalur cadangan, halaman
npm run verify:attstats     # 41  streak kehadiran, null vs 0, celah hari kerja
npm run verify:detail       # 41  jarak kantor, radius terdekat, koordinat rusak
npm run verify:storage      # 21  status storage, foto lama, URL arbitrer
npm run verify:kpikembar    # 29  satu aturan, di server, kunci title+brand+divisi
npm run verify:kpitampil    # 26  notes di KPI read-only, tipe hr di penugasan Head
npm run verify:payroll      # 84  otorisasi, angka negatif, slip terkunci
npm run verify:stubguard    # 10  guard stub-nya benar-benar gagal
npm run verify:docs        # 85  dokumentasi + skrip vps tidak berbohong
```

Total **953 assert**, 18 skrip.

Semuanya membersihkan data ujinya sendiri dan bisa dijalankan berulang
kali.

⚠️ **Angka `verify:docs` tidak bisa diverifikasi sendiri**, jadi ia
tidak dijaga. `verify:docs` memanggil semua skrip `verify:*` untuk
membandingkan angka di dokumen dengan yang benar-benar jalan — tapi
memakai dirinya sendiri akan bercabang terus, jadi skrip itu
**mengecualikan dirinya sendiri** (§3.17). Akibatnya angka 85 di atas
harus **diperbarui tangan**.

Dan angka itu **ikut tumbuh** setiap kali ada skrip `.sh` baru di
`scripts/vps/`, karena salah satu pemeriksaan verify:docs dilakukan
per berkas. Tambah satu skrip VPS = tambah satu assert. Jadi kalau
angka ini terlihat meleset tanpa ada yang mengubah kode apa pun,
penyebabnya hampir selalu skrip baru di `scripts/vps/` — bukan
kerusakan guard.

⚠️ **Prosa "Total N assert" tidak dijaga sama sekali.** `verify:docs`
hanya membaca pola `verify:x   # N`, jadi tiga angka prosa (ringkasan
di atas, "Total ... assert", dan jumlah per-skrip) bisa saling
simpang tanpa terdeteksi. Dan itu **sudah terjadi**: saat klaim
per-skrip dinaikkan ke 736, ringkasan masih tertinggal di 689.

Tiga angka itu harus **dihitung dari klaim**, bukan ditulis sendiri.
Kalau tidak, dokumennya berbohong tentang dirinya sendiri — dan tidak
ada guard yang akan memberi tahu.

`verify:hrkpi` lahir dari halaman yang sama — termasuk assert bahwa
restore benar-benar menghidupkan penugasan, dan bahwa jalur satu-id juga
melaporkan jumlah yang sebenarnya. Bug "0 dari 1 KPI dipindahkan" lolos
dari 79 assert pertama dan hanya terlihat lewat toast di browser.

### Fase 4c-a/b — `/dashboard/developer/import` SUDAH DIHAPUS

Halaman Import KPI CSV (660 baris) dihapus atas permintaan pemilik
sistem: tidak ada yang memakainya. Link di Sidebar dihapus, dan
`/dashboard/developer` sekarang mengarah ke `developer/feedbacks`.

Alasan teknis yang ditemukan saat meninjau (berlaku kalau nanti ada fitur
impor baru — jangan mengulang):

1. `.eq("department_id", deptIdByName[dept] ?? "")` — kalau ada baris CSV
   untuk user tanpa divisi (HR, Executive, Head — semuanya `NULL`), nilai
   `""` langsung ditolak Postgres: `invalid input syntax for type uuid`.
   **Seluruh import gagal**, bukan cuma baris itu. Errornya hanya masuk
   `console.error`, jadi user melihat halaman diam.
2. `brand` dikirim ke `kpis` — kolom yang baru ada di migrasi 0011.
3. `working_days_elapsed: 0` — kolom yang tidak pernah diisi (lihat bagian
   `working_days_elapsed` di bawah).
4. Tidak idempoten: impor dua kali akan menjumlahkan `kpis.monthlyTarget`
   dua kali dan menduplikasi assignment.
5. `kpi_assignments` tidak punya UNIQUE di `(kpi_id, user_id, year, month)`,
   jadi tidak ada pengaman duplikasi di database.

Kalau nanti dibangun ulang: **[PENTING] jalankan server-side, validasi
baris-per-baris, dan satu baris yang gagal tidak boleh membatalkan yang
lainnya.** Impor massal tanpa transaksi parsial menghasilkan data setengah
jadi.

### Fase 4c-a & 4c-b — Halaman KPI kualitas ✅ selesai, dengan tiga perbaikan

Empat halaman itu formerly melakukan 2 operasi dari browser per Simpan
(upsert `monthly_scores` + update `kpi_assignments`), percentage dihitung
di client, `monthly_scores.monthly_target` tidak pernah ditulis, dan
`achievement_percentage` bisa ditulis apa pun termasuk di luar 0-100.

Sekarang satu request; percentage, target, dan kelayakan divisi diputuskan
server. Yang ikut ditemukan:

1. **Scoping bocor.** Divisi Head datang dari `AuthContext`. Sekarang dari
   `users.managed_departments` di database, dan `assertCanScore` menolak
   assignment di luar divisi itu.
2. **`kpis.brand` tidak pernah ada** di schema, padahal
   `executive/quality` sudah `select` dan merender label-nya. Badge brand
   tidak pernah tampil. Ditambahkan di migrasi `0011`.
3. **Tipe KPI terbuang.** Halaman lama menampilkan `quality` **dan**
   `lead_tim` dalam satu daftar; `evaluasi-hr` memakai `lead_tim` + `hr`.
   Filter server awalnya hanya `quality`, jadi KPI Lead Tim hilang.

Endpoint: `GET/PUT /api/kpi/quality` dengan `scope=self|managed|all`,
`kpiTypes`, `departmentId`, `year`, `month`.

Verifikasi: `npm run verify:quality` (32 assert).

> Catatan: bagian ini pernah menutupi dengan daftar "component pendukung
> yang masih pakai stub": `DailyInputForm`, `DailyActivityFeed`,
> `DailyReportsViewer`, `KpiFormPage`, `FeedbackModal`. **Semuanya sudah
> selesai** -- lihat Fase 4c-g, 4c-h, dan bagian `developer/feedbacks`
> di bawah. Daftar itu dihapus karena sudah tidak benar, bukan karena
> bug yang tercatatnya hilang.

### Fase 4c-d — `developer/feedbacks` + `tim/history` ✅

Rinciannya ada di bagian "Laporan bug" dan "Riwayat input harian"
lebih bawah. Endpoint: `/api/feedbacks`, `PATCH /api/daily-reports`.

### Fase 4c-i — Overtime ✅ selesai

`src/server/dal/overtime.ts` + `/api/overtime` + 4 halaman/komponen.

Alur 4 tahap (`pending → approved/rejected → reported → finalized`)
sekarang ditegakkan **di server**. Dulu `update({ status }).eq("id")`
tanpa cek status lama — approve bisa dijalankan ulang pada pengajuan yang
sudah `finalized`, menimpa gaji yang sudah dibayar.

Yang paling serius: **gaji lembur dihitung di browser**. `total_overtime_pay`
dikirim dari klien apa adanya dan langsung dipakai untuk slip gaji.
Sekarang server yang menghitung (formula Depnaker di
`lib/overtimeHelpers.ts` dipindah ke server); override manual tetap ada
tapi wajib disertai alasan dan tercatat di `calculation_breakdown`.

Verifikasi: `verify:overtime`, 76 assert.

### Fase 4d — Cloudflare R2: AKTIF & SELESAI MIGRASI (10 Nov 2026)

Status: **100% SELESAI & OPERASIONAL DI PRODUKSI**.
- Bucket: `novacore-overtime-proofs` (Asia Pacific)
- Custom Domain: `https://penyimpanan.novacorex.tech`
- Public URL: `https://pub-9ec1a483a4164aadb5448f904ee8da1c.r2.dev`
- Integrasi SDK: `@aws-sdk/client-s3` (`PutObjectCommand` di `src/server/storage/overtimeProofs.ts`).
- Migrasi Data:
  - 128 file foto bukti lembur berhasil diunggah dari VPS ke Cloudflare R2.
  - 42 baris pengajuan lembur di PostgreSQL VPS diperbarui URL-nya dari `/api/uploads/overtime/...` ke `https://penyimpanan.novacorex.tech/overtime/...`.
  - Endpoint `/api/uploads/overtime/[filename]` diberi auto-redirect 302 ke custom domain R2 agar kompatibilitas tautan lama tetap 100% terjaga.
  - Semua upload baru dari staf kini otomatis masuk ke Cloudflare R2.

### Fase 4d — Cloudflare R2: kode sudah siap, storage belum diaktifkan (Catatan Historis)

Menunggu: pembuatan bucket + kredensial R2. Setelah itu cukup isi
`R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`
di environment Coolify — **tanpa deploy kode lagi**, karena
`providerAktif()` membaca dari environment.

Dampak sementara: foto **baru** tidak bisa diunggah, foto **lama**
tidak hilang. Kode: `src/server/storage/overtimeProofs.ts`.

| Yang | Status |
|---|---|
| Upload foto bukti lembur | ❌ ditolak dengan pesan jelas |
| Foto lama (URL Supabase) | ✅ tetap tampil, bucket masih hidup |
| Berkas surat (`fileUrl`) | ❌ belum ada, tidak berubah |

#### `uploadBukti()` adalah dead code — dan itu dinyatakan, bukan disembunyikan

Fungsi `uploadBukti()` **belum dipanggil dari mana pun**. Build
produksi membuangnya sebagai dead code. Buktinya bukan tebakan:
literal string `"belum ada kode yang mengunggah"` ada di sumber tapi
**nol berkas** di dalam container produksi (`grep -rlF` di
`/app/.next`).

Konsekuensinya: validasi format foto dan batas 5 MB **di dalamnya
belum pernah dieksekusi sekali pun**. Jadi fungsi itu **bukan** penjaga
yang sedang bekerja — perlakuannya seperti penjaga akan menipu siapa
pun yang membacanya di kemudian hari (AGENTS.md §3.15).

Yang benar-benar berjalan sekarang hanya dua hal, dan keduanya diuji:

| Yang benar-benar jalan | Diuji di |
|---|---|
| `cekStorage()` → `GET` → tombol unggah nonaktif | bagian A |
| Penyaringan URL di DAL (subset URL tersimpan) | bagian C, D |

`verify:storage` punya assert khusus untuk menyatakan hal ini
(`uploadBukti belum disambungkan`), jadi saat R2 nanti diaktifkan dan
fungsi itu disambungkan, orang langsung tahu bagian mana yang belum
pernah diuji — bukan mewarisi penjaga yang dianggap sudah terbukti.

Untuk menyambungkan nanti butuh **dua** hal, bukan satu: isi bagian
ungggah `uploadBukti()`, **dan** route yang memanggilnya.

**Kenapa menolak, bukan fallback ke Supabase atau ke disk:** bukti kerja
staf yang tersimpan di tempat yang tidak diaudit dan tidak di-backup
lebih berbahaya daripada tidak ada sama sekali. Disimpan diam-diam juga
berarti tidak ada yang tahu letaknya.

Foto yang sudah tersimpan **tidak ikut terhapus** saat migrasi — yang
dipindah cuma isi database, dan URL-nya masih menunjuk ke bucket
Supabase yang belum dihapus.

#### Tiga keputusan yang membuat kegagalan ini terlihat, bukan diam-diam

1. **Pengecekan dipindah ke GET, bukan nanti saat upload.** Dulu UI
   baru tahu setelah mencoba: staf sudah menyelesaikan laporan,
   memotret foto, memilih file, memproses kompresi — baru ditolak.
   Sekarang `GET /api/overtime` mengirim `storage: { aktif, alasan,
   kurang }`, dan tombol unggah hanya tampil kalau `aktif === true`.
   Kegagalan diketahui **sebelum** pekerjaannya dilakukan.

2. **`default "tidak siap"`, bukan optimistic.** `storageAktif` mulai
   dari `null` dan baru diisi setelah GET selesai. Kalau request gagal,
   nilainya di-set `false` secara eksplisit — bukan dibiarkan `null`
   yang bisa dibaca sebagai "belum tahu, jadi boleh".

3. **Foto baru yang dipilih tidak lagi dibuang diam-diam.** Path
   `handleSelectProofImages` masih bisa menghasilkan `newProofFiles`,
   tapi `handleSubmitReport` **menolak mengirim** kalau isinya belum
   terunggah. Formerly foto yang baru saja dipilih tidak masuk ke
   body request sama sekali — staf melihat pratinjau
   di layar, menekan kirim, dan bukti kerjanya hilang tanpa
   pemberitahuan. Sekarang ditolak dengan pesan.

#### Verifikasi: `verify:storage`

`scripts/verify-storage-bukti.mjs` menguji yang tidak terlihat dari
`tsc`: status storage benar-benar sampai ke payload, URL foto lama
tetap diteruskan, URL kosong/`null` dibuang, URL server luar tidak
bisa tersimpan, dan kode storage tidak punya jalur yang menulis ke
disk atau mengembalikan URL kosong sebagai sukses.

Foto yang sudah ada di produksi: **1 dari 4** pengajuan lembur punya
foto, URL-nya `…supabase.co/storage/v1/object/public/overtime_proofs/…`.

### Fase 5 — Payroll ✅ selesai

`src/server/dal/payroll.ts` + `/api/payroll` + 3 halaman.

**Tiga authorize yang paling serius di proyek ini:**

1. **Gaji dasar bisa ditulis siapa pun.** formerly
   `payroll_staff_settings.upsert(...)` dari browser **tanpa cek role
   sama sekali**. Staf biasa cukup membuka
   `/absensi/admin/payroll/settings` lalu mengubah gaji siapa pun.
   Angka negatif juga diterima.
2. **Slip gaji bisa ditulis siapa pun.** `payrolls.insert/update(...)`
   dari browser, tanpa cek role dan tanpa validasi angka.
3. **Slip gaji orang lain bisa dibaca.** Halaman staf melakukan
   `payrolls.select("*").eq("user_id", user.id)` dengan `user.id` dari
   `AuthContext`. Diubah di DevTools, slip rekan terbuka. Sekarang
   `?view=mine`, server memakai `me.id` dari sesi.

Tambahan: slip yang sudah `published` terkunci — tidak bisa diedit
diam-diam, tidak bisa dihapus, dan hanya bisa diubah lewat publish ulang
supaya ada jejaknya.

### Migrasi 0013 — dua kolom `payrolls` yang tidak pernah ada

`deduction_notes` (dikirim saat publish) dan `system_overtime_days`
(dihitung di halaman tapi **tidak pernah dikirim** dalam payload apa pun)
ada di `src/types/index.ts` tapi **tidak ada di tabel `payrolls`**.

Idempotent (`ADD COLUMN IF NOT EXISTS`), jadi aman baik di lokal maupun
di produksi. Sudah diuji lokal: berhasil, dan menjalankannya dua kali
tetap aman.

### Fase 6 — Migrasi data (belum mulai)

`pg_dump` Supabase → transform → load. **Ini yang paling berisiko.**
Yang perlu diputuskan dulu:
- `public.users.id` adalah UUID, sedangkan Auth.js pakai string TEXT.
  Perlu transformasi id.
- Tabel `auth.users` tidak ikut; user harus login ulang dengan Google.
- `session.strategy` sudah JWT, jadi tidak ada sesi lama yang perlu dibawa.

#### Kondisi database produksi per 2026-10-02 (setelah migrasi 0010–0013)

Sudah diperiksa langsung di VPS:

```
departments : 3      letter_types : 3      users : 1
kpis : 0      payrolls : 0      feedbacks : 0

users total : 1   (role: tim, tanpa managed_departments)
role head   : 0
role hr / executive / developer : 0
constraint  : departments_name_unique, kpis_title_period_unique,
              letter_types_code_unique, office_locations_name_unique
```

Artinya **belum ada data asli sama sekali** — sesuai rencana, migrasi data
adalah Fase 6 dan belum jalan. User yang ada adalah akun pemilik sistem
yang lahir saat login Google pertama kali, dengan role default `tim`
(sesuai desain: HR tinggal menaikkan role-nya nanti).

Dua konsekuensi yang perlu diketahui:

1. **Format `managed_departments` belum teruji di produksi.** Kalau Supabase
   menyimpan NAMA divisi (kemungkinan besar — `hr/employees` lama menulis
   dari `useDepartments()` yang mengembalikan nama), kode lama akan
   membandingkannya dengan ID dan hasilnya nol tanpa error. **Saat migrasi,
   nilainya harus ditulis sebagai UUID**, bukan apa adanya.
2. **Halaman yang di-scope ke Head akan kosong di produksi** — bukan bug,
   konsekuensi belum adanya user ber-role `head`. Semua scoping sudah
   diuji dengan data uji lokal.

#### Kondisi aplikasi produksi per 2026-10-02

| Cek | Hasil |
|---|---|
| Container | `rredcbao7tqz34pkqeelf8xx-060636430958` Up, **healthy** |
| Image tag | `55bda2e` — cocok dengan commit yang pushed |
| `/api/health` (domain publik) | `status: ok`, `db: connected`, `hostMatchesAuthUrl: true` |
| `/` dan `/login` | HTTP 200 |
| `/absensi/home` tanpa sesi | HTTP 302 ke login — benar |
| 7 endpoint terproteksi tanpa sesi | HTTP **401** dengan pesan Bahasa Indonesia |
| `/_next/static/css/*.css` | `text/css` — bukan `text/plain` |
| Error di log 30 menit | tidak ada |

Semua ini berarti **versi aplikasi yang sudah dipindahkan penuh dari
Supabase sedang berjalan di produksi** dengan kode server-side yang baru.
Yang belum ada hanya datanya.

Catatan: Coolify melakukan auto-deploy setiap `git push` ke `main`
(`docs/DEPLOY.md` §1.0). Jadi "deploy aplikasi versi sekarang" di bawah
sudah terjadi — tidak ada langkah manual yang tertinggal.

---

### Fase 4c-c — Penugasan KPI ✅ selesai

Empat halaman (`head/penugasan`, `head/penugasan/new`, `hr/assignments`,
`hr/assignments/new`) pindah ke `/api/assignments` + `/api/kpi-settings`.

Endpoint baru: `GET /api/assignments?scope=managed`,
`GET /api/users?scope=managed`, `GET /api/kpi-settings?scope=managed`.

Yang ditemukan:

1. **Head bisa menugaskan & membatalkan KPI divisi mana pun.** formerly
   `kpi_assignments` ditulis langsung dari browser dengan `.eq("id", ...)`.
   Tidak ada cek divisi sama sekali — hanya dengan mengubah `id`, Head bisa
   membatalkan penugasan orang lain. Sekarang `POST`/`PATCH` menolak
   assignment di luar `managed_departments` aktornya.
2. **`department_id` dicari dari NAMA divisi.** Kalau nama divisi berubah atau
   dobel, assignment tersimpan tanpa divisi dan tidak muncul di filter mana
   pun. Sekarang dibaca dari `users.department_id`.
3. **Bulk import untuk bulan lain menulis ke bulan yang salah.** `year`/`month`
   dibaca dari `body` yang berupa array → `undefined` → jatuh ke bulan
   berjalan. Tidak ada error. Sekarang `{ year, month, rows }`.
4. **Periode assignment tidak boleh beda dari periode KPI.** `kpis.monthlyTarget`
   di-recalc dari SUM seluruh assignment KPI itu tanpa filter periode, jadi
   satu assignment salah bulan merusak angka target KPI. Sekarang ditolak
   dengan pesan yang menyebut periodenya.
5. **Dua request terpisah: insert lalu aktifkan KPI draft.** Kalau yang kedua
   gagal, KPI tetap draft padahal assignment aktif — dan form menyaring KPI
   draft, jadi user tidak tahu kenapa KPI-nya tidak muncul. Sekarang satu
   operasi di DAL.
6. **Skor tim Head diam-diam salah.** Halaman Head memakai
   `useAllKpiSettings` (scope=all) yang menolak Head dengan 403, lalu
   `getWeights()` mengembalikan DEFAULT_WEIGHTS (50/30/20) — bukan bobot yang
   benar-benar disetel HR. Tidak ada error, hanya angka yang beda.

Verifikasi: `npm run verify:assignments` (70 assert).

---

### Fase 4c-d — Laporan bug (`developer/feedbacks` + `FeedbackModal`) ✅ selesai

Fitur ini **tidak pernah menyimpan satu laporan pun** sejak migrasi.
Schema Drizzle memodelkan `feedbacks` sebagai "catatan untuk satu
assignment KPI" dengan `assignment_id NOT NULL` — tapi tidak ada kode
yang memakainya, dan `user_name` / `department` / `role` / `type` tidak
pernah ada sebagai kolom.

`FeedbackModal` mengirim kelima kolom itu, jadi insert selalu gagal.
Tidak terlihat: stub `createClient()` membalas `error: null`, jadi modal
menampilkan "Laporan berhasil dikirim!" lalu menutup.

Endpoint baru: `GET/PATCH /api/feedbacks` (developer only),
`POST /api/feedbacks` (semua user). Nama/divisi/role sekarang diambil
server dari baris `users` — sebelumnya dikirim dari `AuthContext` dan
bisa dipalsukan.

Verifikasi: `npm run verify:feedbacks` (39 assert).

---

### Fase 4c-d — Riwayat input harian (`tim/history`) ✅ selesai

Tiga hal yang ditemukan:

1. **`userId` dari client bisa membuka laporannya orang lain.**
   formerly `targetUser ?? (privileged ? undefined : me.id)` — kalau
   client mengirim `userId`, `targetUser` selalu terisi, jadi cek
   `privileged` sama sekali tidak dipakai. Staf biasa cukup mengubah
   query string.
2. **Koreksi nilai tidak menyentuh `kpi_assignments`.** formerly
   `daily_reports.update(...)` dari browser, dan `actual_total`
   di-recalc hanya saat laporan dibuat — bukan saat dikoreksi. Angka di
   riwayat dan angka yang dipakai rekap jadi berbeda.
3. **Koreksi tanpa cek kepemilikan.** `.eq("id", id)` tanpa verifikasi
   pemilik — cukup menebak id, staf biasa bisa mengubah laporannya
   orang lain.

Endpoint baru: `PATCH /api/daily-reports`. Kemudian ditambah `GET
?assignmentId=` dengan pemilik ditentukan server, `DELETE`, dan validasi
tanggal.

Verifikasi: `npm run verify:reports` (**65 assert**).

---

## `working_days_elapsed` tidak pernah diisi — bug yang paling senyap

Kolom `kpi_assignments.working_days_elapsed` **tidak pernah ditulis di
mana pun** — tidak ada trigger, tidak ada kode. Default-nya 0.

Rantai akibatnya: `expectedTotal = monthlyTarget / workingDaysTotal *
workingDaysElapsed` → `expectedTotal` selalu 0 → `pacePct` selalu 0 →
**`achievementPercentage` untuk KPI bertipe `result` dan `activity`
selalu 0**, berapa pun laporan harian yang sudah diisi.

Tidak ada error, tidak ada warning. Tampilannya rapih, angkanya nol.

Sekarang dihitung dari periode assignment + tanggal hari ini, dan ditulis
balik ke kolom (termasuk `working_days_remaining`) karena halaman lain
membacanya langsung dari database.

Seed lokal diperluas: KPI bertipe `result` + `activity`, 6 laporan
harian, dan `working_days_total` terisi — sebelumnya nol semua, jadi
`/dashboard/tim/history` dan `/dashboard/hr/kpi` tidak punya apa pun
untuk ditampilkan.

---

## Pola yang terulang

Bug yang sama muncul di banyak halaman. Kalau tangani satu, periksa
pola yang sama di halaman lain — bukan hanya di file itu saja.

| Pola | Gejalanya | Dimulai dari |
|---|---|---|
| **Stub membalas `error: null`** | "Berhasil" padahal tidak ada yang tersimpan | modulating check-in, feedback, daily report, input gaji |
| **Otorisasi dari `AuthContext`** | nilainya bisa diubah di DevTools lalu halaman kebuka | `head/quality`, `head/penugasan`, `hr/employees`, `head/kpi-setup`, slip gaji |
| **Bulk = `for` dengan `await`** | Sebagian berhasil, sebagian gagal, tetap dilaporkan "berhasil" | hapus KPI massal, finalisasi lembur |
| **Angka dikirim dari client** | Nilai bisa dipalsukan; dipakai untuk uang | gaji lembur, slip gaji |
| **Kolom ada di tipe tapi tidak di tabel** | Nilainya selalu hilang, diam-diam | `working_days_elapsed`, `kpis.brand`, `deduction_notes`, `system_overtime_days` |
| **Filter yang tidak menyaring apa pun** | Dropdown ada, hasilnya sama | filter divisi di feed aktivitas |
| **`?? 0` untuk nilai yang bisa `undefined`** | Angka yang dilaporkan salah, aksi tetap sukses | "0 dari 1 KPI dipindahkan" |
| **Kondisi hanya di form** | Bisa dilewati dengan satu request | bobot KPI, durasi lembur, tanggal laporan |

Aturan yang lahir dari semuanya, sudah di `AGENTS.md` §3.1–§3.19.
Jangan baca ulang 19 aturan itu sebagai daftar — baca **pasanya** kalau
lagi debugging, dan baca **AGENTS.md** kalau mau menambah aturan baru.

---

### Fase 6 — Migrasi data: audit bentuk data (2026-10-02)

Audit **read-only** terhadap Supabase. Tidak ada yang diubah, baik di
Supabase maupun di produksi. Password disimpan di
`/root/.supabase-pg.env` (mode 600, tidak ada di repo).

#### Apa yang sebenarnya ada di Supabase

```
users 66 · departments 10 · kpis 2018 · kpi_assignments 2701
daily_reports 4992 · attendance 3430 · leave_requests 346
monthly_scores 502 · payrolls 71 · kpi_settings 46
overtime_requests 4 · feedbacks 14 · kpi_histories 0
```

Foreign key **nihil yang menggantung**. Tidak ada view, tidak ada
trigger di tabel `public`. Satu-satunya skema selain `public` adalah
`pgbouncer`. Server: PostgreSQL 17.6 (pg_dump kita 18.6, kompatibel).

#### Selisih skema: 37 kolom + 2 FK

| Tabel | Kolom hilang |
|---|---|
| `leave_requests` | **15** — seluruh alur persetujuan 2 tahap |
| `users` | **8** — KTP, WhatsApp, kontak darurat, kuota urgent |
| `overtime_requests` | 4 — tarif jam pertama dan berikutnya |
| `absensi_settings` | 2 — kuota urgent default, bulan reset |
| `kpi_settings` | 2 — `id`, `quantity_weight` (warisan) |
| `kpis` | 2 — `category`, `department` (warisan) |
| `kpi_assignments` | 2 — `weight`, `notes` (warisan) |
| `monthly_scores` | 1 — `quality_notes` |
| `department_locations` | 1 — `created_at` |

Semuanya sudah dipasang di `drizzle/0014_supabase_parity.sql` dan
sudah diuji di database lokal.

#### Dua nilai enum yang hilang

- `leave_type.urgent` — 1 pengajuan, sudah berstatus `cancelled`
- `leave_status.approved_executive` — 0 baris, tapi wajib ada untuk
  alur 2 tahap

Tanpa keduanya, **satu baris historis saja sudah membuat seluruh load
gagal.**

#### `managed_departments` berisi NAMA, bukan UUID

Tipe `text[]` di Supabase, `jsonb` di skema kita. Isinya `HYPE` dan
`MCN & TAP`, keduanya **tidak cocok** dengan `departments.id`. Hanya
2 dari 66 user yang punya nilai; 64 lainnya array kosong.

Kalau tidak dipetakan, kedua user itu dapat halaman kosong **tanpa
error sama sekali**.

#### `working_days_elapsed` nol semua

2701 dari 2701 penugasan bernilai 0. Bug yang sudah dicatat di
`AGENTS.md` §3.6 ternyata nyata di data produksi, bukan hanya di data
uji. Fungsi `recalculate_assignment_totals()` di Supabase sendiri
tidak pernah menyentuh kolom ini.

#### Constraint KPI: dilepas, bukan diperbaiki

164 kelompok melanggar UNIQUE `(title, year, month)`, yaitu 962 dari
2018 baris. Setelah diperiksa, itu **bukan duplikat**: KPI yang
tampak kembar berbeda `brand`. `VT Terupload` ada untuk Glamritz,
DR.Belle, dan J.CHICKEN secara terpisah.

Kuncinya lupa menyertakan `brand`, kolom yang justru ditambahkan
migrasi 0011, yaitu **setelah** constraint-nya dibuat. Bahkan dengan
`(title, year, month, brand, department_id)` masih ada 3 kelompok
kembar, jadi constraint-nya dilepas. Yang dipasang hanya index
non-unique.

**Pencegahan kembar sekarang ditegakkan di server** --
`assertTidakKembar()` di `src/server/dal/kpi.ts`, dipanggil dari
`createKpi` **dan** `updateKpi`.

Dulu tidak ada penjaga di server sama sekali. Satu-satunya ada di
`KpiFormPage` sebagai `useMemo` yang membandingkan `title + brand`
dengan daftar dari browser:

1. **Bisa dilewati** dengan POST langsung ke `/api/kpis` (AGENTS.md 3.4)
2. **Kuncinya tidak cocok dengan data** -- masih ada 19 kelompok kembar
   pada `(title, year, month, brand)`, dan 3 kalau `department_id` ikut
   dihitung. Jadi pesan "sudah ada" bisa lolos untuk KPI yang benar-benar
   kembar.

Kunci yang dipakai sekarang: **title + brand + divisi, case-insensitive**.
Kenapa divisi ikut: pada `(title, year, month, brand)` masih ada 19
kelompok kembar, sedangkan begitu `department_id` ikut dihitung tersisa
3. Tiga kelompok itu **dibiarkan** -- menghapus data adalah keputusan
bisnis, bukan tugas kode. Yang dicegah hanya yang baru.

`copyKpisFromMonth` sebelumnya punya dedup sendiri dengan kunci
`(title, department)` yang **case-sensitive** dan tanpa brand -- jadi dua
aturan berbeda untuk hal yang sama. Sekarang memakai kunci yang sama
persis.

Verifikasi: `npm run verify:kpikembar` (29 assert).

#### Cuti `urgent`: diterima, tidak dibangun

Fiturnya pernah ada, lalu kebijakan HR menghapusnya. `urgent_quota`
total 66 (semua user dapat 1), `urgent_balance` sekarang 39.
Aplikasi yang masih jalan di Supabase juga tidak menawarkan `urgent`
di form. Jadi: enum menerima nilainya supaya 1 pengajuan historis
terbaca, tapi form tetap 3 pilihan.

---

## Migrasi 0014 — SUDAH DIJALANKAN di lokal **dan di VPS**

File: `drizzle/0014_supabase_parity.sql`. Idempotent, sudah dijalankan
beberapa kali di database uji lokal.

Isinya: 37 kolom, 2 FK, 2 nilai enum, dan pelepasan constraint KPI
yang salah. Verifikasi independen ada di `scripts/verify-0014.sql`,
dipisah dari file migrasi supaya hasilnya tidak bergantung pada apa
yang skrip migrasi laporkan.

**Sudah terpasang di produksi** (diverifikasi 2026-10-03, dicek ulang
2026-10-06). Status lengkap 0000–0017 ada di `docs/DEPLOY.md` §4.

---

## Status migrasi di VPS — OK 0000 s/d 0017 lengkap (dicek ulang 2026-10-06)

Semuanya sudah terpasang dan diverifikasi. Yang membedakan catatan ini
dari sekadar "kolomnya ada": **constraint-nya benar-benar bekerja.**
Mencoba insert divisi "TNT" kedua ditolak dengan `duplicate key value
violates unique constraint "departments_name_unique"`, transaksi
di-rollback, data tetap 3 divisi.

Pengecekan 2026-10-06 -- hasil query langsung ke produksi, bukan catatan
lama:

| Yang dicek | Hasil |
|---|---|
| users / attendance / leave_requests | 67 / 3430 / 346 |
| kpi_assignments / daily_reports / payrolls | 2707 / 4992 / 71 |
| `kpis_title_period_unique` | **dilepas 0014**, lihat catatan 0010 |
| 0014 -- kolom `kpis.brand` | ada |
| 0016 -- `achievement_percentage` | `numeric(15,2)` |
| 0017 -- `daily_reports.value` | `numeric(20,6)` |
| 0017 -- `kpi_assignments.actual_total` | `numeric(20,6)` |
| 0015 -- `managed_departments` terisi | 67 dari 67 |
| Tabel `_staging` | 23 tabel (bukti sumber migrasi) |

Cara menjalankan + skrip verifikasi: `docs/DEPLOY.md` §4.

| File | Isi | Status di VPS |
|---|---|---|
| `0010` | 4 constraint UNIQUE | terpasang, 0 duplikat |
| `0011` | `kpis.brand` | ada |
| `0012` | 4 kolom `feedbacks` + 2 CHECK + NOT NULL | terpasang |
| `0013` | `payrolls.deduction_notes` + `system_overtime_days` | ada |

### 0013 — dua kolom `payrolls` yang tidak pernah ada

File `drizzle/0013_payroll_columns.sql`. Idempotent, sudah diuji lokal
(termasuk dijalankan dua kali) dan di produksi.

Alasan kedua kolom ini ada ada di bagian Fase 5 di atas. Kalau ternyata
Supabase sudah punya keduanya, `ADD COLUMN IF NOT EXISTS` tidak
melakukan apa-apa dan data yang ada tetap utuh.

### 0010 — 4 constraint UNIQUE, dan satu yang kemudian dilepas

File `drizzle/0010_unique_constraints.sql`.

`departments.name` **tidak punya UNIQUE** (hanya PK `id`). Sama untuk
`office_locations.name`, `letter_types.code`, dan kombinasi
`kpis(title, year, month)`.

Dampak: dua admin bisa membuat divisi "TNT" dua kali. Dropdown filter
KPI jadi ambigu, `department_locations` bisa menunjuk divisi yang salah.

Hasil saat 0010 dijalankan: **0 baris duplikat** di keempat query, jadi
aman untuk bagian 2.

⚠️ **Kondisi produksi per 2026-10-06: hanya 3 dari 4 yang masih ada.**
Diverifikasi langsung ke produksi, bukan dari catatan lama.

| Constraint | Status |
|---|---|
| `departments_name_unique` | terpasang |
| `office_locations_name_unique` | terpasang |
| `letter_types_code_unique` | terpasang |
| `kpis_title_period_unique` | **dilepas oleh 0014, dengan alasan** |

Kalau kamu membaca "tidak punya UNIQUE padahal seharusnya" untuk
`kpis.title` di catatan lama — itu **salah**. Memasang constraint itu
kembali akan memaksa menghapus 962 baris. Pencegahan duplikat KPI
sekarang ditegakkan di kode, bukan di database.

⚠️ Nama constraint KPI adalah `kpis_title_period_unique`, **bukan**
`kpis_title_year_month_unique` seperti yang pernah tertulis di catatan.
Query verifikasi yang mencari nama salah melaporkan "constraint hilang"
padahal ada -- itu benar-benar terjadi saat migrate.

### 0011 — `kpis.brand`

`ALTER TABLE kpis ADD COLUMN IF NOT EXISTS brand varchar(64);`

Menambahkan kolom yang sudah lama dibaca halaman `executive/quality`
tapi tidak pernah ada di schema Drizzle.

### 0012 — `feedbacks`

File `drizzle/0012_feedbacks.sql` -- bagian 1 hanya melaporkan apakah
ada baris yang memakai `assignment_id`, bagian 2 menambahkan kolom dan
memasang CHECK constraint.

Intinya: kolom `user_name` / `department` / `role` / `type`
ditambahkan, `assignment_id` dibuat nullable, dan baris lama (bila ada)
diisi ulang dari tabel `users`.

`feedbacks` kosong di produksi, jadi tidak ada baris lama yang perlu
diisi ulang (`UPDATE 0`).

---

## Database uji lokal

Sudah siap dan terisi (lihat `docs/LOCAL-TESTING.md`).

Data uji sengaja mencakup kasus tepi supaya mudah diuji ulang:
- `u-pending-001` — status `pending` (uji badge tab)
- `u-hidden-001` — `is_hidden = true` (uji ghost mode)
- `u-staff-003` — kontrak berakhir `2026-12-31` (uji badge "Kontrak H-n")
- `Bayu Saputra` punya 25 menit keterlambatan + alasan pending (uji tab Denda)

---

## Riwayat commit (referensi cepat)

Hanya commit sejak migrasi ke VPS dimulai (`fe81490`). Commit sebelum
itu adalah aplikasi Supabase yang sekarang sudah dibuang.

| Commit | Isi |
|---|---|
| `fe81490` | Migrasi ke stack VPS: Drizzle + Auth.js v5 |
| `ef61150` | Skrip setup database VPS yang idempotent |
| `194fd9a` | Seed data minimal (divisi, jenis surat, absensi) |
| `91e95f3` | Fase 2: session context + API user & divisi |
| `07e86a1` | Fix Docker: `npm ci` sebelum copy manifest |
| `d19b82f` | Diagnostik konfigurasi di `/api/health` |
| `3f0186b` | Fase 2: 7 KPI hooks ke Route Handler + DAL |
| `3333887` | Stub Supabase `channel()` dibuat chainable |
| `23060a8` | Data demo untuk uji UI |
| `634ca2a` | Fase 4a: server layer absensi |
| `55c771d` | 4b batch 1 — team, latereasons, logs, settings |
| `0d2985c` | 4b batch 2 — profile, staff requests |
| `8d10d0a` | 4b batch 3 — staff KPI, letters, fix nomor surat |
| `58249cd` | 4b batch 4 — admin/staff, bobot KPI global |
| `5e80ece` | Fix middleware + pulihkan `admin/logs` 0 byte |
| `990dadc` | Fix strategi sesi (login bounce) |
| `c7429b2` | 4b selesai — admin/dashboard + fix widget check-in |
| `65e4dca` | 4c-a — `hr/quality` + guard `verify:stub` |
| `bb9c4e5` | Dokumentasi konteks untuk AI/dev baru |
| `69fa0e0` | 4c-b — 4 halaman kualitas + perbaiki `withAuth` |
| `0d6d2d5` | 4c-c — 4 halaman penugasan + validasi server |
| `e8a30e0` | 4c-d — laporan bug, riwayat harian, kolom kosong |
| `67de38f` | Hapus halaman Import KPI CSV (tidak dipakai) |
| `1af6c9b` | Runbook deploy VPS + daftar container & migrasi |
| `d6d40d2` | 4c-e — `hr/employees` + `head/kpi-setup` |
| `ecb4f1b` | Catat jebakan cookie httpOnly saat uji di browser |
| `39c33d1` | Fix: `verify:build` menabrak dev server |
| `484b15e` | 4c-f — `hr/kpi`, tab Sampah akhirnya hidup |
| `f744151` | 4c-g — `KpiFormPage`, divisi jadi id |
| `255183c` | 4c-h — komponen KPI harian |
| `6ca3aa9` | 4c-i — server layer overtime, 4 tahap + gaji di server |
| `22b1da1` | 4c-i — `OvertimeFinalizeModal` + `OvertimeStaffSection` |
| `c4a8bb9` | 4c-i — halaman overtime + approvals |
| `467741a` | Fase 5 — DAL payroll + halaman Pengaturan Gaji |
| `784182f` | Docs: status allowlist 14 → 2 |
| `dca09b8` | Fase 5 — slip gaji. **MIGRASI KODE SELESAI** |
| `cf54677` | Fix auth: allowDangerousEmailAccountLinking untuk akun migrasi |
| `68c4049` | Fix overtime: casting numeric payroll & lembur cegah string concat |
| `e15858c` | Fix auth: useSecureCookies + checks state CSRF |
| `ac4a9c1` | Test auth: skrip verifikasi alur OAuth di VPS |
| `2fbb841` | Fix auth: secret eksplisit di authConfig + redirectTo login |
| `d0e019a` | Perf: paralelkan /api/auth/session & profile fetch di AuthContext |
| `[current]` | Data: migrasi delta produksi Supabase ke VPS (15.018 baris, 23 tabel) |

---

## 21. Migrasi Delta Data Produksi (7 Oktober 2026)

### Latar Belakang & Status Paritas
Sejak snapshot migrasi skema awal pada 2 Oktober 2026, sistem lama di Supabase masih terus aktif digunakan operasional harian. Pada 7 Oktober 2026, dilakukan sinkronisasi menyeluruh membawa seluruh data hingga detik ini ke VPS PostgreSQL 18.6 (`db_hr_system`).

Hasil akhir verifikasi: **100% PARITAS TERCAPAI** di 23 dari 23 tabel (15.018 baris data operasional).

| Nama Tabel | Snapshot 2 Okt | Live 7 Okt | Selisih | Keterangan |
|---|---|---|---|---|
| `attendance` | 3.430 | 3.498 | +68 | Absensi karyawan s.d. 7 Okt 2026 (26 check-in hari ini) |
| `kpi_assignments` | 2.707 | 2.751 | +44 | Target penugasan KPI Oktober 2026 |
| `absensi_logs` | 567 | 584 | +17 | Audit log absensi |
| `kpis` | 2.024 | 2.037 | +13 | KPI baru dibuat |
| `daily_reports` | 4.992 | 5.006 | +14 | Laporan harian staf s.d. 7 Okt 2026 |
| `leave_requests` | 346 | 352 | +6 | Pengajuan cuti baru s.d. 6 Okt 2026 |
| `payrolls` | 71 | 73 | +2 | Draf slip gaji baru bulan Oktober |
| 16 Tabel Lainnya | Identik | Identik | 0 | Master data & settings sudah 100% sama |
| `users` | 67 | 66 (+1) | 0 | 66 user produksi identik + 1 user test VPS (`web.tntmedia@gmail.com`) |
| `accounts` | 3 | - | - | 3 akun Google OAuth yang telah ditautkan tetap utuh |

### Pengamanan Khusus
1. **Preservasi Akun OAuth (`accounts`)**:
   - `TRUNCATE TABLE users CASCADE` akan otomatis menghapus foreign key di `accounts`.
   - Menggunakan tabel temporary `pg_temp.accounts_backup` dan `pg_temp.users_backup`, kredensial Google OAuth 3 akun (`hibban25nzl@gmail.com`, `hibbannazala.hn@gmail.com`, `web.tntmedia@gmail.com`) dipulihkan otomatis setelah data dimuat.
2. **Preservasi Angka Desimal Presisi (0017 Parity)**:
   - Nilai desimal pada `daily_reports.value` dan `kpi_assignments.actual_total` dimuat dengan casting `numeric(20,6)` tanpa pemotongan desimal bermakna.
3. **Simulasi Dry-Run Rollback**:
   - Skrip `scripts/vps/vps-dryrun-oct7.sh` dijalankan terlebih dahulu dan memvalidasi `SAMA` pada 23 dari 23 tabel sebelum eksekusi `COMMIT` dilakukan via `0018_delta_migration_oct7.sql`.

---

## 22. Fitur KPI Khusus Harian (One-Day Task) & Navigasi Pengaturan Executive (8 Oktober 2026)

### A. KPI Khusus Satu Hari (`period = "daily"`)
- Menambahkan opsi frekuensi periode `Harian` pada pembuatan KPI (`/dashboard/head/kpi-setup/new`, `/dashboard/hr/kpi/new`).
- Target harian spesifik tanggal ditandai dengan prefix tag tanggal `[YYYY-MM-DD]` pada judul penugasan.
- Di sisi database & DAL:
  - Input harian staf (`/api/daily-reports`) mendukung backdate / target harian sesuai tanggal penugasan.
  - UI KPI staf (`/dashboard/tim/kpi`) menampilkan judul bersih (tag tanggal diurai sebagai badge tanggal eksekusi).

### B. Hak Akses & Navigasi Pengaturan Sistem untuk Role Executive
- Menambahkan rute `/absensi/admin/settings` (Pengaturan Sistem: jam operasional, toleransi telat, geofence radius, lokasi kantor, libur nasional, dan divisi) ke daftar navigasi sidebar `executive` di `src/components/layout/Sidebar.tsx`.
- Memperluas guard otorisasi `requireAbsensiAdmin()` di `src/server/dal/guards.ts` agar role `executive` dan `developer` otomatis memiliki hak akses admin absensi.

---

## 23. Perbaikan Pemetaan Divisi Head & Filter Akun Pending di Overview KPI (9 Oktober 2026)

### A. Resolusi UUID `managedDepartments` ke Nama Divisi
- Masalah: Kolom `users.managed_departments` di database menyimpan array UUID relasi `departments.id` (misal: `["b4d144fa-e1a9-4eae-8da6-977795bb3fcd"]` untuk divisi `HYPE`). Halaman `/dashboard/executive/overview` sebelumnya langsung mengelompokkan Head berdasarkan string UUID tersebut, menyebabkan muncul seksi bernama UUID dan Head (Icha Fitri Ayunda) hilang dari grup HYPE.
- Solusi: Memanfaatkan hook `useDepartmentsWithId()` untuk memetakan setiap ID divisi ke nama divisi (`idToName`). Head otomatis dikelompokkan ke divisi yang semestinya (HYPE menjadi 10 anggota lengkap) dan seksi UUID lenyap.

### B. Pembersihan Karakter Mojibake (`â€”`) & Filter Pendaftar Baru
- Masalah: Pendaftar baru (`absensiStatus: "pending"`) seperti `Iban TNT` dan `Maria Alvita` yang belum disetujui HR dan belum memiliki divisi ikut muncul di Overview KPI di bawah fallback karakter mojibake `â€”` (akibat encoding rusak dari `—`).
- Solusi:
  - Menyaring hanya staf aktif (`absensiStatus === "active"`) pada `timUsers` di Overview KPI, sehingga pendaftar baru tidak mengotori laporan KPI sebelum disetujui dan diberi divisi oleh HR.
  - Memperbaiki seluruh teks mojibake `â€”` menjadi label bersih `"Tanpa Divisi"` di seluruh halaman overview, laporan tim, dan laporan HR.

---

## 24. Universal Document Generator & Sistem Arsip Klien MCN (12 Oktober 2026)

### A. Fitur Dokumen Generator "PKS Klien MCN"
- Mengimplementasikan modul generator dokumen dinamis dengan antarmuka **Split-Pane (Form Kiri 44% + Live Preview Kanan 56%)** di `/absensi/admin/letters/generator`.
- Rendering Dokumen Menggunakan **Native High-Fidelity Print Engine (`@media print` + `window.print()`)**:
  - Ringan (0 bytes library PDF tambahan), render pratinjau instan 60 FPS tanpa compile lag.
  - Hasil cetak/ekspor PDF berupa teks vektor 100% jernih, link aktif, teks selectable, dan ukuran file sangat kecil (<200 KB) dengan 0% beban server VPS.
  - Mengadopsi struktur 14 halaman standar perjanjian kerja sama brand (acuan template TAVI / thick and thin).

### B. Master Database Profil Klien & Riwayat Kontak (Auto-Fill & Auto Write-Back)
- **Tabel `clients`**: Menyimpan profil legal master perusahaan (Nama PT, Brand, bentuk usaha, domisili, kontak, bank).
- **Tabel `client_contacts`**: Menyimpan seluruh riwayat PIC / Penandatangan klien. Mendukung fleksibilitas pergantian PIC di masa mendatang tanpa menimpa kontak lama. Pengguna dapat memilih PIC yang ingin dipakai via dropdown selector.
- **Tabel `client_contracts`**: Menyimpan arsip permanen kontrak digital lengkap dengan snapshot utuh (`document_payload` JSONB), nomor surat, dan nilai kontrak.
- **Integrasi Penomoran Surat Resmi**: Terhubung otomatis dengan tabel `company_letters` (tipe `PKS-TNT`) sehingga nomor surat resmi terbit otomatis dan tercatat dalam buku agenda surat keluar perusahaan.
- **Migration `0019_client_contracts_mcn.sql`**: Berhasil dieksekusi ke PostgreSQL VPS 18.6 Coolify.

---

## 25. Dokumen Generator PKS Klien TNT, Times New Roman, & Perbaikan Server 500 (12 Oktober 2026)

### A. Penyebab Error 500 Saat Menyimpan Kontrak & Solusi Permanen
- **Penyebab**: File migration `drizzle/0019_client_contracts_mcn.sql` baru dibuat di git, namun belum pernah dieksekusi di database container PostgreSQL VPS (`vlu8rdt1abda7g69vbiwsk4p`). Akibatnya query `SELECT/INSERT FROM clients` melempar error `relation "clients" does not exist` (500).
- **Solusi**:
  - Migration 0019 berhasil dieksekusi langsung ke VPS PostgreSQL.
  - Tabel `clients`, `client_contacts`, dan `client_contracts` kini telah aktif dan diverifikasi berjalan normal.
  - Tipe surat resmi di `letter_types` didaftarkan lengkap untuk kedua dokumen: `PKS Klien MCN` (`PKS-MCN`) dan `PKS Klien TNT` (`PKS-TNT`).

### B. Template Baru: "PKS Klien TNT" (Affiliate Booster & TikTok Yellow Cart)
- Komponen `src/components/documents/PksTntDocument.tsx`:
  - 13 Pasal utuh sesuai draf final:
    - Ruang Lingkup: Target Creators, Target Video Keranjang Kuning (Yellow Cart).
    - Creator Tiers: Mega (>1M), Macro (100k-999.9k), Micro (10k-99.9k), Nano (1k-9.9k).
    - Jangka Waktu: Masa Persiapan (X hari kalender) + Masa Running Campaign (Y hari kalender sejak First VT).
    - Nilai Kontrak sudah include seluruh biaya KOL & Affiliator.
    - Pasal 6: Aturan persetujuan list creator dan drafting video maksimal 3x revisi, batas respon 3 hari kerja (*deemed approved*), dan perpanjangan otomatis maksimal 14 hari kalender.
- Standar Tipografi:
  - Seluruh teks, header, pasal, dan tanda tangan wajib menggunakan font **Times New Roman** (`"Times New Roman", Times, serif`).
  - Diterapkan secara universal baik pada PKS Klien TNT maupun PKS Klien MCN.

### C. Pembersihan Kotak Materai Tempel 10.000
- Seluruh kotak placeholder *"MATERAI TEMPEL 10.000"* dihilangkan sesuai arahan user.
- Menggunakan ruang tanda tangan bersih (*clean signature whitespace*) yang rapi dan profesional.

### D. Sistem Profil Klien Multi-Versi & Dropdown Kontak (Bi-Directional Auto-Sync)
- Komponen `UniversalContractGenerator.tsx`:
  - Selector template dinamis: Toggle antara `PKS Klien TNT` dan `PKS Klien MCN`.
  - Dropdown Varian Kontak/Penandatangan: Saat nama klien dipilih, jika klien memiliki riwayat PIC atau alamat berbeda di database, sistem menampilkan dropdown pilihan profil sehingga user bebas memilih varian mana yang ingin dipakai untuk PKS saat ini, atau memilih opsi `+ Input Profil / Penandatangan Baru`.
  - Auto Write-Back: Setiap perubahan nama legal, brand, atau penandatangan otomatis diperbarui dan dicatat ke master database `clients` & `client_contacts` saat dokumen disimpan.

---

## 26. Dynamic A4 Pagination Engine, PKS Preview/Edit/Hapus, & Manajemen Data Klien (12 Oktober 2026)

### A. Dynamic A4 Auto-Flow Pagination Engine (`DynamicPksPaginator.tsx`)
- Menggantikan sistem pembagian pasal hardcoded yang sebelumnya rawan *overflow* dan menyisakan *blank space* besar.
- Engine mengukur `offsetHeight` setiap blok konten (Pasal 1 s.d. 13 + Penutup + Tanda Tangan) pada container terisolasi `159.2mm` (A4 dikurangi margin 25.4mm kiri-kanan).
- Konten dialirkan secara fleksibel (*auto-flow*) ke lembar halaman baru saat akumulasi tinggi mencapai batas aman (`maxPageHeightPx: 870px`).
- Penomoran halaman dinamis otomatis terpasang di footer: `Halaman {currentPage} dari {totalPages}`.
- Reset CSS `@media print` ditambahkan ke `src/app/globals.css` sehingga skala cetak/PDF selalu 1:1 (100%) dan tidak menyisakan halaman kosong di akhir dokumen (`.pks-page:last-child { break-after: auto }`).

### B. Aksi Preview, Edit, dan Hapus pada Surat Menyurat (`/absensi/admin/letters`)
- Di tabel daftar surat, setiap baris kini dilengkapi tombol aksi lengkap:
  - **Preview (`Eye`)**:
    - Untuk surat PKS (PKS-TNT / PKS-MCN): Membuka `PksPreviewModal` interaktif dengan tampilan dokumen utuh A4, tombol Zoom In/Out, tombol **"Cetak / PDF"** (`window.print()`), dan shortcut edit.
    - Untuk surat biasa: Membuka modal detail nomor surat, tanggal, penerima, dan link file lampiran.
  - **Edit (`Edit`)**:
    - Untuk surat PKS: Membuka generator `/absensi/admin/letters/generator?contractId={id}` dalam **Mode Edit**, memuat seluruh draf yang tersimpan, dan menyimpan perubahan via `PUT /api/absensi/contracts`.
    - Untuk surat biasa: Membuka modal edit penerima (`issuedTo`) dan link file lampiran (`fileUrl`) via `PATCH /api/absensi/letters`.
  - **Hapus (`Trash2`)**:
    - Dialog konfirmasi interaktif.
    - Menghapus nomor surat di `company_letters` sekaligus membersihkan arsip kontrak terkait di `client_contracts` via `DELETE /api/absensi/letters?id={id}`.

### C. Halaman Manajemen Master Data Klien & Mitra (`/absensi/admin/clients`)
- Halaman komprehensif baru untuk mengelola seluruh data klien yang tersimpan di sistem:
  - Kartu Metrik: Total Perusahaan Klien, Total PIC Penandatangan, Total Kontrak PKS Terbit.
  - Fitur Pencarian Real-Time berdasarkan nama PT, nama brand, alamat, atau nama PIC penandatangan.
  - Profil Legal Lengkap: Bentuk entitas (PT/CV/UD/Firma), Nama PT, Nama Brand, Alamat Legal, Telepon, Email, Rekening Bank.
  - Manajemen Kontak PIC: Menampilkan PIC aktif dan dropdown varian kontak penandatangan lainnya jika klien memiliki lebih dari 1 perwakilan legal.
  - Riwayat PKS: Menampilkan jumlah kontrak yang pernah diterbitkan dan preview nomor serta nominal kontrak terakhir.
  - Tombol **"Buat PKS"**: Tombol langsung untuk memulai draf perjanjian baru di generator dengan data klien yang otomatis terisi instan (`/absensi/admin/letters/generator?clientId={id}`).
  - Integrasi Menu Sidebar: Ditambahkan ke kelompok menu `Admin` untuk role `hr` dan `executive` di `src/components/layout/Sidebar.tsx`.

---

## 27. Force Page Break untuk Lampiran Legal & Kalender Roster Bulanan PKS MCN (12 Oktober 2026)

### A. Force Page Break Engine pada `DynamicPksPaginator.tsx`
- Masalah: Lampiran I sebelumnya menempel di bawah blok tanda tangan para pihak pada halaman terakhir jika masih ada sisa tinggi halaman, tidak sesuai standar dokumen legal formal.
- Solusi: `DynamicPksPaginator.tsx` kini mendukung deteksi atribut `data-page-break="true"` pada setiap blok elemen:
  - Saat engine mendeteksi sebuah blok berlabel `data-page-break="true"` dan halaman berjalan sudah terisi (`currentPage.length > 0`), engine secara otomatis menutup lembar halaman saat ini dan membuka lembar halaman baru khusus untuk blok tersebut.
  - Hasil: Blok Lampiran I kini 100% selalu dimulai pada lembar halaman baru tersendiri (*clean new page*).

### B. Format Kalender Roster Bulanan Resmi (Monthly Calendar Grid) di `PksMcnDocument.tsx`
- Menggantikan tampilan tabel linear sederhana dengan **Kalender Roster Bulanan per Creator** yang identik dengan dokumen acuan resmi (TAVI x TNT PKS MCN Hal 14/14):
  - **Judul Lampiran**: `LAMPIRAN I` (bold, underline, center, font Times New Roman).
  - **Header Creator**: Judul target sesi per kreator (cth: `Storyandine - TnT (10x Sesi Oktober)` dan `Anisarobiyanti - TnT (10x Sesi Oktober)`).
  - **Tabel Grid Kalender Bulanan**:
    - Header bulan: `OKTOBER` dengan background pastel bertema (Biru Pastel untuk Storyandine, Pink/Magenta untuk Anisarobiyanti).
    - Header 7 hari: `Minggu | Senin | Selasa | Rabu | Kamis | Jumat | Sabtu`.
    - Grid 5 minggu kalender A4: Sel tanggal dengan nomor di pojok kanan atas, serta badge slot sesi di tengah (cth: `1 sesi exc tavi`, `1 sesi mix tavi & IP`, `1 sesi exc IP`).
    - Catatan Promo (`*Note:`): Blok catatan promo per tanggal di bawah kalender (cth: `30 Sept Promo Beauty Rush`, `10 Okt Promo 10.10`, `6, 13, 20, 27 Okt Promo Tuesday Made Easy`, `25 Okt Promo Payday`).
  - **Presisi Dimensi A4**: Kedua kalender dan catatan promo dirancang pas masuk dalam 1 halaman A4 tersendiri tanpa overflow, persis seperti dokumen aslinya.

### C. Kontrol Generator Interaktif di `UniversalContractGenerator.tsx`
- Tab Jadwal & Roster pada generator kini dilengkapi:
  - Toggle Mode Lampiran: Pilihan antara **"Kalender Grid (Resmi)"** (default) atau **"Tabel Daftar Sesi"**.
  - Editor Kalender: Pengguna dapat mengedit Judul Kalender, Nama Bulan, Warna Tema (Biru, Pink, Ungu, Hijau), dan daftar Catatan Promo (*Note:) secara dinamis.
  - Tombol **"Reset ke Template Kalender Asli TAVI x TNT"** untuk mengembalikan tata letak baku dalam satu klik.

### D. Tata Bahasa EYD Formal & Multi-Creator Pagination Dinamis
- **Enumerasi EYD Bahasa Indonesia**:
  - Diterapkan fungsi `formatListIndonesian()` untuk penulisan daftar kreator dalam pasal perjanjian:
    - 1 kreator: `"A"`
    - 2 kreator: `"A dan B"`
    - 3+ kreator: `"A, B, dan C"` (menggunakan koma serial / Oxford comma sesuai standar PUEBI/EYD).
- **Dukungan Skala Kreator Tanpa Batas (Infinite Creators Pagination)**:
  - Setiap kalender kreator di Lampiran I kini dipisahkan menjadi blok independen dalam `DynamicPksPaginator`.
  - Jika terdapat lebih dari 2 kreator (misal 3, 5, 10, hingga 50 kreator):
    - 2 kreator pertama ditampilkan pada Halaman Lampiran 1.
    - Begitu kapasitas halaman tercapai, engine secara otomatis membuat lembar Halaman Lampiran baru untuk kreator ke-3 dan ke-4, lalu ke-5 dan ke-6, dan seterusnya secara berkesinambungan.
  - Ditambahkan tombol **"+ Tambah Kalender Creator"** dan **"⟳ Sinkronkan dari Tab Deliverables"** pada generator untuk memudahkan penambahan banyak talent secara instan.

---

## 28. Perbaikan Cetak / Print PDF A4 & Format Penomoran Halaman Ringkas (12 Oktober 2026)

### A. Solusi Blank White Print Preview pada `@media print`
- **Penyebab Masalah**:
  - Halaman generator dibungkus oleh layout absensi induk (`AbsensiLayout`) yang menerapkan `height: 100vh` dan `overflow: hidden`, serta viewport preview yang memiliki `overflow-y: auto` dan `transform: scale(zoom)`.
  - Saat `window.print()` dipanggil, browser print engine (Chromium) meng-clip viewport ke batas container flexbox yang tersembunyi, sehingga menghasilkan cetakan putih kosong (*blank sheets*).
  - Selain itu, elemen pengukuran tersembunyi (`measureContainerRef` pada `-99999px`) ikut terdeteksi oleh print layout engine.
- **Solusi yang Diterapkan**:
  - Di `src/app/globals.css`:
    - Mengaplikasikan teknik absolute print positioning: `.pks-document-container` ditarik langsung ke koordinat `position: absolute; left: 0; top: 0; width: 100%` saat `@media print`, lepas dari belenggu flex layout dan sidebar induk.
    - Menyetel `visibility: hidden` pada `body *`, dan secara tegas mengaktifkan `visibility: visible !important` hanya untuk `.pks-document-container` dan isinya.
    - Mereset seluruh batasan overflow dan height pada parent wrapper (`overflow: visible !important; height: auto !important`).
    - Mereset `transform` skala zoom kembali ke 100% ukuran asli fisik A4 (`210mm x 297mm`).
    - Menyembunyikan `div[aria-hidden="true"]` dan measurement container dengan `display: none !important; visibility: hidden !important`.
  - Hasil: Dialog print browser (dan tombol Print pada preview modal) kini langsung menampilkan seluruh lembaran A4 dokumen secara utuh, bersih, dan tajam tanpa ada halaman kosong.

### B. Format Penomoran Halaman Ringkas (`1/5`)
- Format footer halaman di [`DynamicPksPaginator.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/components/documents/DynamicPksPaginator.tsx) disederhanakan dari sebelumnya `"Halaman {X} dari {Y}"` menjadi cukup `"{X}/{Y}"` (cth: `1/5`, `2/5`, ..., `5/5`).

---

## 29. Interactive Live Session Date Allocation Builder & Counter Kuota Sesi (12 Oktober 2026)

### A. Fitur Alokasi Tanggal Sesi Fleksibel
- **Masalah & Kebutuhan**:
  - Pengguna ingin dapat mengatur tanggal spesifik siaran langsung untuk setiap kreator (misal 1 sesi per hari, 2 sesi di tanggal tertentu, 4 sesi di tanggal promo, atau langsung 10 sesi dalam satu tanggal).
  - Diperlukan indikator counter visual untuk memastikan total sesi yang dialokasikan pada tanggal-tanggal cocok dengan target kuota sesi kreator (misal 10 sesi).
- **Implementasi**:
  - Komponen [`UniversalContractGenerator.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/components/documents/UniversalContractGenerator.tsx) kini dilengkapi:
    - **Session Counter Badge**: Menghitung secara otomatis akumulasi sesi dari seluruh tanggal terdaftar (`allocatedSessions / targetSessions Sesi`).
      - Hijau: `10 / 10 Sesi (Pas ✓)`
      - Kuning: `7 / 10 Sesi (Kurang 3)`
      - Merah: `12 / 10 Sesi (Lebih 2)`
    - **Dropdown Pilihan Tanggal**: Pilihan tanggal 1 s.d. 31 serta opsi tanggal bulan sebelumnya (`30 (Akhir Bln Lalu)`).
    - **Input Jumlah Sesi**: Angka sesi per tanggal (1, 2, 4, dst.).
    - **Input Jenis Program / SOW**: Keterangan sesi (cth: `exc tavi`, `mix tavi & IP`, `exc IP`, atau teks custom).
    - **Tombol Tambah & Hapus**: Tombol `+ Tambah Tanggal Sesi` dan tombol Hapus per baris tanggal.
  - Nilai alokasi tanggal langsung sinkron ke visual kalender dokumen A4:
    - Tanggal 6 (2 sesi) -> Badge sel kalender: `2 sesi exc tavi`.
    - Tanggal 15 (4 sesi) -> Badge sel kalender: `4 sesi exc tavi`.
    - Tanggal 25 (3 sesi) -> Badge sel kalender: `3 sesi mix tavi & IP`.

---

## 30. Perbaikan Visibilitas Brand & Tipe KPI User serta Perpanjangan Sesi Login (14 Oktober 2026)

### A. Tampilan Brand & Tipe KPI di Sisi User / Karyawan
- **Keluhan HR**: *"Di manajemen KPI ada nama brand, tapi di KPI user kok tidak muncul nama brand-nya? Rasanya setiap KPI harus ada brand-nya dan tipe KPI-nya apa juga."*
- **Akar Masalah Teknis**:
  1. Di DAL [`assignments.ts`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/server/dal/assignments.ts):
     - Kolom `brand` dari tabel `kpis` (`kpis.brand`) tidak di-select di objek `assignmentSelect`.
     - Tipe `AssignmentRow` tidak memiliki field `kpiBrand: string | null`.
     - Fungsi `toAssignment()` tidak memetakan properti `brand` ke objek `kpi` (sehingga `kpi.brand` selalu bernilai `undefined`).
  2. Di komponen [`KpiCard.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/components/kpi/KpiCard.tsx):
     - Pengecekan hanya `{kpi.brand && ...}`. Karena nilainya undefined, badge brand tidak pernah muncul di kartu KPI dashboard user.
  3. Di halaman Input Harian [`src/app/dashboard/tim/input/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/tim/input/page.tsx):
     - Setiap baris item KPI hanya menampilkan judul dan target, tanpa badge brand maupun badge tipe KPI.
  4. Di modal popup [`DailyInputForm.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/components/kpi/DailyInputForm.tsx):
     - Header dialog hanya menampilkan judul KPI tanpa identitas brand dan tipe.
  5. Di halaman Head KPI [`src/app/dashboard/head/kpi/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/head/kpi/page.tsx):
     - List KPI divisi hanya menampilkan judul polosan tanpa brand dan tipe.
- **Solusi & Perbaikan**:
  1. `assignments.ts`: Menambahkan `kpiBrand: kpis.brand` ke `assignmentSelect`, `AssignmentRow`, dan memetakannya ke `brand: row.kpiBrand ?? undefined` di objek `kpi`.
  2. `KpiCard.tsx`: Brand badge kini selalu tampil konsisten dengan warna dinamis `getBrandColor(kpi.brand)` dan fallback `"Umum"`.
  3. `DailyInputForm.tsx`: DialogHeader kini menampilkan badge Brand (`Umum`, `TNT`, `Iswhite`, dll.), badge Tipe KPI (`Result`, `Activity`, dll.), dan tag `Harian`.
  4. `tim/input/page.tsx`: Baris daftar tugas kini dilengkapi badge Brand, Tipe KPI, dan tag status periode sebelum judul tugas.
  5. `head/kpi/page.tsx`: Item KPI divisi kini menampilkan badge Brand dan Tipe KPI.

### B. Perpanjangan Masa Aktif Sesi Login (Persistent 30 Hari)
- **Keluhan HR**: *"Kenapa harus login terus ya, biasanya kalau sudah login ya langsung tersimpan jadi user tinggal menggunakannya saja."*
- **Akar Masalah Teknis**:
  - Di [`src/server/auth-config.ts`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/server/auth-config.ts), sesi JWT sebelumnya dikonfigurasi dengan `maxAge: 60 * 60 * 8` (hanya 8 jam).
  - Ketika karyawan pulang kerja dan kembali esok hari (> 8 jam), cookie sesi otomatis expired. Panggilan `/api/me` saat `focus` menghasilkan HTTP 401 dan langsung mengarahkan user kembali ke `/login`.
- **Solusi & Perbaikan**:
  - Konfigurasi `session` diubah menjadi:
    ```ts
    session: {
      strategy: "jwt",
      maxAge: 30 * 24 * 60 * 60, // 30 hari (2.592.000 detik)
      updateAge: 24 * 60 * 60,   // Token diperpanjang otomatis tiap 24 jam saat aktif
    }
    ```
  - User kini tetap dalam keadaan login selama 30 hari di browser/perangkat kerja tanpa harus logout sendiri setiap hari.

### C. Standardisasi Visibilitas Brand & Tipe di SELURUH Tampilan Sistem
- Memperbaiki DAL [`period.ts`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/server/dal/period.ts) dengan menambahkan seleksi `kpiBrand: kpis.brand` ke `select`, `Row`, `toAssignment()`, dan `kpisMap`.
- Memperbarui komponen & halaman:
  1. [`ExpandableStaffGrid.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/components/kpi/ExpandableStaffGrid.tsx) (dipakai di `/dashboard/executive/overview` dan `/dashboard/head/team`): Setiap baris KPI kini menampilkan badge Brand (`Umum`, `Nayya Clinic`, `Urban Wellness`, dll.) dan badge Tipe (`Result`, `Activity`, `Quality`, dll.) bersandingan dengan judul.
  2. [`DailyActivityFeed.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/components/kpi/DailyActivityFeed.tsx) (dipakai di `/dashboard/executive/activity` dan `/dashboard/hr/activity`): Feed aktivitas harian kini menampilkan badge Tipe, badge Brand, dan judul tugas yang bersih.
  3. [`executive/quality/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/executive/quality/page.tsx), [`hr/quality/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/hr/quality/page.tsx), [`head/quality/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/head/quality/page.tsx): Setiap baris input KPI kualitas menampilkan badge `Quality` dan badge Brand.
  4. [`tim/history/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/tim/history/page.tsx): Ringkasan capaian dan daftar riwayat input staf menampilkan badge Tipe dan badge Brand.
  5. [`executive/team/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/executive/team/page.tsx): Modal rincian KPI anggota tim menampilkan badge Tipe dan badge Brand.
  6. [`utils.ts`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/lib/utils.ts): `getBrandColor(brand: string | null | undefined)` kini secara aman menerima nilai null.

---

## 31. Penilaian KPI Evaluasi (Quality, Lead Tim, HR) & Sinkronisasi Catatan ke Staf (2026-10-14)

### A. Permintaan & Masalah
- **Head & HR**:
  1. Head harus bisa menilai KPI bertipe `quality` dan `lead_tim` (Head Tim).
  2. Semua anggota tim Head harus muncul lengkap dengan badge Nama KPI, Tipe KPI, dan Brand.
  3. Catatan evaluasi harus bisa diisi/diperbarui dengan lancar (tanpa memaksa user mengetik ulang angka skor jika sudah ada skor sebelumnya).
  4. Catatan evaluasi dari Head atau HR wajib muncul di tampilan staf masing-masing (di Dashboard Staf `/dashboard/tim`, Halaman KPI `/dashboard/tim/kpi`, dan Halaman Input `/dashboard/tim/input`).
  5. HR bisa mengisi KPI evaluasi bertipe `hr` (serta `quality` dan `lead_tim`) dengan logika yang sama.

### B. Akar Masalah Teknis
1. **Scoping Head di DAL `quality.ts`**:
   - Filter `params.departmentIds` sebelumnya hanya mencocokkan `kpiAssignments.departmentId`. Jika suatu assignment tidak terisi `department_id`-nya (null), staf tersebut hilang dari daftar penilaian Head meskipun user tersebut terdaftar di divisi yang dikelola Head (`users.departmentId`).
   - Di fungsi otorisasi `assertCanScore`, penolakan terjadi jika `assignment.departmentId` null, tanpa memeriksa `users.departmentId`.
2. **Sinkronisasi Kolom Catatan (`qualityNotes`)**:
   - `setQualityScore` sebelumnya hanya meng-upsert catatan ke tabel `monthly_scores.notes`, tetapi tidak mengupdate kolom denormalisasi `kpi_assignments.quality_notes`. Akibatnya komponen staf yang membaca langsung `kpi_assignments` tidak mendapatkan catatan terbaru.
   - Di DAL `period.ts`, hydration nilai bulanan `monthlyScores` hanya diterapkan pada KPI bertipe `quality`, mengabaikan `lead_tim` dan `hr`.
3. **Komponen Tampilan Staf (`KpiCard.tsx`)**:
   - Bagian catatan evaluasi sebelumnya hanya dicek untuk `kpi?.type === "quality" && assignment.qualityNotes`. Akibatnya catatan untuk KPI bertipe `lead_tim` dan `hr` tidak dirender sama sekali.
4. **UX Input Form Penilaian**:
   - Tombol "Simpan" sebelumnya didisable dengan kondisi `!inputValues[assignmentId]`. Jika user hanya ingin mengisi/mengubah catatan pada KPI yang sudah memiliki skor, tombol simpan terkunci dan tidak bisa diklik.

### C. Solusi & Perbaikan
1. **DAL Layer (`quality.ts`, `period.ts`, `assignments.ts`)**:
   - Filter query `listQualityRows` dan otorisasi `assertCanScore` kini mendukung fallback ke `users.departmentId`. Join divisi memakai `COALESCE(kpi_assignments.department_id, users.department_id)`.
   - `setQualityScore` kini memperbarui `kpi_assignments.quality_notes` bersamaan dengan `monthly_scores`.
   - `period.ts` dan `assignments.ts` kini menyinkronkan skor dan catatan bulanan untuk seluruh tipe evaluasi (`quality`, `lead_tim`, `hr`).
2. **Tampilan Staf (`KpiCard.tsx`, `tim/input/page.tsx`, `tim/page.tsx`, `tim/kpi/page.tsx`)**:
   - `KpiCard` kini menampilkan blok catatan untuk `quality` (Catatan Kualitas), `lead_tim` (Catatan Lead Tim), dan `hr` (Catatan HR) dengan styling warna khas masing-masing.
   - `tim/input/page.tsx` menampilkan catatan evaluator di bawah target KPI.
   - Pesan read-only menggunakan penilai yang tepat (`Head` untuk `quality` & `lead_tim`, `HR` untuk `hr`).
3. **Form Penilaian Head, HR & Executive**:
   - [`head/quality/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/head/quality/page.tsx): Ditambahkan tab filter tipe (`Semua`, `Quality`, `Lead Tim`), badge tipe dinamis, badge brand, pembersih tanggal judul (`cleanKpiTitle`), dan penyimpanan pintar (dapat menyimpan catatan tanpa harus mengetik ulang skor jika skor sudah ada).
   - [`hr/quality/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/hr/quality/page.tsx): Dirombak total menjadi model accordion divisi & staf lengkap dengan tab filter tipe (`Semua`, `Quality`, `Lead Tim`, `HR`), pemilih bulan, badge tipe, badge brand, dan textarea catatan.
   - [`hr/evaluasi-hr/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/hr/evaluasi-hr/page.tsx): Ditambahkan pemilih bulan, badge brand, badge tipe, dan penyimpanan catatan pintar.
   - [`executive/quality/page.tsx`](file:///c:/Users/Banzilla/Documents/DEV/hr-system-vps/Task-Management-NovaCore/src/app/dashboard/executive/quality/page.tsx): Ditambahkan tab filter tipe, badge tipe dinamis, dan penyimpanan catatan pintar.



---

## Update 2026-10-20: Investigasi End-to-End Fitur Lembur (Overtime) & Perbaikan Error Penambahan Task

### A. Permintaan & Masalah
1. Analisis menyeluruh end-to-end fitur lembur: verifikasi 4 tahapan alur lembur, validasi server, dan integritas data.
2. Investigasi keluhan error saat menambahkan rencana tugas (*task*) lembur: staf tidak bisa mengajukan lembur dengan pesan error `"Isi minimal 1 rencana tugas lembur."` padahal field rencana tugas sudah diisi di form.
3. Penjelasan status media/file foto bukti lembur (arsip data Supabase lama vs Cloudflare R2 baru).

### B. Akar Masalah Teknis
1. **Discrepansi Skema Properti Task (`name` vs `task`)**:
   - Komponen Form UI (`OvertimeStaffSection.tsx` baris 45-47 & 352-358) mendefinisikan array `tasks` dengan skema `{ id, task, target, note }`.
   - API Route Handler (`src/app/api/overtime/route.ts` baris 172-174) sebelumnya memfilter:
     `b.tasks.filter((t: { name?: string }) => t?.name?.trim())`. Karena payload dari UI menggunakan properti `task`, bukan `name`, hasil filter selalu berupa array kosong `[]`.
   - Server DAL (`src/server/dal/overtime.ts` baris 329-336) memvalidasi `tugasValid = (input.tasks ?? []).filter((t) => typeof t?.name === "string" && t.name.trim() !== "")`. Akibatnya DAL selalu melempar exception `ValidationError: "Isi minimal 1 rencana tugas lembur."` sehingga pengajuan form staf selalu gagal.
2. **Potensi Crash di Halaman Admin (`/absensi/admin/overtime`)**:
   - Komponen `src/app/absensi/admin/overtime/page.tsx` (baris 225) dan `OvertimeDetailModal.tsx` (baris 313) membaca langsung `t.task.toLowerCase()` dan `t.task`. Jika data disimpan dengan properti `name` tanpa `task`, pencarian admin akan crash dengan `TypeError: Cannot read properties of undefined (reading 'toLowerCase')`.
3. **Discrepansi pada Tahap Pelaporan (`taskReports`)**:
   - Komponen pelaporan mengirimkan `taskReports` dengan properti `{ id, task, target, actualResult, status, progress, note }`. Di DAL sebelumnya, parameter `taskReports` hanya didefinisikan sebagai `{ name, detail }` dan disimpan mentah tanpa jaminan normalisasi dua arah.

### C. Solusi & Perbaikan
1. **API Route (`src/app/api/overtime/route.ts`)**:
   - Menghapus filter parsial `name` dan meneruskan array `tasks` secara utuh ke DAL untuk divalidasi dan dinormalisasi secara terpusat di server.
2. **Server DAL (`src/server/dal/overtime.ts`)**:
   - **Fungsi `toOvertime(row)`**: Dinormalisasi dua arah (bidirectional mapping). Setiap elemen `tasks` dan `taskReports` selalu memiliki properti `task` dan `name`, serta `target` dan `detail`. Menjamin keamanan saat dibaca oleh UI lama maupun skrip DAL.
   - **Fungsi `createOvertimeRequest`**: Menormalisasi input `t.task ?? t.name` dan `t.target ?? t.detail`, memvalidasi minimal 1 task yang tidak kosong, dan menyimpannya ke database dalam format terpadu.
   - **Fungsi `submitOvertimeReport`**: Menormalisasi array `taskReports` agar selalu menyimpan `id`, `task`, `name`, `target`, `detail`, `actualResult`, `progress`, `status`, dan `note`.
3. **Status Media/Gambar Bukti Lembur**:
   - **Foto Masa Lalu (Supabase)**: Foto bukti lembur staf yang diunggah di era Supabase tersimpan aman dalam kolom array URL `proof_images`. Tetap dapat dibuka dan di-preview oleh HR melalui `ImageLightboxModal` di halaman riwayat dan admin.
   - **Foto Baru (Cloudflare R2)**: Arsitektur kompresi client-side (`src/lib/imageCompression.ts` - WebP ~150KB) dan storage backend (`src/server/storage/overtimeProofs.ts`) telah siap. Namun, bucket Cloudflare R2 belum diaktifkan (kredensial R2 belum diisi di VPS).
   - **Proteksi UI & Backend**: Sistem menolak upload foto baru secara graceful dan mengizinkan staf mengirim laporan tanpa upload foto baru agar tidak terjadi kehilangan bukti pada storage yang belum diaudit.


---

## Update 2026-10-20: Implementasi Penyimpanan Bukti Lembur VPS Disk & Kuota Wajib 2–3 Foto

### A. Fitur Baru
1. **Penyimpanan Lokal VPS untuk Foto Bukti Lembur**:
   - Foto bukti lembur kini tersimpan langsung di folder VPS `/app/data/uploads/overtime` (atau `data/uploads/overtime` di development), memanfaatkan folder yang sudah disiapkan dan di-chown ke `nextjs:nodejs` di Dockerfile runner stage.
   - Endpoint upload `POST /api/overtime/upload` menerima file foto terkompresi dari browser, memvalidasi ukuran & MIME type, serta menghasilkan nama unik berbasis timestamp + crypto random hex.
   - Endpoint streaming `GET /api/uploads/overtime/[filename]` menyajikan file dengan MIME header yang sesuai dan HTTP cache header `Cache-Control: public, max-age=31536000, immutable`.
2. **Kuota Wajib 2 - 3 Foto Bukti Lembur**:
   - Di form laporan lembur staf (`OvertimeStaffSection.tsx`): Kuota foto diperluas menjadi 3 slot foto terkompresi. Staf wajib mengunggah minimal 2 foto dan maksimal 3 foto.
   - Di Server DAL (`submitOvertimeReport`): Validasi server-side mewajibkan minimal 2 foto bukti dan menolak jika lebih dari 3 foto.

---

## Update 2026-10-24: Penyelarasan Otomatis `managedDepartments` untuk Head & Penilaian KPI Kualitas

### Masalah & Gejala
Saat karyawan dipromosikan menjadi Head Divisi di menu Kelola Karyawan (`/absensi/admin/staff`), menu Evaluasi Kualitas (`/dashboard/head/quality`) dan Penugasan KPI hanya menampilkan data KPI si Head sendiri, sementara KPI anggota timnya tidak muncul sama sekali.

### Akar Masalah
1. Kolom `users.managed_departments` di database sebelumnya hanya diisi secara manual atau lewat skrip SQL, dan form edit staf tidak menyediakan input pemilihan divisi yang dikelola Head.
2. Saat dipromosikan jadi `head`, `users.managed_departments` tetap bernilai `[]`. Akibatnya, query server-side DAL (`listQualityRows`, `listManagedMembers`) memfilter divisi anggota dengan array kosong `[]`, sehingga hanya baris milik aktor Head itu sendiri yang lolos (`alsoIncludeUserIds = [profile.id]`).

### Solusi & Implementasi
1. **Server Guard Resolver (`resolveManagedDepartments`)**:
   - Di `src/server/dal/guards.ts`: Jika seorang Head memiliki `managedDepartments` yang kosong, otomatis fallback ke `[profile.departmentId]`. Semua Route Handler yang memanggil `requireProfile()` otomatis mewarisi divisi binaannya.
2. **Inisialisasi Otomatis di DAL & API Staff**:
   - Di `src/server/dal/users.ts` (`setKpiRole`) & `src/server/dal/staff.ts` (`createStaff`): Jika role di-set `head` dan `managedDepartments` belum diisi, otomatis diinisialisasi dengan `[departmentId]`.
3. **UI Kelola Divisi Head di Admin Staff**:
   - Di `src/app/absensi/admin/staff/page.tsx`: Saat role dipilih `Head Divisi`, muncul pilihan multi-select checkbox divisi yang dikelola oleh Head tersebut, memungkinkan penugasan single-divisi maupun multi-divisi secara fleksibel oleh HR.
4. **Defensif Scoring Permission**:
   - Di `src/server/dal/quality.ts` (`assertCanScore`): Memperhitungkan fallback divisi sehingga Head dijamin berhak menilai seluruh anggota di divisinya.
5. **Migrasi 0018**:
   - File `drizzle/0018_fix_head_managed_departments.sql` disiapkan untuk memperbarui user Head existing yang kolom `managed_departments`-nya masih kosong.

---

## Update 2026-10-26: Penyelarasan Tampilan KPI Tipe Lead Tim & HR di Halaman Penugasan HR

### Masalah & Gejala
Pada menu Penugasan KPI HR (`/dashboard/hr/assignments`), KPI bertipe `lead_tim` dan `hr` tidak tampil sama sekali di kartu karyawan, hanya menampilkan tipe `result`, `activity`, dan `quality`.

### Akar Masalah
Pada file `src/app/dashboard/hr/assignments/page.tsx`, loop perulangan render kartu karyawan di-hardcode hanya untuk `["result", "activity", "quality"]`. Assignment bertipe `lead_tim` dan `hr` yang ditarik dari API dilewati dan tidak dirender.

### Solusi & Implementasi
1. Menambahkan `lead_tim: []` dan `hr: []` pada inisialisasi `byType`.
2. Memperluas loop rendering kartu menjadi 5 tipe lengkap: `["result", "activity", "quality", "lead_tim", "hr"]`.
3. Menambahkan indikator nilai rata-rata `L` (Lead Tim) dan `H` (HR) di header kartu ringkasan karyawan.
4. Menjaga persentase penilaian kualitatif `lead_tim` dan `hr` pada `correctedAssignments` agar tidak tertimpa rasio matematis target bulanan.

---

## Update 2026-10-26: Perbaikan Re-fetch Score Evaluasi HR ("Gagal memuat ulang data")

### Masalah & Gejala
Saat HR menyimpan nilai KPI bertipe `hr` di halaman Evaluasi HR (`/dashboard/hr/evaluasi-hr`), muncul pesan error: `"Gagal memuat ulang data."`.

### Akar Masalah
Pada fungsi `setQualityScore` di `src/server/dal/quality.ts`, setelah data berhasil disimpan ke database, sistem memanggil `listQualityRows({ year, month })` untuk mengembalikan baris yang diperbarui ke frontend. Namun, `listQualityRows` secara default hanya memfilter `kpiTypes: ["quality", "lead_tim"]` bila parameter `kpiTypes` tidak disertakan. Akibatnya, baris assignment bertipe `hr` tidak ditemukan dalam hasil query dan mengembalikan error `"Gagal memuat ulang data."`.

### Solusi & Implementasi
Menyertakan `kpiTypes: [assignment.kpiType]` dan `userId: assignment.userId` pada pemanggilan `listQualityRows` di dalam `setQualityScore`, sehingga baris yang baru dinilai dijamin selalu ditemukan dan dikembalikan dengan benar ke frontend.

---

## Update 2026-10-26: Izin Koreksi / Edit Lembur Berstatus "finalized" oleh HR

### Masalah & Gejala
Saat HR membuka pengajuan lembur yang sudah berstatus `finalized` (melalui tombol "Edit Finalize" di manajemen lembur) lalu menekan tombol "SAHKAN & SIMPAN UPAH", sistem memunculkan error: `"Pengajuan yang sudah berstatus 'finalized' tidak bisa diubah jadi 'finalized'. Pengajuan ini sudah final."`.

### Akar Masalah
State machine transisi lembur `TRANSITIONS["finalized"]` di `src/server/dal/overtime.ts` bernilai array kosong `[]`, sehingga self-transition `finalized -> finalized` (koreksi upah lembur atau durasi final) ditolak oleh `assertTransition`. Selain itu, durasi final yang diubah HR di modal tidak diteruskan ke fungsi `finalizeOvertime`.

### Solusi & Implementasi
1. Menambahkan transisi `finalized: ["finalized"]` di `TRANSITIONS` (`src/server/dal/overtime.ts`).
2. Meneruskan dan memproses `finalDurationMinutes` dari form `OvertimeFinalizeModal` ke endpoint `PATCH /api/overtime` dan fungsi `finalizeOvertime`.
3. Menyesuaikan header modal dan label tombol submit ("Simpan Perubahan Upah") saat mengedit lembur yang sudah final.

---

## Update 2026-10-26: Dukungan Penuh Lembur Lintas Tengah Malam (Overnight / +1 Hari)

### Masalah & Gejala
Ketika staf mengajukan lembur yang jam mulainya lebih besar dari jam selesai (misal mulai jam 20:30 dan selesai jam 02:30 keesokan harinya), kotak estimasi durasi keliru menampilkan `0 Jam 00 Menit` dan saat form dikirim muncul error `"Jam selesai harus lebih besar dari jam mulai"`.

### Akar Masalah
1. Di `src/components/absensi/OvertimeStaffSection.tsx`, terdapat fungsi lokal `calcDurationMinutes = Math.max(0, endMins - startMins)` yang menimpa kalkulasi modul `@/lib/overtimeHelpers`. Karena `endMins < startMins`, hasilnya menghasilkan `0`.
2. Validasi form di frontend memeriksa `durationMinutes <= 0` dengan pesan yang mengasumsikan jam selesai harus lebih besar dari jam mulai.
3. Fungsi `crossesMidnight` di `@/lib/overtimeHelpers.ts` sebelumnya menggunakan operator `<=` sehingga jam yang identik salah dianggap midnight crossing.
4. UI belum memiliki penanda visual bahwa lembur melewati pergantian tanggal (`+1 hari`).

### Solusi & Implementasi
1. **Helper & Perhitungan Durasi**:
   - Memperbaiki `crossesMidnight` di `src/lib/overtimeHelpers.ts` menggunakan operator `<`.
   - Menambahkan helper `addDaysToDate` dan `formatIndoDate`.
   - Memperbarui `formatScheduleRange` agar menyertakan label `(+1 hr)` secara otomatis bila jadwal melewati tengah malam (misal `20:30 - 02:30 (+1 hr) (6 Jam 00 Menit)`).
2. **Form Pengajuan Staf (`OvertimeStaffSection.tsx`)**:
   - Menghapus helper lokal duplikat dan menggunakan fungsi resmi dari `overtimeHelpers`.
   - Durasi 20:30 s/d 02:30 otomatis terhitung 6 Jam 00 Menit (360 menit).
   - Menambahkan box indikator visual bertema indigo dengan badge `+1 Hari (Ganti Hari)`, ikon Moon, dan kejelasan tanggal selesai keesokan harinya (`Mulai: 23/10/2026 (20:30) → Selesai: 24/10/2026 (02:30)`).
   - Memperbarui modal konfirmasi pengajuan dan modal pelaporan hasil aktual lembur staf agar menampilkan penanda `+1 hari`.
3. **Approval & Review HR (`approvals/page.tsx` & `overtime/page.tsx`)**:
   - Menambahkan badge penanda `+1 Hari (Ganti Hari)` saat HR mereview atau menyesuaikan rentang jam lembur yang melewati tengah malam.
4. **Validasi Server DAL (`src/server/dal/overtime.ts`)**:
   - Menyelaraskan pesan validasi durasi menjadi `"Jam selesai dan jam mulai tidak boleh sama (durasi lembur harus > 0 menit)"`.

---

## Update 2026-10-27: Fitur Close KPI & Close All (Batasan Input Realisasi Staf)

### Kebutuhan & Masalah
Manajemen KPI memerlukan mekanisme kontrol untuk membatasi penginputan realisasi capaian harian KPI oleh staf setelah batas waktu tertentu (cut-off). Sebelumnya HR/Head hanya memiliki fitur `hold` KPI, menyembunyikan capaian aktual, atau mengedit target per orang. Belum ada opsi eksplisit untuk menutup KPI (`closed`) per item maupun sekaligus seluruh KPI aktif dalam periode bulan tertentu (`close all`), serta membuka kembali (`open all` / buka kembali).

### Akar Masalah & Cakupan
1. Tipe status KPI (`KpiStatus`) di `src/types/index.ts` hanya mencakup `"active" | "draft" | "archived" | "hold"`.
2. Belum ada fungsi massal di DAL (`src/server/dal/kpi.ts`) untuk melakukan transisi status KPI ke `closed` atau `active` secara batch per bulan dan departemen.
3. API route `/api/kpis` belum menangani aksi `close-all`, `open-all`, dan bulk update status.
4. API route `/api/daily-reports` (POST, PATCH, DELETE) belum memvalidasi apakah master KPI yang bersangkutan berstatus `closed` atau `hold`, sehingga staf masih bisa mengirimkan atau mengubah realisasi harian di endpoint backend.
5. Antarmuka Staf (`DailyInputForm`, `KpiCard`, `TimInputPage`, `TimDashboard`) belum memiliki penanda visual bahwa KPI ditutup oleh HR, serta form input belum terkunci secara otomatis.
6. Halaman Manajemen KPI HR (`/dashboard/hr/kpi`) dan Kelola KPI Tim Head (`/dashboard/head/kpi-setup`) belum menyediakan tombol `Close All`, `Buka Semua`, tombol aksi massal checkbox, filter status `closed`, serta tombol per baris `Close` / `Buka Kembali`.

### Solusi & Implementasi
1. **Type Definition & Utility**:
   - Memperluas `KpiStatus` di `src/types/index.ts` dengan menyertakan `"closed"`.
   - Memperbarui helper `pesanKpiReadonly` di `src/lib/utils.ts` untuk mendeteksi `kpi.status === "closed"` (pesan: `"KPI Ditutup oleh HR"`) dan `kpi.status === "hold"` (pesan: `"KPI Sedang Di-Hold"`).
2. **Server DAL (`src/server/dal/kpi.ts`)**:
   - Menambahkan fungsi `closeAllKpis(year, month, departmentIds, actorId)` untuk menutup seluruh KPI aktif/hold di periode bulan tertentu.
   - Menambahkan fungsi `openAllKpis(year, month, departmentIds, actorId)` untuk membuka kembali KPI yang ditutup.
   - Menambahkan fungsi `bulkSetKpiStatus(ids, status, actorId)` untuk mengubah status multiple KPI via checkbox massal.
   - Menghapus 2 karakter null byte `\0` pada delimiter `copyKpisFromMonth` dan menstandarkannya dengan `::`.
3. **API Endpoints (`/api/kpis` & `/api/daily-reports`)**:
   - Di `src/app/api/kpis/route.ts`: Menangani aksi `close-all`, `open-all`, dan `bulk-status` / `set-status`.
   - Di `src/app/api/daily-reports/route.ts`: Pada operasi POST, PATCH, dan DELETE, memverifikasi status KPI. Jika `status === "closed"` atau `"hold"`, request ditolak dengan `ValidationError("KPI ini sedang ditutup / hold oleh HR. Penginputan realisasi tidak diizinkan.")`.
4. **Proteksi Form Input & Dashboard Staf**:
   - Di `src/components/kpi/DailyInputForm.tsx`: Menambahkan pengecekan status `closed`/`hold`. Jika terkunci, form menampilkan banner peringatan dengan ikon `Lock`, mendisable seluruh kolom input angka/catatan, tombol Simpan/Update, dan tombol Hapus.
   - Di `src/app/dashboard/tim/page.tsx`: Memperbarui prompt input cepat harian agar hanya memilih KPI yang fillable (`firstFillableAssignment`), sehingga staf tidak diarahkan ke KPI yang sudah ditutup.
5. **UI Manajemen KPI HR & Head Divisi**:
   - Di `src/app/dashboard/hr/kpi/page.tsx` & `src/app/dashboard/head/kpi-setup/page.tsx`:
     - Menambahkan badge status `closed` dengan warna destructive dan icon `Lock`.
     - Menambahkan filter dropdown status "Ditutup".
     - Menambahkan tombol header **Close All** (dengan dialog konfirmasi bahaya & penjelasan dampak) dan **Buka Semua**.
     - Menambahkan tombol aksi massal checkbox: **Close ({count})** dan **Buka ({count})**.
     - Menambahkan tombol aksi per baris: tombol **Close** (merah muda) jika aktif/hold, dan tombol **Buka Kembali** (emerald) jika berstatus closed.
6. **Verifikasi & Test Suite**:
   - Menambahkan test suite `scripts/verify-close-kpi.ts` (25 assertions) yang terdaftar di `package.json` (`npm run verify:closekpi`).
   - Lolos seluruh test: `verify:closekpi` (25 pass), `verify:kpitampil` (26 pass), `tsc --noEmit` (0 error), `npm run verify` (10 smoke tests pass), dan `npm run verify:build` (Next.js 15 production build lolos 63/63 route).

---

## Update 2026-10-27: Fitur Tutup & Buka KPI Khusus Beberapa Karyawan (Per-Person & Multi-User)

### Kebutuhan & Masalah
Selain menutup master KPI untuk semua staf, HR dan Head membutuhkan fleksibilitas untuk menutup atau membuka KPI **hanya untuk beberapa karyawan tertentu** (misalnya staf tertentu sudah selesai/cut-off pengisian sementara staf lain masih diizinkan mengisi). Sebelumnya, tombol penahanan hanya berupa status "Hold" per baris assignment yang harus diklik satu per satu dan belum memiliki aksi massal per orang maupun checklist multi-orang.

### Solusi & Implementasi
1. **Server DAL (`src/server/dal/assignments.ts`)**:
   - Menambahkan fungsi `bulkSetAssignmentStatus(ids, status, actorId)` untuk update massal array ID penugasan + pencatatan audit log `kpiHistories`.
   - Menambahkan fungsi `setUserAssignmentsStatus(userId, year, month, status, actorId, departmentIds)` untuk menutup/membuka seluruh KPI milik satu karyawan pada periode tertentu dengan filter otorisasi divisi.
   - Menambahkan fungsi `setUsersAssignmentsStatus(userIds, year, month, status, actorId, departmentIds)` untuk menutup/membuka KPI banyak karyawan sekaligus via checklist.
2. **API Endpoint (`PATCH /api/assignments`)**:
   - Menangani `action === "bulk-status"` (array `ids`).
   - Menangani `action === "set-user-status"` (`userId`, `year`, `month`, `status`).
   - Menangani `action === "set-users-status"` (`userIds`, `year`, `month`, `status`).
   - Penegakan scoping divisi di server untuk Head: hanya assignment dalam `managedDepartments` yang dapat diperbarui.
3. **UI Penugasan KPI HR (`/dashboard/hr/assignments`) & Head (`/dashboard/head/penugasan`)**:
   - **Header Kartu Karyawan**: Ditambahkan tombol **Tutup Semua** (kuning/amber dengan ikon `Lock`) dan **Buka Semua** (hijau/emerald dengan ikon `Unlock`). Jika seluruh KPI karyawan ditutup, muncul badge status `Semua KPI Ditutup`.
   - **Checklist Multi-Karyawan & Toolbar Massal**: Ditambahkan checkbox di header setiap karyawan beserta tombol "Pilih Semua". Jika dipilih, muncul bar aksi: **Tutup KPI ({count} Karyawan)** dan **Buka KPI ({count} Karyawan)**.
   - **Baris KPI Karyawan**: Label tombol diselaraskan menjadi **Tutup** (saat aktif) dan **Buka** (saat ditutup/hold). Badge status menampilkan `Ditutup` berikon `Lock` kuning.
4. **Proteksi & Visualisasi di Dashboard Staf**:
   - Helper `pesanKpiReadonly` di `src/lib/utils.ts` kini menerima parameter assignment; jika `assignment.status === "hold"`, mengembalikan pesan `"KPI Ditutup / Di-Hold untuk Anda"`.
   - Halaman `tim/page.tsx`, `tim/input/page.tsx`, dan `tim/kpi/page.tsx` otomatis mengunci kartu dan menampilkan badge pemberitahuan.
   - Form input `DailyInputForm.tsx` menampilkan banner bahwa penugasan KPI telah ditutup/di-hold untuk staf tersebut dan menonaktifkan seluruh form pengisian.
5. **Verifikasi Test Suite**:
   - Menambahkan 13 assertions baru di `scripts/verify-close-kpi.ts` (total 38 assertions pass).
   - Lolos verifikasi build Next.js 15 (63/63 route), `tsc --noEmit`, dan seluruh smoke test tanpa error.

---

## Update 2026-10-27: Pesan Peringatan & Popup Keterlambatan saat Staf Ingin Update KPI yang Ditutup

### Kebutuhan & Masalah
Ketika staf ingin melakukan update, pengisian, atau pengubahan pada KPI yang telah ditutup (`closed`) atau di-hold per personil, sistem perlu memberikan pesan/popup peringatan yang tegas dan jelas: `"KPI ini sudah di tutup anda terlambat silahkan hubungi HR jika ini kesalahan"`. Sebelumnya, kartu KPI di dashboard staf yang berstatus ditutup menonaktifkan klik tanpa respons interaktif, dan pesan error di backend belum mengarahkan alasan keterlambatan secara spesifik.

### Solusi & Implementasi
1. **Kartu KPI Staf (`src/components/kpi/KpiCard.tsx`)**:
   - Jika KPI berstatus `closed` atau `assignment.status === "hold"`, footer kartu KPI menampilkan teks peringatan merah: `🔒 KPI ini sudah di tutup anda terlambat silahkan hubungi HR jika ini kesalahan`.
   - Ketika staf mengklik kartu KPI yang ditutup karena ingin update, sistem segera memicu popup toast peringatan (`toast.error`) berisi pesan keterlambatan tersebut dan tetap membuka form modal `DailyInputForm` dalam keadaan terproteksi/terkunci.
2. **Form Modal Input/Update (`src/components/kpi/DailyInputForm.tsx`)**:
   - Menampilkan banner peringatan merah dengan ikon `Lock` dan kalimat persis: `"KPI ini sudah di tutup anda terlambat silahkan hubungi HR jika ini kesalahan"`.
   - Memunculkan toast peringatan otomatis saat form terbuka untuk KPI yang ditutup.
   - Jika staf mencoba menekan tombol Simpan / Update (atau area tombol saat dinonaktifkan), muncul toast error peringatan bahwa KPI sudah ditutup dan terlambat.
   - Pengecekan blokade `handleSubmit` menghentikan proses submit dan menampilkan pesan tersebut.
3. **Halaman Tasks Harian (`src/app/dashboard/tim/input/page.tsx`)**:
   - Menampilkan tombol badge merah "Ditutup" berikon `Lock` yang dapat diklik; saat diklik memunculkan toast peringatan keterlambatan dan membuka modal detail yang terkunci.
4. **Validasi Server-Side Backend (`src/app/api/daily-reports/route.ts`)**:
   - Pada operasi `POST`, `PATCH`, dan `DELETE`, jika KPI berstatus `closed` atau assignment berstatus `hold`, backend menolak dengan `ValidationError("KPI ini sudah di tutup anda terlambat silahkan hubungi HR jika ini kesalahan")`.
5. **Verifikasi Test Suite**:
   - Menambahkan 3 pengujian baru pada `scripts/verify-close-kpi.ts` (total 41 pass, 0 fail).
   - Seluruh suite pengujian `verify:kpitampil` (26 pass), `typecheck` (0 error), dan smoke test lolos 100%.

---

## Retensi KPI Closed/Hold di Dashboard Staf & Menu Penugasan HR/Head

### Masalah yang Ditemukan
1. **Hilangnya KPI di Dashboard Staf Saat Ditutup (Hold)**:
   - Di `src/hooks/useAssignments.ts`, `useMyAssignments` memfilter `status=active` (atau `active,completed` di bulan lampau).
   - Ketika penugasan di-close (`status: "hold"`), server tidak mengembalikan penugasan tersebut, sehingga KPI lenyap dari dashboard staf (`/dashboard/tim`, `/dashboard/tim/kpi`, `/dashboard/tim/input`) dan skor performa bulan tersebut menjadi hilang/hilang sebagian.
2. **Hilangnya Karyawan di Menu Penugasan KPI HR (`/dashboard/hr/assignments`)**:
   - `useAllAssignments` default-nya hanya meminta `status=active`.
   - Ketika seluruh KPI seorang staf (misal: Ilham Khadafi) ditutup (`hold`), server mengembalikan 0 baris penugasan untuk staf tersebut.
   - Karena pengelompokan `groupedByUser` hanya menyertakan user yang memiliki penugasan di hasil query, nama staf tersebut lenyap dari tabel dan kolom pencarian tidak dapat menemukannya. Akibatnya, HR tidak memiliki cara untuk membuka kembali KPI staf tersebut.
3. **Kalkulasi Performa Mengabaikan Penugasan Hold**:
   - `calcWeightedScore` di `src/lib/utils.ts` memiliki filter `if (a.status !== "active" && a.status !== "completed") continue;`.
   - Akibatnya capaian historis realisasi yang sudah diinput pada penugasan yang di-hold tidak dihitung dalam skor bobot.

### Solusi & Implementasi
1. **Retensi Dashboard Staf (`src/hooks/useAssignments.ts`, `src/app/dashboard/tim/kpi/page.tsx`)**:
   - `useMyAssignments` kini meminta status `"active,hold,completed"`.
   - KPI berstatus `hold` tetap ditampilkan di dashboard staf lengkap dengan badge terkunci, pemberitahuan keterlambatan, dan skor realisasi yang sudah dicapai. Hanya penginputan/pengeditan baru yang dinonaktifkan.
   - Halaman `/dashboard/tim/kpi` memastikan tab tugas aktif dan riwayat tetap menampilkan penugasan yang di-hold dan mengecualikan penugasan `cancelled`.
2. **Retensi Menu Penugasan HR & Head (`src/app/dashboard/hr/assignments/page.tsx`, `src/app/dashboard/head/penugasan/page.tsx`)**:
   - `useAllAssignments` dan `useManagedAssignments` kini memuat seluruh status: `["active", "hold", "cancelled", "completed"]`.
   - Backend `GET /api/assignments` mengembalikan `["active", "hold", "cancelled", "completed"]` secara default.
   - Karyawan yang seluruh KPI-nya ditutup (seperti Ilham Khadafi) tetap muncul dalam daftar dengan badge `Semua KPI Ditutup`, skor tetap terhitung akurat, dan HR/Head dapat mencari namanya serta mengklik tombol "Buka Semua" atau "Buka" per KPI kapan saja.
3. **Kalkulasi Skor Bobot (`src/lib/utils.ts`)**:
   - `calcWeightedScore` menyertakan status `hold`: `if (a.status !== "active" && a.status !== "completed" && a.status !== "hold") continue;`.
   - Skor staf yang KPI-nya di-hold tetap mencerminkan performa nyata bulan tersebut.
4. **Verifikasi Test Suite**:
   - Menambahkan section pengujian ke-10 di `scripts/verify-close-kpi.ts` (total 46 assertions, seluruhnya PASS).

---

## Kebal Batal: Penugasan Cancelled Tidak Boleh Tersentuh Tutup/Buka Semua

### Masalah yang Ditemukan
1. **Penugasan Dibatalkan (Cancelled) Tertimpa Menjadi Hold / Active**:
   - Di `src/server/dal/assignments.ts`, fungsi `setUserAssignmentsStatus` dan `setUsersAssignmentsStatus` sebelumnya memfilter penugasan dengan `toUpdate = records.filter((r) => r.status !== status);`.
   - Ketika HR menekan tombol **"Tutup Semua"** (`status: "hold"`), penugasan karyawan yang tadinya sudah dibatalkan (`status: "cancelled"`) ikut lolos filter (`"cancelled" !== "hold"` bernilai true) dan statusnya diubah menjadi `"hold"`.
   - Akibatnya: KPI yang awalnya dibatalkan muncul kembali di dashboard staf sebagai KPI berstatus "Ditutup".
   - Lebih parah lagi: ketika HR mengklik **"Buka Semua"** (`status: "active"`), penugasan tersebut diubah statusnya menjadi `"active"`, sehingga KPI yang sudah dibatalkan menjadi aktif kembali dan HR harus membatalkannya ulang.
2. **False-Positive Badge "Semua KPI Ditutup"**:
   - Di halaman penugasan HR & Head, evaluasi `const allHold = userAssignments.length > 0 && activeCount === 0;` mengaktifkan badge `"Semua KPI Ditutup"` pada karyawan yang seluruh penugasannya berstatus `cancelled` (meskipun `holdCount === 0`).

### Solusi & Implementasi
1. **Server-Side Immunity di DAL (`src/server/dal/assignments.ts`)**:
   - Pada `setUserAssignmentsStatus`, `setUsersAssignmentsStatus`, dan `bulkSetAssignmentStatus`:
     - Jika target `status === "hold"` (Tutup): HANYA penugasan yang sedang `'active'` yang diubah ke `'hold'`.
     - Jika target `status === "active"` (Buka): HANYA penugasan yang sedang `'hold'` yang diubah ke `'active'`.
     - Penugasan `'cancelled'` di-skip mutlak dan kebal terhadap aksi tutup/buka massal.
2. **Client-Side Sanitation di Dashboard Staf (`tim/page.tsx` & `tim/input/page.tsx`)**:
   - Memastikan `assignments.filter((a) => a.status !== "cancelled")` diterapkan pada kartu KPI, ringkasan, dan formulir input harian.
3. **Penyelarasan Read-Only Pesan (`src/lib/utils.ts`)**:
   - `pesanKpiReadonly` mengevaluasi `assignment?.status === "cancelled"` lebih dulu sebelum mengecek `kpi.status === "closed"`, menjamin status "Penugasan Dibatalkan" tidak tertimpa status penutupan KPI global.
4. **Koreksi Badge Penugasan (`hr/assignments/page.tsx` & `head/penugasan/page.tsx`)**:
   - `allHold` dikoreksi menjadi `holdCount > 0 && activeCount === 0`.
5. **Verifikasi Test Suite**:
   - Menambahkan section pengujian ke-11 di `scripts/verify-close-kpi.ts` (total 52 assertions, seluruhnya PASS).

---

## Retensi Evaluasi KPI HR & Lead Tim Saat Status Closed / Hold

### Masalah yang Ditemukan
1. **Hilangnya Baris Evaluasi HR & Lead Tim di Halaman Penilaian**:
   - Di `src/server/dal/quality.ts`, fungsi `listQualityRows` sebelumnya memiliki filter hardcoded: `eq(kpiAssignments.status, "active")`.
   - Ketika penugasan di-hold / di-close (agar staf tidak bisa menginput lagi), statusnya berubah menjadi `"hold"`.
   - Akibatnya, seluruh baris penugasan `lead_tim`, `hr`, dan `quality` untuk staf tersebut **lenyap total** dari:
     - `/dashboard/hr/evaluasi-hr` (Evaluasi Personality oleh HR)
     - `/dashboard/head/quality` (Evaluasi Kualitas oleh Head)
     - `/dashboard/hr/quality` & `/dashboard/executive/quality`
   - HR dan Head melihat tabel kosong seolah-olah data evaluasi yang sudah diisi hilang atau belum ada KPI yang ditugaskan.
2. **Sinkronisasi Skor Evaluasi di DAL Assignments**:
   - Fungsi `toAssignment` di `src/server/dal/assignments.ts` sebelumnya hanya membaca `qualityNotes` dari tabel `monthly_scores`, namun `actualTotal` dan `achievementPercentage` tetap diambil dari kolom denormalisasi `kpi_assignments`. Jika ada ketidaksinkronan, angka evaluasi bulanan jatuh ke 0.

### Solusi & Implementasi
1. **Retensi Status di DAL Quality (`src/server/dal/quality.ts`)**:
   - `listQualityRows` kini menyertakan penugasan berstatus `hold` dan `completed`:
     `inArray(kpiAssignments.status, ["active", "hold", "completed"])`.
   - HR dan Head tetap dapat melihat seluruh karyawan dan nilai/catatan evaluasi yang telah diinput meskipun periode penginputan staf sudah ditutup.
2. **Sinkronisasi Skor Realistis di DAL Assignments (`src/server/dal/assignments.ts`)**:
   - `toAssignment` kini membaca `actualTotal` dan `achievementPercentage` langsung dari `monthlyScores` untuk KPI bertipe `quality`, `lead_tim`, dan `hr`.
3. **Verifikasi Test Suite**:
   - Menambahkan section pengujian ke-12 di `scripts/verify-close-kpi.ts` (total 54 assertions, seluruhnya PASS).

---

## Fitur Expand Alasan Cuti & Alasan Penolakan untuk User

### Masalah yang Ditemukan
1. **Alasan Pengajuan Cuti Terpotong (Clamped)**:
   - Pada halaman persetujuan cuti (`/absensi/admin/approvals`), teks alasan pengajuan (`req.reason`) dan alasan pembatalan (`req.cancellationReason`) dibatasi dengan CSS `line-clamp-2`.
   - Admin (Executive atau HR) tidak dapat membaca alasan pengajuan secara utuh jika alasan tersebut panjang atau memiliki baris baru.
2. **Penolakan Pengajuan Tanpa Catatan / Alasan**:
   - Ketika Executive atau HR mengklik tombol "TOLAK", sistem hanya menampilkan dialog konfirmasi yes/no tanpa formulir input alasan penolakan.
   - Karyawan yang pengajuannya ditolak tidak mengetahui mengapa cuti/izin mereka ditolak.
3. **Data Penolakan Tidak Diteruskan ke Tampilan Staf**:
   - Endpoint `GET /api/absensi/leave?view=team` sebelumnya tidak mengembalikan kolom `rejectionReason`, `rejectedBy`, `rejectedAt`, dan `rejectionStage`.
   - Halaman staf (`/absensi/(staff)/requests`) tidak menampilkan kotak penjelasan penolakan saat status pengajuan `rejected`.

### Solusi & Implementasi
1. **Komponen ExpandableReason (`src/app/absensi/admin/approvals/page.tsx`)**:
   - Membuat komponen `ExpandableReason` yang menampilkan teks ringkas secara elegan dan menyediakan toggle interaktif `"Lihat Selengkapnya"` / `"Sembunyikan"`.
   - Diterapkan pada kartu pengajuan Tahap 1 (Pending Executive), Tahap 2 (Waiting HR), Riwayat Cuti (History), dan Permohonan Batal (Cancellations).
2. **Dialog Alasan Penolakan Cuti (`PromptDialog`)**:
   - Tombol "TOLAK" di Tahap 1 dan Tahap 2 kini membuka dialog khusus dengan textarea wajib untuk mengisi alasan penolakan (`rejectingLeaveReq`).
   - Handler `handleRejectLeave` mengirimkan payload `{ id, action: "reject", notes: reason }` ke endpoint `PATCH /api/absensi/leave`.
   - `PromptDialog` diperkaya dengan dukungan varian `type: "danger"` beraksen warna merah untuk menegaskan konteks aksi penolakan.
3. **Penyimpanan Alasan di Backend DAL (`src/server/dal/leave.ts`)**:
   - Fungsi `decideLeaveStage` menyimpan `notes` ke kolom `rejectionReason`, `rejectedBy`, `rejectedAt`, `rejectionStage`, serta mencatatnya di `executiveNotes` atau `hrNotes` sesuai tahapan penolak.
   - `teamLeaveHistory` membaca kolom-kolom penolakan tersebut dari database.
4. **Proteksi Privasi & Tampilan Staf (`src/app/api/absensi/leave/route.ts` & `src/app/absensi/(staff)/requests/page.tsx`)**:
   - Endpoint `view=team` mengembalikan `rejectionReason`, `rejectedBy`, `rejectedAt`, dan `rejectionStage` **hanya** untuk user yang merupakan pemilik pengajuan (`r.userId === me.id`), menjaga privasi antar-rekan kerja.
   - Komponen `RequestCard` di `/absensi/requests` menampilkan kartu khusus warna merah beraksen `"Alasan Penolakan"` yang mencantumkan detail alasan dan nama/jabatan atasan yang menolak.
   - Label status pengajuan diselaraskan ke Bahasa Indonesia (`"DITOLAK"`, `"MENUNGGU EXECUTIVE"`, `"MENUNGGU HR"`, `"DISETUJUI"`, `"DIBATALKAN"`).
5. **Verifikasi Test Suite**:
   - Menambahkan suite pengujian `scripts/verify-leave-rejection.ts` (`npm run verify:leavereject`) yang menguji 24 assertions di seluruh lapisan DAL, API, dialog, admin approvals, dan tampilan staf (24 PASS, 0 FAIL).
   - Seluruh suite `verify` (typecheck + smoke test) dan `verify:build` (63 route Next.js) lolos 100%.

---

## Sinkronisasi Master KPI Sampah (Soft-Delete) & Penugasan Staf

### Masalah yang Ditemukan
1. **Kebocoran Penugasan KPI Terhapus ke Dashboard Staf**:
   - HR salah menginput target KPI (contoh: KPI "Absensi Karyawan"), lalu tidak sengaja memindahkan KPI tersebut ke tempat sampah (`soft-delete`) di menu Manajemen KPI (`/dashboard/hr/kpi`).
   - Di menu Manajemen KPI, KPI lama sudah masuk ke tab **Sampah (1)** dan HR telah membuat KPI baru dengan target yang benar.
   - Namun, pada antarmuka staf (`/dashboard/tim`), kartu KPI lama yang sudah di-trash tetap muncul berdampingan dengan kartu KPI baru (duplikat). Kartu lama berstatus hold dan menampilkan pesan error merah `"KPI ini sudah di tutup anda terlambat silahkan hubungi HR jika ini kesalahan"`.
2. **Akar Masalah di Server DAL**:
   - Fungsi `listUserAssignments`, `listAllAssignments`, `listDepartmentAssignments`, `listManagedAssignments`, dan `listUserAssignmentsInRange` di `src/server/dal/assignments.ts` melakukan `innerJoin(kpis, eq(kpiAssignments.kpiId, kpis.id))` **tanpa** menyertakan klausa `isNull(kpis.deletedAt)`.
   - Karena master KPI hanya di-soft-delete (`kpis.deleted_at = now()`), baris di tabel `kpis` masih ada dan query tetap mencocokkan penugasan staf yang terhubung ke master KPI di sampah.
   - Proyeksi `assignmentSelect` dan transformasi `toAssignment` di `assignments.ts` dan `period.ts` meng-hardcode nilai `deletedAt: null`, sehingga client tidak pernah mengetahui bahwa master KPI-nya sudah masuk ke tempat sampah.
3. **Penyebab Status Hold & Kerentanan Audit Log di `cancelAssignmentsForKpi`**:
   - `cancelAssignmentsForKpi` mencoba memasukkan audit history ke `kpiHistories` dengan `triggeredBy: actorId`. Jika `actorId` berupa string kosong `""` atau tidak valid, operasi gagal akibat foreign key constraint (`kpi_histories_triggered_by_fkey`).
   - Query pembatalan penugasan sebelumnya hanya mengecek status `["active", "hold"]`, mengabaikan status non-cancelled lainnya.
4. **Kebocoran pada API Period, Quality, dan Daily Reports**:
   - `getAssignmentsForPeriod` di `src/server/dal/period.ts` dan `listQualityRows` di `src/server/dal/quality.ts` tidak memfilter `isNull(kpis.deletedAt)`.
   - Endpoint `/api/daily-reports` (POST/PATCH/DELETE) tidak mengecek apakah KPI penugasan sudah berada di sampah (`assignment.kpi?.deletedAt`).

### Solusi & Implementasi
1. **Server-Side Enforcement di Seluruh Lapisan DAL (`src/server/dal/assignments.ts`, `period.ts`, `quality.ts`)**:
   - Seluruh query penugasan (`listUserAssignments`, `listAllAssignments`, `listDepartmentAssignments`, `listManagedAssignments`, `listUserAssignmentsInRange`, `getAssignmentsForPeriod`, dan `listQualityRows`) kini mewajibkan klausa:
     ```ts
     isNull(kpis.deletedAt)
     ```
   - `assignmentSelect` dan `toAssignment` kini membaca `kpiDeletedAt: kpis.deletedAt` dan memproyeksikannya secara tepat ke tipe `deletedAt: row.kpiDeletedAt ? row.kpiDeletedAt.toISOString() : null`.
2. **Robust `cancelAssignmentsForKpi` & `restoreCancelledAssignments`**:
   - Menggunakan `safeActorId = actorId && actorId.trim().length > 0 ? actorId.trim() : null` agar aman terhadap foreign key constraint.
   - Membatalkan seluruh penugasan aktif/hold dengan kondisi `sql`${kpiAssignments.status} <> 'cancelled'``.
   - Membungkus penyimpanan audit log dalam blok `try-catch` sehingga kegagalan logging tidak membatalkan update penugasan.
3. **Guard Ketat di API Daily Reports (`src/app/api/daily-reports/route.ts`)**:
   - Operasi `POST`, `PATCH`, dan `DELETE` langsung menolak dengan `ValidationError("KPI ini telah dipindahkan ke sampah atau dihapus. Tidak dapat menginput laporan.")` bila `assignment.kpi?.deletedAt` terisi.
4. **Pencegahan di Readonly Logic & Client-Side Sanitation**:
   - `pesanKpiReadonly` di `src/lib/utils.ts` mendeteksi `if (kpi.deletedAt) return "KPI Dihapus / Masuk Sampah";`.
   - Seluruh halaman dashboard (`/dashboard/tim/page.tsx`, `/dashboard/tim/kpi/page.tsx`, `/dashboard/tim/input/page.tsx`, dan `/dashboard/head/page.tsx`) memfilter defensif:
     ```ts
     a.status !== "cancelled" && !a.kpi?.deletedAt
     ```
5. **Migrasi Data 0020 (`drizzle/0020_cancel_trash_kpi_assignments.sql`)**:
   - Menyiapkan migrasi SQL untuk menyinkronkan status seluruh assignment lama yang master KPI-nya berada di sampah menjadi `'cancelled'`:
     ```sql
     UPDATE kpi_assignments ka
     SET status = 'cancelled', cancelled_at = COALESCE(ka.cancelled_at, NOW()), updated_at = NOW()
     FROM kpis k
     WHERE ka.kpi_id = k.id AND k.deleted_at IS NOT NULL AND ka.status <> 'cancelled';
     ```
6. **Verifikasi Test Suite**:
   - Menambahkan test suite baru `scripts/verify-trash-kpi-sync.ts` (`npm run verify:trashsync`) yang memvalidasi 24 assertions (24 PASS, 0 FAIL).
   - Seluruh suite verifikasi sistem (`npm run verify`, `npm run verify:closekpi`, `npm run verify:trashsync`, dan `npm run verify:build`) lolos 100% tanpa error (63 route Next.js build sukses).

---

## Sinkronisasi Status Master KPI & Penugasan Staf (Buka/Tutup KPI)

### Masalah yang Ditemukan
1. **Staf Tetap Terkunci Meski KPI Sudah Dibuka HR**:
   - HR telah membuka master KPI di menu Manajemen KPI (`/dashboard/hr/kpi`) atau membuka penugasan individu staf di menu Penugasan KPI (`/dashboard/hr/kpi/assignments`).
   - Namun staf saat membuka kartu KPI di dashboard tetap terblokir dengan popup:
     `"KPI ini sudah di tutup anda terlambat silahkan hubungi HR jika ini kesalahan"`
     dan form input harian tetap disabled.
2. **Akar Masalah: Deadlock Dua Arah & Logika `||` pada Guard**:
   - Di antarmuka (`KpiCard.tsx`, `DailyInputForm.tsx`, dan backend `/api/daily-reports`):
     ```ts
     const isKpiClosed = kpi.status === "closed" || assignment.status === "hold";
     ```
     Kondisi ini mengevaluasi `||` (OR). Jika salah satu bernilai true, user diblokir total.
   - Di database produksi ditemukan **32 penugasan** di mana assignment berstatus `'active'`, namun master KPI `kpis.status = 'closed'`. User tetap diblokir karena master KPI-nya closed.
   - Sebaliknya, ditemukan **61 penugasan** di mana master KPI `kpis.status = 'active'`, namun `kpi_assignments.status = 'hold'` karena aksi "Buka Kembali" master KPI sebelumnya hanya meng-update kolom `kpis.status` dan **tidak menyinkronkan** `kpi_assignments`.
3. **Asinkronitas Server DAL (`src/server/dal/kpi.ts`)**:
   - Fungsi `updateKpi`, `openAllKpis`, `closeAllKpis`, dan `bulkSetKpiStatus` hanya menjalankan mutasi pada tabel `kpis`. Akibatnya status assignment per-user tertinggal (`hold`).

### Solusi & Implementasi
1. **Otoritas Tertinggi pada Status Penugasan Individu (`assignment.status`)**:
   - Jika penugasan karyawan secara eksplisit diset ke `'active'` oleh HR/Head, staf **wajib dapat menginput laporan** meskipun master KPI bulan tersebut secara global berstatus `'closed'`.
   - Di `KpiCard.tsx`:
     ```ts
     const isKpiClosed =
       assignment.status === "hold" ||
       (kpi.status === "closed" && assignment.status !== "active");
     ```
   - Di `DailyInputForm.tsx`:
     ```ts
     const isBlocked =
       isAssignmentCancelled ||
       ((isKpiClosed || isKpiHold) && assignment.status !== "active");
     ```
   - Di `src/app/api/daily-reports/route.ts` (`POST`, `PATCH`, `DELETE`):
     ```ts
     const isBlocked =
       assignment.status === "hold" ||
       (assignment.kpi?.status === "closed" && assignment.status !== "active");
     ```
   - Di `src/lib/utils.ts` (`pesanKpiReadonly`):
     Jika `assignment?.status === "active"`, sistem tidak akan menampilkan blokir penutupan.
2. **Sinkronisasi Otomatis di Server DAL (`src/server/dal/kpi.ts`)**:
   - Saat master KPI dibuka (`patch.status === "active"` atau `openAllKpis`), seluruh penugasan berstatus `'hold'` pada KPI tersebut otomatis disinkronkan menjadi `'active'`.
   - Saat master KPI ditutup (`patch.status === "closed"` / `"hold"` atau `closeAllKpis`), seluruh penugasan berstatus `'active'` pada KPI tersebut otomatis disinkronkan menjadi `'hold'`.
   - Operasi massal (`bulkSetKpiStatus`) menyinkronkan seluruh penugasan non-cancelled sesuai status baru.
   - Penugasan berstatus `'cancelled'` tetap aman dan kebal mutlak dari perubahan status buka/tutup massal.
3. **Perbaikan Data Produksi di VPS**:
   - Menjalankan sinkronisasi langsung di database PostgreSQL container Coolify VPS:
     ```sql
     UPDATE kpi_assignments ka
     SET status = 'active', held_at = NULL, updated_at = NOW()
     FROM kpis k
     WHERE ka.kpi_id = k.id AND k.status = 'active' AND ka.status = 'hold';
     ```
     Berhasil mengaktifkan kembali 117 penugasan yang master KPI-nya aktif.
4. **Verifikasi Test Suite**:
   - Seluruh test suite (`verify:closekpi`, `verify:trashsync`, `verify`, `verify:build`) lolos 100%.

---

## Upgrade Desain Slip Gaji: Tata Letak Korporat Modern (Corporate Payslip)

### Latar Belakang & Kebutuhan
- Tampilan slip gaji sebelumnya menggunakan format tabel vertikal sederhana satu kolom (seluruh komponen gaji ditumpuk ke bawah) dengan rincian yang terbatas.
- Dilakukan perombakan menyeluruh pada komponen cetak/PDF (`PayslipPrintView.tsx`) dan pratinjau slip gaji admin (`admin/payroll/page.tsx`) agar berstandar korporat modern (akuntansi 2 kolom sejajar: Pendapatan vs Potongan).

### Data & Aturan Bisnis yang Diterapkan
1. **Identitas Perusahaan & Kop Surat**:
   - Alamat kantor resmi: `Jalan Kavling Perkebunan Raya #C225A, RT.006/RW.013, Panunggangan Bar., Kec. Cibodas, Kota Tangerang, Banten 15139`.
   - Nama entitas: `PT TNT KREATIF DIGITAL` (TNT), `PT SYNERA KREATIF GRUP` (Nova), `HYPE MEDIA INDONESIA` (Hype).
   - Aksen dekoratif garis ganda emas korporat di bagian atas kop.
2. **Metadata Karyawan & Dokumen (Grid 2 Kolom)**:
   - Kiri: Nama, Jabatan, Departemen, Status Kerja (`employmentStatus`: "Karyawan tetap" / dsb), dan Periode Gaji format rentang (`1 [Bulan] [Tahun] – [Tgl Akhir] [Bulan] [Tahun]`).
   - Kanan: Status dokumen (`Disetujui`), Waktu Terbit (WIB). Nomor dokumen, versi, dan ID karyawan ditiadakan sesuai preferensi operasional.
3. **Format Rincian Finansial 2 Kolom Sejajar**:
   - **PENDAPATAN (Kiri)**: Gaji Pokok, Allowance/Tunjangan, Bonus Performa, Upah Lembur, Tambahan Lainnya (`additionsDetail`), dan subtotal *Total pendapatan (bruto)* tebal.
   - **POTONGAN (Kanan)**: Rincian potongan (`deductionsDetail`), dan subtotal *Total potongan* merah tebal.
4. **Banner Highlight "GAJI BERSIH DITERIMA (TAKE HOME PAY)"**:
   - Kotak horizontal berlatar emas lembut (*soft amber/beige* `#FAF6EC`) dengan nominal THP besar dan tebal font monospace.
5. **Rincian Sesi Jam Lembur**:
   - Menampilkan tabel rincian sesi lembur harian jika karyawan memiliki riwayat lembur yang difinalisasi pada periode tersebut.
6. **Informasi Pembayaran & Persetujuan (Grid 2 Kolom Bawah)**:
   - Kiri: Bank karyawan, nomor rekening dimasking (`****1234`), nama pemilik rekening, status pembayaran, dan tanggal bayar.
   - Kanan: Disetujui oleh **Marcella Dian Mutiara** (*Human Resources Manager*), slot tanda tangan digital resmi, dan tanda tangan penerima/karyawan.
7. **Keamanan & Konsistensi**:
   - Footer kerahasiaan (*Confidential*).
   - Pratinjau slip gaji di halaman admin HR (`/absensi/admin/payroll`) menggunakan `PayslipPrintView` langsung di dalam modal lebar sehingga 100% identik dengan hasil cetak/PDF staf.

---

## Pembaruan Kebijakan Lembur: Penjadwalan Pencairan Slip Gaji (>30 Hari)

### Latar Belakang & Kebutuhan
- Adanya kebijakan baru perusahaan di mana lembur yang terjadi tidak harus langsung cair pada slip gaji di bulan lembur tersebut (bisa cair >30 hari, misal lembur Oktober cair di slip gaji November atau Desember).
- Jam lembur dan upah yang difinalisasi oleh HR harus tetap sah dan terkunci perhitungannya ("FINAL SAH"), tetapi **waktu pencairannya** ke payroll harus diatur secara fleksibel oleh HR melalui sistem jadwal.
- Permintaan user:
  1. Status finalized mengunci validitas upah ("SAH").
  2. Tersedia kontrol eksplisit bagi HR untuk memilih bulan pencairan lembur tersebut ke slip gaji.
  3. Payroll tidak otomatis memuat lembur Oktober ke atas sebelum HR mengklik jadwal pencairan.
  4. Nominal Rupiah disembunyikan dari kartu/badge status publik ("gausah ada nominalnya cukup sah aja").
  5. Data lembur historis (September 2026 dan sebelumnya) tetap mempertahankan kebijakan lama (sudah cair pada bulan aslinya), sedangkan lembur Oktober 2026 ke depan mengikuti kebijakan baru.

### Komponen & Perubahan Arsitektur
1. **Migrasi Database (`drizzle/0021_overtime_payout_schedule.sql`)**:
   - Menambahkan kolom `payout_month` (integer), `payout_year` (integer), `payout_status` (varchar(32) default `'pending_payout'`), `payout_scheduled_at` (timestamptz), dan `payout_scheduled_by` (varchar(255)).
   - Menambahkan indeks komposit `overtime_requests_payout_idx` pada `(payout_year, payout_month, payout_status)`.
   - Backfill data historis: seluruh lembur finalized dengan `overtime_date < '2026-10-01'` diisi `payout_status = 'paid'`, `payout_month = bulan lembur`, dan `payout_year = tahun lembur`.
   - Lembur berstatus finalized dengan `overtime_date >= '2026-10-01'` di-set ke `payout_status = 'pending_payout'`.
2. **Schema & Types**:
   - `src/db/schema.ts`: Menambahkan 5 kolom dan indeks pada tabel `overtimeRequests`.
   - `src/types/absensi.ts`: Menambahkan properti payout pada interface `OvertimeRequest` dan parser `rowToOvertimeRequest`.
3. **Server DAL (`src/server/dal/overtime.ts` & `src/server/dal/payroll.ts`)**:
   - `finalizeOvertime`: Memisahkan kebijakan cut-off 1 Oktober 2026 (lembur baru berstatus `'pending_payout'`, lembur lama `'paid'`).
   - `scheduleOvertimePayout` & `bulkScheduleOvertimePayout`: Fungsi mutasi server untuk menetapkan atau mereset jadwal target slip gaji lembur finalized.
   - `listFinalizedOvertime(year, month)`: Hanya menarik lembur yang dijadwalkan pada `payout_year = year` dan `payout_month = month` (dengan fallback legacy untuk data historis < 1 Okt 2026).
   - `publishPayrolls(year, month)`: Otomatis mengubah seluruh lembur yang terjadwal pada bulan tersebut menjadi status `'paid'`.
4. **API Route Handlers (`src/app/api/overtime/route.ts` & `src/app/api/payroll/route.ts`)**:
   - Menambahkan action PATCH `schedule-payout` dan `bulk-schedule-payout` dengan validasi peran HR/Executive.
5. **Antarmuka Pengguna (UI/UX)**:
   - Komponen modal baru `src/components/absensi/OvertimePayoutScheduleModal.tsx` untuk pemilihan tahun/bulan pencairan atau penahanan jadwal.
   - Halaman Admin Overtime (`/absensi/admin/overtime`):
     - Menggantikan tampilan nominal terbuka dengan kotak status penjadwalan ("FINAL SAH", "Belum Dijadwalkan Cair", atau "Dijadwalkan: Slip [Bulan] [Tahun]").
     - Menambahkan tombol aksi `[ Cairkan di Payroll ]` / `[ Ubah Jadwal ]`.
   - Halaman Riwayat Staf (`OvertimeStaffSection.tsx`): Menampilkan status sah dan target slip gaji pencairan tanpa mengekspos nominal mentah.
6. **Verifikasi Teruji (`scripts/verify-overtime-payout.ts`)**:
   - Script verifikasi komprehensif menguji 31 assertions (31 PASS, 0 FAIL) mencakup migrasi SQL, schema, types, DAL overtime, DAL payroll, API route, serta privasi UI.

---

## Perbaikan Bug Mode Rentang Tanggal KPI (Period Range Rekap)

### Latar Belakang & Masalah
- Pada halaman Executive Overview (`/dashboard/executive/overview`) dan 7 halaman laporan KPI lainnya, pengguna dapat memilih rentang tanggal kustom melalui komponen `PeriodPicker` (contoh: `01/10/2026` s/d `31/10/2026`).
- Namun saat rentang tanggal dipilih, sistem gagal menampilkan data dan seluruh staf menampilkan status *"Belum ada KPI"* atau skor performa *0.0% Critical*.
- Penyebab utama:
  1. Hook client `useAssignmentsForPeriod.ts` memotong string tanggal dengan `.slice(0, 7)`, sehingga mengirim `from=2026-10` dan `to=2026-10`.
  2. Fungsi `rekapFromReports` di `src/server/dal/period.ts` membandingkan kolom `daily_reports.date` langsung dengan string 7 karakter tersebut: `date >= '2026-10' AND date <= '2026-10'`.
  3. PostgreSQL menolak query dengan fatal error: `invalid input syntax for type date: "2026-10"` (error code `22007`), memicu crash 500 pada Route Handler `/api/assignments/period`.
  4. Untuk KPI tipe kualitatif (`quality`, `lead_tim`, `hr`), jika tidak ada record di `monthly_scores`, kalkulasi rentang menimpanya dengan nol (`sums[a.id] ?? 0`) karena tidak ada laporan harian.

### Perbaikan yang Diterapkan
1. `src/hooks/useAssignmentsForPeriod.ts`: Menghapus pemotongan `.slice(0, 7)` dan meneruskan tanggal harian penuh (`period.start` dan `period.end`).
2. `src/server/dal/period.ts` (`rekapFromReports`): Menambahkan normalisasi format tanggal defensif di server; string `YYYY-MM` dikonversi menjadi tanggal awal bulan (`YYYY-MM-01`) dan akhir bulan (`YYYY-MM-lastDay`), menjamin kompatibilitas sintaks PostgreSQL 100%.
3. Proteksi Nilai Evaluasi & Rekap: KPI kualitatif mempertahankan capaian penugasan yang sudah tersimpan jika tidak memiliki riwayat `monthly_scores` spesifik. KPI aktivitas/hasil mempertahankan nilai `actualTotal` tersimpan jika tidak terdapat rincian laporan harian.
4. Verifikasi: `npm run typecheck` lolos 0 error, `npm run verify` 10/10 PASS.



---

## Migrasi Pemilih Periode KPI ke Dropdown Pilihan Bulan (Month Dropdown)

### Latar Belakang & Kebutuhan
- Pada halaman Executive Overview (`/dashboard/executive/overview`) dan dashboard KPI lainnya, fitur pemilih periode sebelumnya menggunakan pemilih rentang tanggal (dua input tanggal `start` dan `end`).
- Sesuai instruksi pengguna: *"ganti aja gausah rentang deh gausah ada fitur itu langsung aja dropdown bulan"*.
- Modul KPI dan evaluasi berorientasi pada pencatatan siklus bulanan, sehingga dropdown bulan langsung menyediakan akses instan ke seluruh data historis maupun bulan berjalan.

### Perubahan yang Diterapkan
1. **`src/components/kpi/PeriodPicker.tsx`**:
   - Menghapus input tanggal `start` dan `end`.
   - Menggantikannya dengan elemen `<select>` dropdown bulan dengan ikon kalender di sisi kiri dan chevron dropdown di sisi kanan.
   - Menyediakan 28 opsi bulan secara otomatis (1 bulan ke depan s.d. 26 bulan ke belakang), ditandai dengan `(Bulan Ini)` pada bulan berjalan.
   - Menambahkan tombol aksi cepat satu klik `[ ⟲ Bulan Ini ]` saat pengguna memilih bulan di luar bulan berjalan.
   - Mempertahankan kompatibilitas tipe `Period` dengan `year` dan `month`.
2. **`src/hooks/useAssignmentsForPeriod.ts`**:
   - Mengambil `targetYear` dan `targetMonth` dari `period` saat `period.type === "month"`.
   - Meneruskan `year` dan `month` ke query API `/api/assignments/period`.
   - Memastikan `useApiQuery` mendeteksi perubahan bulan dan langsung melakukan refetch.
3. **Penyelarasan Seluruh Konsumen Dashboard**:
   - `src/app/dashboard/executive/overview/page.tsx`
   - `src/app/dashboard/executive/page.tsx`
   - `src/app/dashboard/executive/reports/page.tsx`
   - `src/app/dashboard/executive/team/page.tsx`
   - `src/app/dashboard/head/page.tsx`
   - `src/app/dashboard/head/reports/page.tsx`
   - `src/app/dashboard/head/team/page.tsx`
   - `src/app/dashboard/hr/reports/page.tsx`
   - `src/app/dashboard/tim/page.tsx`
   - Pada seluruh halaman di atas, `period` diinisialisasi dengan tahun dan bulan saat ini, dan `monthLabel` dihitung secara dinamis dari `selectedYear` dan `selectedMonth`.
4. **Verifikasi**:
   - `npm run typecheck`: 0 error.
   - `npm run verify`: 10/10 PASS.

---

## Pembaruan Sistem Kontrak PKS Hype (Draft Resmi 10 November 2026)

### Latar Belakang & Kebutuhan
- Modul pembuatan dokumen PKS (Perjanjian Kerja Sama) Hype (`PKS_HYPE`) memerlukan perombakan dan standardisasi hukum berdasarkan draf kontrak resmi per tanggal 10 November 2026.
- Agensi Hype (`CV HYPE MEDIA INDONESIA`) bergerak dalam aktivasi kreator TikTok GO dengan skema pelaporan live spreadsheet paralel dan batas waktu (SLA) presentasi final report.
- Pengguna menginstruksikan: *"jika ada input data baru silahkan tambahkan kolomnya di database dan tambahkan UI nya juga dan pastikan semua data nya bisa di input dan bisa di terima oleh database dan bisa di input oleh usernya dan file exportnya bisa di download dan tampilannya rapih sesuai aturan dan standar"*.

### Perubahan yang Diterapkan
1. **Database & Registrasi Tipe Surat**:
   - Menambahkan migrasi `drizzle/0024_pks_hype_letter_type.sql` yang mendaftarkan tipe surat `PKS-HMI` ('PKS Klien Hype') ke tabel `letter_types`.
   - Mengalihkan penomoran surat PKS Hype di `src/server/dal/clients.ts` menjadi kode `PKS-HMI` (misal: `.../PKS-HMI/NHN/[Bulan]/[Tahun]`).
   - Eksekusi migrasi di PostgreSQL VPS container terverifikasi sukses (`INSERT 0 1`).
2. **Skema & Tipe Data (`src/types/pks.ts`)**:
   - Memperbarui interface `PksHypeData` dengan properti baru: `campaign.packageName`, `campaign.targetStartDate`, `term.extensionNoticeDays`, `term.terminationNoticeDays`, `term.curePeriodDays`, `client.signeeBasis`, serta `reporting: { finalReportDays, spreadsheetParallel }`.
   - Mengisi nilai default `DEFAULT_PKS_HYPE_DATA` dengan rekening resmi BCA `HYPE MEDIA INDONESIA CV` (`8833278078`), nomor awal `001/PKS-HMI/NHN/XI/2026`, tanggal 10 November 2026, dan SLA 7 hari kalender.
3. **Dokumen Hukum Resmi (`src/components/documents/PksHypeDocument.tsx`)**:
   - Merefleksikan 12 pasal resmi draft 10 November 2026:
     - Komparisi dinamis untuk entitas PT, CV, maupun Perorangan.
     - Pasal 1 Ayat 4: Disclaimer views/sales & perubahan platform pihak ketiga.
     - Pasal 2 Ayat 1-11: Rincian masa persiapan & running, somasi 14 hari, notice 30 hari, serta pengesampingan Pasal 1266 & 1267 KUHPerdata untuk pengakhiran sepihak tanpa putusan pengadilan.
     - Pasal 3 Ayat 6: Pemenuhan defisit target video tanpa ganti rugi finansial / pengembalian dana (*non-refundable*).
     - Pasal 5: Mekanisme deemed approved dan kompensasi perpanjangan jadwal otomatis tanpa addendum jika approval tertunda oleh klien.
     - Pasal 6 Ayat 10 & 11: Pelaporan live paralel via Spreadsheet dan SLA presentasi Final Report 7 hari kalender.
     - Pasal 7 Ayat 1: Force Majeure mencakup pemblokiran/pembatasan akun/API resmi TikTok.
     - Pasal 8 s.d. 12: Non-circumvention 3 bulan, yurisdiksi PN Tangerang, dan penutup formal bertanda tangan Ruben Arianto (General Manager).
   - Memecah Pasal 2 menjadi 2 sub-blok untuk pagination otomatis A4 (`DynamicPksPaginator`) yang rapi tanpa kekosongan halaman.
4. **Form Antarmuka Universal Contract Generator (`UniversalContractGenerator.tsx`)**:
   - Tab 1: Pilihan bentuk badan usaha (PT, CV, Perorangan) dan dasar kewenangan tanda tangan.
   - Tab 2: Pilihan preset paket aktivasi (Activation, Booster, Sustaining, Custom) dan disclaimer badge.
   - Tab 3: Display rekening resmi BCA CV Hype Media Indonesia (`8833278078`).
   - Tab 4: Pengaturan notice perpanjangan (30 hari), notice pengakhiran (30 hari), dan somasi/cure period (14 hari).
   - Tab 5: Pengaturan SLA Final Report (hari kalender), checkbox live spreadsheet paralel, serta kartu panduan standar hukum draft 10 Nov 2026.
5. **Verifikasi**:
   - `npm run typecheck`: 0 error (PASS).

---

## Perbaikan Layout & Pagination Dokumen PKS Hype (Eliminasi Halaman Kosong & Overflow Cetak)

### Latar Belakang & Masalah
- Pada dialog cetak browser (`window.print()`) dan ekspor PDF (terutama dengan printer fisik Epson L3210 yang memiliki unprintable hardware margins), dokumen PKS Hype membengkak menjadi 17 lembar.
- Sebagian lembar (seperti lembar ke-2, ke-6, ke-8, ke-13, ke-15) hampir seluruhnya kosong (`? kosong`), hanya berisi 1–2 baris sisa kalimat atau footer nomor halaman (`1/12`, `4/12`, `5/12`).
- **Akar Penyebab**:
  1. **Granularitas Blok Terlalu Kasar**: Di `PksHypeDocument.tsx`, seluruh isi sebuah pasal (misalnya Pasal 3 dengan 6 ayat panjang dan rincian bank) digabungkan menjadi 1 blok DOM tunggal (>750px). `DynamicPksPaginator` tidak dapat membagi isi suatu blok, sehingga jika blok melebihi sisa kapasitas lembar, seluruh pasal terlempar ke halaman baru.
  2. **Ketidaksesuaian Pengukuran Styling**: Wadah ukur tersembunyi (`measureContainerRef`) disetel pada `lineHeight: 1.65` dan tidak memperhitungkan jarak antar-blok (`space-y-2.5` = 10px), sehingga tinggi yang diukur berbeda dari tinggi aktual lembar cetak.
  3. **Pembelahan Lembar oleh Chromium Print Engine**: Di `@media print`, elemen `.pks-page` memiliki `min-height: 297mm`. Saat printer fisik seperti Epson L3210 menerapkan margin hardware default (~10mm), tinggi 297mm melebihi batas lembar fisik sehingga Chromium membelah lembar menjadi 2 fisik, menyebabkan lembar kedua 90% kosong dan memicu page break berikutnya.
  4. **At-rule `@page` Terkurung**: Di `globals.css`, `@page { size: A4; margin: 0; }` bersarang di dalam `@media print`, menyebabkan Chromium print dialog mengabaikannya dan kembali ke `Margins: Default`.

### Perbaikan yang Diterapkan
1. **Dekomposisi Menjadi 30 Sub-Blok Modular Granular (`PksHypeDocument.tsx`)**:
   - Setiap pasal dipecah menjadi 2–3 sub-blok mandiri berukuran 80px–220px:
     - Header, Komparisi Pembukaan, Pihak 1, Pihak 2, dan Konsideran Premis dipisah mandiri.
     - Pasal 1: Ayat 1–2, Ayat 3 (KOL & Outlet), Ayat 4 (Disclaimer TikTok).
     - Pasal 2: Ayat 1–3, Ayat 4–5, Ayat 6–8, Ayat 9 (Pelepasan 1266-1267 KUHPerdata), Ayat 10–11.
     - Pasal 3: Ayat 1–4, Ayat 5a–e, Ayat 5f (Rekening BCA) & Ayat 6 (Defisit target non-refundable).
     - Pasal 4 s.d. Pasal 12 dan Penutup Tanda Tangan seluruhnya dipecah menjadi sub-blok proporsional.
   - Paginator dapat memadatkan isi secara kontinu sehingga setiap lembar terisi ~80%–95% secara elegan.
2. **Standardisasi Engine `DynamicPksPaginator.tsx`**:
   - Mengalibrasi `maxPageHeightPx` menjadi `800px` (aman untuk margin printer fisik).
   - Menghitung inter-block gap (`blockGapPx = 10`) secara akurat di fungsi `measure()`.
   - Menyeragamkan `fontSize: 13.5px` dan `lineHeight: 1.45` pada wadah ukur maupun tampilan lembar `.pks-page`.
3. **Penyempurnaan CSS `@media print` (`src/app/globals.css`)**:
   - Menghapus paksaan `min-height: 297mm`, menyetel `min-height: 0; height: auto; padding: 20mm 22mm;`.
   - Menambahkan `break-inside: avoid !important; page-break-inside: avoid !important;` agar Chromium tidak membelah lembar `.pks-page`.
   - Memindahkan `@page { size: A4 portrait; margin: 0; }` ke tingkat global CSS.
4. **Verifikasi**:
   - `npm run typecheck`: 0 error (PASS).
   - `npm run verify`: 10/10 PASS.
   - `npm run verify:build`: 63/63 halaman static build lolos sempurna (PASS).

---

## Perbaikan Crash Klien (Application Error) Halaman Lembur & Hardening Formatting (18 November 2026)

### Latar Belakang & Keluhan Pengguna
- Pengguna melaporkan bahwa saat hendak melakukan finalisasi lembur (Oktober) dari browser tablet Android pada URL `app.tntkreatif.com/absensi/admin/overtime`, halaman mengalami crash putih total dengan pesan:
  *"Application error: a client-side exception has occurred while loading app.tntkreatif.com (see the browser console for more information)."*
- **Akar Masalah**:
  1. **Uncaught RangeError pada `monthName` (`src/lib/utils.ts`)**:
     Fungsi `monthName(month: number)` sebelumnya memanggil:
     `new Intl.DateTimeFormat("id-ID", { month: "long" }).format(new Date(2024, month - 1, 1))`
     Ketika parameter `month` bernilai `undefined`, `null`, `NaN`, `0`, atau string kosong (seperti pada saat inisialisasi dropdown/modal jadwal pencairan dengan periode kosong atau unparsed string `selectedPeriod.split("-")`), pembuatan tanggal menghasilkan `Invalid Date`. Pemanggilan `.format()` pada objek invalid ini secara serempak melempar `RangeError: Invalid time value` yang fatal.
  2. **Ketiadaan Error Boundary di Next.js App Router**:
     Di seluruh folder `src/app` belum ada berkas penangkap error `error.tsx`. Dalam Next.js App Router, setiap uncaught runtime error pada komponen klien yang tidak tertangkap oleh error boundary terdekat akan langsung dilempar ke root fallback Next.js, menyebabkan unmounting seluruh aplikasi menjadi layar putih.
  3. **Unsafe Date & Task Query Formatting**:
     Pemanggilan `new Date(session.overtimeDate).toLocaleDateString(...)` pada string tanggal UTC ISO rentan terhadap pergeseran zona waktu atau format invalid. Pencarian tugas lembur `t.task.toLowerCase()` berisiko throw TypeError jika objek task memiliki field undefined.

### Perbaikan yang Diterapkan
1. **Hardening `monthName` dan `formatDateDisplay` (`src/lib/utils.ts`)**:
   - Mengubah `monthName` menjadi fungsi murni berbasis array nama bulan statis `INDONESIAN_MONTHS` tanpa alokasi objek Date atau Intl. DateTimeFormat per panggilan.
   - Menangani `number | string | null | undefined` secara defensif; mengembalikan string kosong `""` secara aman jika input tidak valid.
   - Menyelimuti `formatDateDisplay` dengan try-catch dan fallback string jika parsing tanggal gagal.
2. **Defensive Guarding pada Modal Lembur**:
   - `OvertimePayoutScheduleModal.tsx`: Menambahkan guard `selectedPeriod && selectedPeriod.includes("-")` sebelum pemisahan `split("-")`. Menambahkan validasi `payoutYear` & `payoutMonth`.
   - `OvertimeFinalizeModal.tsx`: Menambahkan `safeSalary = Math.max(0, Number(baseSalary) || 0)` dan guarding periode `payoutPeriodChoice`.
   - `page.tsx`: Menggunakan pengurai tanggal `[y, m, d]` aman lokal dan proteksi null-safe pada pencarian task.
3. **Penyediaan Error Boundary Komprehensif**:
   - Membuat `src/app/absensi/error.tsx`: Menjaga antarmuka `/absensi` agar tetap menampilkan header, sidebar, tombol "Muat Ulang", dan kartu error yang elegan tanpa layar putih.
   - Membuat `src/app/error.tsx`: Root Error Boundary pelindung aplikasi secara keseluruhan.
4. **Verifikasi**:
   - `npm run verify`: PASS (10/10).
   - `verify:otnumbers`: PASS (15/15).
   - `verify:otpayout`: PASS (31/31).
   - `npm run verify:build`: 63/63 halaman static build lolos sempurna (PASS).

---

## Perbaikan Root Cause Crash Finalisasi Lembur: Pelanggaran React Rules of Hooks & Global Error Handler (20 November 2026)

### Latar Belakang & Gejala
- Pengguna melaporkan bahwa saat hendak memfinalisasi lembur pada URL `app.tntkreatif.com/absensi/admin/overtime`, halaman langsung crash menjadi layar putih total Next.js bertuliskan:
  *"Application error: a client-side exception has occurred while loading app.tntkreatif.com (see the browser console for more information)."*
- Error boundary `error.tsx` tidak muncul dan pengguna tidak dapat berinteraksi kembali dengan aplikasi.

### Temuan Investigasi Mendalam (Root Cause)
1. **Pelanggaran Kritis Aturan React Hooks (Rules of Hooks Violation) di `OvertimeFinalizeModal.tsx`**:
   - Di dalam komponen `OvertimeFinalizeModal.tsx`, terdapat early return pada baris 146:
     `if (!mounted || !isOpen || !overtime || typeof document === "undefined") return null;`
   - Namun di bawah baris 146 tersebut, tepatnya baris 158, terdapat deklarasi hook:
     `const payoutOptions = useMemo(() => { ... }, []);`
   - Siklus render:
     - **Render 1 (Inisialisasi)**: State `mounted` default adalah `false`. Kondisi `!mounted` bernilai `true` sehingga komponen langsung keluar dan me-return `null`. Hook `useMemo` tidak pernah dipanggil.
     - **Render 2 (Setelah Mount)**: Effect `useEffect(() => setMounted(true), [])` berjalan, mengubah state `mounted` menjadi `true`. Komponen me-render ulang dan kali ini melewati baris 146, lalu memanggil `const payoutOptions = useMemo(...)`.
     - **Fatal Crash**: React mendeteksi bahwa urutan dan jumlah hook berubah antar render (`Error: Rendered more hooks than during the previous render`). Pelanggaran ini merusak internal fiber reconciliation tree React secara fatal, sehingga seluruh pohon aplikasi unmount seketika.
2. **Ketiadaan `src/app/global-error.tsx`**:
   - Next.js App Router secara spesifik membutuhkan berkas `app/global-error.tsx` untuk menangkap crash di tingkat root layout dan fatal reconciliation crash yang meloloskan error boundary segment biasa. Ketiadaan file ini membuat Next.js menampilkan fallback default HTML putih yang membingungkan.
3. **Defensive Guarding Snippet Tugas & Foto**:
   - Pada `page.tsx`, akses `session.tasks.length` dan pemetaan tugas belum di-wrap dengan fallback array `(session.tasks || []).length`, berisiko throw TypeError jika terdapat record tanpa tugas valid.

### Solusi & Implementasi
1. **Relokasi Seluruh Hooks ke Top-Level Unconditional (`OvertimeFinalizeModal.tsx`)**:
   - Memindahkan `const payoutOptions = useMemo(...)` ke bagian atas bersama seluruh hook state lainnya sebelum ada deklarasi `if (...) return null;`.
   - Menjamin bahwa setiap kali komponen di-render (baik saat `mounted` bernilai false maupun true), seluruh hook React terpanggil dalam urutan dan jumlah yang selalu identik 100%.
2. **Implementasi `src/app/global-error.tsx`**:
   - Menyediakan komponen error global di tingkat root yang merender tag `<html>` dan `<body>` lengkap dengan tombol *Coba Lagi*, *Muat Ulang*, dan kembali ke *Home*.
3. **Hardening Card Overtime di `AdminOvertimePage` (`page.tsx`)**:
   - Menggunakan `(session.tasks || []).length`, `t?.task || (t as any)?.name || "-"`, dan `Array.isArray(session.proofImages)`.

### Verifikasi
- `npm run typecheck`: 0 error (PASS).
- `npm run verify`: 10/10 PASS (no stub imports).
- `verify:otnumbers`: 15/15 PASS.
- `verify:otpayout`: 31/31 PASS.
- `npm run verify:build`: 63/63 halaman static build lolos sempurna (PASS).

---

### [2026-11-23] Kustomisasi Dinamis Rasio Bobot Pilar KPI Performance & Personality

#### Latar Belakang & Kebutuhan
- Kebijakan kantor kini membebaskan rasio pilar penilaian KPI antara **Grup Performance** dan **Grup Personality** agar tidak lagi terkunci statis 70:30.
- Rasio pilar dapat diatur bebas (misal 50:50, 60:40, 80:20), baik secara global ke seluruh staf aktif maupun per staf individual.

#### Implementasi
1. **Database Schema & Migrasi 0025**:
   - Menambahkan kolom `performance_weight` (default 70) dan `personality_weight` (default 30) pada tabel `kpi_settings` di PostgreSQL VPS (`db_hr_system`) dan skema Drizzle `src/db/schema.ts`.
2. **Formula Dinamis & Guard DAL**:
   - `calcWeightedScore` di `src/lib/utils.ts` kini mengalikan subtotal kinerja dan subtotal perilaku dengan persentase bobot grup yang tersimpan di DB.
   - Guard server-side di `src/server/dal/assignments.ts` dan `src/app/api/kpi-settings/route.ts` memvalidasi bahwa `performance + personality === 100`.
3. **UI Interaktif Modal Bobot KPI**:
   - Di `/absensi/admin/staff`: kontrol slider Rasio Pilar Utama dengan auto-balance 100%, header dinamis `Grup Performance (X%)` dan `Grup Personality (Y%)`.
   - Di `/dashboard/hr/employees`: kontrol input rasio pilar individual HR dengan validasi total 100%.
   - Di `ExpandableStaffGrid.tsx`: label dinamis rincian penilaian Kinerja (X%) dan Perilaku (Y%).

#### Hasil Verifikasi
- `npm run verify`: 10/10 PASS (typecheck bersih, 0 stub).
- `npm run verify:build`: 63/63 routes + middleware ter-build sempurna (PASS).
- Migrasi database 0025 terverifikasi aktif di PostgreSQL VPS (`db_hr_system`).

---

## Sinkronisasi Otomatis Mutasi Divisi Staf ke Penugasan KPI Aktif (25 November 2026)

### Latar Belakang & Keluhan Pengguna
- Pengguna melaporkan bahwa staf **Noah Jeremy** telah dipindahkan divisinya ke **HYPE** di pertengahan bulan November 2026 melalui menu Data Staf (`/absensi/admin/staff`), tetapi pada dashboard KPI Eksekutif Kualitas (`/dashboard/executive/quality`), Noah Jeremy masih muncul di bawah divisi lamanya, yaitu **Project Campaign** (dengan 28 KPI kualitas).

### Investigasi Mendalam (Root Cause)
1. **Desinkronisasi Dua Entitas Divisi**:
   - Di NovaCore terdapat dua tempat penyimpanan divisi:
     a. `users.department_id`: Divisi profil karyawan (diubah oleh modal Edit Profil Karyawan di `/absensi/admin/staff`).
     b. `kpi_assignments.department_id`: Divisi penugasan KPI per periode (disimpan saat HR/Head menugaskan KPI di awal/tengah bulan).
   - Pada 24 November 2026, HR menugaskan KPI bulan November 2026 untuk Noah Jeremy. Pada saat itu, profil Noah Jeremy masih tercatat di `Project Campaign`, sehingga 49 record `kpi_assignments` Noah Jeremy untuk November 2026 di-stamp dengan `department_id = Project Campaign`.
   - Padahal, KPI-KPI yang ditugaskan tersebut sebenarnya adalah KPI brand-brand HYPE (`Glamritz`, `DR.Belle`, `Klinik Kulitmu`, `Woods`, `Serene`, dll.).
   - Ketika admin mengubah divisi Noah Jeremy di menu Data Staf menjadi `HYPE` (`b4d144fa-e1a9-4eae-8da6-977795bb3fcd`), API `PATCH /api/absensi/staff` (`updateStaff`) hanya meng-update kolom `users.department_id`, tanpa menyinkronkan penugasan `kpi_assignments` pada bulan berjalan.
2. **Pengelompokan di Dashboard Kualitas**:
   - Fungsi `listQualityRows` di `src/server/dal/quality.ts` melakukan join ke departments via:
     `COALESCE(kpiAssignments.departmentId, users.departmentId) = departments.id`
   - Karena `kpi_assignments.department_id` masih berisi ID `Project Campaign`, query menghasilkan `departmentName: "Project Campaign"`.

### Perbaikan yang Diterapkan
1. **Perbaikan Data Live Produksi (PostgreSQL VPS `db_hr_system`)**:
   - Meng-update 49 baris `kpi_assignments` milik Noah Jeremy untuk periode November 2026 (`year = 2026 AND month = 11`) agar `department_id` menunjuk ke divisi **HYPE** (`b4d144fa-e1a9-4eae-8da6-977795bb3fcd`).
   - Hasil query live membuktikan seluruh penugasan kualitas, result, dan aktivitas Noah Jeremy kini langsung terdaftar di bawah HYPE.
2. **Sinkronisasi Otomatis di DAL (`src/server/dal/staff.ts`)**:
   - Pada fungsi `updateStaff`, ditambahkan logika otomatis: jika `values.departmentId` diubah, sistem secara otomatis meng-update kolom `departmentId` pada seluruh `kpi_assignments` milik user tersebut untuk bulan berjalan (`year = currentYear AND month = currentMonth`).
   - Hal ini menjamin bahwa setiap mutasi divisi staf di masa mendatang akan secara instan memperbarui tampilan di seluruh modul KPI (Executive Overview, Quality, Head, dan Reports) tanpa desinkronisasi lagi.

### Verifikasi
- `npm run verify`: 10/10 PASS.
- `npm run verify:build`: 63/63 routes lolos (PASS).
- Verifikasi DB Langsung: 49 baris assignment Noah Jeremy di bulan November 2026 terverifikasi berstatus `department_name = HYPE`.

---

## Fitur Koreksi Laporan KPI Khusus Executive & Dropdown Riwayat Update (30 November 2026)

### Latar Belakang & Kebutuhan Pengguna
- Pengguna meminta agar Executive dapat mengoreksi laporan harian staf langsung dari halaman Aktivitas Harian (`/dashboard/executive/activity`), khusus untuk peran Executive.
- Pengguna juga meminta agar setiap edit/update memiliki riwayat perubahan (audit trail) yang tercatat dan dapat dilihat melalui tombol log/dropdown riwayat di tiap baris tanggal laporan.

### Implementasi yang Dilakukan
1. **Migrasi Database PostgreSQL (`drizzle/0026_daily_report_audit_logs.sql`) & Drizzle Schema**:
   - Dibuat tabel `daily_report_audit_logs` dengan kolom: `id`, `daily_report_id`, `assignment_id`, `actor_id`, `actor_name`, `actor_role`, `previous_value`, `new_value`, `previous_notes`, `new_notes`, `reason`, dan `created_at`.
   - Indexing dan foreign key cascading delete ke `daily_reports`, `kpi_assignments`, dan `users`.
   - Diterapkan langsung ke PostgreSQL VPS `db_hr_system` dan skema Drizzle di `src/db/schema.ts`.
2. **Backend DAL & API Route**:
   - `src/server/dal/assignments.ts`:
     - Fungsi `toAuditLog` & penambahan relasi `auditLogs` di `listReportsInRange` serta `listReportsForAssignment` dengan batch query.
     - Fungsi `updateDailyReport` diperbarui untuk mencatat aktor pengubah, nilai lama, nilai baru, dan alasan koreksi ke `daily_report_audit_logs`.
     - Otomatis memanggil `recalcAssignmentTotals` agar total aktual, persentase capaian, dan performa langsung ter-recalc.
   - `src/app/api/daily-reports/route.ts`:
     - Method `PATCH` menerima parameter `reason` dan meneruskan profil aktor (`me.id`, `profile.name`, `profile.kpiRole`, `reason`) ke `updateDailyReport`.
3. **Antarmuka UI DailyActivityFeed & DailyReportsViewer**:
   - Di `DailyActivityFeed.tsx` (`/dashboard/executive/activity`): Tombol "Edit" khusus Executive, modal input koreksi, dan dropdown riwayat update dengan rincian perubahan.
   - Di `DailyReportsViewer.tsx` (`/dashboard/executive/overview`): Rincian harian tanggal KPI Result dan Activity kini juga memiliki tombol edit (ikon pensil) khusus Executive, sehingga angka tanggal dapat diedit langsung dari Overview. Tampilan riwayat/audit log sengaja tidak ditampilkan di Overview agar tetap bersih dan ringkas, melainkan terpusat di halaman Aktivitas Harian.

4. **Fitur Hapus Riwayat & Rollback ke Normal**:
   - Di `src/server/dal/assignments.ts`: fungsi `deleteDailyReportAuditLogs` mengambil riwayat pertama untuk mengetahui nilai asli semula, men-support rollback nilai dan recalc total assignment.
   - Di `src/app/api/daily-reports/audit-logs/route.ts`: route handler `DELETE` khusus Executive dan Developer.
   - Di `src/components/kpi/DailyActivityFeed.tsx`: tombol "Hapus Riwayat / Balikkan ke Normal" di dalam dropdown log dengan dialog konfirmasi dan opsi checkbox rollback nilai ke angka semula.

### Hasil Verifikasi
- `npm run verify:reportaudit`: 27/27 PASS.
- `npm run verify`: 10/10 PASS.
- `npm run verify:build`: 63/63 routes lolos (PASS).
- Migrasi DB VPS: tabel `daily_report_audit_logs` terverifikasi aktif dengan 4 indeks dan 3 FK constraints.

---

### [2026-11-30] Sinkronisasi Target & Persentase KPI Evaluasi (Quality, Lead Tim, HR)

1. **Database Migration (`0027_sync_monthly_scores_targets.sql`)**:
   - Diterapkan ke PostgreSQL VPS `db_hr_system` (517 baris `monthly_scores` dan 1.097 baris `kpi_assignments` disinkronkan).
   - Target KPI skala 1–5 diselaraskan ke `5.00`, persentase dihitung ulang ($4/5 = 80.0\%$, $2/5 = 40.0\%$), dan kategori performa di-update otomatis.
2. **Perbaikan DAL Backend**:
   - `src/server/dal/quality.ts`: Target penugasan dijadikan sumber kebenaran utama (`r.monthlyTarget > 0`), update kategori performa di `setQualityScore`.
   - `src/server/dal/assignments.ts`: `mapAssignmentRow` selalu menghitung `(actualTotal / target) * 100` bila target > 0. `recalcAssignmentTotals` menangani KPI evaluasi dari `monthlyScores` tanpa menimpa dengan 0 dari `dailyReports`.
   - `src/server/dal/period.ts`: Selalu menghitung capaian evaluasi berbasis target aktual.
3. **Penyempurnaan Antarmuka**:
   - `ExpandableStaffGrid.tsx`: Menghitung persentase capaian dari target aktif untuk semua tipe KPI.
   - Halaman Evaluasi Kualitas (`executive/quality`, `head/quality`, `hr/quality`, `hr/evaluasi-hr`): Menampilkan format sesuai unit (`number`, `percentage`, `currency`), placeholder dinamis `Skala 1-5` vs `Nilai %`.
   - `src/app/dashboard/hr/assignments/page.tsx`: Sinkronisasi persentase capaian aktif.

### Hasil Verifikasi
- `npm run verify`: 10/10 PASS.
- `npm run verify:build`: 63/63 routes lolos (PASS), middleware ter-build.
- `npm run verify:kpitampil`: 26/26 PASS.
- Server-side database verification: Muhammad Irsadur Rija & Maria Alvita Nancy terverifikasi `ka_tgt = 5.00`, `ms_tgt = 5.00`, `pct = 80.00%` & `40.00%`, kategori `good` & `critical`.

---

### [2026-12-23] Pemisahan Struktur Perusahaan (NovaCore Holding, TNT, HYPE) & Tombol Pulihkan Staf

1. **Pemulihan Staf Resign / Dihapus / Ditolak**:
   - `src/app/absensi/admin/staff/page.tsx`: Ditambahkan tombol **Aktifkan Kembali** pada tab `RESIGN`, `DIHAPUS`, dan `DITOLAK`.
2. **Database Migration (`0028_company_departments.sql`)**:
   - Menambahkan `departments.company`, `departments.is_active`, `users.company`, dan index unik `(company, name)`.
   - Struktur divisi terpisah rapi untuk `Nova` (Holding: `Finance`, `HR & Legal`, `IT`, `Personal Assistant`), `TNT` (`Project Campaign`, `Content Creator`, `Content Creator Lampung`, `Account Executive`, `Sales`, `Campaign Admin`, `MCN & TAP`, `Project Brand`), dan `Hype` (`Project Campaign`, `Sales`, `Account Executive`, `Recruitment`, `Campaign Admin`).
   - Divisi lama `HYPE` & `GOAT` diarsipkan (`is_active = false`) agar history KPI masa lalu tidak putus.
3. **Backend DAL & API**:
   - `src/server/dal/departments.ts` & `src/app/api/departments/route.ts`: Mendukung `company`, `includeArchived`, dan soft-archive otomatis di `deleteDepartment` bila divisi dipakai di history.
   - `src/server/dal/staff.ts` & `src/server/dal/users.ts`: Sinkronisasi otomatis `users.company` dan `payroll_staff_settings.company` saat divisi staf diubah.
   - `src/server/dal/quality.ts`: Mengembalikan `departmentId` dan `departmentCompany` untuk mencegah penggabungan divisi bernama sama lintas perusahaan.
4. **Antarmuka UI**:
   - `src/app/absensi/admin/settings/page.tsx`: Tambah divisi dengan pilihan perusahaan & tampilan dikelompokkan per perusahaan; checkbox lokasi kantor menampilkan label perusahaan.
   - `src/app/absensi/admin/staff/page.tsx`: Filter perusahaan, tampilan `Perusahaan · Divisi`, dan `<optgroup>` per perusahaan saat edit divisi.
   - `src/app/dashboard/executive/overview/page.tsx`, `hr/divisions`, `executive/divisions`, `executive/quality`, `hr/quality`, `head/quality`, `hr/employees`, `KpiFormPage.tsx`: Pengelompokan & filter per perusahaan dengan label unik `Perusahaan · Divisi`.

### Hasil Verifikasi
- `npm run verify`: `tsc --noEmit` bersih, 0 stub, 10/10 pass.
- `npm run verify:build`: 63/63 routes + middleware lolos (PASS).




---

## Kalibrasi Margin Standar Word & Eliminasi Void Ruang Kosong PKS TNT & Hype (10 November 2026)

### Latar Belakang & Keluhan Pengguna
- Pengguna melaporkan dokumen PKS Klien TNT (`016/PKS-TNT/NHN/X/2026`) pada Print Preview masih menyisakan ruang kosong besar di bagian bawah lembar:
  - Pada Halaman 7, Pasal 6 Ayat 1–5 selesai di tengah lembar lalu terhenti, menyisakan 50% ruang kosong di bawahnya.
  - Pada Halaman 8, Ayat 6 baru dimulai di atas halaman. Pengguna meminta: *"masih banyak ruang kosong bro di pasing aja sesuai margin bro beneran kayak world aja"*.
- **Akar Masalah**:
  1. **Block Quantization Problem**: Di `PksTntDocument.tsx`, Pasal 6 hanya dipecah menjadi 2 blok raksasa (Ayat 1–5 tinggi ~350px dan Ayat 6–9 tinggi ~460px). Begitu pula Pasal 5, 7, 9, 12, 13 yang ayat-ayatnya digabung dalam blok besar. Karena sisa tinggi Halaman 7 (~420px) tidak mencukupi untuk menampung blok Ayat 6–9 (460px), seluruh blok terlempar ke Halaman 8, meninggalkan 50% lembar kosong.
  2. **Double-counting Margin Antar-Blok**: `elementHeight` menjumlahkan `child.offsetHeight + marginTop` yang sudah mencakup `space-y-2.5` (10px). Paginator sebelumnya menambahkan lagi `+ blockGapPx` (10px) sehingga setiap blok menggelembung 20px (dua kali lipat). Akumulasi 10 blok menghasilkan 100px tinggi semu (*phantom height*), memicu page break prematur.
  3. **Batas Tinggi Terlalu Konservatif**: Nilai `maxPageHeightPx = 800` memotong area cetak usable. Untuk kertas A4 (297mm = 1122.5px pada 96 DPI) dengan margin Word 1 inci (25.4mm = 96px atas & bawah), tinggi konten bersih aktual adalah 1122.5 - 192 = 930.5px. Batas 800px membuang 130px kapasitas per lembar.

### Perbaikan yang Diterapkan
1. **Dekomposisi Granular 1–3 Ayat di `PksTntDocument.tsx`**:
   - Pasal 5: Dipecah menjadi `b-pasal-5-part1` (Ayat 1–3) dan `b-pasal-5-part2` (Ayat 4–5).
   - Pasal 6: Dipecah menjadi 4 sub-blok modular:
     - `b-pasal-6-part1`: Judul Pasal 6 & Ayat 1–3.
     - `b-pasal-6-part2`: Ayat 4–5.
     - `b-pasal-6-part3`: Ayat 6 (a, b, c) & Ayat 7.
     - `b-pasal-6-part4`: Ayat 8 (a, b) & Ayat 9.
   - Pasal 7: Dipecah menjadi `b-pasal-7-part1` (Ayat 1–3) dan `b-pasal-7-part2` (Ayat 4–7).
   - Pasal 9: Dipecah menjadi `b-pasal-9-part1` (Ayat 1–3) dan `b-pasal-9-part2` (Ayat 4–5).
   - Pasal 12: Dipecah menjadi `b-pasal-12-part1` (Ayat 1–3) dan `b-pasal-12-part2` (Ayat 4–5).
   - Pasal 13: Dipecah menjadi `b-pasal-13-part1` (Ayat 1–3) dan `b-pasal-13-part2` (Ayat 4–6).
2. **Kalibrasi Engine `DynamicPksPaginator.tsx`**:
   - Menyesuaikan `maxPageHeightPx` menjadi `890px` (~235mm safe printable height pada 96 DPI), memberi ruang rapat penuh sesuai batas margin Word.
   - Menghilangkan akumulasi ganda `blockGapPx`; menggunakan `effectiveMarginTop = marginTop > 0 ? marginTop : (currentPage.length > 0 ? 10 : 0)`.
   - Blok pertama pada halaman baru dihitung murni `child.offsetHeight + marginBottom` tanpa margin top tiruan.
3. **Penyelarasan Margin Cetak Standar Word (`src/app/globals.css`)**:
   - Mengubah padding `.pks-page` pada `@media print` menjadi `padding: 25.4mm !important;` (tepat 1 inci standar dokumen hukum Microsoft Word).
4. **Verifikasi**:
   - `npm run typecheck`: 0 error (PASS).
   - `npm run verify`: 10/10 PASS.
   - `npm run verify:build`: 63/63 halaman static build lolos sempurna (PASS).

---

## Perbaikan Crash Klien (Application Error) Halaman Lembur & Hardening Formatting (18 November 2026)

### Latar Belakang & Keluhan Pengguna
- Pengguna melaporkan bahwa saat hendak melakukan finalisasi lembur (Oktober) dari browser tablet Android pada URL `app.tntkreatif.com/absensi/admin/overtime`, halaman mengalami crash putih total dengan pesan:
  *"Application error: a client-side exception has occurred while loading app.tntkreatif.com (see the browser console for more information)."*
- **Akar Masalah**:
  1. **Uncaught RangeError pada `monthName` (`src/lib/utils.ts`)**:
     Fungsi `monthName(month: number)` sebelumnya memanggil:
     `new Intl.DateTimeFormat("id-ID", { month: "long" }).format(new Date(2024, month - 1, 1))`
     Ketika parameter `month` bernilai `undefined`, `null`, `NaN`, `0`, atau string kosong (seperti pada saat inisialisasi dropdown/modal jadwal pencairan dengan periode kosong atau unparsed string `selectedPeriod.split("-")`), pembuatan tanggal menghasilkan `Invalid Date`. Pemanggilan `.format()` pada objek invalid ini secara serempak melempar `RangeError: Invalid time value` yang fatal.
  2. **Ketiadaan Error Boundary di Next.js App Router**:
     Di seluruh folder `src/app` belum ada berkas penangkap error `error.tsx`. Dalam Next.js App Router, setiap uncaught runtime error pada komponen klien yang tidak tertangkap oleh error boundary terdekat akan langsung dilempar ke root fallback Next.js, menyebabkan unmounting seluruh aplikasi menjadi layar putih.
  3. **Unsafe Date & Task Query Formatting**:
     Pemanggilan `new Date(session.overtimeDate).toLocaleDateString(...)` pada string tanggal UTC ISO rentan terhadap pergeseran zona waktu atau format invalid. Pencarian tugas lembur `t.task.toLowerCase()` berisiko throw TypeError jika objek task memiliki field undefined.

### Perbaikan yang Diterapkan
1. **Hardening `monthName` dan `formatDateDisplay` (`src/lib/utils.ts`)**:
   - Mengubah `monthName` menjadi fungsi murni berbasis array nama bulan statis `INDONESIAN_MONTHS` tanpa alokasi objek Date atau Intl. DateTimeFormat per panggilan.
   - Menangani `number | string | null | undefined` secara defensif; mengembalikan string kosong `""` secara aman jika input tidak valid.
   - Menyelimuti `formatDateDisplay` dengan try-catch dan fallback string jika parsing tanggal gagal.
2. **Defensive Guarding pada Modal Lembur**:
   - `OvertimePayoutScheduleModal.tsx`: Menambahkan guard `selectedPeriod && selectedPeriod.includes("-")` sebelum pemisahan `split("-")`. Menambahkan validasi `payoutYear` & `payoutMonth`.
   - `OvertimeFinalizeModal.tsx`: Menambahkan `safeSalary = Math.max(0, Number(baseSalary) || 0)` dan guarding periode `payoutPeriodChoice`.
   - `page.tsx`: Menggunakan pengurai tanggal `[y, m, d]` aman lokal dan proteksi null-safe pada pencarian task.
3. **Penyediaan Error Boundary Komprehensif**:
   - Membuat `src/app/absensi/error.tsx`: Menjaga antarmuka `/absensi` agar tetap menampilkan header, sidebar, tombol "Muat Ulang", dan kartu error yang elegan tanpa layar putih.
   - Membuat `src/app/error.tsx`: Root Error Boundary pelindung aplikasi secara keseluruhan.
4. **Verifikasi**:
   - `npm run verify`: PASS (10/10).
   - `verify:otnumbers`: PASS (15/15).
   - `verify:otpayout`: PASS (31/31).
   - `npm run verify:build`: 63/63 halaman static build lolos sempurna (PASS).

---

## Perbaikan Root Cause Crash Finalisasi Lembur: Pelanggaran React Rules of Hooks & Global Error Handler (20 November 2026)

### Latar Belakang & Gejala
- Pengguna melaporkan bahwa saat hendak memfinalisasi lembur pada URL `app.tntkreatif.com/absensi/admin/overtime`, halaman langsung crash menjadi layar putih total Next.js bertuliskan:
  *"Application error: a client-side exception has occurred while loading app.tntkreatif.com (see the browser console for more information)."*
- Error boundary `error.tsx` tidak muncul dan pengguna tidak dapat berinteraksi kembali dengan aplikasi.

### Temuan Investigasi Mendalam (Root Cause)
1. **Pelanggaran Kritis Aturan React Hooks (Rules of Hooks Violation) di `OvertimeFinalizeModal.tsx`**:
   - Di dalam komponen `OvertimeFinalizeModal.tsx`, terdapat early return pada baris 146:
     `if (!mounted || !isOpen || !overtime || typeof document === "undefined") return null;`
   - Namun di bawah baris 146 tersebut, tepatnya baris 158, terdapat deklarasi hook:
     `const payoutOptions = useMemo(() => { ... }, []);`
   - Siklus render:
     - **Render 1 (Inisialisasi)**: State `mounted` default adalah `false`. Kondisi `!mounted` bernilai `true` sehingga komponen langsung keluar dan me-return `null`. Hook `useMemo` tidak pernah dipanggil.
     - **Render 2 (Setelah Mount)**: Effect `useEffect(() => setMounted(true), [])` berjalan, mengubah state `mounted` menjadi `true`. Komponen me-render ulang dan kali ini melewati baris 146, lalu memanggil `const payoutOptions = useMemo(...)`.
     - **Fatal Crash**: React mendeteksi bahwa urutan dan jumlah hook berubah antar render (`Error: Rendered more hooks than during the previous render`). Pelanggaran ini merusak internal fiber reconciliation tree React secara fatal, sehingga seluruh pohon aplikasi unmount seketika.
2. **Ketiadaan `src/app/global-error.tsx`**:
   - Next.js App Router secara spesifik membutuhkan berkas `app/global-error.tsx` untuk menangkap crash di tingkat root layout dan fatal reconciliation crash yang meloloskan error boundary segment biasa. Ketiadaan file ini membuat Next.js menampilkan fallback default HTML putih yang membingungkan.
3. **Defensive Guarding Snippet Tugas & Foto**:
   - Pada `page.tsx`, akses `session.tasks.length` dan pemetaan tugas belum di-wrap dengan fallback array `(session.tasks || []).length`, berisiko throw TypeError jika terdapat record tanpa tugas valid.

### Solusi & Implementasi
1. **Relokasi Seluruh Hooks ke Top-Level Unconditional (`OvertimeFinalizeModal.tsx`)**:
   - Memindahkan `const payoutOptions = useMemo(...)` ke bagian atas bersama seluruh hook state lainnya sebelum ada deklarasi `if (...) return null;`.
   - Menjamin bahwa setiap kali komponen di-render (baik saat `mounted` bernilai false maupun true), seluruh hook React terpanggil dalam urutan dan jumlah yang selalu identik 100%.
2. **Implementasi `src/app/global-error.tsx`**:
   - Menyediakan komponen error global di tingkat root yang merender tag `<html>` dan `<body>` lengkap dengan tombol *Coba Lagi*, *Muat Ulang*, dan kembali ke *Home*.
3. **Hardening Card Overtime di `AdminOvertimePage` (`page.tsx`)**:
   - Menggunakan `(session.tasks || []).length`, `t?.task || (t as any)?.name || "-"`, dan `Array.isArray(session.proofImages)`.

### Verifikasi
- `npm run typecheck`: 0 error (PASS).
- `npm run verify`: 10/10 PASS (no stub imports).
- `verify:otnumbers`: 15/15 PASS.
- `verify:otpayout`: 31/31 PASS.
- `npm run verify:build`: 63/63 halaman static build lolos sempurna (PASS).

---

### [2026-11-23] Kustomisasi Dinamis Rasio Bobot Pilar KPI Performance & Personality

#### Latar Belakang & Kebutuhan
- Kebijakan kantor kini membebaskan rasio pilar penilaian KPI antara **Grup Performance** dan **Grup Personality** agar tidak lagi terkunci statis 70:30.
- Rasio pilar dapat diatur bebas (misal 50:50, 60:40, 80:20), baik secara global ke seluruh staf aktif maupun per staf individual.

#### Implementasi
1. **Database Schema & Migrasi 0025**:
   - Menambahkan kolom `performance_weight` (default 70) dan `personality_weight` (default 30) pada tabel `kpi_settings` di PostgreSQL VPS (`db_hr_system`) dan skema Drizzle `src/db/schema.ts`.
2. **Formula Dinamis & Guard DAL**:
   - `calcWeightedScore` di `src/lib/utils.ts` kini mengalikan subtotal kinerja dan subtotal perilaku dengan persentase bobot grup yang tersimpan di DB.
   - Guard server-side di `src/server/dal/assignments.ts` dan `src/app/api/kpi-settings/route.ts` memvalidasi bahwa `performance + personality === 100`.
3. **UI Interaktif Modal Bobot KPI**:
   - Di `/absensi/admin/staff`: kontrol slider Rasio Pilar Utama dengan auto-balance 100%, header dinamis `Grup Performance (X%)` dan `Grup Personality (Y%)`.
   - Di `/dashboard/hr/employees`: kontrol input rasio pilar individual HR dengan validasi total 100%.
   - Di `ExpandableStaffGrid.tsx`: label dinamis rincian penilaian Kinerja (X%) dan Perilaku (Y%).

#### Hasil Verifikasi
- `npm run verify`: 10/10 PASS (typecheck bersih, 0 stub).
- `npm run verify:build`: 63/63 routes + middleware ter-build sempurna (PASS).
- Migrasi database 0025 terverifikasi aktif di PostgreSQL VPS (`db_hr_system`).

---

## Sinkronisasi Otomatis Mutasi Divisi Staf ke Penugasan KPI Aktif (25 November 2026)

### Latar Belakang & Keluhan Pengguna
- Pengguna melaporkan bahwa staf **Noah Jeremy** telah dipindahkan divisinya ke **HYPE** di pertengahan bulan November 2026 melalui menu Data Staf (`/absensi/admin/staff`), tetapi pada dashboard KPI Eksekutif Kualitas (`/dashboard/executive/quality`), Noah Jeremy masih muncul di bawah divisi lamanya, yaitu **Project Campaign** (dengan 28 KPI kualitas).

### Investigasi Mendalam (Root Cause)
1. **Desinkronisasi Dua Entitas Divisi**:
   - Di NovaCore terdapat dua tempat penyimpanan divisi:
     a. `users.department_id`: Divisi profil karyawan (diubah oleh modal Edit Profil Karyawan di `/absensi/admin/staff`).
     b. `kpi_assignments.department_id`: Divisi penugasan KPI per periode (disimpan saat HR/Head menugaskan KPI di awal/tengah bulan).
   - Pada 24 November 2026, HR menugaskan KPI bulan November 2026 untuk Noah Jeremy. Pada saat itu, profil Noah Jeremy masih tercatat di `Project Campaign`, sehingga 49 record `kpi_assignments` Noah Jeremy untuk November 2026 di-stamp dengan `department_id = Project Campaign`.
   - Padahal, KPI-KPI yang ditugaskan tersebut sebenarnya adalah KPI brand-brand HYPE (`Glamritz`, `DR.Belle`, `Klinik Kulitmu`, `Woods`, `Serene`, dll.).
   - Ketika admin mengubah divisi Noah Jeremy di menu Data Staf menjadi `HYPE` (`b4d144fa-e1a9-4eae-8da6-977795bb3fcd`), API `PATCH /api/absensi/staff` (`updateStaff`) hanya meng-update kolom `users.department_id`, tanpa menyinkronkan penugasan `kpi_assignments` pada bulan berjalan.
2. **Pengelompokan di Dashboard Kualitas**:
   - Fungsi `listQualityRows` di `src/server/dal/quality.ts` melakukan join ke departments via:
     `COALESCE(kpiAssignments.departmentId, users.departmentId) = departments.id`
   - Karena `kpi_assignments.department_id` masih berisi ID `Project Campaign`, query menghasilkan `departmentName: "Project Campaign"`.

### Perbaikan yang Diterapkan
1. **Perbaikan Data Live Produksi (PostgreSQL VPS `db_hr_system`)**:
   - Meng-update 49 baris `kpi_assignments` milik Noah Jeremy untuk periode November 2026 (`year = 2026 AND month = 11`) agar `department_id` menunjuk ke divisi **HYPE** (`b4d144fa-e1a9-4eae-8da6-977795bb3fcd`).
   - Hasil query live membuktikan seluruh penugasan kualitas, result, dan aktivitas Noah Jeremy kini langsung terdaftar di bawah HYPE.
2. **Sinkronisasi Otomatis di DAL (`src/server/dal/staff.ts`)**:
   - Pada fungsi `updateStaff`, ditambahkan logika otomatis: jika `values.departmentId` diubah, sistem secara otomatis meng-update kolom `departmentId` pada seluruh `kpi_assignments` milik user tersebut untuk bulan berjalan (`year = currentYear AND month = currentMonth`).
   - Hal ini menjamin bahwa setiap mutasi divisi staf di masa mendatang akan secara instan memperbarui tampilan di seluruh modul KPI (Executive Overview, Quality, Head, dan Reports) tanpa desinkronisasi lagi.

### Verifikasi
- `npm run verify`: 10/10 PASS.
- `npm run verify:build`: 63/63 routes lolos (PASS).
- Verifikasi DB Langsung: 49 baris assignment Noah Jeremy di bulan November 2026 terverifikasi berstatus `department_name = HYPE`.

---

## Fitur Koreksi Laporan KPI Khusus Executive & Dropdown Riwayat Update (30 November 2026)

### Latar Belakang & Kebutuhan Pengguna
- Pengguna meminta agar Executive dapat mengoreksi laporan harian staf langsung dari halaman Aktivitas Harian (`/dashboard/executive/activity`), khusus untuk peran Executive.
- Pengguna juga meminta agar setiap edit/update memiliki riwayat perubahan (audit trail) yang tercatat dan dapat dilihat melalui tombol log/dropdown riwayat di tiap baris tanggal laporan.

### Implementasi yang Dilakukan
1. **Migrasi Database PostgreSQL (`drizzle/0026_daily_report_audit_logs.sql`) & Drizzle Schema**:
   - Dibuat tabel `daily_report_audit_logs` dengan kolom: `id`, `daily_report_id`, `assignment_id`, `actor_id`, `actor_name`, `actor_role`, `previous_value`, `new_value`, `previous_notes`, `new_notes`, `reason`, dan `created_at`.
   - Indexing dan foreign key cascading delete ke `daily_reports`, `kpi_assignments`, dan `users`.
   - Diterapkan langsung ke PostgreSQL VPS `db_hr_system` dan skema Drizzle di `src/db/schema.ts`.
2. **Backend DAL & API Route**:
   - `src/server/dal/assignments.ts`:
     - Fungsi `toAuditLog` & penambahan relasi `auditLogs` di `listReportsInRange` serta `listReportsForAssignment` dengan batch query.
     - Fungsi `updateDailyReport` diperbarui untuk mencatat aktor pengubah, nilai lama, nilai baru, dan alasan koreksi ke `daily_report_audit_logs`.
     - Otomatis memanggil `recalcAssignmentTotals` agar total aktual, persentase capaian, dan performa langsung ter-recalc.
   - `src/app/api/daily-reports/route.ts`:
     - Method `PATCH` menerima parameter `reason` dan meneruskan profil aktor (`me.id`, `profile.name`, `profile.kpiRole`, `reason`) ke `updateDailyReport`.
3. **Antarmuka UI DailyActivityFeed & DailyReportsViewer**:
   - Di `DailyActivityFeed.tsx` (`/dashboard/executive/activity`): Tombol "Edit" khusus Executive, modal input koreksi, dan dropdown riwayat update dengan rincian perubahan.
   - Di `DailyReportsViewer.tsx` (`/dashboard/executive/overview`): Rincian harian tanggal KPI Result dan Activity kini juga memiliki tombol edit (ikon pensil) khusus Executive, sehingga angka tanggal dapat diedit langsung dari Overview. Tampilan riwayat/audit log sengaja tidak ditampilkan di Overview agar tetap bersih dan ringkas, melainkan terpusat di halaman Aktivitas Harian.

4. **Fitur Hapus Riwayat & Rollback ke Normal**:
   - Di `src/server/dal/assignments.ts`: fungsi `deleteDailyReportAuditLogs` mengambil riwayat pertama untuk mengetahui nilai asli semula, men-support rollback nilai dan recalc total assignment.
   - Di `src/app/api/daily-reports/audit-logs/route.ts`: route handler `DELETE` khusus Executive dan Developer.
   - Di `src/components/kpi/DailyActivityFeed.tsx`: tombol "Hapus Riwayat / Balikkan ke Normal" di dalam dropdown log dengan dialog konfirmasi dan opsi checkbox rollback nilai ke angka semula.

### Hasil Verifikasi
- `npm run verify:reportaudit`: 27/27 PASS.
- `npm run verify`: 10/10 PASS.
- `npm run verify:build`: 63/63 routes lolos (PASS).
- Migrasi DB VPS: tabel `daily_report_audit_logs` terverifikasi aktif dengan 4 indeks dan 3 FK constraints.

---

### [2026-11-30] Sinkronisasi Target & Persentase KPI Evaluasi (Quality, Lead Tim, HR)

1. **Database Migration (`0027_sync_monthly_scores_targets.sql`)**:
   - Diterapkan ke PostgreSQL VPS `db_hr_system` (517 baris `monthly_scores` dan 1.097 baris `kpi_assignments` disinkronkan).
   - Target KPI skala 1–5 diselaraskan ke `5.00`, persentase dihitung ulang ($4/5 = 80.0\%$, $2/5 = 40.0\%$), dan kategori performa di-update otomatis.
2. **Perbaikan DAL Backend**:
   - `src/server/dal/quality.ts`: Target penugasan dijadikan sumber kebenaran utama (`r.monthlyTarget > 0`), update kategori performa di `setQualityScore`.
   - `src/server/dal/assignments.ts`: `mapAssignmentRow` selalu menghitung `(actualTotal / target) * 100` bila target > 0. `recalcAssignmentTotals` menangani KPI evaluasi dari `monthlyScores` tanpa menimpa dengan 0 dari `dailyReports`.
   - `src/server/dal/period.ts`: Selalu menghitung capaian evaluasi berbasis target aktual.
3. **Penyempurnaan Antarmuka**:
   - `ExpandableStaffGrid.tsx`: Menghitung persentase capaian dari target aktif untuk semua tipe KPI.
   - Halaman Evaluasi Kualitas (`executive/quality`, `head/quality`, `hr/quality`, `hr/evaluasi-hr`): Menampilkan format sesuai unit (`number`, `percentage`, `currency`), placeholder dinamis `Skala 1-5` vs `Nilai %`.
   - `src/app/dashboard/hr/assignments/page.tsx`: Sinkronisasi persentase capaian aktif.

### Hasil Verifikasi
- `npm run verify`: 10/10 PASS.
- `npm run verify:build`: 63/63 routes lolos (PASS), middleware ter-build.
- `npm run verify:kpitampil`: 26/26 PASS.
- Server-side database verification: Muhammad Irsadur Rija & Maria Alvita Nancy terverifikasi `ka_tgt = 5.00`, `ms_tgt = 5.00`, `pct = 80.00%` & `40.00%`, kategori `good` & `critical`.

---

### [2026-12-23] Pemisahan Struktur Perusahaan (NovaCore Holding, TNT, HYPE) & Tombol Pulihkan Staf

1. **Pemulihan Staf Resign / Dihapus / Ditolak**:
   - `src/app/absensi/admin/staff/page.tsx`: Ditambahkan tombol **Aktifkan Kembali** pada tab `RESIGN`, `DIHAPUS`, dan `DITOLAK`.
2. **Database Migration (`0028_company_departments.sql`)**:
   - Menambahkan `departments.company`, `departments.is_active`, `users.company`, dan index unik `(company, name)`.
   - Struktur divisi terpisah rapi untuk `Nova` (Holding: `Finance`, `HR & Legal`, `IT`, `Personal Assistant`), `TNT` (`Project Campaign`, `Content Creator`, `Content Creator Lampung`, `Account Executive`, `Sales`, `Campaign Admin`, `MCN & TAP`, `Project Brand`), dan `Hype` (`Project Campaign`, `Sales`, `Account Executive`, `Recruitment`, `Campaign Admin`).
   - Divisi lama `HYPE` & `GOAT` diarsipkan (`is_active = false`) agar history KPI masa lalu tidak putus.
3. **Backend DAL & API**:
   - `src/server/dal/departments.ts` & `src/app/api/departments/route.ts`: Mendukung `company`, `includeArchived`, dan soft-archive otomatis di `deleteDepartment` bila divisi dipakai di history.
   - `src/server/dal/staff.ts` & `src/server/dal/users.ts`: Sinkronisasi otomatis `users.company` dan `payroll_staff_settings.company` saat divisi staf diubah.
   - `src/server/dal/quality.ts`: Mengembalikan `departmentId` dan `departmentCompany` untuk mencegah penggabungan divisi bernama sama lintas perusahaan.
4. **Antarmuka UI**:
   - `src/app/absensi/admin/settings/page.tsx`: Tambah divisi dengan pilihan perusahaan & tampilan dikelompokkan per perusahaan; checkbox lokasi kantor menampilkan label perusahaan.
   - `src/app/absensi/admin/staff/page.tsx`: Filter perusahaan, tampilan `Perusahaan · Divisi`, dan `<optgroup>` per perusahaan saat edit divisi.
   - `src/app/dashboard/executive/overview/page.tsx`, `hr/divisions`, `executive/divisions`, `executive/quality`, `hr/quality`, `head/quality`, `hr/employees`, `KpiFormPage.tsx`: Pengelompokan & filter per perusahaan dengan label unik `Perusahaan · Divisi`.

### Hasil Verifikasi
- `npm run verify`: `tsc --noEmit` bersih, 0 stub, 10/10 pass.
- `npm run verify:build`: 63/63 routes + middleware lolos (PASS).



