float rp_grain(vec2 p) {
    uint n = uint(p.x)*1597334677u + uint(p.y)*3812015801u;
    n = (n ^ (n >> 16u))*2246822519u;
    return float(n ^ (n >> 13u))*2.32830644e-10;
}

vec2 rp_string(float x, float age, float t, float live) {
    float low = mix(0.24,a_past(0.19,age),live);
    float phase = t - 2.0*age;
    float bend = (0.092+0.11*low)*sin(4.4*phase);
    float pluck = 0.075+0.207*low;
    float node = (0.023+0.02*low)*sin(6.1*phase+1.2);
    float envelope = 1.0-x*x;
    float height = pluck + x*bend + node*(4.0*x*x-1.0);
    return vec2(envelope*height, envelope*(bend+8.0*node*x)-2.0*x*height);
}

vec3 ripple(vec2 p, vec2 s, float e, vec3 b) {
    if (p.y <= 44.0 || p.y >= s.y-100.0) return b;
    float room = s.y-144.0;
    float live = smoothstep(0.0,0.18,LEVEL);
    float t = TIME;
    float turn = live*sin(t*0.23);
    float tilt = 0.15 + 0.038*turn;
    float center = 0.442 - 0.008*turn;
    float x = p.x/s.x-center;
    float y = 0.86 + tilt*x - (p.y-44.0)/room;
    float px = e/room;
    float shear = 0.258 + 0.040*turn;
    float depth = 0.76-0.40*y;
    float dx = (0.40*x-shear)/0.399;
    x /= 0.399;
    if (x < -1.0 || min(x,x+dx) > 1.0) return b;

    float shift = 1.0-fract(-t*30.0);
    float first = max(0.0,ceil((y-0.377)*60.0/depth-shift))+shift;
    float last = min(60.0,(y+0.046)*60.0/depth);
    float grain = rp_grain(p/e);
    float dust = grain*grain*grain*mix(0.22,0.49,DARK);
    float width = sqrt(0.39*px*px+0.00000015);
    float transmission = 1.0;
    vec3 light = vec3(0.0);
    vec3 ink = mix(1.0-INK*0.85,INK*INK,DARK);
    vec3 secondary = mix(1.0-INK2*0.86,INK2*INK2,DARK);
    for (int i=0; i<47; ++i) {
        float row = i==0 ? 0.0 : first+float(i-1);
        if ((i>0 && row > last) || transmission == 0.0) break;
        float age = row/60.0;
        float u = x+dx*age;
        if (u < -1.0) break;
        if (u > 1.0) continue;
        float h = y-depth*age;
        vec2 wave = rp_string(u,age,t,live);
        float offset = h-wave.x;
        if (i>0 && offset>0.032) continue;
        if (i>0 && offset< -0.032) break;
        float gradient = (tilt-wave.y/0.399)*room/s.x;
        float d = offset*inversesqrt(1.0+gradient*gradient)/(1.0+0.4*age);
        float core = exp2(-d*d/(width*width));
        float halo = exp2(-abs(d)*205.0);
        float power = (1.0-0.68*age)*(0.43+3.3*wave.x);
        vec3 dye = mix(ink,secondary,smoothstep(0.59,0.99,age));
        float taper = smoothstep(0.0,0.16,1.0-abs(u));
        float spec = exp2(-gradient*gradient*30.0);
        vec3 beam = dye*(core*(1.52+0.49*grain)+halo*(0.14+0.43*dust));
        beam += (dye+0.25*DARK)*spec*(core+halo*(0.28+0.7*dust));
        if (i==0) {
            float aura = exp2(-abs(d)*34.0)*(1.0-smoothstep(0.18,0.27,abs(d)));
            beam += (ink+0.74*DARK)*3.6*core+ink*(1.9*halo+0.72*aura);
            beam += spec*(ink+0.15*DARK)*(halo*2.0+aura*(0.52+dust));
        } else {
            beam *= 1.0-smoothstep(0.018,0.032,abs(offset));
            beam *= smoothstep(0.0,1.0,row)*(1.0-smoothstep(56.0,60.0,row));
        }
        light += transmission*taper*power*beam;
        transmission *= smoothstep(-width,width,d);
    }
    float clear = smoothstep(44.0,102.0,p.y)*smoothstep(100.0,155.0,s.y-p.y);
    clear *= smoothstep(0.0,65.0,length(max(p-vec2(300.0,110.0),vec2(0.0))));
    float energy = (0.31+0.37*live+0.53*LEVEL)*mix(0.66,1.0,DARK);
    return mix(b,vec3(DARK),1.0-exp2(-light*energy*clear));
}
