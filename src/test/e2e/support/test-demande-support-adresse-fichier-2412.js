/* PLAN DU 24/12, POINT 7 : LA DEMANDE AU SUPPORT PART A L'ADRESSE DU dicisms.properties.
 * Demande : « un message ne part pas alors que j'avais demandé d'utiliser les parametres du fichier dicisms.properties ».
 * Par les vrais clics (« CENTRE DE SUPPORT » > « Me contacter »), faux serveur de messagerie sur 127.0.0.1 :
 *  1. SUPPORT_EMAIL vide : message reçu une fois, pour l'adresse de la clé email ; demande « Envoyée » en base et à l'écran ;
 *  2. SUPPORT_EMAIL renseigné : il garde la priorité (deux adresses, ni plus ni moins) ;
 *  3. SUPPORT_EMAIL = AUCUN : rien ne part, demande « Échouée » avec sa raison ;
 *  4. SUPPORT_EMAIL vide et fichier sans compte : rien ne part, « expéditeur non configuré » ;
 *  5. bilan : quatre demandes, deux messages, tout est retiré.
 * Domaine d'essai seulement : outils/poste-local/profil-essai-domaine.sh <domaine> service (puis aucun). */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const fauxSmtp = require('../outils/faux-smtp');
const privilegeEssai = require('./privilege-essai');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '--raw', '-sN', '-e', s], { encoding: 'utf8' }).trim().replace(/\r/g, '');
const droit = privilegeEssai(q, q, ENV_E2E.LOGIN_SUPPORT, 'P_SM_SUPPORT_CONTACT');
const PROFILS = process.env.E2E_PROFILS || 'D:\\projet\\p3\\e2e-profils';
const CLES = path.join(PROFILS, 'E2EUSER', 'Documents', 'dicisms.properties');
const MOT_DE_PASSE = 'E2E-faux-' + Date.now().toString(36);
const ADRESSE = 'e2e-fichier@exemple.invalid';
const MARQUE = 'ZZE2E-2412-adresse-' + Date.now().toString(36);
const unix = (x) => x.replace(/\\/g, '/').replace(/\/+/g, '/');
const rempli = (f, k) => fs.existsSync(f) && new RegExp('^\\s*' + k + '\\s*[=:][ \\t]*\\S', 'm').test(fs.readFileSync(f, 'latin1'));
const demande = (o) => q(`SELECT CONCAT_WS('|', statut_envoi, IFNULL(erreur_envoi, '')) FROM t_support_demande WHERE objet = '${o}'`);
const lire = () => q("SELECT IFNULL((SELECT QUOTE(str_VALUE) FROM t_parameters WHERE str_KEY = 'SUPPORT_EMAIL'), 'ABSENT')");
const poser = (v) => q(`UPDATE t_parameters SET str_VALUE = '${v}' WHERE str_KEY = 'SUPPORT_EMAIL'`);

(async () => {
  /* garde : jamais sur le vrai profil du poste, jamais si un autre fichier porte un compte */
  const xml = unix(fs.readFileSync(ENV_E2E.PAYARA_DOMAINE + '/config/domain.xml', 'utf8'));
  if (!xml.includes('>-Duser.home=' + unix(path.join(PROFILS, 'systemprofile')) + '<')) { ok('Préparation : domaine sur le profil d\'essai « service »', false); process.exit(1); }
  /* le processus qui repond sur ce port : son PUBLIC mène aux profils voisins où les comptes mail sont cherchés */
  const port = new URL(process.env.BASE || process.env.E2E_URL).port;
  const env = JSON.parse(execFileSync('python', [path.join(__dirname, '../outils/environnement_processus.py'), port, 'PUBLIC'], { encoding: 'utf8' }));
  if (unix(env.PUBLIC || '').toLowerCase() !== unix(path.join(PROFILS, 'Public')).toLowerCase()) { ok('Préparation : le processus Payara tourne avec un PUBLIC d\'essai', false, JSON.stringify(env)); process.exit(1); }
  if (fs.existsSync(CLES) || rempli('D:\\prestige\\config\\dicisms.properties', 'email') || rempli('D:\\prestige\\config\\dicisms.properties', 'password')) { ok('Préparation : aucun compte mail visible du domaine', false); process.exit(1); }
  const avant = lire();
  if (avant === 'ABSENT') { ok('Préparation : paramètre SUPPORT_EMAIL présent', false); process.exit(1); }
  droit.remettre();
  const nAvant = q('SELECT COUNT(*) FROM t_support_demande');
  const taille = fs.existsSync(ENV_E2E.JOURNAL_SERVEUR) ? fs.statSync(ENV_E2E.JOURNAL_SERVEUR).size : 0;
  const err = []; let b = null, s = null, ecrit = false;
  try {
    s = await fauxSmtp(25);
    droit.accorder();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => err.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Me contacter');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportcontact').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    const champ = async (nom) => p.locator('#' + await p.evaluate((n) => Ext.ComponentQuery.query('supportcontact [name=' + n + ']')[0].inputEl.id, nom));
    const envoyer = async (objet) => {
      await (await champ('objet')).click(); await p.keyboard.type(objet);
      await (await champ('message')).click(); await p.keyboard.type('Message d\'essai, à retirer.');
      const rep = p.waitForResponse((r) => /support-contact/.test(r.url()), { timeout: 30000 });
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('supportcontact button#btnEnvoyer')[0].getId()));
      await rep;
      const okBtn = p.locator('.x-message-box .x-btn').filter({ hasText: 'OK' }).filter({ visible: true }).first();
      await okBtn.waitFor({ timeout: 15000 }); await okBtn.click();
      for (let i = 0; i < 120 && /^EN_COURS|^$/.test(demande(objet)); i++) { await p.waitForTimeout(500); }
      return demande(objet).split('|');
    };
    const statutEcran = async (objet) => {
      await p.evaluate(() => Ext.ComponentQuery.query('supportcontact gridpanel')[0].getStore().load()); await p.waitForTimeout(1500);
      return (await p.locator('[id^=supportcontact] .x-grid-row').filter({ hasText: objet }).first().locator('td').nth(5).innerText()).trim();
    };
    fs.mkdirSync(path.dirname(CLES), { recursive: true }); ecrit = true;
    fs.writeFileSync(CLES, `email=${ADRESSE}\r\npassword=${MOT_DE_PASSE}\r\nsmtphost=127.0.0.1\r\nprotocol=smtp\r\n`);
    await p.waitForTimeout(6000);

    poser('');
    const a = await envoyer(MARQUE + '-A');
    ok('1. SUPPORT_EMAIL vide : demande envoyée', a[0] === 'ENVOYEE' && !a[1], a.join(' | '));
    ok('1. Un seul message, pour l\'adresse de la clé email', s.messages.length === 1 && s.messages[0].a.join() === ADRESSE, s.messages.map((m) => m.a.join('+')).join(' ; '));
    ok('1. L\'expéditeur est le compte du fichier', s.messages.length === 1 && s.messages[0].de === ADRESSE);
    ok('1. L\'écran dit « Envoyée », comme la base', /^Envoyée$/i.test(await statutEcran(MARQUE + '-A')));

    poser('e2e-un@exemple.invalid;e2e-deux@exemple.invalid');
    let n = s.messages.length;
    const bb = await envoyer(MARQUE + '-B');
    ok('2. SUPPORT_EMAIL renseigné : priorité gardée, ses deux adresses et elles seules', bb[0] === 'ENVOYEE' && s.messages.length === n + 1 && s.messages[n].a.join() === 'e2e-un@exemple.invalid,e2e-deux@exemple.invalid', bb.join(' | ') + ' ' + (s.messages[n] || { a: [] }).a.join());

    poser('AUCUN'); n = s.messages.length;
    const c = await envoyer(MARQUE + '-C');
    ok('3. SUPPORT_EMAIL = AUCUN : rien ne part, la raison est dite', c[0] === 'ECHOUEE' && /coupé/.test(c[1]) && s.messages.length === n, c.join(' | '));
    ok('3. L\'écran dit « Échouée », comme la base', (await statutEcran(MARQUE + '-C')) === 'Échouée');

    poser(''); fs.unlinkSync(CLES); await p.waitForTimeout(6000);
    const d = await envoyer(MARQUE + '-D');
    ok('4. Sans compte dans le fichier : rien ne part, « expéditeur non configuré »', d[0] === 'ECHOUEE' && /Expéditeur des e-mails non configuré/.test(d[1]) && s.messages.length === n, d.join(' | ').slice(0, 160));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) { ok('Déroulement sans exception', false, x.stack || x.message); } finally {
    if (b) { await b.close(); }
    if (s) { await s.fermer(); }
    const journal = fs.existsSync(ENV_E2E.JOURNAL_SERVEUR) ? fs.readFileSync(ENV_E2E.JOURNAL_SERVEUR).subarray(taille).toString('utf8') : '';
    ok('Mot de passe d\'essai absent du journal du serveur', !journal.includes(MOT_DE_PASSE));
    const crees = q(`SELECT COUNT(*) FROM t_support_demande WHERE objet LIKE '${MARQUE}%'`);
    q(`DELETE FROM t_support_demande WHERE objet LIKE '${MARQUE}%'`);
    if (ecrit && fs.existsSync(CLES)) { fs.unlinkSync(CLES); }
    q(`UPDATE t_parameters SET str_VALUE = ${avant} WHERE str_KEY = 'SUPPORT_EMAIL'`);
    droit.reprendre(); droit.remettre();
    ok('5. Bilan : quatre demandes, retirées ; paramètre et fichier remis', crees === '4' && q('SELECT COUNT(*) FROM t_support_demande') === nAvant && lire() === avant && !fs.existsSync(CLES), crees);
  }
  const nOk = res.filter((r) => r.c).length; console.log(nOk + '/' + res.length + (nOk === res.length ? ' OK' : ' ECHEC')); process.exit(nOk === res.length ? 0 : 1);
})();
