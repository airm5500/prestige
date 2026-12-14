/* RETOUR DU 13/12 : RECHERCHE DE PRODUIT PUIS CORRECTION DE QUANTITE, RETOUR DIRECT DANS LA RECHERCHE ; PLUS DE
 * « EN COURS DE CHARGEMENT » SUR LA GRILLE DE SAISIE.
 *
 * Constat : produit cherche (F2, CIP, Entree), quantite corrigee, Entree : sur le dernier resultat, l'ecran rechargeait
 * la premiere page (masque « En cours de chargement ») avant de rendre le curseur a la recherche.
 * Attendu :
 *  - resultat unique : Entree enregistre et rend aussitot le curseur a la recherche, texte selectionne, sans recharger
 *    la grille (aucune requete de detail), en moins d'une seconde (pas de gel) ; on enchaine le CIP suivant ;
 *  - plusieurs resultats : Entree passe au resultat suivant (comportement garde), et sur le dernier, retour a la
 *    recherche sans rechargement ;
 *  - aucun masque « En cours de chargement » sur la grille, ni a la recherche, ni au changement de page ;
 *  - quantites enregistrees = saisies (base), bilan : seules les lignes corrigees changent.
 * Jeu d'essai (ZZE2E, retire) : inventaire en cours de 36 produits d'un meme emplacement (2 pages).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const lignesQ = (s) => q(s).split('\n').filter(Boolean).map((x) => x.split('\t'));
const ID = 'ZZE2E-RCH';
/* emplacement au libelle de lettres (choisi a l'ecran par ses 3 premieres lettres) */
const zone = lignesQ(`SELECT f.lg_ZONE_GEO_ID, COUNT(*) n, z.str_LIBELLEE FROM t_famille f
  JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID AND z.str_LIBELLEE REGEXP '^[A-Za-z][A-Za-z ]{2,}$'
  JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE BETWEEN 2 AND 60
  WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' GROUP BY 1, 3 HAVING n >= 36 ORDER BY n LIMIT 1`)[0];
const PRODUITS = zone ? lignesQ(`SELECT f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID FROM t_famille f
  JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE BETWEEN 2 AND 60
  WHERE f.lg_ZONE_GEO_ID = '${zone[0]}' AND f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' ORDER BY f.int_CIP LIMIT 36`) : [];
/* un produit d'un autre emplacement : cherche apres avoir efface l'emplacement choisi (retour du 13/12) */
const AUTRE = zone ? lignesQ(`SELECT f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID FROM t_famille f
  JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE BETWEEN 2 AND 60
  WHERE f.lg_ZONE_GEO_ID <> '${zone[0]}' AND f.lg_ZONE_GEO_ID IS NOT NULL AND f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$'
  AND NOT EXISTS (SELECT 1 FROM t_famille o WHERE o.lg_ZONE_GEO_ID = '${zone[0]}' AND (o.int_CIP LIKE CONCAT('%', f.int_CIP, '%') OR o.int_EAN13 LIKE CONCAT('%', f.int_CIP, '%')))
  ORDER BY f.int_CIP DESC LIMIT 1`)[0] : null;
if (AUTRE) { PRODUITS.push(AUTRE); }
/* CIP sans autre CIP de la base qui le contienne : la recherche ne rend qu'une ligne */
const IDS = PRODUITS.map((x) => `'${x[0]}'`).join(',') || "''";
/* la recherche ne porte que sur les lignes de l'inventaire : un CIP qu'aucune autre fiche du jeu ne contient (CIP, EAN,
   code fabricant, code grossiste, identifiant) ne rend qu'une ligne */
const uniques = PRODUITS.filter((x) => x !== AUTRE && q(`SELECT COUNT(DISTINCT f.lg_FAMILLE_ID) FROM t_famille f LEFT JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID
  WHERE f.lg_FAMILLE_ID IN (${IDS}) AND (f.int_CIP LIKE '%${x[1]}%' OR f.int_EAN13 LIKE '%${x[1]}%' OR f.code_ean_fabriquant LIKE '%${x[1]}%'
  OR g.str_CODE_ARTICLE LIKE '%${x[1]}%' OR f.lg_FAMILLE_ID LIKE '%${x[1]}%' OR LOWER(f.str_NAME) LIKE '%${x[1]}%')`) === '1').filter((x, i) => i % 5 === 1).slice(0, 3);
/* prefixe de CIP commun a 3 a 6 produits de l'inventaire (plusieurs resultats) */
let prefixe = null;
for (let l = 6; l >= 3 && !prefixe; l--) {
  const g = {}; PRODUITS.forEach((x) => { const k = x[1].slice(0, l); g[k] = (g[k] || 0) + 1; });
  prefixe = Object.keys(g).find((k) => g[k] >= 3 && g[k] <= 6) || null;
}
const nettoyer = () => q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}';`);
const lignes = () => q(`SELECT CONCAT(f.int_CIP, ':', i.int_NUMBER, ':', i.int_NUMBER_INIT, ':', IF(i.dt_UPDATED IS NULL, 0, 1)) FROM t_inventaire_famille i
  JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' ORDER BY f.int_CIP`).split('\n');
const stocks = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, ':', int_NUMBER_AVAILABLE) ORDER BY 1), '') FROM t_famille_stock
  WHERE lg_FAMILLE_STOCK_ID IN ('${PRODUITS.map((x) => x[3]).join("','")}')`);

(async () => {
  let b = null;
  const err = [], dialogues = [];
  try {
    ok('Jeu d\'essai : 36 produits d\'un emplacement et 1 d\'un autre, 3 CIP à résultat unique, un préfixe à plusieurs résultats', PRODUITS.length === 37 && !!AUTRE && uniques.length === 3 && !!prefixe,
      JSON.stringify({ n: PRODUITS.length, uniques: uniques.length, prefixe }));
    if (PRODUITS.length < 37 || uniques.length < 3 || !prefixe) { throw new Error('jeu d\'essai incomplet'); }
    nettoyer();
    q(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)
      SELECT '${ID}', 'ZZE2E recherche retour', 'ZZE2E recherche retour', 'emplacement', 'enable', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
      + PRODUITS.map((x) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
        VALUES ('${ID}', '${x[0]}', ${x[2]}, ${x[2]}, 'enable', NOW(), NULL, 1, '', '${x[3]}');`).join(''));
    const avant = lignes(), stocksAvant = stocks();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    const details = [];
    const enregistrements = [];
    ctx.on('request', (r) => { if (/inventaire\/detail\?/.test(r.url())) { details.push(Date.now()); }
      if (/inventaire\/ligne\/quantite/.test(r.url())) { enregistrements.push(r.postData()); } });
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'inventaire', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('inventaire')[0]; return g && !g.getStore().isLoading() && g.getStore().findExact('lg_INVENTAIRE_ID', id) >= 0; }, ID, { timeout: 60000 });
    const edit = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('inventaire')[0];
      const col = g.headerCt.getGridColumns().find((c) => Array.isArray(c.items) && c.items.some((x) => x.handler === g.onEditClick));
      const n = g.getView().getNode(g.getStore().findExact('lg_INVENTAIRE_ID', id)); const td = n && col && n.querySelector('.x-grid-cell-' + col.getId());
      const i = td && (td.querySelector('.x-action-col-icon') || td.querySelector('img')); if (!i) { return null; } i.id = i.id || 'e2e-edit-inv'; return '#' + i.id; }, ID);
    /* releve de tout masque de chargement affiche sur la grille de saisie, des l'ouverture */
    /* seul le masque de la grille de saisie compte (la liste des emplacements a le sien pendant sa recherche) */
    await p.evaluate(() => { window.__masques = []; new MutationObserver(() => {
      const g = Ext.getCmp('gridpanelInventaireID'); if (!g) { return; }
      Ext.ComponentQuery.query('loadmask').forEach((m) => { const t = m.target || m.ownerCt; const id = t && t.getId ? t.getId() : '';
        if (m.isVisible() && (id === g.getId() || id === g.getView().getId()) && window.__masques.indexOf(m.msg) < 0) { window.__masques.push(m.msg); } }); })
      .observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] }); });
    await p.click(edit);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(1000);
    await p.evaluate(() => { window.__masques = []; });
    const etat = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const pl = g.getPlugin('inventaireEditor'); const s = Ext.getCmp('rechecher').inputEl.dom;
      return { focusRecherche: document.activeElement === s, sel: [s.selectionStart, s.selectionEnd, s.value.length], edition: !!pl.activeEditor,
        ligne: pl.activeRecord ? g.getStore().indexOf(pl.activeRecord) : -1, cipEdite: pl.activeRecord ? pl.activeRecord.get('int_CIP') : null, n: g.getStore().getCount(),
        chargement: g.getStore().isLoading(), pos: (function () { const c = g.getSelectionModel().getCurrentPosition(); return c ? [c.row, c.column, c.rowIdx, c.record && c.record.get('int_CIP')] : null; }()) }; });
    const attendreEdition = (cip) => p.waitForFunction((c) => { const g = Ext.getCmp('gridpanelInventaireID'); const pl = g.getPlugin('inventaireEditor');
      return !g.getStore().isLoading() && pl.activeEditor && pl.activeRecord && (!c || pl.activeRecord.get('int_CIP') === c)
        && document.activeElement === pl.activeEditor.field.inputEl.dom; }, cip, { timeout: 15000 });
    const chercher = async (texte) => {
      await p.keyboard.press('F2'); await p.waitForTimeout(200);
      await p.keyboard.type(texte); await p.keyboard.press('Enter');
    };

    /* ===== 0. emplacement choisi puis efface : la recherche porte sur tous les emplacements (retour du 13/12) ===== */
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    await p.keyboard.press('F3'); await p.waitForTimeout(300);
    await p.keyboard.type(zone[2].slice(0, 3), { delay: 150 });
    await p.waitForFunction(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); return c.isExpanded && !c.getStore().isLoading() && c.lastQuery === c.getRawValue(); }, null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(400);
    await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: zone[2] }).first().click({ timeout: 8000 });
    await p.waitForTimeout(300);
    await p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID').getStore().isLoading(), null, { timeout: 15000 }); await p.waitForTimeout(400);
    const filtree = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().getTotalCount());
    await p.click('#lg_ZONE_GEO_ID input'); await p.keyboard.press('Control+a'); await p.keyboard.press('Delete'); await p.waitForTimeout(300);
    await p.click('#rechecher input'); await p.waitForTimeout(300);
    await p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID').getStore().isLoading(), null, { timeout: 15000 }); await p.waitForTimeout(400);
    const videe = await p.evaluate(() => ({ total: Ext.getCmp('gridpanelInventaireID').getStore().getTotalCount(), zone: Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie(),
      champ: Ext.getCmp('lg_ZONE_GEO_ID').getRawValue() }));
    ok('Emplacement effacé : la grille revient à tous les emplacements', filtree === 36 && videe.total === 37 && !videe.zone && videe.champ === '', JSON.stringify({ filtree, videe }));
    await p.keyboard.type(AUTRE[1]); await p.keyboard.press('Enter');
    const trouve = await attendreEdition(AUTRE[1]).then(() => true).catch(() => false);
    const e0 = await etat();
    ok('Emplacement effacé puis recherche : le produit d\'un autre emplacement est trouvé', trouve && e0.n === 1, JSON.stringify({ e0, cip: AUTRE[1] }));
    await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor').cancelEdit());

    /* ===== 1. resultats uniques, enchaines ===== */
    const QTES = [Number(uniques[0][2]) + 4, 0, Number(uniques[2][2]) + 1];
    const attendues = {};
    await p.click('#rechecher input');
    for (let i = 0; i < 3; i++) {
      const u = uniques[i];
      await chercher(u[1]);
      await attendreEdition(u[1]);
      await p.waitForTimeout(400); /* rythme d'une personne au clavier */
      await p.keyboard.press('Control+a'); await p.keyboard.type(String(QTES[i]));
      const nDetail = details.length;
      const t0 = Date.now();
      await p.keyboard.press('Enter');
      const retour = await p.waitForFunction(() => document.activeElement === Ext.getCmp('rechecher').inputEl.dom && !Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor').activeEditor,
        null, { timeout: 5000 }).then(() => Date.now() - t0).catch(() => null);
      await p.waitForTimeout(600);
      const e = await etat();
      attendues[u[1]] = QTES[i];
      ok(`Résultat unique ${i + 1} (CIP ${u[1]}, quantité ${QTES[i]}) : Entrée rend le curseur à la recherche, texte sélectionné, en moins d'une seconde`,
        retour !== null && retour < 1000 && e.focusRecherche && e.sel[0] === 0 && e.sel[1] === e.sel[2] && e.sel[2] > 0, JSON.stringify({ retourMs: retour, e }));
      ok(`Résultat unique ${i + 1} : aucun rechargement de la grille après l'enregistrement`, details.length === nDetail, details.length - nDetail);
      const enBase = q(`SELECT i.int_NUMBER FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND f.int_CIP = '${u[1]}'`);
      ok(`Résultat unique ${i + 1} : quantité enregistrée en base = saisie (${QTES[i]})`, Number(enBase) === QTES[i], enBase);
    }

    /* ===== 2. plusieurs resultats ===== */
    await chercher(prefixe);
    await attendreEdition(null);
    const m0 = await etat();
    ok('Plusieurs résultats : la saisie s\'ouvre sur le premier', m0.ligne === 0 && m0.n >= 3, JSON.stringify(m0));
    const cips = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().collect('int_CIP'));
    let suite = true, dernierRetour = null;
    for (let i = 0; i < cips.length; i++) {
      await p.waitForTimeout(400); /* rythme d'une personne au clavier */
      await p.keyboard.press('Control+a'); await p.keyboard.type(String(i + 2));
      attendues[cips[i]] = i + 2;
      const nDetail = details.length;
      await p.keyboard.press('Enter');
      if (i < cips.length - 1) {
        const r = await attendreEdition(cips[i + 1]).then(() => true).catch(() => false);
        if (!r) { suite = false; ok('Plusieurs résultats : Entrée passe au résultat suivant', false, JSON.stringify({ i, e: await etat() })); break; }
      } else {
        const t0 = Date.now();
        dernierRetour = await p.waitForFunction(() => document.activeElement === Ext.getCmp('rechecher').inputEl.dom, null, { timeout: 5000 }).then(() => Date.now() - t0).catch(() => null);
        await p.waitForTimeout(600);
        ok('Plusieurs résultats : au dernier, retour à la recherche sans rechargement', dernierRetour !== null && details.length === nDetail, JSON.stringify({ dernierRetour, rechargements: details.length - nDetail, e: await etat() }));
      }
    }
    if (suite) { ok('Plusieurs résultats : Entrée passe au résultat suivant, ligne après ligne (' + cips.length + ' résultats)', true); }
    const ecartsBase = Object.keys(attendues).filter((c) => Number(q(`SELECT i.int_NUMBER FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND f.int_CIP = '${c}'`)) !== attendues[c]);
    ok('Rapprochement : toutes les quantités saisies sont en base, écran = base', ecartsBase.length === 0, JSON.stringify({ ecartsBase, enregistrements, cips }));

    /* ===== 3. pas de masque « En cours de chargement » ===== */
    await p.evaluate(() => { Ext.getCmp('rechecher').setValue(''); });
    await p.click('#rechecher input'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID').getStore().isLoading(), null, { timeout: 15000 });
    await p.waitForTimeout(500);
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor').cancelEdit());
    const suivante = await p.evaluate(() => { const t = Ext.getCmp('gridpanelInventaireID').getDockedItems('toolbar[dock="bottom"]')[0].down('#next'); return t && !t.isDisabled() ? '#' + t.getId() : null; });
    if (suivante) { await p.click(suivante); await p.waitForTimeout(300); await p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID').getStore().isLoading(), null, { timeout: 15000 }); }
    await p.waitForTimeout(500);
    const masques = await p.evaluate(() => window.__masques);
    ok('Aucun masque « En cours de chargement » sur la grille (recherches, enregistrements, page suivante)', masques.length === 0 && !!suivante, JSON.stringify({ masques, suivante }));

    /* bilan */
    const apres = lignes();
    const changees = apres.filter((x) => avant.indexOf(x) < 0).map((x) => x.split(':')[0]).sort();
    ok('Bilan : seules les lignes corrigées ont changé, comptées, avec la quantité saisie', JSON.stringify(changees) === JSON.stringify(Object.keys(attendues).sort())
      && apres.filter((x) => avant.indexOf(x) < 0).every((x) => { const [c, n, , u] = x.split(':'); return Number(n) === attendues[c] && u === '1'; }), JSON.stringify(changees));
    ok('Bilan : stocks des produits inchangés (l\'inventaire n\'est pas clôturé)', stocks() === stocksAvant);
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', err.length === 0 && dialogues.length === 0, JSON.stringify({ err, dialogues }));
  } catch (x) {
    ok('Parcours sans exception', false, String(x.message).replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 6).join(' | '));
  } finally {
    if (b) { await b.close().catch(() => {}); }
    nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === '0');
    const n = res.filter((x) => x.c).length;
    console.log(`\n${n}/${res.length} ${n === res.length ? 'OK' : 'ECHEC'}`);
    process.exit(n === res.length ? 0 : 1);
  }
})();
