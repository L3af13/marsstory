// Random numbers. Default is Math.random; seed() makes runs repeatable (tests, replays).
let gen = Math.random;
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rng = {
  seed(n) { gen = n == null ? Math.random : mulberry32(n); },
  next: () => gen(),
  int: (a, b) => a + Math.floor(gen() * (b - a + 1)),
  pick: (arr) => arr[Math.floor(gen() * arr.length)],
  chance: (p) => gen() < p,
  shuffle(arr) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(gen() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; },
  weighted(list, w) { const t = list.reduce((s, x) => s + w(x), 0); let r = gen() * t; for (const x of list) { r -= w(x); if (r <= 0) return x; } return list[list.length - 1]; },
};
