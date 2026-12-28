/* 28/12, point 5 : « Etat de stock », bouton « Masquer le stock » : la liste et le PDF n'ont plus aucune quantite.
 * Vrai parcours : clics sur le bouton et sur « Imprimer ». Rapprochement : PDF = base (articles et prix), et aucune
 * colonne de stock. Affiche de nouveau : comme avant. Parametre AFFICHER_STOCK a 0 : pas de bouton. Rien n'est ecrit,
 * sauf ce parametre, remis a la fin. Delai du PDF : plafond DELAI_MAX (3 s, toutes pages). */
const { execFileSync } = require('child_process');
const A = require('../audits/commun');
const { ok, q, exec } = A;
const C = require('../ligne-comptant/commun');
const { fichierEdition } = require('../support/editions');
const texte = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/[\u00a0\u202f]/g, ' ');
const STOCK = ['Stock rayon', 'Stock réserve', 'Stock total'];
(async () => {
  const s = await A.connecter(), p = s.p;
  const avant = q("SELECT IFNULL(str_VALUE, '') FROM t_parameters WHERE str_KEY = 'AFFICHER_STOCK'");
  const m = q("SELECT CONCAT_WS('|', m.str_VALUE, s.str_DESCRIPTION) FROM t_sous_menu s JOIN t_menu m ON m.lg_MENU_ID = s.lg_MENU_ID WHERE s.str_COMPOSANT = 'etatstock' AND s.str_Status = 'enable' LIMIT 1").split('|');
  const ouvrir = async () => { await C.vues.ouvrirMenu(p, m[0], m[1]);
    await p.waitForFunction(() => { const g = Ext.getCmp('GridEtatStockID'); return g && g.rendered && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 90000 }); await p.waitForTimeout(600); };
  const etat = () => p.evaluate(() => { const g = Ext.getCmp('GridEtatStockID'), v = (id) => { const b = g.down(id); return b && b.isVisible(true); };
    const t = g.down('#basculeStock');
    return { colonnes: g.query('gridcolumn').filter((c) => c.isVisible()).map((c) => c.text), bouton: v('#basculeStock'), libelle: t.getText(), reserve: v('#imprimerReserve'),
      dedans: !t.isVisible(true) || (t.getEl().getRight() <= window.innerWidth && t.getEl().getBottom() <= window.innerHeight), lignes: g.getStore().getCount() }; });
  const clic = (sel) => p.evaluate((x) => Ext.getCmp('GridEtatStockID').down(x).getEl().dom.id, sel).then((id) => p.click('#' + id)).then(() => p.waitForTimeout(500));
  const imprimer = async () => { await p.evaluate(() => { window.__u = []; window.open = (u) => { window.__u.push(u); return null; }; }); await clic('button[text=Imprimer]'); return p.evaluate(() => window.__u); };
  try {
    exec("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = 'AFFICHER_STOCK'");
    await p.setViewportSize({ width: 1280, height: 600 });
    await ouvrir();
    const a = await etat();
    ok('À l\'ouverture : stock affiché, bouton « Masquer le stock » visible à 1280×600', STOCK.every((c) => a.colonnes.includes(c)) && a.bouton && a.dedans && a.libelle === 'Masquer le stock', JSON.stringify(a));
    const u0 = await imprimer();
    ok('Stock affiché : « Imprimer » ouvre l\'édition habituelle', u0.length === 1 && /ws_etatstock_pdf/.test(u0[0]), u0.join());
    await clic('#basculeStock');
    const b = await etat();
    ok('Masqué : plus aucune colonne de stock, les autres restent', !STOCK.some((c) => b.colonnes.includes(c)) && b.colonnes.length === a.colonnes.length - 3 && b.lignes === a.lignes, b.colonnes.join(', '));
    ok('Masqué : le bouton propose « Afficher le stock », l\'édition qui détaille la réserve disparaît', b.libelle === 'Afficher le stock' && b.bouton && b.dedans && !b.reserve, JSON.stringify([b.libelle, b.reserve]));
    /* recherche puis page 2 : le masquage tient */
    const [mot] = q("SELECT LEFT(str_NAME, 2) FROM t_famille f JOIN t_famille_stock k ON k.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND k.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' GROUP BY 1 HAVING COUNT(*) BETWEEN 60 AND 300 ORDER BY COUNT(*) DESC LIMIT 1").split(/\r?\n/);
    await p.click('#rechecher-inputEl'); await p.keyboard.type(mot); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
    await p.evaluate(() => Ext.getCmp('GridEtatStockID').down('pagingtoolbar').moveNext()); await p.waitForTimeout(2000);
    ok('Recherche et page suivante : le stock reste masqué', !STOCK.some((c) => b.colonnes.includes(c)) && !(await etat()).colonnes.some((c) => STOCK.includes(c)));
    const u = await imprimer();
    ok('Masqué : « Imprimer » ouvre l\'édition sans stock, avec les mêmes filtres', u.length === 1 && /pdf-masque\?/.test(u[0]) && u[0].includes('search_value=' + encodeURIComponent(mot)), u.join());
    const t0 = Date.now(), r = await p.evaluate((x) => fetch(x).then((f) => ({ u: f.url, s: f.status })), u[0]), ms = Date.now() - t0;
    const pdf = texte(fichierEdition(r.u));
    ok('Délai du PDF : ' + ms + ' ms', ms <= Number(process.env.DELAI_MAX || 3000));
    /* tous les articles du resultat, page par page, contre le PDF */
    const L = await p.evaluate(async (x) => { const o = []; for (let i = 0; i < 40; i++) { const j = await (await fetch('../api/v1/etat-stock?search_value=' + encodeURIComponent(x) + '&start=' + o.length + '&limit=50&page=' + (i + 1))).json(); if (!j.results.length) { break; } o.push(...j.results); if (o.length >= j.total) { break; } } return o; }, mot);
    const nb = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '[ .,]?');
    const manque = L.filter((l) => !new RegExp('\\b' + l.int_CIP + '\\b[^\\n]*\\s' + nb(Number(l.int_NUMBER_ENTREE)) + '\\s+' + nb(Number(l.int_PRICE)) + '\\s*$', 'm').test(pdf));
    ok('PDF = liste : ' + L.length + ' articles, prix d\'achat et de vente en fin de ligne (donc aucun stock derrière)', L.length > 50 && !manque.length && pdf.includes(L.length + ' article(s)'), manque.slice(0, 3).map((l) => l.int_CIP).join());
    ok('PDF : ses titres de colonne ne parlent pas de stock', !/Stock rayon|Stock réserve|Stock total|\bStock\b(?! MASQU)/i.test(pdf.replace(/STOCK MASQUÉ/g, '')), '');
    await clic('#basculeStock');
    const c = await etat();
    ok('Affiché de nouveau : exactement comme à l\'ouverture', JSON.stringify(c.colonnes) === JSON.stringify(a.colonnes) && c.reserve && c.libelle === 'Masquer le stock');
    exec("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = 'AFFICHER_STOCK'");
    await p.reload(); await p.waitForTimeout(6000); await ouvrir();
    ok('Stock déjà caché par le paramétrage : pas de bouton', !(await etat()).bouton);
    ok('Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally {
    exec("UPDATE t_parameters SET str_VALUE = '" + avant + "' WHERE str_KEY = 'AFFICHER_STOCK'"); await s.b.close(); process.exit(A.bilan() ? 1 : 0);
  }
})();
