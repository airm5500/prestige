/* Journaux de Tenena du 29/12 : « can't access property lgPREENREGISTREMENTID, vente is null » dans DevisCtr.showNetPaid.
 * « Afficher le net » d'une proforma sans aucun produit (et Entrée dans le champ produit vide, meme calcul) plantait en
 * silence. Joue a l'ecran, 1280 x 600 : sans client, avec client, puis avec un produit (le net part comme avant), puis sur
 * une nouvelle proforma apres enregistrement. A chaque refus : message clair, curseur au bon champ, aucune requete, aucune
 * erreur JavaScript. Bilan : une seule proforma en base, ni stock ni caisse touches. Donnees d'essai retirees.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 320) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const CLIENT = 'E2E-PRONET-CLI', NOM = 'ZZPROFORMANET', CHAMP = 'doDevis #contenu [xtype=fieldcontainer] #produit';
const [FAMILLE, CIP, PRIX] = q("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.int_PRICE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND s.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND f.int_PRICE BETWEEN 300 AND 5000 AND s.int_NUMBER_AVAILABLE > 20 AND f.bool_DECONDITIONNE = 0"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND NOT EXISTS (SELECT 1 FROM t_famille e WHERE e.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID) ORDER BY f.int_CIP LIMIT 1").split('\t');
const stock = () => q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + FAMILLE + "' AND lg_EMPLACEMENT_ID = '1'");
const proformas = () => q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_CLIENT_ID = '" + CLIENT + "'").split('\n').filter(Boolean);
let devis = null;
function nettoyer() {
  const l = "('" + [devis || '-', ...proformas()].join("','") + "')";
  for (const t of ['t_preenregistrement_compte_client', 't_preenregistrement_compte_client_tiers_payent', 't_preenregistrement_detail', 't_preenregistrement']) { q('DELETE FROM ' + t + ' WHERE lg_PREENREGISTREMENT_ID IN ' + l); }
  q("DELETE FROM t_compte_client WHERE lg_CLIENT_ID = '" + CLIENT + "'; DELETE FROM t_client WHERE lg_CLIENT_ID = '" + CLIENT + "'");
}
const visible = (p, r) => p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), r, { timeout: 30000 });

(async () => {
  nettoyer();
  q("INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, lg_TYPE_CLIENT_ID, dt_CREATED, dt_UPDATED, str_STATUT) VALUES ('" + CLIENT + "', '" + CLIENT + "', '" + NOM + "', 'E2E', '6', NOW(), NOW(), 'enable');"
    + " INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, str_CODE_COMPTE_CLIENT, str_TYPE, P_KEY, dbl_QUOTA_CONSO_MENSUELLE, dbl_CAUTION, dec_Balance, dt_CREATED, dt_UPDATED, str_STATUT, lg_CLIENT_ID, dbl_PLAFOND)"
    + " VALUES ('" + CLIENT + "', '" + CLIENT + "', 'CLIENT', '" + CLIENT + "', 0, 0, 0, NOW(), NOW(), 'enable', '" + CLIENT + "', 0)");
  const b = await ENV_E2E.lancer(chromium).catch((e) => { nettoyer(); throw e; }), p = await b.newPage({ viewport: { width: 1280, height: 600 } });
  const erreurs = [], nets = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  p.on('request', (r) => { if (/vente\/net\/vno/.test(r.url())) { nets.push(r.postData()); } });
  const stock0 = stock();
  /* un refus : le message, le curseur, rien d'envoye, rien de casse */
  const refus = async (n, geste, texte, champ) => {
    const e0 = erreurs.length, n0 = nets.length;
    await geste(); await p.waitForTimeout(900);
    const m = await p.evaluate(() => { const t = Array.from(document.querySelectorAll('.prestige-toast')).pop(); if (!t) { return null; } const r = t.getBoundingClientRect();
      return { texte: t.innerText.replace(/\s+/g, ' '), dedans: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }; });
    ok(n + ' : message clair, lisible en 1280 x 600', m && texte.test(m.texte) && m.dedans, JSON.stringify(m));
    ok(n + ' : curseur dans le bon champ', await p.evaluate((c) => { const x = Ext.ComponentQuery.query(c)[0]; return !!x && document.activeElement === x.inputEl.dom; }, champ));
    ok(n + ' : aucune requête, aucune erreur, aucun masque', nets.length === n0 && erreurs.length === e0 && await p.locator('.x-message-box:visible').count() === 0, erreurs.slice(e0).join(' | '));
    if (process.env.E2E_CAPTURES) { await p.screenshot({ path: process.env.E2E_CAPTURES + '/proforma-net-' + res.length + '.png' }); }
    await p.evaluate(() => document.querySelectorAll('.prestige-toast').forEach((t) => t.remove()));
  };
  const net = () => vues.cliquer(p, 'doDevis #netBtn');
  const nouvelle = async () => { await visible(p, 'devismanager #addBtn'); await vues.cliquer(p, 'devismanager #addBtn'); await visible(p, 'doDevis #netBtn'); await p.waitForTimeout(1500); };
  const client = async () => { await vues.cliquer(p, 'doDevis #clientSearchTextField'); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.type(NOM, { delay: 15 }); await p.keyboard.press('Enter');
    await p.waitForTimeout(2500);
    if (await p.evaluate(() => Ext.ComponentQuery.query('clientDevis').some((w) => w.isVisible()))) { await p.locator('.x-window:visible .x-grid-row').filter({ hasText: NOM }).first().locator('.x-action-col-icon').first().click(); await p.waitForTimeout(1200); } };
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const lib = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!r && n.get('id') === 'devismanager' && n.parentNode) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; });
    await vues.ouvrirMenu(p, lib[0], lib[1]); await p.waitForTimeout(800); await p.mouse.click(1000, 33); await p.waitForTimeout(800);
    await nouvelle();
    await refus('Sans client ni produit', net, /Choisissez un client, puis ajoutez un produit/, 'doDevis #clientSearchTextField');
    /* Carnet : meme refus ; retour au comptant pour la suite */
    await p.getByText('Carnet', { exact: true }).filter({ visible: true }).last().click(); await p.waitForTimeout(1000);
    await refus('Carnet, sans client ni produit', net, /Choisissez un client, puis ajoutez un produit/, 'doDevis #clientSearchTextField');
    await p.getByText('Au comptant', { exact: true }).filter({ visible: true }).last().click(); await p.waitForTimeout(1000);
    await client();
    await refus('Client choisi, aucun produit', net, /Ajoutez un produit à la proforma/, CHAMP);
    await refus('Entrée dans le champ produit vide', async () => { await vues.cliquer(p, CHAMP); await p.waitForTimeout(300); await p.keyboard.press('Enter'); }, /Ajoutez un produit à la proforma/, CHAMP);
    ok('Rien en base avant le premier produit', proformas().length === 0, proformas().length);

    /* avec un produit : le net part comme avant */
    await vues.cliquer(p, CHAMP); await p.waitForTimeout(300); await p.keyboard.type(CIP, { delay: 15 }); await p.waitForTimeout(2500); await p.keyboard.press('Enter');
    await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('doDevis #qtyField')[0]; return c && document.activeElement === c.inputEl.dom; }, null, { timeout: 15000 });
    await p.keyboard.press('Control+A'); await p.keyboard.type('3'); const rep = p.waitForResponse((r) => /\/vente\/devis/.test(r.url()), { timeout: 30000 }); await p.keyboard.press('Enter'); await rep; await p.waitForTimeout(1500);
    devis = proformas()[0] || null;
    const n1 = nets.length, r1 = p.waitForResponse((r) => /net\/vno/.test(r.url()), { timeout: 15000 }); await net(); const rj = await (await r1).json(); await p.waitForTimeout(700);
    const e = await p.evaluate(() => { const n = (i) => Number(Ext.ComponentQuery.query('doDevis ' + i)[0].getEl().dom.innerText.replace(/[^0-9]/g, '')); return { total: n('#totalField'), net: n('#netAPayer') }; });
    const base = Number(q("SELECT int_PRICE - IFNULL(int_PRICE_REMISE, 0) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + devis + "'"));
    ok('Avec un produit : une demande de net, pour cette proforma, sans message', nets.length === n1 + 1 && nets[n1].includes(devis) && rj.success && await p.locator('.prestige-toast').count() === 0, nets[n1]);
    ok('Net à l\'écran = 3 x prix = base', e.net === 3 * Number(PRIX) && e.total === e.net && base === e.net, JSON.stringify({ e, base, PRIX }));

    /* enregistrer, puis une nouvelle proforma : la precedente n'est plus en cours */
    await vues.cliquer(p, 'doDevis #btnCloture'); await p.locator('.x-message-box:visible .x-btn', { hasText: /^\s*(Non|No)\s*$/ }).first().click(); await nouvelle();
    await refus('Nouvelle proforma après enregistrement', net, /Choisissez un client, puis ajoutez un produit/, 'doDevis #clientSearchTextField');
    ok('Bilan : une seule proforma, stock inchangé, ni mouvement ni caisse', proformas().length === 1 && stock() === stock0
      && q("SELECT CONCAT((SELECT COUNT(*) FROM mvttransaction WHERE vente_id = '" + devis + "'), '|', (SELECT COUNT(*) FROM hmvtproduit WHERE pkey IN (SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + devis + "')))") === '0|0');
  } catch (e) { ok('Parcours sans exception', false, e.message); } finally { await b.close(); nettoyer(); }
  ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  ok('Données d\'essai retirées', proformas().length === 0 && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID = '" + CLIENT + "'") === '0');
  const ko = res.filter((x) => !x).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0);
})();
