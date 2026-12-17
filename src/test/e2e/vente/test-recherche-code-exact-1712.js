/* 17/12/2026 : dans la vente, le code exact d'une boite tape puis Entree doit vendre la boite, pas son detail.
 *
 * Defaut : la recherche triait par nom seulement. Quand le nom du detail se trie avant celui de la boite (double espace,
 * nom raccourci : « TROCART G25 P/100  ORANGE DET » avant « TROCART G25 P/100 ORANGE »), taper le CIP de la boite
 * (5512809) proposait d'abord le detail (5512809D) ; Entree vendait le detail, au prix du detail (ou demandait un
 * deconditionnement s'il manquait de stock). Attendu : le produit dont le code est exactement celui tape passe en tete,
 * le reste garde l'ordre alphabetique.
 *
 * Jeu d'essai : un couple boite / detail de la base dont le detail se trie avant la boite (constat non jouable s'il n'y
 * en a pas) ; stocks des deux forces a 50 le temps du test, puis remis. Parcours reel : nouvelle vente (comptant), CIP
 * tape dans le champ produit, Entree. Rapprochement : premiere ligne de la recherche = produit ajoute a l'ecran = ligne
 * en base. Bilan : la vente porte exactement la boite et le detail, une fois chacun. Tout est retire a la fin.
 * Lancement seul : node src/test/e2e/vente/test-recherche-code-exact-1712.js
 */
const C = require('../ligne-comptant/commun');
const { A, ok, q, exec } = C;

(async () => {
  const couple = q("SELECT CONCAT_WS('|', p.lg_FAMILLE_ID, p.int_CIP, c.lg_FAMILLE_ID, c.int_CIP) FROM t_famille p"
    + " JOIN t_famille c ON c.lg_FAMILLE_PARENT_ID = p.lg_FAMILLE_ID AND c.int_CIP LIKE CONCAT(p.int_CIP, '_%') AND c.str_STATUT = 'enable' AND c.str_NAME < p.str_NAME"
    + " JOIN t_famille_stock sp ON sp.lg_FAMILLE_ID = p.lg_FAMILLE_ID AND sp.lg_EMPLACEMENT_ID = '1'"
    + " JOIN t_famille_stock sc ON sc.lg_FAMILLE_ID = c.lg_FAMILLE_ID AND sc.lg_EMPLACEMENT_ID = '1'"
    + " WHERE p.str_STATUT = 'enable' AND p.int_PRICE > 0 AND c.int_PRICE > 0 AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = p.int_CIP) = 1"
    + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = c.int_CIP) = 1"
    + " AND EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = p.lg_FAMILLE_ID)"
    + " AND EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = c.lg_FAMILLE_ID)"
    + " AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID IN (p.lg_FAMILLE_ID, c.lg_FAMILLE_ID))"
    + " ORDER BY p.int_CIP LIMIT 1");
  if (!couple) {
    ok('Précondition : un couple boîte / détail dont le détail se trie avant la boîte', false, 'aucun dans cette base (constat non jouable)');
    process.exit(A.bilan() ? 1 : 0);
  }
  const [BOITE, CIP_B, DETAIL, CIP_D] = couple.split('|');
  ok('Précondition : un couple boîte / détail dont le détail se trie avant la boîte', true, CIP_B + ' / ' + CIP_D);
  const STOCKS_AVANT = {};
  for (const id of [BOITE, DETAIL]) {
    const avant = q("SELECT CONCAT(IFNULL(int_NUMBER_AVAILABLE, 'NULL'), '|', IFNULL(int_NUMBER, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'").split('|');
    STOCKS_AVANT[id] = avant.join('|');
    A.etat.restaurations.push("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + avant[0] + ", int_NUMBER = " + avant[1] + " WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
    exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 50, int_NUMBER = 50 WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
  }
  A.ouvrirCaisse();
  const sess = await C.connecterEtOuvrirVente();
  const { p } = sess;
  try {
    const chercher = (texte) => p.evaluate(async (t) => ((await (await fetch('../api/v1/vente/search?kits=true&page=1&start=0&limit=15&query=' + encodeURIComponent(t))).json()).data || [])
      .map((x) => ({ id: x.lgFAMILLEID, cip: x.intCIP, nom: x.strNAME })), texte);

    /* la recherche */
    const rb = await chercher(CIP_B);
    ok('Recherche du code de la boîte : la boîte en tête, puis son détail', rb.length >= 2 && rb[0].id === BOITE && rb.some((x) => x.id === DETAIL), JSON.stringify(rb.slice(0, 4)));
    const rd = await chercher(CIP_D);
    ok('Recherche du code du détail : le détail en tête', rd.length >= 1 && rd[0].id === DETAIL, JSON.stringify(rd.slice(0, 3)));
    /* sans code exact, l'ordre reste alphabetique (le meme que la base) */
    const partiel = CIP_B.slice(0, -1);
    const rp = await chercher(partiel);
    const ordreBase = rp.length ? q("SELECT GROUP_CONCAT(lg_FAMILLE_ID ORDER BY str_NAME, lg_FAMILLE_ID SEPARATOR ',') FROM t_famille WHERE lg_FAMILLE_ID IN ("
      + rp.map((x) => "'" + x.id + "'").join(',') + ")") : '';
    const exactDansPartiel = rp.some((x) => x.cip === partiel);
    ok('Recherche d\'un début de code (' + partiel + ') : ordre alphabétique inchangé', rp.length > 0 && (exactDansPartiel || rp.map((x) => x.id).join(',') === ordreBase),
      JSON.stringify(rp.map((x) => x.nom).slice(0, 6)));

    /* la douchette (findone, qui ne garde qu'un produit) sur 40 codes tires d'une graine fixe : le produit rendu porte
       toujours exactement le code tape (CIP, EAN ou code grossiste), jamais un autre dont le code commence pareil */
    const codes = q("SELECT GROUP_CONCAT(int_CIP ORDER BY MD5(CONCAT(lg_FAMILLE_ID, '-1712')) SEPARATOR ',') FROM (SELECT f.lg_FAMILLE_ID, f.int_CIP FROM t_famille f"
      + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
      + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9A-Za-z]{4,}$' AND EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID)"
      + " ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, '-1712')) LIMIT 40) x").split(',').filter(Boolean);
    const ecarts = [];
    for (const c of codes) {
      const r = await p.evaluate(async (c) => (await (await fetch('../api/v1/vente/findone/' + encodeURIComponent(c))).json()), c);
      const id = r && r.data ? r.data.lgFAMILLEID : '';
      const exact = id && q("SELECT COUNT(*) FROM t_famille f WHERE f.lg_FAMILLE_ID = '" + id + "' AND ('" + c + "' IN (f.int_CIP, IFNULL(f.int_EAN13, ''), IFNULL(f.code_ean_fabriquant, ''))"
        + " OR EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_CODE_ARTICLE = '" + c + "'))") === '1';
      if (!exact) { ecarts.push(c + '->' + (r && r.data ? r.data.intCIP : 'rien')); }
    }
    ok('Douchette sur 40 codes tirés au hasard (graine fixe) : toujours le produit au code exact', codes.length === 40 && ecarts.length === 0, codes.length + ' codes ; écarts : ' + ecarts.join(' '));

    /* l'ecran : code tape puis Entree, comme la caissiere (ou la douchette) */
    await C.taperArticle(p, CIP_B);
    const venteId = await C.venteCourante(p);
    C.noterVente(venteId);
    const lignesApres1 = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_QUANTITY) ORDER BY dt_CREATED SEPARATOR ','), '') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "'");
    const l1 = lignesApres1();
    const grille1 = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => r.get('intCIP')), C.GRILLE);
    ok('Écran : le code de la boîte tapé puis Entrée vend la boîte (grille et base)', l1 === BOITE + 'x1' && grille1.length === 1 && grille1[0] === CIP_B, l1 + ' / ' + JSON.stringify(grille1));
    await C.taperArticle(p, CIP_D);
    const l2 = lignesApres1();
    const grille2 = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => r.get('intCIP')).sort(), C.GRILLE);
    ok('Écran : le code du détail tapé puis Entrée vend le détail', l2 === BOITE + 'x1,' + DETAIL + 'x1' && JSON.stringify(grille2) === JSON.stringify([CIP_B, CIP_D].sort()), l2 + ' / ' + JSON.stringify(grille2));
    ok('Bilan : la vente porte exactement deux lignes (boîte, détail), une fois chacune', q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "'") === '2', l2);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, JSON.stringify(sess.erreurs.slice(0, 2)));
  } catch (e) {
    ok('Parcours sans exception', false, String(e && e.stack).slice(0, 600));
  } finally {
    await sess.b.close().catch(() => {});
    A.nettoyer();
    const stocksApres = [BOITE, DETAIL].map((id) => q("SELECT CONCAT(IFNULL(int_NUMBER_AVAILABLE, 'NULL'), '|', IFNULL(int_NUMBER, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'"));
    ok('Nettoyage : stocks de la boîte et du détail remis', stocksApres[0] === STOCKS_AVANT[BOITE] && stocksApres[1] === STOCKS_AVANT[DETAIL], JSON.stringify(STOCKS_AVANT) + ' -> ' + stocksApres.join(' / '));
    process.exit(A.bilan() ? 1 : 0);
  }
})();
