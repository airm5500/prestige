/* DEMANDE DU 01/12/2026 : NUMERO DE BL A L'IMPORT D'UNE COMMANDE (LOT A) ET IMPORT DE BL EN MASSE (LOT B).
 *
 * Parcours par les ecrans (Commandes en cours), comptes e2e (profil change le temps du test) et e2e-sa (super
 * administrateur). La base ne sert qu'a preparer et a controler.
 *
 * Lot A, « IMPORTER UNE COMMANDE » :
 *  - DPCI d'un seul BL : la commande recoit le numero (colonne I) ; liste « N° BL » = base ; « Créer BL » propose ce
 *    numero ; le BL cree porte ce numero (rapprochement fichier / liste / fenetre / BL / base) ;
 *  - DPCI de deux BL : une commande sans numero, le message le dit ;
 *  - COPHARMED, TEDIS, CIP_QTE : meme commande qu'avant (lignes = fichier) ; numero vide et « Créer BL » vide pour TEDIS et
 *    CIP_QTE ; COPHARMED porte depuis le plan du 15/12 le numero de la colonne B, propose par « Créer BL ».
 * Droit (lot B) : administrateur, pharmacien et profil ordinaire ne voient pas « IMPORTER DES BL » et recoivent 403 sur
 *  les deux routes appelees directement ; l'administrateur ne peut pas accorder le droit (route directe) et ne le voit
 *  pas au catalogue ; le super administrateur l'accorde a un profil par l'ecran des profils (le profil importe), puis
 *  le retire (refus de nouveau).
 * Lot B, « IMPORTER DES BL » :
 *  - DPCI de 4 BL non contigus (1 ligne ; produit paye + gratuit + paye a un autre prix, non reconnu, taux 0/9/18 ;
 *    300 lignes) : analyse sans ecriture (bilan avant / apres), tableau = fichier, tout coche ; un BL decoche ; la
 *    confirmation dans le bouton ; N commandes ni plus ni moins, lignes = fichier, aucun BL, aucun mouvement, stock
 *    intact ; relance : rien de plus ; BL saisi puis annule puis reimporte ;
 *  - UBIPHARM de 3 BL (A-B), un BL en echec (declencheur d'essai) : les autres passent, le BL en echec ne laisse rien ;
 *    BL saisi avec une barre (BKE/…) : numero SEMBLABLE, pas le meme (regle du 01/12 : R7-123 n'est pas R7123) :
 *    « Numéro semblable déjà saisi : BKE/… », decoche, importable ;
 *  - ergonomie 1280 x 600, 1366 x 768, 1920 x 1080 avec un fichier de 38 BL (2 242 lignes) : defilement jusqu'a la
 *    derniere ligne, bouton d'import visible et non recouvert, colonne « N° BL » entiere ; temps d'analyse et de creation.
 * Donnees retirees a la fin (commandes, BL, lots, traces, droits, profil de e2e, compteur de commandes, declencheur).
 * Lancement seul : node src/test/e2e/import-bl/test-import-bl-masse-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
require('../outils/controle-tva-coupe'); /* TVA quelconque : hors sujet ici */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/\r\n/g, '\n').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const T = String(Date.now()).slice(-6);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
require('../outils/grossistes-essai'); /* noms DPCI et COPHARMED, le temps du test */
const DPCI = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'DPCI' AND str_STATUT = 'enable' LIMIT 1");
const UBI = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE LIKE 'LABOREX-CI YOP%' AND str_STATUT = 'enable' LIMIT 1");
const COPH = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'COPHARMED' AND str_STATUT = 'enable' LIMIT 1");
const ID_E2E = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const ID_SA = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
const ROLE_E2E = q(`SELECT IFNULL(GROUP_CONCAT(lg_ROLE_ID), '') FROM t_role_user WHERE lg_USER_ID = '${ID_E2E}'`);
const role = (nom) => q(`SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = '${nom}' AND str_STATUT = 'enable' LIMIT 1`);
const ROLE_ADMIN = role('Administrateur'), ROLE_PHARMA = role('Pharmacien'), ROLE_ORDI = role('Caissiere');
const PRIV = q("SELECT IFNULL(MAX(lg_PRIVELEGE_ID), '') FROM t_privilege WHERE str_NAME = 'P_IMPORT_BL_MASSE'");
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
const COLONNE = q("SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 't_order' AND column_name = 'str_REF_BL_IMPORT'") === '1';
const PRODUITS = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, REPLACE(f.str_NAME, ';', ' '), f.int_PAF, f.int_PRICE) FROM t_famille f"
  + " JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND f.int_PAF > 0 AND f.int_PRICE > 0"
  + " AND (SELECT COUNT(*) FROM t_famille y WHERE y.int_CIP LIKE CONCAT(f.int_CIP, '%') OR y.int_EAN13 LIKE CONCAT(f.int_CIP, '%')) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste z WHERE z.str_CODE_ARTICLE LIKE CONCAT(f.int_CIP, '%') AND z.lg_FAMILLE_ID <> f.lg_FAMILLE_ID)"
  + " AND LENGTH(f.int_CIP) = 7 AND f.str_NAME NOT LIKE '%\"%'"
  + " GROUP BY f.lg_FAMILLE_ID HAVING COUNT(*) >= 1 ORDER BY f.lg_FAMILLE_ID LIMIT 8").split('\n').filter(Boolean)
  .map((l) => { const [id, cip, nom, paf, prix] = l.split('|'); return { id, cip, nom, paf: Number(paf), prix: Number(prix) }; });
const IDS = PRODUITS.map((p) => "'" + p.id + "'").join(',') || "''";
const INCONNU = '99' + T + '00001'; // aucun produit ne commence par ce code
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-import-bl-'));
const fichier = (nom, texte) => { const f = path.join(DOSSIER, nom); fs.writeFileSync(f, texte, 'latin1'); return f; };
const TABLES = ['t_order', 't_order_detail', 'ligne_import_grossiste', 't_bon_livraison', 't_bon_livraison_detail', 't_lot', 't_etiquette',
  't_warehouse', 'hmvtproduit', 'mvttransaction', 'rupture', 'rupture_detail', 't_role_privelege'];
const compter = () => { const o = {}; q(TABLES.map((t) => `SELECT '${t}', COUNT(*) FROM ${t}`).join(' UNION ALL ')).split('\n').forEach((l) => { const [t, n] = l.split('\t'); o[t] = Number(n); }); return o; };
const stock = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', int_NUMBER_AVAILABLE, '/', IFNULL(int_UG, 0)) ORDER BY lg_FAMILLE_ID), '') FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS})`);
const AVANT = compter();
const STOCK_AVANT = stock();
const TRIGGER = 'e2e_import_bl_echec_' + T;

/* ---------- jeux d'essai ---------- */
const [P1, P2, P3, P4, P5, P6] = PRODUITS;
const pa = (p, k) => p.paf + 3 * (k + 1);
/* ligne DPCI : [produit|code, quantite, pa, pv, tva, numero] */
const dpciTexte = (lignes) => lignes.map(([p, n, a, v, tva, num], i) => [i + 1, p.nom || 'PRODUIT INCONNU', p.cip || p, Number(a).toFixed(1), Number(v).toFixed(1), Number(tva).toFixed(1), n, 0, num].join(';') + ';').join('\r\n') + '\r\n';
const B = ['R9' + T + '1', 'R9' + T + '2', 'R9' + T + '3', 'R9' + T + '4'];
const A1 = 'R8' + T + '1', A2 = 'R8' + T + '2', A3 = 'R8' + T + '3';
let F1 = [], F1_TEXTE = '';
if (PRODUITS.length >= 6) {
  const gros = [];
  for (let i = 0; i < 300; i++) { const p = PRODUITS[i % 6]; gros.push([p, 1 + (i % 7), pa(p, i % 3), p.prix, [0, 9, 18][i % 3], B[3]]); }
  /* non contigus : B2, B1, B2, B4…, B3, B2 */
  F1 = [[P2, 4, pa(P2, 0), P2.prix, 0, B[1]], [P1, 3, pa(P1, 0), P1.prix, 0, B[0]], [P3, 2, pa(P3, 0), P3.prix, 9, B[1]],
    ...gros.slice(0, 150), [P2, 1, 0, 0, 0, B[1]], [{ cip: INCONNU, nom: 'PRODUIT INCONNU µ' }, 2, 500, 700, 18, B[1]],
    [P5, 6, pa(P5, 1), P5.prix, 18, B[2]], ...gros.slice(150), [P4, 5, pa(P4, 1), P4.prix, 9, B[1]], [P2, 2, pa(P2, 2), P2.prix, 0, B[1]]];
  F1_TEXTE = dpciTexte(F1);
}
/* attendu par BL : commande ligne a ligne (meme regle que l'import : premiere ligne payee donne le PA, UG a part) */
function attendu(lignes, num) {
  const o = { lignes: 0, unites: 0, ht: 0, nonReconnus: 0, produits: {} };
  for (const [p, n, a, v, , x] of lignes) {
    if (x !== num) { continue; }
    o.lignes++; const ug = a === 0 && v === 0; o.unites += n; o.ht += ug ? 0 : n * a;
    if (!p.id) { o.nonReconnus++; continue; }
    const d = o.produits[p.cip] || (o.produits[p.cip] = { n: 0, ug: 0, mt: 0, pa: null });
    if (ug) { d.ug += n; } else { d.n += n; d.mt += n * a; if (d.pa === null) { d.pa = a; } }
  }
  return o;
}
/* UBIPHARM : en-tete puis A etablissement ; B facture ; C ligne ; D CIP ; E libelle ; F qte cde ; G UG ; H qte livree ; I cession ; J public ; K ref ; L TVA */
const U = [['BKE', '7' + T + '1'], ['YOP', '7' + T + '2'], ['BKE', '7' + T + '3']];
const UN = U.map(([e, f]) => e + '-' + f);
const F2 = PRODUITS.length >= 6 ? [[U[0], P1, 4, 1, pa(P1, 0)], [U[1], P2, 2, 0, pa(P2, 0)], [U[0], P3, 3, 0, pa(P3, 1)], [U[2], P4, 1, 2, pa(P4, 0)],
  [U[2], P5, 6, 0, pa(P5, 0)], [U[2], P6, 2, 0, pa(P6, 2)]] : [];
const F2_TEXTE = 'Etablissement;Facture;Ligne;CIP;Libelle;QteCde;UG;QteLivree;Cession;Public;Ref;TVA\r\n'
  + F2.map(([[e, f], p, n, ug, a], i) => [e, f, i + 1, p.cip, p.nom, n, ug, n, a, p.prix, 'C' + T, 18].join(';')).join('\r\n') + '\r\n';

let ordres = []; // commandes creees par le test (retirees a la fin)
const commandesDuTest = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_ORDER_ID, "'")), "''") FROM t_order WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID IN ('${ID_E2E}', '${ID_SA}')`);
function retirer() {
  try { exec(`DROP TRIGGER IF EXISTS ${TRIGGER}`); } catch (e) { console.log('declencheur : ' + e.message); }
  const cmd = commandesDuTest();
  const bls = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID IN (${cmd})`);
  const refs = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", str_REF_LIVRAISON, "'")), "''") FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bls})`);
  const details = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_DETAIL, "'")), "''") FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${bls})`);
  const ordresSql = [`DELETE FROM t_lot WHERE str_REF_LIVRAISON IN (${refs}) AND dt_CREATED >= '${DEBUT}'`, `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON IN (${refs})`,
    `DELETE FROM hmvtproduit WHERE pkey IN (${details})`, `DELETE FROM mvttransaction WHERE pkey IN (${bls})`,
    `DELETE FROM t_etiquette WHERE dt_CREATED >= '${DEBUT}' AND lg_FAMILLE_ID IN (${IDS})`,
    `DELETE FROM rupture_detail WHERE ruptureId IN (SELECT id FROM rupture WHERE dtCreated >= '${DEBUT}' AND grossisteId IN ('${DPCI}', '${UBI}', '${COPH}'))`,
    `DELETE FROM rupture WHERE dtCreated >= '${DEBUT}' AND grossisteId IN ('${DPCI}', '${UBI}', '${COPH}')`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${bls})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bls})`,
    `DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${cmd})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${cmd})`,
    `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND (entity_ref IN (${bls}) OR entity_ref IN (${cmd}))`,
    PRIV ? `DELETE FROM t_role_privelege WHERE lg_PRIVILEGE_ID = '${PRIV}' AND lg_ROLE_ID IN ('${ROLE_ORDI}', '${ROLE_ADMIN}', '${ROLE_PHARMA}') AND dt_CREATED >= '${DEBUT}'` : '',
    `UPDATE t_parameters SET str_VALUE = '${COMPTEUR.replace(/'/g, "''")}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`,
    ROLE_E2E ? `UPDATE t_role_user SET lg_ROLE_ID = '${ROLE_E2E.split(',')[0]}' WHERE lg_USER_ID = '${ID_E2E}'` : ''];
  /* chaque ordre a part : un ordre en echec n'empeche pas les suivants */
  for (const o of ordresSql.filter(Boolean)) { try { exec(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); } }
  try { fs.rmSync(DOSSIER, { recursive: true, force: true }); } catch (e) { /* */ }
}
const donnerRole = (r) => exec(`UPDATE t_role_user SET lg_ROLE_ID = '${r}' WHERE lg_USER_ID = '${ID_E2E}'`);

(async () => {
  ok('Précondition : DPCI, UBIPHARM, COPHARMED, 6 produits, profils, compte e2e', DPCI && UBI && COPH && PRODUITS.length >= 6 && ROLE_ADMIN && ROLE_PHARMA && ROLE_ORDI && ROLE_E2E,
    [DPCI, UBI, COPH, PRODUITS.length, ROLE_ADMIN, ROLE_PHARMA, ROLE_ORDI, ROLE_E2E].join(' '));
  ok('Migration : colonne t_order.str_REF_BL_IMPORT', COLONNE);
  ok('Migration : droit P_IMPORT_BL_MASSE de type SYSTEME', !!PRIV && q(`SELECT str_TYPE FROM t_privilege WHERE lg_PRIVELEGE_ID = '${PRIV}'`) === 'SYSTEME');
  ok('Migration : droit posé sur le seul profil super administrateur', !!PRIV && q(`SELECT IFNULL(GROUP_CONCAT(r.str_NAME ORDER BY r.str_NAME), '') FROM t_role_privelege rp JOIN t_role r ON r.lg_ROLE_ID = rp.lg_ROLE_ID WHERE rp.lg_PRIVILEGE_ID = '${PRIV}' AND r.lg_ROLE_ID <> '00'`) === 'Super Administrateur',
    PRIV && q(`SELECT IFNULL(GROUP_CONCAT(r.str_NAME), '') FROM t_role_privelege rp JOIN t_role r ON r.lg_ROLE_ID = rp.lg_ROLE_ID WHERE rp.lg_PRIVILEGE_ID = '${PRIV}'`));
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  const connecter = async (login, vp) => {
    const p = await (await b.newContext({ viewport: vp || { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(login + ' : ' + e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', login); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1200);
    const m = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await m.count()) { await m.click().catch(() => {}); }
    return p;
  };
  const commandes = async (p) => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
    await p.waitForTimeout(1500); // reponse de import-bl/autorisation
  };
  const boutonVisible = (p) => p.evaluate(() => { const g = Ext.getCmp('OderGrid'); const x = g && g.down('#btnImporterDesBl'); return !!(x && x.isVisible(true)); });
  const fermerMsg = async (p) => {
    for (let i = 0; i < 3; i++) {
      if (!(await p.evaluate(() => Ext.Msg.isVisible()))) { return; }
      await p.evaluate(() => { const x = Ext.Msg.down('button[itemId=ok]'); if (x) { x.btnEl.dom.click(); } });
      await p.waitForTimeout(400);
    }
  };
  /* appel direct des deux routes (ce que ferait un utilisateur qui contourne l'ecran) */
  const appelDirect = (p) => p.evaluate(async (g) => {
    const out = {};
    for (const r of ['analyse', 'creation']) {
      const d = new FormData();
      d.append('fichier', new Blob(['1;X;1234567;1.0;2.0;0.0;1;0;R1;\n']), 'a.csv'); d.append('modele', 'DPCI'); d.append('grossiste', g); d.append('numeros', '["R1"]');
      const x = await fetch('../api/v1/commande/import-bl/' + r, { method: 'POST', body: d });
      out[r] = x.status + ' ' + (await x.text()).slice(0, 120);
    }
    return out;
  }, DPCI);
  const ligneCommande = (id) => { const o = {}; q(`SELECT CONCAT_WS('|', f.int_CIP, d.int_NUMBER, d.ug, d.int_PRICE, d.int_PAF_DETAIL) FROM t_order_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_ORDER_ID = '${id}'`).split('\n').filter(Boolean).forEach((l) => { const [cip, n, ug, mt, paf] = l.split('|'); o[cip] = { n: Number(n), ug: Number(ug), mt: Number(mt), pa: Number(paf) }; }); return o; };
  const memeCommande = (id, att) => { const c = ligneCommande(id); return Object.keys(att.produits).length === Object.keys(c).length && Object.entries(att.produits).every(([cip, a]) => c[cip] && c[cip].n === a.n && c[cip].ug === a.ug && c[cip].mt === a.mt && (a.pa === null || c[cip].pa === a.pa)) ? '' : JSON.stringify({ commande: c, attendu: att.produits }); };
  const chercherLigne = async (p, texte) => {
    await p.locator('#rechecher-inputEl').fill('');
    await p.locator('#rechecher-inputEl').type(texte, { delay: 15 });
    await p.keyboard.press('Enter');
    const l = p.locator('#OderGrid .x-grid-row').filter({ visible: true, hasText: texte }).first();
    await l.waitFor({ timeout: 30000 });
    await p.waitForTimeout(500);
    return l;
  };
  const ouvrirCreerBl = async (p, refCmd) => {
    const l = await chercherLigne(p, refCmd);
    await l.locator('img[data-qtip="Créer le bon de livraisson"]').click();
    await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(1000);
    return p.evaluate(() => Ext.getCmp('str_REF_LIVRAISON').getValue() || '');
  };
  const enregistrerBl = async (p, ref, ht) => {
    const saisir = async (id, v) => { await p.locator('#' + id + '-inputEl').click(); await p.locator('#' + id + '-inputEl').fill(''); await p.keyboard.type(v, { delay: 10 }); };
    /* ref null : le numero propose par l'ecran ; sans proposition (ancien code), une reference du test pour aller au bout */
    if (ref === null && !(await p.evaluate(() => Ext.getCmp('str_REF_LIVRAISON').getValue()))) { ref = 'E2E' + T + Math.floor(Math.random() * 1000); }
    if (ref !== null) { await saisir('str_REF_LIVRAISON', ref); }
    /* plan du 03/12, point 9c : la date du BL est vide a l'ouverture, elle se saisit */ { const j = new Date(), jour = String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear(); await saisir('dt_DATE_LIVRAISON', jour); }
    await saisir('int_MHT', String(ht)); await saisir('int_TVA', '0');
    const rep = p.waitForResponse((r) => r.url().includes('commande/creerbl'), { timeout: 60000 });
    await p.locator('#fenetreCreerBl').getByText('Enregistrer', { exact: true }).click();
    if (await p.waitForFunction(() => Ext.Msg.isVisible() && /diff[ée]rent/.test(Ext.Msg.msg.getEl().dom.innerText), null, { timeout: 3000 }).then(() => true, () => false)) {
      await p.evaluate(() => Ext.Msg.down('button[itemId=yes]').btnEl.dom.click());
    }
    const r = await (await rep).json();
    await p.waitForTimeout(1500);
    await fermerMsg(p);
    return r;
  };
  const fermerCreerBl = async (p) => { await p.locator('#fenetreCreerBl').getByText('Annuler', { exact: true }).click(); await p.waitForTimeout(400); };
  /* « IMPORTER UNE COMMANDE » (lot A) */
  const importSimple = async (p, f, modele, grossiste) => {
    await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true), null, { timeout: 20000 });
    await p.locator('#xlsxdialog input[type=file]').setInputFiles(f);
    const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
    await fleche('modeBL');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + modele + '$') }).first().click();
    await fleche('lg_GROSSISTE_ID');
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + grossiste + '$') }).first().click();
    const rep = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
    await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
    const corps = await (await rep).text();
    await p.waitForTimeout(1200);
    const msg = await p.evaluate(() => (Ext.Msg.isVisible() ? Ext.Msg.msg.getEl().dom.innerText : ''));
    await fermerMsg(p);
    const panneau = p.locator('.x-window').filter({ visible: true }).filter({ hasText: 'Fermer' });
    if (await panneau.count()) { await panneau.first().getByText('Fermer', { exact: true }).first().click().catch(() => {}); }
    return { id: (corps.match(/"orderId":"([^"]+)"/) || [])[1], corps, msg };
  };
  /* « IMPORTER DES BL » (lot B) */
  const ouvrirImportBl = async (p) => {
    /* la creation d'un BL quitte l'ecran des commandes : on y revient, comme l'utilisateur */
    if (!(await boutonVisible(p))) { await commandes(p); }
    await p.locator('#OderGrid').getByText('IMPORTER DES BL', { exact: true }).click();
    await p.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
  };
  const choisir = async (p, itemId, texte) => {
    const id = await p.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#' + i).getEl().down('.x-form-trigger').id, itemId);
    await p.locator('#' + id).click();
    await p.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + texte + '$') }).first().click();
  };
  /* demande du 02/12 : apres un import, la fenetre est terminee (« OK ») ; une relance passe par une nouvelle fenetre,
     avec le meme fichier, comme l'utilisateur */
  const dernier = new Map();
  const analyser = async (p, f, modele, grossiste) => {
    if (f) {
      dernier.set(p, [f, modele, grossiste]);
    } else if (await p.evaluate(() => !!Ext.getCmp('fenetreImportBlMasse').termine)) {
      await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /^OK$/ }).click();
      await p.waitForTimeout(500);
      await ouvrirImportBl(p);
      [f, modele, grossiste] = dernier.get(p);
    }
    if (f) {
      await p.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(f);
      await choisir(p, 'modeleBl', modele);
      await choisir(p, 'grossisteBl', grossiste);
    }
    const t0 = Date.now();
    const rep = p.waitForResponse((r) => r.url().includes('import-bl/analyse'), { timeout: 600000 });
    await p.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
    const o = await (await rep).json();
    await p.waitForTimeout(500);
    return { o, ms: Date.now() - t0, lignes: await tableau(p) };
  };
  const tableau = (p) => p.evaluate(() => { const o = []; Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().each((r) => { o.push(Object.assign({}, r.data)); }); return o; });
  const bouton = (p) => p.evaluate(() => { const x = Ext.getCmp('fenetreImportBlMasse').down('#btnImporterBl'); return { texte: x.getText(), actif: !x.isDisabled() }; });
  const decocher = async (p, num) => {
    const i = await p.evaluate((n) => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().findExact('numero', n), num);
    await p.locator('#fenetreImportBlMasse .x-grid-row').nth(i).locator('.x-grid-cell').first().click();
    await p.waitForTimeout(300);
  };
  const importer = async (p) => {
    const btn = p.locator('#fenetreImportBlMasse').locator('a.x-btn, .x-btn').filter({ hasText: /Importer les|Confirmer/ }).first();
    const nAvant = q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (${commandesDuTest()})`);
    await btn.click();
    await p.waitForTimeout(700); // garde de 400 ms : un double clic ne vaut pas confirmation
    const arme = await bouton(p);
    const nArme = q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (${commandesDuTest()})`);
    const t0 = Date.now();
    const rep = p.waitForResponse((r) => r.url().includes('import-bl/creation'), { timeout: 900000 });
    await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: 'Confirmer' }).first().click();
    await p.waitForTimeout(150);
    const pendant = await bouton(p);
    const o = await (await rep).json();
    await p.waitForTimeout(800);
    return { arme, pendant, nAvant, nArme, o, ms: Date.now() - t0, lignes: await tableau(p), apres: await bouton(p) };
  };
  const fermerImportBl = async (p) => { await p.locator('#fenetreImportBlMasse').locator('.x-btn').filter({ hasText: /^(Fermer|OK)$/ }).click(); await p.waitForTimeout(500); };
  const parNumero = (num) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', lg_ORDER_ID, str_REF_ORDER, str_STATUT, lg_GROSSISTE_ID, IFNULL(direct_import, 0)) SEPARATOR ';'), '') FROM t_order WHERE str_REF_BL_IMPORT = '${num}' AND lg_ORDER_ID IN (${commandesDuTest()})`).split(';').filter(Boolean).map((x) => { const [id, ref, statut, g, di] = x.split('|'); return { id, ref, statut, g, di }; });

  try {
    /* ================= LOT A : « IMPORTER UNE COMMANDE » (compte e2e, profil administrateur) ================= */
    const pa1 = await connecter(ENV_E2E.LOGIN);
    await commandes(pa1);
    const fA1 = fichier('a1.csv', dpciTexte([[P1, 2, pa(P1, 0), P1.prix, 0, A1], [P2, 3, pa(P2, 0), P2.prix, 9, A1], [P1, 1, 0, 0, 0, A1]]));
    const s1 = await importSimple(pa1, fA1, 'DPCI', 'DPCI');
    ok('Lot A : import DPCI d\'un BL accepté', !!s1.id, s1.corps);
    ok('Lot A : la commande reçoit le numéro de BL (colonne I)', s1.id && COLONNE && q(`SELECT IFNULL(str_REF_BL_IMPORT, '') FROM t_order WHERE lg_ORDER_ID = '${s1.id}'`) === A1);
    ok('Lot A : lignes de la commande = fichier (UG, PA)', s1.id && memeCommande(s1.id, attendu([[P1, 2, pa(P1, 0), P1.prix, 0, A1], [P2, 3, pa(P2, 0), P2.prix, 9, A1], [P1, 1, 0, 0, 0, A1]], A1)) === '');
    ok('Lot A : le message de fin donne le numéro', s1.msg.includes(A1), s1.msg);
    const s2 = await importSimple(pa1, fichier('a23.csv', dpciTexte([[P3, 2, pa(P3, 0), P3.prix, 0, A2], [P4, 1, pa(P4, 0), P4.prix, 18, A3]])), 'DPCI', 'DPCI');
    ok('Lot A : fichier de deux BL → une commande sans numéro', s2.id && COLONNE && q(`SELECT IFNULL(str_REF_BL_IMPORT, '') FROM t_order WHERE lg_ORDER_ID = '${s2.id}'`) === '');
    ok('Lot A : le message dit que le fichier porte 2 numéros (import en masse)', /2 numéros de BL/.test(s2.msg) && /masse/.test(s2.msg), s2.msg);
    /* non-regression : COPHARMED, TEDIS, CIP_QTE */
    const cop = 'Date;Facture;Ligne;Interne;CIP;Alt;Designation;Labo;Dem;Liv;UG;PAHT;Taux;Public;TTC\r\n'
      + [[P1, 4, 1], [P2, 2, 0]].map(([p, n, ug], i) => ['01/12/2026', 'F' + T, i + 1, '', p.cip, '', p.nom, '', n, n, ug, pa(p, 1), 0, p.prix, p.prix].join(';')).join('\r\n') + '\r\n';
    const s3 = await importSimple(pa1, fichier('cop.csv', cop), 'COPHARMED', 'COPHARMED');
    const c3 = s3.id ? ligneCommande(s3.id) : {};
    /* plan du 15/12, point 6 : le numero de BL COPHARMED est lu en colonne B (comme DPCI et UBIPHARM) */
    ok('Non-régression COPHARMED : même commande (quantités, UG, PA) ; numéro de BL = colonne B (plan du 15/12)', s3.id && c3[P1.cip] && c3[P1.cip].n === 4 && c3[P1.cip].ug === 1 && c3[P1.cip].pa === pa(P1, 1) && c3[P2.cip] && c3[P2.cip].n === 2
      && (!COLONNE || q(`SELECT IFNULL(str_REF_BL_IMPORT, '') FROM t_order WHERE lg_ORDER_ID = '${s3.id}'`) === 'F' + T), JSON.stringify(c3));
    const ted = [[P3, 5], [P4, 2]].map(([p, n], i) => [i + 1, p.cip, pa(p, 2), n, 18, p.prix, 'LOT' + T, '20281231'].join(';')).join('\r\n') + '\r\n';
    const s4 = await importSimple(pa1, fichier('ted.csv', ted), 'TEDIS', 'DPCI');
    const c4 = s4.id ? ligneCommande(s4.id) : {};
    ok('Non-régression TEDIS : même commande, numéro vide', s4.id && c4[P3.cip] && c4[P3.cip].n === 5 && c4[P3.cip].pa === pa(P3, 2) && c4[P4.cip] && c4[P4.cip].n === 2
      && (!COLONNE || q(`SELECT IFNULL(str_REF_BL_IMPORT, '') FROM t_order WHERE lg_ORDER_ID = '${s4.id}'`) === ''), JSON.stringify(c4) + ' ' + s4.corps);
    const s5 = await importSimple(pa1, fichier('cipqte.csv', 'CIP;QTE\r\n' + P5.cip + ';7\r\n' + P6.cip + ';3\r\n'), 'MODEL CIP-QTE', 'DPCI');
    const c5 = s5.id ? ligneCommande(s5.id) : {};
    ok('Non-régression CIP_QTE : même commande, numéro vide', s5.id && c5[P5.cip] && c5[P5.cip].n === 7 && c5[P6.cip] && c5[P6.cip].n === 3
      && (!COLONNE || q(`SELECT IFNULL(str_REF_BL_IMPORT, '') FROM t_order WHERE lg_ORDER_ID = '${s5.id}'`) === ''), JSON.stringify(c5) + ' ' + s5.corps);
    /* liste : colonne « N° BL » = base */
    await commandes(pa1);
    const ref1 = q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${s1.id}'`);
    const ref3 = s3.id ? q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${s3.id}'`) : '-';
    const ref4 = s4.id ? q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${s4.id}'`) : '-';
    await chercherLigne(pa1, ref1);
    const ecran1 = await pa1.evaluate((r) => { const g = Ext.getCmp('OderGrid'); const i = g.getStore().findExact('str_REF_ORDER', r); const c = g.down('#colNumeroBl'); return { val: i >= 0 ? g.getStore().getAt(i).get('str_REF_BL_IMPORT') : null, col: c ? c.text : null, cell: i >= 0 && c ? g.getView().getCell(i, c).dom.innerText.trim() : null }; }, ref1);
    ok('Liste : colonne « N° BL » présente', ecran1.col === 'N° BL', JSON.stringify(ecran1));
    ok('Rapprochement fichier = liste = base : N° BL affiché', ecran1.cell === A1, JSON.stringify(ecran1));
    /* « Créer BL » : numero propose, BL cree avec ce numero */
    const propose1 = await ouvrirCreerBl(pa1, ref1);
    ok('Rapprochement : « Créer BL » propose le numéro de la commande', propose1 === A1, propose1);
    const ht1 = q(`SELECT SUM(int_PRICE) FROM t_order_detail WHERE lg_ORDER_ID = '${s1.id}'`);
    const rb1 = await enregistrerBl(pa1, null, ht1);
    ok('BL créé avec le numéro proposé (non modifié)', rb1.success !== false && q(`SELECT IFNULL(MAX(str_REF_LIVRAISON), '') FROM t_bon_livraison WHERE lg_ORDER_ID = '${s1.id}'`) === A1, JSON.stringify(rb1));
    await commandes(pa1);
    const propose3 = s3.id ? await ouvrirCreerBl(pa1, ref3) : 'x';
    ok('Rapprochement COPHARMED : « Créer BL » propose le numéro du fichier (colonne B, plan du 15/12)', propose3 === 'F' + T, propose3);
    if (s3.id) { await fermerCreerBl(pa1); }
    await commandes(pa1);
    const propose4 = s4.id ? await ouvrirCreerBl(pa1, ref4) : 'x';
    ok('Non-régression : commande sans numéro (TEDIS), « Créer BL » s\'ouvre comme avant (champ vide)', propose4 === '', propose4);
    if (s4.id) { await fermerCreerBl(pa1); }
    await pa1.close();

    /* ================= DROITS ================= */
    for (const [nom, r] of [['administrateur', ROLE_ADMIN], ['pharmacien', ROLE_PHARMA], ['profil ordinaire (Caissière)', ROLE_ORDI]]) {
      donnerRole(r);
      const p = await connecter(ENV_E2E.LOGIN);
      await commandes(p);
      ok(`Droit : ${nom} ne voit pas « IMPORTER DES BL »`, !(await boutonVisible(p)));
      const d = await appelDirect(p);
      ok(`Droit : ${nom} reçoit 403 sur les deux routes appelées directement`, d.analyse.startsWith('403') && d.creation.startsWith('403'), JSON.stringify(d));
      if (r === ROLE_ADMIN) {
        const t = await p.evaluate(async (x) => { const a = await fetch('../api/v1/roles/privileges/toggle', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'lg_ROLE_ID=' + x.r + '&lg_PRIVELEGE_ID=' + x.p + '&checked=true' }); return a.status + ' ' + (await a.text()).slice(0, 200); }, { r: ROLE_ORDI, p: PRIV });
        ok('Droit : l\'administrateur ne peut pas accorder le droit (appel direct)', PRIV && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE_ORDI}' AND lg_PRIVILEGE_ID = '${PRIV}'`) === '0', t);
        const cat = await p.evaluate(async (x) => { const a = await fetch('../api/v1/roles/privileges?lg_ROLE_ID=' + x + '&search_value=' + encodeURIComponent('Import de BL') + '&limit=50'); return a.text(); }, ROLE_ORDI);
        ok('Droit : l\'écran des profils de l\'administrateur ne propose pas ce droit', !/Import de BL en masse/.test(cat), cat.slice(0, 200));
      }
      await p.close();
    }
    /* le super administrateur accorde le droit au profil ordinaire par l'ecran des profils */
    const basculer = async (cocher) => {
      const sa = await connecter(ENV_E2E.LOGIN_SUPPORT);
      await sa.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('rolemanager', 'Profils', ''));
      await sa.waitForFunction(() => { const g = Ext.ComponentQuery.query('rolemanager')[0]; return g && g.isVisible(true); }, null, { timeout: 60000 });
      await sa.waitForFunction(() => { const g = Ext.ComponentQuery.query('rolemanager')[0]; g.getStore().getCount() || g.getStore().load(); return g.getStore().getCount() > 0 && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      const i = await sa.evaluate((x) => { const s = Ext.ComponentQuery.query('rolemanager')[0].getStore(); return s.findExact('lg_ROLE_ID', x); }, ROLE_ORDI);
      if (i < 0) { await sa.close(); return 'profil absent de la liste'; }
      await sa.locator('.x-grid-row').filter({ visible: true }).nth(i).locator('img[data-qtip="Attribution des privileges a ce role"]').click();
      await sa.waitForFunction(() => Ext.getCmp('rechercher_bis') && Ext.getCmp('rechercher_bis').isVisible(true), null, { timeout: 30000 });
      /* attendre le premier chargement de la grille : sinon sa reponse, arrivee apres, remplace celle de la recherche */
      await sa.waitForFunction(() => { const s = Ext.getCmp('CltgridpanelID') && Ext.getCmp('CltgridpanelID').getStore(); return s && !s.isLoading() && s.getCount() > 0; }, null, { timeout: 60000 });
      await sa.locator('#rechercher_bis-inputEl').type('Import de BL', { delay: 15 });
      /* l'ecran lit val.value, mis a jour par ExtJS un instant apres la derniere touche : Entree trop tot cherche a vide */
      await sa.waitForFunction(() => Ext.getCmp('rechercher_bis').value === 'Import de BL', null, { timeout: 5000 });
      const recherche = sa.waitForResponse((r) => r.url().includes('roles/privileges?') && r.url().includes('search_value=Import'), { timeout: 30000 });
      await sa.keyboard.press('Enter');
      await recherche;
      const l = sa.locator('#CltgridpanelID .x-grid-row').filter({ hasText: 'Import de BL en masse' }).first();
      await l.waitFor({ timeout: 30000 });
      const deja = await sa.evaluate(() => { const s = Ext.getCmp('CltgridpanelID').getStore(); const r = s.getAt(s.findBy((x) => /Import de BL en masse/.test(x.get('str_DESCRIPTION')))); return r && String(r.get('is_select')) === 'true'; });
      if (deja !== cocher) {
        const rep = sa.waitForResponse((r) => r.url().includes('roles/privileges/toggle'), { timeout: 30000 });
        await l.locator('.x-grid-checkcolumn, .x-grid-cell-inner-checkcolumn, img').first().click();
        const t = await (await rep).text();
        await sa.waitForTimeout(800);
        await sa.close();
        return t;
      }
      await sa.close();
      return 'deja';
    };
    donnerRole(ROLE_ORDI);
    const g1 = await basculer(true);
    ok('Droit : le super administrateur accorde le droit au profil par l\'écran des profils', PRIV && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE_ORDI}' AND lg_PRIVILEGE_ID = '${PRIV}'`) === '1', g1);
    let po = await connecter(ENV_E2E.LOGIN);
    await commandes(po);
    ok('Droit accordé : le profil voit « IMPORTER DES BL »', await boutonVisible(po));
    const d2 = await appelDirect(po);
    ok('Droit accordé : l\'analyse répond (200), la création aussi', d2.analyse.startsWith('200') && d2.creation.startsWith('200'), JSON.stringify(d2));
    await po.close();
    const g2 = await basculer(false);
    ok('Droit : le super administrateur le retire', PRIV && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE_ORDI}' AND lg_PRIVILEGE_ID = '${PRIV}'`) === '0', g2);
    po = await connecter(ENV_E2E.LOGIN);
    await commandes(po);
    const d3 = await appelDirect(po);
    ok('Droit retiré : bouton masqué et 403 de nouveau', !(await boutonVisible(po)) && d3.analyse.startsWith('403') && d3.creation.startsWith('403'), JSON.stringify(d3));
    await po.close();
    donnerRole(ROLE_E2E.split(',')[0]);

    /* ================= LOT B : DPCI, 4 BL ================= */
    const ps = await connecter(ENV_E2E.LOGIN_SUPPORT);
    await commandes(ps);
    ok('Super administrateur : « IMPORTER DES BL » affiché', await boutonVisible(ps));
    await ouvrirImportBl(ps);
    const fF1 = fichier('f1.csv', F1_TEXTE);
    const avantAnalyse = compter();
    const a1 = await analyser(ps, fF1, 'DPCI', 'DPCI');
    ok('Analyse acceptée', a1.o.success === true, JSON.stringify(a1.o).slice(0, 300));
    ok('Analyse : rien n\'est écrit (bilan avant / après)', JSON.stringify(compter()) === JSON.stringify(avantAnalyse));
    ok('Analyse : une ligne par numéro de BL, dans l\'ordre du fichier', a1.lignes.map((x) => x.numero).join(',') === [B[1], B[0], B[3], B[2]].join(','), a1.lignes.map((x) => x.numero).join(','));
    const att = {}; B.forEach((n) => { att[n] = attendu(F1, n); });
    ok('Rapprochement fichier = tableau : lignes, unités, montant HT, non reconnus', a1.lignes.every((x) => att[x.numero] && x.lignes === att[x.numero].lignes && x.unites === att[x.numero].unites && x.montantHt === att[x.numero].ht && x.nonReconnus === att[x.numero].nonReconnus),
      JSON.stringify(a1.lignes.map((x) => [x.numero, x.lignes, x.unites, x.montantHt, x.nonReconnus])) + ' / ' + JSON.stringify(B.map((n) => [n, att[n].lignes, att[n].unites, att[n].ht, att[n].nonReconnus])));
    ok('Tableau : tout « À importer » et coché', a1.lignes.every((x) => x.etat === 'A_IMPORTER' && x.coche && x.libelleEtat === 'À importer'));
    ok('Bouton : « Importer les 4 BL »', (await bouton(ps)).texte === 'Importer les 4 BL');
    await decocher(ps, B[2]);
    ok('Sélection : un BL décoché → « Importer les 3 BL »', (await bouton(ps)).texte === 'Importer les 3 BL', JSON.stringify(await bouton(ps)));
    const avantImport = compter();
    const i1 = await importer(ps);
    ok('Confirmation dans le bouton : premier clic → « Confirmer… », rien n\'est créé', /^Confirmer : importer 3 BL/.test(i1.arme.texte) && i1.nAvant === i1.nArme, JSON.stringify(i1.arme) + ' ' + i1.nAvant + '/' + i1.nArme);
    ok('Bouton grisé dès le clic de confirmation', i1.pendant.actif === false, JSON.stringify(i1.pendant));
    ok('Bilan : 3 importés, 0 ignoré, 0 en échec', i1.o.success && i1.o.importes === 3 && i1.o.ignores === 0 && i1.o.echecs === 0, JSON.stringify(i1.o).slice(0, 400));
    ok('Bilan affiché dans le tableau', i1.lignes.filter((x) => x.resultat === 'IMPORTE').map((x) => x.numero).sort().join(',') === [B[0], B[1], B[3]].sort().join(',') && !i1.lignes.find((x) => x.numero === B[2]).resultat);
    const apresImport = compter();
    const diff = {}; TABLES.forEach((t) => { diff[t] = apresImport[t] - avantImport[t]; });
    const lignesAttendues = [B[0], B[1], B[3]].reduce((s, n) => s + att[n].lignes, 0);
    const detailsAttendus = [B[0], B[1], B[3]].reduce((s, n) => s + Object.keys(att[n].produits).length, 0);
    ok('Bilan avant / après : 3 commandes, leurs lignes et leurs traces, rien d\'autre', diff.t_order === 3 && diff.t_order_detail === detailsAttendus && diff.ligne_import_grossiste === lignesAttendues
      && ['t_bon_livraison', 't_bon_livraison_detail', 't_lot', 't_etiquette', 't_warehouse', 'hmvtproduit', 'mvttransaction', 'rupture', 'rupture_detail', 't_role_privelege'].every((t) => diff[t] === 0),
      JSON.stringify(diff) + ' attendu détails ' + detailsAttendus + ' lignes ' + lignesAttendues);
    ok('Bilan : stock des produits intact (aucune entrée en stock)', stock() === STOCK_AVANT);
    for (const n of [B[0], B[1], B[3]]) {
      const c = parNumero(n);
      ok(`Commande ${n} : une seule, en cours, DPCI, import direct`, c.length === 1 && c[0].statut === 'is_Process' && c[0].g === DPCI && c[0].di === '1', JSON.stringify(c));
      if (c.length === 1) { ok(`Rapprochement fichier = commande ${n}, produit par produit (qté, UG, montant, PA)`, memeCommande(c[0].id, att[n]) === '', memeCommande(c[0].id, att[n])); }
    }
    ok(`Commande ${B[2]} (décoché) : aucune`, parNumero(B[2]).length === 0);
    const cB2 = parNumero(B[1])[0];
    const recon = cB2 ? await ps.evaluate(async (id) => (await fetch('../commande?action=reconciliation&orderId=' + id)).json(), cB2.id) : {};
    ok('Produit non reconnu gardé pour la réconciliation de sa commande', recon.success === true && (recon.nonReconnus || []).length === 1 && recon.nonReconnus[0].cip === INCONNU, JSON.stringify(recon).slice(0, 300));
    /* relance : rien de plus */
    const a2 = await analyser(ps, null);
    const etat2 = {}; a2.lignes.forEach((x) => { etat2[x.numero] = x; });
    ok('Relance : BL importés « Déjà importé », décochés ; le BL décoché reste « À importer »', [B[0], B[1], B[3]].every((n) => etat2[n] && etat2[n].etat === 'DEJA_IMPORTE' && !etat2[n].coche) && etat2[B[2]] && etat2[B[2]].etat === 'A_IMPORTER' && etat2[B[2]].coche,
      JSON.stringify(a2.lignes.map((x) => [x.numero, x.etat, x.coche])));
    const i2 = await importer(ps);
    ok('Relance : seul le BL restant est importé', i2.o.importes === 1 && parNumero(B[2]).length === 1 && memeCommande(parNumero(B[2])[0].id, att[B[2]]) === '', JSON.stringify(i2.o).slice(0, 300));
    const a3 = await analyser(ps, null);
    ok('Même fichier une troisième fois : tout « Déjà importé », bouton « Importer les 0 BL » grisé', a3.lignes.every((x) => x.etat === 'DEJA_IMPORTE' && !x.coche) && !(await bouton(ps)).actif && (await bouton(ps)).texte === 'Importer les 0 BL');
    ok('Jamais deux commandes de même numéro', B.every((n) => parNumero(n).length === 1));
    await fermerImportBl(ps);
    /* BL saisi, puis annule, puis reimporte */
    await commandes(ps);
    const propose2 = await ouvrirCreerBl(ps, cB2.ref);
    ok(`Rapprochement liste / « Créer BL » : ${B[1]} proposé`, propose2 === B[1], propose2);
    const rb2 = await enregistrerBl(ps, null, q(`SELECT SUM(int_PRICE) FROM t_order_detail WHERE lg_ORDER_ID = '${cB2.id}'`));
    const blB2 = q(`SELECT IFNULL(MAX(CONCAT(lg_BON_LIVRAISON_ID, '|', str_REF_LIVRAISON)), '') FROM t_bon_livraison WHERE lg_ORDER_ID = '${cB2.id}'`);
    ok('Rapprochement BL = base : le bon de livraison porte le numéro du fichier', rb2.success !== false && blB2.split('|')[1] === B[1], blB2 + ' ' + JSON.stringify(rb2));
    await ouvrirImportBl(ps);
    const a4 = await analyser(ps, fF1, 'DPCI', 'DPCI');
    ok(`Après création du BL : ${B[1]} « Déjà saisi »`, (a4.lignes.find((x) => x.numero === B[1]) || {}).etat === 'DEJA_SAISI', JSON.stringify(a4.lignes.map((x) => [x.numero, x.etat])));
    exec(`UPDATE t_bon_livraison SET str_STATUT = 'delete' WHERE lg_BON_LIVRAISON_ID = '${blB2.split('|')[0]}'`); // bon annule
    const a5 = await analyser(ps, null);
    ok(`Bon annulé : ${B[1]} de nouveau « À importer » et coché`, (a5.lignes.find((x) => x.numero === B[1]) || {}).etat === 'A_IMPORTER' && (a5.lignes.find((x) => x.numero === B[1]) || {}).coche);
    const i5 = await importer(ps);
    ok('Bon annulé puis réimporté : une nouvelle commande', i5.o.importes === 1 && parNumero(B[1]).filter((c) => c.statut === 'is_Process').length === 1, JSON.stringify(i5.o).slice(0, 300));
    await fermerImportBl(ps);
    await ps.close();

    /* ================= LOT B : UBIPHARM, echec partiel, separateur (1280 x 600) ================= */
    const pu = await connecter(ENV_E2E.LOGIN_SUPPORT, { width: 1280, height: 600 });
    await commandes(pu);
    /* DELIMITER : sinon le client coupe le corps du declencheur a chaque point-virgule */
    exec(`DELIMITER //
CREATE TRIGGER ${TRIGGER} BEFORE INSERT ON t_order_detail FOR EACH ROW BEGIN `
      + `IF (SELECT str_REF_BL_IMPORT FROM t_order WHERE lg_ORDER_ID = NEW.lg_ORDER_ID) = '${UN[1]}' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'panne essai e2e'; END IF; END//
DELIMITER ;`);
    await ouvrirImportBl(pu);
    const fF2 = fichier('f2.csv', F2_TEXTE);
    const u1 = await analyser(pu, fF2, 'UBIPHARM', 'LABOREX-CI YOP');
    ok('UBIPHARM : numéros A-B', u1.lignes.map((x) => x.numero).join(',') === UN.join(','), u1.lignes.map((x) => x.numero).join(','));
    const ugU0 = F2.filter((x) => x[0] === U[0]).reduce((s, x) => s + x[2] + x[3], 0);
    ok('UBIPHARM : unités = livrées + UG', (u1.lignes[0] || {}).unites === ugU0, JSON.stringify(u1.lignes[0]));
    const avantU = compter();
    const iu = await importer(pu);
    const bil = {}; (iu.o.bilan || []).forEach((x) => { bil[x.numero] = x; });
    ok('Échec partiel : un BL en échec n\'empêche pas les autres', iu.o.importes === 2 && iu.o.echecs === 1 && bil[UN[1]] && bil[UN[1]].resultat === 'ECHEC', JSON.stringify(iu.o).slice(0, 400));
    ok('Échec partiel : la raison est affichée dans le tableau', /panne essai e2e/.test((iu.lignes.find((x) => x.numero === UN[1]) || {}).raison || ''), JSON.stringify(iu.lignes.find((x) => x.numero === UN[1])));
    const dU = {}; const apU = compter(); TABLES.forEach((t) => { dU[t] = apU[t] - avantU[t]; });
    const detU = (k) => new Set(F2.filter((x) => x[0] === U[k]).map((x) => x[1].cip)).size;
    ok('Échec partiel : le BL en échec ne laisse rien (commande, lignes, traces)', parNumero(UN[1]).length === 0 && dU.t_order === 2 && dU.t_order_detail === detU(0) + detU(2)
      && dU.ligne_import_grossiste === F2.filter((x) => x[0] !== U[1]).length, JSON.stringify(dU));
    exec(`DROP TRIGGER IF EXISTS ${TRIGGER}`);
    const u2 = await analyser(pu, null);
    ok('Après la panne : seul le BL en échec est « À importer »', u2.lignes.map((x) => x.etat).join(',') === 'DEJA_IMPORTE,A_IMPORTER,DEJA_IMPORTE', u2.lignes.map((x) => x.etat).join(','));
    const iu2 = await importer(pu);
    ok('Relance après la panne : le BL est importé', iu2.o.importes === 1 && parNumero(UN[1]).length === 1, JSON.stringify(iu2.o).slice(0, 300));
    await fermerImportBl(pu);
    /* BL saisi avec une barre : BKE/… */
    await commandes(pu);
    const cU0 = parNumero(UN[0])[0];
    const proposeU = await ouvrirCreerBl(pu, cU0.ref);
    ok('UBIPHARM : « Créer BL » propose BKE-…', proposeU === UN[0], proposeU);
    const slash = U[0][0] + '/' + U[0][1];
    await enregistrerBl(pu, slash, q(`SELECT SUM(int_PRICE) FROM t_order_detail WHERE lg_ORDER_ID = '${cU0.id}'`));
    ok('BL saisi avec une barre', q(`SELECT IFNULL(MAX(str_REF_LIVRAISON), '') FROM t_bon_livraison WHERE lg_ORDER_ID = '${cU0.id}'`) === slash);
    await ouvrirImportBl(pu);
    const u3 = await analyser(pu, fF2, 'UBIPHARM', 'LABOREX-CI YOP');
    /* regle du 01/12 : BKE-… et BKE/… ne sont pas le meme numero ; le BL a la barre est signale, la ligne reste decochee */
    const lu0 = u3.lignes.find((x) => x.numero === UN[0]) || {};
    ok('Séparateur : BKE-… ≠ BKE/… → « Numéro semblable déjà saisi : BKE/… », décoché', lu0.etat === 'SEMBLABLE_SAISI' && !lu0.coche
      && lu0.libelleEtat === 'Numéro semblable déjà saisi : ' + slash, JSON.stringify(u3.lignes.map((x) => [x.numero, x.etat, x.libelleEtat, x.coche])));
    await fermerImportBl(pu);
    await pu.close();

    /* ================= ERGONOMIE : 38 BL, 2 242 lignes ================= */
    const gros = [];
    let k = 0;
    for (let bl = 0; bl < 38; bl++) {
      const n = bl === 0 ? 887 : bl < 4 ? 1 : Math.round((2242 - 887 - 3) / 34);
      for (let i = 0; i < n && gros.length < 2242; i++) {
        const p = PRODUITS[k % PRODUITS.length]; k++;
        const inconnu = k % 9 === 0;
        gros.push([inconnu ? { cip: '98' + T + String(k).padStart(5, '0'), nom: 'INCONNU ' + k } : p, 1 + (k % 5), inconnu ? 100 : pa(p, k % 3), inconnu ? 150 : p.prix, [0, 9, 18][k % 3], 'R7' + T + String(bl).padStart(2, '0')]);
      }
    }
    while (gros.length < 2242) { const p = PRODUITS[gros.length % 6]; gros.push([p, 1, pa(p, 0), p.prix, 0, 'R7' + T + '37']); }
    const f38 = fichier('f38.csv', dpciTexte(gros));
    const mesures = [];
    for (const vp of [{ width: 1280, height: 600 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
      const pe = await connecter(ENV_E2E.LOGIN_SUPPORT, vp);
      await commandes(pe);
      const colonne = await pe.evaluate(() => {
        const g = Ext.getCmp('OderGrid'); const c = g.down('#colNumeroBl'); const el = c.getEl().down('.x-column-header-text').dom;
        const visibles = g.columns.filter((x) => !x.hidden && x.getWidth() > 0).map((x) => x.text);
        return { largeur: c.getWidth(), entier: el.scrollWidth <= el.parentNode.clientWidth + 1, visibles };
      });
      ok(`Ergonomie ${vp.width}×${vp.height} : colonne « N° BL » entière, aucune colonne masquée`, colonne.entier && colonne.largeur >= 100 && colonne.visibles.includes('N° BL') && colonne.visibles.includes('Grossiste') && colonne.visibles.includes('Date'), JSON.stringify(colonne));
      await ouvrirImportBl(pe);
      const an = await analyser(pe, f38, 'DPCI', 'DPCI');
      mesures.push(`${vp.width}: analyse ${an.ms} ms`);
      ok(`Ergonomie ${vp.width}×${vp.height} : 38 BL, 2 242 lignes analysés`, an.o.success && an.lignes.length === 38 && an.o.nbLignes === 2242, an.o.msg || (an.o.nbBl + ' BL ' + an.o.nbLignes));
      const geo = await pe.evaluate(() => {
        const w = Ext.getCmp('fenetreImportBlMasse'); const g = w.down('#grilleBl'); const v = g.getView();
        const n = g.getStore().getCount(); v.focusRow(n - 1);
        const derniere = v.getNode(n - 1); const corps = v.getEl().dom.getBoundingClientRect();
        const rd = derniere ? derniere.getBoundingClientRect() : null;
        const bt = w.down('#btnImporterBl').getEl().dom.getBoundingClientRect(); const fen = w.getEl().dom.getBoundingClientRect();
        const dessus = document.elementFromPoint(bt.left + bt.width / 2, bt.top + bt.height / 2);
        return { fenetre: [fen.left, fen.top, fen.right, fen.bottom], vw: window.innerWidth, vh: window.innerHeight,
          derniere: rd && rd.top >= corps.top - 1 && rd.bottom <= corps.bottom + 1, bouton: [bt.top, bt.bottom], couvert: !(dessus && w.down('#btnImporterBl').getEl().dom.contains(dessus)) };
      });
      await pe.waitForTimeout(300);
      ok(`Ergonomie ${vp.width}×${vp.height} : fenêtre dans l'écran, défilement jusqu'à la dernière ligne, bouton visible et non recouvert`,
        geo.fenetre[0] >= 0 && geo.fenetre[1] >= 0 && geo.fenetre[2] <= geo.vw && geo.fenetre[3] <= geo.vh && geo.derniere && geo.bouton[1] <= geo.vh && !geo.couvert, JSON.stringify(geo));
      if (vp.width === 1920) {
        const avant38 = compter();
        const i38 = await importer(pe);
        mesures.push(`création 38 BL : ${i38.ms} ms`);
        const d38 = compter();
        ok('38 BL importés : 38 commandes, ni plus ni moins, aucun BL', i38.o.importes === 38 && d38.t_order - avant38.t_order === 38 && d38.t_bon_livraison === avant38.t_bon_livraison && d38.ligne_import_grossiste - avant38.ligne_import_grossiste === 2242,
          JSON.stringify({ importes: i38.o.importes, echecs: i38.o.echecs, cmd: d38.t_order - avant38.t_order, traces: d38.ligne_import_grossiste - avant38.ligne_import_grossiste }));
      }
      await fermerImportBl(pe);
      await pe.close();
    }
    console.log('Mesures : ' + mesures.join(' ; '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    /* fichiers de reconciliation des commandes du test (ecrits hors base) : retires par la route de l'ecran */
    try {
      const pr = await connecter(ENV_E2E.LOGIN_SUPPORT);
      const ids = commandesDuTest().split(',').map((x) => x.replace(/'/g, '')).filter(Boolean);
      await pr.evaluate(async (l) => { for (const id of l) { await fetch('../commande?action=reconciliation-save&orderId=' + id, { method: 'POST', body: '{"nonReconnus":[]}' }); } }, ids);
      await pr.close();
    } catch (e) { console.log('reconciliation : ' + e.message); }
    await b.close();
    retirer();
    const fin = compter();
    ok('Données retirées : mêmes nombres de lignes qu\'avant le test', TABLES.every((t) => fin[t] === AVANT[t]), JSON.stringify(TABLES.filter((t) => fin[t] !== AVANT[t]).map((t) => t + ' ' + AVANT[t] + '→' + fin[t])));
    ok('Données retirées : stock intact, profil de e2e rendu, compteur rendu', stock() === STOCK_AVANT && q(`SELECT GROUP_CONCAT(lg_ROLE_ID) FROM t_role_user WHERE lg_USER_ID = '${ID_E2E}'`) === ROLE_E2E.split(',')[0]
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === COMPTEUR);
    const nOk = res.filter((r) => r.c).length;
    console.log(`\n${nOk}/${res.length} contrôles réussis`);
    process.exit(nOk === res.length ? 0 : 1);
  }
})();
