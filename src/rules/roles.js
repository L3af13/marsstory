// Roles, ported from the forge: [id, label, ageMin, ageMax, kinds allowed (* any), skill focus]
export const ROLES = [
  ["house", "House member or heir", 14, 75, ["house"], "dip"],
  ["official", "Bloc official or aide", 24, 68, ["state"], "dip"],
  ["officer", "Company officer or manager", 26, 66, ["company", "house", "consortium", "state"], "ste"],
  ["champion", "Champion or duelist", 19, 46, ["state", "company", "house", "consortium", "free", "dust", "none"], "mar"],
  ["soldier", "Guard, soldier or marine", 18, 52, ["state", "company", "house", "consortium", "free"], "mar"],
  ["spy", "Agent or spy", 24, 58, ["state", "company", "house"], "int"],
  ["crew", "Crew boss", 25, 62, ["company", "house", "consortium", "free", "saints", "none"], "ste"],
  ["worker", "Debt-worker or laborer", 16, 62, ["company", "house", "consortium", "state", "none"], "ste"],
  ["engineer", "Engineer or technician", 21, 68, ["state", "company", "house", "consortium", "free", "saints", "none", "dust"], "lea"],
  ["medic", "Medic or doctor", 25, 72, ["state", "company", "house", "consortium", "free", "saints", "none"], "lea"],
  ["pilot", "Pilot or driver", 19, 56, ["state", "company", "house", "consortium", "free", "saints", "none", "dust"], "mar"],
  ["dock", "Phobos dockhand", 18, 56, ["company", "state", "none"], "ste"],
  ["salvager", "Salvager or prospector", 18, 62, ["free", "none", "company"], "ste"],
  ["smuggler", "Smuggler or fence", 18, 62, ["free", "none", "dust"], "int"],
  ["steward", "Steward (faith in an untouched Mars)", 20, 78, ["free", "none", "consortium", "state"], "lea"],
  ["saint", "Member of the Saints", 14, 82, ["saints"], "ste"],
  ["elder", "Elder (bishop, council, clan elder)", 45, 85, ["saints", "free", "dust"], "dip"],
  ["raider", "Dustrider", 15, 62, ["dust"], "mar"],
  ["child", "Child", 2, 13, ["*"], "lea"],
];
export const roleBy = (id) => ROLES.find((r) => r[0] === id);
export const roleByLabel = (l) => ROLES.find((r) => r[1] === l);
export const roleFits = (r, f) => !f || r[4].includes("*") || r[4].includes(f[3]);
