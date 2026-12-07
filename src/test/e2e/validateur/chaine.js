/* VALIDATEUR DE PRODUCTION : CHAINE DES MOUVEMENTS D'UN ARTICLE (fonction pure, verifiee par test-chaine.js).
 *
 * Pour un article et un emplacement, le stock de debut de chaque mouvement doit etre le stock de fin du precedent.
 * createdAt est a la seconde : l'ordre des mouvements d'une meme seconde n'est pas connu. La regle cherche donc, seconde
 * par seconde, un ordre des mouvements de la seconde qui forme une chaine continue, partant d'une des fins possibles de
 * la seconde precedente. Aucun ordre possible = rupture (retour Codex du 07/12 : la regle SQL precedente acceptait deux
 * mouvements 10 -> 11 et 10 -> 12 de la meme seconde, et ne jugeait pas la premiere seconde).
 *
 * Exception documentee (invariants-base.js) : une vente (02 ou 12) avec deconditionnement automatique ecrit dans la meme
 * seconde (ou a une seconde d'ecart) un 05 (debut d -> d + n) et un 02 dont le debut est releve AVANT l'ouverture
 * (debut d, fin d + n - q) : la vente est jugee depuis d + n (voir pasFusionnes).
 *
 * Entree : mouvements { f (article), e (emplacement), t (seconde), type, q (quantite), debut, fin, id }, dans n'importe
 * quel ordre.
 * Sortie : liste des ruptures { f, e, t, attendu (fins possibles), mouvements }.
 */
/* ecart admis entre le 05 et le 02/12 d'un deconditionnement automatique : ecart reel mesure le 07/12 sur capitale et
   capitale_propre, 0 s (883 fois) ou 1 s (7 fois), jamais plus (retour Codex : a 3 s, un 05 independant masquait une
   rupture) */
const FENETRE_DECOND = 1;

function ordres(pas, departs) {
  /* fins possibles d'une chaine qui utilise tous les pas une fois, en partant d'un des departs (null = depart libre).
     Chaque pas est un arc debut -> fin entre niveaux de stock : une chaine qui les prend tous est un chemin eulerien.
     Il existe si les arcs se tiennent (un seul morceau) et si chaque niveau a autant d'entrees que de sorties, sauf
     au plus un depart (une sortie de plus) et une arrivee (une entree de plus). Decision exacte, quel que soit le
     nombre de pas et leur ordre de lecture (retour Codex du 07/12 : la recherche gloutonne au-dela de 9 pas dependait
     de l'ordre des lignes). */
  if (!pas.length) { return new Set(departs); }
  const ecart = new Map();
  const parent = new Map();
  const racine = (x) => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
  for (const p of pas) {
    for (const n of [p.debut, p.fin]) { if (!parent.has(n)) { parent.set(n, n); ecart.set(n, 0); } }
    ecart.set(p.debut, ecart.get(p.debut) + 1);
    ecart.set(p.fin, ecart.get(p.fin) - 1);
    parent.set(racine(p.debut), racine(p.fin));
  }
  const fins = new Set();
  const morceaux = new Set([...parent.keys()].map(racine));
  if (morceaux.size !== 1) { return fins; }
  const plus = [...ecart].filter(([, v]) => v !== 0);
  const debutFin = new Map();
  if (!plus.length) {
    /* boucle : on finit ou l'on a commence */
    for (const n of ecart.keys()) { debutFin.set(n, n); }
  } else if (plus.length === 2) {
    const d = plus.find(([, v]) => v === 1);
    const a = plus.find(([, v]) => v === -1);
    if (d && a) { debutFin.set(d[0], a[0]); }
  }
  for (const d of departs) {
    if (d === null) { for (const f of debutFin.values()) { fins.add(f); } } else if (debutFin.has(d)) { fins.add(debutFin.get(d)); }
  }
  return fins;
}

function secondes(t) { return /^\d+$/.test(t) ? Number(t) : Date.parse(String(t).replace(' ', 'T') + 'Z') / 1000; }

/* un article et un emplacement : la vente (02/12) d'un deconditionnement automatique a son debut releve AVANT
   l'ouverture ; son vrai depart est la fin du 05 (debut + details ouverts). Le 05 reste un pas a sa seconde ; la vente
   devient un pas (debut + n) -> fin, a la plus tardive des deux secondes (le 05 est ecrit avant ou dans la meme seconde).
   Retour Codex du 07/12 (5e passage) : un pas fusionne place a la premiere seconde cassait les mouvements intercales ;
   l'appariement dependait de l'ordre de lecture a distance egale (ordre fixe ici : distance, seconde, identifiant). */
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const parId = (a, b) => cmp(a.t, b.t) || cmp(String(a.id), String(b.id));

/* ventes de l'article et, pour chacune, ses 05 compatibles dans la fenetre (du plus proche au plus lointain) */
function candidats(ms) {
  const les05 = ms.filter((x) => x.type === '05');
  const ventes = ms.filter((m) => m.type === '02' || m.type === '12').sort(parId);
  const cands = new Map();
  for (const v of ventes) {
    /* fin du 02 = debut + details ouverts (fin - debut du 05) - quantite vendue */
    const sv = secondes(v.t);
    cands.set(v, les05.filter((x) => x.debut === v.debut && v.fin === v.debut + (x.fin - x.debut) - Math.abs(v.q)
      && Math.abs(secondes(x.t) - sv) <= FENETRE_DECOND)
      .sort((a, b) => (Math.abs(secondes(a.t) - sv) - Math.abs(secondes(b.t) - sv)) || parId(a, b)));
  }
  return { ventes: ventes.filter((v) => cands.get(v).length), cands };
}

function pasAvec(ms, corrige) {
  return ms.map((m) => {
    const d = corrige.get(m);
    if (!d) { return { f: m.f, e: m.e, t: m.t, debut: m.debut, fin: m.fin, ids: [m.id], libelle: m.type + ' ' + m.debut + '>' + m.fin }; }
    const debut = m.debut + (d.fin - d.debut);
    return { f: m.f, e: m.e, t: d.t > m.t ? d.t : m.t, debut, fin: m.fin, ids: [m.id], libelle: m.type + ' ' + m.debut + '>' + m.fin + ' (apres ouverture du 05 : ' + debut + '>' + m.fin + ')' };
  });
}

/* chaine d'un article deja transforme en pas */
function rupturesDesPas(liste) {
  const res = [];
  const parSeconde = new Map();
  for (const p of liste) { if (!parSeconde.has(p.t)) { parSeconde.set(p.t, []); } parSeconde.get(p.t).push(p); }
  let possibles = [null];
  for (const t of [...parSeconde.keys()].sort()) {
    const pas = parSeconde.get(t);
    let fins = ordres(pas, possibles);
    if (!fins.size) {
      res.push({ f: pas[0].f, e: pas[0].e, t, attendu: possibles.filter((x) => x !== null).sort((a, b) => a - b), mouvements: pas.map((p) => p.libelle).sort() });
      /* on repart de ce que la seconde laisse si on la prend sans depart impose ; sinon de toutes les fins de ses pas
         (retour Codex du 07/12, 6e passage : la derniere fin lue rendait le compte dependant de l'ordre de lecture) */
      fins = ordres(pas, [null]);
      if (!fins.size) { fins = new Set(pas.map((p) => p.fin)); }
    }
    possibles = [...fins];
  }
  return res;
}

/* appariement des 05 aux ventes : d'abord le plus proche ; s'il laisse une rupture et que des 05 sont disputes,
   les autres appariements possibles (un 05 par vente au plus, ou aucun) sont essayes et le premier qui donne une
   chaine continue est retenu (retour Codex du 07/12, 6e passage : deux deconditionnements concurrents).
   Seules les ventes disputees (plusieurs 05 possibles, ou un 05 possible pour une autre vente) sont essayees ; une vente
   au 05 unique et non dispute le garde (retour Codex du 07/12, 7e passage : en essayant aussi les couples isoles, la
   borne d'essais etait atteinte des 13 couples isoles et une chaine valide etait rejetee). */
/* Retour Codex du 07/12 (8e passage) : des groupes disputes successifs faisaient exploser la recherche globale (borne
   atteinte, chaine valide rejetee). Les ventes disputees sont regroupees (05 partages ou periodes qui se chevauchent) et
   les groupes sont traites dans l'ordre du temps : les choix d'un groupe ne touchent que les pas a partir de son debut,
   donc un choix n'est garde que si la chaine reste continue jusqu'au groupe suivant (retour en arriere sinon). Une
   recherche epuisee rend ses ruptures marquees « epuisee » (rupture non demontree). */
const MAX_ESSAIS = 100000;
function rupturesArticle(ms, maxEssais) {
  const { ventes, cands } = candidats(ms);
  const glouton = new Map();
  const pris = new Set();
  for (const v of ventes) { const d = cands.get(v).find((x) => !pris.has(x)); if (d) { pris.add(d); glouton.set(v, d); } }
  const base = rupturesDesPas(pasAvec(ms, glouton));
  const usage = new Map();
  for (const v of ventes) { for (const d of cands.get(v)) { usage.set(d, (usage.get(d) || 0) + 1); } }
  const disputees = ventes.filter((v) => cands.get(v).length > 1 || cands.get(v).some((d) => usage.get(d) > 1));
  if (!base.length || !disputees.length) { return base; }
  /* groupes : periode [debut, fin] en secondes de chaque vente disputee et de ses 05 ; reunion si 05 partage ou si
     les periodes se chevauchent */
  const periode = (v) => { const ts = [v].concat(cands.get(v)).map((x) => secondes(x.t)); return [Math.min(...ts), Math.max(...ts)]; };
  const tries = disputees.map((v) => ({ v, p: periode(v) })).sort((a, b) => a.p[0] - b.p[0] || parId(a.v, b.v));
  const lots = [];
  for (const x of tries) {
    const dernier = lots[lots.length - 1];
    const partage = dernier && dernier.ventes.some((w) => cands.get(w).some((d) => cands.get(x.v).includes(d)));
    if (dernier && (x.p[0] <= dernier.fin || partage)) { dernier.ventes.push(x.v); dernier.fin = Math.max(dernier.fin, x.p[1]); } else { lots.push({ debut: x.p[0], fin: x.p[1], ventes: [x.v] }); }
  }
  const choix = new Map();
  const utilises = new Set();
  for (const v of ventes) { if (!disputees.includes(v)) { choix.set(v, cands.get(v)[0]); utilises.add(cands.get(v)[0]); } }
  let essais = 0;
  /* chaine continue pour les pas strictement avant la limite (en secondes) */
  const continueAvant = (limite) => { essais++; return rupturesDesPas(pasAvec(ms, choix).filter((p) => secondes(p.t) < limite)).length === 0; };
  /* symetries (retour Codex du 07/12, 9e passage : dix couples identiques dans une seconde epuisaient la borne) :
     deux 05 de meme seconde, meme debut et meme fin donnent les memes pas, un seul par classe est essaye ; des ventes
     identiques (seconde, debut, fin, quantite) recoivent des classes dans un ordre croissant (aucune = derniere) */
  const classe05 = (d) => d.t + '|' + d.debut + '|' + d.fin;
  const cleVente = (v) => v.t + '|' + v.debut + '|' + v.fin + '|' + Math.abs(v.q);
  lots.forEach((lot) => lot.ventes.sort((a, b) => cmp(cleVente(a), cleVente(b)) || parId(a, b)));
  const chercherLot = (i) => {
    if (i === lots.length) { return continueAvant(Infinity); }
    const lot = lots[i];
    const limite = i + 1 < lots.length ? lots[i + 1].debut : Infinity;
    const rangs = [];
    const essayer = (j) => {
      if (essais >= maxEssais) { return false; }
      if (j === lot.ventes.length) { return continueAvant(limite) && chercherLot(i + 1); }
      const v = lot.ventes[j];
      const classes = [...new Set(cands.get(v).map(classe05))];
      const min = j > 0 && cleVente(lot.ventes[j - 1]) === cleVente(v) ? rangs[j - 1] : 0;
      for (let k = min; k < classes.length; k++) {
        const d = cands.get(v).find((x) => !utilises.has(x) && classe05(x) === classes[k]);
        if (!d) { continue; }
        utilises.add(d); choix.set(v, d); rangs[j] = k;
        if (essayer(j + 1)) { return true; }
        utilises.delete(d); choix.delete(v);
      }
      rangs[j] = classes.length;
      return essayer(j + 1);
    };
    return essayer(0);
  };
  if (chercherLot(0)) { return []; }
  return essais >= maxEssais ? base.map((r) => ({ ...r, epuisee: true })) : base;
}

/* options.maxEssais : borne de la recherche d'appariement (tests seulement ; par defaut MAX_ESSAIS) */
function ruptures(mouvements, options) {
  const maxEssais = options && options.maxEssais !== undefined ? options.maxEssais : MAX_ESSAIS;
  const parArticle = new Map();
  for (const m of mouvements) {
    const k = m.f + '\u0001' + m.e;
    if (!parArticle.has(k)) { parArticle.set(k, []); }
    parArticle.get(k).push(m);
  }
  const res = [];
  for (const ms of parArticle.values()) { res.push(...rupturesArticle(ms, maxEssais)); }
  return res;
}

module.exports = { ruptures, ordres };
