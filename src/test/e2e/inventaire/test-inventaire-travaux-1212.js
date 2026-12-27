/* RETOUR DU 12/12 : TRAVAUX D'INVENTAIRE, ECRAN DE SAISIE D'UN INVENTAIRE (FICHE « OUVRIR L'INVENTAIRE »).
 *
 * Demandes (points 1a a 1i et 2) :
 *  1a. recherche dans « zone géo / emplacement » : la liste ne montre que les emplacements trouves (plus « Tous ») ;
 *      la touche du champ (F3) selectionne seulement son texte, sans ouvrir la liste (qui montrait tous les
 *      emplacements puis se vidait pour ne garder que l'emplacement en cours) ;
 *  1b. ligne surlignee de la liste lisible, sans liseré colore sur un bord ;
 *  1c. fleche haut / bas dans la saisie : le chiffre de la nouvelle ligne est selectionne dans tous les navigateurs
 *      (l'effet propre de la touche, qui sous Firefox deplace le curseur dans le champ, est annule) ;
 *  1d. colonne « Prix de vente » en rouge ;
 *  1e. liste des ecarts : sans ecart, F4 ou le bouton le disent sans generer de PDF ; nom du PDF avec « Total » ou le
 *      nom de l'emplacement choisi ;
 *  1f. une fiche au prix moyen pondere NULL vidait sa page (page 4/9 vide) ;
 *  1g. pastille « déjà compté » ;
 *  1h. la recherche d'emplacement completait le champ avec un emplacement (il fallait Suppr pour relancer) ;
 *  1i. alerte de quantite lisible quand le produit est en bas de page ;
 *  2.  « Check emplacement » : filtre sur le statut.
 *
 * Jeu d'essai (marque ZZE2E, retire a la fin) : inventaire ZZE2E-ITR, type emplacement, sur trois emplacements :
 *  A : 40 produits (2 pages de 30), 20 comptes dont 10 avec ecart (-3 a +5), 20 non comptes ; une fiche sur dix a son
 *      prix moyen pondere mis a NULL et une son prix d'achat a NULL (valeurs d'origine remises en fin de test) ;
 *  B : 8 produits, aucun compte (statut « Non fait ») ;
 *  C : 6 produits, tous comptes, aucun ecart (statut « Terminé », liste des ecarts vide).
 * Controles (ecran, base, PDF, rapprochements) : voir chaque ligne PASS / FAIL. Bilan avant / apres : seule la ligne
 * comptee par le test change en base ; tout est retire ensuite.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const lignesQ = (s) => q(s).split('\n').filter(Boolean).map((x) => x.split('\t'));
const ID = 'ZZE2E-ITR';
const NOM = 'ZZE2E travaux inventaire';
const SEUIL = Number(q("SELECT IFNULL(MAX(str_VALUE), 0) FROM t_parameters WHERE str_KEY = 'KEY_MAX_VALUE_INVENTAIRE'")) || 0;

/* emplacements a libelles distincts par leurs 2 premieres lettres, assez garnis (produits en stock rayon) */
const candidats = lignesQ(`SELECT z.lg_ZONE_GEO_ID, z.str_LIBELLEE, COUNT(*) n FROM t_zone_geographique z
  JOIN t_famille f ON f.lg_ZONE_GEO_ID = z.lg_ZONE_GEO_ID AND f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{6,}$'
  JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE BETWEEN 2 AND 40
  WHERE z.str_LIBELLEE REGEXP '^[A-Za-z][A-Za-z -]+$' GROUP BY z.lg_ZONE_GEO_ID, z.str_LIBELLEE HAVING n >= 8 ORDER BY n DESC`);
const ZONES = [];
for (const [taille, z] of [[40, null], [8, null], [6, null]]) {
  const c = candidats.find((x) => Number(x[2]) >= taille && !ZONES.some((y) => y[1].slice(0, 2).toUpperCase() === x[1].slice(0, 2).toUpperCase()));
  if (c) { ZONES.push([c[0], c[1], taille]); }
}
const produits = (zone, n) => lignesQ(`SELECT f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID,
    IFNULL(f.dbl_PRIX_MOYEN_PONDERE, 'NULL'), IFNULL(f.int_PAF, 'NULL'), f.int_PRICE
  FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
  WHERE f.lg_ZONE_GEO_ID = '${zone}' AND f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{6,}$' AND s.int_NUMBER_AVAILABLE BETWEEN 2 AND 40
  ORDER BY f.int_CIP LIMIT ${n}`);
const PA = ZONES[0] ? produits(ZONES[0][0], 40) : [];
const PB = ZONES[1] ? produits(ZONES[1][0], 8) : [];
const PC = ZONES[2] ? produits(ZONES[2][0], 6) : [];
/* lignes : [famille, compte, init, compte?] */
const LIGNES = [];
const ECARTS_A = [-3, 2, 5, -1, 1, -2, 4, 3, -3, 2];
PA.forEach((x, i) => { const init = Number(x[2]); const compte = i < 20; const e = compte && i % 2 === 0 ? ECARTS_A[i / 2] : 0;
  LIGNES.push({ f: x[0], cip: x[1], stock: x[3], init, nb: Math.max(0, init + e), compte, zone: ZONES[0][0] }); });
PB.forEach((x) => LIGNES.push({ f: x[0], cip: x[1], stock: x[3], init: Number(x[2]), nb: Number(x[2]), compte: false, zone: ZONES[1][0] }));
PC.forEach((x) => LIGNES.push({ f: x[0], cip: x[1], stock: x[3], init: Number(x[2]), nb: Number(x[2]), compte: true, zone: ZONES[2][0] }));
/* fiches mises a NULL (valeurs d'origine gardees pour la remise en etat) */
/* ITR_SANS_NULL=1 : aucune fiche mise a NULL (sert a montrer, sur l'ancien code, les autres points que la page vide
   du point 1f empecherait d'atteindre) */
const SANS_NULL = process.env.ITR_SANS_NULL === '1';
const PMP_NULL = SANS_NULL ? [] : PA.filter((x, i) => i % 10 === 3).map((x) => ({ f: x[0], pmp: x[4] }));
const PAF_NULL = SANS_NULL ? [] : PA.filter((x, i) => i === 25).map((x) => ({ f: x[0], paf: x[5] }));
const CREES = [];
/* lignes saisies par le test (bilan) : f:quantite: */
const SAISIES = [];
/* point 1g : une designation de 60 caracteres (longueur maximale de la colonne) sur la premiere page, pour verifier
   qu'elle reste lisible en entier ; designation d'origine remise en fin de test */
const DESC_LONGUE = 'ZZE2E DESIGNATION TRES LONGUE POUR LE RENVOI A LA LIGNE 60C';
/* designation d'origine gardee telle quelle, vide ou NULL compris (une designation vide n'etait pas remise) */
const DESC_ORIGINE = PA[1] ? { f: PA[1][0], hex: q(`SELECT IFNULL(HEX(str_DESCRIPTION), 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${PA[1][0]}'`) } : null;
const descOrigineSql = () => (DESC_ORIGINE.hex === 'NULL' ? 'NULL' : `UNHEX('${DESC_ORIGINE.hex}')`);

/* chaque mise a jour d'une fiche ajoute une ligne a t_famille_history (declencheur) : celles du test sont retirees */
const DEBUT_TEST = q('SELECT NOW()');
const FICHES_TOUCHEES = () => PMP_NULL.map((x) => x.f).concat(PAF_NULL.map((x) => x.f)).concat(DESC_ORIGINE ? [DESC_ORIGINE.f] : []);
const retirerHistorique = () => (FICHES_TOUCHEES().length ? q(`DELETE FROM t_famille_history WHERE dt_CREATED >= '${DEBUT_TEST}' AND lg_FAMILLE_ID IN ('${FICHES_TOUCHEES().join("','")}'); SELECT 1;`) : '');
const nettoyer = () => q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}';`);
const remettreFiches = () => q(PMP_NULL.map((x) => `UPDATE t_famille SET dbl_PRIX_MOYEN_PONDERE = ${x.pmp} WHERE lg_FAMILLE_ID = '${x.f}';`).join('')
  + PAF_NULL.map((x) => `UPDATE t_famille SET int_PAF = ${x.paf} WHERE lg_FAMILLE_ID = '${x.f}';`).join('')
  + (DESC_ORIGINE ? `UPDATE t_famille SET str_DESCRIPTION = ${descOrigineSql()} WHERE lg_FAMILLE_ID = '${DESC_ORIGINE.f}';` : '') + 'SELECT 1;');
const traces = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER, ':', int_NUMBER_INIT, ':', IF(dt_UPDATED IS NULL, 0, 1)) ORDER BY lg_FAMILLE_ID SEPARATOR ','), '')
  FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'`).split(',');
const stocks = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, ':', int_NUMBER_AVAILABLE) ORDER BY 1), '') FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID IN ('${LIGNES.map((l) => l.stock).join("','")}')`);
const ecartsBase = (zone) => q(`SELECT IFNULL(GROUP_CONCAT(f.int_CIP ORDER BY f.int_CIP), '') FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID
  WHERE i.lg_INVENTAIRE_ID = '${ID}' AND i.bool_INVENTAIRE = 1 AND i.int_NUMBER <> i.int_NUMBER_INIT ${zone ? `AND f.lg_ZONE_GEO_ID = '${zone}'` : ''}`);

/* contraste (WCAG) entre deux couleurs CSS rgb() */
function lum(c) { const m = c.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]; }
function contraste(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }

(async () => {
  let b = null;
  const err = [], dialogues = [];
  try {
    ok('Jeu d\'essai : 3 emplacements (40, 8 et 6 produits), seuil d\'alerte connu', ZONES.length === 3 && PA.length === 40 && PB.length === 8 && PC.length === 6 && SEUIL > 0,
      JSON.stringify({ zones: ZONES.map((z) => z[1]), seuil: SEUIL }));
    if (ZONES.length < 3 || PA.length < 40) { throw new Error('jeu d\'essai incomplet'); }
    nettoyer();
    remettreFiches();
    q(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)
      SELECT '${ID}', '${NOM}', '${NOM}', 'emplacement', 'enable', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
      + LIGNES.map((l) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
      VALUES ('${ID}', '${l.f}', ${l.nb}, ${l.init}, 'enable', NOW(), ${l.compte ? 'NOW()' : 'NULL'}, 1, '', '${l.stock}');`).join('')
      + PMP_NULL.map((x) => `UPDATE t_famille SET dbl_PRIX_MOYEN_PONDERE = NULL WHERE lg_FAMILLE_ID = '${x.f}';`).join('')
      + PAF_NULL.map((x) => `UPDATE t_famille SET int_PAF = NULL WHERE lg_FAMILLE_ID = '${x.f}';`).join('')
      + (DESC_ORIGINE ? `UPDATE t_famille SET str_DESCRIPTION = '${DESC_LONGUE}' WHERE lg_FAMILLE_ID = '${DESC_ORIGINE.f}';` : ''));
    const avant = traces();
    const stocksAvant = stocks();

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    const criteres = [], impressions = [], details = [];
    const suiviCriteres = [];
    ctx.on('request', (r) => { const u = r.url();
      if (/inventaire\/criteres\?/.test(u)) { criteres.push(u); suiviCriteres.push({ t: Date.now(), q: decodeURIComponent((u.match(/[?&]query=([^&]*)/) || [])[1] || '') }); }
      if (/inventaire\/detail\?/.test(u)) { details.push(u); }
      if (/ws_generate_pdf\.jsp\?|editions\/inventaire\?|inventaire\/ecarts\/pdf\?/.test(u)) { impressions.push(u); } });
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'inventaire', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('inventaire')[0]; return g && !g.getStore().isLoading() && g.getStore().findExact('lg_INVENTAIRE_ID', id) >= 0; }, ID, { timeout: 60000 });
    const edit = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('inventaire')[0];
      const col = g.headerCt.getGridColumns().find((c) => Array.isArray(c.items) && c.items.some((x) => x.handler === g.onEditClick));
      const n = g.getView().getNode(g.getStore().findExact('lg_INVENTAIRE_ID', id)); const td = n && col && n.querySelector('.x-grid-cell-' + col.getId());
      const i = td && (td.querySelector('.x-action-col-icon') || td.querySelector('img')); if (!i) { return null; } i.id = i.id || 'e2e-edit-inv'; return '#' + i.id; }, ID);
    await p.click(edit);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(1000);

    const attendreGrille = () => p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID').getStore().isLoading(), null, { timeout: 60000 }).then(() => p.waitForTimeout(500));
    const zoneEtat = () => p.evaluate(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); const pk = c.picker;
      const hl = pk && c.isExpanded && pk.highlightedItem ? pk.getRecord(pk.highlightedItem) : null;
      return { valeur: c.getValue(), texte: c.getRawValue(), sel: [c.inputEl.dom.selectionStart, c.inputEl.dom.selectionEnd], focus: document.activeElement === c.inputEl.dom,
        ouverte: !!c.isExpanded, chargement: c.getStore().isLoading(), liste: pk && c.isExpanded ? pk.getStore().collect('str_LIBELLEE') : [], surligne: hl ? hl.get('str_LIBELLEE') : null }; });
    /* la recherche part 500 ms apres la derniere frappe : on attend que la liste affichee soit celle du texte tape
       (derniere recherche = texte du champ), pas seulement une liste ouverte (celle de la lettre d'avant) */
    const attendreListe = () => p.waitForFunction(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); const t = c.getRawValue() || '';
      return c.isExpanded && !c.getStore().isLoading() && (t.length < c.minChars || c.lastQuery === t); }, null, { timeout: 8000 }).catch(() => {}).then(() => p.waitForTimeout(400));
    /* choisir un emplacement comme l'utilisateur : F3, frappe de 3 lettres, clic sur la ligne */
    const choisirZone = async (z) => {
      await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
      await p.keyboard.press('F3'); await p.waitForTimeout(300);
      await p.keyboard.type(z[1].slice(0, 3), { delay: 150 });
      await attendreListe();
      const n0 = details.length;
      await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: z[1] }).first().click({ timeout: 8000 });
      await p.waitForFunction((n) => true, n0); await attendreGrille();
    };
    const choisirTous = async () => {
      await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
      await p.keyboard.press('F3'); await p.waitForTimeout(300);
      await p.keyboard.press('ArrowDown'); await attendreListe();
      await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: /^Tous$/ }).first().click({ timeout: 8000 });
      await attendreGrille();
    };
    const grille = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const st = g.getStore();
      return { n: st.getCount(), total: st.getTotalCount(), cips: st.collect('int_CIP'), page: st.currentPage,
        bruts: st.getRange().map((r) => ({ f: r.get('lg_FAMILLE_ID'), moy: r.raw.int_MOY_VENTE, paf: r.raw.int_PAF })) }; });

    /* ===== 1h et 1a : recherche dans le champ emplacement ===== */
    const [zA, zB, zC] = ZONES;
    const deux = zB[1].slice(0, 2);
    await p.click('#lg_ZONE_GEO_ID input');
    await p.keyboard.press('Control+A'); await p.keyboard.press('Delete');
    await p.waitForTimeout(400);
    let nCrit = criteres.length;
    await p.keyboard.type(deux, { delay: 200 });
    await attendreListe();
    const r1 = await zoneEtat();
    const zonesBase = q(`SELECT DISTINCT z.str_LIBELLEE FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID
      WHERE i.lg_INVENTAIRE_ID = '${ID}' AND i.bool_INVENTAIRE = 1 AND (z.str_LIBELLEE LIKE '%${deux}%' OR z.str_CODE LIKE '%${deux}%') ORDER BY z.str_LIBELLEE`).split('\n').filter(Boolean);
    ok(`1h : frappe « ${deux} » : le champ garde exactement le texte tapé (aucun emplacement complété d'office)`, r1.texte === deux && r1.ouverte, JSON.stringify(r1));
    ok('1a : pendant la recherche, la liste ne montre que les emplacements trouvés (pas « Tous ») ; rapprochement liste = base', r1.liste.indexOf('Tous') < 0 && r1.liste.join('|') === zonesBase.join('|'),
      JSON.stringify({ ecran: r1.liste, base: zonesBase, requetes: suiviCriteres.slice(-4) }));
    ok('1h : le premier emplacement trouvé est seulement surligné', r1.surligne === r1.liste[0], JSON.stringify(r1.surligne));
    /* retour du 13/12 : recherche a partir de 2 lettres ; effacer sous 2 lettres referme la liste (plus de liste
       perimee du texte d'avant, plus besoin de Suppr) sans envoyer de recherche */
    nCrit = criteres.length;
    await p.keyboard.press('Backspace');
    await p.waitForTimeout(1200);
    const r2 = await zoneEtat();
    ok('1h : une touche d\'effacement sous 2 lettres retire le caractère et referme la liste d\'avant, sans recherche (2 lettres minimum)',
      r2.texte === deux.slice(0, 1) && !r2.ouverte && criteres.length === nCrit && (await p.evaluate(() => Ext.getCmp('lg_ZONE_GEO_ID').minChars)) === 2,
      JSON.stringify({ texte: r2.texte, ouverte: r2.ouverte, requetes: criteres.length - nCrit }));
    await p.keyboard.type(zB[1].slice(1, 3), { delay: 200 });
    await attendreListe();
    const r3 = await zoneEtat();
    ok('1h : la frappe suivante relance la recherche sur le texte complet', r3.texte === zB[1].slice(0, 3) && r3.liste.indexOf(zB[1]) >= 0 && r3.liste.indexOf('Tous') < 0, JSON.stringify(r3));

    /* ===== 1b : couleur de la ligne surlignee ===== */
    await p.keyboard.press('ArrowDown'); await p.waitForTimeout(250);
    const coul = await p.evaluate(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); const pk = c.getPicker();
      const el = pk.highlightedItem; if (!el) { return null; } const s = getComputedStyle(el); const fond = getComputedStyle(pk.getEl().dom);
      return { bg: s.backgroundColor, fg: s.color, fondListe: fond.backgroundColor, bords: [s.borderLeftWidth, s.borderLeftColor, s.borderRightWidth, s.borderTopWidth, s.borderBottomWidth, s.borderLeftStyle], texte: el.textContent }; });
    if (coul) {
      const fondListe = /rgba\(0, 0, 0, 0\)|transparent/.test(coul.fondListe) ? 'rgb(255, 255, 255)' : coul.fondListe;
      const cFond = contraste(coul.bg, fondListe), cTexte = contraste(coul.bg, coul.fg);
      ok('1b : ligne surlignée bien distincte du fond de la liste (contraste ≥ 1,6) et texte lisible (≥ 4,5)', cFond >= 1.6 && cTexte >= 4.5, JSON.stringify({ couleurs: coul, fond: cFond.toFixed(2), texte: cTexte.toFixed(2) }));
      const bordColore = coul.bords[5] !== 'none' && parseFloat(coul.bords[0]) > 0 && !/rgba\(0, 0, 0, 0\)|transparent/.test(coul.bords[1]) && coul.bords[0] !== coul.bords[2];
      ok('1b : aucun liseré coloré sur un bord de la ligne', !bordColore, JSON.stringify(coul.bords));
    } else { ok('1b : ligne surlignée trouvée', false); }
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);

    /* ===== 1a : F3 selectionne le texte du champ, sans ouvrir la liste ===== */
    await choisirZone(zB);
    const vB = await zoneEtat();
    ok(`Choix de l'emplacement ${zB[1]} : champ = emplacement choisi, grille = ses ${PB.length} produits`, vB.valeur === zB[0] && (await grille()).total === PB.length, JSON.stringify(vB));
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    nCrit = criteres.length;
    await p.keyboard.press('F3');
    const suiviF3 = [];
    for (let i = 0; i < 8; i++) { await p.waitForTimeout(200); suiviF3.push(await zoneEtat()); }
    const e3 = suiviF3[suiviF3.length - 1];
    ok('1a : F3 place le curseur dans le champ emplacement, tout son texte sélectionné', e3.focus && e3.sel[0] === 0 && e3.sel[1] === e3.texte.length && e3.texte === zB[1], JSON.stringify(e3));
    ok('1a : F3 n\'ouvre plus la liste (ni liste complète, ni liste réduite à l\'emplacement en cours) et ne lance aucune recherche',
      suiviF3.every((x) => !x.ouverte) && criteres.length === nCrit, JSON.stringify({ ouvertures: suiviF3.map((x) => x.ouverte), requetes: criteres.length - nCrit }));
    /* saisie directe du nouvel emplacement : la frappe remplace le texte selectionne */
    await p.keyboard.type(zA[1].slice(0, 3), { delay: 150 });
    await attendreListe();
    const e4 = await zoneEtat();
    ok('1a : après F3, la frappe remplace directement l\'emplacement en cours et ouvre la liste des emplacements trouvés',
      e4.texte === zA[1].slice(0, 3) && e4.ouverte && e4.liste.indexOf(zA[1]) >= 0 && e4.liste.indexOf('Tous') < 0, JSON.stringify(e4));
    await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: zA[1] }).first().click({ timeout: 8000 });
    await attendreGrille();

    /* ===== 1f : pages de l'emplacement A (fiches au prix moyen pondere NULL) ===== */
    const cipsA = q(`SELECT GROUP_CONCAT(f.int_CIP ORDER BY f.int_CIP) FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND f.lg_ZONE_GEO_ID = '${zA[0]}'`).split(',');
    const g1 = await grille();
    ok(`1f : page 1 de ${zA[1]} : 30 produits affichés sur ${PA.length} (avant : page vide, une fiche au prix moyen pondéré NULL)`, g1.n === 30 && g1.total === PA.length, JSON.stringify({ n: g1.n, total: g1.total }));
    const nextId = await p.evaluate(() => { const t = Ext.getCmp('gridpanelInventaireID').down('pagingtoolbar'); const n = t && t.down('#next'); return n && !n.isDisabled() ? n.getId() : null; });
    let g2 = { n: 0, cips: [], bruts: [] };
    if (nextId) { await p.click('#' + nextId); await attendreGrille(); g2 = await grille(); }
    ok(`1f : page 2 : les ${PA.length - 30} produits restants`, g2.n === PA.length - 30, JSON.stringify({ n: g2.n, page: g2.page }));
    const union = g1.cips.concat(g2.cips).slice().sort();
    ok('1f : rapprochement : produits des deux pages = produits de l\'emplacement en base, sans doublon', union.join(',') === cipsA.slice().sort().join(',') && new Set(union).size === union.length,
      JSON.stringify({ ecran: union.length, base: cipsA.length }));
    /* fiches mises a NULL, relevees sur les deux pages */
    const idsNul = PMP_NULL.map((x) => x.f), idsPafNul = PAF_NULL.map((x) => x.f);
    const nul = g1.bruts.concat(g2.bruts || []).filter((x) => idsNul.indexOf(x.f) >= 0 || idsPafNul.indexOf(x.f) >= 0)
      .map((x) => ({ moy: x.moy, paf: x.paf, pmpNul: idsNul.indexOf(x.f) >= 0, pafNul: idsPafNul.indexOf(x.f) >= 0 }));
    ok('1f : fiches à valeur NULL toutes affichées, valeur absente comptée 0 (int_MOY_VENTE pour le PMP, PAF)',
      SANS_NULL || (nul.length === idsNul.length + idsPafNul.length && nul.every((x) => (!x.pmpNul || x.moy === 0) && (!x.pafNul || x.paf === 0))), JSON.stringify(nul));
    const prevId = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').down('pagingtoolbar').down('#first').getId());
    await p.click('#' + prevId); await attendreGrille();

    /* ===== 1d : prix de vente en rouge, valeurs = base ===== */
    const prix = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const col = g.headerCt.getGridColumns().find((c) => c.dataIndex === 'int_PRICE');
      return Array.from(g.getView().getEl().dom.querySelectorAll('.x-grid-cell-' + col.getId() + ' .x-grid-cell-inner')).map((c) => ({ couleur: getComputedStyle(c).color, texte: c.textContent.replace(/\D/g, '') })); });
    const rouge = (c) => { const m = c.match(/\d+/g).map(Number); return m[0] >= 170 && m[1] <= 80 && m[2] <= 80; };
    const prixBase = q(`SELECT GROUP_CONCAT(f.int_PRICE ORDER BY f.int_CIP) FROM t_famille f WHERE f.int_CIP IN ('${g1.cips.join("','")}') AND f.str_STATUT = 'enable'`).split(',').map(String).sort().join(',');
    ok('1d : colonne « Prix de vente » en rouge sur toutes les lignes', prix.length === 30 && prix.every((x) => rouge(x.couleur)), JSON.stringify(prix.slice(0, 3)));
    ok('1d : rapprochement : prix affichés = prix de vente en base', prix.map((x) => x.texte).sort().join(',') === prixBase, JSON.stringify({ ecran: prix.map((x) => x.texte).slice(0, 5) }));

    /* ===== 1g : pastille « déjà compté » ===== */
    const pastilles = async () => p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const v = g.getView();
      return g.getStore().getRange().map((r) => { const n = v.getNode(r); return { cip: r.get('int_CIP'), pastille: !!(n && n.querySelector('.inv-pastille-compte')) }; }); });
    const pa1 = await pastilles();
    const comptesBase = q(`SELECT GROUP_CONCAT(f.int_CIP ORDER BY f.int_CIP) FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND i.dt_UPDATED IS NOT NULL AND f.lg_ZONE_GEO_ID = '${zA[0]}'`).split(',');
    const avecPastille = pa1.filter((x) => x.pastille).map((x) => x.cip).sort();
    const attenduPastille = pa1.map((x) => x.cip).filter((c) => comptesBase.indexOf(c) >= 0).sort();
    ok('1g : pastille « Compté » sur les lignes déjà comptées et seulement elles (rapprochement avec la base)', avecPastille.length > 0 && avecPastille.join(',') === attenduPastille.join(','),
      JSON.stringify({ ecran: avecPastille.length, base: attenduPastille.length }));
    /* choix du 12/12 : rond vert dans une colonne « Compté » placee juste avant la quantite comptee */
    const libelle = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const e = document.querySelector('#gridpanelInventaireID .inv-pastille-compte'); if (!e) { return null; }
      const r = e.getBoundingClientRect(); const tdEl = e.closest('.x-grid-cell'); const td = tdEl.getBoundingClientRect(); const st = getComputedStyle(e);
      const cols = g.headerCt.getVisibleGridColumns().map((c) => c.dataIndex); const ic = cols.indexOf('bool_COMPTE');
      return { texte: e.textContent, entier: r.left >= td.left - 1 && r.right <= td.right + 1 && r.width > 0, rond: st.borderRadius === '50%' || parseFloat(st.borderRadius) >= r.width / 2 - 1,
        fond: st.backgroundColor, qtip: tdEl.getAttribute('data-qtip'), avant: cols[ic + 1], dansDesignation: !!document.querySelector('#gridpanelInventaireID .inv-cell-designation .inv-pastille-compte') }; });
    ok('1g : rond vert entier dans la colonne « Compté », juste avant la quantité comptée, infobulle « Déjà compté »',
      libelle && libelle.entier && libelle.rond && libelle.fond === 'rgb(46, 125, 50)' && libelle.texte === '\u2713' && libelle.qtip === 'Déjà compté' && libelle.avant === 'int_NUMBER_AVAILABLE' && !libelle.dansDesignation, JSON.stringify(libelle));
    /* designation toujours lisible en entier, aux deux tailles d'ecran des postes */
    const plusLong = q(`SELECT MAX(CHAR_LENGTH(f.str_DESCRIPTION)) FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND f.lg_ZONE_GEO_ID = '${zA[0]}'`);
    for (const [l, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(700);
      const des = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const v = g.getView();
        return g.getStore().getRange().map((r) => { const n = v.getNode(r); const c = n && n.querySelector('.inv-cell-designation .x-grid-cell-inner'); if (!c) { return { cip: r.get('int_CIP'), absent: true }; }
          const td = c.closest('.x-grid-cell').getBoundingClientRect(); const ci = c.getBoundingClientRect();
          const st = getComputedStyle(c); const td0 = c.closest('.x-grid-cell'); const ref = n.querySelector('.x-grid-cell:first-child .x-grid-cell-inner').getBoundingClientRect(); /* hauteur d'une cellule d'une ligne (CIP) */
          const coupe = c.scrollWidth > c.clientWidth + 1;
          return { cip: r.get('int_CIP'), uneLigne: st.whiteSpace === 'nowrap' && ci.height <= ref.height + 1 && ci.bottom <= td.bottom + 1, h: [Math.round(ci.height), Math.round(ref.height), st.whiteSpace],
            complet: c.textContent === (r.get('str_DESCRIPTION') || ''), points: !coupe || st.textOverflow === 'ellipsis',
            survol: !coupe || td0.getAttribute('data-qtip') === (r.get('str_DESCRIPTION') || ''), coupe, lg: c.textContent.length }; }); });
      const largeurs = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').headerCt.getGridColumns().filter((c) => !c.hidden)
        .map((c) => ({ d: c.dataIndex, w: c.getWidth() })));
      const wDes = (largeurs.find((x) => x.d === 'str_DESCRIPTION') || {}).w || 0;
      const mauvaises = des.filter((x) => !(x.uneLigne && x.complet && x.points && x.survol));
      ok(`1g : ${l}×${h} : désignation sur une seule ligne, « ... » si trop longue avec le nom entier au survol, colonne la plus large de la grille`,
        des.length === 30 && mauvaises.length === 0 && largeurs.every((x) => x.d === 'str_DESCRIPTION' || x.w <= wDes),
        JSON.stringify({ lignes: des.length, mauvaises: mauvaises.slice(0, 3), coupees: des.filter((x) => x.coupe).length, wDes, largeurs, plusLongueEnBase: plusLong }));
    }
    await p.setViewportSize({ width: 1366, height: 768 }); await p.waitForTimeout(500);

    /* ===== 1c : fleches haut / bas : effet propre de la touche annule, chiffre selectionne ===== */
    const nonCompte = await p.evaluate((cb) => { const st = Ext.getCmp('gridpanelInventaireID').getStore(); return st.getRange().findIndex((r) => cb.indexOf(r.get('int_CIP')) < 0); }, comptesBase);
    const ligneSaisie = nonCompte >= 2 ? nonCompte : 5;
    const colStock = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g.headerCt.getVisibleGridColumns().findIndex((c) => c.dataIndex === 'int_NUMBER_AVAILABLE'); });
    const cellule = async (ligne) => { const id = await p.evaluate((a) => { const g = Ext.getCmp('gridpanelInventaireID'); const col = g.headerCt.getVisibleGridColumns()[a.c];
      const n = g.getView().getNode(a.l); const td = n && n.querySelector('.x-grid-cell-' + col.getId()); if (!td) { return null; } td.id = td.id || ('e2e-cell-' + a.l); return td.id; }, { l: ligne, c: colStock }); await p.click('#' + id); await p.waitForTimeout(300); };
    await cellule(ligneSaisie);
    await p.evaluate(() => { window.__e2eTouches = []; document.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { setTimeout(() => window.__e2eTouches.push({ k: e.key, annulee: e.defaultPrevented }), 0); } }); });
    const etatSaisie = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const pl = g.getPlugin('inventaireEditor'); const ed = pl.editing ? pl.activeEditor : null; const i = ed && ed.field.inputEl.dom;
      return { ligne: pl.editing ? pl.context.rowIdx : null, focus: !!i && document.activeElement === i, valeur: i ? i.value : null, sel: i ? [i.selectionStart, i.selectionEnd] : null }; });
    const tout = (s) => s.focus && s.sel && s.sel[0] === 0 && s.sel[1] === String(s.valeur).length && String(s.valeur).length > 0;
    await p.keyboard.press('ArrowUp'); await p.waitForTimeout(400);
    const h1 = await etatSaisie();
    await p.keyboard.press('ArrowUp'); await p.waitForTimeout(400);
    const h2 = await etatSaisie();
    await p.keyboard.press('ArrowDown'); await p.waitForTimeout(400);
    const h3 = await etatSaisie();
    const touches = await p.evaluate(() => window.__e2eTouches);
    ok('1c : flèche haut : remonte d\'une ligne, chiffre entièrement sélectionné (deux fois de suite)', h1.ligne === ligneSaisie - 1 && h2.ligne === ligneSaisie - 2 && tout(h1) && tout(h2), JSON.stringify([h1, h2]));
    ok('1c : flèche bas : descend d\'une ligne, chiffre entièrement sélectionné', h3.ligne === ligneSaisie - 1 && tout(h3), JSON.stringify(h3));
    ok('1c : l\'effet propre de la flèche dans le champ est annulé (Firefox y déplaçait le curseur et ôtait la sélection)', touches.length === 3 && touches.every((t) => t.annulee), JSON.stringify(touches));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);

    /* ===== 1g (suite) : saisie d'un comptage -> pastille aussitot, base = ecran ===== */
    const cipSaisi = (await grille()).cips[ligneSaisie];
    const ligneBase = LIGNES.find((l) => l.cip === cipSaisi);
    await cellule(ligneSaisie);
    const valeurSaisie = Math.min(SEUIL, ligneBase.init + 2);
    await p.keyboard.type(String(valeurSaisie)); await p.keyboard.press('Enter');
    await p.waitForTimeout(1500);
    const apresSaisie = (await pastilles()).find((x) => x.cip === cipSaisi);
    const enBase = q(`SELECT CONCAT(int_NUMBER, ':', IF(dt_UPDATED IS NULL, 0, 1)) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${ligneBase.f}'`);
    ok('1g : après Entrée, la ligne comptée porte la pastille sans relecture de la page ; base = quantité saisie, ligne comptée', apresSaisie && apresSaisie.pastille && enBase === valeurSaisie + ':1',
      JSON.stringify({ ecran: apresSaisie, base: enBase }));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    /* contre-verification Codex du 13/12 : quantite comptee egale au stock (cas le plus frequent) : rien ne change
       dans la ligne, la pastille doit apparaitre quand meme */
    const memes = (await pastilles()).map((x, i) => ({ ...x, i })).filter((x) => x.i >= 1 && !x.pastille && x.cip !== cipSaisi) /* ligne 0 : getNode rend l'en-tete de colonnes */
      .map((x) => ({ ...x, l: LIGNES.find((y) => y.cip === x.cip) })).filter((x) => x.l && !x.l.compte && x.l.init <= SEUIL);
    if (memes.length) {
      SAISIES.push(memes[0].l.f + ':' + memes[0].l.init + ':');
      const m0 = memes[0];
      await cellule(m0.i);
      await p.keyboard.press('Control+A'); await p.keyboard.type(String(m0.l.init)); await p.keyboard.press('Enter');
      await p.waitForTimeout(1500);
      const apresMeme = (await pastilles()).find((x) => x.cip === m0.cip);
      const enBaseMeme = q(`SELECT CONCAT(int_NUMBER, ':', IF(dt_UPDATED IS NULL, 0, 1)) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${m0.l.f}'`);
      ok('1g : quantité comptée égale au stock affiché, Entrée : pastille aussitôt ; base = quantité, ligne comptée', apresMeme && apresMeme.pastille && enBaseMeme === m0.l.init + ':1',
        JSON.stringify({ ecran: apresMeme, base: enBaseMeme, quantite: m0.l.init }));
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    } else {
      ok('1g : quantité comptée égale au stock affiché : ligne non comptée trouvée sur la page', false);
    }

    /* ===== retour du 13/12 (choix B2) : ecart en bulle verte (surplus) ou rouge (manquant) sur toutes les lignes,
       visible aussi dans la bande jaune de la ligne en saisie ; rien pour un ecart nul ===== */
    const bulles = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const v = g.getView();
      const col = g.headerCt.getVisibleGridColumns().find((c) => c.dataIndex === 'int_QTE_SORTIE');
      return g.getStore().getRange().map((r, i) => { const n = v.getNode(r); const td = n && n.querySelector('.x-grid-cell-' + col.getId()); if (!td) { return null; }
        const b = td.querySelector('.inv-ecart-bulle'); const sb = b && getComputedStyle(b);
        return { i, cip: r.get('int_CIP'), ecart: Number(r.get('int_QTE_SORTIE')), texte: b ? b.textContent.trim() : td.textContent.trim(), bulle: !!b,
          fondBulle: sb ? sb.backgroundColor : null, rond: sb ? parseFloat(sb.borderTopLeftRadius) >= 8 : false, fondCellule: getComputedStyle(td).backgroundColor,
          active: n.classList.contains('row-editing-active') }; }).filter(Boolean); });
    const VERT = 'rgb(168, 212, 77)', ROUGE = 'rgb(227, 97, 89)';
    const bonneBulle = (x) => (x.ecart === 0 ? !x.bulle : x.bulle && x.rond && x.fondBulle === (x.ecart > 0 ? VERT : ROUGE) && x.texte === (x.ecart > 0 ? '+' : '') + x.ecart)
      && x.fondCellule !== VERT && x.fondCellule !== ROUGE;
    const bu1 = await bulles();
    const ecartsBaseLignes = bu1.map((x) => { const l = LIGNES.find((y) => y.cip === x.cip); return l ? q(`SELECT int_NUMBER - int_NUMBER_INIT FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${l.f}'`) : null; });
    ok('B2 : écart en bulle verte (surplus) ou rouge (manquant) sur chaque ligne, rien pour 0, cellule non colorée ; rapprochement bulle = écart en base',
      bu1.length > 0 && bu1.every(bonneBulle) && bu1.some((x) => x.ecart > 0) && bu1.some((x) => x.ecart < 0) && bu1.some((x) => x.ecart === 0)
      && bu1.every((x, k) => ecartsBaseLignes[k] === null || Number(ecartsBaseLignes[k]) === x.ecart),
      JSON.stringify({ mauvaises: bu1.filter((x) => !bonneBulle(x)).slice(0, 3), n: bu1.length }));
    const avecEcart = bu1.find((x) => x.i >= 1 && x.ecart < 0) || bu1.find((x) => x.i >= 1 && x.ecart !== 0);
    if (avecEcart) {
      await cellule(avecEcart.i); await p.waitForTimeout(400);
      const enSaisie = (await bulles()).find((x) => x.i === avecEcart.i);
      ok('B2 : ligne en saisie (bande jaune et cadre gardés) : la bulle d\'écart reste visible avec sa couleur',
        enSaisie && enSaisie.active && enSaisie.fondCellule === 'rgb(255, 217, 61)' && bonneBulle(enSaisie), JSON.stringify(enSaisie));
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    } else {
      ok('B2 : ligne avec écart trouvée sur la page', false);
    }

    /* ===== 1i : alerte de quantite sur la derniere ligne de la page, a deux tailles d'ecran ===== */
    for (const [l, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(800);
      const derniere = (await grille()).n - 1;
      await p.evaluate((i) => { const g = Ext.getCmp('gridpanelInventaireID'); const n = g.getView().getNode(i); if (n) { n.scrollIntoView({ block: 'nearest' }); } }, derniere);
      await cellule(derniere);
      await p.keyboard.type(String(SEUIL + 7)); await p.keyboard.press('Enter');
      await p.waitForTimeout(700);
      const a = await p.evaluate(() => { const m = document.querySelector('.inv-alerte-seuil-msg'); const i = document.activeElement;
        if (!m) { return null; } const r = m.getBoundingClientRect(); const c = i.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const dessus = document.elementFromPoint(cx, cy);
        const g = Ext.getCmp('gridpanelInventaireID').getView().getEl().dom.getBoundingClientRect();
        return { msg: [r.left, r.top, r.right, r.bottom].map(Math.round), cell: [c.left, c.top, c.right, c.bottom].map(Math.round), vue: [g.top, g.bottom].map(Math.round), vh: window.innerHeight, vw: window.innerWidth,
          visible: !!dessus && (dessus === m || m.contains(dessus)), texte: m.textContent }; });
      const dansEcran = a && a.msg[1] >= 0 && a.msg[3] <= a.vh && a.msg[0] >= 0 && a.msg[2] <= a.vw;
      const cellVisible = a && a.cell[1] >= 0 && a.cell[3] <= a.vh;
      ok(`1i : ${l}×${h}, dernière ligne de la page : l'alerte de quantité est entièrement à l'écran et rien ne la recouvre`, a && dansEcran && a.visible, JSON.stringify(a));
      ok(`1i : ${l}×${h} : la cellule saisie reste visible et l'alerte ne la cache pas`, a && cellVisible && (a.msg[3] <= a.cell[1] + 1 || a.msg[1] >= a.cell[3] - 1), JSON.stringify(a && { msg: a.msg, cell: a.cell }));
      ok(`1i : ${l}×${h} : en bas de page, l'alerte s'affiche au-dessus du produit`, a && a.msg[3] <= a.cell[1] + 1, JSON.stringify(a && { msg: a.msg, cell: a.cell, vue: a.vue }));
      await p.keyboard.press('Escape'); await p.waitForTimeout(200); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    }
    await p.setViewportSize({ width: 1366, height: 768 }); await p.waitForTimeout(500);
    const apresAlertes = traces();
    ok('1i : l\'alerte annulée par Échap n\'enregistre rien', apresAlertes.filter((x) => avant.indexOf(x) < 0).length === 1 + SAISIES.length, JSON.stringify(apresAlertes.filter((x) => avant.indexOf(x) < 0)));

    /* ===== 1e : liste des ecarts ===== */
    /* L'edition d'avant (page JSP) ecrit son PDF dans le dossier configure du poste (celui de domain1) et interroge la
       base commune du poste : sur un domaine d'essai, son contenu ne se relit pas. On controle donc, comme le test du
       06/12, les filtres qu'elle passe au modele (journal du serveur) et le resultat de la requete du modele (lue dans
       REPORTS) executee avec ces filtres sur la base d'essai. */
    const tailleJournal = () => { try { return fs.statSync(ENV_E2E.JOURNAL_SERVEUR).size; } catch (x) { return 0; } };
    const lireJournal = (depuis) => { try { const fd = fs.openSync(ENV_E2E.JOURNAL_SERVEUR, 'r'); const n = fs.statSync(ENV_E2E.JOURNAL_SERVEUR).size - depuis; const buf = Buffer.alloc(Math.max(0, n)); fs.readSync(fd, buf, 0, buf.length, depuis); fs.closeSync(fd); return buf.toString('latin1'); } catch (x) { return ''; } };
    const litteral = (v) => "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
    const modeleEcarts = (f) => { const x = fs.readFileSync(path.join('D:/CONF/LABOREX/REPORTS', 'rp_fiche_inventaire_ecart_emplacement.jrxml'), 'utf8');
      const sql = /<queryString>\s*<!\[CDATA\[([\s\S]*?)\]\]>/.exec(x)[1].replace(/\$P\{(\w+)\}/g, (m, n) => { const v = { P_REFERENCE: ID, P_ZONE_ID: f.zone, P_FAMILLEARTICLE_ID: f.famille, P_GROSSISTE_ID: f.grossiste, P_USER: f.user }[n]; return v === undefined ? 'NULL' : litteral(v); });
      const tous = LIGNES.map((l) => l.cip); return lignesQ(sql).map((r) => r[0]).filter((c) => tous.indexOf(c) >= 0).sort().join(','); };
    /* sansPdf : cas « aucun ecart » : le message est releve tout de suite (il disparait apres 5 s) et on attend
       quelques secondes qu'aucune edition ne parte */
    const imprimer = async (cle, sansPdf) => {
      const n0 = impressions.length;
      const t0 = tailleJournal();
      let msg = null;
      const [rep] = await Promise.all([
        ctx.waitForEvent('response', { predicate: (r) => /data\/reports\/pdf\/fiche_inventaire_.*\.pdf|inventaire\/ecarts\/pdf\?/.test(r.url()), timeout: sansPdf ? 6000 : 30000 }).catch(() => null),
        (async () => {
          if (cle === 'F4') { await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus()); await p.keyboard.press('F4'); } else { await V.cliquer(p, '#btn_print_ecart'); }
          if (sansPdf) {
            await p.waitForSelector('.inv-aucun-ecart', { timeout: 4000 }).catch(() => null);
            msg = await p.evaluate(() => { const m = document.querySelector('.inv-aucun-ecart'); if (!m) { return null; } const r = m.getBoundingClientRect();
              return { texte: m.textContent, ecran: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth }; });
          }
        })()]);
      await p.waitForTimeout(500);
      let texte = '', nom = '';
      if (rep) {
        const u = rep.url();
        let corps = await rep.body().catch(() => null);
        if (!corps || corps.slice(0, 4).toString() !== '%PDF') { corps = await (await ctx.request.get(u)).body(); }
        nom = /ecarts\/pdf/.test(u) ? ((rep.headers()['content-disposition'] || '').match(/filename=([^;]+)/) || [])[1] || '' : decodeURIComponent(u.split('/').pop().split('?')[0]);
        if (!/ecarts\/pdf/.test(u)) { [ENV_E2E.PAYARA_DOMAINE, path.join(path.dirname(ENV_E2E.PAYARA_DOMAINE || '.'), 'domain1')].filter(Boolean)
          .map((x) => path.join(x, 'applications', 'prestige', 'data', 'reports', 'pdf', nom)).filter((x) => fs.existsSync(x)).forEach((x) => CREES.push(x)); }
        if (corps && corps.slice(0, 4).toString() === '%PDF') {
          const f = path.join(ENV_E2E.TMP, 'e2e-travaux-inv-ecarts.pdf'); fs.writeFileSync(f, corps);
          texte = execFileSync('pdftotext', ['-raw', f, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
        } else { texte = '(pas un PDF : ' + rep.status() + ')'; }
      }
      for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
      await p.waitForTimeout(300);
      let filtres = null, x;
      const m = /filtres impression inventaire \([^)]*\) (\S+) : zone=(\S*) famille=(\S*) grossiste=(\S*) utilisateur=([^\s\]]*)/g;
      const txt = lireJournal(t0);
      while ((x = m.exec(txt)) !== null) { if (x[1] === ID) { filtres = { zone: x[2], famille: x[3], grossiste: x[4], user: x[5] }; } }
      const estPdf = texte !== '' && texte.indexOf('(pas un PDF') !== 0;
      return { pdf: !!rep, nom, texte, estPdf, filtres, msg, requetes: impressions.length - n0 };
    };
    const cipsDuPdf = (texte, cips) => cips.filter((c) => texte.indexOf(c) >= 0).sort();
    const tousCips = LIGNES.map((l) => l.cip);
    /* emplacement C : aucun ecart */
    await choisirZone(zC);
    for (const cle of ['F4', 'bouton']) {
      const i = await imprimer(cle, true);
      const msg = i.msg;
      ok(`1e : ${zC[1]} sans écart, ${cle === 'F4' ? 'F4' : 'clic sur « Imprimer liste des écarts »'} : aucun PDF généré, message « Aucun écart » visible`, !i.pdf && i.requetes === 0 && msg && /Aucun écart/.test(msg.texte) && msg.ecran,
        JSON.stringify({ pdf: i.pdf, requetes: i.requetes, msg }));
      await p.waitForTimeout(5500);
    }
    ok('1e : rapprochement : aucun écart en base pour cet emplacement', ecartsBase(zC[0]) === '', ecartsBase(zC[0]));
    /* emplacement A : PDF nomme d'apres l'emplacement, lignes = base */
    await choisirZone(zA);
    const iA = await imprimer('F4');
    const segA = zA[1].normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    ok(`1e : ${zA[1]} : le nom du PDF porte le nom de l'emplacement`, iA.pdf && /^ecarts_/.test(iA.nom) && iA.nom.indexOf('_' + segA + '_') >= 0, iA.nom);
    const lignesA = iA.estPdf ? cipsDuPdf(iA.texte, tousCips).join(',') : (iA.filtres ? modeleEcarts(iA.filtres) : null);
    ok(`1e : rapprochement : produits de la liste des écarts = écarts de ${zA[1]} en base (une seule impression, filtre emplacement exact)`,
      iA.requetes === 1 && lignesA === ecartsBase(zA[0]) && (iA.estPdf || (iA.filtres && iA.filtres.zone === zA[0])),
      JSON.stringify({ source: iA.estPdf ? 'PDF' : 'modèle + filtres du journal', liste: lignesA, base: ecartsBase(zA[0]), filtres: iA.filtres }));
    /* tous les emplacements : « Total » */
    await choisirTous();
    const iT = await imprimer('bouton');
    ok('1e : tous les emplacements : le nom du PDF porte « Total »', iT.pdf && /^ecarts_.*_Total_/.test(iT.nom), iT.nom);
    const lignesT = iT.estPdf ? cipsDuPdf(iT.texte, tousCips).join(',') : (iT.filtres ? modeleEcarts(iT.filtres) : null);
    ok('1e : rapprochement : produits de la liste des écarts = tous les écarts de l\'inventaire en base', lignesT === ecartsBase(''),
      JSON.stringify({ source: iT.estPdf ? 'PDF' : 'modèle + filtres du journal', liste: (lignesT || '').split(',').filter(Boolean).length, base: ecartsBase('').split(',').length, filtres: iT.filtres }));
    /* edition REST (Afficher reserve : OUI) : meme regle de nom */
    await V.cliquer(p, '#chk_show_reserve_print'); await p.waitForTimeout(300);
    const iR = await imprimer('bouton');
    ok('1e : « Afficher réserve : OUI » (édition REST), tous les emplacements : nom avec « Total », lignes = base', iR.pdf && /_Total_/.test(iR.nom) && cipsDuPdf(iR.texte, tousCips).join(',') === ecartsBase(''), JSON.stringify({ nom: iR.nom, texte: iR.texte.slice(0, 160) }));
    await choisirZone(zA);
    const iRA = await imprimer('bouton');
    ok(`1e : édition REST, ${zA[1]} : nom avec l'emplacement, lignes = base`, iRA.pdf && iRA.nom.indexOf('_' + segA + '_') >= 0 && cipsDuPdf(iRA.texte, tousCips).join(',') === ecartsBase(zA[0]), iRA.nom);
    await V.cliquer(p, '#chk_show_reserve_print'); await p.waitForTimeout(300);
    /* contre-verification Codex du 13/12 : F4 sur A, puis passage a C (sans ecart) avant la reponse du comptage :
       l'impression doit suivre les filtres de l'ecran au moment de la reponse (rien pour C), jamais un melange */
    await ctx.route('**/api/v1/inventaire/ecarts/nombre**', async (route) => { await new Promise((r) => setTimeout(r, 7000)); await route.continue().catch(() => {}); });
    const nImp = impressions.length;
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus()); await p.keyboard.press('F4');
    await choisirZone(zC);
    await p.waitForSelector('.inv-aucun-ecart', { timeout: 12000 }).catch(() => null);
    const bulleCourse = await p.evaluate(() => { const m = document.querySelector('.inv-aucun-ecart'); return m ? m.textContent : null; });
    await p.waitForTimeout(3000);
    await ctx.unroute('**/api/v1/inventaire/ecarts/nombre**');
    ok(`1e : F4 sur ${zA[1]} puis ${zC[1]} choisi avant la réponse : aucune impression, message « Aucun écart » pour ${zC[1]}`,
      impressions.length === nImp && !!bulleCourse && bulleCourse.indexOf(zC[1]) >= 0, JSON.stringify({ impressions: impressions.slice(nImp), bulle: bulleCourse }));
    await p.waitForTimeout(3000);

    /* ===== 2 : Check emplacement, filtre sur le statut ===== */
    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(600);
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    await p.keyboard.press('F6');
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('window[title^=Check emplacement]')[0]; return w && w.isVisible() && !w.down('grid').getStore().isLoading() && w.down('grid').getStore().getCount() > 0; }, null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(600);
    const statutBase = {};
    for (const z of ZONES) { const r = q(`SELECT COUNT(*), SUM(i.dt_UPDATED IS NOT NULL) FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND i.bool_INVENTAIRE = 1 AND f.lg_ZONE_GEO_ID = '${z[0]}'`).split('\t').map(Number);
      statutBase[z[1]] = r[1] === 0 ? 'Non fait' : r[1] === r[0] ? 'Terminé' : 'En cours'; }
    ok('2 : statuts attendus du jeu d\'essai (Non fait, En cours, Terminé)', statutBase[zA[1]] === 'En cours' && statutBase[zB[1]] === 'Non fait' && statutBase[zC[1]] === 'Terminé', JSON.stringify(statutBase));
    const fenetre = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window[title^=Check emplacement]')[0]; if (!w) { return null; } const g = w.down('grid');
      const boutons = w.query('button[toggleGroup=checkEmplacementStatut]').map((x) => { const r = x.getEl().dom.getBoundingClientRect(); const wr = w.getEl().dom.getBoundingClientRect();
        return { texte: x.getEl().dom.textContent.trim(), statut: x.statut, presse: !!x.pressed, id: x.getId(), entier: r.left >= wr.left && r.right <= wr.right && r.top >= wr.top && r.bottom <= wr.bottom && r.width > 0 }; });
      /* lignes reellement affichees par la grille (pas seulement le contenu du store : contre-verification du 13/12) */
      const v = g.getView();
      const affichees = v.getNodes().map((n) => v.getRecord(n)).filter(Boolean).map((r) => [r.get('str_LIBELLEE'), r.get('str_STATUT')]);
      return { lignes: affichees, store: g.getStore().getCount(), boutons, total: w.down('#totGlobal').text }; });
    const f0 = await fenetre();
    ok('2 : fenêtre « Check emplacement » : boutons de filtre Tous / Non fait / En cours / Terminé, entiers et visibles à 1280×600', f0 && f0.boutons.length === 4 && f0.boutons.every((x) => x.entier) && f0.boutons[0].presse,
      JSON.stringify(f0 && f0.boutons));
    const compte = (s) => Object.values(statutBase).filter((x) => !s || x === s).length;
    for (const statut of ['Terminé', 'En cours', 'Non fait', '']) {
      const bt = f0 && f0.boutons.find((x) => x.statut === statut);
      if (!bt) { ok(`2 : filtre « ${statut || 'Tous'} »`, false); continue; }
      await p.click('#' + bt.id); await p.waitForTimeout(400);
      const f = await fenetre();
      const attendus = ZONES.map((z) => z[1]).filter((z) => !statut || statutBase[z] === statut).sort();
      ok(`2 : filtre « ${statut || 'Tous'} » : seuls les emplacements de ce statut, rapprochement avec la base ; nombre sur le bouton = ${compte(statut)}`,
        f.lignes.every((x) => !statut || x[1] === statut) && f.lignes.map((x) => x[0]).sort().join('|') === attendus.join('|') && new RegExp('\\(' + compte(statut) + '\\)').test(f.boutons.find((x) => x.statut === statut).texte),
        JSON.stringify({ ecran: f.lignes, base: attendus, bouton: f.boutons.find((x) => x.statut === statut).texte }));
      ok(`2 : filtre « ${statut || 'Tous'} » : les totaux du bas restent ceux de tout l'inventaire`, /Total articles : 54\b/.test(f.total), f.total);
    }
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    const w = await p.evaluate(() => Ext.ComponentQuery.query('window[title^=Check emplacement]').filter((x) => x.isVisible()).length);
    if (w) { await V.cliquer(p, 'window[title^=Check emplacement] button[text=Fermer]'); }

    /* ===== bilans ===== */
    const apres = traces();
    const changees = apres.filter((x) => avant.indexOf(x) < 0);
    const attenduesBilan = [ligneBase.f + ':' + valeurSaisie + ':', ...SAISIES];
    ok('Bilan : seules les lignes d\'inventaire comptées par le test sont modifiées (quantité saisie), rien d\'autre', changees.length === attenduesBilan.length && attenduesBilan.every((a) => changees.some((c) => c.indexOf(a) === 0)), JSON.stringify(changees));
    ok('Bilan : stocks des produits inchangés (aucun mouvement)', stocks() === stocksAvant);
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', err.length === 0 && dialogues.length === 0, JSON.stringify({ err, dialogues }));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack || e.message);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    try { nettoyer(); remettreFiches(); retirerHistorique(); } catch (e) { console.log('nettoyage : ' + e.message); }
    CREES.forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* deja retire */ } });
    const reste = q(`SELECT (SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}') + (SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}')`);
    const fiches = PMP_NULL.length ? q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN ('${PMP_NULL.map((x) => x.f).join("','")}') AND dbl_PRIX_MOYEN_PONDERE IS NULL`) : '0';
    const histo = FICHES_TOUCHEES().length ? q(`SELECT COUNT(*) FROM t_famille_history WHERE dt_CREATED >= '${DEBUT_TEST}' AND lg_FAMILLE_ID IN ('${FICHES_TOUCHEES().join("','")}')`) : '0';
    const descRemise = DESC_ORIGINE ? q(`SELECT str_DESCRIPTION <=> ${descOrigineSql()} FROM t_famille WHERE lg_FAMILLE_ID = '${DESC_ORIGINE.f}'`) : '1';
    ok('Nettoyage : inventaire de test retiré, fiches remises à leurs valeurs d\'origine (prix et désignation)', reste === '0' && (fiches === '0' || PMP_NULL.every((x) => x.pmp === 'NULL')) && descRemise === '1' && histo === '0', JSON.stringify({ reste, fiches, descRemise, historique: histo }));
    const echecs = res.filter((x) => !x.c).length;
    console.log(`\n${res.length - echecs}/${res.length} controles reussis`);
    process.exit(echecs ? 1 : 0);
  }
})();
