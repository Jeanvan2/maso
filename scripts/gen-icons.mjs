// Génère les icônes PNG de la PWA (aucune dépendance externe).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, pixel) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    raw[y * stride] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y, size);
      const o = y * stride + 1 + x * 4;
      raw[o] = r;
      raw[o + 1] = g;
      raw[o + 2] = b;
      raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

// Palette : bleu foncé, jaune doré, blanc
const NAVY_D = [8, 32, 74];
const NAVY_L = [18, 58, 120];
const GOLD = [242, 183, 5];
const GOLD_L = [255, 205, 56];
const WHITE = [255, 255, 255];

function makeIcon(size, maskable) {
  const c = size / 2;
  // Rayons du soleil + disque + "livre" stylisé sous le soleil
  const innerR = size * (maskable ? 0.13 : 0.16);
  const raysStart = size * (maskable ? 0.185 : 0.22);
  const raysEnd = size * (maskable ? 0.29 : 0.34);
  const rayCount = 12;
  const outsideR = size * (maskable ? 0.44 : 0.48); // zone du disque central
  const diskT = maskable ? 0.36 : 0.42;

  return encodePng(size, (x, y) => {
    const dx = x + 0.5 - c;
    const dy = y + 0.5 - c;
    const dist = Math.sqrt(dx * dx + dy * dy);

    // Fond : disque arrondi bleu (maskable = plein cadre)
    let bg;
    if (!maskable) {
      const cornerR = size * 0.22;
      const half = size / 2 - cornerR;
      const qx = Math.max(Math.abs(dx) - half, 0);
      const qy = Math.max(Math.abs(dy) - half, 0);
      const qd = Math.sqrt(qx * qx + qy * qy);
      if (qd > cornerR) return [0, 0, 0, 0];
      if (qd > cornerR - 1.2) return [...NAVY_D, 0];
    }
    const gradT = Math.max(0, Math.min(1, (x + y) / (2 * size)));
    bg = mix(NAVY_L, NAVY_D, gradT);

    let color = bg;
    let alpha = 255;

    // Disque de fond légèrement plus clair
    if (dist < outsideR) {
      color = mix(NAVY_L, NAVY_D, diskT * dist / outsideR);
    }

    // Rayons du soleil (losanges)
    const ang = Math.atan2(dy, dx);
    const sector = (Math.PI * 2) / rayCount;
    const a = ((ang % sector) + sector) % sector - sector / 2;
    const perp = Math.abs(Math.sin(a)) * dist;
    if (dist >= raysStart && dist <= raysEnd) {
      const rayHalfW = size * 0.022 + (raysEnd - dist) * 0.16;
      if (perp <= rayHalfW) {
        color = mix(GOLD_L, GOLD, Math.max(0, Math.min(1, (dist - raysStart) / (raysEnd - raysStart))));
      }
    }

    // Soleil doré
    if (dist < innerR) {
      const t = Math.max(0, Math.min(1, dist / innerR));
      color = mix(GOLD_L, GOLD, t);
    }

    // Anneau doré autour du soleil
    if (dist > innerR + size * 0.03 && dist < innerR + size * 0.045) {
      color = GOLD;
    }

    // Livre ouvert blanc en bas (deux pages)
    const bookBase = size * (maskable ? 0.66 : 0.64);
    const pageW = size * (maskable ? 0.2 : 0.22);
    const pageH = size * 0.15;
    const inBookX = Math.abs(dx) < pageW;
    const inBookY = y > bookBase - pageH * 0.2 && y < bookBase + pageH;
    if (inBookX && inBookY) {
      const edge = Math.abs(dx) < pageW * 0.92;
      const curve = ((y - bookBase) / pageH) * size * 0.02;
      const arch = inBookX && Math.abs(dy - curve) < pageH * 0.9;
      if (edge && arch) color = WHITE;
    }
    // Ligne de reliure bleue entre les pages
    if (Math.abs(dx) < size * 0.012 && y > bookBase - pageH * 0.15 && y < bookBase + pageH * 0.98) {
      color = NAVY_D;
    }

    return [...color, alpha];
  });
}

const outDir = path.resolve('public/icons');
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, 'icon-192.png'), makeIcon(192, false));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), makeIcon(512, false));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), makeIcon(512, true));
fs.writeFileSync(path.join(outDir, 'favicon-32.png'), makeIcon(32, false));
console.log('Icônes générées dans public/icons');
