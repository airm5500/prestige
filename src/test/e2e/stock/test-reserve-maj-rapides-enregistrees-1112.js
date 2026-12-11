/* DEMANDE DU 11/12 : MAJ RAPIDES de la réserve enregistrées, « comme une commande ».
 *
 * Pres de 550 produits a mettre en place : chacun cree sa MAJ sur son poste, la traite et la valide ; on voit la liste
 * des MAJ, on consulte le detail (operateur, date et heure par ligne), on imprime, on cree un inventaire des produits de
 * plusieurs MAJ, on annule une MAJ avec un droit.
 *
 * Parcours a la souris et au clavier, a 1280×600, sur la copie de travail :
 *  1. onglet MAJ RAPIDES : la liste ; « Nouvelle MAJ » ; P1, P2, P3 ajoutes, saisies au clavier ; chaque ligne est
 *     enregistree (base = ecran) ; « ← Liste des MAJ » : la MAJ « En cours » dans la liste (liste = base) ;
 *  2. autre poste, meme operateur : « Reprendre » ; les lignes et saisies reviennent ; ✓ sur P1 ;
 *  3. second operateur : la MAJ du premier se CONSULTE (detail en lecture seule, valide par / le = base), sa
 *     modification est refusee par le serveur ; il cree sa MAJ : P2 signale « aussi dans la MAJ n° … » ; P4 valide ;
 *     « Terminer » refuse tant que P2 reste a valider, accepte apres son retrait ;
 *  4. premier operateur : reprise, P2 et P3 valides, « Terminer » ;
 *     bilan : stocks P1..P5, exactement 4 mouvements, lignes des MAJ (statut, operateur, date, mouvement) ;
 *  5. liste filtree par operateur et par etat = base, ligne par ligne ;
 *  6. impression des deux MAJ : PDF = base, ligne par ligne ;
 *  7. inventaire des deux MAJ : sans motif refuse ; avec motif, les produits sans doublon (P2 est dans les deux) ;
 *  8. annulation : sans le droit, bouton absent et route refusee (403) ; avec le droit, confirmation dans le bouton,
 *     « Non » ne change rien ; un mouvement inverse impossible = rien n'est annule (tout ou rien) ; sinon les stocks
 *     reviennent, les mouvements inverses sont rattaches, la MAJ et ses lignes sont « Annulée » ;
 *  9. liste paginee (31 MAJ) : 25 par page, page suivante = base, derniere ligne et barre de pages visibles a 1280×600.
 * Le test retire tout ce qu'il a cree (produits ZZAUDIT-MJE-*, leurs MAJ, mouvements, inventaire marque ZZE2E-MAJ).
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const privilegeEssai = require('../support/privilege-essai');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ok, q, exec } = C;

const EMPL = '1';
const P = [
  { k: 1, rayon: 4, reserve: 10, ventes: 7 },
  { k: 2, rayon: 12, reserve: 3, ventes: 5 },
  { k: 3, rayon: 6, reserve: 0, ventes: 9 },
  { k: 4, rayon: 2, reserve: 2, ventes: 4 },
  { k: 5, rayon: 5, reserve: 5, ventes: 1 },
];
const ID = (k) => 'ZZAUDIT-MJE-' + k;
const CIP = (k) => 'ZZMJE' + k;
const IDS = P.map((x) => "'" + ID(x.k) + "'").join(',');
const MARQUE_INV = 'ZZE2E-MAJ';
const LOGIN_A = ENV_E2E.LOGIN;
const LOGIN_B = ENV_E2E.LOGIN_SUPPORT;
const USER_A = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + LOGIN_A + "'");
const USER_B = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + LOGIN_B + "'");
const nom = (u) => q(`SELECT TRIM(CONCAT(COALESCE(str_FIRST_NAME,''),' ',COALESCE(str_LAST_NAME,''))) FROM t_user WHERE lg_USER_ID = '${u}'`);
/* droits donnes aux roles des deux comptes le temps du test ; identifiant propre a chaque (compte, droit) : l'outil
   commun privilege-essai n'en garde qu'un par droit */
const droits = [['A1', LOGIN_A, 'P_RESERVE_MAJ_RAPIDE'], ['A2', LOGIN_A, 'P_TRAITER_RESERVE'], ['B1', LOGIN_B, 'P_RESERVE_MAJ_RAPIDE'], ['B2', LOGIN_B, 'P_TRAITER_RESERVE']].map(([t, login, d]) => {
  const id = 'E2E-MJE-' + t;
  const role = () => q("SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.str_LOGIN = '" + login + "' LIMIT 1");
  const priv = () => q("SELECT lg_PRIVELEGE_ID FROM t_privilege WHERE str_NAME = '" + d + "'");
  return {
    accorder() {
      exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${id}';`
        + ` INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '${id}', '${role()}', '${priv()}', NOW(), NOW() FROM DUAL`
        + ` WHERE '${priv()}' <> '' AND NOT EXISTS (SELECT 1 FROM t_role_privelege WHERE lg_ROLE_ID = '${role()}' AND lg_PRIVILEGE_ID = '${priv()}');`);
    },
    reprendre() { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${id}';`); },
    remettre() {}
  };
});
const droitAnnuler = privilegeEssai(q, exec, LOGIN_A, 'P_RESERVE_MAJ_RAPIDE_ANNULER');
const droitExiste = (d) => q("SELECT COUNT(*) FROM t_privilege WHERE str_NAME = '" + d + "'") !== '0';
const tableMaj = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'maj_rapide_reserve'") === '1';
const MAJ_DEPART = tableMaj() ? Number(q('SELECT IFNULL(MAX(id), 0) FROM maj_rapide_reserve')) : 0;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const lignesQ = (sql) => q(sql).split('\n').filter(Boolean).map((l) => l.replace(/\r/g, '').split('\t'));

function retirer() {
  if (tableMaj()) {
    exec(`DELETE FROM maj_rapide_reserve WHERE id IN (SELECT maj_id FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID IN (${IDS}));`
      + ` DELETE FROM maj_rapide_reserve WHERE id > ${MAJ_DEPART} AND lg_USER_ID IN ('${USER_A}', '${USER_B}') AND id NOT IN (SELECT maj_id FROM maj_rapide_reserve_ligne);`);
  }
  exec(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN (SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE str_DESCRIPTION LIKE '${MARQUE_INV}%');`
    + ` DELETE FROM t_inventaire WHERE str_DESCRIPTION LIKE '${MARQUE_INV}%';`
    + ` DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS});`);
}
/* stocks : id -> rayon dispo|rayon|type rayon|reserve|compteur de ventes */
const stocks = () => Object.fromEntries(lignesQ(`SELECT f.lg_FAMILLE_ID, CONCAT_WS('|', s.int_NUMBER_AVAILABLE, s.int_NUMBER,`
  + ` (SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '1' AND t.lg_EMPLACEMENT_ID = '${EMPL}'),`
  + ` (SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '${EMPL}'),`
  + ` IFNULL(f.int_NOMBRE_VENTES, 'N'))`
  + ` FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${EMPL}' WHERE f.lg_FAMILLE_ID IN (${IDS})`));
const attendu = (o) => Object.fromEntries(P.map((x) => { const v = o[x.k] || [x.rayon, x.reserve]; return [ID(x.k), `${v[0]}|${v[0]}|${v[0]}|${v[1]}|${x.ventes}`]; }));
/* mouvements : famille|type|qte|utilisateur|origine|source annulee (o/n) */
const mouvements = () => lignesQ(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, str_TYPE, int_QTE, lg_USER_ID, IFNULL(str_ORIGINE, '-'), IF(lg_MOUVEMENT_SOURCE_ID IS NULL, 'n', 'o'))`
  + ` FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS}) ORDER BY lg_FAMILLE_ID, dt_CREATED`).map((l) => l[0]);
/* lignes d'une MAJ : famille|statut|valide par|valide aujourd'hui|type|qte du mouvement */
const lignesMaj = (id) => lignesQ(`SELECT CONCAT_WS('|', l.lg_FAMILLE_ID, l.statut, IFNULL(l.lg_USER_VALIDATION, '-'), IFNULL(DATE(l.dt_VALIDATION) = CURDATE(), 0),`
  + ` IFNULL(mv.str_TYPE, '-'), IFNULL(mv.int_QTE, '-')) FROM maj_rapide_reserve_ligne l LEFT JOIN t_mouvement_reserve mv ON mv.lg_MOUVEMENT_ID = l.lg_MOUVEMENT_ID`
  + ` WHERE l.maj_id = ${Number(id) || 0} ORDER BY l.lg_FAMILLE_ID`).map((l) => l[0]);
const enteteMaj = (id) => q(`SELECT CONCAT_WS('|', statut, lg_USER_ID, IFNULL(lg_USER_ANNULATION, '-')) FROM maj_rapide_reserve WHERE id = ${Number(id) || 0}`);

(async () => {
  retirer();
  droits.forEach((d) => { d.remettre(); d.reprendre(); });
  droitAnnuler.remettre();
  droitAnnuler.reprendre();
  if (droitExiste('P_RESERVE_MAJ_RAPIDE')) { droits.forEach((d) => d.accorder()); }
  /* depart : le compte A n'a pas le droit d'annuler */
  if (droitExiste('P_RESERVE_MAJ_RAPIDE_ANNULER')) { droitAnnuler.retirer(); }
  const modeles = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 5").split(/\r?\n/);
  P.forEach((x, i) => {
    exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modeles[i]}';`
      + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${ID(x.k)}', int_CIP = '${CIP(x.k)}', int_EAN13 = NULL, str_NAME = 'ZZAUDIT MJE ${x.k}', str_DESCRIPTION = 'ZZAUDIT MJE ${x.k} PRODUIT ESSAI',`
      + ` bool_RESERVE = 1, int_SEUIL_RESERVE = 20, int_SEUIL_MINI_RAYON = 3, int_NOMBRE_VENTES = ${x.ventes}, lg_FAMILLE_PARENT_ID = '${ID(x.k)}', str_STATUT = 'enable';`
      + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
      + ` UPDATE t_famille SET int_NOMBRE_VENTES = ${x.ventes} WHERE lg_FAMILLE_ID = '${ID(x.k)}';`
      + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modeles[i]}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
      + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${ID(x.k)}-S', lg_FAMILLE_ID = '${ID(x.k)}', int_NUMBER = ${x.rayon}, int_NUMBER_AVAILABLE = ${x.rayon}, str_STATUT = 'enable';`
      + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
      + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
      + ` VALUES ('${ID(x.k)}-Y', '${ID(x.k)}', '1', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${x.rayon}),`
      + ` ('${ID(x.k)}-R', '${ID(x.k)}', '2', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${x.reserve});`);
  });
  const avant = stocks();
  ok('Jeu d\'essai : 5 produits suivis en réserve, stocks variés (réserve 0 compris)', JSON.stringify(avant) === JSON.stringify(attendu({})), JSON.stringify(avant));
  const autresMvt = q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const autresStock = q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER)) FROM t_type_stock_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const inventairesAvant = q('SELECT COUNT(*) FROM t_inventaire');
  const NOM_A = nom(USER_A), NOM_B = nom(USER_B);

  const sessions = [];
  const fenetres = [];
  const ouvrir = async (login) => {
    const s = await C.connecter(login);
    sessions.push(s);
    await s.p.setViewportSize({ width: 1280, height: 600 });
    s.p.on('dialog', (d) => { fenetres.push('dialog ' + d.message()); d.dismiss().catch(() => {}); });
    const pg = s.p;
    await pg.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await pg.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(pg, menu[0], menu[1]);
    await pg.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await pause(1500);
    const onglet = await pg.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletMajRapide'); return g ? g.tab.getId() : null; });
    if (!onglet) { throw new Error('onglet MAJ RAPIDES absent'); }
    await pg.click('#' + onglet);
    await pg.waitForFunction(() => { const l = Ext.getCmp('reservemanagerID').down('#ongletMajRapide #mlListe'); return l && l.isVisible(true) && !l.getStore().isLoading(); }, null, { timeout: 30000 });
    return s;
  };
  const O = '#reservemanagerID #ongletMajRapide';
  const G = O + ' #mrPanier';
  const focus = (pg) => pg.evaluate(() => { const a = document.activeElement; if (!a || !a.id) { return ''; }
    const c = Ext.getCmp(a.id.replace(/-(inputEl|btnEl)$/, '')); return c ? (c.itemId || c.xtype || c.id) : a.id; });
  const carte = (pg) => pg.evaluate((o) => Ext.ComponentQuery.query(o)[0].getLayout().getActiveItem().itemId, O);
  const panier = (pg) => pg.evaluate((s) => { const g = Ext.ComponentQuery.query(s)[0], cols = g.headerCt.getGridColumns();
    return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r), td = tr ? Array.from(tr.querySelectorAll('td')) : [];
      const c = {}; cols.forEach((col, i) => { c[col.dataIndex || ('#' + i)] = td[i] ? td[i].innerText.trim() : ''; }); return { id: r.get('id'), c }; }); }, G);
  /* lignes enregistrees en base : famille|rayon vu|reserve vue|rayon|reserve|statut */
  const lignesSaisie = (id) => lignesQ(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, int_RAYON_VU, int_RESERVE_VU, IFNULL(int_RAYON, '-'), IFNULL(int_RESERVE, '-'), statut)`
    + ` FROM maj_rapide_reserve_ligne WHERE maj_id = ${Number(id) || 0} ORDER BY lg_FAMILLE_ID`).map((l) => l[0]);
  const ecranSaisie = async (pg) => (await panier(pg)).map((l) => `${l.id}|${l.c.rayonVu}|${l.c.reserveVu}|${l.c.rayon || '-'}|${l.c.reserve || '-'}|A_VALIDER`).sort();
  const nouvelle = async (pg) => {
    await V.cliquer(pg, O + ' #mlNouvelle');
    await pg.waitForFunction((s) => { const g = Ext.ComponentQuery.query(s)[0]; return g && g.majId && g.motifsCharges && g.isVisible(true); }, G, { timeout: 30000 });
    await pause(300);
    return pg.evaluate((s) => Ext.ComponentQuery.query(s)[0].majId, G);
  };
  /* recherche du produit au clavier, clic sur sa ligne ; la saisie « Nouvelle reserve » s'ouvre ; valeur tapee + Entree */
  const ajouter = async (pg, k, reserve) => {
    if (await focus(pg) !== 'mrProduit') { await V.cliquer(pg, G + ' #mrProduit'); }
    await pg.keyboard.press('Control+A');
    await pg.keyboard.type(CIP(k), { delay: 30 });
    await pg.waitForFunction(([s, x]) => { const c = Ext.ComponentQuery.query(s + ' #mrProduit')[0]; return c.isExpanded && c.getStore().findExact('cip', x) >= 0 && !c.getStore().isLoading(); }, [G, CIP(k)], { timeout: 30000 });
    await pg.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: CIP(k) }).first().click();
    await pg.waitForFunction(() => { const a = document.activeElement; const c = a && a.id && Ext.getCmp(a.id.replace(/-inputEl$/, '')); return c && c.itemId === 'mrSaisie-reserve'; }, null, { timeout: 8000 }).catch(() => {});
    if (reserve === null) { await pg.keyboard.press('Escape'); } else { await pg.keyboard.type(String(reserve)); await pg.keyboard.press('Enter'); }
    await pause(400);
  };
  const attendreBase = async (fn, attenduTexte, ms) => {
    const fin = Date.now() + (ms || 8000);
    let v = fn();
    while (JSON.stringify(v) !== attenduTexte && Date.now() < fin) { await pause(250); v = fn(); }
    return v;
  };
  /* liste : enregistrements affiches (N° -> cellules) */
  const liste = (pg) => pg.evaluate((o) => { const g = Ext.ComponentQuery.query(o + ' #mlListe')[0], cols = g.headerCt.getGridColumns();
    return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r), td = tr ? Array.from(tr.querySelectorAll('td')) : [];
      const c = {}; cols.forEach((col, i) => { if (col.dataIndex) { c[col.dataIndex] = td[i] ? td[i].innerText.trim() : ''; } }); return c; }); }, O);
  const attendreListe = (pg) => pg.waitForFunction((o) => !Ext.ComponentQuery.query(o + ' #mlListe')[0].getStore().isLoading(), O, { timeout: 30000 }).then(() => pause(300));
  /* cocher exactement les MAJ donnees, par des clics sur la case de leur ligne */
  const cocher = async (pg, ids) => {
    const etat = await pg.evaluate((o) => { const g = Ext.ComponentQuery.query(o + ' #mlListe')[0], sm = g.getSelectionModel();
      return g.getStore().getRange().map((r) => ({ id: r.get('id'), sel: sm.isSelected(r), dom: g.getView().getNode(r).id })); }, O);
    for (const e of etat) {
      if (e.sel !== ids.includes(e.id)) { await pg.click('#' + e.dom + ' .x-grid-row-checker'); await pause(150); }
    }
    return pg.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlListe')[0].getSelectionModel().getSelection().map((r) => r.get('id')).sort((a, b) => a - b), O);
  };
  const texteBouton = (pg, id) => pg.evaluate(([o, i]) => { const b = Ext.ComponentQuery.query(o + ' ' + i)[0]; return b && b.isVisible(true) ? b.getText() : null; }, [O, id]);
  const message = (pg) => pg.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlMessage')[0].el.dom.innerText.trim(), O);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'maj-enregistrees-'));

  let majA = 0, majB = 0;
  try {
    /* ---- 1. poste 1, operateur A : liste, nouvelle MAJ, saisies enregistrees ---- */
    const A1 = await ouvrir(LOGIN_A);
    let pa = A1.p;
    ok('1. L\'onglet MAJ RAPIDES s\'ouvre sur la liste des MAJ', await carte(pa) === 'mlListe', await carte(pa));
    /* contre-verification Codex : une MAJ creee puis quittee sans produit ne reste pas en base */
    const vide = await nouvelle(pa);
    await V.cliquer(pa, G + ' #mrRetourListe');
    await attendreListe(pa);
    await pause(500);
    ok('1. « Nouvelle MAJ » puis « ← Liste des MAJ » sans produit : aucune MAJ vide laissée en base', q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id = ${Number(vide) || 0}`) === '0', vide);
    /* contre-verification Codex : MAJ en cours d'un AUTRE emplacement portant P2, de numero plus petit que celles du test */
    exec(`INSERT INTO maj_rapide_reserve (lg_EMPLACEMENT_ID, lg_USER_ID, statut, dt_CREATED, dt_UPDATED) VALUES ('ZZE2E-EMPL', '${USER_B}', 'EN_COURS', NOW(), NOW());`
      + ` INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, int_RAYON_VU, int_RESERVE_VU, statut, dt_CREATED, dt_UPDATED) VALUES (LAST_INSERT_ID(), '${ID(2)}', 12, 3, 'A_VALIDER', NOW(), NOW());`);
    majA = await nouvelle(pa);
    ok('1. « Nouvelle MAJ » : saisie ouverte, curseur dans la recherche du produit, MAJ créée en base (en cours, opérateur A)',
      await focus(pa) === 'mrProduit' && enteteMaj(majA) === `EN_COURS|${USER_A}|-`, majA + ' ' + await focus(pa) + ' ' + enteteMaj(majA));
    await ajouter(pa, 1, 0);
    await ajouter(pa, 2, 10);
    await ajouter(pa, 3, null);
    const attenduSaisie = [`${ID(1)}|4|10|14|0|A_VALIDER`, `${ID(2)}|12|3|5|10|A_VALIDER`, `${ID(3)}|6|0|-|-|A_VALIDER`];
    const baseSaisie = await attendreBase(() => lignesSaisie(majA), JSON.stringify(attenduSaisie));
    ok('1. Chaque ligne est enregistrée à la saisie : base = attendu (P1 réserve 0 → rayon 14, P2 réserve 10 → rayon 5, P3 sans saisie)', JSON.stringify(baseSaisie) === JSON.stringify(attenduSaisie), JSON.stringify(baseSaisie));
    ok('1. Écran de saisie = base, ligne par ligne', JSON.stringify(await ecranSaisie(pa)) === JSON.stringify(baseSaisie), JSON.stringify(await ecranSaisie(pa)));
    ok('1. Aucun mouvement ni stock touché avant validation', mouvements().length === 0 && JSON.stringify(stocks()) === JSON.stringify(avant));
    await V.cliquer(pa, G + ' #mrRetourListe');
    await attendreListe(pa);
    let L = (await liste(pa)).find((r) => r.id === String(majA));
    ok('1. « ← Liste des MAJ » : la MAJ est dans la liste, « En cours », opérateur A, 3 produits (0 traité)',
      await carte(pa) === 'mlListe' && L && L.statut === 'En cours' && L.operateur === NOM_A && /^3 \(0 traité\)$/.test(L.nbLignes), JSON.stringify(L));

    /* ---- 2. poste 2, meme operateur : reprise ---- */
    const A2 = await ouvrir(LOGIN_A);
    const p2 = A2.p;
    ok('2. Autre poste : la sélection de la MAJ propose « Reprendre »', JSON.stringify(await cocher(p2, [majA])) === JSON.stringify([majA]) && await texteBouton(p2, '#mlConsulter') === 'Reprendre', await texteBouton(p2, '#mlConsulter'));
    await V.cliquer(p2, O + ' #mlConsulter');
    await p2.waitForFunction((s) => { const g = Ext.ComponentQuery.query(s)[0]; return g.isVisible(true) && g.getStore().getCount() === 3; }, G, { timeout: 30000 });
    await pause(400);
    ok('2. Reprise sur l\'autre poste : les 3 lignes et leurs saisies = base', JSON.stringify(await ecranSaisie(p2)) === JSON.stringify(attenduSaisie), JSON.stringify(await ecranSaisie(p2)));
    const vue2 = await p2.evaluate((s) => Ext.ComponentQuery.query(s)[0].getView().getEl().id, G);
    await p2.locator('#' + vue2 + ' .x-grid-row').filter({ hasText: CIP(1) }).first().locator('.mr-valider-ligne').click();
    await p2.waitForFunction((s) => Ext.ComponentQuery.query(s)[0].getStore().getCount() === 2, G, { timeout: 30000 });
    ok('2. ✓ sur P1 : validée seule (opérateur A, aujourd\'hui, mouvement réserve → rayon de 10), P2 et P3 restent à valider',
      JSON.stringify(lignesMaj(majA)) === JSON.stringify([`${ID(1)}|VALIDEE|${USER_A}|1|REASSORT|10`, `${ID(2)}|A_VALIDER|-|0|-|-`, `${ID(3)}|A_VALIDER|-|0|-|-`]), JSON.stringify(lignesMaj(majA)));
    await A2.b.close();

    /* ---- 3. second operateur ---- */
    const B = await ouvrir(LOGIN_B);
    const pb = B.p;
    ok('3. Opérateur B : la MAJ de A propose « Consulter » (pas « Reprendre »)', JSON.stringify(await cocher(pb, [majA])) === JSON.stringify([majA]) && await texteBouton(pb, '#mlConsulter') === 'Consulter', await texteBouton(pb, '#mlConsulter'));
    await V.cliquer(pb, O + ' #mlConsulter');
    await pb.waitForFunction((o) => Ext.ComponentQuery.query(o + ' #mrDetail')[0].isVisible(true), O, { timeout: 30000 });
    await pause(300);
    const detail = await pb.evaluate((o) => { const g = Ext.ComponentQuery.query(o + ' #mrDetail')[0];
      return { editeurs: g.headerCt.getGridColumns().filter((c) => c.getEditor && c.getEditor()).length, lignes: g.getStore().getRange().map((r) => [r.get('id'), r.get('statut'), r.get('validePar'), r.get('dtValidation')].join('|')).sort() }; }, O);
    const detailBase = lignesQ(`SELECT CONCAT_WS('|', l.lg_FAMILLE_ID, l.statut, IFNULL(TRIM(CONCAT(COALESCE(v.str_FIRST_NAME,''),' ',COALESCE(v.str_LAST_NAME,''))), ''), IFNULL(DATE_FORMAT(l.dt_VALIDATION, '%d/%m/%Y %H:%i'), ''))`
      + ` FROM maj_rapide_reserve_ligne l LEFT JOIN t_user v ON v.lg_USER_ID = l.lg_USER_VALIDATION WHERE l.maj_id = ${majA} ORDER BY l.lg_FAMILLE_ID`).map((l) => l[0].replace(/\|$/, '|'));
    ok('3. Détail en lecture seule : statut, validé par et date-heure de chaque ligne = base', detail.editeurs === 0 && JSON.stringify(detail.lignes) === JSON.stringify(detailBase), JSON.stringify(detail) + ' / ' + JSON.stringify(detailBase));
    const intrus = await B.api('PUT', `../api/v1/reserve/maj-rapides/${majA}/lignes`, { lg_FAMILLE_ID: ID(3), rayonVu: 6, reserveVu: 0, rayon: 0, reserve: 6, motifId: 0 });
    ok('3. Modification de la MAJ de A par B : refusée par le serveur, rien n\'a changé', intrus.success === false && /autre opérateur/.test(intrus.msg || '')
      && JSON.stringify(lignesSaisie(majA)) === JSON.stringify([`${ID(1)}|4|10|14|0|VALIDEE`, `${ID(2)}|12|3|5|10|A_VALIDER`, `${ID(3)}|6|0|-|-|A_VALIDER`]), JSON.stringify(intrus));
    await V.cliquer(pb, O + ' #mdRetour');
    await attendreListe(pb);
    majB = await nouvelle(pb);
    await ajouter(pb, 2, null);
    await pb.waitForFunction((s) => /Aussi dans la MAJ/.test(JSON.stringify(Ext.ComponentQuery.query(s)[0].getStore().getRange().map((r) => r.get('etat')))), G, { timeout: 10000 }).catch(() => {});
    const ailleurs = (await panier(pb)).find((l) => l.id === ID(2));
    ok('3. P2 déjà dans la MAJ en cours de A : signalé sur la ligne (n° et opérateur ; jamais la MAJ d\'un autre emplacement), pas bloqué', ailleurs && ailleurs.c.etat === `Aussi dans la MAJ n° ${majA} de ${NOM_A} (en cours).`, JSON.stringify(ailleurs && ailleurs.c));
    await ajouter(pb, 4, 1);
    await attendreBase(() => lignesSaisie(majB), JSON.stringify([`${ID(2)}|12|3|-|-|A_VALIDER`, `${ID(4)}|2|2|3|1|A_VALIDER`]));
    await V.cliquer(pb, G + ' #mrValider');
    await pb.waitForFunction((s) => /validé|Échec/.test(Ext.ComponentQuery.query(s)[0].down('#mrValider').getText()), G, { timeout: 30000 });
    await pause(500);
    ok('3. Valider (B) : P4 validé, P2 sans saisie refusé et gardé avec sa raison', JSON.stringify(lignesMaj(majB)) === JSON.stringify([`${ID(2)}|A_VALIDER|-|0|-|-`, `${ID(4)}|VALIDEE|${USER_B}|1|REASSORT|1`])
      && (await panier(pb)).length === 1, JSON.stringify(lignesMaj(majB)));
    ok('3. Après la validation, le curseur revient dans la recherche du produit', await focus(pb) === 'mrProduit', await focus(pb));
    await V.cliquer(pb, G + ' #mrTerminer');
    await pause(1200);
    const refusTerminer = await pb.evaluate((s) => Ext.ComponentQuery.query(s + ' #mrCompteur')[0].el.dom.innerText, G);
    ok('3. « Terminer » refusé tant que P2 reste à valider (message dans le bandeau, MAJ toujours en cours)', /reste à valider/.test(refusTerminer) && enteteMaj(majB) === `EN_COURS|${USER_B}|-`, refusTerminer);
    const vueB = await pb.evaluate((s) => Ext.ComponentQuery.query(s)[0].getView().getEl().id, G);
    await pb.locator('#' + vueB + ' .x-grid-row').filter({ hasText: CIP(2) }).first().locator('.mr-retirer-ligne').click();
    await attendreBase(() => lignesSaisie(majB).length, '1');
    await V.cliquer(pb, G + ' #mrTerminer');
    await pb.waitForFunction((o) => Ext.ComponentQuery.query(o)[0].getLayout().getActiveItem().itemId === 'mlListe', O, { timeout: 30000 });
    ok('3. P2 retiré puis « Terminer » : MAJ de B validée (P4 seul), retour à la liste', enteteMaj(majB) === `VALIDEE|${USER_B}|-` && JSON.stringify(lignesMaj(majB)) === JSON.stringify([`${ID(4)}|VALIDEE|${USER_B}|1|REASSORT|1`]), enteteMaj(majB));
    ok('3. La MAJ de A n\'a pas bougé (P2 toujours à valider chez A)', lignesMaj(majA)[1] === `${ID(2)}|A_VALIDER|-|0|-|-`);

    /* ---- 4. A reprend et termine ---- */
    /* contre-verification Codex : « Valider » ne valide que les lignes envoyees ; une ligne refusee a l'enregistrement
       (identifiant entoure d'espaces compris) n'est pas validee avec ses anciennes valeurs */
    const mvtAvant4 = mouvements().length;
    const motif1 = Number(q('SELECT id FROM motif_maj_rapide_reserve WHERE actif = 1 ORDER BY ordre, libelle LIMIT 1'));
    const horsPerimetre = await A1.api('POST', `../api/v1/reserve/maj-rapides/${majA}/valider`, { lignes: [{ lg_FAMILLE_ID: ' ' + ID(2) + ' ', rayonVu: 12, reserveVu: 3, reserve: 99, motifId: motif1 }], familles: [] });
    ok('4. Valider avec une ligne refusée (réserve 99, identifiant entouré d\'espaces) : rien de validé, P2 et P3 restent à valider avec leurs saisies, aucun mouvement',
      horsPerimetre.success === false && mouvements().length === mvtAvant4 && JSON.stringify(lignesSaisie(majA).slice(1)) === JSON.stringify([`${ID(2)}|12|3|5|10|A_VALIDER`, `${ID(3)}|6|0|-|-|A_VALIDER`]),
      JSON.stringify(horsPerimetre).slice(0, 300) + ' ' + JSON.stringify(lignesSaisie(majA)));
    await V.cliquer(pa, O + ' #mlChercher');
    await attendreListe(pa);
    await cocher(pa, [majA]);
    await V.cliquer(pa, O + ' #mlConsulter');
    await pa.waitForFunction((s) => { const g = Ext.ComponentQuery.query(s)[0]; return g.isVisible(true) && g.getStore().getCount() === 2; }, G, { timeout: 30000 });
    await pause(400);
    const bandeau = await pa.evaluate((s) => Ext.ComponentQuery.query(s + ' #mrCompteur')[0].el.dom.innerText, G);
    ok('4. Reprise par A : P2 et P3 à valider, « 1 déjà validé dans cette MAJ » au bandeau', /1 déjà validé dans cette MAJ/.test(bandeau), bandeau);
    const vueA = await pa.evaluate((s) => Ext.ComponentQuery.query(s)[0].getView().getEl().id, G);
    const iRes = await pa.evaluate((s) => Ext.ComponentQuery.query(s)[0].headerCt.getGridColumns().findIndex((c) => c.dataIndex === 'reserve'), G);
    await pa.locator('#' + vueA + ' .x-grid-row').filter({ hasText: CIP(3) }).first().locator('td').nth(iRes).click();
    await pause(250);
    await pa.keyboard.type('2');
    await pa.keyboard.press('Enter');
    await attendreBase(() => lignesSaisie(majA)[2], JSON.stringify(`${ID(3)}|6|0|4|2|A_VALIDER`));
    await V.cliquer(pa, G + ' #mrValider');
    await pa.waitForFunction((s) => Ext.ComponentQuery.query(s)[0].getStore().getCount() === 0 || /Échec|refus/.test(Ext.ComponentQuery.query(s)[0].down('#mrValider').getText()), G, { timeout: 30000 });
    await pause(400);
    await V.cliquer(pa, G + ' #mrTerminer');
    await pa.waitForFunction((o) => Ext.ComponentQuery.query(o)[0].getLayout().getActiveItem().itemId === 'mlListe', O, { timeout: 30000 });
    await attendreListe(pa);

    const apres = stocks();
    ok('4. Bilan des stocks : P1 14/0, P2 5/10, P3 4/2, P4 3/1, P5 intact ; rayon dispo = rayon = type rayon ; compteurs de ventes inchangés',
      JSON.stringify(apres) === JSON.stringify(attendu({ 1: [14, 0], 2: [5, 10], 3: [4, 2], 4: [3, 1] })), JSON.stringify(apres));
    const mvtAttendus = [`${ID(1)}|REASSORT|10|${USER_A}|MAJ_RAPIDE|n`, `${ID(2)}|ASSORT|7|${USER_A}|MAJ_RAPIDE|n`, `${ID(3)}|ASSORT|2|${USER_A}|MAJ_RAPIDE|n`, `${ID(4)}|REASSORT|1|${USER_B}|MAJ_RAPIDE|n`];
    ok('4. Bilan : exactement 4 mouvements (sens, quantité, opérateur, origine MAJ rapide)', JSON.stringify(mouvements()) === JSON.stringify(mvtAttendus), JSON.stringify(mouvements()));
    ok('4. MAJ de A validée : chaque ligne porte son opérateur, sa date et son mouvement',
      enteteMaj(majA) === `VALIDEE|${USER_A}|-` && JSON.stringify(lignesMaj(majA)) === JSON.stringify([`${ID(1)}|VALIDEE|${USER_A}|1|REASSORT|10`, `${ID(2)}|VALIDEE|${USER_A}|1|ASSORT|7`, `${ID(3)}|VALIDEE|${USER_A}|1|ASSORT|2`]), JSON.stringify(lignesMaj(majA)));
    ok('4. Aucun autre mouvement ni stock touché', q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresMvt
      && q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER)) FROM t_type_stock_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresStock);

    /* ---- 5. liste filtree = base ---- */
    await V.choisir(pa, O + ' #mlOperateur', NOM_B);
    await attendreListe(pa);
    const ecranB = (await liste(pa)).map((r) => [r.id, r.dtCreation, r.operateur, r.statut, r.nbLignes].join('|'));
    const baseB = lignesQ(`SELECT CONCAT_WS('|', m.id, DATE_FORMAT(m.dt_CREATED, '%d/%m/%Y %H:%i'), '${NOM_B}', CASE m.statut WHEN 'EN_COURS' THEN 'En cours' WHEN 'VALIDEE' THEN 'Validée' ELSE 'Annulée' END,`
      + ` CONCAT((SELECT COUNT(*) FROM maj_rapide_reserve_ligne l WHERE l.maj_id = m.id), ' (', (SELECT COUNT(*) FROM maj_rapide_reserve_ligne l WHERE l.maj_id = m.id AND l.statut <> 'A_VALIDER'), ' traité',`
      + ` IF((SELECT COUNT(*) FROM maj_rapide_reserve_ligne l WHERE l.maj_id = m.id AND l.statut <> 'A_VALIDER') > 1, 's', ''), ')'))`
      + ` FROM maj_rapide_reserve m WHERE m.lg_EMPLACEMENT_ID = '${EMPL}' AND m.lg_USER_ID = '${USER_B}' AND m.dt_CREATED >= CURDATE() - INTERVAL 30 DAY ORDER BY m.dt_CREATED DESC, m.id DESC LIMIT 25`).map((l) => l[0]);
    ok('5. Filtre opérateur B (période par défaut) : écran = base, ligne par ligne, la MAJ de B comprise', JSON.stringify(ecranB) === JSON.stringify(baseB) && ecranB.some((x) => x.startsWith(majB + '|')), JSON.stringify(ecranB) + ' / ' + JSON.stringify(baseB));
    await V.choisir(pa, O + ' #mlOperateur', 'Tous');
    await V.choisir(pa, O + ' #mlStatut', 'En cours');
    await attendreListe(pa);
    const enCours = (await liste(pa)).map((r) => r.statut);
    ok('5. Filtre « En cours » : seules des MAJ en cours, ni A ni B (toutes deux validées)', enCours.every((s) => s === 'En cours') && !(await liste(pa)).some((r) => [String(majA), String(majB)].includes(r.id)), JSON.stringify(enCours));
    await V.choisir(pa, O + ' #mlStatut', 'Tous');
    await attendreListe(pa);

    /* ---- 6. impression ---- */
    ok('6. Sélection de A et B (cases)', JSON.stringify(await cocher(pa, [majA, majB])) === JSON.stringify([majA, majB].sort((x, y) => x - y)));
    const [popup] = await Promise.all([pa.waitForEvent('popup', { timeout: 30000 }), V.cliquer(pa, O + ' #mlImprimer')]);
    const urlPdf = popup.url();
    const rep = await pa.context().request.get(urlPdf);
    const fichier = path.join(dossier, 'maj.pdf');
    fs.writeFileSync(fichier, await rep.body());
    await popup.close().catch(() => {});
    const texte = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', fichier, '-'], { encoding: 'utf8' });
    const manque = [];
    /* une section par MAJ : « MAJ rapide n° X — … par <operateur> », puis ses lignes */
    const section = (n) => { const i = texte.indexOf('MAJ rapide n° ' + n + ' '); if (i < 0) { return ''; }
      const j = texte.indexOf('MAJ rapide n° ', i + 10); return texte.slice(i, j < 0 ? undefined : j); };
    const sA = section(majA), sB = section(majB);
    [[sA, [1, 2, 3], NOM_A, 'A'], [sB, [4], NOM_B, 'B']].forEach(([sec, ks, o, x]) => {
      if (!sec) { manque.push('section ' + x); return; }
      [1, 2, 3, 4, 5].forEach((k) => { if (ks.includes(k) !== sec.includes(CIP(k))) { manque.push(x + ':' + CIP(k)); } });
      if (o && sec.indexOf('par ' + o) < 0) { manque.push(x + ':' + o); }
      if (!/validée/i.test(sec)) { manque.push(x + ':statut'); }
    });
    /* P1 de A : avant 4 / 10, apres 14 / 0, reserve -> rayon 10 */
    if (!/ZZMJE1[^\n]*\b4\s+10\s+14\s+0\b[^\n]*10/.test(sA)) { manque.push('A:P1 valeurs'); }
    ok('6. Imprimer : PDF des deux MAJ = base (n°, opérateurs, P1 P2 P3 pour A, P4 pour B, rien d\'autre)', rep.status() === 200 && manque.length === 0, rep.status() + ' ' + JSON.stringify(manque) + ' ' + texte.slice(0, 600));

    /* ---- 7. inventaire ---- */
    await V.cliquer(pa, O + ' #mlInventaire');
    await pause(600);
    ok('7. « Créer un inventaire » sans motif : refusé avec un message, rien de créé', /motif/.test(await message(pa)) && q('SELECT COUNT(*) FROM t_inventaire') === inventairesAvant, await message(pa));
    await V.saisir(pa, O + ' #mlInventaireMotif', MARQUE_INV + ' inventaire de deux MAJ');
    await V.cliquer(pa, O + ' #mlInventaire');
    await pa.waitForFunction((o) => /Inventaire créé|refus|Échec/i.test(Ext.ComponentQuery.query(o + ' #mlMessage')[0].el.dom.innerText + Ext.ComponentQuery.query(o + ' #mlInventaire')[0].getText()), O, { timeout: 30000 });
    await pause(400);
    const inv = lignesQ(`SELECT i.lg_INVENTAIRE_ID, (SELECT GROUP_CONCAT(f.lg_FAMILLE_ID ORDER BY f.lg_FAMILLE_ID) FROM t_inventaire_famille f WHERE f.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID),`
      + ` (SELECT COUNT(*) FROM t_inventaire_famille f WHERE f.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID) FROM t_inventaire i WHERE i.str_DESCRIPTION LIKE '${MARQUE_INV}%'`);
    ok('7. Avec motif : un seul inventaire, produits P1 P2 P3 P4 sans doublon (P2 dans les deux MAJ), message « 4 produits »',
      inv.length === 1 && inv[0][1] === [1, 2, 3, 4].map(ID).join(',') && inv[0][2] === '4' && /4 produits/.test(await message(pa)) && Number(q('SELECT COUNT(*) FROM t_inventaire')) === Number(inventairesAvant) + 1,
      JSON.stringify(inv) + ' ' + await message(pa));

    /* ---- 8. annulation ---- */
    await cocher(pa, [majA]);
    ok('8. Sans le droit « Annuler une MAJ rapide » : bouton absent', await texteBouton(pa, '#mlAnnuler') === null, String(await texteBouton(pa, '#mlAnnuler')));
    const sansDroit = await A1.api('POST', `../api/v1/reserve/maj-rapides/${majA}/annuler`, { motif: 'essai' });
    ok('8. Sans le droit : route d\'annulation refusée (403), rien d\'annulé', sansDroit.http === 403 && enteteMaj(majA) === `VALIDEE|${USER_A}|-` && mouvements().length === 4, sansDroit.http);
    await A1.b.close();
    if (droitExiste('P_RESERVE_MAJ_RAPIDE_ANNULER')) { droitAnnuler.remettre(); droitAnnuler.accorder(); }
    const A3 = await ouvrir(LOGIN_A);
    pa = A3.p;
    await cocher(pa, [majA]);
    ok('8. Avec le droit : « Annuler la MAJ » présent', await texteBouton(pa, '#mlAnnuler') === 'Annuler la MAJ', String(await texteBouton(pa, '#mlAnnuler')));
    await V.cliquer(pa, O + ' #mlAnnuler');
    await pause(300);
    const demande = { texte: await texteBouton(pa, '#mlAnnuler'), non: await texteBouton(pa, '#mlAnnulerNon'), fenetres: await pa.evaluate(() => Ext.ComponentQuery.query('window{isVisible()}').length) };
    ok('8. 1er clic : le bouton demande « Annuler la MAJ n° … ? Oui », « Non » à côté, aucune fenêtre, rien annulé',
      demande.texte === `Annuler la MAJ n° ${majA} ? Oui` && demande.non === 'Non' && demande.fenetres === 0 && enteteMaj(majA) === `VALIDEE|${USER_A}|-`, JSON.stringify(demande));
    await V.cliquer(pa, O + ' #mlAnnulerNon');
    await pause(300);
    ok('8. « Non » : bouton revenu, rien annulé', await texteBouton(pa, '#mlAnnuler') === 'Annuler la MAJ' && mouvements().length === 4);
    /* tout ou rien : la reserve de P3 n'a plus les 2 a rendre au rayon */
    exec(`UPDATE t_type_stock_famille SET int_NUMBER = 1 WHERE lg_FAMILLE_ID = '${ID(3)}' AND lg_TYPE_STOCK_ID = '2'`);
    const figes = stocks();
    await V.saisir(pa, O + ' #mlMotifAnnulation', 'Essai annulation');
    await V.cliquer(pa, O + ' #mlAnnuler');
    await pause(200);
    await V.cliquer(pa, O + ' #mlAnnuler');
    await pa.waitForFunction((o) => /Annulation|annulée/i.test(Ext.ComponentQuery.query(o + ' #mlMessage')[0].el.dom.innerText), O, { timeout: 30000 });
    await pause(300);
    const msgRefus = await message(pa);
    ok('8. Un mouvement inverse impossible (P3) : annulation refusée, P3 nommé, RIEN de défait (stocks, mouvements, MAJ)',
      /Rien n'a été modifié/.test(msgRefus) && new RegExp(CIP(3)).test(msgRefus) && JSON.stringify(stocks()) === JSON.stringify(figes) && mouvements().length === 4
      && enteteMaj(majA) === `VALIDEE|${USER_A}|-` && lignesMaj(majA).every((l) => /\|VALIDEE\|/.test(l)), msgRefus);
    exec(`UPDATE t_type_stock_famille SET int_NUMBER = 2 WHERE lg_FAMILLE_ID = '${ID(3)}' AND lg_TYPE_STOCK_ID = '2'`);
    await cocher(pa, [majA]);
    await V.cliquer(pa, O + ' #mlAnnuler');
    await pause(200);
    await V.cliquer(pa, O + ' #mlAnnuler');
    await pa.waitForFunction((o) => /annulée/i.test(Ext.ComponentQuery.query(o + ' #mlMessage')[0].el.dom.innerText), O, { timeout: 30000 });
    await attendreListe(pa);
    ok('8. Annulation : stocks de P1 P2 P3 revenus au départ, P4 (MAJ de B) intact', JSON.stringify(stocks()) === JSON.stringify(attendu({ 4: [3, 1] })), JSON.stringify(stocks()));
    ok('8. Annulation : 3 mouvements inverses exactement, rattachés à leur source, opérateur A, origine MAJ rapide',
      JSON.stringify(mouvements()) === JSON.stringify([`${ID(1)}|REASSORT|10|${USER_A}|MAJ_RAPIDE|n`, `${ID(1)}|ASSORT|10|${USER_A}|MAJ_RAPIDE|o`, `${ID(2)}|ASSORT|7|${USER_A}|MAJ_RAPIDE|n`, `${ID(2)}|REASSORT|7|${USER_A}|MAJ_RAPIDE|o`,
        `${ID(3)}|ASSORT|2|${USER_A}|MAJ_RAPIDE|n`, `${ID(3)}|REASSORT|2|${USER_A}|MAJ_RAPIDE|o`, `${ID(4)}|REASSORT|1|${USER_B}|MAJ_RAPIDE|n`]), JSON.stringify(mouvements()));
    ok('8. Chaque ligne annulée : son inverse = le mouvement qui pointe sur son mouvement source (identifiants exacts)',
      q(`SELECT COUNT(*) FROM maj_rapide_reserve_ligne l JOIN t_mouvement_reserve inv ON inv.lg_MOUVEMENT_ID = l.lg_MOUVEMENT_ANNULATION_ID AND inv.lg_MOUVEMENT_SOURCE_ID = l.lg_MOUVEMENT_ID WHERE l.maj_id = ${majA} AND l.statut = 'ANNULEE'`) === '3');
    ok('8. MAJ « ANNULEE » par A avec son motif, lignes « ANNULEE »', enteteMaj(majA) === `ANNULEE|${USER_A}|${USER_A}`
      && q(`SELECT str_MOTIF_ANNULATION FROM maj_rapide_reserve WHERE id = ${majA}`) === 'Essai annulation' && lignesMaj(majA).every((l) => /\|ANNULEE\|/.test(l)), JSON.stringify(lignesMaj(majA)));
    L = (await liste(pa)).find((r) => r.id === String(majA));
    ok('8. Liste : la MAJ est « Annulée », annulation (date, opérateur, motif) affichée', L && L.statut === 'Annulée' && L.dtAnnulation.indexOf(NOM_A) > 0 && /Essai annulation/.test(L.dtAnnulation), JSON.stringify(L));
    await cocher(pa, [majA]);
    ok('8. MAJ annulée : « Annuler la MAJ » grisé', await pa.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlAnnuler')[0].isDisabled(), O));

    /* ---- 9. liste paginee a 1280x600 ---- */
    for (let i = 0; i < 30; i++) {
      exec(`INSERT INTO maj_rapide_reserve (lg_EMPLACEMENT_ID, lg_USER_ID, statut, dt_CREATED, dt_UPDATED) VALUES ('${EMPL}', '${USER_B}', 'EN_COURS', NOW() - INTERVAL ${i} MINUTE, NOW());`
        + ` INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, int_RAYON_VU, int_RESERVE_VU, statut, dt_CREATED, dt_UPDATED) VALUES (LAST_INSERT_ID(), '${ID(5)}', 5, 5, 'A_VALIDER', NOW(), NOW());`);
    }
    await V.choisir(pa, O + ' #mlOperateur', NOM_B);
    await attendreListe(pa);
    const totalBase = Number(q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE lg_EMPLACEMENT_ID = '${EMPL}' AND lg_USER_ID = '${USER_B}' AND dt_CREATED >= CURDATE() - INTERVAL 30 DAY`));
    const pages = await pa.evaluate((o) => { const g = Ext.ComponentQuery.query(o + ' #mlListe')[0], t = Ext.ComponentQuery.query(o + ' #mlPages')[0];
      return { n: g.getStore().getCount(), total: g.getStore().getTotalCount(), info: t.el.dom.innerText.replace(/\s+/g, ' ') }; }, O);
    ok('9. 31 MAJ ou plus pour B : 25 sur la page 1, total affiché = base', pages.n === 25 && pages.total === totalBase && pages.info.indexOf('sur ' + totalBase) >= 0, JSON.stringify(pages) + ' base ' + totalBase);
    const vueL = await pa.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlListe')[0].getView().getEl().id, O);
    await pa.locator('#' + vueL + ' .x-grid-row').last().scrollIntoViewIfNeeded();
    const bas = await pa.evaluate(([o, v]) => { const rows = document.querySelectorAll('#' + v + ' .x-grid-row'), r = rows[rows.length - 1].getBoundingClientRect(),
      vue = document.getElementById(v).getBoundingClientRect(), t = Ext.ComponentQuery.query(o + ' #mlPages')[0].el.dom.getBoundingClientRect();
      return { ligne: r.bottom <= vue.bottom + 1 && r.top >= vue.top - 1, barre: t.bottom <= window.innerHeight && t.top >= 0, hauteur: window.innerHeight }; }, [O, vueL]);
    ok('9. 1280×600 : la 25e ligne se fait défiler à l\'écran, la barre de pages reste visible', bas.ligne && bas.barre, JSON.stringify(bas));
    await pa.click('#' + await pa.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlPages')[0].down('#next').getId(), O));
    await attendreListe(pa);
    const page2 = (await liste(pa)).map((r) => r.id);
    const base2 = lignesQ(`SELECT id FROM maj_rapide_reserve WHERE lg_EMPLACEMENT_ID = '${EMPL}' AND lg_USER_ID = '${USER_B}' AND dt_CREATED >= CURDATE() - INTERVAL 30 DAY ORDER BY dt_CREATED DESC, id DESC LIMIT 25, 25`).map((l) => l[0]);
    ok('9. Page suivante : les MAJ 26 et suivantes = base, dans l\'ordre', JSON.stringify(page2) === JSON.stringify(base2) && page2.length === totalBase - 25, JSON.stringify(page2) + ' / ' + JSON.stringify(base2));

    /* contre-verification Codex : l'ancienne route ne rattache jamais une ligne d'une MAJ (ici celle de B, par A) */
    const ligneB = q(`SELECT l.id FROM maj_rapide_reserve_ligne l JOIN maj_rapide_reserve m ON m.id = l.maj_id WHERE m.lg_USER_ID = '${USER_B}' AND l.lg_FAMILLE_ID = '${ID(5)}' AND l.statut = 'A_VALIDER' ORDER BY l.id LIMIT 1`);
    const stockP5 = stocks()[ID(5)], mvtP5 = mouvements().filter((m) => m.startsWith(ID(5))).length;
    const forge = await A3.api('POST', '../api/v1/reserve/maj-rapide', { lignes: [{ lg_FAMILLE_ID: ID(5), rayonVu: 5, reserveVu: 5, rayon: 6, reserve: 4, motifId: Number(q('SELECT id FROM motif_maj_rapide_reserve WHERE actif = 1 ORDER BY ordre, libelle LIMIT 1')), majLigneId: Number(ligneB) }] });
    ok('Ancienne route avec la ligne d\'une MAJ de B (majLigneId) : refusée, rien d\'écrit (stock, mouvement, ligne de B)',
      forge.success !== true && stocks()[ID(5)] === stockP5 && mouvements().filter((m) => m.startsWith(ID(5))).length === mvtP5
      && q(`SELECT CONCAT(statut, '|', IFNULL(lg_USER_VALIDATION, '-')) FROM maj_rapide_reserve_ligne WHERE id = ${Number(ligneB) || 0}`) === 'A_VALIDER|-', JSON.stringify(forge).slice(0, 300));
    const erreurs = sessions.flatMap((s) => s.erreurs);
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', fenetres.length === 0 && erreurs.length === 0, fenetres.concat(erreurs).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    for (const s of sessions) { await s.b.close().catch(() => {}); }
    retirer();
    droits.forEach((d) => { d.reprendre(); d.remettre(); });
    droitAnnuler.reprendre();
    droitAnnuler.remettre();
    ok('Nettoyage : produits, MAJ, mouvements et inventaire d\'essai retirés, droits remis', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS})`) === '0' && q('SELECT COUNT(*) FROM t_inventaire') === inventairesAvant
      && (!tableMaj() || q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id > ${MAJ_DEPART} AND lg_USER_ID IN ('${USER_A}', '${USER_B}')`) === '0'));
    fs.rmSync(dossier, { recursive: true, force: true });
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
