/* 15/12 : TACHES EN TOAST ET PASTILLE (menu « Tâches en attente »).
 *
 * Quand une tache arrive, les utilisateurs connectes qui ont le droit de la traiter recoivent un toast (duree du
 * parametre), une seule fois par tache et par personne ; un clic ouvre « Tâches en attente » sur la tache ; la pastille
 * de l'icone des taches est mise a jour en meme temps.
 *
 * Par les vrais clics, comptes d'essai ZZE2E (retires a la fin) :
 *   C « ZZE2E Commande » (Commande/Stock : droit des taches), A « ZZE2E Awa » (Vendeur : sans le droit),
 *   P « ZZE2E Pharma » (Pharmacien : droit des taches, connecte apres coup) ; la vente est faite par le compte de test.
 *  1. C et A connectes ; le compte de test vend un article au prix modifie (x2) et un article a stock nul (x3) par
 *     l'ecran de vente : 2 taches en attente ;
 *  2. C recoit 2 toasts « Tâche en attente » (type, CIP, libelle, quantite), duree 45 s ; sa pastille = nombre en
 *     attente en base, sans autre geste ; base : 2 signalements pour C ;
 *  3. A (sans le droit) : aucun toast, aucun signalement ;
 *  4. une seule fois : 12 s plus tard, aucun second toast ; C se reconnecte : aucun toast pour ces taches ;
 *  5. clic de C sur le toast du prix modifie : « Tâches en attente » ouvert sur l'onglet Tâches, la tache selectionnee ;
 *     ligne de l'ecran = base (type, quantite, etat) ;
 *  6. P se connecte apres coup : il recoit les 2 toasts a sa connexion ;
 *  7. le vendeur (compte de test, qui a le droit) n'est pas averti de ses propres taches ; bilan avant / apres :
 *     exactement 4 signalements (C et P), aucun pour A ; tout est retire.
 *
 * Lancement : node src/test/e2e/messages/test-taches-toast-1512.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const T = require('../taches/commun-taches');
const M = require('./commun-messages');
const { ok, q, exec } = A;
const { COMPTES, retirer, creerComptes, toasts, espionnerToasts, toastsVus, attendreToast } = M;
const { C: CC, A: CA, P: CP } = COMPTES;

const prixFiche = (id) => Number(q("SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'"));
const stock = (id) => Number(q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'"));
const poser = (id, v) => exec('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + v + ', int_NUMBER = ' + v + " WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
const enAttenteVisibles = () => Number(q("SELECT COUNT(*) FROM t_tache_interne t JOIN t_preenregistrement v ON v.lg_PREENREGISTREMENT_ID = t.vente_id"
  + " WHERE t.statut = 'EN_ATTENTE' AND v.str_STATUT = 'is_Closed' AND IFNULL(v.b_IS_CANCEL, 0) = 0"));
const signaux = (venteId, userId) => q(`SELECT COUNT(*) FROM t_tache_interne_signal s JOIN t_tache_interne t ON t.id = s.tache_id WHERE t.vente_id = '${venteId}' AND s.user_id = '${userId}'`);

(async () => {
  retirer();
  const PX = L.produitSimple(332), PZ = L.produitSimple(333);
  const ficheAvant = q(`SELECT CONCAT_WS('|', int_PRICE, IFNULL(int_TAUX_MARQUE, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${PX.id}'`);
  const stockPZ = Number(((A.etat.produits.find((x) => x.id === PZ.id) || {}).origine || [stock(PZ.id)])[0]);
  const prixAvant = prixFiche(PX.id);
  const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_TACHES_INTERNES');
  const DEBUT = q('SELECT NOW()');
  const ventes = [];
  const sessions = [];
  const AVANT = M.compte();
  const ouvrir = async (login) => {
    const s = await A.connecter(login);
    s.dialogues = [];
    s.p.on('dialog', (d) => { s.dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await s.p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && !n.getStore().isLoading() && document.getElementById('msg-btn'); }, null, { timeout: 120000 });
    await espionnerToasts(s.p);
    sessions.push(s);
    return s;
  };
  let venteId = null;
  try {
    droit.remettre();
    ok('Précondition : tables des messages et des tâches présentes', M.TABLES_OK() && T.TABLE_OK());
    ok('Précondition : deux articles distincts', PX.id !== PZ.id && !!L.cip(PX) && !!L.cip(PZ));
    creerComptes(['C', 'A', 'P']);
    /* taches deja en attente (autres tests) : notees signalees pour les comptes d'essai, pour ne voir que celles du test */
    exec(`INSERT IGNORE INTO t_tache_interne_signal (tache_id, user_id, signale_le) SELECT t.id, u.lg_USER_ID, NOW(3) FROM t_tache_interne t
      JOIN t_user u ON u.lg_USER_ID IN ('${CC.id}', '${CA.id}', '${CP.id}')`);
    poser(PZ.id, 0);
    A.parametre('FORCER_STOCK_VENTE', '1');
    A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '0');
    A.ouvrirCaisse();

    /* 1. C et A connectes ; vente par le compte de test */
    const sc = await ouvrir(CC.login);
    const sa = await ouvrir(CA.login);
    const pc = sc.p, pa = sa.p;
    await T.rafraichirPastille(pc);
    await T.lireTva(pc);
    const pastilleAvant = await T.pastille(pc);
    ok('Précondition : C voit l\'icône des tâches (droit), A ne la voit pas', pastilleAvant.visible && !(await T.pastille(pa)).visible, JSON.stringify(pastilleAvant));
    const sv = await ouvrir(ENV_E2E.LOGIN);
    const p = sv.p;
    await p.context().route(/\/api\/v1\/vente\/ticket\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
    await L.nouvelleVente(p);
    await T.taperArticle(p, L.cip(PX));
    venteId = await L.venteCourante(p);
    L.noterVente(venteId); ventes.push(venteId);
    await T.quantite(p, L.cip(PX), 2);
    await T.prixUnitaire(p, L.cip(PX), prixAvant + 5);
    await T.taperArticle(p, L.cip(PZ));
    await T.quantite(p, L.cip(PZ), 3);
    const clo = await T.cloturer(p);
    ok('1. Vente close par l\'écran (prix modifié ×2, stock nul ×3)', clo.success === true, JSON.stringify(clo).slice(0, 200));
    const taches = await T.attendreTaches(p, venteId, 2);
    ok('1. Base : 2 tâches en attente pour la vente (prix modifié, stock nul)', taches.length === 2 && /^PRIX_MODIFIE\|/.test(taches[0]) && /^VENTE_STOCK_NUL\|/.test(taches[1]), taches.join(' ; '));
    const idPrix = q(`SELECT id FROM t_tache_interne WHERE vente_id = '${venteId}' AND type = 'PRIX_MODIFIE'`);
    const idNul = q(`SELECT id FROM t_tache_interne WHERE vente_id = '${venteId}' AND type = 'VENTE_STOCK_NUL'`);

    /* 2. toasts chez C, pastille */
    const tp = await attendreToast(pc, (t) => t.type === 'tache' && t.id === idPrix, 30000);
    const tn = await attendreToast(pc, (t) => t.type === 'tache' && t.id === idNul, 5000);
    ok('2. C reçoit le toast « Tâche en attente : Prix modifié » (CIP, libellé, qté 2)', !!tp && /Prix modifié/.test(tp.titre) && tp.texte.indexOf(L.cip(PX)) >= 0 && /qté 2/.test(tp.texte), JSON.stringify(tp));
    ok('2. C reçoit le toast « Tâche en attente : Vente à stock nul » (qté 3)', !!tn && /Vente à stock nul/.test(tn.titre) && tn.texte.indexOf(L.cip(PZ)) >= 0 && /qté 3/.test(tn.texte), JSON.stringify(tn));
    ok('2. Durée des toasts de tâche : 45 s (paramètre)', tp && tn && tp.duree === 45 && tn.duree === 45);
    await pc.waitForTimeout(2500);
    const pastilleApres = await T.pastille(pc);
    const attendu = enAttenteVisibles();
    ok('2. Pastille de C mise à jour avec le toast, sans autre geste : = base (' + attendu + ')', Number(pastilleApres.texte === '99+' ? 100 : pastilleApres.texte || 0) === Math.min(attendu + T.tva.n, 100)
      && Number(pastilleAvant.texte || 0) + 2 <= Math.max(attendu + T.tva.n, 2), JSON.stringify({ pastilleAvant, pastilleApres, attendu }));
    ok('2. Base : 2 signalements pour C', signaux(venteId, CC.id) === '2', signaux(venteId, CC.id));

    /* 3. A sans le droit */
    await pa.waitForTimeout(3000);
    ok('3. A (sans le droit) : aucun toast de tâche, aucun signalement', !(await toastsVus(pa)).some((x) => x.type === 'tache') && signaux(venteId, CA.id) === '0', JSON.stringify(await toastsVus(pa)));

    /* 4. une seule fois */
    await pc.waitForTimeout(12000);
    const vusC = (await toastsVus(pc)).filter((x) => x.type === 'tache');
    ok('4. 12 s plus tard : un seul toast par tâche pour C', vusC.filter((x) => x.id === idPrix).length === 1 && vusC.filter((x) => x.id === idNul).length === 1, JSON.stringify(vusC));

    /* 5. clic sur le toast du prix modifie */
    await pc.locator('#pmt-pile .pmt-toast[data-id="' + idPrix + '"] .pmt-titre').click();
    await pc.waitForFunction((id) => { const t = Ext.ComponentQuery.query('tachesinternes')[0]; if (!t || !t.isVisible(true)) { return false; }
      const g = t.down('#grille'); const s = g.getSelectionModel().getSelection(); return !g.getStore().isLoading() && s.length === 1 && s[0].get('id') === id; }, idPrix, { timeout: 30000 }).catch(() => {});
    const choisie = await pc.evaluate(() => { const t = Ext.ComponentQuery.query('tachesinternes')[0]; if (!t) { return null; } const s = t.down('#grille').getSelectionModel().getSelection()[0];
      return { onglet: t.getActiveTab().getItemId(), id: s ? s.get('id') : null, type: s ? s.get('type') : null, quantite: s ? s.get('quantite') : null, statut: s ? s.get('statut') : null,
        bandeau: testextjs.app.getController('App').getContentPanel().title }; });
    const ligneBase = q(`SELECT CONCAT_WS('|', id, type, quantite, statut) FROM t_tache_interne WHERE id = '${idPrix}'`);
    ok('5. Clic sur le toast : « Tâches en attente », onglet Tâches, la tâche sélectionnée', !!choisie && choisie.onglet === 'ongletTaches' && choisie.id === idPrix && choisie.bandeau === 'Tâches en attente', JSON.stringify(choisie));
    ok('5. Ligne sélectionnée = base (id, type, quantité, état)', !!choisie && [choisie.id, choisie.type, choisie.quantite, choisie.statut].join('|') === ligneBase, JSON.stringify(choisie) + ' / ' + ligneBase);
    ok('5. Le toast cliqué a disparu', !(await toasts(pc)).some((t) => t.id === idPrix));

    /* 6. P se connecte apres coup */
    ok('6. P pas encore connecté : aucun signalement', signaux(venteId, CP.id) === '0');
    const sp = await ouvrir(CP.login);
    const pp1 = await attendreToast(sp.p, (t) => t.type === 'tache' && t.id === idPrix, 30000);
    const pp2 = await attendreToast(sp.p, (t) => t.type === 'tache' && t.id === idNul, 5000);
    ok('6. P reçoit à sa connexion les 2 toasts de tâche', !!pp1 && !!pp2 && signaux(venteId, CP.id) === '2', JSON.stringify(await toasts(sp.p)));

    /* 4 (suite). C se reconnecte : rien de nouveau */
    await sc.b.close();
    sessions.splice(sessions.indexOf(sc), 1);
    const sc2 = await ouvrir(CC.login);
    await sc2.p.waitForTimeout(13000);
    ok('4. C reconnecté : aucun toast pour des tâches déjà signalées', !(await toasts(sc2.p)).some((t) => t.type === 'tache') && signaux(venteId, CC.id) === '2', JSON.stringify(await toasts(sc2.p)));
    await T.rafraichirPastille(sc2.p);
    const pastilleRecon = await T.pastille(sc2.p);
    ok('4. C reconnecté : pastille = base', Number(pastilleRecon.texte || 0) === Math.min(enAttenteVisibles() + T.tva.n, 100) || pastilleRecon.texte === '99+', JSON.stringify(pastilleRecon));

    /* 7. bilan */
    const nbSignaux = q(`SELECT COUNT(*) FROM t_tache_interne_signal s JOIN t_tache_interne t ON t.id = s.tache_id WHERE t.vente_id = '${venteId}'`);
    ok('7. Le vendeur (compte de test, qui a le droit) n\'est pas averti de ses propres tâches', signaux(venteId, A.ADMIN) === '0' && !(await toastsVus(p)).some((x) => x.type === 'tache' && (x.id === idPrix || x.id === idNul)));
    ok('7. Bilan : exactement 4 signalements pour les tâches du test (C ×2, P ×2), aucun pour A', nbSignaux === '4' && signaux(venteId, CA.id) === '0', nbSignaux);
    const erreurs = sessions.reduce((t, s) => t.concat(s.erreurs || []), []), dialogues = sessions.reduce((t, s) => t.concat(s.dialogues || []), []);
    ok('7. Aucune erreur JS, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, JSON.stringify(erreurs.concat(dialogues)).slice(0, 400));
  } catch (err) {
    ok('Parcours sans exception', false, String(err && err.stack || err).slice(0, 500));
  } finally {
    droit.remettre();
    for (const s of sessions) { await s.b.close().catch(() => {}); }
    await new Promise((x) => setTimeout(x, 3000));
    const listeVentes = ventes.length ? ventes.map((v) => `'${v}'`).join(',') : "''";
    const refs = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", str_REF, "'")), "''") FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${listeVentes})`);
    if (M.TABLES_OK()) { exec(`DELETE s FROM t_tache_interne_signal s JOIN t_tache_interne t ON t.id = s.tache_id WHERE t.vente_id IN (${listeVentes})`); }
    if (T.TABLE_OK()) { exec(`DELETE FROM t_tache_interne WHERE vente_id IN (${listeVentes})`); }
    exec(`DELETE FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${PX.id}' AND str_REF IN (${refs})`);
    try { A.nettoyer(); } catch (e) { ok('Nettoyage des ventes', false, e.message); }
    const [prixO, tauxO] = ficheAvant.split('|');
    exec(`UPDATE t_famille SET int_PRICE = ${prixO}, int_TAUX_MARQUE = ${tauxO === '' ? 'NULL' : tauxO} WHERE lg_FAMILLE_ID = '${PX.id}'`);
    retirer();
    ok('Nettoyage : tâches, signalements, comptes retirés ; prix et stock d\'origine', M.compte() === AVANT
      && q(`SELECT CONCAT_WS('|', int_PRICE, IFNULL(int_TAUX_MARQUE, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${PX.id}'`) === ficheAvant && stock(PZ.id) === stockPZ
      && q(`SELECT COUNT(*) FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${PX.id}' AND dt_CREATED >= '${DEBUT}'`) === '0', M.compte() + ' / ' + AVANT);
    process.exit(A.bilan() ? 1 : 0);
  }
})();
