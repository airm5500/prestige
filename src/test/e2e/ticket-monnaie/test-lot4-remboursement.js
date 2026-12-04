/* TICKET MONNAIE, LOT 4 : REMBOURSEMENT HORS VENTE (menu « Tickets monnaie », vrai chemin de l'ecran).
 *
 * Parametres d'essai : creation activee, plafond 1 000 F par ticket, 5 000 F par session, remboursement sans
 * approbation jusqu'a 500 F (remis a leur valeur ensuite). Deux tickets crees par la cloture d'une vente comptant
 * (lot 3) sur la caisse A (compte d'essai), avec des montants differents.
 * Cas joues :
 *  A. ecran, caisse A : numero saisi puis Entree, fiche (solde, mouvements) ; remboursement partiel 300 F au clavier,
 *     confirmation dans le bouton (Entree, Entree) ; Echap annule la confirmation sans rien ecrire.
 *  B. reste du ticket au-dela de 500 F : un responsable est exige dans le volet. Retour du 03/12 : code PIN seul,
 *     unique (le badge est joue au lot 8b) ; code inconnu refuse ; code du responsable : ticket SOLDE, approbateur
 *     ecrit, accord trace (refus et accord, code PIN) et relu par l'historique du ticket ; le volet disparait.
 *  C. appels directs refuses, rien d'ecrit : montant 0, negatif, decimal, superieur au solde, ticket solde, sans
 *     reference X-Client-Ref, numero inconnu ; droit manquant (403) ; caisse fermee.
 *  D. meme reference rejouee : un seul remboursement, la reponse est rendue a l'identique ; recherche par la cle.
 *  E. caisse B (autre caissier, sa caisse) rembourse un ticket cree sur A : sortie imputee a B ; Z de B = -montant,
 *     Z de A inchange ; gestion de caisse de B apres cloture = base.
 *  F. concurrence : deux postes remboursent le meme ticket en meme temps, la somme depasse le solde : un seul passe.
 * Rapprochement : ecran (fiche, message) = reponse = justificatif (apercu) = base (ticket, mouvement, t_mvt_caisse 12,
 * mvttransaction SORTIE, reglement) = Z = balance.
 * Bilan : un remboursement ecrit exactement un mouvement de ticket, un t_mvt_caisse 12 de sortie, une transaction SORTIE
 * et un reglement ; le CA ne change pas ; un refus n'ecrit rien ; l'apercu n'ecrit aucune impression.
 * Ergonomie : 1 280 x 600, clavier seul, aucune fenetre.
 * Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot4-remboursement.js
 */
const { chromium } = require('playwright-core');
const { C, L, ok, q, FOND, U, n, auJour, heure, nettoyerCaisse, ouvrirCaisse, cloturerCaisse, ajouter, lire, poster, val,
  mettreDeCote, definirPin, rendrePins, pinLibre, nettoyerAccords, codeEssai, taperCode } = require('./commun');
/* codes uniques (retour du 03/12) : aucun compte de la base ne les a */
const PIN = pinLibre(), PIN_FAUX = pinLibre();

const PARAMS = ['KEY_TICKET_MONNAIE_CREATION_ACTIF', 'KEY_TICKET_MONNAIE_PLAFOND', 'KEY_TICKET_MONNAIE_PLAFOND_SESSION',
  'KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT'];
const avantParams = PARAMS.map((k) => [k, q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'")]);
const poser = (k, v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + k + "'");
const SUFFIXE = String(Date.now()).slice(-6);
const MARQUE = 'ZZE2E-TM4-' + SUFFIXE;
const RESP = MARQUE + '-R', RESP_LOGIN = 'zze2e_tm4_r' + SUFFIXE;
const CAISSIER_B = MARQUE + '-B', B_LOGIN = 'zze2e_tm4_b' + SUFFIXE;
const LECTEUR = MARQUE + '-L', L_LOGIN = 'zze2e_tm4_l' + SUFFIXE;
const ROLE_R = MARQUE + '-RR', ROLE_L = MARQUE + '-RL', ROLE_C = MARQUE + '-RC';
const PLAFOND_REMB = 500;
const ventesDuTest = [];
const VCTR = "testextjs.app.getController('VenteCtr')";
const ECRAN = 'ticketsmonnaie';

/* comptes d'essai : copies du compte du test (meme mot de passe) ; B a les roles du compte d'essai, R le droit
   d'approuver, L seulement le droit de consulter */
function comptes() {
  /* le compte d'essai (profil administrateur) n'a pas les droits ticket monnaie : role d'essai consulter + rembourser,
     copie avec ses autres roles sur le caissier B */
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + ROLE_C + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + ROLE_C + "-', str_NAME), 40), '" + ROLE_C + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege"
    + " WHERE str_NAME IN ('P_TICKET_MONNAIE_CONSULTER', 'P_TICKET_MONNAIE_REMBOURSER');"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + U + "', NOW(), NOW())");
  for (const [id, login] of [[RESP, RESP_LOGIN], [CAISSIER_B, B_LOGIN], [LECTEUR, L_LOGIN]]) {
    q("CREATE TEMPORARY TABLE e2e_tm4_u AS SELECT * FROM t_user WHERE lg_USER_ID = '" + U + "';"
      + " UPDATE e2e_tm4_u SET lg_USER_ID = '" + id + "', str_LOGIN = '" + login + "', str_LAST_NAME = '" + MARQUE + "';"
      + " INSERT INTO t_user SELECT * FROM e2e_tm4_u; DROP TEMPORARY TABLE e2e_tm4_u");
  }
  q("INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + MARQUE + "-', lg_ROLE_ID), 40), lg_ROLE_ID, '" + CAISSIER_B + "', NOW(), NOW()"
    + " FROM t_role_user WHERE lg_USER_ID = '" + U + "'");
  for (const [role, priv, user] of [[ROLE_R, 'P_TICKET_MONNAIE_APPROUVER', RESP], [ROLE_L, 'P_TICKET_MONNAIE_CONSULTER', LECTEUR]]) {
    q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + role + "', '" + role + "', '" + role + "', 'CUSTOMER', 'enable', NOW(), NOW());"
      + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '" + role + "', '" + role + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege WHERE str_NAME = '" + priv + "';"
      + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + role + "', '" + role + "', '" + user + "', NOW(), NOW())");
  }
  definirPin(RESP, PIN);
}

/* session d'un autre compte (meme mot de passe que le compte d'essai) */
async function connecterComme(login, sansMenu) {
  const b = await C.ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', login); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 40000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  if (!sansMenu) { await navigationPrete(p); }
  await intercepterImpression(p);
  return { b, p, erreurs };
}
const navigationPrete = (p) => p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
  return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });

/* le poste d'essai a une imprimante de tickets reelle par defaut : l'impression du justificatif est interceptee (le
   contenu est controle par l'apercu, construit par le meme code) ; on compte les demandes de l'ecran */
const impressions = [];
async function intercepterImpression(p) {
  await p.route('**/api/v1/tickets-monnaie/remboursements/*/impression', (r) => { impressions.push(r.request().url().split('/').slice(-2)[0]);
    r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); });
}

/* ---- creation des tickets (lot 3) : vente par l'ecran, cloture comme l'ecran avec la monnaie remise ---- */
const venteEnCours = (p) => p.evaluate((c) => { const v = eval(c).current; return v ? v.lgPREENREGISTREMENTID : null; }, VCTR);
async function venteAvecTicket(p, cip, ticketVoulu) {
  await L.nouvelleVente(p);
  await ajouter(p, cip);
  const id = await venteEnCours(p);
  L.noterVente(id);
  ventesDuTest.push(id);
  const data = (await poster(p, '../api/v1/vente/net/vno', { venteId: id, remiseId: '', checkUg: false })).data || {};
  const net = data.montantNet;
  const recu = Math.ceil((net + ticketVoulu + 1) / 1000) * 1000 + 1000;
  const due = recu - net, remis = due - ticketVoulu;
  const corps = { venteId: id, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '', userVendeurId: U, montantRecu: recu,
    montantRemis: remis, montantPaye: net, totalRecap: data.montant, partTP: 0, typeRegleId: '1', clientId: '', nom: '', commentaire: '',
    banque: '', lieux: '', marge: data.marge || 0, data, reglements: [{ typeReglement: '1', montant: net, montantAttentu: net }], monnaieRemiseEffective: remis };
  const r = await poster(p, '../api/v1/vente/cloturer/vno', corps);
  if (!r.success || !r.ticketMonnaie) { throw new Error('Ticket non créé : ' + JSON.stringify(r).slice(0, 300)); }
  await p.evaluate((c) => { try { eval(c).resetAll(); } catch (e) { /* ecran deja remis */ } }, VCTR);
  return { venteId: id, numero: r.ticketMonnaie.numero, montant: r.ticketMonnaie.montant };
}

/* ---- ecran Tickets monnaie ---- */
const cmp = (p, itemId) => p.evaluate(([e, i]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; const x = v && v.down('#' + i);
  return x ? { visible: x.isVisible(true), valeur: x.getValue ? x.getValue() : null, texte: x.getEl() ? x.getEl().dom.innerText : '', id: x.inputEl ? x.inputEl.id : null,
    bouton: x.getText ? x.getText() : null } : null; }, [ECRAN, itemId]);
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));
async function ouvrir(p) {
  await L.ouvrirEcran(p, ECRAN);
  await L.visible(p, ECRAN + ' #tmNumero');
  await p.waitForTimeout(400);
}
async function taper(p, itemId, texte) {
  const c = await cmp(p, itemId);
  await p.click('#' + c.id);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(texte), { delay: 25 });
  await p.waitForTimeout(250);
}
async function chercher(p, numero) {
  const rep = p.waitForResponse((x) => /\/tickets-monnaie\/[^/]+$/.test(x.url()) && x.request().method() === 'GET', { timeout: 30000 });
  await taper(p, 'tmNumero', numero);
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(500);
}
/* Entree dans le montant : premier appui = question dans le bouton, second = remboursement ; rend la reponse */
async function rembourserClavier(p, champ) {
  /* plan du 04/12 : le code du ticket (champ masque), puis retour au champ ou l'on validait */
  if (await taperCode(p)) { await p.click('#' + (await cmp(p, champ || 'tmMontant')).id); }
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  const question = (await cmp(p, 'tmValider')).bouton;
  const rep = p.waitForResponse((x) => /\/remboursements$/.test(x.url()), { timeout: 60000 });
  if (champ) { await p.click('#' + (await cmp(p, champ)).id); }
  const t0 = Date.now();
  await p.keyboard.press('Enter');
  const r = await rep;
  const ms = Date.now() - t0;
  const corps = await r.json().catch(() => ({}));
  await p.waitForTimeout(1500);
  return { question, corps, ms };
}
const sansEspaces = (t) => String(t || '').replace(/[\s  ]/g, ' ').replace(/(\d) (\d)/g, '$1$2');

/* appel direct, avec ou sans reference */
const rembourserApi = (p, numero, corps, cle) => p.evaluate(async ([nu, c, k]) => {
  /* plan du 04/12 : le code du ticket accompagne la demande (c.code) */
  const h = { 'Content-Type': 'application/json' }; if (k) { h['X-Client-Ref'] = k; }
  const r = await fetch('../api/v1/tickets-monnaie/' + encodeURIComponent(nu) + '/remboursements', { method: 'POST', headers: h, body: JSON.stringify(c) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { brut: t.slice(0, 200) }; } j.http = r.status; return j; }, [numero, Object.assign({ code: codeEssai(numero) }, corps), cle]);

/* ---- base ---- */
const ticketBase = (numero) => q("SELECT IFNULL(MAX(CONCAT_WS('|', statut, solde, montant_initial, version)), '') FROM ticket_monnaie WHERE numero = '" + numero + "'");
const remboursements = (numero) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', m.montant, m.sens, m.solde_avant, m.solde_apres, m.user_id, IFNULL(m.approbateur_id, '-'), IF(m.resume_caisse_id IS NULL, '-', 'caisse'))"
  + " ORDER BY m.created_at SEPARATOR ','), '') FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE t.numero = '" + numero + "' AND m.type = 'REMBOURSEMENT'");
const sorties = (numero) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', c.lg_TYPE_MVT_CAISSE_ID, CAST(c.int_AMOUNT AS SIGNED), c.lg_USER_ID = m.user_id, x.typeMvtCaisseId, x.typeTransaction, CAST(x.montant AS SIGNED),"
  + " (SELECT COUNT(*) FROM t_reglement r WHERE r.str_REF_RESSOURCE = c.lg_MVT_CAISSE_ID)) ORDER BY c.dt_CREATED SEPARATOR ','), '')"
  + " FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id JOIN t_mvt_caisse c ON c.lg_MVT_CAISSE_ID = m.mvt_caisse_id"
  + " JOIN mvttransaction x ON x.pkey = c.lg_MVT_CAISSE_ID WHERE t.numero = '" + numero + "' AND m.type = 'REMBOURSEMENT'");
/* trace complete : mouvements de tickets, sorties 12 et transactions, a comparer avant / apres un refus */
const empreinte = () => q("SELECT CONCAT_WS('/', (SELECT COUNT(*) FROM ticket_monnaie_mouvement), (SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_TYPE_MVT_CAISSE_ID = '12'),"
  + " (SELECT COUNT(*) FROM mvttransaction), (SELECT COUNT(*) FROM t_reglement), (SELECT IFNULL(SUM(solde), 0) FROM ticket_monnaie), (SELECT COUNT(*) FROM ticket_monnaie_impression))");
const SORTIE = '4'; /* TypeTransaction.SORTIE en ordinal */

async function ticketZDe(p, userId, debut, fin) {
  const j = await poster(p, '../api/v1/caisse/fetch-tickez', { dtStart: auJour(), dtEnd: auJour(), hrStart: debut, hrEnd: fin, userId, description: 'ALL' });
  const d = ((j.data && j.data.datas) || []).filter((x) => !userId || JSON.stringify(x).includes(userId) || true);
  const o = {}; ((d[0] && d[0].modePaymentAmounts) || []).forEach((x) => { o[x.modeLibelle] = n(x.montant); });
  return o;
}

function nettoyerTout() {
  nettoyerAccords(ventesDuTest, [RESP]);
  rendrePins();
  const v = "'" + ventesDuTest.filter(Boolean).join("','") + "'";
  q("CREATE TEMPORARY TABLE e2e_tm4_t AS SELECT id FROM ticket_monnaie WHERE vente_origine_id IN (" + v + ") OR (createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "');"
    + " CREATE TEMPORARY TABLE e2e_tm4_m AS SELECT mvt_caisse_id id FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm4_t) AND mvt_caisse_id IS NOT NULL;"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tm4_m);"
    + " DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tm4_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tm4_m);"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tm4_t);"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm4_t);"
    + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tm4_t);"
    + " DROP TEMPORARY TABLE e2e_tm4_t; DROP TEMPORARY TABLE e2e_tm4_m");
  /* caisse et traces du caissier B (compte d'essai cree par le test) */
  const B = "'" + CAISSIER_B + "'";
  q("CREATE TEMPORARY TABLE e2e_tm4_r AS SELECT ld_CAISSE_ID id FROM t_resume_caisse WHERE lg_USER_ID = " + B + ";"
    + " DELETE FROM t_billetage_details WHERE lg_BILLETAGE_ID IN (SELECT lg_BILLETAGE_ID FROM t_billetage WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_tm4_r));"
    + " DELETE FROM t_billetage WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_tm4_r);"
    + " DELETE FROM ligne_resume_caisse WHERE resume_caisse_id IN (SELECT id FROM e2e_tm4_r);"
    + " DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_tm4_r);"
    + " DROP TEMPORARY TABLE e2e_tm4_r;"
    + " DELETE FROM mvttransaction WHERE lg_USER_ID = " + B + "; DELETE FROM t_mvt_caisse WHERE lg_USER_ID = " + B + ";"
    + " DELETE FROM t_coffre_caisse WHERE lg_USER_ID = " + B + "; DELETE FROM t_caisse WHERE lg_USER_ID = " + B + ";"
    + " DELETE FROM t_role_user WHERE lg_USER_ID IN ('" + RESP + "', " + B + ", '" + LECTEUR + "');"
    + " DELETE FROM t_role_user WHERE lg_ROLE_ID IN ('" + ROLE_R + "', '" + ROLE_L + "', '" + ROLE_C + "');"
    + " DELETE FROM t_role_privelege WHERE lg_ROLE_ID IN ('" + ROLE_R + "', '" + ROLE_L + "', '" + ROLE_C + "'); DELETE FROM t_role WHERE lg_ROLE_ID IN ('" + ROLE_R + "', '" + ROLE_L + "', '" + ROLE_C + "')");
  /* toute autre table qui garde une trace des comptes d'essai (journaux de connexion, notifications) */
  const cols = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(TABLE_NAME, '.', COLUMN_NAME) SEPARATOR ' '), '') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()"
    + " AND COLUMN_NAME IN ('lg_USER_ID', 'user_id', 'utilisateur_id', 'str_CREATED_BY') AND TABLE_NAME NOT IN ('t_user') AND DATA_TYPE = 'varchar'").split(' ').filter(Boolean);
  const restes = [];
  for (const tc of cols) {
    const [t, c] = tc.split('.');
    const nb = q("SELECT COUNT(*) FROM `" + t + "` WHERE `" + c + "` IN ('" + RESP + "', " + B + ", '" + LECTEUR + "')");
    if (nb !== '0') { q("DELETE FROM `" + t + "` WHERE `" + c + "` IN ('" + RESP + "', " + B + ", '" + LECTEUR + "')"); restes.push(t + ':' + nb); }
  }
  q("DELETE FROM t_user WHERE lg_USER_ID IN ('" + RESP + "', " + B + ", '" + LECTEUR + "')");
  avantParams.forEach(([k, val0]) => poser(k, val0));
  return restes;
}

(async () => {
  let sess = null, sessB = null, sessL = null;
  let restes = [];
  try {
    mettreDeCote();
    poser(PARAMS[0], '1'); poser(PARAMS[1], '1000'); poser(PARAMS[2], '5000'); poser(PARAMS[3], String(PLAFOND_REMB));
    comptes();
    const P = L.produitSimple(76);
    const cip = L.cip(P);
    const debut = heure(-1);
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await navigationPrete(p);
    await intercepterImpression(p);
    await ouvrirCaisse(p);
    const T1 = await venteAvecTicket(p, cip, 950);
    const T2 = await venteAvecTicket(p, cip, 775);
    ok('Préparation : deux tickets créés sur la caisse A (' + T1.montant + ' et ' + T2.montant + ' F)', T1.montant === 950 && T2.montant === 775, JSON.stringify([T1, T2]));
    const balAvant = await lire(p, '../api/v1/balance/balancesalecash?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const zA0 = await ticketZDe(p, U, debut, heure(2));

    /* ================= A : remboursement partiel 300 F, clavier seul ================= */
    await ouvrir(p);
    await chercher(p, T1.numero.toLowerCase());
    const fiche = await cmp(p, 'tmFiche');
    ok('A. Numéro saisi (même en minuscules) puis Entrée : fiche du ticket, état « En cours », initial et solde ' + T1.montant + ', mouvement « Création »',
      fiche.texte.includes(T1.numero) && /En cours/.test(fiche.texte) && sansEspaces(fiche.texte).includes(T1.montant + ' F') && /Création/.test(fiche.texte), fiche.texte);
    const montantDefaut = await cmp(p, 'tmMontant');
    ok('A. Le montant proposé est le solde (' + T1.montant + '), curseur dans le montant ; responsable demandé au-delà de ' + PLAFOND_REMB + ' F',
      n(montantDefaut.valeur) === T1.montant && await p.evaluate((i) => document.activeElement && document.activeElement.id === i, montantDefaut.id) && (await cmp(p, 'tmApprobation')).visible, JSON.stringify(montantDefaut));
    await taper(p, 'tmMontant', 300);
    ok('A. Sous le plafond : pas de responsable, bouton « Rembourser 300 F »', !(await cmp(p, 'tmApprobation')).visible && sansEspaces((await cmp(p, 'tmValider')).bouton) === 'Rembourser 300 F', (await cmp(p, 'tmValider')).bouton);
    /* Echap : la question du bouton est retiree, rien n'est ecrit */
    await taperCode(p);
    await p.click('#' + (await cmp(p, 'tmMontant')).id);
    const e0 = empreinte();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    const q1 = sansEspaces((await cmp(p, 'tmValider')).bouton);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    ok('A. Premier Entrée : « Confirmer le remboursement de 300 F ? » dans le bouton ; Échap la retire, rien d\'écrit',
      q1 === 'Confirmer le remboursement de 300 F ?' && sansEspaces((await cmp(p, 'tmValider')).bouton) === 'Rembourser 300 F' && empreinte() === e0, q1);
    const visibles = await p.evaluate((e) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
      return ['tmNumero', 'tmMontant', 'tmValider', 'tmFiche'].map((i) => { const b = v.down('#' + i).getEl().dom.getBoundingClientRect(); return [i, b.height > 0 && b.top >= 0 && b.bottom <= window.innerHeight && b.right <= window.innerWidth]; }); }, ECRAN);
    ok('A. Ergonomie 1 280 × 600 : numéro, fiche, montant et bouton entièrement visibles', visibles.every((x) => x[1]), JSON.stringify(visibles));
    await p.click('#' + (await cmp(p, 'tmMontant')).id);
    const rA = await rembourserClavier(p);
    const msA = rA.ms;
    ok('A. Entrée, Entrée : remboursé 300, solde ' + T1.montant + ' → ' + (T1.montant - 300) + ', sans approbation', rA.corps.success === true && rA.corps.montant === 300
      && rA.corps.soldeAvant === T1.montant && rA.corps.soldeApres === T1.montant - 300 && rA.corps.approuve === false && rA.corps.rejoue === false, JSON.stringify(rA.corps));
    ok('A. Délai du remboursement sous 3 s', msA < 3000, msA + ' ms');
    const msgA = sansEspaces((await cmp(p, 'tmMessage')).texte);
    const ficheA = sansEspaces((await cmp(p, 'tmFiche')).texte);
    ok('A. Écran = réponse : message « Remboursé 300 F … Nouveau solde : ' + (T1.montant - 300) + ' F », fiche relue (solde et mouvement « Remboursement »)',
      msgA.includes('Remboursé 300 F') && msgA.includes('Nouveau solde : ' + (T1.montant - 300) + ' F') && ficheA.includes('Solde : ' + (T1.montant - 300) + ' F') && /Remboursement/.test(ficheA), msgA + ' || ' + ficheA);
    ok('A. Le justificatif est demandé une fois, aussitôt, pour ce remboursement ; « Réimprimer » proposé, aucune fenêtre', impressions.length === 1 && impressions[0] === rA.corps.mouvementId
      && (await cmp(p, 'tmReimprimer')).visible && (await fenetres(p)).length === 0, JSON.stringify(impressions) + ' ' + JSON.stringify(await fenetres(p)));
    await L.vues.cliquer(p, ECRAN + ' #tmReimprimer');
    await p.waitForTimeout(800);
    ok('A. « Réimprimer » redemande le justificatif du même remboursement, sans rien rembourser', impressions.length === 2 && impressions[1] === rA.corps.mouvementId
      && remboursements(T1.numero).split(',').length === 1, JSON.stringify(impressions));
    ok('A. Base, ticket : EN_COURS, solde ' + (T1.montant - 300) + ', version +1', ticketBase(T1.numero) === 'EN_COURS|' + (T1.montant - 300) + '|' + T1.montant + '|1', ticketBase(T1.numero));
    ok('A. Bilan : un mouvement REMBOURSEMENT 300 (sens -1, ' + T1.montant + ' → ' + (T1.montant - 300) + ', opérateur, session) ; un t_mvt_caisse 12 de -300 avec sa transaction SORTIE et son règlement',
      remboursements(T1.numero) === '300/-1/' + T1.montant + '/' + (T1.montant - 300) + '/' + U + '/-/caisse' && sorties(T1.numero) === '12/-300/1/12/' + SORTIE + '/-300/1',
      remboursements(T1.numero) + ' ; ' + sorties(T1.numero));
    const impAvant = q("SELECT COUNT(*) FROM ticket_monnaie_impression");
    const tAp = Date.now();
    const ap = await lire(p, '../api/v1/tickets-monnaie/remboursements/' + rA.corps.mouvementId + '/apercu');
    const msAp = Date.now() - tAp;
    ok("A. Délai du justificatif (construction complète, identique à l'impression) sous 2 s", msAp < 2000, msAp + ' ms');
    const just = ap.tickets && ap.tickets[0] ? L.lireTicket(ap.tickets[0]) : { paires: {} };
    const titre = ap.tickets && ap.tickets[0] ? ap.tickets[0].blocs.filter((b) => b.id === 'TITRE').map((b) => b.elements.map((e) => e.a).join(' ')).join(' ') : '';
    ok('A. Justificatif = réponse = base : n° ' + T1.numero + ', initial du ticket ' + T1.montant + ', solde avant ' + T1.montant + ', remboursé 300, nouveau solde ' + (T1.montant - 300) + ', espèces ; titre « Remboursement ticket monnaie »',
      String(Object.values(just.paires).join('|')).includes(T1.numero) && n(val(just.paires, /^Initial du ticket/)) === T1.montant && n(val(just.paires, /^Solde avant/)) === T1.montant
      && n(val(just.paires, /^Rembours/)) === 300 && n(val(just.paires, /^Nouveau solde/)) === T1.montant - 300 && /Esp/.test(val(just.paires, /^Mode/) || '') && /^Remboursement ticket monnaie$/i.test(titre.trim()),
      JSON.stringify(just.paires) + ' ' + titre);
    ok('A. L\'aperçu n\'écrit aucune impression', q("SELECT COUNT(*) FROM ticket_monnaie_impression") === impAvant, '');

    /* ================= B : le reste, au-dela du plafond : responsable dans le volet ================= */
    const resteB = T1.montant - 300;
    ok('B. Montant proposé ' + resteB + ' (le nouveau solde) : le volet demande un responsable', n((await cmp(p, 'tmMontant')).valeur) === resteB && (await cmp(p, 'tmApprobation')).visible, '');
    await taperCode(p);
    const e1 = empreinte();
    await p.click('#' + (await cmp(p, 'tmMontant')).id);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(400);
    ok('B. Entrée sans responsable : message dans l\'écran, curseur sur le badge, rien d\'écrit', /responsable/.test((await cmp(p, 'tmMessage')).texte)
      && await p.evaluate(async (i) => document.activeElement && document.activeElement.id === i, (await cmp(p, 'tmApprobBadge')).id) && empreinte() === e1, (await cmp(p, 'tmMessage')).texte);
    await taper(p, 'tmApprobPin', PIN_FAUX);
    const rB1 = await rembourserClavier(p, 'tmApprobPin');
    ok('B. Code PIN que personne n\'a : refusé, message dans l\'écran, badge et code vidés, rien d\'écrit sauf la trace du refus', rB1.corps.success === false && rB1.corps.approbationRequise === true
      && /Accord refusé : code PIN incorrect/.test((await cmp(p, 'tmMessage')).texte) && !(await cmp(p, 'tmApprobBadge')).valeur && !(await cmp(p, 'tmApprobPin')).valeur
      && empreinte() === e1, JSON.stringify(rB1.corps));
    await taper(p, 'tmApprobBadge', PIN);
    const rB2 = await rembourserClavier(p, 'tmApprobBadge');
    ok('B. Bon responsable : remboursé ' + resteB + ', solde 0, ticket SOLDE, approbateur écrit', rB2.corps.success === true && rB2.corps.soldeApres === 0 && rB2.corps.statut === 'SOLDE' && rB2.corps.approuve === true
      && ticketBase(T1.numero) === 'SOLDE|0|' + T1.montant + '|2' && remboursements(T1.numero).split(',')[1] === resteB + '/-1/' + resteB + '/0/' + U + '/' + RESP + '/caisse', JSON.stringify(rB2.corps) + ' ' + remboursements(T1.numero));
    const accB = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS(':', resultat, IFNULL(motif, ''), moyen, IFNULL(approbateur_id, ''), montant, operation, ticket_numero, operateur_id = '" + U + "')"
      + " ORDER BY created_at SEPARATOR ' '), '') FROM ticket_monnaie_accord WHERE ticket_numero = '" + T1.numero + "'");
    ok('B. Trace : refus PIN_INCONNU (sans responsable) puis accord, code PIN, remboursement ' + resteB + ' du ticket ' + T1.numero,
      accB === 'REFUSE:PIN_INCONNU:PIN::' + resteB + ':REMBOURSEMENT:' + T1.numero + ':1 ACCEPTE::PIN:' + RESP + ':' + resteB + ':REMBOURSEMENT:' + T1.numero + ':1', accB);
    const histo = (((await lire(p, '../api/v1/tickets-monnaie/' + T1.numero)).data || {}).historique || []).filter((h) => /^Accord/.test(h.action));
    ok('B. Historique du ticket = trace : « Accord refusé » (code PIN inconnu, sans responsable) puis « Accord accepté » par le responsable, Remboursement ' + resteB + ' F, code PIN',
      histo.length === 2 && histo[0].action === 'Accord refusé' && histo[0].motif === 'Code PIN inconnu' && histo[0].par === '—' && histo[1].action === 'Accord accepté'
      && histo[1].par.includes('ZZE2E-TM4') && histo.every((h) => h.detail === 'Remboursement ' + resteB + ' F, code PIN'), JSON.stringify(histo));
    ok('B. Ticket soldé : le volet de remboursement disparaît, la fiche dit « Soldé »', !(await cmp(p, 'tmRembourser')).visible && /Soldé/.test((await cmp(p, 'tmFiche')).texte), (await cmp(p, 'tmFiche')).texte);
    ok('Cohérence : somme des remboursements = initial, jamais au-delà ; sorties de caisse = -initial', sorties(T1.numero).split(',').reduce((s, x) => s + n(x.split('/')[1]), 0) === -T1.montant, sorties(T1.numero));

    /* ================= C : appels directs refuses, rien d'ecrit ================= */
    for (const [nom, numero, corps, cle, attendu] of [
      ['montant 0', T2.numero, { montant: 0 }, 'c0' + SUFFIXE, /entier strictement positif/],
      ['montant négatif', T2.numero, { montant: -50 }, 'c1' + SUFFIXE, /entier strictement positif/],
      ['montant décimal', T2.numero, { montant: 12.5 }, 'c2' + SUFFIXE, /entier strictement positif/],
      ['montant supérieur au solde', T2.numero, { montant: T2.montant + 1 }, 'c3' + SUFFIXE, /dépasse le solde/],
      ['ticket soldé', T1.numero, { montant: 10 }, 'c4' + SUFFIXE, /soldé/],
      ['sans référence X-Client-Ref', T2.numero, { montant: 10 }, null, /X-Client-Ref/],
      ['numéro inconnu', 'TM000000' + SUFFIXE.slice(0, 4), { montant: 10 }, 'c5' + SUFFIXE, /introuvable/],
      ['au-delà du plafond sans responsable', T2.numero, { montant: PLAFOND_REMB + 1 }, 'c6' + SUFFIXE, /responsable/]]) {
      const avant = empreinte();
      const r = await rembourserApi(p, numero, corps, cle);
      ok('C. Appel direct refusé : ' + nom + ' ; rien d\'écrit', r.success === false && attendu.test(r.msg || '') && empreinte() === avant, JSON.stringify(r));
    }
    sessL = await connecterComme(L_LOGIN, true);
    const avantL = empreinte();
    const rL = await rembourserApi(sessL.p, T2.numero, { montant: 10 }, 'l' + SUFFIXE);
    const cL = await lire(sessL.p, '../api/v1/tickets-monnaie/' + T2.numero);
    ok('C. Droit « consulter » seul : la fiche se lit, le remboursement est interdit (403, droit nommé), rien d\'écrit', rL.http === 403 && /rembourser/.test(rL.msg || '')
      && cL.success === true && cL.peutRembourser === false && empreinte() === avantL, JSON.stringify(rL) + ' ' + JSON.stringify({ s: cL.success, peut: cL.peutRembourser }));
    await sessL.b.close(); sessL = null;

    /* ================= D : meme reference rejouee ================= */
    const cleD = 'd-' + SUFFIXE;
    const avantD = empreinte();
    const d1 = await rembourserApi(p, T2.numero, { montant: 125 }, cleD);
    const d2 = await rembourserApi(p, T2.numero, { montant: 125 }, cleD);
    const d3 = await lire(p, '../api/v1/tickets-monnaie/remboursements/cle/' + cleD);
    ok('D. Même référence envoyée deux fois : un seul remboursement de 125, la seconde réponse rend le même mouvement (rejoue)', d1.success === true && d2.success === true && d2.rejoue === true
      && d1.mouvementId === d2.mouvementId && d2.soldeApres === T2.montant - 125 && remboursements(T2.numero).split(',').length === 1, JSON.stringify([d1, d2]));
    ok('D. Recherche du résultat par la clé : même mouvement, même solde', d3.success === true && d3.mouvementId === d1.mouvementId && d3.soldeApres === T2.montant - 125, JSON.stringify(d3));
    ok('D. Bilan : exactement un mouvement de ticket, une sortie 12, une transaction et un règlement de plus',
      empreinte().split('/').slice(0, 4).map(Number).join('/') === avantD.split('/').slice(0, 4).map((x, i) => Number(x) + 1).join('/'), avantD + ' → ' + empreinte());

    /* ================= E : caisse B, ticket de la caisse A ================= */
    sessB = await connecterComme(B_LOGIN);
    const pB = sessB.p;
    await ouvrir(pB);
    await chercher(pB, T2.numero);
    await taper(pB, 'tmMontant', 200);
    const avantB = empreinte();
    const rEf = await rembourserClavier(pB);
    ok('E. Caisse fermée : remboursement refusé dans l\'écran, rien d\'écrit', rEf.corps.success === false && /caisse doit être ouverte/.test((await cmp(pB, 'tmMessage')).texte) && empreinte() === avantB,
      JSON.stringify(rEf.corps));
    await ouvrirCaisse(pB);
    await ouvrir(pB);
    await chercher(pB, T2.numero);
    await taper(pB, 'tmMontant', 200);
    const rE = await rembourserClavier(pB);
    const soldeE = T2.montant - 125 - 200;
    ok('E. Caisse B rembourse 200 sur le ticket de A : solde ' + soldeE + ', sortie imputée à B et à sa session', rE.corps.success === true && rE.corps.soldeApres === soldeE
      && remboursements(T2.numero).split(',')[1] === '200/-1/' + (T2.montant - 125) + '/' + soldeE + '/' + CAISSIER_B + '/-/caisse'
      && q("SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_USER_ID = '" + CAISSIER_B + "' AND lg_TYPE_MVT_CAISSE_ID = '12' AND CAST(int_AMOUNT AS SIGNED) = -200") === '1'
      && q("SELECT COUNT(*) FROM ticket_monnaie_mouvement m JOIN t_resume_caisse r ON r.ld_CAISSE_ID = m.resume_caisse_id WHERE m.mvt_caisse_id = '" + rE.corps.mvtCaisseId + "' AND r.lg_USER_ID = '" + CAISSIER_B + "'") === '1',
      JSON.stringify(rE.corps) + ' ' + remboursements(T2.numero));
    const fin = heure(2);
    const zB = await ticketZDe(pB, CAISSIER_B, debut, fin);
    const zA = await ticketZDe(p, U, debut, fin);
    ok('E. Z de la caisse B : « Ticket monnaie remboursé » -200 ; Z de la caisse A : -' + (T1.montant + 125) + ' (ses propres remboursements), les 200 de B n\'y sont pas',
      val(zB, /^Ticket monnaie rembours/i) === -200 && val(zA, /^Ticket monnaie rembours/i) === -(T1.montant + 125) && val(zA, /^Monnaie conserv/i) === val(zA0, /^Monnaie conserv/i),
      JSON.stringify({ zB, zA, zA0 }));
    const bal = await lire(p, '../api/v1/balance/balancesalecash?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const mdAv = balAvant.metaData || {}, md = bal.metaData || {};
    ok('E. Balance : remboursé = -(' + T1.montant + ' + 125 + 200) en plus ; CA et espèces des ventes inchangés',
      n(md.montantTicketMonnaieRembourse) - n(mdAv.montantTicketMonnaieRembourse) === -(T1.montant + 125 + 200) && n(md.montantTTC) === n(mdAv.montantTTC) && n(md.montantEsp) === n(mdAv.montantEsp),
      JSON.stringify({ avant: [mdAv.montantTicketMonnaieRembourse, mdAv.montantTTC, mdAv.montantEsp], apres: [md.montantTicketMonnaieRembourse, md.montantTTC, md.montantEsp] }));

    /* ================= F : deux postes en meme temps, la somme depasse le solde ================= */
    const avantF = empreinte();
    const [f1, f2] = await Promise.all([rembourserApi(p, T2.numero, { montant: soldeE - 50 }, 'f1-' + SUFFIXE), rembourserApi(pB, T2.numero, { montant: soldeE - 60 }, 'f2-' + SUFFIXE)]);
    const passes = [f1, f2].filter((x) => x.success === true);
    ok('F. Deux remboursements simultanés (' + (soldeE - 50) + ' et ' + (soldeE - 60) + ' sur un solde de ' + soldeE + ') : un seul passe, l\'autre est refusé (solde)',
      passes.length === 1 && [f1, f2].some((x) => x.success === false && /dépasse le solde/.test(x.msg || ''))
      && n(ticketBase(T2.numero).split('|')[1]) === soldeE - passes[0].montant && empreinte().split('/')[0] === String(Number(avantF.split('/')[0]) + 1), JSON.stringify([f1, f2]) + ' ' + ticketBase(T2.numero));

    /* ---- cloture de B : gestion de caisse = base ---- */
    const clotB = await cloturerCaisse(pB, [0, 0, 0]);
    const montantB = -(200 + (passes[0] && f2.success ? passes[0].montant : 0));
    const soirB = q("SELECT IFNULL(GROUP_CONCAT(CAST(int_SOLDE_SOIR AS SIGNED)), '') FROM t_resume_caisse WHERE lg_USER_ID = '" + CAISSIER_B + "'");
    const rcB = await lire(pB, '../api/v1/caisse/resumecaisse?dtStart=' + auJour() + '&dtEnd=' + auJour() + '&userId=' + CAISSIER_B + '&start=0&limit=20');
    const resB = (rcB.data || [])[0] || {};
    ok('E. Clôture de B : gestion de caisse = base, espèces attendues ' + montantB + ' (remboursements de B seulement)', clotB && n(resB.intSOLDESOIR) === montantB && n(soirB) === montantB,
      JSON.stringify({ clotB, soir: resB.intSOLDESOIR, base: soirB }));
    ok('Aucune fenêtre surgissante sur l\'écran Tickets monnaie', (await fenetres(p)).length === 0, JSON.stringify(await fenetres(p)));
    ok('Aucune erreur JavaScript', sess.erreurs.length + sessB.erreurs.length === 0, sess.erreurs.concat(sessB.erreurs).join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    for (const s of [sess, sessB, sessL]) { if (s) { await s.b.close().catch(() => {}); } }
    try { restes = nettoyerTout(); } catch (e) { ok('Nettoyage', false, e.message); }
    C.nettoyer();
    nettoyerCaisse();
    ok('Données du test retirées, paramètres remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE created_at >= '" + C.DEBUT + "'") === '0'
      && q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID LIKE '" + MARQUE + "%'") === '0' && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID LIKE '" + MARQUE + "%'") === '0' && q("SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_TYPE_MVT_CAISSE_ID = '12' AND dt_CREATED >= '" + C.DEBUT + "'") === '0'
      && q("SELECT COUNT(*) FROM ticket_monnaie_accord WHERE approbateur_id LIKE '" + MARQUE + "%' OR created_at >= '" + C.DEBUT + "'") === '0'
      && q("SELECT COUNT(*) FROM t_badge_pin WHERE lg_USER_ID LIKE '" + MARQUE + "%'") === '0'
      && avantParams.every(([k, v]) => q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'") === v), 'autres traces retirées : ' + restes.join(' '));
    process.exit(C.bilan() ? 1 : 0);
  }
})();
