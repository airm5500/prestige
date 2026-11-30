/* NOUVEL AYANT DROIT APRES « MODIFIER INFOS CLIENT » EN PLEINE VENTE (journal appaul du 29/11, A29-3, 25/11 11:38).
 *
 * « 405 Method Not Allowed » sur POST client/ayant-droits/ (identifiant du client vide). Fil d'Ariane : « Enregistrer »
 * de la fiche du client (client/add/assurance), PUT vente/tp/<vente>, puis « Nouvel ayant droit » > « Enregistrer ».
 *
 * Parcours par les vues (vrai chemin), deux cas :
 *  - cas 1 : vente assurance commencee (client A 80 %, un produit scanne), « Modifier infos client », assurance
 *    principale remplacee par B, « Enregistrer » ;
 *  - cas 2 : meme chose sans changer d'assurance (le prenom seul change) ;
 *  - cas 3 et 4 : comme 2 et 1, le client ayant un ancien lien desactive vers A (assurance retiree puis remise ; 335
 *    couples client / assurance dans ce cas sur appaul) : PUT vente/tp prenait ce lien et echouait.
 * Puis, dans chaque cas, bouton des ayants droit, « Nouvel ayant droit », nom, prenom, matricule, « Enregistrer ».
 * Attendu :
 *  - l'envoi part avec l'identifiant du client (POST client/ayant-droits/<client>), jamais vide ;
 *  - l'ayant droit est cree en base, rattache au client, et affiche sur la vente ;
 *  - la vente reste au nom du client ; l'ecran garde le client (identifiant, nom) ;
 *  - aucune erreur JavaScript.
 * Jeu d'essai (assurances, client, ayants droit, vente) retire a la fin.
 * Lancement seul : node src/test/e2e/journal/test-ayant-droit-apres-modif-client.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const C = require('../audits/commun');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const { ok, q, exec, MARQUE } = C;

const FICHE = 'addaddclientwindow{isVisible()}';

async function cas(numero, changerAssurance, ancienLien) {
  const A = C.tiersPayant('AD' + numero + 'A', '1'), B = C.tiersPayant('AD' + numero + 'B', '1');
  const NOM = 'AD' + numero, MATRICULE = MARQUE + '-' + NOM;
  const cl = await C.clientAssure(null, NOM, [{ tp: A, taux: 80 }]);
  if (ancienLien) {
    /* historique courant en officine (appaul : 335 couples client / assurance avec un ancien lien desactive) : le client
       a eu A, retiree puis remise ; l'ancien lien desactive reste */
    exec("INSERT INTO t_compte_client_tiers_payant (lg_COMPTE_CLIENT_TIERS_PAYANT_ID, lg_COMPTE_CLIENT_ID, lg_TIERS_PAYANT_ID, dt_CREATED, dt_UPDATED,"
      + " str_STATUT, int_POURCENTAGE, int_PRIORITY, b_IS_RO, b_IS_RC1, b_IS_RC2, dbl_PLAFOND, dbl_QUOTA_CONSO_MENSUELLE, dbl_QUOTA_CONSO_VENTE, str_NUMERO_SECURITE_SOCIAL,"
      + " db_PLAFOND_ENCOURS, db_CONSOMMATION_MENSUELLE, b_IsAbsolute, b_CANBEUSE, isCapped) SELECT '" + cl.clientId + "-A0', lg_COMPTE_CLIENT_ID, lg_TIERS_PAYANT_ID,"
      + " NOW() - INTERVAL 1 YEAR, NOW() - INTERVAL 1 YEAR, 'disable', 70, 1, 1, 0, 0, 0, 0, 0, str_NUMERO_SECURITE_SOCIAL, 0, 0, 0, 1, 0"
      + " FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + cl.clientId + "-L0'");
  }
  const P = C.produit(13 + numero, 50);
  const CIP = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + P.id + "'");
  const ayants = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', str_FIRST_NAME, str_LAST_NAME) ORDER BY str_FIRST_NAME), '') FROM t_ayant_droit"
    + " WHERE lg_CLIENT_ID = '" + cl.clientId + "' AND str_FIRST_NAME LIKE 'AYD%'");

  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } });
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  const envois = []; p.on('request', (r) => { if (/client\/ayant-droits\//.test(r.url()) && r.method() === 'POST') { envois.push(r.url()); } });
  const reponsesTp = []; p.on('response', async (r) => { if (/vente\/tp\//.test(r.url())) { reponsesTp.push(await r.text().catch(() => '')); } });
  const fermerMessages = async () => {
    for (let i = 0; i < 4; i++) {
      const id = await p.evaluate(() => { const m = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; if (!m) { return null; }
        const btn = ['ok', 'no'].map((x) => m.down('button[itemId=' + x + ']')).find((x) => x && x.isVisible()); return btn ? btn.getId() : null; });
      if (!id) { return; }
      await p.click('#' + id); await p.waitForTimeout(400);
    }
  };
  const taper = async (fenetre, nom, texte) => {
    const id = await p.evaluate(([f, n]) => Ext.ComponentQuery.query(f)[0].down('[name=' + n + ']').inputEl.id, [fenetre, nom]);
    await p.click('#' + id, { clickCount: 3 }); await p.keyboard.press('Control+A');
    await p.keyboard.type(texte, { delay: 20 });
  };
  const titre = 'Cas ' + numero + (changerAssurance ? ' (assurance A → B)' : ' (assurance inchangée)') + (ancienLien ? ', ancien lien A désactivé' : '') + ' : ';
  let vente = null;
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await cliquer(p, 'cloturerventemanager #addBtn');
    await p.waitForFunction(() => Ext.ComponentQuery.query('doventemanager #typeVente').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await p.locator('text=/^\\s*Assurance\\s*$/').filter({ visible: true }).first().click();
    await p.waitForTimeout(1500);
    await cliquer(p, 'doventemanager #contenu #clientSearchTextField');
    await p.keyboard.type(MARQUE + ' ' + NOM, { delay: 20 });
    await p.keyboard.press('Enter');
    const ligne = p.locator('.x-window .x-grid-row').filter({ visible: true, hasText: MATRICULE }).first();
    const assure = p.locator('text=(' + MATRICULE + ')').filter({ visible: true }).first();
    await Promise.race([ligne.waitFor({ timeout: 30000 }), assure.waitFor({ timeout: 30000 })]);
    if (await ligne.isVisible().catch(() => false)) { await ligne.click(); }
    await p.waitForTimeout(2500);
    await fermerMessages();

    /* un produit scanne : la vente existe */
    await cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #produit');
    await p.keyboard.type(CIP, { delay: 5 });
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID; }, null, { timeout: 30000 });
    vente = await p.evaluate(() => testextjs.app.getController('VenteCtr').current.lgPREENREGISTREMENTID);
    C.etat.ventes.push(vente);
    await p.waitForTimeout(1500);
    await fermerMessages();
    ok(titre + 'vente commencée au nom du client', q("SELECT lg_CLIENT_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + vente + "'") === cl.clientId, vente);

    /* « Modifier infos client » */
    await cliquer(p, 'doventemanager #contenu #btnModifierInfo');
    await p.waitForFunction((f) => { const w = Ext.ComponentQuery.query(f)[0]; return w && !w.down('grid').getStore().isLoading(); }, FICHE, { timeout: 30000 });
    await p.waitForTimeout(800);
    await taper(FICHE, 'strFIRSTNAME', 'ESSAI' + numero);
    if (changerAssurance) {
      const id = await p.evaluate((f) => Ext.ComponentQuery.query(f)[0].down('#tiersvo').inputEl.id, FICHE);
      await p.click('#' + id, { clickCount: 3 }); await p.keyboard.press('Control+A');
      await p.keyboard.type(B, { delay: 25 });
      const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: B }).first();
      await item.waitFor({ timeout: 20000 });
      await item.click();
      await p.waitForTimeout(500);
    }
    const tp = p.waitForResponse((r) => /vente\/tp\//.test(r.url()), { timeout: 30000 }).catch(() => null);
    const rep = p.waitForResponse((r) => r.url().includes('client/add/assurance'), { timeout: 30000 });
    await cliquer(p, 'addaddclientwindow #btnAddClientAssurance');
    const r1 = await (await rep).json();
    await tp;
    await p.waitForTimeout(2000);
    await fermerMessages();
    ok(titre + '« Enregistrer » de la fiche accepté', r1 && r1.success, JSON.stringify(r1).slice(0, 200));
    const ecran = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').getClient(); return c ? c.get('lgCLIENTID') : null; });
    ok(titre + 'l\'écran garde le client (identifiant)', ecran === cl.clientId, ecran + ' ; vente/tp : ' + reponsesTp.join(' ').slice(0, 200));

    /* « Nouvel ayant droit » */
    await cliquer(p, 'doventemanager #contenu #btnModifierAyant');
    await p.waitForFunction(() => Ext.ComponentQuery.query('ayantdroiGrid').some((x) => x.isVisible()), null, { timeout: 30000 }).catch(() => {});
    await cliquer(p, 'ayantdroiGrid #addBtnAyantDroit');
    const FORM = 'window{isVisible()} form';
    await p.waitForFunction((f) => Ext.ComponentQuery.query(f).some((x) => x.down('[name=strFIRSTNAME]') && !x.up('addaddclientwindow')), FORM, { timeout: 30000 });
    await p.waitForTimeout(800);
    const sel = await p.evaluate(() => { const f = Ext.ComponentQuery.query('form').filter((x) => x.isVisible(true) && x.down('[name=lgVILLEID]')).pop();
      return f ? '#' + f.getId() : null; });
    await taper(sel, 'strFIRSTNAME', 'AYD' + numero);
    await taper(sel, 'strLASTNAME', 'ESSAI');
    await taper(sel, 'strNUMEROSECURITESOCIAL', MATRICULE + '-AYD');
    const ajout = p.waitForResponse((r) => /client\/ayant-droits\//.test(r.url()) && r.request().method() === 'POST', { timeout: 30000 });
    await p.evaluate((s) => { const f = Ext.ComponentQuery.query(s)[0]; const w = f.up('window');
      const btn = w.query('button').find((x) => /enregistrer/i.test(x.getText() || '')); btn.btnEl.dom.click(); }, sel);
    const r2 = await ajout;
    await p.waitForTimeout(1500);
    await fermerMessages();
    ok(titre + 'l\'ayant droit part avec l\'identifiant du client', envois.length === 1 && envois[0].replace(/\?.*/, '').endsWith('/client/ayant-droits/' + encodeURIComponent(cl.clientId)),
      envois.join(' ') + ' → ' + r2.status());
    ok(titre + 'l\'ayant droit est créé en base, rattaché au client', ayants() === 'AYD' + numero + '/ESSAI', ayants());
    /* l'ayant droit cree devient celui de la vente : fenetres fermees, nom et matricule affiches sur l'ecran de vente */
    const affiche = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr');
      return [c.getNomAyantDroit(), c.getNumAyantDroit()].map((x) => (x ? x.getValue() : '?')).join(' / '); });
    ok(titre + 'l\'ayant droit créé est affiché sur la vente (nom, matricule)', affiche === 'AYD' + numero + ' / ' + MATRICULE + '-AYD', affiche);
    ok(titre + 'la vente reste au nom du client', q("SELECT lg_CLIENT_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + vente + "'") === cl.clientId);
    /* rapprochement : l'assurance de la vente (base) = l'assurance principale du client (base) = celle affichee */
    const tpVente = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', l.lg_TIERS_PAYANT_ID, l.str_STATUT, t.int_PERCENT)), '') FROM t_preenregistrement_compte_client_tiers_payent t"
      + " JOIN t_compte_client_tiers_payant l ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID WHERE t.lg_PREENREGISTREMENT_ID = '" + vente + "'");
    const attendu = changerAssurance ? B : A;
    ok(titre + 'la vente porte une seule assurance, ' + (changerAssurance ? 'B' : 'A') + ', par un lien actif, à 80 %', tpVente === attendu + '/enable/80', tpVente);
    const affTp = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').getClient(); return c ? c.get('lgTIERSPAYANTID') : null; });
    ok(titre + 'l\'écran affiche la même assurance principale', affTp === attendu, affTp);
    ok(titre + 'aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok(titre + 'parcours sans exception', false, e.stack + ' ' + erreurs.join(' | ') + ' envois ' + envois.join(' ') + ' vente/tp ' + reponsesTp.join(' ').slice(0, 200));
  } finally {
    await b.close();
    exec("DELETE FROM t_ayant_droit WHERE lg_CLIENT_ID = '" + cl.clientId + "' AND lg_AYANTS_DROITS_ID <> '" + cl.clientId + "'");
  }
}

(async () => {
  try {
    await cas(1, true);
    await cas(2, false);
    await cas(3, false, true);
    await cas(4, true, true);
  } catch (e) {
    ok('Préparation sans exception', false, e.message);
  } finally {
    C.nettoyer();
    const CL = "'" + MARQUE + "-CL-AD%'";
    ok('Jeu d\'essai retiré (clients, comptes, ayants droit)', q("SELECT (SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID LIKE " + CL + ")"
      + " + (SELECT COUNT(*) FROM t_compte_client WHERE lg_CLIENT_ID LIKE " + CL + ")"
      + " + (SELECT COUNT(*) FROM t_ayant_droit WHERE lg_CLIENT_ID LIKE " + CL + " OR str_FIRST_NAME LIKE 'AYD%')") === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
