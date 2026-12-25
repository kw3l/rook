// Point at a part of the page to hide it. While it's on, clicks go to Rook and not to the page.
// Up takes a bigger part, Down a smaller one, Esc stops.
globalThis.RookPicker = function picker({ onPick, onEnd }) {
  let on = false;
  let hit = null; // the element under the pointer
  let up = 0; // how many steps bigger than that
  let box = null;

  // The board always stays, and so does anything that holds it or nearly fills the window.
  const allowed = (el) => {
    if (!el || el === document.body || el === document.documentElement || el.closest('wc-chess-board, chess-board') || el.querySelector('wc-chess-board, chess-board')) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.width * r.height < innerWidth * innerHeight * .6;
  };
  const chain = () => {
    let first = hit?.closest('button, a, [role="button"], label, input') ?? hit;
    while (first?.parentElement && first === hit && getComputedStyle(first).display.startsWith('inline') && first.localName !== 'img') first = hit = first.parentElement; // a word is part of its line
    const list = [];
    for (let e = first; e && e !== document.body; e = e.parentElement) {
      if (!allowed(e)) continue;
      const r = e.getBoundingClientRect();
      const last = list.at(-1)?.getBoundingClientRect();
      // A box that only wraps the last one goes with it, or its margins would stay behind.
      if (last && Math.abs(last.width - r.width) < 2 && Math.abs(last.height - r.height) < 2) list[list.length - 1] = e;
      else list.push(e);
    }
    return list;
  };
  const target = () => { const list = chain(); up = Math.max(0, Math.min(up, list.length - 1)); return list[up] ?? null; };

  const plain = (s) => /^[\w-]+$/.test(s);
  const count = (sel) => { try { return document.querySelectorAll(sel).length; } catch { return 0; } };
  /** The names an element goes by, best first: ones chess.com keeps, not the hashes its builds add. */
  function names(el) {
    const out = [];
    if (el.id && plain(el.id) && !/\d{3}/.test(el.id)) out.push(`#${el.id}`);
    for (const a of ['data-pin', 'data-cy', 'data-test-element', 'data-user-block-part']) { const v = el.getAttribute(a); if (v && plain(v) && v !== 'cc-icon') out.push(`[${a}="${v}"]`); }
    const glyph = el.matches('button, a, [role="button"]') && el.querySelector('[data-glyph]')?.dataset.glyph;
    if (glyph && plain(glyph)) out.push(`${el.localName}:has([data-glyph="${glyph}"])`);
    const own = [...el.classList].filter((c) => /^[a-z][a-z-]{3,}$/i.test(c) && !/^(cc-(button|bg|icon|text)|rk-|dark-mode)|active|selected|current|open|hover|focus|disabled|enter|leave/.test(c));
    if (own.length) out.push(`.${own.slice(0, 3).join('.')}`);
    return out;
  }
  /** A selector for this part that still finds it after a reload, and on other pages with the same part. */
  function selector(el) {
    let path = '';
    for (let e = el; e && e !== document.documentElement; e = e.parentElement) {
      const known = names(e);
      for (const n of known) {
        const sel = path ? `${n} ${path}` : n;
        if (count(sel) === 1) return sel;
      }
      const kin = [...(e.parentElement?.children ?? [e])];
      let step = known[0] ?? e.localName;
      if (kin.filter((x) => x.matches(step)).length > 1) step += `:nth-of-type(${kin.filter((x) => x.localName === e.localName).indexOf(e) + 1})`;
      path = path ? `${step} > ${path}` : step;
      if (count(path) === 1) return path;
    }
    return path;
  }
  const nameOf = (el) => (el.getAttribute('aria-label') || (el.querySelectorAll('[aria-label]').length === 1 && el.querySelector('[aria-label]').getAttribute('aria-label')) || el.innerText?.trim().split('\n')[0] || el.getAttribute('title') || el.getAttribute('alt')
    || (names(el)[0] ?? 'part of the page').replace(/.*[#."]([\w-]+).*/, '$1').replace(/[-_]+/g, ' ')).slice(0, 40);

  function draw() {
    const el = on ? target() : null;
    box.style.display = el ? 'block' : 'none';
    if (!el) return;
    const r = el.getBoundingClientRect();
    Object.assign(box.style, { left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
    box.firstChild.textContent = `Hide ${nameOf(el)}`;
    box.firstChild.style.top = r.top < 30 ? 'calc(100% + 5px)' : '-27px';
    box.firstChild.style[r.left > innerWidth * .7 ? 'right' : 'left'] = '-1px';
    box.firstChild.style[r.left > innerWidth * .7 ? 'left' : 'right'] = 'auto';
  }
  const stop = (e) => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
  const move = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY); if (el !== hit) { hit = el; up = 0; draw(); } };
  const click = (e) => {
    stop(e);
    if (!e.isTrusted || e.button !== 0) return;
    hit = document.elementFromPoint(e.clientX, e.clientY);
    const el = target();
    if (el) onPick({ css: selector(el), name: nameOf(el) });
    hit = null; up = 0; draw();
  };
  const key = (e) => {
    if (!['Escape', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
    stop(e);
    if (e.key === 'Escape') return set(false), onEnd();
    up += e.key === 'ArrowUp' ? 1 : -1;
    draw();
  };
  const QUIET = ['pointerover', 'mouseover', 'mousemove', 'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'auxclick', 'contextmenu', 'touchstart'];

  function set(next) {
    if (on === next || !document.body) return;
    on = next;
    const wire = on ? addEventListener : removeEventListener;
    wire('pointermove', move, true); wire('click', click, true); wire('keydown', key, true); wire('scroll', draw, true);
    for (const t of QUIET) wire(t, stop, { capture: true, passive: false });
    if (on) {
      box = document.createElement('div');
      box.style.cssText = 'position:fixed;z-index:2147483647;display:none;pointer-events:none;box-sizing:border-box;border:2px solid #fff;border-radius:4px;background:#ffffff26;box-shadow:0 0 0 1px #000a;';
      const tag = document.createElement('span');
      tag.style.cssText = 'position:absolute;padding:0 8px;border-radius:3px;background:#fff;color:#111214;font:600 12px/22px "Rook Grotesk","Segoe UI",sans-serif;white-space:nowrap;box-shadow:0 1px 4px #0008;';
      box.append(tag);
      document.documentElement.append(box);
    } else { box.remove(); hit = null; }
  }
  return set;
};
