// One-off (but reusable) tool to append a new column to
// resources/atlases/icon-atlas.png, the fixed-width sprite atlas that
// StructurePass.ts samples structure icons from (see
// src/client/render/gl/passes/StructurePass.ts — STRUCTURE_ORDER / ATLAS_COLS).
//
// Same dependency-free PNG decoder/encoder as add-airport-icon.mjs (see that
// file for the full rationale — this repo installs with
// `npm ci --ignore-scripts`, so the `canvas` package isn't usable here).
//
// Usage: node scripts/add-airplane-icon.mjs
//
// Draws a simple fuselage+wings "plus" airplane silhouette (same shape as
// resources/images/AirplaneIconWhite.svg) as the new rightmost column, white
// on transparent, matching the flat "icon on transparent" style of the
// existing 7 columns. Distinct from the Airport column's dart/arrow shape so
// the two are visually distinguishable in the build menu and on the map.

import { readFileSync, writeFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import zlib from "zlib";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const atlasPath = path.join(__dirname, "../resources/atlases/icon-atlas.png");

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

// --- CRC32 (PNG chunk checksums) ---------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

// --- PNG chunk read/write -----------------------------------------------

function readChunks(buf) {
  if (!buf.subarray(0, 8).equals(SIGNATURE)) {
    throw new Error("Not a PNG file");
  }
  const chunks = [];
  let offset = 8;
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString("ascii", offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    chunks.push({ type, data });
    offset += 8 + length + 4; // length + type + data + crc
  }
  return chunks;
}

function writeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

// --- PNG defilter (decode) / filter (encode), RGBA8 only ----------------

const BPP = 4; // bytes per pixel for RGBA8

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function defilter(raw, width, height) {
  const stride = width * BPP;
  const out = Buffer.alloc(stride * height);
  let inOff = 0;
  for (let y = 0; y < height; y++) {
    const filterType = raw[inOff];
    inOff += 1;
    const rowStart = y * stride;
    const prevRowStart = rowStart - stride;
    for (let x = 0; x < stride; x++) {
      const rawByte = raw[inOff + x];
      const a = x >= BPP ? out[rowStart + x - BPP] : 0;
      const b = y > 0 ? out[prevRowStart + x] : 0;
      const c = y > 0 && x >= BPP ? out[prevRowStart + x - BPP] : 0;
      let value;
      switch (filterType) {
        case 0:
          value = rawByte;
          break;
        case 1:
          value = rawByte + a;
          break;
        case 2:
          value = rawByte + b;
          break;
        case 3:
          value = rawByte + Math.floor((a + b) / 2);
          break;
        case 4:
          value = rawByte + paeth(a, b, c);
          break;
        default:
          throw new Error(`Unsupported PNG filter type ${filterType}`);
      }
      out[rowStart + x] = value & 0xff;
    }
    inOff += stride;
  }
  return out;
}

/** Encode raw RGBA8 pixels using filter type 0 (None) — simplest, correctness over size. */
function filterNone(pixels, width, height) {
  const stride = width * BPP;
  const out = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    out[y * (stride + 1)] = 0; // filter type: None
    pixels.copy(out, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  return out;
}

// --- Decode ---------------------------------------------------------------

function decodePng(buf) {
  const chunks = readChunks(buf);
  const ihdr = chunks.find((c) => c.type === "IHDR").data;
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const bitDepth = ihdr.readUInt8(8);
  const colorType = ihdr.readUInt8(9);
  const interlace = ihdr.readUInt8(12);
  if (bitDepth !== 8 || colorType !== 6 || interlace !== 0) {
    throw new Error(
      `Unsupported PNG format (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace}); this script only supports 8-bit RGBA, non-interlaced`,
    );
  }
  const idat = Buffer.concat(
    chunks.filter((c) => c.type === "IDAT").map((c) => c.data),
  );
  const raw = zlib.inflateSync(idat);
  const pixels = defilter(raw, width, height);
  return { width, height, pixels };
}

function encodePng(width, height, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.writeUInt8(8, 8); // bit depth
  ihdr.writeUInt8(6, 9); // color type: RGBA
  ihdr.writeUInt8(0, 10); // compression
  ihdr.writeUInt8(0, 11); // filter
  ihdr.writeUInt8(0, 12); // interlace

  const filtered = filterNone(pixels, width, height);
  const idat = zlib.deflateSync(filtered, { level: 9 });

  return Buffer.concat([
    SIGNATURE,
    writeChunk("IHDR", ihdr),
    writeChunk("IDAT", idat),
    writeChunk("IEND", Buffer.alloc(0)),
  ]);
}

// --- Polygon rasterization (airplane silhouette) -------------------------

// Same shape as resources/images/AirplaneIconWhite.svg's <polygon>, in a
// 24x24 design grid: a fuselage+wings "plus" airplane silhouette, distinct
// from the Airport column's dart/arrow shape.
const ICON_POLYGON_24 = [
  [10, 2],
  [14, 2],
  [14, 9],
  [22, 9],
  [22, 15],
  [14, 15],
  [14, 22],
  [10, 22],
  [10, 15],
  [2, 15],
  [2, 9],
  [10, 9],
];

function pointInPolygon(px, py, polygon) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    const intersects =
      yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

/** Rasterizes ICON_POLYGON_24 (white, on transparent) into a cellSize x cellSize square, with padding, 2x2 supersampled. */
function rasterizeIconCell(cellSize, padding) {
  const cell = Buffer.alloc(cellSize * cellSize * 4); // transparent by default
  const inner = cellSize - padding * 2;
  const scale = inner / 24;
  const SS = 2; // supersample factor per axis
  for (let cy = 0; cy < cellSize; cy++) {
    for (let cx = 0; cx < cellSize; cx++) {
      let coverage = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const px = (cx + (sx + 0.5) / SS - padding) / scale;
          const py = (cy + (sy + 0.5) / SS - padding) / scale;
          if (pointInPolygon(px, py, ICON_POLYGON_24)) coverage++;
        }
      }
      const alpha = Math.round((255 * coverage) / (SS * SS));
      const off = (cy * cellSize + cx) * 4;
      cell[off] = 255;
      cell[off + 1] = 255;
      cell[off + 2] = 255;
      cell[off + 3] = alpha;
    }
  }
  return cell;
}

// --- Main -----------------------------------------------------------------

const original = readFileSync(atlasPath);
const { width, height, pixels } = decodePng(original);
const EXISTING_COLS = 7; // City, Port, Factory, DefensePost, SAMLauncher, MissileSilo, Airport
const colWidth = width / EXISTING_COLS;
if (!Number.isInteger(colWidth)) {
  throw new Error(
    `Expected a ${EXISTING_COLS}-column atlas with integer column width, got width=${width}`,
  );
}

const newWidth = width + colWidth;
const newPixels = Buffer.alloc(newWidth * height * 4); // transparent by default

// Copy the existing columns row by row.
for (let y = 0; y < height; y++) {
  pixels.copy(
    newPixels,
    y * newWidth * 4,
    y * width * 4,
    y * width * 4 + width * 4,
  );
}

// Draw the new 8th column (airplane silhouette) into the new pixel buffer.
// The atlas cells are square (colWidth === height for this atlas), so the
// icon is rasterized into a colWidth x height box.
if (colWidth !== height) {
  throw new Error(
    `Expected square atlas cells (colWidth=${colWidth}, height=${height})`,
  );
}
const padding = Math.round(colWidth * 0.12);
const iconCell = rasterizeIconCell(colWidth, padding);
for (let y = 0; y < height; y++) {
  iconCell.copy(
    newPixels,
    (y * newWidth + width) * 4,
    y * colWidth * 4,
    y * colWidth * 4 + colWidth * 4,
  );
}

const encoded = encodePng(newWidth, height, newPixels);
writeFileSync(atlasPath, encoded);

console.log(
  `icon-atlas.png: ${width}x${height} (${EXISTING_COLS} cols) -> ${newWidth}x${height} (${EXISTING_COLS + 1} cols). Wrote ${encoded.length} bytes to ${atlasPath}`,
);
