/* DEMANDE DU 13/12 (ferke, après l'inventaire et la mise en place de la réserve) : LISTE RÉSERVE, régler les produits
 * déjà en réserve à partir du stock compté.
 *
 * Constat : après la mise en place, 264 produits sont en réserve avec une capacité 0 et sans seuil ; la règle de
 * l'onglet ne s'appliquait qu'aux produits que l'on coche, jamais à ceux déjà en réserve (« impossible d'appliquer les
 * valeurs seuil maxi et mini rayon »). Décision : capacité maxi rayon = stock rayon compté (stock réserve si le rayon
 * est à 0), seuil mini rayon = la moitié par défaut ; bouton « Appliquer à la recherche » (question dans le bouton),
 * puis « Enregistrer ».
 *
 * Jeu d'essai (retiré à la fin), produits ZZAUDIT LRS, valeurs différentes d'une ligne à l'autre :
 *   P1 en réserve, rayon 36, réserve 155, capacité 0 → 36 / 18 ;
 *   P2 en réserve, rayon 0, réserve 40, capacité 0 → 40 / 20 (rayon vide : la réserve) ;
 *   P3 en réserve, rayon 7, réserve 5, capacité 10 / 4 → 7 / 4 ;
 *   P4 hors réserve, rayon 20 : jamais touché ;
 *   P5 en réserve, rayon 0, réserve 0, capacité 0 : rien à proposer, inchangé ;
 *   P6 en réserve, rayon 9, réserve 3, seuil saisi à la main à 2 avant la règle → 9 / 2 (la saisie est gardée).
 * Parcours à la souris à 1280 × 600 : onglet LISTE RÉSERVE, recherche, « stock rayon », saisie, « Appliquer à la
 * recherche » (deux clics), « Enregistrer » (deux clics), page rechargée : écran = base ; bilan : aucun stock, aucun
 * mouvement, aucun autre produit ; ergonomie de la barre de la règle à 1280 × 600, 1366 × 768 et 1920 × 1080.
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec } = C;

const EMPL = '1';
const P = [
  { k: 1, res: 1, rayon: 36, reserve: 155, cap: 0, seuil: null, attendu: '1|36|18' },
  { k: 2, res: 1, rayon: 0, reserve: 40, cap: 0, seuil: null, attendu: '1|40|20' },
  { k: 3, res: 1, rayon: 7, reserve: 5, cap: 10, seuil: 4, attendu: '1|7|4' },
  { k: 4, res: 0, rayon: 20, reserve: 0, cap: null, seuil: null, attendu: '0|N|N' },
  { k: 5, res: 1, rayon: 0, reserve: 0, cap: 0, seuil: null, attendu: '1|0|N' },
  { k: 6, res: 1, rayon: 9, reserve: 3, cap: 0, seuil: null, attendu: '1|9|2' },
];
const ID = (k) => 'ZZAUDIT-LRS-' + k;
const IDS = P.map((x) => "'" + ID(x.k) + "'").join(',');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function retirer() {
  const refus = q("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 't_liste_reserve_refus'") === '1';
  exec((refus ? `DELETE FROM t_liste_reserve_refus WHERE lg_FAMILLE_ID IN (${IDS});` : '') + ` DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_prevision_produit WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS});`);
}
const reglages = () => Object.fromEntries(q(`SELECT lg_FAMILLE_ID, CONCAT_WS('|', COALESCE(bool_RESERVE, 0), IFNULL(int_SEUIL_RESERVE, 'N'), IFNULL(int_SEUIL_MINI_RAYON, 'N'))`
  + ` FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`).split('\n').filter(Boolean).map((l) => l.replace(/\r/g, '').split('\t')));
const stocks = () => q(`SELECT GROUP_CONCAT(CONCAT_WS(':', s.lg_FAMILLE_ID, s.int_NUMBER_AVAILABLE, IFNULL(t.int_NUMBER, '-')) ORDER BY s.lg_FAMILLE_ID) FROM t_famille_stock s`
  + ` LEFT JOIN t_type_stock_famille t ON t.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '${EMPL}' WHERE s.lg_FAMILLE_ID IN (${IDS})`);

(async () => {
  retirer();
  const modeles = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_RESERVE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 6").split(/\r?\n/);
  P.forEach((x, i) => {
    exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modeles[i]}';`
      + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${ID(x.k)}', int_CIP = 'ZZLRS${x.k}', int_EAN13 = NULL, str_NAME = 'ZZAUDIT LRS ${x.k}', str_DESCRIPTION = 'ZZAUDIT LRS ${x.k} PRODUIT ESSAI',`
      + ` bool_RESERVE = ${x.res}, int_SEUIL_RESERVE = ${x.cap === null ? 'NULL' : x.cap}, int_SEUIL_MINI_RAYON = ${x.seuil === null ? 'NULL' : x.seuil}, lg_FAMILLE_PARENT_ID = '${ID(x.k)}';`
      + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
      + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modeles[i]}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
      + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${ID(x.k)}-S', lg_FAMILLE_ID = '${ID(x.k)}', int_NUMBER = ${x.rayon}, int_NUMBER_AVAILABLE = ${x.rayon};`
      + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
      + (x.res ? ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
        + ` VALUES ('${ID(x.k)}-R', '${ID(x.k)}', '2', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${x.reserve})` : ''));
  });
  const avant = reglages(), stocksAvant = stocks();
  const autresAvant = q(`SELECT CONCAT(COUNT(*), '|', SUM(COALESCE(bool_RESERVE, 0)), '|', SUM(COALESCE(int_SEUIL_RESERVE, 0)), '|', SUM(COALESCE(int_SEUIL_MINI_RAYON, 0))) FROM t_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const mvtAvant = q('SELECT COUNT(*) FROM t_mouvement_reserve');
  ok('Jeu d\'essai : 6 produits (5 en réserve dont 4 à capacité 0, 1 hors réserve)', Object.keys(avant).length === 6 && avant[ID(1)] === '1|0|N', JSON.stringify(avant));

  const sess = await C.connecter();
  const { p, erreurs } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const G = '#reservemanagerID #ongletListe';
  const charge = () => p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletListe'); return g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  const ouvrir = async () => {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').tab.getId()));
    await charge();
    await V.cliquer(p, G + ' #lrRecherche');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('ZZAUDIT LRS', { delay: 20 });
    await p.keyboard.press('Enter');
    await pause(300);
    await charge();
  };
  const vue = () => p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').getView().getEl().id);
  /* cellules affichees par CIP : rayon, reserve, capacite, seuil, etat */
  const ecran = () => p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletListe'), cols = g.headerCt.getGridColumns();
    const i = (d) => cols.findIndex((c) => c.dataIndex === d), ie = cols.findIndex((c) => c.text === 'État');
    return Object.fromEntries(g.getStore().getRange().map((r) => { const td = g.getView().getNode(r).querySelectorAll('td');
      return [r.get('cip'), [i('stockRayon'), i('stockReserve'), i('capacite'), i('seuilMini'), ie].map((n) => td[n].innerText.trim()).join('|')]; })); });
  const saisirSeuil = async (k, valeur) => {
    const n = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletListe').headerCt.getGridColumns().findIndex((c) => c.dataIndex === 'seuilMini'));
    await p.locator('#' + await vue() + ' .x-grid-row').filter({ hasText: 'ZZLRS' + k }).first().locator('td').nth(n).click();
    await pause(250);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(valeur));
    await p.keyboard.press('Enter');
    await pause(250);
  };
  const visible = (sel) => p.evaluate((s) => { const b = Ext.ComponentQuery.query(s)[0]; if (!b || !b.getEl() || !b.isVisible(true)) { return null; }
    const r = b.getEl().dom.getBoundingClientRect(), d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { gauche: Math.round(r.left), droite: Math.round(r.right), l: window.innerWidth, h: window.innerHeight,
      ok: r.width > 0 && r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight && !!d && b.getEl().dom.contains(d) }; }, sel);
  try {
    await ouvrir();
    let E = await ecran();
    ok('Recherche « ZZAUDIT LRS » : les 6 produits d\'essai', Object.keys(E).length === 6, JSON.stringify(E));

    /* ---- ergonomie de la barre de la regle ---- */
    for (const [w, h] of [[1920, 1080], [1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: w, height: h });
      await pause(700);
      const vus = {};
      for (const s of ['#lrBase button[valeur=STOCK]', '#lrJours', '#lrSeuil button[valeur=DEMI]', '#lrAppliquer', '#lrImporter', '#lrCocherTout', '#lrDecocherTout', '#lrEnregistrer']) {
        vus[s] = await visible(G + ' ' + s);
      }
      ok(`Ergonomie ${w}×${h} : choix « stock rayon », seuil ½, « Appliquer à la recherche », Importer, Cocher/Décocher, Enregistrer visibles et cliquables`,
        Object.values(vus).every((v) => v && v.ok), JSON.stringify(vus));
    }

    /* ---- 1. base « stock rayon » : seuil ½ choisi d'office, jours sans objet ---- */
    await V.cliquer(p, G + ' #lrBase button[valeur=STOCK]');
    await pause(300);
    const regle = await p.evaluate((g) => { const c = Ext.ComponentQuery.query(g)[0]; return [c.baseCapacite, c.regleSeuil, c.down('#lrJours').isDisabled()].join('|'); }, G);
    ok('1. « stock rayon » choisi : seuil ½ par défaut, nombre de jours désactivé', regle === 'STOCK|DEMI|true', regle);

    /* ---- 2. saisie a la main gardee, puis regle appliquee a la recherche ---- */
    await saisirSeuil(6, 2);
    await V.cliquer(p, G + ' #lrAppliquer');
    await pause(400);
    const question = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getText(), G + ' #lrAppliquer');
    await V.cliquer(p, G + ' #lrAppliquer');
    await p.waitForFunction((s) => /réglage/.test(Ext.ComponentQuery.query(s)[0].getText()), G + ' #lrAppliquer', { timeout: 30000 }).catch(() => {});
    const fin = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getText(), G + ' #lrAppliquer');
    ok('2. « Appliquer à la recherche » : question dans le bouton, puis 4 réglages proposés et 1 sans valeur', /Appliquer la règle .*\?/.test(question)
      && /4 réglage\(s\) proposé\(s\), 1 sans valeur/.test(fin), question + ' / ' + fin);
    E = await ecran();
    ok('2. Écran avant enregistrement : P1 0 → 36 et seuil 18, P2 40 / 20, P3 10 → 7 / 4, P6 9 / 2 ✎, P4 et P5 inchangés',
      E.ZZLRS1.split('|').slice(2, 4).join('|') === '0 → 36|— → 18' && E.ZZLRS2.split('|').slice(2, 4).join('|') === '0 → 40|— → 20' && E.ZZLRS3.split('|')[2] === '10 → 7'
      && /2 ✎/.test(E.ZZLRS6.split('|')[3]) && /Règle appliquée/.test(E.ZZLRS1) && !/Règle/.test(E.ZZLRS4) && !/Règle/.test(E.ZZLRS5), JSON.stringify(E));

    /* ---- 3. enregistrer : base = attendu ---- */
    await V.cliquer(p, G + ' #lrEnregistrer');
    await pause(600);
    const qEnr = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getText(), G + ' #lrEnregistrer');
    await V.cliquer(p, G + ' #lrEnregistrer');
    await p.waitForFunction((s) => /enregistré|refus|Échec/.test(Ext.ComponentQuery.query(s)[0].getText()), G + ' #lrEnregistrer', { timeout: 30000 });
    const tEnr = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getText(), G + ' #lrEnregistrer');
    await charge();
    const apres = reglages();
    ok('3. « Enregistrer » (question dans le bouton) : 4 réglages enregistrés, aucun refus', /4 réglage/.test(qEnr) && /4 produit\(s\) enregistré\(s\)/.test(tEnr) && !/refus/.test(tEnr), qEnr + ' / ' + tEnr);
    P.forEach((x) => ok(`3. Base P${x.k} : ${x.attendu}`, apres[ID(x.k)] === x.attendu, apres[ID(x.k)]));

    /* ---- 4. bilan ---- */
    ok('4. Bilan : stocks rayon et réserve inchangés, aucun mouvement de réserve, aucun autre produit modifié', stocks() === stocksAvant
      && q('SELECT COUNT(*) FROM t_mouvement_reserve') === mvtAvant
      && q(`SELECT CONCAT(COUNT(*), '|', SUM(COALESCE(bool_RESERVE, 0)), '|', SUM(COALESCE(int_SEUIL_RESERVE, 0)), '|', SUM(COALESCE(int_SEUIL_MINI_RAYON, 0))) FROM t_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresAvant);

    /* ---- 5. page rechargee : ecran = base ---- */
    await p.reload();
    await ouvrir();
    E = await ecran();
    const ecranBase = P.every((x) => { const c = E['ZZLRS' + x.k].split('|'), b = apres[ID(x.k)].split('|');
      return x.res === 0 || (c[2] === b[1] && (b[2] === 'N' ? /à saisir|—/.test(c[3]) : c[3] === b[2])); });
    ok('5. Page rechargée : capacité et seuil affichés = base, ligne par ligne', ecranBase, JSON.stringify(E) + ' / ' + JSON.stringify(apres));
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
