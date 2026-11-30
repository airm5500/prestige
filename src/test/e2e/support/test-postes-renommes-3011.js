/* CENTRE DE SUPPORT, retours du 30/11 (Stabilité du serveur), par les vrais clics :
 *  - onglet « Postes » : un poste renomme garde sa ligne sous l'ancien nom. Ligne d'essai « E2E-PARA », configuree en
 *    serveur, dernier releve il y a 5 jours : ligne grisee, etat « Plus de relevé », UNE alerte « Pas de relevé »,
 *    et plus l'alerte « configuré en serveur » ; une caisse d'essai relevee il y a 40 h reste comptee (alerte serveur) ;
 *  - bouton « Retirer » de la ligne : 1er clic -> « Confirmer : retirer » dans le bouton lui-meme, sans fenetre ; sans
 *    2e clic, il se desarme apres 6 s et rien n'est retire ; 2e clic -> la ligne disparait de l'ecran ET de la base,
 *    les autres lignes restent (bilan avant / apres) ; pas de bouton sur la ligne « (ce poste) » ;
 *  - onglet « Réglages conseillés » a 1280 x 600 : le bloc my.ini garde une hauteur lisible (zone de texte d'au moins
 *    120 px, non vide), l'onglet defile ; « Copier » confirme dans le bouton lui-meme ;
 *  - colonne « Appliquer » : un bouton par reglage a ajuster de MariaDB ; 1er clic -> « Confirmer » dans la ligne,
 *    desarme apres 6 s sans rien changer (la variable de MariaDB est relue identique) ;
 *  - aucune fenetre, aucune erreur JavaScript ; lignes et droit d'essai retires.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const privilegeEssai = require('./privilege-essai');
const { connexion, ouvrirMenu } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim().replace(/\r/g, '');
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN_SUPPORT, 'P_SM_SUPPORT_SERVEUR');
const retirer = () => exec("DELETE FROM t_serveur_poste WHERE hote LIKE 'E2E-%'");
const lignesBase = () => q("SELECT CONCAT(hote, '/', domaine) FROM t_serveur_poste ORDER BY hote, domaine").split('\n').filter(Boolean);

(async () => {
  droit.remettre();
  droit.accorder();
  retirer();
  exec(`INSERT INTO t_serveur_poste (hote, domaine, serveur, mariadb_locale, releve_at, ram_mo, heap_mo, processeurs, pool_max, fils_http, a_ajuster, critiques, reglages)
        VALUES ('E2E-PARA', 'domain1', 1, 0, NOW() - INTERVAL 5 DAY, 16076, 3072, 4, 32, 5, 10, 1, '[]'),
               ('E2E-CAISSE-7', 'domain1', 1, 0, NOW() - INTERVAL 40 HOUR, 8192, 2048, 4, 32, 50, 0, 0, '[]')`);
  const b = await ENV_E2E.lancer(chromium);
  const dialogues = [], err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    p.on('pageerror', (e) => err.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Stabilité du serveur');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    const onglet = (titre) => p.locator('.supportserveur .x-tab').filter({ hasText: titre }).first();

    /* ------------------------------------------------------------------ onglet Postes */
    const machines = p.waitForResponse((r) => /support\/serveur\/machines/.test(r.url()), { timeout: 60000 });
    await onglet('Postes').click();
    await machines;
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur #postesPayara')[0].getStore().getCount() > 0, null, { timeout: 15000 });
    const vue = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #postesPayara')[0].getView().getEl().id);
    const ligne = (hote) => p.locator('#' + vue + ' tr.x-grid-row').filter({ hasText: hote }).first();
    const alertes = async () => p.locator('.supportserveur #' + await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #alertesPostes')[0].getEl().id)).innerText();

    const a1 = await alertes();
    ok('Ancien poste : une alerte « Pas de relevé de « E2E-PARA » »', /Pas de relevé de « E2E-PARA » \(domain1\) depuis le/.test(a1), a1);
    ok('Ancien poste : plus d\'alerte « configuré en serveur » pour lui', !/« E2E-PARA » est configuré en serveur/.test(a1), a1);
    ok('Caisse relevée il y a 40 h : toujours comptée (alerte serveur)', /« E2E-CAISSE-7 » est configuré en serveur/.test(a1), a1);
    ok('Ligne de l\'ancien poste grisée', /srv-ancien/.test(await ligne('E2E-PARA').getAttribute('class')));
    ok('État : « Plus de relevé »', /Plus de relevé/.test(await ligne('E2E-PARA').innerText()), await ligne('E2E-PARA').innerText());
    ok('Ligne de la caisse de 40 h non grisée', !/srv-ancien/.test(await ligne('E2E-CAISSE-7').getAttribute('class')));
    const ici = p.locator('#' + vue + ' tr.x-grid-row').filter({ hasText: '(ce poste)' }).first();
    ok('Pas de bouton « Retirer » sur la ligne « (ce poste) »', (await ici.count()) === 1 && (await ici.locator('.srv-ligne-btn').count()) === 0);

    /* Retirer : arme, desarme sans 2e clic */
    const avant = lignesBase();
    const bouton = ligne('E2E-PARA').locator('.srv-ligne-btn');
    ok('Bouton « Retirer » sur la ligne', (await bouton.innerText()).trim() === 'Retirer', await bouton.innerText());
    await bouton.click();
    await p.waitForTimeout(300);
    ok('1er clic : « Confirmer : retirer » dans le bouton lui-même', (await ligne('E2E-PARA').locator('.srv-ligne-btn').innerText()).trim() === 'Confirmer : retirer');
    await p.waitForTimeout(6500);
    ok('Sans 2e clic : désarmé après 6 s', (await ligne('E2E-PARA').locator('.srv-ligne-btn').innerText()).trim() === 'Retirer');
    ok('Sans 2e clic : rien retiré en base', JSON.stringify(lignesBase()) === JSON.stringify(avant));

    /* Retirer pour de bon */
    await ligne('E2E-PARA').locator('.srv-ligne-btn').click();
    await p.waitForTimeout(200);
    const relu = p.waitForResponse((r) => /support\/serveur\/machines/.test(r.url()) && r.request().method() === 'GET', { timeout: 30000 });
    await ligne('E2E-PARA').locator('.srv-ligne-btn').click();
    await relu;
    await p.waitForTimeout(500);
    const apres = lignesBase();
    const ecran = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #postesPayara')[0].getStore().getRange().map((r) => r.get('hote') + '/' + r.get('domaine')).sort());
    ok('Bilan : seule la ligne E2E-PARA a disparu de la base', JSON.stringify(apres) === JSON.stringify(avant.filter((x) => x !== 'E2E-PARA/domain1')), apres.join(','));
    ok('Rapprochement : écran = base, ligne par ligne', JSON.stringify(ecran) === JSON.stringify([...apres].sort()), ecran.join(',') + ' | ' + apres.join(','));
    ok('Plus d\'alerte sur E2E-PARA', !/E2E-PARA/.test(await alertes()));

    /* ------------------------------------------------------------------ onglet Reglages conseilles, 1280 x 600 */
    const reglages = p.waitForResponse((r) => /support\/serveur\/reglages(\?|$)/.test(r.url()), { timeout: 60000 });
    await onglet('Réglages conseillés').click();
    await reglages;
    await p.waitForTimeout(800);
    const zone = await p.evaluate(() => { const t = Ext.ComponentQuery.query('supportserveur #myIni')[0]; return { h: t.inputEl.getHeight(), v: t.getValue().length }; });
    ok('Bloc my.ini : zone de texte lisible (>= 120 px) à 1280 x 600', zone.h >= 120, zone.h + ' px');
    ok('Bloc my.ini : non vide', zone.v > 0, zone.v);
    /* designe par son identifiant : son texte change justement au clic */
    const idCopier = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur panel[title^=MariaDB]')[0].query('button[text=Copier]')[0].el.id);
    const outil = p.locator('#' + idCopier);
    await outil.scrollIntoViewIfNeeded();
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
    await outil.click();
    await p.waitForTimeout(300);
    const copie = (await outil.innerText()).trim();
    ok('« Copier » : confirmation dans le bouton lui-même', /^Copié ✓$|^Sélectionné : Ctrl\+C$/.test(copie), copie);
    await p.waitForTimeout(2800);
    ok('« Copier » : le bouton revient à « Copier »', (await outil.innerText()).trim() === 'Copier');

    /* colonne Appliquer */
    const gv = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #reglages')[0].getView().getEl().id);
    const boutons = p.locator('#' + gv + ' .srv-ligne-btn');
    const n = await boutons.count();
    const aAjuster = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #reglages')[0].getStore().getRange().filter((r) => r.get('domaine') === 'MARIADB' && r.get('niveau') !== 'OK').map((r) => r.get('cle')));
    ok('Un bouton « Appliquer » par réglage MariaDB à ajuster (au moins)', n >= aAjuster.length && (aAjuster.length === 0 || n > 0), n + ' bouton(s), ' + aAjuster.length + ' à ajuster');
    if (n > 0) {
      const premier = boutons.first();
      const cle = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('supportserveur #reglages')[0]; const el = document.querySelector('#' + id + ' .srv-ligne-btn'); return g.getView().getRecord(el.closest('tr.x-grid-row')).get('cle'); }, gv);
      const valeur = () => q("SELECT VARIABLE_VALUE FROM information_schema.GLOBAL_VARIABLES WHERE LOWER(VARIABLE_NAME) = '" + cle.toLowerCase() + "'");
      const v0 = valeur();
      await premier.scrollIntoViewIfNeeded();
      await premier.click();
      await p.waitForTimeout(300);
      ok('Ligne : 1er clic -> « Confirmer » dans le bouton de la ligne', /^Confirmer/.test((await p.locator('#' + gv + ' .srv-ligne-btn.srv-confirmer').first().innerText()).trim()), cle);
      await p.waitForTimeout(6500);
      ok('Ligne : désarmée après 6 s', (await p.locator('#' + gv + ' .srv-ligne-btn.srv-confirmer').count()) === 0);
      ok('Ligne : rien changé dans MariaDB (' + cle + ')', valeur() === v0, v0 + ' -> ' + valeur());
    }
    ok('Aucune fenêtre surgissante', dialogues.length === 0, dialogues.join(' | '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack || e.message);
  } finally {
    await b.close();
    retirer();
    droit.remettre();
    ok('Données d\'essai retirées', q("SELECT COUNT(*) FROM t_serveur_poste WHERE hote LIKE 'E2E-%'") === '0');
  }
  const nOk = res.filter((r) => r.c).length;
  console.log('\n' + nOk + '/' + res.length + (nOk === res.length ? ' OK' : ' ECHEC'));
  process.exit(nOk === res.length ? 0 : 1);
})();
