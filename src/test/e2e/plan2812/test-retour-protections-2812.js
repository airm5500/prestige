/* RETOUR FOURNISSEUR « DEUX VOLETS » : PROTECTIONS (28/12, points releves par la relecture de Codex, chacun rejoue).
 *  1. Fenetre : « Changer » ne perd pas la saisie au premier clic ; Entree prend le BL du texte tape, jamais celui de la
 *     recherche d'avant ; reserve illisible = faute, pas zero ; commentaire seul : « Enregistrer » s'allume ;
 *     la reponse PharmaML lente ne coupe pas la frappe ; boites annoncees = boites qui sortent.
 *  2. Serveur : commentaire d'un autre poste garde ; validation d'un retour change entre-temps refusee ; retour refuse
 *     corrige par son auteur ou un valideur seulement ; quantites demesurees ; retour parti au grossiste : lignes figees.
 *  3. Mobile (update-item) : la reduction garde le rayon d'abord ; le total du produit ne passe pas la quantite recue.
 * Jeu d'essai retire ; stocks et lots remis.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const privilegeEssai = require('../support/privilege-essai');
const { connexion, ouvrirMenu } = require('../outils/vues');
const V = require('../support/fenetre-retour');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 420) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = q;
const rangs = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const NOTE = 'E2E-DV-PROTECTIONS';
const DELAI_OUVERTURE = 4000;
const debut = q('SELECT NOW()');
const [BL, REF] = q("SELECT CONCAT_WS('|', b.lg_BON_LIVRAISON_ID, b.str_REF_LIVRAISON) FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
  + ' JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID'
  + " WHERE b.str_STATUT = 'is_Closed' AND (SELECT COUNT(*) FROM t_bon_livraison x WHERE x.str_REF_LIVRAISON LIKE CONCAT('%', b.str_REF_LIVRAISON, '%')) = 1"
  + ' AND NOT EXISTS (SELECT 1 FROM t_retour_fournisseur r WHERE r.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID)'
  + ' GROUP BY b.lg_BON_LIVRAISON_ID HAVING COUNT(*) BETWEEN 4 AND 80 AND SUM(d.int_QTE_RECUE BETWEEN 9 AND 60) > 0 ORDER BY b.dt_CREATED DESC LIMIT 1').split('|');
const recus = rangs('SELECT d.lg_BON_LIVRAISON_DETAIL, d.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, d.int_QTE_RECUE, d.int_PAF,'
  + ` (SELECT COUNT(*) FROM t_lot l WHERE l.str_REF_LIVRAISON = '${REF}' AND l.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND COALESCE(l.int_NUM_LOT, '') <> '')`
  + ` FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_BON_LIVRAISON_ID = '${BL}' ORDER BY f.str_NAME`)
  .map((r) => ({ ligne: r[0], id: r[1], cip: r[2], nom: r[3], recue: Number(r[4]), paf: Number(r[5]), lots: Number(r[6]) }));
const A = recus.find((r) => r.recue >= 9 && r.recue <= 60), B = recus.find((r) => r !== A && r.id !== (A || {}).id && r.recue >= 1 && r.cip);
const ids = [A, B].filter(Boolean).map((r) => `'${r.id}'`).join(',') || "''";
const FS0 = rangs(`SELECT lg_FAMILLE_STOCK_ID, int_NUMBER_AVAILABLE, int_NUMBER FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids})`);
const TS0 = rangs(`SELECT lg_TYPE_STOCK_FAMILLE_ID, IFNULL(int_NUMBER, 'NULL') FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids})`);
const LOTS0 = rangs(`SELECT lg_LOT_ID, IFNULL(current_stock, 'NULL'), IFNULL(str_STATUT, 'NULL') FROM t_lot WHERE lg_FAMILLE_ID IN (${ids})`);
const LOT = ['E2E-DV-LOT', 'E2EDVLOT1'];
const poserLot = () => q(`DELETE FROM t_lot WHERE lg_LOT_ID = '${LOT[0]}'; INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, int_NUMBER_GRATUIT, str_STATUT, dt_CREATED, dt_UPDATED, dt_PEREMPTION, int_QTY_VENDUE, current_stock, str_REF_LIVRAISON, lg_GROSSISTE_ID)
  SELECT '${LOT[0]}', lg_USER_ID, '${A.id}', '${LOT[1]}', 9, 0, 'enable', NOW(), NOW(), CURDATE() + INTERVAL 1 YEAR, 0, 9, '${REF}', NULL FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MOTIFS = rangs("SELECT lg_MOTIF_RETOUR, str_LIBELLE FROM t_motif_retour WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE");
const RETRAIT = MOTIFS.find((m) => /retrait.*lot/i.test(m[1])) || [], AUTRE = MOTIFS.find((m) => m !== RETRAIT);
const rayon = (x) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable' LIMIT 1`));
const reserve = (x) => Number(q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '2'`));
const lot = () => Number(q(`SELECT IFNULL(current_stock, 0) FROM t_lot WHERE lg_LOT_ID = '${LOT[0]}'`));
function fixer(x, r, v) {
  q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${r}, int_NUMBER = ${r} WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable';
    UPDATE t_type_stock_famille SET int_NUMBER = ${r} WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1';
    INSERT IGNORE INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, str_STATUT, int_NUMBER, dt_CREATED)
      SELECT CONCAT('E2EDV-', '${x.id}'), '${x.id}', '2', '1', 'E2E', '${NOTE}', 'enable', 0, NOW() FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '2');
    UPDATE t_type_stock_famille SET int_NUMBER = ${v} WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '2';`);
}
const mesRetours = () => q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(lg_RETOUR_FRS_ID)), "''") FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID = '${BL}' AND dt_CREATED >= '${debut}'`);
const mesLignes = () => q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(lg_RETOUR_FRS_DETAIL)), "''") FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${mesRetours()})`);
const enBase = () => rangs('SELECT f.str_NAME, d.int_NUMBER_RETURN, d.int_QTE_RESERVE, m.str_LIBELLE, IFNULL(d.lg_LOT_ID, \'\'), d.int_PAF FROM t_retour_fournisseur_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID'
  + ` JOIN t_motif_retour m ON m.lg_MOTIF_RETOUR = d.lg_MOTIF_RETOUR WHERE d.lg_RETOUR_FRS_ID IN (${mesRetours()}) ORDER BY d.dt_CREATED, d.lg_RETOUR_FRS_DETAIL`);
const statut = () => q(`SELECT IFNULL(GROUP_CONCAT(str_STATUT), '') FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${mesRetours()})`);
const mvtReserve = () => rangs(`SELECT str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT, int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES, str_ORIGINE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids}) AND dt_CREATED >= '${debut}' ORDER BY dt_CREATED`);
const mvtStock = () => rangs(`SELECT pkey, qteMvt, qteDebut, qteFinale, lg_FAMILLE_ID FROM HMvtProduit WHERE pkey IN (${mesLignes()}) ORDER BY createdAt, qteDebut DESC`);
function retirer() {
  const r = mesRetours(), d = mesLignes(), refs = rangs(`SELECT str_REF_RETOUR_FRS FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${r})`).map((x) => x[0]);
  q(`DELETE FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${ids}) AND createdAt >= '${debut}';
    DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids}) AND dt_CREATED >= '${debut}';
    DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE entity_ref IN (${r}));
    DELETE FROM notification WHERE entity_ref IN (${r});
    DELETE FROM t_annulation_stock WHERE operation_id IN (${r});
    DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${r});
    DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${r});
    DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${r});`
    + (refs.length ? `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND (${refs.map((x) => `str_DESCRIPTION LIKE '%${x}%'`).join(' OR ')});` : ''));
}
const droits = ['P_VALIDER_RETOUR_FRS', 'P_ANNULER_RETOUR_FRS'].map((d) => privilegeEssai(q, exec, ENV_E2E.LOGIN, d));

(async () => {
  let b = null;
  const err = [];
  try {
    ok('Jeu d\'essai : BL clos, un produit reçu en 9 boîtes ou plus avec un lot, un second produit, motif « retrait de lots »', !!A && !!B && !!RETRAIT[0], JSON.stringify([REF, A, B, LOT, RETRAIT]));
    droits.forEach((d) => d.accorder());
    fixer(A, 5, 4); fixer(B, 3, 0);
    poserLot();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { err.push('dialogue : ' + d.message()); d.dismiss().catch(() => {}); });
    const api = (m, u, c) => p.evaluate(async ([m, u, c]) => { const r = await fetch('../api/v1/' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c ? JSON.stringify(c) : undefined });
      const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { brut: r.status + ' ' + t.slice(0, 160) }; } }, [m, u, c]);
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const liste = async () => {
      await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Retour fournisseur');
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager').pop(); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      await p.waitForTimeout(500);
    };
    await liste();

    await V.nouveau(p, REF, BL);
    await V.poser(p, A.cip, 2, RETRAIT[0]);
    await p.fill(V.F + ' [data-commentaire]', 'Ancien BL');
    /* --- fenetre --- */
    ok('« Changer » est cliquable, même avec un long nom de fournisseur', await p.locator(V.bouton('changerBl')).click({ trial: true, timeout: 5000 }).then(() => true).catch(() => false));
    await p.locator(V.bouton('changerBl')).evaluate((x) => x.click());
    await p.waitForTimeout(500);
    let e = await V.etat(p);
    ok('« Changer » avec un produit saisi : le premier clic demande, rien n\'est perdu', e.lignes.length === 1 && e.lignes[0].quantite === '2' && /perdue/.test(await V.texte(p, 'changerBl')), JSON.stringify(e.lignes.length));
    if (e.lignes.length) { await p.click(V.bouton('changerBl')); await p.waitForTimeout(300); }
    ok('Second clic : retour au choix du BL, la saisie est vidée', (await p.locator(V.F + ' [data-bl]').count()) === 1 && !(await p.locator(V.F + ' .rf-ligne').count()));
    /* reponse de la premiere recherche encore a l'ecran, nouveau texte, Entree aussitot */
    await p.locator(V.F + ' [data-bons] button').first().waitFor();
    await p.fill(V.F + ' [data-bl]', REF);
    await p.keyboard.press('Enter');
    await p.locator(V.F + ' [data-recherche]').waitFor({ timeout: 30000 });
    await p.waitForTimeout(1500);
    ok('Entrée juste après la frappe : le BL du texte tapé, pas le premier de l\'ancienne liste', (await p.textContent(V.F + ' .rf-bl')).includes(REF), await p.textContent(V.F + ' .rf-bl'));
    ok('Le commentaire de l\'ancien BL ne suit pas', (await p.inputValue(V.F + ' [data-commentaire]')) === '', await p.inputValue(V.F + ' [data-commentaire]'));
    if (!(await p.textContent(V.F + ' .rf-bl')).includes(REF)) { await V.fermer(p); await V.nouveau(p, REF, BL); }
    await V.poser(p, A.cip, 7, RETRAIT[0]);
    await p.fill(V.F + ' [data-r]', '2a');
    e = await V.etat(p);
    ok('Réserve « 2a » : faute signalée, validation inactive', /réserve/.test(e.lignes[0].faute) && e.boutons.valider === 'inactif', e.lignes[0].faute);
    await p.fill(V.F + ' [data-q]', '3');
    await V.poser(p, B.cip, 1, AUTRE[0]);
    await p.fill(V.F + ' [data-commentaire]', NOTE);
    await V.confirmer(p, 'attente');
    await V.fermee(p);
    const id = q(`SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${mesRetours()})`);
    await V.ouvrir(p, id);
    await p.fill(V.F + ' [data-commentaire]', NOTE + ' 2');
    e = await V.etat(p);
    ok('Commentaire seul changé : « Enregistrer » s\'allume', e.boutons.enregistrer === 'actif', JSON.stringify(e.boutons));
    await V.fermer(p);
    /* reponse PharmaML en 2,5 s, frappe pendant l'attente */
    const suivi = /api\/v1\/pharma\/retour\//;
    await p.route(suivi, async (r) => { const rep = await r.fetch(); await new Promise((f) => setTimeout(f, 2500)); await r.fulfill({ response: rep }).catch(() => {}); });
    await V.ouvrir(p, id);
    await p.locator(V.F + ' [data-q]').first().click();
    await p.evaluate(() => { document.activeElement.setAttribute('data-e2e-frappe', '1'); });
    await p.waitForTimeout(3500);
    ok('Réponse PharmaML pendant la frappe : le champ garde le curseur', await p.evaluate(() => document.activeElement && document.activeElement.hasAttribute('data-e2e-frappe')));
    await p.unroute(suivi);
    await V.fermer(p);

    /* --- serveur : deux postes --- */
    const lireRetour = () => api('GET', 'retourfournisseur/saisie?id=' + id);
    const corps = (r, x) => Object.assign({ id, blId: BL, version: r.version || r.retour.version, commentaire: r.retour.commentaire, reponse: r.retour.reponse, lignes: r.retour.lignes }, x || {});
    const enregistrer = (c) => api('POST', 'retourfournisseur/saisie', c);
    const commentaire = () => q(`SELECT str_COMMENTAIRE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${id}'`);
    const quantites = () => q(`SELECT GROUP_CONCAT(int_NUMBER_RETURN ORDER BY lg_FAMILLE_ID = '${A.id}' DESC, dt_CREATED) FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID = '${id}'`);
    const ancien = await lireRetour();
    const c1 = await enregistrer(corps(ancien, { commentaire: 'Accord téléphonique' }));
    const c2 = await enregistrer(corps(ancien));
    ok('Commentaire changé par un autre poste : l\'ancienne version est refusée, le commentaire reste', c1.success === true && c2.success === false && commentaire() === 'Accord téléphonique', JSON.stringify([c1.success, c2.msg, commentaire()]));
    const c3 = await enregistrer(corps(await lireRetour(), { version: undefined }));
    ok('Modification sans version : refusée', c3.success === false, c3.msg || 'acceptée');
    /* ecran ouvert sur 3 + 1 boites, un autre poste passe a 4 + 1 : la validation ne sort pas ce qui n'a pas ete vu */
    await V.ouvrir(p, id);
    const vu = await lireRetour();
    const c4 = await enregistrer(corps(vu, { lignes: vu.retour.lignes.map((l) => Object.assign({}, l, l.produitId === A.id || l.ligneBlId === A.ligne ? { quantite: 4 } : {})) }));
    await V.confirmer(p, 'valider');
    await Promise.race([V.fermee(p, 20000), V.refus(p)]).catch(() => {});
    const m4 = await V.message(p);
    ok('Retour changé par un autre poste avant la validation : refusé, rien ne sort', c4.success === true && statut() === 'is_Waiting' && rayon(A) === 5 && rayon(B) === 3 && /modifié/.test(m4), JSON.stringify([c4.msg, statut(), rayon(A), m4]));
    if (statut() !== 'is_Waiting') { /* ancienne version : remis en attente pour jouer la suite */
      q(`UPDATE t_retour_fournisseur SET str_STATUT = 'is_Waiting' WHERE lg_RETOUR_FRS_ID = '${id}'; UPDATE t_retour_fournisseur_detail SET str_STATUT = 'is_Process' WHERE lg_RETOUR_FRS_ID = '${id}'; DELETE FROM HMvtProduit WHERE pkey IN (${mesLignes()})`);
      fixer(A, 5, 4); fixer(B, 3, 0);
    }
    await V.fermer(p);
    const enorme = await enregistrer(corps(await lireRetour(), { lignes: [RETRAIT[0], AUTRE[0]].map((m) => ({ detailId: '', ligneBlId: A.ligne, quantite: 1500000000, reserve: 0, motif: m, lotId: '' })) }));
    ok('Deux lignes de 1,5 milliard de boîtes : refusées, rien ne change', enorme.success === false && quantites() === '4,1', JSON.stringify([enorme.msg, quantites()]));

    /* --- mobile --- */
    fixer(A, 3, 6);
    const base = await lireRetour();
    const mixte = await enregistrer(corps(base, { lignes: [{ detailId: '', ligneBlId: A.ligne, quantite: 6, reserve: 3, motif: RETRAIT[0], lotId: '' }] }));
    const det = q(`SELECT lg_RETOUR_FRS_DETAIL FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID = '${id}'`);
    const u1 = await api('POST', 'retourfournisseur/update-item', { lgRETOURFRSDETAIL: det, intNUMBERRETURN: 4 });
    const part = q(`SELECT CONCAT(int_NUMBER_RETURN, '/', int_QTE_RESERVE) FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_DETAIL = '${det}'`);
    ok('Mobile, 6 dont 3 de la réserve ramené à 4 : 3 du rayon, 1 de la réserve', mixte.success === true && u1.success === true && part === '4/1', JSON.stringify([mixte.msg, u1.msg, part]));
    fixer(A, A.recue + 20, 0);
    const demi = Math.floor(A.recue / 2);
    const deux = await enregistrer(corps(await lireRetour(), { lignes: [RETRAIT[0], AUTRE[0]].map((m) => ({ detailId: '', ligneBlId: A.ligne, quantite: demi, reserve: 0, motif: m, lotId: '' })) }));
    const det2 = q(`SELECT MIN(lg_RETOUR_FRS_DETAIL) FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID = '${id}'`);
    const u2 = await api('POST', 'retourfournisseur/update-item', { lgRETOURFRSDETAIL: det2, intNUMBERRETURN: A.recue });
    ok('Mobile, deux lignes du même produit : leur total ne passe pas la quantité reçue', deux.success === true && u2.success === false && quantites() === demi + ',' + demi, JSON.stringify([deux.msg, u2.msg, quantites(), A.recue]));

    /* --- parti au grossiste (etats poses en base : aucun envoi) --- */
    await V.ouvrir(p, id);
    q(`UPDATE t_retour_fournisseur SET str_PML_STATUT = 'REPONDU' WHERE lg_RETOUR_FRS_ID = '${id}'; UPDATE t_retour_fournisseur_detail SET int_PML_QTE_ACCEPTEE = 1 WHERE lg_RETOUR_FRS_DETAIL = '${det2}'`);
    await V.confirmer(p, 'valider');
    await Promise.race([V.fermee(p, 20000), V.refus(p)]).catch(() => {});
    ok('Réponse du grossiste arrivée pendant que la fenêtre est ouverte : validation refusée, à rouvrir', statut() === 'is_Waiting' && /modifié/.test(await V.message(p)), statut() + ' ' + await V.message(p));
    if (statut() !== 'is_Waiting') { q(`UPDATE t_retour_fournisseur SET str_STATUT = 'is_Waiting' WHERE lg_RETOUR_FRS_ID = '${id}'; UPDATE t_retour_fournisseur_detail SET str_STATUT = 'is_Process', int_NUMBER_RETURN = ${demi} WHERE lg_RETOUR_FRS_ID = '${id}'; DELETE FROM HMvtProduit WHERE pkey IN (${mesLignes()})`); }
    await V.fermer(p);
    /* juste de quoi sortir ce que le grossiste accepte, moins que la demande */
    fixer(A, demi + 1, 0);
    const g = await lireRetour();
    const reprise = await enregistrer(corps(g, { lignes: g.retour.lignes.map((l) => Object.assign({}, l, l.detailId === det2 ? { detailId: '' } : {})) }));
    ok('Retour répondu par le grossiste : une ligne retirée puis reprise est refusée (quantité acceptée gardée)', reprise.success === false && q(`SELECT COUNT(*) FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_DETAIL = '${det2}' AND int_PML_QTE_ACCEPTEE = 1`) === '1', reprise.msg || 'acceptée');
    if (reprise.success === false) {
      await V.ouvrir(p, id);
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('retourfournisseurfenetre')[0]; return w.pml && w.pml.parLigne; });
      await p.locator(V.bouton('retirer')).first().click();
      ok('… et l\'écran le dit, la ligne reste', (await V.etat(p)).lignes.length === 2 && /parti au grossiste/.test(await V.message(p)), await V.message(p));
      e = await V.etat(p);
      ok('Stock suffisant pour les boîtes acceptées seulement : validation possible', e.boutons.valider === 'actif', JSON.stringify([e.boutons, e.lignes.map((l) => l.faute)]));
      if (e.boutons.valider !== 'actif') { fixer(A, 2 * demi, 0); await V.fermer(p); await V.ouvrir(p, id); await p.waitForTimeout(1500); }
      const s5 = rayon(A), arme = await V.confirmer(p, 'valider');
      await V.fermee(p);
      ok('Boîtes annoncées = boîtes sorties (1 acceptée + l\'autre ligne)', arme === 'Confirmer : sortir ' + (demi + 1) + ' boîtes' && rayon(A) === s5 - demi - 1, arme + ' ; rayon ' + s5 + ' → ' + rayon(A));
    }

    /* --- retour refuse d'un autre utilisateur, sans le droit de valider --- */
    const [r2] = [await enregistrer({ blId: BL, commentaire: NOTE, reponse: '', lignes: [{ ligneBlId: B.ligne, quantite: 1, reserve: 0, motif: AUTRE[0], lotId: '' }] })];
    const id2 = r2.retour.id, tiers = q(`SELECT u.lg_USER_ID FROM t_user u JOIN t_user m ON m.str_LOGIN = '${ENV_E2E.LOGIN}' WHERE u.lg_USER_ID <> m.lg_USER_ID AND u.lg_EMPLACEMENT_ID = m.lg_EMPLACEMENT_ID LIMIT 1`);
    q(`UPDATE t_retour_fournisseur SET str_STATUT = 'is_Refused', lg_USER_ID = '${tiers}', lg_USER_ATTENTE = '${tiers}' WHERE lg_RETOUR_FRS_ID = '${id2}'`);
    droits[0].reprendre(); droits[0].retirer();
    const p2 = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    await connexion(p2, ENV_E2E.LOGIN, 'e2etest');
    const autre = await p2.evaluate(async ([i, bl]) => { const lire = await (await fetch('../api/v1/retourfournisseur/saisie?id=' + i)).json();
      const r = await (await fetch('../api/v1/retourfournisseur/saisie', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: i, blId: bl, version: lire.retour.version, commentaire: 'ZZ', reponse: '', lignes: lire.retour.lignes }) })).json();
      return { modifiable: lire.retour.modifiable, success: r.success, msg: r.msg }; }, [id2, BL]);
    ok('Retour refusé d\'un autre utilisateur, sans droit de validation : lecture seule, enregistrement refusé', autre.modifiable === false && autre.success === false
      && q(`SELECT str_COMMENTAIRE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${id2}'`) === NOTE, JSON.stringify(autre));
    ok('Aucune erreur JavaScript, aucune boîte du navigateur', !err.length, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    if (b) { await b.close(); }
    retirer();
    droits.forEach((d) => d.remettre());
    q(`DELETE FROM t_lot WHERE lg_LOT_ID = '${LOT[0]}'; DELETE FROM t_type_stock_famille WHERE str_DESCRIPTION = '${NOTE}';`);
    FS0.forEach((r) => q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${r[1]}, int_NUMBER = ${r[2]} WHERE lg_FAMILLE_STOCK_ID = '${r[0]}'`));
    TS0.forEach((r) => q(`UPDATE t_type_stock_famille SET int_NUMBER = ${r[1]} WHERE lg_TYPE_STOCK_FAMILLE_ID = '${r[0]}'`));
    LOTS0.forEach((r) => q(`UPDATE t_lot SET current_stock = ${r[1]}, str_STATUT = ${r[2] === 'NULL' ? 'NULL' : "'" + r[2] + "'"} WHERE lg_LOT_ID = '${r[0]}'`));
    ok('Jeu d\'essai retiré, stocks et lots remis', mesRetours() === "''" && rangs(`SELECT lg_FAMILLE_STOCK_ID, int_NUMBER_AVAILABLE, int_NUMBER FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids})`).join('|') === FS0.join('|'));
  }
  const ko = res.filter((c) => !c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
