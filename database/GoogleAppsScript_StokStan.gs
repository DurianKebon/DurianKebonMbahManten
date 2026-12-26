/**
 * ============================================================================
 * GOOGLE APPS SCRIPT — BACKEND STOK & KASIR MULTI-STAN (GRATIS, TANPA HOSTING)
 * Proyek : Kebon Durian Mbah Manten
 * Dipakai: stan.html (PWA di HP kasir & owner)
 * ============================================================================
 *
 * CARA PASANG (±5 MENIT):
 * 1. Buka https://sheets.new → beri nama "Stok & Kasir Stan - Mbah Manten".
 * 2. Menu Extensions (Ekstensi) → Apps Script.
 * 3. Hapus kode bawaan, COPY-PASTE seluruh isi file ini, Save (Ctrl+S).
 * 4. Pilih fungsi `setup` di toolbar → klik Run → izinkan akses (Authorize).
 *    Tab Stan, Produk, Mutasi_Stok, Penjualan, Pengaturan akan dibuat otomatis
 *    beserta data awal (Kebon=1111, Harmoni=2222, Jakarta=3333, Owner=1234).
 * 5. Deploy → New deployment → type "Web app"
 *      - Execute as   : Me
 *      - Who has access: Anyone
 *    Salin "Web app URL" (berakhiran /exec).
 * 6. Tempel URL itu di file `stan-config.js` (STAN_API_URL), atau di layar login
 *    stan.html → "Atur Server".
 *
 * Setiap kali kode ini diubah: Deploy → Manage deployments → Edit → Version: New.
 *
 * MODEL DATA (sederhana & bisa diaudit):
 *  - Semua pergerakan stok dicatat di 1 tabel `Mutasi_Stok` dengan qty bertanda:
 *      MASUK (+), JUAL (−), GARANSI (−), RUSAK (−), KOREKSI (±), BATAL (+)
 *    Sisa stok = SUM(qty) per Stan + Produk. Tidak ada angka stok yang "ditimpa".
 *  - Pembayaran sementara: TUNAI / TRANSFER (kolom siap untuk QRIS nanti).
 * ============================================================================
 */

const TZ = "Asia/Jakarta";
const SESSION_DAYS = 14;

const SH = {
  STAN: "Stan",
  PRODUK: "Produk",
  MUTASI: "Mutasi_Stok",
  JUAL: "Penjualan",
  SET: "Pengaturan",
};

const HEAD = {
  Stan: ["Kode", "Nama", "PIN", "Status", "Alamat", "Dibuat"],
  Produk: ["ID", "Nama", "Kategori", "Satuan", "Harga", "HPP", "Aktif", "Urut"],
  Mutasi_Stok: ["ID", "Waktu", "Tanggal", "Stan", "Tipe", "Produk_ID", "Produk", "Satuan", "Qty", "Ref", "Petugas", "Catatan", "Client_ID"],
  Penjualan: ["Nota", "Waktu", "Tanggal", "Stan", "Kasir", "Rincian", "Subtotal", "Diskon", "Total", "Metode", "Dibayar", "Kembali", "Status", "Catatan", "Items_JSON", "Client_ID", "HPP_Total"],
  Pengaturan: ["Kunci", "Nilai"],
};

// ---------------------------------------------------------------------------
// SETUP & SEED
// ---------------------------------------------------------------------------
function setup() {
  Object.keys(HEAD).forEach(getSheet_);
  const stan = getSheet_(SH.STAN);
  if (stan.getLastRow() < 2) {
    const now = nowStr_();
    stan.getRange(2, 1, 3, 6).setValues([
      ["KBN", "Stan Kebon Mbah Manten", "1111", "AKTIF", "Dusun Keseneng, Sinduagung, Selomerto, Wonosobo", now],
      ["HRM", "Stan Harmoni", "2222", "AKTIF", "", now],
      ["JKT", "Stan Jakarta", "3333", "SEGERA", "", now],
    ]);
    stan.getRange("C:C").setNumberFormat("@");
  }
  const produk = getSheet_(SH.PRODUK);
  if (produk.getLastRow() < 2) {
    const seed = [
      ["lokal-premium", "Lokal Premium Keseneng", "lokal", "butir", 200000, 0, "YA", 1],
      ["lokal-grade-a", "Lokal Grade A", "lokal", "butir", 120000, 0, "YA", 2],
      ["lokal-grade-b", "Lokal Grade B", "lokal", "butir", 80000, 0, "YA", 3],
      ["lokal-grade-c", "Lokal Grade C", "lokal", "butir", 50000, 0, "YA", 4],
      ["lokal-kril", "Lokal Kril", "lokal", "butir", 30000, 0, "YA", 5],
      ["duri-hitam", "Duri Hitam (Black Thorn)", "premium", "kg", 500000, 0, "YA", 10],
      ["musang-king", "Musang King", "premium", "kg", 250000, 0, "YA", 11],
      ["masmuar", "Masmuar (D168)", "premium", "kg", 220000, 0, "YA", 12],
      ["bawor", "Bawor Premium", "premium", "kg", 150000, 0, "YA", 13],
      ["es-krim-durian", "Es Krim Durian", "olahan", "cup", 10000, 0, "YA", 20],
    ];
    produk.getRange(2, 1, seed.length, 8).setValues(seed);
  }
  const set = getSheet_(SH.SET);
  if (set.getLastRow() < 2) {
    set.getRange(2, 1, 2, 2).setValues([["OWNER_PIN", "1234"], ["NAMA_USAHA", "Kebon Durian Mbah Manten"]]);
    set.getRange("B:B").setNumberFormat("@");
  }
  return "Setup selesai";
}

function getSheet_(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let s = ss.getSheetByName(name);
  if (!s) {
    s = ss.insertSheet(name);
    const h = HEAD[name];
    s.getRange(1, 1, 1, h.length).setValues([h])
      .setFontWeight("bold").setBackground("#0D261C").setFontColor("#FFFFFF");
    s.setFrozenRows(1);
  }
  return s;
}

// Cache baca per-eksekusi: tiap sheet cukup dibaca 1x per request (jauh lebih cepat).
const MEMO_ = {};
function invalidate_(name) { delete MEMO_[name]; }
function readRows_(name) {
  if (MEMO_[name]) return MEMO_[name];
  MEMO_[name] = readRowsRaw_(name);
  return MEMO_[name];
}
function readRowsRaw_(name) {
  const s = getSheet_(name);
  const last = s.getLastRow();
  if (last < 2) return [];
  const h = HEAD[name];
  const vals = s.getRange(2, 1, last - 1, h.length).getValues();
  return vals.map((r, i) => {
    const o = { _row: i + 2 };
    h.forEach((k, j) => (o[k] = r[j]));
    return o;
  });
}

function appendRows_(name, rows) {
  if (!rows.length) return;
  invalidate_(name);
  const s = getSheet_(name);
  s.getRange(s.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
}

function getSetting_(key, fallback) {
  const row = readRows_(SH.SET).find((r) => r.Kunci === key);
  return row ? String(row.Nilai) : fallback;
}

function setSetting_(key, value) {
  const s = getSheet_(SH.SET);
  const row = readRows_(SH.SET).find((r) => r.Kunci === key);
  invalidate_(SH.SET);
  if (row) s.getRange(row._row, 2).setNumberFormat("@").setValue(String(value));
  else appendRows_(SH.SET, [[key, String(value)]]);
}

// ---------------------------------------------------------------------------
// UTIL
// ---------------------------------------------------------------------------
function nowStr_() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd HH:mm:ss"); }
function todayStr_() { return Utilities.formatDate(new Date(), TZ, "yyyy-MM-dd"); }
function dateStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, "yyyy-MM-dd");
  return String(v || "").slice(0, 10);
}
function timeStr_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TZ, "yyyy-MM-dd HH:mm:ss");
  return String(v || "");
}
function round3_(n) { return Math.round(Number(n || 0) * 1000) / 1000; }
function money_(n) { return Math.round(Number(n || 0)); }
function newId_(prefix) {
  return prefix + Utilities.formatDate(new Date(), TZ, "yyMMddHHmmss") + Math.floor(Math.random() * 900 + 100);
}
function fail_(msg, code) { const e = new Error(msg); e.code = code || "ERR"; throw e; }
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------------------
// SESI LOGIN (token disimpan di Script Properties)
// ---------------------------------------------------------------------------
function createSession_(info) {
  const props = PropertiesService.getScriptProperties();
  const all = props.getProperties();
  const now = Date.now();
  Object.keys(all).forEach((k) => {
    if (k.indexOf("sess_") === 0) {
      try { if (JSON.parse(all[k]).exp < now) props.deleteProperty(k); } catch (_) { props.deleteProperty(k); }
    }
  });
  const token = Utilities.getUuid().replace(/-/g, "") + Utilities.getUuid().replace(/-/g, "");
  info.exp = now + SESSION_DAYS * 86400000;
  props.setProperty("sess_" + token, JSON.stringify(info));
  return token;
}

function getSession_(token) {
  if (!token) fail_("Silakan login dulu", "AUTH");
  const raw = PropertiesService.getScriptProperties().getProperty("sess_" + token);
  if (!raw) fail_("Sesi berakhir, silakan login ulang", "AUTH");
  const s = JSON.parse(raw);
  if (s.exp < Date.now()) fail_("Sesi berakhir, silakan login ulang", "AUTH");
  return s;
}

function requireOwner_(sess) { if (sess.role !== "owner") fail_("Khusus Owner/Admin", "FORBIDDEN"); }

// Kasir hanya boleh di stan-nya sendiri; owner bebas memilih stan.
function resolveStan_(sess, requested) {
  if (sess.role === "kasir") return sess.stan;
  const code = String(requested || "").toUpperCase();
  if (!code) fail_("Pilih stan terlebih dahulu");
  if (!readRows_(SH.STAN).some((s) => String(s.Kode) === code)) fail_("Stan tidak ditemukan");
  return code;
}

// ---------------------------------------------------------------------------
// HTTP ENTRY
// ---------------------------------------------------------------------------
function doGet() {
  return json_({ ok: true, service: "Stok & Kasir Stan - Kebon Durian Mbah Manten", time: nowStr_() });
}

function doPost(e) {
  let req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || "{}"); }
  catch (_) { return json_({ ok: false, error: "Format request tidak valid" }); }

  const READ_ONLY = { login: 1, logout: 1, bootstrap: 1, daySummary: 1, report: 1 };
  const lock = READ_ONLY[req.action] ? null : LockService.getScriptLock();
  try {
    if (lock) lock.waitLock(20000);
    const handler = ACTIONS[req.action];
    if (!handler) fail_("Aksi tidak dikenali: " + req.action);
    const data = handler(req);
    return json_({ ok: true, data: data });
  } catch (err) {
    return json_({ ok: false, error: String(err.message || err), code: err.code || "ERR" });
  } finally {
    if (lock) try { lock.releaseLock(); } catch (_) {}
  }
}

// ---------------------------------------------------------------------------
// AKSI
// ---------------------------------------------------------------------------
const ACTIONS = {
  login: function (req) {
    const pin = String(req.pin || "").trim();
    if (!/^\d{4,8}$/.test(pin)) fail_("PIN harus 4–8 digit angka");
    if (pin === getSetting_("OWNER_PIN", "1234")) {
      const info = { role: "owner", name: "Owner", stan: "" };
      return { token: createSession_(info), user: info };
    }
    const stan = readRows_(SH.STAN).find((s) => String(s.PIN) === pin);
    if (!stan) fail_("PIN salah");
    if (String(stan.Status) === "NONAKTIF") fail_("Stan ini sedang dinonaktifkan Owner");
    const info = { role: "kasir", name: "Kasir " + stan.Nama, stan: String(stan.Kode) };
    return { token: createSession_(info), user: info };
  },

  logout: function (req) {
    if (req.token) PropertiesService.getScriptProperties().deleteProperty("sess_" + req.token);
    return true;
  },

  bootstrap: function (req) {
    const sess = getSession_(req.token);
    const stans = readRows_(SH.STAN).map((s) => ({
      kode: String(s.Kode), nama: s.Nama, status: s.Status, alamat: s.Alamat,
      pin: sess.role === "owner" ? String(s.PIN) : undefined,
    }));
    const visibleStans = sess.role === "owner" ? stans : stans.filter((s) => s.kode === sess.stan);
    const products = readRows_(SH.PRODUK)
      .map((p) => ({
        id: String(p.ID), nama: p.Nama, kategori: p.Kategori, satuan: p.Satuan,
        harga: money_(p.Harga), hpp: sess.role === "owner" ? money_(p.HPP) : undefined,
        aktif: String(p.Aktif).toUpperCase() !== "TIDAK", urut: Number(p.Urut || 99),
      }))
      .sort((a, b) => a.urut - b.urut);
    const stanCode = sess.role === "kasir" ? sess.stan : String(req.stan || (visibleStans[0] && visibleStans[0].kode) || "");
    return {
      user: { role: sess.role, name: sess.name, stan: sess.stan },
      stans: visibleStans,
      products: products,
      stan: stanCode,
      stock: stanCode ? stockFor_(stanCode) : {},
      today: stanCode ? daySummary_(stanCode, todayStr_()) : null,
      serverTime: nowStr_(),
    };
  },

  stockIn: function (req) {
    const sess = getSession_(req.token);
    const stan = resolveStan_(sess, req.stan);
    return withToday_(stan, addMovement_(sess, stan, "MASUK", req, +1));
  },

  // Banyak item stok masuk dalam 1 request (dipakai tombol "Simpan" daftar stok masuk).
  stockInBatch: function (req) {
    const sess = getSession_(req.token);
    const stan = resolveStan_(sess, req.stan);
    const items = Array.isArray(req.items) ? req.items : [];
    if (!items.length) fail_("Daftar stok masuk kosong");
    const done = {};
    readRows_(SH.MUTASI).forEach((r) => { if (r.Client_ID) done[String(r.Client_ID)] = 1; });
    const pm = productMap_();
    const waktu = nowStr_();
    const rows = [];
    items.forEach((it, i) => {
      if (it.clientId && done[String(it.clientId)]) return;
      const p = pm[it.produkId];
      if (!p) fail_("Produk tidak dikenal: " + it.produkId);
      let qty = Math.abs(Number(it.qty));
      qty = p.Satuan === "kg" ? round3_(qty) : Math.round(qty);
      if (!(qty > 0)) fail_("Jumlah " + p.Nama + " harus lebih dari 0");
      const catatan = [req.sumber, it.catatan || req.catatan].filter(Boolean).join(" • ");
      rows.push([newId_("MAS-") + i, waktu, waktu.slice(0, 10), stan, "MASUK", String(p.ID), p.Nama, p.Satuan,
        qty, "", sess.name, catatan, String(it.clientId || "")]);
    });
    appendRows_(SH.MUTASI, rows);
    return withToday_(stan, { saved: rows.length, stock: stockFor_(stan) });
  },

  warranty: function (req) {
    const sess = getSession_(req.token);
    const stan = resolveStan_(sess, req.stan);
    const tipe = ["GARANSI", "RUSAK"].indexOf(req.tipe) >= 0 ? req.tipe : "GARANSI";
    return withToday_(stan, addMovement_(sess, stan, tipe, req, -1));
  },

  adjust: function (req) {
    const sess = getSession_(req.token);
    requireOwner_(sess);
    const stan = resolveStan_(sess, req.stan);
    const q = Number(req.qty);
    if (!isFinite(q) || q === 0) fail_("Qty koreksi tidak boleh 0");
    return addMovement_(sess, stan, "KOREKSI", req, q > 0 ? 1 : -1, true);
  },

  sale: function (req) {
    const sess = getSession_(req.token);
    const stan = resolveStan_(sess, req.stan);
    if (req.clientId) {
      const dup = readRows_(SH.JUAL).find((r) => String(r.Client_ID) === String(req.clientId));
      if (dup) return { nota: dup.Nota, duplicate: true, stock: stockFor_(stan) };
    }
    const items = Array.isArray(req.items) ? req.items : [];
    if (!items.length) fail_("Keranjang kosong");
    const prodMap = productMap_();
    let subtotal = 0, hppTotal = 0;
    const clean = items.map((it) => {
      const p = prodMap[it.id];
      if (!p) fail_("Produk tidak dikenal: " + it.id);
      const qty = p.Satuan === "kg" ? round3_(it.qty) : Math.round(Number(it.qty));
      if (!(qty > 0)) fail_("Qty " + p.Nama + " harus lebih dari 0");
      const harga = money_(it.harga != null ? it.harga : p.Harga);
      if (harga < 0) fail_("Harga tidak valid");
      const sub = money_(harga * qty);
      subtotal += sub;
      hppTotal += money_(Number(p.HPP || 0) * qty);
      return { id: String(p.ID), nama: p.Nama, satuan: p.Satuan, qty: qty, harga: harga, subtotal: sub };
    });
    const diskon = Math.max(0, money_(req.diskon));
    if (diskon > subtotal) fail_("Diskon melebihi subtotal");
    const total = subtotal - diskon;
    const metode = ["TUNAI", "TRANSFER", "QRIS"].indexOf(req.metode) >= 0 ? req.metode : "TUNAI";
    const dibayar = metode === "TUNAI" ? money_(req.dibayar || total) : total;
    if (metode === "TUNAI" && dibayar < total) fail_("Uang tunai kurang dari total");
    const nota = newId_(stan + "-");
    const waktu = nowStr_();
    const tanggal = waktu.slice(0, 10);
    const rincian = clean.map((c) => c.nama + " " + c.qty + " " + c.satuan).join("; ");
    appendRows_(SH.JUAL, [[
      nota, waktu, tanggal, stan, sess.name, rincian, subtotal, diskon, total, metode,
      dibayar, dibayar - total, "LUNAS", String(req.catatan || ""), JSON.stringify(clean),
      String(req.clientId || ""), hppTotal,
    ]]);
    appendRows_(SH.MUTASI, clean.map((c, i) => [
      nota + "-" + (i + 1), waktu, tanggal, stan, "JUAL", c.id, c.nama, c.satuan, -c.qty,
      nota, sess.name, "", String(req.clientId || "") + ":" + i,
    ]));
    return withToday_(stan, { nota: nota, waktu: waktu, total: total, kembali: dibayar - total, items: clean, stock: stockFor_(stan) });
  },

  voidSale: function (req) {
    const sess = getSession_(req.token);
    requireOwner_(sess);
    const row = readRows_(SH.JUAL).find((r) => String(r.Nota) === String(req.nota));
    if (!row) fail_("Nota tidak ditemukan");
    if (row.Status === "BATAL") fail_("Nota sudah dibatalkan");
    const s = getSheet_(SH.JUAL);
    invalidate_(SH.JUAL);
    s.getRange(row._row, 13).setValue("BATAL");
    s.getRange(row._row, 14).setValue(String(row.Catatan || "") + " | BATAL: " + String(req.alasan || "-"));
    const items = JSON.parse(row.Items_JSON || "[]");
    const waktu = nowStr_();
    appendRows_(SH.MUTASI, items.map((c, i) => [
      row.Nota + "-B" + (i + 1), waktu, waktu.slice(0, 10), String(row.Stan), "BATAL", c.id, c.nama,
      c.satuan, c.qty, row.Nota, sess.name, "Pembatalan nota", "",
    ]));
    return true;
  },

  daySummary: function (req) {
    const sess = getSession_(req.token);
    const stan = resolveStan_(sess, req.stan);
    return daySummary_(stan, String(req.tanggal || todayStr_()));
  },

  // ----- OWNER: KELOLA STAN -----
  saveStan: function (req) {
    const sess = getSession_(req.token);
    requireOwner_(sess);
    const kode = String(req.kode || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (kode.length < 2 || kode.length > 6) fail_("Kode stan 2–6 huruf/angka (contoh: JKT)");
    const nama = String(req.nama || "").trim();
    if (!nama) fail_("Nama stan wajib diisi");
    const pin = String(req.pin || "").trim();
    if (!/^\d{4,8}$/.test(pin)) fail_("PIN kasir harus 4–8 digit angka");
    if (pin === getSetting_("OWNER_PIN", "1234")) fail_("PIN kasir tidak boleh sama dengan PIN Owner");
    const status = ["AKTIF", "SEGERA", "NONAKTIF"].indexOf(req.status) >= 0 ? req.status : "AKTIF";
    const rows = readRows_(SH.STAN);
    if (rows.some((r) => String(r.PIN) === pin && String(r.Kode) !== kode)) fail_("PIN sudah dipakai stan lain");
    const s = getSheet_(SH.STAN);
    const existing = rows.find((r) => String(r.Kode) === kode);
    invalidate_(SH.STAN);
    if (existing) {
      s.getRange(existing._row, 2, 1, 4).setValues([[nama, pin, status, String(req.alamat || "")]]);
    } else {
      appendRows_(SH.STAN, [[kode, nama, pin, status, String(req.alamat || ""), nowStr_()]]);
    }
    s.getRange("C:C").setNumberFormat("@");
    return true;
  },

  // ----- OWNER: KELOLA PRODUK -----
  saveProduct: function (req) {
    const sess = getSession_(req.token);
    requireOwner_(sess);
    const id = String(req.id || "").toLowerCase().trim().replace(/[^a-z0-9-]/g, "-");
    if (!id) fail_("ID produk wajib");
    const nama = String(req.nama || "").trim();
    if (!nama) fail_("Nama produk wajib");
    const satuan = ["butir", "kg", "cup", "porsi", "pack"].indexOf(req.satuan) >= 0 ? req.satuan : "butir";
    const kategori = ["lokal", "premium", "olahan", "lainnya"].indexOf(req.kategori) >= 0 ? req.kategori : "lainnya";
    const row = [id, nama, kategori, satuan, money_(req.harga), money_(req.hpp), req.aktif === false ? "TIDAK" : "YA", Number(req.urut || 99)];
    const existing = readRows_(SH.PRODUK).find((r) => String(r.ID) === id);
    invalidate_(SH.PRODUK);
    if (existing) getSheet_(SH.PRODUK).getRange(existing._row, 1, 1, 8).setValues([row]);
    else appendRows_(SH.PRODUK, [row]);
    return true;
  },

  changeOwnerPin: function (req) {
    const sess = getSession_(req.token);
    requireOwner_(sess);
    if (String(req.oldPin) !== getSetting_("OWNER_PIN", "1234")) fail_("PIN lama salah");
    const pin = String(req.newPin || "");
    if (!/^\d{4,8}$/.test(pin)) fail_("PIN baru harus 4–8 digit angka");
    if (readRows_(SH.STAN).some((r) => String(r.PIN) === pin)) fail_("PIN sudah dipakai kasir stan");
    setSetting_("OWNER_PIN", pin);
    return true;
  },

  // ----- OWNER: LAPORAN SEMUA STAN -----
  report: function (req) {
    const sess = getSession_(req.token);
    requireOwner_(sess);
    const from = String(req.from || todayStr_());
    const to = String(req.to || from);
    const stans = readRows_(SH.STAN);
    const per = {};
    stans.forEach((s) => (per[s.Kode] = {
      kode: String(s.Kode), nama: s.Nama, status: s.Status, nota: 0, omzet: 0, tunai: 0, transfer: 0,
      hpp: 0, garansi: 0, rusak: 0, stock: stockFor_(String(s.Kode)),
    }));
    const produkTerjual = {};
    readRows_(SH.JUAL).forEach((r) => {
      const d = dateStr_(r.Tanggal);
      if (d < from || d > to || r.Status !== "LUNAS" || !per[r.Stan]) return;
      const p = per[r.Stan];
      p.nota++; p.omzet += money_(r.Total); p.hpp += money_(r.HPP_Total);
      if (r.Metode === "TUNAI") p.tunai += money_(r.Total); else p.transfer += money_(r.Total);
      JSON.parse(r.Items_JSON || "[]").forEach((it) => {
        const k = it.id;
        produkTerjual[k] = produkTerjual[k] || { nama: it.nama, satuan: it.satuan, qty: 0, omzet: 0 };
        produkTerjual[k].qty = round3_(produkTerjual[k].qty + it.qty);
        produkTerjual[k].omzet += money_(it.subtotal);
      });
    });
    readRows_(SH.MUTASI).forEach((m) => {
      const d = dateStr_(m.Tanggal);
      if (d < from || d > to || !per[m.Stan]) return;
      if (m.Tipe === "GARANSI") per[m.Stan].garansi = round3_(per[m.Stan].garansi - Number(m.Qty));
      if (m.Tipe === "RUSAK") per[m.Stan].rusak = round3_(per[m.Stan].rusak - Number(m.Qty));
    });
    return { from: from, to: to, stans: Object.keys(per).map((k) => per[k]), produk: produkTerjual };
  },
};

// ---------------------------------------------------------------------------
// LOGIKA STOK
// ---------------------------------------------------------------------------
function withToday_(stan, out) { out.today = daySummary_(stan, todayStr_()); return out; }

function productMap_() {
  const map = {};
  readRows_(SH.PRODUK).forEach((p) => (map[String(p.ID)] = p));
  return map;
}

function addMovement_(sess, stan, tipe, req, sign, allowSigned) {
  if (req.clientId) {
    const dup = readRows_(SH.MUTASI).find((r) => String(r.Client_ID) === String(req.clientId));
    if (dup) return { id: dup.ID, duplicate: true, stock: stockFor_(stan) };
  }
  const p = productMap_()[req.produkId];
  if (!p) fail_("Pilih produk yang valid");
  let qty = Math.abs(Number(req.qty));
  qty = p.Satuan === "kg" ? round3_(qty) : Math.round(qty);
  if (!(qty > 0)) fail_("Jumlah harus lebih dari 0");
  const id = newId_(tipe.slice(0, 3) + "-");
  const waktu = nowStr_();
  const catatan = [req.alasan, req.sumber, req.catatan].filter(Boolean).join(" • ");
  appendRows_(SH.MUTASI, [[
    id, waktu, waktu.slice(0, 10), stan, tipe, String(p.ID), p.Nama, p.Satuan,
    sign * qty, String(req.ref || ""), sess.name, catatan, String(req.clientId || ""),
  ]]);
  return { id: id, stock: stockFor_(stan) };
}

function stockFor_(stan) {
  const out = {};
  readRows_(SH.MUTASI).forEach((m) => {
    if (String(m.Stan) !== stan) return;
    out[m.Produk_ID] = round3_((out[m.Produk_ID] || 0) + Number(m.Qty || 0));
  });
  return out;
}

function daySummary_(stan, tanggal) {
  const sales = readRows_(SH.JUAL)
    .filter((r) => String(r.Stan) === stan && dateStr_(r.Tanggal) === tanggal)
    .map((r) => ({
      nota: r.Nota, waktu: timeStr_(r.Waktu), kasir: r.Kasir, rincian: r.Rincian,
      total: money_(r.Total), diskon: money_(r.Diskon), metode: r.Metode, status: r.Status,
    }))
    .reverse();
  const paid = sales.filter((s) => s.status === "LUNAS");
  const moves = readRows_(SH.MUTASI)
    .filter((m) => String(m.Stan) === stan && dateStr_(m.Tanggal) === tanggal && m.Tipe !== "JUAL")
    .map((m) => ({
      waktu: timeStr_(m.Waktu), tipe: m.Tipe, produk: m.Produk, satuan: m.Satuan,
      qty: Number(m.Qty), petugas: m.Petugas, catatan: m.Catatan,
    }))
    .reverse();
  return {
    tanggal: tanggal,
    nota: paid.length,
    omzet: paid.reduce((a, s) => a + s.total, 0),
    tunai: paid.filter((s) => s.metode === "TUNAI").reduce((a, s) => a + s.total, 0),
    transfer: paid.filter((s) => s.metode !== "TUNAI").reduce((a, s) => a + s.total, 0),
    sales: sales,
    moves: moves,
  };
}
