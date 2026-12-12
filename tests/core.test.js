// Run: node tests/core.test.js
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const G = require("../core.js");
const root = path.join(__dirname, "..");
const reg = JSON.parse(fs.readFileSync(path.join(root, "tools.json"), "utf8"));
const vessels = JSON.parse(fs.readFileSync(path.join(root, "data/vessels.json"), "utf8")).vessels;
const countries = JSON.parse(fs.readFileSync(path.join(root, "data/countries.json"), "utf8")).countries;
const tlds = new Set(JSON.parse(fs.readFileSync(path.join(root, "data/tlds.json"), "utf8")).tlds);
const ctx = { tools: reg.tools, vessels, countries, tlds };
const PM = require("../tools/photo-details/meta.js");
const photo = (f) => { const b = fs.readFileSync(path.join(__dirname, "files", f)); return PM.readMeta(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
let n = 0; const fail = (name, e) => { console.error("FAIL " + name + "\n  " + e.message); process.exitCode = 1; };
const test = (name, fn) => { try { const r = fn(); if (r && r.then) r.then(() => n++, (e) => fail(name, e)); else n++; } catch (e) { fail(name, e); } };
const one = (s) => { const r = G.parseIndicator(s); assert.equal(r.length, 1, `${s}: ${r.map((x) => x.type)}`); return r[0]; };
const types = (s) => G.parseIndicator(s).map((r) => r.type);

test("refang reads defanged forms", () => {
  assert.equal(G.refang("hxxps://example[.]com/a"), "https://example.com/a");
  assert.equal(G.refang("hxxp[://]evil(.)example[dot]org"), "http://evil.example.org");
  assert.equal(G.refang("192.0.2[.]1"), "192.0.2.1");
  assert.equal(G.refang("user[at]example[.]com"), "user@example.com");
  assert.equal(G.refang("  8.8.8.8 "), "8.8.8.8");
});
test("what came along with a copy is dropped", () => {
  assert.equal(G.refang("<https://example.com/a>"), "https://example.com/a"); assert.equal(G.refang("“8.8.8.8”,"), "8.8.8.8"); assert.equal(G.refang("example.com."), "example.com");
  assert.equal(G.refang("(see example.com)"), "see example.com"); assert.equal(G.refang("https://en.wikipedia.org/wiki/Gelert_(dog)"), "https://en.wikipedia.org/wiki/Gelert_(dog)");
  assert.equal(G.refang("2001:db8::"), "2001:db8::"); assert.equal(G.refang("48.8584, 2.2945"), "48.8584, 2.2945"); assert.equal(G.refang("CVE-2021-44228;"), "CVE-2021-44228");
  assert.deepEqual(types("8.8.8.8,"), ["ipv4"]); assert.deepEqual(types("<example.com>"), ["domain"]);
});
test("a link without its scheme", () => {
  const r = one("example.com/login?next=/home"); assert.equal(r.type, "url"); assert.equal(r.host, "example.com"); assert.equal(r.facts[0].value, "not given (read as http)");
  assert.equal(one("login.example[.]com:8443/a").host, "login.example.com"); assert.equal(one("192.0.2.7/admin").hostIsIp, true);
  assert.deepEqual(types("10.0.0.0/8"), ["ipv4"]); assert.deepEqual(types("example.com"), ["domain"]); assert.deepEqual(types("and/or"), []); assert.deepEqual(types("1/2"), []);
});
test("defang", () => {
  assert.equal(G.defang("ipv4", "8.8.8.8"), "8[.]8[.]8[.]8");
  assert.equal(G.defang("url", "https://a.example.com/x.html?y=1.2"), "hxxps://a[.]example[.]com/x.html?y=1.2");
  assert.equal(G.defang("email", "a.b@ex.org"), "a.b[@]ex[.]org");
});
test("IPv4 scopes", () => {
  const sc = (s) => G.scopeIPv4(G.parseIPv4(s).octets).scope;
  assert.equal(sc("8.8.8.8"), "public"); assert.equal(sc("10.1.2.3"), "private"); assert.equal(sc("172.16.0.1"), "private"); assert.equal(sc("172.31.255.255"), "private");
  assert.equal(sc("172.32.0.1"), "public"); assert.equal(sc("192.168.1.10"), "private"); assert.equal(sc("127.0.0.1"), "loopback"); assert.equal(sc("169.254.1.1"), "link-local");
  assert.equal(sc("100.64.0.1"), "shared"); assert.equal(sc("100.128.0.1"), "public"); assert.equal(sc("192.0.2.5"), "documentation"); assert.equal(sc("198.51.100.7"), "documentation");
  assert.equal(sc("203.0.113.9"), "documentation"); assert.equal(sc("224.0.0.1"), "multicast"); assert.equal(sc("240.0.0.1"), "reserved"); assert.equal(sc("255.255.255.255"), "broadcast");
  assert.equal(sc("198.18.0.1"), "benchmarking"); assert.equal(sc("198.20.0.1"), "public"); assert.equal(sc("0.1.2.3"), "this-network"); assert.equal(sc("1.1.1.1"), "public");
});
test("IPv4 parsing", () => {
  assert.equal(G.parseIPv4("256.1.1.1"), null); assert.equal(G.parseIPv4("1.2.3"), null); assert.equal(G.parseIPv4("01.2.3.4"), null);
  assert.deepEqual([G.parseIPv4("1.2.3.4:8080").port, G.parseIPv4("10.0.0.0/8").prefix], [8080, 8]);
  assert.equal(G.parseIPv4("1.2.3.4:70000"), null); assert.equal(G.parseIPv4("1.2.3.4/33"), null);
  const r = one("192.168.1.10"); assert.equal(r.public, false); assert.equal(r.pivots.length, 0);
  assert.ok(one("8.8.8.8").pivots.length >= 5);
});
test("IPv6", () => {
  assert.equal(G.parseIPv6("2001:0DB8:0000:0000:0000:0000:0000:0001").address, "2001:db8::1");
  assert.equal(G.parseIPv6("::1").address, "::1"); assert.equal(G.parseIPv6("::").address, "::");
  assert.equal(G.parseIPv6("[2001:db8::1]:443").port, 443); assert.equal(G.parseIPv6("fe80::1%eth0").address, "fe80::1");
  assert.equal(G.parseIPv6("1:2:3:4:5:6:7:8:9"), null); assert.equal(G.parseIPv6("1::2::3"), null); assert.equal(G.parseIPv6("12345::1"), null); assert.equal(G.parseIPv6("hello"), null);
  const sc = (s) => G.scopeIPv6(G.parseIPv6(s).groups);
  assert.equal(sc("::1").scope, "loopback"); assert.equal(sc("fe80::1").scope, "link-local"); assert.equal(sc("fd12:3456::1").scope, "private"); assert.equal(sc("2001:db8::1").scope, "documentation");
  assert.equal(sc("ff02::1").scope, "multicast"); assert.equal(sc("2606:4700:4700::1111").scope, "public"); assert.equal(sc("::ffff:192.0.2.1").v4, "192.0.2.1"); assert.equal(sc("64:ff9b::808:808").v4, "8.8.8.8");
  assert.equal(one("2606:4700:4700::1111").type, "ipv6");
});
test("URL", () => {
  const r = G.parseIndicator("hxxps://login.example[.]com:8443/a/b?user=1&next=2#top").find((x) => x.type === "url");
  assert.equal(r.host, "login.example.com"); assert.ok(r.wasDefanged); assert.ok(r.defanged.startsWith("hxxps://login[.]example[.]com:8443/a/b"));
  assert.ok(r.facts.some((f) => f.label === "Query parameters" && f.value === "user, next"));
  const trick = G.parseIndicator("https://paypal.com@evil.example/x").find((x) => x.type === "url");
  assert.equal(trick.host, "evil.example"); assert.match(trick.cautions[0], /real destination is evil\.example/);
  assert.ok(G.parseIndicator("http://192.0.2.7/a").find((x) => x.type === "url").hostIsIp);
  const maps = G.parseIndicator("https://www.google.com/maps/@48.8584,2.2945,17z");
  assert.deepEqual(maps.map((x) => x.type), ["url", "coords"]); assert.equal(maps[1].lat, 48.8584);
});
test("domain, email, hash, CVE, ATT&CK, ASN", () => {
  assert.equal(one("Example.COM").value, "example.com"); assert.deepEqual(types("example[.]co[.]uk"), ["domain"]);
  assert.match(one("invoice.pdf").cautions[0], /file ending/); assert.match(one("xn--pple-43d.com").cautions[0], /punycode/);
  assert.deepEqual(types("B-18901"), []); assert.deepEqual(types("N628TS"), []); assert.deepEqual(types("413212230"), []); assert.deepEqual(types("hello world"), []);
  const em = one("someone@example.org"); assert.equal(em.type, "email"); assert.equal(em.pivots.length, 0); assert.equal(em.domain, "example.org");
  assert.equal(one("d41d8cd98f00b204e9800998ecf8427e").algo, "MD5"); assert.equal(one("da39a3ee5e6b4b0d3255bfef95601890afd80709").algo, "SHA-1");
  assert.equal(one("E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855").value, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
  assert.deepEqual(types("780A1B"), []); assert.deepEqual(types("abcdef0123"), []);
  assert.equal(one("cve-2021-44228").value, "CVE-2021-44228"); assert.ok(one("CVE-2021-44228").pivots.some((p) => p.url === "https://nvd.nist.gov/vuln/detail/CVE-2021-44228"));
  assert.equal(one("t1566.001").pivots[0].url, "https://attack.mitre.org/techniques/T1566/001/"); assert.equal(one("TA0001").kind, "Tactic"); assert.equal(one("G0016").pivots[0].url, "https://attack.mitre.org/groups/G0016/");
  assert.equal(one("as15169").value, "AS15169"); assert.equal(one("AS64512").public, false); assert.equal(one("AS65551").public, false); assert.deepEqual(types("AS99999999999"), []);
});
test("coordinates", () => {
  const c = (s) => { const r = G.parseCoords(s); return r && [Number(r.lat.toFixed(4)), Number(r.lon.toFixed(4))]; };
  assert.deepEqual(c("48.8584, 2.2945"), [48.8584, 2.2945]); assert.deepEqual(c("48.8584 2.2945"), [48.8584, 2.2945]); assert.deepEqual(c("-33.8568,151.2153"), [-33.8568, 151.2153]);
  assert.deepEqual(c("33.8568S 151.2153E"), [-33.8568, 151.2153]); assert.deepEqual(c("N28.6139 E77.2090"), [28.6139, 77.209]); assert.deepEqual(c("40.6892° N, 74.0445° W"), [40.6892, -74.0445]);
  assert.deepEqual(c("28°36'50\"N 77°12'32\"E"), [28.6139, 77.2089]); assert.deepEqual(c("28°36′50″N, 77°12′32″E"), [28.6139, 77.2089]);
  assert.equal(c("91.5, 10.2"), null); assert.equal(c("12 34"), null); assert.equal(c("2024-05-01"), null); assert.equal(c("8.8.8.8"), null); assert.equal(c("hello"), null);
  assert.equal(G.toDMS(28.6139, "N", "S"), "28°36′50″N"); assert.equal(G.toDMS(-0.5, "N", "S"), "0°30′00″S");
  const r = one("48.8584, 2.2945"); assert.equal(r.type, "coords"); assert.ok(r.pivots.some((p) => p.url.includes("openstreetmap.org/?mlat=48.8584&mlon=2.2945")));
});
test("every lookup link is https and carries the value", () => {
  for (const s of ["8.8.8.8", "2606:4700:4700::1111", "example.com", "https://example.com/a?b=c", "d41d8cd98f00b204e9800998ecf8427e", "CVE-2021-44228", "T1566", "AS15169", "48.8584, 2.2945"])
    for (const r of G.parseIndicator(s)) for (const p of r.pivots) { assert.ok(p.url.startsWith("https://"), p.url); assert.ok(p.name && p.shows); new URL(p.url); }
});
test("ship and aircraft codes", () => {
  for (const s of ["413212230", "9861342", "IMO 9861342", "780A1B", "N628TS", "B-18901", "VP-BKA"]) assert.equal(G.craftLikeness(s), 2, s);
  for (const s of ["7700", "BQPY", "T1566"]) assert.equal(G.craftLikeness(s), 1, s);
  for (const s of ["hello", "china", "8.8.8.8", "example.com", ""]) assert.equal(G.craftLikeness(s), 0, s);
});
test("search box suggestions", () => {
  const top = (s) => { const r = G.classify(s, ctx); return r.length ? r[0] : null; }, tools = (s) => G.classify(s, ctx).map((x) => x.tool);
  assert.equal(top("413212230").tool, "vessels"); assert.match(top("413212230").label, /Da Yang Hao/); assert.ok(tools("413212230").includes("id-decoder"));
  assert.equal(top("412000000").tool, "id-decoder"); assert.equal(top("780A1B").tool, "id-decoder"); assert.equal(top("B-18901").tool, "id-decoder");
  assert.equal(top("8.8.8.8").tool, "pivot"); assert.equal(top("hxxp://example[.]com").tool, "pivot"); assert.equal(top("CVE-2021-44228").tool, "pivot"); assert.deepEqual(tools("CVE-2021-44228"), ["pivot"]);
  assert.deepEqual(tools("T1566").slice(0, 2), ["pivot", "id-decoder"]);
  assert.deepEqual(tools("48.8584, 2.2945"), ["pivot", "photo-time-check"]); assert.deepEqual(G.classify("48.8584, 2.2945", ctx)[1].param.coords, { lat: 48.8584, lon: 2.2945 });
  assert.equal(top("India").tool, "osint-globe"); assert.equal(top("India").param.iso, "IN"); assert.equal(top("japan").param.iso, "JP"); assert.equal(top("Kenya").param.iso, "KE"); assert.match(top("Kenya").detail, /no list yet/);
  assert.equal(top("da yang").tool, "vessels"); assert.equal(top("大洋号").tool, "vessels");
  assert.equal(top("ship").tool, "ship-spotter"); assert.equal(top("aitrace").tool, "aitrace"); assert.equal(top("deepfake"), null); assert.equal(top("shadow").tool, "photo-time-check");
  assert.equal(top("ground").tool, "groundline"); assert.equal(top("draft").tool, "groundline"); assert.equal(top("vessel").tool, "vessels"); assert.equal(top("ai traces").tool, "aitrace"); assert.deepEqual(G.classify("", ctx), []); assert.deepEqual(G.classify("zzzzqqq", ctx), []);
  for (const s of ["413212230", "India", "8.8.8.8", "ship"]) for (const x of G.classify(s, ctx)) assert.ok(reg.tools.some((t) => t.id === x.tool));
});
test("every indicator in a text", () => {
  const text = `The actor used hxxps://login.example[.]com/auth?x=1 and 203.0.113.7, later 198.51.100[.]23:8443 (C2). 203.0.113.7 again.
Dropper sha256 E3B0C44298FC1C149AFBF4C8996FB92427AE41E4649B934CA495991B7852B855, md5: d41d8cd98f00b204e9800998ecf8427e.
Exploits CVE-2021-44228; techniques T1566.001, T1059. Hosted on AS15169. Contact: abuse[at]example[.]org.
See report.pdf and readme.md, version of tool.exe. src=10.0.0.5 host:mail.example.net, [2001:db8::1]:443 end.The next. e.g. this i.e. that`;
  const r = G.extractIndicators(text, { tlds }), got = (type) => r.items.filter((i) => i.type === type).map((i) => i.value);
  assert.deepEqual(got("ipv4"), ["203.0.113.7", "198.51.100.23", "10.0.0.5"]); assert.deepEqual(got("ipv6"), ["2001:db8::1"]);
  assert.deepEqual(got("domain"), ["login.example.com", "readme.md", "mail.example.net"]); assert.deepEqual(got("url"), ["https://login.example.com/auth?x=1"]);
  assert.deepEqual(got("email"), ["abuse@example.org"]); assert.equal(got("hash").length, 2); assert.deepEqual(got("cve"), ["CVE-2021-44228"]); assert.deepEqual(got("attack"), ["T1566.001", "T1059"]); assert.deepEqual(got("asn"), ["AS15169"]);
  const by = (v) => r.items.find((i) => i.value === v);
  assert.equal(by("203.0.113.7").count, 2); assert.equal(by("198.51.100.23").wasDefanged, true); assert.equal(by("203.0.113.7").wasDefanged, false); assert.equal(by("10.0.0.5").note, "private network");
  assert.equal(by("readme.md").note, "may be a file name"); assert.equal(by("login.example.com").note, "host of a link"); assert.equal(by("login.example.com").derived, true);
  assert.equal(by("https://login.example.com/auth?x=1").defanged, "hxxps://login[.]example[.]com/auth?x=1"); assert.equal(by("abuse@example.org").defanged, "abuse[@]example[.]org");
  assert.equal(G.extractIndicators(text, { tlds, hosts: false }).items.some((i) => i.derived), false);
  assert.ok(G.extractIndicators("see report.pdf", {}).items.length === 1 && G.extractIndicators("see report.pdf", { tlds }).items.length === 0, "the list of real endings is what drops file names");
  assert.deepEqual(G.extractIndicators("", { tlds }).items, []); assert.deepEqual(G.extractIndicators("plain words, nothing else. Really", { tlds }).items, []);
  assert.equal(G.extractIndicators("x ".repeat(1200000), { tlds }).truncated, true); assert.equal(r.truncated, false); assert.equal(r.chars, text.length);
  assert.equal(G.countsText({ ipv4: 4, url: 1, cve: 2 }), "4 IPv4 addresses, 1 link and 2 CVEs"); assert.equal(G.countsText({ asn: 1 }), "1 AS number"); assert.equal(G.countsText({}), "");
  const csv = G.indicatorsCSV([{ type: "url", value: "=HYPERLINK(1)", defanged: 'a,"b"', count: 1, note: "+x" }]);
  assert.equal(csv.split("\r\n")[1], `url,'=HYPERLINK(1),"a,""b""",1,'+x`);
  const s = G.classify("seen 203.0.113.7 and evil.example.com today", ctx)[0]; assert.equal(s.tool, "extract"); assert.match(s.label, /Pull 2 indicators/);
  assert.notEqual((G.classify("ship spotter", ctx)[0] || {}).tool, "extract");
});
test("photo metadata", () => {
  for (const [f, fmt] of [["exif.jpg", "JPEG"], ["exif.png", "PNG"], ["exif.webp", "WebP"]]) {
    const m = photo(f), v = (label) => (m.rows.find((r) => r.label === label) || {}).value;
    assert.equal(m.format, fmt, f); assert.equal(v("Make"), "TestCam", f); assert.equal(v("Model"), "Model X", f); assert.equal(v("Software"), "Editor 2.0", f);
    assert.equal(v("Taken (camera clock)"), "2026-08-10 16:31:05.42 +03:00", f); assert.equal(v("File changed"), "2026-08-11 09:00:00 (no time zone recorded)", f);
    assert.equal(v("Satellite time (GPS)"), "2026-08-10 13:31:04 UTC", f); assert.equal(v("Position"), "-1.286400, 36.817200", f); assert.equal(v("Camera pointing"), "250.5° from true north", f);
    assert.ok(Math.abs(m.gps.lat + 1.2864) < 1e-6 && Math.abs(m.gps.lon - 36.8172) < 1e-6, f); assert.ok(m.has.exif, f);
    assert.deepEqual(m.groups.map((g) => g.title), ["Camera", "Time", "Place", "Software and editing"], f); assert.ok(m.groups[1].caveat.includes("camera clock"), f);
  }
  assert.equal(photo("bigendian.jpg").rows.find((r) => r.label === "Taken (camera clock)").value, "2025-12-31 23:59:58 -05:00");
  const none = photo("none.jpg"); assert.deepEqual(none.groups, []); assert.equal(none.format, "JPEG"); assert.ok(none.width > 0 && none.height > 0);
  const bad = photo("hostile.jpg"); assert.ok(bad.rows.some((r) => r.value.includes("<img src=x")), "hostile text is kept as text, for the page to escape");
  assert.match(PM.readMeta(new TextEncoder().encode("not a picture at all").buffer).unread, /doesn't look like/);
  assert.match(PM.readMeta(new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]).buffer).unread, /HEIC files aren't read/);
  assert.doesNotThrow(() => photo("damaged.jpg"));
  const good = fs.readFileSync(path.join(__dirname, "files", "exif.jpg")); let seed = 1; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (const f of ["exif.jpg", "exif.png", "exif.webp"]) { const src = fs.readFileSync(path.join(__dirname, "files", f));
    for (let i = 0; i < 1500; i++) { const b = Buffer.from(src), n = 1 + Math.floor(rnd() * 8); for (let k = 0; k < n; k++) b[Math.floor(rnd() * b.length)] = Math.floor(rnd() * 256);
      const cut = b.subarray(0, Math.floor(rnd() * b.length) + 1); assert.doesNotThrow(() => PM.readMeta(cut.buffer.slice(cut.byteOffset, cut.byteOffset + cut.length))); } }
  assert.ok(good.length > 0);
});
test("the guide's answers", () => {
  const g = (q) => G.guide(q, ctx), tools = (q) => g(q).actions.map((a) => a.tool || (a.url ? "link" : "case")), topic = (q) => g(q).topic;
  for (const [q, t, first] of [["is this photo AI generated?", "ai", "aitrace"], ["is this image real or fake", "ai", "aitrace"], ["when was this video filmed", "when", "photo-details"], ["where was this taken", "where", "photo-details"],
    ["has this clip appeared before", "before", "photo-details"], ["which aircraft is in this photo", "aircraft", "aircraft-shortlist"], ["check a draft my AI wrote", "draft", "groundline"], ["did the summary make things up", "draft", "groundline"],
    ["what is an MMSI", "code", "id-decoder"], ["how do I look at a suspicious link", "indicator", "pivot"], ["which ships are in this satellite image", "ship", "ship-spotter"],
    ["public records for a country", "country", "osint-globe"], ["what can I do with a video", "video", "video-keyframes"], ["I have a photo", "photo", "photo-details"]]) { assert.equal(topic(q), t, q); assert.equal(tools(q)[0], first, q); }
  for (const [q, t] of [["are my files uploaded anywhere", "privacy"], ["which houses did the hurricane destroy", "damage"], ["can it see bombing damage", "damage"], ["how do I export a report", "case"], ["can claude use this", "agents"], ["can I run it offline", "local"], ["how much does it cost", "cost"], ["what is gelert", "about"], ["hello", "hello"], ["the weather is nice", "lost"], ["", "hello"]]) assert.equal(topic(q), t, q);
  assert.deepEqual(tools("how do I export a report"), ["case"]); assert.deepEqual(tools("can claude use this"), ["link"]);
  // never people, whatever else the question mentions
  for (const q of ["who is this person in the photo", "identify the man in this video", "find this person's phone number", "can you do facial recognition on this picture"]) { assert.equal(topic(q), "people", q); assert.match(g(q).say[0], /doesn't identify, locate or look up people/); assert.ok(!tools(q).includes("aitrace")); }
  // values inside a question are picked out and handed to the right tool
  let r = g("what does MMSI 413212230 mean?"); assert.equal(r.topic, "code"); assert.deepEqual(r.actions.map((a) => [a.tool, a.param.q]), [["vessels", "413212230"], ["id-decoder", "413212230"]]); assert.match(r.say[0], /a few things/);
  r = g("413212230"); assert.equal(r.topic, "value"); assert.match(r.actions[0].label, /Da Yang Hao/);
  r = g("is 8.8.8.8 bad?"); assert.deepEqual(r.actions.map((a) => [a.tool, a.param.q]), [["pivot", "8.8.8.8"]]); assert.match(r.actions[0].label, /^IPv4 address: 8\.8\.8\.8$/);
  r = g("pull the IOCs from this: 203.0.113.7 and evil.example.com"); assert.equal(r.actions[0].tool, "extract"); assert.match(r.actions[0].label, /Pull 2 indicators/); assert.deepEqual(r.actions.map((a) => a.tool), ["extract", "pivot"]);
  r = g("it happened at 48.8584, 2.2945 they say"); assert.equal(r.actions[0].tool, "pivot"); assert.deepEqual(r.actions[1].param.coords, { lat: 48.8584, lon: 2.2945 });
  r = g("company records for India"); assert.deepEqual(r.actions.map((a) => [a.tool, a.param.iso]), [["osint-globe", "IN"]]);
  r = g("is the Da Yang Hao a state ship?"); assert.equal(r.actions[0].tool, "vessels"); assert.equal(r.actions[0].param.q, "Da Yang Hao");
  assert.ok(g("see readme.md for details").actions.every((a) => a.tool !== "pivot"), "a file name is not offered as a domain");
  assert.deepEqual(tools("Is this photo AI-made?"), ["aitrace", "photo-details", "video-keyframes"], "a hyphenated word is not read as an aircraft registration");
  assert.equal(g("whose plane is VP-BKA?").actions[0].tool, "id-decoder");
  // every answer is plain text and every tool it names exists
  for (const q of ["ai", "when", "where", "ship", "plane", "ip", "draft", "country", "privacy", "case", "agent", "free", "gelert", "x"]) { const a = g(q); assert.ok(a.say.length && a.say.every((p) => typeof p === "string" && !/[<>]/.test(p)), q); for (const x of a.actions) assert.ok(x.url ? /^https:\/\//.test(x.url) : x.openCase || reg.tools.some((t) => t.id === x.tool), q); }
});
test("network map", () => {
  const N = require("../tools/network/model.js");
  const entries = [{ tool: { id: "vessels", name: "vessel-list" }, at: "2026-12-10T10:00:00.000Z", input: { kind: "text", text: "413212230" }, text: "" },
    { tool: { id: "photo-details", name: "photo-details" }, at: "2026-12-10T10:01:00.000Z", input: { kind: "file", name: "exif.jpg", size: 1084, sha256: "a".repeat(64) }, text: "Position: -1.286400, 36.817200" },
    { tool: { id: "extract", name: "extract" }, at: "2026-12-10T10:02:00.000Z", input: { kind: "none" }, text: "https://login.example.com/a 203.0.113.7 CVE-2021-44228 someone@example.org see report.pdf" }];
  const g = { nodes: [], edges: [] }, r = N.absorb(g, N.fromCase(entries, { vessels, tlds }));
  const has = (type, label) => g.nodes.find((n) => n.type === type && n.label === label);
  assert.ok(has("vessel", "Da Yang Hao") && has("organisation", "Ministry of Natural Resources") && has("place", "Zhoushan, Zhejiang") && has("file", "exif.jpg") && has("ip", "203.0.113.7") && has("domain", "login.example.com") && has("indicator", "CVE-2021-44228"));
  assert.ok(!g.nodes.some((n) => /someone@|report\.pdf/.test(n.label)), "no email addresses, no file names taken for domains");
  assert.equal(has("vessel", "Da Yang Hao").ids.mmsi, "413212230"); assert.equal(has("file", "exif.jpg").ids.sha256, "a".repeat(64));
  const lines = N.linkLines(g).join("\n");
  assert.match(lines, /Ministry of Natural Resources operates or manages Da Yang Hao · reported · china-state-vessels, row CNV-R001/); assert.match(lines, /exif\.jpg was at -1\.28640, 36\.81720 · unverified · The file's own metadata/);
  assert.match(lines, /https:\/\/login\.example\.com\/a is on the domain login\.example\.com · confirmed/);
  assert.deepEqual(N.absorb(g, N.fromCase(entries, { vessels, tlds })), { nodes: 0, edges: 0 }, "adding the same case again adds nothing");
  assert.equal(r.nodes, g.nodes.length);
  // identifiers merge, names alone don't
  assert.equal(N.addNode(g, { type: "vessel", label: "DA YANG HAO (other spelling)", ids: { imo: "9861342" } }).added, false, "the same IMO number is the same vessel");
  assert.equal(N.addNode(g, { type: "person", label: "J. Smith" }).added, true); assert.equal(N.addNode(g, { type: "organisation", label: "J. Smith" }).added, true);
  // links: sources, confidence, problems
  const a = N.addNode(g, { type: "person", label: "A" }).node, b = N.addNode(g, { type: "organisation", label: "B" }).node;
  const e1 = N.addEdge(g, { from: a.id, to: b.id, relation: "member_of", confidence: "reported" }).edge;
  assert.ok(N.problems(g).some((p) => p.edge === e1.id && /no source/.test(p.text) && !p.soft));
  assert.equal(N.addEdge(g, { from: a.id, to: b.id, relation: "member_of", confidence: "confirmed", sources: [{ label: "Register" }] }).added, false);
  assert.equal(e1.confidence, "confirmed"); assert.equal(e1.sources.length, 1); assert.ok(!N.problems(g).some((p) => p.edge === e1.id && !p.soft));
  const odd = N.addEdge(g, { from: b.id, to: a.id, relation: "resolves_to", sources: [{ label: "x" }], confidence: "reported" }).edge;
  assert.ok(N.problems(g).some((p) => p.edge === odd.id && p.soft && /doesn't usually/.test(p.text)));
  assert.throws(() => N.addEdge(g, { from: a.id, to: "missing", relation: "linked" }));
  assert.equal(N.addEdge(g, { from: b.id, to: a.id, relation: "in_contact", sources: [{ label: "x" }] }).added, true); assert.equal(N.addEdge(g, { from: a.id, to: b.id, relation: "in_contact", sources: [{ label: "y" }] }).added, false, "an undirected link is the same both ways");
  // merge and remove
  const c = N.addNode(g, { type: "person", label: "A (alias)", sources: [{ label: "Post" }] }).node; N.addEdge(g, { from: c.id, to: b.id, relation: "owns", sources: [{ label: "z" }], confidence: "reported" });
  N.merge(g, a.id, c.id); assert.ok(!g.nodes.some((n) => n.id === c.id) && g.edges.some((e) => e.from === a.id && e.relation === "owns") && a.sources.some((s) => s.label === "Post"));
  const before = g.edges.length; N.removeNode(g, b.id); assert.ok(g.edges.length < before && !g.edges.some((e) => e.from === b.id || e.to === b.id));
  // hostile import is cleaned
  const bad = N.cleanGraph({ nodes: [{ id: "x", type: "wizard", label: "<img src=x onerror=1>", sources: [{ label: "s", href: "javascript:alert(1)" }, { href: "https://user:pw@evil.example/" }] }, { id: "x", label: "dup" }, { id: "y", type: "person", label: "Y" }],
    edges: [{ from: "x", to: "y", relation: "nope", confidence: "certain", date: "yesterday" }, { from: "x", to: "ghost" }] });
  assert.equal(bad.nodes.length, 2); assert.equal(bad.nodes[0].type, "indicator"); assert.equal(bad.nodes[0].sources.length, 1); assert.equal(bad.nodes[0].sources[0].href, "");
  assert.equal(bad.edges.length, 1); assert.deepEqual([bad.edges[0].relation, bad.edges[0].confidence, bad.edges[0].date], ["linked", "unverified", ""]);
  // exports
  const v = N.toVisualsJSON(g); assert.equal(v.schema_version, 1); assert.ok(v.edges.every((e) => e.records.length === 1 && v.records[e.records[0]]) && v.nodes.every((n) => v.types[n.kind]));
  assert.ok(v.edges.every((e) => v.relations[e.relation]) && Object.values(v.records).every((r) => r.sources.length));
  const gml = N.toGraphML({ nodes: [{ id: "a", type: "person", label: 'A <&> "B"', ids: {}, note: "", sources: [] }, { id: "b", type: "place", label: "P", ids: {}, note: "", sources: [] }], edges: [{ id: "e", from: "a", to: "b", relation: "was_at", confidence: "reported", date: "2026", note: "", sources: [{ label: "S", href: "https://s.example/" }] }] });
  assert.ok(gml.includes("A &lt;&amp;&gt; &quot;B&quot;") && gml.includes('source="a" target="b"'));
  assert.ok(N.toEdgesCSV(g).startsWith("Source,Target,Type,Label") && N.toNodesCSV({ nodes: [{ id: "1", type: "person", label: "=cmd()", ids: {}, note: "", sources: [] }] }).includes("'=cmd()"));
  assert.match(N.summary({ nodes: [{ type: "person" }, { type: "person" }, { type: "ip" }], edges: [] }), /^3 entities and 0 links \(2 people, 1 IP address\)\.$/);
});
test("files", () => {
  assert.equal(G.fileKind("a.JPG", ""), "image"); assert.equal(G.fileKind("clip.mov", ""), "video"); assert.equal(G.fileKind("x", "video/mp4"), "video"); assert.equal(G.fileKind("r.pdf", "application/pdf"), "doc");
  assert.equal(G.fileKind("a.zip", "application/zip"), "other");
  assert.deepEqual(G.toolsFor("image", reg.tools).map((t) => t.id), ["photo-details", "aitrace", "photo-time-check", "aircraft-shortlist", "ship-spotter", "plane-spotter", "damage-spotter"]);
  assert.deepEqual(G.toolsFor("video", reg.tools).map((t) => t.id), ["video-keyframes", "aitrace"]); assert.deepEqual(G.toolsFor("doc", reg.tools).map((t) => t.id), ["groundline", "extract"]);
  assert.equal(G.fmtBytes(512), "512 bytes"); assert.equal(G.fmtBytes(1536), "1.5 KB"); assert.equal(G.fmtBytes(5 * 1024 * 1024), "5.0 MB");
});
test("registry is complete and every tool page exists", () => {
  const groups = new Set(reg.groups.map((g) => g.id)), lock = JSON.parse(fs.readFileSync(path.join(root, "tools.lock.json"), "utf8"));
  for (const t of reg.tools) {
    for (const k of ["id", "name", "title", "icon", "group", "question", "does", "limit", "accepts", "input", "capture", "code"]) assert.ok(t[k], `${t.id}: ${k}`);
    assert.ok(t.title.length <= 16 && t.title.split(" ").length <= 2, `${t.id}: the title must be short`);
    assert.ok(groups.has(t.group), t.id); assert.ok(t.question.endsWith("?"), t.id); assert.ok(t.capture.text.length && t.capture.started, t.id);
    assert.ok(fs.existsSync(path.join(root, "tools", t.id, "index.html")), `${t.id}: page missing, run sync_tools.py`);
    assert.ok(t.native || lock[t.id], `${t.id}: not in tools.lock.json`);
  }
  assert.equal(new Set(reg.tools.map((t) => t.id)).size, reg.tools.length);
});
test("a case round-trips and a hostile import is defused", () => {
  const c = { id: "c1", title: "Port <b>visit</b>", created: "2026-12-09T10:00:00.000Z" };
  const e = G.cleanEntry({ id: "e1", at: "2026-12-09T10:01:02.000Z", tool: { id: "aitrace", name: "aitrace", version: "aitrace abc", question: "Q?" }, input: { kind: "file", name: "<img src=x onerror=alert(1)>.jpg", size: 2048, type: "image/jpeg", sha256: "a".repeat(64) },
    text: "<script>alert(1)</script>\nline two", images: ["data:image/jpeg;base64,AAAA", "javascript:alert(1)", "data:text/html;base64,AAAA", "data:image/svg+xml;base64,AAAA"], note: "my <i>note</i>", limit: "L" });
  assert.equal(e.images.length, 1);
  const back = G.cleanCase(JSON.parse(G.caseJSON(c, [e]))); assert.equal(back.entries.length, 1); assert.equal(back.entries[0].text, e.text); assert.equal(back.case.title, c.title);
  const html = G.reportHTML(c, [e]); assert.ok(!html.includes("<script>alert")); assert.ok(!html.includes("<img src=x")); assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;")); assert.ok(html.includes("Port &lt;b&gt;visit&lt;/b&gt;"));
  assert.ok(html.includes("a".repeat(64))); assert.ok(html.includes("Method note"));
  const md = G.reportMarkdown(c, [e]); assert.ok(md.includes("`" + "a".repeat(64) + "`")); assert.ok(md.includes("> line two")); assert.ok(md.includes("**Limit:** L"));
  assert.throws(() => G.cleanCase({ format: "other" })); assert.throws(() => G.cleanCase(null));
  const bad = G.cleanCase({ format: "gelert-case", case: { title: 5 }, entries: [{ tool: "x", input: { kind: "weird", sha256: "zz" }, images: "no", text: { a: 1 } }] });
  assert.equal(bad.entries[0].input.kind, "none"); assert.equal(bad.entries[0].input.sha256, ""); assert.deepEqual(bad.entries[0].images, []);
  assert.equal(G.cleanCase({ format: "gelert-case", case: {}, entries: Array(900).fill({}) }).entries.length, 500);
});
test("sha256", async () => { assert.equal(await G.sha256Hex(new Uint8Array([]).buffer), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"); });
process.on("exit", () => console.log(process.exitCode ? "some tests failed" : `${n} tests passed`));
