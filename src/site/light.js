// The light over a board. One layer above chess.com's own pieces that takes light away and adds it, as a lamp and a dark room
// would: every piece gets relief from its picture and throws a shadow, and what moves or breaks is a solid you can see around.
// It only ever draws; nothing of the page is touched. What happens when is decided in boards.js, which hands over one scene a frame.
// Units are squares, from the board's top left corner; z is up, towards you.
(() => {
  if (globalThis.RookLight) return;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // ---------------------------------------------------------------- from a picture to a form

  const EDGE = .045, WALL = .024;
  /** Squared distances to the nearest zero, row by row and column by column (Felzenszwalb and Huttenlocher). */
  function distances(f, N) {
    const v = new Int32Array(N), z = new Float64Array(N + 1), g = new Float64Array(N);
    const line = (at, step) => {
      for (let q = 0; q < N; q++) g[q] = f[at + q * step];
      let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
      for (let q = 1; q < N; q++) {
        let s;
        do { const r = v[k]; s = (g[q] - g[r] + q * q - r * r) / (q - r) / 2; } while (s <= z[k] && --k > -1);
        k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
      }
      k = 0;
      for (let q = 0; q < N; q++) { while (z[k + 1] < q) k++; const r = v[k]; f[at + q * step] = g[r] + (q - r) * (q - r); }
    };
    for (let x = 0; x < N; x++) line(x, N);
    for (let y = 0; y < N; y++) line(y * N, 1);
    return f;
  }
  function blur(a, w, N) {
    const r = Math.ceil(w * 2.5), k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-(((i - r) / w) ** 2) / 2)), all = k.reduce((p, q) => p + q);
    let was = a;
    for (const [d, turns] of [[1, N], [N, 1]]) {
      const out = new Float32Array(N * N);
      for (let t = 0; t < N; t++) for (let q = 0; q < N; q++) { let sum = 0; for (let i = -r; i <= r; i++) sum += was[t * turns + clamp(q + i, 0, N - 1) * d] * k[i + r]; out[t * turns + q * d] = sum / all; }
      was = out;
    }
    return was;
  }
  const ROUND = 128; // the form is worked out on this many points a side: it is smooth, so it needs no more
  /**
   * A piece's form: which way its surface faces, how thick it is on either side of the middle, and how far every point is from the outline (below
   * zero outside). The form is only the outline, blown up softly; the drawing stays a drawing and is never pressed into it.
   */
  function formOf(img, N) {
    const pixels = (n) => { const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true }); c.width = c.height = n; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, 0, 0, n, n); return ctx.getImageData(0, 0, n, n).data; }; // throws when the picture may not be read
    const p = pixels(N), out = new Float64Array(N * N), in_ = new Float64Array(N * N), sum = [0, 0, 0, 0];
    for (let i = 0; i < N * N; i++) {
      const a = clamp((p[i * 4 + 3] / 255 - .08) / .84); // a drawing can be a little see-through inside, and that's no edge
      out[i] = a >= 1 ? 0 : a <= 0 ? 1e12 : Math.max(0, .5 - a) ** 2;
      in_[i] = a >= 1 ? 1e12 : a <= 0 ? 0 : Math.max(0, a - .5) ** 2;
    }
    distances(out, N); distances(in_, N);
    const px = N / 192, far = blur(Float32Array.from(in_, (v, i) => (Math.sqrt(v) - Math.sqrt(out[i])) / N), 1.7 * px, N); // a little softer, or the steps of the pixels would show as beads along every edge
    for (let i = 0; i < N * N; i++) if (far[i] > .035) { sum[3]++; for (let k = 0; k < 3; k++) sum[k] += p[i * 4 + k]; } // the colour inside, without the outline
    const R = ROUND, q = pixels(R), mask = Float32Array.from({ length: R * R }, (_, i) => clamp((q[i * 4 + 3] / 255 - .08) / .84)), up = new Float32Array(R * R);
    for (const [w, k] of [[.013, .20], [.032, .34], [.075, .46]]) blur(mask, w * R, R).forEach((v, i) => { up[i] += v * k; });
    const at = (x, y) => up[clamp(y, 0, R - 1) * R + clamp(x, 0, R - 1)], slope = new Float32Array(R * R * 2);
    for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) { slope[(y * R + x) * 2] = (at(x - 1, y) - at(x + 1, y)) * R / 2; slope[(y * R + x) * 2 + 1] = (at(x, y - 1) - at(x, y + 1)) * R / 2; }
    const form = new Float32Array(N * N * 4);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, X = clamp((x + .5) * R / N - .5, 0, R - 1.001), Y = clamp((y + .5) * R / N - .5, 0, R - 1.001), x0 = Math.floor(X), y0 = Math.floor(Y), a = X - x0, b = Y - y0, j = (y0 * R + x0) * 2;
      const mid = (k) => (slope[j + k] * (1 - a) + slope[j + 2 + k] * a) * (1 - b) + (slope[j + R * 2 + k] * (1 - a) + slope[j + R * 2 + 2 + k] * a) * b, dx = mid(0) * .16, dy = mid(1) * .16, l = Math.hypot(dx, dy, 1), e = 1 - clamp(far[i] / EDGE);
      form[i * 4] = dx / l; form[i * 4 + 1] = dy / l; form[i * 4 + 2] = WALL + .040 * Math.sqrt(1 - e * e); form[i * 4 + 3] = far[i];
    }
    return { form, body: sum.slice(0, 3).map((v) => (sum[3] ? v / sum[3] / 255 : .5)) };
  }

  // ---------------------------------------------------------------- shaders

  const HEAD = `#version 300 es
precision highp float; precision highp sampler2DArray;
uniform vec2 uSize; // squares across and down
`;
  const PLACE = 'vec4 place(vec2 p){ vec2 q=(p+1.)/(uSize+2.); return vec4(q.x*2.-1.,1.-q.y*2.,0.,1.); }\n';
  const FULL_V = `${HEAD}out vec2 p; void main(){ vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.; gl_Position=vec4(v*2.-1.,0.,1.); p=vec2(v.x,1.-v.y)*(uSize+2.)-1.; }`;

  const MEN_V = `${HEAD}${PLACE}layout(location=0) in vec4 aMan; layout(location=1) in float aTall; out vec2 vUv; flat out vec3 vOf;
void main(){ vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1); vUv=v; vOf=vec3(aMan.zw,aTall); gl_Position=place(aMan.xy-.5+v); }`;
  const MEN_F = `${HEAD}uniform sampler2DArray uFace, uForm; in vec2 vUv; flat in vec3 vOf; layout(location=0) out vec4 oFace; layout(location=1) out vec4 oForm; layout(location=2) out float oEdge;
void main(){ vec4 c=texture(uFace,vec3(vUv,vOf.x)), f=texture(uForm,vec3(vUv,vOf.x)); float a=c.a*vOf.y; oFace=vec4(c.rgb*vOf.y,a); oForm=vec4(f.xy*a,smoothstep(0.,.05,f.w)*vOf.z,a); oEdge=f.w; }`;

  // What the lamps, the room and the film do to a surface. Up to three lamps: the move's, the one you hold a piece under, the king's.
  const LAMPS = `uniform vec4 uLamp[3]; uniform vec4 uLit[3]; uniform vec4 uHow[3]; uniform vec2 uMid[3]; uniform vec3 uSun; uniform float uRoom, uShine; uniform vec4 uSpot; uniform vec2 uSpotOf;
float sq(float x){ return x*x; }
/** The room's own light at a place. In a film it is a spot that goes with the camera: bright where one looks, and dark around it. */
float roomAt(vec2 p){ if(uSpotOf.y<=0.) return uRoom; float t=clamp((length(p-uSpot.xy)-uSpot.z)/uSpot.w,0.,1.); return uRoom*mix(1.,mix(1.,uSpotOf.x,t*t*t*(t*(6.*t-15.)+10.)),uSpotOf.y); }
vec3 mild(vec3 e){ return min(e,1.)+max(e-1.,0.)*.38; } // so that a lit piece keeps its relief until the light really strikes
vec3 lin(vec3 c){ return c*c*(c*.305306+.682171)+c*.012523; }
vec3 film(vec3 x){ float m=max(x.r,max(x.g,x.b)); x+=max(0.,m-.85)*.22; vec3 o=max(x-.88,0.); vec3 y=min(x,.88)+.12*(1.-exp(-o/.12)); return mix(1.055*pow(max(y,1e-5),vec3(1./2.4))-.055,y*12.92,vec3(lessThan(y,vec3(.0031308))))+max(0.,m-1.3)*.10*x/max(m,1e-3); }
/** A square under a lamp takes its colour, however bright it gets; only the pieces go white. */
vec3 hue(vec3 x){ float m=max(x.r,max(x.g,x.b)), k=mix(.60,.32,uSpotOf.y), t=m<k?m:k+mix(.40,.30,uSpotOf.y)*(1.-exp(-(m-k)/mix(.62,.40,uSpotOf.y))); return x*(t/max(m,1e-4))+max(0.,m-1.5)*mix(.045,.015,uSpotOf.y); }
/** A man keeps his shading, however near the lamp comes: bright parts come closer to white, but in order. */
vec3 tame(vec3 x){ float m=max(x.r,max(x.g,x.b)), t=m<.75?m:.75+.25*(1.-exp(-(m-.75)/.25)); return x*(t/max(m,1e-4))+max(0.,m-1.4)*.05; }
float dark(vec2 p){ vec2 q=floor(p); return mod(q.x+q.y,2.); }
/** Light on a surface at P that faces n. vis: how much of each lamp, and of the room's own light, can be seen from there. hot: how white it gets right under a lamp. */
void fall(vec3 P, vec3 n, vec4 vis, float hot, float gloss, float tight, out vec3 E, out vec3 S){
  vec3 V=vec3(0.,0.,1.); float up=max(dot(n,uSun),0.)/uSun.z; float room=roomAt(P.xy); E=vec3(room*(.42+.58*up*vis.w)); vec3 hs=normalize(uSun+V); S=vec3(room*uShine*gloss*max(0.,pow(max(dot(n,hs),0.),tight)-pow(hs.z,tight))*vis.w);
  for(int i=0;i<3;i++){ if(uLit[i].a<.001) continue; vec3 d=uLamp[i].xyz-P; vec2 off=uMid[i]-P.xy; float flat_=dot(off,off), R=uLamp[i].w, a=1./sq(1.+flat_/(R*R)); vec3 l=normalize(d); float nl=dot(n,l);
    vec3 c=mix(uLit[i].rgb,vec3(1.),hot*uHow[i].y*exp(-flat_/(R*R)*2.2))*uLit[i].a*a*vis[i]; E+=c*max(0.,nl*.92+.08);
    S+=c*gloss*(pow(max(dot(n,normalize(l+V)),0.),tight)*.75+sq(1.-clamp(n.z,0.,1.))*max(0.,dot(n.xy,l.xy))*1.1); }
}
`;
  // What a man is made of: his own drawing, evenly lit and a little rounder than it was drawn, with a clean bright edge where a lamp is. No grain, no dents.
  const MAN = `vec3 man(vec3 face, vec3 P, vec3 n, float inside, vec4 vis, vec3 more, float edge){
  float pale=smoothstep(.25,.75,dot(face,vec3(.333))); vec3 A=lin(face), E=roomAt(P.xy)*mix(vec3(1.),vec3(.94,.975,1.05),uSpotOf.y)*mix(1.,mix(1.22,1.06,pale),edge)*(1.+.30*edge*dot(n.xy,normalize(uSun.xy)))*mix(.86,1.,vis.w), S=vec3(0.), L=vec3(0.); float lit=0.; float steep=length(n.xy); vec2 way=n.xy/max(steep,1e-3); E+=more*(.62+.38*n.z); lit+=max(more.r,max(more.g,more.b));
  float line=smoothstep(.016,.025,inside)*(1.-smoothstep(.030,.048,inside))*smoothstep(.060,.085,dot(A,vec3(.333)))*smoothstep(.10,.32,steep)*edge; // just inside the outline, as on a bevel
  for(int i=0;i<3;i++){ if(uLit[i].a<.001) continue; vec2 off=uMid[i]-P.xy; float flat_=dot(off,off), R=uLamp[i].w, a=1./sq(1.+flat_/(R*R)); vec3 d=uLamp[i].xyz-P, l=normalize(d); vec2 to=d.xy/max(length(d.xy),.12);
    vec3 c=mix(uLit[i].rgb,vec3(1.),uHow[i].y*exp(-flat_/(R*R)*2.2))*uLit[i].a*a*vis[i]; c=mix(c,vec3(max(c.r,max(c.g,c.b))*.82),.75*pale); float turn=dot(n.xy,to); lit+=uLit[i].a*a*vis[i];
    L+=c*max(.12,.66+.62*turn); S+=c*(line*smoothstep(.15,.85,dot(way,to))*.62+pow(max(dot(n,normalize(l+vec3(0.,0.,1.))),0.),18.)*mix(.050,.018,pale)); }
  E+=L; float held=max(uSpotOf.y,.85*clamp(lit,0.,1.)); if(held>0.){ float m=max(E.r,max(E.g,E.b)), k=mix(1.75,1.10,pale), t=m<k*.8?m:k*.8+k*.2*(1.-exp(-(m-k*.8)/(k*.6))); E*=mix(1.,t/max(m,1e-3),held); E=mix(E,vec3(max(E.r,max(E.g,E.b))),.38*pale*uSpotOf.y); S*=mix(1.,.8,uSpotOf.y); } // a lamp colours him, and never washes the drawing out
  vec3 x=A*E+S; return film(mix(x,tame(x),clamp(lit*1.4,0.,1.))); } // by the room's light alone he looks as he was drawn
`;
  // What the light adds to a surface that shows c and would be a by itself. Only that much of it glows, in the air as on the board.
  const EXTRA = 'vec3 extra(vec3 c, vec3 a){ vec3 m=(c+.02)/(a+.02); return max(c-a*min(1.,min(m.r,min(m.g,m.b))),0.); }\n';
  // Squares that shine, and what they give to whatever stands on or near them.
  const TILES = `uniform vec4 uTileLit[3]; uniform vec2 uTile[3];
vec3 tiles(vec2 p){ vec3 c=vec3(0.); for(int i=0;i<3;i++) if(uTileLit[i].a>.001){ vec2 b=abs(p-uTile[i]); float e=max(b.x,b.y), on=1.-smoothstep(.485,.505,e); c+=uTileLit[i].rgb*uTileLit[i].a*(on*mix(.78,1.,smoothstep(.15,.50,e))+(1.-on)*.42*exp(-pow(length(max(b-.5,0.))/.34,2.))); } return c; }
`;
  const NOISE = `uniform sampler2D uNoise;
float fbm(vec2 p){ return texture(uNoise,p*.0625).r; }
`;
  // How much of each lamp can be seen from every point, past all the men and past the piece in the air.
  const SHADE_F = `${HEAD}in vec2 p; layout(location=0) out vec4 o; layout(location=1) out vec4 oBare; uniform sampler2D uMen; uniform sampler2DArray uForm; uniform vec4 uLamp[3], uLit[3], uHow[3]; uniform vec3 uSun; uniform vec4 uFly, uFlyIn; uniform vec2 uFlyOf, uDrop;
vec2 uv(vec2 q){ vec2 u=(q+1.)/(uSize+2.); return vec2(u.x,1.-u.y); }
float jitter(){ return fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715)))); }
float seen(vec3 P, vec3 dir, float reach, float size){ // dir: per step of one square over the board
  float far=min(reach,(.60-P.z)/max(dir.z,.05)), v=1., j=jitter(); if(far<=0.) return 1.;
  for(int i=0;i<26;i++){ float f=(float(i)+j)/26., s=.03+far*f*(.45+.55*f), h=textureLod(uMen,uv(P.xy+dir.xy*s),0.).z; if(h<.01) continue; v=min(v,.5+(P.z+.05+dir.z*s-h)/(s*size*2.+.06)); if(v<=0.) return 0.; }
  return clamp(v,0.,1.); }
float under(vec3 P, vec3 L, float size){ // the piece in the air
  if(uFly.w<=0.||uFly.z<=P.z+.002) return 1.; float k=(uFly.z-P.z)/max(L.z-P.z,.05); if(k>=1.) return 1.; vec2 q=mix(P.xy,L.xy,k)-uFly.xy; q=vec2(dot(uFlyIn.xy,q),dot(uFlyIn.zw,q))/uFly.w; float soft=.015+uFly.z*size*.55, sd=textureLod(uForm,vec3(q+.5,uFlyOf.x),0.).w-length(max(abs(q)-.5,0.));
  return 1.-smoothstep(-soft,soft,sd)*uFlyOf.y; }
void main(){ if(p.x<-.02||p.y<-.02||p.x>uSize.x+.02||p.y>uSize.y+.02){ o=oBare=vec4(1.); return; } vec3 P=vec3(p,textureLod(uMen,uv(p),0.).z); vec4 v=vec4(1.), u=vec4(1.);
  for(int i=0;i<3;i++){ if(uLit[i].a<.001) continue; vec3 d=uLamp[i].xyz-P; float len=max(length(d.xy),.05); v[i]=seen(P,vec3(d.xy/len,d.z/len),len,uHow[i].x/length(d)); u[i]=under(P,uLamp[i].xyz,uHow[i].x); }
  float h=length(uSun.xy); vec3 s=vec3(uSun.xy/h,uSun.z/h); v.w=uDrop.x>0.?mix(1.,seen(P,s,3.,.42),uDrop.x):1.; u.w=mix(1.,under(P,P+uSun*8.,.5),uDrop.y); oBare=v; o=v*u; }`;
  const SOFT_F = `${HEAD}in vec2 p; out vec4 o; uniform sampler2D uMap; void main(){ ivec2 at=ivec2(gl_FragCoord.xy), top=textureSize(uMap,0)-1; o=vec4(0.); for(int x=-1;x<2;x++) for(int y=-1;y<2;y++) o+=texelFetch(uMap,clamp(at+ivec2(x,y),ivec2(0),top),0)/9.; }`;
  const BLOB_V = `${HEAD}${PLACE}uniform vec4 uBlob; out vec2 q; void main(){ vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; q=v; gl_Position=place(uBlob.xy+v*uBlob.z); }`;
  const BLOB_F = `${HEAD}uniform vec4 uBlob; in vec2 q; out vec4 o; void main(){ o=vec4(1.-uBlob.w*smoothstep(1.,.0,length(q))); }`;

  // A solid: a piece, or a part of one cut out by planes. Each point of the screen looks along its own line into the form. Several moments of the
  // same few milliseconds are averaged, as an open shutter does, and that smooths its edges as well.
  const MOMENTS = 8, SIDES = 10;
  const SOLID_V = `${HEAD}${PLACE}uniform vec4 uBox; out vec2 p; void main(){ vec2 v=vec2(gl_VertexID&1,gl_VertexID>>1); p=mix(uBox.xy,uBox.zw,v); gl_Position=place(p); }`;
  const SOLID_F = `${HEAD}${LAMPS}${MAN}${TILES}${NOISE}${EXTRA}in vec2 p; layout(location=0) out vec4 o; layout(location=1) out vec4 oHot; uniform sampler2DArray uFace, uForm; uniform sampler2D uSeen; uniform vec4 uAt[${MOMENTS}]; uniform mat3 uTurn[${MOMENTS}]; uniform vec3 uCut[${SIDES}]; uniform vec3 uPivot, uBody; uniform sampler2D uBare; uniform int uCuts, uTimes; uniform float uLayer, uFade, uGone, uPx, uLod, uRound, uOwn; uniform vec4 uGlow; uniform vec2 uGoneWay;
const float HALF=.092;
float left(vec2 q){ return mix(fbm(q*2.6+3.),dot(q,uGoneWay)*1.05+.5,.86)-uGone; } // how much time a point of it has, while it is eaten away from one side
vec4 form(vec3 q){ vec4 f=textureLod(uForm,vec3(q.xy+.5,uLayer),0.); if(uGone>0.) f.w=min(f.w,left(q.xy)*.35); return f; }
/** The light in a cut, on the cut itself and as a fine line along it. */
float along(vec2 q, float cut){ if(uGlow.a<.002) return 0.; if(uGone>0.) return exp(-max(left(q)-.012,0.)/.034); if(cut>.5) return .85; float d=1.; for(int k=0;k<uCuts;k++) d=min(d,uCut[k].z-dot(uCut[k].xy,q)); return exp(-max(d,0.)/.016)*.9; }
bool meet(vec3 e, vec3 d, out vec3 q, out vec3 n, out float cut){
  float a=0., b=99.; cut=0.; n=vec3(0.,0.,1.); vec3 i=1./(d+vec3(lessThan(abs(d),vec3(1e-5)))*2e-5), u=(-vec3(.5,.5,HALF)-e)*i, v=(vec3(.5,.5,HALF)-e)*i, lo=min(u,v), hi=max(u,v); a=max(lo.x,max(lo.y,lo.z)); b=min(hi.x,min(hi.y,hi.z));
  for(int k=0;k<uCuts;k++){ float s=dot(uCut[k].xy,d.xy), c=uCut[k].z-dot(uCut[k].xy,e.xy); if(abs(s)<1e-5){ if(c<0.) return false; continue; } float t=c/s; if(s<0.){ if(t>a){ a=t; cut=1.; n=vec3(uCut[k].xy,0.); } } else b=min(b,t); }
  if(a>=b) return false; float t=a+1e-4, was=a, flat_=max(length(d.xy),.04); vec4 f;
  for(int k=0;k<44;k++){ q=e+d*t; f=form(q); float gap=abs(q.z)-f.z; if(f.w>0.&&gap<0.){ if(k==0&&cut>.5) return true; cut=0.; for(int r=0;r<5;r++){ float m=(was+t)*.5; vec3 w=e+d*m; vec4 g=form(w); if(g.w>0.&&abs(w.z)<g.z) t=m; else was=m; } q=e+d*t; f=form(q); n=vec3(f.xy,sqrt(max(0.,1.-dot(f.xy,f.xy)))*(q.z<0.?-1.:1.)); return true; }
    was=t; t+=f.w<=0.?max(-f.w/flat_,.005):clamp(gap*.7,.004,.05); if(t>b) return false; }
  return false; }
void main(){ vec4 sum=vec4(0.); vec3 hot=vec3(0.); vec2 seat=(uAt[0].xy+1.)/(uSize+2.); vec4 vis=textureLod(uSeen,vec2(seat.x,1.-seat.y),0.); if(uOwn>.5){ vis=vec4(0.); vec2 s=1./vec2(textureSize(uBare,0)), at=(p+1.)/(uSize+2.); at.y=1.-at.y; for(int x=-1;x<2;x++) for(int y=-1;y<2;y++) vis+=textureLod(uBare,at+vec2(x,y)*s,0.)/9.; vis=mix(vis,vec4(1.),.35); } float low=smoothstep(.25,.0,uAt[0].z);
  vec3 h=fract(vec3(gl_FragCoord.xyx)*.1031); h+=dot(h,h.yzx+33.33); float grain=fract((h.x+h.y)*h.z); // no point looks at the same moments as the next: a blur, not a row of copies
  for(int k=0;k<uTimes;k++){ float when=(float(k)+grain)*float(uTimes-1)/float(uTimes); int i=int(when), l=min(i+1,uTimes-1); vec4 at=mix(uAt[i],uAt[l],fract(when)); mat3 R=uTurn[i]*(1.-fract(when))+uTurn[l]*fract(when); R=mat3(normalize(R[0]),normalize(R[1]),normalize(R[2])); vec2 j=(vec2(fract(float(k)*.7548777+.5),fract(float(k)*.5698403+.5))-.5)*uPx; vec3 eye=vec3(0.,0.,5.), ray=normalize(vec3((p+j-at.xy)/at.w,0.)-eye), q, n; float cut;
    if(!meet(eye*R+uPivot,ray*R,q,n,cut)) continue; // a vector times a matrix: turned back
    vec3 face=textureLod(uFace,vec3(q.xy+.5,uLayer),uLod).rgb; float a=textureLod(uFace,vec3(q.xy+.5,uLayer),uLod).a; face=a>.05?face/a:uBody; if(cut>.5) face=uBody*.90; float inside=form(q).w; n=normalize(R*normalize(vec3(n.xy*uRound,n.z))); vec3 P=vec3(at.xy,at.z)+R*(q-uPivot)*at.w; vec3 c=man(face,P,n,inside,mix(vec4(1.),vis,low),tiles(P.xy)*exp(-max(at.z,0.)*3.5),cut>.5?0.:uRound*smoothstep(.2,.6,abs(R[2].z))); float burns=along(q.xy,cut)*uGlow.a, w=uGone>0.?smoothstep(0.,.022,left(q.xy)):1.; vec3 lit=mix(uGlow.rgb,vec3(1.),uGone>0.?.22*burns:clamp(burns*.36,0.,.6))*burns; sum+=vec4(c*(1.-min(burns,1.)*.6)+min(lit,1.),1.)*w; hot+=(extra(c,face)+lit)*w; }
  if(sum.a<.01) discard; float c=sum.a/float(uTimes)*uFade; o=vec4(sum.rgb/sum.a*c,c); oHot=vec4(hot/sum.a*c,c); }`;

  // Everything together: how much is left of what's underneath, and the light that is added to it.
  const SCENE_F = `${HEAD}${LAMPS}${MAN}${TILES}${NOISE}in vec2 p; layout(location=0) out vec4 o; layout(location=1) out vec4 oHot; uniform sampler2D uFaces, uMen, uEdge, uSeen, uAir, uAirHot; uniform vec3 uA, uB; uniform float uRelief, uTime, uKeep; uniform vec4 uWay, uPast, uWayLit, uShaft, uShaftLit;
float reach(float u){ return uPast.z*(uPast.w>.5?1.-pow(1.-u,.3333):acos(1.-2.*u)/3.14159265); }
void main(){ vec2 at=gl_FragCoord.xy/vec2(textureSize(uAir,0)); vec4 air=texture(uAir,at); vec2 out2=max(-p,p-uSize); float off=max(out2.x,out2.y), on=step(off,0.);
  vec3 glow=vec3(0.); float shade=0.; vec4 vis=vec4(1.), F=vec4(0.), M=vec4(0.);
  vec3 fill=vec3(0.), more=vec3(0.); // light with no lamp of its own: what stays on the squares it passed, and the shaft on a king
  if(uWayLit.a>.001&&off<.5){ vec2 a=uWay.xy, d=uWay.zw-a; float l2=max(dot(d,d),1e-4), u=clamp(dot(p-a,d)/l2,0.,1.), far=distance(p,a+d*u), ago=uPast.x-reach(u), w=.30+.22*smoothstep(0.,.9,ago); more+=uWayLit.rgb*uWayLit.a*exp(-far*far/(w*w))*smoothstep(-.02,.05,ago)*exp(-max(ago,0.)*uPast.y)*smoothstep(0.,.25,u+.10); }
  for(int i=0;i<3;i++) if(uTileLit[i].a>.001&&off<.5){ vec2 b=abs(p-uTile[i]); float e=max(b.x,b.y), sq_=1.-smoothstep(.485,.505,e); fill+=uTileLit[i].rgb*uTileLit[i].a*(sq_*mix(.15,.21,smoothstep(.15,.50,e))+(1.-sq_)*.05*exp(-pow(length(max(b-.5,0.))/.40,2.))); } if(off<.5) more+=tiles(p);
  if(uShaftLit.a>.001&&off<.5){ vec2 a=uShaft.xy, d=uShaft.zw-a; float len=length(d); d/=len; float x=dot(p-a,d), y=dot(p-a,vec2(-d.y,d.x)), w=.10+.34*clamp(x/len,0.,1.); more+=uShaftLit.rgb*uShaftLit.a*exp(-y*y/(w*w))*smoothstep(.15,.9,x)*smoothstep(len+.8,len-.1,x)*mix(.25,1.,clamp(x/len,0.,1.))*(.72+.56*fbm(vec2(x*1.1-uTime*.35,y*5.))); }
  if(on>.5){ F=texelFetch(uFaces,ivec2(gl_FragCoord.xy),0); M=texelFetch(uMen,ivec2(gl_FragCoord.xy),0); vis=texture(uSeen,at); vec3 E,S; float cov=F.a, far=length((p-uSize*.5)/uSize*2.);
    vec3 A=mix(uA,uB,dark(p)), L=lin(A); fall(vec3(p,0.),vec3(0.,0.,1.),mix(vis,vec4(1.,1.,1.,vis.w),.55*uSpotOf.y),.14,.05,26.,E,S); E+=more*mix(1.,vis.x,.4); if(uSpotOf.y>0.){ float own=roomAt(p)*(.42+.58*vis.w); vec3 l=E-own; E-=own*.62*uSpotOf.y*(1.-exp(-1.3*max(l.r,max(l.g,l.b)))); } E*=1.-(1.-uRoom)*.35*(1.-uSpotOf.y)*smoothstep(.55,1.45,far); vec3 D=film(hue(L*E+S+fill)), m=pow(E,vec3(1./2.3));
    if(cov>.003){ vec3 Ap=F.rgb/cov; vec2 nx=M.xy/max(M.w,.01); vec3 n=normalize(vec3(nx*uRelief,sqrt(max(.04,1.-dot(nx,nx))))), Dp=man(Ap,vec3(p,M.z),n,texelFetch(uEdge,ivec2(gl_FragCoord.xy),0).r,mix(vis,vec4(1.),.35),more,uRelief); A=mix(A,Ap,cov); D=mix(D,Dp,cov); m=mix(m,(Dp+.02)/(Ap+.02),cov); }
    float keep=min(1.,min(m.r,min(m.g,m.b))); shade=1.-keep; glow=max(D-A*keep,0.); }
  // haze: the air near a lamp shows its light, and never evenly
  vec2 slow=vec2(uTime*.11,-uTime*.07); float fog=fbm(p*.75+slow)*.65+fbm(p*2.1-slow*1.7+5.)*.35; fog=smoothstep(.18,.85,fog); float edge=smoothstep(.95,.0,off);
  for(int i=0;i<3;i++) if(uLit[i].a>.001&&uHow[i].z>0.){ vec2 d=p-uMid[i]; float r=dot(d,d)/(uLamp[i].w*uLamp[i].w); vec3 c=uLit[i].rgb*uLit[i].a*uHow[i].z*exp(-r*.55)*(.35+.9*fog)*edge; glow+=c*(1.-glow)*.5; }
  oHot=vec4(glow*(1.-air.a)+texture(uAirHot,at).rgb,1.)*uKeep; glow=glow*(1.-air.a)+air.rgb; shade=1.-(1.-shade)*(1.-air.a); o=vec4(glow*uKeep,shade*uKeep); }`;

  const DOWN_F = `${HEAD}in vec2 p; out vec4 o; uniform sampler2D uMap; uniform float uFirst; void main(){ vec2 s=1./vec2(textureSize(uMap,0)), u=vec2((p.x+1.)/(uSize.x+2.),1.-(p.y+1.)/(uSize.y+2.)); vec3 c=texture(uMap,u).rgb*.5; for(int i=0;i<4;i++) c+=texture(uMap,u+(vec2(i&1,i>>1)*2.-1.)*s).rgb*.125; if(uFirst>.5){ float m=max(c.r,max(c.g,c.b)); c*=smoothstep(.60,1.05,m); } o=vec4(c,1.); }`;
  const UP_F = `${HEAD}in vec2 p; out vec4 o; uniform sampler2D uMap; uniform float uK; void main(){ vec2 s=1./vec2(textureSize(uMap,0)), u=vec2((p.x+1.)/(uSize.x+2.),1.-(p.y+1.)/(uSize.y+2.)); vec3 c=vec3(0.); for(int x=-1;x<2;x++) for(int y=-1;y<2;y++) c+=texture(uMap,u+vec2(x,y)*s).rgb*(2.-abs(float(x)))*(2.-abs(float(y)))/16.; o=vec4(c*uK,0.); }`;
  const STREAK_F = `${HEAD}in vec2 p; out vec4 o; uniform sampler2D uMap; void main(){ vec2 u=vec2((p.x+1.)/(uSize.x+2.),1.-(p.y+1.)/(uSize.y+2.)); vec3 c=vec3(0.); float n=0.; for(int i=-30;i<31;i++){ float w=exp(-abs(float(i))*.085); vec3 s=texture(uMap,u+vec2(float(i)*.0051,0.)).rgb; c+=max(s-.30,0.)*w; n+=w; } o=vec4(c/n,1.); }`;
  const LAST_F = `${HEAD}in vec2 p; out vec4 o; uniform sampler2D uMap, uHot, uBloom, uStreak; uniform float uBloomK, uStreakK, uGrain, uTime;
float hash(vec2 q){ vec3 a=fract(vec3(q.xyx)*.1031); a+=dot(a,a.yzx+33.33); return fract((a.x+a.y)*a.z); }
void main(){ vec4 c=texelFetch(uMap,ivec2(gl_FragCoord.xy),0); vec2 e=min(p+1.,uSize+1.-p); vec3 b=texture(uBloom,vec2((p.x+1.)/(uSize.x+2.),1.-(p.y+1.)/(uSize.y+2.))).rgb*uBloomK; b+=texture(uStreak,vec2((p.x+1.)/(uSize.x+2.),1.-(p.y+1.)/(uSize.y+2.))).rgb*uStreakK; b*=smoothstep(0.,.8,min(e.x,e.y)); c.rgb+=b*(1.-min(texelFetch(uHot,ivec2(gl_FragCoord.xy),0).rgb,1.)*.7);
  float g=hash(gl_FragCoord.xy+floor(uTime*24.)*17.)-.5; c.rgb+=g*(1.5/255.+uGrain*c.a)*step(.001,c.a+c.g); c.a=clamp(c.a-g*(1./255.),0.,1.); o=vec4(clamp(c.rgb,0.,1.),c.a); }`;

  /** Clouds that repeat without a seam, sharpened to use the whole range. */
  function clouds(S = 256) {
    let seed = 7; const rnd = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
    const out = new Float32Array(S * S);
    for (const [cells, k] of [[8, 1], [16, .55], [32, .30], [64, .16], [128, .08]]) {
      const g = Float32Array.from({ length: cells * cells }, rnd), step = S / cells;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const X = Math.floor(x / step), Y = Math.floor(y / step), a = smooth(0, 1, x / step - X), b = smooth(0, 1, y / step - Y), at = (i, j) => g[((Y + j) % cells) * cells + ((X + i) % cells)]; out[y * S + x] += k * ((at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b); }
    }
    let lo = 9, hi = -9; for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    return Uint8Array.from(out, (v) => (v - lo) / (hi - lo) * 255);
  }

  // ---------------------------------------------------------------- the layer

  const LAYERS = 18, SUN = [-.40, -.62, .68];
  const TALL = { p: .34, n: .42, b: .45, r: .40, q: .50, k: .54 }; // how high the men stand for the light, in squares
  function mount(host, { below = null, fine = 1 } = {}) { // `fine`: how much more of every piece than usual, for a film
    const N = 192 * fine, FACE = 256 * fine;
    const canvas = document.createElement('canvas');
    canvas.className = 'rk-light';
    canvas.setAttribute('aria-hidden', 'true');
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) return null;
    const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const program = (v, f) => { const p = gl.createProgram(), parts = [shader(gl.VERTEX_SHADER, v), shader(gl.FRAGMENT_SHADER, f)]; for (const s of parts) gl.attachShader(p, s); gl.linkProgram(p); return { p, parts, at: new Map() }; };
    const programs = { men: program(MEN_V, MEN_F), shade: program(FULL_V, SHADE_F), soft: program(FULL_V, SOFT_F), blob: program(BLOB_V, BLOB_F), solid: program(SOLID_V, SOLID_F), scene: program(FULL_V, SCENE_F), down: program(FULL_V, DOWN_F), up: program(FULL_V, UP_F), streak: program(FULL_V, STREAK_F), last: program(FULL_V, LAST_F) };
    const later = gl.getExtension('KHR_parallel_shader_compile');
    let ready = false;
    function compiled() {
      if (ready || (later && !Object.values(programs).every(({ p }) => gl.getProgramParameter(p, later.COMPLETION_STATUS_KHR)))) return ready;
      for (const [name, { p, parts }] of Object.entries(programs)) if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`${name}: ${parts.map((s) => gl.getShaderInfoLog(s)).join(' ')} ${gl.getProgramInfoLog(p)}`);
      return (ready = true);
    }
    let now = null;
    const use = (name) => {
      now = programs[name];
      gl.useProgram(now.p);
      return now;
    };
    const loc = (n) => { if (!now.at.has(n)) now.at.set(n, gl.getUniformLocation(now.p, n)); return now.at.get(n); };
    const set = { f: (n, ...v) => gl[`uniform${v.length}f`](loc(n), ...v), v: (n, size, v) => gl[`uniform${size}fv`](loc(n), v), i: (n, v) => gl.uniform1i(loc(n), v), m: (n, v) => gl.uniformMatrix3fv(loc(n), false, v) };
    const bind = (n, unit, tex, kind = gl.TEXTURE_2D) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(kind, tex); set.i(n, unit); };

    const texture = (kind, w, h, [inside, format, type], { mips = false, data = null, wrap = gl.CLAMP_TO_EDGE, layers = 0 } = {}) => {
      const t = gl.createTexture();
      gl.bindTexture(kind, t);
      if (layers) gl.texStorage3D(kind, mips ? Math.floor(Math.log2(w)) + 1 : 1, inside, w, h, layers); else gl.texImage2D(kind, 0, inside, w, h, 0, format, type, data);
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR]]) gl.texParameteri(kind, k, v);
      return t;
    };
    const BYTES = [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE], HALF = [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], ONE = [gl.R16F, gl.RED, gl.HALF_FLOAT], HOT = gl.getExtension('EXT_color_buffer_float') ? [gl.R11F_G11F_B10F, gl.RGB, gl.HALF_FLOAT] : HALF;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const noise = texture(gl.TEXTURE_2D, 256, 256, [gl.R8, gl.RED, gl.UNSIGNED_BYTE], { data: clouds(), wrap: gl.REPEAT });
    const faces = texture(gl.TEXTURE_2D_ARRAY, FACE, FACE, BYTES, { mips: true, layers: LAYERS }), forms = texture(gl.TEXTURE_2D_ARRAY, N, N, HALF, { layers: LAYERS });

    /** Pieces the graphics card knows, by picture: which layer, and the colour inside. Null for a picture that can't be read. */
    const known = new Map(), names = new WeakMap();
    /** A picture's address. The browser puts that together anew each time it's asked. */
    const nameOf = (img) => { let s = names.get(img); if (!s) names.set(img, s = img.src); return s; };
    let next = 0;
    function know(img) {
      if (!img) return null;
      const key = nameOf(img);
      if (known.has(key)) return known.get(key);
      let made;
      try { made = formOf(img, N); } catch { known.set(key, null); return null; }
      const layer = next; next = (next + 1) % LAYERS;
      for (const [k, v] of known) if (v?.layer === layer) known.delete(k); // the oldest makes room
      const c = document.createElement('canvas'), ctx = c.getContext('2d');
      c.width = c.height = FACE;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, FACE, FACE);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, faces);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, FACE, FACE, 1, gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, forms);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, N, N, 1, gl.RGBA, gl.FLOAT, made.form);
      known.set(key, { layer, body: made.body });
      stale = true;
      return known.get(key);
    }

    // What is drawn into, made again when the size changes.
    let W = 0, H = 0, rooms = null;
    const target = (w, h, formats) => {
      const of = formats.map((f) => texture(gl.TEXTURE_2D, w, h, f)), fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      of.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
      gl.drawBuffers(of.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
      return { fb, of, w, h };
    };
    const drop = (t) => { for (const x of t.of) gl.deleteTexture(x); gl.deleteFramebuffer(t.fb); };
    function size(w, h) {
      if (w === W && h === H) return;
      if (rooms) for (const t of [rooms.men, rooms.rough, rooms.seen, rooms.air, rooms.streak, rooms.all, ...rooms.bloom]) drop(t);
      W = canvas.width = w; H = canvas.height = h; stale = true;
      rooms = { men: target(w, h, [BYTES, HALF, ONE]), rough: target(Math.ceil(w / 2), Math.ceil(h / 2), [BYTES, BYTES]), seen: target(Math.ceil(w / 2), Math.ceil(h / 2), [BYTES]), streak: target(Math.ceil(w / 8), Math.ceil(h / 4), [HALF]), air: target(w, h, [HALF, HOT]), all: target(w, h, [HALF, HOT]), bloom: [2, 4, 8, 16, 32].map((k) => target(Math.ceil(w / k), Math.ceil(h / k), [HALF])) };
    }
    const into = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fb : null); gl.viewport(0, 0, t ? t.w : W, t ? t.h : H); };
    const quad = () => gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    const full = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

    const plain = gl.createVertexArray(), many = gl.createVertexArray(), seats = gl.createBuffer();
    gl.bindVertexArray(many);
    gl.bindBuffer(gl.ARRAY_BUFFER, seats);
    gl.bufferData(gl.ARRAY_BUFFER, 64 * 20, gl.DYNAMIC_DRAW);
    for (const [at, n, off] of [[0, 4, 0], [1, 1, 16]]) { gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, n, gl.FLOAT, false, 20, off); gl.vertexAttribDivisor(at, 1); }
    gl.bindVertexArray(plain);

    let stale = true, stood = 0;
    /** The men that stand on the board. Drawn again only when one came, went or is on its way in. */
    function stand(men) {
      let key = men.length; // a number that's another one when anything about them is
      const add = (v) => { key = Math.imul(key ^ v, 0x01000193) >>> 0; };
      for (const m of men) { add(m.x * 64); add(m.y * 64); add((know(m.img)?.layer ?? -1) + 1); add(Math.round(m.on * 100)); add(Math.round((m.tall ?? m.on) * 100)); }
      if (key === stood && !stale) return;
      const seated = men.map((m) => [m, know(m.img)]).filter(([, k]) => k).slice(0, 64);
      stood = key; stale = false;
      into(rooms.men);
      gl.disable(gl.BLEND);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (!seated.length) return;
      use('men'); set.f('uSize', ...now_.size); bind('uFace', 0, faces, gl.TEXTURE_2D_ARRAY); bind('uForm', 1, forms, gl.TEXTURE_2D_ARRAY);
      gl.bindVertexArray(many);
      gl.bindBuffer(gl.ARRAY_BUFFER, seats);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(seated.flatMap(([m, k]) => [m.x, m.y, k.layer, m.on, (TALL[m.kind] ?? .42) * (m.tall ?? m.on)])));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, seated.length);
      gl.bindVertexArray(plain);
    }

    let now_ = null; // the scene being drawn
    // The lamps and the lit squares as the graphics card takes them, put together once a frame; three programs use them.
    const uLamp = new Float32Array(12), uLit = new Float32Array(12), uHow = new Float32Array(12), uMid = new Float32Array(6), uTile = new Float32Array(6), uTileLit = new Float32Array(12);
    function gather() {
      for (let i = 0; i < 3; i++) {
        const l = now_.lamps[i], q = now_.tiles?.[i];
        uLamp.set(l ? l.at : [0, 0, 1], i * 4); uLamp[i * 4 + 3] = l ? l.pool : 1;
        uLit.set(l ? l.color : [0, 0, 0], i * 4); uLit[i * 4 + 3] = l ? l.power : 0;
        uHow[i * 4] = l ? l.size ?? .5 : 0; uHow[i * 4 + 1] = l ? l.white ?? .7 : 0; uHow[i * 4 + 2] = l?.haze ?? 0;
        const mid = l?.mid ?? l?.at; uMid[i * 2] = mid?.[0] ?? 0; uMid[i * 2 + 1] = mid?.[1] ?? 0;
        uTile[i * 2] = q?.at[0] ?? 0; uTile[i * 2 + 1] = q?.at[1] ?? 0;
        uTileLit.set(q ? q.color : [0, 0, 0], i * 4); uTileLit[i * 4 + 3] = q ? q.power : 0;
      }
    }
    const lamps = () => {
      set.v('uLamp', 4, uLamp); set.v('uLit', 4, uLit); set.v('uHow', 4, uHow); set.v('uMid', 2, uMid); set.v('uTile', 2, uTile); set.v('uTileLit', 4, uTileLit);
      const { spot } = now_;
      set.f('uSpot', ...(spot ? [...spot.at, spot.inner, spot.outer - spot.inner] : [0, 0, 0, 1])); set.f('uSpotOf', spot?.low ?? 1, spot?.on ?? 0);
      set.f('uSun', ...SUN); set.f('uRoom', now_.room); set.f('uShine', now_.shine ?? .5);
    };
    /**
     * One frame. scene: { w, h: the board in pixels; size: [across, down] in squares; squares: [light, dark] as rgb; men: [{ img, x, y, on, kind }];
     * relief; drop: how much the men's resting shadows show; room: 1 as it is, less when the lights go down; lamps: [move, hold, king], each { at, pool, color, power, size, white, haze } or null;
     * wake: { from, to, age, fade, way, own, color, power }; shaft: { from, to, color, power };
     * solids: [{ img, moments: [{ at: [x, y, z], turn: 9 numbers, scale }], cut, pivot, fade, shadow, gone: how far it's eaten away and `way`: from which side, glow: the light in its cuts }], the last one is the piece in the air; time; keep }
     */
    function draw(scene) {
      if (gl.isContextLost()) return;
      now_ = scene; gather();
      const { w, h, size: [n, rows] } = scene, s = w / n;
      size(Math.round(w + 2 * s), Math.round(h + 2 * s));
      stand(scene.men);
      const flyer = scene.solids.findLast((x) => x.flies), solids = scene.solids.map((x) => [x, know(x.img)]).filter(([, k]) => k);

      into(rooms.rough); gl.disable(gl.BLEND);
      use('shade'); set.f('uSize', n, rows); lamps(); bind('uMen', 0, rooms.men.of[1]); bind('uForm', 1, forms, gl.TEXTURE_2D_ARRAY); set.f('uDrop', scene.drop ?? 1, .8);
      const air = flyer && know(flyer.img);
      if (air) {
        const { at, turn: t, scale } = flyer.moments[0], a = t[0], b = t[1], c = t[3], d = t[4]; let det = a * d - b * c; if (Math.abs(det) < .16) det = det < 0 ? -.16 : .16; // edge on it throws hardly any
        set.f('uFly', at[0], at[1], at[2], scale); set.f('uFlyIn', d / det, -c / det, -b / det, a / det); set.f('uFlyOf', air.layer, .9 * smooth(0, .10, at[2]));
      } else set.f('uFly', 0, 0, 0, 0);
      full();
      into(rooms.seen); use('soft'); set.f('uSize', n, rows); bind('uMap', 0, rooms.rough.of[0]); full();
      const blobs = solids.filter(([x]) => x.shadow);
      if (blobs.length) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
        use('blob'); set.f('uSize', n, rows);
        for (const [x] of blobs) { const { at } = x.moments[0], l = scene.lamps[0]?.power > .05 ? scene.lamps[0].at : null, k = l ? at[2] / Math.max(.3, l[2] - at[2]) : at[2] / SUN[2]; const near = x.cut ? .5 : 1; set.f('uBlob', at[0] + (l ? at[0] - l[0] : -SUN[0]) * k * near, at[1] + (l ? at[1] - l[1] : -SUN[1]) * k * near, x.shadow * (1.1 + at[2] * .8), (x.cut ? .34 : .62) * (x.fade ?? 1) / (1 + at[2] * 1.4)); quad(); }
      }

      into(rooms.air); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      if (solids.length) {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        use('solid'); set.f('uSize', n, rows); lamps(); bind('uFace', 0, faces, gl.TEXTURE_2D_ARRAY); bind('uForm', 1, forms, gl.TEXTURE_2D_ARRAY); bind('uSeen', 2, rooms.seen.of[0]); bind('uNoise', 3, noise); bind('uBare', 4, rooms.rough.of[1]); set.f('uPx', 1 / s);
        for (const [x, k] of solids) {
          const m = x.moments, r = x.radius ?? .74, reach = m.map(({ at: [X, Y, Z], scale }) => { const e = r * scale * 1.12 + .03; return [X - e, Y - e, X + e, Y + e]; });
          set.f('uBox', Math.max(-1, Math.min(...reach.map((q) => q[0]))), Math.max(-1, Math.min(...reach.map((q) => q[1]))), Math.min(n + 1, Math.max(...reach.map((q) => q[2]))), Math.min(rows + 1, Math.max(...reach.map((q) => q[3]))));
          set.i('uTimes', m.length); set.v('uAt', 4, m.flatMap((q) => [...q.at, q.scale])); set.m('uTurn', m.flatMap((q) => q.turn));
          set.i('uCuts', x.cut?.length ?? 0); if (x.cut) set.v('uCut', 3, x.cut.flat());
          set.f('uPivot', ...(x.pivot ?? [0, 0, 0])); set.f('uBody', ...k.body); set.f('uLayer', k.layer); set.f('uGone', x.gone ?? 0); set.f('uGoneWay', ...(x.way ?? [0, 0])); set.f('uGlow', ...(x.glow ?? [0, 0, 0, 0])); set.f('uLod', Math.max(0, Math.log2(FACE / (s * m[0].scale)) - .6)); // its edges are averaged anyway: a finer picture stays crisp
          set.f('uOwn', x.flies ? 1 : 0); set.f('uRound', x.flies ? (scene.relief ?? 1) + (1 - (scene.relief ?? 1)) * (x.round ?? 1) : 1);
          const fade = x.fade ?? 1;
          if (x.flies && fade < 1 && solids.length > 1) { gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); set.f('uFade', 1); quad(); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } // what flies about stays behind it, however much of it is the flat piece again
          if (fade > 0) { set.f('uFade', fade); quad(); }
        }
      }

      into(rooms.all); gl.disable(gl.BLEND);
      use('scene'); set.f('uSize', n, rows); lamps(); bind('uFaces', 0, rooms.men.of[0]); bind('uMen', 1, rooms.men.of[1]); bind('uSeen', 2, rooms.seen.of[0]); bind('uAir', 3, rooms.air.of[0]); bind('uAirHot', 6, rooms.air.of[1]); bind('uNoise', 4, noise); bind('uEdge', 5, rooms.men.of[2]);
      set.f('uA', ...scene.squares[0]); set.f('uB', ...scene.squares[1]); set.f('uRelief', scene.relief ?? 1); set.f('uTime', scene.time ?? 0); set.f('uKeep', scene.keep ?? 1);
      const { wake, shaft } = scene;
      if (wake) { set.f('uWay', ...wake.from, ...wake.to); set.f('uPast', wake.age, wake.fade, wake.way, wake.own); set.f('uWayLit', ...wake.color, wake.power); } else set.f('uWayLit', 0, 0, 0, 0);
      if (shaft) { set.f('uShaft', ...shaft.from, ...shaft.to); set.f('uShaftLit', ...shaft.color, shaft.power); } else set.f('uShaftLit', 0, 0, 0, 0);
      full();

      const bright = scene.bloom ?? 0;
      if (bright > 0) {
        use('down');
        [rooms.all, ...rooms.bloom].slice(0, -1).forEach((from, i) => { into(rooms.bloom[i]); set.f('uSize', n, rows); bind('uMap', 0, from.of[i ? 0 : 1]); set.f('uFirst', i ? 0 : 1); full(); });
        if (scene.streak > .002) { into(rooms.streak); use('streak'); set.f('uSize', n, rows); bind('uMap', 0, rooms.bloom[2].of[0]); full(); }
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        use('up'); set.f('uSize', n, rows);
        for (let i = rooms.bloom.length - 1; i > 0; i--) { into(rooms.bloom[i - 1]); bind('uMap', 0, rooms.bloom[i].of[0]); set.f('uK', .82); full(); }
        gl.disable(gl.BLEND);
      }
      into(null);
      use('last'); set.f('uSize', n, rows); bind('uMap', 0, rooms.all.of[0]); bind('uHot', 3, rooms.all.of[1]); bind('uBloom', 1, rooms.bloom[0].of[0]); bind('uStreak', 2, rooms.streak.of[0]); set.f('uBloomK', bright); set.f('uStreakK', bright > 0 && scene.streak > .002 ? scene.streak : 0); set.f('uGrain', scene.grain ?? 0); set.f('uTime', scene.time ?? 0);
      full();
    }

    if (below) host.insertBefore(canvas, below); else host.append(canvas);
    return {
      canvas, draw, know, warm: false,
      /** False while the graphics card's driver is still busy with the shaders; nothing waits for that. */
      get ready() { return compiled(); },
      get lost() { return gl.isContextLost(); },
      knows: (img) => known.has(img.src),
      get full() { return [...known.values()].filter(Boolean).length >= LAYERS; },
      /** One frame with everything in it, drawn over before anyone sees it, so the first real one isn't the slow one. */
      rehearse() {
        this.warm = true;
        const img = { src: [...known].find(([, v]) => v)?.[0] };
        if (!img.src) return;
        const lamp = { at: [2, 2, 1.5], pool: 1.5, color: [1, 1, 1], power: .01, haze: .01 }, turn = [1, 0, 0, 0, 1, 0, 0, 0, 1];
        draw({ ...(now_ ?? { w: 400, h: 400, size: [8, 8], squares: [[1, 1, 1], [0, 0, 0]] }), men: [{ img, x: .5, y: .5, on: 1, kind: 'p' }], room: 1, lamps: [lamp, lamp, lamp], wake: { from: [1, 1], to: [2, 2], age: .1, fade: 1, way: .2, own: 1, color: [1, 1, 1], power: .01 }, shaft: { from: [1, 1], to: [2, 2], color: [1, 1, 1], power: .01 },
          solids: [{ img, cut: [[1, 0, .1], [-1, 0, .1], [0, 1, .1]], moments: [{ at: [2, 2, .2], turn, scale: 1 }], shadow: .2 }, { img, flies: true, moments: [{ at: [3, 3, .2], turn, scale: 1 }] }], bloom: .1, keep: .004 });
      },
      destroy() { canvas.remove(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
    };
  }

  globalThis.RookLight = { mount, SUN, MOMENTS, SIDES };
})();
