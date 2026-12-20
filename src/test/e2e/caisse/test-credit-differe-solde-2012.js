/* DÉFAUT SOUPÇONNÉ PAR CODEX LE 20/12, POINT 3 : VENTE À CRÉDIT RÉGLÉE EN ENTIER EN MODE DIFFÉRÉ.
 * SalesServiceImpl.addTransaction (vente à crédit) part d'un reste égal à la part client et ne le réduit que si le
 * versement est INFÉRIEUR à cette part ; en mode différé (4), ce reste est enregistré sur le mouvement de caisse.
 * L'écran de vente laisse valider le mode « Différé » avec la part client entièrement saisie (aucun contrôle en mode 4).
 * Scénario (vrai chemin : API de l'écran de vente assurance, même corps que l'écran) : client assuré d'essai, organisme
 * d'essai, mode 4, montants variés :
 *   A. taux 80 %, 2 boîtes, part client entièrement versée -> reste attendu 0 ;
 *   B. taux 60 %, 1 boîte, part client entièrement versée -> reste attendu 0 ;
 *   C. taux 70 %, 3 boîtes, moitié de la part versée -> reste attendu = part − versé (témoin) ;
 *   D. taux 80 %, 2 boîtes, rien versé -> reste attendu = part (témoin).
 * Rapprochement : reste du mouvement de caisse = dette du client = attendu ; balance : différé clients (crédit) du
 * jour + somme des restes attendus.
 * FAIL = défaut confirmé. Lancement seul :
 *   BASE=http://localhost:13090/prestige node src/test/e2e/caisse/test-credit-differe-solde-2012.js
 */
const { C, aujourdhui, balance, mouvement, dette } = require('./defauts-caisse-2012-commun');
const { ok, q } = C;

const JOUR = aujourdhui();

(async () => {
  C.ouvrirCaisse();
  /* prix multiple de 50 : parts client multiples de 5 F, sans écart d'arrondi entre le net affiché et la part enregistrée
     (écart d'arrondi de 1 à 4 F constaté à part le 20/12, hors de ce point) */
  const P = C.produit(2, 300, 'AND f.int_PRICE % 50 = 0');
  const TP = C.tiersPayant('P3', '1');
  const sess = await C.connecter();
  const { api } = sess;
  const VA = C.venteAssurance(api);
  try {
    const avant = await balance(api, '1', JOUR);
    const CAS = [
      { id: 'A', taux: 80, qte: 2, verse: (part) => part },
      { id: 'B', taux: 60, qte: 1, verse: (part) => part },
      { id: 'C', taux: 70, qte: 3, verse: (part) => Math.round(part / 10) * 5 },
      { id: 'D', taux: 80, qte: 2, verse: () => 0 }
    ];
    let attendus = 0;
    for (const k of CAS) {
      const cl = await C.clientAssure(api, 'P3' + k.id, [{ tp: TP, taux: k.taux }]);
      const tps = [{ lien: cl.lien(TP), taux: k.taux, bon: C.MARQUE + '-P3' + k.id }];
      const v = await VA.ajouter(cl, tps, P, k.qte);
      const net = await VA.net(v, tps);
      const part = Number(net.montantNet);
      const verse = k.verse(part);
      ok(k.id + ' précondition : part client affichée = part enregistrée (aucun arrondi)', part === Number(q("SELECT int_CUST_PART - int_PRICE_REMISE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'")),
        part + ' / ' + q("SELECT int_CUST_PART - int_PRICE_REMISE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'"));
      const c = await VA.cloturer(cl, v, tps, { mode: '4', recu: verse });
      const m = mouvement(v), d = dette(v);
      const attendu = Math.max(0, part - verse);
      attendus += attendu;
      ok(k.id + ' précondition : vente à crédit validée en mode différé (taux ' + k.taux + ' %, ' + k.qte + ' boîte(s), part client ' + part + ' F, versé ' + verse + ' F)',
        c.success === true && part > 0, JSON.stringify({ succes: c.success, msg: c.msg, part }));
      ok(k.id + ' attendu : reste du mouvement de caisse = ' + attendu + ' F (part ' + part + ' − versé ' + verse + ')', m.reste === attendu, JSON.stringify(m));
      ok(k.id + ' attendu : dette du client = ' + attendu + ' F, égale au reste du mouvement', d === attendu && d === m.reste, 'dette ' + d + ' ; reste mvt ' + m.reste);
    }
    const apres = await balance(api, '1', JOUR);
    ok('Attendu : balance du jour, différé clients des ventes à crédit + ' + attendus + ' F (somme des restes réels)', apres.credit - avant.credit === attendus,
      'différé crédit ' + avant.credit + ' -> ' + apres.credit + ' (Δ ' + (apres.credit - avant.credit) + ')');
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
    process.exitCode = C.bilan() ? 1 : 0;
  }
})();
