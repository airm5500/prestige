/* Demande du 28/12, point 2 : « Proforma : créer, remise, enregistrer, rappeler, modifier ; changer la quantité d'un produit par
 * Entrée doit recalculer le net à payer ; des erreurs de montant sont signalées après modification ».
 * Joué au comptant puis en Carnet, par l'écran : création à deux lignes, remise, enregistrement, rappel par « Modifier »,
 * quantité dans la grille + Entrée (hausse, baisse), prix unitaire, ajout, retrait d'une ligne. Après chaque geste : total, remise
 * et net à l'écran = règle (remise par ligne arrondie en dessous, net arrondi à 5 F) = base ; à la fin l'imprimé PDF aussi.
 * Modification refusée par le serveur : dite à l'écran, et la grille revient à la base. Données d'essai retirées.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { fichierEdition } = require('../support/editions');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 340) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const CLIENT = 'E2E-PROQTE-';
const CHAMP = 'doDevis #contenu [xtype=fieldcontainer] #produit';
/* remise de 10 % et son type ; quatre articles qui y ont droit, prix non multiples de 50 pour que l'arrondi compte */
const [REMISE, TYPE_REMISE, CODE] = q("SELECT r.str_NAME, t.str_DESCRIPTION, w.str_CODE_REMISE_ARTICLE FROM t_grille_remise g JOIN t_remise r ON r.lg_REMISE_ID = g.lg_REMISE_ID JOIN t_type_remise t ON t.lg_TYPE_REMISE_ID = r.lg_TYPE_REMISE_ID"
  + " JOIN t_workflow_remise_article w ON w.str_CODE_GRILLE_VNO = g.str_CODE_GRILLE WHERE g.dbl_TAUX = 10 AND g.str_STATUT = 'enable' AND w.str_CODE_REMISE_ARTICLE NOT IN ('2', '3') ORDER BY w.str_CODE_REMISE_ARTICLE DESC LIMIT 1").split('\t');
const PRODUITS = q("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.int_PRICE, s.int_NUMBER_AVAILABLE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND s.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND f.int_PRICE BETWEEN 300 AND 5000 AND MOD(f.int_PRICE, 50) <> 0 AND s.int_NUMBER_AVAILABLE > 20 AND f.bool_DECONDITIONNE = 0"
  + " AND f.str_CODE_REMISE = '" + CODE + "' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND NOT EXISTS (SELECT 1 FROM t_famille e WHERE e.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID)"
  + " GROUP BY f.int_PRICE ORDER BY f.int_CIP LIMIT 3").split('\n').map((l) => l.split('\t'));
const devis = [];

function nettoyer() {
  if (devis.length) {
    const l = "('" + devis.join("','") + "')";
    q("DELETE FROM t_preenregistrement_compte_client WHERE lg_PREENREGISTREMENT_ID IN " + l + ";"
      + " DELETE FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID IN " + l + ";"
      + " DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN " + l + ";"
      + " DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN " + l);
  }
  q("DELETE FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_ID LIKE '" + CLIENT + "%'; DELETE FROM t_ayant_droit WHERE lg_CLIENT_ID LIKE '" + CLIENT + "%'; DELETE FROM t_compte_client WHERE lg_CLIENT_ID LIKE '" + CLIENT + "%'; DELETE FROM t_client WHERE lg_CLIENT_ID LIKE '" + CLIENT + "%'");
}

function poser(suffixe, nom, type) {
  const c = CLIENT + suffixe;
  q("INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_NUMERO_SECURITE_SOCIAL, str_SEXE, lg_TYPE_CLIENT_ID, dt_CREATED, dt_UPDATED, str_STATUT)"
    + " VALUES ('" + c + "', '" + c + "', '" + nom + "', 'E2E', '" + c + "', 'M', '" + type + "', NOW(), NOW(), 'enable');"
    + " INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, str_CODE_COMPTE_CLIENT, str_TYPE, P_KEY, dbl_QUOTA_CONSO_MENSUELLE, dbl_CAUTION, dec_Balance, dec_Balance_InDisponible, dec_balance_Disponible,"
    + " dt_CREATED, dt_UPDATED, str_STATUT, lg_CLIENT_ID, dbl_PLAFOND) VALUES ('" + c + "', '" + c + "', 'CLIENT', '" + c + "', 0, 0, 0, 0, 0, NOW(), NOW(), 'enable', '" + c + "', 0)");
  if (type === '2') {
    q("INSERT INTO t_ayant_droit (lg_AYANTS_DROITS_ID, lg_CLIENT_ID, str_FIRST_NAME, str_LAST_NAME, str_NUMERO_SECURITE_SOCIAL, str_SEXE, str_STATUT, dt_CREATED, dt_UPDATED)"
      + " VALUES ('" + c + "', '" + c + "', '" + nom + "', 'E2E', '" + c + "', 'M', 'enable', NOW(), NOW());"
      + "INSERT INTO t_compte_client_tiers_payant (lg_COMPTE_CLIENT_TIERS_PAYANT_ID, lg_COMPTE_CLIENT_ID, lg_TIERS_PAYANT_ID, dt_CREATED, dt_UPDATED, str_STATUT, int_POURCENTAGE, int_PRIORITY, b_IS_RO, b_IS_RC1, b_IS_RC2,"
      + " dbl_PLAFOND, dbl_QUOTA_CONSO_MENSUELLE, dbl_QUOTA_CONSO_VENTE, str_NUMERO_SECURITE_SOCIAL, db_PLAFOND_ENCOURS, db_CONSOMMATION_MENSUELLE, b_IsAbsolute, b_CANBEUSE, isCapped)"
      + " SELECT '" + c + "', '" + c + "', lg_TIERS_PAYANT_ID, NOW(), NOW(), 'enable', 100, 1, 1, 0, 0, 0, 0, 0, '" + c + "', 0, 0, 0, 1, 0 FROM t_tiers_payant WHERE lg_TYPE_TIERS_PAYANT_ID = '2' AND str_STATUT = 'enable' LIMIT 1");
  }
}

/* menu du volet, retrouve par l'ecran qu'il ouvre ; le volet est referme d'un clic a cote */
async function ouvrirEcran(p, composant) {
  const lib = await p.evaluate((c) => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()
    .cascadeBy((n) => { if (!r && n.get('id') === c && n.parentNode) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; }, composant);
  if (!lib) { throw new Error('Menu absent pour ' + composant); }
  await vues.ouvrirMenu(p, lib[0], lib[1]);
  await p.waitForTimeout(800);
  if (await p.locator('.prestige-nav .x-grid-row').filter({ visible: true }).count() > 0) {
    await p.mouse.click(1000, 33);
    await p.locator('.prestige-nav .x-grid-row').filter({ visible: true }).first().waitFor({ state: 'hidden', timeout: 10000 }).catch(() => {});
  }
}
const visible = (p, requete) => p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), requete, { timeout: 60000 });

async function taperArticle(p, cip, qte, url) {
  await vues.cliquer(p, CHAMP);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 15 });
  await p.waitForTimeout(2500);
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('doDevis #qtyField')[0]; return c && document.activeElement === c.inputEl.dom; }, null, { timeout: 15000 });
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 15 });
  const rep = p.waitForResponse((r) => url.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
}


const arr5 = (n) => { const r = (n % 10) % 5; return r <= 2 ? n - r : n - r + 5; };
/* regle : lignes [quantite, prix] */
function regle(l) { const total = l.reduce((a, x) => a + x[0] * x[1], 0), br = l.reduce((a, x) => a + Math.floor(x[0] * x[1] * 10 / 100), 0), net = arr5(total - br); return { total, remise: br > 0 ? total - net : 0, net: br > 0 ? net : total }; }

async function parcours(p, nomType, suffixe, type) {
  const T = '[' + nomType + '] ', nom = 'ZZPROQTE' + suffixe;
  poser(suffixe, nom, type);
  const ecran = () => p.evaluate(() => { const e = Ext.ComponentQuery.query('doDevis')[0], n = (i) => { const c = e.down(i); return c && c.isVisible(true) ? Number(c.getEl().dom.innerText.replace(/[^0-9]/g, '')) : null; };
    return { total: n('#totalField'), remise: n('#montantRemise'), net: n('#netAPayer') }; });
  const base = (id) => { const [t, r] = q("SELECT int_PRICE, IFNULL(int_PRICE_REMISE, 0) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'").split('\t').map(Number); return { total: t, remise: r, net: t - r }; };
  const verifier = async (n, id, lignes) => { await p.waitForTimeout(1800); const a = regle(lignes), e = await ecran(), b = base(id); ok(T + n + ' : total, remise et net à l\'écran = règle = base', JSON.stringify(a) === JSON.stringify(e) && JSON.stringify(a) === JSON.stringify(b), JSON.stringify({ regle: a, ecran: e, base: b })); };
  const saisirCellule = async (cip, champ, valeur) => {
    const cel = await p.evaluate(([c, f]) => { const g = Ext.ComponentQuery.query('doDevis #venteGrid')[0], i = g.getStore().findExact('intCIP', c), k = g.headerCt.getGridColumns().findIndex((x) => x.dataIndex === f);
      const el = g.getView().getCell(g.getStore().getAt(i), g.headerCt.getGridColumns()[k]).dom; el.scrollIntoView(); const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [cip, champ]);
    await p.mouse.click(cel[0], cel[1]); await p.waitForTimeout(400); await p.keyboard.press('Control+A'); await p.keyboard.type(String(valeur), { delay: 20 });
    const r = p.waitForResponse((x) => /update\/item\/vno/.test(x.url()), { timeout: 20000 }); await p.keyboard.press('Enter'); await r;
  };
  const [P0, P1, P2] = PRODUITS.map((x) => [x[1], Number(x[2])]);

  await ouvrirEcran(p, 'devismanager'); await visible(p, 'devismanager #addBtn'); await vues.cliquer(p, 'devismanager #addBtn');
  await visible(p, 'doDevis #clientSearchTextField'); await p.waitForTimeout(1500);
  if (type === '2') { await p.getByText('Carnet', { exact: true }).filter({ visible: true }).last().click(); await p.waitForTimeout(1000); }
  await vues.cliquer(p, 'doDevis #clientSearchTextField'); await p.keyboard.type(nom, { delay: 15 }); await p.keyboard.press('Enter'); await p.waitForTimeout(2500);
  if (await p.evaluate(() => Ext.ComponentQuery.query('clientDevis').some((w) => w.isVisible()))) {
    await p.locator('.x-window:visible .x-grid-row').filter({ hasText: nom }).first().locator('.x-action-col-icon').first().click(); await p.waitForTimeout(1500);
  }
  await taperArticle(p, P0[0], 2, /\/vente\/devis/);
  const id = await p.evaluate(() => { const v = testextjs.app.getController('DevisCtr').getCurrent(); return v ? v.lgPREENREGISTREMENTID : null; });
  if (!id) { throw new Error('proforma non créée : ' + await vues.texteMessage(p)); }
  devis.push(id);
  await taperArticle(p, P1[0], 1, /\/vente\/add\/item/);
  ok(T + 'Proforma créée, deux lignes, bon type', q("SELECT CONCAT(lg_TYPE_VENTE_ID, '|', (SELECT COUNT(*) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE lg_PREENREGISTREMENT_ID = '" + id + "'") === (type === '2' ? '3|2' : '1|2'));
  const s0 = await ecran(), t0 = 2 * P0[1] + P1[1];
  ok(T + 'Sans remise : net = total', s0.total === t0 && s0.net === t0 && s0.remise === 0, JSON.stringify(s0));
  await vues.choisir(p, 'doDevis #typeRemise', TYPE_REMISE); await p.waitForTimeout(700); await vues.choisir(p, 'doDevis #remise', REMISE);
  await verifier('Remise choisie', id, [[2, P0[1]], [1, P1[1]]]);

  /* enregistrer puis rappeler */
  const ref = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
  const enregistrer = async () => { await vues.cliquer(p, 'doDevis #btnCloture'); const non = p.locator('.x-message-box:visible .x-btn', { hasText: /^\s*(Non|No)\s*$/ }).first(); await non.waitFor({ timeout: 15000 }); await non.click(); await visible(p, 'devismanager #addBtn'); await p.waitForTimeout(2000); };
  const rappeler = async () => { await p.locator('.x-grid-row:visible').filter({ hasText: ref }).first().locator('[data-qtip="Modifier"], img[src*="page_white_edit"]').first().click(); await visible(p, 'doDevis #typeRemise');
    await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('doDevis #remise')[0]; return c && c.getValue(); }, null, { timeout: 20000 }).catch(() => {}); await p.waitForTimeout(1500); };
  await enregistrer(); await rappeler();
  await verifier('Rappelée par « Modifier »', id, [[2, P0[1]], [1, P1[1]]]);
  await saisirCellule(P0[0], 'intQUANTITY', 7); await verifier('Quantité 2 → 7 + Entrée', id, [[7, P0[1]], [1, P1[1]]]);
  await saisirCellule(P1[0], 'intQUANTITY', 3); await verifier('Quantité 1 → 3 sur l\'autre ligne', id, [[7, P0[1]], [3, P1[1]]]);
  await saisirCellule(P0[0], 'intQUANTITY', 1); await verifier('Quantité 7 → 1', id, [[1, P0[1]], [3, P1[1]]]);
  await taperArticle(p, P2[0], 2, /\/vente\/add\/item/); await verifier('Article ajouté', id, [[1, P0[1]], [3, P1[1]], [2, P2[1]]]);

  /* refus du serveur : dit, et la grille revient a la base */
  await p.route(/update\/item\/vno/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: false, msg: 'ESSAI REFUS' }) }));
  await saisirCellule(P2[0], 'intQUANTITY', 9); await p.waitForTimeout(1500);
  const m = await vues.texteMessage(p), qv = await p.evaluate((c) => { const s = Ext.ComponentQuery.query('doDevis #venteGrid')[0].getStore(); return s.getAt(s.findExact('intCIP', c)).get('intQUANTITY'); }, P2[0]);
  ok(T + 'Modification refusée : le motif est affiché et la quantité revient à 2', /ESSAI REFUS/.test(m) && qv === 2, m + ' / ' + qv);
  await p.unroute(/update\/item\/vno/); await p.locator('.x-message-box:visible .x-btn', { hasText: /^\s*OK\s*$/ }).first().click().catch(() => {}); await p.waitForTimeout(500);
  await p.route(/update\/item\/vno/, (r) => r.fulfill({ status: 500, body: 'panne' }));
  await saisirCellule(P2[0], 'intQUANTITY', 8); await p.waitForTimeout(1500);
  const q5 = await p.evaluate((c) => { const s = Ext.ComponentQuery.query('doDevis #venteGrid')[0].getStore(); return s.getAt(s.findExact('intCIP', c)).get('intQUANTITY'); }, P2[0]);
  ok(T + 'Panne du serveur : message et quantité revenue à 2', /500/.test(await vues.texteMessage(p)) && q5 === 2, q5);
  await p.unroute(/update\/item\/vno/); const okb = p.locator('.x-message-box:visible .x-btn', { hasText: /^\s*OK\s*$/ }).first(); if (await okb.count()) { await okb.click(); } await p.waitForTimeout(500);

  /* deux quantites coup sur coup, recalcul lent : jamais deux recalculs a la fois, et le dernier etat gagne */
  let ouverts = 0, max = 0;
  await p.route(/net\/vno/, async (r) => { ouverts++; max = Math.max(max, ouverts); await new Promise((f) => setTimeout(f, 2500)); const rep = await r.fetch(); ouverts--; await r.fulfill({ response: rep }).catch(() => {}); });
  await saisirCellule(P0[0], 'intQUANTITY', 4); await p.waitForTimeout(700); await saisirCellule(P0[0], 'intQUANTITY', 1); await p.waitForTimeout(6000);
  ok(T + 'Recalculs lents : un seul à la fois', max === 1, max); await p.unroute(/net\/vno/);
  await verifier('Deux quantités coup sur coup', id, [[1, P0[1]], [3, P1[1]], [2, P2[1]]]);

  /* retrait d'une ligne */
  const rang = await p.evaluate((c) => Ext.ComponentQuery.query('doDevis #venteGrid')[0].getStore().findExact('intCIP', c), P1[0]);
  const rr = p.waitForResponse((x) => /remove\/vno\/item/.test(x.url()), { timeout: 20000 }); await p.locator('[id="' + await p.evaluate(() => Ext.ComponentQuery.query('doDevis #venteGrid')[0].getId()) + '"] .x-grid-row').nth(rang).locator('.x-action-col-icon').last().click(); await rr;
  await verifier('Ligne retirée', id, [[1, P0[1]], [2, P2[1]]]);

  /* le premier recalcul echoue, un second attend et « Enregistrer » est deja clique : la proforma s'enregistre */
  let rn = 0; await p.route(/net\/vno/, async (r) => { if (rn++ === 0) { await new Promise((f) => setTimeout(f, 4000)); await r.fulfill({ status: 500, body: 'panne' }); } else { await r.continue(); } });
  await saisirCellule(P0[0], 'intQUANTITY', 2); await p.waitForTimeout(700); await saisirCellule(P0[0], 'intQUANTITY', 1); await p.waitForTimeout(500);
  await enregistrer();

  /* imprime */
  const fin = regle([[1, P0[1]], [2, P2[1]]]);
  const url = await p.evaluate(async (i) => { const r = await fetch('../api/v1/editions/proforma/' + i); return r.url; }, id);
  const txt = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', fichierEdition(url), '-'], { encoding: 'utf8' }).replace(/(\d)[ .\u00a0\u202f](?=\d{3}\b)/g, '$1');
  ok(T + 'Imprimé : remise et net = base', new RegExp('\\b' + fin.net + '\\b').test(txt) && new RegExp('\\b' + fin.remise + '\\b').test(txt), JSON.stringify(fin) + ' ' + (txt.match(/.*(remise|net).*/gi) || []).join(' ; ').replace(/\s+/g, ' '));
  const l = "(SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "')";
  ok(T + 'Bilan : aucun mouvement de stock ni de caisse ; lignes : montant = quantité x prix', q("SELECT CONCAT((SELECT COUNT(*) FROM hmvtproduit WHERE pkey IN " + l + "), '|', (SELECT COUNT(*) FROM mvttransaction WHERE vente_id = '" + id + "'), '|', (SELECT SUM(int_PRICE <> int_QUANTITY * int_PRICE_UNITAIR) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'))") === '0|0|0');
}

(async () => {
  ok('Jeu d\'essai : remise de 10 % et trois articles', PRODUITS.length === 3 && !!REMISE, REMISE + ' / ' + TYPE_REMISE + ' / ' + JSON.stringify(PRODUITS));
  nettoyer();
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    for (const [n, s, t] of [['Comptant', 'A', '6'], ['Carnet', 'B', '2']]) {
      try { await parcours(p, n, s, t); } catch (e) { await p.screenshot({ path: ENV_E2E.TMP + '/proforma-qte-' + s + '.png' }).catch(() => {}); ok('[' + n + '] Parcours sans exception', false, e.message);
        await p.reload(); await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 }); await p.waitForTimeout(4000); }
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) { ok('Connexion', false, e.message); } finally { await b.close(); nettoyer(); }
  ok('Données d\'essai retirées', q("SELECT (SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID LIKE '" + CLIENT + "%') + (SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('" + (devis.join("','") || '-') + "'))") === '0');
  const ko = res.filter((x) => !x).length; console.log('\n' + (res.length - ko) + '/' + res.length); process.exit(ko ? 1 : 0);
})();
