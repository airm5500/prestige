/* FUSION DE PRODUITS ET HISTORIQUE DE LA RESERVE (13/12/2026) : classement des mouvements de fusion par le filtre
 * « Annulations » de l'historique (Gestion des reserves, onglet Historique).
 *  - fusion annulee : ses mouvements de reserve sortent sous « Les mouvements annules » ;
 *  - mouvements inverses de l'annulation : sous « Les annulations » ;
 *  - fusion non annulee : sous « Sans annulation », toujours avec la mention « (fusion) ».
 * Chaque filtre est compare a l'export Excel de l'ecran (memes filtres) et a la base.
 * Fusions faites et annulee par l'ecran. Marque ZZE2E-FRA, base d'essai seulement.
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const { ok, q, exec } = A;
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const M = 'ZZE2E-FRA';
const NOM = 'ZZE2E FRA';
const ids = (l) => l.map((x) => "'" + x + "'").join(',');
const MODELE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0
  AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0 AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')
  ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const BASE = Number(q(`SELECT COALESCE(MAX(CAST(int_CIP AS UNSIGNED)), 99873000) FROM t_famille WHERE int_CIP LIKE '99873%'`)) + 10;
const F = {};
[['C1', 2, 1], ['S1', 3, 4], ['C2', 1, 2], ['S2', 2, 3]].forEach(([k, rayon, reserve], i) => { F[k] = { id: `${M}-${k}`, cip: String(BASE + i), rayon, reserve }; });
const FICHES = Object.values(F).map((f) => f.id);
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'fra-'));

function retirer() {
  exec(`DELETE l FROM t_fusion_produit_ligne l JOIN t_fusion_produit f ON f.id = l.fusion_id WHERE f.source_id IN (${ids(FICHES)}) OR f.cible_id IN (${ids(FICHES)});`
    + `DELETE FROM t_fusion_produit WHERE source_id IN (${ids(FICHES)}) OR cible_id IN (${ids(FICHES)});`
    + `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${ids(FICHES)});`
    + `DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)});`);
}

function fiche(k, cree) {
  const f = F[k];
  exec(`CREATE TEMPORARY TABLE zf AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `UPDATE zf SET lg_FAMILLE_ID = '${f.id}', int_CIP = '${f.cip}', str_NAME = '${NOM} ${k}', str_DESCRIPTION = '${NOM} ${k}', int_PRICE = 1000, int_PAF = 700,`
    + ` dt_CREATED = '${cree}', int_CIP2 = NULL, int_EAN13 = NULL, str_STATUT = 'enable';`
    + `INSERT INTO t_famille SELECT * FROM zf; DROP TEMPORARY TABLE zf;`
    + `INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION)`
    + ` VALUES ('${f.id}-S', '${f.id}', ${f.rayon}, ${f.rayon}, NOW(), NOW(), '1', 'enable', 0, 0);`
    + `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${f.id}-R', '${f.id}', '2', '1', 'ZZE2E', 'ZZE2E', NOW(), NOW(), 'enable', ${f.reserve});`);
}

(async () => {
  retirer();
  fiche('C1', '2026-11-16 10:00:00'); fiche('S1', '2026-05-29 10:00:00');
  fiche('C2', '2026-11-17 10:00:00'); fiche('S2', '2026-05-30 10:00:00');
  ok('Préparation : quatre fiches avec réserve', q(`SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)}) AND int_NUMBER > 0`) === '4');
  const s = await A.connecter();
  const { p, erreurs } = s;

  /* fusions par l'ecran : C1 <- S1 (annulee ensuite), C2 <- S2 (gardee) */
  await vues.ouvrirMenu(p, 'GESTION DU STOCK', 'Fusion de produits');
  await p.waitForFunction(() => Ext.ComponentQuery.query('fusionproduits').length > 0, null, { timeout: 30000 });
  const choisir = async (cote, k) => {
    await p.click('#' + await p.evaluate((c) => Ext.ComponentQuery.query('fusionproduits #fpRecherche_' + c)[0].inputEl.dom.id, cote));
    await p.keyboard.press('Control+A');
    await p.keyboard.type(F[k].cip, { delay: 30 });
    const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: '[' + F[k].cip + ']' }).first();
    await item.waitFor({ timeout: 20000 });
    await item.click();
    await p.waitForFunction(([c, l]) => { const x = Ext.ComponentQuery.query('fusionproduits #fpFiche_' + c)[0]; return x && x.getEl() && x.getEl().dom.innerText.indexOf(l) >= 0; }, [cote, '[' + F[k].cip + ']'], { timeout: 20000 });
  };
  const fusionner = async (cible, source) => {
    await choisir('cible', cible);
    await choisir('source', source);
    await p.waitForTimeout(600);
    let rep = p.waitForResponse((r) => /fusion-produit\/apercu/.test(r.url()));
    await vues.cliquer(p, 'fusionproduits #fpApercu');
    await rep;
    await p.waitForTimeout(400);
    await vues.cliquer(p, 'fusionproduits #fpFusionner');
    await p.waitForTimeout(500);
    rep = p.waitForResponse((r) => /fusion-produit\/executer/.test(r.url()));
    await vues.cliquer(p, 'fusionproduits #fpFusionner');
    return (await rep).json();
  };
  let r = await fusionner('C1', 'S1');
  ok('Fusion C1 ← S1 par l\'écran', r.success === true, JSON.stringify(r));
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0]; return g.getStore().getCount() > 0 && !g.getStore().isLoading(); }, null, { timeout: 20000 });
  await p.waitForTimeout(800);
  await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('fusionproduits #fpHistorique')[0].getView().getNode(0).id));
  await vues.cliquer(p, 'fusionproduits #fpAnnuler');
  await p.waitForTimeout(500);
  const repA = p.waitForResponse((x) => /fusion-produit\/annuler/.test(x.url()));
  await vues.cliquer(p, 'fusionproduits #fpAnnuler');
  ok('Annulation de la fusion C1 ← S1 par l\'écran', (await (await repA).json()).success === true);
  r = await fusionner('C2', 'S2');
  ok('Fusion C2 ← S2 par l\'écran (gardée)', r.success === true, JSON.stringify(r));

  /* base : ce que chaque filtre doit rendre */
  const base = (cond) => q(`SELECT GROUP_CONCAT(CONCAT(f.int_CIP, ':', m.int_STOCK_RESERVE_AVANT, '>', m.int_STOCK_RESERVE_APRES) ORDER BY f.int_CIP, m.int_STOCK_RESERVE_AVANT)
    FROM t_mouvement_reserve m JOIN t_famille f ON f.lg_FAMILLE_ID = m.lg_FAMILLE_ID WHERE m.lg_FAMILLE_ID IN (${ids(FICHES)}) AND ${cond}`);
  const ATTENDU = {
    ANNULE: `${F.C1.cip}:1>5,${F.S1.cip}:4>0`,
    ANNULATION: `${F.C1.cip}:5>1,${F.S1.cip}:0>4`,
    NORMAL: `${F.C2.cip}:2>5,${F.S2.cip}:3>0`
  };
  const enBase = {
    ANNULE: base('EXISTS (SELECT 1 FROM t_mouvement_reserve a WHERE a.lg_MOUVEMENT_SOURCE_ID = m.lg_MOUVEMENT_ID)'),
    ANNULATION: base('m.lg_MOUVEMENT_SOURCE_ID IS NOT NULL'),
    NORMAL: base('m.lg_MOUVEMENT_SOURCE_ID IS NULL AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve a WHERE a.lg_MOUVEMENT_SOURCE_ID = m.lg_MOUVEMENT_ID)')
  };
  Object.keys(ATTENDU).forEach((k) => ok(`Base, ${k} : ${ATTENDU[k]}`, enBase[k] === ATTENDU[k], enBase[k]));

  /* historique de la reserve, par l'ecran */
  await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('reservemanager', 'Gestion des reserves', ''));
  await p.waitForFunction(() => !!Ext.getCmp('reservemanagerID') && !!Ext.getCmp('reservemanagerID').down('#ongletHistorique').tab, null, { timeout: 30000 });
  await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletHistorique').tab.getId()));
  await p.waitForTimeout(2000);
  const idRech = await p.evaluate(() => Ext.ComponentQuery.query('reservehistoriquegrid #hSearch')[0].inputEl.dom.id);
  await p.click('#' + idRech); await p.fill('#' + idRech, NOM);
  const LIBELLES = { ANNULATION: 'Les annulations', ANNULE: 'Les mouvements annules', NORMAL: 'Sans annulation' };
  for (const k of Object.keys(ATTENDU)) {
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('reservehistoriquegrid #hAnnulation')[0].inputEl.dom.id));
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: LIBELLES[k] }).first().click();
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('reservehistoriquegrid button').filter((x) => x.text === 'Rechercher')[0].getEl().dom.id));
    await p.waitForTimeout(500);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('reservehistoriquegrid')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(600);
    const ecran = await p.evaluate(() => Ext.ComponentQuery.query('reservehistoriquegrid')[0].getStore().getRange()
      .map((x) => ({ cip: String(x.get('int_CIP')), av: x.get('int_STOCK_RESERVE_AVANT'), ap: x.get('int_STOCK_RESERVE_APRES'), mvt: x.get('str_MOUVEMENT') }))
      .sort((a, b) => (a.cip + ':' + a.av).localeCompare(b.cip + ':' + b.av)));
    const vu = ecran.map((x) => `${x.cip}:${x.av}>${x.ap}`).join(',');
    ok(`Écran, filtre « ${LIBELLES[k]} » : ${ATTENDU[k]}, mention « (fusion) »`, vu === ATTENDU[k] && ecran.every((x) => /\(fusion\)/.test(x.mvt)), JSON.stringify(ecran));
    /* export Excel de l'ecran, memes filtres */
    const qs = await p.evaluate(() => Ext.Object.toQueryString(Ext.ComponentQuery.query('reservehistoriquegrid')[0].filtresActifs()));
    const rep = await p.request.get(new URL('../api/v1/reserve/historique/excel?' + qs, p.url()).toString());
    const f = path.join(DOSSIER, k + '.xls');
    fs.writeFileSync(f, await rep.body());
    /* aucune ligne retenue : l'export renvoie un fichier vide (comportement d'origine) */
    const lignes = fs.statSync(f).size === 0 ? []
      : JSON.parse(execFileSync('python', ['-X', 'utf8', path.join(__dirname, '..', 'outils', 'lire_xls.py'), f], { encoding: 'utf8' }))[0].lignes;
    const ent = lignes.find((x) => x.some((c) => /^cip$/i.test(String(c)))) || [];
    const kCip = ent.findIndex((c) => /^cip$/i.test(String(c)));
    const kAn = ent.findIndex((c) => /^annul/i.test(String(c)));
    const kAv = ent.findIndex((c) => /r[ée]serve avant/i.test(String(c)));
    const kAp = ent.findIndex((c) => /r[ée]serve apr[èe]s/i.test(String(c)));
    const donnees = lignes.slice(lignes.indexOf(ent) + 1).filter((x) => FICHES.length && Object.values(F).some((y) => String(x[kCip]) === y.cip));
    const vuXl = donnees.map((x) => `${x[kCip]}:${x[kAv]}>${x[kAp]}`).sort().join(',');
    const statut = { ANNULATION: 'ANNULATION', ANNULE: 'Annule', NORMAL: '' }[k];
    ok(`Excel, filtre « ${LIBELLES[k]} » : mêmes lignes que l'écran et la base, statut « ${statut || 'vide'} »`,
      vuXl === ATTENDU[k] && donnees.every((x) => String(x[kAn]) === statut), JSON.stringify([ent, donnees]).slice(0, 600));
  }
  ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  await s.b.close();
  retirer();
  fs.rmSync(DOSSIER, { recursive: true, force: true });
  ok('Nettoyage', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '0'
    && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids(FICHES)})`) === '0');
  A.bilan();
})().catch((e) => { console.log('FAIL  exception ' + (e && e.stack || e)); try { retirer(); } catch (x) { console.log(x.message); } process.exit(1); });
