// The rooms of the 3D stage (stage.js): one for each theme. A room is what's around the board: a sky, a floor, what
// floats in the air, a rim for the board, and where the light comes from. The board itself is the one you play on.
// All colours in the shaders are linear light. `d` is a direction: straight ahead is -z, up is y.

/** What the skies are made with. */
export const SKYWARE = `
vec3 dir(float az,float el){ az*=.0174533; el*=.0174533; return vec3(sin(az)*cos(el),sin(el),-cos(az)*cos(el)); }
float round_(vec3 d,vec3 at){ return acos(clamp(dot(d,at),-1.,1.)); }
/** A window or a lamp with straight sides, seen in direction \`at\`. */
float pane_(vec3 d,vec3 at,vec2 half_,float soft){ vec3 r=normalize(cross(vec3(0.,1.,0.),at)), u=cross(at,r); float z=dot(d,at); if(z<.02) return 0.; vec2 q=abs(vec2(dot(d,r),dot(d,u))/z)-half_; return (1.-smoothstep(-soft,soft,q.x))*(1.-smoothstep(-soft,soft,q.y)); }
float stars(vec3 d){ vec2 q=vec2(atan(d.x,-d.z),asin(clamp(d.y,-1.,1.)))*34., i=floor(q), f=fract(q)-.5; float r=hash(i), b=smoothstep(.86,1.,r); vec2 o=(vec2(hash(i+7.),hash(i+13.))-.5)*.7; f-=o; return b*b*b*exp(-dot(f,f)*mix(420.,150.,b))*(.65+.35*sin(uTime*(1.+4.*hash(i+3.))+r*90.))*smoothstep(.01,.16,d.y); }
vec3 moonlit(vec3 d,vec3 at,float size,vec3 k){ float r=round_(d,at); vec3 u=normalize(cross(vec3(0.,1.,0.),at)), v=cross(at,u); vec2 q=vec2(dot(d,u),dot(d,v))/size; float sea=fbm(q*1.7+4.), rim=sqrt(max(0.,1.-dot(q,q)));
  return k*((1.-smoothstep(size*.985,size*1.015,r))*mix(.42,1.,smoothstep(.30,.62,sea))*mix(.35,1.,rim)*2.2+exp(-max(0.,r-size)*9.)*.10+exp(-max(0.,r-size)*2.6)*.035); }
`;

const SKY = {
  // A photographer's wall: black, with one soft pool of light on it.
  carbon: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z), m=fbm(vec2(az*1.6+uTime*.012,d.y*2.4)); vec3 c=mix(vec3(.0052,.0056,.0068),vec3(.0008),smoothstep(0.,.55,d.y))*(.4+1.2*m);
    return c+vec3(.105,.114,.132)*exp(-az*az*2.2-(d.y-.12)*(d.y-.12)*13.)*(.55+.7*m); }`,
  // Open water under a full moon.
  midnight: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z), h=max(d.y,0.); vec3 at=dir(-21.,15.); vec3 c=mix(vec3(.010,.036,.088),vec3(.0009,.0026,.0105),smoothstep(0.,.55,pow(h,.75)));
    c+=vec3(.75,.88,1.)*stars(d)*1.5; float near=exp(-round_(d,at)*2.4), n=fbm(vec2(az*2.2+uTime*.010,d.y*9.)+3.), bank=smoothstep(.46,.80,n)*smoothstep(.0,.07,d.y)*(1.-smoothstep(.22,.55,d.y));
    vec3 m=moonlit(d,at,.082,vec3(.80,.92,1.10)); return mix(c+m,vec3(.012,.036,.080)+vec3(.20,.34,.52)*near*.55,bank*.72); }`,
  // Curtains of light, each drawn out along its rays, over a frozen lake.
  aurora: `vec3 sky(vec3 d){ vec3 c=mix(vec3(.0050,.0150,.0250),vec3(.0010,.0018,.0080),smoothstep(0.,.5,d.y))+vec3(.85,.95,1.)*stars(d); if(d.y<.004) return c; vec3 sum=vec3(0.);
    for(int i=0;i<20;i++){ float q=(float(i)+hash(gl_FragCoord.xy))/20.; vec2 p=d.xz/(d.y*.92+.16)*(1.+q*.62)*1.05; p.x+=1.6*noise(p*.42+vec2(uTime*.05,3.))+uTime*.03; float r=1.-abs(2.*noise(p*vec2(.62,.40)+vec2(4.,uTime*.018))-1.); r=pow(r,11.)*(.35+.65*noise(p*vec2(3.2,.7)));
      vec3 k=mix(vec3(.10,1.,.52),vec3(.40,.16,1.),smoothstep(.12,.85,q)); sum+=k*r*exp(-q*2.1)*smoothstep(0.,.06,q); }
    return c+sum*.30*smoothstep(.0,.16,d.y)*(1.-.55*smoothstep(.55,1.,d.y)); }`,
  // Between tall trees, mist, and light that falls in from the right.
  forest: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z); vec3 mist=mix(vec3(.030,.110,.066),vec3(.0024,.0120,.0080),smoothstep(-.04,.60,d.y)), c=mist; vec3 at=dir(34.,40.);
    for(int k=0;k<4;k++){ float g=float(k), f=6.+g*g*2.6, x=az*f+g*3.7+.05*sin(d.y*9.+g), id=floor(x), w=mix(.17,.07,g/3.)*(.6+.8*hash(vec2(id,g))), u=abs(fract(x)-.5+(hash(vec2(id,g+9.))-.5)*.5); float bark=noise(vec2(x*9.,d.y*7.)); if(hash(vec2(id,g+4.))>.24) c=mix(mix(vec3(.0012,.0040,.0030),mist,.16+.22*g)*(.8+.4*bark),c,smoothstep(w-.012,w+.012,u)); }
    c=mix(c,mist*1.12,exp(-max(d.y,0.)*max(d.y,0.)*42.)*.96);
    vec2 v=vec2(az-.60,d.y-.62); float a=atan(v.x,-v.y), beam=smoothstep(.42,.78,noise(vec2(a*9.,uTime*.05)))*exp(-length(v)*1.3)*smoothstep(-.05,.12,d.y); return c+vec3(.16,.44,.26)*(beam*.34+exp(-dot(v,v)*5.)*.20); }`,
  // The sun has just touched the sea.
  dusk: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z), h=max(d.y,0.); vec3 at=dir(9.,2.2); float r=round_(d,at); vec3 c=mix(vec3(.62,.165,.075),vec3(.150,.030,.085),smoothstep(0.,.17,h)); c=mix(c,vec3(.0100,.0045,.0260),smoothstep(.09,.62,h)); c*=mix(.42,1.,exp(-az*az*.8));
    c+=vec3(1.,.36,.12)*(exp(-r*7.)*.42+exp(-r*2.2)*.09); float n=fbm(vec2(az*1.5+uTime*.006,d.y*17.)+2.), bar=smoothstep(.50,.72,n)*smoothstep(.015,.07,d.y)*(1.-smoothstep(.26,.5,d.y)); c=mix(c,mix(vec3(.050,.014,.040),vec3(1.,.30,.13),exp(-r*3.4))*.62,bar*.78);
    return c+vec3(1.,.62,.30)*(1.-smoothstep(.090,.094,r))*2.4*(1.-.7*bar)*smoothstep(-.004,.004,d.y); }`,
  // A garden at night: a pink moon and paper lanterns out of focus.
  sakura: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z), h=max(d.y,0.); vec3 c=mix(vec3(.060,.0135,.040),vec3(.0042,.0015,.0100),smoothstep(0.,.50,h)); float m=fbm(vec2(az*1.8,d.y*3.4)+uTime*.012); c*=.6+.8*m; c+=vec3(1.,.85,.95)*stars(d)*.5;
    c+=moonlit(d,dir(20.,17.),.112,vec3(1.05,.70,.82)); for(int i=0;i<11;i++){ float g=float(i), a=-1.25+2.5*(g+.7*hash(vec2(g,1.)))/11.; vec2 q=vec2(az-a-.006*sin(uTime*.5+g*3.),d.y-.075-.11*hash(vec2(g,2.))); float R=.018+.017*hash(vec2(g,3.)); q/=vec2(R*.80,R); float e=length(q*vec2(1.,mix(1.,.86,q.x*q.x))), body=1.-smoothstep(.86,1.02,e), rib=.80+.20*smoothstep(.10,.38,abs(fract(q.y*3.6)-.5));
      vec3 k=mix(vec3(1.,.30,.24),vec3(1.,.36,.55),hash(vec2(g,5.))); c+=k*(body*rib*(.34+.95*exp(-dot(q-vec2(0.,-.25),q-vec2(0.,-.25))*1.6))*.62+exp(-e*e*.42)*.045)*(.55+.45*hash(vec2(g,6.))); c+=vec3(.05,.012,.02)*(1.-smoothstep(.04,.07,abs(q.x)))*step(1.,q.y); } return c; }`,
  // Smoke over a bed of coals.
  ember: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z); vec2 p=vec2(az*1.7,d.y*2.3-uTime*.055); float w=fbm(p*1.3+7.), n=fbm(p*1.9+vec2(w*1.7,-uTime*.05+w)); float low=exp(-max(d.y,0.)*3.1); vec3 c=vec3(.0040,.0016,.0012)+vec3(.62,.085,.018)*pow(n,3.2)*low*1.15; return c+vec3(1.,.26,.05)*exp(-abs(d.y)*24.)*.16*(.3+1.4*noise(vec2(az*3.,uTime*.2))); }`,
  // Snowfields, far peaks, and a low sun behind thin cloud.
  glacier: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z), h=max(d.y,0.); vec3 at=dir(-27.,12.); float r=round_(d,at); vec3 c=mix(vec3(.105,.190,.245),vec3(.0095,.0260,.0480),smoothstep(0.,.55,pow(h,.8))); c+=vec3(.62,.86,1.)*(exp(-r*5.5)*.42+exp(-r*1.7)*.07+(1.-smoothstep(.030,.040,r))*2.4); c*=.80+.34*fbm(vec2(az*1.4,d.y*6.)+uTime*.008);
    for(int k=0;k<2;k++){ float g=float(k), x=az*(1.35+g*1.3)+g*5.3, top=mix(.215,.100,g)*(.30+.95*fbm(vec2(x*1.25,g*3.)))+.030*(1.-abs(2.*noise(vec2(x*5.,1.))-1.)), in_=1.-smoothstep(-.0014,.0014,d.y-top); float deep_=(top-d.y)*17., ridge=noise(vec2(x*13.+deep_*2.1,deep_*1.6))-noise(vec2(x*13.+deep_*2.1+.45,deep_*1.6+.2)); vec3 snow=mix(vec3(.022,.052,.082),vec3(.30,.44,.54),smoothstep(-.10,.34,ridge+.10))*mix(.62,.30,g); c=mix(c,mix(snow,vec3(.070,.130,.170),mix(.50,.18,g)),in_); } return c; }`,
  // A theatre: heavy violet curtains and one warm lamp on them.
  royal: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z), y=clamp(d.y,-.2,1.), x=az*10.5+.55*sin(az*3.1)+.16*sin(y*5.+az*4.); float f=.5+.5*sin(x*2.1+.9*sin(x*.73)), pile=noise(vec2(x*18.,y*60.)); vec3 k=mix(vec3(.0055,.0014,.0150),vec3(.105,.026,.235),pow(f,2.1))*(.86+.28*pile); float lamp_=exp(-az*az*1.1-(y-.16)*(y-.16)*7.); vec3 c=k*(.10+1.05*lamp_)+vec3(.30,.165,.045)*pow(f,7.)*lamp_*.32;
    float hem=.50+.035*cos(az*13.); float swag=smoothstep(hem-.006,hem+.006,y); c=mix(c,mix(vec3(.006,.0015,.014),vec3(.060,.014,.12),pow(.5+.5*sin(y*46.+cos(az*13.)*2.2),2.)),swag); return c+vec3(1.,.62,.20)*exp(-pow((y-hem)/.007,2.))*.34*(.4+.6*pile); }`,
  // A city after rain, far enough away to be only light.
  neon: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z), side=smoothstep(-.7,.7,az), t=uTime; vec3 haze=mix(vec3(.010,.115,.170),vec3(.200,.020,.120),side); vec3 c=mix(haze*.62,vec3(.0016,.0014,.0060),smoothstep(0.,.42,pow(max(d.y,0.),.8)));
    for(int k=0;k<3;k++){ float g=float(k), f=mix(24.,9.,g/2.), x=az*f+g*13.3, id=floor(x), r=hash(vec2(id,g+1.)), top=(.045+.25*r*r+.05*hash(vec2(id,g+5.)))*mix(.95,1.12,g/2.), u=fract(x); float in_=step(d.y,top)*step(.03,u)*step(u,.97); if(in_<.5) continue; vec3 wall=mix(haze*.40,vec3(.0020,.0018,.0060),.38+.30*g);
      vec2 w=vec2(u*mix(5.,11.,g/2.),d.y*mix(150.,70.,g/2.)), wi=floor(w), wf=abs(fract(w)-.5); float on_=step(.70,hash(wi+id*3.1+g*7.))*step(wf.x,.33)*step(wf.y,.26); vec3 k1=mix(vec3(1.,.62,.30),mix(vec3(.15,.75,1.),vec3(1.,.22,.62),hash(wi+2.)),step(.45,hash(vec2(id,9.)))); wall+=k1*on_*(.10+.42*hash(wi+5.))*mix(.35,.9,g/2.);
      if(hash(vec2(id,g+21.))>.70){ vec3 s=hash(vec2(id,31.))>.5?vec3(1.,.06,.42):vec3(.03,.72,1.); float x0=abs(u-.5), y0=smoothstep(top*.30,top*.32,d.y)*(1.-smoothstep(top*.86,top*.88,d.y)); wall+=s*(exp(-x0*x0*900.)*2.6+exp(-x0*7.)*.16)*y0*(.90+.10*sin(t*9.+id*7.)); } c=wall; }
    return c+haze*exp(-abs(d.y)*13.)*.62; }`,
  // A dark red room, and light from a tall window on its wall.
  garnet: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z), y=max(d.y,-.1); float m=fbm(vec2(az*2.2,y*2.6)); vec3 c=vec3(.0260,.0030,.0050)*(.35+.9*m)*exp(-y*1.5)+vec3(.0020,.0004,.0006); vec2 q=vec2(az+.33+(y-.24)*.34,y-.24); vec2 b=abs(q)-vec2(.150,.200); float win=(1.-smoothstep(-.010,.022,b.x))*(1.-smoothstep(-.010,.022,b.y)), bars=smoothstep(.0045,.013,abs(q.x))*smoothstep(.0045,.013,abs(abs(q.y+.0)-.067));
    return c+vec3(1.,.40,.26)*win*bars*.42*(.75+.5*m)+vec3(.60,.10,.075)*exp(-dot(q,q)*6.)*.13; }`,
  // Smoke, and a moon that is only there when something ends.
  noir: `vec3 sky(vec3 d){ float az=atan(d.x,-d.z); vec2 a=vec2(az*1.5,d.y*3.2); float n=fbm(a*1.5+vec2(uTime*.040,-uTime*.026)), m=fbm(a*3.1-vec2(uTime*.060,uTime*.018)+n*1.4), s=smoothstep(.28,.88,n*.62+m*.5); vec3 c=mix(vec3(.0014,.0013,.0019),vec3(.0165,.0150,.0215),s)*mix(1.,.45,smoothstep(.1,.8,d.y));
    if(uMoon>.001){ vec3 at=dir(6.,8.5); float r=round_(d,at); vec3 k=mix(vec3(.92,.90,1.),vec3(1.25,.16,.13),uDoom); vec3 u=normalize(cross(vec3(0.,1.,0.),at)), v=cross(at,u); vec2 q=vec2(dot(d,u),dot(d,v))/.19; float sea=fbm(q*2.1+3.); c+=(k*(1.-smoothstep(.187,.191,r))*mix(.10,.62,smoothstep(.30,.64,sea))*mix(.45,1.,sqrt(max(0.,1.-dot(q,q))))*(1.-.60*s)+k*exp(-max(0.,r-.19)*7.)*.075)*uMoon; }
    return c+vec3(.110,.0030,.0075)*uDoom*(.10+.70*s)*exp(-abs(d.y-.05)*1.9); }`,
  // Nothing at all.
  oled: 'vec3 sky(vec3 d){ return vec3(0.); }',
};

/**
 * key: where the light comes from [degrees to the right, degrees up], its colour, how strong. fill: what comes from above and from
 * below. edge: the lamps left and right that only show as a line along a piece. rim: the board's rim [colour, how rough, light along it].
 * floor: [colour, how rough, how much it mirrors, kind: 0 even, 1 water, 2 cracked over coals, 3 snow, 4 wet street, 5 ice].
 * air: [kind: 0 dust, 1 embers, 2 petals, 3 snow, 4 rain, 5 fireflies, 6 gold dust; colour; how many; how big]. light: the colour of what happens.
 */
export const ROOMS = {
  carbon: { key: [-38, 52, '#f2f5ff', 1.8], fill: ['#5d626b', '#16171a'], edge: ['#ffffff', 1.5], rim: ['#3c4047', .30], floor: ['#101114', .30, .9, 0], air: [0, '#dfe6f5', .5, .8], light: '#9cc4ff' },
  midnight: { key: [-28, 34, '#d2e4ff', 2.0], fill: ['#344b6c', '#0c1522'], edge: ['#7db6ff', 1.7], rim: ['#24384f', .26], floor: ['#04101f', .10, 1, 1], air: [0, '#a8d0ff', .5, .8], light: '#4cb4ff' },
  aurora: { key: [24, 52, '#d9fbec', 1.7], fill: ['#36575f', '#1d1938'], edge: ['#b08cff', 1.8], rim: ['#1d2434', .22], floor: ['#0a1420', .12, 1, 5], air: [3, '#d8fff2', .35, .6], light: '#4deec0' },
  forest: { key: [42, 50, '#ecffe9', 1.9], fill: ['#345546', '#0c1813'], edge: ['#9affc8', 1.3], rim: ['#6a5a34', .34], floor: ['#07120c', .42, .7, 0], air: [5, '#c8ff9a', .30, 1.5], light: '#4be39a' },
  dusk: { key: [10, 20, '#ffcfa6', 2.4], fill: ['#583d5c', '#271621'], edge: ['#ff7a5c', 1.5], rim: ['#8d4f33', .28], floor: ['#12080f', .10, 1, 1], air: [0, '#ffc39a', .6, .9], light: '#ff9a62' },
  sakura: { key: [26, 40, '#fff3f5', 2.1], fill: ['#6c4f63', '#2a1a27'], edge: ['#ff8fbf', 1.6], rim: ['#a8707a', .28], floor: ['#140810', .20, .9, 0], air: [2, '#ffb4cf', .55, 1], light: '#ff8fbd' },
  ember: { key: [-30, 40, '#ffdcc4', 1.7], fill: ['#42261e', '#4d2012'], edge: ['#ff6a2a', 2.0], rim: ['#2c2422', .42], floor: ['#0b0605', .55, .5, 2], air: [1, '#ff7a2a', 1, 1], light: '#ff8a3c' },
  glacier: { key: [-30, 32, '#f0f9ff', 2.0], fill: ['#7892a1', '#3a4f59'], edge: ['#ffffff', 1.4], rim: ['#b5c8d2', .24], floor: ['#7f9cab', .60, .4, 3], air: [3, '#ffffff', .9, 1], light: '#56c4ff' },
  royal: { key: [-26, 46, '#fff1d6', 2.0], fill: ['#4e3974', '#1b112b'], edge: ['#b48cff', 1.5], rim: ['#b98a3a', .24], floor: ['#0d0618', .16, 1, 0], air: [6, '#ffcf6e', .55, .9], light: '#ffc65c' },
  neon: { key: [-44, 38, '#c4f0ff', 1.6], fill: ['#3f376b', '#361738'], edge: ['#ff3f9c', 2.4], rim: ['#14141f', .20, '#ff3f9c'], floor: ['#06060c', .08, 1, 4], air: [4, '#a8d8ff', .9, 1], light: '#ff4fa3' },
  garnet: { key: [-36, 40, '#ffeade', 2.0], fill: ['#50282a', '#1b090a'], edge: ['#ff9c84', 1.3], rim: ['#5a1a1c', .22], floor: ['#120305', .14, 1, 0], air: [0, '#ffcfc0', .4, .8], light: '#ffb09c' },
  noir: { key: [-34, 48, '#e9e2ff', 1.8], fill: ['#4c4954', '#151319'], edge: ['#cfc4ff', 1.6], rim: ['#26242b', .28], floor: ['#0b0a0e', .18, 1, 0], air: [0, '#c9c0e6', .8, .9], light: null },
  oled: { key: [-14, 66, '#f6f9ff', 2.1], fill: ['#2c3032', '#0a0b0c'], edge: ['#ffffff', .9], rim: ['#23262a', .30], floor: ['#000000', .20, .8, 0], air: [0, '#e8f2df', .3, .7], light: '#8fe08f' },
};
ROOMS.classic = { ...ROOMS.carbon, light: '#ffd84a' };

export const skyOf = (id) => SKY[id] ?? SKY.carbon;
