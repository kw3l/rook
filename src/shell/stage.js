// The stage a film plays on. From above it is an ordinary flat board. The pieces are shaped from their own pictures, round
// where a turned piece is round, so when the camera drops to the table they stand up, throw shadows and shine in the board.
// Around them is the room of the theme in use (rooms.js), and the board has the very surface you play on (site/boards.js).
// Everything is a function of the film's own time, which runs slower at an impact. Loaded only when a film starts (review.js).
import * as T from '../vendor/three.js';
import { ROOMS, SKYWARE, skyOf } from './rooms.js';

const TAU = Math.PI * 2, DEG = Math.PI / 180;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = (a, b, x) => { if (a === Infinity) return 0; const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const chance = (a, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const flat = (hex) => new T.Vector3(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
/** A colour as light, and the same colour deeper: light that adds up would turn pale. */
const rgb = (hex) => { const c = flat(hex); return c.set(c.x ** 2.2, c.y ** 2.2, c.z ** 2.2); };
const deep = (hex) => { const c = rgb(hex), m = Math.max(c.x, c.y, c.z); return c.set(...c.toArray().map((v) => m * (v / m) ** 1.25)); };
const RED = '#ff1f45';
const LOW = .34; // how far the floor lies below the board
const TALL = 1.2; // a standing piece is this much bigger than its picture

// ---------------------------------------------------------------- shaders

const NOISE = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }`;
const FBM = `
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+3.7; a*=.5; } return s; }`;

const LIGHTS = 6, MARKS = 8;
const LIT = `
uniform vec4 uLightAt[${LIGHTS}]; uniform vec3 uLightOf[${LIGHTS}]; // where, how far | colour, already as bright as it is
uniform vec4 uSpot; // the lamp over the game: x, z, how wide, how strong
uniform vec3 uKey, uKeyOf, uUpOf, uDownOf, uEye; // where the light comes from | its colour | what comes from above and below | the camera
uniform sampler2D uShade, uEnv, uVeil; uniform mat4 uShadeAt; uniform float uTime, uDoom, uTop; // who is in the light's way | the room, all around | 1 seen from above
uniform vec4 uWave; uniform vec3 uWaveOf; // a new room spreads from x, z: how far it is, and if there is one
float lamp(vec2 p){ float d=distance(p,uSpot.xy)/uSpot.z; return mix(.20,1.,exp(-d*d))*uSpot.w; }
vec3 around(vec3 d,float rough){ return textureLod(uEnv,vec2(atan(d.x,-d.z)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.1415927+.5),rough*6.).rgb; }
vec3 tame(vec3 c,float top){ return c*min(1.,top/max(1e-4,max(c.r,max(c.g,c.b)))); }
float speck(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float sunny(vec3 w,vec3 n){ vec4 q=uShadeAt*vec4(w+n*.03,1.); vec3 s=q.xyz*.5+.5; if(max(abs(s.x-.5),abs(s.y-.5))>.49||s.z>1.) return 1.;
  float a=speck(gl_FragCoord.xy)*6.2831853, near=0., hits=0.; for(int i=0;i<8;i++){ float r=sqrt((float(i)+.5)/8.)*.024, t=a+float(i)*2.4; float z=textureLod(uShade,s.xy+vec2(cos(t),sin(t))*r,0.).r; if(z<s.z-.003){ near+=z; hits+=1.; } }
  if(hits<.5) return 1.; float wide=clamp((s.z-near/hits)*.34,.0012,.022), sum=0.; for(int i=0;i<26;i++){ float r=sqrt((float(i)+.5)/26.)*wide, t=a+float(i)*2.4; sum+=smoothstep(s.z-.0045,s.z-.0015,textureLod(uShade,s.xy+vec2(cos(t),sin(t))*r,0.).r); } return sum/26.; }`;

const BOARD_V = 'varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }';
// How each surface lies: the slope at a point. Without one of its own a square is a tile with a fine rounded edge.
const SLOPE = {
  facet: 'vec2 lie(vec2 p,float s){ vec2 f=fract(p)-.5, b=abs(f); return (b.x>b.y?vec2(sign(f.x),0.):vec2(0.,sign(f.y)))*smoothstep(.372,.380,max(b.x,b.y))*s*.62; }',
  velvet: 'vec2 lie(vec2 p,float s){ vec2 f=fract(p)-.5; return f*(.35+2.6*dot(f,f))*mix(.5,1.25,s)+(vec2(noise(p*31.),noise(p*31.+9.))-.5)*.10; }',
  bloom: 'vec2 lie(vec2 p,float s){ return tile(p)+(vec2(noise(p*vec2(5.,60.)),noise(p*vec2(60.,5.)))-.5)*.16; }',
  baize: 'vec2 lie(vec2 p,float s){ return (vec2(noise(p*58.),noise(p*58.+9.))-.5)*.30; }',
  graphite: 'vec2 lie(vec2 p,float s){ vec2 h=vec2(noise(p*vec2(1.5,90.)),noise(p*vec2(90.,1.5)))-.5; return tile(p)+mix(vec2(0.,h.x),vec2(h.y,0.),step(.5,s))*.22; }',
  ember: 'vec2 lie(vec2 p,float s){ return tile(p)+(vec2(noise(p*7.),noise(p*7.+9.))-.5)*.34*s; }',
  grid: 'vec2 lie(vec2 p,float s){ return (vec2(noise(p*2.6+uTime*.25),noise(p*2.6+9.-uTime*.2))-.5)*.05; }',
  tide: 'vec2 lie(vec2 p,float s){ return tile(p)*.6+(vec2(noise(p*1.7+uTime*.35),noise(p*1.7+9.-uTime*.3))-.5)*.075; }',
  glass: 'vec2 lie(vec2 p,float s){ return tile(p)*1.7+(vec2(hash(floor(p)),hash(floor(p)+5.))-.5)*.035+(vec2(noise(p*1.3),noise(p*1.3+9.))-.5)*.05; }',
};
/** How much of the room a surface shows, and how blurred. */
const GLOSS = { graphite: [.9, .42], glass: [1.7, .10], facet: [1.5, .14], bloom: [.5, .55], tide: [1.7, .06], aurora: [1.6, .10], dusk: [1.3, .14], ember: [.55, .50], garnet: [1.8, .05], velvet: [.10, .8], grid: [1.9, .05], baize: [.05, .9], noir: [1.4, .16] };

const boardOf = (surface, slope) => `
varying vec3 vW; uniform sampler2D uMirror; uniform vec2 uRes, uGloss; uniform vec3 uA, uB, uC, uLamp; uniform float uN, uHue, uShine, uPart;
uniform vec4 uMark[${MARKS}]; uniform vec3 uMarkOf[${MARKS}]; // square, fill, line | colour
uniform vec4 uRing[3]; uniform vec3 uRingOf[3]; // where, how wide, how strong
uniform vec4 uLane[2]; uniform vec4 uLaneOf[2]; uniform float uReach[8]; uniform vec4 uReachOf;
${surface}
${FBM}${LIT}
vec2 tile(vec2 p){ vec2 f=fract(p), e=min(f,1.-f); float w=.020+px; return vec2(sign(f.x-.5)*(1.-smoothstep(0.,w,e.x)),sign(f.y-.5)*(1.-smoothstep(0.,w,e.y)))*.42*exp(-px*24.); }
${slope ?? 'vec2 lie(vec2 p,float s){ return tile(p); }'}
float line(float d,float w){ return 1.-smoothstep(w-px,w+px,d); }
void main(){
  float wave=distance(vW.xz,uWave.xy)-uWave.z; if(uWave.w>.5&&(uPart<.5?wave<0.:wave>=0.)) discard;
  vec2 p=vW.xz+4., cell=floor(p); px=clamp(max(length(dFdx(p)),length(dFdy(p)))*.72,1e-4,.9); L=vec4(0.,0.,9.,0.); F=vec4(0.);
  float s=dark(p), rough=fbm(p*2.3+cell*7.3); vec3 base=pow(max(shade(p),0.),vec3(2.2))*mix(.86+.28*rough,1.,uTop);
  vec2 b=lie(p,s)*(1.-uTop); vec3 n=normalize(vec3(b.x,1.,b.y)), eye=normalize(uEye-vW); float here=lamp(vW.xz), sun=sunny(vW,vec3(0.,1.,0.));
  vec3 c=base*mix((uUpOf*.42+around(vec3(0.,1.,0.),.95)*.6+uKeyOf*max(dot(n,uKey),0.)*sun*.70)*here,vec3(mix(.62,1.,here)*mix(.72,1.,sun)),uTop);
  for(int i=0;i<${LIGHTS};i++){ vec2 q=vW.xz-uLightAt[i].xy; float d=length(q)/uLightAt[i].w; c+=uLightOf[i]*(exp(-d*d)+.16*exp(-d*.95))*(base*1.7+.055)*(.80+.4*rough); }
  if(uReachOf.w>.001){ float row=0.; for(int j=0;j<8;j++) if(abs(float(j)-cell.y)<.5) row=uReach[j]; // squares in reach, as fine dots
    if(mod(floor(row/exp2(cell.x)+.01),2.)>.5){ vec2 g=fract(p*13.)-.5; float z=px*13.; c+=uReachOf.rgb*uReachOf.w*(.10+.70*(1.-smoothstep(.27-z,.27+z,length(g))))*(.35+.65*here); } }
  for(int i=0;i<${MARKS};i++){ vec4 m=uMark[i]; if(m.z+m.w<.001) continue; vec2 v=abs(p-m.xy-.5); float e=max(v.x,v.y), on=line(e,.5); vec3 mc=uMarkOf[i];
    c=mix(c,mc*(.34+.30*smoothstep(.1,.5,e))*(.75+.35*rough),on*min(1.,m.z)); c+=(mc*1.1+.14)*m.w*(line(abs(e-.485),.012)*1.6+.20*exp(-abs(e-.485)*15.)); }
  for(int i=0;i<2;i++){ vec4 a=uLane[i]; float w=uLaneOf[i].w; if(w<.001) continue; vec2 d=a.zw-a.xy, q=vW.xz-a.xy; float len=length(d); vec2 m=d/len; float t=dot(q,m), o=abs(dot(q,vec2(-m.y,m.x)));
    float along=smoothstep(.45,.62,t)*(1.-smoothstep(len-.62,len-.45,t)); c+=uLaneOf[i].rgb*w*along*(line(o,.32)*.16+line(abs(o-.32),.010)*2.4+.24*exp(-abs(o-.32)*13.)); }
  for(int i=0;i<3;i++){ float r=distance(vW.xz,uRing[i].xy); c+=uRingOf[i]*uRing[i].w*.10*exp(-abs(r-uRing[i].z)*5.); }
  if(uShine>.001){ vec2 g=gl_FragCoord.xy/uRes+vec2(b.x,-b.y)*.035; float w=.0010+uGloss.y*.011; vec4 m=vec4(0.); for(int i=0;i<10;i++){ float a=float(i)*2.4+speck(gl_FragCoord.xy)*6.28, r=sqrt((float(i)+.5)/10.); m+=textureLod(uMirror,g+vec2(cos(a),sin(a)*1.9)*r*w*(.7+.6*rough),0.); } m/=10.;
    vec3 r=reflect(-eye,n); r.y=abs(r.y); float f=pow(1.-max(dot(n,eye),0.),5.); c+=(m.rgb+tame(around(r,.12+uGloss.y),1.3)*(1.-m.a))*(.055+.85*f)*uGloss.x*uShine*(.75+.5*rough);
    vec3 h=normalize(uKey+eye); c+=uKeyOf*sun*here*pow(max(dot(n,h),0.),mix(220.,24.,uGloss.y))*uGloss.x*.55*uShine; }
  if(uWave.w>.5) c+=uWaveOf*(exp(-abs(wave)*26.)*7.+exp(-abs(wave)*3.2)*.55);
  c=mix(c,c*vec3(1.05,.30,.36),uDoom*.75);
  gl_FragColor=vec4(c,1.);
}`;

// The floor runs to the horizon. During a change it is the new room's inside the wave and the old one's outside.
const FLOOR_F = `
varying vec3 vW; uniform sampler2D uUnder; uniform vec2 uRes; uniform vec4 uGround[2], uHow[2]; uniform float uOpen; ${NOISE}${FBM}${LIT}
void main(){ float wave=distance(vW.xz,uWave.xy)-uWave.z; bool inside=uWave.w>.5&&wave<0.; vec4 g=inside?uGround[1]:uGround[0], how=inside?uHow[1]:uHow[0]; float kind=how.y, far=length(vW.xz), rough=g.w; vec2 p=vW.xz; vec3 base=g.rgb, glow=vec3(0.); vec2 b=vec2(0.);
  float soft=fbm(p*.9), fine=noise(p*6.)*exp(-far*.10), calm=1./(1.+far*.035);
  if(kind>.5&&kind<1.5){ vec2 q=p*vec2(.55,1.1); float t=uTime*.55; b=(vec2(noise(q+t*.8)+.5*noise(q*2.3-t),noise(q*1.1+vec2(4.,-t))+.5*noise(q*2.7+vec2(t,9.)))-.75)*.135; }
  else if(kind>1.5&&kind<2.5){ float w=fbm(p*.55+2.), k=abs(2.*noise(p*.85+w*2.3)-1.), k2=abs(2.*noise(p*2.1+w*3.)-1.); float vein=1.-smoothstep(.0,.085,k), v2=(1.-smoothstep(0.,.07,k2))*.45; glow=vec3(1.,.17,.022)*(vein*vein+v2*v2)*(.35+.9*smoothstep(.35,.7,soft))*(1.6+.5*sin(uTime*.7+soft*20.))*exp(-far*.045); base*=.5+soft; b=(vec2(noise(p*3.),noise(p*3.+9.))-.5)*.5; }
  else if(kind>2.5&&kind<3.5){ float a=fbm(p*.45), d=fbm(p*.45+vec2(.12,.05)); base*=.72+.55*a; b=vec2(a-d)*1.9+(vec2(noise(p*14.),noise(p*14.+5.))-.5)*.10; }
  else if(kind>3.5&&kind<4.5){ float pool=smoothstep(.40,.56,fbm(p*.42+5.)); rough=mix(.42,.03,pool); base*=mix(1.7,.6,pool); b=(vec2(noise(p*mix(14.,1.6,pool)+uTime*.5*pool),noise(p*mix(14.,1.6,pool)+7.-uTime*.4*pool))-.5)*mix(.10,.035,pool); }
  else if(kind>4.5){ float k=abs(2.*noise(p*.7+fbm(p*.4)*2.)-1.); base+=vec3(.05,.085,.10)*(1.-smoothstep(0.,.035,k))*exp(-far*.08); b=(vec2(noise(p*1.4),noise(p*1.4+9.))-.5)*.05; }
  else b=(vec2(noise(p*2.2),noise(p*2.2+9.))-.5)*.03;
  b*=calm; vec3 n=normalize(vec3(b.x,1.,b.y)), eye=normalize(uEye-vW); float out_=length(max(abs(p)-4.42,0.)), by=1.-exp(-out_*1.7), sun=sunny(vW,vec3(0.,1.,0.)), here=mix(.35,1.,lamp(p*.55));
  vec3 c=base*(uUpOf*.45*by+uKeyOf*max(dot(n,uKey),0.)*sun)*here*(.7+.6*soft)+glow*mix(.4,1.,by);
  for(int i=0;i<${LIGHTS};i++){ float d=length(p-uLightAt[i].xy)/(uLightAt[i].w*1.7); c+=uLightOf[i]*exp(-d*d)*(base*1.4+.012); }
  vec2 g2=gl_FragCoord.xy/uRes+vec2(b.x,-b.y)*.16; vec4 m=vec4(0.); for(int i=0;i<10;i++){ float a=float(i)*2.4+speck(gl_FragCoord.xy)*6.28, r=sqrt((float(i)+.5)/10.); m+=textureLod(uUnder,g2+vec2(cos(a),sin(a)*2.2)*r*(.0012+rough*.020),0.); } m/=10.;
  vec3 r=reflect(-eye,n); r.y=abs(r.y); float f=.045+.9*pow(1.-max(dot(n,eye),0.),5.); c+=(m.rgb+tame(around(r,.05+rough*.8),.95)*mix(1.,.22,smoothstep(.12,.42,r.y))*(1.-m.a)*mix(.35,1.,by))*f*how.x*1.5;
  float haze=1.-exp(-max(0.,length(uEye-vW)-8.)*.052); c=mix(c,texture2D(uVeil,vec2(atan(-eye.x,eye.z)/6.2831853+.5,.5)).rgb,haze);
  if(uWave.w>.5) c+=uWaveOf*(exp(-abs(wave)*mix(16.,3.,smoothstep(4.,16.,far)))*5.+exp(-abs(wave)*1.5)*.30)*exp(-far*.05)*(1.-smoothstep(8.,24.,far));
  c=mix(c,c*vec3(1.05,.30,.36),uDoom*.7);
  gl_FragColor=vec4(c*uOpen,uOpen); }`;

// The rim around the board: polished, with a line of light in it where the room has one.
const RIM_V = 'varying vec3 vN, vW; uniform vec2 uFlip; void main(){ vec4 w=modelMatrix*vec4(position,1.); gl_Position=projectionMatrix*viewMatrix*w; vN=normal; vW=w.xyz; if(uFlip.x>.5) vW.y=2.*uFlip.y-vW.y; }';
const RIM_F = `varying vec3 vN, vW; uniform vec4 uRim[2]; uniform vec3 uRimLine[2]; uniform float uOpen; uniform vec2 uFlip; ${NOISE}${LIT}
void main(){ if(uFlip.x>.5&&vW.y<uFlip.y) discard; float wave=distance(vW.xz,uWave.xy)-uWave.z; bool inside=uWave.w>.5&&wave<0.; vec4 k=inside?uRim[1]:uRim[0]; vec3 ln=inside?uRimLine[1]:uRimLine[0]; vec3 n=normalize(vN), eye=normalize(uEye-vW); float hair=noise(vW.xz*vec2(3.,3.)+vW.y*9.);
  vec3 r=reflect(-eye,n); float f=pow(1.-max(dot(n,eye),0.),5.), sun=sunny(vW,n), here=mix(.45,1.,lamp(vW.xz*.8)); vec3 c=k.rgb*(min(around(r,k.w),vec3(1.6))*1.5+uUpOf*.25+uKeyOf*max(dot(n,uKey),0.)*sun*.30)*here+min(around(r,k.w),vec3(1.2))*f*.45; vec3 h=normalize(uKey+eye); c+=(k.rgb*.8+.1)*uKeyOf*sun*pow(max(dot(n,h),0.),70.)*.8; c*=.9+.2*hair;
  float a=max(abs(vW.x),abs(vW.z)); c+=ln*exp(-pow((a-4.085)/.022,2.))*step(-.02,vW.y)*4.5; for(int i=0;i<${LIGHTS};i++){ float d=length(vW.xz-uLightAt[i].xy)/(uLightAt[i].w*1.5); c+=uLightOf[i]*exp(-d*d)*(k.rgb*1.2+.05); }
  if(uWave.w>.5) c+=uWaveOf*exp(-abs(wave)*18.)*4.; c=mix(c,c*vec3(1.05,.30,.36),uDoom*.7); gl_FragColor=vec4(c,1.); }`;

const MAN_V = `
attribute vec3 aCell, aSpin; uniform sampler2D uHigh; uniform float uPad, uShard, uWay, uHalf; uniform vec3 uPush, uLuck; uniform vec2 uFlip, uCut, uMid; varying vec2 vUv; varying vec3 vN, vW, vO;
mat3 turn(vec3 a,float t){ float c=cos(t), s=sin(t), o=1.-c; return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.x*a.z-a.y*s,o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s,o*a.x*a.z+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c); }
void main(){ vec3 q=position, n=normal; vUv=vec2(q.x+.5,q.y+uPad); vO=normal; vec4 w; mat3 M=mat3(modelMatrix), R=mat3(1.);
#ifdef SHARDS
  bool foot=aCell.z>11., face=aCell.z>8.&&!foot; // two flat faces that close what would be hollow: under the foot, and where a clean cut went
  if(face){ vUv=uMid+vec2(-uCut.y,uCut.x)*position.x; q=vec3(vUv.x-.5-uCut.x*uHalf*.005,vUv.y-uPad-uCut.y*uHalf*.005,-uHalf*position.z); n=vec3(-uCut*uHalf,0.); vO=n; }
  if(foot){ vUv=vec2(position.x+.5,uPad+.008); q=vec3(position.x,-.006,position.z); vO=n; }
  float deep_=.05+texture2D(uHigh,vec2(aCell.x+.5,aCell.y+uPad)).r, layer=aCell.z>8.?1.:floor(aCell.z); vec2 on=vUv; q.z*=.012+texture2D(uHigh,on).r; // each shard keeps the piece's own round outside
  if(abs(position.z)>.99&&abs(normal.z)>.5){ vec2 e=vec2(.014,0.); vec4 d=vec4(texture2D(uHigh,on+e).r,texture2D(uHigh,on-e).r,texture2D(uHigh,on+e.yx).r,texture2D(uHigh,on-e.yx).r); d*=d; n=normalize(vec3(vec2(d.y-d.x,d.w-d.z)/.056,q.z)); }
  // The piece that takes it decides how it goes (uWay). A shard belongs to a group that moves as one: around where (hub), along what (go), turned how far (by) around what (axis).
  bool under=uFlip.x>.5; float t=uShard, small=1.-smoothstep(1.2,2.3,t+fract(aCell.z)*.5), g=(1.-exp(-1.5*t))/1.5, by=0., low=.05; vec3 luck=fract(aSpin+uLuck), mid=vec3(aCell.xy,(layer-1.)*.68*deep_), hub=mid, go=vec3(0.), axis=normalize(luck-.5), side=normalize(cross(vec3(0.,1.,0.),uPush)+vec3(1e-4,0.,0.));
  if(under){ M[0].y=-M[0].y; M[1].y=-M[1].y; M[2].y=-M[2].y; } // the reflection is worked out upright and turned over at the end
  vec3 away=M*vec3(aCell.x,aCell.y-.45,(aSpin.z-.5)*.5+(layer-1.)*.45);
  if(uWay<.5){ // a pawn: a few large chunks that tip over where they stand
    float far=9., who=0.; for(int i=0;i<6;i++){ float f=float(i); vec2 c=vec2((mod(f,2.)-.5)*.34+.10*sin(f*7.+uLuck.x*20.),.10+.27*floor(f*.5)+.06*sin(f*4.+uLuck.y*20.)); float d=distance(c,aCell.xy); if(d<far){ far=d; who=f; hub=vec3(c,0.); } }
    luck=fract(sin(vec3(who+1.)*vec3(12.99,78.23,37.72)+uLuck*40.)*43758.5); axis=normalize(luck-.5); away=M*vec3(hub.x,hub.y-.35,(luck.z-.5)*.5); go=(away*1.5+uPush*(.3+.8*luck.z)+vec3(0.,.5+1.1*luck.x,0.))*g-vec3(0.,2.6*t*t,0.); by=min(t,.9)*(1.4+2.4*luck.y); low=.10;
  } else if(uWay<1.5){ // a knight: crushed from above, everything goes out low
    vec3 o=normalize(vec3(aCell.x+(luck.x-.5)*.4,0.,(luck.z-.5)*.9)); float h=(1.-exp(-3.2*t))/3.2; go=o*(1.6+4.2*luck.y)*h+vec3(0.,(.6+1.4*luck.x-1.9*aCell.y)*h-3.4*t*t,0.); by=(1.-exp(-2.2*t))*(3.+7.*luck.x);
  } else if(uWay<2.5){ // a bishop: one clean cut, two halves
    bool top=uHalf*uCut.y>0.; hub=vec3(uCut*uHalf*.16+vec2(0.,.42),0.); axis=normalize(side+uPush*.3*uHalf); go=(uPush*(top?1.5:-.45)+side*uHalf*.55+vec3(0.,top?1.7:.25,0.))*g-vec3(0.,(top?2.4:.9)*t*t,0.); by=(top?2.1:-1.25)*(1.-exp(-1.7*t)); low=.16; mid=hub; small=1.-smoothstep(1.35,2.1,t);
  } else if(uWay<3.5){ // a rook: run through, and on along the line
    go=(uPush*(1.2+5.*luck.z*luck.z)+away*(.5+.7*luck.y)+vec3(0.,.8+1.9*luck.x,0.))*g-vec3(0.,3.*t*t,0.); axis=normalize(side+(luck-.5)*.7); by=t*(5.+10.*luck.x);
  } else if(uWay<4.5){ // a queen: from the side she came it comes loose, curls up and is gone
    float u=max(0.,t-.34*(dot(normalize(away+1e-4),uPush)*.5+.5)-.14*luck.x), a=u*(1.5+1.9*luck.y)*(uLuck.z<.5?-1.:1.); vec3 c=M*mid; mat3 spin=turn(vec3(0.,1.,0.),a); go=spin*(c*vec3(1.+1.1*u,1.,1.+1.1*u))-c*vec3(1.,1.,1.)+vec3(0.,(.35+1.0*luck.z)*u*(1.+u),0.)+uPush*.35*u; by=u*(2.+5.*luck.x); small=1.-smoothstep(0.,.75+.5*luck.y,u);
  } else { // a king: pushed over, and it fades where it lies
    float u=min(1.,t/.62); hub=vec3(0.); mid=vec3(0.,.4,0.); axis=side; by=1.50*u*u-.12*exp(-6.*max(0.,t-.62))*abs(sin(max(0.,t-.62)*11.)); go=uPush*.62*(1.-exp(-3.*t)); low=-9.; small=1.-smoothstep(1.2,1.9,t);
  }
  if((face&&uHalf==0.)||(foot&&uWay>.5&&uHalf==0.&&uWay<4.5)) small=0.;
  w=modelMatrix*vec4(mid+(q-mid)*small,1.); vec3 c=(modelMatrix*vec4(hub,1.)).xyz; if(under){ w.y=2.*uFlip.y-w.y; c.y=2.*uFlip.y-c.y; }
  R=turn(axis,by); vec3 to=c+go; to.y=max(to.y,low); w.xyz=to+R*(w.xyz-c); if(under) w.y=2.*uFlip.y-w.y;
#else
  w=modelMatrix*vec4(q,1.);
#endif
  gl_Position=projectionMatrix*viewMatrix*w; vec3 z=vec3(dot(M[0],M[0]),dot(M[1],M[1]),dot(M[2],M[2])); vN=normalize(R*(M*(n/z))); vW=w.xyz; if(uFlip.x>.5){ vW.y=2.*uFlip.y-vW.y;
#ifndef SHARDS
  vN.y=-vN.y;
#endif
  } }`;
const MAN_F = `
varying vec2 vUv; varying vec3 vN, vW, vO; uniform sampler2D uMap, uFace; uniform float uBlack, uHot, uLit, uHalf; uniform vec3 uTone, uBase; uniform vec2 uFlip, uCut, uMid;
${NOISE}${LIT}
void main(){ vec4 t=texture2D(uMap,vUv,1.6);
#ifdef SHARDS
  if(texture2D(uFace,vUv).a<.4||(uHalf!=0.&&dot(vUv-uMid,uCut)*uHalf<-.0004)) discard; vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.);
#else
  vec3 n=normalize(vN);
#endif
  if(uFlip.x>.5&&vW.y<uFlip.y) discard; vec3 eye=normalize(uEye-vW); if(dot(n,eye)<0.) n=normalize(n-eye*dot(n,eye)*1.02);
  { vec2 q=vec2(1.3/384.,0.); float up_=abs(vO.z); vec2 g=vec2(texture2D(uMap,vUv+q).a-texture2D(uMap,vUv-q).a,texture2D(uMap,vUv+q.yx).a-texture2D(uMap,vUv-q.yx).a)*up_*1.1; n=normalize(n-vec3(g.x,g.y,0.)); }
#ifndef SHARDS
  { vec4 drawn=texture2D(uFace,vUv); t.rgb=mix(t.rgb,drawn.rgb,smoothstep(.35,1.,uTop)*step(.5,drawn.a)); }
#endif
  vec3 b=pow(t.rgb,vec3(2.2)); float l=dot(b,vec3(.3,.59,.11)); if(uBlack>.5) b=(mix(vec3(l),b,.6)*vec3(1.,.98,1.04))*.62+.004; else b=mix(vec3(l),b,.6)*.92;
  float sun=sunny(vW,n), here=mix(.34,1.,lamp(uBase.xz)), foot=mix(mix(.40,1.,smoothstep(0.,.42,vW.y)),1.,uTop), nd=max(dot(n,uKey),0.);
  vec3 r=reflect(-eye,n), li=mix(uDownOf,uUpOf,n.y*.5+.5)*.50+around(n,.95)*.70; float f=pow(1.-max(dot(n,eye),0.),4.);
  li+=mix(vec3(dot(uKeyOf,vec3(.33))),uKeyOf,.35)*(.35+.65*max(dot(n,eye),0.))*mix(.118,.044,uBlack); vec3 c=b*(li*foot+uKeyOf*nd*sun)*here; c=mix(c,b*(.52+.62*nd*mix(.6,1.,sun))*mix(.62,1.,here),uTop*.85);
  vec3 gleam=around(r,.36)*(.055+.60*f)*mix(1.,1.35,uBlack)*foot; vec3 h=normalize(uKey+eye); float hl=max(dot(n,h),0.); gleam+=uKeyOf*sun*(pow(hl,140.)*1.1+pow(hl,22.)*.055); c+=gleam*here*mix(1.,.45,uTop);
  for(int i=0;i<${LIGHTS};i++){ vec3 q=vec3(uLightAt[i].x,uLightAt[i].z,uLightAt[i].y)-vW; float d=length(q)/uLightAt[i].w; vec3 k=uLightOf[i]*exp(-d*d), o=normalize(q); c+=k*(b*(.25+1.05*max(dot(n,o),0.))+f*.30+pow(max(dot(n,normalize(o+eye)),0.),40.)*.35); }
  c=mix(c,c*.45+uTone*(.16+.95*b)*(.45+.75*max(dot(n,eye),0.))+(b*.5+.1)*.22,uHot*(.30+.70*smoothstep(.02,.30,l+uBlack*.2))); c+=uTone*uHot*f*2.2;
#ifdef SHARDS
  const float BY=.3;
#else
  const float BY=1.;
#endif
  if(uWave.w>.5) c+=uWaveOf*exp(-abs(distance(vW.xz,uWave.xy)-uWave.z)*5.)*(b*2.4+f*1.6+.05)*BY;
  c=mix(c,c*vec3(1.1,.34,.38),uDoom*.6);
  gl_FragColor=vec4(c*uLit,1.); }`;

const GHOST_F = `varying vec2 vUv; varying vec3 vN, vW, vO; uniform sampler2D uMap; uniform vec3 uTone; uniform float uLit; void main(){ vec4 t=texture2D(uMap,vUv); float a=smoothstep(.3,.8,t.a)*uLit; if(a<.004) discard; float l=dot(t.rgb,vec3(.33)); gl_FragColor=vec4(uTone*(.30+.80*l)*a,a*.30); }`;
const SHADE_F = 'varying vec2 vUv; uniform sampler2D uMap; uniform float uLit, uRise; void main(){ float d=length((vUv-.5)*2.6); gl_FragColor=vec4(0.,0.,0.,mix(texture2D(uMap,vUv).a,exp(-d*d*2.4)*1.15,uRise)*uLit); }';
const FLAT_V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }';

// Sparks fly by themselves: each knows when it was born, and where it goes.
const SPARK_V = `
attribute vec4 aFrom, aTo; attribute vec4 aLook; uniform float uTime, uScale; varying vec4 vC; varying float vBig, vTwist; // from + born, speed + life, colour + size
void main(){ float t=uTime-aFrom.w, q=t/aTo.w; if(q<=0.||q>=1.||aTo.w<=0.){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; return; }
  float g=(1.-exp(-2.6*t))/2.6; vec3 p=aFrom.xyz+aTo.xyz*g; p.y+=.10*t; p.x+=.05*sin(t*4.+aFrom.x*9.); p.z+=.05*cos(t*3.+aFrom.z*9.); p.y=max(p.y,.03);
  vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float s=aLook.w; vBig=step(.055,s); vTwist=aFrom.x*7.;
  gl_PointSize=min(180.,s*uScale*(1.-.4*q)*mix(3.6,6.5,vBig)/-v.z); vC=vec4(aLook.rgb,smoothstep(0.,.08,q)*(1.-smoothstep(.45,1.,q))*(.7+.3*sin(t*21.+aFrom.z*40.))); }`;
const SPARK_F = `varying vec4 vC; varying float vBig, vTwist; void main(){ vec2 p=gl_PointCoord-.5; float d=length(p)*2.; if(d>1.) discard; float core=exp(-d*d*mix(26.,46.,vBig)), glow=exp(-d*d*6.)*.22*(1.-d);
  gl_FragColor=vec4((vC.rgb*(glow*.6+core*1.3)+vec3(1.)*core*.5)*vC.a,0.); }`;

// What floats in the room. Nobody keeps count of it: where each bit is follows from its number and the time.
const AIR_V = `
attribute vec4 aSeed; uniform float uTime, uScale, uKind, uMany, uBig, uFocus, uSoft; varying vec4 vS; varying float vA, vE; ${NOISE}
void main(){ vS=aSeed; float t=uTime, k=uKind; vec3 room=vec3(17.,6.5,17.), v=vec3(.05,.02,.03); if(k>.5&&k<1.5) v=vec3(.10,.62+.7*aSeed.w,.05); else if(k>1.5&&k<2.5) v=vec3(-.34,-.40-.24*aSeed.w,.14); else if(k>2.5&&k<3.5) v=vec3(-.26,-.46-.35*aSeed.w,.10); else if(k>3.5&&k<4.5) v=vec3(-.5,-11.-4.*aSeed.w,0.); else if(k>4.5&&k<5.5) v=vec3(.04,.03,.02); else if(k>5.5) v=vec3(.03,-.07-.10*aSeed.w,.02);
  vec3 p=aSeed.xyz*room+v*t; float sway=k>3.5&&k<4.5?0.:1.; p.x+=sway*(.34*sin(t*(.5+aSeed.w)+aSeed.y*40.)+.12*sin(t*2.1+aSeed.z*60.)); p.z+=sway*.30*cos(t*(.45+aSeed.x*.6)+aSeed.x*50.); if(k>4.5&&k<5.5) p.y+=.5*sin(t*.6+aSeed.x*30.);
  p=mod(p,room); vE=p.y/room.y; p-=vec3(room.x*.5,.32,room.z*.5+1.); vec4 q=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*q; float far=-q.z;
  float s=(k<.5?.016:k<1.5?.026:k<2.5?.115:k<3.5?.034:k<4.5?.40:k<5.5?.050:.024)*(.55+.9*aSeed.w)*uBig, blur=uSoft*abs(far-uFocus)/max(far,.4)*(k>1.5&&k<2.5?.035:.10); float grown=s+blur; if(aSeed.x*7.13-floor(aSeed.x*7.13)>uMany||far<.35){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; vA=0.; return; }
  gl_PointSize=min(260.,grown*uScale/far*2.); vA=pow(s/grown,1.6)*smoothstep(.0,.06,vE)*(1.-smoothstep(.82,1.,vE))*smoothstep(.35,1.3,far)*exp(-far*.045); if(gl_PointSize<1.5){ vA*=gl_PointSize/1.5; gl_PointSize=1.5; } }`;
const AIR_F = `varying vec4 vS; varying float vA, vE; uniform float uTime, uKind, uLit; uniform vec3 uTone; ${NOISE}
void main(){ vec2 p=gl_PointCoord*2.-1.; float a=0., k=uKind; vec3 c=uTone;
  if(k>1.5&&k<2.5){ float t=uTime*(.7+vS.w)+vS.x*40.; mat2 m=mat2(cos(t),sin(t),-sin(t),cos(t)); p=m*p; float turn=cos(uTime*(1.1+vS.w*1.6)+vS.z*30.), nod=cos(uTime*(.7+vS.x)+vS.y*50.); p/=vec2(mix(.22,.84,abs(turn)),mix(.55,.92,abs(nod))); p.x+=p.y*p.y*.16*sign(turn);
    float y=p.y, w=.70*sqrt(max(0.,1.-y*y))*(.62+.40*y), tip=y-.93+.30*exp(-abs(p.x)*9.), e=min(w-abs(p.x),-tip), z=.05+vE*0.; a=smoothstep(-z,z*1.6,e)*step(abs(y),1.); c=mix(uTone*vec3(.62,.30,.42),mix(uTone,vec3(1.,.93,.96),.35),smoothstep(-.9,.7,y)); c*=.62+.42*turn*sign(nod)*.5+.30*smoothstep(0.,.5,abs(p.x)); gl_FragColor=vec4(c*a*uLit*vA*.85,a*uLit*vA*.92); return; }
  if(k>3.5&&k<4.5) a=exp(-abs(p.x)*46.)*smoothstep(1.,.2,abs(p.y))*.20; else { float d=length(p); a=exp(-d*d*5.5)*(1.-smoothstep(.8,1.,d)); }
  if(k>.5&&k<1.5) a*=(.55+.45*sin(uTime*(5.+9.*vS.w)+vS.y*70.))*mix(2.6,.5,vE)*1.5; else if(k>4.5&&k<5.5) a*=pow(.5+.5*sin(uTime*(.8+1.3*vS.w)+vS.z*50.),3.)*1.7; else if(k>5.5) a*=.35+2.2*pow(.5+.5*sin(uTime*(1.4+3.*vS.w)+vS.y*60.),9.); else if(k<.5) a*=.36;
  gl_FragColor=vec4(c*a*uLit*vA,0.); }`;

const BOLT_F = 'varying vec2 vUv; uniform vec3 uTone; uniform float uLit; void main(){ float o=abs(vUv.x-.5)*2.; gl_FragColor=vec4((uTone*exp(-o*o*5.)*1.2+vec3(1.)*exp(-o*o*46.)*4.)*uLit,0.); }';
// The light a piece gathers before a big move: flames of its own colour behind it.
const AURA_F = `varying vec2 vUv; uniform vec3 uTone; uniform float uLit, uTime; ${NOISE}${FBM}
void main(){ vec2 p=vec2((vUv.x-.5)*2.,vUv.y); float w=fbm(vec2(p.x*2.2,p.y*1.7-uTime*1.6)), w2=fbm(vec2(p.x*4.6+7.,p.y*3.2-uTime*2.7)); float x=p.x+(w-.5)*.65*p.y;
  float body=exp(-pow(abs(x)/mix(.62,.10,p.y),2.))*smoothstep(0.,.10,p.y)*(1.-smoothstep(.45,1.,p.y+.25*(w-.5))); float lick=smoothstep(.40,.64,w2*body*1.6+body*.18); float edge=lick*(1.-smoothstep(.64,.95,w2*body*1.6+body*.18));
  gl_FragColor=vec4(uTone*(body*.07+lick*.34)*uLit+vec3(1.)*edge*.16*uLit*body,0.); }`;

const FULL_V = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }';
// The room as the camera sees it, or (uWrap) all around as the pieces mirror it: then with the lamps a photographer hides.
const roomOf = (sky) => `varying vec2 vUv; uniform vec3 uRight, uUp, uFore, uKey, uKeyOf, uEdgeOf, uDownOf, uUpOf; uniform vec2 uLens; uniform float uTime, uMoon, uDoom, uWrap, uSide, uK, uTop; uniform vec4 uGlow; uniform vec3 uGlowOf; uniform sampler2D uVeil; ${NOISE}${FBM}${SKYWARE}
${sky}
void main(){ vec3 d; vec2 s=vUv*2.-1.; if(uWrap>1.5){ float a=s.x*3.1415927; vec3 v=vec3(0.); for(int i=0;i<4;i++) v+=sky(normalize(vec3(sin(a+(float(i)-1.5)*.03),.012+.022*float(i),-cos(a+(float(i)-1.5)*.03)))); v*=.25; v*=min(1.,.62/max(1e-4,max(v.r,max(v.g,v.b)))); gl_FragColor=vec4(mix(v,v*vec3(1.2,.35,.35)+vec3(.030,.001,.003),uDoom*.7),uK); return; } if(uWrap>.5){ float a=s.x*3.1415927, e=s.y*1.5707963; d=vec3(sin(a)*cos(e),sin(e),-cos(a)*cos(e)); } else d=normalize(uFore+uRight*s.x*uLens.x+uUp*s.y*uLens.y);
  vec3 c=sky(normalize(vec3(d.x,max(d.y,.0008),d.z)))*(d.y<0.?exp(d.y*mix(5.,9.,uTop)):1.); c=mix(c,c*vec3(1.2,.35,.35)+vec3(.030,.0010,.0030)*exp(-abs(d.y)*3.),uDoom*.7);
  if(uWrap<.5) c=mix(c,texture2D(uVeil,vec2(atan(d.x,-d.z)/6.2831853+.5,.5)).rgb,exp(-max(d.y,0.)*34.)*(1.-uTop));
  if(uWrap>.5){ float a=uSide; vec3 l=vec3(sin(a-1.22),.22,-cos(a-1.22)), r=vec3(sin(a+1.22),.22,-cos(a+1.22)); c+=uKeyOf*pane_(d,uKey,vec2(.42,.32),.16)*2.6; c+=uEdgeOf*(pane_(d,normalize(l),vec2(.17,.85),.15)+pane_(d,normalize(r),vec2(.17,.85),.15))*1.5; c+=uUpOf*.10*smoothstep(-.1,1.,d.y); if(d.y<0.) c+=uDownOf*.16*(1.-exp(d.y*6.)); }
  else { c+=uGlowOf*uGlow.w*.10*exp(-pow(distance(s*vec2(uLens.x/uLens.y,1.),uGlow.xy)/uGlow.z,2.))*(.4+fbm(s*2.6+uTime*.05)); c+=uUpOf*uTop*.050*exp(-dot(s,s)*.9); }
  gl_FragColor=vec4(c,uK); }`;

const POST = {
  // soft threshold, then half the size again and again
  bright: `varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uPx; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec3 s=min(texture2D(uMap,vUv+uPx*(vec2(mod(float(i),2.),floor(float(i)/2.))-.5)).rgb,vec3(9.)); float l=max(s.r,max(s.g,s.b)); c+=s*smoothstep(.95,2.6,l); } gl_FragColor=vec4(c*.25,1.); }`,
  down: `varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uPx; void main(){ vec3 c=textureLod(uMap,vUv,0.).rgb*.25; for(int x=0;x<2;x++) for(int y=0;y<2;y++){ vec2 o=(vec2(x,y)*2.-1.)*uPx; c+=textureLod(uMap,vUv+o,0.).rgb*.125+textureLod(uMap,vUv+o*vec2(2.,0.),0.).rgb*.03125+textureLod(uMap,vUv+o*vec2(0.,2.),0.).rgb*.03125; } gl_FragColor=vec4(c,1.); }`,
  up: `varying vec2 vUv; uniform sampler2D uMap, uAdd; uniform vec2 uPx; uniform float uK; void main(){ vec3 c=vec3(0.); for(int x=-1;x<2;x++) for(int y=-1;y<2;y++) c+=textureLod(uMap,vUv+vec2(x,y)*uPx,0.).rgb*(2.-abs(float(x)))*(2.-abs(float(y)))/16.; gl_FragColor=vec4(c*uK+textureLod(uAdd,vUv,0.).rgb,1.); }`,
  streak: `varying vec2 vUv; uniform sampler2D uMap; uniform vec2 uPx; void main(){ vec3 c=vec3(0.); float n=0.; for(int i=-10;i<11;i++){ float w=exp(-abs(float(i))*.21); c+=max(vec3(0.),textureLod(uMap,vUv+vec2(float(i)*uPx.x,0.),0.).rgb-.22)*w; n+=w; } gl_FragColor=vec4(c/n,1.); }`,
  // what is nearer or farther than the focus blurs into small discs
  focus: `varying vec2 vUv; uniform sampler2D uMap, uDeep; uniform vec2 uPx, uRange; uniform float uFocus, uSoft, uMost, uStep, uTurn;
float far(vec2 u){ float z=textureLod(uDeep,u,0.).r*2.-1.; return 2.*uRange.x*uRange.y/(uRange.y+uRange.x-z*(uRange.y-uRange.x)); }
float disc(float z){ return clamp(abs(z-uFocus)/max(z,.3)*uSoft,0.,1.)*uMost; }
void main(){ float z=far(vUv), size=disc(z), n=1.; vec3 c=min(textureLod(uMap,vUv,0.).rgb,vec3(14.)); float r=uStep, a=uTurn; for(int i=0;i<180;i++){ if(r>uMost) break; a+=2.39996323; vec2 u=vUv+vec2(cos(a),sin(a))*uPx*r; vec3 k=min(textureLod(uMap,u,0.).rgb,vec3(14.)); float z2=far(u), s2=disc(z2); if(z2>z) s2=min(s2,size*2.); float m=smoothstep(r-uStep,r+uStep*.5,s2); c+=mix(c/n,k,m); n+=1.; r+=uStep*uStep/r*1.6; } gl_FragColor=vec4(c/n,1.); }`,
  last: `varying vec2 vUv; uniform sampler2D uMap, uBloom, uStreak; uniform vec2 uRes; uniform float uTime, uFringe, uWhite, uFade, uTop; uniform vec3 uWhiteOf; ${NOISE}${FBM}
void main(){ vec2 s=vUv-.5, a=s*vec2(uRes.x/uRes.y,1.); float r=dot(a,a); vec2 o=s*r*(.0016+uFringe*.012); vec3 c=vec3(textureLod(uMap,vUv+o,0.).r,textureLod(uMap,vUv,0.).g,textureLod(uMap,vUv-o,0.).b);
  vec3 b=textureLod(uBloom,vUv,0.).rgb; float haze=fbm(a*2.6+vec2(uTime*.06,-uTime*.05)); c+=b*(.10+.16*haze)+textureLod(uStreak,vUv,0.).rgb*vec3(.95,.92,1.08)*.34;
  c*=1.-mix(.62,.42,uTop)*smoothstep(.16,1.05,r*1.5); c+=uWhiteOf*uWhite*uWhite*.62; c=pow(max(c,0.),vec3(1./2.2)); vec3 x=max(vec3(0.),c-.72); c=min(c,vec3(.72))+x/(1.+x*2.2)*.78; // whites roll off, as on film
  float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,1.06); c=mix(c,c*c*(3.-2.*c),.16*(1.-uTop)); c+=(hash(gl_FragCoord.xy+fract(uTime)*91.)-.5)*.022; gl_FragColor=vec4(c*uFade,1.); }`,
};

// ---------------------------------------------------------------- from a picture to a solid piece

const load = (src) => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => no(new Error('No picture: ' + src)); i.src = src; });
const pixels = (img, n) => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, n, n); return [c, x, x.getImageData(0, 0, n, n)]; };

/**
 * The shape of a piece from its picture: how deep it is at every point (squared, and below zero outside, so that zero is the outline).
 * Turned pieces are round: at every height as deep as they are wide. A rook's battlements and a bishop's slit are sawn through that round body.
 * A knight's head and a crown aren't turned, so there the depth swells up from the outline, as if it were blown up. `N` is how fine.
 */
function shapeOf(img, N, kind) {
  const H = 4, M = N * H, R = N + 1, data = pixels(img, M)[2].data, at = (x, q) => (x < 0 || q < 0 || x >= M || q >= M ? 0 : data[((M - 1 - q) * M + x) * 4 + 3] / 255), i2 = (x, y) => y * R + x; // y up; the grid has steps of 1 / N
  /** Where the outline runs through row q, near x and going out to that side: what is covered of the pixels there adds up to it exactly. Nearly level edges are taken at half cover. */
  const edge = (x, q, side) => {
    const E = Math.ceil(M / 150 * 1.7); let sum = 0; for (let k = -E; k <= E; k++) sum += at(x + k * side, q);
    if (at(x - E * side, q) > .985 && at(x + E * side, q) < .015) return side > 0 ? x - E + sum : x + E + 1 - sum;
    return x + .5 + side * (at(x, q) - .5) / (at(x, q) - at(x + side, q));
  };
  const sawn = kind === 'r' || kind === 'b', blown = kind === 'n' || kind === 'k', rows = [];
  for (let q = 0; q < M; q++) {
    const runs = [];
    for (let x = 0; x < M; x++) {
      if (at(x, q) <= .5) continue;
      const l = edge(x, q, -1) / H; while (at(x + 1, q) > .5) x++;
      const r = edge(x, q, 1) / H; if (r - l > .6) runs.push([l, r]);
    }
    rows.push(runs);
  }
  let first = rows.findIndex((r) => r.length), last = M - 1; while (last > first && !rows[last].length) last--;
  if (kind !== 'n') { // a small picture leaves a side that should be straight a hair uneven, and light shows that; corners stay as they are
    const whole = rows.map((r) => (r.length === 1 || (sawn && r.length) ? r : null)), W = Array.from({ length: 37 }, (_, k) => Math.exp(-((k / 12) ** 2) / 2));
    const even = [(r) => r[0], (r) => r[r.length - 1]].map((run, side) => whole.map((r, q) => {
      if (!r) return 0; const now = run(r)[side]; let sum = now, all = 1;
      for (const d of [-1, 1]) for (let k = 1, was = now; k <= 36 && whole[q + d * k]; k++) { const v = run(whole[q + d * k])[side]; if (Math.abs(v - was) > 1) break; was = v; sum += v * W[k]; all += W[k]; }
      return lerp(sum / all, now, smooth(.12, .40, Math.abs(sum / all - now)));
    }));
    whole.forEach((r, q) => { if (r) { r[0][0] = even[0][q]; r[r.length - 1][1] = even[1][q]; } });
  }
  let crown = null;
  if (kind === 'r') { // the picture shows its battlements from the front; a real one has them all around, stands level and is hollow
    const open = [], wide = (r) => r[r.length - 1][1] - r[0][0]; for (let q = Math.floor((first + last) / 2); q <= last; q++) if (rows[q].length > 1) open.push(q);
    if (open.length > H * 2) {
      const mid = rows[open[open.length >> 1]], most = Math.max(...open.map((q) => wide(rows[q]))), edge_ = open.findLast((q) => wide(rows[q]) > most * .985), top = open.at(-1);
      for (let q = edge_ + 1; q < M; q++) rows[q] = q > top ? [] : rows[edge_];
      last = top;
      crown = { x: (mid[mid.length - 1][1] + mid[0][0]) / 2, y: open[0] / H, w: (mid[1][0] - mid[0][1]) / 2, r: wide(mid) * .30, floor: (open[0] - (top - open[0]) * .25) / H };
    }
  }
  const F = new Float32Array(M * R), C = new Float32Array(M * R).fill(3), FAR = -110;
  for (let q = 0; q < M; q++) for (let x = 0; x < R; x++) {
    const runs = rows[Math.max(q, first)], i = q * R + x; let v = FAR;
    if (q > last) { F[i] = Math.max(FAR, -Math.abs(F[Math.max(0, 2 * last + 1 - q) * R + x])); continue; }
    if (sawn && runs.length) { v = (x - runs[0][0]) * (runs[runs.length - 1][1] - x); if (q > (first + last) * .42) for (let k = 1; k < runs.length; k++) C[i] = Math.min(C[i], Math.max(-3, runs[k - 1][1] - x, x - runs[k][0])); }
    else for (const [l, r] of runs) v = Math.max(v, (x - l) * (r - x));
    F[i] = Math.max(FAR, v);
  }
  const u = new Float32Array(R * R), cut = new Float32Array(R * R).fill(3), low = first / H, W = []; let all = 0;
  for (let k = -8; k <= 8; k++) all += W[k + 8] = Math.exp(-k * k / 18);
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) { let a = 0, b = 0; for (let k = -8; k < 8; k++) { const q = Math.min(M - 1, Math.max(0, y * H + k)), w = (W[k + 8] + W[k + 9]) / 2; a += F[q * R + x] * w; b += C[q * R + x] * w; } u[i2(x, y)] = a / all; cut[i2(x, y)] = b / all; }
  if (blown) {
    const G = 2 * N + 1, on = new Uint8Array(G * G), p = new Float32Array(G * G), foot = Math.ceil(low * 2);
    for (let y = foot; y < G; y++) for (let x = 0; x < G; x++) on[y * G + x] = at(2 * x - 1, 2 * y - 1) + at(2 * x, 2 * y - 1) + at(2 * x - 1, 2 * y) + at(2 * x, 2 * y) > 2;
    for (let n = 0; n < 250; n++) for (let y = foot; y < G - 1; y++) for (let x = 1 + ((y + n) & 1); x < G - 1; x += 2) { const i = y * G + x; if (on[i]) p[i] += 1.93 * ((p[i - 1] + p[i + 1] + p[i + G] + p[y === foot ? i + G : i - G] + .5) / 4 - p[i]); } // a membrane under pressure
    let ring = []; const seen = on.slice(); for (let i = G; i < G * G - G; i++) if (on[i]) ring.push(i);
    for (let n = 1; n <= 8; n++) { const next = []; for (const i of ring) for (const j of [i - 1, i + 1, i - G, i + G]) if (j >= 0 && j < G * G && !seen[j]) { seen[j] = 1; p[j] = -n * 5; next.push(j); } ring = next; }
    for (let i = 0; i < G * G; i++) if (!seen[i]) p[i] = -45;
    for (let y = 0; y < foot; y++) p.copyWithin(y * G, foot * G, foot * G + G);
    for (const [d, s] of [[1, G], [G, 1], [1, G], [G, 1]]) { const was = p.slice(), g = [.249, .205, .115, .044, .0115]; for (let k = 0; k < G; k++) for (let q = 0; q < G; q++) { let a = 0; for (let e = -4; e <= 4; e++) a += was[k * s + Math.min(G - 1, Math.max(0, q + e)) * d] * g[Math.abs(e)]; p[k * s + q * d] = a; } }
    for (let y = 0; y < R; y++) { const k = smooth(low + N * .12, low + N * .24, y); if (k) for (let x = 0; x < R; x++) u[i2(x, y)] = lerp(u[i2(x, y)], p[2 * y * G + 2 * x] * 1.4, k); }
  }
  for (let i = 0; i < u.length; i++) u[i] /= N * N;
  return { N, R, u, cut, low, i2, crown };
}

/** The surface around that shape, in triangles of about the same size on every side, so its outline is smooth from wherever you look. The foot is cut flat. */
function solid({ N, R, u, cut, low, i2, crown }) {
  const K = Math.ceil(Math.sqrt(u.reduce((a, b) => Math.max(a, b), 0)) * N) + 2, D = 2 * K + 1, f = new Float32Array(R * R * D), idx = (x, y, z) => (z * R + y) * R + x, SAW = .5 / N, FOOT = .5 / N, SOFT = 1.1 / N;
  const meet = (a, b, s = SOFT) => { const h = Math.max(0, s - Math.abs(a - b)) / s; return Math.min(a, b) - h * h * s / 4; }, either = (a, b, s) => -meet(-a, -b, s), share = (a, b) => clamp(.5 + .5 * (b - a) / SOFT); // creases are rounded a little, as on anything that was really made
  const hollow = (c, x, y, z) => Math.max(-3, Math.min(3, meet(meet(c, either(Math.abs(z) - crown.w, crown.y - y, 2), 2), either(Math.hypot(x - crown.x, z) - crown.r, crown.floor - y, 3), 2))); // in cells: with the notches at the sides, and the hollow in the top
  for (let z = 0; z < D; z++) { const h = ((z - K) / N) ** 2; for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) { const c = cut[i2(x, y)]; f[idx(x, y, z)] = meet(meet(u[i2(x, y)] - h, (crown ? hollow(c, x, y, z - K) : c) * SAW), (y - low) * FOOT); } }
  const spot = new Int32Array(R * R * D).fill(-1), pos = [], nor = [], index = [], C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], L = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const read = (g, x, y) => { const X = Math.min(N - 2, Math.max(1, Math.floor(x))), Y = Math.min(N - 2, Math.max(1, Math.floor(y))), a = x - X, b = y - Y; return lerp(lerp(g(i2(X, Y)), g(i2(X + 1, Y)), a), lerp(g(i2(X, Y + 1)), g(i2(X + 1, Y + 1)), a), b); };
  const slope = (g, x, y) => [read((i) => (g[i + 1] - g[i - 1]) / 2, x, y), read((i) => (g[i + R] - g[i - R]) / 2, x, y)];
  for (let z = 0; z < D - 1; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let mask = 0; for (let k = 0; k < 8; k++) if (f[idx(x + C[k][0], y + C[k][1], z + C[k][2])] > 0) mask |= 1 << k;
    if (!mask || mask === 255) continue;
    let X = 0, Y = 0, Z = 0, n = 0;
    for (const [a, b] of L) { if ((mask >> a & 1) === (mask >> b & 1)) continue; const A = C[a], B = C[b], p = f[idx(x + A[0], y + A[1], z + A[2])], q = f[idx(x + B[0], y + B[1], z + B[2])], t = p / (p - q); X += lerp(A[0], B[0], t); Y += lerp(A[1], B[1], t); Z += lerp(A[2], B[2], t); n++; }
    X = x + X / n; Y = y + Y / n; Z = (z + Z / n - K) / N; spot[idx(x, y, z)] = pos.length / 3; pos.push(X / N - .5, (Y - low) / N, Z);
    const deep = read((i) => u[i], X, Y) - Z * Z, saw = read((i) => cut[i], X, Y) * SAW, foot = (Y - low) * FOOT, a = share(deep, saw), b = share(meet(deep, saw), foot), s1 = slope(u, X, Y), s2 = slope(cut, X, Y);
    const m = [-(s1[0] * a + s2[0] * SAW * (1 - a)) * N * b, -(s1[1] * a + s2[1] * SAW * (1 - a)) * N * b - FOOT * N * (1 - b), 2 * Z * a * b];
    if (crown && Y > crown.floor - 3) { const F = (x, y, z) => meet(read((i) => u[i], x, y) - (z / N) ** 2, hollow(read((i) => cut[i], x, y), x, y, z) * SAW), z = Z * N, e = .6; m[0] = F(X - e, Y, z) - F(X + e, Y, z); m[1] = F(X, Y - e, z) - F(X, Y + e, z); m[2] = F(X, Y, z - e) - F(X, Y, z + e); }
    const l = Math.hypot(...m) || 1; nor.push(m[0] / l, m[1] / l, m[2] / l);
  }
  const quad = (a, b, c, d, turned) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (turned) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d); };
  for (let z = 1; z < D - 1; z++) for (let y = 1; y < N; y++) for (let x = 1; x < N; x++) {
    const p = f[idx(x, y, z)] > 0;
    if (p !== f[idx(x + 1, y, z)] > 0) quad(spot[idx(x, y - 1, z - 1)], spot[idx(x, y, z - 1)], spot[idx(x, y, z)], spot[idx(x, y - 1, z)], !p);
    if (p !== f[idx(x, y + 1, z)] > 0) quad(spot[idx(x - 1, y, z - 1)], spot[idx(x - 1, y, z)], spot[idx(x, y, z)], spot[idx(x, y, z - 1)], !p);
    if (p !== f[idx(x, y, z + 1)] > 0) quad(spot[idx(x - 1, y - 1, z)], spot[idx(x, y - 1, z)], spot[idx(x, y, z)], spot[idx(x - 1, y, z)], !p);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(nor), 3)); g.setIndex(new T.BufferAttribute(new Uint32Array(index), 1));
  return g;
}

/**
 * What a piece is made of: its picture without the outline, of which the dark line would smear over the sides. The sets are drawings, with their
 * shadows painted in. Here the light does that, so only the colour is taken: on a turned piece by its height, on a knight's head with the
 * lines that draw it. Lines become fine relief, in the fourth channel.
 */
function skin(img, kind, S = 384, line = .030) {
  const p = pixels(img, S)[2].data, e = Math.round(S * line), far = new Int32Array(S * S).fill(-1), inside = new Uint8Array(S * S), depth = new Uint16Array(S * S);
  let ring = [];
  for (let i = 0; i < S * S; i++) if (!(inside[i] = p[i * 4 + 3] > 200)) ring.push(i);
  for (let n = 1; n <= e && ring.length; n++) { const next = []; for (const i of ring) for (const j of n % 2 ? [i - 1, i + 1, i - S, i + S] : [i - 1, i + 1, i - S, i + S, i - S - 1, i - S + 1, i + S - 1, i + S + 1]) if (j >= 0 && j < S * S && inside[j] && !depth[j]) { depth[j] = n; next.push(j); } ring = next; } // as far to every side, or bits of the line stay behind in the corners
  ring = [];
  for (let i = 0; i < S * S; i++) if (inside[i] && !depth[i]) { far[i] = i; ring.push(i); }
  if (ring.length < S) for (let i = 0; i < S * S; i++) if (inside[i] && far[i] < 0) { far[i] = i; ring.push(i); } // drawn in lines only
  for (let n = 0; n < S && ring.length; n++) { const next = []; for (const i of ring) for (const j of [i - 1, i + 1, i - S, i + S, i - S - 1, i - S + 1, i + S - 1, i + S + 1]) if (j >= 0 && j < S * S && far[j] < 0) { far[j] = far[i]; next.push(j); } ring = next; }
  const lum = new Float32Array(S * S), soft = (a, w) => { for (const [d, turns] of [[1, S], [S, 1]]) { const b = a.slice(); for (let k = 0; k < S; k++) { let sum = 0; const at = (q) => k * turns + Math.min(S - 1, Math.max(0, q)) * d; for (let q = -w; q <= w; q++) sum += b[at(q)]; for (let q = 0; q < S; q++) { a[at(q)] = sum / (2 * w + 1); sum += b[at(q + w + 1)] - b[at(q - w)]; } } } return a; };
  const ink = new Uint8Array(S * S * 3), light = (k) => (p[k] * .3 + p[k + 1] * .59 + p[k + 2] * .11) / 255, dye = (i, [r, g, b], k) => { ink[i * 3] += (r - ink[i * 3]) * k; ink[i * 3 + 1] += (g - ink[i * 3 + 1]) * k; ink[i * 3 + 2] += (b - ink[i * 3 + 2]) * k; };
  const bins = new Map(), body = (i) => inside[i] && !depth[i];
  for (let i = 0; i < S * S; i++) {
    const k = far[i] * 4; for (let c = 0; c < 3; c++) ink[i * 3 + c] = p[k + c]; if (!body(i)) continue;
    const b = Math.round(light(i * 4) * 40), was = bins.get(b) ?? [0, 0, 0, 0];
    was[0]++; for (let c = 0; c < 3; c++) was[c + 1] += p[i * 4 + c]; bins.set(b, was);
  }
  if (bins.size) {
    const [n, ...sum] = [...bins.values()].reduce((a, b) => (b[0] > a[0] ? b : a)), most = sum.map((v) => v / n), l = (most[0] * .3 + most[1] * .59 + most[2] * .11) / 255;
    if (kind === 'n') { const a = .10 + .12 * l; for (let i = 0; i < S * S; i++) dye(i, most, .9 * (1 - smooth(a, a + .10, Math.abs(light(far[i] * 4) - l)))); }
    { const foot = (depth.findLastIndex((d, i) => inside[i]) / S) / S; // a knight only stands on a turned foot
      const rows = Array.from({ length: S }, (_, y) => { const row = []; for (let x = 0; x < S; x++) if (body(y * S + x)) row.push(y * S + x); return row.length < 4 ? null : row.sort((a, b) => light(a * 4) - light(b * 4))[row.length >> 1] * 4; });
      const calm = rows.map((_, y) => { const near = rows.slice(Math.max(0, y - 2 * e), y + 2 * e + 1).filter((k) => k !== null).sort((a, b) => light(a) - light(b)); return near.length ? near[near.length >> 1] : null; }); // a line across is thinner than that
      const known = calm.map((k, y) => (k === null ? null : y)).filter((y) => y !== null);
      for (let y = 0; y < S; y++) { const mix_ = [0, 0, 0]; let n = 0; for (let d = -4; d <= 4; d++) { const k = calm[Math.min(known.at(-1), Math.max(known[0], y + d))]; if (k !== null) { n++; for (let c = 0; c < 3; c++) mix_[c] += p[k + c]; } } const k = kind === 'n' ? smooth(foot - .25, foot - .20, y / S) : 1; if (k) for (let x = 0; x < S; x++) dye(y * S + x, n ? mix_.map((v) => v / n) : most, k); }
    }
  }
  for (let i = 0; i < S * S; i++) lum[i] = (ink[i * 3] * .3 + ink[i * 3 + 1] * .59 + ink[i * 3 + 2] * .11) / 255;
  const fine = soft(lum.slice(), 1), wide = soft(soft(lum.slice(), 7), 7), out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x, o = ((S - 1 - y) * S + x) * 4; for (let c = 0; c < 3; c++) out[o + c] = ink[i * 3 + c]; out[o + 3] = 255 * clamp(.5 + (fine[i] - wide[i]) * 1.6); }
  return new T.DataTexture(out, S, S);
}

/** `shapes` keeps what is made: most sets draw black and white in one outline, and then one shape does for both. */
async function carve(url, detail, shapes) {
  const img = await load(url), kind = url.match(/[wb]([kqrbnp])\.\w+$/)?.[1], ink = pixels(img, 48)[2].data, was = shapes[kind];
  let off = 0; if (was) for (let i = 3; i < ink.length; i += 4) off += Math.abs(ink[i] - was.ink[i]);
  const same = was && off < 48 * 48 * 255 * .004 ? was : null, form = same?.form ?? shapeOf(img, detail, kind), pad = form.low / form.N, body = same?.body ?? solid(form);
  if (!same) shapes[kind] = { ink, form, body };
  const soft = document.createElement('canvas'), high = new Float32Array(form.R * form.R);
  soft.width = soft.height = 96;
  const s2 = soft.getContext('2d');
  s2.filter = 'blur(3.4px)';
  s2.drawImage(img, 14, 14, 68, 68);
  for (let i = 0; i < high.length; i++) high[i] = Math.sqrt(Math.max(0, form.u[i]));
  const face = new T.CanvasTexture(pixels(img, 384)[0]), map = skin(img, kind), shade = new T.CanvasTexture(soft), deep_ = new T.DataTexture(high, form.R, form.R, T.RedFormat, T.FloatType);
  for (const t of [face, map, shade]) { t.colorSpace = T.NoColorSpace; t.premultiplyAlpha = false; t.generateMipmaps = true; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true; }
  deep_.needsUpdate = true;
  return { body, face, map, shade, high: deep_, pad };
}

/** A square plate broken into cells. Each is a prism; the picture decides which part of it is there, and the piece how thick. */
function broken(pad) {
  const seeds = [], n = 72;
  for (let i = 0; i < n; i++) { // each as far from the others as a few tries allow, so the pieces are chunks and not planks
    let best = null, far = -1;
    for (let t = 0; t < 14; t++) { const x = .06 + .88 * chance(i * 17 + t, 3), y = .02 + .96 * chance(i * 17 + t, 9), d = Math.min(...seeds.map(([a, b]) => (a - x) ** 2 + (b - y) ** 2), 1); if (d > far) { far = d; best = [x, y]; } }
    seeds.push(best);
  }
  const pos = [], nor = [], cell = [], spin = [];
  seeds.forEach(([sx, sy], i) => {
    let poly = [[0, 0], [1, 0], [1, 1], [0, 1]];
    seeds.forEach(([ox, oy], j) => {
      if (i === j || !poly.length) return;
      const mx = (sx + ox) / 2, my = (sy + oy) / 2, nx = ox - sx, ny = oy - sy, side = ([x, y]) => (x - mx) * nx + (y - my) * ny, out = [];
      poly.forEach((a, k) => { const b = poly[(k + 1) % poly.length], p = side(a), q = side(b); if (p <= 0) out.push(a); if ((p < 0) !== (q < 0)) { const t = p / (p - q); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } });
      poly = out;
    });
    if (poly.length < 3) return;
    const cut = [-1, -.42 + .3 * chance(i, 61), .12 + .3 * chance(i, 71), 1]; // from the front to the back it is several chunks as well
    for (let c = 0; c < 3; c++) {
      const lo = cut[c], hi = cut[c + 1], a = [sx - .5, sy - pad, chance(i, 21 + c) * .98 + c], r = [chance(i, 31 + c), chance(i, 41 + c), chance(i, 51 + c)];
      const put = (p, z, normal) => { pos.push(p[0] - .5, p[1] - pad, z); nor.push(...normal); cell.push(...a); spin.push(...r); };
      for (let k = 1; k < poly.length - 1; k++) { for (const p of [poly[0], poly[k], poly[k + 1]]) put(p, hi, [0, 0, 1]); for (const p of [poly[0], poly[k + 1], poly[k]]) put(p, lo, [0, 0, -1]); }
      poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, m = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l, 0]; for (const [e, z] of [[p, lo], [q, lo], [q, hi], [p, lo], [q, hi], [p, hi]]) put(e, z, m); });
    }
  });
  for (const [of, wide] of [[9, .76], [12, .5]]) for (let i = 0; i < 72; i++) { // the face of a clean cut, laid along the line of the cut by the shader, and the foot
    const a = (i / 36 - 1) * wide, b = ((i + 1) / 36 - 1) * wide;
    for (const [x, z] of [[a, -1], [b, -1], [b, 1], [a, -1], [b, 1], [a, 1]]) { pos.push(x, 0, z); nor.push(0, -1, 0); cell.push(of === 9 ? 0 : (a + b) / 2, of === 9 ? .42 : .02, of); spin.push(.5, .5, .5); }
  }
  const g = new T.BufferGeometry();
  for (const [k, d] of [['position', pos], ['normal', nor], ['aCell', cell], ['aSpin', spin]]) g.setAttribute(k, new T.BufferAttribute(new Float32Array(d), 3));
  return g;
}

/** A star, a mark of doubt or an error, for the corner of a square. */
function badge(kind, color) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d');
  c.width = c.height = 128;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(64, 64, 52, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff';
  if (kind === 'star') { ctx.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 14 : 33, a = -Math.PI / 2 + i * Math.PI / 5; ctx.lineTo(64 + r * Math.cos(a), 66 + r * Math.sin(a)); } ctx.fill(); }
  else { ctx.font = '700 66px "Hanken Grotesk", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(kind, 64, 70); }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.NoColorSpace;
  return t;
}

// ---------------------------------------------------------------- the stage

/** The rim: a profile, from the board's edge out and down to the floor, taken around the square. */
function rimOf() {
  const line = [[4, 0], [4.012, .030], [4.040, .045], [4.075, .047], [4.080, .038], [4.090, .038], [4.095, .047], [4.30, .047], [4.345, .034], [4.37, .004], [4.375, -.035], [4.375, -LOW]], pos = [], nor = [];
  for (let i = 0; i < line.length - 1; i++) {
    const [[a, h], [b, g]] = [line[i], line[i + 1]], l = Math.hypot(b - a, g - h), nx = -(g - h) / l, ny = (b - a) / l;
    for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const p = (r, y, s) => [x * r - z * s * r, y, z * r + x * s * r]; for (const v of [p(a, h, -1), p(a, h, 1), p(b, g, 1), p(a, h, -1), p(b, g, 1), p(b, g, -1)]) { pos.push(...v); nor.push(x * nx, ny, z * nx); } }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(nor), 3));
  return g;
}

/**
 * `men` is a Map of 'x,y' (from the top left) to a piece ('wn'); `face` gives a piece's picture; `calm` for reduced motion:
 * no camera, no flashes. `tones` is a colour per kind of piece, for rooms that have none of their own. `room` is where it plays:
 * { id: a theme, board: a surface and its colours as in RookBoards.mount, tone }, and `surface` is RookBoards.surface.
 */
export async function openStage(canvas, { men, face, tones, room, surface, calm = false, detail = 112 }) {
  const kinds = {}, all = ['w', 'b'].flatMap((c) => [...'pnbrqk'].map((k) => c + k));
  const shapes = {};
  await Promise.all(all.map(async (m) => { kinds[m] = await carve(face(m), detail, shapes); }));
  const gl = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance' });
  gl.outputColorSpace = T.LinearSRGBColorSpace; // light adds up as light, and the last step turns it into a picture
  gl.toneMapping = T.NoToneMapping;
  gl.autoClear = false;
  gl.debug.checkShaderErrors = Boolean(globalThis.ROOK_CHECK); // asking for errors would make every shader wait for the last

  const own = [], keep = (x) => { own.push(x); return x; };
  const v3 = (n) => Array.from({ length: n }, () => new T.Vector3()), v4 = (n) => Array.from({ length: n }, () => new T.Vector4()), val = (value) => ({ value });
  const blank = keep(new T.DataTexture(new Float32Array([1]), 1, 1, T.RedFormat, T.FloatType)); blank.needsUpdate = true;
  const lit = { uLightAt: val(v4(LIGHTS)), uLightOf: val(v3(LIGHTS)), uSpot: val(new T.Vector4(0, 0, 5, 1)), uTime: val(0), uDoom: val(0), uTop: val(1), uEye: val(new T.Vector3()), uFlip: val(new T.Vector2()),
    uKey: val(new T.Vector3(0, 1, 0)), uKeyOf: val(new T.Vector3()), uUpOf: val(new T.Vector3()), uDownOf: val(new T.Vector3()), uShade: val(blank), uVeil: val(null), uShadeAt: val(new T.Matrix4()), uEnv: val(null), uWave: val(new T.Vector4()), uWaveOf: val(new T.Vector3()) };
  const shader = (vertexShader, fragmentShader, uniforms, more = {}) => keep(new T.ShaderMaterial({ vertexShader, fragmentShader, uniforms, ...more }));
  const glow = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor };
  const over = { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor };

  const world = new T.Scene(), sky = new T.Scene(), cast = new T.Group(), camera = new T.PerspectiveCamera(32, 1, .25, 90), sun = new T.OrthographicCamera(-7.4, 7.4, 7.4, -7.4, 1, 24);
  world.add(cast);

  // ---- what lies still: the board, its rim and the floor
  const ground = { ...lit, uMirror: val(null), uRes: val(new T.Vector2()), uShine: val(0), uMark: val(v4(MARKS)), uMarkOf: val(v3(MARKS)), uN: val(8), uLamp: val(new T.Vector3(4, 4, 1)),
    uRing: val(v4(3)), uRingOf: val(v3(3)), uLane: val(v4(2)), uLaneOf: val(v4(2)), uReach: val(new Float32Array(8)), uReachOf: val(new T.Vector4()) };
  const plane = keep(new T.PlaneGeometry(8, 8)), wide = keep(new T.PlaneGeometry(150, 150)), open_ = val(0);
  const floorOf = { ...lit, uUnder: val(null), uRes: ground.uRes, uGround: val(v4(2)), uHow: val(v4(2)), uOpen: open_ };
  const floor = new T.Mesh(wide, shader(BOARD_V, FLOOR_F, floorOf, over)), rimLit = { ...lit, uRim: val(v4(2)), uRimLine: val(v3(2)), uOpen: open_ }, rim = new T.Mesh(keep(rimOf()), shader(RIM_V, RIM_F, rimLit, { side: T.DoubleSide }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -LOW; floor.renderOrder = -3; rim.frustumCulled = false;
  world.add(floor); cast.add(rim);

  // one triangle behind everything, and in front of the lens
  const tri = keep(new T.BufferGeometry());
  tri.setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  tri.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  const full = (f, u, more = {}) => { const m = new T.Mesh(tri, shader(FULL_V, f, u, { depthTest: false, depthWrite: false, ...more })); m.frustumCulled = false; return m; };
  const air = { uRight: val(new T.Vector3()), uUp: val(new T.Vector3()), uFore: val(new T.Vector3()), uLens: val(new T.Vector2()), uTime: lit.uTime, uMoon: val(0), uDoom: lit.uDoom, uTop: lit.uTop, uKey: lit.uKey, uKeyOf: lit.uKeyOf, uUpOf: lit.uUpOf, uDownOf: lit.uDownOf, uEdgeOf: val(new T.Vector3()), uWrap: val(0), uVeil: lit.uVeil, uSide: val(0), uGlow: val(new T.Vector4(0, 0, 1, 0)), uGlowOf: val(new T.Vector3()) };

  // what floats in the air: the old room's and the new one's
  const COUNT = 900, seeds = new Float32Array(COUNT * 4).map((_, i) => chance(i, 77)), motes = keep(new T.BufferGeometry()), scale = val(1), lens_ = { uFocus: val(9), uSoft: val(0) };
  motes.setAttribute('position', new T.BufferAttribute(new Float32Array(COUNT * 3), 3)); motes.setAttribute('aSeed', new T.BufferAttribute(seeds, 4));
  const airs = [0, 1].map(() => { const m = new T.Points(motes, shader(AIR_V, AIR_F, { uTime: lit.uTime, uScale: scale, ...lens_, uKind: val(0), uMany: val(0), uBig: val(1), uLit: val(0), uTone: val(new T.Vector3()) }, { ...over, depthWrite: false })); m.frustumCulled = false; m.renderOrder = 8; world.add(m); return m; });

  // ---- rooms: made once each, and one flows into the next
  const made = {};
  function make({ id, board, tone = null }) {
    const r = ROOMS[id] ?? ROOMS.carbon, key = `${id}|${board.id}|${board.c}|${board.light}`;
    if (made[key]) return Object.assign(made[key], { tone });
    const [az, el, hex, strong] = r.key, on = boardOf(surface(board.id), SLOPE[board.id]), g = GLOSS[board.id] ?? [.9, .25];
    const m = made[key] = { id, r, tone, board_: board, key: new T.Vector3(Math.sin(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), -Math.cos(az * DEG) * Math.cos(el * DEG)), keyOf: rgb(hex).multiplyScalar(strong), up: rgb(r.fill[0]), down: rgb(r.fill[1]), edge: rgb(r.edge[0]).multiplyScalar(r.edge[1]),
      board: new T.Mesh(plane, shader(BOARD_V, on, { ...ground, uA: val(flat(board.c[0])), uB: val(flat(board.c[1])), uC: val(flat(board.light ?? '#ffffff')), uHue: val(board.own ? .3 : 1), uGloss: val(new T.Vector2(...g)), uPart: val(0) })),
      sky: full(roomOf(skyOf(id)), { ...air, uK: val(1) }, { transparent: true, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor }) };
    m.board.rotation.x = -Math.PI / 2; m.board.renderOrder = -2; m.board.visible = m.sky.visible = false; m.sky.renderOrder = 1;
    world.add(m.board); sky.add(m.sky);
    return m;
  }
  function furnish(m, k) { // its floor, rim and air as number `k`
    const { r } = m, c = rgb(r.floor[0]), e = rgb(r.rim[0]);
    floorOf.uGround.value[k].set(c.x, c.y, c.z, r.floor[1]); floorOf.uHow.value[k].set(r.floor[2], r.floor[3], 0, 0);
    rimLit.uRim.value[k].set(e.x, e.y, e.z, r.rim[1]); rimLit.uRimLine.value[k].copy(r.rim[2] ? rgb(r.rim[2]) : V.set(0, 0, 0));
    const u = airs[k].material.uniforms; u.uKind.value = r.air[0]; u.uTone.value.copy(rgb(r.air[1])); u.uMany.value = r.air[2]; u.uBig.value = r.air[3];
  }
  let here = null, next = null, stormy = null;
  const toneOf = (man) => { const { tone, r } = next?.to ?? here; return tone === 'piece' ? tones[man[1]] : tone ?? r.light ?? tones[man[1]]; };
  /** Light runs out from x, z, and behind it is another room. */
  function enter(where, { x = 0, z = 0, long = 1.7, light = null } = {}) {
    if (next) settle();
    const to = make(where);
    if (to === here) return;
    furnish(to, 1); to.board.material.uniforms.uPart.value = 1; to.board.visible = to.sky.visible = true; to.sky.renderOrder = 2; here.sky.renderOrder = 1;
    next = { to, x, z, long, at: now }; lit.uWaveOf.value.copy(rgb(light ?? (to.tone === 'piece' ? null : to.tone) ?? to.r.light ?? '#e9e2ff'));
  }
  function settle() {
    here.board.visible = here.sky.visible = false; here = next.to; next = null;
    here.board.material.uniforms.uPart.value = 0; here.sky.renderOrder = 1; here.sky.material.uniforms.uK.value = 1; furnish(here, 0); lit.uWave.value.w = 0;
  }
  /** Where the change is now, and the light of the room between the two. */
  function rooms() {
    let k = 0;
    if (next) { const q = clamp((now - next.at) / next.long); if (q >= 1) settle(); else { lit.uWave.value.set(next.x, next.z, .25 + 7 * q + 52 * q ** 3, 1); k = smooth(.20, .70, q); next.to.sky.material.uniforms.uK.value = k; } }
    const a = here, b = next?.to ?? here, mix = (to, p, q) => to.copy(p).lerp(q, k);
    mix(lit.uKey.value, a.key, b.key).normalize(); mix(lit.uKeyOf.value, a.keyOf, b.keyOf); mix(lit.uUpOf.value, a.up, b.up); mix(lit.uDownOf.value, a.down, b.down); mix(air.uEdgeOf.value, a.edge, b.edge);
    const clear_ = 1 - lit.uTop.value * .75; airs[0].material.uniforms.uLit.value = (1 - k) * clear_; airs[1].material.uniforms.uLit.value = next ? k * clear_ : 0; airs[1].visible = Boolean(next);
    if (stormy) { stormy.sky.visible = lit.uDoom.value > .01; stormy.sky.renderOrder = 3; stormy.sky.material.uniforms.uK.value = lit.uDoom.value; }
  }

  // ---- pieces
  const plate = keep(new T.PlaneGeometry(96 / 68, 96 / 68)), sheets = {};
  const sheet = (k) => (sheets[k] ??= (() => { const g = keep(new T.PlaneGeometry(1, 1)); g.translate(0, .5 - kinds[k].pad, 0); return g; })());
  const crowd = new Set();
  function put(man, x, y) {
    const k = kinds[man], own2 = { uHot: val(0), uLit: val(1), uTone: val(rgb(toneOf(man))), uBase: val(new T.Vector3()) };
    const mesh = new T.Mesh(k.body, shader(MAN_V, MAN_F, { ...lit, ...own2, uMap: val(k.map), uFace: val(k.face), uPad: val(k.pad), uBlack: val(man[0] === 'b' ? 1 : 0), uShard: val(0), uPush: val(new T.Vector3()) }));
    const shade = new T.Mesh(plate, shader(FLAT_V, SHADE_F, { uMap: val(k.shade), uLit: val(.7), uRise: val(0) }, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 }));
    for (const m of [mesh, shade]) { m.matrixAutoUpdate = false; m.frustumCulled = false; }
    shade.renderOrder = -1;
    cast.add(mesh); world.add(shade);
    const p = { man, k, x, y, mesh, shade, u: own2, rise: 0, fly: null, hot: 0, fall: null, tag: null, turn: 0 };
    crowd.add(p);
    return p;
  }
  function drop(p) { crowd.delete(p); cast.remove(p.mesh); world.remove(p.shade); p.mesh.material.dispose(); p.shade.material.dispose(); if (p.tag) { cast.remove(p.tag); p.tag = null; } }
  const manAt = (x, y) => [...crowd].find((p) => p.x === x && p.y === y);

  const M = new T.Matrix4(), M2 = new T.Matrix4(), E = new T.Euler(), V = new T.Vector3();
  /** Where a piece is at film time `t`: on its square, or on its way. */
  function pose(p, t) {
    const f = p.fly;
    if (!f || t >= f.at + f.long) return { x: p.x - 3.5, z: p.y - 3.5, h: 0, lean: 0, spin: 0 };
    const q = clamp((t - f.at) / f.long), u = q < .5 ? 4 * q ** 3 : 1 - ((-2 * q + 2) ** 3) / 2, up = Math.sin(Math.PI * clamp(q ** .82)) ** .85;
    return { x: lerp(f.x, p.x, u) - 3.5, z: lerp(f.y, p.y, u) - 3.5, h: up * f.high, lean: Math.sin(Math.PI * q) * f.lean, spin: f.spin * smooth(.08, .86, q) };
  }
  /** Lying on the board as a relief (rise 0) or standing on it (1). */
  function stand(p, at, rise, out) {
    const d = lerp(.46, 1, rise), big = lerp(1, TALL, rise), foot = lerp(.5 - p.k.pad, 0, rise);
    out.makeTranslation(at.x, at.h + .002, at.z + foot);
    if (p.turn) out.multiply(M2.makeRotationY(p.turn * rise));
    out.multiply(M2.makeRotationX(-(1 - rise) * Math.PI / 2));
    if (p.fall) out.multiply(M2.makeTranslation(p.fall.side * .30, 0, 0)).multiply(M2.makeRotationZ(-p.fall.side * p.fall.lean)).multiply(M2.makeTranslation(-p.fall.side * .30, 0, 0));
    if (at.lean || at.spin) out.multiply(M2.makeTranslation(0, .42, 0)).multiply(M2.makeRotationFromEuler(E.set(0, at.spin, at.lean))).multiply(M2.makeTranslation(0, -.42, 0));
    return out.multiply(M2.makeScale(big, big, big * d));
  }

  // ---- copies of a piece along its way
  const TRAIL = 26, ghosts = Array.from({ length: TRAIL }, () => { const g = new T.Mesh(plate, shader(MAN_V, GHOST_F, { uMap: val(null), uPad: val(0), uTone: val(new T.Vector3()), uLit: val(0), uShard: val(0), uPush: val(new T.Vector3()), uFlip: lit.uFlip }, { ...glow, blendDst: T.OneMinusSrcAlphaFactor, side: T.DoubleSide })); g.matrixAutoUpdate = false; g.frustumCulled = false; g.visible = false; world.add(g); return g; });
  // ---- a captured piece in pieces
  const wrecks = [], cells = {};
  /** `by` is the kind of piece that takes it: each has its own way. */
  function shatter(p, push, tone, by = 'r') {
    const g = (cells[p.k.pad] ??= keep(broken(p.k.pad)));
    const u = { ...lit, uMap: val(p.k.map), uFace: val(p.k.face), uHigh: val(p.k.high), uPad: val(p.k.pad), uBlack: val(p.man[0] === 'b' ? 1 : 0), uShard: val(0), uPush: val(push), uHot: val(.5), uWay: val('pnbrqk'.indexOf(by)), uLuck: val(new T.Vector3(R(), R(), R())), uCut: val(new T.Vector2(push.x < 0 ? -.53 : .53, .85)), uMid: val(new T.Vector2(.5, p.k.pad + .42)), uHalf: val(0), uLit: val(1), uTone: val(rgb(tone)), uBase: val(p.u.uBase.value.clone()) };
    for (const half of by === 'b' ? [1, -1] : [0]) {
      const own = half ? { ...u, uHalf: val(half) } : u, m = new T.Mesh(g, shader(MAN_V, MAN_F, own, { defines: { SHARDS: 1 }, side: T.DoubleSide }));
      m.matrixAutoUpdate = false; m.frustumCulled = false; m.matrix.copy(p.mesh.matrix);
      cast.add(m);
      wrecks.push({ m, u: own, at: now, glow: by === 'q' ? 1.6 : 9 }); // a queen leaves light, so it stays hot for longer
    }
  }
  // ---- sparks
  const MANY = 2600, at4 = () => { const a = new T.BufferAttribute(new Float32Array(MANY * 4), 4); a.setUsage(T.DynamicDrawUsage); return a; };
  const bits = keep(new T.BufferGeometry()), aFrom = at4(), aTo = at4(), aLook = at4();
  bits.setAttribute('position', new T.BufferAttribute(new Float32Array(MANY * 3), 3)); bits.setAttribute('aFrom', aFrom); bits.setAttribute('aTo', aTo); bits.setAttribute('aLook', aLook);
  const cloud = new T.Points(bits, shader(SPARK_V, SPARK_F, { uTime: lit.uTime, uScale: scale }, { ...glow, depthTest: true }));
  cloud.frustumCulled = false; cloud.renderOrder = 6;
  world.add(cloud);
  let slot = 0, seed = 1;
  const R = () => chance((seed += 1), 4.7);
  function spark(x, y, z, vx, vy, vz, born, life, size, color, bright = 1) { if (R() > .4) return; const i = slot; slot = (slot + 1) % MANY; aFrom.setXYZW(i, x, y, z, born); aTo.setXYZW(i, vx, vy, vz, life); aLook.setXYZW(i, color.x * bright, color.y * bright, color.z * bright, size); aFrom.needsUpdate = aTo.needsUpdate = aLook.needsUpdate = true; }
  /** Sparks off a square: up, away from the board's front edge, and with `push` the way the blow went. */
  function burst(x, z, color, n, { push = null, up = 1, last = 1, wide = .5, late = 0 } = {}) {
    const c = rgb(color);
    for (let i = 0; i < n; i++) { const a = R() * TAU, r = Math.sqrt(R()) * wide, out = .5 + 1.4 * R(), size = .022 + .075 * R() ** 5; spark(x + Math.cos(a) * r, .05 + R() * .4, z + Math.sin(a) * r, Math.cos(a) * out * .7 + (push ? push.x * (.5 + 2 * R()) : 0), (.8 + 2.6 * R()) * up, Math.sin(a) * out * .7 - .9 * R() * up + (push ? push.z * (.5 + 2 * R()) : 0), now + late + R() * .10, (.7 + 1.5 * R()) * last, size, c); }
  }

  // ---- lightning, and the light that gives check: ribbons that face the camera
  const ROOM = 900, ribbon = keep(new T.BufferGeometry()), rp = new T.BufferAttribute(new Float32Array(ROOM * 18), 3), ru = new T.BufferAttribute(new Float32Array(ROOM * 12), 2);
  rp.setUsage(T.DynamicDrawUsage); ru.setUsage(T.DynamicDrawUsage); ribbon.setAttribute('position', rp); ribbon.setAttribute('uv', ru);
  const boltOf = { uTone: val(new T.Vector3(1, .2, .4)), uLit: val(1) }, bolts = new T.Mesh(ribbon, shader(FLAT_V, BOLT_F, boltOf, { ...glow, side: T.DoubleSide }));
  bolts.frustumCulled = false; bolts.renderOrder = 7;
  world.add(bolts);
  let quads = 0;
  const A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3(), D = new T.Vector3();
  function strip(path, w) {
    for (let i = 0; i < path.length - 1 && quads < ROOM; i++) {
      const a = path[i], b = path[i + 1], wa = w * (1 - .55 * i / path.length), n = D.copy(b).sub(a).cross(C.copy(camera.position).sub(a)).normalize();
      const p = [A.copy(a).addScaledVector(n, wa).toArray(), A.copy(a).addScaledVector(n, -wa).toArray(), B.copy(b).addScaledVector(n, wa).toArray(), B.copy(b).addScaledVector(n, -wa).toArray()];
      [[0, 0], [1, 1], [2, 0], [2, 0], [1, 1], [3, 1]].forEach(([k, s], j) => { rp.setXYZ(quads * 6 + j, ...p[k]); ru.setXY(quads * 6 + j, s, .5); });
      quads++;
    }
  }
  function jagged(from, to, wild, s, n = 15) {
    const out = [];
    for (let i = 0; i <= n; i++) { const u = i / n, k = wild * Math.sin(Math.PI * clamp(u * .92 + .04)); out.push(new T.Vector3().copy(from).lerp(to, u).add(V.set((chance(s, i) - .5) * k, (chance(s, i + 40) - .5) * k * .5, (chance(s, i + 80) - .5) * k))); }
    return out;
  }
  const auraOf = { uTone: val(new T.Vector3()), uLit: val(0), uTime: lit.uTime }, aura = new T.Mesh(keep(new T.PlaneGeometry(2.2, 2.5)), shader(FLAT_V, AURA_F, auraOf, { ...glow, side: T.DoubleSide }));
  aura.visible = false; aura.renderOrder = 5;
  world.add(aura);

  // ---- pictures of the picture: who is in the light's way, the room all around, the mirrors in the board and the floor, and light that spreads in the lens
  const target = (o = {}, w = 4, h = 4) => keep(new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, ...o }));
  const depth = () => { const t = keep(new T.DepthTexture(4, 4)); t.type = T.UnsignedIntType; t.minFilter = t.magFilter = T.NearestFilter; return t; };
  const SHADE = 2048, shadeMap = target({ depthBuffer: true, depthTexture: depth(), type: T.UnsignedByteType }, SHADE, SHADE), env = target({ generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, wrapS: T.RepeatWrapping }, 512, 256), veil = target({ wrapS: T.RepeatWrapping }, 96, 2);
  const film = target({ depthBuffer: true, samples: 4, depthTexture: depth() }), sharp = target(), mirror = target({ depthBuffer: true }), under = target({ depthBuffer: true }), chain = Array.from({ length: 6 }, () => target()), back = Array.from({ length: 5 }, () => target()), rays = [target(), target()];
  ground.uMirror.value = mirror.texture; floorOf.uUnder.value = under.texture; lit.uEnv.value = env.texture; lit.uVeil.value = veil.texture;
  const lens = new T.Scene(), eye = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1), passes = {}, px = () => val(new T.Vector2()), tex = () => val(null);
  for (const [k, u] of Object.entries({ bright: { uMap: tex(), uPx: px() }, down: { uMap: tex(), uPx: px() }, up: { uMap: tex(), uAdd: tex(), uPx: px(), uK: val(1) }, streak: { uMap: tex(), uPx: px() },
    focus: { uMap: tex(), uDeep: tex(), uPx: px(), uRange: px(), uFocus: val(9), uSoft: val(0), uMost: val(1), uStep: val(1.5), uTurn: val(0) },
    last: { uMap: tex(), uBloom: tex(), uStreak: tex(), uRes: px(), uTime: lit.uTime, uTop: lit.uTop, uFringe: val(0), uWhite: val(0), uWhiteOf: val(new T.Vector3(1, 1, 1)), uFade: val(0) } })) passes[k] = full(POST[k], u);
  const run = (k, to, set) => { const u = passes[k].material.uniforms; for (const n in set) { if (u[n].value?.isVector2) u[n].value.set(...set[n]); else u[n].value = set[n]; } lens.children.length = 0; lens.children.push(passes[k]); gl.setRenderTarget(to); gl.render(lens, eye); };

  let width = 0, height = 0, share = 1, fine = 860; // `fine`: how closely the blur looks
  let most_ = 3.4e6;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    const most = Math.sqrt(most_ / (w * h * devicePixelRatio ** 2)), k = devicePixelRatio * Math.min(1, most) * share;
    width = Math.round(w * k); height = Math.round(h * k);
    gl.setPixelRatio(1); gl.setSize(width, height, false);
    film.setSize(width, height); sharp.setSize(width, height); mirror.setSize(width >> 1, height >> 1); under.setSize(width >> 1, height >> 1);
    chain.forEach((t, i) => t.setSize(Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1))));
    back.forEach((t, i) => t.setSize(Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1))));
    for (const t of rays) t.setSize(Math.max(2, width >> 3), Math.max(2, height >> 3));
    ground.uRes.value.set(width, height);
    camera.aspect = w / h;
  }
  const watch = new ResizeObserver(resize);
  watch.observe(canvas);
  resize();

  // ---------------------------------------------------------------- what is going on

  let now = 0, rate = 1, white = 0, whiteOf = new T.Vector3(1, 1, 1), shake = 0, doom = 0, moon = 0, floorAt = 0, sharpAt = 9, softly = 0, fade = 0, closing = false, hero = null, storm = null, dimmed = null, dead = false;
  let lights = [], marks = [], rings = [], lanes = [], reach = { rows: new Float32Array(8), color: new T.Vector3(), at: -9, end: 0 }, trail = null, todo = [];
  const later = (s, fn) => todo.push({ at: now + s, fn });
  /** A light over a square: a flash, then what's left of it until it is told to go. */
  const shineOn = (x, z, color, { peak = 2.4, stay = .85, far = 1.5, high = .55 } = {}) => { const l = { x, z, high, color: deep(color).multiplyScalar(1.2), peak, stay, far, at: now, end: Infinity }; lights.push(l); return l; };
  const force = (l) => { const t = now - l.at; return (l.stay + (l.peak - l.stay) * Math.exp(-Math.max(0, t - .06) * 7)) * smooth(0, .045, t) * (1 - smooth(l.end, l.end + .45, now)); };
  const mark = (x, y, color, fill, line) => { const m = { x, y, color: rgb(color), fill, line, at: now, end: Infinity }; marks.push(m); return m; };
  const quiet = () => { for (const l of [...lights, ...marks, ...lanes]) l.end = Math.min(l.end, now); reach.end = Math.min(reach.end, now); };

  // the camera: where it looks, how far off, how high, from which side, how far it leans
  const shot = { x: 0, z: 0, far: 17, el: 82, az: 0, roll: 0 }, want = { ...shot }, pace = { x: 0, z: 0, far: 0, el: 0, az: 0, roll: 0 };
  let grip = 14, creep = { roll: 0, far: 0, az: 0 };
  const cutTo = (s) => { Object.assign(want, s); for (const k in shot) { shot[k] = want[k]; pace[k] = 0; } };
  const seesAll = () => Math.max(15.6, 15.6 * (1.02 / Math.min(1.02, camera.aspect)));

  let view = null; // a camera from outside: (now) => { eye, at, roll, fov, focus, soft, rise }
  const clear = (keepOut) => { for (const q of crowd) { q.mesh.visible = q.shade.visible = !keepOut?.(q); if (q.tag) q.tag.visible = q.mesh.visible; } };
  function direct(dt) {
    for (const k in creep) want[k] += creep[k] * dt;
    for (const k in shot) { pace[k] += ((want[k] - shot[k]) * grip - pace[k] * 2 * Math.sqrt(grip) * .92) * dt; shot[k] += pace[k] * dt; }
    const el = shot.el * DEG, az = shot.az * DEG, s = shake * shake, j = (n) => (Math.sin(now * 61 + n * 5.1) + Math.sin(now * 83 + n * 9.7)) * .5 * s;
    const low = 1 - smooth(20, 60, shot.el), tx = shot.x + j(1) * .10, tz = shot.z + j(2) * .10, ty = low * .50;
    const fore = V.set(-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el)).clone(), up = new T.Vector3(-Math.sin(az) * Math.sin(el), Math.cos(el), -Math.cos(az) * Math.sin(el));
    const right = new T.Vector3().crossVectors(fore, up), roll = (shot.roll + j(3) * 1.6) * DEG;
    const r2 = right.clone().multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll)), u2 = up.clone().multiplyScalar(Math.cos(roll)).addScaledVector(right, -Math.sin(roll));
    camera.position.set(tx, ty, tz).addScaledVector(fore, -shot.far);
    if (camera.position.y < .14) camera.position.y = .14;
    let far = shot.far, soft = (storm ? .16 : .62) * low, high = el;
    const v = view?.(now);
    if (v) { // the same, from where it is and what it looks at
      camera.position.set(...v.eye).add(V.set(j(1) * .05, j(2) * .05, 0)); fore.set(...v.at).sub(camera.position); far = fore.length(); fore.normalize(); right.crossVectors(fore, up.set(0, 1, 0)); if (right.lengthSq() < 1e-5) right.set(1, 0, 0); right.normalize(); up.crossVectors(right, fore);
      const q = ((v.roll ?? 0) + j(3) * 1.2) * DEG; r2.copy(right).multiplyScalar(Math.cos(q)).addScaledVector(up, Math.sin(q)); u2.copy(up).multiplyScalar(Math.cos(q)).addScaledVector(right, -Math.sin(q));
      high = Math.asin(clamp(-fore.y, -1, 1)); soft = v.soft ?? .5; far = v.focus ?? far; camera.fov = v.fov ?? 32;
    }
    camera.quaternion.setFromRotationMatrix(M.makeBasis(r2, u2, fore.clone().negate()));
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const ty2 = Math.tan(camera.fov * DEG / 2);
    air.uRight.value.copy(r2); air.uUp.value.copy(u2); air.uFore.value.copy(fore); air.uLens.value.set(ty2 * camera.aspect, ty2);
    lit.uEye.value.copy(camera.position);
    sharpAt = far; softly = soft; lit.uTop.value = v?.top ?? smooth(54, 80, high / DEG); air.uSide.value = Math.atan2(fore.x, -fore.z);
    return { low: v ? 1 - smooth(20, 60, high / DEG) : low, az, up: v?.rise ?? 1 - smooth(34, 58, high / DEG) };
  }

  function draw(dt) {
    now += dt;
    lit.uTime.value = now;
    for (const t of todo.filter((t) => t.at <= now).sort((a, b) => a.at - b.at)) { todo.splice(todo.indexOf(t), 1); if (!dead) t.fn(); }
    if (dead) return;
    const { low, az, up } = direct(dt);
    shake = Math.max(0, shake - dt * 1.9);
    white = Math.max(0, white - dt * (hero ? 2.2 : 4.4));
    const near = (a, b, s) => a + (b - a) * (1 - Math.exp(-dt * s));
    doom = near(doom, storm ? 1 : 0, 2.2); moon = near(moon, storm?.moon ? 1 : hero ? .8 : 0, 5); floorAt = near(floorAt, low > .35 ? 1 : 0, 5); fade = near(fade, closing ? 0 : 1, closing ? 3.2 : 3.6);
    lit.uDoom.value = doom; air.uMoon.value = moon; open_.value = floorAt; ground.uShine.value = smooth(.05, .6, low); rooms();
    const spot = lit.uSpot.value, reach_ = view ? 5.2 : lerp(3.8, 5.0, smooth(9, 16, shot.far));
    spot.x = near(spot.x, view ? 0 : shot.x, 5); spot.y = near(spot.y, view ? 0 : shot.z, 5); ground.uLamp.value.set(spot.x + 4, spot.y + 4, 1); spot.z = near(spot.z, storm ? 2.6 : reach_, 4); spot.w = dimmed ?? near(spot.w, storm ? .30 : hero ? .55 : 1.0, 5);

    for (const p of crowd) {
      const at = pose(p, now), d = Math.hypot(at.x - shot.x, at.z - shot.z);
      p.rise = near(p.rise, up, 15 - Math.min(9, d * 1.5)); // the nearest stand up first
      if (p.fly && now >= p.fly.at + p.fly.long) p.fly = null;
      if (p.fall) { const t = (now - p.fall.at); p.fall.lean = t < 0 ? 0 : Math.min(1.50, 1.0 * t * t + .12 * t) - (t > 1.16 ? .13 * Math.exp(-(t - 1.16) * 5) * Math.abs(Math.sin((t - 1.16) * 11)) : 0); }
      p.hot = Math.max(0, p.hot - dt * p.hot * 5.2 - dt * .10);
      p.u.uHot.value = Math.min(1, p.hot); p.u.uBase.value.set(at.x, 0, at.z);
      stand(p, at, p.rise, p.mesh.matrix);
      const h = at.h, foot = lerp(.5 - p.k.pad, 0, p.rise), s = (1 + h * .22) * lerp(1, .78, p.rise), aside = 1 - p.rise;
      p.shade.matrix.makeTranslation(at.x + .035 * aside + h * .16, .003, at.z + foot + .035 * aside + h * .20).multiply(M2.makeRotationX(-Math.PI / 2)).multiply(M2.makeScale(s, s, 1)).multiply(M2.makeTranslation(0, (.5 - p.k.pad) * aside, 0));
      p.shade.material.uniforms.uLit.value = .74 / (1 + h * 1.6); p.shade.material.uniforms.uRise.value = p.rise;
      if (p.tag) { p.tag.matrix.copy(p.mesh.matrix).multiply(M2.makeTranslation(.44, .97 - p.k.pad, .34)); const t = now - p.tagAt, z = (t < .22 ? smooth(0, .22, t) * 1.25 : 1.25 - .25 * smooth(.22, .36, t)) * (1 - smooth(p.tagEnd, p.tagEnd + .2, now)); p.tag.matrix.multiply(M2.makeScale(Math.max(.001, z), Math.max(.001, z), 1)); if (now > p.tagEnd + .25) { cast.remove(p.tag); p.tag = null; } }
    }
    // ghosts of the piece that moves
    ghosts.forEach((g, i) => {
      const t = now - (i + 1) * .0088, p = trail?.p, f = trail?.fly, on = f && t > f.at && t < f.at + f.long && now < f.at + f.long + .24;
      g.visible = Boolean(on);
      if (!on) return;
      const was = p.fly; p.fly = f;
      stand(p, pose(p, t), p.rise, g.matrix);
      p.fly = was;
      g.geometry = sheet(p.man);
      const u = g.material.uniforms; u.uMap.value = p.k.face; u.uPad.value = p.k.pad; u.uTone.value.copy(trail.tone); u.uLit.value = .21 * (1 - i / TRAIL) ** 1.6 * (1 - smooth(f.at + f.long, f.at + f.long + .22, now));
    });
    for (const w of [...wrecks]) { w.u.uShard.value = now - w.at; w.u.uHot.value = (w.glow < 9 ? .8 : .5) * Math.exp(-(now - w.at) * w.glow); if (now - w.at > 2.3) { cast.remove(w.m); w.m.material.dispose(); wrecks.splice(wrecks.indexOf(w), 1); } }

    // light
    lights = lights.filter((l) => now < l.end + .5); marks = marks.filter((m) => now < m.end + .4); rings = rings.filter((r) => now < r.at + r.long); lanes = lanes.filter((l) => now < l.end + .3);
    const bright = lights.map((l) => [l, force(l)]).sort((a, b) => b[1] - a[1]);
    for (let i = 0; i < LIGHTS; i++) { const [l, k] = bright[i] ?? []; lit.uLightAt.value[i].set(l?.x ?? 0, l?.z ?? 0, l?.high ?? 1, l ? l.far * (1 + .22 * Math.min(2, k)) : 1); lit.uLightOf.value[i].copy(l?.color ?? V.set(0, 0, 0)).multiplyScalar((k ?? 0) * .62); }
    const newest = marks.slice(-MARKS);
    for (let i = 0; i < MARKS; i++) { const m = newest[i], k = m ? smooth(0, .07, now - m.at) * (1 - smooth(m.end, m.end + .35, now)) : 0, hit = m ? Math.exp(-(now - m.at) * 5) : 0; ground.uMark.value[i].set(m?.x ?? 0, m?.y ?? 0, k * (m?.fill ?? 0), k * (m?.line ?? 0) * (1 + 1.3 * hit)); if (m) ground.uMarkOf.value[i].copy(m.color); }
    for (let i = 0; i < 3; i++) { const r = rings.at(-1 - i), q = r ? (now - r.at) / r.long : 1; ground.uRing.value[i].set(r?.x ?? 0, r?.z ?? 0, r ? lerp(.55, r.size, 1 - (1 - q) ** 3) : 0, r ? r.k * (1 - q) ** 1.5 : 0); if (r) ground.uRingOf.value[i].copy(r.color); }
    quads = 0;
    let boltLit = 0;
    for (let i = 0; i < 2; i++) {
      const l = lanes.at(-1 - i), k = l ? smooth(0, .16, now - l.at) * (1 - smooth(l.end, l.end + .25, now)) * (.88 + .12 * Math.sin(now * 23)) : 0;
      if (l) { ground.uLane.value[i].set(l.ax, l.az, l.bx, l.bz); ground.uLaneOf.value[i].set(l.color.x, l.color.y, l.color.z, k); } else ground.uLaneOf.value[i].w = 0;
      if (k > .02 && low > .1) { const go = smooth(0, .22, now - l.at), a = new T.Vector3(l.ax, .46, l.az), b = new T.Vector3(l.bx, .46, l.bz); boltOf.uTone.value.copy(l.color); boltLit = Math.max(boltLit, k * low); strip([a, a.clone().lerp(b, go * .5), a.clone().lerp(b, go)], .13); }
    }
    const tick = Math.floor(now * 17);
    if (hero) {
      const p = hero.p, at = pose(p, now), t = now - hero.at, k = smooth(.05, .5, t), tall = kindsTall(p.man), sx = Math.sin(az), cx = Math.cos(az);
      aura.visible = true; aura.position.set(at.x - sx * .12, 1.16, at.z + .16 - cx * .12); aura.rotation.y = az; auraOf.uTone.value.copy(hero.tone); auraOf.uLit.value = k * 1.15;
      boltOf.uTone.value.copy(hero.tone); boltLit = Math.max(boltLit, k * (.40 + .45 * chance(tick, 5)));
      for (let i = 0; i < 2; i++) { const s = i ? 1 : -1; strip(jagged(new T.Vector3(at.x + s * .8 * cx, 4.4, at.z - .6 - s * .3), new T.Vector3(at.x + s * .20 * cx, tall * .94, at.z + .2 - s * .2 * sx), .55, tick + i * 13), .030); }
      for (let i = 0; i < 4; i++) { if (chance(tick, i + 60) < .35) continue; const a = chance(tick >> 1, i) * TAU, r = .7 + chance(tick, i + 7) * .8; strip(jagged(new T.Vector3(at.x + Math.cos(a) * .3, .25, at.z + .2 + Math.sin(a) * .2), new T.Vector3(at.x + Math.cos(a) * r, .02, at.z + .2 + Math.sin(a) * r), .34, tick * 3 + i, 8), .018); }
      p.hot = Math.max(p.hot, .10 + .85 * smooth(hero.long - .42, hero.long, t));
      if (R() < dt * 95) { const a = R() * TAU, r = .35 + .9 * R(); spark(at.x + Math.cos(a) * r, .04, at.z + .2 + Math.sin(a) * r, -Math.cos(a) * .3, .7 + 1.8 * R(), -Math.sin(a) * .3, now, .7 + R(), .02 + .06 * R() ** 4, hero.tone); }
    } else aura.visible = false;
    if (storm?.strike && now - storm.strike < .55) {
      const t = now - storm.strike, k = Math.exp(-t * 4.5) * (chance(tick, 3) > .22 ? 1 : .35); boltOf.uTone.value.copy(rgb(RED)); boltLit = Math.max(boltLit, k * 1.6);
      strip(jagged(new T.Vector3(storm.x + .5, 7, storm.z - 1.4), new T.Vector3(storm.x, .85, storm.z + .2), .9, tick, 20), .11);
      for (let i = 0; i < 3; i++) strip(jagged(new T.Vector3(storm.x + .3, 4 - i, storm.z - .8), new T.Vector3(storm.x + (i - 1) * 2.2, 1.5 + i * .5, storm.z - 2.4), .7, tick * 2 + i, 9), .03);
    }
    boltOf.uLit.value = boltLit; bolts.visible = quads > 0 && boltLit > .01;
    ribbon.setDrawRange(0, quads * 6); if (quads) rp.needsUpdate = ru.needsUpdate = true;
    const r = reach, rk = smooth(.10, .45, now - r.at) * (1 - smooth(r.end, r.end + .3, now)); ground.uReach.value = r.rows; ground.uReachOf.value.set(r.color.x, r.color.y, r.color.z, rk * .52);
    // the smoke takes the colour of the brightest light
    const [first, fk] = bright[0] ?? []; if (first) { V.set(first.x, 0, first.z).project(camera); air.uGlow.value.set(V.x * camera.aspect, V.y, .95, Math.min(1.1, fk * .55)); air.uGlowOf.value.copy(first.color); } else air.uGlow.value.w = near(air.uGlow.value.w, 0, 5);
    if (storm) { air.uGlow.value.w = .9; air.uGlowOf.value.copy(rgb(RED)); }

    // the picture
    scale.value = height / (2 * Math.tan(camera.fov * DEG / 2));
    lens_.uFocus.value = sharpAt; lens_.uSoft.value = softly;
    const only = (keepIt, draw_) => { const hide = world.children.filter((c) => c.visible && !keepIt(c)); for (const c of hide) c.visible = false; draw_(); for (const c of hide) c.visible = true; };
    { // from where the light stands
      sun.position.copy(lit.uKey.value).multiplyScalar(12); sun.up.set(0, 0, -1); sun.lookAt(0, 0, 0); sun.updateMatrixWorld(); lit.uShadeAt.value.multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse);
      lit.uShade.value = blank; gl.setRenderTarget(shadeMap); gl.setClearColor(0, 1); gl.clear(); only((c) => c === cast, () => gl.render(world, sun)); lit.uShade.value = shadeMap.depthTexture;
    }
    air.uWrap.value = 1; const k0 = air.uGlow.value.w; gl.setRenderTarget(env); gl.setClearColor(0, 1); gl.clear(); gl.render(sky, eye); lit.uVeil.value = null; air.uWrap.value = 2; gl.setRenderTarget(veil); gl.clear(); gl.render(sky, eye); lit.uVeil.value = veil.texture; air.uWrap.value = 0; air.uGlow.value.w = k0;
    const flipped = (to, y) => { gl.setRenderTarget(to); gl.setClearColor(0, 0); gl.clear(); lit.uFlip.value.set(1, y); world.scale.y = -1; world.position.y = 2 * y; only((c) => c === cast || c === cloud, () => gl.render(world, camera)); world.scale.y = 1; world.position.y = 0; lit.uFlip.value.set(0, 0); };
    if (ground.uShine.value > .01) flipped(mirror, 0);
    if (floorAt > .02) flipped(under, -LOW);
    floor.visible = floorAt > .01;
    gl.setRenderTarget(film); gl.setClearColor(0, 1); gl.clear(); gl.render(sky, eye); gl.render(world, camera);
    let seen = film;
    if (softly > .02) { run('focus', sharp, { uMap: film.texture, uDeep: film.depthTexture, uPx: [1 / width, 1 / height], uRange: [camera.near, camera.far], uFocus: sharpAt, uSoft: softly, uMost: height * .017, uStep: Math.max(.8, height / fine), uTurn: view ? now * 700 % TAU : 0 }); seen = sharp; }
    run('bright', chain[0], { uMap: seen.texture, uPx: [1 / width, 1 / height] });
    for (let i = 1; i < 6; i++) run('down', chain[i], { uMap: chain[i - 1].texture, uPx: [1 / chain[i - 1].width, 1 / chain[i - 1].height] });
    let from = chain[5];
    for (let i = 4; i >= 0; i--) { run('up', back[i], { uMap: from.texture, uAdd: chain[i].texture, uPx: [1 / from.width, 1 / from.height], uK: 1.02 }); from = back[i]; }
    run('streak', rays[0], { uMap: chain[2].texture, uPx: [1.5 / rays[0].width, 0] }); run('streak', rays[1], { uMap: rays[0].texture, uPx: [6 / rays[0].width, 0] });
    run('last', null, { uMap: seen.texture, uBloom: back[0].texture, uStreak: rays[1].texture, uRes: [width, height], uFringe: shake * .8 + white * .5, uWhite: white * .8, uWhiteOf: whiteOf, uFade: fade });
  }
  const tallest = {}, kindsTall = (m) => (tallest[m] ??= (() => { kinds[m].body.computeBoundingBox(); return kinds[m].body.boundingBox.max.y * TALL; })());

  // ---------------------------------------------------------------- the moves

  const flash = (k, color = null) => { if (calm) return; white = Math.max(white, k); whiteOf = color ? rgb(color).multiplyScalar(.6).addScalar(.4) : new T.Vector3(1, 1, 1); };
  const slow = (r, s) => { if (!calm) { rate = r; todoReal.push({ left: s, fn: () => { rate = 1; } }); } };
  const todoReal = []; // these wait in the viewer's time, not the film's

  /** The piece that is about to do something big, close up: it stands on a mirror and gathers light. */
  function closeUp(move, long) {
    const p = manAt(...move.from), tone = rgb(toneOf(move.man)), x = p.x - 3.5, z = p.y - 3.5;
    // from the side with the fewest pieces in the way
    const crowded = (a) => { let n = Math.abs(a) * .004; for (const q of crowd) { if (q === p) continue; const dx = q.x - p.x, dz = q.y - p.y, on = dx * Math.sin(a * DEG) + dz * Math.cos(a * DEG), off = Math.abs(dx * Math.cos(a * DEG) - dz * Math.sin(a * DEG)); if (on > .3 && on < 4.2) n += Math.max(0, .95 - off) * (on < 2.5 ? 2 : 1); } return n; };
    const from = [-46, -34, -24, -14, 14, 24, 34, 46].sort((a, b) => crowded(a) - crowded(b))[0], side = Math.sign(from);
    quiet(); flash(.42);
    p.mesh.material.uniforms.uTone.value.copy(tone);
    hero = { p, tone, at: now, long };
    lights.push({ x, z: z - .25, high: .35, color: tone, peak: .7, stay: .46, far: 1.35, at: now, end: now + long });
    rings.push({ x, z: z + .16, color: tone, k: 1.3, size: 1.6, long: 1.2, at: now }); later(.55, () => rings.push({ x, z: z + .16, color: tone, k: 1.3, size: 1.9, long: 1, at: now }));
    cutTo({ x, z: z + .1, far: 4.3, el: 12, az: from + side * 4, roll: side * -5 });
    creep = { roll: side * 2.4, far: -.75, az: side * -9 }; want.far = 4.0;
    for (const q of crowd) q.rise = 1;
    clear((q) => { if (q === p) return false; const a = from * DEG, dx = q.x - p.x, dz = q.y - p.y, on = dx * Math.sin(a) + dz * Math.cos(a), off = Math.abs(dx * Math.cos(a) - dz * Math.sin(a)); return on > .2 && off < 1.15 + on * .12; });
    shake = .3;
    later(long, () => { flash(.6, toneOf(move.man)); hero = null; clear(); const [a, b] = move.from; cutTo({ x: (a - 3.5) * .7, z: (b - 3.5) * .7, far: 11, el: 80, az: 0, roll: side * 7 }); creep = { roll: 0, far: 0, az: 0 }; for (const q of crowd) q.rise = 0; });
  }

  function fly(p, to, long, more) {
    const d = Math.hypot(to[0] - p.x, to[1] - p.y);
    p.fly = { at: now, long, x: p.x, y: p.y, high: more.high ?? .55 + .10 * d, lean: -clamp((to[0] - p.x) * .5, -1, 1) * .20 - (to[0] === p.x ? .10 : 0), spin: more.spin ?? 0 };
    [p.x, p.y] = to;
    return p.fly;
  }

  // the sparks that go with each way to take a piece
  const AFTER = { p: [30, { up: .7 }], n: [80, { up: .35, wide: .9 }], b: [60, { push: true, wide: .25 }], r: [120, { push: true }], q: [130, { up: 1.7, last: 1.5 }], k: [16, { up: .5 }] };
  function play(m, { hold, turns }) {
    const p = manAt(...m.from);
    if (!p) return;
    const tone = toneOf(m.man), [x, y] = m.to, X = x - 3.5, Z = y - 3.5, dist = Math.hypot(x - m.from[0], y - m.from[1]), long = calm ? .24 : .36 + .02 * dist, big = m.took || m.check || m.mate, side = m.n % 2 ? 1 : -1;
    const taken = m.took && manAt(...m.took.at);
    const spin = calm ? 0 : m.man[1] === 'n' || (m.took && m.n % 3 === 0) ? TAU * side : 0;
    const f = fly(p, m.to, long, { spin, high: calm ? .12 : (spin ? .95 : .55) + .09 * dist });
    trail = calm ? null : { p, fly: f, tone: rgb(tone) };
    if (m.also) { const r = manAt(...m.also.from); if (r) later(.10, () => fly(r, m.also.to, long, { high: .35 })); }
    quiet();
    mark(m.from[0], m.from[1], tone, .34, 0);
    p.mesh.material.uniforms.uTone.value.copy(rgb(tone));
    if (!calm) for (let i = 0; i < 16 + dist * 5; i++) { const u = R(), c = rgb(tone); spark(lerp(m.from[0], x, u) - 3.5 + (R() - .5) * .4, .1 + Math.sin(Math.PI * u) * .5, lerp(m.from[1], y, u) - 3.5 + (R() - .5) * .4, (R() - .5) * .5, .3 + R() * .5, (R() - .5) * .5, now + u * long, .5 + R() * .7, .02 + .03 * R(), c); }
    if (!calm) {
      grip = big ? 30 : 17;
      const k = m.took || m.check ? .78 : .52, room = 2.7;
      Object.assign(want, { x: clamp(X * k, -room, room), z: clamp(Z * k, -room, room), far: m.mate ? 9.4 : m.check ? 10.6 : m.took ? 10 : 13.2, el: m.took ? 66 : 80 - 4 * chance(m.n, 2), az: m.took ? side * 9 : 0, roll: side * (big ? 7.5 : 3.2 + 3 * chance(m.n, 1)) });
      creep = { roll: -side * 1.5, far: big ? -.35 : .25, az: 0 };
    }
    later(long, () => {
      if (m.becomes && m.becomes !== m.man) { drop(p); const q = put(m.becomes, x, y); q.rise = p.rise; q.hot = 1.4; } else p.hot = calm ? .2 : m.took || m.check ? 1.5 : 1;
      const push = new T.Vector3(x - f.x, 0, y - f.y).normalize();
      if (taken) { if (!calm) shatter(taken, push, tone, m.man[1]); drop(taken); }
      const hit = manAt(x, y) ?? p; // after the taken piece is gone: it stood on the same square
      shineOn(X, Z, tone, calm ? { peak: .4, stay: .34 } : { peak: big ? 1.5 : 1.05, stay: big ? .42 : .28, far: big ? 1.7 : 1.35 });
      mark(x, y, tone, .78, calm ? .6 : 1);
      if (m.room) enter(m.room, { x: X, z: Z, long: calm ? 2.6 : 1.7 });
      if (!calm) {
        const [sparks, more] = m.took ? AFTER[m.man[1]] : [big ? 90 : 46, {}];
        burst(X, Z, tone, sparks, { last: big ? 1.25 : 1, ...more, push: more.push ? push : null });
        pace.far -= big ? 9 : 3.2; pace.roll += side * (big ? 16 : 5); shake = Math.max(shake, big ? .62 : .22);
        if (big) flash(m.mate ? .26 : .10, tone);
        if (m.took) slow(.22, .34); else if (m.check) slow(.4, .2);
      }
      reach = { rows: m.reach, color: rgb(tone), at: now, end: Infinity };
      if (m.badge) { const g = new T.Mesh(keep(new T.PlaneGeometry(.34, .34)), shader(FLAT_V, 'varying vec2 vUv; uniform sampler2D uMap; void main(){ vec4 t=texture2D(uMap,vUv); gl_FragColor=vec4(t.rgb,t.a); }', { uMap: { value: keep(badge(m.badge.sign, m.badge.color ?? tone)) } }, { transparent: true })); g.matrixAutoUpdate = false; g.frustumCulled = false; g.renderOrder = 3; cast.add(g); if (hit.tag) cast.remove(hit.tag); Object.assign(hit, { tag: g, tagAt: now + .1, tagEnd: now + hold + long }); }
      if (m.check) {
        const [kx, ky] = m.check, K = { x: kx - 3.5, z: ky - 3.5 };
        later(calm ? 0 : .10, () => {
          mark(kx, ky, RED, .85, .9); shineOn(K.x, K.z, RED, { peak: 1.1, stay: .50, far: 1.3 }); if (!calm) burst(K.x, K.z, RED, 34);
          for (const a of m.by) if (!a.leap) lanes.push({ ax: a.x - 4, az: a.y - 4, bx: K.x, bz: K.z, color: rgb(tone).lerp(rgb(RED), .5), at: now, end: Infinity });
        });
        if (!calm && !m.mate && turns) later(.30, () => { // down to the table: the board turns out to be a place
          const dx = K.x - X, dz = K.z - Z, d = Math.hypot(dx, dz); grip = 11;
          const from = clamp(Math.atan2(-dx, Math.abs(dz) + 1.2) / DEG, -42, 42) || side * 26;
          Object.assign(want, { x: X + dx * .5, z: Z + dz * .5 + .3, far: 5.6 + d * .75, el: 23, az: from, roll: side * 2.5 }); creep = { roll: 0, far: -.5, az: side * 5 };
        });
      }
    });
    return long;
  }

  /** Mate: the lights go out, the camera goes down to the king, and the sky comes for it. */
  function finale(m, done) {
    const [kx, ky] = m.check, x = kx - 3.5, z = ky - 3.5, king = manAt(kx, ky);
    if (calm) { storm = { x, z }; later(2.4, done); return; }
    storm = { x, z }; stormy = make({ id: 'noir', board: here.board_ });
    later(1.5, () => {
      flash(.35, RED); storm.moon = true; quiet(); lanes = [];
      for (const l of lights) l.end = now - 1; for (const q of crowd) { q.rise = 1; q.tagEnd = now - 1; } clear((q) => q !== king); // it stands alone
      lights.push({ x, z: z - .5, high: 1.3, color: rgb(RED), peak: .35, stay: .35, far: 1.6, at: now, end: Infinity });
      cutTo({ x: x + .02, z: z - .2, far: 5.0, el: 4, az: -4, roll: -2.5 }); creep = { roll: 1.1, far: -.75, az: -1.6 }; grip = 9; // the moon stands behind it
    });
    later(2.75, () => {
      storm.strike = now; flash(.7); shake = 1.1; king.hot = 2.2; king.u.uTone.value.copy(rgb(RED)); slow(.35, .5);
      shineOn(x, z + .1, RED, { peak: 2.6, stay: .7, far: 2.1, high: 1 }); rings.push({ x, z: z + .16, color: rgb(RED), k: 2, size: 4.5, long: 1.5, at: now }, { x, z: z + .16, color: rgb('#ffb0bd'), k: 1.4, size: 2.8, long: 1.1, at: now });
      burst(x, z + .15, RED, 300, { up: 1.5, last: 1.7, wide: .35 }); mark(kx, ky, RED, .8, 1.3);
      king.fall = { at: now + .25, lean: 0, side: 1 };
      later(1.38, () => { shake = Math.max(shake, .55); burst(x, z - .7, '#ff7a8c', 60, { up: .5, wide: .6 }); });
      Object.assign(want, { x: x + .3, far: 6.2, el: 7, az: -9, roll: 2 }); creep = { roll: 0, far: .45, az: 1.5 };
    });
    later(6.4, () => { closing = true; }); later(7.3, done);
  }

  /** Everything the film will need is made ready off to the side and drawn once, unseen, so no blow ever stutters. */
  async function warm() {
    const p = [...crowd][0];
    if (!p) return;
    stand(p, pose(p, 0), 1, p.mesh.matrix);
    shatter(p, new T.Vector3(0, 0, 1), RED);
    for (const g of ghosts) { g.visible = true; g.geometry = plate; g.material.uniforms.uMap.value = p.k.map; }
    aura.visible = true; ground.uShine.value = 1; open_.value = 1; quads = 0;
    strip([new T.Vector3(0, 0, 0), new T.Vector3(0, 1, 0)], .1); ribbon.setDrawRange(0, 6); rp.needsUpdate = ru.needsUpdate = true;
    for (const k of Object.values(kinds)) for (const t of [k.map, k.face, k.shade, k.high]) gl.initTexture(t);
    fade = 0;
    const every = new T.Scene(); every.children.push(...Object.values(passes));
    gl.setRenderTarget(film); await Promise.all([gl.compileAsync(world, camera), gl.compileAsync(sky, eye), gl.compileAsync(every, eye)]);
    gl.setRenderTarget(film); gl.render(sky, eye); gl.render(world, camera);
    for (const w of wrecks) cast.remove(w.m); // not thrown away: its shader has to stay for the first blow
    wrecks.length = 0;
    for (const g of ghosts) g.visible = false;
    aura.visible = false;
  }
  here = make(room); here.board.visible = here.sky.visible = true; furnish(here, 0);
  for (const [at, man] of men) put(man, ...at.split(',').map(Number));
  rooms(); await warm(); draw(0); fade = 0;
  let raf = 0, then = 0, paused = false, slowest = [], manual = false;
  /** `dt` seconds of the viewer's time. */
  function step(dt) {
    for (const t of [...todoReal]) if ((t.left -= dt) <= 0) { todoReal.splice(todoReal.indexOf(t), 1); t.fn(); }
    draw(paused ? 0 : dt * rate);
  }
  const loop = (t) => {
    if (dead) return;
    raf = requestAnimationFrame(loop);
    const dt = then ? (t - then) / 1000 : 1 / 60;
    then = t;
    if (manual) return;
    step(Math.min(.05, dt));
    slowest.push(dt); // a slow graphics card gets a smaller picture, not fewer frames
    if (slowest.length >= 45) { const mid = [...slowest].sort((a, b) => a - b)[22]; slowest = []; if (mid > .0215 && share > .5) { share *= .8; resize(); } }
  };
  raf = requestAnimationFrame(loop);

  return {
    play, closeUp, finale, later, step, enter,
    /** Gets a room ready ahead of time, so walking into it costs nothing. */
    async prepare(where) { const m = make(where); if (m.ready) return; m.board.visible = m.sky.visible = true; try { await Promise.all([gl.compileAsync(m.board, camera, world), gl.compileAsync(m.sky, eye, sky)]); } finally { m.ready = true; if (m !== here && m !== next?.to) m.board.visible = m.sky.visible = false; } },
    /** For a camera of your own, and for finer pictures than a screen needs. */
    look: (fn) => { view = fn; }, best: (n) => { most_ = n; fine = 1100; resize(); }, parts: { crowd, put, drop, manAt, fly, burst, shineOn, mark, rings, quiet, shatter, flash, lit, clear, get now() { return now; }, set shake(v) { shake = v; }, set trail(v) { trail = v; }, set fade(v) { fade = v; }, set dim(v) { dimmed = v; } }, overview: () => { grip = 7; quiet(); Object.assign(want, { x: 0, z: 0, far: seesAll(), el: 82, az: 0, roll: 0 }); creep = { roll: .6, far: 0, az: 0 }; },
    begin: () => { if (calm) return cutTo({ x: 0, z: 0, far: seesAll(), el: 89.5, az: 0, roll: 0 }); cutTo({ x: 0, z: .6, far: 10.5, el: 15, az: -24, roll: 2 }); for (const p of crowd) p.rise = 1; grip = 5; Object.assign(want, { x: 0, z: 0, far: seesAll() - 1, el: 82, az: 0, roll: -3 }); }, // it starts at the table, and becomes a board
    close: () => { closing = true; },
    pause: (p) => { paused = p; }, get share() { return share; }, set manual(v) { manual = v; },
    destroy() {
      if (dead) return;
      dead = true; cancelAnimationFrame(raf); watch.disconnect(); todo = [];
      for (const p of [...crowd]) drop(p);
      for (const x of own) x.dispose?.();
      for (const k of Object.values(kinds)) { k.body.dispose(); for (const t of [k.map, k.face, k.shade, k.high]) t.dispose(); }
      gl.dispose(); gl.forceContextLoss();
    },
  };
}
