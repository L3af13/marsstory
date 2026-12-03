// Repairs model text that arrives double-escaped: a literal "\n" (backslash + n) becomes a real newline,
// "\t" a space, escaped quotes plain quotes, and a stray backslash in front of a word ("\Lauren") goes away.
export function fixText(s) {
  if (typeof s !== "string" || s.indexOf("\\") < 0) return s;
  return s
    .replace(/\\r\\n|\\n|\\r/g, "\n")
    .replace(/\\t/g, " ")
    .replace(/\\(["'`\/\\])/g, "$1")
    .replace(/\\(?=[^\s])/g, "")
    .replace(/\\/g, "");
}
const SHORT = new Set(["name", "label", "about", "role", "location", "where", "relation", "apparentAttitude", "faction", "kind", "source"]);
/** Deep-clean every string in a parsed reply; short fields (names, labels, places) are also trimmed. */
export function fixDeep(v, key) {
  if (typeof v === "string") { const t = fixText(v); return SHORT.has(key) ? t.replace(/\s+/g, " ").trim() : t.replace(/^\s+|\s+$/g, ""); }
  if (Array.isArray(v)) return v.map((x) => fixDeep(x, key));
  if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = fixDeep(x, k); return o; }
  return v;
}
