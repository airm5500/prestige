/* J30-4 (journaux de la capitale du 30/11, 17 erreurs) : « json is undefined » dans l'ecran de vente.
 * Quand la relecture du classement des modes de reglement (type-reglements/client-requis et /mobile-money) expire,
 * la reponse n'a pas de texte : Ext.decode(undefined) rend undefined sans lever d'erreur, `json.success` leve alors
 * « json is undefined », la suite n'est jamais appelee et le choix du mode de reglement reste SANS EFFET.
 * Lieux : VenteCtr.chargerTypesClientRequis / chargerModesMobileMoney, et les memes dans VenteEnDepotCtr.
 *
 * Vrai chemin, ecran de vente au comptant :
 *  A. temoin : un mode cree par un autre poste pendant que la vente est ouverte ; la caissiere le choisit dans la liste
 *     « Type reglement » ; la relecture repond : le mode s'applique (montant recu a 0, modifiable).
 *  B. meme chose, mais les relectures restent sans reponse jusqu'au delai d'Ext.Ajax (30 s), comme a la capitale :
 *     aucune erreur JavaScript, le mode s'applique quand meme (classement de repli). Un mode autre que les especes
 *     demande un client a la cloture (regle existante) : la caissiere revient aux especes et cloture ; la vente ne
 *     reste pas bloquee par l'episode.
 *     Rapprochement : mode a l'ecran = vente_reglement.type_regelement = mvttransaction.typeReglementId ;
 *     montants : regle = net de la vente.
 *     Ancien code (01/12) : 4 erreurs « Cannot read properties of undefined (reading 'success') » (le « json is
 *     undefined » de Firefox), et l'ecran montre le nouveau mode alors que la vente garde les especes.
 *     Bilan : un seul reglement, un seul mouvement, stock du produit avant - quantite (2 produits, quantites 1 et 2).
 *  C. ouverture de l'ecran avec les deux chargements de depart en echec : aucune erreur JavaScript, et le repli
 *     historique reste en place (le cheque demande toujours un client, les especes non).
 * Donnees retirees a la fin (ventes, modes d'essai, stocks).
 * Lancement seul : node src/test/e2e/vente/test-mode-reglement-delai-j30-4.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q, exec, MARQUE } = C;
const vues = L.vues;
const COMBO = 'doventemanager #contenu [xtype=fieldset] [xtype=container] #typeReglement';
const MODES = [MARQUE + 'J304A', MARQUE + 'J304B'];
const RELECTURE = /\/api\/v1\/type-reglements\/(client-requis|mobile-money)/;

function retirerModes() {
  const noms = MODES.map((n) => "'" + n + "'").join(',');
  exec('DELETE FROM t_mode_reglement WHERE lg_TYPE_REGLEMENT_ID IN (SELECT lg_TYPE_REGLEMENT_ID FROM t_type_reglement WHERE str_NAME IN (' + noms + '));'
    + ' DELETE FROM t_mode_reglement WHERE str_NAME IN (' + noms + ');'
    + ' DELETE FROM t_type_reglement WHERE str_NAME IN (' + noms + ');');
}

/* mode cree par un autre poste (session a part), comme en officine pendant que la caisse est ouverte */
async function creerModeAilleurs(nom) {
  const s = await C.connecter();
  const r = await s.api('POST', '../api/v1/modereglement', { name: nom, mobileMoney: false, clientRequis: false });
  await s.b.close();
  return r.success ? String(r.id) : null;
}

const etatMode = (p) => p.evaluate((sel) => {
  const ctr = testextjs.app.getController('VenteCtr');
  const m = Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0];
  return { applique: ctr._appliedTypeReglement ? String(ctr._appliedTypeReglement) : null, relu: !!ctr._classementRelu,
    montant: m ? Number(String(m.getValue()).replace(/\D/g, '')) || 0 : null, lecture: m ? m.readOnly : null,
    combo: String(Ext.ComponentQuery.query(sel)[0].getValue()) };
}, COMBO);

/* « TERMINER LA VENTE » : montant recu tape (le net), puis le bouton ; reponse cloturer/vno */
async function terminer(p) {
  const net = await p.evaluate(() => testextjs.app.getController('VenteCtr').current.intPRICE);
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
    if (saisi === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(500);
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/(vno|assurance)/.test(x.url()), { timeout: 120000 });
  rep.catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const x = await Promise.race([rep, (async () => { for (let i = 0; i < 60; i++) { await p.waitForTimeout(1000); const m = await vues.texteMessage(p);
    if (m && !/patienter|imprimer/i.test(m)) { throw new Error('Message à la clôture : ' + m); } } throw new Error('Pas de réponse de clôture'); })()]);
  await p.waitForTimeout(1500);
  for (let i = 0; i < 5 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  return { http: x.status(), net };
}

(async () => {
  retirerModes();
  let sess = null;
  try {
    C.ouvrirCaisse();
    const P1 = L.produitSimple(41), P2 = L.produitSimple(42);
    const stockAvant = [C.stock(P1), C.stock(P2)];

    /* ---- A. temoin : la relecture repond ---- */
    sess = await C.connecter();
    let p = sess.p;
    await L.nouvelleVente(p);
    await L.taperArticle(p, L.cip(P1));
    L.noterVente(await L.venteCourante(p));
    const modeA = await creerModeAilleurs(MODES[0]);
    ok('A. Mode créé par un autre poste pendant la vente', !!modeA, modeA);
    await vues.choisir(p, COMBO, MODES[0]);
    await p.waitForTimeout(2500);
    const eA = await etatMode(p);
    ok('A. Relecture qui répond : le mode choisi s\'applique (montant reçu à 0, modifiable)', eA.applique === modeA && eA.montant === 0 && eA.lecture === false && !eA.relu, JSON.stringify(eA));
    ok('A. Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
    await sess.b.close(); sess = null;

    /* ---- B. les deux relectures restent sans reponse jusqu'au delai d'Ext.Ajax, comme a la capitale ---- */
    sess = await C.connecter();
    p = sess.p;
    await L.nouvelleVente(p);
    await L.taperArticle(p, L.cip(P1));
    await L.taperArticle(p, L.cip(P2));
    await L.taperArticle(p, L.cip(P2));
    const venteB = await L.venteCourante(p);
    L.noterVente(venteB);
    const modeB = await creerModeAilleurs(MODES[1]);
    let expirees = 0;
    const attente = await p.evaluate(() => Ext.Ajax.timeout);
    await p.route(RELECTURE, () => { expirees++; });
    await vues.choisir(p, COMBO, MODES[1]);
    await p.waitForTimeout(attente + 4000);
    const eB = await etatMode(p);
    ok('B. Précondition : les relectures sont restées sans réponse jusqu\'au délai (' + attente + ' ms)', expirees >= 2, expirees);
    ok('B. Relectures expirées : aucune erreur JavaScript (« json is undefined »)', sess.erreurs.length === 0, sess.erreurs.join(' | '));
    ok('B. Relectures expirées : le mode choisi s\'applique quand même (montant reçu à 0, modifiable)', eB.applique === modeB && eB.montant === 0 && eB.lecture === false && !eB.relu, JSON.stringify(eB));
    await p.unroute(RELECTURE);
    /* un mode autre que les especes demande un client a la cloture (regle existante) : la caissiere revient aux
       especes et termine ; la vente ne doit pas rester bloquee par l'episode */
    await vues.choisir(p, COMBO, 'Especes');
    await p.waitForTimeout(1500);
    const eB2 = await etatMode(p);
    const clo = await terminer(p);
    ok('B. Retour aux espèces puis clôture acceptée (200)', clo.http === 200, JSON.stringify(clo));
    const regl = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', type_regelement, montant) SEPARATOR ' ; '), 'aucun') FROM vente_reglement WHERE vente_id = '${venteB}'`);
    const mvt = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', IFNULL(typeReglementId, 'NULL'), montantRegle) SEPARATOR ' ; '), 'aucun') FROM mvttransaction WHERE pkey = '${venteB}'`);
    ok('B. Rapprochement : mode à l\'écran = règlement de la vente = mouvement, montant réglé = net', eB2.combo === '1' && regl === '1/' + clo.net && mvt === '1/' + clo.net,
      'écran ' + eB2.combo + ' | vente_reglement ' + regl + ' | mvttransaction ' + mvt + ' | net ' + clo.net);
    const lignes = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '/', int_QUANTITY) ORDER BY lg_FAMILLE_ID) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${venteB}'`);
    const attenduL = [[P1.id, 1], [P2.id, 2]].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((x) => x.join('/')).join(',');
    ok('B. Bilan : vente close, 2 lignes (quantités 1 et 2)', q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteB}'`) === 'is_Closed' && lignes === attenduL, lignes + ' / ' + attenduL);
    ok('B. Bilan : stock P1 −1 et P2 −2 (la vente A, restée en cours, ne sort rien)', C.stock(P1) === stockAvant[0] - 1 && C.stock(P2) === stockAvant[1] - 2,
      stockAvant.join('/') + ' -> ' + C.stock(P1) + '/' + C.stock(P2));
    ok('B. Aucune erreur JavaScript jusqu\'à la clôture comprise', sess.erreurs.length === 0, sess.erreurs.join(' | '));
    await sess.b.close(); sess = null;

    /* ---- C. ouverture de l'ecran, chargements de depart en echec ---- */
    sess = await C.connecter();
    p = sess.p;
    let echecs = 0;
    /* chargements faits au lancement de l'application : page rechargee, les deux adresses restent sans reponse */
    const attenteC = await p.evaluate(() => Ext.Ajax.timeout);
    await p.route(RELECTURE, () => { echecs++; });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => { const n = window.Ext && Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await L.nouvelleVente(p);
    await p.waitForTimeout(attenteC + 4000);
    const repli = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); return { cheque: c.modeExigeClient('2'), especes: c.modeExigeClient('1') }; });
    ok('C. Précondition : chargements de départ en échec', echecs >= 2, echecs);
    ok('C. Aucune erreur JavaScript à l\'ouverture', sess.erreurs.length === 0, sess.erreurs.join(' | '));
    ok('C. Repli historique en place : le chèque demande un client, les espèces non', repli.cheque === true && repli.especes === false, JSON.stringify(repli));
    await sess.b.close(); sess = null;
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    retirerModes();
    ok('Données retirées : ventes et modes d\'essai', q(`SELECT COUNT(*) FROM t_type_reglement WHERE str_NAME LIKE '${MARQUE}J304%'`) === '0'
      && q('SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (' + C.liste(C.etat.ventes) + ')') === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
