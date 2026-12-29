// Boards and their effects, drawn around chess.com's pieces. The pieces, their positions and dragging stay chess.com's
// own: a piece in the air is a drawing over the real one, and the camera tilts the whole board for under a second, but never
// while the mouse is down. WebGL underneath the pieces (the squares, the last move's trail, the landing, a king in check, whose turn
// it is) and 2D for what's made of a piece's own picture: its blur, and a captured one that leaves. The light is a layer over the pieces
// (light.js), and what it does on a move is in motion.js. A board is two flat colours (`flat`); `clear` draws only the effects, over chess.com's own
// picture. Everything shown is already there to see on the board. It moves for about a second after a move and then
// draws nothing at all until the next one. Effects are light, shadow and the board's own squares, and always fade in and
// out: also when the next move comes early. The styles and strengths are in effects.js.
// Runs as a session preload and as a plain script in Rook's own window (the Look panel and reviews).
(() => {
  // What everything below is made with. The 3D stage (shell/stage.js) uses it too.
  const TOOLS = `float px; vec3 K; vec4 L, F; // one pixel, in squares | the colour and the move being drawn
const vec3 RED=vec3(.90,.16,.20);
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float dark(vec2 p){ vec2 i=2.*(abs(fract((p-.5*px)*.5)-.5)-abs(fract((p+.5*px)*.5)-.5))/px; return .5-.5*i.x*i.y; }
float ease(float t){ t=clamp(t,0.,1.); return 1.-pow(1.-t,3.); }
float bell(float x){ return exp(-x*x); }
float gone(float a,float b,float t){ return 1.-smoothstep(a,b,t); }
float swell(float a,float b,float t){ return smoothstep(0.,a,t)*gone(a,b,t); } // everything comes and goes like this, never at once
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y); }
float smoke(vec2 p){ return noise(p)*.55+noise(p*2.1+7.3)*.30+noise(p*4.3+1.7)*.15; }
float within(float w,float d){ return 1.-smoothstep(w-px*.75,w+px*.75,d); } // a crisp edge at any size
vec3 lift(vec3 c,vec3 l,float k){ return c+(1.-c)*l*k; }
`;
  // p: 0..uN across and down from the top-left square, which is always a light one.
  const HEAD = `precision highp float;
uniform vec2 uRes; uniform float uN;
uniform vec3 uA, uB, uK, uK1, uK2; // the last two are for the last move and the one before, when each piece has its own
// light square, dark square, the colour of the effects
uniform vec4 uLast, uFrom; // the last move: x, y, age, 1 | from: x, y, seconds since the piece arrived, known
uniform vec4 uLast2, uFrom2; uniform vec3 uOut; // the move before, while it makes way | how much is left of it, its capture, this move's capture
uniform vec4 uKing, uKing2; // a king in check: x, y, age, 1 in check, 2 mated | one that no longer is, its 4th from 1 (or 2) to 0
uniform vec4 uTurn; // how lit the top and bottom edge are | and how much of that is red, for a side short of time
uniform vec4 uBeam, uBeamB, uBeam2; // who gives check: x, y, 1 along a line or 2 by a leap | a second one | the one that no longer does
uniform vec4 uDots; uniform float uReach[8]; // squares in reach: how much, seconds, from where | a row of bits each
uniform vec4 uStyle, uForce; uniform vec2 uStyle2; // trail, landing, capture, check: which one, and how strong | mate, turn
uniform vec3 uMore; // width of the trail | how much of it stays | strength of the turn
uniform vec2 uWay; // how long a piece takes to get there, in seconds | 1 when Rook flies it, 0 when chess.com slides it
uniform float uTiles; // how far the squares give way under a landing, as plates that lie loose
uniform float uMarks; // 1 when the last move's squares are outlined
${TOOLS}vec4 on(vec4 c,vec3 k,float a){ a=clamp(a,0.,1.); return vec4(mix(c.rgb,k,a),mix(c.a,1.,a)); } // also right on nothing at all, where alpha is 0
vec4 ground(vec2 p);
// A square made of light: fuller toward its edges, a fine bright rim, and a spill on its neighbours, that dark squares take less of.
vec4 pane(vec4 c,vec2 p,vec2 at,vec3 k,float a){
  if(a<.002) return c; vec2 b=abs(p-at); float e=max(b.x,b.y), o=length(max(b-.5,0.)), sq=within(.5,e);
  c=on(c,k,(1.-sq)*bell(o/.30)*.34*mix(1.,.62,dark(p))*a);
  c=on(c,k,sq*mix(.40,.74,smoothstep(.05,.5,e))*a);
  return on(c,mix(k,vec3(1.),.60),sq*bell((.5-e)/max(.018,px*1.1))*.72*a); }

// ---- the way the piece went. Each point lights up as the piece passes it and fades from then on, so nothing has an end that moves.
float since(float u){ u=clamp(u,0.,1.); return L.z-uWay.x*mix(acos(1.-2.*u)/3.14159,1.-pow(1.-u,1./3.),uWay.y); } // the same as reached() below, which moves the pictures
vec4 trail(vec4 c,vec2 p,float k){
  if(uStyle.x<.5||F.w<.5||L.w<.5) return c;
  vec2 a=F.xy, d=L.xy-a, q=p-a; float len=length(d); if(len<.5) return c; vec2 n=d/len;
  float s=dot(q,n), o=abs(dot(q,vec2(-n.y,n.x))), u=clamp(s/len,0.,1.), w=uMore.x, stay=uMore.y; k*=uForce.x;
  float t=since(u), here=smoothstep(-.015,.07,t);
  if(uStyle.x<1.5){ // glide: a soft band of light that widens toward the piece
    float left=gone(0.,.30+.42*u,t), r=length(vec2(o,max(max(0.,s-len),-s))), h=w*mix(.09,.31,u)*mix(.72,1.,left), much=here*mix(.12,1.,u);
    c=on(c,K,much*bell(r/(w*mix(.05,.15,u)))*.30*stay*k);
    c=on(c,K,much*left*bell(r/(h*2.1))*.20*mix(1.,.6,dark(p))*k);
    return on(c,mix(K,vec3(1.),.34*bell(r/(h*.55))*u),much*left*bell(r/h)*.62*k); }
  if(uStyle.x<2.5){ // thread: one fine line, thin at both ends
    float left=mix(min(1.,stay*.5),1.,gone(.10,.55+.35*u,t)), hw=.034*w*pow(max(0.,sin(3.14159*pow(u,1.5))),.6);
    float in_=step(0.,s)*step(s,len)*here*left; c=on(c,K,in_*bell(o/(.13*w))*.26*smoothstep(0.,.25,u)*k);
    c=on(c,mix(K,vec3(1.),.55),step(0.,s)*step(s,len)*here*gone(.02,.16,t)*bell(o/(.085*w))*smoothstep(0.,.2,u)*.60*k); // a bead of light runs ahead
    return on(c,mix(K,vec3(1.),.30),in_*(1.-smoothstep(hw-px,hw+px,o))*smoothstep(0.,.04,hw)*step(px*.4,hw)*.95*k); }
  if(uStyle.x<3.5){ // arrow: clear of the piece, with a solid point
    float left=mix(min(1.,stay*.7),1.,gone(.45,1.1,L.z)), far=len-mix(.34,.5/max(abs(n.x),abs(n.y))+.05,uMarks), e=min(len*ease(L.z/.30),far), x=e-s, size=.30*w*smoothstep(.1,.8,e);
    float shaft=within(.045*w*smoothstep(.1,.9,s),o)*step(.1,s)*step(size*.9,x), tip=within(0.,max(o-x*.58,x-size));
    float body=max(shaft,tip);
    c=on(c,K,(1.-body)*bell(max(0.,o-.05*w)/.13)*step(.1,s)*step(0.,x)*left*.24*smoothstep(.1,1.2,s)*k);
    c=on(c,mix(K,vec3(1.),.10+.30*u),body*left*mix(.42,.95,smoothstep(0.,.8,u))*k);
    return on(c,vec3(1.),body*bell(o/(.012*w+px))*left*.34*u*k); }
  if(uStyle.x<4.5){ // path: the board's own squares light up one after another; a knight takes its two and one
    vec2 m=abs(d), g=sign(d), r=floor(p)+.5-a; float i=-1.;
    if(abs(abs(m.x-m.y)-1.)<.1&&abs(m.x+m.y-3.)<.1){ vec2 l=m.x>m.y?vec2(g.x,0.):vec2(0.,g.y); for(int j=0;j<3;j++) if(length(r-l*float(j))<.1) i=float(j)/3.; if(length(r-d)<.1) i=1.; }
    else { float z=dot(r,n); if(length(r-n*z)<.1&&z>-.1&&z<len+.1) i=z/len; }
    if(i<-.01) return c;
    float ti=since(i); return pane(c,p,floor(p)+.5,K,(smoothstep(-.03,.09,ti)*gone(.05,.80,ti)*mix(.42,.95,i)+smoothstep(0.,.3,ti)*stay*.24)*k); }
  if(uStyle.x>5.5){ // embers: warm light left on the board, under the blur and the sparks
    float left=gone(.02,.45+.40*u,t), r=length(vec2(o,max(max(0.,s-len),-s))), wide=w*mix(.30,.62,u)*(1.+.5*max(0.,t)); if(r>wide*2.6||left<.002) return c;
    float m=smoke(vec2(s*1.7-t*1.1,dot(q,vec2(-n.y,n.x))*2.6+L.x*3.1)+t*.55), air=smoothstep(.26,.74,m); // it drifts apart like smoke
    c=on(c,K,here*left*mix(.12,1.,u)*bell(r/wide)*mix(.18,.95,air)*.66*k);
    return on(c,mix(K,vec3(1.),.45*u),here*gone(.0,.24+.22*u,t)*mix(.05,1.,u)*bell(r/(w*mix(.05,.13,u)))*.72*k); }
  return c; } // blur is made of the piece itself, outside this shader

// ---- the squares are plates: a landing presses its own down and tips the ones around it. Seen from above, so each is only
// drawn a little smaller and turned, and there's light in the gaps. The pieces on them stay where they are.
float gap, slope;
vec2 tilt(vec2 p,float k){ gap=0.; slope=0.; float t=F.z; if(uTiles<.001||k<.01||L.w<.5||t<0.||t>1.6) return p;
  vec2 ci=floor(p)+.5, v=ci-L.xy; float d=length(v); if(d>4.6) return p; float w=swell(.07,.95,t-d*.060)*exp(-d*.42)*k; if(w<.003) return p;
  vec2 n=d<.1?vec2(0.,1.):v/d, m=vec2(-n.y,n.x), q=p-ci; float th=.62*w*step(.1,d), sink=(d<.1?.34:.05)*w, f=2.4;
  float x=dot(q,n), a=x*(1.+sink/f)/(cos(th)+x*sin(th)/f), s=1.-(a*sin(th)-sink)/f; vec2 r=n*a+m*dot(q,m)*s;
  gap=smoothstep(.5-px,.5+px,max(abs(r.x),abs(r.y)))*smoothstep(0.,.10,w); slope=w*(dot(n,vec2(-.50,-.86))*step(.1,d)*.62-.10)+w*.5*a;
  return ci+clamp(r,-.499,.499); }

// ---- the piece sets down
vec4 landing(vec4 c,vec2 p,float k,float took){
  float t=F.z; if(L.w<.5||t<0.||(t>2.3&&uStyle.y<3.5)) return c;
  vec2 v=p-L.xy, b=abs(v); float d=length(v), e=max(b.x,b.y);
  if(uStyle.y>3.5){ // flare: the square floods with light, spills over its neighbours and cools slowly
    float hit=swell(.07,.55,t), warm=smoothstep(0.,.10,t)*mix(.30,1.,gone(.35,2.1,t)), f=uForce.y*k, sq=within(.5,e);
    c=on(c,K,(1.-sq)*(bell(d/mix(1.05,1.55,ease(t/.7)))*(.62*hit+.30*warm)+bell(d/2.6)*.16*hit)*mix(1.,.62,dark(p))*f);
    c=on(c,mix(K,vec3(1.),.30*hit),sq*(.80*warm+.18*hit)*f);
    return on(c,mix(K,vec3(1.),.62),sq*bell((.5-e)/max(.020,px*1.1))*(.35*hit+mix(.62,.72,gone(.35,2.1,t))*smoothstep(0.,.10,t))*f); }
  if(t>1.1) return c;
  k*=uForce.y;
  if(uStyle.y<.5) return c;
  if(uStyle.y<1.5){ // a pool of light, brightest where it touches down, that runs out over the squares around it
    float g=swell(.09,1.05,t), w=ease(t/.9); c=on(c,K,bell(d/mix(.75,1.30,w))*g*.40*mix(1.,.60,dark(p))*k);
    return on(c,mix(K,vec3(1.),.42),bell(d/mix(.36,.62,w))*swell(.07,.85,t)*.84*k); }
  if(uStyle.y<2.5){ // its shadow falls in from the side and gathers under its foot
    float w=ease(t/.34), g=swell(.06,1.05,t); vec2 o=v-mix(vec2(.24,.44),vec2(.0,.36),w); c=on(c,vec3(.01,.015,.04),bell(length(o*vec2(1.,mix(1.5,2.6,w)))/mix(.62,.42,w))*g*mix(.34,.62,w)*k);
    return on(c,vec3(.0,.0,.02),(1.-within(.5,e))*bell(length(v*vec2(1.,1.2)-vec2(.10,.30))/.72)*g*.22*k); }
  return pane(c,p,L.xy,mix(K,vec3(1.),.22),swell(.06,1.0,t)*.95*k); }

// ---- a king in check, and mated
// beam: from the piece that gives check to the king
vec4 beam(vec4 c,vec2 p,vec4 g,vec4 a){
  if(uStyle.w<3.5||g.w<.001||a.z<.5) return c;
  vec2 d=g.xy-a.xy, q=p-a.xy, m=abs(p-g.xy); float len=length(d), t=g.z; vec2 n=d/len;
  float s=dot(q,n), o=abs(dot(q,vec2(-n.y,n.x))), u=clamp(s/len,0.,1.), ea=max(abs(q.x),abs(q.y)), at=within(.5,ea), k=min(1.,g.w)*uForce.w;
  float on1=smoothstep(0.,.16,t)*mix(1.,.62,smoothstep(.5,1.6,t))*k; vec3 h=mix(K,RED,.35+.65*u);
  c=on(c,mix(K,RED,.35),at*.55*on1);
  if(a.z>1.5) return c;
  float way=smoothstep(0.,.14,t-.03-.20*u)*mix(1.,.66,smoothstep(.45,1.5,t))*step(0.,s)*step(s,len)*(1.-at)*(1.-within(.5,max(m.x,m.y)))*k;
  c=on(c,h,way*(within(.27,o)*.50+bell(o/.60)*.24));
  return on(c,mix(h,vec3(1.),.45),way*bell((o-.27)/max(.020,px*1.1))*.85); }

// ---- the squares the moved piece now looks at, as fine dots
vec4 reach(vec4 c,vec2 p){
  if(uDots.x<.001) return c; vec2 i=floor(p); float row=0.;
  for(int j=0;j<8;j++) if(abs(float(j)-i.y)<.5) row=uReach[j];
  if(i.x<0.||i.x>7.5||mod(floor(row/exp2(i.x)+.01),2.)<.5) return c;
  float a=uDots.x*swell(.22,1.9,uDots.y-.045*distance(i+.5,uDots.zw)), z=9.; vec2 g=fract(p*z)-.5;
  return on(c,K,a*(.20+.46*(1.-smoothstep(.26-px*z,.26+px*z,length(g))))); }

vec4 check(vec4 c,vec2 p,vec4 g){
  if(g.w<.001) return c; vec2 v=p-g.xy, b=abs(v); float t=g.z, d=length(v), e=max(b.x,b.y), mated=max(0.,g.w-1.), k=min(1.,g.w);
  if(mated>0.&&uStyle2.x>2.5&&uStyle2.x<3.5){ // blaze: the room goes dark and the king stands in red light
    float in_=smoothstep(0.,1.1,t), air=1.+.10*sin(t*2.1)*gone(3.5,5.,t); c=on(c,vec3(.05,.006,.014),smoothstep(.55,3.4,d)*.76*in_*mated); c=on(c,RED,bell(d/2.3)*.34*in_*air*mated*(1.-within(.5,e))); }
  else if(mated>0.&&uStyle2.x>.5) c=on(c,vec3(.015,.015,.03),(uStyle2.x<1.5?smoothstep(.55,3.6,d)*.60:(1.-within(.5,e))*.42)*smoothstep(0.,.9,t)*mated); if(mated>0.&&uStyle2.x>.5&&uStyle2.x<1.5) c=on(c,vec3(1.,.96,.90),bell(d/1.35)*.13*smoothstep(.1,1.1,t)*mated);
  if(uStyle.w<.5) return c;
  k*=uForce.w*smoothstep(0.,.32,t)*(1.+.28*swell(.36,1.15,t));
  if(uStyle.w>3.5){ float sq=within(.5,e); c=on(c,RED,((1.-sq)*bell(d/1.0)*.42*mix(1.,.65,dark(p))+sq*.74)*k); return on(c,vec3(1.,.62,.66),sq*bell((.5-e)/max(.020,px*1.1))*.72*k); }
  if(uStyle.w<1.5){ c=on(c,RED,bell(d/1.25)*.30*mix(1.,.65,dark(p))*k); return on(c,mix(RED,vec3(1.,.55,.5),.40*bell(d/.34)),bell(d/.60)*.84*k); }
  if(uStyle.w<2.5) return pane(c,p,g.xy,RED,1.04*k);
  c=on(c,RED,(1.-within(.5,e))*bell(length(max(b-.5,0.))/.26)*.44*mix(1.,.65,dark(p))*k); c=on(c,RED,within(.5,e)*(.12+.80*bell((.5-e)/.085))*k); return on(c,vec3(1.,.66,.66),within(.5,e)*bell((.5-e)/max(.018,px*1.1))*.75*k); }

// ---- whose turn it is
vec4 edge(vec4 c,float e,float x,float lit,float low){
  if(lit<.001) return c; vec3 k=mix(mix(uK,vec3(1.),.15),RED,low); lit*=uMore.z*smoothstep(0.,.8,x)*smoothstep(0.,.8,uN-x);
  return uStyle2.y<1.5?on(on(c,k,lit*(bell(e/.15)*.30+bell(e/.42)*.10)*(1.+low)),mix(k,vec3(1.),.25),lit*within(.040,e)*.95):on(c,k,lit*(.26*bell(e/.50)+.34*bell(e/.13))); }

void main(){ px=uN/uRes.x; vec2 p=gl_FragCoord.xy*px; p.y=uRes.y*px-p.y;
  vec2 at=p; float open=0., lean=0., was=0.; if(uOut.x>.001){ L=uLast2; F=uFrom2; at=tilt(at,uTiles*uOut.x); open=was=gap; lean=slope; } // the move before settles while the new one starts
  L=uLast; F=uFrom; at=tilt(at,uTiles); open=max(open,gap); lean+=slope;
  vec4 c=ground(at), c0=c; c.rgb=lift(c.rgb*(1.+min(0.,lean)*1.1),vec3(1.),max(0.,lean)*.55*c.a);
  if(uOut.x>.001){ K=uK2; L=uLast2; F=uFrom2; c=trail(c,p,uOut.x); c=landing(c,p,uOut.x,uOut.y); }
  L=uLast; F=uFrom; K=uOut.x>.001?uK2:uK1; c=reach(c,p); K=uK1; c=trail(c,p,1.); c=landing(c,p,1.,uOut.z);
  if(open>.001) c=on(c,mix(was>gap?uK2:uK1,vec3(1.),.50),open*.92);
  K=uK2; c=check(c,p,uKing2); c=beam(c,p,uKing2,uBeam2); K=uK1; c=check(c,p,uKing); c=beam(c,p,uKing,uBeam); c=beam(c,p,uKing,uBeamB);
  if(uStyle2.y>.5){ c=edge(c,p.y,p.x,uTurn.x,uTurn.z); c=edge(c,uRes.y*px-p.y,p.x,uTurn.y,uTurn.w); }
  c.rgb+=(hash(gl_FragCoord.xy)-.5)/220.*step(.002,dot(abs(c-c0),vec4(1.))); // a grain too fine to see, so soft light has no steps
  gl_FragColor=c; }
`;
  // A board is two flat colours and nothing else. `clear` leaves even those to chess.com's own picture.
  const GROUND = { flat: 'vec4 ground(vec2 p){ return vec4(mix(uA,uB,dark(p)),1.); }', clear: 'vec4 ground(vec2 p){ return vec4(0.); }' };

  const LIVELY = 1250; // how long a move is felt, in ms
  const REST = 2.8; // seconds until the light around a held piece is all there
  const YIELD = 200; // how long what's no longer true takes to go: the move before, a check that was answered, the other side's turn
  const STYLES = { trail: ['off', 'glide', 'thread', 'line', 'path', 'blur', 'ember'], land: ['off', 'glow', 'shadow', 'square', 'flare'], check: ['off', 'glow', 'square', 'frame', 'beam'], mate: ['off', 'spotlight', 'dim', 'blaze', 'fall'], turn: ['off', 'line', 'glow'] };
  const PLAIN = { c: ['#d5dae1', '#6f7884'], light: '#5cc8ff', fx: {} };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  /** How long a move is felt with these effects, in ms before `speed`: a lamp takes its time to go out. */
  const feltFor = (fx, mate = false) => (mate && ['blaze', 'fall'].includes(fx?.mate) ? 5500 : fx?.land === 'flare' || fx?.reach === 'dots' ? 2300 : fx?.light === 'follow' ? 2000 : fx?.trail === 'ember' || fx?.check === 'beam' || fx?.tiles === 'tilt' ? 1900 : LIVELY);
  // Each piece's own light, when the effects are coloured by piece.
  const TONES = { p: '#8ec8ff', n: '#8a78ff', b: '#e060ff', r: '#ff8a3c', q: '#ff4aa2', k: '#4fe3b8' };
  const NONE = [0, 0, 0, 0], NO_ROWS = new Float32Array(8);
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
        gl.attachShader(p, make(gl.FRAGMENT_SHADER, HEAD + GROUND[id]));
        gl.bindAttribLocation(p, 0, 'a');
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
        programs[id] = { p, ...Object.fromEntries(['uA', 'uB', 'uK', 'uK1', 'uK2', 'uBeam', 'uBeamB', 'uBeam2', 'uDots', 'uReach', 'uN', 'uLast', 'uFrom', 'uLast2', 'uFrom2', 'uOut', 'uKing', 'uKing2', 'uTurn', 'uRes', 'uStyle', 'uStyle2', 'uForce', 'uMarks', 'uMore', 'uTiles', 'uWay'].map((n) => [n, gl.getUniformLocation(p, n)])) };
      }
      gl.useProgram(programs[id].p);
      return programs[id];
    };
    return {
      gl,
      /** Ages in seconds; what each part holds is beside its uniform above, all zeros for none. `n` is how many squares fit across. */
      draw(id, w, h, look, { last = NONE, from = NONE, last2 = NONE, from2 = NONE, out = [0, 0, 0], king = NONE, king2 = NONE, turn = NONE, n = 8, tone = null, tone2 = null, beam = NONE, beamB = NONE, beam2 = NONE, dots = NONE, rows = NO_ROWS, pace = SITE } = {}) {
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        const u = use(id), fx = look.fx;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(u.uRes, w, h);
        gl.uniform1f(u.uN, n);
        gl.uniform3fv(u.uA, rgb(look.c[0]));
        gl.uniform3fv(u.uB, rgb(look.c[1]));
        gl.uniform3fv(u.uK, rgb(fx?.color || look.light));
        gl.uniform3fv(u.uK1, rgb(tone || fx?.color || look.light));
        gl.uniform3fv(u.uK2, rgb(tone2 || fx?.color || look.light));
        gl.uniform4f(u.uBeam, ...beam);
        gl.uniform4f(u.uBeamB, ...beamB);
        gl.uniform4f(u.uBeam2, ...beam2);
        gl.uniform4f(u.uDots, ...dots);
        gl.uniform1fv(u.uReach, rows);
        gl.uniform4f(u.uLast, ...last);
        gl.uniform4f(u.uFrom, ...from);
        gl.uniform4f(u.uLast2, ...last2);
        gl.uniform4f(u.uFrom2, ...from2);
        gl.uniform3f(u.uOut, ...out);
        gl.uniform4f(u.uKing, ...king);
        gl.uniform4f(u.uKing2, ...king2);
        gl.uniform4f(u.uTurn, ...turn);
        gl.uniform4f(u.uStyle, style(fx, 'trail'), style(fx, 'land'), 0, style(fx, 'check'));
        gl.uniform2f(u.uStyle2, style(fx, 'mate'), style(fx, 'turn'));
        gl.uniform4f(u.uForce, much(fx, 'trailAmt'), much(fx, 'landAmt'), much(fx, 'captureAmt'), much(fx, 'checkAmt'));
        gl.uniform3f(u.uMore, much(fx, 'width'), much(fx, 'stay'), much(fx, 'turnAmt'));
        gl.uniform1f(u.uTiles, fx?.tiles === 'tilt' ? much(fx, 'tilesAmt') : 0);
        gl.uniform2f(u.uWay, pace.way, pace.own);
        gl.uniform1f(u.uMarks, fx?.squares === 'frame' ? 1 : 0); // the arrow stops short of them
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
    };
  }

  // ---------------------------------------------------------------- made of the pieces' own pictures

  const pictures = new Map(); // piece pictures by address, so the first capture has them ready
  function picture(src) {
    if (!src) return null;
    if (!pictures.has(src)) {
      const i = new Image();
      i.crossOrigin = 'anonymous'; // or the light over the board may not read it
      i.onerror = () => { const plain = new Image(); plain.src = src; pictures.set(src, plain); };
      i.src = src;
      pictures.set(src, i);
    }
    const i = pictures.get(src);
    return i.complete && i.naturalWidth ? i : null;
  }
  const { SOLID, AIR, times, DOWN, PUT, hung, scaleAt, overLasts, STANDS, FALLS, gathered, glows } = globalThis.RookMotion;
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const softer = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * t * (t * (6 * t - 15) + 10); };
  // How a piece goes: chess.com's own slide, which sets off and arrives gently, or one that Rook flies, which is off at once.
  const SITE = { way: .18, own: 0 };
  const reached = (u, { way, own }) => way * (own ? 1 - Math.cbrt(1 - u) : Math.acos(1 - 2 * u) / Math.PI); // when it got there, in seconds
  const passed = (t, u, pace = SITE) => t - reached(u, pace); // `since` in the shader

  // Black pieces have to stand out on every board: on nearly black squares they stay halfway between those and the light ones,
  // on middling squares they're darker, and the plain set takes a breath of the board's own colour. It's only ever their
  // colour, because nothing may move them.
  const LINED = /\/(classic|alpha|cases|condal|book|modern|icy_sea)\//; // sets whose black is pure black with white lines in it
  /** Lightness (0 to 1), hue and chroma of #rrggbb, in OKLCH. */
  function shadeOf(hex) {
    const [r, g, b] = rgb(hex).map((v) => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4));
    const [l, m, s] = [.41222 * r + .53633 * g + .05145 * b, .2119 * r + .6807 * g + .1074 * b, .0883 * r + .28172 * g + .62998 * b].map(Math.cbrt);
    const a = 1.978 * l - 2.42859 * m + .45059 * s, c = .0259 * l + .78277 * m - .80868 * s;
    return [.21045 * l + .79362 * m - .00407 * s, (Math.atan2(c, a) * 180 / Math.PI + 360) % 360, Math.hypot(a, c)];
  }
  /** The CSS filter for black pieces on a board with these dark squares, or ''. `src`: a picture from the set in use. */
  function inkOf(dark, src = '') {
    const [l, h, c] = shadeOf(dark), low = night(dark);
    if (l > .55 || /\/newspaper\//.test(src ?? '')) return '';
    if (LINED.test(src ?? '')) return low ? 'contrast(.6) brightness(1.55)' : '';
    const tint = !src || /\/neo\//.test(src);
    if (!low) return tint ? `grayscale(1) brightness(.80) contrast(1.06)${h > 100 && h < 330 && c > .02 ? ` sepia(.12) hue-rotate(${Math.round(h - 68)}deg)` : ''}` : 'brightness(.80) contrast(1.06)'; // never brown, whatever the board
    return tint ? `grayscale(1) brightness(1.06) sepia(.32) hue-rotate(${c < .02 ? 182 : Math.round(h - 83)}deg)` : // on a board without a colour: cool graphite
      'brightness(1.08)';
  }
  /** Squares so dark that black pieces are lightened on them. */
  const night = (dark) => shadeOf(dark)[0] < .4;
  const inkedMen = new Map(), inkedLast = new WeakMap(); // by picture and ink | what each picture became last, because every frame asks
  /** A piece's picture as it shows on a board with these dark squares. */
  function inkedOn(img, dark) {
    const had = inkedLast.get(img);
    if (had?.dark === dark) return had.pic;
    const pic = inkedAs(img, dark);
    inkedLast.set(img, { dark, pic });
    return pic;
  }
  function inkedAs(img, dark) {
    const ink = /\/b[kqrbnp]\.\w+$/.test(img.src) && inkOf(dark, img.src);
    if (!ink) return img;
    const key = `${img.src}#${ink}`;
    if (!inkedMen.has(key)) {
      const c = document.createElement('canvas'), ctx = c.getContext('2d');
      const n = c.width = c.height = c.naturalWidth = c.naturalHeight = Math.min(768, Math.max(256, img.naturalWidth || 0));
      c.src = key;
      ctx.filter = ink;
      ctx.drawImage(img, 0, 0, n, n);
      if (inkedMen.size > 60) inkedMen.clear(); // colours you try out by hand
      inkedMen.set(key, c);
    }
    return inkedMen.get(key);
  }

  let soft = []; // the last few pieces that were softened
  /** A piece out of focus, in a picture 1.4 squares wide. */
  function softened(img, s) {
    const had = soft.find((f) => f.img === img && f.s === s);
    if (had) return had.canvas;
    const canvas = document.createElement('canvas'), pad = s * .2;
    canvas.width = canvas.height = Math.ceil(s * 1.4);
    const ctx = canvas.getContext('2d');
    ctx.filter = `blur(${s * .07}px)`;
    ctx.drawImage(img, pad, pad, s, s);
    soft = [{ img, s, canvas }, ...soft.slice(0, 5)];
    return canvas;
  }

  /** Blur: the piece smeared along its way, like a photo of something quick. */
  function smear(ctx, { from, x, y, t, s, k, stay, img, pace }) {
    const pic = softened(img, s), dx = x - from[0], dy = y - from[1], n = Math.min(80, Math.ceil(Math.hypot(dx, dy) / .09));
    for (let i = 0; i < n; i++) {
      const u = i / n, ago = passed(t, u, pace);
      const a = smooth(-.01, .04, ago) * (1 - smooth(0, (.16 + .34 * u) * (.6 + .4 * stay), ago)) * (.12 + .88 * u) * .13 * k;
      if (a < .002) continue;
      ctx.globalAlpha = Math.min(1, a);
      ctx.drawImage(pic, (from[0] + dx * u - .7) * s, (from[1] + dy * u - .7) * s, s * 1.4, s * 1.4);
    }
    ctx.globalAlpha = 1;
  }

  /** A captured piece, `t` seconds after the other one got there: it goes back a little and is gone. */
  function fades(ctx, { x, y, t, s, k, img, first }) {
    const q = t / (.30 * Math.sqrt(k)), size = s * (1 - .16 * smooth(0, 1, q));
    ctx.globalAlpha = first * (1 - smooth(0, 1, q));
    if (q < 1) ctx.drawImage(img, x * s - size / 2, y * s - size / 2, size, size);
    ctx.globalAlpha = 1;
  }

  /** The kind of a piece by its picture's name, .../wn.png. */
  const kindOf = (src) => /[wb]([kqrbnp])\.\w+$/.exec(src ?? '')?.[1];

  // ---------------------------------------------------------------- the camera
  // A pose: the point it looks at (from the middle of the board, 1 is its width), the tilt around both axes and in the plane, the zoom.
  const LEVEL = [0, 0, 0, 0, 0, 1];
  const CAMERA = { push: { tilt: 8, zoom: .050 }, lean: { tilt: 8.5, zoom: 0 } };
  function poseFor(x, y, n, rows, kind, k) {
    const { tilt, zoom } = CAMERA[kind], dx = x / n * 2 - 1, dy = y / rows * 2 - 1;
    return [dx / 2, dy / 2, tilt * k * (dy + .16), -tilt * k * dx, // the far side leans away, so the board stays inside its frame
      -.7 * k * dx, 1 + zoom * k];
  }
  const poseCss = ([px, py, rx, ry, rz, z], w, h) => `translate(${(px * w).toFixed(2)}px, ${(py * h).toFixed(2)}px) perspective(${Math.round(w * 2.1)}px) rotateX(${rx.toFixed(3)}deg) rotateY(${ry.toFixed(3)}deg) rotateZ(${rz.toFixed(3)}deg) scale(${z.toFixed(4)}) translate(${(-px * w).toFixed(2)}px, ${(-py * h).toFixed(2)}px)`;

  // ---------------------------------------------------------------- who looks at what
  // `men` is a Map of 'x,y' (columns and rows from the top left, from 0) to a piece such as 'wn'.

  const LINES = { r: [[1, 0], [-1, 0], [0, 1], [0, -1]], b: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
  LINES.q = LINES.k = [...LINES.r, ...LINES.b];
  const LEAPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  /** The squares a piece on x, y covers. `whiteUp`: White plays up the screen. */
  function sees(man, x, y, men, whiteUp = true) {
    const inside = ([a, b]) => a >= 0 && a < 8 && b >= 0 && b < 8, kind = man[1];
    if (kind === 'n') return LEAPS.map(([a, b]) => [x + a, y + b]).filter(inside);
    if (kind === 'p') { const up = (man[0] === 'w') === whiteUp ? -1 : 1; return [[x - 1, y + up], [x + 1, y + up]].filter(inside); }
    const out = [];
    for (const [a, b] of LINES[kind]) for (let i = 1; i < (kind === 'k' ? 2 : 8); i++) {
      const to = [x + a * i, y + b * i];
      if (!inside(to)) break;
      out.push(to);
      if (men.has(String(to))) break;
    }
    return out;
  }
  /** The pieces that give check to a king on x, y: { x, y, leap }, in the middle of their squares. */
  function checkers(x, y, men, whiteUp = true) {
    const king = men.get(`${x},${y}`), out = [];
    if (king) for (const [at, man] of men) {
      const [a, b] = at.split(',').map(Number);
      if (man[0] !== king[0] && sees(man, a, b, men, whiteUp).some(([c, d]) => c === x && d === y)) out.push({ x: a + .5, y: b + .5, leap: man[1] === 'n' });
    }
    return out.slice(0, 2);
  }
  /** The same squares as one number per row, a bit for each. */
  function rowsOf(squares) { const rows = new Float32Array(8); for (const [x, y] of squares ?? []) rows[y] += 2 ** x; return rows; }

  // ---------------------------------------------------------------- a board in a page

  const LONG_AGO = -1e6;

  /**
   * A board that fills `host`. `look` is { c: [light, dark], light, fx }. Squares are x, y from the top-left corner,
   * `n` of them across.
   */
  function mount(host, id, { motion = true, look = PLAIN, n = 8, clock: own = null, sharp = 1 } = {}) {
    const clock = own ?? (() => performance.now()); // a film brings its own time, and may ask for a sharper picture
    const canvas = document.createElement('canvas');
    canvas.className = 'rk-board';
    canvas.setAttribute('aria-hidden', 'true');
    const r = renderer(canvas, id === 'clear');
    if (!r) return null;
    let raf = 0, visible = true, dead = false, moving = motion, until = 0;
    let last = null, before = null, king = null, freed = null; // the last move and the one it replaced | a king in check and one that no longer is
    let asked = '', turn = [0, 0, 0, 0], turned = { from: turn, at: LONG_AGO };
    let sheet = null, inked = false; // the 2D layer, made when first needed, and whether anything is on it
    let up = [], fell = null, cam = null, held = false, later = null; // the piece that's drawn in the air, unseen itself | a king that falls over, drawn too | the camera's move | the mouse is down, and what waits for it
    let grip = null; // the piece you hold: where, since when, and when it was let go
    let over = null, refused = false, stand = [], moves = 0; // the light over the board, and that this PC can't draw it | the men it falls on | how many moves there were, so no two break alike
    let pressed = -1e6, cut = false; // when you last pressed, and whether that took something out of the air
    let fine = 1, pace_ = [], drawn = 0, heavy = false; // how sharp that light is drawn: less on a PC that can't keep up, and then what you hold stays chess.com's own
    const speed = () => look.fx?.speed ?? 1;
    const age = (at, now) => (at === null || now < at ? -1 : (now - at) / 1000 * speed());
    const face = (src) => { const i = picture(src); return i && id !== 'clear' ? inkedOn(i, look.c[1]) : i; };
    const paceOf = (m) => (m?.fly?.slid ? { way: times(m.fly).way, own: m.fly.kind === 'glide' ? 0 : 1 } : SITE);
    const left = (at, now) => 1 - smooth(0, YIELD, now - at);
    const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
    const turnAt = (now) => mix(turned.from, turn, smooth(0, YIELD, now - turned.at));
    const toneOf = (m) => (look.fx?.tone === 'piece' && TONES[m?.man?.[1]]) || null;
    /** The last move's squares are chess.com's own; they take the light of the piece from here. */
    const toned = () => { const c = toneOf(last); if (c) host.style.setProperty('--rk-tone', c); else host.style.removeProperty('--rk-tone'); };
    const beamOf = (k, i = 0) => { const a = k?.by?.[i]; return a ? [a.x, a.y, a.leap ? 2 : 1, 1] : NONE; };
    /** Squares in reach: the last move's from a moment after it landed, and until then what's left of the one before. */
    const reachAt = (now) => {
      if (look.fx?.reach !== 'dots') return {};
      const old = before?.reach ? left(before.end, now) : 0;
      if (old > 0) return { dots: [old, age(before.hit, now), before.x, before.y], rows: before.reach };
      return last?.reach && last.hit !== null ? { dots: [1, age(last.hit, now) - (last.wait ?? 0), last.x, last.y], rows: last.reach } : {};
    };

    // How big the board is. Asking while a frame is drawn makes the browser work out the whole page's layout there and then, so it's kept.
    let wide = 0, high = 0;
    const measure = () => { wide = host.clientWidth; high = host.clientHeight; };
    measure();
    const place = (m, now) => (m ? [m.x, m.y, age(m.at, now), 1] : NONE);
    const origin = (m, now) => (m ? [...(m.from ?? [0, 0]), age(m.hit, now), m.from ? 1 : 0] : NONE);
    function paint(now) {
      const w = Math.min(1800 * sharp, Math.round(wide * devicePixelRatio)), h = Math.round(w * (high / wide));
      if (!w || !h) return;
      if (before && left(before.end, now) <= 0) before = null;
      if (freed && left(freed.end, now) <= 0) freed = null;
      const seen = reachAt(now);
      r.draw(id, w, h, over ? { ...look, fx: { ...look.fx, ...under(look.fx) } } : look, {
        n, tone: toneOf(last), tone2: toneOf(before), beam: beamOf(king), beamB: beamOf(king, 1), beam2: beamOf(freed), dots: seen.dots, rows: seen.rows,
        last: place(last, now), from: origin(last, now), last2: place(before, now), from2: origin(before, now),
        out: [before ? left(before.end, now) : 0, before?.took ? 1 : 0, last?.took ? 1 : 0],
        king: king ? [king.x, king.y, age(king.at, now), king.mate ? 2 : 1] : NONE,
        king2: freed ? [freed.x, freed.y, age(freed.at, now), left(freed.end, now) * (freed.mate ? 2 : 1)] : NONE,
        turn: turnAt(now), pace: paceOf(last),
      });
      pictured(now, w, h);
      lighten(now, w, h);
    }
    /** What the light over the board does isn't drawn once more under the pieces. */
    const under = (fx) => ({ ...(fx.trail === 'ember' && { trail: 'off' }), ...(fx.check === 'beam' && { check: 'off' }), ...(['blaze', 'fall'].includes(fx.mate) && { mate: 'off' }), ...(fx.light === 'follow' && fx.land === 'glow' && { landAmt: fx.landAmt * .5 }) });
    function newSheet() {
      const c = document.createElement('canvas');
      c.className = 'rk-over';
      c.setAttribute('aria-hidden', 'true');
      canvas.after(c);
      return c;
    }
    const holds = () => ['gather', 'glow'].includes(look.fx?.hold), carries = () => look.fx?.carry === 'tilt' && !heavy;
    const gripped = (now) => (!grip ? 0 : gathered(age(grip.at, grip.end ?? now)));
    const shines = () => look.fx && (look.fx.light === 'follow' || look.fx.trail === 'ember' || SOLID.includes(look.fx.capture) || look.fx.check === 'beam' || ['blaze', 'fall'].includes(look.fx.mate) || look.fx.depth === 'solid' || AIR[look.fx.fly] || holds() || carries());
    /** The layer over the pieces, a square wider than the board on every side so that what breaks can leave it. Null when no effect asks for it, or until it's there: `make` is for when nothing is happening. */
    function layer(make = false) {
      if (over?.lost) { over.destroy(); over = null; }
      if (!shines() || refused) { over?.destroy(); over = null; return null; }
      if (!over && make) { over = globalThis.RookLight?.mount(host, { fine: sharp > 1.3 ? 2 : sharp > 1 ? 1.5 : 1 }) ?? null; refused = !over; solid(); }
      try { return over?.ready ? over : null; } catch (err) { console.warn('Rook light:', err.message); refused = true; over.destroy(); over = null; solid(); return null; } // a card that can't do it: the board is fine without
    }
    /** What it shows now. */
    function lighten(now, w, h) {
      const on = layer();
      if (!on) { aloft(); lies(null); return; } // `ready` paints once it is
      const s = w / n, fx = look.fx, W = Math.round(w + 2 * s), H = Math.round(h + 2 * s), share = Math.min(1, 1700 * sharp / W) * fine;
      const inset = `${(-100 * s / h).toFixed(4)}% ${(-100 / n).toFixed(4)}%`;
      if (on.canvas.style.inset !== inset) { on.canvas.style.inset = inset; on.canvas.style.width = `${(100 * W / w).toFixed(4)}%`; on.canvas.style.height = `${(100 * H / h).toFixed(4)}%`; }
      const tone = (c) => glows(c || '#ffffff', fx.tone === 'piece' ? .86 : fx.color ? .86 : .6);
      const acts = [last, before].filter((m) => m && m.at !== LONG_AGO).map((m) => {
        const hit = m.hit === null ? -1 : age(m.hit, now), by = m.man?.[1] ?? kindOf(m.src) ?? 'p', [X, Y] = m.took?.at ?? [m.x, m.y], breaks = m.took && SOLID.includes(fx.capture) && !m.whole, pic = m === last && (m.fly || breaks) ? face(!m.fly && m.becomes ? m.becomes : m.src) : null, also = m === last && m.fly?.also;
        return { ...m, ...m.fly, set: age(m.at, now), hit, stays: m === before ? left(m.end, now) : 1, img: pic, img2: m.fly && m.becomes ? face(m.becomes) : null, also: also && { ...also, img: face(also.src) }, color: tone(toneOf(m) || fx.color || look.light), took: m.took && !m.whole && { img: face(m.took.src), x: X, y: Y, by, kind: kindOf(m.took.src) } };
      });
      const a = acts[0]?.at === last?.at && last?.fly ? acts[0] : null, lands = a?.slid ? times(a).lands : 0, held = carried(now, on);
      const flown = a?.img && (a.slid ? a.hit < DOWN : a.held && a.set < PUT) || (a?.img2 && a.set < overLasts(a) + DOWN); // from then on chess.com's own piece stands there under Rook's, which goes over into it
      aloft(flown && last.fly.el, flown && last.fly.also?.el, held && grip.end === null && grip.el);
      const down = king?.falls && king.at !== null && age(king.at, now) > king.stands ? king : null;
      lies(down?.falls ?? null);
      const men = [];
      for (const m of stand) {
        if (down && m.x === down.x && m.y === down.y) continue;
        if (!m.img || m.dark !== look.c[1]) { m.img = face(m.src); m.kind = kindOf(m.src); m.dark = look.c[1]; } // the same in every frame
        const { img } = m, moved = last && last.at !== LONG_AGO && m.x === last.x && m.y === last.y;
        if (img) men.push({ img, x: m.x, y: m.y, kind: m.kind, on: moved ? (flown ? 0 : a?.slid ? 1 : last.hit === null ? 0 : smooth(0, .14, age(last.hit, now))) : smooth(0, 160, now - m.at), ...(moved && a?.slid && { tall: smooth(lands - .10, lands + .08, a.set) }) }); // its shadow is there as it comes down
      }
      if (a?.slid && a.from && a.img && a.set < .12) men.push({ img: a.img, x: a.from[0], y: a.from[1], kind: kindOf(last.src), on: 0, tall: 1 - smooth(0, .12, a.set) }); // and goes with it where it was
      if (last?.took && last.hit !== LONG_AGO && (!last.there || now < last.hit)) { const [X, Y] = last.took.at ?? [last.x, last.y], img = face(last.took.src); if (img) men.push({ img, x: X, y: Y, kind: kindOf(last.took.src), on: 1 }); } // a captured piece stands there until the other one is down
      const { lively, ...scene } = globalThis.RookMotion.scene({
        moves: acts, fx,
        kings: [king, freed].filter((g) => g && g.at !== null).map((g) => ({ ...g, age: age(g.at, now), stays: g === freed ? left(g.end, now) : 1, img: g === down ? face(stand.find((m) => m.x === g.x && m.y === g.y)?.src) : null })),
        grip: grip && { x: grip.x, y: grip.y, age: age(grip.at, grip.end ?? now), stays: grip.end === null ? 1 : left(grip.end, now), color: tone(toneOf({ man: grip.man }) || fx.color || look.light) },
      });
      if (held) { scene.solids.push(held); scene.relief = Math.max(scene.relief, .8 * lively); }
      on.draw({ ...scene, w: w * share, h: h * share, size: [n, n * h / w], squares: look.c.map(rgb), men, time: Math.min(now, clock()) / 1000 % 600 });
    }
    /** chess.com's own pieces can't be seen while Rook draws them in the air; they're there, and can be picked up. */
    function aloft(...els) {
      const now = els.filter(Boolean);
      if (now.length === up.length && now.every((e, i) => e === up[i])) return;
      for (const e of up) if (!now.includes(e)) e.removeAttribute('data-rk-air');
      for (const e of now) e.setAttribute('data-rk-air', '');
      up = now;
    }
    /** The king that lies on the board is Rook's drawing too. */
    function lies(el) {
      if (el === fell) return;
      fell?.removeAttribute('data-rk-air');
      fell = el;
      fell?.setAttribute('data-rk-air', '');
    }
    /**
     * The piece in your hand as a solid. It hangs from the pointer, stays behind when you move and swings back, and is where chess.com
     * has its own in that same frame. Nothing until its form is known, so picking one up never waits for that.
     */
    function carried(now, on) {
      if (!grip?.el || !carries()) return null;
      const img = face(grip.src);
      if (!img || (!grip.up && now - grip.at < 45)) return null;
      const h = grip.up ??= { x: grip.x, y: grip.y, v: [0, 0], lean: [0, 0], w: [0, 0], at: now, since: now };
      const dt = Math.min(.05, Math.max(0, now - h.at) / 1000);
      if (dt > 0) {
        const to = [grip.x - h.x, grip.y - h.y].map((d) => d / Math.max(dt, .004));
        for (const i of [0, 1]) {
          h.v[i] += (to[i] - h.v[i]) * (1 - Math.exp(-dt * 26));
          const goal = Math.max(-.62, Math.min(.62, h.v[i] * .050 * (look.fx.carryAmt ?? 1)));
          for (let k = 0; k < 4; k++) { h.w[i] += ((goal - h.lean[i]) * 260 - h.w[i] * 21) * dt / 4; h.lean[i] += h.w[i] * dt / 4; }
        }
      }
      if (now - h.at > 1000) h.lean = h.w = [0, 0]; // the still frame after the last one
      Object.assign(h, { x: grip.x, y: grip.y, at: now });
      const rise = smooth(0, 150, now - h.since), pose = { at: [grip.x, grip.y, .24 * rise], turn: hung(h.lean), scale: scaleAt(.24 * rise) };
      h.z = .24 * rise;
      return { img, flies: true, moments: Array(6).fill(pose), fade: grip.end === null ? 1 : 1 - smooth(0, 90, now - grip.end), round: rise, z: 10 };
    }
    /** The camera goes to the move and comes back. The browser plays it, so it's smooth whatever the page is doing. */
    function lookAt(x, y, rise, k) {
      const kind = look.fx?.camera;
      if (!CAMERA[kind] || !moving || !visible) return;
      if (held) { later = { x, y, rise, k, at: clock() }; return; }
      const now = clock(), w = host.clientWidth, h = host.clientHeight, v = speed(), from = cam ? poseAt(now) : null, to = poseFor(x, y, n, n * h / w, kind, k * (look.fx.cameraAmt ?? 1));
      cam?.anim.cancel();
      cam = { from: from ?? [to[0], to[1], 0, 0, 0, 1], to, at: now, rise, v };
      const ms = (rise + 1.0) * 1000 / v, steps = 44, mine = cam;
      cam.anim = host.animate(Array.from({ length: steps + 1 }, (_, i) => ({ transform: i === steps ? 'none' : poseCss(poseAt(now + ms * i / steps), w, h) })), { duration: ms });
      cam.anim.onfinish = () => { if (cam === mine) cam = null; };
    }
    function poseAt(now) {
      const t = (now - cam.at) / 1000 * cam.v, p = mix(cam.from, cam.to, softer(-.04, cam.rise + .06, t));
      return mix(p, [p[0], p[1], ...LEVEL.slice(2)], softer(cam.rise + .08, cam.rise + 1.0, t));
    }
    /** Whether you press somewhere else while a piece that has landed goes flat: that can go on. */
    function elsewhere(e) {
      const t = e && last.hit !== null ? age(last.hit, clock()) : -1;
      if (t < DOWN || t > 1) return false;
      const b = host.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * n, y = (e.clientY - b.top) / b.width * n;
      return Math.abs(x - last.x) > .5 || Math.abs(y - last.y) > .5;
    }
    /** Everything flat and in its place, now: before the page hears of a press, so what's picked up is under the pointer. */
    function settle(e = null) {
      cam?.anim.cancel();
      cam = later = null;
      aloft();
      if (last?.took && last.at !== LONG_AGO && !last.whole) { last.whole = true; cut = true; } // what broke is gone with it
      if (last?.fly && !elsewhere(e)) { last.fly = null; cut = true; if (last.hit !== null && last.hit > clock()) last.hit = clock(); if (e) show(1); else if (!raf) paint(clock()); } // drawn with the next frame, and after the page has heard of the press
    }
    const press = (e) => { held = true; pressed = performance.now(); settle(e); };
    const release = () => { held = false; if (grip?.follows) api.drop(); const c = later; later = null; if (c && clock() - c.at < 500) lookAt(c.x, c.y, c.rise, c.k); };
    /** What you hold is under the pointer, and so is its light. */
    const drag = (e) => {
      if (!grip?.follows || grip.end !== null) return;
      const { left: l, top: t, width: w, height: h } = grip.box ??= host.getBoundingClientRect(), rows = n * h / w;
      grip.x = Math.min(n, Math.max(0, (e.clientX - l) / w * n));
      grip.y = Math.min(rows, Math.max(0, (e.clientY - t) / h * rows));
      show(grip.el ? 500 : 1); // until it hangs still again
    };
    addEventListener('pointerdown', press, true);
    addEventListener('pointermove', drag, { capture: true, passive: true });
    for (const e of ['pointerup', 'pointercancel']) addEventListener(e, release, true);
    /** What the stylesheet needs for pieces with a thickness, and for one you hold. */
    function solid() {
      host.toggleAttribute('data-rk-depth', look.fx?.depth === 'solid' && !over); // the light gives them their thickness
      host.toggleAttribute('data-rk-hand', Boolean(AIR[look.fx?.fly]?.drop));
      host.style.setProperty('--rk-u', `${(host.clientWidth / n / 100).toFixed(3)}px`);
    }
    const smeared = () => look.fx?.trail === 'blur';
    let readying = 0;
    /** The forms of the pieces, one at a time while nothing happens, so no move ever waits for them. */
    function ready() {
      if (dead) return;
      const on = !raf && layer(true), missing = (srcs) => srcs.map(face).find((i) => i && !on.knows(i)), next = on && (missing(stand.map((m) => m.src)) ?? (on.full ? null : missing([...pictures.keys()]))); // what stands here first; the rest only while there's room, or two sets would push each other out for ever
      if (raf || (!on && over)) { readying = requestIdleCallback(ready, { timeout: 1500 }); return; } // a move is being drawn: that goes first
      if (!on) return;
      if (next) { on.know(next); readying = requestIdleCallback(ready); return; }
      if (!on.warm && visible && host.clientWidth && pictures.size) { on.rehearse(); paint(clock()); }
    }
    /** The first blur takes the graphics card some 50 ms to prepare. Done while nothing happens, no move ever waits for it. */
    function prepare() {
      cancelIdleCallback(readying);
      if (shines()) readying = requestIdleCallback(ready, { timeout: 1500 });
      if (sheet || (!smeared() && look.fx?.capture !== 'fade')) return;
      requestIdleCallback(() => {
        if (dead || sheet || !host.clientWidth) return;
        sheet = newSheet();
        sheet.width = canvas.width; sheet.height = canvas.height;
        const ctx = sheet.getContext('2d'), dot = document.createElement('canvas'), s = canvas.width / n;
        dot.width = dot.height = 8;
        dot.getContext('2d').fillRect(0, 0, 8, 8);
        ctx.globalAlpha = .004;
        ctx.filter = 'blur(2px)';
        ctx.drawImage(dot, 0, 0, s, s);
        ctx.filter = 'none';
        inked = true;
        if (!raf) paint(clock()); // wipes it
      }, { timeout: 1500 });
    }
    /** What's made of the pieces' pictures. All of it is under the pieces, so none ever covers one. */
    function pictured(now, w, h) {
      const smears = smeared(), leave = look.fx?.capture === 'fade' || (refused && SOLID.includes(look.fx?.capture)) ? fades : null, s = w / n;
      const moves = [before, last].filter((m) => m && Math.min(age(m.at, now), age(m.hit, now)) < 1.3 && ((smears && m.from && m.src) || (leave && m.took) || (m.fly && m.there && m.took)));
      if (grip && grip.end !== null && now - grip.end >= YIELD) grip = null;
      if (!moves.length && !inked) return;
      sheet ??= newSheet();
      if (sheet.width !== w || sheet.height !== h) { sheet.width = w; sheet.height = h; }
      const ctx = sheet.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      inked = moves.length > 0;
      for (const m of moves) {
        const stays = m === before ? left(m.end, now) : 1, t = age(m.hit, now);
        const its = smears && m.from && face(m.src), pace = paceOf(m), pic = face(m.took?.src), taken = leave && t >= 0 && pic; // chess.com shows a captured piece until the other one is there
        if (its) smear(ctx, { from: m.from, x: m.x, y: m.y, t: age(m.at, now), s, k: (look.fx.trailAmt ?? 1) * stays, stay: look.fx.stay ?? 0, img: its, pace });
        if (pic && m.there && t < 0) { const [X, Y] = m.took.at ?? [m.x, m.y]; ctx.globalAlpha = stays; ctx.drawImage(pic, (X - .5) * s, (Y - .5) * s, s, s); ctx.globalAlpha = 1; } // chess.com took it away, but the piece that takes it is still in the air
        if (!taken) continue;
        const [X, Y] = m.took.at ?? [m.x, m.y];
        leave(ctx, { x: X, y: Y, t, s, k: look.fx.captureAmt ?? 1, img: taken, first: stays });
      }
    }
    function arrived(now) {
      last.there = true;
      last.hit = last.fly?.slid ? Math.max(now, last.at + times(last.fly).lands * 1000 / speed()) : now; // a piece in the air lands a moment later
      last.wait = before ? Math.max(0, before.end + YIELD - now) / 1000 : 0; // until what's left of the move before is gone
      if (king?.at === null) king.at = last.hit;
    }
    /**
     * Whether this frame is worth drawing. Right after a press the page has the processor to itself, unless something has to go from the
     * board at once. And light that only fades is as smooth at half the frames of a fast screen.
     */
    function due(stamp, now) {
      if (stamp - pressed < 45 && !(last && last.at >= pressed)) return cut; // unless you made a move with it
      return stamp - drawn > 10.5 || grip?.up || cam || (last && (last.hit === null || now - last.hit < 180 / speed())) || (king && now - (king.at ?? now) < 300);
    }
    function frame(stamp) {
      raf = 0;
      if (dead) return;
      const now = own ? clock() : stamp;
      if (!own && drawn && !due(stamp, now)) { raf = requestAnimationFrame(frame); return; }
      if (last && last.hit === null && now - last.at > 450) arrived(now); // nobody said when it arrived
      const on = visible && (now < until || (grip && (grip.end === null ? now - grip.at < REST * 1000 / speed() : now - grip.end < YIELD)));
      if (over && drawn && stamp - drawn < 200 && stamp - pressed > 250) pace_.push(stamp - drawn);
      drawn = on ? stamp : 0; cut = false;
      if (pace_.length > 40) { const slow = pace_.sort((a, b) => a - b)[20]; pace_ = []; if (slow > 20) { if (fine > .5) fine *= .75; else if (grip?.up) { heavy = true; grip.up = null; } } } // under 50 frames a second: a softer light, and it moves well again
      paint(on ? now : now + 1e6); // the frame after the last lively one is the still one
      if (on) raf = requestAnimationFrame(frame);
    }
    const still = () => { settle(); until = 0; before = freed = grip = null; turned.at = LONG_AGO; if (last) last.at = last.hit = LONG_AGO; if (king) king.at = LONG_AGO; };
    /** Draw once, or for `ms` more. `after`: from the next frame but one, so that the piece you just picked up has its own. */
    const show = (ms, after = false) => {
      if (ms && moving && visible) { until = Math.max(until, clock() + ms); raf ||= requestAnimationFrame(after ? () => { raf = requestAnimationFrame(frame); } : frame); }
      else if (!raf) paint(clock());
    };
    const felt = () => feltFor(look.fx, king?.mate) / speed() + (last?.hit === null ? 450 : Math.max(0, (last?.hit ?? 0) - clock()));
    const size = new ResizeObserver(() => { measure(); solid(); paint(clock()); }); // before paint, so a resize never shows a stretched board
    size.observe(host);
    canvas.addEventListener('webglcontextlost', () => api.destroy());

    const api = {
      id, canvas, host,
      /** Whether the light over the board is there and warmed up. */
      lit: () => Boolean(over?.warm),
      /**
       * A piece went `from` one square (if known) to x, y. `still` shows the result without the movement. `took` is the piece
       * it captured, { src, at }, with its square if that's another one, and `src` its own picture, and `becomes` what a pawn turns into as it lands. With `sliding` the landing waits for hit(). `man` is the piece ('wn'),
       * and `reach` the squares it covers from there, when they may be shown. `el` is its element, which is out of sight while
       * Rook draws the piece in the air, `also` the rook that castles with it, { el, src, from, x, y, man }, and `lasts` how many seconds that takes in a film.
       */
      land(x, y, { still: quiet = false, from = null, took = null, src = null, becomes = null, sliding = false, man = null, reach = null, el = null, also = null, lasts = 0 } = {}) {
        const lively = !quiet && moving && visible, now = clock(), other = grip?.follows && grip.end === null; // you still hold one: this is the other side's move
        const charge = other ? 1 : 1 + .45 * gripped(now); // held for a while, it lands with more light
        const hand = !other && !sliding && grip?.up && (grip.end === null || now - grip.end < 60) ? { lean: grip.up.lean, z: grip.up.z, off: [grip.x - x, grip.y - y] } : null;
        if (!other) api.drop();
        if (hand) grip.el = grip.up = null; // from here it's a piece that lands
        before = lively && last ? { ...last, hit: last.hit ?? now + 1e6, end: now } : null;
        last = { x, y, from, took, src, becomes, man, charge, reach: reach && rowsOf(reach), seed: (moves += 1) * 7.3, at: lively ? now : LONG_AGO, hit: !lively ? LONG_AGO : sliding ? null : now };
        aloft();
        const kind = AIR[look.fx?.fly]?.drop || look.fx?.fly === 'glide' ? look.fx.fly : hand || (becomes && carries()) ? 'lift' : look.fx?.fly;
        if (lively && AIR[kind] && el && src && (sliding ? from : kind !== 'slide') && layer()?.know(face(src))) last.fly = { kind, el, slid: sliding, k: look.fx.flyAmt ?? 1, lasts, held: hand, also: sliding && also?.el && layer().know(face(also.src)) ? also : null, len: from ? Math.hypot(x - from[0], y - from[1]) : 0 };
        if (lively) lookAt(x, y, sliding ? (last.fly ? times(last.fly).lands : .20) : .13, took ? 1.25 : 1); else settle();
        if (!lively) until = 0;
        picture(src);
        if (becomes) { if (!face(becomes)) last.fly = null; else if (last.fly) layer()?.know(face(becomes)); } // it only turns over when what it turns into can be shown
        toned();
        show(lively && felt());
      },
      /** You picked up a piece on x, y: `man` is which, `el` and `src` its element and picture. With `follows` it and its light stay with the pointer until you let go. */
      hold(x, y, { man = null, follows = false, el = null, src = null } = {}) {
        if (!(holds() || (carries() && el)) || !moving || !visible) return;
        const now = clock();
        grip = { x, y, man, follows, box: null, at: now, end: null, el: carries() ? el : null, src };
        show(1, true);
      },
      /** Every piece that stands on the board, but not one that's being dragged: { man, src, x, y }. The light falls on them. */
      men(list) {
        const now = clock(), key = (m) => `${m.src} ${m.x} ${m.y}`, had = new Map(stand.map((m) => [key(m), m])), lively = moving && visible && stand.length > 0;
        let came = false;
        stand = list.map((m) => { const was = had.get(key(m)); if (was) return was; came = true; return { ...m, at: lively ? now + 210 : LONG_AGO }; }); // a piece that's on its way is lit once it's there
        for (const m of stand) picture(m.src);
        if (over || shines()) show(lively && came ? 420 : 0);
      },
      /** What's held is here now: for a preview, where no pointer holds it. */
      to(x, y) { if (grip && grip.end === null) { grip.x = x; grip.y = y; show(500); } },
      /** It was put down, or put back. */
      drop() { if (grip && grip.end === null) { grip.end = clock(); show(1); } },
      /** The piece that was sliding is there. */
      hit() { if (last?.hit === null) { arrived(clock()); show(felt()); } },
      /** No last move, or nobody can say which. */
      clear() { if (last) { last = before = null; toned(); show(0); } },
      /** The square of a king in check, or null, and the pieces that give it (from checkers). A king that's mated `falls`, when that's its element and the effects say so, and `stands` for a moment before. */
      check(sq, mate = false, again = false, by = null, { falls = null, stands = STANDS } = {}) {
        if (!again && (sq?.[0] ?? null) === (king?.x ?? null) && (sq?.[1] ?? null) === (king?.y ?? null) && mate === (king?.mate ?? false)) return;
        const lively = moving && visible, now = clock();
        freed = king && lively ? { ...king, end: now } : null;
        king = sq ? { x: sq[0], y: sq[1], mate, by, falls: ['blaze', 'fall'].includes(look.fx?.mate) || look.fx?.film ? falls : null, stands, seed: (moves += 1) * 5.1, at: !lively ? LONG_AGO : last?.hit === null ? null : Math.max(now, last?.hit ?? now) } : null; // it's check once the piece is there
        show(sq ? felt() : freed ? YIELD : 0);
      },
      /** Whose turn it is: 'top', 'bottom' or null; `low` when that side is short of time. */
      turn(side, low = false) {
        const top = side === 'top' ? 1 : 0, bottom = side === 'bottom' ? 1 : 0, next = [top, bottom, top && low ? 1 : 0, bottom && low ? 1 : 0];
        if (String(next) === asked) return;
        asked = String(next);
        const now = clock(), from = turnAt(now);
        // the edge that goes out keeps its colour while it does
        turned = { from: next.map((v, i) => (i > 1 && !from[i - 2] ? v : from[i])), at: moving && visible ? now : LONG_AGO };
        turn = next.map((v, i) => (i > 1 && !next[i - 2] ? turned.from[i] : v));
        show(YIELD);
      },
      /** Keep drawing for `ms`: something the light depends on is changing. */
      wake(ms) { show(ms); },
      /** Draw it this instant: for a board that is about to be seen for the first time. */
      now() { if (!dead) paint(clock()); },
      setVisible(v) { visible = v; if (!v) still(); show(0); },
      setLook(l) { look = l; if (!holds() && !carries()) grip = null; if (king && !['blaze', 'fall'].includes(look.fx?.mate) && !look.fx?.film) king.falls = null; solid(); if (!AIR[look.fx?.fly] || !CAMERA[look.fx?.camera]) settle(); toned(); show(0); prepare(); },
      setMotion(m) { if (m === moving) return; moving = m; if (!m) still(); show(0); },
      destroy() {
        if (dead) return;
        dead = true;
        cancelAnimationFrame(raf);
        cancelIdleCallback(readying);
        grip = null;
        settle();
        lies(null);
        removeEventListener('pointerdown', press, true);
        removeEventListener('pointermove', drag, true);
        for (const e of ['pointerup', 'pointercancel']) removeEventListener(e, release, true);
        size.disconnect();
        for (const e of [canvas, sheet]) e?.remove();
        over?.destroy();
        for (const p of ['--rk-tone', '--rk-u']) host.style.removeProperty(p);
        for (const a of ['data-rk-depth', 'data-rk-hand']) host.removeAttribute(a);
        r.gl.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
    host.prepend(canvas);
    solid();
    paint(clock());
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
    shared.draw(id, w * 2, w * 2, look, { last: [4.5, 2.5, age ?? 99, 1], from: [2.5, 4.5, age ?? 99, 1] });
    canvas.getContext('2d').drawImage(shared.gl.canvas, w / 2, w / 2, w, h, 0, 0, w, h);
  }

  /** The GLSL of a board's squares, for the 3D stage: `vec3 shade(vec2 p)` in the colours uA and uB, and what it needs. */
  const surface = () => `${TOOLS}vec3 shade(vec2 p){ return mix(uA,uB,dark(p)); }`;

  globalThis.RookBoards = { ids: Object.keys(GROUND), LIVELY, feltFor, TONES, mount, sample, sees, checkers, inkOf, night, warm: picture, surface };
})();
