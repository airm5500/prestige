/* ECRAN DE VENTE VIDE (photo du 19/12) : vente assurance rechargee, ligne « Type / Nature / Vendeur » remplie (Assurance,
 * Prescription, vendeur), titre « VENTE AU COMPTANT », et rien dessous : ni client, ni produit, ni grille, ni reglement.
 *
 * Reproduit le 19/12 sur domain7 : c'est l'ecran qu'on obtient quand les mises en page d'ExtJS restent suspendues
 * (Ext.suspendLayouts sans resumeLayouts : une erreur entre les deux) ; tout ce qui est ajoute ensuite (la vue de la
 * vente) n'est jamais dessine, jusqu'au rechargement de la page. Quatre ecrans suspendaient les mises en page sans
 * protection (suggestion de commande, filtres multiples, parametres de calcul, activite des equipes).
 * Le titre « VENTE AU COMPTANT » d'une vente assurance rechargee est un defaut a part, deja releve le 12/12
 * (test-assurance-mises-en-page-1212, « anterieur »).
 *
 * Vrai chemin de l'ecran (souris et clavier), a 1366 x 700 (l'ecran de la photo) :
 *  1. vente au comptant (un produit) mise en attente ; vente assurance (client a deux tiers payants 70 % et 20 %, bon,
 *     deux produits dont un en quantite 2) mise en attente ; reprise par SERVICE CLIENT > Ventes, « Modifier » :
 *     titre « VENTE ASSURANCE », ecran dessine ;
 *  2. rappels successifs par le numero (zone « N° ticket / scan ») : la vente au comptant puis la vente assurance ;
 *     le titre suit chaque vente (contre-verification Codex 4.3 : il restait « VENTE ASSURANCE » sur le comptant) ;
 *  3. erreur d'un autre ecran entre suspension et reprise des mises en page, juste avant le clic « Modifier » : la vente
 *     se charge pendant la suspension ; en moins de 5 s depuis le clic, la meme vue est dessinee (bloc assure, grille
 *     et ses 2 lignes, reglement), sans nouvelle navigation ; incident remonte au support, exactement une occurrence ;
 *  4. erreur pendant la reprise elle-meme (Codex 2.3) : remontee en ERROR, mises en page reprises ;
 *  5. les quatre ecrans fragiles : une erreur pendant leur geste ne laisse plus les mises en page suspendues ;
 *  6. rapprochement ecran = base (lignes, total, client, type, deux tiers payants) ; bilan : ventes non cloturees, aucun
 *     reglement ni mouvement.
 *  7. erreur au milieu d'une mise en page : le correctif existant (correctifs-affichage.js, point 4) libere le contexte
 *     d'ExtJS et remonte l'incident ; controle de non-regression (Codex 2.5, simule sans ce correctif) ;
 *  8. dix echecs de reprise espaces, puis une suspension ordinaire : toujours reprise (le filet ne s'arrete pas).
 * Incidents et anomalies : chaque signalement de la page du test porte en tete la marque de l'execution (requete
 * interceptee), seuls ceux-la sont retires, avec leurs occurrences detaillees ; ceux des autres postes ne sont pas
 * touches. Les signalements anterieurs a l'interception (chargement de la page) ne sont pas marques.
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q } = L;

const RUN = Array.from({ length: 8 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]).join('');
const MARQUE_RUN = 'ZZE2E-' + RUN;
const MSG_SIMULE = MARQUE_RUN + ' erreur simulee entre suspension et reprise des mises en page';
const CHAMP_NUM = 'doventemanager #preventeSearchField';
/* occurrences orphelines deja presentes (base partagee) : le test ne doit pas en ajouter */
const ORPHELINES = "SELECT COUNT(*) FROM t_application_event_occurrence o LEFT JOIN t_application_event e ON e.id = o.event_id WHERE e.id IS NULL";
const orphelinesAvant = q(ORPHELINES);

const ecran = (p) => p.evaluate(() => {
  const vnoId = (Ext.ComponentQuery.query('doventemanager #contenu ventevno')[0] || {}).id || null;
  const v = testextjs.app.getController('VenteCtr'), vue = v.getDoventemanager();
  const vno = Ext.ComponentQuery.query('doventemanager #contenu ventevno')[0], g = v.getVnogrid(), a = v.getAssureContainer();
  const h = (c) => (c && c.rendered && c.el ? c.el.getHeight() : 0);
  const regl = Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0];
  return { suspendu: Ext.AbstractComponent.layoutSuspendCount, titre: vue.title, type: v.getSafeComboValue('getTypeVenteCombo', '?'),
    vente: v.current ? v.current.lgPREENREGISTREMENTID : null, vnoId,
    vue: h(vno), grille: h(g), assure: a && a.isVisible(true) ? h(a) : 0, reglement: regl && regl.isVisible(true) ? h(regl) : 0,
    lignes: g ? g.getStore().getRange().map((r) => r.get('intCIP') + ':' + r.get('intQUANTITY') + ':' + r.get('intPRICE')).sort().join(',') : '',
    total: v.getTotalField() ? String(v.getTotalField().getValue()) : '',
    nomAssure: v.getNomAssure() ? String(v.getNomAssure().getValue() || '') : '' };
});
const dessinee = (e) => e.suspendu === 0 && e.vue > 200 && e.grille > 100 && e.assure > 20 && e.reglement > 10;

async function ouvrirListe(p, ref) {
  await vues.ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
  await require('../support/fenetre-vente-en-cours').repondre(p);
  await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager gridpanel').some((x) => x.isVisible(true)), null, { timeout: 60000 });
  const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
  await rangee.waitFor({ timeout: 30000 });
  return rangee;
}
const chargee = (p, id, n) => p.waitForFunction(([i, k]) => { try { const c = testextjs.app.getController('VenteCtr'); return c.current && c.current.lgPREENREGISTREMENTID === i
  && c.getVnogrid().getStore().getCount() === k && !c.getVnogrid().getStore().isLoading(); } catch (e) { return false; } }, [id, n], { timeout: 60000 });
async function attendreDessin(p, t0, delai, test) {
  let e = await ecran(p);
  while (!(test || dessinee)(e) && Date.now() - t0 < delai) { await p.waitForTimeout(100); e = await ecran(p); }
  e.ms = Date.now() - t0; return e;
}
async function rappelerParNumero(p, ref, id, n) {
  await vues.cliquer(p, CHAMP_NUM);
  await p.waitForTimeout(300);
  await p.keyboard.type(ref, { delay: 10 });
  await p.keyboard.press('Enter');
  await require('../support/fenetre-vente-en-cours').repondre(p, 4000);
  await chargee(p, id, n);
  await p.waitForTimeout(500);
}
/* incidents de l'execution, relus en base jusqu'a stabilite (ecriture asynchrone cote serveur) */
const incidents = (motif) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(niveau, '|', occurrences, '|', REPLACE(message_court, '[${MARQUE_RUN}] ', ''), '|', IF(IFNULL(stack_extrait, '') = '', 'sans pile', 'pile'))
  ORDER BY id SEPARATOR ' ## '), '') FROM t_application_event WHERE message_court LIKE '[${MARQUE_RUN}] ${motif}%'`);
/* relu jusqu'a deux lectures identiques a 1,5 s d'intervalle (ecriture asynchrone cote serveur) */
async function attendreIncident(p, motif, delai) {
  const t0 = Date.now(); let r = incidents(motif), prec = null;
  while (Date.now() - t0 < delai && (!r || r !== prec)) { prec = r; await p.waitForTimeout(1500); r = incidents(motif); }
  return r;
}
const idsRun = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", id, "'")), "''") FROM t_application_event WHERE message_court LIKE '%${MARQUE_RUN}%'`);
function nettoyerIncidents() {
  const ids = idsRun();
  q(`DELETE FROM t_application_event_occurrence WHERE event_id IN (${ids}); DELETE FROM t_application_event WHERE id IN (${ids});
     DELETE FROM t_anomalie_employe WHERE message LIKE '%${MARQUE_RUN}%'`);
  return ids;
}

(async () => {
  let sess = null, ventes = [];
  try {
    A.ouvrirCaisse();
    const TP1 = A.tiersPayant('MPB1', '1');
    const TP2 = A.tiersPayant('MPB2', '1');
    /* trois produits a CIP unique, pris a partir du rang 80 (un rang dont le CIP manque est saute) */
    const P = [], cips = [];
    for (let r = 80; P.length < 3 && r < 100; r++) {
      const x = L.produitSimple(r), c = L.cip(x);
      if (c && !cips.includes(c) && !P.some((y) => y.id === x.id)) { P.push(x); cips.push(c); }
    }
    ok('Precondition : trois produits distincts a CIP unique', new Set(P.map((x) => x.id)).size === 3 && cips.every(Boolean), cips.join(','));
    sess = await A.connecter();
    const { p, api } = sess;
    /* chaque signalement de cette page porte la marque de l'execution : nettoyage cible, rien d'autre n'est touche */
    await p.route('**/api/v1/support/events', (route) => {
      const r = route.request();
      if (r.method() !== 'POST') { return route.continue(); }
      try {
        const corps = JSON.parse(r.postData() || '{}');
        if (corps.messageCourt && corps.messageCourt.indexOf(MARQUE_RUN) < 0) { corps.messageCourt = '[' + MARQUE_RUN + '] ' + corps.messageCourt; }
        return route.continue({ postData: JSON.stringify(corps) });
      } catch (e) { return route.continue(); }
    });
    await p.route('**/api/v1/anomalies**', (route) => {
      const r = route.request();
      if (r.method() !== 'POST') { return route.continue(); }
      try {
        const corps = JSON.parse(r.postData() || '{}');
        if (corps.message !== undefined && String(corps.message).indexOf(MARQUE_RUN) < 0) { corps.message = '[' + MARQUE_RUN + '] ' + String(corps.message); }
        return route.continue({ postData: JSON.stringify(corps) });
      } catch (e) { return route.continue(); }
    });
    await p.setViewportSize({ width: 1366, height: 700 });
    await A.clientAssure(api, 'MPB', [{ tp: TP1, taux: 70 }, { tp: TP2, taux: 20 }]);

    /* 1. vente au comptant mise en attente, vente assurance mise en attente, reprise de l'assurance */
    await L.nouvelleVente(p);
    await L.taperArticle(p, cips[2]);
    const comptantId = await L.venteCourante(p); L.noterVente(comptantId); ventes.push(comptantId);
    const comptantRef = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${comptantId}'`);
    await vues.cliquer(p, 'doventemanager #btnStandBy');
    await p.waitForTimeout(2500);
    await L.nouvelleVente(p);
    await L.passerEnAssurance(p);
    await L.choisirClient(p, A.MARQUE + ' MPB');
    await L.saisirBon(p, 1, A.MARQUE + '-BON-MPB');
    await L.taperArticle(p, cips[0]);
    await L.taperArticle(p, cips[1]);
    await L.taperArticle(p, cips[1]);
    const venteId = await L.venteCourante(p); L.noterVente(venteId); ventes.push(venteId);
    const avant = await ecran(p);
    const ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`);
    ok('1. Vente assurance saisie par les ecrans : titre VENTE ASSURANCE, ecran dessine', avant.titre === 'VENTE ASSURANCE' && dessinee(avant), JSON.stringify(avant));
    await vues.cliquer(p, 'doventemanager #btnStandBy');
    await p.waitForTimeout(2500);
    let rangee = await ouvrirListe(p, ref);
    await rangee.locator('.act-modifier').first().click();
    await chargee(p, venteId, 2);
    const e1 = await attendreDessin(p, Date.now(), 5000);
    ok('1. Reprise (« Modifier ») : titre VENTE ASSURANCE (et non VENTE AU COMPTANT)', e1.titre === 'VENTE ASSURANCE' && e1.type === '2', JSON.stringify({ titre: e1.titre, type: e1.type }));
    ok('1. Reprise : ecran dessine (vue, grille, bloc assure, reglement)', dessinee(e1), JSON.stringify(e1));

    /* 2. rappels successifs par le numero : le titre suit la vente rappelee */
    await rappelerParNumero(p, comptantRef, comptantId, 1);
    const e2a = await ecran(p);
    ok('2. Rappel de la vente au comptant juste apres l\'assurance : titre VENTE AU COMPTANT, type 1, bloc assure cache',
      e2a.vente === comptantId && e2a.titre === 'VENTE AU COMPTANT' && e2a.type === '1' && e2a.assure === 0, JSON.stringify(e2a));
    await rappelerParNumero(p, ref, venteId, 2);
    const e2b = await attendreDessin(p, Date.now(), 5000);
    ok('2. Puis rappel de la vente assurance : titre VENTE ASSURANCE, ecran dessine', e2b.vente === venteId && e2b.titre === 'VENTE ASSURANCE' && dessinee(e2b), JSON.stringify(e2b));

    /* 3. erreur d'un autre ecran qui laisse les mises en page suspendues, juste avant le clic « Modifier » */
    await vues.cliquer(p, 'doventemanager #btnStandBy');
    await p.waitForTimeout(2500);
    rangee = await ouvrirListe(p, ref);
    /* l'erreur survient a l'arrivee des donnees de la vente (reponse de ventestats/<id>) : la vue, deja creee, est
       remplie pendant la suspension */
    await p.evaluate(([m, id]) => {
      const h = (conn, resp) => {
        try {
          if (/ventestats\//.test(String((resp && resp.request && resp.request.options && resp.request.options.url) || (resp && resp.responseURL) || ''))
            || String((resp && resp.responseText) || '').indexOf('"lgPREENREGISTREMENTID":"' + id + '"') >= 0) {
            Ext.Ajax.un('requestcomplete', h);
            Ext.suspendLayouts();
            setTimeout(() => { throw new Error(m); }, 0);
          }
        } catch (e) { /* */ }
      };
      Ext.Ajax.on('requestcomplete', h);
    }, [MSG_SIMULE, venteId]);
    const t0 = Date.now();
    await rangee.locator('.act-modifier').first().click();
    await chargee(p, venteId, 2);
    const aLaCharge = await ecran(p);
    console.log('   vente chargee ' + (Date.now() - t0) + ' ms apres le clic : ' + JSON.stringify(aLaCharge));
    const e3 = await attendreDessin(p, t0, 5000);
    await p.screenshot({ path: require('path').join(require('os').tmpdir(), 'vente-mise-en-page-bloquee-1912.png') });
    ok('3. Vente remplie pendant la suspension (donnees presentes, bloc assure pas encore dessine)', aLaCharge.suspendu > 0 && aLaCharge.lignes.split(',').length === 2
      && aLaCharge.assure === 0, JSON.stringify(aLaCharge));
    ok('3. Vente chargee pendant la suspension, puis la meme vue dessinee en moins de 5 s depuis le clic, sans nouvelle navigation',
      dessinee(e3) && e3.ms < 5000 && e3.vente === venteId && e3.vnoId === aLaCharge.vnoId, JSON.stringify(e3));
    ok('3. Titre VENTE ASSURANCE, type 2, 2 lignes affichees', e3.titre === 'VENTE ASSURANCE' && e3.type === '2' && e3.lignes.split(',').length === 2,
      JSON.stringify({ titre: e3.titre, type: e3.type, lignes: e3.lignes }));
    const inc3 = await attendreIncident(p, 'Mises en page restées suspendues', 10000);
    ok('3. Incident « mises en page restees suspendues » remonte au support : une ligne, une seule occurrence, WARN',
      /^WARN\|1\|Mises en page restées suspendues \(1\) : reprises automatiquement/.test(inc3) && inc3.split(' ## ').length === 1, inc3 || 'aucun');

    /* 4. erreur pendant la reprise elle-meme : remontee en ERROR, mises en page reprises */
    const r4 = await p.evaluate(async (m) => {
      const AC = Ext.AbstractComponent, origine = AC.flushLayouts; let leve = 0;
      try {
        AC.flushLayouts = function () { if (!leve) { leve++; throw new Error(m); } return origine.apply(this, arguments); };
        Ext.suspendLayouts();
        const t = performance.now();
        while (AC.layoutSuspendCount > 0 && performance.now() - t < 3000) { await new Promise((r) => setTimeout(r, 50)); }
        await new Promise((r) => setTimeout(r, 300));
        return { reste: AC.layoutSuspendCount, erreursLevees: leve, ms: Math.round(performance.now() - t) };
      } finally { AC.flushLayouts = origine; }
    }, 'ZZE2E echec simule de la mise en page');
    const inc4 = await attendreIncident(p, 'Reprise des mises en page en échec', 10000);
    ok('4. Erreur pendant la reprise : erreur levee une fois, compteur a 0', r4.reste === 0 && r4.erreursLevees === 1, JSON.stringify(r4));
    ok('4. Erreur pendant la reprise : remontee au support en ERROR, une occurrence, message et pile enregistres en base',
      /^ERROR\|1\|Reprise des mises en page en échec/.test(inc4) && inc4.indexOf('echec simule') > 0 && /\|pile$/.test(inc4) && inc4.split(' ## ').length === 1, inc4 || 'aucun');
    const e4 = await ecran(p);
    ok('4. Ecran de vente toujours dessine apres l\'incident', dessinee(e4), JSON.stringify(e4));

    /* 5. les quatre ecrans fragiles : une erreur pendant leur geste ne laisse plus les mises en page suspendues */
    const fragiles = await p.evaluate((m) => {
      const res = {}; let atteint = 0; const boom = () => { atteint++; throw new Error(m); };
      const essai = (nom, cls, f) => {
        const C = Ext.ClassManager.get(cls);
        if (!C) { res[nom] = 'classe absente'; return; }
        const avant = Ext.AbstractComponent.layoutSuspendCount, a0 = atteint;
        let levee = false;
        try { f(C.prototype); } catch (e) { levee = true; }
        res[nom] = levee && (atteint > a0 || nom.indexOf('suggestion') === 0) ? Ext.AbstractComponent.layoutSuspendCount - avant : 'geste non atteint';
        while (Ext.AbstractComponent.layoutSuspendCount > avant) { Ext.resumeLayouts(true); }
      };
      essai('suggestion (colonnes extranet)', 'testextjs.view.sm_user.suggerercde.SuggerercdeManager', (pr) => pr.majColonnesExtranet.call({},
        { down: () => null }, { getProxy: () => ({ getReader: () => ({ jsonData: { extranet: { libelle: 'X', stockAffiche: true } } }) }) }));
      essai('filtres multiples (presentation)', 'testextjs.view.commun.FiltresMulti', (pr) => pr.changerPresentation.call({ construire: boom, self: { CLE_PREF: 'x' } }, 'x', false));
      essai('parametres de calcul (affichage)', 'testextjs.view.commandemanagement.analyse.ParametresCalcul', (pr) => pr.afficher.call({ removeAll: boom }, [], true));
      essai('activite des equipes (masques)', 'testextjs.view.activiteequipes.ActiviteEquipes', (pr) => pr.appliquerMasques.call({ masques: [], down: () => ({}),
        cadresMasquables: () => [{ itemId: 'x', setVisible: boom }] }));
      return res;
    }, MARQUE_RUN + ' erreur de geste');
    const restes = Object.keys(fragiles).filter((k) => fragiles[k] !== 0);
    ok('5. Quatre ecrans fragiles : une erreur pendant le geste ne laisse aucune suspension de mise en page', restes.length === 0, JSON.stringify(fragiles));

    /* 7. erreur au milieu d'une mise en page : contexte libere par le correctif existant, incident remonte */
    const r7 = await p.evaluate(async () => {
      const AC = Ext.AbstractComponent, Ctx = Ext.layout.Context.prototype, origine = Ctx.run; let leve = 0;
      try {
        Ctx.run = function () { if (!leve) { leve++; throw new Error('ZZE2E erreur au milieu de la mise en page'); } return origine.apply(this, arguments); };
        Ext.suspendLayouts();
        Ext.ComponentQuery.query('doventemanager')[0].updateLayout();
        const t = performance.now();
        while (AC.layoutSuspendCount > 0 && performance.now() - t < 3000) { await new Promise((r) => setTimeout(r, 50)); }
        await new Promise((r) => setTimeout(r, 1500));
        return { leve, reste: AC.layoutSuspendCount, contexteBloque: !!AC.runningLayoutContext };
      } finally { Ctx.run = origine; }
    });
    const inc7 = await attendreIncident(p, 'Mise en page bloquée puis rétablie', 10000);
    ok('7. Erreur au milieu d\'une mise en page : contexte ExtJS libere, compteur a 0', r7.leve === 1 && !r7.contexteBloque && r7.reste === 0, JSON.stringify(r7));
    ok('7. Incident « mise en page bloquee puis retablie » remonte en ERROR, une occurrence', /^ERROR\|1\|Mise en page bloquée puis rétablie/.test(inc7) && inc7.split(' ## ').length === 1, inc7 || 'aucun');
    const e7 = await ecran(p);
    ok('7. Ecran de vente toujours dessine', dessinee(e7), JSON.stringify(e7));

    /* 8. dix echecs de reprise espaces par des periodes saines, puis une suspension ordinaire : reprise */
    const r8 = await p.evaluate(async () => {
      const AC = Ext.AbstractComponent, origine = AC.flushLayouts, pause = (ms) => new Promise((r) => setTimeout(r, ms));
      let echecs = 0;
      try {
        for (let i = 0; i < 10; i++) {
          AC.flushLayouts = function () { throw new Error('ZZE2E echec repete'); };
          Ext.suspendLayouts();
          const t = performance.now();
          while (AC.layoutSuspendCount > 0 && performance.now() - t < 3000) { await pause(50); }
          if (AC.layoutSuspendCount === 0) { echecs++; }
          AC.flushLayouts = origine;
          await pause(1200);
        }
      } finally { AC.flushLayouts = origine; }
      Ext.suspendLayouts();
      const t = performance.now();
      while (AC.layoutSuspendCount > 0 && performance.now() - t < 3000) { await pause(50); }
      const reste = AC.layoutSuspendCount;
      while (AC.layoutSuspendCount > 0) { Ext.resumeLayouts(true); }
      return { echecs, reste, ms: Math.round(performance.now() - t) };
    });
    ok('8. Apres dix echecs de reprise espaces, une suspension ordinaire est encore reprise en moins de 1,5 s', r8.echecs === 10 && r8.reste === 0 && r8.ms < 1500, JSON.stringify(r8));
    const e8 = await ecran(p);
    ok('8. Ecran de vente toujours dessine', dessinee(e8), JSON.stringify(e8));

    /* 6. rapprochement ecran = base, bilan */
    const lignesB = (id) => q(`SELECT GROUP_CONCAT(CONCAT(f.int_CIP, ':', d.int_QUANTITY, ':', d.int_PRICE) ORDER BY f.int_CIP) FROM t_preenregistrement_detail d
      JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '${id}'`);
    const base = q(`SELECT CONCAT_WS('|', c.str_FIRST_NAME, p.int_PRICE, p.lg_TYPE_VENTE_ID) FROM t_preenregistrement p LEFT JOIN t_client c ON c.lg_CLIENT_ID = p.lg_CLIENT_ID
      WHERE p.lg_PREENREGISTREMENT_ID = '${venteId}'`).split('|');
    const tpB = q(`SELECT GROUP_CONCAT(CONCAT(cc.lg_TIERS_PAYANT_ID, ':', x.int_PERCENT) ORDER BY x.int_PERCENT DESC) FROM t_preenregistrement_compte_client_tiers_payent x
      JOIN t_compte_client_tiers_payant cc ON cc.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = x.lg_COMPTE_CLIENT_TIERS_PAYANT_ID WHERE x.lg_PREENREGISTREMENT_ID = '${venteId}'`);
    ok('6. Rapprochement : lignes de l\'ecran (CIP, quantite, montant) = base, a chaque reprise', e3.lignes === lignesB(venteId).split(',').sort().join(',')
      && [avant, e1, e2b, e4].every((x) => x.lignes === e3.lignes), 'ecran ' + e3.lignes + ' ; base ' + lignesB(venteId));
    ok('6. Rapprochement : vente au comptant rappelee, lignes = base', e2a.lignes === lignesB(comptantId), 'ecran ' + e2a.lignes + ' ; base ' + lignesB(comptantId));
    /* le tiers payant complementaire (20 %) n'est rattache a la vente que s'il est choisi ; seul le principal l'est ici */
    ok('6. Rapprochement : total, client, type et tiers payant principal (70 %, seul rattache) = base', Number(String(e3.total).replace(/\D/g, '')) === Number(base[1])
      && e3.nomAssure === base[0] && base[2] === '2' && tpB === TP1 + ':70', JSON.stringify({ total: e3.total, nom: e3.nomAssure, base, tpB }));
    ok('6. Bilan : deux ventes non cloturees, aucun reglement ni mouvement de caisse', ventes.every((id) =>
      q(`SELECT CONCAT(str_STATUT, '|', (SELECT COUNT(*) FROM vente_reglement WHERE vente_id = '${id}'), '|', (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${id}'))
        FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`) === 'is_Process|0|0'), ventes.join(','));
    const autres = sess.erreurs.filter((m) => m.indexOf('ZZE2E') < 0);
    ok('Aucune erreur JavaScript (hors erreurs simulees)', autres.length === 0, autres.join(' | '));
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    await new Promise((r) => setTimeout(r, 2000)); // derniers signalements asynchrones
    const ids = nettoyerIncidents();
    ok('Incidents (et leurs occurrences) et anomalies de l\'execution retires, rien d\'autre',
      q(`SELECT COUNT(*) FROM t_application_event WHERE message_court LIKE '%${MARQUE_RUN}%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_application_event_occurrence WHERE event_id IN (${ids})`) === '0' && q(ORPHELINES) === orphelinesAvant
      && q(`SELECT COUNT(*) FROM t_anomalie_employe WHERE message LIKE '%${MARQUE_RUN}%'`) === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
