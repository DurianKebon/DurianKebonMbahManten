/**
 * ============================================================================
 * STOK & KASIR STAN — PWA (Kebon Durian Mbah Manten)
 * Backend: Google Apps Script (database/GoogleAppsScript_StokStan.gs)
 * - Login PIN (kasir terkunci ke stan-nya, owner bisa semua stan + admin)
 * - Jual (lokal /butir, premium /kg, es krim /cup) • Tunai / Transfer
 * - Stok masuk • Garansi / rusak • Rekap harian • Laporan & kelola stan
 * - Antrean offline: transaksi tetap tersimpan di HP saat sinyal hilang
 * ============================================================================
 */
(function () {
  "use strict";

  const LS = {
    API: "stan_api_url",
    TOKEN: "stan_token",
    CACHE: "stan_cache_v1",
    QUEUE: "stan_queue_v1",
    STAN: "stan_selected",
  };

  const S = {
    token: localStorage.getItem(LS.TOKEN) || "",
    user: null,
    stans: [],
    products: [],
    stan: "",
    stock: {},
    today: null,
    cart: [],
    cat: "all",
    warrantyType: "GARANSI",
    queue: loadJson(LS.QUEUE, []),
    flushing: false,
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // --------------------------------------------------------------------------
  // UTIL
  // --------------------------------------------------------------------------
  function loadJson(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch (_) { return fallback; }
  }
  function saveJson(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (_) {} }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function rp(n) { return "Rp " + Math.round(Number(n) || 0).toLocaleString("id-ID"); }
  function fmtQty(q, unit) {
    const n = Number(q) || 0;
    const s = unit === "kg" ? n.toLocaleString("id-ID", { maximumFractionDigits: 3 }) : Math.round(n).toLocaleString("id-ID");
    return s + " " + (unit || "");
  }
  function round3(n) { return Math.round(Number(n || 0) * 1000) / 1000; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 10); }
  function todayLocal() {
    const d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }
  function apiUrl() {
    return (localStorage.getItem(LS.API) || (window.STAN_CONFIG && window.STAN_CONFIG.API_URL) || "").trim();
  }
  function product(id) { return S.products.find((p) => p.id === id); }

  let toastTimer;
  function toast(msg, isErr) {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "toast" + (isErr ? " err" : "");
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), isErr ? 4000 : 2400);
  }

  // --------------------------------------------------------------------------
  // API
  // --------------------------------------------------------------------------
  class OfflineError extends Error {}

  async function api(action, payload = {}) {
    const url = apiUrl();
    if (!url) throw new Error("URL server belum diatur. Tekan \"Atur Server\" di layar login.");
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action, token: S.token, ...payload }),
        redirect: "follow",
      });
    } catch (_) {
      throw new OfflineError("Tidak ada koneksi");
    }
    let data;
    try { data = await res.json(); } catch (_) { throw new Error("Balasan server tidak valid (cek URL & deployment)"); }
    if (!data.ok) {
      if (data.code === "AUTH" && action !== "login") forceLogout(data.error);
      const e = new Error(data.error || "Gagal");
      e.code = data.code;
      throw e;
    }
    return data.data;
  }

  // --------------------------------------------------------------------------
  // OFFLINE QUEUE (stok masuk, garansi, penjualan)
  // --------------------------------------------------------------------------
  function enqueue(action, payload) {
    S.queue.push({ action, payload, at: Date.now() });
    saveJson(LS.QUEUE, S.queue);
    updateSyncPill();
  }

  async function flushQueue() {
    if (S.flushing || !S.queue.length || !S.token) return;
    S.flushing = true;
    try {
      while (S.queue.length) {
        const job = S.queue[0];
        try {
          const out = await api(job.action, job.payload);
          if (out && out.stock && job.payload.stan === S.stan) S.stock = out.stock;
        } catch (e) {
          if (e instanceof OfflineError || e.code === "AUTH") break;
          // Error validasi permanen: buang dari antrean & beri tahu
          toast("Antrean ditolak server: " + e.message, true);
        }
        S.queue.shift();
        saveJson(LS.QUEUE, S.queue);
      }
    } finally {
      S.flushing = false;
      updateSyncPill();
      if (!S.queue.length) refresh(true);
    }
  }

  function updateSyncPill() {
    const p = $("#syncPill");
    if (!navigator.onLine) { p.className = "sync-pill offline"; p.textContent = "● Offline" + (S.queue.length ? " (" + S.queue.length + ")" : ""); }
    else if (S.queue.length) { p.className = "sync-pill pending"; p.textContent = "● " + S.queue.length + " antre"; }
    else { p.className = "sync-pill"; p.textContent = "● Online"; }
  }

  // Kirim langsung; bila offline masuk antrean & stok lokal diperbarui optimistis
  async function submitOp(action, payload, localStockDelta) {
    payload.clientId = payload.clientId || uid();
    payload.stan = S.stan;
    try {
      const out = await api(action, payload);
      if (out && out.stock) S.stock = out.stock;
      return { online: true, out };
    } catch (e) {
      if (!(e instanceof OfflineError)) throw e;
      enqueue(action, payload);
      Object.keys(localStockDelta || {}).forEach((id) => (S.stock[id] = round3((S.stock[id] || 0) + localStockDelta[id])));
      persistCache();
      return { online: false };
    }
  }

  // --------------------------------------------------------------------------
  // LOGIN
  // --------------------------------------------------------------------------
  let pinBuf = "";
  function renderPin() {
    const dots = $("#pinDots");
    const n = Math.max(4, pinBuf.length);
    dots.innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < pinBuf.length ? "on" : ""}"></i>`).join("");
  }

  async function doLogin() {
    if (pinBuf.length < 4) return;
    $("#loginError").textContent = "Memeriksa PIN…";
    try {
      const out = await api("login", { pin: pinBuf });
      S.token = out.token;
      localStorage.setItem(LS.TOKEN, S.token);
      pinBuf = "";
      renderPin();
      $("#loginError").textContent = "";
      await enterApp();
    } catch (e) {
      $("#loginError").textContent = e instanceof OfflineError ? "Tidak ada koneksi internet" : e.message;
      pinBuf = "";
      renderPin();
    }
  }

  function forceLogout(msg) {
    S.token = "";
    localStorage.removeItem(LS.TOKEN);
    $("#appScreen").hidden = true;
    $("#loginScreen").hidden = false;
    closeModal();
    if (msg) $("#loginError").textContent = msg;
  }

  // --------------------------------------------------------------------------
  // DATA LOAD
  // --------------------------------------------------------------------------
  function persistCache() {
    saveJson(LS.CACHE, { user: S.user, stans: S.stans, products: S.products, stan: S.stan, stock: S.stock, today: S.today });
  }

  function applyBootstrap(d) {
    S.user = d.user;
    S.stans = d.stans || [];
    S.products = d.products || [];
    S.stan = d.stan || "";
    S.stock = d.stock || {};
    S.today = d.today;
    if (S.stan) localStorage.setItem(LS.STAN, S.stan);
    persistCache();
  }

  async function refresh(silent) {
    try {
      const d = await api("bootstrap", { stan: S.stan || localStorage.getItem(LS.STAN) || "" });
      applyBootstrap(d);
      renderAll();
      if (!silent) toast("Data terbaru dimuat");
    } catch (e) {
      if (!(e instanceof OfflineError) && e.code !== "AUTH") toast(e.message, true);
      else if (!silent && e instanceof OfflineError) toast("Offline — menampilkan data terakhir", true);
    }
  }

  async function enterApp() {
    $("#loginScreen").hidden = true;
    $("#appScreen").hidden = false;
    const cached = loadJson(LS.CACHE, null);
    if (cached && cached.user) {
      Object.assign(S, cached);
      renderAll();
    }
    await refresh(true);
    if (!S.user) { forceLogout("Gagal memuat data. Periksa koneksi."); return; }
    flushQueue();
  }

  // --------------------------------------------------------------------------
  // RENDER
  // --------------------------------------------------------------------------
  function currentStan() { return S.stans.find((s) => s.kode === S.stan) || null; }

  function renderAll() {
    const isOwner = S.user && S.user.role === "owner";
    const st = currentStan();
    $("#stanTitle").textContent = st ? st.nama : "Pilih stan";
    $("#userLabel").textContent = S.user ? S.user.name + (isOwner ? " • Admin" : "") : "";
    $("#soonBanner").hidden = !(st && st.status === "SEGERA");
    $("#adminNavBtn").hidden = !isOwner;
    const sel = $("#stanSelect");
    sel.hidden = !isOwner;
    if (isOwner) {
      sel.innerHTML = S.stans.map((s) => `<option value="${esc(s.kode)}" ${s.kode === S.stan ? "selected" : ""}>${esc(s.nama)}${s.status !== "AKTIF" ? " (" + esc(s.status) + ")" : ""}</option>`).join("");
    }
    renderProducts();
    renderInGrid();
    renderInDraft();
    renderProductSelects();
    renderCartBar();
    renderRekap();
    renderMoves();
    if (isOwner) renderAdmin();
    updateSyncPill();
  }

  function activeProducts() { return S.products.filter((p) => p.aktif); }

  function renderProducts() {
    const list = activeProducts().filter((p) => S.cat === "all" || p.kategori === S.cat);
    $("#productGrid").innerHTML = list.length ? list.map((p) => {
      const stock = S.stock[p.id] || 0;
      const inCart = S.cart.filter((c) => c.id === p.id).reduce((a, c) => a + c.qty, 0);
      return `<button class="prod" data-id="${esc(p.id)}">
        ${inCart ? `<span class="badge">${esc(fmtQty(inCart, p.satuan).replace(" " + p.satuan, ""))}</span>` : ""}
        <b>${esc(p.nama)}</b>
        <div><div class="price">${rp(p.harga)}<small class="muted"> /${esc(p.satuan)}</small></div>
        <div class="stk ${stock <= 0 ? "low" : ""}">Stok: ${esc(fmtQty(stock, p.satuan))}</div></div>
      </button>`;
    }).join("") : `<p class="muted">Belum ada produk di kategori ini.</p>`;
  }

  function renderProductSelects() {
    const opts = activeProducts().map((p) => `<option value="${esc(p.id)}" data-unit="${esc(p.satuan)}">${esc(p.nama)} (${esc(p.satuan)})</option>`).join("");
    $$("select[name=produkId]").forEach((s) => {
      const prev = s.value;
      s.innerHTML = opts;
      if (prev) s.value = prev;
      updateUnitHint(s);
    });
  }

  function updateUnitHint(select) {
    const form = select.closest("form");
    const p = product(select.value);
    $(".unit-hint", form).textContent = p ? "(" + p.satuan + ")" : "";
    const qty = $("input[name=qty]", form);
    qty.step = p && p.satuan === "kg" ? "0.01" : "1";
    qty.placeholder = p && p.satuan === "kg" ? "cth: 2.35" : "cth: 10";
  }

  function cartTotals() {
    const subtotal = S.cart.reduce((a, c) => a + Math.round(c.harga * c.qty), 0);
    return { subtotal, count: S.cart.length };
  }

  function renderCartBar() {
    const t = cartTotals();
    $("#cartBar").hidden = t.count === 0;
    $("#cartCount").textContent = t.count + " item";
    $("#cartTotal").textContent = rp(t.subtotal);
  }

  function renderRekap() {
    const t = S.today || { omzet: 0, nota: 0, tunai: 0, transfer: 0, sales: [] };
    $("#kOmzet").textContent = rp(t.omzet);
    $("#kNota").textContent = t.nota + " nota lunas";
    $("#kTunai").textContent = rp(t.tunai);
    $("#kTransfer").textContent = "Transfer " + rp(t.transfer);
    const stockRows = activeProducts().map((p) => {
      const q = S.stock[p.id] || 0;
      return `<div class="item"><div>${esc(p.nama)}</div><div class="r ${q < 0 ? "neg" : ""}"><b>${esc(fmtQty(q, p.satuan))}</b></div></div>`;
    });
    $("#stockList").innerHTML = stockRows.join("") || `<div class="empty">Belum ada produk.</div>`;
    const isOwner = S.user && S.user.role === "owner";
    $("#salesList").innerHTML = (t.sales || []).length ? t.sales.map((s) => `
      <div class="item ${s.status === "BATAL" ? "void" : ""}">
        <div>${esc(s.rincian)}<small>${esc(s.waktu.slice(11, 16))} • ${esc(s.nota)} • ${esc(s.metode)}${s.status === "BATAL" ? " • BATAL" : ""}</small></div>
        <div class="r"><b>${rp(s.total)}</b>${isOwner && s.status === "LUNAS" ? `<br><button class="btn small danger" data-void="${esc(s.nota)}">Batalkan</button>` : ""}</div>
      </div>`).join("") : `<div class="empty">Belum ada penjualan hari ini.</div>`;
  }

  function renderMoves() {
    const moves = (S.today && S.today.moves) || [];
    $("#movesList").innerHTML = moves.length ? moves.map((m) => `
      <div class="item"><div>${esc(m.tipe)} • ${esc(m.produk)}<small>${esc(m.waktu.slice(11, 16))} • ${esc(m.petugas)}${m.catatan ? " • " + esc(m.catatan) : ""}</small></div>
      <div class="r ${m.qty < 0 ? "neg" : "pos"}"><b>${m.qty > 0 ? "+" : ""}${esc(fmtQty(m.qty, m.satuan))}</b></div></div>`).join("")
      : `<div class="empty">Belum ada mutasi stok hari ini.</div>`;
  }

  function renderAdmin() {
    const label = { AKTIF: "Aktif", SEGERA: "Segera buka", NONAKTIF: "Nonaktif" };
    $("#stanAdminList").innerHTML = S.stans.map((s) => `
      <div class="item"><div><b>${esc(s.nama)}</b><small>Kode ${esc(s.kode)} • PIN ${esc(s.pin)} • ${esc(label[s.status] || s.status)}</small></div>
      <div class="r"><button class="btn small" data-edit-stan="${esc(s.kode)}">Edit</button></div></div>`).join("");
    $("#prodAdminList").innerHTML = S.products.map((p) => `
      <div class="item ${p.aktif ? "" : "void"}"><div><b>${esc(p.nama)}</b><small>${esc(p.kategori)} • ${rp(p.harga)}/${esc(p.satuan)} • HPP ${rp(p.hpp)}</small></div>
      <div class="r"><button class="btn small" data-edit-prod="${esc(p.id)}">Edit</button></div></div>`).join("");
    if (!$("#repFrom").value) { $("#repFrom").value = todayLocal(); $("#repTo").value = todayLocal(); }
  }

  // --------------------------------------------------------------------------
  // MODAL
  // --------------------------------------------------------------------------
  function openModal(title, html) {
    $("#modalTitle").textContent = title;
    $("#modalBody").innerHTML = html;
    $("#modal").hidden = false;
  }
  function closeModal() { $("#modal").hidden = true; $("#modalBody").innerHTML = ""; }

  // ----- Tambah ke keranjang -----
  function openQtyModal(p) {
    const isKg = p.satuan === "kg";
    let qty = isKg ? 0 : 1;
    let harga = p.harga;
    const presets = isKg ? [1, 1.5, 2, 2.5, 3, 3.5] : [1, 2, 3, 5];
    openModal(p.nama, `
      <div class="qty-display"><span id="mQty">${qty}</span> <small>${esc(p.satuan)}</small></div>
      <div class="sub-display" id="mSub"></div>
      ${isKg
        ? `<label class="muted" style="display:block;margin-bottom:8px;">Berat timbangan (kg)
             <input id="mKg" type="number" inputmode="decimal" step="0.01" min="0" placeholder="cth: 2.35" style="width:100%;padding:14px;border-radius:10px;background:var(--bg);border:1px solid var(--border);color:var(--ink);font-size:1.3rem;margin-top:4px;" /></label>`
        : `<div class="stepper"><button id="mMinus">−</button><button disabled>${esc(p.satuan)}</button><button id="mPlus">+</button></div>`}
      <div class="presets">${presets.map((v) => `<button data-p="${v}">${v} ${esc(p.satuan)}</button>`).join("")}</div>
      <label class="muted" style="display:block;margin-bottom:10px;">Harga /${esc(p.satuan)} (bisa disesuaikan ukuran/nego)
        <input id="mHarga" type="number" inputmode="numeric" step="1000" min="0" value="${harga}" style="width:100%;padding:12px;border-radius:10px;background:var(--bg);border:1px solid var(--border);color:var(--ink);margin-top:4px;" /></label>
      <div class="muted" style="font-size:.85rem;margin-bottom:10px;">Stok stan: ${esc(fmtQty(S.stock[p.id] || 0, p.satuan))}</div>
      <button class="btn primary block" id="mAdd">Tambah ke Nota</button>`);
    const upd = () => {
      $("#mQty").textContent = isKg ? qty.toLocaleString("id-ID", { maximumFractionDigits: 3 }) : qty;
      $("#mSub").textContent = rp(Math.round(qty * harga));
    };
    upd();
    if (isKg) {
      const inp = $("#mKg");
      inp.addEventListener("input", () => { qty = round3(inp.value); upd(); });
      setTimeout(() => inp.focus(), 50);
    } else {
      $("#mMinus").onclick = () => { qty = Math.max(1, qty - 1); upd(); };
      $("#mPlus").onclick = () => { qty += 1; upd(); };
    }
    $$("[data-p]", $("#modalBody")).forEach((b) => (b.onclick = () => {
      qty = Number(b.dataset.p);
      if (isKg) $("#mKg").value = qty;
      upd();
    }));
    $("#mHarga").addEventListener("input", (e) => { harga = Math.max(0, Math.round(Number(e.target.value) || 0)); upd(); });
    $("#mAdd").onclick = () => {
      if (!(qty > 0)) return toast("Isi jumlah / berat dulu", true);
      S.cart.push({ key: uid(), id: p.id, nama: p.nama, satuan: p.satuan, qty, harga });
      closeModal();
      renderProducts();
      renderCartBar();
    };
  }


  // ----- Stok masuk: kotak menu + daftar draft -----
  S.inCat = "all";
  S.inDraft = [];
  function renderInGrid() {
    const list = activeProducts().filter((p) => S.inCat === "all" || p.kategori === S.inCat);
    $("#inGrid").innerHTML = list.length ? list.map((p) => {
      const stock = S.stock[p.id] || 0;
      const add = S.inDraft.filter((d) => d.id === p.id).reduce((a, d) => a + d.qty, 0);
      return `<button class="prod" data-id="${esc(p.id)}">
        ${add ? `<span class="badge">+${esc(fmtQty(round3(add), p.satuan).replace(" " + p.satuan, ""))}</span>` : ""}
        <b>${esc(p.nama)}</b>
        <div><div class="price">${rp(p.harga)}<small class="muted"> /${esc(p.satuan)}</small></div>
        <div class="stk ${stock <= 0 ? "low" : ""}">Stok: ${esc(fmtQty(stock, p.satuan))}</div></div>
      </button>`;
    }).join("") : `<p class="muted">Belum ada produk di kategori ini.</p>`;
  }
  function renderInDraft() {
    const d = S.inDraft;
    $("#inDraftList").innerHTML = d.length ? d.map((x) => `
      <div class="item"><div>${esc(x.nama)}<small>${rp(x.harga)} /${esc(x.satuan)} • nilai ${rp(Math.round(x.harga * x.qty))}</small></div>
      <div class="r pos"><b>+${esc(fmtQty(x.qty, x.satuan))}</b><br><button class="btn small danger" data-indel="${esc(x.key)}">Hapus</button></div></div>`).join("")
      : `<div class="empty">Belum ada. Ketuk kotak durian di atas.</div>`;
    $("#inSaveBtn").disabled = !d.length;
    $("#inSaveBtn").textContent = d.length ? `Simpan ${d.length} item Stok Masuk` : "Simpan Stok Masuk";
  }
  function openInModal(p) {
    const isKg = p.satuan === "kg";
    let qty = isKg ? 0 : 1;
    const presets = isKg ? [1, 2, 5, 10, 20, 50] : [1, 5, 10, 20, 50, 100];
    openModal("Stok masuk: " + p.nama, `
      <div class="qty-display">+<span id="iQty">${qty}</span> <small>${esc(p.satuan)}</small></div>
      <div class="sub-display">${rp(p.harga)} /${esc(p.satuan)} • stok sekarang ${esc(fmtQty(S.stock[p.id] || 0, p.satuan))}</div>
      ${isKg
        ? `<label class="muted" style="display:block;margin-bottom:8px;">Berat (kg)
             <input id="iKg" type="number" inputmode="decimal" step="0.01" min="0" placeholder="cth: 12.5" style="width:100%;padding:14px;border-radius:10px;background:var(--bg);border:1px solid var(--border);color:var(--ink);font-size:1.3rem;margin-top:4px;" /></label>`
        : `<div class="stepper"><button id="iMinus">−</button><input id="iNum" type="number" inputmode="numeric" min="1" value="1" style="text-align:center;font-size:1.2rem;background:var(--bg);border:1px solid var(--border);color:var(--ink);border-radius:10px;" /><button id="iPlus">+</button></div>`}
      <div class="presets">${presets.map((v) => `<button data-ip="${v}">${v} ${esc(p.satuan)}</button>`).join("")}</div>
      <button class="btn primary block" id="iAdd">Tambahkan</button>`);
    const upd = () => { $("#iQty").textContent = isKg ? qty.toLocaleString("id-ID", { maximumFractionDigits: 3 }) : qty; };
    if (isKg) {
      const inp = $("#iKg");
      inp.addEventListener("input", () => { qty = round3(inp.value); upd(); });
      setTimeout(() => inp.focus(), 50);
    } else {
      const num = $("#iNum");
      const set = (v) => { qty = Math.max(1, Math.round(Number(v) || 1)); num.value = qty; upd(); };
      $("#iMinus").onclick = () => set(qty - 1);
      $("#iPlus").onclick = () => set(qty + 1);
      num.addEventListener("input", () => { qty = Math.max(0, Math.round(Number(num.value) || 0)); upd(); });
    }
    $$("[data-ip]", $("#modalBody")).forEach((b) => (b.onclick = () => {
      qty = Number(b.dataset.ip);
      if (isKg) $("#iKg").value = qty; else $("#iNum").value = qty;
      upd();
    }));
    $("#iAdd").onclick = () => {
      if (!(qty > 0)) return toast("Isi jumlah dulu", true);
      S.inDraft.push({ key: uid(), id: p.id, nama: p.nama, satuan: p.satuan, harga: p.harga, qty });
      closeModal();
      renderInGrid(); renderInDraft();
    };
  }
  async function saveInDraft() {
    if (!S.inDraft.length) return;
    const sumber = $("#inSumber").value.trim();
    const catatan = $("#inCatatan").value.trim();
    const btn = $("#inSaveBtn");
    btn.disabled = true; btn.textContent = "Menyimpan…";
    let ok = 0, offline = 0;
    try {
      while (S.inDraft.length) {
        const x = S.inDraft[0];
        const payload = { produkId: x.id, qty: x.qty, sumber, catatan: [catatan, "@" + rp(x.harga) + "/" + x.satuan].filter(Boolean).join(" "), clientId: x.key };
        const r = await submitOp("stockIn", payload, { [x.id]: x.qty });
        if (r.online) ok++; else offline++;
        S.inDraft.shift();
      }
      toast(offline ? `${ok} tersimpan, ${offline} antre offline` : `${ok} item stok masuk tersimpan`);
      $("#inSumber").value = ""; $("#inCatatan").value = "";
      if (!offline) refresh(true); else renderAll();
    } catch (err) {
      toast(err.message, true);
      renderInGrid(); renderInDraft();
    }
  }

  // ----- Checkout -----
  function openCheckout() {
    let metode = "TUNAI";
    const draw = () => {
      const t = cartTotals();
      openModal("Nota Penjualan", `
        <div id="lines">${S.cart.map((c) => `
          <div class="line"><div>${esc(c.nama)}<br><small class="muted">${esc(fmtQty(c.qty, c.satuan))} × ${rp(c.harga)}</small></div>
          <div style="display:flex;align-items:center;gap:6px;"><b>${rp(Math.round(c.qty * c.harga))}</b><button class="del" data-del="${esc(c.key)}" aria-label="Hapus">✕</button></div></div>`).join("")}</div>
        <div class="row2" style="margin-top:10px;">
          <label class="muted">Diskon / nego (Rp)<input id="cDisc" type="number" inputmode="numeric" step="1000" min="0" value="0" /></label>
          <label class="muted">Catatan<input id="cNote" placeholder="opsional" /></label>
        </div>
        <div class="total-big"><span>Total</span><b id="cTotal">${rp(t.subtotal)}</b></div>
        <div class="seg" id="cMethod">
          <button type="button" class="active" data-m="TUNAI">💵 Tunai</button>
          <button type="button" data-m="TRANSFER">🏦 Transfer</button>
        </div>
        <div id="cashBox">
          <label class="muted">Uang diterima (Rp)<input id="cCash" type="number" inputmode="numeric" step="1000" min="0" /></label>
          <div class="presets" id="cashPresets"></div>
          <div class="change" id="cChange"></div>
        </div>
        <p class="muted" style="font-size:.8rem;margin-bottom:8px;">QRIS menyusul (sedang dikembangkan).</p>
        <button class="btn primary block" id="cPay">Simpan &amp; Lunas</button>`);
      const totalNow = () => Math.max(0, t.subtotal - Math.max(0, Math.round(Number($("#cDisc").value) || 0)));
      const updPay = () => {
        const total = totalNow();
        $("#cTotal").textContent = rp(total);
        const cash = Math.round(Number($("#cCash").value) || 0);
        const ch = $("#cChange");
        if (metode !== "TUNAI") ch.textContent = "";
        else if (!cash) ch.textContent = "Kosongkan bila uang pas";
        else ch.innerHTML = cash >= total ? `Kembalian: <b class="pos">${rp(cash - total)}</b>` : `<span class="neg">Kurang ${rp(total - cash)}</span>`;
        const nice = [total, Math.ceil(total / 50000) * 50000, Math.ceil(total / 100000) * 100000, Math.ceil(total / 100000) * 100000 + 100000]
          .filter((v, i, a) => v > 0 && a.indexOf(v) === i);
        $("#cashPresets").innerHTML = nice.map((v) => `<button data-cash="${v}">${rp(v)}</button>`).join("");
        $$("[data-cash]").forEach((b) => (b.onclick = () => { $("#cCash").value = b.dataset.cash; updPay(); }));
      };
      updPay();
      $("#cDisc").addEventListener("input", updPay);
      $("#cCash").addEventListener("input", updPay);
      $$("#cMethod button").forEach((b) => (b.onclick = () => {
        metode = b.dataset.m;
        $$("#cMethod button").forEach((x) => x.classList.toggle("active", x === b));
        $("#cashBox").hidden = metode !== "TUNAI";
        updPay();
      }));
      $$("[data-del]").forEach((b) => (b.onclick = () => {
        S.cart = S.cart.filter((c) => c.key !== b.dataset.del);
        renderProducts(); renderCartBar();
        if (!S.cart.length) closeModal(); else draw();
      }));
      $("#cPay").onclick = async () => {
        const total = totalNow();
        const diskon = t.subtotal - total;
        const cash = Math.round(Number($("#cCash").value) || 0) || total;
        if (metode === "TUNAI" && cash < total) return toast("Uang tunai kurang", true);
        const btn = $("#cPay");
        btn.disabled = true; btn.textContent = "Menyimpan…";
        const payload = {
          items: S.cart.map((c) => ({ id: c.id, qty: c.qty, harga: c.harga })),
          diskon, metode, dibayar: metode === "TUNAI" ? cash : total, catatan: $("#cNote").value,
        };
        const delta = {};
        S.cart.forEach((c) => (delta[c.id] = (delta[c.id] || 0) - c.qty));
        try {
          const r = await submitOp("sale", payload, delta);
          S.cart = [];
          renderProducts(); renderCartBar();
          const kembali = metode === "TUNAI" ? cash - total : 0;
          openModal("✅ Lunas", `
            <div class="qty-display">${rp(total)}</div>
            <div class="sub-display">${metode}${metode === "TUNAI" ? " • Kembalian " + rp(kembali) : ""}</div>
            <p class="muted" style="text-align:center;margin-bottom:12px;">${r.online ? "Nota " + esc(r.out.nota) + " tersimpan di Google Sheets." : "Offline: nota disimpan di HP & otomatis terkirim saat online."}</p>
            <button class="btn primary block" id="doneBtn">Transaksi Baru</button>`);
          $("#doneBtn").onclick = closeModal;
          if (r.online) refresh(true); else renderAll();
        } catch (e) {
          toast(e.message, true);
          btn.disabled = false; btn.textContent = "Simpan & Lunas";
        }
      };
    };
    draw();
  }

  // ----- Owner: edit stan -----
  function openStanModal(kode) {
    const s = S.stans.find((x) => x.kode === kode) || { kode: "", nama: "", pin: "", status: "AKTIF", alamat: "" };
    openModal(kode ? "Edit Stan" : "Stan Baru", `
      <form class="form" id="stanForm">
        <label>Kode stan (2–6 huruf)<input name="kode" value="${esc(s.kode)}" ${kode ? "readonly" : ""} maxlength="6" required placeholder="cth: JKT" /></label>
        <label>Nama stan<input name="nama" value="${esc(s.nama)}" required placeholder="cth: Stan Jakarta" /></label>
        <label>PIN kasir (4–8 angka)<input name="pin" value="${esc(s.pin)}" inputmode="numeric" required /></label>
        <label>Status<select name="status">
          <option value="AKTIF" ${s.status === "AKTIF" ? "selected" : ""}>Aktif</option>
          <option value="SEGERA" ${s.status === "SEGERA" ? "selected" : ""}>Segera buka</option>
          <option value="NONAKTIF" ${s.status === "NONAKTIF" ? "selected" : ""}>Nonaktif (kasir tidak bisa login)</option>
        </select></label>
        <label>Alamat / lokasi<input name="alamat" value="${esc(s.alamat || "")}" /></label>
        <button class="btn primary block" type="submit">Simpan Stan</button>
      </form>`);
    $("#stanForm").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      try { await api("saveStan", f); closeModal(); toast("Stan disimpan"); refresh(true); }
      catch (err) { toast(err.message, true); }
    };
  }

  // ----- Owner: edit produk -----
  function openProdModal(id) {
    const p = product(id) || { id: "", nama: "", kategori: "lokal", satuan: "butir", harga: 0, hpp: 0, aktif: true, urut: 99 };
    const opt = (arr, v) => arr.map((a) => `<option value="${a}" ${a === v ? "selected" : ""}>${a}</option>`).join("");
    openModal(id ? "Edit Produk" : "Produk Baru", `
      <form class="form" id="prodForm">
        <label>ID (huruf kecil, tanpa spasi)<input name="id" value="${esc(p.id)}" ${id ? "readonly" : ""} required placeholder="cth: durian-kupas" /></label>
        <label>Nama produk<input name="nama" value="${esc(p.nama)}" required /></label>
        <div class="row2">
          <label>Kategori<select name="kategori">${opt(["lokal", "premium", "olahan", "lainnya"], p.kategori)}</select></label>
          <label>Satuan<select name="satuan">${opt(["butir", "kg", "cup", "porsi", "pack"], p.satuan)}</select></label>
        </div>
        <div class="row2">
          <label>Harga jual (Rp)<input name="harga" type="number" inputmode="numeric" value="${p.harga}" required /></label>
          <label>HPP / modal (Rp)<input name="hpp" type="number" inputmode="numeric" value="${p.hpp || 0}" /></label>
        </div>
        <div class="row2">
          <label>Urutan tampil<input name="urut" type="number" value="${p.urut}" /></label>
          <label>Status<select name="aktif"><option value="1" ${p.aktif ? "selected" : ""}>Dijual</option><option value="0" ${p.aktif ? "" : "selected"}>Disembunyikan</option></select></label>
        </div>
        <button class="btn primary block" type="submit">Simpan Produk</button>
      </form>`);
    $("#prodForm").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      f.aktif = f.aktif === "1";
      try { await api("saveProduct", f); closeModal(); toast("Produk disimpan"); refresh(true); }
      catch (err) { toast(err.message, true); }
    };
  }

  async function runReport() {
    const out = $("#reportOut");
    out.innerHTML = `<p class="muted" style="margin-top:10px;">Memuat…</p>`;
    try {
      const r = await api("report", { from: $("#repFrom").value, to: $("#repTo").value });
      const tot = r.stans.reduce((a, s) => ({ omzet: a.omzet + s.omzet, nota: a.nota + s.nota, laba: a.laba + s.omzet - s.hpp }), { omzet: 0, nota: 0, laba: 0 });
      const prodRows = Object.values(r.produk).sort((a, b) => b.omzet - a.omzet)
        .map((p) => `<div class="item"><div>${esc(p.nama)}<small>${esc(fmtQty(p.qty, p.satuan))}</small></div><div class="r">${rp(p.omzet)}</div></div>`).join("");
      out.innerHTML = `
        <div class="kpis" style="margin-top:12px;">
          <div class="kpi"><small>Total omzet</small><strong>${rp(tot.omzet)}</strong><span>${tot.nota} nota</span></div>
          <div class="kpi"><small>Laba kotor (omzet − HPP)</small><strong>${rp(tot.laba)}</strong><span>isi HPP di Produk</span></div>
        </div>
        ${r.stans.map((s) => `
          <div class="rep-stan">
            <h4><span>${esc(s.nama)}</span><span style="color:var(--gold)">${rp(s.omzet)}</span></h4>
            <div class="rep-grid">
              <span>Nota</span><b>${s.nota}</b>
              <span>Tunai</span><b>${rp(s.tunai)}</b>
              <span>Transfer</span><b>${rp(s.transfer)}</b>
              <span>Garansi</span><b>${s.garansi}</b>
              <span>Rusak</span><b>${s.rusak}</b>
            </div>
            <details style="margin-top:6px;"><summary class="muted">Sisa stok sekarang</summary>
              <div class="list">${S.products.map((p) => `<div class="item"><div>${esc(p.nama)}</div><div class="r">${esc(fmtQty(s.stock[p.id] || 0, p.satuan))}</div></div>`).join("")}</div>
            </details>
          </div>`).join("")}
        <h3 style="margin-top:14px;">Produk terjual</h3>
        <div class="list">${prodRows || `<div class="empty">Tidak ada penjualan di periode ini.</div>`}</div>`;
    } catch (e) {
      out.innerHTML = `<p class="error" style="margin-top:10px;">${esc(e.message)}</p>`;
    }
  }

  // --------------------------------------------------------------------------
  // EVENTS
  // --------------------------------------------------------------------------
  function bind() {
    $("#pinPad").addEventListener("click", (e) => {
      const k = e.target.closest("button") && e.target.closest("button").dataset.k;
      if (!k) return;
      if (k === "del") pinBuf = pinBuf.slice(0, -1);
      else if (k === "ok") return doLogin();
      else if (pinBuf.length < 8) pinBuf += k;
      renderPin();
    });
    document.addEventListener("keydown", (e) => {
      if ($("#loginScreen").hidden) return;
      if (/^\d$/.test(e.key) && pinBuf.length < 8) { pinBuf += e.key; renderPin(); }
      else if (e.key === "Backspace") { pinBuf = pinBuf.slice(0, -1); renderPin(); }
      else if (e.key === "Enter") doLogin();
    });
    $("#serverBtn").onclick = () => {
      const cur = apiUrl();
      const v = prompt("Tempel URL Web App Google Apps Script (berakhiran /exec):", cur);
      if (v == null) return;
      const t = v.trim();
      if (t && !/^https:\/\/script\.google(usercontent)?\.com\//.test(t)) return alert("URL harus dari script.google.com");
      if (t) localStorage.setItem(LS.API, t); else localStorage.removeItem(LS.API);
      $("#loginError").textContent = t ? "URL server tersimpan." : "URL server dikosongkan.";
    };

    $("#bottomNav").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-tab]");
      if (!b) return;
      $$("#bottomNav button").forEach((x) => x.classList.toggle("active", x === b));
      $$(".tab").forEach((t) => (t.hidden = t.id !== "tab-" + b.dataset.tab));
      $("#cartBar").hidden = b.dataset.tab !== "jual" || !S.cart.length;
      window.scrollTo(0, 0);
    });

    $("#catChips").addEventListener("click", (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      S.cat = b.dataset.cat;
      $$("#catChips .chip").forEach((x) => x.classList.toggle("active", x === b));
      renderProducts();
    });
    $("#productGrid").addEventListener("click", (e) => {
      const b = e.target.closest(".prod");
      if (b) openQtyModal(product(b.dataset.id));
    });
    $("#openCartBtn").onclick = openCheckout;

    $("#stanSelect").onchange = (e) => {
      if (S.cart.length && !confirm("Keranjang akan dikosongkan saat pindah stan. Lanjut?")) { e.target.value = S.stan; return; }
      S.cart = [];
      S.stan = e.target.value;
      localStorage.setItem(LS.STAN, S.stan);
      refresh(true);
    };
    $("#refreshBtn").onclick = () => { flushQueue(); refresh(false); };
    $("#logoutBtn").onclick = async () => {
      if (S.queue.length && !confirm(S.queue.length + " transaksi masih antre offline. Tetap keluar? (antrean tetap disimpan di HP)")) return;
      if (!confirm("Keluar dari akun ini?")) return;
      api("logout").catch(() => {});
      localStorage.removeItem(LS.CACHE);
      S.user = null; S.cart = [];
      forceLogout("");
    };

    $$("select[name=produkId]").forEach((s) => s.addEventListener("change", () => updateUnitHint(s)));

    $("#inChips").addEventListener("click", (e) => {
      const b = e.target.closest(".chip");
      if (!b) return;
      S.inCat = b.dataset.cat;
      $$("#inChips .chip").forEach((x) => x.classList.toggle("active", x === b));
      renderInGrid();
    });
    $("#inGrid").addEventListener("click", (e) => {
      const b = e.target.closest(".prod");
      if (b) openInModal(product(b.dataset.id));
    });
    $("#inDraftList").addEventListener("click", (e) => {
      const b = e.target.closest("[data-indel]");
      if (!b) return;
      S.inDraft = S.inDraft.filter((x) => x.key !== b.dataset.indel);
      renderInGrid(); renderInDraft();
    });
    $("#inSaveBtn").onclick = saveInDraft;

    $("#warrantyType").addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      S.warrantyType = b.dataset.v;
      $$("#warrantyType button").forEach((x) => x.classList.toggle("active", x === b));
    });
    $("#warrantyForm").onsubmit = async (e) => {
      e.preventDefault();
      const f = Object.fromEntries(new FormData(e.target));
      f.tipe = S.warrantyType;
      const p = product(f.produkId);
      const qty = Number(f.qty);
      if (!p || !(qty > 0)) return toast("Lengkapi produk & jumlah", true);
      if (!confirm(`Catat ${f.tipe} ${fmtQty(qty, p.satuan)} ${p.nama}? Stok akan dipotong.`)) return;
      try {
        const r = await submitOp("warranty", f, { [p.id]: -qty });
        toast(r.online ? "Tercatat & stok dipotong" : "Offline: disimpan, terkirim saat online");
        e.target.reset(); updateUnitHint($("select[name=produkId]", e.target));
        if (r.online) refresh(true); else renderAll();
      } catch (err) { toast(err.message, true); }
    };

    $("#salesList").addEventListener("click", async (e) => {
      const b = e.target.closest("[data-void]");
      if (!b) return;
      const alasan = prompt("Alasan pembatalan nota " + b.dataset.void + ":");
      if (!alasan) return;
      try { await api("voidSale", { nota: b.dataset.void, alasan }); toast("Nota dibatalkan, stok dikembalikan"); refresh(true); }
      catch (err) { toast(err.message, true); }
    });

    $("#repBtn").onclick = runReport;
    $("#addStanBtn").onclick = () => openStanModal("");
    $("#addProdBtn").onclick = () => openProdModal("");
    $("#stanAdminList").addEventListener("click", (e) => { const b = e.target.closest("[data-edit-stan]"); if (b) openStanModal(b.dataset.editStan); });
    $("#prodAdminList").addEventListener("click", (e) => { const b = e.target.closest("[data-edit-prod]"); if (b) openProdModal(b.dataset.editProd); });
    $("#ownerPinForm").onsubmit = async (e) => {
      e.preventDefault();
      try { await api("changeOwnerPin", Object.fromEntries(new FormData(e.target))); e.target.reset(); toast("PIN Owner diganti"); }
      catch (err) { toast(err.message, true); }
    };

    $("#modalClose").onclick = closeModal;
    $("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });

    window.addEventListener("online", () => { updateSyncPill(); flushQueue(); });
    window.addEventListener("offline", updateSyncPill);
    document.addEventListener("visibilitychange", () => { if (!document.hidden && S.token && S.user) { flushQueue(); refresh(true); } });
  }

  // --------------------------------------------------------------------------
  // PWA INSTALL + SERVICE WORKER
  // --------------------------------------------------------------------------
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    $("#installBtn").hidden = false;
  });
  function bindInstall() {
    $("#installBtn").onclick = async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      $("#installBtn").hidden = true;
    };
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw-stan.js").catch(() => {}));
  }

  // --------------------------------------------------------------------------
  // START
  // --------------------------------------------------------------------------
  bind();
  bindInstall();
  renderPin();
  if (S.token) enterApp();
})();
