/* PLAN DU 15/12 (SUITE, 16/12) : UNE SUGGESTION DE RÉSERVE NE S'OUVRE EN SAISIE QUE SUR UN SEUL POSTE.
 * Demande : ne pas permettre d'ouvrir une même suggestion sur deux postes différents ; si cela arrive, dire quel
 * utilisateur, sur quel poste, l'a déjà ouverte.
 * Avant : le verrou ne retenait que l'utilisateur. Le même utilisateur ouvrait la suggestion en saisie sur deux postes,
 * et le message d'un autre utilisateur ne disait pas quel poste.
 * Parcours réel : deux navigateurs, chacun avec son nom de poste (« Ce poste », mémorisé par le navigateur), connectés
 * avec le même utilisateur, ouvrent la même suggestion par double-clic dans l'onglet SUGGESTIONS de la réserve.
 * Attendu :
 *  1. poste A ouvre : saisie permise, verrou en base = utilisateur + poste A ;
 *  2. poste B (même utilisateur) ouvre : consultation seule, bandeau « <nom> a déjà ouvert cette suggestion sur le
 *     poste A depuis <heure> », « Traiter la suggestion » grisé, saisie des quantités fermée, verrou inchangé ;
 *     un traitement envoyé quand même par B est refusé avec le même nom de poste, sans mouvement ;
 *  3. ergonomie de la fenêtre en consultation seule (bandeau compris) à 1280×600, 1366×768 et 1920×1080 ;
 *  4. poste A ferme la fenêtre : verrou libéré ; B rouvre : saisie permise, verrou poste B ; A rouvre : consultation
 *     seule, bandeau qui nomme le poste B ;
 *  5. un autre utilisateur sur un poste C tient la suggestion : A voit son nom et le poste C ;
 *  6. deux onglets du même poste : saisie permise dans les deux (inchangé) ;
 *  7. les postes A et B ouvrent au même instant (la suggestion étant tenue un moment par une connexion à part, pour
 *     forcer les deux ouvertures à se croiser) : une seule obtient la saisie, l'autre est en consultation seule.
 * Bilan : aucun mouvement de réserve, stocks inchangés ; jeu d'essai retiré (marque ZZE2E).
 * Lancement seul : node src/test/e2e/reserve/test-suggestion-deux-postes-1612.js
 */
const { chromium } = require('playwright-core');
const { execFileSync, spawn } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });
const droits = [privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_TRAITER_RESERVE'), privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_RESERVE')];

const SUF = String(Date.now()).slice(-6);
const SID = 'ZZE2E-2P-S-' + SUF, REF_S = 'SR-RAY-ZP' + SUF.slice(-4);
const PA = 'ZZE2E-POSTE-A-' + SUF, PB = 'ZZE2E-POSTE-B-' + SUF, PC = 'ZZE2E-POSTE-C-' + SUF;
const U1 = q(`SELECT CONCAT(lg_USER_ID, '|', TRIM(CONCAT(IFNULL(str_FIRST_NAME, ''), ' ', IFNULL(str_LAST_NAME, '')))) FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`).split('|');
const U2 = q(`SELECT CONCAT(lg_USER_ID, '|', TRIM(CONCAT(IFNULL(str_FIRST_NAME, ''), ' ', IFNULL(str_LAST_NAME, '')))) FROM t_user WHERE lg_USER_ID <> '${U1[0]}' AND str_STATUT = 'enable'`
  + " AND TRIM(CONCAT(IFNULL(str_FIRST_NAME, ''), ' ', IFNULL(str_LAST_NAME, ''))) <> '' ORDER BY lg_USER_ID LIMIT 1").split('|');
const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
const P = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable'"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 2 OFFSET 41").split('\n').filter(Boolean);
const LISTE = P.map((x) => `'${x}'`).join(',') || "''";
const stocks = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE, '/', int_NUMBER) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE}) AND lg_EMPLACEMENT_ID = '1'`);
/* sans la colonne du poste (ancien code) : utilisateur seul, le test le signale au lieu de s'arreter */
const AVEC_POSTE = q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_suggestion_reserve' AND COLUMN_NAME = 'str_POSTE_VERROU'") === '1';
const verrou = () => !AVEC_POSTE ? q(`SELECT CONCAT(IFNULL(lg_USER_VERROU_ID, '-'), '|(pas de colonne poste)') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`) : q(`SELECT CONCAT_WS('|', IFNULL(lg_USER_VERROU_ID, '-'), IFNULL(str_POSTE_VERROU, '-')) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`);

function retirer() {
  exec(`DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'; DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}';`);
}
function creer() {
  exec(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, lg_EMPLACEMENT_ID, lg_USER_CREATEUR_ID, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${SID}', '${REF_S}', 'RAYON', 'MANUELLE', 'A_TRAITER', 'ZZE2E', '1', '${U1[0]}', NOW() - INTERVAL 1 HOUR, NOW() - INTERVAL 1 HOUR)`);
  /* quantites differentes d'une ligne a l'autre */
  [[2, 7], [5, 3]].forEach(([qte, reserve], i) => exec(`INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE,`
    + ` int_STOCK_RAYON, int_STOCK_RESERVE, int_SEUIL_DECLENCHEUR, int_CIBLE, int_DISPONIBLE, str_FORMULE, str_ETAT, dt_CREATED, dt_UPDATED) VALUES ('${SID}-D${i}', '${SID}', '${P[i]}',`
    + ` ${qte}, ${qte}, 0, 1, ${reserve}, 5, ${qte + 1}, ${reserve}, 'ZZE2E', 'PROPOSEE', NOW() - INTERVAL 1 HOUR, NOW() - INTERVAL 1 HOUR)`));
}

async function poste(b, nom, taille) {
  const ctx = await b.newContext({ viewport: taille || { width: 1366, height: 768 } });
  await ctx.addInitScript((n) => { try { localStorage.setItem('prestige.poste', n); localStorage.setItem('prestige.poste.demande', '1'); } catch (e) { /* rien */ } }, nom);
  const p = await ctx.newPage();
  p.erreurs = []; p.on('pageerror', (e) => p.erreurs.push(String(e.message)));
  await connexion(p, ENV_E2E.LOGIN, 'e2etest');
  return p;
}
async function ouvrirMenuReserve(p) {
  const libR = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
    if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
  const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
  await ouvrirMenu(p, texte(libR[0]), texte(libR[1]));
  await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
  await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
}
/* double-clic sur la suggestion ; rend l'etat de la fenetre ouverte */
async function ouvrirSuggestion(p) {
  await p.waitForTimeout(600);
  /* l'etat de la fenetre n'est definitif qu'apres la reponse d'ouverture (elle peut attendre une autre ouverture) */
  const rep = p.waitForResponse((r) => /\/ouvrir/.test(r.url()), { timeout: 60000 });
  await p.locator('.x-grid-row').filter({ visible: true, hasText: REF_S }).first().dblclick();
  await rep;
  await p.waitForFunction(() => Ext.ComponentManager.all.getArray().some((x) => x.isXType && x.isXType('button') && x.text === 'Traiter la suggestion' && x.rendered && x.isVisible(true)), null, { timeout: 30000 });
  await p.waitForTimeout(1500);
  return etat(p);
}
async function etat(p) {
  return p.evaluate(() => {
    const w = Ext.ComponentQuery.query('window{isVisible()}').filter((x) => x.down('gridpanel') && x.query('button[text=Traiter la suggestion]').length)[0];
    const btn = w.query('button[text=Traiter la suggestion]')[0];
    const bandeau = Array.from(w.getEl().dom.querySelectorAll('div')).filter((d) => /⚠/.test(d.textContent) && d.offsetParent !== null && d.children.length <= 2).map((d) => d.textContent.replace(/\s+/g, ' ').trim()).sort((a, b) => a.length - b.length)[0] || '';
    return { fen: w.getId(), grille: w.down('gridpanel').getId(), traiterActif: !btn.isDisabled(), bandeau };
  });
}
async function fermer(p, fen) {
  const lib = p.waitForResponse((r) => /\/liberer/.test(r.url()), { timeout: 15000 }).catch(() => null);
  await p.locator('#' + fen + ' .x-tool-close').first().click();
  await lib;
  await p.waitForTimeout(500);
}
/* double-clic sur la quantite retenue de la premiere ligne : l'editeur s'ouvre-t-il ? */
async function editeurOuvert(p, e) {
  const cel = await p.evaluate((g) => { const gr = Ext.getCmp(g); const col = gr.headerCt.getGridColumns().find((c) => /retenue/i.test(c.text || ''));
    return col ? col.getId() : null; }, e.grille);
  if (!cel) { return 'colonne absente'; }
  await p.locator('#' + e.grille + ' .x-grid-row').first().locator('td.x-grid-cell-' + cel).click();
  await p.waitForTimeout(600);
  const ouvert = await p.evaluate(() => Array.from(document.querySelectorAll('.x-editor')).some((x) => x.offsetParent !== null));
  /* Echap seulement si une saisie est ouverte : sinon il fermerait la fenetre */
  if (ouvert) { await p.keyboard.press('Escape').catch(() => {}); }
  return ouvert;
}

(async () => {
  ok('Précondition : 2 produits et un second utilisateur nommé', P.length === 2 && U2.length === 2 && !!U2[1], P.length + ' ' + U2.join('|'));
  if (P.length !== 2 || U2.length !== 2) { process.exit(1); }
  let b = null;
  const stocksAvant = stocks();
  try {
    droits.forEach((d) => d.accorder());
    retirer();
    creer();
    b = await ENV_E2E.lancer(chromium);
    const pA = await poste(b, PA), pB = await poste(b, PB);
    await ouvrirMenuReserve(pA);
    await ouvrirMenuReserve(pB);

    /* 1. poste A */
    const eA = await ouvrirSuggestion(pA);
    ok('1. Poste A : saisie permise, pas de bandeau', eA.traiterActif && !eA.bandeau, JSON.stringify(eA));
    ok('1. Verrou en base : utilisateur et poste A', verrou() === `${U1[0]}|${PA}`, verrou());

    /* 2. poste B, meme utilisateur */
    const eB = await ouvrirSuggestion(pB);
    ok('2. Poste B (même utilisateur) : consultation seule, « Traiter la suggestion » grisé', !eB.traiterActif, JSON.stringify(eB));
    ok('2. Bandeau du poste B : nom de l\'utilisateur et poste A', eB.bandeau.indexOf(U1[1]) >= 0 && eB.bandeau.indexOf('poste ' + PA) >= 0 && /d[ée]j[àa] ouvert/i.test(eB.bandeau), eB.bandeau);
    ok('2. Poste B : la quantité retenue ne s\'édite pas', (await editeurOuvert(pB, eB)) === false);
    ok('2. Verrou inchangé (toujours poste A)', verrou() === `${U1[0]}|${PA}`, verrou());
    const forcé = await pB.evaluate(async (id) => { const n = localStorage.getItem('prestige.poste');
      const r = await fetch('../api/v1/suggestion-reserve/' + encodeURIComponent(id) + '/traiter', { method: 'PUT', credentials: 'same-origin', headers: { 'X-Poste': encodeURIComponent(n) } });
      return r.json(); }, SID);
    ok('2. Traitement envoyé quand même depuis le poste B : refusé, avec le nom du poste A', forcé.success === false && String(forcé.message).indexOf(PA) >= 0, JSON.stringify(forcé));
    ok('2. Aucun mouvement de réserve, stocks inchangés', q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}'`) === '0' && stocks() === stocksAvant, stocks());

    /* 3. ergonomie de la fenetre en consultation seule, bandeau affiche, aux trois tailles */
    await require('../outils/ergonomie-ecran').controler(pB, ok, { racine: '#' + eB.fen, grille: '#' + eB.grille, libelle: '3. Fenêtre de la suggestion ouverte sur un autre poste (consultation seule)', boutonsRequis: true });
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await pB.setViewportSize({ width: w, height: h });
      await pB.waitForTimeout(700);
      const m = await pB.evaluate((f) => { const el = Array.from(Ext.getCmp(f).getEl().dom.querySelectorAll('div')).filter((d) => /⚠/.test(d.textContent) && d.offsetParent !== null && d.children.length <= 2)
        .sort((a, b) => a.textContent.length - b.textContent.length)[0]; if (!el) { return null; } const r = el.getBoundingClientRect();
        return { g: Math.round(r.left), d: Math.round(r.right), h: Math.round(r.top), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, coupe: el.scrollWidth > el.clientWidth + 1 }; }, eB.fen);
      ok(`3. [${w}x${h}] Bandeau entier dans l'écran, texte non coupé`, !!m && m.g >= 0 && m.d <= m.vw && m.h >= 0 && m.b <= m.vh && !m.coupe, JSON.stringify(m));
    }
    await pB.setViewportSize({ width: 1366, height: 768 });

    /* 4. A ferme, B rouvre, A rouvre */
    await fermer(pA, eA.fen);
    ok('4. Poste A ferme la fenêtre : verrou libéré', verrou() === '-|-', verrou());
    await fermer(pB, eB.fen);
    const eB2 = await ouvrirSuggestion(pB);
    ok('4. Poste B rouvre : saisie permise, verrou poste B', eB2.traiterActif && !eB2.bandeau && verrou() === `${U1[0]}|${PB}`, JSON.stringify(eB2) + ' ' + verrou());
    const eA2 = await ouvrirSuggestion(pA);
    ok('4. Poste A rouvre : consultation seule, bandeau qui nomme le poste B', !eA2.traiterActif && eA2.bandeau.indexOf('poste ' + PB) >= 0 && eA2.bandeau.indexOf(U1[1]) >= 0, JSON.stringify(eA2));
    await fermer(pA, eA2.fen);
    ok('4. Le poste A ferme sa consultation : le verrou du poste B reste', verrou() === `${U1[0]}|${PB}`, verrou());
    await fermer(pB, eB2.fen);

    /* 5. un autre utilisateur sur le poste C tient la suggestion */
    exec(`UPDATE t_suggestion_reserve SET lg_USER_VERROU_ID = '${U2[0]}', str_POSTE_VERROU = '${PC}', str_POSTE_VERROU_NOM = '${PC}', dt_VERROU = NOW() WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`);
    const eA3 = await ouvrirSuggestion(pA);
    ok('5. Autre utilisateur sur le poste C : consultation seule, son nom et le poste C', !eA3.traiterActif && eA3.bandeau.indexOf(U2[1]) >= 0 && eA3.bandeau.indexOf('poste ' + PC) >= 0, JSON.stringify(eA3));
    await fermer(pA, eA3.fen);
    ok('5. Verrou de l\'autre utilisateur intact', verrou() === `${U2[0]}|${PC}`, verrou());
    exec(`UPDATE t_suggestion_reserve SET lg_USER_VERROU_ID = NULL, str_POSTE_VERROU = NULL, str_POSTE_VERROU_NOM = NULL, dt_VERROU = NULL WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`);

    /* 6. deux onglets du meme poste */
    const pA2 = await pA.context().newPage();
    pA2.erreurs = []; pA2.on('pageerror', (e) => pA2.erreurs.push(String(e.message)));
    await pA2.goto(pA.url());
    await pA2.waitForFunction(() => window.Ext && Ext.ComponentQuery.query('navigation').length > 0 && Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().childNodes.length > 0, null, { timeout: 120000 });
    await ouvrirMenuReserve(pA2);
    const eA4 = await ouvrirSuggestion(pA);
    const eA5 = await ouvrirSuggestion(pA2);
    ok('6. Deux onglets du même poste : saisie permise dans les deux', eA4.traiterActif && eA5.traiterActif && !eA4.bandeau && !eA5.bandeau, JSON.stringify([eA4, eA5]));
    await fermer(pA2, eA5.fen);
    await fermer(pA, eA4.fen);

    /* 7. ouvertures simultanees depuis A et B, la suggestion etant tenue 6 s */
    const tenue = new Promise((resolve, reject) => { const c = spawn('mariadb', [...ENV_E2E.MARIADB, DB, '-sN', '-e',
      `START TRANSACTION; SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}' FOR UPDATE; SELECT SLEEP(6); COMMIT;`]);
      c.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('connexion de blocage : code ' + code)))); c.on('error', reject); });
    await pA.waitForTimeout(1500);
    const t0 = Date.now();
    const [e7a, e7b] = await Promise.all([ouvrirSuggestion(pA), ouvrirSuggestion(pB)]);
    await tenue;
    const ms7 = Date.now() - t0;
    ok('7. Ordre forcé : les deux ouvertures ont attendu la suggestion tenue (plus de 3 s)', ms7 > 3000, ms7 + ' ms');
    ok('7. Ouvertures simultanées depuis A et B : une seule obtient la saisie, l\'autre est en consultation seule avec le nom du poste', (e7a.traiterActif !== e7b.traiterActif)
      && [e7a, e7b].filter((x) => !x.traiterActif).every((x) => /d[ée]j[àa] ouvert/.test(x.bandeau) && x.bandeau.indexOf(U1[1]) >= 0),
      JSON.stringify([e7a, e7b]) + ' ' + verrou());
    ok('7. Verrou en base = le poste qui a la saisie', verrou() === `${U1[0]}|${e7a.traiterActif ? PA : PB}`, verrou());
    await fermer(pA, e7a.fen);
    await fermer(pB, e7b.fen);

    ok('Bilan : aucun mouvement de réserve, stocks inchangés', q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}'`) === '0' && stocks() === stocksAvant, stocks());
    ok('Aucune erreur JavaScript', [pA, pB, pA2].every((p) => p.erreurs.length === 0), JSON.stringify([pA, pB, pA2].map((p) => p.erreurs.slice(0, 2))));
  } catch (e) {
    ok('Le test va jusqu\'au bout', false, String(e && e.stack).slice(0, 700));
  } finally {
    if (b) { await b.close().catch(() => {}); }
    try { retirer(); } catch (e) { ok('Retrait du jeu d\'essai', false, String(e && e.message).slice(0, 300)); }
    droits.forEach((d) => { try { d.reprendre(); } catch (e) { ok('Reprise des droits d\'essai', false, String(e && e.message).slice(0, 300)); } });
    ok('Nettoyage : suggestion d\'essai retirée', q(`SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`) === '0' && q(`SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`) === '0');
  }
  const ko = res.filter((r) => !r.c).length;
  console.log(`\n${res.length - ko}/${res.length} ${ko ? 'ECHEC' : 'OK'}`);
  process.exit(ko ? 1 : 0);
})();
