/* BONS PAR ORGANISME : N° DE FACTURE DU BON, ET RECHERCHE D'UNE FACTURE PAR SON NUMERO SANS LA PERIODE (retour du 30/11).
 * « ajouter numero de facture si bon deja facture [...] en bleu et cliquable, au clic "voulez vous ouvrir la facture?"
 * si oui on part dans le menu facture avec la facture recherchee et affichee » ; « la recherche par numero de facture
 * [...] necessite forcement la periode alors qu'avant le numero de facture n'en dependait pas ».
 *
 * Jeu d'essai (retire a la fin, compteur des numeros de facture remis) : organisme BFA, client X ; ventes assurance de
 * quantites 1, 2, 3, 1 (montants differents) :
 *   X1, X2 : facture FA1 (definitive), datee de 100 jours (hors de la periode par defaut de l'ecran des factures) ;
 *   X3     : facture FA2 annulee par avoir (bon libere)  -> pas de n° de facture ;
 *   X4     : jamais facture                             -> pas de n° de facture.
 * Parcours (1280×600) : menu « Bons par organisme », onglet « Pointage », organisme, « Tous » ;
 *  1. colonne « Facture » (masquee depuis le 05/12, reaffichee par le menu des colonnes) : FA1 sur X1 et X2, en bleu, rien sur X3 et X4 ; visible sans defiler ;
 *  2. clic sur FA1 (ligne X1), « Non » : on reste sur le pointage ; clic sur X4 : sa fiche s'ouvre comme avant ;
 *  3. clic sur FA1 (ligne X2), « Oui » : menu Factures, FA1 cherchee par son numero et mise en evidence, alors que sa
 *     date est hors de la periode affichee ;
 *  4. dans les factures, numero FA1 tape dans « Rech » + Entree : FA1 trouvee hors periode ; nom de l'organisme tape :
 *     la periode s'applique toujours (FA1 absente), puis periode elargie : FA1 presente.
 * Controles : rapprochement liste du pointage / ecran des factures / base (n° de facture, part du bon) ; bilan : rien
 * n'est ecrit (factures, lignes, statuts des bons) ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/facturation/test-bon-facture-3011.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec, MARQUE } = C;
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const P = 'pointagebons';

(async () => {
  C.ouvrirCaisse();
  const compteur = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CODE_FACTURE'");
  C.etat.restaurations.push("UPDATE t_parameters SET str_VALUE = '" + compteur + "' WHERE str_KEY = 'KEY_CODE_FACTURE'");
  const PR = C.produit(8, 500, "AND f.lg_CODE_TVA_ID IN (SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 0)");
  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  p.on('pageerror', (x) => console.log('ERREUR JS  ' + String(x.stack).split(/\r?\n/).slice(0, 6).join(' / ')));
  await p.setViewportSize({ width: 1280, height: 600 });
  const VO = C.venteAssurance(api);
  const jour = q('SELECT CURDATE()');
  const bonDe = (v) => q("SELECT lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
  const definitive = (tp, bons) => api('POST', '../api/v1/groupe-tierspayant/facturation-bons', { MODE_SELECTION: '2', lg_TIERS_PAYANT_ID: tp, unselectedrecords: '[]',
    listProductSelected: JSON.stringify(bons), dt_start: jour, dt_end: jour }, FORM);
  const factureDe = (b) => q("SELECT IFNULL(MAX(f.lg_FACTURE_ID), '') FROM t_facture_detail d JOIN t_facture f ON f.lg_FACTURE_ID = d.lg_FACTURE_ID WHERE d.str_REF = '" + b + "'");
  /* base : n° de bon -> n° de la facture active (ni modele, ni avoir, ni supprimee), sinon vide */
  const facturesEnBase = (tp) => q("SELECT CONCAT(t.str_REF_BON, '=', t.int_PRICE, '=', IFNULL((SELECT f.str_CODE_FACTURE FROM t_facture_detail d JOIN t_facture f ON f.lg_FACTURE_ID = d.lg_FACTURE_ID"
    + "   WHERE d.str_REF = t.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID AND COALESCE(f.template, 0) = 0 AND f.str_STATUT NOT IN ('avoir', 'delete') ORDER BY f.dt_CREATED DESC LIMIT 1), ''))"
    + " FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_compte_client_tiers_payant l ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID"
    + " JOIN t_preenregistrement v ON v.lg_PREENREGISTREMENT_ID = t.lg_PREENREGISTREMENT_ID"
    + " WHERE l.lg_TIERS_PAYANT_ID = '" + tp + "' AND v.b_IS_CANCEL = 0 AND v.int_PRICE > 0 ORDER BY t.str_REF_BON").split(/\r?\n/).filter(Boolean);
  const traces = (bons) => q("SELECT CONCAT((SELECT COUNT(*) FROM t_facture), '/', (SELECT COUNT(*) FROM t_facture_detail), '/',"
    + " (SELECT GROUP_CONCAT(str_STATUT_FACTURE ORDER BY lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID) FROM t_preenregistrement_compte_client_tiers_payent"
    + " WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN (" + bons.map((b) => "'" + b + "'").join(',') + ")))");

  try {
    /* ---- jeu d'essai ---- */
    const A = C.tiersPayant('BFA', '1');
    const nomA = q("SELECT str_FULLNAME FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '" + A + "'");
    const X = await C.clientAssure(api, 'BFX', [{ tp: A, taux: 80 }]);
    const bons = [], nums = [];
    for (const [i, qte] of [[1, 1], [2, 2], [3, 3], [4, 1]]) {
      nums.push(MARQUE + '-BF' + i);
      bons.push(bonDe((await VO.vendre(X, [{ lien: X.lien(A), taux: 80, bon: nums[i - 1] }], PR, qte)).v));
    }
    await definitive(A, [bons[0], bons[1]]);
    await definitive(A, [bons[2]]);
    const fa1 = factureDe(bons[0]), fa2 = factureDe(bons[2]);
    const FA1 = q("SELECT str_CODE_FACTURE FROM t_facture WHERE lg_FACTURE_ID = '" + fa1 + "'");
    exec("UPDATE t_facture SET str_STATUT = 'avoir', dbl_MONTANT_RESTANT = 0 WHERE lg_FACTURE_ID = '" + fa2 + "';"
      + " UPDATE t_preenregistrement_compte_client_tiers_payent SET str_STATUT_FACTURE = 'unpaid' WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = '" + bons[2] + "';"
      + " UPDATE t_facture SET dt_CREATED = NOW() - INTERVAL 100 DAY, dt_DATE_FACTURE = CURDATE() - INTERVAL 100 DAY WHERE lg_FACTURE_ID = '" + fa1 + "'");
    const attendu = facturesEnBase(A);
    ok('Préalable : FA1 (' + FA1 + ') sur X1 et X2, datée de 100 jours ; FA2 annulée (X3) ; X4 non facturé', !!fa1 && fa1 === factureDe(bons[1]) && !!fa2 && fa1 !== fa2
      && attendu.filter((x) => x.endsWith('=' + FA1)).length === 2 && attendu.filter((x) => x.endsWith('=')).length === 2, JSON.stringify(attendu));
    const traces0 = traces(bons);

    /* ---- pointage ---- */
    await V.ouvrirMenu(p, 'GESTION COURANTE', 'Liste des Bons par Organisme');
    await p.waitForFunction(() => Ext.ComponentQuery.query('bonsorganismeonglets').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await V.cliquer(p, 'bonsorganismeonglets #bo-pointage');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), P, { timeout: 30000 });
    await V.choisir(p, P + ' #ptOrganisme', A);
    await p.waitForTimeout(300);
    await p.waitForFunction((x) => !Ext.ComponentQuery.query(x)[0].store.isLoading(), P, { timeout: 60000 });
    await V.cliquer(p, P + ' #ptFiltre button[valeur=TOUS]');
    await p.waitForTimeout(300);
    await p.waitForFunction((x) => !Ext.ComponentQuery.query(x)[0].store.isLoading(), P, { timeout: 60000 });
    /* retour du 05/12 : la colonne « Facture » est masquee au pointage ; on la reaffiche comme l'utilisateur, par le menu
       d'en-tete de colonne (Colonnes > Facture) */
    const masquee = await p.evaluate((x) => !Ext.ComponentQuery.query(x)[0].grille.down('#ptColFacture').isVisible(), P);
    ok('Pointage : colonne « Facture » masquée par défaut (retour du 05/12)', masquee);
    const entete = await p.evaluate((x) => '#' + Ext.ComponentQuery.query(x)[0].grille.headerCt.getGridColumns().filter((k) => k.isVisible() && k.dataIndex === 'bon')[0].getId(), P);
    await p.hover(entete);
    await p.click(entete + ' .x-column-header-trigger');
    await p.locator('.x-menu-item').filter({ hasText: /^\s*(Colonnes|Columns)\s*$/ }).filter({ visible: true }).first().hover();
    await p.locator('.x-menu-item').filter({ hasText: /^\s*Facture\s*$/ }).filter({ visible: true }).first().click();
    await p.keyboard.press('Escape');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x)[0].grille.down('#ptColFacture').isVisible(), P, { timeout: 10000 }).catch(() => {});
    const lignes = await p.evaluate((x) => {
      const c = Ext.ComponentQuery.query(x)[0], v = c.grille.getView();
      return c.store.getRange().map((r, i) => { const n = v.getNode(i), a = n && n.querySelector('a.pt-facture');
        return { bon: r.get('bon'), part: r.get('part'), facture: a ? a.textContent : '', couleur: a ? getComputedStyle(a).color : '' }; });
    }, P);
    const ecran = lignes.map((l) => l.bon + '=' + l.part + '=' + l.facture).sort();
    ok('Rapprochement : n° de facture de chaque bon à l\'écran = base (FA1 sur X1, X2 ; rien sur X3, X4) ; même part', JSON.stringify(ecran) === JSON.stringify(attendu),
      JSON.stringify(ecran) + ' / ' + JSON.stringify(attendu));
    ok('N° de facture en bleu', lignes.filter((l) => l.facture).length === 2 && lignes.filter((l) => l.facture).every((l) => /rgb\(21, 101, 192\)/.test(l.couleur)), JSON.stringify(lignes.map((l) => l.couleur)));
    const vue = await p.evaluate((x) => {
      const c = Ext.ComponentQuery.query(x)[0], col = c.grille.down('#ptColFacture'), g = c.grille.getView().getEl().dom.getBoundingClientRect();
      if (!col) { return null; }
      const r = col.getEl().dom.getBoundingClientRect();
      return { gauche: r.left, droite: r.right, vueDroite: g.right, vueGauche: g.left };
    }, P);
    ok('Ergonomie 1280×600 : colonne « Facture » visible sans défiler', !!vue && vue.gauche >= vue.vueGauche && vue.droite <= vue.vueDroite, JSON.stringify(vue));

    const lien = async (bon) => {
      const sel = await p.evaluate((a) => { const c = Ext.ComponentQuery.query(a[0])[0], i = c.store.findExact('bon', a[1]), n = c.grille.getView().getNode(i);
        return n && n.querySelector('a.pt-facture') ? '#' + n.id + ' a.pt-facture' : null; }, [P, bon]);
      if (!sel) { return null; }
      await p.click(sel);
      return V.attendreMessage(p, 'facture', 10000);
    };
    /* 2. Non : on reste */
    let m = await lien(nums[0]);
    ok('Clic sur le n° de facture : « Voulez-vous ouvrir la facture ' + FA1 + ' ? »', new RegExp('Voulez-vous ouvrir la facture ' + FA1 + ' \\?').test(m || ''), m);
    if (m) { await V.repondre(p, 'no'); }
    await p.waitForTimeout(800);
    const reste = await p.evaluate((x) => ({ pointage: Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), factures: Ext.ComponentQuery.query('facturemanager').length }), P);
    ok('« Non » : on reste sur le pointage', reste.pointage && reste.factures === 0, JSON.stringify(reste));
    const i4 = await p.evaluate((a) => { const c = Ext.ComponentQuery.query(a[0])[0], i = c.store.findExact('bon', a[1]); return '#' + c.grille.getView().getNode(i).id + ' td:first-child'; }, [P, nums[3]]);
    await p.click(i4);
    await p.waitForFunction((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; return x.fiche && x.fiche.bon.bon === a[1]; }, [P, nums[3]], { timeout: 30000 }).catch(() => {});
    ok('Clic sur une ligne sans facture : sa fiche s\'ouvre comme avant', await p.evaluate((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; return !!x.fiche && x.fiche.bon.bon === a[1]; }, [P, nums[3]]));

    /* 3. Oui : menu Factures */
    m = await lien(nums[1]);
    if (m) { await V.repondre(p, 'yes'); } else { await V.ouvrirMenu(p, 'FACTURATION', 'Factures'); }
    await p.waitForFunction(() => Ext.ComponentQuery.query('facturemanager').some((g) => g.isVisible(true)), null, { timeout: 30000 }).catch(() => {});
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('facturemanager')[0]; return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(800);
    const fm = () => p.evaluate(() => {
      const g = Ext.ComponentQuery.query('facturemanager')[0];
      if (!g) { return null; }
      const v = g.getView();
      return { rech: Ext.getCmp('rechecherFacture').getValue(), debut: Ext.getCmp('datedebut').getSubmitValue(),
        lignes: g.getStore().getRange().map((r, i) => ({ code: r.get('str_CODE_FACTURE'),
          cible: !!v.getNode(i) && v.getNode(i).className.indexOf('fm-cible') >= 0 })) };
    });
    let f = await fm();
    /* dates vides : le serveur prend le mois precedent jusqu'a aujourd'hui */
    const debutDefaut = q('SELECT CURDATE() - INTERVAL 2 MONTH');
    const dateFa1 = q("SELECT DATE(dt_CREATED) FROM t_facture WHERE lg_FACTURE_ID = '" + fa1 + "'");
    ok('« Oui » : menu Factures ouvert, ' + FA1 + ' cherchée par son numéro', !!f && f.rech === FA1 && f.lignes.some((l) => l.code === FA1), JSON.stringify(f));
    ok(FA1 + ' mise en évidence, bien que datée hors de la période affichée (' + dateFa1 + ' < ' + ((f && f.debut) || debutDefaut) + ')',
      !!f && f.lignes.some((l) => l.code === FA1 && l.cible) && dateFa1 < (f.debut || debutDefaut), JSON.stringify(f));

    /* 4. recherche par numero tapee a la main */
    const chercher = async (texte) => {
      await p.click('#rechecherFacture-inputEl', { clickCount: 3 });
      await p.keyboard.press('Control+A');
      await p.keyboard.type(texte, { delay: 15 });
      const rep = p.waitForResponse((r) => r.url().includes('facture-tiers-payant/list'), { timeout: 60000 });
      await p.keyboard.press('Enter');
      await rep;
      await p.waitForTimeout(600);
      return fm();
    };
    await chercher('');
    f = await chercher(FA1);
    ok('Numéro ' + FA1 + ' tapé + Entrée : trouvée hors de la période', f.lignes.some((l) => l.code === FA1), JSON.stringify(f));
    f = await chercher(nomA);
    ok('Nom de l\'organisme tapé : la période s\'applique toujours (' + FA1 + ' absente)', !f.lignes.some((l) => l.code === FA1), JSON.stringify(f));
    await V.saisirPeriode(p, '#datefin', q("SELECT DATE_FORMAT(CURDATE() - INTERVAL 120 DAY, '%d/%m/%Y')"), q("SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')"));
    f = await chercher(nomA);
    ok('Période élargie à 120 jours, nom de l\'organisme : ' + FA1 + ' présente', f.lignes.some((l) => l.code === FA1), JSON.stringify(f));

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
