float w_box(vec2 p,vec4 b,float r){vec2 h=b.zw*.5;vec2 q=abs(p-b.xy-h)-h+r;return min(max(q.x,q.y),0.)+length(max(q,vec2(0.)))-r;}
vec2 w_nrm(vec2 p,vec4 b,float r){vec2 h=b.zw*.5;vec2 c=p-b.xy-h;vec2 q=abs(c)-h+r;vec2 s=vec2(c.x<0.?-1.:1.,c.y<0.?-1.:1.);if(q.x>0.&&q.y>0.)return normalize(q)*s;return q.x>q.y?vec2(s.x,0.):vec2(0.,s.y);}
vec3 w_spectrum(float x){return clamp(.55+.55*cos(6.2832*(x+vec3(0.,.33,.67))),0.,1.);}
vec3 w_env(vec3 r){float y=r.y+.16*r.x;float up=smoothstep(-.10,.10,y);vec3 sky=mix(vec3(1.),vec3(.26,.31,.42),smoothstep(.05,.80,y));vec3 low=mix(vec3(.02,.025,.045),vec3(.52,.57,.68),smoothstep(.10,1.,-y));return mix(low,sky,up);}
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
vec3 w_scene(vec2 p){vec3 c=w_back(p);if(VIZ>.5&&VIZ<1.5)c=v_stage(p,RES/DPR,1./DPR,c);if(VIZ>2.5&&VIZ<3.5)c=mix(c,w_field(p,c),w_live()*w_clear(p));if(VIZ>3.5){vec2 q=(p-ORB.xy)/ORB.z;if(dot(q,q)<9.){vec4 o=orb(vec2(q.x,-q.y),1./(ORB.z*DPR));c=c*(1.-o.a)+o.rgb;}}return c;}
vec3 w_view(vec2 p){vec3 c=w_scene(p);if(VIZ>1.5&&VIZ<2.5)c=mix(c,w_trace(p,c),w_live());return c;}
vec3 w_glint(vec2 p,vec2 n){vec2 v=GLINT.xy-p;float d=length(v);v/=max(d,1.);float f=dot(n,v);float fall=1./(1.+pow(d/(GLINT.z*5.5),2.));
  float face=pow(max(f,0.),1.5);float back=pow(max(-f,0.),4.)*.5;float split=smoothstep(.10,.35,abs(f))*(1.-smoothstep(.55,.95,abs(f)));
  vec3 hue=mix(mix(INK,vec3(1.),.35),mix(w_spectrum(f*1.1+d*.004),INK,.25),.62*split);return hue*(face+back+.35*split)*fall*(.55+.75*LEVEL);}
vec3 w_glass(vec2 p,vec3 col,vec4 b,vec4 k){
  if(k.y<0.)return col;float d=w_box(p,b,k.x);float e=1./DPR;if(d>14.)return col;
  vec2 n=w_nrm(p,b,k.x);float in_=(1.-smoothstep(-e*.5,e*.5,d));
  if(k.y<.5||(k.y>.5&&k.y<2.5)){float sh=exp(-max(d,0.)*.30)*(1.-in_);col*=1.-sh*mix(.13,.5,DARK);}
  if(d>e*2.)return col;
  float t=clamp(1.+d/max(k.z,.01),0.,1.);vec3 c=col;
  if(in_>0.&&k.z>0.&&t>0.){vec2 o=-n*t*t*t*k.z*1.9;if(VIZ>1.5&&VIZ<2.5)c=w_view(p+o);else c=vec3(w_scene(p+o*.80).r,w_scene(p+o).g,w_scene(p+o*1.22).b);}
  vec3 g=w_glint(p,n);float top=clamp(-n.y,0.,1.);
  if(k.y<.5&&VIZ>1.5&&VIZ<3.5)c=mix(w_back(p),c,mix(.26,1.,t*t));
  if(k.y<.5){c=mix(mix(c,vec3(1.),.42),c*.46+vec3(.018,.022,.036),DARK);c+=vec3(1.)*(t*t*.05)*mix(1.,.6,DARK);}
  else if(k.y<1.5){float y=(p.y-b.y)/b.w;vec3 q=mix(LENS0,LENS1,y);vec3 s=c*mix(.10,.55,DARK);c=q+s*.5;if(k.w>0.)c=mix(c,v_strip(p-b.xy,b.zw,e,c),smoothstep(k.w,k.w+.16,(p.x-b.x)/b.z));c+=vec3(.55,.65,.9)*t*t*t*.10*top;}
  else if(k.y<2.5){c=mix(mix(c,vec3(1.),.80),c*.36+vec3(.004,.005,.010),DARK);}
  else{float y=(p.y-b.y)/b.w;c=mix(mix(col,vec3(1.)*(1.-.16*y),.85),col+vec3(.13,.15,.20)*(1.-.75*y),DARK);c+=vec3(1.)*pow(t,6.)*.10;}
  float line=(1.-smoothstep(e*.5,e*1.5,abs(d+e)));
  vec3 base=k.y<1.5&&k.y>.5?mix(vec3(.16,.22,.40),vec3(.10,.12,.17),DARK):mix(vec3(1.),vec3(.13,.15,.20),DARK);
  if(k.y>2.5)base=mix(vec3(.34,.39,.50),vec3(.42,.47,.58),DARK);
  float dk=k.y>.5&&k.y<1.5?1.:DARK;
  vec3 lit=mix(mix(base,base*mix(vec3(.55),INK,.8),clamp(g.b+g.g,0.,1.)),base*(.7+.9*top)+g*1.25,dk);
  c=mix(c,lit,line*mix(.95,1.,DARK));
  col=mix(col,c,in_);
  if(DARK<.5&&k.y<2.5){float out_=(1.-smoothstep(e*.5,e*1.5,abs(d-e*.5)));col=mix(col,vec3(.40,.45,.56),out_*.55*(1.-in_));}
  return col;
}
vec3 w_play(vec2 p,vec3 col,vec4 b){
  if(b.z<1.)return col;vec2 q=(p-b.xy)/b.z;float r=length(q);float e=1./(b.z*DPR);if(r>1.7)return col;
  float w=max(.050,1.7/b.z);float a=1.-w;float lit=.30+.70*b.w;float y=q.y*.5+.5;
  col*=1.-mix(.34,.60,DARK)*exp(-max(r-1.,0.)*9.)*smoothstep(-.9,.6,q.y);
  vec3 g=mix(LENS0*1.25+INK*.05,LENS1*.62,smoothstep(.0,.75,y));
  g+=INK*lit*pow(clamp(length(q-vec2(0.,-.62))/1.62,0.,1.),5.)*1.15*smoothstep(.2,.95,y);
  g+=mix(INK,vec3(1.),.6)*lit*(1.-smoothstep(.0,.050,abs(r-(1.-w*2.7))))*pow(clamp(q.y/max(r,.01),0.,1.),5.)*.75;
  g+=w_spectrum(q.x*.75+.12)*lit*(1.-smoothstep(.0,.030,abs(r-(1.-w*2.2))))*pow(clamp(q.y/max(r,.01),0.,1.),2.5)*.42;
  float cres=(1.-smoothstep(.87-e,.87+e,r))*smoothstep(.885-e*2.,.885+.10,length(q-vec2(0.,.13)));g+=vec3(.80,.87,1.)*cres*(.30-.22*q.y);
  col=mix(col,g,1.-smoothstep(a-e,a+e,r));
  float t=clamp((r-a)/w,-.999,.999);float z=sqrt(1.-t*t);vec2 u=q/max(r,.001);vec3 n=vec3(u.x*t,-u.y*t,z);vec3 c=w_env(2.*z*n-vec3(0.,0.,1.));
  c=mix(c,vec3(.92,.95,1.),.18)+INK*lit*pow(max(-t,0.),2.)*.35;
  return mix(col,c,smoothstep(a-w-e,a-w+e,r)*(1.-smoothstep(1.-e,1.+e,r)));
}
vec3 w_beam(vec2 p,vec3 col){
  if(SEEK.z<1.)return col;float e=1./DPR;float x=clamp(p.x,SEEK.x,SEEK.x+SEEK.z);float h=SEEK.x+SEEK.z*SEEK.w;vec2 u=p-vec2(x,SEEK.y);float d=length(u);
  float on=1.-smoothstep(h-.5,h+.5,p.x);
  col=mix(col,mix(vec3(.52,.57,.67),vec3(.17,.20,.27),max(DARK,BED)),(1.-smoothstep(.3,e+.3,d))*(1.-on));
  vec3 hot=mix(INK,vec3(1.),.55);float fade=.35+.65*smoothstep(SEEK.x,h,p.x);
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
  c=mix(c,w_play(p,c,PLAY),SHOW);
  c=mix(c,w_beam(p,c),SHOW);
  c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
  O=vec4(clamp(c,0.,1.),1.);
}
