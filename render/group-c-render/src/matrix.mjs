// 2D affine matrices as [a, b, c, d, e, f] (same layout as canvas setTransform / CSS matrix()).
export const IDENTITY = [1, 0, 0, 1, 0, 0];
export const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const translateM = (x, y) => [1, 0, 0, 1, x, y];

const angle = (s) => {
  const v = parseFloat(s);
  if (s.endsWith('grad')) return (v * Math.PI) / 200;
  if (s.endsWith('rad')) return v;
  if (s.endsWith('turn')) return v * 2 * Math.PI;
  return (v * Math.PI) / 180; // deg (or unitless 0)
};
const len = (s, base) => (s.endsWith('%') ? (parseFloat(s) / 100) * base : parseFloat(s) || 0);

/** Parse a CSS transform list. % in translate resolves against the border box. */
export function parseTransform(str, box = { w: 0, h: 0 }) {
  if (!str || str === 'none') return IDENTITY;
  let m = IDENTITY;
  const re = /([a-zA-Z0-9]+)\(([^)]*)\)/g;
  let x;
  while ((x = re.exec(str))) {
    const fn = x[1], a = x[2].split(/\s*,\s*|\s+/).filter(Boolean);
    let n;
    switch (fn) {
      case 'matrix': n = a.map(Number); break;
      case 'matrix3d': { const v = a.map(Number); n = [v[0], v[1], v[4], v[5], v[12], v[13]]; break; }
      case 'translate': case 'translate3d': n = translateM(len(a[0], box.w), a[1] !== undefined ? len(a[1], box.h) : 0); break;
      case 'translateX': n = translateM(len(a[0], box.w), 0); break;
      case 'translateY': n = translateM(0, len(a[0], box.h)); break;
      case 'translateZ': n = IDENTITY; break;
      case 'scale': case 'scale3d': { const sx = +a[0], sy = a[1] !== undefined ? +a[1] : sx; n = [sx, 0, 0, sy, 0, 0]; break; }
      case 'scaleX': n = [+a[0], 0, 0, 1, 0, 0]; break;
      case 'scaleY': n = [1, 0, 0, +a[0], 0, 0]; break;
      case 'scaleZ': n = IDENTITY; break;
      case 'rotate': case 'rotateZ': { const r = angle(a[0]), c = Math.cos(r), s = Math.sin(r); n = [c, s, -s, c, 0, 0]; break; }
      case 'skew': n = [1, Math.tan(angle(a[1] || '0')), Math.tan(angle(a[0])), 1, 0, 0]; break;
      case 'skewX': n = [1, 0, Math.tan(angle(a[0])), 1, 0, 0]; break;
      case 'skewY': n = [1, Math.tan(angle(a[0])), 0, 1, 0, 0]; break;
      default: throw new Error(`unsupported transform function ${fn}() in "${str}"`);
    }
    m = mul(m, n);
  }
  return m;
}

/** Computed-style transform: 'none' | 'matrix(...)' | 'matrix3d(...)'. */
export const parseCssMatrix = (s) => (!s || s === 'none' ? IDENTITY : parseTransform(s));
