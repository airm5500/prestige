/* RETOUR DU 12/12, POINT 3 : « Etat de contrôle Achats », édition de contrôle des bons de livraison.
 *
 * Demande : une édition de contrôle par BL ; si plusieurs BL, regroupés par BL.
 * Réalisation : icône « CONTR. » sur chaque ligne (un BL) et bouton « Contrôle des BL » (BL cochés, dans l'ordre où
 * ils ont été cochés), PDF servi par l'API REST (v1/etat-control-bon/controle/pdf). Mêmes lignes et mêmes colonnes que
 * la fenêtre « Détail » (écart = comptage − stock), un total par BL, et un total général à partir de 2 BL.
 *
 * Jeu d'essai : quatre BL réels de la base d'essai, livrés le même jour, chez trois grossistes :
 *  - 20-567098 : 9 lignes contrôlées, écarts ;
 *  - 2535677547-VRI : 4 lignes contrôlées (autre grossiste) ;
 *  - 20-570917 : 7 lignes jamais contrôlées (comptage absent = 0) ;
 *  - 10-053833-00 : 1 ligne contrôlée sans écart.
 * Parcours à la souris (1366 x 768 ; boutons contrôlés aussi à 1280 x 600) :
 *  - période tapée, « Rechercher » ; bouton « Contrôle des BL » sans BL coché : bandeau d'information, aucun PDF ;
 *  - icône « CONTR. » d'un BL : un PDF, nommé d'après le BL ; rapprochement ligne par ligne PDF = fenêtre « Détail »
 *    du même BL = base (CIP, stock, comptage, écart, contrôlé), dans le même ordre, et ligne de total = somme ;
 *  - quatre BL cochés dans un ordre voulu, bouton « Contrôle des BL » : un seul PDF, une section par BL dans l'ordre
 *    coché, chaque section = ses lignes en base et seulement elles, total par BL, total général = somme des quatre ;
 *  - bilan : l'édition n'écrit rien (BL, lignes, contrôles, stock) ; aucune erreur JavaScript, aucune fenêtre.
 * Lancement seul : node src/test/e2e/achats/test-edition-controle-bl-1212.js
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, cliquer, saisirPeriode } = require('../outils/vues');
const { execFileSync } = require('child_process');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' })
  .replace(/\r/g, '').trim();
const lignesQ = (s) => q(s).split('\n').filter(Boolean).map((x) => x.split('\t'));
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }

const JOUR = '23/12/2025';
const REFS = ['20-567098', '2535677547-VRI', '20-570917', '10-053833-00'];
const BLS = REFS.map((ref) => { const r = lignesQ(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE str_REF_LIVRAISON = '${ref}' AND DATE(dt_DATE_LIVRAISON) = STR_TO_DATE('${JOUR}', '%d/%m/%Y')`);
  return { ref, id: r.length === 1 ? r[0][0] : null }; });
/* lignes attendues, dans l'ordre de la fenetre « Detail » : CIP, stock, comptage, ecart, controle */
const lignesBase = (id) => lignesQ(`SELECT f.int_CIP, IFNULL(d.int_INITSTOCK, 0), IFNULL(d.quantite_controle, 0), IF(d.\`checked\` > 0, 'Oui', 'Non')
  FROM t_bon_livraison_detail d LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_BON_LIVRAISON_ID = '${id}' ORDER BY d.lg_BON_LIVRAISON_DETAIL`)
  .map((l) => ({ cip: l[0], stock: Number(l[1]), comptage: Number(l[2]), ecart: Number(l[2]) - Number(l[1]), controle: l[3] }));
const empreinte = () => q(`SELECT CONCAT_WS('|', (SELECT GROUP_CONCAT(CONCAT_WS(',', lg_BON_LIVRAISON_ID, str_STATUT, dt_UPDATED) ORDER BY 1) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN ('${BLS.map((b) => b.id).join("','")}')),
  (SELECT GROUP_CONCAT(CONCAT_WS(',', lg_BON_LIVRAISON_DETAIL, IFNULL(quantite_controle, 'n'), IFNULL(\`checked\`, 'n'), dt_UPDATED) ORDER BY 1) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN ('${BLS.map((b) => b.id).join("','")}')),
  (SELECT SUM(s.int_NUMBER_AVAILABLE) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID IN (SELECT lg_FAMILLE_ID FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN ('${BLS.map((b) => b.id).join("','")}'))))`);

/* lecture d'une section du PDF : lignes dans l'ordre (CIP puis stock comptage ecart Oui|Non), puis la ligne de total */
function lireSection(texte, ref, attendues) {
  const lues = [];
  let curseur = 0;
  for (const a of attendues) {
    const i = texte.indexOf(a.cip, curseur);
    if (i < 0) { lues.push(null); continue; }
    const m = /\s(-?\d+)\s(-?\d+)\s(-?\d+)\s(Oui|Non)\b/.exec(texte.slice(i + a.cip.length, i + a.cip.length + 400));
    lues.push(m ? { cip: a.cip, stock: Number(m[1]), comptage: Number(m[2]), ecart: Number(m[3]), controle: m[4] } : { cip: a.cip });
    curseur = i + a.cip.length + (m ? m.index + m[0].length : 0);
  }
  const echap = ref.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
  const t = new RegExp('Total BL ' + echap + ' \\((\\d+) lignes?, (\\d+) contrôlées?\\)\\s(-?\\d+)\\s(-?\\d+)\\s(-?\\d+)').exec(texte);
  return { lues, total: t ? { lignes: Number(t[1]), controlees: Number(t[2]), stock: Number(t[3]), comptage: Number(t[4]), ecart: Number(t[5]) } : null };
}
const memeLigne = (a, b) => !!a && !!b && a.cip === b.cip && a.stock === b.stock && a.comptage === b.comptage && a.ecart === b.ecart && a.controle === b.controle;
const somme = (ls) => ({ lignes: ls.length, controlees: ls.filter((l) => l.controle === 'Oui').length, stock: ls.reduce((s, l) => s + l.stock, 0),
  comptage: ls.reduce((s, l) => s + l.comptage, 0), ecart: ls.reduce((s, l) => s + l.ecart, 0) });

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  const erreurs = [], dialogues = [], editions = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  ctx.on('request', (r) => { if (/etat-control-bon\/controle\/pdf/.test(r.url())) { editions.push(r.url()); } });
  await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
  /* edition : attend la reponse du PDF (onglet ouvert par l'ecran), le lit avec pdftotext, ferme l'onglet */
  const edition = async (action) => {
    const n0 = editions.length;
    const [rep] = await Promise.all([ctx.waitForEvent('response', { predicate: (r) => /etat-control-bon\/controle\/pdf/.test(r.url()), timeout: 30000 }).catch(() => null), action()]);
    let texte = '', nom = '', statut = null, corps = null;
    if (rep) {
      statut = rep.status();
      corps = await rep.body().catch(() => null);
      /* le PDF ouvert dans un onglet n'est pas toujours lisible depuis la reponse : relu avec la session de l'ecran */
      if (!corps || corps.slice(0, 4).toString() !== '%PDF') { corps = await (await ctx.request.get(rep.url())).body().catch(() => null); }
      nom = ((rep.headers()['content-disposition'] || '').match(/filename=([^;]+)/) || [])[1] || '';
      if (corps && corps.slice(0, 4).toString() === '%PDF') {
        const f = path.join(ENV_E2E.TMP, 'e2e-edition-controle-bl.pdf'); fs.writeFileSync(f, corps);
        texte = execFileSync('pdftotext', ['-raw', f, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
        fs.unlinkSync(f);
      }
    }
    await p.waitForTimeout(500);
    for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
    return { rep: !!rep, statut, nom, texte, requetes: editions.length - n0 };
  };
  const avant = BLS.every((x) => x.id) ? empreinte() : '';
  try {
    const attendus = {};
    BLS.forEach((x) => { if (x.id) { attendus[x.ref] = lignesBase(x.id); } });
    ok('Jeu d\'essai : 4 BL du ' + JOUR + ' trouvés, lignes contrôlées et non contrôlées, écarts et écart nul, quantités variées',
      BLS.every((x) => x.id && attendus[x.ref].length > 0) && attendus[REFS[2]].every((l) => l.controle === 'Non') && attendus[REFS[0]].some((l) => l.ecart !== 0)
      && attendus[REFS[3]].every((l) => l.ecart === 0 && l.controle === 'Oui'), JSON.stringify(BLS.map((x) => [x.ref, (attendus[x.ref] || []).length])));
    if (!BLS.every((x) => x.id)) { throw new Error('jeu d\'essai incomplet'); }

    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const ouverture = p.waitForResponse((r) => /etat-control-bon\/list/.test(r.url()), { timeout: 120000 });
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Etat de contrôle Achats');
    await ouverture;
    await p.waitForTimeout(800);
    await saisirPeriode(p, '#datefin', JOUR, JOUR);
    const liste = p.waitForResponse((r) => /etat-control-bon\/list/.test(r.url()), { timeout: 120000 });
    await cliquer(p, 'etatscontrolemanager #btnRechercherControle');
    await liste;
    await p.waitForFunction(() => !Ext.ComponentQuery.query('etatscontrolemanager')[0].getStore().isLoading());
    await p.waitForTimeout(500);
    const rangs = await p.evaluate((refs) => { const st = Ext.ComponentQuery.query('etatscontrolemanager')[0].getStore();
      return refs.map((ref) => st.findBy((r) => String(r.get('strREFLIVRAISON')) === ref)); }, REFS);
    ok('Les 4 BL sont dans la liste de la période', rangs.every((r) => r >= 0), JSON.stringify(rangs));

    /* ergonomie : bouton entier et visible aux deux tailles d'ecran ; colonne CONTR. presente */
    for (const [l, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(600);
      const e = await p.evaluate(() => { const g = Ext.ComponentQuery.query('etatscontrolemanager')[0]; const bt = g.down('#btnEditionControle'); const col = g.down('#editionControleBon');
        if (!bt || !bt.el) { return null; } const r = bt.el.dom.getBoundingClientRect(); const t = bt.btnInnerEl ? bt.btnInnerEl.dom : bt.el.dom;
        return { texte: bt.getText(), visible: bt.isVisible() && r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, entier: t.scrollWidth <= t.clientWidth + 1, colonne: !!col && col.isVisible() }; });
      ok(`${l}×${h} : bouton « Contrôle des BL » entier et visible, colonne « CONTR. » présente`, e && e.visible && e.entier && e.colonne && /Contr/.test(e.texte), JSON.stringify(e));
    }
    await p.setViewportSize({ width: 1366, height: 768 }); await p.waitForTimeout(500);

    /* bouton sans BL coche : information dans le bandeau, aucune edition */
    const vide = await edition(() => cliquer(p, 'etatscontrolemanager #btnEditionControle'));
    const bandeau = await p.evaluate(() => { const b = Ext.ComponentQuery.query('etatscontrolemanager #bandeInventaire')[0]; return b && b.isVisible() ? b.el.dom.textContent : null; });
    ok('Aucun BL coché : « Contrôle des BL » informe dans le bandeau (Cochez d\'abord…), aucun PDF, aucune fenêtre', !vide.rep && vide.requetes === 0 && bandeau && /Cochez/.test(bandeau) && dialogues.length === 0,
      JSON.stringify({ pdf: vide.rep, bandeau }));
    await p.evaluate(() => { const b = Ext.ComponentQuery.query('etatscontrolemanager #bandeInventaire')[0]; if (b) { b.hide(); } });

    const vueId = await p.evaluate(() => Ext.ComponentQuery.query('etatscontrolemanager')[0].getView().getEl().dom.id);
    const colId = (requete) => p.evaluate((r) => { const g = Ext.ComponentQuery.query('etatscontrolemanager')[0];
      const c = r === 'DETAIL' ? g.headerCt.getGridColumns().find((x) => x.text === 'DETAIL') : (r === 'case' ? g.headerCt.getGridColumns().find((x) => x.dataIndex === 'bl_SELECTED') : g.down(r));
      return c ? c.getItemId() : null; }, requete);
    const cellule = async (requete, rang, sel) => { const id = await colId(requete); const loc = p.locator(`#${vueId} .x-grid-cell-${id} ${sel}`).nth(rang); await loc.scrollIntoViewIfNeeded(); return loc; };

    /* ----- un BL : icone CONTR. ----- */
    const A = REFS[0];
    const un = await edition(async () => (await cellule('#editionControleBon', rangs[0], 'img')).click());
    const nomA = 'controle_BL_' + A.replace(/[^A-Za-z0-9]+/g, '_') + '_';
    ok(`Icône « CONTR. » de ${A} : un seul PDF, nommé ${nomA}…`, un.rep && un.statut === 200 && un.requetes === 1 && un.nom.indexOf(nomA) === 0 && un.texte.length > 0, JSON.stringify({ statut: un.statut, nom: un.nom, requetes: un.requetes }));
    const sA = lireSection(un.texte, A, attendus[A]);
    const ecartsA = attendus[A].map((a, i) => (memeLigne(a, sA.lues[i]) ? null : { base: a, pdf: sA.lues[i] })).filter(Boolean);
    ok(`Rapprochement PDF = base, ligne par ligne et dans l'ordre (${attendus[A].length} lignes de ${A})`, ecartsA.length === 0, JSON.stringify(ecartsA.slice(0, 3)));
    ok(`Total du BL ${A} dans le PDF = somme des lignes en base`, JSON.stringify(sA.total) === JSON.stringify(somme(attendus[A])), JSON.stringify({ pdf: sA.total, base: somme(attendus[A]) }));
    ok('PDF d\'un seul BL : titre au singulier, pas de total général', /DU BON DE LIVRAISON/.test(un.texte) && !/Total général/.test(un.texte) && un.texte.indexOf('BL N° ' + A) >= 0, un.texte.slice(0, 200));
    /* fenetre « Detail » du meme BL : memes lignes */
    await (await cellule('DETAIL', rangs[0], 'img')).click();
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#fenetreDetailControle')[0]; return w && w.down('grid').getStore().getCount() > 0; }, null, { timeout: 15000 }).catch(() => {});
    const detail = await p.evaluate(() => { const w = Ext.ComponentQuery.query('#fenetreDetailControle')[0]; if (!w) { return null; }
      return w.down('grid').getStore().getRange().map((r) => ({ cip: String(r.get('cip')), stock: r.get('stock'), comptage: r.get('comptage'), ecart: r.get('ecart'), controle: r.get('checked') ? 'Oui' : 'Non' })); });
    const ecartsDetail = (detail || []).map((d, i) => (memeLigne(d, sA.lues[i]) ? null : { detail: d, pdf: sA.lues[i] })).filter(Boolean);
    ok(`Rapprochement PDF = fenêtre « Détail » du même BL, ligne par ligne`, detail && detail.length === attendus[A].length && ecartsDetail.length === 0, JSON.stringify({ n: detail && detail.length, ecarts: ecartsDetail.slice(0, 3) }));
    await p.evaluate(() => { const w = Ext.ComponentQuery.query('#fenetreDetailControle')[0]; if (w) { w.close(); } });
    await p.waitForTimeout(400);

    /* ----- plusieurs BL : cases cochees dans un ordre voulu, bouton ----- */
    const ordre = [1, 0, 3, 2];
    for (const k of ordre) { await (await cellule('case', rangs[k], '.x-grid-checkcolumn')).click(); await p.waitForTimeout(250); }
    const coches = await p.evaluate(() => selectedBLs.map((r) => r.get('strREFLIVRAISON')));
    ok('Quatre BL cochés à la souris, dans l\'ordre voulu', JSON.stringify(coches) === JSON.stringify(ordre.map((k) => REFS[k])), JSON.stringify(coches));
    const plus = await edition(() => cliquer(p, 'etatscontrolemanager #btnEditionControle'));
    ok('« Contrôle des BL » : un seul PDF pour les 4 BL, nommé controle_BL_4_BL_…', plus.rep && plus.statut === 200 && plus.requetes === 1 && plus.nom.indexOf('controle_BL_4_BL_') === 0, JSON.stringify({ statut: plus.statut, nom: plus.nom }));
    /* pdftotext -raw rend les titres avant les tableaux (ordre de dessin ; la page, elle, montre chaque titre au-dessus
       de son tableau) : l'ordre est controle sur les titres ET sur les lignes « Total BL », et chaque section est le
       texte du tableau qui finit par son « Total BL » */
    const titres = ordre.map((k) => plus.texte.indexOf('BL N° ' + REFS[k]));
    const positions = ordre.map((k) => plus.texte.indexOf('Total BL ' + REFS[k] + ' ('));
    const debutTableaux = plus.texte.indexOf('CIP Désignation');
    ok('Une section par BL, dans l\'ordre coché (titres et totaux), titre au pluriel', titres.every((x, i) => x >= 0 && (i === 0 || x > titres[i - 1]))
      && positions.every((x, i) => x >= 0 && (i === 0 || x > positions[i - 1])) && /DES BONS DE LIVRAISON/.test(plus.texte), JSON.stringify({ titres, totaux: positions }));
    const tous = [];
    ordre.forEach((k, i) => {
      const ref = REFS[k];
      const debut = i === 0 ? debutTableaux : positions[i - 1] + 1;
      const suivant = [plus.texte.indexOf('CIP Désignation', positions[i]), plus.texte.indexOf('Lignes Contrôlées', positions[i])].filter((x) => x > 0);
      const fin = suivant.length ? Math.min(...suivant) : plus.texte.length;
      const section = plus.texte.slice(Math.max(0, debut), fin);
      const s = lireSection(section, ref, attendus[ref]);
      const ec = attendus[ref].map((a, j) => (memeLigne(a, s.lues[j]) ? null : { base: a, pdf: s.lues[j] })).filter(Boolean);
      /* les CIP des autres BL n'apparaissent pas dans cette section (sauf produit commun) */
      const autres = REFS.filter((r) => r !== ref).flatMap((r) => attendus[r].map((l) => l.cip)).filter((c) => !attendus[ref].some((l) => l.cip === c) && section.indexOf(c) >= 0);
      ok(`Section ${ref} (${attendus[ref].length} ligne${attendus[ref].length > 1 ? 's' : ''}) : lignes = base dans l'ordre, rien d'un autre BL, total = somme`,
        ec.length === 0 && autres.length === 0 && JSON.stringify(s.total) === JSON.stringify(somme(attendus[ref])), JSON.stringify({ ecarts: ec.slice(0, 2), autres, total: s.total, base: somme(attendus[ref]) }));
      tous.push(...attendus[ref]);
    });
    const g = /Total général \(4 BL\).*?prix achat (\d+) (\d+) (-?\d+) (-?\d+) (-?\d+)/.exec(plus.texte);
    const tg = g ? { lignes: Number(g[1]), controlees: Number(g[2]), stock: Number(g[3]), comptage: Number(g[4]), ecart: Number(g[5]) } : null;
    ok('Total général (4 BL) = somme des quatre BL en base (lignes, contrôlées, stock, comptage, écart)', JSON.stringify(tg) === JSON.stringify(somme(tous)), JSON.stringify({ pdf: tg, base: somme(tous) }));

    ok('Bilan : l\'édition n\'écrit rien (BL, lignes, contrôles, stock)', empreinte() === avant);
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, JSON.stringify({ erreurs, dialogues }));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack + ' ' + erreurs.join(' | '));
  } finally {
    await b.close();
    const echecs = res.filter((x) => !x).length;
    console.log('\n' + (res.length - echecs) + '/' + res.length + ' controles reussis');
    process.exit(echecs ? 1 : 0);
  }
})();
