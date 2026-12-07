/* GESTION DES DETAILS, 07/12 : LE DETAIL DEJA EN RAYON COMPTE A LA VENTE (decision de l'utilisateur, 07/12).
 *
 * Cas de l'utilisateur, rejoue par le vrai chemin de l'ecran : 12 details vendus, 5 au rayon, 1 boite de 10.
 * Attendu : la vente passe, une boite est ouverte a la validation, il reste 3 details et 0 boite.
 * Parcours : SERVICE CLIENT > Ventes > nouvelle vente au comptant, detail choisi par son CIP dans la liste, quantite 12,
 * Entree, « Stock insuffisant. Voulez-vous faire un déconditionnement ? » -> Oui, montant recu = net, « TERMINER LA VENTE ». FORCER_STOCK_VENTE est mis a 0 le temps du test (le reglage le
 * plus strict : sans le detail en rayon ni les boites, la saisie serait refusee) puis remis.
 * Controles :
 *  - saisie : aucun refus de stock (ni fenetre, ni bandeau), ligne de 12 en base ;
 *  - cloture acceptee ; stocks : boite 1 -> 0, detail 5 -> 3 ;
 *  - bilan : deux deconditionnements (boite 1, detail 10), rien d'autre sur la paire ;
 * Tout est retire a la fin (vente, reglements, stocks, traces). Lancement seul :
 *   node src/test/e2e/details/test-vente-detail-rayon-0712.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const D = require('./commun-deconditionnement');
const vues = require('../outils/vues');
const { ok, q, exec } = A;

const nombre = (v) => Number(String(v === undefined || v === null ? '' : v).replace(/[^\d-]/g, '')) || 0;
const CONTENANCE = 10, RAYON = 5, BOITES = 1, VENDUS = 12;

async function fermerMessages(p) {
  const vus = [];
  for (let i = 0; i < 4; i++) {
    const t = await vues.texteMessage(p).catch(() => '');
    if (!t) { break; }
    vus.push(t);
    /* question de l'ecran : « Stock insuffisant. Voulez-vous faire un deconditionnement ? » -> Oui (geste de la caissiere) */
    await vues.repondre(p, /imprimer le ticket/i.test(t) ? 'no' : /faire un d.conditionnement/i.test(t) ? 'yes' : 'ok').catch(() => {});
    await p.waitForTimeout(500);
  }
  return vus;
}

(async () => {
  const candidates = D.paires(40, 'DESC').filter((x) => x.c === CONTENANCE);
  const P = candidates.length ? candidates[0] : D.paires(1, 'DESC')[0];
  if (!P) { ok('Préparation : une paire boîte / détail', false); process.exit(1); }
  const sauve = new D.Sauvegarde([P]);
  const stock = (id) => q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
  const poser = (id, v) => exec('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + v + ', int_NUMBER = ' + v + " WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
  let sess;
  try {
    if (P.c !== CONTENANCE) { exec('UPDATE t_famille SET int_NUMBERDETAIL = ' + CONTENANCE + " WHERE lg_FAMILLE_ID = '" + P.b + "'"); }
    poser(P.b, BOITES); poser(P.d, RAYON);
    A.parametre('FORCER_STOCK_VENTE', '0');
    A.ouvrirCaisse();
    ok('Jeu d\'essai : boîte ' + P.bcip + ' (contenance ' + CONTENANCE + ', 1 en stock), détail ' + P.dcip + ' (5 au rayon), forçage du stock interdit',
      stock(P.b) === String(BOITES) && stock(P.d) === String(RAYON) && q("SELECT int_NUMBERDETAIL FROM t_famille WHERE lg_FAMILLE_ID = '" + P.b + "'") === String(CONTENANCE),
      stock(P.b) + ' / ' + stock(P.d));

    sess = await A.connecter();
    const { p, erreurs } = sess;
    await p.context().route(/\/api\/v1\/vente\/ticket\//, (r) => r.abort());
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });

    /* saisie : detail choisi dans la liste par son CIP, quantite 12, Entree */
    await L.nouvelleVente(p);
    await vues.cliquer(p, L.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(P.dcip, { delay: 40 });
    await p.waitForSelector('.x-boundlist-item:visible', { timeout: 20000 });
    await p.locator('.x-boundlist-item:visible').filter({ hasText: P.dcip }).first().click();
    await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 15000 }).catch(() => {});
    await vues.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #qtyField');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(VENDUS), { delay: 30 });
    const ajout = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1500);
    /* la question vient avant l'envoi de la ligne : Oui, puis attente de la reponse */
    const messagesSaisie = await fermerMessages(p);
    const repAjout = await ajout;
    const corpsAjout = repAjout ? await repAjout.json().catch(() => ({})) : { absent: true };
    await p.waitForTimeout(1500);
    messagesSaisie.push(...(await fermerMessages(p)));
    const bandeaux = await p.evaluate(() => Array.from(document.querySelectorAll('.prestige-toast')).map((x) => x.textContent));
    const venteId = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').getCurrent(); return c ? c.lgPREENREGISTREMENTID : null; });
    if (venteId) { A.etat.ventes.push(venteId); }
    const ligne = venteId ? q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_QUANTITY)), '') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "'") : '';
    /* seule question admise : la proposition de deconditionnement (une fois), a laquelle la caissiere repond Oui ;
       aucun refus (« plus aucune boîte », « forcer », « réduire la quantité »), ni fenetre du navigateur, ni bandeau */
    const question = /faire un d.conditionnement \?/i, refusStock = /aucune bo.te|forcer|r.duire la quantit|impossible|stock est insuffisant/i;
    ok('Saisie de 12 : la question « déconditionnement ? » (Oui), puis ligne de 12 en base, aucun refus de stock',
      ligne === P.d + ':' + VENDUS && messagesSaisie.filter((m) => question.test(m)).length === 1 && messagesSaisie.every((m) => question.test(m))
      && !messagesSaisie.some((m) => refusStock.test(m)) && !bandeaux.some((m) => refusStock.test(m)) && dialogues.length === 0,
      JSON.stringify({ succes: corpsAjout.success, msg: corpsAjout.msg, ligne, messagesSaisie, bandeaux: bandeaux.slice(0, 3), dialogues }));

    /* cloture : montant recu = net, TERMINER LA VENTE */
    const net = await p.evaluate(() => { const x = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return x ? Number(x.montantNet) : 0; });
    for (let essai = 0; essai < 3; essai++) {
      await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(net), { delay: 40 });
      await p.waitForTimeout(300);
      if (nombre(await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue())) === net) { break; }
    }
    await p.keyboard.press('Tab');
    await p.waitForTimeout(500);
    const cloture = p.waitForResponse((r) => /\/vente\/cloturer\/vno/.test(r.url()), { timeout: 120000 });
    await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
    const corps = await (await cloture).json().catch(() => ({}));
    await p.waitForTimeout(1000);
    const messagesCloture = await fermerMessages(p);
    const statut = venteId ? q("SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "'") : '';
    ok('Clôture acceptée (net ' + net + ')', corps.success === true && statut === 'is_Closed', JSON.stringify({ corps: (corps.msg || ''), statut, messagesCloture }));

    /* stocks et bilan de la paire */
    const sb = stock(P.b), sd = stock(P.d);
    ok('Stocks après la vente : boîte 1 -> 0, détail 5 + 10 - 12 = 3', sb === '0' && sd === '3', 'boîte ' + sb + ', détail ' + sd);
    const deco = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER) ORDER BY int_NUMBER), '') FROM t_deconditionnement WHERE lg_FAMILLE_ID IN ('" + P.b + "', '" + P.d + "') AND dt_CREATED >= '" + D.DEBUT + "'");
    ok('Bilan : un déconditionnement de 1 boîte et un de 10 détails, rien d\'autre', deco === P.b + ':1,' + P.d + ':10', deco);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { A.nettoyer(); } catch (e) { ok('Nettoyage des ventes', false, e.message); }
    ok('Nettoyage : paire remise à l\'identique (fiches, stocks, mouvements, traces)', sauve.remettre());
  }
  process.exit(A.bilan() ? 1 : 0);
})();
