/* MESURE SUR UNE COPIE D'OFFICINE : facturation d'un groupe reel (capitale, 03/12 a 19 h 03 : 20,5 s).
 *
 * A lancer UNIQUEMENT sur une copie (DB_TEST=capitale_fg0512 E2E_BASE_LIBRE=1), jamais sur la base d'une officine :
 * le script facture vraiment, puis remet la copie dans son etat d'avant (statut des parts et valeurs des parametres remis,
 * factures, lignes, rattachements et journal crees retires). Le script refuse une base dont le nom ne contient pas
 * « _fg » ou « _perf ».
 *
 * Par le vrai ecran (FACTURATION > Factures, « Creer », « Par groupes et compagnies d'assurances », dates, groupe,
 * « Tous selectionner », « Generer facture », « Non » a l'impression), en 1366x768 :
 *  - ecran avant generation = base (nombre de bons et montant par organisme) ;
 *  - delai du clic sur « Generer facture » a la question « Voulez-vous imprimer ? » ;
 *  - rapprochement : chaque facture = somme de ses lignes, une ligne par bon, brut de la ligne = part ;
 *  - bilan : exactement les factures, lignes et rattachements attendus ; les parts facturees passent « charged » ;
 *  - remise en etat verifiee : empreinte des parts, des parametres et nombres de lignes egaux a ceux d'avant.
 * Ecrit dans RESULTAT (JSON) le delai et l'empreinte des factures (organisme, dossiers, brut, remise, net) pour
 * comparer deux versions du code sur les memes bons.
 *
 * GROUPE=CNAM DU=2026-11-01 AU=2026-11-30 RESULTAT=sortie.json node .../mesure-facturation-groupe-copie-0512.js
 */
const fs = require('fs');
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q } = C;
const BASE = C.ENV_E2E.BASE;
const GROUPE = process.env.GROUPE || 'CNAM';
const DU = process.env.DU || '2026-11-01';
const AU = process.env.AU || '2026-11-30';
const RESULTAT = process.env.RESULTAT || '';
const fr = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
const lignes = (sql) => q(sql).split(/\r?\n/).map((x) => x.replace(/\r$/, '')).filter(Boolean).map((x) => x.split('\t'));

if (!/_fg|_perf/.test(BASE)) {
  console.error('Base ' + BASE + ' refusee : ce script facture vraiment, il ne tourne que sur une copie (_fg, _perf).');
  process.exit(2);
}

const PARTS = "FROM t_preenregistrement_compte_client_tiers_payent r JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = r.lg_PREENREGISTREMENT_ID"
  + " JOIN t_compte_client_tiers_payant c ON c.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = r.lg_COMPTE_CLIENT_TIERS_PAYANT_ID"
  + " JOIN t_tiers_payant tp ON tp.lg_TIERS_PAYANT_ID = c.lg_TIERS_PAYANT_ID"
  + " JOIN t_groupe_tierspayant g ON g.lg_GROUPE_ID = tp.lg_GROUPE_ID"
  + " WHERE g.str_LIBELLE = '" + GROUPE + "' AND p.b_IS_CANCEL = 0 AND p.str_STATUT = 'is_Closed' AND p.int_PRICE > 0 AND r.int_PRICE > 0"
  + " AND DATE(p.dt_UPDATED) BETWEEN '" + DU + "' AND '" + AU + "'";
const empreinteParts = () => q("SELECT COUNT(*), IFNULL(SUM(CRC32(CONCAT_WS('|', r.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID, r.str_STATUT_FACTURE, r.int_PRICE, r.int_PERCENT, r.dt_UPDATED))), 0) FROM zz_fg0512_parts z JOIN t_preenregistrement_compte_client_tiers_payent r USING (lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID)");
const empreinteParametres = () => q("SELECT IFNULL(SUM(CRC32(CONCAT_WS('|', str_KEY, str_VALUE))), 0) FROM t_parameters");
const comptes = () => q('SELECT (SELECT COUNT(*) FROM t_facture), (SELECT COUNT(*) FROM t_facture_detail), (SELECT COUNT(*) FROM t_groupe_factures), (SELECT COUNT(*) FROM t_event_log)');

(async () => {
  /* etat d'avant : copie exacte des parts du groupe sur la periode (toutes, facturees ou non) et des parametres */
  C.exec('DROP TABLE IF EXISTS zz_fg0512_parts, zz_fg0512_parametres');
  C.exec('CREATE TABLE zz_fg0512_parts AS SELECT r.* ' + PARTS.replace(" AND p.int_PRICE > 0 AND r.int_PRICE > 0", ''));
  C.exec('ALTER TABLE zz_fg0512_parts ADD PRIMARY KEY (lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID)');
  C.exec('CREATE TABLE zz_fg0512_parametres AS SELECT * FROM t_parameters');
  const debutSql = q('SELECT NOW()');
  const avant = { parts: empreinteParts(), parametres: empreinteParametres(), comptes: comptes() };
  const aFacturer = lignes("SELECT tp.lg_TIERS_PAYANT_ID, COUNT(*), SUM(r.int_PRICE) " + PARTS + " AND r.str_STATUT_FACTURE = 'unpaid' GROUP BY 1");
  const nbBons = aFacturer.reduce((t, r) => t + Number(r[1]), 0);
  ok('Copie : bons à facturer pour ' + GROUPE + ' du ' + fr(DU) + ' au ' + fr(AU), nbBons > 0, nbBons + ' bons, ' + aFacturer.length + ' organisme(s)');

  const sess = await C.connecter();
  const { p } = sess;
  let creees = [];
  const res = { base: BASE, groupe: GROUPE, du: DU, au: AU, bons: nbBons };
  try {
    p.setViewportSize({ width: 1366, height: 768 });
    await V.ouvrirMenu(p, 'FACTURATION', 'Factures');
    await p.waitForFunction(() => Ext.ComponentQuery.query('facturemanager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await V.cliquer(p, 'facturemanager button[iconCls=addicon]');
    await p.waitForFunction(() => { const c = Ext.getCmp('MODE_SELECTION'); return c && c.isVisible(true); }, null, { timeout: 30000 });
    await V.choisir(p, '#MODE_SELECTION', 'Par groupes et compagnies d\'assurances');
    await V.saisir(p, '#dt_debut', fr(DU));
    await V.saisir(p, '#dt_fin', fr(AU));
    await V.cliquer(p, '#cmb_fact_GROUPECOMPAGNIES');
    await p.keyboard.type(GROUPE, { delay: 20 });
    const picker = await p.evaluate(() => Ext.getCmp('cmb_fact_GROUPECOMPAGNIES').getPicker().getId());
    const prop = p.locator('#' + picker + ' .x-boundlist-item').filter({ hasText: new RegExp('^\\s*' + GROUPE + '\\s*$') }).first();
    await prop.waitFor({ timeout: 20000 });
    const tChoix = Date.now();
    await prop.click();
    await p.waitForFunction(() => { const s = Ext.getCmp('INGridGROUPE').getStore(); return !s.isLoading() && s.getCount() > 0; }, null, { timeout: 120000 });
    res.listeMs = Date.now() - tChoix;
    const aLEcran = await p.evaluate(() => Ext.getCmp('INGridGROUPE').getStore().getRange().map((r) => r.getData()));
    ok('Écran avant génération = base (organismes, nombre de bons, montant)',
      aLEcran.length === aFacturer.length && aFacturer.every((a) => aLEcran.some((r) => r.lgTIERSPAYANTID === a[0] && Number(r.NBBONS) === Number(a[1]) && Math.round(Number(r.AMOUNT)) === Number(a[2]))),
      JSON.stringify(aFacturer) + ' ; ' + JSON.stringify(aLEcran.map((r) => [r.lgTIERSPAYANTID, r.NBBONS, r.AMOUNT])));
    await V.cliquer(p, '#selectGROUPSELECT');
    const bouton = await p.evaluate(() => Ext.ComponentQuery.query('#myWizard button[text=Générer facture]').filter((b) => b.isVisible(true)).map((b) => b.getId())[0]);
    const debut = Date.now();
    await p.click('#' + bouton);
    const non = p.locator('.x-message-box .x-btn').filter({ hasText: /^\s*(Non|No)\s*$/ }).filter({ visible: true }).first();
    await non.waitFor({ timeout: 600000 });
    res.delaiMs = Date.now() - debut;
    await non.click();
    ok('Délai : facturation de ' + nbBons + ' bons du groupe ' + GROUPE, true, res.delaiMs + ' ms (liste ' + res.listeMs + ' ms)');

    /* rapprochement et bilan */
    const factures = lignes("SELECT f.lg_FACTURE_ID, f.tiersPayant, f.int_NB_DOSSIER, ROUND(f.dbl_MONTANT_BRUT), ROUND(f.dbl_MONTANT_REMISE), ROUND(f.dbl_MONTANT_CMDE), ROUND(f.dbl_MONTANT_RESTANT)"
      + " FROM t_facture f WHERE f.dt_CREATED >= '" + debutSql + "' ORDER BY f.tiersPayant");
    creees = factures.map((f) => f[0]);
    const liste = creees.map((x) => "'" + x + "'").join(',') || "''";
    const sommes = lignes('SELECT lg_FACTURE_ID, COUNT(*), ROUND(SUM(dbl_MONTANT_BRUT)), ROUND(SUM(dbl_MONTANT_REMISE)), ROUND(SUM(dbl_MONTANT)), COUNT(DISTINCT str_REF)'
      + ' FROM t_facture_detail WHERE lg_FACTURE_ID IN (' + liste + ') GROUP BY 1');
    const ecarts = factures.filter((f) => { const s = sommes.find((x) => x[0] === f[0]); return !s || s[1] !== f[2] || s[2] !== f[3] || s[3] !== f[4] || s[4] !== f[5] || s[5] !== s[1]; });
    ok('Une facture par organisme, chacune = somme de ses lignes, une ligne par bon', factures.length === aFacturer.length && ecarts.length === 0,
      factures.map((f) => f.slice(1).join('/')).join(' ; '));
    const brutLignes = q("SELECT COUNT(*) FROM t_facture_detail d JOIN t_preenregistrement_compte_client_tiers_payent r ON r.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = d.str_REF"
      + " WHERE d.lg_FACTURE_ID IN (" + liste + ") AND ROUND(d.dbl_MONTANT_BRUT) = r.int_PRICE AND r.str_STATUT_FACTURE = 'charged'");
    ok('Chaque ligne : brut = part, part « charged »', Number(brutLignes) === nbBons, brutLignes + ' / ' + nbBons);
    const [f0, d0, g0] = avant.comptes.split('\t').map(Number);
    const [f1, d1, g1] = comptes().split('\t').map(Number);
    ok('Bilan : ' + aFacturer.length + ' factures, ' + nbBons + ' lignes, ' + aFacturer.length + ' rattachements en plus',
      f1 - f0 === aFacturer.length && d1 - d0 === nbBons && g1 - g0 === aFacturer.length, [f1 - f0, d1 - d0, g1 - g0].join(' / '));
    res.factures = factures.map((f) => ({ organisme: f[1], dossiers: Number(f[2]), brut: Number(f[3]), remise: Number(f[4]), net: Number(f[5]) }));
    res.lignes = q("SELECT IFNULL(SUM(CRC32(CONCAT_WS('|', str_REF, ROUND(dbl_MONTANT_BRUT), ROUND(dbl_MONTANT_REMISE), ROUND(dbl_MONTANT), taux))), 0) FROM t_facture_detail WHERE lg_FACTURE_ID IN (" + liste + ')');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close();
    /* remise en etat de la copie */
    const nouvelles = lignes("SELECT lg_FACTURE_ID FROM t_facture WHERE dt_CREATED >= '" + debutSql + "'").map((r) => "'" + r[0] + "'").join(',');
    if (nouvelles) {
      C.exec('DELETE FROM t_groupe_factures WHERE lg_FACTURES_ID IN (' + nouvelles + ')');
      C.exec('DELETE FROM t_facture_detail WHERE lg_FACTURE_ID IN (' + nouvelles + ')');
      C.exec('DELETE FROM t_facture WHERE lg_FACTURE_ID IN (' + nouvelles + ')');
    }
    C.exec("DELETE FROM t_event_log WHERE dt_CREATED >= '" + debutSql + "'");
    /* mises a jour sur place (pas de REPLACE : il supprimerait la ligne et ce qui en depend) */
    C.exec('UPDATE t_preenregistrement_compte_client_tiers_payent r JOIN zz_fg0512_parts z USING (lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID)'
      + ' SET r.str_STATUT_FACTURE = z.str_STATUT_FACTURE, r.dt_UPDATED = z.dt_UPDATED');
    C.exec('UPDATE t_parameters t JOIN zz_fg0512_parametres z USING (str_KEY) SET t.str_VALUE = z.str_VALUE');
    C.exec('DELETE t FROM t_parameters t LEFT JOIN zz_fg0512_parametres z USING (str_KEY) WHERE z.str_KEY IS NULL');
    const apres = { parts: empreinteParts(), parametres: empreinteParametres(), comptes: comptes() };
    const [, , , e0] = avant.comptes.split('\t');
    ok('Copie remise dans son état d\'avant (parts, paramètres, factures, lignes, rattachements)',
      apres.parts === avant.parts && apres.parametres === avant.parametres && apres.comptes.split('\t').slice(0, 3).join() === avant.comptes.split('\t').slice(0, 3).join(),
      JSON.stringify({ avant, apres, journalAvant: e0 }));
    C.exec('DROP TABLE IF EXISTS zz_fg0512_parts, zz_fg0512_parametres');
    if (RESULTAT) { fs.writeFileSync(RESULTAT, JSON.stringify(res, null, 1)); }
    console.log(JSON.stringify(res));
    process.exit(C.bilan() ? 1 : 0);
  }
})();
