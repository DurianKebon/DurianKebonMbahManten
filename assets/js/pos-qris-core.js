/**
 * ============================================================================
 * PURE CORE ENGINE — DURIAN KEBON MBAH MANTEN POS, QRIS DINAMIS 0% & LEDGER
 * ============================================================================
 * Built on 100x Engineer Principles:
 * 1. Pure domain functions: integer minor units (Rupiah whole integers, gram
 *    integer weights -> 0 floating-point drift).
 * 2. EMVCo MPM QRIS Parser & Dynamic Amount Injector (Tag 01='12', Tag 54,
 *    Tag 62 Invoice Ref, Tag 63 CRC-16/CCITT-FALSE poly 0x1021 init 0xFFFF).
 * 3. Explicit Order State Machine: open -> qris_pending -> paid -> voided.
 * 4. ESC/POS Byte Encoder for 58mm (32 cols) & 80mm (48 cols) Thermal Printers.
 *
 * Works identically in Node.js (`import ...` for formal verification) and in
 * Browser (`window.MbahMantenCore`).
 * ============================================================================
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MbahMantenCore = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // --------------------------------------------------------------------------
  // 1. INTEGER MONEY & WEIGHT MATH (NO FLOATING-POINT DRIFT)
  // --------------------------------------------------------------------------
  // Weight is converted to integer grams (1 kg = 1000 g).
  // Price is integer Rupiah per unit (per kg or per item/glundung/paket).
  function kgToGrams(qtyNumber) {
    const n = Number(qtyNumber);
    if (!Number.isFinite(n) || n <= 0) {
      throw new Error("Berat atau jumlah harus angka positif lebih dari 0");
    }
    const grams = Math.round(n * 1000);
    if (grams < 10 || grams > 10_000_000) {
      throw new Error("Berat atau jumlah di luar batas wajar (0.01 - 10.000)");
    }
    return grams;
  }

  function computeLineSubtotal(unitPriceIdr, qtyNumber, unit) {
    if (!Number.isInteger(unitPriceIdr) || unitPriceIdr < 0) {
      throw new Error("Harga satuan harus bilangan bulat Rupiah >= 0");
    }
    if (unit === "kg") {
      const grams = kgToGrams(qtyNumber);
      // Half-up integer rounding to exact Rupiah: Math.floor((price * grams + 500) / 1000)
      return Math.floor((unitPriceIdr * grams + 500) / 1000);
    }
    // Discrete items (glundung / paket / pcs / buah) allow integer or 0.5 step only if needed,
    // stored via milli-units to avoid float drift
    const milli = kgToGrams(qtyNumber);
    return Math.floor((unitPriceIdr * milli + 500) / 1000);
  }

  function computeOrderTotals(items, discountIdr = 0, extraFeeIdr = 0) {
    if (!Array.isArray(items)) {
      throw new Error("Daftar item harus berupa array");
    }
    if (!Number.isInteger(discountIdr) || discountIdr < 0) {
      throw new Error("Diskon harus bilangan bulat Rupiah >= 0");
    }
    if (!Number.isInteger(extraFeeIdr) || extraFeeIdr < 0) {
      throw new Error("Biaya tambahan/ongkir harus bilangan bulat Rupiah >= 0");
    }

    let grossIdr = 0;
    let totalCostIdr = 0;
    let totalWeightGrams = 0;
    let totalItemsCount = 0;

    const normalizedItems = items.map((item) => {
      const subtotalIdr = computeLineSubtotal(item.unitPrice, item.qty, item.unit || "kg");
      const unitCostIdr = Number.isInteger(item.costPrice) && item.costPrice >= 0 ? item.costPrice : 0;
      const lineCostIdr = computeLineSubtotal(unitCostIdr, item.qty, item.unit || "kg");
      const lineProfitIdr = subtotalIdr - lineCostIdr;
      grossIdr += subtotalIdr;
      totalCostIdr += lineCostIdr;
      if ((item.unit || "kg") === "kg") {
        totalWeightGrams += kgToGrams(item.qty);
      } else if (Number.isFinite(item.estWeightKg) && item.estWeightKg > 0) {
        totalWeightGrams += Math.round(item.estWeightKg * Number(item.qty) * 1000);
      }
      totalItemsCount += 1;
      return {
        ...item,
        costPrice: unitCostIdr,
        subtotalIdr,
        lineCostIdr,
        lineProfitIdr,
      };
    });

    if (discountIdr > grossIdr) {
      throw new Error("Diskon tidak boleh melebihi subtotal barang");
    }

    const netIdr = grossIdr - discountIdr + extraFeeIdr;
    const grossProfitIdr = grossIdr - discountIdr - totalCostIdr;
    return {
      items: normalizedItems,
      totalItemsCount,
      totalWeightGrams,
      totalWeightKg: totalWeightGrams / 1000,
      grossIdr,
      totalCostIdr,
      grossProfitIdr,
      discountIdr,
      extraFeeIdr,
      netIdr,
    };
  }

  // Estimate MDR Fee for comparison in Owner Ledger (BI UMI vs Regular PG)
  function estimateQrisMdrFee(amountIdr, scheme = "UMI_BANK") {
    if (!Number.isInteger(amountIdr) || amountIdr <= 0) return 0;
    if (scheme === "UMI_BANK") {
      // BI UMI Rule: <= Rp 500.000 is 0% MDR; > Rp 500.000 is 0.3%
      if (amountIdr <= 500_000) return 0;
      return Math.round((amountIdr * 3) / 1000);
    }
    if (scheme === "REGULAR_UMI_03") {
      return Math.round((amountIdr * 3) / 1000);
    }
    if (scheme === "PAYMENT_GATEWAY_07") {
      return Math.round((amountIdr * 7) / 1000);
    }
    return 0;
  }

  // --------------------------------------------------------------------------
  // 2. EMVCo MPM QRIS PARSER, CRC-16/CCITT-FALSE & DYNAMIC INJECTOR
  // --------------------------------------------------------------------------
  // Standard: ISO/IEC 13239 CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF, xorOut 0x0000)
  function crc16CcittFalse(asciiStr) {
    let crc = 0xffff;
    for (let i = 0; i < asciiStr.length; i++) {
      const byte = asciiStr.charCodeAt(i) & 0xff;
      crc ^= byte << 8;
      for (let bit = 0; bit < 8; bit++) {
        if ((crc & 0x8000) !== 0) {
          crc = ((crc << 1) ^ 0x1021) & 0xffff;
        } else {
          crc = (crc << 1) & 0xffff;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, "0");
  }

  function parseEmvTags(payload) {
    if (typeof payload !== "string" || payload.length < 16) {
      throw new Error("String QRIS terlalu pendek atau kosong");
    }
    const tags = [];
    let idx = 0;
    while (idx < payload.length) {
      if (idx + 4 > payload.length) {
        throw new Error(`Format TLV QRIS rusak pada posisi ${idx}`);
      }
      const id = payload.slice(idx, idx + 2);
      const lenStr = payload.slice(idx + 2, idx + 4);
      if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(lenStr)) {
        throw new Error(`Tag QRIS bukan angka valid pada posisi ${idx}: "${id}${lenStr}"`);
      }
      const len = Number(lenStr);
      const valStart = idx + 4;
      const valEnd = valStart + len;
      if (valEnd > payload.length) {
        throw new Error(`Panjang nilai Tag ${id} (${len}) melebihi panjang string QRIS`);
      }
      const value = payload.slice(valStart, valEnd);
      tags.push({ id, value });
      idx = valEnd;
    }
    return tags;
  }

  function validateQrisPayload(rawQris) {
    const trimmed = String(rawQris || "").trim();
    const tags = parseEmvTags(trimmed);
    if (tags.length === 0 || tags[0].id !== "00" || tags[0].value !== "01") {
      throw new Error("Bukan kode QRIS EMVCo yang valid (Tag 00 harus bernilai 01)");
    }
    const crcTag = tags[tags.length - 1];
    if (crcTag.id !== "63" || crcTag.value.length !== 4) {
      throw new Error("Tag CRC (6304) tidak ditemukan di akhir string QRIS");
    }
    const withoutCrcValue = trimmed.slice(0, -4);
    const expectedCrc = crc16CcittFalse(withoutCrcValue);
    if (crcTag.value.toUpperCase() !== expectedCrc) {
      throw new Error(
        `Checksum CRC QRIS tidak cocok (tertulis ${crcTag.value}, seharusnya ${expectedCrc})`
      );
    }

    const getTag = (id) => {
      const found = tags.find((t) => t.id === id);
      return found ? found.value : "";
    };

    return {
      valid: true,
      merchantName: getTag("59") || "MERCHANT QRIS",
      merchantCity: getTag("60") || "INDONESIA",
      postalCode: getTag("61") || "",
      currency: getTag("53") || "360",
      pointOfInitiation: getTag("01") || "11",
      tags,
    };
  }

  function formatTlv(id, value) {
    const str = String(value);
    if (str.length > 99) {
      throw new Error(`Nilai Tag ${id} melebihi 99 karakter`);
    }
    return `${id}${String(str.length).padStart(2, "0")}${str}`;
  }

  /**
   * Convert a Static (or existing Dynamic) Indonesian QRIS string into a
   * locked Dynamic Amount QRIS string with exact Rupiah amount and optional
   * Invoice Reference (Tag 62 -> Subtag 01 Bill Number, max 25 ASCII chars).
   */
  function buildDynamicQris(baseQris, amountIdr, options = {}) {
    if (!Number.isInteger(amountIdr) || amountIdr < 1 || amountIdr > 50_000_000) {
      throw new Error("Nominal QRIS harus bilangan bulat antara Rp 1 s/d Rp 50.000.000");
    }
    const parsed = validateQrisPayload(baseQris);

    // Filter out old CRC (63), old Amount (54), and optionally update Point of Initiation (01)
    const outTags = [];
    let hasTag01 = false;
    let inserted54 = false;

    for (const tag of parsed.tags) {
      if (tag.id === "63" || tag.id === "54") {
        continue;
      }
      if (tag.id === "01") {
        outTags.push({ id: "01", value: "12" }); // 12 = Dynamic QR
        hasTag01 = true;
        continue;
      }
      // Insert Tag 54 right after Tag 53 (Transaction Currency 360) or before Tag 58 (Country Code)
      if (!inserted54 && (tag.id === "55" || tag.id === "56" || tag.id === "57" || tag.id === "58")) {
        outTags.push({ id: "54", value: String(amountIdr) });
        inserted54 = true;
      }

      if (tag.id === "62" && options.billNumber) {
        const cleanRef = String(options.billNumber)
          .replace(/[^A-Za-z0-9\-]/g, "")
          .slice(0, 20);
        if (cleanRef) {
          let subTags = [];
          try {
            subTags = parseEmvTags(tag.value).filter((st) => st.id !== "01");
          } catch (_) {
            subTags = [];
          }
          subTags.unshift({ id: "01", value: cleanRef });
          const rebuilt62 = subTags.map((st) => formatTlv(st.id, st.value)).join("");
          if (rebuilt62.length <= 99) {
            outTags.push({ id: "62", value: rebuilt62 });
            continue;
          }
        }
      }

      outTags.push({ id: tag.id, value: tag.value });
    }

    if (!hasTag01) {
      // Insert Tag 01 right after Tag 00
      outTags.splice(1, 0, { id: "01", value: "12" });
    }
    if (!inserted54) {
      outTags.push({ id: "54", value: String(amountIdr) });
    }
    if (options.billNumber && !outTags.some((t) => t.id === "62")) {
      const cleanRef = String(options.billNumber)
        .replace(/[^A-Za-z0-9\-]/g, "")
        .slice(0, 20);
      if (cleanRef) {
        outTags.push({ id: "62", value: formatTlv("01", cleanRef) });
      }
    }

    const bodyWithoutCrc = outTags.map((t) => formatTlv(t.id, t.value)).join("") + "6304";
    const crc = crc16CcittFalse(bodyWithoutCrc);
    return bodyWithoutCrc + crc;
  }

  /**
   * Build a valid Demo Static QRIS payload (with real EMVCo tags & valid CRC-16)
   * clearly marked as SIMULASI / DEMO until the owner uploads their real bank QRIS.
   */
  function buildDemoStaticQris(merchantName = "DURIAN MBAH MANTEN DEMO", city = "WONOSOBO") {
    const cleanName = String(merchantName).toUpperCase().slice(0, 25);
    const cleanCity = String(city).toUpperCase().slice(0, 15);
    const gui = formatTlv("00", "ID.CO.QRIS.WWW") + formatTlv("01", "936009990000000001") + formatTlv("03", "UMI");
    const body =
      formatTlv("00", "01") +
      formatTlv("01", "11") +
      formatTlv("26", gui) +
      formatTlv("52", "5499") +
      formatTlv("53", "360") +
      formatTlv("58", "ID") +
      formatTlv("59", cleanName) +
      formatTlv("60", cleanCity) +
      formatTlv("61", "56361") +
      "6304";
    return body + crc16CcittFalse(body);
  }

  // --------------------------------------------------------------------------
  // 3. EXPLICIT TRANSACTION STATE MACHINE (FOR FORMAL PROPERTY CHECKER)
  // --------------------------------------------------------------------------
  // Legal states:
  // - 'open'          : Cart being edited at cashier or online checkout
  // - 'qris_pending'  : Dynamic QRIS generated and locked for exact netIdr
  // - 'paid'          : Payment confirmed (QRIS or CASH), recorded in ledger
  // - 'voided'        : Cancelled before payment or voided with reason
  function createOrderState(totalIdr) {
    if (!Number.isInteger(totalIdr) || totalIdr < 1) {
      throw new Error("Total pesanan harus bilangan bulat Rupiah >= 1");
    }
    return {
      status: "open",
      totalIdr,
      lockedQrisIdr: 0,
      paidIdr: 0,
      method: "NONE",
      synced: false,
    };
  }

  function lockQrisOrder(state) {
    if (state.status !== "open") {
      throw new Error("QRIS hanya bisa dibuat saat status pesanan masih open");
    }
    if (!Number.isInteger(state.totalIdr) || state.totalIdr < 1) {
      throw new Error("Total pesanan tidak valid untuk QRIS");
    }
    return {
      ...state,
      status: "qris_pending",
      lockedQrisIdr: state.totalIdr,
      method: "QRIS",
    };
  }

  function reopenQrisOrder(state) {
    if (state.status !== "qris_pending") {
      throw new Error("Hanya tagihan qris_pending yang bisa dibuka kembali untuk ubah item");
    }
    return {
      ...state,
      status: "open",
      lockedQrisIdr: 0,
      method: "NONE",
    };
  }

  function confirmQrisPaid(state, receivedIdr) {
    if (state.status !== "qris_pending") {
      throw new Error("Konfirmasi QRIS hanya sah dari status qris_pending");
    }
    if (!Number.isInteger(receivedIdr) || receivedIdr !== state.lockedQrisIdr) {
      throw new Error("Nominal QRIS diterima harus sama persis dengan nominal QRIS terkunci");
    }
    return {
      ...state,
      status: "paid",
      paidIdr: receivedIdr,
      method: "QRIS",
    };
  }

  function settleCashOrder(state, cashTenderedIdr) {
    if (state.status !== "open") {
      throw new Error("Pembayaran tunai hanya bisa dilakukan dari status open");
    }
    if (!Number.isInteger(cashTenderedIdr) || cashTenderedIdr < state.totalIdr) {
      throw new Error("Uang tunai diterima kurang dari total tagihan");
    }
    return {
      ...state,
      status: "paid",
      lockedQrisIdr: 0,
      paidIdr: state.totalIdr,
      method: "TUNAI",
    };
  }

  function markOrderSynced(state) {
    if (state.status !== "paid" && state.status !== "voided") {
      throw new Error("Hanya transaksi selesai (paid/voided) yang disinkronkan ke pembukuan awan");
    }
    if (state.synced) {
      throw new Error("Transaksi ini sudah tersinkronisasi sebelumnya");
    }
    return {
      ...state,
      synced: true,
    };
  }

  function voidOrder(state) {
    if (state.status === "voided") {
      throw new Error("Transaksi sudah dibatalkan (voided)");
    }
    return {
      ...state,
      status: "voided",
      paidIdr: 0,
      synced: false,
    };
  }

  // --------------------------------------------------------------------------
  // 4. INVOICE ID & ESC/POS THERMAL PRINTER ENCODER (58mm = 32 col, 80mm = 48 col)
  // --------------------------------------------------------------------------
  function generateInvoiceId(locationCode = "PSR", dateObj = new Date(), seqNumber = 1) {
    const code = String(locationCode || "KBN")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 4) || "KBN";
    const y = String(dateObj.getFullYear()).slice(-2);
    const m = String(dateObj.getMonth() + 1).padStart(2, "0");
    const d = String(dateObj.getDate()).padStart(2, "0");
    const seq = String(Math.max(1, Math.floor(seqNumber))).padStart(3, "0");
    return `MM-${code}-${y}${m}${d}-${seq}`;
  }

  function formatRupiahPlain(num) {
    const sign = num < 0 ? "-" : "";
    const abs = Math.abs(Math.round(num));
    const formatted = String(abs).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${sign}Rp${formatted}`;
  }

  function padRow(left, right, width) {
    const l = String(left || "");
    const r = String(right || "");
    if (l.length + r.length + 1 <= width) {
      return l + " ".repeat(width - l.length - r.length) + r;
    }
    const maxLeft = Math.max(4, width - r.length - 1);
    return l.slice(0, maxLeft) + " " + r;
  }

  function centerText(text, width) {
    const t = String(text || "").slice(0, width);
    const leftPad = Math.max(0, Math.floor((width - t.length) / 2));
    return " ".repeat(leftPad) + t;
  }

  function buildReceiptPlainText(tx, paperMm = 58) {
    const width = paperMm === 80 ? 48 : 32;
    const rule = "-".repeat(width);
    const doubleRule = "=".repeat(width);
    const lines = [];

    lines.push(centerText("KEBON DURIAN MBAH MANTEN", width));
    lines.push(centerText("Sentra Keseneng - Wonosobo", width));
    lines.push(centerText("WA: 0851-2676-5158", width));
    lines.push(doubleRule);
    lines.push(padRow("No Nota", tx.invoiceId, width));
    lines.push(padRow("Waktu", tx.timestampDisplay || tx.createdAt, width));
    lines.push(padRow("Lokasi", tx.locationName || "Pasar Durian", width));
    lines.push(padRow("Kasir", tx.cashierName || "Owner", width));
    if (tx.customerName) {
      lines.push(padRow("Pembeli", tx.customerName, width));
    }
    lines.push(rule);

    for (const item of tx.items || []) {
      lines.push(String(item.name).slice(0, width));
      const qtyLine = `  ${item.qty} ${item.unit} x ${formatRupiahPlain(item.unitPrice)}`;
      lines.push(padRow(qtyLine, formatRupiahPlain(item.subtotalIdr), width));
    }

    lines.push(rule);
    if ((tx.discountIdr || 0) > 0) {
      lines.push(padRow("Subtotal", formatRupiahPlain(tx.grossIdr), width));
      lines.push(padRow("Diskon/Nego", "-" + formatRupiahPlain(tx.discountIdr), width));
    }
    if ((tx.extraFeeIdr || 0) > 0) {
      lines.push(padRow("Box/Ongkir", formatRupiahPlain(tx.extraFeeIdr), width));
    }
    lines.push(padRow("TOTAL BAYAR", formatRupiahPlain(tx.netIdr), width));
    lines.push(padRow("Metode", `${tx.paymentMethod || "QRIS"} (${tx.status === "paid" ? "LUNAS" : "TAGIHAN"})`, width));
    if (tx.paymentMethod === "TUNAI" && (tx.cashTenderedIdr || 0) >= tx.netIdr) {
      lines.push(padRow("Tunai", formatRupiahPlain(tx.cashTenderedIdr), width));
      lines.push(padRow("Kembali", formatRupiahPlain(tx.cashTenderedIdr - tx.netIdr), width));
    }
    lines.push(doubleRule);
    lines.push(centerText("GARANSI 100% DURIAN DIGANTI", width));
    lines.push(centerText("Simpan struk & video belah buah", width));
    lines.push(centerText("Terima kasih & selamat menikmati", width));

    return lines.join("\n");
  }

  /**
   * Encode receipt into standard ESC/POS Uint8Array bytes for Bluetooth / USB Thermal Printers.
   * Optionally prints native ESC/POS QR Code (GS ( k) when qrisPayload is provided!
   */
  function encodeEscPosReceipt(tx, options = {}) {
    const paperMm = options.paperMm === 80 ? 80 : 58;
    const width = paperMm === 80 ? 48 : 32;
    const rule = "-".repeat(width);
    const doubleRule = "=".repeat(width);
    const bytes = [];

    const pushBytes = (...arr) => {
      for (const b of arr) bytes.push(b & 0xff);
    };
    const pushAscii = (str) => {
      const clean = String(str || "").replace(/[^\x20-\x7E]/g, "?");
      for (let i = 0; i < clean.length; i++) {
        bytes.push(clean.charCodeAt(i) & 0xff);
      }
    };
    const pushLine = (str = "") => {
      pushAscii(str);
      pushBytes(0x0a);
    };

    // Initialize printer: ESC @
    pushBytes(0x1b, 0x40);

    // Center align + Bold On: ESC a 1, ESC E 1
    pushBytes(0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01);
    pushLine("KEBON DURIAN MBAH MANTEN");
    // Bold Off
    pushBytes(0x1b, 0x45, 0x00);
    pushLine("Sentra Keseneng - Wonosobo");
    pushLine("WA: 0851-2676-5158");
    pushLine(doubleRule);

    // Left align: ESC a 0
    pushBytes(0x1b, 0x61, 0x00);
    pushLine(padRow("Nota", tx.invoiceId, width));
    pushLine(padRow("Waktu", tx.timestampDisplay || tx.createdAt, width));
    pushLine(padRow("Lokasi", tx.locationName || "Pasar Durian", width));
    pushLine(padRow("Kasir", tx.cashierName || "Owner", width));
    if (tx.customerName) {
      pushLine(padRow("Pembeli", tx.customerName, width));
    }
    pushLine(rule);

    for (const item of tx.items || []) {
      pushLine(String(item.name).slice(0, width));
      const qtyLine = ` ${item.qty} ${item.unit} x ${formatRupiahPlain(item.unitPrice)}`;
      pushLine(padRow(qtyLine, formatRupiahPlain(item.subtotalIdr), width));
    }
    pushLine(rule);

    if ((tx.discountIdr || 0) > 0) {
      pushLine(padRow("Subtotal", formatRupiahPlain(tx.grossIdr), width));
      pushLine(padRow("Diskon/Nego", "-" + formatRupiahPlain(tx.discountIdr), width));
    }
    if ((tx.extraFeeIdr || 0) > 0) {
      pushLine(padRow("Box/Ongkir", formatRupiahPlain(tx.extraFeeIdr), width));
    }

    // Bold total
    pushBytes(0x1b, 0x45, 0x01);
    pushLine(padRow("TOTAL", formatRupiahPlain(tx.netIdr), width));
    pushBytes(0x1b, 0x45, 0x00);

    const statusText = tx.status === "paid" ? "LUNAS" : "SCAN QRIS DI BAWAH";
    pushLine(padRow("Bayar", `${tx.paymentMethod || "QRIS"} - ${statusText}`, width));
    if (tx.paymentMethod === "TUNAI" && (tx.cashTenderedIdr || 0) >= tx.netIdr) {
      pushLine(padRow("Tunai", formatRupiahPlain(tx.cashTenderedIdr), width));
      pushLine(padRow("Kembali", formatRupiahPlain(tx.cashTenderedIdr - tx.netIdr), width));
    }

    // Optional native ESC/POS QR Code printing (great for handing bill slip to customer table!)
    if (options.printQrisCode && options.qrisPayload) {
      const qrData = String(options.qrisPayload);
      const storeLen = qrData.length + 3;
      const pL = storeLen & 0xff;
      const pH = (storeLen >> 8) & 0xff;
      pushLine(rule);
      pushBytes(0x1b, 0x61, 0x01); // Center
      pushLine("SCAN QRIS NOMINAL PAS:");
      // GS ( k — Select QR model 2
      pushBytes(0x1d, 0x28, 0x6b, 0x04, 0x00, 0x31, 0x41, 0x32, 0x00);
      // Set module size (5 for 58mm, 6 for 80mm)
      pushBytes(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x43, paperMm === 80 ? 0x06 : 0x05);
      // Set Error Correction Level M (49)
      pushBytes(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x45, 0x31);
      // Store QR data
      pushBytes(0x1d, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30);
      pushAscii(qrData);
      // Print QR code
      pushBytes(0x1d, 0x28, 0x6b, 0x03, 0x00, 0x31, 0x51, 0x30);
      pushBytes(0x0a);
    }

    pushBytes(0x1b, 0x61, 0x01); // Center
    pushLine(doubleRule);
    pushLine("GARANSI 100% DURIAN DIGANTI");
    pushLine("Terima kasih - Mbah Manten");
    // Feed 4 lines & Partial Cut (GS V 66 0)
    pushBytes(0x0a, 0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x42, 0x00);

    return new Uint8Array(bytes);
  }

  return {
    kgToGrams,
    computeLineSubtotal,
    computeOrderTotals,
    estimateQrisMdrFee,
    crc16CcittFalse,
    parseEmvTags,
    validateQrisPayload,
    formatTlv,
    buildDynamicQris,
    buildDemoStaticQris,
    createOrderState,
    lockQrisOrder,
    reopenQrisOrder,
    confirmQrisPaid,
    settleCashOrder,
    markOrderSynced,
    voidOrder,
    generateInvoiceId,
    formatRupiahPlain,
    buildReceiptPlainText,
    encodeEscPosReceipt,
  };
});
