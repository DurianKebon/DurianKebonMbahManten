# Kebon Durian Mbah Manten — Landing Page, Kasir Tablet QRIS 0% MDR, Thermal Printer & Pembukuan Pusat

Ekosistem penjualan omnichannel (Kebun Keseneng, Pasar Durian, Bazar Keliling, & Website Luar Kota) untuk **Kebon Durian Mbah Manten** (Dusun Keseneng, Desa Sinduagung, Kec. Selomerto, Kab. Wonosobo, Jawa Tengah).

## 3 Halaman Utama Sistem
1. **[index.html](index.html) — Website Utama & Checkout QRIS Dinamis:**
   - 6 Varian Durian Satuan & 4 Paket Hampers Eksklusif + Form Reservasi Wisata Dieng.
   - Checkout menghasilkan **QRIS Dinamis Instan** (nominal terkunci otomatis) yang langsung tercatat ke Pembukuan Pusat + konfirmasi WhatsApp bernomor Nota.
2. **[kasir.html](kasir.html) — Aplikasi Kasir Tablet (POS Pasar Durian / Kebun / Keliling):**
   - Desain layar sentuh Tablet (Landscape/Portrait) dengan 2 mode visual: **Instrument Dark** (anti-silau di tenda pasar) & **Mode Terang**.
   - Kalkulator timbangan desimal presisi (`kg`), diskon pembulatan tawar-menawar pasar, dan multi-lokasi (`Pasar Durian`, `Kebon Mbah Manten`, `Bazar`, atau lokasi custom).
   - **Konverter QRIS Dinamis 0% MDR (Skema UMI Bank Indonesia):** Upload foto stiker QRIS Statis Bank / GoPay Merchant di menu *Pengaturan*, otomatis berubah menjadi QRIS Dinamis dengan nominal terkunci setiap transaksi!
   - **Thermal Printer 58mm & 80mm:** Cetak struk lunas maupun **kertas tagihan ber-QRIS** langsung via **Web Bluetooth (ESC/POS)** atau dialog cetak USB/Browser.
3. **[pembukuan.html](pembukuan.html) — Dashboard Pembukuan Pusat Owner (Kunci PIN):**
   - PIN awal: `1234` (bisa diganti lewat tombol *Ubah PIN*).
   - Rekap omzet kotor, bersih diterima, penghematan biaya admin MDR 0%, total tonase `kg` terjual, grafik per lokasi (**Pasar Durian vs Kebun vs Website**), tombol **Download Excel (`.CSV`)**, dan sinkronisasi 2 arah ke **Google Sheets** ([database/GoogleAppsScript_Pembukuan.gs](database/GoogleAppsScript_Pembukuan.gs)).

## Verifikasi Formal (100x Engineer Standard)
Jalankan verifikasi state-machine & invarian matematika uang/CRC-16 QRIS dengan Node.js:
```bash
node test/order-state-checker.mjs
node --test test/money-and-qris.test.mjs
```

## 4. Aplikasi Stok & Kasir Stan (PWA HP) — `stan.html`

Pencatatan **stok masuk, penjualan, dan garansi per stan** (Kebon, Harmoni, Jakarta, dst.). Backend gratis memakai Google Sheets + Apps Script; tampilan bisa di-*install* di HP lewat GitHub Pages.

| PIN awal | Akses |
|---|---|
| `1111` | Kasir **Stan Kebon** (KBN) |
| `2222` | Kasir **Stan Harmoni** (HRM) |
| `3333` | Kasir **Stan Jakarta** (JKT, status *Segera buka*) |
| `1234` | **Owner/Admin**: semua stan, laporan, kelola stan/PIN/produk/harga, batalkan nota |

**Cara pasang:**
1. Buka https://sheets.new → Extensions → Apps Script → tempel isi [database/GoogleAppsScript_StokStan.gs](database/GoogleAppsScript_StokStan.gs) → Save.
2. Pilih fungsi `setup` → **Run** → izinkan akses (tab & data awal dibuat otomatis).
3. **Deploy → New deployment → Web app** (Execute as: *Me*, Access: *Anyone*) → salin URL `/exec`.
4. Tempel URL di [stan-config.js](stan-config.js) (`API_URL`) lalu deploy ke GitHub Pages, **atau** isi di layar login → *Atur Server* (per HP).
5. Buka `https://<user>.github.io/<repo>/stan.html` di HP → menu browser → **Install aplikasi / Add to Home Screen**.

> Ganti PIN Owner `1234` setelah pertama login (tab Admin → Ganti PIN Owner). Kode Apps Script yang diubah wajib di-*Deploy → Manage deployments → New version*.

Fitur: lokal per **butir**, premium per **kg** (desimal timbangan), **es krim per cup**; bayar **Tunai (hitung kembalian) / Transfer** (QRIS menyusul); garansi ganti buah & buah rusak memotong stok; antrean offline otomatis terkirim saat sinyal kembali; semua pergerakan stok tercatat di tab `Mutasi_Stok`.
