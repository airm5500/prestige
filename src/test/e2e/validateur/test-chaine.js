/* VALIDATEUR : test de coherence de la regle de chaine des mouvements (validateur/chaine.js), sans base.
 *
 * Cas fixes : le temoin de Codex du 07/12 (0 -> 10, puis 10 -> 11 et 10 -> 12 dans la meme seconde : rupture que la
 * regle SQL precedente laissait passer), rupture dans la premiere seconde, ordre inconnu dans une seconde mais chaine
 * continue, vente avec deconditionnement automatique (02 releve avant le 05), rupture d'une seconde a l'autre.
 * Puis 5 000 chaines tirees au hasard (graine fixe) : continues avec des secondes partagees et melangees = aucune
 * rupture ; la meme avec un debut fausse = au moins une rupture.
 * « ancienneRegle » reproduit le predicat SQL du 07/12 (commit c874dd17e) pour montrer ce qu'il laissait passer.
 */
const { ruptures, ordres } = require('./chaine');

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

/* temoin Codex du 07/12 (4e passage) : dix mouvements dans une seconde (au-dela de 9, l'ancienne recherche etait
   gloutonne). Fin 0 ; puis la boucle 0 > 1 > ... > 8 > 0 et la sortie 0 > 10 : chaine continue si la boucle passe
   d'abord. Le resultat ne doit pas dependre de l'ordre de lecture. */
const boucle = [];
for (let i = 0; i < 8; i++) { boucle.push(m(2, '01', i, i + 1)); }
boucle.push(m(2, '02', 8, 0, 8));
const sortie = m(2, '01', 0, 10);
const debutZero = m(1, '02', 3, 0, 3);
ok('Dix mouvements dans une seconde, sortie lue en tete : aucune rupture', ruptures([debutZero, sortie].concat(boucle)).length === 0, JSON.stringify(ruptures([debutZero, sortie].concat(boucle))));
ok('Dix mouvements dans une seconde, sortie lue en dernier : aucune rupture', ruptures([debutZero].concat(boucle, [sortie])).length === 0);
const boucleRompue = boucle.slice(0, 7).concat([m(2, '02', 9, 0, 9)]);
ok('Dix mouvements dans une seconde avec un trou (7 > 8 absent, 9 > 0) : rupture vue', ruptures([debutZero, sortie].concat(boucleRompue)).length === 1);

/* temoin Codex du 07/12 : deconditionnement automatique a cheval sur deux secondes (le controle arithmetique admet
   +/- 3 s) : 05 10 > 20 a la seconde 2, 02 releve avant l'ouverture 10 > 17 (q 3) a la seconde 3, puis 17 > 15 */
const cheval = [m(1, '01', 0, 10), m(2, '05', 10, 20, 10), m(3, '02', 10, 17, 3), m(4, '02', 17, 15, 2)];
ok('Deconditionnement automatique a cheval sur deux secondes : aucune rupture', ruptures(cheval).length === 0, JSON.stringify(ruptures(cheval)));
const chevalInverse = [m(1, '01', 0, 10), m(2, '02', 10, 17, 3), m(3, '05', 10, 20, 10), m(4, '02', 17, 15, 2)];
ok('Deconditionnement automatique a cheval, 02 ecrit la seconde d\'avant : aucune rupture', ruptures(chevalInverse).length === 0, JSON.stringify(ruptures(chevalInverse)));
const tropLoin = [m(1, '01', 0, 10), m(2, '05', 10, 20, 10), m(6, '02', 10, 17, 3)];
ok('05 et 02 a plus de 3 secondes l\'un de l\'autre : rupture vue', ruptures(tropLoin).length >= 1);

/* temoins Codex du 07/12 (5e passage). Ecart reel mesure entre le 05 et la vente d'un deconditionnement automatique,
   sur capitale et capitale_propre : 0 s (883 fois) ou 1 s (7 fois), jamais plus. */
const amb05a = m(2, '05', 10, 20, 10), amb05b = m(4, '05', 10, 20, 10);
const ambReste = [m(1, '01', 0, 10), m(3, '02', 10, 17, 3), m(3, '07', 17, 10, 7)];
ok('Deux 05 a egale distance de la vente, 05 anterieur lu en premier : aucune rupture', ruptures([amb05a, amb05b].concat(ambReste)).length === 0, JSON.stringify(ruptures([amb05a, amb05b].concat(ambReste))));
ok('Deux 05 a egale distance de la vente, 05 posterieur lu en premier : aucune rupture (resultat independant de l\'ordre)', ruptures([amb05b, amb05a].concat(ambReste)).length === 0, JSON.stringify(ruptures([amb05b, amb05a].concat(ambReste))));
const masque = [m(1, '01', 0, 10), m(2, '05', 10, 20, 10), m(5, '12', 10, 17, 3)];
ok('05 independant a 3 s d\'une vente en depot au debut faux : rupture vue (au-dela de l\'ecart reel de 1 s)', ruptures(masque).length === 1, JSON.stringify(ruptures(masque)));
const intercale = [m(1, '01', 0, 10), m(2, '05', 10, 20, 10), m(3, '07', 20, 19, 1), m(3, '08', 19, 20, 1), m(3, '02', 10, 17, 3)];
ok('Deconditionnement lie, aller-retour 20 > 19 > 20 avant la vente, une seconde plus tard : aucune rupture', ruptures(intercale).length === 0, JSON.stringify(ruptures(intercale)));
const intercaleAvant = [m(1, '01', 0, 10), m(2, '05', 10, 20, 10), m(2, '07', 20, 19, 1), m(2, '08', 19, 20, 1), m(3, '02', 10, 17, 3), m(4, '02', 17, 15, 2)];
ok('Deconditionnement lie, aller-retour dans la seconde du 05 : aucune rupture', ruptures(intercaleAvant).length === 0, JSON.stringify(ruptures(intercaleAvant)));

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

/* secondes tres chargees (retour Codex du 07/12 : la serie precedente n'avait jamais plus de 7 mouvements dans une
   seconde) : 2 000 chaines de 10 a 25 mouvements sur 1 ou 2 secondes, quantites de 0 a 3 (boucles et embranchements
   frequents), lues dans un ordre melange */
let densesFaux = 0, densesManques = 0, plusDense = 0;
const exDenses = [];
for (let k = 0; k < 2000; k++) {
  const ms = [];
  let stock = entre(0, 6);
  const n = entre(10, 25);
  const coupe = entre(0, n);
  for (let i = 0; i < n; i++) {
    const [type, s] = TYPES[entre(0, TYPES.length - 1)];
    const q = s < 0 ? Math.min(stock, entre(0, 3)) : entre(0, 3);
    ms.push({ f: 'D' + k, e: '1', t: i < coupe ? '000001' : '000002', type, q, debut: stock, fin: stock + s * q, id: ++id });
    stock += s * q;
  }
  plusDense = Math.max(plusDense, coupe, n - coupe);
  if (ruptures(ms.slice().sort(() => alea() - 0.5)).length) { densesFaux++; if (exDenses.length < 2) { exDenses.push(JSON.stringify(ms.map((x) => x.t.slice(-1) + ':' + x.debut + '>' + x.fin))); } }
  const i = entre(1, n - 1);
  const fausse = ms.map((x, j) => (j >= i ? { ...x, debut: x.debut + 1000, fin: x.fin + 1000 } : x));
  if (!ruptures(fausse.slice().sort(() => alea() - 0.5)).length) { densesManques++; }
}
ok('2 000 chaines denses (jusqu\'a ' + plusDense + ' mouvements dans une seconde, ordre melange) : aucune fausse rupture', densesFaux === 0, densesFaux + ' ; ' + exDenses.join(' | '));
ok('2 000 chaines denses avec un debut fausse : la rupture est toujours vue', densesManques === 0, densesManques);

/* temoins Codex du 07/12 (6e passage) */
const concurrents = [m(1, '01', 0, 10), m(2, '05', 10, 20, 10), m(3, '02', 10, 17, 3), m(3, '07', 17, 10, 7), m(3, '05', 10, 20, 10), m(4, '12', 10, 18, 2)];
ok('Deux deconditionnements concurrents (le 02 de la seconde 3 lie au 05 de la seconde 2, le 12 au 05 de la seconde 3) : aucune rupture', ruptures(concurrents).length === 0, JSON.stringify(ruptures(concurrents)));
ok('Les memes, lus dans l\'ordre inverse : aucune rupture', ruptures(concurrents.slice().reverse()).length === 0);
/* reprise apres une seconde impossible : compte exact dans chaque ordre, attendus affiches dans un ordre stable
   (temoin Codex du 07/12, 7e passage : la suite part de 1, de 11 ou de 42) */
for (const [suite, attendu] of [[1, 1], [11, 1], [42, 2]]) {
  const dj = [m(1, '01', 0, 1), m(1, '01', 10, 11), m(2, '01', suite, suite + 1)];
  const r1 = ruptures(dj), r2 = ruptures(dj.slice().reverse());
  ok('Seconde sans ordre possible (0 > 1 et 10 > 11) puis ' + suite + ' > ' + (suite + 1) + ' : ' + attendu + ' rupture(s) dans les deux ordres, memes attendus affiches',
    r1.length === attendu && r2.length === attendu && JSON.stringify(r1) === JSON.stringify(r2), JSON.stringify(r1) + ' / ' + JSON.stringify(r2));
}

/* temoin Codex du 07/12 (7e passage) : le couple concurrent suivi de 13 couples isoles (une ouverture de 10 puis une
   vente de 3 une seconde apres, toutes les 5 s) : la recherche bornee a 5 000 essais rendait une rupture */
const isoles = (n) => { const r = []; let s = 18; for (let i = 0; i < n; i++) { const t = 10 + 5 * i; r.push(m(t, '05', s, s + 10, 10), m(t + 1, '12', s, s + 7, 3)); s += 7; } return r; };
for (const n of [12, 13, 40]) {
  const jeu = concurrents.concat(isoles(n));
  ok('Couple concurrent puis ' + n + ' couples isoles : aucune rupture, dans les deux ordres', ruptures(jeu).length === 0 && ruptures(jeu.slice().reverse()).length === 0,
    ruptures(jeu).length + ' / ' + ruptures(jeu.slice().reverse()).length);
}

/* temoin Codex du 07/12 (8e passage) : groupes disputes successifs (dans chacun, deux 05 et deux ventes qui peuvent
   prendre l'un ou l'autre), toutes les 5 s : la recherche globale epuisait ses 100 000 essais (9 fausses ruptures) */
const groupes = (n) => {
  const r = [m(0, '01', 0, 10)];
  for (let i = 0; i < n; i++) {
    const t = 2 + i * 5, s = 10 + 8 * i;
    r.push(m(t, '05', s, s + 10, 10), m(t + 1, '02', s, s + 7, 3), m(t + 1, '07', s + 7, s, 7), m(t + 1, '05', s, s + 10, 10), m(t + 2, '12', s, s + 8, 2));
  }
  return r;
};
for (const n of [9, 30]) {
  const g = groupes(n);
  ok(n + ' groupes disputes successifs : aucune rupture, dans les deux ordres', ruptures(g).length === 0 && ruptures(g.slice().reverse()).length === 0, ruptures(g).length + ' / ' + ruptures(g.slice().reverse()).length);
  const faux = g.map((x, j) => (j === g.length - 1 ? { ...x, debut: x.debut + 1000, fin: x.fin + 1000 } : x));
  ok(n + ' groupes disputes, derniere vente faussee : rupture vue', ruptures(faux).length >= 1);
}

/* temoin Codex du 07/12 (9e passage) : dix couples concurrents dans la seconde centrale (dix 05 identiques 10 > 30,
   dix ventes 10 > 10 de 20) : la recherche epuisait sa borne sur une chaine valide */
for (const n of [6, 10, 25]) {
  const cyc = [];
  for (let i = 0; i < n; i++) { cyc.push(m(3, '05', 10, 30, 20), m(3, '12', 10, 10, 20)); }
  const jeu = [m(1, '01', 0, 10), m(2, '05', 10, 20, 10), m(3, '02', 10, 17, 3), m(3, '07', 17, 10, 7), m(3, '05', 10, 20, 10)].concat(cyc, [m(4, '12', 10, 18, 2)]);
  ok(n + ' couples concurrents identiques dans une seconde : aucune rupture, dans les deux ordres', ruptures(jeu).length === 0 && ruptures(jeu.slice().reverse()).length === 0,
    JSON.stringify(ruptures(jeu)).slice(0, 200));
}

/* recherche epuisee : le couple concurrent demande une recherche ; avec une borne de 0 essai (option des tests), la
   rupture du rapprochement au plus proche est rendue et marquee « epuisee » (non demontree) ; sans borne, aucune */
const rBorne = ruptures(concurrents, { maxEssais: 0 });
ok('Recherche epuisee (borne 0) : rupture rendue et marquee « epuisee »', rBorne.length >= 1 && rBorne.every((r) => r.epuisee === true), JSON.stringify(rBorne).slice(0, 200));
ok('Rupture demontree (sans recherche) : non marquee « epuisee »', ruptures(saut).length === 1 && ruptures(saut).every((r) => !r.epuisee));
/* douze couples identiques dans une seconde et un depart a 10 : 10 > 20 > 17 puis 10 : impossible ; la recherche
   (symetries eliminees) se termine et la rupture est demontree, non marquee */
const enorme = [m(1, '01', 0, 10)];
for (let i = 0; i < 12; i++) { enorme.push(m(2, '05', 10, 20, 10), m(2, '02', 10, 17, 3)); }
const rEnorme = ruptures(enorme);
ok('Douze couples identiques sans chaine possible : rupture demontree, non marquee « epuisee »', rEnorme.length >= 1 && rEnorme.every((r) => !r.epuisee), JSON.stringify(rEnorme).slice(0, 200));

/* completude de la recherche d'appariement : 3 000 petits jeux tires au hasard (05 et ventes compatibles sur 1 a 3
   secondes, souvent identiques) ; la regle ne voit aucune rupture si et seulement si un appariement (un 05 par vente au
   plus, a 1 s au plus) donne une chaine continue, cherche ici en essayant tous les appariements */
function existeAppariement(ms) {
  const ventes = ms.filter((x) => x.type === '02' || x.type === '12');
  const les05 = ms.filter((x) => x.type === '05');
  const pris = new Set();
  const choix = new Map();
  const essai = (i) => {
    if (i === ventes.length) {
      const liste = ms.map((x) => {
        const d = choix.get(x);
        return d ? { ...x, type: '01', debut: x.debut + (d.fin - d.debut), t: d.t > x.t ? d.t : x.t } : { ...x, type: '01' };
      });
      return ruptures(liste).length === 0;
    }
    const v = ventes[i];
    for (const d of les05) {
      if (pris.has(d) || d.debut !== v.debut || v.fin !== v.debut + (d.fin - d.debut) - Math.abs(v.q) || Math.abs(Number(d.t) - Number(v.t)) > 1) { continue; }
      pris.add(d); choix.set(v, d);
      if (essai(i + 1)) { return true; }
      pris.delete(d); choix.delete(v);
    }
    return essai(i + 1);
  };
  return essai(0);
}
let ecartsAppariement = 0, avecSolution = 0;
const exApp = [];
for (let k = 0; k < 3000; k++) {
  const ms = [m(0, '01', 0, 10)];
  if (k % 2) {
    /* jeu construit valide : couples (05 a t, vente a t ou t + 1, retour a 10 a la seconde de la vente), souvent dans
       les memes secondes, puis parfois un mouvement fausse */
    for (let i = entre(1, 4); i > 0; i--) {
      const t = entre(1, 3), tv = t + (alea() < 0.4 ? 1 : 0), n = [10, 20][entre(0, 1)], q = [2, 3][entre(0, 1)];
      ms.push(m(t, '05', 10, 10 + n, n), m(tv, alea() < 0.7 ? '02' : '12', 10, 10 + n - q, q), m(tv, '07', 10 + n - q, 10, n - q));
    }
    if (alea() < 0.3) { const j = entre(1, ms.length - 1); ms[j] = { ...ms[j], fin: ms[j].fin + 1 }; }
  } else for (let i = entre(2, 7); i > 0; i--) {
    const t = entre(1, 3);
    const r = alea();
    if (r < 0.35) { ms.push(m(t, '05', 10, 10 + [10, 20][entre(0, 1)], 0)); } else if (r < 0.8) {
      const n = [10, 20][entre(0, 1)], q = [2, 3][entre(0, 1)];
      ms.push(m(t, alea() < 0.7 ? '02' : '12', 10, 10 + n - q, q));
    } else { const a = [10, 17, 18, 20, 27, 28, 30][entre(0, 6)], b = [10, 17, 18, 20, 27, 28, 30][entre(0, 6)]; ms.push(m(t, a > b ? '07' : '08', a, b, Math.abs(a - b))); }
  }
  ms.forEach((x) => { if (x.type === '05') { x.q = x.fin - x.debut; } });
  const attendu = existeAppariement(ms);
  if (attendu) { avecSolution++; }
  const vu = ruptures(ms.slice().sort(() => alea() - 0.5)).length === 0;
  if (vu !== attendu) { ecartsAppariement++; if (exApp.length < 2) { exApp.push(JSON.stringify({ attendu, vu, ms: ms.map((x) => x.t.slice(-1) + ':' + x.type + ' ' + x.debut + '>' + x.fin) })); } }
}
ok('3 000 jeux d\'appariement tires au hasard (' + avecSolution + ' avec une chaine possible) : verdict de la regle = essai de tous les appariements', ecartsAppariement === 0, ecartsAppariement + ' ; ' + exApp.join(' | '));

/* deconditionnements automatiques tires au hasard (05 puis vente a 0 ou 1 s, debut de la vente releve avant
   l'ouverture), meles a des mouvements ordinaires et lus dans un ordre melange : aucune fausse rupture ; un debut
   fausse de 1000 : rupture vue */
let decFaux = 0, decManques = 0, nbDec = 0;
const exDec = [];
for (let k = 0; k < 2000; k++) {
  const ms = [];
  let stock = entre(0, 10), t = 0;
  for (let i = entre(3, 12); i > 0; i--) {
    if (alea() < 0.5) { t++; }
    if (alea() < 0.3) {
      const n = entre(5, 20), q = entre(1, 4);
      ms.push({ f: 'K' + k, e: '1', t: String(t).padStart(6, '0'), type: '05', q: n, debut: stock, fin: stock + n, id: ++id });
      if (alea() < 0.3) { t++; }
      ms.push({ f: 'K' + k, e: '1', t: String(t).padStart(6, '0'), type: alea() < 0.8 ? '02' : '12', q, debut: stock, fin: stock + n - q, id: ++id });
      stock += n - q; nbDec++;
    } else {
      const [type, s] = TYPES[entre(0, TYPES.length - 1)];
      const q = s < 0 ? Math.min(stock, entre(1, 5)) : entre(1, 5);
      ms.push({ f: 'K' + k, e: '1', t: String(t).padStart(6, '0'), type, q, debut: stock, fin: stock + s * q, id: ++id });
      stock += s * q;
    }
  }
  if (ruptures(ms.slice().sort(() => alea() - 0.5)).length) { decFaux++; if (exDec.length < 2) { exDec.push(JSON.stringify(ms.map((x) => x.t.slice(-2) + ':' + x.type + ' ' + x.debut + '>' + x.fin))); } }
  if (ms.length > 1) {
    const i = entre(1, ms.length - 1);
    const fausse = ms.map((x, j) => (j >= i ? { ...x, debut: x.debut + 1000, fin: x.fin + 1000 } : x));
    if (!ruptures(fausse.slice().sort(() => alea() - 0.5)).length) { decManques++; }
  }
}
ok('2 000 chaines avec ' + nbDec + ' deconditionnements automatiques (0 ou 1 s), ordre melange : aucune fausse rupture', decFaux === 0, decFaux + ' ; ' + exDec.join(' | '));
ok('Les memes avec un debut fausse : la rupture est toujours vue', decManques === 0, decManques);

/* exactitude : sur 5 000 secondes de 1 a 7 pas tires au hasard (niveaux 0 a 4, continus ou non, depart impose ou
   libre), les fins possibles de la regle = celles de la recherche exhaustive de tous les ordres */
function exhaustif(pas, departs) {
  const fins = new Set();
  const pris = new Array(pas.length).fill(false);
  const aller = (cour, n) => {
    if (n === pas.length) { fins.add(cour); return; }
    for (let i = 0; i < pas.length; i++) {
      if (!pris[i] && (cour === null || pas[i].debut === cour)) { pris[i] = true; aller(pas[i].fin, n + 1); pris[i] = false; }
    }
  };
  departs.forEach((d) => aller(d, 0));
  return fins;
}
let differents = 0;
const exDiff = [];
for (let k = 0; k < 5000; k++) {
  const pas = [];
  for (let i = entre(1, 7); i > 0; i--) { pas.push({ debut: entre(0, 4), fin: entre(0, 4) }); }
  const departs = alea() < 0.3 ? [null] : [entre(0, 4), entre(0, 4)];
  const a = [...ordres(pas, departs)].sort().join(',');
  const b = [...exhaustif(pas, departs)].sort().join(',');
  if (a !== b) { differents++; if (exDiff.length < 2) { exDiff.push(JSON.stringify({ pas, departs, regle: a, exhaustif: b })); } }
}
ok('5 000 secondes tirees au hasard : fins possibles de la regle = recherche exhaustive', differents === 0, differents + ' ; ' + exDiff.join(' | '));

const ko = res.filter((x) => !x).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
