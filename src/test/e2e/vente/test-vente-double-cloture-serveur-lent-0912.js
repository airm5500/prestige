/* DOUBLE DEMANDE DE CLOTURE QUAND LE SERVEUR EST LENT (support moaye du 09/12).
 *
 * Constat : le journal de moaye porte une dizaine de « Double demande de cloture sur la vente ... » le 09/12 : le
 * serveur recoit une seconde cloture pour une vente deja encaissee. Le bouton « Terminer » est grise et l'ecran tient un
 * verrou (prendreVerrouCloture) ; le test du 05/12 (test-vente-entree-apres-validation-0512) couvre les Entree de trop
 * avec un serveur rapide. Ce test joue le cas de moaye : la reponse de cloture met plusieurs secondes a revenir.
 *
 * Geste : validation par Entree sur « montant recu », puis Entree toutes les 150 ms (touche tenue, douchette, caissiere
 * qui insiste) pendant l'attente ET au retour de la reponse, avant la question du ticket. Delai de la reponse retenu
 * par le navigateur (le serveur traite la cloture tout de suite) : 1, 3 et 6 s, produits et quantites differents.
 * Controles par cas : une seule demande de cloture partie du poste ; aucune « Double demande de cloture » au journal du
 * serveur ; vente close une fois (1 reglement, 1 recette, 1 transaction) ; stock = avant - quantite ; aucune erreur JS.
 * Lancement : BASE=http://localhost:10090/prestige PAYARA_DOMAINE=domain3 node src/test/e2e/vente/test-vente-double-cloture-serveur-lent-0912.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const fs = require('fs');
const { ok, q } = C;
const vues = L.vues;

const RECU = 'doventemanager #contenu #montantRecu';
const NET = 'doventemanager #contenu #montantNet';
const QTE = 'doventemanager #contenu [xtype=fieldcontainer] #qtyField';
const JOURNAL = `D:/payara5/payara5/glassfish/domains/${process.env.PAYARA_DOMAINE || 'domain3'}/logs/server.log`;
const doubles = () => { try { return (fs.readFileSync(JOURNAL, 'utf8').match(/Double demande de cloture sur la vente/g) || []).length; } catch (e) { return -1; } };

const stock = (id) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${id}' AND lg_EMPLACEMENT_ID = '1'`));
const bilan = (id) => q(`SELECT CONCAT_WS('|', p.str_STATUT,
  (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM t_recettes x WHERE x.str_REF_FACTURE = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM mvttransaction m WHERE m.vente_id = p.lg_PREENREGISTREMENT_ID))
  FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`);

async function taper(p, sel, texte) {
  await vues.cliquer(p, sel);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(texte, { delay: 15 });
}

async function ajouter(p, cip, qte) {
  await taper(p, L.CHAMP_PRODUIT, cip);
  await p.locator('.x-boundlist-item:visible').filter({ hasText: cip }).first().click();
  await p.waitForFunction((s) => { const f = Ext.ComponentQuery.query(s)[0]; return f && document.activeElement === f.inputEl.dom; }, QTE, { timeout: 15000 }).catch(() => {});
  await vues.cliquer(p, QTE);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
  const r = p.waitForResponse((x) => /\/vente\/add\/(vno|item)/.test(x.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await r;
  await p.waitForTimeout(1500);
  for (let i = 0; i < 3 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); }
}

(async () => {
  let sess;
  try {
    C.ouvrirCaisse();
    const P = [0, 1, 2].map((i) => L.produitSimple(200 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : trois produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 3 && cips.every(Boolean), cips.join(','));
    ok('Précondition : journal du serveur lisible', doubles() >= 0, JOURNAL);
    C.parametre('VENTE_EFFET_CHARGEMENT', process.env.MODE || 'mieux');
    C.parametre('KEY_IMPRIMER_TICKET_CAISSE', process.env.QUESTION || '1'); // question « Imprimer le ticket ? » (moaye : 1)
    sess = await C.connecter();
    const { p } = sess;
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });

    let delai = 0;
    await p.route(/\/api\/v1\/vente\/cloturer\//, async (route) => {
      const rep = await route.fetch(); // le serveur cloture tout de suite ; seule la reponse tarde
      await new Promise((r) => setTimeout(r, delai));
      await route.fulfill({ response: rep });
    });

    for (const [k, qte, ms] of [[0, 1, 1000], [1, 2, 3000], [2, 3, 6000]]) {
      const nom = `Réponse de clôture en ${ms / 1000} s, quantité ${qte}`;
      delai = ms;
      await L.nouvelleVente(p);
      const avant = stock(P[k].id);
      await ajouter(p, cips[k], qte);
      const id = await L.venteCourante(p);
      L.noterVente(id);
      await p.keyboard.press('Enter'); // champ produit vide : net
      await p.waitForTimeout(1500);
      await vues.cliquer(p, RECU);
      await p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr'); return c.netAmountToPay && !c.toRecalculate; }, null, { timeout: 15000 }).catch(() => {});
      const net = await p.evaluate((s) => Number(String(Ext.ComponentQuery.query(s)[0].getValue()).replace(/\D/g, '')), NET);
      await taper(p, RECU, String(net));
      await p.waitForTimeout(600);
      const demandes = [];
      const ecoute = (x) => { if (/\/vente\/cloturer\//.test(x.url())) { demandes.push(x.url()); } };
      p.on('request', ecoute);
      const doublesAvant = doubles();
      if (process.env.GESTE === 'apres') {
        // plaque / moaye : un Entree juste au retour de la reponse, avant que la question prenne le curseur
        const retour = p.waitForResponse((x) => /\/vente\/cloturer\//.test(x.url()), { timeout: 60000 });
        await p.keyboard.press('Enter'); // validation
        await retour;
        for (let i = 0; i < 3; i++) { await p.keyboard.press('Enter'); await p.waitForTimeout(30); }
      } else {
        await p.keyboard.press('Enter'); // validation
        const fin = Date.now() + ms + 2500; // pendant l'attente, au retour de la reponse, et un peu apres
        while (Date.now() < fin) { await p.waitForTimeout(150); await p.keyboard.press('Enter'); }
      }
      await p.waitForTimeout(3000);
      p.off('request', ecoute);
      for (let i = 0; i < 4 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => vues.repondre(p, 'ok').catch(() => {})); await p.waitForTimeout(500); }
      const b = bilan(id).split('|');
      ok(`${nom} : une seule demande de clôture partie du poste`, demandes.length === 1, `${demandes.length} demande(s)`);
      ok(`${nom} : aucune « Double demande de clôture » au journal du serveur`, doubles() === doublesAvant, `${doubles() - doublesAvant} de plus`);
      ok(`${nom} : vente close une fois (1 règlement, 1 recette, 1 transaction)`, b[0] === 'is_Closed' && b[1] === '1' && b[2] === '1' && b[3] === '1', b.join('|'));
      ok(`${nom} : stock = avant - ${qte}`, stock(P[k].id) === avant - qte, `${avant} -> ${stock(P[k].id)}`);
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || String(e));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
