/* DÉFAUT SOUPÇONNÉ LE 20/12 (observé en passant au point 3, jugé réel par Codex, codex.log § 7.2 et § 8 « P1 ») :
 * DETTE CLIENT NÉGATIVE APRÈS PAIEMENT DE LA PART ARRONDIE, VENTE À CRÉDIT EN MODE DIFFÉRÉ.
 * Le net à payer affiché est la part client arrondie à 5 F (NumberUtils.arrondiModuloOfNumber : dernier chiffre 3 ou 4
 * arrondi vers le haut, 1 ou 2 vers le bas) ; la vente garde la part brute (int_CUST_PART). À la clôture en mode
 * différé, SalesServiceImpl.addDiffere écrit la dette = part brute − montant payé, sans plancher : verser toute la part
 * affichée (1 135 F pour 1 134 F) laisse une dette de −1 F. Les lecteurs ne lisent pas cette dette de la même façon :
 * le relevé des différés la plafonne à 0, le solde de la gestion des différés (getSoldeByClient) l'additionne telle quelle.
 * Scénario (vrai chemin : API de l'écran de vente assurance, même corps que l'écran), client et organisme d'essai,
 * mode 4, produits choisis par le calcul de l'arrondi (part brute entière, dernier chiffre voulu) :
 *   A. taux 80 %, 2 boîtes, part brute en …4 (affichée +1), part affichée versée -> dette attendue 0 ;
 *   B. taux 60 %, 1 boîte,  part brute en …8 (affichée +2), part affichée versée -> dette attendue 0 ;
 *   C. taux 70 %, 3 boîtes, part brute en …9 (affichée +1), part affichée versée -> dette attendue 0 ;
 *   D. taux 80 %, 2 boîtes, part brute en …4, part BRUTE versée (témoin) -> dette 0 ;
 *   E. taux 80 %, 1 boîte,  part brute en …0 (aucun arrondi), part versée (témoin) -> dette 0.
 * Pour chaque cas : dette en base jamais négative et = max(0, part brute − versé) ; reste du mouvement de caisse 0 ;
 * rapprochement dette en base = solde du relevé des différés (route de l'onglet « Solde ») = solde de la gestion des
 * différés (même requête que getSoldeByClient : la liste /reglement/delayed ne montre que les clients ayant déjà un
 * règlement, ce qui n'est pas le cas d'un client neuf).
 * Information sans verdict (règle métier à trancher) : part brute en …1, part affichée (−1 F) versée.
 * FAIL = défaut confirmé. Lancement seul :
 *   BASE=http://localhost:13090/prestige node src/test/e2e/caisse/test-dette-arrondi-differe-2012.js
 */
const { C, aujourdhui, mouvement, dette } = require('./defauts-caisse-2012-commun');
const { ok, q } = C;

const JOUR = aujourdhui();

/* produit dont la part brute (prix × qté × (100 − taux) / 100) est entière et finit par le chiffre voulu */
/* un produit par cas : un produit repris par un second cas relirait comme « stock d'origine » le stock posé par le test,
   et le nettoyage le remettrait à cette valeur (constaté au premier passage complet, stock remis à la main) */
const pris = [];
const filtre = (taux, qte, chiffre) => 'AND (f.int_PRICE * ' + qte + ' * ' + (100 - taux) + ') % 100 = 0'
  + ' AND ((f.int_PRICE * ' + qte + ' * ' + (100 - taux) + ') DIV 100) % 10 = ' + chiffre
  + (pris.length ? " AND f.lg_FAMILLE_ID NOT IN ('" + pris.join("', '") + "')" : '');

/* solde du client tel que la gestion des différés le calcule (ReglementServiceImpl.getSoldeByClient) */
const soldeGestion = (clientId) => Number(q("SELECT COALESCE(SUM(o.int_PRICE_RESTE), 0) FROM t_client cl JOIN t_compte_client cp ON cl.lg_CLIENT_ID = cp.lg_CLIENT_ID"
  + " JOIN t_preenregistrement_compte_client o ON o.lg_COMPTE_CLIENT_ID = cp.lg_COMPTE_CLIENT_ID JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = o.lg_PREENREGISTREMENT_ID"
  + " WHERE p.b_IS_CANCEL = FALSE AND p.int_PRICE > 0 AND o.str_STATUT = 'is_Closed' AND cl.lg_CLIENT_ID = '" + clientId + "'"));

(async () => {
  C.ouvrirCaisse();
  const TP = C.tiersPayant('AR', '1');
  const sess = await C.connecter();
  const { api } = sess;
  const VA = C.venteAssurance(api);
  const releve = async (clientId) => {
    const r = await api('GET', '../api/v1/reglement/releve?dtStart=' + JOUR + '&dtEnd=' + JOUR + '&clientId=' + encodeURIComponent(clientId));
    return { solde: r && r.success ? Number(r.soldeFinal) : NaN, brut: r };
  };
  const passer = async (k) => {
    /* aucun produit possible : précondition en échec, sans ligne de stock vide à restaurer au nettoyage */
    if (q("SELECT COUNT(*) FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.int_PRICE BETWEEN 500 AND 5000 " + filtre(k.taux, k.qte, k.chiffre)) === '0') {
      throw new Error('aucun produit pour le cas ' + k.id + ' (taux ' + k.taux + ' %, ' + k.qte + ' boîte(s), part brute en …' + k.chiffre + ')');
    }
    const P = C.produit(0, 300, filtre(k.taux, k.qte, k.chiffre));
    if (!P.id) { C.etat.produits.pop(); throw new Error('aucun produit vendable pour le cas ' + k.id); }
    pris.push(P.id);
    const cl = await C.clientAssure(api, 'AR' + k.id, [{ tp: TP, taux: k.taux }]);
    const tps = [{ lien: cl.lien(TP), taux: k.taux, bon: C.MARQUE + '-AR' + k.id }];
    const v = await VA.ajouter(cl, tps, P, k.qte);
    const net = await VA.net(v, tps);
    const affichee = Number(net.montantNet);
    /* part due d'une vente assurance : int_CUST_PART, déjà nette de remise (SalesServiceImpl.partDueParLeClient ; retour Codex) */
    const brute = Number(q("SELECT int_CUST_PART FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'"));
    const verse = k.verse(affichee, brute);
    const c = await VA.cloturer(cl, v, tps, { mode: '4', recu: verse });
    /* lignes de dette actives de la vente (retour Codex : une somme nulle ne doit pas masquer une ligne absente) */
    const lignes = q("SELECT CONCAT(int_PRICE, '|', int_PRICE_RESTE) FROM t_preenregistrement_compte_client WHERE lg_PREENREGISTREMENT_ID = '" + v + "' AND str_STATUT = 'is_Closed'")
      .split('\n').filter((l) => l.trim()).map((l) => l.split('|').map(Number));
    return { P, cl, v, affichee, brute, verse, c, lignes, m: mouvement(v), d: dette(v), rel: await releve(cl.clientId), gestion: soldeGestion(cl.clientId) };
  };
  try {
    const CAS = [
      { id: 'A', taux: 80, qte: 2, chiffre: 4, ecart: 1, verse: (aff) => aff },
      { id: 'B', taux: 60, qte: 1, chiffre: 8, ecart: 2, verse: (aff) => aff },
      { id: 'C', taux: 70, qte: 3, chiffre: 9, ecart: 1, verse: (aff) => aff },
      { id: 'D', taux: 80, qte: 2, chiffre: 4, ecart: 1, verse: (aff, brute) => brute },
      { id: 'E', taux: 80, qte: 1, chiffre: 0, ecart: 0, verse: (aff) => aff }
    ];
    for (const k of CAS) {
      const r = await passer(k);
      const lib = k.id + ' (taux ' + k.taux + ' %, ' + k.qte + ' boîte(s), part brute ' + r.brute + ' F, affichée ' + r.affichee + ' F, versé ' + r.verse + ' F)';
      ok(k.id + ' précondition : part affichée = part brute + ' + k.ecart + ' F (arrondi à 5 F), prix ' + r.P.pu + ' F', r.affichee - r.brute === k.ecart && r.brute > 0,
        'affichée ' + r.affichee + ' ; brute ' + r.brute);
      ok(k.id + ' précondition : vente à crédit validée en mode différé', r.c.success === true, JSON.stringify({ succes: r.c.success, msg: r.c.msg }));
      const attendu = Math.max(0, r.brute - r.verse);
      ok(lib + ' attendu : dette du client en base = ' + attendu + ' F, jamais négative', r.d === attendu, 'dette ' + r.d);
      ok(k.id + ' attendu : une seule ligne de dette active, au prix de la part brute (' + r.brute + ' F)', r.lignes.length === 1 && r.lignes[0][0] === r.brute,
        JSON.stringify(r.lignes));
      ok(k.id + ' attendu : mouvement de caisse : reste 0, payé ' + r.verse + ', réglé ' + Math.min(r.brute, r.verse) + ', mode 1 (le différé est enregistré en espèces)',
        r.m.reste === 0 && r.m.paye === r.verse && r.m.regle === Math.min(r.brute, r.verse) && r.m.mode === '1', JSON.stringify(r.m));
      ok(k.id + ' attendu : solde de la gestion des différés = dette en base = ' + attendu + ' F', r.gestion === attendu, 'gestion ' + r.gestion + ' ; base ' + r.d);
      ok(k.id + ' attendu : solde du relevé des différés = solde de la gestion des différés', r.rel.solde === r.gestion,
        'relevé ' + r.rel.solde + ' ; gestion ' + r.gestion + (Number.isNaN(r.rel.solde) ? ' ; ' + JSON.stringify(r.brut || r.rel.brut).slice(0, 200) : ''));
    }
    /* information : part brute en …1, affichée 1 F plus bas ; la dette de 1 F n'est pas un différé de caisse (reste < 5 F) */
    const i = await passer({ id: 'I', taux: 80, qte: 1, chiffre: 1, verse: (aff) => aff });
    console.log('INFO  I (part brute ' + i.brute + ' F, affichée et versée ' + i.affichee + ' F) : dette en base ' + i.d + ' F, reste du mouvement '
      + i.m.reste + ' F, relevé ' + i.rel.solde + ' F, gestion ' + i.gestion + ' F (règle métier à trancher, sans verdict)');
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
    process.exitCode = C.bilan() ? 1 : 0;
  }
})();
