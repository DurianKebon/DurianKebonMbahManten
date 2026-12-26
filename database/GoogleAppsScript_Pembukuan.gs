/**
 * ============================================================================
 * GOOGLE APPS SCRIPT — JEMBATAN PEMBUKUAN OTOMATIS GOOGLE SHEETS (GRATIS 100%)
 * Proyek: Kebon Durian Mbah Manten (Pasar Durian + Kebun Keseneng + Website)
 * ============================================================================
 *
 * CARA PASANG (CUMA 3 MENIT):
 * 1. Buka https://sheets.new (buat Google Spreadsheet baru), beri nama:
 *    "Pembukuan Pusat - Durian Kebon Mbah Manten"
 * 2. Klik menu atas: Extensions (Ekstensi) -> Apps Script
 * 3. Hapus kode bawaan, lalu COPY & PASTE seluruh isi file ini, tekan Save (Ctrl+S).
 * 4. Klik tombol biru "Deploy" -> "New deployment" (Deployment baru):
 *    - Select type: "Web app"
 *    - Execute as: "Me" (Email Anda sendiri)
 *    - Who has access: "Anyone" (Siapa saja - supaya Tablet Kasir & Website bisa kirim data)
 * 5. Klik Deploy -> Authorize Access -> Salin "Web app URL" (berakhiran /exec).
 * 6. Tempel URL tersebut di halaman `kasir.html` -> klik "Pengaturan" -> kolom URL Google Sheets
 *    (atau tempel langsung di `config.js` bagian `pos.googleSheetsWebhookUrl`).
 *
 * Selesai! Setiap transaksi QRIS / Tunai di Pasar Durian, Kebun, maupun Website
 * akan otomatis masuk ke tab `Jurnal_Transaksi` & terhitung di `Rekap_Lokasi`!
 * ============================================================================
 */

const SHEET_JURNAL = "Jurnal_Transaksi";
const SHEET_REKAP = "Rekap_Lokasi";

function ensureSheetsSetup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let jurnal = ss.getSheetByName(SHEET_JURNAL);
  if (!jurnal) {
    jurnal = ss.insertSheet(SHEET_JURNAL);
    jurnal.appendRow([
      "No_Nota",
      "Tanggal",
      "Waktu_WIB",
      "Lokasi_Jualan",
      "Kanal",
      "Kasir",
      "Nama_Pembeli",
      "WA_Pembeli",
      "Kota_Tujuan",
      "Rincian_Durian",
      "Total_Berat_Kg",
      "Subtotal_Rp",
      "Total_Modal_HPP_Rp",
      "Diskon_Nego_Rp",
      "Ongkir_Box_Rp",
      "Total_Bayar_Rp",
      "Estimasi_MDR_Rp",
      "Bersih_Rekening_Rp",
      "Laba_Bersih_Setelah_HPP_Rp",
      "Metode_Bayar",
      "Status",
      "Catatan",
      "JSON_Raw"
    ]);
    jurnal.getRange("A1:W1").setFontWeight("bold").setBackground("#0D261C").setFontColor("#FFFFFF");
    jurnal.setFrozenRows(1);
  }

  let rekap = ss.getSheetByName(SHEET_REKAP);
  if (!rekap) {
    rekap = ss.insertSheet(SHEET_REKAP);
    rekap.getRange("A1:E1").setValues([["Lokasi Jualan", "Jumlah Nota Lunas", "Total Kg Terjual", "Total Omzet (Rp)", "Total Laba Bersih (Rp)"]]);
    rekap.getRange("A1:E1").setFontWeight("bold").setBackground("#D4A024").setFontColor("#081812");
    rekap.getRange("A2").setFormula(
      `=QUERY(${SHEET_JURNAL}!D2:U, "SELECT D, COUNT(D), SUM(K), SUM(P), SUM(S) WHERE U = 'paid' AND D IS NOT NULL GROUP BY D LABEL COUNT(D) '', SUM(K) '', SUM(P) '', SUM(S) ''", 0)`
    );
  }
  return jurnal;
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const jurnal = ensureSheetsSetup();
    const payload = JSON.parse(e.postData.contents || "{}");

    if (payload.action === "upsert_transaction" && payload.transaction) {
      const tx = payload.transaction;
      const values = jurnal.getDataRange().getValues();
      let foundRow = -1;

      for (let i = 1; i < values.length; i++) {
        if (String(values[i][0]) === String(tx.invoiceId)) {
          foundRow = i + 1;
          break;
        }
      }

      const rowData = [
        tx.invoiceId || "",
        tx.dateOnly || "",
        tx.timestampDisplay || tx.createdAt || "",
        tx.locationName || "Pasar Durian",
        tx.channel || "POS_TABLET",
        tx.cashierName || "Owner",
        tx.customerName || "",
        tx.customerPhone || "",
        tx.customerCity || "",
        tx.itemsSummary || "",
        Number(tx.totalWeightKg || 0),
        Number(tx.grossIdr || 0),
        Number(tx.totalCostIdr || 0),
        Number(tx.discountIdr || 0),
        Number(tx.extraFeeIdr || 0),
        Number(tx.netIdr || 0),
        Number(tx.mdrFeeIdr || 0),
        Number(tx.takeHomeIdr || tx.netIdr || 0),
        Number(tx.netProfitIdr ?? ((tx.netIdr || 0) - (tx.totalCostIdr || 0))),
        tx.paymentMethod || "QRIS",
        tx.status || "paid",
        tx.note || "",
        JSON.stringify(tx)
      ];

      if (foundRow > 0) {
        jurnal.getRange(foundRow, 1, 1, rowData.length).setValues([rowData]);
      } else {
        jurnal.appendRow(rowData);
      }

      return ContentService.createTextOutput(
        JSON.stringify({ ok: true, invoiceId: tx.invoiceId })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: "Action tidak dikenali" })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: String(err) })
    ).setMimeType(ContentService.MimeType.JSON);
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const jurnal = ensureSheetsSetup();
  const action = (e && e.parameter && e.parameter.action) || "status";

  if (action === "list") {
    const values = jurnal.getDataRange().getValues();
    const transactions = [];
    for (let i = 1; i < values.length; i++) {
      const rawJson = values[i][22];
      if (rawJson) {
        try {
          transactions.push(JSON.parse(rawJson));
          continue;
        } catch (_) {}
      }
      transactions.push({
        invoiceId: values[i][0],
        dateOnly: values[i][1],
        timestampDisplay: values[i][2],
        locationName: values[i][3],
        channel: values[i][4],
        cashierName: values[i][5],
        customerName: values[i][6],
        customerPhone: values[i][7],
        customerCity: values[i][8],
        itemsSummary: values[i][9],
        totalWeightKg: Number(values[i][10] || 0),
        grossIdr: Number(values[i][11] || 0),
        discountIdr: Number(values[i][12] || 0),
        extraFeeIdr: Number(values[i][13] || 0),
        netIdr: Number(values[i][14] || 0),
        mdrFeeIdr: Number(values[i][15] || 0),
        takeHomeIdr: Number(values[i][16] || 0),
        paymentMethod: values[i][17],
        status: values[i][18],
        note: values[i][19]
      });
    }
    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, transactions: transactions })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, service: "Pembukuan QRIS Kebon Durian Mbah Manten" })
  ).setMimeType(ContentService.MimeType.JSON);
}
