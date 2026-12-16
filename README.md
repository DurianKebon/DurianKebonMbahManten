# Kebon Durian Mbah Manten — Landing Page Ads & Checkout Mayar.id

Website landing page konversi tinggi untuk **Kebon Durian Mbah Manten** (Dusun Keseneng, Desa Sinduagung, Kec. Selomerto, Kab. Wonosobo, Jawa Tengah).

## Fitur Utama
- **6 Varian Durian Satuan:** Duri Hitam (500rb/kg), Musang King (250rb/kg), Masmuar (220rb/kg), Bawor (150rb/kg), Durian Lokal Premium Keseneng (200rb/glundung ~1,5 kg), & Durian Lokal Super (100rb/kg).
- **4 Paket Hampers Eksklusif (Bobot Riil Premium ±2,5 kg/buah):** Hampers Lokal Super (350rb), Hampers Keseneng Klasik (475rb), Hampers Trio Nusantara (1,75 jt), & Hampers Sultan Mbah Manten (2,75 jt).
- **Marketing Scarcity Bar:** Kuota terbatas `100 kg/hari` (bisa diatur kapan saja di `config.js`).
- **Checkout Siap-Colok Payment Gateway Mayar.id:**
  - Tempel link pembayaran Mayar.id di `config.js` (`payment.mayarLinks` / `payment.defaultMayarLink`).
  - Selama link belum diisi, checkout otomatis fallback ke **WhatsApp Order Terformat** (`0851-2676-5158`) sehingga website sudah 100% bisa menerima pesanan.
- **Reservasi Wisatawan Dieng:** Form booking meja & sisihkan stok varian favorit untuk pengunjung makan langsung di bawah pohon.
- **Ads Pixel Ready:** Slot Meta Pixel, TikTok Pixel, dan Google Tag di `config.js` dengan event `PageView`, `AddToCart`, `InitiateCheckout`, dan `Lead`.

## Cara Preview Lokal
Buka langsung file `index.html` di browser (Chrome / Edge / Firefox).

## Cara Mengaktifkan Mayar.id & Pixel Iklan
Buka `config.js` lalu isi:
1. `tracking.metaPixelId`, `tracking.tiktokPixelId`, `tracking.googleTagId`
2. `payment.defaultMayarLink` atau `payment.mayarLinks["hampers-sultan"]`, dst.
