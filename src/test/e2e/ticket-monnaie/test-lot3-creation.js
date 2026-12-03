/* TICKET MONNAIE, LOT 3 : CREATION A LA CLOTURE D'UNE VENTE AU COMPTANT (vrai chemin de l'ecran de vente).
 *
 * Parametres d'essai : creation activee, plafond 1 000 F par ticket, 5 000 F par session (remis a leur valeur ensuite).
 * Cas joues :
 *  A. vente simple, client anonyme : F7 dans MONTANT RECU ouvre le volet, la part en billets de 1 000 est remise,
 *     le ticket garde les pieces ; le bouton dit « Valider vente + ticket X F » ; Entree dans « Remis au client » valide.
 *  B. quantite 2, « Tout conserver en ticket » au-dela du plafond : le serveur exige un responsable (volet, sans
 *     fenetre). Retour du 03/12 : accord par identifiant + code PIN (le badge est joue au lot 8b) ; l'ancien mot de
 *     passe ne suffit plus ; code faux refuse ; responsable sans le droit refuse ; bon code : ticket approuve ; chaque
 *     essai est trace (ticket_monnaie_accord), jamais le code.
 *  C. Echap replie le volet : vente ordinaire, monnaie entiere, aucun ticket.
 *  D. appels directs refuses (la vente reste en cours) : carte bancaire, second mode, parametre a 0, montant recu
 *     aberrant, remise superieure a la monnaie due, plafond de session atteint sans responsable, paye different du net.
 *  E. annulation : ticket intact annule et contre-passe (mouvement 11 negatif du jour) ; ticket deja entame : refus.
 * Rapprochement : ecran (du, remis, ticket) = reponse = ticket de vente (apercu) = justificatif ticket monnaie = base
 * (ticket, mouvement, t_mvt_caisse, mvttransaction, vente_reglement, t_recettes) = Z = balance = recapitulatif.
 * Bilan : une vente avec ticket ajoute exactement un ticket, un mouvement de ticket, un t_mvt_caisse 11, une transaction
 * ENTREE ; la recette reste le net ; un refus n'ecrit rien ; l'apercu n'ecrit aucune impression.
 * Ergonomie : volet et bouton visibles a 1 280 x 600, clavier seul (F7, saisie, Entree ; Echap), aucune fenetre.
 * Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot3-creation.js
 */
const { C, L, ok, q, FOND, U, n, auJour, heure, depuis, nettoyerCaisse, ouvrirCaisse, ajouter, lire, poster, ticketZ, val,
  mettreDeCote, definirPin, rendrePins, nettoyerAccords } = require('./commun');

const PARAMS = ['KEY_TICKET_MONNAIE_CREATION_ACTIF', 'KEY_TICKET_MONNAIE_PLAFOND', 'KEY_TICKET_MONNAIE_PLAFOND_SESSION'];
const avantParams = PARAMS.map((k) => [k, q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'")]);
const poser = (k, v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + k + "'");
const MARQUE = 'ZZE2E-TM3-' + String(Date.now()).slice(-6);
const RESP = MARQUE + '-R', RESP_LOGIN = ('zze2e_tm3_r' + String(Date.now()).slice(-6)).toLowerCase();
const SANS_DROIT = MARQUE + '-S', SANS_DROIT_LOGIN = ('zze2e_tm3_s' + String(Date.now()).slice(-6)).toLowerCase();
const ROLE = MARQUE + '-ROLE';
const ventesDuTest = [];
const VCTR = "testextjs.app.getController('VenteCtr')";

/* comptes d'essai : copies du compte du test (meme mot de passe), l'un avec un role portant le droit d'approuver */
function comptesResponsables() {
  for (const [id, login] of [[RESP, RESP_LOGIN], [SANS_DROIT, SANS_DROIT_LOGIN]]) {
    q("CREATE TEMPORARY TABLE e2e_tm3_u AS SELECT * FROM t_user WHERE lg_USER_ID = '" + U + "';"
      + " UPDATE e2e_tm3_u SET lg_USER_ID = '" + id + "', str_LOGIN = '" + login + "', str_LAST_NAME = '" + MARQUE + "';"
      + " INSERT INTO t_user SELECT * FROM e2e_tm3_u; DROP TEMPORARY TABLE e2e_tm3_u");
  }
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE + "', '" + ROLE + "', '" + ROLE + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '" + ROLE + "', '" + ROLE + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege WHERE str_NAME = 'P_TICKET_MONNAIE_APPROUVER';"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE + "', '" + ROLE + "', '" + RESP + "', NOW(), NOW())");
  definirPin(RESP, PIN);
  definirPin(SANS_DROIT, PIN);
}
const PIN = '2580';

/* ---- ecran de vente ---- */
const tm = (p, itemId) => p.evaluate(([c, i]) => { const x = eval(c).tmCmp(i); return x ? { visible: x.isVisible(true), valeur: x.getValue ? x.getValue() : null,
  texte: x.getEl() ? x.getEl().dom.innerText : '' } : null; }, [VCTR, itemId]);
const bouton = (p) => p.evaluate(() => { const b = Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0]; return b ? b.getText() : ''; });
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));
const venteEnCours = (p) => p.evaluate((c) => { const v = eval(c).current; return v ? v.lgPREENREGISTREMENTID : null; }, VCTR);

async function nouvelleVente(p, cip, fois) {
  await L.nouvelleVente(p);
  for (let i = 0; i < (fois || 1); i++) { await ajouter(p, cip); }
  const id = await venteEnCours(p);
  L.noterVente(id);
  ventesDuTest.push(id);
  return { id, net: await p.evaluate((c) => eval(c).current.intPRICE, VCTR) };
}
/* comme le lot 0 : le net est calcule au focus et peut remettre le champ a zero, on retape jusqu'a ce qu'il tienne */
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
  await p.keyboard.type(String(texte), { delay: 30 });
  await p.waitForTimeout(300);
}
/* une cloture declenchee au clavier ; rend la reponse JSON et la duree */
async function clotureClavier(p, touche) {
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 120000 });
  const t0 = Date.now();
  await p.keyboard.press(touche || 'Enter');
  const r = await rep;
  const ms = Date.now() - t0;
  const corps = await r.json().catch(() => ({}));
  await p.waitForTimeout(1200);
  for (let i = 0; i < 5 && await L.vues.texteMessage(p); i++) { await L.vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  return { corps, ms };
}

/* ---- base ---- */
const ticket = (venteId) => q("SELECT IFNULL(MAX(CONCAT_WS('|', numero, montant_recu, montant_du, montant_remis, montant_initial, solde, IFNULL(client_id, '-'), statut,"
  + " createur_id, IFNULL(approbateur_id, '-'), IFNULL(resume_caisse_id, '-'))), '') FROM ticket_monnaie WHERE vente_origine_id = '" + venteId + "'");
const mouvementsTicket = (venteId) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', m.type, m.montant, m.sens, m.solde_avant, m.solde_apres) ORDER BY m.created_at SEPARATOR ','), '')"
  + " FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE t.vente_origine_id = '" + venteId + "'");
const caisseTicket = (venteId) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', c.lg_TYPE_MVT_CAISSE_ID, CAST(c.int_AMOUNT AS SIGNED), x.typeMvtCaisseId, x.typeTransaction, CAST(x.montant AS SIGNED),"
  + " (SELECT COUNT(*) FROM t_reglement r WHERE r.str_REF_RESSOURCE = c.lg_MVT_CAISSE_ID)) ORDER BY c.dt_CREATED SEPARATOR ','), '')"
  + " FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id JOIN t_mvt_caisse c ON c.lg_MVT_CAISSE_ID = m.mvt_caisse_id"
  + " JOIN mvttransaction x ON x.pkey = c.lg_MVT_CAISSE_ID WHERE t.vente_origine_id = '" + venteId + "'");
const traceVente = (venteId) => q("SELECT CONCAT_WS('|', p.str_STATUT, (SELECT COUNT(*) FROM mvttransaction x WHERE x.pkey = p.lg_PREENREGISTREMENT_ID),"
  + " (SELECT IFNULL(SUM(x.montantPaye), 0) FROM mvttransaction x WHERE x.pkey = p.lg_PREENREGISTREMENT_ID),"
  + " (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),"
  + " (SELECT CAST(IFNULL(SUM(r.int_AMOUNT), 0) AS SIGNED) FROM t_recettes r WHERE r.str_REF_FACTURE = p.lg_PREENREGISTREMENT_ID),"
  + " (SELECT COUNT(*) FROM ticket_monnaie t WHERE t.vente_origine_id = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '" + venteId + "'");
const nbTickets = () => q("SELECT COUNT(*) FROM ticket_monnaie WHERE createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "'");
const nbMvt11 = () => q("SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_USER_ID = '" + U + "' AND lg_TYPE_MVT_CAISSE_ID = '11' AND dt_CREATED >= '" + C.DEBUT + "'");

function nettoyerTickets() {
  nettoyerAccords(ventesDuTest, [RESP, SANS_DROIT]);
  const v = "'" + ventesDuTest.filter(Boolean).join("','") + "'";
  q("CREATE TEMPORARY TABLE e2e_tm3_t AS SELECT id FROM ticket_monnaie WHERE vente_origine_id IN (" + v + ") OR (createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "');"
    + " CREATE TEMPORARY TABLE e2e_tm3_m AS SELECT mvt_caisse_id id FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm3_t) AND mvt_caisse_id IS NOT NULL;"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tm3_m);"
    + " DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tm3_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tm3_m);"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tm3_t);"
    + " DELETE FROM ticket_monnaie_rattachement WHERE ticket_id IN (SELECT id FROM e2e_tm3_t);"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm3_t);"
    + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tm3_t);"
    + " DROP TEMPORARY TABLE e2e_tm3_t; DROP TEMPORARY TABLE e2e_tm3_m");
  q("DELETE FROM t_role_user WHERE lg_ROLE_ID = '" + ROLE + "'; DELETE FROM t_role_privelege WHERE lg_ROLE_ID = '" + ROLE + "'; DELETE FROM t_role WHERE lg_ROLE_ID = '" + ROLE + "';"
    + " DELETE FROM t_user WHERE lg_USER_ID IN ('" + RESP + "', '" + SANS_DROIT + "')");
  rendrePins();
  avantParams.forEach(([k, v]) => poser(k, v));
}

/* corps de cloture comme l'ecran, pour les appels directs */
async function corpsCloture(p, venteId, extra) {
  const data = (await poster(p, '../api/v1/vente/net/vno', { venteId, remiseId: '', checkUg: false })).data || {};
  return Object.assign({ venteId, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '', userVendeurId: U, montantRecu: data.montantNet,
    montantRemis: 0, montantPaye: data.montantNet, totalRecap: data.montant, partTP: 0, typeRegleId: '1', clientId: '', nom: '', commentaire: '',
    banque: '', lieux: '', marge: data.marge || 0, data, reglements: [{ typeReglement: '1', montant: data.montantNet, montantAttentu: data.montantNet }] }, extra(data.montantNet));
}

(async () => {
  let sess = null;
  const erreursAvantE = [];
  try {
    mettreDeCote();
    poser(PARAMS[0], '1'); poser(PARAMS[1], '1000'); poser(PARAMS[2], '5000');
    comptesResponsables();
    const P = L.produitSimple(75);
    const cip = L.cip(P);
    const debut = heure(-1);
    sess = await C.connecter();
    let p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
    await ouvrirCaisse(p);

    /* ================= A : sous le plafond, client anonyme, clavier seul ================= */
    const A = await nouvelleVente(p, cip);
    let tenduA = Math.ceil((A.net + 1) / 5000) * 5000;
    if ((tenduA - A.net) % 1000 === 0) { tenduA += 500; }
    const dueA = tenduA - A.net, remisA = Math.floor(dueA / 1000) * 1000, ticketA = dueA - remisA;
    await taperRecu(p, tenduA);
    const voletA = await tm(p, 'tmOuvrir');
    const etatA = await p.evaluate((c) => { const k = eval(c); return { actif: k.ticketMonnaieActif, due: k.ticketMonnaieDue, typeVente: k.getTypeVenteCombo().getValue(),
      extra: k.getExtraModeReglementId(), mode: k.getVnotypeReglement() ? k.getVnotypeReglement().getValue() : null, volet: k.tmCmp('ticketMonnaieVolet').isVisible(true), js: k.onMontantRecuVnoKey.toString().includes('recalcule'), data: !!k.getNetAmountToPay(), recu: k.getMontantRecu().getValue(), monnaie: k.getMonnaie().getValue(), hidden: k.tmCmp('ticketMonnaieVolet').hidden,
      ownerHidden: k.tmCmp('ticketMonnaieVolet').ownerCt.hidden, parents: (function () { const r = []; let x = k.tmCmp('ticketMonnaieVolet'); while (x) { if (x.hidden) { r.push(x.xtype + '#' + (x.itemId || '')); } x = x.ownerCt; } return r; })() }; }, VCTR);
    ok('A. Le bouton « Monnaie manquante… » apparaît en espèces avec de la monnaie à rendre, volet replié', voletA && voletA.visible && !(await tm(p, 'tmPanneau')).visible, JSON.stringify([voletA, etatA]));
    await p.keyboard.press('F7');
    await p.waitForTimeout(600);
    const ecranA = { due: n((await tm(p, 'tmDue')).valeur), remis: n((await tm(p, 'tmRemis')).valeur), ticket: n((await tm(p, 'tmTicket')).valeur), bouton: await bouton(p),
      focus: await p.evaluate((c) => document.activeElement && document.activeElement.id === eval(c).tmCmp('tmRemis').inputEl.id, VCTR) };
    ok('A. F7 ouvre le volet : monnaie due ' + dueA + ', remis par défaut ' + remisA + ' (billets de 1 000), ticket ' + ticketA + ', curseur dans « Remis au client »',
      ecranA.due === dueA && ecranA.remis === remisA && ecranA.ticket === ticketA && ecranA.focus, JSON.stringify(ecranA));
    ok('A. Le bouton porte la confirmation : « Valider vente + ticket ' + ticketA + ' F »', new RegExp('^Valider vente \\+ ticket ' + ticketA + ' F$').test(ecranA.bouton.replace(/[\s  ]/g, ' ').replace(/(\d) (\d)/g, '$1$2')), ecranA.bouton);
    const visibles = await p.evaluate((c) => { const r = (x) => { const b = x.getEl().dom.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= window.innerHeight && b.right <= window.innerWidth; };
      const rect = (x) => { const b = x.getEl().dom.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; };
      return { remis: r(eval(c).tmCmp('tmRemis')), bouton: r(Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0]),
        rectBouton: rect(Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0]), rectPanneau: rect(eval(c).tmCmp('tmPanneau')),
        rectRecu: rect(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0]), hauteur: window.innerHeight }; }, VCTR);
    ok('A. Ergonomie 1 280 × 600 : « Remis au client » et le bouton de validation sont entièrement visibles', visibles.remis && visibles.bouton, JSON.stringify(visibles));
    const tA = await clotureClavier(p, 'Enter');
    const repA = tA.corps.ticketMonnaie || {};
    ok('A. Entrée valide la vente avec ticket : réponse ' + ticketA + ' F, remis ' + remisA + ', numéro TMaaMMjjnnnn', tA.corps.success === true && repA.montant === ticketA && repA.monnaieRemise === remisA
      && repA.monnaieDue === dueA && /^TM\d{10}$/.test(repA.numero || ''), JSON.stringify(tA.corps));
    ok('A. Aucune fenêtre surgissante pendant le parcours du volet', (await fenetres(p)).length === 0, JSON.stringify(await fenetres(p)));
    ok('A. Délai de la clôture avec ticket sous 3 s', tA.ms < 3000, tA.ms + ' ms');
    const dernier = await tm(p, 'tmDernier');
    ok('A. Après la vente : « Dernière monnaie » ' + remisA + ' et rappel du ticket créé', n(await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #dernierMonnaie')[0].getValue())) === remisA
      && dernier.visible && dernier.texte.includes(repA.numero), JSON.stringify(dernier));
    const baseA = ticket(A.id).split('|');
    ok('A. Base, ticket : reçu, dû, remis, initial = solde, sans client, EN_COURS, créateur, sans approbateur, session de caisse',
      baseA[0] === repA.numero && n(baseA[1]) === tenduA && n(baseA[2]) === dueA && n(baseA[3]) === remisA && n(baseA[4]) === ticketA && n(baseA[5]) === ticketA
      && baseA[6] === '-' && baseA[7] === 'EN_COURS' && baseA[8] === U && baseA[9] === '-' && baseA[10] !== '-', baseA.join('|'));
    ok('A. Bilan : un mouvement CREATION (0 → ' + ticketA + '), un t_mvt_caisse 11 de +' + ticketA + ' avec sa transaction ENTREE (3) et son règlement',
      mouvementsTicket(A.id) === 'CREATION/' + ticketA + '/1/0/' + ticketA && caisseTicket(A.id) === '11/' + ticketA + '/11/3/' + ticketA + '/1', mouvementsTicket(A.id) + ' ; ' + caisseTicket(A.id));
    ok('A. Bilan vente : terminée, une transaction payée ' + A.net + ' (le net), un règlement, recette ' + A.net + ', un ticket',
      traceVente(A.id) === 'is_Closed|1|' + A.net + '|1|' + A.net + '|1', traceVente(A.id));

    /* ticket de vente et justificatif : apercu (reimpression), rien d'ecrit */
    const impAvant = q("SELECT COUNT(*) FROM ticket_monnaie_impression");
    const ap = await lire(p, '../api/v1/vente/ticket/vno/' + A.id + '/apercu');
    const tv = ap.tickets && ap.tickets[0] ? L.lireTicket(ap.tickets[0]) : { paires: {} };
    const docTm = (ap.tickets || []).find((t) => t.modele === 'MOUVEMENT_CAISSE');
    const ltm = docTm ? L.lireTicket(docTm) : { paires: {} };
    const titreTm = docTm ? docTm.blocs.filter((b) => b.id === 'TITRE').map((b) => b.elements.map((e) => e.a).join(' ')).join(' ') : '';
    ok('A. Ticket de vente : espèces versées ' + tenduA + ', monnaie remise ' + remisA + ', restant due ' + ticketA + ', n° du ticket ; plus de « Monnaie rendue »',
      n(tv.paires['Espèces versées']) === tenduA && n(tv.paires['Monnaie remise']) === remisA && n(tv.paires['Monnaie restant due']) === ticketA
      && String(tv.paires['Ticket monnaie n°']).trim() === repA.numero && tv.paires['Monnaie rendue'] === undefined, JSON.stringify(tv.paires));
    ok('A. Justificatif ticket monnaie à la suite : numéro, montant ' + ticketA + ', mention « n\'est pas une facture », DUPLICATA à la réimpression',
      !!docTm && String(ltm.paires['Ticket monnaie n°']).trim() === repA.numero && n(ltm.paires.MONTANT) === ticketA && /pas une facture/.test(JSON.stringify(ltm.paires))
      && /DUPLICATA/i.test(titreTm), JSON.stringify({ titre: titreTm, paires: ltm.paires }));
    ok('A. L\'aperçu n\'écrit aucune impression', q("SELECT COUNT(*) FROM ticket_monnaie_impression") === impAvant, impAvant);

    /* ================= B : quantite 2, tout conserver, au-dela du plafond : responsable ================= */
    const B = await nouvelleVente(p, cip, 2);
    const ticketB = 1350;
    await taperRecu(p, B.net + ticketB);
    await p.keyboard.press('F7');
    await p.waitForTimeout(500);
    await L.vues.cliquer(p, 'doventemanager #contenu #tmTout');
    await p.waitForTimeout(400);
    ok('B. « Tout conserver en ticket » : remis 0, ticket ' + ticketB, n((await tm(p, 'tmRemis')).valeur) === 0 && n((await tm(p, 'tmTicket')).valeur) === ticketB, '');
    const avantB = [nbTickets(), nbMvt11()].join('/');
    const tB1 = await clotureClavier(p, 'Enter');
    const login = await tm(p, 'tmApprobBadge');
    ok('B. Au-delà du plafond : refus, champs « Badge ou identifiant » et « Code PIN » dans le volet, message, aucune fenêtre',
      tB1.corps.success === false && tB1.corps.approbationRequise === true && login.visible && (await tm(p, 'tmApprobPin')).visible
      && /responsable/i.test((await tm(p, 'tmMessage')).texte) && (await fenetres(p)).length === 0, JSON.stringify(tB1.corps));
    ok('B. Refus : rien d\'écrit, la vente reste en cours', [nbTickets(), nbMvt11()].join('/') === avantB && traceVente(B.id).startsWith('is_Process|0|0|0|0|0'), traceVente(B.id));
    const ergoB = await p.evaluate((c) => { const r = (x) => { const b = x.getEl().dom.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= window.innerHeight; };
      return { login: r(eval(c).tmCmp('tmApprobBadge')), mdp: r(eval(c).tmCmp('tmApprobPin')), message: r(eval(c).tmCmp('tmMessage')),
        bouton: r(Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0]) }; }, VCTR);
    ok('B. Ergonomie 1 280 × 600 : badge ou identifiant, code PIN et message du responsable visibles (Entrée valide depuis le code)', ergoB.login && ergoB.mdp && ergoB.message, JSON.stringify(ergoB));
    await taperDans(p, 'tmApprobBadge', RESP_LOGIN);
    await taperDans(p, 'tmApprobPin', 'e2etest');
    const tB2 = await clotureClavier(p, 'Enter');
    ok('B. L\'ancien mot de passe ne suffit plus (champ du code limité à 4 caractères) : refusé, badge et code vidés', tB2.corps.success === false && /incorrect/i.test(tB2.corps.msg)
      && !(await tm(p, 'tmApprobPin')).valeur && !(await tm(p, 'tmApprobBadge')).valeur, JSON.stringify(tB2.corps));
    await taperDans(p, 'tmApprobBadge', RESP_LOGIN);
    await taperDans(p, 'tmApprobPin', '9999');
    const tB2b = await clotureClavier(p, 'Enter');
    ok('B. Code PIN faux : refusé, même message que l\'identifiant inconnu', tB2b.corps.success === false && tB2b.corps.msg === 'Accord refusé : identifiant ou code PIN incorrect.', JSON.stringify(tB2b.corps));
    await taperDans(p, 'tmApprobBadge', SANS_DROIT_LOGIN);
    await taperDans(p, 'tmApprobPin', PIN);
    const tB3 = await clotureClavier(p, 'Enter');
    ok('B. Compte sans le droit d\'approuver (bon code) : refusé', tB3.corps.success === false && /droit/i.test(tB3.corps.msg), JSON.stringify(tB3.corps));
    await taperDans(p, 'tmApprobBadge', RESP_LOGIN);
    await taperDans(p, 'tmApprobPin', PIN);
    const tB4 = await clotureClavier(p, 'Enter');
    ok('B. Responsable avec le droit : vente validée, ticket ' + ticketB + ' approuvé', tB4.corps.success === true && (tB4.corps.ticketMonnaie || {}).montant === ticketB
      && (tB4.corps.ticketMonnaie || {}).approuve === true, JSON.stringify(tB4.corps));
    const baseB = ticket(B.id).split('|');
    ok('B. Base : remis 0, initial ' + ticketB + ', approbateur enregistré (jamais le mot de passe)', n(baseB[3]) === 0 && n(baseB[4]) === ticketB && baseB[9] === RESP
      && q("SELECT m.approbateur_id FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE t.vente_origine_id = '" + B.id + "'") === RESP, baseB.join('|'));
    ok('B. Badge et code du responsable effacés de l\'écran après la vente', !(await tm(p, 'tmApprobPin')).valeur && !(await tm(p, 'tmApprobBadge')).valeur && !(await tm(p, 'tmPanneau')).visible, '');
    const accordsB = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS(':', a.resultat, IFNULL(a.motif, ''), a.moyen, IFNULL(a.approbateur_id, ''), a.montant, a.operateur_id = '" + U + "',"
      + " IFNULL(a.ticket_id = t.id, 0), IFNULL(a.vente_id, '') = '" + B.id + "') ORDER BY a.created_at SEPARATOR ' '), '') FROM ticket_monnaie_accord a"
      + " LEFT JOIN ticket_monnaie t ON t.vente_origine_id = '" + B.id + "' WHERE a.vente_id = '" + B.id + "'");
    ok('B. Trace des accords = les 4 essais, dans l\'ordre : 3 refus (PIN_FAUX ×2, SANS_DROIT) puis l\'accord avec le ticket, identifiant + PIN, montant ' + ticketB,
      accordsB === ['REFUSE:PIN_FAUX:IDENTIFIANT_PIN:' + RESP + ':' + ticketB + ':1:0:1', 'REFUSE:PIN_FAUX:IDENTIFIANT_PIN:' + RESP + ':' + ticketB + ':1:0:1',
        'REFUSE:SANS_DROIT:IDENTIFIANT_PIN:' + SANS_DROIT + ':' + ticketB + ':1:0:1', 'ACCEPTE::IDENTIFIANT_PIN:' + RESP + ':' + ticketB + ':1:1:1'].join(' '), accordsB);
    /* l'historique (accords compris) se lit avec le droit « consulter » ou « rembourser » : relu dans le lot 8b (D) et le
     * lot 4 (B) ; ici, le caissier sans ce droit ne le voit pas */
    const repHistoB = await lire(p, '../api/v1/tickets-monnaie/' + q("SELECT numero FROM ticket_monnaie WHERE vente_origine_id = '" + B.id + "'"));
    ok('B. Historique du ticket : refusé au caissier sans le droit « consulter » (droits de la fiche respectés)',
      repHistoB.success === false && repHistoB.interdit === true && !repHistoB.data, JSON.stringify(repHistoB).slice(0, 300));

    /* ================= C : Echap = vente ordinaire ================= */
    const Cv = await nouvelleVente(p, cip);
    const tenduC = Math.ceil((Cv.net + 1) / 5000) * 5000;
    await taperRecu(p, tenduC);
    await p.keyboard.press('F7');
    await p.waitForTimeout(400);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(400);
    ok('C. Échap replie le volet, le bouton redevient « TERMINER LA VENTE », le curseur revient au montant reçu',
      !(await tm(p, 'tmPanneau')).visible && /TERMINER LA VENTE/.test(await bouton(p))
      && await p.evaluate(() => document.activeElement && document.activeElement.id === Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].inputEl.id), await bouton(p));
    const tC = await clotureClavier(p, 'Enter');
    ok('C. Vente ordinaire : monnaie entière ' + (tenduC - Cv.net) + ' rendue, aucun ticket, aucun mouvement 11', tC.corps.success === true && !tC.corps.ticketMonnaie
      && ticket(Cv.id) === '' && traceVente(Cv.id) === 'is_Closed|1|' + Cv.net + '|1|' + Cv.net + '|0', traceVente(Cv.id));

    /* ================= D : appels directs refuses ================= */
    const D = await nouvelleVente(p, cip);
    const refus = [
      ['carte bancaire', { typeRegleId: '2', reglements: [] }, /espèces seules/],
      ['second mode mobile', { secondMode: true }, /espèces seules/],
      ['montant reçu aberrant (monnaie due 10 000)', { montantRecuPlus: 10000 }, /erron/],
      ['remise supérieure à la monnaie due', { montantRecuPlus: 500, remise: 600 }, /dépasse/],
      ['payé différent du net', { payeMoins: 5 }, /payé/],
      ['plafond de session atteint, sans responsable', { session: true }, /responsable/],
      ['paramètre de création à 0', { inactif: true }, /pas activée/]
    ];
    for (const [nom, o, attendu] of refus) {
      if (o.session) { poser(PARAMS[2], String(ticketA + ticketB)); }
      if (o.inactif) { poser(PARAMS[0], '0'); }
      const corps = await corpsCloture(p, D.id, (net) => {
        const recu = net + (o.montantRecuPlus !== undefined ? o.montantRecuPlus : 350);
        const x = { montantRecu: recu, montantPaye: net - (o.payeMoins || 0), monnaieRemiseEffective: o.remise !== undefined ? o.remise : 0 };
        if (o.typeRegleId) { x.typeRegleId = o.typeRegleId; x.reglements = [{ typeReglement: '2', montant: net, montantAttentu: net }]; }
        if (o.secondMode) { x.reglements = [{ typeReglement: '1', montant: net - 500, montantAttentu: net }, { typeReglement: '10', montant: 500, montantAttentu: net }]; }
        return x;
      });
      const avant = [nbTickets(), nbMvt11()].join('/');
      const r = await poster(p, '../api/v1/vente/cloturer/vno', corps);
      poser(PARAMS[0], '1'); poser(PARAMS[2], '5000');
      ok('D. Appel direct refusé : ' + nom + ' ; rien d\'écrit, vente en cours', r.success === false && attendu.test(r.msg || '') && [nbTickets(), nbMvt11()].join('/') === avant
        && traceVente(D.id).startsWith('is_Process|0|'), JSON.stringify(r) + ' ' + traceVente(D.id));
    }
    const sansChamp = await poster(p, '../api/v1/vente/cloturer/vno', await corpsCloture(p, D.id, (net) => ({ montantRecu: net + 350, montantPaye: net })));
    ok('D. Corps sans le nouveau champ (application mobile) : clôture ordinaire, aucun ticket', sansChamp.success === true && !sansChamp.ticketMonnaie && ticket(D.id) === '', JSON.stringify(sansChamp));

    /* ================= rapprochement des lecteurs ================= */
    const fin = heure(2);
    const z = await ticketZ(p, 'ALL', debut, fin);
    const bal = await lire(p, '../api/v1/balance/balancesalecash?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const rr = await lire(p, '../api/v1/stats-recette-caisse/data?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const lg = (rr.data || [])[0] || {};
    ok('Rapprochement : monnaie conservée ' + (ticketA + ticketB) + ' = Z = balance = récapitulatif = base',
      val(z.modes, /^Monnaie conserv/i) === ticketA + ticketB && n((bal.metaData || {}).montantTicketMonnaieConserve) === ticketA + ticketB
      && n(lg.montantTicketMonnaieConserve) === ticketA + ticketB && n(q("SELECT SUM(montant_initial) FROM ticket_monnaie WHERE createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "'")) === ticketA + ticketB,
      JSON.stringify({ z: z.modes, bal: (bal.metaData || {}).montantTicketMonnaieConserve, recap: lg.montantTicketMonnaieConserve }));

    /* ================= E : annulation (ecran « Ventes terminees », a sa taille habituelle) ================= */
    /* la vente D a ete cloturee par appel direct : l'ecran la croit encore ouverte ; nouvelle connexion (autre poste) */
    erreursAvantE.push(...sess.erreurs);
    await sess.b.close().catch(() => {});
    sess = await C.connecter();
    p = sess.p;
    await p.setViewportSize({ width: 1500, height: 900 });
    await p.waitForFunction(() => { const nv = window.Ext && Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
    q("UPDATE ticket_monnaie SET solde = solde - 100 WHERE vente_origine_id = '" + B.id + "'");
    const refB = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + B.id + "'");
    await L.annulerVente(p, refB);
    const msgRefus = (await L.vues.attendreMessage(p, 'ticket monnaie', 15000)) || '';
    if (msgRefus) { await L.vues.repondre(p, 'ok'); await p.waitForTimeout(600); }
    ok('E. Refus affiché à la caissière : numéro du ticket, solde et marche à suivre', /déjà utilisé ou remboursé/.test(msgRefus)
      && msgRefus.indexOf(ticket(B.id).split('|')[0]) >= 0 && /responsable doit le régulariser/.test(msgRefus), msgRefus);
    ok('E. Ticket déjà entamé : l\'annulation de la vente est refusée, rien ne bouge', q("SELECT b_IS_CANCEL FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + B.id + "'") === '0'
      && ticket(B.id).split('|')[7] === 'EN_COURS' && caisseTicket(B.id).split(',').length === 1, ticket(B.id));
    q("UPDATE ticket_monnaie SET solde = solde + 100 WHERE vente_origine_id = '" + B.id + "'");
    const refA = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + A.id + "'");
    await L.annulerVente(p, refA);
    const baseAnn = ticket(A.id).split('|');
    ok('E. Ticket intact : vente annulée, ticket ANNULE solde 0, mouvement ANNULATION, mouvement 11 de -' + ticketA + ' daté du jour',
      q("SELECT b_IS_CANCEL FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + A.id + "'") === '1' && baseAnn[7] === 'ANNULE' && n(baseAnn[5]) === 0
      && mouvementsTicket(A.id) === 'CREATION/' + ticketA + '/1/0/' + ticketA + ',ANNULATION/' + ticketA + '/-1/' + ticketA + '/0'
      && caisseTicket(A.id) === '11/' + ticketA + '/11/3/' + ticketA + '/1,11/-' + ticketA + '/11/3/-' + ticketA + '/1', mouvementsTicket(A.id) + ' ; ' + caisseTicket(A.id));
    const z2 = await ticketZ(p, 'ALL', debut, heure(2));
    ok('E. Z après annulation : monnaie conservée ' + ticketB + ' (la contre-passation retire ' + ticketA + ' une seule fois)', val(z2.modes, /^Monnaie conserv/i) === ticketB, JSON.stringify(z2.modes));
    ok('Aucune erreur JavaScript', erreursAvantE.length + sess.erreurs.length === 0, erreursAvantE.concat(sess.erreurs).join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { nettoyerTickets(); } catch (e) { ok('Nettoyage des tickets', false, e.message); }
    C.nettoyer();
    nettoyerCaisse();
    ok('Données du test retirées, paramètres remis', nbTickets() === '0' && nbMvt11() === '0' && q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID IN ('" + RESP + "', '" + SANS_DROIT + "')") === '0'
      && q("SELECT COUNT(*) FROM ticket_monnaie_accord WHERE approbateur_id IN ('" + RESP + "', '" + SANS_DROIT + "') OR vente_id IN ('" + ventesDuTest.filter(Boolean).join("','") + "')") === '0'
      && q("SELECT COUNT(*) FROM t_badge_pin WHERE lg_USER_ID IN ('" + RESP + "', '" + SANS_DROIT + "')") === '0'
      && avantParams.every(([k, v]) => q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'") === v) && q("SELECT COUNT(*) " + depuis('t_resume_caisse', 'dt_CREATED')) === '0', '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
