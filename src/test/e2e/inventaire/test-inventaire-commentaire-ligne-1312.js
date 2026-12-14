/* RETOUR DU 13/12 : COMMENTAIRE FACULTATIF PAR LIGNE D'INVENTAIRE (BADGE, BULLE SOUS LE BADGE).
 *
 * Attendu :
 *  - un badge discret par ligne, sans changer la hauteur des lignes ni deplacer la grille ;
 *  - clic sur le badge : bulle sous le badge (au-dessus en bas d'ecran), curseur dans le champ ;
 *    Entree enregistre et revient a la quantite de la ligne ; Echap revient a la quantite sans enregistrer ;
 *    vide = commentaire retire ; clic ailleurs : bulle fermee sans enregistrer ; 255 caracteres au plus ;
 *  - le commentaire ne compte pas la ligne (quantite, pastille et date de comptage inchanges) ;
 *  - badge bleu et texte au survol ; garde apres reouverture (ecran = base) ;
 *  - filtre « Lignes commentées » = base ; « Imprimer filtre courant » : PDF des commentaires (CIP, commentaire) = base ;
 *  - inventaire cloture (consultation) : badge visible, aucune bulle ; le serveur refuse (409) ;
 *  - aucune erreur JavaScript, aucune fenetre ; bilan : seuls les commentaires ont change.
 * Jeu d'essai (ZZE2E, retire) : inventaire en cours de 14 produits sur 2 emplacements, 6 deja comptes avec ecarts.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const lignesQ = (s) => q(s).split('\n').filter(Boolean).map((x) => x.split('\t'));
const ID = 'ZZE2E-COM';
const zones = lignesQ(`SELECT f.lg_ZONE_GEO_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE BETWEEN 2 AND 60
  JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' GROUP BY 1 HAVING COUNT(*) >= 7 ORDER BY COUNT(*) LIMIT 2`).map((x) => x[0]);
const PRODUITS = [];
zones.forEach((z) => lignesQ(`SELECT f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID FROM t_famille f
  JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE BETWEEN 2 AND 60
  WHERE f.lg_ZONE_GEO_ID = '${z}' AND f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' ORDER BY f.int_CIP LIMIT 7`).forEach((x) => PRODUITS.push(x)));
const ECARTS = [2, -1, 0, 3, -2, 1];
const nettoyer = () => q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}';`);
const lignes = () => q(`SELECT CONCAT(f.int_CIP, '|', i.int_NUMBER, '|', i.int_NUMBER_INIT, '|', IFNULL(i.dt_UPDATED, '-'), '|', IFNULL(i.str_COMMENTAIRE, '')) FROM t_inventaire_famille i
  JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' ORDER BY f.int_CIP`).split('\n');
const commentaires = () => { const o = {}; lignesQ(`SELECT f.int_CIP, i.str_COMMENTAIRE FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID
  WHERE i.lg_INVENTAIRE_ID = '${ID}' AND i.str_COMMENTAIRE IS NOT NULL`).forEach((x) => { o[x[0]] = x[1]; }); return o; };
const stocks = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, ':', int_NUMBER_AVAILABLE) ORDER BY 1), '') FROM t_famille_stock
  WHERE lg_FAMILLE_STOCK_ID IN ('${PRODUITS.map((x) => x[3]).join("','")}')`);

(async () => {
  let b = null;
  const err = [], dialogues = [];
  try {
    ok('Jeu d\'essai : 14 produits sur 2 emplacements', PRODUITS.length === 14 && zones.length === 2, PRODUITS.length);
    if (PRODUITS.length < 14) { throw new Error('jeu d\'essai incomplet'); }
    const colonne = q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_inventaire_famille' AND COLUMN_NAME = 'str_COMMENTAIRE'");
    ok('Base : colonne str_COMMENTAIRE présente (migration V8.5.9)', colonne === '1', colonne);
    nettoyer();
    q(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)
      SELECT '${ID}', 'ZZE2E commentaire ligne', 'ZZE2E commentaire ligne', 'emplacement', 'enable', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
      + PRODUITS.map((x, i) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
        VALUES ('${ID}', '${x[0]}', ${Number(x[2]) + (i % 2 === 0 && i < 12 ? ECARTS[i / 2] : 0)}, ${x[2]}, 'enable', NOW(), ${i % 2 === 0 && i < 12 ? "'2026-12-01 10:00:00'" : 'NULL'}, 1, '', '${x[3]}');`).join(''));
    const avant = lignes(), stocksAvant = stocks();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    const posts = [];
    ctx.on('request', (r) => { if (/inventaire\/ligne\/commentaire/.test(r.url())) { posts.push(r.postData()); } });
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'inventaire', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    const ouvrirFiche = async (titre) => {
      await V.ouvrirMenu(p, menu[0], menu[1]);
      await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('inventaire')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_INVENTAIRE_ID', id) >= 0; }, ID, { timeout: 60000 });
      const sel = await p.evaluate(([id, t]) => { const g = Ext.ComponentQuery.query('inventaire')[0]; const n = g.getView().getNode(g.getStore().findExact('lg_INVENTAIRE_ID', id));
        const i = Array.from(n.querySelectorAll('.x-action-col-icon')).find((e) => new RegExp('^' + t).test(e.getAttribute('data-qtip') || '') && !e.classList.contains('x-hide-display'));
        if (!i) { return null; } i.id = 'e2e-ouvrir-' + t; return '#' + i.id; }, [ID, titre]);
      if (!sel) { throw new Error('icône ' + titre + ' absente'); }
      await p.click(sel);
      await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
      await p.waitForTimeout(800);
    };
    await ouvrirFiche('Ouvrir');

    const badge = (cip) => p.evaluate((c) => { const g = Ext.getCmp('gridpanelInventaireID'); const st = g.getStore(); const i = st.findExact('int_CIP', c); const n = g.getView().getNode(i);
      const bd = n && n.querySelector('.inv-badge-commentaire'); const td = bd && bd.closest('td');
      if (bd) { bd.id = 'e2e-badge-' + c; }
      return bd ? { id: '#e2e-badge-' + c, plein: bd.classList.contains('inv-badge-commentaire-plein'), qtip: td.getAttribute('data-qtip') || '', haut: n.getBoundingClientRect().height } : null; }, cip);
    const bulle = () => p.evaluate(() => { const b = document.getElementById('inv-bulle-commentaire'); if (!b) { return null; } const r = b.getBoundingClientRect(); const i = b.querySelector('input');
      return { haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right, focus: document.activeElement === i, valeur: i.value, dessous: b.classList.contains('inv-bulle-dessous'),
        titre: b.querySelector('.inv-bulle-titre').textContent, msg: b.querySelector('.inv-bulle-msg').textContent }; });
    const saisie = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const pl = g.getPlugin('inventaireEditor');
      return pl.activeEditor && pl.activeRecord ? { cip: pl.activeRecord.get('int_CIP'), col: pl.activeColumn.dataIndex, focus: document.activeElement === pl.activeEditor.field.inputEl.dom,
        sel: [pl.activeEditor.field.inputEl.dom.selectionStart, pl.activeEditor.field.inputEl.dom.selectionEnd, pl.activeEditor.field.inputEl.dom.value.length] } : null; });
    const enBase = (cip) => q(`SELECT IFNULL(i.str_COMMENTAIRE, '<NULL>') FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND f.int_CIP = '${cip}'`);

    /* ===== badges ===== */
    const etat0 = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const v = g.getView();
      const rows = Array.from(v.getEl().dom.querySelectorAll('.x-grid-row')); const cel = (r) => r.querySelector('.inv-cell-designation');
      return { n: g.getStore().getCount(), badges: v.getEl().dom.querySelectorAll('.inv-badge-commentaire').length, pleins: v.getEl().dom.querySelectorAll('.inv-badge-commentaire-plein').length,
        hauteurs: Array.from(new Set(rows.map((r) => Math.round(cel(r).getBoundingClientRect().height)))), desig: rows[0] && cel(rows[0]) ? cel(rows[0]).getBoundingClientRect().width : 0 }; });
    ok('Badges : un par ligne, aucun commentaire au départ, lignes de même hauteur (une ligne)', etat0.badges === etat0.n && etat0.pleins === 0 && etat0.hauteurs.length === 1 && etat0.desig > 200, JSON.stringify(etat0));

    const cips = PRODUITS.map((x) => x[1]);
    /* ===== 1. Entree : enregistre, revient a la quantite ===== */
    const TXT1 = 'À recompter : 2 boîtes abîmées, voir réserve « haut »';
    const c1 = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().getAt(1).get('int_CIP'));
    const grille0 = await p.evaluate(() => { const v = Ext.getCmp('gridpanelInventaireID').getView(); return [v.getEl().dom.scrollTop, v.getNode(3).getBoundingClientRect().top]; });
    await p.click((await badge(c1)).id);
    await p.waitForTimeout(300);
    const b1 = await bulle();
    const grille1 = await p.evaluate(() => { const v = Ext.getCmp('gridpanelInventaireID').getView(); return [v.getEl().dom.scrollTop, v.getNode(3).getBoundingClientRect().top]; });
    const r1 = await p.evaluate((c) => { const g = Ext.getCmp('gridpanelInventaireID'); return g.getView().getNode(g.getStore().findExact('int_CIP', c)).getBoundingClientRect().bottom; }, c1);
    ok('Clic sur le badge : bulle sous la ligne, curseur dans le champ, titre CIP · désignation, grille non déplacée',
      b1 && b1.focus && b1.dessous && b1.haut >= r1 && b1.haut - r1 < 20 && b1.bas <= 600 && b1.titre.indexOf(c1) >= 0 && JSON.stringify(grille0) === JSON.stringify(grille1), JSON.stringify({ b1, r1, grille0, grille1 }));
    await p.keyboard.type(TXT1);
    const nPosts = posts.length; const t0 = Date.now();
    await p.keyboard.press('Enter');
    const retour1 = await p.waitForFunction((c) => { const pl = Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor');
      return !document.getElementById('inv-bulle-commentaire') && pl.activeRecord && pl.activeRecord.get('int_CIP') === c && document.activeElement === pl.activeEditor.field.inputEl.dom; }, c1, { timeout: 5000 })
      .then(() => Date.now() - t0).catch(() => null);
    await p.waitForTimeout(300);
    const s1 = await saisie(); const bd1 = await badge(c1);
    ok('Entrée : commentaire enregistré, bulle fermée, retour à la quantité de la ligne (chiffre sélectionné) en moins d\'une seconde',
      retour1 !== null && retour1 < 1000 && s1 && s1.col === 'int_NUMBER_AVAILABLE' && s1.focus && s1.sel[0] === 0 && s1.sel[1] === s1.sel[2] && posts.length === nPosts + 1, JSON.stringify({ retour1, s1, posts: posts.length - nPosts }));
    ok('Base = saisie, badge bleu avec le texte au survol', enBase(c1) === TXT1 && bd1.plein && bd1.qtip === TXT1, JSON.stringify({ base: enBase(c1), bd1 }));

    /* ===== 2. Echap : rien n'est enregistre ===== */
    const c2 = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().getAt(4).get('int_CIP'));
    await p.click((await badge(c2)).id); await p.waitForTimeout(250);
    await p.keyboard.type('ne pas garder');
    const n2 = posts.length;
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);
    const s2 = await saisie();
    ok('Échap : bulle fermée, rien d\'enregistré, retour à la quantité de la ligne', !(await bulle()) && posts.length === n2 && enBase(c2) === '<NULL>' && s2 && s2.cip === c2 && s2.focus && s2.col === 'int_NUMBER_AVAILABLE', JSON.stringify({ s2, base: enBase(c2) }));
    /* la saisie reprend normalement : quantite tapee puis Entree, ligne suivante */
    await p.keyboard.press('Control+a'); await p.keyboard.type(String(Number(PRODUITS.find((x) => x[1] === c2)[2]) + 1));
    await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    const s2b = await saisie();
    const q2 = q(`SELECT i.int_NUMBER FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND f.int_CIP = '${c2}'`);
    ok('Après Échap, la saisie de quantité continue (enregistrée, ligne suivante)', Number(q2) === Number(PRODUITS.find((x) => x[1] === c2)[2]) + 1 && s2b && s2b.cip !== c2, JSON.stringify({ q2, s2b }));

    /* ===== 3. long texte (255), puis modification et retrait ===== */
    const c3 = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().getAt(6).get('int_CIP'));
    const LONG = 'Lot abime ' + 'x'.repeat(300);
    await p.click((await badge(c3)).id); await p.waitForTimeout(250);
    await p.evaluate((t) => { const i = document.querySelector('#inv-bulle-commentaire input'); i.value = t; }, LONG);
    await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    ok('Texte long : 255 caractères au plus enregistrés', enBase(c3).length === 255 && LONG.indexOf(enBase(c3)) === 0, enBase(c3).length);
    await p.click((await badge(c3)).id); await p.waitForTimeout(250);
    const b3 = await bulle();
    ok('Réouverture de la bulle : texte existant repris, sélectionné', b3 && b3.valeur === enBase(c3) && b3.focus, JSON.stringify(b3 && b3.valeur.length));
    await p.keyboard.press('Control+a'); await p.keyboard.type('Corrigé : 3 en réserve'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    ok('Modification : nouveau texte en base', enBase(c3) === 'Corrigé : 3 en réserve', enBase(c3));
    await p.click((await badge(c3)).id); await p.waitForTimeout(250);
    await p.keyboard.press('Control+a'); await p.keyboard.press('Delete'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    const bd3 = await badge(c3);
    ok('Champ vidé puis Entrée : commentaire retiré (NULL en base, badge redevenu discret)', enBase(c3) === '<NULL>' && !bd3.plein, JSON.stringify({ base: enBase(c3), bd3 }));

    /* ===== 4. clic ailleurs : ferme sans enregistrer ===== */
    const c4 = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().getAt(8).get('int_CIP'));
    await p.click((await badge(c4)).id); await p.waitForTimeout(250);
    await p.keyboard.type('perdu');
    const n4 = posts.length;
    await p.click('#rechecher input'); await p.waitForTimeout(400);
    ok('Clic ailleurs : bulle fermée sans enregistrer, le clic atteint son champ', !(await bulle()) && posts.length === n4 && enBase(c4) === '<NULL>'
      && await p.evaluate(() => document.activeElement === Ext.getCmp('rechecher').inputEl.dom));

    /* ===== 5. ligne en bas d'ecran : bulle au-dessus, visible ===== */
    const bas = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const v = g.getView(); const vr = v.getEl().dom.getBoundingClientRect();
      const rows = g.getStore().getRange().map((r, i) => ({ i, cip: r.get('int_CIP'), b: v.getNode(i).getBoundingClientRect().bottom })).filter((x) => x.b <= vr.bottom);
      return rows[rows.length - 1]; });
    await p.click((await badge(bas.cip)).id); await p.waitForTimeout(250);
    const b5 = await bulle();
    ok('Ligne en bas d\'écran : bulle entièrement visible (au-dessus si besoin)', b5 && b5.haut >= 0 && b5.bas <= 600 && b5.focus, JSON.stringify({ bas, b5 }));
    await p.keyboard.type('Étiquette prix à refaire'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    /* second emplacement : un commentaire de plus */
    const c6 = cips[12];
    await p.evaluate((c) => { const g = Ext.getCmp('gridpanelInventaireID'); const n = g.getView().getNode(g.getStore().findExact('int_CIP', c)); if (n) { n.scrollIntoView(); } }, c6);
    await p.waitForTimeout(300);
    const bd6 = await badge(c6);
    if (bd6) { await p.click(bd6.id); await p.waitForTimeout(250); await p.keyboard.type('Produit absent du rayon'); await p.keyboard.press('Enter'); await p.waitForTimeout(800); }
    const attendus = commentaires();
    ok('Base : 3 commentaires (2 emplacements)', Object.keys(attendus).length === 3 && attendus[c1] === TXT1 && attendus[bas.cip] === 'Étiquette prix à refaire' && attendus[c6] === 'Produit absent du rayon', JSON.stringify(attendus));

    /* ===== 6. filtre « Lignes commentées » ===== */
    await V.choisir(p, '#str_TYPE', 'Lignes commentées');
    await p.waitForTimeout(400);
    await p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID').getStore().isLoading(), null, { timeout: 15000 }); await p.waitForTimeout(500);
    const filtre = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g.getStore().getRange().map((r) => [r.get('int_CIP'), r.raw.str_COMMENTAIRE]); });
    ok('Filtre « Lignes commentées » : exactement les lignes commentées, texte = base', filtre.length === 3 && filtre.every(([c, t]) => attendus[c] === t), JSON.stringify(filtre));
    /* impression */
    const [rep] = await Promise.all([ctx.waitForEvent('response', { predicate: (r) => /inventaire\/commentaires\/pdf\?/.test(r.url()), timeout: 30000 }).catch(() => null),
      V.cliquer(p, '#btn_print_filtre')]);
    let texte = '';
    if (rep) { const f = path.join(os.tmpdir(), 'zze2e-commentaires.pdf'); fs.writeFileSync(f, await rep.body().catch(async () => (await ctx.request.get(rep.url())).body())); texte = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }); fs.unlinkSync(f); }
    const absents = Object.keys(attendus).filter((c) => { const l = texte.split('\n').find((x) => x.indexOf(c) >= 0); return !l || l.replace(/\s+/g, ' ').indexOf(attendus[c].slice(0, 20)) < 0; });
    const intrus = cips.filter((c) => !attendus[c] && texte.indexOf(c) >= 0);
    ok('Impression du filtre : PDF des commentaires, chaque ligne commentée avec son texte, aucune autre, total = 3',
      rep && rep.status() === 200 && absents.length === 0 && intrus.length === 0 && /COMMENTAIRES D'INVENTAIRE/.test(texte) && /Lignes commentées\s+3/.test(texte.replace(/\n/g, ' ')),
      JSON.stringify({ statut: rep && rep.status(), absents, intrus, extrait: texte.slice(0, 300) }));

    /* ===== 6b. commentaire efface depuis le filtre : la ligne sort aussitot de la liste (contre-verification) ===== */
    await p.click((await badge(c6)).id); await p.waitForTimeout(250);
    await p.keyboard.press('Control+a'); await p.keyboard.press('Delete'); await p.keyboard.press('Enter');
    await p.waitForTimeout(400);
    await p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID').getStore().isLoading(), null, { timeout: 15000 }); await p.waitForTimeout(500);
    delete attendus[c6];
    const filtre2 = await p.evaluate(() => { const st = Ext.getCmp('gridpanelInventaireID').getStore(); return { total: st.getTotalCount(), cips: st.collect('int_CIP') }; });
    ok('Filtre « Lignes commentées » : commentaire effacé, la ligne sort aussitôt de la liste (2 lignes, total 2)', filtre2.total === 2 && filtre2.cips.length === 2 && filtre2.cips.indexOf(c6) < 0
      && enBase(c6) === '<NULL>', JSON.stringify(filtre2));

    /* ===== 7. reouverture : badges gardes (ecran = base) ===== */
    await V.cliquer(p, '#btn_back'); await p.waitForTimeout(800);
    await ouvrirFiche('Ouvrir');
    const apres = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const v = g.getView();
      return g.getStore().getRange().map((r, i) => { const n = v.getNode(i); const bd = n.querySelector('.inv-badge-commentaire-plein'); return [r.get('int_CIP'), bd ? n.querySelector('.inv-cell-commentaire').getAttribute('data-qtip') : null]; }); });
    const ecarts7 = apres.filter(([c, t]) => (attendus[c] || null) !== t);
    ok('Réouverture : badges et textes = base, ligne par ligne', ecarts7.length === 0 && apres.length === 14, JSON.stringify(ecarts7));

    /* ===== 7b. reponse lente : le curseur parti ailleurs n'est pas repris (contre-verification) ===== */
    const c7 = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().getAt(10).get('int_CIP'));
    await ctx.route(/inventaire\/ligne\/commentaire/, async (r) => { await new Promise((ok2) => setTimeout(ok2, 1500)); await r.continue(); });
    await p.click((await badge(c7)).id); await p.waitForTimeout(250);
    await p.keyboard.type('Réponse lente'); await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    await p.click('#rechecher input');
    await p.waitForTimeout(2500);
    await ctx.unroute(/inventaire\/ligne\/commentaire/);
    const lente = await p.evaluate(() => ({ focusRecherche: document.activeElement === Ext.getCmp('rechecher').inputEl.dom,
      edition: !!Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor').activeEditor, bulle: !!document.getElementById('inv-bulle-commentaire') }));
    const bd7 = await badge(c7);
    attendus[c7] = 'Réponse lente';
    ok('Réponse lente après un clic dans la recherche : le curseur reste dans la recherche, aucune saisie rouverte, commentaire enregistré et badge bleu',
      lente.focusRecherche && !lente.edition && !lente.bulle && enBase(c7) === 'Réponse lente' && bd7.plein, JSON.stringify({ lente, base: enBase(c7), bd7 }));

    /* ===== 8. consultation d'un inventaire cloture ===== */
    q(`UPDATE t_inventaire SET str_STATUT = 'is_Closed' WHERE lg_INVENTAIRE_ID = '${ID}'; UPDATE t_inventaire_famille SET str_STATUT = 'is_Closed' WHERE lg_INVENTAIRE_ID = '${ID}';`);
    await V.cliquer(p, '#btn_back'); await p.waitForTimeout(800);
    await ouvrirFiche('Consulter');
    const bdC = await badge(c1);
    await p.click(bdC.id); await p.waitForTimeout(400);
    const vides = await p.evaluate(() => document.querySelectorAll('#gridpanelInventaireID .inv-badge-commentaire:not(.inv-badge-commentaire-plein)').length);
    const refus = await p.evaluate(async (id) => { const r = await fetch('../api/v1/inventaire/ligne/commentaire', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lg_INVENTAIRE_FAMILLE_ID: id, str_COMMENTAIRE: 'interdit' }) }); return [r.status, await r.text()]; },
      q(`SELECT i.lg_INVENTAIRE_FAMILLE_ID FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND f.int_CIP = '${c1}'`));
    ok('Consultation : badge bleu et texte visibles, pas de badge vide, aucune bulle au clic', bdC.plein && bdC.qtip === TXT1 && !(await bulle()) && vides === 0, JSON.stringify({ bdC, vides }));
    ok('Serveur : commentaire refusé sur un inventaire clôturé (409, motif), base inchangée', refus[0] === 409 && /clôtur/i.test(refus[1]) && enBase(c1) === TXT1, JSON.stringify(refus));
    q(`UPDATE t_inventaire SET str_STATUT = 'enable' WHERE lg_INVENTAIRE_ID = '${ID}'; UPDATE t_inventaire_famille SET str_STATUT = 'enable' WHERE lg_INVENTAIRE_ID = '${ID}';`);

    /* ===== bilan ===== */
    const fin = lignes();
    const diff = fin.map((l, i) => [avant[i], l]).filter(([a, f]) => a !== f);
    const bilanOk = diff.every(([a, f]) => { const A = a.split('|'), F = f.split('|'); const cip = A[0];
      if (cip === c2) { return F[1] === String(Number(A[2]) + 1) && F[4] === ''; }
      return A[1] === F[1] && A[2] === F[2] && A[3] === F[3] && F[4] === (attendus[cip] || ''); });
    ok('Bilan : seuls les commentaires ont changé (quantité, stock de départ, date de comptage intacts), plus la quantité saisie après Échap',
      bilanOk && diff.length === 4, JSON.stringify(diff)); /* c1, ligne du bas, c7 (commentaires) et c2 (quantite) ; c6 commente puis efface */
    ok('Bilan : stocks des produits inchangés', stocks() === stocksAvant);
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
