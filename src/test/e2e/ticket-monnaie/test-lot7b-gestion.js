/* TICKET MONNAIE, LOT 7 (suite) : CORRECTION, BLOCAGE ET RATTACHEMENT PAR UN RESPONSABLE (vrai chemin de l'ecran).
 *
 * Ecran « Tickets monnaie », onglet Ticket, volet « Gestion du ticket (responsable) » ; confirmation dans le bouton,
 * Echap annule, aucune fenetre. Tickets d'essai : T1 500 et T2 800 du client X, A 300 et B 200 anonymes.
 *  1. T1 : motif absent refuse ; debit 120 (question dans le bouton, Echap n'ecrit rien) -> 380 ; debit > solde et
 *     credit au-dela du montant initial refuses (ecran et serveur) ; credit 120 citant le debit -> 500 ; debit 500 ->
 *     SOLDE ; meme reference rejouee : rien d'ecrit deux fois ; credit 50 -> EN_COURS.
 *  2. T2 : blocage (absent des tickets disponibles du client, non remboursable) ; debit 100 bloque -> reste BLOQUE ;
 *     deblocage -> EN_COURS ; historique relu sur la fiche.
 *  3. A : rattachement a la fiche du client Y (D5) ; une seconde fois refuse ; B : fiche inconnue refusee.
 *  4. Compte qui n'a que le droit de consulter : volet absent, appels refuses (droit manquant), rien d'ecrit.
 * Rapprochement : fiche du ticket = base = liste (solde, corrige) = inventaire (lignes, corrections du jour).
 * Bilan : exactement les mouvements CORRECTION attendus, aucun mouvement de caisse, aucun ticket cree.
 * Coherence : dette = initiale - utilises - rembourses +/- corrections = somme des soldes.
 * Lancement seul : node src/test/e2e/ticket-monnaie/test-lot7b-gestion.js
 */
const { chromium } = require('playwright-core');
const { C, L, ok, q, U, n, auJour, lire } = require('./commun');
const O = require('./utilisation-commun')('7G', { T1: ['X', 500, 1], T2: ['X', 800, 2] });
const { MARQUE, X, Y, NUM, NOM, etatTicket } = O;
/* plan du 04/12, point 3 : le client se lit par son nom et ses prenoms, plus par son code interne */
const nomX = NOM + 'X ' + MARQUE, nomY = NOM + 'Y ' + MARQUE;
const ECRAN = 'ticketsmonnaie';
const LECTEUR = MARQUE + '-L', L_LOGIN = 'zze2e_tm7g_l' + String(Date.now()).slice(-6), ROLE_L = MARQUE + '-RL';
const EMP = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");
const codeX = X.slice(-8), codeY = Y.slice(-8);

/* ---- donnees d'essai ---- */
function anonyme(nom, mt) {
  const id = MARQUE + '-' + nom;
  q("INSERT INTO ticket_monnaie (id, numero, montant_recu, montant_du, montant_remis, montant_initial, solde, emplacement_id, createur_id, client_id, statut, created_at, updated_at)"
    + " VALUES ('" + id + "', '" + NUM + nom + "', " + (mt + 1000) + ", " + mt + ", 0, " + mt + ", " + mt + ", '" + EMP + "', '" + U + "', NULL, 'EN_COURS', NOW() - INTERVAL 5 MINUTE, NOW());"
    + " INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant, solde_apres, cle_idempotence, user_id, created_at)"
    + " VALUES ('" + id + "-M', '" + id + "', 'CREATION', " + mt + ", 1, 0, " + mt + ", '" + id + "-C', '" + U + "', NOW() - INTERVAL 5 MINUTE)");
}
function droits() {
  /* le compte d'essai recoit consulter, corriger et rattacher (role d'essai) ; le lecteur, copie du compte, seulement consulter */
  q("INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT CONCAT('" + O.ROLE + "-', RIGHT(str_NAME, 8)), '" + O.ROLE + "', lg_PRIVELEGE_ID, NOW(), NOW()"
    + " FROM t_privilege WHERE str_NAME IN ('P_TICKET_MONNAIE_CONSULTER', 'P_TICKET_MONNAIE_CORRIGER', 'P_TICKET_MONNAIE_RATTACHER')");
  q("CREATE TEMPORARY TABLE e2e_tm7g_u AS SELECT * FROM t_user WHERE lg_USER_ID = '" + U + "';"
    + " UPDATE e2e_tm7g_u SET lg_USER_ID = '" + LECTEUR + "', str_LOGIN = '" + L_LOGIN + "', str_LAST_NAME = '" + MARQUE + "';"
    + " INSERT INTO t_user SELECT * FROM e2e_tm7g_u; DROP TEMPORARY TABLE e2e_tm7g_u");
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_L + "', '" + ROLE_L + "', '" + ROLE_L + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '" + ROLE_L + "', '" + ROLE_L + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege WHERE str_NAME = 'P_TICKET_MONNAIE_CONSULTER';"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_L + "', '" + ROLE_L + "', '" + LECTEUR + "', NOW(), NOW())");
  /* ses menus : les autres roles du compte d'essai (profil administrateur, sans les droits ticket monnaie) */
  q("INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(UUID(), 40), lg_ROLE_ID, '" + LECTEUR + "', NOW(), NOW()"
    + " FROM t_role_user WHERE lg_USER_ID = '" + U + "' AND lg_ROLE_ID <> '" + O.ROLE + "'");
}
function retirer() {
  try { q("DELETE FROM ticket_monnaie_blocage WHERE ticket_id LIKE '" + MARQUE + "%'"); } catch (e) { ok('Historique des blocages (table V8.0.7)', false, String(e.message).split('\n')[1]); }
  q("DELETE FROM t_role_user WHERE lg_ROLE_ID = '" + ROLE_L + "' OR lg_USER_ID = '" + LECTEUR + "'; DELETE FROM t_role_privelege WHERE lg_ROLE_ID IN ('" + ROLE_L + "', '" + O.ROLE + "');"
    + " DELETE FROM t_role WHERE lg_ROLE_ID = '" + ROLE_L + "'");
  /* traces du lecteur (journal de connexion, notifications) avant son compte */
  const cols = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(TABLE_NAME, '.', COLUMN_NAME) SEPARATOR ' '), '') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()"
    + " AND COLUMN_NAME IN ('lg_USER_ID', 'user_id', 'utilisateur_id', 'str_CREATED_BY') AND TABLE_NAME NOT IN ('t_user') AND DATA_TYPE = 'varchar'").split(' ').filter(Boolean);
  for (const tc of cols) {
    const [t, c] = tc.split('.');
    if (q("SELECT COUNT(*) FROM `" + t + "` WHERE `" + c + "` = '" + LECTEUR + "'") !== '0') { q("DELETE FROM `" + t + "` WHERE `" + c + "` = '" + LECTEUR + "'"); }
  }
  q("DELETE FROM t_user WHERE lg_USER_ID = '" + LECTEUR + "'");
}

/* ---- base ---- */
const corrections = (nom) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', montant, sens, solde_avant, solde_apres, user_id = '" + U + "', IFNULL(mvt_caisse_id, '-'), IFNULL(vente_id, '-'),"
  + " LEFT(cle_idempotence, 5), IFNULL(motif, '-')) ORDER BY created_at, id SEPARATOR ','), '') FROM ticket_monnaie_mouvement WHERE type = 'CORRECTION' AND ticket_id = '" + MARQUE + '-' + nom + "'");
const nbCorrections = () => q("SELECT COUNT(*) FROM ticket_monnaie_mouvement WHERE type = 'CORRECTION' AND ticket_id LIKE '" + MARQUE + "%'");
const nbMvtCaisse = () => q("SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_USER_ID IN ('" + U + "', '" + LECTEUR + "') AND dt_CREATED >= '" + C.DEBUT + "'");
const empreinte = () => q("SELECT CONCAT_WS('#', (SELECT COUNT(*) FROM ticket_monnaie_mouvement WHERE ticket_id LIKE '" + MARQUE + "%'),"
  + " (SELECT COUNT(*) FROM ticket_monnaie_blocage WHERE ticket_id LIKE '" + MARQUE + "%'), (SELECT COUNT(*) FROM ticket_monnaie_rattachement WHERE ticket_id LIKE '" + MARQUE + "%'),"
  + " (SELECT GROUP_CONCAT(CONCAT_WS('|', id, solde, statut, IFNULL(client_id, '-'), version) ORDER BY id) FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%'))");
const blocages = (nom) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', bloque, statut_avant, statut_apres, user_id = '" + U + "', motif) ORDER BY created_at, id SEPARATOR ','), '') FROM ticket_monnaie_blocage WHERE ticket_id = '" + MARQUE + '-' + nom + "'");
const rattachements = (nom) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', IFNULL(client_avant, '-'), client_apres, user_id = '" + U + "', motif) SEPARATOR ','), '') FROM ticket_monnaie_rattachement WHERE ticket_id = '" + MARQUE + '-' + nom + "'");
const client = (nom) => q("SELECT IFNULL(client_id, '-') FROM ticket_monnaie WHERE id = '" + MARQUE + '-' + nom + "'");

/* ---- ecran ---- */
const cmp = (p, itemId) => p.evaluate(([e, i]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; const x = v && v.down('#' + i);
  if (!x) { return null; } const el = x.getEl(); const b = el ? el.dom.getBoundingClientRect() : null;
  return { visible: x.isVisible(true), valeur: x.getValue ? x.getValue() : null, texte: el ? el.dom.innerText : '', id: x.inputEl ? x.inputEl.id : (el ? el.id : null),
    bouton: x.getText ? x.getText() : null, actif: !x.isDisabled(), dansEcran: !!b && b.height > 0 && b.bottom <= window.innerHeight && b.right <= window.innerWidth }; }, [ECRAN, itemId]);
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));
const sansEspaces = (t) => String(t || '').replace(/[\s  ]+/g, ' ').replace(/(\d) (\d)/g, '$1$2').trim();
const message = async (p) => sansEspaces((await cmp(p, 'tmMessage')).texte);
const fiche = async (p) => sansEspaces((await cmp(p, 'tmFiche')).texte);
async function voir(p, itemId) {
  await p.evaluate(([e, i]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; v.down('#' + i).getEl().dom.scrollIntoView({ block: 'center' }); }, [ECRAN, itemId]);
  await p.waitForTimeout(150);
}
/* saisie au clavier ; la valeur est relue et la saisie refaite si une touche s'est perdue */
async function taper(p, itemId, texte) {
  for (let essai = 0; essai < 3; essai++) {
    await voir(p, itemId);
    await p.click('#' + (await cmp(p, itemId)).id);
    await p.waitForTimeout(100);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(texte), { delay: 20 });
    await p.waitForTimeout(200);
    const v = (await cmp(p, itemId)).valeur;
    if (String(v === null || v === undefined ? '' : v) === String(texte)) { return; }
  }
}
async function cliquer(p, itemId) {
  await voir(p, itemId);
  await p.click('#' + (await cmp(p, itemId)).id);
  await p.waitForTimeout(300);
}
/* choix dans une liste deroulante, a la souris */
async function choisir(p, itemId, texte) {
  await voir(p, itemId);
  const trig = await p.evaluate(([e, i]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; const c = v.down('#' + i);
    const t = c.triggerEl ? c.triggerEl.first() : null; return t ? t.id : c.inputEl.id; }, [ECRAN, itemId]);
  await p.click('#' + trig, { timeout: 8000 }).catch(async (e) => {
    const etat = await p.evaluate(([e2, i, t]) => { const v = Ext.ComponentQuery.query(e2).filter((x) => x.isVisible(true))[0]; const c = v.down('#' + i); const d = document.getElementById(t);
      const r = (x) => { const b = x.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
      return { visible: c.isVisible(true), champ: r(c.getEl().dom), fleche: d ? r(d) : null, style: d ? getComputedStyle(d).display + '/' + getComputedStyle(d).visibility : null,
        gestion: r(v.down('#tmGestion').getEl().dom), fiche: r(v.down('#tmFiche').getEl().dom), corps: r(v.down('#tmOngletTicket').body.dom), numero: v.down('#tmNumero').getValue(), message: v.down('#tmMessage').getEl().dom.innerText }; }, [ECRAN, itemId, trig]);
    throw new Error('Flèche de ' + itemId + ' : ' + JSON.stringify(etat) + ' ; ' + e.message.split('\n')[0]);
  });
  await p.locator('.x-boundlist-item').filter({ visible: true, hasText: texte }).first().click();
  await p.waitForTimeout(250);
}
async function chercher(p, numero) {
  const rep = p.waitForResponse((x) => /\/tickets-monnaie\/[A-Z0-9]+(\?|$)/.test(x.url()) && x.request().method() === 'GET', { timeout: 30000 });
  await taper(p, 'tmNumero', numero);
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(500);
}
/* second clic du bouton (la question y est deja) : rend la reponse et la duree clic -> fiche relue */
async function confirmer(p, itemId, motifUrl) {
  const rep = p.waitForResponse((x) => motifUrl.test(x.url()) && x.request().method() === 'POST', { timeout: 30000 });
  const relu = p.waitForResponse((x) => /\/tickets-monnaie\/[A-Z0-9]+(\?|$)/.test(x.url()) && x.request().method() === 'GET', { timeout: 30000 }).catch(() => null);
  let t0 = 0;
  const surRequete = (x) => { if (motifUrl.test(x.url()) && x.method() === 'POST') { t0 = Date.now(); } };
  p.on('request', surRequete);
  await cliquer(p, itemId);
  const r = await rep;
  const t1 = Date.now();
  const corps = await r.json().catch(() => ({}));
  if (corps.success) { await relu; }
  const ms = Date.now() - t0;
  p.off('request', surRequete);
  delaisDetail.push((t1 - t0) + '+' + (Date.now() - t1));
  delaisEnreg.push(t1 - t0);
  await p.waitForTimeout(400);
  return { corps, ms };
}
const delaisDetail = [], delaisEnreg = [];
const api = (p, url, corps, cle) => p.evaluate(async ([u, c, k]) => {
  const h = { 'Content-Type': 'application/json' }; if (k) { h['X-Client-Ref'] = k; }
  const r = await fetch(u, { method: 'POST', headers: h, body: JSON.stringify(c) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { brut: t.slice(0, 200) }; } j.http = r.status; return j; }, [url, corps, cle]);
const url = (nom, quoi) => '../api/v1/tickets-monnaie/' + NUM + nom + '/' + quoi;

async function connecterComme(login) {
  const b = await C.ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', login); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 40000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
    return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
  return { b, p, erreurs };
}
async function ouvrir(p) {
  await L.ouvrirEcran(p, ECRAN);
  await L.visible(p, ECRAN + ' #tmNumero');
  await p.waitForTimeout(400);
}

(async () => {
  let sess = null, sessL = null;
  const delais = [];
  try {
    O.preparer();
    droits();
    ['T1', 'T2'].forEach(O.poserTicket);
    anonyme('A', 300);
    anonyme('B', 200);
    const caisse0 = nbMvtCaisse();
    sess = await connecterComme(C.ENV_E2E.LOGIN);
    const p = sess.p;
    await ouvrir(p);

    /* 1. T1 : corrections */
    await chercher(p, NUM + 'T1');
    const g = await cmp(p, 'tmGestion');
    ok('1. T1 : volet « Gestion du ticket » visible pour le responsable ; correction et blocage, pas de rattachement (ticket du client X)',
      !!g && g.visible && (await cmp(p, 'tmCorrection')).visible && (await cmp(p, 'tmBlocValider')).visible && !(await cmp(p, 'tmRattachement')).visible
      && (await fiche(p)).includes('Client : ' + nomX), await fiche(p));
    const e0 = empreinte();
    await choisir(p, 'tmCorrSens', 'Débit');
    await taper(p, 'tmCorrMontant', 120);
    await cliquer(p, 'tmCorrValider');
    ok('1. Motif absent : refusé à l\'écran, rien d\'écrit', /Le motif est obligatoire/.test(await message(p)) && empreinte() === e0, await message(p));
    await taper(p, 'tmGestMotif', 'Erreur de rendu E2E');
    await taper(p, 'tmCorrMontant', 120);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    const question = sansEspaces((await cmp(p, 'tmCorrValider')).bouton);
    const annulerVu = (await cmp(p, 'tmGestAnnuler')).visible;
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    ok('1. Premier appui : question dans le bouton « Confirmer la correction de -120 F ? » ; Échap la retire, rien d\'écrit, aucune fenêtre',
      question === 'Confirmer la correction de -120 F ?' && annulerVu && (await cmp(p, 'tmCorrValider')).bouton === 'Corriger' && empreinte() === e0
      && (await fenetres(p)).length === 0, question);
    await cliquer(p, 'tmCorrValider');
    const d1 = await confirmer(p, 'tmCorrValider', /\/corrections$/);
    delais.push(d1.ms);
    ok('1. Débit 120 confirmé : 500 → 380, EN_COURS ; un mouvement CORRECTION au débit, motif et auteur gardés, sans caisse ni vente',
      d1.corps.success === true && etatTicket('T1') === '380|EN_COURS' && corrections('T1') === '120/-1/500/380/1/-/-/CORR-/Erreur de rendu E2E', corrections('T1') + ' ' + JSON.stringify(d1.corps));
    ok('1. Fiche relue : solde 380, ligne « Correction -120 F » et son motif ; message de réussite',
      /Solde : 380 F/.test(await fiche(p)) && /Correction -120 F 380 F/.test(await fiche(p)) && /Erreur de rendu E2E/.test(await fiche(p)) && /Nouveau solde : 380 F/.test(await message(p)),
      (await fiche(p)) + ' | ' + await message(p));

    const e1 = empreinte();
    await choisir(p, 'tmCorrSens', 'Débit');
    await taper(p, 'tmGestMotif', 'Essai E2E');
    await taper(p, 'tmCorrMontant', 400);
    await cliquer(p, 'tmCorrValider');
    const refusEcran = await message(p);
    const refusDebit = await api(p, url('T1', 'corrections'), { sens: -1, montant: 400, motif: 'Essai' }, 'tm7g-d400-' + Date.now());
    const refusCredit = await api(p, url('T1', 'corrections'), { sens: 1, montant: 121, motif: 'Essai' }, 'tm7g-c121-' + Date.now());
    const refusMotif = await api(p, url('T1', 'corrections'), { sens: 1, montant: 10, motif: '  ' }, 'tm7g-m-' + Date.now());
    const sansCle = await api(p, url('T1', 'corrections'), { sens: 1, montant: 10, motif: 'Essai' });
    ok('1. Débit au-delà du solde refusé à l\'écran et par le serveur ; crédit au-delà du montant initial, motif blanc et demande sans référence refusés ; rien d\'écrit',
      /dépasse le solde du ticket \(380 F\)/.test(refusEcran) && refusDebit.success === false && /débit dépasse le solde/i.test(refusDebit.msg)
      && refusCredit.success === false && /montant initial/.test(refusCredit.msg) && refusMotif.success === false && sansCle.success === false && empreinte() === e1,
      [refusEcran, refusDebit.msg, refusCredit.msg, refusMotif.msg, sansCle.msg].join(' | '));

    /* credit qui cite le debit corrige */
    const idDebit = q("SELECT id FROM ticket_monnaie_mouvement WHERE type = 'CORRECTION' AND ticket_id = '" + MARQUE + "-T1'");
    await choisir(p, 'tmCorrSens', 'Crédit');
    await choisir(p, 'tmCorrOrigine', 'Correction -120');
    await taper(p, 'tmGestMotif', 'Annule la correction precedente');
    await taper(p, 'tmCorrMontant', 120);
    await cliquer(p, 'tmCorrValider');
    const q2 = sansEspaces((await cmp(p, 'tmCorrValider')).bouton);
    const d2 = await confirmer(p, 'tmCorrValider', /\/corrections$/);
    delais.push(d2.ms);
    ok('1. Crédit 120 citant le débit : 380 → 500, le mouvement garde la référence du mouvement corrigé',
      q2 === 'Confirmer la correction de +120 F ?' && etatTicket('T1') === '500|EN_COURS'
      && q("SELECT COUNT(*) FROM ticket_monnaie_mouvement WHERE type = 'CORRECTION' AND sens = 1 AND mouvement_origine_id = '" + idDebit + "'") === '1', q2 + ' ' + etatTicket('T1'));
    const origineAilleurs = await api(p, url('T1', 'corrections'), { sens: -1, montant: 5, motif: 'Essai', mouvementOrigineId: MARQUE + '-T2-M' }, 'tm7g-o-' + Date.now());
    ok('1. Mouvement corrigé d\'un autre ticket : refusé', origineAilleurs.success === false && /n'appartient pas/.test(origineAilleurs.msg), origineAilleurs.msg);

    /* jusqu'a 0 puis credit : statuts */
    const cle0 = 'tm7g-z-' + Date.now();
    const z = await api(p, url('T1', 'corrections'), { sens: -1, montant: 500, motif: 'Ticket perdu' }, cle0);
    const etatZero = etatTicket('T1');
    const zBis = await api(p, url('T1', 'corrections'), { sens: -1, montant: 500, motif: 'Ticket perdu' }, cle0);
    ok('1. Débit de tout le solde : 0, SOLDE ; la même référence rejouée rend le même résultat sans rien écrire',
      z.success === true && etatZero === '0|SOLDE' && zBis.success === true && zBis.rejoue === true && zBis.mouvementId === z.mouvementId && nbCorrections() === '3',
      etatZero + ' ' + nbCorrections() + ' ' + corrections('T1') + ' ' + z.mouvementId + ' ' + JSON.stringify(zBis).slice(0, 200));
    await chercher(p, NUM + 'T1');
    await choisir(p, 'tmCorrSens', 'Crédit');
    await taper(p, 'tmGestMotif', 'Ticket retrouve');
    await taper(p, 'tmCorrMontant', 50);
    await cliquer(p, 'tmCorrValider');
    const d3 = await confirmer(p, 'tmCorrValider', /\/corrections$/);
    delais.push(d3.ms);
    ok('1. Crédit 50 sur un ticket soldé : EN_COURS, solde 50', d3.corps.success === true && etatTicket('T1') === '50|EN_COURS', etatTicket('T1'));

    /* 2. T2 : blocage */
    await chercher(p, NUM + 'T2');
    await taper(p, 'tmGestMotif', 'Contestation E2E');
    await cliquer(p, 'tmBlocValider');
    const qb = (await cmp(p, 'tmBlocValider')).bouton;
    const db = await confirmer(p, 'tmBlocValider', /\/blocage$/);
    delais.push(db.ms);
    const dispo = await lire(p, '../api/v1/tickets-monnaie/disponibles?clientId=' + encodeURIComponent(X));
    ok('2. Blocage : question « Confirmer le blocage du ticket ? », T2 BLOQUE solde 800 inchangé, historique écrit et relu, bouton « Débloquer le ticket »',
      qb === 'Confirmer le blocage du ticket ?' && db.corps.success === true && etatTicket('T2') === '800|BLOQUE' && blocages('T2') === '1/EN_COURS/BLOQUE/1/Contestation E2E'
      && /Bloqué/.test(await fiche(p)) && /Blocage EN_COURS → BLOQUE/.test(await fiche(p)) && (await cmp(p, 'tmBlocValider')).bouton === 'Débloquer le ticket'
      && !(await cmp(p, 'tmRembourser')).visible, blocages('T2') + ' | ' + await fiche(p));
    ok('2. Ticket bloqué absent de la monnaie disponible du client (vente) : seul T1 (50)', dispo.total === 50 && (dispo.tickets || []).length === 1 && dispo.tickets[0].numero === NUM + 'T1', JSON.stringify(dispo));
    const reBloque = await api(p, url('T2', 'blocage'), { bloquer: true, motif: 'x' });
    ok('2. Bloquer un ticket déjà bloqué : refusé', reBloque.success === false && /déjà bloqué/.test(reBloque.msg), reBloque.msg);
    await taper(p, 'tmGestMotif', 'Retenue pendant la contestation');
    await choisir(p, 'tmCorrSens', 'Débit');
    await taper(p, 'tmCorrMontant', 100);
    await cliquer(p, 'tmCorrValider');
    const d4 = await confirmer(p, 'tmCorrValider', /\/corrections$/);
    ok('2. Correction d\'un ticket bloqué : 800 → 700, reste BLOQUE', d4.corps.success === true && etatTicket('T2') === '700|BLOQUE', etatTicket('T2'));
    await taper(p, 'tmGestMotif', 'Contestation levee');
    await cliquer(p, 'tmBlocValider');
    const qd = (await cmp(p, 'tmBlocValider')).bouton;
    const dd = await confirmer(p, 'tmBlocValider', /\/blocage$/);
    delais.push(dd.ms);
    const dispo2 = await lire(p, '../api/v1/tickets-monnaie/disponibles?clientId=' + encodeURIComponent(X));
    ok('2. Déblocage : EN_COURS, solde 700 ; deux lignes d\'historique ; de nouveau disponible (50 + 700)',
      qd === 'Confirmer le déblocage du ticket ?' && dd.corps.success === true && etatTicket('T2') === '700|EN_COURS'
      && blocages('T2') === '1/EN_COURS/BLOQUE/1/Contestation E2E,0/BLOQUE/EN_COURS/1/Contestation levee' && /Déblocage BLOQUE → EN_COURS/.test(await fiche(p)) && dispo2.total === 750,
      blocages('T2') + ' ' + JSON.stringify(dispo2));

    /* 3. rattachement (D5) */
    await chercher(p, NUM + 'A');
    ok('3. A anonyme : « Client : anonyme », ligne de rattachement visible', /Client : anonyme/.test(await fiche(p)) && (await cmp(p, 'tmRattachement')).visible, await fiche(p));
    const e3 = empreinte();
    await taper(p, 'tmRattClient', codeY);
    await cliquer(p, 'tmRattValider');
    ok('3. Rattachement sans motif : refusé, rien d\'écrit', /Le motif est obligatoire/.test(await message(p)) && empreinte() === e3, await message(p));
    await taper(p, 'tmGestMotif', 'Client revenu avec son ticket');
    await cliquer(p, 'tmRattValider');
    const qr = (await cmp(p, 'tmRattValider')).bouton;
    const dr = await confirmer(p, 'tmRattValider', /\/rattachement$/);
    delais.push(dr.ms);
    ok('3. Rattachement à la fiche de Y : question dans le bouton, client posé, historique (avant : aucun) écrit et relu, ligne de rattachement retirée',
      qr === 'Confirmer le rattachement à la fiche ' + codeY + ' ?' && dr.corps.success === true && client('A') === Y && rattachements('A') === '-/' + Y + '/1/Client revenu avec son ticket'
      && (await fiche(p)).includes('Client : ' + nomY) && new RegExp('Rattachement\\s+' + nomY).test(await fiche(p)) && !(await cmp(p, 'tmRattachement')).visible,
      rattachements('A') + ' | ' + await fiche(p));
    const reRatt = await api(p, url('A', 'rattachement'), { client: codeX, motif: 'Essai' });
    const inconnu = await api(p, url('B', 'rattachement'), { client: 'ZZ' + Date.now(), motif: 'Essai' });
    const dispoY = await lire(p, '../api/v1/tickets-monnaie/disponibles?clientId=' + encodeURIComponent(Y));
    ok('3. Ticket déjà rattaché : ne change pas de client ; fiche inconnue refusée (B reste anonyme) ; A disponible pour Y (300)',
      reRatt.success === false && client('A') === Y && inconnu.success === false && client('B') === '-' && dispoY.total === 300,
      [reRatt.msg, inconnu.msg, JSON.stringify(dispoY)].join(' | '));

    /* 4. le lecteur (consulter seulement) */
    const e4 = empreinte();
    sessL = await connecterComme(L_LOGIN);
    await ouvrir(sessL.p);
    await chercher(sessL.p, NUM + 'B');
    const rl = [await api(sessL.p, url('B', 'corrections'), { sens: 1, montant: 5, motif: 'x' }, 'tm7g-l-' + Date.now()),
      await api(sessL.p, url('B', 'rattachement'), { client: codeX, motif: 'x' }), await api(sessL.p, url('B', 'blocage'), { bloquer: true, motif: 'x' })];
    const gl = await cmp(sessL.p, 'tmGestion');
    ok('4. Compte « consulter » : volet de gestion absent ; correction, rattachement et blocage refusés (403, droit manquant) ; rien d\'écrit',
      !!gl && !gl.visible && /Client : anonyme/.test(await fiche(sessL.p)) && rl.every((x) => x.http === 403 && /Droit manquant/.test(x.msg)) && empreinte() === e4,
      rl.map((x) => x.http + ' ' + x.msg).join(' | ') + ' ; volet ' + JSON.stringify(gl) + ' ; ' + (await fiche(sessL.p)).slice(0, 120) + ' ; ' + (empreinte() === e4 ? 'base inchangée' : 'base changée'));
    await sessL.b.close(); sessL = null;

    /* rapprochement : fiche = base = liste = inventaire */
    const liste = await lire(p, '../api/v1/tickets-monnaie/liste?du=' + auJour() + '&au=' + auJour() + '&dateSur=MOUVEMENT&recherche=' + NUM + '&limit=50');
    const parNum = {}; (liste.data || []).forEach((l) => { parNum[l.numero] = l; });
    const base = (nom) => q("SELECT CONCAT_WS('|', t.solde, IFNULL(SUM(CASE WHEN m.type = 'CORRECTION' THEN m.sens * m.montant END), 0)) FROM ticket_monnaie t LEFT JOIN ticket_monnaie_mouvement m ON m.ticket_id = t.id WHERE t.id = '" + MARQUE + '-' + nom + "' GROUP BY t.id");
    const detail = {};
    for (const nom of ['T1', 'T2', 'A', 'B']) { detail[nom] = ((await lire(p, '../api/v1/tickets-monnaie/' + NUM + nom)).data || {}).solde; }
    const inv = await lire(p, '../api/v1/tickets-monnaie/inventaire?jour=' + auJour());
    const ligneInv = {}; (inv.lignes || []).forEach((l) => { ligneInv[l.numero] = l.solde; });
    const corrJour = n(q("SELECT IFNULL(SUM(m.sens * m.montant), 0) FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE m.type = 'CORRECTION' AND t.emplacement_id = '" + EMP + "' AND m.created_at >= CURDATE()"));
    const ecarts = ['T1', 'T2', 'A', 'B'].filter((nom) => { const [s, c] = base(nom).split('|').map(Number); const l = parNum[NUM + nom] || {};
      return !(detail[nom] === s && l.solde === s && n(l.corrige) === c && ligneInv[NUM + nom] === s); });
    ok('Rapprochement : solde et corrections de chaque ticket identiques sur la fiche, en base, dans la liste et dans l\'inventaire ; corrections du jour de l\'inventaire = base',
      ecarts.length === 0 && n(inv.corrections) === corrJour, JSON.stringify({ ecarts, detail, liste: parNum, inv: ligneInv, corrInv: inv.corrections, corrJour }).slice(0, 700));

    /* coherence et bilan */
    const dette = q("SELECT CONCAT_WS('|', SUM(t.solde), SUM(t.montant_initial) - IFNULL((SELECT SUM(CASE WHEN m.type IN ('UTILISATION', 'REMBOURSEMENT') THEN m.montant WHEN m.type = 'CORRECTION' THEN -m.sens * m.montant ELSE 0 END)"
      + " FROM ticket_monnaie_mouvement m WHERE m.ticket_id LIKE '" + MARQUE + "%'), 0)) FROM ticket_monnaie t WHERE t.id LIKE '" + MARQUE + "%'");
    ok('Cohérence : dette = créés − utilisés − remboursés ± corrections = somme des soldes (50 + 700 + 300 + 200 = 1 250)', dette === '1250|1250', dette);
    ok('Bilan : 5 corrections (T1 : -120, +120, -500, +50 ; T2 : -100), 2 blocages, 1 rattachement ; aucun mouvement de caisse, aucun ticket créé',
      nbCorrections() === '5' && q("SELECT COUNT(*) FROM ticket_monnaie_blocage WHERE ticket_id LIKE '" + MARQUE + "%'") === '2'
      && q("SELECT COUNT(*) FROM ticket_monnaie_rattachement WHERE ticket_id LIKE '" + MARQUE + "%'") === '1' && nbMvtCaisse() === caisse0 && O.nbTicketsCrees() === '0',
      [nbCorrections(), nbMvtCaisse(), caisse0, O.nbTicketsCrees()].join(' / '));
    ok('Délais : chaque opération confirmée, depuis l\'envoi jusqu\'à la fiche relue, sous 3 s', delais.every((d) => d < 3000), delais.join(', ') + ' ms (enregistrement + relecture : ' + delaisDetail.join(', ') + ')');
    /* la lecture verrouillee du ticket ne doit toucher que le ticket : une jointure vers les ventes sans index
       (jeux de caracteres differents) parcourait et verrouillait toutes les ventes, 1,6 s par operation */
    ok('Délais : enregistrement serveur (requête → réponse) de chaque opération sous 800 ms', delaisEnreg.length >= 6 && delaisEnreg.every((d) => d < 800), delaisEnreg.join(', ') + ' ms');
    ok('Ergonomie 1 280 × 600 : aucune fenêtre ouverte pendant les opérations', (await fenetres(p)).length === 0, '');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sessL) { await sessL.b.close().catch(() => {}); }
    if (sess) { await sess.b.close().catch(() => {}); }
    try { retirer(); } catch (e) { ok('Nettoyage des blocages et du lecteur', false, e.message); }
    try { O.nettoyerTout(); } catch (e) { ok('Nettoyage des tickets', false, e.message); }
    try { O.retirerClients(); } catch (e) { ok('Nettoyage des clients', false, e.message); }
    ok('Données du test retirées', q("SELECT COUNT(*) FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%'") === '0' && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID = '" + LECTEUR + "'") === '0' && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID IN ('" + O.ROLE + "', '" + ROLE_L + "')") === '0'
      && q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + O.PARAM + "'") === O.avantParam, '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
