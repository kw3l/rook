// Themes re-tint chess.com through its own design tokens: the site derives
// every surface/text/border colour from the --color-gray-* and
// --color-green-* ramps on :root, so overriding those two ramps restyles the
// whole UI without depending on fragile class names. Boards, pieces and
// clocks are in looks.js.

// Lightness of each step in chess.com's ramps (measured from the live CSS).
const GRAY_STEPS = { 75: 97, 100: 94.5, 200: 90, 300: 85, 400: 74, 500: 53.5, 600: 40, 700: 28.5, 800: 18, 900: 14 };
const ACCENT_STEPS = { 25: 97, 50: 94, 75: 90, 100: 84, 200: 70, 300: 50, 400: 43, 500: 35, 600: 27, 700: 20, 800: 17, 900: 12 };

const THEMES = [
  // #090909 paper, #0d0d0d modules, #161616 machined faces, white lit keys.
  { id: 'carbon', name: 'Carbon', note: 'Machined black, white keys', site: true, mica: false, inkAccent: true,
    neutral: { h: 0, s: 0 }, accent: { h: 0, s: 0 }, lightness: { 500: 36, 600: 23, 700: 8.6, 800: 5.1, 900: 3.5 } },
  { id: 'classic', name: 'Classic', note: 'chess.com as shipped', site: false, mica: false,
    neutral: { h: 30, s: 6 }, accent: { h: 90, s: 42 } },
  { id: 'midnight', name: 'Midnight', note: 'Deep blue, Mica glass', site: true, mica: true,
    neutral: { h: 222, s: 22 }, accent: { h: 212, s: 80 } },
  { id: 'nord', name: 'Nord', note: 'Arctic, muted frost', site: true, mica: false,
    neutral: { h: 220, s: 16 }, accent: { h: 193, s: 43 } },
  { id: 'graphite', name: 'Graphite', note: 'Neutral greys', site: true, mica: true,
    neutral: { h: 0, s: 0 }, accent: { h: 210, s: 12 } },
  { id: 'oled', name: 'OLED', note: 'True black, classic green', site: true, mica: false,
    neutral: { h: 0, s: 0 }, accent: { h: 90, s: 42 }, lightness: { 700: 15, 800: 6, 900: 2 } },
  { id: 'forest', name: 'Forest', note: 'Moss and pine', site: true, mica: false,
    neutral: { h: 150, s: 14 }, accent: { h: 140, s: 50 } },
  { id: 'ember', name: 'Ember', note: 'Warm charcoal, amber', site: true, mica: false,
    neutral: { h: 20, s: 14 }, accent: { h: 28, s: 90 } },
  { id: 'rose', name: 'Rosé', note: 'Plum and pink', site: true, mica: true,
    neutral: { h: 320, s: 14 }, accent: { h: 340, s: 75 } },
];

const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;

function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

function ramps(theme) {
  const L = (step) => theme.lightness?.[step] ?? GRAY_STEPS[step];
  const gray = Object.fromEntries(Object.keys(GRAY_STEPS).map((k) => [k, [theme.neutral.h, theme.neutral.s, L(k)]]));
  const accent = Object.fromEntries(Object.entries(ACCENT_STEPS).map(([k, l]) => [k, [theme.accent.h, theme.accent.s, l]]));
  return { gray, accent };
}

/** CSS that re-tints chess.com for a theme. */
function siteCss(theme) {
  let css = '';
  if (theme.site) {
    const { gray, accent } = ramps(theme);
    const decl = [
      ...Object.entries(gray).map(([k, v]) => `--color-gray-${k}: ${hsl(...v)} !important;`),
      ...Object.entries(accent).map(([k, v]) => `--color-green-${k}: ${hsl(...v)} !important;`),
    ];
    css += `:root {\n  ${decl.join('\n  ')}\n}\n`;
    // chess.com defines its page background on <body>, below :root. Its background pictures only fit its own
    // colours, so they show in Classic and nowhere else.
    css += `body, body.theme-background { --theme-background-color: var(--color-gray-800) !important; background-color: var(--color-gray-800) !important; background-image: none !important; }\n`;
    css += `* { scrollbar-color: ${hsl(...gray[600])} transparent; }\n`;
  }
  return css;
}

/** Colours the restyle and clocks use on chess.com. `page` also fills a view before its page arrives. */
function tokens(theme) {
  const { gray, accent } = ramps(theme);
  return {
    page: theme.site ? hslToHex(...gray[800]) : '#302e2b',
    face: hsl(...gray[theme.site ? 700 : 900]),
    lit: theme.inkAccent ? '#f1f2f4' : hsl(accent[400][0], accent[400][1], 42),
    litInk: theme.inkAccent ? '#0b0b0b' : '#ffffff',
  };
}

/** Colours for Rook's own window chrome. */
function chrome(theme) {
  const { gray, accent } = ramps(theme);
  const [h, sat] = gray[900];
  const l = (light, a = 1) => `hsl(${h} ${sat}% ${light}%${a < 1 ? ` / ${a}` : ''})`;
  return {
    id: theme.id,
    mica: theme.mica,
    overlay: theme.mica ? '#00000000' : hslToHex(h, sat, 3.5),
    symbol: '#f4f4f4',
    vars: {
      '--paper': theme.mica ? l(3.5, 0.6) : l(3.5),
      '--card': l(5.1),
      '--face': l(8.6),
      '--face-up': l(11),
      '--control': l(14),
      '--line': l(13.3),
      '--edge': l(16.9),
      '--accent': theme.inkAccent ? '#ececec' : hsl(...accent[200]),
    },
  };
}

function summary() {
  return THEMES.map((t) => {
    const { gray, accent } = ramps(t);
    return { id: t.id, name: t.name, note: t.note, mica: t.mica,
      swatches: [...[gray[900], gray[800], gray[700]].map((v) => hsl(...v)), t.inkAccent ? '#f1f2f4' : hsl(...accent[300])] };
  });
}

const byId = (id) => THEMES.find((t) => t.id === id) ?? THEMES[0];

module.exports = { THEMES, byId, siteCss, tokens, chrome, summary };
