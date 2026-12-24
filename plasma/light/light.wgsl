struct Params {
  theme: vec4f,
  sound: vec4f,
  ink: vec4f,
  ink2: vec4f,
  lens0: vec4f,
  lens1: vec4f,
  glint: vec4f,
  orb: vec4f,
  seek: vec4f,
  panelAt0: vec4f, panelGlass0: vec4f,
  panelAt1: vec4f, panelGlass1: vec4f,
  panelAt2: vec4f, panelGlass2: vec4f,
  panelAt3: vec4f, panelGlass3: vec4f,
  panelAt4: vec4f, panelGlass4: vec4f,
  dialAt0: vec4f, dialState0: vec4f,
  dialAt1: vec4f, dialState1: vec4f,
  dialAt2: vec4f, dialState2: vec4f,
  dialAt3: vec4f, dialState3: vec4f,
  iconBox0: vec4f,  iconBox1: vec4f,  iconBox2: vec4f,  iconBox3: vec4f,
  iconAt0: vec4f, iconInk0: vec4f,
  iconAt1: vec4f, iconInk1: vec4f,
  iconAt2: vec4f, iconInk2: vec4f,
  iconAt3: vec4f, iconInk3: vec4f,
  iconAt4: vec4f, iconInk4: vec4f,
  iconAt5: vec4f, iconInk5: vec4f,
  iconAt6: vec4f, iconInk6: vec4f,
  iconAt7: vec4f, iconInk7: vec4f,
  iconAt8: vec4f, iconInk8: vec4f,
  iconAt9: vec4f, iconInk9: vec4f,
  iconAt10: vec4f, iconInk10: vec4f,
  iconAt11: vec4f, iconInk11: vec4f,
  iconAt12: vec4f, iconInk12: vec4f,
  iconAt13: vec4f, iconInk13: vec4f,
  iconAt14: vec4f, iconInk14: vec4f,
  iconAt15: vec4f, iconInk15: vec4f,
  iconAt16: vec4f, iconInk16: vec4f,
  iconAt17: vec4f, iconInk17: vec4f,
  iconAt18: vec4f, iconInk18: vec4f,
  iconAt19: vec4f, iconInk19: vec4f,
  veil0: vec4f, veil1: vec4f, veil2: vec4f,
  heard: vec4f,
  now0: vec4f, now1: vec4f, now2: vec4f, now3: vec4f,
  loud0: vec4f, loud1: vec4f,
  low0: vec4f, low1: vec4f, low2: vec4f, low3: vec4f, low4: vec4f, low5: vec4f, low6: vec4f, low7: vec4f,
  past0: vec4u, past1: vec4u, past2: vec4u, past3: vec4u, past4: vec4u, past5: vec4u, past6: vec4u, past7: vec4u,
  past8: vec4u, past9: vec4u, past10: vec4u, past11: vec4u, past12: vec4u, past13: vec4u, past14: vec4u, past15: vec4u,
  past16: vec4u, past17: vec4u, past18: vec4u, past19: vec4u, past20: vec4u, past21: vec4u, past22: vec4u, past23: vec4u,
  past24: vec4u, past25: vec4u, past26: vec4u, past27: vec4u, past28: vec4u, past29: vec4u, past30: vec4u, past31: vec4u,
  traceBox0: vec4f, traceBox1: vec4f, traceBox2: vec4f, traceBox3: vec4f, traceBox4: vec4f, traceBox5: vec4f, traceBox6: vec4f, traceBox7: vec4f,
  traceBox8: vec4f, traceBox9: vec4f, traceBox10: vec4f, traceBox11: vec4f, traceBox12: vec4f, traceBox13: vec4f, traceBox14: vec4f, traceBox15: vec4f,
  trace0: vec4f, trace1: vec4f, trace2: vec4f, trace3: vec4f, trace4: vec4f, trace5: vec4f, trace6: vec4f, trace7: vec4f,
  trace8: vec4f, trace9: vec4f, trace10: vec4f, trace11: vec4f, trace12: vec4f, trace13: vec4f, trace14: vec4f, trace15: vec4f,
  trace16: vec4f, trace17: vec4f, trace18: vec4f, trace19: vec4f, trace20: vec4f, trace21: vec4f, trace22: vec4f, trace23: vec4f,
  trace24: vec4f, trace25: vec4f, trace26: vec4f, trace27: vec4f, trace28: vec4f, trace29: vec4f, trace30: vec4f, trace31: vec4f,
  trace32: vec4f, trace33: vec4f, trace34: vec4f, trace35: vec4f, trace36: vec4f, trace37: vec4f, trace38: vec4f, trace39: vec4f,
  trace40: vec4f, trace41: vec4f, trace42: vec4f, trace43: vec4f, trace44: vec4f, trace45: vec4f, trace46: vec4f, trace47: vec4f,
  trace48: vec4f, trace49: vec4f, trace50: vec4f, trace51: vec4f, trace52: vec4f, trace53: vec4f, trace54: vec4f, trace55: vec4f,
  trace56: vec4f, trace57: vec4f, trace58: vec4f, trace59: vec4f, trace60: vec4f, trace61: vec4f, trace62: vec4f, trace63: vec4f,
}

const VEIL: f32 = 1.0;
const TRACE: f32 = 2.0;
const FILAMENT: f32 = 3.0;
const ORB: f32 = 4.0;
const RIPPLE: f32 = 5.0;
const PHASE: f32 = 6.0;
const LATTICE: f32 = 7.0;

fn ramp(low: f32, high: f32, x: f32) -> f32 {
  let t = saturate((x - low)*(1.0/(high - low)));
  return t*t*(3.0 - 2.0*t);
}
fn ramp3(low: vec3f, high: vec3f, x: vec3f) -> vec3f {
  let t = saturate((x - low)*(1.0/(high - low)));
  return t*t*(3.0 - 2.0*t);
}
fn peak(x: f32) -> f32 { return 1.0/(1.0 + x*x); }
fn bell(x: f32) -> f32 { return exp2(-x*x); }
fn lane(v: vec4f, i: i32) -> f32 { return select(select(v.x, v.y, i == 1), select(v.z, v.w, i == 3), i > 1); }
fn keep(d: vec2f, h: vec2f) -> f32 { return length(max(abs(d) - h, vec2f(0.0))); }

fn spectrum(x: f32) -> vec3f { return saturate(0.55 + 0.55*cos(6.2832*(x + vec3f(0.0, 0.33, 0.67)))); }

fn backdrop(p: vec2f) -> vec3f {
  let y = ramp(0.0, 1.0, p.y*frame.dpr/frame.resolution.y);
  let near = exp(-length(p - params.glint.zw)*0.0173077);
  if (params.theme.x > 0.5) {
    return mix(vec3f(0.056, 0.064, 0.094), vec3f(0.020, 0.023, 0.037), y) + params.ink.rgb*((0.05 + 0.05*params.sound.x)*near);
  }
  return mix(vec3f(0.965, 0.972, 0.988), vec3f(0.835, 0.855, 0.90), y)*mix(vec3f(1.0), params.ink.rgb, 0.16*near);
}

fn veil_swell(x: f32, center: f32, tight: f32) -> vec2f {
  let u = (x - center)*tight;
  return bell(u)*vec2f(1.0, -1.38629436*u*tight);
}

fn veil_curve(c: vec2f, shear: vec2f) -> vec2f {
  let g = vec2f(0.0, 1.0) + c.y*shear;
  return vec2f(c.x, inverseSqrt(dot(g, g)));
}

fn veil_side(x: f32) -> f32 {
  let t = saturate(0.5*x + 0.5);
  return t*t*(3.0 - 2.0*t);
}

fn veil_fold(a: vec2f, b: vec2f, sharp: f32, split: f32, wide: f32, power: f32, dye: vec3f) -> vec3f {
  let x = a.x*a.y*sharp;
  let u = min(abs(x)/(abs(b.x - a.x)*a.y*sharp + 1.0), 1.0);
  let inside = abs(veil_side(x) - veil_side(b.x*b.y*sharp));
  let silk = inside*(0.095 + 0.67*exp2(-u*4.1) + 0.68*exp2(-u*59.0))*(1.0 - u*0.92);
  let h = a.x*wide;
  let near = 1.0 + 111111.11*h*h;
  let mid = 1.0 + 2267.5737*h*h;
  let far = 1.0 + 69.444444*h*h;
  let halo = (0.66*mid*far + 0.33*near*far + 0.084*near*mid)/(near*mid*far);
  let q = x*0.76923077 + vec3f(-split, 0.0, split);
  let glow = vec4f(0.56, 0.56, 0.56, 1.08)/(1.0 + vec4f(q*q, x*x));
  return power*(dye*(0.90*silk + halo) + (glow.xyz + glow.w)*(0.73 + dye*0.41));
}

fn veil(x: f32, y: f32, shear: vec2f, px: f32, scale: f32, dark: f32) -> vec3f {
  let drift = params.veil0.x;
  let crest = params.veil0.y;
  let spread = params.veil1.x;
  let mid = params.veil1.z;
  let high = params.veil1.w;
  let energy = params.veil2.w;

  let lift = veil_swell(x, crest, params.veil2.x);
  let dip = veil_swell(x, 0.18 + drift, 1.0/0.23);
  let sweep = veil_swell(x, params.veil0.z, 1.0/0.14);
  let base = vec2f(y + 0.055*(x - 0.5) + 0.023*params.veil1.y, 0.055) + spread*(0.229*lift - 0.213*dip) + 0.032*mid*sweep;
  let rear = base - spread*(0.405*veil_swell(x, crest + 0.138, 1.0/0.218) - 0.21*veil_swell(x, 0.11 + drift, 1.0/0.32));
  let tail = base + spread*(params.veil2.y*veil_swell(x, 0.325 - drift, 1.0/0.178) - 0.406*veil_swell(x, crest - 0.031, 1.0/0.223));
  let crest_back = veil_swell(x, crest - 0.265, 1.0/0.24);
  let distant = base + spread*(0.28*crest_back - 0.395*lift);

  let knot = bell((x - 0.44 - drift*0.42)*(1.0/0.083));
  let key = params.veil2.z*(0.10 + 0.93*lift.x + 0.47*knot + 1.74*mid*sweep.x + 2.25*bell((x - crest + 0.070)*(1.0/0.035)));
  let tail_power = energy*(0.012 + 0.44*dip.x + 1.12*knot + 1.01*bell((x - 0.22 + drift)*(1.0/0.04)));
  let rear_power = energy*(0.026 + 0.135*knot + 0.52*mid*sweep.x + 1.54*bell((x - crest - 0.025)*(1.0/0.108)));

  let ink = params.ink.rgb;
  let dye = mix(1.0 - ink*0.82, ink*ink, dark);
  let wide = 1.0/scale;
  let sharp = inverseSqrt(0.34*px*px + 0.00000018*scale*scale);
  let split = (0.00142*scale + 0.27*px)*sharp*0.76923077;
  let b = veil_curve(base, shear);
  let r = veil_curve(rear, shear);
  let t = veil_curve(tail, shear);
  var light = veil_fold(t, r, sharp, -split, wide, tail_power, dye);
  light += veil_fold(r, b, sharp, -split, wide, rear_power, dye);
  light += veil_fold(b, r, sharp, split, wide, key, dye);

  let wider = inverseSqrt(0.34*px*px + 0.00000018*4.84*scale*scale);
  light += veil_fold(veil_curve(distant, shear), t, wider, (0.00142*2.2*scale + 0.27*px)*wider*0.76923077, wide*(1.0/2.2), energy*(0.012 + 0.116*crest_back.x), dye);

  if (high > 0.0) {
    let curl = high*(0.041*veil_swell(x, crest - 0.125, 1.0/0.112) - 0.033*veil_swell(x, 0.31 + drift, 1.0/0.12));
    let thread = high*ramp(0.0, 0.015, abs(curl.x));
    if (thread > 0.0005) {
      let finer = inverseSqrt(0.34*px*px + 0.00000018*0.36*scale*scale);
      let part = (0.00142*0.6*scale + 0.27*px)*finer*0.76923077;
      light += veil_fold(veil_curve(base + curl, shear), b, finer, -part, wide*(1.0/0.6), thread*0.33, dye);
      light += veil_fold(veil_curve(base + curl*0.42, shear), b, finer, part, wide*(1.0/0.6), thread*0.25, dye);
      light += veil_fold(veil_curve(rear - curl*0.57, shear), r, finer, part, wide*(1.0/0.6), thread*0.25, dye);
    }
  }
  return light;
}

fn veil_stage(p: vec2f, size: vec2f, e: f32, bg: vec3f) -> vec3f {
  let dark = params.theme.x;
  let tall = 1.0/size.y;
  let y = p.y*tall - 0.50;
  let slope = params.veil0.w - 1.15;
  let light = veil(p.x/size.x + y*slope - 0.17*y*y, y, vec2f(size.y/size.x, slope - 0.34*y), e*tall, 1.0, dark);
  let trans = exp2(-mix(1.08, 1.442695, dark)*light);
  return mix(bg*trans, 1.0 - (1.0 - bg)*trans, dark);
}

fn veil_strip(p: vec2f, size: vec2f, e: f32, bg: vec3f) -> vec3f {
  let uv = p/size;
  let compact = 1.0 - ramp(420.0, 550.0, size.x);
  let inset = ramp(600.0, 740.0, size.x);
  let fade = (0.006 + 0.994*ramp(0.441 + 0.145*inset, 0.704 + 0.055*inset, uv.x))*mix(1.0, 0.055 + 0.945*ramp(0.51, 0.645, uv.y), compact);
  let height = size.y/(1.0 + 0.72*compact);
  let y = (uv.y - 0.50 - 0.222*compact)*(1.0 + 0.72*compact);
  let slope = params.veil0.w - 0.66;
  let light = veil(uv.x*1.62 - 0.62 + y*slope - 0.17*y*y, y, vec2f(height/size.x*1.62, slope - 0.34*y), e/height, 1.54, 1.0);
  return 1.0 - (1.0 - bg)*exp2(-1.442695*fade*light);
}

fn pcg(v: u32) -> u32 {
  let s = v*747796405u + 2891336453u;
  let k = ((s >> ((s >> 28u) + 4u)) ^ s)*277803737u;
  return (k >> 22u) ^ k;
}

fn room(p: vec2f, size: vec2f) -> f32 {
  return ramp(26.0, 120.0, p.y)
    *ramp(0.0, 130.0, keep(p - vec2f(150.0, 66.0), vec2f(130.0, 24.0)))
    *ramp(0.0, 70.0, keep(p - size + vec2f(78.0, 56.0), vec2f(56.0, 8.0)));
}

fn veil_grain(p: vec2f, size: vec2f, e: f32, bg: vec3f, c: vec3f) -> vec3f {
  let dark = params.theme.x;
  var d = mix(bg - c, c - bg, dark);
  let m = max(d.r, max(d.g, d.b));
  if (m < 0.002) { return c; }
  let cell = floor(p/e);
  let hash = f32(pcg(u32(i32(cell.x) + 4096) + pcg(u32(i32(cell.y) + 4096))))*(1.0/4294967295.0);
  let u = abs(fract(hash + frame.time*0.22)*2.0 - 1.0);
  let q = 1.0 - exp(-m*mix(5.5, 3.4, dark));
  let dust = 1.0 - ramp(0.30, 0.86, m);
  let hit = (1.0 - ramp(q - 0.06, q + 0.06, u))/max(q, 0.24);
  let far = (1.0 - ramp(0.03, 0.34, m))*(1.0 - ramp(0.16, 0.72, p.y/size.y));
  let hue = mix((1.0 - params.ink2.rgb)*1.05, params.ink2.rgb*1.1, dark);
  d = mix(d, hue*m*1.5, far*0.85);
  d *= mix(1.0, hit, dust*0.80)*mix(1.0, room(p, size), dust);
  return mix(bg - d, bg + d, dark);
}

fn trace_near(u: vec2f, v: vec2f, k: vec2f) -> vec2f {
  var s = clamp(dot(u, v)/max(dot(v, v), 1e-4), -0.5, 0.5);
  let g = v + k*s;
  s = clamp(s + dot(u - v*s - k*(0.5*s*s), g)/max(dot(g, g), 1e-4), -0.5, 0.5);
  return u - v*s - k*(0.5*s*s);
}

fn trace_gap(q: vec2f, box: vec4f) -> f32 {
  let gap = max(max(box.xy - q, q - box.zw), vec2f(0.0));
  return dot(gap, gap);
}

fn trace_four0(g: i32) -> vec4f {
  if (g < 2) { return select(params.traceBox4, params.traceBox0, g < 1); }
  return select(params.traceBox12, params.traceBox8, g < 3);
}
fn trace_four1(g: i32) -> vec4f {
  if (g < 2) { return select(params.traceBox5, params.traceBox1, g < 1); }
  return select(params.traceBox13, params.traceBox9, g < 3);
}
fn trace_four2(g: i32) -> vec4f {
  if (g < 2) { return select(params.traceBox6, params.traceBox2, g < 1); }
  return select(params.traceBox14, params.traceBox10, g < 3);
}
fn trace_four3(g: i32) -> vec4f {
  if (g < 2) { return select(params.traceBox7, params.traceBox3, g < 1); }
  return select(params.traceBox15, params.traceBox11, g < 3);
}

fn trace_pair0(i: i32) -> vec4f {
  if (i < 8) {
    if (i < 4) {
      if (i < 2) {
        if (i < 1) { return params.trace0; }
        return params.trace4;
      }
      if (i < 3) { return params.trace8; }
      return params.trace12;
    }
    if (i < 6) {
      if (i < 5) { return params.trace16; }
      return params.trace20;
    }
    if (i < 7) { return params.trace24; }
    return params.trace28;
  }
  if (i < 12) {
    if (i < 10) {
      if (i < 9) { return params.trace32; }
      return params.trace36;
    }
    if (i < 11) { return params.trace40; }
    return params.trace44;
  }
  if (i < 14) {
    if (i < 13) { return params.trace48; }
    return params.trace52;
  }
  if (i < 15) { return params.trace56; }
  return params.trace60;
}

fn trace_pair1(i: i32) -> vec4f {
  if (i < 8) {
    if (i < 4) {
      if (i < 2) {
        if (i < 1) { return params.trace1; }
        return params.trace5;
      }
      if (i < 3) { return params.trace9; }
      return params.trace13;
    }
    if (i < 6) {
      if (i < 5) { return params.trace17; }
      return params.trace21;
    }
    if (i < 7) { return params.trace25; }
    return params.trace29;
  }
  if (i < 12) {
    if (i < 10) {
      if (i < 9) { return params.trace33; }
      return params.trace37;
    }
    if (i < 11) { return params.trace41; }
    return params.trace45;
  }
  if (i < 14) {
    if (i < 13) { return params.trace49; }
    return params.trace53;
  }
  if (i < 15) { return params.trace57; }
  return params.trace61;
}

fn trace_pair2(i: i32) -> vec4f {
  if (i < 8) {
    if (i < 4) {
      if (i < 2) {
        if (i < 1) { return params.trace2; }
        return params.trace6;
      }
      if (i < 3) { return params.trace10; }
      return params.trace14;
    }
    if (i < 6) {
      if (i < 5) { return params.trace18; }
      return params.trace22;
    }
    if (i < 7) { return params.trace26; }
    return params.trace30;
  }
  if (i < 12) {
    if (i < 10) {
      if (i < 9) { return params.trace34; }
      return params.trace38;
    }
    if (i < 11) { return params.trace42; }
    return params.trace46;
  }
  if (i < 14) {
    if (i < 13) { return params.trace50; }
    return params.trace54;
  }
  if (i < 15) { return params.trace58; }
  return params.trace62;
}

fn trace_pair3(i: i32) -> vec4f {
  if (i < 8) {
    if (i < 4) {
      if (i < 2) {
        if (i < 1) { return params.trace3; }
        return params.trace7;
      }
      if (i < 3) { return params.trace11; }
      return params.trace15;
    }
    if (i < 6) {
      if (i < 5) { return params.trace19; }
      return params.trace23;
    }
    if (i < 7) { return params.trace27; }
    return params.trace31;
  }
  if (i < 12) {
    if (i < 10) {
      if (i < 9) { return params.trace35; }
      return params.trace39;
    }
    if (i < 11) { return params.trace43; }
    return params.trace47;
  }
  if (i < 14) {
    if (i < 13) { return params.trace51; }
    return params.trace55;
  }
  if (i < 15) { return params.trace59; }
  return params.trace63;
}

fn trace(p: vec2f, size: vec2f, e: f32, bg: vec3f) -> vec3f {
  let q = p - size*vec2f(0.5, 0.462);
  var c = vec3f(1e4, 1e2, 1e2);
  var left = 0u;
  for (var g = 0; g < 4; g++) {
    let near = vec4f(trace_gap(q, trace_four0(g)), trace_gap(q, trace_four1(g)), trace_gap(q, trace_four2(g)), trace_gap(q, trace_four3(g)));
    left |= dot(select(vec4u(0u), vec4u(1u, 2u, 4u, 8u), near < vec4f(1700.0)), vec4u(1u)) << u32(4*g);
  }
  for (var turn = 0; turn < 16; turn++) {
    if (left == 0u) { break; }
    let i = i32(firstLeadingBit(left));
    left ^= 1u << u32(i);
    let w0 = trace_pair0(i);
    let w1 = trace_pair1(i);
    let w2 = trace_pair2(i);
    let w3 = trace_pair3(i);
    let w4 = trace_pair0((i + 1) & 15);
    var a = trace_pair3((i + 15) & 15).zw;
    var b = w0.xy;
    for (var j = 0; j < 8; j++) {
      let pair = select(select(w0, w1, j > 0), select(select(w2, w3, j > 4), w4, j > 6), j > 2);
      let n = select(pair.xy, pair.zw, (j & 1) == 0);
      let v = (n - a)*0.5;
      let k = n - 2.0*b + a;
      let u = q - b - k*0.125;
      if (dot(u, u) < 0.6*dot(v, v) + 2.0*min(c.x, 1700.0)) {
        let o = trace_near(u, v, k);
        let d = dot(o, o);
        if (d < c.x) { c = vec3f(d, o); }
      }
      a = b;
      b = n;
    }
  }
  if (c.x > 9999.0) { return bg; }
  let m = sqrt(c.x);
  let mr = length(c.yz + q*0.0032);
  let mb = length(c.yz - q*0.0032);
  let ink = params.ink.rgb;
  let line = 1.0 - ramp3(vec3f(1.3 - e, 1.0 - e, 1.3 - e), vec3f(1.3 + e, 1.0 + e, 1.3 + e), vec3f(mr, m, mb));
  if (params.theme.x > 0.5) {
    let glow = bg + ink*(exp(-m*0.11)*0.30 + exp(-m*0.55)*0.5) + line*mix(vec3f(1.0), ink, 0.6)*0.7;
    return mix(glow, mix(ink, vec3f(1.0), 0.75), line.g);
  }
  var stain = bg*(1.0 - (1.0 - ink*0.8)*(exp(-m*0.14)*0.30));
  stain *= 1.0 - 0.7*(1.0 - vec3f(line.r, 0.0, 0.0))*line.r;
  stain *= 1.0 - 0.7*(1.0 - vec3f(0.0, 0.0, 1.0))*line.b;
  return mix(stain, ink*0.42, line.g);
}

fn filament(p: vec2f, size: vec2f, bg: vec3f) -> vec3f {
  let n = (p - size*0.5)/size.x*3.3;
  let t = frame.time*0.5;
  let k = vec3f(0.9955, 1.0, 1.0045);
  let x = n.x*k;
  let y = n.y*k;
  let a = x + 0.46*sin(y*2.3 + t*0.6) + 0.2*sin((x - y)*2.9 - t*0.43);
  let b = y + 0.46*cos(x*2.1 - t*0.52) + 0.2*cos((x + y)*2.7 + t*0.47);
  let c = a + 0.28*sin(b*3.3 - t*0.7);
  let d = b + 0.28*cos(a*3.1 + t*0.61);
  let u = 1.0 - abs(sin(c*2.5 - d*1.6 + t*0.33));
  let v = 1.0 - abs(cos(c*1.5 + d*2.7 - t*0.29));
  let w = u*v;
  let w2 = w*w;
  let o = pow(u, vec3f(46.0)) + pow(v, vec3f(46.0)) + 0.32*(pow(u, vec3f(9.0)) + pow(v, vec3f(9.0)))*(0.6 + 0.8*params.sound.y) + 1.5*w2*w2*w2*w;
  let ink = params.ink.rgb;
  if (params.theme.x > 0.5) {
    return vec3f(0.004, 0.006, 0.014) + ink*o*0.85 + pow(saturate(o*0.62), vec3f(2.4));
  }
  let core = saturate(o.g*0.5);
  return bg*(1.0 - saturate(o*0.8)*(1.0 - ink*0.55)) + 0.5*core*core*core*core;
}

fn orb_silk(q: vec3f, px: f32, ink: f32) -> f32 {
  let t = frame.time;
  let signal = ramp(0.0, 0.06, params.sound.x);
  let bass = signal*params.sound.y;
  let treble = signal*params.sound.w;
  let motion = params.sound.x*ramp(0.0, 0.08, params.sound.y + params.sound.z + params.sound.w);
  let x = q.x;
  let wave = sin(4.0*x - t*0.94);
  var twist = 0.38 + motion*0.12*sin(t*0.65) - bass*0.10;
  twist += x*(0.24 + bass*0.22 + signal*params.sound.z*0.24*cos(t*0.84)) + motion*0.12*wave;
  let ct = cos(twist);
  let st = sin(twist);
  let a = q.y*ct - q.z*st;
  let b = q.y*st + q.z*ct;
  let curve = (0.15 - motion*0.085)*sin(4.05*x + 0.14) + 0.045;
  var d = a - curve - bass*0.125*sin(5.0*x + t)*b;
  d += treble*0.021*sin(26.0*x - t*2.7 + 6.0*b);

  let w = 0.0022 + (0.70 + 0.24*abs(b))*px;
  let drift = sin(5.2*x + 1.6*b + t*0.63);
  let span = 0.082 + b*b*(0.37 + motion*0.14*drift);
  let u = -d*b/span;
  let sheet = ramp(-0.18, 0.16, u)*(1.0 - ramp(0.62, 1.08, u));
  let curl = sin(7.0*x + 3.5*u - t*0.52 + 1.3*b);
  let plume = u - 0.44 - 0.26*drift - 0.23*curl;
  let pool = peak(plume*(8.5 + 3.8*wave));
  let density = motion*(0.88 + 0.56*wave);
  var silk = b*b*sheet*(0.043 + 0.36*peak(4.0*u) + pool*density);

  var edge = peak(d/w);
  let fork = ramp(0.0, 1.0, 0.53 + 0.56*drift);
  let strand = d + b*span*treble*fork*(0.97 + 0.27*wave);
  edge += 0.51*treble*fork*peak(strand/(0.81*w));
  silk += 0.41*treble*fork*peak(strand*(1.0/0.034));

  let focus = peak((x - 0.46*sin(t*0.94)*motion - b*0.34)*(1.0/0.22));
  let energy = 0.18 + 0.37*params.sound.x + 0.29*bass;
  let light = energy*(0.55 + 1.43*focus*peak(d*(1.0/0.17)) + 0.76*x*x);
  let halo = 1.2*peak(d*(1.0/0.036)) + 0.34*peak(d*(1.0/0.15)) + 0.056*peak(d*(1.0/0.5));
  let hot = focus*focus*peak(d*(1.0/0.044));
  return light*(edge*2.65 + ink*ink*(1.65*(silk + halo) + 3.4*hot) + 0.73*hot);
}

fn orb_sheet(origin: vec3f, ray: vec3f, e: f32, ink: f32) -> f32 {
  let h = origin - dot(origin, ray)*ray;
  let disc = 0.2025 - dot(h, h);
  let blur = 0.0009 + 0.34*e;
  let f = sqrt(0.5*(disc + sqrt(disc*disc + blur*blur)));
  let px = e*(1.1 + 0.16/max(f, 0.035));
  let front = orb_silk((h - f*ray)*(1.0/0.45), px, ink);
  let back = orb_silk((h + f*ray)*(1.0/0.45), px, ink);
  let fade = ramp(-blur*1.55, blur, disc);
  let fog = exp(38.0*min(disc, 0.0));
  return (front + back*0.55)*mix(0.43*fog, 1.0, fade);
}

fn orb_path(n: vec3f, ior: f32, e: f32, ink: f32) -> f32 {
  let eta = 1.0/ior;
  let ray = vec3f(0.0, 0.0, -eta) + (eta*n.z - sqrt(1.0 - eta*eta*(1.0 - n.z*n.z)))*n;
  var lum = orb_sheet(n, ray, e, ink);
  if (n.z < 0.47) {
    let hit = n + ray*((-0.52 - n.z)/ray.z);
    let crit = ior*ior*dot(ray.xy, ray.xy) - 1.8225;
    let tir = ramp(-0.45, 0.0, crit);
    let obscured = ramp(0.37, 0.47, n.z);
    let grazing = ramp(0.0, 0.049 + 1.15*sqrt(e), n.z);
    let weight = (1.0 - obscured)*grazing*(0.095 + 0.905*tir);
    lum += weight*orb_sheet(hit, vec3f(ray.xy, -ray.z), e*2.0, ink);
  }
  return lum;
}

fn orb(p: vec2f, e: f32) -> vec4f {
  let r = length(p);
  let dark = params.theme.x;
  let ink = params.ink.rgb;
  let light = 0.28 + 0.47*params.sound.x + 0.25*params.sound.y*ramp(0.0, 0.06, params.sound.x);
  let dye = ink*ink;
  let floor_y = p.y + 1.052 + 0.026*p.x*p.x;
  let caustic = exp(-6.0*p.x*p.x - 134.0*floor_y*floor_y) + 0.71*peak(floor_y/(0.009 + e))*exp(-10.0*p.x*p.x);
  let air = exp(-3.9*abs(r - 1.0))*(1.0 - ramp(2.0, 3.0, r));
  let glow = vec4f(dye*light*(air*0.135 + caustic*0.54), (1.0 - dark)*light*(air*0.092 + caustic*0.52));
  let mask = 1.0 - ramp(1.0 - e*0.6, 1.0 + e*0.6, r);
  if (mask <= 0.0) { return glow; }

  let n = normalize(vec3f(0.976*p.x + 0.218*p.y, 0.976*p.y - 0.218*p.x, sqrt(max(0.0, 1.0 - r*r))));
  let dn = 0.011 + 0.003*ramp(0.66, 0.87, r);
  let split = vec3f(dn, 0.0, -dn);
  let beam_r = orb_path(n, 1.89 - dn, e, ink.r);
  let beam_g = orb_path(n, 1.89, e, ink.g);
  let beam_b = orb_path(n, 1.89 + dn, e, ink.b);

  let side = dot(p, vec2f(-0.39, 0.921));
  let crown = ramp(0.56, 1.0, side);
  let foot = ramp(0.12, 1.0, -side);
  let rim = peak((r - 0.991 + 0.51*e)/(0.002 + 0.66*e));
  let bevel = peak((r - 0.958)/(0.008 + 0.55*e));
  let strip = r - 0.966 + 0.275*(1.0 - side);
  let offset = (strip + split*0.138)/(0.002 + 0.57*e);
  let spec = crown*crown/(1.0 + offset*offset);
  let sky = dot(p, vec2f(-0.26, 0.965)) + 0.55*n.z;
  let softbox = ramp(0.88, 1.125, sky)*ramp(0.12, 0.5, n.z);
  let body = 0.001 + 0.024*crown + (1.0 - dark)*n.z*n.z*0.038;
  var lens = body + dye*((0.021 + 0.041*light)*n.z);
  lens += ink*bevel*(0.023 + 0.15*foot + 0.07*crown);
  lens += dye*peak(strip*(1.0/0.06))*crown*0.32;

  let arc = r + side*0.135 - 0.79;
  let line = (arc + split*0.42)/(0.0024 + e);
  lens += (0.16 + 0.22*ink)*foot*foot/(1.0 + line*line);
  lens += ink*peak(arc*(1.0/0.028))*foot*0.22;
  lens += vec3f(0.86, 0.93, 1.0)*(rim*(0.16 + crown + 0.68*foot) + spec*1.1);
  lens += vec3f(0.83, 0.91, 1.0)*softbox*(0.085 + 0.16*(1.0 - dark));
  let glint = peak((r - 0.82 + 0.47*(0.82 - side))/(0.004 + 0.85*e));
  let key = ramp(0.1, 0.52, n.z)*peak((p.x + 0.46)*(1.0/0.09));
  lens += vec3f(0.91, 0.97, 1.0)*(0.74*glint*key*crown + 0.055*key*softbox);

  lens += 1.0 - exp(-vec3f(beam_r, beam_g, beam_b));
  lens += dye*0.12*light*peak(p.y*(1.0/0.46));
  lens *= 1.0 - (1.0 - dark)*0.78*ramp(0.99 - 1.1*e, 1.0, r);
  return mix(glow, vec4f(lens, 1.0), mask);
}

fn low_half(i: i32) -> vec4f {
  if (i < 4) {
    if (i < 2) { if (i < 1) { return params.low0; } return params.low1; }
    if (i < 3) { return params.low2; }
    return params.low3;
  }
  if (i < 6) { if (i < 5) { return params.low4; } return params.low5; }
  if (i < 7) { return params.low6; }
  return params.low7;
}

fn low_past(age: f32) -> f32 {
  let x = age*30.0;
  let step_ = params.heard.x;
  if (x < step_) { return mix(params.low0.x, params.low0.y, x/step_); }
  let k = min(x - step_, 30.0);
  let r = min(i32(k), 29) + 1;
  let a = low_half(r >> 2u);
  let b = low_half((r + 1) >> 2u);
  return mix(lane(a, r & 3), lane(b, (r + 1) & 3), k - f32(r - 1));
}

fn ripple_grain(p: vec2f) -> f32 {
  var n = u32(p.x)*1597334677u + u32(p.y)*3812015801u;
  n = (n ^ (n >> 16u))*2246822519u;
  return f32(n ^ (n >> 13u))*2.32830644e-10;
}

fn ripple_string(x: f32, age: f32, live: f32) -> vec2f {
  let low = mix(0.24, low_past(age), live);
  let phase = frame.time - 2.0*age;
  let bend = (0.092 + 0.11*low)*sin(4.4*phase);
  let pluck = 0.075 + 0.207*low;
  let node = (0.023 + 0.02*low)*sin(6.1*phase + 1.2);
  let envelope = 1.0 - x*x;
  let height = pluck + x*bend + node*(4.0*x*x - 1.0);
  return vec2f(envelope*height, envelope*(bend + 8.0*node*x) - 2.0*x*height);
}

fn ripple(p: vec2f, s: vec2f, e: f32, b: vec3f) -> vec3f {
  if (p.y <= 44.0 || p.y >= s.y - 100.0) { return b; }
  let dark = params.theme.x;
  let tall = s.y - 144.0;
  let live = ramp(0.0, 0.18, params.sound.x);
  let t = frame.time;
  let turn = live*sin(t*0.23);
  let tilt = 0.15 + 0.038*turn;
  let center = 0.442 - 0.008*turn;
  let across = p.x/s.x - center;
  let y = 0.86 + tilt*across - (p.y - 44.0)/tall;
  let px = e/tall;
  let shear = 0.258 + 0.040*turn;
  let depth = 0.76 - 0.40*y;
  let dx = (0.40*across - shear)*(1.0/0.399);
  let x = across*(1.0/0.399);
  if (x < -1.0 || min(x, x + dx) > 1.0) { return b; }

  let shift = 1.0 - fract(-t*30.0);
  let first = max(0.0, ceil((y - 0.377)*60.0/depth - shift)) + shift;
  let last = min(60.0, (y + 0.046)*60.0/depth);
  let speck = ripple_grain(p/e);
  let dust = speck*speck*speck*mix(0.22, 0.49, dark);
  let width = sqrt(0.39*px*px + 0.00000015);
  var transmission = 1.0;
  var light = vec3f(0.0);
  let ink = mix(1.0 - params.ink.rgb*0.85, params.ink.rgb*params.ink.rgb, dark);
  let secondary = mix(1.0 - params.ink2.rgb*0.86, params.ink2.rgb*params.ink2.rgb, dark);
  for (var i = 0; i < 47; i++) {
    let row = select(first + f32(i - 1), 0.0, i == 0);
    if ((i > 0 && row > last) || transmission == 0.0) { break; }
    let age = row*(1.0/60.0);
    let u = x + dx*age;
    if (u < -1.0) { break; }
    if (u > 1.0) { continue; }
    let h = y - depth*age;
    let wave = ripple_string(u, age, live);
    let offset = h - wave.x;
    if (i > 0 && offset > 0.032) { continue; }
    if (i > 0 && offset < -0.032) { break; }
    let gradient = (tilt - wave.y*(1.0/0.399))*tall/s.x;
    let d = offset*inverseSqrt(1.0 + gradient*gradient)/(1.0 + 0.4*age);
    let core = exp2(-d*d/(width*width));
    let halo = exp2(-abs(d)*205.0);
    let power = (1.0 - 0.68*age)*(0.43 + 3.3*wave.x);
    let dye = mix(ink, secondary, ramp(0.59, 0.99, age));
    let taper = ramp(0.0, 0.16, 1.0 - abs(u));
    let spec = exp2(-gradient*gradient*30.0);
    var beam = dye*(core*(1.52 + 0.49*speck) + halo*(0.14 + 0.43*dust));
    beam += (dye + 0.25*dark)*spec*(core + halo*(0.28 + 0.7*dust));
    if (i == 0) {
      let aura = exp2(-abs(d)*34.0)*(1.0 - ramp(0.18, 0.27, abs(d)));
      beam += (ink + 0.74*dark)*3.6*core + ink*(1.9*halo + 0.72*aura);
      beam += spec*(ink + 0.15*dark)*(halo*2.0 + aura*(0.52 + dust));
    } else {
      beam *= 1.0 - ramp(0.018, 0.032, abs(offset));
      beam *= ramp(0.0, 1.0, row)*(1.0 - ramp(56.0, 60.0, row));
    }
    light += transmission*taper*power*beam;
    transmission *= ramp(-width, width, d);
  }
  var clear = ramp(44.0, 102.0, p.y)*ramp(100.0, 155.0, s.y - p.y);
  clear *= ramp(0.0, 65.0, length(max(p - vec2f(300.0, 110.0), vec2f(0.0))));
  let energy = (0.31 + 0.37*live + 0.53*params.sound.x)*mix(0.66, 1.0, dark);
  return mix(b, vec3f(dark), 1.0 - exp2(-light*energy*clear));
}

fn past_row(i: i32) -> vec4u {
  if (i < 16) {
    if (i < 8) {
      if (i < 4) {
        if (i < 2) { if (i < 1) { return params.past0; } return params.past1; }
        if (i < 3) { return params.past2; }
        return params.past3;
      }
      if (i < 6) { if (i < 5) { return params.past4; } return params.past5; }
      if (i < 7) { return params.past6; }
      return params.past7;
    }
    if (i < 12) {
      if (i < 10) { if (i < 9) { return params.past8; } return params.past9; }
      if (i < 11) { return params.past10; }
      return params.past11;
    }
    if (i < 14) { if (i < 13) { return params.past12; } return params.past13; }
    if (i < 15) { return params.past14; }
    return params.past15;
  }
  if (i < 24) {
    if (i < 20) {
      if (i < 18) { if (i < 17) { return params.past16; } return params.past17; }
      if (i < 19) { return params.past18; }
      return params.past19;
    }
    if (i < 22) { if (i < 21) { return params.past20; } return params.past21; }
    if (i < 23) { return params.past22; }
    return params.past23;
  }
  if (i < 28) {
    if (i < 26) { if (i < 25) { return params.past24; } return params.past25; }
    if (i < 27) { return params.past26; }
    return params.past27;
  }
  if (i < 30) { if (i < 29) { return params.past28; } return params.past29; }
  if (i < 31) { return params.past30; }
  return params.past31;
}

fn past_band(row: vec4u, band: i32) -> f32 {
  let word = select(select(row.x, row.y, band > 3), select(row.z, row.w, band > 11), band > 7);
  return f32((word >> (u32(band & 3)*8u)) & 255u)*(1.0/255.0);
}

fn past_at(row: vec4u, f: f32) -> f32 {
  let x = saturate(f)*15.0;
  let i = min(i32(x), 14);
  return mix(past_band(row, i), past_band(row, i + 1), x - f32(i));
}

fn heard_past(f: f32, age: f32) -> f32 {
  let x = saturate(age)*30.0;
  let step_ = params.heard.x;
  var r = 0;
  var k = x/max(step_, 1e-5);
  if (x >= step_) {
    let since = min(x - step_, 30.0);
    r = min(i32(since), 29);
    k = since - f32(r);
    r++;
  }
  return mix(past_at(past_row(r), f), past_at(past_row(r + 1), f), k);
}

fn now_band(i: i32) -> f32 {
  let j = i >> 2u;
  return lane(select(select(params.now0, params.now1, j == 1), select(params.now2, params.now3, j == 3), j > 1), i & 3);
}

fn heard_now(f: f32) -> f32 {
  let x = saturate(f)*15.0;
  let i = min(i32(x), 14);
  return mix(now_band(i), now_band(i + 1), x - f32(i));
}

fn phase_knot(i: i32) -> f32 {
  let j = clamp(i, 0, 5);
  return lane(select(params.loud0, params.loud1, j > 3), j & 3);
}

fn phase_loud(f: f32) -> vec2f {
  let x = f*5.0;
  let n = i32(x);
  let t = x - f32(n);
  let a = phase_knot(n - 1);
  let b = phase_knot(n);
  let c = phase_knot(n + 1);
  let d = phase_knot(n + 2);
  let r = 1.0 - t;
  let value = a*r*r*r + b*(3.0*t*t*t - 6.0*t*t + 4.0) + c*(3.0*r*r*r - 6.0*r*r + 4.0) + d*t*t*t;
  let slope = -a*r*r + b*(3.0*t*t - 4.0*t) + c*(4.0*r - 3.0*r*r) + d*t*t;
  return vec2f(value*(1.0/6.0), slope*2.5);
}

fn hair(d: f32, e: f32) -> f32 { return saturate(1.0 - abs(d)/e); }

fn phase_haze(y: f32, amp: vec2f, u: vec2f, w: vec2f) -> vec2f {
  let a = u.x - w.x;
  let c = u.x + w.x;
  let sa = sin(a);
  let sc = sin(c);
  var top = max(sa, sc);
  var low = min(sa, sc);
  if (floor((c - 1.57079633)*(1.0/6.2831853)) > floor((a - 1.57079633)*(1.0/6.2831853))) { top = 1.0; }
  if (floor((c + 1.57079633)*(1.0/6.2831853)) > floor((a + 1.57079633)*(1.0/6.2831853))) { low = -1.0; }
  let edge = select(low, top, y > 0.5*(top + low)*amp.x);
  let over = max(max(y - top*amp.x, low*amp.x - y), 0.0);
  let lean = amp.x*sqrt(max(1.0 - edge*edge, 0.0))*(abs(u.y) + abs(w.y));
  let d = over*inverseSqrt(1.0 + lean*lean);
  return vec2f(exp(-d*0.7), 0.55*exp(-d*0.17) + 0.45*exp(-d*0.045));
}

fn wrap(x: f32) -> f32 { return x - 6.2831853*floor(x*(1.0/6.2831853) + 0.5); }

fn phase_flare(y: f32, amp: f32, u: f32, w: f32) -> f32 {
  let a = wrap(1.57079633 - u)/w;
  let c = wrap(-1.57079633 - u)/w;
  return max(1.0 - a*a, 0.0)*exp(-abs(y - amp)*0.085) + max(1.0 - c*c, 0.0)*exp(-abs(y + amp)*0.085);
}

fn phase_beat(a: f32, b: f32, w: f32) -> f32 {
  return max(1.0 - a*a, 0.0)*max(1.0 - b*b, 0.0)*(0.72 + 0.28*cos((a - b)*w*15.0));
}

fn phase_meet(y: f32, amp: f32, u: f32, v: f32, w: f32) -> f32 {
  let angle = asin(clamp(y/amp, -1.0, 1.0));
  let a = wrap(angle - u)/w;
  let b = wrap(3.14159265 - angle - u)/w;
  let c = wrap(angle - v)/w;
  let d = wrap(3.14159265 - angle - v)/w;
  return min(phase_beat(a, d, w) + phase_beat(b, c, w), 1.0);
}

fn phase_bundle(y: f32, amp: vec2f, u: vec2f, w: vec2f, count: f32, f: f32, e: f32) -> f32 {
  let sigma = 0.36*e + 0.17;
  let steep = amp.x*(abs(u.y) + abs(w.y)) + abs(amp.y);
  let reach = 3.3*sigma*sqrt(1.0 + steep*steep);
  if (abs(y) > amp.x + reach) { return 0.0; }
  let stride = w.x/count;
  let lo = asin(clamp((y - reach)/amp.x, -1.0, 1.0));
  let hi = asin(clamp((y + reach)/amp.x, -1.0, 1.0));
  let most = floor(count);
  var sum = 0.0;
  for (var k = 0; k < 2; k++) {
    let a0 = select(lo, 3.14159265 - hi, k == 1) - u.x;
    let c0 = select(hi, 3.14159265 - lo, k == 1) - u.x;
    let turn = 6.2831853*floor((a0 + c0)*(1.0/12.5663706) + 0.5);
    let a = a0 - turn;
    let c = c0 - turn;
    let first = max(ceil(a/stride), -most);
    let last = min(floor(c/stride), most);
    if (first <= last) {
      let past = heard_past(f, saturate(0.5 - 0.25*(a + c)/w.x));
      let heard = 0.46 + 0.5*past + 1.9*past*past;
      for (var i = 0; i < 39; i++) {
        let j = first + f32(i);
        if (j > last) { break; }
        let t = j/count;
        let v = u.x + j*stride;
        let sv = sin(v);
        let d = y - amp.x*sv;
        let s = amp.x*cos(v)*(u.y + w.y*t) + amp.y*sv;
        let edge = (1.0 - abs(t))*7.0;
        let line = max(exp(-0.5*d*d/((1.0 + s*s)*sigma*sigma)) - 0.0043, 0.0);
        sum += line*(heard + 1.1*exp2(-edge*edge))*min(count - abs(j), 1.0);
      }
    }
  }
  return sum;
}

fn phase_scale(p: vec2f, s: vec2f, base: f32, full: f32, e: f32) -> f32 {
  let lg = saturate(p.x/s.x)*3.0;
  let decade = floor(lg + 0.30103);
  let lead = exp2(3.32192809*(lg + 0.30103 - decade));
  let near = clamp(floor(lead + 0.5), 1.0, 10.0);
  let at = (decade - 0.30103 + log2(near)*(1.0/3.32192809))*(1.0/3.0);
  let major = select(0.0, 1.0, near < 1.5 || near > 9.5);
  let mid = select(0.0, 1.0, near > 4.5 && near < 5.5);
  let dx = p.x - at*s.x;
  let dy = p.y - base;
  let tall = 4.0 + 3.0*mid + 7.0*major + 16.0*heard_now(at);
  let tick = hair(dx, e)*ramp(-0.5, 0.5, dy + tall)*(1.0 - ramp(-0.5, 0.5, dy));
  let mark = tick*(0.34 + 0.36*major) + 0.16*hair(dy, e);
  let column = (floor(clamp(lg + 0.80103, 1.0, 3.0)) - 0.30103)*(1.0/3.0);
  let mid_y = p.y - s.y*0.487;
  let row = clamp(floor(mid_y/full + 0.5), -1.0, 1.0);
  let q = vec2f(p.x - column*s.x, mid_y - row*full);
  let cross_ = max(hair(q.x, e)*step(abs(q.y), 6.0), hair(q.y, e)*step(abs(q.x), 6.0));
  return max(mark, 0.62*cross_);
}

fn phase(p: vec2f, s: vec2f, e: f32, b: vec3f) -> vec3f {
  let dark = params.theme.x;
  let level = params.sound.x;
  let t = frame.time;
  let live = ramp(0.0, 0.22, level);
  let f = saturate(p.x/s.x);
  let loud = live*phase_loud(f)*vec2f(1.0, 1.0/s.x);

  let full = min(min(s.y*0.305, s.x*0.34), max(s.y*0.513 - 156.0, 40.0));
  let amp = full*vec2f(0.80 + 0.24*loud.x, 0.24*loud.y);
  let w = vec2f(0.055 + 0.34*level*live + 0.90*loud.x, 0.90*loud.y);
  let count = 2.0 + 26.0*ramp(0.0, 0.85, level);
  let y = s.y*0.487 - p.y;

  let across = (p.x/s.x*2.0 - 1.0)*(1.0/1.05);
  let depth = sqrt(max(1.0 - across*across, 0.02));
  let around = vec2f(3.0*asin(clamp(across, -1.0, 1.0)), 6.0/(1.05*s.x*depth));
  let apart = 0.80 + live*(0.40 + 0.24*sin(t*0.23) + 0.10*sin(t*0.61));
  let lean = 0.35 + live*(0.42*sin(t*0.17 + 0.6) + 0.10*params.sound.y);
  let u = around + vec2f(lean + apart, 0.0);
  let v = around + vec2f(lean - apart, 0.0);

  let front = phase_bundle(y, amp, u, w, count, f, e);
  let back = phase_bundle(y, amp, v, w, count, f, e);
  let near = phase_haze(y, amp, u, w);
  let far = phase_haze(y, amp, v, w);
  let weave = live*phase_meet(y, amp.x, u.x, v.x, w.x);
  let flare = live*(phase_flare(y, amp.x, u.x, w.x) + 0.58*phase_flare(y, amp.x, v.x, w.x));

  let lines = 0.62*(front + 0.58*back)*(1.0 + 0.9*weave);
  let haze = (0.10 + 0.10*loud.x)*(near.y + 0.58*far.y) + 0.30*flare;
  let marks = phase_scale(p, s, s.y - 122.0, full, e)*(1.0 - 0.8*max(near.x, far.x));

  let ink = params.ink.rgb;
  let ink2 = params.ink2.rgb;
  let dye = mix(1.0 - ink*0.84, ink*ink + 0.02, dark);
  let other = mix(1.0 - ink2*0.84, ink2*ink2 + 0.02, dark);
  let tint = mix(dye, other, 0.9*weave);
  var light = tint*1.35*lines + mix(dye, other, 0.3*weave)*haze + 0.20*lines*lines/(1.0 + 0.5*lines);
  light *= mix(1.25, 1.0, live);
  let corner = saturate(keep(p - vec2f(164.0, 77.0), vec2f(136.0, 33.0))*(1.0/70.0));
  let quiet = ramp(44.0, 140.0, p.y)*(1.0 - ramp(s.y - 150.0, s.y - 104.0, p.y))*ramp(0.0, 1.0, corner);
  light = light*quiet + mix(dye, vec3f(0.5), 0.6)*marks*mix(0.35, 0.62, live)*ramp(44.0, 90.0, p.y);
  let trans = exp2(-1.44*light);
  return mix(b*trans, 1.0 - (1.0 - b)*trans, dark);
}

fn lattice_grain(p: vec2f) -> f32 {
  let n = (u32(p.x)*1664525u + u32(p.y)*1013904223u)*747796405u + 2891336453u;
  let h = ((n >> ((n >> 28u) + 4u)) ^ n)*277803737u;
  return f32((h >> 22u) ^ h)*2.32830643654e-10;
}

fn turn_by(a: vec2f, b: vec2f) -> vec2f { return vec2f(a.x*b.x - a.y*b.y, a.x*b.y + a.y*b.x); }

fn lattice_grid(z: vec2f) -> f32 {
  let d = fract(z + 0.5) - 0.5;
  return dot(d, d);
}

fn lattice(p: vec2f, s: vec2f, e: f32, b: vec3f) -> vec3f {
  let dark = params.theme.x;
  let level = params.sound.x;
  let t = frame.time;
  let live = ramp(0.0, 0.22, level);
  let bass = live*(0.78*params.heard.y + 0.22*params.sound.y);
  let mid = live*params.sound.z;
  let high = live*(0.6*params.sound.w + 0.4*params.heard.z);

  let span = min(0.251*s.x, 0.415*max(s.y - 144.0, 1.0));
  let d = abs(p - vec2f(s.x*0.5, s.y*0.5 - 28.0));
  var fade = ramp(0.0, span*0.19, min(p.y - 44.0, s.y - 100.0 - p.y));
  fade *= ramp(0.0, 55.0, max(p.x - 300.0, p.y - 110.0));
  let size = span*(0.735 + 0.14*level + 0.09*bass);
  let z = d/vec2f(1.57*size, size);
  let r = length(z);
  if (r > 1.62 || fade <= 0.0) { return b; }
  fade *= 1.0 - ramp(1.25, 1.61, r);

  let hole = 0.114 + 0.173*bass;
  let order = 0.36 + 0.35*live*sin(t*0.34) + 0.29*mid;
  let square = turn_by(z, z);
  let w = 2.35*mix(square, turn_by(square, square), order);
  let inversion = (hole + 0.034)*(hole + 0.034)/max(r*r, 0.01);
  let k = z + inversion*vec2f(z.x, -z.y);
  let tilt = 1.5 + 0.48*live*sin(t*0.23 - 0.9) + 0.11*(mid - bass);
  let focus = 49.0 + 29.0*mid;
  let footprint = e/size*(1.0 + inversion);
  let soft = 1.0 + 4200.0*footprint*footprint;

  var field = 0.0;
  var sparks = 0.0;
  var density = 0.0;
  var caustic = 0.0;
  for (var i = 0; i < 24; i++) {
    let n = f32(i) - 11.5;
    let root = turn_by(k, vec2f(n, tilt + 3.0*fract(f32(i)*(1.0/4.0))));
    let g = lattice_grid(w + n*k);
    field += exp2(-55.0*g);
    sparks += exp2(-640.0*g/soft)/soft;
    density += exp2(-focus*lattice_grid(root));
    caustic += exp2(-93.0*lattice_grid(n*k));
  }

  let cloud = bell((r - 0.63)*(1.0/0.23));
  let outline = r + (-0.28 + 1.08*order)*z.x*z.y;
  let edge = 1.0 - ramp(0.634, 1.09 + 0.14*high, outline);
  var cut = ramp(hole, hole + 0.096, r)*ramp(0.0, 0.085, z.y);
  cut *= ramp(0.001, 0.016, lattice_grid(2.0*z));
  let knots = (0.013 + 0.024*mid)*density*density*density;
  let rays = (0.005 + 0.006*bass)*caustic*caustic*caustic;
  var power = edge*(0.096*cloud + 0.020*field*field + 0.25*sparks + knots + rays);

  let cluster = lattice_grid((3.7 - 0.34*high)*turn_by(k, k));
  let satellite = (0.044 + 1.3*high)*bell((r - 0.83 - 0.18*high)*(1.0/0.185));
  power += satellite*(exp2(-710.0*cluster/soft)*2.4/soft + 0.43*exp2(-48.0*cluster));

  let speck = lattice_grain(p/e);
  let mass = cut*power*(0.49 + 4.4*speck*speck*speck*speck);
  let axis = bell(d.y/(0.68*e))*bell(z.x*(1.0/0.82));
  let beam = (0.26 + 0.92*bell((z.x - 0.5)*(1.0/0.02)) + 1.6*bell(z.x*(1.0/0.015)))*axis;
  let hue = mix(params.ink.rgb*params.ink.rgb, params.ink2.rgb, ramp(2.97, 5.25, density + caustic*0.2));
  let pigment = mix(1.0 - hue*0.92, hue, dark);
  let light = mass*(pigment + 0.16*ramp(0.31, 1.2, power)) + beam*mix(1.0 - params.ink2.rgb, params.ink2.rgb, dark);
  let trans = exp2(-light*fade*(0.63 + 1.65*level));
  return mix(b*trans + 0.13*hue*(1.0 - trans), 1.0 - (1.0 - b)*trans, dark);
}

fn scene(p: vec2f, size: vec2f, e: f32) -> vec3f {
  let visual = params.theme.y;
  let c = backdrop(p);
  if (visual < 0.5) { return c; }
  if (visual < 3.5) {
    if (visual < 1.5) { return veil_grain(p, size, e, c, veil_stage(p, size, e, c)); }
    let live = mix(0.30, 1.0, ramp(0.0, 0.25, params.sound.x));
    if (visual < 2.5) { return mix(c, trace(p, size, e, c), live); }
    return mix(c, filament(p, size, c), live*room(p, size));
  }
  if (visual < 4.5) {
    let q = (p - params.orb.xy)/params.orb.z;
    if (dot(q, q) >= 9.0) { return c; }
    let o = orb(vec2f(q.x, -q.y), e/params.orb.z);
    return c*(1.0 - o.a) + o.rgb;
  }
  if (visual < 5.5) { return ripple(p, size, e, c); }
  if (visual < 6.5) { return phase(p, size, e, c); }
  return lattice(p, size, e, c);
}

fn panel_distance(p: vec2f, at: vec4f, radius: f32) -> f32 {
  let h = at.zw*0.5;
  let q = abs(p - at.xy - h) - h + radius;
  return min(max(q.x, q.y), 0.0) + length(max(q, vec2f(0.0))) - radius;
}

fn panel_shadow(d: f32, e: f32) -> f32 {
  return 1.0 - exp(-max(d, 0.0)*0.30)*ramp(-e*0.5, e*0.5, d)*mix(0.13, 0.5, params.theme.x)*params.theme.w;
}

fn panel_normal(p: vec2f, at: vec4f, radius: f32) -> vec2f {
  let h = at.zw*0.5;
  let c = p - at.xy - h;
  let q = abs(c) - h + radius;
  let s = vec2f(select(1.0, -1.0, c.x < 0.0), select(1.0, -1.0, c.y < 0.0));
  if (q.x > 0.0 && q.y > 0.0) { return normalize(q)*s; }
  if (q.x > q.y) { return vec2f(s.x, 0.0); }
  return vec2f(0.0, s.y);
}

fn panel_glint(p: vec2f, n: vec2f) -> vec3f {
  let to = params.glint.zw - p;
  let d = length(to);
  let f = dot(n, to/max(d, 1.0));
  let reach = d*(1.0/286.0);
  let fall = 1.0/(1.0 + reach*reach);
  let face = pow(max(f, 0.0), 1.5);
  let behind = max(-f, 0.0);
  let split = ramp(0.10, 0.35, abs(f))*(1.0 - ramp(0.55, 0.95, abs(f)));
  let hue = mix(mix(params.ink.rgb, vec3f(1.0), 0.35), mix(spectrum(f*1.1 + d*0.004), params.ink.rgb, 0.25), 0.62*split);
  return hue*((face + behind*behind*behind*behind*0.5 + 0.35*split)*fall*(0.55 + 0.75*params.sound.x));
}

fn panel_face(p: vec2f, e: f32, at: vec4f, look: vec4f, d: f32, seen: vec3f) -> vec3f {
  let dark = params.theme.x;
  let n = panel_normal(p, at, look.x);
  let t = saturate(1.0 + d/max(look.z, 0.01));
  let top = saturate(-n.y);
  let deep = look.y > 0.5 && look.y < 1.5;
  let visual = params.theme.y;
  var c = seen;
  if (look.y < 0.5) {
    if (visual > 1.5 && (visual < 3.5 || visual > 4.5)) { c = mix(backdrop(p), c, mix(0.26, 1.0, t*t)); }
    c = mix(mix(c, vec3f(1.0), 0.42), c*0.46 + vec3f(0.018, 0.022, 0.036), dark) + t*t*0.05*mix(1.0, 0.6, dark);
  } else if (deep) {
    c = mix(params.lens0.rgb, params.lens1.rgb, (p.y - at.y)/at.w) + c*mix(0.05, 0.275, dark);
    let along = (p.x - at.x)/at.z;
    if (look.w > 0.0 && along > look.w) {
      c = mix(c, veil_strip(p - at.xy, at.zw, e, c), ramp(look.w, look.w + 0.16, along));
    }
    c += vec3f(0.55, 0.65, 0.9)*(t*t*t*0.10*top);
  } else {
    c = mix(mix(c, vec3f(1.0), 0.80), c*0.36 + vec3f(0.004, 0.005, 0.010), dark);
  }
  let line = 1.0 - ramp(e*0.5, e*1.5, abs(d + e));
  if (line <= 0.0) { return c; }
  let g = panel_glint(p, n);
  let base = select(mix(vec3f(1.0), vec3f(0.13, 0.15, 0.20), dark), mix(vec3f(0.16, 0.22, 0.40), vec3f(0.10, 0.12, 0.17), dark), deep);
  let lit = mix(mix(base, base*mix(vec3f(0.55), params.ink.rgb, 0.8), saturate(g.b + g.g)), base*(0.7 + 0.9*top) + g*1.25, select(dark, 1.0, deep));
  return mix(c, lit, line*mix(0.95, 1.0, dark));
}

fn cover(edge: f32, e: f32) -> f32 { return saturate(0.5 - edge/e); }
fn bump(x: f32, center: f32, width: f32) -> f32 {
  let k = (x - center)/width;
  return exp(-k*k);
}
fn dial_split(x: f32) -> vec3f {
  return vec3f(0.10, 0.10, 0.16) + vec3f(bump(x, 0.14, 0.27) + 0.42*bump(x, 1.0, 0.16), 0.88*bump(x, 0.44, 0.25), bump(x, 0.80, 0.28))*0.95;
}
fn dial_turn(n: vec2f, v: vec2f) -> f32 {
  return select(1.0, -1.0, n.x*v.y - n.y*v.x < 0.0)*acos(clamp(dot(n, v), -1.0, 1.0));
}

fn dial(at: vec2f, e: f32, bg: vec3f, b: vec4f, s: vec4f) -> vec3f {
  let dark = params.theme.x;
  let level = params.sound.x;
  let ink = params.ink.rgb;
  let r = b.z;
  let p = at - b.xy;
  let d = length(p);
  let hot = s.x;
  let press = s.y;
  let lit = s.z;
  let off = s.w;
  let n = p/max(d, 0.001);
  let drop = length(p - vec2f(0.0, 1.5 - press)) - r;
  var c = bg*(1.0 - (1.0 - off)*mix(0.16, 0.34, dark)*(1.0 - 0.5*press)*exp(-max(drop, 0.0)*0.75)*(1.0 - ramp(1.0, 4.0, drop)));
  if (d > r + e) { return c; }
  let to_sun = params.glint.zw - b.xy;
  let sun = to_sun/max(length(to_sun), 0.001);
  let prime = step(1.5, b.w);
  let clearly = step(0.5, b.w)*(1.0 - prime);
  let up = -n.y*0.90 + n.x*0.28;
  let day = mix(vec3f(0.50, 0.55, 0.66), vec3f(0.72, 0.76, 0.84), ramp(-1.0, 1.0, up));
  let high = saturate(up*0.5 + 0.5);
  let night = mix(vec3f(0.13, 0.15, 0.20), vec3f(0.62, 0.67, 0.78), pow(high, 2.2));
  var ring = mix(day, night, dark);
  ring = mix(ring, mix(ink*0.42, mix(ink, vec3f(1.0), 0.35)*(0.30 + 0.60*high), dark), prime*0.75);
  c = mix(c, mix(ring, mix(bg, ring, 0.35), off), cover(d - r, e));
  let f = r - 1.0;
  let y = saturate(p.y/f*0.5 + 0.5);
  let silver = mix(mix(vec3f(1.0), vec3f(0.925, 0.935, 0.958), y), mix(vec3f(0.700, 0.722, 0.780), vec3f(0.835, 0.850, 0.888), y), press);
  let graphite = mix(mix(vec3f(0.125, 0.134, 0.168), vec3f(0.082, 0.090, 0.120), y), mix(vec3f(0.050, 0.056, 0.080), vec3f(0.085, 0.092, 0.120), y), press);
  let metal = mix(silver, graphite, dark)*(1.0 + hot*(1.0 - press)*mix(0.02, 0.30, dark));
  let glass = bg*mix(1.0, 0.62, press) + vec3f(0.86, 0.92, 1.0)*(mix(0.15, 0.035, y)*(1.0 - press) + 0.07*hot);
  let lens = params.lens0.rgb;
  let rest = mix(lens*1.15 + ink*0.03, params.lens1.rgb*0.70, y);
  let wake = mix(lens*1.20 + ink*0.05, lens*1.15 + ink*0.20, y*y);
  var face = mix(mix(metal, glass, clearly), mix(rest, wake, lit)*(1.0 + 0.16*hot)*(1.0 - 0.20*press), prime);
  let crest = (1.0 - cover(length(p - vec2f(0.0, 1.5)) - f + 0.9, e))*cover(d - f + 0.75, e)*ramp(0.1, 0.95, -n.y);
  face += vec3f(0.80, 0.88, 1.0)*(crest*(prime*0.30 + clearly*0.16)*(1.0 - 0.75*press));
  let foot = cover(abs(d - f + 0.75) - 0.25, e)*ramp(0.2, 1.0, n.y);
  face = mix(face, vec3f(1.0), foot*mix(mix(0.6, 0.08, dark), 0.16, max(prime, clearly))*(1.0 - prime*lit));
  if (prime*lit > 0.0) {
    let depth = f - d;
    let ang = atan2(p.y, p.x + 0.0001);
    let wander = 0.62 + 0.38*sin(ang*2.0 + frame.time*0.9)*sin(ang*3.0 - frame.time*0.55);
    let amp = lit*(0.38 + 0.62*ramp(-0.6, 1.0, dot(n, sun)))*wander*(0.72 + 0.28*level)*(1.0 - 0.35*press);
    face += ink*(exp(-max(depth, 0.0)*(1.0/2.6))*amp*0.60);
    face = mix(face, mix(ink, vec3f(1.0), 0.80), cover(abs(depth - 0.85) - 0.35, e)*amp);
    let turn = dial_turn(n, sun);
    let span = (1.0 - ramp(0.30, 1.25, abs(turn)))*lit*(0.70 + 0.30*level)*(1.0 - 0.5*press);
    let split = mix(dial_split(0.5 + turn*(1.0/2.2)), vec3f(1.0), exp(-turn*turn*18.0));
    face = mix(face, split, cover(abs(depth - 1.15) - 0.75, e)*span);
    face += split*(exp(-max(depth - 1.6, 0.0)*(1.0/1.5))*span*0.30*step(1.6, depth));
  }
  let sink = ramp(-2.6, 0.4, length(p - vec2f(0.0, 2.4*press)) - f)*press*(1.0 - ramp(-0.6, 0.55, n.y));
  face *= 1.0 - 0.52*sink;
  c = mix(c, mix(face, mix(bg, face, 0.30), off), cover(d - f, e));
  c = mix(c, vec3f(0.02, 0.025, 0.05), cover(abs(d - f) - 0.25, e)*mix(0.10, 0.55, dark)*(1.0 - 0.6*off));
  let catching = cover(abs(d - r + 0.55) - 0.6, e)*hot*(1.0 - off)*(1.0 - 0.35*press);
  if (catching <= 0.0) { return c; }
  let to_pointer = params.glint.xy - b.xy + vec2f(0.0, -r*0.2);
  let a = dial_turn(n, to_pointer/max(length(to_pointer), 0.001));
  let hue = dial_split(0.5 + a*(1.0/1.9));
  let white = exp(-a*a*34.0);
  let flash = mix(mix(saturate(hue*1.05)*vec3f(0.98, 0.80, 1.0), vec3f(1.0), white*0.7), mix(hue*1.12, vec3f(1.0), white), dark);
  return mix(c, flash, (1.0 - ramp(0.45, 1.02, abs(a)))*catching);
}

fn beam(p: vec2f, e: f32, under: vec3f) -> vec3f {
  let seek = params.seek;
  let ink = params.ink.rgb;
  let night = max(params.theme.x, params.theme.z);
  let head = seek.x + seek.z*seek.w;
  let d = length(p - vec2f(clamp(p.x, seek.x, seek.x + seek.z), seek.y));
  let on = 1.0 - ramp(head - 0.5, head + 0.5, p.x);
  var c = mix(under, mix(vec3f(0.52, 0.57, 0.67), vec3f(0.17, 0.20, 0.27), night), (1.0 - ramp(0.3, e + 0.3, d))*(1.0 - on));
  let fade = 0.35 + 0.65*ramp(seek.x, max(head, seek.x + 0.01), p.x);
  c += ink*(on*night*(exp(-d*0.9)*0.55 + exp(-d*0.22)*0.16)*fade);
  c = mix(c, mix(ink*0.78, mix(ink, vec3f(1.0), 0.55), night), (1.0 - ramp(1.0, 1.0 + e, d))*on);
  let k = p - vec2f(head, seek.y);
  let r = length(k);
  c += mix(ink, vec3f(1.0), 0.3)*(night*(exp(-r*0.34)*0.75 + exp(-abs(k.y)*1.7 - abs(k.x)*0.065)*0.55*step(0.002, seek.w)));
  c = mix(c, mix(vec3f(0.10, 0.14, 0.26), vec3f(0.02), night), (1.0 - ramp(6.0, 6.0 + e, r))*0.8);
  return mix(c, mix(vec3f(1.0), mix(ink, vec3f(1.0), 0.45), ramp(-0.2, 0.9, k.y*(1.0/5.0))), 1.0 - ramp(5.0, 5.0 + e, r));
}

fn slab(q: vec2f, center: vec2f, half_: vec2f) -> f32 {
  let d = abs(q - center) - half_;
  return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0);
}

fn stroke(q: vec2f, a: vec2f, b: vec2f, h: f32) -> f32 {
  let l = length(b - a);
  let along = (b - a)/l;
  let r = q - (a + b)*0.5;
  let d = vec2f(abs(dot(r, along)) - l*0.5, abs(r.x*along.y - r.y*along.x)) - h;
  return length(max(d, vec2f(0.0))) + min(max(d.x, d.y), 0.0);
}

fn pin(v: vec2f, u: f32, h: f32) -> vec2f { return round(v*u - h) + h; }

fn wedge(q: vec2f, back: f32, tip: f32, tall: f32) -> f32 {
  let slope = normalize(vec2f(tall, tip - back));
  return max(back - q.x, dot(vec2f(q.x - tip, abs(q.y)), slope));
}

fn glyph_play(q: vec2f, u: f32) -> f32 { return wedge(q, round(-2.8*u), 5.0*u, 5.0*u); }

fn glyph_pause(q: vec2f, u: f32) -> f32 {
  let w = max(round(2.3*u), 1.0);
  return slab(vec2f(abs(q.x), q.y), vec2f(max(round(1.2*u), 1.0) + w*0.5, 0.0), vec2f(w*0.5, round(4.5*u)));
}

fn glyph_skip(q: vec2f, u: f32) -> f32 {
  let w = max(round(1.3*u), 1.0);
  let tall = round(4.5*u);
  let bar = round(3.2*u);
  return min(wedge(q, round(-3.5*u), 3.0*u, 4.5*u), slab(q, vec2f(bar + w*0.5, 0.0), vec2f(w*0.5, tall)));
}

fn glyph_shuffle(q: vec2f, u: f32, h: f32) -> f32 {
  let m = vec2f(q.x, -abs(q.y));
  let left = pin(vec2f(-3.5, -3.5), u, h);
  let right = pin(vec2f(2.5, -3.5), u, h);
  let head = pin(vec2f(5.8, -3.5), u, h);
  let wing = round(2.0*u);
  var d = min(stroke(m, vec2f(round(-6.0*u - h) + h, left.y), left, h), stroke(m, right, head, h));
  d = min(d, min(stroke(m, head, head + vec2f(-wing, -wing), h), stroke(m, head, head + vec2f(-wing, wing), h)));
  let fall = vec2f(right.x, -right.y);
  d = min(d, stroke(q, left, fall, h));
  let back = vec2f(q.x, -q.y);
  return min(d, max(stroke(back, left, fall, h), 1.7*u - length(back - (left + fall)*0.5)));
}

fn glyph_bend(q: vec2f, u: f32, h: f32) -> f32 {
  let corner = pin(vec2f(-6.5, -3.5), u, h);
  let head = pin(vec2f(5.8, -3.5), u, h);
  let wing = round(2.0*u);
  let r = 2.0*u;
  let ring = abs(r - length(max(corner + r - q, vec2f(0.0)))) - h;
  let bend = max(max(ring, q.x - head.x - h), q.y);
  return min(bend, min(stroke(q, head, head + vec2f(-wing, -wing), h), stroke(q, head, head + vec2f(-wing, wing), h)));
}

fn glyph_repeat(q: vec2f, u: f32, h: f32) -> f32 { return min(glyph_bend(q, u, h), glyph_bend(-q, u, h)); }

fn glyph_one(q: vec2f, u: f32, h: f32) -> f32 {
  let top = pin(vec2f(0.2, -1.5), u, h);
  let stem = stroke(q, top, vec2f(top.x, -top.y), h);
  if (u < 1.2) { return stem; }
  let flag = round(u);
  return min(stem, stroke(q, top, top + vec2f(-flag, flag*0.7), h*0.9));
}

fn glyph_speaker(q: vec2f, u: f32) -> f32 {
  let left = round(-6.0*u);
  let right = round(0.0*u);
  let neck = round(-3.5*u);
  let throat = round(2.0*u);
  let flare = (abs(q.y) - throat - (q.x - neck)*0.857)*0.759;
  return max(max(left - q.x, q.x - right), select(flare, abs(q.y) - throat, q.x < neck));
}

fn glyph_wave(q: vec2f, u: f32, h: f32) -> f32 {
  let r = vec2f(q.x - 0.075*u, abs(q.y));
  return max(abs(length(r) - 3.2*u) - h, dot(r, vec2f(-0.72, 0.694)));
}

fn glyph_cross(q: vec2f, reach: f32, h: f32) -> f32 {
  return stroke(abs(q), vec2f(-1.0, -1.0), vec2f(reach), h);
}

fn glyph_sliders(q: vec2f, u: f32, h: f32) -> f32 {
  var at = vec2f(0.0, -2.0);
  if (q.x < -2.25*u) { at = vec2f(-4.5, 1.0); } else if (q.x > 2.25*u) { at = vec2f(4.5, 3.0); }
  let knob = pin(at, u, h);
  let rail = max(slab(q, vec2f(knob.x, 0.0), vec2f(h, round(5.5*u))), max(round(1.0*u), 1.0) + h - abs(q.y - knob.y));
  return min(rail, slab(q, knob, vec2f(h + round(1.0*u), h)));
}

fn glyph_lines(q: vec2f, u: f32, h: f32) -> f32 {
  let gap = round(4.0*u);
  let middle = round(-h) + h;
  let side = round(6.0*u);
  let short = round(1.0*u);
  let r = vec2f(q.x, q.y - middle);
  let long = min(slab(r, vec2f(0.0), vec2f(side, h)), slab(r, vec2f(0.0, -gap), vec2f(side, h)));
  return min(long, slab(r, vec2f((short - side)*0.5, gap), vec2f((short + side)*0.5, h)));
}

fn glyph_columns(q: vec2f, u: f32, h: f32) -> f32 {
  let r = abs(q);
  let edge = round(vec2f(6.5, 5.5)*u);
  let box = slab(r, vec2f(0.0), edge);
  return min(max(box, -box - 2.0*h), slab(r, vec2f(round(1.5*u) + h, 0.0), vec2f(h, edge.y)));
}

fn glyph_expand(p: vec2f, u: f32, h: f32) -> f32 {
  let q = select(p, -p, p.y > p.x);
  let tip = vec2f(1.0, -1.0)*(round(6.0*u) - h);
  let arm = round(3.6*u);
  let d = min(stroke(q, tip, tip - vec2f(arm, 0.0), h), stroke(q, tip, tip + vec2f(0.0, arm), h));
  return min(d, stroke(q, tip, vec2f(1.0, -1.0)*(1.3*u), h));
}

fn glyph_lens(q: vec2f, u: f32, h: f32) -> f32 {
  let c = vec2f(-1.3*u);
  return min(abs(length(q - c) - 3.9*u) - h, stroke(q, vec2f(1.9*u), vec2f(5.3*u), h));
}

fn glyph_dots(q: vec2f, u: f32) -> f32 {
  let gap = round(4.5*u);
  return length(vec2f(q.x - clamp(round(q.x/gap), -1.0, 1.0)*gap, q.y)) - max(1.15*u, 1.1);
}

fn glyph_star(p: vec2f, u: f32) -> f32 {
  let q = vec2f(abs(p.x), -p.y + 0.55*u);
  let turn = 1.25663706;
  let a = atan2(q.x, q.y);
  let b = abs(a - turn*round(a/turn));
  let r = length(q)*vec2f(sin(b), cos(b));
  let tip = vec2f(0.0, 6.6*u);
  let notch = 2.95*u*vec2f(0.58778525, 0.80901699);
  let side = normalize(notch - tip);
  return dot(r - tip, vec2f(-side.y, side.x));
}

fn glyph_chevron(q: vec2f, u: f32, h: f32) -> f32 {
  let tip = vec2f(round(2.2*u + h), 0.0);
  let reach = round(3.8*u);
  return stroke(vec2f(q.x, abs(q.y)), tip + vec2f(h*0.5, -h*0.5), tip + vec2f(-reach, reach), h);
}

fn glyph_gear(q: vec2f, u: f32) -> f32 {
  let r = length(q);
  let a = atan2(q.y, q.x);
  let b = a - 0.78539816*round(a/0.78539816);
  let tooth = max(r*cos(b) - 6.4*u, abs(r*sin(b)) - 1.15*u);
  return max(min(r - 4.7*u, tooth), 2.3*u - r);
}

fn glyph(kind: i32, q: vec2f, u: f32) -> f32 {
  let h = max(round(1.1*u), 1.0)*0.5;
  if (kind < 8) {
    if (kind < 4) {
      if (kind == 0) { return glyph_play(q, u); }
      if (kind == 1) { return glyph_pause(q, u); }
      return glyph_skip(vec2f(select(q.x, -q.x, kind == 2), q.y), u);
    }
    if (kind == 4) { return slab(q, vec2f(0.0), vec2f(round(3.5*u))); }
    if (kind == 5) { return glyph_shuffle(q, u, h); }
    let d = glyph_repeat(q, u, h);
    if (kind == 7) { return min(d, glyph_one(q, u, h)); }
    return d;
  }
  if (kind < 15) {
    if (kind < 10) {
      let d = glyph_speaker(q, u);
      if (kind == 8) { return min(d, glyph_wave(q, u, h)); }
      return min(d, glyph_cross(q - vec2f(round(4.2*u), 0.0), 1.7*u, h));
    }
    if (kind == 10) { return glyph_sliders(q, u, h); }
    if (kind == 11) { return glyph_lines(q, u, h); }
    if (kind == 12) { return glyph_columns(q, u, h); }
    if (kind == 13) { return glyph_expand(q, u, h); }
    return glyph_lens(q, u, h);
  }
  if (kind < 18) {
    if (kind == 15) { return min(slab(q, vec2f(round(-h) + h), vec2f(round(5.0*u) + h, h)), slab(q, vec2f(round(-h) + h), vec2f(h, round(5.0*u) + h))); }
    if (kind == 16) { return glyph_cross(q, 3.8*u, h); }
    return glyph_dots(q, u);
  }
  if (kind < 20) { return glyph_star(q, u); }
  if (kind == 20) { return glyph_chevron(q, u, h); }
  return glyph_gear(q, u);
}

fn box_holds(p: vec2f, box: vec4f) -> bool { return all(p > box.xy) && all(p < box.zw); }

fn icon_gap(p: vec2f, at: vec4f) -> f32 {
  let d = abs(p - at.xy);
  return max(d.x, d.y) - at.z*0.5;
}

fn icon(p: vec2f, under: vec3f, at: vec4f, ink: vec4f) -> vec3f {
  let dpr = frame.dpr;
  let u = at.z*dpr*0.0625;
  let q = (p*dpr) - round(at.xy*dpr);
  let kind = i32(at.w);
  let alpha = ink.a*params.theme.w;
  var c = under;
  if (kind < 2) {
    let below = q - vec2f(0.0, dpr);
    let d = select(glyph_pause(below, u), glyph_play(below, u), kind == 0);
    c *= 1.0 - 0.55*alpha*ramp(1.1, -1.1, d/dpr);
  }
  let d = glyph(kind, q, u);
  let color = max(ink.r, max(ink.g, ink.b)) - min(ink.r, min(ink.g, ink.b));
  let switches = (kind > 4 && kind < 8) || (kind > 9 && kind < 13);
  let halo = select(0.0, params.theme.x*ramp(0.12, 0.28, color), switches);
  if (halo > 0.0) {
    let far = p - at.xy;
    c = mix(c, mix(ink.rgb, params.ink.rgb, 0.5), select(0.12, 0.19, kind == 12)*halo*alpha*exp(-dot(far, far)*0.0128));
  }
  return mix(c, ink.rgb, saturate(0.5 - d)*alpha*select(1.0, 0.22, kind == 19));
}

fn shade(uv: vec2f, px: vec2f) -> vec4f {
  let e = 1.0/frame.dpr;
  let p = px*e;
  let size = frame.resolution*e;
  let show = params.theme.w;
  let dark = params.theme.x;

  var at = vec4f(0.0);
  var look = vec4f(0.0);
  var d = 1e4;
  var shaded = 1.0;
  var rim = 1e4;
  let d0 = panel_distance(p, params.panelAt0, params.panelGlass0.x);
  if (d0 < 14.0) {
    if (d0 < e*0.5) { at = params.panelAt0; look = params.panelGlass0; d = d0; shaded = 1.0; rim = 1e4; }
    shaded *= panel_shadow(d0, e);
    rim = min(rim, abs(d0 - e*0.5));
  }
  let d1 = panel_distance(p, params.panelAt1, params.panelGlass1.x);
  if (d1 < 14.0) {
    if (d1 < e*0.5) { at = params.panelAt1; look = params.panelGlass1; d = d1; shaded = 1.0; rim = 1e4; }
    shaded *= panel_shadow(d1, e);
    rim = min(rim, abs(d1 - e*0.5));
  }
  let d2 = panel_distance(p, params.panelAt2, params.panelGlass2.x);
  if (d2 < 14.0) {
    if (d2 < e*0.5) { at = params.panelAt2; look = params.panelGlass2; d = d2; shaded = 1.0; rim = 1e4; }
    shaded *= panel_shadow(d2, e);
    rim = min(rim, abs(d2 - e*0.5));
  }
  let d3 = panel_distance(p, params.panelAt3, params.panelGlass3.x);
  if (d3 < 14.0) {
    if (d3 < e*0.5) { at = params.panelAt3; look = params.panelGlass3; d = d3; shaded = 1.0; rim = 1e4; }
    shaded *= panel_shadow(d3, e);
    rim = min(rim, abs(d3 - e*0.5));
  }
  let d4 = panel_distance(p, params.panelAt4, params.panelGlass4.x);
  if (d4 < 14.0) {
    if (d4 < e*0.5) { at = params.panelAt4; look = params.panelGlass4; d = d4; shaded = 1.0; rim = 1e4; }
    shaded *= panel_shadow(d4, e);
    rim = min(rim, abs(d4 - e*0.5));
  }

  let within = 1.0 - ramp(-e*0.5, e*0.5, d);
  var bend = vec2f(0.0);
  if (d < e*0.2 && d > -look.z) {
    let t = 1.0 + min(d, 0.0)/look.z;
    bend = panel_normal(p, at, look.x)*(-t*t*t*look.z*1.9*show);
  }
  var c = vec3f(0.0);
  let visual = params.theme.y;
  let disperse = (visual == VEIL || visual == FILAMENT || visual == ORB) && dot(bend, bend) > e*e;
  if (disperse) {
    for (var i = 0; i < 3; i++) {
      let s = scene(p + bend*select(select(0.80, 1.0, i == 1), 1.22, i == 2), size, e);
      if (i == 0) { c.r = s.r; } else if (i == 1) { c.g = s.g; } else { c.b = s.b; }
    }
  } else {
    c = scene(p + bend, size, e);
  }
  var face = c;
  if (within > 0.0) { face = mix(c, panel_face(p, e, at, look, d, c), show); }
  let outline = (1.0 - ramp(e*0.5, e*1.5, rim))*(1.0 - dark)*show*0.55;
  c = mix(mix(c*shaded, vec3f(0.40, 0.45, 0.56), outline), face*shaded, within);

  var knob = params.dialAt0;
  var state = params.dialState0;
  var gap = distance(p, knob.xy) - knob.z;
  let g1 = distance(p, params.dialAt1.xy) - params.dialAt1.z;
  let g2 = distance(p, params.dialAt2.xy) - params.dialAt2.z;
  let g3 = distance(p, params.dialAt3.xy) - params.dialAt3.z;
  if (g1 < gap) { gap = g1; knob = params.dialAt1; state = params.dialState1; }
  if (g2 < gap) { gap = g2; knob = params.dialAt2; state = params.dialState2; }
  if (g3 < gap) { gap = g3; knob = params.dialAt3; state = params.dialState3; }
  if (gap < 6.0) { c = mix(c, dial(p, e, c, knob, state), show); }
  if (abs(p.y - params.seek.y) < 28.0 && params.seek.z > 0.0) { c = mix(c, beam(p, e, c), show); }
  var near = 8.0;
  var mark = vec4f(0.0);
  var mark_ink = vec4f(0.0);
  if (box_holds(p, params.iconBox0)) {
    let i0 = icon_gap(p, params.iconAt0);
    if (i0 < near) { near = i0; mark = params.iconAt0; mark_ink = params.iconInk0; }
    let i1 = icon_gap(p, params.iconAt1);
    if (i1 < near) { near = i1; mark = params.iconAt1; mark_ink = params.iconInk1; }
    let i2 = icon_gap(p, params.iconAt2);
    if (i2 < near) { near = i2; mark = params.iconAt2; mark_ink = params.iconInk2; }
    let i3 = icon_gap(p, params.iconAt3);
    if (i3 < near) { near = i3; mark = params.iconAt3; mark_ink = params.iconInk3; }
    let i4 = icon_gap(p, params.iconAt4);
    if (i4 < near) { near = i4; mark = params.iconAt4; mark_ink = params.iconInk4; }
  }
  if (box_holds(p, params.iconBox1)) {
    let i5 = icon_gap(p, params.iconAt5);
    if (i5 < near) { near = i5; mark = params.iconAt5; mark_ink = params.iconInk5; }
    let i6 = icon_gap(p, params.iconAt6);
    if (i6 < near) { near = i6; mark = params.iconAt6; mark_ink = params.iconInk6; }
    let i7 = icon_gap(p, params.iconAt7);
    if (i7 < near) { near = i7; mark = params.iconAt7; mark_ink = params.iconInk7; }
    let i8 = icon_gap(p, params.iconAt8);
    if (i8 < near) { near = i8; mark = params.iconAt8; mark_ink = params.iconInk8; }
    let i9 = icon_gap(p, params.iconAt9);
    if (i9 < near) { near = i9; mark = params.iconAt9; mark_ink = params.iconInk9; }
  }
  if (box_holds(p, params.iconBox2)) {
    let i10 = icon_gap(p, params.iconAt10);
    if (i10 < near) { near = i10; mark = params.iconAt10; mark_ink = params.iconInk10; }
    let i11 = icon_gap(p, params.iconAt11);
    if (i11 < near) { near = i11; mark = params.iconAt11; mark_ink = params.iconInk11; }
    let i12 = icon_gap(p, params.iconAt12);
    if (i12 < near) { near = i12; mark = params.iconAt12; mark_ink = params.iconInk12; }
    let i13 = icon_gap(p, params.iconAt13);
    if (i13 < near) { near = i13; mark = params.iconAt13; mark_ink = params.iconInk13; }
    let i14 = icon_gap(p, params.iconAt14);
    if (i14 < near) { near = i14; mark = params.iconAt14; mark_ink = params.iconInk14; }
  }
  if (box_holds(p, params.iconBox3)) {
    let i15 = icon_gap(p, params.iconAt15);
    if (i15 < near) { near = i15; mark = params.iconAt15; mark_ink = params.iconInk15; }
    let i16 = icon_gap(p, params.iconAt16);
    if (i16 < near) { near = i16; mark = params.iconAt16; mark_ink = params.iconInk16; }
    let i17 = icon_gap(p, params.iconAt17);
    if (i17 < near) { near = i17; mark = params.iconAt17; mark_ink = params.iconInk17; }
    let i18 = icon_gap(p, params.iconAt18);
    if (i18 < near) { near = i18; mark = params.iconAt18; mark_ink = params.iconInk18; }
    let i19 = icon_gap(p, params.iconAt19);
    if (i19 < near) { near = i19; mark = params.iconAt19; mark_ink = params.iconInk19; }
  }
  if (near < 8.0) { c = icon(p, c, mark, mark_ink); }
  c += (fract(52.9829189*fract(dot(px, vec2f(0.06711056, 0.00583715)))) - 0.5)*(1.0/255.0);
  return vec4f(saturate(c), 1.0);
}
