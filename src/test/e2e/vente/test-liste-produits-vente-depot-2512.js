/* VENTE A UN DEPOT : IMPRIMER LA LISTE CHIFFREE DES PRODUITS (branche retenue le 25/12).
 * Jeu d'essai : une vente de 45 lignes (quantites, quantites servies et prix differents) rattachee a un depot
 * ZZE2E. Par le vrai ecran : liste des ventes a un depot, icone de la ligne, page ouverte.
 * Controles : icone entiere, atteinte, distincte du bon de controle a trois tailles ; page = base ligne par ligne (CIP,
 * designation, Qd, Qs, prix, montant, ordre) ; totaux = somme = base = liste ; en-tete ; une seule demande
 * d'impression, delai plafonne ; colonnes deplacees ; bilan : rien n'est ecrit. window.print est intercepte.
 * Lancement seul : node src/test/e2e/vente/test-liste-produits-vente-depot-2512.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const DEPOT = 'ZZE2E-DEP2512', NOM = 'ZZE2E DEPOT <LISTE> & CO', PLAFOND_MS = 4000;
const retirer = () => exec(`DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}'`);
const nombre = (s) => Number(String(s).replace(/[^0-9-]/g, ''));
const base = (id) => { const t = q(`SELECT CONCAT_WS('|', f.int_CIP, TRIM(REPLACE(f.str_NAME, '  ', ' ')), d.int_QUANTITY, d.int_QUANTITY_SERVED, d.int_PRICE_UNITAIR, d.int_PRICE) FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
  WHERE d.lg_PREENREGISTREMENT_ID = '${id}' ORDER BY f.int_CIP`); return t ? t.split(/\r?\n/) : []; };
const empreinte = (id) => q(`SELECT CONCAT_WS('|', (SELECT CONCAT_WS('/', str_STATUT, int_PRICE, dt_UPDATED) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'), (SELECT GROUP_CONCAT(CONCAT_WS('/', int_QUANTITY, int_QUANTITY_SERVED, int_PRICE, dt_UPDATED)) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}'))`);
(async () => {
  C.ouvrirCaisse(); retirer();
  let s = null;
  try {
    s = await C.connecter();
    const { p, api, erreurs } = s, ctx = p.context();
    await ctx.addInitScript(() => { window.print = function () { window.zzImpressions = (window.zzImpressions || 0) + 1; }; });
    await p.evaluate(() => { window.print = () => { window.zzImpressions = (window.zzImpressions || 0) + 1; }; });
    const P = Array.from({ length: 45 }, (x, i) => C.produit(40 + i, 100));
    let id = null;
    for (const [i, x] of P.entries()) {
      const n = 1 + i % 7;
      const r = await api('POST', id ? '../api/v1/vente/add/item' : '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: x.id, itemPu: x.pu, qte: n, qteServie: n, devis: false, prevente: false, remiseId: '', userVendeurId: C.ADMIN, venteId: id });
      id = id || (r.data && r.data.lgPREENREGISTREMENTID); if (id && !C.etat.ventes.includes(id)) { C.etat.ventes.push(id); }
    }
    exec(`DROP TEMPORARY TABLE IF EXISTS zz_dep; CREATE TEMPORARY TABLE zz_dep AS SELECT * FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '1';
      UPDATE zz_dep SET lg_EMPLACEMENT_ID = '${DEPOT}', str_NAME = '${NOM}', str_DESCRIPTION = '${NOM}', lg_TYPEDEPOT_ID = '2'; INSERT INTO t_emplacement SELECT * FROM zz_dep;
      UPDATE t_preenregistrement SET str_STATUT = 'is_Process', PK_BRAND = '${DEPOT}', lg_NATURE_VENTE_ID = '3', lg_TYPE_VENTE_ID = '5' WHERE lg_PREENREGISTREMENT_ID = '${id}';
      UPDATE t_preenregistrement_detail SET int_QUANTITY_SERVED = int_QUANTITY - 1 WHERE lg_PREENREGISTREMENT_ID = '${id}' AND int_QUANTITY = 4`);
    /* ajouts par l'API : plusieurs dans la meme seconde ; a l'ecran, chaque produit a la sienne */
    P.forEach((x, i) => exec(`UPDATE t_preenregistrement_detail SET dt_UPDATED = NOW() - INTERVAL ${60 - i} SECOND WHERE lg_PREENREGISTREMENT_ID = '${id}' AND lg_FAMILLE_ID = '${x.id}'`));
    const lignes = base(id), total = Number(q(`SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`)), ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
    ok('Jeu d\'essai : 45 lignes, des quantités servies plus petites', lignes.length === 45 && lignes.some((l) => l.split('|')[2] !== l.split('|')[3]));
    const ouvrir = async (l, h) => {
      await p.setViewportSize({ width: l, height: h });
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('ventedepot', 'ventedepot', ''));
      await p.waitForFunction((i) => { const g = Ext.ComponentQuery.query('ventedepot gridpanel')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lgPREENREGISTREMENTID', i) >= 0; }, id, { timeout: 60000 });
      await p.waitForTimeout(1200);
    };
    const icone = () => p.evaluate((i) => { const g = Ext.ComponentQuery.query('ventedepot gridpanel')[0], r = g.getStore().findExact('lgPREENREGISTREMENTID', i), n = g.getView().getNode(r); n.scrollIntoView({ block: 'nearest' });
      const im = n.querySelector('[data-qtip^="Imprimer la liste des produits"]'); if (!im) { return null; }
      im.scrollIntoView({ block: 'nearest', inline: 'nearest' }); const b = im.getBoundingClientRect(), c = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2), bon = n.querySelector('[data-qtip^="Imprimer le bon"]');
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, atteinte: c === im, entiere: b.width >= 14 && b.right <= innerWidth && b.bottom <= innerHeight, bon: !!bon && getComputedStyle(bon, '::before').content + getComputedStyle(bon).backgroundImage !== getComputedStyle(im, '::before').content + getComputedStyle(im).backgroundImage, prix: g.getStore().getAt(r).get('intPRICE') }; }, id);
    const imprimer = async (e) => {
      const t0 = Date.now();
      const [f] = await Promise.all([p.waitForEvent('popup', { timeout: 15000 }), p.mouse.click(e.x, e.y)]);
      await f.waitForFunction(() => document.querySelector('table.lst') && window.zzImpressions >= 1, null, { timeout: 30000 });
      const ms = Date.now() - t0; await f.waitForTimeout(700);
      const d = await f.evaluate(() => ({ impressions: window.zzImpressions, texte: document.body.innerText, balise: !!document.querySelector('liste'),
        lignes: Array.from(document.querySelectorAll('table.lst tbody tr')).map((r) => Array.from(r.cells).map((c) => c.textContent)), pied: Array.from(document.querySelectorAll('table.lst tfoot td')).map((c) => c.textContent),
        largeur: document.querySelector('table.lst').scrollWidth <= document.documentElement.clientWidth }));
      await f.close(); return Object.assign(d, { ms });
    };
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await ouvrir(l, h);
      const e = await icone();
      ok(`${l}×${h} : icône de la liste entière, atteinte, différente de celle du bon de contrôle`, e && e.atteinte && e.entiere && e.bon, JSON.stringify(e));
      if (!e || l !== 1280) { continue; }
      const avant = empreinte(id), d = await imprimer(e);
      ok(`Page prête et une seule demande d'impression, en moins de ${PLAFOND_MS} ms`, d.impressions === 1 && d.ms < PLAFOND_MS, d.ms + ' ms, ' + d.impressions);
      const lues = d.lignes.map((c) => [c[1], c[2].replace(/ +/g, ' ').trim()].concat(c.slice(3).map(nombre)).join('|'));
      ok('Page = base, ligne par ligne (45)', JSON.stringify(lues.slice().sort()) === JSON.stringify(lignes.slice().sort()), lignes.filter((x) => !lues.includes(x)).slice(0, 3).join(' ; ') + ' / ' + lues.length);
      const cips = P.map((x) => q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`));
      ok('Ordre de saisie gardé, lignes numérotées de 1 à 45', JSON.stringify(d.lignes.map((c) => c[1])) === JSON.stringify(cips) && d.lignes.every((c, i) => c[0] === String(i + 1)), d.lignes.slice(0, 3).map((c) => c[1]).join() + ' / ' + cips.slice(0, 3).join());
      const som = (k) => lignes.reduce((a, x) => a + Number(x.split('|')[k]), 0);
      ok('Totaux de la page = somme des lignes = base = liste', nombre(d.pied[1]) === som(2) && nombre(d.pied[2]) === som(3) && nombre(d.pied[4]) === som(5) && som(5) === total && Number(e.prix) === total && d.texte.replace(/[^0-9A-Za-z]/g, '').includes('Montantvente' + total), JSON.stringify(d.pied) + ' ' + total);
      ok('Référence et nom du dépôt affichés tels quels (caractères spéciaux compris), tableau entier', d.texte.includes(ref) && d.texte.includes(NOM) && !d.balise && d.largeur);
      ok('Bilan : rien n\'est écrit', empreinte(id) === avant);
    }
    /* colonne deplacee a la place de Supprimer : imprime toujours, ne supprime pas */
    await ouvrir(1366, 768);
    const actions = []; p.on('request', (r) => { if (r.method() !== 'GET' && /api/.test(r.url()) && !/support\/(rum|sonde-gels)/.test(r.url())) { actions.push(r.url()); } });
    await p.evaluate(() => { const h = Ext.ComponentQuery.query('ventedepot gridpanel')[0]; const cols = h.headerCt.getGridColumns(), i = cols.findIndex((c) => c.itemId === 'colListeProduits'), j = cols.findIndex((c) => c.itemId === 'colSupprimer'); h.headerCt.move(i, j); h.getView().refresh(); });
    await p.waitForTimeout(800);
    const e2 = await icone(), d2 = e2 && await imprimer(e2);
    ok('Colonne déplacée au rang de « Supprimer » : la liste s\'imprime, rien n\'est supprimé', d2 && d2.lignes.length === 45 && actions.length === 0 && base(id).length === 45, actions.join());
    ok('Aucune erreur JavaScript', !erreurs.length, erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); }
  finally { if (s) { await s.b.close().catch(() => {}); } C.nettoyer(); retirer(); }
  process.exit(C.bilan() ? 1 : 0);
})();
