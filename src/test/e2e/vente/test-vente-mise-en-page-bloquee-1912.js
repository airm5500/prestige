/* ECRAN DE VENTE VIDE (photo du 19/12) : vente assurance rechargee, ligne « Type / Nature / Vendeur » remplie (Assurance,
 * Prescription, vendeur), titre « VENTE AU COMPTANT », et rien dessous : ni client, ni produit, ni grille, ni reglement.
 *
 * Reproduit le 19/12 sur domain7 : c'est l'ecran qu'on obtient quand les mises en page d'ExtJS restent suspendues
 * (Ext.suspendLayouts sans resumeLayouts : une erreur entre les deux) ; tout ce qui est ajoute ensuite (la vue de la
 * vente) n'est jamais dessine, jusqu'au rechargement de la page. Quatre ecrans suspendent les mises en page sans
 * protection (suggestion de commande, filtres multiples, parametres de calcul, activite des equipes).
 * Le titre « VENTE AU COMPTANT » d'une vente assurance rechargee est un defaut a part, deja releve le 12/12
 * (test-assurance-mises-en-page-1212, « anterieur »).
 *
 * Vrai chemin de l'ecran (souris et clavier), a 1366 x 700 (l'ecran de la photo) :
 *  1. vente assurance : client a deux tiers payants (70 %, 20 %), bon, deux produits dont un en quantite 2, mise en
 *     attente ; reprise par SERVICE CLIENT > Ventes, icone « Modifier » : titre « VENTE ASSURANCE », ecran dessine ;
 *  2. erreur d'un autre ecran simulee entre suspension et reprise des mises en page (comme une colonne absente dans la
 *     suggestion) ; puis mise en attente et nouvelle reprise de la vente : en moins de 5 s la vue de la vente est
 *     dessinee (bloc assure, grille avec ses 2 lignes, reglement), mises en page reprises, titre « VENTE ASSURANCE » ;
 *  3. l'incident est remonte au support (t_application_event, relu en base), une seule fois ;
 *  4. les quatre ecrans fragiles : une erreur pendant leur geste ne laisse plus les mises en page suspendues ;
 *  5. rapprochement ecran = base (lignes, total, client, tiers payant principal) ; bilan : vente non cloturee, aucun
 *     reglement ni mouvement ; jeu d'essai, incidents et anomalies du test retires.
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q } = L;

const MSG_SIMULE = 'ZZE2E erreur simulee entre suspension et reprise des mises en page';
const MSG_FILET = 'Mises en page restées suspendues';
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
/* incidents du filet deja presents (base partagee) : remis tels quels a la fin, seuls ceux du test sont retires */
const filetAvant = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(id, ':', occurrences, ':', DATE_FORMAT(last_seen_at, '%Y-%m-%d %H:%i:%s.%f')) SEPARATOR ','), '')
  FROM t_application_event WHERE message_court LIKE '${MSG_FILET}%'`).split(',').filter(Boolean).map((x) => x.split(':'))
  .map(([id, occ, ...d]) => ({ id, occ, vu: d.join(':') }));

const ecran = (p) => p.evaluate(() => {
  const v = testextjs.app.getController('VenteCtr'), vue = v.getDoventemanager();
  const vno = Ext.ComponentQuery.query('doventemanager #contenu ventevno')[0], g = v.getVnogrid(), a = v.getAssureContainer();
  const h = (c) => (c && c.rendered && c.el ? c.el.getHeight() : 0);
  const regl = Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0];
  return { suspendu: Ext.AbstractComponent.layoutSuspendCount, titre: vue.title, type: v.getSafeComboValue('getTypeVenteCombo', '?'),
    vue: h(vno), grille: h(g), assure: a && a.isVisible(true) ? h(a) : 0, reglement: regl && regl.isVisible(true) ? h(regl) : 0,
    lignes: g ? g.getStore().getRange().map((r) => r.get('intCIP') + ':' + r.get('intQUANTITY') + ':' + r.get('intPRICE')).sort().join(',') : '',
    total: v.getTotalField() ? String(v.getTotalField().getValue()) : '',
    nomAssure: v.getNomAssure() ? String(v.getNomAssure().getValue() || '') : '' };
});
const dessinee = (e) => e.suspendu === 0 && e.vue > 200 && e.grille > 100 && e.assure > 20 && e.reglement > 10;

async function reprendre(p, ref, venteId) {
  await vues.ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
  await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager gridpanel').some((x) => x.isVisible(true)), null, { timeout: 60000 });
  const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
  await rangee.waitFor({ timeout: 30000 });
  await rangee.locator('.act-modifier').first().click();
  await p.waitForFunction((id) => { try { const c = testextjs.app.getController('VenteCtr'); return c.current && c.current.lgPREENREGISTREMENTID === id
    && c.getVnogrid().getStore().getCount() === 2 && !c.getVnogrid().getStore().isLoading(); } catch (e) { return false; } }, venteId, { timeout: 60000 });
}
async function attendreDessin(p, delai) {
  const t0 = Date.now(); let e = await ecran(p);
  while (!dessinee(e) && Date.now() - t0 < delai) { await p.waitForTimeout(250); e = await ecran(p); }
  e.ms = Date.now() - t0; return e;
}

function nettoyerIncidents() {
  q(`DELETE FROM t_application_event WHERE message_court LIKE '%ZZE2E%' AND last_seen_at >= '${DEBUT}';
     DELETE FROM t_anomalie_employe WHERE message LIKE '%ZZE2E%' AND created_at >= '${DEBUT}'`);
  const garder = filetAvant.map((x) => "'" + x.id + "'").join(',') || "''";
  q(`DELETE FROM t_application_event WHERE message_court LIKE '${MSG_FILET}%' AND id NOT IN (${garder})`);
  filetAvant.forEach((x) => q(`UPDATE t_application_event SET occurrences = ${x.occ}, last_seen_at = '${x.vu}' WHERE id = '${x.id}'`));
}

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const TP1 = A.tiersPayant('MPB1', '1');
    const TP2 = A.tiersPayant('MPB2', '1');
    const P = [0, 1].map((i) => L.produitSimple(80 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Precondition : deux produits distincts a CIP unique', P[0].id !== P[1].id && cips.every(Boolean), cips.join(','));
    sess = await A.connecter();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1366, height: 700 });
    await A.clientAssure(api, 'MPB', [{ tp: TP1, taux: 70 }, { tp: TP2, taux: 20 }]);

    /* 1. vente assurance par les ecrans, mise en attente, reprise */
    await L.nouvelleVente(p);
    await L.passerEnAssurance(p);
    await L.choisirClient(p, A.MARQUE + ' MPB');
    await L.saisirBon(p, 1, A.MARQUE + '-BON-MPB');
    await L.taperArticle(p, cips[0]);
    await L.taperArticle(p, cips[1]);
    await L.taperArticle(p, cips[1]);
    const venteId = await L.venteCourante(p); L.noterVente(venteId);
    const avant = await ecran(p);
    const ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`);
    ok('1. Vente assurance saisie par les ecrans : titre VENTE ASSURANCE, ecran dessine', avant.titre === 'VENTE ASSURANCE' && dessinee(avant), JSON.stringify(avant));
    await vues.cliquer(p, 'doventemanager #btnStandBy');
    await p.waitForTimeout(2500);
    await reprendre(p, ref, venteId);
    const e1 = await attendreDessin(p, 5000);
    ok('1. Reprise (« Modifier ») : titre VENTE ASSURANCE (et non VENTE AU COMPTANT)', e1.titre === 'VENTE ASSURANCE' && e1.type === '2', JSON.stringify({ titre: e1.titre, type: e1.type }));
    ok('1. Reprise : ecran dessine (vue, grille, bloc assure, reglement)', dessinee(e1), JSON.stringify(e1));

    /* 2. erreur d'un autre ecran entre suspension et reprise des mises en page, puis nouvelle reprise de la vente */
    await vues.cliquer(p, 'doventemanager #btnStandBy');
    await p.waitForTimeout(2500);
    await p.evaluate((m) => { setTimeout(() => { Ext.suspendLayouts(); throw new Error(m); }, 0); }, MSG_SIMULE);
    /* le filet reprend les mises en page en moins d'une seconde ; puis la caissiere passe a l'ecran des ventes */
    const reprise = await p.evaluate(async () => { const t0 = performance.now(); await new Promise((r) => setTimeout(r, 50));
      const vu = Ext.AbstractComponent.layoutSuspendCount;
      while (Ext.AbstractComponent.layoutSuspendCount > 0 && performance.now() - t0 < 3000) { await new Promise((r) => setTimeout(r, 50)); }
      return { suspenduApresErreur: vu, ms: Math.round(performance.now() - t0), reste: Ext.AbstractComponent.layoutSuspendCount }; });
    ok('2. Erreur simulee : mises en page suspendues, puis reprises par le filet en moins de 1,2 s', reprise.suspenduApresErreur > 0 && reprise.reste === 0 && reprise.ms < 1200, JSON.stringify(reprise));
    await p.waitForTimeout(1500);
    let repriseFaite = true, motif = '';
    try { await reprendre(p, ref, venteId); } catch (e) { repriseFaite = false; motif = String(e.message).split('\n')[0]; }
    ok('2. Apres l\'erreur : la liste des ventes se dessine et la vente se reprend par « Modifier »', repriseFaite, motif || 'reprise faite');
    const e2 = await attendreDessin(p, 5000);
    await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'vente-mise-en-page-bloquee-1912.png') });
    ok('2. Apres une erreur qui laisse les mises en page suspendues : vente reprise dessinee en moins de 5 s (vue, grille, assure, reglement)',
      dessinee(e2), JSON.stringify(e2));
    ok('2. Titre VENTE ASSURANCE, 2 lignes affichees', e2.titre === 'VENTE ASSURANCE' && e2.lignes.split(',').length === 2, JSON.stringify({ titre: e2.titre, lignes: e2.lignes }));

    /* 3. incident remonte au support, une fois (relu en base) */
    await p.waitForTimeout(1500);
    const incidents = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(niveau, '|', occurrences, '|', message_court) SEPARATOR ' ## '), '') FROM t_application_event
      WHERE message_court LIKE '${MSG_FILET}%' AND last_seen_at >= '${DEBUT}'`);
    ok('3. Incident « mises en page restees suspendues » remonte au support (t_application_event), une seule fois',
      /^WARN\|\d+\|Mises en page restées suspendues/.test(incidents) && incidents.split(' ## ').length === 1, incidents || 'aucun');

    /* 4. les quatre ecrans fragiles : une erreur pendant leur geste ne laisse plus les mises en page suspendues */
    const fragiles = await p.evaluate(() => {
      const res = {}, boom = () => { throw new Error('ZZE2E erreur de geste'); };
      const essai = (nom, cls, f) => {
        const C = Ext.ClassManager.get(cls);
        if (!C) { res[nom] = 'classe absente'; return; }
        const avant = Ext.AbstractComponent.layoutSuspendCount;
        try { f(C.prototype); } catch (e) { /* attendue */ }
        res[nom] = Ext.AbstractComponent.layoutSuspendCount - avant;
        while (Ext.AbstractComponent.layoutSuspendCount > avant) { Ext.resumeLayouts(true); }
      };
      essai('suggestion (colonnes extranet)', 'testextjs.view.sm_user.suggerercde.SuggerercdeManager', (pr) => pr.majColonnesExtranet.call({},
        { down: () => null }, { getProxy: () => ({ getReader: () => ({ jsonData: { extranet: { libelle: 'X', stockAffiche: true } } }) }) }));
      essai('filtres multiples (presentation)', 'testextjs.view.commun.FiltresMulti', (pr) => pr.changerPresentation.call({ construire: boom, self: { CLE_PREF: 'x' } }, 'x', false));
      essai('parametres de calcul (affichage)', 'testextjs.view.commandemanagement.analyse.ParametresCalcul', (pr) => pr.afficher.call({ removeAll: boom }, [], true));
      essai('activite des equipes (masques)', 'testextjs.view.activiteequipes.ActiviteEquipes', (pr) => pr.appliquerMasques.call({ masques: [], down: () => ({}),
        cadresMasquables: () => [{ itemId: 'x', setVisible: boom }] }));
      return res;
    });
    const restes = Object.keys(fragiles).filter((k) => fragiles[k] !== 0);
    ok('4. Quatre ecrans fragiles : une erreur pendant le geste ne laisse aucune suspension de mise en page', restes.length === 0, JSON.stringify(fragiles));

    /* 5. rapprochement ecran = base, bilan */
    const lignesB = q(`SELECT GROUP_CONCAT(CONCAT(f.int_CIP, ':', d.int_QUANTITY, ':', d.int_PRICE) ORDER BY f.int_CIP) FROM t_preenregistrement_detail d
      JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '${venteId}'`);
    const base = q(`SELECT CONCAT_WS('|', c.str_FIRST_NAME, p.int_PRICE, p.lg_TYPE_VENTE_ID) FROM t_preenregistrement p LEFT JOIN t_client c ON c.lg_CLIENT_ID = p.lg_CLIENT_ID
      WHERE p.lg_PREENREGISTREMENT_ID = '${venteId}'`).split('|');
    const tpB = q(`SELECT GROUP_CONCAT(CONCAT(cc.lg_TIERS_PAYANT_ID, ':', x.int_PERCENT) ORDER BY x.int_PERCENT DESC) FROM t_preenregistrement_compte_client_tiers_payent x
      JOIN t_compte_client_tiers_payant cc ON cc.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = x.lg_COMPTE_CLIENT_TIERS_PAYANT_ID WHERE x.lg_PREENREGISTREMENT_ID = '${venteId}'`);
    ok('5. Rapprochement : lignes de l\'ecran (CIP, quantite, montant) = base, avant et apres l\'incident', e2.lignes === lignesB.split(',').sort().join(',') && e1.lignes === e2.lignes && avant.lignes === e2.lignes,
      'ecran ' + e2.lignes + ' ; base ' + lignesB);
    ok('5. Rapprochement : total, client, type et tiers payant principal = base', Number(String(e2.total).replace(/\D/g, '')) === Number(base[1])
      && e2.nomAssure === base[0] && base[2] === '2' && tpB.split(',')[0] === TP1 + ':70', JSON.stringify({ total: e2.total, nom: e2.nomAssure, base, tpB }));
    ok('5. Bilan : vente non cloturee, aucun reglement ni mouvement de caisse',
      q(`SELECT CONCAT(str_STATUT, '|', (SELECT COUNT(*) FROM vente_reglement WHERE vente_id = '${venteId}'), '|', (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${venteId}'))
        FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`) === 'is_Process|0|0', venteId);
    const autres = sess.erreurs.filter((m) => m.indexOf('ZZE2E') < 0);
    ok('Aucune erreur JavaScript (hors erreur simulee)', autres.length === 0, autres.join(' | '));
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    nettoyerIncidents();
    ok('Incidents et anomalies du test retires, incidents anterieurs remis', q(`SELECT COUNT(*) FROM t_application_event WHERE (message_court LIKE '%ZZE2E%' OR message_court LIKE '${MSG_FILET}%') AND last_seen_at >= '${DEBUT}'`) === '0'
      && q(`SELECT COUNT(*) FROM t_anomalie_employe WHERE message LIKE '%ZZE2E%' AND created_at >= '${DEBUT}'`) === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
