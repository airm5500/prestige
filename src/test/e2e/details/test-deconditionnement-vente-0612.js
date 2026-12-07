/* GESTION DES DETAILS, DEFAUT N° 5 (CODEX 06/12) : DECONDITIONNEMENT AUTOMATIQUE A LA VENTE (v1/decondition/vente).
 *
 * Aucun ecran n'appelle cette route aujourd'hui (la vente passe par v1/vente/stock-vendable) : elle reste ouverte a
 * tout utilisateur connecte, d'ou l'essai par la session de l'ecran (meme cookie, meme chemin serveur).
 *  1. cas courant, inchange : A, 0 unite au rayon, contenance + 1 vendues : 2 boites ouvertes ; bilan exact (stocks,
 *     2 t_deconditionnement, cumuls du jour t_mouvement) ; instantanes du jour poses avant : stock du jour = stock
 *     courant pour la boite et le detail (defaut n° 2 sur ce chemin : la boite AJOUTAIT les boites sorties) ;
 *  2. A2 : meme operation sans instantane du jour : crees, stock du jour = stock courant ;
 *  3. contenance 0 et quantite 0 : refus, rien d'ecrit ; avant : une boite sortie pour 0 unite ;
 *  4. contenance vide : refus avec sa cause en clair ; avant : exception, « L'opération a échoué » ;
 *  5. stock detail negatif (-2 x contenance), 1 boite, 1 unite vendue : refus « Stock de la boîte insuffisant » ; avant :
 *     3 boites sorties pour 1 en stock (boite a -2) ;
 *  6. quantite -1 : refus, rien d'ecrit ; avant : une boite ouverte ;
 *  7. contenance 0, quantite 0, stock detail -3 : refus en moins de 20 s ; avant : la boucle ne se terminait pas
 *     (requete sans reponse, fil du serveur occupe jusqu'au redemarrage) ; joue en dernier ;
 *  8. nettoyage : fiches, stocks, mouvements et instantanes du jour, traces : tout remis a l'identique.
 * Codex 06/12 (2e passage) : les cas 3 et 7 exigent le motif de la quantite (controlee avant la contenance), le
 * statut HTTP et le delai mesure ; les succes 1 et 2 comparent chaque ligne du jour en entier (sens REMOVE pour la
 * boite, ADD pour le detail, action, quantite, transactions, emplacement) et le stock de debut des instantanes (pose
 * avant : inchange, compteur + 1 ; cree : stock avant l'operation, compteur 1). Avant, un mouvement boite ecrit en ADD
 * ou un instantane au mauvais stock de debut passaient.
 * Lancement seul : node src/test/e2e/details/test-deconditionnement-vente-0612.js
 */
const C = require('../prix-reference/commun');
const { ok, q, A } = C;
const D = require('./commun-deconditionnement');

const P = D.paires(7, 'ASC');
const [PA, PA2, PB, PN, PE, PQ, PL] = P;

(async () => {
  if (P.length < 7) {
    ok('Préparation : 7 paires boîte / détail', false, P.length);
    process.exit(1);
  }
  const sauve = new D.Sauvegarde(P);
  const stock = (id, v) => C.exec('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + v + ', int_NUMBER = ' + v + " WHERE lg_FAMILLE_ID = '" + id + "';");
  const contenance = (id, v) => C.exec('UPDATE t_famille SET int_NUMBERDETAIL = ' + v + " WHERE lg_FAMILLE_ID = '" + id + "';");
  const stockDe = (id) => Number(q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "'"));
  const instantanes = (id) => q("SELECT IFNULL(GROUP_CONCAT(int_STOCK_JOUR), '') FROM t_mouvement_snapshot WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID = '" + id + "'");
  /* lignes completes du jour : mouvements (sens/action/quantite/transactions/emplacement), instantanes (jour/debut/transactions/emplacement) */
  const mouvements = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', str_TYPE_ACTION, str_ACTION, int_NUMBER, int_NUMBERTRANSACTION, lg_EMPLACEMENT_ID) ORDER BY lg_MOUVEMENT_ID), '') FROM t_mouvement WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID = '" + id + "'");
  const instantanesComplets = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', int_STOCK_JOUR, int_STOCK_DEBUT, int_NUMBERTRANSACTION, lg_EMPLACEMENT_ID) ORDER BY lg_MOUVEMENT_SNAPSHOT_ID), '') FROM t_mouvement_snapshot WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID = '" + id + "'");
  /* empreinte d'une paire : stocks, traces, instantanes, cumuls du jour */
  const empreinte = (x) => JSON.stringify(D.releve(x)) + '|' + instantanes(x.b) + '|' + instantanes(x.d);
  try {
    /* boites au-dessus de leur seuil de commande apres l'operation : aucune suggestion automatique */
    stock(PA.b, PA.seuilMin + 30); stock(PA.d, 0);
    stock(PA2.b, PA2.seuilMin + 30); stock(PA2.d, 0);
    stock(PB.b, 5); stock(PB.d, 2); contenance(PB.b, 0);
    stock(PN.b, 5); stock(PN.d, 0); contenance(PN.b, 'NULL');
    stock(PE.b, 1); stock(PE.d, -2 * PE.c);
    stock(PQ.b, 5); stock(PQ.d, 0);
    stock(PL.b, 5); stock(PL.d, -3); contenance(PL.b, 0);
  } catch (err) {
    sauve.remettre();
    throw err;
  }

  let sess;
  try {
    sess = await A.connecter();
  } catch (err) {
    ok('Connexion', false, err.message);
    ok("Nettoyage : tout remis à l'identique", sauve.remettre());
    A.bilan();
    return;
  }
  /* envoi borne dans le temps : la boucle sans fin de l'ancien code ne doit pas bloquer le test */
  const vendre = (x, qte, delai) => sess.p.evaluate(async ([produitId, qte, ms]) => {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms);
    const debut = Date.now();
    try {
      const r = await fetch('../api/v1/decondition/vente', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ produitId, qte }), signal: ctl.signal });
      const texte = await r.text();
      let j; try { j = JSON.parse(texte); } catch (e) { j = { brut: texte.slice(0, 200) }; }
      j.http = r.status; j.ms = Date.now() - debut; return j;
    } catch (e) {
      return { success: false, sansReponse: true, ms: Date.now() - debut };
    } finally {
      clearTimeout(t);
    }
  }, [x.d, qte, delai || 30000]);

  try {
    /* ---- 1. cas courant, instantanes poses avant ---- */
    const sansInstantane = [PA.b, PA.d, PA2.b, PA2.d].every((id) => instantanes(id) === '');
    ok('1. Préparation : aucun instantané du jour pour A et A2', sansInstantane, [PA.b, PA.d, PA2.b, PA2.d].map(instantanes).join(' / '));
    ok('1. Préparation : aucun mouvement du jour pour A et A2', [PA.b, PA.d, PA2.b, PA2.d].every((id) => mouvements(id) === ''), [PA.b, PA.d, PA2.b, PA2.d].map(mouvements).join(' / '));
    for (const id of [PA.b, PA.d]) {
      C.exec("INSERT INTO t_mouvement_snapshot (lg_MOUVEMENT_SNAPSHOT_ID, lg_FAMILLE_ID, dt_DAY, dt_CREATED, dt_UPDATED, str_STATUT, int_STOCK_JOUR, int_STOCK_DEBUT, int_NUMBERTRANSACTION, lg_EMPLACEMENT_ID)"
        + " VALUES (CONCAT('E2E-SNP-', REPLACE(UUID(), '-', '')), '" + id + "', CURDATE(), NOW(), NOW(), 'enable', " + stockDe(id) + ', ' + stockDe(id) + ", 2, '1');");
    }
    for (const [x, num, pose] of [[PA, '1', true], [PA2, '2', false]]) {
      const av = D.releve(x);
      const qte = x.c + 1;
      const r = await vendre(x, qte);
      const ap = D.releve(x);
      const att = { sb: av.sb - 2, sd: av.sd + 2 * x.c, nb: av.sb - 2, nd: av.sd + 2 * x.c,
        decoB: (av.decoB ? av.decoB + ',' : '') + '2', decoD: (av.decoD ? av.decoD + ',' : '') + String(2 * x.c), mvtB: av.mvtB + 2, mvtD: av.mvtD + 2 * x.c, sugg: av.sugg };
      const ecarts = D.ecarts(ap, att);
      ok(num + '. ' + x.bcip + ' (contenance ' + x.c + '), ' + qte + ' unités vendues, rayon vide : succès, 2 boîtes ouvertes ; stocks, t_deconditionnement et cumuls du jour exacts',
        r.success === true && ecarts.length === 0, JSON.stringify(r).slice(0, 150) + ' ' + ecarts.join(' ; '));
      const jourB = instantanes(x.b), jourD = instantanes(x.d);
      ok(num + '. Instantanés du jour ' + (pose ? 'posés avant' : 'créés par l\'opération') + ' : stock du jour = stock courant (boîte ' + jourB + ' / ' + stockDe(x.b) + ', détail ' + jourD + ' / ' + stockDe(x.d) + ')',
        jourB === String(stockDe(x.b)) && jourD === String(stockDe(x.d)));
      const mB = mouvements(x.b), mD = mouvements(x.d);
      ok(num + '. Mouvements du jour, une ligne chacun : boîte REMOVE/DECONDITIONNEMENT/2/1/1, détail ADD/DECONDITIONNEMENT/' + 2 * x.c + '/1/1',
        mB === 'REMOVE/DECONDITIONNEMENT/2/1/1' && mD === 'ADD/DECONDITIONNEMENT/' + 2 * x.c + '/1/1', 'boîte [' + mB + '] détail [' + mD + ']');
      /* pose avant (jour = debut = stock avant, 2 transactions) : seul le stock du jour bouge, compteur + 1 ; cree : debut = stock avant, compteur 1 */
      const attB = (av.sb - 2) + '/' + av.sb + '/' + (pose ? 3 : 1) + '/1';
      const attD = (av.sd + 2 * x.c) + '/' + av.sd + '/' + (pose ? 3 : 1) + '/1';
      const sB = instantanesComplets(x.b), sD = instantanesComplets(x.d);
      ok(num + '. Instantanés complets (jour/début/transactions/emplacement) : boîte ' + attB + ', détail ' + attD,
        sB === attB && sD === attD, 'boîte [' + sB + '] détail [' + sD + ']');
    }

    /* ---- 3 a 6. refus, rien d'ecrit ---- */
    const refuse = async (num, x, qte, titre, motif) => {
      const av = empreinte(x);
      const r = await vendre(x, qte);
      ok(num + '. ' + titre + ' : refus' + (motif ? ' « ' + motif.source + ' »' : '') + ' (HTTP 200), rien d\'écrit',
        r.http === 200 && r.success === false && (!motif || motif.test(r.msg || '')) && empreinte(x) === av, JSON.stringify(r).slice(0, 200) + (empreinte(x) === av ? '' : ' / écrit : ' + empreinte(x).slice(0, 300)));
    };
    await refuse('3', PB, 0, 'Contenance 0, quantité 0, 2 unités au rayon : la quantité est contrôlée d\'abord', /^Quantité vendue invalide \(0\)/);
    await refuse('4', PN, 3, 'Contenance vide, 3 unités', /Contenance de la boîte invalide \(vide\)/);
    await refuse('5', PE, 1, 'Stock détail ' + (-2 * PE.c) + ' (contenance ' + PE.c + '), 1 boîte, 1 unité vendue', /Stock de la boîte insuffisant/);
    await refuse('6', PQ, -1, 'Quantité -1', /Quantité vendue invalide/);

    /* ---- 7. boucle sans fin de l'ancien code, en dernier ---- */
    const avL = empreinte(PL);
    const rL = await vendre(PL, 0, 20000);
    ok('7. Contenance 0, quantité 0, stock détail -3 : réponse HTTP 200 en moins de 20 s (' + rL.ms + ' ms), refus « Quantité vendue invalide (0) », rien d\'écrit',
      !rL.sansReponse && rL.http === 200 && rL.ms < 20000 && rL.success === false && /^Quantité vendue invalide \(0\)/.test(rL.msg || '') && empreinte(PL) === avL, JSON.stringify(rL).slice(0, 200));

    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    await D.fermer(sess.b); /* 07/12 (Codex) : une fermeture en echec n'empeche plus le nettoyage */
    ok("Nettoyage : fiches, stocks, mouvements et instantanés du jour remis à l'identique, traces du test retirées", sauve.remettre());
    A.bilan();
  }
})();
