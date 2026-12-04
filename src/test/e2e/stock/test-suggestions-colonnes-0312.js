/* RESERVE, ONGLET SUGGESTIONS : largeur des colonnes (plan du 03/12, point 3a, lot A).
 *
 * Avant : Reference, Origine, Creee par et Traitee par etaient coupees ; Sens, Produits et Motif laissaient de grands
 * vides. Par de vrais clics, sur les suggestions reelles de la base (periode elargie, toutes pages parcourues) et sur
 * des suggestions d'essai aux valeurs les plus longues (reference de 20 caracteres, origine AUTOMATIQUE, nom
 * d'utilisateur de 26 caracteres, motif le plus long), a 1280 x 600, 1366 x 768 et 1920 x 1080 :
 *  - aucune donnee ni aucun titre coupe dans Reference, Origine, Creee par, Traitee par (ni dans les autres colonnes) ;
 *    une cellule peut passer a la ligne, elle n'est pas coupee ;
 *  - Sens et Produits sans vide (au plus 30 px de plus que le texte le plus large) ;
 *  - Motif : pas de vide a 1280 et 1366 (au plus 30 px de plus que le motif le plus long) ; en plein ecran, la place
 *    en trop est partagee, Motif n'est pas plus large que Creee par ;
 *  - aucun defilement horizontal ; ecran complet joue comme l'utilisateur : molette jusqu'a la derniere ligne, page
 *    suivante et precedente, boutons du bas visibles et non recouverts.
 * Les suggestions d'essai et le profil sont retires a la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const MDP = 'E2e-LC-0312';
/* nom affiche de 26 caracteres (le plus long de la base) */
const P = { id: 'E2E-LC', login: 'e2e-lc', prenom: 'Bernadette-Marie', nom: 'E2E-LCXXX',
  droits: ['P_M_GESTION_STOCK', 'P_SM_RESERVE', 'P_TRAITER_RESERVE', 'P_RESERVE_SUGGESTION'] };
const MOTIF_LONG = q('SELECT id FROM motif_suggestion_reserve ORDER BY CHAR_LENGTH(libelle) DESC, id LIMIT 1');
const PRODUIT = q("SELECT s.lg_FAMILLE_ID FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' AND f.str_STATUT = 'enable' ORDER BY s.lg_FAMILLE_ID LIMIT 1 OFFSET 7");

function nettoyer() {
  q("DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID LIKE 'E2E-LC-%'; DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID LIKE 'E2E-LC-%';"
    + " DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '" + P.id + "';"
    + " DELETE FROM t_role_privelege WHERE lg_ROLE_ID = '" + P.id + "'; DELETE FROM t_role_user WHERE lg_USER_ID = '" + P.id + "';"
    + " DELETE FROM t_role WHERE lg_ROLE_ID = '" + P.id + "'; DELETE FROM t_event_log WHERE lg_USER_ID = '" + P.id + "';"
    + " DELETE FROM t_employe WHERE lg_USER_ID = '" + P.id + "'; DELETE FROM t_user WHERE lg_USER_ID = '" + P.id + "';");
}
function poser() {
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED) VALUES ('" + P.id + "', '" + P.id + "', '" + P.id + "', 'CUSTOMER', 'enable', NOW())");
  P.droits.forEach((d, i) => q("INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED)"
    + " SELECT '" + P.id + '-' + i + "', '" + P.id + "', lg_PRIVELEGE_ID, NOW() FROM t_privilege WHERE str_NAME = '" + d + "' ORDER BY str_STATUT = 'enable' DESC LIMIT 1"));
  q("INSERT INTO t_user (lg_USER_ID, str_LOGIN, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_FUNCTION, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, int_CONNEXION)"
    + " VALUES ('" + P.id + "', '" + P.login + "', MD5('" + MDP + "'), '" + P.prenom + "', '" + P.nom + "', 'Magasinier', 'enable', '1', NOW(), 0)");
  q("INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('" + P.id + "', '" + P.id + "', '" + P.id + "', NOW())");
  /* valeurs les plus longues : reference de 20 caracteres, origine AUTOMATIQUE, creee et traitee par le nom long, motif le plus long */
  const cols = 'lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, motif_id, lg_USER_CREATEUR_ID, lg_USER_TRAITANT_ID, lg_EMPLACEMENT_ID, dt_CREATED, dt_UPDATED';
  [['1', 'SR-RES-261203-235959', 'RESERVE', 'AUTOMATIQUE', 'A_TRAITER', 'NULL'], ['2', 'SR-RAY-261203-235958', 'RAYON', 'MANUELLE', 'TRAITEE', "'" + P.id + "'"],
    ['3', 'SR-RAY-261203-235957', 'RAYON', 'SYSTEME', 'EN_COURS', "'" + P.id + "'"]].forEach(([n, ref, cat, ori, st, trait]) => {
    q('INSERT INTO t_suggestion_reserve (' + cols + ") VALUES ('E2E-LC-" + n + "', '" + ref + "', '" + cat + "', '" + ori + "', '" + st + "', 'E2E-LC', " + MOTIF_LONG + ", '" + P.id + "', " + trait + ", '1', NOW(), NOW())");
    q("INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE, str_ETAT, dt_CREATED)"
      + " VALUES ('E2E-LC-D" + n + "', 'E2E-LC-" + n + "', '" + PRODUIT + "', 1, 1, 0, 'PROPOSEE', NOW())");
  });
}

(async () => {
  nettoyer();
  poser();
  const NB_SUGG = Number(q('SELECT COUNT(*) FROM t_suggestion_reserve'));
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
  p.on('pageerror', (e) => erreurs.push(e.message));
  try {
    await connexion(p, P.login, MDP);
    const libelles = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
      if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
    const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
    await ouvrirMenu(p, texte(libelles[0]), texte(libelles[1]));
    await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
    await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    const G = await p.evaluate(() => Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid').getId());
    /* periode elargie, saisie au clavier dans le champ « Du », puis « Rechercher » : toutes les suggestions de la base */
    await p.click('#' + await p.evaluate((g) => Ext.getCmp(g).down('#fDebut').inputEl.dom.id, G));
    await p.keyboard.press('Control+A'); await p.keyboard.type('01/01/2020'); await p.keyboard.press('Tab');
    await p.locator('#' + G + ' .x-btn').filter({ visible: true, hasText: /^\s*Rechercher\s*$/ }).first().click();
    await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading() && Ext.getCmp(g).getStore().getTotalCount() > 25, G, { timeout: 60000 });
    const total = await p.evaluate((g) => Ext.getCmp(g).getStore().getTotalCount(), G);
    ok('Période élargie : les suggestions de la base sont listées (plusieurs pages)', total > 25, total + ' / ' + NB_SUGG);

    /* mesure de la page affichee : pour chaque colonne, largeur, texte le plus large, cellules coupees */
    const mesurer = () => p.evaluate((g) => {
      const grid = Ext.getCmp(g), v = grid.getView(), cols = grid.headerCt.getGridColumns();
      const canvas = document.createElement('canvas').getContext('2d');
      const out = {};
      cols.forEach((c, ci) => {
        if (!c.text || c.xtype === 'actioncolumn') { return; }
        let coupees = 0, max = 0;
        const exemples = [];
        v.getNodes().forEach((tr) => {
          const inner = tr.querySelectorAll('td')[ci] && tr.querySelectorAll('td')[ci].querySelector('.x-grid-cell-inner');
          if (!inner) { return; }
          const st = getComputedStyle(inner);
          canvas.font = st.fontWeight + ' ' + st.fontSize + ' ' + st.fontFamily;
          const larg = Math.ceil(canvas.measureText(inner.textContent).width) + parseFloat(st.paddingLeft) + parseFloat(st.paddingRight);
          max = Math.max(max, larg);
          /* coupe : debord horizontal, ou texte sur une ligne plus large que la cellule ; une cellule qui passe a la ligne
             (white-space normal) n'est pas coupee si rien ne deborde */
          const uneLigne = st.whiteSpace === 'nowrap' || st.whiteSpace === 'pre';
          if (inner.scrollWidth > inner.clientWidth + 1 || inner.scrollHeight > inner.clientHeight + 1 || (uneLigne && larg > inner.clientWidth + 1)) { coupees++; if (exemples.length < 2) { exemples.push(inner.textContent); } }
        });
        const hd = c.getEl().dom.querySelector('.x-column-header-text'), hdi = c.getEl().dom.querySelector('.x-column-header-inner');
        out[c.text] = { largeur: c.getWidth(), max, vide: c.getWidth() - max, coupees, exemples, titreCoupe: !!hd && hd.offsetWidth > hdi.clientWidth };
      });
      const d = v.getEl().dom;
      return { cols: out, horizontal: d.scrollWidth > d.clientWidth };
    }, G);
    const pages = (await p.evaluate((g) => Math.ceil(Ext.getCmp(g).getStore().getTotalCount() / Ext.getCmp(g).getStore().pageSize), G));
    const COUPE = ['Référence', 'Origine', 'Créée par', 'Traitée par'];
    /* aucune regression : les autres colonnes ne doivent pas etre coupees non plus */
    const AUTRES = ['Créée le', 'Sens', 'Produits', 'Statut', 'Motif', 'Contrôle'];
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(900);
      /* toutes les pages : la donnee la plus longue peut etre n'importe ou */
      const agg = {};
      let horizontal = false;
      for (let pg = 1; pg <= pages; pg++) {
        await p.evaluate(([g, n]) => Ext.getCmp(g).getStore().loadPage(n), [G, pg]);
        await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading(), G, { timeout: 30000 });
        await p.waitForTimeout(150);
        const m = await mesurer();
        horizontal = horizontal || m.horizontal;
        Object.entries(m.cols).forEach(([k, x]) => { const a = agg[k] || (agg[k] = { largeur: x.largeur, max: 0, coupees: 0, exemples: [], titreCoupe: false });
          a.max = Math.max(a.max, x.max); a.coupees += x.coupees; a.exemples = a.exemples.concat(x.exemples).slice(0, 3); a.titreCoupe = a.titreCoupe || x.titreCoupe; });
      }
      Object.values(agg).forEach((a) => { a.vide = a.largeur - a.max; });
      const resume = (k) => k + ' ' + JSON.stringify(agg[k]);
      ok(`${l}×${h} : rien de coupé dans Référence, Origine, Créée par, Traitée par (données et titres, ${pages} pages)`,
        COUPE.every((k) => agg[k] && agg[k].coupees === 0 && !agg[k].titreCoupe), COUPE.map(resume).join(' ; '));
      ok(`${l}×${h} : rien de coupé non plus dans Créée le, Sens, Produits, Statut, Motif, Contrôle`, AUTRES.every((k) => agg[k] && agg[k].coupees === 0 && !agg[k].titreCoupe),
        AUTRES.map(resume).join(' ; '));
      ok(`${l}×${h} : Sens et Produits sans vide (au plus 30 px de plus que le texte)`, ['Sens', 'Produits'].every((k) => agg[k] && agg[k].vide <= 30 && agg[k].coupees === 0 && !agg[k].titreCoupe),
        ['Sens', 'Produits'].map(resume).join(' ; '));
      if (l < 1920) {
        ok(`${l}×${h} : Motif sans vide (au plus 30 px de plus que le motif le plus long)`, agg.Motif && agg.Motif.vide <= 30, resume('Motif'));
      } else {
        ok(`${l}×${h} : place en trop partagée, Motif pas plus large que Créée par`, agg.Motif && agg.Motif.largeur <= agg['Créée par'].largeur + 1 && agg.Motif.coupees === 0, resume('Motif') + ' ; ' + resume('Créée par'));
      }
      ok(`${l}×${h} : aucun défilement horizontal`, !horizontal);

      /* ecran complet : page 1, molette jusqu'a la derniere ligne, page suivante puis precedente, boutons du bas */
      await p.evaluate((g) => Ext.getCmp(g).getStore().loadPage(1), G);
      await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading(), G, { timeout: 30000 });
      await p.locator('#' + G + ' .x-grid-view').hover();
      await p.mouse.wheel(0, 4000); await p.waitForTimeout(400);
      const derniere = await p.evaluate((g) => { const v = Ext.getCmp(g).getView(), n = v.getNodes(), last = n[n.length - 1];
        const a = last.getBoundingClientRect(), c = v.getEl().dom.getBoundingClientRect(); return a.bottom <= c.bottom + 1 && a.top >= c.top - 1; }, G);
      ok(`${l}×${h} : molette jusqu'à la dernière ligne de la page`, derniere);
      const barre = async (bouton) => p.evaluate(([g, cls]) => { const t = Ext.getCmp(g).down('pagingtoolbar'), b2 = t.down('#' + cls), el = b2.getEl().dom, r = el.getBoundingClientRect();
        const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { id: el.id, dedans: r.bottom <= window.innerHeight && r.right <= window.innerWidth && r.top >= 0, libre: !!x && el.contains(x), off: b2.isDisabled() }; }, [G, bouton]);
      const suiv = await barre('next');
      ok(`${l}×${h} : « page suivante » visible et non recouverte`, suiv.dedans && suiv.libre && !suiv.off, JSON.stringify(suiv));
      await p.click('#' + suiv.id);
      await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading() && Ext.getCmp(g).getStore().currentPage === 2, G, { timeout: 30000 });
      const prec = await barre('prev');
      ok(`${l}×${h} : page 2, puis « page précédente » visible et non recouverte`, prec.dedans && prec.libre && !prec.off, JSON.stringify(prec));
      await p.click('#' + prec.id);
      await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading() && Ext.getCmp(g).getStore().currentPage === 1, G, { timeout: 30000 });
      const bas = await p.evaluate((g) => { const t = Ext.getCmp(g).down('pagingtoolbar').getEl().dom.getBoundingClientRect(); return t.bottom <= window.innerHeight; }, G);
      ok(`${l}×${h} : retour page 1, barre de pagination entièrement visible`, bas);
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    await p.screenshot({ path: (ENV_E2E.TMP || '.') + '/suggestions-colonnes-0312-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    nettoyer();
    ok('Jeu d\'essai retiré (profil, 3 suggestions)', q("SELECT (SELECT COUNT(*) FROM t_user WHERE lg_USER_ID = 'E2E-LC') + (SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID LIKE 'E2E-LC-%')"
      + " + (SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID LIKE 'E2E-LC-%')") === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
