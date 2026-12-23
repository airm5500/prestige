/* 22/12, DEMANDE MOBILE 88 : UN BL OUVERT EN POINTAGE SUR UN SEUL TERMINAL.
 *
 * Deux comptes d'essai (Awa, Bintou) et le compte de test, plusieurs appareils, un BL d'essai de trois lignes :
 *  1. capacite reservationBl ; 401 sans session ; 404 BL inconnu (rien en base) ; 400 sans appareil ;
 *  2. reservation, prolongation (« depuis » inchange), 409 BL_OCCUPE pour un autre utilisateur ET pour le meme
 *     utilisateur sur un autre appareil ; memes valeurs dans la reponse, GET presence et la base ;
 *  3. 40 ouvertures simultanees par 6 terminaux : un seul detenteur a chaque fois ;
 *  4. liberation : la sienne seulement, idempotente, reprise immediate par un collegue ;
 *  5. expiration : 118 s tenue, 122 s perdue ; coupure puis retour, « depuis » repart de zero ;
 *  6. ecriture : 409 sans rien ecrire (ligne identique octet pour octet) ; ecriture du detenteur ; sans reservation
 *     vivante, ou avec un simple signal d'une ancienne application, ecriture comme avant ; droit manquant 403 d'abord ;
 *  7. ecriture et reservation au meme instant : jamais une ecriture datee d'apres la reservation d'un autre ;
 *  8. bilan : seules les lignes attendues changent ; tout est retire ; ni nom ni appareil dans le journal.
 *
 * Lancement : BASE=http://localhost:PORT/prestige node src/test/e2e/mobile/test-demande88-reservation-2212.js */
const fs = require('fs');
const C = require('./commun-8788');
const { q, exec, ok } = C;
const M = 'ZZE2E88-', BL = M + 'B1', BL2 = M + 'B2', U1 = M + 'U1', U2 = M + 'U2';
const F1 = 'a1'.repeat(32), F2 = 'b2'.repeat(32), F3 = 'c3'.repeat(32), T4 = 'T-ZZ88D4';
const NOM1 = 'ZZE2E Comptoir 88';
const R = (bl) => 'v1/reception/' + bl + '/reservation', P = (bl) => 'v1/reception/' + bl + '/presence';
const Q = 'v1/commande/bon/items/checked-quantities';
const LOGIN = C.E.LOGIN, MOI = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${LOGIN}'`);
const droit = require('../support/privilege-essai')(q, exec, LOGIN, 'P_BL_MODIFIER_POINTAGE');
const TABLE = q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_reception_reservation'") === '1';
const vieillir = (s) => exec(`UPDATE t_reception_session SET depuis = depuis - INTERVAL ${s} SECOND, dernier_signal = dernier_signal - INTERVAL ${s} SECOND WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'`);
const signaux = () => q(`SELECT CONCAT_WS('|', lg_USER_ID, appareil, DATE_FORMAT(depuis, '%Y-%m-%dT%H:%i:%s')) FROM t_reception_session WHERE lg_BON_LIVRAISON_ID = '${BL}' ORDER BY 1`).split('\n').filter(Boolean);
const ligne = (d) => q(`SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${M}${d}'`);
const empreinte = () => ['t_order', 't_bon_livraison', 't_bon_livraison_detail', 't_reception_session', 't_user', 't_role_user', 't_appareil_nom', 't_lot', 'HMvtProduit', 't_role_privelege']
  .concat(TABLE ? ['t_reception_reservation'] : []).map((t) => t + '=' + q('SELECT COUNT(*) FROM ' + t)).join(' ');

function retirer() {
  if (TABLE) { exec(`DELETE FROM t_reception_reservation WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'`); }
  exec(`DELETE FROM t_reception_session WHERE lg_BON_LIVRAISON_ID LIKE '${M}%';
    DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${M}%';
    DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}%'; DELETE FROM t_appareil_nom WHERE empreinte = '${F1}' AND nom = '${NOM1}';`);
  C.retirerComptes(M);
}
function poser() {
  const g = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY 1 LIMIT 1");
  const produits = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' ORDER BY 1 LIMIT 3").split('\n');
  C.creerCompte(U1, 'zze2e88a', 'ZZE2E', 'Awa'); C.creerCompte(U2, 'zze2e88b', 'ZZE2E', 'Bintou');
  for (const n of [1, 2]) {
    exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${M}C${n}', '${M}C${n}', 3, '${g}', '${MOI}', 'is_Closed', NOW(), NOW(), 0, 0, 0);
      INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, direct_import) VALUES ('${M}B${n}', '${M}B${n}', CURDATE(), 10000, 0, 10000, '${M}C${n}', 'enable', NOW(), NOW(), '${MOI}', 0);`);
  }
  produits.forEach((f, i) => exec(`INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PAF, int_PRIX_VENTE, int_PA_REEL, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK, lg_ZONE_GEO_ID)
    SELECT '${M}D${i + 1}', '${g}', lg_FAMILLE_ID, '${BL}', ${[10, 1, 24][i]}, 0, ${[10, 1, 24][i]}, 1000, 1500, 1000, 'enable', NOW(), NOW(), 0, 0, 0, lg_ZONE_GEO_ID FROM t_famille WHERE lg_FAMILLE_ID = '${f}'`));
  exec(`INSERT INTO t_appareil_nom (empreinte, nom, maj, lg_USER_ID) VALUES ('${F1}', '${NOM1}', NOW(), '${U1}')`);
}

(async () => {
  droit.remettre(); retirer();
  const avant = empreinte();
  const journal = C.E.JOURNAL_SERVEUR, debutJournal = fs.existsSync(journal) ? fs.statSync(journal).size : 0;
  try {
    poser();
    const a = await C.connexion('zze2e88a'), b = await C.connexion('zze2e88b'), moi = await C.connexion(LOGIN);
    const lib = (s, app) => s('DELETE', P(BL) + '?appareil=' + app);

    /* 1 */
    const par = await a('GET', 'v1/reception/parametres');
    ok('1. Capacité « reservationBl » annoncée, les autres gardées', par.j.reservationBl === true && par.j.mouvementsPointageBl === true && par.j.clotureRecu === true, par.brut);
    ok('1. Sans session : 401', (await C.appeler('', 'POST', R(BL), { appareil: F1 })).http === 401 && (await C.appeler('', 'DELETE', P(BL) + '?appareil=' + F1)).http === 401);
    const inc = await a('POST', R(M + 'ABSENT'), { appareil: F1 });
    ok('1. BL inconnu : 404 BL_INCONNU, « Ce BL n\'existe pas. », rien en base', inc.http === 404 && inc.j.code === 'BL_INCONNU' && inc.j.msg === 'Ce BL n\'existe pas.'
      && (!TABLE || q(`SELECT COUNT(*) FROM t_reception_reservation WHERE lg_BON_LIVRAISON_ID = '${M}ABSENT'`) === '0'), inc.http + ' ' + inc.brut);
    const sans = await a('POST', R(BL), {});
    ok('1. Sans appareil : 400, aucun signal', sans.http === 400 && signaux().length === 0, sans.http + ' ' + sans.brut);

    /* 2 */
    const r1 = await a('POST', R(BL), { appareil: F1, detailId: M + 'D1' });
    ok('2. Ouverture : 200, détenteur, « depuis »', r1.http === 200 && r1.j.success === true && r1.j.detenteur === true && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(r1.j.depuis), r1.http + ' ' + r1.brut);
    vieillir(60);
    const depuis = (signaux()[0] || '').split('|')[2];
    const r2 = await a('POST', R(BL), { appareil: F1 });
    ok('2. Signal 60 s après : prolongé, « depuis » inchangé', r2.http === 200 && r2.j.depuis === depuis, r2.brut + ' base ' + depuis);
    const o = await b('POST', R(BL), { appareil: F2 });
    ok('2. Autre utilisateur : 409 BL_OCCUPE, qui, appareil, nom, depuis', o.http === 409 && o.j.success === false && o.j.code === 'BL_OCCUPE' && o.j.utilisateurId === U1 && o.j.utilisateur === 'ZZE2E Awa'
      && o.j.appareil === F1 && o.j.nomAppareil === NOM1 && o.j.depuis === depuis, o.http + ' ' + o.brut);
    ok('2. Message exact', o.j.msg === `Ce BL est déjà ouvert par ZZE2E Awa sur l'appareil ${NOM1} depuis ${depuis.slice(11, 16)}.`, o.j.msg);
    const o2 = await a('POST', R(BL), { appareil: F3 });
    ok('2. Même utilisateur, autre appareil : 409', o2.http === 409 && o2.j.appareil === F1, o2.http + ' ' + o2.brut);
    const pr = await b('GET', P(BL));
    ok('2. Rapprochement : réponse 200 = réponse 409 = GET presence = base ; les refusés n\'ont laissé aucun signal', JSON.stringify((pr.j.data || []).map((x) => [x.utilisateurId, x.appareil, x.depuis].join('|'))) === JSON.stringify(signaux())
      && signaux().length === 1 && signaux()[0] === [o.j.utilisateurId, o.j.appareil, r2.j.depuis].join('|') && pr.j.data[0].utilisateur === o.j.utilisateur, pr.brut + ' ' + signaux());
    const autreBl = await b('POST', R(BL2), { appareil: F2 });
    ok('2. Un autre BL reste libre', autreBl.http === 200, autreBl.brut);
    await b('DELETE', P(BL2) + '?appareil=' + F2);

    /* 3 */
    await lib(a, F1);
    /* demande 90 : le detenteur est le terminal, donc six appareils differents */
    const terminaux = [[a, F1], [b, F2], [a, F3], [moi, 'd4'.repeat(32)], [b, T4], [moi, 'T-ZZ88E5']];
    let unSeul = 0, coherents = 0, lecturesKo = 0; const codes = {}, gagnants = {};
    for (let i = 0; i < 40; i++) {
      /* une fois sur deux, le BL n'a encore jamais ete reserve ; des lectures (et leur purge) tournent en meme temps */
      if (i % 2) { exec(`DELETE FROM t_reception_reservation WHERE lg_BON_LIVRAISON_ID = '${BL}'`); }
      const lectures = [a, b, moi].map((s) => s('GET', P(BL)));
      const rs = await Promise.all(terminaux.map(([s, app]) => s('POST', R(BL), { appareil: app })));
      (await Promise.all(lectures)).forEach((r) => { if (r.http !== 200) { lecturesKo++; codes['GET ' + r.http] = 1; } });
      rs.forEach((r) => { codes[r.http] = (codes[r.http] || 0) + 1; });
      const g = rs.findIndex((r) => r.http === 200);
      gagnants[g] = (gagnants[g] || 0) + 1;
      if (rs.filter((r) => r.http === 200).length === 1 && signaux().length === 1) { unSeul++; }
      if (g >= 0 && rs.every((r, k) => k === g || (r.http === 409 && r.j.appareil === terminaux[g][1] && r.j.depuis === rs[g].j.depuis))) { coherents++; }
      if (g >= 0) { await lib(terminaux[g][0], terminaux[g][1]); }
    }
    ok('3. 40 ouvertures simultanées par 6 terminaux : un seul détenteur à chaque fois, un seul signal en base, 120 lectures sans erreur', unSeul === 40 && lecturesKo === 0, unSeul + '/40 codes ' + JSON.stringify(codes) + ' gagnants ' + JSON.stringify(gagnants));
    ok('3. Les 5 autres reçoivent 409 avec ce détenteur', coherents === 40, coherents + '/40');

    /* 4 */
    await a('POST', R(BL), { appareil: F1 });
    const l0 = await b('DELETE', P(BL) + '?appareil=' + F1);
    ok('4. Libérer l\'appareil d\'un autre : 200 sans effet, le détenteur garde le BL', l0.http === 200 && l0.j.success === true && (await b('POST', R(BL), { appareil: F2 })).http === 409, l0.http + ' ' + l0.brut);
    const l1 = await lib(a, F1), l2 = await lib(a, F1);
    ok('4. Libération deux fois : 200 deux fois, plus aucun signal', l1.http === 200 && l1.j.success === true && l2.http === 200 && l2.j.success === true && signaux().length === 0, l1.brut + l2.brut);
    ok('4. Repris aussitôt par un collègue', (await b('POST', R(BL), { appareil: F2 })).http === 200);
    const l3 = await b('DELETE', P(BL));
    ok('4. Sans appareil : 200, la réservation du terminal reste', l3.http === 200 && signaux().length === 1, l3.http + ' ' + signaux());
    await lib(b, F2);
    ok('4. BL inconnu : 200', (await b('DELETE', P(M + 'ABSENT') + '?appareil=' + F2)).http === 200);

    /* 5 */
    await a('POST', R(BL), { appareil: F1 }); vieillir(116);
    ok('5. 116 s sans signal : BL toujours tenu', (await b('POST', R(BL), { appareil: F2 })).http === 409);
    vieillir(6);
    const e1 = await b('POST', R(BL), { appareil: F2 });
    ok('5. Plus de 120 s sans signal : un collègue le prend', e1.http === 200, e1.http + ' ' + e1.brut);
    const e2 = await a('POST', R(BL), { appareil: F1 });
    ok('5. Retour après coupure, BL repris entre-temps : 409 au nom du collègue', e2.http === 409 && e2.j.utilisateurId === U2, e2.http + ' ' + e2.brut);
    ok('5. Appareil sans nom : « un autre appareil », jamais l\'empreinte', / sur un autre appareil depuis /.test(e2.j.msg || '') && e2.j.nomAppareil === null, e2.j.msg);
    vieillir(300);
    const e3 = await b('POST', R(BL), { appareil: F2 }), t = q("SELECT DATE_FORMAT(NOW() - INTERVAL 5 SECOND, '%Y-%m-%dT%H:%i:%s')");
    ok('5. Retour après coupure, BL resté libre : repris, « depuis » repart de zéro', e3.http === 200 && e3.j.depuis >= t, e3.brut + ' attendu >= ' + t);
    await lib(b, F2);
    await a('POST', P(BL), { appareil: F1 }); vieillir(300); await a('POST', P(BL), { appareil: F1 });
    ok('5. Même règle pour le signal des applications actuelles (POST presence)', (signaux()[0] || '').split('|')[2] >= t, signaux());
    ok('5. Présence d\'une application actuelle : la réservation d\'un autre est refusée', (await b('POST', R(BL), { appareil: F2 })).http === 409);
    await lib(a, F1);

    /* 6 */
    await a('POST', R(BL), { appareil: F1 });
    exec(`UPDATE t_bon_livraison_detail SET quantite_controle = 7, checked = 1, dt_CONTROLE = '2026-12-01 08:00:00', lg_CONTROLE_USER = '${U1}' WHERE lg_BON_LIVRAISON_DETAIL = '${M}D1'`);
    const d1 = ligne('D1');
    const cas = [['autre utilisateur, appareil donné', b, { appareil: F2 }], ['autre utilisateur, sans appareil', moi, {}], ['même utilisateur, autre appareil', a, { appareil: F3 }], ['même utilisateur, autre appareil par X-Appareil', a, {}, { 'X-Appareil': F3 }]];
    for (const [n, s, corps, h] of cas) {
      const w = await s('POST', Q, Object.assign({ id: M + 'D1', checked: true, checkedQuantity: 3 }, corps), h);
      ok('6. Écriture refusée (' + n + ') : 409 BL_OCCUPE, ligne inchangée', w.http === 409 && w.j.code === 'BL_OCCUPE' && w.j.utilisateurId === U1 && w.j.appareil === F1 && w.j.depuis && w.j.msg && ligne('D1') === d1, w.http + ' ' + w.brut);
    }
    const lu = (d) => q(`SELECT CONCAT_WS('|', quantite_controle, checked + 0, lg_CONTROLE_USER, dt_CONTROLE >= NOW() - INTERVAL 1 MINUTE) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${M}${d}'`);
    const ecrit = async (n, s, corps, h, d, qte, u) => { const w = await s('POST', Q, Object.assign({ id: M + d, checked: true, checkedQuantity: qte }, corps), h);
      const items = await s('GET', 'v1/commande/bon/items/' + BL + '?start=0&limit=50'), vu = JSON.stringify(items.j.data || []);
      ok('6. Écriture acceptée (' + n + ') : 202, quantité en base = liste des lignes', w.http === 202 && lu(d) === qte + '|1|' + u + '|1' && (items.j.data || []).some((x) => JSON.stringify(x).includes(M + d) && x.checkedQuantity === qte), w.http + ' ' + lu(d) + ' ' + vu.slice(0, 60)); };
    await ecrit('détenteur, appareil donné', a, { appareil: F1.toUpperCase() }, {}, 'D1', 4, U1);
    await ecrit('détenteur, X-Appareil', a, {}, { 'X-Appareil': F1 }, 'D2', 0, U1);
    await ecrit('même utilisateur, appareil non précisé', a, {}, {}, 'D3', 23, U1);
    vieillir(122);
    await ecrit('réservation expirée', b, { appareil: F2 }, {}, 'D1', 9, U2);
    await lib(a, F1);
    await ecrit('BL libéré', moi, {}, {}, 'D2', 1, MOI);
    await a('POST', P(BL), { appareil: F1 });
    await ecrit('simple signal d\'une application actuelle', b, {}, {}, 'D3', 24, U2);
    await lib(a, F1);
    ok('6. Écritures : seules les lignes du BL d\'essai portent un contrôle de ces comptes', q(`SELECT COUNT(*) FROM t_bon_livraison_detail WHERE lg_CONTROLE_USER IN ('${U1}', '${U2}') AND lg_BON_LIVRAISON_ID <> '${BL}'`) === '0');
    await a('POST', R(BL), { appareil: F1 });
    droit.retirer();
    const nu = await C.connexion(LOGIN); const f = await nu('POST', Q, { id: M + 'D1', checked: true, checkedQuantity: 2 });
    droit.remettre();
    ok('6. Droit manquant : 403 avant le 409', f.http === 403 && f.j.interdit === true, f.http + ' ' + f.brut);
    await lib(a, F1);

    /* 7 */
    let entorses = 0, refus = 0, ecrits = 0;
    for (let i = 1; i <= 40; i++) {
      const [w, r] = await Promise.all([b('POST', Q, { id: M + 'D1', checked: true, checkedQuantity: 100 + i, appareil: F2 }), a('POST', R(BL), { appareil: F1 })]);
      const v = Number(q(`SELECT quantite_controle FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${M}D1'`));
      if (w.http === 202) { ecrits++; } else if (w.http === 409) { refus++; }
      if (r.http !== 200 || (w.http === 202) !== (v === 100 + i) || ![202, 409].includes(w.http)) { entorses++; }
      const w2 = await b('POST', Q, { id: M + 'D1', checked: true, checkedQuantity: 999, appareil: F2 });
      if (w2.http !== 409) { entorses++; }
      await lib(a, F1);
    }
    ok('7. 40 écritures en même temps qu\'une réservation : 202 = écrit, 409 = rien, jamais d\'erreur, tout refusé ensuite', entorses === 0, `écrits ${ecrits}, refusés ${refus}, entorses ${entorses}`);
    /* Codex : reservation validee PENDANT que l'ecriture attend le verrou. Une transaction tient la ligne 3 s, y pose
       la reservation d'Awa et valide ; l'ecriture de Bintou, deja commencee, doit la voir */
    const fige = ligne('D1');
    const tient = C.sqlEnFond(`START TRANSACTION; SELECT * FROM t_reception_reservation WHERE lg_BON_LIVRAISON_ID = '${BL}' FOR UPDATE; SELECT SLEEP(3);
      INSERT INTO t_reception_session (lg_BON_LIVRAISON_ID, lg_USER_ID, appareil, depuis, dernier_signal) VALUES ('${BL}', '${U1}', '${F1}', NOW(), NOW());
      UPDATE t_reception_reservation SET lg_USER_ID = '${U1}', appareil = '${F1}' WHERE lg_BON_LIVRAISON_ID = '${BL}'; COMMIT;`);
    await new Promise((r) => setTimeout(r, 1200));
    const ecriture = b('POST', Q, { id: M + 'D1', checked: true, checkedQuantity: 555, appareil: F2 });
    /* preuve de l'ordre : la base montre l'ecriture arretee sur le verrou, avant la validation */
    let arretee = false;
    for (let i = 0; i < 12 && !arretee; i++) {
      await new Promise((r) => setTimeout(r, 100));
      arretee = q("SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE trx_state = 'LOCK WAIT' AND trx_query LIKE '%t_reception_reservation%LOCK IN SHARE MODE%'") === '1';
    }
    const w3 = await ecriture;
    await tient;
    ok('7. Réservation validée pendant l\'attente de l\'écriture : 409 au nom du détenteur, rien d\'écrit', arretee && w3.http === 409 && w3.j.success === false && w3.j.code === 'BL_OCCUPE' && w3.j.utilisateurId === U1 && w3.j.depuis === q(`SELECT DATE_FORMAT(depuis, '%Y-%m-%dT%H:%i:%s') FROM t_reception_session WHERE lg_BON_LIVRAISON_ID = '${BL}' AND appareil = '${F1}'`) && w3.j.utilisateur === 'ZZE2E Awa' && w3.j.appareil === F1 && w3.j.nomAppareil === NOM1 && ligne('D1') === fige,
      w3.http + ' ' + w3.brut + ' arrêtée sur le verrou : ' + arretee);
    await lib(a, F1);
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    droit.remettre(); retirer();
    ok('8. Bilan : base identique avant et après', empreinte() === avant, avant + ' => ' + empreinte());
    const t = fs.existsSync(journal) ? fs.readFileSync(journal).subarray(debutJournal).toString('utf8') : '';
    ok('8. Journal du serveur : ni appareil, ni nom, ni erreur de réservation', fs.existsSync(journal) && !t.includes(F1) && !t.includes(F2) && !t.includes('ZZE2E Awa') && !/ReceptionMobile|Deadlock/i.test(t), t.length + ' octets lus');
    C.fin();
  }
})();
