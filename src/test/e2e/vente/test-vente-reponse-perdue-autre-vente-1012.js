/* REPONSE DE CLOTURE PERDUE PENDANT QU'UNE AUTRE VENTE EST A L'ECRAN (retour de Codex, point 16, 10/12).
 *
 * Defaut ancien : quand la reponse de cloture de la vente A se perd (reseau coupe, delai depasse), l'ecran verifie
 * aupres du serveur puis enchaine sur A. Il ne regardait que si un ecran de vente etait ouvert, pas QUELLE vente il
 * montre. Si la caissiere a quitte l'ecran et ouvert une vente B pendant l'attente, « Voulez-vous reessayer ? »
 * relancait une cloture de A depuis l'ecran de B (vente A mise en attente entre-temps), puis la suite de A remettait
 * l'ecran de B a zero. Quand le serveur a deja encaisse A, la caissiere ne peut pas quitter : « Mettre en attente »
 * est refuse (« Cette vente est deja cloturee ») et l'ecran reste sur A (sonde du 10/12) ; ce cas n'est pas joue.
 *
 * Geste joue (copie moaye, attente « mieux », question d'impression a 1) : vente A validee par Entree ; la demande de
 * cloture n'arrive pas (retenue puis perdue) ; la caissiere ouvre une nouvelle vente par le menu (« Quitter la vente
 * en cours ? », mettre en attente) et y tape un article ; la demande de A se perd.
 * Controles (cas 2) : B reste a l'ecran avec sa ligne et n'est pas cloturee ; aucune question d'impression ni
 * « reessayer » pour A sur l'ecran de B, un message dit que A n'a pas ete enregistree ; aucune demande de cloture
 * partie apres la perte ; A pas encaissee (elle reste en attente) ; aucune erreur JS.
 * Non-regression, A restee a l'ecran : cas 3, A encaissee, la question d'impression de A est posee et l'ecran est remis
 * a zero ; cas 4, demande perdue, « reessayer ? » est propose, « Oui » renvoie A une fois et A est encaissee une fois.
 * Lancement : BASE=http://localhost:12080/prestige DB_TEST=moaye E2E_BASE_LIBRE=1 node src/test/e2e/vente/test-vente-reponse-perdue-autre-vente-1012.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = A;
const vues = L.vues;

const RECU = 'doventemanager #contenu #montantRecu';
const bilan = (id) => q(`SELECT CONCAT_WS('|', p.str_STATUT,
  (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM mvttransaction m WHERE m.vente_id = p.lg_PREENREGISTREMENT_ID))
  FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`);
const lignesGrille = (p) => p.evaluate(() => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
  return g ? g.getStore().getCount() : -1; });

async function preparerA(p, cip) {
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

async function jouer(p, nom, cipA, cipB, serveurRecoit) {
  let lacher;
  const lache = new Promise((r) => { lacher = r; });
  await p.route(/\/api\/v1\/vente\/cloturer\//, async (route) => {
    if (serveurRecoit) { await route.fetch().catch(() => {}); } // le serveur encaisse A ; seule la reponse se perd
    await lache;
    await route.abort('failed');
  });
  const idA = await preparerA(p, cipA);
  const demande = p.waitForRequest((x) => /\/vente\/cloturer\//.test(x.url()), { timeout: 30000 });
  await vues.cliquer(p, RECU);
  await p.keyboard.press('Enter');
  await demande;
  await p.waitForTimeout(serveurRecoit ? 2500 : 800);
  /* la caissiere passe a la vente suivante pendant l'attente */
  await L.nouvelleVente(p);
  await L.taperArticle(p, cipB);
  const idB = await L.venteCourante(p);
  L.noterVente(idB);
  const lignesAvant = await lignesGrille(p);
  let apres = 0;
  const compter = (x) => { if (/\/vente\/cloturer\//.test(x.url())) { apres++; } };
  p.on('request', compter);
  lacher();
  await p.waitForTimeout(12000); // verification : 3 essais a 2,5 s
  const messages = [];
  for (let i = 0; i < 4; i++) {
    const m = await vues.texteMessage(p);
    if (!m) { break; }
    messages.push(m.replace(/\s+/g, ' ').trim());
    await vues.repondre(p, /réessayer/i.test(m) ? 'yes' : (/imprimer/i.test(m) ? 'no' : 'ok')).catch(() => {});
    await p.waitForTimeout(2500);
  }
  p.off('request', compter);
  await p.unroute(/\/api\/v1\/vente\/cloturer\//);
  const courante = await L.venteCourante(p);
  const lignesApres = await lignesGrille(p);
  const statutB = q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${idB}'`);
  ok(`${nom} : précondition, vente B à l'écran avec sa ligne avant la perte de la réponse`, lignesAvant === 1 && idB && idB !== idA, `${lignesAvant} ligne(s)`);
  ok(`${nom} : B reste à l'écran avec sa ligne`, courante === idB && lignesApres === 1, `courante ${courante === idB ? 'B' : courante}, ${lignesApres} ligne(s)`);
  ok(`${nom} : B n'est pas clôturée`, statutB !== 'is_Closed', statutB);
  ok(`${nom} : ni question d'impression ni « réessayer » pour A sur l'écran de B`, !messages.some((m) => /imprimer le ticket|réessayer/i.test(m)), messages.join(' / '));
  ok(`${nom} : un message dit ce qu'il est advenu de A`, messages.some((m) => (serveurRecoit ? /bien été enregistrée/i : /pas été enregistrée/i).test(m)), messages.join(' / '));
  ok(`${nom} : aucune demande de clôture partie après la perte`, apres === 0, apres + ' demande(s)');
  const b = bilan(idA).split('|');
  ok(`${nom} : A ${serveurRecoit ? 'encaissée une fois' : 'pas encaissée'}`, serveurRecoit ? (b[0] === 'is_Closed' && b[1] === '1' && b[2] === '1') : (b[0] !== 'is_Closed' && b[2] === '0'), b.join('|'));
}

async function resteSurA(p, nom, cipA, serveurRecoit) {
  let lacher;
  const lache = new Promise((r) => { lacher = r; });
  let premier = true;
  await p.route(/\/api\/v1\/vente\/cloturer\//, async (route) => {
    if (!premier) { await route.continue(); return; } // reprise : le reseau est revenu
    premier = false;
    if (serveurRecoit) { await route.fetch().catch(() => {}); }
    await lache;
    await route.abort('failed');
  });
  const idA = await preparerA(p, cipA);
  const demandes = [];
  const compter = (x) => { if (/\/vente\/cloturer\//.test(x.url())) { demandes.push(x.url()); } };
  p.on('request', compter);
  await vues.cliquer(p, RECU);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(serveurRecoit ? 2500 : 800);
  lacher();
  await p.waitForTimeout(12000);
  const messages = [];
  for (let i = 0; i < 5; i++) {
    const m = await vues.texteMessage(p);
    if (!m) { break; }
    messages.push(m.replace(/\s+/g, ' ').trim());
    await vues.repondre(p, /réessayer/i.test(m) ? 'yes' : (/imprimer/i.test(m) ? 'no' : 'ok')).catch(() => {});
    await p.waitForTimeout(3000);
  }
  p.off('request', compter);
  await p.unroute(/\/api\/v1\/vente\/cloturer\//);
  const b = bilan(idA).split('|');
  if (serveurRecoit) {
    ok(`${nom} : question d'impression de A posée`, messages.some((m) => /imprimer le ticket/i.test(m)), messages.join(' / '));
    ok(`${nom} : une seule demande de clôture`, demandes.length === 1, demandes.length + ' demande(s)');
  } else {
    ok(`${nom} : « réessayer ? » proposé pour A`, messages.some((m) => /réessayer/i.test(m)), messages.join(' / '));
    ok(`${nom} : « Oui » renvoie A une fois (deux demandes en tout)`, demandes.length === 2, demandes.length + ' demande(s)');
  }
  ok(`${nom} : A encaissée une fois`, b[0] === 'is_Closed' && b[1] === '1' && b[2] === '1', b.join('|'));
  ok(`${nom} : écran remis à zéro après A`, !(await L.venteCourante(p)), String(await L.venteCourante(p)));
}

(async () => {
  let sess;
  try {
    A.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4, 5].map((i) => L.produitSimple(400 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : six produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 6 && cips.every(Boolean), cips.join(','));
    A.parametre('VENTE_EFFET_CHARGEMENT', 'mieux');
    A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '1');
    sess = await L.connecterEtOuvrirVente();
    const { p } = sess;
    await p.route('**/api/v1/vente/ticket/vo', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
    await jouer(p, 'Cas 2, demande de A perdue', cips[2], cips[3], false);
    await resteSurA(p, 'Cas 3, A encaissée, réponse perdue, A affichée', cips[4], true);
    await resteSurA(p, 'Cas 4, demande de A perdue, A affichée', cips[5], false);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || String(e));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
