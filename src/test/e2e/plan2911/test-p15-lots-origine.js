/* PLAN DU 29/11, POINT 15 : Gestion des commandes > Liste des lots, filtre « Origine » : Tous / BL / Saisie manuelle
 * fiche article. Par le vrai écran (liste déroulante, bouton Rechercher, pagination, bouton Imprimer).
 *  - jeu d'essai varié, daté d'aujourd'hui : 3 lots de BL (dont un BL précédé d'un espace, quantités et gratuits
 *    différents), 23 lots manuels (références nulles, vides ou faites d'espaces : plus d'une page de 20), 1 lot de
 *    commande sans BL (seulement dans « Tous ») ;
 *  - rapprochement écran / API / base : pour chaque origine, total de la pagination = nombre en base avec la même
 *    règle ; chaque ligne affichée a la bonne origine ; Tous = BL + manuel + commande sans BL ;
 *  - la page 2 garde le filtre ; « Rechercher » le garde ; quantités affichées = base (NUMBER = qté - gratuits) ;
 *  - PDF « Imprimer » : avec le filtre manuel, les lots manuels y sont et aucun lot de BL ; sans filtre (Tous),
 *    l'édition d'avant reste complète (aucune régression) ;
 *  - ergonomie à 1280×600 : la liste « Origine » et le bouton Imprimer tiennent dans la barre ; aucune fenêtre,
 *    aucune erreur JavaScript ; jeu d'essai retiré.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
/* corps du PDF ; quelques essais si le fichier n'est pas encore servi (banc a plusieurs domaines : le PDF est ecrit dans le
 * dossier de la configuration du poste, puis recopie dans celui du domaine d'essai) */
const lirePdf = async (ctx, url) => {
  for (let i = 0; ; i++) {
    const corps = await (await ctx.request.get(url)).body();
    if (corps.slice(0, 4).toString() === '%PDF' || i >= 20) { return corps; }
    await new Promise((r) => setTimeout(r, 300));
  }
};
const textePdf = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
const MOI = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const P = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' ORDER BY lg_FAMILLE_ID LIMIT 27").split('\n');
const BL = "COALESCE(TRIM(l.str_REF_LIVRAISON), '') <> ''";
const MAN = "COALESCE(TRIM(l.str_REF_LIVRAISON), '') = '' AND COALESCE(TRIM(l.str_REF_ORDER), '') = ''";
const JOUR = "l.dt_CREATED >= CURDATE() AND l.dt_CREATED < CURDATE() + INTERVAL 1 DAY";
const compte = (c) => Number(q(`SELECT COUNT(*) FROM t_lot l JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID WHERE ${JOUR}${c ? ' AND ' + c : ''}`));
const nettoyer = () => q("DELETE FROM t_lot WHERE int_NUM_LOT LIKE 'E2EP15-%'");
/* lots d'essai : [suffixe, ref BL, ref commande, quantite, gratuits] */
const LOTS = [['B1', "'E2EP15-BL1'", "'E2EP15C'", 7, 2], ['B2', "'E2EP15-BL2'", "'E2EP15C'", 12, 0], ['B3', "' E2EP15-BL3'", 'NULL', 1, 1],
  ['C1', 'NULL', "'E2EP15C2'", 4, 0]];
for (let i = 1; i <= 23; i++) { LOTS.push(['M' + i, ['NULL', "''", "'  '"][i % 3], ['NULL', "''", "' '"][(i + 1) % 3], i, i % 4]); }

(async () => {
  let b = null;
  const err = [];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'p15-'));
  try {
    nettoyer();
    q(LOTS.map((x, i) => `INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, int_NUMBER_GRATUIT, dt_CREATED, dt_UPDATED,
      str_REF_LIVRAISON, str_REF_ORDER, dt_PEREMPTION, str_STATUT, current_stock, int_QTY_VENDUE)
      VALUES ('E2EP15-${x[0]}', '${MOI}', '${P[i]}', 'E2EP15-${x[0]}', ${x[3]}, ${x[4]}, NOW(), NOW(), ${x[1]}, ${x[2]}, CURDATE() + INTERVAL 2 YEAR, 'enable', 0, 0);`).join(''));
    const nTous = compte(''), nBl = compte(BL), nMan = compte(MAN);
    ok(`Base : Tous (${nTous}) = BL (${nBl}) + manuel (${nMan}) + autres (${compte(`NOT (${BL}) AND NOT (${MAN})`)}) ; jeu présent`,
      nTous === nBl + nMan + compte(`NOT (${BL}) AND NOT (${MAN})`) && nBl >= 3 && nMan >= 23);

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    const requetes = [];
    p.on('request', (r) => { if (/lot\/listlot/.test(r.url())) { requetes.push(r.url()); } });
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'LotStockManager', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    ok('Menu « Liste des Lots » présent', !!menu, JSON.stringify(menu));
    await V.ouvrirEcran(p, menu ? menu[0] : '', menu ? menu[1] : '', 'LotStockManager');
    await p.waitForFunction(() => Ext.getCmp('LotGrid') && Ext.getCmp('origine_lot') && !Ext.getCmp('LotGrid').getStore().isLoading(), null, { timeout: 30000 });

    /* ergonomie : la barre tient dans 1280 */
    const barre = await p.evaluate(() => { const c = Ext.getCmp('origine_lot'), t = c.up('toolbar'), imp = t.down('button[text=Imprimer]');
      const bt = t.el.getBox(), bc = c.el.getBox(), bi = imp.el.getBox();
      return { combo: bc.right <= bt.right && c.isVisible(true), imprimer: bi.right <= bt.right + 1 && imp.isVisible(true), valeur: c.getRawValue() }; });
    ok('Ergonomie 1280×600 : liste « Origine » et bouton Imprimer visibles dans la barre ; « Tous » par défaut', barre.combo && barre.imprimer && barre.valeur === 'Tous', JSON.stringify(barre));

    const lireGrille = () => p.evaluate(() => { const s = Ext.getCmp('LotGrid').getStore();
      return { total: s.getTotalCount(), page: s.currentPage, lignes: s.getRange().map((r) => ({ id: r.get('lg_LOT_ID'), bl: r.get('REFBL'), cmde: r.get('REFCMDE'), n: r.get('NUMBER'), gt: r.get('NUMBERGT') })) }; });
    const attendre = () => p.waitForFunction(() => !Ext.getCmp('LotGrid').getStore().isLoading(), null, { timeout: 30000 });
    const renseigne = (x) => x != null && x.replace(/^ +| +$/g, '') !== '';
    const verifierPage = (g, origine, quoi) => {
      const mauvaises = g.lignes.filter((l) => (origine === 'BL' ? !renseigne(l.bl) : origine === 'MANUEL' ? (renseigne(l.bl) || renseigne(l.cmde)) : false));
      ok(`${quoi} : chaque ligne affichée est bien « ${origine} »`, mauvaises.length === 0 && g.lignes.length > 0, JSON.stringify(mauvaises.slice(0, 3)));
      const essai = g.lignes.filter((l) => /^E2EP15-/.test(l.id));
      ok(`${quoi} : quantités affichées = base (qté - gratuits, gratuits)`, essai.every((l) => { const x = LOTS.find((y) => 'E2EP15-' + y[0] === l.id); return l.n === x[3] - x[4] && l.gt === x[4]; }),
        JSON.stringify(essai.slice(0, 3)));
    };

    /* Tous */
    let g = await lireGrille();
    ok(`Tous : total affiché ${g.total} = base ${nTous}`, g.total === nTous);

    /* BL */
    await V.choisir(p, '#origine_lot', 'BL');
    await attendre();
    g = await lireGrille();
    ok(`BL : total affiché ${g.total} = base ${nBl}, page 1`, g.total === nBl && g.page === 1);
    verifierPage(g, 'BL', 'BL');
    ok('BL : les 3 lots de BL d\'essai affichés, aucun manuel ni lot de commande sans BL', ['B1', 'B2', 'B3'].every((s) => g.lignes.some((l) => l.id === 'E2EP15-' + s))
      && !g.lignes.some((l) => /^E2EP15-[MC]/.test(l.id)));
    ok('BL : la requête porte origine=BL', /origine=BL/.test(requetes[requetes.length - 1] || ''), requetes[requetes.length - 1]);

    /* Saisie manuelle : 2 pages */
    await V.choisir(p, '#origine_lot', 'Saisie manuelle');
    await attendre();
    g = await lireGrille();
    ok(`Manuel : total affiché ${g.total} = base ${nMan} (plus d'une page)`, g.total === nMan && nMan > 20);
    verifierPage(g, 'MANUEL', 'Manuel, page 1');
    const vus = new Set(g.lignes.map((l) => l.id));
    await p.click('#' + await p.evaluate(() => Ext.getCmp('LotGrid').down('pagingtoolbar').down('#next').getId()));
    await attendre();
    g = await lireGrille();
    ok(`Manuel, page 2 : le filtre est gardé (total ${g.total} = ${nMan}, page ${g.page})`, g.total === nMan && g.page === 2);
    verifierPage(g, 'MANUEL', 'Manuel, page 2');
    g.lignes.forEach((l) => vus.add(l.id));
    ok('Manuel : les 23 lots manuels d\'essai retrouvés sur les pages', LOTS.filter((x) => x[0][0] === 'M').every((x) => vus.has('E2EP15-' + x[0])) || nMan > 40,
      [...vus].filter((x) => /E2EP15/.test(x)).length);

    /* Rechercher garde le filtre */
    await V.cliquer(p, 'LotStockManager button[text=Rechercher]');
    await attendre();
    g = await lireGrille();
    ok('« Rechercher » garde le filtre manuel', g.total === nMan && /origine=MANUEL/.test(requetes[requetes.length - 1] || ''), requetes[requetes.length - 1]);

    /* PDF filtre manuel */
    const imprimer = async (nom) => {
      const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 60000 }), V.cliquer(p, 'LotStockManager button[text=Imprimer]')]);
      await popup.waitForURL(/\.pdf/, { timeout: 60000 });
      const corps = await lirePdf(ctx, popup.url());
      const f = path.join(dossier, nom + '.pdf');
      fs.writeFileSync(f, corps);
      await popup.close();
      return textePdf(f);
    };
    let t = await imprimer('manuel');
    const dansPdf = (txt, s) => new RegExp('E2EP15-' + s + '\\b').test(txt);
    ok('PDF (filtre manuel) : titre « saisie manuelle fiche article »', /saisie manuelle fiche article/i.test(t));
    ok('PDF (filtre manuel) : les 23 lots manuels présents', LOTS.filter((x) => x[0][0] === 'M').every((x) => dansPdf(t, x[0])), LOTS.filter((x) => x[0][0] === 'M' && !dansPdf(t, x[0])).map((x) => x[0]).join(','));
    ok('PDF (filtre manuel) : aucun lot de BL ni de commande', !['B1', 'B2', 'B3', 'C1'].some((s) => dansPdf(t, s)));
    const nPdfMan = Number(q(`SELECT COUNT(*) FROM t_lot l JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID WHERE DATE(l.dt_UPDATED) = CURDATE() AND ${MAN}`));
    const lignesEssai = t.split('\n').filter((y) => /E2EP15-/.test(y)).length;
    ok(`PDF (filtre manuel) : ${lignesEssai} lignes de lots d'essai, une par lot manuel (base : ${nPdfMan} lots manuels du jour)`, lignesEssai === 23 && nPdfMan >= 23);

    /* PDF Tous : edition d'avant, complete */
    await V.choisir(p, '#origine_lot', 'Tous');
    await attendre();
    g = await lireGrille();
    ok(`Retour à Tous : total ${g.total} = ${nTous}`, g.total === nTous);
    t = await imprimer('tous');
    /* « Tous » : l'edition d'avant, modele rp_ListLots du poste, inchange ; sa colonne Num.Lot (32 px) coupe les
     * numeros (« E2EP15-M1 » y devient « E2EP15 ») : les lots d'essai y sont comptes, une ligne chacun */
    const lignesTous = t.split(/\r?\n/).filter((y) => /\bE2EP15/.test(y) && /\d{2}\/\d{2}\/\d{4}/.test(y)).length;
    if (process.env.E2E_JSP_AUTRE_BASE === '1') {
      /* poste a deux bases (JSP sur une autre base que Payara) : l'edition d'avant passe par la connexion des JSP et ne
       * voit pas les lots d'essai ; seule l'edition elle-meme est verifiee */
      ok('PDF (Tous) : édition d\'avant (titre « Liste des Lots » sans filtre) ; lignes non comparables sur ce poste (JSP sur une autre base)',
        /Liste des Lots/.test(t) && !/saisie manuelle|\(BL\)/i.test(t));
    } else {
      ok(`PDF (Tous) : ${lignesTous} lignes de lots d'essai (attendu ${LOTS.length}), titre d'origine`, lignesTous === LOTS.length && !/saisie manuelle/i.test(t));
    }

    ok('Aucune fenêtre surgissante', await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    try { nettoyer(); } catch (x) { ok('Nettoyage', false, x.message); }
    ok('Jeu d\'essai retiré', q("SELECT COUNT(*) FROM t_lot WHERE int_NUM_LOT LIKE 'E2EP15-%'") === '0');
    if (b) { await b.close(); }
    fs.rmSync(dossier, { recursive: true, force: true });
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
