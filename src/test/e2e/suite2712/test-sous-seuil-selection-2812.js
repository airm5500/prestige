/* 28/12 : « SOUS SEUIL, A DECIDER » : pied, en-tetes, filtre par raison, toutes les pages, nouvelle suggestion.
 *
 * Demande de l'officine : le message du pied passait sous les boutons ; les en-tetes etaient mal alignes ; la case de
 * l'en-tete ne cochait que la page ; pas de filtre par raison ; les produits remis se melangeaient a la suggestion
 * automatique deja ouverte.
 *
 * Vrai chemin : clics dans l'ecran des suggestions, 1280 x 600. Jeu d'essai : 4 produits en stock d'un meme grossiste et
 * 1 d'un autre, seuil monte au-dessus du stock ; tout est remis en etat a la fin, et au lancement suivant apres une
 * coupure (fichier d'etat). Ne supprime que les lignes de ses 5 produits.
 * Lancement seul : node src/test/e2e/suite2712/test-sous-seuil-selection-2812.js
 */
const fs = require('fs'), os = require('os'), path = require('path');
const A = require('../audits/commun');
const { ok, q, exec } = A;
const ETAT = path.join(os.tmpdir(), 'e2e-sous-seuil-2812-' + A.ENV_E2E.BASE + '.json');
const F = '.ss-fenetre';
const liste = (ids) => ids.map((x) => "'" + x + "'").join(',');

function restaurer() {
  if (!fs.existsSync(ETAT)) { return; }
  const e = JSON.parse(fs.readFileSync(ETAT, 'utf8')), ids = liste(e.produits.map((x) => x.id));
  exec('DELETE d FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID'
    + " WHERE d.lg_FAMILLE_ID IN (" + ids + ") AND d.dt_CREATED >= '" + e.debut + "';"
    + " DELETE so FROM t_suggestion_order so WHERE (so.str_COMMENTAIRE LIKE 'Sous seuil, à décider du %' OR so.str_STATUT = 'auto') AND so.dt_CREATED >= '" + e.debut + "'"
    + ' AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = so.lg_SUGGESTION_ORDER_ID);'
    + " DELETE FROM t_sous_seuil_report WHERE lg_FAMILLE_ID IN (" + ids + ") AND dt_CREATED >= '" + e.debut + "';"
    + " DELETE FROM t_event_log WHERE dt_CREATED >= '" + e.debut + "' AND str_DESCRIPTION LIKE 'Sous seuil, à décider : %' AND lg_USER_ID IN (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = 'e2e');");
  e.produits.forEach((x) => exec('UPDATE t_famille SET int_SEUIL_MIN = ' + x.seuil + " WHERE lg_FAMILLE_ID = '" + x.id + "' AND int_SEUIL_MIN = " + (x.stock + 5)));
  fs.unlinkSync(ETAT);
}

/* regle et raison ecrites ici a part du code */
const OPTION = q("SELECT IFNULL(MAX(TRIM(str_VALUE)), '<=') FROM t_parameters WHERE str_KEY = 'KEY_OPTION_SUGGESTION'") || '<=';
const OP = OPTION === '=' ? '=' : OPTION === '<' ? '<' : '<=';
const STOCK = "IFNULL(s.int_NUMBER_AVAILABLE, 0) + IF(IFNULL(f.bool_RESERVE, 0) = 1, GREATEST(0, IFNULL((SELECT SUM(r.int_NUMBER) FROM t_type_stock_famille r WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '2' AND r.str_STATUT = 'enable'), 0)), 0)";
const LISTE = 'SELECT f.lg_FAMILLE_ID id, ' + STOCK + ' stock, g.str_LIBELLE grossiste, (SELECT MAX(x.dt_CREATED) FROM t_preenregistrement_detail x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) vente,'
  + " (SELECT MAX(r.dt_RETRAIT) FROM t_suggestion_ligne_retiree r WHERE r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.dt_RAMENE IS NULL) retrait,"
  + ' f.lg_FAMILLE_ID IN (SELECT pd.lg_FAMILLE_ID FROM t_preenregistrement_detail pd JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = pd.lg_PREENREGISTREMENT_ID'
  + " WHERE p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.dt_UPDATED >= NOW() - INTERVAL 30 DAY GROUP BY pd.lg_FAMILLE_ID HAVING SUM(pd.int_QUANTITY) > 0) vendu"
  + " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID"
  + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND IFNULL(f.bool_SUGGERABLE, 1) = 1 AND f.int_SEUIL_MIN IS NOT NULL AND " + STOCK + ' ' + OP + ' f.int_SEUIL_MIN'
  + ' AND f.lg_FAMILLE_ID NOT IN (SELECT d.lg_FAMILLE_ID FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID'
  + " WHERE so.str_STATUT IN ('auto', 'pending', 'is_Process') OR (so.str_STATUT = 'commandee' AND so.dt_COMMANDEE >= NOW() - INTERVAL 15 DAY))"
  + " AND f.lg_FAMILLE_ID NOT IN (SELECT od.lg_FAMILLE_ID FROM t_order_detail od JOIN t_order o ON o.lg_ORDER_ID = od.lg_ORDER_ID WHERE o.recu = 0 AND o.str_STATUT IN ('is_Process', 'pharma', 'passed'))"
  + ' AND f.lg_FAMILLE_ID NOT IN (SELECT p.lg_FAMILLE_ID FROM t_sous_seuil_report p WHERE p.dt_JUSQUAU > CURDATE())';
function raisons(vendus) {
  const r = {};
  q("SELECT CONCAT(IF(t.retrait IS NOT NULL AND (t.vente IS NULL OR t.retrait >= t.vente), 'RETRAIT', IF(t.grossiste IS NULL, 'SANS_GROSSISTE', IF(t.stock <= 0, 'RUPTURE', 'AUCUNE'))), '|', COUNT(*)) FROM (" + LISTE + ') t'
    + (vendus ? ' WHERE t.vendu' : '') + " GROUP BY SUBSTRING_INDEX(IF(t.retrait IS NOT NULL AND (t.vente IS NULL OR t.retrait >= t.vente), 'RETRAIT', IF(t.grossiste IS NULL, 'SANS_GROSSISTE', IF(t.stock <= 0, 'RUPTURE', 'AUCUNE'))), '|', 1)")
    .split(/\r?\n/).filter(Boolean).forEach((l) => { const [k, n] = l.split('|'); r[k] = Number(n); });
  return r;
}
const somme = (r) => Object.values(r).reduce((a, b) => a + b, 0);

(async () => {
  restaurer();
  const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
  const choix = (cond, n) => q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, f.int_SEUIL_MIN, f.lg_GROSSISTE_ID) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
    + " WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 AND IFNULL(f.bool_SUGGERABLE, 1) = 1 AND IFNULL(f.bool_RESERVE, 0) = 0 AND f.lg_CODE_GESTION_ID IS NULL AND s.int_NUMBER_AVAILABLE BETWEEN 10 AND 400"
    + " AND f.int_CIP REGEXP '^[0-9]{7,13}$' AND f.int_SEUIL_MIN < s.int_NUMBER_AVAILABLE AND f.lg_FAMILLE_ID NOT IN (SELECT lg_FAMILLE_ID FROM t_suggestion_order_details) AND f.lg_FAMILLE_ID NOT IN (SELECT lg_FAMILLE_ID FROM t_sous_seuil_report)"
    + ' AND f.lg_FAMILLE_ID NOT IN (SELECT od.lg_FAMILLE_ID FROM t_order_detail od JOIN t_order o ON o.lg_ORDER_ID = od.lg_ORDER_ID WHERE o.recu = 0) AND ' + cond + ' ORDER BY f.str_NAME DESC LIMIT ' + n)
    .split(/\r?\n/).filter(Boolean).map((l) => { const [id, cip, stock, seuil, grossiste] = l.split('|'); return { id, cip, stock: Number(stock), seuil: Number(seuil), grossiste }; });
  /* le grossiste qui a une suggestion automatique ouverte : c'est la que les produits se melangeaient */
  const G = q("SELECT f.lg_GROSSISTE_ID FROM t_famille f JOIN t_suggestion_order so ON so.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND so.str_STATUT = 'auto' WHERE f.str_STATUT = 'enable' GROUP BY 1 ORDER BY COUNT(DISTINCT f.lg_FAMILLE_ID) DESC LIMIT 1")
    || q("SELECT lg_GROSSISTE_ID FROM t_famille WHERE str_STATUT = 'enable' AND lg_GROSSISTE_ID IS NOT NULL GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1");
  const P = choix("f.lg_GROSSISTE_ID = '" + G + "'", 4).concat(choix("f.lg_GROSSISTE_ID <> '" + G + "'", 1));
  if (P.length !== 5) { console.log('FATAL : produits insuffisants (' + P.length + ')'); process.exit(1); }
  fs.writeFileSync(ETAT, JSON.stringify({ debut, produits: P }));
  P.forEach((x) => exec('UPDATE t_famille SET int_SEUIL_MIN = ' + (x.stock + 5) + " WHERE lg_FAMILLE_ID = '" + x.id + "'"));
  const autos = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(so.lg_SUGGESTION_ORDER_ID, ':', (SELECT CONCAT(COUNT(*), '/', IFNULL(SUM(d.int_NUMBER), 0)) FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = so.lg_SUGGESTION_ORDER_ID)) ORDER BY 1), '') FROM t_suggestion_order so WHERE so.str_STATUT = 'auto' AND so.lg_GROSSISTE_ID IN (" + liste([G, P[4].grossiste]) + ')');
  const stocks = () => q("SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY 1) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (" + liste(P.map((x) => x.id)) + ')');
  const sess = await A.connecter();
  const { p } = sess;
  const lu = () => p.evaluate(() => { const d = document.querySelector('.ss-fenetre'), t = (s) => { const e = d.querySelector(s); return e ? e.textContent.trim() : ''; }, tete = d.querySelector('input[data-action="tout"]');
    return { vendus: t('[data-action="vendus"]'), tous: t('[data-action="tous"]'), page: t('[data-page]'), message: t('[data-message]'), compte: t('[data-compte]'), tete: tete ? [tete.checked, tete.indeterminate].join() : '',
      raisons: Array.from(d.querySelectorAll('select[data-raison] option')).map((o) => ({ v: o.value, t: o.textContent })),
      lignes: Array.from(d.querySelectorAll('tr[data-ligne]')).map((tr) => ({ id: tr.getAttribute('data-ligne'), coche: tr.querySelector('input').checked, c: Array.from(tr.children).map((td) => td.textContent.trim()) })) }; });
  const apres = async (geste) => { const rep = p.waitForResponse((r) => /sous-seuil\/liste/.test(r.url()), { timeout: 120000 }); await geste(); await rep; await p.waitForTimeout(400); return lu(); };
  const chercher = (t) => apres(async () => { await p.click(F + ' input[data-recherche]'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); if (t) { await p.keyboard.type(t, { delay: 15 }); } await p.keyboard.press('Enter'); });
  const bouton = (a) => p.locator(F + ' button[data-action="' + a + '"]').first();
  const tout = async () => { const r = p.waitForResponse((x) => /sous-seuil\/produits/.test(x.url()), { timeout: 60000 }); await p.locator(F + ' input[data-action="tout"]').click(); await r; await p.waitForTimeout(300); return lu(); };
  /* aucun texte du pied ne touche un bouton, chaque texte tient dans sa zone */
  const pied = () => p.evaluate(() => { const d = document.querySelector('.ss-fenetre .vc-pied'), z = d.getBoundingClientRect(), rect = (n) => { const g = document.createRange(); g.selectNodeContents(n); return Array.from(g.getClientRects()); };
    const boutons = Array.from(d.querySelectorAll('button, select')).map((b) => b.getBoundingClientRect());
    const textes = Array.from(d.querySelectorAll('[data-message], [data-compte]')).flatMap((e) => { const c = e.getBoundingClientRect(); return rect(e).filter((r) => r.top < c.bottom - 1 && r.bottom > c.top + 1).map((r) => ({ left: r.left, right: r.right, top: Math.max(r.top, c.top), bottom: Math.min(r.bottom, c.bottom) })); });
    return { touche: textes.filter((t) => boutons.some((b) => t.left < b.right && t.right > b.left && t.top < b.bottom && t.bottom > b.top)).length, dehors: textes.filter((t) => t.right > z.right + 1 || t.left < z.left - 1).length, bas: z.bottom <= innerHeight, n: textes.length }; });
  try {
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}));
    const b = p.locator('.x-btn').filter({ visible: true, hasText: 'Sous seuil, à décider' }).first();
    await b.waitFor({ timeout: 30000 });
    let r = await apres(() => b.click());

    /* 1. en-tetes : une ligne, alignes sur leur colonne */
    const tetes = await p.evaluate(() => { const g = (n) => { const x = document.createRange(); x.selectNodeContents(n); return x.getBoundingClientRect(); }, l = document.querySelector('.ss-fenetre tr[data-ligne]');
      return Array.from(document.querySelectorAll('.ss-fenetre th')).slice(1).map((th, i) => { const td = l.children[i + 1], a = g(th), c = g(td), droite = getComputedStyle(td).textAlign === 'right'; return { t: th.textContent, h: Math.round(a.height), ecart: Math.round(droite ? a.right - c.right : a.left - c.left), coupe: th.scrollWidth > th.clientWidth + 1 }; }); });
    ok('En-têtes : sur une seule ligne, entiers, alignés sur leur colonne', tetes.length === 7 && tetes.every((t) => t.h <= 20 && Math.abs(t.ecart) <= 8 && !t.coupe), JSON.stringify(tetes));

    /* 2. filtre par raison = base, avec et sans le filtre des ventes */
    for (const vendus of [true, false]) {
      r = await apres(() => bouton(vendus ? 'vendus' : 'tous').click());
      const base = raisons(vendus), lues = {}, faux = [];
      r.raisons.slice(1).forEach((x) => { const n = Number((x.t.match(/\((\d+)\)$/) || [])[1]), k = ['RUPTURE', 'AUCUNE', 'SANS_GROSSISTE'].includes(x.v) ? x.v : 'RETRAIT'; lues[k] = (lues[k] || 0) + n; });
      ok((vendus ? 'Vendus depuis 30 jours' : 'Tous') + ' : le nombre de chaque raison est celui de la base, la somme est le total', JSON.stringify(Object.entries(lues).sort()) === JSON.stringify(Object.entries(base).sort()) && new RegExp('· ' + somme(base) + ' produit').test(r.page), JSON.stringify(lues) + ' / base ' + JSON.stringify(base) + ' / ' + r.page);
      for (const x of r.raisons.slice(1)) {
        const f = await apres(() => p.selectOption(F + ' select[data-raison]', x.v)), n = Number(x.t.match(/\((\d+)\)$/)[1]);
        const attendu = { RUPTURE: (l) => /^En rupture, hors suggestion/.test(l.c[7]) && Number(l.c[3]) <= 0, AUCUNE: (l) => /^Dans aucune suggestion/.test(l.c[7]) && Number(l.c[3]) > 0 }[x.v] || ((l) => l.c[7].indexOf(x.t.replace(/ \(\d+\)$/, '')) === 0);
        if (!(f.lignes.length === Math.min(50, n) && f.lignes.every(attendu) && new RegExp('· ' + n + ' produit').test(f.page))) { faux.push(x.t + ' → ' + f.page + ' ' + (f.lignes.find((l) => !attendu(l)) || { c: [] }).c[7]); }
      }
      ok((vendus ? 'Vendus depuis 30 jours' : 'Tous') + ' : chaque raison choisie ne montre que ses produits', r.raisons.length > 1 && !faux.length, faux.join(' ; ') || r.raisons.slice(1).map((x) => x.t).join(', '));
      await apres(() => p.selectOption(F + ' select[data-raison]', ''));
    }

    /* 3. la case de l'en-tete coche toutes les pages de la liste filtree */
    r = await tout();
    const total = somme(raisons(false));
    ok('Case de l\'en-tête : tous les produits de toutes les pages', r.compte.indexOf(total + ' produit(s) coché(s), toutes les pages') === 0 && r.tete === 'true,false', r.compte);
    if (total > 50) { r = await apres(() => bouton('suivant').click()); ok('Page 2 : ses lignes sont cochées elles aussi', r.lignes.length > 0 && r.lignes.every((l) => l.coche) && r.tete === 'true,false', r.page); }
    await p.locator(F + ' input[data-produit]').first().click(); r = await lu();
    ok('Une ligne décochée : un produit de moins, la case de l\'en-tête passe en « partiel »', r.compte.indexOf((total - 1) + ' produit(s) coché(s). ') === 0 && r.tete === 'false,true', r.compte + ' ' + r.tete);
    /* sans recocher : le reste de la selection en masse ne doit pas survivre au changement de liste */
    r = await apres(() => bouton('vendus').click());
    ok('Autre liste : la sélection de toutes les pages est retirée, et le pied le dit', /^Cochez/.test(r.compte) && /La liste a changé/.test(r.message) && r.lignes.every((l) => !l.coche), r.compte + ' / ' + r.message);
    r = await tout(); await p.locator(F + ' input[data-action="tout"]').click(); r = await lu();
    ok('Second clic sur la case : tout est décoché', /^Cochez/.test(r.compte) && r.lignes.every((l) => !l.coche), r.compte);

    /* 4. remettre : nouvelle suggestion par grossiste, en plusieurs envois (2 par envoi pour l'essai) */
    await apres(() => bouton('tous').click());
    const avant = autos(), stockAvant = stocks(), proposee = {};
    await p.evaluate(() => { testextjs.view.commandemanagement.suggestion.SousSeuilFenetre.MAX = 2; });
    for (const x of P) { const y = await chercher(x.cip); const l = y.lignes.find((z) => z.id === x.id); proposee[x.id] = l && l.c[6]; await p.locator(F + ' input[data-produit="' + x.id + '"]').click(); }
    const envois = []; p.on('request', (x) => { if (/sous-seuil\/remettre/.test(x.url())) { envois.push(x.postDataJSON()); } });
    await bouton('remettre').click(); await p.waitForTimeout(600);
    r = await apres(() => bouton('remettre').click());
    await p.evaluate(() => { testextjs.view.commandemanagement.suggestion.SousSeuilFenetre.MAX = 200; });
    const sugg = q("SELECT CONCAT_WS('|', so.str_REF, so.str_STATUT, so.lg_GROSSISTE_ID, g.str_LIBELLE, so.str_COMMENTAIRE, COUNT(*)) FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID JOIN t_grossiste g ON g.lg_GROSSISTE_ID = so.lg_GROSSISTE_ID"
      + ' WHERE d.lg_FAMILLE_ID IN (' + liste(P.map((x) => x.id)) + ') GROUP BY so.lg_SUGGESTION_ORDER_ID').split(/\r?\n/).filter(Boolean).map((l) => l.split('|'));
    ok('Cinq produits, trois envois : une seule nouvelle suggestion par grossiste (4 et 1 produits)', envois.length === 3 && sugg.length === 2 && sugg.every((s) => s[1] === 'is_Process' && /^Sous seuil, à décider du \d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(s[4]) && Number(s[5]) === (s[2] === G ? 4 : 1)), envois.length + ' envois ; ' + sugg.map((s) => s.join(' ')).join(' ; '));
    ok('Le pied nomme chaque suggestion, son grossiste et son nombre de produits', /^5 produit\(s\) remis en suggestion, dans 2 nouvelles suggestions : /.test(r.message) && sugg.every((s) => r.message.indexOf(s[3] + ' (' + s[0] + ', ' + s[5] + ' produit(s))') > 0), r.message);
    const qte = Object.fromEntries(q('SELECT CONCAT(lg_FAMILLE_ID, \'|\', int_NUMBER, \'|\', int_PRICE = int_NUMBER * int_PAF_DETAIL) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (' + liste(P.map((x) => x.id)) + ')').split(/\r?\n/).filter(Boolean).map((l) => [l.split('|')[0], l.split('|').slice(1).join()]));
    ok('Quantité de chaque ligne = « Qté proposée » de l\'écran, montant = quantité × prix d\'achat', P.every((x) => qte[x.id] === proposee[x.id] + ',1'), JSON.stringify(qte));
    ok('Bilan : les suggestions automatiques et le stock ne changent pas', autos() === avant && stocks() === stockAvant, avant);
    ok('Journal : les cinq produits, au nom de l\'utilisateur', q("SELECT IFNULL(SUM(CAST(SUBSTRING_INDEX(SUBSTRING_INDEX(str_DESCRIPTION, 'à décider : ', -1), ' ', 1) AS UNSIGNED)), 0) FROM t_event_log WHERE dt_CREATED >= '" + debut + "' AND str_DESCRIPTION LIKE 'Sous seuil, à décider : %remis dans une nouvelle suggestion%' AND lg_USER_ID IN (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = 'e2e')") === '5');

    /* 4 bis. le chemin de la vente (meme calcul) : un produit deja remis n'entre pas en plus dans l'automatique */
    const vente = (ids) => p.evaluate((l) => fetch('../api/v1/suggestion/diagnostic/creer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(l) }).then((x) => x.text()), ids);
    const lignes = (id) => q("SELECT GROUP_CONCAT(so.str_STATUT ORDER BY 1) FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE d.lg_FAMILLE_ID = '" + id + "'");
    const rep1 = await vente([P[0].id]), sansDouble = lignes(P[0].id);
    exec("UPDATE t_suggestion_order so JOIN t_suggestion_order_details d ON d.lg_SUGGESTION_ORDER_ID = so.lg_SUGGESTION_ORDER_ID SET so.dt_CREATED = so.dt_CREATED - INTERVAL 16 DAY WHERE d.lg_FAMILLE_ID = '" + P[4].id + "'");
    const rep2 = await vente([P[4].id]), apres16 = lignes(P[4].id);
    exec("UPDATE t_suggestion_order so JOIN t_suggestion_order_details d ON d.lg_SUGGESTION_ORDER_ID = so.lg_SUGGESTION_ORDER_ID SET so.dt_CREATED = so.dt_CREATED + INTERVAL 16 DAY WHERE so.str_STATUT = 'is_Process' AND d.lg_FAMILLE_ID = '" + P[4].id + "'");
    ok('Produit déjà remis : la règle de la vente ne l\'ajoute pas une seconde fois', sansDouble === 'is_Process', sansDouble + ' ' + rep1);
    ok('Suggestion oubliée depuis plus de 15 jours : le produit redevient suggérable', apres16 === 'auto,is_Process', apres16 + ' ' + rep2);

    /* 4 ter. nombre de jours reglable (KEY_SOUS_SEUIL_JOURS) : 0, 1, 15, 30, vide ; l'ecran annonce la valeur */
    const CLE = 'KEY_SOUS_SEUIL_JOURS', reglage = q("SELECT IFNULL(str_VALUE, '') FROM t_parameters WHERE str_KEY = '" + CLE + "'");
    ok('Réglage livré à 15 jours', reglage === '15', reglage);
    const vieillir = (j) => exec("UPDATE t_suggestion_order so JOIN t_suggestion_order_details d ON d.lg_SUGGESTION_ORDER_ID = so.lg_SUGGESTION_ORDER_ID SET so.dt_CREATED = NOW() - INTERVAL " + (j * 1440 + 5) + " MINUTE WHERE so.str_STATUT = 'is_Process' AND d.lg_FAMILLE_ID = '" + P[3].id + "'");
    const vus = [];
    try {
      /* [reglage, age de la suggestion en jours, entre dans l'automatique] */
      for (const [v, age, attendu] of [['0', 0, true], ['1', 0, false], ['1', 1, true], ['15', 14, false], ['15', 15, true], ['30', 29, false], ['30', 30, true], ['', 14, false]]) {
        exec("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + CLE + "'"); vieillir(age);
        await vente([P[3].id]);
        const entre = lignes(P[3].id).indexOf('auto') >= 0;
        vus.push([v || 'vide', age, entre, entre === attendu]);
        exec("DELETE d FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE so.str_STATUT = 'auto' AND d.dt_CREATED >= '" + debut + "' AND d.lg_FAMILLE_ID = '" + P[3].id + "'");
      }
      ok('Réglage 0, 1, 15, 30 ou vide : le produit revient dans l\'automatique au bon jour, jamais avant', vus.every((x) => x[3]), JSON.stringify(vus));
      const annonce = async (v) => { exec("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + CLE + "'"); return p.evaluate(() => fetch('../api/v1/sous-seuil/compteur').then((x) => x.json())); };
      const a30 = await annonce('30'), a0 = await annonce('0');
      ok('Le serveur annonce à l\'écran la valeur réglée', a30.joursSansDoublon === 30 && a0.joursSansDoublon === 0, a30.joursSansDoublon + ' ' + a0.joursSansDoublon);
    } finally { exec("UPDATE t_parameters SET str_VALUE = '" + (reglage || '15') + "' WHERE str_KEY = '" + CLE + "'"); vieillir(0); }

    /* 5. pied : message long (une vingtaine de grossistes), rien ne se chevauche */
    let z = await pied();
    ok('Pied : le message ne passe ni sous les boutons ni hors de la fenêtre', z.n > 0 && !z.touche && !z.dehors && z.bas, JSON.stringify(z));
    await p.evaluate(() => { const w = Ext.ComponentQuery.query('sousseuilfenetre')[0]; w.ecrire(Array.from({ length: 22 }, (_, i) => 'FOURNISSEUR DIVERS ' + i + ' (REF_496271' + i + ', 12 produit(s))').join(', ')); });
    z = await pied();
    const lisible = await p.evaluate(() => { const m = document.querySelector('.ss-fenetre [data-message]'); return m.scrollHeight <= m.clientHeight + 1 || getComputedStyle(m).overflowY === 'auto'; });
    ok('Pied : même avec 22 grossistes, aucun chevauchement et tout le message peut se lire', !z.touche && !z.dehors && z.bas && lisible, JSON.stringify(z));

    /* 6. deux postes au meme instant sur les memes produits : une seule ligne par produit */
    exec("DELETE d FROM t_suggestion_order_details d WHERE d.lg_FAMILLE_ID IN (" + liste(P.map((x) => x.id)) + ") AND d.dt_CREATED >= '" + debut + "'");
    const deux = await p.evaluate((ids) => Promise.all([0, 1].map(() => fetch('../api/v1/sous-seuil/remettre', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) }).then((x) => x.json()))), P.map((x) => x.id));
    ok('Deux postes en même temps : chaque produit n\'est remis qu\'une fois', q('SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (' + liste(P.map((x) => x.id)) + ')') === '5' && deux[0].ajoutes + deux[1].ajoutes === 5, deux.map((x) => x.ajoutes + ' ajoutés, ' + x.ecartes + ' écartés').join(' / '));

    /* 6 bis. fenetre fermee pendant le traitement : tous les lots partent, le resultat arrive en notification */
    exec("DELETE d FROM t_suggestion_order_details d WHERE d.lg_FAMILLE_ID IN (" + liste(P.map((x) => x.id)) + ") AND d.dt_CREATED >= '" + debut + "'");
    await p.evaluate(() => { testextjs.view.commandemanagement.suggestion.SousSeuilFenetre.MAX = 2; });
    for (const x of P) { await chercher(x.cip); const c = p.locator(F + ' input[data-produit="' + x.id + '"]'); if (!(await c.isChecked())) { await c.click(); } }
    await p.route(/sous-seuil\/remettre/, async (route) => { await new Promise((f) => setTimeout(f, 700)); await route.continue(); });
    const lots = envois.length;
    await bouton('remettre').click(); await p.waitForTimeout(600);
    const parti = p.waitForRequest((x) => /sous-seuil\/remettre/.test(x.url()), { timeout: 15000 });
    await bouton('remettre').click(); await parti;
    await bouton('fermer').click();
    const fermee = await p.locator(F).count() === 0;
    const avis = await p.waitForFunction(() => { const t = Array.from(document.querySelectorAll('body *')).filter((e) => e.children.length === 0 && /^5 produit\(s\) remis en suggestion/.test(e.textContent.trim())); return t.length ? t[0].textContent.trim() : null; }, null, { timeout: 30000 }).then((h) => h.jsonValue()).catch(() => '');
    await p.unroute(/sous-seuil\/remettre/);
    await p.evaluate(() => { testextjs.view.commandemanagement.suggestion.SousSeuilFenetre.MAX = 200; });
    ok('Fenêtre fermée pendant le traitement : les cinq produits sont remis, le résultat s\'affiche en notification', fermee && envois.length - lots === 3 && !!avis
      && q('SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (' + liste(P.map((x) => x.id)) + ')') === '5', (envois.length - lots) + ' envois ; ' + avis);

    /* 7. la suggestion se retrouve dans la liste de l'ecran, avec son commentaire */
    const ref = q("SELECT so.str_REF FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE d.lg_FAMILLE_ID = '" + P[0].id + "'");
    await p.click('#rechecher-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type(ref, { delay: 20 }); await p.keyboard.press('Enter');
    const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
    await rangee.waitFor({ timeout: 30000 });
    const texte = await rangee.innerText();
    ok('Liste des suggestions : la nouvelle suggestion y est, « Manuelle », avec son commentaire', /MANUELLE/i.test(texte) && /Sous seuil, à décider du/.test(texte), texte.replace(/\s+/g, ' ').slice(0, 160));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.slice(0, 3).join(' / '));
  } catch (e) { ok('Test mené jusqu\'au bout', false, String(e.message).split('\n')[0]); }
  await sess.b.close();
  restaurer();
  ok('Jeu d\'essai retiré : seuils remis, aucune ligne de suggestion', P.every((x) => q("SELECT int_SEUIL_MIN FROM t_famille WHERE lg_FAMILLE_ID = '" + x.id + "'") === String(x.seuil)) && q('SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (' + liste(P.map((x) => x.id)) + ')') === '0');
  process.exit(A.bilan() ? 1 : 0);
})();
