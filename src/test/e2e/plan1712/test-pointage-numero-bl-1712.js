/* PLAN DU 17/12, POINT 8 : POINTAGE BL, RECHERCHE PAR NUMERO, EN « CONTIENT ».
 *
 * Reponses de l'utilisateur (Q9) : un numero saisi se cherche sur toutes les dates, le grossiste devient facultatif.
 *
 * Par l'ecran « Pointer les BL / Avoirs » (admin, vrais clics et frappes) :
 *  - morceau de numero S choisi en base : present dans des BL d'au moins deux grossistes, dont au moins une piece
 *    hors de la periode affichee (jeu varie, verifie en precondition) ; si la base n'en a pas (base recente), le test
 *    cree 4 BL marques ZE2E (2 grossistes, montants differents, un date de deux mois), retires a la fin ;
 *  1. sans grossiste, S tape puis Entree : grille = base (BL, retours par n° de BL ou d'avoir, manquants), ligne par
 *     ligne (grossiste, type, n° BL, date BL, montant), toutes dates ; colonne Grossiste affichee ;
 *  2. grossiste G choisi, « Rechercher » : grille = base de G seul ;
 *  3. S tape en minuscules : memes pieces (insensible a la casse) ;
 *  4. « % » tape : pris a la lettre (grille = n° contenant %, en base) ;
 *  5. coherence : total BL = somme des BL de la grille, net = BL + avoirs ;
 *  6. « Imprimer » avec S : l'edition PDF part avec le numero (reponse PDF) ;
 *  7. champ vide : retour a la recherche par grossiste et periode (plus de numero dans la requete) ;
 *  8. ergonomie a 1920 x 1080, 1366 x 768 et 1280 x 600 : champ « N° BL », « Rechercher » et « Imprimer » visibles et
 *     non recouverts ; molette jusqu'a la derniere ligne de la grille ;
 *  - aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/plan1712/test-pointage-numero-bl-1712.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const SUF = String(Date.now()).slice(-4);
const MARQUE = 'ZE2E' + SUF;
/* 4 BL d'essai : G1 (deux, dont un date de deux mois), G2 (deux), montants tous differents */
function creerJeu() {
  const g = lignes(q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 2"));
  if (g.length < 2) { return null; }
  const moi = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + require('../outils/poste').LOGIN + "'");
  [[g[0], 'A', 12500, 'CURDATE() - INTERVAL 2 MONTH'], [g[0], 'B', 8300, 'CURDATE()'], [g[1], 'C', 40100, 'CURDATE()'], [g[1], 'D', 1750, 'CURDATE() - INTERVAL 1 DAY']]
    .forEach(([gr, k, ht, d], i) => exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)
      VALUES ('${MARQUE}-O${k}', '${MARQUE}${k}', 0, '${gr}', '${moi}', 'is_Closed', NOW(), NOW(), 0, 0, 0);
      INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)
      VALUES ('${MARQUE}-B${k}', '${k}${i}${MARQUE}${i}', ${d}, ${ht}, 0, ${ht}, '${MARQUE}-O${k}', 'is_Closed', NOW(), NOW(), '${moi}')`));
  return MARQUE;
}
function retirerJeu() {
  exec(`DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${MARQUE}-B%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${MARQUE}-O%'`);
}
const { ouvrirMenu, cliquer, choisir } = require('../outils/vues');

const EMP = "'1'";
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const motifSql = (s) => "'%" + s.replace(/\\/g, '\\\\\\\\').replace(/%/g, '\\\\%').replace(/_/g, '\\\\_').replace(/'/g, "''") + "%'";
/* pieces attendues, calculees en base sans periode : grossiste|type|n° BL|date BL|montant HT signe */
function attendu(s, g) {
  const m = motifSql(s), fg = g ? ` AND o.lg_GROSSISTE_ID = '${g}'` : '', fr = g ? ` AND rf.lg_GROSSISTE_ID = '${g}'` : '';
  const f = (c) => `DATE_FORMAT(${c}, '%d/%m/%Y')`;
  const BLS = `FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID
    JOIN t_grossiste gr ON gr.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID
    WHERE u.lg_EMPLACEMENT_ID = ${EMP} AND b.str_STATUT IN ('enable', 'is_Closed') AND b.str_REF_LIVRAISON LIKE ${m}${fg}`;
  return [
    ...lignes(q(`SELECT CONCAT_WS('|', gr.str_LIBELLE, 'BL', b.str_REF_LIVRAISON, ${f('b.dt_DATE_LIVRAISON')}, COALESCE(b.int_MHT, 0)) ${BLS}`)),
    ...lignes(q(`SELECT CONCAT_WS('|', gr.str_LIBELLE, 'RETOUR', IFNULL(b.str_REF_LIVRAISON, ''), ${f('COALESCE(rf.dt_AVOIR, rf.dt_DATE)')}, -ABS(COALESCE(rf.int_AVOIR_HT, rf.dl_AMOUNT, 0)))
      FROM t_retour_fournisseur rf LEFT JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = rf.lg_BON_LIVRAISON_ID JOIN t_user ru ON ru.lg_USER_ID = rf.lg_USER_ID
      JOIN t_grossiste gr ON gr.lg_GROSSISTE_ID = rf.lg_GROSSISTE_ID
      WHERE ru.lg_EMPLACEMENT_ID = ${EMP} AND rf.str_STATUT IN ('enable', 'is_Closed') AND (b.str_REF_LIVRAISON LIKE ${m} OR rf.str_REF_AVOIR LIKE ${m})${fr}`)),
    ...lignes(q(`SELECT CONCAT_WS('|', gr.str_LIBELLE, 'RECEPTION', b.str_REF_LIVRAISON, ${f('b.dt_DATE_LIVRAISON')}, -ABS(ROUND(SUM(d.int_QTE_RETURN * d.int_PAF))))
      ${BLS.replace('WHERE', 'JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID WHERE')} AND d.int_QTE_RETURN > 0
      GROUP BY b.lg_BON_LIVRAISON_ID, gr.str_LIBELLE, b.str_REF_LIVRAISON, b.dt_DATE_LIVRAISON`)),
  ].sort();
}

/* morceau S : 4 caracteres du milieu d'un n° de BL, present chez au moins deux grossistes, 3 a 60 pieces, dont une
   hors du mois en cours (la periode affichee par defaut) */
function choisirMorceau() {
  const refs = lignes(q(`SELECT b.str_REF_LIVRAISON FROM t_bon_livraison b JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID
    WHERE u.lg_EMPLACEMENT_ID = ${EMP} AND b.str_STATUT IN ('enable', 'is_Closed') AND LENGTH(b.str_REF_LIVRAISON) >= 6
    ORDER BY b.dt_CREATED DESC LIMIT 400`));
  for (const r of refs) {
    for (let i = 1; i + 4 <= r.length - 1; i++) {
      const s = r.slice(i, i + 4);
      if (/[%_\\' ]/.test(s)) { continue; }
      const st = q(`SELECT CONCAT_WS('|', COUNT(*), COUNT(DISTINCT o.lg_GROSSISTE_ID), SUM(b.dt_DATE_LIVRAISON < DATE_FORMAT(CURDATE(), '%Y-%m-01')))
        FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID
        WHERE u.lg_EMPLACEMENT_ID = ${EMP} AND b.str_STATUT IN ('enable', 'is_Closed') AND b.str_REF_LIVRAISON LIKE ${motifSql(s)}`).split('|').map(Number);
      if (st[0] >= 3 && st[0] <= 60 && st[1] >= 2 && st[2] >= 1) { return s; }
    }
  }
  return null;
}

(async () => {
  let S = choisirMorceau(), jeuCree = false;
  if (!S) { S = creerJeu(); jeuCree = !!S; }
  ok('Jeu d\'essai : morceau de n° présent chez au moins deux grossistes, dont une pièce hors du mois', !!S, S);
  const tous = S ? attendu(S, null) : [];
  const G = S ? q(`SELECT o.lg_GROSSISTE_ID FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID JOIN t_user u ON u.lg_USER_ID = b.lg_USER_ID
    WHERE u.lg_EMPLACEMENT_ID = ${EMP} AND b.str_STATUT IN ('enable', 'is_Closed') AND b.str_REF_LIVRAISON LIKE ${motifSql(S)} GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1`) : '';
  const libG = G ? q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`) : '';
  const deG = S ? attendu(S, G) : [];
  ok('Jeu varié : plusieurs montants, plusieurs grossistes, le grossiste G seul en donne moins', new Set(tous.map((x) => x.split('|')[4])).size >= 2
    && new Set(tous.map((x) => x.split('|')[0])).size >= 2 && deG.length >= 1 && deG.length < tous.length, tous.length + ' / ' + deG.length);
  const menu = q("SELECT str_DESCRIPTION FROM t_sous_menu WHERE str_COMPOSANT = 'pointagebl' LIMIT 1");
  const { b, p, erreurs } = await C.connecter();
  const E = "Ext.ComponentQuery.query('pointagebl')[0]";
  const grille = () => p.evaluate(() => Ext.ComponentQuery.query('pointagebl')[0].pieces.getRange()
    .map((r) => [r.get('grossiste'), r.get('type'), r.get('reference'), r.get('date'), Math.round(r.get('montantHt'))].join('|')).sort());
  const totaux = () => p.evaluate(() => { const e = Ext.ComponentQuery.query('pointagebl')[0], o = e.pieces.getProxy().getReader().rawData || {};
    const bl = e.pieces.getRange().filter((r) => r.get('type') === 'BL').reduce((a, r) => a + r.get('montantHt'), 0);
    return { totalBl: o.totalBl, totalAvoirs: o.totalAvoirs, net: o.net, sommeBl: Math.round(bl) }; });
  /* le geste (Entree ou clic) doit lancer la requete de la liste ; rend son URL */
  const attendreListe = async (geste) => {
    const rep = p.waitForResponse((r) => /api\/v1\/pointage-bl\?/.test(r.url()), { timeout: 30000 });
    await geste();
    const r = await rep;
    await p.waitForFunction(() => !Ext.ComponentQuery.query('pointagebl')[0].pieces.isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(600);
    return decodeURIComponent(r.url());
  };
  const taperNumero = async (texte) => {
    await cliquer(p, 'pointagebl #numeroBl');
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    if (texte) { await p.keyboard.type(texte, { delay: 20 }); }
  };
  const visibleNonRecouvert = (sel) => p.evaluate((s) => {
    const c = Ext.ComponentQuery.query(s).filter((x) => x.isVisible(true))[0];
    if (!c) { return false; }
    const el = (c.inputEl || c.getEl()).dom, r = el.getBoundingClientRect();
    const d = document.elementFromPoint(r.left + Math.min(r.width / 2, 20), r.top + r.height / 2);
    return r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && !!d && (c.getEl().dom.contains(d));
  }, sel);
  try {
    if (!S) { throw new Error('aucun morceau de numéro utilisable dans cette base'); }
    await ouvrirMenu(p, 'GESTION DES COMMANDES', menu);
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('pointagebl')[0]; return e && e.isVisible(true) && e.down('#grossiste').getStore().getCount() > 0; }, null, { timeout: 30000 });
    await p.waitForTimeout(800);

    /* 1. sans grossiste */
    const u1 = await attendreListe(async () => { await taperNumero(S); await p.keyboard.press('Enter'); });
    const g1 = await grille();
    ok('1. Sans grossiste, n° tapé puis Entrée : la requête porte le numéro', u1.includes('numero=' + S) && /grossiste=&/.test(u1), u1);
    ok('1. Grille = base, ligne par ligne (grossiste, type, n° BL, date, montant), toutes dates, tous grossistes', JSON.stringify(g1) === JSON.stringify(tous),
      JSON.stringify(g1.slice(0, 5)) + ' / ' + JSON.stringify(tous.slice(0, 5)));
    const col = await p.evaluate(() => Ext.ComponentQuery.query('pointagebl #colGrossiste')[0].isVisible());
    ok('1. Plusieurs grossistes : colonne Grossiste affichée', col === true);
    const t1 = await totaux();
    ok('5. Cohérence : total BL = somme des BL de la grille, net = BL + avoirs', t1.totalBl === t1.sommeBl && t1.net === t1.totalBl + t1.totalAvoirs, JSON.stringify(t1));

    /* 3. minuscules */
    const g3 = await (async () => { await attendreListe(async () => { await taperNumero(S.toLowerCase()); await p.keyboard.press('Enter'); }); return grille(); })();
    ok('3. Même morceau en minuscules : mêmes pièces', JSON.stringify(g3) === JSON.stringify(tous), g3.length + ' / ' + tous.length);

    /* 2. grossiste G */
    await taperNumero(S);
    await choisir(p, 'pointagebl #grossiste', libG);
    await p.waitForTimeout(400);
    const u2 = await attendreListe(() => cliquer(p, 'pointagebl #rechercherPointage'));
    const g2 = await grille();
    ok('2. Grossiste G choisi : grille = base de G seul', u2.includes('grossiste=' + G) && JSON.stringify(g2) === JSON.stringify(deG), g2.length + ' / ' + deG.length);

    /* 4. % pris a la lettre */
    await attendreListe(async () => { await taperNumero('%'); await p.keyboard.press('Enter'); });
    const g4 = await grille();
    const deGPourcent = attendu('%', G);
    ok('4. « % » pris à la lettre : grille = n° contenant %, en base', JSON.stringify(g4) === JSON.stringify(deGPourcent), g4.length + ' / ' + deGPourcent.length);

    /* 6. PDF avec le numero */
    await attendreListe(async () => { await taperNumero(S); await p.keyboard.press('Enter'); });
    const popup = p.context().waitForEvent('page', { timeout: 30000 }).catch(() => null);
    await cliquer(p, 'pointagebl #imprimerPointage');
    const pdf = await popup;
    let typePdf = '';
    if (pdf) {
      /* la reponse de la fenetre arrive souvent avant l'ecoute : la meme adresse est relue par la page */
      typePdf = await p.evaluate(async (u) => { const r = await fetch(u); const b = await r.arrayBuffer();
        return r.status + ' ' + (r.headers.get('content-type') || '') + ' ' + String.fromCharCode.apply(null, new Uint8Array(b.slice(0, 5))); }, pdf.url()).catch((e) => 'aucune réponse ' + e.message);
    }
    ok('6. « Imprimer » : l\'édition PDF part avec le numéro (réponse PDF)', !!pdf && decodeURIComponent(pdf.url()).includes('numero=' + S) && /^200 application\/pdf.* %PDF-$/.test(typePdf), (pdf ? pdf.url() : 'aucune fenêtre') + ' ' + typePdf);
    if (pdf) { await pdf.close().catch(() => {}); }

    /* 8. ergonomie */
    for (const [l, h] of [[1920, 1080], [1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(800);
      const vis = { numero: await visibleNonRecouvert('pointagebl #numeroBl'), rechercher: await visibleNonRecouvert('pointagebl #rechercherPointage'), imprimer: await visibleNonRecouvert('pointagebl #imprimerPointage') };
      /* molette jusqu'a la derniere ligne */
      const box = await p.evaluate(() => { const g = Ext.ComponentQuery.query('pointagebl #grillePointage')[0]; const r = g.getView().getEl().dom.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 60) }; });
      await p.mouse.move(box.x, box.y);
      for (let i = 0; i < 15; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(80); }
      await p.waitForTimeout(400);
      const derniere = await p.evaluate(() => { const g = Ext.ComponentQuery.query('pointagebl #grillePointage')[0], v = g.getView(), n = g.getStore().getCount();
        if (!n) { return true; } const node = v.getNode(n - 1); if (!node) { return false; } const r = node.getBoundingClientRect(), c = v.getEl().dom.getBoundingClientRect();
        return r.bottom <= c.bottom + 1 && r.top >= c.top - 1; });
      ok(`8. ${l}×${h} : « N° BL », « Rechercher », « Imprimer » visibles et non recouverts ; molette jusqu'à la dernière ligne`, vis.numero && vis.rechercher && vis.imprimer && derniere, JSON.stringify({ vis, derniere }));
    }

    /* 7. champ vide : retour a la recherche par grossiste et periode */
    const u7 = await attendreListe(async () => { await taperNumero(''); await p.keyboard.press('Tab'); });
    ok('7. Champ vidé : la liste revient au grossiste et à la période (requête sans numéro)', /numero=&|numero=$/.test(u7) && u7.includes('grossiste=' + G), u7);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/pointage-numero-bl-1712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    if (jeuCree) {
      retirerJeu();
      ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${MARQUE}-B%'`) === '0');
    }
    process.exit(C.bilan() ? 1 : 0);
  }
})();
