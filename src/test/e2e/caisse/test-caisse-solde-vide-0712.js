/* SUPPORT D'APPAUL DU 07/12, POINT 6 : « Ouverture / clôture caisse » plantait (NullPointerException, 500 sur
 * /billetage/cloture-data) quand la caisse de l'utilisateur avait un solde vide (ancienne donnee) : la cloture restait
 * grisee, sans fond ni date.
 *
 * Parcours du compte d'essai, a la souris et au clavier (1366 x 768) :
 *  - caisse ouverte par l'ecran (fond 12 500, « Non » au ticket) ;
 *  - solde de la caisse (t_caisse.int_SOLDE) mis tour a tour a vide, 0, 1, 37 250,5 et vide encore ;
 *  - a chaque fois l'ecran est recharge (F5, menu) : cloture active, aucune erreur, aucun 500 ;
 * Rapprochement : fond, date d'ouverture et numero de resume de l'ecran = base, pour chaque solde.
 * Bilan : le chargement de l'ecran n'ecrit rien (resumes, mouvements, caisses, solde inchanges).
 * La caisse deja ouverte du compte d'essai est mise de cote puis rendue ; tout ce que le test ecrit est retire.
 * Lancement seul : node src/test/e2e/caisse/test-caisse-solde-vide-0712.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' })
  .replace(/\r/g, '').trim();
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 320) + ']' : '')); }

const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const FOND = 12500;
const SOLDES = ['NULL', '0', '1', '37250.5', 'NULL'];
const ECRAN = 'caisseouverturecloture';
const deCote = q("SELECT IFNULL(GROUP_CONCAT(ld_CAISSE_ID), '') FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "' AND str_STATUT = 'is_Using'").split(',').filter(Boolean);
const fondsDeCote = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(ID_COFFRE_CAISSE, '=', str_STATUT)), '') FROM t_coffre_caisse WHERE lg_USER_ID = '" + U
  + "' AND str_STATUT IN ('is_Waiting_validation', 'is_Assign')").split(',').filter(Boolean).map((x) => x.split('='));
const caisseAvant = q("SELECT IFNULL(MAX(CONCAT_WS('|', lg_CAISSE_ID, IFNULL(int_SOLDE, 'NULL'), dt_UPDATED, IFNULL(lg_UPDATED_BY, ''))), '') FROM t_caisse WHERE lg_USER_ID = '" + U + "'");

const depuis = (table, col) => "FROM " + table + " WHERE lg_USER_ID = '" + U + "' AND " + col + " >= '" + DEBUT + "'";
const compter = (table, col) => Number(q("SELECT COUNT(*) " + depuis(table, col)));

function nettoyer() {
  q("CREATE TEMPORARY TABLE e2e_sv_r AS SELECT ld_CAISSE_ID id " + depuis('t_resume_caisse', 'dt_CREATED') + ";"
    + " CREATE TEMPORARY TABLE e2e_sv_m AS SELECT lg_MVT_CAISSE_ID id " + depuis('t_mvt_caisse', 'dt_CREATED') + ";"
    + " DELETE FROM t_billetage_details WHERE lg_BILLETAGE_ID IN (SELECT lg_BILLETAGE_ID FROM t_billetage WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_sv_r));"
    + " DELETE FROM t_billetage WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_sv_r);"
    + " DELETE FROM ligne_resume_caisse WHERE resume_caisse_id IN (SELECT id FROM e2e_sv_r);"
    + " DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_sv_r);"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_sv_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_sv_m);"
    + " DELETE FROM t_coffre_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + DEBUT + "';"
    + " DELETE FROM t_event_log WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + DEBUT + "' AND str_DESCRIPTION LIKE '%caisse%';"
    + " DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE user_id = '" + U + "' AND created_at >= '" + DEBUT + "');"
    + " DELETE FROM notification WHERE user_id = '" + U + "' AND created_at >= '" + DEBUT + "';"
    + " DROP TEMPORARY TABLE e2e_sv_r; DROP TEMPORARY TABLE e2e_sv_m");
  if (caisseAvant) {
    const [id, solde, maj, par] = caisseAvant.split('|');
    q("UPDATE t_caisse SET int_SOLDE = " + solde + ", dt_UPDATED = '" + maj + "', lg_UPDATED_BY = " + (par ? "'" + par + "'" : 'NULL') + " WHERE lg_CAISSE_ID = '" + id + "'");
  } else {
    q("DELETE FROM t_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + DEBUT + "'");
  }
  if (deCote.length) { q("UPDATE t_resume_caisse SET str_STATUT = 'is_Using' WHERE ld_CAISSE_ID IN ('" + deCote.join("','") + "')"); }
}

const etat = (p) => p.evaluate((e) => {
  const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
  if (!v) { return null; }
  const d = (i) => v.down('#' + i);
  return { ouverture: !d('ocOuverture').isDisabled(), cloture: !d('ocCloture').isDisabled(), bandeau: d('ocEtat').getEl().dom.textContent,
    fond: String(d('ocFond').getValue()), date: String(d('ocDate').getValue()), resume: String(d('ocResumeId').getValue() || '') };
}, ECRAN);
/* cloture lue : active et fond affiche ; 30 s au plus */
const attendreCloture = (p) => p.waitForFunction((e) => {
  const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
  return v && !v.down('#ocCloture').isDisabled() && /\d/.test(String(v.down('#ocFond').getValue()));
}, ECRAN, { timeout: 30000 }).then(() => true).catch(() => false);

async function ouvrirEcran(p) {
  await vues.ouvrirMenu(p, 'SERVICE CLIENT', 'Ouverture/clôture caisse');
  await p.mouse.move(1250, 700); await p.mouse.click(1250, 700);
}

(async () => {
  if (deCote.length) { q("UPDATE t_resume_caisse SET str_STATUT = 'E2E0712' WHERE ld_CAISSE_ID IN ('" + deCote.join("','") + "')"); }
  fondsDeCote.forEach(([id]) => q("UPDATE t_coffre_caisse SET str_STATUT = 'E2E0712' WHERE ID_COFFRE_CAISSE = '" + id + "'"));
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  const http500 = []; p.on('response', (r) => { if (r.status() >= 500 && /billetage/.test(r.url())) { http500.push(r.status() + ' ' + r.url().replace(/^.*\/api/, '/api')); } });
  await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirEcran(p);
    /* ouverture par l'ecran */
    const montant = await p.evaluate((e) => Ext.ComponentQuery.query(e)[0].down('#ocMontant').inputEl.id, ECRAN);
    await p.click('#' + montant, { clickCount: 3 });
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(FOND), { delay: 30 });
    await vues.cliquer(p, ECRAN + ' #ocBtnOuvrir');
    const question = await vues.attendreMessage(p, 'impression', 20000);
    if (question) { await vues.repondre(p, 'no'); }
    const ouverte = await attendreCloture(p);
    const resume = q("SELECT IFNULL(MAX(CONCAT_WS('|', ld_CAISSE_ID, int_SOLDE_MATIN, DATE_FORMAT(dt_CREATED, '%d/%m/%Y %H:%i'))), '') " + depuis('t_resume_caisse', 'dt_CREATED') + " AND str_STATUT = 'is_Using'");
    ok('Ouverture par l\'écran : un résumé en service, clôture active', ouverte && resume !== '', resume);
    const [resumeId, , dateBase] = resume.split('|');
    const caisseId = q("SELECT lg_CAISSE_ID FROM t_caisse WHERE lg_USER_ID = '" + U + "'");

    for (const solde of SOLDES) {
      q("UPDATE t_caisse SET int_SOLDE = " + solde + " WHERE lg_CAISSE_ID = '" + caisseId + "'");
      const avant = { resumes: compter('t_resume_caisse', 'dt_CREATED'), mvts: compter('t_mvt_caisse', 'dt_CREATED'),
        caisses: q("SELECT COUNT(*) FROM t_caisse WHERE lg_USER_ID = '" + U + "'"), solde: q("SELECT IFNULL(int_SOLDE, 'vide') FROM t_caisse WHERE lg_CAISSE_ID = '" + caisseId + "'") };
      const n500 = http500.length, nErr = erreurs.length;
      await p.reload({ waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
      await ouvrirEcran(p);
      const lu = await attendreCloture(p);
      const e = await etat(p);
      const nom = 'solde ' + (solde === 'NULL' ? 'vide' : solde);
      ok('Écran rechargé, ' + nom + ' : clôture active, ouverture grisée, aucun 500, aucune erreur JavaScript',
        lu && e && e.cloture && !e.ouverture && http500.length === n500 && erreurs.length === nErr,
        JSON.stringify({ e, http500: http500.slice(n500), erreurs: erreurs.slice(nErr) }));
      ok('Rapprochement, ' + nom + ' : fond, date d\'ouverture et numéro de résumé de l\'écran = base',
        e && e.fond.replace(/\D/g, '') === String(FOND) && e.date === dateBase && e.resume === resumeId,
        JSON.stringify({ ecran: e && [e.fond, e.date, e.resume], base: [FOND, dateBase, resumeId] }));
      const apres = { resumes: compter('t_resume_caisse', 'dt_CREATED'), mvts: compter('t_mvt_caisse', 'dt_CREATED'),
        caisses: q("SELECT COUNT(*) FROM t_caisse WHERE lg_USER_ID = '" + U + "'"), solde: q("SELECT IFNULL(int_SOLDE, 'vide') FROM t_caisse WHERE lg_CAISSE_ID = '" + caisseId + "'") };
      ok('Bilan, ' + nom + ' : le chargement n\'écrit rien (résumés, mouvements, caisses, solde)', JSON.stringify(avant) === JSON.stringify(apres),
        JSON.stringify({ avant, apres }));
    }
  } catch (x) {
    ok('Parcours sans exception', false, x.stack + ' ' + erreurs.join(' | '));
  } finally {
    await b.close();
    nettoyer();
    fondsDeCote.forEach(([id, st]) => q("UPDATE t_coffre_caisse SET str_STATUT = '" + st + "' WHERE ID_COFFRE_CAISSE = '" + id + "'"));
    ok('Nettoyage : rien ne reste du test, la caisse et son solde sont rendus',
      compter('t_resume_caisse', 'dt_CREATED') === 0 && compter('t_mvt_caisse', 'dt_CREATED') === 0
      && q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "' AND str_STATUT = 'is_Using'") === String(deCote.length)
      && q("SELECT IFNULL(MAX(CONCAT_WS('|', lg_CAISSE_ID, IFNULL(int_SOLDE, 'NULL'), dt_UPDATED, IFNULL(lg_UPDATED_BY, ''))), '') FROM t_caisse WHERE lg_USER_ID = '" + U + "'") === caisseAvant);
    const echecs = res.filter((x) => !x).length;
    console.log('\n' + (res.length - echecs) + '/' + res.length + (echecs ? ' ECHEC' : ' OK'));
    process.exit(echecs ? 1 : 0);
  }
})();
