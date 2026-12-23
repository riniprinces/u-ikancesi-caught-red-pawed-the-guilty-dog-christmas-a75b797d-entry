// Caught Red-Pawed — the guilty dog Christmas picture.
// A dog in a slipped paper crown, bib on, sausage scarf worn like a
// trophy, one paw raised in surrender and dripping cranberry sauce,
// beside the picked-clean remains of Christmas dinner. The cat, whose
// own plate is untouched, points the paw of accusation.
// Drawn entirely in code: supersampled vector shapes on a small software
// rasteriser, Node standard library only, no image assets, no network.
// Output: one 1024x1024 PNG (default /output/entry.png; an output path
// may be passed as argv[2] or via the OUTPUT_PATH environment variable).
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { deflateSync } from "node:zlib";

const SIZE = 1024;          // final image is SIZE x SIZE
const SS = 2;               // supersampling factor for smooth edges
const IW = SIZE * SS, IH = SIZE * SS;
const pixels = new Uint8ClampedArray(IW * IH * 4);

type Col = [number, number, number];
const hex = (s: string): Col => [
  parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16),
];
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

// deterministic scatter (snow, peas, baubles) — same picture every run
let rngState = 25122026;
const rnd = () => {
  rngState = (rngState * 1664525 + 1013904223) >>> 0;
  return rngState / 4294967296;
};

function blend(ix: number, iy: number, c: Col, a: number) {
  if (ix < 0 || iy < 0 || ix >= IW || iy >= IH || a <= 0) return;
  const i = (iy * IW + ix) * 4, keep = 1 - a;
  pixels[i] = c[0] * a + pixels[i] * keep;
  pixels[i + 1] = c[1] * a + pixels[i + 1] * keep;
  pixels[i + 2] = c[2] * a + pixels[i + 2] * keep;
  pixels[i + 3] = 255;
}
// Core rasteriser: fn(x, y) in 1024-space returns coverage 0..1.
function scan(x0: number, y0: number, x1: number, y1: number, c: Col, alpha: number,
              fn: (x: number, y: number) => number) {
  const ix0 = Math.max(0, Math.floor(x0 * SS)), ix1 = Math.min(IW - 1, Math.ceil(x1 * SS));
  const iy0 = Math.max(0, Math.floor(y0 * SS)), iy1 = Math.min(IH - 1, Math.ceil(y1 * SS));
  for (let iy = iy0; iy <= iy1; iy++)
    for (let ix = ix0; ix <= ix1; ix++) {
      const cov = fn((ix + 0.5) / SS, (iy + 0.5) / SS);
      if (cov > 0) blend(ix, iy, c, alpha * Math.min(1, cov));
    }
}
const rect = (x: number, y: number, w: number, h: number, c: Col, a = 1) =>
  scan(x, y, x + w, y + h, c, a, () => 1);

function ellipse(cx: number, cy: number, rx: number, ry: number, c: Col, a = 1, rot = 0) {
  const reach = Math.max(rx, ry), cos = Math.cos(-rot), sin = Math.sin(-rot);
  scan(cx - reach, cy - reach, cx + reach, cy + reach, c, a, (x, y) => {
    const dx = x - cx, dy = y - cy;
    const u = (dx * cos - dy * sin) / rx, v = (dx * sin + dy * cos) / ry;
    return clamp01((1 - Math.sqrt(u * u + v * v)) * Math.min(rx, ry) + 0.5);
  });
}
const circle = (cx: number, cy: number, r: number, c: Col, a = 1) =>
  ellipse(cx, cy, r, r, c, a);

// Stroke along an ellipse rim. Arc angles in radians with y pointing
// down: 0 = right, PI/2 = bottom, -PI/2 = top, PI/-PI = left.
function ellipseStroke(cx: number, cy: number, rx: number, ry: number, w: number, c: Col,
                       a = 1, rot = 0, a0 = -Math.PI, a1 = Math.PI) {
  const reach = Math.max(rx, ry) + w, cos = Math.cos(-rot), sin = Math.sin(-rot);
  scan(cx - reach, cy - reach, cx + reach, cy + reach, c, a, (x, y) => {
    const dx = x - cx, dy = y - cy;
    const lx = dx * cos - dy * sin, ly = dx * sin + dy * cos;
    const u = lx / rx, v = ly / ry, q = Math.sqrt(u * u + v * v);
    const ang = Math.atan2(v, u);
    if (ang < a0 || ang > a1) return 0;
    return clamp01(w / 2 - Math.abs(q - 1) * ((rx + ry) / 2) + 0.5);
  });
}
function poly(pts: [number, number][], c: Col, a = 1) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  scan(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), c, a, (x, y) => {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
        inside = !inside;
    }
    return inside ? 1 : 0;
  });
}
function capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: Col, a = 1) {
  const dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
  scan(Math.min(x1, x2) - w, Math.min(y1, y2) - w,
       Math.max(x1, x2) + w, Math.max(y1, y2) + w, c, a, (x, y) => {
    const t = clamp01(((x - x1) * dx + (y - y1) * dy) / len2);
    return clamp01(w / 2 - Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) + 0.5);
  });
}
function bezier(p: [number, number][], w: number, c: Col, a = 1) {
  let prev: [number, number] | null = null;
  for (let i = 0; i <= 44; i++) {
    const t = i / 44, u = 1 - t;
    const pt: [number, number] = [
      u*u*u*p[0][0] + 3*u*u*t*p[1][0] + 3*u*t*t*p[2][0] + t*t*t*p[3][0],
      u*u*u*p[0][1] + 3*u*u*t*p[1][1] + 3*u*t*t*p[2][1] + t*t*t*p[3][1],
    ];
    if (prev) capsule(prev[0], prev[1], pt[0], pt[1], w, c, a);
    prev = pt;
  }
}
function glow(cx: number, cy: number, r: number, c: Col, strength: number) {
  scan(cx - r, cy - r, cx + r, cy + r, c, 1, (x, y) => {
    const d = Math.hypot(x - cx, y - cy) / r;
    return d >= 1 ? 0 : strength * (1 - d) * (1 - d);
  });
}
function shadow(cx: number, cy: number, rx: number, ry: number, a = 0.26) {
  ellipse(cx, cy, rx, ry, hex("#1a0d08"), a * 0.55);
  ellipse(cx, cy, rx * 0.72, ry * 0.72, hex("#1a0d08"), a * 0.65);
}

// ---------------- palette ----------------
const INK = hex("#2b1608"), GOLD = hex("#f2b63c"), CREAM = hex("#fff3da");
const RED = hex("#c1272d"), DRED = hex("#8e1b22");
const GREEN = hex("#1f5c3a"), LGREEN = hex("#2e7d4f");
const FUR = hex("#d99a4e"), FURD = hex("#a96a2c"), FURL = hex("#e5aa5e");
const MUZZ = hex("#f6ddae"), SAUCE = hex("#b31b34"), GRAVY = hex("#7a4a16");
const WHITE = hex("#ffffff"), BONE = hex("#fbf3df"), BONESH = hex("#c9a86f");
const BULBS = [hex("#ffd23c"), hex("#ff5a4e"), hex("#4ecb71"), hex("#4ea8ff"), hex("#ff8fd0")];
const WOOD = hex("#63361c"), WOODL = hex("#754322");

// ---------------- the room ----------------
const wallTop = hex("#3c1e2c"), wallBot = hex("#7a3b2a");
for (let iy = 0; iy < IH; iy++) {
  const t = iy / IH;
  const c: Col = [0, 1, 2].map(k => wallTop[k] + (wallBot[k] - wallTop[k]) * t) as Col;
  for (let ix = 0; ix < IW; ix++) blend(ix, iy, c, 1);
}
glow(495, 350, 600, hex("#ffb45e"), 0.34);       // candlelight halo on the culprit
rect(0, 912, 1024, 112, hex("#46220f"));         // floorboards
capsule(0, 912, 1024, 912, 6, hex("#331708"));

// snowy window, upper left
rect(44, 52, 200, 276, hex("#54301d"));
rect(58, 66, 172, 248, hex("#14273e"));
circle(192, 112, 25, hex("#f7ecd0"));
circle(182, 104, 21, hex("#14273e"));            // crescent bite
for (let i = 0; i < 95; i++)
  circle(64 + rnd() * 160, 72 + rnd() * 236, 1.5 + rnd() * 2.6, WHITE, 0.85);
capsule(144, 66, 144, 314, 9, hex("#54301d"));
capsule(58, 190, 230, 190, 9, hex("#54301d"));
rect(36, 322, 216, 18, hex("#54301d"));          // sill
ellipse(144, 324, 104, 15, hex("#e8f0f8"));      // snow drift on the sill

// garland swag with fairy lights
bezier([[252, 36], [425, 128], [620, 128], [792, 32]], 27, GREEN);
bezier([[252, 36], [425, 128], [620, 128], [792, 32]], 13, LGREEN);
for (let i = 0; i <= 16; i++) {
  const t = i / 16, u = 1 - t;
  const x = u*u*u*252 + 3*u*u*t*425 + 3*u*t*t*620 + t*t*t*792;
  const y = u*u*u*36 + 3*u*u*t*128 + 3*u*t*t*128 + t*t*t*32 + 15;
  const c = BULBS[i % BULBS.length];
  glow(x, y, 30, c, 0.5); circle(x, y, 7, c); circle(x - 2, y - 3, 2.4, WHITE, 0.9);
}
// wreath
ellipseStroke(748, 172, 52, 52, 27, GREEN);
ellipseStroke(748, 172, 52, 52, 13, LGREEN);
for (let i = 0; i < 9; i++) {
  const a = (i / 9) * Math.PI * 2;
  circle(748 + Math.cos(a) * 52, 172 + Math.sin(a) * 52, 6, RED);
}
poly([[748, 222], [720, 200], [720, 238]], RED);
poly([[748, 222], [776, 200], [776, 238]], RED);
circle(748, 222, 9, DRED);

// ---------------- leaning tree in its pot, right side ----------------
function treeTier(cx: number, topY: number, w: number, h: number, c: Col) {
  poly([[cx, topY], [cx - w / 2, topY + h], [cx - w / 4, topY + h - 18],
        [cx, topY + h + 8], [cx + w / 4, topY + h - 18], [cx + w / 2, topY + h]], c);
}
rect(924, 630, 34, 130, hex("#54301d"));                       // trunk down to the pot
poly([[896, 748], [988, 748], [968, 856], [916, 856]], RED);   // pot (table covers its left)
poly([[896, 748], [988, 748], [984, 782], [900, 782]], DRED);
treeTier(948, 398, 304, 196, hex("#17452c"));
treeTier(940, 296, 252, 186, GREEN);
treeTier(930, 198, 198, 176, hex("#256b43"));
treeTier(920, 112, 142, 156, LGREEN);
(function crookedStar(cx: number, cy: number, r: number, rot: number) {
  const pts: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const a = rot + (i / 10) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r * 0.45 : r;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  glow(cx, cy, 64, GOLD, 0.55); poly(pts, GOLD);
})(914, 94, 35, 0.55);
for (let i = 0; i < 26; i++) {
  const y = 196 + rnd() * 396, spread = 38 + (y - 196) * 0.25;
  const x = 932 - (y - 196) * 0.03 + (rnd() * 2 - 1) * spread;
  const c = BULBS[i % BULBS.length];
  glow(x, y, 22, c, 0.45); circle(x, y, 6.5, c);
}
for (let i = 0; i < 10; i++)
  circle(866 + rnd() * 148, 246 + rnd() * 336, 9, i % 2 ? RED : GOLD);

// ---------------- chair back behind the dog ----------------
rect(302, 306, 376, 430, WOOD);
rect(326, 330, 328, 386, WOODL);
circle(318, 296, 25, hex("#8a5527")); circle(662, 296, 25, hex("#8a5527"));

// ---------------- THE DOG ----------------
const DX = 490;
// torso behind the table, dark rim so he pops off the wall
ellipse(DX, 706, 222, 238, hex("#5e3a14"));
ellipse(DX, 700, 210, 228, FURD);
ellipse(DX, 692, 186, 208, FUR);
// ears flattened back
ellipse(DX - 208, 404, 78, 172, hex("#5e3a14"), 1, 0.5);
ellipse(DX + 208, 404, 78, 172, hex("#5e3a14"), 1, -0.5);
ellipse(DX - 204, 400, 72, 166, FURD, 1, 0.5);
ellipse(DX + 204, 400, 72, 166, FURD, 1, -0.5);
ellipse(DX - 196, 424, 42, 124, hex("#c98a45"), 1, 0.5);
ellipse(DX + 196, 424, 42, 124, hex("#c98a45"), 1, -0.5);
// head
ellipse(DX, 396, 218, 202, hex("#5e3a14"));
ellipse(DX, 392, 210, 194, FUR);
ellipse(DX, 328, 194, 148, FURL);
ellipse(DX - 94, 260, 64, 44, hex("#c98a45"), 0.8, -0.4);
// muzzle and nose
ellipse(DX, 494, 130, 94, MUZZ);
ellipse(DX, 450, 98, 58, hex("#fbeccb"));
ellipse(DX, 442, 47, 33, hex("#33231c"));
ellipse(DX - 15, 431, 15, 9, WHITE, 0.55, -0.4);
// cranberry evidence splattered over the muzzle
for (const [sx, sy, rx, ry, rot] of [
  [DX - 86, 506, 30, 19, 0.5], [DX - 58, 528, 17, 11, 0.2],
  [DX + 90, 514, 26, 17, -0.4], [DX + 64, 534, 14, 10, -0.2],
  [DX - 118, 468, 10, 10, 0], [DX + 124, 476, 9, 9, 0], [DX - 34, 556, 20, 12, 0.3],
] as const) ellipse(sx, sy, rx, ry, SAUCE, 0.94, rot);
ellipse(DX + 8, 568, 46, 21, SAUCE, 0.96);        // sauce beard
capsule(DX + 34, 566, DX + 38, 612, 13, SAUCE);
circle(DX + 38, 619, 10, SAUCE);                  // drip in mid-fall
ellipse(DX - 44, 542, 24, 13, GRAVY, 0.75, 0.3);
// tight wobbly mouth
bezier([[DX - 70, 538], [DX - 34, 522], [DX + 2, 552], [DX + 38, 536]], 8, INK);
bezier([[DX + 38, 536], [DX + 56, 527], [DX + 68, 540], [DX + 82, 531]], 8, INK);
// sausage still dangling from the mouth corner
capsule(DX + 82, 534, DX + 124, 596, 34, hex("#a8542e"));
capsule(DX + 90, 542, DX + 122, 590, 12, hex("#c97543"));
ellipseStroke(DX + 100, 562, 19, 19, 5, hex("#8e4423"), 0.8, 0.9, 0.4, 2.6);
circle(DX + 126, 600, 16, hex("#8e4423"));
// enormous eyes, pupils slid sideways toward the witness
function guiltyEye(cx: number, cy: number) {
  ellipse(cx, cy, 57, 65, WHITE);
  ellipseStroke(cx, cy, 57, 65, 7, INK, 0.85);
  circle(cx - 25, cy + 9, 24, hex("#241408"));
  circle(cx - 33, cy - 1, 8, WHITE);
  circle(cx - 15, cy + 21, 4.5, WHITE, 0.9);
  // heavy upper lid (top arc: angles -PI..0)
  ellipseStroke(cx, cy - 7, 59, 63, 11, FURD, 1, 0, -Math.PI * 0.94, -Math.PI * 0.06);
}
guiltyEye(DX - 97, 358); guiltyEye(DX + 97, 358);
// brows raised to the crown: who, me?
bezier([[DX - 160, 272], [DX - 124, 238], [DX - 74, 234], [DX - 40, 258]], 14, hex("#7a4a16"));
bezier([[DX + 40, 258], [DX + 74, 234], [DX + 124, 238], [DX + 160, 272]], 14, hex("#7a4a16"));
// sweat drops
for (const [sx, sy, r] of [[DX - 242, 302, 15], [DX - 266, 370, 11], [DX + 244, 288, 13]] as const) {
  poly([[sx, sy - r * 1.7], [sx - r * 0.75, sy + r * 0.5], [sx + r * 0.75, sy + r * 0.5]],
       hex("#7fd4f2"));
  circle(sx, sy + r * 0.45, r * 0.78, hex("#7fd4f2"));
  circle(sx - r * 0.3, sy + r * 0.2, r * 0.26, WHITE, 0.9);
}
// paper crown slipped crooked over one ear
(function slippedCrown() {
  const bx = DX - 120, by = 214, tilt = -0.34;
  const local: [number, number][] = [
    [-98, 0], [-98, -86], [-59, -35], [-30, -104], [0, -41],
    [30, -110], [59, -37], [96, -90], [96, 0],
  ];
  const pts = local.map(([lx, ly]): [number, number] => [
    bx + lx * Math.cos(tilt) - ly * Math.sin(tilt),
    by + lx * Math.sin(tilt) + ly * Math.cos(tilt),
  ]);
  poly(pts, GOLD);
  poly([pts[0], pts[8], [pts[8][0], pts[8][1] - 27], [pts[0][0], pts[0][1] - 27]],
       hex("#d99426"));
  circle(bx - 42, by - 68, 10, RED);
  circle(bx + 36, by - 80, 10, hex("#2a6f8e"));
  circle(bx - 2, by - 36, 9, GREEN);
})();
// fairy lights tangled round the far ear
bezier([[DX + 158, 252], [DX + 238, 316], [DX + 244, 436], [DX + 188, 516]], 5, hex("#20301f"));
for (let i = 0; i < 6; i++) {
  const t = i / 5;
  const x = DX + 176 + Math.sin(t * 4.6) * 52 + t * 22, y = 276 + t * 222;
  const c = BULBS[(i + 2) % BULBS.length];
  glow(x, y, 32, c, 0.6); circle(x, y, 9, c); circle(x - 3, y - 3, 3, WHITE, 0.9);
}
// napkin bib down the chest, already stained
poly([[DX - 138, 606], [DX + 138, 606], [DX + 92, 806], [DX - 92, 806]], hex("#d9c49c"));
poly([[DX - 128, 612], [DX + 128, 612], [DX + 84, 798], [DX - 84, 798]], CREAM);
capsule(DX - 128, 616, DX + 128, 616, 10, RED);
ellipse(DX - 46, 706, 32, 21, SAUCE, 0.85, 0.4);
ellipse(DX + 48, 752, 23, 15, GRAVY, 0.8, -0.3);
circle(DX + 10, 666, 11, SAUCE, 0.85);
circle(DX - 78, 760, 9, SAUCE, 0.8);
// sausage-link scarf over the bib, worn like a trophy
for (let i = 0; i < 7; i++) {
  const a = Math.PI * (0.1 + (i / 6) * 0.8);
  const x = DX + Math.cos(a) * 176, y = 588 + Math.sin(a) * 66;
  ellipse(x, y, 42, 25, hex("#a8542e"), 1, a + Math.PI / 2.4);
  ellipse(x - 9, y - 8, 21, 9, hex("#c97543"), 0.9, a + Math.PI / 2.4);
}
// raised paw of surrender, dripping cranberry — literally red-pawed
capsule(DX + 168, 646, DX + 288, 472, 88, FURD);
capsule(DX + 172, 640, DX + 288, 470, 76, FUR);
ellipse(DX + 302, 426, 64, 76, FUR, 1, -0.25);
ellipse(DX + 302, 441, 41, 47, SAUCE, 0.96, -0.25);
for (let i = 0; i < 4; i++) {
  const tx = DX + 254 + i * 33, ty = 358 - Math.abs(i - 1.5) * 10;
  ellipse(tx, ty, 17, 25, FUR, 1, (i - 1.5) * 0.22);
  ellipse(tx, ty + 5, 11, 15, SAUCE, 0.96, (i - 1.5) * 0.22);
}
capsule(DX + 284, 496, DX + 282, 560, 12, SAUCE); circle(DX + 282, 568, 10, SAUCE);
capsule(DX + 326, 490, DX + 330, 538, 10, SAUCE); circle(DX + 330, 546, 8, SAUCE);
circle(DX + 302, 600, 7, SAUCE); circle(DX + 270, 616, 5.5, SAUCE);
// the other arm reaches down to the table (its paw lands on the cloth,
// drawn later over the platter rim so the fork stays visible)
capsule(DX - 186, 664, DX - 168, 806, 86, FURD);
capsule(DX - 188, 660, DX - 170, 802, 74, FUR);

// ---------------- table ----------------
poly([[66, 1010], [148, 744], [876, 744], [958, 1010]], hex("#f7ecd4"));
poly([[148, 744], [876, 744], [904, 828], [120, 828]], hex("#fff8e8"));
poly([[66, 1010], [120, 828], [904, 828], [958, 1010]], hex("#eeddbe"));
poly([[430, 744], [594, 744], [614, 1010], [410, 1010]], RED);   // runner
poly([[430, 744], [594, 744], [602, 828], [422, 828]], hex("#d63a3a"));
for (let i = 0; i < 7; i++)
  capsule(148 + i * 122, 1010, 166 + i * 116, 842, 5, hex("#d9c49c"), 0.55);
for (const [hx, hy] of [[468, 774], [558, 956], [450, 976]] as const) {
  ellipse(hx - 14, hy, 20, 9, GREEN, 1, -0.6);
  ellipse(hx + 14, hy, 20, 9, LGREEN, 1, 0.6);
  circle(hx, hy - 4, 7, RED); circle(hx + 9, hy + 5, 6, RED);
}

// ---------------- the wreckage on the table ----------------
// vast empty platter with a picked-clean turkey skeleton
shadow(512, 888, 254, 46, 0.3);
ellipse(512, 868, 250, 75, hex("#aeb9c4"));
ellipse(512, 859, 250, 75, hex("#e8edf2"));
ellipse(512, 859, 210, 57, hex("#c3ccd9"));
ellipse(512, 861, 196, 50, hex("#e9d3a8"), 0.6);                 // grease sheen
ellipse(466, 852, 58, 15, SAUCE, 0.45);
ellipse(584, 870, 42, 11, SAUCE, 0.4);
// carcass mound, then rib arcs over it (top arcs: angles -PI..0)
ellipse(508, 850, 132, 42, hex("#d9b98a"));
ellipse(508, 844, 122, 38, hex("#e8cda0"));
for (let i = 0; i < 6; i++) {
  const cx = 438 + i * 28, rx = 42 - i * 2.5, ry = 58 - i * 4;
  ellipseStroke(cx, 852, rx, ry, 14, BONESH, 1, 0, -Math.PI * 0.97, -Math.PI * 0.03);
  ellipseStroke(cx, 852, rx, ry, 8, BONE, 1, 0, -Math.PI * 0.97, -Math.PI * 0.03);
}
capsule(400, 850, 618, 850, 16, BONESH);                          // spine
capsule(400, 848, 618, 848, 10, BONE);
circle(624, 848, 13, BONE); circle(624, 848, 13, BONESH, 0.35);  // neck knob
function drumstick(x: number, y: number, rot: number, s: number) {
  const dx = Math.cos(rot), dy = Math.sin(rot);
  capsule(x, y, x + dx * 76 * s, y + dy * 76 * s, 15 * s, BONESH);
  capsule(x, y, x + dx * 76 * s, y + dy * 76 * s, 10 * s, BONE);
  circle(x + dx * 82 * s - dy * 11 * s, y + dy * 82 * s + dx * 11 * s, 15 * s, BONE);
  circle(x + dx * 82 * s + dy * 11 * s, y + dy * 82 * s - dx * 11 * s, 15 * s, BONE);
  ellipse(x + dx * 10 * s, y + dy * 10 * s, 14 * s, 9 * s, hex("#b5763a"), 1, rot);
}
drumstick(606, 820, -0.55, 0.95);
drumstick(396, 888, 2.75, 0.8);
// overturned gravy boat flooding the cloth
shadow(774, 846, 94, 24, 0.25);
bezier([[706, 800], [650, 816], [622, 844], [584, 852]], 27, GRAVY);
ellipse(610, 854, 68, 17, GRAVY);
ellipse(556, 864, 34, 11, hex("#8a5a20"));
ellipse(758, 814, 78, 37, hex("#aeb9c4"), 1, 0.5);
ellipse(758, 807, 78, 37, hex("#f7fafc"), 1, 0.5);
ellipse(710, 784, 36, 21, hex("#c3ccd9"), 1, 0.5);               // spout lip
ellipseStroke(818, 840, 25, 19, 9, hex("#c3ccd9"), 1, 0.5);      // handle
ellipse(748, 800, 44, 18, GRAVY, 0.85, 0.5);                     // gravy still inside
// fork paw planted on the cloth at the platter's front-left rim,
// fork still gripped, frozen the moment the lights came on
shadow(336, 900, 72, 17, 0.3);
capsule(322, 806, 332, 868, 78, FURD);
capsule(324, 802, 334, 864, 66, FUR);
capsule(344, 862, 438, 900, 13, hex("#8d99ae"));                  // fork handle
capsule(344, 860, 438, 898, 8, hex("#c8ccd4"));
for (let i = 0; i < 4; i++)
  capsule(432 + i * 4, 884 + i * 11, 478 + i * 4, 892 + i * 11, 7, hex("#dfe3ea")); // tines
ellipse(338, 872, 58, 44, FUR, 1, 0.3);                          // paw over the handle
for (let i = 0; i < 3; i++)
  ellipse(306 + i * 31, 852, 13, 19, FURD, 0.55, 0.3);           // toe separations
circle(368, 894, 12, SAUCE, 0.9);                                // sauce on this paw too
// toppled candle, front-left corner, flame guttering sideways
ellipse(212, 934, 66, 14, hex("#f3e2c2"), 0.9);                  // wax pool
capsule(168, 922, 258, 904, 31, hex("#e8d3ac"));
capsule(168, 918, 258, 900, 24, hex("#fbf0d4"));
ellipse(166, 919, 16, 15, hex("#e2c491"));
glow(150, 908, 52, hex("#ffb45e"), 0.65);
ellipse(148, 908, 21, 11, hex("#ff9a2e"), 1, 0.45);
ellipse(144, 906, 11, 6, hex("#ffd23c"), 1, 0.45);
// spilled wine glass at the table's right edge
ellipse(852, 800, 58, 14, hex("#7e1f3a"), 0.9);                  // wine puddle
capsule(882, 786, 914, 766, 9, hex("#aeb9c4"));                  // stem
ellipse(916, 764, 17, 10, hex("#dfe9f2"), 0.8, 0.6);             // foot
ellipse(868, 792, 34, 20, hex("#dfe9f2"), 0.8, 0.6);             // bowl on its side
ellipseStroke(868, 792, 34, 20, 5, hex("#8d99ae"), 0.95, 0.6);
ellipse(862, 796, 22, 11, hex("#7e1f3a"), 0.75, 0.6);            // dregs
// peas absolutely everywhere
for (let i = 0; i < 48; i++) {
  const x = 176 + rnd() * 688, y = 772 + rnd() * 202;
  circle(x, y + 3, 7.5, hex("#1a0d08"), 0.16);
  circle(x, y, 7.5, i % 3 ? hex("#4ea843") : hex("#6cc24e"));
  circle(x - 2.5, y - 2.5, 2.4, WHITE, 0.65);
}
// sauce paw prints marching across the cloth toward the culprit
function pawPrint(x: number, y: number, s: number, rot: number, a: number) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const put = (lx: number, ly: number, rx: number, ry: number) =>
    ellipse(x + lx * cos - ly * sin, y + lx * sin + ly * cos, rx, ry, SAUCE, a, rot);
  put(0, 8 * s, 17 * s, 13 * s);
  put(-19 * s, -8 * s, 7 * s, 10 * s); put(-7 * s, -15 * s, 7 * s, 10 * s);
  put(6 * s, -15 * s, 7 * s, 10 * s);  put(18 * s, -8 * s, 7 * s, 10 * s);
}
pawPrint(300, 962, 1.1, 0.5, 0.95);
pawPrint(392, 916, 1.0, 0.35, 0.9);
pawPrint(648, 952, 1.05, -0.4, 0.9);
pawPrint(726, 914, 0.9, -0.3, 0.8);

// ---------------- the cat: dressed properly, deeply unimpressed ----------------
const CX = 158;
rect(CX - 76, 542, 22, 300, WOOD); rect(CX + 56, 542, 22, 300, WOOD);
rect(CX - 76, 542, 154, 26, WOODL); rect(CX - 76, 614, 154, 20, WOODL);
circle(CX - 65, 534, 17, hex("#8a5527")); circle(CX + 67, 534, 17, hex("#8a5527"));
ellipse(CX, 738, 74, 106, hex("#7c8a9f"));
ellipse(CX, 754, 49, 79, hex("#c3ccd9"));
ellipse(CX - 47, 828, 35, 20, hex("#7c8a9f"));
ellipse(CX + 47, 828, 35, 20, hex("#7c8a9f"));
for (let i = 0; i < 3; i++)
  capsule(CX - 60, 702 + i * 34, CX - 32, 708 + i * 34, 9, hex("#5d6a7d"));
bezier([[CX + 64, 822], [CX + 130, 828], [CX + 142, 754], [CX + 114, 714]], 26, hex("#7c8a9f"));
bezier([[CX + 114, 714], [CX + 106, 692], [CX + 118, 674], [CX + 132, 664]], 22, hex("#5d6a7d"));
poly([[CX - 58, 598], [CX - 80, 528], [CX - 18, 564]], hex("#7c8a9f"));
poly([[CX + 58, 598], [CX + 82, 530], [CX + 18, 564]], hex("#7c8a9f"));
poly([[CX - 52, 586], [CX - 65, 544], [CX - 28, 566]], hex("#e8a7b8"));
poly([[CX + 52, 586], [CX + 67, 546], [CX + 28, 566]], hex("#e8a7b8"));
circle(CX, 620, 67, hex("#93a2b8"));
ellipse(CX, 650, 41, 31, hex("#dde4ee"));
for (const ex of [CX - 27, CX + 27]) {                            // judging eyes
  ellipse(ex, 614, 15, 17, WHITE);
  ellipse(ex + 6, 616, 6, 12, hex("#1c2733"));
  capsule(ex - 17, 602, ex + 17, 608, 11, hex("#7c8a9f"));        // heavy lid
  capsule(ex - 17, 594, ex + 15, 602, 7, hex("#46536a"));         // brow of disgust
}
poly([[CX - 7, 642], [CX + 7, 642], [CX, 651]], hex("#d97b93"));
ellipse(CX, 666, 13, 10, hex("#5d2430"));                         // scandalised O
for (const s of [-1, 1]) for (let i = 0; i < 3; i++)
  capsule(CX + s * 30, 642 + i * 8, CX + s * 88, 634 + i * 13, 3.5, WHITE, 0.85);
poly([[CX, 694], [CX - 35, 678], [CX - 35, 710]], RED);           // bow tie, correct
poly([[CX, 694], [CX + 35, 678], [CX + 35, 710]], RED);
circle(CX, 694, 10, DRED);
// the accusing paw, one toe extended at the culprit
capsule(CX + 50, 720, CX + 142, 674, 38, hex("#7c8a9f"));
capsule(CX + 50, 716, CX + 142, 672, 30, hex("#93a2b8"));
circle(CX + 152, 670, 27, hex("#93a2b8"));
capsule(CX + 166, 662, CX + 200, 652, 15, hex("#93a2b8"));        // pointing toe
circle(CX + 201, 652, 8.5, hex("#e8a7b8"));
circle(CX + 148, 679, 11, hex("#e8a7b8"));                        // pink pad
// its own plate: one neat slice, untouched, pointedly
shadow(272, 858, 76, 18, 0.25);
ellipse(272, 848, 74, 24, hex("#dfe3ea"));
ellipse(272, 844, 56, 17, hex("#c3ccd9"));
ellipse(272, 838, 41, 15, hex("#b5763a"));
ellipse(256, 832, 16, 8, hex("#c98a45"));
circle(296, 840, 8, hex("#4ea843")); circle(310, 844, 8, hex("#4ea843"));
circle(244, 844, 8, hex("#6cc24e"));

// ---------------- "NOT ME" tent card ----------------
(function notMeSign() {
  poly([[792, 992], [944, 992], [930, 902], [806, 902]], hex("#c9b183"));
  poly([[800, 986], [936, 986], [924, 908], [812, 908]], CREAM);
  const glyphs: Record<string, string[]> = {
    N: ["#..#", "##.#", "#.##", "#..#", "#..#"],
    O: [".#.", "#.#", "#.#", "#.#", ".#."],
    T: ["###", ".#.", ".#.", ".#.", ".#."],
    M: ["#...#", "##.##", "#.#.#", "#...#", "#...#"],
    E: ["###", "#..", "##.", "#..", "###"],
    " ": ["...", "...", "...", "...", "..."],
  };
  const word = "NOT ME", px = 7;
  let total = 0;
  for (const ch of word) total += glyphs[ch][0].length * px + px;
  let x = 868 - total / 2;
  for (const ch of word) {
    glyphs[ch].forEach((row, ry) => [...row].forEach((cell, rx) => {
      if (cell === "#") rect(x + rx * px, 918 + ry * px, px - 1.2, px - 1.2, INK);
    }));
    x += glyphs[ch][0].length * px + px;
  }
  pawPrint(868, 970, 0.44, 0, 0.95);
})();

// gentle vignette to hold the centre
scan(0, 0, SIZE, SIZE, hex("#140806"), 1, (x, y) => {
  const d = Math.hypot(x - 512, y - 492) / 760;
  return d < 0.62 ? 0 : Math.min(0.42, (d - 0.62) * 0.85);
});

// ---------------- downsample + PNG encode ----------------
const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
for (let y = 0; y < SIZE; y++) {
  const rowStart = y * (1 + SIZE * 4);
  raw[rowStart] = 0; // filter: none
  for (let x = 0; x < SIZE; x++) {
    const o = rowStart + 1 + x * 4;
    for (let ch = 0; ch < 4; ch++) {
      let sum = 0;
      for (let dy = 0; dy < SS; dy++)
        for (let dx = 0; dx < SS; dx++)
          sum += pixels[((y * SS + dy) * IW + x * SS + dx) * 4 + ch];
      raw[o + ch] = Math.round(sum / (SS * SS));
    }
  }
}
const crcTable = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  let crc = -1;
  for (const b of body) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
  const tail = Buffer.alloc(4); tail.writeUInt32BE((crc ^ -1) >>> 0);
  return Buffer.concat([len, body, tail]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4);
ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const out = process.argv[2] || process.env.OUTPUT_PATH || "/output/entry.png";
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, png);
console.log(`wrote ${out} (${png.length} bytes, ${SIZE}x${SIZE})`);
