/* PLAN DU 11/12, POINT 2 : MENUS « LABORATOIRE PRODUITS » ET « GAMME PRODUITS » DANS LA PAGE QUI GERE L'AFFICHAGE.
 *
 * Demande : mettre ces deux menus « en controle = affichage », c'est-a-dire les declarer dans correctifs-affichage.js
 * comme les autres menus (ecrans colles au panneau central et au style de Prestige). Avant : absents de ces listes,
 * l'ecran s'ouvrait centre dans le panneau, avec son propre titre repete sous celui du panneau central.
 *
 * Par le vrai chemin : connexion, menu GESTION DU STOCK > Laboratoire produits / Gamme produits, pour chaque ecran :
 *  - declare dans ECRANS_COLLES et ECRANS_STYLE_VENTE ;
 *  - ouvert par le menu : colle en haut du panneau central (aucune bande vide au-dessus, a gauche ni a droite), sans
 *    second titre ; habille au style de Prestige ;
 *  - rapprochement : total de la barre de pages = base (lignes actives) ;
 *  - ergonomie a 1280 x 600, 1366 x 768 et 1920 x 1080 : aucune zone ecrasee, coupee ou recouverte, boutons du haut et
 *    barre de pages visibles et cliquables (c'est eux qui recoivent le clic), molette jusqu'a la derniere ligne, page
 *    suivante et precedente.
 * Jeu d'essai : 19 laboratoires et 19 gammes marques « ZZE2E AF » (2 pages de 15), libelles varies (accent,
 * apostrophe, long), poses avant le parcours et retires a la fin ; bilan : les tables reviennent a leur etat d'avant.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu } = require('../outils/vues');
const Z = require('../outils/zones-visibles');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();

const ECRANS = [
  { menu: 'Laboratoire produits', xtype: 'laboratoireproduits', table: 'laboratoire' },
  { menu: 'Gamme produits', xtype: 'gammeproduits', table: 'gamme_produit' },
];
const TAILLES = [[1280, 600], [1366, 768], [1920, 1080]];

const nettoyer = () => { q(`DELETE FROM laboratoire WHERE id LIKE 'ZZE2E-AF-%'`); q(`DELETE FROM gamme_produit WHERE id LIKE 'ZZE2E-AF-%'`); };
const empreinte = (t) => q(`SELECT CONCAT(COUNT(*), '|', IFNULL(MD5(GROUP_CONCAT(id, libelle, status ORDER BY id)), '')) FROM ${t}`);
const LIBELLES = Array.from({ length: 19 }, (_, i) => `ZZE2E AF ${String(i + 1).padStart(2, '0')} ` + ['Laboratoire général', "L'officine d'essai", 'Nom long pour voir si la colonne le coupe à l’écran', 'Bêta'][i % 4]);

(async () => {
  nettoyer();
  const avant = { labo: empreinte('laboratoire'), gamme: empreinte('gamme_produit') };
  q('INSERT INTO laboratoire (id, libelle, status, created_at, modified_at) VALUES ' + LIBELLES.map((l, i) => `('ZZE2E-AF-L${i}', '${l.replace(/'/g, "''")}', 'ENABLE', NOW(), NOW())`).join(','));
  q('INSERT INTO gamme_produit (id, code, libelle, status, created_at, modified_at) VALUES ' + LIBELLES.map((l, i) => `('ZZE2E-AF-G${i}', 'ZZE2EAF${i}', '${l.replace(/'/g, "''")}', 'ENABLE', NOW(), NOW())`).join(','));
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [], dialogues = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    for (const E of ECRANS) {
      const X = E.xtype;
      const declare = await p.evaluate((x) => ({ colle: PrestigeAffichage.ECRANS_COLLES.includes(x), style: PrestigeAffichage.ECRANS_STYLE_VENTE.includes(x) }), X);
      ok(`${E.menu} : déclaré dans correctifs-affichage.js (écrans collés et style de Prestige)`, declare.colle && declare.style, JSON.stringify(declare));

      await p.setViewportSize({ width: 1280, height: 600 });
      await ouvrirMenu(p, 'GESTION DU STOCK', E.menu);
      await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query(x + ' gridpanel')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().lastOptions; }, X, { timeout: 30000 });
      await p.waitForTimeout(800);

      const etat = await p.evaluate((x) => {
        const e = Ext.ComponentQuery.query(x)[0];
        const corps = e.ownerCt.body.dom.getBoundingClientRect(), r = e.getEl().dom.getBoundingClientRect();
        const titre = e.getHeader && e.getHeader() && e.getHeader().isVisible ? e.getHeader().isVisible(true) : !!(e.header && e.header.isVisible && e.header.isVisible(true));
        return { colle: !!e.collerEnHaut, titre, haut: Math.round(r.top - corps.top), gauche: Math.round(r.left - corps.left), droite: Math.round(corps.right - r.right),
          habille: /vente|vp-|fen-|theme/i.test(e.getEl().dom.className) };
      }, X);
      ok(`${E.menu} : collé en haut du panneau central, sans bande vide (haut, gauche, droite ≤ 2 px)`, etat.colle && Math.abs(etat.haut) <= 2 && Math.abs(etat.gauche) <= 2 && Math.abs(etat.droite) <= 2, JSON.stringify(etat));
      ok(`${E.menu} : pas de second titre sous celui du panneau central`, !etat.titre, JSON.stringify(etat));
      ok(`${E.menu} : habillé au style de Prestige`, etat.habille, JSON.stringify(etat));

      const total = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' gridpanel')[0].getStore().getTotalCount(), X);
      const enBase = +q(`SELECT COUNT(*) FROM ${E.table} WHERE UPPER(status) = 'ENABLE'`);
      ok(`${E.menu} : total de la liste = base (${enBase})`, total === enBase, total + ' / ' + enBase);

      for (const [w, h] of TAILLES) {
        await p.setViewportSize({ width: w, height: h });
        await p.waitForTimeout(900);
        const d = await Z.controler(p, X, { lignesMin: 2 });
        ok(`[${w}x${h}] ${E.menu} : aucune zone écrasée, coupée ou recouverte, aucun titre de colonne coupé`, d.length === 0, Z.resume(d));
        /* boutons du haut et barre de pages : visibles et premiers sous le pointeur a leur centre */
        const boutons = await p.evaluate((x) => {
          const e = Ext.ComponentQuery.query(x)[0];
          const liste = e.query('button').filter((c) => c.isVisible(true) && (c.text || c.tooltip || c.itemId));
          return liste.map((c) => {
            const r = c.getEl().dom.getBoundingClientRect();
            const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { b: c.text || c.itemId || c.tooltip, libre: !!el && c.getEl().dom.contains(el), dedans: r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth };
          });
        }, X);
        const mal = boutons.filter((x) => !x.libre || !x.dedans);
        ok(`[${w}x${h}] ${E.menu} : boutons et barre de pages visibles et cliquables (${boutons.length})`, boutons.length > 0 && mal.length === 0, JSON.stringify(mal));
        /* molette jusqu'a la derniere ligne de la page */
        const fin = await p.evaluate((x) => {
          const g = Ext.ComponentQuery.query(x + ' gridpanel')[0], v = g.getView().getEl().dom;
          const lignes = v.querySelectorAll('.x-grid-row');
          return { n: lignes.length, centre: (() => { const r = v.getBoundingClientRect(); return [r.left + r.width / 2, r.top + Math.min(r.height / 2, 60)]; })() };
        }, X);
        if (fin.n > 0) {
          await p.mouse.move(fin.centre[0], fin.centre[1]);
          for (let i = 0; i < 8; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(80); }
          const derniere = await p.evaluate((x) => {
            const g = Ext.ComponentQuery.query(x + ' gridpanel')[0], v = g.getView().getEl().dom;
            const lignes = v.querySelectorAll('.x-grid-row'), l = lignes[lignes.length - 1].getBoundingClientRect(), r = v.getBoundingClientRect();
            return { visible: l.bottom <= r.bottom + 1 && l.top >= r.top - 1 && l.bottom <= window.innerHeight };
          }, X);
          ok(`[${w}x${h}] ${E.menu} : molette jusqu'à la dernière ligne, entièrement visible`, derniere.visible, JSON.stringify(derniere));
        }
      }

      /* page suivante puis precedente, par les fleches de la barre de pages (a 1280 x 600) */
      await p.setViewportSize({ width: 1280, height: 600 });
      await p.waitForTimeout(700);
      const pages = await p.evaluate((x) => { const s = Ext.ComponentQuery.query(x + ' gridpanel')[0].getStore(); return Math.ceil(s.getTotalCount() / s.pageSize); }, X);
      if (pages > 1) {
        const cliquerFleche = async (id) => {
          const c = await p.evaluate(([x, id]) => { const r = Ext.ComponentQuery.query(x + ' pagingtoolbar')[0].down('#' + id).getEl().dom.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [X, id]);
          await p.mouse.click(c[0], c[1]);
          await p.waitForFunction((x) => !Ext.ComponentQuery.query(x + ' gridpanel')[0].getStore().isLoading(), X, { timeout: 20000 });
          await p.waitForTimeout(300);
          return p.evaluate((x) => Ext.ComponentQuery.query(x + ' gridpanel')[0].getStore().currentPage, X);
        };
        const suivante = await cliquerFleche('next');
        const precedente = await cliquerFleche('prev');
        ok(`${E.menu} : page suivante puis précédente`, suivante === 2 && precedente === 1, suivante + ' / ' + precedente);
      } else {
        ok(`${E.menu} : au moins deux pages pour le parcours (jeu d'essai)`, false, pages);
      }
    }
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
  } catch (x) {
    ok('Exécution sans exception', false, x.stack);
  } finally {
    await b.close();
    nettoyer();
    ok('Bilan : jeu d\'essai retiré, laboratoires et gammes revenus à leur état d\'avant', empreinte('laboratoire') === avant.labo && empreinte('gamme_produit') === avant.gamme, empreinte('laboratoire') + ' / ' + avant.labo);
  }
  const n = res.filter((r) => r.c).length;
  console.log('\n' + n + '/' + res.length + ' PASS');
  process.exit(n === res.length ? 0 : 1);
})();
