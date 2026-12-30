export function idleLights() {
  return { doorTime: { value: 0 }, cycle: { value: 0 }, strength: { value: 0 }, hover: { value: 0 } };
}
export type IdleLights = ReturnType<typeof idleLights>;

export const plateVertex = `
varying vec2 plateUv;
void main() {
  plateUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Trace the photographed fixtures in source pixels. The same UVs project
// both the plate and its highlights, including the sloped foreground floor.
export const plateFragment = `
uniform sampler2D plate;
uniform float cycle, strength, hover, doorTime;
varying vec2 plateUv;

float beam(vec2 p, vec2 a, vec2 b, float radius, float travel) {
  vec2 v = b - a;
  float t = clamp(dot(p - a, v) / dot(v, v), 0., 1.);
  return (1. - smoothstep(0., radius, length(p - a - v * t))) *
         (1. - smoothstep(0., .23, abs(t - travel)));
}

void main() {
  vec3 base = texture2D(plate, plateUv).rgb;
  if (strength > 0. || hover > 0.) {
    vec2 p = vec2(plateUv.x, 1. - plateUv.y) * vec2(1672., 941.);
    vec2 side = vec2(min(p.x, 1672. - p.x), p.y);
    float ceiling = (cycle - .8) / 1.65;
    float lamps = beam(side, vec2(167.,0.), vec2(349.,161.), 19., ceiling)
                + beam(side, vec2(0.,48.), vec2(228.,270.), 22., ceiling - .13);
    base += vec3(.35,.29,.21) * lamps * strength;

    float track = beam(side, vec2(105.,933.), vec2(692.,618.), 17., (cycle - 2.7) / 2.);
    float paint = smoothstep(.15,.55,base.r - base.b);
    base += vec3(.26,.14,.024) * track * paint * strength;

    // Mirror one half of the octagon. Project to the nearest segment and
    // use cumulative pixel distance so the two heads keep the same speed.
    if (side.x > 598. && abs(p.y - 493.) < 150.) {
      vec2 path[6] = vec2[6](vec2(836.,365.),vec2(717.,365.),vec2(626.,449.),
        vec2(626.,551.),vec2(697.,619.),vec2(836.,619.));
      float arc = 0., total = 0., nearest = 999.;
      for (int i = 0; i < 5; i++) {
        vec2 v = path[i+1] - path[i];
        float len = length(v);
        float u = clamp(dot(side-path[i],v) / dot(v,v),0.,1.);
        float d = length(side-path[i]-u*v);
        if (d < nearest) {
          nearest = d;
          arc = total + u * len;
        }
        total += len;
      }
      float head = total * clamp((doorTime - .2) / 3., 0., 1.);
      float power = smoothstep(0.,.2,doorTime) * (1. - smoothstep(3.2,3.6,doorTime));
      float trail = 1. - smoothstep(0., arc > head ? 15. : 82., abs(arc-head));
      float glow = 1. - smoothstep(1.,16.,nearest);
      float core = 1. - smoothstep(1.,4.5,nearest);
      base += vec3(1.,.27,.035) * glow * (.24 * hover + .48 * strength * trail * power);
      base += vec3(1.,.62,.14) * core * trail * power * strength;
    }
  }
  gl_FragColor = vec4(base,1.);
  #include <colorspace_fragment>
}`;
