# Product Requirements Document (PRD): CARE Enterprise Member Voice

| Atribut             | Nilai                                                                                                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status dokumen      | **Active product contract v1.1**                                                                                                                                       |
| Status implementasi | **Phase 0–12 complete; Manager Voice handover implemented locally; Phase 13 staging implementation locally complete, hosted acceptance in progress; Phase 14 pending** |
| Versi dokumen       | 1.1                                                                                                                                                                    |
| Tanggal             | 31 Agustus 2026                                                                                                                                                        |
| Product owner       | TMMIN                                                                                                                                                                  |
| Pengguna utama      | Member/karyawan, Manager/Department Head, Section Head, leadership, Union, dan CARE Admin                                                                              |
| Platform            | Workforce mobile-first PWA dan aplikasi Admin React terpisah, dengan satu backend/OpenAPI contract bersama                                                             |
| Source of truth     | Dokumen ini                                                                                                                                                            |

Dokumen ini adalah kontrak produk dan implementasi CARE v1. Kata **MUST/wajib**, **MUST NOT/dilarang**, **SHOULD/sebaiknya**, dan **MAY/dapat** bersifat normatif. Bila source code, prototype, fixture, atau asumsi implementasi berbeda dengan dokumen ini, perbedaan wajib diekskalasi dan source of truth terkait wajib diperbarui; implementer tidak boleh memilih perilaku secara diam-diam.

---

## 1. Ringkasan Eksekutif

CARE adalah aplikasi pelaporan suara member (_member voice_) untuk lingkungan enterprise manufacturing. CARE menyediakan jalur mobile yang aman dan dapat ditelusuri untuk menyampaikan temuan, keluhan, ide, informasi, atau apresiasi; mengklasifikasikan kategori dan severity melalui DeepSeek Chat Completions dengan function calling; memberi peringatan kelengkapan lokasi; meneruskan General Voice kepada Manager/Department Head atau Section Head dan Private Voice kepada Union; menyediakan chat verifikasi; serta mencatat penyelesaian, bukti, rating, feedback, dan reopen.

CARE memakai workforce PWA dan aplikasi Admin React yang terpisah, tetapi keduanya menggunakan satu backend dan generated OpenAPI client yang sama. Backend menjadi satu-satunya akses ke PostgreSQL dan media. Seluruh perubahan lifecycle disimpan sebagai timeline append-only dengan actor dan timestamp. General Voice memakai deterministic server routing dari organization master. Private Voice selalu masuk kepada Union Head dan dapat didelegasikan kepada Union 1 atau Union 2; identitas reporter kepada Union mengikuti consent immutable pada Voice, sedangkan CARE Admin memiliki read-only access ke content; identitas reporter Private hanya tampil bila reporter memilih menampilkannya (§50).

### 1.1 Amandemen Kategori General Voice Dinamis — 1 September 2026

Amandemen ini menggantikan seluruh referensi lama kepada empat enum kategori dan PIC global di dokumen ini. General Voice memakai katalog kategori database yang berversi, dapat dikelola Admin, dan memiliki stable key. Enam seed awal adalah `SAFETY`, `ENVIRONMENT`, `FACILITY` (nama **Fasilitas Umum**), `FACILITY_REPAIR`, `WORK_DIFFICULTY`, dan `WELFARE`. Admin dapat menambah kategori, mengubah nama/Definition/Examples dan route, serta archive/reactivate tanpa hard delete. Instruction, anti-prompt-injection, severity rubric, tool wrapper, dan output contract tetap immutable di kode; Definition dan Examples hanyalah structured context tambahan berbahasa Indonesia.

Setiap kategori memilih `FIXED_DEPARTMENT` atau `RELATED_REPORTER_DEPARTMENT`. Fixed department menunjuk exact composite organization unit dan memakai route aktif Department Head/default PIC unit tersebut. Related department berarti organization unit reporter. PIC efektif selalu diturunkan dari route department saat submit; perubahan berikutnya tidak memindahkan Voice historis. `GLOBAL_SPECIAL` dan remediation PIC global dipertahankan hanya untuk membaca histori/rollback satu release dan tidak digunakan Voice baru.

V1 memakai arsitektur monolitik single-VM per environment. Staging menyediakan workforce di `https://satucare.com` dan Admin di `https://admin-pad.satucare.com`; kedua production domain akan ditentukan kemudian. Keputusan v1 tidak menyediakan backup, point-in-time recovery, high availability, atau disaster recovery. Hal tersebut merupakan **Critical Accepted Risk**, bukan kemampuan yang boleh diklaim tersedia.

---

## 2. Latar Belakang dan Sumber Requirement

### 2.1 Masalah yang Diselesaikan

CARE menyelesaikan kebutuhan berikut:

- member memerlukan kanal pelaporan yang sederhana, mobile, dan dapat dipercaya;
- pelaporan harus memiliki status dan penanggung jawab yang jelas;
- voice perlu dirutekan secara konsisten tanpa bergantung pada pengetahuan struktur organisasi reporter;
- isu berisiko tinggi harus terlihat lebih awal dan diprioritaskan;
- proses tanya jawab, assignment, tindakan, penutupan, dan reopen harus dapat diaudit;
- Private Voice memerlukan jalur Union Head, conditional identity terhadap Union, dan Admin oversight yang diaudit;
- manajemen membutuhkan dashboard status dan severity sesuai scope kewenangannya.

### 2.2 Referensi yang Dianalisis

- Requirement CARE yang diberikan pada 24 Agustus 2026.
- Revisi product requirement dan workbook organisasi `CARE_ORG DATA_AUG.xlsx` yang dianalisis pada 25 Agustus 2026.
- `.agent/rules.md` pada repository CARE.
- `.agent/PRD.md`, workflow GitHub Actions, Compose, Caddy, dan deployment scripts pada repository `supplier-henkaten` sebagai referensi pola kontrak dan operasional.
- Dokumentasi resmi DeepSeek untuk Chat Completions, Thinking Mode, dan Tool Calls.

Referensi `supplier-henkaten` hanya menjadi pola. CARE wajib memakai nama service/path sendiri dan domain bisnis CARE. Workforce dan Admin merupakan dua frontend deployment terpisah yang berbagi backend dan contract package.

### 2.3 Referensi DeepSeek Chat Completions

- API contract: [Chat Completions API](https://api-docs.deepseek.com/api/create-chat-completion/), endpoint `POST /chat/completions`.
- SDK TypeScript/JavaScript: official `openai` package dengan `client.chat.completions.create(...)` terhadap DeepSeek base URL.
- Structured result memakai standard function calling dengan satu named tool yang dipaksa; strict Beta `/beta` tidak menjadi contract CARE.
- Non-thinking target mengirim `thinking: { type: "disabled" }` tanpa `reasoning_effort`; function arguments selalu di-parse dan divalidasi lagi dengan Zod sebelum digunakan.

Base URL, model, API key, lifecycle, pricing, dan kebijakan data dapat berubah. Base URL/model/key tidak mempunyai production default, wajib diberikan melalui runtime config, dan perubahan model/provider endpoint wajib melalui evaluation serta audit konfigurasi.

---

## 3. Visi, Tujuan, dan Non-Tujuan

### 3.1 Visi

Menyediakan kanal member voice yang aman, responsif, transparan, dan dapat dipertanggungjawabkan sehingga setiap laporan memperoleh rute, PIC, progres, dan penyelesaian yang jelas tanpa mengorbankan kebutuhan privasi.

### 3.2 Tujuan Produk v1

- Memungkinkan karyawan membuat dan memantau Voice dari perangkat mobile.
- Menyediakan Private Voice yang ditangani Union dengan consent tampil/sembunyikan identitas.
- Merutekan General Voice kepada Manager yang tepat secara deterministik.
- Menggunakan AI untuk rekomendasi kategori/severity dan advisory location review dengan fallback manual yang aman.
- Menyediakan lifecycle Open, Direspon, In Progress, Closed, serta reopen yang traceable.
- Menyediakan room chat dengan lampiran gambar untuk verifikasi.
- Menurunkan Manager/Department Head dan Section Head dari workbook authoritative serta memungkinkan Manager mendelegasikan Voice kepada kandidat Section Head yang sah.
- Mewajibkan bukti dan catatan ketika Voice ditutup.
- Mengumpulkan rating serta feedback per closure cycle.
- Menyediakan dashboard, notification center, dan best-effort Web Push.
- Menyediakan deployment staging dan production yang repeatable pada single VM per environment.

### 3.3 Non-Tujuan v1

CARE v1 bukan:

- feed sosial atau forum publik;
- sistem HRIS, payroll, atau attendance; CARE juga bukan sistem penilaian kinerja, tetapi angka Performa Responder dan Partisipasi Anggota (§18.8.6) boleh menjadi masukan penilaian kinerja dan wajib dapat ditelusuri ke event tercatat;
- pengganti incident response darurat atau emergency hotline;
- workflow multi-PIC paralel;
- aplikasi mobile native;
- platform dokumen umum;
- sistem offline-first;
- platform SSO/MFA;
- sistem backup, disaster recovery, atau high availability.

---

## 4. Terminologi

| Istilah             | Definisi                                                                                                                         |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Voice               | Laporan, ide, informasi, apresiasi, keluhan, atau temuan yang dibuat reporter.                                                   |
| Reporter            | User yang membuat Voice.                                                                                                         |
| General Voice       | Voice non-publik yang identitas reporternya terlihat oleh responder berizin dan dirutekan secara deterministik.                  |
| Private Voice       | Voice yang selalu dirutekan ke Union Head; identitas reporter kepada Union mengikuti consent per Voice.                          |
| Manager/Dept Head   | Istilah interchangeable untuk Department Head structural atau default/global PIC dengan capability Manager yang scoped.          |
| Route Owner         | Account yang dipilih deterministic server routing dan disnapshot pada Voice.                                                     |
| Handler/PIC         | Manager, Section Head, Union Head, atau Union Officer yang sedang menangani Voice.                                               |
| Default PIC         | Karyawan aktif yang ditunjuk Admin untuk department tanpa Department Head dan memperoleh scoped Manager capability.              |
| PIC Global          | Satu Department Head aktif yang menangani Safety, Environment, dan Facility untuk seluruh area.                                  |
| Union Head          | Route owner seluruh Private Voice dan actor yang dapat assign/reassign Union Officer.                                            |
| Union Officer       | Tepat dua akun, berlabel Union 1 dan Union 2, yang hanya menangani Private Voice yang ditugaskan.                                |
| Organization Unit   | Identitas komposit `Directorat + Division + Department`; nama department saja bukan identifier yang cukup.                       |
| Closure Cycle       | Satu siklus penutupan Voice; reopen memulai siklus berikutnya.                                                                   |
| AI Classification   | Snapshot DeepSeek function call yang memuat category nullable, severity, confidence, rationale, model, prompt, dan content hash. |
| Location Review     | Snapshot advisory AI mengenai kelengkapan lokasi, warning, dan maksimal tiga pertanyaan saran.                                   |
| Manual Fallback     | Klasifikasi yang dikonfirmasi reporter saat AI gagal, invalid, atau confidence rendah.                                           |
| Legacy Handler      | PIC dari master sebelumnya dengan akses terbatas hanya untuk Voice aktif/historis yang memang dimilikinya.                       |
| Timeline            | Urutan event bisnis Voice yang append-only.                                                                                      |
| Notification Center | Sumber notifikasi persisten dan authoritative di dalam aplikasi.                                                                 |

---

## 5. Scope, Kapasitas, dan Batas Sistem

### 5.1 Baseline Kapasitas v1

Acceptance baseline:

- maksimum 10.000 akun aktif;
- maksimum 50 authenticated concurrent users;
- maksimum 50.000 Voice tersimpan;
- lima area tetap;
- satu perusahaan/tenant pada v1;
- satu workforce PWA, satu Admin web, satu API, dan satu PostgreSQL per environment.

Limit tersebut adalah baseline pengujian, bukan license limit. Implementasi tidak boleh mengandalkan hard-coded array yang mencegah peningkatan kapasitas setelah review.

### 5.2 Area

`Area` memiliki tepat lima nilai:

- `KARAWANG_1` — Karawang 1;
- `KARAWANG_2` — Karawang 2;
- `KARAWANG_3` — Karawang 3;
- `SUNTER_1` — Sunter 1;
- `SUNTER_2` — Sunter 2.

Penambahan atau penggantian area setelah v1 memerlukan migration/configuration decision, bukan perubahan label bebas.

### 5.3 Retensi

- Voice, message, attachment, closure evidence, rating, notification record, dan audit disimpan tanpa batas waktu secara logis.
- Tidak ada purge otomatis untuk business record pada v1.
- Draft yang tidak pernah dikirim dapat dihapus otomatis setelah 30 hari tidak aktif, termasuk media draft yang tidak direferensikan.
- Deaktivasi akun/master data tidak menghapus history.
- Retensi tanpa batas tidak berarti durability terjamin karena v1 tidak memiliki backup.

---

## 6. Persona, Account Kind, Posisi, dan Capability

Authorization tidak memakai satu role workforce yang mutually exclusive. Session mengekspos `accountKind`, posisi struktural, capability list, serta safe overview/detail/action scope. Seluruh akun workforce memiliki capability Member. Posisi dan route assignment dapat menambahkan capability tanpa menghapus kemampuan Member.

### 6.1 CARE Admin

Tujuan:

- memprovision master data dan akun;
- menjaga konfigurasi routing valid;
- melakukan reset/deaktivasi akun workforce/Union;
- melakukan support dan audit.

> **v1 single Admin:** hanya satu kredensial CARE Admin yang dikelola via CLI/runtime secret. UI tidak membuat, mereset, atau menonaktifkan akun Admin; Admin hanya dapat mengganti password sendiri.

Kemampuan:

- upload/preview/confirm master organisasi `.xlsx` atau `.csv` dan melihat import history;
- menyelesaikan organization remediation, memilih default PIC/PIC global, dan mengelola tiga akun Union;
- melihat/mengelola employee, account, route mapping, dan effective organization snapshot;
- reset password ke credential sementara dan mencabut session;
- melihat seluruh General Voice;
- melihat seluruh General dan Private Voice secara read-only, termasuk profil reporter Private lengkap;
- melihat audit dan metadata operasional;
- menonaktifkan akun bila tidak memiliki constraint bisnis yang belum diselesaikan.

Larangan:

- akses Private Admin wajib diaudit dan tidak boleh diubah menjadi workflow action;
- tidak dapat mengubah hasil timeline historis;
- tidak dapat memberi rating atas nama reporter;
- tidak dapat menjadi PIC kecuali akun karyawan terpisah memiliki role responder yang sah.

### 6.2 Member

Kemampuan:

- membuat Private atau General Voice;
- melihat dashboard dan seluruh Voice miliknya;
- melihat detail, severity, status, timeline, PIC yang boleh ditampilkan, chat, dan hasil closure;
- membalas chat dan mengirim lampiran gambar;
- memberi rating/feedback dan memilih reopen sesuai aturan.

Member tidak dapat melihat Voice milik member lain.

### 6.3 Manager / Department Head

Department Head dan Manager merupakan istilah interchangeable. Department Head aktif otomatis memiliki Manager capability pada organization unit-nya. Karyawan aktif yang dipilih sebagai default PIC memperoleh Manager capability hanya untuk organization unit mapping tersebut. Satu PIC global wajib merupakan Department Head aktif dan memperoleh route scope Safety, Environment, dan Facility untuk seluruh area.

Manager dapat:

- melihat aggregate General Voice pada division-nya tanpa memperoleh identity/detail lintas department;
- melihat detail dan bertindak pada General Voice department sendiri atau route khusus yang dimilikinya;
- bertanya kepada reporter, proceed, assign/reassign Section Head, chat, atau close sesuai lifecycle;
- memilih Section Head department target untuk department/default route;
- untuk PIC global, memilih hanya Section Head department asal PIC global;
- membuat Voice sebagai reporter.

### 6.4 Section Head

Section Head selalu memiliki kemampuan Member dan statusnya diturunkan dari posisi `Section Head` pada organization snapshot aktif. Section Head:

- tidak dipromote/remove/transfer secara manual oleh Manager;
- hanya melihat/memproses Voice yang ditugaskan kepadanya;
- dapat bertanya kepada reporter, proceed, chat, dan close;
- tidak dapat assign Voice ke orang lain;
- dapat membuat Voice sebagai reporter.

### 6.5 Union Head dan Union Officer

Tiga akun Union non-workforce dikelola Admin terpisah dari workbook: tepat satu Union Head dan dua Union Officer (`Union 1`, `Union 2`). Ketiganya dapat melihat dashboard overview dan detail seluruh General Voice secara read-only.

- Union Head menjadi route owner seluruh Private Voice, dapat melihat dan bertindak pada seluruh Private, serta assign/reassign Union Officer sebelum `IN_PROGRESS`.
- Union Officer hanya melihat dan bertindak pada Private Voice yang ditugaskan kepadanya.
- Jika reporter memilih `Tampilkan nama = Ya`, Union melihat nama, no.reg, division, dan department; jika `Tidak`, dedicated Union response tidak memiliki identity field.
- Union dapat ask/chat, proceed, dan close pada Private sesuai ownership; Union tidak dapat melakukan action pada General.
- Union tidak memperoleh kemampuan membuat Voice pada v1.

### 6.6 Leadership Read-only

- Division Head, Deputy Division Head, dan Deputy Division Head Pjt. melihat aggregate seluruh General Voice tetapi hanya detail pada division sendiri.
- Director melihat aggregate dan detail seluruh General dan Private Voice secara read-only (§18.8.7). Identitas reporter Private mengikuti consent seperti Union, dan setiap akses Private diaudit.
- Leadership tidak dapat melakukan lifecycle action kecuali account tersebut juga memiliki explicit route capability yang berbeda dan action dilakukan dalam scope capability tersebut.

---

## 7. Matriks Permission

Legenda: `M` manage/mutate, `V` view, `O` operate workflow, `-` tidak memiliki akses.

| Capability                              | CARE Admin | Member | Manager/Dept Head | Section Head | Division/Deputy |   Director | Union Head | Union Officer |
| --------------------------------------- | ---------: | -----: | ----------------: | -----------: | --------------: | ---------: | ---------: | ------------: |
| XLSX/CSV import/remediation/Union admin |          M |      - |                 - |            - |               - |          - |          - |             - |
| Reset/deactivate account                |          M |      - |                 - |            - |               - |          - |          - |             - |
| Buat Voice                              |          - |      M |                 M |            M |               M |          M |          - |             - |
| Voice milik sendiri                     |          V |      M |                 M |            M |               M |          M |          - |             - |
| General overview                        |          V |    Own |          Division |     Assigned |             All |        All |        All |           All |
| General detail                          |          V |    Own |  Dept/route scope |     Assigned |    Own division |        All |        All |           All |
| General lifecycle action                |          - |      - |       Route scope |     Assigned |               - |          - |          - |             - |
| Private content                         |     V full |    Own |               Own |          Own |               - |      V All |        All |      Assigned |
| Private reporter identity               |     V full |    Own |               Own |          Own |               - | By consent | By consent |    By consent |
| Assign Section Head                     |          - |      - |                 M |            - |               - |          - |          - |             - |
| Assign Union Officer                    |          - |      - |                 - |            - |               - |          - |          M |             - |
| Private lifecycle action                |          - |      - |                 - |            - |               - |          - |        All |      Assigned |
| Rating/reopen                           |          - |    Own |               Own |          Own |             Own |        Own |          - |             - |
| System audit                            |          V |      - |   Scoped timeline |       Scoped |      Read scope | Read scope |     Scoped |        Scoped |

Authorization wajib ditegakkan di backend pada role, relationship, dan object level. Menyembunyikan tombol frontend bukan authorization.

---

## 8. Authentication dan Account Lifecycle

### 8.1 Employee Login

- Username karyawan adalah `no_reg` dan unik.
- Password awal sama dengan `no_reg`.
- Form login workforce memakai heading **“Silahkan login sesuai petunjuk.”**, field **No. Reg**, helper **“Masukkan No. Reg atau username Anda.”**, dan tombol **Lanjutkan**. Form menerima identifier teks, termasuk TM dan username Union.
- `POST /auth/login/start` memeriksa account kind, status, account flag, dan hash credential. Workforce aktif dengan credential default langsung mendapat sesi terbatas; workforce berpassword pribadi dan seluruh Union mendapat `PASSWORD_REQUIRED` tanpa sesi, lalu form Password dan **Lupa Password?** diperluas ke bawah. Selama tahap Password aktif, field No. Reg terkunci; kontrol **Ubah No. Reg** mengembalikannya ke kondisi dapat diedit dan memfokuskannya dalam gesture yang sama sehingga keyboard perangkat tetap muncul.
- Workforce default dapat mengganti password tanpa Password saat ini. Backend memverifikasi ulang status account dan sesi; sesi biasa serta Union tetap wajib menyertakan password saat ini. Tidak ada jalur atau opsi login Union terpisah.
- Login pertama menghasilkan restricted session `PASSWORD_CHANGE_REQUIRED`. Password wajib diganti sebelum aplikasi dapat dipakai; tidak ada opsi menunda (**Lain kali** dihapus, ADR-0066). Selama `UserAccount.passwordChangeRequired` bernilai `true`, setiap sesi akun tersebut diperlakukan restricted oleh guard API, termasuk sesi lama yang sebelumnya dibuka melalui defer, sehingga hanya endpoint session, CSRF, logout, dan change password yang dapat diakses.
- Password baru memiliki panjang 6–128 karakter, tidak memiliki syarat simbol/huruf/angka, dan tidak boleh sama dengan username atau password sementara.
- Helper workforce menggunakan copy **“Password minimal 6 karakter dan tidak boleh sama dengan No. Reg dan password sebelumnya”**; Union/Admin tetap memakai istilah username. Alert kegagalan tetap berada di halaman dan membedakan konfirmasi yang tidak sama, password saat ini yang tidak sesuai, reuse, rate limit/offline, dan kegagalan umum tanpa menampilkan pesan backend mentah.
- Password disimpan dengan Argon2id; plaintext tidak pernah disimpan atau dicatat.

### 8.2 Union Login

- Username ditentukan CARE Admin dan harus unik; dimasukkan pada field No. Reg di halaman login bersama. Union selalu melewati tahap Password sebelum sesi dibuat.
- Password awal sama dengan username dan wajib diganti saat login pertama.
- Setiap Union account adalah account individual; credential dan session tidak dibagi.
- Penggantian password hanya mencabut session lain milik account tersebut.

Halaman perubahan password workforce menyediakan Kembali ke Akun untuk sesi biasa, atau Kembali ke login melalui logout untuk sesi yang wajib mengganti password. Tidak ada pilihan menunda: setiap account kind wajib menyimpan password baru sebelum mengakses aplikasi, dan setiap route aplikasi diarahkan ke halaman ganti password sampai selesai.

### 8.3 CARE Admin Bootstrap

- v1 memiliki tepat satu akun CARE Admin yang dibuat melalui CLI/runtime secret; tidak ada Admin kedua dan tidak ada pembuatan akun Admin via UI.
- Bootstrap bersifat idempotent dan tidak mencetak password.
- Password bootstrap wajib minimal 12 karakter dan berbeda dari username; aturan enam karakter hanya berlaku bagi akun workforce/Union sesuai kontrak produk.
- UI Admin tidak menyediakan pembuatan, reset, atau penonaktifan akun Admin; halaman Accounts hanya mengelola workforce dan Union.
- Admin hanya dapat mengganti password sendiri via `/account` dan logout.

### 8.4 Reset dan Deaktivasi

- CARE Admin tetap dapat reset workforce/Union. Reset mandiri tambahan hanya untuk workforce aktif non-TM dengan Birth Date tersedia, melalui verifikasi No. Reg dan tanggal lahir pada `/forgot-password`.
- TM dan Union tidak dapat reset mandiri; UI menampilkan **“Reset Password belum tersedia untuk akun Anda.”** tanpa pemilih DOB maupun tombol reset. Pembatasan TM ditegakkan server walaupun DOB kemudian tersedia.
- Recovery memakai endpoint eligibility dan reset terpisah; reset selalu memeriksa ulang eligibility dan kecocokan DOB. Tidak ada nama atau tanggal lahir aktual pada respons publik.
- Reset mandiri mengembalikan credential default normalized, mencabut seluruh sesi/push, mencatat audit tersanitasi, dan tidak membuat sesi. UI kembali ke login dengan pesan **“Password anda sudah direset, silahkan login kembali.”**, mempertahankan No. Reg di state memori, dan memerlukan klik Lanjutkan kembali.
- Endpoint publik auth memakai origin validation, no-store, serta throttle IP/account; reset dibatasi 5 percobaan per akun dan 30 per IP per 15 menit. Credential mutation/session creation memakai account row lock. DOB bukan faktor kepemilikan; risiko akses No. Reg saja dan recovery berbasis data pribadi dicatat di ADR-0048.
- Reset karyawan/Manager/Section Head menetapkan password sementara ke `no_reg`; reset Union menetapkan ke username.
- Reset mencabut seluruh session dan mewajibkan change password berikutnya.
- Deaktivasi mencabut session dan memblokir login baru.
- Workforce yang hilang dari snapshot dinonaktifkan untuk capability baru. Bila masih menjadi handler aktif, account masuk state legacy-handler terbatas hingga Voice selesai lalu dinonaktifkan penuh.
- Union Head/Officer tidak dapat dinonaktifkan bila masih menjadi route owner/current handler Private aktif sampai remediation selesai.

### 8.5 Session Security

- Authentication memakai opaque server-side session dalam cookie `HttpOnly`, `Secure`, dan `SameSite=Lax`.
- Mutation dilindungi CSRF token yang terikat session.
- Session semua akun (workforce, CARE Admin, Division Admin) bersifat persisten: tetap masuk sampai user logout, sehingga push notification tetap aktif. Session hanya berakhir karena logout, reset/ganti password, account dinonaktifkan/diganti, atau tidak dipakai sama sekali selama `SESSION_INACTIVE_DAYS` (default 90 hari). Setiap pemakaian memperpanjang expiry server dan cookie (dalam langkah harian). Lihat ADR-0076.
- Gagal memeriksa session karena jaringan atau server (bukan 401) tidak dianggap logout: aplikasi menampilkan state "belum terhubung" dengan **Coba lagi**, bukan halaman login.
- Setiap tombol **Keluar** di aplikasi workforce menampilkan konfirmasi "Yakin keluar dari CARE?" yang menjelaskan bahwa notifikasi update Voice tidak akan masuk ke perangkat itu dan update bisa terlewat. **Batal** tidak melakukan apa pun.
- Login dan mutation sensitif memiliki IP/account throttling.
- Logout dan password reset menghapus push subscription association yang tidak lagi valid.

---

## 9. Master Data, XLSX/CSV Import, dan Remediation

### 9.1 Authoritative Organization File Contract

Admin mengunggah satu file authoritative berformat `.xlsx` atau UTF-8 `.csv`. XLSX memakai sheet bulanan `CARE_ORG DATA_[Bulan]` (misalnya `CARE_ORG DATA_SEP`); sheet lama `MFG + QD` tetap diterima, dan workbook harus memiliki tepat satu sheet tersebut. CSV tidak mempunyai kontrak sheet. Format bulanan HR:

```text
Noreg, Nama, Posisi (Struktural), Pers Area, Directorat, Division, Department, Section, Line, Tgl Lahir
```

Kolom dibaca berdasarkan nama, bukan urutan; huruf besar/kecil dan spasi berlebih diabaikan. Tujuh kolom wajib: Noreg, Nama, Posisi (Struktural), Directorat, Division, Department, Section. Kolom opsional: `Pers Area` (alias `Area`) bersama `Line` untuk routing bertingkat (§43), dan `Tgl Lahir` (alias `Birth Date`). Format lama tujuh, delapan, sembilan, atau sepuluh kolom tetap diterima.

Aturan:

- satu row merepresentasikan satu workforce account; `Noreg` diperlakukan sebagai text agar leading zero terjaga;
- Header wajib sesuai salah satu format yang didukung; kolom tambahan lainnya, header asing, row dengan jumlah kolom berbeda, XLSX malformed, atau CSV malformed ditolak. Section kosong tetap didukung; tidak dibuat Section sintetis.
- XLSX memakai plain string atau blank, kecuali Tgl Lahir yang juga menerima date cell Excel. Formula/rich-value dan numeric non-date ditolak. CSV mengikuti RFC-style quoting dan UTF-8 BOM. Tgl Lahir teks memakai `dd/mm/yyyy` (atau `YYYY-MM-DD`), valid sebagai kalender, dan disimpan sebagai nullable DATE tanpa pergeseran zona waktu. File tanpa kolom tanggal lahir mempertahankan DOB existing; file dengan kolom tersebut memperbarui DOB termasuk blank menjadi null.
- `Pers Area` menerima Head Office (disimpan tanpa area pabrik), Karawang 1–3, dan Sunter 1–2 (huruf besar/kecil, spasi, atau garis bawah tidak berpengaruh) atau kosong; nilai lain menolak file. `Line` adalah teks bebas; Line kosong berarti member tidak memiliki Group Leader. Format tanpa kedua kolom ini mengosongkan Area dan Line seluruh karyawan, dan preview menampilkan peringatan;
- `Noreg` unik setelah trim; password existing tidak berubah akibat import;
- organization unit memakai key komposit `Directorat + Division + Department`;
- posisi mentah disimpan, tetapi hanya `Group Leader`, `Section Head`, `Department Head`, `Division Head`, `Deputy Division Head`, `Deputy Division Head Pjt.`, dan `Director` memberi structural capability; `Group Leader` adalah ketua Line dan memberi capability `GROUP_LEADER`;
- nilai `Department = 14` tidak dianggap route General yang sah; user tersebut hanya dapat submit Private sampai source data berubah;
- Workbook September yang diperiksa berisi 7.418 anggota unik: 7.018 numerik dengan DOB dan 400 TM tanpa DOB/Section, semuanya tetap memakai role existing. Tanggal sumber tidak dikoreksi otomatis; preview menghitung tersedia/kosong/anomali usia di luar 15–80 tahun tanpa menampilkan DOB aktual. Perubahan DOB dihitung sebagai update.
- workbook Agustus baseline berisi 7.018 row, 38 Department Head, 250 Section Head, 4 Division Head, 8 Deputy/acting Division Head, 1 Director, dan 188 row dengan `Department = 14`;
- terdapat 12 department bernama tanpa Department Head dan membutuhkan default PIC mapping sebelum General Voice department tersebut dapat disubmit.

### 9.2 Monthly Authoritative Snapshot

- Upload pertama dilakukan CARE Admin setelah Admin bootstrap; upload berikutnya dilakukan paling sedikit setiap bulan oleh designated data owner.
- Snapshot baru membuat/update workforce dan derived capability, serta menonaktifkan account yang tidak lagi ada.
- Active session account yang dinonaktifkan dicabut, kecuali restricted legacy-handler session yang diperlukan untuk Voice aktif yang memang dimilikinya.
- Voice baru selalu memakai snapshot/routing aktif terbaru.
- Voice, route owner, current/previous handler, event actor, closure actor, dan PIC historis tidak pernah ditulis ulang akibat import.
- Setelah active legacy ownership habis, account dinonaktifkan penuh secara otomatis.

### 9.3 Route dan Account Remediation

Preview wajib menampilkan create/update/deactivate/unchanged, perubahan posisi/unit/Area/Line, ringkasan Area & Line (jumlah Group Leader, Section dengan lebih dari satu Section Head, Line dengan lebih dari satu atau tanpa Group Leader — advisory, tidak memblokir), missing Department Head, invalid default PIC atau category route, `Department = 14`, dan status tiga akun Union. Confirm memakai checksum, expected version, idempotency key, dan satu transaction.

Setelah confirm, Admin remediation queue menyediakan minimum action berikut:

- menunjuk karyawan aktif mana pun sebagai default PIC untuk organization unit bernama tanpa Department Head;
- memperbaiki fixed category target atau default PIC department ketika category route tidak sehat;
- mengelola katalog General Voice: nama, Definition, Examples terurut, route, status, dan revision history;
- membuat/memperbaiki tepat satu Union Head dan dua Union Officer;
- mengganti mapping yang invalid karena monthly snapshot dengan audit reason.

Setiap issue route wajib menampilkan nama department atau kategori yang terdampak. Penyelesaian default PIC meminta satu input **No. Reg**. Konfigurasi kategori memilih organization unit melalui pencarian server-side dengan exact division filter. Backend memvalidasi organization unit dan PIC efektif; Account ID tidak dipilih secara khusus per kategori.

Default PIC memperoleh Manager capability hanya pada unit target dan hanya dapat assign Section Head unit target. Assignment kategori selalu memakai Section Head unit route yang benar-benar dipakai. Mapping tidak memindahkan ownership Voice yang sudah disubmit.

### 9.4 Import Audit dan Raw File

- UI menampilkan error per sheet/row/field dan remediation per organization unit.
- `ImportBatch`, checksum, actor, summary, diff aman, issue, resolution, dan timestamp disimpan untuk audit.
- Raw upload disimpan sementara dengan akses terbatas dan dihapus setelah finalization/expiry; raw production PII tidak menjadi fixture Git.
- Import dapat selesai dengan remediation issue, tetapi General/Private submit yang route prerequisite-nya belum lengkap ditolak tanpa kehilangan draft.

---

## 10. Section Head Derivation dan Assignment

- Section Head capability hanya berasal dari posisi `Section Head` pada snapshot aktif; tidak ada promote/transfer/remove oleh Manager.
- Kandidat assignment bersifat server-side dan scoped: department route/default PIC memakai Section Head unit target, sedangkan PIC global memakai Section Head department asal PIC global.
- Perubahan posisi pada snapshot baru menghentikan kandidat baru, tetapi active assignment lama tetap mempunyai legacy-handler access sampai Voice selesai atau direassign secara sah.
- Assign/reassign tetap diaudit, memakai expected version/idempotency, dan tidak menulis ulang assignment history.

---

## 11. Information Architecture dan Navigation

Workforce PWA dan Admin web memakai navigation serta host authorization yang berbeda. Workforce PWA tetap capability-aware untuk seluruh workforce/leadership/Union account.

### 11.1 Member

- Mobile: Beranda, Buat, Voice Saya, dan Lainnya. Lainnya membuka bottom sheet
  berisi Notifikasi dan Akun.
- Desktop: Beranda, Buat, Voice Saya, Notifikasi, dan Akun ditampilkan langsung
  pada sidebar.
- URL kompatibel `/history` dipertahankan untuk Voice Saya.

### 11.2 Manager

- Mobile: Beranda, Voice Member, Buat, Voice Saya, dan Lainnya.
- Desktop: Beranda, Voice Member, Buat, Voice Saya, Notifikasi, dan Akun.

### 11.3 Section Head

- Mengikuti navigasi Manager; scope Voice Member tetap assigned-only dan
  server-authoritative.

### 11.3.1 Division/Deputy dan Director

- Mengikuti navigasi Manager, termasuk Voice Member dan Voice Saya.
- Voice Member bersifat read-only sesuai detail scope hierarchy masing-masing.

### 11.4 Union

- Beranda/General overview read-only;
- Private Voice;
- Assignment untuk Union Head;
- Notifikasi;
- Akun.

### 11.5 CARE Admin

Menu Admin dikelompokkan dalam lima bagian berjudul (update 8 November 2026, ADR-0082, §46):

- **Ringkasan:** Overview (Voice bulan ini, Perlu tindakan, Akun workforce aktif, status sistem);
- **Voice:** Voice Explorer (tab Semua Voice dengan Ringkasan Voice · Handover Admin · Koreksi Kategori; badge jumlah handover menunggu), Voice Migrasi;
- **Akun & Akses:** Akun (dengan Ringkasan Akun), Akun Komite, Admin Divisi;
- **Konfigurasi:** Data Organisasi, Route & Kategori, Pengaturan Sistem (tab Kalender & Eskalasi · Jawaban Cepat (§45) · Panduan);
- **Sistem:** Audit, Status Sistem;
- Akun Saya dan Keluar di kaki sidebar.

URL lama halaman yang kini menjadi tab dialihkan ke tab tersebut (`/handovers`, `/category-corrections`, `/escalation`, `/quick-replies`, `/guides`); route lain tidak berubah. Halaman yang berisi beberapa pekerjaan terpisah memakai tab (`?tab=`, tab di dalam tab memakai `?section=`).

Workforce mobile memakai bottom navigation untuk primary journeys dan sidebar/topbar pada desktop. Admin app memakai desktop-only sidebar dengan hard gate ≥1280 px, bukan PWA/offline surface. Di bawah gate, protected tree tidak di-mount dan tidak melakukan fetch. Kedua frontend tetap bergantung pada backend authorization.

### 11.6 Panduan (update 29 Oktober 2026, ADR-0075)

- CARE Admin mengelola panduan di menu **Panduan** (`/guides`, hanya `CARE_ADMIN`). Ada dua jenis: **PDF** (upload, maksimal 20 MB) dan **Video** (link `https://` YouTube/Google Drive/SharePoint, tidak diupload ke CARE). Setiap panduan diberi judul dan centang **Member** dan/atau **Responder**. Admin dapat mengubah judul/target, mengganti file PDF atau link video, mengatur urutan, dan menghapus. Setiap perubahan langsung berlaku untuk semua akun dan tercatat di audit (`GUIDE_*`).
- Halaman workforce `/panduan` menampilkan panduan sesuai capability akun dalam dua kelompok, **Dokumen** lalu **Video**, masing-masing mengikuti urutan Admin; kelompok kosong disembunyikan. Video ditandai ikon play dan sumbernya ("Video · YouTube"), dibuka di tab baru pada host video. PDF dibuka di pembaca dalam CARE (`/panduan/:id`, pdf.js, file PDF asli tanpa konversi ke gambar): bar biru dengan **Kembali ke Panduan**, pencarian teks dengan sorotan, dan **Unduh PDF** (file asli, nama file upload); baris alat dengan navigasi halaman (‹ ›, kotak nomor halaman "N / total") dan zoom 50–300 % yang merender ulang halaman tetap tajam; halaman pertama tampil lebih dulu melalui unduhan bertahap (Range). File PDF hanya bisa dibaca akun yang login dan termasuk target panduan tersebut (CARE Admin membaca semua); selain itu 401/404. Pembaca memakai pdf.js 6 (legacy build) sehingga warna PDF di Safari/iPhone sama dengan file aslinya (termasuk efek glow dengan soft mask). Browser lama tanpa dukungan pdf.js mendapat tombol **Unduh PDF**. Target Member = `MEMBER`; target Responder = Group Leader, Section Head, Manager, Division Leadership, Director, Komite/Union Officer. Komite hanya melihat panduan Responder. Tanpa panduan, halaman menampilkan "Belum ada panduan".
- Akses: ikon buku di hero Home di samping lonceng notifikasi (semua role), baris **Panduan** di Pengaturan, dan item **Panduan** di sidebar desktop. Dock mobile tidak berubah.
- Akses video mengikuti pengaturan berbagi di host (YouTube _unlisted_, izin Drive/SharePoint), bukan login CARE.
- File PDF disimpan apa adanya (byte-identik dengan upload) di `MEDIA_ROOT/guides` dan dibaca melalui `/api/v1/guides/{id}/file`. Endpoint ini butuh sesi login dan hanya melayani akun yang termasuk target panduan (CARE Admin membaca semua); tanpa sesi 401, di luar target, video, atau id tidak dikenal 404. `?download=1` mengirim file sebagai lampiran dengan nama file upload; respons `private, no-store`. Panduan tidak bisa ditautkan sebelum login. Panduan tetap tidak boleh memuat data pribadi atau isi Voice, karena akun yang berhak dapat mengunduh dan membagikannya.

---

## 12. Create Voice dan Preview

### 12.1 Form Input Voice

Langkah pertama wajib menampilkan dua pilihan eksplisit: **Private Voice** atau **General Voice**. Setelah pilihan dibuat, form menampilkan field berikut.

- Intro langkah pertama memakai **“Pilih kategori yang tepat untuk suara Anda.”**
- General Voice memakai keterangan **“Voice berkaitan dengan hal umum, bukan sesuatu yang perlu dirahasiakan”**.
- Private Voice memakai keterangan **“Hal pribadi/sensitif/berhubungan dengan orang lain (Anonim).”**

Field wajib:

- Area Temuan: satu dari lima `Area`;
- Detail Lokasi: text 1–200 karakter;
- Judul Voice: text 1–150 karakter;
- Detail Voice: text 1–5.000 karakter;
- Visibility: `PRIVATE` atau `GENERAL`, berasal dari pilihan langkah pertama;
- `Tampilkan nama`: `YA` atau `TIDAK`, wajib hanya untuk Private dan tidak boleh dikirim untuk General.

Detail Lokasi memakai placeholder **“Contoh: Welding 2, Toilet Selatan”** dan kelompok input judul/detail/foto memakai heading **“Isi Voice”**.

Private Voice juga memiliki checkbox kesediaan komunikasi pribadi di bawah pilihan identitas:
**“Untuk menghindari fitnah, jika diperlukan saya bersedia diajak komunikasi lebih lanjut secara pribadi oleh Team CARE dengan tetap menjaga kerahasiaan identitas saya.”**
Checkbox awalnya tidak dicentang. Sejak 8 September 2026, analisis Private
wajib menyelesaikan seluruh checklist privasi terlebih dahulu: pilihan
`Tampilkan nama` dan checkbox kesediaan komunikasi harus terisi sebelum tombol
**Simpan & Analisis** aktif (helper eksplisit menyebut kekurangannya). Submit
tetap wajib memiliki `privateContactConsent=true`.
Consent ini terpisah dari `showReporterIdentity` dan tidak memberi akses identitas tambahan kepada Union. Peralihan ke General menghapus kedua pilihan Private.
Voice menyimpan snapshot immutable consent, waktu pencatatan server saat submit, dan versi pernyataan `v1`; Voice historis tetap `null`, tanpa backfill persetujuan.

Lampiran foto bersifat opsional. Form buat/edit Voice menampilkan satu blok
guidance di bawah picker (tidak di samping thumbnail) dengan dua baris bergaya
identik berikon `(i)`: pertama **“JPG, PNG, atau WebP · maksimum 10 MB per
file.”**, kedua **“Foto harap mengikuti aturan ATSG ya teman-teman.”**

Batas lampiran:

- maksimum lima file;
- maksimum 10 MB per file;
- JPEG, PNG, atau WebP;
- dapat memilih file atau memakai camera capture yang didukung browser.

Di perangkat sentuh, setiap tombol tambah foto (Buat/Edit Voice, chat, bukti
penyelesaian) membuka sheet **Tambah foto** dengan dua pilihan: **Ambil foto**
(input `capture="environment"`, satu foto langsung dari kamera belakang) dan
**Pilih dari galeri** (input multi-file yang sama seperti sebelumnya). Ini
diperlukan karena Chrome Android 14+ membuka photo picker sistem tanpa opsi
kamera untuk input khusus gambar. Perangkat mouse/desktop langsung membuka
dialog file. Batas format, jumlah, ukuran, dan validasi server tidak berubah
(ADR-0077).

Detail Lokasi menjalankan location review otomatis setelah debounce/on-blur ketika nilai memenuhi minimum length. Review di-cache berdasarkan content hash. Hasil `INCOMPLETE` menampilkan warning dan maksimal tiga pertanyaan saran di bawah field; pertanyaan tersebut adalah guidance, bukan field/action wajib. Kegagalan review menampilkan degraded state tetapi tidak memblokir form.

Button **Selesai** menyimpan/update `VoiceDraft`, memvalidasi media, lalu meminta AI classification. Private meminta severity saja; General meminta category dan severity. Button tidak mengirim Voice kepada responder.

Pada detail dan percakapan, audience General responder melihat nama snapshot pelapor, sedangkan reporter sendiri melihat PIC. Pada detail, nama pelapor membuka **Profil pelapor** (No. Reg, Divisi, Departemen, Section, Line; §47). Identitas Private tetap mengikuti consent/alias yang disaring server, termasuk pada detail Closed.

### 12.2 Preview Voice

Preview menampilkan:

- Area;
- route tujuan (`PIC Terkait` untuk setiap General Voice dengan route siap;
  `Akan ditentukan` ketika route belum siap; `Komite` untuk Private sebagai
  label aman yang tidak membocorkan akun Union);
- Detail Lokasi;
- Judul;
- Detail Voice;
- thumbnails lampiran;
- Severity Low/Medium/High/Critical;
- Private/General;
- kategori routing untuk General;
- pilihan tampil/sembunyikan identitas dan status kesediaan komunikasi pribadi untuk Private;
- hasil location review dan warning terbaru;
- status kelengkapan lokasi; sumber klasifikasi AI/Manual Fallback tidak ditampilkan pada kartu konfirmasi;
- lokasi kejadian (shop) untuk kategori berbasis pemilik lokasi (§14.5): kartu **Konfirmasi lokasi kejadian** bila shop belum pasti, atau baris **Lokasi kejadian** yang dapat diubah bila shop sudah terdeteksi.

Hasil AI confidence tinggi bersifat read-only. Reporter dapat memilih **Kembali** untuk mengubah input; perubahan area, detail lokasi, judul, detail, visibility, consent identity, atau organization master reporter membatalkan snapshot yang content hash-nya terpengaruh dan mewajibkan review/klasifikasi ulang.

Jika snapshot location review terbaru adalah `INCOMPLETE`, lanjut/submit wajib meminta konfirmasi eksplisit: **“Detail lokasi Anda belum lengkap, dan Voice berpotensi tidak ditangani dengan baik.”** Konfirmasi adalah acknowledgment advisory, bukan perubahan input wajib.

### 12.3 Submit

Button **Kirim Voice**:

1. memvalidasi draft ownership/version secara atomik dan kesediaan komunikasi pribadi pada Private;
2. memvalidasi classification masih cocok dengan content hash;
3. memvalidasi location-review acknowledgment bila snapshot terbaru `INCOMPLETE`;
4. memvalidasi route owner masih aktif/eligible dan unik, termasuk konfirmasi shop yang wajib bila lokasi kejadian ambigu (§14.5);
5. membuat Voice, immutable organization/identity/classification/location snapshots, attachment link, route owner, event `SUBMITTED`, dan notification dalam satu transaction;
6. mengubah status menjadi `OPEN`;
7. menampilkan halaman konfirmasi **Terima kasih** tanpa app chrome. Halaman ini
   bersifat sementara setelah submit; CTA **Lihat riwayat Voice** menuju Voice
   Saya (`/history`) dan CTA **Ke dashboard** menuju dashboard capability-aware
   (`/`). Refresh atau direct access ke route konfirmasi dialihkan ke Riwayat.

Jika route prerequisite tidak tersedia/valid—termasuk General reporter dengan `Department = 14`, missing Department Head/default PIC, missing PIC global, atau Union account set tidak lengkap—submission ditolak dengan error yang dapat diperbaiki, draft dan media tetap tersimpan, dan tidak ada Voice parsial.

### 12.4 Voice Identifier

- Internal ID memakai UUID.
- UI menampilkan ID immutable `CARE-YYYYMM-######` yang dibuat server dengan sequence concurrency-safe.
- ID tidak boleh membawa department, area, atau penanda Private.

---

## 13. AI Classification, Severity, dan Location Review

### 13.1 Model Contract

- Protocol: OpenAI-compatible Chat Completions API, endpoint `/chat/completions`, untuk DeepSeek maupun local Ling.
- SDK: official `openai` JavaScript/TypeScript package dengan `chat.completions.create`.
- Base URL, model, API key, reasoning effort, dan confidence threshold memakai singleton Admin override bila tersedia dan environment sebagai bootstrap/fallback. Perubahan Admin aktif untuk request berikutnya tanpa restart; timeout tetap env-only.
- Admin override menyimpan API key dengan AES-256-GCM menggunakan `OPENAI_CONFIG_ENCRYPTION_KEY`, optimistic version, actor, dan waktu update. Kegagalan dekripsi fail-closed dan tidak boleh fallback diam-diam ke key environment.
- Reasoning effort kosong berarti provider-native default. `none` wajib eksplisit untuk DeepSeek non-thinking; local Ling kosong memakai thinking dengan `enable_thinking=true`, sedangkan `none` mengirim `enable_thinking=false`.
- Authentication menggunakan server-only API key. API key/ciphertext tidak boleh masuk repository, dokumentasi, log, response, audit, readiness, metric, OpenAPI example, atau client bundle.
- Request memakai dua messages dan tepat satu named function. Ling memakai `chat_template_kwargs.enable_thinking`, sampling `temperature=1.0`, `top_p=0.95`, `top_k=20`, serta cap 8.192 generated token pada app. Named `tool_choice` dipaksa untuk Ling dan DeepSeek non-thinking; DeepSeek thinking mengharuskan `tool_choice` dihilangkan sesuai API provider, tetapi response tetap fail-closed kecuali menghasilkan tepat satu call dengan nama yang diharapkan. Standard function arguments wajib melalui JSON parse, exact tool-name/count checks, dan Zod validation lokal.
- Classification system prompt bersifat code-owned immutable (saat ini `care-classification-v1.7`) dan menanamkan pertahanan prompt-injection, panduan pemilihan satu primary category paling dominan beserta batas antar kategori, rubrik severity §13.4 beserta contoh per level, kalibrasi confidence terhadap threshold fallback, dan kontrak tool call. Definition dan Examples kategori tetap structured context dinamis dari katalog database. Versi `v1.6` memperjelas enam Definition kategori bawaan; `v1.7` hanya memperkuat rubric severity agar kondisi aktif, near miss, skala, keberulangan, dan dampak konkret tidak under-classified. Category guidance, Definition, Examples, confidence, schema, dan provider settings tidak berubah pada `v1.7`. Setiap perubahan konten prompt atau structured classification context wajib menaikkan versi prompt.
- Output LLM classification hanya memuat `category`, `severity`, dan `confidence`; `rationaleCode` tidak diminta dalam prompt maupun function schema agar model tidak menghasilkan klasifikasi alasan tambahan. Kolom snapshot historis tetap dipertahankan untuk kompatibilitas dan snapshot AI baru mengisinya dengan penanda internal `NOT_REQUESTED`.

Structured response minimum:

```ts
interface VoiceClassificationResult {
  category: 'SAFETY' | 'ENVIRONMENT' | 'FACILITY' | 'WORK_DIFFICULTY' | null;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidence: number; // 0..1
}

interface LocationReviewResult {
  completeness: 'COMPLETE' | 'INCOMPLETE' | 'UNKNOWN';
  warning: string | null;
  questions: string[]; // 0..3 advisory questions
  // Hanya diminta bila area memiliki shop aktif (General draft):
  shopId?: string | null; // id dari shopContext, bukan PIC/account
  shopConfidence?: number; // 0..1
}
```

Untuk Private Voice, schema mewajibkan `category=null`; AI menentukan severity dan location review tetapi tidak menentukan route. Backend selalu menentukan route Private ke Union Head.

### 13.2 Input Minimization

Payload AI hanya boleh memuat:

- area;
- detail lokasi;
- organization unit reporter yang telah diminimalkan bila diperlukan klasifikasi General;
- judul;
- detail teks;
- prompt/rubric versi aktif.

Dedicated location review hanya mengirim area, detail lokasi, dan—untuk General draft—`shopContext` berisi id, nama department, dan alias shop aktif pada area tersebut (data konfigurasi, bukan data personal). Payload dilarang memuat nama, no.reg, account ID, Voice ID, IP, foto, filename, metadata perangkat, chat, atau identifier lain. Logging tidak boleh menyimpan prompt lengkap; log hanya metadata request yang disanitasi.

### 13.3 Routing Classification

> **Amandemen 5 November 2026 (ADR-0078, `care-classification-v1.9`).** Lokasi
> kejadian menjadi batas utama antara kategori PGA-SHE dan struktural.
> Environment diarsipkan; Voice lama tetap menyimpan snapshot kategorinya.

Lima Definition bawaan aktif memakai domain penanganan dan lokasi kejadian sebagai batas:

- `SAFETY` (PGA-SHE): hazard keselamatan di fasilitas umum, office, atau area bersama di luar shop, termasuk emergency readiness dan api/asap di lokasi tersebut apa pun sumbernya;
- `FACILITY` (Fasilitas Umum, PGA-SHE): ketersediaan, kapasitas, **kebersihan**, kualitas layanan, jadwal, akses, atau aturan fasilitas bersama dan office yang secara fisik masih berfungsi, di luar shop;
- `FACILITY_REPAIR` (SPFM): kerusakan fisik gedung, office, utility, sanitasi, penerangan, AC, dan instalasi listrik gedung/office/fasilitas bersama, termasuk lampu, bangunan, dan AC ruangan di gedung shop; kelistrikan machine/production equipment tidak termasuk; api atau asap mengikuti lokasi (Safety atau Kesulitan Kerja);
- `WORK_DIFFICULTY` (Fasilitas Kerja / Kesulitan Kerja, struktural): hambatan machine/equipment (termasuk kelistrikannya), tools, workstation, material handling, manpower, approval, SOP, workflow, sistem IT, ergonomi, dan sumber daya operasional; untuk kejadian di dalam shop juga safety, api/asap, kondisi lingkungan kerja (bising, panas proses, ventilasi, chemical, debu, emisi, tumpahan), serta kebersihan/5S shop;
- `WELFARE` (Kesejahteraan): training/skill/career, job rotation, benefit/kompensasi/reimbursement, dan employee support;
- `ENVIRONMENT`: **diarsipkan**. Kebersihan area umum pindah ke Fasilitas Umum; kondisi lingkungan di shop pindah ke Kesulitan Kerja. Admin dapat mengaktifkannya kembali dari katalog.

Harassment, bullying, discrimination, intimidasi, dan retaliation tidak memakai
kategori General: Voice seperti itu wajib dikirim sebagai Private Voice (§43.5,
Saran Private Voice). Klasifikasi General membaca area, detail lokasi, judul, dan
detail agar dapat membedakan shop, office, dan area umum; perubahan detail lokasi
memicu klasifikasi ulang.

Severity merepresentasikan dampak dan urgensi secara terpisah; dampak HIGH atau
CRITICAL tidak dengan sendirinya mengganti category akar masalah. Examples tetap
referensi pendukung dan Definition menjadi batas utama bila sebuah contoh dapat
dibaca lintas kategori.

Tidak ada urutan priority category tetap. Jika isi mencakup beberapa kategori, AI memilih satu primary category yang paling dominan berdasarkan konteks. Confidence rendah atau ambiguity mengaktifkan Manual Fallback; server tidak membuat priority rule tersembunyi.

AI tidak memilih user/PIC ID. Backend memetakan category kepada master data secara deterministik.

### 13.4 Severity Rubric

Severity dinilai terpisah dari category berdasarkan dampak terberat yang konkret,
urgensi, skala, keberulangan, dan kondisi atau paparan yang masih berlangsung.
Ketiadaan cedera yang sudah terjadi tidak menurunkan near miss atau kondisi aktif
dengan konsekuensi serius yang kredibel. Kata risiko saja tidak cukup untuk
menaikkan level. Kekurangan fakta menurunkan confidence, bukan otomatis severity.

| Severity | Meaning                                                                                                                               | Contoh                                                                                                                                                                                           |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Low      | Usulan, informasi, apresiasi, atau ketidaknyamanan minor tanpa dampak material yang sedang terjadi                                    | Ide label/warna, variasi menu, retak kosmetik stabil, perbaikan kenyamanan kecil                                                                                                                 |
| Medium   | Masalah nyata tetapi terbatas/terkendali; tidak ada bahaya langsung atau gangguan besar dan workaround cukup                          | Sebagian lampu mati tetapi area layak, alat kecil rusak dengan backup, SOP kurang jelas, delay kecil berulang, antrean fasilitas                                                                 |
| High     | Dampak signifikan atau risiko serius kredibel yang perlu segera ditangani tetapi belum berupa emergency aktif                         | Pekerjaan berbahaya tanpa APD wajib, paparan menimbulkan gejala, kondisi unsafe berulang, layanan penting tidak tersedia bagi banyak orang, gangguan equipment/manpower dan people impact serius |
| Critical | Emergency aktif/berkembang, potensi langsung cedera berat, serious people/compliance issue, atau dampak besar yang sedang berlangsung | Api/asap/panel panas, severe near miss, unsafe machine aktif, tumpahan besar ke drainase, total line stop/customer risk segera, harassment/discrimination dengan ancaman atau retaliation        |

Severity adalah prioritas penanganan, bukan diagnosis hukum atau pengganti emergency response. UI Critical wajib menyarankan reporter menghubungi jalur darurat lokal bila terdapat bahaya langsung; CARE tetap menerima Voice jika reporter melanjutkan. Rubrik ini, termasuk contoh per level, tertanam dalam classification system prompt yang code-owned; perubahan konten prompt wajib menaikkan versi prompt.

### 13.5 Confidence dan Fallback

- Default confidence threshold adalah `0.75` dan configurable per environment.
- Satu retry diperbolehkan untuk transient error dengan timeout default dan maksimum 90 detik per attempt.
- Timeout, exhausted retry, refusal/incomplete response, invalid JSON/schema, empty response, atau confidence di bawah threshold mengaktifkan Manual Fallback.
- Manual Fallback General mewajibkan reporter memilih category dan severity; Private hanya memilih severity.
- Seluruh UI workforce menampilkan `ENVIRONMENT` sebagai **Lingkungan** dan
  `FACILITY_REPAIR` sebagai **Perbaikan Fasilitas** berdasarkan stable key,
  termasuk ketika katalog atau historical snapshot masih menyimpan nama Inggris.
  Admin tetap melihat nama katalog sebenarnya dan custom category tetap memakai
  nama dinamis dari katalog.
- Pada Manual Fallback, bantuan Low memakai **“Tidak mendesak, tanpa dampak
  langsung pada produksi.”** dan High memakai **“Dampak signifikan pada KPI
  (S,Q,P,C,HR).”** Perubahan ini hanya presentation copy; rubric dan prompt AI
  §13.4 tidak berubah.
- Location review failure menghasilkan `UNKNOWN`/degraded state dan tidak memblokir form atau submit.
- Pilihan manual, alasan fallback, model, dan error class yang aman disimpan dalam classification audit.
- AI success tidak dapat diedit reporter; reporter harus kembali mengubah isi dan menjalankan klasifikasi ulang.

### 13.6 Classification Snapshot dan Monitoring

Setiap submission menyimpan:

- base URL identifier yang disanitasi dan model ID;
- prompt/rubric version;
- category/severity/confidence;
- source `AI` atau `MANUAL_FALLBACK`;
- response ID bila tersedia tanpa menyimpan response body mentah;
- content hash;
- latency, token usage bila tersedia, dan timestamp;
- sanitized fallback/error code.

Location review menyimpan completeness, warning, pertanyaan, content hash, model/prompt version, latency, timestamp, dan sanitized fallback code. Raw chain-of-thought tidak diminta atau disimpan. Model/base URL upgrade memerlukan deterministic fixtures, live non-sensitive Chat Completions function-call smoke test, dan audit perubahan config.

### 13.7 Koreksi kategori dari handover (5 November 2026, ADR-0080)

AI tidak dilatih ulang; AI belajar dari Definition dan Examples katalog yang
dibaca setiap klasifikasi. Perubahan Definition/Examples oleh Admin berlaku pada
analisis berikutnya tanpa deploy.

- **Sumber koreksi:** General Voice yang kategori saat ini berbeda dari kategori
  saat submit (handover Manager atau Handover Admin). Voice migrasi tidak ikut.
  Handover ke department lain dengan kategori sama bukan koreksi kategori.
- **Halaman Admin "Koreksi Kategori"** (hanya CARE Admin, tidak untuk Admin
  Divisi): kartu per Voice dengan judul, detail, lokasi, kategori awal →
  tujuan, dan alasan handover; identitas pelapor tidak ditampilkan. Maksimal 50
  terbaru beserta total.
- **Jadikan contoh:** teks contoh (default judul Voice, dapat disunting agar
  tidak memuat nama orang) ditambahkan ke Examples kategori tujuan sebagai
  revisi katalog baru dan diaudit. Contoh yang sama tidak ditambahkan dua kali;
  batas 50 Examples per kategori tetap berlaku (`CATEGORY_EXAMPLES_FULL`).
- **Abaikan:** dicatat tanpa mengubah katalog, untuk handover yang bukan
  kesalahan kategori.
- Satu keputusan per Voice per kategori tujuan. Voice yang pindah lagi setelah
  daftar dimuat ditolak dengan `CATEGORY_CORRECTION_CHANGED`; kategori tujuan
  custom atau arsip hanya dapat diabaikan.
- API: `GET /api/v1/admin/category-corrections`,
  `POST …/:voiceId/accept` (`example`, `expectedCategoryKey`),
  `POST …/:voiceId/dismiss` (`expectedCategoryKey`), dengan Idempotency-Key.

---

## 14. Routing dan Ownership

### 14.1 Private Voice

> **Amandemen 14 Oktober 2026 (ADR-0064).** Butir di bawah menggantikan aturan Union Head/Officer sebelumnya.

- **Komite.** Private Voice selalu route ke tepat satu akun Union Head aktif, yang di aplikasi tampil sebagai **Komite**. Komite satu-satunya yang merespons, memproses, dan menutup. Tidak ada penugasan ke Union Officer, dan Union Officer dapat dinonaktifkan Admin tanpa pengganti.
- **Pengamat direktorat.** Director dan seluruh Deputy/Division Head **direktorat pelapor** (data organisasi aktif) masuk ke Voice dan room chat secara read-only.
  - Identitas mengikuti pilihan pelapor.
  - Pelapor melihat semuanya sebagai **Komite**.
  - Setiap akses mereka diaudit.
  - Pelapor tanpa direktorat yang jelas: hanya Komite.
- **Notifikasi.** Komite dan pengamat diberi notifikasi saat Voice masuk dan saat terlambat.
- **Batas waktu.** Batas respons dan proses mengikuti severity (§43.4). Keterlambatan hanya memberi notifikasi dan catatan di chat, tanpa eskalasi.
- **Cakupan baca.**
  - Director: hanya Private direktoratnya sendiri, tanpa Butuh Tindakan Saya.
  - Deputy/Division Head: Private tampil sebagai kategori **Private** di Sebaran Voice Masuk dan lewat filter Jenis di Voice Member. Private tidak masuk Butuh Tindakan Saya.
- Tidak pernah dikirim kepada Manager/Section Head berdasarkan category.
- `routeOwnerId` adalah akun Komite; current handler awal kosong/Komite sesuai action pertama.
- Consent identity disnapshot saat submit dan menentukan DTO Komite dan pengamat. Admin DTO selalu memuat profil reporter lengkap secara read-only.

### 14.2 Route Berbasis Kategori

Route tidak berubah oleh ADR-0078; Environment yang diarsipkan tetap menyimpan
route-nya untuk Voice lama dan bila diaktifkan kembali.

- Safety, Environment, dan Fasilitas Umum seed fixed ke `Manufacturing & PE Dir / Plant Administration Div / Plant GA & SHE Dept`.
- Facility Repair seed fixed ke `Manufacturing & PE Dir / Plant Administration Div / Smart Plant Facility Mfg Dept`.
- Fasilitas Kerja / Kesulitan Kerja memakai `LOCATION_OWNER_DEPARTMENT` (§14.5): kejadian di shop menuju department pemilik shop; di luar shop tetap department reporter. Migration hanya mengganti route seed yang masih `RELATED_REPORTER_DEPARTMENT`; route yang telah dikustomisasi Admin dipertahankan.
- Kesejahteraan seed memakai `RELATED_REPORTER_DEPARTMENT` karena menyangkut orangnya, bukan tempat kejadian.
- Fixed route memilih tepat satu Department Head/default PIC aktif pada organization unit target. Related route memilih route aktif organization unit reporter. Location-owner route memilih route aktif department shop kejadian, atau organization unit reporter bila kejadian tidak di shop.
- Bila exact seed unit belum tersedia, kategori tetap ada, route berstatus gap, dan remediation issue dibuka; sistem tidak menebak unit dari nama parsial.
- Reporter dengan `Department = 14` tidak mempunyai General route; submission ditolak dan hanya Private yang dapat dibuat.

### 14.3 Versioning dan Histori Kategori

- Stable key immutable dan menjadi nilai filter/dashboard; nama dapat berubah melalui revision baru.
- Voice menyimpan category ID/key/name snapshot, route mapping, serta route owner pada saat submit.
- Klasifikasi menyimpan category revision yang dipakai; edit prompt tidak membatalkan klasifikasi lama selama kategori tetap aktif.
- Archive menghapus kategori dari AI context dan fallback baru. Draft lama ditolak dengan `CATEGORY_CONFIGURATION_CHANGED` dan media/draft dipertahankan.
- Minimal satu kategori aktif. Tidak ada hard delete terhadap kategori atau revision.

### 14.4 Route Invariant dan Effective History

- Exactly one active route owner wajib tersedia ketika submit.
- Zero atau more-than-one match menghasilkan `ROUTE_UNAVAILABLE`/`ROUTE_AMBIGUOUS`; submission tidak terjadi.
- Route owner, organization unit reporter, structural position actor, assignment, dan consent identity disnapshot pada Voice/event terkait agar monthly update tidak mengubah history.
- Route change berlaku hanya untuk Voice baru. PIC lama mempertahankan legacy access hanya kepada active/historical Voice miliknya sampai ownership aktif selesai; ia tidak masuk route candidate baru.
- Invalid route mapping setelah import menjadi remediation issue dan memblokir submission baru pada scope terkait tanpa mengubah Voice lama.

### 14.5 Lokasi Shop dan Route Pemilik Lokasi

- Admin mengelola **Lokasi shop** pada halaman Remediation & Route: satu department (organization unit) dapat ditandai sebagai shop dengan satu atau lebih Area (mis. Logistic Operation Unit Dept pada Karawang 3, Sunter 1, Sunter 2) serta alias sebutan yang biasa diketik member. Alias dinormalisasi (huruf kecil, tanda baca/`#` dihapus, huruf-angka dipisah) sehingga "Assy #1", "assy1", dan "assy 1" setara. Shop dapat diarsipkan; tidak ada hard delete. Penerima adalah Department Head/default PIC aktif department tersebut; Admin melihat status HEALTHY/GAP.
- Organization import tidak memuat area; pemetaan department→area hanya berasal dari konfigurasi Lokasi shop.
- Reporter tidak mengisi field tambahan. Area yang dipilih reporter menjadi filter kandidat shop; shop di area lain tidak pernah dicocokkan.
- Resolusi shop pada preview dan submit berurutan: (1) konfirmasi reporter untuk shop aktif di area tersebut atau jawaban "Bukan di shop"; (2) kecocokan alias utuh pada Detail Lokasi—alias paling spesifik menang, dan bila beberapa shop tetap setara, shop milik department reporter dipilih; (3) saran AI dari location review dengan confidence ≥ threshold klasifikasi; (4) selain itu dianggap tidak di shop.
- Kecocokan alias yang ambigu atau saran AI dengan confidence rendah menghasilkan `NEEDS_CONFIRMATION`. Untuk kategori `LOCATION_OWNER_DEPARTMENT` preview menampilkan kartu **Konfirmasi lokasi kejadian** (“Pilih Shop agar Voice diterima oleh PIC yang tepat”) dengan satu kandidat (Ya, benar / Pilih shop lain / Bukan di shop) atau daftar kandidat, dan submit ditolak `SHOP_CONFIRMATION_REQUIRED` sampai reporter menjawab. Kategori lain tidak pernah meminta konfirmasi.
- `PUT /api/v1/drafts/:id/shop-confirmation` menerima `shopLocationId` (null = bukan di shop) dan `expectedVersion`, menaikkan versi draft, dan mengembalikan preview terbaru. Perubahan area/Detail Lokasi menghapus konfirmasi.
- Voice General menyimpan snapshot `shopLocationId`, `shopOrganizationUnitId`, `shopDepartmentSnapshot`, dan `shopResolutionSource` (`ALIAS`, `AI`, `REPORTER_CONFIRMED`, `REPORTER_NOT_SHOP`, `NO_MATCH`) untuk semua kategori; Voice lama bernilai null dan diperlakukan sebagai tidak di shop.
- Handover (Manager maupun Admin) ke kategori location-owner menuju department shop snapshot Voice, atau department reporter bila tidak ada.
- Sheet **Tugaskan Penanggung** menampilkan Area, department shop, dan Detail Lokasi. Kandidat Section Head menampilkan jumlah Voice aktif lalu nama Section (dari organization import) di bawah nama; pencarian mencakup nama dan Section. Daftar tidak difilter per area karena data area per Section belum tersedia.
- Admin melihat daftar Detail Lokasi dari Voice location-owner 30 hari terakhir yang tidak cocok dengan shop mana pun sebagai bahan menambah alias.

---

## 15. Voice Lifecycle

### 15.1 Status dan progress

Voice memiliki empat status: `OPEN` (Terbuka), `RESPONDED` (Direspon),
`IN_PROGRESS` (Diproses), dan `CLOSED` (Selesai). Reopen adalah event/badge,
bukan status kelima. General dan Private mengikuti lifecycle yang sama.

### 15.2 Transition matrix

| Dari                  | Action                                 | Actor                                                 | Ke       | Efek                                                   |
| --------------------- | -------------------------------------- | ----------------------------------------------------- | -------- | ------------------------------------------------------ |
| Draft                 | Submit                                 | Reporter                                              | Terbuka  | Route dan timeline dibuat                              |
| Terbuka               | Respons + keterangan                   | Responder berhak                                      | Direspon | Room, pesan pertama actor, event, notifikasi reporter  |
| Terbuka               | Assign PIC + keterangan                | Route Manager / Union Head                            | Direspon | Assignment dan respons disimpan atomik                 |
| Direspon              | Assign/reassign                        | Route Manager / Union Head                            | Direspon | Histori assignment, room sama, alasan opsional         |
| Direspon              | Proses + target hari                   | PIC aktif; route owner/Union Head bila belum assigned | Diproses | PIC efektif dan target siklus ditetapkan               |
| Diproses tanpa target | Tetapkan target baru                   | PIC efektif                                           | Diproses | Target siklus ditetapkan satu kali                     |
| Proses                | Penanganan Khusus + alasan             | PIC aktif; route owner/Union Head bila belum assigned | Diproses | Tanpa target waktu; alasan disimpan, badge ditampilkan |
| Penanganan Khusus     | Tetapkan target hari                   | PIC efektif                                           | Diproses | Satu kali, satu arah; hitung waktu mulai saat itu      |
| Diproses              | Close (ditolak saat Penanganan Khusus) | Responder sesuai scope existing                       | Selesai  | Closure cycle dan review window                        |
| Selesai               | Rating 1–2 + reopen tepat waktu        | Reporter                                              | Diproses | Chat aktif, siklus baru membutuhkan target baru        |

### 15.3 Transition rules

- Membaca detail tidak mengubah status. Respons wajib keterangan 1–4.000 karakter setelah trim.
- Assignment pada Terbuka melalui pilihan PIC, tombol Tugaskan, lalu sheet keterangan. Tidak ada mutation sampai konfirmasi keterangan; pembatalan tidak menyimpan assignment.
- Respons menyimpan room, pesan, status, event dan notifikasi dalam transaksi yang sama.
- Setelah assignment, hanya PIC aktif dapat memulai proses dan menetapkan target. Route owner tetap dapat chat dan close sesuai scope.
- Assign/reassign hanya Terbuka/Direspon. Handover hanya General Terbuka/Direspon tanpa assignment (§43.5).
- Reporter tidak menjalankan responder action atas laporannya sendiri. Version, row lock, dan idempotency tetap wajib.
- Endpoint Monitor dan Ask lama menolak dengan `CLIENT_UPDATE_REQUIRED`.
- Migrasi mengubah Dimonitor menjadi Direspon, membuat room kosong yang hilang, dan tidak memalsukan pesan atau notifikasi historis. Event MONITORED lama tetap utuh; KPI respons mengakui MONITORED/RESPONDED pertama.

### 15.4 PIC dan target penyelesaian

- Sebelum assignment/proses, route tujuan tetap ditampilkan; sesudahnya PIC efektif ditampilkan. Private memakai Komite.
- Proses meminta target wajib integer 0–365 hari. Tidak ada pilihan otomatis. Pilihan cepat: Hari ini, 1, 3, 7, 14 hari.
- Hari dihitung dari tanggal server di Asia/Jakarta. Nol berarti hari ini; satu berarti besok. Deadline adalah akhir hari 23.59.59,999 WIB, disimpan UTC, ditampilkan tanggal/jam 23.59 WIB.
- Bottom sheet menampilkan pratinjau; target final mengikuti waktu server saat transaksi. Target immutable per siklus penanganan, dengan hari, actor, waktu penetapan, deadline dan penanda notifikasi keterlambatan.
- Detail menampilkan target, Dalam target/Target terlewati/Selesai sesuai target/Selesai melewati target, serta riwayat siklus. Data lama tanpa target menampilkan Belum ditetapkan, tanpa backfill target fiktif.
- Reopen mempertahankan room dan fallback PIC existing, membuka siklus baru tanpa target. PIC menetapkan target baru tanpa menutup chat.
- Penetapan target mengirim notifikasi ke reporter dan route-owning Department Head (Union Head pada Private), penerima dideduplikasi meskipun penetap adalah penerima.
- Keterlambatan tidak mengubah status atau memblokir chat. Indikator dihitung saat read. Worker mengirim satu pengingat kepada PIC pukul 08.00 WIB pada hari target (tidak untuk target "Hari ini"), lalu satu notifikasi keterlambatan per target kepada PIC, level di atasnya sampai Manager, dan pelapor, disertai pesan sistem "Target penyelesaian terlewati" di chat dan badge **Terlambat** pada kartu dan detail (§43.5). Tanpa pengingat harian berulang.
- Worker memakai lock Voice yang sama dengan close/reopen. Target siklus lama dan Voice yang telah ditutup tidak mengirim pengingat keterlambatan baru.
- Notifikasi in-app mencantumkan target tanggal/jam. Push Private tetap generik sesuai kebijakan privasi.

### 15.5 Penanganan Khusus

Sebagian Voice membutuhkan diskusi panjang (misalnya budget) sehingga durasi tidak dapat diperkirakan. Untuk kasus itu PIC memilih **Penanganan Khusus** sebagai pengganti target hari. Penanganan Khusus **bukan status**; status tetap empat (§15.1) dan Voice tetap Diproses.

- Sheet Mulai penanganan / Tetapkan target memakai dua tab: **Target hari** dan **Penanganan Khusus**. Tab Target hari berisi input angka hari (integer 0–365) yang selalu dapat diisi PIC sendiri, dengan pilihan cepat Hari ini, 1, 3, 7, 14 hari sebagai pengisi input saja. Tab Penanganan Khusus tidak menerima durasi; wajib alasan 1–500 karakter setelah trim. Tombol konfirmasi pada tab Penanganan Khusus berlabel **Simpan** (bukan "Mulai diproses").
- Siklus dengan Penanganan Khusus tidak memiliki deadline: tanpa pengingat, tanpa notifikasi keterlambatan, tanpa badge Terlambat, dan tanpa "Sisa X hari". Chat tetap aktif.
- Kartu dan detail menampilkan status **Diproses** ditambah badge kecil **Penanganan Khusus**. Detail menampilkan alasan, actor, dan waktu penetapan. Reporter melihat badge dan alasan; pada Private, alasan ditampilkan dengan alias Komite tanpa identitas reporter.
- Penetapan mengirim notifikasi ke reporter dan route-owning Department Head (Union Head pada Private) dengan alasan; push Private tetap generik. Penerima dideduplikasi.
- **Close ditolak** selama siklus berada pada Penanganan Khusus (`SPECIAL_HANDLING_REQUIRES_TARGET`). Tombol Tutup diganti **Tetapkan target**. Close terbuka setelah target hari ditetapkan.
- **Konversi** dari Penanganan Khusus ke target hari hanya oleh PIC efektif, satu kali dan satu arah. Target hari yang sudah ditetapkan tidak dapat diubah menjadi Penanganan Khusus. Konversi menetapkan target immutable seperti §15.4 dan menyimpan riwayat kedua langkah; perhitungan waktu dimulai dari konversi.
- Reopen membuka siklus baru tanpa target dan tidak mewarisi Penanganan Khusus. Siklus baru tanpa target tetap dapat ditutup seperti aturan data lama; penolakan close hanya berlaku bagi siklus yang secara eksplisit berada pada Penanganan Khusus.
- Dashboard (§18.8.6): selama Penanganan Khusus, Voice dikeluarkan dari Tepat waktu dan Terlambat serta dihitung terpisah sebagai **Penanganan Khusus: N**. Kartu Status Voice menampilkan chip **N Penanganan Khusus** yang membuka daftarnya di Voice Member (§48). Setelah dikonversi, Voice masuk perhitungan normal sejak target ditetapkan. Durasi aktual tetap tercatat saat Voice ditutup.
- Voice yang tidak pernah dikonversi tetap Diproses tanpa batas. Tanggal tinjau tidak termasuk ruang lingkup dan dapat ditambahkan kemudian bila diperlukan.

## 16. Conversation dan Keterangan Penanganan

- Terbuka tidak menyediakan chat. Direspon dan Diproses aktif untuk peserta berhak; Selesai hanya baca. Leadership/Admin tetap read-only sesuai scope.
- Satu Voice memiliki satu conversation lintas closure cycle. Respons/assignment awal membuka `/voices/:id/chat` setelah detail terbaru tersedia.
- General tanpa assignment memiliki reporter dan Department Head; dengan assignment ditambahkan Section Head aktif. Identitas sama dideduplikasi. Reassignment mengganti peserta aktif tanpa mengubah identitas pesan historis.
- Backend menyediakan peserta dan identitas pengirim berdasarkan audience; pesan baru menyimpan snapshot nama. Private mempertahankan alias Komite dan anonimitas reporter, termasuk menghilangkan ID reporter pada pesan untuk audience anonim.
- Label nama mengambil nama lengkap dan menampilkan maksimal 12 karakter: 11 karakter + elipsis jika terpotong. Nama lengkap tersedia pada detail peserta dan aksesibilitas.
- Header ringkas memuat konteks, status, avatar dan peran peserta. Pesan dikelompokkan per hari WIB; composer tetap terjangkau di atas dock/safe area.
- Draft teks/lampiran baru dibersihkan setelah kirim berhasil; retry memakai idempotency yang sama untuk payload sama. Pesan baru tidak memaksa scroll ketika pengguna membaca riwayat.
- Text 1–4.000 karakter; maksimum lima gambar, 10 MB/file. Pesan kosong tanpa attachment ditolak. Pesan tidak diedit/dihapus. Close dan message menggunakan lock Voice yang sama.
- Aksesibilitas, responsive layout dan legacy WebKit tetap wajib. Presence (online/typing) tidak ditambahkan.
- **Tanda dibaca (update 7 November 2026, ADR-0081):** pesan milik pengirim menampilkan centang: satu centang abu-abu = terkirim, dua centang abu-abu = dibaca sebagian peserta, dua centang biru = dibaca semua peserta. Tap jam/centang membuka **Info pesan** berisi **Dibaca oleh** (nama, peran, jam baca pertama) dan **Belum dibaca**. Yang dihitung hanya peserta percakapan saat ini (bukan Admin, Division Admin, leadership, atau observer tier); nama mengikuti masking peserta (Komite, alias pelapor anonim). Pesan sistem tidak memiliki centang. Detail lengkap di §45.

---

## 17. Closure, Rating, Feedback, dan Reopen

### 17.1 Closure

Close wajib memuat catatan, version, dan idempotency key. Foto bersifat opsional:

- closure note 1–4.000 karakter;
- foto bukti opsional, maksimum lima foto;
- expected Voice version;
- idempotency key.

Dalam satu transaction, server:

1. memvalidasi actor dan status `IN_PROGRESS`;
2. memvalidasi seluruh evidence telah diproses;
3. membuat `ClosureCycle` dan attachment links;
4. mengubah status menjadi Closed;
5. menambahkan event;
6. membuat notification reporter.

Closure yang sudah tersimpan tidak dapat diedit. Kesalahan diperbaiki melalui reopen dan closure cycle baru, bukan overwrite.

### 17.1a Persetujuan Penyelesaian Berjenjang (update 17 Oktober 2026, ADR-0069)

Yang menutup Voice General ditentukan oleh severity:

- **Low:** PIC menutup sendiri (**Selesaikan Voice**).
- **Medium dan High:** Manager (route owner departemen penanganan) yang menutup.
- **Critical:** Deputy/Division Head divisi penanganan yang menutup.
- PIC yang sudah setara atau di atas level penutup menutup langsung.
- **Private:** hanya Komite yang menutup.

Di bawah level penutup, aksi PIC menjadi **Lapor Sudah Selesai** (catatan penyelesaian + maksimum lima foto bukti, sama seperti closure). Setiap level di atas PIC sampai level penutup menyetujui bergiliran, mengikuti rantai tiered routing (Group Leader → Section Head → Manager → DDH/DH; kategori tetap hanya Manager dan DDH/DH departemen penanganan; level kosong dilewati). Penyetuju hanya menekan **Setujui**; level terakhir menekan **Tutup Voice**. **Kembalikan** wajib alasan, mengembalikan Voice ke PIC, dan laporan berikutnya mulai lagi dari level pertama.

- Batas tiap level 2 hari kerja (kalender kerja Admin). Penyetuju menerima notifikasi saat levelnya mulai dan pengingat setiap 24 jam. Lewat batas, level tetap menunggu dengan tanda **Terlambat** dan satu notifikasi terlambat.
- Laporan langsung dihitung selesai untuk PIC: masuk **Selesai oleh saya**, keluar dari **Perlu Diselesaikan**, dan waktu penyelesaian serta ketepatan target diukur pada saat PIC melapor. Closure dikreditkan ke PIC. Pengingat dan notifikasi target terlewati berhenti setelah PIC melapor.
- Butuh Tindakan Saya menambah tile **Perlu Disetujui** hanya untuk yang dapat menjadi penyetuju (Section Head yang memiliki Group Leader, Manager, DDH/DH).
- Pelapor melihat status Diproses dengan keterangan "Menunggu persetujuan atasan". Rating baru dapat diberikan setelah Voice benar-benar ditutup, dan jendela penilaian 2 hari dihitung dari penutupan itu, bukan dari laporan PIC.
- Voice yang sudah Diproses saat rilis langsung mengikuti aturan ini.

### 17.2 Rating

- Rating berupa integer 1–5 dan hanya reporter yang dapat memberikan.
- Satu rating per Closure Cycle.
- Rating 1–2 mewajibkan feedback text 1–2.000 karakter.
- Rating 3–5 memiliki comment opsional maksimum 2.000 karakter.
- Rating tidak dapat diubah setelah submit.
- Reporter tetap dapat melihat seluruh rating/feedback dan closure cycle historis.

### 17.3 Reopen

- Opsi reopen hanya tersedia untuk rating 1–2.
- Rating dan pilihan reopen dikirim dalam satu mutation atomik; pilihan tidak reopen mempertahankan Closed.
- Reopen mengubah status menjadi Diproses dan mempertahankan route owner serta PIC terakhir yang aktif.
- Jika PIC terakhir inactive, reopen dialihkan ke route owner aktif dengan audit. Jika keduanya inactive, seluruh operasi ditolak dengan `REOPEN_HANDLER_UNAVAILABLE` tanpa rating parsial.
- Reopen menambahkan event `REOPENED`, menyertakan feedback sebagai alasan, dan memulai Closure Cycle berikutnya.
- Reopen dapat berulang tanpa limit numerik; seluruh cycle tetap immutable.

### 17.4 Closure Review Window dan Auto-Acceptance

Setiap `ClosureCycle` membawa review state `PENDING` → `ACCEPTED` | `REJECTED`
(enum `ClosureReviewState`) beserta `reviewDeadline` dan `reviewResolvedAt`:

- Close membuka **jendela review 2 hari** (`CLOSURE_REVIEW_DAYS`, default 2):
  `reviewDeadline = closedAt + 2 hari`, cycle dimulai pada `PENDING`. Notifikasi
  closure kepada reporter menyebutkan jendela penilaian ini.
- **Rating 3–5** (feedback opsional) menyelesaikan cycle menjadi `ACCEPTED`
  secara final; opsi reopen tidak pernah ditawarkan.
- **Rating 1–2** wajib feedback; reopen bersifat atomik dengan rating (§17.3):
  - Reopen ditolak (`REJECTED`, `reopenedAt` terisi, Voice kembali Diproses, cycle baru dimulai pada close berikutnya) — hanya jika
    `now <= reviewDeadline`.
  - Tanpa reopen, cycle menjadi `ACCEPTED` secara final; reopen belakangan
    tidak mungkin (reopen tidak pernah ditawarkan sebagai action terpisah).
- **Lewat 2 hari tanpa rating** → background worker (interval ±30 detik,
  state-guarded dan idempoten) menandai cycle `ACCEPTED` dengan
  `reviewResolvedAt = reviewDeadline`, menambahkan event `AUTO_ACCEPTED`
  (system-generated, di-atribusikan ke snapshot PIC penutup dengan
  `payload.system: true` sehingga UI menampilkannya tanpa nama actor), dan
  menotifikasi reporter maupun PIC penutup (`CLOSURE_AUTO_ACCEPTED`).
- **Rating terlambat setelah auto-accept tetap bisa** (sekali, karena satu
  rating per cycle): direkam sebagai masukan, Voice tetap `ACCEPTED`,
  `reviewResolvedAt` tidak berubah, dan reopen selalu ditolak
  (`REOPEN_NOT_ALLOWED`) setelah jendela tutup.
- Eligibilitas reopen dievaluasi dari `reviewDeadline` pada saat rating (kebal
  lag worker), bukan dari review state tersimpan.
- Status Voice yang tampil adalah label turunan: Closed+PENDING →
  "Menunggu Penilaian", Closed+ACCEPTED → "Diterima",
  Diproses dengan cycle terakhir REJECTED tetap "Diproses", disertai badge "Dibuka kembali".
- Member Home menampilkan card perhatian "Menunggu penilaian Anda" dengan
  jumlah Voice milik reporter yang cycle-nya masih `PENDING`.

---

## 18. Dashboard, Inbox, dan Riwayat

### 18.1 Member Home

- primary actions **Buat Voice** dan **Riwayat** (Buat Voice hanya melalui navigasi; lihat §18.8.5);
- empat count Voice milik reporter: Open, Direspon, In Progress, Closed, dengan total (§18.8.5);
- recent Voice list dengan ID, judul, severity, status, dan waktu update.

### 18.2 Manager Dashboard

- aggregate-only General Voice pada division Manager: total, status, severity, category, trend, dan breakdown department;
- default rentang 30 hari, dengan preset 90 hari, tahun berjalan, semua waktu,
  custom date, serta filter area, category, severity, dan status berbasis URL;
- KPI total, aktif, Direspon, In Progress, Closed, dan Critical;
- operational inbox terpisah untuk General Voice yang berada pada department route, default route, atau global route miliknya;
- recent/high-priority operational items;
- assignment Section Head summary sesuai candidate scope;
- button Buat Voice.

Overview lintas department tidak boleh membawa Voice ID, judul, reporter, attachment, chat, atau field detail. Manager hanya dapat membuka detail department sendiri dan route khusus yang benar-benar dimilikinya.

### 18.3 Section Head Dashboard

- hanya Voice yang sedang atau pernah ditugaskan kepada Section Head tersebut sesuai permission history;
- active counts per status/severity;
- button Buat Voice.

### 18.4 Union Dashboard

- aggregate/detail seluruh General Voice secara read-only;
- Union Head: seluruh Private Voice, total/status/severity, operational inbox, dan assignment summary;
- Union Officer: hanya assigned Private Voice;
- Private identity mengikuti consent; aggregate tidak pernah mengelompokkan reporter identity.

### 18.5 Leadership Dashboard

- Division Head, Deputy Division Head, dan Deputy Division Head Pjt. melihat aggregate seluruh General Voice dan detail hanya pada division sendiri;
- Director melihat aggregate dan detail seluruh General dan Private Voice secara read-only (§18.8.7);
- leadership view tidak menampilkan mutation action;
- grafik minimum untuk semua overview yang berizin: status, severity, category termasuk Environment, trend waktu, dan breakdown division/department sesuai scope.
- filter dan default rentang mengikuti Manager Dashboard; seluruh chart memiliki
  nilai/label eksplisit dan ringkasan tekstual yang dapat diakses.

### 18.6 Aggregate dan Detail Authorization Boundary

- Aggregate scope dan detail/list scope dihitung dengan policy terpisah di backend.
- Aggregate lintas detail scope hanya mengembalikan bucket/count/time series yang memenuhi minimum privacy threshold yang ditetapkan implementasi; tidak mengembalikan item identifiers atau identity.
- CARE Admin mempunyai operational overview dan Voice Explorer seluruh General/Private; Private memuat identity lengkap hanya bila reporter menampilkannya (bila disembunyikan, hanya alias; §50), read-only, dan setiap access diaudit. Satu-satunya aksi Admin adalah memindahkan PIC General Voice aktif (§44).

### 18.7 Voice Member Inbox

- `/work-items` merupakan workspace monitoring tunggal untuk Manager, Section
  Head, Division/Deputy, dan Director; `/general` workforce diarahkan ke sana,
  sedangkan Union tetap memakai General read-only pada `/general`;
- default hanya active Voice; Closed dapat dipilih melalui filter;
- urutan utama severity `CRITICAL`, `HIGH`, `MEDIUM`, `LOW`, kemudian `submittedAt DESC`;
- server-side cursor pagination;
- filter minimum: status, severity, area, category, handler, dan date range;
- search minimum: Voice ID dan judul;
- Private dan General tidak pernah tercampur pada unauthorized role.
- Manager dan Section Head menerima action hanya melalui detail dan
  `availableActions`; Division/Deputy dan Director tidak menerima mutation
  affordance.
- endpoint monitoring options hanya mengembalikan handler yang sudah berada di
  dalam detail/work-item scope actor dan tidak memperluas identity.

### 18.8 Riwayat dan Detail

Detail menampilkan field submission, attachment, classification source, severity, visibility, current status, PIC sesuai privacy, chat, closure cycles, rating, dan vertical timeline dengan timestamp.

Seluruh akun workforce mempunyai Voice Saya untuk Voice miliknya sendiri;
Private Voice milik orang lain tidak pernah muncul di Voice Member. Akun Union
tidak mempunyai Voice Saya.

---

## 19. Notifications dan Web Push

### 19.1 Channel

- Notification Center in-app adalah authoritative dan selalu tersedia.
- Web Push adalah best-effort dan **aktif secara default** (ADR-0073). Aplikasi mendaftarkan perangkat sendiri setelah login: langsung bila izin browser sudah `granted`, atau dengan menampilkan prompt izin pada tap pertama user di mana saja dalam aplikasi bila izin belum diputuskan (`default`). Tidak ada percobaan bila izin `denied` atau push tidak didukung (termasuk iOS di luar Home Screen).
- Percobaan otomatis berjalan paling banyak sekali per sesi; prompt yang ditutup tidak diulang pada setiap tap, dan login berikutnya mencoba lagi.
- Hanya pilihan mematikan yang diingat: mematikan switch di kartu push menyimpan opt-out per akun pada perangkat tersebut, dan menyalakannya kembali menghapus opt-out. Selama opt-out aktif, aplikasi tidak mendaftarkan akun itu secara otomatis di perangkat tersebut. Opt-out hanya berlaku sampai logout: setiap login baru menghapusnya, sehingga push selalu kembali on setelah login (ADR-0076).
- Kegagalan push tidak menghilangkan notification record.
- **Status baca mengikuti Voice yang dibuka (update 7 November 2026, ADR-0081):** membuka detail atau chat sebuah Voice dari halaman mana pun (Home, Voice Member, Voice Saya, Daftar Kerja, push, atau Notification Center) menandai notifikasi Voice tersebut sudah dibaca, sehingga angka bel, halaman Notifikasi, dan badge ikon berkurang. Notifikasi pesan chat (MESSAGE) baru terbaca setelah chat Voice tersebut dibuka; membuka detail saja tidak menghapusnya. Lihat §45.

### 19.2 Event Minimum

- Voice baru kepada Manager/PIC global/Union Head;
- assignment/reassignment kepada Section Head atau Union Officer;
- message baru;
- status menjadi Direspon/In Progress;
- closure kepada reporter;
- rating/reopen kepada PIC;
- auto-accept closure kepada reporter dan PIC penutup (`CLOSURE_AUTO_ACCEPTED`);
- reset/deactivation/security event yang relevan.

### 19.3 Privacy Payload

- Push Private Voice hanya memuat teks generik, misalnya “Ada pembaruan Private Voice”, dan deep-link opaque.
- Push dilarang memuat judul, detail, severity rationale, identitas reporter, chat text, atau thumbnail Private.
- Notification detail selalu diambil ulang setelah authentication dan authorization.

### 19.4 Subscription Lifecycle

- Subscription terikat user, session/device identifier aman, environment, dan endpoint hash.
- Endpoint host memakai allowlist untuk mencegah SSRF. Allowlist menerima hostname exact dan pola `*.suffix`; default mencakup FCM, Mozilla autopush, Apple, dan `*.notify.windows.com` agar browser Edge desktop maupun Android yang memakai Windows Notification Service tetap dapat mendaftar.
- Permintaan izin notifikasi dijalankan di dalam tap user (tap pertama di aplikasi untuk aktivasi default, atau switch kartu push) dan sebelum operasi async lain, sehingga dialog izin Chrome (termasuk Chrome Android) tidak tertekan oleh hilangnya transient activation. Prompt yang ditutup atau tidak muncul (`default`) dibedakan dari izin yang diblokir (`denied`) dan masing-masing memiliki guidance yang dapat ditindaklanjuti.
- Browser subscription yang ada dipakai ulang bila masih terikat ke VAPID key yang berlaku; subscription yang terikat ke key lama (hasil rotasi) diganti, dan race `InvalidStateError` direkonsiliasi sekali.
- Satu browser profile memiliki satu push endpoint. Registrasi ulang dari installation id baru atau dari akun lain pada perangkat yang sama memindahkan kepemilikan baris endpoint tersebut, bukan menghasilkan kegagalan; endpoint host yang tidak diizinkan ditolak dengan `PUSH_ENDPOINT_NOT_ALLOWED`.
- Logout, account deactivation, permission loss, atau permanent delivery failure mencabut subscription. Respons 404/410 menonaktifkan subscription segera; kegagalan non-transient lain menaikkan failure counter dan perangkat dihentikan pada batas kegagalan yang ditetapkan; hanya kegagalan transien/5xx yang menjadwalkan retry outbox.
- Subscription yang dirotasi browser (misalnya FCM) dideteksi dari endpoint hash prefix pada status dan didaftarkan ulang secara diam-diam saat aplikasi aktif kembali.
- Multi-device didukung dan duplicate delivery bersifat idempotent. Push dapat terkirim lebih dari sekali pada retry at-least-once; banner untuk satu Voice yang sama memakai `tag` per deep-link sehingga tampil sebagai satu notifikasi.
- Kartu pengaturan push menyediakan detail teknis non-sensitif (permission, service worker, host penyedia, status registrasi, kegagalan terakhir) untuk diagnosis perangkat tanpa membocorkan endpoint, key, atau identitas.
- Ikon CARE di Home Screen menampilkan jumlah notifikasi belum dibaca (ADR-0074). Setiap payload push memuat `badgeCount` (jumlah belum dibaca penerima; tidak memuat isi Voice sehingga juga dikirim untuk Private), dan service worker memasang badge lewat Badging API. Saat CARE terbuka, badge mengikuti jumlah belum dibaca; bila semua sudah dibaca, badge dihapus dan banner CARE yang tersisa di tray ditutup. Badging API tersedia di iOS/iPadOS ≥16.4 (Home Screen) dan aplikasi desktop terpasang; di Android launcher menampilkan titik sendiri dari notifikasi di tray.
- Tap notifikasi menavigasi ke deep-link yang dikirim server (`deepLink`, dengan `url` sebagai alias lama); hanya path same-origin yang diterima, dan aplikasi yang sedang terbuka ikut bernavigasi melalui pesan service worker.

---

## 20. Data Model Konseptual

### 20.1 Core Entities

| Entity                  | Tanggung jawab utama                                                             |
| ----------------------- | -------------------------------------------------------------------------------- |
| Employee                | no.reg, nama, nullable birth date, structural position raw, active state         |
| OrganizationSnapshot    | effective-dated Directorat/Division/Department/Section row per import            |
| OrganizationUnit        | composite Directorat+Division+Department identity                                |
| UserAccount             | username, password hash, account kind, password-change/legacy state              |
| AccountCapability       | derived/scoped Member, Manager, Section Head, leadership, atau legacy access     |
| DepartmentRoute         | structural Department Head atau Admin default PIC mapping dan effective history  |
| GeneralVoiceCategory    | stable key, status, audit metadata, dan relasi revision/route                    |
| CategoryRevision/Route  | nama/Definition/Examples dan mode/target dengan effective history                |
| UnionProfile            | Union Head atau Union Officer slot dan active state                              |
| ImportBatch/ImportIssue | checksum, authoritative diff, issue/remediation, actor, dan resolution audit     |
| VoiceDraft              | reporter input, identity consent, version, location/classification state, expiry |
| Voice                   | immutable submission/org/identity/route snapshot, visibility, status, version    |
| AIClassification        | base/model/prompt/source/category nullable/severity/confidence/content hash      |
| LocationReview          | completeness/warning/questions/model/prompt/content hash/acknowledgment          |
| VoiceAssignment         | route owner/current handler dan Section Head/Union Officer assignment history    |
| VoiceEvent              | append-only business timeline dengan capability/position snapshot                |
| Attachment              | storage key, purpose, MIME, size, checksum, processed state                      |
| Conversation            | satu room per Voice                                                              |
| Message                 | immutable text/sender/capability/timestamp                                       |
| ClosureCycle            | close/reopen sequence, actor, note, evidence, review state/deadline, timestamps  |
| Rating                  | score/comment/feedback per Closure Cycle                                         |
| Notification            | persistent recipient/event/read state                                            |
| PushSubscription        | user/device endpoint dan delivery lifecycle                                      |
| Session                 | opaque authentication session dan security metadata                              |
| AuditEvent              | append-only administrative/security mutation record                              |

### 20.2 Required Enums

```ts
type AccountKind = 'CARE_ADMIN' | 'WORKFORCE' | 'UNION';
type StructuralCapability =
  | 'MEMBER'
  | 'SECTION_HEAD'
  | 'MANAGER'
  | 'DIVISION_HEAD'
  | 'DEPUTY_DIVISION_HEAD'
  | 'DEPUTY_DIVISION_HEAD_PJT'
  | 'DIRECTOR'
  | 'LEGACY_HANDLER';
type UnionLevel = 'HEAD' | 'OFFICER';
type VoiceVisibility = 'PRIVATE' | 'GENERAL';
type PrivateIdentityConsent = 'SHOW' | 'HIDE';
type GeneralVoiceCategoryStatus = 'ACTIVE' | 'ARCHIVED';
type GeneralVoiceCategoryRouteMode = 'FIXED_DEPARTMENT' | 'RELATED_REPORTER_DEPARTMENT';
type GeneralVoiceCategoryKey = string; // immutable, server-managed stable key
type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
type VoiceStatus = 'OPEN' | 'RESPONDED' | 'IN_PROGRESS' | 'CLOSED';
type HandlerType = 'MANAGER' | 'SECTION_HEAD' | 'UNION_HEAD' | 'UNION_OFFICER';
type ClassificationSource = 'AI' | 'MANUAL_FALLBACK';
type LocationCompleteness = 'COMPLETE' | 'INCOMPLETE' | 'UNKNOWN';
type AttachmentPurpose = 'VOICE' | 'CHAT' | 'CLOSURE_EVIDENCE';
type ClosureReviewState = 'PENDING' | 'ACCEPTED' | 'REJECTED';
```

`VoiceEventType` minimum: `SUBMITTED`, `ASKED_REPORTER`, `MESSAGE_SENT`, `ASSIGNED`, `REASSIGNED`, `PROCEEDED`, `CLOSED`, `RATED`, `REOPENED`, dan `AUTO_ACCEPTED`.

### 20.3 Common Fields dan Invariants

- UUID primary key, `createdAt`, `updatedAt`, dan `version` pada mutable aggregate.
- Timestamp disimpan UTC dan ditampilkan Asia/Jakarta.
- Foreign key dan unique constraint menjadi defense-in-depth.
- Voice submission fields, classification snapshot, event, closure, rating, dan message bersifat immutable.
- No hard delete terhadap referenced business data.
- Private reporter relationship tersimpan untuk authorization/chat. Union serializer mengikuti immutable consent; Admin serializer memuat identity lengkap dan read-only.
- Effective master change tidak pernah menulis ulang Voice, assignment, event, message, closure, rating, atau actor/PIC snapshots.
- Semua aggregate mutation yang mengubah Voice, assignment, event, notification, atau closure berada dalam transaction yang sama.

---

## 21. Internal API Contract

### 21.1 Standards

- Base path: `/api/v1`.
- JSON request/response, kecuali multipart upload dan authenticated media stream.
- OpenAPI menjadi source of truth wire contract dan menghasilkan shared TypeScript client/types.
- Validation error harus field-addressable dengan stable machine code.
- List endpoint memakai cursor pagination, server-side filter, dan server-side sort.
- Sensitive mutation memakai `Idempotency-Key` dan/atau `expectedVersion`.
- Server menerima valid `X-Correlation-ID` atau membuat ID baru dan mengembalikannya.
- Error response tidak mengekspos stack trace, raw SQL, filesystem path, prompt, atau secret.
- Timestamp wire format RFC 3339 UTC.
- Health endpoint tidak memerlukan authentication tetapi tidak mengekspos topology/credential.

### 21.2 Capability Endpoints Minimum

Path final dapat disesuaikan selama OpenAPI mempertahankan capability berikut:

#### Authentication

- login, logout, session introspection;
- session response dengan account kind, structural position, capability list, dan safe overview/detail/action scopes;
- password change wajib untuk setiap account kind; tidak ada endpoint defer;
- CARE Admin password reset dan account activation/deactivation;
- CSRF token lifecycle.

#### Provisioning

- upload/preview/confirm/history authoritative XLSX atau CSV;
- import batch detail, diff, issue, dan remediation resolution;
- employee/account search dan effective organization read;
- default PIC/global PIC read-write;
- exactly-three Union account management;
- read-only Section Head candidates yang diturunkan dari organization snapshot.

#### Voice

- create/update/read/delete expired own draft;
- upload/remove draft attachment;
- request/read location review dan acknowledge incomplete warning;
- classify/reclassify draft;
- confirm Manual Fallback;
- submit;
- list/detail/timeline;
- list dan work-items menerima `statusGroup=ACTIVE|CLOSED|ALL`; kombinasi dengan
  `status` individual ditolak sebagai ambigu. Work-items juga menerima filter
  `handler`;
- `GET /voices/monitoring-options` mengembalikan handler ter-scope;
- ask reporter, proceed, assign/reassign Section Head atau Union Officer, close;
- rate dan reopen.

#### Chat dan Media

- get conversation/messages;
- send message dengan image attachments;
- authorized media response dengan safe content headers.

#### Dashboard dan Notification

- aggregate-only overview dan separately scoped Voice list/detail;
- notification list/count/read/read-all;
- push public key, subscribe, unsubscribe, dan installation status (termasuk endpoint hash prefix untuk deteksi rotasi subscription).

#### Administration dan Operability

- audit list/detail dengan permission;
- `/health`, `/ready`, dan `/release.json`.

### 21.3 Mutation Semantics

- Duplicate idempotency key dengan payload identik mengembalikan hasil pertama.
- Duplicate key dengan payload berbeda menghasilkan `409 IDEMPOTENCY_CONFLICT`.
- Stale `expectedVersion` menghasilkan `409 VERSION_CONFLICT` dengan current safe summary.
- Invalid lifecycle action menghasilkan `422 INVALID_TRANSITION`.
- Unauthorized object access menggunakan response yang tidak membocorkan keberadaan object.
- Media upload belum dianggap usable sebelum server processing selesai.

### 21.4 Public Contract Types

Shared contract wajib memisahkan response berdasarkan audience:

- `MemberVoiceDetail` memuat reporter-self fields;
- `GeneralResponderVoiceDetail` memuat reporter identity sesuai route permission;
- `PrivateUnionAnonymousVoiceDetail` tidak memiliki field reporter identity secara type-level;
- `PrivateUnionIdentifiedVoiceDetail` memuat immutable nama/no.reg/division/department snapshot hanya ketika consent `SHOW`;
- `AdminPrivateVoiceDetail` selalu memuat reporter profile lengkap tetapi tidak memiliki lifecycle action capability;
- `LeadershipGeneralVoiceDetail` merupakan read-only contract tanpa mutation affordance;
- `DashboardAggregate` tidak memiliki Voice ID, title, reporter, atau free-text detail;
- `LocationReviewSnapshot` memuat completeness/warning/questions/content hash/acknowledgment state;
- `VoiceListItem` tidak membawa chat/closure text yang tidak diperlukan;
- `NotificationPayload` memisahkan persistent detail dari redacted push payload.

Penggunaan optional identity field tunggal untuk semua role tidak diterima karena mudah menyebabkan accidental data disclosure.

---

## 22. UX dan Visual Requirements

### 22.1 Design Direction

- modern, sleek, professional, dan layak enterprise manufacturing;
- mobile-first tanpa terlihat seperti desktop table yang diperkecil;
- konsisten memakai Tailwind tokens dan shadcn/ui primitives;
- hierarchy, spacing, typography, empty state, loading state, error state, skeleton, dan micro-interaction dirancang eksplisit;
- severity memiliki warna dan icon/text label; informasi tidak boleh bergantung pada warna saja;
- action destructive/terminal memiliki confirmation dan konsekuensi yang jelas.

### 22.2 Responsive Behavior

- mobile: 360–767 px;
- tablet: 768–1279 px;
- desktop: ≥1280 px;
- tidak ada document-level horizontal overflow;
- primary action tetap terlihat dan tidak terpotong oleh browser/PWA safe area;
- mobile dialog kompleks menggunakan full-screen sheet;
- table desktop memiliki mobile card representation;
- minimum touch target 44×44 px, dengan satu pengecualian yang disetujui
  produk: kontrol teks sekunder pada halaman autentikasi workforce
  (**Ubah No. Reg** dan **Lupa Password?**) dirender lebih ringkas di bawah
  44 px untuk memadatkan langkah login/recovery. Kontrol tersebut tetap
  memiliki label programatik, area klik, dan focus-visible; pengecualian
  tidak berlaku bagi kontrol utama maupun elemen lain.

### 22.3 Accessibility

- WCAG 2.1 AA untuk text dan control utama;
- keyboard navigation pada desktop;
- visible focus, focus trap/restore pada dialog;
- programmatic label, description, dan field error association;
- live region untuk classification/loading/status update yang relevan;
- alt text/caption yang tepat untuk evidence thumbnails;
- reduced-motion preference dihormati.

### 22.4 Common UI States

Setiap screen/data surface wajib memiliki:

- loading/skeleton;
- empty state dengan next action;
- retryable error;
- permission denied/not found yang aman;
- offline/stale indicator;
- version conflict recovery;
- last updated untuk dashboard/inbox;
- unsaved-change protection untuk form/draft.

---

## 23. PWA dan Offline Policy

Seluruh kebijakan installability/cache/offline pada bagian ini berlaku untuk workforce PWA. Admin web tidak installable dan seluruh auth/master/audit/Private content bersifat network-only.

### 23.1 Installability

- Manifest memiliki stable app ID, root scope, standalone display, theme/background color, icon 192/512/maskable, dan Apple touch icon.
- Satu custom TypeScript service worker mengelola precache, update, offline fallback, push, dan notification click.
- Update service worker ditawarkan setelah ready dan tidak boleh memotong form/mutation aktif.
- Link instal publik `/install` (tanpa login) menampilkan jalur instal terpendek per browser: tombol prompt native di Chromium, dua langkah "Bagikan → Tambah ke Layar Utama" di Safari iOS, dan arahan membuka ulang di Safari/Chrome untuk browser lain atau in-app browser. Instal tanpa konfirmasi pengguna tidak dimungkinkan browser (ADR-0067).
- PDF panduan tidak diprecache dan membutuhkan koneksi (ADR-0075).

### 23.2 Cache Policy

- Hashed JS/CSS/font/icon diprecache dan immutable.
- HTML, manifest, dan service worker memakai non-stale cache policy.
- Auth/session, mutation, media, Private Voice content, chat, dan closure evidence selalu network-only.
- Ringkasan dashboard/riwayat non-sensitif terakhir boleh disimpan user-scoped untuk offline read dengan timestamp stale.
- Offline cache dilarang memuat Private content, General detail, nama/no.reg, chat, foto, atau push endpoint.
- Logout/account switch membersihkan seluruh user-scoped cache dan IndexedDB.

### 23.3 Offline Behavior

- Mutating action, submit, classification, upload, chat, proceed, close, rating, dan reopen wajib online.
- UI mendeteksi offline sebelum mutation dan tidak membuat false-success queue.
- Tidak ada background sync atau queued mutation.
- Offline fallback menjelaskan data apa yang stale dan menyediakan retry.

### 23.4 Browser Support

Workforce memakai capability tiers berikut. Batas versi hanya mengatur minimum
iOS dan pesan pengguna; aktivasi service worker dan Push API tetap berdasarkan
probe capability runtime. Android tidak dikenai batas versi iOS dan tetap
didukung sesuai capability browser-nya.

| Tier        | Platform                                                                                             | Perilaku wajib                                                                                                                                                                       |
| ----------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Unsupported | iOS/iPadOS <11.3 atau runtime core tidak memadai                                                     | Shell kompatibilitas statis dengan retry/guidance; root kosong atau white screen dilarang.                                                                                           |
| Core Online | iOS/iPadOS 11.3–16.3, atau browser lain yang lulus core probe tetapi tidak lulus PWA probe           | Login, read, create, upload, chat, dan lifecycle action berjalan online. Notification Center adalah fallback authoritative; offline cache dan Web Push tidak dijanjikan.             |
| PWA         | Browser yang lulus probe Service Worker, Cache Storage, Request/Response, dan runtime worker minimum | Core Online ditambah install/update, privacy-safe offline summary, offline fallback, dan cache cleanup.                                                                              |
| PWA + Push  | iOS/iPadOS ≥16.4 dalam Home Screen mode dengan Push API, atau browser non-iOS yang lulus push probe  | Seluruh capability PWA ditambah Web Push aktif secara default; permission diminta di dalam tap user (tap pertama di aplikasi atau switch kartu push) dan sebelum operasi async lain. |

- Current dan previous major Chrome/Edge desktop dan Android tetap didukung;
- Provider push browser non-iOS (FCM, Mozilla autopush, Windows Notification Service melalui allowlist `*.notify.windows.com`) diterima selama host endpoint berada pada allowlist environment; kegagalan pendaftaran push menampilkan guidance spesifik platform, dan detail teknis non-sensitif tersedia pada kartu pengaturan push untuk diagnosis perangkat Android;
- `/design` adalah current-browser-only dan menampilkan guidance tanpa memuat design chunk pada legacy iOS;
- kegagalan registration/update/cache menurunkan runtime ke Core Online dan tidak boleh menggagalkan render;
- iOS/iPadOS 11.3 real-device tidak menjadi release acceptance requirement. Dukungan legacy ditegakkan melalui lowered production target, bootstrap/probe unit tests, artifact syntax inspection, dan current-WebKit capability emulation; keterbatasan ini wajib dicatat pada release evidence;
- browser unsupported mendapat guidance, bukan silent malfunction.

---

## 24. Arsitektur Teknis

### 24.1 Stack yang Dikunci

- Language: TypeScript.
- Package manager: pnpm dengan pinned version dan frozen lockfile.
- Frontend: React, Vite, Tailwind CSS, Radix primitives, Motion, dan CARE shared UI; workforce dan Admin merupakan applications terpisah.
- Backend: NestJS.
- ORM/migration: Prisma.
- Database: PostgreSQL.
- Container: Docker dan Docker Compose.
- Reverse proxy/TLS: Caddy.
- Unit/integration test runner: Vitest.
- Browser E2E: Playwright.
- AI: official `openai` SDK ke DeepSeek OpenAI-compatible Chat Completions API.

### 24.2 Monorepo Logical Layout

Minimum workspace:

- `apps/web-voice` — workforce role/capability-aware PWA dan public `/design` showcase;
- `apps/web-admin` — CARE Admin web terpisah, desktop-only ≥1280 px dan non-PWA;
- `apps/api` — NestJS API dan Prisma;
- `packages/contracts` — generated/shared OpenAPI types/client;
- `packages/ui` — shared light-theme design tokens, accessible primitives, composed components, dan motion contract;
- `packages/frontend-core` — same-origin transport, auth/session/CSRF, cache isolation, typed errors, dan route guards;
- `e2e` — Playwright journeys;
- `deploy` — Caddy, Compose, runtime env templates, scripts, dan tests.

Kedua frontend wajib mengonsumsi generated contract yang sama dan tidak menduplikasi wire types atau authorization rules.

`/design` wajib tersedia pada production build workforce tetapi tidak muncul pada navigasi produk. Route ini public, `noindex`, lazy-loaded, hanya memakai mock data, tidak menginisialisasi auth/API, dan merender token/component/state coverage. Admin tidak memiliki design-system page terpisah dan selalu menggunakan `packages/ui`. V1 memakai light theme saja; BeUI hanya menjadi referensi motion untuk workflow-relevant interactions dengan source provenance dan notice MIT yang dipertahankan.

### 24.3 Backend Modules

- Auth/Sessions;
- Employees/Accounts;
- XLSX/CSV Imports/Effective Organization/Remediation;
- Account Capability/Department Route/Global Route/Union Provisioning;
- Voice Drafts/Uploads;
- AI Classification/Location Review;
- Routing;
- Voice Lifecycle/Assignments;
- Conversations;
- Closures/Ratings;
- Dashboards;
- Notifications/Push;
- Media;
- Audit;
- Health/Readiness.

Domain mutation lintas Voice, assignment, event, closure, notification, dan audit harus memiliki transaction boundary yang eksplisit.

### 24.4 PostgreSQL

- Frontend tidak pernah terhubung langsung ke database.
- Local development memakai Docker-managed PostgreSQL; host PostgreSQL bukan prerequisite.
- Test database memakai container/disposable database atau schema.
- Compose PostgreSQL dapat pgvector-enabled sesuai `.agent/rules.md`; extension tidak digunakan oleh CARE v1.
- Migration memakai expand/contract dan `prisma migrate deploy` untuk non-local environment.
- Destructive migration satu-step dilarang.

### 24.5 Near-real-time Behavior

- Active detail/inbox/dashboard melakukan bounded polling dengan default configurable 3 detik.
- Notification creation memakai transactional outbox agar perubahan bisnis dan delivery intent konsisten.
- Web Push worker memproses outbox secara idempotent.
- V1 tidak memerlukan WebSocket infrastructure.

### 24.6 Implementation Sequencing

- Backend Phase 6 remediation untuk schema/capability/effective master, XLSX/CSV, routing, Union, AI provider, dashboard authorization, migration, dan OpenAPI wajib complete sebelum frontend implementation dimulai.
- Admin web, workforce role journeys, responsive/PWA behavior, accessibility, generated-client integration, dan two-app browser E2E wajib complete sebelum production application containerization/deployment dimulai.
- Docker-managed PostgreSQL tetap wajib sejak backend development untuk local/integration tests; hal ini adalah development/test infrastructure, bukan production application containerization.
- Production API/workforce/Admin Dockerfiles, dual-host Caddy/remote Compose, release-by-SHA scripts, dan hosted CI/CD dikerjakan setelah Frontend Complete Gate.

---

## 25. File dan Media Storage

### 25.1 Storage

- Media disimpan pada persistent bind-mounted volume di VM, bukan container layer atau PostgreSQL blob.
- Database menyimpan opaque storage key dan metadata, bukan public filesystem path.
- File staging/draft dan final dipisahkan secara logical.
- Serving selalu melalui API authorization; tidak ada public static URL.

### 25.2 Processing Pipeline

1. stream upload dengan total/request limit;
2. verify declared MIME dan magic bytes;
3. decode dengan library yang dibatasi resource;
4. reject malformed/decompression bomb/oversized dimensions;
5. re-encode ke format aman;
6. strip EXIF/metadata;
7. compute checksum dan dimensions;
8. pindahkan atomik ke final storage setelah transaction reference tersedia.

Accepted formats: JPEG, PNG, WebP. SVG, GIF, HEIC, PDF, Office, archive, executable, dan unknown binary ditolak.

### 25.3 Authorization dan Response

- `Content-Type` ditetapkan server dari processed metadata.
- `Content-Disposition`, `nosniff`, private cache control, dan CSP digunakan sesuai context.
- Range/thumbnail support tidak boleh melewati object authorization.
- Private media hanya reporter, authorized Union Head/assigned Officer, dan CARE Admin full read-only scope yang dapat mengakses.

### 25.4 Cleanup

- Orphan temporary upload dibersihkan otomatis.
- Draft media dibersihkan setelah draft expiry 30 hari.
- Business media final tidak dipurge pada v1.
- Cleanup job selalu dry-run capable dan tidak boleh mengikuti symlink keluar storage root.

---

## 26. Security dan Privacy

### 26.1 Application Security

- TLS wajib untuk seluruh non-local traffic.
- Caddy menambahkan HSTS, CSP, frame protection, `X-Content-Type-Options`, Referrer-Policy, dan Permissions-Policy yang sesuai PWA/camera capture.
- Setiap workforce/Admin origin menyediakan same-origin `/api/v1` proxy ke backend yang sama; cookie/CSRF host-scoped dan CORS browser cross-origin tidak diperlukan.
- Semua input divalidasi allowlist di server.
- Output encoding mencegah stored/reflected XSS.
- Raw SQL hanya parameterized dan direview.
- Login, classification, upload, search, message, dan mutation sensitif memiliki rate/size limit.
- Secret, cookie, auth header, password, prompt text, dan Private identity tidak boleh masuk log.

### 26.2 Authorization

- Default deny.
- Account kind/capability/structural position check selalu dikombinasikan object relationship dan overview/detail/action scope.
- Private response memakai separate anonymous, identified-Union, dan full-Admin serializers; optional identity field tunggal dilarang.
- Route scope dihitung server dari snapshot/master; client-supplied manager/handler ID tidak dipercaya.
- File authorization sama ketat dengan parent Voice.
- Admin support action dicatat.

### 26.3 Private Voice Conditional Identity

- Database menyimpan reporter ID untuk ownership, notification, chat, dan rating.
- Consent `SHOW`/`HIDE` disnapshot immutable saat submit.
- Union anonymous API tidak mengembalikan reporter ID, no.reg, nama, division, department, account ID, atau stable cross-Voice alias.
- Union identified API mengembalikan hanya immutable nama/no.reg/division/department submission snapshot.
- CARE Admin API selalu dapat mengembalikan profil reporter lengkap untuk read-only support/audit; setiap access sensitif diaudit.
- Timeline/message reporter pada consent `HIDE` ditampilkan dengan alias per-Voice yang tidak dapat dikorelasikan.
- Search, log, metrics, push, filename, storage key, dan error dilarang membocorkan identity di luar audience policy. Export Private tetap out of scope.
- Database/VM administrator secara teknis dapat mengakses raw storage/database; v1 tidak menyediakan cryptographic anonymity dari infrastructure operator.

### 26.4 Password dan Union Account Security

- Enam karakter tanpa complexity adalah product decision, bukan security recommendation.
- Argon2id, rate limiting, session revocation, TLS, dan forced change menjadi compensating control.
- Tepat tiga Union account individual memperbaiki actor attribution dibanding shared credential; credential/session sharing dilarang.
- MFA dan SSO deferred.

### 26.5 DeepSeek Chat Completions Privacy

- Hanya minimized text payload yang dikirim; dedicated location review hanya memuat area dan detail lokasi.
- Request menetapkan `store: false`; tools, grounding/web search, file/image input, conversation state, `previous_response_id`, dan prompt logging aplikasi tidak digunakan.
- `store: false` tidak boleh dipasarkan sebagai zero-data-retention. Retention, residency, terms/DPA, ownership, quota, dan endpoint provider wajib diverifikasi untuk actual base URL sebelum launch.
- Raw response text tidak disimpan; hanya validated structured result dan metadata aman yang diperlukan untuk audit.

### 26.6 Secret Management

- Runtime secret hanya melalui GitHub environment secrets/secure VM runtime file.
- Secret minimum: database, session/CSRF, auth throttle, bootstrap Admin, DeepSeek API key/base/model config dengan nama env `OPENAI_*`, VAPID private key, SSH deploy material, dan Caddy email.
- Example env hanya memakai placeholder aman.
- Runtime env mode `0600`; log/deployment summary tidak mencetak nilai.

### 26.7 Security Scanning

CI wajib mencakup:

- Gitleaks directory scan termasuk uncommitted pada local parity dan commit scan setelah commit;
- package audit (`pnpm audit --audit-level high`);
- Trivy filesystem dan seluruh runtime image untuk High/Critical;
- actionlint, ShellCheck, Hadolint;
- lockfile/frozen clean install;
- targeted security negative tests.

Repository bersifat private (ADR-0087): CodeQL dan dependency review tidak dijalankan karena membutuhkan GitHub Advanced Security.

---

## 27. Audit Trail

`AuditEvent` append-only minimum menyimpan:

- event ID dan occurred-at UTC;
- actor account ID/account kind/capability/structural position snapshot atau system actor;
- action dan result;
- resource type/ID;
- sanitized change summary;
- reason bila wajib;
- correlation ID;
- source IP dan user agent yang dibatasi/aman;
- session ID hash/reference;
- release SHA.

Event minimum:

- login success/failure/lockout/logout;
- mandatory first-password change, reset/deactivation/session revocation;
- XLSX/CSV import preview/confirm/failure dan authoritative deactivation;
- default/global route change dan remediation resolution;
- derived Section Head capability change akibat snapshot;
- Union account create/reset/level/deactivation dan Union assignment;
- Voice submit/action/assignment/close/rating/reopen;
- classification result/fallback/model config change;
- push subscription lifecycle;
- authorization denial pada sensitive object;
- deployment/release identity tersedia melalui diagnostic, bukan sebagai business audit mutation.

Audit dilarang menyimpan password, cookie, token, full prompt, raw import file, message body, full Voice detail, atau reporter identity pada Private responder view. Timeline bisnis dan security/admin audit adalah konsep berbeda meski dapat berbagi event infrastructure.

---

## 28. Observability dan Operability

### 28.1 Structured Logging

Semua service log JSON ke stdout/stderr dengan:

- timestamp, level, service, environment, release SHA;
- correlation ID;
- method, route template, status, duration;
- safe actor/account reference, account kind, dan capability;
- Voice ID hanya bila tidak menambah Private identity exposure;
- error code/class tanpa secret/PII.

### 28.2 Metrics

Minimum:

- HTTP count/error/latency;
- active session/login failure/rate limit;
- DB pool/latency/error;
- Voice created/status transition/aging per severity/category termasuk Environment/visibility aggregate;
- route unavailable/ambiguous;
- AI success/fallback/invalid schema/latency/token usage/confidence distribution;
- chat and closure counts tanpa message content;
- Web Push attempt/success/permanent/transient failure;
- media upload/process/storage usage;
- outbox lag/retry/dead letter;
- container health/restart.

Metrics Private tidak boleh memakai label reporter atau freeform content.

### 28.3 Health dan Readiness

- `GET /health`: process alive.
- `GET /ready`: database reachable, migration compatible, required configuration valid, storage readable/writable, dan critical initialization selesai.
- DeepSeek provider transient outage tidak mematikan core readiness karena Manual Fallback tersedia; readiness memaparkan degraded dependency secara aman.
- Staging deployment smoke test wajib melakukan live DeepSeek Chat Completions classification/location function-schema check dengan non-sensitive fixture.
- `release.json`/ready memuat release SHA untuk deployment verification tanpa secret.

### 28.4 Operational Diagnostics

Deployment log wajib menunjukkan release SHA, build, migration, service health, smoke result, dan rollback result. External log/metrics platform belum ditentukan; absence of sink tidak menghapus kewajiban structured logs dan metrics.

---

## 29. Performance dan Reliability

Target diuji pada 10.000 active accounts, 50 concurrent users, 50.000 Voice, representative organization snapshots/mappings/messages/attachments/closure cycles, dan staging-like VM.

| Operation                                   | Target                                |
| ------------------------------------------- | ------------------------------------- |
| Common authenticated read                   | p95 ≤ 2 detik                         |
| Standard mutation di luar AI/upload         | p95 ≤ 3 detik                         |
| Dashboard initial query/filter              | p95 ≤ 3 detik                         |
| Active page status propagation              | p95 ≤ 5 detik                         |
| Notification Center creation setelah commit | p95 ≤ 5 detik                         |
| AI classification                           | p95 ≤ 12 detik per successful attempt |
| Server error rate                           | <1% di luar expected 4xx              |

Pagination dan aggregation wajib dilakukan server-side. Browser tidak boleh mengambil seluruh history/media untuk membangun dashboard.

### 29.1 Availability Boundary

- Tidak ada formal uptime SLA.
- Single VM adalah single point of failure.
- Container restart policy dan health check meningkatkan recoverability proses, bukan HA.
- Tidak ada backup, RPO, RTO, replica, failover, atau disaster recovery.

---

## 30. Deployment Topology

### 30.1 Environment Isolation

Staging dan production masing-masing memakai VM terpisah. Setiap environment menjalankan satu Compose project:

- Caddy;
- CARE workforce web;
- CARE Admin web;
- CARE API;
- PostgreSQL;
- operational one-shot services untuk migration/bootstrap bila diperlukan.

Persistent path minimum:

- PostgreSQL data;
- CARE media;
- Caddy data/config;
- deployment state dan releases.

Tidak ada database, media volume, secret, certificate state, atau Compose project name yang dibagi antar-environment.

### 30.2 Staging

- Workforce origin: `https://satucare.com`.
- Admin origin: `https://admin-pad.satucare.com`.
- Setiap origin melayani frontend masing-masing dan same-origin `/api/v1` proxy ke CARE API yang sama.
- Cookie/session/CSRF host-scoped; browser tidak memakai cross-origin API calls.
- Staging memiliki database/media/DeepSeek provider/VAPID credential sendiri.

### 30.3 Production

- Domain production workforce/Admin belum ditentukan dan menjadi placeholder `PRODUCTION_CARE_DOMAIN` serta `PRODUCTION_CARE_ADMIN_DOMAIN`.
- Production deploy tidak boleh aktif sampai VM, kedua DNS/TLS reachability, GitHub environment, runtime secrets, DeepSeek provider, dan VAPID tervalidasi.
- Push/PR ke `main` menjalankan CI, tetapi tidak memiliki production deployment caller pada scope saat ini. Aktivasi production baru dapat ditambahkan pada pekerjaan production readiness setelah seluruh prerequisite tersedia.

### 30.4 Caddy

- Automatic HTTPS dan certificate state pada persistent volume.
- Kedua host mem-proxy `/api/*` ke API; route lain ke workforce SPA atau Admin SPA sesuai host.
- Security headers workforce membolehkan service worker/manifest/same-origin API dan image blob preview; Admin host tidak membolehkan service worker/offline cache.
- API/media tidak boleh di-cache public.
- Caddy dimulai/diupdate terakhir setelah API/web healthy.

---

## 31. CI/CD dan Release

### 31.1 Branch Behavior

Push/PR ke `staging`:

1. menjalankan seluruh CI/security checks;
2. push yang sukses dan masih menjadi HEAD terbaru auto-deploy ke staging;
3. menjalankan migration, health/readiness, two-origin smoke, dan live DeepSeek Chat Completions contract check;
4. melakukan automatic code rollback bila candidate gagal dan previous release tersedia.

> **Live DeepSeek Chat Completions contract check bersifat advisory pada auto-deploy (ADR-0015).**
> `live-provider-smoke` tetap dijalankan pada setiap auto-deploy dan hasilnya dicatat
> pada `shared/deployment-state/live-provider-smoke.result` serta deployment log,
> tetapi kegagalannya tidak menggagalkan candidate dan tidak memicu rollback:
> provider AI yang tidak dapat dijangkau hanya menurunkan klasifikasi ke Manual
> Fallback dan location review ke degraded state (PRD §13.5/§28.3). Seluruh gate
> lain (build, migration, health/readiness, web, Caddy, dan two-origin smoke) tetap
> blocking terhadap rollback. Live smoke yang `failed` tetap tidak memenuhi release
> readiness §39 dan acceptance §33.4/§34.7 sampai lulus.

Push ke `main`:

1. menjalankan checks yang sama;
2. tidak memanggil production deployment;
3. production auto-deploy, smoke, dan rollback tetap pending sampai production readiness selesai dan workflow caller terpisah disetujui.

Repository rule menetapkan commit default hanya ke `staging` kecuali branch lain diminta.

### 31.2 Required Checks

- `pnpm install --frozen-lockfile` dari clean artifact state;
- formatting, lint, typecheck;
- Vitest unit dan PostgreSQL integration;
- OpenAPI/generated-client drift;
- production build workforce/Admin/API;
- Compose config dan Docker image build;
- fresh migration dan previous-SHA upgrade;
- destructive migration detection;
- Playwright responsive/browser E2E;
- deployment script tests/rehearsal;
- Gitleaks, dependency audit, Trivy;
- actionlint, ShellCheck, Hadolint, `bash -n`;
- `git diff --check`.

Exact commands dan pinned versions wajib direkonsiliasi dengan `.github/workflows/*` ketika workflow dibuat/diubah. ADR-0047 dan `.agent/rules.md` menetapkan shared validation contract: local checks
bersifat scoped dan native, sedangkan exact-SHA hosted release gate tetap lengkap.
Screenshot merupakan capture untuk inspeksi manusia dan Actions artifact, bukan
perbandingan piksel lintas platform. Assertion perilaku, aksesibilitas dan layout
tetap menjadi gate.

### 31.3 Release Mechanics

Adaptasi pola `supplier-henkaten`:

- immutable release directory berdasarkan full Git SHA;
- remote deploy lock dan high-water run number;
- archive checksum dan safe-path validation;
- secure runtime env rendering;
- preflight Docker/Compose/disk/path/domain;
- build/pull dan startup PostgreSQL → migrate/bootstrap → API → workforce/Admin web → Caddy;
- per-service health wait;
- smoke check kedua origin, API, release identity, host-scoped auth boundary, storage, dan DeepSeek staging fixtures;
- atomic `current` symlink/release pointer;
- retain source/runtime env candidate, previous, dan hingga total lima release;
- setelah smoke dan aktivasi berhasil, hapus semua image CARE yang tidak direferensikan container, termasuk image release yang source-nya masih retained;
- cleanup mengenali legacy CARE repository sebelum build dan label kepemilikan pada image baru; image aplikasi lain, shared image, serta volume/data persisten wajib dilindungi;
- rollback memakai rebuild source retained sebelum startup; cleanup failure terlihat sebagai deployment failure tanpa rollback release sehat;
- build deployment/rollback memakai builder khusus CARE per environment; setelah aktivasi sukses, unused build cache builder tersebut dihapus;
- cleanup legacy cache default builder hanya mencakup private/reclaimable record dari perintah package CARE dan turunannya; shared/active/unknown cache dan data aplikasi lain wajib dilindungi.

Web Push canary tersedia sebagai operational one-shot profile yang memilih satu subscription staging aktif berdasarkan exact endpoint hash, mengirim payload generik teredaksi melalui delivery helper CARE, dan memverifikasi penerimaan provider serta pembaruan `lastSuccessAt`. Canary dijalankan manual oleh operator dan bukan automated test, deployment smoke, atau syarat auto-deploy. Tidak ada callback/service tambahan.

### 31.4 Migration dan Rollback

- Migration forward-only dan expand/contract.
- `prisma migrate reset`, destructive down migration, atau production database reset dilarang.
- Code rollback tidak melakukan database rollback.
- Candidate code harus backward-compatible dengan schema yang sudah ter-migrate.
- Tanpa backup, destructive migration/operator error tidak dapat dipulihkan; CI prevention wajib tetapi bukan recovery.

---

## 32. Backup, Recovery, dan High Availability

Keputusan v1:

- tidak ada database backup;
- tidak ada media backup;
- tidak ada WAL archive/PITR;
- tidak ada restore procedure;
- tidak ada RPO/RTO;
- tidak ada replica/failover;
- tidak ada multi-node/HA.

Konsekuensi:

- disk/VM/volume failure, operator error, compromise, atau destructive migration dapat menghilangkan seluruh data secara permanen;
- retensi tanpa batas hanya berlaku selama storage bertahan;
- release rollback tidak memulihkan data;
- posture ini bertentangan dengan durability yang lazim diharapkan dari aplikasi enterprise.

Risiko diberi status **Critical / Accepted by product decision** dan wajib memperoleh persetujuan tertulis sebelum production go-live. CARE tidak boleh dipasarkan atau didokumentasikan memiliki disaster recovery.

---

## 33. Testing Strategy

### 33.1 Unit — Vitest

Minimum:

- password/first-login/reset/session rules, termasuk restriction dari account flag untuk setiap sesi sampai password diganti;
- account-kind/capability/object permission matrix dan tiga Private serializer variants;
- XLSX sheet serta XLSX/CSV header/row/effective-diff/default/global route/remediation validation;
- AI function-call parsing, no-fixed-priority behavior, confidence/fallback, location hash invalidation/acknowledgment;
- severity rubric fixtures;
- seluruh lifecycle transition dan invalid transition;
- assignment/reassignment constraints;
- closure/rating/reopen cycle;
- notification audience/redacted push payload;
- cursor/filter/sort helpers;
- media validation policy dan safe storage path.

### 33.2 Integration — Real PostgreSQL Container

- Prisma fresh/upgrade migrations;
- Employee/OrganizationSnapshot/OrganizationUnit/account capability uniqueness dan foreign keys;
- XLSX/CSV import preview/atomic confirm/idempotency/rollback/deactivation/remediation;
- current-schema-to-v1.1 expand/contract backfill preserving every historical ID/PIC/event;
- concurrent submit dan human-readable ID sequence;
- route mutation vs active submission;
- concurrent proceed/assign/close/reopen races;
- optimistic version/idempotency behavior;
- append-only VoiceEvent/AuditEvent/Message/Closure/Rating;
- transaction consistency Voice + event + notification + outbox;
- account reset/session revocation;
- aggregate/detail/action scope isolation dan consent-aware Private/Admin identity contracts;
- media metadata/reference cleanup;
- dashboard aggregate/filter/pagination;
- readiness dependency behavior.

### 33.3 E2E — Playwright

Minimum journeys:

1. Admin bootstrap/login pada Admin origin dan forced account workflows.
2. XLSX/CSV invalid/valid preview, authoritative confirm, diff, remediation, dan preserved leading-zero no.reg.
3. Default PIC, PIC global, serta exactly-one-Head/two-Officer setup.
4. Monthly snapshot deactivation dan legacy handler menyelesaikan Voice aktif tanpa menerima Voice baru.
5. Member first login wajib mengganti password sebelum masuk aplikasi (tanpa defer), sama seperti Union/Admin; pilihan awal Private/General memakai copy final.
6. General Safety/Environment/Facility → AI Preview → satu PIC global lintas area.
7. Work Difficulty → composite department Head/default PIC; `Department=14` dan missing route preserve draft.
8. AI timeout/low confidence → General category+severity atau Private severity Manual Fallback.
9. Automatic location warning, hash invalidation, confirmation acknowledgment, dan provider-degraded non-blocking path.
10. Private → Union Head → assign Union 1/2; reassign setelah progress ditolak.
11. Private consent `HIDE` anonymous to Union/full to Admin; consent `SHOW` full workforce profile to Union/Admin.
12. Manager/Section Head ask, chat, proceed, assign/reassign, dan close sesuai target/global route scope.
13. Manager division aggregate tanpa detail leakage; department/special route detail/action boundary.
14. Division/Deputy/Pjt. Head global aggregate + own-division detail read-only.
15. Director dan Union General global aggregate/detail read-only.
16. Rating 1–2 feedback/reopen dan rating 3–5 behavior.
17. Multiple closure/rating/reopen cycle mempertahankan history.
18. Notification center dan redacted Web Push.
19. Workforce offline shell/read cache; Admin dan seluruh mutation tetap network-only.
20. Two-origin host isolation, unauthorized/IDOR/media denial, responsive/no-overflow/accessibility.

### 33.4 AI Contract Validation

- Tidak ada labeled dataset atau statistical accuracy/recall launch gate untuk v1.
- Deterministic fixtures mencakup seluruh category termasuk Environment, severity, multi-topic tanpa fixed priority, ambiguous content, informal Indonesian, provider failure/refusal/incomplete, invalid schema, low confidence, Private nullable category, dan location review.
- Unit/contract tests memverifikasi Chat Completions request shape, non-thinking mapping, forced named functions, prompt version, local schemas tanpa `rationaleCode`, timeout/retry, malformed function output, location cache/acknowledgment, dan Manual Fallback.
- Live DeepSeek test memakai content Indonesia non-sensitive untuk memverifikasi configured base URL/key/model, `/chat/completions`, classification/location function schemas, timeout behavior, dan output compatibility; smoke ini tidak mengukur statistical accuracy.
- Backend tetap memilih actual route account secara deterministik dan tidak menerima user/Manager identifier dari AI.

### 33.5 Security Negative Tests

- Member A tidak membaca/mengubah Member B.
- Manager tidak membaca detail di luar department/explicit route meskipun aggregate division tersedia.
- Section Head tidak bertindak tanpa assignment.
- Union tidak melakukan General action dan Union Officer tidak membaca unassigned Private.
- Private `HIDE` tidak membocorkan identity kepada Union; `SHOW` hanya memuat contracted profile snapshot.
- CARE Admin Private response memuat full identity hanya bila reporter menampilkannya; bila disembunyikan hanya alias (§50). Tetap read-only dan access diaudit.
- Client tidak dapat spoof reporter, route Manager, severity source, handler, status, closure actor, atau role.
- CSRF, CORS, over-posting, mass-assignment, XSS, SQL injection, path traversal, SSRF push endpoint, malicious image, decompression bomb, stale version, dan duplicate mutation ditolak.
- Disabled/reset account/session tidak dapat melanjutkan action.

### 33.6 Performance dan Deployment Tests

- Load baseline pada 10.000 accounts, 50 concurrent users, dan 50.000 Voice memenuhi target p95/error.
- Dashboard/inbox tetap memakai index/pagination representatif.
- Compose config, image build, non-root runtime, health/readiness, fresh/upgrade migration, routing, release identity, persistent volume, and code rollback rehearsal lulus.
- Linux deployment harness menguji real `flock`; macOS result bersifat supplemental.

---

## 34. Acceptance Criteria v1.1

### 34.1 Identity, Organization, dan Provisioning

- [ ] Satu upload `.xlsx` atau UTF-8 `.csv` authoritative memakai tujuh header legacy atau delapan header dengan Birth Date; XLSX memakai sheet `MFG + QD`; preview/confirm/history/audit tidak menyimpan raw production PII di Git.
- [ ] Preview memperlihatkan create/update/deactivate, perubahan posisi/unit, route gap, mapping PIC invalid, dan Union account gap; confirm berlaku atomik.
- [ ] Leading-zero no.reg dipertahankan dan monthly snapshot menonaktifkan account yang hilang serta mencabut session-nya.
- [ ] Capability diturunkan dari posisi struktural dan route assignment tanpa menghilangkan capability Member.
- [ ] Department Head aktif otomatis menjadi Manager; department tanpa Department Head dapat memperoleh default PIC yang ditunjuk Admin.
- [ ] Enam kategori default aktif, fixed target memakai exact composite unit, dan category route gap muncul sebagai remediation issue.
- [ ] Tepat satu Union Head dan dua Union Officer dikelola Admin di luar workbook.
- [ ] Username/password awal dan forced change bekerja untuk setiap account kind; tidak ada account kind yang dapat menunda, setiap sesi tetap restricted sampai password diganti, dan Admin reset mencabut session.
- [ ] Section Head candidates sepenuhnya read-only dan diturunkan dari snapshot organisasi aktif; tidak ada promote/transfer/remove manual.
- [ ] Perubahan snapshot atau route tidak menulis ulang reporter, route owner, assignment, actor, closure, atau PIC historis.

### 34.2 Create, AI, dan Routing

- [ ] Form dimulai dengan pilihan Private Voice atau General Voice dan photo limits tervalidasi frontend/backend.
- [ ] Private mewajibkan pilihan `Tampilkan nama = Ya/Tidak`; snapshot consent dan profil yang boleh ditampilkan immutable setelah submit.
- [ ] Preview menampilkan seluruh field, severity, category bila General, visibility, source classification, dan warning lokasi terbaru.
- [ ] Official OpenAI JavaScript SDK memakai `chat.completions.create`, `/chat/completions`, DeepSeek `thinking.disabled` untuk effort `none`, named tool choice ketika didukung provider, exact-one-tool fail-closed validation, payload tereduksi, dan function arguments tervalidasi lokal.
- [ ] General menghasilkan category termasuk `ENVIRONMENT` dan severity; Private menghasilkan severity dengan category `null`.
- [ ] Tidak ada category priority tetap; low confidence, ambiguity, refusal, incomplete response, timeout, atau invalid schema masuk Manual Fallback yang sesuai jenis Voice.
- [ ] Location review otomatis menghasilkan `COMPLETE | INCOMPLETE | UNKNOWN`, warning, dan maksimal tiga pertanyaan saran tanpa memblokir form saat provider gagal.
- [ ] Review `INCOMPLETE` memerlukan acknowledgment pada snapshot terbaru sebelum submit; perubahan lokasi membatalkan review/acknowledgment lama.
- [ ] Private selalu menuju Union Head tanpa AI category routing.
- [ ] Safety/Environment/Fasilitas Umum menuju Plant GA & SHE, Facility Repair menuju Smart Plant Facility Mfg, dan Work Difficulty/Kesejahteraan mengikuti department reporter melalui PIC aktif saat submit.
- [ ] Admin dapat menambah, merevisi, archive/reactivate kategori; Definition/Examples terurut tidak dapat mengubah core prompt/tool wrapper; histori Voice mempertahankan nama dan PIC snapshot.
- [ ] Department picker melakukan search/pagination dan exact division filter di server; tabel kategori menampilkan department, PIC/No. Reg, health, status, serta revision history.
- [ ] `Department=14` atau route General yang tidak sah menolak submit tanpa menghilangkan draft dan memberi remediation yang jelas; Private tetap tersedia.

### 34.3 Privacy dan Authorization

- [ ] General list/detail/action mengikuti scope terpisah untuk Member, Section Head, Manager/Department Head, leadership, Director, Union, dan CARE Admin.
- [ ] Aggregate endpoint tidak membocorkan judul, reporter, Voice ID, atau detail lain di luar detail scope actor.
- [ ] Private hanya dapat dibaca reporter, Union Head, assigned Union Officer, dan CARE Admin sesuai scope masing-masing.
- [ ] Consent `Tidak` menghasilkan DTO anonim tanpa identity field bagi Union; consent `Ya` menampilkan nama, no.reg, division, dan department.
- [ ] CARE Admin selalu memperoleh content serta profil reporter lengkap secara read-only; akses tersebut diaudit.
- [ ] Push, log, audit summary, dan media metadata tidak membocorkan identitas Private di luar contract actor.
- [ ] Media selalu memeriksa parent authorization.
- [ ] Seluruh role/object negative tests lulus.

### 34.4 Lifecycle, Chat, dan Assignment

- [ ] Status hanya Open/Direspon/In Progress/Closed.
- [ ] Monitor, proceed dengan keterangan wajib, assign, reassign, close, dan reopen mengikuti transition matrix.
- [ ] Direspon/In Progress menampilkan PIC/current handler sesuai privacy.
- [ ] Reassign hanya sebelum In Progress.
- [ ] Union Head menjadi route owner semua Private dan hanya Head dapat assign/reassign Union 1/2 sebelum In Progress.
- [ ] Union Officer hanya melihat/menangani Private yang ditugaskan; Manager atau active handler dapat close General dan Head/assigned Officer dapat close Private sesuai object scope.
- [ ] Close dari Open/Direspon ditolak; hanya In Progress yang dapat ditutup.
- [ ] Penanganan Khusus tidak menyimpan durasi, wajib alasan 1–500 karakter, tombolnya berlabel Simpan, tetap status Diproses dengan badge, dan tidak memicu pengingat/Terlambat.
- [ ] Close ditolak selama Penanganan Khusus; terbuka setelah target hari ditetapkan (konversi satu kali, satu arah).
- [ ] Reporter melihat badge dan alasan Penanganan Khusus; dashboard menghitung Penanganan Khusus terpisah dari Tepat waktu/Terlambat.
- [ ] Chat immutable dengan image attachment dan notification.
- [ ] Timeline actor/timestamp/event lengkap dan append-only.

### 34.5 Closure, Rating, dan Reopen

- [ ] Close ditolak tanpa note; foto opsional maksimum lima processed evidence photo.
- [ ] Closure history immutable.
- [ ] Rating 1–2 wajib feedback dan dapat reopen.
- [ ] Rating 3–5 comment opsional dan tidak menawarkan reopen.
- [ ] Reopen kembali Diproses pada PIC aktif terakhir dan membuat cycle baru.
- [ ] Multiple cycle tidak menimpa closure/rating sebelumnya.
- [x] Close membuka jendela review 2 hari: cycle `PENDING` dengan `reviewDeadline` dan label "Menunggu Penilaian" beserta countdown pada detail reporter.
- [x] Rating ≥3, rating ≤2 tanpa reopen, atau lewatnya jendela tanpa rating menyelesaikan cycle `ACCEPTED`; rating pada cycle yang sudah ber-rating ditolak (tanpa double-rate).
- [x] Rating ≤2 + reopen dalam jendela menandai cycle `REJECTED`, mengembalikan Voice ke Diproses dengan badge "Dibuka kembali", dan close berikutnya memulai cycle `PENDING` baru.
- [x] Worker auto-accept mengubah cycle expired menjadi `ACCEPTED`, menambah event `AUTO_ACCEPTED` system-generated, dan menotifikasi reporter serta PIC penutup; tick idempoten.
- [x] Setelah auto-accept, rating terlambat masih dapat dikirim sebagai masukan tanpa opsi reopen dan tanpa mengubah `reviewResolvedAt`; reopen ditolak dengan `REOPEN_NOT_ALLOWED`.
- [x] Member Home menampilkan card "Menunggu penilaian Anda" dengan jumlah dan akses langsung ke Voice yang menunggu rating.

### 34.6 Dashboard, Frontend, PWA, dan Notification

- [ ] Aggregate overview, scoped list/detail, dan action authorization dipisahkan dan sesuai matriks Section 17.
- [ ] Grafik minimum mencakup status, severity, category termasuk Environment, trend waktu, dan breakdown division/department sesuai aggregate scope.
- [ ] Manager mendapat aggregate satu divisi, detail department sendiri, serta operational inbox terpisah untuk global/default route yang menjadi tanggung jawabnya.
- [ ] Division/Deputy/Pjt. Head, Director, dan Union memperoleh General read-only sesuai scope; Private mengikuti scope Union khusus, kecuali Director yang membaca seluruh Private read-only dengan audit (§18.8.7).
- [ ] Inbox severity-first lalu newest dengan server pagination/filter.
- [ ] Notification Center authoritative dan push best-effort/redacted.
- [ ] Web Push aktif secara default setelah login pada perangkat yang mendukung; switch-off di kartu push diingat per akun per perangkat sampai login berikutnya (ADR-0073, ADR-0076).
- [ ] Session tetap masuk sampai logout untuk semua akun; tombol Keluar di aplikasi workforce meminta konfirmasi dengan peringatan notifikasi (ADR-0076).
- [x] Workforce app dan Admin app memakai generated OpenAPI client bersama tetapi dipisahkan sebagai deployment/origin berbeda.
- [x] Workforce PWA foundation installable dan update-safe; Admin app bukan PWA/offline surface.
- [x] Offline state jelas dan tidak membuat queued mutation.
- [ ] Two-app responsive/accessibility matrix lulus.

### 34.7 Non-Functional dan Delivery

- [ ] Performance baseline memenuhi Section 29.
- [ ] Unit, integration, E2E, AI contract validation, security, migration, build, dan deployment checks lulus.
- [ ] Push `staging` auto-deploy ke `satucare.com` dan `admin-pad.satucare.com` setelah green CI.
- [x] Push/PR `main` menjalankan checks tanpa production deployment caller; production activation tetap diblokir sampai prerequisite lengkap.
- [ ] Release-by-SHA, health/readiness, smoke, dan code rollback rehearsal lulus.
- [ ] Critical Accepted Risks memperoleh approval sebelum production.

---

## 35. Success Metrics

- 100% Voice memiliki immutable reporter ownership, organization/route/PIC snapshot, Private identity consent, classification source, status, dan submitted timestamp sesuai jenis Voice.
- 100% transition memiliki actor, account kind/capability/structural-position snapshot yang relevan, timestamp, dan event.
- 100% Closed Voice memiliki note dan minimal satu evidence.
- 100% rating 1–2 memiliki feedback.
- 0 unauthorized cross-user/route/private identity exposure.
- 0 duplicate business mutation dari idempotent retry.
- 0 Voice baru tanpa valid route owner/handler relationship; legacy handler hanya mempertahankan akses terbatas pada Voice aktif yang telah ditangani.
- 0 unresolved route gap sebelum General submission; seluruh gap import tercatat pada remediation queue.
- Notification Center record tercipta untuk 100% required business events.
- Deterministic AI contract fixtures dan live structured-output smoke lulus sebelum model/prompt promotion.
- Performance target p95 dan error rate dipenuhi pada baseline.

Adoption, average verification time, average closure time, reopen rate, rating distribution, dan aging per severity dipantau setelah rollout; target numerik bisnis ditetapkan setelah baseline nyata tersedia.

---

## 36. Explicit Out-of-Scope v1

- public/social General Voice feed;
- multi-PIC parallel ownership atau multi-department approval;
- cancel, withdraw, reject, delete, atau edit immutable Voice;
- email, SMS, WhatsApp, Teams, Slack, atau webhook notification;
- native iOS/Android app;
- offline draft/mutation queue/background sync;
- PDF, Office, video, audio, GIF, HEIC, atau arbitrary document attachment;
- email/OTP recovery; reset mandiri berbasis DOB sudah termasuk scope sesuai §8.4;
- SSO/SAML/OIDC, MFA, SCIM;
- AI analysis terhadap foto/chat/identity;
- AI auto-response atau automatic closure;
- export/report builder/BI integration;
- backup, PITR, restore, DR, HA, replica, multi-region;
- managed object storage/database;
- legal case management atau emergency dispatch integration.

---

## 37. Risiko dan Mitigasi

| Risiko                                                                  | Severity | Status          | Mitigasi/konsekuensi v1                                                                            |
| ----------------------------------------------------------------------- | -------- | --------------- | -------------------------------------------------------------------------------------------------- |
| Tidak ada backup/recovery                                               | Critical | Accepted        | Pencegahan destructive action, expand/contract, health checks; data tetap dapat hilang permanen    |
| Retensi tanpa batas pada local volume                                   | High     | Accepted        | Storage metrics/alerts dan capacity review; tidak ada purge otomatis                               |
| Single VM menjadi single point of failure                               | Critical | Accepted        | Restart/health/readiness; bukan HA                                                                 |
| Password minimum enam karakter tanpa complexity                         | High     | Accepted        | Argon2id, TLS, rate limiting, forced change, session revocation                                    |
| Salah konfigurasi tiga akun Union/berbagi credential                    | High     | Mitigated       | Exactly-one-Head/two-Officer constraint, individual session/audit, forced change, access review    |
| Admin membaca isi dan identitas Private Voice                           | High     | Accepted        | Read-only authorization, least privilege, access audit, dan negative tests                         |
| Infrastructure operator dapat mengakses raw Private mapping             | High     | Accepted        | Restricted VM/DB access; cryptographic anonymity deferred                                          |
| AI salah category/severity/location review                              | High     | Mitigated       | Structured schema, threshold/fallback, advisory warning, fixtures, dan deterministic account route |
| Self-reported confidence tidak terkalibrasi sempurna                    | Medium   | Accepted        | Configurable threshold, mandatory fallback, and deterministic boundary tests                       |
| Endpoint/model DeepSeek memiliki residency/retensi yang belum disetujui | High     | Open governance | Base URL/model/key tanpa production default, payload minimization, dan approval launch             |
| DeepSeek provider outage/429                                            | Medium   | Mitigated       | Timeout/retry terbatas dan Manual Fallback; location review non-blocking                           |
| Snapshot organisasi bulanan terlambat/salah                             | High     | Mitigated       | Preview/diff, atomic confirm, remediation queue, audit, dan legacy-handler preservation            |
| Web Push tidak terkirim/terlambat                                       | Medium   | Accepted        | Notification Center authoritative dan delivery retry/metrics                                       |
| Media berbahaya/oversized                                               | High     | Mitigated       | Decode/re-encode, EXIF strip, limits, authorized serving                                           |
| Production deployment diaktifkan sebelum prerequisite lengkap           | High     | Mitigated       | `main` hanya CI; caller production tidak tersedia sampai readiness dan approval                    |
| Migration gagal tanpa backup                                            | Critical | Accepted        | Forward-only expand/contract dan fresh/upgrade tests; recovery tidak tersedia                      |

---

## 38. External Dependencies dan Launch Blockers

Staging/production membutuhkan:

- authoritative workforce workbook sesuai contract `MFG + QD`, designated data owner, dan monthly publication process;
- designated CARE Admin, default/global PIC mapping owner, serta pemilik individual Union Head/Union 1/Union 2;
- `OPENAI_BASE_URL`, `OPENAI_MODEL`, `OPENAI_API_KEY`, reasoning effort, timeout/threshold, quota, dan server-only secret per environment;
- approval terms/DPA, residency, retention, dan privacy posture untuk configured DeepSeek endpoint/model;
- VAPID contact subject per environment; key pairs are generated by the project CLI and private keys remain runtime secrets;
- staging VM, deploy user, SSH known-hosts/key, DNS, ports, Caddy email, dan runtime secrets;
- production VM, workforce/admin domains, DNS, GitHub environments, dan runtime secrets;
- Android Chrome/Edge dan iOS/iPadOS Home Screen devices untuk UAT;
- written approval atas no-backup/no-DR, password policy, Admin full Private access, dan permanent logical retention;
- operational owner untuk incident, deployment, storage capacity, access review, monthly organization data, dan AI cost/quota.

Secret value, actual production PII, IP, dan private key dilarang ditulis pada repository documentation.

---

## 39. Release Readiness Checklist

V1 siap production bila:

1. seluruh acceptance criteria wajib lulus;
2. tidak ada unresolved Critical/High security finding;
3. deterministic Chat Completions fixtures dan live staging classification/location function-call smoke lulus dengan external config;
4. capability/scope/privacy/conditional-Private-identity negative tests lulus;
5. PostgreSQL fresh dan previous-release upgrade lulus;
6. performance baseline lulus;
7. workforce current real-device PWA/push/offline dan Admin responsive UAT lulus; iOS 11.3 legacy divalidasi melalui automatic compatibility gate, bukan real-device acceptance;
8. kedua staging origin lulus host-isolation, auto-deploy, release identity, smoke, dan rollback rehearsal;
9. production workforce/admin domains, VM, DNS, secrets, OpenAI config, dan VAPID tersedia;
10. authoritative XLSX/CSV UAT, monthly diff, Union setup, dan route remediation lengkap;
11. critical accepted risks disetujui secara tertulis;
12. incident/deployment/storage owner ditetapkan.

---

## 40. Keputusan Produk yang Dikunci

- Workforce PWA dan Admin React app adalah dua frontend/deployment terpisah dengan satu backend dan generated OpenAPI client bersama.
- Lima area tetap.
- Satu file `.xlsx` atau UTF-8 `.csv` authoritative memakai tujuh header legacy atau delapan header dengan Birth Date; XLSX memakai sheet `MFG + QD`; Section Head dan posisi struktural diturunkan dari monthly snapshot, bukan dikelola Manager.
- Workforce master diimpor melalui Admin UI dan tidak disimpan di Git; tiga akun Union dikelola Admin di luar workbook.
- First login/reset memakai username/no.reg sebagai temporary password dan wajib change.
- Tidak ada account kind yang boleh menunda change password; **Lain kali** dihapus (ADR-0066) dan sesi dengan account flag aktif tetap restricted sampai password diganti.
- Department Head dan Manager interchangeable; Department Head aktif otomatis menjadi Manager department-nya.
- Department tanpa Department Head dapat memakai default PIC yang dipilih Admin dari karyawan aktif; kandidat assignment tetap Section Head pada department target.
- Katalog kategori General Voice bersifat database-driven, berversi, archive-only, dan dimulai dengan enam stable key yang ditetapkan pada §1.1.
- Category route memilih fixed exact department atau related reporter department; PIC efektif berasal dari Department Head/default PIC aktif saat submit. `Department=14` tidak memiliki route General yang sah.
- Private selalu menuju Union Head; Union Officer hanya menangani assignment-nya.
- Private menyimpan immutable identity-consent snapshot: Union melihat identity hanya bila consent `Ya`, dan CARE Admin mengikuti pilihan yang sama: profil lengkap read-only bila consent `Ya`, alias bila `Tidak` (§50).
- General bukan public feed.
- Union memakai tepat satu akun Head dan dua akun Officer dengan operator attribution individual.
- AI memakai official OpenAI JavaScript SDK untuk OpenAI-compatible Chat Completions. DeepSeek `deepseek-v4-flash` dan local `inclusionAI/Ling-3.0-tiny-fp8` didukung; reasoning kosong adalah provider default, sedangkan DeepSeek non-thinking memakai `none` eksplisit. Admin dapat mengaktifkan encrypted runtime override tanpa restart, dengan environment sebagai fallback.
- AI high-confidence read-only; failure/low-confidence wajib Manual Fallback reporter.
- Alias kategori reporter pada workforce bersifat presentation-only:
  `ENVIRONMENT` → `Lingkungan` dan `FACILITY_REPAIR` → `Perbaikan Fasilitas`;
  stable key, katalog Admin, prompt AI, dan snapshot persistence tidak berubah.
- Preview route yang siap memakai `PIC Terkait` untuk General dan `Komite` untuk
  Private; label implementasi route tidak ditampilkan kepada reporter.
- Tidak ada category priority tetap; General memilih kategori utama berdasarkan konteks dan Private tidak menghasilkan kategori.
- Location review otomatis bersifat advisory; warning incomplete memerlukan acknowledgment snapshot terbaru tetapi provider failure tidak memblokir submit.
- Empat status saja; Penanganan Khusus (§15.5) adalah jenis target/badge, bukan status; reopen adalah event menuju Diproses dengan PIC terakhir. Hasil review penutupan adalah state `ClosureReviewState` pada `ClosureCycle` (PENDING/ACCEPTED/REJECTED) yang ditampilkan sebagai label turunan, bukan status kelima.
- Reassign hanya sebelum In Progress.
- Handover hanya untuk current route-owning Manager pada General Voice `OPEN` atau `RESPONDED` yang belum ditugaskan; dapat berulang dan memindahkan operational category + route owner tanpa mengubah immutable submission classification. Handover dihitung sebagai respons: status menjadi Direspon, chat dibuka dengan pesan sistem "Diteruskan ke [Department]", dan pelapor diberi notifikasi. Manager sumber tetap dapat membaca Voice (baca-saja). Serah ke CARE Admin tetap hanya dari Terbuka (§43.5).
- Detail tiap handover Manager dapat dibaca PIC sumber, PIC tujuan, dan CARE Admin; reporter, leadership, dan pembaca lain hanya menerima metadata sanitasi. PIC baru menerima notifikasi handover; pelapor menerima notifikasi generik tanpa catatan handover.
- Hanya PIC (yang menekan Proses atau ditugaskan) yang dapat close dari In Progress; Voice lama tanpa PIC tetap dapat ditutup route owner. Closure note wajib dan foto opsional (§43.5).
- Rating disimpan per closure cycle; rating 1–2 wajib feedback dan dapat reopen hanya dalam jendela review 2 hari setelah close; lewat jendela tanpa rating, Voice diterima otomatis (worker) dan rating terlambat masih dapat dikirim sebagai masukan tanpa reopen (§17.4).
- Notification Center authoritative; Web Push best-effort.
- Gambar saja; media authorized dan sanitized.
- Offline mutation tidak didukung.
- Permanent logical retention tanpa backup/DR/HA.
- Single VM terpisah per environment.
- Backend v1.1 remediation/re-freeze wajib lulus sebelum frontend dimulai, lalu Frontend Complete → production containerization/deployment.
- Staging memakai `satucare.com` dan `admin-pad.satucare.com`; kedua production domain merupakan external dependency.
- Push `staging` menjadi trigger deployment staging setelah seluruh checks hijau dan candidate masih menjadi branch HEAD.
- Push/PR `main` hanya menjalankan CI pada scope saat ini; production deployment caller belum tersedia.
- Web Push canary adalah operasi staging manual, bukan automated test, deployment smoke, atau auto-deploy gate.

---

## 41. Manager-to-Manager General Voice Handover

Bagian ini adalah kontrak normatif fitur handover dan melengkapi persona,
permission matrix, routing, lifecycle, API, privacy, audit, UX, serta acceptance
criteria pada bagian sebelumnya. Bila istilah kategori pada daftar/dashboard
tidak dibedakan, istilah tersebut berarti **current operational category**.

### 41.1 Persona, Permission, dan Lifecycle

- Hanya akun aktif dengan capability `MANAGER` yang sekaligus merupakan
  `routeOwnerId` terkini dapat memulai handover.
- Voice wajib `GENERAL`, `OPEN`, dan `currentHandlerId=null`. Handover tidak
  tersedia untuk reporter, Section Head, Union Head/Officer, leadership,
  CARE Admin, previous PIC, Private Voice, atau status `RESPONDED`,
  `IN_PROGRESS`, dan `CLOSED`.
- Transfer mempertahankan `status=OPEN`, `handlerType=MANAGER`, dan
  `currentHandlerId=null`; Voice version bertambah satu. Voice dapat berpindah
  A→B→C tanpa batas khusus selain lifecycle dan konfigurasi aktif.
- Ask, Proceed, Assign, dan Handover berkompetisi pada transaction-level row
  lock dan expected version yang sama; tepat satu aksi paralel boleh berhasil.

### 41.2 Kategori dan Routing

- `Voice.categoryId/categoryKey/categoryNameSnapshot` adalah klasifikasi saat
  submit dan immutable. `currentCategoryId/currentCategoryKey/
currentCategoryNameSnapshot` adalah kategori operasional, diinisialisasi
  dari klasifikasi submit dan berubah pada handover.
- Hero/detail terkini, work item/list, filter, dan dashboard aggregation memakai
  kategori operasional dengan fallback untuk row legacy. Detail menyebut
  klasifikasi awal ketika berbeda; timeline/ledger mempertahankan sejarah.
- Opsi berisi setiap kategori aktif, satu card per kategori walau department
  sama. Kategori archived tidak muncul. Kategori yang menghasilkan current PIC
  tidak muncul. Active route gap/route ambigu tetap muncul disabled dengan
  alasan aman dan actionable.
- Fixed route memakai exact configured organization unit.
  `RELATED_REPORTER_DEPARTMENT` selalu memakai immutable
  `reporterOrganizationUnitId` Voice dan wajib diberi badge ikon+teks
  “Department Reporter”. `LOCATION_OWNER_DEPARTMENT` memakai department shop
  snapshot Voice bila ada, selain itu `reporterOrganizationUnitId` (§14.5).
  Destination harus memiliki tepat satu active
  Department Head/default PIC dan tidak boleh current PIC.

### 41.3 Persistence, Privacy, Audit, dan Notification

- `VoiceHandover` append-only menyimpan Voice + sequence, snapshot kategori,
  snapshot komposit directorate/division/department, organization unit, route
  mapping, from/to PIC, actor, route mode, reporter-department flag, required
  trimmed detail 1–4.000 karakter, dan timestamp.
- Otorisasi note dievaluasi per record: A melihat A→B; B melihat A→B dan B→C;
  C melihat B→C. CARE Admin dapat membaca seluruh note untuk audit dan penentuan rute.
- Current Voice reader dapat mengambil metadata transfer sanitasi. Former PIC
  tanpa akses Voice hanya menerima transfer yang melibatkan dirinya serta
  minimal `{id, displayId}`; title, reporter, description, attachment, chat,
  dan transfer lain tidak boleh muncul.
- `HANDOVER_COMPLETED` ditulis ke timeline tanpa note. Audit summary menyimpan
  marker redaksi, bukan note. Log, work-item DTO, unrestricted detail DTO,
  notification, dan outbox dilarang memuat note.
- Hanya destination PIC menerima `HANDOVER_RECEIVED`. Tidak ada conversation,
  assignment, reporter notification, atau status-change notification.

### 41.4 API Contract dan Stable Errors

- `availableActions` menambahkan `HANDOVER` hanya pada kondisi §41.1.
- `GET /api/v1/voices/:id/handover-options` mengembalikan current route summary
  dan option category/route mode/composite department/PIC type/
  `isReporterDepartment`/availability/disabled reason.
- `POST /api/v1/voices/:id/handovers` menerima `targetCategoryId`, required
  `detail`, `expectedVersion`, dan required `Idempotency-Key`; submit selalu
  re-resolve konfigurasi aktif dalam transaksi.
- `GET /api/v1/voices/:id/handovers` menerapkan redaksi per record dan mode
  `VOICE_READER`/`PARTICIPANT_ONLY`.
- `GET /api/v1/handovers/mine` cursor-paginated, Manager-only, dan mengembalikan
  satu card per transfer dengan direction, minimal Voice ID, route/PIC summary,
  timestamp, dan note yang memang authorized.
- Error stabil mencakup `VERSION_CONFLICT`, `HANDOVER_INVALID_STATE`,
  `HANDOVER_DESTINATION_SELF`, `HANDOVER_DESTINATION_UNAVAILABLE`, dan
  `HANDOVER_CATEGORY_CONFIGURATION_CHANGED`.

### 41.5 Workforce UX dan Visual Contract

- Manager action page mempertahankan shared cobalt/white `VoiceHero`.
  Secondary row memuat Tugaskan/Tanya Reporter; decision row menempatkan outline
  Handover tepat di samping primary Proses.
- `/voices/:id/handover` menyembunyikan global topbar melalui aturan shell route
  detail, menggunakan exact shared `VoiceHero`, current-route card, guidance,
  search kategori/department/directorate/division/PIC, semantic radio cards,
  route-gap state, dan selected check state.
- Required `Detail handover` memiliki counter, validation, serta lock message
  “Hanya dapat dilihat oleh PIC lama dan PIC baru.” Footer sticky menghormati
  safe area/bottom navigation; confirmation dialog merangkum kategori,
  department, PIC baru, dan privacy sebelum mutation.
- Success kembali ke `/work-items` default active queue dengan notice. Pada
  stale version/status/route, note dipertahankan, opsi dimuat ulang, dan pilihan
  hanya dibersihkan bila tidak lagi valid.
- `Handover Saya` adalah filter eksplisit yang default-nya off dan tidak
  memengaruhi active workload counts. Card membuka restricted history surface,
  bukan Voice detail.
- 360px menggunakan single column/full-width card; 768px memakai reading width
  terbatas; ≥1280/1440px memakai layout dua kolom options+sticky note. Semua
  state memakai token CARE, visible focus, ≥44px target, reduced-motion
  fallback, dan tanpa horizontal overflow.

### 41.6 Test dan Acceptance

- Unit mengunci action matrix, option projection/exclusion, reporter badge,
  route gaps, search, dan redaksi note.
- PostgreSQL integration mengunci fixed/related route, A→B→C, operational vs
  immutable category, pairwise note access, former/current PIC access,
  notification recipient, rejection matrix, idempotent replay, configuration
  revalidation, dan concurrent lifecycle winner.
- Migration gate wajib membuktikan fresh install serta previous-schema upgrade
  dengan backfill tanpa mengubah ID/status/owner/event/classification lama.
- Playwright mencakup journey penuh, required note, confirmation, search,
  disabled/empty/error/stale states, keyboard/focus return, restricted history,
  axe/reduced motion/legacy PWA/no overflow, dan responsive 360/768/1440.
- Security assertion memastikan note tidak pernah hadir pada timeline,
  notification/outbox, unauthorized response, atau DOM pembaca yang tidak
  berhak. Seluruh parity gate `.agent/rules.md` tetap wajib sebelum delivery.

### 18.8 Amandemen Dashboard Organisasi — 7 September 2026

Homepage PIC General, leadership dan Union menempatkan dashboard di atas Voice
Saya; topbar, navigasi dan hero identitas workforce tetap digunakan. Member biasa
mempertahankan homepage personal. Union memiliki tab Private/General, default
Private. Amandemen ini menggantikan default scope/presentasi §18.2–18.5 yang
bertentangan, tanpa mengubah permission detail atau lifecycle.

General default memakai **Penanganan**: organisasi department penerima route
terakhir, diperbarui saat handover; section berasal dari assignment Section Head.
Switch **Pelapor** memakai snapshot organisasi saat submit. Aggregate permission
mengikuti basis terpilih: Dept Head division sendiri atau Default PIC division mapping utama, plus exact department mapping
atau route Voice yang sah; Division/Deputy/Pjt. aggregate global; Director dan
Union seluruh General. Default PIC tidak memperoleh aggregate seluruh division
asing hanya karena satu department mapping. Legacy route bukan izin memperluas
organisasi. Section Head tetap pada penugasan/legacy history yang diizinkan.

Default Dept Head adalah department sendiri; Default PIC memakai mapping department (prioritas organisasi actor, lalu nama komposit stabil), keduanya dengan bar section. Pilihan
Department memperluas seluruh metrik ke division yang diizinkan. Division Head
memulai dari division sendiri dengan bar department dan dapat memilih global
bar division. Director/Union General memulai global. Filter berantai memakai
identifier komposit opaque, basis, level, area, kategori dinamis, severity,
status, dan periode berbasis URL; default 30 hari. Filter invalid atau di luar
scope tidak boleh diam-diam memperluas data. Akun multi-capability mempertahankan
akses sah tiap capability, dengan default presentasi posisi tertinggi.

Projection penanganan disimpan terpisah dari reporter snapshot dan diperbarui
atomik bersama submit/assignment/handover/reopen. Close mempertahankan projection.
Perubahan master tidak menulis ulang histori. Backfill memakai route/handover dan
membership yang berlaku pada assignment; data yang tidak terbukti tetap unknown.
Tren menghitung waktu submit, bukan waktu assignment atau handover, dengan
bucket harian/mingguan/bulanan dan pembanding periode berdurasi sama.

KPI Total mengikuti filter, Aktif menjumlah Open/Direspon/In Progress,
dan Kritis berasal dari severity. Angka yang dilindungi ditampilkan sebagai tidak
tersedia, bukan nol. Cohort lintas detail scope di bawah lima tidak mengembalikan
angka metrik/pembanding. Dimensi yang memiliki bucket kecil dilindungi keseluruhan
agar total dikurangi bucket lain tidak mengungkap kelompok tersebut. API baru
tidak mengembalikan `suppressedValue` atau `suppressedBuckets`.

Union Private hanya menggunakan scope Head atau assigned Officer. Tidak ada
filter/breakdown organisasi pelapor atau kategori General. Cakupan penanganan
menampilkan PIC Union dan belum didelegasikan; Officer tidak mendapat antrean
Head atau pilihan Officer lain. Preview terpisah berisi maksimal tiga Voice aktif
berdasarkan severity lalu waktu submit, selalu diiriskan dengan detail scope.

Kontrak lama tanpa parameter organisasi tetap tersedia bagi consumer existing.
Kontrak baru ditandai basis eksplisit dan menyediakan metadata ter-scope, bucket
organisasi, kelengkapan projection, serta timestamp. Baseline visual
mencakup persona, basis, level, filter, state dan viewport 360/768/1440; verifikasi
harus meliputi PostgreSQL integration, privacy, accessibility dan full-stack.

### 18.8.1 Amandemen Threshold Privasi Dashboard — 7 September 2026

Berdasarkan keputusan product owner, agregat dashboard organisasi
(`/api/v1/dashboard/general|private` dengan parameter organisasi) **tidak lagi
menerapkan threshold privasi cohort kecil**. Seluruh dimensi (status, tren,
severity, kategori, organisasi/area) selalu mengembalikan angka sebenarnya selama
filter tervalidasi; kartu "dilindungi" per dimensi dihapus. Field respons
`protected`, `suppressedDimensions`, dan `suppression` dihapus dari kontrak
`DashboardView`, `total` selalu numerik, dan `previousTotal` dihitung langsung
dari periode pembanding. Detail-scope, permission matrix, dan larangan
`suppressedValue`/`suppressedBuckets` pada kontrak monitoring lama tidak berubah.

Bucket organisasi yang tidak teridentifikasi (section belum ditugaskan, section
belum teridentifikasi, organisasi tidak teridentifikasi, PIC Union sebelumnya)
digabung menjadi satu baris per jenis dengan identifier stabil, sehingga
pergantian cakupan/level tidak pernah menampilkan baris duplikat berlabel sama.
Baris severity dengan nilai 0 tidak dirender. Catatan helper pada kartu tren dan
inbox dihapus dari UI.

### 18.8.2 Konsistensi Cakupan dan Pemilihan Unit — 7 September 2026

Amandemen ini menggantikan aturan default/filter dashboard organisasi pada §18.3 dan §18.8 yang bertentangan. Berlaku identik untuk basis HANDLING dan REPORTER; permission detail, inbox penugasan, dan riwayat legacy tidak diperluas.

| Peran                     | Default                                  | Overview lebih luas                             | Unit spesifik yang boleh dipilih                    |
| ------------------------- | ---------------------------------------- | ----------------------------------------------- | --------------------------------------------------- |
| Section Head              | Section sendiri                          | Seluruh section dalam department sendiri        | Section sendiri                                     |
| Department Head           | Department sendiri, bucket section       | Seluruh department dalam division sendiri       | Department sendiri dan section di dalamnya          |
| Default PIC               | Department mapping utama, bucket section | Seluruh department dalam division mapping utama | Department mapping resmi dan section di dalamnya    |
| Division/Deputy/Pjt. Head | Division sendiri, bucket department      | Global seluruh division, lintas direktorat      | Division sendiri dan department/section di dalamnya |

Overview yang berizin tetap menampilkan bucket unit saudara, tetapi bukan izin memilih unit tersebut secara spesifik. Pemilihan unit saudara atau descendant-nya melalui metadata, agregat, maupun preview wajib ditolak server. Identifier organisasi tetap komposit; label duplikat tidak memberikan akses lintas unit. Mapping tambahan Default PIC hanya memberi pemilihan department tepat tersebut, bukan seluruh division asing. Akun multi-capability mengikuti kewenangan tertinggi. Director, Union, Admin dan Member mempertahankan kontraknya.

Dashboard organisasi Section Head menghitung snapshot section sesuai basis, termasuk Voice di section yang tidak ditugaskan pribadi kepadanya. Preview tetap diiriskan dengan object policy. Organisasi wajib yang tidak tersedia menghasilkan keadaan tidak tersedia, bukan fallback global.

`scopeMode` opsional (`OWN`, `PARENT`, `GLOBAL`) memisahkan cakupan dari pengelompokan `level`. Metadata/respons mengembalikan mode efektif dan mode yang diizinkan. Request lama tanpa mode diinterpretasikan dari peran dan level, dengan validasi unit yang sama. Pergantian mode/level menghapus pilihan organisasi lama dan memulihkan default jabatan/mapping; filter basis/periode/area/kategori/severity/status dipertahankan. Reload dan riwayat browser mengikuti URL. Pada data sumber dan filter yang sama, Section → Department → Section wajib memulihkan semua metrik awal, misalnya 12 → 17 → 12.

Satu respons agregat memakai satu snapshot transaksi PostgreSQL REPEATABLE READ. Total wajib sama dengan jumlah masing-masing dimensi status, severity, kategori, organisasi, area dan tren. Kalender memakai Asia/Jakarta, periode relatif memperbarui batas akhir pada polling, dan agregat/preview dalam satu siklus memakai batas tanggal yang sama. Kegagalan preview tidak menghilangkan agregat yang berhasil. Respons filter lama tidak boleh menggantikan konteks aktif. Ketentuan tanpa small-cohort suppression pada §18.8.1 tetap berlaku.

### 18.8.3 Amandemen Presentasi Responder Dashboard — 8 September 2026

Berlaku untuk seluruh hero organization dashboard (`DashboardHome`) pada semua
persona responder/leadership/Union:

- Judul ringkasan dan accessible name-nya adalah **“Ringkasan Voice”** untuk
  tab General maupun Private. Label basis dashboard diatur oleh §18.8.4.
- Hero tidak menampilkan avatar inisial, tombol **Buat Voice**, badge persona
  **“Operasional Responder”**, maupun baris metadata konteks (label scope,
  deskripsi basis organisasi, dan timestamp **Diperbarui**). Chip read-only
  (`General · Read-only` / `Leadership · Read-only`) untuk Union/leadership
  dipertahankan.
- Penanda offline/stale tetap disediakan oleh Alert offline pada body
  dashboard; penghapusan baris metadata tidak menghapus kewajiban §22.4.
- Akses Buat Voice tetap tersedia melalui bottom navigation, quick actions,
  dan CTA section personal.
- Card **Ringkasan Voice** pada dashboard responder, leadership, dan Union menampilkan empat hitungan status sesuai filter dan scope saat ini: **Terbuka**, **Direspon**, **Diproses**, dan **Selesai**. Keempat angka tetap terlihat pada satu baris yang ringkas di lebar mobile. Di samping judul **Ringkasan Voice** ditampilkan chip kecil **“Total N”** berisi jumlah seluruh Voice pada filter dan scope yang sama (`total` aggregate dashboard, sama dengan jumlah keempat status); chip tidak mengubah accessible name judul. Pie chart distribusi status di bawah filter dihapus; tren, severity, kategori yang berlaku, dan cakupan organisasi tetap tersedia.
- Verifikasi scope pada test memakai ringkasan selector organisasi
  (`.dashboard-org-summary`, sumber `scopeLabel` yang sama) dan state
  `aria-pressed` tab basis — bukan baris metadata yang dihapus.

### 18.8.4 Amandemen Toggle Basis Dashboard — 28 September 2026

Menggantikan penempatan dan label toggle basis pada §18.8 dan §18.8.3. Kontrak API, izin
agregat, dan definisi basis tidak berubah.

- Toggle basis hanya tersedia untuk Section Head, Department Head/Default PIC (capability
  `MANAGER`), dan Division/Deputy/Pjt. Head, yaitu akun tanpa capability `DIRECTOR`,
  `UNION_HEAD`, atau `UNION_OFFICER`. Label: **“Voice Untuk Saya”** (basis `HANDLING`, default)
  dan **“Voice Tim Saya”** (basis `REPORTER`, organisasi pelapor saat submit). Accessible name
  grup adalah **“Basis dashboard”**.
- Toggle berada di dalam hero biru, tepat di atas card **Ringkasan Voice**, karena basis mengubah
  seluruh angka halaman termasuk ringkasan. Di mobile toggle berada di tengah dan selebar hero
  dengan dua segmen sama lebar; di ≥768 px berupa pill ringkas rata kiri. Toggle tidak sticky.
- Director dan Union (termasuk tab General) melihat seluruh Voice sehingga hanya memiliki satu
  muka dashboard tanpa toggle. Basis selalu `HANDLING`; parameter `basis` pada URL diabaikan.
- Kepala card filter menampilkan judul **“Filter dashboard”** (General) atau label scope
  (Private). Aksi **Reset** diganti **Refresh**, yang memuat ulang metadata dan agregat tanpa
  mengubah filter. Pembersihan filter tetap tersedia melalui **Bersihkan filter** pada sheet
  **Filter lainnya** dan tombol **Reset filter** pada state kosong/error.

### 18.8.5 Amandemen Beranda Member dan Indikator Notifikasi — 28 September 2026

Menggantikan primary action dan presentasi count pada §18.1. Kontrak API tidak berubah.

- Hero Beranda Member memakai card **Ringkasan Voice** yang sama dengan dashboard responder
  (§18.8.3): chip **Total N** di samping judul, lalu jumlah Terbuka, Direspon, Diproses, dan
  Selesai milik reporter. Card progres "Status Voice Anda" tidak lagi dipakai di Beranda Member.
- Beranda Member tidak memiliki tombol Buat Voice sendiri (tombol + hero, tombol di header
  "Voice Anda", tile Aksi cepat, dan tombol pada state kosong dihapus). Buat Voice hanya tersedia
  dari navigasi: tombol **Buat** yang di-highlight pada dock mobile dan item **Buat** pada sidebar
  desktop. State kosong mengarahkan pengguna ke menu navigasi.
- Lonceng pada hero Beranda semua akun workforce (Member, responder/pimpinan, Union) menampilkan
  badge merah berisi jumlah notifikasi belum dibaca (`GET /notifications/unread-count`, maksimum
  tampilan "99+"); badge tidak tampil bila jumlahnya nol. Accessible name menjadi
  "Lihat notifikasi, N belum dibaca".
- Dock navigasi dan sidebar tidak menampilkan indikator. Pada sheet **Lainnya**, entri
  **Notifikasi** menampilkan label kecil **"N belum dibaca"** bila ada notifikasi belum dibaca.
- Jumlah diperbarui setiap 5 detik dan berbagi cache dengan Pusat Notifikasi, sehingga menandai
  notifikasi sebagai dibaca langsung memperbarui badge.

### 18.8.6 Dashboard Operasional Unit Head, Voice Saya, dan Navigasi Berlabel — 4 Oktober 2026

Menggantikan presentasi §18.8.3–§18.8.5 untuk Group Leader, Section Head, Department
Head/Default PIC, dan Deputy/Division Head (akun tanpa `DIRECTOR`/`UNION_*`). Director dan Union
tetap memakai dashboard hero biru §18.8.3. Definisi basis, scope, filter URL, dan izin agregat
§18.8–§18.8.4 tidak berubah.

**Tampilan.** Papan operasional putih: kartu profil (inisial, sapaan, nama, jabatan, lonceng,
chip **Leadership · Read-only** untuk pimpinan divisi), toggle **Voice Untuk Saya / Voice Tim Saya**
dengan jumlah Voice masing-masing, baris **Voice saya** (§ di bawah), dan chip filter (unit
organisasi, area, rentang, Filter lainnya, Refresh). Judul dan angka memakai Plus Jakarta Sans
yang di-host sendiri (CSP `font-src 'self'`); teks isi memakai Inter.

- **Status Voice** (Tim: **Status Voice Tim**): Total, empat status baku (Terbuka, Direspon,
  Diproses, Selesai) dengan **+N hari ini** (WIB), bar proporsi, dan grafik tren di dalam kartu.
- **Kecepatan Respons & Penanganan:** rata-rata respons dan selesai dengan pembanding periode
  sebelumnya berdurasi sama (hanya bila rentang dipilih; tanpa rentang baris pembanding tidak
  tampil), **Tepat waktu** (Voice tepat waktu / Voice yang sudah ditanggapi atau melewati batas),
  dan Rating. Tidak ada target "SLA"; batas waktu mengikuti tabel severity per jenjang §43.4.
- **Voice Untuk Saya:** **Sebaran Voice Masuk** (seluruh kategori katalog sebagai tile termasuk
  nol, severity, asal pengirim maksimal lima department pelapor, penanganan per unit dengan tab
  level), **Performa Responder**, dan **Butuh Tindakan Saya** (maksimal tiga Voice aktif dengan
  chip severity, kategori, **Sisa …/Terlambat …** terhadap batas waktu pemegang, pelapor, dan satu
  tombol **Respons**).
- **Voice Tim Saya:** strip **N Voice tim lewat batas waktu · Pantau**, **Partisipasi Anggota**,
  **Sebaran Voice Tim** (sub-tab Kategori / Severity / Unit pengirim; tab level selalu tampil), dan
  **Aktivitas Anggota**.

**Performa Responder** hanya untuk Section Head, Manager/Default PIC, dan Deputy/Division Head
(bukan Group Leader, Director, Union). Baris per orang dari snapshot organisasi aktif dalam unit
terpilih: Section Head melihat Group Leader Section-nya; Manager melihat Section Head dan Group
Leader department; pimpinan divisi juga melihat Manager. Tab per peran, label **Top** pada orang
dengan tepat waktu tertinggi, dan metrik Voice dipegang, rata-rata respons, tepat waktu, naik
otomatis, terlambat, rating. Kartu tidak tampil bila tidak ada orang dalam cakupan. Atribusi:

- **Dipegang:** Voice dalam cakupan penanganan yang pernah sampai kepadanya (pemegang/pengamat/
  peserta jenjang, PIC, aktor respons/proses/selesai, atau penerima eskalasi).
- **Naik otomatis:** eskalasi otomatis yang pemegang sebelumnya memuat orang tersebut. Event
  `ESCALATED` otomatis menyimpan `previousHolders`; pemegang yang sedang tidak masuk diwakili
  penggantinya. Event lama tanpa `previousHolders` diatribusikan ke aktor pembawanya.
- **Pemegang bersama** ikut menanggung keterlambatan; **kategori fixed** dihitung ke PIC yang
  ditugaskan; pekerjaan pengganti saat tidak masuk dihitung ke pengganti.
- **Rata-rata respons** dihitung sejak Voice sampai kepadanya (submit atau eskalasi kepadanya).
- **Terlambat:** Voice Diproses miliknya yang target hidupnya terlewati. **Tepat waktu** =
  (dipegang − naik otomatis − terlambat) / dipegang. Voice yang sedang Penanganan Khusus (§15.5)
  dikeluarkan dari rasio ini dan ditampilkan sebagai hitungan terpisah **Penanganan Khusus: N**.

**Partisipasi dan Aktivitas Anggota** untuk peran yang sama: seluruh anggota unit pelapor terpilih
(Section Head hanya Section-nya), jumlah Voice yang dikirim dalam rentang (General dan Private
dihitung; isi Private tidak pernah dibuka), Voice terakhir, status aktivasi akun. Tab **Top
kontributor** (label **Top Contributor** untuk peringkat pertama) dan **Belum kirim** (dipisah
belum aktivasi dan aktif belum kirim). "Lihat semua" membuka sheet dengan pencarian nama.

**Penilaian kinerja.** Angka Performa Responder dan Partisipasi boleh dipakai sebagai masukan
penilaian kinerja; karena itu setiap angka wajib dapat ditelusuri ke event tercatat dengan aturan
atribusi di atas.

**API.** `DashboardView` menambah `statusToday`, `previousPerformance`, `onTime` (General),
`reporterOrigins` (General penanganan), `teamOverdue` (General pelapor), dan `otherBasisTotal`
(non-global). Endpoint baru `GET /api/v1/dashboard/handlers` dan
`GET /api/v1/dashboard/participation` memakai parameter dashboard yang sama dan menolak Group
Leader, Director, Union, dan Admin. Preview General diurutkan berdasarkan `tierDueAt` terdekat lalu
severity (menggantikan urutan severity-lalu-submit §18.8 untuk General) dan menambah `tierDueAt`,
`reporterName`, `reporterDepartment`; Private tetap memakai alias.

**Voice Saya.** Baris **Voice saya · N aktif · N menunggu rating** di kartu profil membuka
`/history`. Halaman **Voice Saya** diawali kartu **Ringkasan** (Total, empat status yang dapat
diketuk sebagai filter, bar proporsi, strip **N Voice menunggu rating Anda**) dari ringkasan
Voice pribadi yang sudah ada.

**Navigasi.** Dock mobile seluruh peran berlabel. Member: **Home · Buat Voice · Voice Saya ·
Pengaturan**; responder dan pimpinan: **Home · Voice Member · Buat Voice · Voice Saya ·
Pengaturan**; Union mempertahankan tujuannya dengan label Home. Ikon: rumah, dua orang, plus,
dokumen berjam, gerigi. Sheet **Lainnya** dihapus; notifikasi dibuka dari lonceng Home (badge
belum dibaca tetap), dan entri sidebar desktop **Akun Saya** menjadi **Pengaturan**.

**Pembaruan 5–6 Oktober 2026.**

- **Butuh Tindakan Saya.** Kartu ini menjadi ringkasan tepat di bawah kartu profil, sebelum Status
  Voice (hanya Voice Untuk Saya). Isinya total Voice aktif dalam cakupan serta empat angka:
  **Lewat batas** (batas jenjang atau target penanganan siklus berjalan terlewati), **Batas
  < 24 jam**, **Belum direspons** (Terbuka), dan **Kritis**. Ada juga satu baris **Paling
  mendesak** yang membuka Voice tersebut, dan tombol **Lihat selengkapnya di Voice Member**.
  - Setiap angka membuka Voice Member dengan filter yang sama persis, termasuk filter dashboard
    yang aktif. Filter baru `due=OVERDUE|SOON` di daftar Voice dan ringkasan memakai aturan
    yang sama.
  - Daftar tiga tiket lama dihapus.
- **Sebaran.** Tab level dan tautan "Lihat satu level lebih luas" dihapus dari Sebaran Voice
  Masuk dan Sebaran Voice Tim. Filter organisasi di kartu profil sudah mengatur cakupan dan level
  rincian (satu level di bawah unit terpilih).
- **Tren.** Setiap titik dapat dipilih dan menampilkan periode serta jumlah Voice. Titik puncak
  dipilih secara default, dan angka tampil di atas titik bila titiknya 12 atau kurang. Pada Voice
  Untuk Saya, **Lihat Voice** membuka Voice Member untuk periode itu. Kepala tren hanya
  menampilkan puncak, karena total sudah ada di Status Voice.
- **Label status.** Label status **Direspons** diganti menjadi **Direspon** di seluruh aplikasi.
- **Baris filter.** Chip filter kartu profil sejajar pada satu garis.
- **Voice Member** (responder dan pimpinan; halaman Union tidak berubah):
  - **Header:** hanya judul dan satu kalimat; angka di header dihapus.
  - **Ringkasan:** kartu Butuh Tindakan Saya yang sama, lalu baris ringkas Terbuka · Direspon ·
    Diproses · Selesai. Setiap angka memfilter daftar.
  - **Filter Tenggat:** pilihan Terlambat dan < 24 jam.
  - **Kontrol Urutkan** dengan tiga pilihan:
    - **Perlu tindakan** (default): Terbuka → Direspon → Diproses, lalu batas waktu terdekat
      (yang terlewati paling atas), severity, dan terbaru.
    - **Terbaru.**
    - **Severity.**
  - **Kartu Voice** menampilkan **Sisa …/Terlambat …** terhadap batas jenjang.

**Pembaruan 6 Oktober 2026 (setelah rilis).**

- **Cakupan sama dengan Home.** Daftar dan seluruh angka Voice Member untuk kepala unit dan pimpinan memakai cakupan yang sama dengan Home: seluruh Voice yang ditangani unit organisasi terpilih dan boleh dibuka penampil. Ini termasuk Voice yang sedang dipegang Section Head atau Group Leader di bawahnya.
- **Filter PIC.** Daftar dapat dipersempit ke satu orang dengan filter PIC.
- **Organisasi terbawa.** Pilihan organisasi di Home ikut terbawa ke Voice Member.
- **Union** tetap memakai daftar kerja pribadi.

**Pembaruan 7 Oktober 2026 — capaian pribadi.**

- **Kepala unit dengan responder di bawahnya** (Section Head dengan Group Leader di shop, Manager, pimpinan divisi):
  - Kartu **Kecepatan Respons & Penanganan** (Voice Untuk Saya) mendapat toggle **Department / Diri Saya**, **Section / Diri Saya**, atau **Division / Diri Saya**. Defaultnya unit.
  - Di HP, toggle selebar kartu dan terletak di bawah judul.
- **Diri Saya** menampilkan angka pribadi dengan atribusi yang sama seperti baris orang tersebut di Performa Responder milik atasannya:
  - **Respons:** sejak Voice sampai kepadanya.
  - **Selesai:** dari penutupan yang dilakukannya.
  - **Tepat waktu:** dari Voice yang dipegang.
  - **Rating:** dari Voice yang ditutupnya.
  - Tidak ada pembanding periode di mode ini.
- **Responder terkecil** (Group Leader, atau Section Head tanpa Group Leader, termasuk di department non-shop) melihat kartu berjudul **Kecepatan Respons & Penanganan Saya** berisi angka pribadi, tanpa toggle.
- **Endpoint baru `GET /dashboard/me`** mengikuti filter dashboard dan dapat dipakai Group Leader. Endpoint ini berada di luar agregat organisasi.

**Pembaruan 13 Oktober 2026 — Butuh Tindakan Saya milik responder sendiri.**

- **Isi kartu.** Butuh Tindakan Saya (angka dan Paling mendesak) hanya menghitung General Voice aktif yang menunggu tindakan orang yang membukanya, di levelnya sendiri, tanpa terpengaruh filter organisasi atau tanggal dashboard:
  - Terbuka atau Direspon tanpa PIC: pemegang jenjang saat ini (GL, SH, Manager, atau Deputy/Division Head), dan Manager rute untuk kategori tetap.
  - Naik karena belum diproses: jenjang atas yang bergabung, serta pemegang bawah yang sudah merespons.
  - Sudah ditugaskan: PIC tersebut; jenjang atas ikut menghitung setelah PIC melewati batas waktunya.
  - Diproses: hanya PIC.
  - Substitute ikut menghitung Voice milik pimpinan yang sedang tidak masuk.
- **Bukan milik saya.** Voice yang masih di Section Head atau Manager tidak masuk Butuh Tindakan Saya Division Head. Voice itu tetap terhitung di Status Voice dan tampil di Voice Member.
- **Voice Member.** Filter baru **Tindakan → Tindakan saya** (`GET /work-items?action=me`) menampilkan Voice yang sama persis dengan angka kartu. Setiap angka dan **Lihat selengkapnya** membuka Voice Member dengan filter ini. Status Voice dan Inbox Voice Member tetap memakai cakupan unit.
- **Keterangan Voice Member** untuk pimpinan divisi menjadi "Voice yang ditangani unit Anda.", bukan read-only.

**Pembaruan 13 Oktober 2026 — susunan kartu.**

- **Butuh Tindakan Saya** memecah total menurut langkah berikutnya: **Perlu Direspon** (Terbuka), **Perlu Diproses** (Direspon), **Perlu Diselesaikan** (Diproses, sebagai PIC). Ketiga angka selalu berjumlah sama dengan total.
  - Di sebelahnya ada kotak hijau **Selesai oleh saya**: Voice yang penutupan terakhirnya dilakukan orang itu dan belum dibuka kembali, sepanjang waktu, tidak termasuk total. _Diganti 10 November 2026 (§48): Voice yang ditangani orang itu sebagai PIC dan sudah selesai, siapa pun yang menekan tombol; Voice migrasi tidak dihitung kecuali saklar Migrasi aktif._
  - Di bawah kotak tampil chip mendesak pribadi (**Lewat batas**, **Batas < 24 jam**, **Kritis**) bila angkanya lebih dari 0, lalu **Paling mendesak**.
- **Status Voice** menampilkan baris **Perlu perhatian** (Lewat batas · Batas < 24 jam · Kritis) tepat di bawah kotak status. Angkanya mencakup seluruh unit dalam filter dashboard, termasuk Voice yang masih di jenjang bawah, dan membuka Voice Member dengan filter yang sama. Batang warna status dihapus dari kartu ini.
- **Voice Member:** filter **Tindakan** berisi Semua · Tindakan saya · Selesai oleh saya (`action=closed`).

**Pembaruan 14 Oktober 2026 — Voice Member menjadi tiga daftar.**

Menggantikan ringkasan ganda dan filter **Tindakan → Semua** di Voice Member pada pembaruan sebelumnya. Halaman Union dan Director tidak berubah.

- **Tiga tab** di bawah judul (gaya segmented seperti toggle basis di Home). Setiap tab menampilkan jumlah Voice aktifnya di kanan label:
  - **Butuh Tindakan Saya** (default): Voice yang menunggu tindakan penampil di jenjangnya (`action=me`, aturan sama dengan kartu di Home). Isinya kartu Butuh Tindakan Saya lalu daftar. Filter **Tindakan** berisi Menunggu saya · Selesai oleh saya.
  - **Voice Untuk Unit**: seluruh General Voice yang ditangani unit organisasi terpilih (`scope=unit`), dengan strip Terbuka · Direspon · Diproses · Selesai dan filter PIC.
  - **Voice Tim Saya**: seluruh General Voice yang dikirim anggota unit terpilih, ke unit mana pun (`scope=team`, cakupan sama dengan Voice Tim Saya di Home). Ada strip status yang sama, tanpa filter PIC. Private Voice tidak pernah tampil.
- **Group Leader** hanya melihat Butuh Tindakan Saya dan Voice Tim Saya (Line sendiri).
- **Aksi.** Daftar tidak menentukan aksi. Voice di Voice Tim Saya yang sedang berada di jenjang penampil tetap menampilkan aksinya di detail, sama seperti dibuka dari tab lain. Kartu daftar tidak diberi penanda tambahan.
- **Ringkasan dapat diklik.** Kotak dan chip yang sedang memfilter daftar tampil aktif: kotak bergaris aksen, chip mendesak terisi warna penuh. Ketukan kedua melepas filter. Kotak dan chip mengecil saat ditekan dan terangkat saat hover di desktop, dan daftar muncul dengan transisi singkat. Semua gerak dimatikan bila pengguna memilih gerak dikurangi.
- **Tata letak HP (≤ 479 px)**, berlaku juga di Home:
  - Kotak Butuh Tindakan Saya tersusun 2×2, angka di kiri label, label 12 px.
  - Chip Lewat batas · < 24 jam · Kritis tetap satu baris; "Batas" disembunyikan secara visual di HP, nama aksesibel tetap lengkap.
- **Tautan dari Home** membuka tab yang sesuai:
  - Angka Butuh Tindakan Saya dan **Lihat selengkapnya** membuka tab Butuh Tindakan Saya.
  - Status, tren, **Perlu perhatian**, dan **Lihat semua** membuka Voice Untuk Unit atau Voice Tim Saya, mengikuti basis yang dipilih.
  - **Pantau** pada strip "N Voice tim lewat batas waktu" membuka Voice Tim Saya dengan filter Terlambat. Aturan terlambat sama dengan angka strip.
  - Tautan lama tanpa `tab` tetap berlaku: `action` membuka Butuh Tindakan Saya, filter lain membuka Voice Untuk Unit.
- **API.** `GET /work-items` menerima `scope=team` (basis pelapor dashboard dan cakupan baca penampil); nilai `scope` lain ditolak dengan `SCOPE_FILTER_INVALID`. Jumlah tab Voice Tim Saya memakai `GET /dashboard/preview?basis=REPORTER`.

### 18.8.7 Dashboard Director, Akses Private Director, dan Division Head sebagai Responder — 13 Oktober 2026

Menggantikan pengecualian Director pada §18.8.6 dan baris Director pada matriks Private §7.

- **Director memakai papan operasional §18.8.6** dengan satu muka:
  - Tanpa toggle Voice Untuk Saya / Voice Tim Saya; basis selalu `HANDLING`.
  - Tanpa **Butuh Tindakan Saya** dan tanpa **Diri Saya**, karena Director tidak menjadi responder.
  - Kartu: Status Voice, Sebaran Voice Masuk, Kecepatan Respons & Penanganan, Performa Responder (Division Head, Manager, Section Head, Group Leader seluruh perusahaan; di HP keempat tab tersusun 2×2), Partisipasi Anggota, dan Aktivitas Anggota.
  - Filter organisasi dimulai dari seluruh organisasi dan dapat dipersempit per direktorat, division, department, atau section.
  - Chip **Leadership · Read-only** tetap tampil.
- **Akses Private Director.** Director membaca seluruh Private Voice secara read-only:
  - Tab **General Voice / Private Voice** di Home. Tab Private memakai dashboard Private Union Head (ringkasan, filter PIC Union, cakupan penanganan) dengan chip **Private · Read-only**.
  - Voice Member mendapat filter **Jenis** (General / Private); daftar Private memakai alias reporter seperti Union.
  - Detail mengikuti consent: identitas hanya bila reporter memilih tampil, selain itu alias. Tidak ada lifecycle action, assignment, maupun pesan.
  - Setiap baca Private oleh Director (daftar, detail, timeline, pesan, media) dicatat sebagai `PRIVATE_*_READ` di audit, sama seperti CARE Admin.
- **Division Head sebagai responder.** Chip **Leadership · Read-only** dihapus dari papan Division/Deputy Head; tampilannya sama dengan Manager.
- **API.** `GET /work-items` menerima `visibility=PRIVATE` untuk Director. Endpoint `/dashboard/handlers` dan `/dashboard/participation` kini menerima Director dengan cakupan seluruh organisasi. Agregat General Director menambah `statusToday`, `onTime`, dan `reporterOrigins` (tanpa `otherBasisTotal`); agregat Private menerima Director dengan cakupan seluruh Private.
- **Revisi 13 Oktober 2026.**
  - Tab Private Director memakai papan operasional yang sama: Status Voice dengan tren, **Sebaran Private Voice** (severity dan penanganan per PIC Union), Kecepatan Respons & Penanganan, dan **Private terbaru** dengan alias pelapor. Filter PIC Union ada di Filter lainnya. Kategori dan asal pelapor tidak pernah ditampilkan di Private.
  - Department **14** (placeholder master) tidak muncul di pilihan filter organisasi, kecuali unit penampil sendiri.
  - Filter area mempersempit Performa Responder dan Partisipasi Anggota ke orang dengan **Pers Area** tersebut, dan hanya menghitung Voice di area itu. Orang tanpa Pers Area tidak tampil selama filter area aktif.
  - Tombol kembali di percakapan kembali ke detail Voice, lalu ke daftar Voice Member beserta filternya.

### Amandemen lifecycle — 9 September 2026

§15–17 dan ADR-0044 menggantikan referensi Verifikasi, Tanya Reporter, direct Proceed,
serta assignment membuka chat pada amandemen historis di bawah/di atas. Semua status
filter, dashboard, Admin dan API memakai RESPONDED; Admin summary memakai monitored.
Progress CLOSED tetap Selesai dengan substatus review existing. Dibuka kembali tampil
sebagai badge tambahan hanya saat cycle terbaru REJECTED dan Voice IN_PROGRESS.
Rilis memerlukan maintenance window dan API/workforce/Admin satu versi.

### Dashboard KPI dan filter organisasi — 14 September 2026

Dashboard responder, leadership, General Penanganan/Pelaporan dan Union Private menampilkan Average Response Time, Average Completion Time dan Performance. Response merupakan rata-rata submit → event RESPONDED pertama per Voice, termasuk assignment otomatis. Completion menghitung setiap siklus selesai: submit → closed pertama, lalu reopenedAt siklus sebelumnya → closed berikutnya. Performance memakai seluruh Rating.score, termasuk rating pemicu reopen. Reopen langsung ke In Progress tidak membuat sampel response baru.

Seluruh KPI mengikuti cohort Voice yang sama dengan filter aktif, termasuk status saat ini dan periode submit (Asia/Jakarta). Semua siklus/rating cohort ikut dihitung meskipun terjadi di luar periode submit terpilih. Durasi memakai elapsed calendar time; waktu antara closed dan reopen tidak masuk siklus berikutnya. Timestamp tidak terbukti dan durasi negatif dikecualikan; durasi nol valid. Tidak ada sampel menghasilkan null/—, bukan nol. API menyediakan rata-rata dalam detik serta jumlah sampel Voice/siklus/rating.

Kartu compact ditempatkan sesudah filter sebelum grafik: tiga kolom pada >=768 px, dua kartu durasi dan satu kartu rating selebar baris pada mobile. Durasi memakai dua desimal, otomatis hours hingga 24 jam dan days jika lebih dari 24 jam; toggle tiap kartu independen dan bertahan selama halaman terbuka. Performance menampilkan lima bintang proporsional dan angka dua desimal dari 5, tanpa penilaian SLA. Definisi dan jumlah sampel tersedia secara aksesibel.

Metadata/view menyediakan organizationControls berupa visibility, opsi sah dan target query atomik. Filter ancestor terkunci disembunyikan; opsi Semua yang mengubah cakupan tetap tersedia walaupun hanya satu unit spesifik boleh dipilih. Dept Head dapat department sendiri ↔ seluruh department division dengan OWN/PARENT, tanpa izin memilih peer department atau descendant-nya. Section Head dan Division leadership mempertahankan transisi cakupan existing. Default PIC tetap dapat navigasi exact mapping lintas organisasi. Private tidak memiliki filter organisasi pelapor. Semua selector memakai descriptor server yang sama di desktop/mobile; query ilegal tetap ditolak server.

Default rentang dan Reset adalah **Semua waktu**, menggantikan default 30 hari sebelumnya. Label relatif adalah **30 hari** dan **90 hari**. Parameter URL eksplisit untuk periode tetap dihormati. Kontrak legacy dashboard, izin detail/inbox dan lifecycle tetap berlaku.

## 42. Admin mediated handover and conversation refinement — 23 September 2026

- Current route owning Manager can hand an unassigned `OPEN` General Voice to CARE Admin with a required reason. Admin becomes interim route owner while Voice remains `OPEN`; Admin cannot execute responder lifecycle actions. Admin may return it to the source Manager with a required reason or route it to any active department with exactly one active department PIC.
- On Admin routing, preserve the current operational category when its active route matches the chosen department. Otherwise Admin may select a matching active category. If none matches, a nonempty free text category is required and belongs only to that Voice; the global catalog and immutable submission category remain unchanged.
- Request and decision use `expectedVersion`, idempotency, Voice row locking, revalidation, append-only event/audit records, and generic notifications. Admin reads all handover reasons, including Manager-to-Manager transfers; reporter, leadership, and unrelated workforce actors never receive those reasons in timeline, notifications, ordinary detail, or history.
- Admin has a dedicated queue and decision page. General Voice Explorer shows both Manager and Admin handover histories. The workforce Manager has an explicit Admin destination in the existing handover flow.
- Login pads one to seven digit numeric No. Reg to eight digits before lookup. Non-numeric identifiers and numeric strings of at least eight digits stay intact. The bottom plus icon is highlighted with a restrained pulse for every workforce role whose navigation includes Buat Voice, including responder and leadership capabilities. Union navigation has no Buat Voice destination under the v1 capability contract. Reduced-motion preference replaces the pulse with a static emphasis.
- On the chat route, the compact blue Voice card, participant summary, and composer remain visible while only messages scroll. The three participant summaries show clear name/role hierarchy and accessible full names. Older-message loading preserves scroll position; incoming messages do not interrupt a reader away from the bottom. These layout changes do not affect other Voice routes.

## 43. Routing bertingkat (bawah ke atas) — 2 Oktober 2026

Status: **Tahap 1 diimplementasikan dan dirilis ke staging; Tahap 2 dan 3 diimplementasikan di branch, belum dirilis.** ADR-0059 mencatat keputusan lengkap.

### 43.1 Cakupan

- Berlaku untuk General Voice **Fasilitas Kerja / Kesulitan Kerja** dan **Kesejahteraan**. Kategori fixed (Safety, Environment, Fasilitas Umum, Facility Repair) dan Private Voice tidak berubah.
- Kesejahteraan selalu mengikuti organisasi pelapor. Fasilitas Kerja mengikuti organisasi pelapor kecuali kejadian berada di shop department lain (§14.5); Voice tersebut langsung ke Manager shop dengan badge **"Pelapor dari luar department"**, lalu dapat naik ke Deputy/Division Head shop.
- Laporan harassment, bullying, discrimination, intimidasi, atau retaliation (siapa pun pelakunya) wajib dikirim sebagai Private Voice (amandemen 5 November 2026, ADR-0078).

### 43.2 Rantai dan batas waktu

- Rantai: Group Leader (Line pelapor) → Section Head (Section pelapor) → Manager → Deputy Division Head (semua, bersamaan) dan Division Head. Jika satu Section memiliki lebih dari satu Section Head atau satu Line lebih dari satu Group Leader, semuanya menerima Voice bersama; yang menekan Proses menjadi PIC dan Voice terhitung kepadanya. Level yang kosong dilewati (Line tanpa Group Leader langsung ke Section Head). Pelapor tidak pernah menangani Voice-nya sendiri; rantai mulai satu level di atasnya.
- Batas waktu per jenjang mengikuti severity dan diatur Admin (§43.4). Default: Low 2/3 hari kerja, Medium 1/2 hari kerja, High 1/1 hari kerja, Critical 4/24 jam kalender (respons/proses).
- Belum direspons dalam batas waktu: Voice naik dan level atas ikut menjadi penanggung jawab dengan batas respons + proses penuh. **Amandemen 15 Oktober 2026:** level yang terlewat (karena batas waktunya habis, di kasus mana pun) tetap memegang Voice dengan aksi normal di levelnya, misalnya Section Head tetap dapat Tugaskan PIC ke Group Leader section-nya, kecuali Naikkan. Voice tetap tercatat terlambat padanya dan Tahap penanganan menandainya **Terlambat**. Yang menaikkan secara manual tetap hanya mengikuti chat. Sudah direspons tetapi belum diproses: level atas bergabung ke chat dan memilih **Ingatkan** (notifikasi, maksimal 1 kali per hari kerja per orang per Voice), **Tugaskan** ke siapa pun di bawahnya dalam unitnya (penanggung baru mendapat batas proses baru), atau **Proses** sendiri. Semua level di chat dapat klik Proses; yang klik menjadi PIC. Eskalasi berhenti saat Voice Diproses.
- GL/SH dapat **Naikkan ke atasan** dengan alasan wajib. Hanya Manager yang dapat handover ke kategori/department lain, selama Voice belum Diproses; handover masuk ke kategori bertingkat langsung ke Manager tujuan. Reopen kembali ke PIC terakhir dengan batas proses baru.
- Responder dapat mengubah severity sampai Voice Diproses, dengan alasan wajib; batas waktu jenjang saat ini dihitung ulang sejak perubahan.

### 43.3 Visibilitas dan notifikasi

- Semua level di atas pelapor melihat Voice kategori bertingkat sebagai baca-saja beserta tahap saat ini di **Voice Tim Saya**; Voice yang memerlukan aksi berada di **Voice Untuk Saya**. Detail Voice baca-saja menampilkan timeline tahap penanganan.
- Notifikasi dikirim ke penanggung jawab level saat ini, saat eskalasi ke penerima baru, level sebelumnya, dan pelapor (teks generik). Voice Critical memberi notifikasi ke semua level di atas sejak submit. Voice kategori fixed dari anggota tim hanya terlihat di Voice Tim Saya; hanya Critical memberi notifikasi baca-saja ke Manager pelapor.
- Chat menampilkan maksimal lima avatar dengan tombol Detail untuk daftar peserta lengkap.
- **Sedang tidak masuk:** GL ke atas memilih periode dan pengganti (level sama atau satu level di atas dalam unitnya). Voice baru dan Voice yang sedang dipegang dialihkan; status aktif kembali otomatis atau melalui tombol **Aktif kembali**. Jika pengganti juga off, Voice naik ke atasnya.

### 43.4 Tahap 1 — data dan konfigurasi (diimplementasikan)

- Import menerima kolom `Area` dan `Line` (§9.1) dan menyimpan `lineName`/`area` pada membership. Voice General baru menyimpan `reporterLineSnapshot` dan `reporterAreaSnapshot`.
- Capability `GROUP_LEADER` diberikan oleh posisi `Group Leader`. GL mendapat dashboard responder seperti Section Head (basis Voice Untuk Saya / Voice Tim Saya, cakupan section) dan menu Voice Member. Routing Voice belum berubah pada tahap ini.
- Admin **Kalender & Eskalasi**: kalender standar Senin–Jumat (default) atau kalender khusus dengan hari libur/masuk tambahan, serta tabel batas respons/proses per severity dengan satuan hari kerja atau jam kalender. Perubahan memakai versi optimistik, diaudit, dan hanya berlaku untuk batas yang dihitung setelah disimpan. Hari kerja dihitung di WIB; Voice yang masuk pada hari non-kerja dihitung mulai 00.00 hari kerja berikutnya.
- API: `GET /api/v1/admin/escalation-settings`, `PUT …/calendar`, `POST …/calendar/exceptions`, `DELETE …/calendar/exceptions/:id`, `PUT …/deadlines`.

### 43.5 Tahap 2 — inkremen 1–7 (diimplementasikan, belum dirilis)

- **Detail Voice:** urutan Header → Detail Voice (kartu putih) → Percakapan → Penanganan (progress, target, aksi) → Timeline. Header menampilkan chip severity dan kategori, satu baris lokasi (Area · Detail Lokasi), serta kolom PIC/Pelapor. Baris Klasifikasi, Kategori, Kelengkapan lokasi, dan Diperbarui dihapus. (Header Voice yang belum ditutup diperbarui pada §47.)
- **Pesan belum dibaca:** kartu Percakapan menampilkan badge jumlah pesan dari pihak lain sejak pengguna terakhir membuka chat. Membuka chat menandai semua pesan terbaca (`POST /api/v1/voices/:id/conversation/read`).
- **Selesaikan hanya oleh PIC:** hanya PIC yang menekan Proses (atau menerima tugas) yang dapat menyelesaikan Voice, di semua kategori. Voice lama yang belum pernah mencatat PIC tetap dapat diselesaikan oleh route owner.
- **Ambil alih:** jika akun PIC sudah tidak aktif, atasan yang berwenang menugaskan melihat peringatan **PIC sudah tidak aktif** dan tombol **Ambil alih** (`POST /api/v1/voices/:id/take-over`). Atasan menjadi PIC; target tidak berubah; pelapor diberi notifikasi.
- **Satu tombol Respons:** selama Voice Terbuka, semua cara menjawab ada dalam satu sheet **Respons**: Balas pesan, Tugaskan PIC (pilih PIC + pesan), Handover (lanjut ke halaman pilih tujuan), dan Proses sendiri (pesan + target). Setiap pilihan kecuali Handover mengirim pesan pertama dan membuka chat. Proses sendiri merespons dan memulai penanganan dalam satu langkah (`POST /voices/:id/respond` dengan `days`). Private Voice tidak menampilkan Handover.
- **Handover = respons:** Handover tersedia sampai Voice Diproses atau ditugaskan. Status menjadi Direspon, chat dibuka dengan pesan sistem "Diteruskan ke [Department]", pelapor diberi notifikasi, dan Manager sumber menjadi baca-saja. Manager tujuan dapat Balas pesan, Tugaskan PIC, Proses, atau Handover lagi. Serah ke CARE Admin tetap hanya dari Terbuka.
- **Pesan sistem:** pesan memiliki jenis `USER` atau `SYSTEM`; pesan sistem tampil di tengah chat tanpa avatar.
- **Pengingat target:** PIC menerima satu notifikasi **Target penyelesaian hari ini** pukul 08.00 WIB pada hari target; target "Hari ini" tidak diberi pengingat.
- **Target terlewati:** satu kali per target, PIC, level di atasnya sampai Manager (saat ini: Manager route owner; level GL/SH ditambahkan bersama rantai bertingkat), dan pelapor menerima notifikasi. Chat menerima pesan sistem "Target penyelesaian terlewati", timeline mencatat Target terlewati, dan kartu Voice serta header detail menampilkan badge **Terlambat** selama Voice masih Diproses.
- **Posisi anggota TM:** pelapor dengan noReg berawalan `TM` (anggota vokasi) melihat kartu **Lengkapi posisi kamu** pada form Voice (General dan Private): dropdown Section dan Line dari department mereka, ditambah pilihan **Tidak di Line**, terisi dari posisi Voice terakhir. Pilihan Section/Line diambil dari anggota tetap department (bukan baris TM). "Simpan & Analisis" dan pengiriman memerlukan posisi yang valid; Voice menyimpan Section/Line pilihan sebagai snapshot pelapor (area mengikuti Line/Section tersebut). Department TM tidak berubah, dan TM tidak pernah menjadi GL/SH. API: `GET /api/v1/drafts/position-options`; draft menerima `positionSection`/`positionLine` (null = Tidak di Line).
- **Awal rantai (5a):** kategori dengan penanda `tiered` (seed: Fasilitas Kerja / Kesulitan Kerja dan Kesejahteraan) dimulai pada level terdekat di atas pelapor: GL Line pelapor → SH Section pelapor → Manager route → semua DDH/DH divisi department penanganan. Level yang bukan tepat satu orang aktif dilewati (level divisi mengambil semuanya). Hanya pemegang level saat ini yang dapat merespons/memproses; Manager route hanya membaca sampai Voice mencapainya, dan Voice tersebut tidak masuk Voice Untuk Saya Manager. Pemegang yang memproses menjadi PIC (GL tercatat sebagai PIC Group Leader). Handover hanya pada level Manager; handover ke kategori bertingkat dimulai pada Manager tujuan. Fasilitas Kerja di shop department lain langsung ke Manager shop dengan badge **Pelapor dari luar department**. Chat menampilkan pemegang level beserta perannya. Voice lama tetap memakai route klasik.
- **Naikkan, Tugaskan, Ingatkan (5b):**
  - **Naikkan ke atasan manual** (alasan wajib) tersedia untuk level terbaru selama ada level berikutnya, belum ada PIC yang ditugaskan, dan belum ada level bawah yang menunggu. Naikkan manual dihitung sebagai respons, sama seperti Handover:
    - status menjadi Direspon dan chat terbuka dengan pesan sistem "Diteruskan ke [Level]";
    - atasan menjadi pemegang dengan aksi Naikkan lagi / Tugaskan PIC / Proses sendiri;
    - yang menaikkan tetap berada di chat dan dapat mengirim pesan, tanpa aksi penanganan.
  - Atasan yang baru menerima menerima notifikasi berisi alasan. Pelapor menerima notifikasi "Voice Anda telah direspons" (atau "diteruskan ke atasan" bila sudah Direspon) beserta level tujuan; alasan tetap internal.
  - **Pembeda naik manual dan otomatis (untuk Tahap 3):**
    - Voice yang dinaikkan manual lalu tidak diproses atasan dalam batas waktu naik otomatis lagi: chat mendapat pesan sistem bahwa Voice naik ke level berikutnya, dan status tetap Direspon.
    - Voice yang naik otomatis karena tidak pernah direspons tetap Terbuka, dan pemegang sebelumnya hanya dapat membaca.
    - Voice yang sudah direspons tetapi tidak diproses dalam batas waktu membawa atasan ke chat dengan Ingatkan / Tugaskan PIC / Proses.
  - **Tugaskan PIC** untuk Voice bertingkat: SH ke GL Section-nya (hanya bila Section punya GL); Manager ke GL/SH department (termasuk level yang dilewati); level divisi ke GL/SH/Manager di divisi.
  - **Ingatkan** hanya notifikasi kepada PIC yang ditugaskan atau pemegang di bawahnya, maksimal satu kali per hari (WIB) per orang per Voice.
  - Respons sheet GL/SH: Balas pesan / (Tugaskan PIC) / Naikkan ke atasan / Proses sendiri. Atasan: Balas pesan / Tugaskan PIC / Proses sendiri / Naikkan ke atasan. Setelah Direspon: tombol Naikkan atau Ingatkan.
- **Voice Tim Saya dan tahap (5c):**
  - Section Head dapat membaca (baca-saja) General Voice yang dilaporkan anggota Section-nya; Group Leader hanya Line-nya. Dashboard basis Voice Tim Saya untuk GL juga dibatasi Line.
  - Manager dan pimpinan divisi tetap memakai cakupan department/divisi.
  - Detail Voice bertingkat menampilkan **Tahap penanganan** kepada responder (bukan pelapor): setiap level beserta nama, ditandai selesai, sedang ditangani, atau berikutnya.
  - Chat dengan lebih dari tiga peserta menampilkan maksimal lima avatar, sisanya sebagai "+N", dan tombol **Detail** untuk daftar lengkap.
- **Sedang tidak masuk (6):** GL ke atas membuka Akun → **Sedang tidak masuk**, memilih periode (hari WIB, mulai hari ini, maksimal 60 hari) dan pengganti.
  - **Pengganti yang dapat dipilih:** level sama atau satu level di atas dalam unitnya:
    - GL → GL Section yang sama atau SH Section;
    - SH → SH department atau Manager;
    - Manager → Manager divisi atau DDH/DH;
    - DDH/DH → DDH/DH divisi.
  - **Selama periode aktif:**
    - pengganti bertindak dengan hak orang yang tidak masuk atas Voice yang dipegang, ditugaskan, atau menjadi PIC-nya (termasuk Selesaikan);
    - Voice tersebut tampil di Voice Untuk Saya pengganti;
    - notifikasi ikut dikirim ke pengganti.
  - **Penugasan tetap:** Voice tetap tercatat pada pemegang aslinya dan otomatis kembali ketika periode selesai atau **Aktif kembali** ditekan.
  - **Pengganti juga tidak masuk:** jika pengganti juga sedang tidak masuk, level tersebut dilewati saat routing.
  - Pengganti menerima notifikasi saat ditunjuk.
- **Ubah severity (7):**
  - Responder yang dapat menangani Voice dapat **Ubah severity** selama Voice Terbuka atau Direspon, dengan alasan wajib.
  - Perubahan tercatat di timeline (Severity diubah); alasan tetap internal.
  - Setelah Diproses, severity tidak dapat diubah.
  - Batas waktu eskalasi Tahap 3 dihitung ulang sejak perubahan terakhir. Kenaikan ke Kritis memicu notifikasi Kritis Tahap 3.
- **Saran Private Voice (7):**
  - Klasifikasi AI (care-classification-v1.8) menandai General Voice yang pokoknya keluhan tentang atasan pelapor sendiri.
  - Halaman Tinjau menampilkan **Keluhan tentang atasan?** dengan tombol **Ubah ke Private Voice**, yang membawa pelapor kembali ke form dengan isi yang sama sebagai Private Voice.
  - Saran ini tidak memaksa: pelapor tetap dapat mengirim sebagai General Voice.
  - **Amandemen 5 November 2026 (ADR-0078, care-classification-v1.9): Private Voice wajib.**
    - Penanda berlaku untuk laporan harassment (termasuk pelecehan seksual), bullying, intimidasi, discrimination, retaliation, atau ancaman terkait pelaporan terhadap orang tertentu, siapa pun pelakunya. Keluhan kebijakan, beban kerja, approval, atau keputusan kerja biasa dari atasan tidak ditandai.
    - Halaman Tinjau menampilkan **Kirim sebagai Private Voice** dan mengganti tombol Kirim Voice dengan **Lanjut ke Private Voice**. Form Private terbuka dengan area, detail lokasi, judul, detail, dan foto tetap terisi; layar bergulir ke **Identitas kepada Komite**, dan pelapor hanya memilih identitas serta persetujuan kontak.
    - Server menolak submit General yang ditandai dengan `PRIVATE_VOICE_REQUIRED` (422). Klasifikasi manual berikutnya tidak menghapus penanda. Amandemen 5 November 2026 (care-classification-v1.10): penanda Private tetap berlaku walau confidence di bawah threshold; hasil tersebut disimpan sebagai klasifikasi AI (confidence rendah tercatat) sehingga pelapor tidak masuk Manual Fallback dan tidak dapat memilih kategori untuk mengirim sebagai General. Prompt menyebut mengejek, mengolok-olok, menghina, mempermalukan, merendahkan, membentak, dan mengucilkan sebagai bullying/intimidasi. Halaman pratinjau draft (/drafts/:id/preview) memakai kunci yang sama dan membuka form Private yang sudah terisi.
  - **Amandemen 9 November 2026 (ADR-0078): saran General untuk Private Voice.** Bila Private Voice jelas berisi masalah umum tempat kerja (fasilitas, AC, lampu, listrik, mesin, proses, sistem IT, layanan bersama, hazard) tanpa menyangkut orang tertentu atau hal pribadi/sensitif, AI mengisi generalSuggested. Halaman Tinjau dan pratinjau draft menampilkan pop-up **Cocok sebagai General Voice?** yang menyebut bahwa nama pelapor terlihat oleh tim yang menangani. **Pindah ke General** membuka form General dengan isian tetap dan pilihan Private dihapus; **Tetap Private** menutup pop-up. Ini hanya saran, tidak memaksa.

### 43.6 Tahap 3 — eskalasi otomatis (diimplementasikan, belum dirilis)

- **Batas waktu per pemegang.** Setiap pemegang mendapat batas waktu sesuai severity dari tabel Admin (§43.4) dan kalender kerja:
  - Voice baru: batas respons.
  - Setelah pemegang merespons: batas proses.
  - Voice yang diterima sudah Direspon (Naikkan manual, Handover ke kategori bertingkat, atau Tugaskan): batas respons + proses.
  - Ubah severity menghitung ulang batas yang berjalan; Proses menghentikannya.
- **Saat batas terlewati, worker menaikkan Voice:**
  - **Tidak pernah direspons:** level berikutnya memegang Voice, status tetap Terbuka, dan pemegang sebelumnya hanya dapat membaca.
  - **Diterima sudah Direspon lalu tidak diproses:** level berikutnya memegang Voice, status tetap Direspon, chat mendapat pesan "Diteruskan ke [Level]", dan pemegang sebelumnya tetap di chat.
  - **Direspon atau ditugaskan oleh pemegang tetapi tidak diproses:** level berikutnya bergabung ke chat ("[Level] bergabung ke percakapan") dengan Ingatkan / Tugaskan PIC / Proses, sementara pemegang bawah tetap dapat Proses.
  - **Puncak rantai:** tidak ada kenaikan lagi.
  - **Notifikasi:** penerima baru, pemegang sebelumnya, dan pelapor (teks generik).
- **Kategori fixed:** PIC yang ditugaskan dan tidak memproses dalam batas waktu menyerahkan Voice ke Manager route, dengan Ingatkan / Tugaskan ulang / Proses. Jika masih terlewati, DDH/DH divisi bergabung (SH → Manager → DDH/DH).
- **Voice Kritis:**
  - Kategori bertingkat memberi notifikasi **Voice Kritis** ke semua level rantai sejak dikirim, atau sejak dinaikkan ke Kritis.
  - Kategori fixed hanya memberi notifikasi baca-saja ke Manager department pelapor.
- Notifikasi juga dikirim ke pengganti bila penerima sedang tidak masuk (§43.5).

### 43.8 Batas waktu kategori fixed — 8 Oktober 2026

Kategori fixed (tanpa penanda `tiered`) memakai tabel batas per severity dan kalender kerja yang sama dengan kategori bertingkat (§43.4).

- **Terbuka di route owner:** batas respons dihitung sejak Voice masuk.
- **Direspon oleh Manager tanpa PIC:** batas proses dihitung sejak respons. Handover ke kategori fixed memberi Manager tujuan batas respons dan proses sekaligus.
- **Batas terlewat selama Voice masih di route owner:**
  - Voice **tidak naik**.
  - Manager menerima notifikasi **Segera respons / Segera proses Voice ini**.
  - Seluruh DDH/DH divisi department penanganan menerima notifikasi informasi **Voice belum direspons / belum diproses**.
  - Notifikasi dikirim sekali per batas waktu (event `DEADLINE_MISSED`).
  - Keterlambatan dihitung pada Manager di Performa Responder dan Tepat waktu.
- **Setelah PIC ditugaskan:** batas PIC berlaku. Bila terlewat, Manager dapat Ingatkan atau mengganti PIC. Bila Manager juga melewati batasnya, Voice naik ke DDH/DH seperti kategori bertingkat (§43.6).
- **Voice aktif lama** tanpa batas waktu diberi batas dari awal jendelanya: sejak masuk bila Terbuka, sejak respons pertama bila Direspon, atau sejak penugasan bila dipegang PIC. Voice lama yang sudah melewati batas langsung terhitung terlambat dan memicu notifikasi.
- **Kartu Voice** menampilkan **Sisa …/Terlambat …** terhadap batas jenjang saat Terbuka/Direspon, dan terhadap target penanganan saat Diproses.

### 43.7 Tahap berikutnya

- **Tahap 2:** Voice mulai di GL/SH, visibilitas baca-saja dan pemisahan Voice Untuk Saya/Tim Saya, aksi Naikkan/Tugaskan/Ingatkan/Proses di chat bertingkat, badge pelapor dari luar, handover Manager yang dilonggarkan, Sedang tidak masuk, ubah severity, dan saran AI ke Private Voice.
- **Tahap 3:** worker eskalasi otomatis berbasis kalender kerja, notifikasi eskalasi, dan notifikasi Critical. Setelah Tahap 3, aturan §15.4 "tanpa eskalasi otomatis" tidak lagi berlaku untuk kategori bertingkat.

## 44. CARE Admin memindahkan PIC General Voice — 5 November 2026

Status: **diimplementasikan di `feat/admin-pic-handover`, belum dirilis.** ADR-0079 mencatat keputusan lengkap.

- Di halaman detail Voice Admin (kartu **Penanganan**), CARE Admin memilih **Pindahkan PIC**, mengetik nama atau No. Reg, memilih responder dari hasil pencarian, mengisi alasan (opsional), lalu mengonfirmasi.
- Berlaku untuk General Voice berstatus Terbuka, Direspon, atau Diproses. Private Voice, Voice Selesai, dan Voice yang sedang menunggu keputusan handover Admin tidak dapat dipindahkan. Admin Divisi tetap read-only.
- Kandidat hanya responder aktif: Department Head, Section Head, Group Leader, atau pemilik route aktif.
- PIC baru menjadi pemilik route; PIC lama dilepas. Section Head/Group Leader juga menjadi handler agar Voice masuk ke daftar kerjanya. Rantai bertingkat dihapus dan batas waktu dihitung ulang. Voice Diproses kembali ke Direspon: target lama dihapus dan laporan selesai yang menunggu dikembalikan.
- Alasan hanya terlihat di riwayat handover Admin; pelapor dan workforce lain hanya melihat event "Tujuan ditentukan Admin" dan pesan sistem "Voice dialihkan ke {nama}". PIC baru menerima notifikasi handover, PIC lama menerima notifikasi perubahan.

## 45. Status baca notifikasi, tanda dibaca chat, dan Jawaban Cepat — 7 November 2026

Status: **diimplementasikan di `feat/voice-read-quick-answers`, belum dirilis.** ADR-0081 mencatat keputusan lengkap.

### 45.1 Notifikasi terbaca saat Voice dibuka

- `POST /voices/{id}/seen` menandai semua notifikasi belum dibaca milik akun untuk Voice tersebut, **kecuali** jenis `MESSAGE`, sebagai dibaca. Akses mengikuti scope detail; Voice di luar scope dijawab 404.
- `POST /voices/{id}/conversation/read` kini juga menandai notifikasi `MESSAGE` Voice tersebut sebagai dibaca, selain menghapus badge pesan belum dibaca.
- Workforce memanggil keduanya saat halaman detail/chat terbuka dan terlihat, saat Voice berubah, saat notifikasi baru masuk, dan saat aplikasi kembali ke foreground. Angka bel, Notification Center, dan badge ikon diperbarui segera.
- Tombol **Buka** dan **Tandai semua dibaca** di Notification Center tetap berlaku seperti sebelumnya.

### 45.2 Tanda dibaca chat

- Tabel `MessageRead` (pesan, akun, waktu baca) diisi saat peserta membuka chat, hanya untuk pesan `USER` dari orang lain yang belum tercatat; waktu baca pertama tidak berubah pada kunjungan berikutnya.
- Respons `GET /voices/{id}/messages` menambahkan `receipt` (`readBy`, `unread`) hanya pada pesan milik peminta. Peserta yang dihitung: pelapor, pemilik route atau pemegang tier, dan PIC aktif, tanpa pengirim. Nama dan peran mengikuti masking `participants`.
- Migrasi mengisi data lama dari `ConversationReadState`: pesan yang dibuat sebelum kunjungan terakhir dianggap dibaca pada waktu kunjungan terakhir itu (perkiraan).
- Tampilan: centang di samping jam pesan sendiri; tap membuka sheet **Info pesan**. Tidak ada status "terkirim ke perangkat" terpisah.

### 45.3 Jawaban Cepat

- CARE Admin mengelola template di menu **Jawaban Cepat**: tempat, nama (tombol, 1–30 karakter), isi (1–500 karakter), aktif/nonaktif, urutan, dan hapus. Setiap perubahan tercatat di Audit (`resourceType = QUICK_REPLY`). Division Admin tidak memiliki akses.
- Tempat: Respons · Balas pesan (`REPLY`), Respons · Proses sendiri (`PROCESS`), Respons · Tugaskan PIC (`ASSIGN`), Respons · Naikkan ke atasan (`ESCALATE`, juga dialog Naikkan di luar sheet Respons), Handover (`HANDOVER`), dan Selesaikan Voice (`CLOSE`, dipakai Lapor Sudah Selesai dan Tutup Voice).
- Batas 10 template per tempat; nama unik per tempat; ubah memakai `expectedVersion`. Isi awal dimasukkan oleh migrasi dan dapat diubah Admin.
- Responder melihat template aktif sebagai chip **Jawaban cepat** di atas kolom isian. Tap chip mengisi kolom kosong, mengganti template yang belum diubah, atau menambahkan kalimat di baris baru bila responder sudah menulis sendiri. Isi tetap dapat diedit sebelum dikirim; tempat tanpa template aktif tidak menampilkan baris chip.
- Endpoint: `GET /quick-replies` (workforce, template aktif per tempat); `GET/POST /admin/quick-replies`, `PATCH/DELETE /admin/quick-replies/{id}`, `PUT /admin/quick-replies/order` (CARE Admin).

---

## 46. Menu Admin berkelompok dan dashboard laporan — 8 November 2026

Tujuan: laporan dapat dibaca langsung dari CARE Admin tanpa olah data terpisah. Keputusan rinci di ADR-0082.

- **Menu.** Lima bagian berjudul (§11.5). "Union" di Admin menjadi **Komite** (menu Akun Komite, slot Ketua Komite / Komite 1 / Komite 2, jenis akun Komite); nilai enum dan endpoint tidak berubah.
- **Voice Explorer.** Filter: cari, status, visibility, severity, area, kategori (daftar kategori General yang dikonfigurasi), handler, **Dikirim dari / Sampai** (hari WIB). Di bawah filter ada **Ringkasan Voice** yang selalu mengikuti filter: Total, Terbuka, Direspon, Diproses, Selesai (dengan %), Terlambat; rata-rata respon pertama, rata-rata penyelesaian, dan rata-rata rating (dengan jumlah sampel, ukuran sama dengan dashboard organisasi); batang Kategori, Severity, Area. Klik status/kategori/severity/area menyaring daftar dan ringkasan sekaligus. Tombol **Sembunyikan** menggeser ringkasan ke atas menjadi satu baris angka sehingga tabel mendapat ruang; pilihan diingat per halaman di browser. **Unduh Excel** mengekspor Voice sesuai filter.
- **Voice Migrasi.** Voice dari platform lama (ADR-0061) tidak lagi tampil di Voice Explorer. Halaman sendiri berisi daftar (ID CARE, platform, ID lama, judul, kategori, severity, PIC), filter cari/kategori/severity/tanggal, dan ekspor; tanpa ringkasan.
- **Ekspor Voice (Admin).** Maksimal 10.000 Voice per ekspor. Identitas pelapor Private tidak ikut ekspor (ditulis "Private", PIC "Komite"); identitas Private tetap hanya dibaca per Voice dengan audit. Setiap ekspor tercatat `ADMIN_VOICE_EXPORT`.
- **Akun.** **Ringkasan Akun** mengikuti filter daftar: Total, Aktif, Legacy handler, Nonaktif, Sudah login (%), Belum login; batang Peran (Member, Group Leader, Section Head, Department Head, Deputy/Division Head; sudah login/total), Jenis akun, dan Login per divisi/departemen/seksi (satu tingkat di bawah unit terpilih). Klik angka atau batang menyaring daftar. **Ekspor belum login** di kepala halaman. Ringkasan dapat disembunyikan seperti Voice Explorer. Tampilan Admin Divisi tidak berubah.
- **Overview.** Voice bulan ini (sejak tanggal 1 bulan WIB berjalan), Perlu tindakan (handover menunggu, Voice terlambat, Critical belum selesai, remediation terbuka, Akun Komite, audit gagal), Akun workforce aktif (login terendah per divisi), dan satu baris status sistem; setiap baris membuka halaman terkait.
- **Menu digabung (revisi 8 November 2026).** Handover Admin dan Koreksi Kategori menjadi tab di Voice Explorer (Semua Voice · Handover Admin · Koreksi Kategori). Kalender & Eskalasi, Jawaban Cepat, dan Panduan menjadi satu menu **Pengaturan Sistem** dengan tiga tab. Halaman di dalam tab memakai judul bagian kecil; tombol aksinya (Tambah jawaban cepat, Upload PDF, Unduh Excel) tetap ada.
- **Tab per pekerjaan.** Route & Kategori: Remediation · Kategori · Lokasi shop (baris status route di atas). Kalender & Eskalasi: Kalender kerja · Batas waktu. Data Organisasi: Impor baru · Riwayat impor. Status Sistem: Kesehatan · Konfigurasi AI.
- **Endpoint baru (CARE Admin saja, akun lain 404):** `GET /admin/voices/summary`, `GET /admin/voices/export` (filter Voice Explorer + `origin`), `GET /admin/accounts/summary` (filter daftar akun). `GET /voices` menerima `origin=CARE|MIGRATED`; item daftar Voice membawa `legacyId`.

## 47. Profil pelapor dan header Detail Voice — 9 November 2026

Tujuan: responder mengetahui posisi pelapor di organisasi tanpa membuat halaman detail penuh, dan lokasi serta isi laporan menjadi bagian yang paling menonjol. Keputusan rinci di ADR-0083.

- **Header (Voice belum ditutup, tampilan penuh, semua audience non-Komite).** Urutan: judul → kotak **Lokasi** (latar biru muda, ikon pin, label LOKASI, Area tebal, Detail Lokasi di bawahnya) → grid dua kolom **Severity | Kategori**, lalu **PIC | Pelapor**. Pelapor hanya untuk General responder dan pimpinan (read-only). Sel terakhir yang sendirian di barisnya memakai lebar penuh. Header Voice Closed, header percakapan (compact), dan tampilan Komite tidak berubah.
- **Profil pelapor.** Nama pelapor berupa tautan; ketukan membuka sheet bawah (dialog di desktop) **Profil pelapor**: nama, No. Reg, lalu Divisi, Departemen, Section, Line. Section dan Line hanya tampil bila ada. Semua nilai berasal dari snapshot saat Voice dikirim, bukan data organisasi terkini.
- **Kartu Detail Voice.** Header kartu berlatar biru muda dengan ikon dokumen; garis biru tegas di sekeliling kartu dan glow biru lembut.
- **Kontrak.** `reporter.line` (nullable) ditambahkan pada detail `GENERAL_RESPONDER`, `LEADERSHIP_GENERAL_READ_ONLY`, dan `ADMIN_PRIVATE_FULL_IDENTITY_READ_ONLY`; skema `GENERAL_RESPONDER` kini juga mendokumentasikan `directorate`, `section`, dan `position` yang sudah dikirim server. Detail Komite (`UNION_IDENTIFIED`/`UNION_ANONYMOUS`) dan `REPORTER_SELF` tidak berubah.

## 48. Penanganan Khusus di dashboard, kredit penyelesaian ke PIC, dan saklar Voice migrasi — 10 November 2026

Tujuan: Voice Penanganan Khusus dapat dibuka sebagai daftar, **Selesai oleh saya** berarti pekerjaan PIC itu sendiri, dan angka dashboard tidak bercampur dengan Voice migrasi. Keputusan rinci di ADR-0084.

- **Chip Penanganan Khusus.** Kartu Status Voice (Voice Untuk Saya dan Voice Tim Saya) menampilkan chip kuning **N Penanganan Khusus ›** di bawah baris Perlu perhatian bila N > 0. Angkanya mengikuti semua filter dashboard. Ketukan membuka Voice Member (tab Voice Untuk Unit atau Voice Tim Saya) dengan filter **Tenggat → Penanganan Khusus** (`due=SPECIAL`). Tidak tampil di dashboard Director (read-only).
- **Selesai oleh saya = pekerjaan PIC.** Voice General yang ditangani orang itu sebagai PIC dan sudah selesai (penutupan terakhir belum dibuka kembali), ditambah laporan selesai yang masih menunggu persetujuan. Patokannya PIC (`currentHandlerId`), bukan siapa yang menekan Selesai atau Laporkan selesai: bila pengganti (substitute) menekan tombol untuk PIC yang sedang tidak masuk, penyelesaian dan waktunya dikreditkan ke PIC. Event tetap mencatat siapa yang menekan tombol. Data lama dipindahkan ke PIC oleh migrasi (Voice General CARE saja).
- **Saklar Migrasi.** Baris filter di kotak biru dashboard memuat saklar kecil **Migrasi** (nama aksesibel "Termasuk Voice migrasi"), default mati.
  - Mati: semua angka dashboard hanya Voice CARE: total, Status Voice, Butuh Tindakan Saya termasuk Selesai oleh saya, sebaran, Performa Responder, Diri Saya, partisipasi, dan total basis lain. Bucket "Migrasi Voice …" tidak tampil.
  - Nyala: URL membawa `migrated=1` dan Voice migrasi ikut dihitung seperti sebelumnya; Tepat waktu dan rata-rata tetap tanpa Voice migrasi (ADR-0061).
  - Voice Member mengikuti pilihan yang sama: tautan dari dashboard membawa `migrated=1` bila saklar nyala; tanpa itu daftar dan angka tab hanya Voice CARE. Pencarian tetap menemukan Voice migrasi lewat ID lamanya.
- **Kontrak.** Semua endpoint dashboard menerima `migrated=true|false` (default false). `GET /work-items` menerima `origin=CARE|MIGRATED`. `due` pada `GET /work-items` dan `GET /voices` menerima `SPECIAL`.

## 49. Time for Team (TFT) — pintu masuk di Home dan akses — 11 November 2026

Tujuan: karyawan berbagi kegiatan kebersamaan tim (olahraga, makan bersama, briefing, apresiasi) di dalam CARE, tanpa aplikasi atau akun terpisah. Rujukan desain: `Time for Team UIUX - CARE.pdf` (di luar repositori). Status bagian ini: **prototipe UI**; belum ada backend.

**Terkonfirmasi (disetujui pengembang utama CARE):**

- **Siapa yang melihat.** Semua pengguna CARE yang sudah masuk (karyawan terdaftar) melihat dan membuka TFT: Member, Group Leader, Section Head, Manager, Division Leadership, Director, Komite, dan Union Officer. Akun CARE Admin tidak termasuk karena hanya memakai aplikasi Admin.
- **Identitas.** TFT memakai autentikasi, identitas akun, dan hierarki organisasi CARE yang ada. Tidak ada registrasi atau basis data pengguna khusus TFT.
- **Izin rinci.** Hak membuat, mengubah, dan memantau catatan TFT ditentukan menurut peran dan cakupan organisasi. Tidak ada asumsi bahwa semua pengguna boleh mengubah atau mengelola semua catatan.
- **Pintu masuk (desain disetujui).** Kartu oranye muda **Time for Team** dengan ikon dan chevron, tepat di bawah kotak biru Home, di atas konten Home lainnya (pada dashboard operasional: di atas Butuh Tindakan Saya). Tampil di keempat bentuk Home: Home Member, dashboard operasional (termasuk Director), dan Home Komite/Union.
- **Sementara: Coming Soon (mengikuti mockup final "Time for Team Coming Soon UI").** Selama TFT belum rilis:
  - **Kartu:** ikon oranye, judul **Time for Team** dengan badge oranye membulat **Coming Soon** tepat di sampingnya, deskripsi "Aktivitas kebersamaan untuk memperkuat tim.", dan chevron. Di ponsel deskripsi dua baris; di tablet/desktop satu baris. Seluruh kartu dapat diketuk.
  - **Dialog:** ketukan membuka dialog di tengah layar (ponsel dan desktop) dengan tombol X di kanan atas, ilustrasi kalender biru dengan jam pasir oranye, judul **Time for Team**, badge **Coming Soon**, dan kalimat "Fitur Time for Team akan segera hadir di CARE. Nantikan pembaruannya!". Dialog ditutup dengan X, Escape, atau ketukan di luar dialog; fokus kembali ke kartu dan pengguna tetap di Home.
  - Kartu tidak membuka halaman TFT. Badge memakai oranye gelap `#c2410c` (bukan oranye terang mockup) agar teks putih memenuhi kontras WCAG AA.
- **Rute (ditutup selama Coming Soon).** Rute `/time-for-team` dihapus dari aplikasi workforce. Alamat itu, bila diketik, dialihkan ke Home oleh pengalihan bawaan shell untuk alamat yang tidak dikenal; halaman prototipe tidak dapat dibuka sama sekali. Kode halaman prototipe tetap disimpan untuk pengembangan berikutnya. Saat TFT dirilis, rute dipasang kembali di dalam shell workforce yang sama: tanpa sesi ke halaman masuk, aturan ganti password dan akun aplikasi lain tetap berlaku, tanpa pembatasan per kapabilitas.

**Sudah dibangun sebagai prototipe (data contoh, bukan fitur jadi; tidak dapat dibuka selama Coming Soon):** halaman TFT berisi kotak "Bagikan kegiatan bersama tim…", tab Semua / Postingan saya, kartu postingan (penulis, peran, unit, waktu, keterangan, foto, jumlah anggota, suka, komentar), sheet **Bagikan kegiatan**, dan ringkasan bulanan. Semua isi berasal dari data contoh statis di kode. Tombol Posting hanya menutup sheet. Suka hanya tersimpan di layar. Komentar dan Opsi belum berfungsi. Foto berupa bingkai ikon, dan logo TFT masih ikon sementara.

**Usulan (belum diputuskan):**

- Penyimpanan postingan, foto, suka, dan komentar di backend CARE, dengan aturan unggah foto yang sama seperti lampiran Voice.
- Siapa yang melihat postingan siapa (seluruh perusahaan, divisi, atau departemen), dan siapa yang boleh menghapus atau memoderasi.
- Ringkasan bulanan dihitung per unit dari data nyata.

**Belum diketahui:** aturan moderasi dan pelaporan konten, masa simpan foto, apakah TFT memicu notifikasi atau push, apakah CARE Admin perlu tampilan pemantauan TFT, logo resmi TFT, dan kapan Coming Soon diganti dengan fitur sebenarnya.

### 49.1 TFT Home V2 — 23 November 2026

Status: **dibangun secara lokal, belum di-commit, belum disetujui pengembang utama, belum dirilis; pengembangan ditunda.** Cabang `feat/tft-home-v2` (worktree `../CARE-tft-home-v2`, dari `origin/staging` 775d430). Pintu masuk dan dialog Coming Soon di Home CARE (§49 di atas) tidak berubah dan tetap menjadi perilaku bagi pengguna.

**Rujukan visual.** `TFT_Home_V2_2026-11-23.png` (di luar repositori) adalah acuan utama TFT Home yang dikunci pengguna. Acuan ini menggantikan semua mockup Home sebelumnya dan gambaran Home di `Time for Team UIUX - CARE.pdf`. PDF tetap menjadi rujukan sekunder untuk alur pelaporan, dokumentasi, monitoring, dan leaderboard. Kunci visual dari sisi pengguna bukan persetujuan manajemen. Halaman prototipe feed di §49 bukan dasar TFT Home V2.

**Kegiatan mingguan (konteks bisnis; belum dihitung di Home):**

- Manager Lunch with Team — setiap Rabu — tingkat Department.
- Casual 5 Minute Talk — setiap Kamis — tingkat Section.
- Jum’at Bersih — setiap Jum’at — tingkat Group.

Setiap unit yang berlaku memiliki satu kewajiban per kegiatan per minggu, berapa pun jumlah pemimpinnya. Completion Rate = kewajiban selesai / total kewajiban yang berlaku. Monitoring menelusuri Division → Department → Section → Group tanpa penghitungan ganda. Laporan wajib disertai foto dan dihitung selesai tanpa langkah persetujuan tambahan. Kewajiban, perhitungan, monitoring, dan izin belum dibangun.

**Terkunci (keputusan pengguna):**

- **Susunan Home:** header (kembali, logo TFT oranye, "Time for Team", lonceng); hero dengan pill CARE, latar fasilitas Toyota, gelombang biru, dan ilustrasi karyawan; "Pilih Kegiatan" dan "Sampaikan kegiatan tim kamu."; tiga kartu berurutan: Manager Lunch with Team (oranye; Setiap Rabu / Department), Casual 5 Minute Talk (biru; Setiap Kamis / Section), Jum’at Bersih (ungu; Setiap Jum’at / Group); lalu "Cerita dari TMMIN" dengan "Lihat Semua" dan satu kartu cerita berfoto (kategori, unit, tanggal, deskripsi).
- **Ilustrasi hero:** perempuan berambut gelap tanpa penutup kepala di kiri dan perempuan berhijab putih di tengah. Susunan ini tidak boleh dibuat ulang atau ditafsirkan ulang.
- **Navigasi bawah khusus TFT (ponsel),** kiri ke kanan: Beranda | Aktivitas | `+` | Monitoring | Leaderboard. `+` hanya ikon dengan nama aksesibel "Laporkan kegiatan". Tidak ada tab atas. Navigasi bawah CARE tidak dipakai di dalam TFT, dan komponen navigasi bersama CARE tidak diubah.
- **Tujuan yang belum dibangun** (tiga kartu, `+`, Aktivitas, Monitoring, Leaderboard, Lihat Semua, lonceng) membuka satu dialog Coming Soon yang dapat dipakai ulang. Tidak ada halaman placeholder. Beranda tetap di TFT Home; tombol kembali menuju Home CARE (`/`).
- **Lonceng:** titik merah V2 dipertahankan sebagai tampilan saja dan tidak mengklaim adanya notifikasi belum dibaca.
- **Cerita:** hanya data contoh, ditandai "Contoh", tidak boleh tampil sebagai laporan karyawan nyata. Tidak ada suka, komentar, atau interaksi sosial.
- **Prototipe lama** (`TimeForTeamPage` dan datanya) dipertahankan tanpa perubahan.
- **Pintu masuk Home CARE** tetap Coming Soon.

**Sementara (provisional), menunggu persetujuan tim:**

- **Desktop (≥1280 px):** kolom TFT di tengah (maks. 600 px) di dalam shell CARE; sidebar CARE tetap tampil dan menyorot Home; topbar CARE disembunyikan; navigasi TFT menempel di bawah kolom. Di bawah 1280 px tampil tata letak ponsel. Navigasi desktop belum final.

**Keputusan arsitektur yang menunggu persetujuan pengembang utama (belum ada ADR):**

- **Gerbang build pratinjau `VITE_TFT_PREVIEW=true`.** Rute `/time-for-team` (dimuat lazy) hanya terdaftar di build pratinjau. Build staging dan produksi tidak mengatur flag ini, sehingga alamat tersebut tetap jatuh ke Home dan kode TFT Home tidak ikut di-bundle.
- **Shell kontekstual TFT.** Di ponsel, `WorkforceShell` melewati chrome CARE untuk rute TFT (seperti layar Voice terkirim); di desktop hanya topbar yang disembunyikan.
- **Intent terpusat.** Semua tujuan melewati satu tipe intent (`report` dengan atau tanpa kegiatan, `activities`, `monitoring`, `leaderboard`, `stories`, `notifications`). Saat alur dibangun, dialog diganti navigasi tanpa mengubah pemanggil: kartu kegiatan → alur laporan dengan kegiatan terpilih; `+` → pemilihan kegiatan; laporan selesai → layar sukses → feed Aktivitas.

**Kebutuhan yang belum terpenuhi / belum diketahui:**

- **Aset resmi:** ilustrasi hero asli (resolusi tinggi, tanpa pill CARE yang menyatu), logo TFT (SVG), dan foto cerita contoh. Sementara dipakai bingkai netral; aset tidak boleh digenerate, digambar ulang, atau dipotong dari PNG acuan tanpa persetujuan.
- **Pemetaan Group:** `OrganizationUnit` CARE hanya sampai Department; Section dan line tersimpan sebagai teks pada keanggotaan. Pemetaan "Group" belum diverifikasi.
- Izin rinci pelaporan dan monitoring, tampilan produksi "Cerita dari TMMIN" sebelum ada data nyata, notifikasi TFT, dan detail PDF (belum dapat dirender pada sesi audit).

### 49.2 Pelaporan Kegiatan TFT (vertical slice) — 25 November 2026

Status: **dibangun secara lokal dengan data contoh dan pengiriman simulasi; belum di-commit, belum disetujui pengembang utama, belum dirilis.** Cabang `feat/tft-home-v2`, di belakang gerbang build pratinjau `VITE_TFT_PREVIEW` yang sama dengan TFT Home (§49.1). Pintu masuk Home CARE tetap Coming Soon. TFT Home V2 versi ponsel diterima secara prinsip; aset final dan polesan visual kecil ditunda; tata letak desktop belum diterima dan akan didesain ulang terpisah.

**Rujukan:** layar 2–7 dan "Bagian 2/3 (Updated)" di `Time for Team UIUX - CARE.pdf` (gambar diekstrak pada 25 November). Navigasi bawah mengikuti TFT Home V2 (Beranda | Aktivitas | `+` | Monitoring | Leaderboard), bukan tab atas atau "Lainnya" di PDF.

**Alur:** TFT Home → (kartu kegiatan, kegiatan terpilih) atau `+` → Pilih Kegiatan → Langkah 1 "Jenis Kegiatan" → Langkah 2 "Dokumentasi" → Kirim Laporan → "Laporan berhasil dikirim!" → Lihat Aktivitas.

- **Pilih Kegiatan** (`/time-for-team/lapor`): tiga kartu V2 dan catatan "Pilih kegiatan sesuai dengan jadwal yang telah ditentukan."
- **Langkah 1** (`/time-for-team/lapor/:kegiatan`): Unit pelaksanaan*, Tanggal*, Waktu* (mulai dan selesai), Lokasi*, Kategori topik* (hanya Casual 5 Minute Talk dan Jum’at Bersih), Ringkasan kegiatan (opsional, maks. 300 karakter), dan kotak centang "Tampilkan ringkasan kegiatan di feed Aktivitas".
- **Kategori terkunci (pilih satu):** Casual 5 Minute Talk — Apresiasi, Kebersamaan, Kolaborasi, Keselamatan, Kesehatan, Refleksi, Inspirasi, Motivasi. Jum’at Bersih — Kebersihan, 5R, Pemilahan, Perawatan, Keselamatan, Sampah, Standardisasi, Perbaikan. Manager Lunch with Team tanpa kategori.
- **Langkah 2** (`…/dokumentasi`): 1–5 foto wajib, JPG/PNG/WebP maks. 10 MB per foto (sama dengan lampiran Voice), kamera atau galeri lewat pemilih foto CARE, dikompresi sebelum dikirim. Langkah 2 tanpa langkah 1 yang lengkap (mis. setelah muat ulang) kembali ke langkah 1.
- **Berhasil** (`/time-for-team/lapor/berhasil`): hanya tampil setelah pengiriman; laporan yang valid langsung berstatus selesai (`COMPLETED`) tanpa persetujuan.

**Keputusan pengguna (25 November, default yang disetujui):**

- Unit pelaksanaan dan lokasi memakai daftar contoh yang ditandai "contoh"; tidak ada pencarian organisasi nyata.
- "Kategori lain" membuka isian teks bebas (maks. 50 karakter).
- Tanggal bawaan hari ini, tidak boleh di masa depan, semua hari diperbolehkan (tidak dibatasi pada hari jadwal).
- Laporan kedua untuk unit, kegiatan, dan minggu yang sama diperbolehkan tanpa peringatan; penghitungan sekali per minggu menjadi urusan backend dan monitoring.
- Kotak centang ringkasan di feed bawaan tidak dicentang (opt-in).
- "Lihat Aktivitas" kembali ke TFT Home dan membuka dialog Coming Soon Aktivitas, sampai feed Aktivitas dibangun.
- Ilustrasi sukses berupa bingkai netral dengan ikon centang; teks dipersingkat menjadi "Terima kasih telah berpartisipasi dalam Time for Team."
- Selama alur, `+` ditandai aktif; Beranda kembali ke TFT Home.
- Meninggalkan laporan yang sudah diisi lewat kontrol TFT meminta konfirmasi "Batalkan laporan?". Tombol kembali browser tidak dijaga karena aplikasi memakai `BrowserRouter`.

**Kontrak data (usulan, implementasi mock):** `TftReportInput` = kegiatan, unit (id, nama, tingkat), tanggal `YYYY-MM-DD`, waktu mulai/selesai `HH:mm`, lokasi (id, nama), kategori (null untuk Manager Lunch), ringkasan, `showSummaryInFeed`, dan 1–5 foto. `TftReportReceipt` = id, `COMPLETED`, waktu kirim, kegiatan. `TftReportService` (`listUnits`, `listLocations`, `submit`) disediakan lewat konteks React; pratinjau memakai mock di memori tanpa panggilan API CARE, dan klien API nyata dapat menggantikannya tanpa mengubah layar.

**Belum diketahui / menunggu:** sumber unit pelaksanaan per tingkat (termasuk pemetaan Group), daftar lokasi resmi, aturan hari jadwal dan duplikat mingguan di backend, endpoint dan penyimpanan foto, izin siapa yang boleh melapor untuk unit mana, feed Aktivitas, ilustrasi sukses resmi, dan tata letak desktop.

_Catatan 25 November (UX Audit V1, §49.3): kategori pilih-satu dengan "Kategori lain", pilihan lokasi tetap, dan `topicCategory` di kontrak data digantikan oleh §49.3._

### 49.3 UX Audit V1 — cerita dinamis, lokasi, tanggal & waktu, kategori topik — 25 November 2026

Status: **dibangun secara lokal di atas §49.2 dengan data contoh dan pengiriman simulasi; belum di-commit, belum disetujui pengembang utama, belum dirilis.** Rujukan: `TFT_UX_AUDIT_V1.md`.

- **Cerita dari TMMIN:** desain kartu tetap; isinya kini laporan terbaru yang dikirim hari ini (tanggal lokal), jika tidak ada maka laporan terbaru sebelumnya dengan tanggal kegiatan aslinya, dan jika belum ada sama sekali tampil "Belum ada kegiatan yang dilaporkan." Sumbernya feed yang sama dengan Aktivitas (`listFeed`), sehingga laporan simulasi yang berhasil langsung tampil. Ringkasan hanya tampil bila pelapor mencentang opsi feed; jika tidak, kartu menampilkan lokasi dan jam. Penanda asal: "Contoh" (konten desain), "Simulasi" (laporan pratinjau), tanpa penanda untuk data nyata. "Lihat Semua" → Aktivitas; kartu → detail aktivitas. Keduanya masih dialog Coming Soon (kontrak navigasi `activities` dan `activity` siap).
- **Lokasi (ketiga kegiatan):** satu combobox yang bisa dicari dan ditambah, pilih satu, bergaya kolom penerima email. Ketik untuk menyaring, nama mirip (kata sama atau salah ketik kecil) tampil lebih dulu dengan petunjuk, lalu "Tambahkan [nama]". Enter memilih atau menambah dan tidak pernah mengirim formulir. Nama dinormalisasi (spasi, huruf besar-kecil); kecocokan persis memakai entri yang ada. Lokasi baru berlabel "Baru" dan tertunda di laporan; masuk katalog bersama hanya setelah laporan berhasil. Laporan gagal atau dibatalkan tidak menambah apa pun. Prioritas plant **tidak** diterapkan karena data CARE belum memetakan lokasi ke plant.
- **Tanggal & waktu (ketiga kegiatan):** saat laporan dibuka, Tanggal = tanggal perangkat hari ini dan Waktu Selesai = jam perangkat saat itu; Waktu Mulai kosong. Nilai diambil sekali dan tidak ditimpa saat berpindah langkah. Tampilan selalu DD/MM/YYYY dan 24 jam HH:mm (diketik dengan pemisah otomatis). Tombol kalender membuka pemilih tanggal browser; tombol jam membuka daftar Jam 00–23 dan Menit 00–59. Ikon dekoratif dihapus; yang tersisa adalah tombol pemilih. Validasi: tanggal dan jam harus valid, tidak di masa depan, dan selesai setelah mulai pada hari yang sama (tidak ada aturan lewat tengah malam).
- **Kategori topik (Casual 5 Minute Talk dan Jum’at Bersih):** lima gelembung cepat (tombol toggle) plus "+ Kategori Lainnya". Gelembung diurutkan menurut seberapa sering pengguna memakai topik itu di laporan berhasil untuk kegiatan yang sama, lalu diisi kategori default yang disetujui (§49.2) tanpa duplikat. "Kategori Lainnya" membuka pencarian multi-pilih memakai combobox yang sama: pilih topik yang ada atau buat baru (langsung terpilih). Semua pilihan di luar lima gelembung tampil sebagai chip yang bisa dihapus. Minimal 1 topik, tanpa batas atas. Katalog terpisah per kegiatan, normalisasi dan aturan tertunda sama dengan lokasi. Manager Lunch tetap tanpa kategori. Nama baru maks. 50 karakter.

**Kontrak data (usulan, implementasi mock):** `TftReportInput.location` dan `topics[]` berupa `TftCatalogRef { id | null, name }`; `id: null` adalah nama baru yang diselesaikan server menurut nama ternormalisasi (kunci unik per katalog) agar tidak ada duplikat. `TftReportService` bertambah `listTopics(kegiatan)` (entri + hitungan pemakaian pengguna) dan `listFeed()` (laporan yang boleh dilihat pengguna, terbaru dulu). `TftFeedItem` membawa `origin: sample | simulated | live`. Mock: satu pelapor, belum ada model akses (semua item terlihat), katalog hilang saat muat ulang.

**Belum diketahui / menunggu:** model akses feed, pemetaan lokasi ke plant, siapa yang boleh menambah entri katalog dan apakah perlu moderasi, aturan penggabungan nama mirip di server, persetujuan pengembang utama dan ADR untuk kontrak katalog bersama.

### 49.4 Checkpoint: prototipe fungsional diterima Product Owner — 25 November 2026

Product Owner menerima **prototipe fungsional lokal** ini sebagai milestone pengembangan: TFT Home V2 versi ponsel (§49.1), alur Pelaporan Kegiatan dan Dokumentasi (§49.2), serta Cerita dari TMMIN yang dinamis, lokasi yang bisa dicari dan ditambah, default tanggal dan waktu, dan kategori topik multi-pilih yang bisa dicari dan ditambah (§49.3).

Penerimaan ini **bukan** persetujuan visual final, bukan persetujuan pengembang utama, bukan persetujuan integrasi backend, dan bukan izin rilis. Kode belum di-commit dan tetap di belakang `VITE_TFT_PREVIEW`.

**Keputusan bisnis dan arsitektur yang masih terbuka:**

- Persetujuan pengembang utama untuk gerbang pratinjau, shell TFT kontekstual, navigasi TFT, kontrak data laporan, dan kontrak katalog bersama, lalu ADR-nya.
- Endpoint laporan, penyimpanan foto, dan persistensi data.
- Sumber unit per tingkat (termasuk pemetaan Group), pemetaan lokasi ke plant.
- Izin siapa yang boleh melapor untuk unit mana dan siapa yang boleh melihat laporan mana di feed.
- Tata kelola katalog lokasi dan topik (siapa yang boleh menambah, moderasi nama mirip).
- Aturan hari jadwal dan duplikat mingguan.
- Desain ulang desktop dan aset final.

**Milestone berikutnya:** Aktivitas — feed dan detail kegiatan, yang menghubungkan laporan terkirim, feed Aktivitas, detail kegiatan, Cerita dari TMMIN, dan tombol "Lihat Aktivitas" di layar sukses.

### 49.5 Aktivitas — feed, detail, dan galeri dokumentasi — 26 November 2026

Status: **dibangun secara lokal dengan data contoh dan laporan simulasi; belum di-commit, belum disetujui pengembang utama, belum dirilis.** Rujukan: alur "Lihat Dokumentasi Lengkap" (Agenda #3) di `Time for Team UIUX - CARE.pdf`: 3-1 Tab Aktivitas dan 3-2 Detail Aktivitas (LOCKED), 3-3 Galeri Dokumentasi, 3-4 Fullscreen Photo Viewer. Tab atas dan "Lainnya" di PDF tidak dipakai; navigasi bawah TFT V2 tetap.

- **Feed** (`/time-for-team/aktivitas`): bulan berjalan sebagai bawaan, pemilih bulan (12 bulan terakhir), dan Filter jenis aktivitas (minimal 1; Reset). Bulan dan filter tersimpan di URL (`?bulan=YYYY-MM&kegiatan=…`) dan tetap saat kembali dari detail. Kartu terbaru di atas: ikon, nama kegiatan, unit, tanggal · jam · lokasi, ringkasan (hanya bila pelapor mengizinkan), dan hingga 3 foto (+N). Seluruh kartu membuka detail. Keadaan kosong: "Belum ada aktivitas di [bulan]." dan "Tidak ada aktivitas yang sesuai filter." dengan Reset filter.
- **Detail** (`…/aktivitas/:id`, judul header "Detail Aktivitas"): tanggal panjang, jam dengan durasi, lokasi, unit, kategori topik (chip, bila ada), Deskripsi (hanya bila pelapor mengizinkan ringkasan; sama dengan feed), Foto Dokumentasi (jumlah, 3 thumbnail yang membuka penampil), "Lihat Dokumentasi Lengkap", dan "Dibuat oleh" (nama, unit, waktu kirim). Id yang tidak dikenal (mis. laporan simulasi setelah muat ulang) menampilkan "Aktivitas tidak ditemukan".
- **Galeri** (`…/aktivitas/:id/dokumentasi`, judul "Dokumentasi"): semua 1–5 foto; ketuk membuka penampil foto CARE bersama (`Lightbox` dari `@care/ui`, tanpa perubahan): geser, panah, keyboard. Zoom, unduh, bagikan, dan ZIP belum ada.
- **Navigasi tersambung:** item Aktivitas dan "Lihat Semua" → feed; kartu Cerita dari TMMIN → detail (kembali ke Beranda); "Lihat Aktivitas" di layar sukses → feed menggantikan layar sukses, membuka bulan tanggal laporan itu, dan menandai kartunya "Baru saja dikirim". Monitoring, Leaderboard, dan Notifikasi tetap Coming Soon.

**Keputusan pengguna (26 November, default yang disetujui):** unduh/bagikan (3-5, 3-6) ditunda sampai backend; menu "…" tidak ditampilkan (isinya belum ditentukan); Deskripsi di detail mengikuti pilihan ringkasan di feed; "Dibuat oleh" menampilkan nama dan unit dari sesi CARE (pratinjau); filter hanya bulan dan jenis aktivitas (filter organisasi menunggu data); contoh "Contoh" bertanggal bulan berjalan.

**Data contoh:** tiga laporan "Contoh" (satu per kegiatan) bertanggal dalam bulan berjalan, pelapor "Pelapor contoh", foto berupa bingkai berlabel "Foto contoh". Gambar di folder "Dummy Stock Pictures" **tidak dipakai**: salah satunya bertanda air iStock (stok berlisensi yang belum dibeli), jadi semuanya menunggu foto contoh yang sah. Cerita dari TMMIN kini menampilkan contoh Manager Lunch bulan berjalan (sebelumnya bertanggal 12 Nov 2024).

**Kontrak data (usulan, implementasi mock):** `TftFeedItem` kini membawa `photos[]` (semua foto, urutan unggah) dan `reporter { name, unitName }`; `listFeed({ month?, activities? })` menyaring menurut bulan tanggal kegiatan dan jenis; `getFeedItem(id)` mengembalikan null bila tidak ada atau tidak boleh dilihat. Mock: semua laporan terlihat oleh semua orang.

**Penerimaan (26 November):** Product Owner menerima Aktivitas secara fungsional setelah uji penerimaan pengguna; ini bukan produk final. Perbaikan dan kebutuhan tambahan yang muncul dari uji tersebut ditunda ke audit menyeluruh modul TFT (Home, Pelaporan, Aktivitas, Monitoring, Leaderboard) setelah semua fitur inti selesai.

**Belum diketahui / menunggu:** siapa yang boleh melihat laporan dan nama pelapor, isi menu "…" (ubah, hapus, laporkan), unduh/ZIP/tautan berbagi, zoom foto, filter organisasi (Divisi, Departemen, Section), paginasi feed, foto contoh yang sah, dan persetujuan pengembang utama serta ADR untuk kontrak feed.

### 49.6 Monitoring — completion rate, drill-down, tren — 26 November 2026

Status: **dibangun secara lokal dengan organisasi dan partisipasi contoh ("Data contoh"); belum di-commit, belum disetujui pengembang utama, belum dirilis.** Rujukan: "Alur Monitoring (Agenda #4 — Final Proposal)" di `Time for Team UIUX - CARE.pdf` (4-1 Monitoring TMMIN dan 4-2 Detail Divisi LOCKED; 4-3 Tren, 4-4/4-5 Filter, 4-6 Drill-down). Tab atas, "Lainnya", dan tombol Leaderboard di dalam Monitoring tidak dipakai; Leaderboard punya tab sendiri di navigasi bawah.

- **Monitoring** (`/time-for-team/monitoring`): pemilih periode (bulan, 12 bulan terakhir, atau "Sepanjang [tahun]"), Filter, label "Data contoh", Completion Rate (cincin) dengan perubahan dari bulan lalu (panah dan teks, bukan warna saja; diketuk membuka tren), tiga ubin per kegiatan (persentase dan selesai/berlaku, "Belum jatuh tempo", atau "Tidak ada jadwal"), dan "Performa per Divisi" (5 teratas, "Lihat Semua …" bila lebih).
- **Drill-down** (`…/monitoring/:unit`): tampilan yang sama untuk Divisi → Departemen → Section; halaman Section menampilkan Group-nya (Jum’at Bersih) tanpa halaman lanjutan. Tombol kembali naik satu tingkat dengan periode dan filter yang sama.
- **Tren** (`…/monitoring/tren`, judul header "Tren Completion Rate"): grafik garis Januari sampai bulan berjalan (tahun berjalan atau tahun lalu), nilai terlihat saat disorot, dan tabel "Rincian per Bulan" (per kegiatan dan Total, terbaru di atas) sebagai tampilan aksesibel.
- **Filter** (4-4): Periode (Bulan ini, Tahun ini, Pilih bulan dan tahun), Organisasi (Divisi → Departemen → Section, bertingkat), Jenis Aktivitas (minimal 1); Terapkan dan Reset. Periode dan jenis disimpan di URL (`?periode=YYYY-MM|YYYY&kegiatan=…`), unit di path.

**Aturan perhitungan (diselaraskan Product Owner 26 November; berlaku sama untuk Monitoring dan Leaderboard, satu fungsi `completion`):**

- Setiap unit pada tingkat kegiatannya (Departemen → Manager Lunch, Section → Casual 5 Minute Talk, Group → Jum’at Bersih) punya satu kewajiban per minggu terjadwal.
- Satu penyelesaian per unit, per kegiatan, per minggu, berapa pun jumlah laporannya. **Sementara (menunggu konfirmasi bisnis):** laporan di hari apa pun pada minggu Senin–Minggu yang sama menyelesaikan kewajiban itu, termasuk sebelum hari jadwalnya.
- Status kewajiban: **selesai**; **terlambat** (hari jadwal sudah lewat tanpa laporan; masih bisa diselesaikan dalam minggu yang sama); **jatuh tempo hari ini**; **belum jatuh tempo**. Kewajiban yang berlaku = selesai + terlambat. Kewajiban hari ini dan mendatang yang belum selesai tidak menurunkan rate.
- Completion Rate = total selesai ÷ total kewajiban yang berlaku, juga untuk rate keseluruhan lintas kegiatan (menggantikan rata-rata sederhana per kegiatan dari versi pertama).
- Libur dan pengecualian belum dimodelkan.
- Semua pengguna melihat seluruh TMMIN di pratinjau; hak pemantauan menurut peran dan cakupan (lihat §49) tetap terbuka.

**Penerimaan (26 November):** Product Owner menerima Monitoring secara fungsional dengan penyelarasan aturan di atas. Data contoh diterima untuk pengembangan; nantinya harus diganti dengan data CARE nyata sehingga Home, Pelaporan, Aktivitas, Monitoring, dan Leaderboard memakai satu sumber kebenaran. Drill-down organisasi dan riwayat aktivitas tetap menjadi kebutuhan terbuka; perbaikan kecil ditunda ke audit menyeluruh TFT.

**Data contoh:** pohon organisasi contoh (5 divisi dengan nama dari mockup, masing-masing 2 departemen, 2 section, 2 group) yang memuat unit contoh formulir laporan; partisipasi contoh tetap per unit dan minggu; laporan simulasi di pratinjau ikut dihitung untuk unitnya.

**Kontrak data (usulan, implementasi mock):** `getOrganization()`, `getMonitoring({ period, unitId?, activities? })` → cakupan, rate, rate bulan lalu, per kegiatan dan total (selesai, terlambat, jatuh tempo hari ini, belum jatuh tempo, berlaku, rate), dan unit anak terurut; `getTrend({ year, unitId?, activities? })` → rate per bulan per kegiatan. Perhitungan nyata dilakukan backend.

**Belum diketahui / menunggu:** rumus dan target resmi, libur/pengecualian, perlakuan laporan di luar hari jadwal, pemetaan organisasi nyata (termasuk Group), hak melihat Monitoring per peran, ekspor, tampilan desktop, serta persetujuan pengembang utama dan ADR.

### 49.7 Leaderboard — 26–27 November 2026

Status: **dibangun secara lokal dengan organisasi dan partisipasi contoh ("Data contoh"); belum di-commit, belum disetujui pengembang utama, belum dirilis.** Rujukan: layar 10 "Leaderboard Departemen" di "Bagian 3/3" `Time for Team UIUX - CARE.pdf`. Opsi entry point di Monitoring (Agenda #6) tidak dipakai karena Leaderboard punya tab sendiri di navigasi bawah. Dengan ini semua fitur inti TFT (Home, Pelaporan, Aktivitas, Monitoring, Leaderboard) ada; hanya Notifikasi yang masih Coming Soon.

- **Halaman** (`/time-for-team/leaderboard`): tab tingkat Divisi | Departemen | Section | Group (bawaan Departemen; panah kiri/kanan, Home, End), pemilih periode yang sama dengan Monitoring, Filter (lembar Filter Monitoring: periode, "peringkat di dalam" Divisi/Departemen/Section, jenis aktivitas), label "Data contoh", dan cakupan ("Seluruh TMMIN" atau "Di bawah …"). Semua tersimpan di URL (`?tingkat=&periode=&kegiatan=&dalam=`).
- **Podium** tiga teratas (urutan baca 1, 2, 3; tampil 2 | 1 | 3) dengan mahkota, nomor peringkat, nama, rate, dan selesai/berlaku. Peringkat 4–10 dalam daftar dengan batang, lalu "Lihat Semua [tingkat] (n)". Setiap unit membuka halaman Monitoring-nya dengan periode dan filter yang sama.
- **Peringkat:** rate penyelesaian unit atas seluruh subtree-nya, dari fungsi `completion` yang sama dengan Monitoring (angka selalu cocok). Seri: lebih banyak kewajiban selesai lebih dulu, lalu nama; rate dan jumlah selesai yang sama berbagi nomor peringkat. Unit tanpa kewajiban yang berlaku tidak diperingkat dan dihitung dalam catatan di bawah daftar. Bila unit "di dalam" berada pada atau di bawah tingkat tab, halaman menjelaskannya.
- **Keputusan (default yang disetujui 26 November):** semua pengguna melihat seluruh TMMIN; unit pengguna sendiri belum disorot (identitas belum dipetakan ke unit); tidak ada poin, lencana, atau hadiah; tidak ada tombol Leaderboard di Monitoring; desktop ditunda.

**Kontrak data (usulan, implementasi mock):** `getLeaderboard({ period, level, parentId?, activities? })` → tingkat, induk, entri (unit, peringkat, rate, selesai, berlaku), dan jumlah unit yang belum diperingkat. Backend nyata harus memakai aturan perhitungan yang sama dengan Monitoring.

**Belum diketahui / menunggu:** hak melihat per peran, penyorotan unit sendiri, apakah peringkat memakai bobot atau ambang minimum kewajiban, aturan seri resmi, insentif, tampilan desktop, serta persetujuan pengembang utama dan ADR.

### 49.8 Aset resmi dan penyempurnaan Monitoring — 27 November 2026

- **Aset resmi** dari Product Owner dipakai apa adanya (byte identik, tanpa diubah atau diwarnai ulang), disimpan di `apps/web-voice/src/features/team/assets/`: `TFT_Hero_Banner.png` (832×270, banner Beranda; artwork sudah memuat label "CARE", jadi pil teks "CARE" di atas banner dihapus), `TFT_Logo.png` (62×50, di header TFT menggantikan bingkai sementara), dan `TFT_Report_Completion.png` (1536×1024, ilustrasi "Laporan berhasil dikirim!" menggantikan bingkai dan ikon centang). Ketiganya dekoratif (`alt=""`); judul halaman tetap menjadi teks.
- **Monitoring:** ringkasan empat status kewajiban di bawah ubin dihapus atas permintaan Product Owner. Aturan perhitungan (§49.6) tidak berubah: status tetap dihitung dan kewajiban hari ini serta mendatang tetap tidak menurunkan rate. Ubin Jum’at Bersih kini sejajar dengan dua ubin lain (ikon kilau ditempatkan di sudut ikon, tidak lagi menambah tinggi).
- **Catatan rilis:** pada build dengan TFT aktif, banner (318 KB) dan ilustrasi sukses (1,57 MB) ikut di-precache oleh PWA. Perlu keputusan sebelum rilis (mis. versi web yang lebih ringan dari pemilik aset, atau dikecualikan dari precache); build tanpa TFT tidak terpengaruh.

### 49.9 Revisi pasca-demo stakeholder: lokasi standar, shift, otorisasi pelaporan — 27–30 November 2026

Status: **dibangun secara lokal; data lokasi resmi dan sebagian aturan bisnis masih menunggu; belum di-commit, belum disetujui pengembang utama, belum dirilis.** Dasar: `TFT_POST_S_REQUIREMENTS_IMPLEMENTATION_V1_2026-11-27.md` (hasil demo dan review stakeholder 27 November). Bagian ini menggantikan isian waktu (§49.3) dan lokasi yang bisa dicari dan ditambah (§49.3) untuk ketiga kegiatan; kategori topik tidak berubah.

- **Manager Lunch with Team:** waktu mulai/selesai dihapus. Lokasi = dua dropdown bertingkat: **Area** (Karawang 1 & 2, Karawang 3, Sunter 1, Sunter 2) lalu **Kantin** dari area itu. Kantin nonaktif sampai area dipilih, dan dikosongkan setiap area berganti. Tidak ada lokasi teks bebas. Hanya Manager yang boleh melapor (Section Head tidak).
- **Casual 5 Minute Talk:** waktu diganti **Shift** wajib (Shift Siang / Shift Malam). Shift disarankan dari jam perangkat saat laporan dibuka dan bisa diubah; pilihan manual dipertahankan sepanjang alur (keterangan "Dipilih otomatis…" atau "Dipilih manual."). Lokasi = Area lalu **Lokasi** standar. Kategori topik, ringkasan, dan dokumentasi tetap.
- **Jum’at Bersih:** shift dan Area/Lokasi seperti Casual 5 Minute Talk. Untuk unit di bawah **PAD**, Lokasi dibatasi ke **PAD Office** dan **Common Area** (di area mana pun). Mengganti unit ke divisi lain mengosongkan lokasi. Hanya Manager yang boleh melapor.
- **Otorisasi pelaporan:** izin per kegiatan diambil dari layanan dan diperiksa di semua jalan masuk: kartu kegiatan di Beranda, `+` (halaman Pilih Kegiatan), rute langsung `/lapor/…` dan `/lapor/…/dokumentasi`, serta sekali lagi saat kirim (layanan menolak dengan galat terlarang). Pengguna tanpa izin melihat dialog **"Akses terbatas"** bergaya Coming Soon: badge "Khusus Manager", penjelasan singkat, tombol "Mengerti"; draf tidak dibuka. Kartu tetap terlihat.
- **Otorisasi pratinjau = peran simulasi**, ditandai di dialog ("Pratinjau: peran simulasi …"): `?simulasi-peran=manager|section-head|member` (bawaan Manager, diingat selama tab terbuka). CARE punya kapabilitas `MANAGER` (Admin menyebutnya "Department Head") dan `SECTION_HEAD`, tetapi pemetaan "Manager" untuk TFT belum dikonfirmasi, jadi tidak dipakai dan arsitektur otorisasi CARE tidak diubah.
- **Katalog lokasi terpusat** (`report/tft-locations.ts`, `getLocationCatalog()`): area resmi, daftar per jenis (Kantin / Lokasi) per area, dan daftar khusus PAD. Setiap daftar bertanda **resmi** atau **pengembangan**; formulir menampilkan "Daftar … sementara (menunggu data resmi)" untuk data pengembangan dan "Data … untuk [area] belum tersedia." bila kosong. Data pengembangan bernama "Kantin sementara n" / "Lokasi sementara n" (bukan nama resmi). Sunter 2 sengaja tanpa data untuk memperlihatkan keadaan kosong. Mengganti data cukup di katalog; formulir tidak perlu diubah.
- **Konsistensi lintas fitur:** waktu dan durasi dihapus dari kartu Aktivitas, detail, galeri, dan Cerita dari TMMIN; diganti tanggal · shift · "Tempat, Area". Laporan contoh lama tidak punya shift/area dan tidak dikarang (hanya tanggal dan nama tempat lamanya). Rumus Completion Rate, kewajiban mingguan, peringkat, dan navigasi tidak berubah; laporan simulasi tetap dihitung untuk unitnya.

**Kontrak data (usulan, implementasi mock):** `TftReportInput` = kegiatan, unit (dengan `divisionId`), tanggal, `shift` (`siang`/`malam` atau null), `location { areaId, areaName, placeId, placeName }`, topik, ringkasan, opsi feed, foto; tanpa `startTime`/`endTime`. `TftFeedItem` membawa `shift`, `areaName`, `locationName`. `getReportingPermissions()` mengembalikan izin per kegiatan; `submit` harus menolak kegiatan tanpa izin dan tempat di luar katalog.

**Menunggu data / keputusan bisnis:**

- Daftar resmi 10 kantin Karawang 1 & 2, lalu kantin area lain, dan daftar Lokasi untuk Casual 5 Minute Talk dan Jum’at Bersih.
- Batas jam resmi Shift Siang / Shift Malam. Saran pratinjau sementara: Siang 06:00–17:59, Malam selainnya (`SHIFT_SUGGESTION`).
- Apakah area untuk Casual 5 Minute Talk dan Jum’at Bersih sama dengan empat area Manager Lunch (diasumsikan sama), dan apakah PAD Office / Common Area berlaku di semua area (diasumsikan ya).
- Pemetaan peran "Manager" ke identitas CARE (kapabilitas atau jabatan), siapa yang boleh melapor Casual 5 Minute Talk (sekarang semua), dan apakah Director/Division leadership termasuk.
- Konsistensi dengan master area CARE yang ada (Voice memakai Karawang 1, Karawang 2, Karawang 3, Sunter 1, Sunter 2 terpisah, sedangkan TFT memakai "Karawang 1 & 2").

### 49.10 Refinement V2: otorisasi level minimum, Jum’at Bersih per Department, tiga foto, Leaderboard Divisi, filter periode — 30 November 2026

Status: **dibangun secara lokal; belum di-commit, belum disetujui pengembang utama, belum dirilis.** Dasar: `TFT_REFINEMENT_V2_2026-11-30.md`. Menggantikan bagian §49.6, §49.7 dan §49.9 yang bertentangan; selebihnya tetap.

**Standar kegiatan (direvisi):**

| Kegiatan                | Jadwal | Unit akuntabilitas |
| ----------------------- | ------ | ------------------ |
| Manager Lunch with Team | Rabu   | Department         |
| Casual 5 Minute Talk    | Kamis  | Section            |
| Jum’at Bersih           | Jum’at | Department         |

- **Otorisasi pelaporan = level organisasi minimum.** Level berurutan: Member < Group Leader < Section Head < Manager < Division Head < Director. Level minimum dan semua level di atasnya boleh melapor. Manager Lunch with Team dan Jum’at Bersih: minimal Manager. Casual 5 Minute Talk: **menunggu konfirmasi**, sementara terbuka untuk semua. Semua pengguna CARE tetap bisa melihat TFT. Pemeriksaan tetap di kartu, `+`, rute langsung, dan saat kirim. Dialog "Akses terbatas": "Laporan … hanya dapat dikirim oleh Manager atau jabatan di atasnya. Hubungi Manager unit kamu untuk melaporkannya."; tanpa istilah internal (Manager Up, SH Up, Hierarchical Reporting). Pratinjau memakai level simulasi `?simulasi-peran=member|group-leader|section-head|manager|division-head|director` (bawaan Manager, diingat per tab); tidak ada pengalih peran di layar. Pemetaan ke identitas CARE dan cakupan unit pelapor level atas belum dikonfirmasi; arsitektur otorisasi CARE tidak diubah.
- **Jum’at Bersih per Department (aturan bisnis menyeluruh):** kartu Beranda, pilihan unit (Department), validasi kirim (unit harus ditawarkan untuk kegiatan itu), kewajiban mingguan, agregasi organisasi, Monitoring, dan Leaderboard. Satu kewajiban per unit per kegiatan per minggu; beberapa laporan dari Department yang sama di minggu yang sama = satu penyelesaian. Shift dan lokasi tidak menambah kewajiban. Pembatasan lokasi PAD tetap. Karena tidak ada kegiatan di tingkat Group, organisasi contoh berhenti di Section dan drill-down Monitoring adalah Divisi → Departemen → Section (halaman Section tanpa peringkat di bawahnya).
- **Completion Rate tidak berubah:** total selesai ÷ total berlaku × 100%; selesai dan terlambat dihitung, yang jatuh tempo hari ini atau nanti tidak menurunkan angka.
- **Dokumentasi maksimal 3 foto** untuk ketiga kegiatan: keterangan "Maksimal 3 foto (wajib minimal 1)", ubin tambah "Tambah Foto (n/3)", pesan "Maksimal 3 foto.", dan layanan menolak kiriman di luar 1–3 foto. Laporan lama tidak dipotong (contoh yang ada berisi ≤ 3 foto; tampilan detail dan galeri menampilkan semua foto yang tersimpan).
- **Shift otomatis:** jam kerja resmi Shift Siang 07:15–16:00, Shift Malam 21:00–05:45 (dicatat sebagai `OFFICIAL_SHIFT_HOURS`). Saran otomatis sengaja memakai konvensi siang/malam, bukan jam resmi: 06:00–17:59 Siang, 18:00–05:59 Malam, dari jam lokal perangkat saat formulir dibuka; pilihan manual tidak pernah ditimpa. Berlaku untuk Casual 5 Minute Talk dan Jum’at Bersih.
- **Leaderboard hanya Divisi:** tab Divisi/Departemen/Section/Group dan filter unit induk dihapus. Podium, daftar, indikator, aturan peringkat dan seri (peringkat sama bila rate dan jumlah selesai sama) tetap, dengan perhitungan yang sama dengan Monitoring. Memilih Divisi membuka Monitoring Divisi itu dengan periode dan kegiatan yang sama.
- **Filter periode seragam** (Aktivitas, Monitoring, Leaderboard): dropdown **Bulan** (dengan "Semua" = setahun penuh) dan **Tahun** (tahun ini dan tahun lalu; bulan setelah bulan berjalan tidak ditawarkan), di bilah atas dan di lembar filter. Tanpa radio Bulanan/Tahunan atau tombol "Bulan & Tahun". Parameter URL `periode` = `YYYY-MM`, `YYYY`, atau (Monitoring) `YYYY-MM-DD..YYYY-MM-DD`.
- **Filter Monitoring:** Bulan, Tahun, tombol **Rentang Tanggal** di bawahnya, lalu Divisi → Departemen → Section (anak direset saat induk berganti) dan Jenis Aktivitas. Rentang Tanggal membuka Tanggal Mulai/Akhir (terisi awal dengan batas bulan terpilih), menonaktifkan Bulan/Tahun, bisa dibatalkan ("Batalkan Rentang Tanggal") untuk kembali ke bulan/tahun sebelumnya, dan divalidasi ("Isi tanggal mulai.", "Isi tanggal akhir.", "Tanggal mulai tidak boleh setelah tanggal akhir."). Rentang inklusif dan dipakai oleh indikator, rincian kegiatan, peringkat organisasi dan drill-down; bilah atas menampilkan rentangnya. Tren tetap bulanan untuk tahun awal rentang; "dari bulan lalu" hanya untuk periode bulan.
- **Atribusi periode (SEMENTARA, menunggu konfirmasi bisnis):** kewajiban mingguan masuk ke sebuah periode bila **tanggal jadwalnya** (Rabu/Kamis/Jum’at) ada di dalam periode itu, inklusif. Satu aturan untuk bulan, tahun dan rentang, terpusat di `scheduledDates` (`monitoring/tft-completion.ts`).
- **Filter Leaderboard:** Bulan, Tahun, Jenis Aktivitas saja (tanpa filter organisasi dan tanpa rentang tanggal). **Filter Aktivitas:** Bulan, Tahun, Jenis Aktivitas; filter lanjutan (Area, Shift, organisasi) tetap di backlog.
- **Interaksi filter:** Terapkan Filter menerapkan; Reset mengembalikan bulan dan tahun berjalan, seluruh organisasi, semua kegiatan, dan menghapus rentang tanggal. Satu komponen lembar filter (`TftFilterDialog`) dan satu komponen periode (`TftPeriodFields`) dipakai ketiga halaman.

**Masih menunggu:** daftar kantin dan lokasi resmi; pemetaan peran CARE dan cakupan pelaporan level atas; level minimum Casual 5 Minute Talk; konfirmasi area bersama dan berlakunya lokasi PAD; konfirmasi atribusi kewajiban untuk rentang tanggal.

### 49.11 Refinement V3: desktop responsif, Master Data V1.0, level minimum final, filter periode — 2 Desember 2026

Status: **dibangun secara lokal; belum di-commit, belum disetujui pengembang utama, belum dirilis.** Dasar: `TFT_Refinement_V3.md` dan `TFT_Master_Data_V1.zip` (2 Desember 2026). Menggantikan bagian §49.9 dan §49.10 yang bertentangan; selebihnya tetap. Mobile tidak didesain ulang.

- **Desktop (≥ 1280 px, breakpoint CARE):** sidebar CARE tetap (Home aktif); TFT tampil sebagai satu kartu lebar (maks. 1180 px) dengan header TFT, lalu navigasi horizontal **Beranda | Aktivitas | Monitoring | Leaderboard** dan tombol **Lapor Kegiatan** di kanan (Opsi A). Tanpa bottom nav di desktop; mobile tetap bottom nav lima butir tanpa navigasi horizontal. Beranda: hero penuh, lalu Pilih Kegiatan dan Cerita dari TMMIN berdampingan. Aktivitas: judul halaman, periode + Filter di kanan, kartu dua kolom. Monitoring: kartu ringkasan (Completion Rate, tren, tiga kegiatan) dan kartu Performa berdampingan. Leaderboard: podium di tengah, daftar selebar kartu. Formulir laporan (Manager Lunch, Casual, Jum’at Bersih), Dokumentasi, sukses, galeri dan tren: satu kolom terpusat 760 px (V0.2). Detail Aktivitas V0.2: tautan kembali ("Kembali ke Aktivitas") terpisah di atas judul halaman; satu kartu dengan fakta di kiri dan foto di kanan. Semua aturan desktop ada di `home/tft-desktop.css`, dibatasi `.tft-v2[data-desktop]`.
- **Periode dan filter:** judul "Peringkat Divisi" dihapus dari Leaderboard. Bulan menawarkan **12 bulan** (juga setelah bulan berjalan; bulan tanpa data menampilkan kosong/N/A seperti biasa); opsi **"Semua"** tebal. Aktivitas kini punya **Rentang Tanggal** yang sama dengan Monitoring (berdasarkan tanggal kegiatan, inklusif; pesan kosong "Belum ada aktivitas pada …"). Leaderboard tetap tanpa rentang.
- **Master Data V1.0 (data bisnis terkonfirmasi):** 4 area (Karawang 1 & 2, Karawang 3, Sunter 1, Sunter 2). **16 kantin** dari 5 plant untuk Manager Lunch; Karawang 1 & 2 menampilkan 10 kantin yang dikelompokkan per plant (Karawang 1: 7, Karawang 2: 3). Nama sama (Staff di Karawang 1, Karawang 3, Sunter 1) dibedakan oleh ID master. Laporan menyebut kantin sebagai "Kantin <nama>". **20 lokasi dasar** untuk Casual 5 Minute Talk dan Jum’at Bersih; CMK satu lokasi. Common Area bukan lokasi dasar. Label data sementara dihapus. ID master dipakai apa adanya; JSON adalah referensi bisnis, bukan skema produksi. Laporan lama menyimpan nama area/tempat saat dikirim, jadi tidak ditulis ulang.
- **Dropdown bertingkat:** ganti area → tempat direset; ganti unit ke Divisi lain → tempat direset (aturan PAD).
- **Aturan lokasi Jum’at Bersih:** unit PAD hanya **PAD Office** area itu + **Common Area**; unit non-PAD mendapat daftar area **tanpa** PAD Office dan Common Area. Diterapkan di UI dan saat kirim. Casual 5 Minute Talk tetap memakai daftar lengkap.
- **Level minimum (final):** Manager Lunch with Team **Manager Up**; Casual 5 Minute Talk **Section Head Up**; Jum’at Bersih **Manager Up**. Pemeriksaan di kartu, `+`/Lapor Kegiatan, rute langsung dan saat kirim. Dialog tetap; teks mengikuti level ("… hanya dapat dikirim oleh Section Head atau jabatan di atasnya …"). Pemetaan ke peran produksi CARE belum diasumsikan.
- **Tidak dibangun (konteks saja):** Aktivitas Saya, Edit/Hapus Laporan, Bagikan Aktivitas, Notification Center; tidak ada kontrol nonfungsional, infrastruktur notifikasi CARE tidak diubah.
- **Batasan diketahui:** melintasi 1280 px saat mengisi laporan memasang ulang TFT (struktur shell CARE berbeda antara mobile dan desktop), sehingga draf dan data simulasi pratinjau hilang. Perlu keputusan bila draf harus bertahan.

**Masih menunggu:** pemetaan peran CARE dan cakupan pelaporan level atas; konfirmasi atribusi kewajiban untuk rentang tanggal; gambar referensi desktop formulir V0.2 (tidak terlampir); penempatan aksi pelaporan desktop yang disetujui.

### 49.12 Refinement V4: Aktivitas Saya, Edit/Hapus, Bagikan, Tidak Ada Kegiatan, penilaian Admin, notifikasi, kontinuitas draf — 2 Desember 2026

Status: **dibangun secara lokal; belum di-commit, belum disetujui pengembang utama, belum dirilis.** Dasar: `TFT_Refinement_V4.md`. Semua di modul TFT `apps/web-voice` di balik `VITE_TFT_PREVIEW`; build tanpa flag tidak berubah.

- **Aktivitas Saya:** tab **Semua Aktivitas | Aktivitas Saya** (`?tab=saya`); periode, filter dan rentang tanggal tetap. Aktivitas Saya = laporan dan keterangan milik akun yang masuk. Menu elipsis: pemilik **Edit Laporan, Bagikan Aktivitas, Hapus Laporan**; orang lain dan item contoh tanpa pemilik **Bagikan Aktivitas** saja. Keterangan tidak dibagikan (hanya pemilik dan Admin yang melihatnya).
- **Kepemilikan dan 24 jam (`report/tft-records.ts`):** pemilik boleh mengubah/menghapus sampai 24 jam sejak `submittedAt` ASLI; edit tidak mengulang jendela. Setelah itu Edit/Hapus tetap terlihat tetapi tidak tersedia, dengan teks persis "Laporan hanya dapat diubah dalam waktu 24 jam setelah dikirim. Hubungi Admin untuk melakukan perubahan." (hapus: teks setara). Diperiksa di menu, rute langsung (`/time-for-team/ubah/:id` menampilkan alasan saja) dan di layanan pada setiap perubahan.
- **Edit Laporan:** dua langkah yang sama, terisi; judul "Edit Laporan", tombol "Simpan Perubahan". ID, jenis kegiatan, pelapor dan waktu kirim asli tetap. Foto tersimpan dipertahankan kecuali dihapus; total 1–3. Validasi, kewenangan pelaporan dan unit sama dengan laporan baru. Riwayat mencatat setiap field yang berubah (lama → baru), pelaku dan waktu. Aktivitas, Detail, Monitoring dan Leaderboard membaca data yang sama sehingga langsung ikut.
- **Hapus Laporan:** dialog "Hapus Laporan?" dengan teks persis dan tombol Batal / Hapus Laporan. Soft delete: catatan tetap (Admin bisa melihat beserta riwayat), hilang dari Aktivitas dan perhitungan. Kewajiban dihitung ulang dengan mesin bersama: masih ada laporan valid lain → tetap selesai; tidak ada → kembali ke aturan tanggal jadwal / penilaian.
- **Bagikan Aktivitas:** dialog (desktop) / bottom sheet (mobile): link aktivitas CARE terautentikasi, **Salin Link**, konfirmasi "Link berhasil disalin.", catatan "Hanya pengguna CARE yang berwenang dapat membuka link ini." Tanpa halaman publik atau pesan. Aktivitas terhapus/tersembunyi menampilkan "Aktivitas tidak ditemukan".
- **Jadwal:** tidak ada batas akhir; tanggal kegiatan tetap terpisah dari waktu kirim. Kewajiban mingguan dan kewenangan tidak berubah.
- **Tidak Ada Kegiatan:** tautan teks tenang di paling bawah formulir laporan, di bawah tombol utama. Form: jenis kegiatan (banner), unit, tanggal kegiatan (pilihan tanggal jadwal: berikutnya + 12 minggu ke belakang; layanan menerima tanggal jadwal lampau mana pun), alasan wajib 10–300 karakter, catatan "Alasan akan ditinjau oleh Admin.", tombol **Kirim Keterangan**. Status **Menunggu Peninjauan**; tidak otomatis selesai/dikecualikan. Ditolak bila kewajiban minggu itu sudah punya laporan valid atau keterangan aktif. Aturan pemilik dan 24 jam sama; keterangan yang sudah dinilai tertutup bagi pemiliknya.
- **Penilaian Admin:** Terlaksana (+1/+1), Tidak Terlaksana (0/+1, berlaku walau tanggal belum lewat), Pengecualian (0/0); alasan Admin wajib. Menunggu: aturan tanggal jadwal. Penyebut nol → N/A, unit tidak diperingkat. Satu kewajiban per unit/kegiatan/minggu: laporan valid selalu menentukan; penilaian berlaku lagi bila laporan dihapus. Penilaian ulang dicatat (lama → baru).
- **Administrasi TFT (SIMULASI):** di dalam modul TFT, hanya dengan `?simulasi-admin=ya`: **Manajemen Laporan** (semua catatan, filter jenis, termasuk yang dihapus, koreksi di luar 24 jam dengan alasan wajib, hapus dengan alasan wajib, riwayat) dan **Peninjauan Kegiatan** (Menunggu / Sudah Dinilai, alasan pelapor, tiga hasil + alasan, simpan dan hitung ulang). Masuk dari Beranda. Bukan izin CARE; tempat sebenarnya CARE Admin (`apps/web-admin`).
- **Notifikasi:** pusat notifikasi CARE kini punya tab **CARE | Time for Team** (`/notifications?tab=tft`); halaman CARE tidak diubah. Tab TFT: Semua / Belum Dibaca, titik belum dibaca, Tandai Semua Dibaca, tandai dibaca/belum per item, Buka menuju tujuan. Lonceng TFT membuka tab ini dan titiknya kini nyata. Pengingat H-1 / Hari H / H+1 (Selasa–Kamis, Rabu–Jumat, Kamis–Sabtu) untuk pengguna berwenang per unit, satu per tahap/unit/tanggal, berhenti bila ada laporan valid atau keterangan; H+1 dinilai ulang setelah penghapusan. Admin: keterangan baru, dan laporan/hapus yang memengaruhi penilaian. Pemilik: hasil penilaian. Jam kirim (07:00 diasumsikan), libur dan pengingat setelah H+1 dapat dikonfigurasi (`TFT_REMINDER_CONFIG`) dan MENUNGGU keputusan. Pengingat dibuat saat daftar dibaca; tidak ada penjadwal.
- **Kontinuitas draf:** draf laporan, koreksi dan keterangan disimpan di store per layanan di luar pohon React; melintasi 1280 px tidak lagi menghapus isian, foto atau langkah. Hanya memori: muat ulang tetap mulai dari awal, tidak ada penyimpanan ke disk. Meninggalkan formulir tetap meminta konfirmasi dan membuang draf.

**Konflik aturan (diputuskan, lihat §49.13):** (1) laporan valid menang atas penilaian dan Admin diberi tahu — disetujui (BL-01). (2) ~~penilaian ikut pindah~~ — diganti: koreksi unit/tanggal keterangan yang sudah dinilai wajib dinilai ulang (BL-02). (3) keterangan di muka diizinkan (BL-03); batas di muka tetap sampai tanggal jadwal berikutnya, menunggu konfirmasi. (4) edit unit/tanggal oleh pemilik dalam 24 jam diizinkan, kedua kewajiban dihitung ulang (BL-04).

**Masih menunggu:** integrasi CARE Admin dan izin Admin sebenarnya; API/penyimpanan backend dan migrasi; penjadwal dan pengiriman notifikasi (push), jam kirim, libur; login yang mempertahankan tujuan deep link (CARE saat ini mengarahkan ke `/login` tanpa tujuan); kebijakan persistensi/privasi draf (muat ulang, ganti akun, perangkat bersama).

### 49.13 Penyesuaian aturan bisnis TFT (BL-01–BL-13) di pratinjau — 3 Desember 2026

Status: **dibangun secara lokal; belum di-commit, belum disetujui pengembang utama.** Dasar: `TFT_BUSINESS_RULES_MASTER.md` V1.0 dan rencana integrasi `.agent/tftIntegrationPlan.md` (irisan 1). Hanya frontend pratinjau; tetap di balik `VITE_TFT_PREVIEW`. Menggantikan bagian §49.12 yang bertentangan.

- **BL-06:** alasan Tidak Ada Kegiatan wajib (tidak kosong), maksimal 300 karakter, **tanpa minimal 10 karakter**.
- **BL-05:** batas 12 minggu dihapus. Tanggal kegiatan keterangan kini diisi seperti formulir laporan (DD/MM/YYYY + kalender); boleh tanggal jadwal mana pun di masa lalu. Harus hari jadwal kegiatan ("Pilih tanggal hari Rabu.") dan paling lambat tanggal jadwal berikutnya (BL-03; batas di muka menunggu konfirmasi). Batas awal = tanggal mulai TFT (INT-04), belum ditetapkan.
- **BL-02:** jika unit atau tanggal keterangan yang sudah dinilai dikoreksi, penilaian **tidak pindah**: status kembali ke Menunggu Peninjauan, riwayat mencatat "penilaian lama → Menunggu Peninjauan", keterangan masuk lagi ke antrean Peninjauan Kegiatan. Koreksi alasan saja tidak membatalkan penilaian (INT-12 masih terbuka).
- **BL-09 / BL-11:** pengingat 07:00 WIB; tidak ada pengingat setelah H+1. Libur tetap terbuka (INT-07).
- **V4-001:** judul "Manajemen Laporan" (dan "Peninjauan Kegiatan", "Detail Laporan") tidak lagi tampil dua kali di desktop.
- **Belum (irisan berikutnya):** draf per akun yang bertahan setelah muat ulang (BL-13) butuh penyimpanan backend; tetap hanya memori di pratinjau.

**Keputusan integrasi (4 Desember 2026, rinci di `.agent/tftIntegrationPlan.md` §8):** diputuskan Product Owner — INT-02 pelaporan untuk unit sendiri dan bawahan (Manager: Department sendiri; Section Head: Section sendiri; Division Head: seluruh unit Division; Director: seluruh unit Directorate); INT-05 penilaian, koreksi dan penghapusan hanya CARE Admin, Division Admin hanya melihat data divisinya; INT-14 topik wajib untuk Casual 5 Minute Talk dan Jum’at Bersih. Diselesaikan dari arsitektur CARE: INT-01, 03, 06, 08, 09, 10, 12, 13, 16. Rekomendasi berlaku kecuali diubah: INT-07 pengingat tetap dikirim saat libur; INT-11 saran shift Siang 06:30–18:29 / Malam 18:30–06:29, tanggal malam = tanggal mulai shift; INT-15 keterangan tidak tampil di Semua Aktivitas. **Masih terbuka:** INT-04 tanggal mulai TFT (dibuat sebagai pengaturan; wajib sebelum rilis).

**Integrasi end-to-end lokal (4 Desember 2026, ADR-0087):** TFT kini berjalan di CARE API (`/api/v1/tft`, `/api/v1/admin/tft`) dengan tabel PostgreSQL sendiri, akun dan snapshot organisasi CARE, foto lewat `MediaService`, notifikasi dan pengingat 07:00 WIB lewat Outbox/Web Push, serta audit. Semua di balik `TFT_ENABLED` (bawaan mati; API menjawab 404). Peninjauan, koreksi dan penghapusan pindah ke CARE Admin (menu Time for Team; Division Admin hanya melihat divisinya). Notifikasi TFT tidak tampil di daftar notifikasi CARE. Diuji dengan organisasi sintetis, bukan data HR asli. **Belum:** draf di server (INT-08), perubahan saran shift (INT-11), kartu Home CARE masih "Coming Soon"; belum di-commit dan belum ditinjau pengembang utama.

**Kesiapan merge (7 Desember 2026, lokal, belum di-commit):** draf di server (BL-13/INT-08) dan saran shift Siang 06:30–18:29 / Malam 18:30–06:29 (INT-11) sudah dibangun. Kartu Home CARE membuka TFT hanya pada build pratinjau dengan data API; build lain tetap "Coming Soon". Diverifikasi dengan data organisasi asli (`CARE_ORG DATA_OCT.xlsx`) yang hanya dimuat ke database lokal lewat impor CARE: 8.484 baris masuk, 75 baris tidak lengkap dikeluarkan (perlu diperbaiki HR). Hasil uji, isu CARE bersama untuk pengembang utama, dan hal terbuka ada di `.agent/tftIntegrationPlan.md` §8b. **Masih terbuka:** UAT dan persetujuan Product Owner, tanggal mulai TFT (INT-04), cara rilis mengaktifkan TFT, tinjauan pengembang utama, dan paket merge.
**Revisi aturan peluncuran (14 Desember 2026, INT-04):** Akses dan Tanggal mulai kini pengaturan terpisah. CARE Admin dapat membuka atau menutup akses kapan saja, walau tanggal mulai belum ditetapkan; bawaan tetap Ditutup. Saat Dibuka sebelum tanggal mulai tiba (atau tanggal belum ditetapkan), karyawan dapat melihat dan menjelajah TFT, tetapi pelaporan, keterangan, kewajiban KPI baru, dan pengingat belum aktif; kartu laporan menampilkan popup "Pelaporan belum dimulai" ("Laporan dapat dikirim mulai DD/MM/YYYY." atau "Laporan dapat dikirim setelah tanggal mulai ditetapkan."). Panel Peluncuran menampilkan baris **Pelaporan** (Aktif / Belum aktif).

| Akses   | Tanggal mulai    | Karyawan          | Pelaporan                     | KPI dan pengingat                           |
| ------- | ---------------- | ----------------- | ----------------------------- | ------------------------------------------- |
| Ditutup | Belum ditetapkan | Coming Soon       | Nonaktif                      | Belum dimulai                               |
| Ditutup | Ditetapkan       | Coming Soon       | Nonaktif                      | Pengingat berhenti; data lama tetap         |
| Dibuka  | Belum ditetapkan | Lihat dan jelajah | Nonaktif                      | Belum dimulai                               |
| Dibuka  | Akan datang      | Lihat dan jelajah | Nonaktif sampai tanggal mulai | Belum dimulai sampai tanggal mulai          |
| Dibuka  | Sudah tiba       | Tersedia          | Aktif sesuai aturan yang ada  | Mengikuti tanggal mulai dan aturan yang ada |

Tanggal mulai yang sudah tiba terkunci (alasan + ketik `UBAH TANGGAL MULAI`), baik akses Dibuka maupun Ditutup. Perlakuan minggu saat akses Ditutup setelah tanggal mulai tidak diubah (masih dihitung seperti sebelumnya); keputusan Product Owner masih terbuka.

## 50. Nama pelapor Private yang disembunyikan juga tertutup bagi CARE Admin — 17 November 2026

Keputusan pemilik produk: bila pelapor Private memilih menyembunyikan nama, aplikasi Admin juga hanya menampilkan alias (mis. `Reporter-000047`). ADR-0085.

- **Detail Voice Explorer.** Audience baru `ADMIN_PRIVATE_ANONYMOUS_READ_ONLY` berisi `anonymousReporter.alias` dan consent kontak, tanpa No. Reg, nama, direktorat, divisi, departemen, seksi, jabatan, atau line. Kartu Pelapor menampilkan Alias dan "Pelapor menyembunyikan nama."
- **Chat, peserta, dan Riwayat.** Pesan, daftar peserta, dan nama pelaku di Riwayat menampilkan alias untuk pelapor, sama seperti yang dilihat Komite.
- **Pelapor menampilkan nama.** Tidak berubah: CARE Admin tetap melihat profil lengkap (`ADMIN_PRIVATE_FULL_IDENTITY_READ_ONLY`).
- **Penelusuran.** Identitas tetap tersimpan di database (`Voice.reporterNoRegSnapshot`, `reporterNameSnapshot`, dan seterusnya). Bila perlu ditelusuri, pemilik server membacanya langsung dari PostgreSQL di VPS; aplikasi tidak menyediakan tombol buka identitas.
- **Tetap.** Read-only dan audit `PRIVATE_*_READ` tidak berubah. Ekspor Admin sudah menulis "Private" tanpa identitas.
