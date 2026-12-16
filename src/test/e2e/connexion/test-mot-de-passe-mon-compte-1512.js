/* PLAN DU 15/12, POINT 2 : un utilisateur connecté change son mot de passe dans « Mon compte ».
 *
 * Constat de l'utilisateur : Mon compte (petite flèche en haut à droite), nouveau mot de passe et confirmation,
 * Enregistrer : aucun message, retour au métro ; après la déconnexion, le nouveau mot de passe est refusé. Seule la
 * réinitialisation par un administrateur fonctionne.
 *
 * Jeu d'essai (retiré à la fin) : un utilisateur ZZE2E-MDP (login zze2emdp), rôle du compte d'essai, mot de passe
 * d'essai connu. Aucun mot de passe n'est écrit dans les résultats : les contrôles comparent les empreintes en SQL.
 * Parcours à la souris, comme l'utilisateur :
 *  1. connexion zze2emdp, flèche des options, « Mon compte » ;
 *  2. confirmation différente : refus lisible, rien ne change en base ;
 *  3. moins de 8 caractères : refus lisible, rien ne change en base (avant : boîte d'erreur vide) ;
 *  3 bis. contrôles du serveur, par des demandes envoyées sans l'écran : un compte connecté ne change pas le mot de
 *     passe d'un autre (zze2emdp2) ; un mot de passe de moins de 8 caractères est refusé ;
 *  4. nouveau mot de passe + confirmation, Enregistrer : message de confirmation visible ; en base, l'empreinte est
 *     celle du nouveau mot de passe ; nom et prénom inchangés ; aucun autre utilisateur modifié ;
 *  5. déconnexion par le bouton de l'en-tête ; connexion avec le nouveau mot de passe : acceptée ; avec l'ancien :
 *     refusée (rapprochement écran de connexion = base) ;
 *  6. le journal du serveur ne contient aucun des mots de passe d'essai ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/connexion/test-mot-de-passe-mon-compte-1512.js
 */
const C = require('../audits/commun');
const ENV_E2E = require('../outils/poste');
const fs = require('fs');
const { chromium } = require('playwright-core');
const { ok, q, exec } = C;

const ID = 'ZZE2E-MDP', LOGIN = 'zze2emdp', ID2 = 'ZZE2E-MDP2', LOGIN2 = 'zze2emdp2';
/* mots de passe d'essai (compte jetable cree et retire par le test) */
const ANCIEN = 'Ancien-E2e-15', NOUVEAU = 'Nouveau-E2e-15', COURT = 'Ab-1';
const BASE = process.env.BASE || 'http://localhost:8080/prestige';
const JOURNAL = process.env.SERVER_LOG || '';
const ROLE = q("SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.str_LOGIN = '" + ENV_E2E.LOGIN + "' LIMIT 1");
const empreinte = () => q("SELECT CASE WHEN str_PASSWORD = MD5('" + NOUVEAU + "') THEN 'NOUVEAU' WHEN str_PASSWORD = MD5('" + ANCIEN + "') THEN 'ANCIEN' ELSE 'AUTRE' END"
  + " FROM t_user WHERE lg_USER_ID = '" + ID + "'");
const autres = () => q("SELECT CONCAT(COUNT(*), '|', MD5(GROUP_CONCAT(CONCAT_WS(':', lg_USER_ID, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME) ORDER BY lg_USER_ID))) FROM t_user WHERE lg_USER_ID NOT IN ('" + ID + "', '" + ID2 + "')");
const empreinte2 = () => q("SELECT CASE WHEN str_PASSWORD = MD5('" + ANCIEN + "') THEN 'ANCIEN' ELSE 'AUTRE' END FROM t_user WHERE lg_USER_ID = '" + ID2 + "'");

function retirer() {
  exec(`DELETE FROM t_role_user WHERE lg_USER_ID IN ('${ID}', '${ID2}'); DELETE FROM t_event_log WHERE lg_USER_ID IN ('${ID}', '${ID2}'); DELETE FROM t_user WHERE lg_USER_ID IN ('${ID}', '${ID2}');`);
}

(async () => {
  retirer();
  exec(`INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED, str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID, str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD, int_CONNEXION)`
    + ` SELECT '${ID}', '1', '${LOGIN}', a.str_TYPE, MD5('${ANCIEN}'), NOW(), NOW(), 'ZZE2E', 'Motdepasse', a.lg_Language_ID, a.lg_SKIN_ID, 'enable', 'Tests e2e', 0, 0 FROM t_user a WHERE a.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + ` INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('${ID}', '${ROLE}', '${ID}', NOW());`
    + ` INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED, str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID, str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD, int_CONNEXION)`
    + ` SELECT '${ID2}', '1', '${LOGIN2}', a.str_TYPE, MD5('${ANCIEN}'), NOW(), NOW(), 'ZZE2E', 'Autre', a.lg_Language_ID, a.lg_SKIN_ID, 'enable', 'Tests e2e', 0, 0 FROM t_user a WHERE a.str_LOGIN = '${ENV_E2E.LOGIN}';`);
  ok('Jeu d\'essai : utilisateurs zze2emdp et zze2emdp2 créés avec l\'ancien mot de passe', empreinte() === 'ANCIEN' && empreinte2() === 'ANCIEN', empreinte() + empreinte2());
  const autresAvant = autres();
  const tailleJournal = JOURNAL && fs.existsSync(JOURNAL) ? fs.statSync(JOURNAL).size : 0;

  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  const nouvellePage = async () => {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    return p;
  };
  /* connexion par l'ecran : vrai si l'application s'ouvre */
  const seConnecter = async (p, mdp) => {
    await p.goto(BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', LOGIN); await p.fill('#str_password', mdp); await p.click('#login');
    const entre = await p.waitForURL('**/general/**', { timeout: 25000 }).then(() => true).catch(() => false);
    if (entre) { await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 }); }
    return entre;
  };
  const monCompte = async (p) => {
    await p.waitForFunction(() => window.Ext && Ext.getCmp('commonsettingapp') && Ext.getCmp('commonsettingapp').rendered, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    const bt = await p.evaluate(() => { const r = Ext.getCmp('commonsettingapp').getEl().dom.getBoundingClientRect(); return { x: r.right - 5, y: r.top + r.height / 2 }; });
    await p.mouse.click(bt.x, bt.y);
    await p.waitForSelector('.pft-item:has-text("Mon compte")', { state: 'visible', timeout: 10000 });
    await p.click('.pft-item:has-text("Mon compte")');
    await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('myaccountmanager')[0]; return m && m.isVisible(true) && Ext.getCmp('lg_user_id') && Ext.getCmp('lg_user_id').getValue(); }, null, { timeout: 30000 });
  };
  /* message visible a l'ecran (fenetre, bandeau, toast ou texte sous le bouton), sans le mot de passe */
  const messages = (p) => p.evaluate(() => {
    const t = [];
    document.querySelectorAll('.x-window, .x-message-box, .prestige-toast, .ptoast, [class*="toast"], .mdp-resultat').forEach((e) => {
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden') { t.push(e.innerText.replace(/\s+/g, ' ').trim()); }
    });
    return t.filter(Boolean).join(' | ');
  });
  const fermerBoites = (p) => p.evaluate(() => { Ext.WindowManager.each((w) => { if (w.isVisible() && w.isXType && w.isXType('messagebox')) { w.hide(); } }); });
  const saisir = async (p, mdp, conf) => {
    await p.fill('#' + await p.evaluate(() => Ext.getCmp('str_password').inputEl.dom.id), mdp);
    await p.fill('#' + await p.evaluate(() => Ext.getCmp('str_password_conf').inputEl.dom.id), conf);
    await p.waitForTimeout(300);
    await p.click('#btn_savemyaccountID');
    await p.waitForTimeout(2500);
  };
  try {
    const p = await nouvellePage();
    ok('1. Connexion avec l\'ancien mot de passe', await seConnecter(p, ANCIEN));
    await monCompte(p);
    ok('1. « Mon compte » ouvert par la flèche des options', true);
    /* ergonomie de l'ecran complet « Mon compte » (1280 x 600, 1366 x 768, 1920 x 1080) : champs et bouton Enregistrer */
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: 'myaccountmanager', libelle: '1. Mon compte', zones: { corpsMin: 25 },
      boutons: ['#btn_savemyaccountID'], boutonsRequis: true });

    /* 2. confirmation differente */
    await saisir(p, NOUVEAU, NOUVEAU + 'x');
    let m = await messages(p);
    ok('2. Confirmation différente : refus lisible (« différents »), rien ne change en base', /diff[ée]rent/i.test(m) && empreinte() === 'ANCIEN', m + ' / ' + empreinte());
    await fermerBoites(p);

    /* 3. trop court */
    await saisir(p, COURT, COURT);
    m = await messages(p);
    ok('3. Moins de 8 caractères : refus lisible (« 8 caractères »), rien ne change en base', /8 caract/i.test(m) && empreinte() === 'ANCIEN', m + ' / ' + empreinte());
    await fermerBoites(p);

    /* 3 bis. le serveur se garde seul (demandes envoyees sans l'ecran, depuis la session de zze2emdp) */
    const poster = (corps) => p.evaluate(async (c) => { const r = await fetch('../api/v1/user/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });
      return r.status; }, corps);
    const st1 = await poster({ lgUSERID: ID2, strFIRSTNAME: 'ZZE2E', strLASTNAME: 'Pirate', strPASSWORD: NOUVEAU });
    ok('3 bis. Serveur : un compte connecté ne peut pas changer le mot de passe d\'un autre (zze2emdp2 intact)', st1 >= 400 && empreinte2() === 'ANCIEN'
      && q(`SELECT str_LAST_NAME FROM t_user WHERE lg_USER_ID = '${ID2}'`) === 'Autre', 'HTTP ' + st1 + ' / ' + empreinte2());
    await poster({ lgUSERID: ID, strFIRSTNAME: 'ZZE2E', strLASTNAME: 'Motdepasse', strPASSWORD: COURT });
    ok('3 bis. Serveur : un mot de passe de moins de 8 caractères est refusé, rien ne change', empreinte() === 'ANCIEN', empreinte());
    ok('3 bis. Serveur : le refus du compte d\'un autre est un 403', st1 === 403, 'HTTP ' + st1);

    /* 3 ter. contre-verification de Codex : huit espaces passaient la longueur, etaient enregistres, puis toujours
       refuses a la connexion (mot de passe vide pour l'ecran de connexion) */
    const ESPACES = '        ';
    await saisir(p, ESPACES, ESPACES);
    m = await messages(p);
    ok('3 ter. Huit espaces : refus lisible (« espaces »), rien ne change en base', /espace/i.test(m) && empreinte() === 'ANCIEN', m + ' / ' + empreinte());
    await fermerBoites(p);
    await poster({ lgUSERID: ID, strFIRSTNAME: 'ZZE2E', strLASTNAME: 'Motdepasse', strPASSWORD: ESPACES });
    ok('3 ter. Serveur : un mot de passe fait d\'espaces est refusé, rien ne change', empreinte() === 'ANCIEN', empreinte());

    /* 3 quater. contre-verification de Codex : une reponse 200 qui n'est pas la confirmation du serveur (page de
       connexion apres expiration, reponse vide) ne doit pas afficher « modifié » */
    for (const corps of ['<html><body>Connexion</body></html>', '']) {
      await p.route('**/api/v1/user/account', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, contentType: 'text/html', body: corps }) : r.continue()));
      await saisir(p, NOUVEAU, NOUVEAU);
      m = await messages(p);
      await p.unroute('**/api/v1/user/account');
      ok('3 quater. Réponse 200 ' + (corps ? 'HTML' : 'vide') + ' : pas de « modifié », un refus lisible', !/modifi|enregistrées/i.test(m) && /impossible|refus|non confirm/i.test(m) && empreinte() === 'ANCIEN', m);
      await fermerBoites(p);
    }

    /* 4. changement */
    await saisir(p, NOUVEAU, NOUVEAU);
    m = await messages(p);
    ok('4. Enregistrer : un message confirme le changement du mot de passe', /mot de passe/i.test(m) && /(modifi|chang|enregistr)/i.test(m) && !/erreur|échec/i.test(m), m);
    ok('4. Aucun mot de passe affiché dans le message', !m.includes(NOUVEAU) && !m.includes(ANCIEN));
    ok('4. En base : l\'empreinte est celle du nouveau mot de passe', empreinte() === 'NOUVEAU', empreinte());
    ok('4. Bilan : nom et prénom inchangés', q(`SELECT CONCAT(str_FIRST_NAME, '|', str_LAST_NAME) FROM t_user WHERE lg_USER_ID = '${ID}'`) === 'ZZE2E|Motdepasse');
    ok('4. Bilan : aucun autre utilisateur modifié', autres() === autresAvant);
    await fermerBoites(p);

    /* 5. deconnexion, reconnexion */
    await p.evaluate(() => prestigeHeaderLogout());
    await p.waitForTimeout(500);
    await p.click('.x-message-box .x-btn:has-text("Se déconnecter")').catch(async () => { await p.evaluate(() => Me_header.Deconnexion()); });
    await p.waitForURL('**/index.jsp**', { timeout: 30000 }).catch(() => null);
    ok('5. Déconnexion par l\'en-tête', !/general/.test(p.url()), p.url());
    const p2 = await nouvellePage();
    ok('5. Reconnexion avec le nouveau mot de passe : acceptée', await seConnecter(p2, NOUVEAU), p2.url());
    const p3 = await nouvellePage();
    ok('5. Reconnexion avec l\'ancien mot de passe : refusée', !(await seConnecter(p3, ANCIEN)), p3.url());
    ok('5. Rapprochement : écran de connexion = base (empreinte du nouveau)', empreinte() === 'NOUVEAU');

    /* 6. journal */
    if (JOURNAL && fs.existsSync(JOURNAL)) {
      const fd = fs.openSync(JOURNAL, 'r'), n = fs.statSync(JOURNAL).size - tailleJournal;
      const buf = Buffer.alloc(Math.max(0, n));
      if (n > 0) { fs.readSync(fd, buf, 0, n, tailleJournal); }
      fs.closeSync(fd);
      const t = buf.toString('utf8');
      ok('6. Journal du serveur : aucun mot de passe d\'essai (ni en clair ni l\'empreinte)', ![ANCIEN, NOUVEAU, COURT].some((x) => t.includes(x))
        && !t.includes(q(`SELECT MD5('${NOUVEAU}')`)), n + ' octets lus');
    } else {
      ok('6. Journal du serveur lisible (SERVER_LOG)', false, JOURNAL);
    }
    /* contre-verification de Codex : deux anciennes pages (Mon compte d'avant, connexion mobile) ecrivaient le mot de
       passe recu dans le journal ; aucune page ne doit plus le faire */
    const trace = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? trace(d + '/' + e.name)
      : (/\.jsp$/.test(e.name) && /(info|debug|println)\s*\(.*\bstr_PASSWORD\b/i.test(fs.readFileSync(d + '/' + e.name, 'latin1')) ? [d + '/' + e.name] : [])));
    const fautifs = trace('src/main/webapp/webservices');
    ok('6. Aucune page JSP n\'écrit le mot de passe reçu dans le journal', fautifs.length === 0, fautifs.join(', '));
    ok('6. Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    retirer();
    ok('Nettoyage : utilisateurs d\'essai retirés, autres utilisateurs intacts', q(`SELECT COUNT(*) FROM t_user WHERE lg_USER_ID IN ('${ID}', '${ID2}')`) === '0' && autres() === autresAvant);
    process.exit(C.bilan() ? 1 : 0);
  }
})();
