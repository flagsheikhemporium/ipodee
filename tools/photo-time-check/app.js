// free signals: https://194-242-56-10.sslip.io/m/gh
// photo-time-check page. Plain script: sun.js (sun maths), exif.js (metadata). Nothing is fetched or uploaded.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id), S = window.SUN, E = window.EXIF, hm = S.hm;
  const esc = E.escapeHtml;
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const longDate = (d) => { const [y, m, dd] = d.split("-").map(Number); return `${dd} ${MON[m - 1]} ${y}`; };
  const offLabel = (mins) => mins === 0 ? "UTC" : `UTC${mins < 0 ? "-" : "+"}${String(Math.floor(Math.abs(mins) / 60)).padStart(2, "0")}:${String(Math.abs(mins) % 60).padStart(2, "0")}`;
  let fileTimes = [];        // times taken from the photo's metadata: { label, minute, date, note }
  let meta = null;

  // time zone suggestions: offsets and the browser's own list of zone names
  const zl = $("zones"), offs = [];
  for (let m = -12 * 60; m <= 14 * 60; m += 30) offs.push(offLabel(m).replace("UTC", "") || "+00:00");
  let names = []; try { names = Intl.supportedValuesOf("timeZone"); } catch (_) { /* older browser: offsets only */ }
  zl.innerHTML = [...offs, ...names].map((z) => `<option value="${esc(z)}">`).join("");

  function status(t, kind = "") { $("status").textContent = t; $("status").className = "status " + kind; }

  // ---- 1. the file
  function showMeta(m, name) {
    const f = m.fields, rows = [];
    const taken = E.parseExifDate(f.taken), gps = f.gps || {};
    fileTimes = [];
    if (f.taken && !taken) rows.push(["Camera clock", `blank or not a valid date ("${f.taken}")`]);
    if (taken) {
      rows.push(["Camera clock", `${f.taken.replace(/^(\d{4}):(\d\d):(\d\d)/, "$1-$2-$3")}${f.offsetTaken ? ` (${f.offsetTaken})` : " (time zone not recorded)"}`]);
      fileTimes.push({ label: "Camera clock", date: taken.date, minute: taken.minute + taken.second / 60, zone: f.offsetTaken || null });
      if (f.offsetTaken && S.parseOffset(f.offsetTaken) === null) rows.push(["Note", "the camera's time zone field can't be read as an offset"]);
    }
    if (gps.utcMs !== undefined) {
      const d = new Date(gps.utcMs);
      rows.push(["GPS time", `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 19)} UTC`]);
      fileTimes.push({ label: "GPS time", utcMs: gps.utcMs });
    }
    const zeroFix = gps.lat === 0 && gps.lon === 0;
    if (gps.lat !== undefined) rows.push(["GPS position", zeroFix ? "0, 0 — usually means no GPS fix, not a real position" : `${gps.lat.toFixed(5)}, ${gps.lon.toFixed(5)}`]);
    if (gps.heading !== undefined) rows.push(["Camera facing", `${gps.heading.toFixed(1)}° ${/M/i.test(gps.headingRef) ? "(magnetic)" : "(true)"} — where the camera pointed, not the shadow`]);
    if (f.modified) rows.push(["File changed", f.modified.replace(/^(\d{4}):(\d\d):(\d\d)/, "$1-$2-$3") + (f.offsetModified ? ` (${f.offsetModified})` : "")]);
    if (f.make || f.model) rows.push(["Camera", [f.make, f.model].filter(Boolean).join(" ")]);
    if (f.software) rows.push(["Software", f.software]);
    let html = `<p class="note">${esc(name)} · ${esc(m.format)}</p>`;
    if (!rows.length) html += `<p class="note"><b>No date, time or place fields found.</b> That is normal for photos saved from
      social media or messaging apps, which remove them. It says nothing about when the photo was taken.</p>`;
    else {
      html += `<dl class="facts">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`;
      if (f.software) html += `<p class="note">Software is the program that last wrote the file. Phones and cameras often
        put their own firmware here; an editing app here means the file was re-saved and its fields may have been changed.</p>`;
      html += `<p class="note">These fields record what the device or an editor wrote. They can be wrong (a camera clock
        never set, a time zone left on home) or changed afterwards, so test them; don't rely on them.</p>`;
      html += `<div class="row"><button type="button" id="useMeta">Use these in the check</button></div>`;
    }
    $("meta").innerHTML = html;
    const b = $("useMeta"); if (b) b.onclick = useMeta;
    meta = m;
    listFileTimes();
  }
  function useMeta() {
    const f = meta.fields, taken = E.parseExifDate(f.taken), gps = f.gps || {};
    const hasFix = gps.lat !== undefined && !(gps.lat === 0 && gps.lon === 0);
    if (hasFix) { $("lat").value = +gps.lat.toFixed(6); $("lon").value = +gps.lon.toFixed(6); }
    if (taken) $("date").value = taken.date;
    else if (gps.utcMs !== undefined) $("date").value = new Date(gps.utcMs).toISOString().slice(0, 10);
    if (f.offsetTaken && S.parseOffset(f.offsetTaken) !== null && !$("tz").value) $("tz").value = f.offsetTaken;
    status(`Filled in from the file${hasFix ? "" : " (no GPS position: enter the place yourself)"}. Check every field, add the shadow, then press Check.`, "ok");
  }
  function listFileTimes() {
    $("fromFile").textContent = fileTimes.length ? `Also tested: ${fileTimes.map((t) => t.label.replace(/^Camera/, "the camera")).join(" and ")} from the photo's metadata, at the moment the file records.`
      : "Times in the photo's metadata are tested automatically when a photo has them.";
  }
  function openFile(file, onDone) {
    if (!file) return;
    const r = new FileReader();
    r.onload = () => {
      showMeta(E.readMeta(r.result), file.name);
      const t = $("thumb"); if (/^image\//.test(file.type)) { const u = URL.createObjectURL(file); t.src = u; t.hidden = false; lastPhoto = u; $("mUsePhoto").disabled = false; } else t.hidden = true;
      if (onDone) onDone();
    };
    r.onerror = () => status("Couldn't read this file.", "err");
    r.readAsArrayBuffer(file);
  }
  $("file").addEventListener("change", (e) => openFile(e.target.files[0]));
  const drop = $("drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => openFile(e.dataTransfer.files[0]));

  // coordinates from "lat, lon" or a map link (Google Maps @lat,lon / q=lat,lon, OpenStreetMap #map=z/lat/lon or mlat=)
  function parseWhere(s) {
    s = String(s || ""); try { s = decodeURIComponent(s); } catch (_) { /* not a link: use as typed */ } s = s.trim();
    const N = "(-?\\d+(?:\\.\\d+)?)";        // the pin beats the map view: Google !3d/!4d and OSM mlat/mlon come first
    const pats = [`!3d${N}!4d${N}`, `mlat=${N}&mlon=${N}`, `[?&](?:q|ll|query)=${N},[\\s+]*${N}`, `@${N},${N}`,
      `map=\\d+(?:\\.\\d+)?/${N}/${N}`, `^${N}\\s*[,;\\s]\\s*${N}$`].map((x) => new RegExp(x));
    for (const p of pats) { const m = p.exec(s); if (m) { const la = +m[1], lo = +m[2]; if (Math.abs(la) <= 90 && Math.abs(lo) <= 180) return [la, lo]; } }
    return null;
  }
  $("where").addEventListener("input", () => { const p = parseWhere($("where").value); if (p) { $("lat").value = p[0]; $("lon").value = p[1]; } });

  // ---- measuring a shadow on a straight-down image
  let mImg = null, mMode = null, mPts = { shadow: [], ref: [] }, mLast = null, lastPhoto = null;
  const mc = $("mCanvas"), mx = mc.getContext("2d");
  function setMeasureImage(url, info, onReady) {
    const im = new Image();
    im.onload = () => { mImg = im; mPts = { shadow: [], ref: [] }; $("mImgInfo").textContent = info; setMode("shadow"); mDraw(); mCompute(); if (onReady) onReady(); };
    im.onerror = () => { $("mImgInfo").textContent = "Couldn't open that image."; };
    im.src = url;
  }
  // the photo from panel 1 only when asked: most photos are taken from the side and can't be measured here
  $("mUsePhoto").onclick = () => { if (lastPhoto) setMeasureImage(lastPhoto, "Measuring on the photo chosen above. Only do this if it looks straight down."); };
  $("mFile").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) setMeasureImage(URL.createObjectURL(f), `Measuring on ${f.name}.`); });
  function setMode(m) { mMode = m; $("mShadow").classList.toggle("on", m === "shadow"); $("mRef").classList.toggle("on", m === "ref"); }
  $("mShadow").onclick = () => { setMode("shadow"); mPts.shadow = []; mDraw(); mCompute(); };
  $("mRef").onclick = () => { setMode("ref"); mPts.ref = []; mDraw(); mCompute(); };
  $("mClear").onclick = () => { mPts = { shadow: [], ref: [] }; setMode("shadow"); mDraw(); mCompute(); };
  function mDraw() {
    if (!mImg) { mc.width = 0; mc.height = 0; return; }
    const k = Math.min(1, (mc.parentElement.clientWidth || 800) / mImg.naturalWidth);
    mc.width = Math.round(mImg.naturalWidth * k); mc.height = Math.round(mImg.naturalHeight * k); mc.dataset.k = k;
    mx.drawImage(mImg, 0, 0, mc.width, mc.height);
    const line = (pts, col, label) => {
      if (!pts.length) return;
      mx.lineWidth = 3; mx.strokeStyle = col; mx.fillStyle = col;
      const P = pts.map(([x, y]) => [x * k, y * k]);
      for (const [x, y] of P) { mx.beginPath(); mx.arc(x, y, 5, 0, 7); mx.fill(); }
      if (P.length < 2) return;
      const [[x0, y0], [x1, y1]] = P, a = Math.atan2(y1 - y0, x1 - x0);
      mx.beginPath(); mx.moveTo(x0, y0); mx.lineTo(x1, y1); mx.stroke();
      mx.beginPath(); mx.moveTo(x1, y1); mx.lineTo(x1 - 14 * Math.cos(a - .4), y1 - 14 * Math.sin(a - .4)); mx.lineTo(x1 - 14 * Math.cos(a + .4), y1 - 14 * Math.sin(a + .4)); mx.closePath(); mx.fill();
      mx.font = "600 14px system-ui, sans-serif"; mx.lineWidth = 4; mx.strokeStyle = "rgba(0,0,0,.7)";
      mx.strokeText(label, (x0 + x1) / 2 + 8, (y0 + y1) / 2 - 8); mx.fillText(label, (x0 + x1) / 2 + 8, (y0 + y1) / 2 - 8);
    };
    line(mPts.shadow, "#ffb547", "shadow"); line(mPts.ref, "#4fc3f7", "reference");
  }
  mc.addEventListener("click", (e) => {
    if (!mImg || !mMode) return;
    const r = mc.getBoundingClientRect(), k = +mc.dataset.k, p = [(e.clientX - r.left) / k, (e.clientY - r.top) / k];
    const arr = mPts[mMode]; if (arr.length >= 2) arr.length = 0; arr.push(p);
    if (mMode === "shadow" && arr.length === 2 && mPts.ref.length < 2) setMode("ref");
    mDraw(); mCompute();
  });
  window.addEventListener("resize", mDraw);
  mDraw();                                        // no image yet: no empty box
  ["mBearing", "mRefLen", "mHeight"].forEach((id) => $(id).addEventListener("input", mCompute));
  function mCompute() {
    mLast = null; $("mUse").disabled = true;
    const need = [];
    if (!mImg) need.push("choose an image");
    if (mPts.shadow.length < 2) need.push("draw the shadow");
    if (mPts.ref.length < 2) need.push("draw the reference line");
    const b = $("mBearing").value.trim() === "" ? NaN : +$("mBearing").value;
    if (!(b >= 0 && b <= 360)) need.push("give the reference line's bearing");
    if (need.length) { $("mResult").textContent = need.length && mImg ? "To get a direction: " + need.join(", ") + "." : ""; return; }
    const kScreen = mc.getBoundingClientRect().width / mImg.naturalWidth || 1, clickErr = 2 / kScreen;   // 2 screen pixels, in image pixels
    const tooShort = ["shadow", "ref"].filter((k) => Math.hypot(mPts[k][1][0] - mPts[k][0][0], mPts[k][1][1] - mPts[k][0][1]) * kScreen < 15);
    if (tooShort.length) { $("mResult").textContent = `The ${tooShort.map((k) => k === "ref" ? "reference line" : "shadow").join(" and ")} is too short to measure on screen. Pick a longer one, or zoom the page in.`; return; }
    const m = S.measureOnImage(mPts.shadow, mPts.ref, b, clickErr), refLen = +$("mRefLen").value, height = +$("mHeight").value;
    let t = `Shadow direction: ${fmt(m.az)}° ± ${m.margin}°. The margin covers clicks up to 2 screen pixels out; add your uncertainty in reading the map bearing, and widen it if the shadow's tip is unclear.`;
    if (m.margin > 15) t += " That margin is wide: a longer shadow or reference line would narrow it.";
    mLast = { az: m.az, margin: m.margin };
    if (refLen > 0) {
      const shadowM = m.shadowPx * refLen / m.refPx; mLast.shadowM = shadowM; t += ` Shadow length: about ${fmt(shadowM)} m.`;
      if (height > 0) {
        const el = Math.atan2(height, shadowM), rel = 2 * clickErr / m.shadowPx + 2 * clickErr / m.refPx;   // relative length error from the clicks
        const elMargin = Math.max(2, Math.ceil(Math.sin(2 * el) / 2 * rel * 180 / Math.PI + 1));
        mLast.height = height; mLast.elMargin = elMargin;
        t += ` With an object ${fmt(height)} m tall, the sun was about ${fmt(el * 180 / Math.PI)}° ± ${elMargin}° high (widen this for any doubt about the map length or the object's height).`;
      }
    }
    $("mResult").textContent = t; $("mUse").disabled = false;
  }
  $("mUse").onclick = () => {
    if (!mLast) return;
    $("az").value = +mLast.az.toFixed(1); $("tol").value = mLast.margin;
    if (mLast.height && mLast.shadowM) { $("h").value = mLast.height; $("len").value = +mLast.shadowM.toFixed(2); $("rtol").value = mLast.elMargin; }
    else { $("h").value = ""; $("len").value = ""; }
    status("The measured shadow is in the check. Add the place, date and time zone if they're missing, then press Check.", "ok");
    $("form").scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // ---- 2. the check
  function readForm() {
    const num = (id) => { const v = $(id).value.trim(); return v === "" ? null : +v; };
    const q = { lat: num("lat"), lon: num("lon"), date: $("date").value, tz: $("tz").value.trim(), shadowAz: num("az"),
      tolerance: num("tol"), h: num("h"), len: num("len"), ratioTolerance: num("rtol"), place: $("place").value.trim(),
      claimed: $("claimed").value, date2: $("date2").value === $("date").value ? "" : $("date2").value };
    const errs = [];
    if (q.lat === null || q.lon === null || Math.abs(q.lat) > 90 || Math.abs(q.lon) > 180) errs.push("a latitude (−90 to 90) and longitude (−180 to 180)");
    if (!/^\d{4}-\d\d-\d\d$/.test(q.date)) errs.push("the local date");
    else if (q.date2 && (!/^\d{4}-\d\d-\d\d$/.test(q.date2) || S.daysBetween(q.date, q.date2) < 1 || S.daysBetween(q.date, q.date2) > 365))
      errs.push("a second date after the first and no more than a year later (or leave it empty)");
    if (!q.tz || S.zoneOffset(q.tz, Date.now()) === null) errs.push("a time zone, as an offset like +03:00 or a name like Africa/Nairobi");
    if (q.shadowAz !== null && !(q.shadowAz >= 0 && q.shadowAz <= 360)) errs.push("a shadow direction between 0 and 360°");
    if ((q.h === null) !== (q.len === null) || (q.h !== null && !(q.h > 0 && q.len > 0))) errs.push("both the object's height and its shadow's length (more than 0)");
    if (q.shadowAz !== null && !(q.tolerance > 0 && q.tolerance <= 90)) errs.push("a direction margin between 0 and 90°");
    if (q.h !== null && !(q.ratioTolerance > 0 && q.ratioTolerance <= 45)) errs.push("a sun-height margin between 0 and 45°");
    if (q.shadowAz === null && q.h === null) errs.push("the shadow's direction, or the object's height and the shadow's length");
    q.elev = q.h ? Math.atan2(q.h, q.len) * 180 / Math.PI : null;
    return { q, errs };
  }

  // Every tested time becomes a moment (UTC), then is shown as a local time in the chosen zone.
  function timesToTest(q, to) {
    const out = [], [Y, M, D] = q.date.split("-").map(Number);
    if (q.claimed) {
      const [h, m] = q.claimed.split(":").map(Number), st = S.localStatus(q.date, h * 60 + m, q.tz);
      out.push({ label: "Claimed time", utcMs: S.localToUtc(q.date, h * 60 + m, q.tz),
        notes: st === "missing" ? ["this local time doesn't exist on this date: the clocks skipped it"] : st === "twice" ? ["this local time happens twice on this date (the clocks went back); the first is tested"] : [] });
    }
    for (const t of fileTimes) {
      const notes = [];
      let u = t.utcMs;
      if (u === undefined) {                 // camera clock: its own recorded offset if there is one, else the chosen zone
        const zoneOff = t.zone ? S.parseOffset(t.zone) : null, [y, mo, d] = t.date.split("-").map(Number);
        if (zoneOff !== null) { u = Date.UTC(y, mo - 1, d) + t.minute * 60000 - zoneOff * 60000; notes.push(`read with the ${offLabel(zoneOff)} offset the file records`); }
        else { u = S.localToUtc(t.date, t.minute, q.tz); notes.push("no time zone in the file: assumes the camera clock was set to the chosen zone"); }
      }
      out.push({ label: t.label, utcMs: u, notes });
    }
    for (const c of out) {
      const off = S.zoneOffset(q.tz, c.utcMs), l = new Date(c.utcMs + off * 60000);
      c.localDate = l.toISOString().slice(0, 10); c.minute = l.getUTCHours() * 60 + l.getUTCMinutes() + l.getUTCSeconds() / 60;
      c.otherDay = c.localDate < q.date || c.localDate > (to || q.date);
      if (c.otherDay) c.notes.push(`that is ${longDate(c.localDate)} in the chosen zone, outside the ${to ? "dates" : "date"} checked; it is tested against that day's sun and left off the chart`);
    }
    return out;
  }

  function run(e) {
    if (e) { e.preventDefault(); $("exBox").hidden = true; }        // the user's own check: no longer the example
    const { q, errs } = readForm();
    if (errs.length) { status("Please give " + errs.join("; ") + ".", "err"); return; }
    const day = S.analyseDay(q);
    if (!day) { status("Unknown time zone.", "err"); return; }
    const range = q.date2 ? S.analyseRange(q, q.date, q.date2) : null;
    const checks = timesToTest(q, q.date2).filter((t) => !(range && t.label === "Claimed time")).map((t) => ({ ...t, r: S.checkInstant(q, t.utcMs) }));
    const claimed = range && q.claimed ? claimedDates(q, range) : null;
    render(q, day, checks, range, claimed);
    const link = location.origin + location.pathname + "#" + encodeState(q);
    $("link").value = link;
    try { history.replaceState(null, "", "#" + encodeState(q)); } catch (_) { /* sandboxed frame: fine */ }
    status("Done. Nothing was uploaded.", "ok");
  }
  $("form").addEventListener("submit", run);

  function render(q, day, checks, range, claimed) {
    const off0 = S.zoneOffset(q.tz, S.localToUtc(q.date, 12 * 60, q.tz));
    const zone = /^[+-]|^(utc|gmt|z)$/i.test(q.tz) ? offLabel(off0) : `${q.tz} (${offLabel(off0)} at noon)`;
    const measured = [q.shadowAz !== null ? `shadow pointing ${fmt(q.shadowAz)}° ± ${fmt(q.tolerance)}°` : "",
      q.elev !== null ? `height-to-shadow ratio giving a sun ${fmt(q.elev)}° ± ${fmt(q.ratioTolerance)}° high` : ""].filter(Boolean).join(" and ");
    const win = day.windows.map((w) => `<b>${hm(w.from)}–${hm(w.to)}</b>`).join(" and ");
    const nFit = checks.filter((c) => c.r.fits).length;
    const title = !checks.length ? (day.windows.length ? "Times that fit the shadow" : "No time on this date fits the shadow")
      : nFit === checks.length ? (checks.length === 1 ? "The tested time is consistent with the shadow" : "The tested times are consistent with the shadow")
      : nFit === 0 ? (checks.length === 1 ? "The tested time doesn't fit the shadow" : "None of the tested times fit the shadow")
      : "Some tested times don't fit the shadow";
    let h = `<p class="v-title">${range ? rangeTitle(q, range, claimed) + (checks.some((c) => !c.r.fits) ? "; a time from the file doesn't fit" : "") : title}</p>`;
    if (range) h += rangeSummary(q, range, zone, claimed);
    else {
    h += `<p>${day.windows.length ? `Times that fit: ${win} local time` : "No time on this date fits. Check the direction (from the object towards the shadow's tip), the date, the place and the margins."}
      on ${esc(longDate(q.date))}${q.place ? ` in ${esc(q.place)}` : ""} (${esc(zone)}), for a ${esc(measured)}.</p>`;
    }
    if (checks.length) h += `<ul class="checks">${checks.map((c) => `<li><span class="tag ${c.r.fits ? "fit" : "nofit"}">${c.r.fits ? "FITS" : "DOESN'T FIT"}</span>
      <b>${esc(c.label)} ${hm(c.minute)}${c.otherDay ? ` on ${esc(longDate(c.localDate))}` : ""}</b>: ${explain(q, c.r)}${c.notes.length ? ` <span class="note">(${esc(c.notes.join("; "))})</span>` : ""}</li>`).join("")}</ul>`;
    const notes = [];
    const days = range || [day];
    if (days.some((d) => d.windows.some((w) => w.el1 < 3 || w.el2 < 3)) || (q.elev !== null && q.elev < 5) || checks.some((c) => Math.abs(c.r.sunEl) < 3))
      notes.push("The sun is within a few degrees of the horizon here, where refraction (ignored in the maths) shifts its apparent height and direction: treat results near sunrise and sunset as rough.");
    if (q.elev === null && days.some((d) => d.windows.some((w) => w.to - w.from > 120))) notes.push("Direction alone fits for a long time here. A height-to-shadow ratio, or a second shadow, would narrow it.");
    if (q.shadowAz === null && days.some((d) => d.windows.length === 2)) notes.push("Shadow length alone usually fits two times of day, one before and one after solar noon; its direction would tell which.");
    if (days.some((d) => d.sunrise === null)) notes.push(range ? "The sun doesn't rise on some of these dates at this place." : "The sun doesn't rise on this date at this place.");
    notes.push("A fit means the shadow is consistent with that time, not that the photo was taken then. A time that doesn't fit is strong evidence against it, if the place, date, time zone and measurement are right (true north, a vertical object on level ground, no lens or perspective distortion).");
    h += notes.map((n) => `<p class="note">${esc(n)}</p>`).join("");
    $("verdict").innerHTML = h;
    const claimFails = claimed && !claimed.length;
    $("verdict").className = "verdict " + (checks.some((c) => !c.r.fits) || claimFails ? "tone-red" : (range ? range.some((d) => d.windows.length) : day.windows.length) ? "tone-green" : "tone-amber");
    $("day").innerHTML = range ? heatChart(q, range, zone) : dayChart(q, day, checks, zone);
    $("compass").innerHTML = compass(q, day, checks, range);
    $("out").hidden = false;
  }
  const fmt = (x) => (Math.round(x * 10) / 10).toString();
  const shortDate = (d) => { const [, m, dd] = d.split("-").map(Number); return `${dd} ${MON[m - 1]}`; };
  const runText = (runs) => runs.map(([a, b]) => a === b ? shortDate(a) : `${shortDate(a)}–${shortDate(b)}`).join(", ");
  function claimedDates(q, range) {
    const [h, m] = q.claimed.split(":").map(Number);
    return range.filter((d) => { const r = S.checkTime({ ...q, date: d.date }, h * 60 + m); return r && r.fits; }).map((d) => d.date);
  }
  function rangeTitle(q, range, claimed) {
    if (claimed) { const n = claimed.length; return n === 0 ? "The claimed time doesn't fit the shadow on any date tested" : n === range.length ? "The claimed time is consistent with the shadow on every date tested" : "The claimed time fits the shadow on some dates only"; }
    return range.some((d) => d.windows.length) ? "Dates and times that fit the shadow" : "No date or time in this range fits the shadow";
  }
  function rangeSummary(q, range, zone, claimed) {
    const fit = range.filter((d) => d.windows.length), measured = [q.shadowAz !== null ? `a shadow pointing ${fmt(q.shadowAz)}° ± ${fmt(q.tolerance)}°` : "",
      q.elev !== null ? `a sun ${fmt(q.elev)}° ± ${fmt(q.ratioTolerance)}° high` : ""].filter(Boolean).join(" and ");
    let h = `<p>Tested every day from ${esc(longDate(q.date))} to ${esc(longDate(q.date2))} (${range.length} days)${q.place ? ` in ${esc(q.place)}` : ""}, for ${esc(measured)}.
      Some time fits on <b>${fit.length} of ${range.length} days</b>${fit.length && fit.length < range.length ? `: ${esc(runText(S.dateRuns(fit.map((d) => d.date))))}` : ""}.</p>`;
    if (q.claimed) {
      const ok = claimed, [hh, mm] = q.claimed.split(":").map(Number);
      h += `<ul class="checks"><li><span class="tag ${ok.length ? "fit" : "nofit"}">${ok.length ? `FITS ON ${ok.length} OF ${range.length} DAYS` : "DOESN'T FIT"}</span>
        <b>Claimed time ${hm(hh * 60 + mm)}</b>: ${ok.length ? `fits on ${esc(runText(S.dateRuns(ok)))}.` : "doesn't fit on any date in the range."}</li></ul>`;
    }
    h += `<details><summary>Times that fit, day by day (${esc(zone)})</summary><table class="days">${range.map((d) => `<tr><td>${esc(longDate(d.date))}</td><td>${d.windows.length ? d.windows.map((w) => `${hm(w.from)}–${hm(w.to)}`).join(", ") : "none"}</td></tr>`).join("")}</table></details>`;
    return h;
  }
  function explain(q, r) {
    if (r.sunEl <= S.HORIZON) return "the sun was below the horizon, so there were no sun shadows.";
    const low = r.sunEl <= 0 ? " The sun was right at the horizon, visible only because of refraction." : "";
    const parts = [];
    if (r.dirOff !== null) parts.push(`shadows would point ${fmt(r.shadowAz)}°, ${fmt(r.dirOff)}° from the measured ${fmt(q.shadowAz)}°`);
    if (r.elOff !== null) parts.push(`the sun would be ${fmt(r.sunEl)}° high, ${fmt(r.elOff)}° from the ${fmt(q.elev)}° the ratio gives`);
    return esc(parts.join("; ") + "." + low);
  }

  // ---- charts (SVG strings; every text value is escaped)
  const C = { ink: "#1c2024", muted: "#6b7480", line: "#d5dae0", sun: "#d97706", fit: "#1f9d55", no: "#d03a3a", sky: "#eaf3fb", night: "#e9ecf0" };
  function dayChart(q, day, checks, zone) {
    const W = 720, H = 316, L = 46, Rr = 16, T = 40, B = 62, w = W - L - Rr, h = H - T - B;
    const x = (m) => L + m / 1440 * w, y = (el) => T + (90 - Math.max(-12, Math.min(90, el))) / 102 * h;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui,Segoe UI,sans-serif" role="img" aria-label="Sun height through the day, with the times that fit the shadow">`;
    s += `<rect width="${W}" height="${H}" fill="#fff"/><text x="${L}" y="22" font-size="15" font-weight="700" fill="${C.ink}">Sun height through the day · ${esc(longDate(q.date))}</text>`;
    s += `<rect x="${L}" y="${T}" width="${w}" height="${y(0) - T}" fill="${C.sky}"/><rect x="${L}" y="${y(0)}" width="${w}" height="${T + h - y(0)}" fill="${C.night}"/>`;
    for (const wd of day.windows) s += `<rect x="${x(wd.from)}" y="${T}" width="${Math.max(2, x(wd.to + 1) - x(wd.from))}" height="${h}" fill="${C.fit}" opacity=".22"/>`;
    for (let el = 0; el <= 90; el += 30) s += `<line x1="${L}" x2="${L + w}" y1="${y(el)}" y2="${y(el)}" stroke="${C.line}"/><text x="${L - 6}" y="${y(el) + 4}" text-anchor="end" font-size="11" fill="${C.muted}">${el}°</text>`;
    for (let hr = 0; hr <= 24; hr += 3) s += `<line x1="${x(hr * 60)}" x2="${x(hr * 60)}" y1="${T + h}" y2="${T + h + 5}" stroke="${C.muted}"/><text x="${x(hr * 60)}" y="${T + h + 18}" text-anchor="middle" font-size="11" fill="${C.muted}">${String(hr).padStart(2, "0")}:00</text>`;
    if (q.elev !== null) s += `<rect x="${L}" y="${y(q.elev + q.ratioTolerance)}" width="${w}" height="${y(q.elev - q.ratioTolerance) - y(q.elev + q.ratioTolerance)}" fill="${C.sun}" opacity=".15"/>`;
    s += `<polyline fill="none" stroke="${C.sun}" stroke-width="2.5" points="${day.samples.map(([m, , el]) => `${x(m).toFixed(1)},${y(el).toFixed(1)}`).join(" ")}"/>`;
    checks.filter((c) => !c.otherDay).forEach((c, i) => {
      const col = c.r.fits ? C.fit : C.no, xx = x(c.minute);
      s += `<line x1="${xx}" x2="${xx}" y1="${T}" y2="${T + h}" stroke="${col}" stroke-width="2" stroke-dasharray="5 3"/>`;
      s += `<text x="${Math.min(L + w - 4, Math.max(L + 4, xx + 4))}" y="${T + 14 + i * 14}" font-size="11" fill="${col}" text-anchor="${xx > L + w * .75 ? "end" : "start"}">${esc(c.label)} ${hm(c.minute)}</text>`;
    });
    s += `<text x="${L}" y="${H - 22}" font-size="11" fill="${C.muted}">Local time, ${esc(zone)}. Green: times that fit the shadow.</text>`
      + `<text x="${L}" y="${H - 8}" font-size="11" fill="${C.muted}">${q.place ? esc(q.place.slice(0, 70)) + " · " : ""}${fmt(q.lat)}, ${fmt(q.lon)} · Made with photo-time-check</text>`;
    return s + "</svg>";
  }
  // a range of dates: one row per day, green where the shadow fits
  function heatChart(q, range, zone) {
    const n = range.length, W = 720, L = 70, Rr = 16, T = 40, rowH = Math.max(2, Math.min(16, 360 / n)), h = rowH * n, H = T + h + 48, w = W - L - Rr;
    const x = (m) => L + m / 1440 * w;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui,Segoe UI,sans-serif" role="img" aria-label="Times that fit the shadow on each date tested">`;
    s += `<rect width="${W}" height="${H}" fill="#fff"/><text x="${L}" y="22" font-size="15" font-weight="700" fill="${C.ink}">Times that fit, ${esc(q.date.slice(0, 4) === q.date2.slice(0, 4) ? shortDate(q.date) : longDate(q.date))} to ${esc(longDate(q.date2))}</text>`;
    const every = Math.ceil(n / Math.floor(h / 14));
    range.forEach((d, i) => {
      const y = T + i * rowH;
      if (d.sunrise !== null) s += `<rect x="${x(d.sunrise)}" y="${y}" width="${x(d.sunset + 1) - x(d.sunrise)}" height="${Math.max(1, rowH - (rowH > 4 ? 1 : 0))}" fill="${C.sky}"/>`;
      for (const wd of d.windows) s += `<rect x="${x(wd.from)}" y="${y}" width="${Math.max(1.5, x(wd.to + 1) - x(wd.from))}" height="${Math.max(1, rowH - (rowH > 4 ? 1 : 0))}" fill="${C.fit}"/>`;
      if (i % every === 0) s += `<text x="${L - 6}" y="${y + Math.min(rowH, 12) - 1}" text-anchor="end" font-size="10" fill="${C.muted}">${esc(shortDate(d.date))}</text>`;
    });
    for (let hr = 0; hr <= 24; hr += 3) s += `<line x1="${x(hr * 60)}" x2="${x(hr * 60)}" y1="${T}" y2="${T + h + 5}" stroke="${C.line}"/><text x="${x(hr * 60)}" y="${T + h + 18}" text-anchor="middle" font-size="11" fill="${C.muted}">${String(hr).padStart(2, "0")}:00</text>`;
    if (q.claimed) { const [hh, mm] = q.claimed.split(":").map(Number), xx = x(hh * 60 + mm); s += `<line x1="${xx}" x2="${xx}" y1="${T}" y2="${T + h}" stroke="${C.no}" stroke-width="2" stroke-dasharray="5 3"/><text x="${xx + 4}" y="${T - 4}" font-size="11" fill="${C.no}">Claimed ${hm(hh * 60 + mm)}</text>`; }
    s += `<text x="${L}" y="${H - 8}" font-size="11" fill="${C.muted}">Local time, ${esc(zone)}. Green: fits the shadow. Pale blue: sun up. Made with photo-time-check.</text>`;
    return s + "</svg>";
  }
  function compass(q, day, checks, range) {
    const W = 420, H = 300, cx = 210, cy = 150, R0 = 100;
    const pt = (az, r) => [cx + r * Math.sin(az * Math.PI / 180), cy - r * Math.cos(az * Math.PI / 180)];
    let s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui,Segoe UI,sans-serif" role="img" aria-label="Compass: the sun's path and the measured shadow direction">`;
    s += `<rect width="${W}" height="${H}" fill="#fff"/><text x="16" y="22" font-size="15" font-weight="700" fill="${C.ink}">Sun path and shadow · ${esc(shortDate(q.date))}${range ? " (first date)" : ""}</text>`;
    for (const r of [R0, R0 * 2 / 3, R0 / 3]) s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.line}"/>`;
    [["N", 0], ["E", 90], ["S", 180], ["W", 270]].forEach(([l, a]) => { const [px, py] = pt(a, R0 + 14); s += `<text x="${px}" y="${py + 4}" text-anchor="middle" font-size="12" font-weight="700" fill="${C.muted}">${l}</text>`; });
    if (q.shadowAz !== null) {
      const a0 = q.shadowAz - q.tolerance, a1 = q.shadowAz + q.tolerance, [x0, y0] = pt(a0, R0), [x1, y1] = pt(a1, R0);
      s += `<path d="M${cx},${cy} L${x0},${y0} A${R0},${R0} 0 ${2 * q.tolerance > 180 ? 1 : 0} 1 ${x1},${y1} Z" fill="${C.ink}" opacity=".12"/>`;
      const [tx, ty] = pt(q.shadowAz, R0); s += `<line x1="${cx}" y1="${cy}" x2="${tx}" y2="${ty}" stroke="${C.ink}" stroke-width="3"/>`;
      const [lx, ly] = pt(q.shadowAz, R0 * .6), [nx, ny] = [Math.cos(q.shadowAz * Math.PI / 180), Math.sin(q.shadowAz * Math.PI / 180)];   // label beside the line, not on it
      s += `<text x="${(lx + 12 * nx).toFixed(1)}" y="${(ly + 12 * ny + 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="${C.ink}">shadow</text>`;
    }
    const up = day.samples.filter(([, , el]) => el > 0);   // sun path: the centre is straight overhead, the rim is the horizon
    const P = ([, az, el]) => pt(az, R0 * (1 - el / 90));
    if (up.length) s += `<polyline fill="none" stroke="${C.sun}" stroke-width="2.5" points="${up.map((p) => P(p).map((v) => v.toFixed(1)).join(",")).join(" ")}"/>`;
    for (const p of up) if (p[0] % 120 === 0) { const [px, py] = P(p); s += `<circle cx="${px}" cy="${py}" r="3" fill="${C.sun}"/><text x="${px + 5}" y="${py - 4}" font-size="10" fill="${C.muted}">${hm(p[0]).slice(0, 2)}h</text>`; }
    checks.forEach((c) => { if (!c.otherDay && c.r.sunEl > 0) { const [px, py] = pt(c.r.sunAz, R0 * (1 - c.r.sunEl / 90)); s += `<circle cx="${px}" cy="${py}" r="6" fill="none" stroke="${c.r.fits ? C.fit : C.no}" stroke-width="2.5"/>`; } });
    s += `<text x="16" y="${H - 22}" font-size="11" fill="${C.muted}">Orange: the sun's path (centre = overhead, rim = horizon).</text>`
      + `<text x="16" y="${H - 8}" font-size="11" fill="${C.muted}">Circles: the sun at the tested times. Grey: the measured shadow.</text>`;
    return s + "</svg>";
  }

  // ---- PNG of both charts
  $("png").onclick = () => {
    const a = $("day").querySelector("svg"), b = $("compass").querySelector("svg"); if (!a || !b) return;
    const ser = (el) => new XMLSerializer().serializeToString(el);   // valid XML, whatever was typed into the form
    const ha = a.viewBox.baseVal.height, hb = b.viewBox.baseVal.height, W = 720 + 420, H = Math.max(ha, hb);   // each chart at its own height
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${H * 2}" viewBox="0 0 ${W} ${H}" font-family="system-ui,Segoe UI,sans-serif"><rect width="${W}" height="${H}" fill="#fff"/>`
      + `<g>${ser(a).replace("<svg ", `<svg x="0" width="720" height="${ha}" `)}</g><g>${ser(b).replace("<svg ", `<svg x="720" width="420" height="${hb}" `)}</g></svg>`;
    const img = new Image();
    img.onerror = () => status("Couldn't make the PNG in this browser.", "err");
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = W * 2; c.height = H * 2; c.getContext("2d").drawImage(img, 0, 0);
      c.toBlob((bl) => { const u = URL.createObjectURL(bl), l = document.createElement("a"); l.href = u; l.download = `photo-time-check-${$("date").value || "chart"}.png`; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); });
    };
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  };

  // ---- link: the form inputs (never the photo, nor the camera and GPS times read from it) in the address after "#"
  const KEYS = { lat: "lat", lon: "lon", date: "date", date2: "to", tz: "tz", az: "az", tol: "tol", h: "h", len: "len", rtol: "rtol", claimed: "t", place: "place" };
  function encodeState() { const p = new URLSearchParams(); for (const [id, k] of Object.entries(KEYS)) { const v = $(id).value.trim(); if (v) p.set(k, v); } return p.toString(); }
  function loadState(str) {
    const p = new URLSearchParams(str); let any = false;
    for (const [id, k] of Object.entries(KEYS)) if (p.has(k)) { $(id).value = p.get(k).slice(0, 100); any = true; }
    return any;
  }
  $("link").addEventListener("focus", (e) => e.target.select());

  // ---- start: a shared link, or one of the examples (all invented; the images are drawings in examples.js)
  const fill = (o) => { for (const [id, v] of Object.entries(o)) $(id).value = v; };
  const NAIROBI = { lat: "-1.2864", lon: "36.8172", tz: "+03:00" };
  const dataUrlFile = (url, name) => { const b = atob(url.split(",")[1]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new File([u], name, { type: "image/jpeg" }); };
  const EXAMPLES = {
    direction: () => { fill({ ...NAIROBI, date: "2026-08-10", az: "250", tol: "6", claimed: "16:30", place: "Nairobi, Kenya (invented example)" }); run(); exampleNote("An invented scene in Nairobi on 10 Aug 2026. Its pole's shadow was found to point 250° (± 6°) by lining the scene up with a map; that number is typed into the check and tested against a claimed 16:30.", window.PTC_EXAMPLES.photo); },
    length: () => { fill({ lat: "51.5007", lon: "-0.1246", tz: "Europe/London", date: "2026-06-21", h: "1.8", len: "2.4", rtol: "2", claimed: "09:00", place: "London, UK (invented example)" }); run(); exampleNote("An invented scene in London on 21 June 2026. The post is known to be 1.8 m tall and its shadow was measured at 2.4 m on the ground; those numbers are typed into the check and tested against a claimed 09:00.", window.PTC_EXAMPLES.scenes.length); },
    range: () => { fill({ ...NAIROBI, date: "2026-08-01", date2: "2026-08-31", az: "250", tol: "6", claimed: "08:00", place: "Nairobi, Kenya (invented example)" }); run(); exampleNote("The same invented Nairobi scene and its 250° shadow, but the date is unknown, so every day of August is tested against a claimed 08:00.", window.PTC_EXAMPLES.photo); },
    photo: () => openFile(dataUrlFile(window.PTC_EXAMPLES.photo, "example-photo.jpg"), () => {
      useMeta(); fill({ az: "250", tol: "6", place: "Nairobi, Kenya (invented example)" }); run();
      exampleNote("The same invented Nairobi scene, saved with invented metadata that says it was taken at 16:31. Its metadata is read in panel 1 and its 250° shadow is typed in; both file times are tested.", window.PTC_EXAMPLES.photo);
      $("out").scrollIntoView({ behavior: "smooth", block: "start" }); }),
    measure: () => setMeasureImage(window.PTC_EXAMPLES.topdown, "Example: an invented straight-down image (a drawing). The points are placed; redraw them to try it.", () => {
      const m = window.PTC_EXAMPLES.measure;
      mPts = { shadow: m.shadow.map((p) => p.slice()), ref: m.ref.map((p) => p.slice()) }; setMode(null);
      fill({ mBearing: m.bearing, mRefLen: m.refLen, mHeight: m.height }); mDraw(); mCompute(); $("mUse").click();
      fill({ ...NAIROBI, date: "2026-08-10", claimed: "08:30", place: "Nairobi, Kenya (invented example)" }); run();
      exampleNote("An invented straight-down image. The pole's shadow and a road were measured on it in the panel below, giving the shadow's direction, its length and the sun's height; tested against 08:30.", window.PTC_EXAMPLES.topdown);
      $("measure").scrollIntoView({ behavior: "smooth", block: "start" }); }),
  };
  // Clicking an example runs it in place. Reloading the page with ?demo=... would drop the access token a private
  // Hugging Face Space keeps in the address, so the links are only used when opened in a new tab.
  // the example's description, with a picture of its input, at the top of the result
  function exampleNote(t, img) { status(t, "ok"); $("exNote").textContent = t; $("exImg").src = img; $("exBox").hidden = false; }
  function resetAll() {
    $("exBox").hidden = true;
    $("form").reset(); $("tol").value = 5; $("rtol").value = 2; $("where").value = "";
    ["mBearing", "mRefLen", "mHeight"].forEach((id) => ($(id).value = ""));
    fileTimes = []; meta = null; listFileTimes(); $("file").value = ""; $("mFile").value = "";
    $("meta").innerHTML = `<p class="note">The time and place fields from the photo's metadata will appear here.</p>`;
    $("thumb").hidden = true; mImg = null; mPts = { shadow: [], ref: [] }; mLast = null; mDraw(); $("mResult").textContent = "";
    $("mImgInfo").textContent = "Choose a straight-down image."; lastPhoto = null; $("mUsePhoto").disabled = true; $("out").hidden = true; status("");
  }
  document.querySelectorAll("a[data-demo]").forEach((a) => a.addEventListener("click", (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;      // a new tab: let the link work
    e.preventDefault(); resetAll(); EXAMPLES[a.dataset.demo]();
    if (a.dataset.demo !== "photo" && a.dataset.demo !== "measure") $("out").scrollIntoView({ behavior: "smooth", block: "start" });
  }));
  const demo = new URLSearchParams(location.search).get("demo");
  if (demo !== null && window.PTC_EXAMPLES) (EXAMPLES[demo] || EXAMPLES.direction)();
  else if (location.hash.length > 1 && loadState(location.hash.slice(1))) run();

  window.__PTC_TEST = { parseWhere, readForm, run };
})();
