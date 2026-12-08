/* RETOURS DU 07/12, POINT 1 (QUESTION) : PEUT-ON LANCER LES « SIMILARITES » D'OFFICE A L'OUVERTURE DE LA RECONCILIATION ?
 *
 * Mesure seule, sous le verrou global des tests d'ecran (aucun autre test en cours), lecture seule : rien n'est ecrit.
 * Appel de l'ecran (POST v1/commande/reconciliation/verifier) depuis la page connectee, comme le bouton :
 *  - sans similarites (ce que fait deja l'ouverture) et avec similarites (bouton « Vérifier les similarités ») ;
 *  - BL de 1, 10, 45, 100 et 200 lignes inconnues : noms de produits de la base legerement modifies (cas reel : nom
 *    du grossiste), codes 99xxxxx inconnus, un code sur dix repete ;
 *  - 5 passages par taille (le premier compte : cache froid) ; on garde le premier, la mediane et le maximum.
 * Sortie : tableau des durees en millisecondes, et par ligne.
 */
const C = require('../audits/commun');
const { q } = C;

const TAILLES = (process.env.TAILLES || '1,10,45,100,200').split(',').map(Number);
const PASSAGES = Number(process.env.PASSAGES || 5);
const NOMS = q("SELECT str_NAME FROM t_famille WHERE str_STATUT = 'enable' AND str_NAME REGEXP '^[A-Z]{3}' ORDER BY RAND(712) LIMIT 400")
  .split(/\r?\n/).filter(Boolean);

function lignes(n, graine) {
  const L = [];
  for (let i = 0; i < n; i++) {
    const nom = NOMS[(i * 7 + graine) % NOMS.length];
    /* nom du grossiste : abreviations et ponctuation differentes */
    const variante = nom.replace(/ B\//, ' BT').replace(/CPR/, 'COMP').replace(/\s+/g, ' ') + (i % 3 === 0 ? ' DPCI' : '');
    const code = i % 10 === 9 && L.length ? L[0].cip : '99' + String(10000 + ((i * 7919 + graine * 104729) % 89999));
    L.push({ cip: code, libelle: variante, prixAchat: 500 + i * 13, prixUn: 700 + i * 17, codeTvaId: null });
  }
  return L;
}
const mediane = (t) => { const s = [...t].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

(async () => {
  const { b, p } = await C.connecter();
  const appel = (L, similarites) => p.evaluate(async ([L, s]) => {
    const t0 = performance.now();
    const r = await fetch('../api/v1/commande/reconciliation/verifier', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ similarites: s, lignes: L }) });
    const j = await r.json();
    return { ms: Math.round(performance.now() - t0), ok: !!j.success, n: (j.data || []).length, rouges: (j.data || []).filter((x) => x.statut === 'rouge').length };
  }, [L, !!similarites]);
  console.log('lignes | sans similarités : 1er / médiane / max | avec similarités : 1er / médiane / max | par ligne (médiane) | « À vérifier »');
  const res = [];
  for (const n of TAILLES) {
    const sans = [], avec = [];
    let rouges = 0;
    for (let k = 0; k < PASSAGES; k++) {
      /* chaque passage a ses propres lignes : pas de cache de requete identique */
      const L = lignes(n, 31 * k + n);
      const a = await appel(L, false);
      const c = await appel(L, true);
      if (!a.ok || !c.ok || a.n !== n || c.n !== n) { throw new Error('réponse incomplète ' + JSON.stringify({ n, a, c })); }
      sans.push(a.ms); avec.push(c.ms); rouges = c.rouges;
    }
    const r = { n, sans: [sans[0], mediane(sans), Math.max(...sans)], avec: [avec[0], mediane(avec), Math.max(...avec)], parLigne: Math.round(mediane(avec) / n), rouges };
    res.push(r);
    console.log(`${String(n).padStart(6)} | ${r.sans.join(' / ').padStart(28)} | ${r.avec.join(' / ').padStart(28)} | ${String(r.parLigne).padStart(6)} ms | ${rouges}/${n}`);
  }
  console.log('JSON ' + JSON.stringify(res));
  await b.close();
})().catch((x) => { console.error(x); process.exit(1); });
