/**
 * ============================================================================
 * TABLET POS CONTROLLER — KEBON DURIAN MBAH MANTEN (kasir.html)
 * ============================================================================
 */

(function () {
  "use strict";

  const CFG = window.MBAH_MANTEN_CONFIG || {};
  const Core = window.MbahMantenCore;
  const QR = window.MbahMantenQR;
  const Store = window.MbahMantenStorage;

  const formatIDR = (n) => "Rp " + Math.round(n).toLocaleString("id-ID");

  const state = {
    category: "all",
    cart: [],
    orderMachine: null,
    activeInvoiceId: "",
    activeQrisPayload: "",
    isDemoQris: true,
    scaleTarget: null,
    scaleInputStr: "2.5",
  };

  function getCatalog() {
    return Store.getMasterCatalog();
  }

  function renderDessertSvg(iconType) {
    if (iconType === "ice-cream") {
      // Hand-crafted 24-grid SVG line art for Es Krim Durian Cup (no emoji!)
      return `<span class="pos-svg-thumb" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M7 11a5 5 0 0 1 10 0"/>
          <path d="M9.5 7.5a2.5 2.5 0 0 1 5 0"/>
          <path d="M5 11h14l-1.8 9a2 2 0 0 1-2 1.6H8.8a2 2 0 0 1-2-1.6L5 11z"/>
          <path d="M9 15h6"/>
        </svg>
      </span>`;
    }
    // Hand-crafted SVG line art for Es Teler Durian Bowl & Straw
    return `<span class="pos-svg-thumb" aria-hidden="true">
      <svg viewBox="0 0 24 24">
        <path d="M4 12h16a8 8 0 0 1-16 0z"/>
        <path d="M8 21h8M12 20v1"/>
        <path d="M15 12l3-8h2"/>
        <circle cx="9.5" cy="9.5" r="1.8"/>
        <circle cx="13.5" cy="9.8" r="1.5"/>
      </svg>
    </span>`;
  }

  // --------------------------------------------------------------------------
  // THEME & TOPBAR SYNC
  // --------------------------------------------------------------------------
  function applyTheme(theme) {
    if (theme === "ledger") {
      document.documentElement.setAttribute("data-theme", "ledger");
      document.getElementById("themeSwitchLabel").textContent = "Mode Gelap";
    } else {
      document.documentElement.removeAttribute("data-theme");
      document.getElementById("themeSwitchLabel").textContent = "Mode Terang";
    }
  }

  function renderTopBar() {
    const settings = Store.loadSettings();
    applyTheme(settings.theme);

    const locSelect = document.getElementById("locationSelect");
    locSelect.innerHTML = settings.customLocations
      .map(
        (loc) =>
          `<option value="${loc.code}" ${
            loc.code === settings.activeLocationCode ? "selected" : ""
          }>Lokasi: ${loc.name}</option>`
      )
      .join("");

    document.getElementById("activeTicketLocation").textContent = `Lokasi: ${settings.activeLocationName}`;
    document.getElementById("activeInvoicePreview").textContent = `${
      state.activeInvoiceId || "Nota Baru"
    } • Kasir: ${settings.cashierName}`;

    const qrisIndicator = document.getElementById("qrisModeIndicator");
    if (settings.qrisStaticBase) {
      try {
        const info = Core.validateQrisPayload(settings.qrisStaticBase);
        qrisIndicator.textContent = `QRIS Resmi Aktif: ${info.merchantName} (${info.merchantCity}) • 0% UMI`;
        state.isDemoQris = false;
      } catch (_) {
        qrisIndicator.textContent = "String QRIS belum valid • Menggunakan Mode Demo";
        state.isDemoQris = true;
      }
    } else {
      qrisIndicator.textContent = "Mode Demo QRIS • Upload QRIS Toko di Pengaturan untuk Live 0% MDR";
      state.isDemoQris = true;
    }

    // Today transaction badge
    const todayKey = new Date().toISOString().slice(0, 10);
    const allTx = Store.loadTransactions();
    const todayPaid = allTx.filter((t) => t.dateOnly === todayKey && t.status === "paid");
    document.getElementById("todayCountBadge").textContent = todayPaid.length;

    const unsynced = allTx.filter((t) => !t.syncedToCloud).length;
    const dot = document.getElementById("syncStatusDot");
    dot.className = unsynced > 0 && settings.googleSheetsWebhookUrl ? "status-dot warn" : "status-dot online";
  }

  // --------------------------------------------------------------------------
  // RENDER CATALOG
  // --------------------------------------------------------------------------
  function renderCatalog() {
    const grid = document.getElementById("posCatalogGrid");
    const catalog = getCatalog();
    const filtered =
      state.category === "all" ? catalog : catalog.filter((item) => item.category === state.category);

    grid.innerHTML = filtered
      .map((item) => {
        const thumbHtml = item.image
          ? `<img src="${item.image}" alt="${item.name}" loading="lazy" />`
          : renderDessertSvg(item.iconType);
        const priceLabel = item.isPendingPrice ? "Harga Menyusul" : formatIDR(item.unitPrice);
        const actionLabel = item.isPendingPrice
          ? "Set Harga"
          : item.unit === "kg"
          ? "Timbang"
          : "+ 1 " + item.unit;

        return `
      <button type="button" class="pos-item-card" data-pick="${item.id}">
        <div class="pos-item-top">
          ${thumbHtml}
          <div class="pos-item-title">
            <strong>${item.name}</strong>
            <span>${item.tag}</span>
          </div>
        </div>
        <div class="pos-item-foot">
          <div>
            <div class="pos-item-price" style="${item.isPendingPrice ? "color:var(--warn);font-size:0.88rem;" : ""}">${priceLabel}</div>
            <div class="pos-item-unit">${item.costPrice > 0 ? `HPP: ${formatIDR(item.costPrice)}` : `per ${item.unit}`}</div>
          </div>
          <span class="pos-quick-tag">${actionLabel}</span>
        </div>
      </button>
    `;
      })
      .join("");
  }

  // --------------------------------------------------------------------------
  // CART & TOTALS ENGINE
  // --------------------------------------------------------------------------
  function getAdjustments() {
    const disc = Math.max(0, Math.round(Number(document.getElementById("posDiscountInput").value) || 0));
    const extra = Math.max(0, Math.round(Number(document.getElementById("posExtraFeeInput").value) || 0));
    return { disc, extra };
  }

  function calculateCurrentTotals() {
    const { disc, extra } = getAdjustments();
    const rawTotals = Core.computeOrderTotals(state.cart, 0, extra);
    const safeDiscount = Math.min(disc, rawTotals.grossIdr);
    return Core.computeOrderTotals(state.cart, safeDiscount, extra);
  }

  function renderTicket() {
    const wrap = document.getElementById("ticketLinesWrap");
    const payQrisBtn = document.getElementById("payQrisBtn");
    const payCashBtn = document.getElementById("payCashBtn");

    if (state.cart.length === 0) {
      wrap.innerHTML = `<div class="ticket-empty">Sentuh varian durian di sebelah kiri untuk memasukkan berat timbangan (kg) atau paket hampers.</div>`;
      document.getElementById("weightSummaryText").textContent = "0 item • 0,00 kg";
      document.getElementById("ticketNetTotal").textContent = "Rp 0";
      payQrisBtn.disabled = true;
      payCashBtn.disabled = true;
      return;
    }

    const totals = calculateCurrentTotals();
    wrap.innerHTML = totals.items
      .map(
        (line, idx) => `
      <div class="ticket-line">
        <div class="ticket-line-info">
          <strong>${line.name}</strong>
          <small>${line.qty} ${line.unit} × ${formatIDR(line.unitPrice)}</small>
        </div>
        <div class="ticket-line-right">
          <span class="ticket-line-sub">${formatIDR(line.subtotalIdr)}</span>
          <button type="button" class="btn-icon-sq" data-rm-idx="${idx}" title="Hapus baris">×</button>
        </div>
      </div>
    `
      )
      .join("");

    document.getElementById("weightSummaryText").textContent = `${
      totals.totalItemsCount
    } baris • ±${totals.totalWeightKg.toFixed(2).replace(".", ",")} kg`;
    document.getElementById("ticketNetTotal").textContent = formatIDR(totals.netIdr);

    const canPay = totals.netIdr >= 1;
    payQrisBtn.disabled = !canPay;
    payCashBtn.disabled = !canPay;
  }

  function resetCurrentTicket() {
    state.cart = [];
    state.orderMachine = null;
    state.activeInvoiceId = "";
    state.activeQrisPayload = "";
    document.getElementById("posCustomerName").value = "";
    document.getElementById("posCustomerPhone").value = "";
    document.getElementById("posDiscountInput").value = "0";
    document.getElementById("posExtraFeeInput").value = "0";
    renderTopBar();
    renderTicket();
  }

  // --------------------------------------------------------------------------
  // WEIGHT CALCULATOR NUMPAD MODAL
  // --------------------------------------------------------------------------
  const scaleModal = document.getElementById("scaleModal");

  function openScaleModal(catalogItem) {
    state.scaleTarget = catalogItem;
    state.scaleInputStr = String(catalogItem.defaultQty);

    document.getElementById("scaleItemTitle").textContent = catalogItem.name;
    document.getElementById("scaleItemRate").textContent = `${formatIDR(catalogItem.unitPrice)} / ${
      catalogItem.unit
    }`;
    document.getElementById("scaleUnitDisplay").textContent = catalogItem.unit;

    const presetsWrap = document.getElementById("scalePresetsWrap");
    const presets =
      catalogItem.unit === "kg" ? ["1.5", "1.8", "2.0", "2.3", "2.5", "3.0", "5.0"] : ["1", "2", "3", "4", "5"];
    presetsWrap.innerHTML = presets
      .map((v) => `<button type="button" class="preset-chip" data-preset="${v}">${v} ${catalogItem.unit}</button>`)
      .join("");

    refreshScaleDisplay();
    scaleModal.classList.add("open");
  }

  function refreshScaleDisplay() {
    const item = state.scaleTarget;
    if (!item) return;
    const rawStr = state.scaleInputStr || "0";
    document.getElementById("scaleQtyDisplay").textContent = rawStr;
    const qty = Number(rawStr);
    let sub = 0;
    if (Number.isFinite(qty) && qty > 0) {
      try {
        sub = Core.computeLineSubtotal(item.unitPrice, qty, item.unit);
      } catch (_) {
        sub = 0;
      }
    }
    document.getElementById("scaleSubtotalDisplay").textContent = formatIDR(sub);
  }

  // --------------------------------------------------------------------------
  // QRIS DYNAMIC CHECKOUT & CONFIRMATION FLOW
  // --------------------------------------------------------------------------
  const qrisModal = document.getElementById("qrisModal");

  function buildPendingTransactionObject(paymentMethod = "QRIS", cashTenderedIdr = 0, status = "qris_pending") {
    const settings = Store.loadSettings();
    const totals = calculateCurrentTotals();
    if (!state.activeInvoiceId) {
      state.activeInvoiceId = Store.createInvoiceNumber(settings.activeLocationCode);
    }

    return {
      invoiceId: state.activeInvoiceId,
      timestampDisplay: Store.formatDateTimeId(new Date()),
      locationCode: settings.activeLocationCode,
      locationName: settings.activeLocationName,
      channel: "POS_TABLET",
      cashierName: settings.cashierName,
      customerName: document.getElementById("posCustomerName").value.trim(),
      customerPhone: document.getElementById("posCustomerPhone").value.trim(),
      items: totals.items,
      totalWeightGrams: totals.totalWeightGrams,
      totalWeightKg: totals.totalWeightKg,
      grossIdr: totals.grossIdr,
      totalCostIdr: totals.totalCostIdr,
      discountIdr: totals.discountIdr,
      extraFeeIdr: totals.extraFeeIdr,
      netIdr: totals.netIdr,
      paymentMethod,
      cashTenderedIdr,
      qrisMode: state.isDemoQris ? "DEMO_EMVCO" : "DYNAMIC_UMI_0_MDR",
      status,
    };
  }

  function openQrisPaymentModal() {
    const totals = calculateCurrentTotals();
    if (totals.netIdr < 1) return;

    const settings = Store.loadSettings();
    if (!state.activeInvoiceId) {
      state.activeInvoiceId = Store.createInvoiceNumber(settings.activeLocationCode);
    }

    state.orderMachine = Core.lockQrisOrder(Core.createOrderState(totals.netIdr));

    let baseQris = settings.qrisStaticBase;
    let merchantTitle = settings.merchantLabel || "KEBON DURIAN MBAH MANTEN";
    let usingDemo = false;

    if (baseQris) {
      try {
        const info = Core.validateQrisPayload(baseQris);
        merchantTitle = `${info.merchantName} • ${info.merchantCity}`;
      } catch (_) {
        baseQris = "";
      }
    }
    if (!baseQris) {
      baseQris = Core.buildDemoStaticQris("DURIAN MBAH MANTEN", "WONOSOBO");
      usingDemo = true;
    }

    state.isDemoQris = usingDemo;
    state.activeQrisPayload = Core.buildDynamicQris(baseQris, totals.netIdr, {
      billNumber: state.activeInvoiceId,
    });

    document.getElementById("qrisDemoAlert").style.display = usingDemo ? "block" : "none";
    document.getElementById("qrisMerchantDisplay").textContent = merchantTitle;
    document.getElementById("qrisInvoiceRefDisplay").textContent = `${state.activeInvoiceId} • ${settings.activeLocationName}`;
    document.getElementById("qrisAmountDisplay").textContent = formatIDR(totals.netIdr);
    document.getElementById("qrisSvgContainer").innerHTML = QR.toSvgString(state.activeQrisPayload, {
      margin: 3,
      darkColor: "#0B1220",
      lightColor: "#FFFFFF",
    });

    renderTopBar();
    qrisModal.classList.add("open");
  }

  async function finalizeQrisPaid() {
    if (!state.orderMachine || state.orderMachine.status !== "qris_pending") return;
    const paidMachine = Core.confirmQrisPaid(state.orderMachine, state.orderMachine.lockedQrisIdr);
    state.orderMachine = paidMachine;

    const txDraft = buildPendingTransactionObject("QRIS", 0, "paid");
    const savedTx = Store.recordTransaction(txDraft);

    qrisModal.classList.remove("open");
    const settings = Store.loadSettings();
    if (settings.autoPrintOnPaid) {
      try {
        await Store.ThermalPrinter.printTransaction(savedTx, { printQrisCode: false });
      } catch (err) {
        alert("Pembukuan tersimpan! Gagal cetak otomatis Bluetooth: " + err.message);
      }
    }

    resetCurrentTicket();
  }

  // --------------------------------------------------------------------------
  // CASH PAYMENT MODAL
  // --------------------------------------------------------------------------
  const cashModal = document.getElementById("cashModal");

  function openCashPaymentModal() {
    const totals = calculateCurrentTotals();
    if (totals.netIdr < 1) return;

    state.orderMachine = Core.createOrderState(totals.netIdr);
    document.getElementById("cashDueDisplay").textContent = formatIDR(totals.netIdr);
    const input = document.getElementById("cashReceivedInput");
    input.value = String(totals.netIdr);

    const round50k = Math.ceil(totals.netIdr / 50000) * 50000;
    const round100k = Math.ceil(totals.netIdr / 100000) * 100000;
    const chips = Array.from(new Set([totals.netIdr, round50k, round100k, round100k + 100000]));
    document.getElementById("cashQuickChips").innerHTML = chips
      .map(
        (amt) =>
          `<button type="button" class="preset-chip" data-cash-chip="${amt}">${
            amt === totals.netIdr ? "Uang Pas" : formatIDR(amt)
          }</button>`
      )
      .join("");

    updateCashChangeDisplay();
    cashModal.classList.add("open");
  }

  function updateCashChangeDisplay() {
    const totals = calculateCurrentTotals();
    const tendered = Math.round(Number(document.getElementById("cashReceivedInput").value) || 0);
    const change = tendered - totals.netIdr;
    const el = document.getElementById("cashChangeDisplay");
    el.textContent = change >= 0 ? formatIDR(change) : `Kurang ${formatIDR(Math.abs(change))}`;
    document.getElementById("confirmCashPaidBtn").disabled = change < 0;
  }

  async function finalizeCashPaid() {
    const totals = calculateCurrentTotals();
    const tendered = Math.round(Number(document.getElementById("cashReceivedInput").value) || 0);
    state.orderMachine = Core.settleCashOrder(Core.createOrderState(totals.netIdr), tendered);

    const txDraft = buildPendingTransactionObject("TUNAI", tendered, "paid");
    const savedTx = Store.recordTransaction(txDraft);

    cashModal.classList.remove("open");
    const settings = Store.loadSettings();
    if (settings.autoPrintOnPaid) {
      try {
        await Store.ThermalPrinter.printTransaction(savedTx, { printQrisCode: false });
      } catch (err) {
        alert("Pembukuan tersimpan! Gagal cetak otomatis: " + err.message);
      }
    }
    resetCurrentTicket();
  }

  // --------------------------------------------------------------------------
  // TODAY SHIFT HISTORY MODAL
  // --------------------------------------------------------------------------
  const historyModal = document.getElementById("historyModal");

  function openHistoryModal() {
    const todayKey = new Date().toISOString().slice(0, 10);
    const allTx = Store.loadTransactions().filter((t) => t.dateOnly === todayKey);
    const paidTx = allTx.filter((t) => t.status === "paid");
    const qrisSum = paidTx.filter((t) => t.paymentMethod === "QRIS").reduce((s, t) => s + t.netIdr, 0);
    const cashSum = paidTx.filter((t) => t.paymentMethod === "TUNAI").reduce((s, t) => s + t.netIdr, 0);

    document.getElementById("todaySummaryStrip").innerHTML = `
      <div><strong>Total Hari Ini:</strong> <span class="mono">${formatIDR(qrisSum + cashSum)}</span> (${
      paidTx.length
    } nota)</div>
      <div><strong>QRIS:</strong> <span class="mono">${formatIDR(qrisSum)}</span> | <strong>Tunai:</strong> <span class="mono">${formatIDR(
      cashSum
    )}</span></div>
    `;

    const listEl = document.getElementById("todayHistoryList");
    if (allTx.length === 0) {
      listEl.innerHTML = `<div class="ticket-empty">Belum ada transaksi tercatat hari ini.</div>`;
    } else {
      listEl.innerHTML = allTx
        .map(
          (tx) => `
        <div class="ticket-line">
          <div class="ticket-line-info">
            <strong>${tx.invoiceId} • ${tx.locationName} (${tx.paymentMethod}) ${
            tx.status === "voided" ? "[VOID]" : ""
          }</strong>
            <small>${tx.timestampDisplay} • ${tx.itemsSummary}</small>
          </div>
          <div class="ticket-line-right">
            <span class="ticket-line-sub">${formatIDR(tx.netIdr)}</span>
            <button type="button" class="btn-tool" data-reprint="${tx.invoiceId}">Cetak Struk</button>
          </div>
        </div>
      `
        )
        .join("");
    }
    historyModal.classList.add("open");
  }

  // --------------------------------------------------------------------------
  // SETTINGS & QRIS STICKER UPLOAD
  // --------------------------------------------------------------------------
  const settingsModal = document.getElementById("settingsModal");

  function openSettingsModal() {
    const s = Store.loadSettings();
    document.getElementById("setQrisBase").value = s.qrisStaticBase || "";
    document.getElementById("setCashierName").value = s.cashierName || "Kasir Utama";
    document.getElementById("setCustomLocation").value = "";
    document.getElementById("setPaperMm").value = String(s.paperMm || 58);
    document.getElementById("setAutoPrint").value = String(Boolean(s.autoPrintOnPaid));
    document.getElementById("setSheetsUrl").value = s.googleSheetsWebhookUrl || "";
    validateQrisTextareaLive();
    settingsModal.classList.add("open");
  }

  function validateQrisTextareaLive() {
    const raw = document.getElementById("setQrisBase").value.trim();
    const msgEl = document.getElementById("qrisValidationMsg");
    if (!raw) {
      msgEl.textContent = "Kosong = menggunakan QRIS Simulasi Demo.";
      msgEl.style.color = "var(--mute)";
      return true;
    }
    try {
      const info = Core.validateQrisPayload(raw);
      msgEl.textContent = `VALID: Merchant "${info.merchantName}" (${info.merchantCity}) — Siap dijadikan QRIS Dinamis!`;
      msgEl.style.color = "var(--signal)";
      return true;
    } catch (err) {
      msgEl.textContent = `QRIS Tidak Valid: ${err.message}`;
      msgEl.style.color = "var(--danger)";
      return false;
    }
  }

  // --------------------------------------------------------------------------
  // EVENT WIRING
  // --------------------------------------------------------------------------
  function bindEvents() {
    // Location selector
    document.getElementById("locationSelect").addEventListener("change", (e) => {
      const settings = Store.loadSettings();
      const found = settings.customLocations.find((l) => l.code === e.target.value);
      if (found) {
        Store.saveSettings({ activeLocationCode: found.code, activeLocationName: found.name });
        state.activeInvoiceId = "";
        renderTopBar();
      }
    });

    // Theme toggle
    document.getElementById("themeSwitchBtn").addEventListener("click", () => {
      const s = Store.loadSettings();
      const next = s.theme === "ledger" ? "instrument" : "ledger";
      Store.saveSettings({ theme: next });
      applyTheme(next);
    });

    // Bluetooth printer connect
    document.getElementById("btPrinterBtn").addEventListener("click", async () => {
      const btn = document.getElementById("btPrinterBtn");
      const label = document.getElementById("btPrinterLabel");
      if (Store.ThermalPrinter.isConnected()) {
        if (confirm(`Putuskan sambungan dari printer "${Store.ThermalPrinter.getDeviceName()}"?`)) {
          await Store.ThermalPrinter.disconnect();
          btn.classList.remove("active-bt");
          label.textContent = "Printer Thermal";
        }
        return;
      }
      try {
        const name = await Store.ThermalPrinter.connectBluetooth();
        btn.classList.add("active-bt");
        label.textContent = name;
      } catch (err) {
        alert(
          `Info Printer Bluetooth: ${err.message}\n\nTenang! Tanpa Bluetooth pun tombol Cetak Struk otomatis memakai Dialog Cetak Browser (mendukung printer USB OTG / Wi-Fi / Windows).`
        );
      }
    });

    // Category tabs
    document.querySelectorAll("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("[data-cat]").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.category = btn.dataset.cat;
        renderCatalog();
      });
    });

    // Pick item from catalog
    document.getElementById("posCatalogGrid").addEventListener("click", (e) => {
      const card = e.target.closest("[data-pick]");
      if (!card) return;
      const item = getCatalog().find((x) => x.id === card.dataset.pick);
      if (!item) return;

      // Handle items with "Harga Menyusul" (e.g., Es Teler Durian before fixed price is set)
      if (item.isPendingPrice) {
        const inputPrice = prompt(
          `Harga jual "${item.name}" saat ini masih "Menyusul".\n\nMasukkan harga jual per ${item.unit} (Rp):`,
          "25000"
        );
        if (inputPrice === null) return;
        const cleanPrice = Math.round(Number(String(inputPrice).replace(/[^0-9]/g, "")) || 0);
        if (cleanPrice < 500) {
          alert("Masukkan nominal Rupiah yang valid (contoh: 25000).");
          return;
        }
        const savePermanent = confirm(
          `Simpan Rp ${cleanPrice.toLocaleString("id-ID")} sebagai harga tetap "${item.name}" untuk transaksi berikutnya?\n\n(Klik OK = Simpan Tetap di Database Kasir | Cancel = Pakai untuk nota ini saja)`
        );
        if (savePermanent) {
          Store.updateCatalogItemPricing(item.id, { unitPrice: cleanPrice });
          renderCatalog();
        }
        const existing = state.cart.find((c) => c.id === item.id && c.unitPrice === cleanPrice);
        if (existing) {
          existing.qty += 1;
        } else {
          state.cart.push({
            id: item.id,
            name: item.name,
            unitPrice: cleanPrice,
            costPrice: item.costPrice || 0,
            qty: 1,
            unit: item.unit,
            estWeightKg: item.estWeightKg,
          });
        }
        renderTicket();
        return;
      }

      // Weighed items (kg) open touch scale keypad; fixed-piece items (Lokal Grade A/B/C/Kril, Es Krim 10rb, Hampers) tap-to-increment fast!
      if (item.unit === "kg") {
        openScaleModal(item);
      } else {
        const existing = state.cart.find((c) => c.id === item.id && c.unitPrice === item.unitPrice);
        if (existing) {
          existing.qty += 1;
        } else {
          state.cart.push({
            id: item.id,
            name: item.name,
            unitPrice: item.unitPrice,
            costPrice: item.costPrice || 0,
            qty: 1,
            unit: item.unit,
            estWeightKg: item.estWeightKg,
          });
        }
        renderTicket();
      }
    });

    // Allow tapping quantity line on ticket to adjust qty or open keypad for non-kg items too!
    document.getElementById("ticketLinesWrap").addEventListener("dblclick", (e) => {
      const row = e.target.closest(".ticket-line");
      if (!row) return;
      const rmBtn = row.querySelector("[data-rm-idx]");
      if (!rmBtn) return;
      const idx = Number(rmBtn.dataset.rmIdx);
      const line = state.cart[idx];
      if (!line) return;
      const nextQty = prompt(`Ubah jumlah "${line.name}" (${line.unit}):`, String(line.qty));
      if (nextQty === null) return;
      const parsed = Number(nextQty);
      if (Number.isFinite(parsed) && parsed > 0) {
        line.qty = Math.round(parsed * 1000) / 1000;
        renderTicket();
      }
    });

    // Ticket remove line & clear
    document.getElementById("ticketLinesWrap").addEventListener("click", (e) => {
      const rm = e.target.closest("[data-rm-idx]");
      if (!rm) return;
      const idx = Number(rm.dataset.rmIdx);
      state.cart.splice(idx, 1);
      renderTicket();
    });

    document.getElementById("clearCartBtn").addEventListener("click", () => {
      if (state.cart.length > 0 && confirm("Kosongkan nota saat ini?")) {
        resetCurrentTicket();
      }
    });

    document.getElementById("posDiscountInput").addEventListener("input", renderTicket);
    document.getElementById("posExtraFeeInput").addEventListener("input", renderTicket);

    // Scale Numpad Modal
    document.getElementById("closeScaleModalBtn").addEventListener("click", () => {
      scaleModal.classList.remove("open");
    });

    document.getElementById("scalePresetsWrap").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-preset]");
      if (!chip) return;
      state.scaleInputStr = chip.dataset.preset;
      refreshScaleDisplay();
    });

    document.getElementById("scaleNumpad").addEventListener("click", (e) => {
      const keyBtn = e.target.closest("[data-key]");
      if (!keyBtn) return;
      const k = keyBtn.dataset.key;
      if (k === "BACK") {
        state.scaleInputStr = state.scaleInputStr.slice(0, -1) || "0";
      } else if (k === ".") {
        if (!state.scaleInputStr.includes(".")) {
          state.scaleInputStr += ".";
        }
      } else {
        if (state.scaleInputStr === "0" || state.scaleInputStr === String(state.scaleTarget.defaultQty)) {
          // First digit press replaces default preset cleanly
          if (state.scaleInputStr === String(state.scaleTarget.defaultQty) && !state.scaleInputStr.endsWith(".")) {
            state.scaleInputStr = k;
          } else {
            state.scaleInputStr = state.scaleInputStr === "0" ? k : state.scaleInputStr + k;
          }
        } else if (state.scaleInputStr.length < 6) {
          state.scaleInputStr += k;
        }
      }
      refreshScaleDisplay();
    });

    document.getElementById("clearScaleQtyBtn").addEventListener("click", () => {
      state.scaleInputStr = "0";
      refreshScaleDisplay();
    });

    document.getElementById("confirmScaleAddBtn").addEventListener("click", () => {
      const item = state.scaleTarget;
      const qty = Number(state.scaleInputStr);
      if (!item || !Number.isFinite(qty) || qty <= 0) {
        alert("Masukkan berat/jumlah lebih dari 0.");
        return;
      }
      // Each weighed fruit kept as its own line so receipt shows exact weight per fruit!
      state.cart.push({
        id: item.id,
        name: item.name,
        unitPrice: item.unitPrice,
        costPrice: item.costPrice || 0,
        qty: Math.round(qty * 1000) / 1000,
        unit: item.unit,
        estWeightKg: item.estWeightKg,
      });
      scaleModal.classList.remove("open");
      renderTicket();
    });

    // Custom Item Modal
    const customModal = document.getElementById("customItemModal");
    document.getElementById("addCustomItemBtn").addEventListener("click", () => {
      customModal.classList.add("open");
    });
    document.getElementById("closeCustomModalBtn").addEventListener("click", () => {
      customModal.classList.remove("open");
    });
    document.getElementById("customItemForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const name = document.getElementById("customItemName").value.trim();
      const unitPrice = Math.round(Number(document.getElementById("customItemPrice").value) || 0);
      const qty = Number(document.getElementById("customItemQty").value) || 1;
      const unit = document.getElementById("customItemUnit").value;
      if (!name || unitPrice < 1) return;
      state.cart.push({
        id: "custom-" + Date.now(),
        name,
        unitPrice,
        qty,
        unit,
        estWeightKg: unit === "kg" ? 1 : 2.0,
      });
      e.target.reset();
      document.getElementById("customItemQty").value = "1";
      customModal.classList.remove("open");
      renderTicket();
    });

    // QRIS Payment Modal
    document.getElementById("payQrisBtn").addEventListener("click", openQrisPaymentModal);
    document.getElementById("confirmQrisPaidBtn").addEventListener("click", finalizeQrisPaid);

    const reopenHandler = () => {
      if (state.orderMachine && state.orderMachine.status === "qris_pending") {
        state.orderMachine = Core.reopenQrisOrder(state.orderMachine);
      }
      qrisModal.classList.remove("open");
    };
    document.getElementById("closeQrisModalBtn").addEventListener("click", reopenHandler);
    document.getElementById("reopenQrisOrderBtn").addEventListener("click", reopenHandler);

    // Print QRIS Bill Slip to hand to customer table!
    document.getElementById("printQrisBillBtn").addEventListener("click", async () => {
      const billTx = buildPendingTransactionObject("QRIS", 0, "qris_pending");
      try {
        await Store.ThermalPrinter.printTransaction(billTx, {
          printQrisCode: true,
          qrisPayload: state.activeQrisPayload,
        });
      } catch (err) {
        alert("Gagal mencetak kertas QRIS: " + err.message);
      }
    });

    // Cash Payment Modal
    document.getElementById("payCashBtn").addEventListener("click", openCashPaymentModal);
    document.getElementById("closeCashModalBtn").addEventListener("click", () => {
      cashModal.classList.remove("open");
    });
    document.getElementById("cashReceivedInput").addEventListener("input", updateCashChangeDisplay);
    document.getElementById("cashQuickChips").addEventListener("click", (e) => {
      const chip = e.target.closest("[data-cash-chip]");
      if (!chip) return;
      document.getElementById("cashReceivedInput").value = chip.dataset.cashChip;
      updateCashChangeDisplay();
    });
    document.getElementById("confirmCashPaidBtn").addEventListener("click", finalizeCashPaid);

    // Today History Modal & Reprint
    document.getElementById("todayHistoryBtn").addEventListener("click", openHistoryModal);
    document.getElementById("closeHistoryModalBtn").addEventListener("click", () => {
      historyModal.classList.remove("open");
    });
    document.getElementById("todayHistoryList").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-reprint]");
      if (!btn) return;
      const tx = Store.loadTransactions().find((t) => t.invoiceId === btn.dataset.reprint);
      if (!tx) return;
      try {
        await Store.ThermalPrinter.printTransaction(tx, { printQrisCode: false });
      } catch (err) {
        alert("Gagal cetak ulang: " + err.message);
      }
    });

    // Settings Modal
    document.getElementById("openSettingsBtn").addEventListener("click", openSettingsModal);
    document.getElementById("closeSettingsModalBtn").addEventListener("click", () => {
      settingsModal.classList.remove("open");
    });
    document.getElementById("setQrisBase").addEventListener("input", validateQrisTextareaLive);

    document.getElementById("qrisImageUpload").addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const raw = await Store.decodeQrisFromImageFile(file);
        document.getElementById("setQrisBase").value = raw;
        validateQrisTextareaLive();
      } catch (err) {
        alert(err.message);
      }
    });

    document.getElementById("testPrintBtn").addEventListener("click", async () => {
      const sampleTx = {
        invoiceId: "MM-TEST-001",
        timestampDisplay: Store.formatDateTimeId(new Date()),
        locationName: Store.loadSettings().activeLocationName,
        cashierName: document.getElementById("setCashierName").value.trim() || "Owner",
        items: [
          {
            name: "Musang King Premium (Tes)",
            qty: 2.4,
            unit: "kg",
            unitPrice: 250000,
            subtotalIdr: 600000,
          },
        ],
        grossIdr: 600000,
        discountIdr: 0,
        extraFeeIdr: 0,
        netIdr: 600000,
        paymentMethod: "QRIS",
        status: "paid",
      };
      try {
        await Store.ThermalPrinter.printTransaction(sampleTx, {
          paperMm: Number(document.getElementById("setPaperMm").value) || 58,
        });
      } catch (err) {
        alert("Tes cetak gagal: " + err.message);
      }
    });

    document.getElementById("posSettingsForm").addEventListener("submit", (e) => {
      e.preventDefault();
      if (!validateQrisTextareaLive()) {
        alert("Periksa kembali String QRIS Toko Anda atau kosongkan dulu untuk Mode Demo.");
        return;
      }

      const current = Store.loadSettings();
      const customLocName = document.getElementById("setCustomLocation").value.trim();
      const locations = [...current.customLocations];
      let activeCode = current.activeLocationCode;
      let activeName = current.activeLocationName;

      if (customLocName) {
        const code =
          customLocName
            .toUpperCase()
            .replace(/[^A-Z0-9]/g, "")
            .slice(0, 4) || "LOC";
        if (!locations.some((l) => l.code === code)) {
          locations.push({ code, name: customLocName });
        }
        activeCode = code;
        activeName = customLocName;
      }

      Store.saveSettings({
        qrisStaticBase: document.getElementById("setQrisBase").value.trim(),
        cashierName: document.getElementById("setCashierName").value.trim() || "Kasir Utama",
        paperMm: Number(document.getElementById("setPaperMm").value) === 80 ? 80 : 58,
        autoPrintOnPaid: document.getElementById("setAutoPrint").value === "true",
        googleSheetsWebhookUrl: document.getElementById("setSheetsUrl").value.trim(),
        customLocations: locations,
        activeLocationCode: activeCode,
        activeLocationName: activeName,
      });

      settingsModal.classList.remove("open");
      renderTopBar();
      Store.syncPendingToGoogleSheets().catch(() => {});
    });
  }

  // Boot POS
  renderTopBar();
  renderCatalog();
  renderTicket();
  bindEvents();
})();
