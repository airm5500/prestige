/* 22/12, DEMANDE MOBILE 89 : EXPLICATION DES ECARTS DE POINTAGE D'UN BL.
 *
 * Trois comptes (Awa, Bintou, compte de test), un BL d'essai DEJA ENTRE EN STOCK (is_Closed) de cinq lignes, un second :
 *  1. capacite explicationsEcartsV2 (l'ancien nom n'est pas annonce) ; 401, 403 et 404 en JSON ;
 *  2. creation et remplacement des cinq motifs apres l'entree en stock ; reponse = GET = base ; auteur et heure du
 *     serveur, meme si le corps en propose d'autres ;
 *  3. refus 400 : motif, ligne confondue, commentaire (201 caracteres, emojis seuls) ; rien d'ecrit ;
 *  4. X-Client-Ref : meme clef = meme reponse, rien de rejoue ; clef prise par une autre ligne ou une autre operation :
 *     409, jamais 200 (l'application efface sa copie des qu'elle recoit 200) ; deux envois simultanes ;
 *  5. BL tenu ailleurs : 409 BL_OCCUPE pour ecrire et effacer, memes champs qu'a la reservation, lecture permise ;
 *  6. effacement, deux fois ;
 *  7. ecran « Etat de controle Achats », fenetre « Details » et PDF de l'edition de controle : identiques a l'API et a
 *     la base, ligne par ligne ; filtre ; texte affiche tel quel (HTML neutralise) ; tailles 1280x600 et 1366x768 ;
 *     un BL sans explication garde sa fenetre et son edition d'avant ;
 *  8. panne d'ecriture : jamais 200, commentaire absent du journal ; BL supprime : ses explications aussi ;
 *  9. bilan : quantites, controles, stock et mouvements inchanges ; tout est retire.
 *
 * Lancement : BASE=http://localhost:PORT/prestige E2E_URL=la meme node src/test/e2e/mobile/test-demande89-explications-2212.js */
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const C = require('./commun-8788');
const V = require('../outils/vues');
const { q, exec, ok } = C;
const M = 'ZZE2E89-', BL = M + 'B1', BL2 = M + 'B2', BL3 = M + 'B3', U1 = M + 'U1', U2 = M + 'U2';
const F1 = 'd4'.repeat(32), F2 = 'e5'.repeat(32);
const X = (bl, d) => 'v1/reception/' + bl + '/explications' + (d ? '/' + M + d : '');
const LOGIN = C.E.LOGIN, MOI = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${LOGIN}'`);
const droit = require('../support/privilege-essai')(q, exec, LOGIN, 'P_BL_MODIFIER_POINTAGE');
const existe = (t) => q(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`) === '1';
const TABLE = existe('t_reception_explication') || existe('zze2e89_panne');
const SECRET = 'ZZSECRET89';
const LIBELLES = { CONFUSION: 'Confusion avec un autre produit', ERREUR_VENTE: 'Erreur à la vente', ERREUR_LIVRAISON: 'Erreur de livraison / réception', CASSE_PERIME: 'Casse ou périmé', AUTRE: 'Autre' };
const base = (bl) => (!TABLE ? [] : q(`SELECT CONCAT_WS('|', lg_BON_LIVRAISON_DETAIL, motif, IFNULL(detail_confondu, '-'), IFNULL(commentaire, ''), lg_USER_ID, DATE_FORMAT(updated_at, '%Y-%m-%dT%H:%i:%s')) FROM t_reception_explication WHERE lg_BON_LIVRAISON_ID = '${bl}' ORDER BY 1`).split('\n').filter(Boolean));
const noms = { [U1]: 'ZZE2E Awa', [U2]: 'ZZE2E Bintou', [MOI]: q(`SELECT TRIM(CONCAT(COALESCE(str_FIRST_NAME, ''), ' ', COALESCE(str_LAST_NAME, ''))) FROM t_user WHERE lg_USER_ID = '${MOI}'`) };
const lignesBl = () => q(`SELECT * FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}' ORDER BY 1`);
const empreinte = () => ['t_order', 't_bon_livraison', 't_bon_livraison_detail', 't_reception_session', 't_reception_reservation', 't_user', 't_role_user', 't_lot', 'HMvtProduit', 't_mouvement', 't_role_privelege', 't_reception_anomalie', 'mobile_client_ref']
  .concat(TABLE ? ['t_reception_explication'] : []).map((t) => t + '=' + q('SELECT COUNT(*) FROM ' + t)).concat('stock=' + q('SELECT SUM(int_NUMBER_AVAILABLE) FROM t_famille_stock')).join(' ');

function retirer() {
  if (existe('zze2e89_panne')) { exec('RENAME TABLE zze2e89_panne TO t_reception_explication'); }
  if (existe('t_reception_explication')) { exec(`DELETE FROM t_reception_explication WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'`); }
  exec(`DELETE FROM mobile_client_ref WHERE ref LIKE '${M}%'; DELETE FROM t_reception_reservation WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'; DELETE FROM t_reception_session WHERE lg_BON_LIVRAISON_ID LIKE '${M}%';
    DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}%';`);
  C.retirerComptes(M);
}
function poser() {
  const g = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY 1 LIMIT 1");
  const produits = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' AND int_CIP <> '' ORDER BY 1 LIMIT 5").split('\n');
  C.creerCompte(U1, 'zze2e89a', 'ZZE2E', 'Awa'); C.creerCompte(U2, 'zze2e89b', 'ZZE2E', 'Bintou');
  for (const n of [1, 2, 3]) {
    exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${M}C${n}', '${M}C${n}', 5, '${g}', '${MOI}', 'is_Closed', NOW(), NOW(), 0, 0, 0);
      INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, direct_import) VALUES ('${M}B${n}', '${M}B${n}', CURDATE(), 10000, 0, 10000, '${M}C${n}', '${n === 3 ? 'enable' : 'is_Closed'}', NOW(), NOW(), '${MOI}', 0);`);
    /* stock de reference et comptage varies : -1 et +1 (confusion), manque, surplus, sans ecart */
    produits.forEach((f, i) => exec(`INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PAF, int_PRIX_VENTE, int_PA_REEL, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK, quantite_controle, checked, dt_CONTROLE, lg_CONTROLE_USER, lg_ZONE_GEO_ID)
      SELECT '${M}${n === 1 ? 'D' : 'E' + n}${i + 1}', '${g}', lg_FAMILLE_ID, '${M}B${n}', 10, 0, 10, 1000, 1500, 1000, 'is_Closed', NOW(), NOW(), 0, 0, ${[10, 4, 24, 0, 7][i]}, ${[9, 5, 18, 3, 7][i]}, 1, NOW(), '${U1}', lg_ZONE_GEO_ID FROM t_famille WHERE lg_FAMILLE_ID = '${f}'`));
  }
}

(async () => {
  let nav = null;
  droit.remettre(); retirer();
  const avant = empreinte();
  const journal = C.E.JOURNAL_SERVEUR, debutJournal = fs.existsSync(journal) ? fs.statSync(journal).size : 0, debutTest = Date.now();
  try {
    poser();
    const lignesAvant = lignesBl();
    const a = await C.connexion('zze2e89a'), b = await C.connexion('zze2e89b'), moi = await C.connexion(LOGIN);
    const nomDe = (s) => (s === a ? 'ZZE2E Awa' : s === b ? 'ZZE2E Bintou' : noms[MOI]);
    /* API = base, champ par champ */
    const memeQueBase = async (bl, s) => { const g = await (s || b)('GET', X(bl)); const vu = (g.j.data || []).map((e) => [e.detailId, e.motif, e.detailConfonduId === null ? '-' : e.detailConfonduId, e.commentaire, e.auteur, e.le].join('|')).sort();
      const att = base(bl).map((l) => { const c = l.split('|'); c[4] = noms[c[4]]; return c.join('|'); }).sort(); return { ok: g.http === 200 && g.j.success === true && JSON.stringify(vu) === JSON.stringify(att), n: vu.length, d: g.http + ' ' + g.brut + ' base ' + att }; };

    /* 1 */
    const par = await a('GET', 'v1/reception/parametres');
    ok('1. Capacité « explicationsEcartsV2 » annoncée, « explicationsEcarts » absente, les autres gardées', par.j.explicationsEcartsV2 === true && !('explicationsEcarts' in par.j) && par.j.reservationBl === true, par.brut);
    const codes401 = []; for (const [m, d, c] of [['GET'], ['PUT', 'D1', { motif: 'AUTRE' }], ['DELETE', 'D1']]) { codes401.push((await C.appeler('', m, X(BL, d), c)).http); }
    ok('1. Sans session : 401 pour lire, écrire et effacer', codes401.every((x) => x === 401), codes401);
    const inc = [await a('GET', X(M + 'ABSENT')), await a('PUT', X(M + 'ABSENT', 'D1'), { motif: 'AUTRE' }), await a('DELETE', X(M + 'ABSENT', 'D1'))];
    ok('1. BL inconnu : 404 JSON « Ce BL n\'existe pas. »', inc.every((r) => r.http === 404 && r.j.code === 'BL_INCONNU' && r.j.msg === 'Ce BL n\'existe pas.'), inc.map((r) => r.http + r.brut.slice(0, 80)));
    const li = [await a('PUT', X(BL, 'ABSENT'), { motif: 'AUTRE' }), await a('PUT', X(BL, 'E21'), { motif: 'AUTRE' }), await a('DELETE', X(BL, 'E21'))];
    ok('1. Ligne inconnue, ou d\'un autre BL : 404 LIGNE_INCONNUE, rien en base', li.every((r) => r.http === 404 && r.j.code === 'LIGNE_INCONNUE') && base(BL).length === 0, li.map((r) => r.http + r.brut.slice(0, 80)));
    droit.retirer();
    const nu = await C.connexion(LOGIN), f1 = await nu('PUT', X(BL, 'D1'), { motif: 'AUTRE' }), f2 = await nu('DELETE', X(BL, 'D1')), f3 = await nu('GET', X(BL));
    droit.remettre();
    ok('1. Droit manquant : 403 {interdit:true} pour écrire et effacer, lecture permise', [f1, f2].every((r) => r.http === 403 && r.j.interdit === true) && f3.http === 200 && base(BL).length === 0, [f1.http, f2.http, f3.http]);

    /* 2 */
    const cas = [[a, 'D1', { motif: 'CONFUSION', detailConfonduId: M + 'D2', commentaire: '  Boîtes voisines\r\n« rayon » <b>A</b>  ' }, 'Boîtes voisines « rayon » <b>A</b>', M + 'D2'],
      [b, 'D2', { motif: 'CONFUSION' }, '', null], [moi, 'D3', { motif: 'ERREUR_LIVRAISON', detailConfonduId: M + 'D1', commentaire: 'é'.repeat(200) }, 'é'.repeat(200), null],
      [a, 'D4', { motif: 'ERREUR_VENTE', commentaire: null, auteur: 'Intrus', le: '2001-01-01T00:00:00' }, '', null], [b, 'D5', { motif: 'CASSE_PERIME', commentaire: 'Cassé 😀 en rayon', detailConfonduId: 'AILLEURS' }, 'Cassé en rayon', null]];
    for (const [s, d, corps, com, conf] of cas) {
      const t0 = q("SELECT DATE_FORMAT(NOW(), '%Y-%m-%dT%H:%i:%s')"), r = await s('PUT', X(BL, d), corps), e = r.j.data || {};
      const enBase = base(BL).find((l) => l.startsWith(M + d + '|')) || '';
      ok(`2. ${corps.motif} sur ${d}, BL entré en stock : 200, réponse = base, auteur de la session, heure du serveur`, r.http === 200 && r.j.success === true && e.detailId === M + d && e.motif === corps.motif && e.detailConfonduId === conf && e.commentaire === com && e.auteur === nomDe(s)
        && e.le >= t0 && enBase === [M + d, corps.motif, conf || '-', com, s === a ? U1 : s === b ? U2 : MOI, e.le].join('|'), r.http + ' ' + r.brut + ' ' + enBase);
    }
    let m = await memeQueBase(BL);
    ok('2. GET = base, champ par champ, cinq lignes', m.ok && m.n === 5, m.d);
    const r2 = await b('PUT', X(BL, 'D2'), { motif: 'AUTRE', commentaire: 'Vu avec le livreur' });
    m = await memeQueBase(BL, a);
    ok('2. Remplacement par un collègue : une seule explication par ligne, nouvel auteur', r2.http === 200 && r2.j.data.auteur === 'ZZE2E Bintou' && m.ok && m.n === 5, m.d);
    ok('2. L\'autre BL n\'a rien', (await memeQueBase(BL2)).n === 0 && (await memeQueBase(BL2)).ok);

    /* 3 */
    const fige = JSON.stringify(base(BL));
    for (const [n, corps, code] of [['motif inconnu', { motif: 'PERTE' }, 'MOTIF'], ['motif en minuscules', { motif: 'autre' }, 'MOTIF'], ['sans motif', {}, 'MOTIF'], ['ligne confondue d\'un autre BL', { motif: 'CONFUSION', detailConfonduId: M + 'E21' }, 'LIGNE_CONFONDUE'],
      ['ligne confondue inconnue', { motif: 'CONFUSION', detailConfonduId: 'RIEN' }, 'LIGNE_CONFONDUE'], ['ligne confondue avec elle-même', { motif: 'CONFUSION', detailConfonduId: M + 'D1' }, 'LIGNE_CONFONDUE'],
      ['commentaire de 201 caractères', { motif: 'AUTRE', commentaire: 'a'.repeat(201) }, 'COMMENTAIRE'], ['émojis seuls', { motif: 'AUTRE', commentaire: '😀👨‍👩‍👧' }, 'COMMENTAIRE'], ['commentaire non texte', { motif: 'AUTRE', commentaire: 5 }, 'COMMENTAIRE']]) {
      const r = await a('PUT', X(BL, 'D1'), corps, { 'X-Client-Ref': M + 'refus' });
      ok('3. Refusé (' + n + ') : 400 ' + code + ', message, rien d\'écrit', r.http === 400 && r.j.success === false && r.j.code === code && !!r.j.msg && JSON.stringify(base(BL)) === fige, r.http + ' ' + r.brut);
    }

    /* 4 */
    const K = { 'X-Client-Ref': M + 'k1' };
    const k1 = await a('PUT', X(BL, 'D1'), { motif: 'AUTRE', commentaire: 'ZZPREMIER89' }, K), k2 = await a('PUT', X(BL, 'D1'), { motif: 'ERREUR_VENTE', commentaire: 'second' }, { 'X-Client-Ref': M + 'k2' });
    const k3 = await a('PUT', X(BL, 'D1'), { motif: 'AUTRE', commentaire: 'ZZPREMIER89' }, K);
    ok('4. Même clé renvoyée plus tard : première réponse à l\'identique, la modification suivante n\'est pas écrasée', k1.http === 200 && k2.http === 200 && k3.http === 200 && k3.brut === k1.brut && (base(BL)[0] || '').includes('|ERREUR_VENTE|-|second|'), k3.brut + ' ' + base(BL)[0]);
    const k4 = await a('PUT', X(BL, 'D4'), { motif: 'AUTRE' }, K), k5 = await a('DELETE', X(BL, 'D1'), undefined, K), k7 = await a('PUT', X(BL2, 'D1'), { motif: 'AUTRE' }, K), k6 = await a('PUT', X(BL, 'D1'), { motif: 'AUTRE' }, { 'X-Client-Ref': 'x'.repeat(65) });
    ok('4. Clé déjà prise (autre ligne, autre opération, autre BL) : 409 ; clé trop longue : 400 ; jamais 200, rien d\'écrit', k4.http === 409 && k5.http === 409 && k7.http === 409 && k6.http === 400 && [k4, k5, k6, k7].every((r) => r.j.success === false && r.j.msg) && (base(BL)[0] || '').includes('|second|') && (base(BL)[3] || '').includes('|ERREUR_VENTE|'), [k4, k5, k7, k6].map((r) => r.http + r.brut));
    let simOk = 0;
    for (let i = 0; i < 15; i++) {
      const rs = await Promise.all([1, 2, 3, 4].map(() => a('PUT', X(BL, 'D5'), { motif: 'AUTRE', commentaire: 'envoi ' + i }, { 'X-Client-Ref': M + 's' + i })));
      if (rs.every((r) => r.http === 200 && r.brut === rs[0].brut) && (base(BL)[4] || '').includes('|envoi ' + i + '|')) { simOk++; }
    }
    ok('4. Quatre envois simultanés de la même clé, 15 fois : la même réponse à chacun', simOk === 15, simOk + '/15');
    let unSeul = 0;
    for (let i = 0; i < 15; i++) {
      exec(`DELETE FROM t_reception_explication WHERE lg_BON_LIVRAISON_DETAIL = '${M}D5'`);
      const rs = await Promise.all([a, b, moi].map((s, k) => s('PUT', X(BL, 'D5'), { motif: 'AUTRE', commentaire: 'poste ' + k })));
      if (rs.every((r) => r.http === 200) && base(BL).filter((l) => l.startsWith(M + 'D5|')).length === 1) { unSeul++; }
    }
    ok('4. Trois personnes sur la même ligne au même instant, 15 fois : aucune erreur, une seule explication', unSeul === 15, unSeul + '/15');

    /* 5 */
    await a('POST', 'v1/reception/' + BL + '/reservation', { appareil: F1 });
    const fige5 = JSON.stringify(base(BL)), ref5 = await b('POST', 'v1/reception/' + BL + '/reservation', { appareil: F2 });
    for (const [n, s, app] of [['autre utilisateur', b, F2], ['autre utilisateur sans appareil', b, ''], ['même utilisateur, autre appareil', a, F2]]) {
      const w = await s('PUT', X(BL, 'D1'), Object.assign({ motif: 'AUTRE' }, app ? { appareil: app } : {})), x = await s('DELETE', X(BL, 'D1') + (app ? '?appareil=' + app : ''));
      ok('5. BL tenu ailleurs (' + n + ') : 409 BL_OCCUPE pour écrire et effacer, mêmes champs que la réservation', ref5.http === 409 && w.j.code === 'BL_OCCUPE' && w.j.utilisateurId === U1 && w.j.utilisateur === 'ZZE2E Awa' && w.j.appareil === F1 && !!w.j.depuis && !!w.j.msg && w.http === 409 && x.http === 409 && w.brut === ref5.brut && x.brut === ref5.brut && JSON.stringify(base(BL)) === fige5, w.http + ' ' + x.http + ' ' + w.brut);
    }
    ok('5. Lecture permise pendant ce temps', (await memeQueBase(BL, b)).ok);
    const d1 = await a('PUT', X(BL, 'D1'), { motif: 'CONFUSION', detailConfonduId: M + 'D2', commentaire: 'Boîtes <b>voisines</b> & rayon A', appareil: F1 }), d2 = await a('PUT', X(BL, 'D4'), { motif: 'ERREUR_VENTE' });
    ok('5. Le détenteur écrit (avec son appareil, ou sans le préciser)', d1.http === 200 && d2.http === 200, d1.http + ' ' + d2.http);
    await a('DELETE', 'v1/reception/' + BL + '/presence?appareil=' + F1);

    /* 6 */
    const e1 = await b('DELETE', X(BL, 'D5') + '?appareil=' + F2, undefined, { 'X-Client-Ref': M + 'e1' }), e2 = await b('DELETE', X(BL, 'D5'), undefined, { 'X-Client-Ref': M + 'e1' }), e3 = await b('DELETE', X(BL, 'D5'));
    m = await memeQueBase(BL);
    ok('6. Effacement après l\'entrée en stock, renvoyé, puis sans explication : 200 à chaque fois ; seule cette ligne', [e1, e2, e3].every((r) => r.http === 200 && r.j.success === true) && m.ok && m.n === 4 && !m.d.includes(M + 'D5'), [e1, e2, e3].map((r) => r.http) + ' ' + m.n);

    await a('PUT', X(BL, 'D5'), { motif: 'AUTRE', commentaire: 'reposée' });
    const e4 = await b('DELETE', X(BL, 'D5'), undefined, { 'X-Client-Ref': M + 'e1' });
    ok('6. Clé d\'effacement renvoyée après une nouvelle explication : 200, la nouvelle est gardée', e4.http === 200 && e4.brut === e1.brut && base(BL).length === 5, e4.http + ' ' + base(BL).length);
    await b('DELETE', X(BL, 'D5'));

    /* 7 : ecran */
    ok('7. Quantités et contrôles des lignes inchangés par les explications', lignesBl() === lignesAvant);
    const attendu = q(`SELECT CONCAT_WS('§', f.int_CIP, x.motif, IFNULL(CONCAT(fc.int_CIP, ' ', fc.str_NAME), ''), IFNULL(x.commentaire, ''), TRIM(CONCAT(u.str_FIRST_NAME, ' ', u.str_LAST_NAME)), DATE_FORMAT(x.updated_at, '%d/%m/%Y %H:%i'), CAST(d.quantite_controle AS SIGNED) - d.int_INITSTOCK)
      FROM t_reception_explication x JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = x.lg_BON_LIVRAISON_DETAIL JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID JOIN t_user u ON u.lg_USER_ID = x.lg_USER_ID
      LEFT JOIN t_bon_livraison_detail c ON c.lg_BON_LIVRAISON_DETAIL = x.detail_confondu LEFT JOIN t_famille fc ON fc.lg_FAMILLE_ID = c.lg_FAMILLE_ID WHERE x.lg_BON_LIVRAISON_ID = '${BL}' ORDER BY x.lg_BON_LIVRAISON_DETAIL`).split('\n').map((l) => l.split('§'));
    const net = (s) => s.replace(/\s+/g, ' ').trim(), sansBlanc = (s) => s.replace(/\s+/g, '');
    const err = [], dialogues = [];
    nav = await C.E.lancer(chromium);
    const ctx = await nav.newContext({ viewport: { width: 1366, height: 768 } }), p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message)); p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await V.connexion(p, LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'etatscontrolemanager', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('etatscontrolemanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await V.saisir(p, '#rechecher', M); await p.keyboard.press('Enter');
    await p.waitForFunction((bl) => { const s = Ext.ComponentQuery.query('etatscontrolemanager')[0].getStore(); return !s.isLoading() && s.findExact('lgBONLIVRAISONID', bl) >= 0; }, BL, { timeout: 60000 });
    await p.waitForTimeout(400);
    const icone = (bl, quoi) => p.evaluate(([x, k]) => { const g = Ext.ComponentQuery.query('etatscontrolemanager')[0], s = g.getStore();
      const col = k === 'pdf' ? g.down('#editionControleBon') : g.headerCt.getGridColumns().find((c) => c.items && c.items[0] && c.items[0].handler === g.onDetailControleClick);
      const td = g.getView().getNode(s.findExact('lgBONLIVRAISONID', x)).querySelector('.x-grid-cell-' + col.getItemId()); const i = td.querySelector('.x-action-col-icon') || td.querySelector('img') || td.firstChild; i.id = 'e2e89-' + k + '-' + x; return '#' + i.id; }, [bl, quoi]);
    const ouvrir = async (bl) => { await p.click(await icone(bl, 'detail')); await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#fenetreDetailControle')[0]; return w && w.isVisible() && w.down('grid').getStore().getCount() === 5; }, null, { timeout: 20000 }); await p.waitForTimeout(500); };
    const lire = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('#fenetreDetailControle')[0], g = w.down('grid'), cols = g.headerCt.getGridColumns(), vis = cols.filter((c) => c.isVisible());
      const cel = (n, c) => { const td = n.querySelector('.x-grid-cell-' + c.getItemId()); return td ? td.innerText.trim() : null; }, mo = cols.find((c) => c.itemId === 'colMotif'), ci = cols.find((c) => c.dataIndex === 'cip');
      const lignes = g.getStore().getRange().map((r, i) => { const n = g.getView().getNode(i); return { cip: cel(n, ci), motif: mo && mo.isVisible() ? cel(n, mo) : null }; });
      const coupe = vis.filter((c) => { return c.textEl && c.titleEl && c.textEl.getWidth() > c.titleEl.getWidth() - c.titleEl.getPadding('lr') + 1; }).map((c) => c.text);
      /* cellules courtes (tout sauf designation et motif) coupees par « … » */
      const cellules = [].concat(...vis.filter((c) => c.text && c !== mo && c.dataIndex !== 'designation').map((c) => g.getStore().getRange().map((rec, i) => { const x = g.getView().getNode(i).querySelector('.x-grid-cell-' + c.getItemId() + ' div'); return x && x.scrollWidth > x.clientWidth ? c.text + ' ' + rec.get('cip') : null; }).filter(Boolean)));
      const motCoupe = mo && mo.isVisible() ? g.getStore().getRange().filter((r, i) => { const x = g.getView().getNode(i).querySelector('.x-grid-cell-' + mo.getItemId() + ' div div'); return x && x.scrollWidth > x.clientWidth + 1; }).length : 0;
      const v = g.getView().getEl().dom, cb = w.down('#lignesExpliquees'), rc = cb && cb.isVisible(true) ? cb.getEl().dom.getBoundingClientRect() : null, rw = w.getEl().dom.getBoundingClientRect(), de = cols.find((c) => c.dataIndex === 'designation');
      return { lignes, entetes: vis.map((c) => c.text), motif: !!mo && mo.isVisible(), balises: g.getEl().dom.querySelectorAll('b b').length, coupe, cellules, motCoupe, deborde: v.scrollWidth - v.clientWidth, designation: de.getWidth(), filtre: rc ? { texte: cb.boxLabel, dedans: rc.left >= rw.left && rc.right <= rw.right && rw.bottom <= window.innerHeight } : null }; });
    const texteAttendu = ([, mo, conf, com, qui, quand]) => net([LIBELLES[mo], conf && 'avec ' + conf, com, qui + ' ' + quand].filter(Boolean).join(' '));
    await ouvrir(BL);
    const f = await lire();
    const vus = f.lignes.filter((l) => l.motif).map((l) => [l.cip, net(l.motif)].join('=>')), att = attendu.map((l) => [l[0], texteAttendu(l)].join('=>'));
    ok('7. Fenêtre « Détails » : motif, produit confondu, commentaire, auteur et heure = base, ligne par ligne ; ligne sans explication vide', f.motif && f.lignes.length === 5 && attendu.length === 4 && JSON.stringify(vus.slice().sort()) === JSON.stringify(att.slice().sort()), JSON.stringify({ vus, att }).slice(0, 1500));
    ok('7. Texte affiché tel quel (balises du commentaire neutralisées)', f.balises === 0 && vus.some((x) => x.includes('<b>voisines</b> & rayon A')), f.balises);
    ok('7. Filtre « Lignes expliquées seulement (4) » visible', f.filtre && f.filtre.texte === 'Lignes expliquées seulement (4)', JSON.stringify(f.filtre));
    const caseId = await p.evaluate(() => '#' + Ext.ComponentQuery.query('#fenetreDetailControle #lignesExpliquees')[0].inputEl.id);
    await p.click(caseId); await p.waitForTimeout(400); const f4 = await lire(); await p.click(caseId); await p.waitForTimeout(400); const f5 = await lire();
    ok('7. Filtre coché : les 4 lignes expliquées ; décoché : les 5 lignes', f4.lignes.length === 4 && f4.lignes.every((l) => l.motif) && f5.lignes.length === 5, f4.lignes.length + ' puis ' + f5.lignes.length);
    await p.evaluate(() => Ext.ComponentQuery.query('#fenetreDetailControle')[0].close());
    const fermer = () => p.evaluate(() => Ext.ComponentQuery.query('#fenetreDetailControle')[0].close());
    for (const [l, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(600);
      await ouvrir(BL2); const av = await lire(); await fermer(); await ouvrir(BL); const t = await lire();
      if (process.env.CAPTURE_89) { await p.screenshot({ path: path.join(process.env.CAPTURE_89, 'demande89-' + l + '.png') }); }
      const dePlus = (k) => t[k].filter((x) => !av[k].includes(x));
      ok(`7. ${l}×${h} : rien de coupé en plus par rapport à un BL sans explication (en-têtes, cellules), aucun motif coupé, pas de défilement en largeur, filtre dans la fenêtre`, dePlus('coupe').length === 0 && dePlus('cellules').length === 0 && t.motCoupe === 0 && t.deborde <= Math.max(1, av.deborde) && t.designation >= 180 && t.filtre && t.filtre.dedans,
        JSON.stringify({ avant: { coupe: av.coupe, cellules: av.cellules, deborde: av.deborde }, avec: { coupe: t.coupe, cellules: t.cellules, motCoupe: t.motCoupe, deborde: t.deborde, designation: t.designation, filtre: t.filtre } }));
      await fermer();
    }
    await ouvrir(BL2); const sans = await lire(); await p.evaluate(() => Ext.ComponentQuery.query('#fenetreDetailControle')[0].close());
    ok('7. BL sans explication : fenêtre d\'avant, ni colonne « Motif » ni filtre', !sans.motif && sans.filtre === null && sans.lignes.length === 5 && sans.entetes.length === 11, sans.entetes.length + ' ' + JSON.stringify(sans.filtre));
    const pdf = async (bl) => { const [rep] = await Promise.all([ctx.waitForEvent('response', { predicate: (r) => /controle\/pdf/.test(r.url()), timeout: 30000 }), p.click(await icone(bl, 'pdf'))]);
      const corps = await (await ctx.request.get(rep.url())).body(), fic = path.join(C.E.TMP, 'e2e89.pdf'); fs.writeFileSync(fic, corps); const t = execFileSync('pdftotext', ['-raw', fic, '-'], { encoding: 'utf8' }); if (process.env.CAPTURE_89 && bl === BL) { fs.copyFileSync(fic, path.join(process.env.CAPTURE_89, 'demande89.pdf')); } fs.unlinkSync(fic);
      for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } } return t; };
    const t1 = await pdf(BL), i0 = t1.indexOf('Remarques du pointage'), rem = sansBlanc(t1.slice(Math.max(0, i0)));
    let cur = 0; const manque = [];
    for (const [cip, mo, conf, com, qui, quand, ecart] of attendu) { for (const x of [cip, ecart + LIBELLES[mo], conf, com, qui, quand].filter(Boolean)) { const k = rem.indexOf(sansBlanc(x), cur); if (k < 0) { manque.push(cip + ' : ' + x); } else { cur = k + sansBlanc(x).length; } } }
    ok('7. PDF « Contrôle » : section « Remarques du pointage » = base, ligne par ligne, dans l\'ordre du bon', i0 > 0 && manque.length === 0, JSON.stringify(manque) + ' ' + rem.slice(0, 200));
    ok('7. PDF : le tableau du bon garde ses 5 lignes et son total', new RegExp('Total BL ' + BL + ' \\(5 lignes, 5 contrôlées\\)\\s45\\s42\\s-3').test(net(t1)), net(t1).slice(0, 200));
    ok('7. PDF d\'un BL sans explication : aucune section de remarques', !(await pdf(BL2)).includes('Remarques du pointage'));
    ok('7. Aucune erreur JavaScript, aucune fenêtre du navigateur', err.length === 0 && dialogues.length === 0, JSON.stringify({ err, dialogues }));

    /* 8 */
    if (TABLE) {
      exec('RENAME TABLE t_reception_explication TO zze2e89_panne');
      const p1 = await a('PUT', X(BL, 'D1'), { motif: 'AUTRE', commentaire: SECRET }, { 'X-Client-Ref': M + 'panne' }), p2 = await a('PUT', X(BL, 'D1'), { motif: 'AUTRE', commentaire: SECRET }), p3 = await a('DELETE', X(BL, 'D1'), undefined, { 'X-Client-Ref': M + 'panne2' });
      exec('RENAME TABLE zze2e89_panne TO t_reception_explication');
      const p4 = await a('PUT', X(BL, 'D1'), { motif: 'AUTRE', commentaire: 'après la panne' }, { 'X-Client-Ref': M + 'panne' });
      ok('8. Panne d\'écriture : jamais 200, avec ou sans clé ; la même clé réussit ensuite', [p1, p2, p3].every((r) => r.http >= 500 && !r.brut.includes(SECRET)) && p4.http === 200 && (base(BL)[0] || '').includes('|après la panne|'), [p1, p2, p3, p4].map((r) => r.http + ' ' + r.brut.slice(0, 90)));
    }
    /* Codex : la ligne disparait pendant l'ecriture. Une transaction la supprime et valide 3 s plus tard */
    const tient = C.sqlEnFond(`START TRANSACTION; DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${M}E35'; DELETE FROM t_reception_explication WHERE lg_BON_LIVRAISON_ID = '${BL3}'; SELECT SLEEP(3); COMMIT;`);
    const observe = async (cond) => { /* INNODB_TRX n est rafraichi qu apres 0,1 s sans lecture */ for (let i = 0; i < 14; i++) { await new Promise((r) => setTimeout(r, 150)); if (q('SELECT COUNT(*) FROM information_schema.INNODB_TRX WHERE ' + cond) !== '0') { return true; } } return false; };
    const supprimee = await observe("trx_query LIKE 'SELECT SLEEP(3)%'"), envoi = a('PUT', X(BL3, 'E35'), { motif: 'AUTRE', commentaire: 'ligne supprimée' });
    const arretee = await observe("trx_state = 'LOCK WAIT'"), dis = await envoi;
    await tient;
    ok('8. Ligne supprimée pendant l\'écriture : 404, aucune explication orpheline', supprimee && arretee && dis.http === 404 && dis.j.code === 'LIGNE_INCONNUE' && base(BL3).length === 0, dis.http + ' ' + dis.brut.slice(0, 200) + ' suppression vue : ' + supprimee + ', écriture arrêtée : ' + arretee + ' ' + base(BL3));
    await a('PUT', X(BL3, 'E31'), { motif: 'AUTRE', commentaire: 'BL à supprimer' });
    const nb3 = base(BL3).length, nb1 = base(BL).length, sup = await moi('DELETE', 'v1/commande/bon/' + BL3);
    ok('8. BL supprimé (avant entrée en stock) : ses explications partent avec lui, pas celles des autres', nb3 === 1 && sup.http < 300 && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL3}'`) === '0' && base(BL3).length === 0 && base(BL).length === nb1, sup.http + ' ' + sup.brut.slice(0, 100) + ' ' + base(BL3));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    if (nav) { await nav.close(); }
    droit.remettre(); retirer();
    ok('9. Bilan : base identique avant et après (BL, stock, mouvements, anomalies D13, clés)', empreinte() === avant, avant + ' => ' + empreinte());
    /* journal ecrit pendant le test ; Payara a pu le tourner (server.log_date) : ancien fichier depuis la marque, puis le nouveau */
    const tournes = fs.readdirSync(path.dirname(journal)).filter((n) => n.startsWith('server.log_')).map((n) => path.join(path.dirname(journal), n)).filter((n) => fs.statSync(n).mtimeMs >= debutTest).sort();
    const t = tournes.concat(journal).map((n, i) => fs.readFileSync(n).subarray(i === 0 ? debutJournal : 0).toString('utf8')).join('');
    ok('9. Journal du serveur : la panne provoquée y est, aucun commentaire', /t_reception_explication' doesn't exist/.test(t) && ![SECRET, 'Vu avec le livreur', 'Boîtes', 'ZZPREMIER89'].some((x) => t.includes(x)), t.length + ' octets lus');
    C.fin();
  }
})();
