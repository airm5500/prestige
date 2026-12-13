/* CAUTION TIERS-PAYANT, demande du 13/12 (ferke) : la fenêtre « Modifier une caution » dit « -2000 pour corriger la
 * caution à la baisse », mais le champ Montant ne laissait passer au clavier que les chiffres et le point : le signe
 * moins était perdu et « -2000 » devenait « 2000 », soit une HAUSSE de la caution. Le test précédent
 * (test-caution-sous-zero) remplissait le champ par programme et ne le voyait pas.
 *
 * Par le menu GESTION DES TIERS-PAYANTS > Cautions, caution d'essai de 10 000 F posée en base, caisse ouverte :
 *  - « Ajouter » sur sa ligne, « -2000 » TAPÉ AU CLAVIER : le champ affiche bien -2000 ;
 *  - Enregistrer : solde 8 000, un historique de -2 000, un mouvement de caisse de -2 000 (bilan : rien d'autre) ;
 *  - versement négatif envoyé au service (l'écran l'empêche) : refusé, rien ne bouge ;
 *  - suppression d'une caution de 3 000 : caisse fermée, refusée et gardée ; caisse ouverte, une sortie de -3 000 ;
 *  - aucune erreur JavaScript.
 * La caution, son historique, la caisse et le mouvement d'essai sont retirés à la fin, même en cas d'échec.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirEcran } = require('../outils/vues');
const { execFileSync } = require('child_process');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const ID = 'ZZE2E-CAUTION-MOINS';
const ID2 = 'ZZE2E-CAUTION-SUPPR';
const CAISSE = 'ZZE2E-CAISSE-CAUTION';
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 400) + ']' : '')); }

let user = null, debut = null;
/* mouvements de caution de l'utilisateur d'essai depuis le debut du scenario, aux seuls montants du scenario */
const mvtsEssai = (montants) => (user && debut ? q(`SELECT COALESCE(GROUP_CONCAT(lg_MVT_CAISSE_ID), '') FROM t_mvt_caisse WHERE lg_USER_ID = '${user}'
  AND lg_TYPE_MVT_CAISSE_ID = '10' AND dt_CREATED >= '${debut}' AND ABS(int_AMOUNT) IN (${montants || '2000, 2500, 3000'})`) : '');
function retirer() {
  const ids = mvtsEssai().split(',').filter(Boolean).map((x) => `'${x}'`).join(',');
  if (ids) {
    q(`DELETE FROM notification WHERE entity_ref IN (${ids})`);
    q(`DELETE FROM mvttransaction WHERE pkey IN (${ids})`);
    q(`DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (${ids})`);
  }
  q(`DELETE FROM caution_historique WHERE caution_id IN ('${ID}', '${ID2}')`);
  q(`DELETE FROM caution WHERE id IN ('${ID}', '${ID2}')`);
  q(`DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID = '${CAISSE}'`);
}

(async () => {
  retirer();
  user = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}' LIMIT 1`);
  debut = q('SELECT NOW()');
  const tp = q(`SELECT lg_TIERS_PAYANT_ID FROM t_tiers_payant WHERE str_STATUT = 'enable'
    AND lg_TIERS_PAYANT_ID NOT IN (SELECT tiersPayant_id FROM caution) LIMIT 1`);
  q(`INSERT INTO caution (id, montant, mvt_date, tiersPayant_id, user_id, conso, mvt_update)
    VALUES ('${ID}', 10000, NOW(), '${tp}', '${user}', 0, NOW())`);
  const tp2 = q(`SELECT lg_TIERS_PAYANT_ID FROM t_tiers_payant WHERE str_STATUT = 'enable'
    AND lg_TIERS_PAYANT_ID NOT IN (SELECT tiersPayant_id FROM caution) LIMIT 1`);
  q(`INSERT INTO caution (id, montant, mvt_date, tiersPayant_id, user_id, conso, mvt_update)
    VALUES ('${ID2}', 3000, NOW(), '${tp2}', '${user}', 0, NOW())`);
  q(`INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED,
    lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)
    VALUES ('${CAISSE}', '${user}', 0, 0, CURDATE(), NOW(), '${user}', NOW(), '${user}', 'is_Using')`);
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1280, height: 600 } });
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirEcran(p, 'GESTION DES TIERS-PAYANTS', 'Cautions', 'cautiontierspayant');
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('cautiontierspayant grid')[0];
      return !!(g && g.getStore().findRecord('id', id)); }, ID, { timeout: 60000 });
    const icone = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('cautiontierspayant grid')[0];
      const rec = g.getStore().findRecord('id', id); const ligne = g.getView().getNode(rec);
      const img = Array.from(ligne.querySelectorAll('img, .x-action-col-icon')).find((x) => x.getAttribute('data-qtip') === 'Ajouter');
      if (!img) { return null; } img.id = img.id || 'e2e-ajouter-caution'; return img.id; }, ID);
    ok('Ligne de la caution d\'essai avec son bouton « Ajouter »', !!icone);
    await p.click('#' + icone);
    const champ = p.locator('.x-window:visible input[name="montant"]');
    await champ.waitFor({ timeout: 15000 });
    /* « -2000 » tape au clavier */
    await champ.click();
    await p.waitForTimeout(300);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Delete');
    await p.keyboard.type('-2000', { delay: 40 });
    const saisi = await champ.inputValue();
    ok('« -2000 » tapé au clavier : le champ affiche bien -2000 (le signe moins n\'est plus perdu)', saisi === '-2000', 'champ : « ' + saisi + ' »');
    const reponse = p.waitForResponse((r) => /api\/v1\/cautions/.test(r.url()) && r.request().method() === 'PUT', { timeout: 20000 }).then((r) => r.text()).catch(() => '');
    await p.locator('.x-window:visible').getByText('Enregistrer', { exact: true }).click();
    const corps = await reponse;
    const messages = await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').map((m) => m.el.dom.textContent).join(' | '));
    await p.waitForFunction((id) => !Ext.ComponentQuery.query('cautionEditForm').some((w) => w.isVisible()), ID, { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const mvt = mvtsEssai().split(',').filter(Boolean);
    const montantMvt = mvt.length ? q(`SELECT ROUND(SUM(int_AMOUNT)) FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (${mvt.map((x) => `'${x}'`).join(',')})`) : '';
    const histo = q(`SELECT COALESCE(GROUP_CONCAT(montant), '') FROM caution_historique WHERE caution_id = '${ID}'`);
    ok('Bilan : solde 8 000 (baisse de 2 000), un historique de -2 000, un seul mouvement de caisse de -2 000',
      q(`SELECT montant FROM caution WHERE id = '${ID}'`) === '8000' && histo === '-2000' && mvt.length === 1 && montantMvt === '-2000',
      'solde ' + q(`SELECT montant FROM caution WHERE id = '${ID}'`) + ', historique ' + histo + ', mouvements ' + mvt.length + ' (' + montantMvt + ') ; réponse ' + corps + ' ; message ' + messages);
    await p.evaluate(() => { Ext.ComponentQuery.query('messagebox{isVisible()}').forEach((m) => m.hide()); });

    /* versement negatif envoye directement au service (l'ecran l'empeche : minimum 5) : refuse, rien ne bouge */
    const negatif = await p.evaluate(async (tpId) => (await fetch('../api/v1/cautions', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tiersPayantId: tpId, montant: -2500 }) })).json(), tp);
    ok('Versement négatif (-2 500) envoyé au service : refusé, caution toujours 8 000, aucun mouvement de plus',
      negatif.success === false && q(`SELECT montant FROM caution WHERE id = '${ID}'`) === '8000' && mvtsEssai().split(',').filter(Boolean).length === 1,
      JSON.stringify(negatif) + ' ; solde ' + q(`SELECT montant FROM caution WHERE id = '${ID}'`) + ' ; mouvements ' + mvtsEssai());

    /* suppression d'une caution de 3 000 : caisse fermee -> refus, caution gardee ; caisse ouverte -> une sortie de 3 000 */
    const supprimer = async () => {
      await p.evaluate(() => { Ext.ComponentQuery.query('cautiontierspayant grid')[0].getStore().reload(); });
      await p.waitForTimeout(1500);
      const ic = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('cautiontierspayant grid')[0];
        const rec = g.getStore().findRecord('id', id); if (!rec) { return null; } const ligne = g.getView().getNode(rec);
        const img = Array.from(ligne.querySelectorAll('img, .x-action-col-icon')).find((x) => x.getAttribute('data-qtip') === 'Supprimer');
        if (!img) { return null; } img.id = 'e2e-supprimer-caution'; return img.id; }, ID2);
      if (!ic) { return null; }
      await p.click('#' + ic);
      await p.waitForTimeout(2500);
      const m = await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').map((x) => x.el.dom.textContent).join(' | '));
      await p.evaluate(() => { Ext.ComponentQuery.query('messagebox{isVisible()}').forEach((x) => x.hide()); });
      return m;
    };
    q(`UPDATE t_resume_caisse SET str_STATUT = 'is_Closed' WHERE ld_CAISSE_ID = '${CAISSE}'`);
    const refus = await supprimer();
    ok('Suppression, caisse fermée : refusée, la caution de 3 000 est gardée, aucun mouvement',
      q(`SELECT COUNT(*) FROM caution WHERE id = '${ID2}'`) === '1' && mvtsEssai('3000') === '', 'message « ' + refus + ' », mouvements ' + mvtsEssai('3000'));
    q(`UPDATE t_resume_caisse SET str_STATUT = 'is_Using' WHERE ld_CAISSE_ID = '${CAISSE}'`);
    if (q(`SELECT COUNT(*) FROM caution WHERE id = '${ID2}'`) === '1') {
      await supprimer();
    }
    const sortie = mvtsEssai('3000').split(',').filter(Boolean);
    ok('Suppression, caisse ouverte : caution retirée, une seule sortie de caisse de -3 000 (« Retrait de caution »)',
      q(`SELECT COUNT(*) FROM caution WHERE id = '${ID2}'`) === '0' && sortie.length === 1
      && q(`SELECT CONCAT(ROUND(int_AMOUNT), '|', str_COMMENTAIRE) FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID = '${sortie[0] || ''}'`) === '-3000|Retrait de caution',
      'mouvements ' + sortie.length + ' ' + (sortie[0] ? q(`SELECT CONCAT(ROUND(int_AMOUNT), '|', str_COMMENTAIRE) FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID = '${sortie[0]}'`) : ''));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', err.length === 0 && dialogues.length === 0, err.concat(dialogues).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await ENV_E2E.capture(p, 'caution-signe-moins').catch(() => {});
    await b.close();
    retirer();
    ok('Caution, caisse et mouvement d\'essai retirés', q(`SELECT COUNT(*) FROM caution WHERE id = '${ID}'`) === '0' && mvtsEssai() === '');
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
