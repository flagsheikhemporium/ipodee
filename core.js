// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Gelert core: the parts with no page in them. Reading what was typed, recognising indicator formats, choosing tools
// for a file, and writing the case report. Used by the dashboard, by the pivot page and by the tests (Node).
(function (root, factory) {
  const G = factory();
  if (typeof module === "object" && module.exports) module.exports = G; else root.Gelert = G;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const VERSION = "0.1.0";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const enc = encodeURIComponent;

  // ---------------------------------------------------------------- defanged text
  // Analysts write hxxp://example[.]com so that nobody clicks it by accident. Read those forms as what they mean.
  // Drop what tends to come along with a copy: quotes, angle brackets, a bracket that was never opened, a full stop.
  function tidy(s) {
    let t = String(s ?? "").trim().replace(/^[<"'“‘(]+(?=\S)/, "").replace(/[>"'”’,;]+$/, "");
    if (t.endsWith(")") && !t.includes("(")) t = t.slice(0, -1).replace(/[>"'”’,;]+$/, "");
    return t.replace(/([^.])\.$/, "$1");
  }
  function refang(s) {
    return tidy(s)
      .replace(/^h(xx|\*\*|tt)p(s?)\s*(\[:\/\/\]|\[:\]\/\/|:\/\/)/i, (_, _x, sec) => `http${sec.toLowerCase()}://`)
      .replace(/\[:\/\/\]/g, "://").replace(/\[:\]/g, ":")
      .replace(/\s*(\[\.\]|\(\.\)|\{\.\}|\[dot\]|\(dot\))\s*/gi, ".")
      .replace(/\s*(\[at\]|\(at\)|\[@\])\s*/gi, "@");
  }
  function defang(type, value) {
    const dots = (s) => s.replace(/\./g, "[.]");
    if (type === "ipv4" || type === "domain") return dots(value);
    if (type === "ipv6") return value.replace(/:/g, "[:]");
    if (type === "email") { const i = value.lastIndexOf("@"); return value.slice(0, i) + "[@]" + dots(value.slice(i + 1)); }
    if (type === "url") {
      const m = /^([a-z][a-z0-9+.-]*):\/\/([^\/?#]*)(.*)$/i.exec(value);
      if (!m) return value;
      return m[1].replace(/^http/i, "hxxp") + "://" + (m[2].includes("[") ? m[2].replace(/:/g, "[:]") : dots(m[2])) + m[3];
    }
    return value;
  }

  // ---------------------------------------------------------------- IP addresses
  function parseIPv4(s) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?(?:\/(\d{1,2}))?$/.exec(s);
    if (!m) return null;
    const octets = m.slice(1, 5).map(Number);
    if (octets.some((o) => o > 255) || m.slice(1, 5).some((t) => t.length > 1 && t[0] === "0")) return null;
    const port = m[5] != null ? Number(m[5]) : null, prefix = m[6] != null ? Number(m[6]) : null;
    if ((port != null && port > 65535) || (prefix != null && prefix > 32)) return null;
    return { octets, port, prefix, address: octets.join(".") };
  }
  // The special-purpose blocks of the IANA IPv4 registry that an analyst meets in logs and reports.
  const V4_BLOCKS = [
    [[0, 0, 0, 0], 8, "this-network", "“This network” (not a real destination)", "RFC 1122"],
    [[10, 0, 0, 0], 8, "private", "Private network", "RFC 1918"],
    [[100, 64, 0, 0], 10, "shared", "Shared address space (carrier-grade NAT)", "RFC 6598"],
    [[127, 0, 0, 0], 8, "loopback", "Loopback (the machine itself)", "RFC 1122"],
    [[169, 254, 0, 0], 16, "link-local", "Link-local (self-assigned, one network segment)", "RFC 3927"],
    [[172, 16, 0, 0], 12, "private", "Private network", "RFC 1918"],
    [[192, 0, 0, 0], 24, "reserved", "IETF protocol assignments", "RFC 6890"],
    [[192, 0, 2, 0], 24, "documentation", "Documentation example (TEST-NET-1)", "RFC 5737"],
    [[192, 88, 99, 0], 24, "reserved", "Former 6to4 relay anycast (deprecated)", "RFC 7526"],
    [[192, 168, 0, 0], 16, "private", "Private network", "RFC 1918"],
    [[198, 18, 0, 0], 15, "benchmarking", "Network benchmarking tests", "RFC 2544"],
    [[198, 51, 100, 0], 24, "documentation", "Documentation example (TEST-NET-2)", "RFC 5737"],
    [[203, 0, 113, 0], 24, "documentation", "Documentation example (TEST-NET-3)", "RFC 5737"],
    [[224, 0, 0, 0], 4, "multicast", "Multicast", "RFC 5771"],
    [[240, 0, 0, 0], 4, "reserved", "Reserved for future use", "RFC 1112"],
  ];
  const v4int = (o) => ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
  function scopeIPv4(octets) {
    const n = v4int(octets);
    if (n === 0xffffffff) return { scope: "broadcast", label: "Limited broadcast", ref: "RFC 919", public: false };
    for (const [base, bits, scope, label, ref] of V4_BLOCKS) {
      const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
      if (((n & mask) >>> 0) === ((v4int(base) & mask) >>> 0)) return { scope, label, ref, public: false };
    }
    return { scope: "public", label: "Public (globally routable range)", ref: "IANA IPv4 special-purpose registry: not listed", public: true };
  }
  function parseIPv6(s) {
    let t = s, port = null;
    const b = /^\[([^\]]+)\](?::(\d{1,5}))?$/.exec(t);
    if (b) { t = b[1]; port = b[2] != null ? Number(b[2]) : null; }
    t = t.replace(/%[\w.-]+$/, "");
    if (!/^[0-9a-f:.]+$/i.test(t) || !t.includes(":") || (port != null && port > 65535)) return null;
    const v4 = /^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(t);
    if (v4) {
      const p = parseIPv4(v4[2]); if (!p) return null;
      t = v4[1] + ((p.octets[0] << 8) | p.octets[1]).toString(16) + ":" + ((p.octets[2] << 8) | p.octets[3]).toString(16);
    } else if (t.includes(".")) return null;
    const halves = t.split("::");
    if (halves.length > 2) return null;
    const part = (h) => (h === "" ? [] : h.split(":"));
    const left = part(halves[0]), right = halves.length === 2 ? part(halves[1]) : [];
    if ([...left, ...right].some((g) => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
    if (halves.length === 1 ? left.length !== 8 : left.length + right.length > 7) return null;
    const groups = [...left, ...Array(8 - left.length - right.length).fill("0"), ...right].map((g) => parseInt(g, 16));
    // the canonical text form (RFC 5952): lower case, longest run of zero groups (two or more) written as ::
    let best = [-1, 0], run = [-1, 0];
    groups.forEach((g, i) => { if (g === 0) { run = run[0] < 0 ? [i, 1] : [run[0], run[1] + 1]; if (run[1] > best[1]) best = run.slice(); } else run = [-1, 0]; });
    const hex = groups.map((g) => g.toString(16));
    const address = best[1] >= 2 ? hex.slice(0, best[0]).join(":") + "::" + hex.slice(best[0] + best[1]).join(":") : hex.join(":");
    return { groups, port, address };
  }
  function scopeIPv6(g) {
    const zero = (a, b) => g.slice(a, b).every((x) => x === 0);
    const no = (scope, label, ref) => ({ scope, label, ref, public: false });
    if (zero(0, 8)) return no("unspecified", "Unspecified address", "RFC 4291");
    if (zero(0, 7) && g[7] === 1) return no("loopback", "Loopback (the machine itself)", "RFC 4291");
    if (zero(0, 5) && g[5] === 0xffff) return { ...no("ipv4-mapped", "IPv4-mapped address", "RFC 4291"), v4: [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".") };
    if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return { ...no("nat64", "IPv4 address translated for IPv6 (NAT64)", "RFC 6052"), v4: [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".") };
    if ((g[0] & 0xffc0) === 0xfe80) return no("link-local", "Link-local (one network segment)", "RFC 4291");
    if ((g[0] & 0xfe00) === 0xfc00) return no("private", "Unique local (private network)", "RFC 4193");
    if ((g[0] & 0xff00) === 0xff00) return no("multicast", "Multicast", "RFC 4291");
    if (g[0] === 0x2001 && g[1] === 0x0db8) return no("documentation", "Documentation example", "RFC 3849");
    if (g[0] === 0x2001 && g[1] === 0) return no("teredo", "Teredo tunnelling", "RFC 4380");
    if (g[0] === 0x2002) return { scope: "6to4", label: "6to4 (an IPv4 address carried in IPv6)", ref: "RFC 3056", public: true, v4: [g[1] >> 8, g[1] & 255, g[2] >> 8, g[2] & 255].join(".") };
    if ((g[0] & 0xe000) === 0x2000) return { scope: "public", label: "Public (global unicast range)", ref: "RFC 4291", public: true };
    return no("reserved", "Reserved by the IETF", "RFC 4291");
  }

  // ---------------------------------------------------------------- coordinates
  function parseCoords(s) {
    const t = s.trim();
    const ok = (lat, lon, how) => (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon, how } : null);
    // a maps link that carries the point
    let m = /[@=\/](-?\d{1,2}\.\d{3,})\s*(?:,|%2C)\s*(-?\d{1,3}\.\d{3,})/i.exec(t);
    if (/^https?:\/\//i.test(t)) return m ? ok(Number(m[1]), Number(m[2]), "read from the link") : null;
    // decimal degrees, with or without hemisphere letters: 28.6139, 77.2090 · 28.6139N 77.2090E · N28.6139 E77.2090
    m = /^([NS])?\s*(-?\d{1,2}(?:\.\d+)?)\s*°?\s*([NS])?\s*[,;\s]\s*([EW])?\s*(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?$/i.exec(t);
    if (m && (/\./.test(m[2] + m[5]) || m[1] || m[3] || m[4] || m[6])) {
      const ns = (m[1] || m[3] || "").toUpperCase(), ew = (m[4] || m[6] || "").toUpperCase();
      let lat = Number(m[2]), lon = Number(m[5]);
      if ((ns && lat < 0) || (ew && lon < 0)) return null;
      if (ns === "S") lat = -lat; if (ew === "W") lon = -lon;
      return ok(lat, lon, "decimal degrees");
    }
    // degrees, minutes and (optionally) seconds: 28°36'50"N 77°12'32"E
    const dms = /(\d{1,3})\s*[°d]\s*(\d{1,2})\s*['′m]\s*(?:(\d{1,2}(?:\.\d+)?)\s*(?:"|″|''|s)\s*)?([NSEW])/gi;
    const parts = [...t.matchAll(dms)];
    if (parts.length === 2 && t.replace(dms, "").replace(/[\s,;]/g, "") === "") {
      const val = (p) => (Number(p[1]) + Number(p[2]) / 60 + Number(p[3] || 0) / 3600) * (/[SW]/i.test(p[4]) ? -1 : 1);
      const a = parts.find((p) => /[NS]/i.test(p[4])), b = parts.find((p) => /[EW]/i.test(p[4]));
      if (a && b && Number(a[2]) < 60 && Number(b[2]) < 60 && Number(a[3] || 0) < 60 && Number(b[3] || 0) < 60) return ok(val(a), val(b), "degrees, minutes, seconds");
    }
    return null;
  }
  function toDMS(v, pos, neg) {
    const a = Math.abs(v); let d = Math.floor(a), mi = Math.floor((a - d) * 60), se = Math.round(((a - d) * 60 - mi) * 60);
    if (se === 60) { se = 0; mi += 1; } if (mi === 60) { mi = 0; d += 1; }
    return `${d}°${String(mi).padStart(2, "0")}′${String(se).padStart(2, "0")}″${v < 0 ? neg : pos}`;
  }

  // ---------------------------------------------------------------- indicators
  const HASH_BY_LENGTH = { 32: ["MD5", "md5"], 40: ["SHA-1", "sha1"], 56: ["SHA-224", null], 64: ["SHA-256", "sha256"], 96: ["SHA-384", null], 128: ["SHA-512", null] };
  const ATTACK = [
    [/^T\d{4}\.\d{3}$/, "Sub-technique", (id) => `techniques/${id.slice(0, 5)}/${id.slice(6)}/`], [/^T\d{4}$/, "Technique", (id) => `techniques/${id}/`],
    [/^TA\d{4}$/, "Tactic", (id) => `tactics/${id}/`], [/^G\d{4}$/, "Group", (id) => `groups/${id}/`], [/^S\d{4}$/, "Software", (id) => `software/${id}/`],
    [/^M\d{4}$/, "Mitigation", (id) => `mitigations/${id}/`], [/^C\d{4}$/, "Campaign", (id) => `campaigns/${id}/`], [/^DS\d{4}$/, "Data source", (id) => `datasources/${id}/`],
  ];
  const FILE_EXT = new Set(["md", "sh", "py", "rs", "pl", "zip", "mov", "so", "cc", "ps", "ml", "ts", "vb", "gd", "jpg", "jpeg", "png", "gif", "webp", "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "json", "xml", "html", "htm", "php", "asp", "aspx", "jsp", "js", "css", "exe", "dll", "bat", "cmd", "scr", "msi", "iso", "img", "apk", "jar", "rar", "tar", "gz", "7z", "mp4", "mp3", "avi", "mkv", "wav", "log", "dat", "bin", "tmp", "bak", "lnk", "ps1", "vbs", "hta"]);
  const P = (name, url, shows) => ({ name, url, shows });
  const IP_CAUTION = "An IP address identifies a network connection, not a person or a place. Many users can sit behind one address (hosting, VPNs, proxies, mobile networks), and location databases are often wrong.";

  function hostPivots(kind, v) {
    if (kind === "ip") return [
      P("RDAP (registry record)", `https://rdap.org/ip/${v}`, "which network the address was allocated to, as raw JSON"),
      P("bgp.he.net", `https://bgp.he.net/ip/${v}`, "the announcing network (AS) and its prefixes"),
      P("Shodan", `https://www.shodan.io/host/${v}`, "open ports and services seen by its scanner"),
      P("urlscan.io", `https://urlscan.io/ip/${v}`, "pages that were scanned while hosted there"),
      P("VirusTotal", `https://www.virustotal.com/gui/ip-address/${v}`, "detections and related files and domains"),
      P("AbuseIPDB", `https://www.abuseipdb.com/check/${v}`, "abuse reports sent in by network operators"),
      P("GreyNoise", `https://viz.greynoise.io/ip/${v}`, "whether it scans the whole internet"),
    ];
    return [
      P("ICANN Lookup", `https://lookup.icann.org/en/lookup?name=${enc(v)}`, "the registration record (RDAP)"),
      P("crt.sh", `https://crt.sh/?q=${enc(v)}`, "TLS certificates issued for it, which reveal subdomains and dates"),
      P("Google Public DNS", `https://dns.google/query?name=${enc(v)}`, "what it resolves to now"),
      P("Wayback Machine", `https://web.archive.org/web/*/${v}`, "archived copies of its pages"),
      P("urlscan.io", `https://urlscan.io/domain/${v}`, "earlier scans of pages on it"),
      P("VirusTotal", `https://www.virustotal.com/gui/domain/${v}`, "detections and related files and addresses"),
      P("Shodan", `https://www.shodan.io/domain/${v}`, "subdomains and DNS records it has seen"),
    ];
  }

  // What a typed string could be. Returns every reading that fits; an empty list means "not an indicator Gelert knows".
  function parseIndicator(raw) {
    const text = refang(raw), wasDefanged = text !== tidy(raw), out = [];
    const add = (r) => out.push({ defanged: defang(r.type, r.value), wasDefanged, facts: [], cautions: [], pivots: [], ...r });
    if (!text || text.length > 2048) return out;

    const v4 = parseIPv4(text);
    if (v4) {
      const sc = scopeIPv4(v4.octets), facts = [{ label: "Address", value: v4.address }, { label: "Range", value: sc.label, source: sc.ref }];
      if (v4.port != null) facts.push({ label: "Port, as written", value: String(v4.port) });
      if (v4.prefix != null) facts.push({ label: "Network size, as written", value: `/${v4.prefix}: ${(2 ** (32 - v4.prefix)).toLocaleString("en")} addresses` });
      add({ type: "ipv4", title: "IPv4 address", value: v4.address, facts, public: sc.public, pivots: sc.public ? hostPivots("ip", v4.address) : [],
        cautions: sc.public ? [IP_CAUTION] : [`This address is from a range set aside for “${sc.label.toLowerCase()}” use, so it means nothing outside the network it was seen on. Public lookup services have nothing to say about it.`] });
    }
    const v6 = !v4 && parseIPv6(text);
    if (v6) {
      const sc = scopeIPv6(v6.groups), facts = [{ label: "Address", value: v6.address }, { label: "Range", value: sc.label, source: sc.ref }];
      if (sc.v4) facts.push({ label: "IPv4 address inside it", value: sc.v4 });
      if (v6.port != null) facts.push({ label: "Port, as written", value: String(v6.port) });
      add({ type: "ipv6", title: "IPv6 address", value: v6.address, facts, public: sc.public, pivots: sc.public ? hostPivots("ip", v6.address) : [],
        cautions: sc.public ? [IP_CAUTION, "Many devices change the last half of their IPv6 address regularly, so one device can appear under many addresses."] : [`This address is from a range set aside for “${sc.label.toLowerCase()}” use, so it means nothing outside the network it was seen on.`] });
    }

    const bare = !/^[a-z][a-z0-9+.-]*:\/\//i.test(text) && /^(?:[a-z0-9_-]+\.)+[a-z]{2,24}(?::\d{1,5})?[\/?#]\S*$/i.test(text) || (/^\d{1,3}(?:\.\d{1,3}){3}(?::\d{1,5})?[\/?#]\S+$/.test(text) && !v4);
    if (bare || /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(text)) {
      let u = null; try { u = new URL(bare ? "http://" + text : text); } catch (_) { /* not a URL */ }
      if (u && u.hostname) {
        const host = u.hostname.replace(/^\[|\]$/g, ""), hostIsIp = !!(parseIPv4(host) || parseIPv6(host));
        const facts = [{ label: "Scheme", value: bare ? "not given (read as http)" : u.protocol.replace(":", "") }, { label: hostIsIp ? "Host (an IP address)" : "Host", value: host }];
        if (u.port) facts.push({ label: "Port", value: u.port });
        if (u.pathname && u.pathname !== "/") facts.push({ label: "Path", value: u.pathname });
        const params = [...new Set([...u.searchParams.keys()])];
        if (params.length) facts.push({ label: "Query parameters", value: params.join(", ") });
        if (u.hash) facts.push({ label: "Fragment", value: u.hash });
        const cautions = ["Don't open a suspicious link in your everyday browser to see what it does. Look at an archived copy or a sandbox scan first."];
        if (u.username) cautions.unshift(`This link has text before an @ sign (“${u.username}”). Browsers ignore it: the real destination is ${host}. This trick is used to make a link look like it goes somewhere else.`);
        if (/(^|\.)xn--/.test(host)) cautions.unshift("The host contains an internationalised (punycode) label. Check it for look-alike letters that imitate another name.");
        if (hostIsIp) cautions.push("The host is a bare IP address, not a name. That is unusual for an ordinary website.");
        const coords = parseCoords(text);
        add({ type: "url", title: "Web address (URL)", value: u.href, facts, cautions, host, hostIsIp, coords,
          pivots: [P("Wayback Machine", `https://web.archive.org/web/*/${u.href}`, "archived copies of this address"), P("archive.today", `https://archive.ph/${u.href}`, "snapshots saved there"),
            P("urlscan.io", `https://urlscan.io/search/#${enc(`page.url:"${u.href}"`)}`, "earlier sandbox scans of this address")] });
        if (coords) addCoords(coords);
      }
    }

    if (/^[^\s@]{1,64}@[^\s@]+\.[^\s@.]{2,}$/.test(text) && !/:\/\//.test(text)) {
      const domain = text.slice(text.lastIndexOf("@") + 1).toLowerCase();
      add({ type: "email", title: "Email address", value: text, domain, facts: [{ label: "Domain part", value: domain }],
        cautions: ["Gelert does not look up people. Only the domain part can be examined here.", "Anyone can type any address, and the sender shown on an email is easy to forge: an address alone doesn't show who wrote a message."] });
    }

    if (/^(?=.{4,253}$)(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}|xn--[a-z0-9-]{2,59})$/i.test(text)) {
      const name = text.toLowerCase(), labels = name.split("."), tld = labels[labels.length - 1];
      const cautions = ["A domain shows what was registered, not who is behind it. Registration details are often hidden or false, and a domain can change hands."];
      if (FILE_EXT.has(tld)) cautions.unshift(`“.${tld}” is also a common file ending, so this may be a file name and not a domain.`);
      if (labels.some((l) => l.startsWith("xn--"))) cautions.unshift("This name contains an internationalised (punycode) label. Check it for look-alike letters that imitate another name.");
      add({ type: "domain", title: "Domain name", value: name, facts: [{ label: "Name", value: name }, { label: "Top-level domain", value: "." + tld }, { label: "Labels", value: String(labels.length) }], cautions, pivots: hostPivots("domain", name) });
    }

    if (/^[0-9a-f]+$/i.test(text) && HASH_BY_LENGTH[text.length]) {
      const [algo, bazaar] = HASH_BY_LENGTH[text.length], h = text.toLowerCase();
      add({ type: "hash", title: "File hash", value: h, algo, facts: [{ label: "Length", value: `${text.length} hex characters` }, { label: "Most likely", value: `${algo} (judged by length alone)` }],
        cautions: ["The algorithm is a guess from the length: other hash functions give the same length.", "A hash identifies one exact file. Changing a single byte gives a different hash, so “no results” doesn't mean a file is new or clean."],
        pivots: [...(bazaar ? [P("VirusTotal", `https://www.virustotal.com/gui/file/${h}`, "antivirus detections and behaviour, if the file was ever uploaded"),
          P("MalwareBazaar", `https://bazaar.abuse.ch/browse.php?search=${enc(`${bazaar}:${h}`)}`, "whether it is a shared malware sample")] : []),
          P("Hybrid Analysis", `https://www.hybrid-analysis.com/search?query=${h}`, "sandbox reports for the file")] });
    }

    const cve = /^CVE-(\d{4})-(\d{4,7})$/i.exec(text);
    if (cve) {
      const id = `CVE-${cve[1]}-${cve[2]}`;
      add({ type: "cve", title: "CVE identifier", value: id, facts: [{ label: "Year in the ID", value: cve[1] }, { label: "Sequence number", value: cve[2] }],
        cautions: ["The year is when the ID was reserved or published. The flaw may have been found, fixed or exploited in a different year.", "A severity score describes the flaw in general, not whether it matters in a given network or is being exploited."],
        pivots: [P("CVE.org", `https://www.cve.org/CVERecord?id=${id}`, "the official record"), P("NVD", `https://nvd.nist.gov/vuln/detail/${id}`, "severity scores, affected products and references"),
          P("CISA KEV", `https://www.cisa.gov/known-exploited-vulnerabilities-catalog?search_api_fulltext=${id}`, "whether CISA lists it as exploited in the wild"),
          P("EPSS", `https://api.first.org/data/v1/epss?cve=${id}`, "the estimated chance of exploitation, as raw JSON"), P("GitHub Advisories", `https://github.com/advisories?query=${id}`, "affected open-source packages")] });
    }

    const up = text.toUpperCase(), att = ATTACK.find(([re]) => re.test(up));
    if (att) {
      add({ type: "attack", title: "MITRE ATT&CK ID", value: up, kind: att[1], facts: [{ label: "Kind, from its prefix", value: att[1] }],
        cautions: ["Gelert doesn't carry the ATT&CK tables, so it can't tell you whether this ID exists or what it is called: open the page.",
          ...(att[1] === "Group" ? ["A group name is one organisation's label for a cluster of activity. Other vendors track overlapping activity under other names, and the overlaps are rarely exact."] : [])],
        pivots: [P("MITRE ATT&CK", `https://attack.mitre.org/${att[2](up)}`, "the entry itself")] });
    }

    const asn = /^AS(\d{1,10})$/i.exec(text);
    if (asn && Number(asn[1]) <= 4294967295) {
      const n = Number(asn[1]);
      const special = n === 0 || n === 65535 || n === 4294967295 ? ["Reserved", "RFC 7607 / RFC 7300"] : n === 23456 ? ["AS_TRANS (a placeholder for 4-byte numbers)", "RFC 6793"]
        : (n >= 64496 && n <= 64511) || (n >= 65536 && n <= 65551) ? ["Documentation example", "RFC 5398"] : (n >= 64512 && n <= 65534) || (n >= 4200000000 && n <= 4294967294) ? ["Private use", "RFC 6996"] : null;
      add({ type: "asn", title: "Autonomous system number", value: "AS" + n, public: !special, facts: [{ label: "Number", value: String(n) }, { label: "Range", value: special ? special[0] : "Public (assignable)", source: special ? special[1] : "IANA AS number registry" }],
        cautions: [special ? "This number is not assigned to any network on the public internet." : "An AS is a network operator: often a hosting company or telecom carrying thousands of unrelated customers. It is not the party using an address."],
        pivots: special ? [] : [P("bgp.he.net", `https://bgp.he.net/AS${n}`, "the operator, its prefixes and peers"), P("RDAP (registry record)", `https://rdap.org/autnum/${n}`, "who the number is registered to, as raw JSON"), P("PeeringDB", `https://www.peeringdb.com/asn/${n}`, "the operator's own description, if it has one")] });
    }

    function addCoords(c) {
      const lat = c.lat.toFixed(6).replace(/0+$/, "").replace(/\.$/, ""), lon = c.lon.toFixed(6).replace(/0+$/, "").replace(/\.$/, "");
      const cautions = ["Coordinates in a post or in metadata show where someone says a thing happened, or where a device thought it was. Check the place against imagery."];
      if (c.how === "decimal degrees" && Math.abs(c.lon) <= 90 && Math.abs(c.lat - c.lon) > 0.0005) cautions.push("Read as latitude first, then longitude. Some systems write longitude first: if the place looks wrong, swap the two numbers.");
      add({ type: "coords", title: "Coordinates", value: `${lat}, ${lon}`, lat: c.lat, lon: c.lon,
        facts: [{ label: "Latitude, longitude", value: `${lat}, ${lon}` }, { label: "Degrees, minutes, seconds", value: `${toDMS(c.lat, "N", "S")} ${toDMS(c.lon, "E", "W")}` }, { label: "Read as", value: c.how }], cautions,
        pivots: [P("OpenStreetMap", `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`, "the map, with a marker"), P("Google Maps", `https://www.google.com/maps?q=${lat},${lon}`, "map, satellite view and Street View"),
          P("Google Earth", `https://earth.google.com/web/@${lat},${lon},0a,1500d,35y,0h,0t,0r`, "3D view and historical imagery (desktop version)"), P("Bing Maps", `https://www.bing.com/maps?cp=${lat}~${lon}&lvl=16`, "a second set of aerial imagery"),
          P("Yandex Maps", `https://yandex.com/maps/?ll=${lon}%2C${lat}&z=16&pt=${lon}%2C${lat}`, "a third set, with street panoramas in some countries"), P("Copernicus Browser", `https://browser.dataspace.copernicus.eu/?zoom=14&lat=${lat}&lng=${lon}`, "recent Sentinel satellite passes"),
          P("Mapillary", `https://www.mapillary.com/app/?lat=${lat}&lng=${lon}&z=17`, "street-level photos from the public"), P("SunCalc", `https://www.suncalc.org/#/${lat},${lon},16/`, "sun direction and shadow length by time")] });
    }
    if (!out.length || out.every((r) => r.type === "email")) { const c = parseCoords(text); if (c) addCoords(c); }
    return out;
  }

  // ---------------------------------------------------------------- every indicator in a text
  const MARK = "\uE000";   // left where a defanged form was read, so an item can say it was written that way
  const EXTRACT_ORDER = ["ipv4", "ipv6", "domain", "url", "email", "hash", "cve", "attack", "asn"];
  const TYPE_ONE = { ipv4: "IPv4 address", ipv6: "IPv6 address", domain: "domain", url: "link", email: "email address", hash: "file hash", cve: "CVE", attack: "ATT&CK ID", asn: "AS number" };
  const TYPE_MANY = { ipv4: "IPv4 addresses", ipv6: "IPv6 addresses", domain: "domains", url: "links", email: "email addresses", hash: "file hashes", cve: "CVEs", attack: "ATT&CK IDs", asn: "AS numbers" };
  // "4 IPv4 addresses, 1 link and 2 CVEs"
  const countsText = (counts) => { const parts = EXTRACT_ORDER.filter((t) => counts[t]).map((t) => `${counts[t]} ${counts[t] === 1 ? TYPE_ONE[t] : TYPE_MANY[t]}`); return parts.length > 1 ? parts.slice(0, -1).join(", ") + " and " + parts[parts.length - 1] : parts.join(""); };
  const TYPE_NAME = { ipv4: "IPv4 addresses", ipv6: "IPv6 addresses", domain: "Domains", url: "Links", email: "Email addresses", hash: "File hashes", cve: "CVEs", attack: "ATT&CK IDs", asn: "AS numbers" };
  // opts.tlds: a Set of real top-level domains, which stops "report.pdf" and "end.The" being listed as domains.
  // opts.hosts === false: don't also list the host of each link.
  function extractIndicators(text, opts) {
    const o = opts || {}, tlds = o.tlds || null, full = String(text ?? ""), src = full.slice(0, 2000000)
      .replace(/\[:\/\/\]/g, "://" + MARK).replace(/\[:\]/g, ":" + MARK)
      .replace(/ ?(\[\.\]|\(\.\)|\{\.\}|\[dot\]|\(dot\)) ?/gi, "." + MARK).replace(/ ?(\[at\]|\(at\)|\[@\]) ?/gi, "@" + MARK)
      .replace(/\bh(?:xx|\*\*)p(s?)(?=:\/\/)/gi, (_, sec) => `http${sec}${MARK}`);
    const realTld = (host) => { const t = host.slice(host.lastIndexOf(".") + 1).toLowerCase(); return !tlds || t.startsWith("xn--") || tlds.has(t); };
    const found = new Map();
    const add = (type, value, defanged, wasDefanged, note, derived) => {
      const k = type + " " + value, it = found.get(k);
      if (it) { if (!derived) it.count++; it.wasDefanged = it.wasDefanged || wasDefanged; return; }
      found.set(k, { type, value, defanged, wasDefanged, note, count: derived ? 0 : 1, derived: !!derived });
    };
    const noteFor = (r) => (r.type === "ipv4" || r.type === "ipv6" ? (r.public ? "" : r.facts[1].value.toLowerCase()) : r.type === "hash" ? r.algo : r.type === "attack" ? r.kind.toLowerCase()
      : r.type === "asn" ? (r.public ? "" : "not a public number") : r.type === "domain" && FILE_EXT.has(r.value.slice(r.value.lastIndexOf(".") + 1)) ? "may be a file name" : "");
    for (const raw of src.split(/[\s<>"'`,;|(){}\[\]\\]+/)) {
      if (raw.length < 4 || raw.length > 2048) continue;
      const was = raw.includes(MARK), t = raw.split(MARK).join("");
      const tries = [t];
      if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) {                    // "src=1.2.3.4" and "host:example.com" in logs
        if (t.includes("=")) tries.push(t.slice(t.lastIndexOf("=") + 1));
        const kv = /^[a-z_-]{2,20}:(?!:)(.+)$/i.exec(t); if (kv) tries.push(kv[1]);
      }
      for (const c of tries) {
        const clean = c.endsWith("::") ? c : c.replace(/:+$/, "");
        const rs = parseIndicator(clean).filter((r) => EXTRACT_ORDER.includes(r.type) && (r.type !== "domain" || realTld(r.value)) && (r.type !== "email" || realTld(r.domain))
          && (r.type !== "url" || r.hostIsIp || /^[a-z][a-z0-9+.-]*:\/\//i.test(clean) || realTld(r.host)));
        if (!rs.length) continue;
        for (const r of rs) {
          add(r.type, r.value, r.defanged, was, noteFor(r));
          if (r.type === "url" && o.hosts !== false && r.host) for (const h of parseIndicator(r.host).filter((x) => x.type === "ipv4" || x.type === "ipv6" || (x.type === "domain" && realTld(x.value)))) add(h.type, h.value, h.defanged, false, "host of a link", true);
        }
        break;
      }
      if (found.size >= 5000) break;
    }
    const items = [...found.values()].sort((a, b) => EXTRACT_ORDER.indexOf(a.type) - EXTRACT_ORDER.indexOf(b.type));
    const counts = {}; for (const it of items) counts[it.type] = (counts[it.type] || 0) + 1;
    return { items, counts, chars: Math.min(full.length, 2000000), truncated: full.length > 2000000 || found.size >= 5000 };
  }
  // A cell that starts with = + - or @ would run as a formula when the file is opened in a spreadsheet: quote it.
  const csvCell = (v) => { const t = String(v ?? ""), safe = /^[=+\-@\t\r]/.test(t) ? "'" + t : t; return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
  const indicatorsCSV = (items) => ["type,value,defanged,times_seen,note", ...items.map((i) => [i.type, i.value, i.defanged, i.count, i.note].map(csvCell).join(","))].join("\r\n") + "\r\n";

  // ---------------------------------------------------------------- ship and aircraft identifiers
  // How strongly a typed string looks like something id-decoder reads: 2 = clearly, 1 = possibly, 0 = no.
  function craftLikeness(s) {
    const t = s.trim();
    if (/^\d{9}$/.test(t) || /^IMO\s*\d{7}$/i.test(t) || /^\d{7}$/.test(t)) return 2;
    if (/^[A-Z0-9]{1,4}-[A-Z0-9]{2,6}$/i.test(t) && /[A-Z]/i.test(t)) return 2;           // B-18901, VP-BKA
    if (/^N[1-9][0-9]{0,4}[A-HJ-NP-Z]{0,2}$/i.test(t) && t.length <= 6 && t.length >= 2) return 2;   // US N-number
    if (/^[0-9a-f]{6}$/i.test(t) && /[a-f]/i.test(t) && /\d/.test(t)) return 2;                // ICAO 24-bit address
    if (/^[0-7]{4}$/.test(t)) return 1;                                                         // squawk
    if (/^[A-Z0-9]{3,7}$/.test(t) && /[A-Z]/.test(t) && (/\d/.test(t) || t.length <= 5)) return 1;   // call sign, typed in capitals
    return 0;
  }

  // ---------------------------------------------------------------- the search box
  const fold = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  function matchVessels(q, vessels) {
    const t = q.trim(); if (t.length < 3) return [];
    const id = t.replace(/^IMO\s*/i, "").toUpperCase(), f = fold(t);
    const exact = vessels.filter((v) => [v.mmsi, v.imo, v.call_sign, v.hull_number].some((x) => x && String(x).toUpperCase() === id));
    if (exact.length) return exact.map((v) => ({ vessel: v, exact: true }));
    if (/^\d+$/.test(t)) return [];
    return vessels.filter((v) => [v.name_en, v.former_names].some((x) => x && fold(x).includes(f)) || (v.name_zh && v.name_zh.includes(t))).map((v) => ({ vessel: v, exact: false }));
  }
  const CATEGORY = { research: "research vessel", survey: "survey vessel", navy_survey: "navy survey vessel", intelligence: "intelligence-collection ship", space_tracking: "space-tracking ship", coast_guard: "coast guard", militia: "reported maritime militia" };

  // Suggestions for what was typed, best first. ctx: { tools, countries, vessels }.
  function classify(text, ctx) {
    const t = String(text ?? "").trim(), out = [];
    if (!t) return out;
    const { tools = [], countries = [], vessels = [] } = ctx || {}, has = (id) => tools.some((x) => x.id === id), f = fold(t);
    const short = (s) => (s.length > 46 ? s.slice(0, 43) + "…" : s);

    const hits = has("vessels") ? matchVessels(t, vessels) : [];
    if (hits.length === 1) { const v = hits[0].vessel; out.push({ tool: "vessels", param: { q: t }, score: hits[0].exact ? 96 : 82, label: `On the vessel list: ${v.name_en}`, detail: CATEGORY[v.category] || v.category }); }
    else if (hits.length > 1) out.push({ tool: "vessels", param: { q: t }, score: 80, label: `${hits.length} ships on the vessel list match “${short(t)}”`, detail: "Chinese state-linked vessels" });

    const readings = has("pivot") ? parseIndicator(t) : [];
    for (const r of readings) {
      out.push({ tool: "pivot", param: { q: t }, score: r.type === "attack" ? 78 : 90, label: `${r.title}: ${short(r.value)}`, detail: r.public === false ? "not a public address" : "what it is and where to look it up" });
      if (r.type === "coords" && has("photo-time-check")) out.push({ tool: "photo-time-check", param: { coords: { lat: r.lat, lon: r.lon } }, score: 60, label: "Test a time at this place", detail: "sun and shadows" });
    }
    if (has("extract") && /\s/.test(t) && !readings.length) {
      const n = extractIndicators(t, { tlds: (ctx || {}).tlds, hosts: false }).items.length;
      if (n >= 2) out.push({ tool: "extract", param: { q: t.slice(0, 4000) }, score: 86, label: `Pull ${n} indicators out of this text`, detail: "defanged, ready to copy" });
    }
    const craft = has("id-decoder") && !readings.some((r) => ["ipv4", "ipv6", "url", "domain", "email", "coords", "cve"].includes(r.type)) ? craftLikeness(t) : 0;
    if (craft) out.push({ tool: "id-decoder", param: { q: t.replace(/^IMO\s*/i, "") }, score: craft === 2 ? 88 : 52, label: `Decode ${short(t)} as a ship or aircraft identifier`, detail: "MMSI, IMO, call sign, ICAO hex, registration, squawk" });

    if (has("osint-globe") && f.length >= 2) {
      const found = countries.map((c) => { const n = fold(c.name); return { c, rank: n === f || c.iso.toLowerCase() === f && t.length === 2 && t === t.toUpperCase() ? 3 : n.startsWith(f) ? 2 : f.length >= 4 && n.includes(f) ? 1 : 0 }; })
        .filter((x) => x.rank).sort((a, b) => b.rank - a.rank || (b.c.sources ? 1 : 0) - (a.c.sources ? 1 : 0)).slice(0, 4);
      for (const { c, rank } of found) out.push({ tool: "osint-globe", param: { iso: c.iso }, score: (c.sources ? 70 : 44) + rank * 6, label: c.name, detail: c.sources ? `${c.sources} checked public-record sources` : "no list yet: ask for one" });
    }
    if (f.length >= 2) for (const tool of tools) {
      const name = fold(tool.name), title = fold(tool.title || ""), hay = fold(`${tool.name} ${tool.title || ""} ${tool.question} ${tool.does} ${(tool.accepts || []).join(" ")}`);
      const words = f.split(" "), rank = name.startsWith(f) || title.startsWith(f) ? 3 : name.includes(f) || title.includes(f) ? 2 : words.every((w) => hay.includes(w)) ? 1 : 0;
      if (rank) out.push({ tool: tool.id, param: {}, score: [0, 50, 64, 84][rank], label: tool.question, detail: tool.name });   // a tool's own name beats a loose match elsewhere
    }
    const seen = new Set();
    return out.filter((s) => { const k = s.tool + JSON.stringify(s.param); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.score - a.score).slice(0, 8);
  }

  // ---------------------------------------------------------------- the guide ("Ask Gelert")
  // Fixed answers, chosen by the words in the question. No model, no network: it can't make anything up, and it can
  // only say what is written here. The first topic whose words appear wins, so the more specific topics come first.
  const TOPICS = [
    { id: "people", re: /\b(who is|who's|identify (this|the|a|that) (person|man|woman|guy|girl|individual|face)|facial recognition|face (match|search|recognition)|find (this|a|the|that) (person|man|woman|guy|girl)|(find|track|locate|trace) (him|her|them|someone|somebody)|dox+|home address|real name|phone number|whose (account|number))\b/i,
      say: ["Gelert doesn't identify, locate or look up people, and none of its tools will.", "What it can check is the material itself: what a photo's file records, when and where a picture could have been taken, and whether it has appeared before."], tools: ["photo-details", "photo-time-check"] },
    { id: "draft", re: /\b(draft|summary|summaries|summari[sz]ed?|article|quotes?|quoted|hallucinat\w*|made (things |it |stuff )?up|chatgpt|llm|ai[- ]written|what (the|my) sources? says?)\b/i,
      say: ["Draft check (Groundline) compares every sentence of a draft or an AI summary with the source documents you give it. It flags changed numbers, invented quotes and claims that are stronger than the source.", "It checks against your sources, not against the world, and it matches words, not meaning. A person still has to read each flag."], tools: ["groundline"] },
    { id: "ai", re: /\b(a\.?i\.?|artificial|generated|deep ?fakes?|synthetic|midjourney|dall-?e|stable diffusion|sora|photoshop(ped)?|manipulated|doctored|edited|real|fake|authentic|genuine)\b/i,
      say: ["No tool can prove that a picture is real, or that it was made by AI. What you can check is what the file says about itself, and where the picture has been before.", "AI traces reads the file's Content Credentials and generator settings. Photo details shows the rest of its metadata and helps you search for earlier copies. For a video, pull frames with Video frames and search those."], tools: ["aitrace", "photo-details", "video-keyframes"] },
    { id: "before", re: /\b(reverse (image )?search|earlier cop(y|ies)|original (photo|video|image|picture|source|post)|first (posted|appeared|seen|shared)|(appeared|seen|posted|used|shared) before|old (footage|photo|video|image|picture)|recycled|out of context|where (it|this) (came|comes) from)\b/i,
      say: ["To find earlier copies, search with the picture itself. Photo details puts the picture on your clipboard, mirrored if you like, with links to four search engines. For a video, Video frames pulls the sharpest frame from each scene to search with.", "Searching sends the picture to that search engine, and an engine only finds what it has indexed: finding nothing doesn't mean the picture is new."], tools: ["photo-details", "video-keyframes"] },
    { id: "when", re: /\b(when|what time|what date|what day|how old|dated?|timestamp|time of day|chronolocat\w*|years? ago|months? ago)\b/i,
      say: ["Three things can date a picture. Its metadata, if any survives: Photo details shows the camera's clock and any satellite time. Its shadows: Photo time tests a claimed time against where the sun was. And its history: an earlier copy online means the picture is at least that old.", "None of these proves a time. Metadata can be edited, and a shadow fits more than one moment."], tools: ["photo-details", "photo-time-check", "video-keyframes"] },
    { id: "where", re: /\b(where|location|locate|geolocat\w*|which (city|town|country|place|street)|what place)\b/i,
      say: ["Gelert has no tool that finds a place from a picture. That is still done by eye, matching what you see against maps and imagery.", "It can help around the edges. Photo details shows a position if the file recorded one. Paste coordinates into the search box and Pivot opens them on several maps and imagery services. With an AI agent, the geolocate skill in osint-skills walks through the method."], tools: ["photo-details", "pivot"], links: [["osint-skills", "https://github.com/Ghongha007/osint-skills"]] },
    { id: "code", re: /\b(mmsi|imo( number)?|call ?signs?|icao|hex( code| address)?|squawk|registration|tail number|transponder|ais|ads-?b)\b/i,
      say: ["Paste the code into the search box at the top. ID decoder shows which State it was allocated to and how it was formed, with the official source for each fact, and Vessel list checks it against OSINT JOURNO's list of Chinese state-linked vessels.", "A code can't show which ship or aircraft is really using it: identities are copied and spoofed."], tools: ["id-decoder", "vessels"] },
    { id: "aircraft", re: /\b(aircraft|airplanes?|aeroplanes?|planes?|jets?|helicopters?|fighters?|bombers?|drones?|uavs?)\b/i,
      say: ["For a photo of a military aircraft, Aircraft type gives a shortlist of the types it most resembles, out of 59, with reference photos and the features to compare. It is often wrong between look-alikes, so treat it as a list to check.", "For aircraft in a high-resolution satellite image, Plane spotter boxes each one and suggests a broad role. For a registration, a hex code or a squawk, use ID decoder."], tools: ["aircraft-shortlist", "plane-spotter", "id-decoder"] },
    { id: "ship", re: /\b(ships?|vessels?|boats?|tankers?|warships?|navy|naval|coast ?guard|militia|maritime|fleet)\b/i,
      say: ["For ships in a high-resolution satellite image, Ship spotter boxes each one and suggests likely types. It gives types, never named ships.", "For an MMSI, an IMO number or a call sign, ID decoder shows what the number says, and Vessel list checks a name or number against OSINT JOURNO's list of Chinese state-linked vessels."], tools: ["ship-spotter", "id-decoder", "vessels"] },
    { id: "indicator", re: /\b(ip( address(es)?)?|domains?|urls?|links?|websites?|hash(es)?|md5|sha-?(1|256)|cves?|iocs?|indicators?|malware|phishing|att&ck|mitre|asn?|c2|threat (report|intel\w*))\b/i,
      say: ["Paste one indicator into the search box and Pivot says what it is, gives a defanged form to share, and lists where it can be looked up. It looks nothing up itself.", "For a whole report or a log, Extract pulls out every indicator at once."], tools: ["pivot", "extract"] },
    { id: "country", re: /\b(countr(y|ies)|(public|company|business|court|land|property) records?|compan(y|ies) regist(er|ry|ers|ries)|procurement|sanctions lists?|open data|registr(y|ies))\b/i,
      say: ["Country sources has checked lists of public records for ten countries so far: company registers, courts, procurement, sanctions and more. Name a country in the search box to open its list.", "Each list shows the date its links were last checked."], tools: ["osint-globe"] },
    { id: "damage", re: /\b(damage[sd]?|destroyed|destruction|disasters?|hurricanes?|cyclones?|typhoons?|floods?|flooding|flooded|wildfires?|earthquakes?|tsunamis?|tornado(es)?|rubble|collapsed|before and after|bomb(ed|ing)|airstrikes?|shell(ed|ing))\b/i,
      say: ["Damage spotter compares a before and an after satellite image of the same place and colours each building by likely damage: none, minor, major or destroyed. It was trained on natural disasters only (hurricanes, floods, wildfires, earthquakes, tsunamis, volcanoes, tornadoes) and has never seen war damage, so don't use it for conflict.", "Both images must show the same area, lined up, at about 0.3 to 0.8 metres per pixel. Minor and major damage are the least reliable levels: check every building yourself."], tools: ["damage-spotter", "pivot"] },
    { id: "satellite", re: /\b(satellite|imagery|aerial|sentinel|maxar|planet labs|google earth)\b/i,
      say: ["Ship spotter finds ships, and Plane spotter finds aircraft, in sharp satellite or aerial images (about 0.3 to 1 metre per pixel for ships, 0.3 to 0.5 for aircraft). Damage spotter compares before and after images of the same place after a natural disaster. Free 10-metre imagery such as Sentinel-2 is too coarse for any of them.", "For a place, paste its coordinates into the search box: Pivot opens them in several imagery services."], tools: ["ship-spotter", "plane-spotter", "damage-spotter", "pivot"] },
    { id: "video", re: /\b(videos?|clips?|footage|reels?|tiktoks?)\b/i,
      say: ["Video frames pulls the sharpest frame from each scene of a video, ready for reverse image search. That is how old footage passed off as new is usually caught.", "AI traces reads what the video file declares about how it was made."], tools: ["video-keyframes", "aitrace"] },
    { id: "photo", re: /\b(photos?|pictures?|images?|pics?|screenshots?|metadata|exif)\b/i,
      say: ["For a photo, start with Photo details: it shows what the file records about itself and helps you search for earlier copies.", "Then AI traces for what the file declares about AI, and Photo time to test a claimed time against the shadows."], tools: ["photo-details", "aitrace", "photo-time-check"] },
    { id: "network", re: /\b(network|graph|ontology|link analysis|links? between|relationships?|connections?|connected|maltego|who owns|ownership|map (the|a|my) (case|investigation|links))\b/i,
      say: ["Network maps the people, organisations, vessels, places, domains, addresses and files in a case, and the links between them. Every link carries its source and how sure it is, and nothing is inferred.", "Press Add from this case and it proposes what your saved entries record: files with their hashes, a vessel's operator and home port from the vessel list, a photo's position, the indicators in a result."], tools: ["network"] },
    { id: "privacy", re: /\b(upload(ed|s|ing)?|privacy|private|safe|secure|confidential|sensitive|servers?|stored?|track(ing|ed)?|leaves? (my|the|this) (computer|device|browser)|sent anywhere|who can see)\b/i,
      say: ["Your files are not uploaded. Each tool reads the file inside this browser tab.", "Some tools download their own code or a model the first time, so those services can see that the page was opened, never your file. A lookup link sends something only when you click it. The case file is kept in this browser.", "Gelert counts visits without cookies: only which tool was opened, which website sent you and the country you are in. Turn on Do Not Track or Global Privacy Control and nothing is counted."], tools: [] },
    { id: "case", re: /\b(case( file)?|reports?|export|evidence|chain of custody|save (a|the|my) results?|notes?|sha-?256|hash of (the|my) file)\b/i,
      say: ["Press Save result to case on any tool. The result is logged with the time, the tool's version, the file's name and its SHA-256, and a note from you.", "Export the case as a report, or as a file a colleague can import."], tools: [], openCase: true },
    { id: "agents", re: /\b(agents?|claude|mcp|plugins?|skills?|automate|api)\b/i,
      say: ["The agent pack gives an AI agent these checks as tools it can call, with the rules it works under and the same case log.", "In Claude Code: /plugin marketplace add OSINT-JOURNO/gelert"], tools: [], links: [["About the agent pack", "https://github.com/OSINT-JOURNO/gelert/tree/main/agent#readme"]] },
    { id: "local", re: /\b(offline|locally|self[- ]?host(ed)?|install|run it myself|own (computer|machine|server|laptop))\b/i,
      say: ["You can run Gelert on your own computer. Get the code from GitHub and run: python3 gelert.py", "Nothing is installed. The tools still fetch their model or runtime the first time you use them."], tools: [], links: [["The code", "https://github.com/OSINT-JOURNO/gelert"]] },
    { id: "cost", re: /\b(free|costs?|price|pricing|pay|paid|licen[cs]e|commercial|open[- ]source)\b/i,
      say: ["Gelert is free and open source (MIT), and so are its tools.", "One thing to know: the ship model is for non-commercial use, because of the data it was trained on."], tools: [] },
    { id: "about", re: /\b(gelert|who (made|built|runs)|about (this|you)|legend|hound|dog)\b/i,
      say: ["Gelert is OSINT JOURNO's set of free verification tools on one page.", "It is named after the hound in the Welsh legend, killed by his master, who saw blood on the dog's muzzle and an empty cradle and drew the wrong conclusion. The tools are for the minute before you decide."], tools: [] },
  ];
  const HELLO = { id: "hello", say: ["I'm a guide to these tools, with fixed answers. I'm not an AI, and nothing you type here leaves this page.", "Tell me what you have and what you want to know. Or paste a code, an address or a pair of coordinates."], tools: [] };
  const LOST = { id: "lost", say: ["I don't have an answer for that. I only know about the tools on this page.", "Try telling me what you have: a photo, a video, a satellite image, a ship or aircraft code, an address or a hash, a report, a draft, or a country."], tools: [] };

  // What to say to a question. ctx as for classify(), plus tlds. Returns { topic, say: [..], actions: [..] } where an
  // action is { label, tool, param } or { label, url } or { label, openCase: true }.
  function guide(text, ctx) {
    const t = String(text ?? "").trim().slice(0, 4000), c = ctx || {}, tools = c.tools || [], byId = (id) => tools.find((x) => x.id === id);
    if (!t) return { topic: HELLO.id, say: HELLO.say, actions: [] };
    const open = (ids) => ids.map(byId).filter(Boolean).map((tool) => ({ label: `Open ${tool.title}`, tool: tool.id, param: {} }));
    const topic = TOPICS.find((x) => x.re.test(t));
    if (topic && topic.id === "people") return { topic: topic.id, say: topic.say, actions: open(topic.tools) };

    // anything in the question that a tool can read directly: a code, an address, coordinates, a country with a list
    const found = [], seen = new Set(), add = (a) => { const k = a.tool + JSON.stringify(a.param); if (!seen.has(k) && found.length < 5) { seen.add(k); found.push(a); } };
    const whole = classify(t, c).filter((s) => s.score >= 78 && (s.param.q != null || s.param.iso || s.param.coords));
    whole.forEach((s) => add({ label: s.label, tool: s.tool, param: s.param }));
    if (!whole.length) {
      for (const raw of t.split(/\s+/)) { const w = raw.replace(/^[("'“‘\[]+|[)"'”’\],.;:!?]+$/g, ""); if (w.length >= 4 && w.length <= 40 && ((craftLikeness(w) === 2 && (/\d/.test(w) || w === w.toUpperCase())) || (c.vessels && matchVessels(w, c.vessels).some((m) => m.exact)))) classify(w, c).filter((s) => s.score >= 78).forEach((s) => add({ label: s.label, tool: s.tool, param: s.param })); }
      const pair = /(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/.exec(t);
      if (pair && parseCoords(`${pair[1]}, ${pair[2]}`)) classify(`${pair[1]}, ${pair[2]}`, c).forEach((s) => add({ label: s.label, tool: s.tool, param: s.param }));
      const inds = byId("pivot") ? extractIndicators(t, { tlds: c.tlds, hosts: false }).items.filter((i) => !(i.type === "domain" && i.note === "may be a file name")) : [];
      if (inds.length === 1) add({ label: `${TYPE_ONE[inds[0].type].replace(/^./, (ch) => ch.toUpperCase())}: ${inds[0].value.length > 46 ? inds[0].value.slice(0, 43) + "…" : inds[0].value}`, tool: "pivot", param: { q: inds[0].value } });
      else if (inds.length > 1 && byId("extract")) add({ label: `Pull ${inds.length} indicators out of that text`, tool: "extract", param: { q: t } });
      const f = " " + fold(t) + " ";
      for (const k of c.countries || []) if (k.sources && f.includes(" " + fold(k.name) + " ") && byId("osint-globe")) add({ label: `${k.name}: ${k.sources} checked sources`, tool: "osint-globe", param: { iso: k.iso } });
      for (const v of byId("vessels") ? c.vessels || [] : []) { const n = fold(v.name_en); if (n.length >= 6 && f.includes(" " + n + " ")) add({ label: `On the vessel list: ${v.name_en}`, tool: "vessels", param: { q: v.name_en } }); }
    }
    const pick = topic || (found.length ? null : /^(hi|hello|hey|help|hiya|good (morning|afternoon|evening))\b|what can you do|how does (this|it) work|\?$/i.test(t) && t.split(/\s+/).length <= 6 ? HELLO : LOST);
    const say = [...(found.length ? [found.length === 1 ? "I can see something in that which a tool can read:" : "I can see a few things in that which the tools can read:"] : []), ...(pick ? pick.say : [])];
    const actions = [...found, ...(pick ? open(pick.tools).filter((a) => !found.some((x) => x.tool === a.tool)) : []), ...((pick && pick.links) || []).map(([label, url]) => ({ label, url })), ...(pick && pick.openCase ? [{ label: "Open the case file", openCase: true }] : [])];
    const dedup = new Set();
    return { topic: pick ? pick.id : "value", say, actions: actions.filter((a) => { const k = a.tool ? a.tool + JSON.stringify(a.param) : a.url || "case"; if (dedup.has(k)) return false; dedup.add(k); return true; }) };
  }

  // ---------------------------------------------------------------- files
  function fileKind(name, mime) {
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(name || "") || ["", ""])[1].toLowerCase(), m = String(mime || "");
    if (m.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "avif", "tif", "tiff", "bmp"].includes(ext)) return "image";
    if (m.startsWith("video/") || ["mp4", "mov", "webm", "mkv", "avi", "m4v", "3gp"].includes(ext)) return "video";
    if (m === "application/pdf" || m.startsWith("text/") || ["pdf", "txt", "md", "html", "htm"].includes(ext)) return "doc";
    return "other";
  }
  const HOME_GROUP = { image: "photo", video: "video", doc: "text" };
  const toolsFor = (kind, tools) => tools.filter((t) => (t.accepts || []).includes(kind)).sort((a, b) => (a.group === HOME_GROUP[kind] ? 0 : 1) - (b.group === HOME_GROUP[kind] ? 0 : 1));
  function fmtBytes(n) { if (!Number.isFinite(n)) return ""; const u = ["bytes", "KB", "MB", "GB"]; let i = 0, v = n; while (v >= 1024 && i < 3) { v /= 1024; i++; } return `${i ? v.toFixed(v < 10 ? 1 : 0) : v} ${u[i]}`; }
  async function sha256Hex(buffer) {
    const d = await (globalThis.crypto || require("node:crypto").webcrypto).subtle.digest("SHA-256", buffer);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  // ---------------------------------------------------------------- the case file
  const MAX_TEXT = 20000, MAX_ENTRIES = 500, MAX_IMAGES = 6, MAX_IMAGE_CHARS = 1500000;
  const str = (v, n) => String(v ?? "").slice(0, n);
  const okImage = (s) => typeof s === "string" && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(s) && s.length <= MAX_IMAGE_CHARS;
  // Entries are plain text and JPEG/PNG data only. Everything read from a file or an import passes through here.
  function cleanEntry(e) {
    const inp = e && e.input ? e.input : {};
    return {
      id: str(e.id, 40) || "e" + Math.random().toString(36).slice(2, 10), at: /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(e.at) ? e.at : new Date().toISOString(),
      tool: { id: str(e.tool && e.tool.id, 40), name: str(e.tool && e.tool.name, 60), version: str(e.tool && e.tool.version, 140), question: str(e.tool && e.tool.question, 200) },
      input: { kind: ["file", "text", "none"].includes(inp.kind) ? inp.kind : "none", name: str(inp.name, 300), size: Number.isFinite(inp.size) ? inp.size : null, type: str(inp.type, 100),
        sha256: /^[0-9a-f]{64}$/.test(inp.sha256 || "") ? inp.sha256 : "", text: str(inp.text, 2048), unhashed: str(inp.unhashed, 200) },
      text: str(e.text, MAX_TEXT), images: (Array.isArray(e.images) ? e.images : []).filter(okImage).slice(0, MAX_IMAGES), note: str(e.note, MAX_TEXT), limit: str(e.limit, 600),
    };
  }
  function cleanCase(obj) {
    if (!obj || obj.format !== "gelert-case" || !obj.case || !Array.isArray(obj.entries)) throw new Error("This is not a Gelert case file.");
    return { case: { id: str(obj.case.id, 40) || "c" + Math.random().toString(36).slice(2, 10), title: str(obj.case.title, 200) || "Imported case", created: str(obj.case.created, 30) || new Date().toISOString() },
      entries: obj.entries.slice(0, MAX_ENTRIES).map(cleanEntry) };
  }
  const caseJSON = (c, entries) => JSON.stringify({ format: "gelert-case", formatVersion: 1, gelert: VERSION, exported: new Date().toISOString(), case: c, entries }, null, 1);

  const when = (iso) => iso.replace("T", " ").replace(/\.\d+Z$/, "Z").replace("Z", " UTC");
  function inputLine(i) {
    if (i.kind === "file") return `${i.name || "file"}${i.size != null ? ` (${fmtBytes(i.size)}${i.type ? ", " + i.type : ""})` : ""}`;
    if (i.kind === "text") return i.text;
    return "not recorded (chosen inside the tool, or one of its examples)";
  }
  const METHOD = (n) => `The ${n === 1 ? "check" : `${n} checks`} in this log ${n === 1 ? "was" : "were"} run with Gelert ${VERSION}, a set of open-source tools from OSINT JOURNO that run inside the web browser. The tools read files on the analyst's own computer and do not upload them. Each result is a lead that a person must confirm against other evidence; none is proof on its own. The version of each tool and the SHA-256 of each input file are listed so that the checks can be repeated.`;

  function reportMarkdown(c, entries) {
    const L = [`# ${c.title || "Untitled case"}`, "", `Verification log · ${entries.length} ${entries.length === 1 ? "entry" : "entries"} · exported ${when(new Date().toISOString())} · Gelert ${VERSION}`, ""];
    entries.forEach((e, i) => {
      L.push(`## ${i + 1}. ${e.tool.name || "Note"}${e.tool.question ? `: ${e.tool.question}` : ""}`, "", `- **When:** ${when(e.at)}`);
      if (e.tool.id) L.push(`- **Input:** ${inputLine(e.input)}`);
      if (e.input.sha256) L.push(`- **SHA-256:** \`${e.input.sha256}\``); else if (e.input.unhashed) L.push(`- **SHA-256:** ${e.input.unhashed}`);
      if (e.tool.version) L.push(`- **Tool version:** ${e.tool.version}`);
      if (e.text) L.push("", "**Result**", "", ...e.text.split("\n").map((l) => "> " + l));
      if (e.images.length) L.push("", `_${e.images.length} image${e.images.length === 1 ? "" : "s"} saved with this entry: see the HTML report._`);
      if (e.note) L.push("", "**Analyst's note**", "", e.note);
      if (e.limit) L.push("", `**Limit:** ${e.limit}`);
      L.push("");
    });
    L.push("## Method note (a draft to adapt)", "", METHOD(entries.filter((e) => e.tool.id).length), "");
    return L.join("\n");
  }
  function reportHTML(c, entries) {
    const rows = entries.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(when(e.at))}</td><td>${esc(e.tool.name || "Note")}</td><td>${esc(e.tool.id ? inputLine(e.input) : "")}</td><td class="mono">${esc(e.input.sha256 ? e.input.sha256.slice(0, 16) + "…" : "")}</td></tr>`).join("");
    const body = entries.map((e, i) => `<section class="entry"><h2>${i + 1}. ${esc(e.tool.name || "Note")}${e.tool.question ? `: ${esc(e.tool.question)}` : ""}</h2>
<dl><dt>When</dt><dd>${esc(when(e.at))}</dd>${e.tool.id ? `<dt>Input</dt><dd>${esc(inputLine(e.input))}</dd>` : ""}${e.input.sha256 ? `<dt>SHA-256</dt><dd class="mono">${esc(e.input.sha256)}</dd>` : e.input.unhashed ? `<dt>SHA-256</dt><dd>${esc(e.input.unhashed)}</dd>` : ""}${e.tool.version ? `<dt>Tool version</dt><dd class="mono">${esc(e.tool.version)}</dd>` : ""}</dl>
${e.text ? `<h3>Result</h3><pre>${esc(e.text)}</pre>` : ""}${e.images.map((src) => `<img src="${esc(src)}" alt="Image saved from the tool's result">`).join("")}
${e.note ? `<h3>Analyst's note</h3><p class="note">${esc(e.note)}</p>` : ""}${e.limit ? `<p class="limit"><b>Limit:</b> ${esc(e.limit)}</p>` : ""}</section>`).join("\n");
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(c.title || "Untitled case")}: verification log</title>
<style>body{font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:#1c2024;max-width:860px;margin:0 auto;padding:32px 20px}h1{font-size:1.9rem;margin:0 0 4px}h2{font-size:1.2rem;margin:0 0 10px}h3{font-size:1rem;margin:16px 0 6px}
.meta,.limit,table{color:#5b6470;font-size:.92rem}table{border-collapse:collapse;width:100%;margin:18px 0}td,th{border-bottom:1px solid #dde1e6;padding:6px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
.entry{border:1px solid #dde1e6;border-left:5px solid #0c7a4d;border-radius:8px;padding:16px 18px;margin:18px 0;break-inside:avoid}dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 16px;margin:0}dt{color:#5b6470}dd{margin:0;overflow-wrap:anywhere}
pre{white-space:pre-wrap;overflow-wrap:anywhere;background:#f6f7f9;border-radius:6px;padding:12px;font:.9rem/1.5 system-ui,sans-serif;margin:0}.mono{font-family:ui-monospace,Menlo,monospace;font-size:.86rem}img{max-width:100%;border:1px solid #dde1e6;border-radius:6px;margin:10px 0 0;display:block}
.note{white-space:pre-wrap}.method{border-top:2px solid #1c2024;margin-top:28px;padding-top:12px}</style></head><body>
<h1>${esc(c.title || "Untitled case")}</h1><p class="meta">Verification log · ${entries.length} ${entries.length === 1 ? "entry" : "entries"} · exported ${esc(when(new Date().toISOString()))} · Gelert ${VERSION}</p>
<table><thead><tr><th>#</th><th>When</th><th>Tool</th><th>Input</th><th>SHA-256</th></tr></thead><tbody>${rows}</tbody></table>
${body}
<section class="method"><h2>Method note (a draft to adapt)</h2><p>${esc(METHOD(entries.filter((e) => e.tool.id).length))}</p></section></body></html>`;
  }

  return { VERSION, esc, refang, defang, parseIPv4, parseIPv6, scopeIPv4, scopeIPv6, parseCoords, toDMS, parseIndicator, craftLikeness, matchVessels, classify, fileKind, toolsFor, fmtBytes, sha256Hex,
    guide, extractIndicators, indicatorsCSV, countsText, TYPE_NAME, EXTRACT_ORDER, cleanEntry, cleanCase, caseJSON, reportMarkdown, reportHTML, CATEGORY, fold };
});
