/* BALANCE DEPOT, CHOIX « TOUT » (TOUS LES DEPOTS) : RESUME GLOBAL = CUMUL DES DEPOTS (retour du 20/12).
 * Défaut signalé par Codex le 20/12 : getBalanceForAllDepots ne cumulait qu'une partie du résumé ; le « Montant Différé »
 * (et douze autres cases : différé réglé, HT, TVA, remise, panier moyen, ratios, règlements TP, virement, fonds de caisse,
 * entrées, sorties) restait à 0 sur « TOUT ».
 *
 * Jeu varié, ventes jouées DANS deux dépôts d'essai par l'API de l'écran de vente (même chemin que
 * caisse/test-modif-vente-depot-2012.js) :
 *   dépôt 1 : comptant espèces 3 boîtes ; comptant partiellement payé (500 F reçus) 2 boîtes ;
 *   dépôt 2 : comptant laissé en différé (rien reçu) 4 boîtes ; comptant espèces 1 boîte.
 * Vrai chemin de l'écran : GESTION COURANTE > Balance Depot, liste « Choisir un dépôt » : TOUT, puis chaque dépôt.
 * Rapprochement, case par case du « Résumé Global Détaillé » : TOUT = dépôt 1 + dépôt 2 (montants), panier moyen et
 * ratios recalculés sur les cumuls ; différé de chaque dépôt = restes dus de ses ventes (base) ; TOUT = route de l'écran.
 * Grille : lignes de TOUT = somme des lignes des dépôts. Données de l'essai retirées.
 *   BASE=http://localhost:13090/prestige node src/test/e2e/balance/test-balance-tous-depots-2012.js
 */
const { C, aujourdhui, client, mouvement } = require('../caisse/defauts-caisse-2012-commun');
const { ok, q, exec } = C;
const { ouvrirMenu, choisir, cliquer } = require('../outils/vues');

const JOUR = aujourdhui();
const DEPOTS = [C.MARQUE + '-TD1-2012', C.MARQUE + '-TD2-2012'];
const NOMS = ['DEPOT ZZE2E TOUS 1', 'DEPOT ZZE2E TOUS 2'];
const CASES = ['montantTTC', 'montantHT', 'montantTva', 'montantNet', 'marge', 'montantRemise', 'nbreVente', 'montantAchat',
  'montantTp', 'montantRegleTp', 'montantEsp', 'montantCheque', 'montantCB', 'montantVirement', 'montantMobilePayment',
  'fondCaisse', 'montantEntre', 'montantSortie', 'montantRegDiff', 'montantDiff'];
const CALCULEES = ['panierMoyen', 'ratioVA', 'rationAV'];

function poserDepots(p) {
  const compte = q('SELECT lg_COMPTE_CLIENT_ID FROM t_compte_client LIMIT 1');
  DEPOTS.forEach((d, i) => {
    /* restaurations enregistrees AVANT les insertions (remarque Codex) : une insertion qui echoue ne laisse rien
       d'inconnu ; elles sont jouees en ordre inverse, apres le retrait des ventes : le depot part en dernier */
    C.etat.restaurations.push("DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '" + d + "'",
      "DELETE FROM reference WHERE emplacement_id = '" + d + "'",
      "DELETE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '" + d + "'",
      "DELETE FROM hmvtproduit WHERE lg_EMPLACEMENT_ID = '" + d + "'");
    exec("INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME,"
      + " str_PHONE, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION) VALUES ('" + d + "', '" + compte + "', '" + NOMS[i] + "',"
      + " 'E2E', 'ABOBO', 'KOFFI', 'Jean', '0708000000', NOW(), NOW(), 'enable', '2', 0)");
    exec("INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID,"
      + " str_STATUT, int_UG, VERSION) VALUES ('" + d + "-S', '" + p.id + "', 200, 200, NOW(), NOW(), '" + d + "', 'enable', 0, 0)");
  });
}

/* valeur affichée d'une case du résumé (texte rendu, « 1 234,00 » ou « 1,234.00 ») en centièmes */
async function lireResume(p) {
  return p.evaluate((cases) => {
    const out = {};
    for (const c of cases) {
      const f = Ext.ComponentQuery.query('balancesalecashdepot #' + c + '_summary')[0];
      const t = f && f.inputEl ? f.inputEl.dom.textContent : (f && f.el ? f.el.dom.textContent : '');
      const neg = /-/.test(t);
      const chiffres = String(t).replace(/[^\d]/g, '');
      out[c] = chiffres === '' ? null : (neg ? -1 : 1) * Number(chiffres);
    }
    return out;
  }, CASES.concat(CALCULEES));
}

async function lireGrille(p) {
  return p.evaluate(() => Ext.getCmp('gridBalance').getStore().getRange().map((r) => ({ id: r.get('balanceId') || r.get('typeVente'),
    ttc: r.get('montantTTC'), net: r.get('montantNet'), marge: r.get('marge'), nb: r.get('nbreVente'), esp: r.get('montantEsp'), tp: r.get('montantTp') })));
}

/* choix dans la liste, puis attente du chargement déclenché par la sélection */
async function choisirDepot(p, libelle) {
  const charge = (n, delai) => p.waitForFunction((k) => (window.__chargesBalanceDepot || 0) > k && !Ext.getCmp('gridBalance').getStore().isLoading(),
    n, { timeout: delai }).then(() => true).catch(() => false);
  const avant = await p.evaluate(() => (window.__chargesBalanceDepot || 0));
  const texte = await choisir(p, 'balancesalecashdepot #depot', libelle);
  const affiche = await p.evaluate(() => Ext.getCmp('depot').getRawValue());
  if (texte.trim() !== libelle || affiche.trim() !== libelle) { throw new Error('Choix « ' + libelle + ' » non retenu : ' + texte + ' / ' + affiche); }
  /* la sélection lance la recherche ; si elle tombe pendant le premier chargement de l'écran, « Rechercher » la relance */
  if (!(await charge(avant, 15000))) {
    const n = await p.evaluate(() => (window.__chargesBalanceDepot || 0));
    await cliquer(p, 'balancesalecashdepot #searchBtn');
    if (!(await charge(n, 60000))) { throw new Error('Balance du choix « ' + libelle + ' » jamais chargée'); }
  }
  await p.waitForTimeout(400);
}

/* droit du menu « Balance Depot » pour les rôles du compte d'essai qui ne l'ont pas (copie providence) : accordé avant
   la connexion (le menu est lu à la connexion), retiré à la fin ; seules les lignes posées ici sont supprimées */
function accorderMenu() {
  const priv = q("SELECT IFNULL((SELECT lg_PRIVELEGE_ID FROM t_privilege WHERE str_NAME = 'P_SM_BALANCE_SALECASHDEPOT'), '')");
  const roles = q("SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.lg_USER_ID = '" + C.ADMIN + "'")
    .split('\n').filter(Boolean);
  roles.forEach((r, i) => {
    if (priv && q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '" + r + "' AND lg_PRIVILEGE_ID = '" + priv + "'") === '0') {
      const id = C.MARQUE + '-TDPRIV-' + i;
      C.etat.restaurations.push("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '" + id + "'");
      exec("INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('" + id + "', '" + r + "', '" + priv + "', NOW(), NOW())");
    }
  });
}

(async () => {
  C.ouvrirCaisse();
  const P = C.produit(7, 300);
  poserDepots(P);
  accorderMenu();
  const sess = await C.connecter();
  const { api, p } = sess;
  const V = C.venteComptant(api);
  try {
    /* ventes dans les dépôts : restes dus attendus par dépôt, lus en base sur le mouvement de chaque vente */
    const CAS = [
      { d: 0, qte: 3, mode: '1' }, { d: 0, qte: 2, mode: '4', recu: 500 },
      { d: 1, qte: 4, mode: '4', recu: 0 }, { d: 1, qte: 1, mode: '1' }
    ];
    const reste = [0, 0], net = [0, 0];
    for (const [i, k] of CAS.entries()) {
      const cl = k.mode === '4' ? client('TD' + i) : '';
      const v = await V.ajouter(P, k.qte, null, { depotVenteId: DEPOTS[k.d] });
      const c1 = await V.cloturer(v, { mode: k.mode, clientId: cl, recu: k.recu === undefined ? null : k.recu });
      const dep = q("SELECT IFNULL(lg_EMPLACEMENT_VENTE_ID, 'NULL') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
      const m = mouvement(v);
      reste[k.d] += m.reste; net[k.d] += m.net;
      ok('Précondition : vente ' + (i + 1) + ' (' + k.qte + ' boîtes, mode ' + k.mode + ') validée dans le dépôt ' + (k.d + 1), c1.success === true && dep === DEPOTS[k.d],
        JSON.stringify({ succes: c1.success, msg: c1.msg, depot: dep, mvt: m }));
    }
    ok('Jeu varié : les deux dépôts ont un différé, de montants différents', reste[0] > 0 && reste[1] > 0 && reste[0] !== reste[1], reste.join(' / '));
    ok('Précondition : la base ne porte pas d\'autre dépôt actif que ceux de l\'essai (TOUT = dépôt 1 + dépôt 2)',
      q("SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID <> '1' AND str_STATUT = 'enable' AND lg_TYPEDEPOT_ID = '2'") === '2');

    /* écran : GESTION COURANTE > Balance Depot */
    await p.evaluate(() => {
      const ancien = Ext.data.Store.prototype.load;
      Ext.data.Store.prototype.load = function () {
        if (this.getProxy && this.getProxy().url && /balancesalecashdepot/.test(this.getProxy().url)) {
          this.on('load', () => { window.__chargesBalanceDepot = (window.__chargesBalanceDepot || 0) + 1; }, null, { single: true });
        }
        return ancien.apply(this, arguments);
      };
    });
    await ouvrirMenu(p, 'GESTION COURANTE', 'Balance Depot');
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecashdepot #depot').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForLoadState('networkidle').catch(() => {});

    const vues = {};
    for (const [cle, libelle] of [['tout', 'TOUT'], ['d1', NOMS[0]], ['d2', NOMS[1]]]) {
      await choisirDepot(p, libelle);
      vues[cle] = { resume: await lireResume(p), grille: await lireGrille(p) };
    }
    const { tout, d1, d2 } = vues;
    ok('Écran : les trois choix (TOUT, dépôt 1, dépôt 2) affichent un résumé', CASES.every((c) => tout.resume[c] !== null && d1.resume[c] !== null && d2.resume[c] !== null),
      JSON.stringify(tout.resume));

    /* différé de chaque dépôt = restes dus de ses ventes (base), en centièmes à l'écran */
    ok('Rapprochement : « Montant Différé » du dépôt 1 = restes dus de ses ventes (' + reste[0] + ')', d1.resume.montantDiff === reste[0] * 100, d1.resume.montantDiff / 100);
    ok('Rapprochement : « Montant Différé » du dépôt 2 = restes dus de ses ventes (' + reste[1] + ')', d2.resume.montantDiff === reste[1] * 100, d2.resume.montantDiff / 100);
    ok('Attendu : « Montant Différé » de TOUT = ' + (reste[0] + reste[1]) + ' (cumul des deux dépôts)', tout.resume.montantDiff === (reste[0] + reste[1]) * 100,
      'TOUT ' + tout.resume.montantDiff / 100);

    /* chaque case de montant : TOUT = dépôt 1 + dépôt 2 */
    const ecarts = CASES.filter((c) => tout.resume[c] !== d1.resume[c] + d2.resume[c])
      .map((c) => c + ' ' + tout.resume[c] / 100 + ' au lieu de ' + (d1.resume[c] + d2.resume[c]) / 100);
    ok('Rapprochement : chaque case du résumé de TOUT = dépôt 1 + dépôt 2 (' + CASES.length + ' cases)', ecarts.length === 0, ecarts.join(' ; '));
    ok('Contrôle : chiffre d\'affaires net de TOUT = ventes de l\'essai (' + (net[0] + net[1]) + ')', tout.resume.montantNet === (net[0] + net[1]) * 100,
      'net ' + tout.resume.montantNet / 100 + ', TTC ' + tout.resume.montantTTC / 100);

    /* cases calculées, sur les cumuls */
    const ttc = tout.resume.montantTTC / 100, nb = tout.resume.nbreVente / 100, achat = tout.resume.montantAchat / 100;
    const r2 = (x) => Math.round(parseFloat((x * 100).toPrecision(12)));  /* 201/200 : 101 comme Java, pas 100 (remarque Codex) */
    const attendus = { panierMoyen: nb > 0 ? Math.floor(ttc / nb) * 100 : 0, ratioVA: achat > 0 ? r2(ttc / achat) : 0, rationAV: ttc > 0 ? r2(achat / ttc) : 0 };
    const faux = CALCULEES.filter((c) => tout.resume[c] !== attendus[c]).map((c) => c + ' ' + tout.resume[c] / 100 + ' au lieu de ' + attendus[c] / 100);
    ok('Cohérence : panier moyen = TTC / ventes, ratios achat/vente recalculés sur les cumuls de TOUT', faux.length === 0, faux.join(' ; '));
    ok('Contrôle : différé jamais négatif, différé ≤ chiffre d\'affaires TTC', tout.resume.montantDiff >= 0 && tout.resume.montantDiff <= tout.resume.montantTTC);

    /* écran = route de l'écran (base de la vue) */
    const brut = await api('GET', '../api/v1/balance/balancesalecashdepot?dtStart=' + JOUR + '&dtEnd=' + JOUR + '&emplacementId=ALL');
    const m = brut.metaData || {};
    const ecartsRoute = CASES.concat(CALCULEES).filter((c) => Math.round(Number(m[c] || 0) * 100) !== tout.resume[c]).map((c) => c + ' route ' + m[c] + ' écran ' + tout.resume[c] / 100);
    ok('Rapprochement : écran TOUT = route balancesalecashdepot (ALL), case par case', ecartsRoute.length === 0, ecartsRoute.join(' ; '));

    /* grille : lignes de TOUT = somme des lignes des dépôts */
    const somme = {};
    for (const l of d1.grille.concat(d2.grille)) {
      const s = somme[l.id] || (somme[l.id] = { ttc: 0, net: 0, marge: 0, nb: 0, esp: 0, tp: 0 });
      for (const k of Object.keys(s)) { s[k] += Number(l[k] || 0); }
    }
    const ecartsGrille = tout.grille.filter((l) => !somme[l.id] || Object.keys(somme[l.id]).some((k) => Number(l[k] || 0) !== somme[l.id][k]))
      .map((l) => JSON.stringify(l));
    ok('Rapprochement : grille de TOUT = somme des grilles des dépôts, ligne par ligne', ecartsGrille.length === 0 && tout.grille.length > 0 && tout.grille.length === Object.keys(somme).length,
      ecartsGrille.join(' ; ') + ' | ' + tout.grille.length + ' lignes / ' + Object.keys(somme).length);
    ok('Écran sans erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
    ok('Dépôts d\'essai retirés', q("SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID IN ('" + DEPOTS.join("','") + "')") === '0');
    process.exitCode = C.bilan() ? 1 : 0;
  }
})();
