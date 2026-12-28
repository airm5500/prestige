/* RETOUR DU 06/12 : SAISIE D'UN INVENTAIRE, IMPRESSION FILTREE PAR EMPLACEMENT.
 *
 * Constat : emplacement « Default » choisi, « Imprimer liste des écarts » sortait tous les ecarts de la pharmacie.
 * Cause : ws_generate_pdf.jsp (et ws_generate_pdf_filtre.jsp) passaient au modele "%" + valeur + "%" ; le modele filtre
 * par LIKE : « Default » a l'identifiant 1, que contiennent tous les identifiants d'emplacement. Meme construction pour
 * la famille et le grossiste.
 *
 * Jeu d'essai : un inventaire en cours (E2E-IFE, type emplacement) de 8 lignes comptees, toutes avec un ecart
 * (valeurs variees, positives et negatives) : les 2 produits de « Default », 3 produits d'une meme famille et 3 autres.
 * Par le vrai chemin de l'ecran (choix dans les listes, clic sur les boutons d'impression), pour chaque filtre :
 *  - grille = base ;
 *  - « Imprimer liste des écarts » (API REST sans reserve depuis le plan du 27/12) : filtres exacts dans l'adresse,
 *    produits du PDF = base = grille, et = resultat de la requete de l'ancien modele (aucune ligne perdue) ;
 *  - liste imprimee par « Imprimer » (ws_generate_pdf_filtre.jsp) : produits du PDF = base ;
 *  - avec « Afficher réserve : OUI » (API REST) : produits du PDF = ceux de l'edition d'avant (rapprochement) ;
 *  - chaque impression s'affiche en moins de 15 s.
 * Filtres : emplacement « Default » ; « Tous » (les 8, rien ne doit disparaitre) ; une famille ; un grossiste.
 * Bilan : aucune ligne d'inventaire ni aucun stock modifies par les impressions. Aucune erreur JavaScript.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { fichierEdition } = require('../support/editions');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const ID = 'E2E-IFE';
const TMP = process.env.TEMP || '.';
const DEFAUT = '1';
const lignes = (s) => q(s).split('\n').filter(Boolean).map((x) => x.split('\t'));
const COLONNES = `f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID, f.lg_FAMILLEARTICLE_ID, f.lg_GROSSISTE_ID, f.lg_ZONE_GEO_ID`;
const JOINTURES = `FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
  JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID = f.lg_FAMILLEARTICLE_ID
  JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7,}$'`;
/* les produits de « Default » */
const DEF = lignes(`SELECT ${COLONNES} ${JOINTURES} AND f.lg_ZONE_GEO_ID = '${DEFAUT}' ORDER BY f.int_CIP LIMIT 2`);
/* une famille d'au moins 3 produits hors « Default », a libelle unique */
const FAM = q(`SELECT fa.lg_FAMILLEARTICLE_ID ${JOINTURES} AND f.lg_ZONE_GEO_ID <> '${DEFAUT}' AND s.int_NUMBER_AVAILABLE BETWEEN 5 AND 300
  AND (SELECT COUNT(*) FROM t_famillearticle b WHERE b.str_LIBELLE = fa.str_LIBELLE) = 1 AND LENGTH(fa.str_LIBELLE) >= 5
  GROUP BY fa.lg_FAMILLEARTICLE_ID HAVING COUNT(*) >= 3 ORDER BY COUNT(*) DESC LIMIT 1`);
const DE_FAM = lignes(`SELECT ${COLONNES} ${JOINTURES} AND f.lg_ZONE_GEO_ID <> '${DEFAUT}' AND f.lg_FAMILLEARTICLE_ID = '${FAM}' AND s.int_NUMBER_AVAILABLE BETWEEN 5 AND 300
  ORDER BY f.int_CIP LIMIT 3`);
const AUTRES = lignes(`SELECT ${COLONNES} ${JOINTURES} AND f.lg_ZONE_GEO_ID <> '${DEFAUT}' AND f.lg_FAMILLEARTICLE_ID <> '${FAM}' AND s.int_NUMBER_AVAILABLE BETWEEN 5 AND 300
  ORDER BY f.int_PRICE DESC LIMIT 3`);
const PRODUITS = [...DEF, ...DE_FAM, ...AUTRES];
const ECARTS = [-2, 3, -1, 5, -4, 1, -3, 2];
const CREES = [];
const nettoyer = () => q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}';`);
const traces = () => q(`SELECT MD5(CONCAT(
  (SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, ':', int_NUMBER_AVAILABLE, ':', IFNULL(int_NUMBER, '')) ORDER BY 1), '') FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID IN ('${PRODUITS.map((x) => x[3]).join("','")}')),
  (SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER, ':', int_NUMBER_INIT, ':', bool_INVENTAIRE, ':', IFNULL(dt_UPDATED, '')) ORDER BY 1), '') FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}')))`);
/* produits attendus pour un filtre, lus en base */
const attendus = (col, val) => lignes(`SELECT f.int_CIP FROM t_inventaire_famille i JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID
  WHERE i.lg_INVENTAIRE_ID = '${ID}' AND i.bool_INVENTAIRE = 1 AND i.int_NUMBER <> i.int_NUMBER_INIT ${col ? `AND f.${col} = '${val}'` : ''} ORDER BY f.int_CIP`).map((x) => x[0]).join(',');

(async () => {
  let b = null;
  const err = [];
  try {
    ok('Jeu d\'essai : 2 produits de « Default », 3 d\'une même famille, 3 autres', DEF.length === 2 && DE_FAM.length === 3 && AUTRES.length === 3, JSON.stringify({ def: DEF.length, fam: DE_FAM.length, autres: AUTRES.length }));
    const gros = PRODUITS.map((x) => x[5]);
    /* un grossiste present sur une partie des lignes seulement */
    const GRO = [...new Set(gros)].find((g) => { const n = gros.filter((x) => x === g).length; return n >= 1 && n < PRODUITS.length; });
    nettoyer();
    q(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)
      SELECT '${ID}', 'E2E impression filtre exact', 'E2E impression filtre exact', 'emplacement', 'enable', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
      + PRODUITS.map((x, i) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
      VALUES ('${ID}', '${x[0]}', ${Number(x[2]) + ECARTS[i] >= 0 ? Number(x[2]) + ECARTS[i] : Number(x[2]) + Math.abs(ECARTS[i])}, ${x[2]}, 'enable', NOW(), NOW(), 1, '', '${x[3]}');`).join(''));
    const avant = traces();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'inventaire', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    const ouvrirFiche = async () => {
      await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('inventaire')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_INVENTAIRE_ID', id) >= 0; }, ID, { timeout: 60000 });
      const edit = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('inventaire')[0];
        const col = g.headerCt.getGridColumns().find((c) => Array.isArray(c.items) && c.items.some((x) => x.handler === g.onEditClick));
        const n = g.getView().getNode(g.getStore().findExact('lg_INVENTAIRE_ID', id)); const td = n && col && n.querySelector('.x-grid-cell-' + col.getId());
        const i = td && (td.querySelector('.x-action-col-icon') || td.querySelector('img')); if (!i) { return null; } i.id = 'e2e-edit-ife-' + Date.now(); return '#' + i.id; }, ID);
      await p.click(edit);
      await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      await p.waitForTimeout(800);
    };
    await ouvrirFiche();

    const attendreGrille = () => p.waitForFunction(() => !Ext.getCmp('gridpanelInventaireID').getStore().isLoading(), null, { timeout: 30000 }).then(() => p.waitForTimeout(500));
    /* choix dans une liste, comme a l'oeil : frappe du debut du libelle, clic sur la ligne */
    const choisir = async (id, libelle) => {
      await p.evaluate(() => { const pl = Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor'); if (pl.editing) { pl.cancelEdit(); } });
      await p.click('#' + id + '-inputEl'); await p.waitForTimeout(300); await p.keyboard.press('Control+A');
      await p.keyboard.type(libelle.slice(0, 5), { delay: 120 });
      await p.waitForFunction((i) => { const c = Ext.getCmp(i); return c.isExpanded && !c.getStore().isLoading(); }, id, { timeout: 10000 }).catch(() => {});
      await p.waitForTimeout(900);
      const ligne = p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: libelle }).first();
      await ligne.click({ timeout: 8000 });
      await attendreGrille();
    };
    const grille = () => p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getStore().collect('int_CIP').slice().sort().join(','));
    const presents = (texte) => PRODUITS.map((x) => x[1]).filter((c) => (' ' + texte + ' ').indexOf(' ' + c + ' ') >= 0).sort().join(',');
    /* Sur le poste local, les editions d'avant (pages JSP) interrogent la base commune du poste (capitale), ou les
       essais n'ecrivent pas : leur PDF y est vide. On controle donc ce qui leur est propre : les valeurs de filtre
       qu'elles passent au modele, lues au journal du serveur, et le resultat de la requete du modele (lue dans
       REPORTS) executee avec ces valeurs sur la base d'essai. Le PDF de l'API REST, lui, est relu tel quel. */
    const journal = ENV_E2E.JOURNAL_SERVEUR;
    const tailleJournal = () => { try { return fs.statSync(journal).size; } catch (x) { return 0; } };
    const lireJournal = (depuis) => { try { const fd = fs.openSync(journal, 'r'); const n = fs.statSync(journal).size - depuis; const buf = Buffer.alloc(Math.max(0, n)); fs.readSync(fd, buf, 0, buf.length, depuis); fs.closeSync(fd); return buf.toString('latin1'); } catch (x) { return ''; } };
    const requeteModele = (fichier) => { const x = fs.readFileSync(path.join('D:/CONF/LABOREX/REPORTS', fichier + '.jrxml'), 'utf8'); return /<queryString>\s*<!\[CDATA\[([\s\S]*?)\]\]>/.exec(x)[1]; };
    const litteral = (v) => "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
    const executerModele = (fichier, params, colonneCip) => {
      const sql = requeteModele(fichier).replace(/\$P\{(\w+)\}/g, (m, n) => (n in params ? litteral(params[n]) : 'NULL'));
      return lignes(sql).map((x) => x[colonneCip || 0]).filter((c) => PRODUITS.some((y) => y[1] === c)).sort().join(',');
    };
    /* impression par le bouton ; PDF (API REST) relu avec la session de l'ecran */
    /* rappel d'horloge (base d'essai dont la derniere operation de caisse est datee apres l'heure du poste) : il se pose
       sur les boutons d'impression ; l'utilisateur le masque, le test aussi (constate le 13/12 sur lagunes) */
    const masquerRappelHorloge = async () => { if (await p.locator('#phr-toast [data-phr="masquer"]').isVisible().catch(() => false)) {
      await p.click('#phr-toast [data-phr="masquer"]'); await p.waitForTimeout(300); } };
    const imprimer = async (bouton, motif, motifPdf) => {
      await masquerRappelHorloge();
      const debut = Date.now();
      const t0 = tailleJournal();
      const [rep, repPdf] = await Promise.all([
        ctx.waitForEvent('response', { predicate: (r) => motif.test(r.url()), timeout: 60000 }).catch(() => null),
        ctx.waitForEvent('response', { predicate: (r) => (motifPdf || motif).test(r.url()), timeout: 60000 }).catch(() => null),
        V.cliquer(p, '#' + bouton)]);
      const url = rep ? rep.url() : '';
      const delai = Date.now() - debut;
      let corps = null;
      if (repPdf && !motifPdf) {
        const lu = await ctx.request.get(repPdf.url()); corps = await lu.body();
        /* poste local : PDF ecrit dans le dossier de domain1 quel que soit le domaine */
        const f = fichierEdition(lu.url()); if (lu.status() === 404 && /\.pdf$/.test(lu.url()) && fs.existsSync(f)) { corps = fs.readFileSync(f); }
      }
      /* fichier ecrit par l'edition d'avant : retire en fin de test */
      if (repPdf && motifPdf) {
        const nom = decodeURIComponent(repPdf.url().split('/').pop().split('?')[0]);
        [ENV_E2E.PAYARA_DOMAINE, path.join(path.dirname(ENV_E2E.PAYARA_DOMAINE || '.'), 'domain1')].filter(Boolean)
          .map((x) => path.join(x, 'applications', 'prestige', 'data', 'reports', 'pdf', nom)).filter((x) => fs.existsSync(x)).forEach((x) => CREES.push(x));
      }
      for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
      let texte = '';
      if (corps && corps.slice(0, 4).toString() === '%PDF') { const f = path.join(TMP, 'e2e-impression-filtre-exact.pdf'); fs.writeFileSync(f, corps); texte = execFileSync('pdftotext', ['-raw', f, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' '); }
      await p.waitForTimeout(300);
      const m = /filtres impression inventaire \([^)]*\) (\S+) : zone=(\S*) famille=(\S*) grossiste=(\S*) utilisateur=([^\s\]]*)/g;
      let f = null, x;
      const txt = lireJournal(t0);
      while ((x = m.exec(txt)) !== null) { if (x[1] === ID) { f = { zone: x[2], famille: x[3], grossiste: x[4], user: x[5] }; } }
      return { url, texte, delai, cips: presents(texte), filtres: f };
    };
    const reserve = async (oui) => {
      const actuel = await p.evaluate(() => Ext.getCmp('chk_show_reserve_print').getValue());
      if (!!actuel !== oui) { await V.cliquer(p, '#chk_show_reserve_print'); await p.waitForTimeout(300); }
    };
    const controler = async (nom, col, val, avecReserve) => {
      const base = attendus(col, val);
      const ecran = await grille();
      ok(`${nom} : grille = base`, ecran === base, JSON.stringify({ ecran, base }));
      await reserve(false);
      /* valeur attendue au modele : l'identifiant choisi, ou % (tout) */
      const exact = (c) => (col === c ? val : '%');
      const e = await imprimer('btn_print_ecart', /inventaire\/ecarts\/pdf\?/);
      const u = e.url ? new URL(e.url).searchParams : new URLSearchParams();
      const fe = { zone: u.get('P_ZONE_ID') || '%', famille: u.get('P_FAMILLEARTICLE_ID') || '%', grossiste: u.get('P_GROSSISTE_ID') || '%', user: u.get('lg_USER_ID') || '%' };
      ok(`${nom} : « Imprimer liste des écarts » (sans réserve) : le serveur reçoit l'identifiant exact (emplacement, famille, grossiste), en moins de 15 s`,
        /showReserve=false/.test(e.url) && fe.zone === exact('lg_ZONE_GEO_ID') && fe.famille === exact('lg_FAMILLEARTICLE_ID') && fe.grossiste === exact('lg_GROSSISTE_ID') && e.delai < 15000,
        JSON.stringify({ recu: fe, delai: e.delai }));
      ok(`${nom} : PDF des écarts sans réserve = base = grille`, e.cips === base && e.cips === ecran, JSON.stringify({ pdf: e.cips, base }));
      const rowsE = e.url ? executerModele('rp_fiche_inventaire_ecart_emplacement', { P_REFERENCE: ID, P_ZONE_ID: fe.zone, P_FAMILLEARTICLE_ID: fe.famille, P_GROSSISTE_ID: fe.grossiste, P_USER: fe.user }) : null;
      ok(`${nom} : requête du modèle des écarts avec ces valeurs = base = grille`, rowsE === base && rowsE === ecran, JSON.stringify({ modele: rowsE, base }));
      const l = await imprimer('btn_print_filtre', /editions\/inventaire-filtre\?/);
      /* suite du plan du 27/12, point 2 : nouvelle edition REST ; les identifiants se lisent dans l'adresse demandee */
      const v = l.url ? new URL(l.url).searchParams : new URLSearchParams();
      const fl = { zone: v.get('lg_ZONE_GEO_ID') || '%', famille: v.get('lg_FAMILLEARTICLE_ID') || '%', grossiste: v.get('lg_GROSSISTE_ID') || '%', user: v.get('lg_USER_ID') || '%' };
      ok(`${nom} : liste imprimée par « Imprimer » : le modèle reçoit l'identifiant exact, en moins de 15 s`,
        fl.zone === exact('lg_ZONE_GEO_ID') && fl.famille === exact('lg_FAMILLEARTICLE_ID') && fl.grossiste === exact('lg_GROSSISTE_ID') && l.delai < 15000, JSON.stringify({ recu: fl, delai: l.delai }));
      const rowsL = l.url ? executerModele('rp_fiche_inventaire_filtre', { P_REFERENCE: ID, P_ZONE_ID: fl.zone, P_FAMILLEARTICLE_ID: fl.famille, P_GROSSISTE_ID: fl.grossiste, P_USER: fl.user,
        P_SEARCH: '%%', P_FILTRE: '', P_ALERTE: 0 }, 1) : null;
      ok(`${nom} : PDF de la liste = base = grille`, l.cips === base && l.cips === ecran, JSON.stringify({ pdf: l.cips, base }));
      ok(`${nom} : requête de l'ancien modèle de la liste avec ces valeurs = base`, rowsL === base, JSON.stringify({ modele: rowsL, base }));
      if (avecReserve) {
        await reserve(true);
        const r = await imprimer('btn_print_ecart', /inventaire\/ecarts\/pdf\?/);
        await reserve(false);
        ok(`${nom} : avec « Afficher réserve : OUI » (API REST), PDF = base = édition d'avant, en moins de 15 s`, r.cips === base && r.cips === rowsE && r.delai < 15000, JSON.stringify({ rest: r.cips, ancienne: rowsE, base, delai: r.delai }));
      }
    };

    /* ----- emplacement « Default » ----- */
    const libZone = (z) => q(`SELECT str_LIBELLEE FROM t_zone_geographique WHERE lg_ZONE_GEO_ID = '${z}'`);
    await choisir('lg_ZONE_GEO_ID', libZone(DEFAUT));
    const zoneEcran = await p.evaluate(() => Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie());
    ok('Emplacement « ' + libZone(DEFAUT) + ' » choisi dans la liste (identifiant ' + DEFAUT + ')', zoneEcran === DEFAUT, zoneEcran);
    await controler('Emplacement « ' + libZone(DEFAUT) + ' »', 'lg_ZONE_GEO_ID', DEFAUT, true);

    /* ----- « Tous » : rien ne doit disparaitre ----- */
    /* retour du 12/12 (point 1a) : « Tous » n'est plus dans les resultats d'une recherche ; il se choisit champ vide,
       liste ouverte par F3 puis fleche bas (comme l'utilisateur) */
    await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').getView().focus());
    await p.keyboard.press('F3'); await p.waitForTimeout(300); await p.keyboard.press('ArrowDown');
    await p.waitForFunction(() => { const c = Ext.getCmp('lg_ZONE_GEO_ID'); return c.isExpanded && !c.getStore().isLoading(); }, null, { timeout: 10000 }).catch(() => {});
    await p.waitForTimeout(600);
    const tous = await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: /^Tous$/ }).first();
    if (await tous.isVisible().catch(() => false)) {
      await tous.click(); await attendreGrille();
      await controler('Emplacement « Tous »', '', '', false);
    } else {
      ok('Valeur « Tous » présente dans la liste des emplacements (champ vide, liste ouverte)', false);
    }

    /* ----- famille ----- */
    const libFam = q(`SELECT str_LIBELLE FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID = '${FAM}'`);
    await choisir('lg_FAMILLEARTICLE_ID', libFam);
    await controler('Famille « ' + libFam + ' »', 'lg_FAMILLEARTICLE_ID', FAM, false);

    /* ----- grossiste (fiche rouverte : filtres remis a zero) ----- */
    await V.cliquer(p, '#btn_back'); await p.waitForTimeout(800);
    await ouvrirFiche();
    if (GRO) {
      const libGro = q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${GRO}'`);
      await choisir('lg_GROSSISTE_ID', libGro);
      await controler('Grossiste « ' + libGro + ' »', 'lg_GROSSISTE_ID', GRO, false);
    } else {
      ok('Jeu d\'essai : un grossiste présent sur une partie des lignes seulement', false, JSON.stringify(gros));
    }
    await V.cliquer(p, '#btn_back'); await p.waitForTimeout(800);

    ok('Bilan : aucune ligne d\'inventaire ni aucun stock modifiés par les impressions', traces() === avant);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, String(x.message).replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(-12).join(' | '));
  } finally {
    if (b) { await b.close(); }
    nettoyer();
    for (const f of CREES) { try { fs.unlinkSync(f); } catch (x) { /* deja retire */ } }
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}'`) === '0' && q(`SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'`) === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
