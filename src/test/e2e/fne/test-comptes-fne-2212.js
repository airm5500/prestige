/* COMPTES FNE PRODUCTION ET TEST (demande du 22/12) : menu « Paramètres FNE », bascule manuelle, pieces de test a part.
 *
 * AUCUN APPEL REEL A LA FNE : les deux comptes sont d'abord regles, par l'ecran, sur un faux serveur local (/prod et
 * /test) ; le test s'arrete avant toute certification si l'adresse lue en base n'est pas 127.0.0.1.
 *
 * Par les vrais menus et les vrais clics : reglages, bascule refusee puis acceptee (confirmation dans le bouton),
 * certification et avoir de test, certification et avoir de production, second poste reste sur l'ancien mode, facture
 * de groupe. Rapprochement ecran = base = PDF = Excel = faux serveur. Bilan exact des appels, du journal et de la
 * facture. Donnees remises en etat a la fin (reglages, mode, droit, facture, dossiers, comptes clients).
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const E = require('../outils/ergonomie-ecran');
const editions = require('../support/editions');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 1600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const lignes = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const PORT = Number(process.env.FAUX_FNE_PORT || 18999);
const CLE = { prod: 'ZZE2E-CLE-PROD-7391', test: 'ZZE2E-CLE-TEST-4826' };
const adresse = (c) => `http://127.0.0.1:${PORT}/${c}/external/invoices/sign`;
const appels = [];
let numero = 0, refuser = false;

/* faux serveur : reponses au format de la FNE, avec un bloc « company » qui porte la cle, comme la vraie page QR */
const faux = http.createServer((rq, rp) => {
  let corps = '';
  rq.on('data', (d) => { corps += d; });
  rq.on('end', () => {
    const compte = rq.url.split('/')[1], avoir = /\/refund$/.test(rq.url), n = ++numero;
    const j = JSON.parse(corps || '{}');
    appels.push({ compte, avoir, url: rq.url, cle: String(rq.headers.authorization || '').replace('Bearer ', ''), corps: j });
    if (refuser) { rp.statusCode = 400; rp.setHeader('Content-Type', 'application/json'); return rp.end(JSON.stringify({ message: 'jeton ' + CLE[compte] + ' refuse' })); }
    const id = `ZZE2E-${compte}-${process.pid}-${n}`, company = { apiKey: CLE[compte] };
    const reference = (avoir ? 'A' : 'F') + compte.toUpperCase() + process.pid + n;
    rp.setHeader('Content-Type', 'application/json');
    rp.end(JSON.stringify({ reference, token: `http://127.0.0.1:${PORT}/${compte}/verification/${id}`, company,
      invoice: avoir ? undefined : { id, company, items: (j.items || []).map((x, i) => ({ id: id + '-L' + i, quantity: x.quantity || 1 })) } }));
  });
});

const pdfVide = (t) => t.trim() === '';
const mode = () => q('SELECT mode FROM fne_mode WHERE id = 1');
const attendre = async (f, ms) => { const fin = Date.now() + (ms || 20000); while (Date.now() < fin) { if (await f()) { return true; } await new Promise((r) => setTimeout(r, 200)); } return false; };
const message = (p) => p.evaluate(() => { const e = Ext.ComponentQuery.query('parametresfne #message')[0]; return e ? e.el.dom.textContent : ''; });
const bandeau = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.prestige-bandeau-fne')).filter((e) => e.offsetWidth > 0).map((e) => e.textContent).join('|'));
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible(true)).length);

/* bouton a confirmer : premier clic, texte d'attente lu, second clic apres la garde de 400 ms */
async function confirmer(p, requete, suffixe) {
  await V.cliquer(p, requete);
  await p.waitForTimeout(600);
  const arme = await p.evaluate((r) => { const b = Ext.ComponentQuery.query(r)[0]; return { t: b.getText(), arme: b.hasCls('prestige-confirmer-bouton') }; }, requete);
  const nf = await fenetres(p);
  const [rep] = await Promise.all([p.waitForResponse((r) => r.url().endsWith('/fne-parametres' + suffixe) && r.request().method() === 'POST', { timeout: 30000 }), V.cliquer(p, requete)]);
  const texte = await rep.text();
  await p.waitForTimeout(700);
  return { arme, fenetres: nf, statut: rep.status(), texte };
}
async function regler(p, compte, url, pdv, cle) {
  const f = `parametresfne #compte${compte} `;
  if (url) { await V.saisir(p, f + 'textfield[name=url]', url); } else { await V.cliquer(p, f + 'textfield[name=url]'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.keyboard.press('Tab'); }
  await V.saisir(p, f + 'textfield[name=pointDeVente]', pdv);
  if (cle) { await V.saisir(p, f + 'textfield[name=cle]', cle); }
  return confirmer(p, `parametresfne #btnEnregistrer${compte}`, '/comptes/' + compte);
}
async function ouvrirParametres(p) {
  await V.ouvrirMenu(p, 'PARAMETRAGES', 'Paramètres FNE');
  await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('parametresfne')[0]; return e && e.isVisible(true) && e.mode; }, null, { timeout: 60000 });
  await p.waitForTimeout(500);
}
const basculer = (p) => confirmer(p, 'parametresfne #btnBascule', '/bascule');
async function ouvrirFacture(p, code) {
  await V.ouvrirMenu(p, 'FACTURATION', 'Factures');
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('facturemanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  await p.waitForTimeout(1200);
  await V.saisir(p, 'facturemanager #rechecherFacture', code);
  await V.cliquer(p, 'facturemanager #btnRechercherFactures');
  await p.waitForFunction((c) => { const s = Ext.ComponentQuery.query('facturemanager')[0].getStore(); return !s.isLoading() && s.getCount() > 0 && s.findExact('str_CODE_FACTURE', c) >= 0; }, code, { timeout: 60000 });
  await p.waitForTimeout(600);
}
/* Icones FNE visibles de la ligne : { nom : infobulle }. L'habillage remplace certaines images par une classe
   « act-… » ; « certifier » et « certifiee » portent la meme, le rang de l'icone dans sa colonne les distingue. */
const NOM_ICONE = `(im) => { const c = im.className, s = im.getAttribute('src') || '';
  if (/act-certifier/.test(c)) { return /x-action-col-0/.test(c) ? 'certifier' : 'certifiee'; }
  return /act-telecharger/.test(c) ? 'telecharger' : /retour\\.png/.test(s) ? 'avoir' : /recu\\.png/.test(s) ? 'avoir-emis' : ''; }`;
const icones = (p, id) => p.evaluate(([id, nom]) => {
  const g = Ext.ComponentQuery.query('facturemanager')[0], n = g.getView().getNode(g.getStore().findExact('lg_FACTURE_ID', id)), r = {}, f = (0, eval)(nom);
  n.querySelectorAll('img.x-action-col-icon').forEach((im) => { if (im.offsetWidth > 0 && f(im)) { r[f(im)] = im.getAttribute('data-qtip') || ''; } });
  return r;
}, [id, NOM_ICONE]);
async function cliquerIcone(p, id, icone) {
  const h = await p.evaluateHandle(([id, icone, nom]) => {
    const g = Ext.ComponentQuery.query('facturemanager')[0], n = g.getView().getNode(g.getStore().findExact('lg_FACTURE_ID', id)), f = (0, eval)(nom);
    return Array.from(n.querySelectorAll('img.x-action-col-icon')).find((im) => im.offsetWidth > 0 && f(im) === icone);
  }, [id, icone, NOM_ICONE]);
  if (!h.asElement()) { throw new Error('Icône « ' + icone + ' » absente : ' + JSON.stringify(await icones(p, id))); }
  await h.asElement().click();
}
async function lireMessage(p) {
  await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox').some((b) => b.isVisible() && b.down('#ok') && b.down('#ok').isVisible()), null, { timeout: 60000 });
  const t = await p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((b) => b.isVisible()).map((b) => b.el.dom.textContent).join(' '));
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  await p.evaluate(() => Ext.ComponentQuery.query('messagebox').forEach((b) => { if (b.isVisible()) { b.hide(); } }));
  await p.waitForFunction(() => !Ext.ComponentQuery.query('facturemanager')[0].getStore().isLoading(), null, { timeout: 60000 });
  await p.waitForTimeout(500);
  return t;
}
async function preparer(p, id) {
  await cliquerIcone(p, id, 'certifier');
  await p.waitForFunction(() => Ext.ComponentQuery.query('combo[name=typeInvoice]').some((c) => c.isVisible(true)), null, { timeout: 15000 });
  await V.choisir(p, 'combo[name=typeInvoice]', 'Facture');
}
async function certifier(p, id) {
  await preparer(p, id);
  await V.cliquer(p, 'window button[text=Valider]');
  return lireMessage(p);
}
async function avoir(p, id) {
  await cliquerIcone(p, id, 'avoir');
  await p.waitForTimeout(600);
  await p.click('.prestige-confirmer-icone');
  return lireMessage(p);
}

(async () => {
  /* jeu d'essai cree par le test, marque ZZE2E : une facture de deux dossiers, et un groupe de deux factures. Chaque
     dossier est une copie d'un vrai dossier de la base (memes vente, taux et organisme), seule la copie est modifiee. */
  const M = 'ZZE2E-FNE-' + process.pid;
  const modeles = lignes(`SELECT d.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID, c.lg_TIERS_PAYANT_ID, d.int_PRICE, d.lg_PREENREGISTREMENT_ID FROM t_preenregistrement_compte_client_tiers_payent d
    JOIN t_compte_client_tiers_payant c ON c.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = d.lg_COMPTE_CLIENT_TIERS_PAYANT_ID
    WHERE d.int_PRICE > 0 AND EXISTS (SELECT 1 FROM t_preenregistrement_detail x WHERE x.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID)
      AND c.lg_TIERS_PAYANT_ID = (SELECT c2.lg_TIERS_PAYANT_ID FROM t_preenregistrement_compte_client_tiers_payent d2 JOIN t_compte_client_tiers_payant c2 ON c2.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = d2.lg_COMPTE_CLIENT_TIERS_PAYANT_ID
        WHERE d2.int_PRICE > 0 GROUP BY c2.lg_TIERS_PAYANT_ID HAVING COUNT(DISTINCT d2.int_PRICE) > 1 ORDER BY COUNT(*) DESC LIMIT 1)
    ORDER BY d.dt_CREATED DESC LIMIT 2`);
  ok('Jeu d\'essai : deux dossiers de montants à copier', modeles.length === 2, JSON.stringify(modeles.map((x) => x[2]))); if (modeles.length < 2) { process.exit(1); }
  const compter = () => ['t_facture', 't_facture_detail', 't_groupe_factures', 't_preenregistrement_compte_client_tiers_payent', 't_preenregistrement_detail', 't_preenregistrement'].map((t) => q('SELECT COUNT(*) FROM ' + t)).join('/');
  const retirer = () => q(`DELETE FROM fne_invoice WHERE facture_id LIKE '${M}-%'; DELETE FROM t_groupe_factures WHERE lg_FACTURES_ID LIKE '${M}-%'; DELETE FROM t_facture_detail WHERE lg_FACTURE_ID LIKE '${M}-%';
    DELETE FROM t_facture WHERE lg_FACTURE_ID LIKE '${M}-%'; DELETE FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID LIKE '${M}-%';
    DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'; DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID LIKE '${M}-%'`);
  const comptes0 = compter();
  process.on('uncaughtException', (e) => { console.log('FAIL  Préparation du jeu d\'essai  [' + String(e.stack).slice(0, 600) + ']'); retirer(); process.exit(1); });
  process.on('unhandledRejection', (e) => { throw e; });
  const creer = (n, dossiers) => {
    const id = M + '-' + n, total = dossiers.reduce((t, x) => t + Number(x[2]), 0);
    q(`INSERT INTO t_facture (lg_FACTURE_ID, dt_DATE_FACTURE, dbl_MONTANT_CMDE, str_CODE_FACTURE, dbl_MONTANT_PAYE, dt_DEBUT_FACTURE, dt_FIN_FACTURE, int_NB_DOSSIER, str_CUSTOMER, tiersPayant, dbl_MONTANT_RESTANT, str_STATUT, dt_CREATED, dt_UPDATED, lg_TYPE_FACTURE_ID, dbl_MONTANT_Brut, montantVente, template)
      VALUES ('${id}', NOW(), ${total}, 'ZF${process.pid}${n}', 0, CURDATE(), CURDATE(), ${dossiers.length}, '${dossiers[0][1]}', '${dossiers[0][1]}', ${total}, 'enable', NOW(), NOW(), '3', ${total}, ${total}, 0)`);
    /* un seul dossier par vente et par client (index un_vente_tp) : la vente et ses lignes sont copiees aussi */
    dossiers.forEach((x, i) => q(`CREATE TEMPORARY TABLE tmp_v SELECT * FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${x[3]}';
      UPDATE tmp_v SET lg_PREENREGISTREMENT_ID = '${id}-V${i}'; INSERT INTO t_preenregistrement SELECT * FROM tmp_v;
      CREATE TEMPORARY TABLE tmp_l SELECT * FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${x[3]}';
      SET @n := 0; UPDATE tmp_l SET lg_PREENREGISTREMENT_DETAIL_ID = CONCAT('${id}-V${i}-', @n := @n + 1), lg_PREENREGISTREMENT_ID = '${id}-V${i}';
      INSERT INTO t_preenregistrement_detail SELECT * FROM tmp_l;
      CREATE TEMPORARY TABLE tmp_d SELECT * FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = '${x[0]}';
      UPDATE tmp_d SET lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = '${id}-D${i}', lg_PREENREGISTREMENT_ID = '${id}-V${i}', str_STATUT_FACTURE = 'paid';
      INSERT INTO t_preenregistrement_compte_client_tiers_payent SELECT * FROM tmp_d;
      INSERT INTO t_facture_detail (lg_FACTURE_DETAIL_ID, str_REF, dbl_MONTANT, dbl_MONTANT_PAYE, dbl_MONTANT_RESTANT, lg_FACTURE_ID, str_STATUT, dt_CREATED, dt_UPDATED, P_KEY, dbl_MONTANT_Brut, montantVente, dateOperation, taux)
      VALUES ('${id}-L${i}', '${id}-D${i}', ${x[2]}, 0, ${x[2]}, '${id}', 'enable', NOW(), NOW(), '${id}-V${i}', ${x[2]}, ${x[2]}, NOW(), 80)`));
    return [id, `ZF${process.pid}${n}`];
  };
  const [ID, CODE] = creer(1, modeles), G1 = creer(2, [modeles[0]]), G2 = creer(3, [modeles[1]]);
  q([G1, G2].map((g) => `INSERT INTO t_groupe_factures (int_AMOUNT, lg_GROUPE_ID, lg_FACTURES_ID, dt_DEBUT_FACTURE, dt_FIN_FACTURE, int_NB_DOSSIER, str_CODE_FACTURE, dt_CREATED, dt_UPDATED, int_PAYE)
    VALUES (1, (SELECT MIN(lg_GROUPE_ID) FROM t_groupe_tierspayant), '${g[0]}', CURDATE(), CURDATE(), 1, 'ZG${process.pid}', NOW(), NOW(), 0)`).join(';'));
  const groupe = lignes(`SELECT GROUP_CONCAT(id SEPARATOR '_'), COUNT(*) FROM t_groupe_factures WHERE lg_FACTURES_ID LIKE '${M}-%'`)[0];
  const etatFacture = (id) => q(`SELECT * FROM t_facture WHERE lg_FACTURE_ID = '${id}'`);
  const idsGroupe = groupe[0].split('_').map(Number).join(',');
  const etatGroupe = () => q(`SELECT t.* FROM t_facture t JOIN t_groupe_factures g ON g.lg_FACTURES_ID = t.lg_FACTURE_ID WHERE g.id IN (${idsGroupe}) ORDER BY t.lg_FACTURE_ID`);
  const S = 'zze2e_fne_' + process.pid;
  const jour0 = Number(q('SELECT COALESCE(MAX(id),0) FROM fne_journal')), piece0 = Number(q('SELECT COALESCE(MAX(num),0) FROM fne_piece_test'));
  const DOSSIERS = `SELECT str_REF FROM t_facture_detail WHERE lg_FACTURE_ID = '${ID}'`;
  q(`CREATE TABLE ${S}_mode AS SELECT * FROM fne_mode; CREATE TABLE ${S}_compte AS SELECT * FROM fne_compte;
     CREATE TABLE ${S}_cpt AS SELECT * FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID IN (SELECT lg_COMPTE_CLIENT_TIERS_PAYANT_ID FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN (${DOSSIERS}));
     CREATE TABLE ${S}_droit AS SELECT rp.* FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = 'P_SM_PARAMETRES_FNE'`);
  const journal0 = fs.existsSync(ENV_E2E.JOURNAL_SERVEUR) ? fs.statSync(ENV_E2E.JOURNAL_SERVEUR).size : -1;
  const facture0 = etatFacture(ID), groupe0 = etatGroupe();
  await new Promise((r) => faux.listen(PORT, '127.0.0.1', r));
  const b = await ENV_E2E.lancer(chromium), err = [], corpsApi = [];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'fne-'));
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('response', async (r) => { if (/\/api\/v1\/(fne|facture-tiers-payant)/.test(r.url())) { corpsApi.push(await r.text().catch(() => '')); } });
    const edition = async (nom) => {
      const r = await ctx.request.get(V.BASE + '/webservices/sm_user/facturation/ws_rp_facture_tiers_payant.jsp?lg_FACTURE_ID=' + ID, { maxRedirects: 0, timeout: 120000 });
      const o = editions.fichierEdition(r.headers().location || '');
      if (!fs.existsSync(o)) { return 'PDF absent (' + nom + ', ' + r.status() + ')'; }
      const texte = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', o, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\s+/g, ' ');
      fs.unlinkSync(o); // edition produite par le test
      return texte;
    };
    const excel = async () => {
      const r = await ctx.request.get(V.BASE + '/api/v1/facture-tiers-payant/export-excel/' + ID, { timeout: 60000 });
      const x = path.join(dossier, 'f.xlsx'); fs.writeFileSync(x, await r.body());
      return execFileSync('python', ['-c', 'import sys,openpyxl\nprint(" ".join(str(c) for l in openpyxl.load_workbook(sys.argv[1]).active.iter_rows(values_only=True) for c in l if c))', x], { encoding: 'utf8', maxBuffer: 1 << 26 });
    };

    /* depart connu : Production, compte Test vide, Production sans saisie */
    q("UPDATE fne_mode SET mode = 'PRODUCTION'; UPDATE fne_compte SET url = NULL, point_de_vente = NULL, cle_chiffree = NULL");
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirParametres(p);
    await E.controler(p, ok, { racine: 'parametresfne', grille: 'parametresfne #historique', libelle: 'Paramètres FNE',
      boutons: ['parametresfne #btnBascule', 'parametresfne #btnEnregistrerPRODUCTION', 'parametresfne #btnEnregistrerTEST'] });
    ok('Écran : mode Production au départ, sans bandeau', /PRODUCTION/.test(await p.evaluate(() => Ext.ComponentQuery.query('parametresfne #modeActif')[0].el.dom.textContent)) && await bandeau(p) === '');

    let r = await basculer(p);
    ok('Bascule : confirmation dans le bouton, aucune fenêtre', r.arme.arme && /Confirmer/.test(r.arme.t) && r.fenetres === 0, JSON.stringify(r.arme));
    ok('Bascule refusée tant que le compte Test est incomplet', r.statut === 400 && /Il manque : adresse, clé, point de vente/.test(await message(p)) && mode() === 'PRODUCTION', await message(p));
    r = await regler(p, 'PRODUCTION', 'http://exemple.invalid/autre', 'X', '');
    ok('Adresse mal formée refusée, rien d\'enregistré', r.statut === 400 && /Adresse refusée/.test(await message(p)) && q("SELECT COUNT(*) FROM fne_compte WHERE url IS NOT NULL") === '0', await message(p));

    r = await regler(p, 'PRODUCTION', adresse('prod'), 'PDV-PROD', CLE.prod);
    ok('Compte Production enregistré', r.statut === 200, await message(p));
    r = await regler(p, 'TEST', adresse('prod'), 'PDV-TEST', CLE.prod);
    r = await basculer(p);
    ok('Bascule refusée si le compte Test est le compte Production (même clé)', r.statut === 400 && mode() === 'PRODUCTION', await message(p));
    r = await regler(p, 'TEST', adresse('test').replace('127.0.0.1', 'localhost'), 'PDV-TEST', '');
    ok('Clé liée à son serveur : adresse d\'un autre serveur refusée sans nouvelle clé', r.statut === 400 && /saisissez aussi la clé/.test(await message(p)) && q("SELECT url FROM fne_compte WHERE mode = 'TEST'") === adresse('prod'), await message(p));
    r = await regler(p, 'TEST', '', 'PDV-TEST', '');
    ok('Clé liée à son serveur : adresse vidée, la clé part avec elle', r.statut === 200 && q("SELECT CONCAT(url IS NULL, cle_chiffree IS NULL) FROM fne_compte WHERE mode = 'TEST'") === '11', await message(p));
    r = await regler(p, 'TEST', adresse('test'), 'PDV-TEST', CLE.test);
    const cfg = lignes('SELECT mode, url, point_de_vente, cle_chiffree FROM fne_compte ORDER BY mode');
    ok('Base : deux comptes distincts, clés chiffrées', cfg.length === 2 && cfg[0][1] === adresse('prod') && cfg[1][1] === adresse('test') && cfg[1][2] === 'PDV-TEST'
      && cfg.every((c) => /^v1:/.test(c[3])) && JSON.stringify(cfg).indexOf('ZZE2E-CLE') < 0, JSON.stringify(cfg.map((c) => c.slice(0, 3))));
    if (!cfg.every((c) => c[1].startsWith('http://127.0.0.1:'))) { throw new Error('ARRET : une adresse FNE ne vise pas le faux serveur'); }

    r = await basculer(p);
    ok('Bascule en Test : effet immédiat, base et écran', r.statut === 200 && mode() === 'TEST' && /FNE EN MODE TEST/.test(await bandeau(p)), await bandeau(p));

    /* --- choix ouvert sur un second poste pendant que le mode change --- */
    const ctx2 = await b.newContext({ viewport: { width: 1366, height: 768 } }), p2 = await ctx2.newPage();
    await V.connexion(p2, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirFacture(p2, CODE);
    ok('Second poste : bandeau de test visible aussi (toute l\'officine)', /FNE EN MODE TEST/.test(await bandeau(p2)));
    await preparer(p2, ID);
    await basculer(p);
    await p2.evaluate(() => PrestigeModeFne.lire()); // relecture periodique, sans attendre la minute
    await attendre(async () => !(await p2.evaluate(() => PrestigeModeFne.test())));
    await V.cliquer(p2, 'window button[text=Valider]');
    const figee = await lireMessage(p2);
    ok('Mode changé pendant que le choix était ouvert : rien n\'est envoyé en réel, facture inchangée', appels.length === 0 && etatFacture(ID) === facture0 && /Rien n'a été envoyé/.test(figee), figee);
    await p2.evaluate(() => Ext.ComponentQuery.query('window').forEach((w) => { if (w.isVisible() && !w.isXType('messagebox')) { w.close(); } }));
    await basculer(p);
    await p2.evaluate(() => PrestigeModeFne.lire());
    const sansMode = await p.evaluate((id) => fetch('../api/v1/fne/invoices/sign/' + id + '/GROUPE_TAUX_TVA').then(async (x) => ({ s: x.status, t: await x.text() })), ID);
    ok('Demande sans mode (ancien écran en cache) : refusée en mode Test, rien d\'envoyé', sansMode.s === 400 && appels.length === 0, sansMode.t);
    refuser = true;
    const refus = await p.evaluate((id) => fetch('../api/v1/fne/invoices/sign/' + id + '/GROUPE_TAUX_TVA?mode=TEST').then(async (x) => ({ s: x.status, t: await x.text() })), ID);
    refuser = false; appels.length = 0;
    ok('Refus de la plateforme : message affiché, clé masquée, rien d\'enregistré', refus.s === 400 && /jeton \*\*\* refuse/.test(refus.t) && q(`SELECT COUNT(*) FROM fne_piece_test WHERE facture_id = '${ID}'`) === '0', refus.t);

    /* --- certification de test --- */
    await ouvrirFacture(p, CODE);
    ok('Factures : bandeau de test visible', /FNE EN MODE TEST/.test(await bandeau(p)));
    await E.controler(p, ok, { racine: 'facturemanager', libelle: 'Factures avec le bandeau de test',
      connus: [{ re: '^facturemanagerID : titre de colonne coupe', tailles: ['1280x600', '1366x768'], pourquoi: 'largeurs de colonnes de la liste, non touchees par ce travail' }] });
    let m = await certifier(p, ID);
    let a = appels[appels.length - 1] || {};
    ok('Certification de test : partie sur le compte Test, avec sa clé et son point de vente', appels.length === 1 && a.compte === 'test' && a.cle === CLE.test && a.corps.pointOfSale === 'PDV-TEST' && a.corps.items.length > 0, JSON.stringify({ n: appels.length, c: a.compte, pdv: a.corps && a.corps.pointOfSale }));
    ok('Message : certifiée en TEST', /en TEST, sans valeur fiscale/.test(m), m);
    ok('Facture inchangée en base par la certification de test', etatFacture(ID) === facture0);
    let pt = lignes(`SELECT type, reference, url, fne_id FROM fne_piece_test WHERE num > ${piece0} AND facture_id = '${ID}'`);
    ok('Pièce de test enregistrée à part, une seule', pt.length === 1 && pt[0][0] === 'SALE' && q(`SELECT COUNT(*) FROM fne_invoice WHERE facture_id = '${ID}'`) === '0', JSON.stringify(pt));
    const REF = pt.length ? pt[0][1] : 'absente';
    let ic = await icones(p, ID);
    const pdfTest = await edition('test'), xlsTest = await excel();
    if (pdfVide(pdfTest)) { console.log('INFO  Édition PDF vide sur ce poste (elle lit une autre base que Prestige) : mention du PDF non comparée ici.'); }
    ok('Rapprochement : référence de test identique à l\'écran, dans Excel, en base' + (pdfVide(pdfTest) ? '' : ' et sur le PDF'), JSON.stringify(ic).indexOf(REF) >= 0 && (pdfVide(pdfTest) || pdfTest.indexOf('SANS VALEUR FISCALE (' + REF + ')') >= 0) && xlsTest.indexOf('SANS VALEUR FISCALE (' + REF + ')') >= 0,
      REF + ' ; écran ' + (JSON.stringify(ic).indexOf(REF) >= 0) + ' ; pdf ' + (pdfTest.indexOf(REF) >= 0) + ' ' + pdfTest.slice(0, 120) + ' ; excel ' + (xlsTest.indexOf(REF) >= 0));

    /* --- second poste reste sur l'ancien mode --- */
    await ouvrirFacture(p2, CODE);
    await ouvrirParametres(p);
    r = await basculer(p);
    ok('Retour en Production', r.statut === 200 && mode() === 'PRODUCTION' && await bandeau(p) === '');
    const n0 = appels.length;
    m = await avoir(p2, ID);
    ok('Second poste resté en Test : rien n\'est envoyé, message clair', appels.length === n0 && /Rien n'a été envoyé/.test(m), m);
    await ctx2.close();

    /* --- certification reelle de la meme facture --- */
    await ouvrirFacture(p, CODE);
    ic = await icones(p, ID);
    ok('En Production : pas de bandeau, facture encore certifiable, aucune trace de test à l\'écran', await bandeau(p) === '' && 'certifier' in ic && !('certifiee' in ic) && JSON.stringify(ic).indexOf(REF) < 0, JSON.stringify(ic));
    const pdfProd = await edition('prod'), xlsProd = await excel();
    ok('En Production : PDF et Excel sans mention de test', !/SANS VALEUR FISCALE/.test(pdfProd + xlsProd) && !/PDF absent/.test(pdfProd), pdfProd.length);
    m = await certifier(p, ID); a = appels[appels.length - 1];
    ok('Certification réelle : compte Production, sa clé, son point de vente', appels.length === n0 + 1 && a.compte === 'prod' && a.cle === CLE.prod && a.corps.pointOfSale === 'PDV-PROD' && !/TEST/.test(m), JSON.stringify({ c: a.compte, m }));
    const vente = lignes(`SELECT id, type, reference FROM fne_invoice WHERE facture_id = '${ID}'`);
    ok('Pièce réelle en base : facture et fne_invoice', /\/prod\/verification\//.test(q(`SELECT fne_url FROM t_facture WHERE lg_FACTURE_ID = '${ID}'`)) && vente.length === 1 && vente[0][1] === 'SALE', JSON.stringify(vente));

    /* --- avoir de test : la facture ne bouge pas --- */
    await ouvrirParametres(p); await basculer(p);
    await ouvrirFacture(p, CODE);
    const avant = etatFacture(ID), dossiers = () => q(`SELECT * FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN (${DOSSIERS}) ORDER BY 1`), d0 = dossiers();
    m = await avoir(p, ID); a = appels[appels.length - 1];
    ok('Avoir de test : même compte que sa pièce, facture et dossiers inchangés', a.avoir && a.compte === 'test' && a.cle === CLE.test && a.url.indexOf(pt[0][3]) > 0 && etatFacture(ID) === avant && dossiers() === d0 && /Avoir de TEST/.test(m), m);
    const n1 = appels.length;
    r = await p.evaluate((id) => fetch('../api/v1/fne/invoices/avoir/' + id + '?mode=TEST', { method: 'POST', headers: { 'Content-Type': 'application/json' } }).then(async (x) => ({ s: x.status, t: await x.text() })), ID);
    ok('Avoir d\'une pièce réelle refusé en mode Test, rien d\'envoyé', r.s === 400 && /Rebasculez en Production/.test(r.t) && appels.length === n1, r.t);

    /* --- groupe, en Test --- */
    {
      const g1 = await p.evaluate((ids) => fetch('../api/v1/fne/invoices/sign-group?mode=TEST&typeInvoice=GROUPE_TAUX_TVA&ids=' + ids).then((x) => x.json()), groupe[0]);
      const g2 = await p.evaluate((ids) => fetch('../api/v1/fne/invoices/avoir-group?mode=TEST', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'ids=' + ids }).then((x) => x.json()), groupe[0]);
      const ag = appels.slice(n1);
      ok('Groupe en Test : toutes les factures certifiées puis avoirées sur le compte Test, factures inchangées', g1.certifiees === Number(groupe[1]) && g2.emis === Number(groupe[1]) && ag.length === 2 * Number(groupe[1]) && ag.every((x) => x.compte === 'test') && etatGroupe() === groupe0, JSON.stringify({ g1, g2, n: ag.length }));
    }

    /* --- avoir reel --- */
    await ouvrirParametres(p); await basculer(p);
    await ouvrirFacture(p, CODE);
    m = await avoir(p, ID); a = appels[appels.length - 1];
    ok('Avoir réel : compte Production, sur la pièce réelle, facture annulée comme avant', a.avoir && a.compte === 'prod' && a.cle === CLE.prod && a.url.indexOf(vente[0][0]) > 0 && q(`SELECT str_STATUT FROM t_facture WHERE lg_FACTURE_ID = '${ID}'`) === 'avoir'
      && q(`SELECT GROUP_CONCAT(DISTINCT str_STATUT_FACTURE) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN (${DOSSIERS})`) === 'unpaid', m + ' ; restant ' + q(`SELECT dbl_MONTANT_RESTANT FROM t_facture WHERE lg_FACTURE_ID = '${ID}'`));

    /* --- journal --- */
    await ouvrirParametres(p);
    const ecran = await p.evaluate(() => Ext.ComponentQuery.query('parametresfne #historique')[0].getStore().data.items.map((x) => [x.get('action'), x.get('compte'), x.get('champ'), x.get('ancien'), x.get('nouveau'), x.get('auteur')].join('~')));
    const base = lignes(`SELECT action, COALESCE(compte,''), champ, COALESCE(ancien,''), COALESCE(nouveau,''), auteur FROM fne_journal WHERE id > ${jour0} ORDER BY id DESC`).map((l) => l.join('~'));
    ok('Historique : écran = base, 6 bascules, auteur connu', base.length > 0 && base.every((l, i) => ecran[i] === l) && base.filter((l) => /^BASCULE/.test(l)).length === 6 && base.every((l) => l.split('~')[5]), base.length + ' lignes : ' + base.slice(0, 3).join(' ; '));
    /* PROD : adresse, pdv, cle ; TEST : adresse, pdv, cle ; adresse et cle retirees ; adresse, cle */
    ok('Historique : 10 modifications tracées, ni plus ni moins', base.filter((l) => /^REGLAGE/.test(l)).length === 10, base.filter((l) => /^REGLAGE/.test(l)).length);

    /* --- secrets --- */
    const html = await p.content(), trace = q(`SELECT GROUP_CONCAT(reponse) FROM fne_piece_test WHERE num > ${piece0}`) + q(`SELECT GROUP_CONCAT(response) FROM fne_invoice WHERE id LIKE 'ZZE2E-%'`) + base.join();
    let serveur = '';
    if (journal0 >= 0) { const t = fs.readFileSync(ENV_E2E.JOURNAL_SERVEUR); serveur = t.slice(t.length >= journal0 ? journal0 : 0).toString('latin1'); }
    ok('Clés absentes de la page, des réponses de l\'API, de la base et du journal du serveur', journal0 >= 0 && [html, corpsApi.join(), trace, serveur].every((t) => t.indexOf('ZZE2E-CLE') < 0), 'journal lu : ' + serveur.length);

    /* --- droit --- */
    q("DELETE rp FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = 'P_SM_PARAMETRES_FNE'");
    const ctx3 = await b.newContext({ viewport: { width: 1280, height: 600 } }), p3 = await ctx3.newPage();
    await V.connexion(p3, ENV_E2E.LOGIN, 'e2etest');
    const sans = await p3.evaluate(async () => {
      let menu = false; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'parametresfne') { menu = true; } });
      const l = await fetch('../api/v1/fne-parametres'), b = await fetch('../api/v1/fne-parametres/bascule', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"depuis":"PRODUCTION","vers":"TEST"}' });
      return { menu, lire: l.status, basculer: b.status, mode: (await fetch('../api/v1/fne-parametres/mode')).status };
    });
    ok('Sans le droit : menu absent, lecture et bascule refusées, mode lisible pour le bandeau', !sans.menu && sans.lire === 403 && sans.basculer === 403 && sans.mode === 200 && mode() === 'PRODUCTION', JSON.stringify(sans));
    await ctx3.close();
    ok('Aucune erreur JavaScript', err.length === 0, err.slice(0, 3).join(' | '));
  } catch (e) { ok('Déroulé sans erreur', false, String(e.stack).slice(0, 1500)); } finally {
    await b.close().catch(() => {});
    faux.close();
    const cols = (t) => q(`SELECT GROUP_CONCAT(CONCAT('t.\`', COLUMN_NAME, '\` = s.\`', COLUMN_NAME, '\`')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND EXTRA NOT LIKE '%GENERATED%'`);
    const remettre = (t, s, cle) => q(`SET SESSION group_concat_max_len = 100000; UPDATE ${t} t JOIN ${S}_${s} s ON s.${cle} = t.${cle} SET ${cols(t)}`);
    remettre('t_compte_client_tiers_payant', 'cpt', 'lg_COMPTE_CLIENT_TIERS_PAYANT_ID');
    retirer();
    q(`DELETE FROM fne_piece_test WHERE num > ${piece0} AND fne_id LIKE 'ZZE2E-%';
       DELETE FROM fne_journal WHERE id > ${jour0}; REPLACE INTO fne_mode SELECT * FROM ${S}_mode; REPLACE INTO fne_compte SELECT * FROM ${S}_compte;
       INSERT IGNORE INTO t_role_privelege SELECT * FROM ${S}_droit`);
    ok('Remise en état : aucune facture ni dossier d\'essai restant, réglages et droit comme au départ', compter() === comptes0
      && q(`SELECT COUNT(*) FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = 'P_SM_PARAMETRES_FNE'`) === q(`SELECT COUNT(*) FROM ${S}_droit`)
      && q(`SELECT COUNT(*) FROM fne_compte c JOIN ${S}_compte s ON s.mode = c.mode AND s.url <=> c.url AND s.cle_chiffree <=> c.cle_chiffree`) === '2');
    q(['mode', 'compte', 'cpt', 'droit'].map((t) => `DROP TABLE IF EXISTS ${S}_${t}`).join(';'));
  }
  const ko = res.filter((r) => !r.c).length;
  console.log(`\n${res.length - ko}/${res.length} controles au vert`);
  process.exit(ko ? 1 : 0);
})();
