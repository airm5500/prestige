/* PLAN DU 03/12, POINTS 9a ET 9c : CREATION DU BON DE LIVRAISON DEPUIS LA COMMANDE EN COURS.
 *
 * Parcours reel : GESTION DES COMMANDES > Commande en cours > recherche > « Modifier », puis « Créer bon de
 * livraison » en bas de la saisie. Clavier et souris comme l'utilisateur.
 * Attendu :
 *   9a. la fenetre est modale : un masque couvre l'ecran de commande, le bouton du dessous ne recoit plus le clic ;
 *   9c. le curseur est dans « NUMERO BL » a l'ouverture ; Entree passe au champ suivant (numero, sequence, date, HT,
 *       TVA, puis « Enregistrer ») ; la date est vide a l'ouverture et obligatoire (Enregistrer sans date : rien n'est
 *       envoye, la date est signalee et recoit le curseur) ; un champ bleu « Montant TTC », en bas, donne HT + TVA
 *       pendant la frappe (plusieurs saisies : zero, decimales, milliers, montant illisible).
 * Montants avec decimales (defaut du 04/12) : le franc CFA n'a pas de centimes et la base garde des entiers ; chaque
 * montant est arrondi au franc (0,5 vers le haut) avant l'envoi, le champ bleu donne la somme de ces arrondis, donc
 * exactement int_HTTC. Le BL final est saisi avec decimales (HT « xxx.40 », TVA « yyy.55 »).
 * Rapprochement : champ bleu = int_HTTC en base = colonne TTC de la liste des BL ; HT, TVA et date idem.
 * Bilan avant / apres (exactement les traces d'avant) : un BL, une ligne de BL par ligne de commande (quantites 1, 4
 * et 12), commande close et ses lignes en entree en stock, aucun mouvement, aucun lot, aucune entree d'entrepot, stock
 * inchange.
 * Ergonomie : 1280 x 600, 1366 x 768 et 1920 x 1080 : fenetre entiere dans l'ecran, boutons visibles et non recouverts.
 * Jeu d'essai retire a la fin. Lancement seul : node src/test/e2e/commande/test-creation-bl-0312.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
require('../outils/controle-tva-coupe'); /* TVA quelconque : hors sujet ici */
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const SUF = String(Date.now()).slice(-6);
const CMD = 'E2E-LC-BL-' + SUF, REF_BL = 'E2ELCBL' + SUF;
const G = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 1");
const P = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE BETWEEN 3 AND 80"
  + " AND (SELECT COUNT(*) FROM t_famille_stock y WHERE y.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND y.lg_EMPLACEMENT_ID = '1') = 1"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 3 OFFSET 11").split('\n').filter(Boolean);
const QTE = [1, 4, 12], PAF = [2350, 1175, 640];
const HT = QTE.reduce((s, n, i) => s + n * PAF[i], 0);
const TVA = Math.round(HT * 0.09);
/* saisie avec decimales (defaut du 04/12 : refusee par le serveur, qui attend des francs entiers) */
const HT_SAISI = HT + '.40', TVA_SAISIE = (TVA - 1) + '.55';
const IDS = P.map((x) => `'${x}'`).join(',');
const TABLES = ['t_bon_livraison', 't_bon_livraison_detail', 't_lot', 't_warehouse', 'hmvtproduit', 'mvttransaction'];
const compter = () => { const o = {}; q(TABLES.map((t) => `SELECT '${t}', COUNT(*) FROM ${t}`).join(' UNION ALL ')).split('\n').forEach((l) => { const [t, n] = l.split('\t'); o[t] = Number(n); }); return o; };
const stocks = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', int_NUMBER_AVAILABLE, '/', int_NUMBER) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS})`);

function nettoyer() {
  q(`DELETE d FROM t_bon_livraison_detail d JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID WHERE b.lg_ORDER_ID = '${CMD}';`
    + ` DELETE FROM notification WHERE entity_ref IN (SELECT lg_BON_LIVRAISON_ID FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}');`
    + ` DELETE FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${CMD}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${CMD}';`);
}
const jour = (() => { const j = new Date(); return String(j.getDate()).padStart(2, '0') + '/' + String(j.getMonth() + 1).padStart(2, '0') + '/' + j.getFullYear(); })();
const jourIso = jour.split('/').reverse().join('-');
const ttcTexte = (c) => String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + (c % 100 ? ',' + String(c % 100).padStart(2, '0') : '') + ' F CFA';

(async () => {
  ok('Précondition : 3 produits en stock', P.length === 3 && !!G, P.length);
  if (P.length !== 3) { process.exit(1); }
  nettoyer();
  q("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
    + ` VALUES ('${CMD}', '${CMD}', 3, '${G}', (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}' LIMIT 1), 'is_Process', NOW(), NOW(), ${HT}, 0, 0)`);
  P.forEach((f, i) => q("INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)"
    + ` VALUES ('${CMD}-${i}', '${CMD}', '${f}', '${G}', ${QTE[i]}, ${QTE[i] * PAF[i]}, ${PAF[i]}, ${2 * PAF[i]}, ${PAF[i]}, ${2 * PAF[i]}, 'is_Process', NOW(), NOW())`));
  const AVANT = compter(), STOCK0 = stocks();
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const p = await ctx.newPage();
  const erreurs = [], dialogues = [], envois = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  p.on('request', (r) => { if (r.url().includes('commande/creerbl')) { envois.push(r.postData() || ''); } });
  const actif = () => p.evaluate(() => { const a = document.activeElement; return a ? (a.id || a.tagName) : ''; });
  const fenetre = () => p.evaluate(() => { const w = Ext.getCmp('fenetreCreerBl'); return !!w && w.isVisible(true); });

  const ouvrirCommande = async () => {
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Commande en cours');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_order_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const champ = p.locator('#rechecher-inputEl');
    await champ.click(); await champ.fill(''); await p.keyboard.type(CMD, { delay: 15 }); await p.keyboard.press('Enter');
    const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: CMD }).first();
    await ligne.waitFor({ timeout: 30000 });
    await ligne.locator('img[data-qtip="Modifier"]').click();
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelID'); return g && g.isVisible() && !g.getStore().isLoading() && g.getStore().getCount() === 3; }, null, { timeout: 30000 });
    await p.waitForTimeout(800);
  };
  const ouvrirFenetre = async () => {
    await p.locator('#' + await p.evaluate(() => Ext.getCmp('btn_creerbl').btnEl.dom.id)).click();
    await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true), null, { timeout: 20000 });
    await p.waitForTimeout(1200);
  };
  /* fenetre entiere dans l'ecran ; boutons visibles et non recouverts (le point du milieu tombe sur le bouton) ; masque */
  const ergonomie = () => p.evaluate(() => {
    const w = Ext.getCmp('fenetreCreerBl'), r = w.getEl().dom.getBoundingClientRect();
    const boutons = w.query('button').filter((x) => x.isVisible()).map((x) => { const e = x.getEl().dom.getBoundingClientRect(), cx = e.left + e.width / 2, cy = e.top + e.height / 2;
      const sous = document.elementFromPoint(cx, cy); return { t: x.getText(), dedans: e.top >= 0 && e.bottom <= window.innerHeight && e.left >= 0 && e.right <= window.innerWidth, libre: !!sous && x.getEl().dom.contains(sous) }; });
    const ttc = Ext.getCmp('int_TTC_BL'), tr = ttc ? ttc.getEl().dom.getBoundingClientRect() : null, tva = Ext.getCmp('int_TVA').getEl().dom.getBoundingClientRect();
    const fond = Ext.getCmp('btn_creerbl').getEl().dom.getBoundingClientRect(), sousFond = document.elementFromPoint(fond.left + fond.width / 2, fond.top + fond.height / 2);
    return { entiere: r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, boutons,
      ttcEnBas: !!tr && tr.top >= tva.bottom - 1 && tr.bottom <= r.bottom, ttcVisible: !!tr && tr.height > 0 && tr.bottom <= window.innerHeight,
      modale: w.modal === true && !Ext.getCmp('btn_creerbl').getEl().dom.contains(sousFond) };
  });

  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirCommande();
    const montantMachine = await p.evaluate(() => String(window.montantachat !== undefined ? window.montantachat : ''));

    /* ---------- ergonomie et modalite, a trois tailles ---------- */
    for (const [l, h] of [[1366, 768], [1920, 1080], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(700);
      await ouvrirFenetre();
      const e = await ergonomie();
      ok(`${l}×${h} : fenêtre entière dans l'écran, champ TTC en bas, visible`, e.entiere && e.ttcEnBas && e.ttcVisible, JSON.stringify(e));
      ok(`${l}×${h} : boutons « Enregistrer » et « Annuler » visibles et non recouverts`, e.boutons.length === 2 && e.boutons.every((x) => x.dedans && x.libre), JSON.stringify(e.boutons));
      ok(`${l}×${h} : 9a, fenêtre modale (l'écran de commande dessous ne reçoit plus le clic)`, e.modale, JSON.stringify(e));
      if (l !== 1280) {
        await p.locator('#fenetreCreerBl').getByText('Annuler', { exact: true }).click();
        await p.waitForTimeout(500);
      }
    }
    /* clic sur « Créer bon de livraison » derriere le masque : aucune seconde fenetre, la premiere reste */
    const fond = await p.evaluate(() => { const r = Ext.getCmp('btn_creerbl').getEl().dom.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await p.mouse.click(fond[0], fond[1]);
    await p.waitForTimeout(500);
    ok('9a. Un clic sur l\'écran du dessous n\'ouvre rien et ne ferme pas la fenêtre', await fenetre()
      && await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && w.title === 'Creation bon de livraison').length) === 1);

    /* ---------- ouverture : curseur dans le numero, date vide, TTC a 0 ---------- */
    ok('9c. Curseur dans « NUMERO BL » à l\'ouverture', await actif() === 'str_REF_LIVRAISON-inputEl', await actif());
    const etat0 = await p.evaluate(() => ({ date: Ext.getCmp('dt_DATE_LIVRAISON').getValue(), brut: Ext.getCmp('dt_DATE_LIVRAISON').getRawValue(), ttc: Ext.getCmp('int_TTC_BL').getValue(),
      couleur: getComputedStyle(Ext.getCmp('int_TTC_BL').getEl().down('.x-form-display-field').dom).color }));
    ok('9c. Date du BL vide à l\'ouverture', etat0.date === null && etat0.brut === '', JSON.stringify(etat0));
    ok('9c. Champ « Montant TTC » bleu, à 0 F CFA à l\'ouverture', etat0.ttc === '0 F CFA' && /rgb\(11, 79, 179\)/.test(etat0.couleur), JSON.stringify(etat0));

    /* ---------- Entree passe au champ suivant ---------- */
    await p.keyboard.type(REF_BL, { delay: 15 });
    await p.keyboard.press('Enter');
    const a1 = await actif();
    await p.keyboard.press('Enter');
    const a2 = await actif();
    await p.keyboard.press('Enter'); /* date laissee vide */
    const a3 = await actif();
    ok('9c. Entrée : numéro → séquence → date → montant HT', a1 === 'str_SEQ_CLIENT-inputEl' && a2 === 'dt_DATE_LIVRAISON-inputEl' && a3 === 'int_MHT-inputEl', [a1, a2, a3].join(' → '));

    /* ---------- champ bleu pendant la frappe : plusieurs saisies ---------- */
    /* le franc CFA n'a pas de centimes : chaque montant est arrondi au franc (0,5 vers le haut), le TTC est leur somme */
    const essais = [['0', '', 0], ['1250.5', '112.55', 136400], ['1250.49', '112.45', 136200], ['1000000', '180000', 118000000], ['15.', '0', 1500], ['0.5', '0.4', 100], ['12.5.3', '1', null]];
    const vus = [];
    for (const [h, t, c] of essais) {
      await p.locator('#int_MHT-inputEl').fill(''); await p.locator('#int_MHT-inputEl').click(); await p.keyboard.type(h, { delay: 10 });
      await p.locator('#int_TVA-inputEl').fill(''); if (t) { await p.locator('#int_TVA-inputEl').click(); await p.keyboard.type(t, { delay: 10 }); }
      await p.waitForTimeout(150);
      const v = await p.evaluate(() => Ext.getCmp('int_TTC_BL').getValue());
      vus.push(h + '+' + t + '=' + v);
      ok(`9c. TTC affiché pour HT « ${h} » et TVA « ${t} »`, v === (c === null ? 'Montant HT ou TVA invalide' : ttcTexte(c)), v);
    }
    /* montants du bon, saisis avec des decimales comme sur une facture de grossiste : HT_SAISI s'arrondit au montant
       machine (pas de question d'ecart), TVA_SAISIE a la TVA a 9 % ; la base garde des francs entiers (int_MHT, int_TVA) */
    await p.locator('#int_MHT-inputEl').click(); await p.locator('#int_MHT-inputEl').fill(''); await p.keyboard.type(HT_SAISI, { delay: 10 });
    await p.keyboard.press('Enter');
    const a4 = await actif();
    await p.keyboard.type(TVA_SAISIE, { delay: 10 });
    await p.waitForTimeout(150);
    const ttcEcran = await p.evaluate(() => Ext.getCmp('int_TTC_BL').getValue());
    ok('9c. Entrée : montant HT → montant TVA', a4 === 'int_TVA-inputEl', a4);
    ok('9c. Champ bleu = HT + TVA saisis, arrondis au franc comme en base', ttcEcran === ttcTexte((HT + TVA) * 100), ttcEcran + ' / HT ' + HT_SAISI + ' TVA ' + TVA_SAISIE + ' (machine ' + montantMachine + ')');
    await p.keyboard.press('Enter');
    const a5 = await p.evaluate(() => { const bt = Ext.getCmp('fenetreCreerBl').down('#btnEnregistrerBl'); return bt.getEl().dom.contains(document.activeElement); });
    ok('9c. Entrée sur la TVA : le curseur passe au bouton « Enregistrer »', a5, await actif());

    /* ---------- date obligatoire : Entree sur « Enregistrer » sans date ---------- */
    const n0 = envois.length;
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1200);
    const sansDate = await p.evaluate(() => ({ err: Ext.getCmp('dt_DATE_LIVRAISON').getActiveError(), fen: Ext.getCmp('fenetreCreerBl').isVisible(true), msg: Ext.MessageBox.isVisible() }));
    ok('9c. Sans date : rien n\'est envoyé, la date est signalée, la fenêtre reste', envois.length === n0 && /date du BL est obligatoire/.test(sansDate.err) && sansDate.fen, JSON.stringify(sansDate));
    ok('9c. Sans date : le curseur va dans la date', await actif() === 'dt_DATE_LIVRAISON-inputEl', await actif());
    ok('Bilan intermédiaire : aucun BL créé sans date', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}'`) === '0');

    /* ---------- date saisie, puis Entree jusqu'a l'enregistrement ---------- */
    await p.keyboard.type(jour, { delay: 15 });
    await p.keyboard.press('Enter');
    const a6 = await actif();
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    const rep = p.waitForResponse((r) => r.url().includes('commande/creerbl'), { timeout: 60000 });
    await p.keyboard.press('Enter');
    /* ecart avec le montant machine : question existante (inchangee) */
    if (await p.waitForFunction(() => Ext.Msg.isVisible() && /diff[ée]rent/.test(Ext.Msg.msg.getEl().dom.innerText), null, { timeout: 2500 }).then(() => true, () => false)) {
      await p.evaluate(() => Ext.Msg.down('button[itemId=yes]').btnEl.dom.click());
    }
    const r = await (await rep).json();
    ok('9c. Date saisie, Entrée jusqu\'au bouton puis Entrée : le BL est créé', a6 === 'int_MHT-inputEl' && r.success !== false && envois.length === n0 + 1, a6 + ' ' + JSON.stringify(r));
    await p.waitForFunction((ref) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('str_REF_LIVRAISON', ref) >= 0; }, REF_BL, { timeout: 60000 }).catch(() => {});

    /* ---------- rapprochement : ecran, base, liste des BL ---------- */
    const base = q(`SELECT CONCAT_WS('|', int_MHT, int_TVA, int_HTTC, DATE(dt_DATE_LIVRAISON)) FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}'`).split('|');
    const liste = await p.evaluate((ref) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; if (!g) { return null; }
      const s = g.getStore(), i = s.findExact('str_REF_LIVRAISON', ref); if (i < 0) { return null; }
      const n = g.getView().getNode(i), col = (d) => { const c = g.down('gridcolumn[dataIndex=' + d + ']'); const td = c && n.querySelector('.x-grid-cell-' + c.getId()); return td ? td.innerText.trim() : null; };
      return { ttc: col('int_HTTC'), ht: col('int_MHT'), tva: col('int_TVA'), date: col('dt_DATE_LIVRAISON') }; }, REF_BL);
    const chiffres = (t) => Number(String(t || '').replace(/[^\d]/g, ''));
    ok('Rapprochement : champ bleu = int_HTTC en base = HT + TVA', Number(base[2]) === HT + TVA && ttcEcran === ttcTexte(Number(base[2]) * 100) && Number(base[0]) === HT && Number(base[1]) === TVA, base.join('|') + ' / ' + ttcEcran);
    ok('Rapprochement : date saisie = date en base', base[3] === jourIso, base[3] + ' / ' + jourIso);
    ok('Rapprochement : liste des BL (TTC, HT, TVA) = base = champ bleu', !!liste && chiffres(liste.ttc) === HT + TVA && chiffres(liste.ht) === HT && chiffres(liste.tva) === TVA, JSON.stringify(liste));

    /* ---------- bilan avant / apres ---------- */
    const APRES = compter();
    const delta = {}; TABLES.forEach((t) => { delta[t] = APRES[t] - AVANT[t]; });
    ok('Bilan : +1 BL, +3 lignes de BL ; aucun lot, aucune entrée d\'entrepôt, aucun mouvement', delta.t_bon_livraison === 1 && delta.t_bon_livraison_detail === 3
      && delta.t_lot === 0 && delta.t_warehouse === 0 && delta.hmvtproduit === 0 && delta.mvttransaction === 0, JSON.stringify(delta));
    const lignes = q(`SELECT GROUP_CONCAT(CONCAT(d.lg_FAMILLE_ID, ':', d.int_QTE_CMDE, ':', d.int_PAF) ORDER BY d.lg_FAMILLE_ID) FROM t_bon_livraison_detail d JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID WHERE b.lg_ORDER_ID = '${CMD}'`);
    const attendu = P.map((f, i) => f + ':' + QTE[i] + ':' + PAF[i]).sort().join(',');
    ok('Bilan : une ligne de BL par ligne de commande (quantités 1, 4, 12 ; prix d\'achat)', lignes === attendu, lignes + ' / ' + attendu);
    ok('Bilan : commande close, ses 3 lignes en entrée en stock', q(`SELECT str_STATUT FROM t_order WHERE lg_ORDER_ID = '${CMD}'`) === 'is_Closed'
      && q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${CMD}' AND str_STATUT = 'ENTREE_STOCK'`) === '3');
    ok('Bilan : stock des produits inchangé (le BL n\'est pas encore entré)', stocks() === STOCK0, stocks() + ' / ' + STOCK0);
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
  } catch (x) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/creation-bl-0312-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, x.stack + ' ' + erreurs.join(' | '));
  } finally {
    await b.close();
    nettoyer();
    ok('Jeu d\'essai retiré, stock inchangé', q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${CMD}'`) === '0' && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}'`) === '0' && stocks() === STOCK0);
    const ko = res.filter((x) => !x.c).length;
    console.log(`\n${res.length - ko}/${res.length} contrôles réussis`);
    process.exit(ko ? 1 : 0);
  }
})();
