// Boards and their effects, drawn around chess.com's pieces. The pieces, their positions and dragging stay chess.com's
// own. Two layers: WebGL underneath the pieces (the board's surface, the last move's trail, the landing, a king in check,
// whose turn it is) and a small 2D one above them, used only while a captured piece breaks up. Living boards have a
// surface of their own that moves; `flat` is any plain board and `clear` draws only the effects, over chess.com's own
// picture. Everything shown is already there to see on the board. It moves for about a second after a move and then
// draws nothing at all until the next one. The styles and strengths are in effects.js.
// Runs as a session preload and as a plain script in Rook's own window (the Look panel and reviews).
(() => {
  // p: 0..uN across and down from the top-left square, which is always a light one.
  const HEAD = `precision highp float;
uniform vec2 uRes; uniform float uN;
uniform vec3 uA, uB, uC, uK; // light square, dark square, the board's own light, the colour of the effects
uniform vec4 uLast, uFrom, uKing; // last move: x, y, age, 1 | from: x, y, seconds since the piece arrived, known | king: x, y, age, 1 in check, 2 mated
uniform vec2 uTurn; // side to move: -1 top, 1 bottom, 0 nobody | 1 when that side is short of time
uniform vec4 uStyle, uForce; uniform vec2 uStyle2; // trail, landing, capture, check: which one, and how strong | mate, turn
uniform vec4 uMore; // how much of its surface a board shows | width of the trail | how much of it stays | strength of the turn
uniform float uAmt, uHue, uTook, uMarks; // the board's own movement | how far its colours drift | 1 when a piece was taken | 1 when the last move's squares are outlined
float amt, px; // the movement being drawn | one pixel, in squares
const vec3 RED=vec3(.92,.13,.18);
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float dark(vec2 p){ vec2 i=2.*(abs(fract((p-.5*px)*.5)-.5)-abs(fract((p+.5*px)*.5)-.5))/px; return .5-.5*i.x*i.y; } // edges stay clean when the squares bend
float ease(float t){ t=clamp(t,0.,1.); return 1.-pow(1.-t,3.); }
float fade(float a,float b){ return 1.-smoothstep(a,b,uLast.z); } // 1 at the move, 0 once b seconds have passed
float gone(float a,float b,float t){ return 1.-smoothstep(a,b,t); }
float within(float w,float d){ return 1.-smoothstep(w-px*.75,w+px*.75,d); } // a crisp edge at any size
float stroke(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,d=b-a; return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.)); }
vec3 lift(vec3 c,vec3 l,float k){ return c+(1.-c)*l*k; }
vec3 shade(vec2 p);
vec4 on(vec4 c,vec3 k,float a){ a=clamp(a,0.,1.); return vec4(mix(c.rgb,k,a),mix(c.a,1.,a)); } // also right on nothing at all, where alpha is 0
vec4 ground(vec2 p);

// ---- the way the piece went
vec4 trail(vec4 c,vec2 p){
  if(uStyle.x<.5||uFrom.w<.5||uLast.w<.5) return c;
  vec2 a=uFrom.xy, d=uLast.xy-a, q=p-a; float L=length(d); if(L<.5) return c; vec2 n=d/L;
  float s=dot(q,n), o=abs(dot(q,vec2(-n.y,n.x))), t=uLast.z, w=uMore.y, stay=uMore.z, k=uForce.x, head=L*ease(t/.24);
  if(uStyle.x<1.5){ // comet: thin where it started, bright at the head; the tail catches up with the piece, and a fine wedge stays
    float tail=L*smoothstep(.10,.62,t), u=clamp((s-tail)/max(head-tail,.04),0.,1.), r=length(vec2(o,max(0.,s-head)*1.3)), h=w*mix(.05,.30,u);
    float body=step(tail,s)*gone(.42,.66,t), wedge=within(w*.15*clamp(s/L,0.,1.),o)*step(0.,s)*step(s,min(head,L))*smoothstep(0.,.9,s/L);
    c=on(c,uK,wedge*.46*stay*k); c=on(c,uK,body*exp(-r*r/(h*h))*u*.95*k);
    return on(c,mix(uK,vec3(1.),.82),body*exp(-r*r/(h*h*.14))*u*u*.95*min(1.,k)); }
  float live=mix(min(1.,stay*.62),1.,gone(.45,.95,t));
  if(uStyle.x<2.5){ // arrow: a drawn line with a point, clear of the piece
    float far=L-mix(.36,.5/max(abs(n.x),abs(n.y))+.07,uMarks), e=min(head,far), hw=.040*w; vec2 v=vec2(s-e,o); float at=smoothstep(.30,.42,head);
    float ink=within(hw,o)*step(.14,s)*step(s,e); ink=max(ink,within(hw,stroke(v,vec2(0.),vec2(-.17*w,.15*w)))*at); ink=max(ink,within(.085*w,length(q)));
    return on(c,uK,ink*live*k*.95); }
  if(uStyle.x<3.5){ // steps: the squares it crossed light up one after another; a knight takes its two and one
    vec2 m=abs(d), g=sign(d), r=floor(p)+.5-a; float i=-1.;
    if(abs(abs(m.x-m.y)-1.)<.1&&abs(m.x+m.y-3.)<.1){ vec2 l=m.x>m.y?vec2(g.x,0.):vec2(0.,g.y); for(int j=0;j<3;j++) if(length(r-l*float(j))<.1) i=float(j); if(length(r-d)<.1) i=3.; }
    else { float z=dot(r,n); if(length(r-n*z)<.1&&z>-.1&&z<L+.1) i=max(abs(r.x),abs(r.y)); }
    if(i<-.5) return c;
    float ti=t-i*.05, up=clamp(ti/.05,0.,1.), sz=.5-.09*ease(ti/.5); vec2 b=abs(fract(p)-.5); float e=max(b.x,b.y), box=within(sz,e), rim=box-within(sz-.045*w,e);
    float lit=up*gone(.10,.60,ti), rest=up*stay*.34; return on(on(c,uK,box*lit*.55*k),mix(uK,vec3(1.),.35*lit),rim*max(lit,rest)*k); }
  if(uStyle.x<4.5){ // dots: growing toward where it went
    float j=clamp(floor(s/.5+.5),1.,max(1.,floor(L/.5-.4))), at=j*.5, in_=ease((head-at)/.5+.2)*step(at,head+.1), rad=w*mix(.055,.125,at/L)*in_;
    return on(c,uK,within(rad,length(q-n*at))*step(.001,rad)*live*k*.95); }
  return c; } // echo is made of the piece itself, outside this shader

// ---- the piece sets down
vec4 landing(vec4 c,vec2 p){
  float t=uFrom.z; if(uStyle.y<.5||uLast.w<.5||t<0.||t>.9) return c;
  vec2 v=p-uLast.xy, b=abs(v); float d=length(v), e=max(b.x,b.y), k=uForce.y;
  if(uStyle.y<1.5){ float r=.36+ease(t/.46)*.44; return on(c,mix(uK,vec3(1.),.45),within(mix(.06,.012,ease(t/.46)),abs(d-r))*gone(.12,.46,t)*k); }
  if(uStyle.y<2.5){ float h=mix(.92,.47,ease(t/.20)); return on(c,mix(uK,vec3(1.),.25),within(.030,abs(e-h))*step(h*.42,min(b.x,b.y))*clamp(t/.05,0.,1.)*gone(.45,.85,t)*k); }
  return on(c,mix(uK,vec3(1.),.6),within(.5,e)*.80*gone(0.,.42,t)*k); }

// ---- a capture: the squares bend around it
float wave(vec2 p,out vec2 dir){ dir=vec2(0.); float t=uFrom.z; if(uTook<.5||abs(uStyle.z-3.)>.5||t<0.||t>.7) return 0.;
  vec2 v=p-uLast.xy; float d=length(v)+.001, f=.3+ease(t/.62)*2.3; dir=v/d; return exp(-pow((d-f)*3.4,2.))*gone(.08,.62,t)*uForce.z; }

// ---- a king in check, and mated
vec4 check(vec4 c,vec2 p){
  if(uKing.w<.5) return c; vec2 v=p-uKing.xy, b=abs(v); float t=uKing.z, d=length(v), e=max(b.x,b.y), k=uForce.w;
  if(uKing.w>1.5&&uStyle2.x>.5) c=on(c,vec3(.015,.015,.03),smoothstep(.75,2.6,d)*ease(t/.8)*.74);
  if(uStyle.w<.5) return c;
  float up=ease(t/.16), beat=1.+.30*exp(-t*6.)+.20*exp(-pow((t-.40)*8.,2.));
  if(uStyle.w<1.5) return on(on(c,RED,up*beat*.86*exp(-d*d*2.3)*k),RED,within(.5,e)*up*.30*k);
  if(uStyle.w<2.5){ float ring=within(.024,abs(d-.47)); for(int i=0;i<2;i++){ float ti=t-float(i)*.15; ring=max(ring,within(.028,abs(d-mix(1.35,.47,ease(ti/.38))))*clamp(ti/.08,0.,1.)*gone(.34,.42,ti)); }
    return on(on(c,RED,within(.47,d)*up*.42*k),RED,ring*up*min(1.,k+.2)); }
  float out_=.47+ease(t/.45)*.30; c=on(c,RED,within(.5,e)*up*.34*beat*k); c=on(c,RED,within(.020,abs(e-out_))*gone(.10,.45,t)*k);
  return on(c,RED,within(.5,e)*(1.-within(.435,e))*up*min(1.,k+.1)); }

void main(){ px=uN/uRes.x; vec2 p=gl_FragCoord.xy*px; p.y=uRes.y*px-p.y;
  vec2 dir; float w=wave(p,dir); vec4 c=ground(p-dir*w*.24);
  c=on(c,mix(uK,vec3(1.),.65),w*w*.34);
  c=trail(c,p); c=landing(c,p); c=check(c,p);
  if(uTurn.x!=0.&&uStyle2.y>.5){ float e=uTurn.x<0.?p.y:uRes.y*px-p.y; vec3 k=mix(mix(uK,vec3(1.),.2),RED,uTurn.y);
    c=uStyle2.y<1.5?on(c,k,uMore.w*(within(.05,e)+.22*exp(-e*9.)*(1.+uTurn.y))):on(c,k,uMore.w*(.50*exp(-e*2.6)+.35*exp(-e*14.))); }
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
    tide: `vec3 shade(vec2 p){ float s=dark(p); float g=(p.x*.45+p.y*.8)/10.; vec3 b=mix(uB+uHue*vec3(.04,.07,.08),uB+uHue*vec3(-.09,-.08,.01),smoothstep(0.,1.,g)); vec3 c=mix(uA*(1.02-.05*g),b,s); vec2 v=p-uLast.xy; float d=length(v)+.001, t=uLast.z;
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

    // Northern lights in the dark squares, green into violet. A move sends a fold through them.
    aurora: `vec3 shade(vec2 p){ vec2 v=p-uLast.xy; float d=length(v), fold=amt*uLast.w*fade(.1,1.)*sin(d*1.5-uLast.z*10.)*exp(-d*.24);
  float g=(p.x*.86+p.y*.16)/8.2+.06*sin(p.y*.85+p.x*.3)+fold*.16; vec3 c1=uB+uHue*vec3(-.103,.075,-.099), c3=uB+uHue*vec3(.137,-.105,.041);
  vec3 b=mix(mix(c1,uB,smoothstep(.05,.5,g)),c3,smoothstep(.45,.95,g))*(1.05-.012*p.y+fold*.26); return mix(mix(uA,b,.07),b,dark(p)); }`,

    // Blossom: rose above, mauve below. A move opens a soft ring of light.
    bloom: `vec3 shade(vec2 p){ float s=dark(p), g=(p.x*.35+p.y*.85)/9.6; vec2 v=p-uLast.xy; float d=length(v), f=ease(uLast.z/.9)*4.2;
  vec3 b=mix(uB+uHue*vec3(.09,.07,.04),uB+uHue*vec3(-.17,-.05,.07),smoothstep(.05,1.,g)); float open=amt*uLast.w*fade(.15,.95)*exp(-pow((d-f)*.95,2.));
  vec3 c=mix(mix(uA,b,.06),b,s); return lift(c,mix(uC,vec3(1.),.45),open*mix(.75,.5,s)); }`,

    // Coals: hot along the bottom, and where the last piece came down.
    ember: `vec3 shade(vec2 p){ float s=dark(p), g=p.y/8.+.03*sin(p.x*1.4+.6); float d=distance(p,uLast.xy);
  vec3 b=mix(uB+uHue*vec3(-.20,-.09,.0),uB+uHue*vec3(.13,.11,-.02),smoothstep(.05,1.05,g)); float hot=amt*uLast.w*exp(-d*d*.30)*(.30+.70*fade(.05,.95));
  b=lift(b,vec3(1.,.60,.22),hot*.42); return mix(mix(uA,b,.05),b,s); }`,

    // Ice: clear panes with the sky in them. A move sends one reflection across.
    glass: `vec3 shade(vec2 p){ float s=dark(p), x=p.x*.80+p.y*.60, g=(p.x*.3+p.y)/10.4; vec3 b=mix(uB+uHue*vec3(.07,.05,.03),uB+uHue*vec3(-.11,-.06,.01),g);
  float pane=(smoothstep(2.6,2.66,x)-smoothstep(4.1,4.16,x))*.8+(smoothstep(4.5,4.56,x)-smoothstep(4.9,4.96,x))*.5+(smoothstep(7.6,7.66,x)-smoothstep(9.3,9.36,x))*.6;
  float at=x+1.6-uLast.z*15., run=amt*uLast.w*fade(.6,1.)*(smoothstep(-1.1,-1.,at)-smoothstep(0.,.1,at));
  vec3 c=mix(uA,b,s); c=lift(c,vec3(1.),pane*mix(.10,.085,s)); return lift(c,mix(uC,vec3(1.),.7),run*mix(.6,.34,s)); }`,

    // Velvet: each dark square is a cushion. A move makes the seams near it shine.
    velvet: `vec3 shade(vec2 p){ float s=dark(p); vec2 f=abs(fract(p)-.5), q=floor(p)+.5; float r=dot(f,f)*2.; vec3 b=(uB+uHue*vec3(.03,-.01,.02)*(1.-p.y/4.))*(1.10-.40*r); vec3 c=mix(uA*(1.01-.045*r),b,s);
  float d=distance(q,uLast.xy), t=uLast.z-d*.07, seam=smoothstep(.445,.475,max(f.x,f.y)); return lift(mix(c,uC,seam*amt*uLast.w*clamp(t/.08,0.,1.)*(1.-smoothstep(.1,.6,t))*exp(-d*.20)*.9),uC,0.); }`,

    // Night city: indigo into magenta with fine lit lines. A move sends a pulse along them.
    grid: `vec3 shade(vec2 p){ float s=dark(p), g=(p.x*.55+p.y*.65)/9.6; vec3 b=mix(uB+uHue*vec3(-.13,.10,.10),uB+uHue*vec3(.20,-.05,-.03),smoothstep(.05,.95,g)); vec3 c=mix(mix(uA,b,.10),b,s);
  vec2 f=min(fract(p),1.-fract(p)); float l=min(f.x,f.y), line=1.-smoothstep(.012,.012+px*1.5,l), glow=exp(-l*22.); float d=distance(p,uLast.xy), at=uLast.z*8.5;
  float run=amt*uLast.w*fade(.5,1.)*exp(-pow((d-at)*1.1,2.)); c=mix(c,mix(uC,vec3(1.),.25),line*.42); return lift(c,mix(uC,vec3(1.),.4),run*(line*.9+glow*.55)); }`,
  };

  const LIVELY = 1000; // how long a move is felt, in ms
  const STYLES = { trail: ['off', 'comet', 'line', 'steps', 'dots', 'echo'], land: ['off', 'ring', 'focus', 'pulse'], capture: ['off', 'shatter', 'sparks', 'wave'], check: ['off', 'glow', 'rings', 'frame'], mate: ['off', 'spotlight'], turn: ['off', 'line', 'glow'] };
  const PLAIN = { c: ['#d5dae1', '#6f7884'], light: '#5cc8ff', fx: {} };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const NONE = [0, 0, 0, 0];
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
        programs[id] = { p, ...Object.fromEntries(['uA', 'uB', 'uC', 'uK', 'uN', 'uLast', 'uFrom', 'uKing', 'uTurn', 'uRes', 'uStyle', 'uStyle2', 'uForce', 'uAmt', 'uHue', 'uTook', 'uMarks', 'uMore'].map((n) => [n, gl.getUniformLocation(p, n)])) };
      }
      gl.useProgram(programs[id].p);
      return programs[id];
    };
    return {
      gl,
      /** Ages in seconds; `last`, `from` and `king` are four numbers each, all zeros for none. `n` is how many squares fit across. */
      draw(id, w, h, look, { last = NONE, from = NONE, king = NONE, turn = [0, 0], took = false, n = 8 } = {}) {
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
        gl.uniform4f(u.uKing, ...king);
        gl.uniform2f(u.uTurn, ...turn);
        gl.uniform4f(u.uStyle, style(fx, 'trail'), style(fx, 'land'), style(fx, 'capture'), style(fx, 'check'));
        gl.uniform2f(u.uStyle2, style(fx, 'mate'), style(fx, 'turn'));
        gl.uniform4f(u.uForce, much(fx, 'trailAmt'), much(fx, 'landAmt'), much(fx, 'captureAmt'), much(fx, 'checkAmt'));
        gl.uniform4f(u.uMore, much(fx, 'surface'), much(fx, 'width'), much(fx, 'stay'), much(fx, 'turnAmt'));
        gl.uniform1f(u.uAmt, much(fx, 'move'));
        gl.uniform1f(u.uTook, took ? 1 : 0);
        gl.uniform1f(u.uMarks, ['frame', 'corners'].includes(fx?.squares) ? 1 : 0); // the arrow stops short of them
        gl.uniform1f(u.uHue, look.own ? .3 : 1); // a colour you picked stays that colour
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  // ---------------------------------------------------------------- above the pieces: what a capture leaves behind

  const pictures = new Map(); // piece pictures by address, so the first capture has them ready
  function picture(src) {
    if (!src) return null;
    if (!pictures.has(src)) { const i = new Image(); i.src = src; pictures.set(src, i); }
    const i = pictures.get(src);
    return i.complete && i.naturalWidth ? i : null;
  }
  let seed = 11;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  const between = (a, b) => a + (b - a) * random();
  // How a piece breaks: a grid of four by four with its inner corners pushed about, each cell cut in two along one diagonal.
  const SHARDS = (() => {
    const at = Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_x, x) => [x / 4 + (x % 4 ? between(-.085, .085) : 0), y / 4 + (y % 4 ? between(-.085, .085) : 0)]));
    const cut = [];
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const [a, b, c, d] = [at[y][x], at[y][x + 1], at[y + 1][x + 1], at[y + 1][x]];
      cut.push(...(random() < .5 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]));
    }
    return cut.map((path) => ({ path, x: (path[0][0] + path[1][0] + path[2][0]) / 3, y: (path[0][1] + path[1][1] + path[2][1]) / 3, v: between(.7, 1.5), r: between(-5, 5), on: between(.7, 1.3), last: between(.45, .72) }));
  })();
  const SPARKS = Array.from({ length: 30 }, (_, i) => ({ a: (i / 30) * Math.PI * 2 + between(-.12, .12), v: between(.8, 2.6), w: between(.5, 1.1), last: between(.26, .52), white: random() < .4 }));

  /** One moment of a capture, `t` seconds after it. `s` is a square in pixels; dir is the way the capturing piece came. */
  function burst(ctx, kind, { x, y, t, s, k, img, dir, color }) {
    ctx.save();
    ctx.translate(x * s, y * s);
    if (kind === 'shatter' && img) {
      for (const p of SHARDS) {
        const left = 1 - t / (p.last * Math.sqrt(k));
        if (left <= 0) continue;
        const go = (1 - Math.exp(-5 * t)) * .62 * p.v * k, away = Math.hypot(p.x - .5, p.y - .5) + .12;
        const dx = p.x - .5 + ((p.x - .5) / away * .9 + dir[0] * p.on * .9) * go, dy = p.y - .5 + ((p.y - .55) / away * .9 + dir[1] * p.on * .9) * go + 1.5 * t * t;
        const size = .72 + .28 * left;
        ctx.save();
        ctx.globalAlpha = Math.min(1, left * 2.2);
        ctx.translate(dx * s, dy * s); ctx.rotate(p.r * t); ctx.scale(size, size);
        ctx.beginPath();
        p.path.forEach(([px, py], i) => ctx[i ? 'lineTo' : 'moveTo']((px - p.x) * s, (py - p.y) * s));
        ctx.closePath(); ctx.clip();
        ctx.drawImage(img, -p.x * s, -p.y * s, s, s);
        ctx.restore();
      }
    } else {
      ctx.lineCap = 'round';
      for (const p of SPARKS) {
        const left = 1 - t / (p.last * Math.sqrt(k));
        if (left <= 0) continue;
        const reach = (q) => .22 + p.v * k * .62 * (1 - Math.exp(-6 * Math.max(0, q))), lean = .55;
        const at = (q) => [(Math.cos(p.a) * reach(q) + dir[0] * lean * reach(q) * .5) * s, (Math.sin(p.a) * reach(q) + dir[1] * lean * reach(q) * .5 + .8 * q * q) * s];
        ctx.globalAlpha = Math.min(1, left * 1.6);
        ctx.lineWidth = Math.max(1, .042 * s * p.w * (.35 + .65 * left));
        ctx.strokeStyle = p.white ? '#fff' : color;
        ctx.beginPath(); ctx.moveTo(...at(t - .055)); ctx.lineTo(...at(t)); ctx.stroke();
      }
    }
    ctx.restore();
  }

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
    let last = null, king = null, turn = [0, 0];
    let over = null, dirty = false; // the layer above the pieces, made for the first capture that needs it
    const speed = () => look.fx?.speed ?? 1;
    const age = (at, now) => (at === null ? -1 : Math.max(0, now - at) / 1000 * speed());

    function paint(now) {
      const w = Math.min(1800, Math.round(host.clientWidth * devicePixelRatio)), h = Math.round(w * (host.clientHeight / host.clientWidth));
      if (!w || !h) return;
      r.draw(id, w, h, look, {
        n,
        last: last ? [last.x, last.y, age(last.at, now), 1] : NONE,
        from: last ? [...(last.from ?? [0, 0]), age(last.hit, now), last.from ? 1 : 0] : NONE,
        king: king ? [king.x, king.y, age(king.at, now), king.mate ? 2 : 1] : NONE,
        took: Boolean(last?.took), turn,
      });
      above(now, w, h);
    }
    function above(now, w, h) {
      const kind = look.fx?.capture, t = last?.took && last.hit !== null ? age(last.hit, now) : 9;
      const show = (kind === 'shatter' || kind === 'sparks') && t < 1;
      if (!show && !dirty) return;
      if (!over) {
        over = document.createElement('canvas');
        over.className = 'rk-over';
        over.setAttribute('aria-hidden', 'true');
        host.append(over);
      }
      if (over.width !== w || over.height !== h) { over.width = w; over.height = h; }
      const ctx = over.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      dirty = show;
      if (!show) return;
      const d = last.from ? [last.x - last.from[0], last.y - last.from[1]] : [0, 0], l = Math.hypot(...d) || 1;
      burst(ctx, kind, { x: last.x, y: last.y, t, s: w / n, k: look.fx.captureAmt ?? 1, img: picture(last.took.src), dir: [d[0] / l, d[1] / l], color: look.fx.color || look.light });
    }
    function frame(now) {
      raf = 0;
      if (dead) return;
      if (last && last.hit === null && now - last.at > 450) last.hit = now; // nobody said when it arrived
      const on = now < until && visible;
      paint(on ? now : now + 1e6); // the frame after the last lively one is the still one
      if (on) raf = requestAnimationFrame(frame);
    }
    const still = () => { until = 0; if (last) last.at = last.hit = LONG_AGO; if (king) king.at = LONG_AGO; };
    /** Draw once, or for as long as the last move is felt. */
    const show = (lively) => {
      if (lively && moving && visible) { until = performance.now() + LIVELY / speed() + (last?.hit === null ? 450 : 0); raf ||= requestAnimationFrame(frame); }
      else if (!raf) paint(performance.now());
    };
    /** Echo: the piece itself, left behind along its way. */
    const echoes = [];
    function echo(src, [x0, y0], x, y) {
      if (!echoes.length) for (let i = 0; i < 5; i++) { const e = document.createElement('i'); e.className = 'rk-echo'; canvas.after(e); echoes.push(e); }
      const L = Math.hypot(x - x0, y - y0), k = look.fx.trailAmt ?? 1, stay = look.fx.stay ?? 1;
      echoes.forEach((e, i) => {
        const u = (i + (L > 1.5 ? .15 : .4)) / 5.2;
        Object.assign(e.style, { width: `${100 / n}%`, backgroundImage: `url("${src}")`, transform: `translate(${(x0 + (x - x0) * u - .5) * 100}%, ${(y0 + (y - y0) * u - .5) * 100}%)` });
        for (const a of e.getAnimations()) a.cancel();
        const top = Math.min(.8, (.16 + .42 * u) * k);
        e.animate([{ opacity: 0 }, { opacity: top, offset: .12 }, { opacity: top * .7, offset: .35 }, { opacity: 0 }], { duration: (380 + 420 * u) * (.6 + .4 * stay) / speed(), delay: u * 130 / speed(), easing: 'ease-out' });
      });
    }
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
        last = { x, y, from, took, at: lively ? now : LONG_AGO, hit: !lively ? LONG_AGO : sliding ? null : now };
        if (!lively) until = 0;
        if (lively && src && from && look.fx?.trail === 'echo') echo(src, from, x, y);
        show(lively);
      },
      /** The piece that was sliding is there. */
      hit() { if (last?.hit === null) { last.hit = performance.now(); show(true); } },
      /** No last move, or nobody can say which. */
      clear() { if (last) { last = null; show(false); } },
      /** The square of a king in check, or null. */
      check(sq, mate = false, again = false) {
        if (!again && (sq?.[0] ?? null) === (king?.x ?? null) && (sq?.[1] ?? null) === (king?.y ?? null) && mate === (king?.mate ?? false)) return;
        king = sq ? { x: sq[0], y: sq[1], mate, at: moving && visible ? performance.now() : LONG_AGO } : null;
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
        for (const e of [canvas, over, ...echoes]) e?.remove();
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
    shared.draw(id, w * 2, w * 2, look, { last: [4.5, 2.5, age ?? 99, 1], from: [2.5, 4.5, age ?? 99, 1] });
    canvas.getContext('2d').drawImage(shared.gl.canvas, w / 2, w / 2, w, h, 0, 0, w, h);
  }

  globalThis.RookBoards = { ids: [...Object.keys(SHADERS), ...Object.keys(GROUND)], LIVELY, mount, sample, warm: picture };
})();
