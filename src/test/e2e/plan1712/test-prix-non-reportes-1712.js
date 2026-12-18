/* PLAN DU 17/12, POINT 9 : PRIX DE VENTE NON REPORTES A L'ENTREE EN STOCK, PAR JOUR.
 *
 * Constat : a l'entree en stock, la fiche ne prend le prix du BL que s'il a ete modifie dans la commande, ou s'il est
 * plus haut sur une ligne qui n'est pas « tableau » ; les autres ecarts disparaissaient sans trace.
 *
 * Vrai chemin : menu > Bon de livraison, icone « Detail livraison », « ENTREE EN STOCK », confirmations ; puis menu
 * « Prix de vente non reportés », periode du jour, recherche par le n° du BL ; impression et export.
 * Bon d'essai de 6 lignes, 6 produits (hors reserve, sans peremption), quantites 2, 3, 1, 4, 1, 2 :
 *   L1 A : prix BL = fiche + 55             -> reporte (fiche = BL), pas de trace
 *   L2 B : prix BL = fiche − 40             -> non reporte, « Prix BL plus bas »
 *   L3 C : prix BL = fiche + 30             -> non reporte, « Écart de 30 »
 *   L4 D : produit tableau, BL = fiche + 100 -> non reporte, « Produit tableau »
 *   L5 E : prix BL = fiche                  -> rien
 *   L6 F : prix modifie en commande, BL = fiche − 25 -> reporte, pas de trace
 * Regles : exactement 3 traces (B, C, D), motif, prix BL, prix fiche d'avant, n° BL, grossiste, utilisateur ;
 * fiche : A et F prennent le prix du BL, B, C, D, E gardent le leur (non-regression de la regle) ;
 * rapprochement base / ecran / CSV ligne par ligne ; PDF genere ; ergonomie de l'ecran complet a 1280x600, 1366x768,
 * 1920x1080. Tout est retire a la fin, fiches et stocks remis a l'identique.
 * Lancement seul : node src/test/e2e/plan1712/test-prix-non-reportes-1712.js
 */
const fs = require('fs');
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { connexion, cliquer, attendreMessage, repondre } = vues;

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });

const SUF = String(Date.now()).slice(-6);
const BL = 'E2E-PNR-BL-' + SUF, ORD = 'E2E-PNR-ORD-' + SUF, REF = 'E2EPNR' + SUF;
const debut = q('SELECT NOW()');
const CANDIDATS = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND f.int_PRICE > 500 AND f.int_PAF > 0 AND s.int_NUMBER_AVAILABLE BETWEEN 1 AND 500"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (f.int_T IS NULL OR f.int_T = '')"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1";
const G = q('SELECT f.lg_GROSSISTE_ID' + CANDIDATS + ' AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY f.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1');
const P = q(`SELECT f.lg_FAMILLE_ID${CANDIDATS} AND f.lg_GROSSISTE_ID = '${G}' ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'pnr')) LIMIT 6`).split('\n').filter(Boolean);
const LISTE = P.map((x) => `'${x}'`).join(',');
/* id, rang du produit, commande, ecart de prix de vente, prix modifie en commande */
const LIGNES = [['L1', 0, 2, 55, false], ['L2', 1, 3, -40, false], ['L3', 2, 1, 30, false], ['L4', 3, 4, 100, false], ['L5', 4, 1, 0, false], ['L6', 5, 2, -25, true]];
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];

function retirer() {
  exec(`DELETE FROM t_prix_vente_non_reporte WHERE bon_livraison_id = '${BL}';`
    + `DELETE FROM HMvtProduit WHERE pkey LIKE '${BL}-L%'; DELETE FROM MvtTransaction WHERE pkey = '${BL}';`
    + `DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID`
    + ` AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON = '${REF}';`
    + `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON = '${REF}';`
    + `DELETE FROM t_lot WHERE str_REF_LIVRAISON = '${REF}'; DELETE FROM notification WHERE entity_ref = '${BL}';`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${REF}%';`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}';`
    + `DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${ORD}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${ORD}';`);
}
function remettre() {
  retirer();
  if (P.length !== 6) { return; }
  exec(`DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}';`);
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e2e_pnr_t_famille'") === '1') {
    SAUVE.forEach((t) => {
      const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
      exec(`INSERT INTO ${t} SELECT * FROM e2e_pnr_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE e2e_pnr_${t};`);
    });
  }
  exec(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}';`);
}
function creer() {
  SAUVE.forEach((t) => exec(`DROP TABLE IF EXISTS e2e_pnr_${t}; CREATE TABLE e2e_pnr_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${LISTE});`));
  /* D devient « tableau » le temps du test (remis par remettre) */
  exec(`UPDATE t_famille SET int_T = 'T' WHERE lg_FAMILLE_ID = '${P[3]}'`);
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${ORD}', '${REF}', ${LIGNES.length}, '${G}', u.lg_USER_ID, 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` SELECT '${BL}', '${REF}', NOW(), 1000, 0, 1000, '${ORD}', 'enable', NOW(), NOW(), u.lg_USER_ID FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + LIGNES.map(([d, i, cmde, dPrix, prixUni], k) => `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE,`
      + ` int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK, prixUni)`
      + ` SELECT '${BL}-${d}', '${G}', f.lg_FAMILLE_ID, '${BL}', ${cmde}, 0, 0, f.int_PRICE, f.int_PRICE + ${dPrix}, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable',`
      + ` NOW() + INTERVAL ${k} SECOND, NOW(), 0, 0, s.int_NUMBER_AVAILABLE, ${prixUni ? 'f.int_PRICE + ' + dPrix : 'NULL'}`
      + ` FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.lg_FAMILLE_ID = '${P[i]}';`).join(''));
}
const prixFiche = (f) => Number(q(`SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '${f}'`));
const traces = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', famille_id, prix_bl, prix_fiche, motif, ref_bl, IFNULL(grossiste_id, ''), IFNULL(user_id, '')) ORDER BY motif SEPARATOR ';'), '')`
  + ` FROM t_prix_vente_non_reporte WHERE bon_livraison_id = '${BL}'`);

(async () => {
  ok('Précondition : 6 produits candidats d\'un même grossiste', P.length === 6, P.length + ' ' + G);
  if (P.length !== 6) { process.exit(1); }
  remettre();
  creer();
  const avant = P.map(prixFiche);
  const moi = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
  const b = await ENV_E2E.lancer(chromium);
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
    const p = await ctx.newPage();
    const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = async (composant) => {
      const lib = await p.evaluate((c) => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', c, true); return n ? [n.parentNode.get('text'), n.get('text')] : null; }, composant);
      if (!lib) { throw new Error('menu absent : ' + composant); }
      await vues.ouvrirMenu(p, lib[0], lib[1]);
      return lib;
    };

    /* ---- entree en stock par l'ecran ---- */
    await menu('bonlivraisonmanager');
    await p.waitForFunction((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', bl) >= 0; }, BL, { timeout: 120000 });
    const icone = await p.evaluate((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], v = g.getView();
      const n = v.getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', bl)); n.scrollIntoView();
      const img = n.querySelector('img.x-action-col-0'); img.id = img.id || 'e2e-detail-bl'; return img.id; }, BL);
    await p.click('#' + icone);
    await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true), null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    await cliquer(p, '#btn_enterstock');
    if (await attendreMessage(p, 'UNITÉS GRATUITES', 8000)) { await repondre(p, 'yes'); }
    if (!await attendreMessage(p, "Confirmer l'entrée en stock", 20000)) { throw new Error('confirmation absente'); }
    await repondre(p, 'yes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0
      || Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /impression des entrées/.test(m.el.dom.textContent)), null, { timeout: 120000 }).catch(() => {});
    if (await p.evaluate(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0)) {
      await p.waitForFunction(() => /vc-tableau|vc-vide/.test(Ext.ComponentQuery.query('avoirsbonfenetre')[0].getEl().dom.innerHTML), null, { timeout: 60000 });
      await p.click('.vc-pied [data-action=fermer]');
    }
    if (await attendreMessage(p, 'impression des entrées', 60000)) { await repondre(p, 'no'); }
    if (await attendreMessage(p, 'imprimer les étiquettes', 20000)) { await repondre(p, 'no'); }
    await p.waitForTimeout(1500);
    ok('Bon clôturé', q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === 'is_Closed');

    /* ---- regle de report (non-regression) et traces ---- */
    const apres = P.map(prixFiche);
    ok('Fiches : A et F prennent le prix du BL ; B, C, D, E gardent le leur', apres[0] === avant[0] + 55 && apres[5] === avant[5] - 25
      && apres[1] === avant[1] && apres[2] === avant[2] && apres[3] === avant[3] && apres[4] === avant[4], JSON.stringify([avant, apres]));
    const attendu = [[P[1], avant[1] - 40, avant[1], 'BL_PLUS_BAS'], [P[2], avant[2] + 30, avant[2], 'ECART_30'], [P[3], avant[3] + 100, avant[3], 'TABLEAU']]
      .map((l) => l.concat([REF, G, moi]).join('|')).sort((x, y) => (x.split('|')[3] < y.split('|')[3] ? -1 : 1)).join(';');
    ok('Traces : exactement B, C, D, avec motif, prix BL, prix fiche d\'avant, n° BL, grossiste, utilisateur', traces() === attendu, traces() + ' // ' + attendu);

    /* ---- ecran « Prix de vente non reportes » ---- */
    await menu('prixnonreportes');
    await p.waitForFunction(() => { const v = Ext.ComponentQuery.query('prixnonreportes')[0]; return v && v.isVisible(true) && !v.down('#grille').getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await vues.cliquer(p, 'prixnonreportes #recherche');
    await p.keyboard.type(REF, { delay: 20 });
    const lecture = p.waitForResponse((x) => /\/api\/v1\/prix-non-reportes\?/.test(x.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    await lecture;
    await p.waitForTimeout(1000);
    const ecran = await p.evaluate(() => { const g = Ext.ComponentQuery.query('prixnonreportes')[0].down('#grille');
      return { lignes: g.getStore().getRange().map((r) => [r.get('cip'), r.get('prixBl'), r.get('prixFiche'), r.get('ecart'), r.get('motif'), r.get('refBl')].join('|')),
        groupes: Array.from(g.getView().getEl().dom.querySelectorAll('.x-grid-group-title')).map((x) => x.textContent.trim()),
        message: Ext.ComponentQuery.query('prixnonreportes')[0].down('#message').getEl().dom.textContent }; });
    const base = q(`SELECT GROUP_CONCAT(CONCAT_WS('|', cip, prix_bl, prix_fiche, prix_bl - prix_fiche, motif, ref_bl) ORDER BY dt_entree, ref_bl, nom SEPARATOR ';') FROM t_prix_vente_non_reporte WHERE bon_livraison_id = '${BL}'`).split(';');
    ok('Rapprochement : écran = base, ligne par ligne (CIP, prix BL, prix fiche, écart, motif, n° BL)', JSON.stringify(ecran.lignes.slice().sort()) === JSON.stringify(base.slice().sort()), JSON.stringify(ecran.lignes) + ' // ' + JSON.stringify(base));
    const jour = q("SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')");
    ok('Regroupement par jour : « ' + jour + ' — 3 lignes »', ecran.groupes.length === 1 && ecran.groupes[0] === jour + ' — 3 lignes', JSON.stringify(ecran.groupes));
    ok('Compte affiché : 3 lignes, par motif', /^3 lignes : /.test(ecran.message) && /prix bl plus bas/.test(ecran.message) && /produit tableau/.test(ecran.message), ecran.message);

    /* export CSV : meme contenu */
    const dl = p.waitForEvent('download', { timeout: 30000 });
    await vues.cliquer(p, 'prixnonreportes #btnExporter');
    const csv = fs.readFileSync(await (await dl).path(), 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
    const csvLignes = csv.slice(1).map((l) => { const c = l.split(';'); return [c[3], c[5], c[6], c[7], c[1]].join('|'); }).sort();
    const baseCsv = base.map((l) => { const c = l.split('|'); return [c[0], c[1], c[2], c[3], c[5]].join('|'); }).sort();
    ok('Rapprochement : export CSV = base (CIP, prix BL, prix fiche, écart, n° BL)', csv[0].startsWith('Date;N° BL;Grossiste;CIP;Produit') && JSON.stringify(csvLignes) === JSON.stringify(baseCsv), JSON.stringify(csvLignes));
    /* edition PDF : memes criteres */
    const pdf = await p.evaluate(async (r) => { const v = Ext.ComponentQuery.query('prixnonreportes')[0]; const c = v.criteres();
      const x = await fetch('../api/v1/prix-non-reportes/pdf?' + Ext.Object.toQueryString(c)); const t = await x.arrayBuffer();
      return { http: x.status, type: x.headers.get('content-type'), debut: String.fromCharCode.apply(null, new Uint8Array(t.slice(0, 5))), taille: t.byteLength }; }, REF);
    ok('Édition PDF générée sur les mêmes critères', pdf.http === 200 && /pdf/.test(pdf.type) && pdf.debut === '%PDF-' && pdf.taille > 1000, JSON.stringify(pdf));

    /* ergonomie de l'ecran complet */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      const e = await p.evaluate(() => { const v = Ext.ComponentQuery.query('prixnonreportes')[0];
        const boutons = ['#btnRechercher', '#btnImprimer', '#btnExporter'].map((s) => { const b = v.down(s); const r = b.getEl().dom.getBoundingClientRect();
          const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return r.width > 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight && b.getEl().dom.contains(x); });
        const g = v.down('#grille').getView(); const el = g.getEl().dom; el.scrollTop = el.scrollHeight; const n = g.getNodes(); const cadre = el.getBoundingClientRect();
        const der = n.length ? n[n.length - 1].getBoundingClientRect() : null;
        return { boutons, derniere: !!der && der.bottom <= cadre.bottom + 1 && der.bottom <= window.innerHeight }; });
      ok(`Ergonomie ${w}x${h} : boutons visibles et non recouverts, dernière ligne atteinte`, e.boutons.every(Boolean) && e.derniere, JSON.stringify(e));
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    remettre();
    ok('Jeu d\'essai retiré, fiches remises', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === '0' && q(`SELECT COUNT(*) FROM t_prix_vente_non_reporte WHERE bon_livraison_id = '${BL}'`) === '0'
      && q(`SELECT IFNULL(int_T, '') FROM t_famille WHERE lg_FAMILLE_ID = '${P[3]}'`) === '');
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
