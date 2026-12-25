// Clock faces: one set of large digits, with a single quiet idea on each. The digits keep one size and one
// place from the first minute to the last tenth, so there's nothing to look for when time is short. Runs as a
// session preload (ready before the page) and as a plain script in Rook's Look panel, which shows the same faces.
(() => {
  const el = (cls, tag = 'span') => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const isDigit = (c) => c >= '0' && c <= '9';

  /** "1:02:33", "9:13" or "0:08.4" -> seconds; null for anything else (daily games say "14 hours"). */
  function seconds(text) {
    if (!/^\d+(:\d\d){1,2}(\.\d)?$/.test(text)) return null;
    return text.split(':').reduce((t, p) => t * 60 + Number(p), 0);
  }

  /** line: the time left as a hairline along the bottom. */
  function line(root) {
    const bar = el('rk-line');
    bar.append(el('', 'i'));
    root.append(bar);
    return (s) => { bar.firstChild.style.transform = `translateX(${((s.frac - 1) * 100).toFixed(2)}%)`; };
  }

  /** dial: the time left as a small disc that empties. */
  function dial(root) {
    const disc = el('rk-dial');
    root.append(disc);
    return (s) => disc.style.setProperty('--left', `${(s.frac * 360).toFixed(1)}deg`);
  }

  const PARTS = { key: null, line, dial, glow: null }; // key and glow are all in the stylesheet

  /** How short of time: 0 fine, 1 low, 2 very low. Low is a tenth of what the clock started from, 10 to 30 seconds. */
  function shortage(secs, total) {
    const low = total > 0 ? Math.min(30, Math.max(10, total * 0.1)) : 20;
    return secs >= low ? 0 : secs >= low / 2 ? 1 : 2;
  }

  function create(style) {
    const root = el('rk-clock');
    root.dataset.style = style;
    root.setAttribute('aria-hidden', 'true');
    const part = PARTS[style]?.(root);
    const face = el('rk-face');
    root.append(face);
    let shape = '', last = null, was = null;

    return {
      root,
      /** `total` is what the clock started from, 0 when unknown; `up` marks a stopwatch (untimed games). */
      set({ text, running, motion, up = false, total = 0 }) {
        const secs = seconds(text) ?? 0;
        const known = !up && total > 0;
        running = Boolean(running);
        const low = up ? 0 : shortage(secs, total);
        root.toggleAttribute('data-run', running);
        root.toggleAttribute('data-motion', Boolean(motion) && !low); // nothing moves once time is short
        if (low) root.dataset.low = low; else delete root.dataset.low;
        root.toggleAttribute('data-unknown', !known); // no meter is better than a wrong one
        if (was !== null && was !== running) root.dataset.passed = running ? 'in' : 'out';
        was = running;
        if (text !== last) {
          const now = text.replace(/\d/g, '0');
          if (now !== shape) {
            shape = now;
            root.toggleAttribute('data-hours', text.length > 6);
            face.replaceChildren(...[...text].map((c) => { const b = el(isDigit(c) ? 'rk-d' : '', 'b'); b.textContent = c; return b; }));
          } else [...text].forEach((c, i) => { const b = face.children[i]; if (b.firstChild.data !== c) b.firstChild.data = c; });
          last = text;
        }
        part?.({ frac: known ? Math.min(1, secs / total) : 1 });
      },
    };
  }

  globalThis.RookClock = { create, seconds, shortage, styles: Object.keys(PARTS) };
})();
