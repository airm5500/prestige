/* DEMANDE DU 09/12, POINT 5 : LA SAUVEGARDE AUTOMATIQUE EST DÉSACTIVÉE PAR DÉFAUT.
 *
 * Réglage KEY_SAUVEGARDE_ACTIVE absent (installation neuve, ou jamais réglé) : sauvegarde automatique coupée. Seule la
 * valeur 1 l'active ; 0 la coupe. Par les vrais clics : connexion, menu « Stabilité du serveur », onglet
 * « Sauvegardes ».
 *  1. réglage absent : case « Sauvegarde automatique » décochée, état « sauvegarde automatique coupée », réponse de
 *     l'API (active=false) = écran ; le réglage reste absent tant qu'on n'enregistre pas ;
 *  2. case cochée + « Enregistrer » : 1 en base ; onglet rouvert, case cochée et état « automatique » (écran = base) ;
 *  3. case décochée + « Enregistrer » : 0 en base ; onglet rouvert, case décochée ;
 *  4. explication du paramètre (écran des paramètres) : absent = traité comme 0 ;
 *  5. bilan : réglages de sauvegarde remis exactement comme avant (valeurs et présence) ; aucune sauvegarde lancée par
 *     le test ; aucune fenêtre, aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/support/test-sauvegarde-auto-defaut-0912.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const privilegeEssai = require('./privilege-essai');
const { connexion, ouvrirMenu } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '--raw', '-sN', '-e', s], { encoding: 'utf8' }).trim().replace(/\r/g, '');
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN_SUPPORT, 'P_SM_SUPPORT_SERVEUR');
const CLE = 'KEY_SAUVEGARDE_ACTIVE';
/* tout ce que « Enregistrer » ecrit : remis a l'identique a la fin (valeur, ou ligne absente) */
const CLES = ['KEY_SAUVEGARDE_DOSSIER', 'KEY_SAUVEGARDE_COPIE', 'KEY_SAUVEGARDE_ACTIVE', 'KEY_SAUVEGARDE_GARDER_HEURES', 'KEY_SAUVEGARDE_GARDER_JOURS',
  'KEY_SAUVEGARDE_HORAIRES', 'KEY_SAUVEGARDE_POSTE'];
/* lignes entieres (toutes les colonnes : section, dates...), sans troncature (retour de Codex n° 2) */
const COLONNES = q("SELECT GROUP_CONCAT(CONCAT('IFNULL(HEX(', column_name, \"), '~')\") ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 't_parameters'");
const photo = () => q("SET SESSION group_concat_max_len = 16777216; SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', " + COLONNES + ") ORDER BY str_KEY SEPARATOR '\n'), '') FROM t_parameters WHERE str_KEY IN ('" + CLES.join("','") + "')");
const COPIE = 'e2e_sauvegarde_defaut_0912';
const valeur = () => q(`SELECT IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${CLE}'), 'ABSENT')`);
const sauvegardes = () => q("SELECT COUNT(*) FROM t_sauvegarde");

(async () => {
  /* horaires verifies AVANT toute ecriture (droit, reglage) : un arret ici ne laisse rien (retour de Codex du 09/12) */
  if (q("SELECT IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_SAUVEGARDE_HORAIRES'), '')") !== '') {
    ok('Préparation : horaires de sauvegarde vides (sinon le test pourrait déclencher une vraie sauvegarde)', false);
    process.exit(1);
  }
  droit.remettre();
  /* copie des lignes entieres, remises telles quelles ; un test interrompu est repare au lancement suivant */
  exec(`CREATE TABLE IF NOT EXISTS ${COPIE} AS SELECT * FROM t_parameters WHERE 1 = 0;`
    + ` INSERT IGNORE INTO t_parameters SELECT * FROM ${COPIE}; DROP TABLE ${COPIE};`
    + ` CREATE TABLE ${COPIE} AS SELECT * FROM t_parameters WHERE str_KEY IN ('` + CLES.join("','") + "')");
  const photoAvant = photo(), nSauv = sauvegardes();
  /* base partagee : un autre Payara d'une version precedente lit « absent » comme « active » et sauvegarderait a son
     passage de hh:05 (horaires vides). Le reglage n'est retire qu'entre hh:10 et hh:50, horaires vides seulement. */
  while (new Date().getMinutes() < 10 || new Date().getMinutes() > 50) {
    console.log('      attente de hh:10 (passage de la sauvegarde horaire à hh:05)');
    await new Promise((r) => setTimeout(r, 30000));
  }
  const dialogues = [], err = [], reponses = [];
  let b = null;
  try {
    /* droit, reglage retire et navigateur DANS le bloc protege : un echec au lancement remet tout */
    droit.accorder();
    exec(`DELETE FROM t_parameters WHERE str_KEY = '${CLE}'`); /* installation neuve : reglage jamais pose */
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    p.on('pageerror', (e) => err.push(String(e.message)));
    p.on('response', async (r) => { if (/support\/sauvegardes\/etat/.test(r.url()) && r.request().method() === 'GET') { try { reponses.push(JSON.parse(await r.text())); } catch (e) { /* */ } } });
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Stabilité du serveur');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    const S = (sel) => 'supportserveur #ongletSauvegardes ' + sel;
    const ouvrirOnglet = async () => {
      /* un autre onglet puis « Sauvegardes » : l'onglet se recharge comme a l'ouverture */
      await p.locator('.supportserveur .x-tab').filter({ hasText: 'Postes' }).first().click();
      await p.waitForTimeout(800);
      const rep = p.waitForResponse((r) => /support\/sauvegardes\/etat/.test(r.url()) && r.request().method() === 'GET', { timeout: 60000 });
      await p.locator('.supportserveur .x-tab').filter({ hasText: 'Sauvegardes' }).first().click();
      await rep;
      await p.waitForTimeout(800);
    };
    const lireEcran = () => p.evaluate((s) => { const o = Ext.ComponentQuery.query(s)[0];
      return { coche: o.down('#sauvActive').getValue(), etat: o.down('#sauvEtat').getEl().dom.textContent }; }, S(''));
    const enregistrer = async () => {
      const id = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getId(), S('#btnSauvReglages'));
      const rep = p.waitForResponse((r) => /support\/sauvegardes\/reglages/.test(r.url()), { timeout: 30000 });
      await p.click('#' + id);
      await rep;
      await p.waitForTimeout(800);
    };
    const caseActive = async () => p.locator('#' + await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].inputEl.id, S('#sauvActive')));

    /* 1. reglage absent */
    await ouvrirOnglet();
    let e = await lireEcran();
    const api = reponses[reponses.length - 1] || {};
    ok('1. Réglage absent : case « Sauvegarde automatique » décochée', e.coche === false, JSON.stringify(e).slice(0, 300));
    ok('1. Réglage absent : état « sauvegarde automatique coupée »', /sauvegarde automatique coupée/.test(e.etat), e.etat.slice(0, 300));
    ok('1. Rapprochement : API (active = false) = écran', api.active === false && e.coche === api.active, JSON.stringify({ active: api.active }));
    ok('1. Le réglage reste absent tant qu\'on n\'enregistre pas', valeur() === 'ABSENT', valeur());

    /* 2. cocher + Enregistrer (clic seulement si la case n'est pas deja cochee) */
    if (!(await lireEcran()).coche) { await (await caseActive()).click(); }
    await enregistrer();
    ok('2. Case cochée + « Enregistrer » : 1 en base', valeur() === '1', valeur());
    await ouvrirOnglet();
    e = await lireEcran();
    ok('2. Onglet rouvert : case cochée, état « automatique » (écran = base)', e.coche === true && /automatique/.test(e.etat) && !/automatique coupée/.test(e.etat), e.etat.slice(0, 300));

    /* 3. decocher + Enregistrer */
    if ((await lireEcran()).coche) { await (await caseActive()).click(); }
    await enregistrer();
    ok('3. Case décochée + « Enregistrer » : 0 en base', valeur() === '0', valeur());
    await ouvrirOnglet();
    e = await lireEcran();
    ok('3. Onglet rouvert : case décochée, « sauvegarde automatique coupée »', e.coche === false && /automatique coupée/.test(e.etat), e.etat.slice(0, 300));

    /* 4. explication du parametre */
    const expl = q(`SELECT explication FROM parametre_explication WHERE str_KEY = '${CLE}'`);
    ok('4. Explication : absent = traité comme 0 (coupée), seule la valeur 1 l\'active', /"Absent ou autre valeur","Traité comme 0/.test(expl) && !/Traité comme 1/.test(expl), expl.slice(0, 300));
    ok('Aucune fenêtre surgissante', dialogues.length === 0, dialogues.join(' | '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulement sans exception', false, x.stack || x.message);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    exec("DELETE FROM t_parameters WHERE str_KEY IN ('" + CLES.join("','") + "')");
    exec(`INSERT INTO t_parameters SELECT * FROM ${COPIE}; DROP TABLE ${COPIE};`);
    droit.reprendre();
    droit.remettre();
    ok('5. Bilan : réglages de sauvegarde remis exactement comme avant', photo() === photoAvant, photo() + ' / ' + photoAvant);
    ok('5. Bilan : aucune sauvegarde lancée par le test', sauvegardes() === nSauv, sauvegardes() + ' / ' + nSauv);
  }
  const nOk = res.filter((r) => r.c).length;
  console.log('\n' + nOk + '/' + res.length + (nOk === res.length ? ' OK' : ' ECHEC'));
  process.exit(nOk === res.length ? 0 : 1);
})();
