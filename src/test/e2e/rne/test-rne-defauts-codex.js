/* TICKET RNE : defauts releves par la contre-verification Codex du 22/12 (docs/notices/codex-rne-2212/RETOUR_CODEX.md),
 * reproduits par le vrai chemin de l'ecran. Chaque constat doit echouer sur le code d'avant la correction.
 *  1. vente assurance : le RNE porte la part du client, pas le total net ;
 *  2. deux relances simultanees : un seul envoi a la FNE ;
 *  3. avoir demande par l'API sur une vente non annulee : refuse ;
 *  4. vente non certifiee puis annulee : la relance est refusee ;
 *  5. vente assurance avec une ligne au comptant : la vente comptant liee est certifiee aussi ;
 *  7. erreur technique (taux de TVA inconnu) : la vente reste visible dans le suivi (ligne NON_CERTIFIE).
 * Simulation de la FNE par prestige.rne.simulation (jamais d'envoi reel). Meme lancement que test-rne-ticket.js.
 */
const { execFileSync } = require('child_process');
const L = require('../ligne-comptant/commun');
const K = require('../kit/vente-kit');
const { ok, q, exec, A } = L;

const PORT = process.env.RNE_ASADMIN_PORT || '11048';
const ASADMIN = process.env.ASADMIN || 'D:/payara5/payara5/bin/asadmin.bat';
function simulation(mode) {
  const env = Object.assign({}, process.env, { AS_JAVA: process.env.AS_JAVA || 'C:/Program Files/Eclipse Adoptium/jdk-17.0.20.101-hotspot' });
  const args = mode ? ['--port', PORT, 'create-system-properties', 'prestige.rne.simulation=' + mode]
    : ['--port', PORT, 'delete-system-property', 'prestige.rne.simulation'];
  try { execFileSync('cmd', ['/c', ASADMIN].concat(args), { env, encoding: 'utf8', stdio: 'pipe' }); } catch (e) { if (mode) { throw e; } }
}
const rne = (id) => {
  const r = q("SELECT CONCAT_WS('|', statut, montant, IFNULL(reference,''), essais, IFNULL(message,'')) FROM t_rne_vente WHERE vente_id = '" + id + "'");
  if (!r) { return null; }
  const c = r.split('|');
  return { statut: c[0], montant: Number(c[1]), reference: c[2], essais: Number(c[3]), message: c[4] };
};
const api = (p, url) => p.evaluate(async (u) => (await fetch(u, { method: 'POST' })).json(), url);
// arrondi de l'application (DateConverter.arrondiModuloOfNumber) : au 5 le plus proche, 1631 -> 1630, 1633 -> 1635
const arrondi5 = (v) => (v <= 0 ? 0 : (v % 5 <= 2 ? v - (v % 5) : v - (v % 5) + 5));

async function vendreComptant(p, produits, avantCloture) {
  await L.nouvelleVente(p);
  for (const P of produits) { await L.taperArticle(p, L.cip(P)); }
  const id = await L.venteCourante(p);
  L.noterVente(id);
  if (avantCloture) { avantCloture(id); }
  const fin = await K.terminerComptant(p);
  return { id, fin };
}

(async () => {
  const P = [L.produitSimple(6), L.produitSimple(7), L.produitSimple(8)];
  A.ouvrirCaisse();
  A.parametre('KEY_RNE_TICKET', '1');
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre('KEY_PRIX_REF_CAISSE', '0');
  const TP = A.tiersPayant('RNE', '1');
  simulation('ok');
  const sess = await L.connecterEtOuvrirVente();
  const { p } = sess;
  try {
    /* ---- 1 et 5 : vente assurance 70 %, deuxieme ligne au comptant ---- */
    await A.clientAssure(sess.api, 'RNE', [{ tp: TP, taux: 70 }]);
    await L.passerEnAssurance(p);
    await L.choisirClient(p, L.MARQUE + ' RNE');
    await L.saisirBon(p, 1, L.MARQUE + '-BON-RNE');
    for (const P0 of P) { await L.taperArticle(p, L.cip(P0)); }
    const vo = await L.venteCourante(p);
    L.noterVente(vo);
    await L.cocher(p, L.cip(P[1]));
    const fin = await L.terminerVente(p, false);
    const liee = fin.venteLiee || L.venteLieeDe(vo);
    const partClient = Number(q("SELECT int_CUST_PART FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + vo + "'"));
    const bVo = rne(vo);
    ok('1. Vente assurance : le RNE porte la part du client (arrondie à 5), pas le total net',
      bVo && bVo.montant === arrondi5(partClient) && bVo.montant < P[0].pu + P[2].pu, JSON.stringify({ rne: bVo, partClient, total: P[0].pu + P[2].pu }));
    const bLiee = liee ? rne(liee) : null;
    ok('5. Vente comptant liée : certifiée aussi, pour son montant', !!liee && bLiee && bLiee.statut === 'CERTIFIE' && bLiee.montant === arrondi5(P[1].pu),
      JSON.stringify({ liee, rne: bLiee }));

    /* ---- 2 : deux relances simultanees d'une vente non certifiee ---- */
    simulation('horsligne');
    const v2 = await vendreComptant(p, [P[0]]);
    simulation('ok');
    const [r1, r2] = await p.evaluate(async (v) => Promise.all([1, 2].map(async () => (await fetch('../api/v1/rne/' + v + '/relancer', { method: 'POST' })).json())), v2.id);
    const b2 = rne(v2.id);
    ok('2. Deux relances simultanées : un seul envoi à la FNE (deux essais en tout), une seule référence', b2 && b2.statut === 'CERTIFIE' && b2.essais === 2,
      JSON.stringify({ b2, r1, r2 }));

    /* ---- 3 : avoir par l'API sur une vente certifiee non annulee ---- */
    const av = await api(p, '../api/v1/rne/' + v2.id + '/avoir');
    ok('3. Avoir demandé sur une vente non annulée : refusé, rien envoyé', av.success !== true && rne(v2.id).statut === 'CERTIFIE', JSON.stringify(av));

    /* ---- 4 : non certifiee, annulee, puis relance ---- */
    simulation('horsligne');
    const v4 = await vendreComptant(p, [P[2]]);
    simulation('ok');
    await L.annulerVente(p, q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v4.id + "'"));
    const rel = await api(p, '../api/v1/rne/' + v4.id + '/relancer');
    const b4 = rne(v4.id);
    ok('4. Vente annulée non certifiée : la relance est refusée, rien envoyé', rel.success !== true && b4 && b4.statut !== 'CERTIFIE' && b4.essais === 1,
      JSON.stringify({ rel, b4 }));

    /* ---- 7 : taux de TVA inconnu sur une ligne : la vente reste suivie ---- */
    const v7 = await vendreComptant(p, [P[1]], (id) => exec("UPDATE t_preenregistrement_detail SET valeurTva = 5 WHERE lg_PREENREGISTREMENT_ID = '" + id + "'"));
    const b7 = rne(v7.id);
    ok('7. Erreur technique : ligne NON_CERTIFIE gardée avec son motif et le montant payé (visible dans le suivi)', b7 && b7.statut === 'NON_CERTIFIE' && b7.message.length > 0
      && b7.montant === arrondi5(Number(q("SELECT montantNet FROM mvttransaction WHERE pkey = '" + v7.id + "'"))) && b7.montant > 0,
      JSON.stringify({ b7, rep: v7.fin.rne }));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    L.noterVente(await L.venteCourante(p).catch(() => null));
    await sess.b.close();
    simulation(null);
    exec('DELETE FROM t_rne_vente WHERE vente_id IN (' + A.liste(A.ventesDuTest()) + ')');
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
