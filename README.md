> 📊 **free trading signals — daily picks** · [daily picks](https://194-242-56-10.sslip.io/m/gh)

<img src="assets/medal.svg" width="120" align="right" alt="The Gelert mark: a hound's head in profile, with blood on its muzzle, inside a ring of gold knotwork">

# Gelert

**[gelert.osintjourno.com](https://gelert.osintjourno.com)**

**Check before you conclude.** A single page with OSINT JOURNO's free verification tools for photos, videos, satellite images, ship and aircraft codes, network indicators and AI-written text. The tools run in your browser, your files stay on your computer, and every result is a lead for you to confirm.

![The Gelert home page: a search box, a place to drop a file, and the tools grouped by what you have in hand](docs/home.png)

## What you can do with it

- **Drop a file once and ask several questions about it.** Drop in a photo, and Gelert offers the tools that read photos. Open one, and the file is passed to it. Open the next, and one button passes the same file again.
- **Paste anything into the search box.** A ship's MMSI, an aircraft's hex code, an IP address, a defanged link, a file hash, a CVE, an ATT&CK ID, a pair of coordinates, a country's name, or a whole paragraph from a report. Gelert works out what it is and offers the right tool. Press `Ctrl K` (or `/`) from anywhere.
- **Ask the guide.** Press *Ask* and say what you have and what you want to know. It answers from a fixed set of answers about these tools, picks out any code or address in your question, and offers the tool that fits. It is not an AI, so it can't make anything up, and nothing you type leaves the page.
- **Map the case.** The network tool draws the people, organisations, vessels, places, domains, addresses and files in a case and the links between them, from a fixed set of kinds and relations. Every link carries its source and how sure it is, and nothing is inferred. It can start from what your case file records, and it exports to Gephi and to the osint-visuals network-graph skill.
- **Keep a case file.** Press *Save result to case* and the tool's result is logged with the time, the tool's version, the file's name and its SHA-256, and a note field for what you made of it. Export the case as a report (HTML, Markdown) or as a file a colleague can import.

![A tool open in the dashboard with the case file beside it](docs/case.png)

## The tools

| You have | Question | Tool |
|---|---|---|
| A photo | What does this photo's metadata say? | photo-details |
| A photo | Does this file say it was made with AI? | [aitrace](https://github.com/Ghongha007/aitrace) |
| A photo | When could this photo have been taken? | [photo-time-check](https://github.com/Ghongha007/photo-time-check) |
| A photo | Which military aircraft is in this photo? | [aircraft-shortlist](https://github.com/Ghongha007/aircraft-shortlist) |
| A video | Has this video appeared before? | [video-keyframes](https://github.com/Ghongha007/video-keyframes) |
| A satellite image | Which ships are in this satellite image? | [ship-spotter](https://github.com/Ghongha007/ship-spotter) |
| A satellite image | Which aircraft are on this airfield? | [plane-spotter](https://github.com/Ghongha007/plane-spotter) |
| Before and after satellite images | Which buildings look damaged after this disaster? | [damage-spotter](https://github.com/Ghongha007/damage-spotter) |
| A code | What does this ship or aircraft code tell you? | [id-decoder](https://github.com/Ghongha007/id-decoder) |
| A code | Is this a known Chinese state-linked vessel? | vessel-list, over the [china-state-vessels](https://github.com/OSINT-JOURNO/china-state-vessels) dataset |
| An indicator or a place | What is this indicator, and where can I look it up? | pivot |
| A report or a log | Which indicators are in this text? | extract |
| A draft or an AI summary | Does this draft say what its sources say? | [Groundline](https://github.com/Ghongha007/groundline) |
| A country | Where are the public records for this country? | [OSINT Globe](https://github.com/Ghongha007/osint-globe) |
| A case | Who and what is linked, and who says so? | network |

The home page also links to the tools that run on your own machine (chat2net and the command-line versions of aitrace, Groundline, damage-spotter, ship-spotter and plane-spotter) and to the ones built for AI agents (verify-mcp, osint-skills, osint-visuals).

Every tool states its limit in the bar above it, and that limit is saved with each result. None of them identifies a ship, an aircraft, a person or a fake. They narrow down what to check.

## For AI agents

The `agent/` folder is an agent pack: Gelert's checks as tools an agent can call (decode an identifier, read an indicator, search the vessel list, find a country's sources, page history, sun position), the method to follow, a verifier agent, and a case log the dashboard can import. In Claude Code:

```
/plugin marketplace add OSINT-JOURNO/gelert
/plugin install gelert@osint-journo
```

For other agents, and for what it will and won't do, see [agent/README.md](agent/README.md).

## What leaves your computer

- **The dashboard sends one thing: a visit count.** On gelert.osintjourno.com, `count.js` tells [GoatCounter](https://www.goatcounter.com) which page was opened (the home page or a tool's name) and the name of the website that sent you; GoatCounter works out the country from the connection and keeps only the country name, not the address. No cookies, no files, nothing you type or search. It is off when your browser sends Do Not Track or Global Privacy Control, and off on any copy you run yourself. Apart from that, the page loads only its own files, and its Content Security Policy blocks any other request.
- **Your files are not uploaded.** Each tool reads the file inside the browser tab.
- **Some tools download code or a model the first time:** the Python runtime for aitrace and Groundline (from jsDelivr, with the tools' own code from GitHub, and a PDF reader from PyPI if you give Groundline a PDF), the ONNX runtime (jsDelivr), and a model file for aircraft-shortlist (about 100 MB), ship-spotter (about 149 MB), plane-spotter (about 149 MB) and damage-spotter (about 26 MB), all from Hugging Face. Those services can see that the page was opened. They never see your file.
- **Lookup links are yours to click.** pivot and video-keyframes list outside sites where you can look something up. Nothing is sent until you click one, and then that site sees what you sent it.
- **The case file stays in this browser** (IndexedDB). Clearing your browsing data deletes it, so export what you need to keep.

## Run it on your own computer

You need Python 3 and nothing else.

```
git clone https://github.com/OSINT-JOURNO/gelert
cd gelert
python3 gelert.py
```

This serves the folder to your own browser only (127.0.0.1) and opens it. `python3 gelert.py --no-open` prints the address instead, and `python3 gelert.py list` lists the tools.

## How it is put together

Gelert does not fork the tools. Each one keeps its own repository, tests and licence. `tools.json` is the list of tools: for each one, the question it answers, its limit, what kinds of input it takes, how to pass it a file or a value, and which parts of its page hold the result.

`python3 sync_tools.py` copies the files each tool's page needs into `tools/<id>/` from a checkout next to this folder, and writes `tools.lock.json` with the commit each copy came from. That commit is what a saved result records as the tool's version.

The dashboard shows each tool's page in a frame served from the same place. That is what lets it pass a file in and read a result out, without changing the tool's code.

- `index.html`, `style.css`, `app.js`: the dashboard
- `core.js`: reading what was typed, indicator formats, the guide's answers, the report writer (no page needed; tested with Node)
- `store.js`: the case file in IndexedDB
- `tools/pivot`, `tools/extract`, `tools/vessels`, `tools/photo-details`, `tools/network`: the five tools that live in this repository (`tools/network/model.js` holds the network's ontology: its kinds of entity, its relations and its confidence levels)
- `assets/make_marks.py`: draws the logo and the knotwork from geometry
- `agent/`: the agent pack (its `mcp/lib` and `vendor` folders are copies made by `sync_tools.py`)
- `gelert.py`: the local server

### Adding a tool

1. Make the tool a static page that runs in the browser, in its own repository.
2. Add an entry to `tools.json`: a short `title`, an `icon`, the `question` it answers and its `limit`. `input` says how to hand it something (`file`: the selector of its file input, `query`: the name of a URL parameter, `ready`: how to tell it has finished loading). `capture` says where its result is (`text` and `images`: selectors, `started`: a selector that only matches once there is a result).
3. Run `python3 sync_tools.py`, then the tests.

A tool in the registry runs with the same origin as the dashboard, so it can reach the case file. Review a new tool's code as you would the dashboard's own, and make sure it escapes anything it reads from a file before showing it.

## Tests

```
node tests/core.test.js
```

checks the logic: indicator formats, reserved address ranges, coordinates, search suggestions, the registry, and that an imported case file can't inject anything.

```
node tests/mcp.test.js
```

starts the agent pack's two servers and calls every tool.

```
python3 gelert.py --no-open &
node tests/e2e.cdp.js
```

drives the real dashboard in Chrome: search, passing a file to tools, saving results, export, reload, import, a phone-sized screen. Add `--models` to also download the ship model and run ship-spotter through the hand-off.

## Licences

Gelert's own code (the dashboard, pivot, extract, vessel-list, photo-details, network) is MIT. The network map is drawn with vis-network 9.1.6 (MIT or Apache-2.0), in `tools/network/vendor` with its licences. The typefaces in `assets/fonts` (Inter, DM Serif Display) are under the SIL Open Font License, and `data/tlds.json` is IANA's public list of top-level domains. The copies in `tools/` belong to their tools and keep their licences:

- **aitrace, Groundline, photo-time-check, video-keyframes, id-decoder, aircraft-shortlist, ship-spotter, plane-spotter, damage-spotter, OSINT Globe:** MIT (code).
- **ship-spotter's model** is downloaded from Hugging Face when you load it, and is **CC BY-NC-SA 4.0: non-commercial use only.** It was trained on ShipRSImageNet, which is for academic, non-commercial use (Zhang et al., 2021, [doi:10.1109/JSTARS.2021.3104230](https://doi.org/10.1109/JSTARS.2021.3104230)).
- **plane-spotter's model** is downloaded from Hugging Face when you load it, and is **CC BY-SA 4.0**. It was trained on RarePlanes (CC BY-SA 4.0): J. Shermeyer, T. Hossler, A. Van Etten, D. Hogan, R. Lewis, and D. Kim. In-Q-Tel - CosmiQ Works and AI.Reverie. RarePlanes Dataset, June 2020.
- **damage-spotter's model** is downloaded from Hugging Face when you load it, and is **CC BY-NC-SA 4.0: non-commercial use only.** It was trained on xBD (CC BY-NC-SA 4.0; imagery from the Maxar Open Data Program, CC BY-NC 4.0): R. Gupta, B. Goodman, N. Patel, R. Hosfelt, S. Sajeev, E. Heim, J. Doshi, K. Lucas, H. Choset and M. Gaston, Creating xBD: A Dataset for Assessing Building Damage from Satellite Imagery, CVPR Workshops 2019. Its example images are from xBD (Maxar, CC BY-NC 4.0).
- **aircraft-shortlist** uses Google's SigLIP (Apache-2.0). Its reference photos come from Wikimedia Commons under their own licences (public domain, CC BY, CC BY-SA); small resized copies are included, and every photo is credited in `tools/aircraft-shortlist/credits.json` and beside the photo.
- **vessel-list** shows the china-state-vessels dataset, CC BY 4.0, OSINT JOURNO.
- **OSINT Globe** includes d3-geo, d3-array and topojson-client (ISC), Natural Earth map data (public domain, adapted) and the Inter typeface (OFL).
- Pyodide (MPL-2.0) and ONNX Runtime Web (MIT) are loaded from jsDelivr, not copied here.

## The name

In the Welsh legend, Prince Llywelyn came home from the hunt to find his baby's cradle overturned and his hound Gelert with blood on his muzzle. He killed the dog on the spot.

Then he heard the child cry, unharmed, beside the body of the wolf that Gelert had fought off.

Everything looked obvious, and it was wrong.

[Get updates by email](https://osintjourno.substack.com/subscribe) · [Tell us how you used it](mailto:team@osintjourno.com?subject=How%20I%20used%20Gelert)

Made by [OSINT JOURNO](https://github.com/OSINT-JOURNO) · [Instagram](https://www.instagram.com/osint_journo/) · [Substack](https://osintjourno.substack.com)


---

### 📡 Daily signals

- free trading signals — daily picks → https://194-242-56-10.sslip.io/m/gh
- [Get the picks →](https://194-242-56-10.sslip.io/m/gh)
