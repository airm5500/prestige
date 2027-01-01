/* TVA DES BONS DE LIVRAISON COMPAREE A LEURS PRODUITS (demande du 26/12).
 *
 * Constat : des bons enregistres avec une TVA sans rapport avec leurs produits (210 000 F pour 450 735 F HT, 9 500 F sans
 * produit taxable) rendent negatif le « A payer » du recap TVA.
 *
 *  A. « Créer le bon de livraison », par le vrai ecran : TVA des produits affichee ; TVA juste : cree sans question ;
 *     trop forte : rien n'est cree, aucune fenetre, « Garder ma TVA ? » ; sans raison, rien n'est envoye ; « Utiliser ce
 *     montant » : cree a la TVA des produits ; trop faible, zero, sans produit taxable : garde avec une raison ; frais
 *     d'expedition ; ergonomie a 1280 x 600 ;
 *  B. appel qui n'annonce pas le controle (mobile, lot) : accepte comme avant ; parametre a 0 : ecran comme avant ;
 *  C. modification du bon (Etat de contrôle Achats) : refus, raison, journal ; retour a la TVA juste : raison effacee ;
 *  D. recap TVA : « Bons à vérifier » = base = Excel, charge apres le recap ; aucun montant change ; PDF aux chiffres de
 *     l'ecran sans recalcul, sous un delai plafonne ; parametre a 0 : pas de liste.
 *  Bilan : une creation n'ecrit ni stock ni mouvement ; une seule trace par TVA gardee, aucune sinon.
 * Donnees marquees ZZE2E (commandes, bons, mouvement), datees de l'annee N-9 (sans autre donnee), retirees a la fin ; parametre et case remis.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { fichierEdition } = require('../support/editions');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n').trim();
const SUF = String(Date.now()).slice(-5), MARQUE = 'ZZE2E' + SUF, DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ANNEE = new Date().getFullYear() - 9, PLAFOND_PDF = Number(process.env.PLAFOND_PDF || 25000), PLAFOND_LISTE = 15000;
const LOGIN = ENV_E2E.LOGIN_SUPPORT, USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${LOGIN}'`), EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${USER}'`);
const CAND = (taux) => ` FROM t_famille f JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'`
  + ` WHERE f.str_STATUT = 'enable' AND t.int_VALUE = ${taux} AND f.int_PAF BETWEEN 1500 AND 9000 AND f.int_PRICE > f.int_PAF`;
const G = q(`SELECT f.lg_GROSSISTE_ID${CAND(18)} AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1`);
const prod = (taux, n) => q(`SELECT f.lg_FAMILLE_ID, f.int_PAF, f.int_PRICE${CAND(taux)} AND f.lg_GROSSISTE_ID = '${G}' ORDER BY f.lg_FAMILLE_ID LIMIT ${n}`).split('\n').filter(Boolean).map((l) => { const x = l.split('\t'); return { id: x[0], paf: +x[1], prix: +x[2], taux }; });
const T = prod(18, 2), X = prod(0, 2);
/* quantites differentes d'une ligne a l'autre ; S : aucun produit taxable ; E : grossiste a frais d'expedition */
const CAS = { J: [[T[0], 7], [X[0], 3]], F: [[T[0], 4], [T[1], 9], [X[1], 2]], K: [[T[1], 12], [X[0], 5]], B: [[T[0], 11], [T[1], 6]], Z: [[T[0], 8], [X[1], 1]], S: [[X[0], 6], [X[1], 13]],
  E: [[T[0], 5], [T[1], 5]], M: [[T[1], 10]], P: [[T[0], 9], [X[0], 1]], N: [[T[1], 3], [X[0], 4]] };
const CLES = Object.keys(CAS), FRAIS = 4500;
const ht = (k) => CAS[k].reduce((s, [x, n]) => s + n * x.paf, 0) + (k === 'E' ? FRAIS : 0);
const tvaDe = (k) => Math.round(CAS[k].reduce((s, [x, n]) => s + n * x.paf * x.taux, 0) / 100);
const CMD = (k) => MARQUE + '-' + k, REF = (k) => MARQUE + (k === 'N' ? '-J' : k), CMDS = CLES.map((k) => `'${CMD(k)}'`).join(',');
const PRODUITS = T.concat(X).map((x) => `'${x.id}'`).join(',');
const PARAM = 'KEY_CONTROLE_TVA_BL', PARAM0 = q(`SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${PARAM}'`), CASE0 = q(`SELECT bool_FRAIS_EXPEDITION FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const TABLE = q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_bl_tva_controle'") === '1';
const parametre = (v) => q(`UPDATE t_parameters SET str_VALUE = '${v}' WHERE str_KEY = '${PARAM}'`);
const caseFrais = (v) => q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ${v} WHERE lg_GROSSISTE_ID = '${G}'`);
const bl = (k) => { const l = q(`SELECT lg_BON_LIVRAISON_ID, int_MHT, int_TVA, int_HTTC, int_FRAIS_EXPEDITION FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD(k)}'`).split('\t'); return l[0] ? { id: l[0], ht: +l[1], tva: +l[2], ttc: +l[3], frais: +l[4] } : null; };
const trace = (k) => TABLE ? q(`SELECT CONCAT_WS('|', c.tva_saisie, c.tva_attendue, c.motif, c.user_id = '${USER}', ABS(TIMESTAMPDIFF(MINUTE, c.created_at, NOW())) < 30) FROM t_bl_tva_controle c JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = c.bl_id WHERE b.lg_ORDER_ID = '${CMD(k)}'`) : 'table absente';
const BILAN = () => q(`SELECT CONCAT((SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${PRODUITS}) AND lg_EMPLACEMENT_ID = '1'), ' mvt ', (SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${PRODUITS}) AND createdAt >= '${DEBUT}'))`);
const chiffres = (t) => Number(String(t || '').replace(/\D/g, ''));

function creer() {
  for (const k of CLES) {
    q("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
      + ` VALUES ('${CMD(k)}', '${CMD(k)}', ${CAS[k].length}, '${G}', '${USER}', 'is_Process', NOW(), NOW(), ${ht(k) - (k === 'E' ? FRAIS : 0)}, 0, 0)`);
    CAS[k].forEach(([x, n], i) => q("INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)"
      + ` VALUES ('${CMD(k)}-${i}', '${CMD(k)}', '${x.id}', '${G}', ${n}, ${n * x.paf}, ${x.paf}, ${x.prix}, ${x.paf}, ${x.prix}, 'is_Process', NOW(), NOW())`));
  }
}
function retirer() {
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID IN (${CMDS})`);
  for (const o of [TABLE ? `DELETE FROM t_bl_tva_controle WHERE bl_id IN (${ids})` : 'DO 0', `DELETE FROM MvtTransaction WHERE pkey IN (${ids})`, `DELETE FROM t_lot WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`,
    `DELETE FROM notification WHERE entity_ref IN (${ids}) OR entity_ref IN (${CMDS})`, `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND (str_DESCRIPTION LIKE '%${MARQUE}%' OR str_DETAIL LIKE '%${MARQUE}%' OR str_TYPE_LOG IN (${ids}))`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${ids})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${ids})`,
    `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${CMDS})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${CMDS})`]) {
    try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  if (PARAM0) { parametre(PARAM0); }
  caseFrais(CASE0 || 0);
}

(async () => {
  ok('Précondition : deux produits à 18 % et deux exonérés du même grossiste', T.length === 2 && X.length === 2, G);
  if (T.length !== 2 || X.length !== 2) { process.exit(1); }
  ok('Paramètre KEY_CONTROLE_TVA_BL et table des TVA gardées présents', PARAM0 !== '' && TABLE, PARAM0);
  const BILAN0 = BILAN(), err = [], envois = [];
  let b, etape = '';
  const partie = async (nom, f) => { etape = nom; try { await f(); } catch (e) { ok(nom + ' : parcours complet', false, String(e.message).split('\n')[0]); } };
  try {
    creer(); parametre(1); caseFrais(0);
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage(); p.setDefaultTimeout(20000);
    p.on('pageerror', (e) => err.push(e.message));
    p.on('request', (r) => { if (/commande\/creerbl|etat-control-bon\/edit/.test(r.url())) { envois.push(r.url()); } });
    await vues.connexion(p, LOGIN, 'e2etest');
    await p.waitForTimeout(1200);
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }
    const boite = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length > 0);
    const capture = (n) => ENV_E2E.capture(p, n).catch(() => {});
    /* controle : { info, refus, motif visible, erreur du motif, bouton } de la fenetre ouverte */
    const etat = (sel) => p.evaluate((s) => { const w = s === 'creer' ? Ext.getCmp('fenetreCreerBl') : Ext.ComponentQuery.query('window[cls~=bl-edition]')[0]; if (!w) { return { ouverte: false }; }
      const c = w.down('container[cls~=bl-controle-tva]'), bt = w.down(s === 'creer' ? '#btnEnregistrerBl' : '#blEnregistrer'), m = c && c.down('#tvaMotif');
      const pris = [m && m.isVisible(true) ? m : null, bt, c && c.isVisible(true) ? c.down('#tvaInfo') : null].filter(Boolean).filter((x) => { const r = (x.inputEl || x.getEl()).dom.getBoundingClientRect(), e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !(r.width > 0 && r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && e && x.getEl().dom.contains(e)); }).map((x) => x.itemId);
      return { ouverte: true, visible: !!c && c.isVisible(true), info: c && c.isVisible(true) ? c.down('#tvaInfo').getEl().dom.innerText : '', refus: !!c && !!c.getEl() && !!c.getEl().down('.tva-refus'), motif: !!m && m.isVisible(true), erreur: m ? m.getActiveError() : '',
        bouton: bt.getText(), boutons: w.query('button').filter((x) => x.isVisible(true)).length, horsEcran: pris, actif: (document.activeElement || {}).id || '', tva: String(w.down('[name=int_TVA]').getValue()) }; }, sel);
    const lien = (sel) => p.locator((sel === 'creer' ? '#fenetreCreerBl' : '.bl-edition') + ' [data-tva-utiliser]').click();
    const attendue = (e) => !e.visible ? null : chiffres((/produits du bon : ([\d\s]+)/.exec(e.info.split('\n').pop()) || [])[1]);

    const ouvrir = async (k) => {
      if (await p.evaluate(() => !!Ext.getCmp('fenetreCreerBl'))) { await p.locator('#fenetreCreerBl .x-btn').filter({ hasText: 'Annuler' }).click(); }
      await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Commande en cours');
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(700);
      await p.locator('#rechecher-inputEl').fill(''); await p.locator('#rechecher-inputEl').click();
      await p.keyboard.type(CMD(k), { delay: 10 }); await p.keyboard.press('Enter');
      const l = p.locator('.x-grid-row').filter({ visible: true, hasText: CMD(k) }).first();
      await l.waitFor({ timeout: 30000 }); await p.waitForTimeout(500);
      await l.locator('img[data-qtip^="Créer le bon"]').click();
      await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true), null, { timeout: 20000 });
      await p.waitForTimeout(1000);
    };
    const jour = q("SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')");
    const taper = async (id, v) => { await p.locator('#' + id + '-inputEl').click(); await p.locator('#' + id + '-inputEl').fill(''); await p.keyboard.type(String(v), { delay: 10 }); };
    const remplir = async (k, tva) => { await taper('str_REF_LIVRAISON', REF(k)); await taper('dt_DATE_LIVRAISON', jour); await p.keyboard.press('Tab'); await taper('int_MHT', ht(k)); await taper('int_TVA', tva); await p.waitForTimeout(900); };
    const enregistrer = async (sel) => { await p.locator(sel === 'creer' ? '#fenetreCreerBl' : '.bl-edition').locator('.x-btn').filter({ hasNotText: 'Annuler' }).filter({ hasText: /Enregistrer|Garder|Créer/ }).click(); await p.waitForTimeout(1500); };
    const motif = async (sel, t) => { const id = await p.evaluate((s) => (s === 'creer' ? Ext.getCmp('fenetreCreerBl') : Ext.ComponentQuery.query('window[cls~=bl-edition]')[0]).down('#tvaMotif').inputEl.dom.id, sel); await p.fill('#' + id, ''); await p.click('#' + id); await p.keyboard.type(t, { delay: 10 }); };
    /* TVA hors tolerance : refus dans la fenetre, puis garde avec une raison */
    const garder = async (k, tva, raison) => {
      await ouvrir(k); await remplir(k, tva);
      ok(`A. ${k} : TVA des produits affichée = base (${tvaDe(k)} F)`, attendue(await etat('creer')) === tvaDe(k), JSON.stringify(await etat('creer')));
      await enregistrer('creer');
      let e = await etat('creer');
      ok(`A. ${k} : TVA ${tva} au lieu de ${tvaDe(k)} : rien n'est créé, aucune fenêtre, question dans le bouton`, !bl(k) && e.refus && e.motif && e.bouton === 'Garder ma TVA ?' && e.boutons === 2 && !(await boite()), JSON.stringify(e));
      if (!e.motif) { return; }
      ok(`A. ${k} : 1280 × 600, raison, message et boutons visibles et non recouverts`, e.horsEcran.length === 0, JSON.stringify(e.horsEcran));
      await capture('refus-' + k);
      const n = envois.length;
      await enregistrer('creer'); e = await etat('creer');
      ok(`A. ${k} : sans raison, rien n'est envoyé, message à côté du champ`, envois.length === n && /pourquoi/.test(e.erreur) && !(await boite()), e.erreur);
      await motif('creer', raison); await enregistrer('creer');
      const x = bl(k);
      ok(`A. ${k} : bon créé à la TVA saisie, raison, TVA des produits et utilisateur enregistrés`, !!x && x.tva === tva && x.ttc === x.ht + tva && trace(k) === [tva, tvaDe(k), raison, 1, 1].join('|'), JSON.stringify(x) + ' ' + trace(k));
    };

    await partie('A. TVA juste', async () => {
      await ouvrir('J'); await remplir('J', tvaDe('J'));
      const e = await etat('creer');
      ok('A. J : TVA des produits affichée, sans proposer de la remplacer', attendue(e) === tvaDe('J') && !/Utiliser/.test(e.info), JSON.stringify(e));
      await enregistrer('creer');
      const x = bl('J');
      ok('A. J : TVA juste, bon créé sans question, aucune trace', !!x && x.tva === tvaDe('J') && !(await boite()) && trace('J') === '', JSON.stringify(x) + trace('J'));
    });
    await partie('A. TVA trop forte, corrigée', async () => {
      await ouvrir('F'); await remplir('F', tvaDe('F') * 3);
      await enregistrer('creer');
      let e = await etat('creer');
      ok('A. F : TVA trois fois trop forte refusée, saisie gardée', !bl('F') && e.refus && e.tva === String(tvaDe('F') * 3), JSON.stringify(e));
      if (!bl('F')) {
        await lien('creer'); await p.waitForTimeout(400); e = await etat('creer');
        ok('A. F : « Utiliser ce montant » remplit le champ, la question s\'efface, curseur sur « Enregistrer »', e.tva === String(tvaDe('F')) && !e.refus && !e.motif && e.bouton === 'Enregistrer', JSON.stringify(e));
        await enregistrer('creer');
        ok('A. F : bon créé à la TVA des produits, aucune trace', !!bl('F') && bl('F').tva === tvaDe('F') && trace('F') === '', JSON.stringify(bl('F')) + trace('F'));
      }
    });
    await partie('A. trop forte gardée', () => garder('K', tvaDe('K') + 5000, 'Facture du grossiste, avoir à venir'));
    await partie('A. trop faible gardée', () => garder('B', Math.floor(tvaDe('B') / 2), 'Taux réduit sur la facture'));
    await partie('A. zéro gardé', () => garder('Z', 0, 'Facture exonérée'));
    await partie('A. sans produit taxable', () => garder('S', 9500, 'TVA portée sur la facture'));
    await partie('A. frais d\'expédition', async () => {
      caseFrais(1); await ouvrir('E');
      await taper('fraisExpeditionBl', FRAIS); await remplir('E', tvaDe('E') * 2); await enregistrer('creer');
      const e = await etat('creer');
      ok('A. E : grossiste à frais, TVA attendue des seuls produits, tout tient à 1280 × 600', e.refus && attendue(e) === tvaDe('E') && e.horsEcran.length === 0, JSON.stringify(e));
      await capture('refus-frais');
      if (e.refus) { await lien('creer'); await enregistrer('creer'); }
      ok('A. E : bon créé, HT frais compris', !!bl('E') && bl('E').ht === ht('E') && bl('E').frais === FRAIS && bl('E').tva === tvaDe('E'), JSON.stringify(bl('E')));
      caseFrais(0);
    });
    await partie('A. numéro semblable et TVA douteuse', async () => {
      await ouvrir('N'); await remplir('N', tvaDe('N') * 2); await enregistrer('creer');
      const un = await etat('creer');
      ok('A. N : numéro semblable à celui de J : question d\'abord, TVA pas encore demandée', !bl('N') && un.bouton === 'Créer quand même ?' && !un.refus, JSON.stringify(un));
      await enregistrer('creer'); const deux = await etat('creer');
      ok('A. N : puis la TVA, tout tient à 1280 × 600', !bl('N') && deux.bouton === 'Garder ma TVA ?' && deux.motif && deux.horsEcran.length === 0, JSON.stringify(deux));
      if (deux.refus) { await lien('creer'); await p.waitForTimeout(400); }
      const trois = await etat('creer');
      ok('A. N : TVA des produits reprise : la question du numéro reste dans le bouton', trois.bouton === 'Créer quand même ?' && !trois.refus, JSON.stringify(trois));
      if (trois.ouverte) { await enregistrer('creer'); }
      ok('A. N : bon créé avec les deux réponses, un seul bon', !!bl('N') && bl('N').tva === tvaDe('N') && trace('N') === '' && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD('N')}'`) === '1', JSON.stringify(bl('N')));
    });
    await partie('B. appel sans contrôle', async () => {
      const r = await p.evaluate(async (c) => (await fetch('../api/v1/commande/creerbl', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json(),
        { refParent: CMD('M'), ref: REF('M'), dtStart: q('SELECT CURDATE()'), value: ht('M'), valueTwo: 77777 });
      ok('B. M : un appel qui n\'annonce pas le contrôle crée le bon comme avant, sans trace', r.success !== false && !!bl('M') && bl('M').tva === 77777 && trace('M') === '', JSON.stringify(r));
    });
    await partie('B. paramètre à 0', async () => {
      parametre(0); await ouvrir('P'); await remplir('P', 0);
      const e = await etat('creer');
      await enregistrer('creer');
      ok('B. P : paramètre à 0, rien d\'affiché, bon créé comme avant', !e.visible && !!bl('P') && bl('P').tva === 0 && !(await boite()) && trace('P') === '', JSON.stringify(e));
      parametre(1);
    });
    ok('Bilan : les créations n\'écrivent ni stock ni mouvement', BILAN() === BILAN0, BILAN());

    /* bons entres en stock en N-9 (annee sans autre donnee) ; mouvement d'achat de K, comme a l'entree en stock */
    q(`UPDATE t_bon_livraison SET str_STATUT = 'is_Closed', dt_DATE_LIVRAISON = '${ANNEE}-06-15' WHERE lg_ORDER_ID IN (${CMDS})`);
    q(`UPDATE t_bon_livraison SET str_STATUT = 'enable' WHERE lg_ORDER_ID = '${CMD('S')}'`);
    const K = bl('K');
    q(`CREATE TEMPORARY TABLE zz AS SELECT m.* FROM MvtTransaction m JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = m.pkey LIMIT 1; UPDATE zz SET uuid = '${MARQUE}K', pkey = '${K.id}', reference = '${REF('K')}', mvtdate = '${ANNEE}-06-15', createdAt = '${ANNEE}-06-15', montant = ${K.ttc}, montantNet = ${K.ht}, montantTva = ${K.tva}, montantRestant = ${K.ttc}, montantAcc = ${K.ht}, grossisteId = '${G}', lg_USER_ID = '${USER}', caisse = '${USER}', lg_EMPLACEMENT_ID = '${EMPL}'; INSERT INTO MvtTransaction SELECT * FROM zz`);

    await partie('C. modification du bon', async () => {
      const jjmm = '15/06/' + ANNEE, mvt = () => q(`SELECT CONCAT_WS('|', montant, montantTva) FROM MvtTransaction WHERE pkey = '${K.id}'`), journal = () => q(`SELECT IFNULL(GROUP_CONCAT(str_DETAIL SEPARATOR ' ## '), '') FROM t_event_log WHERE str_TYPE_LOG = '${K.id}' AND typeLog = 44`);
      const chercher = async () => {
        await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Etat de contrôle Achats');
        await p.waitForFunction(() => Ext.ComponentQuery.query('etatscontrolemanager').some((g) => g.isVisible(true)) && Ext.getCmp('datedebut'), null, { timeout: 60000 });
        await vues.saisir(p, '#datedebut', jjmm); await vues.saisir(p, '#datefin', jjmm); await vues.cliquer(p, 'etatscontrolemanager button[text=Rechercher]');
        await p.waitForFunction((r) => { const g = Ext.ComponentQuery.query('etatscontrolemanager')[0]; return !g.getStore().isLoading() && g.getStore().findExact('strREFLIVRAISON', r) >= 0; }, REF('K'), { timeout: 60000 });
      };
      const modifier = async () => { await p.locator('.x-grid-row').filter({ visible: true, hasText: REF('K') }).first().locator('img[data-qtip="Modifier les informations du bon de livraison"]').click(); await p.locator('.bl-edition').filter({ visible: true }).first().waitFor(); await p.waitForTimeout(1000); };
      const tva = async (v) => { await vues.saisir(p, 'window[cls~=bl-edition] [name=int_TVA]', String(v)); await p.waitForTimeout(400); };
      await chercher(); await modifier();
      ok('C. K : TVA des produits affichée à la modification', attendue(await etat('edit')) === tvaDe('K'), JSON.stringify(await etat('edit')));
      await enregistrer('edit');
      ok('C. K : rien de changé : un bon déjà gardé s\'enregistre sans nouvelle question', !!(await vues.attendreMessage(p, 'succ', 10000)) && trace('K').includes('avoir à venir'), await vues.texteMessage(p));
      await vues.repondre(p, 'ok'); await p.waitForTimeout(1200);
      await modifier(); await tva(tvaDe('K') * 4); await enregistrer('edit');
      let e = await etat('edit');
      ok('C. K : TVA quatre fois trop forte : refus dans la fenêtre, base inchangée', e.ouverte && e.refus && e.motif && e.bouton === 'Garder ma TVA ?' && bl('K').tva === K.tva && !(await boite()) && e.horsEcran.length === 0, JSON.stringify(e));
      await capture('refus-modification');
      if (e.motif) { await motif('edit', 'Contrôlé sur la facture papier'); await enregistrer('edit'); }
      const m = await vues.attendreMessage(p, 'succ', 10000);
      ok('C. K : gardée avec sa raison : bon, mouvement, trace et journal', !!m && bl('K').tva === tvaDe('K') * 4 && mvt() === [K.ht + tvaDe('K') * 4, tvaDe('K') * 4].join('|') && trace('K').startsWith([tvaDe('K') * 4, tvaDe('K'), 'Contrôlé sur la facture papier'].join('|')) && journal().includes('Contrôlé sur la facture papier'), trace('K') + ' ' + journal());
      if (await boite()) { await vues.repondre(p, 'ok'); } await p.waitForTimeout(1200);
      await modifier(); await tva(tvaDe('K') + 100); await enregistrer('edit');
      ok('C. K : retour dans la tolérance (+100 F) : accepté, raison effacée mais gardée au journal', !!(await vues.attendreMessage(p, 'succ', 10000)) && bl('K').tva === tvaDe('K') + 100 && trace('K') === '' && /raison : avant Contrôlé sur la facture papier/.test(journal()), trace('K') + ' ' + journal());
      await vues.repondre(p, 'ok'); await p.waitForTimeout(800);
      /* appels sans controle annonce (mobile) : l'ancienne raison part au journal et ne revient pas a la meme TVA */
      const editer = (t, plus) => p.evaluate(async (c) => (await fetch('../api/v1/etat-control-bon/edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json(),
        Object.assign({ bonId: K.id, dateLivraison: ANNEE + '-06-15', montantHt: K.ht, tva: t, referenceBon: REF('K'), grossisteId: G }, plus));
      const t4 = tvaDe('K') * 4, r1 = await editer(t4, { controleTva: true, motifTva: 'Raison à oublier' }), t1 = trace('K');
      const r2 = await editer(t4 + 900, {}), t2 = trace('K'), r3 = await editer(t4, {}), t3 = trace('K');
      ok('C. K : TVA changée sans contrôle : ancienne raison effacée, au journal, jamais réapparue', [r1, r2, r3].every((x) => x.status === 1) && t1.includes('Raison à oublier') && t2 === '' && t3 === '' && /raison : avant Raison à oublier/.test(journal()), JSON.stringify([r1, r2, r3, t1, t2, t3]));
      await editer(tvaDe('K') + 100, {});
    });

    await partie('D. récap', async () => {
      const recap = () => p.evaluate(() => { const r = Ext.ComponentQuery.query('recaptva').filter((x) => x.isVisible(true))[0], g = r.down('#recapGrilleBons'), bt = r.down('#recapBons'); return { juin: r.storeEtat.getAt(5) && r.storeEtat.getAt(5).get('deductible'), bouton: bt && bt.isVisible(true) ? bt.getText() : '',
        lignes: r.storeBons ? r.storeBons.getRange().map((x) => [x.get('numero'), x.get('ht'), x.get('tva'), x.get('tvaAttendue'), x.get('ecart'), x.get('anomalie'), x.get('motif'), x.get('tvaAttendueSaisie')]) : [], texte: g && g.isVisible(true) ? g.getView().getEl().dom.innerText : '',
        droite: g && g.isVisible(true) ? Math.max(...g.query('gridcolumn').map((c) => c.getEl().dom.getBoundingClientRect().right)) : 0, note: r.down('#recapNote').getEl().dom.innerText, noteBas: r.down('#recapNote').getEl().dom.getBoundingClientRect().bottom, imprimer: r.down('#recapImprimer').isVisible(true), exporter: !!r.down('#recapExporter') && r.down('#recapExporter').isVisible(true) }; });
      await vues.ouvrirMenu(p, 'ANALYSE DE GESTION', 'Statistique sur TVA2');
      await p.waitForFunction(() => Ext.ComponentQuery.query('tvastat #tvaGrid')[0], null, { timeout: 60000 });
      await p.locator('.x-tab:visible').getByText('Récap TVA', { exact: true }).click();
      await p.waitForFunction(() => { const r = Ext.ComponentQuery.query('recaptva')[0]; return r && r.storeEtat.getCount() === 13 && !r.getEl().isMasked(); }, null, { timeout: 120000 });
      const cour = Date.now();
      const listeCourante = await p.waitForFunction(() => { const x = Ext.ComponentQuery.query('recaptva #recapBons')[0]; return x && /\(\d+\)/.test(x.getText()); }, null, { timeout: 60000 }).then(() => Date.now() - cour).catch(() => -1);
      ok('D. année en cours : liste chargée après le récap, écran non masqué, sous ' + PLAFOND_LISTE + ' ms', listeCourante >= 0 && listeCourante <= PLAFOND_LISTE, listeCourante + ' ms');
      /* la liste propose dix annees : N-9 est la derniere ; l'annee est choisie dans la liste deroulante */
      const choisir = async (a) => { const id = await p.evaluate(() => Ext.ComponentQuery.query('recaptva #recapAnnee').filter((x) => x.isVisible(true))[0].getId()); await p.click('#' + id + ' .x-form-trigger'); await p.locator('.x-boundlist-item:visible').getByText(String(a), { exact: true }).click(); await p.waitForTimeout(500);
        await p.waitForFunction(() => !Ext.ComponentQuery.query('recaptva').filter((x) => x.isVisible(true))[0].getEl().isMasked(), null, { timeout: 60000 }); await p.waitForTimeout(2500); };
      await choisir(ANNEE);
      const base = CLES.map((k) => [k, bl(k)]).filter(([k, x]) => x && k !== 'S'), juin = base.reduce((s, [, x]) => s + x.tva, 0);
      const loin = (t, a) => 10 * Math.abs(t - a) > 1000 + a;
      const raisons = { B: 'Taux réduit sur la facture', Z: 'Facture exonérée' };
      const attendus = base.filter(([k, x]) => loin(x.tva, tvaDe(k))).map(([k, x]) => [REF(k), x.ht, x.tva, tvaDe(k), x.tva - tvaDe(k), raisons[k] || '', raisons[k] ? tvaDe(k) : '']).sort((x, y) => Math.abs(y[4]) - Math.abs(x[4]) || 0);
      let r = await recap();
      const sansAnomalie = (l) => JSON.stringify(l.map((x) => [x[0], x[1], x[2], x[3], x[4], x[6], x[7]]));
      ok('D. déductible de juin = base (bons douteux compris, aucun corrigé)', r.juin === juin, r.juin + ' / ' + juin);
      ok('D. « Bons à vérifier » = base : trop faible, zéro, appel sans contrôle, paramètre à 0 ; ni juste, ni corrigé, ni non entré en stock', attendus.length === 4 && r.bouton === 'Bons à vérifier (4)' && sansAnomalie(r.lignes) === JSON.stringify(attendus), JSON.stringify(r.lignes) + ' attendu ' + JSON.stringify(attendus));
      const anomalie = (k) => (r.lignes.find((x) => x[0] === REF(k)) || [])[5];
      ok('D. motif de chaque anomalie', anomalie('B') === 'TVA trop faible' && /zéro/.test(anomalie('Z') || '') && /18 %/.test(anomalie('M') || '') && /zéro/.test(anomalie('P') || ''), r.lignes.map((x) => x[5]).join(' ; '));
      if (r.bouton) {
        await vues.cliquer(p, 'recaptva #recapBons'); await p.waitForTimeout(600); r = await recap(); await capture('bons-a-verifier');
        ok('D. liste affichée à 1280 × 600 : colonnes et note visibles, raison lisible, « Exporter Excel » au lieu d\'« Imprimer »', r.texte.includes(REF('B')) && r.texte.includes(raisons.B) && r.droite <= 1280 && r.noteBas <= 600 && r.exporter && !r.imprimer && /taux actuel/.test(r.note), JSON.stringify([r.droite, r.noteBas, r.note]));
        const coupes = await p.evaluate(() => { const g = Ext.ComponentQuery.query('recaptva #recapGrilleBons').filter((x) => x.isVisible(true))[0]; const l = Array.from(g.getEl().dom.querySelectorAll('.x-column-header-text, .x-grid-cell-inner')); return l.filter((e, i) => e.scrollWidth > e.clientWidth + 1 && !/^(Grossiste|G)$/.test(e.innerText) && (e.className.indexOf('header') >= 0 || (e.parentNode.cellIndex > 0))).map((e) => e.innerText); });
        ok('D. ni en-tête, ni date, ni montant coupé ; écart négatif avec séparateur', coupes.length === 0 && /-\d{1,3}[.\s]\d{3}/.test(r.texte) && !/-\d{4}/.test(r.texte), JSON.stringify(coupes) + ' ' + r.texte.slice(0, 200));
        const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), vues.cliquer(p, 'recaptva #recapExporter')]);
        const f = path.join(ENV_E2E.TMP, 'zze2e-tva-' + process.pid + '.xls'); await d.saveAs(f);
        const x = JSON.parse(execFileSync('python', ['-X', 'utf8', path.join(__dirname, '..', 'outils', 'lire_xls.py'), f], { encoding: 'utf8' }))[0].lignes; fs.unlinkSync(f);
        const t = x[0], c = (n) => t.indexOf(n), lus = x.slice(1).map((l) => [l[c('N° du bon')], l[c('Montant HT')], l[c('TVA enregistrée')], l[c('TVA des produits')], l[c('Écart')], l[c('À vérifier')], l[c('Raison donnée')], l[c('TVA des produits à la saisie')]]);
        ok('D. Excel = écran, ligne par ligne', JSON.stringify(lus) === JSON.stringify(r.lignes) && x[0].length === 15, JSON.stringify(x.slice(0, 2)));
        await vues.cliquer(p, 'recaptva #recapEtat'); await p.waitForTimeout(300);
      }
      /* un bon change en base apres l'affichage : le PDF reprend l'ecran, preuve qu'il ne recalcule pas */
      const pdf = async () => { const t0 = Date.now(); const [rep] = await Promise.all([p.waitForResponse((y) => /recap-annuel\/print/.test(y.url()), { timeout: 120000 }), vues.cliquer(p, 'recaptva #recapImprimer')]);
        const j = await rep.json(), ms = Date.now() - t0, texte = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', fichierEdition(j.msg), '-'], { encoding: 'utf8' }); await p.waitForTimeout(500);
        for (const o of ctx.pages()) { if (o !== p) { await o.close().catch(() => {}); } }
        return { ms, juin: chiffres((texte.split('\n').find((l) => /^\s*JUIN\b/.test(l)) || '').trim().split(/\s{2,}/)[5]) }; };
      q(`UPDATE t_bon_livraison SET int_TVA = int_TVA + 1000 WHERE lg_ORDER_ID = '${CMD('J')}'`);
      const un = await pdf(), e1 = await recap();
      ok('D. PDF = écran, sans recalcul, sous ' + PLAFOND_PDF + ' ms', un.juin === juin && e1.juin === juin && un.ms <= PLAFOND_PDF, JSON.stringify([un, e1.juin, juin]));
      await vues.cliquer(p, 'recaptva #recapActualiser'); await p.waitForTimeout(2500);
      const e2 = await recap(), deux = await pdf();
      ok('D. « Actualiser » : écran puis PDF à la nouvelle valeur', e2.juin === juin + 1000 && deux.juin === juin + 1000, JSON.stringify([e2.juin, deux.juin]));
      const autre = await p.evaluate(async (a) => (await (await fetch('../api/v3/tvas/recap-annuel/print?presentation=ETAT&annee=' + a)).json()), ANNEE + 1);
      ok('D. édition d\'une autre année que celle de l\'écran : calculée pour elle', autre.success && autre.recap.annee === ANNEE + 1, JSON.stringify(autre).slice(0, 120));
      /* le calcul de l'annee suivante echoue : les bons de l'annee precedente ne restent pas affiches */
      await p.route(/recap-annuel\?/, (y) => y.fulfill({ status: 200, contentType: 'application/json', body: '{"success":false,"msg":"essai"}' }));
      await choisir(ANNEE + 1);
      const vide = await recap();
      ok('D. calcul en échec : aucun bon de l\'année précédente sous la nouvelle', vide.lignes.length === 0 && !/\(4\)/.test(vide.bouton), JSON.stringify([vide.lignes.length, vide.bouton]));
      await p.unroute(/recap-annuel\?/); if (await boite()) { await vues.repondre(p, 'ok'); } await choisir(ANNEE);
      parametre(0); await vues.cliquer(p, 'recaptva #recapActualiser'); await p.waitForTimeout(2500);
      ok('D. paramètre à 0 : le récap reste, la liste disparaît', (await recap()).bouton === '' && (await recap()).juin === juin + 1000);
      parametre(1);
    });
    ok('Aucune erreur JavaScript', err.length === 0, err.slice(0, 3).join(' | '));
  } catch (e) {
    ok('Parcours complet (' + etape + ')', false, e.message);
  } finally {
    if (b) { await b.close(); }
    retirer();
    ok('Nettoyage : aucune donnée ZZE2E restante, stock inchangé', q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID LIKE '${MARQUE}%') + (SELECT COUNT(*) FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${MARQUE}%') + (SELECT COUNT(*) FROM MvtTransaction WHERE uuid LIKE '${MARQUE}%')`) === '0' && BILAN() === BILAN0);
  }
  console.log(res.filter(Boolean).length + '/' + res.length);
  process.exit(res.every(Boolean) ? 0 : 1);
})();
