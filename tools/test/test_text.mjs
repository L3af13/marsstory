import { fixText, fixDeep } from "../../src/core/text.js";
let n = 0, bad = 0; const ok = (c, m) => { n++; if (!c) { bad++; console.log("  FAIL  " + m); } };
ok(fixText("A.\\n\\nB") === "A.\n\nB", "literal \\n becomes a newline");
ok(fixText("\\n\\Lauren nods.") === "\nLauren nods.", "stray backslash before a name goes away");
ok(fixText('He said \\"go\\".') === 'He said "go".', "escaped quotes unescape");
ok(fixText("plain") === "plain", "plain text unchanged");
const d = fixDeep({ people: [{ name: "\\n\\Lauren Carter " }], narration: "X\\n\\nY", n: 3 });
ok(d.people[0].name === "Lauren Carter" && d.narration === "X\n\nY" && d.n === 3, "deep clean trims names, keeps numbers");
console.log(bad ? `FAILED: ${bad} of ${n}` : `test_text: ${n} checks passed`); process.exit(bad ? 1 : 0);
