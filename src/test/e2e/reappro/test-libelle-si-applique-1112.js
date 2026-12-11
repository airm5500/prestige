/* PLAN DU 11/12, POINT 3 : Classification ABC, compteur « Si appliqué : 346 montent, 368 descendent ».
 * L'utilisateur ne comprenait pas ce libelle. Il dit maintenant « Si appliqué aux fiches : ↑ 346 en classe
 * supérieure, ↓ 368 en classe inférieure », et son infobulle explique la comparaison (classe calculee sur la periode /
 * classe enregistree sur la fiche) avec les quatre nombres : superieure, inferieure, inchangee, premiere classe.
 *
 * Aucune ecriture en base : la classe enregistree de chaque fiche est lue, la classification calculee par l'ecran.
 * Parcours (clics et frappes, comme l'utilisateur) a 1280×600, 1366×768 et 1920×1080 :
 *  - menu Classification ABC, periode, Rechercher ;
 *  - rapprochement : compteur affiche = infobulle = reponse du serveur = classes de la base comparees au calcul ;
 *  - coherence : superieure + inferieure + inchangee + premiere classe = produits classes de la liste ;
 *  - recherche d'un CIP : le compteur suit la liste filtree (memes regles sur la liste reduite) ;
 *  - ergonomie : libelle entier visible, non recouvert, boutons de la barre visibles et cliquables, infobulle au survol,
 *    molette jusqu'a la derniere ligne, page suivante et precedente, aucune zone coupee ou ecrasee.
 * Lancement seul : node src/test/e2e/reappro/test-libelle-si-applique-1112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const V = require('../outils/vues');
const Z = require('../outils/zones-visibles');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r/g, '').replace(/\n$/, '');
const lignes = (s) => { const t = q(s); return t ? t.split('\n') : []; };
const nb = (n) => Number(n).toLocaleString('fr-FR').replace(/\s/g, ' ');
const fr = (d) => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);
const TAILLES = [[1280, 600], [1366, 768], [1920, 1080]];

/* classe enregistree sur chaque fiche : lettre, '' sans classe */
const classes = () => new Map(lignes(`SELECT f.lg_FAMILLE_ID, IFNULL(LEFT(c.str_CODE, 1), '') FROM t_famille f LEFT JOIN t_classe_abc c ON c.lg_CLASSE_ABC_ID = f.lg_CLASSE_ABC_ID`).map((l) => l.split('\t')));

/* oracle : sens de chaque produit de la liste (une ligne par produit) */
function compter(liste, enregistrees) {
  const r = { monte: 0, descend: 0, maintien: 0, nouveau: 0, classes: 0 };
  const vus = new Set();
  liste.forEach((x) => {
    if (vus.has(x.produitId)) { return; }
    vus.add(x.produitId);
    const c = String(x.classe || '').slice(0, 1), e = enregistrees.get(x.produitId) || '';
    if (!c) { return; }
    r.classes++;
    if (!e) { r.nouveau++; } else if (e === c) { r.maintien++; } else if (c < e) { r.monte++; } else { r.descend++; }
  });
  return r;
}

(async () => {
  let b = null;
  const err = [];
  try {
    const derniere = q("SELECT DATE(MAX(dt_UPDATED)) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed'");
    const du = q(`SELECT DATE_SUB('${derniere}', INTERVAL 91 DAY)`);
    ok('Précondition : ventes clôturées dans la base', /^\d{4}-\d{2}-\d{2}$/.test(derniere), derniere);

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await require('../support/question-nettoyage-suggestion').garder(p);
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');

    const m = await p.evaluate(() => { let r = null; const nu = (t) => String(t || '').replace(/<[^>]*>/g, '').trim();
      Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!r && n.get('id') === 'abcmanager') { r = { entree: nu(n.get('text')), parent: nu(n.parentNode && n.parentNode.get('text')) }; } }); return r; });
    ok('Le menu Classification ABC est dans le menu du compte d\'essai', !!m, JSON.stringify(m));
    await V.ouvrirMenu(p, m.parent, m.entree);
    await p.waitForFunction(() => Ext.ComponentQuery.query('abcmanager').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await V.saisir(p, 'abcmanager #dtStart', fr(du));
    await V.saisir(p, 'abcmanager #dtEnd', fr(derniere));
    const grille = 'abcmanager gridpanel[store]';
    const attendreGrille = () => p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x && !x.getStore().isLoading() && x.getStore().getProxy().getReader().rawData; }, grille, { timeout: 180000 });
    const rechercher = async (texte) => {
      await V.saisir(p, 'abcmanager #searchField', texte);
      await V.cliquer(p, 'abcmanager #rechercher');
      await p.waitForTimeout(300);
      await attendreGrille();
      await p.waitForTimeout(500);
    };
    /* compteur tel qu'affiche, son infobulle et la reponse du serveur derriere la grille */
    const lire = () => p.evaluate((g) => {
      const e = document.querySelector('.abc-compteur-si-applique');
      const raw = Ext.ComponentQuery.query(g)[0].getStore().getProxy().getReader().rawData;
      return { texte: e ? e.textContent.replace(/\s+/g, ' ').trim() : '', aide: e ? String(e.getAttribute('data-qtip') || '').replace(/\s+/g, ' ') : '',
        serveur: raw && raw.summary ? raw.summary.siApplique : null };
    }, grille);
    const verifier = async (titre, liste) => {
      const enr = classes();
      const o = compter(liste, enr);
      const l = await lire();
      const s = l.serveur || {};
      ok(`${titre} : réponse du serveur = classes de la base comparées au calcul (supérieure, inférieure, inchangée, première classe)`,
        s.monte === o.monte && s.descend === o.descend && s.maintien === o.maintien && s.nouveau === o.nouveau, JSON.stringify(s) + ' / base ' + JSON.stringify(o));
      ok(`${titre} : cohérence, supérieure + inférieure + inchangée + première classe = produits classés de la liste`,
        o.monte + o.descend + o.maintien + o.nouveau === o.classes && (s.monte + s.descend + s.maintien + s.nouveau) === o.classes, o.classes);
      ok(`${titre} : libellé clair « Si appliqué aux fiches : ↑ N en classe supérieure, ↓ N en classe inférieure »`,
        l.texte === `· Si appliqué aux fiches : ↑ ${nb(o.monte)} en classe supérieure, ↓ ${nb(o.descend)} en classe inférieure`, l.texte);
      ok(`${titre} : l'infobulle explique la comparaison et reprend les quatre nombres`,
        l.aide.includes('Appliquer aux fiches') && l.aide.includes('classe enregistrée aujourd\'hui sur la fiche')
        && l.aide.includes(nb(o.monte) + ' produits passeraient dans une classe supérieure') && l.aide.includes(nb(o.descend) + ' dans une classe inférieure')
        && l.aide.includes(nb(o.maintien) + ' garderaient leur classe') && l.aide.includes(nb(o.nouveau) + ' recevraient une première classe')
        && l.aide.includes('Rien n\'est modifié'), l.aide);
      return o;
    };

    /* ---------- 1. liste entiere ---------- */
    await rechercher('');
    const tout = await p.evaluate(async ([d, a]) => (await (await fetch('../api/v1/articles/abc?type=QTY&classe=ALL&limit=0&dtStart=' + d + '&dtEnd=' + a)).json()).data, [du, derniere]);
    const o1 = await verifier('1. Liste entière', tout);
    ok('1. Jeu varié : des produits montent, descendent et restent', o1.monte > 0 && o1.descend > 0 && o1.maintien > 0, JSON.stringify(o1));

    /* ---------- 2. liste filtree par un CIP (le compteur suit le filtre) ---------- */
    const un = tout.find((x) => x.cip && x.classe);
    await rechercher(un.cip);
    const filtre = await p.evaluate(async ([d, a, c]) => (await (await fetch('../api/v1/articles/abc?type=QTY&classe=ALL&limit=0&search=' + encodeURIComponent(c) + '&dtStart=' + d + '&dtEnd=' + a)).json()).data, [du, derniere, un.cip]);
    const o2 = await verifier('2. Recherche par CIP ' + un.cip, filtre);
    ok('2. La liste filtrée compte moins de produits que la liste entière', o2.classes >= 1 && o2.classes < o1.classes, o2.classes + ' / ' + o1.classes);
    await rechercher('');

    /* ---------- 3. ergonomie a chaque taille ---------- */
    for (const [w, h] of TAILLES) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      const t = `[${w}x${h}]`;
      const vis = await p.evaluate(() => {
        const e = document.querySelector('.abc-compteur-si-applique');
        if (!e) { return { absent: true }; }
        const r = e.getBoundingClientRect();
        const barre = e.closest('.x-toolbar').getBoundingClientRect();
        /* le libelle entier tient dans la barre et la fenetre, et rien ne le recouvre (debut, milieu, fin de chaque
           ligne : a 1366 px il passe a la ligne, chaque morceau a son propre rectangle) */
        const morceaux = Array.from(e.getClientRects()).filter((m) => m.width > 4);
        const libre = morceaux.length > 0 && morceaux.every((m) => [m.left + 2, (m.left + m.right) / 2, m.right - 2]
          .map((x) => document.elementFromPoint(x, (m.top + m.bottom) / 2)).every((x) => x && (x === e || e.contains(x))));
        const boutons = ['imprimer', 'btnExporter', 'creerSuggestion', 'creerInventaire'].map((id) => {
          const bt = Ext.ComponentQuery.query('abcmanager #' + id)[0];
          if (!bt || !bt.isVisible(true)) { return id + ':masque'; }
          const br = bt.getEl().dom.getBoundingClientRect();
          const x = document.elementFromPoint((br.left + br.right) / 2, (br.top + br.bottom) / 2);
          return bt.getEl().dom.contains(x) && br.right <= window.innerWidth && br.left >= r.right ? '' : id + ':recouvert ou chevauche';
        }).filter(Boolean);
        return { lignes: morceaux.length, dedans: r.left >= barre.left && r.right <= barre.right && r.right <= window.innerWidth && r.bottom <= window.innerHeight, libre, boutons, largeur: Math.round(r.width) };
      });
      ok(`${t} Libellé « Si appliqué aux fiches » entier, dans la barre, non recouvert`, !vis.absent && vis.dedans && vis.libre, JSON.stringify(vis));
      ok(`${t} Boutons Imprimer, Exporter, Créer suggestion, Créer inventaire visibles, cliquables, à droite du libellé`, vis.boutons && vis.boutons.length === 0, JSON.stringify(vis.boutons));
      /* survol : l'infobulle s'affiche avec l'explication */
      const c = await p.evaluate(() => { const r = document.querySelector('.abc-compteur-si-applique').getClientRects()[0]; return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; });
      await p.mouse.move(c.x, c.y);
      await p.waitForTimeout(1200);
      const bulle = await p.evaluate(() => { const t = Ext.ComponentQuery.query('tooltip').concat(Ext.ComponentQuery.query('quicktip')).find((x) => x.isVisible());
        return t ? t.getEl().dom.textContent.replace(/\s+/g, ' ') : ''; });
      ok(`${t} Survol du compteur : l'infobulle explique ce que ferait « Appliquer aux fiches »`, bulle.includes('Ce que ferait le bouton') && bulle.includes('classe supérieure'), bulle.slice(0, 200));
      await p.mouse.move(5, 5);
      /* molette jusqu'a la derniere ligne de la page, puis page suivante et precedente */
      const g = await p.evaluate((gq) => { const x = Ext.ComponentQuery.query(gq)[0]; const r = x.getView().getEl().dom.getBoundingClientRect();
        return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, n: x.getStore().getCount() }; }, grille);
      await p.mouse.move(g.x, g.y);
      for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 400); }
      await p.waitForTimeout(500);
      const der = await p.evaluate((gq) => { const x = Ext.ComponentQuery.query(gq)[0], v = x.getView(); const n = v.getNode(x.getStore().getCount() - 1);
        if (!n) { return false; } const r = n.getBoundingClientRect(), vr = v.getEl().dom.getBoundingClientRect(); return r.bottom <= vr.bottom + 1 && r.top >= vr.top - 1; }, grille);
      ok(`${t} Molette : la dernière ligne de la page (${g.n}) est entièrement visible`, der);
      const pages = await p.evaluate((gq) => { const tb = Ext.ComponentQuery.query(gq)[0].down('pagingtoolbar'); if (!tb) { return null; }
        const s = tb.getStore(), d = s.getProxy().getReader().rawData; return { page: s.currentPage, total: d ? d.total : 0, taille: s.pageSize }; }, grille);
      if (pages && pages.total > pages.taille) {
        await V.cliquer(p, grille + ' pagingtoolbar #next');
        await attendreGrille();
        const p2 = await p.evaluate((gq) => Ext.ComponentQuery.query(gq)[0].getStore().currentPage, grille);
        await V.cliquer(p, grille + ' pagingtoolbar #prev');
        await attendreGrille();
        const p1 = await p.evaluate((gq) => Ext.ComponentQuery.query(gq)[0].getStore().currentPage, grille);
        const l = await lire();
        ok(`${t} Page suivante puis précédente : pages 2 puis 1, le compteur reste celui de toute la liste`, p2 === 2 && p1 === 1 && l.serveur && l.serveur.monte === o1.monte && l.serveur.descend === o1.descend, p2 + '/' + p1);
      } else {
        ok(`${t} Pagination : une seule page (rien à feuilleter)`, true, JSON.stringify(pages));
      }
      /* titres de colonne coupes (« Classe », « Famille »...) : defaut anterieur de la grille, hors du point 3 (signale
         a part) ; les zones elles-memes sont controlees */
      const d = await Z.controler(p, 'abcmanager', { entetes: false });
      ok(`${t} Aucune zone écrasée, coupée ou recouverte`, d.length === 0, Z.resume(d));
    }
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    if (b) { await b.close(); }
  }
  const echecs = res.filter((r) => !r.c).length;
  console.log(`\n${res.length - echecs}/${res.length} PASS`);
  process.exit(echecs ? 1 : 0);
})();
