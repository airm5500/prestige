/* PLAN DU 27/12, POINTS 7 ET 8 : RUPTURES A SUGGERER DEPUIS LE TABLEAU DE BORD ; RUPTURES SAISIES A LA MAIN.
 *
 * Point 7 (tuile « Ruptures » du tableau de bord) :
 *  - fenetre de 90 jours = tuile = base, produit par produit ; colonnes vendu, derniere vente, stock = base ;
 *  - periode changee au clavier : liste = base sur la nouvelle periode ;
 *  - un produit mis en commande et un autre en suggestion (jeu ZZE2E-R27) sont signales ; « Tout cocher » les laisse ;
 *  - trois produits coches, « Suggérer (3) » : une suggestion par grossiste, quantite = calcul habituel (seuil, stock,
 *    quantite de reappro ou code gestion : route de reference quantiteProposee) ; relus, ils sont signales ;
 *  - bilan : stock, commandes et ventes inchanges ; serveur : aucun produit coche refuse, sans session refuse.
 * Point 8 (« Commandes en cours », bouton « Saisir une rupture ») :
 *  - le bouton ouvre l'onglet Ruptures et la fenetre de saisie, main au grossiste ; produit, quantite proposee ;
 *  - enregistrement : base = ecran (reference M..., « saisie manuelle », commentaire, auteur, date) ; meme produit le
 *    meme jour : ligne mise a jour, jamais doublee ; second produit : meme rupture ;
 *  - commentaire avec balises : affiche tel quel, rien n'est execute ;
 *  - refus en clair : date future, produit absent, quantite 0 ; retrait confirme dans la ligne ; une rupture PharmaML
 *    n'est jamais retiree par ce chemin ;
 *  - 1280x600 : panneau et boutons entiers ; aucune fenetre du navigateur, aucune erreur JavaScript.
 */
const A = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec } = A;
const M = 'ZZE2E-R27', ADMIN = A.ADMIN;
const T0 = q('SELECT NOW() - INTERVAL 1 SECOND');
const lignes = (s) => { const t = q(s); return t ? t.split(/\r?\n/).map((l) => l.split('\t')) : []; };
const base = (du, au) => lignes(`SELECT x.f, x.vendu, DATE(x.d), s.int_NUMBER_AVAILABLE FROM (SELECT d.lg_FAMILLE_ID f, SUM(d.int_QUANTITY) vendu, MAX(p.dt_UPDATED) d FROM t_preenregistrement p
  JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID WHERE p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND DATE(p.dt_UPDATED) BETWEEN ${du} AND ${au} GROUP BY d.lg_FAMILLE_ID) x
  JOIN t_famille f ON f.lg_FAMILLE_ID = x.f AND f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0
  JOIN t_famille_stock s ON s.lg_FAMILLE_ID = x.f AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE <= 0`);
let choisis = [], sauves = [], sansSeuil = null;
const suggestions = () => choisis.length ? lignes(`SELECT DISTINCT s.lg_SUGGESTION_ORDER_ID FROM t_suggestion_order s JOIN t_suggestion_order_details d ON d.lg_SUGGESTION_ORDER_ID = s.lg_SUGGESTION_ORDER_ID
  WHERE d.lg_FAMILLE_ID IN ('${choisis.join("','")}') AND s.dt_CREATED >= '${T0}' AND s.str_REF <> '${M}'`).map((x) => x[0]) : [];
function nettoyer() {
  const s = ["'" + M + "'"].concat(suggestions().map((x) => "'" + x + "'")).join(',');
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${s}); DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${s}); DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${s});
    DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${M}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${M}';`
    + sauves.map((x) => `UPDATE t_famille SET int_ORERSTATUS = ${x[1]} WHERE lg_FAMILLE_ID = '${x[0]}';`).join('')
    + (sansSeuil ? `UPDATE t_famille SET int_SEUIL_MIN = ${sansSeuil[5]} WHERE lg_FAMILLE_ID = '${sansSeuil[0]}' AND int_SEUIL_MIN = 0;` : ''));
  if (q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'rupture_detail' AND COLUMN_NAME = 'saisiPar'") === '1') {
    exec(`CREATE TEMPORARY TABLE r27 AS SELECT id, ruptureId FROM rupture_detail WHERE saisiPar = '${ADMIN}' AND dtSaisie >= '${T0}';
      DELETE FROM rupture_detail WHERE id IN (SELECT id FROM r27);
      DELETE FROM rupture WHERE origine = 'MANUELLE' AND id IN (SELECT ruptureId FROM r27) AND id NOT IN (SELECT ruptureId FROM rupture_detail);`);
  }
  exec(`DELETE FROM rupture_detail WHERE ruptureId = '${M}'; DELETE FROM rupture WHERE id = '${M}';`);
}
const traces = () => q("SELECT CONCAT_WS('/', (SELECT COUNT(*) FROM t_order), (SELECT COUNT(*) FROM t_preenregistrement), (SELECT SUM(int_NUMBER_AVAILABLE) FROM t_famille_stock), (SELECT COUNT(*) FROM t_mouvement))");
const FEN = 'rupturesasuggerer';

(async () => {
  nettoyer();
  const sess = await A.connecter();
  const { p, api, erreurs } = sess;
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  try {
    /* ---------------- point 7 ---------------- */
    const b90 = base('CURDATE() - INTERVAL 90 DAY', 'CURDATE()');
    const libres = lignes(`SELECT f.lg_FAMILLE_ID, IFNULL(f.int_ORERSTATUS, 'NULL'), f.lg_GROSSISTE_ID, f.str_NAME, f.int_CIP, IFNULL(f.int_SEUIL_MIN, 'NULL') FROM t_famille f JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable'
      WHERE f.lg_FAMILLE_ID IN ('${b90.map((x) => x[0]).join("','")}') AND NOT EXISTS (SELECT 1 FROM t_order_detail o WHERE o.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND o.dt_CREATED >= NOW() - INTERVAL 400 DAY AND EXISTS (SELECT 1 FROM t_order t WHERE t.lg_ORDER_ID = o.lg_ORDER_ID AND t.str_STATUT IN ('is_Process', 'pharma')))
      AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID) AND NOT EXISTS (SELECT 1 FROM t_bon_livraison_detail l JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = l.lg_BON_LIVRAISON_ID WHERE l.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND b.str_STATUT = 'enable')
      GROUP BY f.lg_FAMILLE_ID ORDER BY MD5(f.lg_FAMILLE_ID) LIMIT 5`);
    ok('Jeu d\'essai : cinq produits en rupture, ni en commande ni en suggestion', libres.length === 5, b90.length + ' ruptures, ' + libres.length + ' retenus');
    choisis = libres.map((x) => x[0]); sauves = libres.map((x) => [x[0], x[1]]);
    exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${M}', '${M}', 1, '${libres[3][2]}', '${ADMIN}', 'is_Process', NOW(), NOW(), 0, 0, 0);
      INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${M}', '${M}', '${libres[3][0]}', '${libres[3][2]}', 2, 200, 100, 150, 100, 150, 'is_Process', NOW(), NOW());
      INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${M}', '${M}', '${libres[4][2]}', 'is_Process', NOW(), NOW());
      INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg) VALUES ('${M}', '${M}', '${libres[4][2]}', '${libres[4][0]}', 1, 200, 150, 100, NOW(), NOW(), 'is_Process', 0);`);
    const t1 = traces();
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForFunction(() => Ext.ComponentQuery.query('tableaubord').length > 0 && document.querySelector('[data-tuile="ruptures"] [data-liste="ruptures"]'), null, { timeout: 90000 }).catch(async () => {
      await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('tableaubord', {}));
      await p.waitForFunction(() => document.querySelector('[data-tuile="ruptures"] [data-liste="ruptures"]'), null, { timeout: 90000 });
    });
    /* le total de la tuile s'anime de 0 a sa valeur : lu une fois immobile */
    await p.waitForFunction(() => { const t = document.querySelector('[data-tuile="ruptures"] [data-liste="ruptures"]').textContent; const m = window.e2eTuile === t; window.e2eTuile = t; return m; }, null, { polling: 1500, timeout: 30000 });
    const tuile = Number((await p.textContent('[data-tuile="ruptures"] [data-liste="ruptures"]')).replace(/\D/g, ''));
    await p.click('[data-tuile="ruptures"] [data-liste="ruptures"]');
    const pret = () => p.waitForFunction((f) => { const w = Ext.ComponentQuery.query(f)[0]; return w && w.isVisible() && !(w.loadMask && w.loadMask.isVisible && w.loadMask.isVisible()) && /\(\d/.test(w.title); }, FEN, { timeout: 60000 });
    await pret();
    const lire = () => p.evaluate((f) => { const w = Ext.ComponentQuery.query(f)[0]; return { titre: w.title, l: w.magasin.getRange().map((r) => r.data), sel: w.down('grid').getSelectionModel().getSelection().map((r) => r.get('id')), bouton: w.down('#rasSuggerer').getText(), inactif: w.down('#rasSuggerer').disabled, note: w.down('#rasNote').getEl().dom.textContent }; }, FEN);
    const v1 = await lire();
    const compare = (vue, b) => { const m = new Map(b.map((x) => [x[0], x])); return vue.filter((r) => { const x = m.get(r.id); return !x || Number(x[1]) !== r.vendu || x[2] !== r.derniereVente || Number(x[3]) !== r.stock; }).map((r) => r.libelle + ' ' + r.vendu + ' ' + r.derniereVente); };
    const ec1 = compare(v1.l, b90);
    ok('7. Tuile = fenêtre = base sur 90 jours, produit par produit (vendu, dernière vente, stock)', v1.l.length === Math.min(1000, b90.length) && tuile === b90.length && !ec1.length, JSON.stringify({ tuile, fenetre: v1.l.length, base: b90.length, ec: ec1.slice(0, 3) }));
    const et = (id) => (v1.l.find((r) => r.id === id) || {}).etat;
    ok('7. Produit commandé et produit en suggestion signalés, les trois autres libres', et(choisis[3]) === 'commande' && et(choisis[4]) === 'suggestion' && choisis.slice(0, 3).every((x) => et(x) === ''), choisis.map(et).join(','));
    ok('7. À l\'ouverture : rien de coché, « Suggérer » inactif', v1.sel.length === 0 && v1.inactif);
    const geo = await p.evaluate((f) => { const w = Ext.ComponentQuery.query(f)[0], r = w.el.dom.getBoundingClientRect(), g = w.down('grid').getView().el.dom; const b = w.query('button').filter((x) => x.isVisible(true)).map((x) => x.el.dom.getBoundingClientRect()); return { dans: r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, boutons: b.every((x) => x.left >= r.left && x.right <= r.right + 1 && x.bottom <= r.bottom + 1), hor: g.scrollWidth - g.clientWidth, vert: g.scrollHeight > g.clientHeight }; }, FEN);
    ok('7. 1280×600 : fenêtre et boutons entiers, défilement vertical seul', geo.dans && geo.boutons && geo.hor <= 1 && geo.vert, JSON.stringify(geo));
    await V.cliquer(p, FEN + ' #rasTout'); await p.waitForTimeout(500);
    const v2 = await lire(), nl = v1.l.filter((r) => !r.etat).length;
    ok('7. « Tout cocher » : tous les libres, jamais les signalés ; le bouton compte', v2.sel.length === nl && !v2.sel.includes(choisis[3]) && !v2.sel.includes(choisis[4]) && v2.bouton === 'Suggérer (' + nl + ')', v2.bouton + ' / ' + nl);
    await V.cliquer(p, FEN + ' #rasAucun'); await p.waitForTimeout(300);
    /* duree au clavier, en jours puis en mois ; interrupteur « Tenir compte du seuil » */
    const lectures = []; p.on('request', (r) => { if (/tableau-bord\/ruptures\?/.test(r.url())) { lectures.push(r.url()); } });
    const relu = async (action) => { const n = lectures.length; await action(); for (let i = 0; i < 40 && lectures.length === n; i++) { await p.waitForTimeout(100); } await p.waitForTimeout(300); await pret(); return lectures.length - n; };
    const egal = async (nom, du, filtre) => { const v = await lire(); let b = base(du, 'CURDATE()');
      if (filtre) { const s = new Set(lignes(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_SEUIL_MIN > 0 AND lg_FAMILLE_ID IN ('${b.map((x) => x[0]).join("','")}')`).map((x) => x[0])); b = b.filter((x) => s.has(x[0])); }
      const ec = compare(v.l, b), dateDu = q(`SELECT DATE_FORMAT(${du}, '%d/%m/%Y')`);
      ok(nom + ' : fenêtre = base, produit par produit', v.l.length === Math.min(1000, b.length) && !ec.length && v.note.includes(dateDu), JSON.stringify({ n: v.l.length, b: b.length, ec: ec.slice(0, 3), note: v.note.slice(0, 90) })); return v; };
    const champs = await p.evaluate((w) => { const f = Ext.ComponentQuery.query(w)[0], r = f.el.dom.getBoundingClientRect(); return ['rasDuree', 'rasUnite', 'rasSeuil', 'rasActualiser', 'rasTout', 'rasAucun'].map((i) => f.down('#' + i).el.dom.getBoundingClientRect()).every((x, i, l) => x.left >= r.left && x.right <= r.right && x.width > 20 && (!i || x.left >= l[i - 1].right - 1)); }, FEN);
    ok('7. 1280×600 : durée, unité, interrupteur et boutons entiers, sans chevauchement', champs);
    ok('7. 30 jours tapés : une seule relecture', await relu(() => V.saisir(p, FEN + ' #rasDuree', '30')) === 1, lectures.slice(-2).join(' '));
    await egal('7. 30 derniers jours', 'CURDATE() - INTERVAL 30 DAY');
    const choisirUnite = async (u) => { await p.click('#' + await p.evaluate((w) => Ext.ComponentQuery.query(w + ' #rasUnite')[0].el.down('.x-form-trigger').id || (Ext.ComponentQuery.query(w + ' #rasUnite')[0].el.down('.x-form-trigger').dom.id = 'e2e-unite'), FEN)); await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + u + '$') }).click(); };
    const duree = () => p.evaluate((w) => Ext.ComponentQuery.query(w + ' #rasDuree')[0].getValue(), FEN);
    const n1u = await relu(() => choisirUnite('mois'));
    ok('7. « mois » choisi : 30 jours deviennent 1 mois, une relecture', n1u === 1 && await duree() === 1 && /mois=1(&|$)/.test(lectures[lectures.length - 1]) && !/jours=/.test(lectures[lectures.length - 1]), n1u + ' ' + lectures[lectures.length - 1]);
    /* au 1er du mois, le calcul des seuils (SEMOIS) en donne un a tout produit vendu : un produit est mis sans seuil */
    sansSeuil = libres[4]; exec(`UPDATE t_famille SET int_SEUIL_MIN = 0 WHERE lg_FAMILLE_ID = '${sansSeuil[0]}';`);
    await relu(() => V.saisir(p, FEN + ' #rasDuree', '3'));
    const tout = await egal('7. 3 derniers mois', 'CURDATE() - INTERVAL 3 MONTH');
    const seuil = FEN + ' #rasSeuil';
    const inter = '#' + await p.evaluate((w) => Ext.ComponentQuery.query(w)[0].id, seuil) + ' [role=switch]';
    ok('7. Interrupteur désactivé à l\'ouverture', await p.getAttribute(inter, 'aria-checked') === 'false');
    await relu(() => p.click(inter));
    const avecSeuil = await egal('7. « Tenir compte du seuil » activé, 3 mois', 'CURDATE() - INTERVAL 3 MONTH', true);
    ok('7. Seuil activé : produits avec seuil seulement, moins nombreux ; interrupteur vert', await p.getAttribute(inter, 'aria-checked') === 'true' && avecSeuil.l.every((r) => r.seuil > 0) && avecSeuil.l.length < tout.l.length && avecSeuil.l.length === tout.l.filter((r) => r.seuil > 0).length, avecSeuil.l.length + ' sur ' + tout.l.length);
    const porte = (v) => v.l.some((r) => r.id === sansSeuil[0]);
    ok('7. Seuil activé : le produit sans seuil, présent avant, disparaît', porte(tout) && !porte(avecSeuil), sansSeuil[4]);
    exec(`UPDATE t_famille SET int_SEUIL_MIN = ${sansSeuil[5]} WHERE lg_FAMILLE_ID = '${sansSeuil[0]}';`);
    await p.screenshot({ path: (process.env.TEMP || '.') + '/ruptures-seuil-2712.png' });
    await relu(() => p.keyboard.press('Space'));
    ok('7. Barre d\'espace : désactivé, tout revient', await p.getAttribute(inter, 'aria-checked') === 'false' && (await lire()).l.length === tout.l.length);
    await V.cliquer(p, FEN + ' #rasTout'); await p.waitForTimeout(400);
    /* ExtJS selectionne le contenu juste apres le clic : attendre, sinon « 0 » s'ajoute au « 3 » (« 03 » = 3, vu les 29/12 et 01/01) */
    const taper = async (t) => { await p.click('#' + await p.evaluate((w) => Ext.ComponentQuery.query(w + ' #rasDuree')[0].inputEl.dom.id, FEN)); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.type(t, { delay: 25 }); const lu = await p.evaluate((w) => Ext.ComponentQuery.query(w + ' #rasDuree')[0].inputEl.dom.value, FEN); await p.keyboard.press('Tab'); await p.waitForTimeout(1500); return lu; };
    const tape = await taper('0');
    const vh = await lire();
    ok('7. Durée refusée : plus rien de coché ni à suggérer, message en clair', vh.l.length === 0 && vh.sel.length === 0 && vh.inactif && /de 1 à 24 mois/.test(vh.note), JSON.stringify([tape, vh.l.length, vh.sel.length, vh.inactif, vh.note]));
    const horsBornes = lectures.length; await taper('25');
    ok('7. 0 et 25 mois refusés : champ en erreur, aucune lecture', lectures.length === horsBornes && await p.evaluate((w) => !Ext.ComponentQuery.query(w + ' #rasDuree')[0].isValid(), FEN));
    await relu(() => V.saisir(p, FEN + ' #rasDuree', '3'));
    await relu(() => choisirUnite('jours'));
    ok('7. Retour en jours : 3 mois deviennent 90 jours', await duree() === 90);
    await egal('7. 90 jours', 'CURDATE() - INTERVAL 90 DAY');
    /* cocher par clic sur la case de trois produits */
    for (const id of choisis.slice(0, 3)) {
      const c = await p.evaluate(([w, i]) => { const g = Ext.ComponentQuery.query(w)[0].down('grid'); const n = g.getView().getNode(g.getStore().findExact('id', i)); const k = n.querySelector('.x-grid-row-checker'); k.scrollIntoView({ block: 'center' }); k.id = 'e2e-c-' + i; return '#e2e-c-' + i; }, [FEN, id]);
      await p.click(c); await p.waitForTimeout(150);
    }
    const v4 = await lire();
    ok('7. Trois cases cochées une à une : « Suggérer (3) »', v4.bouton === 'Suggérer (3)' && choisis.slice(0, 3).every((x) => v4.sel.includes(x)), v4.bouton);
    /* calcul habituel, lu par la route deja en service */
    const prevues = {};
    for (const id of choisis.slice(0, 3)) { prevues[id] = (await api('GET', '../api/v1/rupture/manuelle/proposition?produitId=' + id)).quantite; }
    const repS = p.waitForResponse((r) => /ruptures\/suggerer/.test(r.url()), { timeout: 60000 });
    await V.cliquer(p, FEN + ' #rasSuggerer');
    const rs = await (await repS).json();
    await p.waitForTimeout(800); await pret();
    const enBase = lignes(`SELECT d.lg_FAMILLE_ID, d.int_NUMBER, s.lg_GROSSISTE_ID, COUNT(*) OVER (PARTITION BY d.lg_FAMILLE_ID) FROM t_suggestion_order_details d JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE s.lg_SUGGESTION_ORDER_ID IN ('${suggestions().join("','") || '-'}')`);
    ok('7. Suggestion : les trois produits, une fois chacun, chez leur grossiste principal', rs.success && rs.count === 3 && enBase.length === 3 && enBase.every((x) => x[3] === '1' && libres.find((l) => l[0] === x[0])[2] === x[2]), JSON.stringify(rs).slice(0, 150) + ' ' + JSON.stringify(enBase));
    /* regle ecrite a part pour les produits sans optimisation : seuil - stock + quantite de reappro, 1 au moins */
    const regle = lignes(`SELECT f.lg_FAMILLE_ID, IFNULL(o.str_CODE_OPTIMISATION, '0'), GREATEST(1, IF(f.int_QTE_REAPPROVISIONNEMENT IS NULL, 1, IFNULL(f.int_SEUIL_MIN, 0) - s.int_NUMBER_AVAILABLE + f.int_QTE_REAPPROVISIONNEMENT)) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
      LEFT JOIN t_code_gestion c ON c.lg_CODE_GESTION_ID = f.lg_CODE_GESTION_ID LEFT JOIN t_optimisation_quantite o ON o.lg_OPTIMISATION_QUANTITE_ID = c.lg_OPTIMISATION_QUANTITE_ID WHERE f.lg_FAMILLE_ID IN ('${choisis.slice(0, 3).join("','")}')`);
    ok('7. Quantité = calcul habituel de réapprovisionnement', enBase.length === 3 && enBase.every((x) => { const r = regle.find((y) => y[0] === x[0]); return Number(x[1]) === prevues[x[0]] && (r[1] !== '0' || Number(r[2]) === Number(x[1])); }), JSON.stringify({ enBase: enBase.map((x) => x[1]), regle: regle.map((x) => x.slice(1)) }));
    const v5 = await lire();
    ok('7. Liste relue : les trois sont signalés « En suggestion », plus rien de coché', choisis.slice(0, 3).every((x) => (v5.l.find((r) => r.id === x) || {}).etat === 'suggestion') && v5.sel.length === 0);
    await p.screenshot({ path: (process.env.TEMP || '.') + '/ruptures-2712.png' });
    ok('7. Bilan : commandes, ventes, stocks et mouvements inchangés', traces() === t1, t1 + ' / ' + traces());
    const vide = await api('POST', '../api/v1/tableau-bord/ruptures/suggerer', { ids: [] });
    const anonyme = await (await sess.b.newContext()).request.get(V.BASE + '/api/v1/tableau-bord/ruptures');
    ok('7. Serveur : rien de coché refusé ; sans session, aucune liste', vide.success === false && !/"data":\s*\[\{/.test(await anonyme.text()), JSON.stringify(vide));
    /* age maximal d'une suggestion commandee = parametre de la prevision */
    A.parametre('KEY_PREVISION_JOURS_EN_COURS', '15');
    exec(`UPDATE t_suggestion_order SET str_STATUT = 'commandee', dt_COMMANDEE = NOW() - INTERVAL 30 DAY WHERE str_REF = '${M}'`);
    const etatDe = async () => ((await api('GET', '../api/v1/tableau-bord/ruptures')).data.filter((x) => x.id === choisis[4])[0] || {}).etat;
    const a15 = await etatDe(); A.parametre('KEY_PREVISION_JOURS_EN_COURS', '45'); const a45 = await etatDe();
    ok('7. Suggestion commandée depuis 30 jours : libre à 15 jours, « commande » à 45 (KEY_PREVISION_JOURS_EN_COURS)', a15 === '' && a45 === 'commande', a15 + ' / ' + a45);
    await p.evaluate((w) => Ext.ComponentQuery.query(w)[0].close(), FEN);

    /* ---------------- point 8 ---------------- */
    exec(`INSERT INTO rupture (id, reference, statut, dtCreated, dtUpdated, grossisteId) VALUES ('${M}', '${M}', 'enable', CURDATE(), CURDATE(), '${libres[0][2]}');
      INSERT INTO rupture_detail (id, qty, prixAchat, prixVente, produitId, ruptureId) VALUES ('${M}', 4, 100, 150, '${libres[0][0]}', '${M}');`);
    const pere = await V.menuParent(p, 'i_order_manager');
    const nom = await p.evaluate(() => { let t = ''; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'i_order_manager') { t = n.get('text'); } }); return t; });
    await V.ouvrirMenu(p, pere, nom);
    await p.waitForFunction(() => { const h = Ext.ComponentQuery.query('commandesencours')[0]; return h && h.down('#cecSaisirRupture') && h.down('#cecSaisirRupture').isVisible(true); }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await V.cliquer(p, 'commandesencours #cecSaisirRupture');
    /* demande du 28/12 : la saisie est une fenetre, le grossiste d'abord */
    const S = 'saisierupture';
    await p.waitForFunction((s) => { const f = Ext.ComponentQuery.query(s)[0]; return f && f.isVisible(true); }, S, { timeout: 20000 });
    await p.waitForTimeout(900);
    const choisirGrossiste = async (id) => {
      await p.waitForFunction((s) => document.activeElement === Ext.ComponentQuery.query(s + ' #srGrossiste')[0].inputEl.dom, S, { timeout: 5000 }).catch(() => {});
      const nom = q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${id}'`);
      await p.click('#' + await p.evaluate((s) => Ext.ComponentQuery.query(s + ' #srGrossiste')[0].inputEl.id, S));
      await p.keyboard.press('Control+A'); await p.keyboard.type(nom, { delay: 30 });
      await p.locator('.x-boundlist-item').filter({ visible: true }).filter({ hasText: nom }).first().click({ timeout: 20000 });
      await p.waitForFunction((s) => { const f = Ext.ComponentQuery.query(s)[0]; return !f.down('#srLigne').disabled || f.down('#srChoix').isVisible(); }, S, { timeout: 20000 });
      if (await p.evaluate((s) => Ext.ComponentQuery.query(s + ' #srChoix')[0].isVisible(), S)) { await V.cliquer(p, S + ' #srNouvelle'); }
      await p.waitForTimeout(500);
    };
    const g8 = await p.evaluate((s) => { const f = Ext.ComponentQuery.query(s)[0]; const w = f.el.dom.getBoundingClientRect(); const c = ['srGrossiste', 'srDate', 'srProduit', 'srQuantite', 'srCommentaire', 'srEnregistrer', 'srLignes', 'srFermer'].map((i) => { const r = f.down('#' + i).el.dom.getBoundingClientRect(); return [i, r.left >= w.left && r.right <= w.right && r.top >= w.top && r.bottom <= w.bottom]; });
      return { c, dans: w.left >= 0 && w.top >= 0 && w.right <= innerWidth && w.bottom <= innerHeight, grille: Math.round(f.down('#srLignes').getHeight()), focus: document.activeElement === f.down('#srGrossiste').inputEl.dom, bloque: f.down('#srLigne').disabled }; }, S);
    ok('8. « Saisir une rupture » : fenêtre entière à 1280×600, main au grossiste, produits bloqués avant son choix', g8.dans && g8.focus && g8.bloque && g8.grille > 120 && g8.c.every((x) => x[1]), JSON.stringify(g8));
    await choisirGrossiste(libres[0][2]);
    const saisir = async (cip, commentaire, qte) => {
      await p.click('#' + await p.evaluate((s) => Ext.ComponentQuery.query(s + ' #srProduit')[0].inputEl.id, S));
      const prop = p.waitForResponse((r) => /manuelle\/proposition/.test(r.url()), { timeout: 20000 });
      await p.keyboard.press('Control+A'); await p.keyboard.type(cip, { delay: 40 });
      const it = p.locator('.x-boundlist-item').filter({ visible: true }).filter({ hasText: cip }).first();
      await it.waitFor({ timeout: 20000 }); await it.click();
      const pr = await (await prop).json(); await p.waitForTimeout(400);
      const vu = await p.evaluate((s) => { const f = Ext.ComponentQuery.query(s)[0]; return { q: f.down('#srQuantite').getValue(), g: f.down('#srGrossiste').getValue() }; }, S);
      if (qte !== undefined) { await V.saisir(p, S + ' #srQuantite', String(qte)); }
      await V.saisir(p, S + ' #srCommentaire', commentaire);
      const rep = p.waitForResponse((r) => /v1\/rupture\/manuelle$/.test(r.url()), { timeout: 20000 });
      await V.cliquer(p, S + ' #srEnregistrer');
      const o = await (await rep).json(); await p.waitForTimeout(1800);
      return { pr, vu, o };
    };
    const enr = () => lignes(`SELECT r.reference, r.grossisteId, r.dtCreated, d.produitId, d.qty, IFNULL(d.motif, ''), d.saisiPar, r.id, d.id FROM rupture r JOIN rupture_detail d ON d.ruptureId = r.id WHERE r.origine = 'MANUELLE' AND d.dtSaisie >= '${T0}' ORDER BY d.dtSaisie`);
    const s1 = await saisir(libres[0][4], 'grossiste <b>en rupture</b> & "attente"', 7);
    const e1 = enr();
    ok('8. Produit choisi : quantité habituelle et grossiste gardé', s1.vu.q === prevues[choisis[0]] || s1.vu.q === s1.pr.quantite, JSON.stringify(s1.vu) + ' ' + JSON.stringify(s1.pr));
    ok('8. Enregistrée : une ligne en base, quantité, commentaire, grossiste, jour et auteur exacts', s1.o.success && e1.length === 1 && e1[0][1] === libres[0][2] && e1[0][2] === q('SELECT CURDATE()') && e1[0][3] === choisis[0] && e1[0][4] === '7' && e1[0][5] === 'grossiste <b>en rupture</b> & "attente"' && e1[0][6] === ADMIN && /^M\d{6}-\d\d$/.test(e1[0][0]), JSON.stringify(e1) + JSON.stringify(s1.o));
    ok('8. Après l\'enregistrement : produit vidé sans rouge, main au produit, grossiste gardé', await p.evaluate((s) => { const f = Ext.ComponentQuery.query(s)[0], x = f.down('#srProduit'); return !x.getValue() && !x.el.dom.querySelector('.x-form-invalid-field') && document.activeElement === x.inputEl.dom && !!f.down('#srGrossiste').getValue(); }, S));
    /* meme produit : mise a jour ; second produit, meme grossiste choisi : meme rupture */
    await saisir(libres[0][4], 'deuxième note', 9);
    const e2 = enr();
    ok('8. Même produit, même jour : ligne mise à jour, jamais doublée', e2.length === 1 && e2[0][4] === '9' && e2[0][5] === 'deuxième note', JSON.stringify(e2));
    await saisir(libres[1][4], '<img src=x onerror=alert(1)>', 3);
    const e3 = enr();
    ok('8. Second produit : même rupture du jour (le grossiste choisi reste)', e3.length === 2 && e3[0][7] === e3[1][7] && e3[1][4] === '3', JSON.stringify(e3.map((x) => x.slice(0, 5))));
    /* ligne a l'ecran */
    const deplier = async (ref) => { await p.waitForFunction((r) => { const g = Ext.ComponentQuery.query('#grilleRuptures')[0]; return !g.getStore().isLoading() && g.getStore().findExact('reference', r) >= 0; }, ref, { timeout: 20000 });
      const x = await p.evaluate((r) => { const g = Ext.ComponentQuery.query('#grilleRuptures')[0]; const n = g.getView().getNode(g.getStore().findExact('reference', r)); const e = n.querySelector('.x-grid-row-expander') || document.querySelectorAll('#' + g.id + ' .x-grid-row-expander')[g.getStore().findExact('reference', r)]; if (!e) { return null; } e.id = 'e2e-exp'; const tr = n.matches('.x-grid-row-collapsed') || n.querySelector('.x-grid-row-collapsed') || /collapsed/.test(n.className); return tr ? 1 : 0; }, ref);
      if (x) { await p.click('#e2e-exp'); await p.waitForTimeout(500); }
      return p.evaluate((r) => { document.querySelectorAll('#e2e-exp').forEach((e) => e.removeAttribute('id')); const g = Ext.ComponentQuery.query('#grilleRuptures')[0]; const n = g.getView().getNode(g.getStore().findExact('reference', r)); return n.textContent.replace(/\s+/g, ' '); }, ref); };
    await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].close(), S); await p.waitForTimeout(400);
    const txt = await deplier(e3[0][0]);
    ok('8. À l\'écran : « saisie manuelle », commentaires tels quels (aucune balise exécutée), « saisi le … par … »', /saisie manuelle/.test(txt) && txt.includes('Commentaire : deuxième note') && txt.includes('Commentaire : <img src=x onerror=alert(1)>') && /saisi le \d\d\/\d\d\/\d{4} \d\d:\d\d par \S/.test(txt) && dialogues.length === 0, txt.slice(0, 500));
    await p.screenshot({ path: (process.env.TEMP || '.') + '/rupture-manuelle-2712.png' });
    const txtP = await deplier(M);
    ok('8. Rupture PharmaML : ni « saisie manuelle » ni « Retirer »', !/saisie manuelle|Retirer/.test(txtP), txtP.slice(0, 200));
    /* refus */
    const c8 = { produitId: choisis[2], grossisteId: libres[2][2], date: q('SELECT CURDATE()'), quantite: 2, commentaire: '' };
    const refus = [];
    for (const [k, v] of [['date', q('SELECT CURDATE() + INTERVAL 1 DAY')], ['date', ''], ['produitId', 'inconnu'], ['grossisteId', ''], ['quantite', 0], ['commentaire', 'x'.repeat(256)]]) { const r = await api('POST', '../api/v1/rupture/manuelle', Object.assign({}, c8, { [k]: v })); refus.push(r.http === 200 && r.success === false && !!r.msg); }
    const rp = await api('DELETE', '../api/v1/rupture/manuelle/ligne/' + M);
    ok('8. Refus en clair (date future, date vide, produit inconnu, grossiste vide, quantité 0, commentaire trop long) ; rupture PharmaML non retirée', refus.every(Boolean) && enr().length === 2 && rp.success === false && q(`SELECT COUNT(*) FROM rupture_detail WHERE id = '${M}'`) === '1', JSON.stringify(refus) + JSON.stringify(rp));
    /* relecture : enregistrements simultanes, reference jamais reprise, reponse tardive */
    const auto = await p.evaluate(async (c) => Promise.all(Array.from({ length: 6 }, () => fetch('../api/v1/rupture/manuelle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).then((r) => r.json()))), Object.assign({}, c8, { date: q('SELECT CURDATE() - INTERVAL 3 DAY') }));
    const e6 = enr().filter((x) => x[2] === q('SELECT CURDATE() - INTERVAL 3 DAY'));
    ok('8. Six enregistrements au même moment : une seule rupture, une seule ligne', auto.every((x) => x.success) && e6.length === 1, JSON.stringify(e6));
    const autres = lignes(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' AND lg_GROSSISTE_ID <> '${libres[2][2]}' ORDER BY 1 LIMIT 2`).map((x) => x[0]);
    const j3 = e6.length ? e6[0][2] : '', r2 = await api('POST', '../api/v1/rupture/manuelle', Object.assign({}, c8, { date: j3, grossisteId: autres[0] }));
    await api('DELETE', '../api/v1/rupture/manuelle/ligne/' + (e6[0] || [])[8]);
    const r3 = await api('POST', '../api/v1/rupture/manuelle', Object.assign({}, c8, { date: j3, grossisteId: autres[1] }));
    ok('8. Première rupture du jour retirée : la suivante prend une référence neuve', !!r2.reference && !!r3.reference && r2.reference !== r3.reference, r2.reference + ' / ' + r3.reference);
    const j4 = q('SELECT CURDATE() - INTERVAL 4 DAY'), tous = lignes("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY 1 LIMIT 6").map((x) => x[0]);
    const ens = await p.evaluate(async (l) => Promise.all(l.map((c) => fetch('../api/v1/rupture/manuelle', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).then((r) => r.json()))), tous.map((g) => Object.assign({}, c8, { date: j4, grossisteId: g })));
    const e4 = enr().filter((x) => x[2] === j4);
    ok('8. Six grossistes au même moment : six références différentes', ens.every((x) => x.success) && e4.length === tous.length && new Set(e4.map((x) => x[0])).size === tous.length, e4.map((x) => x[0]).join());
    for (const x of enr().filter((y) => y[2] === j3 || y[2] === j4)) { await api('DELETE', '../api/v1/rupture/manuelle/ligne/' + x[8]); }
    await V.cliquer(p, 'rupturepharma #saisirRupture'); await p.waitForTimeout(900); await choisirGrossiste(libres[0][2]);
    await p.route('**/manuelle/proposition**', async (r) => { await new Promise((f) => setTimeout(f, 2500)); await r.continue(); });
    await p.click('#' + await p.evaluate((s) => Ext.ComponentQuery.query(s + ' #srProduit')[0].inputEl.id, S));
    const tard = p.waitForResponse((r) => /manuelle\/proposition/.test(r.url()), { timeout: 20000 });
    await p.keyboard.press('Control+A'); await p.keyboard.type(libres[2][4], { delay: 40 });
    await p.locator('.x-boundlist-item').filter({ visible: true }).filter({ hasText: libres[2][4] }).first().click({ timeout: 20000 });
    await V.saisir(p, S + ' #srQuantite', '77'); await p.waitForTimeout(200); await V.saisir(p, S + ' #srQuantite', '1'); await tard; await p.waitForTimeout(500);
    const garde = await p.evaluate((s) => Ext.ComponentQuery.query(s + ' #srQuantite')[0].getValue(), S);
    await p.unroute('**/manuelle/proposition**');
    ok('8. Quantité tapée avant la réponse du serveur : gardée, même remise à 1 (le serveur proposait ' + (await (await tard).json()).quantite + ')', garde === 1, garde);
    await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].close(), S); await p.waitForTimeout(400);
    /* retrait : premier clic arme, second retire */
    const retirer = async (ligne) => {
      await deplier(e3[0][0]);
      const s = `a.rupt-retirer[data-ligne="${ligne}"]`;
      await p.locator(s).scrollIntoViewIfNeeded(); await p.click(s); await p.waitForTimeout(700);
      const n = enr().length;
      await p.locator('.prestige-confirmer-icone').first().click(); await p.waitForTimeout(1800);
      return n;
    };
    const n1 = await retirer(e3[1][8]);
    ok('8. « Retirer » : confirmation dans la ligne, puis la seule ligne visée disparaît', n1 === 2 && enr().length === 1 && enr()[0][8] === e3[0][8], n1 + ' puis ' + enr().length);
    await retirer(e3[0][8]);
    ok('8. Dernière ligne retirée : la rupture du jour disparaît aussi', enr().length === 0 && q(`SELECT COUNT(*) FROM rupture WHERE id = '${e3[0][7]}'`) === '0');
    ok('Aucune fenêtre du navigateur, aucune erreur JavaScript', dialogues.length === 0 && erreurs.length === 0, dialogues.concat(erreurs).join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/ruptures-2712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close();
    nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${M}'`) === '0' && suggestions().length === 0 && q(`SELECT COUNT(*) FROM rupture WHERE id = '${M}'`) === '0');
  }
  process.exit(A.bilan() ? 1 : 0);
})();
