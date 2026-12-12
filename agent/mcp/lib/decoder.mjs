// id-decoder: what a ship or aircraft identifier says, with sources and limits.
// Pure functions, no network. Works in the browser and in Node (tests). Data tables are passed in (see data/).

export const norm = (s) => String(s || "").trim().toUpperCase().replace(/\s+/g, " ");

const fact = (label, value, source) => ({ label, value, source });

// ---------------------------------------------------------------- MMSI (ITU-R M.585)
export function decodeMMSI(raw, data) {
  const s = norm(raw).replace(/^MMSI[:\s]*/, "").replace(/[\s-]/g, "");
  if (!/^\d+$/.test(s)) return null;
  const { mid, mmsi } = data;
  const out = { type: "MMSI", input: s, title: "MMSI (Maritime Mobile Service Identity)", verdict: "info", facts: [], cautions: [], sources: [mmsi.source_document || mmsi.source] };
  if (s.length !== 9) {
    out.verdict = "warn";
    out.facts.push(fact("Format", `${s.length} digits; maritime identities have 9`, mmsi.source_document || mmsi.source));
    if (s === "1193046") out.cautions.push(sign(mmsi, "1193046"));
    return out;
  }
  // most specific prefix first
  const formats = [...mmsi.formats].filter((f) => !/12 characters/.test(f.pattern))
    .sort((a, b) => (b.prefix || "").length - (a.prefix || "").length);
  let f = formats.find((x) => x.prefix && (x.prefix === s || (x.prefix.length < 9 && s.startsWith(x.prefix))));
  if (!f) f = formats.find((x) => x.prefix === "");
  out.facts.push(fact("Kind of station", `${f.type} (pattern ${f.pattern})`, `${mmsi.version}, ${f.reference}`));
  if (/^Annex 2/.test(f.reference)) out.title = "Maritime identity (ITU-R M.585 Annex 2: a device identity, not an MMSI assignment)";
  if (f.mid_position) {
    const code = s.slice(f.mid_position[0], f.mid_position[1]);
    const country = mid.mids[code];
    if (country) {
      out.facts.push(fact("MID (country digits)", `${code}: ${country}`, mid.source_title || mid.source));
      out.verdict = "ok";
    } else {
      out.verdict = "warn";
      out.facts.push(fact("MID (country digits)", `${code}: not allocated to any country or area`, mid.source_title || mid.source));
      out.cautions.push(sign(mmsi, "not allocated"));
    }
    if (f.prefix === "" && !(+code >= 201 && +code <= 775)) out.cautions.push(sign(mmsi, "201-775"));
    if (f.prefix === "" && /^\d{3}0{6}$/.test(s)) { out.verdict = "warn"; out.cautions.push(sign(mmsi, "zeros")); }
  }
  if (s === "123456789" || s === "987654321") { out.verdict = "warn"; out.cautions.push(sign(mmsi, "123456789")); }
  out.cautions.push({ text: "An MMSI is typed into the transponder by its user. A valid number shows how it was formed, not which ship is using it: MMSIs are copied, shared and spoofed. Check the vessel's name, IMO number and call sign together.", source: null });
  return out;
}

function sign(mmsi, key) {
  const s = (mmsi.suspicious || []).find((x) => (x.sign + " " + x.detail).includes(key));
  return s ? { text: `${s.sign}. ${s.detail}`, source: (s.sources || [])[0] || null } : { text: key, source: null };
}

// ---------------------------------------------------------------- IMO ship number (check digit)
export function decodeIMO(raw) {
  const s = norm(raw).replace(/^IMO[:\s]*/, "");
  if (!/^\d{7}$/.test(s)) return null;
  const d = s.split("").map(Number);
  const sum = d.slice(0, 6).reduce((t, x, i) => t + x * (7 - i), 0);
  const ok = sum % 10 === d[6];
  const src = "IMO check-digit formula, as widely documented (no official IMO text gives it)";
  return {
    type: "IMO", input: s, title: "IMO ship identification number", verdict: ok ? "ok" : "warn", sources: [src],
    facts: [fact("Check digit", ok ? `valid (digits × 7,6,5,4,3,2 sum to ${sum}; last digit ${d[6]} matches)` :
      `INVALID: digits × 7,6,5,4,3,2 sum to ${sum}, so the last digit should be ${sum % 10}, not ${d[6]}`, src)],
    cautions: [{ text: ok ? "A valid check digit only means the number is well formed. Look it up in IMO GISIS or Equasis to see which ship it belongs to; ships keep their IMO number for life, through renames and new flags." :
      "Genuine IMO ship numbers are expected to pass this check. A failure usually means a typing error or a made-up number, or that this is an IMO company number, which uses a different check.", source: null }],
  };
}

// ---------------------------------------------------------------- Call signs (ITU RR Appendix 42 and Article 19)
const CH = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const SYM = "0123456789" + CH;

export function callsignIndex(series) {
  // every 3-character code in each range -> holder (third character A-Z)
  const idx = new Map();
  for (const r of series) {
    const [f, t] = [r.from, r.to];
    for (let a = SYM.indexOf(f[0]); a <= SYM.indexOf(t[0]); a++)
      for (let b = (a === SYM.indexOf(f[0]) ? SYM.indexOf(f[1]) : 0); b <= (a === SYM.indexOf(t[0]) ? SYM.indexOf(t[1]) : SYM.length - 1); b++)
        for (let c = (a === SYM.indexOf(f[0]) && b === SYM.indexOf(f[1]) ? CH.indexOf(f[2]) : 0);
             c <= (a === SYM.indexOf(t[0]) && b === SYM.indexOf(t[1]) ? CH.indexOf(t[2]) : 25); c++) {
          const k = SYM[a] + SYM[b] + CH[c];
          idx.set(k, [...new Set([...(idx.get(k) || []), r.country])]);
        }
  }
  return idx;
}

const FORMS = [
  [/^[A-Z0-9]{2}[A-Z]{2}$/, "ship station", "two characters and two letters", "No. 19.55"],
  [/^[A-Z0-9]{2}[A-Z]{2}[2-9]$/, "ship station", "two characters, two letters and one digit", "No. 19.55"],
  [/^[A-Z0-9][A-Z][2-9]\d{3}$/, "ship station", "two characters (the second a letter) and four digits", "No. 19.55"],
  [/^[A-Z0-9]{2}[A-Z][2-9]\d{3}$/, "ship station", "two characters, one letter and four digits", "No. 19.55"],
  [/^[A-Z0-9]{2}[A-Z]{3}$/, "aircraft station", "two characters and three letters", "No. 19.58"],
];

export function decodeCallsign(raw, data) {
  const s = norm(raw).replace(/^(CALL ?SIGN|CALLSIGN)[:\s]*/, "").replace(/[\s-]/g, "");
  if (!/^[A-Z0-9]{3,7}$/.test(s) || !/[A-Z]/.test(s) || !/^([A-Z]{2}|[A-Z]\d|\d[A-Z])/.test(s)) return null;
  const { callsigns, callsignIdx } = data;
  const src = "ITU table of international call sign series (Radio Regulations Appendix 42)";
  let holders;
  if (CH.includes(s[2])) holders = callsignIdx.get(s.slice(0, 3)) || [];
  else holders = [...new Set([...callsignIdx.entries()].filter(([k]) => k.startsWith(s.slice(0, 2))).flatMap(([, v]) => v))];
  let single = false;
  if (!holders.length && "BFGIKMNRW2".includes(s[0])) {   // RR No. 19.50.1: for these series the first character alone identifies the country
    holders = [...new Set([...callsignIdx.entries()].filter(([k]) => k[0] === s[0]).flatMap(([, v]) => v))];
    single = holders.length === 1;
  }
  const out = { type: "CALLSIGN", input: s, title: "International call sign", verdict: holders.length === 1 ? "ok" : "warn", facts: [], cautions: [], sources: [src] };
  if (!holders.length) out.facts.push(fact("Series", `${s.slice(0, 2)}…: not in the ITU table of allocated call sign series`, src));
  else if (holders.length === 1) out.facts.push(fact("Series allocated to", holders[0] + (single ? ` (for the ${s[0]} series the first character alone identifies the country)` : ""), single ? src + "; Radio Regulations No. 19.50.1" : src));
  else out.facts.push(fact("Series allocated to", `shared ("half series"); the third character decides: ${holders.join(" / ")}`, src));
  const forms = FORMS.filter(([re]) => re.test(s));
  if (forms.length) out.facts.push(fact("Form", forms.map((f) => `${f[2]}: matches ${f[1].startsWith("a") ? "an" : "a"} ${f[1]} call sign`).join("; "), `ITU Radio Regulations, Article 19, ${[...new Set(forms.map((f) => f[3]))].join(", ")}`));
  else out.facts.push(fact("Form", "does not match the ship or aircraft call sign forms in the Radio Regulations (it may be a land station, an amateur or a non-standard sign)", "ITU Radio Regulations, Article 19"));
  if (s[0] === "B" && holders.some((h) => /China/.test(h)) && "MNOPQUVWX".includes(s[1]))
    out.cautions.push({ text: "The ITU allocates the whole B series to China. In practice, stations in Taiwan use some B series (Wikipedia's 'ITU prefix' article lists BM–BQ and BU–BX). Check the station's own registry entry.", source: "https://en.wikipedia.org/wiki/ITU_prefix" });
  out.cautions.push({ text: "The series shows which country was allocated those letters, not who operates the station now. Look up a ship's call sign in the ITU MARS register.", source: "https://www.itu.int/mmsapp/" });
  return out;
}

// ---------------------------------------------------------------- ICAO 24-bit aircraft addresses (Annex 10 Vol III, Table 9-1)
const LET = "ABCDEFGHJKLMNPQRSTUVWXYZ";                 // 24 letters, no I or O (FAA N-numbers)
const NSIZE = [101711, 10111, 951, 35];                 // block sizes under 1, 2, 3, 4 leading digits

export function nToHex(n) {                             // "N628TS" -> "A835AF", or null
  const s = norm(n).replace(/^N/, "");
  const m = s.match(/^([1-9]\d{0,4})([A-HJ-NP-Z]{0,2})$/);
  if (!m || s.length > 5) return null;
  const [digits, suf] = [m[1], m[2]];
  if (digits.length === 5 && suf) return null;
  if (digits.length === 4 && suf.length > 1) return null;
  let off = (+digits[0] - 1) * NSIZE[0];
  for (let i = 1; i < digits.length; i++) off += i < 4 ? 601 + +digits[i] * NSIZE[i] : 25 + +digits[i];
  if (suf) {
    if (digits.length === 4) off += 1 + LET.indexOf(suf[0]);
    else { off += 1 + LET.indexOf(suf[0]) * 25; if (suf[1]) off += 1 + LET.indexOf(suf[1]); }
  }
  return (0xA00001 + off).toString(16).toUpperCase().padStart(6, "0");
}

export function hexToN(hex) {                           // "A835AF" -> "N628TS", or null outside A00001-ADF7C7
  let off = parseInt(hex, 16) - 0xA00001;
  if (!(off >= 0 && off <= 0xADF7C7 - 0xA00001)) return null;
  let out = "N" + (Math.floor(off / NSIZE[0]) + 1); off %= NSIZE[0];
  for (let level = 1; level <= 4; level++) {
    if (off === 0) return out;
    if (level < 4) {
      if (off <= 600) {                                  // a letter suffix
        off -= 1; out += LET[Math.floor(off / 25)]; const r = off % 25;
        return r ? out + LET[r - 1] : out;
      }
      off -= 601; out += Math.floor(off / NSIZE[level]); off %= NSIZE[level];
    } else {
      if (off <= 24) return out + LET[off - 1];         // single letter after 4 digits
      return out + (off - 25);                           // fifth digit
    }
  }
  return out;
}

export function decodeICAO(raw, data) {
  const s = norm(raw).replace(/^(ICAO|HEX|MODE ?S)[:\s]*/, "").replace(/^0X/, "");
  if (!/^[0-9A-F]{6}$/.test(s)) return null;
  const b = data.icao.blocks, v = parseInt(s, 16);
  const r = b.ranges.find((x) => v >= parseInt(x.start, 16) && v <= parseInt(x.end, 16));
  const src = "ICAO Annex 10, Vol. III, Table 9-1 (to Amendment 92)";
  const out = { type: "ICAO24", input: s, title: "ICAO 24-bit aircraft address (Mode S / ADS-B hex code)", verdict: r ? "ok" : "warn", facts: [], cautions: [], sources: [b.source] };
  if (v === 0 || v === 0xFFFFFF) { out.verdict = "warn"; out.keep = true; out.facts.push(fact("Address", "all zeros or all ones: not a valid aircraft address", src)); }
  else if (r) out.facts.push(fact("Allocated to", `${r.country} (block ${r.start}–${r.end})${r.note ? ". " + r.note : ""}`, src));
  else out.facts.push(fact("Allocated to", "no State: this address is outside every block in the ICAO table", src));
  const n = hexToN(s);
  if (n) out.facts.push(fact("US registration", `${n} (by the FAA's fixed N-number to address mapping)`, data.icao.n_number.source.split(" (")[0]));
  else if (r && /United States/.test(r.country)) out.facts.push(fact("US registration", "none: only A00001–ADF7C7 map to N-numbers", "FAA N-number to Mode S mapping"));
  out.cautions.push({ text: "The block shows the State that issued the address (normally the State of registry), not who flies the aircraft. Military aircraft use addresses from their State's block, and transponders can be mis-set: wrong, default and temporary addresses all occur.", source: null });
  if (n) out.cautions.push({ text: `Check the current owner in the FAA registry: registrations are reassigned, and an aircraft keeps its address only while it keeps the N-number.`, source: `https://registry.faa.gov/AircraftInquiry/Search/NNumberResult?nNumberTxt=${n}` });
  return out;
}

export function decodeNNumber(raw, data) {
  const s = norm(raw).replace(/[\s-]/g, "");
  if (!/^N[1-9]/.test(s)) return null;
  const hex = nToHex(s);
  if (!hex) return { type: "NNUMBER", input: s, title: "US aircraft registration (N-number)", verdict: "warn", sources: [],
    facts: [fact("Format", "not a valid US N-number (N, a first digit 1–9, up to 5 characters, letters without I or O, at most 2 letters at the end)", "FAA N-number rules")], cautions: [] };
  const out = decodeICAO(hex, data);
  return { ...out, type: "NNUMBER", input: s, title: "US aircraft registration (N-number)",
    facts: [fact("ICAO address", `${hex} (by the FAA's fixed N-number to address mapping)`, data.icao.n_number.source.split(" (")[0]), ...out.facts.filter((f) => f.label !== "US registration")] };
}

// ---------------------------------------------------------------- Aircraft registrations (ICAO nationality marks)
const strip = (x) => x.replace(/[-\s]/g, "");
const ICAO_MARKS = "ICAO, Aircraft Nationality Marks, National Emblems and Common Marks (1 June 2026)";

export function decodeRegistration(raw, data) {
  const s = norm(raw).replace(/^REG(ISTRATION)?[:\s]*/, "").replace(/\s/g, "");
  if (!/^[A-Z0-9][A-Z0-9-]{2,9}$/.test(s) || !/[A-Z]/.test(s)) return null;
  const items = data.marks.items.filter((x) => !/[(/]/.test(x.prefix));
  const flat = strip(s), [left, right] = s.includes("-") ? [s.split("-")[0], s.split("-").slice(1).join("")] : [null, null];
  let cand = items.filter((x) => flat.startsWith(strip(x.prefix)) && flat.length > strip(x.prefix).length);
  if (left) {                                                 // with a hyphen, the part before it is the mark
    const exact = cand.filter((x) => strip(x.prefix) === left || (x.prefix.includes("-") && strip(x.prefix) === left + (right || "")[0]));
    if (exact.length) cand = exact;
  }
  const out = { type: "REGISTRATION", input: s, title: "Aircraft registration", verdict: "info", facts: [], cautions: [], sources: [ICAO_MARKS] };
  if (/^VN-?/.test(s)) {
    out.verdict = "ok";
    out.facts.push(fact("Nationality mark", "VN: Viet Nam, as used in practice", "Wikipedia, List of aircraft registration prefixes"));
    out.cautions.push({ text: "ICAO's list gives XV for Viet Nam, but Vietnamese aircraft are registered VN- in practice.", source: "https://en.wikipedia.org/wiki/List_of_aircraft_registration_prefixes" });
  } else if (!cand.length) {
    out.verdict = "warn";
    out.facts.push(fact("Nationality mark", "no ICAO nationality mark matches the start of this registration", ICAO_MARKS));
    return out;
  } else {
    const best = Math.max(...cand.map((x) => strip(x.prefix).length));
    const hit = cand.filter((x) => strip(x.prefix).length === best);
    out.verdict = "ok";
    out.facts.push(fact("Nationality mark", hit.map((x) => `${x.prefix}: ${x.state}`).join("; "), ICAO_MARKS));
    if (hit[0].prefix === "B") {
      const rest = s.replace(/^B-?/, "");
      const sub = /^\d{5}$/.test(rest) ? ["Taiwan (B- and five digits)", "Taiwan, Regulations of Aircraft Registration, Art. 22", "https://law.moj.gov.tw/ENG/LawClass/LawAll.aspx?pcode=K0090006"]
        : /^[HKL][A-Z]{2}$/.test(rest) ? ["Hong Kong SAR (B- and three letters starting H, K or L)", "Hong Kong AIP GEN 2.1", "https://www.hkatc.gov.hk/HK_AIP/AIP/GEN/HK_GEN2.1.pdf"]
        : /^M[A-Z]{2}$/.test(rest) ? ["Macao SAR (B- and three letters; Macao's marks start with M in practice)", "Macao Air Navigation Regulation, First Schedule", "https://images.io.gov.mo/bo/i/2003/28/ordem25/01_Schedule.doc"]
        : /^[0-9A-Z]{4}$/.test(rest) ? ["mainland China (B- and four characters)", "Wikipedia, List of aircraft registration prefixes", "https://en.wikipedia.org/wiki/List_of_aircraft_registration_prefixes"] : null;
      if (sub) out.facts.push(fact("Format", sub[0], sub[1]));
      else { out.verdict = "warn"; out.facts.push(fact("Format", "does not match the mainland China, Hong Kong (B-H, B-K, B-L), Macao (B-M) or Taiwan (B- and five digits) formats", ICAO_MARKS)); }
    }
    if (hit[0].prefix === "N" && !nToHex(flat)) { out.verdict = "warn"; out.facts.push(fact("Format", "not a valid US N-number (N, a first digit 1–9, up to 5 characters, letters without I or O, at most 2 letters at the end)", "FAA N-number rules")); }
    hit.forEach((x) => { if (x.note && x.prefix !== "B") out.cautions.push({ text: x.note, source: x.source || null }); });
  }
  out.cautions.push({ text: "The mark shows the State of registry, not the operator or the owner's nationality. Check the national aircraft register for the current owner.", source: null });
  out.cautions.push({ text: "Aircraft used in military, customs and police services are 'state aircraft' under Article 3 of the Chicago Convention, which applies only to civil aircraft, so they may not carry a civil registration at all.", source: "https://www.icao.int/publications/Documents/7300_9ed.pdf" });
  return out;
}

// ---------------------------------------------------------------- Squawk (Mode A) codes
export function decodeSquawk(raw, data) {
  const s = norm(raw).replace(/^(SQUAWK|MODE ?A)[:\s]*/, "");
  if (!/^[0-7]{4}$/.test(s)) return null;
  const hits = data.squawks.items.filter((x) => x.code === s);
  const out = { type: "SQUAWK", input: s, title: "Transponder code (squawk, Mode A)", verdict: "info", facts: [], cautions: [], sources: [] };
  if (hits.length) {
    hits.forEach((h) => { out.facts.push(fact(h.scope === "worldwide" || /^worldwide/.test(h.scope) ? "Meaning (worldwide)" : `Meaning (${h.scope})`, h.meaning, h.source)); out.sources.push(h.source); });
    if (hits.some((h) => /^worldwide/.test(h.scope))) out.verdict = "warn";
  } else out.facts.push(fact("Meaning", "not one of the codes in this tool's table. Most other codes are assigned by air traffic control for a single flight, but some have national or regional meanings (for example conspicuity codes): check the rules of the airspace", "SERA.13005; FAA AIM 4-1-20"));
  out.cautions.push({ text: "The crew sets the code by hand, and a wrong code is sometimes entered by mistake. An emergency code is a reason to check, not proof of an emergency: look for confirmation from the airline, air traffic control or the authorities.", source: null });
  return out;
}

// ---------------------------------------------------------------- try every reading that fits
export function decodeAny(raw, data, only = null) {
  const s = norm(raw);
  if (!s) return [];
  const runs = { MMSI: () => decodeMMSI(s, data), IMO: () => decodeIMO(s), ICAO24: () => decodeICAO(s, data), NNUMBER: () => decodeNNumber(s, data),
    REGISTRATION: () => decodeRegistration(s, data), CALLSIGN: () => decodeCallsign(s, data), SQUAWK: () => decodeSquawk(s, data) };
  const flat = s.replace(/^(MMSI|IMO|ICAO|HEX|SQUAWK|REG|CALL ?SIGN)[:\s]*/, "").replace(/[\s-]/g, "");
  let order;
  if (only) order = [only];
  else if (/^\d{9}$/.test(flat)) order = ["MMSI"];
  else if (/^\d{7}$/.test(flat)) order = /^MMSI/.test(s) ? ["MMSI"] : ["IMO", "MMSI"];
  else if (/^[0-7]{4}$/.test(flat)) order = ["SQUAWK"];
  else if (s.includes("-")) order = ["REGISTRATION"];                       // call signs and hex codes have no hyphen
  else if (/^[0-9A-F]{6}$/.test(flat) && !/^N[1-9]/.test(flat)) order = ["ICAO24", "REGISTRATION"];
  else if (/^N[1-9]/.test(flat)) order = nToHex(flat) ? ["NNUMBER"] : ["NNUMBER", "CALLSIGN"];
  else order = ["CALLSIGN", "REGISTRATION"];
  const res = order.map((k) => runs[k]()).filter(Boolean);
  // with several possible readings, drop the ones that found nothing when another reading worked
  return res.length > 1 && res.some((r) => r.verdict !== "warn") ? res.filter((r) => r.verdict !== "warn" || r.keep) : res;
}
