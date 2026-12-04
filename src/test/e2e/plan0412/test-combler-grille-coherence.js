/* PLAN DU 04/12, POINT 8 : test de coherence (sans navigateur) du calcul des largeurs des cartes du tableau de bord,
 * testextjs.view.tableaubord.TableauBord.comblerLargeurs, charge depuis le vrai fichier TableauBord.js.
 * Regles, sur 20 000 ordres de cartes tires au hasard (graine fixe), largeurs 4, 6, 8 et 12, retraits compris :
 *   - chaque ligne fait exactement 12 colonnes (aucune zone vide) ;
 *   - une carte n'est jamais reduite, jamais au-dela de 12 ; seule la derniere carte d'une ligne peut s'elargir ;
 *   - l'ordre et le nombre de cartes sont conserves ; une ligne deja pleine n'est pas touchee.
 * Cas fixes : disposition par defaut (avec et sans « Activite des equipes ») ; ancienne largeur de « Achats par
 * grossiste » (l6) : les deux Top 5 n'etaient pas sur sa ligne.
 * Usage : node src/test/e2e/plan0412/test-combler-grille-coherence.js
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }

const fichier = path.join(__dirname, '../../../main/webapp/general/app/view/tableaubord/TableauBord.js');
let config = null;
vm.runInNewContext(fs.readFileSync(fichier, 'utf8'), { Ext: { define: (nom, c) => { config = c; } }, testextjs: {}, window: {}, document: {} });
const S = config && config.statics;
ok('TableauBord.js chargé, comblerLargeurs présente', S && typeof S.comblerLargeurs === 'function');
if (!S || typeof S.comblerLargeurs !== 'function') { finir(); }

function lignesDe(largeurs) {
  const lignes = []; let l = [], s = 0;
  largeurs.forEach((w, i) => { if (s + w > 12) { lignes.push(l); l = []; s = 0; } l.push(i); s += w; if (s === 12) { lignes.push(l); l = []; s = 0; } });
  if (l.length) { lignes.push(l); }
  return lignes;
}

/* generateur a graine fixe (LCG) */
let graine = 20261204;
const hasard = (n) => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine % n; };
const LARGEURS = [4, 6, 8, 12];
let ecarts = [];
for (let k = 0; k < 20000 && ecarts.length < 5; k++) {
  const n = hasard(20);
  const init = Array.from({ length: n }, () => LARGEURS[hasard(LARGEURS.length)]);
  const out = S.comblerLargeurs(init);
  const lignes = lignesDe(out);
  const pb = [];
  if (out.length !== init.length) { pb.push('nombre'); }
  out.forEach((w, i) => { if (w < init[i] || w > 12) { pb.push('carte ' + i + ' ' + init[i] + '->' + w); } });
  lignes.forEach((l) => {
    const s = l.reduce((a, i) => a + out[i], 0);
    if (s !== 12) { pb.push('ligne ' + l.join(',') + ' = ' + s); }
    l.slice(0, -1).forEach((i) => { if (out[i] !== init[i]) { pb.push('carte ' + i + ' élargie hors fin de ligne'); } });
  });
  /* une ligne deja pleine au depart n'est pas touchee */
  lignesDe(init).forEach((l) => { if (l.reduce((a, i) => a + init[i], 0) === 12 && l.some((i) => out[i] !== init[i])) { pb.push('ligne pleine modifiée'); } });
  if (pb.length) { ecarts.push(JSON.stringify(init) + ' -> ' + JSON.stringify(out) + ' : ' + pb.join(' ; ')); }
}
ok('20 000 ordres tirés au hasard : lignes de 12 colonnes, aucune carte réduite, ordre conservé', ecarts.length === 0, ecarts.join(' | '));
ok('Liste vide : aucune carte', JSON.stringify(S.comblerLargeurs([])) === '[]');
ok('Une seule carte l4 : pleine largeur', JSON.stringify(S.comblerLargeurs([4])) === '[12]');

/* disposition par defaut */
const ids = S.CARTES.map((c) => c.id), init = S.CARTES.map((c) => Number(c.l.slice(1)));
const voir = (liste, larg) => lignesDe(larg).map((l) => l.map((i) => liste[i] + ':' + larg[i]).join(' + ')).join(' | ');
for (const avecActivite of [true, false]) {
  const garde = ids.map((id, i) => i).filter((i) => avecActivite || ids[i] !== 'activite');
  const liste = garde.map((i) => ids[i]), w = S.comblerLargeurs(garde.map((i) => init[i]));
  const ligne = lignesDe(w).find((l) => l.some((i) => liste[i] === 'topca')).map((i) => liste[i]);
  ok('Défaut ' + (avecActivite ? 'avec' : 'sans') + ' « Activité » : grossistes, Top 5 CA et Top 5 quantités sur la même ligne',
    ligne.join(',') === 'grossistes,topca,topqte', voir(liste, w));
}
const ancien = init.map((w, i) => (ids[i] === 'grossistes' ? 6 : w));
const lAncien = lignesDe(ancien).find((l) => l.some((i) => ids[i] === 'topca')).map((i) => ids[i]);
ok('Contrôle : avec l\'ancienne largeur (l6) de « Achats par grossiste », les deux Top 5 étaient séparés', lAncien.indexOf('topqte') < 0, lAncien.join(','));
finir();

function finir() {
  const k = res.filter((x) => x.c).length;
  console.log('\n' + k + '/' + res.length + (k === res.length ? ' OK' : ' ECHEC'));
  process.exit(k === res.length ? 0 : 1);
}
