/* PLAN DU 29/11, POINT 2 : consulter le panier moyen par famille (écran « Statistique famille »).
 *
 * Jeu d'essai : trois familles d'articles d'essai (A, B, C), quatre produits rangés dedans le temps du test, et des
 * ventes clôturées à une date où la base n'a aucune vente (avant la première vente du banc) :
 *  - T1 : A ×2 lignes ; T2 : A (avec remise) + B ; T3 : B ; T4 : C (remise, TVA) ; T5 : A + C ; T8 : C, 35 jours plus tard ;
 *  - exclues : T6 annulée, T7 non clôturée (aucune ne doit compter) ;
 *  - quantités supérieures à 1, une remise, un panier qui tombe sur un demi (B : 7 501 / 2 → 3 751).
 * Contrôles, à 1280×600, par les clics de l'écran :
 *  - écran (jour) : par famille, Nb ventes et Panier moyen = calcul à la main = requête SQL indépendante ; panier =
 *    montant net TTC / nb ventes ; total : 5 ventes (un ticket à deux familles compte une fois), panier du total ;
 *  - recherche « ZZP2A » : seule la famille A, total = 3 ventes ;
 *  - PDF (jour, puis période de plus d'un mois) : mêmes valeurs ligne par ligne et au total ; délai sous plafond ;
 *  - ergonomie : colonnes et champs du total visibles et entiers ; aucune erreur JavaScript, aucune fenêtre surgissante ;
 *  - bilan : rien d'écrit en base par la consultation ; jeu d'essai retiré, familles des produits remises.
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
const DB = process.env.DB_TEST || ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const M = 'E2EP2';
const PLAFOND_PDF_MS = 15000;
const lirePdf = async (ctx, url) => {
  for (let i = 0; ; i++) {
    const corps = await (await ctx.request.get(url)).body();
    if (corps.slice(0, 4).toString() === '%PDF' || i >= 20) { return corps; }
    await new Promise((r) => setTimeout(r, 300));
  }
};
const textePdf = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });

/* familles d'essai : [suffixe, code, libelle] */
const FA = [['A', 'ZZP2A', 'ZZ E2E P2 FAMILLE A'], ['B', 'ZZP2B', 'ZZ E2E P2 FAMILLE B'], ['C', 'ZZP2C', 'ZZ E2E P2 FAMILLE C']];
/* produits : rang -> famille */
const PR = ['A', 'A', 'B', 'C'];
/* ventes : [nom, jour (decalage), statut, annulee, lignes [produit, quantite, montant ligne, remise, tva, prix achat unitaire]] */
const VENTES = [
  ['T1', 0, 'is_Closed', 0, [[0, 2, 6000, 0, 0, 1800], [1, 1, 1500, 0, 0, 900]]],
  ['T2', 0, 'is_Closed', 0, [[0, 3, 9000, 900, 0, 1800], [2, 1, 2500, 0, 0, 1200]]],
  ['T3', 1, 'is_Closed', 0, [[2, 2, 5001, 0, 0, 1200]]],
  ['T4', 1, 'is_Closed', 0, [[3, 1, 7000, 700, 1000, 3000]]],
  ['T5', 1, 'is_Closed', 0, [[1, 4, 6000, 0, 0, 900], [3, 2, 14000, 0, 2000, 3000]]],
  ['T6', 1, 'is_Closed', 1, [[0, 1, 3000, 0, 0, 1800]]],
  ['T7', 1, 'pending', 0, [[0, 1, 3000, 0, 0, 1800]]],
  ['T8', 35, 'is_Closed', 0, [[3, 1, 1000, 0, 0, 500]]]];

function attendus(jusqua, filtre) {
  const fam = {}, tickets = new Set();
  VENTES.forEach(([nom, jour, statut, annulee, lignes]) => {
    if (statut !== 'is_Closed' || annulee || jour > jusqua) { return; }
    lignes.forEach(([pr, , montant, remise]) => {
      const f = PR[pr];
      if (filtre && f !== filtre) { return; }
      fam[f] = fam[f] || { net: 0, tickets: new Set() };
      fam[f].net += montant - remise;
      fam[f].tickets.add(nom);
      tickets.add(nom);
    });
  });
  const panier = (m, v) => (v ? Math.floor(m / v + 0.5) : 0);
  const lignes = {};
  let total = 0;
  Object.keys(fam).sort().forEach((f) => { const v = fam[f].tickets.size; lignes[f] = { net: fam[f].net, ventes: v, panier: panier(fam[f].net, v) }; total += fam[f].net; });
  return { lignes, total: { net: total, ventes: tickets.size, panier: panier(total, tickets.size) } };
}

(async () => {
  let b = null;
  const err = [], dialogues = [];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'p2-'));
  const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
  const premiere = q('SELECT DATE(MIN(dt_UPDATED)) FROM t_preenregistrement');
  /* une periode libre de 60 jours, finie avant la premiere vente du banc */
  const J0 = q(`SELECT DATE_SUB('${premiere}', INTERVAL 90 DAY)`);
  const jour = (n) => q(`SELECT DATE_ADD('${J0}', INTERVAL ${n} DAY)`);
  const fr = (d) => d.split('-').reverse().join('/');
  const produits = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.lg_FAMILLEARTICLE_ID IS NOT NULL
    ORDER BY f.lg_FAMILLE_ID LIMIT 4`).split('\n');
  const origine = produits.map((id) => q(`SELECT lg_FAMILLEARTICLE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`));
  const nettoyer = () => {
    q(`DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID LIKE '${M}-%';
       DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%';`);
    produits.forEach((id, i) => q(`UPDATE t_famille SET lg_FAMILLEARTICLE_ID = '${origine[i]}' WHERE lg_FAMILLE_ID = '${id}'`));
    q(`DELETE FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID LIKE '${M}-%'`);
  };
  try {
    nettoyer();
    const libre = q(`SELECT COUNT(*) FROM t_preenregistrement WHERE dt_UPDATED >= '${J0}' AND dt_UPDATED < DATE_ADD('${J0}', INTERVAL 60 DAY)`);
    ok(`Précondition : aucune vente du ${fr(J0)} au ${fr(jour(59))}`, libre === '0', libre);
    FA.forEach(([s, code, lib]) => q(`INSERT INTO t_famillearticle (lg_FAMILLEARTICLE_ID, str_LIBELLE, str_CODE_FAMILLE, str_STATUT, dt_CREATED, dt_UPDATED)
      VALUES ('${M}-${s}', '${lib}', '${code}', 'enable', NOW(), NOW())`));
    produits.forEach((id, i) => q(`UPDATE t_famille SET lg_FAMILLEARTICLE_ID = '${M}-${PR[i]}' WHERE lg_FAMILLE_ID = '${id}'`));
    VENTES.forEach(([nom, j, statut, annulee, lignes]) => {
      const total = lignes.reduce((a, l) => a + l[2], 0);
      q(`CREATE TEMPORARY TABLE tmp_v SELECT * FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 AND lg_TYPE_VENTE_ID = '1' LIMIT 1;
         UPDATE tmp_v SET lg_PREENREGISTREMENT_ID = '${M}-${nom}', lg_USER_ID = '${ADMIN}', dt_UPDATED = '${jour(j)} 10:00:00',
           dt_CREATED = '${jour(j)} 09:59:00', b_IS_CANCEL = ${annulee}, str_STATUT = '${statut}', int_PRICE = ${total};
         INSERT INTO t_preenregistrement SELECT * FROM tmp_v; DROP TEMPORARY TABLE tmp_v;`);
      lignes.forEach(([pr, qte, montant, remise, tva, achat], k) => q(`CREATE TEMPORARY TABLE tmp_d SELECT * FROM t_preenregistrement_detail LIMIT 1;
         UPDATE tmp_d SET lg_PREENREGISTREMENT_DETAIL_ID = '${M}-${nom}-${k}', lg_PREENREGISTREMENT_ID = '${M}-${nom}', lg_FAMILLE_ID = '${produits[pr]}',
           int_PRICE = ${montant}, int_PRICE_REMISE = ${remise}, montantTva = ${tva}, prixAchat = ${achat}, int_QUANTITY = ${qte};
         INSERT INTO t_preenregistrement_detail SELECT * FROM tmp_d; DROP TEMPORARY TABLE tmp_d;`));
    });
    ok('Jeu d\'essai : 8 ventes, 11 lignes, 3 familles', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'`) === '8'
      && q(`SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID LIKE '${M}-%'`) === '11');

    /* requete independante (sans le code de l'application) : par famille et au total */
    const sqlFamilles = (fin, like) => q(`SELECT CONCAT(fa.str_CODE_FAMILLE, '|', SUM(d.int_PRICE) - SUM(d.int_PRICE_REMISE), '|', COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID))
      FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
      JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID
      WHERE p.dt_UPDATED >= '${J0}' AND p.dt_UPDATED < DATE_ADD('${fin}', INTERVAL 1 DAY) AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0
      AND p.int_PRICE > 0 AND fa.str_CODE_FAMILLE LIKE '${like}%' GROUP BY fa.str_CODE_FAMILLE ORDER BY fa.str_CODE_FAMILLE`).split('\n').filter(Boolean);
    const sqlTotal = (fin, like) => q(`SELECT COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID) FROM t_preenregistrement p
      JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
      JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID WHERE p.dt_UPDATED >= '${J0}' AND p.dt_UPDATED < DATE_ADD('${fin}', INTERVAL 1 DAY)
      AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND fa.str_CODE_FAMILLE LIKE '${like}%'`);
    const A1 = attendus(1);
    ok('Calcul à la main = requête indépendante (jour) : nets et ventes par famille', JSON.stringify(sqlFamilles(jour(1), 'ZZP2'))
      === JSON.stringify(FA.map(([s, code]) => `${code}|${A1.lignes[s].net}|${A1.lignes[s].ventes}`)) && sqlTotal(jour(1), 'ZZP2') === String(A1.total.ventes),
      JSON.stringify({ sql: sqlFamilles(jour(1), 'ZZP2'), total: sqlTotal(jour(1), 'ZZP2'), main: A1 }));
    ok('Jeu varié : un ticket à deux familles (total 5 ventes < somme des familles 7), un panier sur un demi (B : 7501 / 2)',
      A1.total.ventes === 5 && Object.values(A1.lignes).reduce((a, x) => a + x.ventes, 0) === 7 && A1.lignes.B.panier === 3751, JSON.stringify(A1));

    const avantBase = q(`SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement), '|', (SELECT COUNT(*) FROM t_preenregistrement_detail), '|', (SELECT COUNT(*) FROM t_famillearticle))`);

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(String(e.message)));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'statfamilleartcl', true);
      return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    ok('Menu de l\'écran « Statistique famille » trouvé', !!menu, JSON.stringify(menu));
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.ComponentQuery.query('statfamilleartcl').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    /* chargement initial de l'ecran (periode du jour) termine avant la premiere recherche */
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('statfamilleartcl gridpanel')[0]; return g && g.getStore().lastOptions && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);

    const grille = () => p.evaluate(() => { const g = Ext.ComponentQuery.query('statfamilleartcl gridpanel')[0], v = g.getView();
      const cols = g.columns.map((c) => c.dataIndex);
      const lignes = g.getStore().getRange().map((r, i) => { const n = v.getNode(i); const td = n ? Array.from(n.querySelectorAll('td')).map((x) => x.textContent.trim()) : [];
        return { code: r.get('code'), net: r.get('MONTANT NET TTC'), ventes: r.get('NOMBRE VENTES'), panier: r.get('PANIER MOYEN'),
          aff: { ventes: td[cols.indexOf('NOMBRE VENTES')], panier: td[cols.indexOf('PANIER MOYEN')], net: td[cols.indexOf('MONTANT NET TTC')] } }; });
      const champ = (id) => { const c = Ext.ComponentQuery.query('statfamilleartcl #' + id)[0]; return c ? { v: c.getValue(), t: c.getEl().dom.textContent.trim() } : { v: null, t: '' }; };
      return { lignes, total: { net: champ('montantTtc'), ventes: champ('nombreVentes'), panier: champ('panierMoyen') }, chargement: g.getStore().isLoading() }; });
    const chiffres = (t) => Number(String(t || '').replace(/[^0-9-]/g, ''));
    const rechercher = async (du, au, recherche) => {
      await V.saisir(p, 'statfamilleartcl #dtStart', fr(du));
      await V.saisir(p, 'statfamilleartcl #dtEnd', fr(au));
      await V.saisir(p, 'statfamilleartcl #query', recherche);
      await p.waitForTimeout(300);
      const attente = p.waitForResponse((r) => /statfamillearticle/.test(r.url()) && r.url().indexOf('dtStart=' + du) >= 0 && r.url().indexOf('dtEnd=' + au) >= 0
        && r.url().indexOf('query=' + recherche + '&') >= 0 || /statfamillearticle/.test(r.url()) && new RegExp('query=' + recherche + '$').test(r.url()), { timeout: 60000 });
      await V.cliquer(p, 'statfamilleartcl #rechercher');
      await attente;
      await p.waitForFunction(() => !Ext.ComponentQuery.query('statfamilleartcl gridpanel')[0].getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(800);
      return grille();
    };
    const comparer = (nom, g, att, codes) => {
      const vu = g.lignes.map((l) => `${l.code}|${l.net}|${l.ventes}|${l.panier}|${chiffres(l.aff.net)}|${chiffres(l.aff.ventes)}|${chiffres(l.aff.panier)}`);
      const voulu = codes.map(([s, code]) => { const x = att.lignes[s]; return `${code}|${x.net}|${x.ventes}|${x.panier}|${x.net}|${x.ventes}|${x.panier}`; });
      ok(`${nom} : par famille, montant, Nb ventes et Panier moyen affichés = données = calcul à la main`, JSON.stringify(vu) === JSON.stringify(voulu), JSON.stringify({ vu, voulu }));
      ok(`${nom} : panier = montant net TTC / Nb ventes, ligne par ligne`, g.lignes.every((l) => l.panier === (l.ventes ? Math.floor(l.net / l.ventes + 0.5) : 0)));
      const t = g.total;
      ok(`${nom} : total ${att.total.ventes} ventes (un ticket compte une fois), panier ${att.total.panier}, montant ${att.total.net}`,
        Number(t.ventes.v) === att.total.ventes && Number(t.panier.v) === att.total.panier && Number(t.net.v) === att.total.net
        && chiffres(t.ventes.t) === att.total.ventes && chiffres(t.panier.t) === att.total.panier, JSON.stringify(t));
    };

    /* 1. jour (2 jours) : les trois familles */
    let g = await rechercher(J0, jour(1), 'ZZP2');
    comparer('Écran (2 jours)', g, A1, FA);
    /* a 1280x600, la barre des totaux est sous la grille : la zone centrale defile (molette) */
    await p.mouse.move(640, 420);
    await p.mouse.wheel(0, 600);
    await p.waitForTimeout(800);
    const ergo = await p.evaluate(() => { const s = Ext.ComponentQuery.query('statfamilleartcl')[0], g = s.down('gridpanel'), r = s.getEl().dom.getBoundingClientRect();
      const dedans = (el) => { const z = el.getBoundingClientRect(); return z.width > 20 && z.left >= r.left - 1 && z.right <= Math.min(r.right, window.innerWidth) + 1 && z.bottom <= window.innerHeight + 1; };
      const entete = (di) => { const c = g.columns.find((x) => x.dataIndex === di); if (!c) { return { dedans: false }; } const t = c.getEl().dom.querySelector('.x-column-header-text');
        return { dedans: dedans(c.getEl().dom), entier: t.scrollWidth <= c.getEl().dom.clientWidth + 1, texte: t.textContent }; };
      const champ = (id) => { const c = s.down('#' + id); if (!c) { return { dedans: false, entier: false }; } const el = c.getEl().dom, v = c.inputEl ? c.inputEl.dom : el;
        return { dedans: dedans(el), entier: v.scrollWidth <= v.clientWidth + 1 }; };
      const coupes = g.columns.filter((c) => c.isVisible() && c.getEl().dom.querySelector('.x-column-header-text')).filter((c) => { const t = c.getEl().dom.querySelector('.x-column-header-text');
        return t.scrollWidth > t.parentElement.clientWidth + 1 || t.getBoundingClientRect().right > c.getEl().dom.getBoundingClientRect().right + 1; }).map((c) => c.text || c.header);
      return { coupes, ventes: entete('NOMBRE VENTES'), panier: entete('PANIER MOYEN'), tVentes: champ('nombreVentes'), tPanier: champ('panierMoyen'), tTtc: champ('montantTtc') }; });
    ok('Ergonomie 1280×600 : colonnes « Nb ventes » et « Panier moyen » visibles, titres entiers ; champs du total visibles et entiers',
      ergo.ventes.dedans && ergo.ventes.entier && ergo.panier.dedans && ergo.panier.entier && ergo.tVentes.dedans && ergo.tVentes.entier
      && ergo.tPanier.dedans && ergo.tPanier.entier && ergo.tTtc.dedans && ergo.coupes.length === 0, JSON.stringify(ergo));

    /* PDF du jour : memes valeurs que l'ecran */
    const imprimer = async (nom) => {
      const t0 = Date.now();
      const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 60000 }), V.cliquer(p, 'statfamilleartcl #imprimer')]);
      await popup.waitForURL(/\.pdf/, { timeout: 60000 });
      const duree = Date.now() - t0;
      const f = path.join(dossier, nom + '.pdf');
      fs.writeFileSync(f, await lirePdf(ctx, popup.url()));
      await popup.close();
      return { texte: textePdf(f), duree };
    };
    const comparerPdf = (nom, pdf, att, codes) => {
      ok(`${nom} : PDF affiché en ${pdf.duree} ms (plafond ${PLAFOND_PDF_MS} ms)`, pdf.duree <= PLAFOND_PDF_MS);
      const lignes = pdf.texte.split(/\r?\n/);
      const entete = lignes.find((y) => /Nb ventes/.test(y)) || '';
      ok(`${nom} : en-têtes « Nb ventes » et « Panier moyen »`, /Nb ventes\s+Panier moyen/.test(entete), entete.replace(/\s+/g, ' '));
      const vu = codes.map(([s, code]) => { const l = lignes.find((y) => new RegExp('^\\s*' + code + '\\s').test(y)) || ''; const n = l.trim().split(/\s{2,}/);
        return `${code}|${chiffres(n[n.length - 2])}|${chiffres(n[n.length - 1])}`; });
      const voulu = codes.map(([s, code]) => `${code}|${att.lignes[s].ventes}|${att.lignes[s].panier}`);
      ok(`${nom} : par famille, Nb ventes et Panier moyen du PDF = écran = base`, JSON.stringify(vu) === JSON.stringify(voulu), JSON.stringify({ vu, voulu }));
      const tot = (lignes.find((y) => /^\s*TOTAL\b/.test(y)) || '').trim().split(/\s{2,}/);
      ok(`${nom} : total du PDF ${att.total.ventes} ventes, panier ${att.total.panier}`, chiffres(tot[tot.length - 2]) === att.total.ventes
        && chiffres(tot[tot.length - 1]) === att.total.panier, tot.join(' | '));
    };
    comparerPdf('PDF (2 jours)', await imprimer('jour'), A1, FA);

    /* 2. recherche « ZZP2A » : seule la famille A ; total = ses 3 ventes */
    g = await rechercher(J0, jour(1), 'ZZP2A');
    const AA = attendus(1, 'A');
    comparer('Recherche ZZP2A', g, AA, [FA[0]]);
    ok('Recherche ZZP2A : requête indépendante, 3 ventes', sqlTotal(jour(1), 'ZZP2A') === '3' && AA.total.ventes === 3);

    /* 3. periode de plus d'un mois (autre etat PDF) : T8 compte en plus */
    g = await rechercher(J0, jour(40), 'ZZP2');
    const A40 = attendus(40);
    comparer('Écran (41 jours)', g, A40, FA);
    ok('41 jours : requête indépendante = calcul à la main', JSON.stringify(sqlFamilles(jour(40), 'ZZP2'))
      === JSON.stringify(FA.map(([s, code]) => `${code}|${A40.lignes[s].net}|${A40.lignes[s].ventes}`)) && sqlTotal(jour(40), 'ZZP2') === String(A40.total.ventes));
    comparerPdf('PDF (41 jours)', await imprimer('periode'), A40, FA);

    ok('Bilan : la consultation n\'écrit rien (ventes, lignes, familles inchangées)', q(`SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement), '|', (SELECT COUNT(*) FROM t_preenregistrement_detail), '|', (SELECT COUNT(*) FROM t_famillearticle))`) === avantBase);
    ok('Aucune erreur JavaScript, aucune fenêtre surgissante', err.length === 0 && dialogues.length === 0
      && await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())), err.concat(dialogues).join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    try { nettoyer(); } catch (x) { ok('Nettoyage', false, x.message); }
    ok('Jeu d\'essai retiré, familles des produits remises', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID LIKE '${M}-%'`) === '0'
      && produits.every((id, i) => q(`SELECT lg_FAMILLEARTICLE_ID FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`) === origine[i]));
    if (b) { await b.close(); }
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
