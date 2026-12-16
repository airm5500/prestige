/* PLAN DU 15/12, POINT 1 : LISTE RÉSERVE, saisie enchaînée au clavier.
 *
 * Demande : après la saisie du produit (recherche + Entrée), le curseur va dans « Capacité maxi rayon » ; après la
 * valeur (Entrée), dans « Seuil mini rayon » (stock mini) ; ensuite Entrée revient dans la recherche produit. Le texte
 * est présélectionné à l'arrivée dans chaque champ : une frappe remplace la valeur au lieu de la compléter.
 *
 * Jeu d'essai (retiré à la fin) : 4 produits clonés (CIP ZZLRS1 à ZZLRS4), valeurs différentes :
 *   P1 en réserve 8 / 3 ; P2 hors réserve (VMJ 6) ; P3 en réserve 12 / 5 ; P4 hors réserve (VMJ 2).
 * Parcours au clavier et à la souris, à 1280 × 600 :
 *  1. recherche ZZLRS1 + Entrée : curseur dans la capacité de P1, « 8 » sélectionné ; frappe 15 + Entrée : curseur
 *     dans le seuil, « 3 » sélectionné ; frappe 6 + Entrée : curseur dans la recherche, « ZZLRS1 » sélectionné ;
 *  2. la frappe ZZLRS2 remplace la recherche ; P2 (hors réserve) : 4 puis 2 → P2 coché « Nouveau » ;
 *  3. ZZLRS3 puis Entrée, Entrée, Entrée sans rien taper : aucun changement pour P3 ;
 *  4. ZZLRS4 (hors réserve) puis Tab, Entrée sans rien taper : Tab ouvre son seuil, P4 n'est pas coché ;
 *     4 bis. capacité 5 tapée : P4 coché, le seuil proposé suit la règle VMJ (⅔ de 5 = 4) ;
 *     4 ter. P3 décoché (à retirer), puis 13 / 6 tapés : il est recoché ;
 *  5. clic dans la capacité de P1 (souris) : « 15 » sélectionné, la frappe 16 remplace (pas 1516) ; puis clic dans le
 *     seuil ouvert après Entrée : « 6 » reste sélectionné, la frappe 7 remplace ;
 *  6. clic dans la recherche pendant la saisie du seuil : le curseur y reste (avant : ExtJS le rendait à la grille et
 *     Ctrl + A cochait toute la page) ; recherche sans résultat : le curseur reste dans la recherche, texte sélectionné ;
 *  7. Ctrl + S deux fois pendant une saisie (17 tapé sans Entrée) : la valeur tapée compte ; bilan en base exact
 *     (P1 17 / 7, P2 4 / 2, P3 13 / 6, P4 5 / 4, aucun autre produit modifié, contrôle ligne par ligne) ; rapprochement écran rechargé = base ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/stock/test-liste-reserve-saisie-clavier-1512.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec } = C;

const EMPL = '1';
const P = [
  { k: 1, prevu: 240, res: 1, cap: 8, seuil: 3 },
  { k: 2, prevu: 180, res: 0, cap: null, seuil: null },
  { k: 3, prevu: 90, res: 1, cap: 12, seuil: 5 },
  { k: 4, prevu: 60, res: 0, cap: null, seuil: null },
];
const ID = (k) => 'ZZAUDIT-LRS-' + k;
const IDS = P.map((x) => "'" + ID(x.k) + "'").join(',');
const tableRefus = () => q("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 't_liste_reserve_refus'") === '1';

function retirer() {
  exec((tableRefus() ? `DELETE FROM t_liste_reserve_refus WHERE lg_FAMILLE_ID IN (${IDS});` : '')
    + ` DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_prevision_produit WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS});`);
}
const base = () => Object.fromEntries(q(`SELECT f.lg_FAMILLE_ID, CONCAT_WS('|', COALESCE(f.bool_RESERVE, 0), IFNULL(f.int_SEUIL_RESERVE, 'N'), IFNULL(f.int_SEUIL_MINI_RAYON, 'N'),`
  + ` (SELECT COUNT(*) FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '${EMPL}'))`
  + ` FROM t_famille f WHERE f.lg_FAMILLE_ID IN (${IDS})`).split('\n').filter(Boolean).map((l) => l.replace(/\r/g, '').split('\t')));
/* autres produits : somme de controle ligne par ligne (deux changements ne se compensent pas) */
const autres = () => q(`SELECT CONCAT(COUNT(*), '|', BIT_XOR(CRC32(CONCAT_WS('|', lg_FAMILLE_ID, COALESCE(bool_RESERVE, 0), IFNULL(int_SEUIL_RESERVE, 'N'), IFNULL(int_SEUIL_MINI_RAYON, 'N'))))) FROM t_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`);

(async () => {
  retirer();
  const modeles = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_RESERVE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 4").split(/\r?\n/);
  P.forEach((x, i) => {
    exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modeles[i]}';`
      + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${ID(x.k)}', int_CIP = 'ZZLRS${x.k}', int_EAN13 = NULL, str_NAME = 'ZZAUDIT LRS ${x.k}', str_DESCRIPTION = 'ZZAUDIT LRS ${x.k} PRODUIT ESSAI',`
      + ` bool_RESERVE = ${x.res}, int_SEUIL_RESERVE = ${x.cap === null ? 'NULL' : x.cap}, int_SEUIL_MINI_RAYON = ${x.seuil === null ? 'NULL' : x.seuil}, lg_FAMILLE_PARENT_ID = '${ID(x.k)}';`
      + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
      + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modeles[i]}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
      + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${ID(x.k)}-S', lg_FAMILLE_ID = '${ID(x.k)}', int_NUMBER = ${10 + 3 * x.k}, int_NUMBER_AVAILABLE = ${10 + 3 * x.k};`
      + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
      + ` INSERT INTO t_prevision_produit (lg_FAMILLE_ID, lg_EMPLACEMENT_ID, methode, prevu_mois, dt_CALCUL) VALUES ('${ID(x.k)}', '${EMPL}', 'ESSAI', ${x.prevu}, NOW());`
      + (x.res ? ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
        + ` VALUES ('${ID(x.k)}-R', '${ID(x.k)}', '2', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', 0)` : ''));
  });
  const avant = base();
  const autresAvant = autres();
  ok('Jeu d\'essai : 4 produits (2 en réserve, 2 hors réserve)', Object.keys(avant).length === 4 && avant[ID(1)] === '1|8|3|1' && avant[ID(2)] === '0|N|N|0'
    && avant[ID(3)] === '1|12|5|1', JSON.stringify(avant));

  const sess = await C.connecter();
  const { p, erreurs } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const G = '#reservemanagerID #ongletListe';
  const charge = () => p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletListe'); return g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  /* ou est le curseur : editeur de cellule (colonne, CIP), recherche, ou ailleurs ; texte et selection */
  const focus = () => p.evaluate(() => {
    const g = Ext.getCmp('reservemanagerID').down('#ongletListe'), a = document.activeElement, pl = g.getPlugin('lrEdition');
    const r = { tag: a ? a.tagName : '', valeur: a && 'value' in a ? a.value : null, debut: a ? a.selectionStart : null, fin: a ? a.selectionEnd : null };
    const rech = g.down('#lrRecherche');
    if (rech && rech.inputEl && a === rech.inputEl.dom) { r.ou = 'recherche'; return r; }
    const col = pl.getActiveColumn && pl.getActiveColumn(), rec = pl.getActiveRecord && pl.getActiveRecord();
    if (col && rec && pl.getActiveEditor() && pl.getActiveEditor().field.inputEl && a === pl.getActiveEditor().field.inputEl.dom) {
      r.ou = col.dataIndex + ':' + rec.get('cip');
      return r;
    }
    r.ou = 'ailleurs';
    return r;
  });
  /* attend que le curseur arrive a l'endroit voulu (ou 3 s), puis rend l'etat */
  const attendreFocus = async (ou) => {
    await p.waitForFunction((o) => {
      const g = Ext.getCmp('reservemanagerID').down('#ongletListe'), a = document.activeElement, pl = g.getPlugin('lrEdition');
      if (o === 'recherche') { return a === g.down('#lrRecherche').inputEl.dom; }
      const col = pl.getActiveColumn(), rec = pl.getActiveRecord();
      return !!(col && rec && (col.dataIndex + ':' + rec.get('cip')) === o && a === pl.getActiveEditor().field.inputEl.dom);
    }, ou, { timeout: 3000 }).catch(() => null);
    await p.waitForTimeout(80);
    return focus();
  };
  const toutSelectionne = (f) => f.valeur !== null && f.valeur !== '' && f.debut === 0 && f.fin === f.valeur.length;
  const decrire = (f) => JSON.stringify(f);
  const ouvrir = async () => {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').tab.getId()));
    await charge();
  };
  const chercher = async (texte) => {
    await p.keyboard.type(texte, { delay: 20 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    await charge();
  };
  const taper = async (texte) => {
    if (texte !== '') { await p.keyboard.type(texte, { delay: 20 }); }
    await p.keyboard.press('Enter');
  };
  const lignes = () => p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletListe');
    const col = (di) => g.columns.findIndex((c) => c.dataIndex === di);
    return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r), td = tr ? Array.from(tr.querySelectorAll('td')) : [];
      return { cip: r.get('cip'), cap: td[col('capacite')] ? td[col('capacite')].innerText.trim() : '', seuil: td[col('seuilMini')] ? td[col('seuilMini')].innerText.trim() : '',
        coche: td[0] ? td[0].innerText.trim() : '', etat: td[td.length - 1] ? td[td.length - 1].innerText.trim() : '' }; }); });
  const bandeau = () => p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe #lrEnregistrer').getText());
  try {
    await ouvrir();
    await V.cliquer(p, G + ' #lrRecherche');
    /* un humain ne tape pas dans la milliseconde du clic : la preselection d'ExtJS est differee d'1 ms (Chrome) */
    await p.waitForTimeout(150);

    /* ---- 1. P1 en reserve : recherche -> capacite -> seuil -> recherche ---- */
    await chercher('ZZLRS1');
    let f = await attendreFocus('capacite:ZZLRS1');
    ok('1. Après la recherche + Entrée, le curseur est dans la capacité maxi rayon de P1', f.ou === 'capacite:ZZLRS1', decrire(f));
    ok('1. Capacité : « 8 » présélectionné à l\'arrivée', f.ou === 'capacite:ZZLRS1' && f.valeur === '8' && toutSelectionne(f), decrire(f));
    await taper('15');
    f = await attendreFocus('seuilMini:ZZLRS1');
    ok('1. Après la capacité + Entrée, le curseur est dans le seuil mini rayon de P1', f.ou === 'seuilMini:ZZLRS1', decrire(f));
    ok('1. Seuil : « 3 » présélectionné à l\'arrivée', f.ou === 'seuilMini:ZZLRS1' && f.valeur === '3' && toutSelectionne(f), decrire(f));
    await taper('6');
    f = await attendreFocus('recherche');
    ok('1. Après le seuil + Entrée, le curseur revient dans la recherche produit', f.ou === 'recherche', decrire(f));
    ok('1. Recherche : « ZZLRS1 » présélectionné', f.ou === 'recherche' && f.valeur === 'ZZLRS1' && toutSelectionne(f), decrire(f));
    let L = await lignes();
    ok('1. Écran : P1 affiche 15 et 6 saisis à la main (✎)', L.length === 1 && /^15/.test(L[0].cap) && /^6/.test(L[0].seuil) && /✎/.test(L[0].cap + L[0].seuil), JSON.stringify(L));

    /* ---- 2. P2 hors reserve : la frappe remplace la recherche, la saisie coche le produit ---- */
    await chercher('ZZLRS2');
    L = await lignes();
    ok('2. La frappe remplace la recherche (texte présélectionné) : P2 seul affiché', L.length === 1 && L[0].cip === 'ZZLRS2', JSON.stringify(L));
    f = await attendreFocus('capacite:ZZLRS2');
    ok('2. P2 hors réserve : le curseur est dans sa capacité', f.ou === 'capacite:ZZLRS2', decrire(f));
    await taper('4');
    f = await attendreFocus('seuilMini:ZZLRS2');
    ok('2. P2 : puis dans son seuil', f.ou === 'seuilMini:ZZLRS2', decrire(f));
    await taper('2');
    f = await attendreFocus('recherche');
    L = await lignes();
    ok('2. P2 : retour à la recherche, P2 coché « Nouveau » à 4 / 2', f.ou === 'recherche' && L.length === 1 && L[0].coche === '☑' && /^4/.test(L[0].cap) && /^2/.test(L[0].seuil)
      && /Nouveau/.test(L[0].etat), decrire(f) + ' ' + JSON.stringify(L));

    /* ---- 3. P3 : Entree sans rien taper ne change rien ---- */
    await chercher('ZZLRS3');
    f = await attendreFocus('capacite:ZZLRS3');
    const f3 = f;
    await taper('');
    f = await attendreFocus('seuilMini:ZZLRS3');
    const f3b = f;
    await taper('');
    f = await attendreFocus('recherche');
    L = await lignes();
    ok('3. P3 : Entrée, Entrée, Entrée sans frappe : capacité « 12 », seuil « 5 », retour à la recherche', f3.ou === 'capacite:ZZLRS3' && f3.valeur === '12'
      && f3b.ou === 'seuilMini:ZZLRS3' && f3b.valeur === '5' && f.ou === 'recherche', decrire(f3) + decrire(f3b) + decrire(f));
    ok('3. P3 : aucun changement (« Déjà en réserve »), le bandeau compte 2 changements', L.length === 1 && /Déjà en réserve/.test(L[0].etat) && /2 changement/.test(await bandeau()),
      JSON.stringify(L) + ' ' + await bandeau());

    /* ---- 4. P4 hors reserve : Tab puis Entree sans frappe ne le coche pas ---- */
    await chercher('ZZLRS4');
    f = await attendreFocus('capacite:ZZLRS4');
    const f4 = f;
    await p.keyboard.press('Tab');
    const f4b = await attendreFocus('seuilMini:ZZLRS4');
    ok('4. P4 hors réserve : Tab depuis la capacité ouvre son seuil', f4b.ou === 'seuilMini:ZZLRS4', decrire(f4b));
    await taper('');
    f = await attendreFocus('recherche');
    L = await lignes();
    ok('4. P4 hors réserve : sans frappe il n\'est pas coché, retour à la recherche', f4.ou === 'capacite:ZZLRS4' && f.ou === 'recherche' && L.length === 1 && L[0].coche === '☐'
      && /2 changement/.test(await bandeau()), decrire(f4) + decrire(f) + JSON.stringify(L));

    /* ---- 4 bis. P4 (VMJ 2) : la capacite tapee le coche, le seuil propose suit la regle (⅔ de 5 = 4) ---- */
    await chercher('ZZLRS4');
    await attendreFocus('capacite:ZZLRS4');
    await taper('5');
    f = await attendreFocus('seuilMini:ZZLRS4');
    ok('4 bis. P4 : capacité 5 tapée, le seuil propose « 4 » (règle ⅔), présélectionné', f.ou === 'seuilMini:ZZLRS4' && f.valeur === '4' && toutSelectionne(f), decrire(f));
    await taper('');
    f = await attendreFocus('recherche');
    L = await lignes();
    ok('4 bis. P4 : coché « Nouveau » à 5 / 4, 3 changements', f.ou === 'recherche' && L.length === 1 && L[0].coche === '☑' && /^5/.test(L[0].cap) && /4/.test(L[0].seuil)
      && /Nouveau/.test(L[0].etat) && /3 changement/.test(await bandeau()), JSON.stringify(L) + ' ' + await bandeau());

    /* ---- 4 ter. P3 decoche (en attente de retrait), puis capacite et seuil tapes : il est recoche ---- */
    await chercher('ZZLRS3');
    await attendreFocus('capacite:ZZLRS3');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    const vue3 = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').getView().getEl().id);
    await p.locator('#' + vue3 + ' .x-grid-row').filter({ hasText: 'ZZLRS3' }).first().locator('.lr-case').click();
    await p.waitForTimeout(200);
    L = await lignes();
    ok('4 ter. P3 décoché : « À retirer »', L.length === 1 && L[0].coche === '☐' && /retirer/.test(L[0].etat), JSON.stringify(L));
    await V.cliquer(p, G + ' #lrRecherche');
    await p.waitForTimeout(150);
    await p.keyboard.press('Control+A');
    await chercher('ZZLRS3');
    f = await attendreFocus('capacite:ZZLRS3');
    await taper('13');
    await attendreFocus('seuilMini:ZZLRS3');
    await taper('6');
    f = await attendreFocus('recherche');
    L = await lignes();
    ok('4 ter. P3 : 13 / 6 tapés, il est recoché (« Réglage modifié »), 4 changements', f.ou === 'recherche' && L.length === 1 && L[0].coche === '☑' && /^13/.test(L[0].cap)
      && /^6/.test(L[0].seuil) && /Réglage modifié/.test(L[0].etat) && /4 changement/.test(await bandeau()), JSON.stringify(L) + ' ' + await bandeau());

    /* ---- 5. a la souris : clic dans la capacite de P1, la frappe remplace ---- */
    await chercher('ZZLRS');
    L = await lignes();
    ok('5. Recherche « ZZLRS » : les 4 produits', L.length === 4, JSON.stringify(L));
    /* l'editeur ouvert sur la capacite du premier produit recouvre la cellule : Echap le ferme sans rien changer */
    await attendreFocus('capacite:ZZLRS1');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    const ouvert = await p.evaluate(() => !!Ext.getCmp('reservemanagerID').down('#ongletListe').getPlugin('lrEdition').getActiveEditor());
    ok('5. Échap ferme l\'éditeur ouvert sur P1 sans rien changer (4 changements)', !ouvert && /4 changement/.test(await bandeau()), ouvert + ' ' + await bandeau());
    const vue = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').getView().getEl().id);
    const iCap = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').columns.findIndex((c) => c.dataIndex === 'capacite'));
    await p.locator('#' + vue + ' .x-grid-row').filter({ hasText: 'ZZLRS1' }).first().locator('td').nth(iCap).click();
    f = await attendreFocus('capacite:ZZLRS1');
    ok('5. Clic dans la capacité de P1 : la valeur en cours « 15 » est présélectionnée', f.ou === 'capacite:ZZLRS1' && f.valeur === '15' && toutSelectionne(f), decrire(f));
    await taper('16');
    await p.waitForTimeout(300);
    L = await lignes();
    const l1 = L.find((l) => l.cip === 'ZZLRS1');
    ok('5. La frappe 16 remplace 15 (pas 1516)', l1 && /^16/.test(l1.cap), JSON.stringify(l1));

    /* ---- 6. recherche sans resultat ---- */
    /* 5 bis. le seuil de P1 s'est ouvert apres Entree : un clic de souris dedans ne doit pas y poser le curseur au
       milieu du texte (la frappe completerait « 6 ») */
    f = await attendreFocus('seuilMini:ZZLRS1');
    const ed = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').getPlugin('lrEdition').getActiveEditor().field.inputEl.id);
    const boite = await p.locator('#' + ed).boundingBox();
    await p.mouse.click(boite.x + boite.width - 4, boite.y + boite.height / 2);
    await p.waitForTimeout(150);
    f = await focus();
    ok('5 bis. Clic dans le seuil déjà ouvert : « 6 » reste présélectionné', f.ou === 'seuilMini:ZZLRS1' && f.valeur === '6' && toutSelectionne(f), decrire(f));
    await p.keyboard.type('7', { delay: 20 });
    /* 6. le seuil de P1 est en cours de saisie : un clic dans la recherche doit y laisser le curseur */
    await V.cliquer(p, G + ' #lrRecherche');
    await p.waitForTimeout(150);
    f = await focus();
    ok('6. Clic dans la recherche pendant une saisie de cellule : le curseur reste dans la recherche', f.ou === 'recherche', decrire(f));
    await p.keyboard.press('Control+A');
    await chercher('ZZLRSAUCUN');
    f = await attendreFocus('recherche');
    ok('6. Recherche sans résultat : le curseur reste dans la recherche, texte présélectionné', f.ou === 'recherche' && f.valeur === 'ZZLRSAUCUN' && toutSelectionne(f), decrire(f));

    /* ---- 7. Ctrl + S pendant une saisie (17 tape dans la capacite de P1, sans Entree), bilan, rapprochement ---- */
    await chercher('ZZLRS1');
    await attendreFocus('capacite:ZZLRS1');
    await p.keyboard.type('17', { delay: 20 });
    await p.keyboard.press('Control+S');
    await p.waitForTimeout(600);
    await p.keyboard.press('Control+S');
    await p.waitForFunction(() => /refus|enregistré|Échec/.test(Ext.getCmp('reservemanagerID').down('#ongletListe #lrEnregistrer').getText()), null, { timeout: 30000 }).catch(() => null);
    const t = await bandeau();
    ok('7. Ctrl + S (deux fois) : 4 produits enregistrés, aucun refus', /4 produit\(s\) enregistré\(s\)$/.test(t), t);
    const apres = base();
    const attendu = { ...avant };
    attendu[ID(1)] = '1|17|7|1';
    attendu[ID(2)] = '1|4|2|1';
    attendu[ID(3)] = '1|13|6|1';
    attendu[ID(4)] = '1|5|4|1';
    ok('7. Bilan en base : P1 17 / 7 (valeur tapée avant Ctrl + S), P2 4 / 2, P3 13 / 6, P4 5 / 4', JSON.stringify(apres) === JSON.stringify(attendu), JSON.stringify(apres));
    ok('7. Bilan : aucun autre produit modifié', autres() === autresAvant);
    await p.reload();
    await ouvrir();
    await V.cliquer(p, G + ' #lrRecherche');
    await p.waitForTimeout(150);
    await chercher('ZZLRS');
    await attendreFocus('capacite:ZZLRS1');
    await p.keyboard.press('Escape');
    await p.waitForTimeout(200);
    L = await lignes();
    const ecran = L.map((l) => l.cip + '|' + (l.coche === '☑' ? 1 : 0) + '|' + (l.cap.match(/\d+|—/) || [''])[0] + '|' + (l.seuil.match(/\d+|—/) || [''])[0]).sort();
    const enBase = P.map((x) => { const b = apres[ID(x.k)].split('|'); return 'ZZLRS' + x.k + '|' + b[0] + '|' + (b[1] === 'N' ? '—' : b[1]) + '|' + (b[2] === 'N' ? '—' : b[2]); }).sort();
    ok('7. Rapprochement : écran rechargé = base, ligne par ligne', JSON.stringify(ecran) === JSON.stringify(enBase), JSON.stringify(ecran) + ' / ' + JSON.stringify(enBase));

    /* ---- 8. contre-verification de Codex : Ctrl + S sur la PREMIERE saisie (aucun changement avant, bouton encore
       grise) : 15 tape dans la capacite de P3, sans Entree ---- */
    /* apres l'enregistrement, l'utilisateur clique dans la recherche (le curseur est sur la grille) */
    await V.cliquer(p, G + ' #lrRecherche');
    await p.keyboard.press('Control+A');
    await chercher('ZZLRS3');
    const f8 = await attendreFocus('capacite:ZZLRS3');
    ok('8. Recherche de P3 : le curseur est dans sa capacité, texte sélectionné', f8.ou === 'capacite:ZZLRS3' && toutSelectionne(f8), decrire(f8));
    await p.keyboard.type('15', { delay: 20 });
    const etat8 = () => p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletListe');
      const ed = g.getPlugin && g.getPlugin('lrEdition'); const a = document.activeElement;
      return { editing: !!(ed && ed.editing), actif: a && (a.tagName + '#' + a.id + '=' + a.value), changements: Object.keys(g.changements || {}).length }; });
    const avantS = await etat8();
    await p.keyboard.press('Control+S');
    await p.waitForTimeout(600);
    const conf = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe #lrEnregistrer').getText());
    ok('8. Ctrl + S sur la première saisie : la confirmation s\'affiche dans le bouton', /^Confirmer/.test(conf), conf + ' ' + JSON.stringify(avantS) + ' ' + JSON.stringify(await etat8()));
    await p.keyboard.press('Control+S');
    await p.waitForFunction(() => /refus|enregistré|Échec/.test(Ext.getCmp('reservemanagerID').down('#ongletListe #lrEnregistrer').getText()), null, { timeout: 30000 }).catch(() => null);
    const t8 = await bandeau();
    ok('8. Ctrl + S (deux fois) : 1 produit enregistré', /1 produit\(s\) enregistré\(s\)$/.test(t8), t8);
    /* le « ✓ enregistre » s'efface apres 2,5 s : le bouton doit alors dire l'etat reel (rien en attente : grise) */
    await p.waitForTimeout(3500);
    const bouton8 = await p.evaluate(() => { const b = Ext.getCmp('reservemanagerID').down('#ongletListe #lrEnregistrer'); return { texte: b.getText(), grise: b.isDisabled() }; });
    ok('8. 3 s après l\'enregistrement, le bouton dit l\'état réel : « Enregistrer », grisé', bouton8.texte === 'Enregistrer' && bouton8.grise, JSON.stringify(bouton8));
    const apres8 = base();
    attendu[ID(3)] = '1|15|6|1';
    ok('8. Bilan en base : P3 15 / 6, les autres inchangés', JSON.stringify(apres8) === JSON.stringify(attendu) && autres() === autresAvant, JSON.stringify(apres8));
    /* ---- 9. ergonomie de l'ecran complet a 1280 x 600, 1366 x 768 et 1920 x 1080 (liste entiere, sans filtre) ---- */
    await V.cliquer(p, G + ' #lrRecherche');
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    await charge();
    /* Entree ouvre la capacite du premier produit : Echap la referme, sinon la molette changerait ce nombre */
    await p.waitForTimeout(400);
    const enAttente = () => p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletListe');
      return Object.keys(g.changements).map((k) => { const c = g.changements[k]; return k + ':' + c.enReserve + '/' + c.capacite + '/' + c.seuilMini + ' base ' + c.base.enReserve + '/' + c.base.capacite + '/' + c.base.seuilMini; }); });
    const f9 = await focus(), av9 = await enAttente();
    /* capacite ouverte par Entree, rien tape : un clic ailleurs (la recherche) ne doit creer aucun changement */
    await V.cliquer(p, G + ' #lrRecherche');
    await p.waitForTimeout(400);
    const cl9 = await enAttente();
    ok('9. Capacité ouverte par Entrée, rien tapé, clic dans la recherche : aucun changement', cl9.length === 0, JSON.stringify({ f9, cl9 }));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    await charge();
    await p.waitForTimeout(400);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    const ap9 = await enAttente();
    ok('9. Liste entière, Échap dans la capacité ouverte par Entrée : aucun changement en attente', ap9.length === 0, JSON.stringify({ f9, av9, ap9 }));
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: '#reservemanagerID', grille: G, libelle: '9. Liste réserve',
      boutons: [G + ' #lrEnregistrer', G + ' #lrAnnuler'] });
    const apErgo = await enAttente();
    ok('9. Molette et pagination ne créent aucun changement', apErgo.length === 0, JSON.stringify(apErgo));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    retirer();
    ok('Nettoyage : produits d\'essai retirés', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0');
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
