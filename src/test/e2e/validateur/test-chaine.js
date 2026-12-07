/* VALIDATEUR : test de coherence de la regle de chaine des mouvements (validateur/chaine.js), sans base.
 *
 * Cas fixes : le temoin de Codex du 07/12 (0 -> 10, puis 10 -> 11 et 10 -> 12 dans la meme seconde : rupture que la
 * regle SQL precedente laissait passer), rupture dans la premiere seconde, ordre inconnu dans une seconde mais chaine
 * continue, vente avec deconditionnement automatique (02 releve avant le 05), rupture d'une seconde a l'autre.
 * Puis 5 000 chaines tirees au hasard (graine fixe) : continues avec des secondes partagees et melangees = aucune
 * rupture ; la meme avec un debut fausse = au moins une rupture.
 * « ancienneRegle » reproduit le predicat SQL du 07/12 (commit c874dd17e) pour montrer ce qu'il laissait passer.
 */
const { ruptures } = require('./chaine');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
let id = 0;
const m = (t, type, debut, fin, q) => ({ f: 'A', e: '1', t: String(t).padStart(6, '0'), type, debut, fin, q: q === undefined ? Math.abs(fin - debut) : q, id: ++id });

/* predicat SQL du commit c874dd17e : rompu si une seconde precedente existe, et si le debut n'est la fin d'aucun
   mouvement de la seconde precedente ni d'un autre mouvement de la meme seconde */
function ancienneRegle(ms) {
  let n = 0;
  for (const c of ms) {
    const prec = ms.filter((p) => p.t < c.t).map((p) => p.t).sort().pop();
    if (prec === undefined) { continue; }
    const a = ms.some((p) => p.t === prec && p.fin === c.debut);
    const b = ms.some((p) => p.t === c.t && p !== c && p.fin === c.debut);
    if (!a && !b) { n++; }
  }
  return n;
}

const temoin = [m(1, '01', 0, 10), m(2, '02', 10, 11, 1), m(2, '02', 10, 12, 2)];
ok('Temoin Codex : l\'ancienne regle ne voit aucune rupture (defaut reproduit)', ancienneRegle(temoin) === 0, ancienneRegle(temoin));
ok('Temoin Codex : la nouvelle regle voit la rupture', ruptures(temoin).length === 1, JSON.stringify(ruptures(temoin)));

const premiere = [m(1, '01', 0, 10), m(1, '02', 5, 3)];
ok('Rupture dans la premiere seconde : vue', ruptures(premiere).length === 1, JSON.stringify(ruptures(premiere)));

const melange = [m(1, '01', 0, 10), m(2, '02', 12, 9), m(2, '08', 10, 12), m(3, '02', 9, 7)];
ok('Ordre inconnu dans une seconde, chaine continue : aucune rupture', ruptures(melange).length === 0, JSON.stringify(ruptures(melange)));

/* releve reel de capitale (article 14115112813544181443, 30/10) : 02 debut 1 quantite 5 fin 6, 05 1 -> 11 */
const decond = [m(1, '02', 1, 6, 5), m(1, '05', 1, 11, 10), m(2, '02', 6, 2, 4)];
ok('Vente avec deconditionnement automatique (02 releve avant le 05) : aucune rupture', ruptures(decond).length === 0, JSON.stringify(ruptures(decond)));

const saut = [m(1, '01', 0, 10), m(2, '02', 8, 5, 3)];
ok('Rupture d\'une seconde a l\'autre : vue', ruptures(saut).length === 1);

/* coherence : chaines tirees au hasard */
let graine = 20261207;
const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const entre = (a, b) => a + Math.floor(alea() * (b - a + 1));
const TYPES = [['01', 1], ['03', 1], ['08', 1], ['02', -1], ['07', -1], ['09', -1], ['11', -1]];
let fauxPositifs = 0, manques = 0;
const exemples = [];
for (let k = 0; k < 5000; k++) {
  const ms = [];
  let stock = entre(0, 30), t = 0;
  const n = entre(2, 14);
  for (let i = 0; i < n; i++) {
    if (alea() < 0.6) { t++; }
    const [type, s] = TYPES[entre(0, TYPES.length - 1)];
    const q = s < 0 ? Math.min(stock, entre(1, 5)) : entre(1, 5);
    ms.push({ f: 'F' + k, e: '1', t: String(t).padStart(6, '0'), type, q, debut: stock, fin: stock + s * q, id: ++id });
    stock += s * q;
  }
  /* les mouvements d'une meme seconde arrivent dans n'importe quel ordre */
  const melanges = ms.slice().sort(() => alea() - 0.5);
  if (ruptures(melanges).length) { fauxPositifs++; if (exemples.length < 2) { exemples.push(JSON.stringify(ms.map((x) => x.t + ':' + x.debut + '>' + x.fin))); } }
  /* un saut de stock entre deux mouvements (debut decale de 1000 a partir du i-eme, suite decalee d'autant) : aucun
     ordre des mouvements d'une seconde ne peut le combler (quantites de 1 a 5), la rupture doit etre vue.
     Un petit decalage (1 a 3) peut au contraire former une autre chaine valable dans une seconde partagee
     (27>31 et 32>27 : 32>27 puis 27>31) : indiscernable a la seconde, il n'est juge que sur des secondes distinctes. */
  const decaler = (src, i, d) => src.map((x, j) => (j >= i ? { ...x, debut: x.debut + d, fin: x.fin + d } : { ...x }));
  const i = entre(1, ms.length - 1);
  const fausse = decaler(ms, i, 1000);
  if (!ruptures(fausse).length) { manques++; if (exemples.length < 4) { exemples.push('manque ' + JSON.stringify(fausse.map((x) => x.t + ':' + x.debut + '>' + x.fin))); } }
  const distinctes = ms.map((x, j) => ({ ...x, t: String(j).padStart(6, '0') }));
  if (!ruptures(decaler(distinctes, i, entre(1, 3))).length) { manques++; if (exemples.length < 4) { exemples.push('manque (secondes distinctes)'); } }
}
ok('5 000 chaines continues (secondes partagees, ordre melange) : aucune fausse rupture', fauxPositifs === 0, fauxPositifs + ' ; ' + exemples.join(' | '));
ok('5 000 chaines avec un debut fausse : la rupture est toujours vue', manques === 0, manques + ' ; ' + exemples.join(' | '));

const ko = res.filter((x) => !x).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
