/* DEMANDE DU 10/12, POINT 2 : compte super administrateur dici (migration V8.4.9), mot de passe provisoire a changer a
 * la premiere connexion.
 * Vrai chemin : page de connexion (identifiant, mot de passe, « Se connecter »), puis les deux champs du nouveau mot de
 * passe et « Changer le mot de passe et se connecter » (dans la page, sans fenetre).
 *  - migration : un seul compte dici, un seul role « Super Administrateur », b_CHANGE_PASSWORD = 1, emplacement d'admin ;
 *  - 1re connexion avec le mot de passe provisoire : pas de session, les champs du nouveau mot de passe s'affichent ;
 *  - nouveau mot de passe trop court, puis confirmation differente : refus dans la page, rien d'ecrit en base ;
 *  - nouveau mot de passe valable : session ouverte, b_CHANGE_PASSWORD = 0, empreinte changee ;
 *  - deconnexion, puis mot de passe provisoire : refuse ; nouveau mot de passe : accepte, sans rien demander ;
 *  - bilan : seule la ligne de dici a change (empreinte, drapeau, date), aucun autre compte ni role.
 * Le mot de passe provisoire est lu dans la migration au moment du test ; il n'est jamais affiche ni journalise. A la
 * fin, l'empreinte et le drapeau de dici sont remis comme la migration les a poses.
 * Lancement seul : node src/test/e2e/connexion/test-dici-premiere-connexion-1012.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const BASE = process.env.BASE || 'http://localhost:8080/prestige';
const ID = '90000000000000000010';
const md5 = (s) => crypto.createHash('md5').update(s, 'utf8').digest('hex');
const migration = fs.readFileSync(path.join(__dirname, '../../../main/resources/db/migration/V8.4.9__compte_dici_1012.sql'), 'utf8');
const PROVISOIRE = (migration.match(/MD5\('([^']*)'\)/) || [])[1];
const NOUVEAU = 'Zz-' + crypto.randomBytes(6).toString('hex');
/* empreinte du reste des comptes et des roles, pour le bilan */
const empreinteAutres = () => q("SELECT MD5(GROUP_CONCAT(CONCAT_WS('|', lg_USER_ID, str_PASSWORD, b_CHANGE_PASSWORD, str_STATUT, dt_UPDATED) ORDER BY lg_USER_ID))"
  + " FROM t_user WHERE lg_USER_ID <> '" + ID + "'") + '/' + q("SELECT MD5(GROUP_CONCAT(CONCAT_WS('|', lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID) ORDER BY lg_USER_ROLE_ID)) FROM t_role_user");
const dici = () => { const l = q("SELECT str_PASSWORD, IFNULL(b_CHANGE_PASSWORD, 'NULL'), dt_UPDATED FROM t_user WHERE lg_USER_ID = '" + ID + "'").split('\t'); return { hash: l[0], drapeau: l[1], maj: l[2] }; };

async function page(b) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const p = await ctx.newPage();
  const erreurs = [];
  p.on('pageerror', (e) => erreurs.push(String(e.message)));
  await p.goto(BASE + '/security/index.html', { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#str_login', { timeout: 30000 });
  await p.waitForTimeout(800);
  return { ctx, p, erreurs };
}
async function seConnecter(p, login, mdp) {
  await p.fill('#str_login', login);
  await p.fill('#str_password', mdp);
  const rep = p.waitForResponse((r) => /\/user\/auth$/.test(r.url()), { timeout: 30000 });
  await p.click('#login');
  const r = await rep;
  /* connexion acceptee : la page part aussitot vers l'application, le corps n'est plus lisible */
  return r.json().catch(() => ({ success: r.ok(), navigue: true }));
}
const message = (p) => p.evaluate(() => { const m = document.getElementById('pl-message'); return m && !m.hidden ? m.textContent.trim() : ''; });
const connecte = (p) => p.evaluate(async () => (await (await fetch('../api/v1/app/info', { cache: 'no-store', credentials: 'same-origin' })).json()).connecte);

(async () => {
  const debut = dici();
  const autresAvant = empreinteAutres();
  const b = await ENV_E2E.lancer(chromium);
  try {
    ok('Précondition : mot de passe provisoire lu dans la migration (non affiché)', !!PROVISOIRE);
    /* migration */
    const roles = q("SELECT r.str_NAME FROM t_role_user ru JOIN t_role r ON r.lg_ROLE_ID = ru.lg_ROLE_ID WHERE ru.lg_USER_ID = '" + ID + "'").split('\n').filter(Boolean);
    ok('Migration : un seul compte dici (identifiant 90000000000000000010)', q("SELECT COUNT(*) FROM t_user WHERE str_LOGIN = 'dici' OR lg_USER_ID = '" + ID + "'") === '1');
    ok('Migration : un seul rôle, « Super Administrateur »', roles.length === 1 && /^Super Administrateur/.test(roles[0]), roles.join(','));
    ok('Migration : emplacement et type copiés d\'admin', q("SELECT COUNT(*) FROM t_user a JOIN t_user d ON d.lg_EMPLACEMENT_ID = a.lg_EMPLACEMENT_ID AND d.str_TYPE <=> a.str_TYPE WHERE a.str_LOGIN = 'admin' AND d.lg_USER_ID = '" + ID + "'") === '1');
    ok('Migration : changement obligatoire (b_CHANGE_PASSWORD = 1), empreinte = provisoire', debut.drapeau === '1' && debut.hash === md5(PROVISOIRE || ''), 'drapeau ' + debut.drapeau);

    /* 1re connexion */
    const s1 = await page(b);
    const t0 = Date.now();
    const r1 = await seConnecter(s1.p, 'dici', PROVISOIRE);
    await s1.p.waitForSelector('#pl-changement:not([hidden])', { timeout: 10000 }).catch(() => {});
    const msDemande = Date.now() - t0;
    ok('1re connexion : la session n\'est pas ouverte, le serveur demande le changement', r1.success === false && r1.changerMotDePasse === true && !(await connecte(s1.p)), JSON.stringify({ success: r1.success, changer: r1.changerMotDePasse }));
    const vue = await s1.p.evaluate(() => {
      const bloc = document.getElementById('pl-changement'), r = bloc.getBoundingClientRect(), btn = document.getElementById('pl-changer-mdp').getBoundingClientRect();
      return { visible: !bloc.hidden && r.height > 0, loginCache: getComputedStyle(document.getElementById('login')).display === 'none',
        bouton: btn.bottom <= window.innerHeight + 400 && btn.width > 0, focus: document.activeElement && document.activeElement.id,
        fenetres: Array.from(document.querySelectorAll('dialog, .x-window, [role="dialog"], [role="alertdialog"]')).filter((d) => !d.classList.contains('pl-card')).filter((d) => {
          const b = d.getBoundingClientRect(), st = getComputedStyle(d); return b.width > 0 && b.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; }).length };
    });
    ok('Écran : champs du nouveau mot de passe dans la page, « Se connecter » masqué, curseur sur le nouveau mot de passe, aucune fenêtre', vue.visible && vue.loginCache && vue.focus === 'pl-nouveau-mdp' && vue.fenetres === 0, JSON.stringify(vue));
    ok('Écran : message « mot de passe provisoire » affiché', /provisoire/i.test(await message(s1.p)), await message(s1.p));
    ok('Délai : champs affichés sous 5 s', msDemande < 5000, msDemande + ' ms');

    /* retour Codex n° 2 : la connexion des telephones ne doit pas contourner le changement obligatoire */
    const terminauxAvant = q("SELECT COUNT(*) FROM t_mobile_terminal WHERE lg_USER_ID = '" + ID + "'");
    const rMobile = await s1.p.evaluate(async (c) => (await fetch('../api/v1/mobile/connexion', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: 'dici', motDePasse: c, appareil: 'ZZE2E-DICI-1012', nomAppareil: 'essai' }) })).json(), PROVISOIRE);
    ok('Téléphone : mot de passe provisoire refusé, aucun jeton, aucun appareil enregistré', !rMobile.jeton && rMobile.success !== true
      && /provisoire/i.test(rMobile.msg || rMobile.message || '') && q("SELECT COUNT(*) FROM t_mobile_terminal WHERE lg_USER_ID = '" + ID + "'") === terminauxAvant,
      JSON.stringify({ success: rMobile.success, jeton: !!rMobile.jeton, msg: rMobile.msg || rMobile.message }));

    /* refus dans la page */
    await s1.p.fill('#pl-nouveau-mdp', 'court');
    await s1.p.fill('#pl-confirmer-mdp', 'court');
    await s1.p.click('#pl-changer-mdp');
    await s1.p.waitForTimeout(500);
    ok('Nouveau mot de passe trop court : refus dans la page, rien d\'écrit', /au moins 8/.test(await message(s1.p)) && dici().hash === debut.hash, await message(s1.p));
    await s1.p.fill('#pl-nouveau-mdp', NOUVEAU);
    await s1.p.fill('#pl-confirmer-mdp', NOUVEAU + 'x');
    await s1.p.click('#pl-changer-mdp');
    await s1.p.waitForTimeout(500);
    ok('Confirmation différente : refus dans la page, rien d\'écrit', /confirmation/i.test(await message(s1.p)) && dici().hash === debut.hash && dici().drapeau === '1', await message(s1.p));
    /* refus par le serveur (meme regle que la page) : identique au provisoire */
    const rServeur = await s1.p.evaluate(async (c) => (await fetch('../api/v1/user/auth-changer-mot-de-passe', { method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: 'dici', password: c, nouveau: c }) })).json(), PROVISOIRE);
    ok('Serveur : nouveau mot de passe identique au provisoire refusé, rien d\'écrit', rServeur.success === false && dici().hash === debut.hash && !(await connecte(s1.p)), rServeur.message);

    /* changement */
    await s1.p.fill('#pl-confirmer-mdp', NOUVEAU);
    const nav = s1.p.waitForURL('**/general/**', { timeout: 60000 }).then(() => true).catch(() => false);
    await s1.p.click('#pl-changer-mdp');
    const arrive = await nav;
    const apres = dici();
    ok('Changement : session ouverte, arrivée dans l\'application', arrive && await connecte(s1.p), s1.p.url());
    ok('Base : b_CHANGE_PASSWORD = 0, empreinte = nouveau mot de passe, date de mise à jour changée', apres.drapeau === '0' && apres.hash === md5(NOUVEAU) && apres.hash !== debut.hash && apres.maj !== debut.maj,
      JSON.stringify({ drapeau: apres.drapeau, majChangee: apres.maj !== debut.maj }));
    ok('Aucune erreur JavaScript (1re connexion)', s1.erreurs.length === 0, s1.erreurs.join(' | '));
    await s1.ctx.close();

    /* le provisoire ne donne plus acces */
    const s2 = await page(b);
    const r2 = await seConnecter(s2.p, 'dici', PROVISOIRE);
    await s2.p.waitForTimeout(500);
    ok('Mot de passe provisoire après changement : refusé, pas de session, pas de champ de changement', r2.success === false && !r2.changerMotDePasse && !(await connecte(s2.p))
      && await s2.p.evaluate(() => document.getElementById('pl-changement').hidden), JSON.stringify({ success: r2.success, message: r2.message }));
    await s2.ctx.close();
    const s3 = await page(b);
    const nav3 = s3.p.waitForURL('**/general/**', { timeout: 60000 }).then(() => true).catch(() => false);
    const r3 = await seConnecter(s3.p, 'dici', NOUVEAU);
    const arrive3 = await nav3;
    ok('Nouveau mot de passe : connexion directe, sans nouvelle demande de changement', r3.success === true && !r3.changerMotDePasse && arrive3 && await connecte(s3.p),
      JSON.stringify({ success: r3.success, changer: r3.changerMotDePasse, arrive: arrive3 }));
    await s3.ctx.close();

    /* bilan */
    ok('Bilan : aucun autre compte ni rôle modifié', empreinteAutres() === autresAvant);
    ok('Bilan : toujours un seul compte dici et un seul rôle', q("SELECT COUNT(*) FROM t_user WHERE str_LOGIN = 'dici'") === '1' && q("SELECT COUNT(*) FROM t_role_user WHERE lg_USER_ID = '" + ID + "'") === '1');
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await b.close().catch(() => {});
    /* remise en etat : dici comme la migration l'a pose (mot de passe provisoire, changement obligatoire) */
    if (debut.hash && debut.drapeau !== undefined) q("UPDATE t_user SET str_PASSWORD = '" + debut.hash + "', b_CHANGE_PASSWORD = " + (debut.drapeau === 'NULL' ? 'NULL' : debut.drapeau)
      + (debut.maj && debut.maj !== 'NULL' ? ", dt_UPDATED = '" + debut.maj + "'" : '') + " WHERE lg_USER_ID = '" + ID + "'");
    q("DELETE FROM t_mobile_terminal WHERE lg_USER_ID = '" + ID + "' AND appareil LIKE 'ZZE2E-DICI-%'");
    const fin = dici();
    ok('Remise en état : empreinte, drapeau et date de dici comme avant le test', !!debut.hash && fin.hash === debut.hash && fin.drapeau === debut.drapeau && fin.maj === debut.maj);
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' en échec' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
