// Boards and their effects, drawn with WebGL underneath chess.com's pieces. The pieces, their positions and dragging
// stay chess.com's own. Five boards have a surface of their own that moves; `flat` is any plain board, in solid
// squares, and `clear` draws only the effects, over a board that is chess.com's own picture. A board shows what is already there to see, only quicker to read: the way the last move
// went, a capture, a king in check, whose turn it is and who is short of time. It moves for under a second
// after a move and then draws nothing at all until the next one.
// Runs as a session preload and as a plain script in Rook's own window (the Look panel and reviews).
(() => {
  // p: 0..8 across and down from the top-left square, which is always a light one.
  const HEAD = `precision highp float;
uniform vec2 uRes; uniform vec3 uA, uB, uC; // light square, dark square, the board's light
uniform vec4 uLast; uniform vec4 uFrom; // last move: x, y, age, 1 | from x, from y, capture, known
uniform vec4 uKing; // king in check: x, y, age, 1
uniform vec2 uTurn; // side to move: -1 top, 1 bottom, 0 nobody | 1 when that side is short of time
uniform vec4 uFx; uniform float uAmt, uHue; // strength of the trail, the capture, the check and the edge | of the board's own movement | how far its colours drift
uniform vec3 uMore; // how much of its surface a board shows | width of the trail | how much of it stays
float amt; // the movement being drawn
const vec3 RED=vec3(.93,.16,.20);
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float dark(vec2 p){ return mod(floor(p.x)+floor(p.y),2.); }
float ease(float t){ t=clamp(t,0.,1.); return 1.-pow(1.-t,3.); }
float fade(float a,float b){ return 1.-smoothstep(a,b,uLast.z); } // 1 at the move, 0 once b seconds have passed
vec3 lift(vec3 c,vec3 l,float k){ return c+(1.-c)*l*k; }
// the way the piece went: a streak that runs from the square it left, then stays as a faint trace
float trail(vec2 p){ if(uFrom.w<.5||uLast.w<.5) return 0.; vec2 a=uFrom.xy, d=uLast.xy-a; float L=max(length(d),.001); vec2 n=d/L;
  float s=dot(p-a,n), o=abs(dot(p-a,vec2(-n.y,n.x))), head=ease(uLast.z/.32)*L;
  float body=smoothstep(-.1,L*.9+.2,s)*(1.-smoothstep(head-.05,head+.25,s)); float w=mix(.10,.30,clamp(s/L,0.,1.))*uMore.y, stay=min(1.,.42*uMore.z);
  return body*exp(-o*o/(w*w))*(stay+(1.-stay)*fade(.15,.9)); }
vec3 shade(vec2 p);
vec4 on(vec4 c,vec3 k,float a){ return vec4(mix(c.rgb,k,a),mix(c.a,1.,a)); } // also right on nothing at all, where alpha is 0
vec4 ground(vec2 p);
void main(){ vec2 p=gl_FragCoord.xy/uRes*8.; p.y=8.*uRes.y/uRes.x-p.y; vec4 c=ground(p);
  c=on(c,mix(uC,vec3(1.),.35*fade(.1,.5)),min(1.,trail(p)*.85*uFx.x));
  if(uLast.w>.5&&uFrom.z>.5){ float d=distance(p,uLast.xy), r=.45+ease(uLast.z/.45)*.95; c=on(c,vec3(1.),min(1.,exp(-pow((d-r)*9.,2.))*.75*uFx.y*fade(.05,.5))); }
  if(uKing.w>.5){ float d=distance(p,uKing.xy), up=ease(uKing.z/.18), beat=1.+.5*(1.-smoothstep(.1,.8,uKing.z)); c=on(c,RED,clamp(up*beat*.92*uFx.z*exp(-d*d*1.9),0.,.95)); }
  if(uTurn.x!=0.){ float e=uTurn.x<0.?p.y:8.-p.y; float px=8./uRes.x; vec3 k=mix(mix(uC,vec3(1.),.25),RED,uTurn.y);
    c=on(c,k,min(1.,uFx.w*((1.-smoothstep(.045,.045+px*1.5,e))+.30*exp(-e*9.)*(.6+.4*uTurn.y)))); }
  gl_FragColor=c; }
`;
  // A surface is its squares, how it differs from them at rest, and what a move does to it: each with its own slider.
  const SURFACE = `vec4 ground(vec2 p){ vec3 plain=mix(uA,uB,dark(p)); amt=0.; vec3 rest=shade(p); amt=uAmt; vec3 now=shade(p);
  float much=min(1.,uMore.x);
#ifdef LAMP
  now=mix(rest,now,much); // its light stays where the move took it, so it's part of the gradient
#endif
  return vec4(clamp(plain+(rest-plain)*(much+max(0.,uMore.x-1.)*.6)+(now-rest),0.,1.)+(hash(gl_FragCoord.xy)-.5)/200.*much,1.); }`;
  const GROUND = { flat: 'vec4 ground(vec2 p){ return vec4(mix(uA,uB,dark(p)),1.); }', clear: 'vec4 ground(vec2 p){ return vec4(0.); }' };

  const SHADERS = {
    // Water: a landing piece sends rings over the board, lit from the upper left.
    tide: `vec3 shade(vec2 p){ float s=dark(p); vec3 c=mix(uA,uB,s); c*=1.045-.011*(p.x+p.y); vec2 v=p-uLast.xy; float d=length(v)+.001, t=uLast.z;
  float on=amt*uLast.w*fade(.45,1.), front=t*7.5; float env=on*(1.-smoothstep(front-.3,front+.35,d))*exp(-max(0.,front-d)*.62)*exp(-d*.16);
  float slope=sin((d-front)*5.2)*env; float l=slope*dot(v/d,normalize(vec2(-.6,-.8)));
  c=lift(c,mix(uC,vec3(1.),.6),max(0.,l)*mix(.55,.50,s)); return c*(1.-max(0.,-l)*.30); }`,

    // Evening sky in the dark squares, copper to plum. A move makes it sway.
    dusk: `vec3 shade(vec2 p){ vec2 v=p-uLast.xy; float d=length(v), sway=amt*uLast.w*fade(.1,1.)*sin(d*1.3-uLast.z*9.)*exp(-d*.22);
  float g=(p.x*.50+p.y*.72)/9.8+.05*sin(p.x*.9+p.y*.35)+sway*.18; vec3 c1=uB+uHue*vec3(.11,.137,.001), c3=uB+uHue*vec3(-.19,.017,.191);
  vec3 b=mix(mix(c1,uB,smoothstep(.0,.52,g)),c3,smoothstep(.48,1.,g))*(1.+sway*.24); return mix(mix(uA,b,.07),b,dark(p)); }`,

    // Dark metal under a lamp, and the lamp follows the game.
    graphite: `
#define LAMP
vec3 shade(vec2 p){ float s=dark(p); vec3 c=mix(uA,uB,s); vec2 at=uFrom.w>.5?mix(uFrom.xy,uLast.xy,ease(uLast.z/.55)):uLast.xy; at=mix(vec2(3.2,2.4),at,uLast.w*min(1.,amt)); float hot=max(0.,amt-1.)*uLast.w*fade(.1,1.);
  float d=distance(p,at), l=exp(-d*d*.055); return c*mix(.80,1.13+.14*hot,l)+vec3(.008,.012,.02)*l; }`,

    // Cut stone: each dark square has a face that catches the light. A move sends a glint from square to square.
    facet: `vec3 shade(vec2 p){ float s=dark(p); vec2 f=fract(p), q=floor(p)+.5; vec3 c=mix(uA,uB,s); float g=(1.-f.x)+(1.-f.y)-1.;
  c*=1.+g*mix(.018,.105,s); float d=distance(q,uLast.xy), t=(uLast.z-d*.055)/.42; float on=min(1.6,amt)*uLast.w*step(0.,t)*step(t,1.);
  float line=f.x+f.y-t*2.6+.3; return lift(c,mix(uC,vec3(1.),.5),on*exp(-line*line*16.)*mix(.35,.55,s)*exp(-d*.17)); }`,
  };

  // Northern lights in the dark squares, green into violet. A move sends a fold through them.
  SHADERS.aurora = `vec3 shade(vec2 p){ vec2 v=p-uLast.xy; float d=length(v), fold=amt*uLast.w*fade(.1,1.)*sin(d*1.5-uLast.z*10.)*exp(-d*.24);
  float g=(p.x*.86+p.y*.16)/8.2+.06*sin(p.y*.85+p.x*.3)+fold*.16; vec3 c1=uB+uHue*vec3(-.103,.075,-.099), c3=uB+uHue*vec3(.137,-.105,.041);
  vec3 b=mix(mix(c1,uB,smoothstep(.05,.5,g)),c3,smoothstep(.45,.95,g))*(1.05-.012*p.y+fold*.26); return mix(mix(uA,b,.07),b,dark(p)); }`;

  const LIVELY = 1000; // how long a move is felt, in ms
  const PLAIN = { c: ['#d5dae1', '#6f7884'], light: '#5cc8ff' };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const NONE = [0, 0, 0, 0];
  const AS_DESIGNED = { surface: 1, move: 1, trail: 1, width: 1, stay: 1, burst: 1, check: 1, edge: 1, speed: 1 };
  const QUIET = { trail: .75, width: .7, burst: .5, check: .85, edge: .8 }; // a plain board is for people who want little

  function renderer(canvas, clear = false) {
    const gl = canvas.getContext('webgl', { alpha: clear, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const vs = make(gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const programs = {};
    const use = (id) => {
      if (!programs[id]) {
        const p = gl.createProgram();
        gl.attachShader(p, vs);
        gl.attachShader(p, make(gl.FRAGMENT_SHADER, HEAD + (GROUND[id] ?? SHADERS[id] + SURFACE)));
        gl.bindAttribLocation(p, 0, 'a');
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        programs[id] = { p, ...Object.fromEntries(['uA', 'uB', 'uC', 'uLast', 'uFrom', 'uKing', 'uTurn', 'uRes', 'uFx', 'uAmt', 'uHue', 'uMore'].map((n) => [n, gl.getUniformLocation(p, n)])) };
      }
      gl.useProgram(programs[id].p);
      return programs[id];
    };
    return {
      gl,
      /** Ages in seconds; `last`, `from` and `king` are four numbers each, all zeros for none. */
      draw(id, w, h, look, { last = NONE, from = NONE, king = NONE, turn = [0, 0] } = {}) {
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        const u = use(id);
        gl.viewport(0, 0, w, h);
        gl.uniform2f(u.uRes, w, h);
        gl.uniform3fv(u.uA, rgb(look.c[0]));
        gl.uniform3fv(u.uB, rgb(look.c[1]));
        gl.uniform3fv(u.uC, rgb(look.light));
        gl.uniform4f(u.uLast, ...last);
        gl.uniform4f(u.uFrom, ...from);
        gl.uniform4f(u.uKing, ...king);
        gl.uniform2f(u.uTurn, ...turn);
        const fx = { ...AS_DESIGNED, ...look.fx };
        if (GROUND[id]) for (const k in QUIET) fx[k] *= QUIET[k];
        gl.uniform4f(u.uFx, fx.trail, fx.burst, fx.check, fx.edge);
        gl.uniform1f(u.uAmt, fx.move);
        gl.uniform3f(u.uMore, fx.surface, Math.max(.05, fx.width), fx.stay);
        gl.uniform1f(u.uHue, look.own ? .3 : 1); // a colour you picked stays that colour
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  const LONG_AGO = -1e6;

  /** A board that fills `host`. `look` is { c: [light, dark], light, fx }. Squares are x, y from the top-left corner. */
  function mount(host, id, { motion = true, look = PLAIN } = {}) {
    const canvas = document.createElement('canvas');
    canvas.className = 'rk-board';
    canvas.setAttribute('aria-hidden', 'true');
    const r = renderer(canvas, id === 'clear');
    if (!r) return null;
    let raf = 0, visible = true, dead = false, moving = motion, until = 0;
    let last = null, king = null, turn = [0, 0];

    function paint(now) {
      const w = Math.min(1600, Math.round(host.clientWidth * devicePixelRatio)), h = Math.round(w * (host.clientHeight / host.clientWidth));
      if (!w || !h) return;
      const age = (at) => Math.max(0, now - at) / 1000 * (look.fx?.speed ?? 1);
      r.draw(id, w, h, look, {
        last: last ? [last.x, last.y, age(last.at), 1] : NONE,
        from: last?.from ? [...last.from, last.capture ? 1 : 0, 1] : [0, 0, last?.capture ? 1 : 0, 0],
        king: king ? [king.x, king.y, age(king.at), 1] : NONE,
        turn,
      });
    }
    function frame(now) {
      raf = 0;
      if (dead) return;
      const on = now < until && visible;
      paint(on ? now : now + 1e6); // the frame after the last lively one is the still one
      if (on) raf = requestAnimationFrame(frame);
    }
    const still = () => { until = 0; if (last) last.at = LONG_AGO; if (king) king.at = LONG_AGO; };
    /** Draw once, or for as long as the last move is felt. */
    const show = (lively) => {
      if (lively && moving && visible) { until = performance.now() + LIVELY / (look.fx?.speed ?? 1); raf ||= requestAnimationFrame(frame); }
      else if (!raf) paint(performance.now());
    };
    const size = new ResizeObserver(() => paint(performance.now())); // before paint, so a resize never shows a stretched board
    size.observe(host);
    canvas.addEventListener('webglcontextlost', () => api.destroy());

    const api = {
      id, canvas, host,
      /** A piece went `from` one square (if known) to x, y. `still` shows the result without the movement. */
      land(x, y, { still: quiet = false, from = null, capture = false } = {}) {
        const lively = !quiet && moving && visible;
        last = { x, y, from, capture, at: lively ? performance.now() : LONG_AGO };
        if (!lively) until = 0;
        show(lively);
      },
      /** No last move, or nobody can say which. */
      clear() { if (last) { last = null; show(false); } },
      /** The square of a king in check, or null. */
      check(sq) {
        if ((sq?.[0] ?? null) === (king?.x ?? null) && (sq?.[1] ?? null) === (king?.y ?? null)) return;
        king = sq ? { x: sq[0], y: sq[1], at: moving && visible ? performance.now() : LONG_AGO } : null;
        show(Boolean(sq));
      },
      /** Whose turn it is: 'top', 'bottom' or null; `low` when that side is short of time. */
      turn(side, low = false) {
        const next = [side === 'top' ? -1 : side === 'bottom' ? 1 : 0, side && low ? 1 : 0];
        if (next[0] === turn[0] && next[1] === turn[1]) return;
        turn = next;
        show(false);
      },
      setVisible(v) { visible = v; if (!v) still(); show(false); },
      setLook(l) { look = l; show(false); },
      setMotion(m) { if (m === moving) return; moving = m; if (!m) still(); show(false); },
      destroy() {
        if (dead) return;
        dead = true;
        cancelAnimationFrame(raf);
        size.disconnect();
        canvas.remove();
        r.gl.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
    host.prepend(canvas);
    paint(performance.now());
    return api;
  }

  // One shared context for small samples, copied into ordinary canvases.
  let shared = null;
  /** Four squares across, with a move `age` seconds ago, or null for long ago. */
  function sample(id, canvas, look, age = null) {
    shared ??= renderer(document.createElement('canvas'));
    if (!shared) return;
    const { width: w, height: h } = canvas;
    shared.draw(id, w * 2, w * 2, look, { last: [4.5, 2.5, age ?? 99, 1], from: [2.5, 4.5, 0, 1] });
    canvas.getContext('2d').drawImage(shared.gl.canvas, w / 2, w / 2, w, h, 0, 0, w, h);
  }

  globalThis.RookBoards = { ids: [...Object.keys(SHADERS), ...Object.keys(GROUND)], LIVELY, mount, sample };
})();
