float o_peak(float x) {
    return 1.0 / (1.0 + x*x);
}

float o_silk(vec3 q, float px, float ink) {
    float t = TIME;
    float signal = smoothstep(0.0,0.06,LEVEL);
    float bass = signal*BASS;
    float treble = signal*HIGH;
    float motion = LEVEL*smoothstep(0.0,0.08,BASS+MID+HIGH);
    float x = q.x;
    float wave = sin(4.0*x - t*0.94);
    float twist = 0.38 + motion*0.12*sin(t*0.65) - bass*0.10;
    twist += x*(0.24 + bass*0.22 + signal*MID*0.24*cos(t*0.84)) + motion*0.12*wave;
    float a = q.y*cos(twist) - q.z*sin(twist);
    float b = q.y*sin(twist) + q.z*cos(twist);
    float curve = (0.15 - motion*0.085)*sin(4.05*x + 0.14) + 0.045;
    float d = a - curve - bass*0.125*sin(5.0*x + t)*b;
    d += treble*0.021*sin(26.0*x - t*2.7 + 6.0*b);

    float w = 0.0022 + (0.70 + 0.24*abs(b))*px;
    float drift = sin(5.2*x + 1.6*b + t*0.63);
    float span = 0.082 + b*b*(0.37 + motion*0.14*drift);
    float u = -d*b/span;
    float veil = smoothstep(-0.18,0.16,u)*(1.0-smoothstep(0.62,1.08,u));
    float curl = sin(7.0*x + 3.5*u - t*0.52 + 1.3*b);
    float plume = u - 0.44 - 0.26*drift - 0.23*curl;
    float pool = o_peak(plume*(8.5 + 3.8*wave));
    float density = motion*(0.88 + 0.56*wave);
    float silk = b*b*veil*(0.043 + 0.36*o_peak(4.0*u) + pool*density);

    float edge = o_peak(d/w);
    float fork = smoothstep(0.0,1.0,0.53 + 0.56*drift);
    float strand = d + b*span*treble*fork*(0.97+0.27*wave);
    edge += 0.51*treble*fork*o_peak(strand/(0.81*w));
    silk += 0.41*treble*fork*o_peak(strand/0.034);

    float focus = o_peak((x - 0.46*sin(t*0.94)*motion - b*0.34)/0.22);
    float energy = 0.18 + 0.37*LEVEL + 0.29*bass;
    float light = energy*(0.55 + 1.43*focus*o_peak(d/0.17) + 0.76*x*x);
    float halo = 1.2*o_peak(d/0.036) + 0.34*o_peak(d/0.15) + 0.056*o_peak(d/0.5);
    float hot = focus*focus*o_peak(d/0.044);
    return light * (edge*2.65 + ink*ink*(1.65*(silk+halo) + 3.4*hot) + 0.73*hot);
}

float o_sheet(vec3 origin, vec3 ray, float e, float ink) {
    float z = -dot(origin,ray);
    vec3 h = origin + z*ray;
    float radius = 0.45;
    float disc = radius*radius - dot(h,h);
    float blur = 0.0009 + 0.34*e;
    float f = sqrt(0.5*(disc + sqrt(disc*disc+blur*blur)));
    float px = e*(1.1 + 0.16/max(f,0.035));
    float front = o_silk((h-f*ray)/radius, px, ink);
    float back = o_silk((h+f*ray)/radius, px, ink);
    float fade = smoothstep(-blur*1.55,blur,disc);
    float fog = exp(38.0*min(disc,0.0));
    return (front + back*0.55)*mix(0.43*fog,1.0,fade);
}

float o_path(vec3 n, float ior, float e, float ink) {
    vec3 ray = refract(vec3(0.0,0.0,-1.0),n,1.0/ior);
    float lum = o_sheet(n,ray,e,ink);
    if (n.z < 0.47) {
        vec3 hit = n + ray*((-0.52-n.z)/ray.z);
        float rearIndex = 1.35;
        float crit = ior*ior*dot(ray.xy,ray.xy) - rearIndex*rearIndex;
        float tir = smoothstep(-0.45,0.0,crit);
        float obscured = smoothstep(0.37,0.47,n.z);
        float grazing = smoothstep(0.0,0.049+1.15*sqrt(e),n.z);
        vec3 bounce = reflect(ray,vec3(0.0,0.0,1.0));
        float weight = (1.0-obscured)*grazing*(0.095 + 0.905*tir);
        lum += weight*o_sheet(hit,bounce,e*2.0,ink);
    }
    return lum;
}

vec4 orb(vec2 p, float e) {
    float r = length(p);
    if (r >= 3.0) return vec4(0.0);
    float light = 0.28 + 0.47*LEVEL + 0.25*BASS*smoothstep(0.0,0.06,LEVEL);
    vec3 dye = INK*INK;
    float floorY = p.y + 1.052 + 0.026*p.x*p.x;
    float caustic = exp(-6.0*p.x*p.x - 134.0*floorY*floorY);
    caustic += 0.71*o_peak(floorY/(0.009 + e))*exp(-10.0*p.x*p.x);
    float air = exp(-3.9*abs(r-1.0))*(1.0 - smoothstep(2.0,3.0,r));
    vec4 glow = vec4(dye*light*(air*0.135 + caustic*0.54), (1.0-DARK)*light*(air*0.092+caustic*0.52));
    float mask = 1.0 - smoothstep(1.0-e*0.6,1.0+e*0.6,r);
    if (mask <= 0.0) return glow;

    vec2 u = vec2(0.976*p.x + 0.218*p.y, 0.976*p.y - 0.218*p.x);
    vec3 n = normalize(vec3(u,sqrt(max(0.0,1.0-r*r))));
    float ior = 1.89;
    float dn = 0.011 + 0.003*smoothstep(0.66,0.87,r);
    vec3 beam = vec3(o_path(n,ior-dn,e,INK.r),
                     o_path(n,ior,e,INK.g),
                     o_path(n,ior+dn,e,INK.b));

    float side = dot(p,vec2(-0.39,0.921));
    float crown = smoothstep(0.56,1.0,side);
    float foot = smoothstep(0.12,1.0,-side);
    float rim = o_peak((r-0.991+0.51*e)/(0.002+0.66*e));
    float bevel = o_peak((r-0.958)/(0.008+0.55*e));
    float strip = r - 0.966 + 0.275*(1.0-side);
    vec3 offset = (strip + vec3(dn,0.0,-dn)*0.138)/(0.002+0.57*e);
    vec3 spec = crown*crown/(1.0 + offset*offset);
    float sky = dot(p, vec2(-0.26,0.965)) + 0.55*n.z;
    float softbox = smoothstep(0.88,1.125,sky)*smoothstep(0.12,0.5,n.z);
    float glass = 0.001 + 0.024*crown + (1.0-DARK)*n.z*n.z*0.038;
    vec3 lens = vec3(glass) + dye*(0.021+0.041*light)*n.z;
    lens += INK*bevel*(0.023+0.15*foot + 0.07*crown);
    lens += dye*o_peak(strip/0.06)*crown*0.32;

    float arc = r + side*0.135 - 0.79;
    vec3 line = (arc+vec3(dn,0.0,-dn)*0.42)/(0.0024+e);
    lens += (0.16+0.22*INK)*foot*foot/(1.0+line*line);
    lens += INK*o_peak(arc/0.028)*foot*0.22;
    lens += vec3(0.86,0.93,1.0)*(rim*(0.16+crown+0.68*foot) + spec*1.1);
    lens += vec3(0.83,0.91,1.0)*softbox*(0.085+0.16*(1.0-DARK));
    float glint = o_peak((r - 0.82 + 0.47*(0.82-side))/(0.004+0.85*e));
    float key = smoothstep(0.1,0.52,n.z)*o_peak((p.x+0.46)/0.09);
    lens += vec3(0.91,0.97,1.0)*(0.74*glint*key*crown + 0.055*key*softbox);

    lens += 1.0-exp(-beam);
    lens += dye*0.12*light*o_peak(p.y/0.46);
    lens *= 1.0 - (1.0-DARK)*0.78*smoothstep(0.99-1.1*e,1.0,r);
    return mix(glow,vec4(lens,1.0),mask);
}
