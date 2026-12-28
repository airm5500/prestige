/* TICKET MONNAIE, LOT 6 : UTILISATION EN REGLEMENT D'UNE VENTE AU COMPTANT (vrai chemin de l'ecran de vente).
 *
 * Parametre d'essai : utilisation activee (remis a sa valeur ensuite) ; le compte du test recoit le droit
 * « P_TICKET_MONNAIE_UTILISER » par un role d'essai. Tickets d'essai poses en base (marque), rattaches aux clients d'essai.
 * Cas joues :
 *  A. client X (tickets T1 300 F et T2 450 F) : bandeau « Monnaie disponible : 750 » ; client Y (T3 500 F) : son seul
 *     ticket (D1) ; retour a X ; « Utiliser » : second mode « Ticket monnaie » 750, verrouille ; especes = net - 750,
 *     « TERMINER LA VENTE » : T1 et T2 soldes (dans l'ordre), deux reglements (especes et ticket).
 *  B. article a moins de 1 000 F, ticket T4 de 990 F : le ticket regle seul (montant recu 0) ; T4 garde 990 - net.
 *  C. appels directs refuses (la vente reste en cours, rien d'ecrit) : ticket d'un autre client, mode « Ticket monnaie »
 *     sans numero, ticket + carte, montant superieur au net, sans client, parametre a 0, sans le droit.
 * Rapprochement : ecran (bandeau, second mode) = reponse = ticket de vente (apercu) = base (mouvements UTILISATION,
 * vente_reglement, recette) = Z (« Ticket monnaie », especes) = balance = recapitulatif des recettes.
 * Bilan : une vente reglee par tickets ajoute exactement un mouvement UTILISATION par ticket debite, aucun mouvement de
 * caisse de ticket (types 11 et 12), aucun ticket cree ; la recette reste le net.
 * Ergonomie : bandeau et case visibles a 1 280 x 600, aucune fenetre surgissante ; delai de la cloture sous 3 s.
 * Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot6-utilisation.js
 */
const { C, L, ok, q, U, n, FOND, auJour, heure, nettoyerCaisse, ouvrirCaisse, cloturerCaisse, ajouter, lire, poster, ticketZ, val, mettreDeCote, depuis } = require('./commun');

const PARAM = 'KEY_TICKET_MONNAIE_UTILISATION_ACTIF';
const avantParam = q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
const poser = (v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + PARAM + "'");
const SUFFIXE = String(Date.now()).slice(-6);
const MARQUE = 'ZZE2E-TM6-' + SUFFIXE;
const ROLE = MARQUE + '-RU';
const X = MARQUE + '-X', Y = MARQUE + '-Y', NOM = 'ZZTMSIX' + SUFFIXE;
const NUM = 'ZT6' + SUFFIXE;
const T = { T1: [X, 300, 1], T2: [X, 450, 2], T3: [Y, 500, 3], T4: [X, 990, 4] };
const ventesDuTest = [];
const VCTR = "testextjs.app.getController('VenteCtr')";

function preparer() {
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE + "', '" + ROLE + "', '" + ROLE + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT CONCAT('" + ROLE + "', IF(str_NAME = 'P_TICKET_MONNAIE_UTILISER', '', '-2')), '" + ROLE + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege WHERE str_NAME IN ('P_TICKET_MONNAIE_UTILISER', 'P_SM_RECAP_CAISSE_RECETTE');"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE + "', '" + ROLE + "', '" + U + "', NOW(), NOW())");
  for (const [id, prenom] of [[X, NOM + 'X'], [Y, NOM + 'Y']]) {
    q("INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_ADRESSE, lg_TYPE_CLIENT_ID, str_STATUT, dt_CREATED, dt_UPDATED)"
      + " VALUES ('" + id + "', '" + id.slice(-8) + "', '" + prenom + "', '" + MARQUE + "', '0700000076', '6', 'enable', NOW(), NOW());"
      + " INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, lg_CLIENT_ID, str_STATUT, dt_CREATED) VALUES ('" + id + "-cpt', '" + id + "', 'enable', NOW())");
  }
}
/* tickets d'essai : rattaches a un client, en cours, du plus ancien (T1) au plus recent */
function poserTicket(nom) {
  const [client, mt, rang] = T[nom];
  const emp = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");
  const id = MARQUE + '-' + nom;
  q("INSERT INTO ticket_monnaie (id, numero, montant_recu, montant_du, montant_remis, montant_initial, solde, emplacement_id, createur_id, client_id, statut, created_at, updated_at)"
    + " VALUES ('" + id + "', '" + NUM + nom + "', " + (mt + 1000) + ", " + mt + ", 0, " + mt + ", " + mt + ", '" + emp + "', '" + U + "', '" + client + "', 'EN_COURS',"
    + " NOW() - INTERVAL " + (10 - rang) + " MINUTE, NOW());"
    + " INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant, solde_apres, cle_idempotence, user_id, created_at)"
    + " VALUES ('" + id + "-M', '" + id + "', 'CREATION', " + mt + ", 1, 0, " + mt + ", '" + id + "-C', '" + U + "', NOW() - INTERVAL " + (10 - rang) + " MINUTE)");
}
const etatTicket = (nom) => q("SELECT CONCAT_WS('|', solde, statut) FROM ticket_monnaie WHERE id = '" + MARQUE + '-' + nom + "'");
const utilisations = (venteId) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', t.numero, m.montant, m.sens, m.solde_avant, m.solde_apres, IF(m.resume_caisse_id IS NULL, '-', 'caisse'))"
  + " ORDER BY t.numero SEPARATOR ','), '') FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE m.type = 'UTILISATION' AND m.vente_id = '" + venteId + "'");
const nbMouvements = () => q("SELECT COUNT(*) FROM ticket_monnaie_mouvement WHERE ticket_id LIKE '" + MARQUE + "%'");
const nbMvtTicketCaisse = () => q("SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_USER_ID = '" + U + "' AND lg_TYPE_MVT_CAISSE_ID IN ('11', '12') AND dt_CREATED >= '" + C.DEBUT + "'");
const nbTicketsCrees = () => q("SELECT COUNT(*) FROM ticket_monnaie WHERE createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "' AND id NOT LIKE '" + MARQUE + "%'");
const reglements = (venteId) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(type_regelement, '=', montant) ORDER BY type_regelement), '') FROM vente_reglement WHERE vente_id = '" + venteId + "'");
const traceVente = (venteId) => q("SELECT CONCAT_WS('|', p.str_STATUT, (SELECT COUNT(*) FROM mvttransaction x WHERE x.pkey = p.lg_PREENREGISTREMENT_ID),"
  + " (SELECT CAST(IFNULL(SUM(r.int_AMOUNT), 0) AS SIGNED) FROM t_recettes r WHERE r.str_REF_FACTURE = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '" + venteId + "'");

function nettoyerTout() {
  const v = "'" + ventesDuTest.filter(Boolean).join("','") + "'";
  q("CREATE TEMPORARY TABLE e2e_tm6_t AS SELECT id FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%' OR vente_origine_id IN (" + v + ") OR (createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "');"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tm6_t);"
    + " DELETE FROM ticket_monnaie_rattachement WHERE ticket_id IN (SELECT id FROM e2e_tm6_t);"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm6_t) OR vente_id IN (" + v + ");"
    + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tm6_t);"
    + " DROP TEMPORARY TABLE e2e_tm6_t");
  q("DELETE FROM t_role_user WHERE lg_ROLE_ID = '" + ROLE + "'; DELETE FROM t_role_privelege WHERE lg_ROLE_ID = '" + ROLE + "'; DELETE FROM t_role WHERE lg_ROLE_ID = '" + ROLE + "';");
  poser(avantParam);
}
function retirerClients() {
  q("DELETE FROM t_compte_client WHERE lg_CLIENT_ID IN ('" + X + "', '" + Y + "'); DELETE FROM t_client WHERE lg_CLIENT_ID IN ('" + X + "', '" + Y + "')");
}

/* ---- ecran de vente ---- */
const venteEnCours = (p) => p.evaluate((c) => { const v = eval(c).current; return v ? v.lgPREENREGISTREMENTID : null; }, VCTR);
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));
async function nouvelleVente(p, cip) {
  await L.nouvelleVente(p);
  await ajouter(p, cip);
  const id = await venteEnCours(p);
  L.noterVente(id);
  ventesDuTest.push(id);
  return { id, net: await p.evaluate((c) => eval(c).current.intPRICE, VCTR) };
}
async function fermerMessages(p) {
  for (let i = 0; i < 4 && await L.vues.texteMessage(p); i++) { await L.vues.repondre(p, 'ok').catch(() => p.evaluate(() => Ext.MessageBox.hide())); await p.waitForTimeout(300); }
}
/* bouton « client » de la vente, recherche par le prenom d'essai, choix de la ligne du client */
async function associer(p, id) {
  await L.vues.cliquer(p, 'doventemanager #contenu #btnClientComptant');
  await p.waitForFunction(() => Ext.ComponentQuery.query('clientLambda #lambdaClientGrid').some((g) => g.isVisible(true)), null, { timeout: 20000 });
  await p.evaluate((nom) => { const g = Ext.ComponentQuery.query('clientLambda #lambdaClientGrid')[0]; const st = g.getStore();
    st.getProxy().extraParams = Ext.apply(st.getProxy().extraParams || {}, { query: nom }); st.load(); }, NOM);
  await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('clientLambda #lambdaClientGrid')[0]; return g && !g.getStore().isLoading() && g.getStore().findExact('lgCLIENTID', x) >= 0; }, id, { timeout: 20000 });
  const rep = p.waitForResponse((r) => /tickets-monnaie\/disponibles/.test(r.url()), { timeout: 20000 }).catch(() => null);
  await p.evaluate((x) => { const g = Ext.ComponentQuery.query('clientLambda #lambdaClientGrid')[0]; const i = g.getStore().findExact('lgCLIENTID', x);
    testextjs.app.getController('VenteCtr').btnAjouterClientLambda(g, i, i); }, id);
  await rep;
  await p.waitForTimeout(800);
  await fermerMessages(p);
}
const bandeau = (p) => p.evaluate(() => { const z = Ext.ComponentQuery.query('doventemanager #contenu #ticketMonnaieDispo')[0]; const c = z && z.down('#utiliserTicketMonnaie');
  const r = (x) => { const b = x.getEl().dom.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= window.innerHeight && b.right <= window.innerWidth; };
  return z ? { vue: z.isVisible(true), texte: z.down('#tmDispoSolde').getEl() ? z.down('#tmDispoSolde').getEl().dom.textContent : '', actif: !!c && !c.isDisabled(),
    coche: !!c && c.getValue(), dansEcran: z.isVisible(true) && r(z) && r(c) } : null; });
const extra = (p) => p.evaluate((c) => { const k = eval(c); const m = k.getMontantExtra();
  return { mode: k.getExtraModeReglementId(), vue: m.isVisible(), valeur: m.getValue(), libelle: m.getFieldLabel(), verrou: m.readOnly }; }, VCTR);
async function clicUtiliser(p) {
  await p.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager #contenu #utiliserTicketMonnaie')[0]; c.getEl().dom.setAttribute('data-e2e', 'utiliser-tm'); });
  await p.click('[data-e2e=utiliser-tm] input');
  await p.waitForTimeout(700);
}
async function taperRecu(p, montant) {
  for (let essai = 0; essai < 4; essai++) {
    await L.vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(montant), { delay: 40 });
    await p.waitForTimeout(400);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')) || 0);
    if (saisi === montant) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(500);
}
/* « TERMINER LA VENTE » : reponse JSON et duree requete -> reponse */
async function terminer(p) {
  let t0 = 0, t1 = 0;
  const surRequete = (r) => { if (/\/vente\/cloturer\/vno/.test(r.url())) { t0 = Date.now(); } };
  const surReponse = (r) => { if (/\/vente\/cloturer\/vno/.test(r.url())) { t1 = Date.now(); } };
  p.on('request', surRequete); p.on('response', surReponse);
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 120000 });
  await L.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const r = await rep;
  const corps = await r.json().catch(() => ({}));
  await p.waitForTimeout(1200);
  p.off('request', surRequete); p.off('response', surReponse);
  for (let i = 0; i < 5 && await L.vues.texteMessage(p); i++) { await L.vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  return { corps, ms: t1 - t0 };
}
/* corps de cloture comme l'ecran (especes + second mode), pour les appels directs */
async function corpsCloture(p, venteId, clientId, ticket, modifier) {
  const data = (await poster(p, '../api/v1/vente/net/vno', { venteId, remiseId: '', checkUg: false })).data || {};
  const net = data.montantNet;
  const c = { venteId, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '', userVendeurId: U, montantRecu: net - ticket, montantRemis: 0,
    montantPaye: net, totalRecap: data.montant, partTP: 0, typeRegleId: '1', clientId, nom: '', commentaire: '', banque: '', lieux: '', marge: data.marge || 0, data,
    reglements: [{ typeReglement: '21', montant: ticket, montantAttentu: ticket, montantVerse: ticket }, { typeReglement: '1', montant: net - ticket, montantAttentu: net - ticket, montantVerse: net - ticket }],
    ticketsMonnaie: [NUM + 'T4'] };
  Object.assign(c, modifier(net, c));
  c.montantPaye = c.montantRecu; /* comme l'ecran : paye = recu - monnaie ; sinon refus du 20/12 avant celui qu'on verifie */
  return c;
}

(async () => {
  let sess = null;
  try {
    mettreDeCote();
    preparer();
    ['T1', 'T2', 'T3'].forEach(poserTicket);
    poser('1');
    const P = L.produitSimple(76);
    const cip = L.cip(P);
    const petit = C.produit(0, 50, " AND f.int_PRICE BETWEEN 500 AND 800 AND f.int_CIP REGEXP '^[0-9]{7}$'"
      + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID) AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1'
      + ' AND COALESCE(f.is_scheduled, 0) = 0');
    const cipPetit = L.cip(petit);
    const debut = heure(-1);
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
    await ouvrirCaisse(p);

    /* ================= A : ticket + especes, deux tickets du client ================= */
    const A = await nouvelleVente(p, cip);
    await associer(p, Y);
    let bd = await bandeau(p);
    ok('A. Client Y : bandeau « Monnaie disponible : 500 », son seul ticket (D1)', bd && bd.vue && /Monnaie disponible : 500 FCFA/.test(bd.texte.replace(/[\s  ]+/g, ' '))
      && bd.texte.includes(NUM + 'T3') && !bd.texte.includes(NUM + 'T1') && bd.actif, JSON.stringify(bd));
    await associer(p, X);
    bd = await bandeau(p);
    ok('A. Client X : « Monnaie disponible : 750 » (T1 300 + T2 450), sans le ticket de Y ; case « Utiliser » active', bd && bd.vue
      && /Monnaie disponible : 750 FCFA \(2 tickets/.test(bd.texte.replace(/[\s  ]+/g, ' ')) && bd.texte.includes(NUM + 'T1') && bd.texte.includes(NUM + 'T2')
      && !bd.texte.includes(NUM + 'T3') && bd.actif, JSON.stringify(bd));
    ok('A. Ergonomie 1 280 × 600 : bandeau et case « Utiliser » entièrement visibles', bd && bd.dansEcran, JSON.stringify(bd));
    await clicUtiliser(p);
    let x = await extra(p);
    ok('A. « Utiliser » : second mode « Ticket monnaie » 750, verrouillé', x.mode === '21' && x.vue && x.valeur === 750 && x.verrou && /TICKET MONNAIE/i.test(x.libelle), JSON.stringify(x));
    await clicUtiliser(p);
    x = await extra(p);
    ok('A. Décoché : second mode retiré', !x.mode && !x.vue, JSON.stringify(x));
    await clicUtiliser(p);
    x = await extra(p);
    ok('A. Recoché : de nouveau 750 en ticket', x.mode === '21' && x.valeur === 750, JSON.stringify(x));
    const avantA = [nbMouvements(), nbMvtTicketCaisse(), nbTicketsCrees()].join('/');
    await taperRecu(p, A.net - 750);
    const tA = await terminer(p);
    const repA = tA.corps.ticketsMonnaieUtilises || [];
    ok('A. « TERMINER LA VENTE » : vente close, réponse T1 300 (reste 0) et T2 450 (reste 0)', tA.corps.success === true
      && JSON.stringify(repA) === JSON.stringify([{ numero: NUM + 'T1', montant: 300, soldeApres: 0 }, { numero: NUM + 'T2', montant: 450, soldeApres: 0 }]), JSON.stringify(tA.corps).slice(0, 400));
    ok('A. Délai de la clôture avec tickets sous 3 s', tA.ms > 0 && tA.ms < 3000, tA.ms + ' ms');
    ok('A. Aucune fenêtre surgissante', (await fenetres(p)).length === 0, JSON.stringify(await fenetres(p)));
    ok('A. Base, tickets : T1 et T2 soldés (0, SOLDE), T3 de Y intact (500, EN_COURS)', etatTicket('T1') === '0|SOLDE' && etatTicket('T2') === '0|SOLDE' && etatTicket('T3') === '500|EN_COURS',
      [etatTicket('T1'), etatTicket('T2'), etatTicket('T3')].join(' ; '));
    ok('A. Bilan : un mouvement UTILISATION par ticket (300 et 450, sens -1, session de caisse), aucun mouvement de caisse de ticket, aucun ticket créé',
      utilisations(A.id) === NUM + 'T1/300/-1/300/0/caisse,' + NUM + 'T2/450/-1/450/0/caisse'
      && [nbMouvements(), nbMvtTicketCaisse(), nbTicketsCrees()].join('/') === (Number(avantA.split('/')[0]) + 2) + '/' + avantA.split('/').slice(1).join('/'), utilisations(A.id) + ' ' + avantA);
    ok('A. Règlements : espèces ' + (A.net - 750) + ' et « Ticket monnaie » 750 ; recette = net ' + A.net, reglements(A.id) === '1=' + (A.net - 750) + ',21=750'
      && traceVente(A.id) === 'is_Closed|1|' + A.net, reglements(A.id) + ' ' + traceVente(A.id));
    const ap = await lire(p, '../api/v1/vente/ticket/vno/' + A.id + '/apercu');
    const tv = ap.tickets && ap.tickets[0] ? L.lireTicket(ap.tickets[0]) : { paires: {} };
    const lt = (k) => Object.keys(tv.paires).find((c) => c.startsWith('Ticket ' + k));
    ok('A. Ticket de vente : une ligne par ticket utilisé (numéro, reste 0, montant)', lt(NUM + 'T1') && n(tv.paires[lt(NUM + 'T1')]) === 300 && /reste 0 F/.test(lt(NUM + 'T1'))
      && lt(NUM + 'T2') && n(tv.paires[lt(NUM + 'T2')]) === 450, JSON.stringify(tv.paires));
    bd = await bandeau(p);
    ok('A. Après la vente : bandeau replié, case décochée', bd && !bd.vue && !bd.coche, JSON.stringify(bd));

    /* ================= B : le ticket regle seul ================= */
    poserTicket('T4');
    const B = await nouvelleVente(p, cipPetit);
    await associer(p, X);
    bd = await bandeau(p);
    ok('B. Client X : seul T4 (990) reste disponible', bd && bd.vue && /Monnaie disponible : 990 FCFA \(1 ticket/.test(bd.texte.replace(/[\s  ]+/g, ' ')), JSON.stringify(bd));
    await clicUtiliser(p);
    x = await extra(p);
    ok('B. Net ' + B.net + ' sous le solde : « Ticket monnaie » = net', x.mode === '21' && x.valeur === B.net, JSON.stringify(x));
    await taperRecu(p, 0);
    const tB = await terminer(p);
    ok('B. Vente réglée par le ticket seul : T4 débité de ' + B.net + ', reste ' + (990 - B.net), tB.corps.success === true && etatTicket('T4') === (990 - B.net) + '|EN_COURS'
      && utilisations(B.id) === NUM + 'T4/' + B.net + '/-1/990/' + (990 - B.net) + '/caisse', JSON.stringify(tB.corps).slice(0, 300) + ' ' + utilisations(B.id));
    ok('B. Règlement « Ticket monnaie » ' + B.net + ' seul (aucune espèce)', /^(1=0,)?21=/.test(reglements(B.id)) && reglements(B.id).endsWith('21=' + B.net)
      && traceVente(B.id) === 'is_Closed|1|' + B.net, reglements(B.id) + ' ' + traceVente(B.id));

    /* ================= C : appels directs refuses ================= */
    const D = await nouvelleVente(p, cip);
    const refus = [
      ['ticket d\'un autre client (T3 de Y)', (net, c) => ({ ticketsMonnaie: [NUM + 'T3'] }), /autre client/],
      ['mode « Ticket monnaie » sans numéro', (net, c) => ({ ticketsMonnaie: [] }), /sans numéro/],
      ['ticket + carte bancaire', (net, c) => ({ typeRegleId: '2', reglements: [c.reglements[0], { typeReglement: '2', montant: net - 100, montantAttentu: net - 100 }] }), /seulement avec des espèces/],
      ['montant supérieur au net', (net, c) => ({ montantRecu: 0, reglements: [{ typeReglement: '21', montant: net + 5, montantAttentu: net + 5 }, { typeReglement: '1', montant: 0, montantAttentu: 0 }] }), /montant utilisé/],
      ['sans client', () => ({ clientId: '' }), /client/],
      ['paramètre à 0', () => ({ inactif: true }), /pas activé/],
      ['sans le droit', () => ({ sansDroit: true }), /Droit manquant/]
    ];
    for (const [nom, modif, attendu] of refus) {
      const corps = await corpsCloture(p, D.id, X, 100, modif);
      if (corps.inactif) { poser('0'); }
      if (corps.sansDroit) { q("DELETE FROM t_role_user WHERE lg_ROLE_ID = '" + ROLE + "'"); }
      delete corps.inactif; delete corps.sansDroit;
      const avant = [nbMouvements(), nbMvtTicketCaisse(), etatTicket('T3'), etatTicket('T4')].join('/');
      const r = await poster(p, '../api/v1/vente/cloturer/vno', corps);
      poser('1');
      if (q("SELECT COUNT(*) FROM t_role_user WHERE lg_ROLE_ID = '" + ROLE + "'") === '0') {
        q("INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE + "', '" + ROLE + "', '" + U + "', NOW(), NOW())");
      }
      ok('C. Appel direct refusé : ' + nom + ' ; rien d\'écrit, vente en cours', r.success === false && attendu.test(r.msg || '')
        && [nbMouvements(), nbMvtTicketCaisse(), etatTicket('T3'), etatTicket('T4')].join('/') === avant && traceVente(D.id).startsWith('is_Process|0|'), JSON.stringify(r).slice(0, 300) + ' ' + traceVente(D.id));
    }

    /* ================= rapprochement des lecteurs ================= */
    const utilise = 750 + B.net;
    const especes = A.net - 750;
    const z = await ticketZ(p, 'ALL', debut, heure(2));
    ok('Rapprochement Z : « Ticket monnaie » ' + utilise + ' = base ; espèces ' + especes + ' (sans la part ticket)', val(z.modes, /^Ticket monnaie/i) === utilise
      && val(z.modes, /^Esp/i) === especes, JSON.stringify(z.modes));
    const bal = await lire(p, '../api/v1/balance/balancesalecash?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const md = bal.metaData || {};
    ok('Rapprochement balance : colonne « Ticket monnaie » ' + utilise + ', espèces ' + especes, n(md.montantTicketMonnaieUtilise) === utilise && n(md.montantEsp) === especes,
      JSON.stringify(md).slice(0, 400));
    const rr = await lire(p, '../api/v1/stats-recette-caisse/data?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const totRec = (rr.data || []).reduce((t, l) => t + n(l.montantTicketMonnaieUtilise), 0);
    ok('Rapprochement récapitulatif des recettes : « Ticket monnaie » ' + utilise, totRec === utilise, JSON.stringify((rr.data || [])[0] || rr).slice(0, 400));
    ok('Base : somme des mouvements UTILISATION = ' + utilise, n(q("SELECT SUM(montant) FROM ticket_monnaie_mouvement WHERE type = 'UTILISATION' AND ticket_id LIKE '" + MARQUE + "%'")) === utilise, '');
    /* la vente D, restee ouverte a l'ecran apres les refus, se termine normalement en especes */
    await taperRecu(p, D.net);
    const tD = await terminer(p);
    ok('C. Après les refus, la même vente se termine en espèces, sans ticket', tD.corps.success === true && !tD.corps.ticketsMonnaieUtilises && reglements(D.id) === '1=' + D.net,
      JSON.stringify(tD.corps).slice(0, 200) + ' ' + reglements(D.id));
    /* ecrans, par le menu : balance (champ du resume et colonne de la grille), recapitulatif (ligne de detail du jour) */
    await L.ouvrirEcran(p, 'balancesalecahs');
    await p.waitForFunction(() => { const k = testextjs.app.getController('BalanceVenteCtr'); const g = k.getBalanceGrid && k.getBalanceGrid();
      return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(800);
    const ecranBal = await p.evaluate(() => { const k = testextjs.app.getController('BalanceVenteCtr'); const g = k.getBalanceGrid();
      const v = k.getVentilationBalance(); const t = v && v.getEl() ? v.getEl().dom.innerText : '';
      const ligne = t.split('\n').find((l) => /^TOTAL/.test(l.trim())) || '';
      return { grille: g.getStore().getRange().reduce((a, r) => a + (r.get('montantTicketMonnaieUtilise') || 0), 0),
        colonne: Ext.ComponentQuery.query('balancesalecahs gridcolumn').some((x) => x.dataIndex === 'montantTicketMonnaieUtilise' && !x.hidden),
        entete: /Ticket monnaie/.test(t), total: ligne }; });
    ok('Écran de la balance : colonne « Ticket monnaie » de la grille = ' + utilise + ', et colonne du tableau de ventilation', ecranBal.grille === utilise && ecranBal.colonne && ecranBal.entete
      && ecranBal.total.split('	').map((x) => x.replace(/[  .]/g, '').trim()).includes(String(utilise)), JSON.stringify(ecranBal));
    await L.ouvrirEcran(p, 'caisserecetterecap');
    await p.waitForFunction(() => Array.from(document.querySelectorAll('.detail-ticket-monnaie-jour')).some((e) => e.offsetParent), null, { timeout: 30000 }).catch(() => {});
    const ecranRec = await p.evaluate(() => Array.from(document.querySelectorAll('.detail-ticket-monnaie-jour')).filter((e) => e.offsetParent).map((e) => e.textContent).join(' | '));
    ok('Écran des recettes : « utilisé en règlement ' + utilise + ' » sur la ligne du jour', new RegExp('utilisé en règlement ' + utilise).test(ecranRec.replace(/[\s  ]+/g, ' ').replace(/(\d)[ .](\d)/g, '$1$2')), ecranRec);
    /* especes reellement recues : A (net - 750), B (0, tout en ticket), D (net) ; la part ticket n'entre jamais en caisse */
    const especesRecues = (A.net - 750) + D.net;
    const modes = await lire(p, '../api/v1/stats-recette-caisse/modes?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const mEsp = (modes.data || []).find((x) => String(x.modeId) === '1') || {}, mTm = (modes.data || []).find((x) => String(x.modeId) === '21') || {};
    ok('Récapitulatif des modes : espèces ' + especesRecues + ', « Ticket monnaie » ' + utilise + ' (2 opérations), CA = somme des nets',
      n(mEsp.montant) === especesRecues && n(mTm.montant) === utilise && n(mTm.operations) === 2 && n(modes.chiffreAffaires) === A.net + B.net + D.net, JSON.stringify(modes).slice(0, 500));
    const lc = await lire(p, '../api/v1/caisse/listecaisse?start=0&limit=50&page=1&user=' + U + '&startDate=' + auJour() + '&endDate=' + auJour() + '&startH=' + debut + '&endH=' + heure(2));
    const lcEsp = (lc.metaData || []).find((x) => /esp/i.test(String(x.modeReglement))) || {};
    ok('Liste de caisse : espèces = espèces reçues + fond (' + (especesRecues + FOND) + '), la part ticket n\'y entre pas', n(lcEsp.amount) === especesRecues + FOND, JSON.stringify(lc.metaData));
    const billets = [Math.floor(especesRecues / 10000), Math.floor((especesRecues % 10000) / 5000), 1];
    const compte = billets[0] * 10000 + billets[1] * 5000 + billets[2] * 500;
    ok('Clôture de caisse par l\'écran (billetage ' + compte + ')', await cloturerCaisse(p, billets), '');
    const rc = await lire(p, '../api/v1/caisse/resumecaisse?dtStart=' + auJour() + '&dtEnd=' + auJour() + '&userId=' + U + '&start=0&limit=20');
    const res = (rc.data || []).find((x) => n(x.intSOLDEMATIN) === FOND) || (rc.data || [])[0] || {};
    ok('Gestion de caisse : espèces attendues à la clôture = espèces reçues ' + especesRecues + ' (sans les ' + utilise + ' réglés par ticket) ; écart = billetage - attendu',
      n(res.intSOLDESOIR) === especesRecues && n(res.billetage) === compte && n(res.ecart) === compte - especesRecues,
      JSON.stringify({ soir: res.intSOLDESOIR, billetage: res.billetage, ecart: res.ecart, lignes: res.ligneResumeCaisses, reglements: res.ligneReglements }));
    ok('Gestion de caisse = base (t_resume_caisse.int_SOLDE_SOIR)', n(q("SELECT IFNULL(GROUP_CONCAT(CAST(int_SOLDE_SOIR AS SIGNED)), '') " + depuis('t_resume_caisse', 'dt_CREATED'))) === especesRecues, '');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { nettoyerTout(); } catch (e) { ok('Nettoyage des tickets', false, e.message); }
    C.nettoyer();
    try { retirerClients(); } catch (e) { ok('Nettoyage des clients', false, e.message); }
    nettoyerCaisse();
    ok('Données du test retirées, paramètre remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID IN ('" + X + "', '" + Y + "')") === '0' && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID = '" + ROLE + "'") === '0'
      && q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + PARAM + "'") === avantParam && q("SELECT COUNT(*) " + depuis('t_resume_caisse', 'dt_CREATED')) === '0', '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
