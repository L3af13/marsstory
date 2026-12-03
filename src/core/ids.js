import { rng } from "./rng.js";
// Ids are safe as db path segments: [a-z0-9].
export const uid = (prefix = "") => prefix + Math.floor(rng.next() * 36 ** 6).toString(36).padStart(6, "0") + Date.now().toString(36).slice(-5);
export const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "x";
