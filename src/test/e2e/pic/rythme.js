/* ESSAI DE PIC : ARRIVEES DES CLIENTS, TIREES DU PROFIL D'AFFLUENCE DE FERKE (fonctions pures, graine fixe).
 *
 * Deux formes :
 *  - « pic » (version courte, validateur) : REPRISE secondes d'ecran au repos (reprise apres inactivite), puis tous les
 *    clients arrivent en rafale, plus vite que les caisses ne servent : file au comptoir, ventes enchainees sans temps mort ;
 *  - « journee » (campagne de nuit) : la journee moyenne la plus chargee du profil (jour de la semaine au plus fort total),
 *    heure par heure, ramenee a VENTES ventes et acceleree ACCELERATION fois. Dans chaque heure les clients arrivent au
 *    hasard (attente exponentielle) : les heures de pointe saturent les caisses, les heures creuses laissent l'ecran au
 *    repos ; au milieu du plus long creux, une pause sans aucun client de la duree du creux median de l'officine.
 * Chaque client porte un scenario de vente (comptant, assurance a deux organismes, ticket monnaie, avoir) et ses lignes
 * (1 a 4, quantites 1 a 3) ; certains demandent le retrait d'une ligne, d'autres l'annulation de la vente une fois
 * encaissee (par l'ecran des ventes terminees). Les terminaux mobiles ont leur propre suite d'arrivees, au meme rythme.
 */

/* generateur pseudo-aleatoire a graine (mulberry32) */
function hasard(graine) {
  let a = graine >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const exponentielle = (r, moyenne) => -Math.log(1 - r()) * moyenne;

/* parts de chaque scenario de vente (somme 1) : part reelle de l'assurance dans les copies d'officine 15 a 30 % */
const MELANGE = { comptant: 0.6, assurance: 0.2, ticketMonnaie: 0.12, avoir: 0.08 };
const PART_RETRAIT = 0.12;   // ventes au comptant ou la caissiere retire une ligne avant d'encaisser
const PART_ANNULATION = 0.05; // ventes annulees apres encaissement (ecran des ventes terminees)

/* repartition entiere d'un total selon des poids (plus forts restes) : la somme vaut exactement le total */
function repartir(total, poids) {
  const s = poids.reduce((a, b) => a + b, 0);
  if (!s) { return poids.map(() => 0); }
  const brut = poids.map((p) => total * p / s);
  const parts = brut.map(Math.floor);
  let reste = total - parts.reduce((a, b) => a + b, 0);
  brut.map((b, i) => [b - Math.floor(b), i]).sort((x, y) => y[0] - x[0] || x[1] - y[1]).forEach(([, i]) => { if (reste > 0) { parts[i]++; reste--; } });
  return parts;
}

/* journee la plus chargee du profil : heures ouvertes (moyenne >= 1) et poids de chaque heure */
function journeeType(profil) {
  const jours = {};
  profil.parHeure.forEach((c) => { (jours[c.jour] = jours[c.jour] || []).push(c); });
  const total = (j) => jours[j].reduce((s, c) => s + c.moyenne, 0);
  const jour = Object.keys(jours).sort((a, b) => total(b) - total(a) || a - b)[0];
  const heures = jours[jour].filter((c) => c.moyenne >= 1).sort((a, b) => a.heure - b.heure);
  return { jour: Number(jour), heures: heures.map((c) => c.heure), poids: heures.map((c) => c.moyenne) };
}

function scenario(r, numero) {
  const x = r();
  let cumul = 0, type = 'comptant';
  for (const [k, v] of Object.entries(MELANGE)) { cumul += v; if (x < cumul) { type = k; break; } }
  const nLignes = type === 'avoir' ? 1 : 1 + Math.floor(r() * 4);
  const lignes = Array.from({ length: nLignes }, () => ({ rang: Math.floor(r() * 1e6), qte: 1 + Math.floor(r() * 3) }));
  return {
    numero, type, lignes,
    retrait: type === 'comptant' && nLignes > 1 && r() < PART_RETRAIT / 0.6,
    annuler: type !== 'avoir' && r() < PART_ANNULATION,
  };
}

/* arrivees des clients d'une suite : [{ t (ms depuis le debut), numero, type, lignes, retrait, annuler, heure }] */
function arrivees(profil, o) {
  const r = hasard(o.graine || 1312);
  const forme = o.forme || 'pic';
  const total = o.ventes;
  const res = [];
  if (forme === 'pic') {
    /* rafale : un client toutes les ~ECART ms en moyenne, bien plus vite que 6 caisses ne servent (une vente ~15-25 s) */
    let t = (o.reprise || 0) * 1000;
    for (let i = 0; i < total; i++) { t += exponentielle(r, o.ecartMs || 800); res.push(Object.assign({ t: Math.round(t), heure: null }, scenario(r, i + 1))); }
    return res;
  }
  const j = journeeType(profil);
  const parts = repartir(total, j.poids);
  const dureeHeure = 3600000 / (o.acceleration || 1);
  /* creux : heure ouverte la plus faible entre 12 h et 16 h (sinon la plus faible de la journee) */
  const candidates = j.heures.map((h, i) => [h, i]).filter(([h]) => h >= 12 && h <= 16);
  const iCreux = (candidates.length ? candidates : j.heures.map((h, i) => [h, i])).sort((a, b) => parts[a[1]] - parts[b[1]] || a[0] - b[0])[0][1];
  const pauseMs = Math.min(dureeHeure * 0.8, (profil.creuxMinutes ? profil.creuxMinutes.mediane : 9) * 60000 / (o.acceleration || 1));
  let numero = 0;
  j.heures.forEach((h, i) => {
    const debut = i * dureeHeure;
    const n = parts[i];
    /* instants tires uniformement dans l'heure (processus de Poisson a n arrivees), hors de la pause du creux */
    const libre = i === iCreux ? dureeHeure - pauseMs : dureeHeure;
    const instants = Array.from({ length: n }, () => r() * libre).sort((a, b) => a - b)
      .map((x) => (i === iCreux && x >= libre / 2 ? x + pauseMs : x));
    instants.forEach((x) => { numero++; res.push(Object.assign({ t: Math.round(debut + x), heure: h }, scenario(r, numero))); });
  });
  return res;
}

/* resume d'une suite d'arrivees, pour le compte rendu et le test de coherence */
function resume(suite) {
  const parType = {};
  suite.forEach((c) => { parType[c.type] = (parType[c.type] || 0) + 1; });
  return { clients: suite.length, parType, retraits: suite.filter((c) => c.retrait).length, annulations: suite.filter((c) => c.annuler).length,
    quantitesSup1: suite.reduce((s, c) => s + c.lignes.filter((l) => l.qte > 1).length, 0), lignes: suite.reduce((s, c) => s + c.lignes.length, 0),
    dureeMs: suite.length ? suite[suite.length - 1].t : 0 };
}

module.exports = { hasard, repartir, journeeType, arrivees, resume, MELANGE };
