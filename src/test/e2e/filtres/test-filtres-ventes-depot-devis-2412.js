/* AUDIT DU 24/12 : HISTORIQUE DES VENTES DE DEPOT ET PROFORMAS, FILTRES CHANGES AU PASSAGE EN REST.
 *
 * 1. Liste des ventes depots : le type de depot choisi (agree ou extension) filtre la liste et le montant total ;
 * 2. Proforma : une recherche qui touche plusieurs lignes d'un meme devis ne le montre qu'une fois ; page suivante.
 * Rapprochement ecran = base. Donnees creees : trois ventes de depot marquees ZZE2E, copies d'une vente, retirees.
 */
const { ok, q, lignes, nombre, exec, sql, ouvrir, prete, recharger, jouer, section, finir, vues } = require('./jsp-rest-2412-commun');
const fr = (d) => d.split('-').reverse().join('/');
const JOUR = '2026-06-05';
const nettoyer = () => exec("DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID LIKE 'ZZE2E2412-%'; DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE 'ZZE2E2412-%'");
const empreinte = () => q(`SELECT CONCAT_WS('/', COUNT(*), SUM(int_PRICE)) FROM t_preenregistrement WHERE DATE(dt_UPDATED) = '${JOUR}'`);
function creer() {
  nettoyer();
  const src = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_NATURE_VENTE_ID = '3' AND str_STATUT = 'is_Closed' LIMIT 1");
  if (!src) { throw new Error('Aucune vente de dépôt à copier'); }
  /* une vente de depot agree (4), deux d'extension (5), montants differents */
  exec([[1, 4, 1100], [2, 5, 2300], [3, 5, 4700]].map(([i, t, m]) => `CREATE TEMPORARY TABLE zz${i} AS SELECT * FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${src}';
    UPDATE zz${i} SET lg_PREENREGISTREMENT_ID = 'ZZE2E2412-${i}', str_REF = 'ZZE2E2412-${i}', str_REF_TICKET = 'ZZ2412${i}', lg_TYPE_VENTE_ID = '${t}', PK_BRAND = '1', int_PRICE = ${m}, dt_CREATED = '${JOUR} 10:0${i}:00', dt_UPDATED = '${JOUR} 10:0${i}:00';
    INSERT INTO t_preenregistrement SELECT * FROM zz${i};
    CREATE TEMPORARY TABLE zd${i} AS SELECT * FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${src}' LIMIT 1;
    UPDATE zd${i} SET lg_PREENREGISTREMENT_DETAIL_ID = 'ZZE2E2412-${i}', lg_PREENREGISTREMENT_ID = 'ZZE2E2412-${i}', dt_CREATED = '${JOUR} 10:0${i}:00', dt_UPDATED = '${JOUR} 10:0${i}:00';
    INSERT INTO t_preenregistrement_detail SELECT * FROM zd${i}`).join(';\n'));
}

(async () => {
  const avant = empreinte();
  await jouer(async (p) => {
    await section('1. Liste des ventes dépôts', async () => {
      creer();
      const E = 'ventehistoriquedepotmanager', G = E + ' gridpanel', R = /ventestats\?/;
      await ouvrir(p, E, G);
      await vues.saisir(p, E + ' #dtStart', fr(JOUR)); await vues.saisir(p, E + ' #dtEnd', fr(JOUR));
      const go = () => recharger(p, R, G, () => vues.cliquer(p, E + ' #rechercher'), ['strREF', 'intPRICE']);
      const verifier = async (nom, t) => {
        const e = await go(), b = lignes(`SELECT COUNT(*), IFNULL(SUM(int_PRICE), 0) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND lg_NATURE_VENTE_ID = '3' AND DATE(dt_UPDATED) = '${JOUR}' ${t ? `AND lg_TYPE_VENTE_ID = '${t}'` : ''}`)[0].map(Number);
        const somme = e.l.reduce((s, r) => s + Number(r[1]), 0);
        ok(`1. Ventes dépôts, ${nom} : lignes et montants = base`, b[0] > 0 && e.total === b[0] && e.l.length === b[0] && somme === b[1], JSON.stringify([e.total, somme, b]));
      };
      await verifier('tous les types', '');
      await vues.choisir(p, E + ' #typeVente', 'agr'); await verifier('dépôt agréé', '4');
      await vues.choisir(p, E + ' #typeVente', 'extension'); await verifier('dépôt extension', '5');
    });

    await section('2. Proforma', async () => {
      const E = 'devismanager', G = E + ' gridpanel', R = /ventestats\/devis/;
      const [du, au] = lignes("SELECT DATE(MIN(dt_UPDATED)), DATE(MAX(dt_UPDATED)) FROM t_preenregistrement WHERE str_STATUT = 'devis'")[0];
      await ouvrir(p, E, G);
      await vues.saisirPeriode(p, E + ' #dtEnd', fr(du), fr(au)).catch(async () => { await vues.saisir(p, E + ' #dtStart', fr(du)); await vues.saisir(p, E + ' #dtEnd', fr(au)); });
      const condition = (t) => `p.str_STATUT = 'devis' AND p.lg_NATURE_VENTE_ID <> '3' AND DATE(p.dt_UPDATED) BETWEEN '${du}' AND '${au}' AND (p.str_REF LIKE '${sql(t)}%' OR f.str_NAME LIKE '${sql(t)}%' OR f.int_CIP LIKE '${sql(t)}%' OR f.int_EAN13 LIKE '${sql(t)}%')`;
      const joint = 'FROM t_preenregistrement p JOIN t_preenregistrement_detail d USING (lg_PREENREGISTREMENT_ID) JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID';
      /* lettre presente sur plusieurs lignes d'un meme devis, puis un nom de produit entier */
      const lettre = q(`SELECT LEFT(f.str_NAME, 1) l ${joint} WHERE p.str_STATUT = 'devis' AND f.str_NAME REGEXP '^[A-Z]' GROUP BY l ORDER BY COUNT(*) - COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID) DESC LIMIT 1`);
      const nom = q(`SELECT f.str_NAME ${joint} WHERE p.str_STATUT = 'devis' GROUP BY f.str_NAME ORDER BY COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID) DESC, f.str_NAME LIMIT 1`);
      const chercher = (t) => recharger(p, R, G, async () => { await vues.cliquer(p, E + ' #query'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); if (t) { await p.keyboard.type(t, { delay: 25 }); } await p.waitForTimeout(200); await vues.cliquer(p, E + ' #rechercher'); }, ['lgPREENREGISTREMENTID'], (r) => (new URL(r.url()).searchParams.get('query') || '').trim() === t.trim());
      for (const [quoi, t] of [['sans texte', ''], ['une lettre (plusieurs lignes par devis)', lettre], ['nom de produit', nom]]) {
        let e = await chercher(t);
        const n = t ? nombre(`SELECT COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID) ${joint} WHERE ${condition(t)}`) : nombre(`SELECT COUNT(*) FROM t_preenregistrement p WHERE p.str_STATUT = 'devis' AND p.lg_NATURE_VENTE_ID <> '3'`);
        const total = e.total; let refs = e.l.map((r) => r[0]);
        const pages = Math.ceil(total / Math.max(1, await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().pageSize, G)));
        for (let k = 2; k <= Math.min(pages, 12); k++) { e = await recharger(p, R, G, () => p.locator('.x-tbar-page-next').filter({ visible: true }).first().click(), ['lgPREENREGISTREMENTID']); refs = refs.concat(e.l.map((r) => r[0])); }
        /* retour en page 1, comme l'utilisateur : la recherche garde la page affichee (note comme suite de l'audit) */
        if (pages > 1) { await recharger(p, R, G, () => p.locator('.x-tbar-page-first').filter({ visible: true }).first().click(), ['strREF']); }
        ok(`2. Proforma, ${quoi} : chaque devis une seule fois, total = base`, n > 0 && total === n && refs.length === n && new Set(refs).size === n, JSON.stringify({ total, lignes: refs.length, distincts: new Set(refs).size, base: n }));
      }
    });
  }, nettoyer);
  ok('Bilan : ventes du jour d\'essai identiques', empreinte() === avant, avant);
  finir();
})();
