// Possusodan asetukset. Valitaan aloitusvalikossa (boot.js) ja muistetaan selaimessa.
const setting = (key) => {
  let on = (() => { try { return localStorage.getItem(key) === "1"; } catch { return false; } })();
  return { get on() { return on; }, set(v) { on = v; try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* yksityinen tila */ } } };
};
// Näytetäänkö veri ja liha. Oletuksena ei: osumat ja kuolemat näkyvät pölynä ja savuna, eikä äänissä ole lotinaa.
export const gore = setting("possusota.gore");
// Pelaako Claude vaikealla tasolla. Oletuksena ei. Tasojen erot: LEVELS tiedostoissa claude.js ja raha-saannot.js.
export const hard = setting("possusota.hard");
