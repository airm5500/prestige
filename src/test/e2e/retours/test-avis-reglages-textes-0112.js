/* DEMANDE DU 01/12, AVIS CLIENT > « Réglages et affiche » : textes de l'affiche modifiables.
 * Par l'ecran, avec de vrais clics et de vraies frappes :
 *  - « Adresse affichée » vide : le texte grise reprend TOUS les telephones de la fiche officine (deux numeros), pas
 *    seulement le premier ; meme adresse sur l'affiche et sur la page publique (rapprochement fiche / ecran / PDF / page) ;
 *  - un clic dans un champ vide y recopie le texte grise (curseur a la fin) : on complete sans tout ressaisir ;
 *    un clic dans un champ rempli ne change rien ;
 *  - titre complete, adresse completee, remerciement remplace, consigne cliquee mais laissee telle quelle :
 *    base = textes saisis, consigne gardee vide (identique au texte d'origine) ; PDF A4 et A5 = ces textes, une page ;
 *  - champs vides de nouveau : base vide, affiche revenue aux textes d'origine ;
 *  - ergonomie a 1280 x 600 : le bouton « Enregistrer les réglages » est atteint par defilement, non recouvert ;
 *  - aucune fenetre surgissante, aucune erreur JavaScript.
 * Reglages remis a l'identique a la fin (cles creees par le test retirees).
 * Lancement seul : node src/test/e2e/retours/test-avis-reglages-textes-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const CLES = ['KEY_AVIS_ADRESSE_PUBLIQUE', 'KEY_AVIS_PORT_PUBLIC', 'KEY_AVIS_JETON', 'KEY_AVIS_ACTIF', 'KEY_AVIS_MAX_HEURE', 'KEY_AVIS_ADRESSE_AFFICHEE',
  'KEY_AVIS_NOM_AFFICHE', 'KEY_AVIS_TITRE', 'KEY_AVIS_CONSIGNE', 'KEY_AVIS_POINTS', 'KEY_AVIS_MERCI'];
const val = (k) => q(`SELECT IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${k}'), '__ABSENT__')`);
const origine = {};
CLES.forEach((k) => { origine[k] = val(k); });
const remettre = () => CLES.forEach((k) => {
  if (origine[k] === '__ABSENT__') { q(`DELETE FROM t_parameters WHERE str_KEY = '${k}'`); } else { q(`UPDATE t_parameters SET str_VALUE = '${origine[k].replace(/'/g, "''")}' WHERE str_KEY = '${k}'`); }
});
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-avis-textes-'));
const plat = (s) => String(s || '').replace(/\s+/g, '');
const TITRE0 = 'Votre avis nous intéresse', CONSIGNE0 = 'Scannez ce code avec l\'appareil photo de votre téléphone', MERCI0 = 'Merci de nous aider à mieux vous servir.';

(async () => {
  /* fiche officine du poste : deux numeros (le cas signale) */
  const fiche = q("SELECT CONCAT_WS('|', str_ADRESSSE_POSTALE, str_PHONE, str_AUTRESPHONES) FROM t_officine LIMIT 1").split('|');
  const numeros = [fiche[1], ...String(fiche[2] || '').split(/[;,/|]/)].map((x) => (x || '').trim()).filter(Boolean);
  ok('Précondition : la fiche officine a au moins deux téléphones', numeros.length >= 2, numeros.join(' ; '));
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { err.push('DIALOGUE ' + d.message()); d.dismiss(); });
    await p.goto(process.env.BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('avisclients', 'Avis clients', ''));
    await p.waitForFunction(() => Ext.ComponentQuery.query('avisclients')[0] && Ext.ComponentQuery.query('avisclients')[0].droits.success, null, { timeout: 30000 });
    /* l'onglet est choisi par un clic sur son titre */
    await p.evaluate(() => { const v = Ext.ComponentQuery.query('avisclients')[0]; v.down('#ongletReglages').tab.getEl().dom.setAttribute('data-e2e', 'ongletReglages'); });
    await p.click('[data-e2e=ongletReglages]');
    await p.waitForFunction(() => Ext.ComponentQuery.query('avisclients #rgPort')[0].getValue() > 0, null, { timeout: 30000 });
    const marquer = (id, el) => p.evaluate(([i, e]) => { const c = Ext.ComponentQuery.query('avisclients #' + i)[0]; if (!c) { return false; } (c[e] || c.getEl()).dom.setAttribute('data-e2e', i); return true; }, [id, el]);
    const cliquerChamp = async (id) => { if (!(await marquer(id, 'inputEl'))) { throw new Error('champ absent : ' + id); } await p.click('[data-e2e=' + id + ']'); };
    const valeur = (id) => p.evaluate((i) => { const c = Ext.ComponentQuery.query('avisclients #' + i)[0]; return c ? c.inputEl.dom.value : null; }, id);
    const grise = (id) => p.evaluate((i) => { const c = Ext.ComponentQuery.query('avisclients #' + i)[0]; return c ? (c.inputEl.dom.getAttribute('placeholder') || c.emptyText || '') : null; }, id);
    const remplir = async (id, v) => { await cliquerChamp(id); await p.keyboard.press('Control+A'); await p.keyboard.type(String(v)); };
    const vider = async (id) => { await cliquerChamp(id); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); };
    const enregistrer = async () => {
      await p.evaluate(() => { Ext.ComponentQuery.query('avisclients #rgEtat')[0].setText(''); });
      await marquer('rgEnregistrer', 'btnEl'); await p.click('[data-e2e=rgEnregistrer]');
      await p.waitForFunction(() => /enregistr/.test(Ext.ComponentQuery.query('avisclients #rgEtat')[0].getEl().dom.textContent), null, { timeout: 15000 });
    };
    const affiche = async (format) => {
      const onglet = ctx.waitForEvent('page');
      await marquer('rgAffiche' + format, 'btnEl'); await p.click('[data-e2e=rgAffiche' + format + ']');
      const o = await onglet;
      await o.waitForLoadState('domcontentloaded').catch(() => {});
      const r = await p.evaluate(async (u) => { const x = await fetch(u); return Array.from(new Uint8Array(await x.arrayBuffer())); }, o.url());
      await o.close();
      const f = path.join(TMP, format + '-' + Date.now() + '.pdf');
      fs.writeFileSync(f, Buffer.from(r));
      const pages = /Pages:\s+(\d+)/.exec(execFileSync('pdfinfo', [f], { encoding: 'utf8' }));
      return { texte: execFileSync('pdftotext', ['-enc', 'UTF-8', f, '-'], { encoding: 'utf8' }), pages: pages ? pages[1] : '?' };
    };
    /* page publique publiee pour l'affiche */
    await remplir('rgAdresse', '10.20.30.40'); await remplir('rgPort', '18090');
    await vider('rgAdresseAffichee');
    await enregistrer();

    /* 1. adresse par defaut : tous les telephones */
    const defautAdresse = await grise('rgAdresseAffichee');
    ok('1. Adresse affichée vide : le texte grisé reprend tous les téléphones de la fiche officine', numeros.every((n) => plat(defautAdresse).indexOf(plat(n)) >= 0) && plat(defautAdresse).indexOf(plat(fiche[0])) >= 0,
      defautAdresse + ' / ' + numeros.join(' ; '));

    /* 2. clic dans un champ vide : le texte grise y est recopie */
    await cliquerChamp('rgTitre');
    ok('2. Clic dans « Titre » vide : le titre d\'origine y est recopié', await valeur('rgTitre') === TITRE0, await valeur('rgTitre'));
    await p.keyboard.press('End'); await p.keyboard.type(' !');
    await cliquerChamp('rgAdresseAffichee');
    ok('2. Clic dans « Adresse affichée » vide : l\'adresse de la fiche y est recopiée', await valeur('rgAdresseAffichee') === defautAdresse, await valeur('rgAdresseAffichee'));
    await p.keyboard.press('End'); await p.keyboard.type(' — ouvert 24h/24');
    await remplir('rgMerci', 'Merci et à très bientôt !');
    await cliquerChamp('rgConsigne');
    ok('2. Clic dans « Consigne » vide : la consigne d\'origine y est recopiée', await valeur('rgConsigne') === CONSIGNE0, await valeur('rgConsigne'));
    await cliquerChamp('rgTitre');
    ok('2. Clic dans un champ déjà rempli : rien ne change', await valeur('rgTitre') === TITRE0 + ' !', await valeur('rgTitre'));
    await enregistrer();

    /* 3. base = textes saisis */
    const titre = TITRE0 + ' !', adresse = defautAdresse + ' — ouvert 24h/24', merci = 'Merci et à très bientôt !';
    ok('3. Base : titre, adresse et remerciement saisis ; consigne laissée telle quelle gardée vide ; nom vide',
      val('KEY_AVIS_TITRE') === titre && val('KEY_AVIS_ADRESSE_AFFICHEE') === adresse && val('KEY_AVIS_MERCI') === merci && val('KEY_AVIS_CONSIGNE') === '' && val('KEY_AVIS_NOM_AFFICHE') === '',
      [val('KEY_AVIS_TITRE'), val('KEY_AVIS_ADRESSE_AFFICHEE'), val('KEY_AVIS_MERCI'), val('KEY_AVIS_CONSIGNE'), val('KEY_AVIS_NOM_AFFICHE')].join(' | '));
    ok('3. Écran relu après l\'enregistrement : mêmes valeurs', await valeur('rgTitre') === titre && await valeur('rgAdresseAffichee') === adresse && await valeur('rgMerci') === merci && await valeur('rgConsigne') === '');

    /* 4. affiche A4 et A5 = ces textes, une page ; page publique = meme adresse */
    for (const format of ['A4', 'A5']) {
      const a = await affiche(format);
      ok('4. Affiche ' + format + ' : titre, adresse (deux téléphones), consigne d\'origine et remerciement saisis, une page',
        plat(a.texte).indexOf(plat(titre)) >= 0 && plat(a.texte).indexOf(plat(adresse)) >= 0 && plat(a.texte).indexOf(plat(CONSIGNE0)) >= 0
        && plat(a.texte).indexOf(plat(merci)) >= 0 && plat(a.texte).indexOf(plat(MERCI0)) < 0 && a.pages === '1', a.pages + ' p. : ' + a.texte.replace(/\s+/g, ' ').slice(0, 300));
    }
    const jeton = val('KEY_AVIS_JETON');
    const pub = await (await fetch(process.env.BASE + '/api/v1/avis-public/contexte?t=' + jeton)).json();
    ok('4. Page publique : même adresse que l\'affiche', pub.adresse === adresse, JSON.stringify(pub));

    /* 5. champs vides : retour aux textes d'origine */
    await vider('rgTitre'); await vider('rgAdresseAffichee'); await vider('rgMerci');
    await p.click('[data-e2e=rgAdresse]');
    await enregistrer();
    ok('5. Champs vidés : base vide', ['KEY_AVIS_TITRE', 'KEY_AVIS_ADRESSE_AFFICHEE', 'KEY_AVIS_MERCI'].every((k) => val(k) === ''));
    const a0 = await affiche('A4');
    ok('5. Affiche revenue aux textes d\'origine, adresse de la fiche', plat(a0.texte).indexOf(plat(TITRE0 + '!')) < 0 && plat(a0.texte).indexOf(plat(TITRE0)) >= 0
      && plat(a0.texte).indexOf(plat(MERCI0)) >= 0 && plat(a0.texte).indexOf(plat(defautAdresse)) >= 0 && plat(a0.texte).indexOf('24h/24') < 0, a0.texte.replace(/\s+/g, ' ').slice(0, 300));

    /* 6. ergonomie a 1280 x 600 */
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(400);
    await marquer('rgEnregistrer', 'btnEl');
    await p.locator('[data-e2e=rgEnregistrer]').scrollIntoViewIfNeeded();
    const visible = await p.evaluate(() => { const e = document.querySelector('[data-e2e=rgEnregistrer]'); const r = e.getBoundingClientRect();
      const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.bottom <= window.innerHeight && r.top >= 0 && !!x && (e === x || e.contains(x) || x.contains(e)); });
    ok('6. 1280 × 600 : « Enregistrer les réglages » atteint par défilement, non recouvert', visible);
    const champs = await p.evaluate(() => ['rgNomAffiche', 'rgAdresseAffichee', 'rgTitre', 'rgConsigne', 'rgPoints', 'rgMerci'].map((i) => { const c = Ext.ComponentQuery.query('avisclients #' + i)[0]; return c && c.inputEl.getWidth() >= 200; }));
    ok('6. 1280 × 600 : les six champs de texte ont une largeur utile (≥ 200 px)', champs.every(Boolean), JSON.stringify(champs));
    ok('Aucune erreur JavaScript ni fenêtre', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack || x.message);
  } finally {
    await b.close();
    remettre();
    ok('Réglages remis à l\'identique', CLES.every((k) => val(k) === origine[k]));
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
