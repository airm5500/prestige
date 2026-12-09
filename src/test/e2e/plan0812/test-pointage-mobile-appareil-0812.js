/* Plan du 08/12, point 3, retour du 09/12 : pointage mobile, c'est l'APPAREIL qui est autorise.
 *
 * Chacun peut badger avec son propre telephone, ou tous avec un terminal commun (ex. Sunmi P3) ou l'on se connecte et
 * se deconnecte a tour de role. Un terminal deja autorise ne redemande pas d'autorisation quand une autre personne s'y
 * connecte ; « Retirer » et « Réactiver » valent pour l'appareil (tous les comptes) ; colonne « Adresse IP » apres
 * « Appareil ».
 *
 * Jeu d'essai (marque ZZE2E) : trois comptes copies du compte d'essai, un terminal commun, un telephone personnel.
 * Controles : statut en base, reponse du telephone (moi, pointage), ecran RH (boutons, colonne IP = base), bilan
 * avant / apres (seules les lignes des comptes d'essai), ergonomie 1280x600 et 1920x1080, aucune erreur JavaScript.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const URL = (process.env.BASE || 'http://localhost:8080/prestige');
const API = URL + '/api/v1/mobile/';
const TERMINAL = 'zze2e-terminal-commun', PERSO = 'zze2e-telephone-perso';
const COMPTES = [1, 2, 3].map((i) => ({ id: 'ZZE2E-MOBU-' + i, login: 'zze2e_mob' + i }));
const IDS = COMPTES.map((c) => "'" + c.id + "'").join(',');

async function appel(chemin, o) {
  o = o || {};
  const h = {};
  if (o.jeton) { h.Authorization = 'Bearer ' + o.jeton; }
  let body;
  if (o.json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(o.json); }
  const r = await fetch(API + chemin, { method: o.method || 'GET', headers: h, body });
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch (e) { /* */ }
  return { statut: r.status, j: j || {}, t };
}
const connexion = (i, appareil, nom) => appel('connexion', { method: 'POST', json: { login: COMPTES[i].login, motDePasse: 'e2etest', appareil, nomAppareil: nom } });

function nettoyer() {
  exec(`DELETE FROM t_mobile_terminal WHERE lg_USER_ID IN (${IDS}) OR appareil IN ('${TERMINAL}', '${PERSO}');`
    + `DELETE FROM t_employe WHERE lg_USER_ID IN (${IDS});`
    + `DELETE FROM t_user WHERE lg_USER_ID IN (${IDS});`);
}
const autres = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(id, ':', statut) ORDER BY id), '') FROM t_mobile_terminal WHERE lg_USER_ID NOT IN (${IDS})`);

(async () => {
  nettoyer();
  const autresAvant = autres(), employesAvant = q('SELECT COUNT(*) FROM t_employe');
  let b = null;
  const err = [];
  try {
    /* comptes d'essai : copies du compte d'essai (meme mot de passe), sans role (le telephone n'en a pas besoin) */
    exec(COMPTES.map((c, i) => `CREATE TEMPORARY TABLE zze2e_u AS SELECT * FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
      + ` UPDATE zze2e_u SET lg_USER_ID = '${c.id}', str_LOGIN = '${c.login}', str_FIRST_NAME = 'ZZE2E', str_LAST_NAME = 'Mobile ${i + 1}', str_STATUT = 'enable';`
      + ' INSERT INTO t_user SELECT * FROM zze2e_u; DROP TEMPORARY TABLE zze2e_u;').join(''));
    const statut = (i, app) => q(`SELECT statut FROM t_mobile_terminal WHERE lg_USER_ID = '${COMPTES[i].id}' AND appareil = '${app}'`);

    /* 1. premier compte sur le terminal commun : en attente */
    let r1 = await connexion(0, TERMINAL, 'ZZE2E Sunmi P3');
    ok('Compte 1 sur le terminal commun : connecté, en attente d\'autorisation', r1.j.success === true && statut(0, TERMINAL) === 'EN_ATTENTE'
      && r1.j.appareil && r1.j.appareil.autorise === false, r1.t.slice(0, 300));

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(String(e.message)));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && Ext.ComponentQuery.query('navigation').length
      && Ext.ComponentQuery.query('navigation')[0].getStore()._menuCharge, null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('rhmanager', {}));
    await p.waitForFunction(() => Ext.ComponentQuery.query('rhmanager').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2500);
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #ongletMobile')[0].tab.getId()));
    await p.waitForTimeout(2500);
    const grille = await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0].getId());
    const actualiser = async () => { await p.evaluate(() => { Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0].getStore().load(); }); await p.waitForTimeout(1500); };
    const ligne = (login) => p.evaluate((l) => { const g = Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0]; const r = g.getStore().findRecord('login', l, 0, false, true, true);
      return r ? { data: r.data, texte: g.getView().getNode(r).textContent, cellules: [...g.getView().getNode(r).querySelectorAll('td')].map((c) => c.textContent.trim()) } : null; }, login);

    /* 2. colonne Adresse IP apres Appareil, valeur = base */
    const entetes = await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0].getView().getHeaderCt().getVisibleGridColumns().map((c) => c.text));
    ok('Colonnes : « Adresse IP » juste après « Appareil »', entetes.indexOf('Adresse IP') === entetes.indexOf('Appareil') + 1, JSON.stringify(entetes));
    const l1 = await ligne(COMPTES[0].login);
    const ipBase = q(`SELECT derniere_adresse FROM t_mobile_terminal WHERE lg_USER_ID = '${COMPTES[0].id}'`);
    ok('Adresse IP affichée = adresse de la dernière connexion en base', !!l1 && ipBase.length > 0 && l1.cellules[entetes.indexOf('Adresse IP')] === ipBase, JSON.stringify([ipBase, l1 && l1.cellules]));

    /* 3. « Autoriser » a l'ecran (clic) : le terminal est autorise */
    await p.click(`#${grille} tr:has-text("${COMPTES[0].login}") .rh-bouton-autoriser`); await p.waitForTimeout(1800);
    ok('Bouton « Autoriser » : terminal commun autorisé (compte 1)', statut(0, TERMINAL) === 'ACTIF');

    /* 4. deuxieme et troisieme comptes sur le meme terminal : autorises sans nouvelle validation */
    const r2 = await connexion(1, TERMINAL, 'ZZE2E Sunmi P3');
    ok('Compte 2 sur le terminal déjà autorisé : autorisé d\'emblée, sans validation', r2.j.success === true && statut(1, TERMINAL) === 'ACTIF' && r2.j.appareil && r2.j.appareil.autorise === true, r2.t.slice(0, 300));
    const moi2 = await appel('moi', { jeton: r2.j.jeton });
    ok('Compte 2 : le téléphone se dit autorisé (moi)', moi2.j.appareil && moi2.j.appareil.autorise === true && moi2.j.appareil.statut === 'ACTIF', moi2.t.slice(0, 300));
    const r3 = await connexion(2, TERMINAL, 'ZZE2E Sunmi P3');
    ok('Compte 3 sur le terminal : autorisé d\'emblée', r3.j.success === true && statut(2, TERMINAL) === 'ACTIF', r3.t.slice(0, 200));
    ok('Autorisation héritée : « autorisé par » repris du terminal', q(`SELECT COUNT(DISTINCT autorise_par) FROM t_mobile_terminal WHERE appareil = '${TERMINAL}' AND autorise_par IS NOT NULL`) === '1'
      && q(`SELECT COUNT(*) FROM t_mobile_terminal WHERE appareil = '${TERMINAL}' AND autorise_le IS NOT NULL`) === '3');
    /* telephone personnel du compte 3 : un autre appareil, a autoriser */
    const r3p = await connexion(2, PERSO, 'ZZE2E téléphone perso');
    ok('Compte 3 sur son propre téléphone : nouvel appareil, en attente', r3p.j.success === true && statut(2, PERSO) === 'EN_ATTENTE', r3p.t.slice(0, 200));
    await actualiser();
    const titre = await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0].title);
    ok('Titre : seul le téléphone personnel est en attente', /1 en attente/.test(titre), titre);

    /* 5. « Retirer » sur une ligne du terminal : retire pour tous ses comptes, le telephone perso n'est pas touche */
    await p.click(`#${grille} tr:has-text("${COMPTES[1].login}"):has-text("ZZE2E Sunmi P3") .rh-bouton-retirer`); await p.waitForTimeout(1800);
    ok('« Retirer » : le terminal est retiré pour les 3 comptes', [0, 1, 2].every((i) => statut(i, TERMINAL) === 'REVOQUE') && statut(2, PERSO) === 'EN_ATTENTE');
    const moi1 = await appel('moi', { jeton: r1.j.jeton });
    ok('Terminal retiré : le jeton du compte 1 est refusé', moi1.statut === 401, moi1.statut);
    const r1b = await connexion(0, TERMINAL, 'ZZE2E Sunmi P3');
    ok('Terminal retiré : reconnexion refusée', r1b.j.success === false && /retiré/.test(r1b.j.message || ''), r1b.t.slice(0, 200));
    await actualiser();
    /* 6. « Réactiver » : de nouveau autorise pour tous */
    await p.click(`#${grille} tr:has-text("${COMPTES[0].login}"):has-text("ZZE2E Sunmi P3") .rh-bouton-reactiver`); await p.waitForTimeout(1800);
    ok('« Réactiver » : le terminal est de nouveau autorisé pour les 3 comptes', [0, 1, 2].every((i) => statut(i, TERMINAL) === 'ACTIF'));
    const moi1b = await appel('moi', { jeton: r1.j.jeton });
    ok('Terminal réactivé : le jeton du compte 1 est accepté', moi1b.statut === 200 && moi1b.j.appareil && moi1b.j.appareil.autorise === true, moi1b.statut);
    await actualiser();
    const lignes = await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0].getStore().getRange().filter((r) => /^zze2e_mob/.test(r.get('login'))).map((r) => r.get('login') + '|' + r.get('statut') + '|' + r.get('adresse')));
    const enBase = q(`SELECT GROUP_CONCAT(CONCAT(u.str_LOGIN, '|', t.statut, '|', t.derniere_adresse) ORDER BY u.str_LOGIN, t.statut) FROM t_mobile_terminal t JOIN t_user u ON u.lg_USER_ID = t.lg_USER_ID WHERE t.lg_USER_ID IN (${IDS})`);
    ok('Écran = base : 4 lignes (3 comptes sur le terminal, 1 téléphone perso), statut et adresse IP', lignes.length === 4 && lignes.slice().sort().join(',') === enBase.split(',').sort().join(','), JSON.stringify([lignes, enBase]));

    /* 7. ergonomie */
    for (const [w, h] of [[1280, 600], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(900);
      const e = await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0];
        const ent = [...g.getEl().dom.querySelectorAll('.x-column-header-inner')].filter((x) => /Adresse IP/.test(x.textContent));
        const btn = [...g.getEl().dom.querySelectorAll('.rh-bouton-ligne')].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 0);
        return { entete: ent.length === 1 && ent[0].scrollWidth <= ent[0].clientWidth + 1, boutons: btn.length > 0 && btn.every((r) => r.right <= innerWidth) }; });
      ok(`Ergonomie ${w}×${h} : titre « Adresse IP » lisible, boutons d'action dans l'écran`, e.entete && e.boutons, JSON.stringify(e));
    }
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    nettoyer();
    ok('Bilan : téléphones des autres comptes inchangés (id et statut)', autres() === autresAvant);
    ok('Bilan : comptes, employés et appareils d\'essai retirés', q(`SELECT COUNT(*) FROM t_user WHERE lg_USER_ID IN (${IDS})`) === '0'
      && q('SELECT COUNT(*) FROM t_employe') === employesAvant && q(`SELECT COUNT(*) FROM t_mobile_terminal WHERE appareil IN ('${TERMINAL}', '${PERSO}')`) === '0');
    if (b) { await b.close(); }
  }
  const ko = res.filter((r) => !r.c).length;
  console.log(`\n${res.length - ko}/${res.length} PASS`);
  process.exit(ko ? 1 : 0);
})();
