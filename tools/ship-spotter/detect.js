// ship-spotter: the maths around the model (tiles, decoding, merging). Classic script, no DOM, so Node tests can load it.
(function (root) {
  "use strict";
  const SIZE = 800;                 // the model's input: images are stretched to 800 x 800 (as in training)
  const TILE = 930, OVERLAP = 150;  // ShipRSImageNet's xView images were cut into 930 px tiles with 150 px overlap

  // Tiles covering a W x H image. Small images are one tile (the whole image).
  function tiles(W, H) {
    if (W <= TILE * 1.2 && H <= TILE * 1.2) return [{ x: 0, y: 0, w: W, h: H }];
    const step = TILE - OVERLAP, xs = [], ys = [];
    for (let x = 0; ; x += step) { if (x + TILE >= W) { xs.push(Math.max(0, W - TILE)); break; } xs.push(x); }
    for (let y = 0; ; y += step) { if (y + TILE >= H) { ys.push(Math.max(0, H - TILE)); break; } ys.push(y); }
    const out = [];
    for (const y of ys) for (const x of xs) out.push({ x, y, w: Math.min(TILE, W), h: Math.min(TILE, H) });
    return out;
  }

  // RGBA pixels of an 800 x 800 canvas -> Float32 NCHW, values 0..1 (rescale 1/255, no normalisation)
  function toTensorData(rgba) {
    const n = SIZE * SIZE, d = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) { d[i] = rgba[i * 4] / 255; d[n + i] = rgba[i * 4 + 1] / 255; d[2 * n + i] = rgba[i * 4 + 2] / 255; }
    return d;
  }

  const sig = (x) => 1 / (1 + Math.exp(-x));
  // logits [Q*C], boxes [Q*4] (cx, cy, w, h as fractions) -> one detection per query above the threshold,
  // with its top three classes, in the original image's pixels (offset by the tile).
  function decode(logits, boxes, Q, C, tile, threshold) {
    const out = [];
    for (let q = 0; q < Q; q++) {
      const s = []; for (let c = 0; c < C; c++) s.push([sig(logits[q * C + c]), c]);
      s.sort((a, b) => b[0] - a[0]);
      if (s[0][0] < threshold) continue;
      const [cx, cy, w, h] = [boxes[q * 4], boxes[q * 4 + 1], boxes[q * 4 + 2], boxes[q * 4 + 3]];
      out.push({ x1: tile.x + (cx - w / 2) * tile.w, y1: tile.y + (cy - h / 2) * tile.h, x2: tile.x + (cx + w / 2) * tile.w, y2: tile.y + (cy + h / 2) * tile.h,
        score: s[0][0], top: s.slice(0, 3).map(([p, c]) => ({ c, p })) });
    }
    return out;
  }

  function iou(a, b) {
    const ix = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)), iy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
    const i = ix * iy, u = (a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - i;
    return u > 0 ? i / u : 0;
  }
  // Merge duplicates from overlapping tiles (and the model's own near-duplicates): keep the highest score.
  function merge(dets, thr = 0.5) {
    const keep = [];
    for (const d of [...dets].sort((a, b) => b.score - a.score)) if (!keep.some((k) => iou(k, d) > thr)) keep.push(d);
    return keep;
  }

  // Rough ship length in metres from a box and the image's ground resolution (metres per pixel). The box is upright,
  // so a ship lying diagonally fills it corner to corner: its length is somewhere between the box's longer side and
  // its diagonal. For a ship lying along an axis the two are close. Returns null without a usable resolution.
  function lengthRange(d, mpp) {
    if (!(mpp > 0) || !isFinite(mpp)) return null;
    const w = d.x2 - d.x1, h = d.y2 - d.y1;
    return { min: Math.max(w, h) * mpp, max: Math.hypot(w, h) * mpp };
  }
  const roundM = (m) => (m >= 50 ? Math.round(m / 5) * 5 : Math.round(m));
  function lengthText(r) {
    if (!r) return "";
    const a = roundM(r.min), b = roundM(r.max);
    return b - a < Math.max(3, a * 0.05) ? `about ${a} m long` : `about ${a} to ${b} m long (it lies diagonally, so the box gives a range)`;
  }

  // One plain record per detection, for the downloads. names(c) gives the label shown on the page.
  function records(dets, W, H, mpp, names) {
    return dets.map((d, i) => {
      const r = lengthRange(d, mpp), cxp = ((d.x1 + d.x2) / 2 / W) * 100, cyp = ((d.y1 + d.y2) / 2 / H) * 100;
      return { number: i + 1, likely_type: names(d.top[0].c), confidence: +d.top[0].p.toFixed(3),
        also_possible: d.top.slice(1).map((t) => `${names(t.c)} (${Math.round(t.p * 100)}%)`).join("; "),
        x1: Math.round(d.x1), y1: Math.round(d.y1), x2: Math.round(d.x2), y2: Math.round(d.y2),
        width_px: Math.round(d.x2 - d.x1), height_px: Math.round(d.y2 - d.y1),
        centre_x_pct: +cxp.toFixed(1), centre_y_pct: +cyp.toFixed(1),
        length_m_min: r ? roundM(r.min) : "", length_m_max: r ? roundM(r.max) : "" };
    });
  }
  function toCSV(rows) {
    if (!rows.length) return "";
    const cols = Object.keys(rows[0]), q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    return [cols.join(","), ...rows.map((r) => cols.map((c) => q(r[c])).join(","))].join("\n") + "\n";
  }
  // Positions as "X%,Y%,text" for the osint-visuals graphics skills (for example before-after's --mark).
  const marks = (rows) => rows.map((r) => `--mark "${r.centre_x_pct}%,${r.centre_y_pct}%,${r.number} ${r.likely_type.replace(/"/g, "'")}"`);

  root.SS = Object.assign(root.SS || {}, { SIZE, TILE, OVERLAP, tiles, toTensorData, decode, iou, merge, lengthRange, lengthText, records, toCSV, marks });
})(typeof window !== "undefined" ? window : globalThis);
