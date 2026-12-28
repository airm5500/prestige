/* 09/12 : PRODUITS SOUS LEUR SEUIL, A DECIDER (ecran des suggestions).
 *
 * Constat (base d'une officine, 08/12) : 1 843 produits sous leur seuil n'etaient dans aucune suggestion ni commande.
 * La suggestion n'est calculee qu'a une vente : un produit retire d'une suggestion, ou dont la suggestion ou la
 * commande est supprimee, n'y revient qu'a sa prochaine vente, jamais s'il est en rupture, et rien ne le montre.
 *
 * Attendu :
 *  - le bouton « Sous seuil, à décider » de l'ecran des suggestions porte le nombre de produits vendus depuis 30 jours,
 *    sous leur seuil, dans aucune suggestion ni commande en cours ; la fenetre les liste (regle de l'officine) ;
 *  - « Remettre en suggestion », « Reporter », « Ne plus suggérer » : confirmation dans le bouton (aucune fenetre),
 *    resultat au pied ; le produit sort de la liste ;
 *  - un produit retire d'une suggestion, ou dont la suggestion ou la commande non recue est supprimee, revient dans la
 *    liste avec sa raison.
 * Jeu d'essai : 5 produits en stock dont le seuil est monte au-dessus du stock, une suggestion et une commande marquees
 * E2E-SS. Tout est remis en etat a la fin (seuils, case « suggerable », lignes, traces), et au lancement suivant si le
 * test a ete interrompu (fichier d'etat). Ecran en 1280 x 600.
 * Vrai chemin : clics dans l'ecran des suggestions. Seules deux suppressions preparatoires passent par l'appel de leur
 * bouton (ligne de suggestion, commande) : leurs ecrans ne sont pas modifies.
 * Lancement seul : node src/test/e2e/reappro/test-sous-seuil-a-decider-0912.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const A = require('../audits/commun');
const { ok, q, exec } = A;

const SUGG = 'E2E-SS-0912-S', REF = 'E2ESS0912', CMD = 'E2E-SS-0912-C';
const ETAT = path.join(os.tmpdir(), 'e2e-sous-seuil-0912-' + A.ENV_E2E.BASE + '.json');
const OPTION = (q("SELECT IFNULL(MAX(TRIM(str_VALUE)), '<=') FROM t_parameters WHERE str_KEY = 'KEY_OPTION_SUGGESTION'") || '<=');
const OP = OPTION === '=' ? '=' : OPTION === '<' ? '<' : '<=';
let P = [];

/* regle ecrite ici a part du code : produits que la vente suggererait et que rien ne couvre */
const REGLE = "FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND IFNULL(f.bool_SUGGERABLE, 1) = 1 AND f.int_SEUIL_MIN IS NOT NULL"
  + " AND IFNULL(s.int_NUMBER_AVAILABLE, 0) + IF(IFNULL(f.bool_RESERVE, 0) = 1, GREATEST(0, IFNULL((SELECT SUM(r.int_NUMBER) FROM t_type_stock_famille r WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID"
  + " AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '2' AND r.str_STATUT = 'enable'), 0)), 0) " + OP + " f.int_SEUIL_MIN"
  + " AND f.lg_FAMILLE_ID NOT IN (SELECT d.lg_FAMILLE_ID FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID"
  + " WHERE so.str_STATUT IN ('auto', 'pending', 'is_Process') OR (so.str_STATUT = 'commandee' AND so.dt_COMMANDEE >= NOW() - INTERVAL 15 DAY))"
  + " AND f.lg_FAMILLE_ID NOT IN (SELECT od.lg_FAMILLE_ID FROM t_order_detail od JOIN t_order o ON o.lg_ORDER_ID = od.lg_ORDER_ID WHERE o.recu = 0 AND o.str_STATUT IN ('is_Process', 'pharma', 'passed'))"
  + " AND f.lg_FAMILLE_ID NOT IN (SELECT p.lg_FAMILLE_ID FROM t_sous_seuil_report p WHERE p.dt_JUSQUAU > CURDATE())";
const VENDU = " AND f.lg_FAMILLE_ID IN (SELECT pd.lg_FAMILLE_ID FROM t_preenregistrement_detail pd JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = pd.lg_PREENREGISTREMENT_ID"
  + " WHERE p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.dt_UPDATED >= NOW() - INTERVAL 30 DAY GROUP BY pd.lg_FAMILLE_ID HAVING SUM(pd.int_QUANTITY) > 0)";
const attendu = () => ({ total: Number(q('SELECT COUNT(*) ' + REGLE)), vendus30: Number(q('SELECT COUNT(*) ' + REGLE + VENDU)) });
const dansListe = (id) => q("SELECT COUNT(*) " + REGLE + " AND f.lg_FAMILLE_ID = '" + id + "'") === '1';
/* 28/12 : les produits remis vont dans une nouvelle suggestion manuelle, plus dans la suggestion automatique */
const ligneRemise = (id) => q("SELECT IFNULL(MAX(CONCAT(d.lg_SUGGESTION_ORDER_DETAILS_ID, '|', d.int_NUMBER)), '') FROM t_suggestion_order_details d JOIN t_suggestion_order so"
  + " ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE so.str_STATUT IN ('auto', 'is_Process') AND d.lg_FAMILLE_ID = '" + id + "'");

function restaurer(etat) {
  const ids = etat.produits.map((x) => "'" + x.id + "'").join(',');
  exec("DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '" + SUGG + "'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '" + SUGG + "';"
    + "DELETE FROM t_order_detail WHERE lg_ORDER_ID = '" + CMD + "'; DELETE FROM t_order WHERE lg_ORDER_ID = '" + CMD + "';");
  if (!ids) { return; }
  exec("DELETE FROM t_event_log WHERE dt_CREATED >= '" + etat.debut + "' AND str_DESCRIPTION LIKE 'Sous seuil, à décider : %' AND lg_USER_ID IN (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = 'e2e')");
  exec('DELETE FROM t_sous_seuil_report WHERE lg_FAMILLE_ID IN (' + ids + ") OR (dt_CREATED >= '" + etat.debut + "' AND lg_USER_ID IN (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = 'e2e'));"
    + ' DELETE FROM t_suggestion_ligne_retiree WHERE lg_FAMILLE_ID IN (' + ids + ") AND dt_RETRAIT >= '" + etat.debut + "';"
    + ' DELETE d FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID'
    + " WHERE (so.str_STATUT = 'auto' OR so.str_COMMENTAIRE LIKE 'Sous seuil, à décider du %') AND d.lg_FAMILLE_ID IN (" + ids + ") AND d.dt_CREATED >= '" + etat.debut + "';"
    + " DELETE so FROM t_suggestion_order so WHERE (so.str_STATUT = 'auto' OR so.str_COMMENTAIRE LIKE 'Sous seuil, à décider du %') AND so.dt_CREATED >= '" + etat.debut + "'"
    + ' AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = so.lg_SUGGESTION_ORDER_ID);');
  etat.produits.forEach((x) => exec('UPDATE t_famille SET int_SEUIL_MIN = ' + x.seuil + ', bool_SUGGERABLE = ' + x.suggerable + " WHERE lg_FAMILLE_ID = '" + x.id + "'"));
}
function poser() {
  if (fs.existsSync(ETAT)) { restaurer(JSON.parse(fs.readFileSync(ETAT, 'utf8'))); fs.unlinkSync(ETAT); }
  const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
  P = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, IFNULL(f.int_SEUIL_MIN, 'NULL'), IFNULL(f.bool_SUGGERABLE, 'NULL'), f.lg_GROSSISTE_ID)"
    + " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
    + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND IFNULL(f.bool_SUGGERABLE, 1) = 1 AND IFNULL(f.bool_RESERVE, 0) = 0 AND f.lg_GROSSISTE_ID IS NOT NULL"
    + " AND f.lg_CODE_GESTION_ID IS NULL AND s.int_NUMBER_AVAILABLE BETWEEN 10 AND 400 AND f.int_CIP REGEXP '^[0-9]{6,13}$' AND f.int_SEUIL_MIN IS NOT NULL AND f.int_SEUIL_MIN < s.int_NUMBER_AVAILABLE"
    + " AND (SELECT COUNT(*) FROM t_famille_stock y WHERE y.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND y.lg_EMPLACEMENT_ID = '1') = 1"
    + ' AND f.lg_FAMILLE_ID NOT IN (SELECT lg_FAMILLE_ID FROM t_suggestion_order_details) AND f.lg_FAMILLE_ID NOT IN (SELECT od.lg_FAMILLE_ID FROM t_order_detail od JOIN t_order o ON o.lg_ORDER_ID = od.lg_ORDER_ID WHERE o.recu = 0)'
    + ' AND f.lg_FAMILLE_ID NOT IN (SELECT lg_FAMILLE_ID FROM t_suggestion_ligne_retiree)'
    + " AND f.str_NAME LIKE 'D%' ORDER BY f.str_NAME LIMIT 5").split(/\r?\n/).filter(Boolean).map((l) => { const [id, cip, stock, seuil, suggerable, grossiste] = l.split('|'); return { id, cip, stock: Number(stock), seuil, suggerable, grossiste }; });
  if (P.length !== 5) { return 'produits insuffisants (' + P.length + ')'; }
  fs.writeFileSync(ETAT, JSON.stringify({ debut, produits: P }));
  P.forEach((x) => exec('UPDATE t_famille SET int_SEUIL_MIN = ' + (x.stock + 5) + " WHERE lg_FAMILLE_ID = '" + x.id + "'"));
  /* P4 : couvert par une suggestion de l'utilisateur ; P5 : couvert par une commande non recue */
  exec("INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + SUGG + "', '" + REF + "', '" + P[3].grossiste + "', 'is_Process', NOW(), NOW());"
    + 'INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT)'
    + " VALUES ('" + SUGG + "-L', '" + SUGG + "', '" + P[3].grossiste + "', '" + P[3].id + "', 3, 100, 150, 100, NOW(), NOW(), 'is_Process');"
    + "INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu) VALUES ('" + CMD + "', 'E2ESSCMD', 1, '" + P[4].grossiste + "', '" + A.ADMIN + "', 'is_Process', NOW(), NOW(), 0, 0);"
    + "INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + CMD + "-L', '" + CMD + "', '" + P[4].id + "', '" + P[4].grossiste + "', 4, 400, 100, 150, 'is_Process', NOW(), NOW());");
  return null;
}

(async () => {
  let erreur;
  try { erreur = poser(); } catch (e) { erreur = String(e.message).split('\n')[0]; }
  if (erreur) { console.log('FATAL : ' + erreur); if (fs.existsSync(ETAT)) { restaurer(JSON.parse(fs.readFileSync(ETAT, 'utf8'))); fs.unlinkSync(ETAT); } process.exit(1); }
  const sess = await A.connecter();
  const { p, api } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  await p.evaluate(() => { window.e2eFenetres = []; Ext.util.Observable.observe(Ext.window.Window, { show: (w) => { if (!/ss-fenetre/.test(w.cls || '')) { window.e2eFenetres.push(String(w.title || w.cls || w.xtype)); } } }); });
  const F = '.ss-fenetre';
  const bouton = (action) => p.locator(F + ' button[data-action="' + action + '"]').first();
  const lu = () => p.evaluate(() => { const d = document.querySelector('.ss-fenetre'); if (!d) { return null; }
    const t = (s) => { const e = d.querySelector(s); return e ? e.textContent.trim() : ''; };
    return { vendus: t('[data-action="vendus"]'), tous: t('[data-action="tous"]'), page: t('[data-page]'), message: t('[data-message]'), compte: t('[data-compte]'), vide: t('.vc-vide'),
      lignes: Array.from(d.querySelectorAll('tr[data-ligne]')).map((tr) => ({ id: tr.getAttribute('data-ligne'), c: Array.from(tr.children).map((td) => td.textContent.trim()) })) }; });
  /* la fenetre se redessine apres chaque lecture : on attend la reponse de la liste, puis le dessin */
  const apres = async (geste) => { const rep = p.waitForResponse((r) => /sous-seuil\/liste/.test(r.url()), { timeout: 120000 }); await geste(); await rep; await p.waitForTimeout(400); return lu(); };
  const chercher = (cip) => apres(async () => { await p.click(F + ' input[data-recherche]'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.keyboard.type(cip, { delay: 20 }); await p.keyboard.press('Enter'); });
  /* premier clic : le bouton demande, rien ne part ; second clic : l'action */
  const deuxClics = async (action) => { await bouton(action).click(); await p.waitForTimeout(300); const question = (await bouton(action).textContent()).trim(); await p.waitForTimeout(400); const r = await apres(() => bouton(action).click()); return { question, r }; };
  const cocher = (id) => p.locator(F + ' input[data-produit="' + id + '"]').click();
  try {
    /* ----- 1. le bouton et son compteur ----- */
    const t0 = Date.now();
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 30000 });
    const b = p.locator('.x-btn').filter({ visible: true, hasText: 'Sous seuil, à décider' }).first();
    await b.waitFor({ timeout: 15000 });
    let a = attendu();
    await p.waitForFunction((n) => { const x = Ext.ComponentQuery.query('#btnSousSeuil')[0]; return x && x.sousSeuil && x.getText() === 'Sous seuil, à décider' + (n ? ' (' + n + ')' : ''); }, a.vendus30, { timeout: 30000 }).catch(() => null);
    const texte = (await b.textContent()).trim();
    ok('Écran des suggestions : le bouton « Sous seuil, à décider » porte le nombre de produits vendus depuis 30 jours', texte === 'Sous seuil, à décider' + (a.vendus30 ? ' (' + a.vendus30 + ')' : ''), 'écran « ' + texte + ' », base ' + a.vendus30 + ' (' + a.total + ' en tout), option « ' + OPTION + ' », ' + (Date.now() - t0) + ' ms');
    const zb = await b.boundingBox();
    ok('Le bouton est entier dans l\'écran en 1280 × 600', zb && zb.x >= 0 && zb.x + zb.width <= 1280 && zb.y + zb.height <= 600, JSON.stringify(zb));

    /* ----- 2. la fenetre ----- */
    let r = await apres(() => b.click());
    ok('La fenêtre s\'ouvre sur les produits vendus depuis 30 jours ; les deux compteurs sont ceux de la base', r && r.vendus === 'Vendus depuis 30 jours (' + a.vendus30 + ')' && r.tous === 'Tous (' + a.total + ')', r && r.vendus + ' / ' + r.tous);
    ok('La page montre 50 lignes au plus, les plus vendus d\'abord', r.lignes.length === Math.min(50, a.vendus30) && r.lignes.every((l, i) => i === 0 || Number(r.lignes[i - 1].c[5]) >= Number(l.c[5])), r.lignes.length + ' lignes ; ' + r.page);
    const zone = await p.evaluate(() => { const d = document.querySelector('.ss-fenetre'), z = d.getBoundingClientRect(), pied = d.querySelector('.vc-pied').getBoundingClientRect(), corps = d.querySelector('.vc-corps');
      return { dans: z.left >= 0 && z.top >= 0 && z.right <= innerWidth && z.bottom <= innerHeight, pied: pied.bottom <= innerHeight && pied.height > 0, defile: corps.scrollHeight > corps.clientHeight,
        boutons: Array.from(d.querySelectorAll('.vc-pied button')).every((x) => { const c = x.getBoundingClientRect(); return c.left >= z.left && c.right <= z.right && x.scrollWidth <= x.clientWidth + 1; }) }; });
    ok('Ergonomie : fenêtre entière dans l\'écran, pied et boutons visibles, la liste défile dans son cadre', zone.dans && zone.pied && zone.boutons && (zone.defile || r.lignes.length < 8), JSON.stringify(zone));
    /* 28/12 : un produit en rupture hors suggestion dit quoi faire, et pourquoi il ne reviendra pas seul */
    const ruptures = r.lignes.filter((l) => /hors suggestion|aucune vente|Dans aucune suggestion/.test(l.c[7]) && Number(l.c[3]) <= 0), servis = r.lignes.filter((l) => Number(l.c[3]) > 0);
    ok('Rupture hors suggestion : « à ajouter à la main », avec la raison ; jamais sur un produit en stock', ruptures.length > 0 && ruptures.every((l) => /En rupture, hors suggestion : à ajouter à la main/.test(l.c[7]) && /stock à 0 : sans vente, il ne reviendra pas seul en suggestion/.test(l.c[7]) && !/aucune vente/.test(l.c[7])) && servis.every((l) => !/rupture|stock à 0/.test(l.c[7])), ruptures.length + ' ruptures ; ' + (ruptures[0] || { c: [] }).c[7]);
    ok('Rupture hors suggestion : texte entier dans la colonne à 1280 × 600', await p.evaluate(() => Array.from(document.querySelectorAll('.ss-fenetre tr[data-ligne] td:last-child')).every((td) => { const z = td.getBoundingClientRect(); return Array.from(td.children).every((x) => { const c = x.getBoundingClientRect(); return c.right <= z.right + 1 && x.scrollWidth <= x.clientWidth + 1 || getComputedStyle(x).display === 'inline' && c.right <= z.right + 1; }); })));
    if (a.vendus30 > 50) {
      const r2 = await apres(() => bouton('suivant').click());
      ok('« Suivant » : page 2, d\'autres produits', /^Page 2 /.test(r2.page) && r2.lignes.length > 0 && r2.lignes[0].id !== r.lignes[0].id, r2.page);
    }
    r = await apres(() => bouton('tous').click());
    ok('« Tous » : le total de la liste est celui de la base', new RegExp('· ' + a.total + ' produit').test(r.page), r.page);

    /* ----- 3. remettre en suggestion ----- */
    r = await chercher(P[0].cip);
    const l1 = r.lignes[0] || { c: [] };
    ok('Recherche par CIP + Entrée : le produit du jeu d\'essai, stock et seuil de la base, raison « Dans aucune suggestion »', r.lignes.length === 1 && l1.id === P[0].id && l1.c[3] === String(P[0].stock) && l1.c[4] === String(P[0].stock + 5) && /Dans aucune suggestion/.test(l1.c[7]), JSON.stringify(l1.c));
    ok('Après la recherche, le curseur reste dans le champ', await p.evaluate(() => document.activeElement === document.querySelector('.ss-fenetre input[data-recherche]')));
    await bouton('remettre').click();
    ok('Rien de coché : le bouton ne fait rien et le dit au pied', (await lu()).message === 'Cochez au moins un produit.' && ligneRemise(P[0].id) === '', (await lu()).message);
    await cocher(P[0].id);
    let d = await deuxClics('remettre');
    const cree = ligneRemise(P[0].id).split('|');
    const GROSSISTE1 = q("SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '" + P[0].grossiste + "'");
    const destination = q("SELECT CONCAT_WS('|', so.str_REF, so.str_STATUT, so.lg_GROSSISTE_ID) FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE d.lg_SUGGESTION_ORDER_DETAILS_ID = '" + cree[0] + "'").split('|');
    ok('Premier clic : le bouton demande « Remettre 1 produit(s) ? »', d.question === 'Remettre 1 produit(s) ?', d.question);
    ok('Second clic : résultat écrit au pied avec la suggestion de destination, produit sorti de la liste', d.r.message === '1 produit(s) remis en suggestion, dans une nouvelle suggestion : ' + GROSSISTE1 + ' (' + destination[0] + ').' && d.r.lignes.length === 0, d.r.message + ' / ' + d.r.lignes.length + ' ligne(s)');
    ok('Le pied nomme la suggestion où le produit est allé : une suggestion manuelle, au grossiste de sa fiche', destination[1] === 'is_Process' && destination[2] === P[0].grossiste, destination.join(' | '));
    ok('En base : une ligne en suggestion, quantité = « Qté proposée » affichée (seuil − stock + réappro)', cree.length === 2 && cree[1] === l1.c[6], 'ligne ' + cree[1] + ', écran ' + l1.c[6]);

    /* ----- 4. reporter ----- */
    r = await chercher(P[1].cip);
    await cocher(P[1].id);
    await p.selectOption(F + ' select[data-report]', '7');
    d = await deuxClics('reporter');
    ok('Reporter de 7 jours : question dans le bouton, résultat au pied, produit sorti de la liste', d.question === 'Reporter 1 produit(s) de 7 jours ?' && d.r.message === '1 produit(s) reporté(s) de 7 jours.' && d.r.lignes.length === 0, d.question + ' / ' + d.r.message);
    ok('En base : report jusqu\'à aujourd\'hui + 7 jours', q("SELECT DATEDIFF(dt_JUSQUAU, CURDATE()) FROM t_sous_seuil_report WHERE lg_FAMILLE_ID = '" + P[1].id + "'") === '7');

    /* ----- 5. ne plus suggerer ----- */
    r = await chercher(P[2].cip);
    await cocher(P[2].id);
    d = await deuxClics('nePlusSuggerer');
    ok('Ne plus suggérer : question dans le bouton, résultat au pied, produit sorti de la liste', d.question === 'Ne plus suggérer 1 produit(s) ?' && /^1 produit\(s\) ne seront plus suggérés/.test(d.r.message) && d.r.lignes.length === 0, d.question + ' / ' + d.r.message);
    ok('En base : la case « suggérable » de la fiche est décochée', q("SELECT bool_SUGGERABLE FROM t_famille WHERE lg_FAMILLE_ID = '" + P[2].id + "'") === '0');
    /* qui a décidé : une ligne au journal par décision, au nom de l'utilisateur, avec les produits */
    const DEBUT = JSON.parse(fs.readFileSync(ETAT, 'utf8')).debut;
    const journal = (mot, cip) => q("SELECT COUNT(*) FROM t_event_log e JOIN t_user u ON u.lg_USER_ID = e.lg_USER_ID WHERE u.str_LOGIN = 'e2e' AND e.dt_CREATED >= '" + DEBUT + "' AND e.typeLog = 51 AND e.str_TABLE_CONCERN = 't_famille' AND e.str_DETAIL LIKE '%(" + cip + ")'"
      + " AND e.str_DESCRIPTION LIKE 'Sous seuil, à décider : 1 produit(s) " + mot + " : %(" + cip + ") référence%'");
    const jl = [journal('remis dans une nouvelle suggestion', P[0].cip), journal('reporté(s) de 7 jours', P[1].cip), journal('marqué(s) « ne plus suggérer »', P[2].cip)];
    ok('Journal : chaque décision (remettre, reporter, ne plus suggérer) laisse une ligne au nom de l\'utilisateur, avec le produit', jl.join('') === '111', jl.join(' / '));

    /* ----- 6. produits couverts, puis decouverts ----- */
    r = await chercher(P[3].cip);
    const r5 = await chercher(P[4].cip);
    ok('Un produit dans une suggestion en cours, ou dans une commande non reçue, n\'est pas dans la liste', r.lignes.length === 0 && r5.lignes.length === 0 && !dansListe(P[3].id) && !dansListe(P[4].id), r.vide);
    const fenDecisions = await p.evaluate(() => window.e2eFenetres.slice());
    await bouton('fermer').click();
    await p.waitForFunction(() => !document.querySelector('.ss-fenetre'), null, { timeout: 10000 });
    /* la ligne de suggestion du produit 1 est retiree, la commande du produit 5 supprimee (appel de leur bouton) */
    const rl = await api('DELETE', '../api/v1/suggestion/item/' + cree[0]);
    const rc = await api('DELETE', '../api/v1/commande/order/' + CMD);
    /* la suggestion du produit 4 est supprimee a l'ecran : icone « Supprimer » de sa ligne, puis confirmation dans la ligne */
    await p.click('#rechecher-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type(REF, { delay: 20 }); await p.keyboard.press('Enter');
    const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: REF }).first();
    await rangee.waitFor({ timeout: 30000 });
    await rangee.locator('img[data-qtip="Supprimer"], .x-action-col-icon[data-qtip="Supprimer"]').first().click({ timeout: 10000 });
    const confirmer = p.locator('.prestige-confirmer-icone').first();
    await confirmer.waitFor({ timeout: 10000 });
    await p.waitForTimeout(600);
    const sup = p.waitForResponse((x) => /suggestion\/suggestion\//.test(x.url()), { timeout: 30000 });
    await confirmer.click();
    await sup;
    /* l'écran existant annonce « Opération terminée » : on valide, puis on ne compte plus que les fenêtres des décisions */
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 15000 });
    await p.evaluate(() => { window.e2eFenetres = []; });
    ok('Préparation : ligne retirée, commande et suggestion supprimées', rl.http < 300 && rc.http < 300 && ligneRemise(P[0].id) === '' && q("SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '" + SUGG + "'") === '0' && q("SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '" + CMD + "'") === '0', rl.http + ' / ' + rc.http);
    a = attendu();
    await p.waitForFunction((n) => { const x = Ext.ComponentQuery.query('#btnSousSeuil')[0]; return x && x.getText() === 'Sous seuil, à décider' + (n ? ' (' + n + ')' : ''); }, a.vendus30, { timeout: 30000 }).catch(() => null);
    await p.click('#rechecher-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.keyboard.press('Enter');
    await apres(() => b.click());
    await apres(() => bouton('tous').click());
    const raisons = {};
    for (const [i, motif] of [[0, 'Retiré d\'une suggestion'], [3, 'Suggestion supprimée'], [4, 'Commande supprimée']]) {
      const x = await chercher(P[i].cip);
      raisons[motif] = x.lignes.length === 1 && x.lignes[0].id === P[i].id ? x.lignes[0].c[7] : 'absent';
    }
    ok('Le produit retiré d\'une suggestion revient dans la liste, avec sa raison et sa date', /^Retiré d'une suggestion\s*le \d\d\/\d\d\/\d{4}/.test(raisons['Retiré d\'une suggestion']), raisons['Retiré d\'une suggestion']);
    ok('Le produit d\'une suggestion supprimée en entier revient dans la liste, avec sa raison', /^Suggestion supprimée\s*le \d\d\/\d\d\/\d{4}/.test(raisons['Suggestion supprimée']), raisons['Suggestion supprimée']);
    ok('Le produit d\'une commande non reçue supprimée revient dans la liste, avec sa raison', /^Commande supprimée\s*le \d\d\/\d\d\/\d{4}/.test(raisons['Commande supprimée']), raisons['Commande supprimée']);
    /* ----- 8. relecture du 09/12 : quatre défauts reproduits avant correction ----- */
    /* 8a. une requête forgée ne décide pas d'un produit qui n'est pas dans la liste (stock au-dessus du seuil) */
    const HORS = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' WHERE f.str_STATUT = 'enable' AND f.bool_SUGGERABLE = 1 AND IFNULL(f.bool_RESERVE, 0) = 0 AND f.int_SEUIL_MIN > 0 AND s.int_NUMBER_AVAILABLE > f.int_SEUIL_MIN + 5 AND f.lg_FAMILLE_ID NOT IN (SELECT lg_FAMILLE_ID FROM t_sous_seuil_report) ORDER BY f.lg_FAMILLE_ID LIMIT 1");
    const forge = await p.evaluate(async (id) => { const post = (c, corps) => fetch('../api/v1/sous-seuil/' + c, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corps) }).then((x) => x.json());
      return [await post('ne-plus-suggerer', { ids: [id] }), await post('reporter', { ids: [id], jours: 7 })]; }, HORS);
    const apresForge = q("SELECT CONCAT(IFNULL(f.bool_SUGGERABLE, 1), (SELECT COUNT(*) FROM t_sous_seuil_report r WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID)) FROM t_famille f WHERE f.lg_FAMILLE_ID = '" + HORS + "'");
    exec("UPDATE t_famille SET bool_SUGGERABLE = 1 WHERE lg_FAMILLE_ID = '" + HORS + "' AND bool_SUGGERABLE = 0; DELETE FROM t_sous_seuil_report WHERE lg_FAMILLE_ID = '" + HORS + "'");
    ok('Une requête forgée sur un produit au-dessus de son seuil ne change ni sa fiche ni ses reports', !!HORS && apresForge === '10' && forge.every((x) => x.traites === 0), apresForge + ' ' + JSON.stringify(forge));
    /* 8b. la liste du diagnostic compare le même stock que la vente : rayon, plus la réserve si le produit y est géré */
    const diag = await p.evaluate(() => fetch('../api/v1/suggestion/diagnostic?manques=1&start=0&limit=1').then((x) => x.json()));
    const diagBase = Number(q("SELECT COUNT(*) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' WHERE f.int_SEUIL_MIN IS NOT NULL AND f.str_STATUT NOT IN ('disable', 'delete')"
      + " AND s.int_NUMBER_AVAILABLE + IF(f.bool_RESERVE = 1, IFNULL((SELECT SUM(r.int_NUMBER) FROM t_type_stock_famille r WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '2' AND r.str_STATUT = 'enable'), 0), 0) " + OP + ' f.int_SEUIL_MIN'
      + " AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND d.str_STATUT IN ('auto', 'is_Process') AND so.str_STATUT = 'auto')"));
    ok('Diagnostic : la liste des produits au seuil suit la règle de la vente (réserve comprise)', diag.total === diagBase, diag.total + ' listé(s) pour ' + diagBase + ' selon la règle');
    /* 8c. une lecture lente partie avant la dernière recherche ne remplace pas son résultat */
    await p.route(/sous-seuil\/liste\?.*query=ZZLENT/, async (route) => { await new Promise((f) => setTimeout(f, 2500)); route.continue(); });
    await p.click(F + ' input[data-recherche]'); await p.keyboard.press('Control+A'); await p.keyboard.type('ZZLENT', { delay: 10 }); await p.keyboard.press('Enter');
    await p.click(F + ' input[data-recherche]'); await p.keyboard.press('Control+A'); await p.keyboard.type(P[0].cip, { delay: 10 }); await p.keyboard.press('Enter');
    await p.waitForTimeout(5000);
    r = await lu();
    await p.unroute(/sous-seuil\/liste\?.*query=ZZLENT/);
    ok('Deux recherches de suite : la fenêtre montre la dernière, même si la première répond après', r.lignes.length === 1 && r.lignes[0].id === P[0].id, r.lignes.length + ' ligne(s) ' + r.vide);
    /* 8d (28/12). toutes les pages cochées d'un clic : tous traités, par envois successifs. Une recherche d'une centaine
     * de produits et 20 par envoi : la base est partagée, on ne reporte pas toute la liste. */
    const nb = (t) => Number(q('SELECT COUNT(*) ' + REGLE + " AND (f.int_CIP LIKE '%" + t + "%' OR f.str_NAME LIKE '%" + t + "%')"));
    const T = ['417', '825', '333', '34', '27', '80', '341', '26', '84', '12', '3'].map((t) => ({ t, n: nb(t) })).find((x) => x.n > 50 && x.n <= 200);
    ok('Jeu d\'essai : une recherche de 51 à 200 produits existe', !!T, T && T.t + ' : ' + T.n);
    if (T) {
      await chercher(T.t);
      const ids = p.waitForResponse((x) => /sous-seuil\/produits/.test(x.url()), { timeout: 60000 });
      await p.locator(F + ' input[data-action="tout"]').click(); await ids; await p.waitForTimeout(300);
      const coches = (await lu()).compte;
      await p.evaluate(() => { testextjs.view.commandemanagement.suggestion.SousSeuilFenetre.MAX = 20; });
      await p.selectOption(F + ' select[data-report]', '7');
      const actifs = () => Number(q('SELECT COUNT(*) FROM t_sous_seuil_report WHERE dt_JUSQUAU > CURDATE()')), reportsAvant = actifs();
      d = await deuxClics('reporter');
      await p.evaluate(() => { testextjs.view.commandemanagement.suggestion.SousSeuilFenetre.MAX = 200; });
      ok('Case de l\'en-tête : les produits de toutes les pages sont cochés, puis tous reportés en plusieurs envois', coches.indexOf(T.n + ' produit(s) coché(s), toutes les pages') === 0 && d.r.message === T.n + ' produit(s) reporté(s) de 7 jours.' && /^Cochez/.test(d.r.compte) && d.r.lignes.length === 0
        && actifs() - reportsAvant === T.n, coches + ' / ' + d.r.message + ' / ' + d.r.compte);
    }
    await p.keyboard.press('Escape');
    ok('Échap ferme la fenêtre', await p.waitForFunction(() => !document.querySelector('.ss-fenetre'), null, { timeout: 5000 }).then(() => true, () => false));
    const fen = await p.evaluate(() => window.e2eFenetres);
    ok('Aucune fenêtre surgissante pendant les décisions ni à la relecture', fenDecisions.length === 0 && fen.length === 0, fenDecisions.concat(fen).join(' / '));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.slice(0, 3).join(' / '));
  } catch (e) { ok('Test mené jusqu\'au bout', false, String(e.message).split('\n')[0]); }
  await sess.b.close();
  restaurer(JSON.parse(fs.readFileSync(ETAT, 'utf8'))); fs.unlinkSync(ETAT);
  const reste = q("SELECT CONCAT((SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '" + SUGG + "'), (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '" + CMD + "'),"
    + ' (SELECT COUNT(*) FROM t_sous_seuil_report WHERE lg_FAMILLE_ID IN (' + P.map((x) => "'" + x.id + "'").join(',') + ')),'
    + ' (SELECT COUNT(*) FROM t_famille WHERE (' + P.map((x) => "(lg_FAMILLE_ID = '" + x.id + "' AND int_SEUIL_MIN = " + x.seuil + ' AND IFNULL(bool_SUGGERABLE, 1) = 1)').join(' OR ') + ')))');
  ok('Jeu d\'essai retiré : seuils et fiches remis, ni suggestion, ni commande, ni report', reste === '0005', reste);
  const traces = q("SELECT COUNT(*) FROM t_event_log e JOIN t_user u ON u.lg_USER_ID = e.lg_USER_ID WHERE u.str_LOGIN = 'e2e' AND e.typeLog = 51 AND e.str_DESCRIPTION LIKE 'Sous seuil, à décider : %'");
  ok("Jeu d'essai retiré : aucune ligne de journal du test ne reste", traces === '0', traces);
  process.exit(A.bilan() ? 1 : 0);
})();
