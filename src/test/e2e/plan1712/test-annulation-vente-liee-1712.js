/* PLAN DU 17/12, POINT 10 : VENTES LIEES COMPTANT / ASSURANCE, ANNULER AUSSI LA VENTE LIEE.
 *
 * Demande : « À l'annulation de l'un, demander si on veut annuler la vente liée ». Reponse (Q11) : nouveau parametre
 * KEY_ANNULER_VENTE_LIEE, 0 = comme avant, 1 = les deux ventes, tout ou rien.
 *
 * Parcours reel (caisse puis « Ventes terminées », vrais clics), jeu d'essai marque par audits/commun (retire a la fin) :
 *  deux operations assurance avec une ligne au comptant (KEY_LIGNE_COMPTANT_VO = 1) : paire 1 (VO1, VNO1), paire 2
 *  (VO2, VNO2), produits differents, quantites 2 et 3.
 *  0. parametre a 0 : le menu des motifs de VO2 ne propose pas la vente liee (comme avant) ;
 *  1. parametre a 1, tout ou rien : le menu de VO1 propose « Annuler aussi la vente liée n° <VNO1> » (non cochee) ;
 *     dans un second onglet, VNO1 est annulee seule ; de retour, case cochee, motif confirme : refus « La vente liée
 *     n° ... ne peut pas être annulée », VO1 n'est pas annulee, son stock et ses mouvements ne bougent pas ;
 *  2. depuis VNO2 (l'autre sens) : case cochee, le motif affiche « Confirmer l'annulation des 2 ventes (...) ? »,
 *     second clic : les deux ventes annulees ; stock de chaque produit = stock d'avant la vente ; deux tickets
 *     d'annulation demandes ; deux motifs enregistres ; une contre-passation par vente ;
 *  3. ergonomie : le menu avec la case tient dans l'ecran a 1280x600, 1366x768 et 1920x1080 ;
 *  - aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/plan1712/test-annulation-vente-liee-1712.js
 */
const C = require('../ligne-comptant/commun');
const { ok, q, A, vues } = C;

const TICKET = /\/api\/v1\/vente\/ticket\/(vno|vo|depot)\/[^/?]+(\?reedition=true)?$/;

(async () => {
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre('KEY_PRIX_REF_CAISSE', '0');
  A.parametre('KEY_ANNULER_VENTE_LIEE', '0');
  const TP = A.tiersPayant('AVL', '1');
  const P = [C.produitSimple(21), C.produitSimple(22), C.produitSimple(23), C.produitSimple(24)];
  const CIP = P.map(C.cip);
  A.ouvrirCaisse();
  const sess = await C.connecterEtOuvrirVente();
  const { p, api, erreurs } = sess;
  const tickets = [];
  await p.route(TICKET, (x) => { tickets.push(x.request().url()); x.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); });

  /* une operation : produit assurance a la quantite 2, produit comptant (coche) a la quantite 3 */
  const quantite = async (cip, qte) => {
    const id = await p.evaluate(([g, c]) => { const grille = Ext.ComponentQuery.query(g)[0]; const r = grille.getStore().findRecord('intCIP', c, 0, false, true, true);
      const col = grille.headerCt.getGridColumns().filter((x) => x.dataIndex === 'intQUANTITY')[0]; const cel = grille.getView().getCell(r, col);
      cel.dom.id = cel.dom.id || ('e2e-qd-' + Math.random().toString(36).slice(2)); return cel.dom.id; }, [C.GRILLE, cip]);
    const rep = p.waitForResponse((x) => /update\/item\/vno/.test(x.url()), { timeout: 30000 });
    await p.click('#' + id);
    await p.waitForTimeout(300);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(qte), { delay: 30 });
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(1200);
  };
  const operation = async (client, bon, iAss, iCpt) => {
    await C.passerEnAssurance(p);
    await C.choisirClient(p, client);
    await C.saisirBon(p, 1, bon);
    await C.taperArticle(p, CIP[iAss]);
    await quantite(CIP[iAss], 2);
    await C.taperArticle(p, CIP[iCpt]);
    await quantite(CIP[iCpt], 3);
    const vo = await C.venteCourante(p);
    C.noterVente(vo);
    await C.cocher(p, CIP[iCpt]);
    const clot = await C.terminerVente(p, false);
    C.noterVente(clot.venteLiee);
    return { vo, vno: clot.venteLiee, ok: clot.success === true && !!clot.venteLiee };
  };
  const ref = (id) => q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
  const annulee = (id) => q(`SELECT IFNULL(b_IS_CANCEL, 0) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`) === '1';
  /* vente d'annulation (contre-passation) : elle porte l'identifiant de la vente annulee */
  const contrePassations = (id) => Number(q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '${id}' AND IFNULL(copy, 0) = 0`));
  const motifs = (id) => Number(q(`SELECT COUNT(*) FROM vente_motif WHERE vente_id = '${id}' AND type_operation = 'ANNULATION'`));

  /* menu des motifs d'annulation de la vente `r`, dans la liste des ventes terminees de la page `pg` */
  const ouvrirMenu = async (pg, r) => {
    await C.ouvrirEcran(pg, 'ventemanager');
    await C.visible(pg, 'ventemanager #query');
    await vues.cliquer(pg, 'ventemanager #query');
    await pg.keyboard.press('Control+A');
    await pg.keyboard.type(r, { delay: 20 });
    await vues.cliquer(pg, 'ventemanager #rechercher');
    await pg.waitForTimeout(2500);
    const rangee = pg.locator('.x-grid-row').filter({ visible: true, hasText: r }).first();
    await rangee.waitFor({ timeout: 30000 });
    const lecture = pg.waitForResponse((x) => /\/vente-motifs\/annulation\/[^/]+\/vente-liee/.test(x.url()), { timeout: 30000 });
    await rangee.locator('img[data-qtip="Annuler.Vente"]').first().click();
    await lecture;
    await pg.locator('.prestige-motif-vente .prestige-motif-item').first().waitFor({ state: 'visible', timeout: 10000 });
    await pg.waitForTimeout(400);
    return pg.evaluate(() => { const c = document.querySelector('.prestige-motif-vente .prestige-motif-liee'); return c ? c.textContent.trim() : null; });
  };
  const motifConfirme = async (pg) => {
    const item = pg.locator('.prestige-motif-vente .prestige-motif-item').filter({ hasText: 'Erreur de saisie' }).first();
    await item.click();
    await pg.waitForTimeout(600);
    const texte = (await pg.locator('.prestige-motif-vente .prestige-motif-item').filter({ hasText: 'Confirmer' }).first().textContent()).trim();
    const rep = pg.waitForResponse((x) => /\/vente-motifs\/annulation\/[^/]+$/.test(x.url()) && x.request().method() === 'POST', { timeout: 120000 });
    await pg.locator('.prestige-motif-vente .prestige-motif-item').filter({ hasText: 'Confirmer' }).first().click();
    const r = await (await rep).json();
    await pg.waitForTimeout(2000);
    return { texte, r };
  };

  try {
    const cl = await A.clientAssure(api, 'AVL', [{ tp: TP, taux: 70 }]);
    const stocks0 = P.map((x) => A.stock(x));
    const p1 = await operation(C.MARQUE + ' AVL', C.MARQUE + '-AVL-1', 0, 1);
    await C.nouvelleVente(p);
    const p2 = await operation(C.MARQUE + ' AVL', C.MARQUE + '-AVL-2', 2, 3);
    ok('Jeu d\'essai : deux opérations, chacune une vente assurance et une vente comptant liées', p1.ok && p2.ok && !!cl, JSON.stringify([p1, p2]));
    const stocksApres = P.map((x) => A.stock(x));
    ok('Jeu d\'essai : stock sorti (2 et 3 par opération)', stocksApres[0] === stocks0[0] - 2 && stocksApres[1] === stocks0[1] - 3 && stocksApres[2] === stocks0[2] - 2 && stocksApres[3] === stocks0[3] - 3,
      JSON.stringify([stocks0, stocksApres]));

    /* 0. parametre a 0 : comme avant */
    const c0 = await ouvrirMenu(p, ref(p2.vo));
    ok('0. Paramètre à 0 : le menu ne propose pas la vente liée', c0 === null, c0);
    await p.keyboard.press('Escape');
    await p.mouse.click(5, 5);
    await p.waitForTimeout(500);

    /* 1. parametre a 1, tout ou rien */
    A.parametre('KEY_ANNULER_VENTE_LIEE', '1');
    const c1 = await ouvrirMenu(p, ref(p1.vo));
    ok('1. Paramètre à 1 : « Annuler aussi la vente liée n° ' + ref(p1.vno) + ' », non cochée', c1 === 'Annuler aussi la vente liée n° ' + ref(p1.vno)
      && await p.evaluate(() => { const c = Ext.ComponentQuery.query('menucheckitem#avec-liee').filter((x) => x.isVisible())[0]; return !!c && c.checked === false; }), c1);
    /* second onglet : la vente liee est annulee seule entre-temps */
    const p2e = await p.context().newPage();
    await p2e.route(TICKET, (x) => x.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
    await p2e.goto(p.url(), { waitUntil: 'domcontentloaded' });
    await p2e.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && Ext.ComponentQuery.query('navigation')[0] && !Ext.ComponentQuery.query('navigation')[0].getStore().isLoading(), null, { timeout: 120000 });
    await ouvrirMenu(p2e, ref(p1.vno));
    const seule = await motifConfirme(p2e);
    await p2e.close();
    ok('1. Second onglet : VNO1 annulée seule (case non cochée)', seule.r.success === true && annulee(p1.vno) && !annulee(p1.vo), JSON.stringify(seule.r).slice(0, 200));
    const stockVo1 = A.stock(P[0]), cpVo1 = contrePassations(p1.vo);
    await p.bringToFront();
    await p.locator('.prestige-motif-vente .prestige-motif-liee').first().click();
    await p.waitForTimeout(400);
    const refus = await motifConfirme(p);
    ok('1. Case cochée, motif confirmé : refus « La vente liée n° ... ne peut pas être annulée », rien n\'est fait',
      refus.r.success === false && /La vente liée n° .* ne peut pas être annulée/.test(refus.r.msg) && /Aucune des deux ventes/.test(refus.r.msg), refus.r.msg);
    ok('1. Tout ou rien : VO1 non annulée, stock et contre-passations inchangés', !annulee(p1.vo) && A.stock(P[0]) === stockVo1 && contrePassations(p1.vo) === cpVo1);
    const msg = await vues.texteMessage(p);
    ok('1. Le refus est affiché à l\'écran', /ne peut pas être annulée/.test(msg || ''), msg);
    if (msg) { await vues.repondre(p, 'ok').catch(() => {}); }

    /* 2. depuis VNO2 : les deux */
    const t0 = tickets.length;
    const c2 = await ouvrirMenu(p, ref(p2.vno));
    ok('2. Depuis la vente comptant : la vente assurance liée est proposée', c2 === 'Annuler aussi la vente liée n° ' + ref(p2.vo), c2);
    /* 3. ergonomie du menu */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(600);
      const e = await p.evaluate(() => { const m = document.querySelector('.prestige-motif-vente'); const r = m.getBoundingClientRect();
        const c = m.querySelector('.prestige-motif-liee').getBoundingClientRect(); const x = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
        return { dans: r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, caseLibre: !!x && !!x.closest('.prestige-motif-liee') }; });
      ok(`3. ${w}x${h} : menu entier dans l'écran, case cliquable`, e.dans && e.caseLibre, JSON.stringify(e));
    }
    await p.setViewportSize({ width: 1500, height: 900 });
    await p.waitForTimeout(600);
    await p.locator('.prestige-motif-vente .prestige-motif-liee').first().click();
    await p.waitForTimeout(400);
    const deux = await motifConfirme(p);
    ok('2. Le motif armé dit « Confirmer l\'annulation des 2 ventes (Erreur de saisie) ? »', deux.texte === 'Confirmer l\'annulation des 2 ventes (Erreur de saisie) ?', deux.texte);
    ok('2. Les deux ventes annulées', deux.r.success === true && annulee(p2.vo) && annulee(p2.vno), JSON.stringify(deux.r).slice(0, 300));
    ok('2. Bilan stock : chaque produit revient à son stock d\'avant la vente', A.stock(P[2]) === stocks0[2] && A.stock(P[3]) === stocks0[3], JSON.stringify([A.stock(P[2]), stocks0[2], A.stock(P[3]), stocks0[3]]));
    ok('2. Une contre-passation par vente, un motif par vente', contrePassations(p2.vo) === 1 && contrePassations(p2.vno) === 1 && motifs(p2.vo) === 1 && motifs(p2.vno) === 1,
      JSON.stringify([contrePassations(p2.vo), contrePassations(p2.vno), motifs(p2.vo), motifs(p2.vno)]));
    ok('2. Deux tickets d\'annulation demandés', tickets.length - t0 === 2, tickets.slice(t0).join(' | '));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/annulation-liee-1712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    await sess.b.close();
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
