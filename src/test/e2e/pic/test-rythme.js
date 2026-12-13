/* ESSAI DE PIC : TEST DE COHERENCE DU RYTHME (sans serveur ni base). Graine fixe, 2 000 tirages.
 *  - repartir : somme exacte, aucune part negative, chaque part a moins d'une unite de sa part exacte ;
 *  - arrivees : exactement VENTES clients, instants croissants, numeros 1..N ; meme graine = meme suite ;
 *  - journee : chaque heure recoit sa part du profil (a une unite pres), aucune arrivee pendant la pause du creux,
 *    duree totale = heures ouvertes / acceleration ;
 *  - pic : aucune arrivee pendant la reprise, puis rafale (ecart moyen proche de ecartMs) ;
 *  - melange : sur 20 000 clients, chaque scenario a sa part a 2 points pres ; quantites 1 a 3 ; 1 a 4 lignes ; un avoir
 *    a une seule ligne ; aucun avoir annule ; retrait seulement au comptant avec au moins deux lignes.
 * Lancement : node src/test/e2e/pic/test-rythme.js
 */
const R = require('./rythme');
const profil = require('./profil-ferke.json');

const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); };

const r = R.hasard(42);
let erreursRepartir = 0;
for (let k = 0; k < 2000; k++) {
  const n = 1 + Math.floor(r() * 30), total = Math.floor(r() * 5000);
  const poids = Array.from({ length: n }, () => (r() < 0.1 ? 0 : r() * 100));
  const parts = R.repartir(total, poids);
  const s = poids.reduce((a, b) => a + b, 0);
  const bon = s === 0 ? parts.every((x) => x === 0)
    : parts.reduce((a, b) => a + b, 0) === total && parts.every((x, i) => x >= 0 && Math.abs(x - total * poids[i] / s) < 1);
  if (!bon) { erreursRepartir++; }
}
ok('repartir : somme exacte et parts a moins d\'une unite (2 000 tirages)', erreursRepartir === 0, erreursRepartir);

let erreursSuite = 0;
for (let k = 0; k < 300; k++) {
  const ventes = 1 + Math.floor(r() * 1500), acceleration = 1 + Math.floor(r() * 6), forme = r() < 0.5 ? 'pic' : 'journee';
  const s = R.arrivees(profil, { forme, ventes, acceleration, graine: k, reprise: 30, ecartMs: 800 });
  if (s.length !== ventes || s.some((c, i) => c.numero !== i + 1 || (i && c.t < s[i - 1].t))) { erreursSuite++; }
}
ok('arrivees : VENTES clients, instants croissants, numeros 1..N (300 suites)', erreursSuite === 0, erreursSuite);
ok('meme graine, meme suite', JSON.stringify(R.arrivees(profil, { forme: 'journee', ventes: 500, acceleration: 3, graine: 7 }))
  === JSON.stringify(R.arrivees(profil, { forme: 'journee', ventes: 500, acceleration: 3, graine: 7 })));

/* journee de 1 200 ventes, acceleree 2 fois */
const j = R.journeeType(profil);
const parts = R.repartir(1200, j.poids);
const journee = R.arrivees(profil, { forme: 'journee', ventes: 1200, acceleration: 2, graine: 1312 });
const dureeHeure = 1800000;
const parHeure = j.heures.map((h) => journee.filter((c) => c.heure === h).length);
ok('journee : chaque heure recoit sa part du profil (' + j.heures[0] + ' h a ' + j.heures[j.heures.length - 1] + ' h)',
  parHeure.every((n, i) => n === parts[i]), parHeure.join(','));
ok('journee : instants dans leur heure', journee.every((c) => { const i = j.heures.indexOf(c.heure); return c.t >= i * dureeHeure && c.t < (i + 1) * dureeHeure; }));
const pause = (profil.creuxMinutes.mediane * 60000) / 2;
const ecarts = journee.slice(1).map((c, i) => c.t - journee[i].t);
ok('journee : une pause sans client d\'au moins le creux median (' + profil.creuxMinutes.mediane + ' min / 2)', Math.max(...ecarts) >= pause, Math.max(...ecarts));
/* la journee garde la forme de l'officine : pointes et creux (la saturation des caisses est le role de la forme « pic ») */
const ouvertes = parts.filter((n, i) => j.heures[i] >= 8 && j.heures[i] <= 20);
ok('journee : heure de pointe au moins 1,8 fois l\'heure la plus creuse de la journee (8 h - 20 h)',
  Math.max(...ouvertes) >= 1.8 * Math.min(...ouvertes), Math.max(...ouvertes) + ' / ' + Math.min(...ouvertes));

const pic = R.arrivees(profil, { forme: 'pic', ventes: 200, reprise: 120, ecartMs: 800, graine: 1 });
ok('pic : aucune arrivee pendant la reprise de 120 s', pic[0].t >= 120000, pic[0].t);
const ecartMoyen = (pic[pic.length - 1].t - pic[0].t) / (pic.length - 1);
ok('pic : rafale, ecart moyen proche de 800 ms', ecartMoyen > 600 && ecartMoyen < 1000, Math.round(ecartMoyen));

const grand = R.arrivees(profil, { forme: 'pic', ventes: 20000, graine: 99 });
const sm = R.resume(grand);
ok('melange : chaque scenario a sa part a 2 points pres', Object.entries(R.MELANGE).every(([k, v]) => Math.abs((sm.parType[k] || 0) / 20000 - v) < 0.02), JSON.stringify(sm.parType));
ok('lignes 1 a 4, quantites 1 a 3, plus d\'un tiers des lignes en quantite > 1',
  grand.every((c) => c.lignes.length >= 1 && c.lignes.length <= 4 && c.lignes.every((l) => l.qte >= 1 && l.qte <= 3)) && sm.quantitesSup1 / sm.lignes > 0.33, sm.quantitesSup1 + '/' + sm.lignes);
ok('avoir : une seule ligne, jamais annule ; retrait seulement au comptant avec deux lignes ou plus',
  grand.every((c) => (c.type !== 'avoir' || (c.lignes.length === 1 && !c.annuler)) && (!c.retrait || (c.type === 'comptant' && c.lignes.length > 1))));
ok('annulations et retraits presents (environ 5 % et 7 %)', sm.annulations / 20000 > 0.03 && sm.annulations / 20000 < 0.07 && sm.retraits / 20000 > 0.04, sm.annulations + ' / ' + sm.retraits);

const ko = res.filter((x) => !x).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' echec(s)' : ' OK'));
process.exitCode = ko ? 1 : 0;
