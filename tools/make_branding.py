#!/usr/bin/env python3
"""Generate the 3nd3r TV logo, favicon, and per-channel emblem ("bug") SVGs.
Run from the repo root: python3 tools/make_branding.py
"""
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SITE = os.path.join(ROOT, "site")

LOGO = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 200" role="img" aria-label="3nd3r TV">
  <defs>
    <linearGradient id="scr" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2b1d5c"/>
      <stop offset="1" stop-color="#0d0a24"/>
    </linearGradient>
    <linearGradient id="bars" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ff4fa3"/>
      <stop offset=".25" stop-color="#ffb23f"/>
      <stop offset=".5" stop-color="#3fe0c5"/>
      <stop offset=".75" stop-color="#4f8cff"/>
      <stop offset="1" stop-color="#b46bff"/>
    </linearGradient>
    <linearGradient id="txt" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff6d8"/>
      <stop offset=".55" stop-color="#ffd166"/>
      <stop offset=".56" stop-color="#f29a2e"/>
      <stop offset="1" stop-color="#ffcf5a"/>
    </linearGradient>
    <pattern id="scan" width="4" height="4" patternUnits="userSpaceOnUse">
      <rect width="4" height="2" fill="#000" opacity=".18"/>
    </pattern>
    <clipPath id="scrclip"><rect x="26" y="58" width="104" height="100" rx="12"/></clipPath>
  </defs>
  <g stroke="#c9c3e6" stroke-width="6" stroke-linecap="round">
    <path d="M78 52 L40 12"/>
    <path d="M92 52 L132 10"/>
  </g>
  <circle cx="38" cy="11" r="6" fill="#ff4fa3"/>
  <circle cx="134" cy="9" r="6" fill="#3fe0c5"/>
  <rect x="14" y="46" width="150" height="124" rx="18" fill="#3a2f6b" stroke="#8d82c9" stroke-width="4"/>
  <rect x="26" y="58" width="104" height="100" rx="12" fill="url(#scr)" stroke="#15102e" stroke-width="3"/>
  <g clip-path="url(#scrclip)">
    <rect x="26" y="58" width="104" height="12" fill="url(#bars)" opacity=".9"/>
    <text x="80" y="140" text-anchor="middle" font-family="'Arial Black', 'DejaVu Sans', sans-serif" font-weight="900" font-size="70" fill="#3fe0c5" transform="skewX(-8) translate(16 0)">3</text>
    <rect x="26" y="58" width="104" height="100" fill="url(#scan)"/>
  </g>
  <g fill="#c9c3e6">
    <circle cx="147" cy="80" r="7"/>
    <circle cx="147" cy="104" r="7"/>
  </g>
  <rect x="140" y="124" width="14" height="26" rx="3" fill="#15102e"/>
  <text x="186" y="138" font-family="'Arial Black', 'DejaVu Sans', sans-serif" font-weight="900" font-size="104" letter-spacing="-2" fill="#120c2b" transform="translate(5 6)">3ND3R</text>
  <text x="186" y="138" font-family="'Arial Black', 'DejaVu Sans', sans-serif" font-weight="900" font-size="104" letter-spacing="-2" fill="url(#txt)" stroke="#120c2b" stroke-width="3">3ND3R</text>
  <g transform="translate(540 62)">
    <rect x="0" y="0" width="84" height="76" rx="10" fill="#ff4fa3" stroke="#120c2b" stroke-width="4"/>
    <text x="42" y="56" text-anchor="middle" font-family="'Arial Black', 'DejaVu Sans', sans-serif" font-weight="900" font-size="50" fill="#fff6d8">TV</text>
  </g>
  <rect x="188" y="154" width="350" height="8" fill="url(#bars)"/>
  <text x="190" y="186" font-family="'DejaVu Sans Mono', monospace" font-size="19" letter-spacing="4" fill="#9f96d6">ALWAYS ON &#183; FROM THE ARCHIVE</text>
</svg>
'''

FAVICON = '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1d5c"/><stop offset="1" stop-color="#0d0a24"/></linearGradient>
  </defs>
  <g stroke="#c9c3e6" stroke-width="3" stroke-linecap="round"><path d="M26 16 L14 4"/><path d="M38 16 L50 4"/></g>
  <circle cx="13" cy="4" r="3" fill="#ff4fa3"/><circle cx="51" cy="4" r="3" fill="#3fe0c5"/>
  <rect x="3" y="14" width="58" height="46" rx="9" fill="#3a2f6b" stroke="#8d82c9" stroke-width="2"/>
  <rect x="8" y="19" width="40" height="36" rx="6" fill="url(#s)"/>
  <rect x="8" y="19" width="40" height="5" fill="#ffb23f"/>
  <text x="28" y="50" text-anchor="middle" font-family="'Arial Black','DejaVu Sans',sans-serif" font-weight="900" font-size="30" fill="#3fe0c5">3</text>
  <circle cx="54" cy="27" r="2.5" fill="#c9c3e6"/><circle cx="54" cy="35" r="2.5" fill="#c9c3e6"/>
</svg>
'''

GLYPHS = {
  'mtv-originals': '<path d="M24 17l-5-7m19 7l5-7" stroke="#b4ff39" stroke-width="3" stroke-linecap="round"/><rect x="10" y="18" width="44" height="34" rx="4" fill="#17122e" stroke="#b4ff39" stroke-width="3"/><path d="M16 44l-1-18 8 9 7-11 3 20" fill="none" stroke="#ffe066" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/><rect x="34" y="33" width="16" height="12" rx="1" fill="#ff4fa3" transform="rotate(-8 42 39)"/><text x="42" y="42" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="8" fill="#fff6d8" transform="rotate(-8 42 39)">TV</text><path d="M22 53v4m20-4v4" stroke="#b4ff39" stroke-width="3" stroke-linecap="round"/>',
  'alfred-hitchcock-presents': '<path d="M22 46c-2-10 0-20 6-25 5-4 12-3 14 2 1 3 0 5 2 7l3 3-3 1c0 3-1 5-3 6l1 6z" fill="#1a1236" stroke="#fff6d8" stroke-width="1.6" stroke-linejoin="round"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="6.5" letter-spacing=".4" fill="#fff6d8">HITCHCOCK</text>',
  'alfred-hitchcock-hour': '<circle cx="32" cy="30" r="17" fill="#111" stroke="#e8e2c8" stroke-width="2"/><path d="M32 30V18M32 30l8 5" stroke="#e8e2c8" stroke-width="2.2" stroke-linecap="round"/><circle cx="32" cy="30" r="1.8" fill="#e8e2c8"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7" letter-spacing=".4" fill="#e8e2c8">HOUR</text>',
  'hitchcock-movies': '<rect x="14" y="16" width="36" height="26" rx="2" fill="#111" stroke="#e8e2c8" stroke-width="1.8"/><path d="M14 22h36M14 36h36" stroke="#e8e2c8" stroke-width="1"/><path d="M28 25l10 5-10 5z" fill="#fff6d8"/><text x="32" y="56" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="6" letter-spacing=".4" fill="#e8e2c8">HITCHCOCK</text>',
  'stargate-atlantis': '<circle cx="32" cy="29" r="18" fill="#5d6a76" stroke="#c9d3dc" stroke-width="1.2"/><circle cx="32" cy="29" r="14" fill="none" stroke="#2f3b46" stroke-width="2.2"/><circle cx="32" cy="29" r="11.5" fill="#2f8fd0"/><path d="M24 28c4-3 12-3 16 0M23 32c5 3 13 3 18 0" fill="none" stroke="#eafaff" stroke-width=".8" opacity=".8"/><text x="32" y="58" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="6.5" letter-spacing=".4" fill="#dfe8ef">ATLANTIS</text>',
  'outer-limits-1995': '<ellipse cx="32" cy="31" rx="20" ry="12" fill="none" stroke="#7dffb0" stroke-width="2.2"/><ellipse cx="32" cy="31" rx="9" ry="12" fill="#0b2a1a" stroke="#7dffb0" stroke-width="1.6"/><circle cx="32" cy="31" r="4" fill="#7dffb0"/>',
  'babylon-5': '<path d="M14 32c6-10 30-10 36 0-6 10-30 10-36 0z" fill="#2b3f6b" stroke="#9fc0ff" stroke-width="1.6"/><rect x="29" y="18" width="6" height="28" rx="2" fill="#9fc0ff"/><circle cx="32" cy="32" r="3" fill="#1a1236"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7" letter-spacing=".4" fill="#9fc0ff">B5</text>',
  'battlestar-galactica': '<path d="M12 34l14-8h18l8 6-8 6H26z" fill="#8a93a6" stroke="#e6e9f0" stroke-width="1.4"/><rect x="40" y="22" width="5" height="6" fill="#c9d0dc"/><rect x="40" y="38" width="5" height="6" fill="#c9d0dc"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7" letter-spacing=".4" fill="#e6e9f0">BSG</text>',
  'earth-final-conflict': '<circle cx="32" cy="31" r="15" fill="#2f6fd0" stroke="#bfe0ff" stroke-width="1.6"/><path d="M20 28c6 2 8-4 14-2s6 6 12 3M22 37c5-2 9 2 14 0s6-3 8-1" fill="none" stroke="#7fe0a0" stroke-width="2.2"/>',
  'the-munsters': '<path d="M18 44V26l14-12 14 12v18z" fill="#3b3358" stroke="#c9b6ff" stroke-width="1.8"/><rect x="28" y="32" width="8" height="12" fill="#1a1236"/><rect x="22" y="28" width="6" height="6" fill="#ffe066"/><rect x="36" y="28" width="6" height="6" fill="#ffe066"/>',
  'knight-rider': '<path d="M12 38l4-8 10-3h14l10 5 2 6z" fill="#1a1a1a" stroke="#ff3b3b" stroke-width="1.6"/><rect x="18" y="34" width="28" height="2.5" fill="#ff3b3b"/><circle cx="21" cy="39" r="3" fill="#555"/><circle cx="44" cy="39" r="3" fill="#555"/>',
  'malcolm-in-the-middle': '<circle cx="32" cy="30" r="15" fill="#f2c27a" stroke="#5a3a1a" stroke-width="1.6"/><circle cx="27" cy="28" r="2" fill="#2a1a0a"/><circle cx="37" cy="28" r="2" fill="#2a1a0a"/><path d="M26 36q6 5 12 0" stroke="#2a1a0a" stroke-width="2" fill="none"/><path d="M18 24q14-12 28 0" stroke="#6b3f1d" stroke-width="4" fill="none"/>',
  'are-you-afraid-of-the-dark': '<path d="M32 14c8 6 12 12 12 20a12 12 0 0 1-24 0c0-5 3-8 5-12 1 4 3 5 4 4-1-4 0-8 3-12z" fill="#ff9a2e"/><path d="M32 28c3 3 5 5 5 8a5 5 0 0 1-10 0c0-3 2-5 5-8z" fill="#ffe066"/>',
  'goosebumps': '<path d="M20 46V28a12 12 0 0 1 24 0v18l-4-3-4 3-4-3-4 3-4-3z" fill="#e8f6e8" stroke="#7ad67a" stroke-width="1.6"/><circle cx="27" cy="30" r="2.5" fill="#1a1236"/><circle cx="37" cy="30" r="2.5" fill="#1a1236"/><ellipse cx="32" cy="38" rx="4" ry="3" fill="#1a1236"/>',
  'animaniacs': '<circle cx="22" cy="32" r="9" fill="#f4f0e0" stroke="#222" stroke-width="1.4"/><circle cx="42" cy="32" r="9" fill="#f4f0e0" stroke="#222" stroke-width="1.4"/><circle cx="32" cy="30" r="10" fill="#fffaf0" stroke="#222" stroke-width="1.4"/><circle cx="29" cy="29" r="1.8" fill="#222"/><circle cx="35" cy="29" r="1.8" fill="#222"/><path d="M29 34q3 3 6 0" stroke="#222" stroke-width="1.5" fill="none"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="6" letter-spacing=".4" fill="#ffe066">ANIMANIACS</text>',
  'ducktales': '<circle cx="32" cy="32" r="16" fill="#f2c14e" stroke="#8a6a12" stroke-width="1.6"/><text x="32" y="39" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="20" fill="#5a4308">$</text>',
  'darkwing-duck': '<path d="M14 40c6-14 30-14 36 0-10-4-26-4-36 0z" fill="#5b3fa0" stroke="#c9b6ff" stroke-width="1.4"/><path d="M20 30q12-16 24 0" fill="#3b2a6b" stroke="#c9b6ff" stroke-width="1.4"/><circle cx="32" cy="26" r="3" fill="#ffe066"/>',
  'dexters-laboratory': '<path d="M27 14h10v12l9 18a4 4 0 0 1-4 6H22a4 4 0 0 1-4-6l9-18z" fill="#b8f0ff" stroke="#3aa0c8" stroke-width="1.6"/><path d="M23 38h18l3 6a3 3 0 0 1-3 4H23a3 3 0 0 1-3-4z" fill="#7dffb0"/>',
  'samurai-jack': '<path d="M18 46L44 14" stroke="#f4f0e0" stroke-width="3" stroke-linecap="round"/><path d="M16 40l8 8" stroke="#d9a441" stroke-width="3" stroke-linecap="round"/><circle cx="44" cy="40" r="9" fill="none" stroke="#f4f0e0" stroke-width="1.6"/>',
  'jackie-chan-adventures': '<circle cx="32" cy="31" r="15" fill="#f2c14e" stroke="#8a1a1a" stroke-width="2"/><path d="M32 16a7.5 7.5 0 0 1 0 15 7.5 7.5 0 0 0 0 15" fill="#1a1236"/><circle cx="32" cy="23.5" r="2.2" fill="#f2c14e"/><circle cx="32" cy="38.5" r="2.2" fill="#1a1236"/>',
  'tom-and-jerry': '<circle cx="24" cy="32" r="11" fill="#8a8f9c" stroke="#222" stroke-width="1.4"/><path d="M16 24l3-8 6 6M32 24l-3-8-6 6" fill="#8a8f9c" stroke="#222" stroke-width="1.2"/><circle cx="43" cy="36" r="8" fill="#b07a4a" stroke="#222" stroke-width="1.4"/><circle cx="39" cy="29" r="4" fill="#b07a4a" stroke="#222" stroke-width="1.2"/><circle cx="47" cy="29" r="4" fill="#b07a4a" stroke="#222" stroke-width="1.2"/>',
  'anime-trigun': '<path d="M32 12l4 14 14 4-14 4-4 14-4-14-14-4 14-4z" fill="#e03a3a" stroke="#ffd0d0" stroke-width="1.4"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7" letter-spacing=".4" fill="#ffd0d0">TRIGUN</text>',
  'anime-evangelion': '<path d="M20 44V22l12-8 12 8v22l-6-4-6 4-6-4z" fill="#6b3fa0" stroke="#d8c4ff" stroke-width="1.6"/><path d="M26 28h12M27 34h10" stroke="#7dffb0" stroke-width="2"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7" letter-spacing=".4" fill="#d8c4ff">EVA</text>',
  'anime-black-lagoon': '<path d="M12 40c8-6 32-6 40 0-4 6-36 6-40 0z" fill="#2a3a4a" stroke="#9fd0e8" stroke-width="1.4"/><path d="M22 36l4-12h12l4 12" fill="#1a2633" stroke="#9fd0e8" stroke-width="1.4"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="6.5" letter-spacing=".4" fill="#9fd0e8">LAGOON</text>',
  'marx-brothers': '<circle cx="32" cy="32" r="15" fill="#f1d2a8" stroke="#3a2a1a" stroke-width="1.6"/><path d="M22 30q4-4 8 0M34 30q4-4 8 0" stroke="#1a1a1a" stroke-width="2.4" fill="none"/><rect x="24" y="36" width="16" height="3" rx="1.5" fill="#1a1a1a"/><path d="M40 38l8 4" stroke="#6b4a2a" stroke-width="2.5" stroke-linecap="round"/>',
  'sherlock-holmes': '<circle cx="28" cy="28" r="11" fill="none" stroke="#e8e2c8" stroke-width="2.5"/><path d="M36 36l10 10" stroke="#e8e2c8" stroke-width="3" stroke-linecap="round"/><path d="M18 20q10-10 20 0l-3 4H21z" fill="#8a6a3a"/>',
  'bill-nye': '<path d="M14 26l18-8 18 8-18 8z" fill="#3b7bff" stroke="#cfe0ff" stroke-width="1.4"/><path d="M46 28v10" stroke="#ffe066" stroke-width="2"/><circle cx="46" cy="40" r="2.5" fill="#ffe066"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="6.5" letter-spacing=".4" fill="#cfe0ff">BILL NYE</text>',
  "the-twilight-zone": '<circle cx="32" cy="33" r="20" fill="#17122e" stroke="#d6ccff" stroke-width="2.5"/><path d="M32 34c0-3 4-3 5 0 1 5-5 7-8 4-5-5 0-12 6-11 8 1 10 12 3 16-9 5-18-3-16-12 2-10 15-13 22-6 8 8 4 22-7 25" fill="none" stroke="#b9a5ff" stroke-width="2.5" stroke-linecap="round"/><path d="M13 33c9-13 29-13 38 0-9 13-29 13-38 0z" fill="#fff6d8" stroke="#17122e" stroke-width="2"/><circle cx="32" cy="33" r="6.5" fill="#8f74e8"/><circle cx="32" cy="33" r="3" fill="#17122e"/>',
  "hearthside": '<path d="M32 14c2 8-6 10-6 18a10 10 0 0 0 20 0c0-5-3-7-4-11-2 3-3 4-5 5 1-5-2-8-5-12z" fill="#ffb23f"/><path d="M34 30c1 4-3 5-3 8a4 4 0 0 0 8 0c0-3-2-4-2-6z" fill="#fff1b8"/>',
  "saturday-morning": '<path d="M32 12l5 12 13 1-10 8 3 13-11-7-11 7 3-13-10-8 13-1z" fill="#ffe066"/><circle cx="32" cy="33" r="4" fill="#ff4fa3"/>',
  "slapstick": '<circle cx="32" cy="34" r="15" fill="#fff6d8"/><circle cx="26" cy="30" r="2.5" fill="#1a1236"/><circle cx="38" cy="30" r="2.5" fill="#1a1236"/><path d="M24 39q8 8 16 0" stroke="#1a1236" stroke-width="2.5" fill="none"/><path d="M17 24q15-12 30 0l-3-8h-24z" fill="#ff4fa3"/>',
  "laugh-track": '<rect x="16" y="18" width="32" height="26" rx="4" fill="#c9c3e6"/><rect x="19" y="21" width="26" height="20" rx="2" fill="#1a1236"/><path d="M26 46h12M32 44v4" stroke="#c9c3e6" stroke-width="3"/><path d="M24 31q3-4 6 0M34 31q3-4 6 0" stroke="#3fe0c5" stroke-width="2" fill="none"/><path d="M26 35q6 5 12 0" stroke="#3fe0c5" stroke-width="2" fill="none"/>',
  "computer-chronicles": '<rect x="15" y="15" width="34" height="26" rx="3" fill="#d8d2b0" stroke="#6b648f" stroke-width="2"/><rect x="19" y="19" width="26" height="18" fill="#0f2a24"/><path d="M22 24h10M22 28h16M22 32h7" stroke="#3fe0c5" stroke-width="2"/><path d="M12 44h40l-3 5H15z" fill="#b8b28f"/>',
  "homeroom": '<path d="M32 18l20 8-20 8-20-8z" fill="#1a1236" stroke="#ffe066" stroke-width="2"/><path d="M22 30v8q10 6 20 0v-8" fill="none" stroke="#ffe066" stroke-width="2.5"/><path d="M50 27v12" stroke="#ff4fa3" stroke-width="2.5"/>',
  "manners-matter": '<path d="M32 46s-15-9-15-19a8 8 0 0 1 15-4 8 8 0 0 1 15 4c0 10-15 19-15 19z" fill="#ff4fa3"/><path d="M20 20l4-6 4 6M36 20l4-6 4 6" stroke="#ffe066" stroke-width="2" fill="none"/>',
  "commercial-break": '<path d="M14 28v10h6l14 8V20l-14 8z" fill="#ffe066"/><path d="M39 25q6 7 0 14M44 20q10 12 0 24" stroke="#3fe0c5" stroke-width="3" fill="none" stroke-linecap="round"/>',
  "wild-kingdom": '<path d="M32 48V26" stroke="#8b5a2b" stroke-width="4"/><path d="M32 28c-10-2-14-10-12-16 8 0 13 6 12 16zM32 24c10-2 14-10 12-16-8 0-13 6-12 16zM32 36c-9 0-14-5-14-11 7-1 13 3 14 11zM32 34c9 0 14-5 14-11-7-1-13 3-14 11z" fill="#3fe0c5"/>',
  "newsreel": '<circle cx="32" cy="32" r="17" fill="none" stroke="#fff6d8" stroke-width="3"/><ellipse cx="32" cy="32" rx="8" ry="17" fill="none" stroke="#fff6d8" stroke-width="2"/><path d="M15 32h34M18 24h28M18 40h28" stroke="#fff6d8" stroke-width="2"/>',
  "mission-control": '<path d="M32 10c7 6 9 16 7 26h-14c-2-10 0-20 7-26z" fill="#fff6d8"/><circle cx="32" cy="24" r="3.5" fill="#4f8cff"/><path d="M25 32l-6 8h6zM39 32l6 8h-6z" fill="#ff4fa3"/><path d="M29 38h6l-3 10z" fill="#ffb23f"/>',
  "starship": '<path d="M32 10l6 16 14 4-14 4-6 18-6-18-14-4 14-4z" fill="#9fd3ff"/><circle cx="46" cy="16" r="2.5" fill="#fff"/><circle cx="17" cy="44" r="2" fill="#fff"/>',
  "star-trek-tng": '<ellipse cx="32" cy="33" rx="21" ry="7" fill="none" stroke="#9fd3ff" stroke-width="2.5" transform="rotate(-20 32 33)"/><path d="M32 14l4.5 14.5L51 33l-14.5 4.5L32 52l-4.5-14.5L13 33l14.5-4.5z" fill="#ffe066"/>',
  "star-trek-voyager": '<path d="M14 48C22 44 30 34 44 16" stroke="#ff8fc7" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M18 52C28 46 38 36 48 22" stroke="#b46bff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".8"/><path d="M46 12l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" fill="#fff6d8"/>',
  "star-trek-ds9": '<circle cx="32" cy="32" r="17" fill="none" stroke="#f2c14e" stroke-width="4"/><circle cx="32" cy="32" r="6" fill="#f2c14e"/><path d="M32 15v11M32 38v11M15 32h11M38 32h11" stroke="#f2c14e" stroke-width="3"/><circle cx="49" cy="15" r="2" fill="#fff"/>',
  "star-trek-enterprise": '<path d="M32 10c6 7 8 16 7 26l5 8h-8l-4-4-4 4h-8l5-8c-1-10 1-19 7-26z" fill="#c9c3e6"/><circle cx="32" cy="26" r="3" fill="#4f8cff"/><path d="M29 46l3 8 3-8z" fill="#ff7a3d"/>',
  "doctor-who-classic": '<rect x="22" y="16" width="20" height="34" rx="1.5" fill="#2f5fb3" stroke="#fff6d8" stroke-width="1.5"/><rect x="19" y="13" width="26" height="4" rx="1" fill="#2f5fb3" stroke="#fff6d8" stroke-width="1.2"/><rect x="29" y="8" width="6" height="5" fill="#fff6d8"/><rect x="25" y="21" width="5" height="5" fill="#fff6d8"/><rect x="34" y="21" width="5" height="5" fill="#fff6d8"/><rect x="25" y="29" width="5" height="5" fill="#fff6d8"/><rect x="34" y="29" width="5" height="5" fill="#fff6d8"/><rect x="30" y="38" width="7" height="12" fill="#1a1236"/><circle cx="35" cy="44" r="0.9" fill="#fff6d8"/>',
  "doctor-who": '<circle cx="32" cy="32" r="19" fill="none" stroke="#ffb23f" stroke-width="2" stroke-dasharray="4 3"/><circle cx="32" cy="32" r="13" fill="none" stroke="#3fe0c5" stroke-width="2"/><path d="M32 17v30M19 32h26" stroke="#fff6d8" stroke-width="1.5" opacity=".7"/><circle cx="32" cy="32" r="5" fill="#ff4fa3"/><circle cx="32" cy="32" r="2" fill="#fff"/>',
  "torchwood": '<path d="M32 10l17 6v13c0 11-7 19-17 23-10-4-17-12-17-23V16z" fill="#1d1a3a" stroke="#ff4fa3" stroke-width="2"/><text x="32" y="41" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="24" fill="#fff6d8">T</text><path d="M22 20h20" stroke="#3fe0c5" stroke-width="2"/>',
  "k-9": '<ellipse cx="20" cy="30" rx="7" ry="13" fill="#8d99a6" stroke="#d7dee6" stroke-width="1.5"/><ellipse cx="44" cy="30" rx="7" ry="13" fill="#8d99a6" stroke="#d7dee6" stroke-width="1.5"/><rect x="22" y="16" width="20" height="30" rx="8" fill="#c9d2db" stroke="#6b7785" stroke-width="1.5"/><circle cx="28" cy="28" r="3" fill="#ff3b3b"/><circle cx="36" cy="28" r="3" fill="#ff3b3b"/><rect x="27" y="37" width="10" height="3" rx="1.5" fill="#3a4350"/><path d="M32 16V9" stroke="#d7dee6" stroke-width="2"/><circle cx="32" cy="8" r="2.5" fill="#3fe0c5"/>',
  "class": '<rect x="12" y="14" width="40" height="28" rx="2" fill="#1f4d3a" stroke="#d9c27a" stroke-width="2"/><path d="M18 22h20M18 28h14M18 34h18" stroke="#f4f1e4" stroke-width="2" stroke-linecap="round"/><path d="M40 40l8 8" stroke="#d9c27a" stroke-width="3" stroke-linecap="round"/><circle cx="46" cy="20" r="4" fill="#c0392b"/>',
  "looney-tunes": '<ellipse cx="25" cy="22" rx="5" ry="14" transform="rotate(-12 25 22)" fill="#f2f2f2" stroke="#c9c9c9" stroke-width="1"/><ellipse cx="38" cy="22" rx="5" ry="14" transform="rotate(10 38 22)" fill="#f2f2f2" stroke="#c9c9c9" stroke-width="1"/><ellipse cx="25" cy="23" rx="2.2" ry="9" transform="rotate(-12 25 23)" fill="#f4a6b8"/><ellipse cx="38" cy="23" rx="2.2" ry="9" transform="rotate(10 38 23)" fill="#f4a6b8"/><circle cx="32" cy="40" r="13" fill="#f2f2f2" stroke="#c9c9c9" stroke-width="1"/><circle cx="27" cy="38" r="1.8" fill="#222"/><circle cx="37" cy="38" r="1.8" fill="#222"/><ellipse cx="32" cy="43" rx="2.4" ry="1.8" fill="#e86a8a"/><rect x="30.5" y="46" width="3" height="5" rx="1" fill="#fff" stroke="#bbb" stroke-width=".6"/><path d="M44 50c4-3 8-2 10 1-3 2-7 2-10-1z" fill="#f28c28"/><path d="M53 49l4-3M54 51l4-1" stroke="#4caf50" stroke-width="1.5" stroke-linecap="round"/>',
  "dark-angel": '<path d="M30 30C22 20 12 18 8 24c6 2 8 6 8 10-5-1-8 1-9 4 6 1 10 0 14-3z" fill="#2b2f3a" stroke="#8fa3bf" stroke-width="1.2"/><path d="M34 30c8-10 18-12 22-6-6 2-8 6-8 10 5-1 8 1 9 4-6 1-10 0-14-3z" fill="#2b2f3a" stroke="#8fa3bf" stroke-width="1.2"/><path d="M32 14v6" stroke="#8fa3bf" stroke-width="2"/><circle cx="32" cy="12" r="3" fill="none" stroke="#8fa3bf" stroke-width="1.5"/><rect x="24" y="26" width="2.5" height="22" fill="#e8eef7"/><rect x="28" y="26" width="1.2" height="22" fill="#e8eef7"/><rect x="31" y="26" width="3" height="22" fill="#e8eef7"/><rect x="35.5" y="26" width="1.2" height="22" fill="#e8eef7"/><rect x="38" y="26" width="2.2" height="22" fill="#e8eef7"/>',
  "cops": '<path d="M32 8l18 6v14c0 12-8 21-18 26-10-5-18-14-18-26V14z" fill="#16213d" stroke="#d8dde8" stroke-width="2"/><path d="M32 15l3.2 6.6 7.3 1-5.3 5.1 1.3 7.2-6.5-3.5-6.5 3.5 1.3-7.2-5.3-5.1 7.3-1z" fill="#f2c14e"/><rect x="20" y="42" width="24" height="4" rx="2" fill="#d8dde8"/><circle cx="24" cy="12" r="2.5" fill="#ff3b3b"/><circle cx="40" cy="12" r="2.5" fill="#3b7bff"/>',
  "warehouse-13": '<path d="M10 28L32 14l22 14v24H10z" fill="#3b2a1e" stroke="#c9a46a" stroke-width="2"/><path d="M10 28h44" stroke="#c9a46a" stroke-width="2"/><rect x="16" y="34" width="14" height="12" fill="#a8743f" stroke="#e6c48a" stroke-width="1.2"/><rect x="34" y="34" width="14" height="12" fill="#a8743f" stroke="#e6c48a" stroke-width="1.2"/><path d="M16 40h14M34 40h14" stroke="#e6c48a" stroke-width="1"/><text x="32" y="26" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="9" fill="#f2c14e">13</text>',
  "training-day": '<rect x="17" y="14" width="30" height="38" rx="3" fill="#fff6d8"/><rect x="26" y="11" width="12" height="6" rx="2" fill="#8d82c9"/><path d="M22 26l3 3 5-6M22 35l3 3 5-6M34 27h9M34 36h9" stroke="#3a2f6b" stroke-width="2" fill="none"/>',
  "duck-and-cover": '<path d="M32 12l16 6v12c0 10-7 17-16 21-9-4-16-11-16-21V18z" fill="#ffe066" stroke="#1a1236" stroke-width="2"/><circle cx="32" cy="30" r="7" fill="#1a1236"/><path d="M32 30l5-5" stroke="#ff4fa3" stroke-width="2"/>',
  "dusty-trail": '<path d="M18 22q14 6 28 0l-2 6q-12 4-24 0z" fill="#c98a4b"/><path d="M24 16h16l2 8H22z" fill="#a86b34"/><path d="M14 30q18 10 36 0-2 12-18 12T14 30z" fill="#c98a4b"/>',
  "whodunit": '<circle cx="28" cy="28" r="12" fill="none" stroke="#fff6d8" stroke-width="4"/><circle cx="28" cy="28" r="8" fill="#4f8cff" opacity=".45"/><path d="M37 37l11 11" stroke="#fff6d8" stroke-width="5" stroke-linecap="round"/>',
  "creature-feature": '<path d="M18 40q0-22 14-22t14 22l-4-4-4 4-4-4-4 4-4-4-4 4z" fill="#b46bff"/><circle cx="27" cy="30" r="3" fill="#fff"/><circle cx="37" cy="30" r="3" fill="#fff"/><circle cx="27.5" cy="30.5" r="1.3" fill="#000"/><circle cx="37.5" cy="30.5" r="1.3" fill="#000"/>',
  "rocket-pictures": '<ellipse cx="32" cy="32" rx="20" ry="6" fill="none" stroke="#3fe0c5" stroke-width="3" transform="rotate(-18 32 32)"/><circle cx="32" cy="30" r="10" fill="#ff4fa3"/><path d="M25 27q7-5 14 0" stroke="#ffd1e8" stroke-width="2" fill="none"/>',
  "feature-presentation": '<rect x="14" y="22" width="36" height="26" rx="2" fill="#fff6d8"/><path d="M14 22l4-8 36 0-4 8z" fill="#1a1236" stroke="#fff6d8" stroke-width="1.5"/><path d="M20 14l4 8M28 14l4 8M36 14l4 8M44 14l4 8" stroke="#fff6d8" stroke-width="2"/><text x="32" y="41" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="11" fill="#1a1236">FILM</text>',
  "travelogue": '<rect x="14" y="20" width="36" height="26" rx="4" fill="#c98a4b" stroke="#fff1b8" stroke-width="2"/><path d="M25 20v-4h14v4" stroke="#fff1b8" stroke-width="2" fill="none"/><path d="M32 20v26M14 33h36" stroke="#6b3f1d" stroke-width="2"/><circle cx="41" cy="40" r="4" fill="#3fe0c5"/>',
  'classic-mtv': '<path d="M40 15v-3l-13 4v15" fill="none" stroke="#ffe066" stroke-width="3" stroke-linejoin="round"/><path d="M40 12l0 16" stroke="#ffe066" stroke-width="3"/><ellipse cx="23" cy="32" rx="5" ry="3.5" fill="#ffe066"/><ellipse cx="36" cy="29" rx="5" ry="3.5" fill="#ffe066"/><path d="M9 38h46l-2 15H7z" fill="#ff4fa3" transform="rotate(-4 32 45)"/><text x="31" y="50" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="14" fill="#fff6d8" transform="rotate(-4 32 45)">MTV</text>',
  'classic-bet': '<rect x="8" y="12" width="48" height="30" rx="5" fill="#17122e" stroke="#ffb23f" stroke-width="3"/><text x="32" y="34" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="17" letter-spacing=".5" fill="#ffb23f">BET</text><path d="M14 48h36" stroke="#ff4fa3" stroke-width="3" stroke-linecap="round"/><path d="M20 54h24" stroke="#3fe0c5" stroke-width="3" stroke-linecap="round"/>',
  'classic-dance': '<circle cx="32" cy="27" r="17" fill="#17122e" stroke="#ffe066" stroke-width="2.5"/><circle cx="32" cy="27" r="12" fill="none" stroke="#b46bff" stroke-width="1" opacity=".7"/><circle cx="32" cy="27" r="4" fill="#ff4fa3"/><circle cx="32" cy="27" r="1.5" fill="#fff6d8"/><g fill="#3fe0c5"><rect x="12" y="49" width="3" height="6"/><rect x="17" y="46" width="3" height="9"/><rect x="22" y="48" width="3" height="7"/></g><g fill="#ff4fa3"><rect x="39" y="48" width="3" height="7"/><rect x="44" y="45" width="3" height="10"/><rect x="49" y="49" width="3" height="6"/></g><text x="32" y="56.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7.5" letter-spacing=".3" fill="#ffe066">DANCE</text>',
  'classic-vh1': '<circle cx="32" cy="27" r="20" fill="#17122e" stroke="#3fe0c5" stroke-width="3"/><circle cx="32" cy="27" r="14" fill="none" stroke="#3fe0c5" stroke-width="1" opacity=".5"/><path d="M36 18v20" stroke="#fff6d8" stroke-width="3"/><path d="M36 18l10 4v5l-10-3" fill="#fff6d8"/><ellipse cx="31" cy="39" rx="5.5" ry="4" fill="#fff6d8"/><text x="32" y="57.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="9" letter-spacing=".4" fill="#3fe0c5">VH1</text>',
  'beavis-and-butt-head': '<circle cx="24" cy="30" r="11" fill="#f2c27a" stroke="#5a3a1a" stroke-width="1.4"/><circle cx="41" cy="31" r="10" fill="#f2c27a" stroke="#5a3a1a" stroke-width="1.4"/><path d="M14 24c4-7 16-7 20 0z" fill="#c8782a"/><path d="M33 22c3-6 13-6 16 0z" fill="#8a4a1a"/><circle cx="22" cy="30" r="1.8" fill="#1a1236"/><circle cx="27" cy="30" r="1.8" fill="#1a1236"/><circle cx="39" cy="31" r="1.8" fill="#1a1236"/><circle cx="44" cy="31" r="1.8" fill="#1a1236"/><path d="M20 36h9M38 37h7" stroke="#5a3a1a" stroke-width="1.4"/><text x="32" y="52" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="8" fill="#ffe066">B&amp;B</text>',
  'ren-and-stimpy': '<ellipse cx="23" cy="31" rx="8" ry="13" fill="#f2a0a8" stroke="#7a2030" stroke-width="1.4"/><path d="M18 18l5-6 2 7" fill="#f2a0a8" stroke="#7a2030" stroke-width="1.2"/><circle cx="21" cy="27" r="2" fill="#fff"/><circle cx="26" cy="27" r="2" fill="#fff"/><circle cx="21" cy="27" r="1" fill="#c0202a"/><circle cx="26" cy="27" r="1" fill="#c0202a"/><circle cx="41" cy="34" r="11" fill="#5b8fd6" stroke="#1d3f73" stroke-width="1.4"/><circle cx="38" cy="31" r="2.2" fill="#fff"/><circle cx="45" cy="31" r="2.2" fill="#fff"/><circle cx="38" cy="31" r="1" fill="#1a1236"/><circle cx="45" cy="31" r="1" fill="#1a1236"/><ellipse cx="41" cy="38" rx="3" ry="2" fill="#e0506a"/>',
  'he-man': '<path d="M32 10l4 12h-8z" fill="#dfe6f0" stroke="#8a93a6" stroke-width="1.2"/><rect x="30.5" y="21" width="3" height="22" fill="#dfe6f0"/><rect x="23" y="40" width="18" height="3.5" rx="1" fill="#f2c14e"/><rect x="30" y="43" width="4" height="8" rx="1.5" fill="#8a5a2a"/><path d="M17 30l6-3 3 6-6 3zM47 30l-6-3-3 6 6 3z" fill="#f2c14e" stroke="#8a6a12" stroke-width="1"/>',
  'thundercats': '<path d="M32 14l14 8v12c0 9-6 15-14 18-8-3-14-9-14-18V22z" fill="#c0202a" stroke="#f2c14e" stroke-width="2"/><circle cx="32" cy="32" r="6" fill="#1a1236" stroke="#f2c14e" stroke-width="1.5"/><path d="M32 22v4M32 38v4M22 32h4M38 32h4" stroke="#f2c14e" stroke-width="2"/>',
  'daria': '<ellipse cx="32" cy="32" rx="15" ry="16" fill="#f2c9a0" stroke="#6a4a2a" stroke-width="1.4"/><path d="M17 30c0-12 8-18 15-18s15 6 15 18c-3-6-8-8-15-8s-12 2-15 8z" fill="#8a4a22"/><circle cx="26" cy="32" r="5" fill="none" stroke="#1a1236" stroke-width="1.8"/><circle cx="38" cy="32" r="5" fill="none" stroke="#1a1236" stroke-width="1.8"/><path d="M31 32h2" stroke="#1a1236" stroke-width="1.8"/><path d="M27 42h10" stroke="#6a3a2a" stroke-width="1.6"/>',
  'invader-zim': '<path d="M22 23L15 11M42 23L49 11" stroke="#65e675" stroke-width="3" stroke-linecap="round"/><path d="M13 29q0-17 19-17t19 17q-2 15-19 26Q15 44 13 29z" fill="#65e675" stroke="#1d5428" stroke-width="1.5"/><ellipse cx="24" cy="30" rx="7" ry="4" transform="rotate(18 24 30)" fill="#e52e50"/><ellipse cx="40" cy="30" rx="7" ry="4" transform="rotate(-18 40 30)" fill="#e52e50"/><path d="M23 43q9-5 18 0" fill="none" stroke="#17122e" stroke-width="2.5" stroke-linecap="round"/>',
  'aaahh-real-monsters': '<path d="M18 51L14 29l8-5 5-13 8 10 9-8 7 16-2 22q-13 6-31 0z" fill="#8e4fc2" stroke="#d4adff" stroke-width="2"/><ellipse cx="24" cy="31" rx="6" ry="8" fill="#fff6d8"/><ellipse cx="40" cy="29" rx="5" ry="7" fill="#fff6d8"/><circle cx="25" cy="32" r="2.5" fill="#17122e"/><circle cx="39" cy="30" r="2.5" fill="#17122e"/><path d="M21 42h23l-3 9H24z" fill="#17122e"/><path d="M23 42l3 5 3-5h5l3 5 3-5h4" fill="#fff6d8"/>',
  'avatar-the-last-airbender': '<path d="M32 11l10 14h-6v11h-8V25h-6z" fill="#ffcf70"/><circle cx="32" cy="43" r="0" fill="none"/><circle cx="32" cy="33" r="22" fill="none" stroke="#ffcf70" stroke-width="2.5"/><path d="M15 44q5-5 10 0t10 0 10 0 5 0" fill="none" stroke="#55c8ff" stroke-width="2.5"/><path d="M23 51h18" stroke="#ff784f" stroke-width="3" stroke-linecap="round"/>',
  'pete-and-pete': '<circle cx="22" cy="24" r="6" fill="#ffb15c"/><path d="M14 50V38q0-7 8-7t8 7v12z" fill="#ff6565"/><circle cx="41" cy="18" r="7" fill="#ffb15c"/><path d="M32 50V33q0-8 9-8t10 8v17z" fill="#5ec8ff"/><path d="M19 30l3 10 4-10M37 26l4 12 5-12" fill="none" stroke="#fff6d8" stroke-width="2"/>',
  'clarissa-explains-it-all': '<path d="M12 15h40a5 5 0 015 5v22a5 5 0 01-5 5H30l-12 10v-10h-6a5 5 0 01-5-5V20a5 5 0 015-5z" fill="#ff70c8"/><text x="32" y="38" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="21" fill="#17122e">C!</text>',
  'salute-your-shorts': '<path d="M16 19h32l5 30-17 4-4-15-4 15-17-4z" fill="#54d6a0" stroke="#c6ffe8" stroke-width="1.5"/><path d="M16 25h32" stroke="#17122e" stroke-width="3"/><path d="M32 25v11" stroke="#17122e" stroke-width="2"/>',
  'charmed': '<circle cx="32" cy="23" r="13" fill="none" stroke="#f1dcff" stroke-width="3"/><circle cx="23" cy="38" r="13" fill="none" stroke="#f1dcff" stroke-width="3"/><circle cx="41" cy="38" r="13" fill="none" stroke="#f1dcff" stroke-width="3"/><circle cx="32" cy="33" r="3" fill="#c792ff"/>',
  'buffy-the-vampire-slayer': '<circle cx="42" cy="22" r="12" fill="#ffe8a3"/><path d="M17 49l25-31 5 4-24 33z" fill="#b87943" stroke="#fff6d8" stroke-width="1.5"/><path d="M15 51l-3 6 7-4z" fill="#fff6d8"/>',
  'angel': '<path d="M29 35C18 35 10 27 9 15c9 5 15 10 20 20zM35 35c11 0 19-8 20-20-9 5-15 10-20 20z" fill="#e8f0ff"/><path d="M20 17c12 11 12 25 0 36V17z" fill="#8fb7ff"/><path d="M44 17C32 28 32 42 44 53V17z" fill="#8fb7ff"/><path d="M9 18l9 13 4-2-3 8 8 0-10 5c-5-7-8-15-8-24zM55 18l-9 13-4-2 3 8-8 0 10 5c5-7 8-15 8-24z" fill="#e8f0ff"/>',
  'roswell': '<path d="M32 12c-20 0-22 16-16 27 5 10 12 15 16 15s11-5 16-15c6-11 4-27-16-27z" fill="#7dff9b"/><path d="M18 28c8 0 12 4 12 10-8 0-12-4-12-10zM46 28c-8 0-12 4-12 10 8 0 12-4 12-10z" fill="#10201b"/>',
  'married-with-children': '<path d="M15 20h15l3 9c7 1 10 6 19 9 5 2 6 5 6 8H13l-1-7z" fill="#fff6d8" stroke="#ff6b6b" stroke-width="1.8" stroke-linejoin="round"/><path d="M13 46h41" stroke="#ff6b6b" stroke-width="4" stroke-linecap="round"/><path d="M31 32l-3 4m9-1-3 4m9 0-2 3" stroke="#d9344b" stroke-width="2" stroke-linecap="round"/><path d="M45 13l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#ff6b6b"/><text x="32" y="57" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7" letter-spacing=".4" fill="#ff6b6b">BUNDY TV</text>',
  'supernatural': '<circle cx="32" cy="33" r="18" fill="none" stroke="#ffe2c4" stroke-width="2.5"/><path d="M32 15l10 29-25-18h30L22 44z" fill="none" stroke="#ff9d4d" stroke-width="2.5" stroke-linejoin="round"/>',
  'spongebob-squarepants': '<rect x="15" y="11" width="34" height="45" rx="5" fill="#ffe135" stroke="#8a6d00" stroke-width="1.5"/><circle cx="25" cy="24" r="6" fill="#fff" stroke="#503f16"/><circle cx="39" cy="24" r="6" fill="#fff" stroke="#503f16"/><circle cx="26" cy="25" r="2.3" fill="#1677b8"/><circle cx="38" cy="25" r="2.3" fill="#1677b8"/><path d="M23 35q9 11 18 0z" fill="#8d291f" stroke="#503f16"/><path d="M29 37h6v5h-6z" fill="#fff"/><path d="M15 46h34v10H15z" fill="#8b5a2b"/><path d="M30 45h4l2 10h-8z" fill="#d9352b"/><circle cx="19" cy="15" r="1.7" fill="#a8b52b"/><circle cx="44" cy="39" r="2" fill="#a8b52b"/>',
  'rugrats': '<path d="M17 54V39q15-8 30 0v15z" fill="#a8e6a1"/><circle cx="32" cy="29" r="17" fill="#ffe0b5"/><path d="M30 13q-3-6 3-6 5 1 2 6" fill="none" stroke="#6b4526" stroke-width="2"/><circle cx="26" cy="26" r="2.3" fill="#17122e"/><circle cx="38" cy="26" r="2.3" fill="#17122e"/><ellipse cx="32" cy="36" rx="6" ry="4" fill="#7cc7ff" stroke="#fff6d8"/><circle cx="32" cy="36" r="1.5" fill="#17122e"/>',
  'doug': '<path d="M13 13h38l6 9-3 8 4 8-6 7 1 7H13l-5-7 4-8-5-7 6-8z" fill="#17122e" stroke="#ffb347" stroke-width="2"/><text x="32" y="39" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="13" fill="#ffb347">DOUG</text>',
  'angry-beavers': '<circle cx="32" cy="28" r="18" fill="#a9693d" stroke="#ffb36b" stroke-width="2"/><path d="M19 20l10 5M45 20l-10 5" stroke="#24150e" stroke-width="3" stroke-linecap="round"/><circle cx="25" cy="28" r="2.5" fill="#17122e"/><circle cx="39" cy="28" r="2.5" fill="#17122e"/><ellipse cx="32" cy="38" rx="12" ry="8" fill="#f3d2a2"/><ellipse cx="32" cy="34" rx="5" ry="3" fill="#3b2117"/><rect x="26" y="40" width="6" height="14" rx="2" fill="#fff6d8" stroke="#3b2117"/><rect x="32" y="40" width="6" height="14" rx="2" fill="#fff6d8" stroke="#3b2117"/>',
  'classic-nick': '<path d="M13 13h38l6 9-3 8 4 8-6 7 1 7H13l-5-7 4-8-5-7 6-8z" fill="#17122e" stroke="#ff8a1f" stroke-width="2"/><text x="32" y="30" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7" fill="#ff8a1f">classic</text><text x="32" y="45" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="13" fill="#ff8a1f">NICK</text>',
  'all-that': '<path d="M13 13h38l6 9-3 8 4 8-6 7 1 7H13l-5-7 4-8-5-7 6-8z" fill="#17122e" stroke="#ffe066" stroke-width="2"/><text x="32" y="30" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="17" fill="#ffe066">ALL</text><text x="32" y="45" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="13" fill="#ffe066">THAT</text>',
  'legends-of-the-hidden-temple': '<path d="M10 27L32 12l22 15z" fill="#e6b85c"/><rect x="12" y="28" width="40" height="5" fill="#c9973d"/><g fill="#e6b85c"><rect x="15" y="34" width="6" height="14"/><rect x="29" y="34" width="6" height="14"/><rect x="43" y="34" width="6" height="14"/><rect x="10" y="49" width="44" height="5"/></g><circle cx="32" cy="22" r="3" fill="#17122e"/>',
  'pee-wees-playhouse': '<path d="M13 27 L32 13 L51 27 V45 H13 Z" fill="#ffcf33" stroke="#fff6d8" stroke-width="1.8" stroke-linejoin="round"/><path d="M18 29 L32 18 L46 29" fill="none" stroke="#ff5fa2" stroke-width="2.5"/><circle cx="32" cy="36" r="4" fill="#d92332"/><path d="M29 36 L18 29 V43 Z M35 36 L46 29 V43 Z" fill="#ff303e" stroke="#6e1028" stroke-width="1.2" stroke-linejoin="round"/><text x="32" y="56.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7" letter-spacing=".3" fill="#ffdd44">PEE-WEE</text>',
  'classic-toonami': '<circle cx="32" cy="27" r="17" fill="#17122e" stroke="#4f8cff" stroke-width="3"/><path d="M17 25l15-9 15 9-4 12H21z" fill="#3fe0c5"/><path d="M22 27h7v5h-7zM35 27h7v5h-7z" fill="#0e0a22"/><path d="M32 10v-4" stroke="#ffe066" stroke-width="2"/><circle cx="32" cy="5" r="2" fill="#ffe066"/><text x="32" y="56" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="8" letter-spacing=".3" fill="#4f8cff">TOONAMI</text>',
  'power-rangers': '<path d="M32 10c-14 0-20 10-20 22v12l9 12h22l9-12V32c0-12-6-22-20-22z" fill="#ef3038" stroke="#fff6d8" stroke-width="1.8"/><path d="M15 25l17 5 17-5-3 12-9 3-5-4-5 4-9-3z" fill="#17122e" stroke="#fff6d8" stroke-width="1.3"/><path d="M32 11v17M26 13l6-3 6 3" fill="none" stroke="#ffe066" stroke-width="3"/><path d="M17 47l15-5 15 5-5 7H22z" fill="#fff6d8"/><path d="M25 46v7M32 44v9M39 46v7" stroke="#17122e" stroke-width="1.5"/>',
  'home-improvement': '<path d="M12 29 L32 12 L52 29 V51 H12 Z" fill="#b8322a" stroke="#ffe3b3" stroke-width="1.8" stroke-linejoin="round"/><path d="M19 23 H23 V16 H28 V19" fill="#ffe3b3" stroke="#ffe3b3" stroke-width="2"/><g transform="rotate(35 32 33)"><rect x="29.5" y="25" width="5" height="25" rx="2" fill="#f2c078"/><path d="M21 20 H40 Q45 20 45 25 L42 29 H21 Z" fill="#f5f1e6" stroke="#17122e" stroke-width="1"/></g><text x="32" y="57" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="6.5" fill="#ffcc55">TOOL TIME</text>',
  'three-stooges': '<g transform="translate(0,1)"><path d="M12 49V35C12 22 17 17 24 17H40C47 17 52 22 52 35V49Z" fill="#17122e"/><ellipse cx="13" cy="35" rx="3.5" ry="5" fill="#ffd9ae"/><ellipse cx="51" cy="35" rx="3.5" ry="5" fill="#ffd9ae"/><path d="M16 46C15 29 17 19 32 19C47 19 49 29 48 46C46 51 39 52 32 52C25 52 18 51 16 46Z" fill="#ffdc8a" stroke="#17122e" stroke-width="1.5"/><path d="M13 35C11 19 19 12 32 12C45 12 53 19 51 35L47 35L46 26C38 29 25 28 18 26L17 35Z" fill="#39251d" stroke="#ffcf55" stroke-width="1"/><circle cx="25" cy="35" r="4.5" fill="#fff"/><circle cx="39" cy="35" r="4.5" fill="#fff"/><circle cx="26" cy="35" r="2" fill="#17122e"/><circle cx="38" cy="35" r="2" fill="#17122e"/><path d="M23 43Q32 42 41 43Q38 50 32 50Q26 50 23 43Z" fill="#17122e"/></g><rect x="12" y="52" width="40" height="8" rx="2" fill="#17122e"/><text x="32" y="58.5" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="6.5" letter-spacing=".1" fill="#ffcf55">STOOGE</text>',
  'whose-line-is-it-anyway': "<path d=\"M25 27 V18 a7 7 0 0 1 14 0 V27 a7 7 0 0 1 -14 0 Z\" fill=\"#fff6d8\" stroke=\"#ffcf33\" stroke-width=\"1.5\"/><path d=\"M20 26 v2 a12 12 0 0 0 24 0 v-2 M32 40 V46 M25 46 H39\" fill=\"none\" stroke=\"#ffcf33\" stroke-width=\"2.2\" stroke-linecap=\"round\"/><path d=\"M12 18 l5 2 M11 28 h5 M52 18 l-5 2 M53 28 h-5\" stroke=\"#ff5fa2\" stroke-width=\"2.5\" stroke-linecap=\"round\"/><text x=\"32\" y=\"57\" text-anchor=\"middle\" font-family=\"DejaVu Sans, sans-serif\" font-weight=\"bold\" font-size=\"6\" fill=\"#ffcf33\">WHOSE LINE</text>",
  'x-men': '<circle cx="32" cy="29" r="18" fill="#2454c6" stroke="#ffd83d" stroke-width="3"/><path d="M19 16h8l5.5 8 5.5-8h8L36 29l10 13h-8l-6-8-6 8h-8l10-13z" fill="#ffd83d"/><text x="32" y="56" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="8" letter-spacing=".5" fill="#ffd83d">X-MEN</text>',
  'techtv': '<path d="M22 11l10 9 10-9" fill="none" stroke="#36e0ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><rect x="12" y="20" width="40" height="28" rx="5" fill="#fff6d8" stroke="#36e0ff" stroke-width="2.5"/><path d="M20 28l6 5-6 5M30 39h9" fill="none" stroke="#2a2158" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><text x="32" y="57" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="7" fill="#36e0ff">TECHTV</text>',
}
ACCENTS = {
  'classic-toonami': '#4f8cff',
  'mtv-originals': '#b4ff39',
  'classic-bet': '#ffb23f',
  'classic-vh1': '#3fe0c5',
  'classic-dance': '#ffe066',
  'classic-mtv': '#ff4fa3',
  'alfred-hitchcock-presents': '#e8e2c8',
  'alfred-hitchcock-hour': '#e8e2c8',
  'hitchcock-movies': '#e8e2c8',
  'stargate-atlantis': '#9aa7b3',
  'outer-limits-1995': '#7dffb0',
  'babylon-5': '#9fc0ff',
  'battlestar-galactica': '#aab3c5',
  'earth-final-conflict': '#7fb8ff',
  'the-munsters': '#c9b6ff',
  'knight-rider': '#ff3b3b',
  'malcolm-in-the-middle': '#f2c27a',
  'are-you-afraid-of-the-dark': '#ff9a2e',
  'goosebumps': '#7ad67a',
  'animaniacs': '#ffe066',
  'ducktales': '#f2c14e',
  'darkwing-duck': '#b9a5ff',
  'dexters-laboratory': '#7dffb0',
  'samurai-jack': '#f4f0e0',
  'jackie-chan-adventures': '#f2c14e',
  'tom-and-jerry': '#f2c14e',
  'anime-trigun': '#e03a3a',
  'anime-evangelion': '#b9a5ff',
  'anime-black-lagoon': '#9fd0e8',
  'marx-brothers': '#f1d2a8',
  'sherlock-holmes': '#e8e2c8',
  'bill-nye': '#7fb0ff',
  "the-twilight-zone": "#b9a5ff",
  "hearthside": "#ff7a3d", "saturday-morning": "#ffd23f", "slapstick": "#ff4fa3", "laugh-track": "#3fe0c5",
  "computer-chronicles": "#6ee7a8", "homeroom": "#ffe066", "manners-matter": "#ff8fc7", "commercial-break": "#ffb23f",
  "wild-kingdom": "#3fe0c5", "newsreel": "#c9c3e6", "mission-control": "#4f8cff", "starship": "#9fd3ff",
  "star-trek-tng": "#ffe066", "star-trek-voyager": "#ff8fc7", "star-trek-ds9": "#f2c14e", "star-trek-enterprise": "#c9c3e6",
  "doctor-who-classic": "#6f9bff",
  "doctor-who": "#ffb23f",
  "torchwood": "#ff4fa3",
  "k-9": "#9fb3c8",
  "class": "#d9c27a",
  "looney-tunes": "#f28c28",
  "dark-angel": "#8fa3bf",
  "cops": "#3b7bff",
  "warehouse-13": "#c9a46a",
  "training-day": "#f2c14e", "duck-and-cover": "#ffe066", "dusty-trail": "#e0a060", "whodunit": "#8fb4ff",
  "creature-feature": "#b46bff", "rocket-pictures": "#3fe0c5", "feature-presentation": "#ff6b6b", "travelogue": "#f2c14e",
  'beavis-and-butt-head': '#ff9a2e',
  'ren-and-stimpy': '#5b8fd6',
  'he-man': '#f2c14e',
  'thundercats': '#c0202a',
  'daria': '#e0503a',
  'invader-zim': '#65e675',
  'aaahh-real-monsters': '#c58cff',
  'avatar-the-last-airbender': '#ffcf70',
  'pete-and-pete': '#ff6565',
  'clarissa-explains-it-all': '#ff70c8',
  'salute-your-shorts': '#54d6a0',
  'charmed': '#c792ff',
  'buffy-the-vampire-slayer': '#ff5c8a',
  'angel': '#8fb7ff',
  'roswell': '#7dff9b',
  'married-with-children': '#ff6b6b',
  'supernatural': '#ff9d4d',
  'spongebob-squarepants': '#ffe135',
  'rugrats': '#a8e6a1',
  'doug': '#ffb347',
  'angry-beavers': '#ff8c42',
  'classic-nick': '#ff8a1f',
  'all-that': '#ffe066',
  'legends-of-the-hidden-temple': '#e6b85c',
  'pee-wees-playhouse': '#ffcf33',
  'power-rangers': '#ef3038',
  'home-improvement': '#ff9f43',
  'three-stooges': '#ffcf55',
  'whose-line-is-it-anyway': '#ffcf33',
  'x-men': '#ffd83d',
  'techtv': '#36e0ff',
}

def bug(slug):
    accent = ACCENTS.get(slug, "#c9c3e6")
    glyph = GLYPHS.get(slug, '<text x="32" y="42" text-anchor="middle" font-family="DejaVu Sans" font-weight="bold" font-size="22" fill="#fff6d8">TV</text>')
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="{slug} channel emblem">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2158"/><stop offset="1" stop-color="#0e0a22"/></linearGradient>
    <pattern id="sl" width="3" height="3" patternUnits="userSpaceOnUse"><rect width="3" height="1.2" fill="#000" opacity=".22"/></pattern>
    <clipPath id="cp"><rect x="3" y="3" width="58" height="58" rx="14"/></clipPath>
  </defs>
  <rect x="3" y="3" width="58" height="58" rx="14" fill="url(#bg)" stroke="{accent}" stroke-width="3"/>
  <g clip-path="url(#cp)">
    <rect x="3" y="3" width="58" height="5" fill="{accent}"/>
    {glyph}
    <rect x="3" y="3" width="58" height="58" fill="url(#sl)"/>
  </g>
</svg>
'''

def main():
    os.makedirs(os.path.join(SITE, "bugs"), exist_ok=True)
    with open(os.path.join(SITE, "logo.svg"), "w") as f:
        f.write(LOGO)
    with open(os.path.join(SITE, "favicon.svg"), "w") as f:
        f.write(FAVICON)
    for slug in GLYPHS:
        with open(os.path.join(SITE, "bugs", slug + ".svg"), "w") as f:
            f.write(bug(slug))
    with open(os.path.join(SITE, "bugs", "default.svg"), "w") as f:
        f.write(bug("default"))
    print("wrote logo, favicon and", len(GLYPHS) + 1, "channel emblems")

if __name__ == "__main__":
    main()
