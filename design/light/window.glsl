float w_box(vec2 p,vec4 b,float r){vec2 h=b.zw*.5;vec2 q=abs(p-b.xy-h)-h+r;return min(max(q.x,q.y),0.)+length(max(q,vec2(0.)))-r;}
vec2 w_nrm(vec2 p,vec4 b,float r){vec2 h=b.zw*.5;vec2 c=p-b.xy-h;vec2 q=abs(c)-h+r;vec2 s=vec2(c.x<0.?-1.:1.,c.y<0.?-1.:1.);if(q.x>0.&&q.y>0.)return normalize(q)*s;return q.x>q.y?vec2(s.x,0.):vec2(0.,s.y);}
vec3 w_spectrum(float x){return clamp(.55+.55*cos(6.2832*(x+vec3(0.,.33,.67))),0.,1.);}
vec3 w_back(vec2 p){
  float y=smoothstep(0.,1.,p.y*DPR/RES.y);float d=length(p-GLINT.xy)/GLINT.z;
  vec3 dark=mix(vec3(.056,.064,.094),vec3(.020,.023,.037),y)+INK*(.05+.05*LEVEL)*exp(-d*.9);
  vec3 light=mix(vec3(.965,.972,.988),vec3(.835,.855,.90),y);light*=mix(vec3(1.),INK,.16*exp(-d*.9));
  return mix(light,dark,DARK);
}
vec2 w_curve(float i){float t=i*.0785398;float k=1.+.032*BASS*sin(t*9.+TIME*4.);return vec2(sin(5.*t+.78+.30*sin(TIME*.21)),sin(4.*t+.12*sin(TIME*.17)))*k;}
vec2 w_near(vec2 u,vec2 v,vec2 a){float s=clamp(dot(u,v)/max(dot(v,v),1e-4),-.5,.5);vec2 g=v+a*s;s=clamp(s+dot(u-v*s-a*(.5*s*s),g)/max(dot(g,g),1e-4),-.5,.5);g=v+a*s;s=clamp(s+dot(u-v*s-a*(.5*s*s),g)/max(dot(g,g),1e-4),-.5,.5);return u-v*s-a*(.5*s*s);}
vec3 w_trace(vec2 p,vec3 bg){
  vec2 s=vec2(RES.x/DPR*.265,RES.y/DPR*.385)*(.88+.12*LEVEL);vec2 q=p-RES/DPR*vec2(.5,.462);if(abs(q.x)>s.x*1.05+70.||abs(q.y)>s.y*1.05+70.)return bg;float m=1e4;vec2 h=vec2(1e2);vec2 a=w_curve(-1.)*s;vec2 b=w_curve(0.)*s;
  for(int i=0;i<80;i++){vec2 n=w_curve(float(i)+1.)*s;vec2 v=(n-a)*.5;vec2 k=n-2.*b+a;vec2 u=q-b-k*.125;if(dot(u,u)<dot(v,v)+2400.){vec2 o=w_near(u,v,k);float d=dot(o,o);if(d<m){m=d;h=o;}}a=b;b=n;}
  m=sqrt(m);float mr=length(h+q*.0032);float mb=length(h-q*.0032);
  float e=1./DPR;vec3 c=vec3((1.-smoothstep(1.3-e,1.3+e,mr)),(1.-smoothstep(1.-e,1.+e,m)),(1.-smoothstep(1.3-e,1.3+e,mb)));
  float core=(1.-smoothstep(1.-e,1.+e,m));vec3 li=mix(INK,vec3(1.),.75);
  vec3 dk=bg+INK*(exp(-m*.11)*.30+exp(-m*.55)*.5)+c*mix(vec3(1.),INK,.6)*.7;dk=mix(dk,li,core);
  vec3 lt=bg*(1.-(1.-INK*.8)*(exp(-m*.14)*.30));lt*=1.-.7*(1.-vec3(c.r,0.,0.))*c.r;lt*=1.-.7*(1.-vec3(0.,0.,1.))*c.b;lt=mix(lt,INK*.42,core);
  return mix(lt,dk,DARK);
}
vec3 w_field(vec2 p,vec3 bg){
  vec2 n=(p-RES/DPR*.5)/(RES.x/DPR)*3.3;vec3 o=vec3(0.);float t=TIME*.5;
  for(int i=0;i<3;i++){float k=1.+float(i-1)*.0045;vec2 q=n*k;
    float a=q.x+.46*sin(q.y*2.3+t*.6)+.2*sin((q.x-q.y)*2.9-t*.43);float b=q.y+.46*cos(q.x*2.1-t*.52)+.2*cos((q.x+q.y)*2.7+t*.47);
    float c=a+.28*sin(b*3.3-t*.7);float d=b+.28*cos(a*3.1+t*.61);
    float u=1.-abs(sin(c*2.5-d*1.6+t*.33));float v=1.-abs(cos(c*1.5+d*2.7-t*.29));
    float l=pow(u,46.)+pow(v,46.)+.32*(pow(u,9.)+pow(v,9.))*(.6+.8*BASS)+1.5*pow(u*v,7.);
    if(i==0)o.r=l;else if(i==1)o.g=l;else o.b=l;}
  float g=o.g;vec3 dk=vec3(.004,.006,.014)+INK*o*.85+vec3(1.)*pow(clamp(o*.62,0.,1.),vec3(2.4));
  vec3 lt=bg*(1.-clamp(o*.8,0.,1.)*(1.-INK*.55))+vec3(.5)*pow(clamp(g*.5,0.,1.),4.);
  return mix(lt,dk,DARK);
}
float w_live(){return mix(.30,1.,smoothstep(0.,.25,LEVEL));}
float w_keep(vec2 p,vec2 c,vec2 h,float r){return smoothstep(0.,r,length(max(abs(p-c)-h,vec2(0.))));}
float w_clear(vec2 p){vec2 s=RES/DPR;return smoothstep(26.,120.,p.y)*w_keep(p,vec2(150.,66.),vec2(130.,24.),130.)*w_keep(p,s-vec2(78.,56.),vec2(56.,8.),70.);}
uint g_pcg(uint v){uint s=v*747796405u+2891336453u;uint k=((s>>((s>>28u)+4u))^s)*277803737u;return (k>>22u)^k;}
float g_hash(vec2 q){return float(g_pcg(uint(int(q.x)+4096)+g_pcg(uint(int(q.y)+4096))))/4294967295.;}
vec3 w_grain(vec2 p,vec3 bg,vec3 c){
  vec3 d=mix(bg-c,c-bg,DARK);float m=max(d.r,max(d.g,d.b));if(m<.002)return c;
  float u=abs(fract(g_hash(floor(p*DPR))+TIME*.22)*2.-1.);float q=1.-exp(-m*mix(5.5,3.4,DARK));
  float dust=1.-smoothstep(.30,.86,m);float hit=(1.-smoothstep(q-.06,q+.06,u))/max(q,.24);
  float far=(1.-smoothstep(.03,.34,m))*(1.-smoothstep(.16,.72,p.y*DPR/RES.y));
  vec3 hue=mix((1.-INK2)*1.05,INK2*1.1,DARK);d=mix(d,hue*m*1.5,far*.85);
  d*=mix(1.,hit,dust*.80)*mix(1.,w_clear(p),dust);return mix(bg-d,bg+d,DARK);
}
vec3 w_scene(vec2 p){vec3 c=w_back(p);if(VIZ>.5&&VIZ<1.5)c=w_grain(p,c,v_stage(p,RES/DPR,1./DPR,c));if(VIZ>2.5&&VIZ<3.5)c=mix(c,w_field(p,c),w_live()*w_clear(p));if(VIZ>3.5&&VIZ<4.5){vec2 q=(p-ORB.xy)/ORB.z;if(dot(q,q)<9.){vec4 o=orb(vec2(q.x,-q.y),1./(ORB.z*DPR));c=c*(1.-o.a)+o.rgb;}}return c;}
vec3 w_view(vec2 p){vec3 c=w_scene(p);vec2 s=RES/DPR;float e=1./DPR;if(VIZ>1.5&&VIZ<2.5)c=mix(c,w_trace(p,c),w_live());if(VIZ>4.5&&VIZ<5.5)c=ripple(p,s,e,c);if(VIZ>5.5&&VIZ<6.5)c=phase(p,s,e,c);if(VIZ>6.5)c=lattice(p,s,e,c);return c;}
vec3 w_glint(vec2 p,vec2 n){vec2 v=GLINT.xy-p;float d=length(v);v/=max(d,1.);float f=dot(n,v);float fall=1./(1.+pow(d/(GLINT.z*5.5),2.));
  float face=pow(max(f,0.),1.5);float back=pow(max(-f,0.),4.)*.5;float split=smoothstep(.10,.35,abs(f))*(1.-smoothstep(.55,.95,abs(f)));
  vec3 hue=mix(mix(INK,vec3(1.),.35),mix(w_spectrum(f*1.1+d*.004),INK,.25),.62*split);return hue*(face+back+.35*split)*fall*(.55+.75*LEVEL);}
vec3 w_glass(vec2 p,vec3 col,vec4 b,vec4 k){
  if(k.y<0.)return col;float d=w_box(p,b,k.x);float e=1./DPR;if(d>14.)return col;
  vec2 n=w_nrm(p,b,k.x);float in_=(1.-smoothstep(-e*.5,e*.5,d));
  if(k.y<.5||(k.y>.5&&k.y<2.5)){float sh=exp(-max(d,0.)*.30)*(1.-in_);col*=1.-sh*mix(.13,.5,DARK);}
  if(d>e*2.)return col;
  float t=clamp(1.+d/max(k.z,.01),0.,1.);vec3 c=col;
  if(in_>0.&&k.z>0.&&t>0.){vec2 o=-n*t*t*t*k.z*1.9;if(VIZ>1.5&&VIZ<2.5||VIZ>4.5)c=w_view(p+o);else c=vec3(w_scene(p+o*.80).r,w_scene(p+o).g,w_scene(p+o*1.22).b);}
  vec3 g=w_glint(p,n);float top=clamp(-n.y,0.,1.);
  if(k.y<.5&&(VIZ>1.5&&VIZ<3.5||VIZ>4.5))c=mix(w_back(p),c,mix(.26,1.,t*t));
  if(k.y<.5){c=mix(mix(c,vec3(1.),.42),c*.46+vec3(.018,.022,.036),DARK);c+=vec3(1.)*(t*t*.05)*mix(1.,.6,DARK);}
  else if(k.y<1.5){float y=(p.y-b.y)/b.w;vec3 q=mix(LENS0,LENS1,y);vec3 s=c*mix(.10,.55,DARK);c=q+s*.5;if(k.w>0.)c=mix(c,v_strip(p-b.xy,b.zw,e,c),smoothstep(k.w,k.w+.16,(p.x-b.x)/b.z));c+=vec3(.55,.65,.9)*t*t*t*.10*top;}
  else if(k.y<2.5){c=mix(mix(c,vec3(1.),.80),c*.36+vec3(.004,.005,.010),DARK);}
  float line=(1.-smoothstep(e*.5,e*1.5,abs(d+e)));
  vec3 base=k.y<1.5&&k.y>.5?mix(vec3(.16,.22,.40),vec3(.10,.12,.17),DARK):mix(vec3(1.),vec3(.13,.15,.20),DARK);
  float dk=k.y>.5&&k.y<1.5?1.:DARK;
  vec3 lit=mix(mix(base,base*mix(vec3(.55),INK,.8),clamp(g.b+g.g,0.,1.)),base*(.7+.9*top)+g*1.25,dk);
  c=mix(c,lit,line*mix(.95,1.,DARK));
  col=mix(col,c,in_);
  if(DARK<.5&&k.y<2.5){float out_=(1.-smoothstep(e*.5,e*1.5,abs(d-e*.5)));col=mix(col,vec3(.40,.45,.56),out_*.55*(1.-in_));}
  return col;
}
float d_cv(float e){return clamp(.5-e*DPR,0.,1.);}
float d_bump(float x,float c,float w){float k=(x-c)/w;return exp(-k*k);}
vec3 d_split(float x){return vec3(.10,.10,.16)+vec3(d_bump(x,.14,.27)+.42*d_bump(x,1.,.16),.88*d_bump(x,.44,.25),d_bump(x,.80,.28))*.95;}
float d_turn(vec2 n,vec2 v){float s=n.x*v.y-n.y*v.x<0.?-1.:1.;return s*acos(clamp(dot(n,v),-1.,1.));}
vec3 d_catch(vec3 c,vec2 n,float band,vec2 v,float amount){
  float a=d_turn(n,v);float k=(1.-smoothstep(.45,1.02,abs(a)))*band*amount;vec3 s=d_split(.5+a/1.9);float white=exp(-a*a*34.);
  return mix(c,mix(mix(clamp(s*1.05,0.,1.)*vec3(.98,.80,1.),vec3(1.),white*.7),mix(s*1.12,vec3(1.),white),DARK),k);
}
vec3 w_dial(vec2 at,vec3 bg,vec4 b,vec4 s){
  float r=b.z;vec2 p=at-b.xy;float d=length(p);if(r<1.||d>r+8.)return bg;
  float hot=s.x;float press=s.y;float lit=s.z;float off=s.w;vec2 n=p/max(d,.001);
  vec2 sun=GLINT.xy-b.xy;sun/=max(length(sun),.001);vec2 ptr=PTR-b.xy+vec2(0.,-r*.2);ptr/=max(length(ptr),.001);
  float prime=step(2.5,b.w);float clearly=step(1.5,b.w)*(1.-prime);
  float w=1.;vec3 c=bg;
  float drop=length(p-vec2(0.,1.5-press))-r;c*=1.-(1.-off)*mix(.16,.34,DARK)*(1.-.5*press)*exp(-max(drop,0.)*.75)*(1.-smoothstep(1.,4.,drop));
  float up=-n.y*.90+n.x*.28;
  vec3 ring=mix(mix(vec3(.50,.55,.66),vec3(.72,.76,.84),smoothstep(-1.,1.,up)),mix(vec3(.13,.15,.20),vec3(.62,.67,.78),pow(clamp(up*.5+.5,0.,1.),2.2)),DARK);
  ring=mix(ring,mix(INK*.42,mix(INK,vec3(1.),.35)*(.30+.60*clamp(up*.5+.5,0.,1.)),DARK),prime*.75);
  c=mix(c,mix(ring,mix(bg,ring,.35),off),d_cv(d-r));
  float f=r-w;float y=clamp(p.y/f*.5+.5,0.,1.);
  vec3 silver=mix(mix(vec3(1.),vec3(.925,.935,.958),y),mix(vec3(.700,.722,.780),vec3(.835,.850,.888),y),press);
  vec3 graphite=mix(mix(vec3(.125,.134,.168),vec3(.082,.090,.120),y),mix(vec3(.050,.056,.080),vec3(.085,.092,.120),y),press);
  vec3 metal=mix(silver,graphite,DARK)*(1.+hot*(1.-press)*mix(.02,.30,DARK));
  vec3 glass=bg*mix(1.,.62,press)+vec3(.86,.92,1.)*(mix(.15,.035,y)*(1.-press)+.07*hot);
  vec3 rest=mix(LENS0*1.15+INK*.03,LENS1*.70,y);vec3 wake=mix(LENS0*1.20+INK*.05,LENS0*1.15+INK*.20,y*y);
  vec3 face=mix(mix(metal,glass,clearly),mix(rest,wake,lit)*(1.+.16*hot)*(1.-.20*press),prime);
  float crest=(1.-d_cv(length(p-vec2(0.,1.5))-f+.9))*d_cv(d-f+.75)*smoothstep(.1,.95,-n.y);
  face+=vec3(.80,.88,1.)*crest*(prime*.30+clearly*.16)*(1.-.75*press);
  float foot=d_cv(abs(d-f+.75)-.25)*smoothstep(.2,1.,n.y);
  face=mix(face,vec3(1.),foot*mix(mix(.6,.08,DARK),.16,max(prime,clearly))*(1.-prime*lit));
  float in1=f-d;float ang=atan(p.y,p.x+.0001);float wander=.62+.38*sin(ang*2.+TIME*.9)*sin(ang*3.-TIME*.55);
  float amp=prime*lit*(.38+.62*smoothstep(-.6,1.,dot(n,sun)))*wander*(.72+.28*LEVEL)*(1.-.35*press);
  face+=INK*exp(-max(in1,0.)/2.6)*amp*.60;face=mix(face,mix(INK,vec3(1.),.80),d_cv(abs(in1-.85)-.35)*amp);
  float turn=d_turn(n,sun);float span=(1.-smoothstep(.30,1.25,abs(turn)))*prime*lit*(.70+.30*LEVEL)*(1.-.5*press);
  vec3 split=mix(d_split(.5+turn/2.2),vec3(1.),exp(-turn*turn*18.));
  face=mix(face,split,d_cv(abs(in1-1.15)-.75)*span);face+=split*exp(-max(in1-1.6,0.)/1.5)*span*.30*step(1.6,in1);
  float sink=smoothstep(-2.6,.4,length(p-vec2(0.,2.4*press))-f)*press*(1.-smoothstep(-.6,.55,n.y));face*=1.-.52*sink;
  c=mix(c,mix(face,mix(bg,face,.30),off),d_cv(d-f));
  c=mix(c,vec3(.02,.025,.05),d_cv(abs(d-f)-.25)*mix(.10,.55,DARK)*(1.-.6*off));
  return d_catch(c,n,d_cv(abs(d-r+.55)-.6),ptr,hot*(1.-off)*(1.-.35*press));
}
vec3 w_beam(vec2 p,vec3 col){
  if(SEEK.z<1.)return col;float e=1./DPR;float x=clamp(p.x,SEEK.x,SEEK.x+SEEK.z);float h=SEEK.x+SEEK.z*SEEK.w;vec2 u=p-vec2(x,SEEK.y);float d=length(u);
  float on=1.-smoothstep(h-.5,h+.5,p.x);
  col=mix(col,mix(vec3(.52,.57,.67),vec3(.17,.20,.27),max(DARK,BED)),(1.-smoothstep(.3,e+.3,d))*(1.-on));
  vec3 hot=mix(INK,vec3(1.),.55);float fade=.35+.65*smoothstep(SEEK.x,max(h,SEEK.x+.01),p.x);
  float gl=max(DARK,BED);
  col+=INK*on*gl*(exp(-d*.9)*.55+exp(-d*.22)*.16)*fade;
  col=mix(col,mix(INK*.78,hot,gl),(1.-smoothstep(1.,1.+e,d))*on);
  vec2 k=p-vec2(h,SEEK.y);float r=length(k);
  col+=mix(INK,vec3(1.),.3)*gl*(exp(-r*.34)*.75+exp(-abs(k.y)*1.7-abs(k.x)*.065)*.55*step(.002,SEEK.w));
  float bead=(1.-smoothstep(5.,5.+e,r));col=mix(col,mix(vec3(.10,.14,.26),vec3(.02),gl),(1.-smoothstep(6.,6.+e,r))*.8);
  float y=k.y/5.;col=mix(col,mix(vec3(1.),mix(INK,vec3(1.),.45),smoothstep(-.2,.9,y)),bead);
  return col;
}
void main(){
  vec2 p=vec2(gl_FragCoord.x,RES.y-gl_FragCoord.y)/DPR;
  vec3 c=w_view(p);
  vec3 bare=c;
  @PANELS@
  c=mix(bare,c,SHOW);
  vec3 plain=c;
  @DIALS@
  c=mix(plain,c,SHOW);
  c=mix(c,w_beam(p,c),SHOW);
  c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
  O=vec4(clamp(c,0.,1.),1.);
}
