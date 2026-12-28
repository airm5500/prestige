/* Retour fournisseur du 10/12 (providence, BL R40243437) : un retour seulement commence, jamais valide ni mis en
 * attente, reservait les boites du BL et restait en base. Depuis la fenetre du 28/12, rien n'est ecrit avant la mise en
 * attente ou la validation. Par l'ecran « Retours fournisseurs » (clics de l'utilisateur) :
 *  - fermer un retour qui porte un produit demande dans la fenetre : continuer garde la saisie, abandonner ne laisse
 *    rien en base ; page rechargee en pleine saisie : rien non plus ;
 *  - le bouton « Valider le retour » est vert ;
 *  - un retour en saisie laisse par un autre poste et un retour des manquants ne comptent pas dans le plafond du BL ;
 *  - le plafond est reverifie a la mise en attente et a la validation ; un retour abandonne ne compte pas ;
 *  - le message ne dit plus « deja retournee(s) » ;
 *  - une saisie sans activite depuis 24 h est retiree a la creation d'un retour ; une saisie plus recente et un retour
 *    envoye au grossiste sont gardes.
 * Donnees d'essai (prefixe E2E-RN-) retirees a la fin ; aucun retour n'est valide, le stock ne bouge pas.
 * Lancement seul : node src/test/e2e/retours/test-retour-essai-non-valide-1012.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const V = require('../support/fenetre-retour');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const M = 'E2E-RN-';
const REF = 'E2ERN' + String(Date.now()).slice(-5);
const RECU = 3;
const [P, CIP, G1] = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.lg_GROSSISTE_ID) FROM t_famille f"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_PAF > 0 AND f.int_PRICE > 0 AND s.int_NUMBER_AVAILABLE BETWEEN 10 AND 50"
  + " AND f.lg_GROSSISTE_ID IS NOT NULL AND LENGTH(f.int_CIP) >= 6 ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET 9").split('|');
const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MOTIF = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1');
const BL = M + 'BL', LIGNE = BL + '-D', ORDRE = M + 'O';
const stock = () => q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable'`);

function retirer() {
  const rets = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_RETOUR_FRS_ID, "'")), "''") FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID = '${BL}'`
    + ` OR lg_RETOUR_FRS_ID LIKE '${M}%' OR lg_RETOUR_FRS_ID IN (SELECT d.lg_RETOUR_FRS_ID FROM t_retour_fournisseur_detail d WHERE d.bonLivraisonDetail_id = '${LIGNE}')`);
  exec(`DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${rets});`
    + `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${rets}); DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${rets});`
    + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}';`
    + `DELETE FROM t_order WHERE lg_ORDER_ID = '${ORDRE}';`);
}
/* BL entre en stock (is_Closed), une ligne du produit : RECU boites recues */
function bon() {
  const [paf, prix, zone] = q(`SELECT CONCAT_WS('|', int_PAF, int_PRICE, IFNULL(lg_ZONE_GEO_ID, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${P}'`).split('|');
  const quand = 'NOW() - INTERVAL 2 HOUR';
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` VALUES ('${ORDRE}', '${ORDRE}', 1, '${G1}', '${ADMIN}', 'is_Closed', ${quand}, ${quand}, 0, 0, 0);`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` VALUES ('${BL}', '${REF}', ${quand}, ${RECU * paf}, 0, ${RECU * paf}, '${ORDRE}', 'is_Closed', ${quand}, ${quand}, '${ADMIN}');`
    + `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT)`
    + ` VALUES ('${LIGNE}', '${G1}', '${P}', '${BL}', ${RECU}, 0, ${RECU}, ${prix}, ${prix}, ${paf}, ${paf}, ${zone ? `'${zone}'` : 'NULL'}, 'is_Closed', ${quand}, ${quand}, 0);`);
}
/* retour pose en base, comme le laisse un autre poste : etat, quantite, date (expression SQL), envoi PharmaML */
function retourAutrePoste(x, statut, qte, quand, pml, manquants) {
  const id = M + x;
  exec(`INSERT INTO t_retour_fournisseur (lg_RETOUR_FRS_ID, str_REF_RETOUR_FRS, lg_BON_LIVRAISON_ID, lg_GROSSISTE_ID, lg_USER_ID, dt_DATE, str_REPONSE_FRS, str_COMMENTAIRE, str_STATUT, dt_CREATED, dt_UPDATED, dl_AMOUNT, str_PML_STATUT, bool_SANS_SORTIE_STOCK)`
    + ` VALUES ('${id}', '${('RN' + x + REF).slice(0, 20)}', '${BL}', '${G1}', '${ADMIN}', ${quand}, '', '', '${statut}', ${quand}, ${quand}, 0, ${pml ? `'${pml}'` : 'NULL'}, ${manquants ? 1 : 0});`
    + `INSERT INTO t_retour_fournisseur_detail (lg_RETOUR_FRS_DETAIL, lg_RETOUR_FRS_ID, lg_FAMILLE_ID, lg_MOTIF_RETOUR, int_NUMBER_RETURN, int_STOCK, str_STATUT, dt_CREATED, dt_UPDATED, int_NUMBER_ANSWER, int_PAF, bonLivraisonDetail_id)`
    + ` VALUES ('${id}-D', '${id}', '${P}', '${MOTIF}', ${qte}, 0, 'is_Process', ${quand}, ${quand}, 0, 0, '${LIGNE}');`);
  return id;
}
const etat = (id) => q(`SELECT IFNULL((SELECT str_STATUT FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${id}'), 'absent')`);
/* retours de l'ecran (hors ceux poses par le test) : nombre, etats, boites */
const ecran = () => q(`SELECT CONCAT(COUNT(DISTINCT r.lg_RETOUR_FRS_ID), ' retour(s) ', IFNULL(GROUP_CONCAT(DISTINCT r.str_STATUT), ''), ' ', IFNULL(SUM(d.int_NUMBER_RETURN), 0), ' boite(s)')`
  + ` FROM t_retour_fournisseur r LEFT JOIN t_retour_fournisseur_detail d ON d.lg_RETOUR_FRS_ID = r.lg_RETOUR_FRS_ID`
  + ` WHERE r.lg_BON_LIVRAISON_ID = '${BL}' AND r.lg_RETOUR_FRS_ID NOT LIKE '${M}%'`);
const lignesOrphelines = () => q(`SELECT COUNT(*) FROM t_retour_fournisseur_detail d WHERE d.bonLivraisonDetail_id = '${LIGNE}'`
  + ` AND NOT EXISTS (SELECT 1 FROM t_retour_fournisseur r WHERE r.lg_RETOUR_FRS_ID = d.lg_RETOUR_FRS_ID)`);

(async () => {
  retirer();
  ok('Précondition : un produit en stock, un motif de retour', !!P && !!G1 && !!MOTIF, P + ' ' + G1 + ' ' + MOTIF);
  bon();
  const stockAvant = stock();

  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
    const p = await ctx.newPage();
    ctx.on('page', (pop) => { if (pop !== p) { pop.close().catch(() => {}); } });
    p.on('pageerror', (e) => err.push(e.message));
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    const m = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await m.count()) { await m.click().catch(() => {}); }

    const listeVisible = async () => {
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      await p.waitForTimeout(800);
    };
    /* le menu « Retours fournisseurs » : quitte l'ecran en cours */
    const listeRetours = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('retourfrsmanager', 'Retours fournisseurs', ''));
      await listeVisible();
    };
    const fenetre = () => p.evaluate(() => Ext.Msg.isVisible() || Ext.ComponentQuery.query('window').some((w) => w.isVisible() && w.modal && w.xtype !== 'retourfournisseurfenetre'));
    const nouveauRetour = async () => { await V.fermer(p); await listeRetours(); await V.nouveau(p, REF, BL); };
    const vide = () => ecran().startsWith('0 retour') && lignesOrphelines() === '0';

    /* 0. aucun produit : la fenetre se ferme au premier clic */
    await nouveauRetour();
    await p.click(V.F + ' .vc-croix');
    await V.fermee(p, 5000).catch(() => {});
    ok('Sans produit : la fenêtre se ferme au premier clic', !(await p.locator(V.F).count()) && vide(), ecran());

    /* 1. le cas du 10/12 : 3 boites sur 3 recues, puis on quitte sans valider ni mettre en attente */
    await nouveauRetour();
    await V.poser(p, CIP, RECU);
    let e = await V.etat(p);
    ok('Retour commencé : 3 boîtes sur 3 reçues, rien en base', e.lignes[0].quantite === '3' && !e.lignes[0].faute && e.boutons.valider === 'actif' && vide(), ecran() + ' ' + JSON.stringify(e.lignes));
    const vert = await p.evaluate((x) => getComputedStyle(document.querySelector(x)).backgroundColor, V.bouton('valider'));
    ok('Le bouton « Valider le retour » est vert', vert === 'rgb(46, 125, 50)', vert);
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(400);
    await p.click(V.F + ' .vc-croix');
    await p.waitForTimeout(300);
    const question = await p.textContent(V.F + ' .rf-question').catch(() => '');
    const cliquables = await Promise.all(['continuer', 'quitter'].map((a) => p.locator(V.bouton(a)).click({ trial: true, timeout: 5000 }).then(() => true).catch(() => false)));
    ok('Fermer un retour qui porte un produit : la question et ses deux boutons sont dans la fenêtre, cliquables en 1280 × 600', /ni validé ni mis en attente/.test(question) && cliquables.every(Boolean) && !(await fenetre()), question + ' ' + cliquables);
    await p.click(V.bouton('continuer'));
    e = await V.etat(p);
    ok('« Continuer la saisie » : la ligne est toujours là', e.lignes.length === 1 && e.lignes[0].quantite === '3', JSON.stringify(e.lignes));
    await p.click(V.F + ' .vc-croix');
    await p.click(V.bouton('quitter'));
    await V.fermee(p, 5000);
    await p.setViewportSize({ width: 1600, height: 950 });
    ok('« Abandonner ce retour » : retour à la liste, rien en base', vide(), ecran());

    /* 2. page rechargee en pleine saisie (navigateur ferme, coupure) : rien ne reste, les 3 boites sont libres */
    await nouveauRetour();
    await V.poser(p, CIP, RECU);
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && Ext.ComponentQuery.query('navigation').length, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    ok('Page rechargée en pleine saisie : rien en base', vide(), ecran());

    /* 4. saisie laissee par un autre poste et retour des manquants : ils ne prennent rien */
    const manquants = retourAutrePoste('M', 'is_Waiting', 5, 'NOW()', null, true);
    const autre = retourAutrePoste('A', 'is_Process', RECU, 'NOW()');
    await nouveauRetour();
    await V.poser(p, CIP, RECU);
    e = await V.etat(p);
    ok('Une saisie en cours sur un autre poste et un retour des manquants ne réservent pas les boîtes', !e.lignes[0].faute && e.lignes[0].max === '3' && etat(autre) === 'is_Process' && etat(manquants) === 'is_Waiting', JSON.stringify(e.lignes));

    /* 5. l'autre poste met son retour en attente entre-temps : le plafond est reverifie a la mise en attente */
    exec(`UPDATE t_retour_fournisseur SET str_STATUT = 'is_Waiting', dt_ATTENTE = NOW(), lg_USER_ATTENTE = '${ADMIN}' WHERE lg_RETOUR_FRS_ID = '${autre}'`);
    const a5 = await V.confirmer(p, 'attente');
    const m5 = await V.refus(p);
    ok('Mise en attente : confirmation dans le bouton', /Confirmer/.test(a5), a5);
    ok('Mise en attente refusée : les 3 boîtes sont déjà sur un retour en attente, rien n\'est écrit', vide() && !!m5, ecran() + ' ' + m5);
    ok('Le refus est dit dans la fenêtre, la saisie est gardée, et il ne parle pas de boîtes « déjà retournées »', /en attente de validation/.test(m5) && !/déjà retournée/.test(m5) && !(await fenetre()) && (await V.etat(p)).lignes.length === 1, m5);

    /* 6. meme controle a la validation : rien ne sort du stock */
    await V.confirmer(p, 'valider');
    const m6 = await V.refus(p);
    ok('Validation refusée pour la même raison, rien ne sort du stock', /en attente de validation/.test(m6) && vide() && stock() === stockAvant, ecran() + ' stock ' + stock() + '/' + stockAvant + ' ' + m6);

    /* 7. un retour abandonne ne compte pas : la mise en attente passe */
    exec(`UPDATE t_retour_fournisseur SET str_STATUT = 'is_Abandoned' WHERE lg_RETOUR_FRS_ID = '${autre}'`);
    await V.confirmer(p, 'attente');
    const ferme7 = await V.fermee(p, 15000).then(() => true).catch(() => false);
    ok('Un retour abandonné ne compte pas : mise en attente acceptée', ferme7 && ecran() === '1 retour(s) is_Waiting 3 boite(s)', ecran() + ' ' + (ferme7 ? '' : await V.message(p)));

    /* 8. saisies de la veille : retirees a la creation d'un retour ; un retour envoye au grossiste est garde.
          Les 3 boites sont en attente : un autre retour d'une boite est refuse. */
    const veille = retourAutrePoste('V', 'is_Process', 1, 'NOW() - INTERVAL 2 DAY');
    const recente = retourAutrePoste('H', 'is_Process', 1, 'NOW() - INTERVAL 13 HOUR');
    const envoye = retourAutrePoste('E', 'is_Process', 1, 'NOW() - INTERVAL 2 DAY', 'ENVOYE');
    const attenteVeille = retourAutrePoste('W', 'is_Refused', 1, 'NOW() - INTERVAL 2 DAY');
    await nouveauRetour();
    e = await V.etat(p);
    ok('Boîtes déjà sur un retour en attente : le produit le dit et ne s\'ajoute pas', e.produits.length === 1 && e.produits[0].inactif && e.produits[0].marque === 'Déjà retourné', JSON.stringify(e.produits));
    const r8 = await p.evaluate(async ([bl, l, m]) => (await fetch('../api/v1/retourfournisseur/saisie', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ blId: bl, lignes: [{ ligneBlId: l, quantite: 1, reserve: 0, motif: m }] }) })).json(), [BL, LIGNE, MOTIF]);
    ok('… et le serveur le refuse, rien n\'est créé', r8.success === false && ecran() === '1 retour(s) is_Waiting 3 boite(s)', ecran() + ' ' + JSON.stringify(r8).slice(0, 250));
    ok('Le message dit où sont les boîtes (retours validés ou en attente), plus « déjà retournée(s) »',
      /3 reçue\(s\), 3 déjà sur d'autres retours validés ou en attente de validation/.test(String(r8.msg)) && !/déjà retournée/.test(String(r8.msg)), r8.msg);
    ok('Saisie sans activité depuis plus de 24 h : retirée de la base', etat(veille) === 'absent' && lignesOrphelines() === '0', etat(veille));
    ok('Saisie vieille de 13 h (écran resté ouvert, garde de nuit) : gardée', etat(recente) === 'is_Process', etat(recente));
    ok('Retour en saisie déjà envoyé au grossiste : gardé', etat(envoye) === 'is_Process', etat(envoye));
    ok('Retour refusé de la veille : gardé', etat(attenteVeille) === 'is_Refused', etat(attenteVeille));
    ok('Le stock n\'a pas bougé', stock() === stockAvant, stock() + '/' + stockAvant);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack + ' ' + err.join(' | '));
  } finally {
    await b.close();
    retirer();
    ok('Données d\'essai retirées', q(`SELECT COUNT(*) FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID = '${BL}' OR lg_RETOUR_FRS_ID LIKE '${M}%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === '0' && lignesOrphelines() === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
