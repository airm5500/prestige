/* DÉFAUT SOUPÇONNÉ PAR CODEX LE 20/12, POINT 1 : MODIFICATION D'UNE VENTE EN DÉPÔT.
 * SalesServiceImpl.cloneVente construit la contre-écriture de la vente modifiée sans recopier emplacementVente ;
 * PerimetreVenteSql répartit l'officine et le dépôt selon ce champ (NULL = officine).
 * Scénario (vrai chemin : API de l'écran de vente, en dépôt) : une vente jouée DANS un dépôt d'extension depuis
 * l'officine, puis modifiée depuis l'officine (bouton « Modifier » : modifier-vente-terme, quantité changée, nouvelle
 * clôture). Jeux variés :
 *   A. comptant espèces, 3 boîtes -> 2 boîtes ;
 *   B. comptant laissé en différé (rien encaissé), 4 boîtes -> 1 boîte ;
 *   C. comptant partiellement payé (500 F reçus), 3 boîtes -> 2 boîtes, toujours 500 F reçus.
 * Attendu (bilan avant / après, balance de l'officine et balance du dépôt, même jour) :
 *   officine : chiffre d'affaires +0 et différé clients +0 ;
 *   dépôt : chiffre d'affaires + nets des ventes de remplacement, différé + restes dus des ventes de remplacement.
 *   Les trois écritures (vente d'origine, contre-écriture, vente de remplacement) portent le dépôt.
 * Risque (Codex) : officine −montant d'origine, dépôt montant d'origine + nouveau montant.
 * FAIL = défaut confirmé. Lancement seul :
 *   BASE=http://localhost:13090/prestige node src/test/e2e/caisse/test-modif-vente-depot-2012.js
 */
const { C, aujourdhui, balance, client, mouvement, dette } = require('./defauts-caisse-2012-commun');
const { ok, q, exec } = C;

const DEPOT = C.MARQUE + '-DEPOT-2012';
const JOUR = aujourdhui();

function poserDepot(p) {
  const compte = q('SELECT lg_COMPTE_CLIENT_ID FROM t_compte_client LIMIT 1');
  exec("INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME,"
    + " str_PHONE, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION) VALUES ('" + DEPOT + "', '" + compte + "', 'DEPOT ZZAUDIT 2012',"
    + " 'E2E', 'ABOBO', 'KOFFI', 'Jean', '0708000000', NOW(), NOW(), 'enable', '2', 0)");
  exec("INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID,"
    + " str_STATUT, int_UG, VERSION) VALUES ('" + DEPOT + "-S', '" + p.id + "', 200, 200, NOW(), NOW(), '" + DEPOT + "', 'enable', 0, 0)");
  /* retirés après les ventes (restaurations : jouées par C.nettoyer, une fois les ventes supprimées, en ordre INVERSE :
     le dépôt lui-même est donc posé en premier, pour partir en dernier) */
  C.etat.restaurations.push("DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '" + DEPOT + "'",
    "DELETE FROM reference WHERE emplacement_id = '" + DEPOT + "'",
    "DELETE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '" + DEPOT + "'",
    "DELETE FROM hmvtproduit WHERE lg_EMPLACEMENT_ID = '" + DEPOT + "'");
}

(async () => {
  C.ouvrirCaisse();
  const P = C.produit(7, 300);
  poserDepot(P);
  const sess = await C.connecter();
  const { api } = sess;
  const V = C.venteComptant(api);
  try {
    const avantO = await balance(api, '1', JOUR), avantD = await balance(api, DEPOT, JOUR);
    ok('Précondition : balances de l\'officine et du dépôt lisibles', !!avantO.brut.ventilation && !!avantD.brut.ventilation,
      JSON.stringify(avantD.brut).slice(0, 200));
    const CAS = [
      { id: 'A', qte: 3, qte2: 2, mode: '1' },
      { id: 'B', qte: 4, qte2: 1, mode: '4', recu: 0 },
      { id: 'C', qte: 3, qte2: 2, mode: '4', recu: 500 }
    ];
    let attenduCa = 0, attenduDiff = 0;
    for (const k of CAS) {
      const cl = k.mode === '4' ? client('DEP' + k.id) : '';
      const v = await V.ajouter(P, k.qte, null, { depotVenteId: DEPOT });
      const c1 = await V.cloturer(v, { mode: k.mode, clientId: cl, recu: k.recu === undefined ? null : k.recu });
      const dep = q("SELECT IFNULL(lg_EMPLACEMENT_VENTE_ID, 'NULL') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
      ok(k.id + ' précondition : vente de ' + k.qte + ' boîtes validée DANS le dépôt (' + (k.qte * P.pu) + ' F)', c1.success === true && dep === DEPOT,
        JSON.stringify({ succes: c1.success, msg: c1.msg, depot: dep }));
      await api('PUT', '../api/v1/vente/modifier-vente-terme/' + v);
      const copie = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_PARENT_ID = '" + v + "' AND copy = 1 AND str_STATUT = 'is_Process' LIMIT 1");
      if (copie) { C.etat.ventes.push(copie); }
      const ligne = q("SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + copie + "' LIMIT 1");
      const u = await api('POST', '../api/v1/vente/update/item/vno', { itemId: ligne, itemPu: P.pu, qte: k.qte2, qteServie: k.qte2, produitId: P.id, venteId: copie });
      const c2 = await V.cloturer(copie, { mode: k.mode, clientId: cl, recu: k.recu === undefined ? null : k.recu });
      ok(k.id + ' précondition : modification validée depuis l\'officine (' + k.qte + ' -> ' + k.qte2 + ' boîtes)', !!copie && u.success !== false && c2.success === true,
        JSON.stringify({ copie, maj: u.success, msgMaj: u.msg, succes: c2.success, msg: c2.msg }));
      const contre = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '" + v + "' AND int_PRICE < 0 LIMIT 1");
      if (contre) { C.etat.ventes.push(contre); }
      const depots = [v, contre, copie].map((x) => q("SELECT IFNULL(lg_EMPLACEMENT_VENTE_ID, 'NULL') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + x + "'"));
      ok(k.id + ' attendu : vente d\'origine, contre-écriture et vente de remplacement portent toutes le dépôt',
        !!contre && depots.every((d) => d === DEPOT), 'origine | contre-écriture | remplacement = ' + depots.join(' | '));
      const m = mouvement(copie);
      attenduCa += m.net;
      attenduDiff += m.reste;
      ok(k.id + ' contrôle : reste dû de la vente de remplacement = dette du client', m.reste === dette(copie) || k.mode === '1',
        JSON.stringify({ mvt: m, dette: dette(copie) }));
    }
    const apresO = await balance(api, '1', JOUR), apresD = await balance(api, DEPOT, JOUR);
    const dO = { ca: apresO.ca - avantO.ca, differe: apresO.differe - avantO.differe };
    const dD = { ca: apresD.ca - avantD.ca, differe: apresD.differe - avantD.differe };
    ok('Attendu : balance de l\'OFFICINE inchangée par les ventes du dépôt modifiées (CA +0, différé clients +0)', dO.ca === 0 && dO.differe === 0,
      'officine : CA ' + avantO.ca + ' -> ' + apresO.ca + ' (Δ ' + dO.ca + '), différé ' + avantO.differe + ' -> ' + apresO.differe + ' (Δ ' + dO.differe + ')');
    ok('Attendu : balance du DÉPÔT = ventes de remplacement seules (CA +' + attenduCa + ', différé +' + attenduDiff + ')', dD.ca === attenduCa && dD.differe === attenduDiff,
      'dépôt : CA Δ ' + dD.ca + ', différé Δ ' + dD.differe);
    ok('Contrôle : officine + dépôt = ventes de remplacement (le total global reste juste)', dO.ca + dD.ca === attenduCa && dO.differe + dD.differe === attenduDiff,
      (dO.ca + dD.ca) + ' / ' + attenduCa + ' ; ' + (dO.differe + dD.differe) + ' / ' + attenduDiff);
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
    ok('Dépôt d\'essai retiré', q("SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '" + DEPOT + "'") === '0');
    process.exitCode = C.bilan() ? 1 : 0;
  }
})();
