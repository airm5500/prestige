/* PLAN DU 03/12, POINT 9c : TEST DE COHERENCE DU MONTANT TTC DE LA CREATION DU BL (sans navigateur ni base).
 *
 * Le champ bleu « Montant TTC » de la creation du BL est calcule par testextjs.view.commandemanagement.cmde_passees
 * .MontantBl a partir du HT et de la TVA saisis ; le serveur enregistre int_HTTC = int_MHT + int_TVA.
 * 20 000 bons tires au hasard (graine fixe) : 1 a 25 lignes, quantites 0 a 60 (souvent > 1), prix d'achat 1 a
 * 90 000, TVA 0, 9 ou 18 %, remise 0, 5, 10 ou 12,5 %, montants entiers ou a centimes, saisis avec point, virgule,
 * espaces. Regles :
 *   TTC = HT + TVA, au centime, sans erreur de virgule flottante ;
 *   TTC jamais negatif, TTC >= HT et TTC >= TVA ;
 *   le texte affiche se relit en le meme montant ; separateur de milliers et centimes justes ;
 *   le TTC = somme des TTC de ligne (HT ligne + TVA ligne), quel que soit l'ordre des lignes ;
 *   cas limites : vide = 0, zero, montant illisible (« 12.5.3 », « - », « abc ») -> rappel, jamais un faux montant.
 * Lancement : node src/test/e2e/commande/test-coherence-ttc-bl-0312.js
 */
const path = require('path');
const fs = require('fs');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }

/* chargement de la vraie classe de l'ecran, avec un Ext.define minimal */
const fichier = path.join(__dirname, '../../../main/webapp/general/app/view/commandemanagement/cmde_passees/MontantBl.js');
let M = null;
if (fs.existsSync(fichier)) {
  global.Ext = { define: (nom, corps) => { M = corps; } };
  require(fichier);
}
ok('La classe MontantBl de l\'écran existe et se charge', !!M, fichier);
if (!M) { process.exit(1); }

/* generateur a graine fixe (mulberry32) */
function graine(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const alea = graine(20261203);
const entre = (a, b) => a + Math.floor(alea() * (b - a + 1));
const choix = (l) => l[Math.floor(alea() * l.length)];

/* centimes -> texte saisi par l'utilisateur, sous plusieurs formes */
function saisie(c) {
  const e = Math.floor(c / 100), r = c % 100;
  const forme = entre(0, 4);
  if (r === 0 && forme < 3) { return forme === 0 ? String(e) : (forme === 1 ? e + '.' : e + '.00'); }
  const dec = (r < 10 ? '0' : '') + r;
  if (forme === 3) { return e + ',' + dec; }
  if (forme === 4) { return String(e).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + '.' + dec; }
  return e + '.' + dec;
}
const relire = (t) => { const m = /^([\d ]+)(?:,(\d\d))? F CFA$/.exec(t); return m ? Number(m[1].replace(/ /g, '')) * 100 + Number(m[2] || 0) : null; };

let ecarts = 0, negatifs = 0, bornes = 0, relus = 0, ordre = 0, lignesTotal = 0, qteSup1 = 0, tvas = { 0: 0, 9: 0, 18: 0 }, remises = 0, aCentimes = 0;
let premier = null;
const N = 20000;
for (let i = 0; i < N; i++) {
  const n = entre(1, 25), lignes = [];
  for (let j = 0; j < n; j++) {
    const q = choix([0, 1, 2, 3, 5, 12, entre(1, 60)]), paf = entre(1, 90000), taux = choix([0, 9, 18]), remise = choix([0, 0, 5, 10, 12.5]);
    const centimes = alea() < 0.3;
    /* HT de ligne en centimes : arrondi au franc, sauf bons a centimes */
    let ht = q * paf * 100 * (1 - remise / 100);
    ht = centimes ? Math.round(ht) : Math.round(ht / 100) * 100;
    const tva = centimes ? Math.round(ht * taux / 100) : Math.round(ht * taux / 10000) * 100;
    lignes.push({ ht, tva });
    lignesTotal++; if (q > 1) { qteSup1++; } tvas[taux]++; if (remise) { remises++; } if (centimes) { aCentimes++; }
  }
  const HT = lignes.reduce((s, l) => s + l.ht, 0), TVA = lignes.reduce((s, l) => s + l.tva, 0);
  const tHt = saisie(HT), tTva = saisie(TVA);
  const ttc = M.ttcCentimes(tHt, tTva);
  const attendu = lignes.reduce((s, l) => s + l.ht + l.tva, 0);
  if (ttc !== HT + TVA || ttc !== attendu) { ecarts++; if (!premier) { premier = [tHt, tTva, ttc, HT + TVA]; } }
  if (ttc < 0) { negatifs++; }
  if (!(ttc >= M.centimes(tHt) && ttc >= M.centimes(tTva))) { bornes++; }
  if (relire(M.libelle(tHt, tTva)) !== ttc) { relus++; if (!premier) { premier = [tHt, tTva, M.libelle(tHt, tTva)]; } }
  /* meme bon, lignes melangees : meme TTC */
  const melange = lignes.slice().sort(() => alea() - 0.5);
  if (M.ttcCentimes(saisie(melange.reduce((s, l) => s + l.ht, 0)), saisie(melange.reduce((s, l) => s + l.tva, 0))) !== ttc) { ordre++; }
}
ok(`TTC = HT + TVA au centime sur ${N} bons (${lignesTotal} lignes)`, ecarts === 0, ecarts + ' écart(s) ' + JSON.stringify(premier));
ok('TTC = somme des TTC de ligne, quel que soit l\'ordre des lignes', ordre === 0, ordre);
ok('TTC jamais négatif', negatifs === 0, negatifs);
ok('TTC >= HT et TTC >= TVA', bornes === 0, bornes);
ok('Le texte affiché se relit en le même montant (milliers, centimes)', relus === 0, relus);
ok('Jeu varié : quantités > 1, TVA 0, 9 et 18, remises, bons à centimes', qteSup1 > 1000 && tvas[0] > 1000 && tvas[9] > 1000 && tvas[18] > 1000 && remises > 1000 && aCentimes > 1000,
  JSON.stringify({ qteSup1, tvas, remises, aCentimes }));

/* cas limites */
const cas = [
  ['', '', 0, '0 F CFA'], ['0', '0', 0, '0 F CFA'], ['1000', '', 100000, '1 000 F CFA'], ['', '180', 18000, '180 F CFA'],
  ['0.1', '0.2', 30, '0,30 F CFA'], ['1234567', '222222', 145678900, '1 456 789 F CFA'], ['100,5', '18,09', 11859, '118,59 F CFA'],
  ['99.999', '0', 10000, '100 F CFA'], ['1 000', '90', 109000, '1 090 F CFA'], ['15000', '2700', 1770000, '17 700 F CFA'],
  ['12.5.3', '0', null, 'Montant HT ou TVA invalide'], ['-', '5', null, 'Montant HT ou TVA invalide'], ['100', 'abc', null, 'Montant HT ou TVA invalide'],
  [null, undefined, 0, '0 F CFA'], [2500, 450, 295000, '2 950 F CFA']
];
const fautes = cas.filter(([h, t, c, l]) => M.ttcCentimes(h, t) !== c || M.libelle(h, t) !== l)
  .map(([h, t, c, l]) => `${h}+${t}: ${M.ttcCentimes(h, t)} « ${M.libelle(h, t)} » au lieu de ${c} « ${l} »`);
ok('Cas limites : vide, zéro, 0,1 + 0,2, virgule, espaces, plus de 2 décimales, montants illisibles', fautes.length === 0, fautes.join(' | '));

const echecs = res.filter((x) => !x).length;
console.log(`\n${res.length - echecs}/${res.length} contrôles réussis`);
process.exit(echecs ? 1 : 0);
