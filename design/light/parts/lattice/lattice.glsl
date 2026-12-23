float lt_grain(vec2 p) {
    uint n = uint(p.x)*1664525u+uint(p.y)*1013904223u;
    n = n*747796405u+2891336453u;
    uint h = ((n>>((n>>28u)+4u))^n)*277803737u;
    return float((h>>22u)^h)*2.32830643654e-10;
}

float lt_peak(float x) {
    return exp2(-x*x);
}

vec2 lt_mul(vec2 a, vec2 b) {
    return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);
}

float lt_grid(vec2 z) {
    vec2 d = fract(z+0.5)-0.5;
    return dot(d,d);
}

vec3 lattice(vec2 p, vec2 s, float e, vec3 b) {
    float live = smoothstep(0.0,0.22,LEVEL);
    float low = 0.25*(a_now(0.04)+a_past(0.07,0.11)+a_past(0.12,0.23)+a_past(0.09,0.36));
    float bass = live*(0.78*low+0.22*BASS);
    float mid = live*MID;
    float high = live*(0.6*HIGH+0.4*a_now(0.81));

    float span = min(0.251*s.x,0.415*max(s.y-144.0,1.0));
    vec2 d = abs(p-vec2(s.x*0.5,s.y*0.5-28.0));
    float fade = smoothstep(0.0,span*0.19,min(p.y-44.0,s.y-100.0-p.y));
    fade *= smoothstep(0.0,55.0,max(p.x-300.0,p.y-110.0));
    float size = span*(0.735+0.14*LEVEL+0.09*bass);
    vec2 z = d/vec2(1.57*size,size);
    float r = length(z);
    if (r>1.62 || fade<=0.0) return b;
    fade *= 1.0-smoothstep(1.25,1.61,r);

    float hole = 0.114+0.173*bass;
    float order = 0.36+0.35*live*sin(TIME*0.34)+0.29*mid;
    vec2 square = lt_mul(z,z);
    vec2 w = 2.35*mix(square,lt_mul(square,square),order);
    float inversion = (hole+0.034)*(hole+0.034)/max(r*r,0.01);
    vec2 k = z+inversion*vec2(z.x,-z.y);
    float tilt = 1.5+0.48*live*sin(TIME*0.23-0.9)+0.11*(mid-bass);
    float focus = 49.0+29.0*mid;
    float footprint = e/size*(1.0+inversion);
    float soft = 1.0+4200.0*footprint*footprint;

    float field = 0.0;
    float sparks = 0.0;
    float density = 0.0;
    float caustic = 0.0;
    for (int i=0;i<24;i++) {
        float n = float(i)-11.5;
        vec2 root = lt_mul(k,vec2(n,tilt+3.0*fract(float(i)/4.0)));
        vec2 q = w+n*k;
        float g = lt_grid(q);
        field += exp2(-55.0*g);
        sparks += exp2(-640.0*g/soft)/soft;
        density += exp2(-focus*lt_grid(root));
        caustic += exp2(-93.0*lt_grid(n*k));
    }

    float cloud = lt_peak((r-0.63)/0.23);
    float outline = r+(-0.28+1.08*order)*z.x*z.y;
    float edge = 1.0-smoothstep(0.634,1.09+0.14*high,outline);
    float cut = smoothstep(hole,hole+0.096,r)*smoothstep(0.0,0.085,z.y);
    cut *= smoothstep(0.001,0.016,lt_grid(2.0*z));
    float knots = (0.013+0.024*mid)*density*density*density;
    float rays = (0.005+0.006*bass)*caustic*caustic*caustic;
    float power = edge*(0.096*cloud+0.020*field*field+0.25*sparks+knots+rays);

    float cluster = lt_grid((3.7-0.34*high)*lt_mul(k,k));
    float satellite = (0.044+1.3*high)*lt_peak((r-0.83-0.18*high)/0.185);
    power += satellite*(exp2(-710.0*cluster/soft)*2.4/soft+0.43*exp2(-48.0*cluster));

    float grain = lt_grain(p/e);
    float mass = cut*power*(0.49+4.4*grain*grain*grain*grain);
    float axis = lt_peak(d.y/(0.68*e))*lt_peak(z.x/0.82);
    float beam = (0.26+0.92*lt_peak((z.x-0.5)/0.02)+1.6*lt_peak(z.x/0.015))*axis;
    vec3 hue = mix(INK*INK,INK2,smoothstep(2.97,5.25,density+caustic*0.2));
    vec3 pigment = mix(1.0-hue*0.92,hue,DARK);
    vec3 light = mass*(pigment+0.16*smoothstep(0.31,1.2,power))+beam*mix(1.0-INK2,INK2,DARK);
    vec3 trans = exp2(-light*fade*(0.63+1.65*LEVEL));
    return mix(b*trans+0.13*hue*(1.0-trans),1.0-(1.0-b)*trans,DARK);
}
