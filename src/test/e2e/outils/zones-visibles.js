/* ZONES ECRASEES OU COUPEES (retour du 06/12/2026, kit : la zone « Versions » sous la grille des produits n'etait pas
 * visible ; « tu fais tres souvent cette erreur quand tu associes 2 zones, et aucun test ne la voit »).
 *
 * Controle reutilisable par tout test d'ecran : apres l'ouverture d'un ecran (et a chaque taille de fenetre), il
 * releve chaque zone visible de l'ecran (grilles, panneaux a titre, ensembles de champs) et signale :
 *  - « coupee » : la zone depasse d'un parent qui la masque (overflow), ou de la fenetre, sans barre de defilement
 *    pour l'atteindre ;
 *  - « ecrasee » : une grille dont le corps ne montre pas au moins `lignesMin` lignes entieres (2 par defaut, ou toutes
 *    si elle en a moins ; une grille vide doit laisser voir au moins une ligne), ou un panneau dont le corps a moins de
 *    `corpsMin` pixels ;
 *  - « recouverte » : le milieu de la zone appartient a un autre element (une zone posee par-dessus) ;
 *  - « titre de colonne coupe » : un en-tete de colonne dont le texte ne tient pas (« VERSIO », « VEND »).
 *
 *   const Z = require('../outils/zones-visibles');
 *   const defauts = await Z.controler(p, 'kitsmanager', { lignesMin: 2 });
 *   ok('aucune zone ecrasee ou coupee', defauts.length === 0, Z.resume(defauts));
 *   await Z.aChaqueTaille(p, 'kitsmanager', ok, { tailles: Z.TAILLES });
 *
 * Options : lignesMin (2), corpsMin (40 px), entetes (true : titres de colonne), ignorer (requetes ComponentQuery des
 * zones a ne pas controler, ex. une grille volontairement repliee).
 */

/* 1280 x 600 : ecran 1280 x 720 moins la barre des taches et le navigateur ; 1280 x 720 : plein ecran (F11) */
const TAILLES = [[1280, 600], [1280, 720], [1366, 768], [1920, 1080]];

async function controler(p, racine, options) {
  const o = Object.assign({ lignesMin: 2, corpsMin: 40, entetes: true, ignorer: [] }, options || {});
  return p.evaluate(([racine, o]) => {
    const ecran = Ext.ComponentQuery.query(racine).find((c) => c.isVisible(true));
    if (!ecran) { return [{ zone: racine, probleme: 'absent', detail: 'ecran introuvable ou masque' }]; }
    const ignores = new Set();
    (o.ignorer || []).forEach((r) => Ext.ComponentQuery.query(r).forEach((c) => ignores.add(c)));
    const nom = (c) => {
      const t = c.title || (c.header && c.header.title && c.header.title.text) || '';
      return (c.itemId || c.xtype) + (t ? ' « ' + String(t).replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '') + ' »' : '');
    };
    /* rectangle reellement visible : intersection avec les parents qui masquent leur debordement et avec la fenetre */
    const visibleDe = (el) => {
      const r = el.getBoundingClientRect();
      let g = r.left, h = r.top, d = r.right, b = r.bottom, defile = false;
      for (let a = el.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (/(auto|scroll)/.test(s.overflowY + s.overflowX) && (a.scrollHeight > a.clientHeight + 1 || a.scrollWidth > a.clientWidth + 1)) { defile = true; }
        if (s.overflowX !== 'visible' || s.overflowY !== 'visible') {
          const ar = a.getBoundingClientRect();
          g = Math.max(g, ar.left); h = Math.max(h, ar.top); d = Math.min(d, ar.right); b = Math.min(b, ar.bottom);
        }
      }
      g = Math.max(g, 0); h = Math.max(h, 0); d = Math.min(d, innerWidth); b = Math.min(b, innerHeight);
      return { r, g, h, d, b, defile, l: Math.max(0, d - g), ht: Math.max(0, b - h) };
    };
    const zones = [ecran].concat(ecran.query('tablepanel, panel[title], fieldset'))
      .filter((c) => c.rendered && c.el && c.isVisible(true) && !ignores.has(c) && !(c.collapsed));
    const defauts = [];
    const vu = new Set();
    zones.forEach((c) => {
      if (vu.has(c)) { return; }
      vu.add(c);
      const v = visibleDe(c.el.dom);
      const z = nom(c);
      if (v.r.height < 1 || v.r.width < 1) {
        defauts.push({ zone: z, probleme: 'ecrasee', detail: 'taille ' + Math.round(v.r.width) + ' x ' + Math.round(v.r.height) });
        return;
      }
      if (!v.defile && (v.ht < v.r.height - 2 || v.l < v.r.width - 2)) {
        defauts.push({ zone: z, probleme: 'coupee', detail: 'visible ' + Math.round(v.l) + ' x ' + Math.round(v.ht) + ' sur ' + Math.round(v.r.width) + ' x ' + Math.round(v.r.height) });
      }
      /* recouverte : le milieu de la partie visible n'est pas a la zone */
      if (v.l > 4 && v.ht > 4) {
        const e = document.elementFromPoint((v.g + v.d) / 2, (v.h + v.b) / 2);
        const sienne = e && (c.el.dom.contains(e) || (c.floatingItems && false));
        const flottant = e && e.closest && e.closest('.x-boundlist, .x-tip, .x-menu, .x-css-shadow, .prestige-toast');
        if (e && !sienne && !flottant) {
          defauts.push({ zone: z, probleme: 'recouverte', detail: 'par ' + (e.id || e.className || e.tagName) });
        }
      }
      if (c.isXType && c.isXType('tablepanel') && c.getView) {
        const vue = c.getView();
        if (!vue || !vue.el) { return; }
        const corps = visibleDe(vue.el.dom);
        const lignes = vue.el.dom.querySelectorAll('.x-grid-row, tr.x-grid-data-row, .x-grid-item');
        const premiere = lignes.length ? lignes[0].getBoundingClientRect().height : 0;
        const hLigne = premiere > 0 ? premiere : 24;
        const n = c.getStore && c.getStore() ? c.getStore().getCount() : lignes.length;
        const voulu = Math.max(1, Math.min(n || 1, o.lignesMin));
        /* hauteur offerte aux lignes : corps de la vue, moins une barre de defilement horizontale */
        const offert = Math.min(corps.ht, vue.el.dom.clientHeight || corps.ht);
        if (offert + 1 < voulu * hLigne) {
          defauts.push({ zone: z, probleme: 'ecrasee', detail: 'corps de ' + Math.round(offert) + ' px pour ' + voulu + ' ligne(s) de ' + Math.round(hLigne) + ' px (' + n + ' ligne(s))' });
        }
        if (o.entetes && c.headerCt) {
          c.headerCt.getVisibleGridColumns().forEach((col) => {
            if (!col.el || !col.rendered || col.xtype === 'actioncolumn' || col.xtype === 'rownumberer' || col.isCheckerHd) { return; }
            const texte = (col.textEl && col.textEl.dom) || col.el.dom.querySelector('.x-column-header-text');
            const inner = col.el.dom.querySelector('.x-column-header-inner') || col.el.dom;
            const lib = (texte && texte.textContent || '').trim();
            if (!lib || !texte) { return; }
            const largeurTexte = texte.scrollWidth;
            const place = inner.clientWidth - (parseFloat(getComputedStyle(inner).paddingLeft) || 0) - (parseFloat(getComputedStyle(inner).paddingRight) || 0);
            if (largeurTexte > place + 1) {
              defauts.push({ zone: z, probleme: 'titre de colonne coupe', detail: '« ' + lib + ' » : ' + largeurTexte + ' px pour ' + Math.round(place) + ' px' });
            }
          });
        }
      } else if (c !== ecran && c.body && c.body.dom) {
        const corps = visibleDe(c.body.dom);
        if (corps.r.height < o.corpsMin && c.items && c.items.getCount && c.items.getCount() > 0) {
          defauts.push({ zone: z, probleme: 'ecrasee', detail: 'corps de ' + Math.round(corps.r.height) + ' px (minimum ' + o.corpsMin + ')' });
        }
      }
    });
    return defauts;
  }, [racine, o]);
}

/* les defauts graves d'abord (le detail d'un `ok` est tronque) */
const GRAVITE = { absent: 0, ecrasee: 1, coupee: 2, recouverte: 3 };
const resume = (defauts) => defauts.slice().sort((a, b) => (GRAVITE[a.probleme] ?? 9) - (GRAVITE[b.probleme] ?? 9)).map((d) => d.zone + ' : ' + d.probleme + ' (' + d.detail + ')').join(' ; ');

/* le controle a chaque taille de fenetre ; un `ok` par taille ; la taille d'avant est remise a la fin */
async function aChaqueTaille(p, racine, ok, options) {
  const o = Object.assign({ tailles: TAILLES, attente: 900, libelle: racine }, options || {});
  const avant = p.viewportSize();
  const tous = [];
  for (const [w, h] of o.tailles) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(o.attente);
    const d = await controler(p, racine, o);
    tous.push({ w, h, d });
    ok(`[${w}x${h}] ${o.libelle} : aucune zone écrasée, coupée ou recouverte, aucun titre de colonne coupé`, d.length === 0, resume(d));
  }
  if (avant) { await p.setViewportSize(avant); await p.waitForTimeout(400); }
  return tous;
}

module.exports = { TAILLES, controler, resume, aChaqueTaille };
