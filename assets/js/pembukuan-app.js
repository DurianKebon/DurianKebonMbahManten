/**
 * ============================================================================
 * OWNER LEDGER DASHBOARD CONTROLLER — KEBON DURIAN MBAH MANTEN (pembukuan.html)
 * ============================================================================
 */

(function () {
  "use strict";

  const Core = window.MbahMantenCore;
  const Store = window.MbahMantenStorage;

  const formatIDR = (n) => "Rp " + Math.round(n).toLocaleString("id-ID");
  const SESSION_UNLOCK_KEY = "mbah_manten_ledger_unlocked";

  function applyTheme(theme) {
    if (theme === "ledger") {
      document.documentElement.setAttribute("data-theme", "ledger");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  }

  function unlockDashboard() {
    document.getElementById("pinGateModal").classList.remove("open");
    document.getElementById("ledgerMainContent").style.visibility = "visible";
    sessionStorage.setItem(SESSION_UNLOCK_KEY, "1");
    populateLocationFilter();
    renderLedger();
  }

  function populateLocationFilter() {
    const settings = Store.loadSettings();
    const allTx = Store.loadTransactions();
    const locMap = new Map();
    for (const loc of settings.customLocations || []) {
      locMap.set(loc.name, loc.name);
    }
    for (const tx of allTx) {
      if (tx.locationName) locMap.set(tx.locationName, tx.locationName);
    }
    const sel = document.getElementById("locationFilter");
    const current = sel.value;
    sel.innerHTML =
      `<option value="ALL">Semua Lokasi (Pasar Durian + Kebun + Online)</option>` +
      Array.from(locMap.values())
        .map((name) => `<option value="${name}">${name}</option>`)
        .join("");
    if (Array.from(locMap.values()).includes(current)) {
      sel.value = current;
    }
  }

  function getFilteredTransactions() {
    const all = Store.loadTransactions();
    const period = document.getElementById("periodFilter").value;
    const loc = document.getElementById("locationFilter").value;
    const method = document.getElementById("methodFilter").value;
    const q = document.getElementById("searchInvoiceInput").value.trim().toLowerCase();

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
      now.getDate()
    ).padStart(2, "0")}`;
    const monthPrefix = todayStr.slice(0, 7);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);

    return all.filter((tx) => {
      if (period === "today" && tx.dateOnly !== todayStr) return false;
      if (period === "month" && !String(tx.dateOnly || "").startsWith(monthPrefix)) return false;
      if (period === "7days" && new Date(tx.createdAt) < sevenDaysAgo) return false;
      if (loc !== "ALL" && tx.locationName !== loc) return false;
      if (method !== "ALL" && tx.paymentMethod !== method) return false;
      if (q) {
        const hay = `${tx.invoiceId} ${tx.customerName} ${tx.itemsSummary} ${tx.locationName} ${tx.cashierName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderLedger() {
    const settings = Store.loadSettings();
    applyTheme(settings.theme);

    const allStored = Store.loadTransactions();
    const unsyncedCount = allStored.filter((t) => !t.syncedToCloud).length;
    document.getElementById("cloudSyncSubtitle").textContent = settings.googleSheetsWebhookUrl
      ? `Google Sheets Aktif • ${unsyncedCount} antrean belum terkirim`
      : "Mode Penyimpanan Tablet Lokal + Export Excel (Isi URL Google Sheets di Pengaturan Kasir untuk Auto-Cloud)";

    const filtered = getFilteredTransactions();
    const paidList = filtered.filter((t) => t.status === "paid");

    let totalNet = 0;
    let totalCost = 0;
    let qrisTotal = 0;
    let cashTotal = 0;
    let takeHomeTotal = 0;
    let pgFeeComparison = 0;
    let totalGrams = 0;

    // Map current master HPP so even older transactions without saved costPrice can estimate HPP dynamically!
    const catalogMap = new Map((Store.getMasterCatalog() || []).map((c) => [c.id, c]));

    const byLocation = new Map();
    const byVariant = new Map();

    for (const tx of paidList) {
      totalNet += tx.netIdr || 0;
      if (tx.paymentMethod === "QRIS") {
        qrisTotal += tx.netIdr || 0;
        pgFeeComparison += Core.estimateQrisMdrFee(tx.netIdr || 0, "PAYMENT_GATEWAY_07");
      } else {
        cashTotal += tx.netIdr || 0;
      }
      const mdr = tx.mdrFeeIdr ?? 0;
      takeHomeTotal += (tx.netIdr || 0) - mdr;

      // Compute transaction cost (use recorded totalCostIdr, or dynamically compute from current master HPP if 0)
      let txCost = tx.totalCostIdr || 0;
      if (txCost === 0 && Array.isArray(tx.items)) {
        for (const it of tx.items) {
          const master = catalogMap.get(it.id);
          const unitCost = (it.costPrice && it.costPrice > 0) ? it.costPrice : (master ? master.costPrice : 0);
          if (unitCost > 0) {
            txCost += Core.computeLineSubtotal(unitCost, it.qty || 1, it.unit || "buah");
          }
        }
      }
      tx._computedCostIdr = txCost;
      tx._computedProfitIdr = (tx.netIdr || 0) - (tx.extraFeeIdr || 0) - txCost - mdr;
      totalCost += txCost;

      totalGrams += tx.totalWeightGrams || Math.round((tx.totalWeightKg || 0) * 1000);

      const locKey = tx.locationName || "Pasar Durian";
      const prevLoc = byLocation.get(locKey) || { amount: 0, count: 0, kg: 0 };
      prevLoc.amount += tx.netIdr || 0;
      prevLoc.count += 1;
      prevLoc.kg += tx.totalWeightKg || 0;
      byLocation.set(locKey, prevLoc);

      for (const item of tx.items || []) {
        const prevVar = byVariant.get(item.name) || { amount: 0, qty: 0, unit: item.unit };
        prevVar.amount += item.subtotalIdr || 0;
        prevVar.qty += Number(item.qty) || 0;
        byVariant.set(item.name, prevVar);
      }
    }

    const actualMdrPaid = totalNet - takeHomeTotal;
    const savedVsPg = Math.max(0, pgFeeComparison - actualMdrPaid);
    const totalExtraFees = paidList.reduce((s, t) => s + (t.extraFeeIdr || 0), 0);
    const netProfitAfterCost = takeHomeTotal - totalExtraFees - totalCost;

    document.getElementById("kpiGrossOmzet").textContent = formatIDR(totalNet);
    document.getElementById("kpiTxCount").textContent = `${paidList.length} transaksi lunas`;
    document.getElementById("kpiQrisTotal").textContent = `QRIS: ${formatIDR(qrisTotal)}`;
    document.getElementById("kpiCashTotal").textContent = `Tunai: ${formatIDR(cashTotal)}`;
    document.getElementById("kpiTakeHome").textContent = formatIDR(takeHomeTotal);
    document.getElementById("kpiSavedMdr").textContent = `Hemat ${formatIDR(savedVsPg)} biaya admin (Skema UMI 0%)`;
    document.getElementById("kpiNetProfit").textContent = formatIDR(netProfitAfterCost);
    document.getElementById("kpiCostInfo").textContent =
      totalCost > 0
        ? `Modal HPP: ${formatIDR(totalCost)}`
        : "Modal HPP belum diisi (Klik tombol Database HPP)";
    document.getElementById("kpiTotalKg").textContent = `${(totalGrams / 1000)
      .toFixed(2)
      .replace(".", ",")} kg`;
    document.getElementById("kpiUnsyncedInfo").textContent = settings.googleSheetsWebhookUrl
      ? `${unsyncedCount} nota menunggu sinyal`
      : "Tersimpan aman di perangkat";

    // Render Location Bars
    const locEntries = Array.from(byLocation.entries()).sort((a, b) => b[1].amount - a[1].amount);
    const locWrap = document.getElementById("locationBreakdownWrap");
    if (locEntries.length === 0) {
      locWrap.innerHTML = `<p style="color:var(--mute);font-size:0.86rem;">Belum ada data pada filter ini.</p>`;
    } else {
      const maxLoc = locEntries[0][1].amount || 1;
      locWrap.innerHTML = locEntries
        .map(([name, info]) => {
          const pct = Math.round((info.amount / maxLoc) * 100);
          return `
            <div class="bar-row">
              <div class="bar-row-top">
                <strong>${name} <small style="color:var(--mute);">(${info.count} nota • ${info.kg.toFixed(1)} kg)</small></strong>
                <span class="mono">${formatIDR(info.amount)}</span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
            </div>
          `;
        })
        .join("");
    }

    // Render Variant Bars
    const varEntries = Array.from(byVariant.entries())
      .sort((a, b) => b[1].amount - a[1].amount)
      .slice(0, 6);
    const varWrap = document.getElementById("variantBreakdownWrap");
    if (varEntries.length === 0) {
      varWrap.innerHTML = `<p style="color:var(--mute);font-size:0.86rem;">Belum ada varian terjual pada filter ini.</p>`;
    } else {
      const maxVar = varEntries[0][1].amount || 1;
      varWrap.innerHTML = varEntries
        .map(([name, info]) => {
          const pct = Math.round((info.amount / maxVar) * 100);
          return `
            <div class="bar-row">
              <div class="bar-row-top">
                <strong>${name} <small style="color:var(--mute);">(${Math.round(info.qty * 100) / 100} ${info.unit})</small></strong>
                <span class="mono">${formatIDR(info.amount)}</span>
              </div>
              <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
            </div>
          `;
        })
        .join("");
    }

    // Render Table
    document.getElementById("tableCountInfo").textContent = `${filtered.length} baris ditampilkan`;
    const tbody = document.getElementById("ledgerTableBody");
    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" style="text-align:center;color:var(--mute);padding:26px;">Belum ada transaksi. Buka Kasir Tablet atau klik "+ Isi Contoh Transaksi Simulasi" di kanan atas untuk melihat demo laporan.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((tx) => {
        const isVoid = tx.status === "voided";
        const badgeClass = isVoid ? "badge-void" : tx.paymentMethod === "QRIS" ? "badge-qris" : "badge-cash";
        const badgeText = isVoid ? "VOID" : tx.paymentMethod;
        const profitVal = isVoid ? 0 : (tx._computedProfitIdr ?? tx.netProfitIdr ?? tx.netIdr);
        const costVal = isVoid ? 0 : (tx._computedCostIdr ?? tx.totalCostIdr ?? 0);
        return `
        <tr style="${isVoid ? "opacity:0.55;text-decoration:line-through;" : ""}">
          <td>
            <strong class="mono">${tx.invoiceId}</strong><br/>
            <small style="color:var(--mute);">${tx.timestampDisplay || tx.createdAt}</small>
          </td>
          <td>
            <strong>${tx.locationName}</strong><br/>
            <small style="color:var(--mute);">Kasir: ${tx.cashierName || "-"}</small>
          </td>
          <td>
            ${tx.customerName || "-"}<br/>
            <small style="color:var(--mute);">${tx.customerPhone || tx.customerCity || ""}</small>
          </td>
          <td>${tx.itemsSummary || "-"}</td>
          <td class="mono">${Number(tx.totalWeightKg || 0).toFixed(2)} kg</td>
          <td><span class="badge-pill ${badgeClass}">${badgeText}</span></td>
          <td class="mono" style="font-weight:800;">${formatIDR(tx.netIdr || 0)}</td>
          <td class="mono">
            <strong style="color:var(--signal);">${formatIDR(profitVal)}</strong><br/>
            <small style="color:var(--mute);">${costVal > 0 ? `HPP: ${formatIDR(costVal)}` : "HPP: Rp 0"}</small>
          </td>
          <td>${tx.syncedToCloud ? '<span style="color:var(--signal);">✓ Cloud</span>' : '<span style="color:var(--mute);">Lokal</span>'}</td>
          <td>
            <div style="display:flex;gap:6px;">
              <button type="button" class="btn-tool" style="min-height:34px;padding:0 9px;font-size:0.76rem;" data-print="${tx.invoiceId}">Struk</button>
              ${
                !isVoid
                  ? `<button type="button" class="btn-tool" style="min-height:34px;padding:0 9px;font-size:0.76rem;color:var(--danger);" data-void="${tx.invoiceId}">Void</button>`
                  : ""
              }
            </div>
          </td>
        </tr>
      `;
      })
      .join("");
  }

  // --------------------------------------------------------------------------
  // EXPORT EXCEL-COMPATIBLE UTF-8 BOM CSV
  // --------------------------------------------------------------------------
  function exportToExcelCsv() {
    const rows = getFilteredTransactions();
    if (rows.length === 0) {
      alert("Tidak ada data transaksi pada filter ini untuk di-download.");
      return;
    }

    const headers = [
      "No_Nota",
      "Tanggal",
      "Waktu",
      "Lokasi_Jualan",
      "Kanal",
      "Nama_Kasir",
      "Nama_Pembeli",
      "WA_Pembeli",
      "Kota_Tujuan",
      "Rincian_Item",
      "Total_Berat_Kg",
      "Subtotal_Rp",
      "Total_Modal_HPP_Rp",
      "Diskon_Nego_Rp",
      "Ongkir_Box_Rp",
      "Total_Bayar_Rp",
      "Estimasi_MDR_QRIS_Rp",
      "Bersih_Masuk_Rekening_Rp",
      "Laba_Bersih_Setelah_HPP_Rp",
      "Metode_Bayar",
      "Status",
      "Catatan",
    ];

    const esc = (val) => {
      const s = String(val ?? "").replace(/"/g, '""');
      return `"${s}"`;
    };

    const csvLines = [
      headers.join(","),
      ...rows.map((tx) =>
        [
          tx.invoiceId,
          tx.dateOnly,
          tx.timestampDisplay,
          tx.locationName,
          tx.channel,
          tx.cashierName,
          tx.customerName,
          tx.customerPhone,
          tx.customerCity,
          tx.itemsSummary,
          Number(tx.totalWeightKg || 0).toFixed(2),
          tx.grossIdr,
          tx._computedCostIdr ?? tx.totalCostIdr ?? 0,
          tx.discountIdr,
          tx.extraFeeIdr,
          tx.netIdr,
          tx.mdrFeeIdr || 0,
          tx.takeHomeIdr || tx.netIdr,
          tx._computedProfitIdr ?? tx.netProfitIdr ?? tx.netIdr,
          tx.paymentMethod,
          tx.status,
          tx.note,
        ]
          .map(esc)
          .join(",")
      ),
    ];

    // UTF-8 BOM (\uFEFF) ensures Microsoft Excel opens Indonesian columns neatly
    const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `Pembukuan_Durian_Mbah_Manten_${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  // --------------------------------------------------------------------------
  // SEED REALISTIC DEMO DATA FOR IMMEDIATE OWNER EVALUATION
  // --------------------------------------------------------------------------
  function seedSampleTransactions() {
    const samples = [
      {
        locationCode: "PSR",
        locationName: "Pasar Durian",
        cashierName: "Owner",
        customerName: "Pak Hendra",
        items: [
          { id: "musang-king", name: "Musang King Premium", qty: 2.4, unit: "kg", unitPrice: 250000, subtotalIdr: 600000 },
          { id: "bawor", name: "Bawor Premium", qty: 2.2, unit: "kg", unitPrice: 150000, subtotalIdr: 330000 },
        ],
        totalWeightGrams: 4600,
        totalWeightKg: 4.6,
        grossIdr: 930000,
        discountIdr: 30000,
        extraFeeIdr: 0,
        netIdr: 900000,
        paymentMethod: "QRIS",
      },
      {
        locationCode: "PSR",
        locationName: "Pasar Durian",
        cashierName: "Owner",
        customerName: "Bu Rina",
        items: [
          { id: "lokal-grade-a", name: "Durian Lokal Grade A", qty: 2, unit: "buah", unitPrice: 120000, subtotalIdr: 240000 },
          { id: "lokal-grade-b", name: "Durian Lokal Grade B", qty: 2, unit: "buah", unitPrice: 80000, subtotalIdr: 160000 },
          { id: "es-krim-durian", name: "Es Krim Durian", qty: 3, unit: "cup", unitPrice: 10000, subtotalIdr: 30000 },
        ],
        totalWeightGrams: 6250,
        totalWeightKg: 6.25,
        grossIdr: 430000,
        discountIdr: 0,
        extraFeeIdr: 0,
        netIdr: 430000,
        paymentMethod: "QRIS",
      },
      {
        locationCode: "KBN",
        locationName: "Kebon Mbah Manten (Keseneng)",
        cashierName: "Kasir Kebun",
        customerName: "Rombongan Wisata Dieng",
        items: [
          { id: "duri-hitam", name: "Duri Hitam (Black Thorn)", qty: 2.5, unit: "kg", unitPrice: 500000, subtotalIdr: 1250000 },
          { id: "masmuar", name: "Masmuar (D168 / IOI)", qty: 2.3, unit: "kg", unitPrice: 220000, subtotalIdr: 506000 },
        ],
        totalWeightGrams: 4800,
        totalWeightKg: 4.8,
        grossIdr: 1756000,
        discountIdr: 6000,
        extraFeeIdr: 0,
        netIdr: 1750000,
        paymentMethod: "QRIS",
      },
      {
        locationCode: "WEB",
        locationName: "Website Online / Luar Kota",
        channel: "WEBSITE_QRIS",
        cashierName: "Checkout Web",
        customerName: "dr. Kevin Wijaya",
        customerPhone: "081288990011",
        customerCity: "Jakarta Selatan",
        items: [
          { id: "hampers-trio-nusantara", name: "Hampers Trio Nusantara", qty: 1, unit: "paket", unitPrice: 1750000, subtotalIdr: 1750000 },
        ],
        totalWeightGrams: 7500,
        totalWeightKg: 7.5,
        grossIdr: 1750000,
        discountIdr: 0,
        extraFeeIdr: 0,
        netIdr: 1750000,
        paymentMethod: "QRIS",
      },
    ];

    for (const s of samples) {
      Store.recordTransaction(s);
    }
    populateLocationFilter();
    renderLedger();
  }

  // --------------------------------------------------------------------------
  // EVENTS
  // --------------------------------------------------------------------------
  document.getElementById("pinGateForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const entered = document.getElementById("ownerPinInput").value.trim();
    const expected = Store.loadSettings().ownerPin || "1234";
    if (entered === expected) {
      unlockDashboard();
    } else {
      document.getElementById("pinErrorMsg").style.display = "block";
    }
  });

  if (sessionStorage.getItem(SESSION_UNLOCK_KEY) === "1") {
    unlockDashboard();
  } else {
    applyTheme(Store.loadSettings().theme);
  }

  ["periodFilter", "locationFilter", "methodFilter"].forEach((id) => {
    document.getElementById(id).addEventListener("change", renderLedger);
  });
  document.getElementById("searchInvoiceInput").addEventListener("input", renderLedger);
  document.getElementById("exportCsvBtn").addEventListener("click", exportToExcelCsv);
  document.getElementById("seedDemoDataBtn").addEventListener("click", seedSampleTransactions);

  // --------------------------------------------------------------------------
  // MASTER DATABASE HARGA BELI (HPP) & HARGA JUAL EDITOR
  // --------------------------------------------------------------------------
  const hppModal = document.getElementById("hppDbModal");

  function renderHppTable() {
    const catalog = Store.getMasterCatalog();
    const tbody = document.getElementById("hppTableBody");
    tbody.innerHTML = catalog
      .map((item) => {
        const marginIdr = item.unitPrice > 0 ? item.unitPrice - item.costPrice : 0;
        const marginPct =
          item.unitPrice > 0 ? Math.round((marginIdr / item.unitPrice) * 100) : 0;
        const marginText =
          item.unitPrice === 0
            ? '<span style="color:var(--warn);">Harga Menyusul</span>'
            : `${formatIDR(marginIdr)} (${marginPct}%)`;

        return `
        <tr data-hpp-id="${item.id}">
          <td><strong>${item.name}</strong><br/><small class="mono" style="color:var(--mute);">${item.id}</small></td>
          <td>${item.categoryLabel}</td>
          <td class="mono">${item.unit}</td>
          <td>
            <input type="number" class="input-compact mono hpp-cost-input" min="0" step="500" value="${item.costPrice}" placeholder="Isi modal Rp..." />
          </td>
          <td>
            <input type="number" class="input-compact mono hpp-price-input" min="0" step="500" value="${item.unitPrice}" placeholder="0 = Menyusul" />
          </td>
          <td class="mono hpp-margin-cell" style="font-weight:700;color:var(--signal);">${marginText}</td>
        </tr>
      `;
      })
      .join("");
  }

  document.getElementById("openHppDbBtn").addEventListener("click", () => {
    renderHppTable();
    hppModal.classList.add("open");
  });

  document.getElementById("closeHppModalBtn").addEventListener("click", () => {
    hppModal.classList.remove("open");
  });

  document.getElementById("hppTableBody").addEventListener("input", (e) => {
    const tr = e.target.closest("tr[data-hpp-id]");
    if (!tr) return;
    const cost = Math.max(0, Math.round(Number(tr.querySelector(".hpp-cost-input").value) || 0));
    const price = Math.max(0, Math.round(Number(tr.querySelector(".hpp-price-input").value) || 0));
    const cell = tr.querySelector(".hpp-margin-cell");
    if (price === 0) {
      cell.innerHTML = '<span style="color:var(--warn);">Harga Menyusul</span>';
    } else {
      const margin = price - cost;
      const pct = Math.round((margin / price) * 100);
      cell.textContent = `${formatIDR(margin)} (${pct}%)`;
      cell.style.color = margin >= 0 ? "var(--signal)" : "var(--danger)";
    }
  });

  document.getElementById("saveAllHppBtn").addEventListener("click", () => {
    const rows = document.querySelectorAll("#hppTableBody tr[data-hpp-id]");
    const overrides = Store.loadCatalogOverrides();
    rows.forEach((tr) => {
      const id = tr.dataset.hppId;
      const costPrice = Math.max(0, Math.round(Number(tr.querySelector(".hpp-cost-input").value) || 0));
      const unitPrice = Math.max(0, Math.round(Number(tr.querySelector(".hpp-price-input").value) || 0));
      overrides[id] = {
        costPrice,
        unitPrice,
        updatedAt: new Date().toISOString(),
      };
    });
    Store.saveCatalogOverrides(overrides);
    hppModal.classList.remove("open");
    renderLedger();
    alert("Database Harga Beli (HPP) & Harga Jual berhasil disimpan! Kasir & Laba Bersih otomatis terupdate.");
  });

  document.getElementById("exportCatalogCsvBtn").addEventListener("click", () => {
    const catalog = Store.getMasterCatalog();
    const headers = ["ID_Produk", "Kategori", "Nama_Produk", "Harga_Beli_Modal_IDR", "Harga_Jual_IDR", "Margin_IDR", "Margin_Persen", "Satuan"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      headers.join(","),
      ...catalog.map((c) => {
        const margin = c.unitPrice > 0 ? c.unitPrice - c.costPrice : 0;
        const pct = c.unitPrice > 0 ? Math.round((margin / c.unitPrice) * 100) : 0;
        return [c.id, c.categoryLabel, c.name, c.costPrice, c.unitPrice, margin, `${pct}%`, c.unit].map(esc).join(",");
      }),
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Master_HPP_dan_Harga_Durian_Mbah_Manten.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  document.getElementById("ledgerThemeBtn").addEventListener("click", () => {
    const s = Store.loadSettings();
    const next = s.theme === "ledger" ? "instrument" : "ledger";
    Store.saveSettings({ theme: next });
    applyTheme(next);
  });

  document.getElementById("changePinBtn").addEventListener("click", () => {
    const nextPin = prompt("Masukkan PIN Baru Owner (minimal 4 angka):", Store.loadSettings().ownerPin || "1234");
    if (nextPin && nextPin.trim().length >= 4) {
      Store.saveSettings({ ownerPin: nextPin.trim() });
      alert("PIN Owner berhasil diperbarui!");
    }
  });

  document.getElementById("syncNowBtn").addEventListener("click", async () => {
    const label = document.getElementById("syncNowLabel");
    const settings = Store.loadSettings();
    if (!settings.googleSheetsWebhookUrl) {
      alert(
        "URL Web App Google Sheets belum diisi.\n\nCara aktifkan (Gratis 3 Menit):\n1. Buka file database/GoogleAppsScript_Pembukuan.gs\n2. Copy-paste ke Google Spreadsheet -> Extensions -> Apps Script -> Deploy Web App\n3. Tempel URL-nya di Kasir -> Pengaturan."
      );
      return;
    }
    label.textContent = "Menyinkronkan...";
    try {
      await Store.syncPendingToGoogleSheets();
      await Store.pullTransactionsFromGoogleSheets();
      populateLocationFilter();
      renderLedger();
      label.textContent = "Tersinkron ✓";
      setTimeout(() => (label.textContent = "Sinkron Google Sheets"), 2000);
    } catch (err) {
      label.textContent = "Sinkron Google Sheets";
      alert("Gagal sinkronisasi: " + err.message);
    }
  });

  document.getElementById("ledgerTableBody").addEventListener("click", async (e) => {
    const printBtn = e.target.closest("[data-print]");
    if (printBtn) {
      const tx = Store.loadTransactions().find((t) => t.invoiceId === printBtn.dataset.print);
      if (tx) {
        await Store.ThermalPrinter.printTransaction(tx, { printQrisCode: false });
      }
      return;
    }

    const voidBtn = e.target.closest("[data-void]");
    if (voidBtn) {
      const reason = prompt(`Alasan membatalkan (VOID) nota ${voidBtn.dataset.void}:`, "Salah input kasir");
      if (reason !== null) {
        Store.voidTransactionById(voidBtn.dataset.void, reason || "Void");
        renderLedger();
      }
    }
  });
})();
