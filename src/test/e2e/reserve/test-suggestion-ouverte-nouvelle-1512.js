/* PLAN DU 15/12, POINT 5 : SUGGESTION RÉSERVE → RAYON, UNE SUGGESTION OUVERTE NE REÇOIT PLUS DE PRODUITS.
 * Demande : une suggestion ouverte ne doit plus recevoir de nouveaux produits ; ce qui arrive va dans une nouvelle
 * suggestion créée automatiquement, comme les suggestions de commande de « Gestion des commandes ».
 *
 * Jeu d'essai (remis à la fin) : trois produits vendables passés « en réserve » (seuil mini rayon 5, seuil réserve 20),
 * stock rayon 6, stock réserve 50 (P1), 40 (P2), 30 (P3). Parcours réel :
 *  1. vente au comptant de P1 (1 unité) : le rayon tombe à 5, le serveur crée la suggestion automatique S1 avec P1 ;
 *  2. « Gestion des réserves », onglet SUGGESTIONS, double-clic sur S1 : la fenêtre de traitement s'ouvre ; fermée ;
 *  3. vente de P2 : P2 va dans une NOUVELLE suggestion S2 (avant : dans S1, ouverte) ; S1 garde sa seule ligne ;
 *  4. nouvelle vente de P1 : P1, encore à déplacer dans S1, n'est pas proposé une seconde fois ;
 *  5. vente de P3 : P3 va dans S2 (pas encore ouverte), pas dans une troisième suggestion ;
 *  6. rapprochement : la fenêtre de S2 montre P2 et P3, avec les quantités de la base ; liste des suggestions = base ;
 *  7. bilan : deux suggestions automatiques créées, trois lignes (P1 dans S1, P2 et P3 dans S2), ni plus ni moins ;
 *     date d'ouverture posée sur S1 (et sur S2 après son ouverture), jamais sur une autre suggestion.
 * Lancement seul : node src/test/e2e/reserve/test-suggestion-ouverte-nouvelle-1512.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const { ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const ENV_E2E = require('../outils/poste');
const droits = [privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_TRAITER_RESERVE'), privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_RESERVE')];
const DEBUT_S = q('SELECT NOW() - INTERVAL 1 SECOND');
const SANS_RESERVE = " AND COALESCE(f.bool_RESERVE, 0) = 0 AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')";
const RESERVES = [50, 40, 30];
let P = [], fiches = [];

/* colonne posee par V8.6.7 : absente sur l'ancien code (le test doit y echouer par son constat, pas par une erreur SQL) */
const COLONNE = q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_suggestion_reserve' AND COLUMN_NAME = 'dt_OUVERTURE'") === '1';
const OUVERTE = COLONNE ? "IF(s.dt_OUVERTURE IS NULL, 'fermee', 'ouverte')" : "'sans-colonne'";
/* suggestions automatiques creees pendant le test, emplacement 1, avec leurs lignes (produit:quantite proposee:etat) */
const suggestions = () => q("SELECT s.lg_SUGGESTION_RESERVE_ID, s.str_REF, s.str_CATEGORIE, s.str_STATUT, " + OUVERTE + ","
  + " IFNULL((SELECT GROUP_CONCAT(CONCAT(d.lg_FAMILLE_ID, ':', d.int_QTE_PROPOSEE, ':', d.str_ETAT) ORDER BY d.lg_FAMILLE_ID SEPARATOR ',') FROM t_suggestion_reserve_detail d"
  + " WHERE d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID), '') FROM t_suggestion_reserve s WHERE s.str_ORIGINE = 'AUTOMATIQUE' AND s.lg_EMPLACEMENT_ID = '1'"
  + " AND s.dt_CREATED >= '" + DEBUT_S + "' ORDER BY s.dt_CREATED").split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
const ligneDe = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(s.str_REF, ':', d.int_QTE_PROPOSEE)), '') FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s"
  + " ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID WHERE d.lg_FAMILLE_ID = '" + id + "' AND d.dt_CREATED >= '" + DEBUT_S + "'");
/* suggestions ouvertes AVANT le test : leur date d'ouverture ne doit pas changer */
const autresOuvertures = () => !COLONNE ? 'sans-colonne' : q("SELECT CONCAT(COUNT(*), '|', IFNULL(MAX(dt_OUVERTURE), '')) FROM t_suggestion_reserve WHERE dt_CREATED < '" + DEBUT_S + "' AND dt_OUVERTURE IS NOT NULL");

function remettre() {
  const ids = P.map((p) => "'" + p.id + "'").join(',') || "''";
  /* contre-verification de Codex : seules les suggestions qui portaient un produit du test sont retirees */
  const suggs = q("SELECT IFNULL(GROUP_CONCAT(DISTINCT s.lg_SUGGESTION_RESERVE_ID), '') FROM t_suggestion_reserve s JOIN t_suggestion_reserve_detail d"
    + " ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID WHERE s.dt_CREATED >= '" + DEBUT_S + "' AND s.str_ORIGINE = 'AUTOMATIQUE' AND d.lg_FAMILLE_ID IN (" + ids + ")")
    .split(',').filter(Boolean).map((x) => "'" + x + "'").join(',') || "''";
  exec("DELETE d FROM t_suggestion_reserve_detail d JOIN t_suggestion_reserve s ON s.lg_SUGGESTION_RESERVE_ID = d.lg_SUGGESTION_RESERVE_ID"
    + " WHERE s.dt_CREATED >= '" + DEBUT_S + "' AND s.str_ORIGINE = 'AUTOMATIQUE' AND d.lg_FAMILLE_ID IN (" + ids + ");"
    + " DELETE s FROM t_suggestion_reserve s WHERE s.lg_SUGGESTION_RESERVE_ID IN (" + suggs + ")"
    + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID);"
    + " DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-P5-%';");
  fiches.forEach((f) => exec("UPDATE t_famille SET bool_RESERVE = " + f.res + ", int_SEUIL_MINI_RAYON = " + f.mini + ", int_SEUIL_RESERVE = " + f.max
    + " WHERE lg_FAMILLE_ID = '" + f.id + "'"));
}

(async () => {
  droits.forEach((d) => d.accorder ? d.accorder() : d.remettre());
  C.ouvrirCaisse && C.ouvrirCaisse();
  P = [C.produit(30, 6, SANS_RESERVE), C.produit(31, 6, SANS_RESERVE), C.produit(32, 6, SANS_RESERVE)];
  fiches = P.map((p) => { const l = q("SELECT CONCAT_WS('|', IFNULL(bool_RESERVE, 'NULL'), IFNULL(int_SEUIL_MINI_RAYON, 'NULL'), IFNULL(int_SEUIL_RESERVE, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + p.id + "'").split('|');
    return { id: p.id, res: l[0], mini: l[1], max: l[2] }; });
  P.forEach((p, i) => exec("UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_MINI_RAYON = 5, int_SEUIL_RESERVE = 20 WHERE lg_FAMILLE_ID = '" + p.id + "';"
    + " INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)"
    + " VALUES ('ZZE2E-P5-" + i + "', '" + p.id + "', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', " + RESERVES[i] + ")"));
  const ouverturesAvant = autresOuvertures();
  const avantAuto = q("SELECT COUNT(*) FROM t_suggestion_reserve WHERE str_ORIGINE = 'AUTOMATIQUE' AND str_STATUT IN ('A_TRAITER', 'EN_COURS') AND lg_EMPLACEMENT_ID = '1'");
  ok('Jeu d\'essai : trois produits en réserve (rayon 6, seuil mini 5) ; aucune suggestion automatique ouverte avant le test', P.length === 3 && P.every((p) => C.stock(p) === 6) && avantAuto === '0', avantAuto);

  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  const vente = C.venteComptant(api);
  const vendre = async (prod) => { const v = await vente.vendre(prod, 1); for (let k = 0; k < 20 && !ligneDe(prod.id) && v; k++) { await p.waitForTimeout(500); } return v; };
  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    /* ---- 1. vente de P1 ---- */
    ok('1. Vente de P1 clôturée, rayon 6 → 5', !!(await vendre(P[0])) && C.stock(P[0]) === 5, C.stock(P[0]));
    let S = suggestions();
    const S1 = S.length ? S[0] : null;
    ok('1. Le serveur crée la suggestion automatique S1 (réserve → rayon) avec P1', S.length === 1 && S1[2] === 'RAYON' && S1[5].startsWith(P[0].id + ':'), JSON.stringify(S));

    /* ---- 2. ouverture de S1 par l'ecran ---- */
    const libelles = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
      if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
    const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
    await ouvrirMenu(p, texte(libelles[0]), texte(libelles[1]));
    await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
    const grille = () => p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await grille();
    const ouvrirFenetre = async (ref) => {
      await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore().load());
      await grille();
      await p.waitForTimeout(600);
      const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
      await ligne.waitFor({ timeout: 30000 });
      await ligne.dblclick();
      await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && w.down && w.down('grid') && /suggestion/i.test(w.title || '')), null, { timeout: 30000 });
      await p.waitForTimeout(1500);
      return p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && x.down && x.down('grid') && /suggestion/i.test(x.title || '')).pop();
        return { id: w.getId(), titre: w.title, lignes: w.down('grid').getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') + ':' + r.get('int_QTE_PROPOSEE')).sort() }; });
    };
    const fermer = async (f) => { await p.locator('#' + f.id + ' .x-tool-close').first().click(); await p.waitForTimeout(1200); };
    const f1 = await ouvrirFenetre(S1[1]);
    ok('2. Double-clic sur S1 : la fenêtre de traitement s\'ouvre avec P1', f1.lignes.length === 1 && f1.lignes[0].startsWith(P[0].id + ':'), JSON.stringify(f1));
    await fermer(f1);
    S = suggestions();
    ok('2. S1 marquée ouverte en base', S[0][4] === 'ouverte', JSON.stringify(S[0]));

    /* ---- 3. vente de P2 ---- */
    await vendre(P[1]);
    S = suggestions();
    const S2 = S.find((x) => x[0] !== S1[0]);
    ok('3. Vente de P2 : P2 va dans une NOUVELLE suggestion S2, pas dans S1 (ouverte)', !!S2 && S2[2] === 'RAYON' && S2[5].startsWith(P[1].id + ':') && S2[4] === 'fermee', JSON.stringify(S));
    ok('3. S1 garde sa seule ligne (P1)', S.find((x) => x[0] === S1[0])[5].split(',').length === 1, JSON.stringify(S));

    /* ---- 4. nouvelle vente de P1 ---- */
    await vente.vendre(P[0], 1);
    await p.waitForTimeout(4000);
    S = suggestions();
    ok('4. Nouvelle vente de P1 (encore à déplacer dans S1) : P1 n\'est pas proposé une seconde fois', ligneDe(P[0].id).split(',').length === 1 && C.stock(P[0]) === 4, ligneDe(P[0].id));

    /* ---- 4 bis. ligne de P1 en echec dans S1 (encore a rejouer) : nouvelle vente, P1 n'est pas repropose ailleurs ---- */
    exec("UPDATE t_suggestion_reserve_detail SET str_ETAT = 'ECHEC' WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[0].id + "'");
    await vente.vendre(P[0], 1);
    await p.waitForTimeout(4000);
    ok('4 bis. Ligne de P1 en échec dans S1 : une nouvelle vente ne le propose pas une seconde fois (S2)', ligneDe(P[0].id).split(',').length === 1 && C.stock(P[0]) === 3, ligneDe(P[0].id));
    exec("UPDATE t_suggestion_reserve_detail SET str_ETAT = 'PROPOSEE' WHERE lg_SUGGESTION_RESERVE_ID = '" + S1[0] + "' AND lg_FAMILLE_ID = '" + P[0].id + "' AND str_ETAT = 'ECHEC'");

    /* ---- 5. vente de P3 ---- */
    await vendre(P[2]);
    S = suggestions();
    ok('5. Vente de P3 : P3 va dans S2 (pas encore ouverte), pas de troisième suggestion', S.length === 2 && !!S2 && S.find((x) => x[0] === S2[0])[5].split(',').length === 2
      && ligneDe(P[2].id).startsWith(S2[1] + ':'), JSON.stringify(S));

    /* ---- 6. rapprochement ecran = base ---- */
    const f2 = await ouvrirFenetre(S2[1]);
    const base2 = q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_QTE_PROPOSEE) ORDER BY CONCAT(lg_FAMILLE_ID, ':', int_QTE_PROPOSEE)) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '" + S2[0] + "'").split(',');
    ok('6. Rapprochement : fenêtre de S2 = base (P2 et P3, quantités proposées)', JSON.stringify(f2.lignes) === JSON.stringify(base2.sort()) && base2.length === 2, JSON.stringify(f2.lignes) + ' / ' + JSON.stringify(base2));
    /* ergonomie de l'ecran complet : fenetre de traitement, puis liste des suggestions (1280 x 600, 1366 x 768, 1920 x 1080) */
    const E = require('../outils/ergonomie-ecran');
    /* le plan du 15/12, point 5, ne change aucun fichier d'ecran (serveur seul) : defauts preexistants, vus sur capture */
    const PRE = 'préexistant, aucun fichier d\'écran changé par le point 5';
    const CONNUS_FEN = [{ re: 'titre de colonne coupe', pourquoi: PRE + ' (titres tronqués de la fenêtre de traitement)' },
      { re: '(window « Traitement de la suggestion »|^grid) : coupee', tailles: ['1280x600'], pourquoi: PRE + ' (fenêtre de 1286 x 620, plus grande que l\'écran)' }];
    const CONNUS_LISTE = [{ re: 'ongletSuggestions : titre de colonne coupe « Produits »', pourquoi: PRE + ' (« PRODUIT[S] » tronqué)' }];
    await E.controler(p, ok, { racine: '#' + f2.id, libelle: '6. Fenêtre de traitement de la suggestion', zones: { corpsMin: 25 }, boutonsRequis: true, connus: CONNUS_FEN });
    await fermer(f2);
    await E.controler(p, ok, { racine: '#reservemanagerID', grille: '#reservemanagerID reservesuggestionsgrid', libelle: '6. Liste des suggestions réserve', zones: { corpsMin: 25 }, connus: CONNUS_LISTE });
    const liste = await p.evaluate(([a, b]) => { const st = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getStore();
      return [a, b].map((r) => { const x = st.findRecord('str_REF', r, 0, false, true, true); return x ? r + ':' + x.get('str_CATEGORIE') : r + ':absente'; }); }, [S1[1], S2[1]]);
    ok('6. Liste des suggestions : S1 et S2 présentes, sens réserve → rayon', liste.every((x) => /:RAYON$/.test(x)), JSON.stringify(liste));

    /* ---- 7. bilan ---- */
    S = suggestions();
    ok('7. Bilan : deux suggestions automatiques créées, trois lignes (P1 dans S1, P2 et P3 dans S2), ni plus ni moins', S.length === 2
      && S.reduce((n, x) => n + (x[5] ? x[5].split(',').length : 0), 0) === 3, JSON.stringify(S));
    ok('7. Bilan : S1 et S2 ouvertes (après leur fenêtre), aucune autre suggestion touchée', S.every((x) => x[4] === 'ouverte') && autresOuvertures() === ouverturesAvant, autresOuvertures() + ' / ' + ouverturesAvant);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    remettre();
    C.nettoyer();
    droits.forEach((d) => d.remettre());
    ok('Nettoyage : suggestions du test et lignes de stock réserve retirées, fiches remises', q("SELECT COUNT(*) FROM t_suggestion_reserve WHERE dt_CREATED >= '" + DEBUT_S + "' AND str_ORIGINE = 'AUTOMATIQUE'") === '0'
      && q("SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-P5-%'") === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
