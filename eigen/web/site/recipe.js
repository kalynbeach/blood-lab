export const families = ["Hessenberg", "Toeplitz", "Tridiagonal", "Companion", "Circulant"]
export const populations = ["−1, +1", "−1, 0, +1", "0, +1", "−2, −1, +1, +2"]
export const palettes = ["Ember", "Glacier", "Iris", "Silver", "Ink"]
export const curves = ["Log", "Root", "Linear"]
export const initial = {
  version: 1,
  family: 2,
  entries: 0,
  order: 18,
  diagonal: 1,
  budget: 100000,
  seed: 42,
  x: 0,
  y: 0,
  span: 4.6,
  palette: 0,
  curve: 0,
  exposure: 0,
}
export const studies = [
  ["Compass", initial],
  ["Blue hour", { ...initial, family: 3, order: 17, diagonal: 0, span: 4, palette: 1 }],
  ["Lace", { ...initial, family: 1, entries: 1, order: 12, diagonal: 0, span: 7.5, palette: 2 }],
  ["Afterimage", { ...initial, family: 0, order: 12, span: 6, palette: 4 }],
  ["Orbit", { ...initial, family: 4, order: 15, entries: 1, diagonal: 0, span: 14, palette: 3 }],
]

export function valid(r) {
  const integer = (x, lo, hi) => Number.isInteger(x) && x >= lo && x <= hi
  const real = (x, lo, hi) => Number.isFinite(x) && x >= lo && x <= hi
  return (
    r?.version === 1 &&
    integer(r.family, 0, families.length - 1) &&
    integer(r.entries, 0, populations.length - 1) &&
    integer(r.order, 2, 20) &&
    integer(r.diagonal, 0, 1) &&
    integer(r.budget, 1, 500000) &&
    integer(r.seed, 0, 2147483647) &&
    real(r.x, -100, 100) &&
    real(r.y, -100, 100) &&
    real(r.span, 0.001, 100) &&
    integer(r.palette, 0, palettes.length - 1) &&
    integer(r.curve, 0, curves.length - 1) &&
    real(r.exposure, -4, 4)
  )
}

export function home(r) {
  return { x: 0, y: 0, span: [6, 7.5, 4.6, 4, 14][r.family] * (r.entries === 3 ? 2 : 1) }
}

export function population(r) {
  return [r.family, r.entries, r.order, r.diagonal, r.budget, r.seed]
}
