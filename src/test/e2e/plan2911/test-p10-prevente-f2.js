/* PLAN DU 29/11, POINT 10 : SERVICE CLIENT > Pre-vente : la touche F2 fait la même chose qu'un clic sur
 * « Clôturer la prévente ».
 *
 * Par les vues (admin), à 1280×600, deux préventes saisies au clavier sur l'écran (produits et quantités différents) :
 *  - prévente A : F2 → elle est clôturée, l'écran est remis à zéro, le ticket de prévente est proposé ;
 *  - prévente B : clic sur le bouton → même résultat (référence pour le rapprochement) ;
 *  - rapprochement A / B en base : même statut, montant = somme des lignes, lignes = saisies, stock inchangé (une
 *    prévente ne sort pas de stock) ; une seule clôture par prévente (F2 maintenu ne clôture pas deux fois) ;
 *  - F2 sans prévente à l'écran (bouton caché) et sur l'écran de vente normale : rien ne se passe, aucune requête ;
 *  - le bouton annonce le raccourci (infobulle « Raccourci : F2 ») ; aucune erreur JavaScript, aucune fenêtre du
 *    navigateur ; jeu d'essai retiré.
 */
const C = require('../audits/commun');
const { ok, q, etat } = C;
const noter = (id) => { if (id && etat.ventes.indexOf(id) < 0) { etat.ventes.push(id); } };
const { ouvrirMenu, cliquer, texteMessage, repondre } = require('../outils/vues');

const empreinte = (id) => q(`SELECT CONCAT(str_STATUT, '|', int_PRICE, '|', b_IS_CANCEL, '|', (SELECT COUNT(*) FROM t_preenregistrement_detail d`
  + ` WHERE d.lg_PREENREGISTREMENT_ID = '${id}'), '|', (SELECT IFNULL(SUM(d.int_PRICE), 0) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = '${id}'))`
  + ` FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const lignes = (id) => q(`SELECT CONCAT(lg_FAMILLE_ID, ':', int_QUANTITY) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}' ORDER BY lg_FAMILLE_ID`).split(/\r?\n/).filter(Boolean);

(async () => {
  const { b, p, erreurs } = await C.connecter();
  await p.setViewportSize({ width: 1280, height: 600 });
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  const terminer = []; p.on('request', (r) => { if (/terminerprevente/.test(r.url())) { terminer.push(r.url()); } });
  const ctl = () => p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'), btn = c.getBtnClosePrevente();
    return { id: c.current && c.current.lgPREENREGISTREMENTID, categorie: c.getCategorie(), fermer: !!btn && btn.isVisible(true),
      infobulle: btn ? String(btn.tooltip || '') : '' }; });
  const ecran = async (menu, manager) => {
    await ouvrirMenu(p, 'SERVICE CLIENT', menu);
    await p.waitForFunction((m) => Ext.ComponentQuery.query(m + ' #addBtn').some((x) => x.isVisible(true)), manager, { timeout: 60000 });
    await cliquer(p, manager + ' #addBtn');
    await p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr').getVnoproduitCombo(); return c && c.isVisible(true); }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
  };
  const ajouter = async (cip, qte) => {
    await p.evaluate(() => { testextjs.app.getController('VenteCtr').getVnoproduitCombo().focus(); return true; });
    await p.keyboard.type(cip, { delay: 30 });
    await p.waitForFunction(() => { const cb = testextjs.app.getController('VenteCtr').getVnoproduitCombo(); return cb.isExpanded && cb.getStore().getCount() > 0 && !cb.getStore().isLoading(); }, null, { timeout: 30000 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(800);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(qte));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(2500);
  };
  const ticketPropose = async () => {
    const t = await texteMessage(p).catch(() => '');
    if (t) { await repondre(p, 'no').catch(() => repondre(p, 'ok').catch(() => {})); }
    return t || '';
  };
  try {
    C.ouvrirCaisse();
    const pa = C.produit(0, 40), pb = C.produit(1, 40), pc = C.produit(2, 40);
    const cip = (x) => q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`);
    const stockAvant = [pa, pb, pc].map((x) => C.stock(x));

    await ecran('Pre-vente', 'preenregistrementmanager');
    const v0 = await ctl();
    /* le bouton est affiche des l'ouverture d'une prevente vide : comportement d'avant le point 10, inchange */
    ok('Écran de prévente ouvert, aucune prévente en cours', v0.categorie === 'PREVENTE' && !v0.id, JSON.stringify(v0));
    await p.keyboard.press('F2'); await p.waitForTimeout(1500);
    ok('F2 sans prévente à l\'écran : aucune clôture demandée, aucune erreur JavaScript', terminer.length === 0 && erreurs.length === 0,
      terminer.concat(erreurs).join(' | '));

    /* prevente A : deux produits, quantites 2 et 3, cloturee par F2 */
    await ajouter(cip(pa), 2);
    await ajouter(cip(pb), 3);
    const a = await ctl();
    ok('Prévente A saisie : bouton « Clôturer » affiché, infobulle « Raccourci : F2 »', !!a.id && a.fermer && /F2/.test(a.infobulle), JSON.stringify(a));
    noter(a.id);
    const avantA = empreinte(a.id);
    await p.keyboard.down('F2'); await p.waitForTimeout(150); await p.keyboard.up('F2');
    await p.waitForTimeout(3500);
    const tA = await ticketPropose();
    const apA = await ctl();
    ok('F2 : la prévente A est clôturée (une seule demande), l\'écran est remis à zéro', terminer.length === 1 && terminer[0].indexOf(a.id) >= 0 && apA.id !== a.id,
      JSON.stringify({ demandes: terminer, apres: apA, avant: avantA, base: empreinte(a.id) }));
    ok('F2 : le ticket de prévente est proposé, comme après un clic', /pr[ée]vente|ticket|imprimer/i.test(tA), tA.slice(0, 200));

    /* prevente B : un produit, quantite 4, cloturee par le bouton */
    await ajouter(cip(pc), 4);
    const bb = await ctl();
    noter(bb.id);
    await cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnClosePrevente');
    await p.waitForTimeout(3500);
    const tB = await ticketPropose();
    ok('Clic sur le bouton : la prévente B est clôturée', terminer.length === 2 && terminer[1].indexOf(bb.id) >= 0, JSON.stringify(terminer));
    ok('Même proposition de ticket après F2 et après le clic', !!tA && !!tB && tA.replace(/\d+/g, '#') === tB.replace(/\d+/g, '#'), JSON.stringify([tA, tB]));

    /* rapprochement A (F2) / B (clic) en base */
    const eA = empreinte(a.id).split('|'), eB = empreinte(bb.id).split('|');
    ok('Rapprochement : A (F2) et B (clic) ont le même statut, non annulées', eA[0] === eB[0] && eA[2] === '0' && eB[2] === '0', JSON.stringify({ eA, eB }));
    ok('Rapprochement : montant de chaque prévente = somme de ses lignes', eA[1] === eA[4] && eB[1] === eB[4], JSON.stringify({ eA, eB }));
    ok('Lignes de A = saisies (2 et 3), de B = saisie (4)',
      JSON.stringify(lignes(a.id)) === JSON.stringify([pa.id + ':2', pb.id + ':3'].sort()) && JSON.stringify(lignes(bb.id)) === JSON.stringify([pc.id + ':4']),
      JSON.stringify({ a: lignes(a.id), b: lignes(bb.id) }));
    ok('Bilan : stock des trois produits inchangé', JSON.stringify([pa, pb, pc].map((x) => C.stock(x))) === JSON.stringify(stockAvant));

    /* non-regression : ecran de vente normale, F2 ne fait rien */
    await ecran('Ventes', 'cloturerventemanager');
    await ajouter(cip(pa), 1);
    const n = await ctl();
    noter(n.id);
    const avantN = empreinte(n.id);
    await p.keyboard.press('F2'); await p.waitForTimeout(2000);
    ok('Écran de vente : F2 ne clôture rien (bouton caché), la vente reste à l\'écran, inchangée',
      terminer.length === 2 && !n.fermer && (await ctl()).id === n.id && empreinte(n.id) === avantN, JSON.stringify({ n, terminer }));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    C.nettoyer();
    await b.close();
  }
  process.exit(C.bilan() ? 1 : 0);
})();
