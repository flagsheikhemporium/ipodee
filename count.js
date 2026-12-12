// Visit counter (GoatCounter, no cookies). Our own few lines instead of a third-party script.
// Sends only: which page of Gelert was opened ("/" or "/t/<tool>"), and the website a visitor came from (its name only).
// Never sends files, searches, codes, coordinates, case notes or anything typed. Off when the browser asks not to be
// tracked (Do Not Track or Global Privacy Control), and off on any copy run locally or elsewhere.
(() => {
  "use strict";
  const ENDPOINT = "https://gelert.goatcounter.com/count";
  if (location.hostname !== "gelert.osintjourno.com") return;
  if (navigator.doNotTrack === "1" || window.doNotTrack === "1" || navigator.globalPrivacyControl === true) return;
  let ref = "";
  try { const r = new URL(document.referrer); if (r.hostname && r.hostname !== location.hostname) ref = r.hostname; } catch {}
  let last = "";
  function send() {
    const m = /^#\/t\/([a-z0-9-]+)/.exec(location.hash);
    const path = m ? `/t/${m[1]}` : "/";
    if (path === last) return; last = path;
    const q = new URLSearchParams({ p: path, r: ref, rnd: Math.random().toString(36).slice(2) });
    ref = "";   // the referrer belongs to the first page view only
    fetch(`${ENDPOINT}?${q}`, { method: "GET", mode: "no-cors", credentials: "omit", referrerPolicy: "no-referrer", keepalive: true }).catch(() => {});
  }
  window.addEventListener("hashchange", send);
  send();
})();
