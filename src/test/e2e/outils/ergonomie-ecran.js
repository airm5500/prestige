/* ERGONOMIE DE L'ECRAN COMPLET (regle du projet, plan du 15/12) : l'ecran joue comme l'utilisateur a 1280 x 600,
 * 1366 x 768 et 1920 x 1080 :
 *  - aucune zone ecrasee, coupee ou recouverte (outils/zones-visibles.js) ;
 *  - molette sur la grille : la derniere ligne de la page devient visible, entiere, dans la grille et dans l'ecran ;
 *  - pagination : « page suivante » puis « page precedente » cliques a la souris (s'il y a plus d'une page) ;
 *  - boutons du bas (barres d'outils du bas, barre de pagination comprise) visibles, dans l'ecran et non recouverts :
 *    c'est eux qui recoivent le clic (elementFromPoint au centre).
 *
 *   const E = require('../outils/ergonomie-ecran');
 *   await E.controler(p, ok, { racine: '#reservemanagerID', grille: '#reservemanagerID #ongletListe', libelle: 'Liste réserve' });
 *
 * Options : racine (ComponentQuery de l'ecran ou de la fenetre), grille (ComponentQuery, facultative : sinon la plus
 * grande grille visible de l'ecran), boutons (ComponentQuery supplementaires a controler), boutonsRequis (l'ecran doit
 * avoir des boutons en bas), libelle, tailles,
 * zones (options de zones-visibles.controler, ou false pour ne pas les controler).
 * Un bouton hors de l'ecran est d'abord amene par defilement (comme l'utilisateur) : il n'est en defaut que s'il reste
 * hors d'atteinte. ERGO_CAPTURES=<dossier> : une capture par ecran et par taille.
 * connus : defauts preexistants d'un ecran dont la disposition n'est pas touchee (expression, tailles, raison) :
 * lignes « CONNU » dans le journal, sans echec ; tout autre defaut echoue.
 * La taille d'avant est remise a la fin.
 */
const Z = require('./zones-visibles');

const TAILLES = [[1280, 600], [1366, 768], [1920, 1080]];

const etat = (p, o) => p.evaluate((o) => {
  const vis = (c) => c && c.rendered && c.el && c.isVisible(true);
  const ecran = Ext.ComponentQuery.query(o.racine).find(vis);
  if (!ecran) { return { absent: true }; }
  let g = o.grille ? Ext.ComponentQuery.query(o.grille).find(vis) : null;
  if (!o.grille) {
    const gs = (ecran.isXType('gridpanel') ? [ecran] : []).concat(ecran.query('gridpanel')).filter(vis);
    g = gs.sort((a, b) => b.getHeight() * b.getWidth() - a.getHeight() * a.getWidth())[0] || null;
  }
  const dedans = (r) => r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 0.5 && r.bottom <= innerHeight + 0.5;
  const cible = (c) => {
    const el = c.getEl().dom;
    /* hors de l'ecran : l'utilisateur fait defiler la page ou le panneau qui le contient */
    if (!dedans(el.getBoundingClientRect())) { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const t = dedans(r) ? document.elementFromPoint(cx, cy) : null;
    return { nom: c.getText ? (c.getText() || c.itemId || c.tooltip || c.getId()) : c.getId(), visible: dedans(r), atteint: !!t && el.contains(t),
      actif: !c.isDisabled(), x: cx, y: cy, par: t && !el.contains(t) ? (t.id || t.className || t.tagName) : '' };
  };
  const r = { grille: null, boutons: [], pt: null };
  if (g) {
    /* seule une ligne d'explication repliee (rowbody, sans hauteur) est ecartee : une vraie ligne invisible reste comptee
       (contre-verification de Codex) */
    const vue = g.getView(), corps = vue.getEl().dom.getBoundingClientRect(),
      noeuds = vue.getNodes().filter((n) => !(/x-grid-rowbody-tr/.test(n.className) && n.getBoundingClientRect().height === 0));
    const der = noeuds.length ? noeuds[noeuds.length - 1].getBoundingClientRect() : null;
    r.grille = { id: g.getId(), lignes: noeuds.length, x: corps.left + corps.width / 2, y: corps.top + Math.min(corps.height / 2, 40),
      vue: { h: Math.round(corps.height) }, scroll: vue.getEl().dom.scrollTop,
      derniereVisible: !der || (der.top >= corps.top - 0.5 && der.bottom <= corps.bottom + 0.5 && der.bottom <= innerHeight + 0.5) };
    const pt = g.down('pagingtoolbar') || ecran.down('pagingtoolbar');
    if (pt && vis(pt)) {
      const d = pt.getPageData ? pt.getPageData() : {};
      r.pt = { page: d.currentPage, pages: d.pageCount, total: d.total, suivant: cible(pt.down('#next')), precedent: cible(pt.down('#prev')),
        /* modele sans identifiant (getId() vide) : la ligne se reconnait a ses donnees */
        premier: noeuds.length && g.getStore().getAt(0) ? String(g.getStore().getAt(0).getId() || JSON.stringify(g.getStore().getAt(0).data)) : null };
    }
  }
  const bas = ecran.query('toolbar[dock=bottom] button').concat(ecran.isXType('window') ? ecran.query('button') : [])
    .concat((o.boutons || []).flatMap((q) => Ext.ComponentQuery.query(q)));
  const vus = new Set();
  bas.filter(vis).forEach((b) => { if (!vus.has(b) && !b.up('pagingtoolbar')) { vus.add(b); r.boutons.push(cible(b)); } });
  return r;
}, { racine: o.racine, grille: o.grille, boutons: o.boutons });

/* titres de colonne coupes : chaque ligne du titre (separee par <br>) doit tenir dans la place de la colonne */
const entetes = (p, racine) => p.evaluate((racine) => {
  const ecran = Ext.ComponentQuery.query(racine).find((c) => c.rendered && c.isVisible(true));
  if (!ecran) { return []; }
  const d = [];
  (ecran.isXType('gridpanel') ? [ecran] : []).concat(ecran.query('gridpanel')).filter((g) => g.rendered && g.isVisible(true)).forEach((g) => {
    g.headerCt.getVisibleGridColumns().forEach((col) => {
      const texte = (col.textEl && col.textEl.dom) || col.el.dom.querySelector('.x-column-header-text');
      if (!texte || !col.el.dom.offsetWidth) { return; }
      /* coupe = le texte sort de la case visible de l'en-tete (la marge interieure reste visible : verifie sur capture) */
      const boite = col.el.dom.getBoundingClientRect();
      const r = document.createRange();
      Array.from(texte.childNodes).filter((n) => n.nodeType === 3 && n.textContent.trim()).forEach((n) => {
        r.selectNodeContents(n);
        const t = r.getBoundingClientRect();
        if (t.left < boite.left - 0.5 || t.right > boite.right + 0.5) {
          d.push({ zone: g.itemId || g.getId(), probleme: 'titre de colonne coupe', detail: '« ' + n.textContent.trim() + ' » : ' + Math.round(t.width) + ' px pour ' + Math.round(boite.width) + ' px' });
        }
      });
    });
  });
  return d;
}, racine);

const charge = (p, id) => p.waitForFunction((id) => { const g = Ext.getCmp(id); return g && !g.getStore().isLoading(); }, id, { timeout: 30000 }).catch(() => null);

/* defauts preexistants connus (option connus : [{ re, tailles?, pourquoi }]) : affiches a part, sans echec ; tout autre
   defaut echoue. Reserve aux ecrans dont la disposition n'est pas touchee par le travail teste, avec la raison. */
const connu = (o, w, h, texte, t) => {
  const c = (o.connus || []).find((k) => new RegExp(k.re).test(texte) && (!k.tailles || k.tailles.includes(w + 'x' + h)));
  if (c) { console.log(`CONNU ${t} : ${texte} — ${c.pourquoi}`); }
  return !!c;
};

async function controler(p, ok, options) {
  const o = Object.assign({ tailles: TAILLES, libelle: options.racine, attente: 900, zones: {} }, options);
  const avant = p.viewportSize();
  for (const [w, h] of o.tailles) {
    const t = `[${w}x${h}] ${o.libelle}`;
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(o.attente);
    if (o.zones !== false) {
      /* titres de colonne mesures ligne par ligne (« Stock<br>réserve ») : zones-visibles additionne les lignes */
      const tous = (await Z.controler(p, o.racine, Object.assign({}, o.zones, { entetes: false }))).concat(await entetes(p, o.racine));
      const d = tous.filter((x) => !connu(o, w, h, x.zone + ' : ' + x.probleme + ' ' + x.detail, t));
      ok(`${t} : aucune zone écrasée, coupée ou recouverte, aucun titre de colonne coupé`, d.length === 0, Z.resume(d));
    }
    let e = await etat(p, o);
    if (e.absent) { ok(`${t} : écran affiché`, false, o.racine); continue; }
    if (e.grille) {
      await p.mouse.move(e.grille.x, e.grille.y);
      for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(150); }
      const e1 = await etat(p, o);
      ok(`${t} : molette sur la grille, la dernière ligne (${e1.grille.lignes}) est visible, entière, dans l'écran`, e1.grille.derniereVisible && e1.grille.vue.h > 40,
        JSON.stringify({ avant: e.grille.scroll, apres: e1.grille.scroll, vue: e1.grille.vue }));
      e = e1;
    }
    if (e.pt) {
      ok(`${t} : « page suivante » et « page précédente » visibles et non recouverts`, e.pt.suivant.visible && e.pt.suivant.atteint && e.pt.precedent.visible && e.pt.precedent.atteint,
        JSON.stringify({ suivant: e.pt.suivant, precedent: e.pt.precedent }));
      if (e.pt.pages > 1 && e.pt.page < e.pt.pages) {
        await p.mouse.click(e.pt.suivant.x, e.pt.suivant.y);
        await p.waitForTimeout(400); await charge(p, e.grille.id);
        const e2 = await etat(p, o);
        await p.mouse.click(e2.pt.precedent.x, e2.pt.precedent.y);
        await p.waitForTimeout(400); await charge(p, e.grille.id);
        const e3 = await etat(p, o);
        ok(`${t} : clic sur « page suivante » puis « page précédente » : page ${e.pt.page} → ${e2.pt.page} → ${e3.pt.page}`,
          e2.pt.page === e.pt.page + 1 && e3.pt.page === e.pt.page && e2.pt.premier !== e.pt.premier && e3.pt.premier === e.pt.premier,
          JSON.stringify({ pages: e.pt.pages, total: e.pt.total }));
      }
    }
    const caches = e.boutons.filter((b) => !(b.visible && b.atteint) && !connu(o, w, h, 'bouton ' + b.nom + ' hors d\'atteinte', t));
    if (e.boutons.length || o.boutonsRequis) {
      ok(`${t} : boutons du bas visibles et non recouverts (${e.boutons.length})`, e.boutons.length > 0 && caches.length === 0,
        JSON.stringify(caches.length ? caches : e.boutons.map((b) => b.nom)));
    }
    if (process.env.ERGO_CAPTURES) {
      await p.screenshot({ path: require('path').join(process.env.ERGO_CAPTURES, (o.libelle + ' ' + w + 'x' + h).replace(/[^\w.-]+/g, '_') + '.png') }).catch(() => {});
    }
  }
  if (avant) { await p.setViewportSize(avant); await p.waitForTimeout(400); }
}

module.exports = { TAILLES, controler, etat };
