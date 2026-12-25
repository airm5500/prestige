/* PLAN DU 21/12, POINTS 1 ET 2 : bon de controle imprime depuis la ligne d'une vente en attente ou d'une vente a un depot.
 *
 * Jeu d'essai : une vente en attente de 45 produits (deux pages au moins) et une vente a un depot de 3 produits, creees
 * par l'API de l'ecran de vente ; la seconde est rattachee a un depot d'essai (ZZE2E). Parcours de l'ecran : ouvrir la
 * liste, cliquer l'icone d'impression de la ligne, lire le PDF ouvert.
 * Controles : icone visible, atteinte et entiere a trois resolutions ; PDF = base ligne par ligne (CIP, quantite, prix,
 * montant), total = somme = montant affiche dans la liste ; en-tetes « Controle » et « Qte retenue » ; « Page x / y » ;
 * vente a un depot : nom du depot ; Modifier et Supprimer du depot toujours a leur place ; vente cloturee ou inconnue :
 * refus clair ; bilan : l'impression n'ecrit rien ; delai de l'edition plafonne.
 */
const C = require('../audits/commun');
const M = require('../messages/commun-messages');
const { lirePdf, pagination } = require('./pdf');
const { ok, q, exec } = C;
const DEPOT = 'ZZE2E-DEP2112', NOM_DEPOT = 'ZZE2E DEPOT CONTROLE', PLAFOND_MS = 3000;
const retirerDepot = () => exec(`DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}'`);
const lignesBase = (id) => q(`SELECT CONCAT_WS('|', f.int_CIP, d.int_QUANTITY, d.int_PRICE_UNITAIR, d.int_PRICE) FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '${id}'`).split(/\r?\n/).filter(Boolean).sort();
const empreinte = (id) => q(`SELECT CONCAT_WS('|', (SELECT CONCAT_WS('/', str_STATUT, int_PRICE, dt_UPDATED) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'), (SELECT GROUP_CONCAT(CONCAT_WS('/', int_QUANTITY, int_PRICE, dt_UPDATED) ORDER BY lg_PREENREGISTREMENT_DETAIL_ID) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}'), (SELECT COUNT(*) FROM t_preenregistrement), (SELECT COUNT(*) FROM hmvtproduit), (SELECT COUNT(*) FROM mvttransaction))`);
const nombre = (s) => Number(String(s).replace(/[^0-9-]/g, ''));
/* lignes du tableau : « n° CIP designation Qte P.U. Montant » (milliers separes d'une espace simple, colonnes de deux ou plus) */
function lignesPdf(texte) {
  return texte.split('\n').map((l) => l.trim().split(/\s{2,}/)).filter((c) => /^\d+$/.test(c[0]) && /^\d{6,13}$/.test(c[1] || '') && c.length >= 5)
    .map((c) => [c[1]].concat(c.slice(-3).map(nombre)).join('|')).sort();
}

(async () => {
  C.ouvrirCaisse(); retirerDepot();
  let s = null, s2 = null;
  try {
    s = await C.connecter();
    const { p, api, erreurs } = s;
    const vno = async (produits) => { let id = null;
      for (const [x, n] of produits) {
        const r = await api('POST', id ? '../api/v1/vente/add/item' : '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: x.id, itemPu: x.pu, qte: n, qteServie: n, devis: false, prevente: false, remiseId: '', userVendeurId: C.ADMIN, venteId: id });
        id = id || (r.data && r.data.lgPREENREGISTREMENTID); if (id && !C.etat.ventes.includes(id)) { C.etat.ventes.push(id); }
      } return id; };
    const P = Array.from({ length: 45 }, (x, i) => C.produit(40 + i, 100));
    const longue = await vno(P.map((x, i) => [x, 1 + i % 7]));
    const depot = await vno([[P[0], 3], [P[1], 1], [P[2], 12]]);
    exec(`DROP TEMPORARY TABLE IF EXISTS zz_dep; CREATE TEMPORARY TABLE zz_dep AS SELECT * FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '1';
      UPDATE zz_dep SET lg_EMPLACEMENT_ID = '${DEPOT}', str_NAME = '${NOM_DEPOT}', str_DESCRIPTION = '${NOM_DEPOT}', lg_TYPEDEPOT_ID = '2'; INSERT INTO t_emplacement SELECT * FROM zz_dep;`);
    exec(`UPDATE t_preenregistrement SET str_STATUT = 'is_Process' WHERE lg_PREENREGISTREMENT_ID IN ('${longue}', '${depot}');
      UPDATE t_preenregistrement SET PK_BRAND = '${DEPOT}', lg_NATURE_VENTE_ID = '3', lg_TYPE_VENTE_ID = '5' WHERE lg_PREENREGISTREMENT_ID = '${depot}'`);
    ok('Jeu d\'essai : vente de 45 lignes et vente à un dépôt de 3 lignes', lignesBase(longue).length === 45 && lignesBase(depot).length === 3);

    const ouvertes = [];
    await p.exposeFunction('zzOuverte', (u) => ouvertes.push(u));
    await p.evaluate(() => { window.open = (u) => { window.zzOuverte(u); return null; }; });
    for (const [nom, xtype, id] of [['vente en attente', 'cloturerventemanager', longue], ['vente à un dépôt', 'ventedepot', depot]]) {
      const ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`), total = Number(q(`SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`));
      for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
        const t = `${nom}, ${l}×${h} : `;
        await p.setViewportSize({ width: l, height: h });
        await p.evaluate((x) => testextjs.app.getController('App').onLoadNewComponent(x, x, ''), xtype);
        await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query(x + ' gridpanel')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, xtype, { timeout: 60000 });
        await p.waitForTimeout(1200);
        const etat = await p.evaluate(([x, i]) => { const g = Ext.ComponentQuery.query(x + ' gridpanel')[0], r = g.getStore().findExact('lgPREENREGISTREMENTID', i);
          if (r < 0) { return null; }
          const n = g.getView().getNode(r); n.scrollIntoView({ block: 'nearest' });
          const im = n.querySelector('.act-imprimer'); if (!im) { return { sansIcone: true, prix: g.getStore().getAt(r).get('intPRICE') }; }
          im.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          const b = im.getBoundingClientRect(), c = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          const freres = Array.from(n.querySelectorAll('.act-ico, .x-action-col-icon')).map((e) => e.getBoundingClientRect()).filter((e) => e.width > 0);
          return { x: b.left + b.width / 2, y: b.top + b.height / 2, atteinte: c === im, entiere: b.width >= 14 && b.right <= innerWidth && b.bottom <= innerHeight,
            chevauche: freres.some((e, a) => freres.some((f, d) => d > a && e.left < f.right - 1 && f.left < e.right - 1)), icones: freres.length, bulle: im.getAttribute('data-qtip'), prix: g.getStore().getAt(r).get('intPRICE') }; }, [xtype, id]);
        ok(t + 'icône « Imprimer le bon de contrôle » entière, atteinte par la souris, sans chevauchement', !!etat && !etat.sansIcone && etat.atteinte && etat.entiere && !etat.chevauche && /bon de contr/.test(etat.bulle || ''), JSON.stringify(etat));
        if (!etat || etat.sansIcone) { continue; }
        const avant = empreinte(id); ouvertes.length = 0;
        await p.mouse.click(etat.x, etat.y); await p.waitForTimeout(700);
        ok(t + 'un clic ouvre une seule édition, sans autre action', ouvertes.length === 1 && ouvertes[0].includes(id) && !await p.evaluate(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible())), ouvertes.join(','));
        if (!ouvertes[0] || l !== 1280) { continue; }
        const t0 = Date.now(), d = await lirePdf(p, ouvertes[0]), ms = Date.now() - t0;
        ok(t + `PDF reçu en moins de ${PLAFOND_MS} ms`, d.statut === 200 && ms < PLAFOND_MS, ms + ' ms');
        const lues = lignesPdf(d.texte), base = lignesBase(id);
        ok(t + `PDF = base, ligne par ligne (${base.length})`, JSON.stringify(lues) === JSON.stringify(base), base.filter((x) => !lues.includes(x)).slice(0, 4).join(' ; ') + ' / lues ' + lues.length);
        const lt = d.texte.split('\n').find((x) => /TOTAL \(/.test(x)) || '', nb = lt.replace(/.*\)/, '').trim().split(/\s{2,}/).map(nombre);
        ok(t + 'total du PDF = somme des lignes = base = liste', nb[1] === total && total === Number(etat.prix) && base.reduce((a, x) => a + Number(x.split('|')[3]), 0) === total && nb[0] === base.reduce((a, x) => a + Number(x.split('|')[1]), 0), JSON.stringify({ nb, total, liste: etat.prix }));
        ok(t + 'champ à cocher et champ « Qté retenue » sur chaque page', d.pages.every((x) => (/Contrôlé/.test(x.replace(/Contrôlé par/g, '')) && /Qté retenue/.test(x)) || lignesPdf(x).length === 0), d.pages.length + ' page(s)');
        ok(t + '« Page x / y » sur chaque page', pagination(d.pages) && (id !== longue || d.pages.length >= 2), d.pages.map((x) => (x.match(/Page.*/) || [''])[0]).join(' ; '));
        ok(t + 'référence et destinataire', d.texte.includes(ref) && (id !== depot || d.texte.includes(NOM_DEPOT)));
        ok(t + 'bilan : rien n\'est écrit', empreinte(id) === avant);
      }
    }
    const rangs = await p.evaluate(() => { const g = Ext.ComponentQuery.query('ventedepot gridpanel')[0], n = g.getView().getNode(0), c = n.querySelectorAll('.x-grid-cell'); return { colonnes: c.length, m: (c[9].innerHTML.match(/data-qtip="([^"]*)"/) || [])[1], s: (c[10].innerHTML.match(/data-qtip="([^"]*)"/) || [])[1] }; });
    ok('Dépôt : Modifier et Supprimer gardent leur place', /upprimer/.test(rangs.s || '') && /odifi|dit/.test(rangs.m || '') && rangs.colonnes === 13, JSON.stringify(rangs));
    exec(`UPDATE t_preenregistrement SET str_STATUT = 'is_Closed' WHERE lg_PREENREGISTREMENT_ID = '${depot}'`);
    const url = '../api/v1/ventestats/preventes/';
    const close = await lirePdf(p, url + depot + '/controle'), inconnue = await lirePdf(p, url + 'ZZINCONNUE/controle');
    ok('Vente déjà validée ou inconnue : refus clair, pas de PDF', close.statut === 404 && inconnue.statut === 404 && /déjà validée/.test(close.texte), close.statut + ' ' + close.texte);
    exec(`UPDATE t_preenregistrement SET str_STATUT = 'devis' WHERE lg_PREENREGISTREMENT_ID = '${depot}'`);
    ok('Devis : refusé (ce n\'est pas une vente en attente)', (await lirePdf(p, url + depot + '/controle')).statut === 404);
    /* colonne d'impression glissee au rang 10 (celui de Supprimer) : le clic imprime, rien d'autre */
    exec(`UPDATE t_preenregistrement SET str_STATUT = 'is_Process' WHERE lg_PREENREGISTREMENT_ID = '${depot}'`);
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('ventedepot', 'ventedepot', ''));
    await p.waitForFunction((i) => { const g = Ext.ComponentQuery.query('ventedepot gridpanel')[0]; return g && !g.getStore().isLoading() && g.getStore().findExact('lgPREENREGISTREMENTID', i) >= 0; }, depot, { timeout: 60000 });
    await p.evaluate(() => { const g = Ext.ComponentQuery.query('ventedepot gridpanel')[0]; g.headerCt.move(11, 10); g.getView().refresh(); });
    await p.waitForTimeout(800); ouvertes.length = 0;
    const actions = []; const noter = (r) => { if (r.method() !== 'GET') { actions.push(r.url()); } }; p.on('request', noter);
    await p.evaluate((i) => { const g = Ext.ComponentQuery.query('ventedepot gridpanel')[0]; g.getView().getNode(g.getStore().findExact('lgPREENREGISTREMENTID', i)).querySelector('.act-imprimer').setAttribute('data-e2e', 'imp'); }, depot);
    await p.click('[data-e2e=imp]'); await p.waitForTimeout(1500); p.off('request', noter);
    /* impression au rang 9 : Modifier passe au rang 10, l'ancien rang de Supprimer */
    await p.evaluate(() => { const g = Ext.ComponentQuery.query('ventedepot gridpanel')[0], c = testextjs.app.getController('DepotListCtr'); window.zzAct = [];
      c.onDelete = (i) => window.zzAct.push('supprimer ' + i); c.onEdite = (r) => window.zzAct.push('modifier ' + r.get('lgPREENREGISTREMENTID'));
      g.headerCt.move(10, 9); g.getView().refresh(); });
    await p.waitForTimeout(600);
    for (const tip of ['Modifier', 'Supprimer']) {
      const la = await p.evaluate(([i, t]) => { const g = Ext.ComponentQuery.query('ventedepot gridpanel')[0], im = g.getView().getNode(g.getStore().findExact('lgPREENREGISTREMENTID', i)).querySelector(`[data-qtip^="${t}"]`); if (im) { im.setAttribute('data-e2e', t); } return !!im; }, [depot, tip]);
      if (la) { await p.click(`[data-e2e=${tip}]`); await p.waitForTimeout(400); }
    }
    const act = await p.evaluate(() => window.zzAct);
    ok('Colonnes déplacées : « Modifier » modifie et « Supprimer » supprime, la bonne vente', JSON.stringify(act) === JSON.stringify(['modifier ' + depot, 'supprimer ' + depot]), JSON.stringify(act));
    ok('Colonne d\'impression déplacée au rang de « Supprimer » : imprime, ne supprime pas', ouvertes.length === 1 && actions.length === 0 && q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${depot}'`) === '1', JSON.stringify({ ouvertes, actions }));
    /* droits : un vendeur sans « voir les ventes de tous » n'obtient que les siennes, comme dans sa liste */
    M.retirer(); M.creerComptes(['A']);
    s2 = await C.connecter(M.COMPTES.A.login);
    const autrui = await lirePdf(s2.p, url + longue + '/controle');
    exec(`UPDATE t_preenregistrement SET lg_USER_ID = '${M.COMPTES.A.id}' WHERE lg_PREENREGISTREMENT_ID = '${longue}'`);
    const sienne = await lirePdf(s2.p, url + longue + '/controle');
    exec(`UPDATE t_preenregistrement SET lg_USER_ID = '${C.ADMIN}' WHERE lg_PREENREGISTREMENT_ID = '${longue}'`);
    const liste = await s2.p.evaluate(async () => (await (await fetch('../api/v1/ventestats/preventes?statut=ALL&start=0&limit=100')).json()).data || []);
    const voitTout = liste.some((v) => v.lgPREENREGISTREMENTID === longue);
    ok('Droits : vente d\'un autre refusée comme dans la liste du vendeur, la sienne imprimée', autrui.statut === (voitTout ? 200 : 404) && sienne.statut === 200, JSON.stringify({ autrui: autrui.statut, sienne: sienne.statut, voitTout }));
    ok('Droits : le compte d\'essai est bien limité à ses ventes (sinon le contrôle ne prouve rien)', !voitTout);
    ok('Aucune erreur JavaScript', !erreurs.length, erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); }
  finally { if (s2) { await s2.b.close().catch(() => {}); } if (s) { await s.b.close().catch(() => {}); } C.nettoyer(); retirerDepot(); M.retirer(); }
  ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}'`) === '0' && C.etat.ventes.every((v) => q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v}'`) === '0'));
  process.exit(C.bilan() ? 1 : 0);
})();
