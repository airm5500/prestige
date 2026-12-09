/* DEMANDE DU 09/12, POINT 1 : « EXPÉDITEUR DES E-MAILS NON CONFIGURÉ » DANS LA DEMANDE AU SUPPORT.
 *
 * En officine, les clés email et password sont posées dans un dicisms.properties, mais Payara en lit un autre selon
 * son mode de lancement : depuis la session de l'utilisateur, Documents du profil s'il existe ; en service Windows,
 * le profil est celui du système, sans Documents, donc D:\prestige\config. Et le fichier n'était lu qu'au démarrage.
 * Par les vrais clics : connexion, « CENTRE DE SUPPORT » > « Me contacter », objet, message, « Envoyer au support ».
 *  1. aucun fichier ne porte les clés : demande « Échouée », et le message dit quels fichiers ont été lus ;
 *  2. clés posées (sans redémarrer Payara) dans l'autre fichier que celui que Payara lit (mode « session » :
 *     D:\prestige\config ; mode « service » : Documents d'un profil d'utilisateur) : la demande n'est plus refusée
 *     pour « expéditeur non configuré » ; l'envoi est tenté avec le serveur SMTP de ce même fichier (127.0.0.1, port
 *     fermé : aucun message ne sort du poste) ;
 *     2 bis. fichier retiré, toujours sans redémarrer : le compte est oublié (de nouveau « non configuré ») ;
 *  3. rapprochement : statut et erreur identiques en base, dans la liste « Mes demandes » et dans le détail ;
 *  4. le mot de passe d'essai n'apparaît ni dans le journal du serveur, ni en base, ni à l'écran ;
 *  5. bilan : exactement trois demandes créées (marque ZZE2E), retirées ; fichier d'essai retiré ; SUPPORT_EMAIL remis.
 * Le domaine tourne sur des profils d'essai, jamais sur le vrai profil du poste (ses clés réelles ne doivent servir à
 * aucun envoi) : variable PUBLIC=<E2E_PROFILS>\Public au démarrage, et option -Duser.home :
 *   mode « session » (par défaut) : <E2E_PROFILS>\E2ESESSION (Documents\dicisms.properties sans clés email/password) ;
 *   mode « service » (E2E_MODE_LANCEMENT=service) : <E2E_PROFILS>\systemprofile (sans Documents, comme le compte
 *   système) ; les clés vont dans <E2E_PROFILS>\E2EUSER\Documents\dicisms.properties.
 * Préparation et remise du domaine : outils/poste-local/profil-essai-domaine.sh <domaine> <session|service|aucun>.
 * Lancement seul : node src/test/e2e/support/test-demande-support-expediteur-0912.js
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const privilegeEssai = require('./privilege-essai');
const { connexion, ouvrirMenu } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '--raw', '-sN', '-e', s], { encoding: 'utf8' }).trim().replace(/\r/g, '');
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN_SUPPORT, 'P_SM_SUPPORT_CONTACT');
const MODE = process.env.E2E_MODE_LANCEMENT === 'service' ? 'service' : 'session';
const PROFILS = process.env.E2E_PROFILS || 'D:\\projet\\p3\\e2e-profils';
const CONFIG = 'D:\\prestige\\config\\dicisms.properties';
/* fichier que ce Payara NE lit PAS au demarrage : c'est la que l'officine a pose les cles */
const FICHIER_CLES = MODE === 'service' ? path.join(PROFILS, 'E2EUSER', 'Documents', 'dicisms.properties') : CONFIG;
const MOT_DE_PASSE = 'E2E-faux-' + Date.now().toString(36); /* valeur d'essai, jamais un vrai compte */
const MARQUE = 'ZZE2E-0912-expediteur-' + Date.now().toString(36);
const NON_CONFIGURE = /Expéditeur des e-mails non configuré/;
/* seulement la presence des cles, jamais leur valeur */
const clesRemplies = (f) => {
  if (!fs.existsSync(f)) { return false; }
  const l = fs.readFileSync(f, 'utf8').split(/\r?\n/);
  const rempli = (k) => l.some((x) => new RegExp('^\\s*' + k + '\\s*[=:]\\s*\\S').test(x));
  return rempli('email') && rempli('password');
};
const demande = (objet) => q(`SELECT CONCAT_WS('|', statut_envoi, IFNULL(erreur_envoi, '')) FROM t_support_demande WHERE objet = '${objet}'`);

(async () => {
  const documentsLu = MODE === 'service' ? CONFIG : path.join(PROFILS, 'E2ESESSION', 'Documents', 'dicisms.properties');
  const domaine = fs.readFileSync(ENV_E2E.PAYARA_DOMAINE + '/config/domain.xml', 'utf8');
  const profil = MODE === 'service' ? 'systemprofile' : 'E2ESESSION';
  const unix = (x) => x.replace(/\\/g, '/').replace(/\/+/g, '/');
  if (!unix(domaine).includes('>-Duser.home=' + unix(path.join(PROFILS, profil)) + '<')) {
    ok('Préparation : le domaine tourne sur le profil d\'essai ' + profil + ' (outils/poste-local/profil-essai-domaine.sh)', false);
    process.exit(1);
  }
  /* le fichier ou le test pose les cles ne doit pas exister du tout : il est cree puis retire par le test seul */
  if (clesRemplies(documentsLu) || fs.existsSync(FICHIER_CLES) || (MODE === 'session' && fs.existsSync(CONFIG))) {
    ok('Préparation : aucun fichier de ce poste ne porte déjà les clés email et password (' + MODE + ')', false, documentsLu + ' ; ' + FICHIER_CLES);
    process.exit(1);
  }
  droit.remettre();
  const lireSupport = () => q("SELECT IFNULL((SELECT QUOTE(str_VALUE) FROM t_parameters WHERE str_KEY = 'SUPPORT_EMAIL'), 'ABSENT')");
  const supportAvant = lireSupport();
  if (supportAvant === 'ABSENT') { ok('Préparation : paramètre SUPPORT_EMAIL présent', false); process.exit(1); }
  const nAvant = Number(q('SELECT COUNT(*) FROM t_support_demande'));
  const journalAvant = fs.existsSync(ENV_E2E.JOURNAL_SERVEUR) ? fs.statSync(ENV_E2E.JOURNAL_SERVEUR).size : 0;
  const dialogues = [], err = [];
  let b = null, ecrit = false;
  try {
    exec("UPDATE t_parameters SET str_VALUE = 'e2e-support@exemple.invalid' WHERE str_KEY = 'SUPPORT_EMAIL'");
    droit.accorder();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    p.on('pageerror', (e) => err.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Me contacter');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportcontact').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    const champ = async (nom) => p.locator('#' + await p.evaluate((n) => Ext.ComponentQuery.query('supportcontact [name=' + n + ']')[0].inputEl.id, nom));
    const envoyer = async (objet) => {
      await (await champ('objet')).click();
      await p.keyboard.type(objet);
      await (await champ('message')).click();
      await p.keyboard.type('Demande d\'essai du test de l\'expéditeur, à retirer.');
      const rep = p.waitForResponse((r) => /support-contact/.test(r.url()), { timeout: 30000 });
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('supportcontact button#btnEnvoyer')[0].getId()));
      await rep;
      /* message de confirmation : « OK » comme l'utilisateur */
      const okBtn = p.locator('.x-message-box .x-btn').filter({ hasText: 'OK' }).filter({ visible: true }).first();
      await okBtn.waitFor({ timeout: 15000 });
      await okBtn.click();
      /* envoi asynchrone : on attend qu'il ait abouti ou echoue */
      for (let i = 0; i < 60 && /^EN_COURS|^$/.test(demande(objet)); i++) { await p.waitForTimeout(500); }
      return demande(objet);
    };
    const ecran = async (objet) => {
      await p.evaluate(() => Ext.ComponentQuery.query('supportcontact gridpanel')[0].getStore().load());
      await p.waitForTimeout(1500);
      const ligne = p.locator('.supportcontact .x-grid-row, [id^=supportcontact] .x-grid-row').filter({ hasText: objet }).first();
      const statut = (await ligne.locator('td').nth(5).innerText()).trim();
      await ligne.locator('.x-action-col-icon').first().click();
      const fen = p.locator('.x-window').filter({ hasText: 'Détail de la demande' }).filter({ visible: true }).first();
      await fen.waitFor({ timeout: 10000 });
      const detail = await fen.innerText();
      await fen.locator('.x-tool-close').first().click();
      await p.waitForTimeout(400);
      return { statut, detail };
    };

    /* 1. aucune cle nulle part */
    const objetA = MARQUE + '-A';
    const a = (await envoyer(objetA)).split('|');
    ok('1. Sans clés : demande « Échouée » pour expéditeur non configuré', a[0] === 'ECHOUEE' && NON_CONFIGURE.test(a[1]), a.join(' | '));
    ok('1. Le message dit quels fichiers ont été lus (dont celui où les clés manquent)', a[1].includes(documentsLu)
      && (MODE === 'service' ? a[1].includes('de chaque profil de ' + PROFILS) : a[1].includes(FICHIER_CLES)), a[1]);

    /* 2. cles posees dans l'autre fichier, sans redemarrer */
    fs.mkdirSync(path.dirname(FICHIER_CLES), { recursive: true });
    ecrit = true;
    fs.writeFileSync(FICHIER_CLES, 'email=e2e-expediteur@exemple.invalid\r\npassword=' + MOT_DE_PASSE + '\r\nsmtphost=127.0.0.1\r\nprotocol=smtp\r\n');
    await p.waitForTimeout(6000);
    const objetB = MARQUE + '-B';
    const bb = (await envoyer(objetB)).split('|');
    ok('2. Clés dans ' + FICHIER_CLES + ' (mode ' + MODE + ', sans redémarrage) : plus « expéditeur non configuré »', bb[0] !== 'EN_COURS' && !NON_CONFIGURE.test(bb[1]), bb.join(' | '));
    ok('2. Envoi tenté avec le serveur SMTP du même fichier (127.0.0.1, port fermé : échec de connexion, rien ne sort)', bb[0] === 'ECHOUEE' && /127\.0\.0\.1/.test(bb[1]), bb[1]);

    /* 2 bis. fichier retire : le compte d'essai est oublie (retour de Codex n° 2), sans redemarrer */
    fs.unlinkSync(FICHIER_CLES);
    await p.waitForTimeout(6000);
    const objetC = MARQUE + '-C';
    const cc = (await envoyer(objetC)).split('|');
    ok('2 bis. Fichier retiré (sans redémarrage) : compte oublié, de nouveau « expéditeur non configuré »', cc[0] === 'ECHOUEE' && NON_CONFIGURE.test(cc[1]), cc.join(' | '));

    /* 3. rapprochement base / liste / detail */
    for (const [objet, d] of [[objetA, a], [objetB, bb], [objetC, cc]]) {
      const e = await ecran(objet);
      ok('3. ' + objet.slice(-1) + ' : statut de la liste = base (Échouée)', d[0] === 'ECHOUEE' && e.statut === 'Échouée', e.statut + ' / ' + d[0]);
      ok('3. ' + objet.slice(-1) + ' : erreur du détail = base', e.detail.replace(/\s+/g, ' ').includes(d[1].replace(/\s+/g, ' ').slice(0, 120)), e.detail.slice(0, 300));
      ok('4. ' + objet.slice(-1) + ' : mot de passe d\'essai absent de l\'écran', !e.detail.includes(MOT_DE_PASSE));
    }
    ok('4. Mot de passe d\'essai absent de la base', q(`SELECT COUNT(*) FROM t_support_demande WHERE CONCAT_WS(' ', objet, message, erreur_envoi, email_officine) LIKE '%${MOT_DE_PASSE}%'`) === '0');
    ok('Aucune fenêtre surgissante du navigateur', dialogues.length === 0, dialogues.join(' | '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulement sans exception', false, x.stack || x.message);
  } finally {
    if (b) { await b.close(); }
    /* tranche en octets (taille mesuree en octets), decodee ensuite */
    const journal = fs.existsSync(ENV_E2E.JOURNAL_SERVEUR) ? fs.readFileSync(ENV_E2E.JOURNAL_SERVEUR).subarray(journalAvant).toString('utf8') : '';
    ok('4. Mot de passe d\'essai absent du journal du serveur', !journal.includes(MOT_DE_PASSE));
    const crees = Number(q(`SELECT COUNT(*) FROM t_support_demande WHERE objet LIKE '${MARQUE}%'`));
    exec(`DELETE FROM t_support_demande WHERE objet LIKE '${MARQUE}%'`);
    if (ecrit && fs.existsSync(FICHIER_CLES)) { fs.unlinkSync(FICHIER_CLES); }
    if (supportAvant !== 'ABSENT') { exec(`UPDATE t_parameters SET str_VALUE = ${supportAvant} WHERE str_KEY = 'SUPPORT_EMAIL'`); }
    droit.reprendre();
    droit.remettre();
    ok('5. Bilan : exactement trois demandes créées par le test, retirées', crees === 3 && Number(q('SELECT COUNT(*) FROM t_support_demande')) === nAvant, crees + ' ; ' + q('SELECT COUNT(*) FROM t_support_demande') + ' / ' + nAvant);
    ok('5. Bilan : SUPPORT_EMAIL remis, fichier d\'essai retiré', lireSupport() === supportAvant && !fs.existsSync(FICHIER_CLES));
  }
  const nOk = res.filter((r) => r.c).length;
  console.log('\n' + nOk + '/' + res.length + (nOk === res.length ? ' OK' : ' ECHEC'));
  process.exit(nOk === res.length ? 0 : 1);
})();
