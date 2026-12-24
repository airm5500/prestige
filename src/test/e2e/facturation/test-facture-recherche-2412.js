/* AUDIT DU 24/12 : « CREER UNE FACTURE », LA GENERATION IGNORAIT LA RECHERCHE DE LA LISTE.
 *
 * La liste des organismes suit la recherche (« Rechercher un tiers payant... »), mais « Générer facture » facturait
 * TOUS les organismes de la periode. Vrai chemin : menu Factures, « Créer », periode, mode, recherche, « Générer ».
 *  1. selection massive, « Tous sélectionner » : seul l'organisme de la liste est facture ;
 *  2. « Tous les tiers payant » : meme regle ;
 *  3. texte modifie sans relancer la recherche : c'est la liste affichee qui est facturee (demande lue, pas envoyee) ;
 *  5. liste en cours de chargement : la derniere liste affichee est facturee, jamais tous les organismes ;
 *  4. sans recherche : tous les organismes, comme avant (demande lue, pas envoyee).
 * Bilan : une facture = un organisme, montant et dossiers = base ; factures d'essai supprimees par la route de l'ecran ;
 * bons, factures et compteur identiques a la fin. Aucun nom affiche dans la sortie.
 */
const { ok, q, lignes, nombre, exec, sql, prete, lire, recharger, jouer, section, finir, vues } = require('../filtres/jsp-rest-2412-commun');
const { remettreEncours, empreinte: bilanComplet } = require('./creer-facture-2412-commun'); /* la suppression diminue l'encours : remis a la fin */
const bilanAvant = bilanComplet();
const fr = (d) => d.split('-').reverse().join('/');
const empreinte = () => q("SELECT CONCAT_WS('/', (SELECT CONCAT(COUNT(*), ':', SUM(dbl_MONTANT_CMDE)) FROM t_facture), (SELECT COUNT(*) FROM t_facture_detail), (SELECT GROUP_CONCAT(x.t) FROM (SELECT CONCAT(str_STATUT_FACTURE, '=', COUNT(*)) t FROM t_preenregistrement_compte_client_tiers_payent GROUP BY str_STATUT_FACTURE ORDER BY 1) x))");
const compteur = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CODE_FACTURE'");
/* jour de peu de bons, de plusieurs organismes ; organisme dont le nom n'est contenu dans aucun autre */
const FILTRE = "p.str_STATUT = 'is_Closed' AND cp.str_STATUT = 'is_Closed' AND cp.str_STATUT_FACTURE = 'unpaid' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.b_WITHOUT_BON = 0";
const JOINT = 't_preenregistrement_compte_client_tiers_payent cp JOIN t_preenregistrement p USING (lg_PREENREGISTREMENT_ID) JOIN t_compte_client_tiers_payant ct USING (lg_COMPTE_CLIENT_TIERS_PAYANT_ID) JOIN t_tiers_payant tp ON tp.lg_TIERS_PAYANT_ID = ct.lg_TIERS_PAYANT_ID';
const JOUR = q(`SELECT DATE(p.dt_UPDATED) j FROM ${JOINT} WHERE ${FILTRE} AND p.dt_UPDATED > (SELECT MAX(dt_UPDATED) FROM t_preenregistrement) - INTERVAL 90 DAY GROUP BY j HAVING COUNT(DISTINCT tp.lg_TIERS_PAYANT_ID) BETWEEN 3 AND 8 ORDER BY COUNT(*) LIMIT 1`);
const orgs = lignes(`SELECT tp.lg_TIERS_PAYANT_ID, TRIM(tp.str_FULLNAME), COUNT(*), SUM(cp.int_PRICE) FROM ${JOINT} WHERE ${FILTRE} AND DATE(p.dt_UPDATED) = '${JOUR}' GROUP BY 1, 2`);
const cible = orgs.find((o) => orgs.filter((x) => x[1].toLowerCase().includes(o[1].toLowerCase())).length === 1);
const avantIds = new Set(lignes('SELECT lg_FACTURE_ID FROM t_facture').map((x) => x[0]));
const nouvelles = () => lignes('SELECT lg_FACTURE_ID, str_CUSTOMER, dbl_MONTANT_CMDE, int_NB_DOSSIER, dt_CREATED, DATE(dt_DEBUT_FACTURE) FROM t_facture').filter((x) => !avantIds.has(x[0]) && orgs.some((o) => o[0] === x[1]) && x[4].startsWith(q('SELECT CURDATE()')) && x[5] === JOUR);

(async () => {
  const avant = empreinte();
  const restants = [];
  await jouer(async (p) => {
    const G = '#gridpanelID', R = /facture-tiers-payant\/assiette/, CH = ['lg_TIERS_PAYANT_ID'];
    const retirer = async () => {
      for (const f of nouvelles()) {
        const r = await p.evaluate(async (id) => (await fetch('../api/v1/facture-tiers-payant/transaction', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ mode: 'delete', lg_FACTURE_ID: id }).toString() })).text(), f[0]);
        if (!/"success":"1"/.test(r)) { restants.push(f[0]); }
      }
    };
    const ouvrirFenetre = async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('facturemanager', 'Factures', ''));
      await p.waitForFunction(() => Ext.ComponentQuery.query('facturemanager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
      await p.waitForTimeout(800);
      await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*Créer\s*$/ }).first().click();
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#fenetreCreerFacture')[0]; return w && w.isVisible() && Ext.getCmp('btn_create_facture'); }, null, { timeout: 30000 });
      await p.waitForTimeout(1000);
    };
    const preparer = async (mode, texte) => {
      await ouvrirFenetre();
      if (mode) { await vues.choisir(p, '#MODE_SELECTION', mode); }
      await vues.saisirPeriode(p, '#dt_fin', fr(JOUR), fr(JOUR)).catch(async () => { await vues.saisir(p, '#dt_debut', fr(JOUR)); await vues.saisir(p, '#dt_fin', fr(JOUR)); });
      const tous = await recharger(p, R, G, () => vues.cliquer(p, '#btn_add'), CH);
      ok(`${mode} : liste de la période = base`, tous.total === String(orgs.length) || Number(tous.total) === orgs.length, tous.total + ' / ' + orgs.length);
      if (!texte) { return tous; }
      return recharger(p, R, G, async () => { await vues.cliquer(p, '#rechAssietteMassive'); await p.keyboard.type(texte, { delay: 20 }); await p.waitForTimeout(200); await p.keyboard.press('Enter'); }, CH);
    };
    const generer = async () => {
      const rep = p.waitForResponse((r) => /facture-tiers-payant\/transaction/.test(r.url()), { timeout: 120000 });
      await vues.cliquer(p, '#btn_create_facture');
      await rep; await p.waitForTimeout(1000);
      if (await vues.attendreMessage(p, 'imprimer', 10000)) { await vues.repondre(p, 'no'); }
      await p.waitForTimeout(800);
    };
    const fermer = async () => { const b = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /OK|Non/ }); if (await b.count()) { await b.first().click(); } await p.evaluate(() => Ext.ComponentQuery.query('#fenetreCreerFacture').forEach((w) => w.close())); await p.waitForTimeout(400); };
    ok('Jeu d\'essai : plusieurs organismes, un nom propre à un seul', orgs.length >= 3 && !!cible, orgs.length);
    let n = 0;
    for (const mode of ['Sélection massive', 'Tous les tiers payant']) {
      n += 1; const num = n;
      await section(`${num}. ${mode}`, async () => {
        const l = await preparer(mode, cible[1]);
        ok(`${num}. ${mode}, recherche : un seul organisme affiché`, l.l.length === 1 && l.l[0][0] === cible[0], l.l.length);
        if (num === 1) { await p.click('#All-inputEl'); await p.waitForTimeout(300); }
        await generer();
        const f = nouvelles();
        ok(`${num}. ${mode} : seul l'organisme affiché est facturé`, f.length > 0 && f.every((x) => x[1] === cible[0]), f.length + ' facture(s), ' + new Set(f.map((x) => x[1])).size + ' organisme(s)');
        ok(`${num}. ${mode} : montant et dossiers des factures = base`, f.reduce((s, x) => s + Number(x[2]), 0) === Number(cible[3]) && f.reduce((s, x) => s + Number(x[3]), 0) === Number(cible[2]), JSON.stringify([f.reduce((s, x) => s + Number(x[2]), 0), cible[3], cible[2]]));
        await retirer(); await fermer();
        ok(`${num}. ${mode} : factures d'essai retirées, bilan identique`, empreinte() === avant, restants.length);
      });
      if (nouvelles().length) { await retirer(); } /* essai coupe apres la generation */
    }
    /* demandes lues sans etre envoyees */
    let envoye = null;
    await p.route(/facture-tiers-payant\/transaction/, (r) => { envoye = new URLSearchParams(r.request().postData()); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"0","errors":"essai"}' }); });
    await section('3. Texte modifié sans relancer', async () => {
      await preparer('Tous les tiers payant', cible[1]);
      await vues.cliquer(p, '#rechAssietteMassive'); await p.keyboard.press('Control+A'); await p.keyboard.type('zz');
      await p.waitForTimeout(300); await vues.cliquer(p, '#btn_create_facture'); await p.waitForTimeout(1200);
      ok('3. Texte modifié sans relancer : la liste affichée est facturée', !!envoye && (envoye.get('search_value') || '').trim() === cible[1], envoye && [...envoye.keys()].join(','));
      await fermer();
    });
    await section('5. Recherche effacée, réponse en attente', async () => {
      envoye = null;
      await preparer('Tous les tiers payant', cible[1]);
      let lacher; const attente = new Promise((r) => { lacher = r; });
      await p.route(R, async (r) => { await attente; return r.continue(); });
      await vues.cliquer(p, '#rechAssietteMassive'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.waitForTimeout(200); await p.keyboard.press('Enter');
      await p.waitForTimeout(500);
      /* la grille est masquee pendant l'attente, pas le bouton */
      await vues.cliquer(p, '#btn_create_facture'); await p.waitForTimeout(1200);
      ok('5. Liste en cours de chargement : jamais tous les organismes facturés', !!envoye && (envoye.get('search_value') || '').trim() === cible[1], envoye ? 'recherche envoyée : ' + !!envoye.get('search_value') : 'aucune demande');
      lacher(); await p.unroute(R); await prete(p, G); await fermer();
    });
    await section('4. Sans recherche', async () => {
      envoye = null;
      await preparer('Tous les tiers payant', '');
      await vues.cliquer(p, '#btn_create_facture'); await p.waitForTimeout(1200);
      ok('4. Sans recherche : aucun filtre de nom envoyé', !!envoye && !(envoye.get('search_value') || ''), envoye && envoye.get('MODE_SELECTION'));
      await fermer();
    });
    /* compteur remis seulement si aucune facture n'a ete ajoutee entre-temps, par l'essai ou par un autre poste */
  }, () => { remettreEncours(); if (lignes('SELECT lg_FACTURE_ID FROM t_facture').every((x) => avantIds.has(x[0]))) { exec(`UPDATE t_parameters SET str_VALUE = '${sql(compteur)}' WHERE str_KEY = 'KEY_CODE_FACTURE'`); } else { ok('Nettoyage : aucune facture ajoutée', false); } });
  ok('Bilan : factures, détails et statut des bons identiques', empreinte() === avant && !nouvelles().length, nouvelles().length);
  ok('Bilan complet : groupes et encours des comptes compris', bilanComplet() === bilanAvant);
  finir();
})();
