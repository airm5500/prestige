/* SCAN EN VENTE, ECRAN QUITTE AVANT LA REPONSE (journal appaul du 29/11, A29-1 : 3 fois sur CAISSE44).
 *
 * « TypeError » dans VenteCtr.updateStockField : la vendeuse scanne un produit, la recherche (vente/findone) est lente,
 * elle revient au menu ; la reponse arrive ensuite et la fonction de succes de checkDouchette remplit les champs d'un
 * ecran de vente ferme (stock, emplacement, peremption, quantite).
 * Parcours par les vues (admin) : SERVICE CLIENT > Ventes > Nouvelle vente, un vrai code (CIP) tape dans « Produit » puis
 * Entree, comme une douchette ; la reponse de vente/findone est retenue 8 s ; pendant ce temps, l'icone « Accueil » de
 * l'en-tete. On attend la reponse :
 *  - aucune erreur JavaScript ;
 *  - l'accueil reste affiche, sans message d'erreur ;
 *  - aucune vente creee par la reponse tardive (t_preenregistrement inchange).
 * Puis on rouvre une vente et on scanne le meme code sans retard : le produit est toujours trouve (pas de regression).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, texteMessage, repondre } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const CIP = q("SELECT f.int_CIP FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 5 AND LENGTH(f.int_CIP) = 7 LIMIT 1");
const PRODUIT = 'doventemanager #contenu [xtype=fieldcontainer] #produit';
const compte = () => q('SELECT COUNT(*) FROM t_preenregistrement');

(async () => {
  const ventesCreees = [];
  const avant = compte();
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  const ouvrirVente = async () => {
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await cliquer(p, 'cloturerventemanager #addBtn');
    await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), PRODUIT, { timeout: 60000 });
    await p.waitForTimeout(1500);
  };
  const scanner = async (texte) => {
    await cliquer(p, PRODUIT);
    await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
    await p.keyboard.type(texte, { delay: 5 });
    await p.keyboard.press('Enter');
  };
  const venteEnCours = () => p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID; });
  try {
    ok('Précondition : un produit en stock avec un code à 7 chiffres', !!CIP, CIP);
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirVente();
    let retenir = true, rendue = null;
    const reponse = new Promise((fin) => { rendue = fin; });
    await p.route('**/api/v1/vente/findone/**', async (route) => {
      if (!retenir) { return route.continue(); }
      try {
        const r = await route.fetch(); await new Promise((x) => setTimeout(x, 8000));
        await route.fulfill({ response: r });
      } catch (e) { console.log('reponse non rendue : ' + e.message.split(/\r?\n/)[0]); }
      rendue();
    });
    const demande = p.waitForRequest((r) => /vente\/findone\//.test(r.url()), { timeout: 30000 });
    await scanner(CIP);
    await demande;
    /* recherche en cours : retour a l'accueil par l'icone de l'en-tete */
    await p.click('.hdr-metro');
    await p.waitForFunction(() => Ext.ComponentQuery.query('doventemanager').filter((x) => !x.isDestroyed).length === 0, null, { timeout: 30000 }).catch(() => {});
    const ferme = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager').filter((x) => !x.isDestroyed).length);
    ok('Précondition : l\'écran de vente est fermé avant la réponse', ferme === 0, ferme);
    const arrivee = await Promise.race([reponse.then(() => true), new Promise((x) => setTimeout(() => x(false), 60000))]);
    ok('La réponse de vente/findone arrive après le changement d\'écran', arrivee);
    await p.waitForTimeout(2500);
    ok('Vente quittée avant la réponse : aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
    const message = await texteMessage(p);
    ok('Aucun message d\'erreur affiché', !/erreur|pas pu/i.test(message || ''), message);
    const id = await venteEnCours();
    if (id) { ventesCreees.push(id); }
    ok('La réponse tardive ne crée aucune vente', compte() === avant && !id, avant + ' → ' + compte() + ' ' + (id || ''));

    /* sans retard : le scan trouve et ajoute toujours le produit */
    retenir = false;
    erreurs.length = 0;
    for (let i = 0; i < 3 && await texteMessage(p); i++) { await repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(300); }
    await ouvrirVente();
    await scanner(CIP);
    await p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID; }, null, { timeout: 20000 }).catch(() => {});
    const id2 = await venteEnCours();
    if (id2) { ventesCreees.push(id2); }
    ok('Sans retard, le produit scanné est ajouté à la vente', !!id2, id2);
    ok('Sans retard : aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    for (const id of ventesCreees) {
      await p.evaluate((id) => fetch('../api/v1/ventestats/remove/' + id, { method: 'POST' }).then((r) => r.status), id).catch(() => 0);
    }
    await b.close();
    ok('Ventes d\'essai retirées', compte() === avant, avant + ' → ' + compte());
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
