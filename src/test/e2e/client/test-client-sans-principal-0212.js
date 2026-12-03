/* CAPITALE, 02/12 : « MODIFIER INFOS CLIENT » D'UN CLIENT ASSURE SANS ASSURANCE PRINCIPALE ACTIVE.
 *
 * Journal de la capitale (02/12, 17:16) : NullPointerException dans ClientServiceImpl.updateOrCreateClientAssurance,
 * la modification de la fiche echoue (« Erreur de création du client : rien n'a été enregistré »). Le client a son
 * ancienne assurance principale supprimee (statut delete, priorite 1, RO), et une assurance encore active en
 * priorite 2 : aucun lien actif en priorite 1. 48 clients actifs sont dans cet etat a la capitale (depuis 2024).
 *
 * Jeu d'essai (retire a la fin) : assurances A et C ; deux clients assures « A 80 % + C 20 % » mis dans l'etat de la
 * capitale (A supprimee en priorite 1, RO ; C active en priorite 2, non RO), et un client sain « A + C » (temoin).
 * Vrai chemin : SERVICE CLIENT > Ventes > nouvelle vente « Assurance », client tape, bouton de modification du client,
 * saisie au clavier, « Enregistrer ».
 * Cas :
 *  1. client sans principal, on ne change que le telephone : l'enregistrement passe ; l'assurance active C devient
 *     l'assurance principale (RO, priorite 1) ; A reste supprimee ; aucun lien cree ;
 *  2. client sans principal, on choisit A comme assurance principale dans la fenetre : A est reprise (active, RO,
 *     priorite 1), C reste complementaire (priorite 2, non RO) ; aucun lien cree ;
 *  3. client sain (temoin) : telephone modifie, liens strictement inchanges (non-regression) ;
 *  4. client carnet sans principal (vente « Carnet ») : l'adresse modifiee est enregistree ; le carnet actif devient le
 *     principal (priorite 1) ; l'ancien carnet reste supprime ; aucun lien cree.
 * Controles :
 *  - rapprochement : assurance principale identique dans la reponse du serveur, la fenetre rouverte et la base ;
 *  - bilan : seuls les champs voulus changent ; un seul lien actif en priorite 1 ; un seul RO actif ; aucun lien ni
 *    client cree ; ventes non touchees ;
 *  - aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/client/test-client-sans-principal-0212.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const C = require('../audits/commun');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const { ok, q, exec, MARQUE } = C;

const FENETRE = 'addaddclientwindow{isVisible()}';

(async () => {
  const A = C.tiersPayant('SPA', '1'), TC = C.tiersPayant('SPC', '1');
  const nomA = q("SELECT str_FULLNAME FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '" + A + "'");
  const cas = {};
  for (const nom of ['SP1', 'SP2', 'SP3']) {
    cas[nom] = await C.clientAssure(null, nom, [{ tp: A, taux: 80 }, { tp: TC, taux: 20 }]);
  }
  /* client carnet : ancien carnet supprime en priorite 1, autre carnet actif en priorite 2 */
  const K1 = C.tiersPayant('SPK1', '2'), K2 = C.tiersPayant('SPK2', '2');
  cas.SP4 = await C.clientAssure(null, 'SP4', [{ tp: K1, taux: 100 }, { tp: K2, taux: 100 }]);
  exec("UPDATE t_client SET lg_TYPE_CLIENT_ID = '2' WHERE lg_CLIENT_ID = '" + cas.SP4.clientId + "'");
  /* etat de la capitale : l'ancienne principale supprimee sans reprise de priorite ni de date */
  for (const nom of ['SP1', 'SP2', 'SP4']) {
    exec("UPDATE t_compte_client_tiers_payant SET str_STATUT = 'delete' WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + cas[nom].clientId + "-L0'");
  }
  const liens = (cl) => q("SELECT GROUP_CONCAT(CONCAT_WS('/', RIGHT(l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID, 2), l.lg_TIERS_PAYANT_ID = '" + A + "', l.str_STATUT, l.int_PRIORITY, l.b_IS_RO, l.int_POURCENTAGE)"
    + " ORDER BY l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID) FROM t_compte_client_tiers_payant l JOIN t_compte_client c ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID"
    + " WHERE c.lg_CLIENT_ID = '" + cl.clientId + "'");
  const fiche = (cl) => q("SELECT CONCAT_WS('|', IFNULL(str_TELEPHONE, '-'), str_NUMERO_SECURITE_SOCIAL, str_FIRST_NAME, str_LAST_NAME, str_STATUT) FROM t_client WHERE lg_CLIENT_ID = '" + cl.clientId + "'");
  const actifsP1 = (cl) => Number(q("SELECT COUNT(*) FROM t_compte_client_tiers_payant l JOIN t_compte_client c ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID"
    + " WHERE c.lg_CLIENT_ID = '" + cl.clientId + "' AND l.str_STATUT = 'enable' AND l.int_PRIORITY = 1"));
  const rosActifs = (cl) => Number(q("SELECT COUNT(*) FROM t_compte_client_tiers_payant l JOIN t_compte_client c ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID"
    + " WHERE c.lg_CLIENT_ID = '" + cl.clientId + "' AND l.str_STATUT = 'enable' AND l.b_IS_RO = 1"));
  const nbLiens = () => Number(q("SELECT COUNT(*) FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_ID IN (SELECT lg_COMPTE_CLIENT_ID FROM t_compte_client WHERE lg_CLIENT_ID LIKE '" + MARQUE + "-CL-SP%')"));
  const nbClients = () => q("SELECT COUNT(*) FROM t_client WHERE str_LAST_NAME LIKE '" + MARQUE + "%'");
  const nbVentes = () => q("SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '" + MARQUE + "-CL-SP%'");
  const avant = { liens: {}, fiche: {} };
  Object.keys(cas).forEach((n) => { avant.liens[n] = liens(cas[n]); avant.fiche[n] = fiche(cas[n]); });
  const liens0 = nbLiens(), clients0 = nbClients(), ventes0 = nbVentes();
  const adresse = (cl) => q("SELECT IFNULL(str_ADRESSE, '-') FROM t_client WHERE lg_CLIENT_ID = '" + cl.clientId + "'");
  ok('Jeu d\'essai : SP1, SP2 et SP4 (carnet) sans lien actif en priorité 1 (état de la capitale), SP3 sain',
    actifsP1(cas.SP1) === 0 && actifsP1(cas.SP2) === 0 && actifsP1(cas.SP4) === 0 && actifsP1(cas.SP3) === 1, JSON.stringify(avant.liens));

  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  const nouvellePage = async () => { const x = await b.newPage({ viewport: { width: 1366, height: 768 } }); x.on('pageerror', (e) => erreurs.push(String(e.message))); return x; };
  let p = await nouvellePage();
  const fermerMessages = async () => {
    for (let i = 0; i < 4; i++) {
      const id = await p.evaluate(() => { const m = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; if (!m) { return null; }
        const btn = ['ok', 'no'].map((x) => m.down('button[itemId=' + x + ']')).find((x) => x && x.isVisible()); return btn ? btn.getId() : null; });
      if (!id) { return; }
      await p.click('#' + id); await p.waitForTimeout(400);
    }
  };
  const ouvrirFiche = async () => {
    await cliquer(p, 'doventemanager #contenu #btnModifierInfo');
    await p.waitForFunction((f) => { const w = Ext.ComponentQuery.query(f)[0]; return w && !w.down('grid').getStore().isLoading(); }, FENETRE, { timeout: 30000 });
    await p.waitForTimeout(800);
  };
  const fermerFiche = async () => {
    await p.evaluate((f) => { const w = Ext.ComponentQuery.query(f)[0]; if (!w) { return; }
      const btn = w.query('button').find((x) => /annuler/i.test(x.getText() || '')); btn.btnEl.dom.click(); }, FENETRE);
    await p.waitForFunction((f) => !Ext.ComponentQuery.query(f).some((w) => w.isVisible()), FENETRE, { timeout: 15000 });
    await fermerMessages();
  };
  const principaleAffichee = () => p.evaluate((f) => { const w = Ext.ComponentQuery.query(f)[0], c = w && w.down('#tiersvo');
    return c ? { id: c.getValue(), texte: c.getRawValue() } : null; }, FENETRE);
  const taper = async (nom, texte) => {
    const id = await p.evaluate(([f, n]) => Ext.ComponentQuery.query(f)[0].down('[name=' + n + ']').inputEl.id, [FENETRE, nom]);
    await p.click('#' + id, { clickCount: 3 }); await p.keyboard.press('Control+A');
    if (texte) { await p.keyboard.type(texte, { delay: 20 }); } else { await p.keyboard.press('Delete'); }
  };
  const enregistrer = async () => {
    const reponse = p.waitForResponse((r) => r.url().includes('client/add/assurance'), { timeout: 30000 });
    await cliquer(p, 'addaddclientwindow #btnAddClientAssurance');
    const r = await (await reponse).json();
    await p.waitForTimeout(1500);
    await fermerMessages();
    return r;
  };
  const nouvelleVente = async (nom, type) => {
    await cliquer(p, 'cloturerventemanager #addBtn').catch(() => {});
    await p.waitForFunction(() => Ext.ComponentQuery.query('doventemanager #typeVente').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await p.locator(type === 'Carnet' ? 'text=/^\\s*Carnet\\s*$/' : 'text=/^\\s*Assurance\\s*$/').filter({ visible: true }).first().click();
    await p.waitForTimeout(1500);
    /* la saisie est verifiee avant Entree : tapee trop tot, elle se perdait et la recherche partait vide */
    const recherche = MARQUE + ' ' + nom;
    const valeurRecherche = () => p.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager #contenu #clientSearchTextField')[0]; return c ? c.getValue() : null; });
    for (let essai = 0; essai < 3 && (await valeurRecherche()) !== recherche; essai++) {
      await cliquer(p, 'doventemanager #contenu #clientSearchTextField');
      await p.waitForTimeout(400);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(recherche, { delay: 20 });
      await p.waitForTimeout(300);
    }
    const reponseRecherche = p.waitForResponse((r) => r.url().includes('/client/all'), { timeout: 30000 }).catch(() => null);
    await p.keyboard.press('Enter');
    const rr = await reponseRecherche;
    if (process.env.E2E_TRACE) { console.log('recherche ' + nom + ' : ' + (rr ? decodeURIComponent(rr.url().split('?')[1] || '') + ' -> ' + (await rr.text()).slice(0, 160) : 'aucune requête')); }
    const matricule = MARQUE + '-' + nom;
    const ligne = p.locator('.x-window .x-grid-row').filter({ visible: true, hasText: matricule }).first();
    const assure = p.locator('text=(' + matricule + ')').filter({ visible: true }).first();
    await Promise.race([ligne.waitFor({ timeout: 30000 }), assure.waitFor({ timeout: 30000 })]);
    if (await ligne.isVisible().catch(() => false)) { await ligne.click(); }
    await p.waitForTimeout(2500);
    await fermerMessages();
  };
  const retourListe = async () => {
    const v = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID; }).catch(() => null);
    if (v) { C.etat.ventes.push(v); }
    /* chaque cas repart d'une session neuve (nouvelle page, nouvelle connexion) */
    await p.close();
    p = await nouvellePage();
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
  };
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });

    /* ---------- cas 1 : sans principal, seul le telephone change ---------- */
    await nouvelleVente('SP1');
    await ouvrirFiche();
    const aff1 = await principaleAffichee();
    await taper('strTELEPHONE', '0708473751');
    const r1 = await enregistrer();
    const l1 = liens(cas.SP1);
    ok('Cas 1 : l\'enregistrement passe (il échouait : « rien n\'a été enregistré »)', r1 && r1.success, JSON.stringify(r1).slice(0, 200) + ' fenêtre : ' + JSON.stringify(aff1));
    ok('Cas 1 : téléphone enregistré, le reste de la fiche intact', fiche(cas.SP1) === avant.fiche.SP1.replace(/^-/, '0708473751'), fiche(cas.SP1));
    ok('Cas 1 : C devient l\'assurance principale (active, priorité 1, RO, 20 %), A reste supprimée ; aucun lien créé',
      l1 === 'L0/1/delete/1/1/80,L1/0/enable/1/1/20', l1);
    ok('Cas 1 : un seul lien actif en priorité 1 et un seul RO actif', actifsP1(cas.SP1) === 1 && rosActifs(cas.SP1) === 1, actifsP1(cas.SP1) + ' / ' + rosActifs(cas.SP1));
    const rep1 = r1 && r1.data && (r1.data.tiersPayants || []).map((t) => t.lgTIERSPAYANTID + '/' + t.order).join(',');
    ok('Cas 1 : rapprochement réponse du serveur = base (seule C, en priorité 1)', rep1 === TC + '/1', rep1);
    await fermerFiche().catch(() => {});
    await ouvrirFiche();
    const rouvert1 = await principaleAffichee();
    ok('Cas 1 : rapprochement fenêtre rouverte = base (assurance principale C)', rouvert1 && rouvert1.id === TC, JSON.stringify(rouvert1));
    await fermerFiche();
    await retourListe();

    /* ---------- cas 2 : sans principal, A choisie comme principale ---------- */
    await nouvelleVente('SP2');
    await ouvrirFiche();
    const idCombo = await p.evaluate((f) => Ext.ComponentQuery.query(f)[0].down('#tiersvo').inputEl.id, FENETRE);
    await p.click('#' + idCombo, { clickCount: 3 }); await p.keyboard.press('Control+A');
    await p.keyboard.type(nomA, { delay: 20 });
    const choix = p.locator('.x-boundlist-item').filter({ visible: true, hasText: nomA }).first();
    await choix.waitFor({ timeout: 20000 });
    await choix.click();
    await p.waitForTimeout(800);
    await taper('intPOURCENTAGE', '80');
    const r2 = await enregistrer();
    const l2 = liens(cas.SP2);
    ok('Cas 2 : l\'enregistrement passe', r2 && r2.success, JSON.stringify(r2).slice(0, 200));
    ok('Cas 2 : A reprise comme principale (active, priorité 1, RO, 80 %), C complémentaire (priorité 2, non RO) ; aucun lien créé',
      l2 === 'L0/1/enable/1/1/80,L1/0/enable/2/0/20', l2);
    ok('Cas 2 : un seul lien actif en priorité 1 et un seul RO actif', actifsP1(cas.SP2) === 1 && rosActifs(cas.SP2) === 1, actifsP1(cas.SP2) + ' / ' + rosActifs(cas.SP2));
    await fermerFiche().catch(() => {});
    await ouvrirFiche();
    const rouvert2 = await principaleAffichee();
    ok('Cas 2 : rapprochement fenêtre rouverte = base (assurance principale A)', rouvert2 && rouvert2.id === A, JSON.stringify(rouvert2));
    await fermerFiche();
    await retourListe();

    /* ---------- cas 3 : client sain (temoin de non-regression) ---------- */
    await nouvelleVente('SP3');
    await ouvrirFiche();
    await taper('strTELEPHONE', '0708473753');
    const r3 = await enregistrer();
    ok('Cas 3 (témoin) : enregistrement accepté, téléphone enregistré, liens strictement inchangés',
      r3 && r3.success && fiche(cas.SP3) === avant.fiche.SP3.replace(/^-/, '0708473753') && liens(cas.SP3) === avant.liens.SP3,
      JSON.stringify(r3).slice(0, 120) + ' | ' + liens(cas.SP3) + ' / ' + avant.liens.SP3);
    await fermerFiche().catch(() => {});
    await retourListe();

    /* ---------- cas 4 : client carnet sans principal, seule l'adresse change ---------- */
    const CARNET = 'addCarnetwindow{isVisible()}';
    await nouvelleVente('SP4', 'Carnet');
    await cliquer(p, 'doventemanager #contenu #btnModifierInfo');
    await p.waitForFunction((f) => Ext.ComponentQuery.query(f).length > 0, CARNET, { timeout: 30000 });
    await p.waitForTimeout(1200);
    const carnetAffiche = await p.evaluate((f) => { const c = Ext.ComponentQuery.query(f)[0].down('#carnetVo'); return c && c.getValue(); }, CARNET);
    const idAdresse = await p.evaluate((f) => Ext.ComponentQuery.query(f)[0].down('[name=strADRESSE]').inputEl.id, CARNET);
    await p.click('#' + idAdresse, { clickCount: 3 }); await p.keyboard.press('Control+A');
    await p.keyboard.type('RUE SP4', { delay: 20 });
    const rep4 = p.waitForResponse((r) => r.url().includes('client/add/carnet'), { timeout: 30000 });
    await cliquer(p, 'addCarnetwindow #btnAddClientAssurance');
    const r4 = await (await rep4).json();
    await p.waitForTimeout(1500); await fermerMessages();
    const l4 = liens(cas.SP4);
    ok('Cas 4 (carnet) : l\'enregistrement passe, adresse enregistrée', r4 && r4.success && adresse(cas.SP4) === 'RUE SP4',
      JSON.stringify(r4).slice(0, 200) + ' carnet affiché ' + carnetAffiche);
    ok('Cas 4 (carnet) : le carnet actif devient le principal (priorité 1, 100 %), l\'ancien reste supprimé ; aucun lien créé',
      l4 === 'L0/0/delete/1/1/100,L1/0/enable/1/1/100' && actifsP1(cas.SP4) === 1, l4);

    ok('Bilan : aucun lien créé, aucun client créé, aucune ligne de vente touchée', nbLiens() === liens0 && nbClients() === clients0 && nbVentes() === ventes0,
      [nbLiens(), liens0, nbClients(), clients0, nbVentes(), ventes0].join(' '));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    if (process.env.E2E_CAPTURE_ECHEC) { await p.screenshot({ path: process.env.E2E_CAPTURE_ECHEC }).catch(() => {}); }
    ok('Parcours sans exception', false, e.stack + ' ' + erreurs.join(' | '));
  } finally {
    const v = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID; }).catch(() => null);
    if (v) { C.etat.ventes.push(v); }
    await b.close();
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
