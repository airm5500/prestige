/* PLAN DU 15/12, POINTS 8 ET 9 : SUGGESTION RÉSERVE → RAYON, DÉCLENCHEUR LISIBLE, « SANS OBJET », HISTORIQUE D'UNE LIGNE.
 * Point 8 (analyse de 8516045 sur plaque) : la colonne Déclencheur était incompréhensible et une ligne dont la réserve
 * avait été remise à 0 après la création sortait en « Échec » rouge (STOCK_RESERVE_INSUFFISANT). Attendu :
 *  - Déclencheur : « à la création » (rayon, réserve, objectif rayon, manque, proposition ; rayon négatif expliqué)
 *    puis « maintenant » (stock actuel), phrase entière en infobulle ; nombres = base ;
 *  - au traitement, réserve à 0 : « Sans objet » en gris, motif « Rien à envoyer : la réserve est à 0 depuis le
 *    <date> (<mouvement>, <motif>, <login>) » ; réserve partiellement suffisante : « Échec » inchangé ;
 *    calcul et quantités inchangés, aucun mouvement pour ces lignes.
 * Point 9 : bouton « i » par ligne dans la fenêtre de traitement : tableau chronologique (date et heure, ce qui se
 * passe, opérateur, rayon et réserve après chaque étape) depuis le dernier mouvement de réserve avant la création,
 * ventes regroupées, puis une conclusion en clair. Lecture seule.
 *
 * Jeu d'essai (retiré à la fin, produits remis) : une suggestion RAYON de 5 lignes, chronologie posée en base
 * (mouvements de réserve, ventes et ajustements du rayon, à des heures fixes), T0 = il y a 3 jours :
 *  P1 « 8516045 » : T0 réappro rayon 2 (rayon −2 → 0, réserve 11 → 9) ; ventes 2 + 3 (rayon −5) ; création T0+1h
 *     (rayon −5, réserve 9, objectif 6 : manque 11, proposé 9) ; ventes 2 + 2 (rayon −9) ; T0+30h ajustement rayon
 *     +9 « Correction stock » (0) ; T0+30h01 ajustement réserve −9 « Correction stock » (0) → Sans objet ;
 *  P2 réappro : création (rayon 2, réserve 4 : proposé 4) ; T0+2h réappro rayon 4 par un autre opérateur → Sans objet ;
 *  P3 inventaire : création (rayon 1, réserve 5 : proposé 5) ; T0+3h inventaire de réserve 5 → 0 → Sans objet ;
 *  P4 partielle : création (rayon 0, réserve 8 : proposé 6) ; T0+4h ajustement réserve 8 → 3 « Mauvais Etat » → Échec ;
 *  P5 aucun mouvement : création (rayon 3, réserve 10 : proposé 3) → Traitée (rayon 6, réserve 7).
 * Lancement seul : node src/test/e2e/reserve/test-suggestion-explication-1512.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, cliquer, ouvrirMenu } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });
const droits = [privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_TRAITER_RESERVE'), privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_RESERVE')];
/* « é » et autres accents ecrits par leur code : la ligne de commande Windows du client mariadb ne les transmet pas */
const sqlTexte = (t) => 'CONVERT(0x' + Buffer.from(t, 'utf8').toString('hex') + ' USING utf8mb4)';

const SUF = String(Date.now()).slice(-6);
const SID = 'ZZE2E-P8-S-' + SUF, REF_S = 'SR-RAY-Z8' + SUF.slice(-4);
const U1 = q(`SELECT CONCAT(lg_USER_ID, '|', str_LOGIN) FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`).split('|');
const U2 = q(`SELECT CONCAT(lg_USER_ID, '|', str_LOGIN) FROM t_user WHERE str_STATUT = 'enable' AND str_LOGIN <> '${ENV_E2E.LOGIN}' AND str_LOGIN NOT LIKE 'e2e%' ORDER BY lg_USER_ID LIMIT 1`).split('|');
const T0 = q("SELECT DATE_FORMAT(NOW() - INTERVAL 3 DAY, '%Y-%m-%d %H:%i:00')");
const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
const P = q("SELECT s.lg_FAMILLE_ID FROM t_famille_stock s JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND r.lg_EMPLACEMENT_ID = '1' AND r.lg_TYPE_STOCK_ID = '1'"
  + " JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' AND f.str_STATUT = 'enable' AND COALESCE(f.bool_RESERVE, 0) = 0"
  + " AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille v WHERE v.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND v.lg_TYPE_STOCK_ID = '2')"
  + " AND NOT EXISTS (SELECT 1 FROM t_mouvement_reserve m WHERE m.lg_FAMILLE_ID = s.lg_FAMILLE_ID)"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " ORDER BY s.lg_FAMILLE_ID LIMIT 5 OFFSET 11").split('\n').filter(Boolean);
const LISTE = P.map((x) => `'${x}'`).join(',') || "''";
const SAUVE = ['t_famille', 't_famille_stock', 't_type_stock_famille'];

/* minutes depuis T0 -> horodatage SQL */
const t = (min) => `'${T0}' + INTERVAL ${min} MINUTE`;
/* chronologie par produit : [minute, sorte, ...] ; sortes : R (mouvement de reserve : type, qte, rayon avant/apres,
   reserve avant/apres, origine, motif, utilisateur), V (vente : qte, rayon avant), A (ajustement rayon : qte signee,
   rayon avant, motif id) */
const CAS = [
  { nom: 'P1 8516045', creation: { min: 60, rayon: -5, reserve: 9, cible: 6, propose: 9 }, actuel: [0, 0], issue: 'SANS_OBJET',
    evts: [[0, 'R', 'REASSORT', 2, -2, 0, 11, 9, null, null, U1], [20, 'V', 2, 0, U1], [40, 'V', 3, -2, U2], [300, 'V', 2, -5, U1], [360, 'V', 2, -7, U2],
      [1800, 'A', 9, -9, 1, U1], [1801, 'R', 'AJUSTEMENT', 9, 0, 0, 9, 0, null, 'Correction stock <i>z</i>', U1]] },
  { nom: 'P2 réappro', creation: { min: 60, rayon: 2, reserve: 4, cible: 6, propose: 4 }, actuel: [6, 0], issue: 'SANS_OBJET',
    evts: [[10, 'R', 'ASSORT', 1, 3, 2, 3, 4, null, null, U1], [120, 'R', 'REASSORT', 4, 2, 6, 4, 0, null, null, U2]] },
  { nom: 'P3 inventaire', creation: { min: 60, rayon: 1, reserve: 5, cible: 6, propose: 5 }, actuel: [1, 0], issue: 'SANS_OBJET',
    evts: [[15, 'R', 'REASSORT', 1, 0, 1, 6, 5, null, null, U1], [180, 'R', 'AJUSTEMENT', 5, 1, 1, 5, 0, 'INVENTAIRE', null, U2]] },
  { nom: 'P4 partielle', creation: { min: 60, rayon: 0, reserve: 8, cible: 6, propose: 6 }, actuel: [0, 3], issue: 'ECHEC',
    evts: [[5, 'R', 'ASSORT', 2, 2, 0, 6, 8, null, null, U2], [240, 'R', 'AJUSTEMENT', 5, 0, 0, 8, 3, null, 'Mauvais Etat', U1]] },
  { nom: 'P5 aucun mouvement', creation: { min: 60, rayon: 3, reserve: 10, cible: 6, propose: 3 }, actuel: [3, 10], issue: 'TRAITEE',
    evts: [[30, 'R', 'ASSORT', 2, 5, 3, 8, 10, null, null, U1]] }
];

function retirer() {
  exec(`DELETE FROM t_mouvement_reserve WHERE lg_MOUVEMENT_ID LIKE 'ZZE2E-P8-%' OR (lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}' AND lg_USER_ID = '${U1[0]}');`
    + ` DELETE FROM HMvtProduit WHERE uuid LIKE 'ZZE2E-P8-%'; DELETE FROM t_ajustement_detail WHERE lg_AJUSTEMENTDETAIL_ID LIKE 'ZZE2E-P8-%';`
    + ` DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID LIKE 'ZZE2E-P8-%';`
    + ` DELETE FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'; DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}';`
    + ` DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE 'ZZE2E-P8-%';`
    + ` UPDATE t_suggestion_reserve SET lg_EMPLACEMENT_ID = '1' WHERE lg_EMPLACEMENT_ID = 'ZZE2E-P8-E'; DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = 'ZZE2E-P8-E';`);
}
function remettre() {
  retirer();
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'zze2e_p8_t_famille'") === '1') {
    SAUVE.forEach((tb) => {
      const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${tb}'`);
      exec(`INSERT INTO ${tb} SELECT * FROM zze2e_p8_${tb} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE zze2e_p8_${tb};`);
    });
  }
  exec(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}';`);
}
function creer() {
  SAUVE.forEach((tb) => exec(`DROP TABLE IF EXISTS zze2e_p8_${tb}; CREATE TABLE zze2e_p8_${tb} AS SELECT * FROM ${tb} WHERE lg_FAMILLE_ID IN (${LISTE});`));
  exec(`INSERT INTO t_suggestion_reserve (lg_SUGGESTION_RESERVE_ID, str_REF, str_CATEGORIE, str_ORIGINE, str_STATUT, str_COMMENTAIRE, lg_EMPLACEMENT_ID, lg_USER_CREATEUR_ID, dt_CREATED, dt_UPDATED)`
    + ` VALUES ('${SID}', '${REF_S}', 'RAYON', 'AUTOMATIQUE', 'A_TRAITER', 'ZZE2E', '1', '${U1[0]}', ${t(60)}, ${t(60)})`);
  CAS.forEach((c, i) => {
    const f = P[i], k = c.creation, manque = Math.max(0, k.cible - k.rayon);
    let sql = `UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_MINI_RAYON = 5, int_SEUIL_RESERVE = ${k.cible} WHERE lg_FAMILLE_ID = '${f}';`
      + ` UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${c.actuel[0]}, int_NUMBER = ${c.actuel[0]} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1';`
      + ` UPDATE t_type_stock_famille SET int_NUMBER = ${c.actuel[0]} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1';`
      + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
      + ` VALUES ('ZZE2E-P8-T${i}', '${f}', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', ${c.actuel[1]});`
      + ` INSERT INTO t_suggestion_reserve_detail (lg_SUGGESTION_RESERVE_DETAIL_ID, lg_SUGGESTION_RESERVE_ID, lg_FAMILLE_ID, int_QTE_PROPOSEE, int_QTE_RETENUE, int_QTE_DEPLACEE,`
      + ` int_STOCK_RAYON, int_STOCK_RESERVE, int_SEUIL_DECLENCHEUR, int_CIBLE, int_DISPONIBLE, str_FORMULE, str_ETAT, dt_CREATED, dt_UPDATED) VALUES ('${SID}-D${i}', '${SID}', '${f}',`
      + ` ${k.propose}, ${k.propose}, 0, ${k.rayon}, ${k.reserve}, 5, ${k.cible}, ${k.reserve},`
      + ` 'A la creation : rayon ${k.rayon}, seuil reserve ${k.cible}, reserve ${k.reserve}. Il manque ${manque} en rayon et la reserve en contient ${k.reserve} : on envoie le plus petit des deux, ${k.propose}.',`
      + ` 'PROPOSEE', ${t(k.min)}, ${t(k.min)});`;
    c.evts.forEach((e, j) => {
      const id = `ZZE2E-P8-${i}-${j}-${SUF}`;
      if (e[1] === 'R') {
        const [min, , type, qte, ra, rb, va, vb, origine, motif, u] = e;
        sql += ` INSERT INTO t_mouvement_reserve (lg_MOUVEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, lg_EMPLACEMENT_ID, str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT,`
          + ` int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES, dt_CREATED, str_ORIGINE, str_MOTIF_ANNULATION) VALUES ('${id}', '${f}', '${u[0]}', '1', '${type}', ${qte}, ${ra}, ${va}, ${rb}, ${vb},`
          + ` ${t(min)}, ${origine ? `'${origine}'` : 'NULL'}, ${motif ? sqlTexte(motif) : 'NULL'});`;
      } else if (e[1] === 'V') {
        const [min, , qte, avant, u] = e;
        sql += ` INSERT INTO HMvtProduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)`
          + ` VALUES ('${id}', 1, ${t(min)}, DATE(${t(min)}), '${id}', 100, 200, ${avant}, ${avant - qte}, ${qte}, 0, '1', '${f}', '${u[0]}', '02', 0);`;
      } else {
        const [min, , qte, avant, motifId, u] = e;
        sql += ` INSERT INTO t_ajustement (lg_AJUSTEMENT_ID, lg_USER_ID, str_NAME, str_COMMENTAIRE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${id}', '${u[0]}', 'ZZE2E', 'ZZE2E', 'enable', ${t(min)}, ${t(min)});`
          + ` INSERT INTO t_ajustement_detail (lg_AJUSTEMENTDETAIL_ID, int_NUMBER, int_NUMBER_CURRENT_STOCK, int_NUMBER_AFTER_STOCK, lg_FAMILLE_ID, lg_AJUSTEMENT_ID, str_STATUT, dt_CREATED, dt_UPDATED, motif_ajustement_id)`
          + ` VALUES ('${id}', ${qte}, ${avant}, ${avant + qte}, '${f}', '${id}', 'enable', ${t(min)}, ${t(min)}, ${motifId});`
          + ` INSERT INTO HMvtProduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)`
          + ` VALUES ('${id}', 1, ${t(min)}, DATE(${t(min)}), '${id}', 100, 200, ${avant}, ${avant + qte}, ${Math.abs(qte)}, 0, '1', '${f}', '${u[0]}', '${qte > 0 ? '08' : '07'}', 0);`;
      }
    });
    exec(sql);
  });
}
const date = (min) => q(`SELECT DATE_FORMAT(${t(min)}, '%d/%m/%Y %H:%i')`);

/* tableau attendu (point 9), calcule par le test a partir de sa propre chronologie : debut au dernier mouvement de
   reserve avant la creation ; ventes consecutives regroupees ; puis creation et, si traitee, tentative de traitement */
function attendu(c) {
  const lignes = [];
  let rayon = null, reserve = null;
  const premier = c.evts.filter((e) => e[1] === 'R' && e[0] < c.creation.min).map((e) => e[0]).pop();
  const evts = c.evts.filter((e) => e[0] >= (premier === undefined ? -1e9 : premier)).map((e) => ['E', e])
    .concat([['C', [c.creation.min]]]).sort((a, b) => a[1][0] - b[1][0] || (a[0] === 'C' ? 1 : -1));
  for (const [sorte, e] of evts) {
    if (sorte === 'C') {
      lignes.push({ date: date(e[0]), mot: 'Création', login: U1[1], rayon: c.creation.rayon, reserve: c.creation.reserve });
      rayon = c.creation.rayon; reserve = c.creation.reserve;
    } else if (e[1] === 'R') {
      rayon = e[5]; reserve = e[7];
      lignes.push({ date: date(e[0]), mot: e[2] === 'AJUSTEMENT' ? (e[8] === 'INVENTAIRE' ? 'Inventaire' : 'Ajustement') : 'Réappro', login: e[10][1], rayon, reserve });
    } else if (e[1] === 'V') {
      rayon = e[3] - e[2];
      const der = lignes[lignes.length - 1];
      if (der && der.vente) { der.rayon = rayon; der.qte += e[2]; der.n += 1; if (der.logins.indexOf(e[4][1]) < 0) { der.logins.push(e[4][1]); } }
      else { lignes.push({ date: date(e[0]), mot: 'Vente', vente: true, qte: e[2], n: 1, logins: [e[4][1]], rayon, reserve }); }
    } else {
      rayon = e[3] + e[2];
      lignes.push({ date: date(e[0]), mot: 'Ajustement', login: e[5][1], rayon, reserve });
    }
  }
  return lignes;
}

(async () => {
  ok('Précondition : 5 produits hors réserve, sans mouvement de réserve, et un second opérateur', P.length === 5 && U2.length === 2, P.length + ' ' + U2.join('|'));
  if (P.length !== 5 || U2.length !== 2) { process.exit(1); }
  let b = null;
  try {
    droits.forEach((d) => d.accorder());
    retirer();
    creer();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const libR = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
      if (n.get('id') === 'reservemanager') { r = [n.parentNode.get('text'), n.get('text')]; return false; } }); return r; });
    const texte = (h) => String(h).replace(/<[^>]*>/g, '').trim();
    await ouvrirMenu(p, texte(libR[0]), texte(libR[1]));
    await p.waitForFunction(() => { const m = Ext.getCmp('reservemanagerID'); const g = m && m.down('reservegrid'); return g && g.rendered && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.locator('.x-tab').filter({ visible: true, hasText: 'SUGGESTIONS' }).first().click();
    await p.waitForFunction(() => { const g = Ext.getCmp('reservemanagerID').down('reservesuggestionsgrid'); return g && g.rendered && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await p.locator('.x-grid-row').filter({ visible: true, hasText: REF_S }).first().dblclick();
    await p.waitForFunction(() => Ext.ComponentManager.all.getArray().some((x) => x.isXType && x.isXType('button') && x.text === 'Traiter la suggestion' && x.rendered && x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    const grilleT = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window{isVisible()}').filter((x) => x.down('gridpanel'))[0]; return w.down('gridpanel').getId(); });
    const ligneDe = (i) => p.locator('#' + grilleT + ' .x-grid-row').nth(i);
    const ordre = await p.evaluate((g) => Ext.getCmp(g).getStore().getRange().map((r) => r.get('lg_FAMILLE_ID')), grilleT);
    const rang = (i) => ordre.indexOf(P[i]);

    /* ---- point 8 : declencheur ---- */
    for (let i = 0; i < CAS.length; i++) {
      const c = CAS[i], k = c.creation, manque = Math.max(0, k.cible - k.rayon);
      const cel = await ligneDe(rang(i)).evaluate((tr) => { const td = Array.from(tr.querySelectorAll('td')).find((x) => /x-grid-cell-.*/.test(x.className) && x.dataset && x.getAttribute('data-qtip') && /cr.ation/i.test(x.getAttribute('data-qtip')));
        return td ? { court: td.innerText.replace(/\s+/g, ' ').trim(), bulle: td.getAttribute('data-qtip').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() } : null; });
      const b8 = cel ? cel.bulle : '';
      const attendus = [`À la création`, `rayon ${k.rayon}`, `réserve ${k.reserve}`, `objectif rayon ${k.cible}`, `il manque ${manque}`, `on propose ${k.propose}`, `Maintenant : rayon ${c.actuel[0]}, réserve ${c.actuel[1]}`];
      const manquants = attendus.filter((x) => b8.indexOf(x) < 0);
      ok(`8. ${c.nom} : déclencheur en infobulle = base (création, objectif rayon, manque, proposition, maintenant)`, manquants.length === 0 && !/seuil r.serve/i.test(b8), manquants.join(', ') + ' / ' + b8);
      ok(`8. ${c.nom} : rayon négatif expliqué seulement s'il l'est`, (k.rayon < 0) === /rayon est n.gatif/i.test(b8), b8);
      ok(`8. ${c.nom} : texte court lisible dans la cellule`, !!cel && cel.court.length > 0 && cel.court.length <= 60 && cel.court.indexOf(String(k.propose)) >= 0, cel && cel.court);
    }

    /* ---- point 9 avant traitement : bouton « i » de P1 ---- */
    /* la bulle se ferme par sa croix (Echap est verifie a part) */
    const fermerBulle = async () => { const x = p.locator('.x-tip .x-tool-close').filter({ visible: true });
      if (await x.count()) { await x.first().click(); await p.waitForTimeout(400); } };
    const lireHisto = async (i) => {
      const bouton = ligneDe(rang(i)).locator('.sugg-histo-info');
      if (await bouton.count() !== 1) { return null; }
      await bouton.click();
      await p.waitForFunction(() => document.querySelector('.sugg-histo-table') && !document.querySelector('.sugg-histo-chargement'), null, { timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(400);
      const r = await p.evaluate(() => { const tb = document.querySelector('.sugg-histo-table'); if (!tb) { return null; }
        return { lignes: Array.from(tb.querySelectorAll('tbody tr')).map((tr) => Array.from(tr.querySelectorAll('td')).map((td) => td.innerText.replace(/\s+/g, ' ').trim())),
          conclusion: (document.querySelector('.sugg-histo-conclusion') || {}).innerText || '' }; });
      await fermerBulle();
      return r;
    };
    const comparer = (i, h, etape, suite) => {
      const att = attendu(CAS[i]).concat(suite || []);
      const ecarts = [];
      if (!h) { ok(`9. ${etape} ${CAS[i].nom} : bouton « i » et tableau`, false, 'absent'); return; }
      if (h.lignes.length !== att.length) { ecarts.push(`${h.lignes.length} lignes au lieu de ${att.length}`); }
      att.forEach((a, k) => {
        const l = h.lignes[k] || [];
        const [d, quoi, op, ray, resv] = l;
        if (d === undefined || d.indexOf(a.date) !== 0) { ecarts.push(`ligne ${k + 1} date ${d} ≠ ${a.date}`); }
        if (!quoi || quoi.indexOf(a.mot) < 0) { ecarts.push(`ligne ${k + 1} « ${quoi} » sans « ${a.mot} »`); }
        if (a.vente && quoi && quoi.indexOf(a.qte + ' boîte') < 0) { ecarts.push(`ligne ${k + 1} ventes ${quoi} ≠ ${a.qte} boîtes`); }
        const logins = a.logins || [a.login];
        if (!op || logins.some((x) => op.indexOf(x) < 0)) { ecarts.push(`ligne ${k + 1} opérateur ${op} ≠ ${logins.join(', ')}`); }
        if (String(ray) !== String(a.rayon) || String(resv) !== String(a.reserve)) { ecarts.push(`ligne ${k + 1} rayon/réserve ${ray}/${resv} ≠ ${a.rayon}/${a.reserve}`); }
      });
      ok(`9. ${etape} ${CAS[i].nom} : tableau chronologique = base, ligne par ligne`, ecarts.length === 0, ecarts.join(' ; ') + ' // ' + JSON.stringify(h.lignes));
    };
    const h1 = await lireHisto(0);
    comparer(0, h1, 'Avant traitement,');
    ok('9. Avant traitement, P1 : conclusion en clair (ventes sur rayon vide, ajustement du ' + date(1801).slice(0, 5) + ', rien à envoyer)', !!h1
      && /rayon est descendu jusqu.. -9/i.test(h1.conclusion) && h1.conclusion.indexOf(date(1801).slice(0, 5)) >= 0 && /rien . envoyer/i.test(h1.conclusion), h1 && h1.conclusion);
    ok('9. Lecture seule : ouvrir le détail ne change ni le stock ni la ligne', q(`SELECT CONCAT_WS('|', d.str_ETAT, d.int_QTE_RETENUE, s.int_NUMBER_AVAILABLE, r.int_NUMBER) FROM t_suggestion_reserve_detail d JOIN t_famille_stock s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'`
      + ` JOIN t_type_stock_famille r ON r.lg_TYPE_STOCK_FAMILLE_ID = 'ZZE2E-P8-T0' WHERE d.lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D0'`) === 'PROPOSEE|9|0|0');

    /* ---- traitement par l'ecran ---- */
    const statut = () => q(`SELECT str_STATUT FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`);
    await cliquer(p, 'button[text=Traiter la suggestion]');
    const oui = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /^\s*Oui\s*$/ }).first();
    await oui.waitFor({ state: 'visible', timeout: 10000 }).then(() => oui.click()).catch(() => {});
    for (let k = 0; k < 40 && q(`SELECT COUNT(*) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '${SID}' AND str_ETAT = 'PROPOSEE'`) !== '0'; k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(2500);
    /* compte rendu ouvert par-dessus : lu puis ferme */
    const cr = await p.evaluate(() => { const ws = Ext.ComponentQuery.query('window{isVisible()}'); return ws.map((w) => w.getEl().dom.innerText).join(' || '); });
    const crId = await p.evaluate((g) => { const ws = Ext.ComponentQuery.query('window{isVisible()}').filter((w) => !w.down('#' + g) && !w.isXType('messagebox'));
      return ws.length ? ws[ws.length - 1].getId() : null; }, grilleT);
    if (crId) { await p.locator('#' + crId + ' .x-btn').filter({ visible: true, hasText: /^\s*Fermer\s*$/ }).last().click(); await p.waitForTimeout(800); }
    await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading(), grilleT, { timeout: 30000 });
    await p.waitForTimeout(800);

    const lignesBase = q(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, str_ETAT, IFNULL(str_CODE_ECHEC, ''), int_QTE_DEPLACEE, int_QTE_PROPOSEE, int_QTE_RETENUE, IFNULL(str_MOTIF_LIGNE, '')) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`)
      .split('\n').filter(Boolean).map((l) => l.split('|'));
    const base = (i) => lignesBase.find((l) => l[0] === P[i]) || [];
    for (let i = 0; i < CAS.length; i++) {
      const c = CAS[i], l = base(i);
      const vue = await ligneDe(rang(i)).evaluate((tr) => Array.from(tr.querySelectorAll('td')).map((td) => ({ t: td.innerText.replace(/\s+/g, ' ').trim(), c: getComputedStyle(td.querySelector('.x-grid-cell-inner') || td).color })));
      const etat = vue.find((x) => /^(Sans objet|Echec|Échec|Traitee|Traitée|Proposee|Modifiee)$/.test(x.t)) || {};
      const motif = vue[vue.length - 1] || {};
      if (c.issue === 'SANS_OBJET') {
        const mvt = c.evts.filter((e) => e[1] === 'R').pop();
        const libelle = mvt[2] === 'REASSORT' ? /r.appro rayon/i : mvt[8] === 'INVENTAIRE' ? /inventaire/i : /ajustement/i;
        ok(`8. ${c.nom} : « Sans objet » en gris (pas « Échec » rouge)`, etat.t === 'Sans objet' && !/192, 57, 43/.test(etat.c), JSON.stringify(etat));
        ok(`8. ${c.nom} : motif « Rien à envoyer : la réserve est à 0 depuis le ${date(mvt[0])} » avec le mouvement, son motif et l'opérateur`,
          motif.t.indexOf('Rien à envoyer : la réserve est à 0 depuis le ' + date(mvt[0])) === 0 && libelle.test(motif.t) && motif.t.indexOf(mvt[10][1]) >= 0
          && (!mvt[9] || motif.t.indexOf(mvt[9]) >= 0) && motif.t.indexOf('[') < 0, motif.t);
        ok(`8. ${c.nom} : en base, aucune quantité déplacée, quantités inchangées, motif = écran`, l[3] === '0' && l[4] === String(c.creation.propose) && l[5] === String(c.creation.propose)
          && l[6] === motif.t, l.join('|'));
      } else if (c.issue === 'ECHEC') {
        ok(`8. ${c.nom} : réserve partiellement suffisante (3 pour 6) → « Echec » rouge inchangé, STOCK_RESERVE_INSUFFISANT`, /^[EÉ]chec$/.test(etat.t) && l[1] === 'ECHEC' && l[2] === 'STOCK_RESERVE_INSUFFISANT' && l[3] === '0', JSON.stringify(etat) + ' ' + l.join('|'));
      } else {
        ok(`8. ${c.nom} : traitée, 3 déplacées`, /^Trait/.test(etat.t) && l[1] === 'TRAITEE' && l[3] === '3', JSON.stringify(etat) + ' ' + l.join('|'));
      }
    }
    ok('8. Compte rendu : les lignes sans objet y sont dites « Sans objet », la partielle reste en échec', /Sans objet/.test(cr) && /STOCK_RESERVE_INSUFFISANT/.test(cr) && !/RIEN_A_ENVOYER/.test(cr), cr.slice(0, 400));
    /* contre-verification : les sans objet ne sont pas comptes parmi les echecs (1 seul vrai echec : P4) */
    ok('8. Compte rendu : « Echoués : 1 » (P4 seulement) et « Sans objet : 3 » comptés à part', /[EÉ]chou[eé]s\s*:\s*1\b/.test(cr) && /Sans objet\s*:\s*3\b/.test(cr), (cr.match(/Demand[^|]*(\|[^|]*){0,5}/) || [''])[0]);
    /* contre-verification : motif repris d'un texte saisi (« <i>z</i> ») : infobulle affichee en texte, jamais interpretee */
    const qtipMotif = await ligneDe(rang(0)).evaluate((tr) => { const tds = tr.querySelectorAll('td'); const td = tds[tds.length - 1]; return td.getAttribute('data-qtip') || ''; });
    ok('8. Infobulle du motif : texte saisi affiché tel quel (pas de balise interprétée)', qtipMotif.includes('Correction stock') && !qtipMotif.includes('<i>'), qtipMotif);
    /* bilan : stocks et mouvements */
    const stock = (i) => q(`SELECT CONCAT(s.int_NUMBER_AVAILABLE, '/', r.int_NUMBER) FROM t_famille_stock s JOIN t_type_stock_famille r ON r.lg_TYPE_STOCK_FAMILLE_ID = 'ZZE2E-P8-T${i}' WHERE s.lg_FAMILLE_ID = '${P[i]}' AND s.lg_EMPLACEMENT_ID = '1'`);
    ok('8. Bilan : P1 à P4 inchangés, P5 rayon 6 / réserve 7', [0, 1, 2, 3].every((i) => stock(i) === CAS[i].actuel.join('/')) && stock(4) === '6/7', [0, 1, 2, 3, 4].map(stock).join(' '));
    ok('8. Bilan : un seul nouveau mouvement de réserve (P5, réappro rayon de 3), aucun pour les autres', q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID = '${P[4]}', str_TYPE, int_QTE)) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${debut}'`) === '1REASSORT3');

    /* ---- point 9 apres traitement : chaque ligne ---- */
    const tentative = (i, reserveApres, rayonApres, mot) => ({ date: q(`SELECT DATE_FORMAT(dt_UPDATED, '%d/%m/%Y %H:%i') FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D${i}'`),
      mot, login: U1[1], rayon: rayonApres, reserve: reserveApres });
    for (let i = 0; i < CAS.length; i++) {
      const c = CAS[i];
      const suite = c.issue === 'TRAITEE' ? [tentative(i, 7, 6, 'Traitement')] : [tentative(i, c.actuel[1], c.actuel[0], 'Traitement')];
      const h = await lireHisto(i);
      comparer(i, h, 'Après traitement,', suite);
      const regle = c.issue === 'SANS_OBJET' ? /rien . envoyer/i : c.issue === 'ECHEC' ? /seulement 3|ne contient plus que 3/i : /aucun mouvement/i;
      ok(`9. Après traitement, ${c.nom} : conclusion en clair`, !!h && regle.test(h.conclusion), h && h.conclusion);
    }
    /* Echap : ferme la bulle, pas la fenetre de traitement */
    await ligneDe(rang(0)).locator('.sugg-histo-info').click();
    await p.waitForTimeout(1500);
    const avantEchap = await p.evaluate(() => !!Array.from(document.querySelectorAll('.x-tip')).find((x) => x.offsetParent !== null && x.querySelector('.sugg-histo-table')));
    await p.keyboard.press('Escape');
    await p.waitForTimeout(600);
    const apresEchap = await p.evaluate((g) => ({ bulle: !!Array.from(document.querySelectorAll('.x-tip')).find((x) => x.offsetParent !== null && x.querySelector('.sugg-histo-table')),
      fenetre: !!Ext.getCmp(g) && Ext.getCmp(g).isVisible(true) }), grilleT);
    ok('9. Échap ferme la bulle de l\'historique, la fenêtre de traitement reste ouverte', avantEchap && !apresEchap.bulle && apresEchap.fenetre, avantEchap + ' ' + JSON.stringify(apresEchap));
    ok('9. Aucune donnée client dans le détail (ni client, ni ticket, ni ordonnance)', !/client|ordonnance|ticket n/i.test(JSON.stringify(h1 || {})));

    /* ---- ergonomie : fenetre de traitement et bulle du detail aux trois tailles ---- */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      const bouton = ligneDe(rang(0)).locator('.sugg-histo-info');
      const vis = await bouton.count() === 1 && await bouton.isVisible();
      if (vis) { await bouton.click(); await p.waitForTimeout(1500); }
      const m = await p.evaluate(() => { const tip = Array.from(document.querySelectorAll('.x-tip')).find((x) => x.offsetParent !== null && x.querySelector('.sugg-histo-table'));
        if (!tip) { return null; } const r = tip.getBoundingClientRect(), corps = tip.querySelector('.x-tip-body') || tip;
        return { g: Math.round(r.left), d: Math.round(r.right), h: Math.round(r.top), b: Math.round(r.bottom), vw: innerWidth, vh: innerHeight,
          coupeH: corps.scrollWidth > corps.clientWidth + 1, defile: corps.scrollHeight > corps.clientHeight + 1, peutDefiler: /auto|scroll/.test(getComputedStyle(corps).overflowY) }; });
      ok(`[${w}x${h}] 9. Bulle du détail : entière dans l'écran, rien de coupé en largeur, défilement vertical s'il le faut`, !!m && m.g >= 0 && m.d <= m.vw && m.h >= 0 && m.b <= m.vh && !m.coupeH && (!m.defile || m.peutDefiler), JSON.stringify(m));
      await fermerBulle();
      const col = await p.evaluate((g) => { const gr = Ext.getCmp(g), v = gr.getView().getEl().dom; return { hScroll: v.scrollWidth > v.clientWidth + 1, contenu: v.scrollWidth, visible: v.clientWidth, fenetre: gr.up('window').getWidth(),
        colonnes: gr.headerCt.getGridColumns().filter((c) => !c.isHidden()).map((c) => (c.text || '').slice(0, 8) + ':' + c.getWidth()).join(' ') }; }, grilleT);
      ok(`[${w}x${h}] 8-9. Fenêtre de traitement : pas de défilement horizontal ajouté par le bouton « i »`, !col.hScroll, JSON.stringify(col));
    }
    await p.setViewportSize({ width: 1366, height: 768 });
    /* ergonomie de l'ecran complet : fenetre de traitement avec le bouton « i » et le declencheur, aux trois tailles */
    const fenT = await p.evaluate((g) => Ext.getCmp(g).up('window').getId(), grilleT);
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: '#' + fenT, grille: '#' + grilleT, libelle: '8-9. Fenêtre de traitement de la suggestion', boutonsRequis: true });

    /* contre-verification : historique d'une suggestion d'un autre emplacement refuse (comme son detail) */
    /* emplacement d'essai (marque ZZE2E, inactif), copie de la structure du principal, retire a la fin */
    exec(`INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID)`
      + ` SELECT 'ZZE2E-P8-E', lg_COMPTE_CLIENT_ID, 'ZZE2E', 'ZZE2E', NOW(), NOW(), 'disable', lg_TYPEDEPOT_ID FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '1'`);
    const autreEmpl = q("SELECT lg_EMPLACEMENT_ID FROM t_emplacement WHERE lg_EMPLACEMENT_ID = 'ZZE2E-P8-E'");
    if (autreEmpl) {
      exec(`UPDATE t_suggestion_reserve SET lg_EMPLACEMENT_ID = '${autreEmpl}' WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`);
      const rep = await p.evaluate(async (id) => { const r = await fetch('../api/v1/suggestion-reserve/ligne/' + encodeURIComponent(id) + '/historique', { credentials: 'same-origin' }); return r.text(); }, SID + '-D0');
      exec(`UPDATE t_suggestion_reserve SET lg_EMPLACEMENT_ID = '1' WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'; DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = 'ZZE2E-P8-E'`);
      let js = {}; try { js = JSON.parse(rep); } catch (e) { js = { brut: rep.slice(0, 200) }; }
      ok('9. Historique d\'une ligne d\'un autre emplacement : refusé, aucun mouvement renvoyé', js.success === false && !js.lignes, rep.slice(0, 200));
    } else {
      ok('9. Historique d\'une ligne d\'un autre emplacement : emplacement d\'essai créé', false, 'insertion impossible');
    }

    /* contre-verification : la reserve de P2 est realimentee, « Reessayer » la traite : le motif « Rien a envoyer »
       ne reste pas sur une ligne reussie ; un motif saisi par l'utilisateur, lui, n'est jamais efface */
    exec(`UPDATE t_type_stock_famille SET int_NUMBER = 4 WHERE lg_TYPE_STOCK_FAMILLE_ID = 'ZZE2E-P8-T1'`);
    await cliquer(p, 'button[text=Reessayer les lignes en echec]');
    for (let k = 0; k < 40 && q(`SELECT str_ETAT FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D1'`) !== 'TRAITEE'; k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(2000);
    const crId2 = await p.evaluate((g) => { const ws = Ext.ComponentQuery.query('window{isVisible()}').filter((w) => !w.down('#' + g) && !w.isXType('messagebox'));
      return ws.length ? ws[ws.length - 1].getId() : null; }, grilleT);
    if (crId2) { await p.locator('#' + crId2 + ' .x-btn').filter({ visible: true, hasText: /^\s*Fermer\s*$/ }).last().click(); await p.waitForTimeout(800); }
    await p.waitForFunction((g) => !Ext.getCmp(g).getStore().isLoading(), grilleT, { timeout: 30000 });
    await p.waitForTimeout(800);
    const p2 = q(`SELECT CONCAT_WS('|', str_ETAT, IFNULL(str_CODE_ECHEC, '-'), int_QTE_DEPLACEE, IFNULL(str_MOTIF_LIGNE, '')) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D1'`);
    const vueP2 = await ligneDe(rang(1)).evaluate((tr) => tr.innerText.replace(/\s+/g, ' '));
    ok('8. Réserve réalimentée puis « Réessayer » : P2 traitée, plus de « Rien à envoyer » en base ni à l\'écran', p2 === 'TRAITEE|-|4|' && !/Rien à envoyer/.test(vueP2), p2 + ' / ' + vueP2);
    ok('8. Après « Réessayer » : stock P2 rayon 10 / réserve 0, P1 et P3 toujours sans objet', stock(1) === '10/0'
      && q(`SELECT GROUP_CONCAT(IFNULL(str_CODE_ECHEC, '-') ORDER BY lg_SUGGESTION_RESERVE_DETAIL_ID) FROM t_suggestion_reserve_detail WHERE lg_SUGGESTION_RESERVE_DETAIL_ID IN ('${SID}-D0', '${SID}-D2')`) === 'RIEN_A_ENVOYER,RIEN_A_ENVOYER', stock(1));
    /* toutes les tentatives de traitement : gardees en base, montrees dans l'historique, ligne par ligne */
    const tentatives = (i) => q(`SELECT CONCAT_WS('|', t.str_ETAT, IFNULL(t.str_CODE_ECHEC, '-'), u.str_LOGIN, t.int_QTE_DEPLACEE) FROM t_suggestion_reserve_tentative t LEFT JOIN t_user u ON u.lg_USER_ID = t.lg_USER_ID`
      + ` WHERE t.lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D${i}' ORDER BY t.dt_CREATED, t.lg_TENTATIVE_ID`).split('\n').filter(Boolean);
    const tP2 = tentatives(1), tP4 = tentatives(3);
    ok('9. Tentatives gardées en base : P2 sans objet puis traitée, P4 deux échecs, par l\'opérateur', tP2.join(' ; ') === `ECHEC|RIEN_A_ENVOYER|${U1[1]}|0 ; TRAITEE|-|${U1[1]}|4`
      && tP4.join(' ; ') === `ECHEC|STOCK_RESERVE_INSUFFISANT|${U1[1]}|0 ; ECHEC|STOCK_RESERVE_INSUFFISANT|${U1[1]}|0`, tP2.join(' ; ') + ' // ' + tP4.join(' ; '));
    const hP2 = await lireHisto(1), hP4 = await lireHisto(3);
    const trait = (h) => (h ? h.lignes : []).filter((l) => /^Traitement de la suggestion/.test(l[1]));
    ok('9. Historique P2 : la tentative sans objet ET le traitement réussi, chacun avec son opérateur', trait(hP2).length === 2 && /sans objet/.test(trait(hP2)[0][1]) && trait(hP2)[0][2] === U1[1]
      && /4 boîtes de la réserve vers le rayon/.test(trait(hP2)[1][1]), JSON.stringify(trait(hP2)));
    ok('9. Historique P4 : les deux échecs, autant de lignes que de tentatives en base', trait(hP4).length === tP4.length && trait(hP4).every((l) => /échec/.test(l[1]) && l[2] === U1[1]), JSON.stringify(trait(hP4)));

    /* volume borne : 2 100 ventes d'essai sur P5 : l'historique ne charge que les plus recentes et le dit */
    exec(`INSERT INTO HMvtProduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)`
      + ` SELECT CONCAT('ZZE2E-P8-V', n, '-${SUF}'), 1, ${t(31)} + INTERVAL n SECOND, DATE(${t(31)}), CONCAT('ZZE2E-P8-V', n, '-${SUF}'), 100, 200, 3, 3, 0, 0, '1', '${P[4]}', '${U1[0]}', '02', 0`
      + ` FROM (SELECT a.d + 10 * b.d + 100 * c.d + 1000 * e.d AS n FROM (SELECT 0 d UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) a,`
      + ` (SELECT 0 d UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) b,`
      + ` (SELECT 0 d UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) c,`
      + ` (SELECT 0 d UNION SELECT 1 UNION SELECT 2) e) x WHERE n < 2100`);
    const debutP5 = q(`SELECT MAX(dt_CREATED) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${P[4]}' AND lg_EMPLACEMENT_ID = '1' AND dt_CREATED < ${t(60)}`);
    const nbRayon = +q(`SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID = '${P[4]}' AND lg_EMPLACEMENT_ID = '1' AND createdAt >= '${debutP5}'`);
    const nbRes = +q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${P[4]}' AND lg_EMPLACEMENT_ID = '1' AND dt_CREATED >= '${debutP5}'`);
    /* regle : les 2000 plus recents du rayon ; coupure commune a la date du plus ancien affiche (tout ce qui est a
       cette date ou avant, rayon et reserve, est compte comme non affiche) */
    const coupure = q(`SELECT createdAt FROM HMvtProduit WHERE lg_FAMILLE_ID = '${P[4]}' AND lg_EMPLACEMENT_ID = '1' AND createdAt >= '${debutP5}' ORDER BY createdAt DESC, uuid DESC LIMIT 1 OFFSET 1999`);
    const attenduMasques = nbRayon <= 2000 ? 0 : +q(`SELECT (SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID = '${P[4]}' AND lg_EMPLACEMENT_ID = '1' AND createdAt >= '${debutP5}' AND createdAt <= '${coupure}')`
      + ` + (SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID = '${P[4]}' AND lg_EMPLACEMENT_ID = '1' AND dt_CREATED >= '${debutP5}' AND dt_CREATED <= '${coupure}')`);
    const vol = await p.evaluate(async (id) => { const t0 = performance.now(); const r = await fetch('../api/v1/suggestion-reserve/ligne/' + encodeURIComponent(id) + '/historique', { credentials: 'same-origin' });
      const txt = await r.text(); return { ms: Math.round(performance.now() - t0), taille: txt.length, js: JSON.parse(txt) }; }, SID + '-D4');
    const prem = vol.js.lignes && vol.js.lignes[0];
    ok(`9. Volume borné : ${nbRayon} mouvements du rayon, ${attenduMasques} plus anciens (coupure commune rayon et réserve) non affichés et signalés en tête`, attenduMasques > 0 && vol.js.masques === attenduMasques && prem && prem.sorte === 'MASQUES'
      && prem.quoi.includes(attenduMasques + ' mouvement(s) plus ancien(s) non affiché(s)'), JSON.stringify({ masques: vol.js.masques, prem, nbRayon, nbRes }));
    ok('9. Volume borné : réponse en moins de 3 s et de taille raisonnable', vol.ms < 3000 && vol.taille < 200000, JSON.stringify({ ms: vol.ms, taille: vol.taille }));
    const hP5 = await lireHisto(4);
    ok('9. Volume borné, à l\'écran : la première ligne dit que des mouvements plus anciens ne sont pas affichés, la dernière reste le traitement', !!hP5 && /non affiché/.test(hP5.lignes[0][1])
      && /^Traitement de la suggestion/.test(hP5.lignes[hP5.lignes.length - 1][1]), hP5 && JSON.stringify([hP5.lignes[0], hP5.lignes[hP5.lignes.length - 1]]));
    exec(`DELETE FROM HMvtProduit WHERE uuid LIKE 'ZZE2E-P8-V%-${SUF}'`);

    /* plus de 200 tentatives : les plus recentes sont montrees (les 2 vraies de P4 en dernier), les plus anciennes
       comptees en tete */
    exec(`INSERT INTO t_suggestion_reserve_tentative (lg_TENTATIVE_ID, lg_SUGGESTION_RESERVE_DETAIL_ID, dt_CREATED, lg_USER_ID, str_ETAT, str_CODE_ECHEC, str_MOTIF, int_QTE_DEMANDEE, int_QTE_DEPLACEE)`
      + ` SELECT CONCAT('ZZE2E-P8-T', n, '-${SUF}'), '${SID}-D3', ${t(70)} + INTERVAL n SECOND, '${U2[0]}', 'ECHEC', 'STOCK_RESERVE_INSUFFISANT', CONCAT('ZZE2E ancienne ', n), 6, 0`
      + ` FROM (SELECT a.d + 10 * b.d + 100 * c.d AS n FROM (SELECT 0 d UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) a,`
      + ` (SELECT 0 d UNION SELECT 1 UNION SELECT 2 UNION SELECT 3 UNION SELECT 4 UNION SELECT 5 UNION SELECT 6 UNION SELECT 7 UNION SELECT 8 UNION SELECT 9) b,`
      + ` (SELECT 0 d UNION SELECT 1 UNION SELECT 2) c) x WHERE n < 205`);
    const nbT = +q(`SELECT COUNT(*) FROM t_suggestion_reserve_tentative WHERE lg_SUGGESTION_RESERVE_DETAIL_ID = '${SID}-D3'`);
    const tv = await p.evaluate(async (id) => (await fetch('../api/v1/suggestion-reserve/ligne/' + encodeURIComponent(id) + '/historique', { credentials: 'same-origin' })).json(), SID + '-D3');
    const tl = (tv.lignes || []).filter((x) => /^Traitement de la suggestion/.test(x.quoi));
    ok(`9. Plus de 200 tentatives (${nbT}) : les 200 plus récentes montrées, les 2 vraies en dernier, ${nbT - 200} plus anciennes signalées`, nbT === 207 && tl.length === 200 && tv.masques === nbT - 200
      && tl.slice(-2).every((x) => !/ZZE2E ancienne/.test(x.quoi) && x.operateur === U1[1]) && /ZZE2E ancienne 7\b/.test(tl[0].quoi) && (tv.lignes[0] || {}).sorte === 'MASQUES',
      JSON.stringify({ nbT, montrees: tl.length, masques: tv.masques, premiere: tl[0] && tl[0].quoi, derniere: tl.length && tl[tl.length - 1].quoi }));
    exec(`DELETE FROM t_suggestion_reserve_tentative WHERE lg_TENTATIVE_ID LIKE 'ZZE2E-P8-T%-${SUF}'`);
    ok('Aucune erreur JavaScript', erreurs.length === 0, JSON.stringify(erreurs.slice(0, 3)));
  } catch (e) {
    ok('Le test va jusqu\'au bout', false, String(e && e.stack).slice(0, 700));
  } finally {
    if (b) { await b.close(); }
    remettre();
    droits.forEach((d) => d.reprendre());
    ok('Nettoyage : suggestion, mouvements, ventes, ajustements et produits d\'essai retirés ou remis', q(`SELECT COUNT(*) FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID = '${SID}'`) === '0'
      && q("SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_MOUVEMENT_ID LIKE 'ZZE2E-P8-%'") === '0' && q("SELECT COUNT(*) FROM HMvtProduit WHERE uuid LIKE 'ZZE2E-P8-%'") === '0'
      && q(`SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${LISTE}) AND lg_TYPE_STOCK_ID = '2'`) === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
