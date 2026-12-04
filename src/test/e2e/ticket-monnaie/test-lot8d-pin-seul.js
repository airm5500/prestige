/* TICKET MONNAIE, LOT 8d : SANS BADGE, LE CODE PIN SEUL ; CODE PIN UNIQUE (RETOUR DU 03/12).
 *
 * « Sans badge on doit utiliser uniquement le code PIN, et un code PIN doit être unique pour qu'on sache à qui il
 * appartient. » Le caissier reste connecte ; plafond 1 000 F par ticket, 5 000 F par session, remboursement toujours
 * approuve (plafond 0). Comptes d'essai : un responsable (droit d'approuver), un compte sans le droit, deux
 * responsables au code commun (cas d'avant la regle d'unicite, pose en base). Codes tires libres (aucun compte de la
 * base ne les a). Vrai chemin des ecrans (vente, « Tickets monnaie », « Mon compte »), clavier.
 *  A. vente au-dela du plafond : le curseur est dans le premier champ (« Badge du responsable, ou son code PIN ») ; le
 *     responsable y tape son code, Entree : vente validee, ticket approuve par lui ; trace « code PIN ». Delai sous 5 s.
 *  B. deuxieme vente : identifiant + code (l'ancienne facon) -> « badge non reconnu » ; code inconnu -> « code PIN
 *     incorrect » ; code commun a deux comptes -> refus « commun à plusieurs comptes », sans responsable ; code d'un
 *     compte sans le droit -> refus ; enfin le code du responsable dans le champ « Code PIN » -> vente validee.
 *  C. « Tickets monnaie », remboursement du ticket A : code du responsable dans « Responsable », confirmation dans le
 *     bouton, Entree -> rembourse ; historique du ticket = trace (« code PIN »).
 *  D. « Mon compte » du caissier : le code du responsable -> « Ce code PIN est déjà pris », rien d'ecrit ; un code
 *     libre -> enregistre (base = code). Puis ce code donne-t-il un accord a son propre titulaire ? Non : refus
 *     « le responsable ne peut pas être ... », trace MEME_PERSONNE.
 *  E. onglet « Accords » (reponse) : moyen « code PIN », motifs « Code PIN inconnu » et « Code PIN commun à plusieurs
 *     comptes ».
 * Rapprochement : ecran (message, champs) = reponse = base (ticket, mouvement, ticket_monnaie_accord, t_badge_pin) =
 * historique = onglet « Accords ». Bilan : exactement les essais attendus dans ticket_monnaie_accord (A 1, B 5, C 1,
 * D 1), ni plus ni moins. Secrets : aucun code dans la trace ni dans le journal du serveur. Ergonomie : 1 280 x 600,
 * aucune fenetre. Tout ce que le test ecrit est retire.
 * Lancement seul : node src/test/e2e/ticket-monnaie/test-lot8d-pin-seul.js
 */
const fs = require('fs');
const { C, L, ok, q, U, n, nettoyerCaisse, ouvrirCaisse, ajouter, lire, mettreDeCote, definirPin, garderPin, rendrePins,
  pinLibre, pinDe, nettoyerAccords, taperCode } = require('./commun');

const PARAMS = ['KEY_TICKET_MONNAIE_CREATION_ACTIF', 'KEY_TICKET_MONNAIE_PLAFOND', 'KEY_TICKET_MONNAIE_PLAFOND_SESSION',
  'KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT', 'KEY_CONNEXION_BADGE_PIN'];
const avantParams = PARAMS.map((k) => [k, q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'")]);
const poser = (k, v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + k + "'");
const SUFFIXE = String(Date.now()).slice(-6);
const MARQUE = 'ZZE2E-TM8D-' + SUFFIXE;
const RESP = MARQUE + '-R', RESP_LOGIN = 'zze2e_tm8d_r' + SUFFIXE;
const SANS = MARQUE + '-S', COM1 = MARQUE + '-C1', COM2 = MARQUE + '-C2';
const COMPTES = [[RESP, RESP_LOGIN], [SANS, 'zze2e_tm8d_s' + SUFFIXE], [COM1, 'zze2e_tm8d_a' + SUFFIXE], [COM2, 'zze2e_tm8d_b' + SUFFIXE]];
const ROLE_R = MARQUE + '-RR', ROLE_C = MARQUE + '-RC';
const ventesDuTest = [];
const VCTR = "testextjs.app.getController('VenteCtr')";
const ECRAN = 'ticketsmonnaie';
const LOG = C.ENV_E2E.JOURNAL_SERVEUR;
let PIN_R, PIN_S, PIN_C, PIN_INCONNU, PIN_U;

function preparer() {
  PIN_R = pinLibre(); PIN_S = pinLibre(); PIN_C = pinLibre(); PIN_INCONNU = pinLibre(); PIN_U = pinLibre();
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + ROLE_C + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + ROLE_C + "-', str_NAME), 40), '" + ROLE_C + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege"
    + " WHERE str_NAME IN ('P_TICKET_MONNAIE_CONSULTER', 'P_TICKET_MONNAIE_REMBOURSER', 'P_TICKET_MONNAIE_APPROUVER');"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + U + "', NOW(), NOW())");
  for (const [id, login] of COMPTES) {
    q("CREATE TEMPORARY TABLE e2e_tm8d_u AS SELECT * FROM t_user WHERE lg_USER_ID = '" + U + "';"
      + " UPDATE e2e_tm8d_u SET lg_USER_ID = '" + id + "', str_LOGIN = '" + login + "', str_LAST_NAME = '" + MARQUE + "';"
      + " INSERT INTO t_user SELECT * FROM e2e_tm8d_u; DROP TEMPORARY TABLE e2e_tm8d_u");
  }
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_R + "', '" + ROLE_R + "', '" + ROLE_R + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '" + ROLE_R + "', '" + ROLE_R + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege WHERE str_NAME = 'P_TICKET_MONNAIE_APPROUVER'");
  [RESP, COM1, COM2].forEach((id, i) => q("INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_R + '-' + i + "', '" + ROLE_R + "', '" + id + "', NOW(), NOW())"));
  definirPin(RESP, PIN_R);
  definirPin(SANS, PIN_S);
  /* code commun : pose en base (l'ecran le refuse desormais), comme un code d'avant la regle d'unicite */
  definirPin(COM1, PIN_C);
  definirPin(COM2, PIN_C);
  garderPin(U);
}

/* ---- ecran de vente (memes gestes que les lots 3 et 8b) ---- */
const tm = (p, itemId) => p.evaluate(([c, i]) => { const x = eval(c).tmCmp(i); return x ? { visible: x.isVisible(true), valeur: x.getValue ? x.getValue() : null,
  texte: x.getEl() ? x.getEl().dom.innerText : '', vide: x.emptyText || '', type: x.inputEl ? x.inputEl.dom.type : null } : null; }, [VCTR, itemId]);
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

/* ---- ecran Tickets monnaie ---- */
const cmp = (p, itemId) => p.evaluate(([e, i]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; const x = v && v.down('#' + i);
  return x ? { visible: x.isVisible(true), valeur: x.getValue ? x.getValue() : null, texte: x.getEl() ? x.getEl().dom.innerText : '', id: x.inputEl ? x.inputEl.id : null,
    bouton: x.getText ? x.getText() : null, vide: x.emptyText || '' } : null; }, [ECRAN, itemId]);
async function taper(p, itemId, texte) {
  const c = await cmp(p, itemId);
  await p.click('#' + c.id);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(texte), { delay: 8 });
  await p.waitForTimeout(250);
}
const reponseRemboursement = (p) => p.waitForResponse((x) => /\/remboursements$/.test(x.url()), { timeout: 60000 });
async function ouvrirTicket(p, numero) {
  const rep = p.waitForResponse((x) => /\/tickets-monnaie\/[^/]+$/.test(x.url()) && x.request().method() === 'GET', { timeout: 30000 });
  await taper(p, 'tmNumero', numero);
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(500);
}
/* code tape dans « Responsable », Entree (le bouton demande la confirmation), Entree (envoi) */
async function rembourserAvecCode(p, code) {
  await taperCode(p);
  await taper(p, 'tmApprobBadge', code);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  const question = (await cmp(p, 'tmValider')).bouton;
  const rep = reponseRemboursement(p);
  await p.keyboard.press('Enter');
  const j = await (await rep).json();
  await p.waitForTimeout(1000);
  return { question, j };
}

function nettoyerTout() {
  const ids = COMPTES.map(([id]) => id);
  nettoyerAccords(ventesDuTest, ids);
  const v = "'" + ventesDuTest.filter(Boolean).join("','") + "'";
  q("CREATE TEMPORARY TABLE e2e_tm8d_t AS SELECT id FROM ticket_monnaie WHERE vente_origine_id IN (" + v + ");"
    + " CREATE TEMPORARY TABLE e2e_tm8d_m AS SELECT mvt_caisse_id id FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm8d_t) AND mvt_caisse_id IS NOT NULL;"
    + " DELETE FROM ticket_monnaie_accord WHERE ticket_id IN (SELECT id FROM e2e_tm8d_t);"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tm8d_m);"
    + " DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tm8d_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tm8d_m);"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tm8d_t);"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm8d_t);"
    + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tm8d_t);"
    + " DROP TEMPORARY TABLE e2e_tm8d_t; DROP TEMPORARY TABLE e2e_tm8d_m");
  q("DELETE FROM t_role_user WHERE lg_ROLE_ID IN ('" + ROLE_R + "', '" + ROLE_C + "'); DELETE FROM t_role_privelege WHERE lg_ROLE_ID IN ('" + ROLE_R + "', '" + ROLE_C + "');"
    + " DELETE FROM t_role WHERE lg_ROLE_ID IN ('" + ROLE_R + "', '" + ROLE_C + "')");
  rendrePins();
  q("DELETE FROM t_user WHERE lg_USER_ID IN ('" + ids.join("','") + "')");
  avantParams.forEach(([k, val0]) => { if (val0 !== '') { poser(k, val0); } });
}

(async () => {
  let sess = null;
  const tailleLog = LOG && fs.existsSync(LOG) ? fs.statSync(LOG).size : 0;
  const pinUAvant = q("SELECT IFNULL((SELECT CONCAT(sel, '|', empreinte) FROM t_badge_pin WHERE lg_USER_ID = '" + U + "'), '')");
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

    /* ================= A : le code seul, tape la ou est le curseur ================= */
    const A = await venteAuDelaDuPlafond(p, cip, 1350);
    const champ = await tm(p, 'tmApprobBadge');
    ok('A. Au-delà du plafond : premier champ « Badge du responsable, ou son code PIN » (masqué), curseur dedans, aucune fenêtre',
      A.premier.approbationRequise === true && champ.visible && champ.type === 'password' && /code PIN/.test(champ.vide) && !/identifiant/.test(champ.vide)
      && await focusSur(p, 'tmApprobBadge') && (await fenetres(p)).length === 0, JSON.stringify([A.premier.msg, champ.vide]));
    ok('A. Message du serveur : « badge, ou code PIN » (plus d\'identifiant)', /badge, ou code PIN/.test(A.premier.msg || '') && !/identifiant/.test(A.premier.msg || ''), A.premier.msg);
    await p.keyboard.type(PIN_R, { delay: 20 });
    const rA = await clotureClavier(p);
    ok('A. Code du responsable seul, Entrée : vente validée, ticket 1 350 approuvé', rA.corps.success === true && (rA.corps.ticketMonnaie || {}).montant === 1350
      && (rA.corps.ticketMonnaie || {}).approuve === true, JSON.stringify(rA.corps).slice(0, 300));
    ok('A. Délai de la clôture avec accord par code seul sous 5 s (le code est cherché parmi tous les comptes)', rA.ms < 5000, rA.ms + ' ms');
    const tA = ticketDe(A.id).split('|');
    ok('A. Base : ticket 1 350, approbateur = le titulaire du code ; trace = un accord « PIN », avec le poste', tA[1] === '1350' && tA[4] === RESP
      && q("SELECT m.approbateur_id FROM ticket_monnaie_mouvement m WHERE m.ticket_id = (SELECT id FROM ticket_monnaie WHERE vente_origine_id = '" + A.id + "')") === RESP
      && accordsVente(A.id) === 'CREATION:ACCEPTE::PIN:' + RESP + ':1350:1:poste', ticketDe(A.id) + ' ' + accordsVente(A.id));
    ok('A. Champs du responsable effacés après la vente', !(await tm(p, 'tmApprobBadge')).valeur && !(await tm(p, 'tmApprobPin')).valeur, '');

    /* ================= B : identifiant, code inconnu, code commun, sans droit, puis le bon code ================= */
    const B = await venteAuDelaDuPlafond(p, cip, 1250);
    await taperDans(p, 'tmApprobBadge', RESP_LOGIN);
    await taperDans(p, 'tmApprobPin', PIN_R);
    const rB1 = await clotureClavier(p);
    ok('B. Identifiant + code (l\'ancienne façon) : refusé « badge non reconnu », champs effacés, curseur au premier champ, aucun ticket',
      rB1.corps.success === false && rB1.corps.msg === 'Accord refusé : badge non reconnu.' && !(await tm(p, 'tmApprobBadge')).valeur && !(await tm(p, 'tmApprobPin')).valeur
      && await focusSur(p, 'tmApprobBadge') && ticketDe(B.id) === '', JSON.stringify(rB1.corps));
    await taperDans(p, 'tmApprobPin', PIN_INCONNU);
    const rB2 = await clotureClavier(p);
    ok('B. Code que personne n\'a : « Accord refusé : code PIN incorrect. », dans le volet', rB2.corps.success === false && rB2.corps.msg === 'Accord refusé : code PIN incorrect.'
      && (await tm(p, 'tmMessage')).texte.includes('code PIN incorrect'), JSON.stringify(rB2.corps));
    await taperDans(p, 'tmApprobBadge', PIN_C);
    const rB3 = await clotureClavier(p);
    ok('B. Code commun à deux comptes : refusé (« commun à plusieurs comptes »), personne n\'est désigné', rB3.corps.success === false && /commun à plusieurs comptes/.test(rB3.corps.msg || ''),
      JSON.stringify(rB3.corps));
    await taperDans(p, 'tmApprobBadge', PIN_S);
    const rB4 = await clotureClavier(p);
    ok('B. Code d\'un compte sans le droit : « n\'a pas le droit d\'approuver »', rB4.corps.success === false && /pas le droit d'approuver/.test(rB4.corps.msg || ''), JSON.stringify(rB4.corps));
    ok('B. Après 4 refus : aucun ticket, aucune fenêtre', ticketDe(B.id) === '' && (await fenetres(p)).length === 0, ticketDe(B.id));
    await taperDans(p, 'tmApprobPin', PIN_R);
    const rB5 = await clotureClavier(p);
    ok('B. Code du responsable dans le champ « Code PIN », premier champ vide : vente validée, ticket 1 250', rB5.corps.success === true && (rB5.corps.ticketMonnaie || {}).montant === 1250
      && ticketDe(B.id).split('|')[4] === RESP, JSON.stringify(rB5.corps).slice(0, 300));
    const accB = accordsVente(B.id);
    ok('B. Trace = les 5 essais dans l\'ordre : BADGE_INCONNU (badge, sans responsable), PIN_INCONNU et PIN_PARTAGE (sans responsable), SANS_DROIT (le compte), accord',
      accB === ['CREATION:REFUSE:BADGE_INCONNU:BADGE:-:1250:1:poste', 'CREATION:REFUSE:PIN_INCONNU:PIN:-:1250:1:poste', 'CREATION:REFUSE:PIN_PARTAGE:PIN:-:1250:1:poste',
        'CREATION:REFUSE:SANS_DROIT:PIN:' + SANS + ':1250:1:poste', 'CREATION:ACCEPTE::PIN:' + RESP + ':1250:1:poste'].join(' '), accB);

    /* ================= C : remboursement du ticket A par le code ================= */
    const numA = tA[0];
    await L.ouvrirEcran(p, ECRAN);
    await L.visible(p, ECRAN + ' #tmNumero');
    await p.waitForTimeout(400);
    await ouvrirTicket(p, numA);
    const resp = await cmp(p, 'tmApprobBadge');
    ok('C. Fiche du ticket A : volet « Responsable » affiché, « Badge, ou code PIN »', n((await cmp(p, 'tmMontant')).valeur) === 1350 && (await cmp(p, 'tmApprobation')).visible
      && /code PIN/.test(resp.vide) && !/identifiant/.test(resp.vide), JSON.stringify(resp));
    const rC = await rembourserAvecCode(p, PIN_R);
    ok('C. Code dans « Responsable », confirmation dans le bouton (« ' + rC.question + ' »), Entrée : remboursé 1 350, ticket soldé, approbateur = titulaire du code',
      /Confirmer/.test(rC.question) && rC.j.success === true && rC.j.soldeApres === 0 && rC.j.approuve === true && ticketDe(A.id).split('|').slice(2, 4).join('|') === '0|SOLDE'
      && q("SELECT m.approbateur_id FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE t.numero = '" + numA + "' AND m.type = 'REMBOURSEMENT'") === RESP, JSON.stringify(rC.j));
    const histoA = (((await lire(p, '../api/v1/tickets-monnaie/' + numA)).data || {}).historique || []).filter((h) => /^Accord/.test(h.action));
    const ficheA = (await cmp(p, 'tmFiche')).texte;
    ok('C. Historique (réponse et fiche) = trace : Création 1350 F, code PIN ; Remboursement 1350 F, code PIN ; par le responsable',
      histoA.map((h) => h.action + '/' + h.detail).join(' ; ') === 'Accord accepté/Création 1350 F, code PIN ; Accord accepté/Remboursement 1350 F, code PIN'
      && histoA.every((h) => h.par.includes(MARQUE)) && ficheA.includes('Remboursement 1350 F, code PIN'), JSON.stringify(histoA));

    /* ================= D : Mon compte du caissier, code unique ================= */
    /* menu « Options » (comme le test des themes du menu) : clic sur le bouton, puis sur sa fleche s'il ne s'ouvre pas */
    const monCompte = p.locator('.pft-item').filter({ hasText: 'Mon compte' }).filter({ visible: true }).first();
    await p.click('#commonsettingapp');
    await p.waitForTimeout(400);
    if (await monCompte.count() === 0) {
      await p.click('#commonsettingapp-btnWrap, #commonsettingapp .x-btn-split', { force: true }).catch(() => {});
      await p.waitForTimeout(400);
    }
    await monCompte.click();
    await p.waitForFunction(() => !!document.querySelector('.pin-etat'), null, { timeout: 30000 });
    const unique = await p.evaluate(() => { const e = document.querySelector('.pin-unique'); return e ? e.innerText : ''; });
    ok('D. Mon compte : la section du code PIN dit qu\'il est unique et suffit sans badge', /unique/.test(unique) && /sans badge/.test(unique), unique);
    const champMc = (id) => p.evaluate((i) => Ext.ComponentQuery.query('myaccountmanager #' + i)[0].inputEl.dom.id, id);
    const remplir = async (a) => { await p.fill('#' + await champMc('pinMotDePasse'), 'e2etest'); await p.fill('#' + await champMc('pinCode'), a); await p.fill('#' + await champMc('pinConfirme'), a);
      await p.waitForTimeout(400); };
    const boutonMc = () => p.evaluate(() => Ext.ComponentQuery.query('myaccountmanager #pinEnregistrer')[0].getEl().dom.id);
    const deuxClics = async () => { await p.click('#' + await boutonMc()); await p.waitForTimeout(500);
      const t0 = Date.now();
      const [r] = await Promise.all([p.waitForResponse((x) => /badge-pin/.test(x.url()) && x.request().method() === 'POST', { timeout: 30000 }), p.click('#' + await boutonMc())]);
      const ms = Date.now() - t0;
      await p.waitForTimeout(800); return { j: await r.json(), ms }; };
    const resultat = () => p.evaluate(() => { const r = document.querySelector('.pin-resultat'); return r ? { ok: r.getAttribute('data-ok'), texte: r.innerText.trim() } : null; });
    const ligneU = () => q("SELECT IFNULL((SELECT CONCAT(sel, '|', empreinte) FROM t_badge_pin WHERE lg_USER_ID = '" + U + "'), '')");
    await remplir(PIN_R);
    const d1 = await deuxClics();
    const r1 = await resultat();
    ok('D. Code déjà celui du responsable : « Ce code PIN est déjà pris », sous le bouton, rien d\'écrit, aucune fenêtre',
      d1.j.success === false && r1 && r1.ok === '0' && r1.texte === 'Ce code PIN est déjà pris : choisissez-en un autre.' && ligneU() === pinUAvant && (await fenetres(p)).length === 0,
      JSON.stringify({ j: d1.j, r1 }));
    ok('D. Le refus ne dit pas à qui est le code', !(r1.texte || '').includes(MARQUE) && !(r1.texte || '').includes(RESP_LOGIN), r1.texte);
    await remplir(PIN_U);
    const d2 = await deuxClics();
    const r2 = await resultat();
    ok('D. Code libre : enregistré (message avec la date), base = ce code', d2.j.success === true && r2 && r2.ok === '1' && /^Code PIN enregistré le /.test(r2.texte) && pinDe(U, PIN_U),
      JSON.stringify({ j: d2.j, r2 }));
    ok('D. Délai de l\'enregistrement (contrôle d\'unicité compris) sous 5 s', d2.ms < 5000, d2.ms + ' ms');

    /* le code du caissier ne lui donne pas d'accord a lui-meme : remboursement du ticket B */
    const numB = ticketDe(B.id).split('|')[0];
    await L.ouvrirEcran(p, ECRAN);
    await L.visible(p, ECRAN + ' #tmNumero');
    await p.waitForTimeout(400);
    await ouvrirTicket(p, numB);
    const rD = await rembourserAvecCode(p, PIN_U);
    ok('D. Code du caissier lui-même : refusé (le responsable ne peut pas être l\'opérateur), ticket B intact', rD.j.success === false && /ne peut pas être/.test(rD.j.msg || '')
      && /ne peut pas être/.test((await cmp(p, 'tmMessage')).texte) && ticketDe(B.id).split('|').slice(1, 4).join('|') === '1250|1250|EN_COURS', JSON.stringify(rD.j));
    const accBR = accords("a.ticket_numero = '" + numB + "' AND a.operation = 'REMBOURSEMENT'");
    ok('D. Trace : MEME_PERSONNE, code PIN, le caissier comme responsable reconnu', accBR === 'REMBOURSEMENT:REFUSE:MEME_PERSONNE:PIN:' + U + ':1250:1:poste', accBR);

    /* ================= E : onglet « Accords » ================= */
    const jour = new Date().toISOString().slice(0, 10);
    const api = await lire(p, '../api/v1/tickets-monnaie/accords?du=' + jour + '&au=' + jour);
    const lignes = (api.data || []).filter((x) => x.ticket === numA || x.ticket === numB || x.vente === B.id || x.vente === A.id);
    const libelles = lignes.map((x) => x.moyen + '|' + x.resultat + '|' + x.motif);
    ok('E. Onglet « Accords » (réponse) : moyens « code PIN », motifs « Code PIN inconnu » et « Code PIN commun à plusieurs comptes » ; ' + lignes.length + ' lignes = base',
      libelles.filter((l) => l.startsWith('code PIN|')).length === 7 && libelles.includes('code PIN|Refusé|Code PIN inconnu') && libelles.includes('code PIN|Refusé|Code PIN commun à plusieurs comptes')
      && libelles.includes('badge|Refusé|Badge non reconnu') && lignes.length === Number(q("SELECT COUNT(*) FROM ticket_monnaie_accord WHERE created_at >= '" + C.DEBUT + "'")), JSON.stringify(libelles));

    /* ================= secrets et bilan ================= */
    const journal = LOG && fs.existsSync(LOG) ? fs.readFileSync(LOG, 'latin1').slice(tailleLog) : '';
    const fuite = [PIN_R, PIN_S, PIN_C, PIN_INCONNU, PIN_U].filter((x) => new RegExp('(pin|PIN|code)[^\\n]{0,40}\\b' + x + '\\b').test(journal));
    ok('Secrets : aucun code tapé dans le journal du serveur (aucune colonne de code dans la trace)', fuite.length === 0, 'journal lu : ' + journal.length + ' caractères');
    const nb = q("SELECT COUNT(*) FROM ticket_monnaie_accord WHERE created_at >= '" + C.DEBUT + "'");
    ok('Bilan : ticket_monnaie_accord gagne exactement 8 essais (A 1, B 5, C 1, D 1), ni plus ni moins', nb === '8', nb);
    ok('Bilan : t_badge_pin des comptes d\'essai intact (un code chacun), celui du caissier changé seulement par « Mon compte »',
      pinDe(RESP, PIN_R) && pinDe(SANS, PIN_S) && pinDe(COM1, PIN_C) && pinDe(COM2, PIN_C) && pinDe(U, PIN_U), '');
    ok('Aucune fenêtre ; aucune erreur JavaScript', (await fenetres(p)).length === 0 && sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { nettoyerTout(); } catch (e) { ok('Nettoyage', false, e.message); }
    C.nettoyer();
    nettoyerCaisse();
    ok('Données du test retirées, code du caissier et paramètres remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE created_at >= '" + C.DEBUT + "'") === '0'
      && (q("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'ticket_monnaie_accord'") !== '1'
        || q("SELECT COUNT(*) FROM ticket_monnaie_accord WHERE created_at >= '" + C.DEBUT + "'") === '0')
      && q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID LIKE '" + MARQUE + "%'") === '0' && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_badge_pin WHERE lg_USER_ID LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT IFNULL((SELECT CONCAT(sel, '|', empreinte) FROM t_badge_pin WHERE lg_USER_ID = '" + U + "'), '')") === pinUAvant
      && avantParams.every(([k, v]) => q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'") === v), '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
