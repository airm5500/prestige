/* PLAN DU 29/11, POINT 7 : éditions de la réserve, par le vrai écran (Gestion des réserves > Suggestions, icône
 * « Imprimer » de la ligne).
 *  - « Suggestion réappro réserve » (suggestion à traiter, sens rayon -> réserve) : chaque produit sur UNE ligne du
 *    PDF : CIP, désignation, règle appliquée entière, stock, cible, dispo, proposée, retenue (photo du 29/11 : le mot
 *    « réserve » de la règle passait à la ligne) ; règles de longueurs variées, dont une très longue ;
 *  - « Compte rendu de traitement » (suggestion traitée) : colonne CODE GEO RESERVE après la désignation, lignes
 *    triées par code géo réserve (codes vides à la fin) ;
 *  - rapprochement PDF / base, ligne par ligne (CIP, code géo, quantités) ; délai d'affichage sous plafond ;
 *  - polices (journal de la capitale, 02/12 : « Century Gothic » absente de la caisse 5, PDF en échec) : le titre en
 *    « Century Gothic » sort en DejaVu Sans livrée dans le WAR, intégrée au PDF ; aucune police du poste n'est requise ;
 *  - aucune erreur JavaScript ; jeu d'essai retiré et codes géo des produits remis.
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
/* polices du PDF (pdffonts) : nom sans le prefixe de sous-ensemble, et « yes » si elle est integree au fichier */
const policesPdf = (f) => execFileSync('pdffonts', [f], { encoding: 'utf8' }).split(/\r?\n/).slice(2).filter(Boolean)
  .map((l) => { const c = l.trim().split(/\s+/); return { nom: c[0].replace(/^[A-Z]{6}\+/, ''), integree: c[c.length - 5] === 'yes' }; });
const textePdf = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
const PLAFOND_PDF_MS = 15000;
const MOI = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${MOI}'`);
const P = q(`SELECT f.lg_FAMILLE_ID, CAST(f.int_CIP AS CHAR), IFNULL(f.str_CODE_GEO_ARTICLE_RESERVE, '<NULL>') FROM t_famille f
  WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1
  ORDER BY f.lg_FAMILLE_ID LIMIT 5`).split('\n').map((l) => l.split('\t'));
/* codes geo reserve d'essai, volontairement dans le desordre ; le 4e produit n'en a pas */
const GEO = ['E2E-R-C3', 'E2E-R-A1', 'E2E-R-B7', '', 'E2E-R-A2'];
const REGLES = [
  'A la creation : rayon 772, seuil reserve 70. Le rayon depasse le seuil de 702 : on range 702 en reserve.',
  'A la creation : rayon 8, seuil reserve 4. Le rayon depasse le seuil de 4 : on range 4 en reserve.',
  "Quantite de 35 decidee par l'utilisateur. A la creation : rayon 1240, seuil reserve 150. Le rayon depasse le seuil de 1090 : on range 1090 en reserve.",
  'A la creation : rayon 39, seuil reserve 15. Le rayon depasse le seuil de 24 : on range 24 en reserve.',
  'A la creation : rayon 127, seuil reserve 20. Le rayon depasse le seuil de 107 : on range 107 en reserve.'];
const nettoyer = () => q("DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID IN ('E2E-P7-S', 'E2E-P7-C');"
  + " DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID IN ('E2E-P7-S', 'E2E-P7-C');");
const remettreGeo = () => P.forEach((x) => q(`UPDATE t_famille SET str_CODE_GEO_ARTICLE_RESERVE = ${x[2] === '<NULL>' ? 'NULL' : "'" + x[2].replace(/'/g, "''") + "'"} WHERE lg_FAMILLE_ID = '${x[0]}'`));

(async () => {
  let b = null;
  const err = [];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'p7-'));
  try {
    ok('Jeu d\'essai : 5 produits', P.length === 5, JSON.stringify(P.map((x) => x[1])));
    nettoyer();
    P.forEach((x, i) => q(`UPDATE t_famille SET str_CODE_GEO_ARTICLE_RESERVE = ${GEO[i] ? "'" + GEO[i] + "'" : "''"} WHERE lg_FAMILLE_ID = '${x[0]}'`));
    const ligne = (s, x, i, etat, deplacee) => `INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID,
      int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE, int_STOCK_RAYON, int_STOCK_RESERVE, int_SEUIL_DECLENCHEUR, int_CIBLE, int_DISPONIBLE, str_FORMULE, str_ETAT, dt_CREATED, dt_UPDATED)
      VALUES ('${s}-L${i}', '${s}', '${x[0]}', ${3 + i * 7}, ${2 + i * 5}, ${deplacee}, ${40 + i}, ${10 + i}, 5, ${15 + i}, ${10 + i}, '${REGLES[i].replace(/'/g, "''")}', '${etat}', NOW(), NOW());`;
    q(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, lg_EMPLACEMENT_ID, lg_USER_CREATEUR_ID, dt_CREATED, dt_UPDATED)
      VALUES ('E2E-P7-S', 'E2E-P7-S', 'RESERVE', 'MANUELLE', 'A_TRAITER', 'E2E', '${EMPL}', '${MOI}', NOW(), NOW()),
             ('E2E-P7-C', 'E2E-P7-C', 'RESERVE', 'MANUELLE', 'TRAITEE', 'E2E', '${EMPL}', '${MOI}', NOW(), NOW());`
      + P.map((x, i) => ligne('E2E-P7-S', x, i, 'PROPOSEE', 0)).join('') + P.map((x, i) => ligne('E2E-P7-C', x, i, 'TRAITEE', 2 + i * 5)).join(''));

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletSuggestions').tab.getId()));

    const imprimer = async (id) => {
      await p.waitForFunction((x) => { const g = Ext.getCmp('reservemanagerID').down('#ongletSuggestions'); return g.filtreInitialise && !g.getStore().isLoading() && g.getStore().findExact('lg_SUGGESTION_RESERVE_ID', x) >= 0; }, id, { timeout: 30000 });
      const icone = await p.evaluate((x) => { const g = Ext.getCmp('reservemanagerID').down('#ongletSuggestions'); const n = g.getView().getNode(g.getStore().findExact('lg_SUGGESTION_RESERVE_ID', x));
        const i = n.querySelectorAll('.sugg-actions .x-action-col-icon')[2]; i.id = i.id || 'e2e-p7-' + x; return i.id; }, id);
      const t0 = Date.now();
      const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 60000 }), p.click('#' + icone)]);
      await popup.waitForURL(/\.pdf/, { timeout: 60000 });
      const duree = Date.now() - t0;
      const corps = await lirePdf(ctx, popup.url());
      const f = path.join(dossier, id + '.pdf');
      fs.writeFileSync(f, corps);
      await popup.close();
      return { texte: textePdf(f), duree, polices: policesPdf(f) };
    };

    /* 1. suggestion a traiter : une ligne par produit */
    const s = await imprimer('E2E-P7-S');
    ok(`Suggestion réappro réserve : PDF affiché en ${s.duree} ms (plafond ${PLAFOND_PDF_MS} ms)`, s.duree <= PLAFOND_PDF_MS);
    ok('Suggestion réappro réserve : titre', /SUGGESTION REAPPRO RESERVE/.test(s.texte));
    const verifierPolices = (nom, x) => {
      ok(`${nom} : titre en DejaVu Sans livrée dans le WAR (au lieu de « Century Gothic » du poste)`,
        x.polices.some((y) => y.nom === 'DejaVuSans-BoldOblique'), JSON.stringify(x.polices));
      /* les 14 polices standard du PDF (Helvetica, Times, Courier...) sont fournies par tout lecteur : les autres doivent
       * etre integrees au fichier */
      const standard = (n) => /^(Helvetica|Times|Courier|Symbol|ZapfDingbats)/.test(n);
      ok(`${nom} : chaque police est intégrée au PDF ou standard du PDF, aucune « Century Gothic »`,
        x.polices.length > 0 && x.polices.every((y) => y.integree || standard(y.nom)) && !x.polices.some((y) => /Century|Gothic/i.test(y.nom)), JSON.stringify(x.polices));
    };
    verifierPolices('Suggestion réappro réserve', s);
    const lignesS = s.texte.split(/\r?\n/);
    /* la regle est entiere : tous ses mots, dans l'ordre, sur la ligne du produit et ses voisines (une regle tres longue
     * peut tenir sur deux lignes de sa case, police reduite) ; les quantites sont sur la ligne du produit */
    const dansLOrdre = (texte, mots) => { let k = 0; mots.forEach((m) => { if (k >= 0) { const j = texte.indexOf(m, k); k = j < 0 ? -1 : j + m.length; } }); return k >= 0; };
    P.forEach((x, i) => {
      const rangs = lignesS.map((y, k) => (y.indexOf(x[1]) >= 0 ? k : -1)).filter((k) => k >= 0);
      const r = rangs[0], bloc = rangs.length === 1 ? [lignesS[r - 1] || '', lignesS[r], lignesS[r + 1] || ''] : [];
      const mots = REGLES[i].split(/\s+/), finRegle = REGLES[i].slice(-25);
      const motsTrouves = bloc.length > 0 && (dansLOrdre(bloc[0] + ' ' + bloc[1], mots) || dansLOrdre(bloc[1] + ' ' + bloc[2], mots)
        || dansLOrdre(bloc.join(' '), mots));
      const ligne = bloc[1] || '', fin = ligne.lastIndexOf(mots[mots.length - 1]);
      ok(`Produit ${x[1]} : une seule ligne avec CIP, règle entière (« …${finRegle} »), stock, cible, dispo, proposée, retenue`,
        rangs.length === 1 && motsTrouves && fin >= 0
        && new RegExp(`\\b${40 + i}\\b.*\\b${15 + i}\\b.*\\b${10 + i}\\b.*\\b${3 + i * 7}\\b.*\\b${2 + i * 5}\\b`).test(ligne.slice(fin)),
        JSON.stringify(bloc));
    });
    ok('Aucune ligne de règle renvoyée seule à la ligne (« reserve. » isolé)', !lignesS.some((y) => /^\s*reserve\.\s*$/.test(y)));

    /* 2. compte rendu : colonne et tri par code geo reserve */
    const c = await imprimer('E2E-P7-C');
    ok(`Compte rendu : PDF affiché en ${c.duree} ms (plafond ${PLAFOND_PDF_MS} ms)`, c.duree <= PLAFOND_PDF_MS);
    verifierPolices('Compte rendu', c);
    const entete = c.texte.split('\n').find((y) => /DESIGNATION/.test(y)) || '';
    ok('Compte rendu : colonne CODE GEO RESERVE juste après DESIGNATION', /DESIGNATION\s+CODE GEO RESERVE\s+PROPOSEE/.test(entete), entete);
    const attendu = q(`SELECT CAST(f.int_CIP AS CHAR) FROM t_suggestion_reserve_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
      WHERE d.lg_SUGGESTION_RESERVE_ID = 'E2E-P7-C' ORDER BY CASE WHEN COALESCE(TRIM(f.str_CODE_GEO_ARTICLE_RESERVE), '') = '' THEN 1 ELSE 0 END,
      TRIM(f.str_CODE_GEO_ARTICLE_RESERVE), f.str_NAME`).split('\n');
    const ordrePdf = c.texte.split('\n').map((y) => (y.match(/^\s*(\d{7})\s/) || [])[1]).filter(Boolean);
    const geoTrie = P.map((x, i) => ({ cip: x[1], geo: GEO[i] })).sort((a, z) => (!a.geo) - (!z.geo) || a.geo.localeCompare(z.geo)).map((x) => x.cip);
    ok('Compte rendu : lignes triées par code géo réserve, code vide à la fin (PDF = base = tri attendu)',
      JSON.stringify(ordrePdf) === JSON.stringify(attendu) && JSON.stringify(attendu) === JSON.stringify(geoTrie), JSON.stringify({ ordrePdf, attendu, geoTrie }));
    P.forEach((x, i) => {
      const l = c.texte.split('\n').find((y) => y.indexOf(x[1]) >= 0) || '';
      ok(`Compte rendu, produit ${x[1]} : code géo « ${GEO[i] || '(vide)'} » et quantités proposée ${3 + i * 7}, retenue ${2 + i * 5}, déplacée ${2 + i * 5} sur sa ligne`,
        (GEO[i] ? l.indexOf(GEO[i]) >= 0 : !/E2E-R-/.test(l)) && new RegExp(`\\b${3 + i * 7}\\s+${2 + i * 5}\\s+${2 + i * 5}\\b`).test(l), l);
    });
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    try { nettoyer(); remettreGeo(); } catch (x) { ok('Nettoyage', false, x.message); }
    ok('Jeu d\'essai retiré, codes géo réserve remis', q("SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID LIKE 'E2E-P7-%'") === '0'
      && P.every((x) => q(`SELECT IFNULL(str_CODE_GEO_ARTICLE_RESERVE, '<NULL>') FROM t_famille WHERE lg_FAMILLE_ID = '${x[0]}'`) === x[2]));
    if (b) { await b.close(); }
    fs.rmSync(dossier, { recursive: true, force: true });
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
