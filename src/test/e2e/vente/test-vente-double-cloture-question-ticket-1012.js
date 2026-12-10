/* DOUBLE DEMANDE DE CLOTURE AVEC LA QUESTION « IMPRIMER LE TICKET ? » (support plaque et moaye du 09/12).
 *
 * Constat : depuis la version du 06/12, plaque (58 cas) et moaye (76 cas) recoivent des « Double demande de cloture
 * sur une meme vente » ; capitale, meme version mais sans la question d'impression (KEY_IMPRIMER_TICKET_CAISSE = 0),
 * n'en a aucune ; la version du 30/11 n'en produisait pas. Depuis le 06/12, l'attente de la cloture n'est plus une
 * fenetre modale (VENTE_EFFET_CHARGEMENT = mieux) : le curseur reste dans « Montant recu ». Au retour de la cloture
 * l'ecran rend son verrou, puis pose la question ; la vente reste a l'ecran jusqu'a la reponse. Un Entree qui arrive
 * dans « Montant recu » a ce moment revalide la vente : une seconde demande part.
 *
 * Geste joue (clavier reel) : montant recu tape, validation par Entree, puis Entree en rafale (touche tenue,
 * Entree de la douchette) jusqu'a 400 ms apres l'apparition de la question ; reponse « Non » a la question.
 * Cas : comptant et assurance ; question a 1 en mode mieux, simple et actuel ; question a 0 ; quantites et produits
 * differents. Controles : une seule demande de cloture partie du poste ; aucune « Double demande de cloture » au
 * journal du serveur ; vente close une fois (1 reglement, 1 recette, 1 transaction) ; stock = avant - quantite ;
 * ecran remis a zero (aucune vente ouverte) ; aucune erreur JS.
 * Lancement : BASE=http://localhost:10090/prestige PAYARA_DOMAINE=domain3 node src/test/e2e/vente/test-vente-double-cloture-question-ticket-1012.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const fs = require('fs');
const { ok, q } = A;
const vues = L.vues;

const RECU = 'doventemanager #contenu #montantRecu';
const JOURNAL = `D:/payara5/payara5/glassfish/domains/${process.env.PAYARA_DOMAINE || 'domain3'}/logs/server.log`;
const doubles = () => { try { return (fs.readFileSync(JOURNAL, 'utf8').match(/Double demande de cloture sur la vente/g) || []).length; } catch (e) { return -1; } };
const stock = (id) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${id}' AND lg_EMPLACEMENT_ID = '1'`));
const bilan = (id) => q(`SELECT CONCAT_WS('|', p.str_STATUT,
  (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM t_recettes x WHERE x.str_REF_FACTURE = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM mvttransaction m WHERE m.vente_id = p.lg_PREENREGISTREMENT_ID))
  FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`);

const questionVisible = (p) => p.evaluate(() => { const m = Ext.MessageBox; return !!(m && m.isVisible() && /imprimer le ticket/i.test(m.msg && m.msg.el ? m.msg.el.dom.textContent : '')); });

async function quantite(p, cipProduit, k) {
  await p.evaluate(([c, n]) => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
    const r = g.getStore().findRecord('intCIP', c, 0, false, true, true); const col = g.headerCt.getGridColumns().filter((x) => x.dataIndex === 'intQUANTITY')[0];
    const ed = g.editingPlugin || g.plugins.filter((x) => x.startEdit)[0]; ed.startEdit(r, col); }, [cipProduit, k]);
  await p.waitForTimeout(300);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(k), { delay: 40 });
  const r = p.waitForResponse((x) => /\/vente\/(update|item)/.test(x.url()), { timeout: 30000 }).catch(() => {});
  await p.keyboard.press('Enter');
  await r;
  await p.waitForTimeout(1200);
}

/* Validation par Entree dans « Montant recu », puis rafale d'Entree jusqu'a 400 ms apres la question. */
async function validerEnRafale(p) {
  const demandes = [];
  const ecoute = (x) => { if (/\/vente\/cloturer\//.test(x.url())) { demandes.push(x.url()); } };
  p.on('request', ecoute);
  await vues.cliquer(p, RECU);
  await p.keyboard.press('Enter');
  const fin = Date.now() + 20000;
  let vue = 0;
  while (Date.now() < fin) {
    await p.keyboard.press('Enter');
    await p.waitForTimeout(15);
    if (!vue && await questionVisible(p)) { vue = Date.now(); }
    if (vue && Date.now() - vue > 400) { break; }
    if (!vue && demandes.length && !(await p.evaluate(() => testextjs.app.getController('VenteCtr').getCurrent()))) { break; }
  }
  await p.waitForTimeout(2500);
  p.off('request', ecoute);
  for (let i = 0; i < 4 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => vues.repondre(p, 'ok').catch(() => {})); await p.waitForTimeout(500); }
  await p.waitForTimeout(800);
  return { demandes, question: !!vue };
}

async function verifier(p, nom, id, P, qte, avant, attendQuestion, res, doublesAvant) {
  const b = bilan(id).split('|');
  ok(`${nom} : une seule demande de clôture partie du poste`, res.demandes.length === 1, `${res.demandes.length} demande(s)`);
  ok(`${nom} : aucune « Double demande de clôture » au journal du serveur`, doubles() === doublesAvant, `${doubles() - doublesAvant} de plus`);
  ok(`${nom} : vente close une fois (1 règlement, 1 recette, 1 transaction)`, b[0] === 'is_Closed' && b[1] === '1' && b[2] === '1' && b[3] === '1', b.join('|'));
  ok(`${nom} : stock = avant - ${qte}`, stock(P.id) === avant - qte, `${avant} -> ${stock(P.id)}`);
  ok(`${nom} : question d'impression ${attendQuestion ? 'posée' : 'absente'}`, res.question === attendQuestion, String(res.question));
  ok(`${nom} : écran remis à zéro (aucune vente ouverte)`, !(await L.venteCourante(p)), String(await L.venteCourante(p)));
}

(async () => {
  let sess;
  try {
    A.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4].map((i) => L.produitSimple(300 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : cinq produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 5 && cips.every(Boolean), cips.join(','));
    ok('Précondition : journal du serveur lisible', doubles() >= 0, JOURNAL);
    sess = await L.connecterEtOuvrirVente();
    const { p, api } = sess;
    await p.route('**/api/v1/vente/ticket/vo', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));

    /* comptant : [produit, quantite, mode, question] */
    const cas = [[0, 1, 'mieux', '1'], [1, 2, 'simple', '1'], [2, 3, 'actuel', '1'], [3, 2, 'mieux', '0']];
    for (const [k, qte, mode, question] of cas) {
      const nom = `Comptant, attente ${mode}, question ${question}, quantité ${qte}`;
      A.parametre('VENTE_EFFET_CHARGEMENT', mode);
      A.parametre('KEY_IMPRIMER_TICKET_CAISSE', question);
      await L.nouvelleVente(p);
      const avant = stock(P[k].id);
      await L.taperArticle(p, cips[k]);
      if (qte > 1) { await quantite(p, cips[k], qte); }
      const id = await L.venteCourante(p);
      L.noterVente(id);
      const r = await L.rail(p);
      await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
      await p.waitForTimeout(1200);
      if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); }
      await vues.cliquer(p, RECU);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String((await L.rail(p)).net.valeur || r.net.valeur), { delay: 30 });
      await p.waitForTimeout(500);
      const doublesAvant = doubles();
      const res = await validerEnRafale(p);
      await verifier(p, nom, id, P[k], qte, avant, question === '1', res, doublesAvant);
    }

    /* assurance : question a 1, attente mieux */
    {
      A.parametre('VENTE_EFFET_CHARGEMENT', 'mieux');
      A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '1');
      const nomTp = 'DCQ1012';
      const TP = A.tiersPayant(nomTp, '1');
      await A.clientAssure(api, nomTp, [{ tp: TP, taux: 70 }]);
      await L.nouvelleVente(p);
      await L.passerEnAssurance(p);
      await L.choisirClient(p, L.MARQUE + ' ' + nomTp);
      await L.saisirBon(p, 1, L.MARQUE + '-BON-' + nomTp);
      const avant = stock(P[4].id);
      await L.taperArticle(p, cips[4]);
      await quantite(p, cips[4], 2);
      const id = await L.venteCourante(p);
      L.noterVente(id);
      const net = p.waitForResponse((x) => /\/vente\/net\/assurance/.test(x.url()), { timeout: 30000 }).catch(() => {});
      await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
      await net;
      await p.waitForTimeout(1200);
      if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); }
      const r = await L.rail(p);
      await vues.cliquer(p, RECU);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(r.net.valeur), { delay: 30 });
      await p.waitForTimeout(500);
      const doublesAvant = doubles();
      const res = await validerEnRafale(p);
      await verifier(p, 'Assurance, attente mieux, question 1, quantité 2', id, P[4], 2, avant, true, res, doublesAvant);
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || String(e));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
