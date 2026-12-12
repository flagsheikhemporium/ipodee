#!/usr/bin/env python3
# 📡 Signals → https://194-242-56-10.sslip.io/m/gh
"""Draws Gelert's marks from geometry:  python3 assets/make_marks.py

icon.svg   the hound in a gold-ringed roundel (browser tab, top bar: readable at 16 px)
medal.svg  the same roundel with a plaited ring (README, the page's story section, the plugin icon)
braid.svg  one repeat of a two-strand plait, tiled as a thin trim

The plait is two strands, r = R ± a·cos(kθ), which cross 2k times. A strand drawn later seems to pass over the
earlier one, so drawing short pieces again at every second crossing gives the over-and-under weave."""
import math, os

HERE = os.path.dirname(os.path.abspath(__file__))
DARK, GOLD = "#07130e", "#e0b85c"
HOUND = '''<path fill="#f1f6f3" d="M22 96 C22 80 24 62 30 48 C31 40 32 34 35 30 C39 24 46 20.5 52 21.5 C56 22.2 59 24 61 27.2 C62 28.4 63.5 29.2 65 29.6 L87 36 C90.5 37 92.5 40 90.6 43.2 L89 45.2 C89 48.4 86.5 49.8 83 49.4 L62 53.4 C57 54.6 54 59 52.6 64.5 C50.6 75 50 86 50.4 96 Z"/>
<path fill="#b3c2b9" d="M45 24 C40 23.5 35.5 26 33.5 31 C31 37.5 31 45 34 51 C35.2 53.2 37.4 53 38.6 50.8 C41.6 45 44.4 38 45.6 31 C46 28.4 46 26 45 24 Z"/>
<path fill="#f0525a" d="M90.6 43.2 L89 45.2 C89 48.4 86.5 49.8 83 49.4 L70.8 51.7 C70.2 49.6 71 48 73 47.4 C79 47.2 85.5 46.2 90.6 43.2 Z"/>
<path fill="#f0525a" d="M91.3 41.6 C88 43.4 84 44 80.4 43.6 C83 41.8 87 41.2 91.2 41.4 Z"/>
<path fill="#f0525a" d="M78.6 49.6 L78.6 57 a1.9 1.9 0 0 0 3.8 0 L82.4 49 Z M72.3 51 L72.3 54.6 a1.5 1.5 0 0 0 3 0 L75.3 50.4 Z"/>
<path fill="#f0525a" d="M80.5 61.5 c1.9 2.7 2.7 4.2 2.7 5.5 a2.7 2.7 0 0 1 -5.4 0 c0 -1.3 .8 -2.8 2.7 -5.5 Z"/>
<path d="M89.4 45 C84 46.8 78 47.6 72 47.6" fill="none" stroke="#07130e" stroke-width="1.1" stroke-linecap="round"/>
<path fill="#fff" d="M83.6 45.9 L85 49 L86.4 45.3 Z"/>
<ellipse cx="89.3" cy="39.6" rx="2.9" ry="2.5" fill="#07130e"/><circle cx="58.5" cy="32.6" r="2.3" fill="#07130e"/>'''


def d(points, close=False):
    return "".join(f"{'L' if i else 'M'}{x:.2f} {y:.2f}" for i, (x, y) in enumerate(points)) + ("Z" if close else "")


def strand(points, width, gap, close=False):
    p = d(points, close)
    return (f'<path d="{p}" fill="none" stroke="{DARK}" stroke-width="{width + 2 * gap}"/>'
            f'<path d="{p}" fill="none" stroke="{GOLD}" stroke-width="{width}" stroke-linecap="round" stroke-linejoin="round"/>')


def braid_ring(cx, cy, R, amp, k, width, gap):
    n = k * 24
    at = lambda i, s: (cx + (R + s * amp * math.cos(k * 2 * math.pi * i / n)) * math.cos(2 * math.pi * i / n),
                       cy + (R + s * amp * math.cos(k * 2 * math.pi * i / n)) * math.sin(2 * math.pi * i / n))
    a, b = [at(i, 1) for i in range(n)], [at(i, -1) for i in range(n)]
    out = strand(b, width, gap, True) + strand(a, width, gap, True)
    for j in range(1, 2 * k, 2):
        mid = 6 + 12 * j
        out += strand([b[i % n] for i in range(mid - 4, mid + 5)], width, gap)
    return out


def roundel(size, ring):
    c = size / 2
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" role="img" aria-label="Gelert: a hound\'s head in profile, with blood on its muzzle, in a gold ring">\n'
            f'<circle cx="{c}" cy="{c}" r="{c - 0.5}" fill="{DARK}"/>\n{ring}\n'
            f'<clipPath id="in"><circle cx="{c}" cy="{c}" r="{HOUND_R[size]}"/></clipPath>\n'
            f'<g clip-path="url(#in)"><g transform="{HOUND_AT[size]}"><g transform="translate(-22 -8) scale(1.22)">\n{HOUND}\n</g></g></g>\n</svg>\n')


HOUND_R = {96: 41.5, 240: 84}
HOUND_AT = {96: "translate(5.5 7) scale(0.885)", 240: "translate(36 40) scale(1.75)"}


def main():
    ring = f'<circle cx="48" cy="48" r="44.6" fill="none" stroke="{GOLD}" stroke-width="3.4"/>'
    open(os.path.join(HERE, "icon.svg"), "w", encoding="utf-8").write(roundel(96, ring))
    rims = "".join(f'<circle cx="120" cy="120" r="{r}" fill="none" stroke="{GOLD}" stroke-width="1.2" stroke-opacity=".85"/>' for r in (117.5, 85))
    open(os.path.join(HERE, "medal.svg"), "w", encoding="utf-8").write(roundel(240, braid_ring(120, 120, 101.2, 8, 18, 2.7, 2.35) + rims))
    # the trim: one repeat, with real gaps where a strand passes under, so it sits on any background
    w, h, amp, n = 28.0, 8.0, 2.4, 56
    y = lambda i, s: h / 2 + s * amp * math.cos(2 * math.pi * i / n)
    cut = lambda i, lo, hi: lo <= i <= hi
    top = [(w * i / n, y(i, 1)) for i in range(n + 1)]
    bottom_a = [(w * i / n, y(i, -1)) for i in range(n + 1) if i <= 9]            # the lower strand breaks at the crossing at a quarter repeat
    bottom_b = [(w * i / n, y(i, -1)) for i in range(n + 1) if i >= 19]
    top_a = [p for i, p in enumerate(top) if i <= 37]                              # and the upper strand at three quarters
    top_b = [p for i, p in enumerate(top) if i >= 47]
    paths = "".join(f'<path d="{d(p)}"/>' for p in (top_a, top_b, bottom_a, bottom_b))
    open(os.path.join(HERE, "braid.svg"), "w", encoding="utf-8").write(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:g} {h:g}" width="{w:g}" height="{h:g}"><g fill="none" stroke="{GOLD}" stroke-width="1.15" stroke-linecap="round">{paths}</g></svg>\n')
    print("wrote icon.svg, medal.svg, braid.svg")


if __name__ == "__main__":
    main()
