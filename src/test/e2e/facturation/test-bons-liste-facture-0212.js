/* BONS PAR ORGANISME, ONGLET « BONS » : N° DE LA FACTURE QUI PORTE DEJA LE BON (demande du 02/12).
 * « liste des bons par organisme, j'avais demandé une colonne pour afficher le numero de facture si le bon est deja sur une
 * facture pour faciliter les recherches » : la colonne existait dans l'onglet « Pointage » (retour du 30/11), pas dans la
 * liste des bons. Meme regle et meme geste : n° en bleu, un clic demande « Voulez-vous ouvrir la facture … ? », « Oui »
 * ouvre le menu Factures sur cette facture.
 *
 * Jeu d'essai (retire a la fin, compteur des numeros de facture remis) : organisme BLA, client Y ; ventes assurance de
 * quantites 1, 2, 3, 1 (montants differents), du jour :
 *   Y1, Y2 : facture FA1 (definitive), datee de 100 jours ;
 *   Y3     : facture FA2 annulee par avoir (bon libere)  -> pas de n° de facture ;
 *   Y4     : jamais facture                             -> pas de n° de facture.
 * Parcours (1280×600) : menu « Bons par organisme », onglet « Bons », organisme choisi dans sa liste ;
 *  1. rapprochement ligne par ligne : n° de facture et montant attendu a l'ecran = reponse de l'API = base ;
 *     FA1 sur Y1 et Y2, en bleu ; rien sur Y3 et Y4 ; colonne visible sans defiler ;
 *  2. rapprochement sur toute la liste du jour (tous organismes, premiere page) : ecran = base ;
 *  3. clic sur FA1 (ligne Y1), « Non » : on reste sur la liste ; clic sur FA1 (ligne Y2), « Oui » : menu Factures, FA1
 *     cherchee par son numero et presente, bien que datee hors de la periode affichee ;
 *  4. onglet Pointage : colonne « Ordonnance » masquee (manque de place, demande du 02/12), « Facture » visible ;
 * Bilan : rien n'est ecrit (factures, lignes, statuts des bons) ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/facturation/test-bons-liste-facture-0212.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec, MARQUE } = C;
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const L = 'facturesubrogatoireother';
/* meme regle que l'onglet Pointage : facture active la plus recente (ni modele, ni avoir, ni supprimee) */
const FACTURE_DU_BON = (ref) => "IFNULL((SELECT f.str_CODE_FACTURE FROM t_facture_detail d JOIN t_facture f ON f.lg_FACTURE_ID = d.lg_FACTURE_ID"
  + " WHERE d.str_REF = " + ref + " AND COALESCE(f.template, 0) = 0 AND LOWER(COALESCE(f.str_STATUT, '')) NOT IN ('avoir', 'delete')"
  + " ORDER BY f.dt_DATE_FACTURE DESC, f.dt_CREATED DESC LIMIT 1), '')";

(async () => {
  C.ouvrirCaisse();
  const compteur = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CODE_FACTURE'");
  C.etat.restaurations.push("UPDATE t_parameters SET str_VALUE = '" + compteur + "' WHERE str_KEY = 'KEY_CODE_FACTURE'");
  const PR = C.produit(8, 500, "AND f.lg_CODE_TVA_ID IN (SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 0)");
  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const VO = C.venteAssurance(api);
  const jour = q('SELECT CURDATE()');
  const bonDe = (v) => q("SELECT lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
  const definitive = (tp, bons) => api('POST', '../api/v1/groupe-tierspayant/facturation-bons', { MODE_SELECTION: '2', lg_TIERS_PAYANT_ID: tp, unselectedrecords: '[]',
    listProductSelected: JSON.stringify(bons), dt_start: jour, dt_end: jour }, FORM);
  const factureDe = (b) => q("SELECT IFNULL(MAX(f.lg_FACTURE_ID), '') FROM t_facture_detail d JOIN t_facture f ON f.lg_FACTURE_ID = d.lg_FACTURE_ID WHERE d.str_REF = '" + b + "'");
  /* base : ticket=bon=montant=facture pour une liste de ventes */
  const enBase = (ventes) => ventes.length ? q("SELECT CONCAT_WS('=', v.str_REF, t.str_REF_BON, t.int_PRICE, " + FACTURE_DU_BON('t.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID') + ")"
    + " FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_preenregistrement v ON v.lg_PREENREGISTREMENT_ID = t.lg_PREENREGISTREMENT_ID"
    + " JOIN t_compte_client_tiers_payant l ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID"
    + " WHERE CONCAT(t.lg_PREENREGISTREMENT_ID, '|', l.lg_TIERS_PAYANT_ID) IN (" + ventes.map((x) => "'" + x + "'").join(',') + ")").split(/\r?\n/).filter(Boolean).sort() : [];
  const traces = (bons) => q("SELECT CONCAT((SELECT COUNT(*) FROM t_facture), '/', (SELECT COUNT(*) FROM t_facture_detail), '/',"
    + " (SELECT GROUP_CONCAT(str_STATUT_FACTURE ORDER BY lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID) FROM t_preenregistrement_compte_client_tiers_payent"
    + " WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN (" + bons.map((b) => "'" + b + "'").join(',') + ")))");
  const lireEcran = () => p.evaluate((x) => {
    const c = Ext.ComponentQuery.query(x).find((g) => g.isVisible(true)), g = c.down('gridpanel'), v = g.getView();
    return g.getStore().getRange().map((r) => { const n = v.getNode(r), a = n && n.querySelector('a.bo-facture');
      return { vente: r.get('lg_PREENREGISTREMENT_ID') + '|' + r.get('tiersPayantId'), ticket: r.get('strREF'), bon: r.get('strREFBON'), montant: r.get('intPRICE'),
        api: r.get('facture') || '', facture: a ? a.textContent : '', couleur: a ? getComputedStyle(a).color : '', noeud: n ? n.id : null }; });
  }, L);
  const attendreListe = () => p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x).find((g) => g.isVisible(true)); return c && !c.down('gridpanel').getStore().isLoading(); }, L, { timeout: 60000 });

  try {
    /* ---- jeu d'essai ---- */
    const A = C.tiersPayant('BLA', '1');
    const Y = await C.clientAssure(api, 'BLY', [{ tp: A, taux: 80 }]);
    const bons = [], nums = [];
    for (const [i, qte] of [[1, 1], [2, 2], [3, 3], [4, 1]]) {
      nums.push(MARQUE + '-BL' + i);
      bons.push(bonDe((await VO.vendre(Y, [{ lien: Y.lien(A), taux: 80, bon: nums[i - 1] }], PR, qte)).v));
    }
    await definitive(A, [bons[0], bons[1]]);
    await definitive(A, [bons[2]]);
    const fa1 = factureDe(bons[0]), fa2 = factureDe(bons[2]);
    const FA1 = q("SELECT str_CODE_FACTURE FROM t_facture WHERE lg_FACTURE_ID = '" + fa1 + "'");
    exec("UPDATE t_facture SET str_STATUT = 'avoir', dbl_MONTANT_RESTANT = 0 WHERE lg_FACTURE_ID = '" + fa2 + "';"
      + " UPDATE t_preenregistrement_compte_client_tiers_payent SET str_STATUT_FACTURE = 'unpaid' WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = '" + bons[2] + "';"
      + " UPDATE t_facture SET dt_CREATED = NOW() - INTERVAL 100 DAY, dt_DATE_FACTURE = CURDATE() - INTERVAL 100 DAY WHERE lg_FACTURE_ID = '" + fa1 + "'");
    const facturesBase = bons.map((b) => q('SELECT ' + FACTURE_DU_BON("'" + b + "'")));
    ok('Préalable : FA1 (' + FA1 + ') sur Y1 et Y2 ; FA2 annulée (Y3) ; Y4 non facturé ; 4 montants différents',
      !!fa1 && fa1 === factureDe(bons[1]) && !!fa2 && fa1 !== fa2 && JSON.stringify(facturesBase) === JSON.stringify([FA1, FA1, '', ''])
      && new Set(bons.map((b) => q("SELECT int_PRICE FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = '" + b + "'"))).size >= 3,
      JSON.stringify(facturesBase));
    const traces0 = traces(bons);

    /* ---- onglet Bons, toute la liste du jour ---- */
    await V.ouvrirMenu(p, 'GESTION COURANTE', 'Liste des Bons par Organisme');
    await p.waitForFunction(() => Ext.ComponentQuery.query('bonsorganismeonglets').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), L, { timeout: 30000 });
    await attendreListe();
    await p.waitForTimeout(500);
    let lignes = await lireEcran();
    const tous = lignes.map((l) => l.ticket + '=' + l.bon + '=' + l.montant + '=' + l.facture).sort();
    const tousBase = enBase(lignes.map((l) => l.vente));
    ok('Rapprochement, liste du jour (' + lignes.length + ' bons, première page) : n° de facture et montant à l\'écran = base, ligne par ligne',
      lignes.length > 0 && JSON.stringify(tous) === JSON.stringify(tousBase), JSON.stringify(tous.filter((x) => !tousBase.includes(x)).slice(0, 5)) + ' / ' + JSON.stringify(tousBase.filter((x) => !tous.includes(x)).slice(0, 5)));
    ok('Écran = réponse de l\'API pour chaque ligne', lignes.every((l) => l.facture === l.api), JSON.stringify(lignes.filter((l) => l.facture !== l.api).slice(0, 3)));

    /* ---- organisme d'essai ---- */
    await V.choisir(p, L + ' #tiersPayantId', A);
    await p.waitForTimeout(400);
    await attendreListe();
    await p.waitForTimeout(500);
    lignes = await lireEcran();
    const ecran = lignes.map((l) => l.bon + '=' + l.montant + '=' + l.facture).sort();
    const attendu = nums.map((n, i) => n + '=' + q("SELECT int_PRICE FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = '" + bons[i] + "'") + '=' + facturesBase[i]).sort();
    ok('Organisme d\'essai : FA1 sur Y1 et Y2, rien sur Y3 (avoir) ni Y4 ; même montant attendu qu\'en base', JSON.stringify(ecran) === JSON.stringify(attendu),
      JSON.stringify(ecran) + ' / ' + JSON.stringify(attendu));
    ok('N° de facture en bleu', lignes.filter((l) => l.facture).length === 2 && lignes.filter((l) => l.facture).every((l) => /rgb\(21, 101, 192\)/.test(l.couleur)), JSON.stringify(lignes.map((l) => l.couleur)));
    const vue = await p.evaluate((x) => {
      const c = Ext.ComponentQuery.query(x).find((g) => g.isVisible(true)), g = c.down('gridpanel'), col = g.down('#boColFacture'), r0 = g.getView().getEl().dom.getBoundingClientRect();
      if (!col) { return null; }
      const r = col.getEl().dom.getBoundingClientRect();
      return { gauche: r.left, droite: r.right, vueGauche: r0.left, vueDroite: r0.right, largeur: r.width };
    }, L);
    ok('Ergonomie 1280×600 : colonne « Facture » visible sans défiler', !!vue && vue.largeur > 40 && vue.gauche >= vue.vueGauche && vue.droite <= vue.vueDroite, JSON.stringify(vue));

    /* demande du 02/12 : onglet Pointage, colonne « Ordonnance » masquee faute de place ; retour du 05/12 : « Facture » masquee aussi */
    await V.cliquer(p, 'bonsorganismeonglets #bo-pointage');
    await p.waitForFunction(() => Ext.ComponentQuery.query('pointagebons').some((c) => c.isVisible(true)), null, { timeout: 30000 });
    const pt = await p.evaluate(() => { const c = Ext.ComponentQuery.query('pointagebons')[0], o = c.grille.down('#ptColOrdonnance'), f = c.grille.down('#ptColFacture');
      return { ordonnance: o ? o.isVisible() : 'absente', facture: f ? f.isVisible() : 'absente' }; });
    ok('Onglet Pointage : colonnes « Ordonnance » et « Facture » masquées (retour du 05/12)', pt.ordonnance === false && pt.facture === false, JSON.stringify(pt));
    await V.cliquer(p, 'bonsorganismeonglets #bo-bons');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), L, { timeout: 30000 });
    await attendreListe();

    const lien = async (bon) => {
      const l = (await lireEcran()).find((x) => x.bon === bon);
      if (!l || !l.facture) { return null; }
      await p.click('#' + l.noeud + ' a.bo-facture');
      return V.attendreMessage(p, 'facture', 10000);
    };
    let m = await lien(nums[0]);
    ok('Clic sur le n° de facture : « Voulez-vous ouvrir la facture ' + FA1 + ' ? »', new RegExp('Voulez-vous ouvrir la facture ' + FA1 + ' \\?').test(m || ''), m);
    if (m) { await V.repondre(p, 'no'); }
    await p.waitForTimeout(800);
    const reste = await p.evaluate((x) => ({ liste: Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), factures: Ext.ComponentQuery.query('facturemanager').length }), L);
    ok('« Non » : on reste sur la liste des bons', reste.liste && reste.factures === 0, JSON.stringify(reste));

    m = await lien(nums[1]);
    if (m) { await V.repondre(p, 'yes'); }
    await p.waitForFunction(() => Ext.ComponentQuery.query('facturemanager').some((g) => g.isVisible(true)), null, { timeout: 30000 }).catch(() => {});
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('facturemanager')[0]; return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(800);
    const f = await p.evaluate(() => {
      const g = Ext.ComponentQuery.query('facturemanager')[0];
      if (!g) { return null; }
      return { rech: Ext.getCmp('rechecherFacture').getValue(), codes: g.getStore().getRange().map((r) => r.get('str_CODE_FACTURE')) };
    });
    ok('« Oui » : menu Factures ouvert, ' + FA1 + ' cherchée par son numéro et présente (datée de 100 jours)', !!f && f.rech === FA1 && f.codes.includes(FA1), JSON.stringify(f));

    ok('Bilan : rien n\'est écrit (factures, lignes, statuts des bons)', traces(bons) === traces0, traces0 + ' → ' + traces(bons));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
