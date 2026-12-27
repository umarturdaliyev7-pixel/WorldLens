/**
 * All positions reach the shaders measured from the camera or from the middle of a tile.
 * The big numbers are taken apart in double precision before, so nothing trembles close to the ground.
 * axes: turns directions of the globe into right, up and towards the viewer. lens: scale to the screen and the lift.
 */
const PROJECT = `
uniform mat3 axes; uniform vec3 lens;
vec4 onScreen(vec3 e) { return vec4(e.x * lens.x, e.y * lens.y - e.z * lens.z, 0., -e.z); }
`;

/** Space with the glow of the air around the Earth */
export const SKY = [
  `attribute vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`,
  `uniform vec2 middle; uniform float focal; uniform float far; uniform float tall;
void main() {
  vec2 d = (gl_FragCoord.xy - middle) / focal;
  float r = length(d);
  float above = max(0., far * r / sqrt(1. + r * r) - 1.);
  vec3 space = mix(vec3(.012, .031, .086), vec3(.035, .086, .2), gl_FragCoord.y / tall);
  gl_FragColor = vec4(space + vec3(.22, .5, 1.) * (.62 * exp(-above * 26.) + .2 * exp(-above * 5.)), 1.);
}`,
] as const;

export const STARS = [
  `attribute vec4 star; uniform float size; varying float light; ${PROJECT}
void main() { light = star.w; gl_Position = onScreen(axes * star.xyz); gl_PointSize = size * (.6 + .9 * star.w); }`,
  `varying float light;
void main() { float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(.86, .91, 1., light * smoothstep(1., .2, r)); }`,
] as const;

/**
 * A piece of the ground. Only the parts that a tile needs are switched on, because reading a picture is what costs a weak graphics chip most:
 * DAY the smooth picture, DETAIL the sharp one, LIGHTS day and night, EXTRA a map on top, AIR the blue edge that is seen from far away.
 */
export const GROUND = [
  `attribute vec3 p; attribute vec2 uv; uniform vec3 shift; uniform vec3 middle; varying vec2 at; ${PROJECT}
#if defined(AIR) || defined(LIGHTS)
varying vec3 ball;
#endif
void main() {
  at = uv;
#if defined(AIR) || defined(LIGHTS)
  ball = middle + p;
#endif
  gl_Position = onScreen(axes * p + shift);
}`,
  `varying vec2 at;
#if defined(AIR) || defined(LIGHTS)
varying vec3 ball;
#endif
uniform sampler2D day; uniform sampler2D detail; uniform sampler2D night; uniform sampler2D extra;
uniform vec3 dayAt; uniform vec3 detailAt; uniform vec3 nightAt; uniform vec3 extraAt; uniform float near;
uniform vec3 sun; uniform vec3 eye; uniform float live; uniform float dark; uniform float over; uniform float close;
void main() {
  float light = 1.;
#if defined(AIR) || defined(LIGHTS)
  vec3 n = normalize(ball);
#endif
  vec3 d = vec3(0.);
#ifdef DAY
  d = texture2D(day, dayAt.xy + at * dayAt.z).rgb;
  d = mix(vec3(dot(d, vec3(.3, .59, .11))), d, 1.15) * 1.12;
#endif
#ifdef DETAIL
  vec3 fine = texture2D(detail, detailAt.xy + at * detailAt.z).rgb; // bright enough as it is
#ifdef DAY
  d = mix(d, fine, near);
#else
  d = fine;
#endif
#endif
  vec3 c = d;
#ifdef LIGHTS
  light = mix(1., smoothstep(-.1, .16, dot(n, sun)), live) * (1. - dark);
  vec3 lights = texture2D(night, nightAt.xy + at * nightAt.z).rgb * 1.35;
  c = mix(mix(lights, d * vec3(.34, .42, .6), close), d, light);
#endif
#ifdef EXTRA
  vec4 o = texture2D(extra, extraAt.xy + at * extraAt.z);
  c = mix(c, o.rgb, o.a * over);
#endif
#ifdef AIR
  float rim = 1. - max(0., dot(n, normalize(eye - ball)));
  c = mix(c, vec3(.42, .67, 1.), pow(rim, 3.5) * .75 * mix(.3, 1., light));
#endif
  gl_FragColor = vec4(c, 1.);
}`,
] as const;

/** here and there are the two ends of a piece of the line */
export const LINE = [
  `attribute vec3 here; attribute vec3 there; attribute float side; uniform vec3 eye; uniform vec2 thick; varying float front; ${PROJECT}
void main() {
  front = dot(here, eye) - 1.;
  vec4 a = onScreen(axes * (here - eye));
  vec4 b = onScreen(axes * (there - eye));
  vec2 way = (b.xy / b.w - a.xy / a.w) / thick;
  float far = length(way);
  way = far > 0. ? way / far : vec2(1., 0.);
  a.xy += vec2(-way.y, way.x) * side * thick * a.w;
  gl_Position = a;
}`,
  `uniform vec4 color; varying float front; void main() { if (front < 0.) discard; gl_FragColor = color; }`,
] as const;

/** Round marks: places and the chosen point */
export const DOT = [
  `attribute vec3 p; uniform vec3 eye; uniform float size; ${PROJECT}
void main() {
  bool hidden = dot(p, eye) < 1.;
  gl_Position = hidden ? vec4(2., 2., 0., 1.) : onScreen(axes * (p - eye));
  gl_PointSize = hidden ? 0. : size;
}`,
  `uniform vec4 fill; uniform vec4 edge; uniform float inner; uniform float soft;
void main() {
  float r = length(gl_PointCoord - .5) * 2.;
  vec4 c = mix(fill, edge, smoothstep(inner - soft, inner, r));
  gl_FragColor = vec4(c.rgb, c.a * smoothstep(1., 1. - soft, r));
}`,
] as const;
