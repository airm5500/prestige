/* DEMANDE DU 01/12/2026 : AFFICHAGE DE LA GRILLE DE L'IMPORT DE BL EN MASSE AVEC BEAUCOUP DE BL.
 *
 * Defaut : apres « Importer », chaque ligne du bilan etait retrouvee par un parcours de toute la grille puis redessinee
 * deux fois (set, commit) : 9,9 s de page figee pour 800 BL, 53 s pour 2 000 (mesure du 01/12).
 *
 * Parcours par l'ecran (Commandes > « IMPORTER DES BL »), compte e2e-sa, grossiste DPCI, fichier de 600 BL d'une ligne
 * (produits varies, connus et inconnus, quantites 1 a 4) :
 *  - delais d'affichage (de la fin de la reponse du serveur a l'image affichee) : tableau de l'analyse, case cochee
 *    (bouton « Importer les N BL » a jour), bilan de la creation ;
 *  - rapprochement : chaque ligne du tableau (resultat, commande) = bilan du serveur = commande en base (numero de BL,
 *    reference) ; le BL decoche reste « À importer » sans resultat ; resume = nombres du bilan ;
 *  - bilan avant / apres : 599 commandes, aucun BL ; tout est retire a la fin (commandes, lignes, traces, fichiers de
 *    reconciliation par la route de l'ecran, compteur de commandes).
 * Lancement seul : node src/test/e2e/import-bl/test-grille-beaucoup-bl-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/\r\n/g, '\n').trim();

const N = 600;
const PLAFOND_TABLEAU_MS = 1500;
const PLAFOND_CASE_MS = 300;
const PLAFOND_BILAN_MS = 1500;
const T = String(Date.now()).slice(-6);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const CONNUS = q("SELECT f.int_CIP FROM t_famille f JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_CIP REGEXP '^[0-9]{7}$' GROUP BY f.int_CIP ORDER BY f.int_CIP LIMIT 40").split('\n').filter(Boolean);
const numero = (i) => 'RG' + T + String(i).padStart(3, '0');
/* une ligne par BL : un produit connu sur trois, sinon un code inconnu ; quantites 1 a 4 */
const codeDe = (i) => (i % 3 === 0 && CONNUS.length ? CONNUS[i % CONNUS.length] : '98' + T + String(i).padStart(4, '0'));
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-grille-bl-'));
const FICHIER = path.join(DOSSIER, 'grille.csv');
fs.writeFileSync(FICHIER, [...Array(N).keys()].map((i) => [i + 1, 'SONDE', codeDe(i), '100.0', '150.0', '0.0', 1 + (i % 4), 0, numero(i)].join(';') + ';').join('\r\n') + '\r\n', 'latin1');
const commandesDuTest = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ID_SA}' AND str_REF_BL_IMPORT LIKE 'RG${T}%'`);
const TABLES = ['t_order', 't_order_detail', 'ligne_import_grossiste', 't_bon_livraison'];
const compter = () => Object.fromEntries(TABLES.map((t) => [t, Number(q(`SELECT COUNT(*) FROM ${t}`))]));

(async () => {
  ok('Précondition : produits connus', CONNUS.length >= 20, CONNUS.length);
  const AVANT = compter();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1200);
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p.waitForFunction(() => { const x = Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').down('#btnImporterDesBl'); return x && x.isVisible(true); }, null, { timeout: 60000 });
    await p.locator('#OderGrid').getByText('IMPORTER DES BL', { exact: true }).click();
    await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
    const choisir = async (itemId, texte) => {
      const id = await p.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#' + i).getEl().down('.x-form-trigger').id, itemId);
      await p.locator('#' + id).click();
      await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + texte + '$') }).first().click();
    };
    await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(FICHIER);
    await choisir('modeleBl', 'DPCI');
    await choisir('grossisteBl', 'DPCI');
    /* delai d'affichage : fin de la reponse (mesure du navigateur) -> image ou la condition est vraie */
    const guetter = (condition) => p.evaluate((src) => { window.__fin = undefined; performance.setResourceTimingBufferSize(5000); performance.clearResourceTimings(); const c = new Function('return (' + src + ')()'); const v = () => { if (c()) { window.__fin = performance.now(); } else { requestAnimationFrame(v); } }; requestAnimationFrame(v); }, condition.toString());
    const delaiDepuisReponse = (route) => p.evaluate((r) => { const e = performance.getEntriesByType('resource').filter((x) => x.name.includes(r)).pop(); return Math.round(window.__fin - e.responseEnd); }, route);

    /* analyse */
    await guetter(() => { const g = Ext.getCmp('fenetreImportBlMasse').down('#grilleBl'); return g.getStore().getCount() === 600 && g.getView().getNodes().length > 0 && /Importer les 600 BL/.test(Ext.getCmp('fenetreImportBlMasse').down('#btnImporterBl').getText()); });
    await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
    await p.waitForFunction(() => window.__fin !== undefined, null, { timeout: 600000 });
    const dTableau = await delaiDepuisReponse('import-bl/analyse');
    ok(`Délai : tableau de ${N} BL affiché sous ${PLAFOND_TABLEAU_MS} ms après la réponse`, dTableau < PLAFOND_TABLEAU_MS, `${dTableau} ms`);

    /* une case decochee (le BL du milieu) : bouton a jour */
    const milieu = Math.floor(N / 2);
    const iMilieu = await p.evaluate((n) => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().findExact('numero', n), numero(milieu));
    await p.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getView().focusRow(i), iMilieu);
    const t0 = Date.now();
    await p.locator('#fenetreImportBlMasse .x-grid-row').nth(iMilieu).locator('.x-grid-cell').first().click();
    await p.waitForFunction((n) => Ext.getCmp('fenetreImportBlMasse').down('#btnImporterBl').getText() === 'Importer les ' + n + ' BL', N - 1, { timeout: 30000 });
    const dCase = Date.now() - t0;
    ok(`Délai : case décochée, bouton « Importer les ${N - 1} BL » sous ${PLAFOND_CASE_MS} ms`, dCase < PLAFOND_CASE_MS, `${dCase} ms`);

    /* creation, confirmee dans le bouton */
    const btn = p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /Importer les/ }).first();
    await btn.click();
    await p.waitForTimeout(700); // garde de 400 ms : un double clic ne vaut pas confirmation
    await guetter(() => { const w = Ext.getCmp('fenetreImportBlMasse'); const s = w.down('#grilleBl').getStore(); let n = 0; s.each((r) => { if (r.get('resultat')) { n++; } }); return n === 599 && /Bilan|Import terminé/.test(w.down('#resumeBl').getEl().dom.innerText); });
    const hautAvant = await p.evaluate(() => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getView().getEl().dom.scrollTop);
    const rep = p.waitForResponse((r) => r.url().includes('import-bl/creation'), { timeout: 900000 });
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
    const o = await (await rep).json();
    await p.waitForFunction(() => window.__fin !== undefined, null, { timeout: 600000 });
    const dBilan = await delaiDepuisReponse('import-bl/creation');
    ok(`Délai : bilan de ${N - 1} BL affiché sous ${PLAFOND_BILAN_MS} ms après la réponse (page non figée)`, dBilan < PLAFOND_BILAN_MS, `${dBilan} ms`);
    const hautApres = await p.evaluate(() => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getView().getEl().dom.scrollTop);
    ok('Ergonomie : la grille garde sa position de défilement après le bilan', hautAvant > 0 && Math.abs(hautApres - hautAvant) <= 2, `${hautAvant} -> ${hautApres}`);
    ok(`Création : ${N - 1} importés, aucun en échec`, o.importes === N - 1 && o.echecs === 0 && o.ignores === 0, JSON.stringify(o).slice(0, 200));

    /* rapprochement tableau = bilan = base */
    const tableau = await p.evaluate(() => { const m = {}; Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().each((r) => { m[r.get('numero')] = [r.get('resultat') || '', r.get('refCommande') || '', !!r.get('coche'), r.get('etat')]; }); return m; });
    const base = Object.fromEntries(q(`SELECT str_REF_BL_IMPORT, str_REF_ORDER FROM t_order WHERE lg_ORDER_ID IN (${commandesDuTest()})`).split('\n').filter(Boolean).map((l) => l.split('\t')));
    const parBilan = Object.fromEntries((o.bilan || []).map((x) => [x.numero, x]));
    const ecarts = [];
    for (let i = 0; i < N; i++) {
      const n = numero(i);
      const [resultat, ref, coche] = tableau[n] || [];
      if (i === milieu) {
        if (resultat !== '' || base[n] || parBilan[n] || (tableau[n] || [])[3] !== 'A_IMPORTER') { ecarts.push(`${n} (décoché) : ${resultat} ${base[n]}`); }
      } else if (resultat !== 'IMPORTE' || coche || !parBilan[n] || ref !== parBilan[n].refCommande || ref !== base[n]) {
        ecarts.push(`${n} : tableau ${resultat}/${ref}/${coche}, bilan ${(parBilan[n] || {}).refCommande}, base ${base[n]}`);
      }
    }
    ok(`Rapprochement tableau = bilan = base, BL par BL (${N} lignes)`, Object.keys(tableau).length === N && ecarts.length === 0, ecarts.slice(0, 5).join(' | '));
    const resume = await p.evaluate(() => Ext.getCmp('fenetreImportBlMasse').down('#resumeBl').getEl().dom.innerText);
    ok('Résumé = nombres du bilan', resume.includes(`${N - 1} importé(s), 0 ignoré(s)`) && resume.includes('0 en échec'), resume);
    const bouton = await p.evaluate(() => { const w = Ext.getCmp('fenetreImportBlMasse'), x = w.down('#btnImporterBl'); return [x.isVisible(true), w.down('#btnAnalyserBl').isDisabled(), w.query('button').some((y) => y.getText() === 'OK' && y.isVisible(true))]; });
    /* demande du 02/12 : import termine, plus rien pour revalider ; « OK » revient a la liste */
    ok('Après la création : bouton d’import retiré, « Analyser » inactif, « OK » proposé', bouton[0] === false && bouton[1] === true && bouton[2] === true, bouton.join(' '));
    const apres = compter();
    ok(`Bilan avant / après : ${N - 1} commandes, aucun BL`, apres.t_order - AVANT.t_order === N - 1 && apres.t_bon_livraison === AVANT.t_bon_livraison
      && apres.ligne_import_grossiste - AVANT.ligne_import_grossiste === N - 1, JSON.stringify(Object.fromEntries(TABLES.map((t) => [t, apres[t] - AVANT[t]]))));
    console.log(`Mesures : tableau ${dTableau} ms ; case ${dCase} ms ; bilan ${dBilan} ms`);
    const ids = commandesDuTest().split(',').map((x) => x.replace(/'/g, '')).filter(Boolean);
    await p.evaluate(async (l) => { for (const id of l) { await fetch('../commande?action=reconciliation-save&orderId=' + id, { method: 'POST', body: '{"nonReconnus":[]}' }); } }, ids);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    fs.rmSync(DOSSIER, { recursive: true, force: true });
    const cmd = commandesDuTest();
    for (const o of [`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`,
      `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN (${cmd})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
      `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`]) {
      try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
    }
    const fin = compter();
    ok('Données retirées : mêmes nombres de lignes qu\'avant, compteur rendu', TABLES.every((t) => fin[t] === AVANT[t])
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === COMPTEUR, JSON.stringify(TABLES.filter((t) => fin[t] !== AVANT[t])));
    const nOk = res.filter((r) => r.c).length;
    console.log(`\n${nOk}/${res.length} contrôles réussis`);
    process.exit(nOk === res.length ? 0 : 1);
  }
})();
