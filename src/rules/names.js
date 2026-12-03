// Name pools by culture, ported from the forge.
import { rng } from "../core/rng.js";
const sp = (s) => s.split(" ");
export const N = {
  us: { f: sp("Avery Brooke Caroline Dana Elena Faith Grace Hannah Jordan Kayla Lauren Maya Nora Paige Quinn Rachel Sierra Tessa Vivian Willa Jasmine Rosa Imani"), m: sp("Aaron Blake Caleb Dante Ethan Felix Grant Hunter Isaac Jalen Kyle Logan Mason Nathan Owen Reid Silas Trent Wade Xavier Marcus Diego Andre"), s: sp("Adams Baker Brennan Carter Delgado Ellis Fischer Garrett Hayes Holloway Jensen Keller Lawson Maddox Navarro Okafor Pierce Quinlan Ramirez Sutton Thornton Vance Walsh Whitaker Young Castillo Booker") },
  cn: { f: sp("Mei Lan Xiu Ying Hui Jing Na Qing Ruo Shu Wen Yan Zhen Fang Hong"), m: sp("Wei Jun Hao Lei Ming Bo Chen Gang Jian Kai Peng Qiang Tao Yong Zhi"), s: sp("Li Wang Zhang Liu Chen Yang Zhao Huang Zhou Wu Xu Sun Ma Hu Guo He Gao Lin Luo Zheng"), east: 1 },
  ru: { f: sp("Anna Daria Ekaterina Irina Ksenia Marina Natalia Olga Svetlana Tatiana Vera Yulia"), m: sp("Alexei Boris Dmitri Fyodor Igor Ivan Kirill Mikhail Nikolai Oleg Pavel Viktor Yuri"), s: sp("Volkov Petrov Sokolov Morozov Orlov Belov Kuznetsov Lebedev Popov Smirnov Zaitsev Fedorov"), fem: 1 },
  eu: { f: sp("Amélie Anouk Clara Elise Freja Greta Ines Johanna Lena Lucia Marta Nina Sofie Zofia Chiara Maud"), m: sp("Anders Bastien Casper Emil Florian Hugo Jonas Lars Luca Matteo Niels Pieter Rafael Stefan Tomasz Henrik"), s: sp("Albers Bertrand Costa Dubois Eriksen Falk Ferrara Haas Jansen Kowalski Laurent Moreau Nilsson Rossi Schmidt Vermeulen Weber Novak Lindqvist") },
  br: { f: sp("Ana Beatriz Camila Daniela Fernanda Gabriela Isabela Juliana Larissa Luana Mariana Rafaela Thaís"), m: sp("Bruno Caio Diego Felipe Gustavo João Lucas Mateus Pedro Rafael Thiago Vinícius"), s: sp("Almeida Barbosa Carvalho Costa Ferreira Gomes Lima Martins Oliveira Pereira Ribeiro Santos Souza") },
  id: { f: sp("Ayu Dewi Indah Kartika Lestari Putri Ratna Sari Wulan"), m: sp("Adi Agus Bayu Budi Dimas Eko Hendra Rizky Wahyu"), s: sp("Hartono Kusuma Nugroho Pratama Santoso Setiawan Siregar Wibowo Saputra") },
  ke: { f: sp("Akinyi Amani Wanjiru Njeri Achieng Zawadi Nyokabi Wairimu Imani"), m: sp("Kamau Otieno Mwangi Kipchoge Odhiambo Baraka Juma Kibet Omondi"), s: sp("Kamau Otieno Mwangi Ochieng Wanjala Kiprono Njoroge Mutua Onyango") },
  in: { f: sp("Aditi Ananya Deepa Ishita Kavya Meera Nandini Priya Riya Sana Tara Vidya"), m: sp("Aarav Arjun Dev Karan Kunal Nikhil Rahul Rohan Sameer Vikram Yash Anil"), s: sp("Bhatt Desai Iyer Kapoor Khanna Menon Nair Patel Rao Reddy Sharma Singh Verma") },
  gu: { f: sp("Aisha Fatima Hessa Layla Maryam Noura Reem Salma Yasmin"), m: sp("Ahmed Faisal Hamad Khalid Omar Rashid Saif Tariq Yusuf"), s: sp("Al-Mansoori Al-Hashimi Al-Qasimi Al-Suwaidi Haddad Nasser Saleh Al-Amri") },
  ea: { f: sp("Amina Hodan Makeda Saida Tigist Zahra Halima Nasra"), m: sp("Abdi Bekele Dawit Hassan Juma Musa Tesfaye Yonas"), s: sp("Abdi Bekele Haile Mohamed Tadesse Warsame Mengistu Ali") },
  sa: { f: sp("Abigail Eliza Hannah Leah Lydia Martha Miriam Naomi Ruth Sarah Clara Emma"), m: sp("Abel Benjamin Caleb Daniel Eli Gideon Isaac Jacob Levi Nathan Samuel Thomas"), s: sp("Ashby Brandt Calloway Dunmore Fairweather Greer Harlan Kimball Merrill Stoddard Talmadge Winslow") },
};
export const MARS_GIVEN = { f: sp("Ares Rhea Cyd Vale Elysia Tharsa Juno Sol Ione Hesper"), m: sp("Ares Cyd Vale Tharsis Orion Sol Kepler Deimos Hesper Arden") };
export const HANDLES = sp("Grit Dusty Kestrel Rook Hollowjack Cinder Sickle Ghost Patch Rust Talon Static Vane Spur Flint Burr");
export const CULTURES = { us: "Accord (American)", cn: "Chinese", ru: "Russian", eu: "European", br: "Brazilian", id: "Indonesian", ke: "Kenyan", in: "Indian", gu: "Gulf Arab", ea: "East African", sa: "Saints (Utah stock)" };
const CN_SUR = /^(Li|Wang|Zhang|Liu|Chen|Yang|Zhao|Huang|Zhou|Wu|Xu|Sun|Ma|Hu|Guo|He|Gao|Lin|Luo|Zheng|Wei)$/;

export function pickName(cult, gender, born, f, surname) {
  const pool = N[cult] || N.us; const fem = gender === "Woman";
  let given = rng.pick(fem ? pool.f : pool.m);
  if (born === "Mars" && rng.chance(0.25)) given = rng.pick(fem ? MARS_GIVEN.f : MARS_GIVEN.m);
  let sur = surname || rng.pick(pool.s);
  if (pool.fem && fem && !/a$/.test(sur)) sur += "a";
  let name = pool.east ? `${sur} ${given}` : `${given} ${sur}`;
  if (f && f[1] === "Dust" && rng.chance(0.5)) name += ` "${rng.pick(HANDLES)}"`;
  return name;
}
const key = (n) => { const p = n.replace(/\s*"[^"]*"/, "").split(" "); return p[0] + "|" + p[p.length - 1]; };
// used: Set of names already taken (canon notables, people in the save, this batch).
export function uniqueName(fn, used) {
  const keys = new Set([...used].map(key));
  let n = fn();
  for (let i = 0; i < 40 && (used.has(n) || keys.has(key(n))); i++) n = fn();
  used.add(n);
  return n;
}
export function surnameOf(n) {
  const clean = String(n).replace(/\s*"[^"]*"/, "").replace(/,.*$/, "").trim().split(" ");
  if (CN_SUR.test(clean[0]) && clean.length === 2) return clean[0];
  return clean[clean.length - 1];
}
export const firstName = (n) => { const c = String(n).replace(/\s*"[^"]*"/, "").replace(/,.*$/, "").trim().split(" "); return c.length === 2 && CN_SUR.test(c[0]) ? c[1] : c[0]; };
