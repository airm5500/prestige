/* JOURNAUX DE CAPITALE :
 *  1. choix du client assure arrive apres la sortie de l'ecran de vente : « getTypeVenteCombo() is undefined ». La
 *     reponse de la recherche est retardee de 3 s, l'utilisateur est revenu entre-temps a la liste des ventes : aucune
 *     erreur. Meme recherche sans partir : le client est bien pris (aucune regression) ;
 *  2. la sonde de la base ouvrait une connexion vide toutes les 2 s environ : MariaDB ecrivait un avertissement a
 *     chaque fois (journal de capitale). Compteur Aborted_connects_preauth sur 30 s d'activite.
 *  3. commande en cours : stock de chaque ligne = base (lecture en une fois au lieu d'une par produit).
 * Retire le client d'essai (marque E2EZCTV). */
const C = require('../audits/commun');
const { ok, q } = C;
const { ouvrirMenu, cliquer } = require('../outils/vues');
const P = 'E2EZCTV';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const nettoyer = () => q(`DELETE FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '${P}%'; DELETE FROM t_compte_client WHERE lg_COMPTE_CLIENT_ID LIKE '${P}%'; DELETE FROM t_client WHERE lg_CLIENT_ID LIKE '${P}%'`);
const avortees = () => Number(q("SELECT VARIABLE_VALUE FROM information_schema.GLOBAL_STATUS WHERE VARIABLE_NAME = 'ABORTED_CONNECTS_PREAUTH'"));

(async () => {
  let sess;
  nettoyer();
  try {
    const T = q("SELECT lg_TIERS_PAYANT_ID FROM t_tiers_payant WHERE str_STATUT = 'enable' ORDER BY lg_TIERS_PAYANT_ID LIMIT 1");
    q(`INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_NUMERO_SECURITE_SOCIAL, lg_TYPE_CLIENT_ID, dt_CREATED, dt_UPDATED, str_STATUT) VALUES ('${P}-C', '${P}', '${P}', 'ESSAI', '${P}MAT', '1', NOW(), NOW(), 'enable');
      INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, lg_CLIENT_ID, str_STATUT, dt_CREATED, dt_UPDATED, dbl_PLAFOND, dbl_QUOTA_CONSO_MENSUELLE) VALUES ('${P}-K', '${P}-C', 'enable', NOW(), NOW(), 0, 0);
      INSERT INTO t_compte_client_tiers_payant (lg_COMPTE_CLIENT_TIERS_PAYANT_ID, lg_COMPTE_CLIENT_ID, lg_TIERS_PAYANT_ID, dt_CREATED, dt_UPDATED, str_STATUT, int_POURCENTAGE, int_PRIORITY, dbl_PLAFOND, dbl_QUOTA_CONSO_MENSUELLE, str_NUMERO_SECURITE_SOCIAL, db_PLAFOND_ENCOURS, db_CONSOMMATION_MENSUELLE, b_IsAbsolute, b_CANBEUSE)
      VALUES ('${P}-L', '${P}-K', '${T}', NOW(), NOW(), 'enable', 80, 1, 0, 0, '${P}MAT', 0, 0, 0, 1)`);
    /* bruit de fond : les autres domaines du poste sondent la meme MariaDB ; mesure avant d'ouvrir l'ecran */
    const f0 = avortees(); await new Promise((r) => setTimeout(r, 20000));
    const bruit = Math.ceil((avortees() - f0) * 1.5);
    sess = await C.connecter();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1280, height: 600 });
    let retard = 0;
    await p.route('**/api/v1/client/all**', async (r) => { if (retard) { const rep = await r.fetch(); await new Promise((f) => setTimeout(f, retard)); await r.fulfill({ response: rep }).catch(() => {}); } else { await r.continue(); } });
    const chercher = async () => {
      await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
      await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
      await cliquer(p, 'cloturerventemanager #addBtn');
      await p.waitForFunction(() => Ext.ComponentQuery.query('doventemanager #typeVente').some((x) => x.isVisible(true)), null, { timeout: 60000 });
      await p.waitForTimeout(1500);
      await p.locator('text=/^\\s*Assurance\\s*$/').filter({ visible: true }).first().click();
      await p.waitForTimeout(1500);
      await cliquer(p, 'doventemanager #contenu #clientSearchTextField');
      await p.waitForTimeout(300);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(P, { delay: 20 });
      await p.keyboard.press('Enter');
    };
    retard = 3000;
    const tardive = p.waitForEvent('requestfinished', { predicate: (r) => /\/client\/all/.test(r.url()), timeout: 60000 });
    await chercher();
    await p.waitForTimeout(400);
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('cloturerventemanager', {}));
    await p.waitForFunction(() => !Ext.ComponentQuery.query('doventemanager').length, null, { timeout: 15000 });
    await tardive;
    await p.waitForTimeout(1500);
    const etat = await p.evaluate(() => ({ liste: Ext.ComponentQuery.query('cloturerventemanager').some((x) => x.isVisible(true)), fenetres: Ext.ComponentQuery.query('window{isVisible()}').map((w) => w.title) }));
    ok('1. Réponse arrivée après la sortie de la vente : aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' ; '));
    ok('1. La liste des ventes reste affichée, sans fenêtre', etat.liste && etat.fenetres.length === 0, JSON.stringify(etat));
    sess.erreurs.length = 0;
    retard = 0;
    await chercher();
    await p.waitForFunction((x) => { const c = testextjs.app.getController('VenteCtr').getClient(); return c && c.get('lgCLIENTID') === x; }, P + '-C', { timeout: 20000 }).catch(() => {});
    const pris = await p.evaluate(() => { const v = testextjs.app.getController('VenteCtr'), c = v.getClient(); return c ? [c.get('lgCLIENTID'), v.getNomAssure().getValue()].join('|') : null; });
    ok('1. Sans quitter l\'écran, le client est pris et affiché', pris === P + '-C|' + P, pris);
    ok('1. Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' ; '));

    /* 3. commande en cours : la plus longue de la base, ligne par ligne */
    const [cde, nb] = q("SELECT d.lg_ORDER_ID, COUNT(*) FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID WHERE o.str_STATUT = 'is_Process' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 1").split('\t');
    const t0 = Date.now();
    const rep = await api('GET', `../api/v1/commande/commande-en-cours-items?orderId=${encodeURIComponent(cde)}&filtre=ALL&start=0&limit=9999`);
    const ms = Date.now() - t0;
    const data = rep.data || rep.results || [];
    const base = lignes(q(`SELECT CONCAT_WS('|', d.lg_ORDERDETAIL_ID, IFNULL((SELECT s.int_NUMBER_AVAILABLE FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' LIMIT 1), 0)) FROM t_order_detail d WHERE d.lg_ORDER_ID = '${cde}' ORDER BY 1`)).sort();
    const vus = data.map((x) => [x.lg_ORDERDETAIL_ID, x.lg_FAMILLE_QTE_STOCK].join('|')).sort();
    ok('3. Commande de ' + nb + ' lignes : stock de chaque ligne = base', vus.length > 0 && JSON.stringify(vus) === JSON.stringify(base), vus.length + ' / ' + base.length + ', ' + ms + ' ms ' + vus.filter((x) => !base.includes(x)).slice(0, 3).join(' '));

    /* 2. sonde : navigateur ouvert, horloge interrogee chaque seconde pendant 30 s ; aucune requete SQL du test au milieu */
    const a0 = avortees(), d0 = Date.now();
    let reponses = 0;
    while (Date.now() - d0 < 30000) { const r = await api('GET', '../api/v1/horloge/public'); reponses += r.http === 200 ? 1 : 0; await p.waitForTimeout(1000); }
    const n = avortees() - a0;
    ok('2. Au plus une connexion vide en 30 s (avant : une toutes les 2 s environ)', n - bruit <= 1 && reponses > 15, n + ' connexion(s) vide(s) dont ' + bruit + ' des autres domaines, ' + reponses + ' réponses');
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
