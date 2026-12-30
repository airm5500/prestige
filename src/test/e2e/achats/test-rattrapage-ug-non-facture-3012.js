/* UG RATTRAPEES ET LIVRE NON FACTURE (30/12) : l'annulation d'une facture rejoue les entrees du produit ; un rattrapage
 * d'UG en fait partie (la ligne du BL compte ces UG, l'entree d'origine ne les avait pas).
 * Regle : facture annulee, le prix moyen est celui des boites payees au prix du BL reparti sur le stock, UG comprises.
 *   U1. rattrapage, puis facture, puis annulation ;  U2. facture, puis rattrapage, puis annulation ;
 *   U3. facture, puis UG « deja comptees », puis annulation ;  U4. rattrapage annule : il ne compte plus.
 *   U5. rattrapage, reception a un autre prix, annulation ;  U6. deux rattrapages, le premier annule ;
 *   U7. deux annulations du meme produit au meme instant ;  U8. retour valide pendant l'annulation : il est vu.
 *   U9. UG deja comptees, facture, annulations ;  U10. stock sans UG tombe a zero ;  U11. reception a la meme seconde.
 *   U12. facture, UG, reception, facture annulee puis UG annulees ;  U13. facture et UG a la meme seconde ;
 *   U14. UG, facture, UG annulees : le prix garde par la facture suit.
 *   U15. comme U13, UG ajoutees, le prix retombe juste sur celui d'avant la facture.
 *   node achats/test-rattrapage-ug-non-facture-3012.js */
const { chromium } = require('playwright-core');
const { execFileSync, spawn } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n').trim();
const MARQUE = 'ZZE2G' + String(Date.now()).slice(-5);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const CAND = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' JOIN t_famille_grossiste fg ON fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fg.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND fg.int_PAF = f.int_PAF"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND f.int_PRICE > 500 AND f.int_PAF BETWEEN 200 AND f.int_PRICE - 200 AND s.int_NUMBER_AVAILABLE BETWEEN 1 AND 500"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (f.int_T IS NULL OR f.int_T = '') AND f.dbl_PRIX_MOYEN_PONDERE > 0"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1";
const G = q('SELECT f.lg_GROSSISTE_ID' + CAND + ' GROUP BY 1 HAVING COUNT(*) > 30 ORDER BY COUNT(*) DESC LIMIT 1');
const REGLAGE0 = q(`SELECT bool_FRAIS_EXPEDITION FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const PR = q(`SELECT DISTINCT f.lg_FAMILLE_ID, f.int_PAF, f.int_PRICE, f.lg_FAMILLEARTICLE_ID${CAND} AND f.lg_GROSSISTE_ID = '${G}' ORDER BY f.lg_FAMILLE_ID LIMIT 15 OFFSET 44`).split('\n').filter(Boolean).map((l) => l.split('\t'));
const LISTE = PR.map((x) => `'${x[0]}'`).join(',') || "''", P = PR.map((x) => Number(x[1]));
const [DBL, DFA] = q("SELECT DATE_FORMAT(CURDATE() - INTERVAL 1 DAY, '%Y-%m-%d'), CURDATE()").split('\t');
/* [cle, produit, boites, ecart de prix du BL] */
const BL = [['A', 0, 10, 0], ['B', 1, 10, 0], ['C', 2, 10, 0], ['D', 3, 10, 0], ['E', 4, 10, 0], ['F', 4, 10, 1000], ['G', 5, 10, 0],
  ['H', 6, 10, 0], ['I', 6, 10, 0], ['J', 7, 10, 0], ['K', 8, 10, 0], ['L', 9, 10, 0], ['M', 10, 10, 0], ['N', 10, 10, 1000],
  ['O', 11, 10, 0], ['P', 11, 10, 1000], ['Q', 12, 10, 0], ['R', 13, 10, 0], ['S', 14, 10, 0]];
const CMDS = BL.map((x) => MARQUE + '-' + x[0]), LC = CMDS.map((c) => `'${c}'`).join(',');
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];
const STOCK = () => q(`SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY FIELD(lg_FAMILLE_ID, ${LISTE})) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE}) AND lg_EMPLACEMENT_ID = '1'`);
const FICHE = (i) => q(`SELECT CONCAT_WS('|', f.int_PAF, f.int_PAT, f.int_TAUX_MARQUE, f.dbl_PRIX_MOYEN_PONDERE, (SELECT GROUP_CONCAT(g.int_PAF ORDER BY g.lg_FAMILLE_GROSSISTE_ID) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID)) FROM t_famille f WHERE f.lg_FAMILLE_ID = '${PR[i][0]}'`);
const pmp = (i) => Number(q(`SELECT dbl_PRIX_MOYEN_PONDERE FROM t_famille WHERE lg_FAMILLE_ID = '${PR[i][0]}'`));
const mettre = (i, n) => q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${n}, int_NUMBER = ${n} WHERE lg_FAMILLE_ID = '${PR[i][0]}' AND lg_EMPLACEMENT_ID = '1'`);
const blId = (k) => q(`SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_ORDER_ID = '${MARQUE}-${k}' AND str_REF_LIVRAISON = '${MARQUE}${k}' LIMIT 1`);
const det = (k) => q(`SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${blId(k)}'`);
const ligne = (k) => q(`SELECT CONCAT_WS('|', n.id, n.quantite_entree - IFNULL((SELECT SUM(o.quantite) FROM t_bl_non_facture_operation o WHERE o.ligne_id = n.id AND o.annule_le IS NULL), 0)) FROM t_bl_non_facture n WHERE n.detail_id = '${det(k)}'`).split('|');
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
function creer() {
  SAUVE.forEach((t) => q(`DROP TABLE IF EXISTS zze2e_rgw_${t}; CREATE TABLE zze2e_rgw_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${LISTE})`));
  q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = 0 WHERE lg_GROSSISTE_ID = '${G}'`);
  PR.forEach((x, i) => { mettre(i, 0); q(`UPDATE t_famille_stock SET int_UG = 0 WHERE lg_FAMILLE_ID = '${x[0]}'; UPDATE t_famille SET int_PAT = int_PAF - 7, int_TAUX_MARQUE = 11, dbl_PRIX_MOYEN_PONDERE = int_PAF WHERE lg_FAMILLE_ID = '${x[0]}'`); });
  for (const [k, i, n, ecart] of BL) {
    const c = MARQUE + '-' + k, [f, , prix] = PR[i], a = P[i] + ecart;
    q("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
      + ` SELECT '${c}', '${c}', 1, '${G}', lg_USER_ID, 'is_Process', NOW(), NOW(), 1, 0, 0 FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
    q("INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)"
      + ` VALUES ('${c}-0', '${c}', '${f}', '${G}', ${n}, ${n * a}, ${a}, ${prix}, ${a}, ${prix}, 'is_Process', NOW(), NOW())`);
  }
}
function retirer() {
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID IN (${LC})`);
  const ret = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_RETOUR_FRS_ID, "'")), "''") FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN (${ids})`);
  for (const o of [`DELETE o FROM t_bl_non_facture_operation o JOIN t_bl_non_facture n ON n.id = o.ligne_id WHERE n.bl_id IN (${ids})`, `DELETE FROM t_bl_non_facture WHERE bl_id IN (${ids})`, `DELETE FROM t_ug_rattrapage WHERE bl_id IN (${ids})`,
    "DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE 'ZZE2E-RGW-%'",
    `DELETE FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${LISTE}) AND createdAt >= '${DEBUT}'`, `DELETE FROM MvtTransaction WHERE pkey IN (${ids})`,
    `DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${ret})`, `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${ret})`, `DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${ret})`,
    `DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON LIKE '${MARQUE}%'`,
    `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`, `DELETE FROM t_lot WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`,
    `DELETE FROM notification WHERE entity_ref IN (${ids}) OR entity_ref IN (${ret}) OR entity_ref IN (${LC})`,
    `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND (str_DESCRIPTION LIKE '%${MARQUE}%' OR str_DETAIL LIKE '%${MARQUE}%' OR str_TYPE_LOG IN (${ids}) OR str_TYPE_LOG IN (${ret}))`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${ids})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${ids})`,
    `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${LC})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${LC})`,
    `DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${DEBUT}'`]) {
    try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  SAUVE.forEach((t) => {
    const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
    q(`INSERT INTO ${t} SELECT * FROM zze2e_rgw_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE zze2e_rgw_${t}`);
  });
  q(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${DEBUT}'; UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ${REGLAGE0} WHERE lg_GROSSISTE_ID = '${G}'`);
}

(async () => {
  ok('Précondition : 15 produits d\'un grossiste', PR.length === 15, G);
  if (PR.length !== 15) { process.exit(1); }
  const STOCK0 = STOCK();
  let b;
  try {
    creer();
    q(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED) SELECT CONCAT('ZZE2E-RGW-', LEFT(MD5(CONCAT(ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID)), 20)), ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW()
      FROM (SELECT DISTINCT x.lg_ROLE_ID FROM t_role_user x JOIN t_user u ON u.lg_USER_ID = x.lg_USER_ID WHERE u.str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}') ru JOIN t_privilege p ON p.str_NAME IN ('P_SM_RATTRAPAGE_UG', 'P_VALIDER_RETOUR_FRS', 'P_SM_RETOUR_FRS')
      WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege d WHERE d.lg_ROLE_ID = ru.lg_ROLE_ID AND d.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID)`);
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await vues.connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    const api = (m, u, c) => p.evaluate(async ([m2, u2, c2]) => { const r = await fetch('../api/v1/' + u2, { method: m2, headers: { 'Content-Type': 'application/json' }, body: c2 ? JSON.stringify(c2) : undefined }); const t = await r.text(); try { return { ...JSON.parse(t), http: r.status }; } catch (e) { return { http: r.status, t: t.slice(0, 200) }; } }, [m, u, c]);
    let num = 0;
    /* une seconde entre deux etapes : les mouvements et les factures sont dates a la seconde */
    const entrer = async (k) => {
      const [, i, n, ecart] = BL.find((x) => x[0] === k);
      await api('POST', 'commande/creerbl', { refParent: MARQUE + '-' + k, ref: MARQUE + k, dtStart: DBL, value: n * (P[i] + ecart), valueTwo: 0 });
      if (k !== 'J') { await api('PUT', 'livre-non-facture/lignes-bl/' + det(k), { quantite: n }); }
      const v = await api('PUT', 'commande/validerbl/' + blId(k));
      if (!v.success) { throw new Error('entree ' + k + ' : ' + JSON.stringify(v)); }
      await dormir(1100);
    };
    const facturer = async (k, n, prix) => {
      const [id, reste] = ligne(k);
      const r = await api('POST', 'livre-non-facture/factures', { reference: MARQUE + 'F' + (++num), date: DFA, tva: 0, lignes: [{ id, reste: Number(reste), quantite: n, prix }] });
      if (!r.success) { throw new Error('facture ' + k + ' : ' + JSON.stringify(r)); }
      await dormir(1100);
      return r.factureId;
    };
    const annuler = async (id) => { const r = await api('POST', `livre-non-facture/factures/${id}/annuler`, {}); if (!r.success) { throw new Error('annulation : ' + JSON.stringify(r)); } };
    const cas = async (nom, f) => { try { await f(); } catch (e) { ok(nom + ' : parcours sans exception', false, e.message); } };

    const retirerUg = async (id) => { const r = await api('POST', `rattrapage-ug/${id}/annuler`, {}); await dormir(1100); return r; };
    const rattraper = async (k, n, avecStock) => {
      const r = await api('POST', 'rattrapage-ug', { blId: blId(k), lignes: [{ detailId: det(k), ugVues: Number(q(`SELECT int_QTE_UG FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${det(k)}'`)), quantite: n, avecStock, lot: '', peremption: '' }] });
      if (!r.success) { throw new Error('rattrapage ' + k + ' : ' + JSON.stringify(r)); }
      await dormir(1100);
      return q(`SELECT id FROM t_ug_rattrapage WHERE detail_id = '${det(k)}' ORDER BY ordre DESC LIMIT 1`);
    };
    const pres = (a, z) => Math.abs(a - z) <= 1;

    await cas('U1', async () => {
      const x = P[0]; await entrer('A'); await rattraper('A', 5, true); const v0 = pmp(0);
      const a = await facturer('A', 10, x + 30), v1 = pmp(0); await annuler(a);
      ok('U1. UG rattrapées puis facture annulée : 10 boîtes payées sur 15', pres(v0, x * 10 / 15) && v1 > v0 && pmp(0) === v0, [x, v0, v1, pmp(0)].join());
    });
    await cas('U2', async () => {
      const x = P[1]; await entrer('B'); let id; const a = await facturer('B', 10, x + 30), v1 = pmp(1);
      id = await rattraper('B', 5, true); const v2 = pmp(1); await annuler(a);
      ok('U2. Facture, UG rattrapées, facture annulée : comme sans la facture', v1 === x + 30 && pres(v2, (x + 30) * 10 / 15) && pres(pmp(1), x * 10 / 15), [x, v1, v2, pmp(1), x * 10 / 15].join());
      await retirerUg(id);
      ok('U2. Puis UG annulées : prix du BL', pres(pmp(1), x), [x, pmp(1)].join());
    });
    await cas('U3', async () => {
      const x = P[2]; await entrer('C'); const a = await facturer('C', 10, x + 30);
      const id = await rattraper('C', 5, false); const v2 = pmp(2); await annuler(a);
      ok('U3. UG déjà comptées : comme sans la facture', pres(v2, (x + 30) / 2) && pres(pmp(2), x / 2), [x, v2, pmp(2), x / 2].join());
      await retirerUg(id);
      ok('U3. Puis UG annulées : prix du BL', pres(pmp(2), x), [x, pmp(2)].join());
    });
    await cas('U4', async () => {
      const x = P[3]; await entrer('D'); const id = await rattraper('D', 5, true), a = await facturer('D', 10, x + 30);
      const r = await retirerUg(id), v = pmp(3); await annuler(a);
      ok('U4. Rattrapage annulé : prix de la facture', pres(v, x + 30), [x, v].join());
      ok('U4. Rattrapage puis facture annulés : prix moyen du BL', r.success === true && pres(pmp(3), x), [x, pmp(3), JSON.stringify(r)].join());
    });
    await cas('U5', async () => {
      const x = P[4]; await entrer('E'); const id = await rattraper('E', 10, true); await entrer('F'); const v = pmp(4); await retirerUg(id);
      ok('U5. Réception à un autre prix entre-temps : comme sans le rattrapage', pres(v, (2 * x + 1000) / 3) && pres(pmp(4), x + 500), [x, v, pmp(4), x + 500].join());
    });
    await cas('U6', async () => {
      const x = P[5]; await entrer('G'); const id = await rattraper('G', 5, true); await rattraper('G', 3, false); await retirerUg(id);
      ok('U6. Deux rattrapages, le premier annulé : seul le second compte', Math.abs(pmp(5) - x * 7 / 10) <= 2, [x, pmp(5), x * 7 / 10].join());
    });
    await cas('U9', async () => {
      const x = P[8]; await entrer('K'); const id = await rattraper('K', 5, false), a = await facturer('K', 10, x + 30), v = pmp(8);
      await retirerUg(id); const w = pmp(8); await annuler(a);
      ok('U9. UG déjà comptées, facture, UG annulées : prix de la facture ; facture annulée : prix du BL', pres(v, x / 2 + 30) && pres(w, x + 30) && pres(pmp(8), x), [x, v, w, pmp(8)].join());
    });
    await cas('U10', async () => {
      const x = P[9]; await entrer('L'); const id = await rattraper('L', 5, true); await rattraper('L', 10, false); await retirerUg(id);
      ok('U10. Premier rattrapage annulé, le second couvre tout le stock : 10 boîtes payées sur 20', pres(pmp(9), x / 2), [x, pmp(9), x / 2].join());
    });
    await cas('U11', async () => {
      const x = P[10]; await entrer('M'); const id = await rattraper('M', 10, true); await entrer('N');
      q(`UPDATE hmvtproduit h JOIN t_ug_rattrapage u ON u.id = '${id}' SET h.createdAt = u.created_at WHERE h.pkey = '${det('N')}'`);
      await retirerUg(id);
      ok('U11. Réception à la même seconde que le rattrapage : comptée', pres(pmp(10), x + 500), [x, pmp(10), x + 500].join());
    });
    await cas('U12', async () => {
      const x = P[11]; await entrer('O'); const a = await facturer('O', 10, x + 100), id = await rattraper('O', 5, false); await entrer('P'); await annuler(a);
      const v = pmp(11); await retirerUg(id);
      ok('U12. Facture annulée puis UG annulées, après une réception : moyenne des deux BL', pres(v, (x / 2 + x + 1000) / 2) && pres(pmp(11), x + 500), [x, v, pmp(11), x + 500].join());
    });
    await cas('U13', async () => {
      const x = P[12]; await entrer('Q'); const a = await facturer('Q', 10, x + 30), id = await rattraper('Q', 5, false);
      q(`UPDATE t_bl_non_facture_operation o JOIN t_bl_non_facture n ON n.id = o.ligne_id JOIN t_ug_rattrapage u ON u.id = '${id}' SET o.created_at = u.created_at WHERE n.detail_id = '${det('Q')}'`);
      await annuler(a); const v = pmp(12); await retirerUg(id);
      ok('U13. Facture et UG déjà comptées à la même seconde : l\'ordre est retrouvé', pres(v, x / 2) && pres(pmp(12), x), [x, v, pmp(12)].join());
    });
    await cas('U14', async () => {
      const x = P[13]; await entrer('R'); const id = await rattraper('R', 5, true), a = await facturer('R', 10, x + 30); await retirerUg(id);
      const garde = Number(q(`SELECT o.pmp_avant FROM t_bl_non_facture_operation o JOIN t_bl_non_facture n ON n.id = o.ligne_id WHERE n.detail_id = '${det('R')}' AND o.type = 'FACTURE'`));
      const id2 = await rattraper('R', 5, false); await annuler(a); const v = pmp(13); await retirerUg(id2);
      ok('U14. UG annulées puis d\'autres rattrapées, facture annulée : prix du BL', pres(garde, x) && pres(v, x / 2) && pres(pmp(13), x), [x, garde, v, pmp(13)].join());
    });
    await cas('U15', async () => {
      const x = P[14]; await entrer('S'); const a = await facturer('S', 10, Math.round(x * 1.1)), id = await rattraper('S', 1, true);
      q(`UPDATE t_bl_non_facture_operation o JOIN t_bl_non_facture n ON n.id = o.ligne_id JOIN t_ug_rattrapage u ON u.id = '${id}' SET o.created_at = u.created_at, o.pmp_avant = u.pmp_apres WHERE n.detail_id = '${det('S')}'`);
      await annuler(a); const v = pmp(14); await retirerUg(id);
      ok('U15. Même seconde, prix revenu à celui d\'avant la facture : 10 boîtes payées sur 11', pres(v, x * 10 / 11) && pres(pmp(14), x), [x, v, x * 10 / 11, pmp(14)].join());
    });
    await cas('U7', async () => {
      const x = P[6], rates = []; await entrer('H'); await entrer('I');
      const s0 = q(`SELECT CONCAT_WS('/', int_NUMBER_AVAILABLE, int_UG) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${PR[6][0]}'`);
      for (let n = 0; n < 6; n++) {
        const a = await rattraper('H', 3, true), z = await rattraper('I', 4, true);
        for (const r of await Promise.all([a, z].map((id) => api('POST', `rattrapage-ug/${id}/annuler`, {})))) { if (!r.success) { rates.push(JSON.stringify(r)); await Promise.all([a, z].map(retirerUg)); } }
      }
      const s1 = q(`SELECT CONCAT_WS('/', int_NUMBER_AVAILABLE, int_UG) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${PR[6][0]}'`);
      ok('U7. Deux annulations au même instant, 6 fois : les deux passent, stock et prix rendus', !rates.length && s0 === s1 && pres(pmp(6), x), [rates.length + ' ratée(s)', s0, s1, x, pmp(6), rates[0] || ''].join());
    });
    await cas('U8', async () => {
      await entrer('J'); const id = await rattraper('J', 2, true), motif = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY 1 LIMIT 1');
      const cr = await api('POST', 'retourfournisseur/new', { blId: blId('J'), lgBONLIVRAISONID: MARQUE + 'J', strCOMMENTAIRE: MARQUE, items: [{ produitId: PR[7][0], lgMOTIFRETOUR: motif, intNUMBERRETURN: 11 }] });
      q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 40, int_NUMBER = 40 WHERE lg_FAMILLE_ID = '${PR[7][0]}'`);
      const tenir = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-e', `START TRANSACTION; SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${blId('J')}' FOR UPDATE; SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${blId('J')}' FOR UPDATE; SELECT SLEEP(3); COMMIT`]);
      const libre = new Promise((f) => tenir.on('close', f)); await dormir(700);
      const un = api('POST', 'produit/validerretourfour', { ref: cr.data && cr.data.lgRETOURFRSID }); await dormir(700);
      const [v, a] = await Promise.all([un, api('POST', `rattrapage-ug/${id}/annuler`, {})]); await libre;
      ok('U8. Retour de 11 boîtes sur 12 validé pendant l\'annulation : elle le voit et refuse', v.success === true && a.success === false && /retour fournisseur/.test(a.msg || ''), JSON.stringify([cr.success, cr.msg, v.success, v.msg, a]).slice(0, 400));
    });

  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    retirer();
    ok('Jeu d\'essai retiré, stock remis', q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (${LC})) + (SELECT COUNT(*) FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${MARQUE}%')`) === '0' && STOCK() === STOCK0);
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
