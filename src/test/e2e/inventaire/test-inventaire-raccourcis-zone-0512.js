/* RETOUR DU 05/12 : TRAVAUX D'INVENTAIRE, SAISIE D'UN INVENTAIRE (FICHE « EDITER »).
 *
 * Demande :
 *  - F3 ouvre la liste des emplacements (zone geographique) ;
 *  - au clic, la valeur choisie dans la liste n'etait pas toujours prise : il fallait recliquer ;
 *  - F4 lance « Imprimer liste des écarts » ;
 *  - les raccourcis sont affiches, pour qu'on les connaisse.
 * Choix de l'utilisateur (05/12) : les anciens raccourcis sont deplaces : « Recherche article » passe de F3 a F2,
 * « Check emplacement » de F4 a F6.
 *
 * Jeu d'essai : un inventaire en cours (E2E-IRZ, type emplacement) de 9 lignes reparties sur 3 emplacements (3 par
 * emplacement), toutes comptees (la grille montre par defaut les lignes comptees), compte = stock machine sauf 2 ecarts. Controles :
 *  - etiquettes : « (F3) » dans le champ emplacement, « (F2) » dans la recherche, F4 sur « Imprimer liste des écarts »,
 *    F6 sur « Check emplacement » (plus « (F4) ») ; boutons entiers a 1280x600 et 1366x768 ;
 *  - F3 (curseur dans la grille ou dans la recherche) : liste des emplacements ouverte, curseur dans le champ, liste = API ;
 *  - choix au clavier (fleche bas, Entree) puis a la souris, d'un seul clic, dans trois cas : liste ouverte par F3,
 *    liste filtree par la frappe (la ligne proposee est deja surlignee), liste rouverte sur un autre emplacement.
 *    Chaque fois : valeur du champ = emplacement clique, une seule relecture de la grille, lignes de la grille = base ;
 *  - F4 : meme impression qu'un clic sur le bouton, avec l'emplacement choisi (rapprochement des liens) ;
 *    F4 n'ouvre plus « Check emplacement » ; F6 l'ouvre ; F2 place le curseur dans la recherche ;
 *  - apres « Retour » : F2, F3, F4, F6 ne font rien (aucune fenetre, aucune impression, aucune erreur) ;
 *  - saisie des comptes inchangee : Entree enregistre (base) et passe a la ligne suivante, fleche haut remonte ; un clic
 *    dans le champ emplacement pendant une saisie garde le curseur et n'enregistre rien ;
 *  - bilans : rien n'est modifie par les raccourcis, listes et impressions ; la saisie ne change que ses 2 lignes.
 *
 * Retour du 12/12 (point 1a) : F3 n'ouvre plus la liste ; il place le curseur dans le champ emplacement avec tout son
 * texte selectionne, pour saisir directement. La liste s'ouvre par la frappe ou par la fleche bas (attentes mises a
 * jour en consequence ; le reste du test est inchange).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const ID = 'E2E-IRZ';
/* trois emplacements a libelles distincts des leurs 3 premieres lettres, chacun avec 3 produits stockes en emplacement 1 */
const ZONES = (() => {
  const l = q(`SELECT z.lg_ZONE_GEO_ID, z.str_LIBELLEE FROM t_zone_geographique z
    WHERE z.str_LIBELLEE REGEXP '^[A-Za-z]{3}' AND (SELECT COUNT(*) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
      WHERE f.lg_ZONE_GEO_ID = z.lg_ZONE_GEO_ID AND f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7,}$' AND s.int_NUMBER_AVAILABLE BETWEEN 5 AND 300) >= 3
    ORDER BY z.str_LIBELLEE`).split('\n').filter(Boolean).map((x) => x.split('\t'));
  const pris = [];
  for (const z of l) { const p3 = z[1].slice(0, 3).toUpperCase(); if (!pris.some((y) => y[1].slice(0, 3).toUpperCase() === p3)) { pris.push(z); } if (pris.length === 3) { break; } }
  return pris;
})();
const PRODUITS = ZONES.flatMap((z) => q(`SELECT f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID, '${z[0]}'
  FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
  WHERE f.lg_ZONE_GEO_ID = '${z[0]}' AND f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7,}$' AND s.int_NUMBER_AVAILABLE BETWEEN 5 AND 300
  ORDER BY f.int_CIP LIMIT 3`).split('\n').filter(Boolean).map((x) => x.split('\t')));
const ECARTS = [0, -2, 0, 0, 0, 3, 0, 0, 0];
const nettoyer = () => q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}';`);
const traces = () => q(`SELECT MD5(CONCAT(
  (SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, ':', int_NUMBER_AVAILABLE, ':', int_NUMBER) ORDER BY 1), '') FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID IN ('${PRODUITS.map((x) => x[3]).join("','")}')),
  (SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER, ':', int_NUMBER_INIT, ':', bool_INVENTAIRE, ':', IFNULL(dt_UPDATED, '')) ORDER BY 1), '') FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}')))`);
/* lignes attendues pour un emplacement, lues en base */
const cipsBase = (zone) => q(`SELECT f.int_CIP FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID
  WHERE i.lg_INVENTAIRE_ID = '${ID}' AND i.bool_INVENTAIRE = 1 AND f.lg_ZONE_GEO_ID = '${zone}' ORDER BY f.int_CIP`).split('\n').filter(Boolean).join(',');

(async () => {
  let b = null;
  const err = [];
  try {
    ok('Jeu d\'essai : 3 emplacements de libellés distincts, 3 produits chacun', ZONES.length === 3 && PRODUITS.length === 9, JSON.stringify(ZONES.map((z) => z[1])));
    nettoyer();
    q(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)
      SELECT '${ID}', 'E2E raccourcis zone', 'E2E raccourcis zone', 'emplacement', 'enable', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
      + PRODUITS.map((x, i) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
      VALUES ('${ID}', '${x[0]}', ${Number(x[2]) + ECARTS[i]}, ${x[2]}, 'enable', NOW(), NOW(), 1, '', '${x[3]}');`).join(''));
    const avant = traces();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    /* relectures de la grille et impressions demandees par l'ecran */
    const lectures = [], impressions = [];
    ctx.on('request', (r) => { const u = r.url(); if (/api\/v1\/inventaire\/detail\?/.test(u)) { lectures.push(u); } if (/ws_generate_pdf\.jsp\?|editions\/inventaire\?|inventaire\/ecarts\/pdf\?/.test(u)) { impressions.push(u); } });
    ctx.on('page', (pg) => { pg.close().catch(() => {}); });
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

    /* ----- etiquettes, a deux tailles d'ecran ----- */
    for (const [l, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(800);
      const e = await p.evaluate(() => {
        const bouton = (id) => { const c = Ext.getCmp(id); if (!c || !c.rendered) { return null; } const r = c.getEl().dom.getBoundingClientRect(); const tb = c.ownerCt.getEl().dom.getBoundingClientRect();
          return { visible: c.isVisible(true), entier: r.left >= tb.left - 1 && r.right <= tb.right + 1 && r.right <= window.innerWidth && r.width > 0, texte: c.getEl().dom.textContent.trim(), raccourci: c.btnInnerEl.dom.getAttribute('data-raccourci') }; };
        const champ = (id) => { const c = Ext.getCmp(id); return c ? c.emptyText : null; };
        return { zone: champ('lg_ZONE_GEO_ID'), recherche: champ('rechecher'), ecart: bouton('btn_print_ecart'), check: bouton('btn_check_emplacement') };
      });
      ok(`${l}×${h} : « (F3) » dans le champ emplacement, « (F2) » dans la recherche`, /\(F3\)/.test(e.zone) && /\(F2\)/.test(e.recherche), JSON.stringify([e.zone, e.recherche]));
      ok(`${l}×${h} : « Imprimer liste des écarts » porte F4, entier et visible`, e.ecart && e.ecart.visible && e.ecart.entier && e.ecart.raccourci === 'F4', JSON.stringify(e.ecart));
      ok(`${l}×${h} : « Check emplacement » porte F6 (plus « (F4) »), entier et visible`, e.check && e.check.visible && e.check.entier && e.check.raccourci === 'F6' && !/F4/.test(e.check.texte), JSON.stringify(e.check));
    }

    const etat = () => p.evaluate(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); const g = Ext.getCmp('gridpanelInventaireID');
      const pk = c.getPicker && c.isExpanded ? c.getPicker() : null;
      return { valeur: c.getValue(), affiche: c.getRawValue(), ouverte: !!c.isExpanded, focus: document.activeElement === c.inputEl.dom,
        liste: pk ? pk.getStore().collect('lg_ZONE_GEO_ID') : [], chargement: g.getStore().isLoading(),
        cips: g.getStore().collect('int_CIP').slice().sort().join(','), total: g.getStore().getTotalCount() }; });
    const attendreGrille = () => p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return !g.getStore().isLoading(); }, null, { timeout: 30000 }).then(() => p.waitForTimeout(400));
    const fermerListe = async () => { await p.evaluate(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); if (c.isExpanded) { c.collapse(); } }); };
    /* clic sur une ligne de la liste ouverte */
    /* clic sur la ligne visible de la liste, reperee par son libelle (comme a l'oeil) */
    const cliquerZone = async (zone, tenu) => {
      const libelle = ZONES.find((x) => x[0] === zone)[1];
      const ligne = p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: libelle }).first();
      try { await ligne.click({ delay: tenu || 0, timeout: 5000 }); return true; } catch (x) { return false; }
    };
    const liste = q(`SELECT DISTINCT f.lg_ZONE_GEO_ID FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' ORDER BY 1`).split('\n').filter(Boolean);

    /* ----- F3 depuis la grille ----- */
    await p.setViewportSize({ width: 1366, height: 768 }); await p.waitForTimeout(500);
    await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); g.getView().focus(); });
    await p.keyboard.press('F3');
    await p.waitForTimeout(600);
    const e0 = await etat();
    const sel0 = await p.evaluate(() => { const d = Ext.getCmp('lg_ZONE_GEO_ID').inputEl.dom; return [d.selectionStart, d.selectionEnd, d.value.length]; });
    ok('F3 (curseur dans la grille) : curseur dans le champ emplacement, tout son texte sélectionné, liste fermée (retour du 12/12)', e0.focus && !e0.ouverte && sel0[0] === 0 && sel0[1] === sel0[2],
      JSON.stringify({ ouverte: e0.ouverte, focus: e0.focus, sel: sel0 }));
    /* la fleche bas ouvre la liste complete */
    await p.keyboard.press('ArrowDown');
    await p.waitForFunction(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); return c.isExpanded && !c.getStore().isLoading(); }, null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(500);
    const e1 = await etat();
    const zonesListe = e1.liste.filter((z) => z && z !== '%%' && z !== '0').sort();
    ok('F3 puis flèche bas : liste des emplacements ouverte, curseur dans le champ emplacement', e1.ouverte && e1.focus, JSON.stringify({ ouverte: e1.ouverte, focus: e1.focus }));
    ok('Flèche bas : liste = emplacements de l\'inventaire en base (plus « Tous »)', zonesListe.join(',') === liste.join(','), JSON.stringify({ ecran: zonesListe, base: liste }));
    const recherche = await p.evaluate(() => document.activeElement === Ext.getCmp('rechecher').inputEl.dom);
    ok('F3 ne place plus le curseur dans la recherche', !recherche);

    /* ----- choix au clavier ----- */
    const ordre = await p.evaluate(() => Ext.getCmp('lg_ZONE_GEO_ID').getPicker().getStore().collect('lg_ZONE_GEO_ID'));
    let n0 = lectures.length;
    await p.keyboard.press('ArrowDown'); await p.waitForTimeout(150);
    const surligne = await p.evaluate(() => { const pk = Ext.getCmp('lg_ZONE_GEO_ID').getPicker(); const r = pk.highlightedItem ? pk.getRecord(pk.highlightedItem) : null; return r ? r.get('lg_ZONE_GEO_ID') : null; });
    await p.keyboard.press('Enter');
    await attendreGrille();
    const e2 = await etat();
    ok('Clavier (flèche bas, Entrée) : valeur du champ = ligne surlignée, une seule relecture de la grille, grille = base', surligne && e2.valeur === surligne && lectures.length - n0 === 1
      && (surligne === '%%' || e2.cips === cipsBase(surligne)), JSON.stringify({ surligne, valeur: e2.valeur, relectures: lectures.length - n0, ecran: e2.cips, ordre }));

    const saisie = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const pl = g.getPlugin('inventaireEditor'); const pos = pl.editing && pl.context;
      return { ouverte: !!pl.editing, ligne: pos ? pos.rowIdx : null, colonne: pos ? pos.column.dataIndex : null }; });
    ok("Comme avant : après le choix d'un emplacement, la saisie du stock compté de la 1re ligne s'ouvre", saisie.ouverte && saisie.ligne === 0, JSON.stringify(saisie));

    /* ----- souris : cinq cas, chacun apres une saisie de ligne ouverte par le choix precedent ----- */
    /* 1. liste ouverte par F3 puis fleche bas, clic sur le premier emplacement */
    await fermerListe();
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    await p.keyboard.press('F3');
    await p.waitForTimeout(300);
    await p.keyboard.press('ArrowDown');
    await p.waitForFunction(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); return c.isExpanded && !c.getStore().isLoading(); }, null, { timeout: 8000 }).catch(() => {});
    await p.waitForTimeout(400);
    /* 2. frappe des 3 premieres lettres : la ligne proposee est deja surlignee */
    /* 3. liste rouverte (bouton de la liste) sur un autre emplacement */
    /* 4. et 5. frappe rapide : 2 lettres, liste affichee, 3e lettre puis clic aussitot (la liste relance sa recherche
       une demi-seconde apres la derniere lettre, donc apres le clic) ; en 5, bouton de la souris tenu 600 ms */
    for (let k = 0; k < 5; k++) {
      const zi = [2, 1, 0, 2, 1][k];
      const zone = ZONES[zi][0];
      if (k === 1) {
        await fermerListe();
        await p.click('#lg_ZONE_GEO_ID-inputEl'); await p.waitForTimeout(300); await p.keyboard.press('Control+A');
        await p.keyboard.type(ZONES[1][1].slice(0, 3), { delay: 150 });
        await p.waitForFunction(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); return c.isExpanded && !c.getStore().isLoading(); }, null, { timeout: 8000 }).catch(() => {});
        await p.waitForTimeout(700);
      }
      if (k === 2) {
        await fermerListe();
        await p.click('#' + (await p.evaluate(() => Ext.getCmp('lg_ZONE_GEO_ID').triggerEl.first().id)));
        await p.waitForFunction(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); return c.isExpanded && !c.getStore().isLoading(); }, null, { timeout: 8000 }).catch(() => {});
        await p.waitForTimeout(400);
      }
      if (k >= 3) {
        await fermerListe();
        await p.click('#lg_ZONE_GEO_ID-inputEl'); await p.waitForTimeout(300); await p.keyboard.press('Control+A');
        await p.keyboard.type(ZONES[zi][1].slice(0, 2), { delay: 150 });
        await p.waitForFunction(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); return c.isExpanded && !c.getStore().isLoading(); }, null, { timeout: 8000 }).catch(() => {});
        await p.waitForTimeout(900);
        await p.keyboard.type(ZONES[zi][1].slice(2, 3));
      }
      const nom = ['liste ouverte par F3 puis flèche bas', 'liste filtrée par la frappe (« ' + ZONES[1][1].slice(0, 3) + ' », ligne déjà surlignée)', 'liste rouverte, autre emplacement',
        'clic aussitôt après la 3e lettre', 'clic aussitôt après la 3e lettre, bouton tenu 600 ms'][k];
      const pre = await p.evaluate(() => { const pk = Ext.getCmp('lg_ZONE_GEO_ID').getPicker(); const s = pk.getSelectionModel().getSelection(); return s.length ? s[0].get('lg_ZONE_GEO_ID') : null; });
      n0 = lectures.length;
      const clique = await cliquerZone(zone, k === 4 ? 600 : 0);
      await p.waitForTimeout(k >= 3 ? 1500 : 300);
      await attendreGrille();
      const e = await etat();
      const derniere = lectures[lectures.length - 1] || '';
      const libelle = ZONES.find((x) => x[0] === zone)[1];
      ok(`Souris, ${nom} : un seul clic prend l'emplacement (champ et libellé affiché, liste fermée, une relecture de la grille filtrée sur lui, grille = base)`, clique && e.valeur === zone && e.affiche === libelle && !e.ouverte
        && lectures.length - n0 === 1 && derniere.indexOf('lg_ZONE_GEO_ID=' + encodeURIComponent(zone)) >= 0 && e.cips === cipsBase(zone),
        JSON.stringify({ zone, dejaSelectionnee: pre, valeur: e.valeur, affiche: e.affiche, ouverte: e.ouverte, relectures: lectures.length - n0, ecran: e.cips, base: cipsBase(zone) }));
    }

    /* ----- F4 = clic sur « Imprimer liste des écarts », avec l'emplacement choisi ----- */
    await fermerListe();
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    let i0 = impressions.length;
    await p.keyboard.press('F4');
    await p.waitForTimeout(2500);
    const parF4 = impressions.slice(i0);
    const fenetreCheck = await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && /Check emplacement/.test(w.title || '')).length);
    i0 = impressions.length;
    await V.cliquer(p, '#btn_print_ecart');
    await p.waitForTimeout(2500);
    const parClic = impressions.slice(i0);
    /* rapprochement : emplacement du lien d'impression = emplacement de la derniere relecture de la grille */
    const param = (u, n) => { const m = new RegExp('[?&]' + n + '=([^&]*)').exec(u || ''); return m ? decodeURIComponent(m[1]) : null; };
    const zoneGrille = param(lectures[lectures.length - 1], 'lg_ZONE_GEO_ID');
    ok('F4 : une impression des écarts, même lien qu\'un clic sur le bouton ; emplacement imprimé = emplacement de la grille', parF4.length === 1 && parClic.length === 1 && parF4[0] === parClic[0]
      && /inventaire\/ecarts\/pdf\?|str_NAME_FILE=ecart/.test(parF4[0]) && !!zoneGrille && param(parF4[0], 'P_ZONE_ID') === zoneGrille, JSON.stringify({ parF4, parClic, zoneGrille }));
    ok('F4 n\'ouvre plus « Check emplacement »', fenetreCheck === 0, fenetreCheck);

    /* ----- texte tape sans rien choisir dans la liste : la grille ne change pas, l'impression la suit ----- */
    await p.click('#lg_ZONE_GEO_ID-inputEl'); await p.waitForTimeout(300); await p.keyboard.press('Control+A');
    await p.keyboard.type('ZZQ', { delay: 150 });
    await p.waitForTimeout(1200);
    await p.keyboard.press('Escape');
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    await p.waitForTimeout(400);
    i0 = impressions.length;
    const nLect = lectures.length;
    await p.keyboard.press('F4');
    await p.waitForTimeout(2500);
    const parTexte = impressions.slice(i0);
    ok('Texte tapé sans choisir (« ZZQ ») : grille inchangée, l\'impression garde l\'emplacement de la grille', lectures.length === nLect && parTexte.length === 1
      && param(parTexte[0], 'P_ZONE_ID') === zoneGrille, JSON.stringify({ parTexte, zoneGrille, relectures: lectures.length - nLect }));

    /* ----- F6 : Check emplacement ; F2 : recherche ----- */
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    await p.keyboard.press('F6');
    await p.waitForTimeout(1500);
    const check = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /Check emplacement/.test(x.title || '')); const n = w.length; w.forEach((x) => x.close()); return n; });
    ok('F6 ouvre « Check emplacement »', check === 1, check);
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    await p.keyboard.press('F2');
    await p.waitForTimeout(400);
    const f2 = await p.evaluate(() => ({ focus: document.activeElement === Ext.getCmp('rechecher').inputEl.dom, ouverte: Ext.getCmp('lg_ZONE_GEO_ID').isExpanded }));
    ok('F2 place le curseur dans « Recherche article »', f2.focus && !f2.ouverte, JSON.stringify(f2));
    /* F3 depuis la recherche */
    await p.keyboard.press('F3');
    await p.waitForTimeout(800);
    const f3r = await etat();
    ok('F3 depuis la recherche : curseur dans le champ emplacement, liste fermée (retour du 12/12)', !f3r.ouverte && f3r.focus, JSON.stringify({ ouverte: f3r.ouverte, focus: f3r.focus }));
    await fermerListe();
    ok('Bilan avant la saisie : aucune ligne d\'inventaire ni aucun stock modifiés par les raccourcis, les listes et les impressions', traces() === avant);

    /* ----- saisie des comptes inchangee : Entree enregistre et passe a la ligne suivante ; cliquer ailleurs n'enregistre rien ----- */
    const ligneBase = (cip) => q(`SELECT i.int_NUMBER, i.int_NUMBER_INIT FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}' AND f.int_CIP = '${cip}'`).split('\t').map(Number);
    const enSaisie = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const pl = g.getPlugin('inventaireEditor');
      return { ouverte: !!pl.editing, ligne: pl.editing && pl.context ? pl.context.rowIdx : null, cips: g.getStore().collect('int_CIP') }; });
    await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); g.getPlugin('inventaireEditor').startEdit(0, Me.getStockRayonColIndex(g)); });
    await p.waitForTimeout(500);
    const cipsGrille = (await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().getRange().map((r) => r.get('int_CIP'))));
    const comptes = [];
    for (let r = 0; r < 2; r++) {
      const [, init] = ligneBase(cipsGrille[r]);
      const compte = init + (r === 0 ? 4 : 11);
      await p.keyboard.type(String(compte), { delay: 80 });
      await p.keyboard.press('Enter');
      await p.waitForTimeout(1500);
      comptes.push([cipsGrille[r], compte]);
      const s1 = await enSaisie();
      const [n] = ligneBase(cipsGrille[r]);
      ok(`Saisie au clavier, ligne ${r + 1} : compte ${compte} enregistré en base, saisie passée à la ligne ${r + 2}`, n === compte && s1.ouverte && s1.ligne === r + 1, JSON.stringify({ base: n, compte, ligne: s1.ligne }));
    }
    await p.keyboard.press('ArrowUp'); await p.waitForTimeout(500);
    const s2 = await enSaisie();
    ok('Flèche haut : la saisie remonte à la ligne 2', s2.ouverte && s2.ligne === 1, JSON.stringify({ ouverte: s2.ouverte, ligne: s2.ligne }));
    await p.keyboard.type('999', { delay: 80 });
    await p.click('#lg_ZONE_GEO_ID-inputEl');
    await p.waitForTimeout(700);
    const s3 = await p.evaluate(() => ({ focus: document.activeElement === Ext.getCmp('lg_ZONE_GEO_ID').inputEl.dom, saisie: !!Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor').editing }));
    const [n2] = ligneBase(cipsGrille[1]);
    ok('Clic dans le champ emplacement pendant une saisie : le curseur y reste (un seul clic), le chiffre tapé sans Entrée n\'est pas enregistré', s3.focus && !s3.saisie && n2 === comptes[1][1], JSON.stringify({ s3, base: n2 }));
    await fermerListe();
    const apresSaisie = traces();
    const autres = q(`SELECT COUNT(*) FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID = '${ID}'
      AND f.int_CIP NOT IN ('${comptes.map((c) => c[0]).join("','")}') AND i.int_NUMBER = i.int_NUMBER_INIT + CASE f.lg_FAMILLE_ID ${PRODUITS.map((x, i) => `WHEN '${x[0]}' THEN ${ECARTS[i]}`).join(' ')} END`);
    ok('Bilan de la saisie : seules les 2 lignes saisies changent (compte = saisi, stock machine inchangé), les 7 autres intactes', Number(autres) === 7
      && comptes.every(([c, v]) => { const [n, i] = ligneBase(c); return n === v && i === Number(PRODUITS.find((x) => x[1] === c)[2]); }), JSON.stringify({ autres, comptes }));

    /* ----- apres « Retour » : les touches ne font plus rien ----- */
    await V.cliquer(p, '#btn_back');
    await p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID') || !Ext.getCmp('gridpanelInventaireID').isVisible(true), null, { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(800);
    i0 = impressions.length;
    const errAvant = err.length;
    for (const t of ['F2', 'F3', 'F4', 'F6']) { await p.keyboard.press(t); await p.waitForTimeout(400); }
    const apres = await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && /Check emplacement/.test(w.title || '')).length);
    ok('Après « Retour » : F2, F3, F4, F6 sans effet (aucune fenêtre, aucune impression, aucune erreur)', apres === 0 && impressions.length === i0 && err.length === errAvant, JSON.stringify({ apres, impressions: impressions.length - i0, err: err.slice(errAvant) }));

    /* ----- fiche rouverte : un F4 = une seule impression (les touches ne s'empilent pas d'une ouverture a l'autre) ----- */
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('inventaire')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_INVENTAIRE_ID', id) >= 0; }, ID, { timeout: 60000 });
    const edit2 = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('inventaire')[0];
      const col = g.headerCt.getGridColumns().find((c) => Array.isArray(c.items) && c.items.some((x) => x.handler === g.onEditClick));
      const n = g.getView().getNode(g.getStore().findExact('lg_INVENTAIRE_ID', id)); const td = n && col && n.querySelector('.x-grid-cell-' + col.getId());
      const i = td && (td.querySelector('.x-action-col-icon') || td.querySelector('img')); if (!i) { return null; } i.id = 'e2e-edit-inv2'; return '#' + i.id; }, ID);
    await p.click(edit2);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    i0 = impressions.length;
    await p.keyboard.press('F4');
    await p.waitForTimeout(2500);
    ok('Fiche rouverte : un appui sur F4 = une seule impression', impressions.length - i0 === 1, impressions.length - i0);
    await V.cliquer(p, '#btn_back');
    await p.waitForTimeout(800);

    ok('Bilan final : rien d\'autre n\'a changé après la saisie (retour, réouverture, F4)', traces() === apresSaisie);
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
