/* AUDIT DU 24/12 : COMMANDES, FILTRES PERDUS AU PASSAGE DE LA JSP A LA ROUTE REST.
 *
 * 1. Commande en cours : recherche par nom de grossiste, par code EAN ; lignes et montants de la commande ENTIERE
 *    quand la recherche porte sur un de ses produits ;
 * 2. Suggestion de reapprovisionnement : memes regles (EAN, lignes et montants entiers) ;
 * 3. Gestion des entrees : recherche d'un BL par le nom, le CIP ou l'EAN d'un de ses produits ;
 * 4. Detail d'un BL : « Quantite recue egale a zero » et « Produits avec controle de date de peremption », seuls,
 *    ensemble, avec la recherche, sur la page suivante, et retour a « Tous ».
 * Rapprochement ecran = base ligne par ligne. Donnees creees : trois commandes et un BL marques ZZE2E, retires a la fin.
 */
const { ok, q, lignes, nombre, exec, sql, memes, ouvrir, prete, lire, recharger, chercher, jouer, section, finir, vues } = require('./jsp-rest-2412-commun');

const ORDRE = 'ZZE2E2412F', BL = 'ZZE2E-2412-FILTRES', REF_BL = 'ZZE2E-BL-2412', CMD_A = 'ZZE2E2412A', CMD_B = 'ZZE2E2412B';
const nettoyer = () => exec(`DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID IN ('${CMD_A}', '${CMD_B}'); DELETE FROM t_order WHERE lg_ORDER_ID IN ('${ORDRE}', '${CMD_A}', '${CMD_B}')`);
const AVEC_AUTEUR = 'EXISTS (SELECT 1 FROM t_user u WHERE u.lg_USER_ID = o.lg_USER_ID)';
const GROS = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 1");
/* nom exact, sinon une agence du meme grossiste (plaque : « TEDIS PHARMA ABIDJAN ») */
const grossiste = (nom) => { const id = q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE LIKE '${nom}%' ORDER BY str_LIBELLE <> '${nom}', str_LIBELLE LIMIT 1`); if (!id) { throw new Error('Grossiste absent de la base : ' + nom); } return id; };
/* 24 lignes (2 pages) : produits avec et sans controle de date, quantite recue 0 ou 3, prix egal ou different */
function creer() {
  nettoyer();
  const pr = (c, n) => lignes(`SELECT lg_FAMILLE_ID, int_PRICE, lg_ZONE_GEO_ID FROM t_famille WHERE lg_ZONE_GEO_ID IN (SELECT lg_ZONE_GEO_ID FROM t_zone_geographique) AND str_STATUT = 'enable' AND bool_CHECKEXPIRATIONDATE = ${c} AND int_PRICE > 0 AND CHAR_LENGTH(int_EAN13) = 13 AND int_EAN13 <> int_CIP AND CHAR_LENGTH(str_NAME) > 12 ORDER BY lg_FAMILLE_ID LIMIT ${n}`);
  /* 14 produits avec controle de date ; s'il y en a moins dans la base (5 sur plaque), des produits sans controle completent.
     Le premier filtre combine se verifie sur les lignes 0 a 3 : il en faut au moins 4 */
  const avec = pr(1, 14), produits = [...avec, ...pr(0, 24 - avec.length)];
  if (avec.length < 4) { throw new Error('Pas assez de produits avec contrôle de date : ' + avec.length); }
  if (produits.length !== 24) { throw new Error('Pas assez de produits : ' + produits.length); }
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${ORDRE}', '${ORDRE}', '${GROS}', '90000000000000000001', 'is_Closed', NOW(), NOW(), 0, 1, 0);
    INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, int_MONTANT_REGLE, int_MONTANT_RESTANT, int_FRAIS_EXPEDITION)
      VALUES ('${BL}', '${REF_BL}', NOW(), 1000, 0, 1000, '${ORDRE}', 'enable', NOW(), NOW(), '90000000000000000001', 0, 0, 0);
    INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_ZONE_GEO_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK, prixTarif, prixUni)
    VALUES ${produits.map((x, i) => `('ZZE2E-2412-${i}', '${GROS}', '${x[0]}', '${x[2]}', '${BL}', 5, ${i % 8 === 7 ? 3 : 0}, 100, ${Number(x[1]) + (i % 3 === 0 ? 25 : 0)}, 80, 80, 'enable', NOW(), NOW(), 0, 0, 0, 0, ${x[1]})`).join(', ')};
    INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)
      SELECT IF(x.n = 1, '${CMD_A}', '${CMD_B}'), IF(x.n = 1, '${CMD_A}', '${CMD_B}'), g.lg_GROSSISTE_ID, '90000000000000000001', 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_grossiste g JOIN (SELECT 1 n, '${grossiste('TEDIS PHARMA')}' i UNION SELECT 2, '${grossiste('COPHARMED')}') x ON x.i = g.lg_GROSSISTE_ID;
    INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, str_STATUT, dt_CREATED, dt_UPDATED, bool_BL, int_QTE_MANQUANT, int_QTE_REP_GROSSISTE)
      SELECT CONCAT(o.lg_ORDER_ID, k.i), o.lg_ORDER_ID, d.lg_FAMILLE_ID, o.lg_GROSSISTE_ID, k.n, k.n * k.pa, k.pa, k.pa + 50, 'is_Process', NOW(), NOW(), 0, k.n, k.n
      FROM (SELECT '${CMD_A}' c, 1 i, 2 n, 100 pa UNION ALL SELECT '${CMD_A}', 2, 5, 230 UNION ALL SELECT '${CMD_A}', 15, 3, 410 UNION ALL SELECT '${CMD_A}', 16, 1, 75
        UNION ALL SELECT '${CMD_B}', 15, 7, 410 UNION ALL SELECT '${CMD_B}', 20, 4, 90) k JOIN t_order o ON o.lg_ORDER_ID = k.c JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = CONCAT('ZZE2E-2412-', k.i)`);
}

(async () => {
  await jouer(async (p) => {
    creer();
    const CMD = { route: /commande\/list\?/, grille: '#OderGrid', champ: '#OderGrid #rechecher', champs: ['lg_ORDER_ID', 'int_LINE', 'int_NBRE_PRODUIT', 'PRIX_ACHAT_TOTAL', 'PRIX_VENTE_TOTAL'] };
    /* commandes attendues selon l'ancienne page : reference, grossiste, nom, CIP ou EAN d'un produit, « commence par » */
    const attenduCmd = (t) => `o.str_STATUT = 'is_Process' AND (o.str_REF_ORDER LIKE '${sql(t)}%' OR g.str_LIBELLE LIKE '${sql(t)}%' OR EXISTS (SELECT 1 FROM t_order_detail d JOIN t_famille f USING (lg_FAMILLE_ID) WHERE d.lg_ORDER_ID = o.lg_ORDER_ID AND (f.str_NAME LIKE '${sql(t)}%' OR f.int_CIP LIKE '${sql(t)}%' OR f.int_EAN13 LIKE '${sql(t)}%')))
      AND EXISTS (SELECT 1 FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID) AND ${AVEC_AUTEUR}`;
    /* defaut ancien, signale et non corrige : l'ecran ecarte une commande sans utilisateur enregistre (2 sur plaque, 07/2025) */
    const sansAuteur = nombre(`SELECT COUNT(*) FROM t_order o WHERE o.str_STATUT = 'is_Process' AND NOT (${AVEC_AUTEUR}) AND EXISTS (SELECT 1 FROM t_order_detail d WHERE d.lg_ORDER_ID = o.lg_ORDER_ID)`);
    if (sansAuteur) { console.log('A SAVOIR  ' + sansAuteur + ' commande(s) sans utilisateur, absente(s) de l\'écran (défaut ancien)'); }
    const totauxCmd = (id) => lignes(`SELECT COUNT(*), SUM(int_NUMBER), SUM(int_PRICE), SUM(int_PRICE_DETAIL * int_NUMBER) FROM t_order_detail WHERE lg_ORDER_ID = '${sql(id)}'`)[0].map(Number);
    const [nomP, cipP, eanP] = lignes("SELECT f.str_NAME, f.int_CIP, f.int_EAN13 FROM t_bon_livraison_detail d JOIN t_famille f USING (lg_FAMILLE_ID) WHERE d.lg_BON_LIVRAISON_DETAIL = 'ZZE2E-2412-15'")[0];
    const refP = CMD_A;

    await section('1. Commande en cours', async () => {
      await ouvrir(p, 'i_order_manager', '#OderGrid');
      for (const [quoi, t] of [['sans recherche', ''], ['référence', refP], ['grossiste', 'tedis'], ['grossiste, début', 'cophar'], ['CIP', cipP], ['nom de produit', nomP], ['EAN', eanP]]) {
        const e = await chercher(p, CMD, t), n = nombre(`SELECT COUNT(*) FROM t_order o JOIN t_grossiste g USING (lg_GROSSISTE_ID) WHERE ${attenduCmd(t)}`);
        ok(`1. Commandes, recherche par ${quoi} : total écran = base`, n > 0 && e.total === n && e.rangs > 0, e.total + ' / ' + n);
        const faux = e.l.filter((r) => { const [a, b, c, d] = totauxCmd(r[0]); return Number(r[1]) !== a || Number(r[2]) !== b || Number(r[3]) !== c || Number(r[4]) !== d; });
        ok(`1. Commandes, recherche par ${quoi} : lignes, quantité et montants de la commande entière`, e.l.length > 0 && faux.length === 0, faux.length ? JSON.stringify([faux[0], totauxCmd(faux[0][0])]) : e.l.length + ' lignes');
      }
      const vide = await chercher(p, CMD, 'zzz-inconnu');
      ok('1. Commandes, recherche inconnue : liste vide', vide.total === 0 && vide.rangs === 0, vide.total);
    });

    await section('2. Suggestions', async () => {
      const SUG = { route: /suggestion\/list\?/, grille: 'grid[xtype=i_sugg_manager], i_sugg_manager grid', champ: '#rechecher', champs: ['lg_SUGGESTION_ORDER_ID', 'int_NOMBRE_ARTICLES', 'int_NUMBER'] };
      const m = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'i_sugg_manager') { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; });
      await vues.ouvrirMenu(p, m[0], m[1]);
      await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager')[0], null, { timeout: 60000 }); await p.waitForTimeout(1500);
      SUG.grille = await p.evaluate(() => { const c = Ext.ComponentQuery.query('i_sugg_manager')[0]; const g = c.isXType('grid') ? c : c.down('grid'); return '#' + g.getId(); });
      await prete(p, SUG.grille);
      /* fenetre « Nettoyer la suggestion ? » ou autre message : ferme comme l'utilisateur */
      const [id, sNom, sCip, sEan] = lignes("SELECT o.lg_SUGGESTION_ORDER_ID, f.str_NAME, f.int_CIP, f.int_EAN13 FROM t_suggestion_order o JOIN t_suggestion_order_details d USING (lg_SUGGESTION_ORDER_ID) JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE o.str_STATUT = 'auto' AND CHAR_LENGTH(f.int_EAN13) = 13 AND f.int_EAN13 NOT LIKE CONCAT(f.int_CIP, '%') AND (SELECT COUNT(*) FROM t_suggestion_order_details x WHERE x.lg_SUGGESTION_ORDER_ID = o.lg_SUGGESTION_ORDER_ID) > 2 LIMIT 1")[0];
      for (const [quoi, t] of [['sans recherche', ''], ['CIP', sCip], ['nom de produit', sNom], ['EAN', sEan]]) {
        const e = await chercher(p, SUG, t);
        const n = nombre(`SELECT COUNT(DISTINCT o.lg_SUGGESTION_ORDER_ID) FROM t_suggestion_order o JOIN t_grossiste g USING (lg_GROSSISTE_ID) JOIN t_suggestion_order_details d USING (lg_SUGGESTION_ORDER_ID) JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE o.str_STATUT IN ('is_Process','auto','pending','cloturee','commandee') AND (o.str_REF LIKE '${sql(t)}%' OR f.str_NAME LIKE '${sql(t)}%' OR f.int_CIP LIKE '${sql(t)}%' OR f.int_EAN13 LIKE '${sql(t)}%')`);
        ok(`2. Suggestions, recherche par ${quoi} : total écran = base`, n > 0 && e.total === n && (!t || e.l.some((r) => r[0] === id)), e.total + ' / ' + n);
        const faux = e.l.map((r) => [r, lignes(`SELECT COUNT(*), SUM(int_NUMBER) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${sql(r[0])}'`)[0].map(Number)]).filter(([r, b]) => Number(r[1]) !== b[0] || Number(r[2]) !== b[1]);
        ok(`2. Suggestions, recherche par ${quoi} : nombre de lignes et quantité de la suggestion entière`, e.l.length > 0 && faux.length === 0, JSON.stringify(faux[0] || e.l.length));
      }
    });

    const LIV = { route: /commande\/list-bons\?/, grille: '#gridpanelLivraisonID', champ: '#gridpanelLivraisonID #rechecher', champs: ['lg_BON_LIVRAISON_ID', 'str_REF_LIVRAISON'] };
    const [bNom, bCip, bEan] = lignes("SELECT f.str_DESCRIPTION, f.int_CIP, f.int_EAN13 FROM t_bon_livraison_detail d JOIN t_famille f USING (lg_FAMILLE_ID) WHERE d.lg_BON_LIVRAISON_DETAIL = 'ZZE2E-2412-15'")[0];
    await section('3. Gestion des entrées', async () => {
      await ouvrir(p, 'bonlivraisonmanager', '#gridpanelLivraisonID');
      for (const [quoi, t] of [['sans recherche', ''], ['numéro de BL', REF_BL], ['nom de produit', bNom], ['CIP', bCip], ['EAN', bEan]]) {
        const e = await chercher(p, LIV, t);
        const n = nombre(`SELECT COUNT(*) FROM t_bon_livraison b WHERE b.str_STATUT = 'enable' AND (b.str_REF_LIVRAISON LIKE '${sql(t)}%' OR EXISTS (SELECT 1 FROM t_bon_livraison_detail d JOIN t_famille f USING (lg_FAMILLE_ID) WHERE d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID AND (f.str_DESCRIPTION LIKE '${sql(t)}%' OR f.int_CIP LIKE '${sql(t)}%' OR f.int_EAN13 LIKE '${sql(t)}%')))`);
        ok(`3. BL, recherche par ${quoi} : total écran = base, une seule fois chaque BL`, n > 0 && e.total === n && e.l.filter((r) => r[0] === BL).length === 1, e.total + ' / ' + n);
      }
      const vide = await chercher(p, LIV, 'zzz-inconnu');
      ok('3. BL, recherche inconnue : liste vide', vide.total === 0 && vide.rangs === 0, vide.total);
    });

    await section('4. Détail d\'un BL', async () => {
      const DET = { route: /commande\/bon\/items\//, grille: '#gridpanelID', champ: '#rechercherDetail', champs: ['lg_BON_LIVRAISON_DETAIL'] };
      await chercher(p, LIV, REF_BL);
      const icone = p.locator('#gridpanelLivraisonID .x-grid-row', { hasText: REF_BL }).locator('.x-action-col-icon').first();
      await icone.click();
      await prete(p, '#gridpanelID');
      const attendu = (o) => lignes(`SELECT d.lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail d JOIN t_famille f USING (lg_FAMILLE_ID) WHERE d.lg_BON_LIVRAISON_ID = '${BL}'
        ${o.f === 'QTEZERO' ? 'AND d.int_QTE_RECUE = 0' : ''} ${o.f === 'PRIX' ? 'AND d.int_QTE_RECUE = 0 AND d.int_PRIX_VENTE <> f.int_PRICE' : ''} ${o.d ? 'AND f.bool_CHECKEXPIRATIONDATE = 1' : ''}
        ${o.t ? `AND (f.str_DESCRIPTION LIKE '${sql(o.t)}%' OR f.int_CIP LIKE '${sql(o.t)}%' OR f.int_EAN13 LIKE '${sql(o.t)}%')` : ''}`).map((x) => x[0]);
      /* toutes les pages de l'ecran, parcourues par le bouton « page suivante » */
      const toutes = async (e) => {
        let ids = e.l.map((r) => r[0]), page = e;
        while (ids.length < page.total && ids.length < 200) {
          page = await recharger(p, DET.route, DET.grille, () => p.locator('#gridpanelID .x-tbar-page-next').click(), DET.champs);
          if (!page.l.length) { break; }
          ids = ids.concat(page.l.map((r) => r[0]));
        }
        return ids;
      };
      const verifier = async (nom, e, o) => { const a = attendu(o), ids = await toutes(e); ok(`4. Détail du BL, ${nom} : lignes de l'écran = base, toutes pages`, a.length > 0 && e.total === a.length && memes(ids, a), `écran ${e.total} (${ids.length} lignes) / base ${a.length}`); };
      const combo2 = '#gridpanelID combobox[valueField=name]';
      const type = (t) => recharger(p, DET.route, DET.grille, () => vues.choisir(p, '#str_TYPE_TRANSACTION', t), DET.champs);
      const date = (i) => recharger(p, DET.route, DET.grille, () => vues.choisir(p, combo2, i), DET.champs);
      await verifier('sans filtre', await lire(p, DET.grille, DET.champs), {});
      await verifier('quantité reçue égale à zéro', await type('QUANTITE RECUE'), { f: 'QTEZERO' });
      await verifier('prix différent', await type('PRIX DE VENTE'), { f: 'PRIX' });
      await verifier('prix différent + contrôle de date', await date(0), { f: 'PRIX', d: true });
      await verifier('quantité zéro + contrôle de date', await type('QUANTITE RECUE'), { f: 'QTEZERO', d: true });
      await verifier('« Tous » + contrôle de date', await type('Tous'), { d: true });
      await verifier('contrôle de date + recherche EAN', await chercher(p, DET, q("SELECT int_EAN13 FROM t_bon_livraison_detail JOIN t_famille USING (lg_FAMILLE_ID) WHERE lg_BON_LIVRAISON_DETAIL = 'ZZE2E-2412-1'")), { d: true, t: q("SELECT int_EAN13 FROM t_bon_livraison_detail JOIN t_famille USING (lg_FAMILLE_ID) WHERE lg_BON_LIVRAISON_DETAIL = 'ZZE2E-2412-1'") });
      await chercher(p, DET, '');
      await verifier('retour à « Tous » dans les deux listes', await date(1), {});
    });
  }, nettoyer);
  ok('Bilan : commandes et BL d\'essai retirés', nombre(`SELECT (SELECT COUNT(*) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}') + (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID LIKE 'ZZE2E2412%') + (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID LIKE 'ZZE2E2412%')`) === 0);
  finir();
})();
