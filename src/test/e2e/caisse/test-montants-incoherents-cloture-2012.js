/* DÉFAUT SOUPÇONNÉ PAR CODEX LE 20/12, POINT 4 : MONTANTS INCOHÉRENTS À LA CLÔTURE.
 * Le contrôle serveur de la clôture (controleMontantsCloture) ne vérifie que la présence et le signe de montantRecu et
 * montantPaye ; le reste dû du mouvement de caisse est calculé sur montantRecu, la recette sur montantPaye et les
 * règlements sur la liste « reglements ». Trois valeurs qui peuvent diverger.
 * L'écran de vente envoie toujours des valeurs cohérentes (montantRecu = espèces + second mode, montantPaye = reçu −
 * monnaie) : le défaut ne peut venir que d'un appel construit (autre poste, application mobile, ancien JavaScript).
 * Scénario (vrai chemin : route de clôture de l'écran de vente, cloturer/vno), vente au comptant, mode espèces avec
 * second mode WAVE, montants variés (part espèces 60 %, WAVE 40 %) :
 *   A. 5 boîtes : deux règlements = net, montantPaye = net, montantRecu = part espèces seule ;
 *   B. 3 boîtes : même incohérence, autre montant ;
 *   C. 4 boîtes : valeurs cohérentes (montantRecu = montantPaye = net) -> témoin.
 * Attendu : la clôture est refusée, ou bien elle n'invente aucun différé (reste dû 0, aucune dette, balance du jour :
 * différé clients +0) et l'argent enregistré (payé) égale la somme des règlements.
 * FAIL = défaut confirmé. Lancement seul :
 *   BASE=http://localhost:13090/prestige node src/test/e2e/caisse/test-montants-incoherents-cloture-2012.js
 */
const { C, aujourdhui, balance, mouvement, dette, reglements } = require('./defauts-caisse-2012-commun');
const { ok, q } = C;

const JOUR = aujourdhui();

(async () => {
  C.ouvrirCaisse();
  const P = C.produit(13, 300);
  const sess = await C.connecter();
  const { api } = sess;
  const V = C.venteComptant(api);
  try {
    const avant = await balance(api, '1', JOUR);
    const CAS = [{ id: 'A', qte: 5, incoherent: true }, { id: 'B', qte: 3, incoherent: true }, { id: 'C', qte: 4, incoherent: false }];
    for (const k of CAS) {
      const v = await V.ajouter(P, k.qte);
      const data = await V.net(v);
      const net = Number(data.montantNet);
      const esp = Math.round(net * 0.6 / 5) * 5, wave = net - esp;
      const recu = k.incoherent ? esp : net;
      const r = await api('POST', '../api/v1/vente/cloturer/vno', { venteId: v, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '',
        userVendeurId: C.ADMIN, montantRecu: recu, montantRemis: 0, montantPaye: net, totalRecap: net, partTP: 0, typeRegleId: '1', clientId: '',
        nom: '', commentaire: '', banque: '', lieux: '', marge: data.marge || 0, data,
        reglements: [{ typeReglement: '1', montant: esp, montantAttentu: net }, { typeReglement: '10', montant: wave, montantAttentu: net }] });
      const titre = k.id + (k.incoherent ? '' : ' (témoin)') + ' : net ' + net + ' F, règlements espèces ' + esp + ' + WAVE ' + wave + ', montantRecu ' + recu + ', montantPaye ' + net;
      if (r.success !== true) {
        /* contre-vérification Codex du 20/12 : le refus doit venir de la règle des montants, sans aucune écriture */
        const traces = q("SELECT CONCAT((SELECT COUNT(*) FROM mvttransaction WHERE pkey = '" + v + "'), '|', (SELECT COUNT(*) FROM vente_reglement WHERE vente_id = '" + v + "'),"
          + " '|', (SELECT COUNT(*) FROM t_recettes WHERE str_REF_FACTURE = '" + v + "'), '|', (SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'))");
        ok(titre + ' — clôture refusée par la règle « montant reçu inférieur au montant payé », sans mouvement, règlement ni recette, vente toujours en cours',
          k.incoherent && r.http === 200 && /inférieur au montant payé/.test(r.msg || '') && traces === '0|0|0|is_Process', JSON.stringify({ http: r.http, msg: r.msg, traces }));
        continue;
      }
      const m = mouvement(v), d = dette(v), regl = reglements(v);
      ok(titre + ' — attendu : aucun différé inventé (reste dû 0, aucune dette)', m.reste === 0 && d === 0, JSON.stringify({ mvt: m, dette: d }));
      ok(titre + ' — attendu : argent enregistré (payé) = somme des règlements', m.paye === regl, 'payé ' + m.paye + ' ; règlements ' + regl);
    }
    const apres = await balance(api, '1', JOUR);
    ok('Attendu : balance du jour, différé clients des ventes au comptant +0 (tout est payé)', apres.comptant - avant.comptant === 0,
      'différé comptant ' + avant.comptant + ' -> ' + apres.comptant + ' (Δ ' + (apres.comptant - avant.comptant) + ')');
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
    process.exitCode = C.bilan() ? 1 : 0;
  }
})();
