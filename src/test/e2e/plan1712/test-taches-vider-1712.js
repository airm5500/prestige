/* PLAN DU 17/12, POINT 1 : TACHES EN ATTENTE, « VIDER LES TACHES » ET STOCK RESTANT DU DETAIL.
 *
 * Reponse de l'utilisateur (Q1) : « Vider » = marquer comme faites (la trace et le rapport restent).
 *
 * Parcours reel : menu « Tâches en attente », periode d'essai (janvier 2001, ou seules les taches du test existent),
 * etat « En attente » :
 *  - jeu varie : 2 boites ouvertes (DECONDITIONNEMENT) dont les produits detail ont des stocks differents, un prix
 *    modifie, une vente a stock nul (quantite 3), une tache deja faite, une tache sur vente annulee ;
 *  - rapprochement : colonne « Stock détail » = somme des stocks rayon des produits detail actifs de la boite, en base ;
 *    vide pour les autres types ; info-bulle = noms des produits detail ;
 *  - ergonomie a 1920 x 1080, 1366 x 768 et 1280 x 600 : « Vider les tâches » visible et non recouvert, colonne
 *    « Stock détail » visible, molette jusqu'a la derniere ligne ;
 *  - premier clic : le bouton demande « Confirmer : 4 tâches ? », rien n'est envoye ni modifie ; une tache affichee est
 *    faite par un collegue entre-temps ; second clic : les 3 autres passent FAITE (traitee par l'utilisateur, le
 *    prix modifie garde le prix de la fiche : report_prix = 0, fiche et mouvements de prix inchanges) ; le message dit
 *    « 3 tâches … (1 déjà traitée …) » ; la grille se vide, le bouton se grise ;
 *  - bilan : seules ces 3 taches changent ; la faite et celle de la vente annulee restent ; aucune autre tache de la
 *    base n'est touchee ; aucune fenetre surgissante.
 * Lancement seul : node src/test/e2e/plan1712/test-taches-vider-1712.js
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;

const MARQUE = 'ZZE2E-VID-';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const nettoyer = () => exec(`DELETE FROM t_tache_interne_signal WHERE tache_id LIKE '${MARQUE}%'; DELETE FROM t_tache_interne WHERE id LIKE '${MARQUE}%'`);
const etat = () => lignes(q(`SELECT CONCAT_WS('|', id, statut, IFNULL(traitee_par, ''), IFNULL(report_prix, 'null'), traitee_le IS NOT NULL) FROM t_tache_interne WHERE id LIKE '${MARQUE}%' ORDER BY id`));
/* empreinte des autres taches de la base (le test ne doit pas les toucher) */
const autres = () => q(`SELECT CONCAT(COUNT(*), ':', IFNULL(SUM(CRC32(CONCAT_WS('|', id, statut, IFNULL(traitee_par, ''), IFNULL(traitee_le, '')))), 0)) FROM t_tache_interne WHERE id NOT LIKE '${MARQUE}%'`);
/* stock attendu du detail d'une boite : somme des stocks rayon de ses produits detail actifs */
const stockDetail = (boite) => q(`SELECT IFNULL(SUM(s.int_NUMBER_AVAILABLE), 0) FROM t_famille d LEFT JOIN t_famille_stock s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
  WHERE d.lg_FAMILLE_PARENT_ID = '${boite}' AND d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable'`);
const nomsDetail = (boite) => q(`SELECT GROUP_CONCAT(str_NAME ORDER BY str_NAME SEPARATOR ', ') FROM t_famille WHERE lg_FAMILLE_PARENT_ID = '${boite}' AND bool_DECONDITIONNE = 1 AND str_STATUT = 'enable'`);

(async () => {
  const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_TACHES_INTERNES');
  let sess, moi, AUTRES0, venteMarquee = null;
  try {
    nettoyer();
    droit.remettre();
    droit.accorder();
    AUTRES0 = autres();
    const ventes = lignes(q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND IFNULL(b_IS_CANCEL, 0) = 0 ORDER BY dt_UPDATED DESC LIMIT 3"));
    let annulee = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND b_IS_CANCEL = 1 ORDER BY dt_UPDATED DESC LIMIT 1").trim();
    if (!annulee) {
      /* base sans vente annulee (providence) : une 4e vente close est marquee annulee le temps du test, remise a la fin */
      venteMarquee = lignes(q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND IFNULL(b_IS_CANCEL, 0) = 0 ORDER BY dt_UPDATED DESC LIMIT 3, 1"))[0] || null;
      if (venteMarquee) {
        exec(`UPDATE t_preenregistrement SET b_IS_CANCEL = 1 WHERE lg_PREENREGISTREMENT_ID = '${venteMarquee}'`);
        annulee = venteMarquee;
      }
    }
    /* deux boites ouvertes dont les stocks detail different */
    const boites = lignes(q(`SELECT b.lg_FAMILLE_ID FROM t_famille b JOIN t_famille d ON d.lg_FAMILLE_PARENT_ID = b.lg_FAMILLE_ID AND d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable'
      JOIN t_famille_stock s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE b.str_STATUT = 'enable'
      GROUP BY b.lg_FAMILLE_ID ORDER BY SUM(s.int_NUMBER_AVAILABLE) DESC LIMIT 40`)).filter((b, i, l) => i === 0 || stockDetail(b) !== stockDetail(l[0])).slice(0, 2);
    const simples = lignes(q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE_EXIST, 0) = 0 ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'vider-1712')) LIMIT 4"));
    moi = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`).trim();
    const autre = q(`SELECT lg_USER_ID FROM t_user WHERE str_STATUT = 'enable' AND lg_USER_ID NOT IN ('00', '${moi}') ORDER BY lg_USER_ID LIMIT 1`).trim();
    ok('Précondition : 3 ventes clôturées, une annulée, 2 boîtes ouvertes à stocks détail différents, 4 articles simples',
      ventes.length === 3 && !!annulee && boites.length === 2 && simples.length === 4 && stockDetail(boites[0]) !== stockDetail(boites[1]),
      boites.map(stockDetail).join(' / '));
    const PRIX_FICHE = q(`SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '${simples[0]}'`);
    const MVT0 = q(`SELECT COUNT(*) FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${simples[0]}'`);
    const jeu = [
      // [n, type, produit, vente, quantite, statut, jour (janvier 2001)]
      [1, 'DECONDITIONNEMENT', boites[0], ventes[0], 2, 'EN_ATTENTE', 3],
      [2, 'DECONDITIONNEMENT', boites[1], ventes[1], 1, 'EN_ATTENTE', 4],
      [3, 'PRIX_MODIFIE', simples[0], ventes[2], 1, 'EN_ATTENTE', 5],
      [4, 'VENTE_STOCK_NUL', simples[1], ventes[0], 3, 'EN_ATTENTE', 6],
      [5, 'VENTE_STOCK_NUL', simples[2], ventes[1], 1, 'FAITE', 7],
      [6, 'VENTE_STOCK_NUL', simples[3], annulee, 1, 'EN_ATTENTE', 8],
    ];
    jeu.forEach(([n, type, prod, vente, qte, statut, jour]) => exec("INSERT INTO t_tache_interne (id, type, reference, produit_id, cip, libelle, quantite, detail, ancien_prix, nouveau_prix, vente_id, vente_ref, auteur_id, cree_le, statut, traitee_par, traitee_le)"
      + ` SELECT '${MARQUE}${n}', '${type}', '${MARQUE}${n}', '${prod}', f.int_CIP, f.str_NAME, ${qte}, ${type === 'DECONDITIONNEMENT' ? "'détail d''essai (" + qte + " vendus)'" : 'NULL'},`
      + ` ${type === 'PRIX_MODIFIE' ? 'f.int_PRICE' : 'NULL'}, ${type === 'PRIX_MODIFIE' ? 'f.int_PRICE + 150' : 'NULL'}, '${vente}', '${MARQUE}${n}', '${autre}',`
      + ` '2001-01-${String(jour).padStart(2, '0')} 10:00:00', '${statut}', ${statut === 'FAITE' ? "'" + autre + "'" : 'NULL'}, ${statut === 'FAITE' ? "'2001-01-09 10:00:00'" : 'NULL'}`
      + ` FROM t_famille f WHERE f.lg_FAMILLE_ID = '${prod}'`));
    ok('Jeu d\'essai : 6 tâches posées en janvier 2001', q(`SELECT COUNT(*) FROM t_tache_interne WHERE id LIKE '${MARQUE}%'`) === '6');
    const ETAT0 = etat();

    sess = await A.connecter();
    const { p } = sess;
    const erreurs = sess.erreurs || [];
    let envois = 0;
    p.on('request', (r) => { if (/taches-internes\/vider/.test(r.url())) { envois++; } });
    const boites0 = [];
    await p.exposeFunction('e2eBoite', (t) => boites0.push(t));
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tâches en attente');
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('tachesinternes')[0]; return e && e.isVisible(true) && !e.down('#grille').getStore().isLoading(); }, null, { timeout: 30000 });
    await p.evaluate(() => { const s = Ext.MessageBox.show; Ext.MessageBox.show = function (c) { window.e2eBoite(String((c && (c.msg || c.title)) || '')); return s.apply(this, arguments); }; });
    await vues.saisirPeriode(p, 'tachesinternes #tAu', '01/01/2001', '31/01/2001');
    const rep0 = p.waitForResponse((r) => /api\/v1\/taches-internes\?/.test(r.url()), { timeout: 30000 });
    await vues.cliquer(p, 'tachesinternes #btnRechercher');
    await rep0;
    await p.waitForFunction(() => !Ext.ComponentQuery.query('tachesinternes')[0].down('#grille').getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(600);

    /* rapprochement : stock detail */
    const g = await p.evaluate(() => Ext.ComponentQuery.query('tachesinternes')[0].down('#grille').getStore().getRange()
      .map((r) => [r.get('id'), r.get('type'), r.get('stockDetail') === null ? '' : r.get('stockDetail'), r.get('nomsDetail') || ''].join('|')).sort());
    const attendu = [
      [MARQUE + '1', 'DECONDITIONNEMENT', stockDetail(boites[0]), nomsDetail(boites[0])],
      [MARQUE + '2', 'DECONDITIONNEMENT', stockDetail(boites[1]), nomsDetail(boites[1])],
      [MARQUE + '3', 'PRIX_MODIFIE', '', ''],
      [MARQUE + '4', 'VENTE_STOCK_NUL', '', ''],
    ].map((x) => x.join('|')).sort();
    ok('Rapprochement : grille = 4 tâches en attente ; stock détail des boîtes ouvertes = somme des détails en base, vide ailleurs', JSON.stringify(g) === JSON.stringify(attendu),
      JSON.stringify(g) + ' / ' + JSON.stringify(attendu));
    const qtip = await p.evaluate((m) => { const e = Ext.ComponentQuery.query('tachesinternes')[0], gr = e.down('#grille'), i = gr.getStore().findExact('id', m + '1');
      const col = gr.down('gridcolumn[dataIndex=stockDetail]'); const cell = gr.getView().getCell(i, col); return cell ? (cell.dom.getAttribute('data-qtip') || '') : null; }, MARQUE);
    ok('Info-bulle de la cellule : noms des produits détail', !!qtip && qtip.indexOf(nomsDetail(boites[0]).split(', ')[0].slice(0, 10).replace(/&/g, '&amp;')) >= 0, qtip);

    /* ergonomie */
    for (const [l, h] of [[1920, 1080], [1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(800);
      const e = await p.evaluate(() => { const ec = Ext.ComponentQuery.query('tachesinternes')[0], b = ec.down('#btnVider'), r = b.getEl().dom.getBoundingClientRect();
        const d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); const col = ec.down('#grille').down('gridcolumn[dataIndex=stockDetail]');
        const rc = col.getEl().dom.getBoundingClientRect();
        return { bouton: r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && !!d && b.getEl().dom.contains(d), actif: !b.isDisabled(),
          colonne: col.isVisible() && rc.right <= window.innerWidth && rc.width > 30 }; });
      const box = await p.evaluate(() => { const v = Ext.ComponentQuery.query('tachesinternes')[0].down('#grille').getView().getEl().dom.getBoundingClientRect(); return { x: v.left + v.width / 2, y: v.top + Math.min(40, v.height / 2) }; });
      await p.mouse.move(box.x, box.y);
      for (let i = 0; i < 10; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(60); }
      const derniere = await p.evaluate(() => { const gr = Ext.ComponentQuery.query('tachesinternes')[0].down('#grille'), v = gr.getView(), n = gr.getStore().getCount();
        const node = v.getNode(n - 1); if (!node) { return false; } const r = node.getBoundingClientRect(), c = v.getEl().dom.getBoundingClientRect(); return r.bottom <= c.bottom + 1 && r.top >= c.top - 1; });
      ok(`${l}×${h} : « Vider les tâches » actif, visible et non recouvert ; colonne « Stock détail » visible ; molette jusqu'à la dernière ligne`, e.bouton && e.actif && e.colonne && derniere, JSON.stringify({ e, derniere }));
    }

    /* premier clic : confirmation dans le bouton, rien d'envoye */
    const id = await p.evaluate(() => Ext.ComponentQuery.query('tachesinternes')[0].down('#btnVider').getEl().dom.id);
    await p.click('#' + id);
    await p.waitForTimeout(700);
    const texte = await p.evaluate(() => Ext.ComponentQuery.query('tachesinternes')[0].down('#btnVider').getText());
    ok('Premier clic : le bouton demande « Confirmer : 4 tâches ? », rien n\'est envoyé ni modifié', texte === 'Confirmer : 4 tâches ?' && envois === 0
      && JSON.stringify(etat()) === JSON.stringify(ETAT0), texte + ' / envois ' + envois);
    /* un collegue fait la tache 4 entre-temps */
    exec(`UPDATE t_tache_interne SET statut = 'FAITE', traitee_par = '${autre}', traitee_le = NOW() WHERE id = '${MARQUE}4'`);
    const rep = p.waitForResponse((r) => /taches-internes\/vider/.test(r.url()), { timeout: 30000 });
    const relu = p.waitForResponse((r) => /api\/v1\/taches-internes\?/.test(r.url()), { timeout: 30000 });
    await p.click('#' + id);
    const corps = await (await rep).json();
    await relu;
    await p.waitForTimeout(1000);
    const apres = etat();
    const attenduApres = [
      `${MARQUE}1|FAITE|${moi}|null|1`, `${MARQUE}2|FAITE|${moi}|null|1`, `${MARQUE}3|FAITE|${moi}|0|1`,
      `${MARQUE}4|FAITE|${autre}|null|1`, `${MARQUE}5|FAITE|${autre}|null|1`, `${MARQUE}6|EN_ATTENTE||null|0`,
    ];
    ok('Second clic : les 3 tâches encore en attente passent FAITE au nom de l\'utilisateur ; prix modifié : report_prix = 0 ; la 4 (faite entre-temps), la faite et celle de la vente annulée ne changent pas',
      JSON.stringify(apres) === JSON.stringify(attenduApres) && corps.success === true && corps.videes === 3 && corps.demandees === 4, JSON.stringify(apres) + ' ' + JSON.stringify(corps));
    ok('Prix modifié vidé : prix de la fiche gardé, aucun mouvement de prix', q(`SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '${simples[0]}'`) === PRIX_FICHE
      && q(`SELECT COUNT(*) FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${simples[0]}'`) === MVT0);
    const ecran = await p.evaluate(() => { const e = Ext.ComponentQuery.query('tachesinternes')[0]; return { msg: e.down('#message').getEl().dom.innerText, lignes: e.down('#grille').getStore().getCount(),
      grise: e.down('#btnVider').isDisabled(), texte: e.down('#btnVider').getText() }; });
    ok('Écran : message « 3 tâches … (1 déjà traitée …) », grille vide, bouton grisé et revenu à son texte', /^3 tâches marquées comme faites \(1 déjà traitée ou vente annulée\)\.$/.test(ecran.msg)
      && ecran.lignes === 0 && ecran.grise && ecran.texte === 'Vider les tâches', JSON.stringify(ecran));
    ok('Bilan : aucune autre tâche de la base touchée', autres() === AUTRES0, autres() + ' / ' + AUTRES0);
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', boites0.length === 0 && erreurs.length === 0, boites0.join(' | ') + ' ' + erreurs.join(' | '));
  } catch (e) {
    if (sess) { await sess.p.screenshot({ path: (process.env.TEMP || '.') + '/taches-vider-1712-echec.png' }).catch(() => {}); }
    ok('Parcours sans exception', false, String(e && e.stack).slice(0, 600));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { nettoyer(); } finally {
      droit.reprendre();
      if (venteMarquee) { exec(`UPDATE t_preenregistrement SET b_IS_CANCEL = 0 WHERE lg_PREENREGISTREMENT_ID = '${venteMarquee}'`); }
    }
    ok('Jeu d\'essai retiré, droit d\'essai repris', q(`SELECT COUNT(*) FROM t_tache_interne WHERE id LIKE '${MARQUE}%'`) === '0'
      && q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = 'E2E-ACCORD-P_SM_TACHES_INTERNES'") === '0'
      && (!venteMarquee || q(`SELECT IFNULL(b_IS_CANCEL, 0) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteMarquee}'`) === '0'));
    process.exit(A.bilan() ? 1 : 0);
  }
})();
