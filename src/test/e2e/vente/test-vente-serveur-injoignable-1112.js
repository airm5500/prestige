/* CLOTURE PENDANT UNE COUPURE DU SERVEUR (support appaul du 11/12, coupure de courant du 10/12 a 09:01).
 *
 * Defaut ancien : quand la reponse de cloture se perd, l'ecran demande au serveur si la vente est passee, trois fois
 * a 2,5 s d'intervalle. Si le serveur est encore coupe (3 min le 10/12), il abandonne et affiche « Ne revalidez pas
 * cette vente : verifiez dans les ventes terminees » : la caissiere ne sait pas si la vente est passee, et la tentation
 * est de la ressaisir (double encaissement si elle etait passee). Et si le poste est relance (page rechargee, PC
 * redemarre), plus personne ne sait qu'une cloture etait en suspens.
 *
 * Attendu (points 2 et 3) :
 *  - l'ecran attend le retour du serveur au lieu d'abandonner, puis enchaine comme d'habitude : question d'impression
 *    si la vente est passee, « reessayer ? » sinon ;
 *  - la vente en cours de cloture est notee sur le poste ; a la reouverture de l'ecran de vente (apres un
 *    rechargement), l'ecran verifie et dit ce qu'il en est (« La vente ... a bien ete enregistree » ou « ... n'a pas
 *    ete enregistree »), une seule fois.
 *
 * Geste joue (copie moaye, attente « mieux », question d'impression a 1) : vente validee par Entree ; la reponse de
 * cloture se perd ; le serveur reste injoignable (statut refuse) 25 s, puis revient.
 *  Cas 1 : serveur a encaisse ; cas 2 : demande perdue (rien encaisse) ; cas 3 et 4 : idem, mais le poste est relance
 *  pendant la coupure (page rechargee), puis l'ecran de vente est rouvert ; cas 5 : cloture normale, aucune trace.
 * Controles : messages, nombre de demandes de cloture, bilan en base (statut, reglements, mouvements), ecran remis a
 * zero, trace du poste effacee, aucune erreur JS.
 * Lancement : BASE=http://localhost:12080/prestige DB_TEST=moaye E2E_BASE_LIBRE=1 node src/test/e2e/vente/test-vente-serveur-injoignable-1112.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = A;
const vues = L.vues;

const RECU = 'doventemanager #contenu #montantRecu';
const COUPURE_MS = 25000;
const CLE = 'prestigeClotureEnSuspens';
const bilan = (id) => q(`SELECT CONCAT_WS('|', p.str_STATUT,
  (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM mvttransaction m WHERE m.vente_id = p.lg_PREENREGISTREMENT_ID))
  FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`);
const refDe = (id) => q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const trace = (p) => p.evaluate((c) => window.localStorage.getItem(c), CLE);

async function preparer(p, cip) {
  await L.nouvelleVente(p);
  await L.taperArticle(p, cip);
  const id = await L.venteCourante(p);
  L.noterVente(id);
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
  await p.waitForTimeout(1200);
  if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); }
  const r = await L.rail(p);
  await vues.cliquer(p, RECU);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(r.net.valeur), { delay: 30 });
  await p.waitForTimeout(500);
  return id;
}

/* lit les fenetres successives et y repond comme la caissiere : Oui a « reessayer », Non au ticket, OK sinon */
async function lireMessages(p, max, pause) {
  const messages = [];
  for (let i = 0; i < max; i++) {
    const m = await vues.texteMessage(p);
    if (!m) { break; }
    messages.push(m.replace(/\s+/g, ' ').trim());
    if (/Serveur injoignable/i.test(m)) { break; } // attente en cours : on ne la ferme pas
    await vues.repondre(p, /réessayer/i.test(m) ? 'yes' : (/imprimer/i.test(m) ? 'no' : 'ok')).catch(() => {});
    await p.waitForTimeout(pause);
  }
  return messages;
}

/* coupe : la demande de cloture part (le serveur l'encaisse ou non), sa reponse se perd, statut refuse */
async function couper(p, serveurRecoit) {
  const etat = { coupe: true, premier: true, demandes: 0 };
  await p.route(/\/api\/v1\/vente\/cloturer\//, async (route) => {
    etat.demandes++;
    if (!etat.premier) { await route.continue(); return; } // reprise apres retour du serveur
    etat.premier = false;
    if (serveurRecoit) { await route.fetch().catch(() => {}); }
    await route.abort('failed');
  });
  await p.route(/\/api\/v1\/vente\/statut\//, (route) => (etat.coupe ? route.abort('failed') : route.continue()));
  return etat;
}
async function retablir(p) {
  await p.unroute(/\/api\/v1\/vente\/cloturer\//);
  await p.unroute(/\/api\/v1\/vente\/statut\//);
}

async function attendreServeur(p, nom, cip, serveurRecoit) {
  const etat = await couper(p, serveurRecoit);
  const id = await preparer(p, cip);
  await vues.cliquer(p, RECU);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(COUPURE_MS);
  const pendant = await lireMessages(p, 2, 500);
  const tracePendant = await trace(p);
  etat.coupe = false; // le serveur revient
  await p.waitForTimeout(12000);
  const apres = await lireMessages(p, 5, 3000);
  await retablir(p);
  const b = bilan(id).split('|');
  const tous = pendant.concat(apres);
  ok(`${nom} : pendant la coupure, pas de renvoi aux ventes terminées`, !tous.some((m) => /Ne revalidez pas/i.test(m)), tous.join(' / '));
  ok(`${nom} : pendant la coupure, l'écran dit qu'il attend le serveur`, pendant.some((m) => /Serveur injoignable/i.test(m)), pendant.join(' / '));
  ok(`${nom} : pendant la coupure, la vente est notée sur le poste`, !!tracePendant && tracePendant.indexOf(id) >= 0, String(tracePendant));
  if (serveurRecoit) {
    ok(`${nom} : au retour du serveur, question d'impression posée`, apres.some((m) => /imprimer le ticket/i.test(m)), apres.join(' / '));
    ok(`${nom} : une seule demande de clôture`, etat.demandes === 1, etat.demandes + ' demande(s)');
  } else {
    ok(`${nom} : au retour du serveur, « réessayer ? » proposé`, apres.some((m) => /réessayer/i.test(m)), apres.join(' / '));
    ok(`${nom} : « Oui » renvoie la vente une fois (deux demandes en tout)`, etat.demandes === 2, etat.demandes + ' demande(s)');
  }
  ok(`${nom} : vente encaissée une fois`, b[0] === 'is_Closed' && b[1] === '1' && b[2] === '1', b.join('|'));
  ok(`${nom} : écran remis à zéro`, !(await L.venteCourante(p)), String(await L.venteCourante(p)));
  ok(`${nom} : trace du poste effacée`, !(await trace(p)), String(await trace(p)));
}

async function posteRelance(p, nom, cip, serveurRecoit) {
  const etat = await couper(p, serveurRecoit);
  const id = await preparer(p, cip);
  await vues.cliquer(p, RECU);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(12000);
  /* le poste est relance pendant la coupure ; le serveur revient ensuite */
  await retablir(p);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  const traceAvant = await trace(p);
  await L.ouvrirEcran(p, 'cloturerventemanager');
  await p.waitForTimeout(1500);
  await vues.cliquer(p, 'cloturerventemanager #addBtn');
  await p.waitForTimeout(6000);
  const messages = await lireMessages(p, 3, 1500);
  const b = bilan(id).split('|');
  const ref = refDe(id); // numero definitif : une vente recoit son numero a la cloture
  ok(`${nom} : précondition, la vente était notée sur le poste avant la relance`, !!traceAvant && traceAvant.indexOf(id) >= 0, String(traceAvant));
  const attendu = serveurRecoit ? /bien été enregistrée/i : /pas été enregistrée/i;
  ok(`${nom} : à la réouverture, l'écran dit ce qu'il est advenu de la vente ${ref}`, messages.some((m) => attendu.test(m) && m.indexOf(ref) >= 0), messages.join(' / '));
  ok(`${nom} : trace du poste effacée après l'information`, !(await trace(p)), String(await trace(p)));
  ok(`${nom} : bilan en base ${serveurRecoit ? 'encaissée une fois' : 'pas encaissée'}`, serveurRecoit ? (b[0] === 'is_Closed' && b[1] === '1' && b[2] === '1') : (b[0] !== 'is_Closed' && b[2] === '0'), b.join('|'));
  ok(`${nom} : une seule demande de clôture`, etat.demandes === 1, etat.demandes + ' demande(s)');
  /* seconde ouverture : rien a redire */
  await L.nouvelleVente(p);
  await p.waitForTimeout(4000);
  const encore = await lireMessages(p, 2, 1000);
  ok(`${nom} : à l'ouverture suivante, plus aucun message`, !encore.some((m) => /enregistrée/i.test(m)), encore.join(' / '));
}

/* Cas 6 (retour de Codex, point 19 : « la trace de B ecrase celle de A ») : la vente A attend sa reponse ; la
 * caissiere passe a la vente B (A mise en attente) et la valide ; le poste est relance avant que la demande de A
 * n'aboutisse. Constat : tant que A attend, le verrou de cloture refuse B (aucune demande ne part), donc la trace de A
 * n'est jamais ecrasee ; a la reouverture, l'ecran dit ce qu'il est advenu de A. */
async function deuxVentesPuisRelance(p, nom, cipA, cipB) {
  let premier = true;
  await p.route(/\/api\/v1\/vente\/cloturer\//, async (route) => {
    if (!premier) { await route.continue(); return; } // B passe normalement
    premier = false;
    await new Promise(() => {}); // la demande de A reste sans reponse jusqu'a la relance
  });
  const idA = await preparer(p, cipA);
  await vues.cliquer(p, RECU);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(1500);
  const idB = await preparer(p, cipB); // nouvelle vente par le menu : A est mise en attente
  await vues.cliquer(p, RECU);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(4000);
  await lireMessages(p, 3, 2000);
  const traceAvant = await trace(p);
  await p.unroute(/\/api\/v1\/vente\/cloturer\//);
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  await L.ouvrirEcran(p, 'cloturerventemanager');
  await p.waitForTimeout(1500);
  await vues.cliquer(p, 'cloturerventemanager #addBtn');
  await p.waitForTimeout(6000);
  const messages = await lireMessages(p, 3, 1500);
  const refA = refDe(idA);
  const bA = bilan(idA).split('|');
  const bB = bilan(idB).split('|');
  ok(`${nom} : B pas encaissée tant que A attend (verrou de clôture)`, bB[0] !== 'is_Closed' && bB[2] === '0', bB.join('|'));
  ok(`${nom} : A pas encaissée`, bA[0] !== 'is_Closed' && bA[2] === '0', bA.join('|'));
  ok(`${nom} : la trace de A survit à la clôture de B`, !!traceAvant && traceAvant.indexOf(idA) >= 0 && traceAvant.indexOf(idB) < 0, String(traceAvant));
  ok(`${nom} : à la réouverture, l'écran dit que A (${refA}) n'a pas été enregistrée`, messages.some((m) => /pas été enregistrée/i.test(m) && m.indexOf(refA) >= 0), messages.join(' / '));
  ok(`${nom} : trace du poste effacée après l'information`, !(await trace(p)), String(await trace(p)));
}

async function clotureNormale(p, nom, cip) {
  const id = await preparer(p, cip);
  let tracePendant = null;
  await p.route(/\/api\/v1\/vente\/cloturer\//, async (route) => {
    tracePendant = await trace(p).catch(() => null);
    await route.continue();
  });
  await vues.cliquer(p, RECU);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(4000);
  const messages = await lireMessages(p, 3, 2500);
  await p.unroute(/\/api\/v1\/vente\/cloturer\//);
  const b = bilan(id).split('|');
  ok(`${nom} : question d'impression posée`, messages.some((m) => /imprimer le ticket/i.test(m)), messages.join(' / '));
  ok(`${nom} : vente notée sur le poste pendant l'envoi`, !!tracePendant && tracePendant.indexOf(id) >= 0, String(tracePendant));
  ok(`${nom} : trace effacée après la réponse`, !(await trace(p)), String(await trace(p)));
  ok(`${nom} : vente encaissée une fois`, b[0] === 'is_Closed' && b[1] === '1' && b[2] === '1', b.join('|'));
}

(async () => {
  let sess;
  try {
    A.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4, 5, 6].map((i) => L.produitSimple(420 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : sept produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 7 && cips.every(Boolean), cips.join(','));
    A.parametre('VENTE_EFFET_CHARGEMENT', 'mieux');
    A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '1');
    sess = await L.connecterEtOuvrirVente();
    const { p } = sess;
    await p.route('**/api/v1/vente/ticket/vo', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
    await p.evaluate((c) => window.localStorage.removeItem(c), CLE);
    await clotureNormale(p, 'Cas 5, clôture normale', cips[4]);
    await attendreServeur(p, 'Cas 1, serveur coupé, vente encaissée', cips[0], true);
    await attendreServeur(p, 'Cas 2, serveur coupé, demande perdue', cips[1], false);
    await posteRelance(p, 'Cas 3, poste relancé, vente encaissée', cips[2], true);
    await posteRelance(p, 'Cas 4, poste relancé, demande perdue', cips[3], false);
    await deuxVentesPuisRelance(p, 'Cas 6, vente A en suspens puis vente B, poste relancé', cips[5], cips[6]);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || String(e));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
