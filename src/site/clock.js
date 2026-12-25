// Clock faces: one set of large digits, with a single quiet idea on each. The digits keep one size and one
// place from the first minute to the last tenth, so there's nothing to look for when time is short. Meters glide from
// one second to the next instead of jumping, on the graphics card where they can. Runs as a session preload (ready
// before the page) and as a plain script in Rook's Look panel, which shows the same faces.
(() => {
  const el = (cls, tag = 'span') => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
  const svg = (cls, inner) => { const e = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); e.setAttribute('class', cls); e.innerHTML = inner; return e; };
  const isDigit = (c) => c >= '0' && c <= '9';

  /** "1:02:33", "9:13" or "0:08.4" -> seconds; null for anything else (daily games say "14 hours"). */
  function seconds(text) {
    if (!/^\d+(:\d\d){1,2}(\.\d)?$/.test(text)) return null;
    return text.split(':').reduce((t, p) => t * 60 + Number(p), 0);
  }

  /** Moves something from one share of the time to the next, evenly, for as long as the clock takes to get there. */
  function glide(target, css) {
    let run = null;
    return ({ frac, next, ms, gliding }) => {
      run?.cancel();
      Object.assign(target.style, css(frac));
      run = gliding ? target.animate([css(frac), css(next)], { duration: ms, easing: 'linear', fill: 'forwards' }) : null;
    };
  }
  const slide = (f) => ({ transform: `translateX(${((f - 1) * 100).toFixed(3)}%)` });
  const around = (f) => ({ strokeDashoffset: `${(100 - f * 100).toFixed(3)}` });

  const PARTS = {
    key: null, glow: null, outline: null, duo: null, // all in the stylesheet
    /** line: the time left as a hairline along the bottom. */
    line(root) { const box = el('rk-line'), bar = el('', 'i'); box.append(bar); root.append(box); return glide(bar, slide); },
    /** level: the time left fills the clock. */
    level(root) { const box = el('rk-level'), bar = el('', 'i'); box.append(bar); root.append(box); return glide(bar, slide); },
    /** dial: the time left as a ring. */
    dial(root) { const s = svg('rk-dial', '<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="9.5" pathLength="100"/>'); root.append(s); return glide(s.lastChild, around); },
    /** frame: the time left runs around the edge. */
    frame(root) { const s = svg('rk-frame', '<rect/><rect pathLength="100"/>'); root.append(s); return glide(s.lastChild, around); },
    /** ticks: the seconds of this minute, one mark for every two. */
    ticks(root) {
      const box = el('rk-ticks'), bar = el('', 'i');
      box.append(bar); root.append(box);
      return ({ secs }) => { const at = secs % 60 || (secs ? 60 : 0); bar.style.transform = `translateX(${(Math.ceil(at / 2) / 30 - 1) * 100}%)`; };
    },
    /** tempo: beside the time, how long this move has taken so far. */
    tempo(root) {
      const used = el('rk-used');
      root.append(used);
      let from = null, on = false;
      return ({ secs, running, up }) => {
        if (running && !on) from = secs;
        if (running && !up && from !== null && secs > from) from = secs; // time added
        on = running;
        if (from === null || !running) { if (from === null) used.textContent = ''; return; }
        const t = Math.floor(Math.abs(secs - from));
        used.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
      };
    },
  };

  /** How short of time: 0 fine, 1 low, 2 very low. Low is a tenth of what the clock started from, 10 to 30 seconds. */
  function shortage(secs, total) {
    const low = total > 0 ? Math.min(30, Math.max(10, total * 0.1)) : 20;
    return secs >= low ? 0 : secs >= low / 2 ? 1 : 2;
  }

  const OUT = 'cubic-bezier(.2,.8,.2,1)';
  /** One digit gives way to the next: it rolls the way the clock runs, or fades. The old one is only a shadow in the
      stylesheet, so whoever reads the clock's text never sees two. */
  function change(b, to, how, up) {
    const now = b.firstChild, was = now.textContent;
    now.textContent = to;
    if (how === 'still') return;
    b.dataset.was = was;
    const way = how === 'roll' ? (up ? 1 : -1) * 62 : 0;
    const opt = { duration: how === 'roll' ? 210 : 160, easing: OUT };
    now.animate([{ transform: `translateY(${way}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], opt);
    b.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-way}%)`, opacity: 0 }], { ...opt, pseudoElement: '::before', fill: 'forwards' });
  }

  function create(style, { tick = 'roll', low: warn = true } = {}) {
    const root = el('rk-clock');
    root.dataset.style = style;
    root.setAttribute('aria-hidden', 'true');
    const part = PARTS[style]?.(root);
    const face = el('rk-face');
    root.append(face);
    let shape = '', last = null, was = null, drawn = '';

    return {
      root,
      /** `total` is what the clock started from, 0 when unknown; `up` marks a stopwatch (untimed games). */
      set({ text, running, motion, up = false, total = 0 }) {
        const secs = seconds(text) ?? 0;
        const known = !up && total > 0;
        running = Boolean(running); motion = Boolean(motion);
        const low = up || !warn ? 0 : shortage(secs, total);
        const tenths = text.includes('.');
        root.toggleAttribute('data-run', running);
        root.toggleAttribute('data-motion', motion && !low);
        if (low) root.dataset.low = low; else delete root.dataset.low;
        root.toggleAttribute('data-unknown', !known); // no meter is better than a wrong one
        if (was !== null && was !== running) {
          root.dataset.passed = running ? 'in' : 'out';
          // the clock you hit gives a little, like a key; the other one comes up to meet you
          if (motion) root.animate(running ? [{ transform: 'scale(.955)' }, { transform: 'none' }] : [{ transform: 'none' }, { transform: 'scale(.975)', offset: .3 }, { transform: 'none' }], { duration: running ? 220 : 170, easing: OUT });
        }
        was = running;
        if (text !== last) {
          const now = text.replace(/\d/g, '0');
          if (now !== shape) {
            shape = now;
            const hours = text.split(':').length > 2, small = text.indexOf(':');
            root.toggleAttribute('data-hours', hours);
            root.toggleAttribute('data-tenths', tenths);
            face.replaceChildren(...[...text].map((c, i) => { const b = el(isDigit(c) ? 'rk-d' : '', 'b'), s = el('', 's'); s.textContent = c; b.append(s); if (i >= small) b.dataset.small = ''; return b; }));
          } else {
            const how = motion && !tenths && Math.abs(secs - seconds(last)) < 1.5 ? tick : 'still';
            [...text].forEach((c, i) => { const b = face.children[i]; if (b.firstChild.textContent !== c) change(b, c, how, up); });
          }
        }
        // Drawn again only when something it shows changed, so a meter on its way isn't started over.
        const key = [text, running, motion, total, warn].join();
        if (part && key !== drawn) {
          const step = tenths ? .1 : 1, frac = known ? Math.min(1, secs / total) : 1;
          part({ secs, running, up, frac, next: known ? Math.max(0, Math.min(1, (secs - step) / total)) : 1, ms: step * 1000, gliding: running && known && motion });
        }
        drawn = key;
        last = text;
      },
    };
  }

  globalThis.RookClock = { create, seconds, shortage, styles: Object.keys(PARTS) };
})();
