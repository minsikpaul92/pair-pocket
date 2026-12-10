// Joins frames of the recorded scan into one tall image of the filled form.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

// Save frames first: ffmpeg -ss <t> -i ../media/ai-scan.mp4 -frames:v 1 <dir>/<t>.png for t in 0.5 4.6 8.0 11.5
const dir = process.argv[2] ?? '.';
const media = fileURLToPath(new URL('../media', import.meta.url));
const W = 780, TOP = 200, H = 1688;
const load = async (t) => (await sharp(`${dir}/${t}.png`).greyscale().raw().toBuffer());
// how far frame b is scrolled below frame a
const offset = (a, b) => {
  let best = [1e9, 0];
  for (let d = 100; d < H - TOP - 120; d++) {
    let sum = 0, n = 0;
    for (let y = TOP + 10; y < H - d; y += 3) for (let x = 20; x < W - 20; x += 5) { sum += Math.abs(a[(y + d) * W + x] - b[y * W + x]); n++; }
    if (sum / n < best[0]) best = [sum / n, d];
  }
  return best;
};
const [a, b, c] = [await load('4.6'), await load('8.0'), await load('11.5')];
const ab = offset(a, b), bc = offset(b, c);
console.log('offsets (error, px)', ab, bc);
const part = (t, top, height) => sharp(`${dir}/${t}.png`).extract({ left: 0, top, width: W, height }).toBuffer();
const SHEET = 136; // where the sheet starts under the dimmed app
const d1 = ab[1], d2 = bc[1], total = H - SHEET + d1 + d2;
await sharp({ create: { width: W, height: total, channels: 3, background: '#fff' } }).composite([
  { input: await part('4.6', SHEET, H - SHEET), top: 0, left: 0 },
  { input: await part('8.0', TOP, H - TOP), top: TOP - SHEET + d1, left: 0 },
  { input: await part('11.5', TOP, H - TOP), top: TOP - SHEET + d1 + d2, left: 0 },
]).webp({ quality: 82 }).toFile(`${media}/scan-filled.webp`);
await sharp(`${dir}/0.5.png`).extract({ left: 0, top: SHEET, width: W, height: H - SHEET }).webp({ quality: 80 }).toFile(`${media}/scan-empty.webp`);
console.log(W, total);
