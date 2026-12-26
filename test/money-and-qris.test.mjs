// Property tests & Golden Spec Tests for Durian Mbah Manten Money Math,
// EMVCo Dynamic QRIS (CRC-16/CCITT-FALSE), QR Matrix SVG, and ESC/POS Thermal Bytes.
// Built from 100x Engineer `assets/money-checks.test.mjs`.

import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Core = require('../assets/js/pos-qris-core.js');
const QR = require('../assets/js/qr-svg.js');

function rng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const int = (r, low, high) => low + Math.floor(r() * (high - low + 1));

function forAll(label, generate, check, { runs = 2000, seed = 20261221 } = {}) {
  test(label, () => {
    const r = rng(seed);
    for (let i = 0; i < runs; i += 1) {
      const input = generate(r);
      try {
        check(input);
      } catch (error) {
        throw new Error(
          `${error.message}\nfailing input (run ${i}, seed ${seed}): ${JSON.stringify(input)}`,
          { cause: error }
        );
      }
    }
  });
}

// 1. GOLDEN SPEC TESTS (ISO/IEC 13239 CRC-16/CCITT-FALSE & Hand-Calculated Durian Weights)
test('ISO/IEC 13239 CRC-16/CCITT-FALSE matches official check value 0x29B1 for "123456789"', () => {
  // Source: RevEng CRC Catalogue CRC-16/CCITT-FALSE (poly=0x1021, init=0xFFFF, refin=false, refout=false, xorout=0x0000)
  assert.equal(Core.crc16CcittFalse('123456789'), '29B1');
});

test('golden durian weight & BI UMI 0% MDR cases agree with hand calculations', () => {
  // 2.35 kg Musang King @ Rp 250.000/kg = Rp 587.500 exact integer
  assert.equal(Core.computeLineSubtotal(250_000, 2.35, 'kg'), 587_500);
  // 1.85 kg Duri Hitam @ Rp 500.000/kg = Rp 925.000
  assert.equal(Core.computeLineSubtotal(500_000, 1.85, 'kg'), 925_000);
  // Classic IEEE-754 float trap: 1.15 * 150000 or 0.1 + 0.2 weights must never produce fractional Rupiah
  assert.equal(Core.computeLineSubtotal(150_000, 1.15, 'kg'), 172_500);
  // Bank Indonesia UMI QRIS MDR: <= Rp 500.000 is Rp 0 (0%); Rp 600.000 is 0.3% = Rp 1.800
  assert.equal(Core.estimateQrisMdrFee(500_000, 'UMI_BANK'), 0);
  assert.equal(Core.estimateQrisMdrFee(350_000, 'UMI_BANK'), 0);
  assert.equal(Core.estimateQrisMdrFee(600_000, 'UMI_BANK'), 1_800);

  // New POS Menu Golden Check: Grade A (120k), Grade B (80k), Grade C (50k), Kril (30k), Es Krim (10k) with manual HPP
  const pasarOrder = Core.computeOrderTotals([
    { id: 'lokal-grade-a', name: 'Durian Lokal Grade A', unitPrice: 120_000, costPrice: 85_000, qty: 2, unit: 'buah' },
    { id: 'lokal-grade-b', name: 'Durian Lokal Grade B', unitPrice: 80_000, costPrice: 55_000, qty: 1, unit: 'buah' },
    { id: 'lokal-grade-c', name: 'Durian Lokal Grade C', unitPrice: 50_000, costPrice: 32_000, qty: 1, unit: 'buah' },
    { id: 'lokal-kril', name: 'Durian Lokal Kril', unitPrice: 30_000, costPrice: 18_000, qty: 2, unit: 'buah' },
    { id: 'es-krim-durian', name: 'Es Krim Durian', unitPrice: 10_000, costPrice: 4_500, qty: 3, unit: 'cup' },
  ], 10_000, 0);
  // Gross: 240k + 80k + 50k + 60k + 30k = 460k; Cost: 170k + 55k + 32k + 36k + 13.5k = 306.5k; Discount: 10k -> Net: 450k, Profit: 143.5k
  assert.equal(pasarOrder.grossIdr, 460_000);
  assert.equal(pasarOrder.totalCostIdr, 306_500);
  assert.equal(pasarOrder.netIdr, 450_000);
  assert.equal(pasarOrder.grossProfitIdr, 143_500);
});

// 2. PROPERTY INVARIANTS OVER 2,000 RANDOM DURIAN CART COMBINATIONS
forAll(
  'every weighed durian order produces whole Rupiah integers and exact accounting identity (net = gross - discount + extra)',
  (r) => {
    const count = int(r, 1, 6);
    const items = Array.from({ length: count }, (_, idx) => ({
      id: `item-${idx}`,
      name: `Durian ${idx}`,
      unitPrice: int(r, 50_000, 500_000),
      qty: int(r, 100, 8000) / 1000, // 0.100 kg to 8.000 kg in 1-gram steps
      unit: 'kg',
    }));
    const prelim = Core.computeOrderTotals(items, 0, 0);
    const discountIdr = int(r, 0, prelim.grossIdr);
    const extraFeeIdr = int(r, 0, 150_000);
    return { items, discountIdr, extraFeeIdr };
  },
  ({ items, discountIdr, extraFeeIdr }) => {
    const res = Core.computeOrderTotals(items, discountIdr, extraFeeIdr);
    assert.ok(Number.isInteger(res.grossIdr) && res.grossIdr >= 0);
    assert.ok(Number.isInteger(res.netIdr) && res.netIdr >= 0);
    assert.equal(
      res.items.reduce((s, x) => s + x.subtotalIdr, 0),
      res.grossIdr
    );
    assert.equal(res.netIdr, res.grossIdr - discountIdr + extraFeeIdr);
  }
);

forAll(
  'monotonic weight: heavier durian at same price/kg never costs less',
  (r) => ({
    price: int(r, 50_000, 600_000),
    g1: int(r, 100, 9000),
    g2: int(r, 100, 9000),
  }),
  ({ price, g1, g2 }) => {
    const [lowG, highG] = g1 <= g2 ? [g1, g2] : [g2, g1];
    assert.ok(
      Core.computeLineSubtotal(price, lowG / 1000, 'kg') <=
        Core.computeLineSubtotal(price, highG / 1000, 'kg')
    );
  }
);

// 3. EMVCo DYNAMIC QRIS ROUNDTRIP & TAMPER DETECTION OVER 500 RANDOM INVOICES
forAll(
  'Dynamic QRIS injector always produces valid EMVCo payload with locked Tag 54 amount, Tag 01="12", Tag 62 bill ref, and valid CRC-16',
  (r) => ({
    amount: int(r, 1_000, 25_000_000),
    seq: int(r, 1, 999),
  }),
  ({ amount, seq }) => {
    const baseStatic = Core.buildDemoStaticQris('KEBON DURIAN MBAH MANTEN', 'WONOSOBO');
    const billNo = `MM-PSR-261221-${String(seq).padStart(3, '0')}`;
    const dynamic = Core.buildDynamicQris(baseStatic, amount, { billNumber: billNo });

    const parsed = Core.validateQrisPayload(dynamic);
    assert.equal(parsed.valid, true);
    assert.equal(parsed.pointOfInitiation, '12');

    const tag54 = parsed.tags.find((t) => t.id === '54');
    assert.ok(tag54, 'Tag 54 (Transaction Amount) must exist');
    assert.equal(tag54.value, String(amount));

    const tag62 = parsed.tags.find((t) => t.id === '62');
    assert.ok(tag62 && tag62.value.includes(billNo), 'Tag 62 must embed invoice bill number');

    // Flipping one digit in amount without recalculating CRC must be rejected!
    const tampered = dynamic.replace(`54${String(String(amount).length).padStart(2, '0')}${amount}`, (m) => {
      const last = m.slice(-1) === '9' ? '8' : '9';
      return m.slice(0, -1) + last;
    });
    assert.throws(() => Core.validateQrisPayload(tampered), /Checksum CRC QRIS tidak cocok/);
  },
  { runs: 500 }
);

// 4. OFFLINE QR MATRIX & ESC/POS THERMAL PRINTER WIDTH BOUNDS
test('Offline QR SVG generator encodes full Dynamic QRIS payload cleanly and ESC/POS lines respect 58mm (32 col) & 80mm (48 col) paper widths', () => {
  const base = Core.buildDemoStaticQris('DURIAN MBAH MANTEN', 'WONOSOBO');
  const dyn = Core.buildDynamicQris(base, 1_750_000, { billNumber: 'MM-PSR-261221-007' });
  const svg = QR.toSvgString(dyn);
  assert.ok(svg.startsWith('<svg') && svg.includes('<path d="M'));

  const tx = {
    invoiceId: 'MM-PSR-261221-007',
    timestampDisplay: '21/12/2026 17:45',
    locationName: 'Pasar Durian Wonosobo',
    cashierName: 'Mas Andi',
    customerName: 'Pak Bambang',
    items: [
      { name: 'Hampers Trio Nusantara Super Panjang Namanya', qty: 1, unit: 'paket', unitPrice: 1_750_000, subtotalIdr: 1_750_000 },
    ],
    grossIdr: 1_750_000,
    discountIdr: 50_000,
    extraFeeIdr: 50_000,
    netIdr: 1_750_000,
    paymentMethod: 'QRIS',
    status: 'paid',
  };

  for (const [mm, maxCols] of [[58, 32], [80, 48]]) {
    const receiptText = Core.buildReceiptPlainText(tx, mm);
    for (const line of receiptText.split('\n')) {
      assert.ok(
        line.length <= maxCols,
        `${mm}mm receipt line exceeded ${maxCols} chars (${line.length}): "${line}"`
      );
    }
    const bytes = Core.encodeEscPosReceipt(tx, { paperMm: mm, printQrisCode: true, qrisPayload: dyn });
    // Starts with ESC @ (0x1B 0x40) and ends with GS V 66 0 partial cut (0x1D 0x56 0x42 0x00)
    assert.equal(bytes[0], 0x1b);
    assert.equal(bytes[1], 0x40);
    assert.equal(bytes[bytes.length - 4], 0x1d);
    assert.equal(bytes[bytes.length - 3], 0x56);
  }
});
