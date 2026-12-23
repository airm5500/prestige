/* 23/12, DEMANDE MOBILE 90 : UN TERMINAL PARTAGE NE SE BLOQUE JAMAIS LUI-MEME.
 *
 * Paul (U1) et Marie (U2), un terminal partage T, un autre terminal U, un BL d'essai de trois lignes :
 *  1. Paul reserve sur T, Marie ouvre sur T : accorde, elle devient l'auteur affiche ; reponse = GET presence = base =
 *     409 recu par un autre terminal ; le passage est dans le journal des operations (ecran « Fichier journal ») ;
 *  2. quantites et explications d'ecart : acceptees sur T pour les deux, refusees sur U ; l'auteur est celui de la
 *     session ;
 *  3. apres le passage, une liberation ou une ecriture tardives de Paul n'enlevent rien a Marie ; un signal tardif ne la
 *     bloque pas ; apres son depart, le BL est libre pour U ;
 *  4. sans appareil comparable : regle d'avant (409 pour un autre utilisateur), y compris T-XXXXXX contre empreinte ;
 *  5. 20 passages simultanes sur T, U en concurrence : un seul terminal detenteur, jamais d'erreur ;
 *  6. bilan : une trace par passage, aucune pour une prolongation ; tout est retire ; ni nom ni empreinte au journal du
 *     serveur.
 *
 * Lancement : BASE=http://localhost:PORT/prestige node src/test/e2e/mobile/test-demande90-terminal-partage-2312.js */
const fs = require('fs');
const C = require('./commun-8788');
const { q, exec, ok } = C;
const M = 'ZZE2E90-', BL = M + 'B1', U1 = M + 'U1', U2 = M + 'U2', U3 = M + 'U3';
const T = 'a9'.repeat(32), U = 'b9'.repeat(32), TJ = 'T-ZZ90A1', PAUL = 'ZZE2E Paulin', MARIE = 'ZZE2E Marielle';
const R = 'v1/reception/' + BL + '/reservation', P = 'v1/reception/' + BL + '/presence', Q = 'v1/commande/bon/items/checked-quantities';
const X = (d) => 'v1/reception/' + BL + '/explications/' + M + d;
const signaux = () => q(`SELECT CONCAT_WS('|', lg_USER_ID, appareil, DATE_FORMAT(depuis, '%Y-%m-%dT%H:%i:%s')) FROM t_reception_session WHERE lg_BON_LIVRAISON_ID = '${BL}' ORDER BY 1`).split('\n').filter(Boolean);
const tenant = () => q(`SELECT CONCAT_WS('|', COALESCE(lg_USER_ID, '-'), COALESCE(appareil, '-')) FROM t_reception_reservation WHERE lg_BON_LIVRAISON_ID = '${BL}'`);
const lu = (d) => q(`SELECT CONCAT_WS('|', quantite_controle, lg_CONTROLE_USER) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${M}${d}'`);
const traces = () => q(`SELECT CONCAT_WS('|', lg_USER_ID, str_DESCRIPTION) FROM t_event_log WHERE str_TYPE_LOG = '${BL}' ORDER BY dt_CREATED, lg_EVENT_LOG_ID`).split('\n').filter(Boolean);
const vieillir = (s) => exec(`UPDATE t_reception_session SET depuis = depuis - INTERVAL ${s} SECOND, dernier_signal = dernier_signal - INTERVAL ${s} SECOND WHERE lg_BON_LIVRAISON_ID = '${BL}'`);
const empreinte = () => ['t_order', 't_bon_livraison', 't_bon_livraison_detail', 't_reception_session', 't_reception_reservation', 't_reception_explication', 't_event_log', 't_user', 't_role_user', 't_lot', 'HMvtProduit', 't_session_utilisateur']
  .map((t) => t + '=' + q('SELECT COUNT(*) FROM ' + t)).join(' ');

function retirer() {
  exec(`DELETE FROM t_event_log WHERE str_TYPE_LOG = '${BL}' OR lg_USER_ID LIKE '${M}%'; DELETE FROM t_reception_explication WHERE lg_BON_LIVRAISON_ID = '${BL}';
    DELETE FROM t_reception_reservation WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_reception_session WHERE lg_BON_LIVRAISON_ID = '${BL}';
    DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${M}C1';`);
  exec(`DELETE FROM t_session_utilisateur WHERE lg_USER_ID LIKE '${M}%'`);
  C.retirerComptes(M);
}
function poser() {
  const g = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY 1 LIMIT 1");
  C.creerCompte(U1, 'zze2e90a', 'ZZE2E', 'Paulin'); C.creerCompte(U2, 'zze2e90b', 'ZZE2E', 'Marielle'); C.creerCompte(U3, 'zze2e90c', 'ZZE2E', 'Tiercelin');
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${M}C1', '${M}C1', 3, '${g}', '${U1}', 'is_Closed', NOW(), NOW(), 0, 0, 0);
    INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, direct_import) VALUES ('${BL}', '${BL}', CURDATE(), 10000, 0, 10000, '${M}C1', 'enable', NOW(), NOW(), '${U1}', 0);`);
  q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' ORDER BY 1 LIMIT 3").split('\n').forEach((f, i) => exec(`INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PAF, int_PRIX_VENTE, int_PA_REEL, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK, lg_ZONE_GEO_ID)
    SELECT '${M}D${i + 1}', '${g}', lg_FAMILLE_ID, '${BL}', ${[10, 1, 24][i]}, 0, ${[10, 1, 24][i]}, 1000, 1500, 1000, 'enable', NOW(), NOW(), 0, 0, 0, lg_ZONE_GEO_ID FROM t_famille WHERE lg_FAMILLE_ID = '${f}'`));
}

(async () => {
  retirer();
  const avant = empreinte(), journal = C.E.JOURNAL_SERVEUR, debut = fs.existsSync(journal) ? fs.statSync(journal).size : 0;
  try {
    poser();
    const paul = await C.connexion('zze2e90a'), marie = await C.connexion('zze2e90b'), tiers = await C.connexion('zze2e90c');
    const reserver = (s, app) => s('POST', R, { appareil: app }), liberer = (s, app) => s('DELETE', P + '?appareil=' + app);
    const ecrire = (s, d, n, app, h) => s('POST', Q, Object.assign({ id: M + d, checked: true, checkedQuantity: n }, app ? { appareil: app } : {}), h);
    const r = (x) => x.http + ' ' + x.brut;

    /* 1 */
    await reserver(paul, T); vieillir(40);
    const dePaul = signaux()[0].split('|')[2];
    const m1 = await reserver(marie, T.toUpperCase()), s1 = signaux();
    ok('1. Paul tient le BL sur T, Marie ouvre sur T : 200, détenteur', m1.http === 200 && m1.j.detenteur === true, r(m1));
    const autre = await reserver(tiers, U), pr = await tiers('GET', P);
    ok('1. Rapprochement : réponse = base = GET presence = 409 d\'un autre terminal : Marie seule, « depuis » à elle', s1.length === 1 && s1[0].split('|')[0] === U2 && s1[0].split('|')[2] === m1.j.depuis && m1.j.depuis > dePaul && tenant().split('|')[0] === U2
      && (pr.j.data || []).length === 1 && pr.j.data[0].utilisateurId === U2 && pr.j.data[0].depuis === m1.j.depuis && autre.http === 409 && autre.j.code === 'BL_OCCUPE' && autre.j.utilisateurId === U2 && autre.j.utilisateur === MARIE && autre.j.depuis === m1.j.depuis, s1 + ' / ' + tenant() + ' / ' + pr.brut + ' / ' + r(autre));
    ok('1. Message inchangé pour un autre terminal', autre.j.msg === `Ce BL est déjà ouvert par ${MARIE} sur un autre appareil depuis ${String(m1.j.depuis).slice(11, 16)}.`, autre.j.msg);
    await reserver(marie, T); await reserver(marie, T);
    const t1 = traces();
    ok('1. Une trace pour le passage, aucune pour les prolongations : nouvel utilisateur, précédent, numéro du BL', t1.length === 1 && t1[0].startsWith(U2 + '|') && t1[0].includes(PAUL) && t1[0].includes(BL) && !t1[0].toLowerCase().includes(T), t1);
    const f = await tiers('GET', 'v1/common/log-filtres'), type = (f.j.data || []).find((x) => /Reprise du pointage/.test(x.strDESCRIPTION));
    const jr = type ? await tiers('GET', `v1/common/logs?query=${BL}&start=0&limit=20&criteria=${type.order}&userId=&poste=&dtStart=&dtEnd=`) : { j: {}, brut: 'type absent' };
    ok('1. Rapprochement : écran « Fichier journal », filtré sur ce type = base', (jr.j.data || []).length === 1 && JSON.stringify(jr.j.data[0]).includes(PAUL) && JSON.stringify(jr.j.data[0]).includes('Marielle'), jr.brut);

    /* 2 */
    const w1 = await ecrire(marie, 'D1', 4, T), w2 = await ecrire(paul, 'D2', 1, T), w3 = await ecrire(paul, 'D3', 23, '', { 'X-Appareil': T });
    ok('2. Quantités sur T : 202 pour Marie et pour Paul (corps, puis X-Appareil), auteur = session', [w1, w2, w3].every((w) => w.http === 202) && lu('D1') === '4|' + U2 && lu('D2') === '1|' + U1 && lu('D3') === '23|' + U1, [w1, w2, w3].map(r) + ' ' + lu('D1') + ' ' + lu('D2') + ' ' + lu('D3'));
    ok('2. Une écriture de Paul ne change pas le détenteur et ne laisse pas de trace', tenant().startsWith(U2 + '|') && traces().length === 1, tenant());
    const w4 = await ecrire(paul, 'D1', 9, U), w5 = await ecrire(marie, 'D1', 9, U), w6 = await ecrire(paul, 'D1', 9, '', { 'X-Appareil': U });
    ok('2. Quantités sur U, même par Marie : 409 BL_OCCUPE, rien d\'écrit', [w4, w5, w6].every((w) => w.http === 409 && w.j.code === 'BL_OCCUPE' && w.j.utilisateurId === U2) && lu('D1') === '4|' + U2, [w4, w5, w6].map(r));
    const x1 = await paul('PUT', X('D1'), { motif: 'AUTRE', commentaire: 'essai', appareil: T }), x2 = await paul('PUT', X('D2'), { motif: 'AUTRE', appareil: U }), x3 = await paul('DELETE', X('D1') + '?appareil=' + U);
    const eb = q(`SELECT CONCAT_WS('|', lg_BON_LIVRAISON_DETAIL, lg_USER_ID) FROM t_reception_explication WHERE lg_BON_LIVRAISON_ID = '${BL}'`), x4 = await marie('DELETE', X('D1') + '?appareil=' + T);
    ok('2. Explications d\'écart : acceptées et effacées depuis T quel que soit l\'utilisateur, 409 depuis U', x1.http === 200 && x1.j.data.auteur === PAUL && x2.http === 409 && x3.http === 409 && eb === M + 'D1|' + U1 && x4.http === 200
      && q(`SELECT COUNT(*) FROM t_reception_explication WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === '0', [x1, x2, x3, x4].map(r) + ' ' + eb);

    /* 3 */
    const l1 = await liberer(paul, T);
    ok('3. Libération tardive de Paul sur T : 200 sans effet, Marie garde le BL', l1.http === 200 && tenant().startsWith(U2 + '|') && signaux().length === 1 && (await reserver(tiers, U)).http === 409, tenant());
    const s3 = await reserver(paul, T), w7 = await ecrire(marie, 'D1', 5, T), s4 = await reserver(marie, T);
    ok('3. Signal de Paul puis travail de Marie sur T : jamais refusée, elle redevient détentrice', s3.http === 200 && w7.http === 202 && s4.http === 200 && tenant().startsWith(U2 + '|') && signaux().length === 1 && lu('D1') === '5|' + U2, [s3, w7, s4].map(r));
    await liberer(marie, T);
    const libre = await reserver(tiers, U);
    ok('3. Marie ferme le BL : aucun signal de Paul ne reste, libre aussitôt pour U', libre.http === 200, r(libre));
    ok('3. T est à son tour refusé, pour Paul comme pour Marie', (await reserver(paul, T)).http === 409 && (await reserver(marie, T)).http === 409);
    await liberer(tiers, U);
    await paul('POST', P, { appareil: T });
    const anc = await reserver(marie, T);
    ok('3. Simple signal de Paul sur T (application d\'avant) : Marie ouvre, il est remplacé', anc.http === 200 && signaux().length === 1 && signaux()[0].startsWith(U2 + '|'), r(anc) + ' ' + signaux());
    await liberer(marie, T);

    /* 4 */
    await reserver(paul, T);
    const n1 = await ecrire(marie, 'D1', 8), n2 = await ecrire(marie, 'D1', 8, TJ), n3 = await ecrire(marie, 'D1', 8, '', { 'X-Appareil': TJ }), n4 = await ecrire(paul, 'D2', 0);
    ok('4. Sans appareil comparable : 409 pour Marie (rien, T-XXXXXX, en-tête non empreinte), 202 pour Paul, comme avant', [n1, n2, n3].every((n) => n.http === 409 && n.j.utilisateurId === U1) && n4.http === 202 && lu('D1') === '5|' + U2 && lu('D2') === '0|' + U1, [n1, n2, n3, n4].map(r));
    await liberer(paul, T);
    await paul('POST', P, {});
    const v1 = await reserver(marie, T), v2 = await marie('POST', R, {});
    ok('4. Signal sans appareil : ce n\'est pas « le même terminal », 409 ; réservation sans appareil : 400', v1.http === 409 && v1.j.utilisateurId === U1 && v2.http === 400, r(v1) + ' ' + r(v2));
    await paul('DELETE', P);
    await reserver(paul, TJ);
    ok('4. Identifiant T-XXXXXX partagé : même règle entre deux utilisateurs', (await reserver(marie, TJ)).http === 200 && tenant() === U2 + '|' + TJ, tenant());
    await liberer(marie, TJ);

    /* 5 */
    let justes = 0, tracesJustes = 0; const codes = {};
    for (let i = 0; i < 20; i++) {
      if (i % 2) { await reserver(paul, T); }
      const nt = traces().length, tenu = tenant().split('|')[0];
      const rs = await Promise.all([reserver(paul, T), reserver(marie, T), reserver(tiers, U), ecrire(marie, 'D3', 30 + i, T), liberer(marie, U)]);
      rs.forEach((x) => { codes[x.http] = (codes[x.http] || 0) + 1; });
      const t = tenant().split('|'), surT = rs[0].http === 200 && rs[1].http === 200 && rs[2].http === 409, surU = rs[2].http === 200 && rs[0].http === 409 && rs[1].http === 409;
      if ((i % 2 ? surT : surT !== surU) && t[1] === (surT ? T : U) && signaux().length === 1 && signaux()[0].startsWith(t[0] + '|') && (rs[3].http === 202) === (lu('D3') === (30 + i) + '|' + U2) && (!surT || i % 2 === 0 || rs[3].http === 202)) { justes++; }
      /* sur T, chaque passage laisse une trace : 1 si le BL etait libre ; tenu par Paul, 1 (Marie en dernier) ou 2 si
         elle est passee avant son signal */
      const plus = traces().length - nt;
      if (surT ? (i % 2 ? tenu === U1 && plus === (t[0] === U2 ? 1 : 2) : plus === 1) : plus === 0) { tracesJustes++; }
      await liberer(paul, T); await liberer(marie, T); await liberer(tiers, U);
    }
    ok('5. 20 tours simultanés : un seul terminal détenteur, un seul signal, écriture = réponse, aucune erreur ; tenu par T, l\'écriture de Marie passe', justes === 20 && Object.keys(codes).every((c) => ['200', '202', '409'].includes(c)), justes + '/20 ' + JSON.stringify(codes));
    ok('5. Une trace par passage, ni plus ni moins, à chaque tour', tracesJustes === 20, tracesJustes + '/20');
    ok('5. Toutes les traces nomment Paul et Marie, jamais U', traces().every((t) => (t.startsWith(U1 + '|') && t.includes(MARIE)) || (t.startsWith(U2 + '|') && t.includes(PAUL))) && traces().length >= 4, traces().length);
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    retirer();
    ok('6. Bilan : base identique avant et après', empreinte() === avant, avant + ' => ' + empreinte());
    const taille = fs.existsSync(journal) ? fs.statSync(journal).size : -1, brut = taille < 0 ? '' : fs.readFileSync(journal).subarray(taille < debut ? 0 : debut).toString('utf8');
    ok('6. Journal du serveur : ni empreinte, ni nom, ni erreur', taille >= 0 && ![T, U, 'Paulin', 'Marielle', 'Tiercelin'].some((x) => brut.toLowerCase().includes(x.toLowerCase())) && !/ReceptionMobile|Deadlock/i.test(brut), brut.length + ' caractères lus');
    C.fin();
  }
})();
