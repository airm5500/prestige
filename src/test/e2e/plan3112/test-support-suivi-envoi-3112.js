/* PLAN DU 31/12, POINT 3 : « ME CONTACTER », LE RESULTAT DE L'ENVOI.
 * Signalement : message « transmise au support » alors que la liste restait « En cours » (le mail part apres la reponse).
 * Par les vues, sans toucher a la liste ensuite :
 *  1. SUPPORT_EMAIL = AUCUN (rien ne part) : la liste passe seule a « Échouée », la raison et le remede sont dits ;
 *  2. envoi lent puis reussi : la ligne, ecrite par le test « en cours », devient « envoyée » en base 4 s plus tard ;
 *     l'ecran suit seul ; aucun mail reel (l'enregistrement est intercepte) ;
 *  3. a aucun moment l'ecran ne dit « transmise » avant le resultat. */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const privilegeEssai = require('../support/privilege-essai');
const { connexion, ouvrirMenu, texteMessage } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 320) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '--raw', '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const droit = privilegeEssai(q, q, ENV_E2E.LOGIN_SUPPORT, 'P_SM_SUPPORT_CONTACT');
const M = 'ZZE2E-3112-' + Date.now().toString(36);
(async () => {
  const avant = q("SELECT QUOTE(str_VALUE) FROM t_parameters WHERE str_KEY = 'SUPPORT_EMAIL'"), n0 = q('SELECT COUNT(*) FROM t_support_demande');
  droit.remettre(); droit.accorder();
  q("UPDATE t_parameters SET str_VALUE = 'AUCUN' WHERE str_KEY = 'SUPPORT_EMAIL'");
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 600 } }); p.on('pageerror', (e) => err.push(e.message));
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Me contacter');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportcontact').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    const champ = async (nom) => p.locator('#' + await p.evaluate((n) => Ext.ComponentQuery.query('supportcontact [name=' + n + ']')[0].inputEl.id, nom));
    const envoyer = async (objet) => {
      await (await champ('objet')).click(); await p.keyboard.type(objet);
      await (await champ('message')).click(); await p.keyboard.type('Essai, à retirer.');
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('supportcontact button#btnEnvoyer')[0].getId()));
      const bouton = p.locator('.x-message-box .x-btn').filter({ hasText: 'OK' }).filter({ visible: true }).first();
      await bouton.waitFor({ timeout: 15000 }); const t = await texteMessage(p); await bouton.click(); return t;
    };
    const statut = (objet) => p.evaluate((o) => { const s = Ext.ComponentQuery.query('supportcontact gridpanel')[0].getStore(), r = s.findRecord('objet', o, 0, false, true, true); return r ? r.get('statutEnvoi') : 'absente'; }, objet);
    const jusqua = async (objet, attendu, ms) => { const fin = Date.now() + ms; let s; while (Date.now() < fin) { s = await statut(objet); if (s === attendu) { break; } await p.waitForTimeout(200); } return s; };
    const bandeau = async (re) => { for (let i = 0; i < 25; i++) { const t = (await p.locator('.prestige-toast').allInnerTexts()).join(' ').replace(/\s+/g, ' '); if (re.test(t)) { return t; } await p.waitForTimeout(200); } return ''; };

    const m1 = await envoyer(M + '-A');
    ok('3. Le message ne dit pas « transmise » avant le résultat', /envoi est en cours/i.test(m1) && !/transmise/.test(m1), m1);
    const t1 = await bandeau(/pas partie/);
    ok('1. AUCUN : la liste passe seule à « Échouée »', await jusqua(M + '-A', 'ECHOUEE', 12000) === 'ECHOUEE', await statut(M + '-A'));
    ok('1. La raison et le remède sont dits', /SUPPORT_EMAIL/.test(t1) && /dicisms\.properties/.test(t1), t1);
    const cellule = (await p.locator('[id^=supportcontact] .x-grid-row').filter({ hasText: M + '-A' }).first().innerText()).replace(/\s+/g, ' ');
    ok('1. Écran = base', /Échouée/.test(cellule) && q("SELECT statut_envoi FROM t_support_demande WHERE objet = '" + M + "-A'") === 'ECHOUEE', cellule);

    q("INSERT INTO t_support_demande (id, created_at, modified_at, status, objet, message, urgence, statut_envoi) SELECT '" + M + "', NOW() + INTERVAL 1 SECOND, NOW(), status, '" + M + "-B', 'x', urgence, 'EN_COURS' FROM t_support_demande WHERE objet = '" + M + "-A'");
    await p.route(/support-contact$/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: JSON.stringify({ success: true, id: M, msg: 'Votre demande est enregistrée. L\'envoi est en cours.' }) }));
    await envoyer(M + '-B');
    ok('2. Envoi lent : « En cours » affiché tant qu\'il n\'est pas fini', await jusqua(M + '-B', 'EN_COURS', 6000) === 'EN_COURS');
    await p.waitForTimeout(4000);
    q("UPDATE t_support_demande SET statut_envoi = 'ENVOYEE' WHERE id = '" + M + "'");
    const s2 = await jusqua(M + '-B', 'ENVOYEE', 8000);
    ok('2. Mail parti : la liste passe seule à « Envoyée », et c\'est dit', s2 === 'ENVOYEE' && !!(await bandeau(/partie au support/)), s2);
    let relectures = 0; p.on('request', (r) => { if (/support-contact|support\/demandes|demandes/.test(r.url())) { relectures++; } });
    await p.waitForTimeout(4500);
    ok('2. Le suivi s\'arrête au résultat', relectures === 0, relectures);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) { ok('Parcours sans exception', false, x.stack); } finally {
    await b.close();
    q("DELETE FROM t_support_demande WHERE objet LIKE '" + M + "%'"); q('UPDATE t_parameters SET str_VALUE = ' + avant + " WHERE str_KEY = 'SUPPORT_EMAIL'");
    droit.reprendre(); droit.remettre();
    ok('Retrait complet', q('SELECT COUNT(*) FROM t_support_demande') === n0 && q("SELECT QUOTE(str_VALUE) FROM t_parameters WHERE str_KEY = 'SUPPORT_EMAIL'") === avant);
  }
  const ko = res.filter((x) => !x.c).length; console.log((res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0);
})();
