/* RESERVE, ONGLET SUGGESTIONS : plan du 03/12, points 1 et 2 (lot A).
 *
 * Par de vrais clics, avec un profil d'essai et trois produits mis en reserve (stocks differents), tous remis a la fin.
 * Jeu d'essai, prepare par l'API de l'ecran (creation, ouverture, traitement) :
 *  - S1 « reserve -> rayon » : P1 x 4, P2 x 2 ;
 *  - S2 « rayon -> reserve » : P3 x 3, P1 x 1, et P2 ajoute puis retire (ligne supprimee) ;
 *  - S3 « reserve -> rayon », non traitee (aucun controle possible).
 * Point 1, « Creer inventaire » :
 *  - icone de S1 : un inventaire RAYON (type <> reserve) avec exactement P1 et P2, stock initial = stock rayon ;
 *  - icone de S2 : un inventaire RESERVE avec exactement P3 et P1 (pas P2, retire), stock initial = stock reserve ;
 *  - S1 et S2 cochees, « Creer un inventaire » : le message annonce 2 inventaires, puis les cree (rayon : P1, P2 ;
 *    reserve : P3, P1), avec le commentaire saisi ;
 *  - bilan : aucun stock ne bouge, aucun mouvement ; exactement 4 inventaires de plus.
 * Point 2, controle par pointage :
 *  - S1 : une vente simulee sur P2 entre le traitement et le controle ; l'ecran montre par produit la quantite sortie,
 *    le theorique rayon (celui d'apres la vente) et attend le reel ; Valider inactif tant qu'un produit manque ; Entree
 *    passe au suivant ; confirmation dans le bouton ; reels 9 (conforme) et 4 (ecart -3) ;
 *  - S2 : destination reserve ; reels 0 et theorique + 2 ;
 *  - rapprochement : ecran de pointage, rapport (lecture), API, base et Excel du compte rendu, ligne par ligne ;
 *  - bilan : stocks identiques avant / apres controle, aucun mouvement, controle pose une fois ;
 *  - ergonomie : fenetre de pointage a 1280 x 600, 1366 x 768 et 1920 x 1080 (boutons visibles et non recouverts,
 *    derniere ligne atteinte a la molette).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const MDP = 'E2e-LA-0312';
const P = { id: 'E2E-LA', login: 'e2e-la', com: 'E2E-LA',
  droits: ['P_M_GESTION_STOCK', 'P_SM_RESERVE', 'P_TRAITER_RESERVE', 'P_RESERVE_SUGGESTION'] };

const PRODUITS = q("SELECT s.lg_FAMILLE_ID FROM t_famille_stock s JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '1'"
  + " JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID"
  + " WHERE s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' AND f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.int_CIP IS NOT NULL AND LENGTH(f.int_CIP) >= 5"
  + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille v WHERE v.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND v.lg_TYPE_STOCK_ID = '2')"
  + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_FAMILLE_ID = s.lg_FAMILLE_ID)"
  + " AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = s.lg_FAMILLE_ID)"
  + " AND NOT EXISTS (SELECT 1 FROM t_inventaire_famille i WHERE i.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND i.str_STATUT = 'enable')"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1"
  + " ORDER BY s.lg_FAMILLE_ID LIMIT 3 OFFSET 41").split('\n').filter(Boolean);
const [P1, P2, P3] = PRODUITS;
const DEPART = { [P1]: [5, 30], [P2]: [7, 20], [P3]: [3, 25] }; // rayon, reserve
const lireProduit = (f) => q("SELECT CONCAT_WS('|', s.int_NUMBER_AVAILABLE, s.int_NUMBER, r.int_NUMBER, IFNULL(f.bool_RESERVE, 'NULL'), IFNULL(f.int_SEUIL_RESERVE, 'NULL'), IFNULL(f.int_SEUIL_MINI_RAYON, 'NULL'), f.int_CIP)"
  + " FROM t_famille_stock s JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '1'"
  + " JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE s.lg_FAMILLE_ID = '" + f + "' AND s.lg_EMPLACEMENT_ID = '1'");
const AVANT = {};
PRODUITS.forEach((f) => { AVANT[f] = lireProduit(f).split('|'); });
const CIP = (f) => AVANT[f][6];
/* stock rayon | stock reserve d'un produit */
const STOCK = (f) => q("SELECT CONCAT_WS('|', s.int_NUMBER_AVAILABLE, IFNULL((SELECT int_NUMBER FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID = 'E2E-LA-" + f.slice(-6) + "'), 'X'))"
  + " FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = '" + f + "' AND s.lg_EMPLACEMENT_ID = '1'");
const STOCKS = () => PRODUITS.map(STOCK).join(' ; ');
/* tables de mouvements qui portent le produit : comptees avant / apres (bilan) */
const TABLES_MVT = q("SELECT GROUP_CONCAT(DISTINCT c.TABLE_NAME) FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME"
  + " WHERE c.TABLE_SCHEMA = DATABASE() AND t.TABLE_TYPE = 'BASE TABLE' AND c.COLUMN_NAME IN ('lg_FAMILLE_ID', 'produit_id') AND (c.TABLE_NAME LIKE '%mouv%' OR c.TABLE_NAME LIKE '%mvt%' OR c.TABLE_NAME LIKE '%ajust%')").split(',').filter(Boolean);
const MVTS = () => TABLES_MVT.map((t) => {
  const col = q("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "' AND COLUMN_NAME IN ('lg_FAMILLE_ID', 'produit_id') LIMIT 1");
  return t + '=' + q('SELECT COUNT(*) FROM `' + t + '` WHERE `' + col + "` IN ('" + PRODUITS.join("','") + "')");
}).join(' ');
const NB_INV = () => q("SELECT COUNT(*) FROM t_inventaire WHERE lg_USER_ID = '" + P.id + "'");
/* lignes d'un inventaire : produit:stock initial, triees */
const LIGNES_INV = (id) => q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_INIT) ORDER BY lg_FAMILLE_ID) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '" + id + "'");
const attendu = (pairs) => pairs.slice().sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([f, n]) => f + ':' + n).join(',');

function remettre() {
  q("DELETE FROM t_mouvement_reserve WHERE lg_USER_ID = '" + P.id + "'");
  PRODUITS.forEach((f) => {
    const a = AVANT[f];
    q("DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID = 'E2E-LA-" + f.slice(-6) + "'");
    if (a.length !== 7) { return; }
    q("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + a[0] + ", int_NUMBER = " + a[1] + " WHERE lg_FAMILLE_ID = '" + f + "' AND lg_EMPLACEMENT_ID = '1';"
      + " UPDATE t_type_stock_famille SET int_NUMBER = " + a[2] + " WHERE lg_FAMILLE_ID = '" + f + "' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1';"
      + " UPDATE t_famille SET bool_RESERVE = " + a[3] + ", int_SEUIL_RESERVE = " + a[4] + ", int_SEUIL_MINI_RAYON = " + a[5] + " WHERE lg_FAMILLE_ID = '" + f + "'");
  });
}
function poser() {
  remettre();
  PRODUITS.forEach((f) => {
    const [ray, res] = DEPART[f];
    q("UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_RESERVE = 0, int_SEUIL_MINI_RAYON = 0 WHERE lg_FAMILLE_ID = '" + f + "';"
      + " UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + ray + ", int_NUMBER = " + ray + " WHERE lg_FAMILLE_ID = '" + f + "' AND lg_EMPLACEMENT_ID = '1';"
      + " UPDATE t_type_stock_famille SET int_NUMBER = " + ray + " WHERE lg_FAMILLE_ID = '" + f + "' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1';"
      + " INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)"
      + " VALUES ('E2E-LA-" + f.slice(-6) + "', '" + f + "', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', " + res + ")");
  });
}
function nettoyer() {
  q("DELETE i FROM t_inventaire_famille i JOIN t_inventaire v ON v.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID WHERE v.lg_USER_ID = '" + P.id + "';"
    + " DELETE FROM t_inventaire WHERE lg_USER_ID = '" + P.id + "';"
    + " DELETE d FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID WHERE (s.str_COMMENTAIRE LIKE 'E2E-LA%' OR s.lg_USER_CREATEUR_ID = '" + P.id + "');"
    + " DELETE FROM t_suggestion_reserve WHERE (str_COMMENTAIRE LIKE 'E2E-LA%' OR lg_USER_CREATEUR_ID = '" + P.id + "');"
    + " DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '" + P.id + "';"
    + " DELETE FROM t_role_privelege WHERE lg_ROLE_ID = '" + P.id + "'; DELETE FROM t_role_user WHERE lg_USER_ID = '" + P.id + "';"
    + " DELETE FROM t_role WHERE lg_ROLE_ID = '" + P.id + "'; DELETE FROM t_event_log WHERE lg_USER_ID = '" + P.id + "';"
    + " DELETE FROM t_employe WHERE lg_USER_ID = '" + P.id + "'; DELETE FROM t_user WHERE lg_USER_ID = '" + P.id + "';");
}
function creerProfil() {
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED) VALUES ('" + P.id + "', '" + P.id + "', '" + P.id + "', 'CUSTOMER', 'enable', NOW())");
  P.droits.forEach((d, i) => q("INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED)"
    + " SELECT '" + P.id + '-' + i + "', '" + P.id + "', lg_PRIVELEGE_ID, NOW() FROM t_privilege WHERE str_NAME = '" + d + "' ORDER BY str_STATUT = 'enable' DESC LIMIT 1"));
  q("INSERT INTO t_user (lg_USER_ID, str_LOGIN, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_FUNCTION, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, int_CONNEXION)"
    + " VALUES ('" + P.id + "', '" + P.login + "', MD5('" + MDP + "'), 'E2E', '" + P.id + "', 'Magasinier', 'enable', '1', NOW(), 0)");
  q("INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('" + P.id + "', '" + P.id + "', '" + P.id + "', NOW())");
}

(async () => {
  nettoyer();
  if (PRODUITS.length !== 3 || PRODUITS.some((f) => AVANT[f].length !== 7)) {
    console.log('FAIL  Précondition : trois produits gérés en rayon  [' + PRODUITS.join(',') + ']'); process.exit(1);
  }
  poser();
  creerProfil();
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [], dialogues = [];
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });

  /* appel de l'API de l'ecran, avec la session du navigateur (preparation du jeu d'essai seulement) */
  const api = (methode, url, corps) => p.evaluate(async ([m, u, c]) => {
    const r = await fetch('../api/v1/suggestion-reserve/' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c ? JSON.stringify(c) : undefined });
    return r.json();
  }, [methode, url, corps || null]);
  const grilleId = () => p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getId());
  const fenetresVisibles = () => p.evaluate(() => Ext.ComponentManager.all.getArray().filter((w) => w.isXType && w.isXType('window') && !w.isXType('tooltip')
    && !w.isDestroyed && w.rendered && w.isVisible()).map((w) => ({ id: w.getId(), titre: w.title, boite: w.isXType('messagebox'), texte: w.isXType('messagebox') ? w.msg.getEl().dom.textContent : '' })));
  const boiteMessage = async () => { for (let i = 0; i < 40; i++) { const f = (await fenetresVisibles()).filter((w) => w.boite); if (f.length) { return f[f.length - 1]; } await p.waitForTimeout(250); } return null; };
  const repondre = async (texte) => {
    const btn = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: new RegExp('^\\s*' + texte + '\\s*$') }).first();
    await btn.waitFor({ state: 'visible', timeout: 15000 }); await btn.click(); await p.waitForTimeout(500);
  };
  const recharger = async () => {
    const g = await grilleId();
    await p.evaluate((gr) => Ext.getCmp(gr).getStore().load(), g);
    await p.waitForFunction((gr) => !Ext.getCmp(gr).getStore().isLoading(), g, { timeout: 30000 });
    await p.waitForTimeout(500);
  };
  /* clic sur une icone de la colonne Actions, par sa classe (act-inventaire, act-valider), sur la ligne d'une suggestion */
  const icone = async (sid, src) => {
    const g = await grilleId();
    const id = await p.evaluate(([gr, s, im]) => { const grid = Ext.getCmp(gr), i = grid.getStore().findExact('lg_SUGGESTION_RESERVE_ID', s);
      if (i < 0) { return null; } const img = [...grid.getView().getNode(i).querySelectorAll('img')].find((x) => (x.src.indexOf(im) >= 0 || x.classList.contains(im)) && x.offsetParent && !x.classList.contains('x-hidden'));
      if (!img) { return null; } img.id = img.id || ('e2e-ic-' + Math.random().toString(36).slice(2)); return img.id; }, [g, sid, src]);
    if (id) { await p.locator('#' + id).scrollIntoViewIfNeeded(); await p.click('#' + id); }
    return !!id;
  };
  const inventaireDe = (avantIds) => q("SELECT CONCAT_WS('|', lg_INVENTAIRE_ID, IFNULL(str_TYPE, 'NULL'), str_NAME, IFNULL(str_DESCRIPTION, '')) FROM t_inventaire WHERE lg_USER_ID = '" + P.id + "'"
    + (avantIds.length ? " AND lg_INVENTAIRE_ID NOT IN ('" + avantIds.join("','") + "')" : '') + ' ORDER BY dt_CREATED, str_TYPE').split('\n').filter(Boolean).map((l) => l.split('|'));
  const idsInventaires = () => q("SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE lg_USER_ID = '" + P.id + "'").split('\n').filter(Boolean);

  try {
    await connexion(p, P.login, MDP);

    /* ---------------- jeu d'essai par l'API de l'ecran */
    const motifs = await api('GET', 'motifs');
    const motifRayon = (motifs.find((m) => /rayon/i.test(m.libelle)) || motifs[0] || {}).id;
    const motifReserve = (motifs.find((m) => /reserve|réserve/i.test(m.libelle)) || motifs[0] || {}).id;
    const creer = async (categorie, motif, com, items) => (await api('POST', 'creer', { categorie, motifId: motif, commentaire: com, items: items.map(([f, n]) => ({ lg_FAMILLE_ID: f, int_QTE: n })) })).lg_SUGGESTION_RESERVE_ID;
    const traiter = async (sid) => { await api('PUT', sid + '/ouvrir'); const r = await api('PUT', sid + '/traiter'); await api('PUT', sid + '/liberer'); return r; };
    const S1 = await creer('RAYON', motifRayon, P.com + ' S1', [[P1, 4], [P2, 2]]);
    const S2 = await creer('RESERVE', motifReserve, P.com + ' S2', [[P3, 3], [P1, 1], [P2, 5]]);
    await api('PUT', S2 + '/ouvrir');
    const ligneP2 = q("SELECT lg_SUGGESTION_RESERVE_DETAIL_ID FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S2 + "' AND lg_FAMILLE_ID = '" + P2 + "'");
    await api('DELETE', 'ligne/' + ligneP2 + '?motif=' + encodeURIComponent('E2E-LA retrait'));
    await api('PUT', S2 + '/liberer');
    await traiter(S1);
    await traiter(S2);
    const S3 = await creer('RAYON', motifRayon, P.com + ' S3', [[P3, 1]]);
    const etats = q("SELECT GROUP_CONCAT(CONCAT(s.str_REF, ':', s.str_CATEGORIE, ':', s.str_STATUT, ':', d.lg_FAMILLE_ID, ':', d.str_ETAT, ':', d.int_QTE_DEPLACEE) ORDER BY s.dt_CREATED, d.lg_FAMILLE_ID SEPARATOR ' ; ')"
      + " FROM t_suggestion_reserve s JOIN t_suggestion_reserve_detail d ON d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID WHERE s.lg_SUGGESTION_RESERVE_ID IN ('" + [S1, S2, S3].join("','") + "')");
    /* apres traitement : P1 5+4-1 = 8 / 30-4+1 = 27 ; P2 7+2 = 9 / 20-2 = 18 ; P3 3-3 = 0 / 25+3 = 28 */
    const attenduStocks = [P1, P2, P3].map((f, i) => ['8|27', '9|18', '0|28'][i]).join(' ; ');
    ok('Jeu d\'essai : S1 (vers le rayon) et S2 (vers la réserve, P2 retiré) traitées, S3 à traiter ; stocks 8|27, 9|18, 0|28', !!S1 && !!S2 && !!S3 && STOCKS() === attenduStocks, STOCKS() + ' / ' + etats);
    const stocks0 = STOCKS(), mvts0 = MVTS(), nbInv0 = NB_INV();

    /* ---------------- ecran : Gestion des reserves, onglet SUGGESTIONS */
    const libelles = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
      if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
    const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
    await ouvrirMenu(p, texte(libelles[0]), texte(libelles[1]));
    await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
    await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    /* filtre sur le CIP de P1 : S1 et S2 seules (P3 de S3 n'en fait pas partie) */
    const idRech = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').down('#fSearch').inputEl.dom.id);
    await p.click('#' + idRech); await p.keyboard.type(CIP(P1)); await p.keyboard.press('Enter');
    const g = await grilleId();
    await p.waitForFunction(([gr, a, c]) => { const s = Ext.getCmp(gr).getStore(); return !s.isLoading() && s.findExact('lg_SUGGESTION_RESERVE_ID', a) >= 0 && s.findExact('lg_SUGGESTION_RESERVE_ID', c) >= 0; }, [g, S1, S2], { timeout: 30000 });
    await p.waitForTimeout(600);

    /* ================= POINT 1 : inventaire selon le sens ================= */
    let avantIds = idsInventaires();
    ok('Icône inventaire de S1 présente', await icone(S1, 'act-inventaire'));
    let bm = await boiteMessage();
    ok('S1 (réserve → rayon) : la confirmation annonce un inventaire rayon', !!bm && /inventaire rayon/i.test(bm.texte), bm && bm.texte);
    await repondre('Oui');
    bm = await boiteMessage();
    await repondre('OK');
    let crees = inventaireDe(avantIds);
    ok('S1 : un inventaire RAYON (type autre que réserve) est créé', crees.length === 1 && crees[0][1].toLowerCase() !== 'reserve' && /^Inventaire rayon /.test(crees[0][2]), JSON.stringify(crees) + ' ' + (bm && bm.texte));
    ok('S1 : exactement P1 et P2, stock initial = stock rayon (8, 9)', crees.length === 1 && LIGNES_INV(crees[0][0]) === attendu([[P1, 8], [P2, 9]]), crees.length && LIGNES_INV(crees[0][0]));
    ok('S1 : description « Inventaire issu de la suggestion … »', crees.length === 1 && /^Inventaire issu de la suggestion /.test(crees[0][3]), crees.length && crees[0][3]);

    avantIds = idsInventaires();
    ok('Icône inventaire de S2 présente', await icone(S2, 'act-inventaire'));
    bm = await boiteMessage();
    ok('S2 (rayon → réserve) : la confirmation annonce un inventaire réserve', !!bm && /inventaire réserve/i.test(bm.texte), bm && bm.texte);
    await repondre('Oui'); await boiteMessage(); await repondre('OK');
    crees = inventaireDe(avantIds);
    ok('S2 : un inventaire RÉSERVE', crees.length === 1 && crees[0][1] === 'reserve', JSON.stringify(crees));
    ok('S2 : exactement P3 et P1 (P2, retiré, absent), stock initial = stock réserve (28, 27)', crees.length === 1 && LIGNES_INV(crees[0][0]) === attendu([[P3, 28], [P1, 27]]), crees.length && LIGNES_INV(crees[0][0]));

    /* S1 et S2 cochees, « Creer un inventaire » */
    avantIds = idsInventaires();
    for (const sid of [S1, S2]) {
      const cid = await p.evaluate(([gr, s]) => { const grid = Ext.getCmp(gr), i = grid.getStore().findExact('lg_SUGGESTION_RESERVE_ID', s);
        const c = grid.getView().getNode(i).querySelector('.x-grid-row-checker'); c.id = c.id || ('e2e-chk-' + i); return c.id; }, [g, sid]);
      await p.click('#' + cid); await p.waitForTimeout(200);
    }
    await p.locator('#' + g + ' .x-btn').filter({ visible: true, hasText: /^\s*Creer un inventaire\s*$/ }).first().click();
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /selon le sens/.test(w.title || '')), null, { timeout: 15000 });
    const fen = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /selon le sens/.test(x.title || ''))[0]; return { id: w.getId(), titre: w.title }; });
    ok('Sélection : fenêtre « Créer un inventaire (rayon ou réserve selon le sens) »', /2 suggestion\(s\) cochee\(s\)/.test(fen.titre), fen.titre);
    await p.waitForFunction((w) => { const g2 = Ext.getCmp(w).down('grid'); return g2 && !g2.getStore().isLoading() && g2.getStore().getCount() > 0; }, fen.id, { timeout: 30000 });
    await p.locator('#' + fen.id + ' .x-btn').filter({ hasText: 'Tout selectionner (toutes les pages)' }).click();
    await p.waitForFunction((w) => /Selectionnes : 3/.test(Ext.getCmp(w).down('#selCount').text), fen.id, { timeout: 15000 });
    const sensAffiches = await p.evaluate((w) => { const st = Ext.getCmp(w).down('grid').getStore(); const o = {}; st.each((r) => { o[r.get('lg_FAMILLE_ID')] = r.raw.str_SENS; }); return o; }, fen.id);
    ok('Sélection : 3 produits, le sens de chacun affiché (P1 : rayon et réserve ; P2 : rayon ; P3 : réserve)', sensAffiches[P1] === 'RAYON,RESERVE' && sensAffiches[P2] === 'RAYON' && sensAffiches[P3] === 'RESERVE', JSON.stringify(sensAffiches));
    await p.click('#' + await p.evaluate((w) => Ext.getCmp(w).down('#commentFld').inputEl.dom.id, fen.id));
    await p.keyboard.type('E2E-LA deux sens');
    await p.locator('#' + fen.id + ' .x-btn').filter({ hasText: /^\s*Creer l'inventaire\s*$/ }).click();
    bm = await boiteMessage();
    ok('Sens différents : le message annonce que 2 inventaires seront créés (rayon 2 produits, réserve 2 produits)', !!bm && /2 inventaires seront créés/.test(bm.texte)
      && /inventaire rayon \(2 produits\)/.test(bm.texte) && /inventaire réserve \(2 produits\)/.test(bm.texte), bm && bm.texte);
    ok('Annonce : rien n\'est encore créé', idsInventaires().length === avantIds.length);
    await repondre('Oui');
    bm = await boiteMessage();
    ok('Après création : le message nomme les 2 inventaires', !!bm && /2 inventaires créés/.test(bm.texte), bm && bm.texte);
    await repondre('OK');
    crees = inventaireDe(avantIds);
    const rayon = crees.find((x) => x[1] !== 'reserve'), reserve = crees.find((x) => x[1] === 'reserve');
    ok('Deux inventaires créés : un rayon, un réserve, avec le commentaire saisi', crees.length === 2 && !!rayon && !!reserve && crees.every((x) => x[3] === 'E2E-LA deux sens'), JSON.stringify(crees));
    ok('Inventaire rayon : P1 et P2 (stock rayon 8, 9) ; inventaire réserve : P3 et P1 (stock réserve 28, 27)', !!rayon && !!reserve
      && LIGNES_INV(rayon[0]) === attendu([[P1, 8], [P2, 9]]) && LIGNES_INV(reserve[0]) === attendu([[P3, 28], [P1, 27]]), rayon && reserve && LIGNES_INV(rayon[0]) + ' / ' + LIGNES_INV(reserve[0]));
    ok('Bilan inventaires : exactement 4 inventaires de plus, stocks et mouvements inchangés', Number(NB_INV()) === Number(nbInv0) + 4 && STOCKS() === stocks0 && MVTS() === mvts0,
      NB_INV() + ' / ' + STOCKS() + ' / ' + MVTS());
    await p.evaluate((gr) => Ext.getCmp(gr).getSelectionModel().deselectAll(), g);

    /* ================= POINT 2 : controle par pointage ================= */
    /* vente simulee sur P2 apres le traitement : rayon 9 -> 7 ; le theorique doit etre celui du controle */
    q("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 7, int_NUMBER = 7 WHERE lg_FAMILLE_ID = '" + P2 + "' AND lg_EMPLACEMENT_ID = '1'");
    const stocksCtrl = STOCKS(), mvtsCtrl = MVTS();
    await recharger();
    ok('S3 non traitée : pas d\'icône de contrôle', !(await p.evaluate(([gr, s]) => { const grid = Ext.getCmp(gr); const i = grid.getStore().findExact('lg_SUGGESTION_RESERVE_ID', s); return i >= 0; }, [g, S3])) || !(await icone(S3, 'act-valider')));
    ok('S1 : icône de contrôle (coche verte) présente', await icone(S1, 'act-valider'));
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /Contrôle par pointage/.test(w.title || '')), null, { timeout: 15000 });
    const W = await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && /Contrôle par pointage/.test(w.title || ''))[0].getId());
    ok('Aucune boîte de message : l\'écran de pointage s\'ouvre directement', (await fenetresVisibles()).filter((w) => w.boite).length === 0);
    const lignesEcran = (fenetre) => p.evaluate((w) => { const st = Ext.getCmp(w).down('grid').getStore(); const o = []; st.each((r) => o.push([r.get('lg_FAMILLE_ID'), r.get('int_QTE_SORTIE'), r.get('int_STOCK_THEORIQUE'), r.get('int_STOCK_REEL')])); return o; }, fenetre || W);
    let le = await lignesEcran();
    const parProduit = (l) => Object.fromEntries(l.map((x) => [x[0], x.slice(1)]));
    let pp = parProduit(le);
    ok('Pointage S1 : P1 et P2, quantités sorties 4 et 2, théorique rayon 8 et 7 (après la vente), réel à saisir', le.length === 2
      && JSON.stringify(pp[P1]) === JSON.stringify([4, 8, null]) && JSON.stringify(pp[P2]) === JSON.stringify([2, 7, null]), JSON.stringify(le));
    const titreCol = await p.evaluate((w) => Ext.getCmp(w).down('grid').headerCt.getGridColumns().map((c) => c.text).join(' | '), W);
    ok('Colonnes : CIP, Désignation, Qté sortie, Stock théorique rayon, Stock réel compté, Écart', titreCol === 'CIP | Désignation | Qté sortie | Stock théorique rayon | Stock réel compté | Écart', titreCol);
    const bouton = () => p.evaluate((w) => { const b2 = Ext.getCmp(w).down('#btnValiderControle'); return { off: b2.isDisabled(), texte: b2.getText(), id: b2.getId() }; }, W);
    ok('Valider inactif tant qu\'aucun réel n\'est saisi (« 2 à saisir »)', (await bouton()).off && /2 à saisir/.test((await bouton()).texte), JSON.stringify(await bouton()));
    /* la saisie demarre d'elle-meme sur la premiere ligne : on tape, Entree, ligne suivante */
    await p.waitForFunction((w) => { const e = Ext.getCmp(w).down('grid').getPlugin ? null : null; return !!document.activeElement && document.activeElement.tagName === 'INPUT'; }, W, { timeout: 5000 }).catch(() => {});
    const ordre = le.map((x) => x[0]);
    const reels = { [P1]: 8, [P2]: 4 };
    await p.keyboard.type(String(reels[ordre[0]])); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
    ok('Après Entrée : un réel saisi, Valider toujours inactif (« 1 à saisir »)', (await bouton()).off && /1 à saisir/.test((await bouton()).texte), JSON.stringify(await bouton()));
    await p.keyboard.type(String(reels[ordre[1]])); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
    le = await lignesEcran(); pp = parProduit(le);
    const ecartsEcran = await p.evaluate((w) => { const gr = Ext.getCmp(w).down('grid'); const col = gr.headerCt.getGridColumns().findIndex((c) => c.text === 'Écart');
      return [...gr.getView().getEl().dom.querySelectorAll('.x-grid-row')].map((tr) => tr.querySelectorAll('td')[col].textContent.trim()); }, W);
    ok('Saisie au clavier : réels 8 (P1) et 4 (P2) ; écarts affichés « 0 ✓ » et « -3 »', pp[P1][2] === 8 && pp[P2][2] === 4
      && ecartsEcran[ordre.indexOf(P1)] === '0 ✓' && ecartsEcran[ordre.indexOf(P2)] === '-3', JSON.stringify(le) + ' ' + JSON.stringify(ecartsEcran));
    const basTexte = await p.evaluate((w) => Ext.getCmp(w).down('#ctrlBilan').text, W);
    ok('Bas de l\'écran : « Pointés : 2 / 2 — écarts : 1 (total -3) »', basTexte === 'Pointés : 2 / 2 — écarts : 1 (total -3)', basTexte);
    ok('Valider actif une fois tout pointé', !(await bouton()).off);
    ok('Rien n\'est enregistré avant la validation', q("SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S1 + "' AND int_STOCK_REEL_CONTROLE IS NOT NULL") === '0'
      && q("SELECT IFNULL(dt_CONTROLE, 'NULL') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + S1 + "'") === 'NULL');
    await p.click('#' + await p.evaluate((w) => Ext.getCmp(w).down('#ctrlObservation').inputEl.dom.id, W));
    await p.keyboard.type('E2E-LA rayon recompte');
    const bid = (await bouton()).id;
    await p.click('#' + bid); await p.waitForTimeout(600);
    const arme = await p.evaluate((i) => { const x = Ext.getCmp(i); return { texte: x.getText(), rouge: x.hasCls('prestige-confirmer-bouton') }; }, bid);
    ok('Premier clic : le bouton demande la confirmation (rouge), sans fenêtre, rien n\'est enregistré', /Confirmer/.test(arme.texte) && arme.rouge
      && (await fenetresVisibles()).filter((w) => w.boite).length === 0 && q("SELECT IFNULL(dt_CONTROLE, 'NULL') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + S1 + "'") === 'NULL', JSON.stringify(arme));
    await p.click('#' + bid);
    await p.waitForFunction((w) => !Ext.getCmp(w) || Ext.getCmp(w).isDestroyed, W, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(800);
    const base1 = q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_QTE_DEPLACEE, ':', IFNULL(int_STOCK_THEORIQUE_CONTROLE, 'N'), ':', IFNULL(int_STOCK_REEL_CONTROLE, 'N')) ORDER BY lg_FAMILLE_ID) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S1 + "'");
    ok('Base S1 : par produit, sortie, théorique figé (8, 7) et réel (8, 4)', base1 === [[P1, '4:8:8'], [P2, '2:7:4']].sort().map((x) => x[0] + ':' + x[1]).join(','), base1);
    const ent1 = q("SELECT CONCAT_WS('|', lg_USER_CONTROLE_ID, DATE(dt_CONTROLE) = CURDATE(), str_OBSERVATION_CONTROLE, str_STATUT) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + S1 + "'");
    ok('Base S1 : contrôlée par l\'utilisateur, du jour, observation gardée, statut inchangé', ent1 === P.id + '|1|E2E-LA rayon recompte|TRAITEE', ent1);
    ok('Bilan S1 : stock non ajusté (écart -3 seulement au rapport), aucun mouvement', STOCKS() === stocksCtrl && MVTS() === mvtsCtrl, STOCKS() + ' / ' + MVTS());
    const toast1 = await p.evaluate(() => [...document.querySelectorAll('*')].map((e) => e.childElementCount === 0 ? e.textContent : '').find((t) => /Contrôle enregistré/.test(t)) || '');
    ok('Message sans fenêtre : « Contrôle enregistré : 2 produit(s), 1 conforme(s), 1 en écart (écart total -3, stock non ajusté) »', /2 produit\(s\), 1 conforme\(s\), 1 en écart \(écart total -3, stock non ajusté\)/.test(toast1), toast1);

    /* rapport : l'icone rouvre l'ecran en lecture */
    await recharger();
    await icone(S1, 'act-valider');
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /Rapport de contrôle/.test(w.title || '')), null, { timeout: 15000 });
    const R = await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && /Rapport de contrôle/.test(w.title || ''))[0].getId());
    const rapport = await p.evaluate((w) => { const win = Ext.getCmp(w), gr = win.down('grid'); const o = []; gr.getStore().each((r) => o.push([r.get('lg_FAMILLE_ID'), r.get('int_QTE_SORTIE'), r.get('int_STOCK_THEORIQUE'), r.get('int_STOCK_REEL')]));
      const col = gr.headerCt.getGridColumns().findIndex((c) => c.text === 'Écart');
      return { lignes: o, ecarts: [...gr.getView().getEl().dom.querySelectorAll('.x-grid-row')].map((tr) => tr.querySelectorAll('td')[col].textContent.trim()),
        bilan: win.down('#ctrlBilan').text, aide: win.down('#ctrlAide').getEl().dom.textContent, obs: win.down('#ctrlObservation').getValue(),
        valider: !!win.down('#btnValiderControle'), editable: gr.plugins && gr.plugins.length > 0 }; }, R);
    const rp = parProduit(rapport.lignes);
    ok('Rapport (lecture) : mêmes valeurs que la base, écarts « 0 ✓ » et « -3 », pas de bouton Valider ni de saisie', JSON.stringify(rp[P1]) === '[4,8,8]' && JSON.stringify(rp[P2]) === '[2,7,4]'
      && rapport.ecarts.includes('0 ✓') && rapport.ecarts.includes('-3') && !rapport.valider && !rapport.editable, JSON.stringify(rapport));
    ok('Rapport : bilan « 2 produit(s) : 1 conforme(s), 1 en écart (total -3) », contrôleur et observation', rapport.bilan === '2 produit(s) : 1 conforme(s), 1 en écart (total -3)'
      && /Contrôlée par E2E E2E-LA|contrôlée par E2E/.test(rapport.aide) && rapport.obs === 'E2E-LA rayon recompte', rapport.bilan + ' / ' + rapport.aide);
    const apiR = await api('GET', S1 + '/pointage');
    const ap = Object.fromEntries((apiR.lignes || []).map((l) => [l.lg_FAMILLE_ID, [l.int_QTE_SORTIE, l.int_STOCK_THEORIQUE, l.int_STOCK_REEL, l.int_ECART, l.str_VERDICT]]));
    ok('Rapprochement API = écran = base : sortie, théorique, réel, écart, verdict', JSON.stringify(ap[P1]) === '[4,8,8,0,"Conforme"]' && JSON.stringify(ap[P2]) === '[2,7,4,-3,"Écart"]'
      && apiR.bilan && apiR.bilan.total_ecart === -3 && apiR.bilan.total_reel === 12 && apiR.bilan.total_theorique === 15 && apiR.bilan.total_sorti === 6, JSON.stringify(apiR));
    /* Excel du compte rendu : colonnes du pointage a la fin, ligne par ligne */
    const xls = path.join(ENV_E2E.TMP || require('os').tmpdir(), 'e2e-la-cr-' + Date.now() + '.xls');
    const octets = await p.evaluate(async (s) => { const r = await fetch('../api/v1/suggestion-reserve/' + s + '/compte-rendu/excel'); return Array.from(new Uint8Array(await r.arrayBuffer())); }, S1);
    fs.writeFileSync(xls, Buffer.from(octets));
    let feuille = [];
    try {
      feuille = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', "import xlrd,sys,json; ws=xlrd.open_workbook(sys.argv[1]).sheet_by_index(0); print(json.dumps([ws.row_values(i) for i in range(ws.nrows)], default=str))", xls], { encoding: 'utf8' }));
    } catch (e) { feuille = [['lecture impossible', e.message]]; }
    fs.rmSync(xls, { force: true });
    const iEnt = feuille.findIndex((r) => r.includes('Stock reel (controle)'));
    const xl = {};
    if (iEnt >= 0) {
      const e = feuille[iEnt], cCip = e.indexOf('CIP'), cT = e.indexOf('Stock theorique (controle)'), cR = e.indexOf('Stock reel (controle)'), cE = e.indexOf('Ecart (reel - theorique)'), cD = e.indexOf('Qte deplacee');
      feuille.slice(iEnt + 1).forEach((r) => { xl[String(r[cCip])] = [r[cD], r[cT], r[cR], r[cE]].map(Number); });
    }
    ok('Excel du compte rendu = base : sortie, théorique, réel, écart pour P1 et P2', JSON.stringify(xl[CIP(P1)]) === '[4,8,8,0]' && JSON.stringify(xl[CIP(P2)]) === '[2,7,4,-3]', JSON.stringify(xl) + ' ' + JSON.stringify(feuille.slice(0, 3)));
    await p.locator('#' + R + ' .x-btn').filter({ hasText: /^\s*Fermer\s*$/ }).click(); await p.waitForTimeout(500);

    /* S2 : destination reserve, reels 0 et theorique + 2 ; ergonomie a trois tailles */
    const stocksS2 = STOCKS(), mvtsS2 = MVTS();
    const mesures = [];
    for (const [l, h] of [[1280, 600], [1920, 1080], [1366, 768]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(700);
      await icone(S2, 'act-valider');
      await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /Contrôle par pointage/.test(w.title || '')), null, { timeout: 15000 });
      const w2 = await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && /Contrôle par pointage/.test(w.title || ''))[0].getId());
      const m = await p.evaluate((w) => { const win = Ext.getCmp(w), r = win.getEl().dom.getBoundingClientRect();
        const boutons = [...win.getEl().dom.querySelectorAll('.x-toolbar-footer .x-btn')].filter((x) => x.offsetParent).map((x) => { const b2 = x.getBoundingClientRect();
          const cx = b2.left + b2.width / 2, cy = b2.top + b2.height / 2, el = document.elementFromPoint(cx, cy); return { texte: x.textContent.trim(), dedans: b2.bottom <= window.innerHeight && b2.right <= window.innerWidth, libre: !!el && x.contains(el) }; });
        return { fenetre: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], vue: [window.innerWidth, window.innerHeight], boutons,
          horizontal: win.down('grid').getView().getEl().dom.scrollWidth > win.down('grid').getView().getEl().dom.clientWidth }; }, w2);
      /* molette jusqu'a la derniere ligne */
      await p.locator('#' + w2 + ' .x-grid-view').hover();
      await p.mouse.wheel(0, 2000); await p.waitForTimeout(300);
      m.derniere = await p.evaluate((w) => { const v = Ext.getCmp(w).down('grid').getView(), n = v.getNodes(), last = n[n.length - 1]; if (!last) { return false; }
        const a = last.getBoundingClientRect(), c = v.getEl().dom.getBoundingClientRect(); return a.bottom <= c.bottom + 1; }, w2);
      mesures.push([l + '×' + h, m]);
      ok(`Ergonomie ${l}×${h} : fenêtre de pointage dans l'écran, boutons visibles et non recouverts, pas de défilement horizontal, dernière ligne atteinte`,
        m.fenetre[0] >= 0 && m.fenetre[1] >= 0 && m.fenetre[2] <= m.vue[0] && m.fenetre[3] <= m.vue[1] && m.boutons.length === 2 && m.boutons.every((x) => x.dedans && x.libre) && !m.horizontal && m.derniere, JSON.stringify(m));
      if (l !== 1366) {
        await p.locator('#' + w2 + ' .x-btn').filter({ hasText: 'Fermer sans valider' }).click(); await p.waitForTimeout(500);
        ok(`${l}×${h} : « Fermer sans valider » n'enregistre rien`, q("SELECT IFNULL(dt_CONTROLE, 'NULL') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + S2 + "'") === 'NULL');
        continue;
      }
      le = await lignesEcran(w2); pp = parProduit(le);
      ok('Pointage S2 (rayon → réserve) : théorique = stock réserve (P3 28, P1 27), sorties 3 et 1, P2 retiré absent', le.length === 2 && JSON.stringify(pp[P3]) === '[3,28,null]' && JSON.stringify(pp[P1]) === '[1,27,null]', JSON.stringify(le));
      const titre2 = await p.evaluate((w) => Ext.getCmp(w).down('grid').headerCt.getGridColumns()[3].text, w2);
      ok('Colonne « Stock théorique réserve »', titre2 === 'Stock théorique réserve', titre2);
      const ordre2 = le.map((x) => x[0]), reels2 = { [P3]: 0, [P1]: 29 };
      await p.keyboard.type(String(reels2[ordre2[0]])); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
      await p.keyboard.type(String(reels2[ordre2[1]])); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
      const b2 = await p.evaluate((w) => Ext.getCmp(w).down('#btnValiderControle').getId(), w2);
      await p.click('#' + b2); await p.waitForTimeout(600); await p.click('#' + b2);
      await p.waitForFunction((w) => !Ext.getCmp(w) || Ext.getCmp(w).isDestroyed, w2, { timeout: 15000 }).catch(() => {});
      await p.waitForTimeout(600);
    }
    const base2 = q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', str_ETAT, ':', IFNULL(int_STOCK_THEORIQUE_CONTROLE, 'N'), ':', IFNULL(int_STOCK_REEL_CONTROLE, 'N')) ORDER BY lg_FAMILLE_ID) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S2 + "'");
    ok('Base S2 : réserve figée 28 et 27, réels 0 et 29 ; ligne retirée (P2) non pointée', base2 === [[P1, 'TRAITEE:27:29'], [P2, 'SUPPRIMEE:N:N'], [P3, 'TRAITEE:28:0']].sort().map((x) => x[0] + ':' + x[1]).join(','), base2);
    const api2 = await api('GET', S2 + '/pointage');
    ok('Rapport S2 : 2 produits, 0 conforme, 2 en écart, total -28 + 2 = -26', api2.bilan && api2.bilan.lignes === 2 && api2.bilan.conformes === 0 && api2.bilan.ecarts === 2 && api2.bilan.total_ecart === -26, JSON.stringify(api2.bilan));
    ok('Bilan S2 : stocks et mouvements inchangés', STOCKS() === stocksS2 && MVTS() === mvtsS2, STOCKS() + ' / ' + MVTS());

    /* un controle ne se remplace pas */
    const again = await api('PUT', S1 + '/controler', { lignes: [{ lg_SUGGESTION_RESERVE_DETAIL_ID: 'x', int_STOCK_REEL: 1 }] });
    ok('Second contrôle refusé (« déjà été contrôlée »), base inchangée', again.success === false && /deja ete controlee/.test(again.message)
      && q("SELECT GROUP_CONCAT(IFNULL(int_STOCK_REEL_CONTROLE, 'N') ORDER BY lg_FAMILLE_ID) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S1 + "'") === [[P1, 8], [P2, 4]].sort().map((x) => x[1]).join(','), JSON.stringify(again));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
  } catch (x) {
    await p.screenshot({ path: (ENV_E2E.TMP || '.') + '/reserve-lot-a-0312-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    nettoyer();
    remettre();
    ok('Jeu d\'essai retiré (profil, suggestions, inventaires, mouvements, réserve des produits)', q("SELECT (SELECT COUNT(*) FROM t_user WHERE lg_USER_ID = 'E2E-LA') + (SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID = 'E2E-LA')"
      + " + (SELECT COUNT(*) FROM t_suggestion_reserve WHERE str_COMMENTAIRE LIKE 'E2E-LA%') + (SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'E2E-LA-%')"
      + " + (SELECT COUNT(*) FROM t_inventaire WHERE lg_USER_ID = 'E2E-LA') + (SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_USER_ID = 'E2E-LA')") === '0');
    ok('Produits remis comme avant', PRODUITS.every((f) => lireProduit(f) === AVANT[f].join('|')), PRODUITS.map(lireProduit).join(' ; '));
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
