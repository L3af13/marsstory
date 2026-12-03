// Starting complications: a problem the opening scenes should bring in.
export const COMPLICATIONS = [
  { id: "creditor", label: "A dangerous creditor", blurb: "You owe the wrong person, and they've stopped being patient.", debt: 600 },
  { id: "witness", label: "You saw something", blurb: "An 'accident' that wasn't. Someone may know you were there." },
  { id: "undercurrent", label: "Undercurrent ties", blurb: "You carry data chips for the network. Every bloc hunts it publicly." },
  { id: "feud", label: "A feud", blurb: "Someone in the colony has sworn to see you answer for an old wrong." },
  { id: "dose", label: "Radiation dose near the limit", blurb: "One more season outside and the company grounds you, or worse.", health: -10 },
  { id: "sibling", label: "A sibling in trouble", blurb: "Your brother or sister has fallen in with people who will get them killed." },
  { id: "promise", label: "A promise you can't keep", blurb: "You swore an oath before witnesses. Keeping it now would ruin you." },
  { id: "wanted", label: "Wanted elsewhere", blurb: "Another colony wants you back to answer for something. Word travels slowly, but it travels." },
  { id: "contraband", label: "Contraband in your locker", blurb: "An unlicensed AI chip you never should have kept. It's worth a fortune, or a cell." },
];
export const complicationBy = (id) => COMPLICATIONS.find((c) => c.id === id);
