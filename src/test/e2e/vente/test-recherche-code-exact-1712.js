/* 17/12/2026 : dans la vente, un code tape (ou scanne) puis Entree doit vendre le bon produit, jamais un autre.
 *
 * Defauts (base reelle laborex_v1_db) :
 *  - le CIP d'une boite (5512805) vendait son detail (5512805D) quand le nom du detail se trie avant ;
 *  - une boite et son detail portant le meme EAN : le scan vendait le premier par ordre alphabetique, souvent le detail ;
 *  - le CIP d'un produit (3260799, ALDACTONE 75MG) vendait un autre produit dont le CODE GROSSISTE est ce CIP
 *    (ALDACTONE 50MG) ;
 *  - deux produits differents portant le meme code : l'un des deux etait vendu sans rien demander.
 * Regle attendue (douchette « findone ») : codes imprimes exacts (CIP, EAN, EAN fabricant) d'abord, puis codes de
 * reference exacts (code grossiste, PSCODE) ; une boite l'emporte sur son propre detail ; plusieurs produits
 * differents : aucun ajout, la liste s'ouvre pour choisir ; sans code exact : inchange (debut de code).
 *
 * Chaque cas est tire des donnees de la base (constat non jouable s'il n'y en a pas). Stocks des produits vendus forces
 * a 50 le temps du test puis remis. Parcours reel : nouvelle vente au comptant, code tape dans le champ produit, Entree.
 * Rapprochement : produit attendu = ligne de la grille = ligne en base. Bilan : la vente porte exactement les lignes
 * attendues, une fois chacune. Tout est retire a la fin (try/finally des la premiere ecriture).
 * Lancement seul : node src/test/e2e/vente/test-recherche-code-exact-1712.js
 */
const C = require('../ligne-comptant/commun');
const { A, ok, exec } = C;
const q = (x) => C.q(x).replace(/\r/g, '');

/* filtres communs : produit actif, vendable a l'emplacement 1, avec un grossiste, sans promotion */
const VENDABLE = (x) => x + ".str_STATUT = 'enable' AND " + x + ".int_PRICE > 0"
  + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = " + x + ".lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')"
  + " AND EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = " + x + ".lg_FAMILLE_ID)"
  + " AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = " + x + ".lg_FAMILLE_ID)";
/* familles actives de l'emplacement 1 portant exactement `c` comme code imprime */
const IMPRIMES = (c) => "SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable'"
  + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')"
  + " AND '" + c + "' IN (f.int_CIP, IFNULL(f.int_EAN13, ''), IFNULL(f.code_ean_fabriquant, ''))";

/* produit attendu de la douchette pour un code imprime : unique apres preference de la boite, sinon « ambigu » */
function attenduImprime(c) {
  const ids = q("SELECT IFNULL(GROUP_CONCAT(x.lg_FAMILLE_ID ORDER BY x.lg_FAMILLE_ID), '') FROM t_famille x WHERE x.lg_FAMILLE_ID IN (" + IMPRIMES(c) + ")"
    + " AND (x.lg_FAMILLE_PARENT_ID IS NULL OR x.lg_FAMILLE_PARENT_ID = x.lg_FAMILLE_ID OR x.lg_FAMILLE_PARENT_ID NOT IN (" + IMPRIMES(c) + "))").split(',').filter(Boolean);
  return ids.length === 1 ? ids[0] : ids.length > 1 ? 'ambigu' : 'aucun';
}

function forcerStock(id) {
  const avant = q("SELECT CONCAT(IFNULL(int_NUMBER_AVAILABLE, 'NULL'), '|', IFNULL(int_NUMBER, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
  A.etat.restaurations.push("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + avant.split('|')[0] + ", int_NUMBER = " + avant.split('|')[1] + " WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
  exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 50, int_NUMBER = 50 WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
  return avant;
}

(async () => {
  /* cas 1 : boite / detail (CIP du detail = CIP de la boite + suffixe), nom du detail trie avant */
  const c1 = q("SELECT CONCAT_WS('|', p.lg_FAMILLE_ID, p.int_CIP, c.lg_FAMILLE_ID, c.int_CIP) FROM t_famille p"
    + " JOIN t_famille c ON c.lg_FAMILLE_PARENT_ID = p.lg_FAMILLE_ID AND c.int_CIP LIKE CONCAT(p.int_CIP, '_%') AND c.str_NAME < p.str_NAME"
    + " WHERE " + VENDABLE('p') + " AND " + VENDABLE('c') + " ORDER BY p.int_CIP LIMIT 20").split('\n').filter(Boolean)
    .map((l) => l.split('|')).find(([b, cb, d, cd]) => attenduImprime(cb) === b && attenduImprime(cd) === d);
  /* cas 2 : boite et son detail portant le meme EAN, nom du detail trie avant */
  const c2 = q("SELECT CONCAT_WS('|', p.lg_FAMILLE_ID, p.int_EAN13) FROM t_famille p JOIN t_famille c ON c.lg_FAMILLE_PARENT_ID = p.lg_FAMILLE_ID AND c.int_EAN13 = p.int_EAN13 AND c.str_NAME < p.str_NAME"
    + " WHERE " + VENDABLE('p') + " AND " + VENDABLE('c') + " AND IFNULL(p.int_EAN13, '') NOT IN ('', '0') AND p.int_EAN13 REGEXP '^[0-9A-Za-z]+$' ORDER BY p.int_EAN13 LIMIT 20").split('\n').filter(Boolean)
    .map((l) => l.split('|')).find(([b, e]) => attenduImprime(e) === b);
  /* cas 3 : CIP d'un produit = code grossiste d'un autre (ALDACTONE) */
  const c3 = q("SELECT CONCAT_WS('|', a.lg_FAMILLE_ID, a.int_CIP, b.lg_FAMILLE_ID) FROM t_famille a JOIN t_famille_grossiste g ON g.str_CODE_ARTICLE = a.int_CIP AND g.lg_FAMILLE_ID <> a.lg_FAMILLE_ID"
    + " JOIN t_famille b ON b.lg_FAMILLE_ID = g.lg_FAMILLE_ID AND b.str_STATUT = 'enable' AND b.str_NAME < a.str_NAME"
    + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = b.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')"
    + " WHERE " + VENDABLE('a') + " AND a.int_CIP REGEXP '^[0-9A-Za-z]+$' ORDER BY a.int_CIP LIMIT 20").split('\n').filter(Boolean)
    .map((l) => l.split('|')).find(([a, c]) => attenduImprime(c) === a);
  /* cas 4 : code imprime porte par deux produits differents (ni boite / detail) */
  const c4 = q("SELECT c FROM (SELECT f.lg_FAMILLE_ID id, f.int_CIP c FROM t_famille f WHERE f.str_STATUT = 'enable' UNION SELECT f.lg_FAMILLE_ID, f.int_EAN13 FROM t_famille f WHERE f.str_STATUT = 'enable'"
    + " UNION SELECT f.lg_FAMILLE_ID, f.code_ean_fabriquant FROM t_famille f WHERE f.str_STATUT = 'enable') z WHERE c REGEXP '^[0-9A-Za-z]{6,}$'"
    + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = z.id AND s.lg_EMPLACEMENT_ID = '1')"
    + " GROUP BY c HAVING COUNT(DISTINCT id) > 1 ORDER BY c LIMIT 60").split('\n').filter(Boolean)
    .find((e) => attenduImprime(e) === 'ambigu');
  const presents = { 'boîte / détail par CIP': c1, 'boîte / détail au même EAN': c2, 'CIP = code grossiste d\'un autre produit': c3, 'code porté par deux produits différents': c4 };
  for (const [n, v] of Object.entries(presents)) {
    ok('Précondition : cas « ' + n + ' » trouvé dans la base', !!v, v ? JSON.stringify(v) : 'aucun (constat non jouable)');
  }

  let sess = null;
  try {
    const vendus = [];
    if (c1) { forcerStock(c1[0]); forcerStock(c1[2]); }
    if (c2) { forcerStock(c2[0]); }
    if (c3) { forcerStock(c3[0]); }
    A.ouvrirCaisse();
    sess = await C.connecterEtOuvrirVente();
    const { p } = sess;
    const chercher = (texte) => p.evaluate(async (t) => ((await (await fetch('../api/v1/vente/search?kits=true&page=1&start=0&limit=15&query=' + encodeURIComponent(t))).json()).data || [])
      .map((x) => ({ id: x.lgFAMILLEID, cip: x.intCIP, nom: x.strNAME })), texte);
    const findone = (c) => p.evaluate(async (cc) => (await (await fetch('../api/v1/vente/findone/' + encodeURIComponent(cc))).json()), c);
    const lignes = (v) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_QUANTITY) ORDER BY dt_CREATED, lg_FAMILLE_ID SEPARATOR ','), '') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
    const grille = () => p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => r.get('lgFAMILLEID')), C.GRILLE);

    if (c1) { try {
      const [BOITE, CIP_B, DETAIL, CIP_D] = c1;
      const rb = await chercher(CIP_B);
      ok('Liste, code de la boîte : la boîte en tête', rb.length >= 2 && rb[0].id === BOITE && rb.some((x) => x.id === DETAIL), JSON.stringify(rb.slice(0, 3)));
      const partiel = CIP_B.slice(0, -1);
      const rp = await chercher(partiel);
      const exactsP = q("SELECT COUNT(*) FROM (" + IMPRIMES(partiel) + ") x");
      const ordreBase = rp.length ? q("SELECT GROUP_CONCAT(lg_FAMILLE_ID ORDER BY str_NAME, lg_FAMILLE_ID SEPARATOR ',') FROM t_famille WHERE lg_FAMILLE_ID IN (" + rp.map((x) => "'" + x.id + "'").join(',') + ")") : '';
      ok('Liste, début de code (' + partiel + ') sans code exact : ordre alphabétique inchangé', rp.length > 0 && (exactsP !== '0' || rp.map((x) => x.id).join(',') === ordreBase), JSON.stringify(rp.map((x) => x.nom).slice(0, 5)));
      await C.taperArticle(p, CIP_B);
      const v = await C.venteCourante(p); C.noterVente(v);
      vendus.push(BOITE);
      ok('Écran : CIP de la boîte tapé puis Entrée → la boîte (grille et base)', lignes(v) === BOITE + 'x1' && JSON.stringify(await grille()) === JSON.stringify([BOITE]), lignes(v));
      await C.taperArticle(p, CIP_D);
      vendus.push(DETAIL);
      ok('Écran : CIP du détail tapé puis Entrée → le détail', lignes(v) === BOITE + 'x1,' + DETAIL + 'x1', lignes(v));
    } catch (e) { ok('Cas boîte / détail par CIP sans exception', false, String(e.message).slice(0, 200)); } }
    if (c2) { try {
      const [BOITE2, EAN] = c2;
      const r = await findone(EAN);
      ok('Douchette, EAN commun à une boîte et son détail : la boîte', r.success === true && r.data.lgFAMILLEID === BOITE2, JSON.stringify(r).slice(0, 200));
      const n0 = (await grille()).length;
      await C.taperArticle(p, EAN);
      const v = await C.venteCourante(p); C.noterVente(v);
      vendus.push(BOITE2);
      const g = await grille();
      ok('Écran : EAN commun tapé puis Entrée → la boîte, une ligne de plus', g.length === n0 + 1 && g.includes(BOITE2) && lignes(v).includes(BOITE2 + 'x1'), lignes(v));
    } catch (e) { ok('Cas EAN commun sans exception', false, String(e.message).slice(0, 200)); await C.nouvelleVente(p).catch(() => {}); } }
    if (c3) { try {
      const [A_ID, CIP_A, B_ID] = c3;
      const r = await findone(CIP_A);
      ok('Douchette, CIP qui est aussi le code grossiste d\'un autre produit : le produit du CIP', r.success === true && r.data.lgFAMILLEID === A_ID && r.data.lgFAMILLEID !== B_ID, JSON.stringify(r).slice(0, 200));
      const n0 = (await grille()).length;
      await C.taperArticle(p, CIP_A);
      const v = await C.venteCourante(p); C.noterVente(v);
      vendus.push(A_ID);
      const g = await grille();
      ok('Écran : ce CIP tapé puis Entrée → le produit du CIP, pas l\'autre', g.length === n0 + 1 && g.includes(A_ID) && !g.includes(B_ID) && !lignes(v).includes(B_ID), lignes(v));
    } catch (e) { ok('Cas CIP = code grossiste sans exception', false, String(e.message).slice(0, 200)); await C.nouvelleVente(p).catch(() => {}); } }
    if (c4) { try {
      const r = await findone(c4);
      ok('Douchette, code porté par deux produits différents : rien de choisi, « ambigu »', r.success === false && r.ambigu === true && r.nombre >= 2, JSON.stringify(r));
      const v0 = await C.venteCourante(p);
      const avant = v0 ? lignes(v0) : '';
      const n0 = (await grille()).length;
      /* frappe + Entree (le chemin de la douchette) : aucune ligne ajoutee, la liste s'ouvre avec les produits */
      await C.vues.cliquer(p, C.CHAMP_PRODUIT);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(c4, { delay: 15 });
      await p.keyboard.press('Enter');
      await p.waitForFunction((ch) => { const c = Ext.ComponentQuery.query(ch)[0];
        return c && c.isExpanded && c.getStore().getCount() >= 2; }, C.CHAMP_PRODUIT, { timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(1500);
      const etat = await p.evaluate((ch) => { const c = Ext.ComponentQuery.query(ch)[0];
        return c ? { ouvert: !!c.isExpanded, n: c.getStore().getCount() } : null; }, C.CHAMP_PRODUIT);
      const v = await C.venteCourante(p);
      ok('Écran : ce code tapé puis Entrée → aucune ligne ajoutée, la liste s\'ouvre pour choisir', (await grille()).length === n0 && (v ? lignes(v) : '') === avant && etat && etat.ouvert && etat.n >= 2,
        JSON.stringify(etat) + ' ' + (v ? lignes(v) : ''));
      await p.keyboard.press('Escape');
    } catch (e) { ok('Cas code ambigu sans exception', false, String(e.message).slice(0, 200)); } }

    /* 40 codes imprimes tires d'une graine fixe : la douchette rend exactement le produit attendu par la regle */
    const codes = q("SELECT GROUP_CONCAT(c ORDER BY o SEPARATOR ',') FROM (SELECT f.int_CIP c, MD5(CONCAT(f.lg_FAMILLE_ID, '-1712')) o FROM t_famille f"
      + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9A-Za-z]{4,}$' AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')"
      + " ORDER BY o LIMIT 40) x").split(',').filter(Boolean);
    const ecarts = [];
    for (const c of codes) {
      const att = attenduImprime(c);
      const r = await findone(c);
      const obtenu = r.success ? r.data.lgFAMILLEID : r.ambigu ? 'ambigu' : 'aucun';
      if (obtenu !== att) { ecarts.push(c + ' attendu ' + att + ' obtenu ' + obtenu); }
    }
    ok('Douchette sur 40 CIP tirés au hasard (graine fixe) : exactement le produit attendu par la règle', codes.length === 40 && ecarts.length === 0, codes.length + ' codes ; écarts : ' + ecarts.join(' | '));

    const v = await C.venteCourante(p);
    const nb = v ? q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "'") : '0';
    const distincts = new Set(vendus).size;
    ok('Bilan : la vente porte exactement les ' + distincts + ' produits attendus, une fois chacun', Number(nb) === distincts
      && vendus.every((id) => q("SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + v + "' AND lg_FAMILLE_ID = '" + id + "' AND int_QUANTITY = 1") === '1'), v ? lignes(v) : '');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, JSON.stringify(sess.erreurs.slice(0, 2)));
  } catch (e) {
    ok('Parcours sans exception', false, String(e && e.stack).slice(0, 600));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    const aRemettre = A.etat.restaurations.slice();
    A.nettoyer();
    const restes = aRemettre.filter((u) => { const m = u.match(/int_NUMBER_AVAILABLE = (\S+), int_NUMBER = (\S+) WHERE lg_FAMILLE_ID = '([^']+)'/);
      return q("SELECT CONCAT(IFNULL(int_NUMBER_AVAILABLE, 'NULL'), '|', IFNULL(int_NUMBER, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + m[3] + "' AND lg_EMPLACEMENT_ID = '1'") !== m[1] + '|' + m[2]; });
    ok('Nettoyage : stocks des produits vendus remis', restes.length === 0, restes.join(' ; '));
    process.exit(A.bilan() ? 1 : 0);
  }
})();
