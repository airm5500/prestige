/* TICKET MONNAIE : OUTILS DES TESTS D'UTILISATION (lot 6 et suivants).
 * Clients d'essai X et Y, tickets d'essai poses en base et rattaches (marque), role portant le droit d'utiliser,
 * parametre d'utilisation ; ecran de vente : client associe, bandeau « Monnaie disponible », case « Utiliser », montant
 * recu, « TERMINER LA VENTE ». `code` distingue les marques des tests (ZZE2E-TM<code>-...) ; T : { nom: ['X' ou 'Y', montant, rang] }.
 */
const { C, L, q, U, ajouter, poster } = require('./commun');

module.exports = function outils(code, T) {
  const PARAM = 'KEY_TICKET_MONNAIE_UTILISATION_ACTIF';
  const avantParam = q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
  const poser = (v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + PARAM + "'");
  const SUFFIXE = String(Date.now()).slice(-6);
  const MARQUE = 'ZZE2E-TM' + code + '-' + SUFFIXE;
  const ROLE = MARQUE + '-RU';
  const X = MARQUE + '-X', Y = MARQUE + '-Y', NOM = 'ZZTMLOT' + code + SUFFIXE;
  const NUM = 'ZT' + code + SUFFIXE;
  const ventesDuTest = [];
  const VCTR = "testextjs.app.getController('VenteCtr')";

  function preparer() {
    q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE + "', '" + ROLE + "', '" + ROLE + "', 'CUSTOMER', 'enable', NOW(), NOW());"
      + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '" + ROLE + "', '" + ROLE + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege WHERE str_NAME = 'P_TICKET_MONNAIE_UTILISER';"
      + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE + "', '" + ROLE + "', '" + U + "', NOW(), NOW())");
    for (const [id, prenom] of [[X, NOM + 'X'], [Y, NOM + 'Y']]) {
      q("INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_ADRESSE, lg_TYPE_CLIENT_ID, str_STATUT, dt_CREATED, dt_UPDATED)"
        + " VALUES ('" + id + "', '" + id.slice(-8) + "', '" + prenom + "', '" + MARQUE + "', '0700000076', '6', 'enable', NOW(), NOW());"
        + " INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, lg_CLIENT_ID, str_STATUT, dt_CREATED) VALUES ('" + id + "-cpt', '" + id + "', 'enable', NOW())");
    }
  }
  /* tickets d'essai : rattaches a un client, en cours, du plus ancien (T1) au plus recent */
  function poserTicket(nom) {
    const [qui, mt, rang] = T[nom]; const client = qui === 'Y' ? Y : X;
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
    q("CREATE TEMPORARY TABLE e2e_tmx_t AS SELECT id FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%' OR vente_origine_id IN (" + v + ") OR (createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "');"
      + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tmx_t);"
      + " DELETE FROM ticket_monnaie_rattachement WHERE ticket_id IN (SELECT id FROM e2e_tmx_t);"
      + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tmx_t) OR vente_id IN (" + v + ");"
      + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tmx_t);"
      + " DROP TEMPORARY TABLE e2e_tmx_t");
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
  return { PARAM, avantParam, poser, MARQUE, ROLE, X, Y, NOM, NUM, T, ventesDuTest, VCTR, preparer, poserTicket, etatTicket, utilisations, nbMouvements,
    nbMvtTicketCaisse, nbTicketsCrees, reglements, traceVente, nettoyerTout, retirerClients, venteEnCours, fenetres, nouvelleVente, fermerMessages, associer,
    bandeau, extra, clicUtiliser, taperRecu, terminer };
};
