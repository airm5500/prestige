/* PLAN DU 20/12, POINT 1 : SUGGESTIONS DE RÉSERVE AUTOMATIQUES, CRÉATEUR « SYSTÈME » ET PLUS DE SECONDE SUGGESTION.
 * (reprend test-suggestion-ouverte-nouvelle-1512.js : la règle du 15/12, point 5, « une suggestion ouverte ne reçoit plus
 * de produits », est remplacée à la demande de l'utilisateur.)
 * Constat (copie plaque) : deux suggestions automatiques au nom de deux caissières ; la première, ouverte puis fermée sans
 * être traitée, ne recevait plus rien, et la vente suivante en créait une seconde.
 * Attendu :
 *  - créateur = utilisateur système existant (00), pour les ventes comme pour les BL, emplacement de l'opération inchangé ;
 *    « Système » dans la colonne « Créée par », l'export Excel et la fenêtre de traitement ;
 *  - une suggestion automatique À TRAITER continue de recevoir les produits après une ouverture ; seule celle qui est en
 *    cours de saisie (verrou actif) ou déjà modifiée (EN_COURS) n'en reçoit pas : le produit va ailleurs, jamais perdu ;
 *  - jamais deux fois le même produit à déplacer.
 *
 * Jeu d'essai (remis à la fin) : cinq produits vendables passés « en réserve » (seuil mini rayon 5, seuil réserve 20), rayon
 * 6, réserve 50, 40, 30, 25, 20. Les suggestions automatiques déjà ouvertes de l'emplacement 1 (base de travail) sont tenues
 * par un verrou de saisie d'essai pendant le test (elles ne reçoivent rien), puis remises telles quelles.
 * Parcours réel (ventes au comptant par l'API de l'écran de vente, suggestions par Gestion des réserves) :
 *  1. vente de P0 : nouvelle suggestion S1 (réserve → rayon) créée par le compte système, emplacement 1 ;
 *  2. double-clic sur S1 : fenêtre « créée par Système » ; liste « Créée par » = Système ; fenêtre fermée ;
 *  3. vente de P1 : P1 va dans S1 (avant : nouvelle suggestion) ;
 *  4. S1 rouverte et laissée ouverte (verrou de saisie) : vente de P2 → nouvelle suggestion S2 (P2 n'est pas perdu) ; la
 *     fenêtre ouverte n'a pas reçu de ligne en base ; fenêtre fermée ;
 *  5. vente de P3 : P3 va dans S2 (la plus récente à traiter, libre), pas de troisième suggestion ;
 *  6. nouvelle vente de P0 (encore à déplacer dans S1) : pas proposé une seconde fois ;
 *  7. S2 modifiée par la saisie (EN_COURS) puis fermée : vente de P4 → S1 (S2 n'en reçoit plus) ;
 *  6 bis. ligne de P0 en échec dans S1 (encore à rejouer) : nouvelle vente, P0 n'est pas reproposé ;
 *  8. rapprochement fenêtres, liste, export Excel = base ; bilan : 2 suggestions, 5 lignes, chaque produit une fois ;
 *  Contre-vérification du 21/12 :
 *  9. ligne de P1 retirée automatiquement dans S1 (à traiter, sans mouvement) : nouvelle vente de P1, P1 est reproposé dans
 *     S1 (avant : ni dans S1, ligne déjà présente, ni ailleurs : produit perdu), sans doublon ni nouvelle suggestion ;
 * 10. S1 ouverte dans la fenêtre, verrou périmé (fenêtre oubliée 25 min) : la vente de P5 l'ajoute à S1 ; « Traiter la
 *     suggestion » depuis la fenêtre restée ouverte est refusé sans aucun mouvement (P5 n'a pas été vu), la liste est
 *     rechargée et montre P5 ;
 *  Contre-vérification n°2 :
 *  9 bis. P0 repris par une suggestion de BL (ligne de S1 retirée « Reprise dans la suggestion … du BL ») : une nouvelle
 *     vente de P0 ne le repropose pas dans S1 (il resterait à déplacer deux fois) ;
 * 11. P4 retiré automatiquement dans S1, fenêtre ouverte (P4 affiché « retiré »), verrou périmé : la vente de P4 le
 *     repropose ; « Traiter » depuis la fenêtre est refusé sans mouvement (P4 n'a pas été vu à traiter).
 * Lancement seul : node src/test/e2e/reserve/test-suggestion-auto-systeme-2112.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const ENV_E2E = require('../outils/poste');
const droits = [privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_TRAITER_RESERVE'), privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_RESERVE')];
const DEBUT_S = q('SELECT NOW() - INTERVAL 1 SECOND');
const SANS_RESERVE = " AND COALESCE(f.bool_RESERVE, 0) = 0 AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')"
  + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID)";
const RESERVES = [50, 40, 30, 25, 20, 15];
let P = [], fiches = [], parquees = [];

/* suggestions automatiques creees pendant le test, emplacement 1 : id, ref, sens, statut, createur, emplacement, ouverte, lignes */
const suggestions = () => q("SELECT s.lg_SUGGESTION_RESERVE_ID, s.str_REF, s.str_CATEGORIE, s.str_STATUT, IFNULL(s.lg_USER_CREATEUR_ID, '-'), IFNULL(s.lg_EMPLACEMENT_ID, '-'),"
  + " IF(s.dt_OUVERTURE IS NULL, 'fermee', 'ouverte'),"
  + " IFNULL((SELECT GROUP_CONCAT(CONCAT(d.lg_FAMILLE_ID, ':', d.int_QTE_PROPOSEE, ':', d.str_ETAT) ORDER BY d.lg_FAMILLE_ID SEPARATOR ',') FROM t_suggestion_reserve_detail d"
  + " WHERE d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID), '') FROM t_suggestion_reserve s WHERE s.str_ORIGINE = 'AUTOMATIQUE' AND s.lg_EMPLACEMENT_ID = '1'"
  + " AND s.dt_CREATED >= '" + DEBUT_S + "' ORDER BY s.dt_CREATED").split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
/* ou est propose le produit (lignes creees pendant le test) : « REF:qte » par ligne */
const ligneDe = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(s.str_REF, ':', d.int_QTE_PROPOSEE)), '') FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s"
  + " ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID WHERE d.lg_FAMILLE_ID = '" + id + "' AND d.dt_CREATED >= '" + DEBUT_S + "'");
const produitsDe = (s) => (s && s[7] ? s[7].split(',').map((x) => x.split(':')[0]).sort() : []);

/* suggestions automatiques ouvertes AVANT le test : tenues par un verrou d'essai (date dans le futur = toujours actif) */
function parquer() {
  parquees = q("SELECT CONCAT_WS('|', lg_SUGGESTION_RESERVE_ID, IFNULL(lg_USER_VERROU_ID, 'NULL'), IFNULL(DATE_FORMAT(dt_VERROU, '%Y-%m-%d %H:%i:%s'), 'NULL'),"
    + " IFNULL(str_POSTE_VERROU, 'NULL'), IFNULL(str_POSTE_VERROU_NOM, 'NULL')) FROM t_suggestion_reserve WHERE str_ORIGINE = 'AUTOMATIQUE' AND str_STATUT IN ('A_TRAITER', 'EN_COURS')"
    + " AND lg_EMPLACEMENT_ID = '1' AND dt_CREATED < '" + DEBUT_S + "'").split('\n').filter(Boolean).map((l) => l.split('|'));
  fs.writeFileSync(path.join(os.tmpdir(), 'zze2e-auto-systeme-parquees.json'), JSON.stringify(parquees));
  if (parquees.length) {
    exec("UPDATE t_suggestion_reserve SET lg_USER_VERROU_ID = '" + C.ADMIN + "', dt_VERROU = NOW() + INTERVAL 1 DAY, str_POSTE_VERROU = 'ZZE2E-PARQUEE', str_POSTE_VERROU_NOM = 'ZZE2E'"
      + " WHERE lg_SUGGESTION_RESERVE_ID IN (" + parquees.map((x) => "'" + x[0] + "'").join(',') + ")");
  }
}
const val = (v) => (v === 'NULL' ? 'NULL' : "'" + v + "'");
function deparquer() {
  parquees.forEach((x) => exec("UPDATE t_suggestion_reserve SET lg_USER_VERROU_ID = " + val(x[1]) + ", dt_VERROU = " + val(x[2]) + ", str_POSTE_VERROU = " + val(x[3])
    + ", str_POSTE_VERROU_NOM = " + val(x[4]) + " WHERE lg_SUGGESTION_RESERVE_ID = '" + x[0] + "' AND str_POSTE_VERROU = 'ZZE2E-PARQUEE'"));
}

function remettre() {
  const ids = P.map((p) => "'" + p.id + "'").join(',') || "''";
  /* seules les suggestions qui portaient un produit du test sont retirees */
  const suggs = q("SELECT IFNULL(GROUP_CONCAT(DISTINCT s.lg_SUGGESTION_RESERVE_ID), '') FROM t_suggestion_reserve s JOIN t_suggestion_reserve_detail d"
    + " ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID WHERE s.dt_CREATED >= '" + DEBUT_S + "' AND s.str_ORIGINE = 'AUTOMATIQUE' AND d.lg_FAMILLE_ID IN (" + ids + ")")
    .split(',').filter(Boolean).map((x) => "'" + x + "'").join(',') || "''";
  /* contre-vérification du 21/12 : mouvements et tentatives des seules lignes du test (aucun attendu ; ancien code) */
  const lignesTest = "SELECT d.lg_SUGGESTION_RESERVE_DETAIL_ID FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID"
    + " WHERE (s.dt_CREATED >= '" + DEBUT_S + "' OR d.dt_CREATED >= '" + DEBUT_S + "') AND s.str_ORIGINE = 'AUTOMATIQUE' AND d.lg_FAMILLE_ID IN (" + ids + ")";
  exec("CREATE TEMPORARY TABLE zze2e_as_l AS " + lignesTest + ";"
    + " DELETE FROM t_mouvement_reserve WHERE lg_MOUVEMENT_ID IN (SELECT lg_MOUVEMENT_ID FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID IN (SELECT lg_SUGGESTION_RESERVE_DETAIL_ID FROM zze2e_as_l) AND lg_MOUVEMENT_ID IS NOT NULL);"
    + " DELETE FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID IN (SELECT lg_SUGGESTION_RESERVE_DETAIL_ID FROM zze2e_as_l);");
  exec("DELETE d FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID"
    + " WHERE (s.dt_CREATED >= '" + DEBUT_S + "' OR d.dt_CREATED >= '" + DEBUT_S + "') AND s.str_ORIGINE = 'AUTOMATIQUE' AND d.lg_FAMILLE_ID IN (" + ids + ");"
    + " DELETE s FROM t_suggestion_reserve s WHERE s.lg_SUGGESTION_RESERVE_ID IN (" + suggs + ")"
    + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID);"
    + " DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-AS-%';");
  fiches.forEach((f) => exec("UPDATE t_famille SET bool_RESERVE = " + f.res + ", int_SEUIL_MINI_RAYON = " + f.mini + ", int_SEUIL_RESERVE = " + f.max
    + " WHERE lg_FAMILLE_ID = '" + f.id + "'"));
  deparquer();
}

(async () => {
  let sess = null;
  /* contre-vérification du 21/12 : protégé dès la première écriture (droits, fiches, verrous d'essai) */
  try {
  droits.forEach((d) => d.accorder());
  C.ouvrirCaisse && C.ouvrirCaisse();
  P = [30, 31, 32, 33, 34, 35].map((r) => C.produit(r, 6, SANS_RESERVE));
  fiches = P.map((p) => { const l = q("SELECT CONCAT_WS('|', IFNULL(bool_RESERVE, 'NULL'), IFNULL(int_SEUIL_MINI_RAYON, 'NULL'), IFNULL(int_SEUIL_RESERVE, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + p.id + "'").split('|');
    return { id: p.id, res: l[0], mini: l[1], max: l[2] }; });
  P.forEach((p, i) => exec("UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_MINI_RAYON = 5, int_SEUIL_RESERVE = 20 WHERE lg_FAMILLE_ID = '" + p.id + "';"
    + " INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)"
    + " VALUES ('ZZE2E-AS-" + i + "', '" + p.id + "', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', " + RESERVES[i] + ")"));
  parquer();
  const SYS = q("SELECT CONCAT_WS('|', lg_USER_ID, lg_EMPLACEMENT_ID) FROM t_user WHERE lg_USER_ID = '00'");
  ok('Jeu d\'essai : six produits en réserve (rayon 6, seuil mini 5) ; compte système 00 présent ; ' + parquees.length + ' suggestion(s) auto déjà ouverte(s) tenues à l\'écart',
    P.length === 6 && new Set(P.map((x) => x.id)).size === 6 && P.every((p) => C.stock(p) === 6) && SYS.startsWith('00|'), SYS);

  sess = await C.connecter();
  const { p, api, erreurs } = sess;
  const vente = C.venteComptant(api);
  const vendre = async (prod) => { const v = await vente.vendre(prod, 1); for (let k = 0; k < 20 && !ligneDe(prod.id) && v; k++) { await p.waitForTimeout(500); } return v; };
    await p.setViewportSize({ width: 1366, height: 768 });
    /* ---- 1. vente de P0 ---- */
    ok('1. Vente de P0 clôturée, rayon 6 → 5', !!(await vendre(P[0])) && C.stock(P[0]) === 5, C.stock(P[0]));
    let S = suggestions();
    const S1 = S.length ? S[0] : null;
    ok('1. Nouvelle suggestion automatique S1 (réserve → rayon) avec P0, créée par le compte système (00), emplacement de la vente (1)',
      S.length === 1 && S1[2] === 'RAYON' && S1[4] === '00' && S1[5] === '1' && S1[7].startsWith(P[0].id + ':'), JSON.stringify(S));
    if (!S1) { throw new Error('S1 absente'); }

    /* ---- 2. ouverture de S1 par l'ecran ---- */
    const libelles = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
      if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
    const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
    await ouvrirMenu(p, texte(libelles[0]), texte(libelles[1]));
    await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
    const grille = () => p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await grille();
    const recharger = async () => { await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load()); await grille(); await p.waitForTimeout(600); };
    const ouvrirFenetre = async (ref) => {
      await recharger();
      const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
      await ligne.waitFor({ timeout: 30000 });
      await ligne.dblclick();
      await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && w.down && w.down('grid') && /suggestion/i.test(w.title || '')), null, { timeout: 30000 });
      await p.waitForTimeout(1500);
      return p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && x.down && x.down('grid') && /suggestion/i.test(x.title || '')).pop();
        return { id: w.getId(), grille: w.down('grid').getId(), entete: w.getEl().dom.innerText.replace(/\s+/g, ' '),
          lignes: w.down('grid').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') + ':' + r.get('int_QTE_PROPOSEE')).sort() }; });
    };
    const fermer = async (f) => { await p.locator('#' + f.id + ' .x-tool-close').first().click(); await p.waitForTimeout(1200); };
    const creeePar = (ref) => p.evaluate((r) => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); const rec = g.getStore().findRecord('str_REF', r, 0, false, true, true);
      if (!rec) { return 'absente'; } const col = g.headerCt.getGridColumns().find((c) => c.dataIndex === 'str_USER_CREATEUR'); const tr = g.getView().getNode(rec);
      const td = tr && col ? tr.querySelector('.x-grid-cell-' + col.getId()) : null; return rec.get('str_USER_CREATEUR') + '|' + (td ? td.innerText.trim() : 'cellule absente'); }, ref);
    const f1 = await ouvrirFenetre(S1[1]);
    ok('2. Double-clic sur S1 : la fenêtre montre P0 et « Creee le … par Système »', f1.lignes.length === 1 && f1.lignes[0].startsWith(P[0].id + ':') && / par Système\b/.test(f1.entete), JSON.stringify(f1));
    await fermer(f1);
    await recharger();
    ok('2. Liste des suggestions : colonne « Créée par » de S1 = « Système » (écran et donnée)', await creeePar(S1[1]) === 'Système|Système', await creeePar(S1[1]));
    S = suggestions();
    ok('2. S1 marquée ouverte en base, toujours à traiter, verrou rendu à la fermeture', S[0][6] === 'ouverte' && S[0][3] === 'A_TRAITER'
      && q("SELECT IFNULL(lg_USER_VERROU_ID, '-') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "'") === '-', JSON.stringify(S[0]));

    /* ---- 3. vente de P1 : dans S1, deja ouverte ---- */
    await vendre(P[1]);
    S = suggestions();
    ok('3. Vente de P1 : P1 va dans S1 (ouverte puis fermée, encore à traiter), pas de seconde suggestion', S.length === 1 && JSON.stringify(produitsDe(S[0])) === JSON.stringify([P[0].id, P[1].id].sort()), JSON.stringify(S));

    /* ---- 4. S1 en cours de saisie : P2 va ailleurs, sans perte ---- */
    const f1b = await ouvrirFenetre(S1[1]);
    const verrouS1 = q("SELECT IFNULL(lg_USER_VERROU_ID, '-') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "'");
    await vendre(P[2]);
    S = suggestions();
    const S2 = S.find((x) => x[0] !== S1[0]);
    ok('4. S1 ouverte (verrou de saisie actif) : la vente de P2 crée S2 (P2 n\'est pas perdu), créée par le compte système', verrouS1 === C.ADMIN && !!S2 && S2[4] === '00'
      && JSON.stringify(produitsDe(S2)) === JSON.stringify([P[2].id]), verrouS1 + ' ' + JSON.stringify(S));
    ok('4. S1 en cours de saisie n\'a reçu aucune ligne', JSON.stringify(produitsDe(S.find((x) => x[0] === S1[0]))) === JSON.stringify([P[0].id, P[1].id].sort()), JSON.stringify(S));
    await fermer(f1b);
    if (!S2) { throw new Error('S2 absente'); }

    /* ---- 5. vente de P3 : dans S2 ---- */
    await vendre(P[3]);
    S = suggestions();
    ok('5. Vente de P3 : P3 va dans S2 (la plus récente à traiter, libre), pas de troisième suggestion', S.length === 2 && ligneDe(P[3].id).startsWith(S2[1] + ':'), JSON.stringify(S));

    /* ---- 6. nouvelle vente de P0 ---- */
    await vente.vendre(P[0], 1);
    await p.waitForTimeout(4000);
    ok('6. Nouvelle vente de P0 (encore à déplacer dans S1) : pas proposé une seconde fois', ligneDe(P[0].id).split(',').length === 1 && C.stock(P[0]) === 4, ligneDe(P[0].id));

    /* ---- 6 bis. (repris du test du 15/12) ligne de P0 en echec dans S1, encore a rejouer : pas reproposee ---- */
    exec("UPDATE t_suggestion_reserve_detail SET str_ETAT = 'ECHEC' WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[0].id + "'");
    await vente.vendre(P[0], 1);
    await p.waitForTimeout(4000);
    ok('6 bis. Ligne de P0 en échec dans S1 : une nouvelle vente ne le propose pas une seconde fois', ligneDe(P[0].id).split(',').length === 1 && C.stock(P[0]) === 3
      && suggestions().length === 2, ligneDe(P[0].id));
    exec("UPDATE t_suggestion_reserve_detail SET str_ETAT = 'PROPOSEE' WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[0].id + "' AND str_ETAT = 'ECHEC'");

    /* ---- 7. S2 modifiee (EN_COURS) : n'en recoit plus ; P4 va dans S1 ---- */
    const f2 = await ouvrirFenetre(S2[1]);
    const colRetenue = await p.evaluate((g) => Ext.getCmp(g).headerCt.getGridColumns().filter((c) => !c.isHidden()).findIndex((c) => c.dataIndex === 'int_QTE_RETENUE'), f2.grille);
    await p.locator('#' + f2.grille + ' .x-grid-row').first().locator('td').nth(1).click();
    await p.waitForTimeout(400);
    await p.locator('#' + f2.grille + ' .x-grid-row').first().locator('td').nth(colRetenue).click();
    await p.waitForTimeout(500);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('7');
    await p.keyboard.press('Enter');
    for (let k = 0; k < 20 && q("SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + S2[0] + "'") !== 'EN_COURS'; k++) { await p.waitForTimeout(500); }
    await fermer(f2);
    ok('7. S2 modifiée par la saisie : EN_COURS', q("SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + S2[0] + "'") === 'EN_COURS');
    await vendre(P[4]);
    S = suggestions();
    ok('7. Vente de P4 : S2 (en cours) n\'en reçoit plus ; P4 va dans S1 (encore à traiter, libre) ; toujours deux suggestions', S.length === 2 && ligneDe(P[4].id).startsWith(S1[1] + ':'), JSON.stringify(S));

    /* ---- 8. rapprochement ---- */
    const baseDe = (sid) => q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_QTE_PROPOSEE) ORDER BY CONCAT(lg_FAMILLE_ID, ':', int_QTE_PROPOSEE)) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + sid + "'").split(',');
    for (const [nom, s] of [['S1', S1], ['S2', S2]]) {
      const f = await ouvrirFenetre(s[1]);
      ok(`8. Rapprochement : fenêtre de ${nom} = base (produits et quantités proposées), « par Système »`, JSON.stringify(f.lignes) === JSON.stringify(baseDe(s[0]).sort()) && / par Système\b/.test(f.entete),
        JSON.stringify(f.lignes) + ' / ' + JSON.stringify(baseDe(s[0])) + ' / ' + f.entete);
      if (nom === 'S1') {
        const E = require('../outils/ergonomie-ecran');
        const CONNUS_FEN = [{ re: 'titre de colonne coupe', pourquoi: 'préexistant (titres tronqués de la fenêtre de traitement)' },
          { re: '(window « Traitement de la suggestion »|^grid) : coupee', tailles: ['1280x600'], pourquoi: 'préexistant (fenêtre de 1286 x 620, plus grande que l\'écran)' }];
        await E.controler(p, ok, { racine: '#' + f.id, libelle: '8. Fenêtre de traitement de la suggestion', zones: { corpsMin: 25 }, boutonsRequis: true, connus: CONNUS_FEN });
      }
      await fermer(f);
    }
    await recharger();
    ok('8. Liste : « Créée par » = Système pour S1 et S2', await creeePar(S1[1]) === 'Système|Système' && await creeePar(S2[1]) === 'Système|Système', await creeePar(S1[1]) + ' / ' + await creeePar(S2[1]));
    const E = require('../outils/ergonomie-ecran');
    await E.controler(p, ok, { racine: '#reservemanagerID', grille: '#reservemanagerID reservesuggestionsgrid', libelle: '8. Liste des suggestions réserve', zones: { corpsMin: 25 },
      connus: [{ re: 'ongletSuggestions : titre de colonne coupe « Produits »', pourquoi: 'préexistant (« PRODUIT[S] » tronqué)' }] });
    /* export Excel du compte rendu de S1 : « creee le ... par Système » */
    const b64 = await p.evaluate(async (u) => { const r = await fetch(u, { credentials: 'same-origin' }); const a = new Uint8Array(await r.arrayBuffer());
      let s = ''; for (let i = 0; i < a.length; i += 8192) { s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); } return btoa(s); }, '../api/v1/suggestion-reserve/' + encodeURIComponent(S1[0]) + '/compte-rendu/excel');
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'zze2e-as-'));
    /* contre-vérification du 21/12 : vrai .xls (HSSF), lu par xlrd */
    const xls = path.join(dossier, 'cr.xls');
    fs.writeFileSync(xls, Buffer.from(b64, 'base64'));
    let feuille = [];
    try {
      feuille = JSON.parse(execFileSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', "import xlrd,sys,json; ws=xlrd.open_workbook(sys.argv[1]).sheet_by_index(0); print(json.dumps([ws.row_values(i) for i in range(ws.nrows)], default=str))", xls], { encoding: 'utf8' }));
    } catch (e) { feuille = [['lecture impossible', e.message]]; }
    fs.rmSync(dossier, { recursive: true, force: true });
    const dateS1 = q("SELECT DATE_FORMAT(dt_CREATED, '%d/%m/%Y %H:%i') FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "'");
    const titreXl = feuille.length ? String(feuille[0][0]) : '';
    const iEnt = feuille.findIndex((r) => r.includes('CIP') && r.includes('Qte proposee'));
    const cips = iEnt >= 0 ? feuille.slice(iEnt + 1).map((r) => String(r[feuille[iEnt].indexOf('CIP')]) + ':' + Number(r[feuille[iEnt].indexOf('Qte proposee')])).sort() : [];
    const cipsBase = q("SELECT GROUP_CONCAT(CONCAT(IFNULL(f.int_CIP, ''), ':', d.int_QTE_PROPOSEE)) FROM t_suggestion_reserve_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
      + " WHERE d.lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "'").split(',').sort();
    ok('8. Export Excel du compte rendu de S1 : titre « creee le <date de la base> par Système », lignes (CIP, quantité proposée) = base', titreXl.indexOf('creee le ' + dateS1 + ' par Système') >= 0
      && JSON.stringify(cips) === JSON.stringify(cipsBase), titreXl + ' / ' + JSON.stringify(cips) + ' / ' + JSON.stringify(cipsBase));

    /* ---- bilan ---- */
    S = suggestions();
    const toutes = S.reduce((a, x) => a.concat(produitsDe(x)), []);
    ok('8. Bilan : deux suggestions automatiques créées, cinq lignes, chaque produit une seule fois (P0 P1 P4 dans S1, P2 P3 dans S2)', S.length === 2 && toutes.length === 5
      && new Set(toutes).size === 5 && JSON.stringify(produitsDe(S.find((x) => x[0] === S1[0]))) === JSON.stringify([P[0].id, P[1].id, P[4].id].sort())
      && JSON.stringify(produitsDe(S.find((x) => x[0] === S2[0]))) === JSON.stringify([P[2].id, P[3].id].sort()), JSON.stringify(S));
    ok('8. Bilan : créateur 00 et emplacement 1 pour les deux ; S1 et S2 ouvertes (date d\'ouverture posée)', S.every((x) => x[4] === '00' && x[5] === '1' && x[6] === 'ouverte'), JSON.stringify(S));
    ok('8. Bilan : les suggestions déjà ouvertes avant le test n\'ont reçu aucune ligne', parquees.length === 0
      || q("SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE dt_CREATED >= '" + DEBUT_S + "' AND lg_SUGGESTION_RESERVE_ID IN (" + parquees.map((x) => "'" + x[0] + "'").join(',') + ")") === '0');

    /* ---- 9. contre-vérification du 21/12 : produit retiré automatiquement puis de nouveau nécessaire ---- */
    exec("UPDATE t_suggestion_reserve_detail SET str_ETAT = 'SUPPRIMEE', str_MOTIF_LIGNE = 'Retiree automatiquement : le stock demande maintenant le sens inverse'"
      + " WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[1].id + "'");
    const nbAvant9 = suggestions().length;
    await vente.vendre(P[1], 1);
    for (let k = 0; k < 20 && q("SELECT str_ETAT FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[1].id + "'") !== 'PROPOSEE'; k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(1500);
    const l9 = q("SELECT CONCAT_WS('|', str_ETAT, int_QTE_PROPOSEE > 0, int_QTE_RETENUE = int_QTE_PROPOSEE, IFNULL(str_MOTIF_LIGNE, '-')) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[1].id + "'");
    ok('9. P1 retiré automatiquement dans S1 puis revendu (rayon 5 → 4) : reproposé dans S1 (proposée, quantité > 0), une seule ligne, pas de nouvelle suggestion', l9 === 'PROPOSEE|1|1|-'
      && ligneDe(P[1].id).split(',').length === 1 && suggestions().length === nbAvant9 && C.stock(P[1]) === 4, l9 + ' / ' + ligneDe(P[1].id) + ' / ' + suggestions().length);

    /* ---- 9 bis. contre-vérification n°2 : produit repris par une suggestion de BL ---- */
    const BL = 'ZZE2E-ASBL-' + String(Date.now()).slice(-6);
    exec("INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, lg_EMPLACEMENT_ID, lg_USER_CREATEUR_ID, dt_CREATED, dt_UPDATED)"
      + " VALUES ('" + BL + "', 'SR-RAY-ZZBL', 'RAYON', 'AUTOMATIQUE', 'A_TRAITER', 'Entrée en stock du BL ZZE2E', '1', '00', NOW(), NOW());"
      + " INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE, int_STOCK_RAYON, int_STOCK_RESERVE, str_FORMULE, str_ETAT, dt_CREATED)"
      + " VALUES ('" + BL + "-D0', '" + BL + "', '" + P[0].id + "', 2, 2, 0, 3, 50, 'ZZE2E', 'PROPOSEE', NOW());"
      + " UPDATE t_suggestion_reserve_detail SET str_ETAT = 'SUPPRIMEE', str_MOTIF_LIGNE = 'Reprise dans la suggestion SR-RAY-ZZBL du BL ZZE2E'"
      + " WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[0].id + "'");
    try {
      await vente.vendre(P[0], 1);
      await p.waitForTimeout(4000);
      const l9b = q("SELECT str_ETAT FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[0].id + "'");
      const nbP0 = q("SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID = '" + P[0].id + "' AND str_ETAT IN ('PROPOSEE', 'MODIFIEE', 'ECHEC')");
      ok('9 bis. P0 repris par la suggestion du BL puis revendu : pas reproposé dans S1 (ligne toujours retirée), une seule ligne à déplacer (celle du BL)', l9b === 'SUPPRIMEE' && nbP0 === '1', l9b + ' / ' + nbP0);
    } finally {
      exec("DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + BL + "'; DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '" + BL + "'");
    }

    /* ---- 10. contre-vérification du 21/12 : produit ajouté pendant qu'une fenêtre oubliée reste ouverte ---- */
    const mvts = () => q("SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (" + P.map((x) => "'" + x.id + "'").join(',') + ") AND dt_CREATED >= '" + DEBUT_S + "'");
    const etatsS1 = () => q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', str_ETAT, ':', int_QTE_DEPLACEE) ORDER BY lg_FAMILLE_ID) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "'");
    const f10 = await ouvrirFenetre(S1[1]);
    const vusAvant = await p.evaluate((g) => Ext.getCmp(g).getStore().getRange().filter((r) => r.get('str_ETAT') !== 'SUPPRIMEE').length, f10.grille);
    exec("UPDATE t_suggestion_reserve SET dt_VERROU = NOW() - INTERVAL 25 MINUTE WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "'");
    await vendre(P[5]);
    ok('10. Fenêtre de S1 oubliée (verrou périmé) : la vente de P5 l\'ajoute à S1 ; la fenêtre ouverte ne le montre pas (2 lignes à traiter affichées)', ligneDe(P[5].id).startsWith(S1[1] + ':') && vusAvant === 2
      && !f10.lignes.some((x) => x.startsWith(P[5].id + ':')), ligneDe(P[5].id) + ' / ' + JSON.stringify(f10.lignes));
    const mvtsAvant = mvts(), etatsAvant = etatsS1();
    await p.locator('#' + f10.id + ' .x-btn').filter({ visible: true, hasText: /^\s*Traiter la suggestion\s*$/ }).first().click();
    const oui = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*Oui\s*$/ }).first();
    await oui.waitFor({ state: 'visible', timeout: 10000 }).then(() => oui.click()).catch(() => {});
    await p.waitForTimeout(4000);
    const msg10 = await p.evaluate(() => { const m = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; return m ? m.getEl().dom.innerText.replace(/\s+/g, ' ') : ''; });
    ok('10. « Traiter la suggestion » depuis la fenêtre restée ouverte : refusé (« 1 produit a été ajouté … rien n\'a été traité »), aucun mouvement, lignes de S1 inchangées',
      /1 produit a été ajouté/.test(msg10) && mvts() === mvtsAvant && mvts() === '0' && etatsS1() === etatsAvant, msg10 + ' / ' + mvtsAvant + ' → ' + mvts() + ' / ' + etatsAvant + ' → ' + etatsS1());
    const okMsg = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*OK\s*$/ }).first();
    if (await okMsg.count()) { await okMsg.click(); await p.waitForTimeout(1500); }
    const vus10 = await p.evaluate((g) => Ext.getCmp(g).getStore().getRange().map((r) => r.get('lg_FAMILLE_ID')), f10.grille);
    ok('10. La fenêtre a rechargé la liste : P5 y est maintenant visible (4 lignes)', vus10.includes(P[5].id) && vus10.length === 4, JSON.stringify(vus10));
    await fermer(f10);

    /* ---- 11. contre-vérification n°2 : ligne affichée « retirée », reproposée pendant que la fenêtre reste ouverte ---- */
    exec("UPDATE t_suggestion_reserve_detail SET str_ETAT = 'SUPPRIMEE', str_MOTIF_LIGNE = 'Retiree automatiquement : le stock demande maintenant le sens inverse'"
      + " WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[4].id + "'");
    const f11 = await ouvrirFenetre(S1[1]);
    const etatP4Vu = await p.evaluate(([g, id]) => { const r = Ext.getCmp(g).getStore().findRecord('lg_FAMILLE_ID', id, 0, false, true, true); return r ? r.get('str_ETAT') : 'absente'; }, [f11.grille, P[4].id]);
    exec("UPDATE t_suggestion_reserve SET dt_VERROU = NOW() - INTERVAL 25 MINUTE WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "'");
    await vente.vendre(P[4], 1);
    for (let k = 0; k < 20 && q("SELECT str_ETAT FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[4].id + "'") !== 'PROPOSEE'; k++) { await p.waitForTimeout(500); }
    ok('11. P4 affiché « retiré » dans la fenêtre ouverte ; verrou périmé, la vente de P4 le repropose dans S1', etatP4Vu === 'SUPPRIMEE'
      && q("SELECT str_ETAT FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[4].id + "'") === 'PROPOSEE', etatP4Vu);
    const mvts11 = mvts(), etats11 = etatsS1();
    await p.locator('#' + f11.id + ' .x-btn').filter({ visible: true, hasText: /^\s*Traiter la suggestion\s*$/ }).first().click();
    const oui11 = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*Oui\s*$/ }).first();
    await oui11.waitFor({ state: 'visible', timeout: 10000 }).then(() => oui11.click()).catch(() => {});
    await p.waitForTimeout(4000);
    const msg11 = await p.evaluate(() => { const m = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; return m ? m.getEl().dom.innerText.replace(/\s+/g, ' ') : ''; });
    ok('11. « Traiter » depuis la fenêtre : refusé (« 1 produit a été ajouté »), aucun mouvement, lignes de S1 inchangées', /1 produit a été ajouté/.test(msg11)
      && mvts() === mvts11 && mvts() === '0' && etatsS1() === etats11, msg11 + ' / ' + mvts11 + ' → ' + mvts() + ' / ' + etats11 + ' → ' + etatsS1());
    const ok11 = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*OK\s*$/ }).first();
    if (await ok11.count()) { await ok11.click(); await p.waitForTimeout(1500); }
    await fermer(f11);

    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { remettre(); } catch (e) { ok('Remise des données', false, String(e.message).slice(0, 300)); }
    try { C.nettoyer(); } catch (e) { ok('Nettoyage commun', false, String(e.message).slice(0, 300)); }
    /* contre-vérification du 21/12 : accorder() se défait par reprendre() */
    droits.forEach((d) => { try { d.reprendre(); } catch (e) { ok('Droits repris', false, String(e.message).slice(0, 300)); } });
    ok('Nettoyage : suggestions du test et lignes de stock réserve retirées, fiches et suggestions déjà ouvertes remises', q("SELECT COUNT(*) FROM t_suggestion_reserve WHERE dt_CREATED >= '" + DEBUT_S + "' AND str_ORIGINE = 'AUTOMATIQUE'") === '0'
      && q("SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-AS-%'") === '0' && q("SELECT COUNT(*) FROM t_suggestion_reserve WHERE str_POSTE_VERROU = 'ZZE2E-PARQUEE'") === '0'
      && q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('E2E-ACCORD-P_TRAITER_RESERVE', 'E2E-ACCORD-P_SM_RESERVE')") === '0'
      && (!P.length || q("SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE dt_CREATED >= '" + DEBUT_S + "' AND lg_FAMILLE_ID IN (" + P.map((x) => "'" + x.id + "'").join(',') + ")") === '0'));
    process.exit(C.bilan() ? 1 : 0);
  }
})();
