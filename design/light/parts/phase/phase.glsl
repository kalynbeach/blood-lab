float ph_ease(float x) {
    return x*x*(3.0-2.0*x);
}

float ph_keep(vec2 d, vec2 half_, float r) {
    return ph_ease(clamp(length(max(abs(d)-half_,vec2(0.0)))/r,0.0,1.0));
}

float ph_hair(float d, float e) {
    return clamp(1.0-abs(d)/e,0.0,1.0);
}

vec2 ph_loud(float f) {
    float x = f*5.0;
    float n = floor(x);
    float t = x-n;
    float a = a_now(clamp((n-1.0)*0.2,0.0,1.0));
    float b = a_now(clamp(n*0.2,0.0,1.0));
    float c = a_now(clamp((n+1.0)*0.2,0.0,1.0));
    float d = a_now(clamp((n+2.0)*0.2,0.0,1.0));
    float r = 1.0-t;
    float value = a*r*r*r+b*(3.0*t*t*t-6.0*t*t+4.0)+c*(3.0*r*r*r-6.0*r*r+4.0)+d*t*t*t;
    float slope = -a*r*r+b*(3.0*t*t-4.0*t)+c*(4.0*r-3.0*r*r)+d*t*t;
    return vec2(value/6.0,slope*2.5);
}

vec2 ph_haze(float y, vec2 amp, vec2 u, vec2 w) {
    float a = u.x-w.x;
    float c = u.x+w.x;
    float top = max(sin(a),sin(c));
    float low = min(sin(a),sin(c));
    if (floor((c-1.57079633)/6.2831853) > floor((a-1.57079633)/6.2831853)) {
        top = 1.0;
    }
    if (floor((c+1.57079633)/6.2831853) > floor((a+1.57079633)/6.2831853)) {
        low = -1.0;
    }
    float edge = y > 0.5*(top+low)*amp.x ? top : low;
    float over = max(max(y-top*amp.x,low*amp.x-y),0.0);
    float lean = amp.x*sqrt(max(1.0-edge*edge,0.0))*(abs(u.y)+abs(w.y));
    float d = over/sqrt(1.0+lean*lean);
    return vec2(exp(-d*0.7),0.55*exp(-d*0.17)+0.45*exp(-d*0.045));
}

float ph_wrap(float x) {
    return x-6.2831853*floor(x/6.2831853+0.5);
}

float ph_flare(float y, vec2 amp, vec2 u, vec2 w) {
    float a = ph_wrap(1.57079633-u.x)/w.x;
    float c = ph_wrap(-1.57079633-u.x)/w.x;
    float hot = max(1.0-a*a,0.0)*exp(-abs(y-amp.x)*0.085);
    return hot+max(1.0-c*c,0.0)*exp(-abs(y+amp.x)*0.085);
}

float ph_beat(float a, float b, float w) {
    float inside = max(1.0-a*a,0.0)*max(1.0-b*b,0.0);
    float ring = 0.72+0.28*cos((a-b)*w*15.0);
    return inside*ring;
}

float ph_meet(float y, float amp, float u, float v, float w) {
    float angle = asin(clamp(y/amp,-1.0,1.0));
    float a = ph_wrap(angle-u)/w;
    float b = ph_wrap(3.14159265-angle-u)/w;
    float c = ph_wrap(angle-v)/w;
    float d = ph_wrap(3.14159265-angle-v)/w;
    return min(ph_beat(a,d,w)+ph_beat(b,c,w),1.0);
}

float ph_bundle(float y, vec2 amp, vec2 u, vec2 w, float count, float f, float e) {
    float sigma = 0.36*e+0.17;
    float steep = amp.x*(abs(u.y)+abs(w.y))+abs(amp.y);
    float reach = 2.7*sigma*sqrt(1.0+steep*steep);
    if (abs(y) > amp.x+reach) {
        return 0.0;
    }
    float stride = w.x/count;
    float lo = asin(clamp((y-reach)/amp.x,-1.0,1.0));
    float hi = asin(clamp((y+reach)/amp.x,-1.0,1.0));
    float sum = 0.0;
    for (int k = 0; k < 2; k++) {
        float side = float(k);
        float a = mix(lo,3.14159265-hi,side)-u.x;
        float c = mix(hi,3.14159265-lo,side)-u.x;
        float turn = 6.2831853*floor((a+c)/12.5663706+0.5);
        a -= turn;
        c -= turn;
        float first = max(ceil(a/stride),-floor(count));
        float last = min(floor(c/stride),floor(count));
        if (first <= last) {
            float age = clamp(0.5-0.25*(a+c)/w.x,0.0,1.0);
            float past = a_past(f,age);
            float heard = 0.46+0.5*past+1.9*past*past;
            for (int i = 0; i < 39; i++) {
                float j = first+float(i);
                if (j > last) {
                    break;
                }
                float t = j/count;
                float v = u.x+j*stride;
                float d = y-amp.x*sin(v);
                float s = amp.x*cos(v)*(u.y+w.y*t)+amp.y*sin(v);
                float edge = (1.0-abs(t))*7.0;
                float rim = exp2(-edge*edge);
                float line = exp(-0.5*d*d/((1.0+s*s)*sigma*sigma));
                sum += line*(heard+1.1*rim)*min(count-abs(j),1.0);
            }
        }
    }
    return sum;
}

float ph_scale(vec2 p, vec2 s, float base, vec2 amp, float e) {
    float lg = clamp(p.x/s.x,0.0,1.0)*3.0;
    float decade = floor(lg+0.30103);
    float lead = exp2(3.32192809*(lg+0.30103-decade));
    float near = clamp(floor(lead+0.5),1.0,10.0);
    float at = (decade-0.30103+log2(near)/3.32192809)/3.0;
    float major = near < 1.5 || near > 9.5 ? 1.0 : 0.0;
    float mid = near > 4.5 && near < 5.5 ? 1.0 : 0.0;
    float dx = p.x-at*s.x;
    float dy = p.y-base;
    float tall = 4.0+3.0*mid+7.0*major+16.0*a_now(clamp(at,0.0,1.0));
    float tick = ph_hair(dx,e)*smoothstep(-0.5,0.5,dy+tall)*(1.0-smoothstep(-0.5,0.5,dy));
    float mark = tick*(0.34+0.36*major)+0.16*ph_hair(dy,e);
    float column = (floor(clamp(lg+0.80103,1.0,3.0))-0.30103)/3.0;
    float row = clamp(floor((p.y-s.y*0.487)/amp.y+0.5),-1.0,1.0);
    vec2 q = vec2(p.x-column*s.x,p.y-s.y*0.487-row*amp.y);
    float cross_ = max(ph_hair(q.x,e)*step(abs(q.y),6.0),ph_hair(q.y,e)*step(abs(q.x),6.0));
    return max(mark,0.62*cross_);
}

vec3 phase(vec2 p, vec2 s, float e, vec3 b) {
    float live = smoothstep(0.0,0.22,LEVEL);
    float f = clamp(p.x/s.x,0.0,1.0);
    vec2 loud = live*ph_loud(f);
    loud.y /= s.x;

    float full = min(min(s.y*0.305,s.x*0.34),max(s.y*0.513-156.0,40.0));
    vec2 amp = full*vec2(0.80+0.24*loud.x,0.24*loud.y);
    vec2 w = vec2(0.055+0.34*LEVEL*live+0.90*loud.x,0.90*loud.y);
    float count = 2.0+26.0*smoothstep(0.0,0.85,LEVEL);
    float y = s.y*0.487-p.y;

    float across = (p.x/s.x*2.0-1.0)/1.05;
    float depth = sqrt(max(1.0-across*across,0.02));
    vec2 around = vec2(3.0*asin(clamp(across,-1.0,1.0)),6.0/(1.05*s.x*depth));
    float apart = 0.80+live*(0.40+0.24*sin(TIME*0.23)+0.10*sin(TIME*0.61));
    float lean = 0.35+live*(0.42*sin(TIME*0.17+0.6)+0.10*BASS);
    vec2 u = around+vec2(lean+apart,0.0);
    vec2 v = around+vec2(lean-apart,0.0);

    float front = ph_bundle(y,amp,u,w,count,f,e);
    float back = ph_bundle(y,amp,v,w,count,f,e);
    vec2 near = ph_haze(y,amp,u,w);
    vec2 far = ph_haze(y,amp,v,w);
    float weave = live*ph_meet(y,amp.x,u.x,v.x,w.x);
    float flare = live*(ph_flare(y,amp,u,w)+0.58*ph_flare(y,amp,v,w));

    float lines = 0.62*(front+0.58*back)*(1.0+0.9*weave);
    float haze = (0.10+0.10*loud.x)*(near.y+0.58*far.y)+0.30*flare;
    float marks = ph_scale(p,s,s.y-122.0,vec2(0.0,full),e)*(1.0-0.8*max(near.x,far.x));

    vec3 dye = mix(1.0-INK*0.84,INK*INK+0.02,DARK);
    vec3 other = mix(1.0-INK2*0.84,INK2*INK2+0.02,DARK);
    vec3 tint = mix(dye,other,0.9*weave);
    vec3 light = tint*1.35*lines+mix(dye,other,0.3*weave)*haze+vec3(0.20)*lines*lines/(1.0+0.5*lines);
    light *= mix(1.25,1.0,live);
    float quiet = smoothstep(44.0,140.0,p.y)*(1.0-smoothstep(s.y-150.0,s.y-104.0,p.y));
    quiet *= ph_keep(p-vec2(164.0,77.0),vec2(136.0,33.0),70.0);
    light = light*quiet+mix(dye,vec3(0.5),0.6)*marks*mix(0.35,0.62,live)*smoothstep(44.0,90.0,p.y);
    vec3 trans = exp2(-1.44*light);
    return mix(b*trans,1.0-(1.0-b)*trans,DARK);
}
