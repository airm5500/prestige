/* VALIDATEUR DE PRODUCTION : SUIVI DU STOCK DES KITS, par les vrais ecrans.
 *
 * Jeu d'essai : deux produits P0 (stock 17) et P1 (stock 20) ; kit ZZK… = P0 × 2 + P1 × 3 cree par l'API du menu
 * « Kits » (session de l'ecran). Disponibles attendus = min(stock composant / quantite) : min(17/2, 20/3) = 6.
 *  1. Menu « Kits » : recherche du code, colonne « Disponibles » de la liste et fiche du kit (« Disponibles : n »)
 *     = calcul = 6 ; « Vendus » 0.
 *  2. Ecran de vente : code du kit tape + Entree, deux fois (2 kits), cloture au comptant a l'ecran.
 *     BILAN : P0 17 → 13 (−2 × 2), P1 20 → 14 (−3 × 2) ; un mouvement de vente (02) par composant, quantite et
 *     avant / apres justes, rien d'autre sur ces produits ; kit_vente VENDU × 2.
 *     RAPPROCHEMENT : liste et fiche du kit = min(13/2, 14/3) = 4 ; « Vendus » 2.
 *  3. Annulation par « Ventes terminées » (icone, motif, confirmation) : tout est rendu (P0 17, P1 20), un mouvement
 *     d'annulation (03) par composant (13 → 17, 14 → 20) ; kit_vente ANNULE ; liste et fiche : 6 disponibles,
 *     0 vendu.
 * Base de travail seulement ; tout est retire a la fin (kits ZZK…, ventes, stocks, parametres, droits).
 * Lancement seul : node src/test/e2e/validateur/test-stock-kit.js
 */
const K = require('../kit/commun-kit');
const { L, A, q, exec, vues } = K;
const V = require('../kit/vente-kit');

/* compte des lignes PASS / FAIL (celles des aides comprises, nettoyage inclus) */
let nPass = 0, nFail = 0;
const logOrigine = console.log;
console.log = function () { const t = String(arguments[0] || ''); if (/^PASS  /.test(t)) { nPass++; } else if (/^FAIL  /.test(t)) { nFail++; } return logOrigine.apply(console, arguments); };
const ok = (n, c, d) => A.ok(n, c, d);

/* mouvements de stock d'une vente, par composant : produit/type/quantite/avant/apres */
const mvtsVente = (v) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', h.lg_FAMILLE_ID, h.typeMvt, h.qteMvt, h.qteDebut, h.qteFinale) ORDER BY h.lg_FAMILLE_ID SEPARATOR ' ; '), 'aucun') FROM hmvtproduit h`
  + ` WHERE h.lg_PREENREGISTREMENT_DETAIL_ID IN (SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${v}')`);
const mvtsProduits = (ids, depuis) => Number(q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${ids.map((x) => `'${x}'`).join(',')}) AND createdAt >= '${depuis}'`));
const kitVente = (v) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', nombre, statut) SEPARATOR ' ; '), 'aucun') FROM kit_vente WHERE lg_PREENREGISTREMENT_ID = '${v}'`);

(async () => {
  let sess = null;
  try {
    K.nettoyerKits();
    K.accorderDroits(['P_SM_KITS', 'P_KIT_GERER', 'P_BT_ANNULER_VENTE']);
    K.parametreKit(1);
    A.parametre('FORCER_STOCK_VENTE', '0');
    A.parametre('KEY_LIGNE_COMPTANT_VO', '0');
    const P = [L.produitSimple(73), L.produitSimple(74)];
    /* aucune suggestion de commande declenchee par le test (reglage remis par A.nettoyer) */
    for (const x of P) {
      const s = q(`SELECT IFNULL(bool_SUGGERABLE, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`);
      A.etat.restaurations.push(`UPDATE t_famille SET bool_SUGGERABLE = ${s} WHERE lg_FAMILLE_ID = '${x.id}'`);
      exec(`UPDATE t_famille SET bool_SUGGERABLE = 0 WHERE lg_FAMILLE_ID = '${x.id}'`);
    }
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 17, int_NUMBER = 17 WHERE lg_FAMILLE_ID = '${P[0].id}' AND lg_EMPLACEMENT_ID = '1'`);
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 20, int_NUMBER = 20 WHERE lg_FAMILLE_ID = '${P[1].id}' AND lg_EMPLACEMENT_ID = '1'`);
    A.ouvrirCaisse();
    const suf = Date.now().toString().slice(-5);
    const CODE = K.PREFIXE + 'S-' + suf;
    const stocks = () => P.map((x) => A.stock(x));
    const dispoCalcul = () => { const s = stocks(); return Math.min(Math.floor(s[0] / 2), Math.floor(s[1] / 3)); };

    sess = await L.connecterEtOuvrirVente();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1366, height: 768 });
    const c1 = await api('POST', '../api/v1/kits', { code: CODE, libelle: 'Kit stock ' + suf, composants: [{ produitId: P[0].id, quantite: 2 }, { produitId: P[1].id, quantite: 3 }] });
    ok('Préparation : kit P0 × 2 + P1 × 3 créé, stocks 17 et 20', c1.success === true && stocks().join('/') === '17/20', JSON.stringify(c1).slice(0, 150) + ' ' + stocks().join('/'));

    /* menu « Kits » : code tape dans la recherche, « Rechercher », ligne cliquee ; rend la liste (affichee) et la fiche */
    const ecranKits = async () => {
      await L.ouvrirEcran(p, 'kitsmanager');
      await L.visible(p, 'kitsmanager #kitRecherche');
      await vues.cliquer(p, 'kitsmanager #kitRecherche');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(CODE, { delay: 20 });
      await vues.cliquer(p, 'kitsmanager #kitChercher');
      await p.waitForFunction((c) => { const f = Ext.ComponentQuery.query('kitsmanager')[0]; return f && !f.kits.isLoading() && !!f.kits.findRecord('code', c, 0, false, true, true); }, CODE, { timeout: 30000 });
      await p.waitForTimeout(800);
      const liste = await p.evaluate((c) => { const f = Ext.ComponentQuery.query('kitsmanager')[0]; const g = f.down('#kitGrille'); const r = f.kits.findRecord('code', c, 0, false, true, true);
        const n = g.getView().getNode(r); const cols = g.headerCt.getGridColumns(); const cell = (di) => { const col = cols.filter((x) => x.dataIndex === di)[0]; return Number(g.getView().getCell(r, col).dom.innerText.replace(/[^\d-]/g, '')); };
        return { disponible: cell('disponible'), vendus: cell('vendus'), donnee: r.get('disponible'), noeud: n.id }; }, CODE);
      await p.locator('#' + liste.noeud).click();
      await p.waitForTimeout(1500);
      const etat = await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager')[0].down('#kitEtat').el.dom.innerText.replace(/\s+/g, ' '));
      const m = etat.match(/Disponibles\s*:\s*(-?\d+)/);
      return { liste, fiche: m ? Number(m[1]) : null, etat };
    };
    const controleEcran = async (nom, dispo, vendus) => {
      const e = await ecranKits();
      ok(`${nom} Menu « Kits » : « Disponibles » de la liste et de la fiche = calcul min(stock / quantité) = ${dispo}`,
        e.liste.disponible === dispo && e.liste.donnee === dispo && e.fiche === dispo && dispoCalcul() === dispo, JSON.stringify(e.liste) + ' ; fiche « ' + e.etat.slice(0, 120) + ' » ; stocks ' + stocks().join('/'));
      ok(`${nom} Menu « Kits » : « Vendus » = ${vendus}`, e.liste.vendus === vendus, e.liste.vendus);
    };

    /* 1. avant toute vente */
    await controleEcran('K1.', 6, 0);

    /* 2. vente de 2 kits : code tape deux fois, cloture a l'ecran */
    const debutVente = q('SELECT NOW() - INTERVAL 1 SECOND');
    await L.nouvelleVente(p);
    const r1 = await V.taperCode(p, CODE);
    const r2 = await V.taperCode(p, CODE);
    const v = await L.venteCourante(p);
    L.noterVente(v);
    const g = await V.grille(p);
    ok('K2. Code du kit tapé deux fois : deux lignes, QD 4 (P0) et 6 (P1)', r1.success && r2.success && g.length === 2 && V.ligneDe(g, P[0]).qd === 4 && V.ligneDe(g, P[1]).qd === 6,
      JSON.stringify(g.map((x) => x.produit.slice(-6) + ':' + x.qd)));
    const cl = await V.terminerComptant(p);
    ok('K3. Clôture au comptant à l\'écran acceptée', cl.success === true && L.vente(v).statut === 'is_Closed', JSON.stringify(cl).slice(0, 200));
    ok('K4. BILAN stock : P0 17 → 13 (−2 × 2), P1 20 → 14 (−3 × 2)', stocks().join('/') === '13/14', stocks().join('/'));
    const attendu = [`${P[0].id}/02/4/17/13`, `${P[1].id}/02/6/20/14`].sort().join(' ; ');
    ok('K5. Mouvements : une vente (02) par composant, quantité et avant / après justes', mvtsVente(v) === attendu, mvtsVente(v) + ' || attendu ' + attendu);
    ok('K6. Rien d\'autre sur ces produits (2 mouvements en tout)', mvtsProduits(P.map((x) => x.id), debutVente) === 2, mvtsProduits(P.map((x) => x.id), debutVente));
    ok('K7. kit_vente : VENDU × 2', kitVente(v) === '2/VENDU', kitVente(v));
    await controleEcran('K8.', 4, 2);

    /* 3. annulation par « Ventes terminées » */
    const debutAnnul = q('SELECT NOW() - INTERVAL 1 SECOND');
    const http = await L.annulerVente(p, L.vente(v).ref);
    const annul = q(`SELECT IFNULL(MAX(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '${v}'`);
    L.noterVente(annul);
    ok('K9. Annulation par « Ventes terminées » : vente annulée, une vente d\'annulation', http === 200 && !!annul && L.vente(v).annulee, http + ' ' + annul);
    ok('K10. BILAN annulation : tout est rendu (P0 17, P1 20)', stocks().join('/') === '17/20', stocks().join('/'));
    const mAnnul = annul ? mvtsVente(annul) : 'aucun';
    const lignesA = mAnnul.split(' ; ').map((l) => l.split('/'));
    const juste = (id, qte, avant) => lignesA.some((l) => l[0] === id && l[1] === '03' && Math.abs(Number(l[2])) === qte && Number(l[3]) === avant && Number(l[4]) === avant + qte);
    ok('K11. Mouvements : une annulation (03) par composant (P0 13 → 17, P1 14 → 20), rien d\'autre',
      lignesA.length === 2 && juste(P[0].id, 4, 13) && juste(P[1].id, 6, 14) && mvtsProduits(P.map((x) => x.id), debutAnnul) === 2, mAnnul + ' ; total ' + mvtsProduits(P.map((x) => x.id), debutAnnul));
    ok('K12. kit_vente : ANNULE', kitVente(v) === '2/ANNULE', kitVente(v));
    await controleEcran('K13.', 6, 0);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + (sess ? sess.erreurs.join(' | ') : ''));
  } finally {
    if (sess) {
      L.noterVente(await L.venteCourante(sess.p).catch(() => null));
      await sess.b.close();
    }
    K.nettoyerKits();
    A.nettoyer();
    logOrigine('\n' + nPass + '/' + (nPass + nFail) + (nFail ? ' ECHEC' : ' OK'));
    process.exit(nFail ? 1 : 0);
  }
})();
