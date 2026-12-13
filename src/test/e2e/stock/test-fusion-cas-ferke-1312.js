/* FUSION DE PRODUITS : CAS REEL DE FERKE (13/12/2026). SIVODERM SAV GOMMANT 230GR, code 9994499 porte par deux fiches
 * actives : celle du 29/05/2026 (« espace + 9994499 », stock 3) et celle du 16/11/2026 (9994499, stock 2).
 *
 * ferke est la base de production : elle n'est que LUE (SELECT), jamais ecrite. Les deux fiches sont reproduites sur
 * la base d'essai (DB_TEST, marque ZZE2E) avec leurs valeurs reelles : code, nom, prix, prix d'achat, taux de TVA,
 * date de creation, stock par emplacement, reserve, lots, codes grossistes. Puis, par l'ecran « Fusion de produits » :
 * garder la fiche du 16/11, absorber celle du 29/05, prix de la fiche gardee. Bilan, rapprochement, annulation,
 * nettoyage.
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const { ENV_E2E, ok, q, exec } = A;
const { execFileSync } = require('child_process');

const PROD = process.env.DB_PROD || 'ferke';
if (PROD === ENV_E2E.BASE) { throw new Error('La base d\'essai ne peut pas être la base de production'); }
/* lecture seule de la base de production */
const lire = (s) => {
  if (!/^\s*SELECT\b/i.test(s)) { throw new Error('ferke : lecture seule'); }
  return execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', PROD, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').replace(/\n+$/, '');
};
const lignes = (s) => (s ? s.split('\n').filter(Boolean) : []);
const RECENTE = '16111611575650855445', ANCIENNE = '16529112641778204566';
const CIBLE = 'ZZE2E-FK-C', SOURCE = 'ZZE2E-FK-S', FICHES = [CIBLE, SOURCE];
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);

function retirer() {
  exec(`DELETE l FROM t_fusion_produit_ligne l JOIN t_fusion_produit f ON f.id = l.fusion_id WHERE f.source_id IN (${ids(FICHES)}) OR f.cible_id IN (${ids(FICHES)});`
    + `DELETE FROM t_fusion_produit WHERE source_id IN (${ids(FICHES)}) OR cible_id IN (${ids(FICHES)});`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${ids(FICHES)});`
    + `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`);
}

/* reproduit une fiche de ferke sur la base d'essai */
function reproduire(idProd, idEssai) {
  const [cip, nom, prix, paf, taux, cree, ean] = lire(`SELECT CONCAT_WS('\t', f.int_CIP, f.str_NAME, f.int_PRICE, f.int_PAF, IFNULL(t.int_VALUE, 0), f.dt_CREATED, IFNULL(f.int_EAN13, ''))
    FROM t_famille f LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID WHERE f.lg_FAMILLE_ID = '${idProd}'`).split('\t');
  const tva = q(`SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = ${Number(taux)} ORDER BY lg_CODE_TVA_ID LIMIT 1`);
  let sql = `CREATE TEMPORARY TABLE zf AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `UPDATE zf SET lg_FAMILLE_ID = '${idEssai}', int_CIP = '${esc(cip)}', str_NAME = '${esc(nom)}', str_DESCRIPTION = '${esc(nom).slice(0, 60)}', int_PRICE = ${prix}, int_PAF = ${paf},`
    + ` lg_CODE_TVA_ID = '${tva}', dt_CREATED = '${cree}', int_CIP2 = NULL, int_EAN13 = ${ean ? "'" + esc(ean) + "'" : 'NULL'}, str_STATUT = 'enable';`
    + `INSERT INTO t_famille SELECT * FROM zf; DROP TEMPORARY TABLE zf;`;
  lignes(lire(`SELECT CONCAT_WS('\t', lg_EMPLACEMENT_ID, int_NUMBER_AVAILABLE) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${idProd}'`)).forEach((l, i) => {
    const [e, n] = l.split('\t');
    sql += `INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION)`
      + ` VALUES ('${idEssai}-S${i}', '${idEssai}', ${n}, ${n}, NOW(), NOW(), '${e}', 'enable', 0, 0);`;
  });
  const res = lire(`SELECT COALESCE(SUM(int_NUMBER), 0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${idProd}' AND lg_TYPE_STOCK_ID = '2'`);
  sql += `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${idEssai}-R', '${idEssai}', '2', '1', 'ZZE2E', 'ZZE2E', NOW(), NOW(), 'enable', ${res});`;
  lignes(lire(`SELECT CONCAT_WS('\t', IFNULL(int_NUM_LOT, '~'), COALESCE(current_stock, 0), IFNULL(dt_PEREMPTION, NOW() + INTERVAL 1 YEAR)) FROM t_lot WHERE lg_FAMILLE_ID = '${idProd}' ORDER BY dt_CREATED`)).forEach((l, i) => {
    const [num0, n, per] = l.split('\t'); const num = num0 === '~' ? '' : num0;
    sql += `INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, dt_CREATED, dt_UPDATED, dt_PEREMPTION, str_STATUT, current_stock)`
      + ` VALUES ('${idEssai}-L${i}', '${USER}', '${idEssai}', ${num ? "'" + esc(num) + "'" : 'NULL'}, ${n}, NOW() + INTERVAL ${i} SECOND, NOW(), '${per}', 'enable', ${n});`;
  });
  lignes(lire(`SELECT CONCAT_WS('\t', g.str_LIBELLE, fg.str_CODE_ARTICLE, fg.str_STATUT) FROM t_famille_grossiste fg JOIN t_grossiste g ON g.lg_GROSSISTE_ID = fg.lg_GROSSISTE_ID WHERE fg.lg_FAMILLE_ID = '${idProd}'`)).forEach((l, i) => {
    const [lib, code, statut] = l.split('\t');
    const g = q(`SELECT COALESCE((SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = '${esc(lib)}' ORDER BY lg_GROSSISTE_ID LIMIT 1), (SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 1))`);
    sql += `INSERT INTO t_famille_grossiste (lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, str_CODE_ARTICLE, int_PAF, int_PRICE, str_STATUT, dt_CREATED, dt_UPDATED)`
      + ` VALUES ('${idEssai}-G${i}', '${idEssai}', '${g}', '${esc(code)}', ${paf}, ${prix}, '${statut}', NOW(), NOW());`;
  });
  exec(sql);
  return { cip, nom, prix: Number(prix), paf: Number(paf) };
}

(async () => {
  retirer();
  const R = reproduire(RECENTE, CIBLE), V = reproduire(ANCIENNE, SOURCE);
  ok('Préparation : fiches de ferke lues (lecture seule) et reproduites', R.cip === '9994499' && V.cip === ' 9994499', JSON.stringify([R, V]));
  const stockAvant = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`);
  const lotsAvant = Number(q(`SELECT COUNT(*) FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`));
  ok('Préparation : stocks réels (16/11 : 2, 29/05 : 3)', stockAvant === `${CIBLE}:2,${SOURCE}:3`, stockAvant);
  const s = await A.connecter();
  const { p, erreurs } = s;
  const texte = (sel) => p.evaluate((x) => { const c = Ext.ComponentQuery.query('fusionproduits ' + x)[0]; return c && c.getEl() ? c.getEl().dom.innerText : ''; }, sel);
  await vues.ouvrirMenu(p, 'GESTION DU STOCK', 'Fusion de produits');
  await p.waitForFunction(() => Ext.ComponentQuery.query('fusionproduits').length > 0, null, { timeout: 30000 });
  ok('Menu « Fusion de produits » de GESTION DU STOCK ouvert', true);
  const choisir = async (cote, ligne) => {
    await p.click('#' + await p.evaluate((c) => Ext.ComponentQuery.query('fusionproduits #fpRecherche_' + c)[0].inputEl.dom.id, cote));
    await p.keyboard.press('Control+A');
    await p.keyboard.type('9994499', { delay: 30 });
    const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: ligne }).first();
    await item.waitFor({ timeout: 20000 });
    await item.click();
    await p.waitForFunction(([c, l]) => { const f = Ext.ComponentQuery.query('fusionproduits #fpFiche_' + c)[0]; return f && f.getEl() && f.getEl().dom.innerText.indexOf(l) >= 0; }, [cote, ligne.slice(-10)], { timeout: 20000 });
  };
  await choisir('cible', 'créée le 16/11/2026');
  await choisir('source', 'créée le 29/05/2026');
  ok('Fiche du 29/05 : espace dans le code signalé', /espaces dans le code/.test(await texte('#fpFiche_source')));
  await p.waitForTimeout(800);
  for (const champ of ['prix', 'paf']) {
    await p.click('#' + await p.evaluate((c) => Ext.ComponentQuery.query('fusionproduits #fp_' + c + '_cible')[0].inputEl.dom.id, champ));
  }
  let rep = p.waitForResponse((r) => /fusion-produit\/apercu/.test(r.url()));
  await vues.cliquer(p, 'fusionproduits #fpApercu');
  await rep;
  await p.waitForTimeout(500);
  const ap = await texte('#fpApercuZone');
  ok('Aperçu : 3 unités de la fiche du 29/05 vers celle du 16/11 (2 → 5)', /OFFICINE\s+3\s+3 → 0\s+2 → 5/.test(ap), ap.replace(/\s+/g, ' ').slice(0, 300));
  ok('Aperçu : code TEDIS de la fiche gardée conservé [9994499]', ap.indexOf('la fiche gardée garde [9994499]') >= 0, ap.replace(/\s+/g, ' ').slice(0, 500));
  await vues.cliquer(p, 'fusionproduits #fpFusionner');
  await p.waitForTimeout(600);
  rep = p.waitForResponse((r) => /fusion-produit\/executer/.test(r.url()));
  await vues.cliquer(p, 'fusionproduits #fpFusionner');
  const res = await (await rep).json();
  ok('Fusion faite par l\'écran (deux clics)', res.success === true, JSON.stringify(res));
  const st = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`);
  ok('Bilan : fiche du 16/11 à 5, fiche du 29/05 à 0', st === `${CIBLE}:5,${SOURCE}:0`, st);
  const mv = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', typeMvt, ':', qteMvt, ':', qteDebut, '>', qteFinale) ORDER BY typeMvt) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`);
  ok('Bilan : exactement deux mouvements (sortie 15 de 3, entrée 16 de 3)', mv === `${SOURCE}:15:3:3>0,${CIBLE}:16:3:2>5`, mv);
  const fv = q(`SELECT CONCAT_WS('|', CONCAT('[', int_CIP, ']'), str_STATUT, str_DESCRIPTION) FROM t_famille WHERE lg_FAMILLE_ID = '${SOURCE}'`);
  ok('Fiche du 29/05 : désactivée, code sans espace, mention', /^\[9994499\]\|disable\|Fusionnée dans 9994499 le /.test(fv), fv);
  const fr = q(`SELECT CONCAT_WS('|', int_PRICE, int_PAF, str_STATUT) FROM t_famille WHERE lg_FAMILLE_ID = '${CIBLE}'`);
  ok('Fiche du 16/11 : prix gardés (1020 / 689), active', fr === '1020|689|enable', fr);
  const lots = Number(q(`SELECT COUNT(*) FROM t_lot WHERE lg_FAMILLE_ID = '${CIBLE}'`));
  ok('Lots : ceux du 29/05 (sans numéro) rattachés à la fiche gardée', lots === lotsAvant, lots + ' / ' + lotsAvant);
  ok('Codes : ligne TEDIS de la fiche du 29/05 désactivée, celle du 16/11 gardée', q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':[', str_CODE_ARTICLE, ']:', str_STATUT) ORDER BY lg_FAMILLE_ID) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`)
    === `${CIBLE}:[9994499]:enable,${SOURCE}:[ 9994499]:disable`);
  /* annulation par l'ecran, puis tout revient */
  await p.waitForFunction(() => Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getStore().getCount() > 0, null, { timeout: 20000 });
  await p.locator('.fp-historique .x-grid-row').filter({ visible: true }).first().click();
  await vues.cliquer(p, 'fusionproduits #fpAnnuler');
  await p.waitForTimeout(600);
  rep = p.waitForResponse((r) => /fusion-produit\/annuler/.test(r.url()));
  await vues.cliquer(p, 'fusionproduits #fpAnnuler');
  ok('Annulation par l\'écran', (await (await rep).json()).success === true);
  const etatApres = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) + ' ' + q(`SELECT CONCAT_WS('|', CONCAT('[', int_CIP, ']'), str_STATUT, int_PRICE) FROM t_famille WHERE lg_FAMILLE_ID = '${SOURCE}'`);
  ok('Après annulation : stocks 2 et 3, fiche du 29/05 réactivée avec son code d\'origine',
    q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === stockAvant
    && q(`SELECT CONCAT_WS('|', CONCAT('[', int_CIP, ']'), str_STATUT, int_PRICE) FROM t_famille WHERE lg_FAMILLE_ID = '${SOURCE}'`) === '[ 9994499]|enable|865', etatApres);
  ok('ferke inchangée (lecture seule) : toujours deux fiches actives', lire(`SELECT COUNT(*) FROM t_famille WHERE TRIM(int_CIP) = '9994499' AND str_STATUT = 'enable'`) === '2');
  ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  await s.b.close();
  retirer();
  ok('Nettoyage', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '0');
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
