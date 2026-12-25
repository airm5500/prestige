/* CAUTION CARNET : ORDRE DES VERROUS ET MODIFICATION D'UNE VENTE (seconde relecture Codex du 24/12, points 1, 2 et 3).
 *
 * Le hasard n'intervient pas : une transaction SQL garde une ligne pendant que l'opération passe par l'API de l'écran,
 * et l'on regarde ce que l'opération en attente tient déjà. Ordre unique : vente, vente d'origine, articles, caution,
 * compteur.
 *  V1. annulation en attente de la caution : elle ne tient pas encore le compteur du jour ;
 *  V2. clôture d'une vente et annulation d'une autre sur la même caution, croisées : les deux aboutissent ;
 *  V2 bis. les mêmes, sur le même produit : l'annulation ne prend pas la caution avant l'article ;
 *  V3. clôture d'une modification en attente de la vente d'origine : elle ne tient pas encore la caution ;
 *  V3 bis. produit remplacé par la modification et vendu au même moment par une autre caisse ;
 *  V4. toutes les cautions verrouillées : ventes ordinaires (comptant, carnet sans caution) closes et annulées sans attendre ;
 *  M1 à M4. bilan de la modification d'une vente sous caution : solde, consommation, encours, stock, relevé des ventes
 *     de la caution, annulation de la vente modifiée ; quantité augmentée, puis diminuée ; caution épuisée ; refus.
 * Les données d'essai sont retirées à la fin, même en cas d'échec.
 */
const { execFileSync, spawn } = require('child_process');
const C = require('../audits/commun');
const { ok, q, ENV_E2E } = C;

const TPS = [];
const ids = () => TPS.map((x) => "'" + x + "'").join(',') || "''";
const caution = (tp) => q("SELECT CONCAT_WS('/', montant, conso) FROM caution WHERE tiersPayant_id = '" + tp + "'");
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
function retirerCautions() {
  C.exec('UPDATE t_preenregistrement SET caution_id = NULL WHERE caution_id IN (SELECT id FROM caution WHERE tiersPayant_id IN (' + ids() + '));'
    + ' DELETE FROM caution_historique WHERE caution_id IN (SELECT id FROM caution WHERE tiersPayant_id IN (' + ids() + '));'
    + ' DELETE FROM caution WHERE tiersPayant_id IN (' + ids() + ')');
}

/* une session SQL à part qui garde des lignes jusqu'à liberer() */
const tenus = [];
async function garder(sql) {
  const m = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '--unbuffered']);
  let lu = '', faute = ''; m.stdout.on('data', (d) => { lu += d; }); m.stderr.on('data', (d) => { faute += d; });
  m.stdin.write("SELECT CONCAT('SESSION=', CONNECTION_ID());\nBEGIN;\n" + sql + ";\nSELECT 'PRET';\n");
  for (let i = 0; i < 100 && !/PRET/.test(lu); i++) { await pause(50); }
  if (!/PRET/.test(lu)) { m.kill(); throw new Error('verrou SQL non obtenu : ' + faute); }
  const session = lu.match(/SESSION=(\d+)/)[1];
  const g = { session,
    /* vrai dès qu'une autre transaction attend cette session */
    attendu: async (ms) => { for (let t = 0; t < (ms || 20000); t += 200) {
      if (Number(q('SELECT COUNT(*) FROM information_schema.INNODB_LOCK_WAITS w JOIN information_schema.INNODB_TRX t ON t.trx_id = w.blocking_trx_id WHERE t.trx_mysql_thread_id = ' + session)) > 0) { return true; }
      await pause(200); } return false; },
    liberer: async () => { if (g.fini) { return; } g.fini = true; m.stdin.end('ROLLBACK;\n'); await new Promise((r) => m.on('close', r)); } };
  tenus.push(g);
  return g;
}
/* vrai dès que n opérations de Prestige attendent une ligne dans la base du test */
async function enAttente(n) {
  for (let t = 0; t < 20000; t += 200) {
    if (Number(q("SELECT COUNT(DISTINCT w.requesting_trx_id) FROM information_schema.INNODB_LOCK_WAITS w JOIN information_schema.INNODB_TRX t ON t.trx_id = w.requesting_trx_id JOIN information_schema.PROCESSLIST l ON l.ID = t.trx_mysql_thread_id WHERE l.DB = DATABASE()")) >= n) { return true; }
    await pause(200);
  }
  return false;
}
/* la ligne est-elle verrouillée par quelqu'un, sans attendre */
function verrouillee(sql) {
  try { execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', sql + ' FOR UPDATE NOWAIT'], { encoding: 'utf8', stdio: 'pipe' }); return false; } catch (e) {
    if (/1205|Lock wait timeout/.test(String(e.stderr))) { return true; } throw e; }
}

(async () => {
  const nbAvant = Number(q('SELECT COUNT(*) FROM caution'));
  C.ouvrirCaisse();
  const P = C.produit(9, 400), P2 = C.produit(12, 400);
  const DUO = C.tiersPayant('VR0', '2'), MOD = C.tiersPayant('VR1', '2'), SANS = C.tiersPayant('VR2', '2'), BAS = C.tiersPayant('VR3', '2');
  TPS.push(DUO, MOD, SANS, BAS);
  const s = await C.connecter();
  const { api } = s;
  const VO = C.venteAssurance(api), VC = C.venteComptant(api);
  let no = 0;
  const client = async (nom, tp) => { const cl = await C.clientAssure(api, nom, [{ tp, taux: 100 }]); return { cl, tps: () => { no++; return [{ lien: cl.lien(tp), taux: 100, bon: C.MARQUE + '-VR-' + no }]; } }; };
  const annuler = (v) => api('POST', '../api/v1/vente/' + v + '/annuler', null, { 'X-Client-Ref': 'E2E-VR-' + (++no) + '-' + Date.now() });
  const ligneCaution = (tp) => "SELECT id FROM caution WHERE tiersPayant_id = '" + tp + "'";
  const empl = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + C.ADMIN + "'");
  const compteur = "SELECT id FROM reference WHERE id = DATE_FORMAT(NOW(), '" + (process.env.FORMAT_COMPTEUR || '%Y%m%d') + "') AND emplacement_id = '" + empl + "' AND devis = 0";
  const minuter = async (f) => { const t = Date.now(); const r = await f(); r.ms = Date.now() - t; return r; };
  /* net calculé d'avance : la caution est déjà posée sur la vente, la suite n'attend qu'à la clôture elle-même */
  const prete = async (c, p, qte) => { const t = c.tps(), v = await VO.ajouter(c.cl, t, p, qte, null, '3'); await VO.net(v, t); return { v, clore: () => VO.cloturer(c.cl, v, t, { typeVente: '3' }) }; };
  /* Ventes terminées > Modifier : la copie, puis sa nouvelle quantité si demandée */
  const modifier = async (v, qte) => {
    const r = await api('PUT', '../api/v1/vente/modifier-vente-terme/' + v);
    const copie = q("SELECT IFNULL(MAX(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_PARENT_ID = '" + v + "' AND copy = 1 AND str_STATUT = 'is_Process'");
    if (!copie) { throw new Error('modification non ouverte : ' + JSON.stringify(r).slice(0, 200)); }
    C.etat.ventes.push(copie);
    if (qte) {
      const l = q("SELECT CONCAT_WS('/', lg_PREENREGISTREMENT_DETAIL_ID, int_PRICE_UNITAIR) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + copie + "'").split('/');
      const m = await api('POST', '../api/v1/vente/update/item/vno', { itemId: l[0], itemPu: Number(l[1]), qte, qteServie: qte });
      if (q("SELECT int_QUANTITY FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID = '" + l[0] + "'") !== String(qte)) { throw new Error('quantité non modifiée : ' + JSON.stringify(m).slice(0, 200)); }
    }
    return copie;
  };
  try {
    ok('Précondition : le compteur du jour existe (clé lue en base)', q(compteur.replace('SELECT id', 'SELECT COUNT(*)')) === '1', q('SELECT MAX(id) FROM reference'));
    for (const [tp, m] of [[DUO, 200000], [MOD, 60000], [BAS, 1]]) { await api('POST', '../api/v1/cautions', { tiersPayantId: tp, montant: tp === BAS ? P.pu * 2 : m }); }
    const cA = await client('VRA', DUO), cB = await client('VRB', DUO), cM = await client('VRM', MOD), cS = await client('VRS', SANS), cL = await client('VRL', BAS);

    /* V1 */
    const v1 = await VO.vendre(cB.cl, cB.tps(), P2, 1, { typeVente: '3' });
    let g = await garder(ligneCaution(DUO) + ' FOR UPDATE');
    let an = annuler(v1.v);
    let attend = await g.attendu(), tient = verrouillee(compteur);
    await g.liberer(); an = await an;
    ok('V1. annulation en attente de la caution : le compteur du jour reste libre pour les autres caisses', attend && !tient && an.success, JSON.stringify({ attend, compteurTenu: tient, an: an.msg }));

    /* V2 : l'annulation de B est arrêtée après avoir pris le compteur (la fiche de son client est gardée) ; A clôture */
    const v2 = await VO.vendre(cB.cl, cB.tps(), P2, 1, { typeVente: '3' });
    const pA = await prete(cA, P, 2);
    const avant = caution(DUO).split('/').map(Number);
    g = await garder("SELECT 1 FROM t_client WHERE lg_CLIENT_ID = '" + cB.cl.clientId + "' FOR UPDATE");
    an = annuler(v2.v);
    attend = await g.attendu(); tient = verrouillee(compteur);
    let clo = pA.clore();
    const deux = await enAttente(2);
    await g.liberer(); [clo, an] = await Promise.all([clo, an]);
    const att = (avant[0] - (clo.success ? 2 * P.pu : 0) + (an.success ? P2.pu : 0)) + '/' + (avant[1] + (clo.success ? 2 * P.pu : 0) - (an.success ? P2.pu : 0));
    ok('V2. précondition : l\'annulation attend en tenant le compteur, la clôture attend aussi', attend && tient && deux, [attend, tient, deux]);
    ok('V2. clôture et annulation croisées sur la même caution : les deux aboutissent, solde exact', clo.success === true && an.success === true && caution(DUO) === att, JSON.stringify({ clo: clo.msg, an: an.msg, caution: caution(DUO), att }));

    /* V2 bis : même produit ; l'annulation est arrêtée au compteur, la clôture part ensuite */
    const v2b = await VO.vendre(cB.cl, cB.tps(), P, 1, { typeVente: '3' });
    const pB = await prete(cA, P, 2);
    const avantB = caution(DUO).split('/').map(Number), stB = C.stock(P);
    g = await garder(compteur + ' FOR UPDATE');
    an = annuler(v2b.v);
    attend = await g.attendu();
    clo = pB.clore();
    const deuxB = await enAttente(2);
    await g.liberer(); [clo, an] = await Promise.all([clo, an]);
    const attB = (avantB[0] - P.pu) + '/' + (avantB[1] + P.pu);
    ok('V2 bis. même produit, même caution : clôture et annulation croisées aboutissent, solde et stock exacts', attend && deuxB && clo.success === true && an.success === true && caution(DUO) === attB && C.stock(P) === stB - 1,
      JSON.stringify({ attend, deuxB, clo: clo.msg, an: an.msg, caution: caution(DUO), attB, stock: C.stock(P) - stB }));

    /* V3 */
    const o3 = await VO.vendre(cB.cl, cB.tps(), P2, 1, { typeVente: '3' });
    const copie3 = await modifier(o3.v, 2);
    const t3 = cB.tps();
    await VO.net(copie3, t3);
    g = await garder("SELECT 1 FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + o3.v + "' FOR UPDATE");
    clo = VO.cloturer(cB.cl, copie3, t3, { typeVente: '3' });
    attend = await g.attendu(); tient = verrouillee(ligneCaution(DUO));
    await g.liberer(); clo = await clo;
    ok('V3. clôture d\'une modification en attente de la vente d\'origine : la caution reste libre', attend && !tient && clo.success, JSON.stringify({ attend, cautionTenue: tient, clo: clo.msg }));

    /* V3 bis : la modification remplace un produit par un autre ; une autre caisse vend le produit remplacé */
    const o5 = await VO.vendre(cB.cl, cB.tps(), P2, 1, { typeVente: '3' });
    const copie5 = await modifier(o5.v), t5 = cB.tps();
    const ligne5 = q("SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + copie5 + "'");
    await VO.ajouter(cB.cl, t5, P, 1, copie5, '3');
    await api('POST', '../api/v1/vente/remove/vno/item/' + ligne5);
    await VO.net(copie5, t5);
    const lignes5 = q("SELECT GROUP_CONCAT(lg_FAMILLE_ID) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + copie5 + "'");
    const pC = await prete(cA, P2, 2);
    const avantC = caution(DUO).split('/').map(Number), stC = [C.stock(P), C.stock(P2)];
    /* arrêtée à l'écriture de la contre-écriture (fiche du client gardée) : la caution est prise, le stock pas encore rendu */
    g = await garder("SELECT 1 FROM t_client WHERE lg_CLIENT_ID = '" + cB.cl.clientId + "' FOR UPDATE");
    clo = VO.cloturer(cB.cl, copie5, t5, { typeVente: '3' });
    attend = await g.attendu();
    let autre = pC.clore();
    const deuxC = await enAttente(2);
    await g.liberer(); [clo, autre] = await Promise.all([clo, autre]);
    const pris = P.pu - P2.pu + 2 * P2.pu, attC = (avantC[0] - pris) + '/' + (avantC[1] + pris);
    ok('V3 bis. produit remplacé, vendu au même moment sur la même caution : les deux aboutissent, solde et stocks exacts', lignes5 === P.id && attend && deuxC && clo.success === true && autre.success === true && caution(DUO) === attC
      && C.stock(P) === stC[0] - 1 && C.stock(P2) === stC[1] - 1, JSON.stringify({ lignes5, attend, deuxC, clo: clo.msg, autre: autre.msg, caution: caution(DUO), attC, stocks: [C.stock(P) - stC[0], C.stock(P2) - stC[1]] }));

    /* V4 */
    g = await garder('SELECT COUNT(*) FROM (SELECT id FROM caution FOR UPDATE) x');
    const comptant = await minuter(() => VC.ajouter(P, 1).then((v) => VC.cloturer(v).then((r) => Object.assign(r, { v }))));
    const pS = await prete(cS, P2, 1), carnet = await minuter(pS.clore);
    const a1 = await minuter(() => annuler(pS.v)), a2 = await minuter(() => annuler(comptant.v));
    const attente = await g.attendu(300);
    await g.liberer();
    ok('V4. ventes ordinaires pendant que toutes les cautions sont tenues : closes et annulées sans attendre', comptant.success && carnet.success && a1.success && a2.success && !attente, JSON.stringify([comptant, carnet, a1, a2].map((x) => [x.success, x.ms])));
    const durees = [];
    for (let i = 0; i < 12; i++) { const x = await prete(cS, P2, 1); durees.push((await minuter(x.clore)).ms); }
    console.log('INFO  clôture d\'une vente carnet sans caution (net compris), 12 fois : médiane ' + durees.slice().sort((a, b) => a - b)[6] + ' ms ; ' + durees.join(', '));

    /* M1, M2 */
    const encours0 = 7000;
    C.exec('UPDATE t_tiers_payant SET db_CONSOMMATION_MENSUELLE = ' + encours0 + " WHERE lg_TIERS_PAYANT_ID = '" + MOD + "'; UPDATE t_compte_client_tiers_payant SET db_CONSOMMATION_MENSUELLE = " + encours0 + " WHERE lg_TIERS_PAYANT_ID = '" + MOD + "'");
    const etat = (st) => [caution(MOD), C.encoursTp(MOD), C.encoursLien(cM.cl.lien(MOD)), C.stock(P) - st].join('|');
    const releve = async (tp) => { const r = await api('GET', '../api/v1/cautions/ventes?idCaution=' + q(ligneCaution(tp))); return r.data ? r.data.reduce((x, l) => x + Number(l.caution), 0) : JSON.stringify(r).slice(0, 150); };
    const attendus = (qte) => [(60000 - qte * P.pu) + '/' + qte * P.pu, encours0, encours0, -qte].join('|');
    const st = C.stock(P);
    const o = await VO.vendre(cM.cl, cM.tps(), P, 2, { typeVente: '3' });
    ok('M1. vente de 2 sous caution : solde, consommation, stock ; encours du compte inchangé', etat(st) === attendus(2), [etat(st), attendus(2)]);
    let derniere = o.v;
    for (const [nom, qte] of [['M1. quantité augmentée de 2 à 5', 5], ['M2. vente déjà modifiée, quantité diminuée de 5 à 1', 1]]) {
      const c = await modifier(derniere, qte);
      const ouverte = caution(MOD);
      const r = await VO.cloturer(cM.cl, c, cM.tps(), { typeVente: '3' });
      ok(nom + ' : la caution ne porte que la nouvelle part, une seule fois', r.success && caution(MOD) === attendus(qte).split('|')[0], JSON.stringify({ msg: r.msg, ouverte, caution: caution(MOD), attendu: attendus(qte).split('|')[0] }));
      ok(nom + ' : encours du compte et du client inchangés, stock = nouvelle quantité', etat(st).split('|').slice(1).join('|') === attendus(qte).split('|').slice(1).join('|'), [etat(st), attendus(qte)]);
      const rel = await releve(MOD);
      ok(nom + ' : relevé des ventes de la caution = consommation', rel === Number(caution(MOD).split('/')[1]), [rel, caution(MOD)]);
      derniere = c;
    }
    an = await annuler(derniere);
    ok('M2. annulation de la vente modifiée : caution rendue en entier, stock rendu', an.success && caution(MOD) === '60000/0' && C.stock(P) === st, [an.msg, caution(MOD), C.stock(P) - st]);

    /* M3 : la caution est épuisée par la vente même que l'on modifie */
    const e1 = await VO.vendre(cL.cl, cL.tps(), P, 2, { typeVente: '3' });
    const vide = caution(BAS);
    const c3 = await modifier(e1.v, 1), r3 = await VO.cloturer(cL.cl, c3, cL.tps(), { typeVente: '3' });
    const part = Number(q("SELECT IFNULL(SUM(t.int_PRICE), 0) FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = t.lg_PREENREGISTREMENT_ID WHERE p.lg_PREENREGISTREMENT_ID = '" + c3 + "' AND p.caution_id IS NOT NULL"));
    ok('M3. caution épuisée par la vente modifiée : sa part revient et paie la nouvelle vente, le client ne paie rien', vide === '0/' + 2 * P.pu && r3.success && part === P.pu && r3.net.montantNet === 0 && caution(BAS) === P.pu + '/' + P.pu, JSON.stringify({ vide, caution: caution(BAS), part, net: [r3.net.montantNet, r3.net.montantTp], msg: r3.msg }));

    /* M4 : solde pris par un autre poste entre le net et la clôture : refus, puis modification abandonnée ; rien ne bouge */
    const o4 = await VO.vendre(cM.cl, cM.tps(), P, 2, { typeVente: '3' }), ref4 = etat(st), solde4 = caution(MOD).split('/')[0];
    const c4 = await modifier(o4.v, 3);
    const poser = (x) => C.exec('UPDATE caution SET montant = ' + x + " WHERE tiersPayant_id = '" + MOD + "'");
    const r4 = await VO.cloturer(cM.cl, c4, cM.tps(), { typeVente: '3', falsifier: () => poser(100) });
    const refuse = caution(MOD).split('/')[0]; poser(solde4);
    const apresRefus = etat(st);
    const ab = await api('DELETE', '../api/v1/vente/copie/' + c4);
    ok('M4. solde insuffisant à la clôture : refus, vente d\'origine gardée ; abandon : caution, encours et stock intacts', r4.success === false && /Caution insuffisante/.test(r4.msg) && refuse === '100'
      && apresRefus === ref4 && ab.success && etat(st) === ref4 && !C.vente(o4.v).annulee, JSON.stringify([r4.msg, refuse, ref4, apresRefus, ab.msg]));
    ok('Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    for (const g of tenus) { await g.liberer().catch(() => {}); }
    await s.b.close();
    retirerCautions();
    C.nettoyer();
    ok('Données d\'essai retirées', Number(q('SELECT COUNT(*) FROM caution')) === nbAvant && q('SELECT COUNT(*) FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID IN (' + ids() + ')') === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
