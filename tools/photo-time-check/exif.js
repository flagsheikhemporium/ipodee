// free signals: https://194-242-56-10.sslip.io/m/gh
// photo-time-check: read the time and place fields of a photo's Exif metadata, in the browser. Plain script.
// JPEG (APP1 "Exif"), PNG (eXIf chunk) and WebP (EXIF chunk). Every read is bounds-checked; a damaged or hostile
// file gives "no metadata found", never an exception.
(function (root) {
  "use strict";
  const TAGS = { 0x010f: "make", 0x0110: "model", 0x0131: "software", 0x0132: "modified",
    0x9003: "taken", 0x9004: "digitized", 0x9010: "offsetModified", 0x9011: "offsetTaken", 0x9012: "offsetDigitized", 0x9291: "subsecTaken" };

  // Find the TIFF block (the Exif data proper) inside the file. Returns [offset, length] or null.
  function findTiff(u8) {
    const n = u8.length, str = (o, s) => s.split("").every((c, i) => u8[o + i] === c.charCodeAt(0));
    if (u8[0] === 0xff && u8[1] === 0xd8) {                               // JPEG: walk the segments
      let o = 2;
      for (let guard = 0; o + 4 <= n && guard < 1000; guard++) {
        if (u8[o] !== 0xff) return null;
        const mk = u8[o + 1]; if (mk === 0xd9 || mk === 0xda) return null;   // end of image / start of picture data
        const len = (u8[o + 2] << 8) | u8[o + 3]; if (len < 2) return null;
        if (mk === 0xe1 && o + 10 <= n && str(o + 4, "Exif\0\0")) return [o + 10, Math.min(len - 8, n - o - 10)];
        o += 2 + len;
      }
      return null;
    }
    if (str(0, "\x89PNG")) {                                              // PNG: walk the chunks
      let o = 8;
      for (let guard = 0; o + 12 <= n && guard < 10000; guard++) {
        const len = ((u8[o] << 24) | (u8[o + 1] << 16) | (u8[o + 2] << 8) | u8[o + 3]) >>> 0;
        if (str(o + 4, "eXIf")) return [o + 8, Math.min(len, n - o - 8)];
        if (str(o + 4, "IEND")) return null;
        o += 12 + len;
      }
      return null;
    }
    if (str(0, "RIFF") && str(8, "WEBP")) {                               // WebP: walk the RIFF chunks
      let o = 12;
      for (let guard = 0; o + 8 <= n && guard < 10000; guard++) {
        const len = (u8[o + 4] | (u8[o + 5] << 8) | (u8[o + 6] << 16) | (u8[o + 7] << 24)) >>> 0;
        if (str(o, "EXIF")) { let p = o + 8; if (str(p, "Exif\0\0")) p += 6; return [p, Math.min(len, n - p)]; }
        o += 8 + len + (len & 1);
      }
    }
    return null;
  }

  function readTiff(u8, start, length) {
    const end = Math.min(u8.length, start + length);
    const ok = (o, k) => o >= start && o + k <= end;
    let le;
    if (ok(start, 8) && u8[start] === 0x49 && u8[start + 1] === 0x49) le = true;
    else if (ok(start, 8) && u8[start] === 0x4d && u8[start + 1] === 0x4d) le = false;
    else return null;
    const u16 = (o) => ok(o, 2) ? (le ? u8[o] | (u8[o + 1] << 8) : (u8[o] << 8) | u8[o + 1]) : 0;
    const u32 = (o) => ok(o, 4) ? (le ? (u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16) | (u8[o + 3] << 24)) >>> 0
      : ((u8[o] << 24) | (u8[o + 1] << 16) | (u8[o + 2] << 8) | u8[o + 3]) >>> 0) : 0;
    const SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };

    function value(e) {                         // e: offset of a 12-byte IFD entry
      const type = u16(e + 2), count = u32(e + 4), size = (SIZE[type] || 0) * count;
      if (!size || count > 1e5) return null;
      const at = size <= 4 ? e + 8 : start + u32(e + 8);
      if (!ok(at, size)) return null;
      if (type === 2) { let s = ""; for (let i = 0; i < count && u8[at + i]; i++) s += String.fromCharCode(u8[at + i]); return s.trim(); }
      if (type === 5 || type === 10) {
        const out = [];
        for (let i = 0; i < Math.min(count, 8); i++) {
          let a = u32(at + 8 * i), b = u32(at + 8 * i + 4);
          if (type === 10) { a = a | 0; b = b | 0; }
          out.push(b ? a / b : NaN);
        }
        return out;
      }
      if (type === 3) return u16(at);
      if (type === 4) return u32(at);
      if (type === 1 || type === 7) return u8[at];
      return null;
    }
    function ifd(off, seen) {                   // tag number -> entry offset
      const o = start + off, map = {};
      if (seen.has(off) || !ok(o, 2)) return map;
      seen.add(off);
      const n = u16(o);
      for (let i = 0; i < n && i < 500; i++) { const e = o + 2 + 12 * i; if (!ok(e, 12)) break; map[u16(e)] = e; }
      return map;
    }
    const seen = new Set(), out = {};
    const i0 = ifd(u32(start + 4), seen);
    const collect = (m) => { for (const [t, k] of Object.entries(TAGS)) if (m[t] !== undefined && out[k] === undefined) { const v = value(m[t]); if (typeof v === "string" && v) out[k] = v; } };
    collect(i0);
    if (i0[0x8769] !== undefined) collect(ifd(value(i0[0x8769]) || 0, seen));
    if (i0[0x8825] !== undefined) {
      const g = ifd(value(i0[0x8825]) || 0, seen), v = (t) => g[t] === undefined ? null : value(g[t]);
      const dms = (x) => Array.isArray(x) && x.length >= 3 && x.every(Number.isFinite) ? x[0] + x[1] / 60 + x[2] / 3600 : null;
      const lat = dms(v(2)), lon = dms(v(4)), latRef = v(1), lonRef = v(3);
      const gps = {};
      if (lat !== null && lon !== null && lat <= 90 && lon <= 180) {
        gps.lat = /S/i.test(latRef || "") ? -lat : lat; gps.lon = /W/i.test(lonRef || "") ? -lon : lon;
      }
      const date = v(0x1d), time = v(7);
      if (typeof date === "string" && /^\d{4}:\d\d:\d\d$/.test(date) && Array.isArray(time) && time.length >= 3 && time.every(Number.isFinite)) {
        const [Y, M, D] = date.split(":").map(Number);
        gps.utcMs = Date.UTC(Y, M - 1, D, 0, 0, 0) + Math.round((time[0] * 3600 + time[1] * 60 + time[2]) * 1000);
      }
      const dir = v(0x11); if (Array.isArray(dir) && Number.isFinite(dir[0])) { gps.heading = dir[0]; gps.headingRef = v(0x10) || ""; }
      if (Object.keys(gps).length) out.gps = gps;
    }
    return out;
  }

  // "YYYY:MM:DD HH:MM:SS" -> { date: "YYYY-MM-DD", minute, second } or null
  function parseExifDate(s) {
    const m = /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(s || "");
    if (!m || +m[4] > 23 || +m[5] > 59 || +(m[6] || 0) > 60) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));                 // rejects 0000:00:00, Feb 31 and the like
    if (+m[1] < 1900 || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return { date: `${m[1]}-${m[2]}-${m[3]}`, minute: +m[4] * 60 + +m[5], second: +(m[6] || 0) };
  }

  // ArrayBuffer -> { format, fields } ; fields is {} when nothing was found
  function readMeta(buf) {
    const u8 = new Uint8Array(buf);
    const format = u8[0] === 0xff && u8[1] === 0xd8 ? "JPEG" : u8[0] === 0x89 && u8[1] === 0x50 ? "PNG"
      : u8[0] === 0x52 && u8[8] === 0x57 ? "WebP" : "other";
    try {
      const t = findTiff(u8);
      return { format, fields: t ? readTiff(u8, t[0], t[1]) || {} : {} };
    } catch (_) { return { format, fields: {} }; }
  }

  // Text from a file is shown with this, never as HTML.
  const escapeHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  root.EXIF = { readMeta, parseExifDate, escapeHtml };
})(typeof window !== "undefined" ? window : globalThis);
