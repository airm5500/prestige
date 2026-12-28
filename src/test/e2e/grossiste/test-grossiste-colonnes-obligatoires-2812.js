/* RETOUR DU 28/12 (base appaul) : « Impossible de creer le grossiste ».
 * Certaines bases anciennes rendent obligatoires les colonnes PharmaML de t_grossiste ; la creation les laissait vides.
 * La base d'essai les accepte vides : un declencheur temporaire, retire a la fin, refuse le vide comme sur appaul.
 * Vrai ecran : creation avec le seul minimum, relecture en base et dans la liste. */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const M = 'ZZE2E' + Date.now().toString(36).slice(-5).toUpperCase(), D = 'zze2e_grossiste_obligatoire';
const COLS = ['bool_USE_PHARMA', 'str_CODE_RECEPTEUR_PHARMA', 'str_ID_RECEPTEUR_PHARMA', 'str_EMETTEUR_ID', 'str_CLE_RECEPTEUR', 'str_URL_RECEPTEUR', 'str_OFFICINE_ID'];
(async () => {
  const total = q('SELECT COUNT(*) FROM t_grossiste'), b = await ENV_E2E.lancer(chromium);
  try {
    /* par l'entree standard : DELIMITER n'est pas compris avec -e */
    execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE], { input: `DROP TRIGGER IF EXISTS ${D};\nDELIMITER $$\nCREATE TRIGGER ${D} BEFORE INSERT ON t_grossiste FOR EACH ROW BEGIN IF ${COLS.map((c) => 'NEW.' + c + ' IS NULL').join(' OR ')} THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'colonne obligatoire vide'; END IF; END$$\n` });
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage(), err = [];
    p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await V.ouvrirEcran(p, 'PARAMETRAGES', 'Gerer Grossistes', 'grossistemanager');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('grossistemanager')[0]; return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    const GID = await p.evaluate(() => Ext.ComponentQuery.query('grossistemanager')[0].getEl().id);
    const saisir = async (id, t) => { const x = p.locator('#' + await p.evaluate((i) => Ext.getCmp(i).inputEl.id, id)); await x.scrollIntoViewIfNeeded(); await x.click(); await p.keyboard.press('Control+A'); await p.keyboard.type(String(t)); };
    const choisir = async (id, texte) => {
      const t = p.locator('#' + await p.evaluate((i) => Ext.getCmp(i).getEl().down('.x-form-arrow-trigger').id || (Ext.getCmp(i).getEl().down('.x-form-arrow-trigger').dom.id = 'fl-' + i), id));
      await t.scrollIntoViewIfNeeded(); await t.click();
      await p.waitForFunction((i) => { const c = Ext.getCmp(i); return c.isExpanded && !c.getStore().isLoading() && c.getStore().getCount() > 0; }, id, { timeout: 15000 });
      const n = await p.evaluate((i) => Ext.getCmp(i).getStore().getCount(), id);
      await p.locator('#' + await p.evaluate((i) => Ext.getCmp(i).getPicker().id, id) + ' .x-boundlist-item').filter({ hasText: new RegExp('^\\s*' + texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$') }).first().click();
      return n;
    };
    await p.locator('#' + GID + ' .x-btn').filter({ hasText: 'Créer' }).first().click();
    await p.waitForFunction(() => Ext.getCmp('str_CODE') && Ext.getCmp('str_CODE').rendered, null, { timeout: 20000 });
    const f = p.locator('.x-window:visible').filter({ has: p.locator('#str_CODE') }).first();
    /* clic sur Enregistrer ; rend le message affiche et, si le serveur est appele, sa reponse */
    const enregistrer = async () => {
      let j = null; const suivre = async (x) => { if (/grossistes\/create/.test(x.url())) { j = JSON.parse(await x.text()); } };
      p.on('response', suivre);
      await f.locator('.x-btn:visible').filter({ hasText: /^\s*(Enregistrer|Valider)\s*$/ }).first().click();
      await p.waitForFunction(() => Ext.Msg.isVisible() && !/patienter|cours/i.test(Ext.Msg.el.dom.textContent) && Ext.Msg.down('button[text=OK]').isVisible(), null, { timeout: 20000 });
      await p.waitForTimeout(300);
      const m = await p.evaluate(() => { const r = Ext.Msg.el.dom.getBoundingClientRect(); return { titre: Ext.Msg.title, texte: Ext.Msg.msg.el.dom.textContent.trim(), dedans: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth }; });
      await p.locator('.x-message-box .x-btn:visible').filter({ hasText: 'OK' }).first().click({ timeout: 10000 });
      p.off('response', suivre); await p.waitForTimeout(400);
      return Object.assign(m, { j });
    };
    const attendus = await p.evaluate(() => { const l = []; Ext.getCmp('str_CODE').up('form').getForm().getFields().each((c) => { if (c.allowBlank === false && !String(c.getRawValue() || '').trim()) { l.push(c.fieldLabel); } }); return l; });
    const vide = await enregistrer();
    ok('Fenêtre vide : le message nomme chaque champ obligatoire vide, rien n\'est envoyé', attendus.length >= 7 && attendus.every((x) => vide.texte.includes('« ' + x + ' »')) && (vide.texte.match(/«/g) || []).length === attendus.length && vide.j === null && vide.dedans, JSON.stringify([attendus, vide]));
    await saisir('str_CODE', M); await saisir('str_LIBELLE', M + ' MINIMUM');
    for (const k of ['str_DESCRIPTION', 'str_ADRESSE_RUE_1', 'str_MOBILE', 'str_TELEPHONE']) { await saisir(k, '0102030405'); }
    await choisir('lg_TYPE_REGLEMENT_ID', 'Cheques');
    await choisir('lg_VILLE_ID', q("SELECT STR_NAME FROM t_ville WHERE str_STATUT = 'enable' AND STR_NAME <> '' GROUP BY STR_NAME HAVING COUNT(*) = 1 ORDER BY 1 LIMIT 1"));
    const un = await enregistrer();
    ok('Seule la date butoir manque : elle seule est nommée', /« Date butoir »/.test(un.texte) && (un.texte.match(/«/g) || []).length === 1 && un.j === null, JSON.stringify(un));
    await saisir('int_DATE_BUTOIR_ARTICLE', '10');
    const dix = await enregistrer();
    ok('Date butoir à 10 : le message dit la règle et la valeur saisie', /15 ou plus/.test(dix.texte) && /saisi 10/.test(dix.texte) && dix.j === null, JSON.stringify(dix));
    await saisir('int_DATE_BUTOIR_ARTICLE', '15'); await saisir('str_LIBELLE', M + ' ' + 'X'.repeat(60));
    const long = await enregistrer();
    ok('Nom trop long : le serveur nomme le champ, rien n\'est créé', long.j && long.j.success === '0' && /« Nom » est trop longue/.test(long.texte) && q(`SELECT COUNT(*) FROM t_grossiste WHERE str_CODE = '${M}'`) === '0', JSON.stringify(long));
    await saisir('str_LIBELLE', M + ' MINIMUM');
    const fin = await enregistrer(), j = fin.j || {}, msg = fin.texte;
    ok('Création avec le minimum, date butoir à 15 : acceptée, sans message d\'échec', j.success === '1' && !/Impossible/.test(msg), JSON.stringify(j) + ' ' + msg.slice(0, 80));
    ok('En base : une ligne, aucune colonne obligatoire vide, PharmaML non activé', q(`SELECT COUNT(*), SUM(${COLS.map((c) => c + ' IS NULL').join(' OR ')}), MAX(bool_USE_PHARMA), MAX(str_LIBELLE), SUM(CHAR_LENGTH(CONCAT(str_EMETTEUR_ID, str_CLE_RECEPTEUR, str_URL_RECEPTEUR))) FROM t_grossiste WHERE str_CODE = '${M}'`) === ['1', '0', '0', M + ' MINIMUM', '0'].join('\t'));
    const l = await p.evaluate(async (c) => (await fetch('../api/v1/grossistes?limit=20&query=' + c)).text(), M);
    ok('Relu par la liste des grossistes', l.includes(M + ' MINIMUM'), l.slice(0, 200));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack || e.message); } finally {
    await b.close();
    q(`DROP TRIGGER IF EXISTS ${D}; DELETE FROM t_grossiste WHERE str_CODE = '${M}'`);
    ok('Bilan : déclencheur retiré, autant de grossistes qu\'avant', q('SELECT COUNT(*) FROM t_grossiste') === total && q(`SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = '${D}'`) === '0');
    const n = res.filter(Boolean).length; console.log(n + '/' + res.length); process.exit(n === res.length ? 0 : 1);
  }
})();
