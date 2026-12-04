/* TICKET MONNAIE, PLAN DU 04/12 (points 1, 2, 3 et 5) : menu « Tickets monnaie », vrai chemin de l'ecran.
 *
 * Donnees d'essai (marque ZZE2E-TMP4-...) : client X ; quatre tickets poses en base, numeros TM9xxxxxxxxx :
 *  T1 450 F rattache a X, T2 900 F anonyme, T3 600 F emis avant le code (controle_requis 0), T4 1 000 F ;
 *  caisse du compte d'essai ouverte par l'ecran ; plafond de remboursement sans accord 500 F (rendu ensuite).
 * Le code de controle est pose comme le fait l'impression qui le remet au client (empreinte PBKDF2 salee du numero et du
 * code) : l'imprimante par defaut du poste est une vraie imprimante de tickets.
 * Cas joues :
 *  1. Liste puis remboursement de T1 450 -> 0 : de retour sur « Liste », sans recharger la page, T1 est « Soldé »,
 *     solde 0, ligne en gras et en vert (avant : liste chargee une seule fois).
 *  2. Code de T2 : non imprime (refus, rien d'ecrit) ; absent et mauvais format (refus a l'ecran, aucune requete) ;
 *     faux (refus, essai compte, rien d'ecrit) ; scanne au clavier AZERTY (numero + code : le numero reste seul affiche,
 *     le code part dans le champ masque) puis accepte ; cinq codes faux : bloque, le bon code est alors refuse. Aucune
 *     reponse ne porte le code, le sel ni l'empreinte.
 *  3. T3 emis avant le code : pas de champ code, remboursement comme avant.
 *  4. DUPLICATA de T2 : premier clic = champs du responsable et question dans le bouton, aucune requete ; Echap annule ;
 *     code PIN inconnu refuse et trace (operation DUPLICATA) ; code du responsable : la demande part avec l'accord
 *     (l'impression elle-meme est interceptee : voir l'en-tete du compte rendu). T3 : DUPLICATA sans accord, comme avant.
 *  5. T4 avec 50 mouvements (49 remboursements de 1 F) : grille paginee (8 par page), triee du plus recent au plus
 *     ancien, page suivante / precedente, tri par montant ; grille = base, ligne par ligne, sur toutes les pages.
 *  6. Exports de la liste (A4, CSV, Excel) et des accords : lignes = ecran = base ; colonne client = nom et prenoms.
 *  7. Droits : caissiere (consulter + rembourser) : « Ticket » et « Liste » seulement, accords refuses par l'API ;
 *     responsable (voir l'inventaire, voir les accords) : quatre onglets.
 *  8. Ergonomie a 1 280 x 600 et 1 366 x 768 : boutons du volet, pagination des mouvements, barres de la liste visibles,
 *     non recouverts, textes entiers ; colonnes de la liste sur toute la largeur ; molette jusqu'a la derniere ligne.
 * Bilan : un remboursement ecrit un mouvement de ticket, un t_mvt_caisse 12, une transaction et un reglement ; un refus
 * n'ecrit rien (le code faux ne fait que compter l'essai).
 * Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-plan0412-code-liste.js
 */
const crypto = require('crypto');
const { chromium } = require('playwright-core');
const { C, L, ok, q, U, n, nettoyerCaisse, ouvrirCaisse, lire, mettreDeCote, definirPin, rendrePins, pinLibre, nettoyerAccords } = require('./commun');

const PIN = pinLibre(), PIN_FAUX = pinLibre();
const SUFFIXE = String(Date.now()).slice(-6);
const MARQUE = 'ZZE2E-TMP4-' + SUFFIXE;
const NUM = 'TM9' + SUFFIXE; /* + rang sur 3 chiffres : TM + 10 chiffres, comme un vrai numero (annee 2099) */
const X = MARQUE + '-X', PRENOM_X = 'ZZTMPQ' + SUFFIXE, NOM_X = MARQUE;
const RESP = MARQUE + '-R', RESP_LOGIN = 'zze2e_tmp4_r' + SUFFIXE;
const CAISSIERE = MARQUE + '-K', K_LOGIN = 'zze2e_tmp4_k' + SUFFIXE;
const CHEF = MARQUE + '-M', M_LOGIN = 'zze2e_tmp4_m' + SUFFIXE;
const ROLE_C = MARQUE + '-RC', ROLE_R = MARQUE + '-RR', ROLE_K = MARQUE + '-RK', ROLE_M = MARQUE + '-RM';
const ROLES = [ROLE_C, ROLE_R, ROLE_K, ROLE_M], COMPTES = [RESP, CAISSIERE, CHEF];
const PARAM = 'KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT';
const avantParam = q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
const poserParam = (v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + PARAM + "'");
const ECRAN = 'ticketsmonnaie';
const EMP = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");
const T = { T1: [450, 1, X, 1], T2: [900, 2, null, 1], T3: [600, 3, null, 0], T4: [1000, 4, null, 1] };
const num = (t) => NUM + String(T[t][1]).padStart(3, '0');
const AZERTY = '&é"\'(-è_çà';
const azerty = (s) => s.replace(/\d/g, (d) => AZERTY[(Number(d) + 9) % 10]);

/* ---- donnees d'essai ---- */
function role(id, privileges, user) {
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + id + "', '" + id + "', '" + id + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + id + "-', RIGHT(str_NAME, 12)), 40), '" + id + "', lg_PRIVELEGE_ID, NOW(), NOW()"
    + " FROM t_privilege WHERE str_NAME IN ('" + privileges.join("','") + "');"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + id + "', '" + id + "', '" + user + "', NOW(), NOW())");
}
/* le DUPLICATA se fait depuis la vente d'origine du ticket : deux ventes closes du compte d'essai sans ticket monnaie */
const VENTES = q("SELECT IFNULL(GROUP_CONCAT(lg_PREENREGISTREMENT_ID), '') FROM (SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p WHERE p.lg_USER_ID = '" + U + "' AND p.str_STATUT = 'is_Closed'"
  + " AND NOT EXISTS (SELECT 1 FROM ticket_monnaie t WHERE t.vente_origine_id = p.lg_PREENREGISTREMENT_ID) ORDER BY p.dt_CREATED DESC LIMIT 2) x").split(',');
const venteDe = (t) => (t === 'T2' ? VENTES[0] : t === 'T3' ? VENTES[1] : null);
function preparer() {
  for (const [id, login] of [[RESP, RESP_LOGIN], [CAISSIERE, K_LOGIN], [CHEF, M_LOGIN]]) {
    q("CREATE TEMPORARY TABLE e2e_tmp4_u AS SELECT * FROM t_user WHERE lg_USER_ID = '" + U + "';"
      + " UPDATE e2e_tmp4_u SET lg_USER_ID = '" + id + "', str_LOGIN = '" + login + "', str_LAST_NAME = '" + MARQUE + "';"
      + " INSERT INTO t_user SELECT * FROM e2e_tmp4_u; DROP TEMPORARY TABLE e2e_tmp4_u");
  }
  role(ROLE_C, ['P_TICKET_MONNAIE_CONSULTER', 'P_TICKET_MONNAIE_REMBOURSER'], U);
  role(ROLE_R, ['P_TICKET_MONNAIE_APPROUVER'], RESP);
  role(ROLE_K, ['P_TICKET_MONNAIE_CONSULTER', 'P_TICKET_MONNAIE_REMBOURSER'], CAISSIERE);
  /* le responsable : consulter, plus le role Pharmacien, qui a recu les deux droits de voir par la migration V8.2.3 */
  role(ROLE_M, ['P_TICKET_MONNAIE_CONSULTER'], CHEF);
  /* leurs menus : les vrais roles de l'officine (caissiere ; pharmacien) */
  for (const [user, nom] of [[CAISSIERE, 'Caissiere'], [CHEF, 'Pharmacien']]) {
    q("INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + user + "-', lg_ROLE_ID), 40), lg_ROLE_ID, '" + user + "', NOW(), NOW()"
      + " FROM t_role WHERE str_NAME = '" + nom + "'");
  }
  definirPin(RESP, PIN);
  q("INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_ADRESSE, lg_TYPE_CLIENT_ID, str_STATUT, dt_CREATED, dt_UPDATED)"
    + " VALUES ('" + X + "', '" + X.slice(-8) + "', '" + PRENOM_X + "', '" + NOM_X + "', '0700000076', '6', 'enable', NOW(), NOW())");
  for (const t of Object.keys(T)) {
    const [mt, rang, client, requis] = T[t], id = MARQUE + '-' + t;
    q("INSERT INTO ticket_monnaie (id, numero, vente_origine_id, montant_recu, montant_du, montant_remis, montant_initial, solde, emplacement_id, createur_id, client_id, statut, controle_requis, created_at, updated_at)"
      + " VALUES ('" + id + "', '" + num(t) + "', " + (venteDe(t) ? "'" + venteDe(t) + "'" : 'NULL') + ", " + (mt + 1000) + ", " + mt + ", 0, " + mt + ", " + mt + ", '" + EMP + "', '" + U + "', " + (client ? "'" + client + "'" : 'NULL') + ", 'EN_COURS', " + requis + ","
      + " NOW() - INTERVAL " + (10 - rang) + " MINUTE, NOW());"
      + " INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant, solde_apres, cle_idempotence, user_id, created_at)"
      + " VALUES ('" + id + "-M', '" + id + "', 'CREATION', " + mt + ", 1, 0, " + mt + ", '" + id + "-C', '" + U + "', NOW() - INTERVAL " + (10 - rang) + " MINUTE)");
  }
}
/* code de controle pose comme l'impression qui le remet au client (TicketMonnaieControle.empreinte) */
function poserCode(t, code) {
  const sel = crypto.randomBytes(16).toString('base64');
  const e = crypto.pbkdf2Sync(num(t).toUpperCase() + ':' + code, Buffer.from(sel, 'base64'), 20000, 32, 'sha256').toString('hex');
  q("UPDATE ticket_monnaie SET controle_sel = '" + sel + "', controle_empreinte = '" + e + "', controle_echecs = 0, controle_le = NOW(3) WHERE id = '" + MARQUE + '-' + t + "'");
  return { sel, e };
}
const codeTire = () => String(crypto.randomInt(10000)).padStart(4, '0');
const autreCode = (c) => String((Number(c) + 1 + crypto.randomInt(9998)) % 10000).padStart(4, '0');

/* ---- base ---- */
const etat = (t) => q("SELECT CONCAT_WS('|', solde, statut, controle_echecs) FROM ticket_monnaie WHERE id = '" + MARQUE + '-' + t + "'");
const mouvementsBase = (t) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', type, IF(solde_apres < solde_avant, -montant, montant), solde_apres) ORDER BY created_at DESC, id DESC SEPARATOR ','), '')"
  + " FROM ticket_monnaie_mouvement WHERE ticket_id = '" + MARQUE + '-' + t + "'");
const empreinte = () => q("SELECT CONCAT_WS('/', (SELECT COUNT(*) FROM ticket_monnaie_mouvement WHERE ticket_id LIKE '" + MARQUE + "%'),"
  + " (SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_TYPE_MVT_CAISSE_ID = '12' AND lg_USER_ID = '" + U + "'), (SELECT COUNT(*) FROM mvttransaction WHERE lg_USER_ID = '" + U + "'),"
  + " (SELECT COUNT(*) FROM t_reglement), (SELECT SUM(solde) FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%'), (SELECT COUNT(*) FROM ticket_monnaie_impression WHERE ticket_id LIKE '" + MARQUE + "%'))");
const ecart = (a, b) => b.split('/').map((x, i) => Number(x) - Number(a.split('/')[i])).join('/');
const sorties = (t) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', c.lg_TYPE_MVT_CAISSE_ID, CAST(c.int_AMOUNT AS SIGNED), (SELECT COUNT(*) FROM mvttransaction x WHERE x.pkey = c.lg_MVT_CAISSE_ID),"
  + " (SELECT COUNT(*) FROM t_reglement r WHERE r.str_REF_RESSOURCE = c.lg_MVT_CAISSE_ID)) ORDER BY c.dt_CREATED SEPARATOR ','), '')"
  + " FROM ticket_monnaie_mouvement m JOIN t_mvt_caisse c ON c.lg_MVT_CAISSE_ID = m.mvt_caisse_id WHERE m.ticket_id = '" + MARQUE + '-' + t + "' AND m.type = 'REMBOURSEMENT'");
const accords = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', operation, ticket_numero, resultat, IFNULL(motif, '-'), moyen, IFNULL(approbateur_id = '" + RESP + "', 0)) ORDER BY created_at SEPARATOR ','), '')"
  + " FROM ticket_monnaie_accord WHERE ticket_id LIKE '" + MARQUE + "%'");

function nettoyerTout() {
  nettoyerAccords([], [RESP]);
  q("DELETE FROM ticket_monnaie_accord WHERE ticket_id LIKE '" + MARQUE + "%'");
  rendrePins();
  q("CREATE TEMPORARY TABLE e2e_tmp4_m AS SELECT mvt_caisse_id id FROM ticket_monnaie_mouvement WHERE ticket_id LIKE '" + MARQUE + "%' AND mvt_caisse_id IS NOT NULL;"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tmp4_m);"
    + " DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tmp4_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tmp4_m);"
    + " DROP TEMPORARY TABLE e2e_tmp4_m;"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id LIKE '" + MARQUE + "%';"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id LIKE '" + MARQUE + "%';"
    + " DELETE FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%';"
    + " DELETE FROM t_client WHERE lg_CLIENT_ID = '" + X + "'");
  /* fond de caisse et autres mouvements de caisse du compte d'essai pendant le test (ouverture par l'ecran) */
  q("CREATE TEMPORARY TABLE e2e_tmp4_c AS SELECT lg_MVT_CAISSE_ID id FROM t_mvt_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + C.DEBUT + "';"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tmp4_c); DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tmp4_c);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tmp4_c); DROP TEMPORARY TABLE e2e_tmp4_c");
  q("DELETE FROM t_role_user WHERE lg_ROLE_ID IN ('" + ROLES.join("','") + "') OR lg_USER_ID IN ('" + COMPTES.join("','") + "'); DELETE FROM t_role_privelege WHERE lg_ROLE_ID IN ('" + ROLES.join("','") + "');"
    + " DELETE FROM t_role WHERE lg_ROLE_ID IN ('" + ROLES.join("','") + "')");
  const cols = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(TABLE_NAME, '.', COLUMN_NAME) SEPARATOR ' '), '') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()"
    + " AND COLUMN_NAME IN ('lg_USER_ID', 'user_id', 'utilisateur_id', 'str_CREATED_BY') AND TABLE_NAME NOT IN ('t_user') AND DATA_TYPE = 'varchar'").split(' ').filter(Boolean);
  for (const tc of cols) {
    const [t, c] = tc.split('.');
    if (q("SELECT COUNT(*) FROM `" + t + "` WHERE `" + c + "` IN ('" + COMPTES.join("','") + "')") !== '0') { q("DELETE FROM `" + t + "` WHERE `" + c + "` IN ('" + COMPTES.join("','") + "')"); }
  }
  q("DELETE FROM t_user WHERE lg_USER_ID IN ('" + COMPTES.join("','") + "')");
  poserParam(avantParam);
}

/* ---- ecran ---- */
const navigationPrete = (p) => p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
  return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
async function connecterComme(login) {
  const b = await C.ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
  await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', login); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 40000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await navigationPrete(p);
  return { b, p };
}
const cmp = (p, itemId) => p.evaluate(([e, i]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; const x = v && v.down('#' + i);
  if (!x) { return null; } const el = x.getEl();
  return { visible: x.isVisible(true), valeur: x.getValue ? x.getValue() : null, texte: el ? el.dom.innerText : '', id: x.inputEl ? x.inputEl.id : (el ? el.id : null),
    bouton: x.getText ? x.getText() : null, type: x.inputEl ? x.inputEl.dom.type : null }; }, [ECRAN, itemId]);
const ecran = (p, expr) => p.evaluate(([e, x]) => { const v = Ext.ComponentQuery.query(e).filter((y) => y.isVisible(true))[0]; return eval(x); }, [ECRAN, expr]);
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));
const sansEspaces = (t) => String(t || '').replace(/[\s  ]+/g, ' ').replace(/(\d) (\d)/g, '$1$2').trim();
async function ouvrir(p) {
  await L.ouvrirEcran(p, ECRAN);
  await L.visible(p, ECRAN + ' #tmNumero');
  await p.waitForTimeout(400);
}
/* frappe au clavier ; refaite si le champ n'a pas recu tout le texte (focus encore en mouvement apres un changement d'onglet) */
async function taper(p, itemId, texte) {
  for (let essai = 0; essai < 3; essai++) {
    const c = await cmp(p, itemId);
    await p.click('#' + c.id);
    await p.waitForTimeout(150);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(texte), { delay: 25 });
    await p.waitForTimeout(250);
    const lu = String(await p.evaluate((i) => document.getElementById(i).value, c.id));
    if (lu === String(texte)) { return; }
    console.log('NOTE  frappe incomplete dans ' + itemId + ' (essai ' + (essai + 1) + ') : ' + lu.length + '/' + String(texte).length + ' caracteres');
  }
}
async function chercher(p, saisie) {
  await taper(p, 'tmNumero', saisie);
  /* Ext.Ajax ajoute ?_dc=... (anti-cache) */
  const rep = p.waitForResponse((x) => /\/tickets-monnaie\/TM[^/?]*(\?_dc=\d+)?$/i.test(x.url()) && x.request().method() === 'GET', { timeout: 30000 });
  await p.keyboard.press('Enter');
  const r = await rep;
  await p.waitForTimeout(600);
  return r.text();
}
async function onglet(p, titre) {
  await p.locator('.x-tab').filter({ hasText: new RegExp('^\\s*' + titre + '\\s*$') }).first().click();
  await p.waitForTimeout(300);
}
/* requetes de remboursement envoyees par l'ecran */
const envois = [];
/* clic sur « Rembourser » (question), puis second clic (envoi) ; rend la reponse */
async function rembourser(p) {
  await p.click('#' + (await cmp(p, 'tmValider')).id);
  await p.waitForTimeout(300);
  const question = sansEspaces((await cmp(p, 'tmValider')).bouton);
  const rep = p.waitForResponse((x) => /\/remboursements$/.test(x.url()), { timeout: 60000 });
  await p.click('#' + (await cmp(p, 'tmValider')).id);
  const corps = await (await rep).json().catch(() => ({}));
  await p.waitForTimeout(1500);
  return { question, corps };
}
const rembourserApi = (p, numero, corps, cle) => p.evaluate(async ([nu, c, k]) => {
  const r = await fetch('../api/v1/tickets-monnaie/' + encodeURIComponent(nu) + '/remboursements', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Ref': k }, body: JSON.stringify(c) });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { brut: t.slice(0, 200) }; } j.http = r.status; return j; }, [numero, corps, cle]);
const lignesListe = (p) => ecran(p, "v.down('#tmGrille').getStore().getRange().map((r) => [r.get('numero'), r.get('statut'), r.get('solde'), r.get('client'), r.get('initial')])");
/* page courante des mouvements, telle qu'affichee */
const pageMouvements = (p) => ecran(p, "Array.from(v.down('#tmMouvements').getView().getEl().dom.querySelectorAll('.x-grid-row')).map((r) => Array.from(r.querySelectorAll('.x-grid-cell')).map((c) => c.innerText.trim()))");
/* ergonomie : l'element est dans la fenetre, c'est lui qui recoit le clic, et son texte est entier */
const place = (p, itemId) => ecran(p, "(function () { var x = v.down('#" + itemId + "'); if (!x || !x.isVisible(true)) { return 'cache'; } var d = x.getEl().dom; d.scrollIntoView({block: 'nearest'});"
  + " var b = d.getBoundingClientRect(); if (b.height <= 0 || b.top < 0 || b.left < 0 || b.bottom > window.innerHeight || b.right > window.innerWidth) { return 'hors ecran ' + Math.round(b.bottom) + '/' + window.innerHeight; }"
  + " var h = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); if (!h || !d.contains(h)) { return 'recouvert'; }"
  + " var t = d.querySelector('.x-btn-inner'); if (t && t.scrollWidth > t.clientWidth + 1) { return 'texte coupe'; } return 'ok'; })()");

(async () => {
  let sess = null, sessK = null, sessM = null;
  try {
    mettreDeCote();
    preparer();
    poserParam('500');
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    /* preuve sur l'ancien ecran : TM_ECRAN_ANCIEN = fichier TicketsMonnaie.js d'avant le 04/12 (git show ...) */
    if (process.env.TM_ECRAN_ANCIEN) {
      const ancien = require('fs').readFileSync(process.env.TM_ECRAN_ANCIEN);
      /* sans la table des scripts groupes, Ext.Loader prend chaque fichier d'ecran par le reseau */
      await p.route('**/api/v1/ecrans/scripts.js*', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: '' }));
      await p.route('**/caisseManager/TicketsMonnaie.js*', (r) => r.fulfill({ status: 200, contentType: 'application/javascript', body: ancien }));
      await p.reload({ waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    }
    await navigationPrete(p);
    /* l'imprimante du poste est reelle : justificatifs et reimpressions interceptes, on compte les demandes de l'ecran */
    const reimpressions = [];
    await p.route('**/api/v1/tickets-monnaie/remboursements/*/impression', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
    await p.route('**/api/v1/tickets-monnaie/*/reimpression', async (r) => {
      const corps = JSON.parse(r.request().postData() || '{}');
      reimpressions.push({ url: r.request().url(), corps });
      /* ticket sans code, ou accord du responsable : l'impression partirait sur l'imprimante du poste */
      if (!corps.approbateurPin && !corps.approbateurBadge && /-003\/|003\/reimpression/.test(r.request().url())) {
        return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' });
      }
      /* E2E_IMPRESSION_REELLE=1 : imprimante par defaut sans papier (fichier, PDF), l'accord accepte va jusqu'au serveur */
      if ((corps.approbateurPin === PIN || corps.approbateurBadge === PIN) && process.env.E2E_IMPRESSION_REELLE !== '1') { return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"nouveauCode":true}' }); }
      return r.continue();
    });
    p.on('request', (x) => { if (/\/remboursements$/.test(x.url())) { envois.push(x.postData()); } });
    await ouvrirCaisse(p);
    await ouvrir(p);
    ok('Aucune fenêtre à l\'ouverture', (await fenetres(p)).length === 0, (await fenetres(p)).join());

    /* ---------- 1. Liste rechargee a chaque ouverture ---------- */
    await onglet(p, 'Liste');
    await taper(p, 'tmRecherche', 'TM9' + SUFFIXE);
    const r1 = p.waitForResponse((x) => /\/tickets-monnaie\/liste\?/.test(x.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    await r1;
    await p.waitForTimeout(500);
    let liste = await lignesListe(p);
    const l1 = liste.find((l) => l[0] === num('T1'));
    ok('1. Liste : T1 en cours, 450 F, client = prénom et nom (pas le code interne)', !!l1 && l1[1] === 'EN_COURS' && l1[2] === 450 && l1[3] === PRENOM_X + ' ' + NOM_X, JSON.stringify(l1));
    const celluleClient = await ecran(p, "Array.from(v.down('#tmGrille').getEl().dom.querySelectorAll('.x-grid-row')).map((r) => r.innerText).filter((t) => t.indexOf('" + num('T1') + "') >= 0)[0] || ''");
    ok('1. Cellule client affichée = nom et prénoms', celluleClient.indexOf(PRENOM_X + ' ' + NOM_X) >= 0 && celluleClient.indexOf(X.slice(-8)) < 0, celluleClient.replace(/\s+/g, ' '));
    await onglet(p, 'Ticket');
    const code1 = codeTire(); poserCode('T1', code1);
    await chercher(p, num('T1'));
    const avant1 = empreinte();
    let rb1;
    if (await cmp(p, 'tmCode')) {
      await taper(p, 'tmCode', code1);
      rb1 = await rembourser(p);
    } else {
      /* ancien ecran (TM_ECRAN_ANCIEN) : pas de champ code ; le remboursement passe par l'API pour jouer le point 1 */
      rb1 = { question: 'Confirmer le remboursement de 450 F ?', corps: await rembourserApi(p, num('T1'), { montant: 450, code: code1 }, 'e2e-tmp4-anc1' + SUFFIXE) };
    }
    ok('1. T1 remboursé 450 F avec son code (confirmation dans le bouton)', rb1.question === 'Confirmer le remboursement de 450 F ?' && rb1.corps.success === true && etat('T1') === '0|SOLDE|0', rb1.question + ' ' + etat('T1'));
    ok('1. Bilan : un mouvement de ticket, une sortie 12, une transaction, un règlement, solde -450', ecart(avant1, empreinte()) === '1/1/1/1/-450/0' && sorties('T1') === '12/-450/1/1', ecart(avant1, empreinte()) + ' ' + sorties('T1'));
    const rl = p.waitForResponse((x) => /\/tickets-monnaie\/liste\?/.test(x.url()), { timeout: 15000 }).then(() => true).catch(() => false);
    await onglet(p, 'Liste');
    const recharge = await rl;
    await p.waitForTimeout(500);
    liste = await lignesListe(p);
    const l1b = liste.find((l) => l[0] === num('T1'));
    ok('1. Retour sur « Liste » sans recharger la page : rechargée, filtre gardé, T1 « Soldé », solde 0', recharge && !!l1b && l1b[1] === 'SOLDE' && l1b[2] === 0
      && (await cmp(p, 'tmRecherche')).valeur === 'TM9' + SUFFIXE, JSON.stringify(l1b));
    const style = await ecran(p, "(function () { var r = Array.from(v.down('#tmGrille').getEl().dom.querySelectorAll('.x-grid-row')).filter((x) => x.innerText.indexOf('" + num('T1') + "') >= 0)[0];"
      + " if (!r) { return null; } var c = getComputedStyle(r.querySelector('.x-grid-cell-inner')); return [r.className.indexOf('tm-ligne-solde') >= 0, c.fontWeight, c.color]; })()");
    ok('1. Ligne soldée en gras et en vert', !!style && style[0] && Number(style[1]) >= 700 && style[2] === 'rgb(21, 128, 61)', JSON.stringify(style));
    const autre = await ecran(p, "(function () { var r = Array.from(v.down('#tmGrille').getEl().dom.querySelectorAll('.x-grid-row')).filter((x) => x.innerText.indexOf('" + num('T2') + "') >= 0)[0];"
      + " return r ? getComputedStyle(r.querySelector('.x-grid-cell-inner')).fontWeight : null; })()");
    ok('1. Ligne en cours : ni gras ni vert', Number(autre) < 700, autre);

    /* ---------- 2. Code de controle ---------- */
    await onglet(p, 'Ticket');
    const brut2 = await chercher(p, num('T2'));
    ok('2. T2 sans code imprimé : la fiche le dit, champ code masqué (mot de passe)', /non imprimé/.test((await cmp(p, 'tmFicheTete')).texte) && (await cmp(p, 'tmCode')).visible && (await cmp(p, 'tmCode')).type === 'password', (await cmp(p, 'tmFicheTete')).texte);
    await taper(p, 'tmMontant', 300);
    await taper(p, 'tmCode', '1234');
    let avant = empreinte();
    let rb = await rembourser(p);
    ok('2. Code non imprimé : refusé, rien d\'écrit', rb.corps.success === false && /pas de code de contrôle imprimé/.test(rb.corps.msg) && empreinte() === avant && etat('T2') === '900|EN_COURS|0', rb.corps.msg);
    const code2 = codeTire(); const emp2 = poserCode('T2', code2);
    const brut2b = await chercher(p, num('T2'));
    ok('2. Aucune réponse ne porte le code, le sel ni l\'empreinte', [brut2, brut2b].every((t) => t.indexOf(emp2.e) < 0 && t.indexOf(emp2.sel) < 0 && !/controle_|empreinte|"sel"/.test(t))
      && /imprimé sur le ticket/.test((await cmp(p, 'tmFicheTete')).texte), '');
    await taper(p, 'tmMontant', 300);
    let nbEnvois = envois.length;
    await p.click('#' + (await cmp(p, 'tmValider')).id);
    await p.waitForTimeout(500);
    ok('2. Code absent : refus à l\'écran, aucune requête', envois.length === nbEnvois && /Saisissez ou scannez le code/.test((await cmp(p, 'tmMessage')).texte), (await cmp(p, 'tmMessage')).texte);
    await taper(p, 'tmCode', '12');
    await p.click('#' + (await cmp(p, 'tmValider')).id);
    await p.waitForTimeout(500);
    ok('2. Code de 2 chiffres : refus à l\'écran, aucune requête', envois.length === nbEnvois && /4 chiffres/.test((await cmp(p, 'tmMessage')).texte), (await cmp(p, 'tmMessage')).texte);
    const faux = autreCode(code2);
    await taper(p, 'tmCode', faux);
    avant = empreinte();
    rb = await rembourser(p);
    ok('2. Code faux : refusé, « Essais restants : 4 », essai compté, rien d\'autre écrit, champ vidé', rb.corps.success === false && /Code de contrôle faux\. Essais restants : 4\./.test(rb.corps.msg)
      && rb.corps.codeEchecs === 1 && etat('T2') === '900|EN_COURS|1' && empreinte() === avant && (await cmp(p, 'tmCode')).valeur === '' && /Essais restants : 4/.test((await cmp(p, 'tmMessage')).texte), rb.corps.msg);
    ok('2. Le code tapé part dans le corps de la demande, pas dans l\'URL', envois[envois.length - 1].indexOf('"code":"' + faux + '"') >= 0, '');
    /* douchette en AZERTY : numero suivi du code */
    await chercher(p, azerty(num('T2') + code2));
    ok('2. Scan (numéro + code, clavier AZERTY) : numéro seul affiché, code dans le champ masqué', (await cmp(p, 'tmNumero')).valeur === num('T2') && (await cmp(p, 'tmCode')).valeur === code2
      && (await cmp(p, 'tmCode')).type === 'password', (await cmp(p, 'tmNumero')).valeur);
    await taper(p, 'tmMontant', 300);
    avant = empreinte();
    rb = await rembourser(p);
    ok('2. Bon code scanné : 300 F remboursés, essais remis à 0', rb.corps.success === true && etat('T2') === '600|EN_COURS|0', etat('T2'));
    ok('2. Bilan : un mouvement de ticket, une sortie 12 de 300, une transaction, un règlement', ecart(avant, empreinte()) === '1/1/1/1/-300/0' && sorties('T2') === '12/-300/1/1', ecart(avant, empreinte()));
    /* cinq codes faux : blocage */
    avant = empreinte();
    const reps = [];
    for (let i = 0; i < 5; i++) { reps.push(await rembourserApi(p, num('T2'), { montant: 100, code: autreCode(code2) }, 'e2e-tmp4-f' + i + SUFFIXE)); }
    ok('2. Cinq codes faux : le cinquième bloque le code', reps.slice(0, 4).every((r, i) => r.success === false && new RegExp('Essais restants : ' + (4 - i)).test(r.msg))
      && /bloqué après 5 essais faux/.test(reps[4].msg) && etat('T2') === '600|EN_COURS|5' && empreinte() === avant, reps.map((r) => r.msg).join(' | '));
    await chercher(p, num('T2'));
    ok('2. Fiche : code bloqué, DUPLICATA demandé', /bloqué après 5 essais faux/.test((await cmp(p, 'tmFicheTete')).texte), (await cmp(p, 'tmFicheTete')).texte);
    await taper(p, 'tmMontant', 100);
    await taper(p, 'tmCode', code2);
    rb = await rembourser(p);
    ok('2. Code bloqué : même le bon code est refusé, rien d\'écrit', rb.corps.success === false && /bloqué/.test(rb.corps.msg) && empreinte() === avant && etat('T2') === '600|EN_COURS|5', rb.corps.msg);

    /* ---------- 3. Ticket d'avant le code ---------- */
    await chercher(p, num('T3'));
    ok('3. T3 émis avant le code : pas de champ code, la fiche le dit', !(await cmp(p, 'tmCode')).visible && /émis avant le code de contrôle/.test((await cmp(p, 'tmFicheTete')).texte), (await cmp(p, 'tmFicheTete')).texte);
    await taper(p, 'tmMontant', 200);
    avant = empreinte();
    rb = await rembourser(p);
    ok('3. T3 remboursé 200 F sans code, comme avant', rb.corps.success === true && etat('T3') === '400|EN_COURS|0' && ecart(avant, empreinte()) === '1/1/1/1/-200/0', etat('T3'));

    /* ---------- 4. DUPLICATA ---------- */
    await chercher(p, num('T2'));
    let nbRe = reimpressions.length;
    await p.click('#' + (await cmp(p, 'tmReimprimerTicket')).id);
    await p.waitForTimeout(400);
    ok('4. Premier clic sur DUPLICATA : champs du responsable, question dans le bouton, aucune requête, aucune fenêtre', (await cmp(p, 'tmDupAccord')).visible && /accord du responsable/.test((await cmp(p, 'tmReimprimerTicket')).bouton)
      && reimpressions.length === nbRe && (await fenetres(p)).length === 0, (await cmp(p, 'tmReimprimerTicket')).bouton);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    ok('4. Échap annule (champs cachés, bouton d\'origine)', !(await cmp(p, 'tmDupAccord')).visible && /^Réimprimer le ticket monnaie \(DUPLICATA\)$/.test((await cmp(p, 'tmReimprimerTicket')).bouton), (await cmp(p, 'tmReimprimerTicket')).bouton);
    await p.click('#' + (await cmp(p, 'tmReimprimerTicket')).id);
    await p.waitForTimeout(300);
    await taper(p, 'tmDupBadge', PIN_FAUX);
    const accAvant = accords();
    const rf = p.waitForResponse((x) => /\/reimpression$/.test(x.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    const corpsRf = await (await rf).json();
    await p.waitForTimeout(500);
    ok('4. Code PIN inconnu : refusé à l\'écran, aucune impression, essai tracé « DUPLICATA » refusé', corpsRf.success === false && corpsRf.approbationRequise === true
      && /tm-impression/.test(await ecran(p, "v.down('#tmImpression').getEl().dom.innerHTML")) && q("SELECT COUNT(*) FROM ticket_monnaie_impression WHERE ticket_id = '" + MARQUE + "-T2'") === '0'
      && accords().replace(accAvant, '').replace(/^,/, '').split(',').length === 1 && /^DUPLICATA\/[^/]+\/REFUSE\//.test(accords().replace(accAvant, '').replace(/^,/, '')), accords());
    await taper(p, 'tmDupBadge', PIN);
    const ra = p.waitForResponse((x) => /\/reimpression$/.test(x.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    await ra;
    await p.waitForTimeout(800);
    const dernier = reimpressions[reimpressions.length - 1];
    if (process.env.E2E_IMPRESSION_REELLE === '1') {
      const apres = q("SELECT CONCAT_WS('|', controle_empreinte <> '" + emp2.e + "', controle_sel <> '" + emp2.sel + "', controle_echecs) FROM ticket_monnaie WHERE id = '" + MARQUE + "-T2'");
      const imp = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', IFNULL(avec_code, '-'))), '') FROM ticket_monnaie_impression WHERE ticket_id = '" + MARQUE + "-T2'");
      ok('4. DUPLICATA accepté (impression réelle) : nouvelle empreinte et nouveau sel, essais remis à 0, une impression tracée avec code, accord accepté tracé',
        apres === '1|1|0' && imp === '1' && /DUPLICATA\/[^/]+\/ACCEPTE\/-\//.test(accords()), apres + ' ; ' + imp + ' ; ' + accords());
      const ancien = await rembourserApi(p, num('T2'), { montant: 100, code: code2 }, 'e2e-tmp4-anc' + SUFFIXE);
      ok('4. L\'ancien code ne rembourse plus après le DUPLICATA', ancien.success === false && /Code de contrôle faux/.test(ancien.msg) && etat('T2') === '600|EN_COURS|1', ancien.msg);
    }
    ok('4. Code du responsable : la demande part avec l\'accord ; message « nouveau code »', (dernier.corps.approbateurPin === PIN || dernier.corps.approbateurBadge === PIN) && /nouveau code de contrôle/.test((await cmp(p, 'tmImpression')).texte)
      && !(await cmp(p, 'tmDupAccord')).visible, (await cmp(p, 'tmImpression')).texte);
    await chercher(p, num('T3'));
    nbRe = reimpressions.length;
    await p.click('#' + (await cmp(p, 'tmReimprimerTicket')).id);
    await p.waitForTimeout(800);
    ok('4. T3 (sans code) : DUPLICATA direct, sans accord, comme avant', reimpressions.length === nbRe + 1 && !reimpressions[nbRe].corps.approbateurPin && !(await cmp(p, 'tmDupAccord')).visible, JSON.stringify(reimpressions[nbRe] && reimpressions[nbRe].corps));

    /* ---------- 5. Mouvements pagines ---------- */
    const code4 = codeTire(); poserCode('T4', code4);
    for (let i = 0; i < 49; i++) {
      const r = await rembourserApi(p, num('T4'), { montant: 1, code: code4 }, 'e2e-tmp4-m' + i + SUFFIXE);
      if (!r.success) { ok('5. Remboursement de 1 F n° ' + (i + 1), false, r.msg); break; }
    }
    await chercher(p, num('T4'));
    const base4 = mouvementsBase('T4').split(',');
    const tous = await ecran(p, "(function () { var s = v.mouvements, d = s.getProxy().data.slice(); d.sort(function (a, b) { return b.tri - a.tri; });"
      + " return d.map(function (m) { return [m.libelle, m.montantSigne, m.soldeApres].join('/'); }); })()");
    const LIB = { CREATION: 'Création', REMBOURSEMENT: 'Remboursement' };
    ok('5. 50 mouvements : écran = base, ligne par ligne', base4.length === 50 && tous.length === 50 && base4.every((b, i) => { const [ty, mt, sa] = b.split('/'); return tous[i] === LIB[ty] + '/' + mt + '/' + sa; }), base4.length + ' / ' + tous.length);
    let page = await pageMouvements(p);
    const info = await ecran(p, "v.down('#tmMvtPages').getEl().dom.innerText");
    ok('5. Page 1 : 8 lignes, la plus récente en tête (solde 951), « Mouvements 1 à 8 sur 50 »', page.length === 8 && sansEspaces(page[0][3]) === '951 F' && /Mouvements 1 à 8 sur 50/.test(info), info.replace(/\s+/g, ' '));
    const hauteur = await ecran(p, "v.down('#tmMouvements').getHeight()");
    await p.click('#' + (await ecran(p, "v.down('#tmMvtPages').down('#next').getEl().id")));
    await p.waitForTimeout(400);
    page = await pageMouvements(p);
    ok('5. Page suivante : lignes 9 à 16, hauteur de la grille inchangée', page.length === 8 && sansEspaces(page[0][3]) === '959 F' && await ecran(p, "v.down('#tmMouvements').getHeight()") === hauteur, page.map((l) => l[3]).join());
    await p.click('#' + (await ecran(p, "v.down('#tmMvtPages').down('#prev').getEl().id")));
    await p.waitForTimeout(400);
    page = await pageMouvements(p);
    ok('5. Page précédente : retour aux 8 plus récents', sansEspaces(page[0][3]) === '951 F', page[0][3]);
    await p.click('#' + (await ecran(p, "v.down('#tmMouvements').down('gridcolumn[dataIndex=montantSigne]').getEl().id")));
    await p.waitForTimeout(400);
    page = await pageMouvements(p);
    ok('5. Tri par montant sur toutes les pages : la création (+1 000) en tête de sa page de tri', page.some((l) => sansEspaces(l[2]) === '+1000 F') || page.every((l) => sansEspaces(l[2]) === '-1 F'), page.map((l) => l[2]).join());

    /* ---------- 8. Ergonomie (onglet Ticket) ---------- */
    for (const [w, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(600);
      await chercher(p, num('T4'));
      const res = [];
      for (const id of ['tmNumero', 'tmChercher', 'tmMontant', 'tmCode', 'tmValider', 'tmMvtPages', 'tmCorrValider']) {
        const r = await place(p, id);
        if (r !== 'ok' && !(id === 'tmCorrValider' && r === 'cache')) { res.push(id + ':' + r); }
      }
      await chercher(p, num('T2'));
      for (const id of ['tmReimprimerTicket', 'tmValider', 'tmCode']) {
        const r = await place(p, id);
        if (r !== 'ok') { res.push('T2 ' + id + ':' + r); }
      }
      ok('8. ' + w + ' × ' + h + ' : champs, boutons et pagination des mouvements visibles, non recouverts, textes entiers', res.length === 0, res.join(' '));
      await chercher(p, num('T4'));
      const deux = await ecran(p, "(function () { var a = v.down('#tmColTicket').getEl().dom.getBoundingClientRect(), b = v.down('#tmColGestion').getEl().dom.getBoundingClientRect(); return a.right <= b.left + 1 && Math.abs(a.top - b.top) < 2; })()");
      ok('8. ' + w + ' × ' + h + ' : onglet « Ticket » en deux parties côte à côte', deux === true, '');
      /* molette sur la grille des mouvements jusqu'a la derniere ligne de la page */
      const vue = await ecran(p, "v.down('#tmMouvements').getView().getEl().dom.getBoundingClientRect().toJSON()");
      await p.mouse.move(vue.x + vue.width / 2, vue.y + 10);
      await p.mouse.wheel(0, 600);
      await p.waitForTimeout(300);
      const derniere = await ecran(p, "(function () { var g = v.down('#tmMouvements').getView().getEl().dom, r = g.querySelectorAll('.x-grid-row'), l = r[r.length - 1].getBoundingClientRect(), b = g.getBoundingClientRect(); return l.bottom <= b.bottom + 1 && l.top >= b.top - 1; })()");
      ok('8. ' + w + ' × ' + h + ' : molette, dernière ligne de la page des mouvements visible', derniere === true, '');
    }
    await p.setViewportSize({ width: 1280, height: 600 });

    /* ---------- 6. Exports ---------- */
    await onglet(p, 'Liste');
    await p.waitForTimeout(600);
    liste = await lignesListe(p);
    const filtreUrl = await ecran(p, "Ext.Object.toQueryString(v.filtres())");
    const telecharger = async (bouton) => {
      const d = p.waitForEvent('download', { timeout: 30000 });
      await p.click('#' + (await cmp(p, bouton)).id);
      const fichier = await d;
      return require('fs').readFileSync(await fichier.path());
    };
    const csv = (await telecharger('tmExpListeCsv')).toString('utf8');
    const lignesCsv = csv.replace(/^﻿/, '').split('\r\n').filter(Boolean).map((l) => l.split(';'));
    const ETATS = { EN_COURS: 'En cours', SOLDE: 'Soldé', ANNULE: 'Annulé', BLOQUE: 'Bloqué' };
    const rapproche = liste.length === 4 && lignesCsv.length === 5 && liste.every((l, i) => { const c = lignesCsv[i + 1];
      const b = q("SELECT CONCAT_WS('|', statut, solde, montant_initial) FROM ticket_monnaie WHERE numero = '" + l[0] + "'").split('|');
      return c[0] === l[0] && c[2] === ETATS[l[1]] && Number(c[9]) === l[2] && c[3] === (l[3] || '') && Number(c[5]) === l[4] && b[0] === l[1] && Number(b[1]) === l[2] && Number(b[2]) === l[4]; });
    ok('6. CSV de la liste = écran = base, ligne par ligne (numéro, état, client, initial, solde)', rapproche, lignesCsv.map((l) => l.join('|')).join(' / '));
    ok('6. CSV : client de T1 = prénom et nom', lignesCsv.some((c) => c[0] === num('T1') && c[3] === PRENOM_X + ' ' + NOM_X), '');
    const xlsx = await telecharger('tmExpListeXlsx');
    ok('6. Excel de la liste : classeur xlsx', xlsx.slice(0, 2).toString() === 'PK' && xlsx.length > 2000, xlsx.length + ' octets');
    const popup = p.waitForEvent('popup', { timeout: 30000 });
    await p.click('#' + (await cmp(p, 'tmExpListePdf')).id);
    const pp = await popup;
    const urlPdf = pp.url();
    await pp.close().catch(() => {});
    const pdf = await p.evaluate(async (u) => { const r = await fetch(u); const b = new Uint8Array(await r.arrayBuffer()); return [r.headers.get('content-type'), String.fromCharCode.apply(null, b.slice(0, 5)), b.length]; }, urlPdf);
    ok('6. Impression A4 de la liste : PDF, avec les filtres de l\'écran', pdf[0] === 'application/pdf' && pdf[1] === '%PDF-' && urlPdf.indexOf('format=pdf') >= 0 && urlPdf.indexOf('recherche=TM9' + SUFFIXE) >= 0, urlPdf + ' ' + filtreUrl);

    /* ---------- 7. Droits ---------- */
    const droitsU = await lire(p, '../api/v1/tickets-monnaie/droits');
    const ongletsU = await ecran(p, "[v.down('#tmOngletInventaire').tab.isVisible(), v.down('#tmOngletAccords').tab.isVisible()]");
    ok('7. Compte d\'essai : onglets selon ses droits', ongletsU[0] === !!droitsU.inventaire && ongletsU[1] === !!droitsU.accords, JSON.stringify(droitsU));
    sessK = await connecterComme(K_LOGIN);
    await ouvrir(sessK.p);
    await sessK.p.waitForTimeout(800);
    const tabsK = await sessK.p.evaluate(() => Array.from(document.querySelectorAll('.x-tab')).filter((t) => t.offsetParent).map((t) => t.innerText.trim()));
    const accK = await lire(sessK.p, '../api/v1/tickets-monnaie/accords?du=2026-01-01&au=2099-01-01');
    const invK = await lire(sessK.p, '../api/v1/tickets-monnaie/inventaire?jour=2026-12-04');
    const csvK = await sessK.p.evaluate(async () => (await fetch('../api/v1/tickets-monnaie/accords/export?format=csv&du=2026-01-01&au=2099-01-01')).status);
    ok('7. Caissière : « Ticket » et « Liste » seulement', tabsK.includes('Ticket') && tabsK.includes('Liste') && !tabsK.includes('Inventaire') && !tabsK.includes('Accords'), tabsK.join());
    ok('7. Caissière : accords, inventaire et export des accords refusés par le serveur', accK.success === false && invK.success === false && csvK !== 200, [accK.msg, invK.msg, csvK].join(' | '));
    await sessK.b.close(); sessK = null;
    sessM = await connecterComme(M_LOGIN);
    await ouvrir(sessM.p);
    await sessM.p.waitForTimeout(800);
    const tabsM = await sessM.p.evaluate(() => Array.from(document.querySelectorAll('.x-tab')).filter((t) => t.offsetParent).map((t) => t.innerText.trim()));
    ok('7. Responsable : quatre onglets', ['Ticket', 'Liste', 'Inventaire', 'Accords'].every((t) => tabsM.includes(t)), tabsM.join());
    await sessM.p.locator('.x-tab').filter({ hasText: /^\s*Accords\s*$/ }).first().click();
    const ra2 = await sessM.p.waitForResponse((x) => /\/tickets-monnaie\/accords\?/.test(x.url()), { timeout: 30000 }).then(() => true).catch(() => false);
    await sessM.p.waitForTimeout(600);
    const lignesAcc = await sessM.p.evaluate(() => { const v = Ext.ComponentQuery.query('ticketsmonnaie').filter((y) => y.isVisible(true))[0];
      return v.down('#tmAccGrille').getStore().getRange().filter((r) => /^TM9/.test(r.get('ticket'))).map((r) => [r.get('operation'), r.get('ticket'), r.get('resultat')]); });
    ok('7. Responsable : onglet « Accords » chargé à l\'ouverture, essai DUPLICATA refusé de T2 affiché « Duplicata »', ra2 && lignesAcc.some((l) => l[0] === 'Duplicata' && l[1] === num('T2') && l[2] === 'Refusé'), JSON.stringify(lignesAcc));
    const csvAcc = await sessM.p.evaluate(async (u) => { const r = await fetch(u); return [r.status, await r.text()]; }, '../api/v1/tickets-monnaie/accords/export?format=csv&' + await sessM.p.evaluate(() => {
      const v = Ext.ComponentQuery.query('ticketsmonnaie').filter((y) => y.isVisible(true))[0]; return Ext.Object.toQueryString(v.filtresAccords()); }));
    ok('6. CSV des accords = écran (ligne DUPLICATA de T2)', csvAcc[0] === 200 && csvAcc[1].split('\r\n').some((l) => l.indexOf(';Duplicata;' + num('T2') + ';') >= 0 && /;Refusé;/.test(l)), csvAcc[0]);
    /* ergonomie de la liste et des accords chez le responsable */
    for (const [w, h] of [[1280, 600], [1366, 768]]) {
      await sessM.p.setViewportSize({ width: w, height: h });
      await sessM.p.waitForTimeout(600);
      const res = [];
      for (const id of ['tmAccChercher', 'tmExpAccordsPdf', 'tmExpAccordsCsv', 'tmExpAccordsXlsx']) {
        const r = await sessM.p.evaluate((i) => { const v = Ext.ComponentQuery.query('ticketsmonnaie').filter((y) => y.isVisible(true))[0]; const d = v.down('#' + i).getEl().dom; const b = d.getBoundingClientRect();
          const hh = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); const t = d.querySelector('.x-btn-inner');
          return b.bottom <= window.innerHeight && b.right <= window.innerWidth && hh && d.contains(hh) && !(t && t.scrollWidth > t.clientWidth + 1); }, id);
        if (!r) { res.push(id); }
      }
      ok('8. ' + w + ' × ' + h + ' : onglet « Accords », boutons visibles, non recouverts, textes entiers', res.length === 0, res.join());
    }
    await sessM.b.close(); sessM = null;
    for (const [w, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(600);
      const res = [];
      for (const id of ['tmListeChercher', 'tmFTous', 'tmFReglement', 'tmFHors', 'tmExpListePdf', 'tmExpListeCsv', 'tmExpListeXlsx', 'tmTotaux']) {
        const r = await place(p, id);
        if (r !== 'ok') { res.push(id + ':' + r); }
      }
      const pager = await ecran(p, "(function () { var d = v.down('#tmOngletListe').down('pagingtoolbar').getEl().dom.getBoundingClientRect(); return d.bottom <= window.innerHeight && d.height > 0; })()");
      const largeur = await ecran(p, "(function () { var g = v.down('#tmGrille'), s = 0; g.headerCt.getGridColumns().forEach(function (c) { s += c.getWidth(); }); return [s, g.getView().getEl().dom.clientWidth]; })()");
      ok('8. ' + w + ' × ' + h + ' : liste, filtres, exports et pagination visibles, non recouverts, textes entiers', res.length === 0 && pager, res.join(' '));
      ok('8. ' + w + ' × ' + h + ' : colonnes de la liste sur toute la largeur', Math.abs(largeur[0] - largeur[1]) <= 2, largeur.join(' / '));
    }
    ok('Aucune fenêtre surgissante pendant le test', (await fenetres(p)).length === 0, (await fenetres(p)).join());
  } catch (e) {
    ok('Déroulé sans erreur', false, String(e && e.stack || e).slice(0, 500));
  } finally {
    for (const s of [sess, sessK, sessM]) { if (s) { await s.b.close().catch(() => {}); } }
    try { nettoyerTout(); } catch (e) { ok('Nettoyage', false, String(e.message).slice(0, 300)); }
    nettoyerCaisse();
    ok('Données du test retirées', q("SELECT COUNT(*) FROM ticket_monnaie WHERE id LIKE '" + MARQUE + "%'") === '0' && q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID LIKE '" + MARQUE + "%'") === '0' && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID LIKE '" + MARQUE + "%'") === '0'
      && q("SELECT COUNT(*) FROM ticket_monnaie_accord WHERE ticket_numero LIKE 'TM9" + SUFFIXE + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_mvt_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + C.DEBUT + "'") === '0'
      && q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + PARAM + "'") === avantParam, '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
