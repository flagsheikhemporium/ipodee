// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// photo-time-check: where the sun was, and which times of day fit a measured shadow. Plain script, no libraries.
// Sun position: NOAA solar position equations without a refraction correction, the same maths as
// osint-visuals/shadow-diagram and osint-skills/chronolocate (tests compare the two). Unreliable near the horizon.
(function (root) {
  "use strict";
  const R = (d) => d * Math.PI / 180, DEG = (r) => r * 180 / Math.PI;
  const mod = (a, n) => ((a % n) + n) % n;                      // Python-style modulo (never negative)

  // utcMs: milliseconds since 1970 (UTC). Returns { az, el } in degrees; azimuth clockwise from true north.
  function sunPosition(lat, lon, utcMs) {
    const d = new Date(utcMs);
    const h = d.getUTCHours(), mi = d.getUTCMinutes(), s = d.getUTCSeconds() + d.getUTCMilliseconds() / 1000;
    const jd = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86400000 + 2440587.5 + (h + mi / 60 + s / 3600) / 24;
    const t = (jd - 2451545.0) / 36525.0;
    const l0 = mod(280.46646 + t * (36000.76983 + t * 0.0003032), 360);
    const m = 357.52911 + t * (35999.05029 - 0.0001537 * t);
    const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
    const c = Math.sin(R(m)) * (1.914602 - t * (0.004817 + 0.000014 * t)) + Math.sin(R(2 * m)) * (0.019993 - 0.000101 * t) + Math.sin(R(3 * m)) * 0.000289;
    const omega = 125.04 - 1934.136 * t;
    const lam = l0 + c - 0.00569 - 0.00478 * Math.sin(R(omega));
    const eps = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(R(omega));
    const decl = Math.asin(Math.sin(R(eps)) * Math.sin(R(lam)));
    const y = Math.tan(R(eps / 2)) ** 2;
    const eot = 4 * DEG(y * Math.sin(2 * R(l0)) - 2 * e * Math.sin(R(m)) + 4 * e * y * Math.sin(R(m)) * Math.cos(2 * R(l0))
      - 0.5 * y * y * Math.sin(4 * R(l0)) - 1.25 * e * e * Math.sin(2 * R(m)));
    const minutes = h * 60 + mi + s / 60;
    const tst = mod(minutes + eot + 4 * lon, 1440);
    const ha = tst / 4 - 180;
    const cz = Math.sin(R(lat)) * Math.sin(decl) + Math.cos(R(lat)) * Math.cos(decl) * Math.cos(R(ha));
    const zen = Math.acos(Math.max(-1, Math.min(1, cz)));
    const den = Math.cos(R(lat)) * Math.sin(zen);
    let az;
    if (Math.abs(den) < 1e-9) az = lat > DEG(decl) ? 180 : 0;
    else {
      const a = DEG(Math.acos(Math.max(-1, Math.min(1, (Math.sin(R(lat)) * Math.cos(zen) - Math.sin(decl)) / den))));
      az = ha > 0 ? mod(a + 180, 360) : mod(540 - a, 360);
    }
    return { az, el: 90 - DEG(zen) };
  }

  const angleDiff = (a, b) => Math.abs(mod(a - b + 180, 360) - 180);
  // Refraction (ignored in the maths) lifts the sun's image by about half a degree at the horizon, so the sun can be
  // visible, and cast shadows, while its computed height is down to about -0.83 degrees.
  const HORIZON = -0.833;

  // ---- time zones: an offset like +03:00 / -05:30, "UTC", or a zone name like Africa/Nairobi (via the browser's Intl)
  function parseOffset(s) {
    const m = /^([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(String(s).trim());
    if (!m || +(m[3] || 0) >= 60) return null;
    const v = (m[1] === "-" ? -1 : 1) * (+m[2] * 60 + +(m[3] || 0));
    return Math.abs(v) <= 14 * 60 ? v : null;
  }
  const FORMATTERS = new Map();                   // one formatter per zone: making them is slow
  // Minutes east of UTC for zone `tz` at the instant utcMs, or null if the zone is unknown.
  function zoneOffset(tz, utcMs) {
    const s = String(tz || "").trim();
    if (/^(utc|gmt|z)$/i.test(s)) return 0;
    if (/^[+-]/.test(s)) return parseOffset(s);
    try {
      let f = FORMATTERS.get(s);
      if (!f) { f = new Intl.DateTimeFormat("en-US", { timeZone: s, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit" }); FORMATTERS.set(s, f); }
      const p = f.formatToParts(new Date(utcMs));
      const g = (k) => +p.find((x) => x.type === k).value;
      const asUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second"));
      return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
    } catch (_) { return null; }
  }
  // Local wall-clock time (date "YYYY-MM-DD", minute of day) in zone tz -> UTC ms. Handles daylight-saving days.
  function localToUtc(date, minute, tz) {
    const [Y, M, D] = date.split("-").map(Number), wall = Date.UTC(Y, M - 1, D) + minute * 60000;
    let off = zoneOffset(tz, wall);
    if (off === null) return null;
    off = zoneOffset(tz, wall - off * 60000);       // second pass: the offset at the real instant
    return wall - off * 60000;
  }
  // Does this local time exist, or occur twice, on a clock-change day? Returns "", "missing" or "twice".
  function localStatus(date, minute, tz) {
    const [Y, M, D] = date.split("-").map(Number), wall = Date.UTC(Y, M - 1, D) + minute * 60000;
    const offs = new Set([-6, -3, 0, 3, 6].map((h) => zoneOffset(tz, wall + h * 3600000)));
    const hits = [...offs].filter((o) => o !== null && zoneOffset(tz, wall - o * 60000) === o);
    return hits.length === 0 ? "missing" : hits.length > 1 ? "twice" : "";
  }

  // ---- the day: sun positions every few minutes, and the windows of local time that fit the shadow
  // q = { lat, lon, date, tz, shadowAz?, tolerance, elev?, ratioTolerance }
  function analyseDay(q) {
    const sunAz = q.shadowAz == null ? null : mod(q.shadowAz + 180, 360);
    const fits = (p) => p.el > HORIZON && (sunAz === null || angleDiff(p.az, sunAz) <= q.tolerance)
      && (q.elev == null || Math.abs(p.el - q.elev) <= q.ratioTolerance);
    const samples = [], windows = [];
    let up = null, down = null, noon = null;
    // The usual day has one offset: work it out once. Only a clock-change day is converted minute by minute.
    const u0 = localToUtc(q.date, 0, q.tz), u1 = localToUtc(q.date, 1439, q.tz);
    if (u0 === null || u1 === null) return null;
    const steady = u1 - u0 === 1439 * 60000;
    for (let i = 0; i < 1440; i++) {
      const u = steady ? u0 + i * 60000 : localToUtc(q.date, i, q.tz);
      const p = sunPosition(q.lat, q.lon, u);
      if (i % 4 === 0) samples.push([i, +p.az.toFixed(2), +p.el.toFixed(2)]);
      if (p.el > HORIZON) { if (up === null) up = i; down = i; }
      if (!noon || p.el > noon.el) noon = { minute: i, el: p.el, az: p.az };
      if (!fits(p)) continue;
      const w = windows[windows.length - 1];
      if (w && i - w.to <= 1) { w.to = i; w.az2 = p.az; w.el2 = p.el; }
      else windows.push({ from: i, to: i, az1: p.az, el1: p.el, az2: p.az, el2: p.el });
    }
    return { samples, windows, sunrise: up, sunset: down, noon, sunAz };
  }

  // ---- a range of dates: the windows for each day from `from` to `to` (inclusive, "YYYY-MM-DD")
  function addDays(date, n) { const [Y, M, D] = date.split("-").map(Number); return new Date(Date.UTC(Y, M - 1, D + n)).toISOString().slice(0, 10); }
  function daysBetween(a, b) { const f = (d) => { const [Y, M, D] = d.split("-").map(Number); return Date.UTC(Y, M - 1, D); }; return Math.round((f(b) - f(a)) / 86400000); }
  function analyseRange(q, from, to) {
    const out = [];
    for (let i = 0, n = daysBetween(from, to); i <= n; i++) {
      const date = addDays(from, i), d = analyseDay({ ...q, date });
      if (!d) return null;
      out.push({ date, windows: d.windows, sunrise: d.sunrise, sunset: d.sunset });
    }
    return out;
  }
  // Consecutive dates as ranges: ["2026-08-01", "2026-08-02", "2026-08-05"] -> [["2026-08-01", "2026-08-02"], ["2026-08-05", "2026-08-05"]]
  function dateRuns(dates) {
    const runs = [];
    for (const d of dates) { const r = runs[runs.length - 1]; if (r && daysBetween(r[1], d) === 1) r[1] = d; else runs.push([d, d]); }
    return runs;
  }

  // ---- measuring on a straight-down image: screen directions -> compass bearing
  // Points are [x, y] in image pixels (y down). The reference line's real bearing (from its first point to its second)
  // fixes the rotation; the result is the shadow's bearing from its base to its tip.
  function screenAngle(a, b) { return mod(Math.atan2(b[0] - a[0], -(b[1] - a[1])) * 180 / Math.PI, 360); }   // clockwise from "up"
  // clickErr: how far (in image pixels) a click can be from where it was meant; 2 screen pixels, scaled to the image.
  function measureOnImage(shadow, ref, refBearing, clickErr = 2) {
    const az = mod(refBearing + screenAngle(shadow[0], shadow[1]) - screenAngle(ref[0], ref[1]), 360);
    const len = (p) => Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]);
    // a click can be about 2 px out at each end: the angle error that gives on each line, added together
    const err = (p) => Math.atan2(2 * clickErr, Math.max(1, len(p))) * 180 / Math.PI;
    return { az, margin: Math.max(2, Math.ceil(err(shadow) + err(ref) + 1)), shadowPx: len(shadow), refPx: len(ref) };
  }

  // Check one moment (UTC ms) against the shadow. Returns the sun, where shadows would point, and how far off that is.
  function checkInstant(q, u) {
    const p = sunPosition(q.lat, q.lon, u), shadowAz = mod(p.az + 180, 360);
    const dirOff = q.shadowAz == null ? null : angleDiff(shadowAz, q.shadowAz);
    const elOff = q.elev == null ? null : Math.abs(p.el - q.elev);
    return { utcMs: u, sunAz: p.az, sunEl: p.el, shadowAz, ratio: p.el > 0.5 ? 1 / Math.tan(R(p.el)) : null, dirOff, elOff,
      fits: p.el > HORIZON && (dirOff === null || dirOff <= q.tolerance) && (elOff === null || elOff <= q.ratioTolerance) };
  }
  // Check a local time on the checked date.
  function checkTime(q, minute) {
    const u = localToUtc(q.date, minute, q.tz);
    return u === null ? null : checkInstant(q, u);
  }

  // Minutes of the day as HH:MM, like a clock: 16:59:40 shows as 16:59.
  const hm = (m) => { const r = mod(Math.floor(m + 1e-9), 1440); return `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}`; };
  root.SUN = { addDays, daysBetween, analyseRange, dateRuns, screenAngle, measureOnImage, sunPosition, angleDiff, parseOffset, zoneOffset, localToUtc, localStatus, analyseDay, checkTime, checkInstant, hm, mod, HORIZON };
})(typeof window !== "undefined" ? window : globalThis);
