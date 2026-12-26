// Boards and their effects, drawn around chess.com's pieces. The pieces, their positions and dragging stay chess.com's
// own. WebGL underneath the pieces (the board's surface, the last move's trail, the landing, a king in check, whose turn
// it is) and 2D for what's made of a piece's own picture: its blur, and a captured one that leaves. Living boards have a
// surface of their own that moves; `flat` is any plain board and `clear` draws only the effects, over chess.com's own
// picture. Everything shown is already there to see on the board. It moves for about a second after a move and then
// draws nothing at all until the next one. Effects are light, shadow and the board's own squares, and always fade in and
// out: also when the next move comes early. The styles and strengths are in effects.js.
// Runs as a session preload and as a plain script in Rook's own window (the Look panel and reviews).
(() => {
  // p: 0..uN across and down from the top-left square, which is always a light one.
  const HEAD = `precision highp float;
uniform vec2 uRes; uniform float uN;
uniform vec3 uA, uB, uC, uK; // light square, dark square, the board's own light, the colour of the effects
uniform vec4 uLast, uFrom; // the last move: x, y, age, 1 | from: x, y, seconds since the piece arrived, known
uniform vec4 uLast2, uFrom2; uniform vec3 uOut; // the move before, while it makes way | how much is left of it, its capture, this move's capture
uniform vec4 uKing, uKing2; // a king in check: x, y, age, 1 in check, 2 mated | one that no longer is, its 4th from 1 (or 2) to 0
uniform vec4 uTurn; // how lit the top and bottom edge are | and how much of that is red, for a side short of time
uniform vec4 uStyle, uForce; uniform vec2 uStyle2; // trail, landing, capture, check: which one, and how strong | mate, turn
uniform vec4 uMore; // how much of its surface a board shows | width of the trail | how much of it stays | strength of the turn
uniform vec3 uLamp; // where a board's own light is: it glides after the game | 1 when there's a move to follow
uniform float uAmt, uHue, uMarks; // the board's own movement | how far its colours drift | 1 when the last move's squares are outlined
float amt, px; vec4 L, F; // the movement being drawn | one pixel, in squares | the move being drawn
const vec3 RED=vec3(.90,.16,.20);
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float dark(vec2 p){ vec2 i=2.*(abs(fract((p-.5*px)*.5)-.5)-abs(fract((p+.5*px)*.5)-.5))/px; return .5-.5*i.x*i.y; }
float ease(float t){ t=clamp(t,0.,1.); return 1.-pow(1.-t,3.); }
float bell(float x){ return exp(-x*x); }
float gone(float a,float b,float t){ return 1.-smoothstep(a,b,t); }
float swell(float a,float b,float t){ return smoothstep(0.,a,t)*gone(a,b,t); } // everything comes and goes like this, never at once
float within(float w,float d){ return 1.-smoothstep(w-px*.75,w+px*.75,d); } // a crisp edge at any size
vec3 lift(vec3 c,vec3 l,float k){ return c+(1.-c)*l*k; }
vec3 shade(vec2 p);
vec4 on(vec4 c,vec3 k,float a){ a=clamp(a,0.,1.); return vec4(mix(c.rgb,k,a),mix(c.a,1.,a)); } // also right on nothing at all, where alpha is 0
vec4 ground(vec2 p);

// ---- the way the piece went. Each point lights up as the piece passes it and fades from then on, so nothing has an end that moves.
float since(float u){ return L.z-.24*(1.-pow(1.-clamp(u,0.,1.),1./3.)); } // boards.js moves its pictures by the same clock
vec4 trail(vec4 c,vec2 p,float k){
  if(uStyle.x<.5||F.w<.5||L.w<.5) return c;
  vec2 a=F.xy, d=L.xy-a, q=p-a; float len=length(d); if(len<.5) return c; vec2 n=d/len;
  float s=dot(q,n), o=abs(dot(q,vec2(-n.y,n.x))), u=clamp(s/len,0.,1.), w=uMore.y, stay=uMore.z; k*=uForce.x;
  float t=since(u), here=smoothstep(-.015,.07,t);
  if(uStyle.x<1.5){ // glide: a soft band of light that widens toward the piece
    float left=gone(0.,.30+.42*u,t), r=length(vec2(o,max(max(0.,s-len),-s))), h=w*mix(.09,.31,u)*mix(.72,1.,left), much=here*mix(.12,1.,u);
    c=on(c,uK,much*bell(r/(w*mix(.05,.15,u)))*.30*stay*k);
    return on(c,mix(uK,vec3(1.),.42*bell(r/(h*.62))),much*left*bell(r/h)*.74*k); }
  if(uStyle.x<2.5){ // thread: one fine line, thin at both ends
    float left=mix(min(1.,stay*.5),1.,gone(.10,.55+.35*u,t)), hw=.034*w*pow(max(0.,sin(3.14159*pow(u,1.5))),.6);
    float in_=step(0.,s)*step(s,len)*here*left; c=on(c,uK,in_*bell(o/(.13*w))*.20*smoothstep(0.,.25,u)*k);
    return on(c,mix(uK,vec3(1.),.15),in_*(1.-smoothstep(hw-px,hw+px,o))*smoothstep(0.,.04,hw)*step(px*.4,hw)*.95*k); }
  if(uStyle.x<3.5){ // arrow: clear of the piece, with a solid point
    float left=mix(min(1.,stay*.7),1.,gone(.45,1.1,L.z)), far=len-mix(.34,.5/max(abs(n.x),abs(n.y))+.05,uMarks), e=min(len*ease(L.z/.30),far), x=e-s, size=.30*w*smoothstep(.1,.8,e);
    float shaft=within(.045*w*smoothstep(.1,.9,s),o)*step(.1,s)*step(size*.9,x), tip=within(0.,max(o-x*.58,x-size));
    return on(c,uK,max(shaft,tip)*left*.88*k); }
  if(uStyle.x<4.5){ // path: the board's own squares light up one after another; a knight takes its two and one
    vec2 m=abs(d), g=sign(d), r=floor(p)+.5-a; float i=-1.;
    if(abs(abs(m.x-m.y)-1.)<.1&&abs(m.x+m.y-3.)<.1){ vec2 l=m.x>m.y?vec2(g.x,0.):vec2(0.,g.y); for(int j=0;j<3;j++) if(length(r-l*float(j))<.1) i=float(j)/3.; if(length(r-d)<.1) i=1.; }
    else { float z=dot(r,n); if(length(r-n*z)<.1&&z>-.1&&z<len+.1) i=z/len; }
    if(i<-.01) return c;
    float ti=since(i); return on(c,uK,(smoothstep(-.03,.09,ti)*gone(.05,.80,ti)*mix(.30,.62,i)+smoothstep(0.,.3,ti)*stay*.16)*k); }
  return c; } // blur is made of the piece itself, outside this shader

// ---- the piece sets down
vec4 landing(vec4 c,vec2 p,float k,float took){
  float t=F.z; if(L.w<.5||t<0.||t>1.1) return c;
  vec2 v=p-L.xy, b=abs(v); float d=length(v);
  if(took>.5&&uStyle.z>2.5) c=on(c,mix(uK,vec3(1.),.45),bell(d/mix(.50,1.02,ease(t/.8)))*swell(.09,.85,t)*.92*uForce.z*k);
  k*=uForce.y;
  if(uStyle.y<.5) return c;
  if(uStyle.y<1.5) return on(c,mix(uK,vec3(1.),.35),bell(d/mix(.44,.70,ease(t/.8)))*swell(.10,.85,t)*.80*k);
  if(uStyle.y<2.5) return on(c,vec3(.02,.03,.06),bell(length(vec2(v.x,(v.y-.30)*2.1))/mix(.66,.40,ease(t/.40)))*swell(.12,.85,t)*.62*k); // its shadow gathers under its foot
  return on(c,mix(uK,vec3(1.),.35),within(.5,max(b.x,b.y))*swell(.07,.80,t)*.62*k); }

// ---- a king in check, and mated
vec4 check(vec4 c,vec2 p,vec4 g){
  if(g.w<.001) return c; vec2 v=p-g.xy, b=abs(v); float t=g.z, d=length(v), e=max(b.x,b.y), mated=max(0.,g.w-1.), k=min(1.,g.w);
  if(mated>0.&&uStyle2.x>.5) c=on(c,vec3(.015,.015,.03),(uStyle2.x<1.5?smoothstep(.55,3.6,d)*.60:(1.-within(.5,e))*.42)*smoothstep(0.,.9,t)*mated);
  if(uStyle.w<.5) return c;
  k*=uForce.w*smoothstep(0.,.32,t)*(1.+.28*swell(.36,1.15,t));
  if(uStyle.w<1.5) return on(c,RED,bell(d/.70)*.80*k);
  if(uStyle.w<2.5) return on(c,RED,within(.5,e)*(.42+.34*smoothstep(.1,.72,d))*k);
  return on(c,RED,within(.5,e)*(.10+.84*bell((.5-e)/.085))*k); }

// ---- whose turn it is
vec4 edge(vec4 c,float e,float x,float lit,float low){
  if(lit<.001) return c; vec3 k=mix(mix(uK,vec3(1.),.15),RED,low); lit*=uMore.w*smoothstep(0.,.8,x)*smoothstep(0.,.8,uN-x);
  return uStyle2.y<1.5?on(c,k,lit*max(within(.042,e)*.95,bell(e/.16)*.24*(1.+low))):on(c,k,lit*(.46*bell(e/.52)+.22*bell(e/.14))); }

void main(){ px=uN/uRes.x; vec2 p=gl_FragCoord.xy*px; p.y=uRes.y*px-p.y;
  vec4 c=ground(p), c0=c;
  if(uOut.x>.001){ L=uLast2; F=uFrom2; c=trail(c,p,uOut.x); c=landing(c,p,uOut.x,uOut.y); }
  L=uLast; F=uFrom; c=trail(c,p,1.); c=landing(c,p,1.,uOut.z);
  c=check(c,p,uKing2); c=check(c,p,uKing);
  if(uStyle2.y>.5){ c=edge(c,p.y,p.x,uTurn.x,uTurn.z); c=edge(c,uRes.y*px-p.y,p.x,uTurn.y,uTurn.w); }
  c.rgb+=(hash(gl_FragCoord.xy)-.5)/220.*step(.002,dot(abs(c-c0),vec4(1.))); // a grain too fine to see, so soft light has no steps
  gl_FragColor=c; }
`;
  // A surface is its squares, how it differs from them at rest, and what a move does to it: each with its own slider.
  const SURFACE = `vec4 ground(vec2 p){ vec3 plain=mix(uA,uB,dark(p)); L=uLast; F=uFrom; amt=0.; vec3 rest=shade(p), now=vec3(0.); amt=uAmt;
  if(L.w>.5&&L.z<1.3) now=shade(p)-rest;
  if(uOut.x>.001){ L=uLast2; F=uFrom2; now+=(shade(p)-rest)*uOut.x; }
  return vec4(clamp(plain+(rest-plain)*uMore.x*mix(1.,.8,step(1.,uMore.x))+now,0.,1.)+(hash(gl_FragCoord.xy)-.5)/200.*min(1.,uMore.x),1.); }`;
  const GROUND = { flat: 'vec4 ground(vec2 p){ return vec4(mix(uA,uB,dark(p)),1.); }', clear: 'vec4 ground(vec2 p){ return vec4(0.); }' };

  // What a move does to a surface is one slow breath: it starts and ends at rest, and has no lines or ripples in it.
  const SHADERS = {
    // Water, lit from above. A move sends one wide, soft light outward.
    tide: `vec3 shade(vec2 p){ float s=dark(p), g=(p.x*.45+p.y*.8)/10.; vec3 b=mix(uB+uHue*vec3(.04,.07,.08),uB+uHue*vec3(-.09,-.08,.01),smoothstep(0.,1.,g)); vec3 c=mix(uA*(1.02-.05*g),b,s);
  float d=distance(p,L.xy), on=amt*L.w*swell(.18,1.15,L.z)*bell((d-ease(L.z/1.2)*3.6)/1.5); return lift(c,mix(uC,vec3(1.),.5),on*mix(.42,.30,s)); }`,

    // Evening sky in the dark squares, copper to plum. A move warms the sky around it.
    dusk: `vec3 shade(vec2 p){ float d=distance(p,L.xy), on=amt*L.w*swell(.30,1.2,L.z)*bell(d/3.4);
  float g=(p.x*.50+p.y*.72)/9.8+.05*sin(p.x*.9+p.y*.35)-on*.22; vec3 c1=uB+uHue*vec3(.11,.137,.001), c3=uB+uHue*vec3(-.19,.017,.191);
  vec3 b=mix(mix(c1,uB,smoothstep(.0,.52,g)),c3,smoothstep(.48,1.,g)); b=lift(b,vec3(1.,.72,.48),on*.20); return mix(mix(uA,b,.07),b,dark(p)); }`,

    // Dark metal under a lamp, and the lamp follows the game.
    graphite: `vec3 shade(vec2 p){ vec3 c=mix(uA,uB,dark(p)); float d=distance(p,uLamp.xy), l=exp(-d*d*.055), hot=amt*L.w*swell(.25,1.2,L.z); return c*mix(.80,1.13+.05*hot,l)+vec3(.008,.012,.02)*l; }`,

    // Cut stone: each dark square has a face that catches the light. After a move it catches a little more, nearest first.
    facet: `vec3 shade(vec2 p){ float s=dark(p); vec2 f=fract(p), q=floor(p)+.5; vec3 c=mix(uA,uB,s); float g=(1.-f.x)+(1.-f.y)-1.; c*=1.+g*mix(.018,.105,s);
  float d=distance(q,L.xy), t=L.z-d*.045, on=amt*L.w*swell(.18,.85,t)*bell(d/3.6); return lift(c,mix(uC,vec3(1.),.4),on*(.5+.5*g)*mix(.12,.62,s)); }`,

    // Northern lights in the dark squares, green into violet. A move draws the green toward it.
    aurora: `vec3 shade(vec2 p){ float d=distance(p,L.xy), on=amt*L.w*swell(.30,1.2,L.z)*bell(d/3.4);
  float g=(p.x*.86+p.y*.16)/8.2+.06*sin(p.y*.85+p.x*.3)-on*.24; vec3 c1=uB+uHue*vec3(-.103,.075,-.099), c3=uB+uHue*vec3(.137,-.105,.041);
  vec3 b=mix(mix(c1,uB,smoothstep(.05,.5,g)),c3,smoothstep(.45,.95,g))*(1.05-.012*p.y); b=lift(b,uC,on*.20); return mix(mix(uA,b,.07),b,dark(p)); }`,

    // Blossom: rose above, mauve below. A move opens a soft light.
    bloom: `vec3 shade(vec2 p){ float s=dark(p), g=(p.x*.35+p.y*.85)/9.6; vec3 b=mix(uB+uHue*vec3(.09,.07,.04),uB+uHue*vec3(-.17,-.05,.07),smoothstep(.05,1.,g));
  float d=distance(p,L.xy), open=amt*L.w*swell(.22,1.2,L.z)*bell(d/mix(1.,3.6,ease(L.z/1.2))); return lift(mix(mix(uA,b,.06),b,s),mix(uC,vec3(1.),.45),open*mix(.45,.38,s)); }`,

    // Coals: hot along the bottom, and where the last piece came down.
    ember: `vec3 shade(vec2 p){ float s=dark(p), g=p.y/8.+.03*sin(p.x*1.4+.6), d=distance(p,uLamp.xy);
  vec3 b=mix(uB+uHue*vec3(-.20,-.09,.0),uB+uHue*vec3(.13,.11,-.02),smoothstep(.05,1.05,g)); float hot=uLamp.z*bell(d/1.9)*(.30+.60*amt*L.w*swell(.25,1.2,L.z));
  b=lift(b,vec3(1.,.60,.22),hot*.42); return mix(mix(uA,b,.05),b,s); }`,

    // Ice: clear panes with the sky in them. A move sends one soft reflection across.
    glass: `vec3 shade(vec2 p){ float s=dark(p), x=p.x*.80+p.y*.60, g=(p.x*.3+p.y)/10.4; vec3 b=mix(uB+uHue*vec3(.07,.05,.03),uB+uHue*vec3(-.11,-.06,.01),g);
  float pane=bell((x-3.4)/1.15)+.7*bell((x-8.3)/1.3), run=amt*L.w*swell(.35,1.2,L.z)*bell((x-1.-L.z*8.5)/1.7);
  vec3 c=lift(mix(uA,b,s),vec3(1.),pane*mix(.09,.10,s)); return lift(c,mix(uC,vec3(1.),.75),run*mix(.45,.30,s)); }`,

    // Velvet: each dark square is a cushion. A move strokes the ones near it.
    velvet: `vec3 shade(vec2 p){ float s=dark(p); vec2 f=abs(fract(p)-.5), q=floor(p)+.5; float r=dot(f,f)*2.; vec3 b=(uB+uHue*vec3(.03,-.01,.02)*(1.-p.y/4.))*(1.10-.40*r); vec3 c=mix(uA*(1.01-.045*r),b,s);
  float d=distance(q,L.xy), t=L.z-d*.05, on=amt*L.w*swell(.20,.85,t)*bell(d/3.2); return lift(c,mix(uC,vec3(1.),.35),on*mix(.16,.40*(1.-r),s)); }`,

    // Night city: indigo into magenta with fine lit lines. A move turns the lights up around it.
    grid: `vec3 shade(vec2 p){ float s=dark(p), g=(p.x*.55+p.y*.65)/9.6; vec3 b=mix(uB+uHue*vec3(-.13,.10,.10),uB+uHue*vec3(.20,-.05,-.03),smoothstep(.05,.95,g)); vec3 c=mix(mix(uA,b,.10),b,s);
  vec2 f=min(fract(p),1.-fract(p)); float l=min(f.x,f.y), line=1.-smoothstep(.012,.012+px*1.5,l); float d=distance(p,L.xy), run=amt*L.w*swell(.25,1.2,L.z)*bell(d/mix(1.2,3.4,ease(L.z)));
  c=mix(c,mix(uC,vec3(1.),.25),line*.42); return lift(c,mix(uC,vec3(1.),.4),run*(line*.55+bell(l/.13)*.30)); }`,
  };

  const LIVELY = 1250; // how long a move is felt, in ms
  const YIELD = 200; // how long what's no longer true takes to go: the move before, a check that was answered, the other side's turn
  const STYLES = { trail: ['off', 'glide', 'thread', 'line', 'path', 'blur'], land: ['off', 'glow', 'shadow', 'square'], capture: ['off', 'fade', 'dust', 'glow'], check: ['off', 'glow', 'square', 'frame'], mate: ['off', 'spotlight', 'dim'], turn: ['off', 'line', 'glow'] };
  const PLAIN = { c: ['#d5dae1', '#6f7884'], light: '#5cc8ff', fx: {} };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const NONE = [0, 0, 0, 0], HOME = [3.2, 2.4]; // where a board's lamp is before the first move
  const style = (fx, k) => Math.max(0, STYLES[k].indexOf(fx?.[k] ?? 'off'));
  const much = (fx, k) => fx?.[k] ?? 1;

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
        programs[id] = { p, ...Object.fromEntries(['uA', 'uB', 'uC', 'uK', 'uN', 'uLast', 'uFrom', 'uLast2', 'uFrom2', 'uOut', 'uKing', 'uKing2', 'uTurn', 'uLamp', 'uRes', 'uStyle', 'uStyle2', 'uForce', 'uAmt', 'uHue', 'uMarks', 'uMore'].map((n) => [n, gl.getUniformLocation(p, n)])) };
      }
      gl.useProgram(programs[id].p);
      return programs[id];
    };
    return {
      gl,
      /** Ages in seconds; what each part holds is beside its uniform above, all zeros for none. `n` is how many squares fit across. */
      draw(id, w, h, look, { last = NONE, from = NONE, last2 = NONE, from2 = NONE, out = [0, 0, 0], king = NONE, king2 = NONE, turn = NONE, lamp = [...HOME, 0], n = 8 } = {}) {
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        const u = use(id), fx = look.fx;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(u.uRes, w, h);
        gl.uniform1f(u.uN, n);
        gl.uniform3fv(u.uA, rgb(look.c[0]));
        gl.uniform3fv(u.uB, rgb(look.c[1]));
        gl.uniform3fv(u.uC, rgb(look.light));
        gl.uniform3fv(u.uK, rgb(fx?.color || look.light));
        gl.uniform4f(u.uLast, ...last);
        gl.uniform4f(u.uFrom, ...from);
        gl.uniform4f(u.uLast2, ...last2);
        gl.uniform4f(u.uFrom2, ...from2);
        gl.uniform3f(u.uOut, ...out);
        gl.uniform4f(u.uKing, ...king);
        gl.uniform4f(u.uKing2, ...king2);
        gl.uniform4f(u.uTurn, ...turn);
        gl.uniform3f(u.uLamp, ...lamp);
        gl.uniform4f(u.uStyle, style(fx, 'trail'), style(fx, 'land'), style(fx, 'capture'), style(fx, 'check'));
        gl.uniform2f(u.uStyle2, style(fx, 'mate'), style(fx, 'turn'));
        gl.uniform4f(u.uForce, much(fx, 'trailAmt'), much(fx, 'landAmt'), much(fx, 'captureAmt'), much(fx, 'checkAmt'));
        gl.uniform4f(u.uMore, much(fx, 'surface'), much(fx, 'width'), much(fx, 'stay'), much(fx, 'turnAmt'));
        gl.uniform1f(u.uAmt, much(fx, 'move'));
        gl.uniform1f(u.uMarks, fx?.squares === 'frame' ? 1 : 0); // the arrow stops short of them
        gl.uniform1f(u.uHue, look.own ? .3 : 1); // a colour you picked stays that colour
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  // ---------------------------------------------------------------- made of the pieces' own pictures

  const pictures = new Map(); // piece pictures by address, so the first capture has them ready
  function picture(src) {
    if (!src) return null;
    if (!pictures.has(src)) { const i = new Image(); i.src = src; pictures.set(src, i); }
    const i = pictures.get(src);
    return i.complete && i.naturalWidth ? i : null;
  }
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const passed = (t, u) => t - .24 * (1 - Math.cbrt(1 - u)); // `since` in the shader

  let soft = {}; // the last piece that was softened
  /** A piece out of focus, in a picture 1.4 squares wide. */
  function softened(img, s) {
    if (soft.img === img && soft.s === s) return soft.canvas;
    const canvas = document.createElement('canvas'), pad = s * .2;
    canvas.width = canvas.height = Math.ceil(s * 1.4);
    const ctx = canvas.getContext('2d');
    ctx.filter = `blur(${s * .07}px)`;
    ctx.drawImage(img, pad, pad, s, s);
    soft = { img, s, canvas };
    return canvas;
  }

  /** Blur: the piece smeared along its way, like a photo of something quick. */
  function smear(ctx, { from, x, y, t, s, k, stay, img }) {
    const pic = softened(img, s), dx = x - from[0], dy = y - from[1], n = Math.min(80, Math.ceil(Math.hypot(dx, dy) / .09));
    for (let i = 0; i < n; i++) {
      const u = i / n, ago = passed(t, u);
      const a = smooth(-.01, .04, ago) * (1 - smooth(0, (.16 + .34 * u) * (.6 + .4 * stay), ago)) * (.12 + .88 * u) * .13 * k;
      if (a < .002) continue;
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(pic, (from[0] + dx * u - .7) * s, (from[1] + dy * u - .7) * s, s * 1.4, s * 1.4);
    }
    ctx.globalAlpha = 1;
  }

  let seed = 11;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const FINE = 22, GRAINS = Array.from({ length: FINE * FINE }, (_, i) => ({ x: i % FINE, y: Math.floor(i / FINE), a: random(), b: random(), c: random() }));
  /** What becomes of a captured piece, `t` seconds after the other piece got there. `dir` is the way the other piece came. */
  const LEAVING = {
    // out of focus and away
    fade(ctx, { x, y, t, s, k, img, first }) {
      const q = t / (.42 * Math.sqrt(k)), size = s * (1 + .28 * k * smooth(0, 1, q));
      ctx.globalAlpha = first * (1 - smooth(0, .7, q));
      ctx.drawImage(img, x * s - size / 2, y * s - size / 2, size, size);
      ctx.globalAlpha = first * smooth(0, .35, q) * (1 - smooth(.3, 1, q));
      ctx.drawImage(softened(img, s), x * s - size * .7, y * s - size * .7, size * 1.4, size * 1.4);
      ctx.globalAlpha = 1;
    },
    // fine grains of its own picture, carried off from the side it was hit
    dust(ctx, { x, y, t, s, k, img, dir, first }) {
      const from = [(x - .5) * s, (y - .5) * s], tile = img.naturalWidth / FINE, tall = img.naturalHeight / FINE, last = Math.sqrt(k);
      for (const g of GRAINS) {
        const u = (g.x + .5) / FINE - .5, v = (g.y + .5) / FINE - .5;
        const q = (t - .12 * (u * dir[0] + v * dir[1] + .6) - .06 * g.a) / ((.36 + .28 * g.b) * last);
        if (q >= 1) continue;
        const x0 = Math.round(from[0] + (g.x / FINE) * s), y0 = Math.round(from[1] + (g.y / FINE) * s), x1 = Math.round(from[0] + ((g.x + 1) / FINE) * s), y1 = Math.round(from[1] + ((g.y + 1) / FINE) * s);
        if (q <= 0) { ctx.globalAlpha = first; ctx.drawImage(img, g.x * tile, g.y * tall, tile, tall, x0, y0, x1 - x0, y1 - y0); continue; }
        const go = q * (2 - q) * k, turn = (g.a - .5) * .30 + .07 * Math.sin(q * 3 + g.c * 6.3), size = 1 - .75 * smooth(.1, 1, q);
        const dx = (dir[0] * (.34 + .50 * g.c) - dir[1] * turn) * go, dy = (dir[1] * (.34 + .50 * g.c) + dir[0] * turn) * go - .16 * go * g.b;
        ctx.globalAlpha = first * (1 - smooth(.25, 1, q));
        ctx.drawImage(img, g.x * tile, g.y * tall, tile, tall, x0 + dx * s + (x1 - x0) * (1 - size) / 2, y0 + dy * s + (y1 - y0) * (1 - size) / 2, (x1 - x0) * size, (y1 - y0) * size);
      }
      ctx.globalAlpha = 1;
    },
  };

  // ---------------------------------------------------------------- a board in a page

  const LONG_AGO = -1e6;

  /**
   * A board that fills `host`. `look` is { c: [light, dark], light, fx }. Squares are x, y from the top-left corner,
   * `n` of them across.
   */
  function mount(host, id, { motion = true, look = PLAIN, n = 8 } = {}) {
    const canvas = document.createElement('canvas');
    canvas.className = 'rk-board';
    canvas.setAttribute('aria-hidden', 'true');
    const r = renderer(canvas, id === 'clear');
    if (!r) return null;
    let raf = 0, visible = true, dead = false, moving = motion, until = 0;
    let last = null, before = null, king = null, freed = null; // the last move and the one it replaced | a king in check and one that no longer is
    let asked = '', turn = [0, 0, 0, 0], turned = { from: turn, at: LONG_AGO }, lamp = { from: HOME, to: HOME, lit: 0, was: 0, at: LONG_AGO };
    let sheet = null, inked = false; // the 2D layer, made when first needed, and whether anything is on it
    const speed = () => look.fx?.speed ?? 1;
    const age = (at, now) => (at === null ? -1 : Math.max(0, now - at) / 1000 * speed());
    const left = (at, now) => 1 - smooth(0, YIELD, now - at);
    const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    const turnAt = (now) => mix(turned.from, turn, smooth(0, YIELD, now - turned.at));
    const lampAt = (now) => { const k = smooth(0, 620 / speed(), now - lamp.at); return [...mix(lamp.from, lamp.to, k), lamp.was + (lamp.lit - lamp.was) * k]; };
    /** The board's own light goes after the last move, from wherever it is now. */
    function follow(lively) {
      const to = last && look.fx?.move !== 0 ? [last.x, last.y] : HOME, lit = to === HOME ? 0 : 1, now = performance.now();
      if (to[0] === lamp.to[0] && to[1] === lamp.to[1] && lit === lamp.lit) return;
      const [x, y, was] = lampAt(now);
      lamp = lively ? { from: [x, y], to, was, lit, at: now } : { from: to, to, was: lit, lit, at: LONG_AGO };
    }

    const place = (m, now) => (m ? [m.x, m.y, age(m.at, now), 1] : NONE);
    const origin = (m, now) => (m ? [...(m.from ?? [0, 0]), age(m.hit, now), m.from ? 1 : 0] : NONE);
    function paint(now) {
      const w = Math.min(1800, Math.round(host.clientWidth * devicePixelRatio)), h = Math.round(w * (host.clientHeight / host.clientWidth));
      if (!w || !h) return;
      if (before && left(before.end, now) <= 0) before = null;
      if (freed && left(freed.end, now) <= 0) freed = null;
      r.draw(id, w, h, look, {
        n,
        last: place(last, now), from: origin(last, now), last2: place(before, now), from2: origin(before, now),
        out: [before ? left(before.end, now) : 0, before?.took ? 1 : 0, last?.took ? 1 : 0],
        king: king ? [king.x, king.y, age(king.at, now), king.mate ? 2 : 1] : NONE,
        king2: freed ? [freed.x, freed.y, age(freed.at, now), left(freed.end, now) * (freed.mate ? 2 : 1)] : NONE,
        turn: turnAt(now), lamp: lampAt(now),
      });
      pictured(now, w, h);
    }
    function newSheet() {
      const c = document.createElement('canvas');
      c.className = 'rk-over';
      c.setAttribute('aria-hidden', 'true');
      canvas.after(c);
      return c;
    }
    /** The first blur takes the graphics card some 50 ms to prepare. Done while nothing happens, no move ever waits for it. */
    function prepare() {
      if (sheet || (look.fx?.trail !== 'blur' && !LEAVING[look.fx?.capture])) return;
      requestIdleCallback(() => {
        if (dead || sheet || !host.clientWidth) return;
        sheet = newSheet();
        sheet.width = canvas.width; sheet.height = canvas.height;
        const ctx = sheet.getContext('2d'), dot = document.createElement('canvas'), s = canvas.width / n;
        dot.width = dot.height = 8;
        dot.getContext('2d').fillRect(0, 0, 8, 8);
        ctx.globalAlpha = .004;
        LEAVING.dust(ctx, { x: 1, y: 1, t: .2, s, k: 1, img: Object.assign(dot, { naturalWidth: 8, naturalHeight: 8 }), dir: [0, -1], first: .004 });
        LEAVING.fade(ctx, { x: 1, y: 1, t: .2, s, k: 1, img: dot, first: .004 });
        inked = true;
        if (!raf) paint(performance.now()); // wipes it
      }, { timeout: 1500 });
    }
    /** What's made of the pieces' pictures. All of it is under the pieces, so none ever covers one. */
    function pictured(now, w, h) {
      const smears = look.fx?.trail === 'blur', leave = LEAVING[look.fx?.capture], s = w / n;
      const moves = [before, last].filter((m) => m && Math.min(age(m.at, now), age(m.hit, now)) < 1.3 && ((smears && m.from && m.src) || (leave && m.took)));
      if (!moves.length && !inked) return;
      sheet ??= newSheet();
      if (sheet.width !== w || sheet.height !== h) { sheet.width = w; sheet.height = h; }
      const ctx = sheet.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      inked = moves.length > 0;
      for (const m of moves) {
        const stays = m === before ? left(m.end, now) : 1, t = age(m.hit, now);
        const its = smears && m.from && picture(m.src), taken = leave && t >= 0 && picture(m.took?.src); // chess.com shows a captured piece until the other one is there
        if (its) smear(ctx, { from: m.from, x: m.x, y: m.y, t: age(m.at, now), s, k: (look.fx.trailAmt ?? 1) * stays, stay: look.fx.stay ?? 0, img: its });
        if (!taken) continue;
        const d = m.from ? [m.x - m.from[0], m.y - m.from[1]] : [0, -1], l = Math.hypot(...d) || 1;
        leave(ctx, { x: m.x, y: m.y, t, s, k: look.fx.captureAmt ?? 1, img: taken, dir: [d[0] / l, d[1] / l], first: stays });
      }
    }
    function frame(now) {
      raf = 0;
      if (dead) return;
      if (last && last.hit === null && now - last.at > 450) last.hit = now; // nobody said when it arrived
      const on = now < until && visible;
      paint(on ? now : now + 1e6); // the frame after the last lively one is the still one
      if (on) raf = requestAnimationFrame(frame);
    }
    const still = () => { until = 0; before = freed = null; turned.at = lamp.at = LONG_AGO; if (last) last.at = last.hit = LONG_AGO; if (king) king.at = LONG_AGO; };
    /** Draw once, or for `ms` more. */
    const show = (ms) => {
      if (ms && moving && visible) { until = Math.max(until, performance.now() + ms); raf ||= requestAnimationFrame(frame); }
      else if (!raf) paint(performance.now());
    };
    const felt = () => LIVELY / speed() + (last?.hit === null ? 450 : 0);
    const size = new ResizeObserver(() => paint(performance.now())); // before paint, so a resize never shows a stretched board
    size.observe(host);
    canvas.addEventListener('webglcontextlost', () => api.destroy());

    const api = {
      id, canvas, host,
      /**
       * A piece went `from` one square (if known) to x, y. `still` shows the result without the movement. `took` is the piece
       * it captured, { src }, and `src` its own picture. With `sliding` the landing waits for hit().
       */
      land(x, y, { still: quiet = false, from = null, took = null, src = null, sliding = false } = {}) {
        const lively = !quiet && moving && visible, now = performance.now();
        before = lively && last ? { ...last, hit: last.hit ?? now + 1e6, end: now } : null;
        last = { x, y, from, took, src, at: lively ? now : LONG_AGO, hit: !lively ? LONG_AGO : sliding ? null : now };
        if (!lively) until = 0;
        picture(src);
        follow(lively);
        show(lively && felt());
      },
      /** The piece that was sliding is there. */
      hit() { if (last?.hit === null) { last.hit = performance.now(); show(felt()); } },
      /** No last move, or nobody can say which. */
      clear() { if (last) { last = before = null; follow(false); show(0); } },
      /** The square of a king in check, or null. */
      check(sq, mate = false, again = false) {
        if (!again && (sq?.[0] ?? null) === (king?.x ?? null) && (sq?.[1] ?? null) === (king?.y ?? null) && mate === (king?.mate ?? false)) return;
        const lively = moving && visible, now = performance.now();
        freed = king && lively ? { ...king, end: now } : null;
        king = sq ? { x: sq[0], y: sq[1], mate, at: lively ? now : LONG_AGO } : null;
        show(sq ? felt() : freed ? YIELD : 0);
      },
      /** Whose turn it is: 'top', 'bottom' or null; `low` when that side is short of time. */
      turn(side, low = false) {
        const top = side === 'top' ? 1 : 0, bottom = side === 'bottom' ? 1 : 0, next = [top, bottom, top && low ? 1 : 0, bottom && low ? 1 : 0];
        if (String(next) === asked) return;
        asked = String(next);
        const now = performance.now(), from = turnAt(now);
        // the edge that goes out keeps its colour while it does
        turned = { from: next.map((v, i) => (i > 1 && !from[i - 2] ? v : from[i])), at: moving && visible ? now : LONG_AGO };
        turn = next.map((v, i) => (i > 1 && !next[i - 2] ? turned.from[i] : v));
        show(YIELD);
      },
      setVisible(v) { visible = v; if (!v) still(); show(0); },
      setLook(l) { look = l; follow(false); show(0); prepare(); },
      setMotion(m) { if (m === moving) return; moving = m; if (!m) still(); show(0); },
      destroy() {
        if (dead) return;
        dead = true;
        cancelAnimationFrame(raf);
        size.disconnect();
        for (const e of [canvas, sheet]) e?.remove();
        r.gl.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
    host.prepend(canvas);
    paint(performance.now());
    prepare();
    return api;
  }

  // One shared context for small samples, copied into ordinary canvases.
  let shared = null;
  /** Four squares across, with a move `age` seconds ago, or null for long ago. */
  function sample(id, canvas, look, age = null) {
    shared ??= renderer(document.createElement('canvas'));
    if (!shared) return;
    const { width: w, height: h } = canvas;
    const k = age === null ? 1 : smooth(0, .62, age);
    shared.draw(id, w * 2, w * 2, look, { last: [4.5, 2.5, age ?? 99, 1], from: [2.5, 4.5, age ?? 99, 1], lamp: look.fx?.move === 0 ? [...HOME, 0] : [2.5 + 2 * k, 4.5 - 2 * k, 1] });
    canvas.getContext('2d').drawImage(shared.gl.canvas, w / 2, w / 2, w, h, 0, 0, w, h);
  }

  globalThis.RookBoards = { ids: [...Object.keys(SHADERS), ...Object.keys(GROUND)], LIVELY, mount, sample, warm: picture };
})();
