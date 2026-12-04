/* TICKET MONNAIE, LOT 8b : ACCORD DU RESPONSABLE PAR BADGE (+ CODE PIN SELON KEY_CONNEXION_BADGE_PIN), RETOUR DU 03/12.
 *
 * Le caissier reste connecte ; le responsable (compte d'essai avec le droit d'approuver, badge RH d'essai, code PIN
 * 2580) donne son accord sur le poste du caissier, sans mot de passe. Plafond 1 000 F par ticket, 5 000 F par session,
 * remboursement toujours approuve (plafond 0). Vrai chemin des ecrans (vente, « Tickets monnaie »), clavier seul.
 *  A. parametre PIN a 0 : badge scanne dans le volet puis Entree : vente validee, ticket approuve ; trace BADGE.
 *  B. parametre PIN a 1 : badge seul -> « tapez le code PIN », badge garde, curseur au code, rien d'ecrit ; code faux ->
 *     refus, badge et code effaces, trace PIN_FAUX ; badge + code tape en AZERTY sans Maj -> accord, trace BADGE_PIN.
 *  C. badge d'un autre exemplaire (secret different) -> « badge non reconnu », trace BADGE_INCONNU sans responsable ;
 *     puis le bon badge + code -> accord.
 *  D. ecran « Tickets monnaie », remboursement du ticket A (toujours approuve) : badge, confirmation dans le bouton,
 *     « tapez le code PIN » (la demande reste confirmee), code + Entree -> rembourse ; historique du ticket = trace.
 *  E. limite d'essais : 10 badges faux -> « Trop d'essais d'accord » ; le bon badge est alors refuse aussi (trace
 *     TROP_ESSAIS) ; rien d'ecrit sur le ticket.
 *  F. onglet « Accords » (periode du jour) : grille = reponse = base, ligne par ligne ; resume acceptes / refuses.
 * Rapprochement : ecran (message, champs) = reponse = base (ticket, mouvement, ticket_monnaie_accord) = historique =
 * onglet « Accords ». Bilan : exactement les essais attendus dans ticket_monnaie_accord, ni plus ni moins ; un refus
 * n'ecrit rien d'autre. Secrets : ni le contenu du badge ni le code dans la base ni dans le journal du serveur.
 * Ergonomie : 1 280 x 600, champ du badge masque, aucune fenetre. Delai : accord par badge + code sous 5 s.
 * Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot8b-accord-badge.js
 */
const crypto = require('crypto');
const fs = require('fs');
const { C, L, ok, q, U, n, nettoyerCaisse, ouvrirCaisse, ajouter, lire, mettreDeCote, definirPin, rendrePins,
  nettoyerAccords, codeEssai, taperCode } = require('./commun');

const PARAMS = ['KEY_TICKET_MONNAIE_CREATION_ACTIF', 'KEY_TICKET_MONNAIE_PLAFOND', 'KEY_TICKET_MONNAIE_PLAFOND_SESSION',
  'KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT', 'KEY_CONNEXION_BADGE_PIN'];
const avantParams = PARAMS.map((k) => [k, q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'")]);
const poser = (k, v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + k + "'");
const SUFFIXE = String(Date.now()).slice(-6);
const MARQUE = 'ZZE2E-TM8-' + SUFFIXE;
const RESP = MARQUE + '-R', RESP_LOGIN = 'zze2e_tm8_r' + SUFFIXE;
const ROLE_R = MARQUE + '-RR', ROLE_C = MARQUE + '-RC';
const EMPLOYE = MARQUE + '-E', BADGE = MARQUE + '-B', NUM = 'ZZB8-' + SUFFIXE;
const SECRET = crypto.randomBytes(24).toString('base64url');
const CONTENU = 'PRESTIGE-BADGE|1|' + NUM + '|' + RESP_LOGIN + '|' + SECRET;
const CONTENU_FAUX = 'PRESTIGE-BADGE|1|' + NUM + '|' + RESP_LOGIN + '|' + crypto.randomBytes(24).toString('base64url');
const PIN = '2580', PIN_AZERTY = 'é(_à';
const ventesDuTest = [];
const VCTR = "testextjs.app.getController('VenteCtr')";
const ECRAN = 'ticketsmonnaie';
const LOG = C.ENV_E2E.JOURNAL_SERVEUR;

function preparer() {
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + ROLE_C + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + ROLE_C + "-', str_NAME), 40), '" + ROLE_C + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege"
    + " WHERE str_NAME IN ('P_TICKET_MONNAIE_CONSULTER', 'P_TICKET_MONNAIE_REMBOURSER');"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + U + "', NOW(), NOW())");
  q("CREATE TEMPORARY TABLE e2e_tm8_u AS SELECT * FROM t_user WHERE lg_USER_ID = '" + U + "';"
    + " UPDATE e2e_tm8_u SET lg_USER_ID = '" + RESP + "', str_LOGIN = '" + RESP_LOGIN + "', str_LAST_NAME = '" + MARQUE + "';"
    + " INSERT INTO t_user SELECT * FROM e2e_tm8_u; DROP TEMPORARY TABLE e2e_tm8_u");
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_R + "', '" + ROLE_R + "', '" + ROLE_R + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '" + ROLE_R + "', '" + ROLE_R + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege WHERE str_NAME = 'P_TICKET_MONNAIE_APPROUVER';"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_R + "', '" + ROLE_R + "', '" + RESP + "', NOW(), NOW())");
  q("INSERT INTO t_employe (id, matricule, nom, prenoms, statut, lg_USER_ID, badge, created_at) VALUES ('" + EMPLOYE + "', '" + MARQUE + "-M', 'ESSAI', 'Responsable badge', 'ACTIF', '" + RESP + "', '" + NUM + "', NOW())");
  q("INSERT INTO t_rh_badge (id, employe_id, numero, statut, dt_emission, created_at, secret_hash, dt_secret) VALUES ('" + BADGE + "', '" + EMPLOYE + "', '" + NUM + "', 'ACTIF', CURDATE(), NOW(), '"
    + crypto.createHash('sha256').update(SECRET).digest('hex') + "', NOW())");
  definirPin(RESP, PIN);
}

/* ---- ecran de vente (memes gestes que le lot 3) ---- */
const tm = (p, itemId) => p.evaluate(([c, i]) => { const x = eval(c).tmCmp(i); return x ? { visible: x.isVisible(true), valeur: x.getValue ? x.getValue() : null,
  texte: x.getEl() ? x.getEl().dom.innerText : '', type: x.inputEl ? x.inputEl.dom.type : null, id: x.inputEl ? x.inputEl.id : null } : null; }, [VCTR, itemId]);
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));
const venteEnCours = (p) => p.evaluate((c) => { const v = eval(c).current; return v ? v.lgPREENREGISTREMENTID : null; }, VCTR);
const focusSur = (p, itemId) => p.evaluate(([c, i]) => document.activeElement && document.activeElement.id === eval(c).tmCmp(i).inputEl.id, [VCTR, itemId]);
async function nouvelleVente(p, cip, fois) {
  await L.nouvelleVente(p);
  for (let i = 0; i < (fois || 1); i++) { await ajouter(p, cip); }
  const id = await venteEnCours(p);
  L.noterVente(id);
  ventesDuTest.push(id);
  return { id, net: await p.evaluate((c) => eval(c).current.intPRICE, VCTR) };
}
async function taperRecu(p, montant) {
  for (let essai = 0; essai < 4; essai++) {
    await L.vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(montant), { delay: 40 });
    await p.waitForTimeout(400);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
    if (saisi === montant) { break; }
  }
}
async function taperDans(p, itemId, texte) {
  const id = await p.evaluate(([c, i]) => eval(c).tmCmp(i).inputEl.id, [VCTR, itemId]);
  await p.click('#' + id);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(texte), { delay: 8 });
  await p.waitForTimeout(200);
}
async function clotureClavier(p) {
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 120000 });
  const t0 = Date.now();
  await p.keyboard.press('Enter');
  const r = await rep;
  const ms = Date.now() - t0;
  const corps = await r.json().catch(() => ({}));
  await p.waitForTimeout(1200);
  for (let i = 0; i < 5 && await L.vues.texteMessage(p); i++) { await L.vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  return { corps, ms };
}
/* vente de 2 boites, tout conserve en ticket au-dela du plafond : le volet demande le responsable */
async function venteAuDelaDuPlafond(p, cip, ticket) {
  const v = await nouvelleVente(p, cip, 2);
  await taperRecu(p, v.net + ticket);
  await p.keyboard.press('F7');
  await p.waitForTimeout(500);
  await L.vues.cliquer(p, 'doventemanager #contenu #tmTout');
  await p.waitForTimeout(400);
  const r = await clotureClavier(p);
  return Object.assign(v, { premier: r.corps });
}

/* ---- base ---- */
const accords = (cond) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS(':', a.operation, a.resultat, IFNULL(a.motif, ''), a.moyen, IFNULL(a.approbateur_id, '-'), a.montant, a.operateur_id = '" + U + "',"
  + " IF(a.poste IS NULL OR a.poste = '', 'sans-poste', 'poste')) ORDER BY a.created_at, a.id SEPARATOR ' '), '') FROM ticket_monnaie_accord a WHERE " + cond);
const accordsVente = (id) => accords("a.vente_id = '" + id + "'");
const ticketDe = (venteId) => q("SELECT IFNULL(MAX(CONCAT_WS('|', numero, montant_initial, solde, statut, IFNULL(approbateur_id, '-'))), '') FROM ticket_monnaie WHERE vente_origine_id = '" + venteId + "'");

/* ---- ecran Tickets monnaie (memes gestes que le lot 4) ---- */
const cmp = (p, itemId) => p.evaluate(([e, i]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; const x = v && v.down('#' + i);
  return x ? { visible: x.isVisible(true), valeur: x.getValue ? x.getValue() : null, texte: x.getEl() ? x.getEl().dom.innerText : '', id: x.inputEl ? x.inputEl.id : null,
    bouton: x.getText ? x.getText() : null } : null; }, [ECRAN, itemId]);
async function taper(p, itemId, texte) {
  const c = await cmp(p, itemId);
  await p.click('#' + c.id);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(texte), { delay: 8 });
  await p.waitForTimeout(250);
}
const reponseRemboursement = (p) => p.waitForResponse((x) => /\/remboursements$/.test(x.url()), { timeout: 60000 });

function nettoyerTout() {
  nettoyerAccords(ventesDuTest, [RESP]);
  const v = "'" + ventesDuTest.filter(Boolean).join("','") + "'";
  q("CREATE TEMPORARY TABLE e2e_tm8_t AS SELECT id FROM ticket_monnaie WHERE vente_origine_id IN (" + v + ");"
    + " CREATE TEMPORARY TABLE e2e_tm8_m AS SELECT mvt_caisse_id id FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm8_t) AND mvt_caisse_id IS NOT NULL;"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tm8_m);"
    + " DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tm8_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tm8_m);"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tm8_t);"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm8_t);"
    + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tm8_t);"
    + " DROP TEMPORARY TABLE e2e_tm8_t; DROP TEMPORARY TABLE e2e_tm8_m");
  q("DELETE FROM t_rh_badge WHERE id = '" + BADGE + "'; DELETE FROM t_employe WHERE id = '" + EMPLOYE + "';"
    + " DELETE FROM t_role_user WHERE lg_ROLE_ID IN ('" + ROLE_R + "', '" + ROLE_C + "'); DELETE FROM t_role_privelege WHERE lg_ROLE_ID IN ('" + ROLE_R + "', '" + ROLE_C + "');"
    + " DELETE FROM t_role WHERE lg_ROLE_ID IN ('" + ROLE_R + "', '" + ROLE_C + "')");
  rendrePins();
  q("DELETE FROM t_user WHERE lg_USER_ID = '" + RESP + "'");
  avantParams.forEach(([k, val0]) => { if (val0 !== '') { poser(k, val0); } });
}

(async () => {
  let sess = null;
  const tailleLog = LOG && fs.existsSync(LOG) ? fs.statSync(LOG).size : 0;
  try {
    mettreDeCote();
    poser(PARAMS[0], '1'); poser(PARAMS[1], '1000'); poser(PARAMS[2], '5000'); poser(PARAMS[3], '0'); poser(PARAMS[4], '0');
    preparer();
    const P = L.produitSimple(75);
    const cip = L.cip(P);
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
    await ouvrirCaisse(p);

    /* ================= A : parametre PIN a 0, badge seul ================= */
    const A = await venteAuDelaDuPlafond(p, cip, 1350);
    const champBadge = await tm(p, 'tmApprobBadge');
    ok('A. Au-delà du plafond : volet « Badge du responsable, ou identifiant » + « Code PIN », champ du badge masqué, curseur sur le badge, aucune fenêtre',
      A.premier.success === false && A.premier.approbationRequise === true && champBadge.visible && champBadge.type === 'password' && (await tm(p, 'tmApprobPin')).visible
      && await focusSur(p, 'tmApprobBadge') && (await fenetres(p)).length === 0, JSON.stringify([A.premier, champBadge]));
    const ergoA = await p.evaluate((c) => { const r = (x) => { const b = x.getEl().dom.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= window.innerHeight && b.right <= window.innerWidth
      ? true : 'top ' + Math.round(b.top) + ' bas ' + Math.round(b.bottom) + ' / ' + window.innerHeight; };
      return { badge: r(eval(c).tmCmp('tmApprobBadge')), pin: r(eval(c).tmCmp('tmApprobPin')), message: r(eval(c).tmCmp('tmMessage')),
        bouton: r(Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0]) }; }, VCTR);
    const texteA = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0].getText());
    ok('A. Ergonomie 1 280 × 600 : badge, code, message et bouton visibles ; le bouton garde le montant du ticket (« Valider vente + ticket 1 350 F »)',
      ergoA.badge === true && ergoA.pin === true && ergoA.message === true && ergoA.bouton === true && /ticket 1.350 F/.test(texteA), JSON.stringify([ergoA, texteA]));
    await taperDans(p, 'tmApprobBadge', CONTENU);
    const rA = await clotureClavier(p);
    ok('A. Badge scanné puis Entrée (paramètre PIN à 0) : vente validée, ticket 1 350 approuvé', rA.corps.success === true && (rA.corps.ticketMonnaie || {}).montant === 1350
      && (rA.corps.ticketMonnaie || {}).approuve === true, JSON.stringify(rA.corps).slice(0, 300));
    const tA = ticketDe(A.id).split('|');
    ok('A. Base : ticket 1 350, approbateur = responsable ; trace = un accord BADGE, avec le poste', tA[1] === '1350' && tA[4] === RESP
      && accordsVente(A.id) === 'CREATION:ACCEPTE::BADGE:' + RESP + ':1350:1:poste', ticketDe(A.id) + ' ' + accordsVente(A.id));
    ok('A. Badge et code effacés de l\'écran après la vente', !(await tm(p, 'tmApprobBadge')).valeur && !(await tm(p, 'tmApprobPin')).valeur, '');

    /* ================= B : parametre PIN a 1 ================= */
    poser('KEY_CONNEXION_BADGE_PIN', '1');
    const B = await venteAuDelaDuPlafond(p, cip, 1250);
    await taperDans(p, 'tmApprobBadge', CONTENU);
    const rB1 = await clotureClavier(p);
    ok('B. Badge seul (paramètre PIN à 1) : « Badge reconnu : le responsable tape son code PIN. », badge gardé, curseur au code, rien d\'écrit (ni ticket ni trace)',
      rB1.corps.success === false && rB1.corps.pinRequis === true && rB1.corps.msg === 'Badge reconnu : le responsable tape son code PIN.'
      && (await tm(p, 'tmMessage')).texte.includes('tape son code PIN') && !!(await tm(p, 'tmApprobBadge')).valeur && await focusSur(p, 'tmApprobPin')
      && ticketDe(B.id) === '' && accordsVente(B.id) === '', JSON.stringify(rB1.corps));
    await p.keyboard.type('9999', { delay: 20 });
    const rB2 = await clotureClavier(p);
    ok('B. Code faux : « Accord refusé : code PIN incorrect. », badge et code effacés, curseur sur le badge ; trace PIN_FAUX, badge + PIN',
      rB2.corps.success === false && rB2.corps.msg === 'Accord refusé : code PIN incorrect.' && !(await tm(p, 'tmApprobBadge')).valeur && !(await tm(p, 'tmApprobPin')).valeur
      && await focusSur(p, 'tmApprobBadge') && accordsVente(B.id) === 'CREATION:REFUSE:PIN_FAUX:BADGE_PIN:' + RESP + ':1250:1:poste' && ticketDe(B.id) === '', JSON.stringify(rB2.corps) + ' ' + accordsVente(B.id));
    await taperDans(p, 'tmApprobBadge', CONTENU);
    await clotureClavier(p);
    ok('B. Badge rescanné : le code est de nouveau demandé, curseur au code', await focusSur(p, 'tmApprobPin'), '');
    await p.keyboard.type(PIN_AZERTY, { delay: 20 });
    const rB3 = await clotureClavier(p);
    ok('B. Code tapé en AZERTY sans Maj (é(_à = 2580) : vente validée, ticket 1 250 approuvé', rB3.corps.success === true && (rB3.corps.ticketMonnaie || {}).montant === 1250
      && (rB3.corps.ticketMonnaie || {}).approuve === true, JSON.stringify(rB3.corps).slice(0, 300));
    ok('B. Délai de la clôture avec accord badge + code sous 5 s', rB3.ms < 5000, rB3.ms + ' ms');
    ok('B. Trace : refus PIN_FAUX puis accord badge + PIN (le code à taper n\'est pas tracé)', accordsVente(B.id) === 'CREATION:REFUSE:PIN_FAUX:BADGE_PIN:' + RESP + ':1250:1:poste CREATION:ACCEPTE::BADGE_PIN:' + RESP + ':1250:1:poste'
      && ticketDe(B.id).split('|')[4] === RESP, accordsVente(B.id));

    /* ================= C : badge d'un autre exemplaire ================= */
    const Cv = await venteAuDelaDuPlafond(p, cip, 1150);
    await taperDans(p, 'tmApprobBadge', CONTENU_FAUX);
    const rC1 = await clotureClavier(p);
    ok('C. Badge d\'un autre exemplaire : « Accord refusé : badge non reconnu. », trace BADGE_INCONNU sans responsable, aucun ticket',
      rC1.corps.success === false && rC1.corps.msg === 'Accord refusé : badge non reconnu.' && accordsVente(Cv.id) === 'CREATION:REFUSE:BADGE_INCONNU:BADGE_PIN:-:1150:1:poste' && ticketDe(Cv.id) === '',
      JSON.stringify(rC1.corps) + ' ' + accordsVente(Cv.id));
    await taperDans(p, 'tmApprobBadge', CONTENU);
    await clotureClavier(p);
    await p.keyboard.type(PIN, { delay: 20 });
    const rC2 = await clotureClavier(p);
    ok('C. Puis le bon badge + code : vente validée, ticket 1 150', rC2.corps.success === true && (rC2.corps.ticketMonnaie || {}).montant === 1150, JSON.stringify(rC2.corps).slice(0, 200));

    /* ================= D : remboursement du ticket A, ecran « Tickets monnaie » ================= */
    const numA = tA[0];
    await L.ouvrirEcran(p, ECRAN);
    await L.visible(p, ECRAN + ' #tmNumero');
    await p.waitForTimeout(400);
    let rep = p.waitForResponse((x) => /\/tickets-monnaie\/[^/]+$/.test(x.url()) && x.request().method() === 'GET', { timeout: 30000 });
    await taper(p, 'tmNumero', numA);
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(500);
    ok('D. Fiche du ticket A : solde 1 350, volet du responsable affiché (plafond de remboursement 0)', n((await cmp(p, 'tmMontant')).valeur) === 1350 && (await cmp(p, 'tmApprobation')).visible, '');
    await taperCode(p, numA);
    await taper(p, 'tmApprobBadge', CONTENU);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    const question = (await cmp(p, 'tmValider')).bouton;
    rep = reponseRemboursement(p);
    await p.keyboard.press('Enter');
    const rD1 = await (await rep).json();
    await p.waitForTimeout(800);
    const focusPin = await p.evaluate(([e]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; return document.activeElement && document.activeElement.id === v.down('#tmApprobPin').inputEl.id; }, [ECRAN]);
    ok('D. Badge, confirmation dans le bouton (« ' + question + ' »), Entrée : « tapez le code PIN », la demande reste confirmée, curseur au code, rien d\'écrit',
      /Confirmer/.test(question) && rD1.success === false && rD1.pinRequis === true && /tape son code PIN/.test((await cmp(p, 'tmMessage')).texte) && /Confirmer/.test((await cmp(p, 'tmValider')).bouton)
      && focusPin && ticketDe(A.id).split('|')[2] === '1350', JSON.stringify(rD1));
    rep = reponseRemboursement(p);
    await p.keyboard.type(PIN, { delay: 20 });
    await p.keyboard.press('Enter');
    const rD2 = await (await rep).json();
    await p.waitForTimeout(1200);
    ok('D. Code + Entrée : remboursé 1 350, ticket soldé, approbateur = responsable', rD2.success === true && rD2.soldeApres === 0 && rD2.approuve === true
      && ticketDe(A.id).split('|').slice(2, 4).join('|') === '0|SOLDE'
      && q("SELECT m.approbateur_id FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE t.numero = '" + numA + "' AND m.type = 'REMBOURSEMENT'") === RESP, JSON.stringify(rD2));
    const accA = accords("a.ticket_numero = '" + numA + "'");
    ok('D. Trace du ticket A : création (badge) puis remboursement (badge + PIN), un seul accord chacun', accA === 'CREATION:ACCEPTE::BADGE:' + RESP + ':1350:1:poste REMBOURSEMENT:ACCEPTE::BADGE_PIN:' + RESP + ':1350:1:poste', accA);
    const histoA = (((await lire(p, '../api/v1/tickets-monnaie/' + numA)).data || {}).historique || []).filter((h) => /^Accord/.test(h.action));
    const ficheA = (await cmp(p, 'tmFiche')).texte;
    ok('D. Historique (réponse et fiche à l\'écran) = trace : Création 1350 F, badge ; Remboursement 1350 F, badge + PIN ; par le responsable',
      histoA.map((h) => h.action + '/' + h.detail).join(' ; ') === 'Accord accepté/Création 1350 F, badge ; Accord accepté/Remboursement 1350 F, badge + PIN'
      && histoA.every((h) => h.par.includes(MARQUE)) && ficheA.includes('Création 1350 F, badge') && ficheA.includes('Remboursement 1350 F, badge + PIN'), JSON.stringify(histoA));

    /* ================= E : limite d'essais (appel du meme ecran, ticket B) ================= */
    const numB = ticketDe(B.id).split('|')[0];
    const essai = (contenu, pin, k) => p.evaluate(async ([num, c, pi, cle, cd]) => { const r = await fetch('../api/v1/tickets-monnaie/' + num + '/remboursements', { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Ref': cle }, body: JSON.stringify({ montant: 100, approbateurBadge: c, approbateurPin: pi, code: cd }) }); return r.json(); }, [numB, contenu, pin, 'e8-' + SUFFIXE + '-' + k, codeEssai(numB)]);
    const refus = [];
    for (let k = 0; k < 10; k++) { refus.push(await essai(CONTENU_FAUX, PIN, k)); }
    const bloque = await essai(CONTENU, PIN, 'ok');
    ok('E. 10 badges faux : le 10e annonce « Trop d\'essais d\'accord » ; le bon badge est alors refusé aussi ; ticket B intact',
      refus.slice(0, 9).every((r) => r.msg === 'Accord refusé : badge non reconnu.') && /^Trop d'essais d'accord/.test(refus[9].msg) && /^Trop d'essais d'accord/.test(bloque.msg)
      && ticketDe(B.id).split('|').slice(1, 4).join('|') === '1250|1250|EN_COURS', JSON.stringify([refus[0], refus[9], bloque]));
    const accB = accords("a.ticket_numero = '" + numB + "' AND a.operation = 'REMBOURSEMENT'");
    ok('E. Trace : 10 refus BADGE_INCONNU puis un refus TROP_ESSAIS (ni plus ni moins)', accB === Array(10).fill('REMBOURSEMENT:REFUSE:BADGE_INCONNU:BADGE_PIN:-:100:1:poste')
      .concat(['REMBOURSEMENT:REFUSE:TROP_ESSAIS:BADGE_PIN:-:100:1:poste']).join(' '), accB);

    /* ================= F : onglet « Accords » ================= */
    rep = p.waitForResponse((x) => /\/tickets-monnaie\/accords/.test(x.url()), { timeout: 30000 });
    const tF = Date.now();
    await p.locator('.x-tab').filter({ hasText: /^\s*Accords\s*$/ }).first().click();
    const api = await (await rep).json();
    const msF = Date.now() - tF;
    await p.waitForTimeout(800);
    const grille = await p.evaluate((e) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; const g = v.down('#tmAccGrille');
      const b = g.getEl().dom.getBoundingClientRect();
      return { lignes: g.getStore().getRange().map((r) => [r.get('operation'), r.get('ticket'), r.get('montant'), r.get('responsable'), r.get('moyen'), r.get('resultat'), r.get('motif')].join('|')),
        texte: g.getView().getEl().dom.innerText, resume: v.down('#tmAccResume').getEl().dom.innerText, visible: b.height > 100 && b.bottom <= window.innerHeight && b.right <= window.innerWidth }; }, ECRAN);
    const base = q("SELECT COUNT(*), SUM(a.resultat = 'ACCEPTE'), SUM(a.resultat = 'REFUSE') FROM ticket_monnaie_accord a JOIN t_user o ON o.lg_USER_ID = a.operateur_id"
      + " WHERE o.lg_EMPLACEMENT_ID = (SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "') AND a.created_at >= CURDATE()").split('\t').map(Number);
    ok('F. Onglet « Accords » : ' + base[0] + ' essais du jour, grille = réponse = base, résumé « acceptés / refusés » = base', api.total === base[0] && api.acceptes === base[1] && api.refuses === base[2]
      && grille.lignes.length === base[0] && grille.resume.includes(base[1] + ' accepté') && grille.resume.includes(base[2] + ' refusé'), JSON.stringify({ base, total: api.total, resume: grille.resume }));
    const attendu = api.data.map((x) => [x.operation, x.ticket, x.montant, x.responsable, x.moyen, x.resultat, x.motif].join('|'));
    ok('F. Grille = réponse, ligne par ligne (opération, ticket, montant, responsable, moyen, résultat, motif)', JSON.stringify(grille.lignes) === JSON.stringify(attendu), JSON.stringify(grille.lignes.slice(0, 3)));
    ok('F. Lignes attendues présentes : remboursement du ticket A (badge + PIN, accepté), refus « Trop d\'essais » et « Badge non reconnu » du ticket B',
      attendu.some((l) => l.startsWith('Remboursement|' + numA + '|1350|') && l.endsWith('|badge + PIN|Accepté|')) && attendu.some((l) => l.startsWith('Remboursement|' + numB + '|100|—|badge + PIN|Refusé|Trop d\'essais'))
      && attendu.filter((l) => l.startsWith('Remboursement|' + numB + '|100|—|badge + PIN|Refusé|Badge non reconnu')).length === 10, '');
    ok('F. Ergonomie 1 280 × 600 : grille des accords visible ; délai d\'affichage sous 3 s', grille.visible && msF < 3000, msF + ' ms');

    /* ================= secrets et bilan ================= */
    const lignesTrace = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', a.id, a.operation, IFNULL(a.ticket_id, ''), IFNULL(a.ticket_numero, ''), IFNULL(a.vente_id, ''), a.montant, a.operateur_id, IFNULL(a.approbateur_id, ''),"
      + " a.moyen, a.resultat, IFNULL(a.motif, ''), IFNULL(a.poste, '')) SEPARATOR ' '), '') FROM ticket_monnaie_accord a WHERE a.created_at >= '" + C.DEBUT + "'");
    const journal = LOG && fs.existsSync(LOG) ? fs.readFileSync(LOG, 'latin1').slice(tailleLog) : '';
    ok('Secrets : ni le secret du badge (vrai ou faux) dans la trace (aucune colonne pour le code), ni dans le journal du serveur', !lignesTrace.includes(SECRET)
      && !journal.includes(SECRET) && !journal.includes(CONTENU_FAUX.split('|')[4]), 'journal lu : ' + journal.length + ' caractères');
    const nb = q("SELECT COUNT(*) FROM ticket_monnaie_accord WHERE created_at >= '" + C.DEBUT + "'");
    ok('Bilan : ticket_monnaie_accord gagne exactement 17 essais (A 1, B 2, C 2, D 1, E 11), ni plus ni moins ; le code à taper n\'en écrit aucun',
      nb === String(1 + 2 + 2 + 1 + 11), nb);
    ok('Aucune fenêtre ; aucune erreur JavaScript', (await fenetres(p)).length === 0 && sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { nettoyerTout(); } catch (e) { ok('Nettoyage', false, e.message); }
    C.nettoyer();
    nettoyerCaisse();
    ok('Données du test retirées, paramètres remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE created_at >= '" + C.DEBUT + "'") === '0'
      && (q("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'ticket_monnaie_accord'") !== '1'
        || q("SELECT COUNT(*) FROM ticket_monnaie_accord WHERE created_at >= '" + C.DEBUT + "'") === '0')
      && q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID LIKE '" + MARQUE + "%'") === '0' && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_rh_badge WHERE id = '" + BADGE + "'") === '0' && q("SELECT COUNT(*) FROM t_badge_pin WHERE lg_USER_ID = '" + RESP + "'") === '0'
      && avantParams.every(([k, v]) => q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'") === v), '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
