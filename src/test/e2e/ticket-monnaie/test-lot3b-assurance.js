/* TICKET MONNAIE, LOT 3B : TICKET SUR LA PART DU CLIENT D'UNE VENTE ASSURANCE, LIEE OU NON (D13, vrai chemin de l'ecran).
 *
 * Parametres d'essai : creation activee, plafond 1 000 F par ticket, 5 000 F par session, lignes « C » actives (remis
 * a leur valeur ensuite). Parcours de la caissiere : bouton « Assurance », client tape, bon, articles tapes (quantite
 * tapee), case « C » pour la vente liee, AFFICHER NET, montant recu tape, F7 dans MONTANT RECU (volet « Monnaie
 * manquante »), monnaie remise tapee, TERMINER LA VENTE (le bouton dit « Valider vente + ticket X F »).
 * Cas joues, valeurs differentes d'un cas a l'autre :
 *  A. vente assurance seule (taux 70, quantite 2), monnaie remise par defaut (billets de 1 000), ticket = les pieces ;
 *  B. vente assurance + vente comptant liee (quantite 1 et quantite 3 cochee « C »), monnaie remise tapee 0 sur une
 *     monnaie due sous le plafond : tout en ticket ;
 *  C. refus, la vente reste en cours et rien n'est ecrit : part du client nulle (taux 100), au-dela du plafond sans
 *     responsable (champs du responsable dans le volet), corps modifie en route : carte bancaire, paye different de la
 *     part, type « carnet » ; puis Echap : vente ordinaire, monnaie entiere, aucun ticket ;
 *  D. mode « Carte bancaire » choisi a l'ecran : le bouton « Monnaie manquante » n'apparait pas.
 * Rapprochement : ecran (du, remis, ticket) = reponse = ticket de vente assurance (A) ou ticket client combine (B) a la
 * premiere impression et a la reimpression = justificatif (ORIGINAL puis DUPLICATA) = base (ticket, mouvement,
 * t_mvt_caisse 11, mvttransaction, t_recettes) = Ticket Z (monnaie conservee, ecart avant / apres).
 * Bilan : une vente avec ticket ajoute exactement un ticket, un mouvement CREATION, un t_mvt_caisse 11 et sa
 * transaction ; la recette reste la part du client ; un refus n'ecrit rien. Impressions interceptees : rien ne sort
 * sur l'imprimante, l'apercu n'ecrit aucune impression.
 * Ergonomie : volet et bouton visibles a 1 280 x 600, aucune fenetre surgissante dans le parcours du volet.
 * Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot3b-assurance.js
 */
const C = require('../ligne-comptant/commun');
const TM = require('./commun');
const { ok, q, A } = C;
const { n, auJour, heure, ticketZ, val, lire } = TM;

const MARQUE_TM = 'ZZE2E-TM3B-' + String(Date.now()).slice(-6);
const VCTR = "testextjs.app.getController('VenteCtr')";
const U = A.ADMIN;

/* ---- ecran ---- */
const tm = (p, itemId) => p.evaluate(([c, i]) => { const x = eval(c).tmCmp(i); return x ? { visible: x.isVisible(true), valeur: x.getValue ? x.getValue() : null,
  texte: x.getEl() ? x.getEl().dom.innerText : '' } : null; }, [VCTR, itemId]);
const bouton = (p) => p.evaluate(() => { const b = Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0]; return b ? b.getText() : ''; });
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));
async function taperDans(p, itemId, texte) {
  const id = await p.evaluate(([c, i]) => eval(c).tmCmp(i).inputEl.id, [VCTR, itemId]);
  await p.click('#' + id);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(texte), { delay: 30 });
  await p.waitForTimeout(300);
}
/* F7 dans MONTANT RECU ; remis tape si demande ; releve l'ecran du volet */
function volet(remis, releve) {
  return async (p) => {
    await TM.vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('End');
    await p.keyboard.press('F7');
    await p.waitForTimeout(700);
    if (remis !== undefined) { await taperDans(p, 'tmRemis', remis); }
    releve.due = n((await tm(p, 'tmDue')).valeur);
    releve.remis = n((await tm(p, 'tmRemis')).valeur);
    releve.ticket = n((await tm(p, 'tmTicket')).valeur);
    releve.bouton = (await bouton(p)).replace(/[\s  ]/g, ' ').replace(/(\d) (\d)/g, '$1$2');
    releve.fenetres = await fenetres(p);
    releve.visibles = await p.evaluate((c) => { const r = (x) => { const b = x.getEl().dom.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= window.innerHeight && b.right <= window.innerWidth; };
      return { remis: r(eval(c).tmCmp('tmRemis')), bouton: r(Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0]) }; }, VCTR);
  };
}

/* ---- base ---- */
const ticket = (venteId) => q("SELECT IFNULL(MAX(CONCAT_WS('|', numero, montant_recu, montant_du, montant_remis, montant_initial, solde, IFNULL(client_id, '-'), statut,"
  + " createur_id, IFNULL(approbateur_id, '-'), IFNULL(resume_caisse_id, '-'))), '') FROM ticket_monnaie WHERE vente_origine_id = '" + venteId + "'");
const mouvementsTicket = (venteId) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', m.type, m.montant, m.sens, m.solde_avant, m.solde_apres, IFNULL(m.vente_id, '-')) ORDER BY m.created_at SEPARATOR ','), '')"
  + " FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE t.vente_origine_id = '" + venteId + "'");
const caisseTicket = (venteId) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', c.lg_TYPE_MVT_CAISSE_ID, CAST(c.int_AMOUNT AS SIGNED), x.typeMvtCaisseId, x.typeTransaction, CAST(x.montant AS SIGNED))"
  + " ORDER BY c.dt_CREATED SEPARATOR ','), '') FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id JOIN t_mvt_caisse c ON c.lg_MVT_CAISSE_ID = m.mvt_caisse_id"
  + " JOIN mvttransaction x ON x.pkey = c.lg_MVT_CAISSE_ID WHERE t.vente_origine_id = '" + venteId + "'");
const mvt = (id) => q("SELECT IFNULL(MAX(CONCAT_WS('/', montantVerse, montantPaye)), '0/0') FROM mvttransaction WHERE pkey = '" + id + "'").split('/').map(Number);
const recette = (id) => q("SELECT CAST(IFNULL(SUM(int_AMOUNT), 0) AS SIGNED) FROM t_recettes WHERE str_REF_FACTURE = '" + id + "'");
const statut = (id) => q("SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
const nbTickets = () => q("SELECT COUNT(*) FROM ticket_monnaie WHERE createur_id = '" + U + "' AND created_at >= '" + A.DEBUT + "'");
const nbMvt11 = () => q("SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_USER_ID = '" + U + "' AND lg_TYPE_MVT_CAISSE_ID = '11' AND dt_CREATED >= '" + A.DEBUT + "'");
const traces = () => [nbTickets(), nbMvt11(), q("SELECT COUNT(*) FROM ticket_monnaie_mouvement WHERE user_id = '" + U + "' AND created_at >= '" + A.DEBUT + "'")].join('/');

function nettoyerTickets() {
  q("CREATE TEMPORARY TABLE e2e_tm3b_t AS SELECT id FROM ticket_monnaie WHERE createur_id = '" + U + "' AND created_at >= '" + A.DEBUT + "';"
    + " CREATE TEMPORARY TABLE e2e_tm3b_m AS SELECT mvt_caisse_id id FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm3b_t) AND mvt_caisse_id IS NOT NULL;"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tm3b_m);"
    + " DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tm3b_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tm3b_m);"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tm3b_t);"
    + " DELETE FROM ticket_monnaie_rattachement WHERE ticket_id IN (SELECT id FROM e2e_tm3b_t);"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm3b_t);"
    + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tm3b_t);"
    + " DROP TEMPORARY TABLE e2e_tm3b_t; DROP TEMPORARY TABLE e2e_tm3b_m");
}

/* une vente assurance saisie a l'ecran (sans la cloturer) */
async function saisir(p, api, nom, taux, P, QTE, cochee) {
  const TP = A.tiersPayant(nom, '1');
  await A.clientAssure(api, nom, [{ tp: TP, taux }]);
  await C.nouvelleVente(p);
  await C.passerEnAssurance(p);
  await C.choisirClient(p, C.MARQUE + ' ' + nom);
  await C.saisirBon(p, 1, C.MARQUE + '-BON-' + nom);
  const CIP = P.map(C.cip);
  for (let i = 0; i < P.length; i++) {
    await C.taperArticle(p, CIP[i]);
    if (QTE[i] > 1) { await quantite(p, CIP[i], QTE[i]); }
  }
  const venteId = await C.venteCourante(p);
  C.noterVente(venteId);
  if (cochee !== undefined) { await C.cocher(p, CIP[cochee]); }
  await p.evaluate(() => testextjs.app.getController('VenteCtr').autoComputeNetAssurance());
  await p.waitForResponse((x) => /\/vente\/net\/assurance/.test(x.url()), { timeout: 30000 }).catch(() => {});
  await p.waitForTimeout(1200);
  const clientId = q("SELECT lg_CLIENT_ID FROM t_client WHERE str_LAST_NAME = '" + C.MARQUE + ' ' + nom + "'");
  return { nom, venteId, clientId, rail: await C.rail(p) };
}
async function quantite(p, cipProduit, k) {
  const id = await p.evaluate(([g, c]) => { const grille = Ext.ComponentQuery.query(g)[0]; const r = grille.getStore().findRecord('intCIP', c, 0, false, true, true);
    const col = grille.headerCt.getGridColumns().filter((x) => x.dataIndex === 'intQUANTITY')[0]; const cel = grille.getView().getCell(r, col);
    cel.dom.id = cel.dom.id || ('e2e-qd-' + Math.random().toString(36).slice(2)); return cel.dom.id; }, [C.GRILLE, cipProduit]);
  const rep = p.waitForResponse((x) => /update\/item\/vno/.test(x.url()), { timeout: 30000 });
  await p.click('#' + id);
  await p.waitForTimeout(300);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(k), { delay: 30 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1200);
}

/* premiere impression (corps exact de l'ecran, rejoue en apercu) et reimpression : paires de chaque modele */
async function impressions(p, demande, venteId) {
  const prem = await p.evaluate(async (corps) => (await fetch('../api/v1/vente/ticket/vo/apercu-cloture', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps })).json(), demande);
  const re = await C.apercu(p, venteId, false);
  const lirePar = (r) => (r.tickets || []).map((t) => { const l = C.lireTicket(t);
    l.titre = t.blocs.filter((b) => b.id === 'TITRE').map((b) => b.elements.map((e) => e.a).join(' ')).join(' '); return l; });
  return { prem: lirePar(prem), re: lirePar(re), okPrem: prem.success === true, okRe: re.success === true };
}
const lignesMonnaie = (l) => ({ remise: l.paires['Monnaie remise'], restant: l.paires['Monnaie restant due'], numero: l.paires['Ticket monnaie n°'] !== undefined ? String(l.paires['Ticket monnaie n°']).trim() : undefined,
  rendue: l.paires['Monnaie rendue'], monnaie: l.paires.Monnaie });

(async () => {
  let sess = null;
  const imprimes = [];
  try {
    A.parametre('KEY_TICKET_MONNAIE_CREATION_ACTIF', '1');
    A.parametre('KEY_TICKET_MONNAIE_PLAFOND', '1000');
    A.parametre('KEY_TICKET_MONNAIE_PLAFOND_SESSION', '5000');
    A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
    A.parametre('KEY_PRIX_REF_CAISSE', '0');
    const PA = [C.produitSimple(21)], PB = [C.produitSimple(22), C.produitSimple(23)], PC = [C.produitSimple(24)];
    A.ouvrirCaisse();
    sess = await C.connecterEtOuvrirVente();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1280, height: 600 });
    /* impressions interceptees : rien ne sort sur l'imprimante du poste */
    await p.route('**/api/v1/vente/ticket/vo', (r) => { imprimes.push(r.request().postData()); r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    /* duree de chaque cloture assurance : de la requete a la reponse */
    const debutsCloture = new Map(), dureesCloture = [];
    p.on('request', (r) => { if (/\/vente\/cloturer\/assurance/.test(r.url())) { debutsCloture.set(r, Date.now()); } });
    p.on('response', (x) => { const d = debutsCloture.get(x.request()); if (d) { dureesCloture.push(Date.now() - d); } });
    await p.evaluate((c) => eval(c).checkParamTicketMonnaie(), VCTR);
    await p.waitForTimeout(800);
    const debut = heure(-1);
    const zAvant = val((await ticketZ(p, 'ALL', debut, heure(5))).modes, /^Monnaie conserv/i);

    /* ================= A : vente assurance seule, remis par defaut (billets de 1 000) ================= */
    const a = await saisir(p, api, 'TA', 70, PA, [2]);
    const netA = a.rail.net.valeur;
    let tenduA = (Math.floor(netA / 1000) + 2) * 1000 + 500;
    if ((tenduA - netA) % 1000 === 0) { tenduA += 250; }
    const dueA = tenduA - netA, remisA = Math.floor(dueA / 1000) * 1000, ticketA = dueA - remisA;
    const avantA = traces();
    const ecranA = {};
    const clotA = await C.terminerVente(p, true, { verse: tenduA, avantCloture: volet(undefined, ecranA) });
    const msA = dureesCloture[dureesCloture.length - 1];
    const repA = clotA.ticketMonnaie || {};
    ok('A. Volet « Monnaie manquante » en vente assurance : monnaie due ' + dueA + ', remis par défaut ' + remisA + ', ticket ' + ticketA,
      ecranA.due === dueA && ecranA.remis === remisA && ecranA.ticket === ticketA, JSON.stringify(ecranA));
    ok('A. Le bouton porte la confirmation : « Valider vente + ticket ' + ticketA + ' F » ; aucune fenêtre', new RegExp('^Valider vente \\+ ticket ' + ticketA + ' F$').test(ecranA.bouton)
      && ecranA.fenetres.length === 0, ecranA.bouton + ' ' + JSON.stringify(ecranA.fenetres));
    ok('A. Ergonomie 1 280 × 600 : « Remis au client » et le bouton de validation visibles', ecranA.visibles.remis && ecranA.visibles.bouton, JSON.stringify(ecranA.visibles));
    ok('A. Vente validée avec ticket : réponse ' + ticketA + ' F, remis ' + remisA + ', dû ' + dueA + ', numéro TMaaMMjjnnnn', clotA.success === true && repA.montant === ticketA
      && repA.monnaieRemise === remisA && repA.monnaieDue === dueA && /^TM\d{10}$/.test(repA.numero || ''), JSON.stringify(clotA).slice(0, 400));
    ok('A. Délai de la clôture assurance avec ticket sous 3 s', msA < 3000, msA + ' ms');
    const dernierA = await tm(p, 'tmDernier');
    ok('A. Après la vente : rappel du ticket créé à l\'écran', dernierA && dernierA.visible && dernierA.texte.includes(repA.numero), JSON.stringify(dernierA));
    const bA = ticket(a.venteId).split('|');
    ok('A. Base, ticket : reçu ' + tenduA + ', dû ' + dueA + ', remis ' + remisA + ', initial = solde = ' + ticketA + ', client de la vente, EN_COURS, sans approbateur',
      bA[0] === repA.numero && n(bA[1]) === tenduA && n(bA[2]) === dueA && n(bA[3]) === remisA && n(bA[4]) === ticketA && n(bA[5]) === ticketA
      && bA[6] === a.clientId && bA[7] === 'EN_COURS' && bA[8] === U && bA[9] === '-' && bA[10] !== '-', bA.join('|'));
    const mA = mvt(a.venteId);
    ok('A. Bilan : un ticket, un mouvement CREATION (0 → ' + ticketA + '), un t_mvt_caisse 11 de +' + ticketA + ' et sa transaction ; recette = part client ' + netA,
      traces() === avantA.split('/').map((x) => Number(x) + 1).join('/') && mouvementsTicket(a.venteId) === 'CREATION/' + ticketA + '/1/0/' + ticketA + '/' + a.venteId
      && caisseTicket(a.venteId) === '11/' + ticketA + '/11/3/' + ticketA && mA[0] === tenduA && mA[1] === netA && recette(a.venteId) === String(netA),
      [avantA, traces(), mouvementsTicket(a.venteId), caisseTicket(a.venteId), mA.join('/'), recette(a.venteId)].join(' ; '));
    const impAvant = q('SELECT COUNT(*) FROM ticket_monnaie_impression');
    const iA = await impressions(p, clotA.ticket && clotA.ticket.demande, a.venteId);
    const assurA = iA.prem.find((l) => l.modele === 'VENTE_ASSURANCE') || { paires: {} }, justA = iA.prem.find((l) => l.modele === 'MOUVEMENT_CAISSE') || { paires: {}, titre: '' };
    const lmA = lignesMonnaie(assurA);
    ok('A. Ticket assurance (1re impression) : versé ' + tenduA + ', monnaie remise ' + remisA + ', restant due ' + ticketA + ', n° du ticket ; plus de « Monnaie »',
      iA.okPrem && n(assurA.paires['Montant Versé'] || assurA.paires['Espèces versées']) === tenduA && n(lmA.remise) === remisA && n(lmA.restant) === ticketA
      && lmA.numero === repA.numero && lmA.rendue === undefined && lmA.monnaie === undefined, JSON.stringify(assurA.paires));
    ok('A. Justificatif ticket monnaie à la suite : numéro, montant ' + ticketA + ', « n\'est pas une facture », ORIGINAL', String(justA.paires['Ticket monnaie n°'] || '').trim() === repA.numero
      && n(justA.paires.MONTANT) === ticketA && /pas une facture/.test(JSON.stringify(justA.paires)) && !/DUPLICATA/i.test(justA.titre), JSON.stringify({ t: justA.titre, p: justA.paires }));
    const reAssurA = iA.re.find((l) => l.modele === 'VENTE_ASSURANCE') || { paires: {} }, reJustA = iA.re.find((l) => l.modele === 'MOUVEMENT_CAISSE') || { paires: {}, titre: '' };
    ok('A. Réimpression : mêmes lignes de monnaie, justificatif DUPLICATA', iA.okRe && JSON.stringify(lignesMonnaie(reAssurA)) === JSON.stringify(lmA)
      && String(reJustA.paires['Ticket monnaie n°'] || '').trim() === repA.numero && /DUPLICATA/i.test(reJustA.titre), JSON.stringify([lignesMonnaie(reAssurA), reJustA.titre]));
    ok('A. Les aperçus n\'écrivent aucune impression ; l\'impression demandée par l\'écran est interceptée', q('SELECT COUNT(*) FROM ticket_monnaie_impression') === impAvant && imprimes.length >= 1,
      impAvant + ' / ' + imprimes.length);

    /* ================= B : vente liee, tout en ticket (remis tape 0) ================= */
    const b = await saisir(p, api, 'TB', 80, PB, [1, 3], 1);
    const netB = b.rail.net.valeur;
    const ticketB = 735;
    const tenduB = netB + ticketB;
    const avantB = traces();
    const ecranB = {};
    const clotB = await C.terminerVente(p, true, { verse: tenduB, avantCloture: volet(0, ecranB) });
    const repB = clotB.ticketMonnaie || {};
    ok('B. Vente liée : volet dû ' + ticketB + ', remis tapé 0, ticket ' + ticketB + ' ; deux ventes, ticket créé sur la vente assurance',
      ecranB.due === ticketB && ecranB.remis === 0 && ecranB.ticket === ticketB && clotB.success === true && !!clotB.venteLiee && repB.montant === ticketB && repB.monnaieRemise === 0,
      JSON.stringify([ecranB.due, ecranB.remis, ecranB.ticket, clotB]).slice(0, 500));
    const vnoB = clotB.venteLiee;
    if (vnoB) { C.noterVente(vnoB); }
    const bB = ticket(b.venteId).split('|');
    const mBo = mvt(b.venteId), mBn = mvt(vnoB);
    ok('B. Base : ticket sur la vente assurance (reçu ' + tenduB + ', dû ' + ticketB + ', remis 0), aucun sur la vente comptant ; versé des deux ventes = ' + tenduB
      + ', payé = net ' + netB, n(bB[1]) === tenduB && n(bB[2]) === ticketB && n(bB[3]) === 0 && n(bB[4]) === ticketB && bB[6] === b.clientId && ticket(vnoB) === ''
      && mBo[0] + mBn[0] === tenduB && mBo[1] + mBn[1] === netB && Number(recette(b.venteId)) + Number(recette(vnoB)) === netB,
      [bB.join('|'), mBo.join('/'), mBn.join('/'), recette(b.venteId), recette(vnoB)].join(' ; '));
    ok('B. Bilan : exactement un ticket, un mouvement CREATION, un t_mvt_caisse 11 de +' + ticketB, traces() === avantB.split('/').map((x) => Number(x) + 1).join('/')
      && caisseTicket(b.venteId) === '11/' + ticketB + '/11/3/' + ticketB, avantB + ' → ' + traces() + ' ; ' + caisseTicket(b.venteId));
    const iB = await impressions(p, clotB.ticket && clotB.ticket.demande, b.venteId);
    const combB = iB.prem.find((l) => l.modele === 'VENTE_MIXTE') || { paires: {} }, assurB = iB.prem.find((l) => l.modele === 'VENTE_ASSURANCE') || { paires: {} };
    const justB = iB.prem.find((l) => l.modele === 'MOUVEMENT_CAISSE') || { paires: {}, titre: '' };
    const lmB = lignesMonnaie(combB);
    ok('B. Ticket client combiné : versé ' + tenduB + ', monnaie remise 0, restant due ' + ticketB + ', n° du ticket ; plus de « Monnaie »',
      iB.okPrem && n(combB.paires['Montant Versé'] || combB.paires['Espèces versées']) === tenduB && n(lmB.remise) === 0 && lmB.remise !== undefined && n(lmB.restant) === ticketB
      && lmB.numero === repB.numero && lmB.rendue === undefined && lmB.monnaie === undefined, JSON.stringify(combB.paires));
    ok('B. Ticket propre à la vente assurance : ni versé, ni monnaie, ni n° de ticket monnaie (une seule fois, sur le combiné)',
      Object.keys(assurB.paires).every((k) => !/Vers|Monnaie|Ticket monnaie/.test(k)) && Object.keys(assurB.paires).length > 0, JSON.stringify(assurB.paires));
    ok('B. Justificatif à la suite (ORIGINAL), montant ' + ticketB, String(justB.paires['Ticket monnaie n°'] || '').trim() === repB.numero && n(justB.paires.MONTANT) === ticketB
      && !/DUPLICATA/i.test(justB.titre), JSON.stringify(justB.paires));
    const reCombB = iB.re.find((l) => l.modele === 'VENTE_MIXTE') || { paires: {} }, reJustB = iB.re.find((l) => l.modele === 'MOUVEMENT_CAISSE') || { titre: '' };
    ok('B. Réimpression de la vente assurance : combiné identique pour la monnaie, justificatif DUPLICATA', iB.okRe && JSON.stringify(lignesMonnaie(reCombB)) === JSON.stringify(lmB)
      && /DUPLICATA/i.test(reJustB.titre), JSON.stringify([lignesMonnaie(reCombB), reJustB.titre]));
    const reVno = await p.evaluate(async (v) => (await fetch('../api/v1/vente/ticket/vno/' + v + '/apercu')).json(), vnoB);
    const combVno = (reVno.tickets || []).map(C.lireTicket).find((l) => l.modele === 'VENTE_MIXTE') || { paires: {} };
    ok('B. Réimpression de la vente comptant : le combiné porte les mêmes lignes de monnaie', JSON.stringify(lignesMonnaie(combVno)) === JSON.stringify(lmB), JSON.stringify(combVno.paires));

    /* ================= C : refus, la vente reste en cours ================= */
    const c0 = await saisir(p, api, 'TZ', 100, PC, [1]);
    const avantC0 = traces();
    const ecranC0 = {};
    /* part nulle : a l'ecran, le volet n'est pas propose ; le serveur refuse aussi un corps qui demanderait un ticket */
    const clotC0 = await C.terminerVente(p, false, { verse: 500, avantCloture: async (pp) => {
      ecranC0.volet = await tm(pp, 'ticketMonnaieVolet');
      await pp.route('**/api/v1/vente/cloturer/assurance', async (r) => { const o = JSON.parse(r.request().postData()); o.monnaieRemiseEffective = 0;
        await r.continue({ postData: JSON.stringify(o) }); });
    } }).catch((e) => ({ exception: e.message }));
    await p.unroute('**/api/v1/vente/cloturer/assurance');
    const msgC0 = (await TM.vues.texteMessage(p)) || '';
    if (msgC0) { await TM.vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(500); }
    ok('C. Part du client nulle (taux 100) : pas de bouton « Monnaie manquante » ; un corps demandant un ticket est refusé, rien d’écrit, vente en cours',
      ecranC0.volet && !ecranC0.volet.visible && /part du client est nulle/.test(clotC0.msg || clotC0.exception || msgC0) && traces() === avantC0 && statut(c0.venteId) === 'is_Process',
      JSON.stringify([ecranC0.volet, clotC0, msgC0]).slice(0, 400) + ' ' + traces());

    const clotC0b = await C.terminerVente(p, false, {});
    ok('C. La même vente se termine ensuite normalement, sans ticket', clotC0b.success === true && !clotC0b.ticketMonnaie && ticket(c0.venteId) === '' && traces() === avantC0,
      JSON.stringify(clotC0b).slice(0, 300));
    const c = await saisir(p, api, 'TC', 70, PC, [3]);
    const netC = c.rail.net.valeur;
    const tenduC = netC + 1500;
    const avantC = traces();
    const ecranC = {};
    const clotC = await C.terminerVente(p, false, { verse: tenduC, avantCloture: volet(0, ecranC) });
    ok('C. Au-delà du plafond (1 500 en ticket) sans responsable : refus, identifiant et mot de passe du responsable dans le volet, rien d\'écrit',
      clotC.success === false && clotC.approbationRequise === true && (await tm(p, 'tmApprobBadge')).visible && (await tm(p, 'tmApprobPin')).visible
      && (await fenetres(p)).length === 0 && traces() === avantC && statut(c.venteId) === 'is_Process', JSON.stringify(clotC).slice(0, 300));
    /* corps modifies en route (meme requete que l'ecran, un champ change) : le serveur refait les controles */
    const refus = [
      ['carte bancaire', (o) => { o.typeRegleId = '2'; o.reglements = [{ typeReglement: '2', montant: o.montantPaye, montantAttentu: o.montantPaye }]; }, /espèces seules/],
      ['payé différent de la part du client', (o) => { o.montantPaye -= 5; }, /payé/],
      ['type de vente « carnet »', (o) => { o.typeVenteId = '3'; }, /comptant ou assurance/]
    ];
    await taperDans(p, 'tmRemis', 1000);
    for (const [nom, modifier, attendu] of refus) {
      await p.route('**/api/v1/vente/cloturer/assurance', async (r) => { const o = JSON.parse(r.request().postData()); modifier(o); await r.continue({ postData: JSON.stringify(o) }); });
      const rep = p.waitForResponse((x) => /\/vente\/cloturer\/assurance/.test(x.url()), { timeout: 60000 });
      await TM.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
      const corps = await (await rep).json().catch(() => ({}));
      await p.unroute('**/api/v1/vente/cloturer/assurance');
      await p.waitForTimeout(800);
      ok('C. Corps modifié, ' + nom + ' : refusé dans le volet, rien d\'écrit, vente en cours', corps.success === false && attendu.test(corps.msg || '') && traces() === avantC
        && statut(c.venteId) === 'is_Process' && (await fenetres(p)).length === 0, JSON.stringify(corps).slice(0, 300));
    }
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);
    const bt = await bouton(p);
    const clotCe = await C.terminerVente(p, false, { verse: tenduC });
    ok('C. Échap replie le volet (« TERMINER LA VENTE ») : vente ordinaire, monnaie entière ' + (tenduC - netC) + ', aucun ticket', /TERMINER LA VENTE/.test(bt)
      && clotCe.success === true && !clotCe.ticketMonnaie && ticket(c.venteId) === '' && traces() === avantC && clotCe.monnaieEcran === tenduC - netC, bt + ' ' + JSON.stringify(clotCe).slice(0, 200));

    /* ================= D : carte bancaire choisie a l'ecran ================= */
    await saisir(p, api, 'TD', 70, PA, [1]);
    await TM.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
    await p.waitForTimeout(1500);
    await TM.vues.choisir(p, 'doventemanager #contenu [xtype=fieldset] [xtype=container] #typeReglement', 'Carte Bancaire').catch(() => {});
    await p.waitForTimeout(800);
    const modeD = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #typeReglement')[0].getValue());
    const voletD = await tm(p, 'ticketMonnaieVolet');
    ok('D. Mode autre que espèces : le bouton « Monnaie manquante » n\'apparaît pas', modeD !== '1' && voletD && !voletD.visible, modeD + ' ' + JSON.stringify(voletD));

    /* ================= rapprochement ================= */
    const zApres = val((await ticketZ(p, 'ALL', debut, heure(5))).modes, /^Monnaie conserv/i);
    ok('Rapprochement : Ticket Z, monnaie conservée +' + (ticketA + ticketB) + ' = tickets en base (A ' + ticketA + ' + B ' + ticketB + ')',
      zApres - zAvant === ticketA + ticketB && n(q("SELECT SUM(montant_initial) FROM ticket_monnaie WHERE createur_id = '" + U + "' AND created_at >= '" + A.DEBUT + "'")) === ticketA + ticketB,
      zAvant + ' → ' + zApres);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + (sess ? sess.erreurs.join(' | ') : ''));
  } finally {
    if (sess) {
      C.noterVente(await C.venteCourante(sess.p).catch(() => null));
      await sess.b.close().catch(() => {});
    }
    try { nettoyerTickets(); } catch (e) { ok('Nettoyage des tickets', false, e.message); }
    A.nettoyer();
    ok('Données du test retirées (tickets, mouvements 11), paramètres remis', nbTickets() === '0' && nbMvt11() === '0', MARQUE_TM);
    process.exit(A.bilan() ? 1 : 0);
  }
})();
