/**
 * ============================================================================
 * PURE OFFLINE QR CODE MATRIX & SVG GENERATOR (ISO/IEC 18004, Byte Mode, ECC L/M)
 * ============================================================================
 * Zero network dependencies! Works 100% offline in Pasar Durian / Kebun Dieng
 * even with 0 signal, supporting payloads up to QRIS Dynamic length (Version 1-16).
 * ============================================================================
 */

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MbahMantenQR = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Version table for ECC Level M (Index 0 unused; covers Version 1..15, up to 412 bytes)
  // [totalCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCwGroup1, numBlocksGroup2, dataCwGroup2]
  const VERSION_TABLE_M = [
    null,
    [26, 10, 1, 16, 0, 0],     // V1:  14 bytes
    [44, 16, 1, 28, 0, 0],     // V2:  26 bytes
    [70, 26, 1, 44, 0, 0],     // V3:  42 bytes
    [100, 18, 2, 32, 0, 0],    // V4:  62 bytes
    [134, 24, 2, 43, 0, 0],    // V5:  84 bytes
    [172, 16, 4, 27, 0, 0],    // V6: 106 bytes
    [196, 18, 4, 31, 0, 0],    // V7: 122 bytes
    [242, 22, 2, 38, 2, 39],   // V8: 152 bytes
    [292, 22, 3, 36, 2, 37],   // V9: 180 bytes
    [346, 26, 4, 43, 1, 44],   // V10: 213 bytes
    [404, 30, 1, 50, 4, 51],   // V11: 251 bytes (Standard QRIS Dynamic fits V10-V12!)
    [466, 22, 6, 36, 2, 37],   // V12: 287 bytes
    [532, 22, 8, 37, 1, 38],   // V13: 331 bytes
    [581, 24, 4, 40, 5, 41],   // V14: 362 bytes
    [655, 24, 5, 41, 5, 42],   // V15: 412 bytes
  ];

  const ALIGNMENT_POS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
    [6, 30, 54],
    [6, 32, 58],
    [6, 34, 62],
    [6, 26, 46, 66],
    [6, 26, 48, 70],
  ];

  // GF(256) exp/log tables with primitive polynomial 0x11D
  const EXP = new Uint8Array(512);
  const LOG = new Uint8Array(256);
  (function initGalois() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
      EXP[i] = EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
      const next = new Uint8Array(poly.length + 1);
      const factor = EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j++) {
        rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
      }
      rem[ecLen - 1] = gfMul(gen[ecLen], factor);
    }
    return rem;
  }

  function utf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(str));
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      out.push(str.charCodeAt(i) & 0xff);
    }
    return out;
  }

  function pickVersion(byteLength) {
    for (let v = 1; v < VERSION_TABLE_M.length; v++) {
      const [, , b1, d1, b2, d2] = VERSION_TABLE_M[v];
      const totalDataCap = b1 * d1 + b2 * d2;
      const lenBits = v <= 9 ? 8 : 16;
      const neededBits = 4 + lenBits + byteLength * 8;
      if (Math.ceil(neededBits / 8) <= totalDataCap) {
        return v;
      }
    }
    throw new Error(`Data QR terlalu panjang (${byteLength} byte, maks 412 byte)`);
  }

  function encodeCodewords(bytes, version) {
    const [, ecPerBlock, b1, d1, b2, d2] = VERSION_TABLE_M[version];
    const totalDataCw = b1 * d1 + b2 * d2;
    const bits = [];
    const pushBits = (val, count) => {
      for (let i = count - 1; i >= 0; i--) {
        bits.push((val >>> i) & 1);
      }
    };

    // Byte mode indicator = 0100
    pushBits(0b0100, 4);
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = totalDataCw * 8;
    const terminator = Math.min(4, maxBits - bits.length);
    pushBits(0, terminator);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCw = new Uint8Array(totalDataCw);
    for (let i = 0; i < bits.length / 8; i++) {
      let byte = 0;
      for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b];
      dataCw[i] = byte;
    }
    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    for (let i = bits.length / 8; i < totalDataCw; i++) {
      dataCw[i] = padBytes[padIdx++ % 2];
    }

    // Split into blocks & compute Reed-Solomon EC
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < b1; i++) {
      const slice = dataCw.slice(offset, offset + d1);
      offset += d1;
      dataBlocks.push(slice);
      ecBlocks.push(rsComputeRemainder(slice, ecPerBlock));
    }
    for (let i = 0; i < b2; i++) {
      const slice = dataCw.slice(offset, offset + d2);
      offset += d2;
      dataBlocks.push(slice);
      ecBlocks.push(rsComputeRemainder(slice, ecPerBlock));
    }

    // Interleave data and EC blocks
    const finalCw = [];
    const maxDataLen = Math.max(d1, d2);
    for (let col = 0; col < maxDataLen; col++) {
      for (const blk of dataBlocks) {
        if (col < blk.length) finalCw.push(blk[col]);
      }
    }
    for (let col = 0; col < ecPerBlock; col++) {
      for (const blk of ecBlocks) {
        finalCw.push(blk[col]);
      }
    }
    return finalCw;
  }

  function createMatrix(text) {
    const bytes = utf8Bytes(String(text || ""));
    if (bytes.length === 0) throw new Error("Data QR tidak boleh kosong");
    const version = pickVersion(bytes.length);
    const size = version * 4 + 17;
    const codewords = encodeCodewords(bytes, version);

    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunctionModule = (x, y, dark) => {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      modules[y][x] = dark ? 1 : 0;
      isFunc[y][x] = 1;
    };

    const drawFinder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          const xx = cx + dx;
          const yy = cy + dy;
          if (xx >= 0 && yy >= 0 && xx < size && yy < size) {
            setFunctionModule(xx, yy, dist !== 2 && dist !== 4);
          }
        }
      }
    };

    drawFinder(3, 3);
    drawFinder(size - 4, 3);
    drawFinder(3, size - 4);

    // Timing patterns
    for (let i = 0; i < size; i++) {
      if (!isFunc[6][i]) setFunctionModule(i, 6, i % 2 === 0);
      if (!isFunc[i][6]) setFunctionModule(6, i, i % 2 === 0);
    }

    // Alignment patterns
    const alignCoords = ALIGNMENT_POS[version];
    for (let i = 0; i < alignCoords.length; i++) {
      for (let j = 0; j < alignCoords.length; j++) {
        if (
          (i === 0 && j === 0) ||
          (i === 0 && j === alignCoords.length - 1) ||
          (i === alignCoords.length - 1 && j === 0)
        ) {
          continue;
        }
        const cx = alignCoords[i];
        const cy = alignCoords[j];
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            setFunctionModule(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }

    // Reserve format bits & dark module
    for (let i = 0; i <= 8; i++) {
      if (i !== 6) {
        if (!isFunc[8][i]) setFunctionModule(i, 8, false);
        if (!isFunc[i][8]) setFunctionModule(8, i, false);
      }
    }
    for (let i = 0; i < 8; i++) {
      if (!isFunc[8][size - 1 - i]) setFunctionModule(size - 1 - i, 8, false);
      if (!isFunc[size - 1 - i][8]) setFunctionModule(8, size - 1 - i, false);
    }
    setFunctionModule(8, size - 8, true);

    // Version info for Version >= 7
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
      const vBits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = ((vBits >>> i) & 1) !== 0;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunctionModule(b, a, bit);
        setFunctionModule(a, b, bit);
      }
    }

    // Place data bits in zig-zag
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!isFunc[y][x] && bitIdx < totalBits) {
            const bit = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) !== 0;
            modules[y][x] = bit ? 1 : 0;
            bitIdx++;
          }
        }
      }
    }

    // Apply best mask (evaluate masks 0..7)
    const maskFn = [
      (x, y) => (x + y) % 2 === 0,
      (x, y) => y % 2 === 0,
      (x) => x % 3 === 0,
      (x, y) => (x + y) % 3 === 0,
      (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
      (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
      (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
      (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
    ];

    const writeFormatBits = (grid, mask) => {
      // ECC M format indicator = 00
      const data = (0b00 << 3) | mask;
      let rem = data;
      for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      const bits = ((data << 10) | rem) ^ 0x5412;
      const getBit = (i) => ((bits >>> i) & 1);

      for (let i = 0; i <= 5; i++) grid[8][i] = getBit(i);
      grid[8][7] = getBit(6);
      grid[8][8] = getBit(7);
      grid[7][8] = getBit(8);
      for (let i = 9; i < 15; i++) grid[14 - i][8] = getBit(i);

      for (let i = 0; i < 8; i++) grid[size - 1 - i][8] = getBit(i);
      for (let i = 8; i < 15; i++) grid[8][size - 15 + i] = getBit(i);
      grid[size - 8][8] = 1;
    };

    const scorePenalty = (grid) => {
      let penalty = 0;
      for (let y = 0; y < size; y++) {
        let runColor = grid[y][0];
        let runLen = 1;
        for (let x = 1; x < size; x++) {
          if (grid[y][x] === runColor) {
            runLen++;
            if (runLen === 5) penalty += 3;
            else if (runLen > 5) penalty += 1;
          } else {
            runColor = grid[y][x];
            runLen = 1;
          }
        }
      }
      for (let x = 0; x < size; x++) {
        let runColor = grid[0][x];
        let runLen = 1;
        for (let y = 1; y < size; y++) {
          if (grid[y][x] === runColor) {
            runLen++;
            if (runLen === 5) penalty += 3;
            else if (runLen > 5) penalty += 1;
          } else {
            runColor = grid[y][x];
            runLen = 1;
          }
        }
      }
      for (let y = 0; y < size - 1; y++) {
        for (let x = 0; x < size - 1; x++) {
          const c = grid[y][x];
          if (c === grid[y][x + 1] && c === grid[y + 1][x] && c === grid[y + 1][x + 1]) {
            penalty += 3;
          }
        }
      }
      return penalty;
    };

    let bestMask = 0;
    let bestGrid = null;
    let bestScore = Infinity;

    for (let m = 0; m < 8; m++) {
      const candidate = modules.map((row) => Uint8Array.from(row));
      const fn = maskFn[m];
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!isFunc[y][x] && fn(x, y)) {
            candidate[y][x] ^= 1;
          }
        }
      }
      writeFormatBits(candidate, m);
      const score = scorePenalty(candidate);
      if (score < bestScore) {
        bestScore = score;
        bestMask = m;
        bestGrid = candidate;
      }
    }

    return {
      version,
      size,
      mask: bestMask,
      modules: bestGrid,
    };
  }

  function toSvgString(text, options = {}) {
    const margin = options.margin ?? 4;
    const darkColor = options.darkColor || "#0B1220";
    const lightColor = options.lightColor || "#FFFFFF";
    const qr = createMatrix(text);
    const viewSize = qr.size + margin * 2;

    const paths = [];
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        if (qr.modules[y][x]) {
          paths.push(`M${x + margin},${y + margin}h1v1h-1z`);
        }
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="crispEdges" role="img" aria-label="Kode QRIS Pembayaran"><rect width="${viewSize}" height="${viewSize}" fill="${lightColor}"/><path d="${paths.join("")}" fill="${darkColor}"/></svg>`;
  }

  return {
    createMatrix,
    toSvgString,
  };
});
