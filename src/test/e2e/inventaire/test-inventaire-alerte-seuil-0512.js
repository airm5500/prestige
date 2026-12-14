/* RETOUR DU 05/12 : SAISIE D'UN INVENTAIRE, ALERTE DE QUANTITE (seuil KEY_MAX_VALUE_INVENTAIRE).
 *
 * Constat : quand le compte saisi depasse le seuil, la fenetre « Alerte Quantité » s'ouvrait sans que son bouton ait le
 * curseur ; le champ restait selectionne derriere et il fallait passer par la souris.
 * Choix de l'utilisateur (05/12) : plus de fenetre, la confirmation se fait dans la cellule (regle « aucune fenetre
 * surgissante pour une modification ») : la cellule reste en saisie, un message sous elle donne le seuil, Entree
 * confirme, Echap revient a la saisie pour corriger.
 *
 * Jeu d'essai : un inventaire en cours (E2E-IAS) de 8 lignes comptees, compte = stock machine. Seuil lu en base.
 * Cas, chacun par le clavier comme a l'ecran :
 *  1. seuil + 100, Entree : aucune fenetre, la saisie reste sur la ligne, curseur dans le champ, message visible et
 *     entier (seuil et quantite), rien en base ; Entree : enregistre, message retire, passe a la ligne suivante ;
 *  2. seuil + 50, Entree, Echap : saisie conservee sur la ligne, chiffre selectionne, rien en base ; 12, Entree :
 *     enregistre 12 sans message (sous le seuil) ;
 *  3. seuil + 1, Entree, correction en seuil + 200, Entree : nouveau message (nouvelle quantite), rien en base ; Entree :
 *     enregistre seuil + 200 ;
 *  4. exactement le seuil : enregistre sans message ; 5. zero : enregistre sans message ;
 *  6. double Entree reflexe (moins de 100 ms) : la seconde ne confirme pas ; Entree posee ensuite : enregistre ;
 *  7. message puis fleche bas : rien d'enregistre sur la ligne, message retire, saisie sur la ligne suivante ;
 *  8. message puis clic dans le champ emplacement : rien d'enregistre, message retire ;
 * Rapprochement : apres relecture de la grille, compte affiche = compte en base, ligne par ligne.
 * Bilan : seules les lignes confirmees changent, stock machine et stock du produit intacts. Message entier a 1280x600
 * meme sur la derniere ligne visible. Aucune erreur JavaScript.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const ID = 'E2E-IAS';
const SEUIL = Number(q(`SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_MAX_VALUE_INVENTAIRE'`));
const PRODUITS = q(`SELECT f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID
  FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
  WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7,}$' AND s.int_NUMBER_AVAILABLE BETWEEN 5 AND 300
  ORDER BY f.int_CIP LIMIT 8`).split('\n').filter(Boolean).map((x) => x.split('\t'));
const nettoyer = () => q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}';`);
const stocks = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, ':', int_NUMBER_AVAILABLE, ':', IFNULL(int_NUMBER, '')) ORDER BY 1), '') FROM t_famille_stock
  WHERE lg_FAMILLE_STOCK_ID IN ('${PRODUITS.map((x) => x[3]).join("','")}')`);
const ligneBase = (cip) => q(`SELECT i.int_NUMBER, i.int_NUMBER_INIT FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID
  WHERE i.lg_INVENTAIRE_ID = '${ID}' AND f.int_CIP = '${cip}'`).split('\t').map(Number);

(async () => {
  let b = null;
  const err = [];
  try {
    ok('Jeu d\'essai : seuil lu en base, 8 produits', SEUIL > 0 && PRODUITS.length === 8, JSON.stringify({ SEUIL, n: PRODUITS.length }));
    nettoyer();
    q(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)
      SELECT '${ID}', 'E2E alerte seuil', 'E2E alerte seuil', 'emplacement', 'enable', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
      + PRODUITS.map((x) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
      VALUES ('${ID}', '${x[0]}', ${x[2]}, ${x[2]}, 'enable', NOW(), NOW(), 1, '', '${x[3]}');`).join(''));
    const stocksAvant = stocks();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    ctx.on('page', (pg) => { pg.close().catch(() => {}); });
    /* duree des enregistrements : sous 10 ms, la reponse arrivait avant la fermeture de la saisie par ExtJS */
    const durees = [];
    ctx.on('requestfinished', (r) => { if (/inventaire\/ligne\/quantite/.test(r.url())) { durees.push(Math.round(r.timing().responseEnd)); } });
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
    await p.waitForTimeout(800);

    /* etat de l'ecran : fenetre d'alerte, saisie en cours, curseur, message sous la cellule */
    const etat = () => p.evaluate(() => {
      const g = Ext.getCmp('gridpanelInventaireID'); const pl = g.getPlugin('inventaireEditor');
      const fenetres = Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && /Alerte/i.test(w.title || '')).length;
      const a = document.activeElement;
      const champ = pl.editing && pl.context ? pl.getEditor(pl.context.record, pl.context.column) : null;
      const input = champ && champ.field && champ.field.inputEl ? champ.field.inputEl.dom : null;
      const msg = Array.from(document.querySelectorAll('body *')).filter((e) => e.children.length === 0 && /seuil d.alerte/i.test(e.textContent || '')
        && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden');
      const r = msg.length ? msg[0].getBoundingClientRect() : null;
      return { fenetres, saisie: !!pl.editing, ligne: pl.editing && pl.context ? pl.context.rowIdx : null,
        curseur: !!input && a === input, valeur: input ? input.value : null, fondChamp: input ? getComputedStyle(input).backgroundColor : null,
        selection: input && a === input ? [input.selectionStart, input.selectionEnd] : null,
        message: msg.length ? msg[0].textContent.trim() : null,
        entier: r ? r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight : null };
    });
    await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); g.getPlugin('inventaireEditor').startEdit(0, Me.getStockRayonColIndex(g)); });
    await p.waitForTimeout(500);
    const cips = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().getRange().map((r) => r.get('int_CIP')));
    ok('Grille : les 8 lignes du jeu d\'essai', cips.length === 8, cips.length);
    /* retour du 05/12 : la ligne en cours de saisie, bleu ciel, se voyait mal. Elle doit trancher sur les autres :
       fond nettement plus fonce que celui d'une ligne voisine (rapport de luminance >= 1,25) et cadre marque. */
    const couleurs = () => p.evaluate(() => {
      const lum = (c) => { const m = (c || '').match(/\d+(\.\d+)?/g); if (!m) { return 1; } const v = m.slice(0, 3).map((x) => { x = Number(x) / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
      const g = Ext.getCmp('gridpanelInventaireID'); const pl = g.getPlugin('inventaireEditor');
      const n = g.getView().getNode(pl.context.rowIdx, true); const voisin = g.getView().getNode(pl.context.rowIdx === 0 ? 1 : 0, true);
      /* couleur vue a l'oeil : celle de l'interieur de la cellule s'il est peint, sinon celle de la cellule */
      const td = (row) => Array.from(row.querySelectorAll('.x-grid-cell')).find((x) => !x.querySelector('input') && x.offsetWidth > 0);
      const fond = (t) => { const i = t.querySelector('.x-grid-cell-inner'); const ci = i ? getComputedStyle(i).backgroundColor : ''; return /rgba\(0, 0, 0, 0\)|transparent/.test(ci) || !ci ? getComputedStyle(t).backgroundColor : ci; };
      const ta = td(n), tb = td(voisin); const a = getComputedStyle(ta);
      const la = lum(fond(ta)), lb = lum(fond(tb));
      return { active: fond(ta), voisine: fond(tb), rapport: Math.round((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05) * 100) / 100,
        cadre: a.boxShadow !== 'none' && /inset/.test(a.boxShadow) ? a.boxShadow : null, classe: n.className.indexOf('row-editing-active') >= 0,
        marquees: g.getView().getEl().query('.row-editing-active').length, ligne: pl.context.rowIdx };
    });
    const c0 = await couleurs();
    ok('Ligne en cours de saisie bien visible : fond nettement distinct des lignes voisines et cadre marqué, une seule ligne marquée', c0.classe && c0.rapport >= 1.25 && !!c0.cadre && c0.marquees === 1, JSON.stringify(c0));
    const init = cips.map((c) => ligneBase(c)[1]);
    const attendu = init.slice();
    const taper = async (v) => { await p.keyboard.press('Control+A'); await p.keyboard.type(String(v), { delay: 60 }); };

    /* ----- 1. au-dessus du seuil : message dans la cellule, Entree confirme ----- */
    let v = SEUIL + 100;
    await taper(v); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    let e = await etat();
    ok(`1. ${v} (seuil ${SEUIL}), Entrée : aucune fenêtre, saisie restée sur la ligne 1, curseur dans le champ, valeur gardée`, e.fenetres === 0 && e.saisie && e.ligne === 0 && e.curseur && e.valeur === String(v), JSON.stringify(e));
    ok('1. Message sous la cellule : seuil et quantité, Entrée pour confirmer, Échap pour corriger, entier à 1280×600', !!e.message && e.message.indexOf(String(SEUIL)) >= 0
      && e.message.indexOf(String(v)) >= 0 && /Entr[ée]e/i.test(e.message) && /[ÉE]chap/i.test(e.message) && e.entier, JSON.stringify(e));
    ok('1. Le champ en alerte passe à l\'orange (et non plus au turquoise du champ actif)', e.fondChamp === 'rgb(255, 183, 77)', e.fondChamp);
    ok('1. Rien n\'est enregistré avant la confirmation', ligneBase(cips[0])[0] === init[0], ligneBase(cips[0])[0]);
    await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
    e = await etat(); attendu[0] = v;
    const fondNormal = e.fondChamp;
    ok('1. Entrée confirme : compte enregistré en base, message retiré, saisie passée à la ligne 2', ligneBase(cips[0])[0] === v && !e.message && e.saisie && e.ligne === 1 && e.fenetres === 0,
      JSON.stringify({ base: ligneBase(cips[0])[0], e }));
    const c1 = await couleurs();
    ok('1. La marque suit la saisie : ligne 2 marquée, et elle seule ; son champ n\'est plus orange', c1.classe && c1.ligne === 1 && c1.marquees === 1 && c1.rapport >= 1.25 && fondNormal !== 'rgb(255, 183, 77)', JSON.stringify({ c1, fondNormal }));

    /* ----- 2. Echap revient a la saisie pour corriger ----- */
    v = SEUIL + 50;
    await taper(v); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    e = await etat();
    ok(`2. ${v}, Entrée, Échap : saisie conservée sur la ligne 2, chiffre sélectionné pour être corrigé, message retiré, rien en base`, e.saisie && e.ligne === 1 && e.curseur
      && e.valeur === String(v) && e.selection && e.selection[0] === 0 && e.selection[1] === String(v).length && !e.message && ligneBase(cips[1])[0] === init[1], JSON.stringify(e));
    await p.keyboard.type('12', { delay: 60 }); await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
    e = await etat(); attendu[1] = 12;
    ok('2. Correction 12, Entrée : enregistré sans message (sous le seuil), saisie à la ligne 3', ligneBase(cips[1])[0] === 12 && !e.message && e.ligne === 2, JSON.stringify({ base: ligneBase(cips[1])[0], e }));

    /* ----- 3. quantite changee apres le message : nouveau message ----- */
    await taper(SEUIL + 1); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    v = SEUIL + 200;
    await taper(v); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    e = await etat();
    ok(`3. ${SEUIL + 1} puis corrigé en ${v}, Entrée : nouveau message pour ${v}, rien en base`, e.saisie && e.ligne === 2 && !!e.message && e.message.indexOf(String(v)) >= 0
      && ligneBase(cips[2])[0] === init[2], JSON.stringify(e));
    await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
    e = await etat(); attendu[2] = v;
    ok(`3. Entrée : ${v} enregistré, saisie à la ligne 4`, ligneBase(cips[2])[0] === v && !e.message && e.ligne === 3, JSON.stringify({ base: ligneBase(cips[2])[0], e }));

    /* ----- 4. et 5. exactement le seuil, zero ----- */
    for (const [r, val] of [[3, SEUIL], [4, 0]]) {
      await taper(val); await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
      e = await etat(); attendu[r] = val;
      ok(`${r + 1}. ${val} : enregistré sans message, saisie à la ligne ${r + 2}`, ligneBase(cips[r])[0] === val && !e.message && e.ligne === r + 1 && e.fenetres === 0, JSON.stringify({ base: ligneBase(cips[r])[0], e }));
    }

    /* ----- 6. double Entree reflexe ----- */
    v = SEUIL + 300;
    await taper(v); await p.keyboard.press('Enter'); await p.waitForTimeout(40); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    e = await etat();
    ok(`6. ${v}, double Entrée réflexe : la seconde ne confirme pas (message toujours là, rien en base)`, e.saisie && e.ligne === 5 && !!e.message && ligneBase(cips[5])[0] === init[5], JSON.stringify(e));
    await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
    e = await etat(); attendu[5] = v;
    ok('6. Entrée posée ensuite : enregistré, saisie à la ligne 7', ligneBase(cips[5])[0] === v && !e.message && e.ligne === 6, JSON.stringify({ base: ligneBase(cips[5])[0], e }));

    /* ----- 7. message puis fleche bas ----- */
    await taper(SEUIL + 7); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    await p.keyboard.press('ArrowDown'); await p.waitForTimeout(800);
    e = await etat();
    ok('7. Message puis flèche bas : rien enregistré sur la ligne 7, message retiré, saisie à la ligne 8', ligneBase(cips[6])[0] === init[6] && !e.message && e.saisie && e.ligne === 7, JSON.stringify(e));

    /* ----- 8. message puis clic ailleurs ----- */
    await taper(SEUIL + 8); await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    const avantClic = await etat();
    await p.click('#lg_ZONE_GEO_ID-inputEl'); await p.waitForTimeout(800);
    e = await etat();
    ok('8. Message affiché sur la dernière ligne, entier à 1280×600', !!avantClic.message && avantClic.entier, JSON.stringify(avantClic));
    ok('8. Puis clic dans le champ emplacement : rien enregistré sur la ligne 8, message retiré', ligneBase(cips[7])[0] === init[7] && !e.message, JSON.stringify(e));
    await p.keyboard.press('Escape');

    /* ----- rapprochement ecran / base apres relecture ----- */
    await p.evaluate(() => { Ext.getCmp('gridpanelInventaireID').getStore().reload(); });
    await p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID').getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(500);
    const ecran = await p.evaluate(() => { const s = Ext.getCmp('gridpanelInventaireID').getStore(); const o = {}; s.each((r) => { o[r.get('int_CIP')] = Number(r.get('int_NUMBER_AVAILABLE')); }); return o; });
    const ecarts = cips.filter((c, i) => ecran[c] !== ligneBase(c)[0] || ligneBase(c)[0] !== attendu[i]);
    ok('Rapprochement : compte affiché = compte en base = compte attendu, ligne par ligne', ecarts.length === 0, JSON.stringify({ ecarts, ecran, attendu }));

    /* ----- bilan ----- */
    const changees = cips.filter((c) => ligneBase(c)[0] !== ligneBase(c)[1]).length;
    ok('Bilan : 6 lignes confirmées modifiées, 2 intactes, stock machine des lignes inchangé', changees === 6 && cips.every((c, i) => ligneBase(c)[1] === init[i]), JSON.stringify({ changees, init, apres: cips.map((c) => ligneBase(c)[1]) }));
    ok('Bilan : stock des produits inchangé (la saisie ne touche que l\'inventaire)', stocks() === stocksAvant);
    console.log('MESURE  durée des enregistrements (ms) : ' + durees.join(', '));
    await V.cliquer(p, '#btn_back');
    await p.waitForTimeout(800);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    if (b) { await b.close(); }
    nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === '0' && q(`SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'`) === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
