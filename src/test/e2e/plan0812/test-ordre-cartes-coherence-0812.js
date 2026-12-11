/* PLAN DU 08/12, POINT 8 : test de coherence (sans navigateur) de l'ordre des cartes du tableau de bord,
 * testextjs.view.tableaubord.TableauBord.ordonner, charge depuis le vrai fichier TableauBord.js.
 * Regles, sur 20 000 cas tires au hasard (graine fixe) :
 *   - chaque carte connue apparait une fois et une seule ; les identifiants memorises inconnus sont ignores ;
 *   - l'ordre memorise est conserve tel quel pour les cartes deja vues ;
 *   - une carte jamais vue se place juste apres sa voisine (precedente dans la liste par defaut), en tete sinon ;
 *   - sans ordre memorise : l'ordre par defaut.
 * Cas fixes : « CA par semaine » apparait juste apres « Activité des équipes » pour un utilisateur qui avait deja
 * deplace ses cartes ; disposition par defaut : « activite » (l6) et « casemaine » (l6) sur la meme ligne.
 * Usage : node src/test/e2e/plan0812/test-ordre-cartes-coherence-0812.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
function finir() { const e = res.filter((r) => !r.c).length; console.log('\n' + (res.length - e) + '/' + res.length + (e ? ' ECHEC' : ' OK')); process.exit(e ? 1 : 0); }

const fichier = path.join(__dirname, '../../../main/webapp/general/app/view/tableaubord/TableauBord.js');
let config = null;
vm.runInNewContext(fs.readFileSync(fichier, 'utf8'), { Ext: { define: (nom, c) => { config = c; } }, testextjs: {}, window: {}, document: {} });
const S = config && config.statics;
ok('TableauBord.js chargé, ordonner présente', S && typeof S.ordonner === 'function');
if (!S || typeof S.ordonner !== 'function') { finir(); }

/* oracle independant : insertion apres la voisine precedente deja placee */
function oracle(ids, mem) {
  const r = [];
  mem.forEach((x) => { if (ids.includes(x) && !r.includes(x)) { r.push(x); } });
  ids.forEach((x, i) => {
    if (r.includes(x)) { return; }
    let pos = 0;
    for (let k = i - 1; k >= 0; k--) { const at = r.indexOf(ids[k]); if (at >= 0) { pos = at + 1; break; } }
    r.splice(pos, 0, x);
  });
  return r;
}
let graine = 20261208;
const hasard = (n) => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine % n; };
const ecarts = [];
for (let k = 0; k < 20000 && ecarts.length < 5; k++) {
  const n = 1 + hasard(20);
  const ids = Array.from({ length: n }, (_, i) => 'c' + i);
  const mem = [];
  const m = hasard(n + 3);
  for (let i = 0; i < m; i++) { mem.push(hasard(4) === 0 ? 'inconnu' + hasard(3) : ids[hasard(n)]); }
  const r = S.ordonner(ids, mem);
  const vus = mem.filter((x, i) => ids.includes(x) && mem.indexOf(x) === i);
  const unique = r.length === ids.length && new Set(r).size === ids.length && ids.every((x) => r.includes(x));
  const conserve = JSON.stringify(r.filter((x) => vus.includes(x))) === JSON.stringify(vus);
  const voisines = ids.filter((x) => !vus.includes(x)).every((x) => {
    const i = ids.indexOf(x);
    return i === 0 ? true : r.indexOf(x) > r.indexOf(ids[i - 1]) || !vus.includes(ids[i - 1]) && r.indexOf(x) > r.indexOf(ids[i - 1]);
  });
  const sansMem = mem.length > 0 || JSON.stringify(r) === JSON.stringify(ids);
  const egalOracle = JSON.stringify(r) === JSON.stringify(oracle(ids, mem));
  if (!(unique && conserve && voisines && sansMem && egalOracle)) { ecarts.push(JSON.stringify({ ids: n, mem, r })); }
}
ok('20 000 cas : chaque carte une fois, ordre mémorisé conservé, carte nouvelle après sa voisine, = oracle', ecarts.length === 0, ecarts.join(' | '));

const defaut = S.ordonner(['a', 'b'], []);
ok('Sans ordre mémorisé : ordre par défaut', JSON.stringify(defaut) === '["a","b"]');
const CARTES = S.CARTES.map((c) => c.id);
ok('« casemaine » déclarée juste après « activite » dans la liste par défaut', CARTES.indexOf('casemaine') === CARTES.indexOf('activite') + 1, JSON.stringify(CARTES));
/* utilisateur qui avait deplace ses cartes avant l'ajout : activite en tete */
const ancien = CARTES.filter((x) => x !== 'casemaine');
const memo = ['activite'].concat(ancien.filter((x) => x !== 'activite').reverse());
const r = S.ordonner(CARTES, memo);
ok('Ordre déjà mémorisé : « CA par semaine » juste après « Activité des équipes », le reste inchangé', r[0] === 'activite' && r[1] === 'casemaine'
  && JSON.stringify(r.filter((x) => x !== 'casemaine')) === JSON.stringify(memo), JSON.stringify(r));
const largeur = (id) => Number(S.CARTES.find((c) => c.id === id).l.slice(1));
const lg = S.comblerLargeurs(CARTES.map(largeur));
const ia = CARTES.indexOf('activite');
ok('Disposition par défaut : activité (6) et CA par semaine (6) sur la même ligne, sans zone vide', lg[ia] === 6 && lg[ia + 1] === 6, JSON.stringify(lg));
const sansActivite = CARTES.filter((x) => x !== 'activite');
const lg2 = S.comblerLargeurs(sansActivite.map(largeur));
ok('Sans droit à l\'activité : « CA par semaine » s\'élargit sur toute la ligne', lg2[sansActivite.indexOf('casemaine')] === 12, JSON.stringify(lg2));
finir();
