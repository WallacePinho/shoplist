import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

type Rgba = readonly [red: number, green: number, blue: number, alpha: number];

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ICON_DIRECTORY = resolve(PROJECT_ROOT, 'public/icons');
const TEAL: Rgba = [23, 107, 84, 255];
const PAPER: Rgba = [248, 250, 249, 255];
const INK: Rgba = [32, 67, 59, 255];

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const typeBytes = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([typeBytes, data])));
  return Buffer.concat([length, typeBytes, data, checksum]);
}

function setPixel(buffer: Uint8Array, size: number, x: number, y: number, color: Rgba): void {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const offset = (y * size + x) * 4;
  buffer.set(color, offset);
}

function fillRoundedRectangle(
  buffer: Uint8Array,
  size: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
  radius: number,
  color: Rgba,
): void {
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      const nearestX = Math.max(left + radius, Math.min(x, right - radius - 1));
      const nearestY = Math.max(top + radius, Math.min(y, bottom - radius - 1));
      const dx = x - nearestX;
      const dy = y - nearestY;
      if (dx * dx + dy * dy <= radius * radius) setPixel(buffer, size, x, y, color);
    }
  }
}

function drawStroke(
  buffer: Uint8Array,
  size: number,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  width: number,
  color: Rgba,
): void {
  const steps = Math.max(Math.abs(toX - fromX), Math.abs(toY - fromY), 1);
  const radius = Math.max(1, Math.round(width / 2));
  for (let step = 0; step <= steps; step += 1) {
    const progress = step / steps;
    const centerX = Math.round(fromX + (toX - fromX) * progress);
    const centerY = Math.round(fromY + (toY - fromY) * progress);
    for (let y = centerY - radius; y <= centerY + radius; y += 1) {
      for (let x = centerX - radius; x <= centerX + radius; x += 1) {
        const dx = x - centerX;
        const dy = y - centerY;
        if (dx * dx + dy * dy <= radius * radius) setPixel(buffer, size, x, y, color);
      }
    }
  }
}

function createIcon(size: number): Buffer {
  const pixels = new Uint8Array(size * size * 4);
  for (let offset = 0; offset < pixels.length; offset += 4) pixels.set(TEAL, offset);

  const cardLeft = Math.round(size * 0.22);
  const cardTop = Math.round(size * 0.16);
  const cardRight = Math.round(size * 0.78);
  const cardBottom = Math.round(size * 0.84);
  fillRoundedRectangle(
    pixels,
    size,
    cardLeft,
    cardTop,
    cardRight,
    cardBottom,
    Math.round(size * 0.07),
    PAPER,
  );

  const stroke = Math.max(2, Math.round(size * 0.025));
  for (const row of [0.34, 0.5, 0.66]) {
    const y = Math.round(size * row);
    drawStroke(
      pixels,
      size,
      Math.round(size * 0.31),
      y,
      Math.round(size * 0.35),
      y + Math.round(size * 0.04),
      stroke,
      TEAL,
    );
    drawStroke(
      pixels,
      size,
      Math.round(size * 0.35),
      y + Math.round(size * 0.04),
      Math.round(size * 0.42),
      y - Math.round(size * 0.045),
      stroke,
      TEAL,
    );
    drawStroke(pixels, size, Math.round(size * 0.48), y, Math.round(size * 0.68), y, stroke, INK);
  }

  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    const outputOffset = y * (size * 4 + 1);
    raw[outputOffset] = 0;
    raw.set(pixels.subarray(y * size * 4, (y + 1) * size * 4), outputOffset + 1);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(ICON_DIRECTORY, { recursive: true });
for (const size of [180, 192, 512]) {
  writeFileSync(resolve(ICON_DIRECTORY, `icon-${size}.png`), createIcon(size));
}
writeFileSync(resolve(ICON_DIRECTORY, 'maskable-512.png'), createIcon(512));
