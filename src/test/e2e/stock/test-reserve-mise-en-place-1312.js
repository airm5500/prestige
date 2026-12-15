/* DEMANDE DU 12/12 (ferke) : MISE EN PLACE DE LA RÉSERVE à partir des anciennes fiches « R… » / « RV … ».
 *
 * Décisions du 13/12 : le stock de la fiche R est AJOUTÉ à la réserve du produit principal (rayon inchangé), la fiche R
 * passe à 0 puis est désactivée ; les deux sortes de fiches (CIP en R, nom en « RV ») ; l'inventaire est clôturé avant.
 *
 * Parcours à la souris, à 1280×600, onglet MAJ RAPIDES de la réserve :
 *  1. « Mise en place (import) » : fichier CSV (une fiche par son ID, les autres par leur CIP) ; la mise en place
 *     s'ouvre ; lignes en base = attendu (principal, comment, fiabilité, stock vu, stock du fichier) ; les 4 lignes
 *     ignorées du fichier sont affichées avec leur raison (stock 0, pas une fiche R, introuvable, en double) ;
 *  2. écran = base, ligne par ligne ; « Valider les lignes prêtes (1) » : seule la correspondance sûre est prête ;
 *  3. ✓ sur deux correspondances à confirmer (écart fichier / base, noms différents) ; principal choisi pour la fiche
 *     sans principal (recherche par CIP) ; ✕ sur la fiche dont le principal est désactivé ;
 *  4. le stock d'une fiche change après l'affichage : sa validation est refusée, les autres passent ;
 *     confirmation dans le bouton (« Non » ne change rien) ;
 *  5. bilan : fiches R à 0, rayon des principaux inchangé, réserve + stock de la fiche R (ligne de réserve créée au
 *     besoin, produit marqué suivi en réserve), exactement un ajustement et un mouvement général (07) par fiche R, un
 *     mouvement de réserve (motif « Mise en place ») par principal ; total conservé ; rien d'autre touché ;
 *  6. la fiche refusée est revue (stock repris, ✓ à refaire) puis validée ;
 *  7. rapport Excel = base, ligne par ligne ;
 *  8. « Désactiver les fiches R » (confirmation dans le bouton) : fiches, stocks désactivés, date notée ;
 *     « Terminer » (confirmation dans le bouton) ;
 *  9. annulation de la mise en place depuis la liste : tout revient (fiches R réactivées et restockées, réserves
 *     rendues), mouvements inverses rattachés ;
 * Contre-vérification Codex (13/12), cas ajoutés : lot numéroté de la fiche R (sorti à la validation, rendu à
 * l'annulation) ; codes grossiste de la fiche R dont un déjà inactif (l'annulation ne réactive que ce qui a été
 * désactivé) ; stock de la fiche R dans un autre magasin (désactivation refusée tant qu'il n'est pas à 0) ; fichier de
 * plus de 20 000 lignes (refusé, au lieu d'être importé en partie sans le dire).
 * 10. ergonomie : une mise en place de 45 lignes à 1280×600, 1366×768 et 1920×1080 : molette jusqu'à la dernière
 *     ligne, boutons du bas visibles et non recouverts ; puis « Abandonner » (question dans le bouton) la supprime.
 * Le test retire tout ce qu'il a créé (produits ZZAUDIT-MEP-*, mises en place, mouvements, ajustements, journal).
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const privilegeEssai = require('../support/privilege-essai');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ok, q, exec } = C;

const EMPL = '1';
/* principaux : rayon, reserve (null = pas de ligne de reserve), actif */
const PR = [
  { k: 1, rayon: 4, reserve: null, actif: true },
  { k: 2, rayon: 6, reserve: 3, actif: true },
  { k: 3, rayon: 0, reserve: 0, actif: true },
  { k: 4, rayon: 2, reserve: 1, actif: false },
  { k: 5, rayon: 9, reserve: 2, actif: true },
];
/* fiches R : cip, nom, stock */
const FR = [
  { k: 1, cip: 'RZZMEP1', nom: 'RV ZZAUDIT MEP 1', stock: 7 },
  { k: 2, cip: 'RZZMEP2', nom: 'RV ZZAUDIT MEP 2', stock: 12 },
  { k: 3, cip: 'RZZMEP3', nom: 'RV ZZAUDIT AUTRE 500', stock: 1 },
  { k: 4, cip: 'RZZMEP9', nom: 'RV ZZAUDIT MEP 9', stock: 5 },
  { k: 5, cip: 'RZZMEP4', nom: 'RV ZZAUDIT MEP 4', stock: 4 },
  { k: 6, cip: 'RZZMEP6', nom: 'RV ZZAUDIT MEP 6', stock: 0 },
];
const ERGO = 45;
const EMPL2 = 'ZZE2E-MEP-EMPL';
const LOT1 = 'ZZAUDIT-MEP-LOT1';
const G_ACTIF = 'ZZAUDIT-MEP-G1', G_INACTIF = 'ZZAUDIT-MEP-G2';
const IDP = (k) => 'ZZAUDIT-MEP-P' + k;
const IDR = (k) => 'ZZAUDIT-MEP-R' + k;
const IDE = (i) => 'ZZAUDIT-MEP-E' + String(i).padStart(2, '0');
const TOUS = PR.map((x) => IDP(x.k)).concat(FR.map((x) => IDR(x.k))).concat(Array.from({ length: ERGO }, (v, i) => IDE(i + 1)));
const IDS = TOUS.map((x) => "'" + x + "'").join(',');
const RIDS = FR.map((x) => "'" + IDR(x.k) + "'").concat(Array.from({ length: ERGO }, (v, i) => "'" + IDE(i + 1) + "'")).join(',');
const CIPS_R = FR.map((x) => "'" + x.cip + "'").concat(Array.from({ length: ERGO }, (v, i) => "'RZZMEPE" + String(i + 1).padStart(2, '0') + "'")).join(',');
const LOGIN = ENV_E2E.LOGIN;
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + LOGIN + "'");
const droitMaj = privilegeEssai(q, exec, LOGIN, 'P_RESERVE_MAJ_RAPIDE');
const droitAnnuler = privilegeEssai(q, exec, LOGIN, 'P_RESERVE_MAJ_RAPIDE_ANNULER');
/* plan du 14/12, point 2, contre-verification Codex : droit d'annuler un ajustement depuis le menu Ajustements */
const droitAnnulerAjt = privilegeEssai(q, exec, LOGIN, 'P_ANNULER_AJUSTEMENT');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const lignesQ = (sql) => q(sql).split('\n').filter(Boolean).map((l) => l.replace(/\r/g, '').split('\t'));

function retirer() {
  exec(`DELETE FROM maj_rapide_reserve WHERE id IN (SELECT maj_id FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID IN (${IDS}) OR lg_FAMILLE_SOURCE_ID IN (${IDS}));`
    + ` DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` CREATE TEMPORARY TABLE tmp_aj SELECT DISTINCT lg_AJUSTEMENT_ID FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (SELECT lg_AJUSTEMENT_ID FROM tmp_aj)`
    + `   AND NOT EXISTS (SELECT 1 FROM t_ajustement_detail d WHERE d.lg_AJUSTEMENT_ID = t_ajustement.lg_AJUSTEMENT_ID); DROP TEMPORARY TABLE tmp_aj;`
    + ` DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${CIPS_R}) OR str_TYPE_LOG IN (${IDS});`
    + ` DELETE FROM t_lot WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '${EMPL2}';`
    + ` DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${EMPL2}';`);
}

function creerProduit(modele, id, cip, nom, rayon, reserve, actif) {
  exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modele}';`
    + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${id}', int_CIP = '${cip}', int_EAN13 = NULL, str_NAME = '${nom}', str_DESCRIPTION = '${nom}',`
    + ` bool_RESERVE = 0, lg_FAMILLE_PARENT_ID = '${id}', str_STATUT = '${actif ? 'enable' : 'disable'}', int_PAF = 100, int_PRICE = 150;`
    + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
    + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modele}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
    + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${id}-S', lg_FAMILLE_ID = '${id}', int_NUMBER = ${rayon}, int_NUMBER_AVAILABLE = ${rayon}, str_STATUT = 'enable';`
    + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
    + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${id}-Y', '${id}', '1', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${rayon})`
    + (reserve === null ? ';' : `, ('${id}-R', '${id}', '2', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${reserve});`));
}

/* etat d'un produit : rayon dispo|rayon|type 1|reserve (- si pas de ligne)|statut fiche|statut stock|bool_RESERVE */
const etat = (id) => q(`SELECT CONCAT_WS('|', s.int_NUMBER_AVAILABLE, s.int_NUMBER,`
  + ` IFNULL((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '1' AND t.lg_EMPLACEMENT_ID = '${EMPL}'), '-'),`
  + ` IFNULL((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '${EMPL}'), '-'),`
  + ` f.str_STATUT, s.str_STATUT, IFNULL(f.bool_RESERVE, 0))`
  + ` FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${EMPL}' WHERE f.lg_FAMILLE_ID = '${id}'`);
/*
 * produits dont l'etat differe de la reference : un ecart n'est retenu que s'il se retrouve a la relecture (une lecture
 * isolee differente, puis identique, a ete vue trois fois sur ~2 500 lectures ; elle est comptee et affichee, pas cachee)
 */
let lecturesPassageres = [];
const ecarts = (ref) => TOUS.filter((id) => etat(id) !== ref[id]).filter((id) => {
  const v = etat(id);
  if (v === ref[id]) { lecturesPassageres.push(id); return false; }
  return true;
}).map((id) => id + '=' + etat(id) + ' attendu ' + ref[id]);
const total = (id) => etat(id).split('|').slice(0, 4).reduce((a, v, i) => a + (i === 0 || i === 3 ? (Number(v) || 0) : 0), 0);
/* mouvements de reserve : famille|type|qte|rayon avant|reserve avant|rayon apres|reserve apres|origine|motif|source (o/n) */
const mvtReserve = () => lignesQ(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT, int_STOCK_RAYON_APRES,`
  + ` int_STOCK_RESERVE_APRES, IFNULL(str_ORIGINE, '-'), IFNULL(str_MOTIF_MAJ, '-'), IF(lg_MOUVEMENT_SOURCE_ID IS NULL, 'n', 'o'), lg_USER_ID)`
  + ` FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS}) ORDER BY lg_FAMILLE_ID, dt_CREATED, int_STOCK_RESERVE_AVANT`).map((l) => l[0]);
/* ajustements : famille|quantite|avant|apres */
const ajustements = () => lignesQ(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, int_NUMBER, int_NUMBER_CURRENT_STOCK, int_NUMBER_AFTER_STOCK)`
  + ` FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${IDS}) ORDER BY lg_FAMILLE_ID, dt_CREATED, int_NUMBER`).map((l) => l[0]);
/* plan du 14/12, point 2 : ajustements des lignes d'une mise en place (validation : quantites negatives ; annulation :
   positives) : nombre d'ajustements|type|nombre de lignes|o si c'est celui note sur la MAJ */
const ajustementsMep = (id, annulation) => q(`SELECT CONCAT_WS('|', COUNT(DISTINCT a.lg_AJUSTEMENT_ID), IFNULL(MIN(a.str_TYPE), '-'), COUNT(*),`
  + ` IF(MIN(a.lg_AJUSTEMENT_ID) = MAX(a.lg_AJUSTEMENT_ID) AND MIN(a.lg_AJUSTEMENT_ID) = (SELECT ${annulation ? 'lg_AJUSTEMENT_ANNULATION_ID' : 'lg_AJUSTEMENT_ID'}`
  + ` FROM maj_rapide_reserve WHERE id = ${Number(id) || 0}), 'o', 'n')) FROM t_ajustement_detail d JOIN t_ajustement a ON a.lg_AJUSTEMENT_ID = d.lg_AJUSTEMENT_ID`
  + ` WHERE d.lg_FAMILLE_ID IN (${IDS}) AND d.int_NUMBER ${annulation ? '>' : '<'} 0`);
/* mouvements generaux : famille|type|qte|debut|fin|utilisateur */
const hmvt = () => lignesQ(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, typeMvt, qteMvt, qteDebut, qteFinale, lg_USER_ID)`
  + ` FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${IDS}) ORDER BY lg_FAMILLE_ID, createdAt, qteMvt`).map((l) => l[0]);
/* lignes d'une mise en place : source|principal|statut|fiabilite|confirme|source vu|fichier|correspondance */
const lignesMep = (id) => lignesQ(`SELECT CONCAT_WS('|', lg_FAMILLE_SOURCE_ID, lg_FAMILLE_ID, statut, str_FIABILITE, bool_CONFIRME, int_SOURCE_VU,`
  + ` IFNULL(int_SOURCE_FICHIER, '-'), str_CORRESPONDANCE) FROM maj_rapide_reserve_ligne WHERE maj_id = ${Number(id) || 0} ORDER BY lg_FAMILLE_SOURCE_ID`).map((l) => l[0]);

(async () => {
  retirer();
  droitMaj.remettre(); droitMaj.reprendre(); droitAnnuler.remettre(); droitAnnuler.reprendre();
  droitAnnulerAjt.remettre(); droitAnnulerAjt.reprendre();
  droitMaj.accorder(); droitAnnuler.accorder(); droitAnnulerAjt.accorder();
  const modele = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  PR.forEach((x) => creerProduit(modele, IDP(x.k), 'ZZMEP' + x.k, 'ZZAUDIT MEP ' + x.k, x.rayon, x.reserve, x.actif));
  FR.forEach((x) => creerProduit(modele, IDR(x.k), x.cip, x.nom, x.stock, null, true));
  for (let i = 1; i <= ERGO; i++) {
    const n = String(i).padStart(2, '0');
    creerProduit(modele, IDE(i), 'RZZMEPE' + n, 'RV ZZAUDIT MEPE ERGONOMIE ' + n, 1 + (i % 4), null, true);
  }
  /* cas de la contre-verification : lot de R1, codes grossiste de R2 (un inactif), stock de R3 dans un autre magasin */
  const grossistes = q('SELECT lg_GROSSISTE_ID FROM t_grossiste ORDER BY lg_GROSSISTE_ID LIMIT 2').split('\n').map((x) => x.replace(/\r/g, ''));
  exec(`INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, current_stock, dt_CREATED, dt_UPDATED, dt_PEREMPTION, str_STATUT)`
    + ` VALUES ('${LOT1}', '${USER}', '${IDR(1)}', 'ZZLOTMEP1', 7, 7, NOW(), NOW(), NOW() + INTERVAL 1 YEAR, 'enable');`
    + ` INSERT INTO t_famille_grossiste (lg_FAMILLE_GROSSISTE_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, str_CODE_ARTICLE, int_PRICE, int_PAF, str_STATUT, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${G_ACTIF}', '${grossistes[0]}', '${IDR(2)}', 'ZZMEPG1', 150, 100, 'enable', NOW(), NOW()), ('${G_INACTIF}', '${grossistes[1]}', '${IDR(2)}', 'ZZMEPG2', 150, 100, 'disable', NOW(), NOW());`
    + ` CREATE TEMPORARY TABLE tmp_e SELECT * FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${EMPL}';`
    + ` UPDATE tmp_e SET lg_EMPLACEMENT_ID = '${EMPL2}', str_NAME = 'ZZE2E DEPOT MEP', str_DESCRIPTION = 'ZZE2E DEPOT MEP';`
    + ` INSERT INTO t_emplacement SELECT * FROM tmp_e; DROP TEMPORARY TABLE tmp_e;`
    + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${IDR(3)}' AND lg_EMPLACEMENT_ID = '${EMPL}';`
    + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${IDR(3)}-S2', lg_EMPLACEMENT_ID = '${EMPL2}', int_NUMBER = 5, int_NUMBER_AVAILABLE = 5;`
    + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`);
  const lot1 = () => q(`SELECT current_stock FROM t_lot WHERE lg_LOT_ID = '${LOT1}'`);
  const codesR2 = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_GROSSISTE_ID, '=', str_STATUT) ORDER BY lg_FAMILLE_GROSSISTE_ID) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = '${IDR(2)}'`);
  const stockR3Ailleurs = () => q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '|', str_STATUT) FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID = '${IDR(3)}-S2'`);
  const avant = Object.fromEntries(TOUS.map((id) => [id, etat(id)]));
  ok('Jeu d\'essai : 5 principaux (sans ligne de réserve, réserve 0, désactivé…), 6 fiches R (stock 0 compris), 45 fiches d\'ergonomie',
    avant[IDP(1)] === '4|4|4|-|enable|enable|0' && avant[IDP(4)] === '2|2|2|1|disable|enable|0' && avant[IDR(2)] === '12|12|12|-|enable|enable|0',
    JSON.stringify(avant).slice(0, 300));
  const autresMvt = q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const autresStock = q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER)) FROM t_type_stock_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const autresRayon = q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER_AVAILABLE)) FROM t_famille_stock WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  ok('Jeu d\'essai (contre-vérification) : lot de R1 à 7, codes de R2 (un actif, un inactif), R3 à 5 dans un autre magasin',
    lot1() === '7' && codesR2() === `${G_ACTIF}=enable,${G_INACTIF}=disable` && stockR3Ailleurs() === '5|enable', lot1() + ' ' + codesR2() + ' ' + stockR3Ailleurs());
  const autresAjust = q(`SELECT COUNT(*) FROM t_ajustement_detail WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-en-place-'));
  const fichier = path.join(dossier, 'emplacement-reserve.csv');
  fs.writeFileSync(fichier, '﻿ID;CIP;Désignation;Stock rayon\r\n'
    + `${IDR(1)};;RV ZZAUDIT MEP 1;7\r\n;RZZMEP2;RV ZZAUDIT MEP 2;10\r\n;RZZMEP3;RV ZZAUDIT AUTRE 500;1\r\n;RZZMEP9;RV ZZAUDIT MEP 9;5\r\n`
    + ';RZZMEP4;RV ZZAUDIT MEP 4;4\r\n;RZZMEP6;RV ZZAUDIT MEP 6;0\r\n;ZZMEP1;ZZAUDIT MEP 1;4\r\n;RZZMEPINCONNU;X;3\r\n'
    + `${IDR(1)};RZZMEP1;RV ZZAUDIT MEP 1;7\r\n`, 'utf8');
  const fichierErgo = path.join(dossier, 'ergonomie.csv');
  fs.writeFileSync(fichierErgo, 'CIP;Stock\r\n' + Array.from({ length: ERGO }, (v, i) => 'RZZMEPE' + String(i + 1).padStart(2, '0') + ';').join('\r\n'), 'utf8');

  const fenetres = [];
  let s = null, mep = 0, mepErgo = 0;
  const O = '#reservemanagerID #ongletMajRapide';
  const M = O + ' #mpCarte';
  try {
    s = await C.connecter(LOGIN);
    const p = s.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    p.on('dialog', (d) => { fenetres.push('dialog ' + d.message()); d.dismiss().catch(() => {}); });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await pause(1500);
    const onglet = await p.evaluate(() => { const g = Ext.getCmp('reservemanagerID').down('#ongletMajRapide'); return g ? g.tab.getId() : null; });
    await p.click('#' + onglet);
    await p.waitForFunction((o) => { const l = Ext.ComponentQuery.query(o + ' #mlListe')[0]; return l && l.isVisible(true) && !l.getStore().isLoading(); }, O, { timeout: 30000 });

    const importer = async (chemin) => {
      const attente = p.waitForEvent('filechooser', { timeout: 30000 });
      attente.catch(() => {}); /* un echec remonte par l'await ci-dessous, dans le try : le nettoyage se fait */
      await V.cliquer(p, O + ' #mlMiseEnPlace');
      const choix = await attente;
      await choix.setFiles(chemin);
      await p.waitForFunction((m) => { const g = Ext.ComponentQuery.query(m)[0]; return g && g.isVisible(true) && g.majId && g.donnees && g.donnees.id === g.majId; }, M, { timeout: 60000 });
      await pause(500);
      return p.evaluate((m) => Ext.ComponentQuery.query(m)[0].majId, M);
    };
    /* lignes affichees : texte de chaque cellule par dataIndex, et l'identifiant de ligne */
    const ecran = () => p.evaluate((m) => { const g = Ext.ComponentQuery.query(m)[0], cols = g.headerCt.getGridColumns();
      return g.getStore().getRange().map((r) => { const tr = g.getView().getNode(r), td = tr ? Array.from(tr.querySelectorAll('td')) : [];
        const c = {}; cols.forEach((col, i) => { c[col.dataIndex || col.itemId || ('#' + i)] = td[i] ? td[i].innerText.trim() : ''; });
        return { ligneId: r.get('ligneId'), sourceId: r.get('sourceId'), c }; }); }, M);
    const ligneDe = async (sourceId) => (await ecran()).find((l) => l.sourceId === sourceId);
    const attendreRecharge = (avantJson) => p.waitForFunction(([m, a]) => { const g = Ext.ComponentQuery.query(m)[0]; return JSON.stringify(g.toutes) !== a; }, [M, avantJson], { timeout: 15000 }).then(() => pause(300));
    const toutesJson = () => p.evaluate((m) => JSON.stringify(Ext.ComponentQuery.query(m)[0].toutes), M);
    const cellule = async (sourceId, cle) => p.evaluate(([m, sid, k]) => { const g = Ext.ComponentQuery.query(m)[0], r = g.getStore().findRecord('sourceId', sid, 0, false, true, true);
      const cols = g.headerCt.getGridColumns(), i = cols.findIndex((c) => c.itemId === k || c.dataIndex === k), tr = g.getView().getNode(r);
      const td = tr.querySelectorAll('td')[i]; return td.id || (td.id = 'mp-td-' + Math.random().toString(36).slice(2)); }, [M, sourceId, cle]);
    const texteBouton = (id) => p.evaluate(([m, i]) => { const b = Ext.ComponentQuery.query(m + ' ' + i)[0]; return b && b.isVisible(true) ? b.getText() : null; }, [M, id]);
    const message = () => p.evaluate((m) => Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText.trim(), M);

    /* ---- 1. import ---- */
    mep = await importer(fichier);
    const attendu1 = [
      `${IDR(1)}|${IDP(1)}|A_VALIDER|SURE|0|7|7|CIP sans le R`,
      `${IDR(2)}|${IDP(2)}|A_VALIDER|A_CONFIRMER|0|12|10|CIP sans le R`,
      `${IDR(3)}|${IDP(3)}|A_VALIDER|A_CONFIRMER|0|1|1|CIP sans le R`,
      `${IDR(4)}|${IDR(4)}|A_VALIDER|SANS_PRINCIPAL|0|5|5|Aucun produit principal trouvé`,
      `${IDR(5)}|${IDP(4)}|A_VALIDER|A_CONFIRMER|0|4|4|CIP sans le R`,
    ];
    ok('1. Import : une mise en place en cours (type MISE_EN_PLACE, opérateur du test), 5 lignes = attendu (ID ou CIP reconnu, principal, fiabilité, stock vu et du fichier)',
      q(`SELECT CONCAT_WS('|', statut, str_TYPE, lg_USER_ID) FROM maj_rapide_reserve WHERE id = ${Number(mep) || 0}`) === `EN_COURS|MISE_EN_PLACE|${USER}`
      && JSON.stringify(lignesMep(mep)) === JSON.stringify(attendu1), JSON.stringify(lignesMep(mep)));
    const diff1 = ecarts(avant);
    ok('1. Aucun stock ni mouvement touché par l\'import', diff1.length === 0 && mvtReserve().length === 0 && ajustements().length === 0 && hmvt().length === 0,
      diff1.join(' ; ') + ' / mouvements ' + mvtReserve().length + ' / ajustements ' + ajustements().length + ' / hmvt ' + hmvt().length);
    const voir = await texteBouton('#mpVoirIgnorees');
    await V.cliquer(p, M + ' #mpVoirIgnorees');
    await pause(400);
    const ignorees = await p.evaluate((m) => { const g = Ext.ComponentQuery.query(m + ' #mpIgnorees')[0];
      return g.isVisible(true) ? Array.from(g.getView().getEl().dom.querySelectorAll('.x-grid-row')).map((tr) => tr.innerText.replace(/\s+/g, ' ').trim()) : []; }, M);
    ok('1. Les 4 lignes ignorées du fichier sont affichées avec leur raison (stock 0, pas une fiche R, introuvable, en double)',
      voir === 'Voir les 4 lignes ignorées' && ignorees.length === 4 && /^7 .*stock à 0/.test(ignorees[0]) && /^8 ZZMEP1 Pas une fiche de réserve/.test(ignorees[1])
      && /^9 RZZMEPINCONNU Produit introuvable/.test(ignorees[2]) && /^10 .*en double/.test(ignorees[3]), voir + ' ' + JSON.stringify(ignorees));
    await V.cliquer(p, M + ' #mpVoirIgnorees');

    /* ---- 2. ecran = base ---- */
    const base2 = lignesQ(`SELECT CONCAT_WS('|', REPLACE(s.int_CIP, CHAR(9), ''), s.str_NAME, l.int_SOURCE_VU, IFNULL(l.int_SOURCE_FICHIER, ''),`
      + ` IF(l.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID, '', CONCAT(f.int_CIP, ' · ', f.str_NAME)), l.int_RAYON_VU, l.int_RESERVE_VU,`
      + ` IF(l.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID, 0, l.int_RESERVE_VU + l.int_SOURCE_VU)) FROM maj_rapide_reserve_ligne l`
      + ` JOIN t_famille s ON s.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID WHERE l.maj_id = ${mep} ORDER BY s.str_NAME, l.id`).map((l) => l[0]);
    const vus2 = (await ecran()).map((l) => [l.c.sourceCip, l.c.sourceDesignation, l.c.sourceVu, l.c.sourceFichier,
      l.c.principalId.replace(/ \(désactivé\)$/, '').replace('Choisir le produit…', ''), l.c.rayonVu, l.c.reserveVu, l.c.reserveApres].join('|'));
    ok('2. Écran = base, ligne par ligne (fiche R, stocks, principal, rayon, réserve avant et après)', JSON.stringify(vus2) === JSON.stringify(base2), JSON.stringify(vus2) + ' / ' + JSON.stringify(base2));
    const l2 = await ligneDe(IDR(2));
    const ecart = await p.evaluate(([m, sid]) => { const g = Ext.ComponentQuery.query(m)[0], r = g.getStore().findRecord('sourceId', sid, 0, false, true, true);
      return !!g.getView().getNode(r).querySelector('.mp-ecart'); }, [M, IDR(2)]);
    ok('2. Écart fichier / base signalé (cellule marquée et observation sur la ligne)', ecart && /Stock du fichier 10, stock en base 12/.test(l2.c.statut), l2.c.statut);
    ok('2. « Valider les lignes prêtes (1) » : seule la correspondance sûre est prête', await texteBouton('#mpValider') === 'Valider les lignes prêtes (1)', await texteBouton('#mpValider'));

    /* ---- 3. confirmations, principal choisi, retrait ---- */
    for (const k of [2, 3]) {
      const a = await toutesJson();
      const td = await cellule(IDR(k), 'mpColConfirme');
      await p.click('#' + td + ' .x-grid-checkcolumn');
      await attendreRecharge(a);
    }
    ok('3. ✓ sur les deux correspondances à confirmer : enregistré en base', q(`SELECT GROUP_CONCAT(bool_CONFIRME ORDER BY lg_FAMILLE_SOURCE_ID) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID IN ('${IDR(2)}', '${IDR(3)}')`) === '1,1');
    {
      const a = await toutesJson();
      await p.click('#' + await cellule(IDR(4), 'principalId'));
      await pause(300);
      await p.keyboard.type('ZZMEP5', { delay: 40 });
      await p.waitForFunction(() => Array.from(document.querySelectorAll('.x-boundlist')).some((b) => b.offsetParent && /ZZMEP5 · ZZAUDIT MEP 5/.test(b.innerText)), null, { timeout: 15000 });
      await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: 'ZZMEP5' }).first().click();
      await attendreRecharge(a);
    }
    ok('3. Principal choisi pour la fiche sans principal (recherche par CIP) : base = P5, fiabilité « choisie », stocks du principal repris',
      q(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, str_FIABILITE, int_RAYON_VU, int_RESERVE_VU) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID = '${IDR(4)}'`) === `${IDP(5)}|MANUELLE|9|2`);
    {
      const a = await toutesJson();
      /* le ✕ de la ligne (derniere colonne : la grille defile d'elle-meme au clic) */
      const id = await p.evaluate(([m, sid]) => { const g = Ext.ComponentQuery.query(m)[0], r = g.getStore().findRecord('sourceId', sid, 0, false, true, true);
        const e = g.getView().getNode(r).querySelector('.mr-retirer-ligne'); e.id = e.id || 'mp-x-' + Date.now(); return e.id; }, [M, IDR(5)]);
      await p.click('#' + id);
      await attendreRecharge(a);
    }
    ok('3. ✕ sur la fiche dont le principal est désactivé : ligne retirée en base', q(`SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID = '${IDR(5)}'`) === '0');
    ok('3. « Valider les lignes prêtes (4) »', await texteBouton('#mpValider') === 'Valider les lignes prêtes (4)', await texteBouton('#mpValider'));

    /* ---- 4. valeur perimee + validation confirmee dans le bouton ---- */
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 2, int_NUMBER = 2 WHERE lg_FAMILLE_ID = '${IDR(3)}' AND lg_EMPLACEMENT_ID = '${EMPL}'; UPDATE t_type_stock_famille SET int_NUMBER = 2 WHERE lg_FAMILLE_ID = '${IDR(3)}' AND lg_TYPE_STOCK_ID = '1';`);
    const avantVal = Object.fromEntries(TOUS.map((id) => [id, etat(id)]));
    await V.cliquer(p, M + ' #mpValider');
    await pause(300);
    const question = await texteBouton('#mpValider');
    await V.cliquer(p, M + ' #mpNon');
    await pause(300);
    const apresNon = await texteBouton('#mpValider');
    const diff4 = ecarts(avantVal);
    ok('4. Premier clic : la question dans le bouton (« Ajouter 4 fiches R à la réserve ? Oui ») ; « Non » ne change rien',
      question === 'Ajouter 4 fiches R à la réserve ? Oui' && apresNon === 'Valider les lignes prêtes (4)' && mvtReserve().length === 0 && diff4.length === 0,
      question + ' / après Non : ' + apresNon + ' / mouvements ' + mvtReserve().length + ' / ' + diff4.join(' ; '));
    await V.cliquer(p, M + ' #mpValider');
    await pause(300);
    await V.cliquer(p, M + ' #mpValider');
    await p.waitForFunction((m) => /ajoutée/.test(Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText), M, { timeout: 60000 });
    await pause(500);
    ok('4. Validation : 3 fiches ajoutées, la fiche dont le stock a changé est refusée (message et raison sur sa ligne)',
      /^3 fiches R ajoutées à la réserve, 1 refusée/.test(await message())
      && /Le stock a changé/.test(q(`SELECT str_ETAT FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID = '${IDR(3)}'`)), await message());

    /* ---- 5. bilan ---- */
    const att5 = {
      [IDR(1)]: '0|0|0|-|enable|enable|0', [IDR(2)]: '0|0|0|-|enable|enable|0', [IDR(4)]: '0|0|0|-|enable|enable|0',
      [IDP(1)]: '4|4|4|7|enable|enable|1', [IDP(2)]: '6|6|6|15|enable|enable|1', [IDP(5)]: '9|9|9|7|enable|enable|1',
    };
    const diff5 = ecarts(Object.fromEntries(TOUS.map((id) => [id, att5[id] || avantVal[id]])));
    ok('5. Stocks : fiches R à 0, rayon des principaux inchangé, réserve + stock de la fiche R (ligne créée pour P1), suivis en réserve ; rien d\'autre',
      diff5.length === 0, diff5.join(' ; '));
    const somme = (ids, o) => ids.reduce((a, id) => a + o(id), 0);
    ok('5. Total conservé (fiches R + principaux)', somme([IDR(1), IDR(2), IDR(4), IDP(1), IDP(2), IDP(5)], total) === 7 + 12 + 5 + 4 + 6 + 3 + 9 + 2);
    ok('5. Lot numéroté de R1 sorti avec son stock (7 → 0)', lot1() === '0', lot1());
    const attMvt = [`${IDP(1)}|AJUSTEMENT|7|4|0|4|7|MAJ_RAPIDE|Mise en place de la réserve|n|${USER}`,
      `${IDP(2)}|AJUSTEMENT|12|6|3|6|15|MAJ_RAPIDE|Mise en place de la réserve|n|${USER}`,
      `${IDP(5)}|AJUSTEMENT|5|9|2|9|7|MAJ_RAPIDE|Mise en place de la réserve|n|${USER}`];
    ok('5. Exactement un mouvement de réserve par principal (ajustement, avant / après, origine, motif, opérateur)', JSON.stringify(mvtReserve()) === JSON.stringify(attMvt), JSON.stringify(mvtReserve()));
    ok('5. Exactement un ajustement par fiche R (− stock, avant, après 0)', JSON.stringify(ajustements()) === JSON.stringify([`${IDR(1)}|-7|7|0`, `${IDR(2)}|-12|12|0`, `${IDR(4)}|-5|5|0`]), JSON.stringify(ajustements()));
    ok('5. Exactement un mouvement général (07, ajustement négatif) par fiche R, au suivi des mouvements', JSON.stringify(hmvt()) === JSON.stringify([`${IDR(1)}|07|-7|7|0|${USER}`, `${IDR(2)}|07|-12|12|0|${USER}`, `${IDR(4)}|07|-5|5|0|${USER}`]), JSON.stringify(hmvt()));
    ok('5. Lignes validées : opérateur, date, mouvement et ajustement rattachés ; aucune autre trace ailleurs',
      q(`SELECT COUNT(*) FROM maj_rapide_reserve_ligne l JOIN t_mouvement_reserve mv ON mv.lg_MOUVEMENT_ID = l.lg_MOUVEMENT_ID JOIN t_ajustement_detail d ON d.lg_AJUSTEMENTDETAIL_ID = l.lg_AJUSTEMENT_DETAIL_ID`
        + ` WHERE l.maj_id = ${mep} AND l.statut = 'VALIDEE' AND l.lg_USER_VALIDATION = '${USER}' AND DATE(l.dt_VALIDATION) = CURDATE() AND d.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID AND mv.lg_FAMILLE_ID = l.lg_FAMILLE_ID`) === '3'
      && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresMvt
      && q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER)) FROM t_type_stock_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresStock
      && q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER_AVAILABLE)) FROM t_famille_stock WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresRayon
      && q(`SELECT COUNT(*) FROM t_ajustement_detail WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresAjust);

    /* plan du 14/12, point 2 : UN ajustement pour la mise en place (type MAJ rapide, noté sur la MAJ), qui porte ses lignes */
    ok('5. Un seul ajustement pour la mise en place (type MAJ_RAPIDE, noté sur la MAJ), qui porte les 3 lignes des fiches R', ajustementsMep(mep, false) === '1|MAJ_RAPIDE|3|o', ajustementsMep(mep, false));
    /* ---- 6. ligne refusee revue puis validee ---- */
    const l6 = await ligneDe(IDR(3));
    ok('6. La fiche refusée reprend le stock actuel (2) ; sa confirmation est à refaire', l6 && l6.c.sourceVu === '2' && q(`SELECT bool_CONFIRME FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID = '${IDR(3)}'`) === '0', JSON.stringify(l6 && l6.c));
    {
      const a = await toutesJson();
      await p.click('#' + await cellule(IDR(3), 'mpColConfirme') + ' .x-grid-checkcolumn');
      await attendreRecharge(a);
    }
    await V.cliquer(p, M + ' #mpValider');
    await pause(300);
    await V.cliquer(p, M + ' #mpValider');
    await p.waitForFunction((m) => /^1 fiche R ajoutée/.test(Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText), M, { timeout: 60000 });
    ok('6. Confirmée puis validée : fiche à 0, réserve du principal 0 + 2', etat(IDR(3)) === '0|0|0|-|enable|enable|0' && etat(IDP(3)) === '0|0|0|2|enable|enable|1', etat(IDR(3)) + ' ' + etat(IDP(3)));

    /* ---- 7. rapport Excel = base ---- */
    const attente = p.waitForEvent('download', { timeout: 60000 });
    await V.cliquer(p, M + ' #mpRapport');
    const dl = await attente;
    const xlsx = path.join(dossier, 'rapport.xlsx');
    await dl.saveAs(xlsx);
    const py = 'import json,sys,openpyxl\nw=openpyxl.load_workbook(sys.argv[1])\nf=w.worksheets[0]\n'
      + 'print(json.dumps([[("" if c is None else c) for c in r] for r in f.iter_rows(values_only=True)],ensure_ascii=False,default=str))';
    const classeur = JSON.parse(execFileSync('python', ['-X', 'utf8', '-W', 'ignore', '-I', '-c', py, xlsx], { encoding: 'utf8' }));
    const iTete = classeur.findIndex((l) => l[0] === 'CIP fiche R');
    const tete = classeur[iTete] || [];
    const col = (n) => tete.indexOf(n);
    const rap = classeur.slice(iTete + 1).filter((l) => l[0]).map((l) => [l[col('CIP fiche R')], l[col('Stock fiche R')], l[col('CIP principal')], l[col('Quantité reprise')],
      l[col('Réserve avant')], l[col('Réserve après')], l[col('Total après')], l[col('Statut')]].join('|'));
    const baseRap = lignesQ(`SELECT CONCAT_WS('|', REPLACE(s.int_CIP, CHAR(9), ''), l.int_SOURCE_VU, IF(l.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID, '', REPLACE(f.int_CIP, CHAR(9), '')),`
      + ` IFNULL(mv.int_QTE, ''), l.int_RESERVE_VU, l.int_RESERVE, l.int_RAYON + l.int_RESERVE, IF(l.statut = 'VALIDEE', 'Validée', l.statut))`
      + ` FROM maj_rapide_reserve_ligne l JOIN t_famille s ON s.lg_FAMILLE_ID = l.lg_FAMILLE_SOURCE_ID JOIN t_famille f ON f.lg_FAMILLE_ID = l.lg_FAMILLE_ID`
      + ` LEFT JOIN t_mouvement_reserve mv ON mv.lg_MOUVEMENT_ID = l.lg_MOUVEMENT_ID WHERE l.maj_id = ${mep} ORDER BY s.str_NAME, l.id`).map((l) => l[0]);
    ok('7. Rapport Excel = base, ligne par ligne (fiche R, principal, quantité reprise, réserve avant / après, total, statut)',
      rap.length === 4 && JSON.stringify(rap) === JSON.stringify(baseRap), JSON.stringify(rap) + ' / ' + JSON.stringify(baseRap));

    /* contre-verification Codex (seconde relecture) : annulation de l'ajustement de la mise en place par le service du
       bouton « Annuler cet ajustement » du menu Ajustements, avec le droit et un motif valable. Attendu : refus propre a
       la MAJ rapide (code MAJ_RAPIDE), aucun stock ni ajustement modifie. */
    const annulerParMenu = async () => {
      const ajtMep = q(`SELECT lg_AJUSTEMENT_ID FROM maj_rapide_reserve WHERE id = ${mep}`);
      const motif = q("SELECT id FROM t_motif_annulation_stock WHERE statut = 'enable' AND IFNULL(texte_libre, 0) = 0 ORDER BY id LIMIT 1");
      const etatsAv = Object.fromEntries(TOUS.map((id) => [id, etat(id)]));
      const nbAjt = q(`SELECT COUNT(*) FROM t_ajustement`);
      const rep = await p.evaluate(async ([id, m]) => { const x = await fetch('../api/v1/annulation-stock/ajustement/' + encodeURIComponent(id),
        { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ motifId: m, commentaire: 'essai' }) });
        const t = await x.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { /* rien */ }
        return { st: x.status, success: j.success, code: j.code || j.codeError || null, msg: String(j.msg || t).slice(0, 160) }; }, [ajtMep, motif]);
      const bouges = TOUS.filter((id) => etat(id) !== etatsAv[id]);
      return { ok: !!ajtMep && !!motif && rep.success === false && rep.code === 'MAJ_RAPIDE' && bouges.length === 0 && q(`SELECT COUNT(*) FROM t_ajustement`) === nbAjt,
        detail: JSON.stringify({ ajtMep, motif, rep, bouges }) };
    };

    /* ---- 7 bis. fiches R encore actives (avant leur desactivation) ---- */
    {
      const r7 = await annulerParMenu();
      ok('7 bis. Menu Ajustements, fiches R encore actives : l\'ajustement de la mise en place ne s\'annule pas (refus propre à la MAJ rapide, rien ne bouge)', r7.ok, r7.detail);
    }

    /* ---- 8. desactivation, terminer ---- */
    /* 8a. R3 a encore 5 boites dans un autre magasin : sa desactivation est refusee, les 3 autres passent */
    const txtDes = await texteBouton('#mpDesactiver');
    await V.cliquer(p, M + ' #mpDesactiver');
    await pause(300);
    const qDes = await texteBouton('#mpDesactiver');
    await V.cliquer(p, M + ' #mpDesactiver');
    await p.waitForFunction((m) => /désactivée/.test(Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText), M, { timeout: 60000 });
    await pause(800);
    const msg8a = await message();
    ok('8. Désactivation : R3, qui a encore du stock dans un autre magasin, est refusée (raison donnée) ; R1, R2, R4 désactivées ; le stock de l\'autre magasin est intact',
      txtDes === 'Désactiver les fiches R (4)' && qDes === 'Désactiver 4 fiches R ? Oui'
      && [1, 2, 4].every((k) => /\|disable\|disable\|/.test(etat(IDR(k)))) && /\|enable\|enable\|/.test(etat(IDR(3))) && stockR3Ailleurs() === '5|enable'
      && q(`SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND dt_SOURCE_DESACTIVEE IS NOT NULL`) === '3'
      && /1 refusée/.test(msg8a) && await texteBouton('#mpDesactiver') === 'Désactiver les fiches R (1)',
      txtDes + ' / ' + qDes + ' / ' + msg8a + ' / ' + [1, 2, 3, 4].map((k) => etat(IDR(k))).join(' ') + ' / ailleurs ' + stockR3Ailleurs());
    ok('8. Codes grossiste de R2 tous désactivés avec la fiche', codesR2() === `${G_ACTIF}=disable,${G_INACTIF}=disable`, codesR2());
    /* 8b. le stock de l'autre magasin est remis a 0 : R3 se desactive */
    exec(`UPDATE t_famille_stock SET int_NUMBER = 0, int_NUMBER_AVAILABLE = 0 WHERE lg_FAMILLE_STOCK_ID = '${IDR(3)}-S2'`);
    await V.cliquer(p, M + ' #mpDesactiver');
    await pause(300);
    await V.cliquer(p, M + ' #mpDesactiver');
    await p.waitForFunction((m) => /1 fiche R désactivée\./.test(Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText), M, { timeout: 60000 });
    await pause(500);
    ok('8. Stock de l\'autre magasin remis à 0 : R3 désactivée ; les 4 fiches et leurs stocks désactivés, date notée ; bouton retiré',
      [1, 2, 3, 4].every((k) => /\|disable\|disable\|/.test(etat(IDR(k)))) && stockR3Ailleurs() === '0|disable'
      && q(`SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND dt_SOURCE_DESACTIVEE IS NOT NULL`) === '4'
      && await texteBouton('#mpDesactiver') === null, [1, 2, 3, 4].map((k) => etat(IDR(k))).join(' ') + ' / ailleurs ' + stockR3Ailleurs());
    ok('8. Fiche R 5 (retirée) et principal désactivé intacts', etat(IDR(5)) === avant[IDR(5)] && etat(IDP(4)) === avant[IDP(4)]);
    await V.cliquer(p, M + ' #mpTerminer');
    await pause(300);
    await V.cliquer(p, M + ' #mpTerminer');
    await pause(1500);
    ok('8. Toujours un seul ajustement pour la mise en place : la 4e fiche validée plus tard s\'y ajoute (4 lignes)', ajustementsMep(mep, false) === '1|MAJ_RAPIDE|4|o', ajustementsMep(mep, false));
    ok('8. « Terminer » (question dans le bouton) : mise en place terminée', q(`SELECT statut FROM maj_rapide_reserve WHERE id = ${mep}`) === 'VALIDEE');

    /* ---- 8 bis. meme refus apres la desactivation des fiches R ---- */
    {
      const r8 = await annulerParMenu();
      ok('8 bis. Menu Ajustements, après désactivation : refus propre à la MAJ rapide, rien ne bouge', r8.ok, r8.detail);
    }

    /* ---- 9. annulation depuis la liste ---- */
    await V.cliquer(p, M + ' #mpRetour');
    await p.waitForFunction((o) => { const l = Ext.ComponentQuery.query(o + ' #mlListe')[0]; return l.isVisible(true) && !l.getStore().isLoading(); }, O, { timeout: 30000 });
    await pause(500);
    const typeListe = await p.evaluate(([o, id]) => { const g = Ext.ComponentQuery.query(o + ' #mlListe')[0], r = g.getStore().findRecord('id', id, 0, false, true, true);
      if (!r) { return null; } const cols = g.headerCt.getGridColumns(), i = cols.findIndex((c) => c.dataIndex === 'type');
      return g.getView().getNode(r).querySelectorAll('td')[i].innerText.trim(); }, [O, mep]);
    ok('9. La liste montre la mise en place (colonne Type)', typeListe === 'Mise en place', typeListe);
    const dom = await p.evaluate(([o, id]) => { const g = Ext.ComponentQuery.query(o + ' #mlListe')[0], r = g.getStore().findRecord('id', id, 0, false, true, true); return g.getView().getNode(r).id; }, [O, mep]);
    await p.click('#' + dom + ' .x-grid-row-checker');
    await pause(300);
    await V.cliquer(p, O + ' #mlAnnuler');
    await pause(300);
    await V.cliquer(p, O + ' #mlAnnuler');
    await p.waitForFunction((o) => /annulée/.test(Ext.ComponentQuery.query(o + ' #mlMessage')[0].el.dom.innerText), O, { timeout: 60000 });
    await pause(500);
    const att9 = { [IDR(3)]: '2|2|2|-|enable|enable|0', [IDP(1)]: '4|4|4|0|enable|enable|1', [IDP(2)]: '6|6|6|3|enable|enable|1', [IDP(3)]: '0|0|0|0|enable|enable|1', [IDP(5)]: '9|9|9|2|enable|enable|1' };
    const diff9 = ecarts(Object.fromEntries(TOUS.map((id) => [id, att9[id] || avant[id]])));
    ok('9. Annulation : fiches R réactivées et restockées, réserves rendues (P1 garde une ligne à 0), le reste intact', diff9.length === 0, diff9.join(' ; '));
    ok('9. Mouvements inverses : 4 de réserve rattachés à leur origine, 4 ajustements positifs, 4 mouvements généraux 08 ; mise en place et lignes « Annulée »',
      mvtReserve().filter((m) => /\|o\|/.test(m)).length === 4 && ajustements().filter((a) => /^[^|]+\|\d/.test(a)).length === 4
      && hmvt().filter((h) => /\|08\|/.test(h)).length === 4 && q(`SELECT statut FROM maj_rapide_reserve WHERE id = ${mep}`) === 'ANNULEE'
      && q(`SELECT GROUP_CONCAT(DISTINCT statut) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep}`) === 'ANNULEE'
      && q(`SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND dt_SOURCE_DESACTIVEE IS NOT NULL`) === '0',
      JSON.stringify(mvtReserve()) + ' ' + JSON.stringify(ajustements()) + ' ' + JSON.stringify(hmvt()));
    ok('9. Annulation : un seul ajustement d\'annulation (type MAJ_RAPIDE, noté sur la MAJ), 4 lignes positives ; celui de la validation garde ses 4 lignes',
      ajustementsMep(mep, true) === '1|MAJ_RAPIDE|4|o' && ajustementsMep(mep, false) === '1|MAJ_RAPIDE|4|o', ajustementsMep(mep, true) + ' / ' + ajustementsMep(mep, false));
    ok('9. Annulation : le lot de R1 retrouve ses 7 boîtes', lot1() === '7', lot1());
    ok('9. Annulation : seuls les codes grossiste et stocks actifs avant la désactivation sont réactivés (le code déjà inactif le reste)',
      codesR2() === `${G_ACTIF}=enable,${G_INACTIF}=disable` && stockR3Ailleurs() === '0|enable', codesR2() + ' / ailleurs ' + stockR3Ailleurs());

    /* ---- 9b. fichier de plus de 20 000 lignes : refuse, rien n'est cree ---- */
    {
      const gros = path.join(dossier, 'trop-long.csv');
      const lignes = ['CIP;Stock', 'RZZMEPE01;1'];
      for (let i = 0; i < 20000; i++) { lignes.push('RZZTRONQ' + i + ';1'); }
      lignes.push('RZZMEPE02;1');
      fs.writeFileSync(gros, lignes.join('\r\n'), 'utf8');
      const avantMaj = q('SELECT COUNT(*) FROM maj_rapide_reserve');
      await p.evaluate((o) => { Ext.ComponentQuery.query(o + ' #mlMessage')[0].el.dom.innerText = ''; }, O).catch(() => {});
      const attente = p.waitForEvent('filechooser', { timeout: 30000 });
      attente.catch(() => {});
      await V.cliquer(p, O + ' #mlMiseEnPlace');
      await (await attente).setFiles(gros);
      await p.waitForFunction((o) => { const m = Ext.ComponentQuery.query(o + ' #mlMessage')[0]; return m && /\S/.test(m.el.dom.innerText); }, O, { timeout: 120000 }).catch(() => {});
      await pause(800);
      const msgGros = await p.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlMessage')[0].el.dom.innerText.trim(), O);
      const ouverte = await p.evaluate((m) => { const g = Ext.ComponentQuery.query(m)[0]; return !!(g && g.isVisible(true)); }, M);
      ok('9b. Fichier de plus de 20 000 lignes : import refusé avec la raison, aucune mise en place créée', /20 000/.test(msgGros) && !ouverte
        && q('SELECT COUNT(*) FROM maj_rapide_reserve') === avantMaj, msgGros.slice(0, 200) + ' / ouverte ' + ouverte);
      if (ouverte) { await V.cliquer(p, M + ' #mpRetour').catch(() => {}); await pause(1000); }
    }

    /* ---- 10. ergonomie ---- */
    mepErgo = await importer(fichierErgo);
    ok('10. Mise en place de 45 fiches importée', q(`SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ${Number(mepErgo) || 0}`) === String(ERGO));
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await pause(800);
      const vue = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].getView().getEl().id, M);
      const boite = await p.evaluate((v) => { const r = document.getElementById(v).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, vue);
      await p.mouse.move(boite.x, boite.y);
      for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, 400); await pause(30); }
      await pause(400);
      const r = await p.evaluate(([m, v]) => {
        const rows = document.querySelectorAll('#' + v + ' .x-grid-row'), der = rows[rows.length - 1].getBoundingClientRect(), vb = document.getElementById(v).getBoundingClientRect();
        const btn = (id) => { const b = Ext.ComponentQuery.query(m + ' ' + id)[0]; if (!b || !b.isVisible(true)) { return 'cache'; }
          const x = b.el.dom.getBoundingClientRect(); const e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
          return x.bottom <= window.innerHeight && x.top >= 0 && b.el.dom.contains(e) ? 'ok' : 'recouvert'; };
        return { lignes: rows.length, derniere: der.bottom <= vb.bottom + 1 && der.top >= vb.top - 1, terminer: btn('#mpTerminer'), rapport: btn('#mpRapport'),
          valider: btn('#mpValider'), retour: btn('#mpRetour') };
      }, [M, vue]);
      ok(`10. ${w}×${h} : la molette amène la 45e ligne à l'écran ; boutons Terminer, Rapport, Retour visibles et non recouverts (Valider grisé visible)`,
        r.lignes === ERGO && r.derniere && r.terminer === 'ok' && r.rapport === 'ok' && r.retour === 'ok' && r.valider === 'ok', JSON.stringify(r));
    }
    await p.setViewportSize({ width: 1280, height: 600 });
    await pause(500);
    const tAb = await texteBouton('#mpAbandonner');
    await V.cliquer(p, M + ' #mpAbandonner');
    await pause(300);
    const qAb = await texteBouton('#mpAbandonner');
    await V.cliquer(p, M + ' #mpAbandonner');
    await p.waitForFunction((o) => { const l = Ext.ComponentQuery.query(o + ' #mlListe')[0]; return l.isVisible(true) && !l.getStore().isLoading(); }, O, { timeout: 30000 });
    await pause(500);
    ok('10. « Abandonner » (question dans le bouton) : la mise en place sans ligne validée est supprimée, retour à la liste, aucune fiche touchée',
      tAb === 'Abandonner' && qAb === 'Retirer les lignes non validées et sortir ? Oui' && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id = ${Number(mepErgo) || 0}`) === '0'
      && Array.from({ length: ERGO }, (v, i) => IDE(i + 1)).every((id) => etat(id) === avant[id]), tAb + ' / ' + qAb);
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', fenetres.length === 0 && s.erreurs.length === 0, fenetres.concat(s.erreurs).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (s) { await s.b.close().catch(() => {}); }
    retirer();
    droitMaj.reprendre(); droitMaj.remettre(); droitAnnuler.reprendre(); droitAnnuler.remettre();
    droitAnnulerAjt.reprendre(); droitAnnulerAjt.remettre();
    ok('Nettoyage : produits, mises en place, mouvements, ajustements et journal d\'essai retirés, droits remis',
      q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0' && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id IN (${Number(mep) || 0}, ${Number(mepErgo) || 0})`) === '0'
      && q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${IDS})`) === '0' && q(`SELECT COUNT(*) FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${IDS})`) === '0');
    fs.rmSync(dossier, { recursive: true, force: true });
    console.log('Lectures passagères différentes, identiques à la relecture : ' + lecturesPassageres.length + (lecturesPassageres.length ? ' (' + lecturesPassageres.join(', ') + ')' : ''));
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
