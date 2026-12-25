/* LIVRE NON FACTURE (25/12) : REGLES, RAPPROCHEMENT ET BILAN.
 *
 * Parcours reel, compte e2e-sa. Un BL date du mois precedent, 3 produits (10, 6 et 4 boites) :
 *  1. detail du BL : « NON FACT. » saisi dans la grille (4 puis 3 puis 4, et 6) ; 11 sur 10 refuse a l'ecran et au serveur ;
 *     HT, TVA et TTC suivent, jamais deux fois ; aucune fenetre ; ergonomie a 3 tailles ;
 *  2. entree en stock : toutes les boites entrent, la transaction d'achat ne porte que le facture ;
 *  3. menu « Livré non facturé » : lignes, restes et valeur = base ;
 *  4. facture recue ce mois-ci, prix different : comptee au mois de la facture, le mois du BL ne bouge pas (recap TVA,
 *     etat annuel) ; prix de la fiche et prix moyen corriges, ventes et stock intacts ; meme numero refuse ;
 *  5. reprise : limitee au stock (message clair), retour a valeur nulle, un mouvement, jamais d'avoir ;
 *  6. BL complet non annulable tant qu'une operation tient ; facture puis reprise annulees : tout revient ; BL annule.
 *
 *   node achats/test-livre-non-facture-2512.js */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r\n/g, '\n').trim();
const SUF = String(Date.now()).slice(-5), MARQUE = 'ZZE2E' + SUF, CMD = MARQUE + '-N', REF = MARQUE + 'N', FAC = MARQUE + 'F';
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const CAND = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND f.int_PRICE > 500 AND f.int_PAF BETWEEN 200 AND f.int_PRICE - 200 AND s.int_NUMBER_AVAILABLE BETWEEN 1 AND 500"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND (f.int_T IS NULL OR f.int_T = '') AND f.dbl_PRIX_MOYEN_PONDERE > 0"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1";
const G = q('SELECT f.lg_GROSSISTE_ID' + CAND + ' AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY 1 HAVING SUM(t.int_VALUE > 0) >= 1 ORDER BY COUNT(*) DESC LIMIT 1');
const REGLAGE0 = q(`SELECT bool_FRAIS_EXPEDITION FROM t_grossiste WHERE lg_GROSSISTE_ID = '${G}'`);
/* premier produit taxe, les deux autres non : la TVA retiree suit le taux de chaque ligne */
const champs = 'f.lg_FAMILLE_ID, f.int_PAF, f.int_PRICE, t.int_VALUE, f.int_CIP';
const PR = [q(`SELECT ${champs}${CAND} AND f.lg_GROSSISTE_ID = '${G}' AND t.int_VALUE > 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1`),
  ...q(`SELECT ${champs}${CAND} AND f.lg_GROSSISTE_ID = '${G}' AND t.int_VALUE = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 2 OFFSET 7`).split('\n')].filter(Boolean).map((l) => l.split('\t'));
const LISTE = PR.map((x) => `'${x[0]}'`).join(',') || "''";
const QTE = [10, 6, 4], NF = [4, 6, 0], P = PR.map((x) => Number(x[1])), TAUX = PR.map((x) => Number(x[3]));
const HT0 = QTE.reduce((s, n, i) => s + n * P[i], 0), TVA0 = Math.round(QTE.reduce((s, n, i) => s + n * P[i] * TAUX[i], 0) / 100);
const RET_HT = NF.reduce((s, n, i) => s + n * P[i], 0), RET_TVA = NF.reduce((s, n, i) => s + Math.round(n * P[i] * TAUX[i] / 100), 0);
const HT1 = HT0 - RET_HT, TVA1 = TVA0 - RET_TVA;
const [DBL, MBL, ABL, DFA, MFA, AFA] = q("SELECT DATE_FORMAT(LAST_DAY(CURDATE() - INTERVAL 1 MONTH), '%Y-%m-%d'), MONTH(CURDATE() - INTERVAL 1 MONTH), YEAR(CURDATE() - INTERVAL 1 MONTH), CURDATE(), MONTH(CURDATE()), YEAR(CURDATE())").split('\t');
const fr = (iso) => iso.split('-').reverse().join('/');
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];
const STOCK = () => q(`SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY FIELD(lg_FAMILLE_ID, ${LISTE})) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE}) AND lg_EMPLACEMENT_ID = '1'`).split(',').map(Number);
const MVTS = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(typeMvt, ':', n) ORDER BY 1), '') FROM (SELECT typeMvt, COUNT(*) n FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${LISTE}) AND createdAt >= '${DEBUT}' GROUP BY 1) x`);
const FICHE = (i) => q(`SELECT CONCAT_WS('|', int_PAF, ROUND(dbl_PRIX_MOYEN_PONDERE, 2)) FROM t_famille WHERE lg_FAMILLE_ID = '${PR[i][0]}'`);
const LIGNE = (i) => Number(q(`SELECT int_PAF FROM t_bon_livraison_detail d JOIN t_bon_livraison b USING (lg_BON_LIVRAISON_ID) WHERE b.str_REF_LIVRAISON = '${REF}' AND d.lg_FAMILLE_ID = '${PR[i][0]}'`));
const bl = (ref) => { const l = q(`SELECT lg_BON_LIVRAISON_ID, int_MHT, int_TVA, int_HTTC, str_STATUT, DATE(dt_DATE_LIVRAISON), IFNULL(int_MONTANT_RESTANT, 'null') FROM t_bon_livraison WHERE str_REF_LIVRAISON = '${ref}' ORDER BY dt_CREATED DESC LIMIT 1`).split('\t');
  return { id: l[0], ht: Number(l[1]), tva: Number(l[2]), ttc: Number(l[3]), statut: l[4], date: l[5], reste: l[6] }; };
const reste = (i) => Number(q(`SELECT IFNULL(SUM(n.quantite_entree - IFNULL((SELECT SUM(o.quantite) FROM t_bl_non_facture_operation o WHERE o.ligne_id = n.id AND o.annule_le IS NULL), 0)), 0) FROM t_bl_non_facture n JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_DETAIL = n.detail_id WHERE d.lg_FAMILLE_ID = '${PR[i][0]}' AND n.bl_id = '${bl(REF).id}'`));

function creer() {
  SAUVE.forEach((t) => q(`DROP TABLE IF EXISTS zze2e_lnf_${t}; CREATE TABLE zze2e_lnf_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID IN (${LISTE})`));
  q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = 0 WHERE lg_GROSSISTE_ID = '${G}'`);
  q("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
    + ` SELECT '${CMD}', '${CMD}', 3, '${G}', lg_USER_ID, 'is_Process', NOW(), NOW(), ${HT0}, 0, 0 FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN_SUPPORT}'`);
  PR.forEach(([f, paf, prix], i) => q("INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)"
    + ` VALUES ('${CMD}-${i}', '${CMD}', '${f}', '${G}', ${QTE[i]}, ${QTE[i] * paf}, ${paf}, ${prix}, ${paf}, ${prix}, 'is_Process', NOW(), NOW())`));
}
function retirer() {
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_BON_LIVRAISON_ID, "'")), "''") FROM t_bon_livraison WHERE lg_ORDER_ID = '${CMD}'`);
  const ret = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_RETOUR_FRS_ID, "'")), "''") FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID IN (${ids})`);
  const lot = (t) => q(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`) === '1';
  for (const o of [...(lot('t_bl_non_facture') ? [`DELETE o FROM t_bl_non_facture_operation o JOIN t_bl_non_facture n ON n.id = o.ligne_id WHERE n.bl_id IN (${ids})`, `DELETE FROM t_bl_non_facture WHERE bl_id IN (${ids})`] : []),
    `DELETE FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${LISTE}) AND createdAt >= '${DEBUT}'`, `DELETE FROM MvtTransaction WHERE pkey IN (${ids})`,
    `DELETE FROM t_annulation_stock WHERE operation_id IN (${ret})`,
    `DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${ret})`,
    `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${ret})`, `DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${ret})`,
    `DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON LIKE '${MARQUE}%'`,
    `DELETE FROM t_warehouse WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`, `DELETE FROM t_lot WHERE str_REF_LIVRAISON LIKE '${MARQUE}%'`,
    `DELETE FROM notification WHERE entity_ref IN (${ids}) OR entity_ref IN (${ret}) OR entity_ref = '${CMD}'`,
    `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND (str_DESCRIPTION LIKE '%${MARQUE}%' OR str_DETAIL LIKE '%${MARQUE}%' OR str_TYPE_LOG IN (${ids}) OR str_TYPE_LOG IN (${ret}))`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${ids})`, `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${ids})`,
    `DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${CMD}'`, `DELETE FROM t_order WHERE lg_ORDER_ID = '${CMD}'`,
    `DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${DEBUT}'`]) {
    try { q(o); } catch (e) { console.log('nettoyage : ' + String(e.stderr || e.message).trim()); }
  }
  SAUVE.forEach((t) => {
    if (!lot('zze2e_lnf_' + t)) { return; }
    const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
    q(`INSERT INTO ${t} SELECT * FROM zze2e_lnf_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE zze2e_lnf_${t}`);
  });
  q(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${LISTE}) AND dt_CREATED >= '${DEBUT}'`);
  if (REGLAGE0) { q(`UPDATE t_grossiste SET bool_FRAIS_EXPEDITION = ${REGLAGE0} WHERE lg_GROSSISTE_ID = '${G}'`); }
}

(async () => {
  ok('Précondition : 3 produits d\'un grossiste, dont un taxé', PR.length === 3 && TAUX[0] > 0, G + ' ' + JSON.stringify(PR));
  if (PR.length !== 3) { process.exit(1); }
  const STOCK0 = STOCK();
  let b;
  const err = [];
  try {
    creer();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await vues.connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await p.waitForTimeout(1200);
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }
    const boite = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length > 0);
    const api = (m, u, c) => p.evaluate(async ([m2, u2, c2]) => (await fetch('../api/v1/' + u2, { method: m2, headers: { 'Content-Type': 'application/json' }, body: c2 ? JSON.stringify(c2) : undefined })).json().catch(() => ({})), [m, u, c]);
    /* TVA deductible et achats du mois, lus par les routes des ecrans */
    const mois = async (an, m) => {
      const r = await api('GET', '../v3/tvas/recap-annuel?annee=' + an), l = (r.lignes || []).find((x) => Number(x.mois) === Number(m)) || {};
      const d = an + '-' + String(m).padStart(2, '0'), fin = q(`SELECT LAST_DAY('${d}-01')`);
      const a = await api('GET', `etat-control-bon/list-annuelle?groupBy=GROSSISTE&grossisteId=${G}&dtStart=${d}-01&dtEnd=${fin}`);
      const v = await api('GET', `etat-control-bon/list?lignes=0&start=0&limit=500&dateType=livraison&grossisteId=${G}&dtStart=${d}-01&dtEnd=${fin}`);
      const s = (j, k) => (j.data || []).reduce((t, x) => t + Number(x[k] || 0), 0);
      return { tva: Number(l.deductible), annuel: [s(a, 'montantHtaxe'), s(a, 'montantTaxe')], controle: v, brut: a };
    };
    const ecart = (x, y) => [x.tva - y.tva, x.annuel[0] - y.annuel[0], x.annuel[1] - y.annuel[1]].join();
    const bl0 = await mois(ABL, MBL), fa0 = await mois(AFA, MFA);
    ok('Référence : récap TVA et état annuel lisibles', Number.isFinite(bl0.tva) && Number.isFinite(fa0.tva) && Number.isFinite(bl0.annuel[0]), JSON.stringify([bl0.tva, bl0.annuel, fa0.tva, fa0.annuel, (bl0.brut.data || [])[0]]));
    const cb = await api('POST', 'commande/creerbl', { refParent: CMD, ref: REF, dtStart: DBL, value: HT0, valueTwo: TVA0 });
    ok('BL créé, daté du mois précédent', cb.success === true && bl(REF).date === DBL, JSON.stringify([cb, bl(REF)]));

    /* ---------- 1. saisie sur le BL ---------- */
    const ouvrirDetail = async () => {
      await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', await p.evaluate(() => Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'bonlivraisonmanager', true).get('text')));
      const id = bl(REF).id;
      await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', x) >= 0; }, id, { timeout: 120000 });
      await p.waitForTimeout(400);
      const l = await p.evaluate((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], r = g.getStore().getAt(g.getStore().findExact('lg_BON_LIVRAISON_ID', x)), n = g.getView().getNode(r); n.scrollIntoView();
        n.querySelector('img.x-action-col-0').setAttribute('data-e2e', 'detail-bl'); return [Number(r.get('int_MHT')), Number(r.get('PRIX_ACHAT_TOTAL'))]; }, id);
      await p.click('[data-e2e=detail-bl]');
      await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true) && document.getElementById('ig_mht').textContent.trim() !== '' && Ext.getCmp('gridpanelID').getStore().getCount() === 3, null, { timeout: 60000 });
      await p.waitForTimeout(1000);
      return l;
    };
    const cellule = (g, champ, val, cible) => p.evaluate(([g2, c, v, t]) => { const gr = Ext.ComponentQuery.query(g2)[0], st = gr.getStore(), i = st.findExact(c, v), col = gr.query('gridcolumn[dataIndex=' + t + ']')[0];
      if (i < 0) { return null; } const td = gr.getView().getNode(i).querySelector('.x-grid-cell-' + col.getId()); td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = td.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, visible: r.width > 20 && r.right <= innerWidth && r.bottom <= innerHeight && !!x && td.contains(x), texte: td.innerText.trim() }; }, [g, champ, val, cible]);
    const saisir = async (g, champ, val, cible, v) => {
      const c = await cellule(g, champ, val, cible);
      await p.mouse.click(c.x, c.y); await p.waitForTimeout(350);
      await p.keyboard.press('Control+a'); await p.keyboard.type(String(v), { delay: 15 }); await p.keyboard.press('Enter'); await p.waitForTimeout(350);
    };
    const saisirNF = async (i, v) => {
      const r = p.waitForResponse((x) => x.url().includes('livre-non-facture/lignes-bl'), { timeout: 15000 }).catch(() => null);
      await saisir('#gridpanelID', 'lg_FAMILLE_ID', PR[i][0], 'nonFacturee', v);
      const o = await r; const j = o ? await o.json() : null; await p.waitForTimeout(300); return j;
    };
    const entete = () => p.evaluate(() => ['ig_mht', 'ig_tva', 'ig_ttc'].map((i) => Number(document.getElementById(i).textContent.replace(/\D/g, ''))));
    for (const [l, h] of [[1920, 1080], [1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(500);
      await ouvrirDetail();
      const c = await cellule('#gridpanelID', 'lg_FAMILLE_ID', PR[0][0], 'nonFacturee');
      ok(`1. Ergonomie ${l}x${h} : colonne « NON FACT. » visible et non recouverte`, c && c.visible, JSON.stringify(c));
    }
    const ec = [];
    for (const [i, v, ht, tva] of [[0, 4, 4, 0], [0, 3, 3, 0], [0, 0, 0, 0], [0, 4, 4, 0]]) {
      const o = await saisirNF(i, v), x = bl(REF), e = await entete();
      const attendu = [HT0 - ht * P[0], TVA0 - Math.round(ht * P[0] * TAUX[0] / 100)];
      if (!o || !o.success || x.ht !== attendu[0] || x.tva !== attendu[1] || x.ttc !== x.ht + x.tva || e.join() !== [x.ht, x.tva, x.ttc].join() || await boite()) { ec.push(JSON.stringify([v, o, x, e, attendu])); }
    }
    ok('1. 4, 3, 0 puis 4 boîtes : HT, TVA et TTC justes à chaque fois, écran = base, aucune fenêtre', ec.length === 0, ec.join(' | '));
    const avant = bl(REF);
    await saisir('#gridpanelID', 'lg_FAMILLE_ID', PR[0][0], 'nonFacturee', 11);
    const msg = await p.evaluate(() => Ext.getCmp('infoNonFacture').getEl().dom.innerText);
    await p.keyboard.press('Escape'); await p.waitForTimeout(200);
    const detId = q(`SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${avant.id}' AND lg_FAMILLE_ID = '${PR[0][0]}'`);
    const s1 = await api('PUT', 'livre-non-facture/lignes-bl/' + detId, { quantite: 11 }), s2 = await api('PUT', 'livre-non-facture/lignes-bl/' + detId, { quantite: -1 }), s3 = await api('PUT', 'livre-non-facture/lignes-bl/' + detId, {});
    ok('1. 11 sur 10, négatif, absent : refusés, rien ne change', /entre 0 et 10/.test(msg) && !s1.success && !s2.success && !s3.success && JSON.stringify(bl(REF)) === JSON.stringify(avant), JSON.stringify([msg, s1, s2, s3]));
    await saisirNF(1, 6);
    const x1 = bl(REF);
    ok('1. BL : boîtes non facturées exclues du montant', x1.ht === HT1 && x1.tva === TVA1 && x1.ttc === HT1 + TVA1, JSON.stringify([x1, HT1, TVA1]));
    /* reponse perdue : le serveur ecrit 3, l'ecran ne le sait pas ; l'ajout d'un lot rend le bouton, l'entree reste refusee */
    await p.route('**/livre-non-facture/lignes-bl/**', async (r) => { await r.fetch(); await r.abort(); });
    await saisir('#gridpanelID', 'lg_FAMILLE_ID', PR[0][0], 'nonFacturee', 3); await p.waitForTimeout(1500);
    const perdu = await p.evaluate(() => [Ext.getCmp('btn_enterstock').isDisabled(), Ext.getCmp('infoNonFacture').getEl().dom.innerText]);
    await p.unroute('**/livre-non-facture/lignes-bl/**');
    await p.evaluate(() => Ext.getCmp('btn_enterstock').enable()); await p.locator('#btn_enterstock').click(); await p.waitForTimeout(1500);
    const bloque = [await boite(), await p.evaluate(() => Ext.getCmp('infoNonFacture').getEl().dom.innerText)];
    ok('1. Réponse perdue : bouton grisé, puis entrée refusée même si le bouton revient', perdu[0] === true && /ne répond pas/.test(perdu[1]) && !bloque[0] && /Rouvrez ce bon/.test(bloque[1]), JSON.stringify([perdu, bloque]));
    await ouvrirDetail();
    const r3 = (await cellule('#gridpanelID', 'lg_FAMILLE_ID', PR[0][0], 'nonFacturee')).texte; await saisirNF(0, 4);
    ok('1. Bon rouvert : la quantité écrite par le serveur est relue et se corrige', r3 === '3' && bl(REF).ht === HT1, r3);
    const li = await ouvrirDetail();
    const relu = [await cellule('#gridpanelID', 'lg_FAMILLE_ID', PR[0][0], 'nonFacturee'), await cellule('#gridpanelID', 'lg_FAMILLE_ID', PR[1][0], 'nonFacturee'), await cellule('#gridpanelID', 'lg_FAMILLE_ID', PR[2][0], 'nonFacturee')].map((c) => c.texte);
    ok('1. Rouvert : quantités relues ; liste des BL : HT = somme des lignes facturées', relu.join() === '4,6,' && li.join() === [HT1, HT1].join(), JSON.stringify([relu, li]));
    ok('1. Bilan : aucun stock ni mouvement avant l\'entrée', STOCK().join() === STOCK0.join() && MVTS() === '');

    /* ---------- 2. entree en stock ---------- */
    await p.locator('#btn_enterstock').click();
    if (!await vues.attendreMessage(p, 'UNITÉS GRATUITES', 15000)) { throw new Error('question des UG absente'); }
    await vues.repondre(p, 'yes');
    if (!await vues.attendreMessage(p, "Confirmer l'entrée en stock", 15000)) { throw new Error('confirmation absente'); }
    const re = p.waitForResponse((r) => r.url().includes('commande/validerbl'), { timeout: 120000 });
    await vues.repondre(p, 'yes');
    const oe = await (await re).json();
    for (const m of ['réapprovisionnements', 'étiquettes']) { if (await vues.attendreMessage(p, m, 15000)) { await vues.repondre(p, 'no'); await p.waitForTimeout(500); } }
    const trans = (id) => q(`SELECT CONCAT_WS('|', COUNT(*), MAX(montant), MAX(montantNet), MAX(montantTva)) FROM MvtTransaction WHERE pkey = '${id}'`);
    ok('2. Entrée : toutes les boîtes en stock, un mouvement par ligne, achat au montant facturé', oe.success === true && STOCK().join() === STOCK0.map((s, i) => s + QTE[i]).join() && Number(MVTS().split(':')[1]) === 3 && !MVTS().includes(',')
      && trans(x1.id) === ['1', HT1 + TVA1, HT1, TVA1].join('|'), JSON.stringify([oe.success, oe.msg, STOCK0, STOCK(), MVTS(), trans(x1.id)]));
    ok('2. Restes à régulariser = 4, 6, 0', [0, 1, 2].map(reste).join() === '4,6,0');
    const bl1 = await mois(ABL, MBL);
    ok('2. Mois du BL : récap TVA et état annuel augmentés du seul facturé', ecart(bl1, bl0) === [TVA1, HT1, TVA1].join(), ecart(bl1, bl0) + ' attendu ' + [TVA1, HT1, TVA1].join());
    const ap = await api('PUT', 'livre-non-facture/lignes-bl/' + detId, { quantite: 1 });
    ok('2. BL entré : la déclaration ne change plus', ap.success === false && reste(0) === 4, JSON.stringify(ap));
    const edit = (ht) => api('POST', 'etat-control-bon/edit', { bonId: x1.id, dateLivraison: DBL, montantHt: ht, tva: TVA1, referenceBon: REF, grossisteId: G });
    const e1 = await edit(HT0), e2 = await edit(HT1);
    ok('2. Modification du BL : montant sans les boîtes non facturées admis, montant plein refusé', e1.status === 0 && e2.status === 1 && bl(REF).ht === HT1, JSON.stringify([e1, e2]));

    /* ---------- 3. menu ---------- */
    const G1 = 'livrenonfacture #lnfGrille', G2 = 'livrenonfacture #lnfFaits';
    const attendre = (g) => p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x)[0]; return c && c.isVisible(true) && !c.getStore().isLoading(); }, g, { timeout: 60000 }).then(() => p.waitForTimeout(500));
    const chercher = async () => { await vues.cliquer(p, 'livrenonfacture #lnfRecherche'); await p.keyboard.press('Control+a'); await p.keyboard.type(REF, { delay: 10 }); await p.keyboard.press('Enter'); await p.waitForTimeout(500); };
    for (const [l, h] of [[1920, 1080], [1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: l, height: h }); await p.waitForTimeout(400);
      await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', await p.evaluate(() => Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'livrenonfacture', true).get('text')));
      await attendre(G1); await chercher(); await attendre(G1);
      const ko = await p.evaluate(() => ['#lnfFacture', '#lnfDate', '#lnfTva', '#lnfFacturer', '#lnfReprendre', '#lnfRecherche', '#lnfChercher', '#lnfRetour'].filter((i) => { const c = Ext.ComponentQuery.query('livrenonfacture ' + i)[0], r = (c.inputEl || c.getEl()).dom.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !(r.width > 0 || i === '#lnfRetour') || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || (i !== '#lnfRetour' && !(x && c.getEl().dom.contains(x))); }));
      const c = await cellule(G1, 'cip', PR[0][4], 'prixFacture');
      ok(`3. Ergonomie ${l}x${h} : barres et cellules de saisie atteignables`, ko.length === 0 && c && c.visible, ko.join() + ' ' + JSON.stringify(c));
      if (process.env.E2E_CAPTURES) { await p.screenshot({ path: `${process.env.E2E_CAPTURES}/livre-non-facture-${l}.png` }); }
    }
    const lignes = () => p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => [r.get('cip'), r.get('quantite'), r.get('reste'), r.get('stock'), r.get('prixPrevu')].join('|')).sort(), G1);
    const attendu = (l) => l.map(([i, r]) => [PR[i][4], NF[i], r, STOCK()[i], P[i]].join('|')).sort().join();
    ok('3. Liste : deux lignes, livré, reste, stock et prix = base', (await lignes()).join() === attendu([[0, 4], [1, 6]]), (await lignes()).join(' ; '));
    const resume = await p.evaluate(() => Ext.ComponentQuery.query('livrenonfacture #lnfResume')[0].getEl().dom.innerText.split(',').map((x) => Number(x.replace(/\D/g, ''))));
    ok('3. Total : 10 boîtes, valeur au prix prévu', resume.join() === [10, RET_HT].join(), resume.join());

    /* ---------- 4. facture recue ce mois-ci, autre prix ---------- */
    const NP = P[0] + 50, FQ = [3, 4], FHT = FQ[0] * NP + FQ[1] * P[1], FTVA = Math.round(FQ[0] * NP * TAUX[0] / 100);
    const f0 = [FICHE(0), FICHE(1)], s0 = STOCK();
    await saisir(G1, 'cip', PR[0][4], 'aTraiter', 3); await saisir(G1, 'cip', PR[0][4], 'prixFacture', NP); await saisir(G1, 'cip', PR[1][4], 'aTraiter', 4);
    const pied = await p.evaluate(() => ({ lignes: Ext.ComponentQuery.query('livrenonfacture #lnfGrille')[0].getStore().getRange().map((r) => [r.get('cip'), r.get('aTraiter'), r.get('prixFacture')]), n: Ext.ComponentQuery.query('livrenonfacture #lnfGrille')[0].getSelectionModel().getCount(), ht: Number(Ext.ComponentQuery.query('livrenonfacture #lnfHt')[0].getEl().dom.innerText.replace(/\D/g, '')), tva: Number(Ext.ComponentQuery.query('livrenonfacture #lnfTva')[0].getValue()) }));
    ok('4. Lignes modifiées cochées d\'office, HT et TVA calculés', pied.n === 2 && pied.ht === FHT && pied.tva === FTVA, JSON.stringify([pied, FHT, FTVA]));
    const deuxClics = async (bouton, route) => {
      await vues.cliquer(p, 'livrenonfacture ' + bouton); await p.waitForTimeout(700);
      const r = p.waitForResponse((x) => x.url().includes('livre-non-facture/' + route) && x.request().method() === 'POST', { timeout: 30000 }).catch(() => null);
      await vues.cliquer(p, 'livrenonfacture ' + bouton);
      const o = await r; const j = o ? await o.json() : {}; await p.waitForTimeout(900); return j;
    };
    await vues.cliquer(p, 'livrenonfacture #lnfFacturer'); await p.waitForTimeout(300);
    ok('4. Sans numéro : message dans l\'écran, aucune fenêtre', /numéro de la facture/.test(await p.evaluate(() => Ext.ComponentQuery.query('livrenonfacture #lnfRetour')[0].getEl().dom.innerText)) && !(await boite()));
    await vues.cliquer(p, 'livrenonfacture #lnfFacture'); await p.keyboard.type(FAC, { delay: 10 });
    const of = await deuxClics('#lnfFacturer', 'factures');
    const xf = bl(FAC);
    ok('4. Facture : pièce close à sa date, HT, TVA, TTC et transaction d\'achat', of.success === true && xf.statut === 'is_Closed' && xf.date === DFA && xf.ht === FHT && xf.tva === FTVA && xf.ttc === FHT + FTVA && trans(xf.id) === ['1', FHT + FTVA, FHT, FTVA].join('|'), JSON.stringify([of, xf, trans(xf.id)]));
    ok('4. Restes 1 et 2 ; BL d\'origine, stock et mouvements inchangés', reste(0) === 1 && reste(1) === 2 && bl(REF).ht === HT1 && STOCK().join() === s0.join() && !MVTS().includes(','), JSON.stringify([reste(0), reste(1), MVTS()]));
    const [paf0, pmp0] = f0[0].split('|').map(Number), [paf1, pmp1] = FICHE(0).split('|').map(Number), pmpAtt = Math.round(pmp0 + Math.min(3, s0[0]) * 50 / s0[0]);
    ok('4. Prix différent : fiche au prix facturé, prix moyen corrigé des 3 boîtes ; ligne mixte du BL gardée ; prix égal : rien', paf1 === (paf0 === P[0] ? NP : paf0) && Math.abs(pmp1 - pmpAtt) < 0.02 && LIGNE(0) === P[0] && FICHE(1) === f0[1], JSON.stringify([f0, FICHE(0), pmpAtt, LIGNE(0)]));
    const bl2 = await mois(ABL, MBL), fa1 = await mois(AFA, MFA);
    ok('4. Facture comptée au mois de la facture ; le mois du BL ne bouge pas', ecart(fa1, fa0) === [FTVA, FHT, FTVA].join() && ecart(bl2, bl1) === '0,0,0', ecart(fa1, fa0) + ' attendu ' + [FTVA, FHT, FTVA].join() + ' ; mois du BL ' + ecart(bl2, bl1));
    const lc = (fa1.controle.data || []).filter((x) => JSON.stringify(x).includes(FAC));
    ok('4. Contrôle des achats : la facture est dans la liste du mois', lc.length === 1, JSON.stringify(lc).slice(0, 500));
    const ligId = q(`SELECT n.id FROM t_bl_non_facture n WHERE n.detail_id = '${detId}'`);
    const fac = (c) => api('POST', 'livre-non-facture/factures', { reference: MARQUE + 'X', date: DFA, tva: 0, lignes: [{ id: ligId, reste: 1, quantite: 1, prix: P[0] }], ...c });
    const demain = q('SELECT CURDATE() + INTERVAL 1 DAY'), tot = q(`SELECT '${DBL}' - INTERVAL 1 DAY`);
    const refus = [await fac({ reference: FAC }), await fac({ reference: FAC.toLowerCase() }), await fac({ reference: REF }), await fac({ reference: '' }), await fac({ date: demain }), await fac({ date: tot }), await fac({ tva: -1 }), await fac({ lignes: [] }),
      await fac({ lignes: [{ id: ligId, reste: 1, quantite: 2, prix: 5 }] }), await fac({ lignes: [{ id: ligId, reste: 1, quantite: 1, prix: 0 }] }), await fac({ lignes: [{ id: ligId, reste: 1, quantite: 1, prix: 5 }, { id: ligId, reste: 1, quantite: 1, prix: 5 }] }), await fac({ lignes: [{ id: ligId, reste: 4, quantite: 1, prix: 5 }] })];
    ok('4. Refusés sans rien écrire : numéro pris (BL ou facture), vide, date future ou avant le BL, TVA négative, trop de boîtes, prix nul, ligne en double, liste périmée', refus.every((r) => r.success === false && r.msg) && reste(0) === 1 && !bl(MARQUE + 'X').id, JSON.stringify(refus.map((r) => r.msg || r)));
    const ef = await api('POST', 'etat-control-bon/edit', { bonId: xf.id, dateLivraison: DFA, montantHt: FHT, tva: 1, referenceBon: FAC, grossisteId: G });
    const af = await api('PUT', 'retourfournisseur/full-bl/' + xf.id, {});
    ok('4. La facture ne se modifie ni ne s\'annule par les écrans du BL', ef.status === 0 && af.success === false && bl(FAC).tva === FTVA && bl(FAC).statut === 'is_Closed', JSON.stringify([ef, af]));

    /* ---------- 5. reprise, produit 1 presque tout vendu ---------- */
    q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 1, int_NUMBER = 1 WHERE lg_FAMILLE_ID = '${PR[1][0]}' AND lg_EMPLACEMENT_ID = '1'`);
    await chercher(); await attendre(G1);
    const cocher = async (i) => { const c = await p.evaluate(([g, cip]) => { const gr = Ext.ComponentQuery.query(g)[0], n = gr.getView().getNode(gr.getStore().findExact('cip', cip)).querySelector('.x-grid-row-checker'), r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [G1, PR[i][4]]); await p.mouse.click(c[0], c[1]); await p.waitForTimeout(300); };
    await cocher(1);
    const r1 = await deuxClics('#lnfReprendre', 'reprises');
    const m1 = await p.evaluate(() => Ext.ComponentQuery.query('livrenonfacture #lnfRetour')[0].getEl().dom.innerText);
    ok('5. Reprendre 2 boîtes quand il en reste 1 en stock : refusé, message clair, rien ne sort', r1.success === false && m1.includes(r1.msg) && STOCK()[1] === 1 && reste(1) === 2, m1);
    await saisir(G1, 'cip', PR[1][4], 'aTraiter', 1);
    const r2 = await deuxClics('#lnfReprendre', 'reprises');
    const ret = q(`SELECT CONCAT_WS('|', r.lg_RETOUR_FRS_ID, r.str_STATUT, r.dl_AMOUNT, SUM(d.int_NUMBER_RETURN), SUM(d.int_NUMBER_RETURN * d.int_PAF), d.lg_MOTIF_RETOUR) FROM t_retour_fournisseur r JOIN t_retour_fournisseur_detail d USING (lg_RETOUR_FRS_ID) WHERE r.lg_BON_LIVRAISON_ID = '${x1.id}' GROUP BY r.lg_RETOUR_FRS_ID`).split('|');
    ok('5. Reprise d\'une boîte : stock 0, un mouvement, retour validé à valeur nulle, motif « livré non facturé », reste 1', r2.success === true && STOCK()[1] === 0 && reste(1) === 1 && ret[1] === 'enable' && ret.slice(2).join('|') === '0|1|0|05' && MVTS().split(',').length === 2, JSON.stringify([r2, ret, MVTS()]));
    const rejeu = await api('POST', 'livre-non-facture/reprises', { lignes: [{ id: q(`SELECT id FROM t_bl_non_facture WHERE bl_id = '${x1.id}' AND detail_id <> '${detId}'`), reste: 2, quantite: 1 }] });
    ok('5. Même demande renvoyée (réponse perdue) : refusée, rien ne sort deux fois', rejeu.success === false && /plus à jour/.test(rejeu.msg) && STOCK()[1] === 0 && reste(1) === 1, JSON.stringify(rejeu));
    const av = await api('POST', 'retourfournisseur/finaliser-retour-response', { retourId: ret[0], comment: '' });
    ok('5. Aucun avoir accepté sur cette reprise', av.success === false && /aucun avoir/.test(av.msg) && q(`SELECT str_STATUT FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${ret[0]}'`) === 'enable', JSON.stringify(av));
    const bl3 = await mois(ABL, MBL), fa2 = await mois(AFA, MFA);
    ok('5. La reprise ne change ni les achats ni la TVA', ecart(bl3, bl2) === '0,0,0' && ecart(fa2, fa1) === '0,0,0', ecart(bl3, bl2) + ' ; ' + ecart(fa2, fa1));

    /* ---------- 6. annulations ---------- */
    const full = () => api('PUT', 'retourfournisseur/full-bl/' + x1.id, { lgMOTIFRETOUR: '01' });
    const n1 = await full();
    ok('6. BL complet : annulation refusée tant qu\'une facture ou une reprise tient', n1.success === false && bl(REF).statut === 'is_Closed', JSON.stringify(n1));
    await p.locator('.x-tab').filter({ hasText: 'Factures et reprises', visible: true }).click(); await attendre(G2); await chercher(); await attendre(G2);
    const faits = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => [r.get('type'), r.get('cip'), r.get('quantite'), r.get('montant'), r.get('annule')].join('|')).sort(), G2);
    ok('6. Onglet « Factures et reprises » : les trois opérations, montants = facture', faits.join() === [['FACTURE', PR[0][4], 3, 3 * NP, false], ['FACTURE', PR[1][4], 4, 4 * P[1], false], ['REPRISE', PR[1][4], 1, 0, false]].map((x) => x.join('|')).sort().join(), faits.join(' ; '));
    const cf = await cellule(G2, 'type', 'FACTURE', 'reference'); await p.mouse.click(cf.x, cf.y); await p.waitForTimeout(300);
    const oa = await deuxClics('#lnfAnnuler', 'factures/');
    const fa3 = await mois(AFA, MFA);
    ok('6. Facture annulée : hors des achats, transaction retirée, prix et restes revenus', oa.success === true && bl(FAC).statut === 'delete' && trans(xf.id).startsWith('0') && reste(0) === 4 && reste(1) === 5 && ecart(fa3, fa0) === '0,0,0' && FICHE(0) === f0[0], JSON.stringify([oa, bl(FAC), reste(0), reste(1), ecart(fa3, fa0), f0[0], FICHE(0)]));
    const oa2 = await api('POST', `livre-non-facture/factures/${xf.id}/annuler`, {});
    const n2 = await full();
    ok('6. Seconde annulation refusée ; la reprise bloque encore le BL', oa2.success === false && n2.success === false, JSON.stringify([oa2, n2]));
    const motifs = await api('GET', 'annulation-stock/motifs'), mo = (motifs.data || motifs.motifs || [])[0] || {};
    const ar = await api('POST', 'annulation-stock/retour/' + ret[0], { motifId: mo.id, commentaire: 'essai ' + MARQUE });
    ok('6. Reprise annulée (menu Retour fournisseur) : boîte rendue, de nouveau à régulariser', ar.success === true && STOCK()[1] === 1 && reste(1) === 6, JSON.stringify([ar, mo, STOCK(), reste(1)]));
    q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${s0[1]}, int_NUMBER = ${s0[1]} WHERE lg_FAMILLE_ID = '${PR[1][0]}' AND lg_EMPLACEMENT_ID = '1'`);
    const n3 = await full(), bl4 = await mois(ABL, MBL), rg = await api('GET', 'livre-non-facture/a-regulariser?query=' + REF);
    ok('6. BL annulé : stock d\'avant le test, achats et TVA d\'avant, plus rien à régulariser', n3.success === true && STOCK().join() === STOCK0.join() && ecart(bl4, bl0) === '0,0,0' && rg.total === 0, JSON.stringify([n3, STOCK0, STOCK(), ecart(bl4, bl0), rg.total]));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    retirer();
    ok('Jeu d\'essai retiré, stock remis', q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${CMD}') + (SELECT COUNT(*) FROM t_bon_livraison WHERE str_REF_LIVRAISON LIKE '${MARQUE}%')`) === '0' && STOCK().join() === STOCK0.join());
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
