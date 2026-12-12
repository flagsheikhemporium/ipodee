// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
// photo-details: read what a photo file records about itself. Exif (camera, times, place), IPTC (caption, credit),
// XMP (software, history) and PNG text, from JPEG, PNG, WebP and TIFF. Runs in the browser and in Node (tests).
// Every read is bounds-checked: a damaged or hostile file gives fewer fields, never an exception. Values are
// returned as plain text for the page to show as text; nothing here is ever treated as HTML.
(function (root, factory) {
  const M = factory();
  if (typeof module === "object" && module.exports) module.exports = M; else root.PhotoMeta = M;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const MAX_TEXT = 4000;
  const is = (u8, o, s) => { if (o < 0 || o + s.length > u8.length) return false; for (let i = 0; i < s.length; i++) if (u8[o + i] !== s.charCodeAt(i)) return false; return true; };
  const clean = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, MAX_TEXT);
  const latin = (u8, o, n) => { let s = ""; const end = Math.min(u8.length, o + n); for (let i = Math.max(0, o); i < end; i++) { if (u8[i] === 0) break; s += String.fromCharCode(u8[i]); } return s; };
  function utf8(u8, o, n) {
    const part = u8.subarray(Math.max(0, o), Math.min(u8.length, o + n));
    try { return new TextDecoder("utf-8", { fatal: true }).decode(part).replace(/\0+$/, ""); } catch (_) { return latin(u8, o, n); }
  }

  // ---------------------------------------------------------------- TIFF (the Exif block)
  const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
  function tiffReader(u8, base, len) {
    const end = Math.min(u8.length, base + len);
    if (base + 8 > end) return null;
    const le = is(u8, base, "II") ? true : is(u8, base, "MM") ? false : null;
    if (le === null) return null;
    const ok = (o, n) => o >= base && o + n <= end;
    const u16 = (o) => (le ? u8[o] | (u8[o + 1] << 8) : (u8[o] << 8) | u8[o + 1]);
    const u32 = (o) => (le ? (u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16) | (u8[o + 3] << 24)) : ((u8[o] << 24) | (u8[o + 1] << 16) | (u8[o + 2] << 8) | u8[o + 3])) >>> 0;
    const i32 = (o) => u32(o) | 0;
    if (u16(base + 2) !== 42) return null;
    // one directory: tag -> { type, count, values | text | bytes }
    function ifd(rel) {
      const out = new Map(); let o = base + rel;
      if (!rel || !ok(o, 2)) return { tags: out, next: 0 };
      const n = Math.min(u16(o), 400); o += 2;
      for (let i = 0; i < n && ok(o, 12); i++, o += 12) {
        const tag = u16(o), type = u16(o + 2), count = u32(o + 4), size = TYPE_SIZE[type];
        if (!size || count > 65536) continue;
        const total = size * count, at = total <= 4 ? o + 8 : base + u32(o + 8);
        if (!ok(at, total)) continue;
        const e = { type, count, at, total };
        if (type === 2) e.text = clean(utf8(u8, at, total));
        else if (type === 7 || type === 1) e.bytes = [at, total];
        if (type !== 2 && count <= 16) {
          e.values = [];
          for (let k = 0; k < count; k++) { const p = at + k * size;
            e.values.push(type === 3 ? u16(p) : type === 4 ? u32(p) : type === 9 ? i32(p) : type === 5 ? (u32(p + 4) ? u32(p) / u32(p + 4) : NaN) : type === 10 ? (i32(p + 4) ? i32(p) / i32(p + 4) : NaN) : u8[p]); }
        }
        out.set(tag, e);
      }
      return { tags: out, next: ok(o, 4) ? u32(o) : 0 };
    }
    return { ifd, first: u32(base + 4) };
  }

  const num = (e, i = 0) => (e && e.values && Number.isFinite(e.values[i]) ? e.values[i] : null);
  const txt = (e) => (e && e.text ? e.text : "");
  const ORIENT = { 1: "Upright", 2: "Mirrored", 3: "Rotated 180°", 4: "Mirrored and rotated 180°", 5: "Mirrored and rotated 90°", 6: "Rotated 90° clockwise", 7: "Mirrored and rotated 270°", 8: "Rotated 90° anticlockwise" };
  function exifDate(s, offset, subsec) {
    const m = /^(\d{4})[:\-](\d{2})[:\-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(s || "");
    if (!m || m[1] === "0000") return "";
    return `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}:${m[6] || "00"}${subsec && /^\d{1,6}$/.test(subsec) ? "." + subsec : ""}${/^[+\-]\d{2}:\d{2}$/.test(offset || "") ? " " + offset : " (no time zone recorded)"}`;
  }
  function dms(e, ref, neg) {
    if (!e || !e.values || e.values.length < 3 || e.values.some((v) => !Number.isFinite(v))) return null;
    const v = e.values[0] + e.values[1] / 60 + e.values[2] / 3600;
    return (ref || "").toUpperCase().startsWith(neg) ? -v : v;
  }
  function userComment(u8, e) {
    if (!e || !e.bytes || e.bytes[1] < 9) return "";
    const [at, n] = e.bytes, code = latin(u8, at, 8);
    if (code.startsWith("UNICODE")) { let s = ""; for (let i = at + 8; i + 1 < at + n; i += 2) { const c = (u8[i] << 8) | u8[i + 1]; if (c) s += String.fromCharCode(c); } return clean(s); }
    return clean(utf8(u8, at + 8, n - 8));
  }
  const xpText = (u8, e) => { if (!e || !e.bytes) return ""; let s = ""; const [at, n] = e.bytes; for (let i = at; i + 1 < at + n; i += 2) { const c = u8[i] | (u8[i + 1] << 8); if (c) s += String.fromCharCode(c); } return clean(s); };

  function readExif(u8, base, len, out) {
    const t = tiffReader(u8, base, len); if (!t) return;
    const d0 = t.ifd(t.first), A = d0.tags, ex = A.has(0x8769) ? t.ifd(num(A.get(0x8769))).tags : new Map(), gp = A.has(0x8825) ? t.ifd(num(A.get(0x8825))).tags : new Map();
    const row = (group, label, value) => { if (value !== "" && value != null) out.rows.push({ group, label, value: String(value) }); };
    row("Camera", "Make", txt(A.get(0x010f))); row("Camera", "Model", txt(A.get(0x0110)));
    row("Camera", "Lens", [txt(ex.get(0xa433)), txt(ex.get(0xa434))].filter(Boolean).join(" "));
    row("Camera", "Body serial number", txt(ex.get(0xa431))); row("Camera", "Lens serial number", txt(ex.get(0xa435))); row("Camera", "Owner name set in the camera", txt(ex.get(0xa430)));
    row("Time", "Taken (camera clock)", exifDate(txt(ex.get(0x9003)), txt(ex.get(0x9011)), txt(ex.get(0x9291))));
    row("Time", "Digitised", exifDate(txt(ex.get(0x9004)), txt(ex.get(0x9012)), txt(ex.get(0x9292))));
    row("Time", "File changed", exifDate(txt(A.get(0x0132)), txt(ex.get(0x9010)), txt(ex.get(0x9290))));
    const lat = dms(gp.get(2), txt(gp.get(1)), "S"), lon = dms(gp.get(4), txt(gp.get(3)), "W");
    if (lat != null && lon != null && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lat === 0 && lon === 0)) {
      out.gps = { lat, lon };
      row("Place", "Position", `${lat.toFixed(6)}, ${lon.toFixed(6)}`);
      const alt = num(gp.get(6)); if (alt != null) row("Place", "Altitude", `${(num(gp.get(5)) === 1 ? -alt : alt).toFixed(1)} m ${num(gp.get(5)) === 1 ? "below" : "above"} sea level`);
      const dir = num(gp.get(0x11)); if (dir != null) row("Place", "Camera pointing", `${dir.toFixed(1)}° from ${txt(gp.get(0x10)).toUpperCase().startsWith("M") ? "magnetic" : "true"} north`);
      const err = num(gp.get(0x1f)); if (err != null) row("Place", "Position error, as recorded", `${err.toFixed(0)} m`);
      row("Place", "How the position was fixed", userComment(u8, gp.get(0x1b)) || txt(gp.get(0x1b)));
    }
    const gt = gp.get(7), gd = txt(gp.get(0x1d));
    if (gt && gt.values && gt.values.length === 3 && gt.values.every(Number.isFinite) && /^\d{4}:\d{2}:\d{2}$/.test(gd)) {
      const p = (v) => String(Math.floor(v)).padStart(2, "0");
      row("Time", "Satellite time (GPS)", `${gd.replace(/:/g, "-")} ${p(gt.values[0])}:${p(gt.values[1])}:${p(gt.values[2])} UTC`);
    }
    row("Software and editing", "Software", txt(A.get(0x0131)));
    row("Software and editing", "Processing software", txt(A.get(0x000b)));
    if (d0.next) { const d1 = t.ifd(d0.next).tags, n = num(d1.get(0x0202)); if (n) row("Software and editing", "Embedded thumbnail", `${n.toLocaleString("en")} bytes. A thumbnail can survive an edit and still show the earlier picture.`); }
    if (ex.has(0x927c)) row("Software and editing", "Maker's private data", `${ex.get(0x927c).total.toLocaleString("en")} bytes, in the maker's own format (not read here)`);
    row("Description and credit", "Description", txt(A.get(0x010e))); row("Description and credit", "Artist", txt(A.get(0x013b))); row("Description and credit", "Copyright", txt(A.get(0x8298)));
    row("Description and credit", "Comment", userComment(u8, ex.get(0x9286)));
    row("Description and credit", "Title (Windows)", xpText(u8, A.get(0x9c9b))); row("Description and credit", "Comment (Windows)", xpText(u8, A.get(0x9c9c))); row("Description and credit", "Author (Windows)", xpText(u8, A.get(0x9c9d)));
    const w = num(ex.get(0xa002)), h = num(ex.get(0xa003)); if (w && h) row("Picture", "Size recorded in the metadata", `${w} × ${h} px`);
    const or = num(A.get(0x0112)); if (or && ORIENT[or]) row("Picture", "Orientation", ORIENT[or]);
    const et = num(ex.get(0x829a)); if (et) row("Picture", "Exposure", et >= 1 ? `${et} s` : `1/${Math.round(1 / et)} s`);
    const fn = num(ex.get(0x829d)); if (fn) row("Picture", "Aperture", `f/${+fn.toFixed(1)}`);
    const iso = num(ex.get(0x8827)); if (iso) row("Picture", "ISO", iso);
    const fl = num(ex.get(0x920a)); if (fl) row("Picture", "Focal length", `${+fl.toFixed(1)} mm${num(ex.get(0xa405)) ? ` (${num(ex.get(0xa405))} mm in 35 mm terms)` : ""}`);
    const flash = num(ex.get(0x9209)); if (flash != null) row("Picture", "Flash", flash & 1 ? "Fired" : "Did not fire");
    out.has.exif = out.rows.length > 0 || A.size > 0;
  }

  // ---------------------------------------------------------------- IPTC (captions and credits, in a JPEG's Photoshop block)
  const IPTC = { 5: "Title", 105: "Headline", 120: "Caption", 80: "Byline", 85: "Byline title", 110: "Credit", 115: "Source", 116: "Copyright notice", 90: "City", 95: "Province or state", 101: "Country", 55: "Date created", 60: "Time created", 122: "Caption writer", 25: "Keywords" };
  function readIptc(u8, o, end, out) {
    const got = new Map();
    for (let guard = 0; o + 5 <= end && guard < 2000; guard++) {
      if (u8[o] !== 0x1c) { o++; continue; }
      const rec = u8[o + 1], ds = u8[o + 2], len = (u8[o + 3] << 8) | u8[o + 4];
      if (len > 32767 || o + 5 + len > end) break;
      if (rec === 2 && IPTC[ds]) { const v = clean(utf8(u8, o + 5, len)); if (v) got.set(ds, got.has(ds) ? got.get(ds) + "; " + v : v); }
      o += 5 + len;
    }
    for (const [ds, label] of Object.entries(IPTC)) if (got.has(+ds)) out.rows.push({ group: "Description and credit", label: `${label} (IPTC)`, value: got.get(+ds).slice(0, MAX_TEXT) });
    if (got.size) out.has.iptc = true;
  }
  function readPhotoshop(u8, o, end, out) {
    for (let guard = 0; o + 12 <= end && guard < 500 && is(u8, o, "8BIM"); guard++) {
      const id = (u8[o + 4] << 8) | u8[o + 5]; let p = o + 6; const nameLen = u8[p]; p += 1 + nameLen; if ((1 + nameLen) & 1) p++;
      if (p + 4 > end) return;
      const size = ((u8[p] << 24) | (u8[p + 1] << 16) | (u8[p + 2] << 8) | u8[p + 3]) >>> 0; p += 4;
      if (p + size > end) return;
      if (id === 0x0404) readIptc(u8, p, p + size, out);
      o = p + size + (size & 1);
    }
  }

  // ---------------------------------------------------------------- XMP (an XML packet: software, history, declared source)
  function readXmp(xml, out) {
    const x = String(xml).slice(0, 400000); out.has.xmp = true; out.xmp = x.slice(0, 20000);
    const attrOrEl = (name) => { const a = new RegExp(`${name}\\s*=\\s*"([^"]{1,${MAX_TEXT}})"`).exec(x) || new RegExp(`<${name}[^>]*>\\s*(?:<rdf:(?:Alt|Seq|Bag)[^>]*>\\s*<rdf:li[^>]*>)?([^<]{1,${MAX_TEXT}})`).exec(x); return a ? clean(a[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x?[0-9a-f]+;/gi, "")) : ""; };
    const row = (group, label, value) => { if (value) out.rows.push({ group, label: `${label} (XMP)`, value }); };
    row("Software and editing", "Made or last saved with", attrOrEl("xmp:CreatorTool"));
    const agents = [...new Set([...x.matchAll(/stEvt:softwareAgent\s*=\s*"([^"]{1,200})"/g)].map((m) => clean(m[1])))].slice(0, 12);
    if (agents.length) row("Software and editing", "Editing history lists", agents.join("; "));
    const dst = attrOrEl("Iptc4xmpExt:DigitalSourceType") || attrOrEl("DigitalSourceType");
    if (dst) row("Software and editing", "Declared source type", dst + (/algorithmicmedia/i.test(dst) ? ". This is how a file declares it was made or altered by AI: read it with AI traces (aitrace)." : ""));
    row("Time", "Created", attrOrEl("xmp:CreateDate") || attrOrEl("photoshop:DateCreated")); row("Time", "Changed", attrOrEl("xmp:ModifyDate")); row("Time", "Metadata changed", attrOrEl("xmp:MetadataDate"));
    row("Description and credit", "Title", attrOrEl("dc:title")); row("Description and credit", "Description", attrOrEl("dc:description")); row("Description and credit", "Creator", attrOrEl("dc:creator")); row("Description and credit", "Rights", attrOrEl("dc:rights"));
  }

  // ---------------------------------------------------------------- the file formats
  function jpeg(u8, out) {
    out.format = "JPEG"; let o = 2;
    for (let guard = 0; o + 4 <= u8.length && guard < 2000; guard++) {
      if (u8[o] !== 0xff) break;
      const mk = u8[o + 1]; if (mk === 0xd9 || mk === 0xda) break;
      if (mk === 0xff) { o++; continue; }
      const len = (u8[o + 2] << 8) | u8[o + 3]; if (len < 2) break;
      const body = o + 4, end = Math.min(u8.length, o + 2 + len);
      if (mk === 0xe1 && is(u8, body, "Exif\0\0")) readExif(u8, body + 6, end - body - 6, out);
      else if (mk === 0xe1 && is(u8, body, "http://ns.adobe.com/xap/1.0/\0")) readXmp(utf8(u8, body + 29, end - body - 29), out);
      else if (mk === 0xed && is(u8, body, "Photoshop 3.0\0")) readPhotoshop(u8, body + 14, end, out);
      else if (mk === 0xeb && (is(u8, body + 4, "jumb") || is(u8, body + 8, "jumb") || is(u8, body + 12, "jumb"))) out.has.c2pa = true;
      else if (mk === 0xfe) { const c = clean(utf8(u8, body, end - body)); if (c) out.rows.push({ group: "Description and credit", label: "Comment in the file", value: c }); }
      else if (mk >= 0xc0 && mk <= 0xcf && mk !== 0xc4 && mk !== 0xc8 && mk !== 0xcc && body + 5 <= u8.length && !out.width) { out.height = (u8[body + 1] << 8) | u8[body + 2]; out.width = (u8[body + 3] << 8) | u8[body + 4]; }
      o += 2 + len;
    }
  }
  function png(u8, out) {
    out.format = "PNG"; let o = 8;
    for (let guard = 0; o + 12 <= u8.length && guard < 20000; guard++) {
      const len = ((u8[o] << 24) | (u8[o + 1] << 16) | (u8[o + 2] << 8) | u8[o + 3]) >>> 0, body = o + 8, end = Math.min(u8.length, body + len);
      if (is(u8, o + 4, "IHDR") && len >= 8) { out.width = ((u8[body] << 24) | (u8[body + 1] << 16) | (u8[body + 2] << 8) | u8[body + 3]) >>> 0; out.height = ((u8[body + 4] << 24) | (u8[body + 5] << 16) | (u8[body + 6] << 8) | u8[body + 7]) >>> 0; }
      else if (is(u8, o + 4, "eXIf")) readExif(u8, body, end - body, out);
      else if (is(u8, o + 4, "caBX")) out.has.c2pa = true;
      else if (is(u8, o + 4, "tEXt") || is(u8, o + 4, "iTXt") || is(u8, o + 4, "zTXt")) {
        let k = body; while (k < end && u8[k] !== 0) k++;
        const key = clean(latin(u8, body, Math.min(k - body, 79))); let v = "";
        if (is(u8, o + 4, "tEXt")) v = utf8(u8, k + 1, end - k - 1);
        else if (is(u8, o + 4, "zTXt")) v = "(compressed text, not read here)";
        else if (k + 2 < end) { const compressed = u8[k + 1] === 1; let p = k + 3; while (p < end && u8[p] !== 0) p++; p++; while (p < end && u8[p] !== 0) p++; p++; v = compressed ? "(compressed text, not read here)" : utf8(u8, p, end - p); }
        if (key === "XML:com.adobe.xmp" && v && !v.startsWith("(")) readXmp(v, out);
        else if (key && v) { out.rows.push({ group: "Text stored in the file", label: key, value: clean(v) }); out.has.text = true; }
      } else if (is(u8, o + 4, "IEND")) break;
      o += 12 + len;
    }
  }
  function webp(u8, out) {
    out.format = "WebP"; let o = 12;
    for (let guard = 0; o + 8 <= u8.length && guard < 20000; guard++) {
      const len = (u8[o + 4] | (u8[o + 5] << 8) | (u8[o + 6] << 16) | (u8[o + 7] << 24)) >>> 0, body = o + 8, end = Math.min(u8.length, body + len);
      if (is(u8, o, "VP8X") && len >= 10) { out.width = 1 + (u8[body + 4] | (u8[body + 5] << 8) | (u8[body + 6] << 16)); out.height = 1 + (u8[body + 7] | (u8[body + 8] << 8) | (u8[body + 9] << 16)); }
      else if (is(u8, o, "EXIF")) { const p = is(u8, body, "Exif\0\0") ? body + 6 : body; readExif(u8, p, end - p, out); }
      else if (is(u8, o, "XMP ")) readXmp(utf8(u8, body, end - body), out);
      else if (is(u8, o, "C2PA")) out.has.c2pa = true;
      o += 8 + len + (len & 1);
    }
  }

  const GROUPS = ["Camera", "Time", "Place", "Software and editing", "Description and credit", "Picture", "Text stored in the file"];
  const CAVEAT = {
    Time: "The camera clock is whatever the camera was set to, and any of these times can be changed with free software. Satellite time comes from the position fix, which can be older than the picture.",
    Place: "A position is where the device thought it was, and it can be typed in afterwards. Compare the place with what the picture shows.",
    Camera: "Make and model can be edited like any other field. A serial number or owner name points at a device, not at who pressed the button.",
    "Software and editing": "Editing software in the metadata shows the file was saved by that program. It doesn't show what, if anything, was changed in the picture.",
  };
  function readMeta(buffer) {
    const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const out = { format: "", width: 0, height: 0, rows: [], gps: null, xmp: "", has: {}, groups: [], unread: "" };
    try {
      if (u8[0] === 0xff && u8[1] === 0xd8) jpeg(u8, out);
      else if (is(u8, 0, "\x89PNG\r\n\x1a\n")) png(u8, out);
      else if (is(u8, 0, "RIFF") && is(u8, 8, "WEBP")) webp(u8, out);
      else if (is(u8, 0, "II*\0") || is(u8, 0, "MM\0*")) { out.format = "TIFF"; readExif(u8, 0, u8.length, out); }
      else if (is(u8, 4, "ftyp")) { const brand = latin(u8, 8, 4); out.format = /avif|avis/.test(brand) ? "AVIF" : /hei[cx]|mif1|msf1|hev[cx]/.test(brand) ? "HEIC" : "ISO media file"; out.unread = `${out.format} files aren't read by this tool yet. Convert a copy to JPEG with a tool that keeps the metadata, or use AI traces (aitrace), which scans them.`; }
      else if (is(u8, 0, "GIF8")) { out.format = "GIF"; out.unread = "GIF files rarely carry useful metadata, and this tool doesn't read them."; }
      else out.unread = "This doesn't look like a JPEG, PNG, WebP or TIFF picture.";
    } catch (_) { /* a damaged file: keep whatever was read before the damage */ }
    out.rows = out.rows.filter((r) => r.value).slice(0, 300);
    out.groups = GROUPS.map((g) => ({ title: g, caveat: CAVEAT[g] || "", rows: out.rows.filter((r) => r.group === g) })).filter((g) => g.rows.length);
    return out;
  }
  return { readMeta };
});
