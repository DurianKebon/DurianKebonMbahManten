/**
 * ============================================================================
 * KONFIGURASI TERPUSAT — KEBON DURIAN MBAH MANTEN
 * ============================================================================
 * Cara mengaktifkan Payment Gateway Mayar.id:
 * 1. Buat Payment Link di dashboard Mayar.id untuk masing-masing produk/hampers.
 * 2. Tempel URL-nya di objek `mayarLinks` di bawah ini (atau isi `defaultMayarLink`).
 * 3. Selama link masih kosong (""), tombol checkout otomatis fallback ke WhatsApp
 *    Order Terformat agar website tetap 100% bisa menerima pesanan sekarang juga!
 * ============================================================================
 */

window.MBAH_MANTEN_CONFIG = {
  brand: {
    name: "Kebon Durian Mbah Manten",
    tagline: "Durian Premium Asli dari Bawah Pohon • Sentra Keseneng Wonosobo",
    whatsappNumber: "6285126765158",
    whatsappDisplay: "0851-2676-5158",
    address: "Dusun Keseneng, Desa Sinduagung, Kec. Selomerto, Kab. Wonosobo, Jawa Tengah 56361",
    hours: "Setiap Hari • 10.00 – 22.00 WIB",
    googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=Durian+Kebon+Mbah+Manten+Keseneng+Sinduagung+Selomerto+Wonosobo",
    instagramUrl: "https://www.instagram.com/kebon_durian_mbah_manten/",
    tiktokUrl: "https://www.tiktok.com/@durian.kebon.mbah",
    grabfoodUrl: "https://grab.onelink.me/2695613898?pid=inappsharing&c=6-C8KDAXTEN8EKGA&is_retargeting=true&af_dp=grab%3A%2F%2Fopen%3FscreenType%3DGRABFOOD%26sourceID%3DA4pcqCZkS4%26merchantIDs%3D6-C8KDAXTEN8EKGA&af_force_deeplink=true&af_web_dp=https%3A%2F%2Fwww.grab.com%2Fdownload",
    grabfoodNote: "Tersedia juga di GrabFood (Area Wonosobo)",
  },

  // Pengaturan Marketing Scarcity di Landing Page
  scarcity: {
    dailyQuotaKg: 100,       // Tampilan marketing di landing page (kapasitas riil s/d 1.000 kg)
    remainingQuotaKg: 24,    // Sisa kuota hari ini yang ditampilkan (bisa diupdate kapan saja)
    seasonLabel: "Panen Raya Desember • Stok Segar Langsung Pohon",
  },

  // Pengaturan Tracking Ads (Isi ID Pixel Anda saat mulai run ads)
  tracking: {
    metaPixelId: "",         // Contoh: "123456789012345"
    tiktokPixelId: "",       // Contoh: "CXXXXXXXXXXXXXX"
    googleTagId: "",         // Contoh: "G-XXXXXXXXXX" atau "AW-XXXXXXXXXX"
  },

  // Pengaturan Payment Gateway Mayar.id & Sistem Kasir QRIS Dinamis 0% MDR
  payment: {
    providerName: "QRIS Dinamis Mbah Manten",
    // Mode Checkout Website:
    // - true  : Munculkan QRIS Dinamis Instan langsung di layar pembeli + catat ke Pembukuan Otomatis
    // - false : Gunakan Mayar.id (jika mayarActive: true) atau fallback ke WhatsApp
    instantQrisCheckout: true,
    mayarActive: false,
    defaultMayarLink: "https://mayar.to/durian-kebon-mbah-manten",
    mayarLinks: {
      // Satuan
      "lokal-super": "",
      "lokal-premium": "",
      "bawor": "",
      "masmuar": "",
      "musang-king": "",
      "duri-hitam": "",
      // Hampers
      "hampers-lokal-super": "",
      "hampers-keseneng-klasik": "",
      "hampers-trio-nusantara": "",
      "hampers-sultan": "",
      // DP Reservasi Makan di Kebun / Wisatawan Dieng
      "reservasi-vip-dieng": "",
    },
  },

  // Pengaturan Kasir Tablet (Pasar Durian / Kebun / Keliling) & Pembukuan Google Sheets
  pos: {
    merchantLabel: "KEBON DURIAN MBAH MANTEN",
    // Tempel String QRIS Statis resmi Bank/GoPay Merchant (Kategori UMI = MDR 0% s/d Rp 500rb, >500rb hanya 0,3%).
    // Bisa juga di-upload langsung lewat foto stiker QRIS di halaman kasir.html -> Pengaturan!
    qrisStaticBase: "",
    // URL Web App Google Apps Script untuk sinkronisasi otomatis ke Google Sheets (lihat database/GoogleAppsScript_Pembukuan.gs)
    googleSheetsWebhookUrl: "",
    // PIN awal untuk membuka Dashboard Pembukuan Owner (pembukuan.html) — bisa diganti di Pengaturan
    ownerPin: "1234",
    // Ukuran kertas Thermal Printer default (58 atau 80 mm)
    defaultPaperMm: 58,
  },

  // ==========================================================================
  // MENU KHUSUS KASIR TABLET (PASAR DURIAN / KEBUN / BAZAR) & DATABASE HPP
  // Catatan: `costPrice` adalah Harga Beli / Modal (Rp) yang bisa Anda isi
  // manual di sini ATAU langsung lewat tabel "Master Harga Beli (HPP) & Jual"
  // di halaman `pembukuan.html` (otomatis menghitung Laba Kotor / Margin!).
  // ==========================================================================
  posMenuExtras: [
    // --- DURIAN LOKAL SORTIR GRADE (PASAR DURIAN & KEBUN) ---
    {
      id: "lokal-grade-a",
      name: "Durian Lokal Grade A",
      category: "lokal-grade",
      price: 120000,
      costPrice: 0, // <-- Isi Harga Beli / Modal manual nanti (Rp)
      unit: "buah",
      avgWeightKg: 1.6,
      defaultQty: 1,
      badge: "Grade A • 120rb",
      image: "assets/images/lokal-premium-3.jpg",
    },
    {
      id: "lokal-grade-b",
      name: "Durian Lokal Grade B",
      category: "lokal-grade",
      price: 80000,
      costPrice: 0, // <-- Isi Harga Beli / Modal manual nanti (Rp)
      unit: "buah",
      avgWeightKg: 1.3,
      defaultQty: 1,
      badge: "Grade B • 80rb",
      image: "assets/images/lokal-premium-2.jpg",
    },
    {
      id: "lokal-grade-c",
      name: "Durian Lokal Grade C",
      category: "lokal-grade",
      price: 50000,
      costPrice: 0, // <-- Isi Harga Beli / Modal manual nanti (Rp)
      unit: "buah",
      avgWeightKg: 1.0,
      defaultQty: 1,
      badge: "Grade C • 50rb",
      image: "assets/images/lokal-premium-1.jpg",
    },
    {
      id: "lokal-kril",
      name: "Durian Lokal Kril",
      category: "lokal-grade",
      price: 30000,
      costPrice: 0, // <-- Isi Harga Beli / Modal manual nanti (Rp)
      unit: "buah",
      avgWeightKg: 0.8,
      defaultQty: 1,
      badge: "Kril • 30rb",
      image: "assets/images/lokal-premium-1.jpg",
    },

    // --- MENU OLAHAN & DESSERT DURIAN ---
    {
      id: "es-krim-durian",
      name: "Es Krim Durian",
      category: "olahan",
      price: 10000,
      costPrice: 0, // <-- Isi Harga Beli / Modal manual nanti (Rp)
      unit: "cup",
      avgWeightKg: 0.15,
      defaultQty: 1,
      badge: "Dessert • 10rb",
      iconType: "ice-cream",
    },
    {
      id: "es-teler-durian",
      name: "Es Teler Durian",
      category: "olahan",
      price: 0,     // 0 = "Harga Menyusul" (bisa diisi kapan saja atau diketik saat diklik di kasir)
      costPrice: 0, // <-- Isi Harga Beli / Modal manual nanti (Rp)
      unit: "porsi",
      avgWeightKg: 0.35,
      defaultQty: 1,
      pricePending: true,
      badge: "Harga Menyusul",
      iconType: "es-teler",
    },
  ],

  // Database Harga Beli / Modal (HPP) Awal untuk 6 Varian Utama & 4 Hampers (Isi manual kapan saja)
  defaultCostPrices: {
    "duri-hitam": 0,
    "musang-king": 0,
    "masmuar": 0,
    "bawor": 0,
    "lokal-premium": 0,
    "lokal-super": 0,
    "lokal-grade-a": 0,
    "lokal-grade-b": 0,
    "lokal-grade-c": 0,
    "lokal-kril": 0,
    "es-krim-durian": 0,
    "es-teler-durian": 0,
    "hampers-lokal-super": 0,
    "hampers-keseneng-klasik": 0,
    "hampers-trio-nusantara": 0,
    "hampers-sultan": 0,
  },

  // Katalog 6 Varian Durian Satuan
  products: [
    {
      id: "duri-hitam",
      name: "Duri Hitam (Black Thorn)",
      badge: "King of Kings • Paling Langka",
      badgeStyle: "gold",
      price: 500000,
      unit: "kg",
      avgWeightKg: 2.5,
      estimatedFruitPrice: 1250000,
      image: "assets/images/duri-hitam.jpg",
      imagePos: "center 45%",
      tasteProfile: "Manis pekat, legit creamy, pahit elegan khas Ochee, warna oranye tembaga.",
      idealFor: "Kolektor durian, hadiah VVIP, dan penikmat kelas atas.",
      minQty: 1,
      stepQty: 0.5,
      defaultQty: 2.5,
    },
    {
      id: "musang-king",
      name: "Musang King Premium",
      badge: "Best Seller",
      badgeStyle: "emerald",
      price: 250000,
      unit: "kg",
      avgWeightKg: 2.5,
      estimatedFruitPrice: 625000,
      image: "assets/images/musang-king.jpg",
      imagePos: "center center",
      tasteProfile: "Kuning kunyit cerah, daging super tebal, biji kempes, manis legit lembut.",
      idealFor: "Pecinta durian premium, kirim keluarga di kota besar.",
      minQty: 1,
      stepQty: 0.5,
      defaultQty: 2.5,
    },
    {
      id: "masmuar",
      name: "Masmuar (D168 / IOI)",
      badge: "Favorit Creamy",
      badgeStyle: "emerald",
      price: 220000,
      unit: "kg",
      avgWeightKg: 2.5,
      estimatedFruitPrice: 550000,
      image: "assets/images/masmuar.jpg",
      imagePos: "center center",
      tasteProfile: "Warna oranye keemasan, tekstur lembut lumer, manis gurih beraroma harum.",
      idealFor: "Pecinta rasa manis-creamy tanpa pahit berlebihan.",
      minQty: 1,
      stepQty: 0.5,
      defaultQty: 2.5,
    },
    {
      id: "bawor",
      name: "Bawor Premium",
      badge: "Daging Super Tebal",
      badgeStyle: "emerald",
      price: 150000,
      unit: "kg",
      avgWeightKg: 2.5,
      estimatedFruitPrice: 375000,
      image: "assets/images/bawor.jpg",
      imagePos: "center 72%",
      tasteProfile: "Daging kuning mentega tebal, biji kecil, perpaduan manis legit & sedikit pahit nikmat.",
      idealFor: "Makan rame-rame keluarga & oleh-oleh premium ekonomis.",
      minQty: 1,
      stepQty: 0.5,
      defaultQty: 2.5,
    },
    {
      id: "lokal-premium",
      name: "Durian Lokal Premium Keseneng",
      badge: "Signature Wonosobo",
      badgeStyle: "gold",
      price: 200000,
      unit: "glundung",
      avgWeightKg: 1.5,
      estimatedFruitPrice: 200000,
      image: "assets/images/lokal-premium-3.jpg",
      imagePos: "center 72%",
      tasteProfile: "Pilihan terbaik pohon tua Keseneng (±1,5 kg/glundung), aroma tajam, manis pahit khas lokal asli.",
      idealFor: "Penikmat durian lokal otentik & wajib coba saat ke Dieng.",
      minQty: 1,
      stepQty: 1,
      defaultQty: 2,
    },
    {
      id: "lokal-super",
      name: "Durian Lokal Super",
      badge: "Harga Kebun • Terlaris",
      badgeStyle: "subtle",
      price: 100000,
      unit: "kg",
      avgWeightKg: 1.5,
      estimatedFruitPrice: 150000,
      image: "assets/images/lokal-premium-1.jpg",
      imagePos: "center center",
      tasteProfile: "Fresh panen harian dari kebun Keseneng, manis legit, cocok untuk stok pesta durian keluarga.",
      idealFor: "Borongan keluarga, arisan, dan reseller.",
      minQty: 2,
      stepQty: 1,
      defaultQty: 3,
    },
  ],

  // 4 Paket Hampers Eksklusif (Berdasarkan bobot real durian premium ±2,5 kg/buah)
  hampers: [
    {
      id: "hampers-lokal-super",
      name: "Hampers Lokal Super",
      tier: "Paket Hemat • ±3 kg",
      price: 350000,
      normalPrice: 400000,
      weightInfo: "Total bobot ±3 kg (2 buah pilihan)",
      items: [
        "2 buah Durian Lokal Super (±3 kg @Rp 100rb/kg)",
        "Box Pengiriman Aman & Rapi",
        "Pita Eksklusif & Kartu Ucapan Custom",
        "Garansi 100% Ganti Baru",
      ],
      image: "assets/images/lokal-premium-2.jpg",
      featured: false,
    },
    {
      id: "hampers-keseneng-klasik",
      name: "Hampers Keseneng Klasik",
      tier: "Favorit Keluarga • ±3 kg",
      price: 475000,
      normalPrice: 540000,
      weightInfo: "Total bobot ±3 kg (2 glundung premium)",
      items: [
        "2 glundung Durian Lokal Premium Keseneng (~1,5 kg/buah)",
        "Hardbox / Box Eksklusif Mbah Manten",
        "Pita Emas & Kartu Ucapan Custom",
        "Garansi 100% Ganti Baru",
      ],
      image: "assets/images/lokal-premium-3.jpg",
      featured: false,
    },
    {
      id: "hampers-trio-nusantara",
      name: "Hampers Trio Nusantara",
      tier: "Best Seller Korporat • ±7,5 kg",
      price: 1750000,
      normalPrice: 1950000,
      weightInfo: "Total bobot ±7,5 kg (3 buah premium @2,5 kg)",
      items: [
        "1 buah Bawor Premium (±2,5 kg)",
        "1 buah Masmuar D168 (±2,5 kg)",
        "1 buah Musang King Premium (±2,5 kg)",
        "Keranjang Bambu / Box Premium + Pita & Kartu Ucapan",
        "Video QC Timbang sebelum dikirim + Garansi Penuh",
      ],
      image: "assets/images/musang-king.jpg",
      featured: true,
    },
    {
      id: "hampers-sultan",
      name: "Hampers Sultan Mbah Manten",
      tier: "VVIP Edition • ±7,5 kg",
      price: 2750000,
      normalPrice: 3100000,
      weightInfo: "Total bobot ±7,5 kg (3 buah Grade A @2,5 kg)",
      items: [
        "1 buah Duri Hitam / Black Thorn (±2,5 kg)",
        "1 buah Musang King Grade A (±2,5 kg)",
        "1 buah Masmuar Grade A (±2,5 kg)",
        "Packaging Kayu/Eksklusif + Pita Emas & Kartu Ucapan",
        "Prioritas Kirim Bis/Travel + Video QC + Garansi 100%",
      ],
      image: "assets/images/hampers-sultan.jpg",
      featured: true,
    },
  ],

  // Rute Pengiriman Box via Bis Malam / Travel Express dari Wonosobo
  shippingRoutes: [
    { region: "Jateng & DIY (Same Day)", cities: "Jogja, Semarang, Solo, Magelang, Purwokerto, Kebumen, Temanggung, Salatiga", eta: "3 – 6 Jam" },
    { region: "Jabodetabek & Jawa Barat", cities: "Jakarta, Bekasi, Tangerang, Depok, Bogor, Bandung, Cirebon, Tasikmalaya", eta: "Besok Pagi (Bis Malam / Travel)" },
    { region: "Jawa Timur", cities: "Surabaya, Sidoarjo, Malang, Madiun, Kediri, Gresik", eta: "Besok Pagi (Bis Malam / Travel)" },
  ],
};
