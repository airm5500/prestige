/* PLAN DU 29/11, POINT 4 : tableau de bord, carte « Alertes » : nouvelles alertes et alertes cochees / decochees.
 *
 * Jeu d'essai (marque E2EP4, retire a la fin), produits et BL existants lus sans les modifier :
 *  - retours fournisseurs : R1 (BL1, 2 lignes, quantites 2 et 1), R2 (BL1, quantite 5), R3 (BL2) ; R4 en cours
 *    (exclu) ; R5 il y a 10 jours (exclu a 7 jours, compte a 30) ;
 *  - ventes annulees : V1 (2 lignes) et sa copie negative (exclue), V2 (quantite 3) ; V3 non annulee (exclue) ; V4
 *    annulee il y a 10 jours ;
 *  - ajustements : A1 (+3 et -2), A2 (+1, sans motif) ; A3 en cours (exclu) ; A4 il y a 10 jours ;
 *  - modifications de prix : 2 a la vente E2EP4V01 (meme groupe), 2 a la fiche article sans reference (meme jour, meme
 *    auteur : meme groupe), 1 a la commande E2EP4C01, 1 il y a 10 jours ;
 *  - factures : organisme 1 avec 4 impayees, 1 reglee en partie, 1 soldee ; organisme 2 avec 2 impayees et 1 reglee en
 *    partie (retenu au seuil 2, pas au seuil 3).
 * Controles, par les clics de l'ecran (reglages de la carte, clic sur la ligne, « Imprimer ») :
 *  - rapprochement : compteur de la carte = requete SQL independante = fenetre (groupes, lignes) = PDF (sections,
 *    lignes) ; groupes d'essai = calcul a la main, ligne par ligne ; periodes 30 et 7 jours ; seuils 2 et 3 ;
 *  - decoche : une alerte decochee n'est ni envoyee par le serveur ni affichee ; tout decoche : reponse vide ;
 *  - ergonomie a 1280x600 : fenetre dans l'ecran, « Imprimer » visible, colonnes entieres, sans defilement horizontal ;
 *    aucune erreur JavaScript, aucune fenetre surgissante ; PDF affiche sous le plafond ;
 *  - bilan : la consultation n'ecrit rien dans les tables lues ; jeu d'essai retire, preferences remises.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const DB = process.env.DB_TEST || ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '--raw', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').replace(/\n$/, '');
const lignes = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const M = 'E2EP4';
const PDF_MAX_MS = 15000;
const nombre = (s) => Number(String(s).replace(/[\s  ]/g, '')) || 0;
const fr = (v) => Math.round(v).toLocaleString('fr-FR');
const egalTexte = (a, b) => String(a).replace(/[\s  ]+/g, ' ').trim() === String(b).replace(/[\s  ]+/g, ' ').trim();

const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const AUTRE = q(`SELECT lg_USER_ID FROM t_user WHERE lg_USER_ID <> '${ADMIN}' ORDER BY lg_USER_ID LIMIT 1`);
const NOM = (u) => q(`SELECT TRIM(CONCAT(IFNULL(str_FIRST_NAME, ''), ' ', IFNULL(str_LAST_NAME, ''))) FROM t_user WHERE lg_USER_ID = '${u}'`);
const PRODUITS = lignes(`SELECT lg_FAMILLE_ID, TRIM(int_CIP), TRIM(str_NAME) FROM t_famille WHERE str_STATUT = 'enable' AND TRIM(IFNULL(int_CIP, '')) <> ''
  AND TRIM(IFNULL(str_NAME, '')) <> '' ORDER BY lg_FAMILLE_ID LIMIT 3`);
const BL = lignes(`SELECT b.lg_BON_LIVRAISON_ID, TRIM(b.str_REF_LIVRAISON) FROM t_bon_livraison b WHERE TRIM(IFNULL(b.str_REF_LIVRAISON, '')) <> ''
  GROUP BY TRIM(b.str_REF_LIVRAISON) HAVING COUNT(*) = 1 ORDER BY b.lg_BON_LIVRAISON_ID LIMIT 2`);
const GROSSISTE = lignes(`SELECT lg_GROSSISTE_ID, TRIM(str_LIBELLE) FROM t_grossiste ORDER BY lg_GROSSISTE_ID LIMIT 1`)[0];
const MOTIF_R = lignes(`SELECT lg_MOTIF_RETOUR, TRIM(str_LIBELLE) FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 2`);
const MOTIF_A = lignes(`SELECT id, TRIM(libelle) FROM motif_ajustement ORDER BY id LIMIT 2`);
const TABLES = ['t_retour_fournisseur', 't_retour_fournisseur_detail', 't_preenregistrement', 't_preenregistrement_detail', 't_ajustement', 't_ajustement_detail',
  't_mouvementprice', 't_facture', 't_tiers_payant'];
const AUJOURDHUI = q(`SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')`);
const comptes = () => TABLES.map((t) => t + '=' + q(`SELECT COUNT(*) FROM ${t}`)).join(' ');

/* une ligne copiee d'une ligne existante (colonnes obligatoires remplies), puis les champs du jeu d'essai */
const cloner = (table, source, champs) => q(`CREATE TEMPORARY TABLE tmp_p4 AS SELECT * FROM ${table} WHERE ${source} LIMIT 1;
  UPDATE tmp_p4 SET ${champs}; INSERT INTO ${table} SELECT * FROM tmp_p4; DROP TEMPORARY TABLE tmp_p4;`);
const AUJ = (s) => `CURDATE() + INTERVAL ${s} SECOND`;
const ANCIEN = (s) => `CURDATE() - INTERVAL 10 DAY + INTERVAL ${s} SECOND`;

/* ------------------------------------------------------------------ jeu d'essai */
const RETOURS = [
  ['R1', 0, 'enable', AUJ(60), [[0, 2, 1500, 0], [1, 1, 3200, 1]]],
  ['R2', 0, 'enable', AUJ(120), [[2, 5, 700, 0]]],
  ['R3', 1, 'enable', AUJ(180), [[0, 1, 1500, 1]]],
  ['R4', 1, 'is_Process', AUJ(200), [[1, 9, 100, 0]]],
  ['R5', 0, 'enable', ANCIEN(60), [[1, 4, 250, 0]]]];
/* [nom, annulee, prix, date d'annulation, parent, lignes [produit, quantite, montant]] */
const VENTES = [
  ['V1', 1, 9000, AUJ(300), null, [[0, 2, 6000], [1, 1, 3000]]],
  ['V1N', 0, -9000, null, 'V1', [[0, -2, -6000], [1, -1, -3000]]],
  ['V2', 1, 4500, AUJ(360), null, [[2, 3, 4500]]],
  ['V3', 0, 2000, null, null, [[0, 1, 2000]]],
  ['V4', 1, 1000, ANCIEN(300), null, [[1, 1, 1000]]]];
const AJUSTEMENTS = [
  ['A1', 'enable', AUJ(400), [[0, 3, 5, 8, 0], [1, -2, 4, 2, 1]]],
  ['A2', 'enable', AUJ(460), [[2, 1, 0, 1, null]]],
  ['A3', 'is_Process', AUJ(470), [[0, 7, 1, 8, 0]]],
  ['A4', 'enable', ANCIEN(400), [[1, 1, 1, 2, 0]]]];
/* [nom, action, ref, auteur, date, produit, ancien, nouveau] */
const PRIX = [
  ['P1', 'VENTE', M + 'V01', ADMIN, AUJ(500), 0, 1000, 1200],
  ['P2', 'VENTE', M + 'V01', ADMIN, AUJ(501), 1, 500, 450],
  ['P3', 'FICHEARTICLE', '', AUTRE, AUJ(520), 2, 2000, 2100],
  ['P4', 'FICHEARTICLE', '', AUTRE, AUJ(530), 0, 1200, 1300],
  ['P5', 'COMMANDE', M + 'C01', ADMIN, AUJ(540), 1, 450, 480],
  ['P6', 'COMMANDE', M + 'C02', ADMIN, ANCIEN(500), 2, 2100, 2200]];
/* [organisme, code, montant, regle] */
const FACTURES = [[1, 'F1', 10000, 0], [1, 'F2', 20000, 0], [1, 'F3', 15000, 0], [1, 'F4', 5000, 0], [1, 'F5', 30000, 12000], [1, 'F6', 8000, 8000],
  [2, 'G1', 7000, 0], [2, 'G2', 9000, 0], [2, 'G3', 11000, 1000]];

function retirer() {
  q(`DELETE d FROM t_retour_fournisseur_detail d JOIN t_retour_fournisseur r ON r.lg_RETOUR_FRS_ID = d.lg_RETOUR_FRS_ID WHERE r.lg_RETOUR_FRS_ID LIKE '${M}%';
    DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID LIKE '${M}%';
    DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID LIKE '${M}%';
    DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}%';
    DELETE FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID LIKE '${M}%';
    DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID LIKE '${M}%';
    DELETE FROM t_mouvementprice WHERE lg_MOUVEMENTPRICE_ID LIKE '${M}%';
    DELETE FROM t_facture WHERE lg_FACTURE_ID LIKE '${M}%';
    DELETE FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID LIKE '${M}%';`);
}

function semer() {
  RETOURS.forEach(([n, bl, statut, date, l]) => {
    cloner('t_retour_fournisseur', '1 = 1', `lg_RETOUR_FRS_ID = '${M}${n}', str_REF_RETOUR_FRS = '${M}${n}', lg_BON_LIVRAISON_ID = '${BL[bl][0]}',
      lg_GROSSISTE_ID = '${GROSSISTE[0]}', lg_USER_ID = '${ADMIN}', dt_DATE = ${date}, str_STATUT = '${statut}'`);
    l.forEach(([pr, qte, paf, mo], i) => cloner('t_retour_fournisseur_detail', '1 = 1', `lg_RETOUR_FRS_DETAIL = '${M}${n}D${i}', lg_RETOUR_FRS_ID = '${M}${n}',
      lg_FAMILLE_ID = '${PRODUITS[pr][0]}', lg_MOTIF_RETOUR = '${MOTIF_R[mo][0]}', int_NUMBER_RETURN = ${qte}, int_PAF = ${paf}`));
  });
  VENTES.forEach(([n, annule, prix, annuleLe, parent, l], k) => {
    cloner('t_preenregistrement', `str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 AND int_PRICE > 0`, `lg_PREENREGISTREMENT_ID = '${M}${n}', str_REF = '${M}${n}',
      str_STATUT = 'is_Closed', b_IS_CANCEL = ${annule}, int_PRICE = ${prix}, dt_ANNULER = ${annuleLe || 'NULL'}, lg_PARENT_ID = ${parent ? `'${M}${parent}'` : 'NULL'},
      dt_UPDATED = ${AUJ(250 + k)}, dt_CREATED = ${AUJ(250 + k)}, lg_USER_ID = '${ADMIN}'`);
    l.forEach(([pr, qte, montant], i) => cloner('t_preenregistrement_detail', '1 = 1', `lg_PREENREGISTREMENT_DETAIL_ID = '${M}${n}D${i}',
      lg_PREENREGISTREMENT_ID = '${M}${n}', lg_FAMILLE_ID = '${PRODUITS[pr][0]}', int_QUANTITY = ${qte}, int_QUANTITY_SERVED = ${qte}, int_PRICE = ${montant}`));
  });
  AJUSTEMENTS.forEach(([n, statut, date, l]) => {
    cloner('t_ajustement', '1 = 1', `lg_AJUSTEMENT_ID = '${M}${n}', str_NAME = 'Ajustement ${M} ${n}', str_COMMENTAIRE = 'essai ${n}', str_STATUT = '${statut}',
      dt_UPDATED = ${date}, dt_CREATED = ${date}, lg_USER_ID = '${ADMIN}'`);
    l.forEach(([pr, qte, avant, apres, mo], i) => cloner('t_ajustement_detail', '1 = 1', `lg_AJUSTEMENTDETAIL_ID = '${M}${n}D${i}', lg_AJUSTEMENT_ID = '${M}${n}',
      lg_FAMILLE_ID = '${PRODUITS[pr][0]}', int_NUMBER = ${qte}, int_NUMBER_CURRENT_STOCK = ${avant}, int_NUMBER_AFTER_STOCK = ${apres},
      motif_ajustement_id = ${mo === null ? 'NULL' : MOTIF_A[mo][0]}`));
  });
  PRIX.forEach(([n, action, ref, u, date, pr, ancien, nouveau]) => cloner('t_mouvementprice', '1 = 1', `lg_MOUVEMENTPRICE_ID = '${M}${n}', lg_FAMILLE_ID = '${PRODUITS[pr][0]}',
    lg_USER_ID = '${u}', str_ACTION = '${action}', str_REF = '${ref}', dt_DAY = DATE(${date}), dt_CREATED = ${date}, dt_UPDATED = ${date}, int_PRICE_OLD = ${ancien},
    int_PRICE_NEW = ${nouveau}, int_ECART = ${nouveau - ancien}`));
  [1, 2].forEach((o) => cloner('t_tiers_payant', '1 = 1', `lg_TIERS_PAYANT_ID = '${M}TP${o}', str_NAME = 'ZZ E2E P4 ORG ${o}', str_FULLNAME = 'ZZ E2E P4 ORGANISME ${o}'`));
  FACTURES.forEach(([o, code, montant, regle], i) => cloner('t_facture', '1 = 1', `lg_FACTURE_ID = '${M}${code}', str_CODE_FACTURE = '${M}${code}',
    dt_DATE_FACTURE = CURDATE() - INTERVAL ${40 - i} DAY, dbl_MONTANT_CMDE = ${montant}, dbl_MONTANT_PAYE = ${regle}, dbl_MONTANT_RESTANT = ${montant - regle},
    str_STATUT = '${regle === 0 ? 'enable' : regle < montant ? 'is_Process' : 'paid'}', tiersPayant = '${M}TP${o}', str_CUSTOMER = 'ZZ E2E P4'`));
}

/* ------------------------------------------------------------------ attendus */
/* requetes independantes du serveur : memes regles, ecrites a part */
const debutSql = (j) => `CURDATE() - INTERVAL ${Math.max(1, j) - 1} DAY`;
const SQL = {
  retours: (j) => lignes(`SELECT COUNT(DISTINCT r.lg_RETOUR_FRS_ID), COUNT(*), COUNT(DISTINCT IFNULL(NULLIF(TRIM(b.str_REF_LIVRAISON), ''), '')), IFNULL(SUM(d.int_NUMBER_RETURN), 0)
    FROM t_retour_fournisseur r JOIN t_retour_fournisseur_detail d ON d.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID LEFT JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = r.lg_BON_LIVRAISON_ID
    WHERE r.str_STATUT = 'enable' AND r.dt_DATE >= ${debutSql(j)}`)[0].map(Number),
  annulees: (j) => lignes(`SELECT COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID), COUNT(*), IFNULL(SUM(d.int_PRICE), 0) FROM t_preenregistrement p
    JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
    WHERE p.b_IS_CANCEL = 1 AND p.str_STATUT = 'is_Closed' AND p.int_PRICE >= 0 AND p.dt_ANNULER >= ${debutSql(j)}`)[0].map(Number),
  ajustements: (j) => lignes(`SELECT COUNT(DISTINCT a.lg_AJUSTEMENT_ID), COUNT(*) FROM t_ajustement a JOIN t_ajustement_detail d ON d.lg_AJUSTEMENT_ID = a.lg_AJUSTEMENT_ID
    WHERE a.str_STATUT = 'enable' AND a.dt_UPDATED >= ${debutSql(j)}`)[0].map(Number),
  prix: (j) => lignes(`SELECT COUNT(*), COUNT(DISTINCT CONCAT(IFNULL(str_ACTION, ''), '|', IF(TRIM(IFNULL(str_REF, '')) = '', CONCAT(DATE(dt_CREATED), '|', IFNULL(lg_USER_ID, '')), TRIM(str_REF)))),
    COUNT(DISTINCT lg_FAMILLE_ID) FROM t_mouvementprice WHERE dt_CREATED >= ${debutSql(j)}`)[0].map(Number),
  impayes: (s) => {
    const o = lignes(`SELECT COUNT(*), IFNULL(SUM(n), 0), IFNULL(SUM(r), 0) FROM (SELECT IFNULL(tiersPayant, '') t,
      SUM(ROUND(IFNULL(dbl_MONTANT_PAYE, 0)) <= 0) n, SUM(IF(ROUND(IFNULL(dbl_MONTANT_PAYE, 0)) <= 0, ROUND(dbl_MONTANT_RESTANT), 0)) r
      FROM t_facture WHERE ROUND(IFNULL(dbl_MONTANT_RESTANT, 0)) > 0 GROUP BY IFNULL(tiersPayant, '')
      HAVING SUM(ROUND(IFNULL(dbl_MONTANT_PAYE, 0)) <= 0) >= ${s}) x`)[0].map(Number);
    const p = lignes(`SELECT COUNT(*), IFNULL(SUM(ROUND(dbl_MONTANT_PAYE)), 0), IFNULL(SUM(ROUND(dbl_MONTANT_RESTANT)), 0) FROM t_facture
      WHERE ROUND(IFNULL(dbl_MONTANT_RESTANT, 0)) > 0 AND ROUND(IFNULL(dbl_MONTANT_PAYE, 0)) > 0`)[0].map(Number);
    /* lignes de la fenetre : impayees et reglees en partie des organismes retenus */
    const l = Number(q(`SELECT COUNT(*) FROM t_facture f JOIN (SELECT IFNULL(tiersPayant, '') t FROM t_facture WHERE ROUND(IFNULL(dbl_MONTANT_RESTANT, 0)) > 0
      GROUP BY IFNULL(tiersPayant, '') HAVING SUM(ROUND(IFNULL(dbl_MONTANT_PAYE, 0)) <= 0) >= ${s}) x ON x.t = IFNULL(f.tiersPayant, '')
      WHERE ROUND(IFNULL(f.dbl_MONTANT_RESTANT, 0)) > 0`));
    return { organismes: o[0], factures: o[1], reste: o[2], partielles: p, lignes: l };
  },
};

/* groupes d'essai, calcul a la main */
const P = (i) => PRODUITS[i];
function groupesEssai(type, jours, seuil) {
  const dans = (date) => jours >= 30 || !/INTERVAL 10 DAY/.test(date);
  if (type === 'retours') {
    const g = {};
    RETOURS.filter((r) => r[2] === 'enable' && dans(r[3])).forEach(([n, bl, , , l]) => {
      const k = 'BL ' + BL[bl][1];
      g[k] = g[k] || [];
      l.forEach(([pr, qte, paf, mo]) => g[k].push([P(pr)[1], P(pr)[2], MOTIF_R[mo][1], M + n, fr(qte), fr(paf), fr(qte * paf)]));
    });
    return g;
  }
  if (type === 'annulees') {
    const g = {};
    VENTES.filter((v) => v[1] === 1 && dans(v[3])).forEach(([n, , , , , l]) => {
      g['Vente ' + M + n] = l.map(([pr, qte, m]) => [P(pr)[1], P(pr)[2], fr(qte), fr(m)]);
    });
    return g;
  }
  if (type === 'ajustements') {
    const g = {};
    AJUSTEMENTS.filter((a) => a[1] === 'enable' && dans(a[2])).forEach(([n, , , l]) => {
      g['Ajustement ' + M + ' ' + n] = l.map(([pr, qte, av, ap, mo]) => [P(pr)[1], P(pr)[2], mo === null ? '' : MOTIF_A[mo][1], fr(qte), fr(av), fr(ap)]);
    });
    return g;
  }
  if (type === 'prix') {
    const g = {};
    PRIX.filter((x) => dans(x[4])).forEach(([, action, ref, u, , pr, a, nv]) => {
      const k = { VENTE: 'Vente', COMMANDE: 'Commande', FICHEARTICLE: 'Fiche article' }[action] + (ref ? ' ' + ref : '') + (ref ? '' : '#' + NOM(u));
      g[k] = g[k] || [];
      g[k].unshift([P(pr)[1], P(pr)[2], null, fr(a), fr(nv), fr(nv - a)]);
    });
    return g;
  }
  const g = {};
  [1, 2].forEach((o) => {
    const f = FACTURES.filter((x) => x[0] === o && x[3] < x[2]);
    if (f.filter((x) => x[3] === 0).length < seuil) { return; }
    g['ZZ E2E P4 ORGANISME ' + o] = f.filter((x) => x[3] === 0).concat(f.filter((x) => x[3] > 0))
      .map(([, c, m, r]) => [M + c, null, r === 0 ? 'Impayée' : 'Réglée en partie', fr(m), fr(r), fr(m - r)]);
  });
  return g;
}

(async () => {
  if (PRODUITS.length < 3 || BL.length < 2 || !GROSSISTE || MOTIF_R.length < 2 || MOTIF_A.length < 2) {
    ok('Base d\'essai : 3 produits, 2 BL, 1 grossiste, 2 motifs de retour et 2 d\'ajustement', false);
    process.exit(1);
  }
  const USER = ADMIN;
  const prefsAvant = q(`SELECT IFNULL((SELECT CONCAT('=', txt_VALEUR) FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord'), '∅')`);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'p4-'));
  retirer();
  const initial = comptes();
  semer();
  const b = await chromium.launch();
  const err = [];
  let dialogues = 0;
  try {
    /* preferences du tableau de bord : on part des valeurs par defaut */
    q(`DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord'`);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { dialogues++; d.dismiss().catch(() => {}); });
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await p.waitForFunction(() => window.testextjs && testextjs.view.tableaubord && Ext.ComponentQuery.query('tableaubord').length, null, { timeout: 90000 });
    await p.locator('[data-evt="retours"]').filter({ visible: true }).first().waitFor({ timeout: 120000 });
    /* les compteurs sont gardes 60 s par le serveur : un test joue juste avant (sans les donnees semees ici) a pu les
       mettre en cache ; « Actualiser » les relit, comme le ferait l'utilisateur */
    await Promise.all([p.waitForResponse((r) => /tableau-bord\/alertes\?/.test(r.url()) && new URL(r.url()).searchParams.get('frais') === '1', { timeout: 60000 }),
      p.locator('[data-tb="actualiser"]').first().click()]);
    await p.waitForTimeout(700);
    const avantConsultation = comptes();

    const ligneCarte = async (type) => {
      const l = p.locator(`[data-evt="${type}"]`).filter({ visible: true }).first();
      await l.scrollIntoViewIfNeeded();
      return (await l.textContent()).replace(/[\s  ]+/g, ' ').trim();
    };
    const regler = async (cle, v) => {
      const champ = p.locator(`input[data-p="${cle}"]`).first();
      if (!(await champ.isVisible())) { await p.locator('[data-periodes]').first().click(); await champ.waitFor({ state: 'visible', timeout: 10000 }); }
      const [rep] = await Promise.all([
        p.waitForResponse((r) => /tableau-bord\/alertes\?/.test(r.url()) && new URL(r.url()).searchParams.get(cle) === String(v), { timeout: 60000 }),
        (async () => { await champ.fill(String(v)); await champ.press('Tab'); })()]);
      await rep.finished();
      await p.waitForTimeout(700);
      return rep.json();
    };
    const ouvrir = async (type) => {
      const [rep] = await Promise.all([p.waitForResponse((r) => /alertes\/evenements\?/.test(r.url()), { timeout: 60000 }),
        p.locator(`[data-evt="${type}"]`).filter({ visible: true }).first().click()]);
      await rep.finished();
      const fen = p.locator('.tb-fenetre').filter({ visible: true }).last();
      await fen.waitFor({ timeout: 30000 });
      await p.waitForTimeout(500);
      return fen.evaluate((f) => ({
        titre: f.querySelector('.x-window-header-text, .x-title-text, .x-header-text').textContent.trim(),
        groupes: Array.from(f.querySelectorAll('.tb-groupe')).map((g) => ({
          titre: g.querySelector('.tb-groupe-titre').textContent.replace(/\s+/g, ' ').trim(),
          lignes: Array.from(g.querySelectorAll('table.tb-fixe tr')).slice(1).map((r) => Array.from(r.querySelectorAll('td')).map((c) => c.textContent.trim())) })),
      }));
    };
    const imprimer = async (nom) => {
      const t0 = Date.now();
      const [rp] = await Promise.all([ctx.waitForEvent('response', { predicate: (r) => /alertes\/evenements\/pdf/.test(r.url()), timeout: 60000 }),
        V.cliquer(p, 'window button[itemId=tbImprimerListe]')]);
      const delai = Date.now() - t0;
      const f = path.join(dossier, nom + '.pdf');
      fs.writeFileSync(f, await (await ctx.request.get(rp.url())).body());
      for (const page of ctx.pages()) { if (page !== p) { await page.close().catch(() => {}); } }
      const texte = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/[  ]/g, ' ');
      return { texte, delai };
    };
    const fermer = async () => {
      await p.evaluate(() => Ext.WindowManager.each((w) => { if (w.isXType && w.isXType('window') && w.hasCls && w.hasCls('tb-fenetre')) { w.close(); } }));
      await p.waitForTimeout(300);
    };
    /* fenetre et PDF : groupes et lignes = SQL ; groupes d'essai = calcul a la main, ligne par ligne */
    const verifierListe = async (type, libelle, nbGroupes, nbLignes, attendu) => {
      const e = await ouvrir(type);
      const lignesEcran = e.groupes.reduce((a, g) => a + g.lignes.length, 0);
      ok(`${libelle} : fenêtre « ${e.titre.slice(0, 90)} » : ${e.groupes.length} groupe(s), ${lignesEcran} ligne(s) = base (${nbGroupes}, ${nbLignes})`,
        e.groupes.length === nbGroupes && lignesEcran === nbLignes && e.titre.includes('(' + nbGroupes + ' ') && e.titre.includes(nbLignes + ' ligne(s)')
        || (type === 'impayes' && e.groupes.length === nbGroupes && lignesEcran === nbLignes && e.titre.includes('(' + nbGroupes + ' organisme(s))')), e.titre);
      const ecarts = [];
      Object.keys(attendu).forEach((k) => {
        const [debut, auteur] = k.split('#');
        const g = e.groupes.filter((x) => x.titre.startsWith(debut + ' ') && (!auteur || (x.titre.includes(auteur) && x.titre.includes(AUJOURDHUI))));
        if (g.length !== 1) { ecarts.push(k + ' : ' + g.length + ' groupe(s)'); return; }
        const att = attendu[k];
        if (type === 'prix' && /^Fiche/.test(debut)) {
          /* groupe du jour et de l'auteur : nos deux lignes y sont, dans l'ordre (plus recente d'abord) */
          const nos = g[0].lignes.filter((l) => att.some((a) => a[0] === l[0] && a[3] === l[3] && a[4] === l[4]));
          if (nos.length !== att.length) { ecarts.push(k + ' : ' + nos.length + ' / ' + att.length); }
          return;
        }
        if (g[0].lignes.length !== att.length) { ecarts.push(k + ' : ' + g[0].lignes.length + ' ligne(s) / ' + att.length); return; }
        /* contenu ligne par ligne (l'ordre a l'interieur d'un groupe suit la base : date, puis designation) */
        const cle = (l, a) => a.map((v, c) => (v === null ? '' : String(l[c]).replace(/[\s  ]+/g, ' ').trim())).join('#');
        const ecran = g[0].lignes.map((l) => cle(l, att[0])).sort(), calc = att.map((a) => cle(a, a)).sort();
        calc.forEach((c, i) => { if (c !== ecran[i]) { ecarts.push(k + ' : ' + ecran[i] + ' / ' + c); } });
      });
      ok(`${libelle} : groupes d'essai (${Object.keys(attendu).length}) = calcul à la main, ligne par ligne`, ecarts.length === 0, ecarts.slice(0, 4).join(' | '));
      const pdf = await imprimer(type + '-' + libelle.replace(/\W+/g, '_'));
      const totaux = (pdf.texte.match(/^\s*TOTAL\s+\d+ ligne\(s\)/gm) || []).map((x) => Number(x.match(/(\d+) ligne/)[1]));
      const sommeLignes = totaux.reduce((a, x) => a + x, 0);
      ok(`${libelle} : PDF : ${totaux.length} section(s), ${sommeLignes} ligne(s) = fenêtre, en ${pdf.delai} ms (plafond ${PDF_MAX_MS})`,
        totaux.length === nbGroupes && (sommeLignes === nbLignes || (type !== 'impayes' && nbLignes >= 2000)) && pdf.delai < PDF_MAX_MS,
        totaux.length + ' / ' + sommeLignes);
      const manquants = [];
      Object.keys(attendu).forEach((k) => {
        const titre = k.split('#')[0];
        if (!pdf.texte.includes(titre)) { manquants.push(titre); }
        attendu[k].forEach((a) => { const re = new RegExp('^\\s*' + a[0] + '\\s.*' + a[a.length - 1].replace(/[\s]/g, '\\s') + '\\s*$', 'm'); if (!re.test(pdf.texte)) { manquants.push(titre + ' ' + a[0]); } });
      });
      ok(`${libelle} : PDF : groupes et lignes d'essai présents (titre, code, dernière colonne)`, manquants.length === 0, manquants.slice(0, 4).join(' | '));
      return e;
    };

    /* 1. periodes 30 puis 7 jours */
    for (const j of [30, 7]) {
      const o = await regler('ev', j);
      const r = SQL.retours(j), a = SQL.annulees(j), aj = SQL.ajustements(j), px = SQL.prix(j);
      const tr = await ligneCarte('retours'), ta = await ligneCarte('annulees'), tj = await ligneCarte('ajustements'), tp = await ligneCarte('prix');
      const per = j === 1 ? 'aujourd\'hui' : 'ces ' + j + ' derniers jours';
      ok(`${j} j : carte « ${tr} » = base`, egalTexte(tr, `Retours fourn.${r[0]} retours fournisseurs sur ${r[2]} BL ${per} (${fr(r[3])} unités)`), r.join(','));
      ok(`${j} j : carte « ${ta} » = base`, egalTexte(ta, `Ventes annulées${a[0]} ventes annulées ${per} (${fr(a[2])})`), a.join(','));
      ok(`${j} j : carte « ${tj} » = base`, egalTexte(tj, `Ajustements${aj[0]} ajustements ${per} (${fr(aj[1])} lignes)`), aj.join(','));
      ok(`${j} j : carte « ${tp} » = base`, egalTexte(tp, `Prix modifiés${fr(px[0])} modifications de prix ${per} (${fr(px[2])} produits)`), px.join(','));
      ok(`${j} j : réponse du serveur = base (retours, annulées, ajustements, prix)`, o.retours.nombre === r[0] && o.retours.lignes === r[1] && o.annulees.nombre === a[0]
        && o.annulees.montant === a[2] && o.ajustements.lignes === aj[1] && o.prix.groupes === px[1], JSON.stringify([o.retours, o.annulees, o.ajustements, o.prix]));
      await verifierListe('retours', j + ' j retours', r[2], r[1], groupesEssai('retours', j));
      if (j === 7) {
        /* ergonomie a 1280x600 sur la fenetre la plus large (7 colonnes) */
        const ergo = await p.evaluate(() => {
          const f = Array.from(document.querySelectorAll('.tb-fenetre')).filter((x) => x.offsetParent).pop(), z = f.getBoundingClientRect();
          const bouton = Ext.ComponentQuery.query('window button[itemId=tbImprimerListe]').filter((x) => x.isVisible()).pop().getEl().dom.getBoundingClientRect();
          const corps = f.querySelector('.x-window-body');
          const coupes = Array.from(f.querySelectorAll('table.tb-fixe th')).filter((t) => t.scrollWidth > t.clientWidth + 1).map((t) => t.textContent);
          return { dedans: z.left >= 0 && z.top >= 0 && z.right <= innerWidth && z.bottom <= innerHeight, imprimer: bouton.bottom <= innerHeight && bouton.width > 20,
            horizontal: corps.scrollWidth > corps.clientWidth + 1, coupes };
        });
        ok('Ergonomie 1280×600 : fenêtre dans l\'écran, « Imprimer » visible, aucun titre de colonne coupé, pas de défilement horizontal',
          ergo.dedans && ergo.imprimer && !ergo.horizontal && ergo.coupes.length === 0, JSON.stringify(ergo));
      }
      await fermer();
      await verifierListe('annulees', j + ' j ventes annulées', a[0], a[1], groupesEssai('annulees', j));
      await fermer();
      await verifierListe('ajustements', j + ' j ajustements', aj[0], aj[1], groupesEssai('ajustements', j));
      await fermer();
      await verifierListe('prix', j + ' j prix', px[1], px[0], groupesEssai('prix', j));
      await fermer();
    }

    /* 2. impayes : seuils 2 puis 3 */
    for (const s of [2, 3]) {
      const o = await regler('imp', s);
      const x = SQL.impayes(s);
      const t = await ligneCarte('impayes');
      const att = `Impayés${fr(x.organismes)} organismes avec au moins ${s} factures impayées (${fr(x.factures)} factures, reste ${fr(x.reste)})`
        + (x.partielles[0] ? ` ; ${fr(x.partielles[0])} réglées en partie : réglé ${fr(x.partielles[1])}, reste ${fr(x.partielles[2])}` : '');
      ok(`Seuil ${s} : carte « ${t.slice(0, 150)} » = base`, egalTexte(t, att), att);
      ok(`Seuil ${s} : réponse = base`, o.impayes.organismes === x.organismes && o.impayes.factures === x.factures && o.impayes.montant === x.reste
        && o.impayes.partielles.factures === x.partielles[0], JSON.stringify(o.impayes));
      const e = await verifierListe('impayes', 'Seuil ' + s + ' impayés', x.organismes, x.lignes, groupesEssai('impayes', 7, s));
      const g1 = e.groupes.find((g) => g.titre.startsWith('ZZ E2E P4 ORGANISME 1'));
      ok(`Seuil ${s} : titre de l'organisme 1 : 4 impayées, reste 50 000 ; 1 réglée en partie : réglé 12 000, reste 18 000`,
        g1 && egalTexte(g1.titre, 'ZZ E2E P4 ORGANISME 1 — 4 facture(s) impayée(s), reste 50 000 — 1 réglée(s) en partie : réglé 12 000, reste 18 000 (5 lignes)'), g1 && g1.titre);
      ok(`Seuil ${s} : organisme 2 (2 impayées) ${s === 2 ? 'retenu' : 'non retenu'}`, e.groupes.some((g) => g.titre.startsWith('ZZ E2E P4 ORGANISME 2')) === (s === 2));
      await fermer();
    }

    /* 3. alertes decochees : ni lues ni affichees */
    const cocher = async (cle, etat) => {
      const c = p.locator(`input[data-off="${cle}"]`).first();
      if ((await c.isChecked()) === etat) { return null; }
      if (!(await c.isVisible())) { await p.locator('[data-periodes]').first().click(); await c.waitFor({ state: 'visible', timeout: 10000 }); }
      const [rep] = await Promise.all([p.waitForResponse((r) => /tableau-bord\/alertes\?/.test(r.url()), { timeout: 60000 }), c.click()]);
      await rep.finished();
      await p.waitForTimeout(600);
      return { url: new URL(rep.url()), o: await rep.json() };
    };
    let d = await cocher('retours', false);
    ok('Décoche « Retours fournisseurs » : demandée sans elle, absente de la réponse et de la carte, les autres restent',
      d.url.searchParams.get('off') === 'retours' && !('retours' in d.o) && 'annulees' in d.o && 'ruptures' in d.o
      && (await p.locator('[data-evt="retours"]').count()) === 0 && (await p.locator('[data-evt="annulees"]').filter({ visible: true }).count()) === 1, d.url.search);
    d = await cocher('ruptures', false);
    ok('Décoche « Ruptures » (alerte existante) : absente de la réponse et de la carte', !('ruptures' in d.o) && (await p.locator('tr[data-liste="ruptures"]').count()) === 0
      && /retours/.test(d.url.searchParams.get('off')), d.url.search);
    const cles = await p.evaluate(() => testextjs.view.tableaubord.TableauBord.prototype.ALERTES.map((x) => x[0]));
    for (const k of cles) { d = (await cocher(k, false)) || d; }
    const clesReponse = Object.keys(d.o).filter((k) => k !== 'success');
    ok(`Tout décoché (${cles.length} alertes) : réponse sans aucune donnée, carte sans ligne, note « ${cles.length} alerte(s) masquée(s) »`,
      clesReponse.length === 0 && (await p.locator('.tb-reglage + table tr').count()) === 0
      && (await p.getByText(cles.length + ' alerte(s) masquée(s)').count()) === 1, clesReponse.join(','));
    for (const k of cles) { d = (await cocher(k, true)) || d; }
    const CHAMP = { reserve: 'suggestionsReserve', rayon: 'suggestionsRayon', commande: 'suggestionsCommande', nonvendus: 'nonVendus' };
    const absents = cles.filter((k) => !((CHAMP[k] || k) in d.o));
    ok(`Tout recoché : les ${cles.length} alertes reviennent (réponse et carte)`, absents.length === 0 && !d.url.searchParams.get('off')
      && (await p.locator('.tb-reglage + table tr').count()) === cles.length, absents.join(',') + ' ; ' + (await p.locator('.tb-reglage + table tr').count()));
    const prefs = q(`SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord'`);
    ok('Préférences : période 7, seuil 3, aucune alerte décochée, relues de la base', /"ev":7/.test(prefs) && /"imp":3/.test(prefs) && /"off":""/.test(prefs), prefs.slice(0, 300));

    ok('Aucune erreur JavaScript, aucune fenêtre surgissante', err.length === 0 && dialogues === 0, err.join(' | '));
    ok('Bilan : la consultation n\'écrit rien dans les tables lues', comptes() === avantConsultation, comptes() + ' / ' + avantConsultation);
  } catch (x) {
    ok('Déroulé sans exception', false, x.stack || x);
  } finally {
    await b.close();
    retirer();
    if (prefsAvant === '∅') {
      q(`DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord'`);
    } else {
      q(`DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord'`);
      q(`INSERT INTO t_preference_utilisateur (lg_USER_ID, str_CLE, txt_VALEUR) VALUES ('${USER}', 'tableau-bord', '${prefsAvant.slice(1).replace(/\\/g, '\\\\').replace(/'/g, "''")}')`);
    }
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Bilan : jeu d\'essai retiré (comptes des tables identiques au départ)', comptes() === initial, comptes() + ' / ' + initial);
    const apres = q(`SELECT IFNULL((SELECT CONCAT('=', txt_VALEUR) FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord'), '∅')`);
    ok('Bilan : préférences du tableau de bord remises à l\'identique', apres === prefsAvant, apres.slice(0, 120) + ' / ' + prefsAvant.slice(0, 120));
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
