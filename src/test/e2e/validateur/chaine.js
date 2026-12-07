/* VALIDATEUR DE PRODUCTION : CHAINE DES MOUVEMENTS D'UN ARTICLE (fonction pure, verifiee par test-chaine.js).
 *
 * Pour un article et un emplacement, le stock de debut de chaque mouvement doit etre le stock de fin du precedent.
 * createdAt est a la seconde : l'ordre des mouvements d'une meme seconde n'est pas connu. La regle cherche donc, seconde
 * par seconde, un ordre des mouvements de la seconde qui forme une chaine continue, partant d'une des fins possibles de
 * la seconde precedente. Aucun ordre possible = rupture (retour Codex du 07/12 : la regle SQL precedente acceptait deux
 * mouvements 10 -> 11 et 10 -> 12 de la meme seconde, et ne jugeait pas la premiere seconde).
 *
 * Exception documentee (invariants-base.js) : une vente (02 ou 12) avec deconditionnement automatique ecrit dans la meme
 * seconde un 05 (debut d -> d + n) et un 02 dont le debut est releve AVANT l'ouverture (debut d, fin d + n - q). Les
 * deux ensemble font passer le stock de d a la fin du 02 : ils comptent comme un seul pas d -> fin du 02.
 *
 * Entree : mouvements { f (article), e (emplacement), t (seconde), type, q (quantite), debut, fin, id }, dans n'importe
 * quel ordre.
 * Sortie : liste des ruptures { f, e, t, attendu (fins possibles), mouvements }.
 */
const MAX_PERMUTE = 9;

function ordres(pas, departs) {
  /* fins possibles d'une chaine qui utilise tous les pas, en partant d'un des departs (null = depart libre) */
  const fins = new Set();
  if (pas.length > MAX_PERMUTE) {
    /* seconde tres chargee : recherche gloutonne (une seule chaine essayee par depart) */
    for (const d of departs) {
      const reste = pas.slice(); let cour = d; let ok = true;
      while (reste.length) {
        const k = reste.findIndex((m) => cour === null || m.debut === cour);
        if (k < 0) { ok = false; break; }
        cour = reste.splice(k, 1)[0].fin;
      }
      if (ok) { fins.add(cour); }
    }
    return fins;
  }
  const utilise = new Array(pas.length).fill(false);
  const chercher = (cour, n) => {
    if (n === pas.length) { fins.add(cour); return; }
    const vus = new Set();
    for (let i = 0; i < pas.length; i++) {
      if (utilise[i] || (cour !== null && pas[i].debut !== cour)) { continue; }
      const cle = pas[i].debut + '>' + pas[i].fin;
      if (vus.has(cle)) { continue; }
      vus.add(cle);
      utilise[i] = true; chercher(pas[i].fin, n + 1); utilise[i] = false;
    }
  };
  for (const d of departs) { chercher(d, 0); }
  return fins;
}

/* une seconde : 02/12 + 05 de deconditionnement automatique fusionnes en un seul pas */
function pasDeLaSeconde(ms) {
  const reste = ms.slice();
  const pas = [];
  for (const v of ms.filter((m) => m.type === '02' || m.type === '12')) {
    /* fin du 02 = debut + details ouverts (fin - debut du 05) - quantite vendue : 02 releve avant l'ouverture */
    const d = reste.find((x) => x.type === '05' && x.debut === v.debut && v.fin === v.debut + (x.fin - x.debut) - Math.abs(v.q));
    if (d) {
      reste.splice(reste.indexOf(d), 1);
      reste.splice(reste.indexOf(v), 1);
      pas.push({ debut: v.debut, fin: v.fin, ids: [d.id, v.id] });
    }
  }
  return pas.concat(reste.map((m) => ({ debut: m.debut, fin: m.fin, ids: [m.id] })));
}

function ruptures(mouvements) {
  const parArticle = new Map();
  for (const m of mouvements) {
    const k = m.f + '\u0001' + m.e;
    if (!parArticle.has(k)) { parArticle.set(k, []); }
    parArticle.get(k).push(m);
  }
  const res = [];
  for (const ms of parArticle.values()) {
    const secondes = new Map();
    for (const m of ms) { if (!secondes.has(m.t)) { secondes.set(m.t, []); } secondes.get(m.t).push(m); }
    let possibles = [null];
    for (const t of [...secondes.keys()].sort()) {
      const groupe = secondes.get(t);
      const pas = pasDeLaSeconde(groupe);
      let fins = ordres(pas, possibles);
      if (!fins.size) {
        res.push({ f: groupe[0].f, e: groupe[0].e, t, attendu: possibles.filter((x) => x !== null), mouvements: groupe.map((m) => m.type + ' ' + m.debut + '>' + m.fin) });
        /* on repart de ce que la seconde laisse si on la prend sans depart impose */
        fins = ordres(pas, [null]);
        if (!fins.size) { fins = new Set([groupe[groupe.length - 1].fin]); }
      }
      possibles = [...fins];
    }
  }
  return res;
}

module.exports = { ruptures };
