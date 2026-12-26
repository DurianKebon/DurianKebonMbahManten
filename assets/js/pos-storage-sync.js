/**
 * ============================================================================
 * SHARED STORAGE, DUAL LEDGER SYNC & BLUETOOTH ESC/POS THERMAL PRINTER DRIVER
 * ============================================================================
 * Powers:
 * - kasir.html (Tablet POS)
 * - pembukuan.html (Owner Ledger Dashboard + Excel/CSV Export)
 * - index.html / app.js (Website Online QRIS Checkout)
 * ============================================================================
 */

(function (root) {
  "use strict";

  const STORAGE_KEYS = {
    LEDGER: "mbah_manten_ledger_tx_v1",
    SETTINGS: "mbah_manten_pos_settings_v1",
    SEQ: "mbah_manten_invoice_seq_v1",
    CATALOG_DB: "mbah_manten_catalog_hpp_v1",
  };

  function getCfg() {
    return root.MBAH_MANTEN_CONFIG || {};
  }

  function getDefaultSettings() {
    const cfg = getCfg();
    const posCfg = cfg.pos || {};
    return {
      qrisStaticBase: posCfg.qrisStaticBase || "",
      merchantLabel: posCfg.merchantLabel || "KEBON DURIAN MBAH MANTEN",
      googleSheetsWebhookUrl: posCfg.googleSheetsWebhookUrl || "",
      ownerPin: posCfg.ownerPin || "1234",
      activeLocationCode: "PSR",
      activeLocationName: "Pasar Durian",
      customLocations: [
        { code: "PSR", name: "Pasar Durian" },
        { code: "KBN", name: "Kebon Mbah Manten (Keseneng)" },
        { code: "BZR", name: "Bazar / Titik Keliling" },
        { code: "WEB", name: "Website Online / Luar Kota" },
      ],
      cashierName: "Kasir Utama",
      paperMm: 58,
      autoPrintOnPaid: true,
      theme: "instrument", // 'instrument' (dark anti-glare) or 'ledger' (warm field notebook)
      mdrScheme: "UMI_BANK", // 0% up to 500k, 0.3% > 500k
    };
  }

  function loadSettings() {
    const defaults = getDefaultSettings();
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.SETTINGS) || "null");
      if (!saved || typeof saved !== "object") return defaults;
      return {
        ...defaults,
        ...saved,
        // Always prioritize non-empty config.js values if local setting is still blank
        qrisStaticBase: saved.qrisStaticBase || defaults.qrisStaticBase,
        googleSheetsWebhookUrl: saved.googleSheetsWebhookUrl || defaults.googleSheetsWebhookUrl,
      };
    } catch (_) {
      return defaults;
    }
  }

  function saveSettings(partial) {
    const next = { ...loadSettings(), ...partial };
    try {
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
    } catch (_) {
      // Ignore quota errors in private mode
    }
    return next;
  }

  function loadTransactions() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.LEDGER) || "[]");
      return Array.isArray(raw) ? raw : [];
    } catch (_) {
      return [];
    }
  }

  function saveTransactions(list) {
    try {
      localStorage.setItem(STORAGE_KEYS.LEDGER, JSON.stringify(list));
    } catch (_) {
      // Quota guard
    }
    return list;
  }

  function nextInvoiceSequence(dateKey) {
    try {
      const map = JSON.parse(localStorage.getItem(STORAGE_KEYS.SEQ) || "{}");
      const next = (Number(map[dateKey]) || 0) + 1;
      map[dateKey] = next;
      localStorage.setItem(STORAGE_KEYS.SEQ, JSON.stringify(map));
      return next;
    } catch (_) {
      return Math.floor(100 + Math.random() * 899);
    }
  }

  function createInvoiceNumber(locationCode) {
    const now = new Date();
    const dateKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${locationCode}`;
    const seq = nextInvoiceSequence(dateKey);
    return root.MbahMantenCore.generateInvoiceId(locationCode, now, seq);
  }

  function formatDateTimeId(dateObj = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(dateObj.getDate())}/${pad(dateObj.getMonth() + 1)}/${dateObj.getFullYear()} ${pad(
      dateObj.getHours()
    )}:${pad(dateObj.getMinutes())}`;
  }

  // --------------------------------------------------------------------------
  // MASTER CATALOG DATABASE (HARGA BELI / HPP MANUAL & OVERRIDE HARGA JUAL)
  // --------------------------------------------------------------------------
  function loadCatalogOverrides() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEYS.CATALOG_DB) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch (_) {
      return {};
    }
  }

  function saveCatalogOverrides(overridesMap) {
    try {
      localStorage.setItem(STORAGE_KEYS.CATALOG_DB, JSON.stringify(overridesMap || {}));
    } catch (_) {}
    return overridesMap;
  }

  function getMasterCatalog() {
    const cfg = getCfg();
    const defaultCosts = cfg.defaultCostPrices || {};
    const overrides = loadCatalogOverrides();

    const satuan = (cfg.products || []).map((p) => ({
      id: p.id,
      name: p.name,
      category: "premium",
      categoryLabel: "Durian Timbang / Kebun",
      defaultPrice: p.price,
      defaultCost: Number(defaultCosts[p.id] || 0),
      unit: p.unit,
      defaultQty: p.defaultQty || (p.unit === "kg" ? 2.5 : 1),
      estWeightKg: p.avgWeightKg || 1.5,
      image: p.image,
      iconType: "",
      pricePending: false,
      tag: p.unit === "kg" ? `±${p.avgWeightKg} kg/bh` : "Glundung",
    }));

    const extras = (cfg.posMenuExtras || []).map((x) => ({
      id: x.id,
      name: x.name,
      category: x.category || "lokal-grade",
      categoryLabel:
        x.category === "olahan" ? "Olahan & Es Durian" : "Durian Lokal Grade (A/B/C/Kril)",
      defaultPrice: Number(x.price || 0),
      defaultCost: Number(x.costPrice ?? defaultCosts[x.id] ?? 0),
      unit: x.unit || "buah",
      defaultQty: x.defaultQty || 1,
      estWeightKg: x.avgWeightKg || 1.0,
      image: x.image || "",
      iconType: x.iconType || "",
      pricePending: Boolean(x.pricePending),
      tag: x.badge || x.unit,
    }));

    const hampers = (cfg.hampers || []).map((h) => ({
      id: h.id,
      name: h.name,
      category: "hampers",
      categoryLabel: "Paket Hampers",
      defaultPrice: h.price,
      defaultCost: Number(defaultCosts[h.id] || 0),
      unit: "paket",
      defaultQty: 1,
      estWeightKg: h.id.includes("trio") || h.id.includes("sultan") ? 7.5 : 3.0,
      image: h.image,
      iconType: "",
      pricePending: false,
      tag: h.tier && h.tier.split("•")[1] ? h.tier.split("•")[1].trim() : "Hampers",
    }));

    return [...extras, ...satuan, ...hampers].map((item) => {
      const ov = overrides[item.id] || {};
      const unitPrice =
        Number.isInteger(ov.unitPrice) && ov.unitPrice >= 0 ? ov.unitPrice : item.defaultPrice;
      const costPrice =
        Number.isInteger(ov.costPrice) && ov.costPrice >= 0 ? ov.costPrice : item.defaultCost;
      return {
        ...item,
        unitPrice,
        costPrice,
        isPendingPrice: unitPrice === 0,
      };
    });
  }

  function updateCatalogItemPricing(itemId, { unitPrice, costPrice }) {
    const overrides = loadCatalogOverrides();
    const prev = overrides[itemId] || {};
    overrides[itemId] = {
      ...prev,
      ...(Number.isInteger(unitPrice) && unitPrice >= 0 ? { unitPrice } : {}),
      ...(Number.isInteger(costPrice) && costPrice >= 0 ? { costPrice } : {}),
      updatedAt: new Date().toISOString(),
    };
    saveCatalogOverrides(overrides);
    return getMasterCatalog().find((x) => x.id === itemId) || null;
  }

  function recordTransaction(txInput) {
    const core = root.MbahMantenCore;
    const settings = loadSettings();
    const now = new Date();
    const mdrFeeIdr =
      txInput.paymentMethod === "QRIS"
        ? core.estimateQrisMdrFee(txInput.netIdr, settings.mdrScheme)
        : 0;

    const tx = {
      id: txInput.invoiceId || createInvoiceNumber(txInput.locationCode || settings.activeLocationCode),
      invoiceId: txInput.invoiceId || createInvoiceNumber(txInput.locationCode || settings.activeLocationCode),
      createdAt: now.toISOString(),
      timestampDisplay: formatDateTimeId(now),
      dateOnly: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
        now.getDate()
      ).padStart(2, "0")}`,
      locationCode: txInput.locationCode || settings.activeLocationCode,
      locationName: txInput.locationName || settings.activeLocationName,
      channel: txInput.channel || "POS_TABLET",
      cashierName: txInput.cashierName || settings.cashierName,
      customerName: txInput.customerName || "",
      customerPhone: txInput.customerPhone || "",
      customerCity: txInput.customerCity || "",
      items: txInput.items || [],
      itemsSummary: (txInput.items || [])
        .map((i) => `${i.name} (${i.qty} ${i.unit})`)
        .join("; "),
      totalWeightGrams: txInput.totalWeightGrams || 0,
      totalWeightKg: txInput.totalWeightKg || 0,
      grossIdr: txInput.grossIdr || 0,
      totalCostIdr: txInput.totalCostIdr || 0,
      discountIdr: txInput.discountIdr || 0,
      extraFeeIdr: txInput.extraFeeIdr || 0,
      netIdr: txInput.netIdr || 0,
      mdrFeeIdr,
      takeHomeIdr: (txInput.netIdr || 0) - mdrFeeIdr,
      netProfitIdr:
        (txInput.grossIdr || 0) -
        (txInput.discountIdr || 0) -
        (txInput.totalCostIdr || 0) -
        mdrFeeIdr,
      paymentMethod: txInput.paymentMethod || "QRIS",
      cashTenderedIdr: txInput.cashTenderedIdr || 0,
      qrisMode: txInput.qrisMode || "DYNAMIC_0_MDR",
      status: txInput.status || "paid",
      note: txInput.note || "",
      syncedToCloud: false,
      syncedAt: null,
    };

    const all = loadTransactions();
    const existingIdx = all.findIndex((x) => x.invoiceId === tx.invoiceId);
    if (existingIdx >= 0) {
      all[existingIdx] = { ...all[existingIdx], ...tx };
    } else {
      all.unshift(tx);
    }
    saveTransactions(all);

    // Fire async cloud sync to Google Sheets if configured
    syncPendingToGoogleSheets().catch(() => {});
    return tx;
  }

  function voidTransactionById(invoiceId, reason = "Dibatalkan kasir/owner") {
    const all = loadTransactions();
    const idx = all.findIndex((x) => x.invoiceId === invoiceId);
    if (idx < 0) return null;
    all[idx] = {
      ...all[idx],
      status: "voided",
      note: all[idx].note ? `${all[idx].note} | VOID: ${reason}` : `VOID: ${reason}`,
      syncedToCloud: false,
    };
    saveTransactions(all);
    syncPendingToGoogleSheets().catch(() => {});
    return all[idx];
  }

  async function syncPendingToGoogleSheets() {
    const settings = loadSettings();
    const url = (settings.googleSheetsWebhookUrl || "").trim();
    if (!url) return { synced: 0, skipped: true, reason: "URL Google Sheets belum diisi" };

    const all = loadTransactions();
    const pending = all.filter((tx) => !tx.syncedToCloud);
    if (pending.length === 0) return { synced: 0, skipped: false };

    let syncedCount = 0;
    for (const tx of pending) {
      try {
        // Google Apps Script Web App accepts text/plain CORS-safelisted POST without preflight block
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ action: "upsert_transaction", transaction: tx }),
        });
        if (res.ok) {
          tx.syncedToCloud = true;
          tx.syncedAt = new Date().toISOString();
          syncedCount++;
        }
      } catch (_) {
        // Offline in Pasar Durian — stays queued safely in localStorage!
        break;
      }
    }

    if (syncedCount > 0) {
      saveTransactions(all);
    }
    return { synced: syncedCount, remaining: pending.length - syncedCount };
  }

  async function pullTransactionsFromGoogleSheets() {
    const settings = loadSettings();
    const url = (settings.googleSheetsWebhookUrl || "").trim();
    if (!url) throw new Error("URL Google Sheets Web App belum diisi di Pengaturan");

    const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}action=list`);
    if (!res.ok) throw new Error(`Gagal menarik data Google Sheets (HTTP ${res.status})`);
    const data = await res.json();
    if (!Array.isArray(data.transactions)) {
      throw new Error("Format balasan Google Sheets tidak valid");
    }

    // Merge remote transactions with local unsynced ones by invoiceId
    const local = loadTransactions();
    const map = new Map();
    for (const r of data.transactions) {
      if (r && r.invoiceId) map.set(r.invoiceId, { ...r, syncedToCloud: true });
    }
    for (const l of local) {
      if (!l.syncedToCloud || !map.has(l.invoiceId)) {
        map.set(l.invoiceId, l);
      }
    }
    const merged = Array.from(map.values()).sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt))
    );
    saveTransactions(merged);
    return merged;
  }

  // --------------------------------------------------------------------------
  // QRIS IMAGE DECODER (Upload Static QRIS Sticker Photo -> Extract EMVCo String)
  // --------------------------------------------------------------------------
  async function decodeQrisFromImageFile(file) {
    if (!file) throw new Error("Pilih file gambar QRIS terlebih dahulu");
    const bitmap = await createImageBitmap(file);

    // 1. Native Chromium BarcodeDetector (fast & built into Android/Windows Chrome/Edge!)
    if ("BarcodeDetector" in root) {
      try {
        const detector = new root.BarcodeDetector({ formats: ["qr_code"] });
        const codes = await detector.detect(bitmap);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          return codes[0].rawValue.trim();
        }
      } catch (_) {
        // Fallback to jsQR if loaded or prompt paste
      }
    }

    // 2. Fallback if jsQR is available on window
    if (typeof root.jsQR === "function") {
      const canvas = document.createElement("canvas");
      const maxDim = 1000;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      const ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const found = root.jsQR(imgData.data, imgData.width, imgData.height);
      if (found && found.data) return found.data.trim();
    }

    throw new Error(
      "Browser ini belum bisa membaca foto QR otomatis. Buka aplikasi kamera HP / Google Lens, arahkan ke stiker QRIS toko Anda, salin teks kodenya (diawali 000201...), lalu tempel di kolom String QRIS."
    );
  }

  // --------------------------------------------------------------------------
  // WEB BLUETOOTH & BROWSER FALLBACK ESC/POS THERMAL PRINTER MANAGER
  // --------------------------------------------------------------------------
  const ThermalPrinter = {
    device: null,
    characteristic: null,

    isBluetoothSupported() {
      return typeof navigator !== "undefined" && "bluetooth" in navigator;
    },

    isConnected() {
      return Boolean(this.device && this.device.gatt && this.device.gatt.connected && this.characteristic);
    },

    getDeviceName() {
      return this.device ? this.device.name || "Thermal Printer BT" : "";
    },

    async connectBluetooth() {
      if (!this.isBluetoothSupported()) {
        throw new Error(
          "Web Bluetooth memerlukan Google Chrome / Edge di Tablet Android atau Windows/Mac."
        );
      }

      // Common BLE Thermal Printer Service UUIDs (Eppos, Panda, VSC, Blueprint, Codeshop, RPP02N)
      const KNOWN_SERVICES = [
        "000018f0-0000-1000-8000-00805f9b34fb",
        "0000ff00-0000-1000-8000-00805f9b34fb",
        "49535343-fe7d-4ae5-8fa9-9fafd205e455",
        "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
        "0000ffe0-0000-1000-8000-00805f9b34fb",
      ];

      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: KNOWN_SERVICES,
      });

      const server = await device.gatt.connect();
      const services = await server.getPrimaryServices();
      let writableChar = null;

      for (const service of services) {
        const chars = await service.getCharacteristics();
        for (const c of chars) {
          if (c.properties.write || c.properties.writeWithoutResponse) {
            writableChar = c;
            break;
          }
        }
        if (writableChar) break;
      }

      if (!writableChar) {
        throw new Error("Printer ditemukan tetapi tidak memiliki jalur tulis BLE ESC/POS.");
      }

      this.device = device;
      this.characteristic = writableChar;
      return this.getDeviceName();
    },

    async disconnect() {
      if (this.device && this.device.gatt && this.device.gatt.connected) {
        this.device.gatt.disconnect();
      }
      this.characteristic = null;
    },

    async printEscPosBytes(uint8Bytes) {
      if (!this.isConnected()) {
        throw new Error("Printer Bluetooth belum tersambung");
      }
      // BLE MTU safe chunking (96 bytes per chunk)
      const chunkSize = 96;
      for (let offset = 0; offset < uint8Bytes.length; offset += chunkSize) {
        const slice = uint8Bytes.slice(offset, offset + chunkSize);
        if (this.characteristic.properties.writeWithoutResponse) {
          await this.characteristic.writeValueWithoutResponse(slice);
        } else {
          await this.characteristic.writeValue(slice);
        }
        await new Promise((r) => setTimeout(r, 18));
      }
    },

    printBrowserFallback(tx, options = {}) {
      const settings = loadSettings();
      const paperMm = options.paperMm || settings.paperMm || 58;
      const text = root.MbahMantenCore.buildReceiptPlainText(tx, paperMm);
      const qrSvg =
        options.printQrisCode && options.qrisPayload && root.MbahMantenQR
          ? root.MbahMantenQR.toSvgString(options.qrisPayload, { margin: 2 })
          : "";

      const win = root.open("", "_blank", "width=380,height=640");
      if (!win) {
        alert("Izinkan pop-up di browser untuk mencetak struk thermal.");
        return;
      }

      const widthCss = paperMm === 80 ? "72mm" : "48mm";
      win.document.write(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8"/>
<title>Struk ${tx.invoiceId}</title>
<style>
  @page { size: ${paperMm}mm auto; margin: 0; }
  body {
    margin: 0;
    padding: 3mm 2mm;
    width: ${widthCss};
    font-family: "Consolas", "Courier New", monospace;
    font-size: ${paperMm === 80 ? "12px" : "11px"};
    line-height: 1.35;
    color: #000;
    background: #fff;
  }
  pre {
    margin: 0;
    white-space: pre-wrap;
    word-break: break-word;
    font-family: inherit;
    font-size: inherit;
  }
  .qr-box {
    text-align: center;
    margin: 8px auto;
    width: 38mm;
  }
  .qr-box svg { width: 100%; height: auto; }
  .qr-cap { font-size: 10px; font-weight: bold; text-align: center; margin-top: 4px; }
</style>
</head>
<body>
  <pre>${text.replace(/</g, "&lt;")}</pre>
  ${
    qrSvg
      ? `<div class="qr-box">${qrSvg}<div class="qr-cap">SCAN QRIS: ${root.MbahMantenCore.formatRupiahPlain(
          tx.netIdr
        )}</div></div>`
      : ""
  }
  <script>
    window.onload = function() {
      window.focus();
      window.print();
      setTimeout(function() { window.close(); }, 600);
    };
  </script>
</body>
</html>`);
      win.document.close();
    },

    async printTransaction(tx, options = {}) {
      const settings = loadSettings();
      const paperMm = options.paperMm || settings.paperMm || 58;
      if (this.isConnected()) {
        const bytes = root.MbahMantenCore.encodeEscPosReceipt(tx, {
          paperMm,
          printQrisCode: Boolean(options.printQrisCode),
          qrisPayload: options.qrisPayload || "",
        });
        await this.printEscPosBytes(bytes);
        return "BLUETOOTH_ESCPOS";
      }
      this.printBrowserFallback(tx, { ...options, paperMm });
      return "BROWSER_PRINT";
    },
  };

  // Flush unsynced queue whenever tablet regains signal in Pasar Durian
  if (typeof root.addEventListener === "function") {
    root.addEventListener("online", () => {
      syncPendingToGoogleSheets().catch(() => {});
    });
  }

  root.MbahMantenStorage = {
    STORAGE_KEYS,
    loadSettings,
    saveSettings,
    loadCatalogOverrides,
    saveCatalogOverrides,
    getMasterCatalog,
    updateCatalogItemPricing,
    loadTransactions,
    saveTransactions,
    createInvoiceNumber,
    formatDateTimeId,
    recordTransaction,
    voidTransactionById,
    syncPendingToGoogleSheets,
    pullTransactionsFromGoogleSheets,
    decodeQrisFromImageFile,
    ThermalPrinter,
  };
})(typeof window !== "undefined" ? window : globalThis);
