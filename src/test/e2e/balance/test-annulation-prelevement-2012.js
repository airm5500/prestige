/* DEMANDE DU 20/12 (preuve avant decision) : l'annulation d'un prelevement du « Menu personnel » remet-elle les ventes
 * dans leur etat d'origine ?
 * Vrai chemin : ecran Menu personnel (menu GESTION DES FICHIERS), periode d'un jour passe, montant saisi, « Appliquer »,
 * puis clic sur l'icone « Annuler » de la ligne dans la grille « Montants ».
 * Controle : apres annulation, chaque vente, mouvement et reglement du jour doit etre identique a l'instantane pris avant
 * le prelevement (int_ACCOUNT, int_PRICE_OTHER, montantAcc, flag, flag_id, flaged_amount). Les ecarts sont comptes par
 * nature et par cas (vente avec produits hors chiffre d'affaires ou non).
 * Remise a l'identique a la fin depuis l'instantane (garde aussi sur disque avant le prelevement).
 * Lancement : bash D:/projet/p3/avec-verrou.sh domain9 "annulation-prelevement" node src/test/e2e/balance/test-annulation-prelevement-2012.js
 *   avec BASE=http://localhost:16090/prestige DB_TEST=capitale E2E_BASE_LIBRE=1
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r/g, '').trim();
const n = (s) => Number(String(s || '').replace(/[^\d-]/g, '')) || 0;

const D = process.env.JOUR_ANNUL || q("SELECT DATE(p.dt_UPDATED) d FROM t_preenregistrement p JOIN vente_reglement vr ON vr.vente_id = p.lg_PREENREGISTREMENT_ID"
  + " WHERE p.lg_TYPE_VENTE_ID = '1' AND vr.type_regelement = '1' AND p.str_STATUT = 'is_Closed' AND p.int_PRICE > 0 AND p.dt_UPDATED BETWEEN CURDATE() - INTERVAL 60 DAY AND CURDATE() - INTERVAL 1 DAY"
  + " AND NOT EXISTS (SELECT 1 FROM flag f WHERE DATE_FORMAT(p.dt_UPDATED, '%Y%m%d') BETWEEN f.date_start AND f.date_end)"
  + " GROUP BY d HAVING SUM(p.int_ACCOUNT < p.int_PRICE) >= 5 ORDER BY d DESC LIMIT 1");
const DEJA = D ? q("SELECT COUNT(*) FROM flag WHERE " + String(D).replace(/-/g, '') + " BETWEEN date_start AND date_end") : '0';
const JJ = String(D).split('-').reverse().join('/');
const DU = " p.dt_UPDATED >= '" + D + "' AND p.dt_UPDATED < DATE_ADD('" + D + "', INTERVAL 1 DAY) ";
const lignes = (sql) => { const t = q(sql); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const instantane = () => ({
  ventes: lignes("SELECT p.lg_PREENREGISTREMENT_ID, p.int_PRICE, p.int_ACCOUNT, p.int_PRICE_OTHER FROM t_preenregistrement p WHERE" + DU + " ORDER BY 1"),
  mvts: lignes("SELECT m.pkey, m.montantAcc, IFNULL(CAST(m.flag AS UNSIGNED), 'NULL'), IFNULL(m.flag_id, 'NULL'), m.uuid FROM mvttransaction m JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = m.pkey WHERE" + DU + " ORDER BY m.uuid"),
  regs: lignes("SELECT vr.id, IFNULL(vr.flaged_amount, 'NULL'), IFNULL(vr.flag_id, 'NULL'), vr.vente_id FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id WHERE" + DU + " ORDER BY 1"),
  flags: q("SELECT COUNT(*) FROM flag"),
});
const parId = (t) => new Map(t.map((l) => [l[0] + (l[4] ? '#' + l[4] : ''), l]));

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const avant = instantane();
  fs.writeFileSync(path.join(os.tmpdir(), 'ZZE2E-annul-' + D + '.json'), JSON.stringify(avant));
  let ponction = false;
  let flagCreeId = '';
  try {
    const horsCa = new Set(avant.ventes.filter((v) => n(v[2]) < n(v[1]) && n(v[1]) > 0).map((v) => v[0]));
    ok('Précondition : jour passé ' + D + ' hors prélèvement, ventes avec produits hors CA', !!D && horsCa.size >= 5, horsCa.size + ' ventes hors CA sur ' + avant.ventes.length);
    if (DEJA !== '0') { throw new Error('jour ' + D + ' déjà prélevé : test non joué, base non touchée'); }
    if (!D || horsCa.size < 5) { throw new Error('aucun jour avec au moins 5 ventes hors CA : test non joué, base non touchée'); }
    const esp = n(q("SELECT IFNULL(SUM(vr.montant), 0) FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id WHERE" + DU + " AND p.lg_TYPE_VENTE_ID = '1' AND vr.type_regelement = '1' AND p.str_STATUT = 'is_Closed'"));
    const cible = Math.round(esp * 0.33 / 5) * 5;

    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirEcran(p, process.env.MENU_KOBYSKY || 'GESTION DES FICHIERS', 'Menu personnel', 'kobysky');
    await p.waitForFunction(() => Ext.getCmp('dt_action_start') && Ext.getCmp('dt_action_start').isVisible(true), null, { timeout: 60000 });
    await p.waitForTimeout(2500);
    const okBox = await p.evaluate(() => (Ext.MessageBox.isVisible() ? Ext.MessageBox.down('button[itemId=ok]').getId() : null));
    if (okBox) { await p.click('#' + okBox); }
    await vues.saisir(p, '#dt_action_start', JJ);
    await vues.saisir(p, '#dt_end_action', JJ);
    await vues.saisir(p, '#fixedamount', String(cible));
    const rp = p.waitForResponse((r) => /custom\/ponctionner/.test(r.url()), { timeout: 900000 });
    ponction = true;
    await vues.cliquer(p, 'kobysky #fixecontainer button[text=Appliquer]');
    const rj = await (await rp).json().catch(() => ({}));
    const touchees = new Set(lignes("SELECT DISTINCT vr.vente_id FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id WHERE" + DU + " AND vr.flag_id IS NOT NULL").map((l) => l[0]));
    flagCreeId = q("SELECT DISTINCT vr.flag_id FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id WHERE" + DU + " AND vr.flag_id IS NOT NULL");
    const horsPerimetre = flagCreeId ? q("SELECT COUNT(*) FROM mvttransaction m LEFT JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = m.pkey AND" + DU + " WHERE m.flag_id = '" + flagCreeId + "' AND p.lg_PREENREGISTREMENT_ID IS NULL") : '0';
    if (horsPerimetre !== '0') { throw new Error(horsPerimetre + ' mouvements prélevés hors du jour de l instantané : arrêt'); }
    const horsCaTouchees = [...touchees].filter((x) => horsCa.has(x)).length;
    ok('Prélèvement par l\'écran : ventes touchées, dont des ventes avec produits hors CA', rj.success === true && touchees.size > 0 && horsCaTouchees > 0, touchees.size + ' ventes, dont ' + horsCaTouchees + ' hors CA, cible ' + cible);

    /* annulation : clic sur l'icone « Annuler » de la ligne du jour dans la grille */
    await p.evaluate(() => Ext.getCmp('actionGrid').getStore().load());
    await p.waitForTimeout(2000);
    const icone = await p.evaluate((jj) => { const g = Ext.getCmp('actionGrid'); const i = g.getStore().findBy((r) => String(r.get('dateStart')).indexOf(jj) >= 0 || String(r.get('dateStart')).indexOf(jj.split('/').reverse().join('-')) >= 0);
      if (i < 0) { return null; } const row = g.getView().getNode(i); const img = row && row.querySelector('img.x-action-col-icon'); if (img) { img.id = img.id || 'zz-annuler'; } return img ? img.id : null; }, JJ);
    const rd = p.waitForResponse((r) => /api\/v1\/flag\//.test(r.url()) && r.request().method() === 'DELETE', { timeout: 300000 });
    if (!icone) { throw new Error('ligne du prélèvement du ' + JJ + ' absente de la grille'); }
    await p.click('#' + icone);
    const del = await rd;
    ok('Annulation : c\'est bien le prélèvement du test qui est supprimé', !!flagCreeId && (del.url().indexOf(encodeURIComponent(flagCreeId)) >= 0 || del.url().indexOf(flagCreeId) >= 0), del.url().replace(/^.*flag\//, '') + ' / ' + flagCreeId);
    await p.waitForTimeout(1500);
    await ctx.close();
    ok('Annulation par l\'écran : ligne flag retirée', q("SELECT COUNT(*) FROM flag") === avant.flags);

    /* comparaison a l'instantane */
    const apres = instantane();
    const cles = (t) => JSON.stringify(t.map((l) => l[0] + (l[4] ? '#' + l[4] : '')).sort());
    ok('Mêmes lignes avant / après (aucune disparue ni ajoutée)', cles(avant.ventes) === cles(apres.ventes) && cles(avant.mvts) === cles(apres.mvts) && cles(avant.regs) === cles(apres.regs));
    const ecarts = { int_ACCOUNT: [0, 0], int_PRICE_OTHER: [0, 0], montantAcc: [0, 0], flag: [0, 0], flag_id: [0, 0], flaged_amount: [0, 0], vr_flag_id: [0, 0] };
    const k = (id) => (horsCa.has(id) ? 1 : 0);
    const exemples = [];
    const va = parId(avant.ventes);
    for (const v of apres.ventes) { const o = va.get(v[0]); if (!o) { continue; }
      if (o[2] !== v[2]) { ecarts.int_ACCOUNT[k(v[0])]++; if (exemples.length < 6) { exemples.push('vente ' + v[0] + ' prix ' + v[1] + ' int_ACCOUNT ' + o[2] + ' -> ' + v[2]); } }
      if (o[3] !== v[3]) { ecarts.int_PRICE_OTHER[k(v[0])]++; } }
    const ma = parId(avant.mvts);
    for (const m of apres.mvts) { const o = ma.get(m[0] + '#' + m[4]); if (!o) { continue; }
      if (o[1] !== m[1]) { ecarts.montantAcc[k(m[0])]++; if (exemples.length < 9) { exemples.push('mouvement ' + m[0] + ' montantAcc ' + o[1] + ' -> ' + m[1]); } }
      if (o[2] !== m[2]) { ecarts.flag[k(m[0])]++; } if (o[3] !== m[3]) { ecarts.flag_id[k(m[0])]++; } }
    const ra = parId(avant.regs);
    for (const r of apres.regs) { const o = ra.get(r[0]); if (!o) { continue; }
      if (o[1] !== r[1]) { ecarts.flaged_amount[k(r[3])]++; } if (o[2] !== r[2]) { ecarts.vr_flag_id[k(r[3])]++; } }
    console.log('ECARTS ' + JSON.stringify({ jour: D, ventes: avant.ventes.length, touchees: touchees.size, horsCaTouchees, ecarts, exemples }));
    for (const [col, [sans, avec]] of Object.entries(ecarts)) {
      ok('Après annulation, ' + col + ' revenu à l\'origine (ventes sans hors CA / avec hors CA)', sans + avec === 0, sans + ' / ' + avec + ' écarts');
    }
  } catch (e) {
    ok('Déroulé sans erreur', false, e && e.stack);
  } finally {
    if (ponction) {
      const sql = [];
      for (const v of avant.ventes) { sql.push("UPDATE t_preenregistrement SET int_ACCOUNT = " + v[2] + ", int_PRICE_OTHER = " + v[3] + " WHERE lg_PREENREGISTREMENT_ID = '" + v[0] + "' AND (int_ACCOUNT <> " + v[2] + " OR int_PRICE_OTHER <> " + v[3] + ");"); }
      for (const m of avant.mvts) { sql.push("UPDATE mvttransaction SET montantAcc = " + m[1] + ", flag = " + m[2] + ", flag_id = " + (m[3] === 'NULL' ? 'NULL' : "'" + m[3] + "'") + " WHERE uuid = '" + m[4] + "';"); }
      for (const r of avant.regs) { sql.push("UPDATE vente_reglement SET flaged_amount = " + r[1] + ", flag_id = " + (r[2] === 'NULL' ? 'NULL' : "'" + r[2] + "'") + " WHERE id = '" + r[0] + "';"); }
      if (flagCreeId) {
        // filet : toute trace restante de ce prélèvement hors de l'instantané est remise par la règle des lignes CA
        const acc = "(SELECT IFNULL(SUM(CASE WHEN d.bool_ACCOUNT THEN d.int_PRICE ELSE 0 END), 0) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = ";
        sql.push("UPDATE t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID SET p.int_ACCOUNT = " + acc + "p.lg_PREENREGISTREMENT_ID), p.int_PRICE_OTHER = " + acc + "p.lg_PREENREGISTREMENT_ID) WHERE m.flag_id = '" + flagCreeId + "';");
        sql.push("UPDATE mvttransaction m SET m.montantAcc = " + acc + "m.pkey), m.flag = 0, m.flag_id = NULL WHERE m.flag_id = '" + flagCreeId + "';");
        sql.push("UPDATE vente_reglement SET flaged_amount = 0, flag_id = NULL WHERE flag_id = '" + flagCreeId + "';");
        sql.push("DELETE FROM flag WHERE id = '" + flagCreeId + "';");
      }
      q(sql.join('\n'));
    }
    const fin = instantane();
    ok('Remise à l\'identique : base égale à l\'instantané du début', JSON.stringify(fin) === JSON.stringify(avant));
    await b.close();
  }
  const ko = res.filter((r) => !r.c).length;
  console.log('\n' + (res.length - ko) + ' / ' + res.length + ' controles reussis');
  process.exit(ko ? 1 : 0);
})();
