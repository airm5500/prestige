/* RETOUR DU 15/12 (plan du 15/12, point 2) : la longueur minimale des mots de passe est un paramètre de l'officine.
 *
 * Demande de l'utilisateur : « je souhaite même un paramètre pour la longueur des mots de passe ». Jusqu'ici 8, codé en
 * dur à quatre endroits (Mon compte, création d'un utilisateur, réinitialisation par un administrateur, mot de passe
 * provisoire à la connexion) ; le serveur ne contrôlait aucune longueur à la création.
 *
 * Jeu d'essai (retiré à la fin, marque ZZE2E) : utilisateur zze2elmdp (mot de passe d'essai connu) ; utilisateur
 * zze2elmdpc créé par l'écran. Le paramètre KEY_MDP_LONGUEUR_MIN est remis à sa valeur d'avant le test. Aucun mot de
 * passe n'est écrit dans les résultats : les contrôles comparent les empreintes en SQL.
 * Parcours à la souris, comme l'utilisateur :
 *  1. le paramètre existe (migration V8.6.8), 8 par défaut, rubrique « Journaux, surveillance et support » ;
 *     administrateur : Gestion des fichiers > Paramétrage général, recherche, crayon : 3 refusé, « douze » refusé
 *     (rien ne change en base), 12 accepté (base = 12, liste = 12) ;
 *  2. Gestion des utilisateurs > Utilisateurs, « Réinitialiser mot de passe » de zze2elmdp : 10 caractères refusés
 *     (message « 12 caractères »), 12 acceptés ; base = empreinte du mot de passe de 12 ;
 *  3. « Créer » : 10 caractères refusés à l'écran (12 dans le message) ; le serveur refuse seul 10 caractères ;
 *     12 caractères : l'utilisateur est créé, base = empreinte ;
 *  4. zze2elmdp se connecte (12 caractères), Mon compte : 10 refusés (« 12 caractères »), 12 acceptés ; le serveur
 *     refuse seul 10 ; rapprochement connexion = base ;
 *  5. mot de passe provisoire : la page de connexion annonce « Au moins 12 caractères », refuse 10, le serveur refuse
 *     seul 10, puis 12 ouvre la session ;
 *  6. paramètre remis à 8 par l'écran : la règle lue par les écrans repasse à 8 ; ergonomie des écrans Paramétrage
 *     général et Utilisateurs ; journal du serveur sans aucun mot de passe ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/connexion/test-longueur-mot-de-passe-parametre-1512.js
 */
const C = require('../audits/commun');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const fs = require('fs');
const { chromium } = require('playwright-core');
const { ok, q, exec } = C;

const CLE = 'KEY_MDP_LONGUEUR_MIN';
const ID = 'ZZE2E-LMDP', LOGIN = 'zze2elmdp', LOGIN_C = 'zze2elmdpc';
/* mots de passe d'essai (comptes jetables crees et retires par le test) : 10 et 12 caracteres */
const ANCIEN = 'Ancien-E2e-1512', DIX = 'Dix-E2e-10', DOUZE = 'Douze-E2e-12', DOUZE_B = 'DouzeB-E2e12', DOUZE_C = 'DouzeC-E2e12';
const BASE = process.env.BASE || 'http://localhost:8080/prestige';
const JOURNAL = process.env.SERVER_LOG || '';
const ROLE = q("SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.str_LOGIN = '" + ENV_E2E.LOGIN + "' LIMIT 1");
const ORIGINE = q(`SELECT IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${CLE}'), 'ABSENT')`);
const valeurBase = () => q(`SELECT IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${CLE}'), 'ABSENT')`);
const empreinte = (login) => q(`SELECT IFNULL((SELECT CASE str_PASSWORD WHEN MD5('${ANCIEN}') THEN 'ANCIEN' WHEN MD5('${DIX}') THEN 'DIX'`
  + ` WHEN MD5('${DOUZE}') THEN 'DOUZE' WHEN MD5('${DOUZE_B}') THEN 'DOUZE_B' WHEN MD5('${DOUZE_C}') THEN 'DOUZE_C' ELSE 'AUTRE' END`
  + ` FROM t_user WHERE str_LOGIN = '${login}' AND str_STATUT = 'enable' LIMIT 1), 'ABSENT')`);
const autres = () => q(`SELECT CONCAT(COUNT(*), '|', MD5(GROUP_CONCAT(CONCAT_WS(':', lg_USER_ID, str_PASSWORD) ORDER BY lg_USER_ID))) FROM t_user WHERE str_LOGIN NOT IN ('${LOGIN}', '${LOGIN_C}')`);

function retirer() {
  exec(`DELETE FROM t_role_user WHERE lg_USER_ID IN (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN IN ('${LOGIN}', '${LOGIN_C}'));`
    + ` DELETE FROM t_event_log WHERE lg_USER_ID IN (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN IN ('${LOGIN}', '${LOGIN_C}'));`
    + ` DELETE FROM t_user WHERE str_LOGIN IN ('${LOGIN}', '${LOGIN_C}');`);
}
/* ancien code : la creation a 10 caracteres passait ; le compte cree est retire avant l'essai a 12 */
function retirerCree() {
  exec(`DELETE FROM t_role_user WHERE lg_USER_ID IN (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${LOGIN_C}');`
    + ` DELETE FROM t_user WHERE str_LOGIN = '${LOGIN_C}';`);
}
function remettreParametre() {
  exec(ORIGINE === 'ABSENT' ? `DELETE FROM t_parameters WHERE str_KEY = '${CLE}'` : `UPDATE t_parameters SET str_VALUE = '${ORIGINE}' WHERE str_KEY = '${CLE}'`);
}

(async () => {
  retirer();
  ok('1. Le paramètre ' + CLE + ' existe en base (migration V8.6.8), 8 par défaut', ORIGINE === '8', ORIGINE);
  if (ORIGINE === 'ABSENT') {
    /* ancien code : la ligne est posee pour que le reste du parcours montre le comportement */
    exec(`INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED) VALUES ('${CLE}', '8', 'ZZE2E longueur', 'CUSTOMER', 'enable', NOW())`);
  }
  exec(`INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED, str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID, str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD, int_CONNEXION)`
    + ` SELECT '${ID}', '1', '${LOGIN}', a.str_TYPE, MD5('${ANCIEN}'), NOW(), NOW(), 'ZZE2E', 'Longueur', a.lg_Language_ID, a.lg_SKIN_ID, 'enable', 'Tests e2e', 0, 0 FROM t_user a WHERE a.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + ` INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('${ID}', '${ROLE}', '${ID}', NOW());`);
  ok('Jeu d\'essai : utilisateur zze2elmdp créé avec l\'ancien mot de passe', empreinte(LOGIN) === 'ANCIEN', empreinte(LOGIN));
  const autresAvant = autres();
  const tailleJournal = JOURNAL && fs.existsSync(JOURNAL) ? fs.statSync(JOURNAL).size : 0;

  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  const nouvellePage = async () => {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    return p;
  };
  /* textes visibles des boites de message ExtJS et du resultat sous le bouton de Mon compte */
  const messages = (p) => p.evaluate(() => {
    const t = [];
    document.querySelectorAll('.x-message-box, .mdp-resultat, #pl-message').forEach((e) => {
      const r = e.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden') { t.push(e.innerText.replace(/\s+/g, ' ').trim()); }
    });
    return t.filter(Boolean).join(' | ');
  });
  const fermerBoites = async (p) => {
    const bt = p.locator('.x-message-box .x-btn:visible').first();
    if (await bt.count()) { await bt.click().catch(() => {}); }
    await p.waitForTimeout(300);
  };
  const champId = (p, requete) => p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; return c ? c.inputEl.dom.id : null; }, requete);
  const taper = async (p, requete, texte) => { const id = await champId(p, requete); await p.click('#' + id); await p.fill('#' + id, texte); };

  try {
    const p = await nouvellePage();
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* 1. Parametrage general : recherche, crayon */
    await V.ouvrirEcran(p, await V.menuParent(p, 'parametermanager'), 'Paramétrage général', 'parametermanager');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('parametermanager')[0]; return g && g.rendered && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const chercher = async () => {
      await p.click('#rechecher input', { clickCount: 3 });
      await p.keyboard.type('LONGUEUR_MIN', { delay: 20 });
      const charge = p.evaluate(() => new Promise((fin) => { const g = Ext.ComponentQuery.query('parametermanager')[0]; g.getStore().on('load', () => fin(true), null, { single: true }); setTimeout(() => fin(false), 20000); }));
      await p.keyboard.press('Enter');
      await charge;
      await p.waitForTimeout(600);
    };
    /* ergonomie de l'ecran complet, liste entiere (aucune disposition touchee : defauts preexistants listes a part) */
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: 'parametermanager', libelle: '6. Paramétrage général',
      connus: [{ re: '^GridparametreID : titre de colonne coupe « (Num\\.Ligne|Activation) » : ', pourquoi: 'titres de colonnes préexistants, écran non modifié' }] });
    await chercher();
    const ligne = () => p.evaluate((cle) => { const g = Ext.ComponentQuery.query('parametermanager')[0], r = g.getStore().findRecord('str_KEY', cle, 0, false, true, true);
      return r ? { valeur: String(r.get('str_VALUE')), rubrique: r.get('rubrique') } : null; }, CLE);
    let l = await ligne();
    ok('1. Écran : le paramètre est listé, valeur 8, rubrique « surveillance et support »', l && l.valeur === '8' && l.rubrique === 'SURVEILLANCE', JSON.stringify(l));
    const regler = async (valeur) => {
      const id = await p.evaluate((cle) => { const g = Ext.ComponentQuery.query('parametermanager')[0], r = g.getStore().findRecord('str_KEY', cle, 0, false, true, true);
        const i = g.getView().getNode(r).querySelector('img[data-qtip="Editer une parametre"]'); i.id = i.id || 'e2e-crayon'; return i.id; }, CLE);
      await p.click('#' + id);
      await p.waitForFunction(() => Ext.getCmp('str_VALUE') && Ext.getCmp('str_VALUE').isVisible(true), null, { timeout: 15000 });
      await taper(p, '#str_VALUE', valeur);
      await p.locator('.x-window:visible .x-btn:has-text("Enregistrer")').last().click();
      await p.waitForTimeout(2500);
      const m = await messages(p);
      await fermerBoites(p);
      return m;
    };
    let m = await regler('3');
    ok('1. Valeur 3 : refus lisible (« de 4 à 64 »), rien ne change en base', /4 à 64/.test(m) && valeurBase() === '8', m + ' / ' + valeurBase());
    m = await regler('douze');
    ok('1. Valeur « douze » : refus lisible, rien ne change en base', /4 à 64/.test(m) && valeurBase() === '8', m + ' / ' + valeurBase());
    m = await regler('65');
    ok('1. Valeur 65 : refus lisible, rien ne change en base', /4 à 64/.test(m) && valeurBase() === '8', m + ' / ' + valeurBase());
    /* contre-verification de Codex : autres routes d'ecriture du parametre (ancienne page, cle en minuscules) */
    const posterParam = (url, champs) => p.evaluate(async ([u, c]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(c).toString() });
      return r.text(); }, [url, champs]);
    await posterParam('../webservices/sm_user/parameter/ws_transaction.jsp?mode=update', { str_KEY: CLE, str_VALUE: '3', str_DESCRIPTION: 'x' });
    ok('1. Ancienne page des paramètres : 3 est refusé, rien ne change en base', valeurBase() === '8', valeurBase());
    if (valeurBase() !== '8') { exec(`UPDATE t_parameters SET str_VALUE = '8' WHERE str_KEY = '${CLE}'`); }
    await posterParam('../api/v1/app-params/update', { str_KEY: CLE.toLowerCase(), str_VALUE: '3', str_DESCRIPTION: 'x' });
    ok('1. Clé en minuscules : 3 est refusé, rien ne change en base', valeurBase() === '8', valeurBase());
    if (valeurBase() !== '8') { exec(`UPDATE t_parameters SET str_VALUE = '8' WHERE str_KEY = '${CLE}'`); }
    m = await regler('12');
    ok('1. Valeur 12 : acceptée, base = 12', valeurBase() === '12', m + ' / ' + valeurBase());
    await chercher();
    l = await ligne();
    ok('1. Rapprochement : liste de l\'écran = base (12)', l && l.valeur === '12', JSON.stringify(l));

    /* 2. reinitialisation par un administrateur */
    await V.ouvrirEcran(p, 'GESTION DES UTILISATEURS', 'Utilisateurs', 'usermanager');
    await p.waitForFunction(() => { const g = Ext.getCmp('usermanagerID'); return g && g.rendered && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    const chercherUtilisateur = async (login) => {
      await taper(p, '#TXT_SEARCH', login);
      const charge = p.evaluate(() => new Promise((fin) => { Ext.getCmp('usermanagerID').getStore().on('load', () => fin(true), null, { single: true }); setTimeout(() => fin(false), 20000); }));
      await p.keyboard.press('Enter');
      await charge;
      await p.waitForTimeout(600);
    };
    await chercherUtilisateur(LOGIN);
    const reinitialiser = async (mdp) => {
      const id = await p.evaluate((login) => { const g = Ext.getCmp('usermanagerID'), r = g.getStore().findRecord('str_LOGIN', login, 0, false, true, true);
        const i = r && g.getView().getNode(r).querySelector('img[data-qtip="Reinitialiser Mot de passe"]'); if (!i) { return null; } i.id = i.id || 'e2e-reinit'; return i.id; }, LOGIN);
      if (!id) { throw new Error('Ligne zze2elmdp ou bouton de réinitialisation absent'); }
      await p.click('#' + id);
      await p.waitForFunction(() => Ext.getCmp('str_PASSWORDnew') && Ext.getCmp('str_PASSWORDnew').isVisible(true), null, { timeout: 15000 });
      await taper(p, '#str_PASSWORDnew', mdp);
      await taper(p, '#str_PASSWORDn', mdp);
      await p.locator('.x-window:visible .x-btn:has-text("Enregistrer")').last().click();
      await p.waitForTimeout(2500);
      const t = await messages(p);
      await fermerBoites(p);
      const w = await p.evaluate(() => { const f = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && x.down && x.down('#str_PASSWORDnew'))[0]; if (f) { f.close(); } return !!f; });
      return { t, fenetreRestee: w };
    };
    let r = await reinitialiser(DIX);
    ok('2. Réinitialisation, 10 caractères : refus lisible (« 12 caractères »), rien ne change en base', /12 caract/.test(r.t) && empreinte(LOGIN) === 'ANCIEN', r.t + ' / ' + empreinte(LOGIN));
    if (!/general/.test(p.url())) { throw new Error('page quittée'); }
    await V.ouvrirEcran(p, 'GESTION DES UTILISATEURS', 'Utilisateurs', 'usermanager');
    await p.waitForFunction(() => { const g = Ext.getCmp('usermanagerID'); return g && g.rendered && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await chercherUtilisateur(LOGIN);
    r = await reinitialiser(DOUZE);
    ok('2. Réinitialisation, 12 caractères : acceptée, base = empreinte du nouveau', empreinte(LOGIN) === 'DOUZE', r.t + ' / ' + empreinte(LOGIN));
    /* le serveur se garde seul */
    const posterForm = (url, champs) => p.evaluate(async ([u, c]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(c).toString() });
      return r.text(); }, [url, champs]);
    const repReinit = await posterForm('../api/v1/utilisateurs/update-password', { lg_USER_ID: ID, str_PASSWORD: DIX });
    ok('2. Serveur : une réinitialisation de 10 caractères est refusée seule (motif « 12 caractères »), rien ne change', empreinte(LOGIN) === 'DOUZE' && /12 caract/.test(repReinit), empreinte(LOGIN) + ' / ' + repReinit.slice(0, 160));
    /* contre-verification de Codex : double clic sur Enregistrer pendant la lecture de la regle : un seul envoi */
    const envois = [];
    const compter = (rq) => { if (/update-password/.test(rq.url()) && rq.method() === 'POST') { envois.push(rq.url()); } };
    p.on('request', compter);
    await V.ouvrirEcran(p, 'GESTION DES UTILISATEURS', 'Utilisateurs', 'usermanager');
    await p.waitForFunction(() => { const g = Ext.getCmp('usermanagerID'); return g && g.rendered && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await chercherUtilisateur(LOGIN);
    await p.route('**/api/v1/user/mot-de-passe-regle', async (rt) => { await new Promise((f) => setTimeout(f, 800)); await rt.continue(); });
    {
      const id = await p.evaluate((login) => { const g = Ext.getCmp('usermanagerID'), r = g.getStore().findRecord('str_LOGIN', login, 0, false, true, true);
        const i = g.getView().getNode(r).querySelector('img[data-qtip="Reinitialiser Mot de passe"]'); i.id = i.id || 'e2e-reinit'; return i.id; }, LOGIN);
      await p.click('#' + id);
      await p.waitForFunction(() => Ext.getCmp('str_PASSWORDnew') && Ext.getCmp('str_PASSWORDnew').isVisible(true), null, { timeout: 15000 });
      await taper(p, '#str_PASSWORDnew', DOUZE);
      await taper(p, '#str_PASSWORDn', DOUZE);
      await p.locator('.x-window:visible .x-btn:has-text("Enregistrer")').last().dblclick();
      await p.waitForTimeout(3500);
      await fermerBoites(p);
    }
    await p.unroute('**/api/v1/user/mot-de-passe-regle');
    p.off('request', compter);
    ok('2. Double clic sur Enregistrer (règle lente à lire) : un seul envoi', envois.length === 1 && empreinte(LOGIN) === 'DOUZE', envois.length + ' envoi(s) / ' + empreinte(LOGIN));
    await p.evaluate(() => { const f = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && x.down && x.down('#str_PASSWORDnew'))[0]; if (f) { f.close(); } });

    /* 3. creation d'un utilisateur */
    await p.waitForFunction(() => { const g = Ext.getCmp('usermanagerID'); return g && g.rendered; }, null, { timeout: 30000 });
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: '#usermanagerID', libelle: '6. Utilisateurs',
      connus: [{ re: '^usermanagerID : titre de colonne coupe « Heure\\.Dern\\.Connex » : ', tailles: ['1280x600'], pourquoi: 'titre préexistant, 1 px, écran non modifié' }] });
    const ouvrirCreation = async () => {
      await p.locator('#usermanagerID .x-btn:has-text("Creer")').first().click();
      await p.waitForFunction(() => Ext.getCmp('str_LOGIN') && Ext.getCmp('str_LOGIN').isVisible(true), null, { timeout: 15000 });
      await taper(p, '#str_LOGIN', LOGIN_C);
      await taper(p, '#str_FIRST_NAME', 'ZZE2E');
      await taper(p, '#str_LAST_NAME', 'Creation');
      await V.choisir(p, '#lg_ROLE_ID', 0).catch(() => null);
      await V.choisir(p, '#str_LIEU_TRAVAIL', 0).catch(() => null);
    };
    const creer = async (mdp) => {
      await taper(p, '#str_PASSWORDnew', mdp);
      await taper(p, '#str_PASSWORDn', mdp);
      await p.locator('.x-window:visible .x-btn:has-text("Enregistrer")').last().click();
      await p.waitForTimeout(3000);
      const t = await messages(p);
      await fermerBoites(p);
      return t;
    };
    await ouvrirCreation();
    m = await creer(DIX);
    ok('3. Création, 10 caractères : refus lisible (« 12 caractères »), aucun utilisateur créé', /12 caract/.test(m) && empreinte(LOGIN_C) === 'ABSENT', m + ' / ' + empreinte(LOGIN_C));
    const roleCree = await p.evaluate(() => Ext.getCmp('lg_ROLE_ID') && Ext.getCmp('lg_ROLE_ID').getValue());
    const lieuCree = await p.evaluate(() => Ext.getCmp('str_LIEU_TRAVAIL') && Ext.getCmp('str_LIEU_TRAVAIL').getValue());
    const repCreate = await posterForm('../api/v1/utilisateurs/create', { str_LOGIN: LOGIN_C, str_PASSWORD: DIX, str_IDS: '1', str_FIRST_NAME: 'ZZE2E', str_LAST_NAME: 'Creation', lg_ROLE_ID: roleCree || ROLE, lg_Language_ID: '1', str_LIEU_TRAVAIL: lieuCree || '1' });
    ok('3. Serveur : une création avec 10 caractères est refusée seule (avant : acceptée)', empreinte(LOGIN_C) === 'ABSENT' && /12 caract/.test(repCreate), repCreate.slice(0, 200));
    /* 3 ter. contre-verification : l'ancienne page ws_transaction.jsp (plus appelee par un ecran, mais appelable
       directement) cree et reinitialise sans aucun controle de longueur */
    const JSP = '../webservices/sm_user/utilisateur/ws_transaction.jsp?mode=';
    await posterForm(JSP + 'updatepassword&lg_USER_ID=' + ID, { lg_USER_ID: ID, str_PASSWORD: DIX });
    ok('3 ter. Ancienne page : une réinitialisation de 10 caractères est refusée, rien ne change', empreinte(LOGIN) === 'DOUZE', empreinte(LOGIN));
    if (empreinte(LOGIN) !== 'DOUZE') { exec(`UPDATE t_user SET str_PASSWORD = MD5('${DOUZE}') WHERE lg_USER_ID = '${ID}'`); }
    if (empreinte(LOGIN_C) !== 'ABSENT') { retirerCree(); }
    await posterForm(JSP + 'create', { str_LOGIN: LOGIN_C, str_PASSWORD: DIX, str_IDS: '1', str_FIRST_NAME: 'ZZE2E', str_LAST_NAME: 'Creation', lg_ROLE_ID: roleCree || ROLE, lg_Language_ID: '1', str_LIEU_TRAVAIL: lieuCree || '1', str_TYPE: 'CUSTOMER' });
    ok('3 ter. Ancienne page : une création avec 10 caractères est refusée, aucun utilisateur créé', empreinte(LOGIN_C) === 'ABSENT', empreinte(LOGIN_C));
    if (empreinte(LOGIN_C) !== 'ABSENT') { retirerCree(); }
    if (!(await p.evaluate(() => !!Ext.getCmp('str_PASSWORDnew') && Ext.getCmp('str_PASSWORDnew').isVisible(true)))) { await ouvrirCreation(); }
    m = await creer(DOUZE_C);
    ok('3. Création, 12 caractères : utilisateur créé, base = empreinte', empreinte(LOGIN_C) === 'DOUZE_C', m + ' / ' + empreinte(LOGIN_C));

    /* 4. Mon compte de zze2elmdp */
    const p2 = await nouvellePage();
    const entre = await V.connexion(p2, LOGIN, DOUZE).then(() => true).catch(() => false);
    ok('4. Connexion de zze2elmdp avec le mot de passe de 12 réglé par l\'administrateur (connexion = base)', entre, p2.url());
    await V.ouvrirMenu(p2, 'GESTION DES UTILISATEURS', 'Mon compte').catch(async () => {
      await p2.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('myaccountmanager', 'Mon compte', ''));
    });
    await p2.waitForFunction(() => { const x = Ext.ComponentQuery.query('myaccountmanager')[0]; return x && x.isVisible(true) && Ext.getCmp('lg_user_id') && Ext.getCmp('lg_user_id').getValue(); }, null, { timeout: 30000 });
    const saisirCompte = async (mdp) => {
      await taper(p2, 'myaccountmanager [name=str_PASSWORD]', mdp);
      await taper(p2, 'myaccountmanager [name=str_PASSWORD_CONF]', mdp);
      await p2.click('#btn_savemyaccountID');
      await p2.waitForTimeout(2500);
      return messages(p2);
    };
    m = await saisirCompte(DIX);
    ok('4. Mon compte, 10 caractères : refus lisible (« 12 caractères »), rien ne change', /12 caract/.test(m) && empreinte(LOGIN) === 'DOUZE', m + ' / ' + empreinte(LOGIN));
    const st = await p2.evaluate(async (c) => { const r = await fetch('../api/v1/user/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return r.text(); },
      { lgUSERID: ID, strFIRSTNAME: 'ZZE2E', strLASTNAME: 'Longueur', strPASSWORD: DIX });
    ok('4. Serveur : Mon compte refuse seul 10 caractères, rien ne change', empreinte(LOGIN) === 'DOUZE' && /12 caract/.test(st), st.slice(0, 200));
    await p2.evaluate(async () => fetch('../webservices/sm_user/myaccount/ws_transaction.jsp?mode=update', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ str_FIRST_NAME: 'ZZE2E', str_LAST_NAME: 'Longueur', str_PASSWORD: 'Dix-E2e-10' }).toString() }).then((r) => r.text()));
    ok('4. Ancienne page Mon compte : 10 caractères refusés, rien ne change', empreinte(LOGIN) === 'DOUZE', empreinte(LOGIN));
    if (empreinte(LOGIN) !== 'DOUZE') { exec(`UPDATE t_user SET str_PASSWORD = MD5('${DOUZE}') WHERE lg_USER_ID = '${ID}'`); }
    m = await saisirCompte(DOUZE_B);
    ok('4. Mon compte, 12 caractères : accepté, base = empreinte du nouveau', /modifi/i.test(m) && empreinte(LOGIN) === 'DOUZE_B', m + ' / ' + empreinte(LOGIN));
    const regle = await p2.evaluate(async () => (await fetch('../api/v1/user/mot-de-passe-regle')).json());
    ok('4. Rapprochement : règle lue par les écrans = base (12)', regle.longueurMin === 12, JSON.stringify(regle));

    /* 5. mot de passe provisoire */
    exec(`UPDATE t_user SET b_CHANGE_PASSWORD = 1 WHERE lg_USER_ID = '${ID}'`);
    const p3 = await nouvellePage();
    await p3.goto(BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p3.fill('#str_login', LOGIN); await p3.fill('#str_password', DOUZE_B); await p3.click('#login');
    await p3.waitForSelector('#pl-nouveau-mdp', { state: 'visible', timeout: 20000 });
    const indication = await p3.getAttribute('#pl-nouveau-mdp', 'placeholder');
    ok('5. Mot de passe provisoire : la page annonce « Au moins 12 caractères »', /12 caract/.test(indication || ''), indication);
    await p3.fill('#pl-nouveau-mdp', DIX); await p3.fill('#pl-confirmer-mdp', DIX); await p3.click('#pl-changer-mdp');
    await p3.waitForTimeout(1500);
    m = await messages(p3);
    ok('5. Provisoire, 10 caractères : refus lisible (« 12 caractères »), rien ne change', /12 caract/.test(m) && empreinte(LOGIN) === 'DOUZE_B', m + ' / ' + empreinte(LOGIN));
    const rep = await p3.evaluate(async ([l, a, n]) => { const r = await fetch('../api/v1/user/auth-changer-mot-de-passe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: l, password: a, nouveau: n }) }); return r.text(); }, [LOGIN, DOUZE_B, DIX]);
    ok('5. Serveur : le provisoire refuse seul 10 caractères', /12 caract/.test(rep) && empreinte(LOGIN) === 'DOUZE_B', rep.slice(0, 200));
    await p3.fill('#pl-nouveau-mdp', DOUZE); await p3.fill('#pl-confirmer-mdp', DOUZE); await p3.click('#pl-changer-mdp');
    const entre3 = await p3.waitForURL('**/general/**', { timeout: 30000 }).then(() => true).catch(() => false);
    ok('5. Provisoire, 12 caractères : session ouverte, base = empreinte du nouveau, plus à changer', entre3 && empreinte(LOGIN) === 'DOUZE'
      && q(`SELECT b_CHANGE_PASSWORD FROM t_user WHERE lg_USER_ID = '${ID}'`) === '0', p3.url() + ' / ' + empreinte(LOGIN));

    /* 6. retour a 8 par l'ecran */
    await V.ouvrirEcran(p, await V.menuParent(p, 'parametermanager'), 'Paramétrage général', 'parametermanager');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('parametermanager')[0]; return g && g.isVisible(true) && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await chercher();
    await regler('8');
    const regle8 = await p.evaluate(async () => (await fetch('../api/v1/user/mot-de-passe-regle')).json());
    ok('6. Paramètre remis à 8 par l\'écran : base = 8, règle des écrans = 8', valeurBase() === '8' && regle8.longueurMin === 8, valeurBase() + ' / ' + JSON.stringify(regle8));
    ok('6. Bilan : aucun autre utilisateur modifié', autres() === autresAvant);

    if (JOURNAL && fs.existsSync(JOURNAL)) {
      const fd = fs.openSync(JOURNAL, 'r'), n = fs.statSync(JOURNAL).size - tailleJournal;
      const buf = Buffer.alloc(Math.max(0, n));
      if (n > 0) { fs.readSync(fd, buf, 0, n, tailleJournal); }
      fs.closeSync(fd);
      const t = buf.toString('utf8');
      const empreintes = [ANCIEN, DIX, DOUZE, DOUZE_B, DOUZE_C].map((x) => q(`SELECT MD5('${x}')`));
      ok('6. Journal du serveur : aucun mot de passe d\'essai (ni en clair ni l\'empreinte)', ![ANCIEN, DIX, DOUZE, DOUZE_B, DOUZE_C].some((x) => t.includes(x))
        && !empreintes.some((x) => t.includes(x)), n + ' octets lus');
    } else {
      ok('6. Journal du serveur lisible (SERVER_LOG)', false, JOURNAL);
    }
    ok('6. Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    retirer();
    remettreParametre();
    ok('Nettoyage : utilisateurs d\'essai retirés, paramètre remis à sa valeur, autres utilisateurs intacts',
      q(`SELECT COUNT(*) FROM t_user WHERE str_LOGIN IN ('${LOGIN}', '${LOGIN_C}')`) === '0' && valeurBase() === ORIGINE && autres() === autresAvant);
    process.exit(C.bilan() ? 1 : 0);
  }
})();
