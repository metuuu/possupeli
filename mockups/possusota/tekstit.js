// Kaupan tekstit. Teksti on vain niillä, joiden vaikutusta ei arvaa nimestä, kuvasta ja luvusta. Enintään kolme sanaa.
// n: vahinko (tai suoja, kun guard). Luvut ovat nykyisen kaupan, miinat yhtä miinaa kohden. back: laukeaa vain selällään.
export const WEAPONS = {
  blade: { name: "Kärsäpuukko", price: 10, n: 9 },
  flamer: { n: 9 },
  harpoon: { n: 7, text: "Vetää luokse" },
  backgun: { n: 5 },
  mortar: { n: 10 },
  rifle: { n: 9 },
  shotguns: { n: 7 },
  broadside: { n: 8 },
  mines: { n: 4 },
  rockets: { n: 12, back: true },
  gatling: { n: 9 },
  tesla: { n: 7 },
};
export const AUGMENTS = {
  helmet: { n: 8, guard: true },
  plates: { n: 2, guard: true },
  smoke: { text: "Torjuu 1 osuman" },
  belt: { text: "Ei kaadu" },
  gyro: { text: "Ei pyöri" },
  fins: { text: "Tarkempi heitto" },
  periscope: { text: "Pidempi kantama" },
  spikes: { n: 3 },
  springs: { text: "Pomppaa osumasta" },
  deadman: { n: 10 },
};
