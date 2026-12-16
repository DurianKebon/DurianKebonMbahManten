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

  // Pengaturan Payment Gateway Mayar.id (Siap-Colok)
  payment: {
    providerName: "Mayar.id",
    // Ubah ke `true` begitu verifikasi profil Mayar.id selesai!
    // Selama `false`, seluruh checkout langsung diarahkan ke WhatsApp dengan invoice lengkap.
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
