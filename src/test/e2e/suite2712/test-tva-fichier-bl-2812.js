/* TVA DU FICHIER D'UN BL IMPORTE (demande du 28/12).
 *
 * « Créer BL » calcule la TVA avec les taux du fichier du grossiste ; la fiche d'un produit au taux different prend celui
 * du fichier a la creation du bon. Vrai parcours : « IMPORTER UNE COMMANDE » (UBIPHARM), saisie de la commande, « Créer BL ».
 *  A : fiche 0 %, fichier 18 % (avec son produit au detail) ; B : 18 → 0 ; C : 18 = 18 ; D : 18 → 0, taux de la fiche garde a la
 *  main ; F : fichier sans taux ; E : code inconnu a 18 %, hors commande.
 *  1. import : fiches intactes ; colonne TVA : taux du fichier, marque, infobulle avec les deux taux ;
 *  2. « Garder » le taux de la fiche : le fichier ne l'ecrase plus ;
 *  3. rapprochement TVA attendue = lignes × taux du fichier = ecran ; + ligne hors commande = TVA totale du fichier ;
 *     fiches a corriger annoncees ; ouvrir et annuler n'ecrit rien ; 1280 x 600 ;
 *  4. bon cree sans question : fiches A et B (et detail de A) au taux du fichier, C, D, F intactes ; historique, une trace par
 *     fiche, au nom de l'operateur et du BL ; TVA du bon conforme a l'etat de controle ;
 *  5. bilan : stock, prix, mouvements intacts ; second BL aux memes taux : aucune fiche touchee ;
 *  6. creation en lot : meme regle, et le resultat le dit.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const ENV_E2E = require('../outils/poste'), vues = require('../outils/vues'), privilegeEssai = require('../support/privilege-essai');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n').trim();
const LOGIN = ENV_E2E.LOGIN_SUPPORT, USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${LOGIN}'`), EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${USER}'`);
const T = String(Date.now()).slice(-6), DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND'), jour = q("SELECT DATE_FORMAT(CURDATE(), '%d/%m/%Y')");
const COMPTEUR = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'"), CTRL0 = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CONTROLE_TVA_BL'");
const [G, GNOM] = q("SELECT CONCAT(lg_GROSSISTE_ID, '|', str_LIBELLE) FROM t_grossiste WHERE str_STATUT = 'enable' AND (str_LIBELLE LIKE 'LABOREX%' OR str_LIBELLE LIKE 'UBIPHARM%') ORDER BY str_LIBELLE LIMIT 1").split('|');
const FRAIS0 = q(`SELECT IFNULL(bool_FRAIS_EXPEDITION, 0) FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
const choisir = (taux, n, plus) => q(`SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.int_PAF, f.int_PRICE, f.lg_CODE_TVA_ID) FROM t_famille f JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID
  WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND t.int_VALUE = ${taux} AND f.int_PAF BETWEEN 900 AND 9000 AND f.int_PRICE > f.int_PAF AND LENGTH(f.int_CIP) = 7 ${plus || ''}
  AND EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable')
  AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.str_STATUT = 'enable')
  AND NOT EXISTS (SELECT 1 FROM correspondance_grossiste c WHERE c.code_grossiste = f.int_CIP)
  AND NOT EXISTS (SELECT 1 FROM t_famille y WHERE (y.int_CIP LIKE CONCAT(f.int_CIP, '%') OR y.int_EAN13 LIKE CONCAT(f.int_CIP, '%')) AND y.lg_FAMILLE_ID <> f.lg_FAMILLE_ID AND IFNULL(y.lg_FAMILLE_PARENT_ID, '') <> f.lg_FAMILLE_ID)
  AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste z WHERE z.str_CODE_ARTICLE LIKE CONCAT(f.int_CIP, '%') AND z.lg_FAMILLE_ID <> f.lg_FAMILLE_ID
    AND z.lg_FAMILLE_ID NOT IN (SELECT y.lg_FAMILLE_ID FROM t_famille y WHERE y.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID))
  ORDER BY f.lg_FAMILLE_ID DESC LIMIT ${n}`).split('\n').filter(Boolean).map((l) => { const [id, cip, paf, prix, code] = l.split('|'); return { id, cip, paf: +paf, prix: +prix, code }; });
const [A] = choisir(0, 1, "AND EXISTS (SELECT 1 FROM t_famille d WHERE d.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID AND d.lg_FAMILLE_ID <> f.lg_FAMILLE_ID AND d.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID)");
const DETAIL = A ? q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_PARENT_ID = '${A.id}' AND lg_FAMILLE_ID <> '${A.id}' AND lg_CODE_TVA_ID = '${A.code}' LIMIT 1`) : '';
const [B, C, D, F] = choisir(18, 4), P = [A, B, C, D, F].filter(Boolean);
const taux = (id) => q(`SELECT IFNULL(t.int_VALUE, 'aucun') FROM t_famille f LEFT JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID WHERE f.lg_FAMILLE_ID = '${id}'`);
const tous = () => P.map((x) => taux(x.id)).concat(taux(DETAIL)).join();
const traces = (id) => q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(MAX(CONCAT(str_DESCRIPTION, ' ', str_DETAIL, ' ', lg_USER_ID = '${USER}')), '')) FROM t_event_log WHERE str_TYPE_LOG = '${id}' AND dt_CREATED >= '${DEBUT}'`);
const IDS = P.map((x) => `'${x.id}'`).join(',') || "''";
const BILAN = () => q(`SELECT CONCAT_WS('#', (SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, '=', int_NUMBER_AVAILABLE) ORDER BY 1) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS})), (SELECT GROUP_CONCAT(CONCAT_WS('/', lg_FAMILLE_ID, int_PAF, int_PRICE, int_PAT) ORDER BY lg_FAMILLE_ID) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})), (SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${IDS})))`);
const PAF_E = 2500, INCONNU = '99' + T + '7';
/* quantites differentes d'une ligne a l'autre ; taux tels que le grossiste les ecrit */
const LIGNES = [[A, 3, '18.0'], [B, 5, '0.0'], [C, 2, '18.0'], [D, 4, '0.0'], [F, 6, '']];
const ENTETE = 'Etablissement;N° Facture;N° ligne;CIP/EAN13;Libellé du produit;Qté commandée;Qte UG;Qté livrée;Prix de cession;Prix public;N° commande;Tva;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13';
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-tva2812-'));
const DET = DETAIL ? (() => { const [cip, paf, prix] = q(`SELECT CONCAT_WS('|', int_CIP, int_PAF, int_PRICE) FROM t_famille WHERE lg_FAMILLE_ID = '${DETAIL}'`).split('|'); return { id: DETAIL, cip, paf: Math.max(+paf, 150), prix: Math.max(+prix, 200) }; })() : null;
/* lisible : un taux illisible laisse la TVA inconnue, et la creation en lot renvoie alors a « Créer BL » */
const fichier = (num, avecInconnu, plus, lisible) => { const l = LIGNES.map(([x, n, t]) => [x.cip, n, x.paf, x.prix, lisible && !/^\d/.test(t) ? '18.0' : t]).concat(plus || []).concat(avecInconnu ? [[INCONNU, 7, PAF_E, 4000, '18.0']] : []);
  const f = path.join(DOSSIER, 'FACTURE-BKE-' + num + '.csv'); fs.writeFileSync(f, [ENTETE, ...l.map(([c, n, a, v, t], i) => ['BKE', num, i + 1, c, 'ZZE2E TVA ' + i, n, 0, n, a + '.0', v + '.0', '1', t, '', '', '', '', ''].join(';'))].join('\r\n') + '\r\n', 'latin1'); return f; };
const droits = ['P_IMPORT_BL_MASSE', 'P_BL_MOBILE_SCANNER'].map((d) => privilegeEssai(q, q, LOGIN, d));
const crees = [], chiffres = (t) => Number(String(t || '').replace(/\D/g, ''));
const remettre = () => { P.forEach((x) => q(`UPDATE t_famille SET lg_CODE_TVA_ID = '${x.code}' WHERE lg_FAMILLE_ID = '${x.id}'`)); if (DETAIL) { q(`UPDATE t_famille SET lg_CODE_TVA_ID = '${A.code}' WHERE lg_FAMILLE_ID = '${DETAIL}'`); } };
function retirer() {
  const c = crees.map((x) => `'${x}'`).join(',') || "''", bl = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID IN (${c})`);
  for (const o of [`DELETE FROM t_bl_tva_controle WHERE bl_id IN (${bl})`, `DELETE FROM MvtTransaction WHERE pkey IN (${bl})`, `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND (entity_ref IN (${bl}) OR entity_ref IN (${c}))`,
    `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND (str_TYPE_LOG IN (${IDS}, '${DETAIL}') OR str_TYPE_LOG IN (${bl}))`, `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${bl})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bl})`,
    `DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID IN (${c})`, `DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (${c})`, `DELETE FROM t_order WHERE lg_ORDER_ID IN (${c})`,
    `UPDATE t_parameters SET str_VALUE = '${COMPTEUR}' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'`, `UPDATE t_parameters SET str_VALUE = '${CTRL0}' WHERE str_KEY = 'KEY_CONTROLE_TVA_BL'`, `UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ${FRAIS0} WHERE lg_GROSSISTE_ID = '${G}'`]) {
    try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  droits.forEach((d) => d.reprendre()); remettre(); fs.rmSync(DOSSIER, { recursive: true, force: true });
}

(async () => {
  ok('Précondition : produit exonéré avec un détail, quatre produits à 18 %, grossiste', P.length === 5 && !!DETAIL && !!G, P.length + ' ' + DETAIL + ' ' + GNOM);
  if (P.length !== 5 || !DETAIL) { fs.rmSync(DOSSIER, { recursive: true, force: true }); process.exit(1); }
  const avant = tous(), bilan0 = BILAN(), err = []; let b;
  try {
    q("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = 'KEY_CONTROLE_TVA_BL'"); q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = 0 WHERE lg_GROSSISTE_ID = '${G}'`);
    droits.forEach((d) => d.accorder());
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage(); p.setDefaultTimeout(30000);
    p.on('pageerror', (e) => err.push(e.message));
    await vues.connexion(p, LOGIN, 'e2etest'); await p.waitForTimeout(1200);
    const capture = (n) => ENV_E2E.capture(p, 'tva2812-' + n).catch(() => {});
    const commandes = async () => { await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 }); await p.waitForTimeout(500); };
    const importer = async (f) => {
      await commandes(); await p.getByText('IMPORTER UNE COMMANDE', { exact: true }).first().click();
      await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('xlsxdialog').isVisible(true));
      await p.locator('#xlsxdialog input[type=file]').setInputFiles(f);
      const fleche = async (nom) => { const id = await p.evaluate((n) => Ext.getCmp('formImport').down('[name=' + n + ']').getEl().down('.x-form-trigger').id, nom); await p.locator('#' + id).click(); };
      await fleche('modeBL'); await p.locator('.x-boundlist-item').filter({ visible: true, hasText: /^UBIPHARM$/ }).first().click();
      await fleche('lg_GROSSISTE_ID'); await p.locator('.x-boundlist-item').filter({ visible: true, hasText: GNOM }).first().click();
      const rep = p.waitForResponse((r) => r.url().includes('commande?action=import'), { timeout: 120000 });
      await p.locator('#xlsxdialog .x-btn').filter({ hasText: 'Importer' }).click();
      const t = await (await rep).text(); let o = {}; try { o = JSON.parse(t); } catch (e) { /* page d'erreur */ }
      if (o.orderId) { crees.push(o.orderId); } await p.waitForTimeout(1000); await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.hide(); } });
      for (let i = 0; i < 4 && await p.evaluate(() => { const w = Ext.WindowManager.getActive(); return !!(w && w.isVisible()); }); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
      return o.orderId;
    };
    const ligne = async (id) => { const ref = q(`SELECT str_REF_ORDER FROM t_order WHERE lg_ORDER_ID = '${id}'`); await commandes(); await p.locator('#rechecher-inputEl').fill(''); await p.locator('#rechecher-inputEl').click(); await p.keyboard.type(ref, { delay: 15 }); await p.keyboard.press('Enter');
      const l = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first(); await l.waitFor(); await p.waitForTimeout(500); return l; };

    /* 1. import et saisie */
    const c1 = await importer(fichier('8' + T, true));
    ok('1. BL importé : cinq lignes, une hors commande', !!c1 && q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c1}'`) === '5', c1);
    if (!c1) { throw new Error('import impossible'); }
    ok('1. L\'import seul ne change aucune fiche', tous() === avant && BILAN() === bilan0, tous());
    const colonne = q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ligne_import_grossiste' AND COLUMN_NAME = 'taux_tva'") === '1';
    ok('1. Taux de chaque ligne gardé tel qu\'au fichier', colonne && q(`SELECT GROUP_CONCAT(IFNULL(taux_tva, '-') ORDER BY rang) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c1}'`) === '18,0,18,0,-,18', colonne);
    await (await ligne(c1)).locator('img[data-qtip="Modifier"]').first().click();
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() === 5; }); await p.waitForTimeout(800);
    const cellules = () => p.evaluate(() => { const g = Ext.getCmp('gridpanelID'), c = g.down('#colTva'), v = g.getView(), o = {};
      g.getStore().each((r) => { const d = v.getCell(r, c).dom, s = d.querySelector('span'), t = d.getBoundingClientRect(), i = s.getBoundingClientRect(); o[r.get('lg_FAMILLE_ID')] = { t: d.innerText.trim(), q: (d.querySelector('[data-qtip]') || d).getAttribute('data-qtip') || d.outerHTML, tient: i.width <= t.width }; }); return o; });
    let g = await cellules(); await capture('grille');
    ok('1. Colonne TVA : taux du fichier marqué pour A, B, D ; taux de la fiche pour C et F', g[A.id].t === '18 % ↻' && g[B.id].t === '0 % ↻' && g[D.id].t === '0 % ↻' && g[C.id].t === '18 %' && g[F.id].t === '18 %', JSON.stringify(Object.values(g).map((x) => x.t)));
    ok('1. Le taux et sa marque tiennent dans la cellule ; infobulle avec les deux taux', Object.values(g).every((x) => x.tient) && /grossiste : 18 %.*produit : 0 %/.test(g[A.id].q), g[A.id].q.slice(0, 300));
    /* 2. taux de la fiche garde ; une autre commande du meme produit garde celui de son fichier (Codex, 28/12) */
    const c2 = await importer(fichier('7' + T, false, [[DET.cip, 2, DET.paf, DET.prix, '0.0']], true));
    /* l'import ne reconnait jamais un detail : sa ligne est rattachee ici comme le ferait la reconciliation */
    q(`UPDATE ligne_import_grossiste SET lg_FAMILLE_ID = '${DETAIL}' WHERE lg_ORDER_ID = '${c2}' AND lg_FAMILLE_ID IS NULL AND code_brut = '${DET.cip}'`);
    const tauxDe = (c, id) => q(`SELECT IFNULL(MAX(taux_tva), 'aucun') FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}' AND lg_FAMILLE_ID = '${id}'`), dateD = () => q(`SELECT dt_UPDATED FROM t_famille WHERE lg_FAMILLE_ID = '${D.id}'`), dateD0 = dateD();
    await (await ligne(c1)).locator('img[data-qtip="Modifier"]').first().click();
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() === 5; }); await p.waitForTimeout(800);
    const pos = await p.evaluate((id) => { const gr = Ext.getCmp('gridpanelID'), r = gr.getStore().findRecord('lg_FAMILLE_ID', id, 0, false, true, true), s = gr.getView().getCell(r, gr.down('#colTva')).dom.querySelector('[data-corriger-tva]'); if (!s) { return null; } s.scrollIntoView({ block: 'nearest' }); const x = s.getBoundingClientRect(); return [x.left + 8, x.top + x.height / 2]; }, D.id);
    await p.mouse.click(pos[0], pos[1]); const mn = p.locator('.x-menu:visible .x-menu-item-text'); await mn.first().waitFor(); const choix = (await mn.allInnerTexts()).map((s) => s.trim()).join();
    ok('2. Le menu propose le taux de la fiche, pas celui déjà affiché', /18 %/.test(choix) && !/^0 %|,0 %/.test(choix), choix);
    await mn.filter({ hasText: /^\s*18 %/ }).first().click(); await p.locator('.prestige-confirmer-icone').waitFor(); await p.waitForTimeout(500); await p.locator('.prestige-confirmer-icone').click(); await p.waitForTimeout(1800);
    g = await cellules();
    ok('2. 18 % gardé pour D : la marque disparaît, la fiche ne bouge pas, aucune trace inutile', g[D.id].t === '18 %' && taux(D.id) === '18' && traces(D.id).startsWith('0'), JSON.stringify([g[D.id].t, traces(D.id)]));

    ok('2. Oublié dans cette commande seulement ; date de la fiche inchangée', tauxDe(c1, D.id) === 'aucun' && tauxDe(c2, D.id) === '0' && dateD() === dateD0, JSON.stringify([tauxDe(c1, D.id), tauxDe(c2, D.id), dateD0, dateD()]));

    /* 3. « Créer BL » */
    const jeu = (d) => Math.round((3 * A.paf * 18 + 0 + 2 * C.paf * 18 + (d ? 4 * D.paf * 18 : 0) + 6 * F.paf * 18) / 100), ht = LIGNES.reduce((s, [x, n]) => s + n * x.paf, 0);
    const attendue = jeu(true), absente = Math.round(7 * PAF_E * 18 / 100);
    const ouvrir = async (id) => { await (await ligne(id)).locator('img[data-qtip^="Créer le bon"]').click(); await p.waitForFunction(() => Ext.getCmp('controleTvaBl') && Ext.getCmp('controleTvaBl').isVisible(true)); await p.waitForTimeout(900); };
    const etat = () => p.evaluate(() => { const w = Ext.getCmp('fenetreCreerBl'), c = Ext.getCmp('controleTvaBl'), i = c.down('#tvaInfo').getEl().dom, bt = w.down('#btnEnregistrerBl'), r = bt.getEl().dom.getBoundingClientRect(), k = i.getBoundingClientRect(), s = i.querySelector('.tva-fiches'), t = Ext.getCmp('int_TTC_BL').getEl().dom.getBoundingClientRect();
      const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { info: i.innerText, fiches: s ? s.getAttribute('data-qtip') : '', bouton: bt.getText(), visible: r.bottom <= innerHeight && !!e && bt.getEl().dom.contains(e), sansRecouvrement: k.bottom <= t.top + 1, coupe: i.scrollWidth > i.clientWidth + 1 }; });
    await ouvrir(c1); let e = await etat(); await capture('creer');
    ok('3. TVA attendue = lignes × taux du fichier (' + attendue + ' F)', chiffres((/produits du bon : ([\d\s\u00a0\u202f]+)/.exec(e.info) || [])[1]) === attendue, e.info);
    ok('3. Ligne hors commande dite ; total = TVA de la facture', chiffres((/1 ligne du fichier hors commande : TVA ([\d\s\u00a0\u202f]+)/.exec(e.info) || [])[1]) === absente, absente + ' ' + e.info);
    ok('3. Deux fiches annoncées, avec l\'ancien et le nouveau taux', /2 fiches prendront/.test(e.info) && /0 % → 18 %/.test(e.fiches) && /18 % → 0 %/.test(e.fiches), e.fiches);
    ok('3. 1280 × 600 : bouton visible, rien de coupé ni recouvert', e.visible && e.sansRecouvrement && !e.coupe, JSON.stringify(e));
    await p.locator('#fenetreCreerBl .x-btn').filter({ hasText: 'Annuler' }).click(); await p.waitForTimeout(500);
    ok('3. Ouvrir puis annuler n\'écrit rien', tous() === avant && BILAN() === bilan0);
    const taper = async (id, v) => { await p.locator('#' + id + '-inputEl').click(); await p.locator('#' + id + '-inputEl').fill(''); await p.keyboard.type(String(v), { delay: 10 }); };
    const creer = async (id) => { await ouvrir(id); await taper('dt_DATE_LIVRAISON', jour); await p.keyboard.press('Tab'); await taper('int_MHT', ht); await p.waitForTimeout(900);
      await p.locator('#fenetreCreerBl [data-tva-utiliser]').click(); await p.waitForTimeout(400);
      const rep = p.waitForResponse((r) => r.url().includes('/commande/creerbl'), { timeout: 60000 }); await p.locator('#fenetreCreerBl .x-btn').filter({ hasText: 'Enregistrer' }).click(); return (await rep).json(); };
    /* 4. creation */
    const r1 = await creer(c1); await p.waitForTimeout(700); const toast = await p.evaluate(() => document.body.innerText); await capture('cree');
    const bl = q(`SELECT CONCAT_WS('|', lg_BON_LIVRAISON_ID, int_MHT, int_TVA, str_REF_LIVRAISON) FROM t_bon_livraison WHERE lg_ORDER_ID = '${c1}'`).split('|');
    ok('4. Bon créé sans question, à la TVA du fichier', r1.success === true && +bl[1] === ht && +bl[2] === attendue, JSON.stringify([r1, bl]));
    ok('4. Fiches A et B, et le détail de A, au taux du fichier ; C, D et F intactes', tous() === '18,0,18,18,18,18', avant + ' → ' + tous());
    ok('4. Le message dit quelles fiches ont changé', /TVA mise à jour sur 2 fiches/.test(toast));
    const ta = traces(A.id), tb = traces(B.id);
    ok('4. Une trace par fiche, au nom de l\'opérateur, avec le BL et les taux', ta.startsWith('1|') && tb.startsWith('1|') && ta.endsWith(' 1') && ta.includes(bl[3]) && /0 %/.test(ta) && /18 %/.test(ta) && traces(DETAIL).startsWith('1|') && [C, D, F].every((x) => traces(x.id).startsWith('0')), ta);
    const h = await p.evaluate(async (u) => (await fetch(u)).text(), `../api/v1/fichearticle/historique/${A.id}?dtStart=${DEBUT.slice(0, 10)}&dtEnd=${DEBUT.slice(0, 10)}`);
    ok('4. Historique de la fiche : la correction y est lue', /TVA/.test(h) && h.includes(bl[3]), h.slice(0, 250));
    const att = await p.evaluate(async (u) => (await fetch(u)).json(), `../api/v1/commande/bons/${bl[0]}/tva-attendue`);
    ok('4. Rapprochement : l\'état de contrôle attend la même TVA', Number(att.tvaAttendue) === attendue, JSON.stringify(att));
    ok('5. Bilan : stock, prix et mouvements intacts', BILAN() === bilan0);

    /* 5. second BL ; la boite A et son detail remis a 0 %, le fichier donne 18 % a la boite et 0 % au detail */
    for (const id of [A.id, DETAIL]) { q(`UPDATE t_famille SET lg_CODE_TVA_ID = '${A.code}' WHERE lg_FAMILLE_ID = '${id}'`); }
    await ouvrir(c2); e = await etat();
    ok('5. Second BL : seules les fiches encore différentes (A et D) sont annoncées', /2 fiches prendront/.test(e.info) && !/hors commande/.test(e.info) && chiffres((/produits du bon : ([\d\s\u00a0\u202f]+)/.exec(e.info) || [])[1]) === jeu(false), e.info);
    await p.locator('#fenetreCreerBl .x-btn').filter({ hasText: 'Annuler' }).click();
    /* 6. creation en lot, par le service de l'ecran « Créer les bons de livraison des commandes importées » */
    const lot = await p.evaluate(async ([id, d]) => { const r = await fetch('../api/v1/commande/import-bl/bl-creation', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ bls: [{ orderId: id, date: d }] }) }); return { http: r.status, texte: await r.text() }; }, [c2, DEBUT.slice(0, 10)]);
    ok('6. Création en lot : fiches A et D au taux du fichier, et le résultat le dit', lot.http === 200 && taux(D.id) === '0' && taux(A.id) === '18' && /TVA de 2 fiches mise au taux du fichier/.test(lot.texte || ''), JSON.stringify(lot));
    ok('6. Le détail cité dans le fichier garde son propre taux', taux(DETAIL) === '0', taux(DETAIL));
    ok('6. Bon créé en lot à la TVA du fichier', q(`SELECT int_TVA FROM t_bon_livraison WHERE lg_ORDER_ID = '${c2}'`) === String(jeu(false)), q(`SELECT CONCAT_WS('|', int_MHT, int_TVA) FROM t_bon_livraison WHERE lg_ORDER_ID = '${c2}'`) + ' / ' + jeu(false));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) { ok('Parcours sans exception', false, String(x.stack).slice(0, 500)); } finally { if (b) { await b.close().catch(() => {}); } retirer(); }
  ok('Fiches et données remises comme avant', tous() === avant && BILAN() === bilan0 && (!crees.length || q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (${crees.map((x) => `'${x}'`).join(',')})`) === '0'), tous());
  const ko = res.filter((x) => !x).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0);
})();
