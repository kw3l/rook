// Boards and their effects, drawn around chess.com's pieces. The pieces, their positions and dragging stay chess.com's
// own. WebGL underneath the pieces (the board's surface, the last move's trail, the landing, a king in check, whose turn
// it is) and 2D for what's made of a piece's own picture: its blur, and a captured one that leaves. The Cinema styles add
// a layer over the pieces for what floats: sparks and a flash, which may leave the board and are gone within two seconds. Living boards have a
// surface of their own that moves; `flat` is any plain board and `clear` draws only the effects, over chess.com's own
// picture. Everything shown is already there to see on the board. It moves for about a second after a move and then
// draws nothing at all until the next one. Effects are light, shadow and the board's own squares, and always fade in and
// out: also when the next move comes early. The styles and strengths are in effects.js.
// Runs as a session preload and as a plain script in Rook's own window (the Look panel and reviews).
(() => {
  // p: 0..uN across and down from the top-left square, which is always a light one.
  const HEAD = `precision highp float;
uniform vec2 uRes; uniform float uN;
uniform vec3 uA, uB, uC, uK, uK1, uK2; // the last two are for the last move and the one before, when each piece has its own
// light square, dark square, the board's own light, the colour of the effects
uniform vec4 uLast, uFrom; // the last move: x, y, age, 1 | from: x, y, seconds since the piece arrived, known
uniform vec4 uLast2, uFrom2; uniform vec3 uOut; // the move before, while it makes way | how much is left of it, its capture, this move's capture
uniform vec4 uKing, uKing2; // a king in check: x, y, age, 1 in check, 2 mated | one that no longer is, its 4th from 1 (or 2) to 0
uniform vec4 uTurn; // how lit the top and bottom edge are | and how much of that is red, for a side short of time
uniform vec4 uBeam, uBeamB, uBeam2; // who gives check: x, y, 1 along a line or 2 by a leap | a second one | the one that no longer does
uniform vec4 uDots; uniform float uReach[8]; // squares in reach: how much, seconds, from where | a row of bits each
uniform vec4 uStyle, uForce; uniform vec2 uStyle2; // trail, landing, capture, check: which one, and how strong | mate, turn
uniform vec4 uMore; // how much of its surface a board shows | width of the trail | how much of it stays | strength of the turn
uniform vec3 uLamp; // where a board's own light is: it glides after the game | 1 when there's a move to follow
uniform float uAmt, uHue, uMarks; // the board's own movement | how far its colours drift | 1 when the last move's squares are outlined
float amt, px; vec3 K; vec4 L, F; // the movement being drawn | one pixel, in squares | the move being drawn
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
    c=on(c,K,much*bell(r/(w*mix(.05,.15,u)))*.30*stay*k);
    return on(c,mix(K,vec3(1.),.42*bell(r/(h*.62))),much*left*bell(r/h)*.74*k); }
  if(uStyle.x<2.5){ // thread: one fine line, thin at both ends
    float left=mix(min(1.,stay*.5),1.,gone(.10,.55+.35*u,t)), hw=.034*w*pow(max(0.,sin(3.14159*pow(u,1.5))),.6);
    float in_=step(0.,s)*step(s,len)*here*left; c=on(c,K,in_*bell(o/(.13*w))*.20*smoothstep(0.,.25,u)*k);
    return on(c,mix(K,vec3(1.),.15),in_*(1.-smoothstep(hw-px,hw+px,o))*smoothstep(0.,.04,hw)*step(px*.4,hw)*.95*k); }
  if(uStyle.x<3.5){ // arrow: clear of the piece, with a solid point
    float left=mix(min(1.,stay*.7),1.,gone(.45,1.1,L.z)), far=len-mix(.34,.5/max(abs(n.x),abs(n.y))+.05,uMarks), e=min(len*ease(L.z/.30),far), x=e-s, size=.30*w*smoothstep(.1,.8,e);
    float shaft=within(.045*w*smoothstep(.1,.9,s),o)*step(.1,s)*step(size*.9,x), tip=within(0.,max(o-x*.58,x-size));
    return on(c,K,max(shaft,tip)*left*.88*k); }
  if(uStyle.x<4.5){ // path: the board's own squares light up one after another; a knight takes its two and one
    vec2 m=abs(d), g=sign(d), r=floor(p)+.5-a; float i=-1.;
    if(abs(abs(m.x-m.y)-1.)<.1&&abs(m.x+m.y-3.)<.1){ vec2 l=m.x>m.y?vec2(g.x,0.):vec2(0.,g.y); for(int j=0;j<3;j++) if(length(r-l*float(j))<.1) i=float(j)/3.; if(length(r-d)<.1) i=1.; }
    else { float z=dot(r,n); if(length(r-n*z)<.1&&z>-.1&&z<len+.1) i=z/len; }
    if(i<-.01) return c;
    float ti=since(i); return on(c,K,(smoothstep(-.03,.09,ti)*gone(.05,.80,ti)*mix(.30,.62,i)+smoothstep(0.,.3,ti)*stay*.16)*k); }
  if(uStyle.x>5.5){ // embers: warm light left on the board, under the blur and the sparks
    float left=gone(.02,.45+.40*u,t); return on(c,mix(K,vec3(1.),.25*bell(o/.12)*u),here*left*mix(.10,1.,u)*bell(length(vec2(o,max(max(0.,s-len),-s)))/(w*mix(.20,.42,u)))*.62*k); }
  return c; } // blur is made of the piece itself, outside this shader

// ---- the piece sets down
vec4 landing(vec4 c,vec2 p,float k,float took){
  float t=F.z; if(L.w<.5||t<0.||t>2.3) return c;
  vec2 v=p-L.xy, b=abs(v); float d=length(v), e=max(b.x,b.y);
  if(uStyle.y>3.5){ // flare: the square floods with light, spills over its neighbours and cools slowly
    float hit=swell(.07,.55,t), warm=smoothstep(0.,.10,t)*gone(.35,2.1,t), f=uForce.y*k, sq=within(.5,e);
    c=on(c,K,(1.-sq)*(bell(d/mix(1.05,1.55,ease(t/.7)))*(.62*hit+.30*warm)+bell(d/2.6)*.16*hit)*mix(1.,.62,dark(p))*f);
    c=on(c,mix(K,vec3(1.),.30*hit),sq*(.80*warm+.18*hit)*f);
    return on(c,mix(K,vec3(1.),.62),sq*bell((.5-e)/max(.020,px*1.1))*(.35*hit+.70*warm)*f); }
  if(t>1.1) return c;
  if(took>.5&&uStyle.z>2.5&&uStyle.z<3.5) c=on(c,mix(K,vec3(1.),.45),bell(d/mix(.50,1.02,ease(t/.8)))*swell(.09,.85,t)*.92*uForce.z*k);
  k*=uForce.y;
  if(uStyle.y<.5) return c;
  if(uStyle.y<1.5) return on(c,mix(K,vec3(1.),.35),bell(d/mix(.44,.70,ease(t/.8)))*swell(.10,.85,t)*.80*k);
  if(uStyle.y<2.5) return on(c,vec3(.02,.03,.06),bell(length(vec2(v.x,(v.y-.30)*2.1))/mix(.66,.40,ease(t/.40)))*swell(.12,.85,t)*.62*k); // its shadow gathers under its foot
  return on(c,mix(K,vec3(1.),.35),within(.5,max(b.x,b.y))*swell(.07,.80,t)*.62*k); }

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
  if(mated>0.&&uStyle2.x>2.5){ // blaze: the room goes dark and the king stands in red light
    float in_=smoothstep(0.,1.1,t), air=1.+.10*sin(t*2.1)*gone(3.5,5.,t); c=on(c,vec3(.05,.006,.014),smoothstep(.55,3.4,d)*.76*in_*mated); c=on(c,RED,bell(d/2.3)*.34*in_*air*mated*(1.-within(.5,e))); }
  else if(mated>0.&&uStyle2.x>.5) c=on(c,vec3(.015,.015,.03),(uStyle2.x<1.5?smoothstep(.55,3.6,d)*.60:(1.-within(.5,e))*.42)*smoothstep(0.,.9,t)*mated);
  if(uStyle.w<.5) return c;
  k*=uForce.w*smoothstep(0.,.32,t)*(1.+.28*swell(.36,1.15,t));
  if(uStyle.w>3.5){ float sq=within(.5,e); c=on(c,RED,((1.-sq)*bell(d/1.0)*.42*mix(1.,.65,dark(p))+sq*.74)*k); return on(c,vec3(1.,.62,.66),sq*bell((.5-e)/max(.020,px*1.1))*.72*k); }
  if(uStyle.w<1.5) return on(c,RED,bell(d/.70)*.80*k);
  if(uStyle.w<2.5) return on(c,RED,within(.5,e)*(.42+.34*smoothstep(.1,.72,d))*k);
  return on(c,RED,within(.5,e)*(.10+.84*bell((.5-e)/.085))*k); }

// ---- whose turn it is
vec4 edge(vec4 c,float e,float x,float lit,float low){
  if(lit<.001) return c; vec3 k=mix(mix(uK,vec3(1.),.15),RED,low); lit*=uMore.w*smoothstep(0.,.8,x)*smoothstep(0.,.8,uN-x);
  return uStyle2.y<1.5?on(c,k,lit*max(within(.042,e)*.95,bell(e/.16)*.24*(1.+low))):on(c,k,lit*(.46*bell(e/.52)+.22*bell(e/.14))); }

void main(){ px=uN/uRes.x; vec2 p=gl_FragCoord.xy*px; p.y=uRes.y*px-p.y;
  vec4 c=ground(p), c0=c;
  if(uOut.x>.001){ K=uK2; L=uLast2; F=uFrom2; c=trail(c,p,uOut.x); c=landing(c,p,uOut.x,uOut.y); }
  K=uK1; L=uLast; F=uFrom; c=reach(c,p); c=trail(c,p,1.); c=landing(c,p,1.,uOut.z);
  K=uK2; c=check(c,p,uKing2); c=beam(c,p,uKing2,uBeam2); K=uK1; c=check(c,p,uKing); c=beam(c,p,uKing,uBeam); c=beam(c,p,uKing,uBeamB);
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
    // A dark stage with one lamp over the game: what's far from the last move steps back.
    noir: `vec3 shade(vec2 p){ vec3 c=mix(uA,uB,dark(p)); float d=distance(p,uLamp.xy), l=exp(-d*d*.040), hot=amt*L.w*swell(.20,1.6,L.z); return c*mix(.60,1.10+.06*hot,l)+vec3(.012,.008,.020)*l; }`,
  };

  const LIVELY = 1250; // how long a move is felt, in ms
  const YIELD = 200; // how long what's no longer true takes to go: the move before, a check that was answered, the other side's turn
  const STYLES = { trail: ['off', 'glide', 'thread', 'line', 'path', 'blur', 'ember'], land: ['off', 'glow', 'shadow', 'square', 'flare'], capture: ['off', 'fade', 'dust', 'glow', 'burst'], check: ['off', 'glow', 'square', 'frame', 'beam'], mate: ['off', 'spotlight', 'dim', 'blaze'], turn: ['off', 'line', 'glow'] };
  const PLAIN = { c: ['#d5dae1', '#6f7884'], light: '#5cc8ff', fx: {} };
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  /** How long a move is felt with these effects, in ms before `speed`: sparks take their time to cool. */
  const feltFor = (fx, mate = false) => (mate && fx?.mate === 'blaze' ? 5200 : fx?.land === 'flare' || fx?.reach === 'dots' ? 2300 : ['ember', 'burst'].some((v) => v === fx?.trail || v === fx?.capture) || fx?.check === 'beam' ? 1900 : LIVELY);
  // Each piece's own light, when the effects are coloured by piece.
  const TONES = { p: '#ffc14d', n: '#8f7dff', b: '#ff55c3', r: '#ff6a3d', q: '#ff3f86', k: '#8fe04a' };
  const NONE = [0, 0, 0, 0], HOME = [3.2, 2.4], NO_ROWS = new Float32Array(8); // where a board's lamp is before the first move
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
        programs[id] = { p, ...Object.fromEntries(['uA', 'uB', 'uC', 'uK', 'uK1', 'uK2', 'uBeam', 'uBeamB', 'uBeam2', 'uDots', 'uReach', 'uN', 'uLast', 'uFrom', 'uLast2', 'uFrom2', 'uOut', 'uKing', 'uKing2', 'uTurn', 'uLamp', 'uRes', 'uStyle', 'uStyle2', 'uForce', 'uAmt', 'uHue', 'uMarks', 'uMore'].map((n) => [n, gl.getUniformLocation(p, n)])) };
      }
      gl.useProgram(programs[id].p);
      return programs[id];
    };
    return {
      gl,
      /** Ages in seconds; what each part holds is beside its uniform above, all zeros for none. `n` is how many squares fit across. */
      draw(id, w, h, look, { last = NONE, from = NONE, last2 = NONE, from2 = NONE, out = [0, 0, 0], king = NONE, king2 = NONE, turn = NONE, lamp = [...HOME, 0], n = 8, tone = null, tone2 = null, beam = NONE, beamB = NONE, beam2 = NONE, dots = NONE, rows = NO_ROWS } = {}) {
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        const u = use(id), fx = look.fx;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(u.uRes, w, h);
        gl.uniform1f(u.uN, n);
        gl.uniform3fv(u.uA, rgb(look.c[0]));
        gl.uniform3fv(u.uB, rgb(look.c[1]));
        gl.uniform3fv(u.uC, rgb(look.light));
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

  LEAVING.burst = LEAVING.fade; // the rest of it are sparks

  // ---------------------------------------------------------------- over the pieces: a flash and sparks
  // Everything here is a function of the time since the move, so it plays the same however many frames there are.

  const dots = new Map();
  /** A round light: white in the middle, then its colour, then nothing. */
  function light(color, core = .16) {
    const key = color + core;
    if (dots.has(key)) return dots.get(key);
    const c = document.createElement('canvas'), ctx = c.getContext('2d'), [r, g, b] = rgb(color).map((v) => Math.round(v * 255));
    c.width = c.height = 128;
    const fall = ctx.createRadialGradient(64, 64, 0, 64, 64, 64), at = (a, w) => `rgba(${[r, g, b].map((v) => Math.round(v + (255 - v) * w)).join()},${a})`;
    for (const [stop, a, w] of [[0, 1, 1], [core, .95, .75], [core * 1.7, .55, .15], [.5, .16, 0], [.75, .04, 0], [1, 0, 0]]) fall.addColorStop(Math.min(1, stop), at(a, w));
    ctx.fillStyle = fall;
    ctx.fillRect(0, 0, 128, 128);
    if (dots.size > 40) dots.clear();
    dots.set(key, c);
    return c;
  }
  const chance = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
  function speck(ctx, pic, x, y, w, h, a) { if (a > .004) { ctx.globalAlpha = Math.min(1, a); ctx.drawImage(pic, x - w / 2, y - h / 2, w, h); } }

  /** Sparks that leave a square and rise. `dir` throws them that way first; `along` lets them go on the way a piece went. */
  function sparks(ctx, { x, y, t, s, k, color, seed, count, dir = null, along = null, spread = .92, up = 1, last = 1 }) {
    const pic = light(color, .24), hot = light(color, .34);
    for (let i = 0; i < count; i++) {
      const r = (j) => chance(seed + i, j), life = (.55 + .95 * r(1) * r(2)) * last;
      let px = x + (r(3) - .5) * spread, py = y + (r(4) - .5) * spread, born = .22 * r(5) ** 2, u = 1;
      if (along) { u = r(3); px = along[0] + (x - along[0]) * u + (r(4) - .5) * .5; py = along[1] + (y - along[1]) * u + (r(6) - .5) * .5; born = .24 * (1 - Math.cbrt(1 - u)) + .05 * r(5); }
      const q = (t - born) / life;
      if (q <= 0 || q >= 1) continue;
      const slow = (1 - Math.exp(-3.2 * q)) / .96, out = along ? .12 : .30 + .55 * r(7);
      const vx = (px - x) * out * 1.5 + (dir ? dir[0] * (.5 + 1.3 * r(8)) + dir[1] * (r(9) - .5) * 1.5 : (r(8) - .5) * .35);
      const vy = (along ? 0 : (py - y) * out) - (.30 + .95 * r(9)) * up * (dir ? .45 : 1) + (dir ? dir[1] * (.5 + 1.3 * r(8)) + dir[0] * (r(9) - .5) * 1.5 : 0);
      const X = (px + vx * slow + .035 * Math.sin(t * 5 + i)) * s, Y = (py + vy * slow) * s;
      const big = r(10) ** 4, size = s * (.13 + .27 * big) * (1 - .45 * q) * Math.sqrt(k);
      const a = smooth(0, .10, q) * (1 - smooth(.50, 1, q)) * (.80 + .20 * Math.sin(t * 17 + i * 2.4)) * k;
      speck(ctx, big > .35 ? hot : pic, X, Y, size, size, a);
      if (big > .35 && r(11) > .5) { speck(ctx, hot, X, Y, size * 1.9, size * .13, a * .8); speck(ctx, hot, X, Y, size * .13, size * 1.9, a * .8); } // a few twinkle
    }
  }
  /** The moment a piece lands: a flash that's gone in a third of a second, and a thin streak of it across the lens. */
  function flash(ctx, { x, y, t, s, k, color, strong = 1 }) {
    const a = smooth(0, .055, t) * (1 - smooth(.055, .42, t)), pic = light(color, .24);
    if (a < .004) return;
    speck(ctx, pic, x * s, y * s, s * (1.9 + .9 * smooth(0, .4, t)) * strong, s * (1.9 + .9 * smooth(0, .4, t)) * strong, a * .62 * k);
    speck(ctx, pic, x * s, y * s, s * 4.6 * (.55 + .45 * smooth(0, .2, t)) * strong, s * .15, a * .9 * k);
  }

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
    let sky = null, starry = false, moves = 0; // the same for the layer over the pieces | how many moves there were, so no two throw the same sparks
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

    const toneOf = (m) => (look.fx?.tone === 'piece' && TONES[m?.man?.[1]]) || null;
    /** The last move's squares are chess.com's own; they take the light of the piece from here. */
    const toned = () => { const c = toneOf(last); if (c) host.style.setProperty('--rk-tone', c); else host.style.removeProperty('--rk-tone'); };
    const beamOf = (k, i = 0) => { const a = k?.by?.[i]; return a ? [a.x, a.y, a.leap ? 2 : 1, 1] : NONE; };
    /** Squares in reach: the last move's from a moment after it landed, and until then what's left of the one before. */
    const reachAt = (now) => {
      if (look.fx?.reach !== 'dots') return {};
      const old = before?.reach ? left(before.end, now) : 0;
      if (old > 0) return { dots: [old, age(before.hit, now), before.x, before.y], rows: before.reach, tone: toneOf(before) };
      return last?.reach && last.hit !== null ? { dots: [1, age(last.hit, now) - (last.wait ?? 0), last.x, last.y], rows: last.reach } : {};
    };

    const place = (m, now) => (m ? [m.x, m.y, age(m.at, now), 1] : NONE);
    const origin = (m, now) => (m ? [...(m.from ?? [0, 0]), age(m.hit, now), m.from ? 1 : 0] : NONE);
    function paint(now) {
      const w = Math.min(1800, Math.round(host.clientWidth * devicePixelRatio)), h = Math.round(w * (host.clientHeight / host.clientWidth));
      if (!w || !h) return;
      if (before && left(before.end, now) <= 0) before = null;
      if (freed && left(freed.end, now) <= 0) freed = null;
      const seen = reachAt(now);
      r.draw(id, w, h, look, {
        n, tone: toneOf(last), tone2: toneOf(before), beam: beamOf(king), beamB: beamOf(king, 1), beam2: beamOf(freed), dots: seen.dots, rows: seen.rows,
        last: place(last, now), from: origin(last, now), last2: place(before, now), from2: origin(before, now),
        out: [before ? left(before.end, now) : 0, before?.took ? 1 : 0, last?.took ? 1 : 0],
        king: king ? [king.x, king.y, age(king.at, now), king.mate ? 2 : 1] : NONE,
        king2: freed ? [freed.x, freed.y, age(freed.at, now), left(freed.end, now) * (freed.mate ? 2 : 1)] : NONE,
        turn: turnAt(now), lamp: lampAt(now),
      });
      pictured(now, w, h);
      floating(now, w, h);
    }
    function newSheet(name = 'rk-over') {
      const c = document.createElement('canvas');
      c.className = name;
      c.setAttribute('aria-hidden', 'true');
      if (name === 'rk-over') canvas.after(c); else host.append(c);
      return c;
    }
    const cinema = () => look.fx && (look.fx.trail === 'ember' || look.fx.land === 'flare' || look.fx.capture === 'burst' || look.fx.check === 'beam' || look.fx.mate === 'blaze');
    /** The layer over the pieces is a square wider than the board on every side, so sparks can leave it. */
    function floating(now, w, h) {
      if (!cinema() && !sky) return;
      const s = w / n, fx = look.fx ?? {}, items = [];
      for (const m of [before, last]) {
        if (!m || m.at === LONG_AGO) continue;
        const stays = m === before ? left(m.end, now) : 1, t = age(m.hit, now), color = toneOf(m) || fx.color || look.light;
        const d = m.from ? [m.x - m.from[0], m.y - m.from[1]] : [0, -1], len = Math.hypot(...d) || 1, at = { x: m.x, y: m.y, s, color, seed: m.seed };
        if (fx.trail === 'ember' && m.from && age(m.at, now) < 1.9) items.push([sparks, { ...at, t: age(m.at, now), k: fx.trailAmt * stays, along: m.from, count: Math.min(40, Math.round(7 * len)), up: .35, last: .8 }]);
        if (t < 0 || m.hit === null || t > 2.1) continue;
        if (fx.land === 'flare') items.push([flash, { ...at, t, k: fx.landAmt * stays, strong: m.took ? 1.15 : 1 }], [sparks, { ...at, t, k: fx.landAmt * stays, count: 46, last: 1.3 }]);
        if (fx.capture === 'burst' && m.took) items.push([flash, { ...at, t, k: fx.captureAmt * stays * .8, strong: 1.3 }], [sparks, { ...at, t, k: fx.captureAmt * stays, count: 54, dir: [d[0] / len, d[1] / len], spread: .7, seed: m.seed + 91, last: 1.15 }]);
      }
      for (const g of [freed, king]) {
        if (!g || g.at === LONG_AGO || (fx.check !== 'beam' && !(g.mate && fx.mate === 'blaze'))) continue;
        const stays = g === freed ? left(g.end, now) : 1, t = age(g.at, now), at = { x: g.x, y: g.y, s, color: '#ff3048', seed: g.seed, k: (fx.checkAmt ?? 1) * stays };
        if (fx.check === 'beam') items.push([sparks, { ...at, t: t - .18, count: 26 }]);
        if (g.mate && fx.mate === 'blaze') for (let i = 0; i < 6; i++) items.push([sparks, { ...at, t: t - .25 - i * .55, count: 24, seed: g.seed + 40 * (i + 1), spread: 1.5, up: 1.7, last: 1.25 }]);
      }
      if (!items.length && !starry) return;
      sky ??= newSheet('rk-sky');
      const W = Math.round(w + 2 * s), H = Math.round(h + 2 * s), edge = `${(-100 / n).toFixed(4)}%`, tall = `${(-100 * s / h).toFixed(4)}%`;
      if (sky.width !== W || sky.height !== H) { sky.width = W; sky.height = H; sky.style.inset = `${tall} ${edge}`; sky.style.width = `${(100 * W / w).toFixed(4)}%`; sky.style.height = `${(100 * H / h).toFixed(4)}%`; }
      const ctx = sky.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.setTransform(1, 0, 0, 1, s, s);
      starry = items.length > 0;
      for (const [draw, how] of items) draw(ctx, how);
      ctx.globalAlpha = 1;
    }
    const smeared = () => ['blur', 'ember'].includes(look.fx?.trail);
    /** The first blur takes the graphics card some 50 ms to prepare. Done while nothing happens, no move ever waits for it. */
    function prepare() {
      if (cinema()) for (const c of [...(look.fx.tone === 'piece' ? Object.values(TONES) : [look.fx.color || look.light]), '#ff3048']) for (const core of [.16, .24, .34]) light(c, core);
      if (sheet || (!smeared() && !LEAVING[look.fx?.capture])) return;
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
      const smears = smeared(), leave = LEAVING[look.fx?.capture], s = w / n;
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
        if (its) smear(ctx, { from: m.from, x: m.x, y: m.y, t: age(m.at, now), s, k: (look.fx.trailAmt ?? 1) * stays * (look.fx.trail === 'ember' ? .6 : 1), stay: look.fx.stay ?? 0, img: its });
        if (!taken) continue;
        const d = m.from ? [m.x - m.from[0], m.y - m.from[1]] : [0, -1], l = Math.hypot(...d) || 1;
        leave(ctx, { x: m.x, y: m.y, t, s, k: look.fx.captureAmt ?? 1, img: taken, dir: [d[0] / l, d[1] / l], first: stays });
      }
    }
    function arrived(now) {
      last.hit = now;
      last.wait = before ? Math.max(0, before.end + YIELD - now) / 1000 : 0; // until what's left of the move before is gone
      if (king?.at === null) king.at = now;
    }
    function frame(now) {
      raf = 0;
      if (dead) return;
      if (last && last.hit === null && now - last.at > 450) arrived(now); // nobody said when it arrived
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
    const felt = () => feltFor(look.fx, king?.mate) / speed() + (last?.hit === null ? 450 : 0);
    const size = new ResizeObserver(() => paint(performance.now())); // before paint, so a resize never shows a stretched board
    size.observe(host);
    canvas.addEventListener('webglcontextlost', () => api.destroy());

    const api = {
      id, canvas, host,
      /**
       * A piece went `from` one square (if known) to x, y. `still` shows the result without the movement. `took` is the piece
       * it captured, { src }, and `src` its own picture. With `sliding` the landing waits for hit(). `man` is the piece ('wn'),
       * and `reach` the squares it covers from there, when they may be shown.
       */
      land(x, y, { still: quiet = false, from = null, took = null, src = null, sliding = false, man = null, reach = null } = {}) {
        const lively = !quiet && moving && visible, now = performance.now();
        before = lively && last ? { ...last, hit: last.hit ?? now + 1e6, end: now } : null;
        last = { x, y, from, took, src, man, reach: reach && rowsOf(reach), seed: (moves += 1) * 7.3, at: lively ? now : LONG_AGO, hit: !lively ? LONG_AGO : sliding ? null : now };
        if (!lively) until = 0;
        picture(src);
        toned();
        follow(lively);
        show(lively && felt());
      },
      /** The piece that was sliding is there. */
      hit() { if (last?.hit === null) { arrived(performance.now()); show(felt()); } },
      /** No last move, or nobody can say which. */
      clear() { if (last) { last = before = null; toned(); follow(false); show(0); } },
      /** The square of a king in check, or null, and the pieces that give it (from checkers). */
      check(sq, mate = false, again = false, by = null) {
        if (!again && (sq?.[0] ?? null) === (king?.x ?? null) && (sq?.[1] ?? null) === (king?.y ?? null) && mate === (king?.mate ?? false)) return;
        const lively = moving && visible, now = performance.now();
        freed = king && lively ? { ...king, end: now } : null;
        king = sq ? { x: sq[0], y: sq[1], mate, by, seed: (moves += 1) * 5.1, at: !lively ? LONG_AGO : last?.hit === null ? null : now } : null; // it's check once the piece is there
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
      setLook(l) { look = l; toned(); follow(false); show(0); prepare(); },
      setMotion(m) { if (m === moving) return; moving = m; if (!m) still(); show(0); },
      destroy() {
        if (dead) return;
        dead = true;
        cancelAnimationFrame(raf);
        size.disconnect();
        for (const e of [canvas, sheet, sky]) e?.remove();
        host.style.removeProperty('--rk-tone');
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

  globalThis.RookBoards = { ids: [...Object.keys(SHADERS), ...Object.keys(GROUND)], LIVELY, feltFor, TONES, mount, sample, sees, checkers, warm: picture };
})();
