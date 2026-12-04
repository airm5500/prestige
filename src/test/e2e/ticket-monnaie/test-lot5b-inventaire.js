/* TICKET MONNAIE, LOT 5B : INVENTAIRE DES TICKETS EN COURS, VALIDE PAR LE CONTROLEUR.
 *
 * Jeu d'essai (caisse du compte d'essai ; plafond par ticket 3 000 F a la creation, puis 1 000 F) :
 *  - TY : ticket d'hier de 350 F, pose en base (aucun ecrivain ne cree un ticket a une date passee), marque et retire ;
 *  - T1 : 2 000 F (au-dessus du plafond de 1 000 F pose ensuite : alerte) ;
 *  - T2 : 600 F rembourse en entier aussitot (solde : hors inventaire ; alerte « rembourse peu apres ») ;
 *  - T3 : 450 F dont 200 rembourses (solde 250 ; alerte « rembourse peu apres »).
 * A. Inventaire vide (01/01/2020), valide par l'API : deux validations simultanees n'en ecrivent qu'un ; la meme
 *    reference rejouee rend le meme ; date future refusee.
 * B. Hier, par l'ecran : TY seul, 350 F, repart de l'inventaire vide ; confirmation dans le bouton ; bilan : un
 *    inventaire et une ligne, rien d'autre.
 * C. Aujourd'hui, par l'ecran : rapprochement ecran = reponse = base = liste du lot 5 = journal des mouvements
 *    (encours 2 600 F = 350 + 3 050 - 800) ; alertes attendues ; droit « consulter » seul : validation interdite (403) ;
 *    encours change entre l'affichage et la validation : refus ; validation, bilan ; double validation refusee ; date
 *    anterieure au dernier inventaire : refusee et expliquee a l'ecran.
 * D. Fige : un remboursement apres la validation ne change ni l'ecran, ni la base, ni l'impression (apercu identique) ;
 *    historique = base ; impression demandee par le bouton (interceptee : l'imprimante du poste est reelle).
 * Ergonomie et delais : 1 280 x 600, barre, grille, alertes et historique visibles ; aucune fenetre ; affichage de
 * l'inventaire et apercu d'impression sous 2 s.
 * Lancement seul : node src/test/e2e/ticket-monnaie/test-lot5b-inventaire.js
 */
const { chromium } = require('playwright-core');
const { C, L, ok, q, U, n, auJour, nettoyerCaisse, ouvrirCaisse, ajouter, lire, poster, val, mettreDeCote, codeEssai } = require('./commun');

const PARAMS = ['KEY_TICKET_MONNAIE_CREATION_ACTIF', 'KEY_TICKET_MONNAIE_PLAFOND', 'KEY_TICKET_MONNAIE_PLAFOND_SESSION',
  'KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT'];
const avantParams = PARAMS.map((k) => [k, q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'")]);
const poser = (k, v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + k + "'");
const SUFFIXE = String(Date.now()).slice(-6);
const MARQUE = 'ZZE2E-TM5B-' + SUFFIXE;
const ROLE_C = MARQUE + '-RC', ROLE_L = MARQUE + '-RL';
const LECTEUR = MARQUE + '-L', L_LOGIN = 'zze2e_tm5b_l' + SUFFIXE;
const TY_ID = MARQUE + '-Y', TY_NUM = 'ZZY' + SUFFIXE;
const ventesDuTest = [];
const VCTR = "testextjs.app.getController('VenteCtr')";
const ECRAN = 'ticketsmonnaie';
const EMP = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");
const jourIso = (decalage) => { const d = new Date(); d.setDate(d.getDate() + decalage);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const HIER = jourIso(-1), AUJ = jourIso(0), DEMAIN = jourIso(1);
const fr = (iso) => iso.split('-').reverse().join('/');

function preparer() {
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + ROLE_C + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + ROLE_C + "-', str_NAME), 40), '" + ROLE_C + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege"
    + " WHERE str_NAME IN ('P_TICKET_MONNAIE_CONSULTER', 'P_TICKET_MONNAIE_REMBOURSER', 'P_TICKET_MONNAIE_INVENTAIRE');"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + U + "', NOW(), NOW())");
  /* lecteur : copie du compte d'essai (meme mot de passe), droit « consulter » seul */
  q("CREATE TEMPORARY TABLE e2e_tm5b_u AS SELECT * FROM t_user WHERE lg_USER_ID = '" + U + "';"
    + " UPDATE e2e_tm5b_u SET lg_USER_ID = '" + LECTEUR + "', str_LOGIN = '" + L_LOGIN + "', str_LAST_NAME = '" + MARQUE + "';"
    + " INSERT INTO t_user SELECT * FROM e2e_tm5b_u; DROP TEMPORARY TABLE e2e_tm5b_u;"
    + " INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_L + "', '" + ROLE_L + "', '" + ROLE_L + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '" + ROLE_L + "', '" + ROLE_L + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege WHERE str_NAME = 'P_TICKET_MONNAIE_CONSULTER';"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_L + "', '" + ROLE_L + "', '" + LECTEUR + "', NOW(), NOW())");
  /* TY, ticket d'hier 10:00 */
  q("INSERT INTO ticket_monnaie (id, numero, montant_recu, montant_du, montant_remis, montant_initial, solde, emplacement_id, createur_id, statut, created_at, updated_at)"
    + " VALUES ('" + TY_ID + "', '" + TY_NUM + "', 1350, 350, 0, 350, 350, '" + EMP + "', '" + U + "', 'EN_COURS', '" + HIER + " 10:00:00', '" + HIER + " 10:00:00');"
    + " INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant, solde_apres, cle_idempotence, user_id, motif, created_at)"
    + " VALUES ('" + TY_ID + "-M', '" + TY_ID + "', 'CREATION', 350, 1, 0, 350, '" + TY_ID + "-C', '" + U + "', 'fixture lot 5b', '" + HIER + " 10:00:00')");
}

/* session d'un autre compte (meme mot de passe que le compte d'essai), sans attendre le menu */
async function connecterComme(login) {
  const b = await C.ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
  await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', login); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 40000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  return { b, p };
}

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
const envoyer = (p, url, corps, cle) => p.evaluate(async ([u, c, k]) => {
  const h = { 'Content-Type': 'application/json' }; if (k) { h['X-Client-Ref'] = k; }
  const r = await fetch(u, { method: 'POST', headers: h, body: JSON.stringify(c) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { brut: t.slice(0, 300) }; } j.http = r.status; return j; }, [url, corps, cle]);
const rembourser = (p, numero, montant, cle) => envoyer(p, '../api/v1/tickets-monnaie/' + encodeURIComponent(numero) + '/remboursements', { montant, code: codeEssai(numero) }, cle);
const validerApi = (p, jour, encours, cle) => envoyer(p, '../api/v1/tickets-monnaie/inventaires', { jour, encours }, cle);

/* ---- ecran ---- */
const ecran = (p, js) => p.evaluate(([e, code]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; return v ? eval(code) : null; }, [ECRAN, js]);
const lignesEcran = (p) => ecran(p, "v.down('#tmInvGrille').getStore().getRange().map((r) => r.get('numero') + '=' + r.get('solde'))");
const alertesEcran = (p) => ecran(p, "v.down('#tmInvAlertes').getStore().getRange().map((r) => r.get('type') + ':' + r.get('sujet'))");
const texte = (p, id) => ecran(p, "v.down('#" + id + "').getEl().dom.innerText");
const sansEspaces = (t) => String(t || '').replace(/[\s  ]/g, ' ').replace(/(\d) (\d)/g, '$1$2');
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));
async function calculer(p, iso) {
  await L.vues.saisir(p, ECRAN + ' #tmInvDate', fr(iso));
  const rep = p.waitForResponse((x) => /\/tickets-monnaie\/inventaire\?/.test(x.url()), { timeout: 30000 });
  rep.catch(() => {});
  const t0 = Date.now();
  await L.vues.cliquer(p, ECRAN + ' #tmInvCalculer');
  const corps = await (await rep).json();
  const ms = Date.now() - t0;
  await p.waitForTimeout(600);
  return { corps, ms };
}
/* confirmation dans le bouton : premier clic = question, second clic = validation */
async function validerEcran(p) {
  await L.vues.cliquer(p, ECRAN + ' #tmInvValider');
  await p.waitForTimeout(300);
  const question = await ecran(p, "v.down('#tmInvValider').getText()");
  const avant = inventaires();
  const rep = p.waitForResponse((x) => /\/tickets-monnaie\/inventaires$/.test(x.url()) && x.request().method() === 'POST', { timeout: 30000 });
  rep.catch(() => {});
  await L.vues.cliquer(p, ECRAN + ' #tmInvValider');
  const corps = await (await rep).json();
  await p.waitForTimeout(800);
  return { question, avant, corps };
}

/* ---- base ---- */
const inventaires = () => q("SELECT COUNT(*) FROM ticket_monnaie_inventaire WHERE emplacement_id = '" + EMP + "'") + '/'
  + q("SELECT COUNT(*) FROM ticket_monnaie_inventaire_ligne l JOIN ticket_monnaie_inventaire i ON i.id = l.inventaire_id WHERE i.emplacement_id = '" + EMP + "'");
/* tout ce qu'une validation ne doit pas toucher */
const empreinte = () => q("SELECT CONCAT_WS('/', (SELECT COUNT(*) FROM ticket_monnaie_mouvement), (SELECT IFNULL(SUM(solde), 0) FROM ticket_monnaie),"
  + " (SELECT IFNULL(SUM(version), 0) FROM ticket_monnaie), (SELECT COUNT(*) FROM t_mvt_caisse), (SELECT COUNT(*) FROM mvttransaction),"
  + " (SELECT COUNT(*) FROM t_reglement), (SELECT COUNT(*) FROM ticket_monnaie_impression))");
/* encours de la base a la fin d'un jour (ou maintenant) : somme signee des mouvements des tickets de la pharmacie */
const encoursBase = (iso) => n(q("SELECT IFNULL(SUM(m.sens * m.montant), 0) FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id"
  + " WHERE t.emplacement_id = '" + EMP + "' AND m.created_at < '" + iso + "' + INTERVAL 1 DAY"));
const lignesBase = (iso) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(x.numero, '=', x.s) ORDER BY x.numero), '') FROM (SELECT t.numero, SUM(m.sens * m.montant) s"
  + " FROM ticket_monnaie t JOIN ticket_monnaie_mouvement m ON m.ticket_id = t.id WHERE t.emplacement_id = '" + EMP + "' AND m.created_at < '" + iso + "' + INTERVAL 1 DAY"
  + " GROUP BY t.id, t.numero HAVING s > 0) x");

function nettoyerTout() {
  const v = "'" + ventesDuTest.filter(Boolean).join("','") + "'";
  q("DELETE l FROM ticket_monnaie_inventaire_ligne l JOIN ticket_monnaie_inventaire i ON i.id = l.inventaire_id WHERE i.controleur_id IN ('" + U + "', '" + LECTEUR + "') AND i.created_at >= '" + C.DEBUT + "';"
    + " DELETE FROM ticket_monnaie_inventaire WHERE controleur_id IN ('" + U + "', '" + LECTEUR + "') AND created_at >= '" + C.DEBUT + "';"
    + " CREATE TEMPORARY TABLE e2e_tm5b_t AS SELECT id FROM ticket_monnaie WHERE vente_origine_id IN (" + v + ") OR (createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "') OR id LIKE '" + MARQUE + "%';"
    + " CREATE TEMPORARY TABLE e2e_tm5b_m AS SELECT mvt_caisse_id id FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm5b_t) AND mvt_caisse_id IS NOT NULL;"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tm5b_m);"
    + " DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tm5b_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tm5b_m);"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tm5b_t);"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm5b_t);"
    + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tm5b_t);"
    + " DROP TEMPORARY TABLE e2e_tm5b_t; DROP TEMPORARY TABLE e2e_tm5b_m;"
    + " DELETE FROM t_role_user WHERE lg_ROLE_ID IN ('" + ROLE_C + "', '" + ROLE_L + "'); DELETE FROM t_role_privelege WHERE lg_ROLE_ID IN ('" + ROLE_C + "', '" + ROLE_L + "');"
    + " DELETE FROM t_role WHERE lg_ROLE_ID IN ('" + ROLE_C + "', '" + ROLE_L + "')");
  /* toute autre trace du lecteur (journaux de connexion) */
  const cols = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(TABLE_NAME, '.', COLUMN_NAME) SEPARATOR ' '), '') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()"
    + " AND COLUMN_NAME IN ('lg_USER_ID', 'user_id', 'utilisateur_id', 'str_CREATED_BY') AND TABLE_NAME NOT IN ('t_user') AND DATA_TYPE = 'varchar'"
    + " AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE')").split(' ').filter(Boolean);
  for (const tc of cols) {
    const [t, c] = tc.split('.');
    q("DELETE FROM `" + t + "` WHERE `" + c + "` = '" + LECTEUR + "'");
  }
  q("DELETE FROM t_user WHERE lg_USER_ID = '" + LECTEUR + "'");
  avantParams.forEach(([k, val0]) => poser(k, val0));
}

(async () => {
  let sess = null, sessL = null;
  try {
    const autres = q("SELECT COUNT(*) FROM ticket_monnaie_inventaire WHERE emplacement_id = '" + EMP + "'");
    ok('Précondition : aucun inventaire de tickets monnaie dans cette pharmacie avant le test', autres === '0', autres);
    if (autres !== '0') { throw new Error('inventaires présents'); }
    mettreDeCote();
    poser(PARAMS[0], '1'); poser(PARAMS[1], '3000'); poser(PARAMS[2], '10000'); poser(PARAMS[3], '1000');
    preparer();
    const P = L.produitSimple(77);
    const cip = L.cip(P);
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await p.route('**/api/v1/tickets-monnaie/remboursements/*/impression', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
    const impressions = [];
    await p.route('**/api/v1/tickets-monnaie/inventaires/*/impression', (r) => { impressions.push(r.request().url().split('/').slice(-2)[0]);
      r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); });
    await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
    await ouvrirCaisse(p);
    const T1 = await venteAvecTicket(p, cip, 2000);
    const T2 = await venteAvecTicket(p, cip, 600);
    const T3 = await venteAvecTicket(p, cip, 450);
    const r2 = await rembourser(p, T2.numero, 600, 'r2-' + SUFFIXE);
    const r3 = await rembourser(p, T3.numero, 200, 'r3-' + SUFFIXE);
    poser(PARAMS[1], '1000');
    ok('Préparation : TY 350 (hier), T1 2 000, T2 600 remboursé en entier, T3 450 dont 200 remboursés ; plafond ramené à 1 000 F',
      T1.montant === 2000 && T2.montant === 600 && T3.montant === 450 && r2.success && r2.statut === 'SOLDE' && r3.success && r3.soldeApres === 250, JSON.stringify([r2, r3]));

    /* ================= A : inventaire vide, par l'API ================= */
    const vide = await lire(p, '../api/v1/tickets-monnaie/inventaire?jour=2020-01-01');
    ok('A. Inventaire au 01/01/2020 : vide (0 ticket, encours 0 = base), validable, droit de valider', vide.success && vide.nombre === 0 && vide.encours === 0
      && encoursBase('2020-01-01') === 0 && vide.validable === true && vide.peutValider === true && vide.valide === false, JSON.stringify(vide).slice(0, 300));
    const avantA = empreinte();
    const [a1, a2] = await Promise.all([validerApi(p, '2020-01-01', 0, 'a1-' + SUFFIXE), validerApi(p, '2020-01-01', 0, 'a2-' + SUFFIXE)]);
    ok('A. Deux validations simultanées (références différentes) : une seule réussit, l\'autre est refusée ; un seul inventaire en base',
      [a1, a2].filter((x) => x.success).length === 1 && [a1, a2].filter((x) => !x.success && /déjà validé/.test(x.msg || '')).length === 1 && inventaires() === '1/0',
      JSON.stringify([a1, a2]).slice(0, 400) + ' ' + inventaires());
    const gagnant = a1.success ? a1 : a2;
    const a3 = await validerApi(p, '2020-01-01', 0, (a1.success ? 'a1-' : 'a2-') + SUFFIXE);
    ok('A. Même référence rejouée : même inventaire (rejoue), rien de plus', a3.success && a3.rejoue === true && a3.id === gagnant.id && inventaires() === '1/0', JSON.stringify(a3).slice(0, 200));
    ok('A. Bilan : la validation n\'a touché ni les tickets, ni leurs mouvements, ni la caisse', empreinte() === avantA, avantA + ' → ' + empreinte());
    const fut = await validerApi(p, DEMAIN, 0, 'f-' + SUFFIXE);
    const futL = await lire(p, '../api/v1/tickets-monnaie/inventaire?jour=' + DEMAIN);
    ok('A. Date future : refusée (validation et calcul)', !fut.success && /futur/.test(fut.msg || '') && !futL.success && inventaires() === '1/0', JSON.stringify([fut, futL]));

    /* ================= B : hier, par l'ecran ================= */
    await L.ouvrirEcran(p, ECRAN);
    await L.visible(p, ECRAN + ' #tmNumero');
    const repInv = p.waitForResponse((x) => /\/tickets-monnaie\/inventaire\?/.test(x.url()), { timeout: 30000 });
    repInv.catch(() => {});
    const tI = Date.now();
    await p.locator('.x-tab').filter({ hasText: /^\s*Inventaire\s*$/ }).first().click();
    const premier = await (await repInv).json();
    const msInv = Date.now() - tI;
    await p.waitForTimeout(700);
    ok('Délai d\'affichage de l\'inventaire (onglet « Inventaire ») sous 2 s', msInv < 2000, msInv + ' ms');
    ok('Ouverture : inventaire du jour calculé, non validé', premier.success && premier.jour === AUJ && premier.valide === false, JSON.stringify(premier).slice(0, 200));
    const b = await calculer(p, HIER);
    const lb = await lignesEcran(p);
    ok('B. Hier : TY seul, 350 F ; écran = réponse = base ; repart de l\'inventaire vide (précédent 0, créés +350)',
      lb.join(',') === TY_NUM + '=350' && b.corps.encours === 350 && encoursBase(HIER) === 350 && lignesBase(HIER) === TY_NUM + '=350'
      && b.corps.encoursPrecedent === 0 && b.corps.creations === 350 && b.corps.precedent && b.corps.precedent.jour === '2020-01-01', JSON.stringify({ lb, c: b.corps }).slice(0, 400));
    ok('B. Bouton « Valider l\'inventaire (350 F) » visible', await ecran(p, "v.down('#tmInvValider').isVisible(true) && v.down('#tmInvValider').getText()") === 'Valider l\'inventaire (350 F)',
      await ecran(p, "v.down('#tmInvValider').getText()"));
    const avantB = empreinte();
    await L.vues.cliquer(p, ECRAN + ' #tmInvValider');
    await p.waitForTimeout(400);
    const qB = await ecran(p, "v.down('#tmInvValider').getText()");
    ok('B. Premier clic : la question dans le bouton, « Annuler » visible, rien d\'écrit, aucune fenêtre', /^Confirmer l'inventaire de 350 F \(1 ticket\(s\)\) \?$/.test(qB)
      && await ecran(p, "v.down('#tmInvAnnuler').isVisible(true)") && inventaires() === '1/0' && (await fenetres(p)).length === 0, qB);
    await L.vues.cliquer(p, ECRAN + ' #tmInvAnnuler');
    await p.waitForTimeout(300);
    ok('B. « Annuler » : le bouton redevient « Valider l\'inventaire (350 F) », rien d\'écrit', await ecran(p, "v.down('#tmInvValider').getText()") === 'Valider l\'inventaire (350 F)' && inventaires() === '1/0', '');
    const vB = await validerEcran(p);
    const resB = sansEspaces(await texte(p, 'tmInvResume'));
    ok('B. Second clic : inventaire validé, affiché « validé le … par … », bilan : un inventaire et une ligne de plus, rien d\'autre',
      vB.corps.success && vB.corps.valide && vB.avant === '1/0' && inventaires() === '2/1' && empreinte() === avantB && /validé le .* par /.test(resB)
      && q("SELECT CONCAT_WS('|', nombre, encours, encours_precedent, creations) FROM ticket_monnaie_inventaire WHERE id = '" + vB.corps.id + "'") === '1|350|0|350'
      && q("SELECT CONCAT_WS('|', numero, solde) FROM ticket_monnaie_inventaire_ligne WHERE inventaire_id = '" + vB.corps.id + "'") === TY_NUM + '|350', resB + ' ' + inventaires());

    /* ================= C : aujourd'hui ================= */
    const c = await calculer(p, AUJ);
    const attenduL = [TY_NUM + '=350', T1.numero + '=2000', T3.numero + '=250'].sort().join(',');
    const lc = (await lignesEcran(p)).slice().sort().join(',');
    const liste = await lire(p, '../api/v1/tickets-monnaie/liste?dateSur=creation&du=' + jourIso(-365) + '&au=' + AUJ + '&statut=EN_COURS&limit=500');
    ok('C. Délai du calcul (bouton « Calculer ») sous 2 s', c.ms < 2000, c.ms + ' ms');
    ok('C. Rapprochement : écran = réponse = base (mouvements) = liste du lot 5 = fiche des tickets : 3 tickets, encours 2 600 F',
      lc === attenduL && lignesBase(AUJ).split(',').sort().join(',') === attenduL && c.corps.encours === 2600 && encoursBase(AUJ) === 2600
      && n(liste.totaux.solde) === 2600 && n(q("SELECT SUM(solde) FROM ticket_monnaie WHERE emplacement_id = '" + EMP + "' AND statut = 'EN_COURS'")) === 2600 && c.corps.nombre === 3,
      JSON.stringify({ lc, base: lignesBase(AUJ), liste: liste.totaux, enc: c.corps.encours }));
    ok('C. Cohérence : 350 (inventaire d\'hier) + 3 050 créés - 800 remboursés = 2 600 ; T2 soldé absent',
      c.corps.encoursPrecedent === 350 && c.corps.creations === 3050 && c.corps.remboursements === 800 && c.corps.utilisations === 0 && c.corps.corrections === 0
      && c.corps.annulations === 0 && c.corps.precedent.jour === HIER && !lc.includes(T2.numero), JSON.stringify(c.corps).slice(0, 400));
    const resC = sansEspaces(await texte(p, 'tmInvResume'));
    ok('C. Résumé à l\'écran : précédent 350, créés +3050, remboursés -800, encours 2600, 3 tickets', resC.includes('350 F') && resC.includes('créés + 3050 F')
      && resC.includes('remboursés - 800 F') && resC.includes('Encours : 2600 F') && resC.includes('3 ticket(s) en cours') && resC.includes('non validé'), resC);
    const al = (await alertesEcran(p)).slice().sort();
    const alAtt = ['PLAFOND:' + T1.numero, 'REMBOURSE_VITE:' + T2.numero, 'REMBOURSE_VITE:' + T3.numero].sort();
    ok('C. Alertes : T1 au-dessus du plafond, T2 et T3 remboursés aussitôt ; la ligne T1 porte son alerte', JSON.stringify(al) === JSON.stringify(alAtt)
      && /plafond/i.test(await ecran(p, "v.down('#tmInvGrille').getStore().findRecord('numero', '" + T1.numero + "').get('alertes')")), JSON.stringify(al));
    /* droit consulter seul */
    sessL = await connecterComme(L_LOGIN);
    const avantL = inventaires() + empreinte();
    const lL = await lire(sessL.p, '../api/v1/tickets-monnaie/inventaire?jour=' + AUJ);
    const vL = await validerApi(sessL.p, AUJ, 2600, 'l-' + SUFFIXE);
    /* plan du 04/12, point 3 : lire l'inventaire demande « voir l'inventaire » (ou « valider l'inventaire ») ; les
       caissieres (« consulter » seul) ne voient que « Ticket » et « Liste » */
    ok('C. Droit « consulter » seul : l\'inventaire ne se lit plus (droit « voir l\'inventaire »), la validation est interdite (403, droit nommé), rien d\'écrit',
      lL.success === false && /inventaire/.test(lL.msg || '') && vL.http === 403 && /inventaire/.test(vL.msg || '') && inventaires() + empreinte() === avantL, JSON.stringify(vL));
    await sessL.b.close(); sessL = null;
    /* encours change entre l'affichage et la validation */
    const vX = await validerApi(p, AUJ, 2599, 'x-' + SUFFIXE);
    ok('C. Encours affiché différent de l\'encours au moment de valider : refus (« recalculez »), rien d\'écrit', !vX.success && /recalculez/.test(vX.msg || '') && vX.encours === 2600 && inventaires() === '2/1', JSON.stringify(vX));
    const avantC = empreinte();
    const vC = await validerEcran(p);
    ok('C. Validation par l\'écran (question puis validation) : 3 lignes figées = écran ; bilan : un inventaire et 3 lignes de plus, rien d\'autre',
      /^Confirmer l'inventaire de 2 600 F \(3 ticket\(s\)\) \?$/.test(vC.question) && vC.corps.success && inventaires() === '3/4' && empreinte() === avantC
      && q("SELECT GROUP_CONCAT(CONCAT(numero, '=', solde) ORDER BY numero) FROM ticket_monnaie_inventaire_ligne WHERE inventaire_id = '" + vC.corps.id + "'") === attenduL
      && q("SELECT CONCAT_WS('|', nombre, encours, encours_precedent, creations, remboursements, controleur_id) FROM ticket_monnaie_inventaire WHERE id = '" + vC.corps.id + "'") === '3|2600|350|3050|800|' + U,
      vC.question + ' ' + inventaires());
    ok('C. Message « Inventaire validé » dans l\'écran ; plus de bouton « Valider » ; « Imprimer » visible ; aucune fenêtre', /Inventaire validé : 2 600 F, 3 ticket/.test(await texte(p, 'tmInvMessage'))
      && !(await ecran(p, "v.down('#tmInvValider').isVisible(true)")) && await ecran(p, "v.down('#tmInvImprimer').isVisible(true)") && (await fenetres(p)).length === 0, await texte(p, 'tmInvMessage'));
    const vD2 = await validerApi(p, AUJ, 2600, 'd2-' + SUFFIXE);
    ok('C. Double validation du jour (autre référence) : refusée, un seul inventaire', !vD2.success && /déjà validé/.test(vD2.msg || '') && inventaires() === '3/4', JSON.stringify(vD2));
    const ant = await calculer(p, '2021-06-01');
    const vAnt = await validerApi(p, '2021-06-01', ant.corps.encours, 'ant-' + SUFFIXE);
    ok('C. Date antérieure au dernier inventaire : calculée mais non validable (motif affiché, pas de bouton) ; validation refusée',
      ant.corps.success && ant.corps.validable === false && !(await ecran(p, "v.down('#tmInvValider').isVisible(true)")) && /postérieure au/.test(await texte(p, 'tmInvMessage'))
      && !vAnt.success && /postérieure au/.test(vAnt.msg || '') && inventaires() === '3/4', JSON.stringify(vAnt));

    /* ================= D : fige ================= */
    const ap1 = await lire(p, '../api/v1/tickets-monnaie/inventaires/' + vC.corps.id + '/apercu');
    const r1b = await rembourser(p, T1.numero, 300, 'r1b-' + SUFFIXE);
    const tA = Date.now();
    const ap2 = await lire(p, '../api/v1/tickets-monnaie/inventaires/' + vC.corps.id + '/apercu');
    const msAp = Date.now() - tA;
    const d = await calculer(p, AUJ);
    const ld = (await lignesEcran(p)).slice().sort().join(',');
    const doc = (ap2.tickets || [])[0];
    const lt = doc ? L.lireTicket(doc) : { paires: {} };
    const pj = JSON.stringify(lt.paires);
    ok('D. Après un remboursement de 300 sur T1 : l\'inventaire validé reste 2 600 F, T1 à 2 000 (écran et base)', r1b.success && r1b.soldeApres === 1700 && d.corps.valide === true
      && d.corps.encours === 2600 && ld === attenduL && q("SELECT encours FROM ticket_monnaie_inventaire WHERE id = '" + vC.corps.id + "'") === '2600'
      && q("SELECT solde FROM ticket_monnaie_inventaire_ligne WHERE inventaire_id = '" + vC.corps.id + "' AND numero = '" + T1.numero + "'") === '2000', JSON.stringify({ ld, e: d.corps.encours }));
    ok('D. Impression (aperçu) = inventaire validé : encours 2 600, 3 tickets, chaque ticket avec son solde, contrôleur',
      doc && n(val(lt.paires, /^Encours$/)) === 2600 && n(val(lt.paires, /^Tickets en cours$/)) === 3 && pj.includes(T1.numero) && pj.includes(T3.numero) && pj.includes(TY_NUM)
      && n(val(lt.paires, new RegExp('^' + T1.numero))) === 2000 && n(val(lt.paires, new RegExp('^' + T3.numero))) === 250, pj.slice(0, 500));
    ok('D. Réimpression identique, même après le remboursement (aperçu avant = après)', JSON.stringify(ap1.tickets) === JSON.stringify(ap2.tickets), '');
    ok('Délai de l\'aperçu d\'impression de l\'inventaire sous 2 s', msAp < 2000, msAp + ' ms');
    await L.vues.cliquer(p, ECRAN + ' #tmInvImprimer');
    await p.waitForTimeout(800);
    ok('D. Bouton « Imprimer l\'inventaire » : une demande pour cet inventaire, message dans l\'écran, aucune fenêtre', impressions.length === 1 && impressions[0] === vC.corps.id
      && /imprimé/.test(await texte(p, 'tmInvMessage')) && (await fenetres(p)).length === 0, JSON.stringify(impressions));
    const hist = await ecran(p, "v.down('#tmInvHistorique').getStore().getRange().map((r) => r.get('jour') + '=' + r.get('encours') + '/' + r.get('nombre'))");
    ok('D. Historique à l\'écran = base : aujourd\'hui 2 600 (3), hier 350 (1), 01/01/2020 0 (0)', JSON.stringify(hist) === JSON.stringify([AUJ + '=2600/3', HIER + '=350/1', '2020-01-01=0/0'])
      && q("SELECT GROUP_CONCAT(CONCAT(jour, '=', encours, '/', nombre) ORDER BY jour DESC) FROM ticket_monnaie_inventaire WHERE emplacement_id = '" + EMP + "'") === hist.join(','), JSON.stringify(hist));
    const repH = p.waitForResponse((x) => /\/tickets-monnaie\/inventaires\/[^/?]+(\?|$)/.test(x.url()), { timeout: 30000 });
    repH.catch(() => {});
    const idHist = await ecran(p, "v.down('#tmInvHistorique').getId()");
    await p.locator('#' + idHist + ' .x-grid-row').filter({ visible: true, hasText: fr(HIER) }).first().click();
    await repH;
    await p.waitForTimeout(700);
    ok('D. Clic sur l\'inventaire d\'hier dans l\'historique : figé, 350 F, TY seul ; date de l\'écran à hier',
      (await lignesEcran(p)).join(',') === TY_NUM + '=350' && sansEspaces(await texte(p, 'tmInvResume')).includes('Encours : 350 F')
      && await ecran(p, "Ext.Date.format(v.down('#tmInvDate').getValue(), 'Y-m-d')") === HIER, await texte(p, 'tmInvResume'));
    /* ergonomie */
    const ergo = await p.evaluate((e) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
      const vis = (c) => { const r = c.getEl().dom.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight + 1 && r.right <= window.innerWidth + 1; };
      return { barre: vis(v.down('#tmBarreInventaire')), grille: vis(v.down('#tmInvGrille')), alertes: vis(v.down('#tmInvAlertes')), historique: vis(v.down('#tmInvHistorique')),
        imprimer: vis(v.down('#tmInvImprimer')) }; }, ECRAN);
    ok('Ergonomie à 1 280 × 600 : barre, grille, alertes, historique et bouton « Imprimer » visibles', Object.values(ergo).every(Boolean), JSON.stringify(ergo));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sessL) { await sessL.b.close().catch(() => {}); }
    if (sess) { await sess.b.close().catch(() => {}); }
    try { nettoyerTout(); } catch (e) { ok('Nettoyage', false, e.message); }
    C.nettoyer();
    nettoyerCaisse();
    ok('Données du test retirées, paramètres remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE created_at >= '" + C.DEBUT + "' OR id LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM ticket_monnaie_inventaire WHERE emplacement_id = '" + EMP + "'") === '0'
      && q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID = '" + LECTEUR + "'") === '0' && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID IN ('" + ROLE_C + "', '" + ROLE_L + "')") === '0'
      && avantParams.every(([k, v]) => q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'") === v), '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
