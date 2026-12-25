/* RETOURS DU 14/12 : boutons d'action caches par le defilement des grilles, menu Ajustement.
 *
 * 1. Retours fournisseurs (bouton imprimer) et Emplacement (colonne d'icones a droite) : chaque bouton d'action de la
 *    derniere colonne est entierement visible (boite englobante dans la zone visible de la grille et de sa cellule, a
 *    gauche de la barre de defilement) et cliquable (elementFromPoint au centre = le bouton), en 1280x600 et 1366x768.
 *    En-tete « OPÉRATEUR » (et non « Opearateur »).
 * 2. Ajustement du stock : barre du haut sans defilement horizontal (tout bouton dans la barre, rien dans un menu de
 *    debordement), Excel et CSV dans la barre de pagination juste apres Actualiser, visibles et cliquables (vrai clic :
 *    l'export s'ouvre) ; icones distinctes pour Ajustement rayon / reserve, Suggestion / Inventaire.
 *
 * Parcours par les vrais clics : connexion, volet du menu, menu parent, entree. Aucune donnee ecrite.
 * Lancement : BASE=http://localhost:12090/prestige node src/test/e2e/retours/test-defilement-boutons-1412.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, menuParent, saisir, cliquer } = require('../outils/vues');

const res = [];
function ok(n, c, d) {
  res.push({ n, c: !!c });
  console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(typeof d === 'string' ? d : JSON.stringify(d)).slice(0, 600) + ']' : ''));
}

/* mesure, dans la page, de la visibilite d'un element : boite contenue dans chaque ancetre qui rogne (overflow non
   visible, zone cliente : barre de defilement exclue) et dans la fenetre ; elementFromPoint au centre.
   barre > 0 : barres SUPERPOSEES (Chrome de Windows 11, Firefox) ; elles ne prennent aucune place (clientWidth =
   offsetWidth) mais se dessinent par-dessus le bord du contenu, plus larges au survol : sur un ancetre qui defile,
   la bande de `barre` px au bord droit (et en bas s'il defile en largeur) compte comme recouverte. */
function mesurerDansPage(el, barre) {
  const b = el.getBoundingClientRect();
  const defauts = [];
  if (b.width < 4 || b.height < 4) { defauts.push('taille ' + Math.round(b.width) + 'x' + Math.round(b.height)); }
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const s = getComputedStyle(a);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') { continue; }
    const r = a.getBoundingClientRect();
    const g = r.left + a.clientLeft, h = r.top + a.clientTop;
    let d = g + a.clientWidth, bas = h + a.clientHeight;
    if (barre) {
      const bords = (parseFloat(s.borderLeftWidth) || 0) + (parseFloat(s.borderRightWidth) || 0);
      const bordsH = (parseFloat(s.borderTopWidth) || 0) + (parseFloat(s.borderBottomWidth) || 0);
      if (/auto|scroll/.test(s.overflowY) && a.scrollHeight > a.clientHeight + 1 && a.offsetWidth - a.clientWidth - bords < 1) { d -= barre; }
      if (/auto|scroll/.test(s.overflowX) && a.scrollWidth > a.clientWidth + 1 && a.offsetHeight - a.clientHeight - bordsH < 1) { bas -= barre; }
    }
    if (b.left < g - 0.5 || b.right > d + 0.5 || b.top < h - 0.5 || b.bottom > bas + 0.5) {
      defauts.push('rogne par ' + (a.className || a.tagName).toString().split(' ').slice(0, 2).join('.')
        + ' (bouton ' + Math.round(b.left) + '-' + Math.round(b.right) + ', zone ' + Math.round(g) + '-' + Math.round(d) + ')');
    }
  }
  if (b.right > window.innerWidth + 0.5 || b.bottom > window.innerHeight + 0.5) { defauts.push('hors de la fenetre'); }
  const c = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  if (!(c === el || el.contains(c))) { defauts.push('centre couvert par ' + (c ? (c.className || c.tagName).toString().slice(0, 60) : 'rien')); }
  return defauts;
}

async function verifierIcones(p, nom, requeteGrille, filtre, barre) {
  const r = await p.evaluate(([rq, f, mesure, barre]) => {
    const mesurer = eval('(' + mesure + ')');
    const g = Ext.ComponentQuery.query(rq).filter((x) => x.isVisible(true))[0];
    if (!g) { return { erreur: 'grille absente' }; }
    const lignes = g.getView().getNodes();
    const out = { lignes: lignes.length, icones: 0, defauts: [] };
    /* derniere ligne affichee aussi : la barre horizontale passe sur elle */
    const choisies = lignes.length ? [lignes[0], lignes[lignes.length - 1]] : [];
    for (const n of choisies) {
      n.scrollIntoView({ block: 'nearest' });
    }
    for (const n of choisies) {
      const icones = Array.from(n.querySelectorAll('.x-action-col-icon')).filter((i) => !i.classList.contains('x-hide-display')
        && getComputedStyle(i).visibility !== 'hidden' && (!f || new RegExp(f, 'i').test(i.getAttribute('data-qtip') || '')));
      for (const i of icones) {
        out.icones++;
        n.scrollIntoView({ block: 'nearest' });
        const d = mesurer(i, barre);
        if (d.length) { out.defauts.push((i.getAttribute('data-qtip') || '?').slice(0, 30) + ' : ' + d.join(' ; ')); }
      }
    }
    return out;
  }, [requeteGrille, filtre || '', mesurerDansPage.toString(), barre || 0]);
  ok(nom + ' : bouton(s) entierement visibles et cliquables', r && !r.erreur && r.icones > 0 && r.defauts.length === 0, r);
  return r;
}

(async () => {
  const err = [];
  /* barres de defilement reelles (Chromium sans fenetre les masque par defaut) : classiques (15 px, place reservee),
     puis superposees (OverlayScrollbar : aucune place reservee, dessinees sur le contenu, comme Chrome sous Windows 11
     ou Firefox). Un seul navigateur a la fois. */
  for (const mode of [{ nom: 'barres classiques', args: [], barre: 0 }, { nom: 'barres superposees', args: ['--enable-features=OverlayScrollbar'], barre: 15 }]) {
  const b = await ENV_E2E.lancer(chromium, { ignoreDefaultArgs: ['--hide-scrollbars'], args: mode.args });
  try {
    for (const [w, h] of [[1280, 600], [1366, 768]]) {
      const ctx = await b.newContext({ viewport: { width: w, height: h }, acceptDownloads: true });
      const p = await ctx.newPage();
      const ouvertes = [];
      ctx.on('page', (pop) => { if (pop !== p) { ouvertes.push(pop.url()); pop.close().catch(() => {}); } });
      p.on('pageerror', (e) => err.push(e.message));
      /* exports de l'Ajustement : telechargement (window.location vers l'API) */
      p.on('download', (d) => { ouvertes.push('telechargement ' + d.suggestedFilename()); d.cancel().catch(() => {}); });
      await connexion(p, ENV_E2E.LOGIN, 'e2etest');
      const R = w + 'x' + h + ' ' + mode.nom;
      const largeurBarre = await p.evaluate(() => Ext.getScrollbarSize(true).width);
      console.log('-- ' + R + ' : largeur de barre vue par ExtJS ' + largeurBarre);
      /* Codex 14/12 : le mode de barre est verifie, pas seulement journalise (mesure native du navigateur) */
      const native = await p.evaluate(() => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:100px;height:100px;overflow:scroll';
        document.body.appendChild(d); const w = d.offsetWidth - d.clientWidth; d.remove(); return w; });
      ok(R + ' : mode de barre attendu (mesure native ' + native + ' px)', mode.barre ? native === 0 : native > 0, native);
      /* decision du 14/12 : la reserve de 15 px ne vaut que pour les colonnes de grille ; hors grille (formulaires qui
         defilent, ecran de vente, conteneurs), ExtJS garde la mesure reelle du navigateur */
      ok(R + ' : hors grille, ExtJS garde la mesure reelle de la barre', largeurBarre === native, { extjs: largeurBarre, native });

      /* --- 1. Retour fournisseur --- */
      console.log('-- ' + R + ' : menu GESTION DES COMMANDES > Retour fournisseur');
      await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Retour fournisseur');
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager').filter((x) => x.isVisible(true))[0];
        return g && !g.getStore().isLoading(); }, null, { timeout: 90000 });
      await p.waitForTimeout(1200);
      /* periode saisie a l'ecran (les retours de la copie datent d'octobre a decembre), puis « rechercher » */
      await saisir(p, '#datedebut', '01/10/2026');
      await cliquer(p, 'retourfrsmanager button[text=rechercher]');
      await p.waitForTimeout(500);
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; return !g.getStore().isLoading(); }, null, { timeout: 90000 });
      await p.waitForTimeout(1000);
      ok(R + ' Retour fournisseur : precondition, des retours affiches', await p.evaluate(() => Ext.ComponentQuery.query('retourfrsmanager')[0].getStore().getCount()) > 0);
      /* la souris survole la barre de defilement verticale de la grille (bord droit de la vue) */
      const vue = await p.evaluate(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; const r = g.getView().getEl().dom.getBoundingClientRect();
        return { x: r.right - 5, y: r.top + 40 }; });
      await p.mouse.move(vue.x, vue.y);
      await p.waitForTimeout(300);
      const entete = await p.evaluate(() => Ext.ComponentQuery.query('retourfrsmanager gridcolumn[dataIndex=lg_USER_ID]')[0].textEl.dom.textContent.trim());
      ok(R + ' Retour fournisseur : en-tete OPÉRATEUR', /^op[ée]rateur$/i.test(entete) && /é|É/.test(entete), entete);
      await verifierIcones(p, R + ' Retour fournisseur : imprimer', 'retourfrsmanager', 'Imprimer', mode.barre);
      await verifierIcones(p, R + ' Retour fournisseur : toutes les icones', 'retourfrsmanager', '', mode.barre);

      /* --- 1 bis. Emplacement (zones geographiques) --- */
      const parentEmplacement = await menuParent(p, 'zonegeographiquemanager');
      console.log('-- ' + R + ' : menu ' + parentEmplacement + ' > Emplacement');
      ok(R + ' Emplacement : precondition, entree presente dans le menu', !!parentEmplacement);
      await ouvrirMenu(p, parentEmplacement, 'Emplacement');
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('zonegeographiquemanager').filter((x) => x.isVisible(true))[0];
        return g && !g.getStore().isLoading(); }, null, { timeout: 90000 });
      await p.waitForTimeout(1200);
      ok(R + ' Emplacement : precondition, des emplacements affiches', await p.evaluate(() => Ext.ComponentQuery.query('zonegeographiquemanager')[0].getStore().getCount()) > 0);
      const reserve = await p.evaluate(() => Ext.grid.ColumnLayout.prototype.scrollbarWidth);
      ok(R + ' Emplacement : colonnes de grille arretees avant la barre (' + reserve + ' px reserves)', reserve === (mode.barre || native), reserve);
      ok(R + ' Emplacement : la grille defile en hauteur (barre verticale presente)', await p.evaluate(() => { const v = Ext.ComponentQuery.query('zonegeographiquemanager')[0].getView().getEl().dom;
        return v.scrollHeight > v.clientHeight + 1; }));
      await verifierIcones(p, R + ' Emplacement : colonne d\'icones', 'zonegeographiquemanager', '', mode.barre);

      /* --- 2. Ajustement du stock --- */
      console.log('-- ' + R + ' : menu GESTION DU STOCK > Ajustement du Stock');
      await ouvrirMenu(p, 'GESTION DU STOCK', 'Ajustement du Stock');
      await p.waitForFunction(() => Ext.ComponentQuery.query('ajustementgestion #addBtnRayon').some((x) => x.isVisible(true)), null, { timeout: 60000 });
      await p.waitForTimeout(1500);
      const aj = await p.evaluate(([mesure, barre]) => {
        const mesurer = eval('(' + mesure + ')');
        const e = Ext.ComponentQuery.query('ajustementgestion').filter((x) => x.isVisible(true))[0];
        /* toutes les barres du haut de l'onglet (une ou deux lignes) */
        let horsBarre = [], deborde = [], menuDebordement = false, hauteurs = [];
        e.getDockedItems('toolbar[dock=top]').forEach((barreHaut) => {
          const bd = barreHaut.getEl().dom, br = bd.getBoundingClientRect();
          hauteurs.push(Math.round(br.height));
          horsBarre = horsBarre.concat(barreHaut.items.getRange().filter((i) => !i.isXType('tbseparator') && !i.isXType('tbfill') && i.rendered && !i.hidden)
            .filter((i) => { const r = i.getEl().dom.getBoundingClientRect(); return !i.isVisible(true) || r.right > br.right + 0.5 || r.left < br.left - 0.5 || r.width === 0; })
            .map((i) => i.itemId || i.text || i.xtype));
          deborde = deborde.concat([bd].concat(Array.from(bd.querySelectorAll('*'))).filter((n) => n.scrollWidth > n.clientWidth + 1
            && /auto|scroll|hidden/.test(getComputedStyle(n).overflowX) && n.clientWidth > 50 && !/x-form-text|x-form-field/.test(n.className))
            .map((n) => String(n.className).slice(0, 40) + ' ' + n.scrollWidth + '>' + n.clientWidth));
          menuDebordement = menuDebordement || !!(barreHaut.layout && barreHaut.layout.overflowHandler && barreHaut.layout.overflowHandler.menuTrigger
            && barreHaut.layout.overflowHandler.menuTrigger.isVisible());
        });
        const br = { height: hauteurs.join('+') };
        const g = e.down('gridpanel'), pt = g.down('pagingtoolbar');
        const dans = (id) => { const c = e.down('#' + id); return !!(c && pt && c.up('pagingtoolbar') === pt); };
        const items = pt ? pt.items.getRange() : [];
        const iRefresh = pt ? items.indexOf(pt.down('#refresh')) : -1;
        const iCsv = items.indexOf(e.down('#exportCsv')), iXls = items.indexOf(e.down('#exportExcel'));
        const apres = (i) => i > iRefresh && items.slice(iRefresh + 1, i).every((x) => x.isXType('tbseparator') || x === e.down('#exportCsv') || x === e.down('#exportExcel'));
        const vis = {};
        ['exportCsv', 'exportExcel', 'addBtnRayon', 'addBtnReserve', 'creerSuggestion', 'creerInventaire', 'imprimer', 'rechercher'].forEach((id) => {
          const c = e.down('#' + id); vis[id] = c && c.isVisible(true) ? mesurer(c.btnEl ? c.btnEl.dom : c.getEl().dom, barre) : ['absent'];
        });
        const icone = (id) => { const c = e.down('#' + id); const i = c && c.btnIconEl ? c.btnIconEl.dom : null;
          return { cls: c ? (c.iconCls || '') : '', img: i ? getComputedStyle(i).backgroundImage.slice(0, 120) + '|' + getComputedStyle(i).backgroundPosition : '' }; };
        const ic = ['addBtnRayon', 'addBtnReserve', 'creerSuggestion', 'creerInventaire'].map(icone);
        return { horsBarre, deborde, menuDebordement, pageScroll: document.documentElement.scrollWidth > window.innerWidth + 1,
          lignesBarre: br.height, dansPagination: dans('exportCsv') && dans('exportExcel'), apresActualiser: iRefresh >= 0 && apres(iCsv) && apres(iXls),
          vis, icones: ic };
      }, [mesurerDansPage.toString(), mode.barre]);
      ok(R + ' Ajustement : barre du haut sans defilement horizontal ni bouton cache', aj.horsBarre.length === 0 && aj.deborde.length === 0 && !aj.menuDebordement && !aj.pageScroll,
        { horsBarre: aj.horsBarre, deborde: aj.deborde, menu: aj.menuDebordement, page: aj.pageScroll, hauteur: aj.lignesBarre });
      ok(R + ' Ajustement : Excel et CSV dans la pagination, juste apres Actualiser', aj.dansPagination && aj.apresActualiser,
        { dans: aj.dansPagination, apres: aj.apresActualiser });
      const visKo = Object.keys(aj.vis).filter((k) => aj.vis[k].length);
      ok(R + ' Ajustement : boutons (Excel, CSV, rayon, reserve, suggestion, inventaire...) visibles et cliquables', visKo.length === 0,
        visKo.map((k) => k + ' : ' + aj.vis[k].join(' ; ')));
      const signatures = aj.icones.map((x) => x.cls + '#' + x.img);
      ok(R + ' Ajustement : icones rayon / reserve / suggestion / inventaire distinctes', new Set(signatures).size === 4 && aj.icones.every((x) => x.cls),
        aj.icones.map((x) => x.cls));
      /* vrai clic sur CSV puis Excel : l'export s'ouvre */
      for (const id of ['exportCsv', 'exportExcel']) {
        const avant = ouvertes.length;
        const cid = await p.evaluate((i) => { const c = Ext.ComponentQuery.query('ajustementgestion #' + i).filter((x) => x.isVisible(true))[0]; return c ? c.getId() : null; }, id);
        if (cid) { await p.click('#' + cid).catch((e) => err.push(id + ' : ' + e.message.split('\n')[0])); }
        const t0 = Date.now();
        while (ouvertes.length === avant && Date.now() - t0 < 8000) { await p.waitForTimeout(200); }
        ok(R + ' Ajustement : clic ' + id + ' ouvre l\'export', ouvertes.length > avant, ouvertes.slice(avant).join(' '));
      }
      await ctx.close();
    }
  } catch (e) {
    ok(mode.nom + ' : parcours sans erreur', false, e.message.split('\n').slice(0, 3).join(' '));
  } finally {
    await b.close();
  }
  }
  ok('Aucune erreur JavaScript', err.length === 0, err.slice(0, 5));
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' echec(s)' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
