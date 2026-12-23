float v_bell(float x) {
    return exp2(-x*x);
}

vec2 v_swell(float x, float center, float width) {
    float u = (x-center)/width;
    return v_bell(u)*vec2(1.0,-1.38629436*u/width);
}

float v_line(float d, float w) {
    float u = d/w;
    return 1.0/(1.0+u*u);
}

vec3 v_fold(vec2 a, vec2 b, vec2 shear, float px, float scale, float power, float reverse, float dark) {
    float d = a.x;
    float w = length(vec2(0.0,1.0)+a.y*shear);
    float pixel = sqrt(0.34*px*px+0.00000018*scale*scale);
    float r = pixel*w;
    float endWidth = pixel*length(vec2(0.0,1.0)+b.y*shear);
    float span = abs(b.x-d);
    float inside = abs(smoothstep(-r,r,d)-smoothstep(-endWidth,endWidth,b.x));
    float u = min(abs(d)/(span+r),1.0);
    float silk = inside*(0.095+0.67*exp2(-u*4.1)+0.68*exp2(-u*59.0))*(1.0-u*0.92);
    float halo = 0.33*v_line(d,0.021*scale)+0.084*v_line(d,0.12*scale)+0.66*v_line(d,0.003*scale);
    float split = reverse*(0.00142*scale+0.27*px)*w;
    vec3 q = (d+vec3(-split,0.0,split))/(1.3*r);
    vec3 rim = 1.0/(1.0+q*q);
    vec3 core = 1.08*v_line(d,r)+0.56*rim;
    vec3 dye = mix(1.0-INK*0.82,INK*INK,dark);
    return power*(dye*(0.90*silk+halo)+core*(0.73+dye*0.41));
}

vec3 v_light(vec2 uv, vec2 size, float e, vec3 bg, float strip, float dark) {
    float t = TIME;
    float live = smoothstep(0.0,0.23,LEVEL);
    float bass = live*BASS;
    float high = live*HIGH;
    float mid = live*MID;
    float energy = 0.55*live+0.45*LEVEL;
    float spread = 0.11+0.56*energy+0.33*bass;

    float scale = mix(1.0,1.54,strip);
    float compact = strip*(1.0-smoothstep(420.0,550.0,size.x));
    float inset = smoothstep(600.0,740.0,size.x);
    float fade = mix(1.0,0.006+0.994*smoothstep(0.441+0.145*inset,0.704+0.055*inset,uv.x),strip);
    fade *= mix(1.0,0.055+0.945*smoothstep(0.51,0.645,uv.y),compact);

    float drift = live*(0.072*sin(t*0.28)+0.032*sin(t*0.49));
    float crest = 0.766+0.086*live*sin(0.36*t-1.1);
    float travel = 0.47+0.42*sin(t*0.52-0.4);
    float height = size.y/(1.0+0.72*compact);
    float px = e/height;
    float y = (uv.y-0.50-0.222*compact)*size.y/height;
    float ratio = mix(1.0,1.62,strip);
    float slope = -1.15+0.49*strip+0.14*live*sin(t*0.287);
    float x = uv.x*ratio-0.62*strip+y*slope-0.17*y*y;
    vec2 shear = vec2(height/size.x*ratio,slope-0.34*y);

    vec2 lift = v_swell(x,crest,0.109+0.029*live*sin(0.38*t));
    vec2 dip = v_swell(x,0.18+drift,0.23);
    vec2 sweep = v_swell(x,travel,0.14);
    vec2 base = vec2(y+0.055*(x-0.5)+0.023*bass,0.055);
    base += spread*(0.229*lift-0.213*dip)+0.032*mid*sweep;
    vec2 fan = spread*(0.405*v_swell(x,crest+0.138,0.218)-0.21*v_swell(x,0.11+drift,0.32));
    vec2 rear = base-fan;
    vec2 drop = (0.30+0.066*sin(t*0.53))*v_swell(x,0.325-drift,0.178);
    vec2 tail = base+spread*(drop-0.406*v_swell(x,crest-0.031,0.223));

    float knot = v_bell((x-0.44-drift*0.42)/0.083);
    float beam = 0.13+0.75*energy+0.3*bass;
    float key = beam*(0.10+0.93*lift.x+0.47*knot+1.74*mid*sweep.x+2.25*v_bell((x-crest+0.070)/0.035));
    float tailPower = energy*(0.012+0.44*dip.x+1.12*knot+1.01*v_bell((x-0.22+drift)/0.04));
    float rearPower = energy*(0.026+0.135*knot+0.52*mid*sweep.x+1.54*v_bell((x-crest-0.025)/0.108));
    vec3 light = v_fold(tail,rear,shear,px,scale,tailPower,-1.0,dark);
    light += v_fold(rear,base,shear,px,scale,rearPower,-1.0,dark);
    light += v_fold(base,rear,shear,px,scale,key,1.0,dark);

    vec2 curl = high*(0.041*v_swell(x,crest-0.125,0.112)-0.033*v_swell(x,0.31+drift,0.12));
    float thread = high*smoothstep(0.0,0.015,abs(curl.x));
    light += v_fold(base+curl,base,shear,px,0.6*scale,thread*0.33,-1.0,dark);
    light += v_fold(base+curl*0.42,base,shear,px,0.6*scale,thread*0.25,1.0,dark);
    light += v_fold(rear-curl*0.57,rear,shear,px,0.6*scale,thread*0.25,1.0,dark);

    vec2 crestBack = v_swell(x,crest-0.265,0.24);
    vec2 distant = base+spread*(0.28*crestBack-0.395*lift);
    light += v_fold(distant,tail,shear,px,2.2*scale,energy*(0.012+0.116*crestBack.x),1.0,dark);
    vec3 trans = exp2(-mix(1.08,1.442695,dark)*light*fade);
    return mix(bg*trans,1.0-(1.0-bg)*trans,dark);
}

vec3 v_strip(vec2 p, vec2 size, float e, vec3 bg) {
    return v_light(p/size,size,e,bg,1.0,1.0);
}

vec3 v_stage(vec2 p, vec2 size, float e, vec3 bg) {
    return v_light(p/size,size,e,bg,0.0,DARK);
}
