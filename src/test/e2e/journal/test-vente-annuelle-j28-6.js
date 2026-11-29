/* J28-6 (journaux du 28/11, capitale) : « VENTE ANNUELLE PAR PRODUIT » LENTE (produit/stats/vente-annuelle, 8 s le
 * 27/11 à la capitale, 10,4 s par page sur la copie appaul).
 *
 * Cause : chaque page relisait deux fois toutes les ventes de l'année, une fois pour compter les produits et une fois
 * pour la page ; et MariaDB lisait les ventes vendeur par vendeur, toutes années confondues, au lieu de les prendre
 * par leur date. Correction : une seule lecture rend la page et le nombre de produits, ventes prises par la date (sauf
 * recherche par nom ou code, où partir des produits reste le plus court).
 *
 * Parcours, comme l'utilisateur : menu « Statistique vente produit » (ANALYSE DE GESTION), année en cours affichée ;
 * page suivante (vrai clic) ; rayon choisi dans la liste ; recherche tapée puis Entrée ; recherche sans résultat ;
 * bouton « Imprimer » (PDF) avec le rayon choisi.
 * Contrôles :
 *  - rapprochement : chaque ligne de l'écran (produit, code, 12 mois) = la même ligne calculée en base par l'ancienne
 *    requête ; même ordre (par libellé) ; total de la barre de pages = nombre de produits en base ; page 2 sans
 *    doublon de la page 1 ; PDF = base, produit par produit, mois par mois, pour le rayon choisi ;
 *  - cohérence : aucun mois négatif ;
 *  - délai : chaque réponse de l'écran sous le plafond (ancien code : environ 10 s par page) ;
 *  - bilan : la consultation n'écrit rien (ventes, lignes, produits, stocks inchangés).
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 600) + ']' : '')); return !!c; }

const mariadb = (sql) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'],
  { input: sql, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).replace(/\r/g, '');
const q = (sql) => mariadb(sql).trim();
const lignes = (sql) => mariadb(sql).split('\n').filter((l) => l !== '').map((l) => l.split('\t'));

/* plafond d'une réponse de l'écran (ms) ; la première, juste après la connexion, lit à froid */
const PLAFOND_MS = Number(process.env.PLAFOND_VENTE_ANNUELLE_MS || 6000);
const PLAFOND_FROID_MS = Number(process.env.PLAFOND_VENTE_ANNUELLE_FROID_MS || 15000);
const ANNEE = new Date().getFullYear();
const MOIS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN='${ENV_E2E.LOGIN}'`);
const DOSSIER_EDITIONS = process.env.E2E_DOSSIER_EDITIONS === undefined
  ? 'D:/payara5/payara5/glassfish/domains/domain1/applications/prestige/data/reports/pdf' : process.env.E2E_DOSSIER_EDITIONS;
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "''");

/* référence : l'ancienne requête (jointures d'avant, comptage à part), toutes les lignes, ordre libellé puis produit */
function reference(recherche, rayon, annee) {
  const A = annee || ANNEE;
  const filtres = (recherche ? ` AND (f.int_CIP LIKE '${esc(recherche)}%' OR f.str_NAME LIKE '${esc(recherche)}%')` : '')
    + (rayon ? ` AND f.lg_ZONE_GEO_ID='${esc(rayon)}'` : '');
  const w = `p.lg_PREENREGISTREMENT_ID=d.lg_PREENREGISTREMENT_ID AND f.lg_FAMILLE_ID=d.lg_FAMILLE_ID AND p.int_PRICE>0 AND p.b_IS_CANCEL=0
    AND p.lg_TYPE_VENTE_ID<>'5' AND u.lg_USER_ID=p.lg_USER_ID AND u.lg_EMPLACEMENT_ID='${EMPL}' AND p.str_STATUT='is_Closed'
    AND p.dt_UPDATED>='${A}-01-01' AND p.dt_UPDATED<'${A + 1}-01-01' ${filtres}`;
  const mois = MOIS.map((m, i) => `SUM(CASE WHEN MONTH(p.dt_UPDATED)=${i + 1} THEN d.int_QUANTITY ELSE 0 END)`).join(',');
  const l = lignes(`SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, ${mois} FROM t_preenregistrement p, t_preenregistrement_detail d, t_famille f, t_user u
    WHERE ${w} GROUP BY f.lg_FAMILLE_ID ORDER BY f.str_NAME, f.lg_FAMILLE_ID`);
  const total = Number(q(`SELECT COUNT(DISTINCT f.lg_FAMILLE_ID) FROM t_preenregistrement p, t_preenregistrement_detail d, t_famille f, t_user u WHERE ${w}`));
  return { total, lignes: l.map((x) => ({ id: x[0], cip: x[1].trim(), libelle: x[2].trim().replace(/\s+/g, ' '), mois: x.slice(3).map(Number) })) };
}

/* lignes affichées par la grille (magasin de l'écran) et total de la barre de pages */
const grille = (p) => p.evaluate((m) => { const g = Ext.ComponentQuery.query('statproduct-grid')[0]; const s = g.getStore(); const v = g.getView();
  const col = (d) => g.columns.filter((c) => c.dataIndex === d)[0];
  const texte = (r, d) => { const c = v.getCell(r, col(d)); return c ? (c.dom || c).textContent.trim() : null; };
  const nombre = (x) => (x === null || x === '' || !/^-?[\d\s\u00a0\u202f.,]+$/.test(x) ? NaN : Number(x.replace(/[\s\u00a0\u202f.,]/g, '')));
  return { total: s.getTotalCount(), page: s.currentPage, lignes: s.getRange().map((r) => ({ id: r.get('id'), cip: texte(r, 'codeCip'), libelle: texte(r, 'libelle').replace(/\s+/g, ' '), mois: m.map((d) => nombre(texte(r, d))) })) }; }, MOIS);

/* page de l'écran = tranche de la référence : même suite de libellés, et chaque produit identique à sa ligne en base
   (les ex aequo de libellé peuvent changer d'ordre entre eux) */
function ecartPage(ref, ecran, debut) {
  const tranche = ref.lignes.slice(debut, debut + ecran.lignes.length);
  if (ecran.lignes.length !== Math.min(10, Math.max(0, ref.total - debut))) { return `${ecran.lignes.length} lignes à l'écran pour ${ref.total} en base (début ${debut})`; }
  for (let i = 0; i < tranche.length; i++) {
    if (tranche[i].libelle !== ecran.lignes[i].libelle) { return `rang ${debut + i + 1} : « ${ecran.lignes[i].libelle} » à l'écran, « ${tranche[i].libelle} » en base`; }
  }
  const parId = new Map(ref.lignes.map((x) => [x.id, x]));
  for (const e of ecran.lignes) {
    const b = parId.get(e.id);
    if (!b) { return `produit ${e.id} absent en base`; }
    if (b.cip !== e.cip || b.mois.join(',') !== e.mois.join(',')) { return `${e.libelle} : écran ${e.cip} ${e.mois} / base ${b.cip} ${b.mois}`; }
  }
  return null;
}

/* chaque réponse vente-annuelle : durée entre la requête et la fin de la réponse */
function suivre(p) {
  const t = [];
  p.on('request', (r) => { if (r.url().includes('/produit/stats/vente-annuelle')) { r._debut = Date.now(); } });
  p.on('requestfinished', (r) => { if (r._debut) { t.push({ url: r.url(), ms: Date.now() - r._debut }); } });
  return t;
}
async function attendreReponse(p, mesures, avant) {
  const fin = Date.now() + 120000;
  while (mesures.length <= avant && Date.now() < fin) { await p.waitForTimeout(100); }
  await p.waitForFunction(() => !Ext.ComponentQuery.query('statproduct-grid')[0].getStore().isLoading(), null, { timeout: 120000 });
  await p.waitForTimeout(300);
  return mesures[mesures.length - 1];
}

const empreinte = () => q(`SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement), ':', (SELECT COUNT(*) FROM t_preenregistrement_detail), ':',
  (SELECT COUNT(*) FROM t_famille), ':', (SELECT COALESCE(SUM(int_NUMBER_AVAILABLE), 0) FROM t_famille_stock), ':', (SELECT COALESCE(MAX(dt_UPDATED), '') FROM t_famille_stock))`);

function textePdf(octets) {
  const f = path.join(os.tmpdir(), 'j28-6-' + Date.now() + '.pdf');
  fs.writeFileSync(f, octets);
  try { return execFileSync('pdftotext', ['-enc', 'UTF-8', '-raw', f, '-'], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).replace(/\r/g, ''); } finally { fs.unlinkSync(f); }
}

(async () => {
  const avant = empreinte();
  /* rayon d'essai : entre 15 et 150 produits vendus dans l'année (PDF court, plusieurs pages d'écran) */
  const rayon = lignes(`SELECT z.lg_ZONE_GEO_ID, z.str_LIBELLEE FROM t_zone_geographique z JOIN t_famille f ON f.lg_ZONE_GEO_ID = z.lg_ZONE_GEO_ID
    JOIN t_preenregistrement_detail d ON d.lg_FAMILLE_ID = f.lg_FAMILLE_ID JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID
    WHERE p.str_STATUT='is_Closed' AND p.b_IS_CANCEL=0 AND p.int_PRICE>0 AND p.dt_UPDATED >= '${ANNEE}-01-01' AND z.str_STATUT='enable'
    AND z.str_LIBELLEE <> '' GROUP BY z.lg_ZONE_GEO_ID HAVING COUNT(DISTINCT f.lg_FAMILLE_ID) BETWEEN 15 AND 150 ORDER BY COUNT(DISTINCT f.lg_FAMILLE_ID) DESC LIMIT 1`)[0];
  /* recherche : début de libellé partagé par 11 à 60 produits vendus (deux pages au moins) */
  const recherche = q(`SELECT LEFT(f.str_NAME, 4) FROM t_famille f JOIN t_preenregistrement_detail d ON d.lg_FAMILLE_ID = f.lg_FAMILLE_ID
    JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID WHERE p.str_STATUT='is_Closed' AND p.b_IS_CANCEL=0
    AND p.int_PRICE>0 AND p.dt_UPDATED >= '${ANNEE}-01-01' AND f.str_NAME REGEXP '^[A-Z]{4}' GROUP BY LEFT(f.str_NAME, 4)
    HAVING COUNT(DISTINCT f.lg_FAMILLE_ID) BETWEEN 11 AND 60 ORDER BY COUNT(DISTINCT f.lg_FAMILLE_ID) DESC LIMIT 1`);
  ok('jeu d\'essai : un rayon et une recherche de plusieurs pages', rayon && recherche, (rayon ? rayon[1] : '-') + ' / ' + recherche);

  const b = await chromium.launch({ executablePath: ENV_E2E.CHROMIUM, headless: !ENV_E2E.VISIBLE });
  const ctx = await b.newContext({ acceptDownloads: true });
  const p = await ctx.newPage();
  const mesures = suivre(p);
  try {
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const m = await p.evaluate(() => { let r = null; const nu = (t) => String(t || '').replace(/<[^>]*>/g, '').trim();
      Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!r && n.get('id') === 'statproductsell') { r = { entree: nu(n.get('text')), parent: nu(n.parentNode && n.parentNode.get('text')) }; } });
      return r; });
    if (!ok('menu de l\'écran dans les droits', m, JSON.stringify(m))) { throw new Error('menu absent'); }
    await V.ouvrirMenu(p, m.parent, m.entree);

    /* 1. année en cours, page 1 : l'écran ne charge rien à l'ouverture, l'utilisateur clique « Rechercher » */
    await p.waitForFunction(() => Ext.ComponentQuery.query('statproduct-grid').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await V.cliquer(p, 'statproduct-grid button[text=Rechercher]');
    const r1 = await attendreReponse(p, mesures, 0);
    const toutes = reference('', '');
    let e = await grille(p);
    ok('page 1 : total de la barre = produits vendus en base', e.total === toutes.total, `écran ${e.total} / base ${toutes.total}`);
    ok('page 1 : lignes = base (ordre, code, 12 mois)', ecartPage(toutes, e, 0) === null, ecartPage(toutes, e, 0));
    ok(`page 1 : réponse sous ${PLAFOND_FROID_MS} ms (première lecture)`, r1 && r1.ms <= PLAFOND_FROID_MS, r1 && r1.ms + ' ms');
    const page1 = e.lignes.map((x) => x.id);

    /* 2. page suivante, vrai clic */
    let n = mesures.length;
    await V.cliquer(p, 'statproduct-grid pagingtoolbar #next');
    const r2 = await attendreReponse(p, mesures, n);
    e = await grille(p);
    ok('page 2 : lignes = base', e.page === 2 && ecartPage(toutes, e, 10) === null, ecartPage(toutes, e, 10));
    ok('page 2 : aucun produit de la page 1', !e.lignes.some((x) => page1.includes(x.id)));
    ok('page 2 : total inchangé', e.total === toutes.total, e.total);
    ok(`page 2 : réponse sous ${PLAFOND_MS} ms`, r2 && r2.ms <= PLAFOND_MS, r2 && r2.ms + ' ms');

    /* 3. rayon choisi dans la liste */
    n = mesures.length;
    await V.choisir(p, '#rayonsZone', rayon[1]);
    const r3 = await attendreReponse(p, mesures, n);
    const refRayon = reference('', rayon[0]);
    e = await grille(p);
    ok('rayon : total = base', e.total === refRayon.total, `écran ${e.total} / base ${refRayon.total}`);
    ok('rayon : lignes = base', ecartPage(refRayon, e, 0) === null, ecartPage(refRayon, e, 0));
    ok(`rayon : réponse sous ${PLAFOND_MS} ms`, r3 && r3.ms <= PLAFOND_MS, r3 && r3.ms + ' ms');

    /* 4. PDF du rayon : bouton « Imprimer » */
    const pdf = await (async () => {
      const corps = [];
      const garder = async (r) => {
        /* poste local : domain2 écrit ses éditions dans le dossier de domain1 (une seule instance en officine) ; le
           fichier que le navigateur n'a pas trouvé est lu là où le serveur l'a écrit */
        const m = r.url().match(/\/data\/reports\/pdf\/([^/?]+\.pdf)/i);
        if (r.status() === 404 && m && DOSSIER_EDITIONS) {
          const f = path.join(DOSSIER_EDITIONS, m[1]);
          if (fs.existsSync(f)) { corps.push(fs.readFileSync(f)); }
          return;
        }
        try { const t = await r.body(); if (t.slice(0, 4).toString() === '%PDF') { corps.push(t); } } catch (x) { /* corps indisponible */ }
      };
      ctx.on('response', garder);
      const onglet = (pg) => pg.on('download', async (d) => { const f = await d.path().catch(() => null); if (f) { corps.push(fs.readFileSync(f)); } });
      ctx.on('page', onglet);
      await V.cliquer(p, 'statproduct-grid button[text=Imprimer]');
      const fin = Date.now() + 120000;
      while (!corps.length && Date.now() < fin) { await p.waitForTimeout(300); }
      ctx.off('response', garder);
      ctx.off('page', onglet);
      for (const pg of ctx.pages()) { if (pg !== p) { await pg.close(); } }
      return corps[0];
    })();
    if (ok('PDF du rayon reçu', !!pdf)) {
      const texte = textePdf(pdf);
      const ecarts = [];
      for (const l of refRayon.lignes) {
        /* pdftotext -raw : « code libellé janv … déc » sur une ligne, mois dans l'ordre des colonnes */
        const ligne = texte.split('\n').find((x) => x.trim().startsWith(l.cip + ' '));
        const mois = ligne ? ligne.trim().split(/\s+/).slice(-12).map(Number) : null;
        if (!mois || mois.join(',') !== l.mois.join(',')) { ecarts.push(`${l.cip} ${l.libelle} : PDF ${mois} / base ${l.mois}`); }
      }
      ok(`PDF : ${refRayon.lignes.length} produits du rayon, 12 mois chacun = base`, ecarts.length === 0, ecarts.slice(0, 3).join(' | '));
    }

    /* 5. recherche tapée, Entrée (le rayon reste choisi : on revient à « Tous ») */
    n = mesures.length;
    await V.choisir(p, '#rayonsZone', 'Tous');
    await attendreReponse(p, mesures, n);
    n = mesures.length;
    await V.cliquer(p, '#rechQty');
    await p.keyboard.type(recherche, { delay: 20 });
    await p.keyboard.press('Enter');
    const r5 = await attendreReponse(p, mesures, n);
    const refRech = reference(recherche, '');
    e = await grille(p);
    ok(`recherche « ${recherche} » : total = base`, e.total === refRech.total, `écran ${e.total} / base ${refRech.total}`);
    ok('recherche : lignes = base', ecartPage(refRech, e, 0) === null, ecartPage(refRech, e, 0));
    ok(`recherche : réponse sous ${PLAFOND_MS} ms`, r5 && r5.ms <= PLAFOND_MS, r5 && r5.ms + ' ms');
    n = mesures.length;
    await V.cliquer(p, 'statproduct-grid pagingtoolbar #next');
    await attendreReponse(p, mesures, n);
    e = await grille(p);
    ok('recherche, page 2 : lignes = base', ecartPage(refRech, e, 10) === null, ecartPage(refRech, e, 10));

    /* 6. année précédente, même recherche : les 12 mois, décembre compris */
    n = mesures.length;
    await V.choisir(p, '#cmbyears', String(ANNEE - 1));
    await attendreReponse(p, mesures, n);
    const refPrec = reference(recherche, '', ANNEE - 1);
    e = await grille(p);
    ok(`année ${ANNEE - 1}, recherche : total = base`, e.total === refPrec.total, `écran ${e.total} / base ${refPrec.total}`);
    ok(`année ${ANNEE - 1} : lignes = base, décembre compris`, ecartPage(refPrec, e, 0) === null, ecartPage(refPrec, e, 0));
    ok(`année ${ANNEE - 1} : des ventes en décembre dans le jeu (sinon le contrôle ne prouve rien)`, refPrec.lignes.some((x) => x.mois[11] > 0));

    /* 7. recherche sans résultat */
    n = mesures.length;
    await V.cliquer(p, '#rechQty');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('ZQXJW', { delay: 20 });
    await p.keyboard.press('Enter');
    await attendreReponse(p, mesures, n);
    e = await grille(p);
    ok('recherche sans résultat : grille vide, total 0', e.total === 0 && e.lignes.length === 0, JSON.stringify(e).slice(0, 200));

    /* cohérence : aucun mois négatif sur l'année */
    const negatifs = toutes.lignes.filter((x) => x.mois.some((v) => v < 0)).length;
    ok('aucun mois négatif en base pour l\'année', negatifs === 0, negatifs);
  } catch (x) {
    ok('parcours sans erreur', false, x.stack);
  } finally {
    await b.close();
  }
  ok('bilan : la consultation n\'écrit rien (ventes, lignes, produits, stocks)', empreinte() === avant);
  const nb = res.filter(Boolean).length;
  console.log(nb + '/' + res.length + (nb === res.length ? ' OK' : ' ÉCHEC'));
  process.exit(nb === res.length ? 0 : 1);
})();
