/* PLAN DU 24/12, POINT 2 : COHERENCE DE LA REGLE « VALEURS FIXES » (sans navigateur, graine fixe).
 * Les vraies fonctions de ListeReserveGrid.js, sur 6 000 produits tires au hasard (sans vente, stock nul ou negatif,
 * saisies a la main, mini et maxi vides, inverses, egaux) :
 *  - valeurs valables (0 <= mini <= maxi, 1 <= maxi <= 99999) : capacite = maxi, seuil = mini, avec ou sans vente ;
 *  - valeurs refusees : rien n'est propose, la fiche garde ses reglages ;
 *  - une valeur saisie a la main n'est jamais ecrasee ; le seuil propose ne depasse jamais la capacite ;
 *  - les autres bases ne dependent pas du mini et du maxi tapes. */
const fs = require('fs'), path = require('path'), vm = require('vm');
let cls = null;
const Ext = { define: (n, d) => { cls = d; }, ns: () => {}, create: () => ({}) };
const NOM = 'testextjs.view.stockmanagement.reserve.ListeReserveGrid';
const monde = { Ext, console, testextjs: { view: { stockmanagement: { reserve: {} } } }, window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../../../main/webapp/general/app/view/stockmanagement/reserve/ListeReserveGrid.js'), 'utf8'), monde);
monde.testextjs.view.stockmanagement.reserve.ListeReserveGrid = Object.assign({}, cls.statics);
let graine = 24122026; const alea = (n) => { graine = (graine * 1103515245 + 12345) % 2147483648; return Math.floor(graine / 2147483648 * n); };
const fautes = {}; const faute = (k, x) => { (fautes[k] = fautes[k] || []).push(JSON.stringify(x)); };
const N = 6000; let valables = 0, refusees = 0, manuels = 0;
for (let i = 0; i < N; i++) {
  const g = Object.create(cls);
  g.baseCapacite = 'FIXE'; g.jours = 1 + alea(30); g.regleSeuil = ['DEUX_TIERS', 'DEMI'][alea(2)];
  g.fixeMini = alea(8) ? alea(12) : null; g.fixeMaxi = alea(8) ? 1 + alea(12) : null;
  if (g.fixeMaxi !== null && alea(15) === 0) { g.fixeMaxi = 99998 + alea(4); }
  const base = { enReserve: alea(2) === 1, capacite: alea(3) ? alea(40) : null, seuilMini: alea(3) ? alea(10) : null };
  const c = { base, capacite: base.capacite, seuilMini: base.seuilMini, vmj: alea(3) ? alea(500) / 100 : null, stockRayon: alea(60) - 5, stockReserve: alea(40), manuel: {} };
  if (alea(4) === 0) { c.manuel.capacite = true; c.capacite = alea(20); }
  if (alea(4) === 0) { c.manuel.seuilMini = true; c.seuilMini = alea(20); }
  const mc = c.capacite, ms = c.seuilMini, ok = g.fixeMini !== null && g.fixeMaxi !== null && g.fixeMini <= g.fixeMaxi && g.fixeMaxi <= 99999;
  g.proposer(c);
  const vu = { mini: g.fixeMini, maxi: g.fixeMaxi, avant: [mc, ms], apres: [c.capacite, c.seuilMini], manuel: c.manuel };
  if (c.manuel.capacite || c.manuel.seuilMini) { manuels++; }
  if (c.manuel.capacite && c.capacite !== mc) { faute('capacité saisie écrasée', vu); }
  if (c.manuel.seuilMini && c.seuilMini !== ms) { faute('seuil saisi écrasé', vu); }
  if (ok) {
    valables++;
    if (!c.manuel.capacite && c.capacite !== g.fixeMaxi) { faute('capacité différente du maxi', vu); }
    if (!c.manuel.seuilMini && c.seuilMini !== Math.min(g.fixeMini, c.capacite)) { faute('seuil différent du mini', vu); }
    if (!c.manuel.seuilMini && c.seuilMini > c.capacite) { faute('seuil au-dessus de la capacité', vu); }
    if (c.propose !== true) { faute('proposition non signalée', vu); }
  } else {
    refusees++;
    if (c.propose || c.capacite !== mc || c.seuilMini !== ms) { faute('proposition avec des valeurs refusées', vu); }
  }
  for (const b of ['VMJ', 'STOCK']) {
    const essai = (mini, maxi) => { const h = Object.create(g); h.baseCapacite = b; h.fixeMini = mini; h.fixeMaxi = maxi; const d = Object.assign({}, c, { manuel: {}, capacite: base.capacite, seuilMini: base.seuilMini }); h.proposer(d); return d.capacite + '|' + d.seuilMini; };
    if (essai(null, null) !== essai(alea(9), 1 + alea(9))) { faute('base ' + b + ' influencée par le mini et le maxi', vu); }
  }
}
const cles = Object.keys(fautes);
cles.forEach((k) => console.log('FAIL  ' + k + ' : ' + fautes[k].length + ' cas  [' + fautes[k][0] + ']'));
const varie = valables > 1000 && refusees > 1000 && manuels > 1000;
if (!varie) { console.log('FAIL  Cas trop peu variés'); }
if (!cles.length && varie) { console.log(`PASS  Règle « valeurs fixes » cohérente sur ${N} cas (${valables} valables, ${refusees} refusés, ${manuels} avec saisie à la main)`); }
process.exit(cles.length || !varie ? 1 : 0);
