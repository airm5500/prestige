/* SUPPORT DU 09/12 (MOAYE) : D'OU VIENNENT LES « DOUBLES DEMANDES DE CLOTURE » ?
 *
 * Journal de moaye du 09/12 : 51 secondes demandes de cloture, toutes d'un meme caissier, 47 arrivees moins de 2 s
 * apres l'encaissement (mediane 0 s). Le bouton « Terminer » est grise pendant la cloture : la seconde demande ne vient
 * pas d'un clic. Hypothese : la touche Entree du champ « Montant reçu » lance la cloture (doCloture) sans passer par le
 * bouton ; le verrou de cloture est rendu des la reponse, avant la remise a zero de la vente.
 *
 * Parcours de la caissiere (1280 x 600) : vente au comptant d'un article, « Net à payer », montant recu tape au
 * clavier, puis Entree deux fois, a 300, 800 et 1 500 ms d'intervalle (trois ventes). Attendu pour chaque vente : une
 * seule demande de cloture envoyee par le poste ; la vente encaissee une fois (un mouvement de caisse).
 * Tout est retire a la fin (ventes du test, caisse).
 * Lancement seul : node src/test/e2e/vente/test-double-entree-cloture-0912.js
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q } = L;

const FILTRE = " AND f.int_PRICE BETWEEN 1000 AND 9000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
  + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND COALESCE(f.is_scheduled, 0) = 0';

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const produits = [0, 1, 2].map((i) => A.produit(60 + i, 50, FILTRE));
    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
    const envois = [];
    p.on('request', (r) => { if (/\/vente\/cloturer\//.test(r.url()) && r.method() === 'POST') { envois.push({ t: Date.now(), url: r.url(), corps: r.postData() || '' }); } });

    for (const [k, ecart] of [300, 800, 1500].entries()) {
      if (k > 0) { await L.nouvelleVente(p).catch(() => {}); }
      await L.taperArticle(p, L.cip(produits[k]));
      const venteId = await L.venteCourante(p);
      L.noterVente(venteId);
      const net = p.waitForResponse((x) => /\/vente\/net\//.test(x.url()), { timeout: 30000 }).catch(() => null);
      await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
      await net;
      await p.waitForTimeout(1200);
      if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); }
      const montant = Number(q(`SELECT IFNULL(SUM(int_PRICE), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`));
      await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(montant), { delay: 40 });
      await p.waitForTimeout(400);
      const avant = envois.length;
      await p.keyboard.press('Enter');
      await p.waitForTimeout(ecart);
      await p.keyboard.press('Enter');
      await p.waitForTimeout(4000);
      for (let i = 0; i < 3 && await vues.texteMessage(p); i++) {
        const m = await vues.texteMessage(p);
        await vues.repondre(p, /imprimer le ticket/i.test(m) ? 'no' : 'ok').catch(() => {});
        await p.waitForTimeout(600);
      }
      const miennes = envois.slice(avant).filter((e) => e.corps.includes(venteId));
      ok(`Entrée deux fois à ${ecart} ms : une seule demande de clôture envoyée`, miennes.length === 1,
        miennes.length + ' demande(s)' + (miennes.length > 1 ? ', écart ' + (miennes[1].t - miennes[0].t) + ' ms' : ''));
      const mvt = q(`SELECT COUNT(*) FROM mvttransaction WHERE vente_id = '${venteId}'`);
      ok(`Entrée deux fois à ${ecart} ms : vente encaissée une fois`, mvt === '1', mvt + ' mouvement(s)');
    }
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
