/* MENU PHARMACIEN > « Chiffre d'affaire famille » (statfamilleartveto) : LENTEUR ET COMPARAISON (02/01/2027).
 *
 * Sur la base d'une officine (1 million de ventes), l'ecran relisait toute l'annee une fois par famille.
 *  A. onglet « Statistique famille », dernier mois complet saisi au clavier puis Rechercher : moins de 8 s ; une ligne par
 *     famille ; TTC, HT, achat et marge de CHAQUE famille, cumul de l'annee et totaux du bas = base (SQL independant) ;
 *  B. impression de ce mois : reponse en moins de 12 s, fichier PDF ;
 *  C. onglet « Comparaison » : rien n'est demande avant son ouverture ; 3 et 6 mois, 2 et 3 annees : colonnes attendues,
 *     chaque valeur de chaque famille et le total = base, ecart et evolution recalcules, moins de 15 s ;
 *     periode en cours ajoutee sur demande, hors de l'evolution ; montant achat ; filtres emplacement et recherche ;
 *     dernier mois de la comparaison = onglet « Statistique famille » ligne par ligne ;
 *  D. ergonomie a 1280 x 600 : boutons dans l'ecran, sur une ligne, libelles entiers ; aucune erreur JavaScript.
 *  F. declare dans correctifs-affichage.js (ecrans colles et style de Prestige) : l'ecran occupe toute la zone de contenu,
 *     les totaux du bas et la derniere ligne restent accessibles a 1280 x 600, dans les deux onglets.
 * Le droit du menu est donne le temps du test (marque E2E-ACCORD) puis retire. Aucune autre ecriture.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { fichierEdition } = require('../support/editions');
const { connexion, ouvrirEcran, menuParent, libelleMenu, cliquer, saisir, choisir } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const lignes = (s) => { const t = sql(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const droit = require('../support/privilege-essai')(sql, sql, ENV_E2E.LOGIN, 'P_SM_STATISTIQUE_FAMILLE_DEUX');
const EMP = sql("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const X = 'statfamilleartveto', G = X + ' #familleStatVetoGrid', C = 'comparaisonfamilleveto';
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const fr = (s) => s.split('-').reverse().join('/');
const NOW = new Date(), AN = NOW.getFullYear(), M = NOW.getMonth();
/** periodes attendues, calculees sans le serveur */
const moisDe = (i) => [iso(new Date(AN, M - i, 1)), iso(new Date(AN, M - i + 1, 1))];
const anDe = (i) => [(AN - i) + '-01-01', (AN - i + 1) + '-01-01'];
const suite = (f, n, enCours) => Array.from({ length: n + (enCours ? 1 : 0) }, (_, k) => f(n - k));
const base = (debut, fin, plus) => lignes(`SELECT fa.str_CODE_FAMILLE, SUM(d.int_PRICE), SUM(d.int_PRICE) - SUM(d.montantTva), SUM(d.prixAchat * d.int_QUANTITY)`
  + ` FROM t_preenregistrement p STRAIGHT_JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID`
  + ` JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID`
  + ` WHERE p.dt_UPDATED >= '${debut}' AND p.dt_UPDATED < '${fin}' AND u.lg_EMPLACEMENT_ID = '${EMP}' AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0`
  + ` AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID <> '5'` + (plus || '') + ' GROUP BY fa.lg_FAMILLEARTICLE_ID')
  .reduce((o, l) => { o[l[0]] = { ttc: +l[1], ht: +l[2], achat: +l[3], marge: l[2] - l[3] }; return o; }, {});
/** cas rares joues sur la copie de base : lignes d'origine gardees dans une table du test, remises meme apres une coupure */
function remettreRares() {
  sql('CREATE TABLE IF NOT EXISTS zze2e_veto_rares (genre VARCHAR(10), id VARCHAR(40), valeur VARCHAR(255));'
    + " UPDATE t_famille f JOIN zze2e_veto_rares z ON z.genre = 'article' AND z.id = f.lg_FAMILLE_ID SET f.lg_FAMILLEARTICLE_ID = z.valeur;"
    + " UPDATE t_famillearticle a JOIN zze2e_veto_rares z ON z.genre = 'code' AND z.id = a.lg_FAMILLEARTICLE_ID SET a.str_CODE_FAMILLE = z.valeur;"
    + ' DROP TABLE zze2e_veto_rares;');
}
const TTC = 'MONTANT NET TTC', HT = 'MONTANT NET HT', MARGE = 'MARGE NET', PART = 'POURCENTAGE TOTAL';
const memoire = {};
const baseDe = (p, plus) => { const k = p.join() + (plus || ''); memoire[k] = memoire[k] || base(p[0], p[1], plus); return memoire[k]; };
const somme = (o, m) => Object.values(o).reduce((s, x) => s + x[m], 0);

(async () => {
  remettreRares(); droit.reprendre();
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const p = await ctx.newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  const demandes = []; p.on('request', (r) => { if (/veto\/comparaison/.test(r.url())) { demandes.push(r.url()); } });
  try {
    if (sql("SELECT COUNT(*) FROM t_privilege WHERE str_NAME = 'P_SM_STATISTIQUE_FAMILLE_DEUX'") !== '0') { droit.accorder(); }
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    /* menu present seulement chez les officines qui l'ont demande : ailleurs, l'ecran est ouvert par son composant */
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 30000 });
    const AU_MENU = sql("SELECT COUNT(*) FROM t_sous_menu WHERE str_COMPOSANT = '" + X + "' AND str_Status = 'enable'") !== '0';
    ok('A. Entrée de menu ' + (AU_MENU ? 'visible avec le droit' : 'absente de cette base'), !!(await menuParent(p, X)) === AU_MENU);
    const ouverture = p.waitForResponse((r) => /statfamillearticle\/veto\?/.test(r.url()), { timeout: 600000 });
    const t0 = Date.now();
    await ouvrirEcran(p, await menuParent(p, X), await libelleMenu(p, X, 'Chiffre d\'affaire famille'), X);
    await ouverture;
    ok('A. L\'écran s\'ouvre et se remplit en moins de 8 s (jour courant)', Date.now() - t0 < 8000, (Date.now() - t0) + ' ms');
    const MOIS = moisDe(1), dernier = iso(new Date(AN, M, 0));
    await p.waitForTimeout(500);
    await saisir(p, X + ' #dtStart', fr(MOIS[0])); await saisir(p, X + ' #dtEnd', fr(dernier));
    const rep = p.waitForResponse((r) => /statfamillearticle\/veto\?/.test(r.url()) && r.url().includes('dtStart=' + MOIS[0]) && r.url().includes('dtEnd=' + dernier), { timeout: 600000 });
    let t = Date.now(); await cliquer(p, X + ' #rechercher'); const json = JSON.parse(await (await rep).text()); let ms = Date.now() - t;
    ok('A. Mois ' + MOIS[0] + ' : moins de 8 s', ms < 8000, ms + ' ms');
    await p.waitForFunction((g) => !Ext.ComponentQuery.query(g)[0].getStore().isLoading(), G); await p.waitForTimeout(300);
    const ecran = await p.evaluate(([g, x]) => ({ l: Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => ({ code: r.get('code'), ttc: r.get('MONTANT NET TTC'), ht: r.get('MONTANT NET HT'), achat: r.get('VALEUR ACHAT'), marge: r.get('MARGE NET') })),
      bas: ['montantTtc', 'montantNet', 'montantAchat', 'marge'].map((i) => Number(Ext.ComponentQuery.query(x + ' #' + i)[0].getValue())) }), [G, X]);
    const B = baseDe(MOIS), cumul = baseDe([MOIS[0].slice(0, 4) + '-01-01', (+MOIS[0].slice(0, 4) + 1) + '-01-01']);
    const faux = ecran.l.filter((l) => !B[l.code] || ['ttc', 'ht', 'achat', 'marge'].some((m) => B[l.code][m] !== l[m]));
    ok('A. Chaque famille : TTC, HT, achat et marge = base (' + ecran.l.length + ' familles)', ecran.l.length > 1 && ecran.l.length === Object.keys(B).length && !faux.length, JSON.stringify(faux[0]));
    ok('A. Totaux du bas = base', ['ttc', 'ht', 'achat', 'marge'].every((m, i) => somme(B, m) === ecran.bas[i]), ecran.bas.join(' '));
    const route = (suite) => p.evaluate(async (u) => (await fetch('../api/v1/statfamillearticle/veto?' + u)).json(), 'dtStart=' + MOIS[0] + '&dtEnd=' + dernier + suite);
    const complet = await route('');
    ok('A. L\'écran ne fait pas calculer le cumul qu\'il n\'affiche pas ; tout le reste est identique à la réponse complète', json.data.every((l, i) => l.montantCumulTTC === 0 && ['code', TTC, HT, 'VALEUR ACHAT', MARGE, PART, 'MARGE POURCENTAGE', 'montantRemise', 'montantTva'].every((k) => l[k] !== undefined && l[k] === complet.data[i][k])) && JSON.stringify(json.metaData) === JSON.stringify(complet.metaData));
    const cf = complet.data.filter((l) => l.montantCumulTTC !== cumul[l.code].ttc || l.montantCumulHT !== cumul[l.code].ht || l.montantCumulAchat !== cumul[l.code].achat);
    ok('A. Cumul de l\'année de chaque famille = base', !cf.length, JSON.stringify(cf[0]));

    /* F. presentation */
    const cadre = (grille) => p.evaluate(([x, g]) => { const e = Ext.ComponentQuery.query(x)[0], b = (c) => c.el.dom.getBoundingClientRect(), z = e.ownerCt.body ? e.ownerCt.body.dom.getBoundingClientRect() : b(e.ownerCt), r = b(e), q = Ext.ComponentQuery.query(g)[0], v = q.getView().el.dom;
      v.scrollTop = v.scrollHeight; const n = q.getView().getNodes(), d = n[n.length - 1].getBoundingClientRect(), vr = v.getBoundingClientRect();
      const o = { vide: [r.left - z.left, r.top - z.top, z.right - r.right, z.bottom - r.bottom].map(Math.round), bas: Math.round(r.bottom), derniere: d.bottom <= vr.bottom + 1 && vr.bottom <= innerHeight, totaux: Array.from(q.el.dom.querySelectorAll('.x-toolbar, .x-docked-summary')).filter((t) => t.offsetHeight).every((t) => t.getBoundingClientRect().bottom <= innerHeight) };
      v.scrollTop = 0; return o; }, [X, grille]);
    const colle = (c) => c.vide.every((v) => v >= -1 && v <= 12) && c.bas <= 600 && c.derniere && c.totaux;
    ok('F. Écran déclaré dans correctifs-affichage.js (collé et style de Prestige)', await p.evaluate((x) => PrestigeAffichage.ECRANS_COLLES.includes(x) && PrestigeAffichage.ECRANS_STYLE_VENTE.includes(x), X));
    let c = await cadre(G); ok('F. « Statistique famille » : toute la zone occupée, totaux et dernière ligne accessibles', colle(c), JSON.stringify(c));
    await p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/stat-famille-veto-' + ENV_E2E.BASE + '.png' });

    /* B. impression : adresse captee au clic, lue avec la session (le navigateur sans fenetre telecharge les PDF) */
    const onglet = ctx.waitForEvent('request', { predicate: (r) => /STAT_FAMILLE_ARTICLE_VETO/.test(r.url()), timeout: 60000 });
    await cliquer(p, X + ' #imprimer'); const url = (await onglet).url();
    t = Date.now(); const pdf = await ctx.request.get(url, { timeout: 120000, maxRedirects: 0 }); ms = Date.now() - t;
    const fichier = fichierEdition(pdf.headers().location || ''); let texte = '';
    try { texte = execFileSync('pdftotext', ['-enc', 'UTF-8', '-raw', fichier, '-'], { encoding: 'utf8' }).replace(/[\u00a0\u202f]/g, ' '); } catch (x) { texte = ''; }
    ok('B. Impression du mois : PDF écrit en moins de 12 s', texte.length > 100 && ms < 12000, ms + ' ms, ' + fichier);
    /* le bloc d'une famille va de « code libelle » jusqu'a la famille suivante : ses montants y sont, et pas ailleurs */
    const plat = texte.replace(/\s+/g, ' '), debuts = complet.data.map((l) => plat.indexOf(' ' + l.code + ' ' + l.libelle.replace(/\s+/g, ' ').trim() + ' '));
    const absents = complet.data.filter((l, i) => { const fin = debuts.filter((d) => d > debuts[i]).sort((x, y) => x - y)[0] || plat.length, bloc = plat.slice(debuts[i], fin).replace(/[ .,]/g, '');
      return debuts[i] < 0 || [l[TTC], l[HT], l['VALEUR ACHAT'], l[MARGE], l.montantCumulTTC, l.montantCumulHT, l.montantCumulAchat].some((v) => !bloc.includes(String(v))); });
    ok('B. PDF : TTC, HT, achat, marge et cumul annuel sur la ligne de chaque famille = base', !absents.length, absents.length + ' ' + JSON.stringify(absents[0] || ''));
    for (const o of ctx.pages()) { if (o !== p) { await o.close(); } }

    /* C. comparaison */
    ok('C. Aucun calcul de comparaison avant l\'ouverture de l\'onglet', demandes.length === 0, demandes.length);
    const attendre = (action, morceau) => { const r = p.waitForResponse((x) => /veto\/comparaison/.test(x.url()) && x.url().includes(morceau), { timeout: 600000 });
      const d = Date.now(); return action().then(() => r).then(() => p.waitForFunction((c) => { const g = Ext.ComponentQuery.query(c)[0]; return !g.enCharge && g.reponse; }, C)).then(() => p.waitForTimeout(250)).then(() => Date.now() - d - 250); };
    const lire = () => p.evaluate((c) => { const g = Ext.ComponentQuery.query(c)[0]; const s = g.getView().el.down('.x-grid-row-summary', true);
      return { cols: g.headerCt.getGridColumns().map((x) => x.text), l: g.getStore().getRange().map((r) => r.data),
        total: s ? Array.from(s.querySelectorAll('.x-grid-cell-inner')).map((x) => x.textContent.trim()) : [],
        mal: g.getView().getNodes().map((n) => Array.from(n.querySelectorAll('.x-grid-cell-inner')).slice(2).map((x) => x.textContent.trim()).filter((x) => !/^[+-]?\d{1,3}(\.\d{3})*$|^[+-]?\d{1,3}(\.\d{3})*,\d %$|^—$/.test(x))).reduce((a, x) => a.concat(x), []), note: g.down('#cmpNote').el.dom.textContent }; }, C);
    const nb = (x) => Number(String(x).replace(/[^\d-]/g, ''));
    const verifier = (titre, e, periodes, enCours, mesure, plus) => {
      const bases = periodes.map((q) => baseDe(q, plus)), codes = [...new Set([].concat(...bases.map((o) => Object.keys(o))))];
      const v = (code, i) => (bases[i][code] ? bases[i][code][mesure] : 0), der = periodes.length - (enCours ? 2 : 1);
      const ko = e.l.filter((l) => periodes.some((_, i) => l['p' + i] !== v(l.code, i)) || l.ecart !== v(l.code, der) - v(l.code, der - 1)
        || l.pct !== (v(l.code, der - 1) === 0 ? null : Math.round((v(l.code, der) - v(l.code, der - 1)) * 1000 / Math.abs(v(l.code, der - 1))) / 10));
      ok(titre + ' : milliers séparés partout, montants négatifs compris', !e.mal.length, e.mal.slice(0, 4).join(' '));
      const tot = periodes.map((_, i) => somme(bases[i], mesure));
      ok(titre + ' : ' + periodes.length + ' colonnes, chaque famille, écart et évolution = base', e.l.length === codes.length && e.cols.length === periodes.length + 4 && !ko.length,
        e.l.length + '/' + codes.length + ' ' + e.cols.join(' | ') + ' ' + JSON.stringify(ko[0]));
      ok(titre + ' : ligne TOTAL = base', tot.every((x, i) => nb(e.total[2 + i]) === x) && nb(e.total[2 + tot.length]) === tot[der] - tot[der - 1], e.total.join(' | '));
    };
    ms = await attendre(() => p.click('.x-tab:has-text("Comparaison")'), 'periode=MOIS_3');
    let e = await lire(); ok('C. 3 mois : moins de 15 s', ms < 15000, ms + ' ms'); verifier('C. 3 derniers mois', e, suite(moisDe, 3), false, 'ttc');
    const ecarts = e.l.filter((l) => (ecran.l.find((x) => x.code === l.code) || { ttc: 0 }).ttc !== l.p2);
    ok('C. Dernier mois de la comparaison = onglet « Statistique famille », ligne par ligne', !ecarts.length, JSON.stringify(ecarts[0]));
    for (const [cle, f, n] of [['MOIS_6', moisDe, 6], ['ANS_2', anDe, 2], ['ANS_3', anDe, 3]]) {
      ms = await attendre(() => cliquer(p, C + ' #cmp' + cle), 'periode=' + cle); e = await lire();
      ok('C. ' + cle + ' : moins de 15 s', ms < 15000, ms + ' ms'); verifier('C. ' + cle, e, suite(f, n), false, 'ttc');
      if (cle === 'ANS_3') { ok('C. Les années sont nommées, la note dit ce qui est comparé', e.cols.slice(2, 5).join() === [AN - 3, AN - 2, AN - 1].join() && e.note.includes(AN - 1) && e.note.includes(AN - 2), e.note); }
      if (cle === 'MOIS_6') {
        c = await cadre(C); ok('F. « Comparaison » : toute la zone occupée, TOTAL et dernière ligne accessibles', colle(c), JSON.stringify(c));
        const d = await p.evaluate((c) => { const g = Ext.ComponentQuery.query(c)[0]; return { b: g.query('button').concat(g.query('combobox')).filter((x) => x.el && x.isVisible(true)).map((x) => { const r = x.el.dom.getBoundingClientRect(), i = x.btnInnerEl ? x.btnInnerEl.dom : null; return { t: x.text || x.itemId, d: r.right, y: r.top, coupe: i ? i.scrollWidth > i.clientWidth + 1 : false }; }),
          bas: g.getView().el.dom.getBoundingClientRect().bottom, titres: g.headerCt.getGridColumns().filter((x) => x.textEl.dom.scrollWidth > x.textEl.dom.clientWidth + 1).map((x) => x.text) }; }, C);
        ok('D. 1280 x 600 : boutons et listes dans l\'écran, libellés et titres entiers', d.b.every((x) => x.d <= 1280 && !x.coupe) && !d.titres.length, JSON.stringify(d).slice(0, 280));
        await p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/comparaison-veto-6-mois.png' });
      }
    }
    await p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/comparaison-veto-3-ans.png' });
    await attendre(() => p.click('label:has-text("Ajouter la période en cours")'), 'enCours=true'); e = await lire();
    ok('C. Période en cours : ajoutée en dernier et annoncée', /en cours/.test(e.cols[5]), e.cols.join(' | ')); verifier('C. 3 ans et année en cours', e, suite(anDe, 3, true), true, 'ttc');
    await attendre(() => cliquer(p, C + ' #cmpMOIS_3'), 'periode=MOIS_3'); e = await lire(); verifier('C. 3 mois et mois en cours', e, suite(moisDe, 3, true), true, 'ttc');
    await attendre(() => p.click('label:has-text("Ajouter la période en cours")'), 'enCours=false');
    const avant = demandes.length; await choisir(p, C + ' #cmpMesure', 'Valeur achat'); await p.waitForTimeout(400); e = await lire();
    ok('C. Changer de montant ne relance pas de calcul', demandes.length === avant, demandes.length + '/' + avant); verifier('C. Valeur achat', e, suite(moisDe, 3), false, 'achat');
    await choisir(p, C + ' #cmpMesure', 'Marge brute'); await p.waitForTimeout(400); verifier('C. Marge brute', await lire(), suite(moisDe, 3), false, 'marge');
    await choisir(p, C + ' #cmpMesure', 'Brut TTC');
    const [ZONE, ZNOM] = lignes(`SELECT z.lg_ZONE_GEO_ID, z.str_LIBELLEE FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID`
      + ` JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID WHERE p.dt_UPDATED >= '${MOIS[0]}' AND p.dt_UPDATED < '${MOIS[1]}' GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1`)[0];
    await attendre(() => choisir(p, C + ' #cmpRayon', ZNOM), 'codeRayon=' + encodeURIComponent(ZONE)); verifier('C. Filtre emplacement', await lire(), suite(moisDe, 3), false, 'ttc', ` AND f.lg_ZONE_GEO_ID = '${ZONE}'`);
    await cliquer(p, C + ' #cmpRayon'); await p.waitForTimeout(300); await p.keyboard.press('Control+A');
    await attendre(() => p.keyboard.press('Delete'), 'codeRayon=&'); verifier('C. Emplacement effacé au clavier : tout revient', await lire(), suite(moisDe, 3), false, 'ttc');
    const CODE = Object.keys(B)[0]; await cliquer(p, C + ' #cmpQuery'); await p.waitForTimeout(300); await p.keyboard.type(CODE, { delay: 30 });
    await attendre(() => p.keyboard.press('Enter'), 'query=' + encodeURIComponent(CODE)); verifier('C. Recherche « ' + CODE + ' » + Entrée', await lire(), suite(moisDe, 3), false, 'ttc', ` AND (fa.str_CODE_FAMILLE LIKE '${CODE}%' OR fa.str_LIBELLE LIKE '${CODE}%')`);
    await cliquer(p, C + ' #cmpQuery'); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete');
    const [GROS, GNOM] = lignes(`SELECT g.lg_GROSSISTE_ID, g.str_LIBELLE FROM t_famille f JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1`)[0];
    await attendre(() => choisir(p, C + ' #cmpGrossiste', GNOM), 'codeGrossiste=' + encodeURIComponent(GROS)); verifier('C. Filtre grossiste', await lire(), suite(moisDe, 3), false, 'ttc', ` AND f.lg_GROSSISTE_ID = '${GROS}'`);
    await saisir(p, C + ' #cmpQuery', 'ZZE2EINCONNUE'); await attendre(() => cliquer(p, C + ' #cmpRechercher'), 'ZZE2EINCONNUE');
    ok('C. Aucune vente : message clair', /Aucune vente/.test(await p.evaluate((c) => Ext.ComponentQuery.query(c)[0].getView().el.dom.textContent, C)));
    await p.click('.x-tab:has-text("Statistique famille")'); await p.waitForTimeout(400);
    ok('D. Retour au premier onglet : lignes toujours là', await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].isVisible(true) && Ext.ComponentQuery.query(g)[0].getStore().getCount(), G) === ecran.l.length);
    await p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/stat-famille-veto.png' });
    /* E. articles vendus sans famille, puis deux familles sans code : remis a l'identique aussitot */
    const totalHt = somme(B, 'ht');
    sql(`CREATE TABLE zze2e_veto_rares (genre VARCHAR(10), id VARCHAR(40), valeur VARCHAR(255)); INSERT INTO zze2e_veto_rares SELECT 'article', f.lg_FAMILLE_ID, f.lg_FAMILLEARTICLE_ID`
      + ` FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE p.dt_UPDATED >= '${MOIS[0]}' AND p.dt_UPDATED < '${MOIS[1]}'`
      + ` AND p.str_STATUT = 'is_Closed' GROUP BY 2, 3 ORDER BY SUM(d.int_PRICE) DESC LIMIT 300; UPDATE t_famille f JOIN zze2e_veto_rares z ON z.id = f.lg_FAMILLE_ID SET f.lg_FAMILLEARTICLE_ID = NULL`);
    const sans = await route(''); const B2 = base(MOIS[0], MOIS[1]); remettreRares();
    const aff = (l) => ({ code: l.code, ht: l[HT], part: l[PART], attendu: B2[l.code] && B2[l.code].ht * 100 / totalHt });
    const parts = sans.data.filter((l) => l[HT] !== B2[l.code].ht || Math.abs(l[PART] - B2[l.code].ht * 100 / totalHt) >= 2); // part arrondie au centieme puis tronquee (29,07 -> 28) : regle d'origine gardee
    ok('E. 300 articles sans famille : non affichés, mais comptés dans le total dont chaque famille est une part', somme(B2, 'ht') < totalHt && !parts.length && sans.metaData.montantCumulHT === somme(B2, 'ht'), JSON.stringify(parts.slice(0, 2).map(aff)));
    const deux = Object.keys(B).slice(0, 2);
    sql(`CREATE TABLE zze2e_veto_rares (genre VARCHAR(10), id VARCHAR(40), valeur VARCHAR(255)); INSERT INTO zze2e_veto_rares SELECT 'code', lg_FAMILLEARTICLE_ID, str_CODE_FAMILLE FROM t_famillearticle WHERE str_CODE_FAMILLE IN ('${deux.join("','")}');`
      + ` UPDATE t_famillearticle a JOIN zze2e_veto_rares z ON z.id = a.lg_FAMILLEARTICLE_ID SET a.str_CODE_FAMILLE = NULL`);
    const nul = await route('').catch((x) => ({ erreur: x.message })); remettreRares();
    ok('E. Deux familles sans code : l\'écran se remplit quand même', nul.total === complet.total, nul.erreur || nul.total);
    ok('D. Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) { ok('Parcours sans exception', false, x.stack); await p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/stat-famille-veto-erreur.png' }).catch(() => {}); } finally {
    droit.reprendre(); remettreRares(); await b.close();
    ok('Droit temporaire retiré', sql("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE 'E2E-ACCORD-P_SM_STATISTIQUE%'") === '0');
  }
  const ko = res.filter((x) => !x.c).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0);
})();
