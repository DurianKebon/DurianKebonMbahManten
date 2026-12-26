# MEMORY.md — Handoff Progress Aplikasi Stok & Kasir Stan (Kebon Durian Mbah Manten)

Dokumen ini berisi ringkasan progress terakhir agar bisa langsung dilanjutkan untuk **deploy** dan **merapikan Google Drive**.

---

## 1. Status Pekerjaan yang Sudah Selesai

Semua file aplikasi **Stok & Kasir Stan (PWA)** sudah selesai dibuat di folder `E:\Durian Kebon Mbah Manten\` dan lolos uji simulasi backend (19/19 skenario):

- **Backend Google Apps Script**: [`database/GoogleAppsScript_StokStan.gs`](database/GoogleAppsScript_StokStan.gs)
  - Otomatis membuat 5 tab di Google Sheets saat fungsi `setup()` dijalankan: `Stan`, `Produk`, `Mutasi_Stok`, `Penjualan`, `Pengaturan`.
  - Data stan & PIN awal:
    - **Stan Kebon** (`KBN`): PIN `1111` (AKTIF)
    - **Stan Harmoni** (`HRM`): PIN `2222` (AKTIF)
    - **Stan Jakarta** (`JKT`): PIN `3333` (SEGERA)
    - **Owner / Admin**: PIN `1234`
  - Mendukung: login PIN, stok masuk, penjualan (lokal `/butir`, premium `/kg`, es krim `/cup`), pembayaran **Tunai / Transfer** (siap QRIS nanti), klaim **Garansi / Rusak**, pembatalan nota (`voidSale`), kelola stan & produk oleh Owner, serta laporan semua stan.
- **Frontend PWA Mobile-First**:
  - [`stan.html`](stan.html)
  - [`assets/css/stan.css`](assets/css/stan.css)
  - [`assets/js/stan-app.js`](assets/js/stan-app.js)
  - [`stan-config.js`](stan-config.js) (tempat menempel `API_URL` dari Google Apps Script)
  - [`stan.webmanifest`](stan.webmanifest) & [`sw-stan.js`](sw-stan.js) + ikon [`assets/images/icon-192.png`](assets/images/icon-192.png) & [`assets/images/icon-512.png`](assets/images/icon-512.png)
- **Dokumentasi**: Panduan pasang sudah ditambahkan ke [`README.md`](README.md).
- **Verifikasi**: Syntax check (`node --check`) untuk `stan-app.js`, `sw-stan.js`, `stan-config.js`, `GoogleAppsScript_StokStan.gs` dan simulasi 19 skenario backend sudah **LOLOS**.

---

## 2. Tugas yang Belum Dikerjakan (Lanjutkan dari Sini)

1. **Deploy Google Apps Script & Buat Google Sheets**:
   - Buat Google Spreadsheet baru di folder Drive `06 - Kebon Durian Mbah Manten` (`1bcEKH71UG9AuUawG_EqgR_Gu5A21Tbpl`) atau via `sheets.new`.
   - Pasang isi `database/GoogleAppsScript_StokStan.gs` ke Apps Script, jalankan `setup()`, lalu **Deploy → Web app** (*Execute as: Me*, *Who has access: Anyone*).
   - Salin URL `/exec` dan tempel ke `stan-config.js` pada field `API_URL`.
2. **Deploy Frontend PWA ke GitHub Pages**:
   - Jalankan push ke GitHub Pages (bisa via `Deploy-Kebon-Durian-GitHub.bat` atau `git add . && git commit && git push`).
   - Verifikasi halaman `https://<user>.github.io/<repo>/stan.html` bisa dibuka & di-install di HP.
3. **Rapikan Google Drive**:
   - Target folder: `https://drive.google.com/drive/folders/1bcEKH71UG9AuUawG_EqgR_Gu5A21Tbpl` (`06 - Kebon Durian Mbah Manten`).
   - CLI `gdrive` sudah terhubung dengan akun `ajipcreative@gmail.com`.
   - Langkah awal: jalankan `gdrive readonly ls 1bcEKH71UG9AuUawG_EqgR_Gu5A21Tbpl` untuk melihat isi folder, lalu rapikan struktur foldernya (dan pastikan file Google Sheets baru berada di lokasi yang rapi).

---

## 3. Catatan Penting

- Halaman QRIS tablet lama (`kasir.html`) dan pembukuan lama (`pembukuan.html`) **tidak diubah**.
- Untuk menguji Apps Script/Sheets secara penuh dari browser, pastikan user sudah login akun Google dan mengizinkan akses saat `setup()` & `Deploy`.
