/* DEMANDE DU 24/12 : FRAIS D'EXPEDITION SAISIS A LA MAIN, OBLIGATOIRES SI LA CASE DU GROSSISTE EST COCHEE.
 *
 * Parcours reel, compte e2e-sa, un grossiste dont la case « Ajout frais d'expédition » est posee puis remise :
 *  A. commande a 3 lignes, « Créer le bon de livraison » : champ « Frais d'expédition » visible et vide ; ergonomie de la
 *     fenetre a 1366x768, 1920x1080 et 1280x600 ; « Enregistrer » sans frais : rien n'est envoye, message a cote du champ,
 *     curseur dedans, aucune fenetre ; montant illisible et montant superieur au HT refuses de meme ; puis 4 500 : cree
 *     sans question d'ecart (HT = commande + frais) ;
 *  B. 0 saisi expres : accepte ; a l'entree en stock, 0 affiche, rien n'est redemande ;
 *  C. frais importes (17 760) proposes, corriges a 9 000 : le BL et la commande portent la derniere valeur ;
 *  D. case decochee : aucun champ, BL cree comme avant ;
 *  F. commande importee sans ligne de frais, « Créer les BL importés » : signalee « à saisir avant l'entrée en stock »,
 *     BL cree ; detail du BL : champ vide, « ENTREE EN STOCK » : aucune question, message a cote du champ ; le serveur
 *     refuse aussi (validerbl) ; ergonomie du detail aux trois tailles ; 3 200, puis 2 000 : HT = lignes + derniers frais
 *     (jamais deux fois) ; entree en stock complete.
 *  Rapprochement : saisie = base = liste des BL = detail = pointage BL ; journal « Modifications des BL ».
 *  Bilan : creation = aucun mouvement ni stock ; entree = stock + quantites, un mouvement par ligne, une transaction au
 *  TTC frais compris. Etat de controle : la modification d'un BL avec frais attend HT = lignes + frais.
 *  Reglement : aucun reste a payer avant ; transaction d'achat = TTC corrige ; reglement en partie : reste a payer du BL et
 *  de la transaction = TTC corrige - regle.
 * Donnees marquees ZZE2E, retirees ; produits et fiche grossiste remis.
 * Lancement seul : node src/test/e2e/frais/test-frais-expedition-saisie-2412.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
require('../outils/controle-tva-coupe'); /* TVA quelconque : hors sujet ici */
const vues = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n').trim();
const SUF = String(Date.now()).slice(-5), MARQUE = 'ZZE2E' + SUF;
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const CAND = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND f.int_PRICE > 100 AND f.int_PAF > 0 AND s.int_NUMBER_AVAILABLE BETWEEN 1 AND 500"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (f.int_T IS NULL OR f.int_T = '')"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1";
const G = q('SELECT f.lg_GROSSISTE_ID' + CAND + ' AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1');
const REGLAGE0 = q(`SELECT bool_FRAIS_EXPEDITION FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const PR = q(`SELECT f.lg_FAMILLE_ID, f.int_PAF, f.int_PRICE${CAND} AND f.lg_GROSSISTE_ID = '${G}' ORDER BY f.lg_FAMILLE_ID LIMIT 3 OFFSET 19`).split('\n').filter(Boolean).map((l) => l.split('\t'));
const LISTE = PR.map((x) => `'${x[0]}'`).join(',') || "''";
const QTE = { A: [2, 4, 1], B: [1, 1, 3], C: [5, 2, 2], D: [3, 1, 1], F: [2, 6, 3] };
const lignes = (k) => QTE[k].reduce((s, n, i) => s + n * Number(PR[i][1]), 0);
const TVA = 137, FRAIS = { A: 4500, B: 0, C: 9000, D: 0, F: 2000 }, IMPORT_C = 17760;
const CMD = (k) => MARQUE + '-' + k, REF = (k) => MARQUE + k;
const CLES = Object.keys(QTE), CMDS = CLES.map((k) => `'${CMD(k)}'`).join(',');
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];
const reglage = (n) => q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ${n} WHERE lg_GROSSISTE_ID = '${G}'`);
const STOCK = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', int_NUMBER_AVAILABLE, '/', int_NUMBER) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE}) AND lg_EMPLACEMENT_ID = '1'`);
const MVTS = () => Number(q(`SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${LISTE}) AND createdAt >= '${DEBUT}'`));
const bl = (k) => { const l = q(`SELECT lg_BON_LIVRAISON_ID, int_MHT, int_TVA, int_HTTC, int_FRAIS_EXPEDITION, str_STATUT FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD(k)}'`).split('\t');
  return { id: l[0], ht: Number(l[1]), tva: Number(l[2]), ttc: Number(l[3]), frais: Number(l[4]), statut: l[5] }; };
const fraisCommande = (k) => q(`SELECT IFNULL(int_FRAIS_EXPEDITION_IMPORT, 'null') FROM t_order WHERE lg_ORDER_ID = '${CMD(k)}'`);
const chiffres = (t) => Number(String(t || '').replace(/\D/g, ''));

function creer() {
  SAUVE.forEach((t) => q(`DROP TABLE IF EXISTS zze2e_frais_${t}; CREATE TABLE zze2e_frais_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${LISTE})`));
  for (const k of CLES) {
    q("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import, str_REF_BL_IMPORT, int_MHT_BL_IMPORT, int_TVA_BL_IMPORT, int_FRAIS_EXPEDITION_IMPORT)"
      + ` SELECT '${CMD(k)}', '${CMD(k)}', 3, '${G}', lg_USER_ID, 'is_Process', NOW(), NOW(), ${lignes(k)}, 0, 0, ${k === 'F' ? `'${REF(k)}', ${lignes(k)}, ${TVA}` : 'NULL, NULL, NULL'}, ${k === 'C' ? IMPORT_C : 'NULL'}`
      + ` FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
    PR.forEach(([f, paf, prix], i) => q("INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)"
      + ` VALUES ('${CMD(k)}-${i}', '${CMD(k)}', '${f}', '${G}', ${QTE[k][i]}, ${QTE[k][i] * paf}, ${paf}, ${prix}, ${paf}, ${prix}, 'is_Process', NOW(), NOW())`));
  }
}
function retirer() {
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID IN (${CMDS})`);
  const reglements = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", reglement_id, "'")), "''") FROM reglement_fournisseur_bl WHERE bl_id IN (${ids})`);
  for (const o of [`DELETE FROM reglement_fournisseur_bl WHERE bl_id IN (${ids})`, `DELETE FROM reglement_fournisseur WHERE id IN (${reglements})`,
    `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND str_DETAIL LIKE '%${MARQUE}%'`,
    `DELETE FROM HMvtProduit WHERE pkey IN (SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${ids}))`,
    `DELETE FROM MvtTransaction WHERE pkey IN (${ids})`,
    `DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON LIKE '${MARQUE}%'`,
    `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`, `DELETE FROM t_lot WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`,
    `DELETE FROM notification WHERE entity_ref IN (${ids}) OR entity_ref IN (${CMDS})`,
    `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND (str_DESCRIPTION LIKE '%${MARQUE}%' OR str_TYPE_LOG IN (${ids}))`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${ids})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${ids})`,
    `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${CMDS})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${CMDS})`,
    `DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${DEBUT}'`]) {
    try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  SAUVE.forEach((t) => {
    if (q(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'zze2e_frais_${t}'`) !== '1') { return; }
    const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
    q(`INSERT INTO ${t} SELECT * FROM zze2e_frais_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE zze2e_frais_${t}`);
  });
  q(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${DEBUT}'`);
  if (REGLAGE0) { reglage(REGLAGE0); }
}

(async () => {
  ok('Précondition : 3 produits d\'un même grossiste, colonne des frais', PR.length === 3 && REGLAGE0 !== '', G + ' ' + PR.length);
  if (PR.length !== 3) { process.exit(1); }
  const STOCK0 = STOCK();
  let b;
  const err = [], envois = [];
  try {
    creer();
    reglage(1);
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('request', (r) => { if (/commande\/(creerbl|validerbl)/.test(r.url())) { envois.push(r.url()); } });
    await vues.connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await p.waitForTimeout(1200);
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }
    const boite = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length > 0);
    const visible = (id) => p.evaluate((i) => { const c = Ext.getCmp(i); return !!c && c.isVisible(true); }, id);
    /* composants entiers dans l'ecran et non recouverts : c'est eux qui recoivent le clic */
    const atteignables = (ids) => p.evaluate((l) => l.map((i) => { const c = i[0] === '#' ? Ext.getCmp('fenetreCreerBl').down(i) : Ext.getCmp(i); if (!c || !c.getEl()) { return i + ' absent'; }
      const d = (c.inputEl || c.getEl()).dom, r = d.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.width > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && !!x && c.getEl().dom.contains(x) ? '' : i + ' ' + JSON.stringify(r); }).filter(Boolean), ids);
    const commandes = async () => {
      await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Commande en cours');
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(800);
    };
    const ouvrirCreation = async (k) => {
      await commandes();
      await p.locator('#rechecher-inputEl').click(); await p.locator('#rechecher-inputEl').fill('');
      await p.keyboard.type(CMD(k), { delay: 10 }); await p.keyboard.press('Enter');
      const l = p.locator('.x-grid-row').filter({ visible: true, hasText: CMD(k) }).first();
      await l.waitFor({ timeout: 30000 });
      await p.waitForTimeout(500);
      await l.locator('img[data-qtip^="Créer le bon"]').click();
      await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true), null, { timeout: 20000 });
      await p.waitForTimeout(1200);
    };
    const taper = async (id, v) => { await p.locator('#' + id + '-inputEl').click(); await p.locator('#' + id + '-inputEl').fill(''); if (v !== '') { await p.keyboard.type(String(v), { delay: 10 }); } };
    const jour = q("SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')");
    const remplir = async (k, ht) => { await taper('str_REF_LIVRAISON', REF(k)); await taper('dt_DATE_LIVRAISON', jour); await p.keyboard.press('Tab'); await taper('int_MHT', ht); await taper('int_TVA', TVA); };
    const enregistrer = () => p.locator('#fenetreCreerBl .x-btn').filter({ hasText: 'Enregistrer' }).click();
    const refuse = async (nom, motif) => {
      const n = envois.length;
      await enregistrer(); await p.waitForTimeout(700);
      const e = await p.evaluate(() => ({ err: Ext.getCmp('fraisExpeditionBl') ? Ext.getCmp('fraisExpeditionBl').getActiveError() : 'champ absent', info: Ext.getCmp('infoFraisBl') ? Ext.getCmp('infoFraisBl').getEl().dom.innerText : '',
        actif: (document.activeElement || {}).id }));
      ok(nom, envois.length === n && motif.test(e.err) && motif.test(e.info) && e.actif === 'fraisExpeditionBl-inputEl' && !(await boite()) && await visible('fenetreCreerBl'), JSON.stringify(e));
    };
    const enregistrerOk = async (k) => {
      const rep = p.waitForResponse((r) => r.url().includes('commande/creerbl'), { timeout: 60000 }).catch(() => null);
      await enregistrer(); await p.waitForTimeout(600);
      const question = await boite();
      if (question) { await vues.repondre(p, 'yes'); }
      const r = await rep;
      const o = r ? await r.json() : {};
      ok(`${k}. BL créé, sans question d'écart (HT = commande + frais)`, o.success === true && !question, JSON.stringify(o) + ' question ' + question);
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      await p.waitForTimeout(500);
    };

    /* ---------- A : vide, invalide, trop grand, puis montant ---------- */
    for (const [l, h] of [[1920, 1080], [1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(600);
      await ouvrirCreation('A');
      const ko = await atteignables(['str_REF_LIVRAISON', 'int_MHT', 'fraisExpeditionBl', 'int_TVA', '#btnEnregistrerBl']);
      ok(`A. Ergonomie ${l}x${h} : numéro, HT, frais, TVA et « Enregistrer » visibles et non recouverts`, ko.length === 0, ko.join(' ; '));
      if (l !== 1280) { await p.locator('#fenetreCreerBl .x-btn').filter({ hasText: 'Annuler' }).click(); await p.waitForTimeout(400); }
    }
    ok('A. Champ « Frais d\'expédition » visible et vide', await visible('fraisExpeditionBl') && await p.evaluate(() => !Ext.getCmp('fraisExpeditionBl').getValue()));
    const htA = lignes('A') + FRAIS.A;
    await remplir('A', htA);
    await refuse('A. Frais vides : rien n\'est envoyé, message à côté du champ, curseur dedans, aucune fenêtre', /obligatoires/);
    if (await visible('fraisExpeditionBl')) {
      await taper('fraisExpeditionBl', '12.5.3');
      await refuse('A. Frais illisibles (12.5.3) : refusés à côté du champ', /invalides/);
      await taper('fraisExpeditionBl', htA + 1);
      await refuse('A. Frais supérieurs au HT : refusés à côté du champ', /dépassent/);
      await taper('int_MHT', htA);
      await p.keyboard.press('Enter');
      const e1 = await p.evaluate(() => document.activeElement.id);
      await p.keyboard.type(String(FRAIS.A), { delay: 10 });
      await p.keyboard.press('Enter');
      const e2 = await p.evaluate(() => document.activeElement.id);
      ok('A. Entrée : montant HT, frais, TVA', e1 === 'fraisExpeditionBl-inputEl' && e2 === 'int_TVA-inputEl', e1 + ' ' + e2);
      await p.waitForTimeout(300);
      const info = await p.evaluate(() => Ext.getCmp('infoFraisBl').getEl().dom.innerText);
      ok('A. Aide : commande + frais = HT attendu', info.replace(/\D+/g, ' ').trim() === [lignes('A'), FRAIS.A, htA].map((n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')).join(' '), info);
    }
    /* le serveur refuse aussi, sans passer par l'ecran */
    const api = (methode, url, corps) => p.evaluate(async ([m, u, c]) => (await fetch('../api/v1/' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c ? JSON.stringify(c) : undefined })).json().catch(() => ({})), [methode, url, corps]);
    const iso = jour.split('/').reverse().join('-');
    const corpsA = { refParent: CMD('A'), ref: REF('A'), dtStart: iso, value: htA, valueTwo: TVA };
    const s1 = await api('POST', 'commande/creerbl', corpsA);
    ok('A. Serveur : création sans frais refusée (FRAIS_EXPEDITION_OBLIGATOIRES)', s1.code === 'FRAIS_EXPEDITION_OBLIGATOIRES' && !bl('A').id, JSON.stringify(s1));
    const s2 = await api('POST', 'commande/creerbl', { ...corpsA, fraisExpedition: -1 });
    ok('A. Serveur : frais négatifs refusés', s2.code === 'FRAIS_EXPEDITION_INVALIDES' && !bl('A').id, JSON.stringify(s2));
    await enregistrerOk('A');

    /* ---------- B : zero ; C : frais importes corriges ; D : case decochee ---------- */
    await ouvrirCreation('B'); await remplir('B', lignes('B')); await taper('fraisExpeditionBl', '0'); await enregistrerOk('B');
    await ouvrirCreation('C');
    const propose = await p.evaluate(() => Ext.getCmp('fraisExpeditionBl').getValue());
    ok('C. Frais lus à l\'import proposés', propose === String(IMPORT_C), propose);
    await remplir('C', lignes('C') + FRAIS.C); await taper('fraisExpeditionBl', FRAIS.C); await enregistrerOk('C');
    reglage(0);
    await ouvrirCreation('D');
    ok('D. Case décochée : aucun champ de frais', !(await visible('fraisExpeditionBl')));
    await remplir('D', lignes('D')); await enregistrerOk('D');
    reglage(1);
    const ecB = ['A', 'B', 'C', 'D'].filter((k) => { const x = bl(k); return x.ht !== lignes(k) + FRAIS[k] || x.frais !== FRAIS[k] || x.ttc !== x.ht + TVA; });
    ok('Base : HT = lignes + frais, frais, TTC (A, B, C, D)', ecB.length === 0, JSON.stringify(['A', 'B', 'C', 'D'].map(bl)));
    ok('Base, commande : A saisis, B 0 (pas un oubli), C la dernière valeur (9 000 et non 17 760), D rien', [fraisCommande('A'), fraisCommande('B'), fraisCommande('C'), fraisCommande('D')].join() === [FRAIS.A, 0, FRAIS.C, 'null'].join());

    /* ---------- F : BL importe sans ligne de frais ---------- */
    await commandes();
    await p.locator('#OderGrid').getByText('CRÉER LES BL IMPORTÉS', { exact: true }).click();
    await p.waitForFunction((n) => { const w = Ext.getCmp('fenetreCreationBlImportes'); return w && w.down('#grilleBlImportes').getStore().findExact('numero', n) >= 0; }, REF('F'), { timeout: 60000 });
    await p.waitForTimeout(600);
    const lu = await p.evaluate((n) => { const g = Ext.getCmp('fenetreCreationBlImportes').down('#grilleBlImportes'), s = g.getStore(), i = s.findExact('numero', n);
      return { i, etat: s.getAt(i).get('etat'), texte: g.getView().getNode(i).innerText, resume: Ext.getCmp('fenetreCreationBlImportes').down('#resumeBlImportes').getEl().dom.innerText,
        autres: s.getRange().map((r, j) => r.get('coche') && j !== i ? j : -1).filter((j) => j >= 0) }; }, REF('F'));
    ok('F. Créer les BL importés : « Prêt » et prévenu « frais d\'expédition absents du fichier »', lu.etat === 'PRET' && /absents du fichier/.test(lu.texte) && /sans frais d'expédition/.test(lu.resume), JSON.stringify(lu));
    for (const j of lu.autres) { await p.locator('#fenetreCreationBlImportes .x-grid-row').nth(j).locator('.x-grid-cell').first().click(); }
    await p.locator('#fenetreCreationBlImportes .x-btn').filter({ hasText: 'Créer les 1 BL' }).click();
    await p.waitForTimeout(700);
    const rf = p.waitForResponse((r) => r.url().includes('import-bl/bl-creation'), { timeout: 120000 });
    await p.locator('#fenetreCreationBlImportes .x-btn').filter({ hasText: 'Confirmer' }).click();
    const of = await (await rf).json();
    ok('F. BL créé, rappel des frais dans le bilan', of.crees === 1 && /à saisir avant l'entrée/.test(of.bilan[0].raison || ''), JSON.stringify(of));
    await p.locator('#btnFermerBlImportes, #fenetreCreationBlImportes .x-btn:has-text("Fermer")').last().click();
    ok('Bilan de la création : aucun mouvement, aucun stock changé', MVTS() === 0 && STOCK() === STOCK0);

    /* ---------- detail du BL et entree en stock ---------- */
    const ouvrirDetail = async (k) => {
      await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', await p.evaluate(() => Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'bonlivraisonmanager', true).get('text')));
      const id = bl(k).id;
      await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', x) >= 0; }, id, { timeout: 120000 });
      await p.waitForTimeout(400);
      await p.evaluate((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], n = g.getView().getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', x)); n.scrollIntoView();
        n.querySelector('img.x-action-col-0').setAttribute('data-e2e', 'detail-bl'); }, id);
      await p.click('[data-e2e=detail-bl]');
      await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true) && document.getElementById('ig_mht').textContent.trim() !== '', null, { timeout: 60000 });
      await p.waitForTimeout(1200);
    };
    const detail = () => p.evaluate(() => ({ ht: document.getElementById('ig_mht').textContent.replace(/\D/g, ''), ttc: document.getElementById('ig_ttc').textContent.replace(/\D/g, ''), dont: document.getElementById('ig_frais').textContent.replace(/\D/g, ''),
      champ: Ext.getCmp('fraisExpeditionBon') && Ext.getCmp('fraisExpeditionBon').isVisible(true) ? Ext.getCmp('fraisExpeditionBon').getValue() : null }));
    await ouvrirDetail('B');
    ok('B. Détail : 0 affiché, rien à ressaisir', (await detail()).champ === '0', JSON.stringify(await detail()));
    await p.locator('#btn_enterstock').click();
    ok('B. « ENTREE EN STOCK » : la suite habituelle (question des UG)', !!await vues.attendreMessage(p, 'UNITÉS GRATUITES', 8000));
    await vues.repondre(p, 'no');
    await ouvrirDetail('A');
    const dA = await detail();
    ok('A. Détail : HT, TTC, « dont frais » et champ = base', Number(dA.ht) === bl('A').ht && Number(dA.ttc) === bl('A').ttc && Number(dA.dont) === FRAIS.A && dA.champ === String(FRAIS.A), JSON.stringify(dA));
    for (const [l, h] of [[1920, 1080], [1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(500);
      await ouvrirDetail('F');
      const champ = await atteignables(['fraisExpeditionBon']);
      await p.locator('#btn_enterstock').scrollIntoViewIfNeeded();
      const bouton = await atteignables(['btn_enterstock']);
      ok(`F. Ergonomie détail ${l}x${h} : champ des frais et « ENTREE EN STOCK » atteignables`, champ.length === 0 && bouton.length === 0, champ.concat(bouton).join(' ; '));
    }
    ok('F. Détail : champ vide (frais jamais renseignés)', (await detail()).champ === '', JSON.stringify(await detail()));
    const n0 = envois.length;
    await p.locator('#btn_enterstock').click(); await p.waitForTimeout(900);
    const vide = await p.evaluate(() => ({ info: Ext.getCmp('infoFraisBon') ? Ext.getCmp('infoFraisBon').getEl().dom.innerText : '', actif: document.activeElement.id }));
    ok('F. Entrée sans frais : aucune fenêtre, rien n\'est envoyé, message à côté du champ, curseur dedans', !(await boite()) && envois.length === n0 && /obligatoires/.test(vide.info) && vide.actif === 'fraisExpeditionBon-inputEl', JSON.stringify(vide));
    if (await boite()) { await vues.repondre(p, 'no'); }
    const s3 = await api('PUT', 'commande/validerbl/' + bl('F').id);
    ok('F. Serveur : entrée sans frais refusée, BL toujours ouvert, stock intact', s3.code === 'FRAIS_EXPEDITION_OBLIGATOIRES' && bl('F').statut === 'enable' && STOCK() === STOCK0, JSON.stringify(s3).slice(0, 200));
    const saisirFrais = async (v) => { const r = p.waitForResponse((x) => /bons\/.*frais-expedition/.test(x.url()) && x.request().method() === 'PUT', { timeout: 20000 });
      await taper('fraisExpeditionBon', v); await p.keyboard.press('Enter'); const o = await (await r).json(); await p.waitForTimeout(300); return o; };
    const ecF = [];
    for (const v of [3200, 0, FRAIS.F]) {
      await saisirFrais(v);
      const d = await detail(), x = bl('F');
      if (x.ht !== lignes('F') + v || x.frais !== v || x.ttc !== x.ht + TVA || Number(d.ht) !== x.ht || Number(d.ttc) !== x.ttc || Number(d.dont) !== v) { ecF.push(v + ' ' + JSON.stringify([d, x])); }
    }
    ok('F. 3 200, 0 puis 2 000 : HT = lignes + derniers frais (jamais deux fois), écran = base', ecF.length === 0, ecF.join(' | '));
    const journal = await api('GET', `etat-control-bon/modifications?search=${REF('F')}&dtStart=${iso}&dtEnd=${iso}`);
    ok('F. Journal « Modifications des BL » : frais avant / après', JSON.stringify(journal).split("Frais d'expédition").length - 1 >= 3, JSON.stringify(journal).slice(0, 400));

    /* ---------- rapprochement : liste et pointage ---------- */
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', await p.evaluate(() => Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'bonlivraisonmanager', true).get('text')));
    await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', x) >= 0; }, bl('F').id, { timeout: 60000 });
    const li = await p.evaluate((ids) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], c = g.query('gridcolumn[dataIndex=PRIX_ACHAT_TOTAL]')[0];
      return ids.map((id) => { const i = g.getStore().findExact('lg_BON_LIVRAISON_ID', id); if (i < 0) { return null; } const r = g.getStore().getAt(i), td = g.getView().getNode(i).querySelector('.x-grid-cell-' + c.getId());
        return { ht: Number(r.get('int_MHT')), ttc: Number(r.get('int_HTTC')), frais: r.get('int_FRAIS_EXPEDITION'), lignes: Number(r.get('PRIX_ACHAT_TOTAL')), rouge: !!td.querySelector('span[style*="red"]') }; }); }, CLES.map((k) => bl(k).id));
    const ecL = CLES.filter((k, i) => { const x = bl(k), l = li[i]; return !l || l.ht !== x.ht || l.ttc !== x.ttc || l.frais !== x.frais || l.lignes !== lignes(k) || l.rouge; });
    ok('Liste des BL = base, lignes + frais = HT (aucun écart en rouge)', ecL.length === 0, JSON.stringify(li));
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', await p.evaluate(() => Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'pointagebl', true).get('text')));
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('pointagebl')[0]; return e && e.isVisible(true) && e.down('#grossiste').getStore().getCount() > 0; }, null, { timeout: 60000 });
    await p.waitForTimeout(600);
    await vues.cliquer(p, 'pointagebl #numeroBl'); await p.keyboard.type(MARQUE, { delay: 15 });
    const rp = p.waitForResponse((r) => /api\/v1\/pointage-bl\?/.test(r.url()), { timeout: 30000 });
    await p.keyboard.press('Enter'); await rp; await p.waitForTimeout(800);
    const pt = await p.evaluate(() => { const m = {}; Ext.ComponentQuery.query('pointagebl')[0].pieces.each((r) => { m[r.get('reference')] = [Math.round(r.get('montantHt')), r.get('fraisExpedition')]; }); return m; });
    ok('Pointage BL = base (HT frais compris, frais)', CLES.every((k) => pt[REF(k)] && pt[REF(k)][0] === bl(k).ht && pt[REF(k)][1] === bl(k).frais), JSON.stringify(pt));

    /* ---------- entree en stock de F : bilan ---------- */
    await ouvrirDetail('F');
    await p.locator('#btn_enterstock').click();
    if (!await vues.attendreMessage(p, 'UNITÉS GRATUITES', 15000)) { throw new Error('question des UG absente'); }
    await vues.repondre(p, 'yes');
    if (!await vues.attendreMessage(p, "Confirmer l'entrée en stock", 15000)) { throw new Error('confirmation absente'); }
    const re = p.waitForResponse((r) => r.url().includes('commande/validerbl'), { timeout: 120000 });
    await vues.repondre(p, 'yes');
    const oe = await (await re).json();
    const x = bl('F');
    ok('F. Entrée en stock : BL clos, HT et frais inchangés', oe.success === true && x.statut === 'is_Closed' && x.ht === lignes('F') + FRAIS.F && x.frais === FRAIS.F, JSON.stringify([oe.success, oe.msg, x]));
    const attendu = STOCK0.split(',').map((s) => { const [f, v] = s.split('='), n = QTE.F[PR.findIndex((y) => y[0] === f)]; return f + '=' + v.split('/').map((z) => Number(z) + n).join('/'); }).join(',');
    ok('Bilan : stock = avant + quantités, un mouvement par ligne', STOCK() === attendu && MVTS() === 3, STOCK() + ' attendu ' + attendu + ' mvts ' + MVTS());
    const mt = q(`SELECT CONCAT_WS('|', COUNT(*), MAX(montant), MAX(montantNet), MAX(montantTva)) FROM MvtTransaction WHERE pkey = '${x.id}'`);
    ok('Bilan : une transaction d\'achat, au TTC frais compris', mt === ['1', x.ttc, x.ht, TVA].join('|'), mt);
    const s4 = await api('PUT', `commande/bons/${x.id}/frais-expedition`, { frais: 1 });
    ok('F. BL entré en stock : ses frais ne changent plus', s4.success === false && bl('F').frais === FRAIS.F, JSON.stringify(s4));
    const edit = (ht) => api('POST', 'etat-control-bon/edit', { bonId: x.id, dateLivraison: iso, montantHt: ht, tva: TVA, referenceBon: REF('F'), grossisteId: G });
    const e1 = await edit(lignes('F')), e2 = await edit(x.ht);
    ok('État de contrôle, modification : HT = lignes + frais admis, HT sans les frais refusé', e1.status === 0 && e2.status === 1 && bl('F').ht === x.ht, JSON.stringify([e1, e2]));
    /* question du 24/12 : le reste a payer et la transaction d'achat suivent le TTC corrige par les frais */
    const du = () => q(`SELECT CONCAT_WS('|', b.int_HTTC, IFNULL(b.int_MONTANT_REGLE, 0), IFNULL(b.int_MONTANT_RESTANT, 'null'), b.STATUS, m.montant, m.montantNet, m.montantRestant) FROM t_bon_livraison b JOIN MvtTransaction m ON m.pkey = b.lg_BON_LIVRAISON_ID WHERE b.lg_BON_LIVRAISON_ID = '${x.id}'`);
    const ttcF = lignes('F') + FRAIS.F + TVA, d0 = du();
    ok('Règlement, avant : transaction d\'achat au TTC et au HT corrigés, rien de réglé', d0 === [ttcF, 0, 'null', 'NON REGLE', ttcF, lignes('F') + FRAIS.F, ttcF].join('|'), d0);
    const rg = await api('POST', 'etat-control-bon/reglement', { bons: [x.id], statut: 'REGLE EN PARTIE', date: iso, montantRegle: 5000 }), d1 = du();
    ok('Règlement en partie (5 000) : reste à payer = TTC corrigé - réglé, sur le BL et la transaction', rg.success === true && d1 === [ttcF, 5000, ttcF - 5000, 'REGLE EN PARTIE', ttcF, lignes('F') + FRAIS.F, ttcF - 5000].join('|'), JSON.stringify([rg, d1]));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    retirer();
    ok('Jeu d\'essai retiré, stock et fiche grossiste remis', q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (${CMDS})`) === '0' && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`) === '0'
      && STOCK() === STOCK0 && q(`SELECT bool_FRAIS_EXPEDITION FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`) === REGLAGE0);
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
