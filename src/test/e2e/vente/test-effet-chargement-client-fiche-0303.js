/* EFFET DE CHARGEMENT : RECHERCHE DU CLIENT ET FICHES ARTICLES (retour du 03/12, parametre VENTE_EFFET_CHARGEMENT).
 *
 * Vrai chemin de l'ecran, une fois par mode (actuel, simple, mieux) :
 *  - vente assurance : nom du client d'essai tape dans la recherche puis Entree ; le client choisi est affiche ;
 *  - Fiche Article (famillemanager) : CIP tape puis Entree, la liste montre l'article ; « Modifier » ouvre sa fiche.
 * Controles :
 *  - boite « En cours de traitement », voile « chargement » / « Recherche » et masque « Chargement de l'article » vus
 *    en « actuel » seulement ;
 *  - rapprochement : client affiche = client en base (nom, tiers-payant rattache) ; ligne de la liste et fiche ouverte
 *    = article en base (CIP, libelle) ;
 *  - delais : Entree -> client affiche ; Entree -> liste a jour ; clic -> fiche ouverte.
 * Donnees retirees a la fin (marque ZZE2E).
 *   BASE=http://localhost:10090/prestige node src/test/e2e/vente/test-effet-chargement-client-fiche-0303.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = A;
const vues = L.vues;

const MODES = (process.env.MODES || 'actuel,simple,mieux').split(',');
const PLAFOND_MS = Number(process.env.PLAFOND_MS || 5000);

async function observer(p) {
  await p.evaluate(() => {
    window.__vu = { boite: false, voile: false };
    if (window.__obs) { return; }
    window.__obs = true;
    const tour = () => {
      if (Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible() && /patienter/i.test(m.el ? m.el.dom.textContent : ''))) { window.__vu.boite = true; }
      Array.from(document.querySelectorAll('.x-mask-msg')).forEach((e) => { if (e.offsetParent !== null && /chargement|recherche/i.test(e.textContent)) { window.__vu.voile = true; window.__vu.texte = e.textContent.trim().slice(0, 60); } });
      requestAnimationFrame(tour);
    };
    requestAnimationFrame(tour);
  });
}
const remettre = (p) => p.evaluate(() => { window.__vu = { boite: false, voile: false }; });
const vu = (p) => p.evaluate(() => Object.assign({}, window.__vu));

(async () => {
  let sess = null;
  const mesures = {};
  try {
    A.ouvrirCaisse();
    const P = L.produitSimple(95);
    const cip = L.cip(P);
    const libelle = q(`SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '${P.id}'`);
    const TP = A.tiersPayant('CF', '1');
    ok('Précondition : article et tiers-payant d\'essai', !!cip && !!libelle && !!TP, cip + ' ' + libelle);
    for (const mode of MODES) {
      A.parametre('VENTE_EFFET_CHARGEMENT', mode);
      mesures[mode] = {};
      sess = await A.connecter();
      const p = sess.p;
      await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
        return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
      const suffixe = 'CF' + mode.slice(0, 2).toUpperCase();
      await A.clientAssure(sess.api, suffixe, [{ tp: TP, taux: 70 }]);
      const nom = A.MARQUE + ' ' + suffixe;

      /* 2. Fiche Article : recherche puis ouverture de la fiche */
      await observer(p);
      await vues.ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
      await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager').some((c) => c.isVisible(true)), null, { timeout: 60000 });
      await p.waitForTimeout(1500);
      const lu = await p.evaluate(() => Ext.ComponentQuery.query('famillemanager').filter((c) => c.isVisible(true))[0].modeEffet());
      ok(`[${mode}] Fiche Article : l'écran a relu le paramètre`, lu === mode, lu);
      await vues.cliquer(p, 'famillemanager #rechecher');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(cip, { delay: 20 });
      await remettre(p);
      const t1 = Date.now();
      await p.keyboard.press('Enter');
      const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: cip }).first();
      await ligne.waitFor({ timeout: 60000 });
      await p.waitForFunction(() => !Ext.ComponentQuery.query('famillemanager').filter((c) => c.isVisible(true))[0].getStore().isLoading(), null, { timeout: 60000 });
      mesures[mode].recherche = Date.now() - t1;
      await p.waitForTimeout(300);
      const vRech = await vu(p);
      const lignes = await p.evaluate(() => Ext.ComponentQuery.query('famillemanager').filter((c) => c.isVisible(true))[0].getStore().getRange()
        .map((r) => r.get('int_CIP') + ':' + r.get('str_NAME')));
      ok(`[${mode}] Fiche Article : la liste montre l'article (CIP, libellé = base)`, lignes.indexOf(cip + ':' + libelle) >= 0, JSON.stringify(lignes.slice(0, 5)));
      ok(`[${mode}] Fiche Article : voile de la liste ${mode === 'actuel' ? 'montré' : 'absent'} pendant la recherche`,
        mode === 'actuel' ? vRech.voile === true : vRech.voile === false, JSON.stringify(vRech));
      ok(`[${mode}] Fiche Article : liste à jour en moins de ${PLAFOND_MS} ms`, mesures[mode].recherche <= PLAFOND_MS, String(mesures[mode].recherche));

      await remettre(p);
      const t2 = Date.now();
      const icone = ligne.locator('img[data-qtip="Modifier"]');
      if (await icone.count() && await icone.first().isVisible()) {
        await icone.first().click();
      } else {
        await ligne.locator('img[data-qtip="Autres actions"]').click();
        const entree = p.locator('.x-menu-item').filter({ visible: true, hasText: /^Modifier$/ }).first();
        await entree.waitFor({ timeout: 10000 });
        await entree.click();
      }
      const fenetre = p.locator('.x-window').filter({ visible: true, hasText: libelle }).first();
      await fenetre.waitFor({ timeout: 60000 });
      mesures[mode].fiche = Date.now() - t2;
      await p.waitForTimeout(300);
      const vFiche = await vu(p);
      const cipFiche = await p.evaluate((c) => Ext.ComponentQuery.query('window').filter((w) => w.isVisible())
        .some((w) => w.query('field').some((f) => String(f.getValue()) === c)), cip);
      ok(`[${mode}] Fiche Article : la fiche ouverte est celle de l'article (CIP, libellé)`, cipFiche, String(cipFiche));
      ok(`[${mode}] Fiche Article : masque « Chargement de l'article » ${mode === 'actuel' ? 'montré' : 'absent'}`,
        mode === 'actuel' ? vFiche.voile === true : vFiche.voile === false, JSON.stringify(vFiche));
      ok(`[${mode}] Fiche Article : fiche ouverte en moins de ${PLAFOND_MS} ms`, mesures[mode].fiche <= PLAFOND_MS, String(mesures[mode].fiche));
      /* 1. vente assurance : recherche du client (fenetre de la fiche fermee d'abord) */
      await p.keyboard.press('Escape');
      await p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible()).forEach((w) => w.close()));
      await L.nouvelleVente(p);
      await observer(p);
      await L.passerEnAssurance(p);
      await remettre(p);
      const t0 = Date.now();
      await L.choisirClient(p, nom);
      mesures[mode].client = Date.now() - t0;
      const vClient = await vu(p);
      const affiche = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); const cl = c.getClient && c.getClient();
        return cl ? { id: cl.get('lgCLIENTID'), nom: cl.get('strFIRSTNAME') } : null; });
      const enBase = affiche ? q(`SELECT str_FIRST_NAME FROM t_client WHERE lg_CLIENT_ID = '${affiche.id}'`) : null;
      const tpBase = affiche ? Number(q(`SELECT COUNT(*) FROM t_compte_client_tiers_payant cctp JOIN t_compte_client cc ON cc.lg_COMPTE_CLIENT_ID = cctp.lg_COMPTE_CLIENT_ID`
        + ` WHERE cc.lg_CLIENT_ID = '${affiche.id}' AND cctp.lg_TIERS_PAYANT_ID = '${TP}'`)) : 0;
      const tpEcran = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu hiddenfield[itemId^=compteTp]').length);
      ok(`[${mode}] client : client affiché = client en base (nom, tiers-payant rattaché)`,
        !!affiche && affiche.id.indexOf(suffixe) >= 0 && enBase === affiche.nom && tpBase === 1 && tpEcran >= 1, JSON.stringify({ affiche, enBase, tpBase, tpEcran }));
      ok(`[${mode}] client : boîte d'attente ${mode === 'actuel' ? 'montrée ou non (chemin d\'origine)' : 'absente'}`,
        mode === 'actuel' || vClient.boite === false, JSON.stringify(vClient));
      ok(`[${mode}] client : affiché en moins de ${PLAFOND_MS} ms`, mesures[mode].client <= PLAFOND_MS, String(mesures[mode].client));
      const idVente = await L.venteCourante(p);
      if (idVente) { L.noterVente(idVente); }

      ok(`[${mode}] aucune erreur JavaScript`, sess.erreurs.length === 0, sess.erreurs.join(' | '));
      await sess.b.close().catch(() => {});
      sess = null;
    }
    console.log('MESURES ' + JSON.stringify(mesures));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
