// Proves the camera calibration: the bare-floor render's alpha mask must hit the
// template diamond vertices within +-1 px. Usage: node art/check-alignment.mjs
import fs from "node:fs";
import path from "node:path";
import { PNG } from "pngjs";

const dir = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), "renders");
const cases = [
  { file: "_calib_room.png", size: 512, v: { top: [256, 256], right: [512, 384], bottom: [256, 512], left: [0, 384] } },
  { file: "_calib_plaza.png", size: 1024, v: { top: [512, 512], right: [1024, 768], bottom: [512, 1024], left: [0, 768] } },
];
let ok = true;
for (const c of cases) {
  const png = PNG.sync.read(fs.readFileSync(path.join(dir, c.file)));
  const A = (x, y) => png.data[(y * png.width + x) * 4 + 3];
  let minY = 1e9, maxY = -1, minX = 1e9, maxX = -1;
  const rowsAt = {};
  for (let y = 0; y < png.height; y++)
    for (let x = 0; x < png.width; x++)
      if (A(x, y) >= 128) {
        minY = Math.min(minY, y); maxY = Math.max(maxY, y); minX = Math.min(minX, x); maxX = Math.max(maxX, x);
        (rowsAt[y] ??= []).push(x);
      }
  const colsAt = (x) => { const ys = []; for (let y = 0; y < png.height; y++) if (A(x, y) >= 128) ys.push(y); return ys; };
  const mid = (a) => (Math.min(...a) + Math.max(...a) + 1) / 2;
  // measured vertices in pixel-edge coordinates (a pixel spans [x, x+1])
  const meas = {
    top: [mid(rowsAt[minY]), minY],
    bottom: [mid(rowsAt[maxY]), maxY + 1],
    left: [minX, mid(colsAt(minX))],
    right: [maxX + 1, mid(colsAt(maxX))],
  };
  // also: fraction of mask pixels outside the ideal diamond (+-1px band allowed)
  let outside = 0, inside = 0, missing = 0;
  const S = c.size, cx = S / 2, cy = (3 * S) / 4;
  for (let y = 0; y < png.height; y++)
    for (let x = 0; x < png.width; x++) {
      const px = x + 0.5, py = y + 0.5;
      const d = Math.abs(px - cx) / (S / 2) + Math.abs(py - cy) / (S / 4); // 1 on the diamond edge
      const on = A(x, y) >= 128;
      if (on && d > 1 + 2 / S) outside++;
      if (!on && d < 1 - 4 / S) missing++;
      if (on) inside++;
    }
  console.log(`\n${c.file} (${png.width}x${png.height})`);
  for (const k of ["top", "right", "bottom", "left"]) {
    const [ex, ey] = c.v[k], [mx, my] = meas[k];
    const dx = mx - ex, dy = my - ey;
    // vertices are sharp tips: along the tip axis +-1px, across the tip the mask spans a few px
    const pass = (k === "top" || k === "bottom") ? Math.abs(dy) <= 1 && Math.abs(dx) <= 1.5 : Math.abs(dx) <= 1 && Math.abs(dy) <= 1.5;
    ok &&= pass;
    console.log(`  ${k.padEnd(6)} expected (${ex},${ey})  measured (${mx},${my})  d=(${dx.toFixed(1)},${dy.toFixed(1)})  ${pass ? "PASS" : "FAIL"}`);
  }
  const passArea = outside === 0 && missing === 0;
  ok &&= passArea;
  console.log(`  mask px=${inside}  outside-diamond=${outside}  holes-inside=${missing}  ${passArea ? "PASS" : "FAIL"}`);
}
console.log(ok ? "\nALIGNMENT OK" : "\nALIGNMENT FAILED");
process.exit(ok ? 0 : 1);
