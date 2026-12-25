/* CLIENT ASSURE : ASSURANCE OU CARNET REMIS APRES UN RETRAIT (branche « client en double », retenue le 25/12).
 *
 * Une assurance retiree d'un client reste en base, inactive ; la contrainte un_compte_client_tp n'admet qu'une ligne
 * par compte et organisme. La remettre recreait une ligne : la base refusait et la fiche entiere n'etait pas
 * enregistree (« rien n'a ete enregistre »). La ligne existante est desormais reprise.
 * Cas, par le vrai ecran (SERVICE CLIENT > Ventes > nouvelle vente > « Modifier infos client ») :
 *  1. assurance complementaire C retiree, puis associee de nouveau (« Associer une assurance ») : meme ligne remise,
 *     valeurs de la fiche, consommation cumulee gardee, principale intacte ; fenetre rouverte = base ;
 *  2. principale A remplacee par C, qui avait ete retiree ; A devient complementaire ;
 *  3. carnet : K1 -> K2 (deja eu puis retire) -> K1 ;
 *  4. coherence, par le service de la fiche : 80 enregistrements tires au hasard (graine fixe) ; apres chacun, une
 *     ligne au plus par organisme, une seule principale, en priorite 1, priorites toutes differentes, taux et
 *     organismes = fiche envoyee.
 * Bilan : aucun client ni aucune vente touches. Donnees « ZZAUDIT » retirees a la fin.
 * Lancement seul : node src/test/e2e/client/test-assurance-remise-apres-retrait-2512.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const C = require('../audits/commun');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const { ok, q, exec, MARQUE } = C;

const FENETRE = 'addaddclientwindow{isVisible()}';

(async () => {
  const TP = { A: C.tiersPayant('RRA', '1'), C: C.tiersPayant('RRC', '1'), D: C.tiersPayant('RRD', '1'), E: C.tiersPayant('RRE', '1') };
  const { A, D, E } = TP, TC = TP.C;
  const K1 = C.tiersPayant('RRK1', '2'), K2 = C.tiersPayant('RRK2', '2');
  const cas = {};
  for (const nom of ['RR1', 'RR2', 'RR4', 'RR5', 'RR6']) { cas[nom] = await C.clientAssure(null, nom, [{ tp: A, taux: 80 }, { tp: TC, taux: 20 }]); }
  cas.RR3 = await C.clientAssure(null, 'RR3', [{ tp: K1, taux: 100 }, { tp: K2, taux: 100 }]);
  exec("UPDATE t_client SET lg_TYPE_CLIENT_ID = '2' WHERE lg_CLIENT_ID = '" + cas.RR3.clientId + "'");
  /* etat apres un retrait par l'application : inactif, priorite -1, consommation gardee */
  for (const nom of ['RR1', 'RR2', 'RR3', 'RR5', 'RR6']) {
    exec("UPDATE t_compte_client_tiers_payant SET str_STATUT = 'delete', int_PRIORITY = -1, db_CONSOMMATION_MENSUELLE = 12345 WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + cas[nom].clientId + "-L1'");
  }
  /* organisme/statut/priorite/principale/taux/consommation, dans l'ordre des organismes */
  const liens = (cl) => q("SELECT GROUP_CONCAT(CONCAT_WS('/', SUBSTRING_INDEX(l.lg_TIERS_PAYANT_ID, '-RR', -1), l.str_STATUT, l.int_PRIORITY, l.b_IS_RO, l.int_POURCENTAGE, ROUND(l.db_CONSOMMATION_MENSUELLE))"
    + " ORDER BY l.lg_TIERS_PAYANT_ID) FROM t_compte_client_tiers_payant l JOIN t_compte_client c ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID"
    + " WHERE c.lg_CLIENT_ID = '" + cl.clientId + "'");
  const ids = (cl) => q("SELECT GROUP_CONCAT(l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID ORDER BY l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID) FROM t_compte_client_tiers_payant l JOIN t_compte_client c"
    + " ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID WHERE c.lg_CLIENT_ID = '" + cl.clientId + "'");
  const nbClients = () => q("SELECT COUNT(*) FROM t_client WHERE str_LAST_NAME LIKE '" + MARQUE + "%'");
  const nbVentes = () => q("SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '" + MARQUE + "-CL-RR%'");
  const clients0 = nbClients(), ventes0 = nbVentes();
  const ids0 = {}; Object.keys(cas).forEach((n) => { ids0[n] = ids(cas[n]); });
  ok('Jeu d\'essai : C (et le carnet K2) retirés, 12 345 F de consommation gardés', liens(cas.RR1) === 'A/enable/1/1/80/0,C/delete/-1/0/20/12345' && /K2\/delete\/-1/.test(liens(cas.RR3)), liens(cas.RR1) + ' ' + liens(cas.RR3));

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
  const choisir = async (requete, texte) => {
    await cliquer(p, requete); await p.keyboard.press('Control+A'); await p.keyboard.type(texte, { delay: 25 });
    const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: texte }).first();
    await item.waitFor({ timeout: 20000 }); await item.click();
  };
  const grille = () => p.evaluate((f) => Ext.ComponentQuery.query(f)[0].down('grid').getStore().getRange().map((r) => r.get('lgTIERSPAYANTID') + '/' + r.get('order') + '/' + r.get('taux')).join(','), FENETRE);
  const ouvrirListe = async () => {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
  };
  try {
    await ouvrirListe();
    /* ---------- cas 1 : complementaire remise ---------- */
    await nouvelleVente('RR1');
    await ouvrirFiche();
    await cliquer(p, 'addaddclientwindow #associertps');
    const ASSOC = 'window[title="Associer tiers-payant"]';
    await p.waitForFunction((s) => Ext.ComponentQuery.query(s + '{isVisible()}').length > 0, ASSOC, { timeout: 15000 });
    await choisir(ASSOC + ' combobox[name=lgTIERSPAYANTID]', TC);
    await cliquer(p, ASSOC + ' numberfield[name=taux]');
    await p.keyboard.type('15', { delay: 25 });
    await p.locator('.x-window').filter({ visible: true, hasText: 'Associer tiers-payant' }).getByText('Enregistrer', { exact: true }).click();
    await p.waitForTimeout(800);
    const r1 = await enregistrer();
    ok('Cas 1 : la fiche s\'enregistre (elle échouait : « rien n\'a été enregistré »)', r1 && r1.success, JSON.stringify(r1).slice(0, 200));
    ok('Cas 1 : C remise à 15 %, priorité 2, sa consommation gardée ; A inchangée', liens(cas.RR1) === 'A/enable/1/1/80/0,C/enable/2/0/15/12345', liens(cas.RR1));
    ok('Cas 1 : aucune ligne créée, la même ligne est reprise', ids(cas.RR1) === ids0.RR1, ids(cas.RR1));
    await fermerFiche().catch(() => {});
    await ouvrirFiche();
    const g1 = await grille();
    ok('Cas 1 : rapprochement fenêtre rouverte = base = réponse du serveur', g1 === TC + '/2/15' && (r1.data ? (r1.data.tiersPayants || []) : []).filter((t) => t.lgTIERSPAYANTID === TC && t.taux === 15).length === 1, g1);
    await fermerFiche();
    await retourListe();

    /* ---------- cas 2 : la principale devient C ---------- */
    await nouvelleVente('RR2');
    await ouvrirFiche();
    await choisir('addaddclientwindow #tiersvo', TC);
    await p.waitForTimeout(500);
    await taper('intPOURCENTAGE', '70');
    const r2 = await enregistrer();
    ok('Cas 2 : C reprise comme principale à 70 %, A gardée en complémentaire ; aucune ligne créée',
      r2 && r2.success && liens(cas.RR2) === 'A/enable/2/0/80/0,C/enable/1/1/70/12345' && ids(cas.RR2) === ids0.RR2, JSON.stringify(r2).slice(0, 120) + ' ' + liens(cas.RR2));
    await fermerFiche().catch(() => {});
    await retourListe();

    /* ---------- cas 3 : carnet K1 -> K2 -> K1 ---------- */
    const CARNET = 'addCarnetwindow{isVisible()}';
    await nouvelleVente('RR3', 'Carnet');
    for (const [vers, autre] of [[K2, K1], [K1, K2]]) {
      await cliquer(p, 'doventemanager #contenu #btnModifierInfo');
      await p.waitForFunction((f) => Ext.ComponentQuery.query(f).length > 0, CARNET, { timeout: 30000 });
      await p.waitForTimeout(1200);
      await choisir('addCarnetwindow #carnetVo', vers);
      await p.waitForTimeout(500);
      const rep = p.waitForResponse((r) => r.url().includes('client/add/carnet'), { timeout: 30000 });
      await cliquer(p, 'addCarnetwindow #btnAddClientAssurance');
      const r3 = await (await rep).json();
      await p.waitForTimeout(1500); await fermerMessages();
      const l3 = liens(cas.RR3), etat = (k) => (l3.split(',').find((x) => x.startsWith(k.split('-RR')[1] + '/')) || '').split('/');
      ok('Cas 3 : carnet ' + vers.slice(-2) + ' repris (actif, priorité 1), ' + autre.slice(-2) + ' retiré ; aucune ligne créée',
        r3 && r3.success && etat(vers)[1] === 'enable' && etat(vers)[2] === '1' && etat(autre)[1] === 'delete' && ids(cas.RR3) === ids0.RR3, JSON.stringify(r3).slice(0, 140) + ' ' + l3);
      if (!(r3 && r3.success)) { break; }
      await p.evaluate((f) => { const w = Ext.ComponentQuery.query(f)[0]; if (w) { w.close(); } }, CARNET);
      await p.waitForTimeout(600);
    }
    ok('Cas 3 : consommation du carnet K2 gardée', /K2\/[a-z]+\/-?\d\/\d\/100\/12345/.test(liens(cas.RR3)), liens(cas.RR3));

    /* ---------- cas 4 : tirages au hasard, par le service qu'appelle « Enregistrer » ---------- */
    let graine = 251226;
    const alea = (n) => { graine = (graine * 1103515245 + 12345) % 2147483648; return Math.floor(graine / 65536) % n; };
    const orgs = [A, TC, D, E], fautes = [];
    const lignes = () => q("SELECT CONCAT_WS('/', l.lg_TIERS_PAYANT_ID, l.str_STATUT, l.int_PRIORITY, l.b_IS_RO, l.int_POURCENTAGE, l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID, ROUND(IFNULL(l.db_CONSOMMATION_MENSUELLE, 0))) FROM t_compte_client_tiers_payant l"
      + " JOIN t_compte_client c ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID WHERE c.lg_CLIENT_ID = '" + cas.RR4.clientId + "' ORDER BY l.int_PRIORITY").split(/\r?\n/).filter(Boolean).map((x) => x.split('/'));
    const TIRAGES = 80;
    let remises = 0;
    for (let n = 0; n < TIRAGES; n++) {
      /* une consommation differente a chaque tirage : elle doit rester sur sa ligne */
      lignes().forEach((l, i) => exec('UPDATE t_compte_client_tiers_payant SET db_CONSOMMATION_MENSUELLE = ' + (1000 * n + i + 1) + " WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + l[5] + "'"));
      /* une ligne sur trois est retiree, comme par « Retirer » (inactive, priorite -1), sauf la principale */
      lignes().filter((l) => l[1] === 'enable' && l[3] !== '1' && alea(3) === 0).forEach((l) => exec("UPDATE t_compte_client_tiers_payant SET str_STATUT = 'delete', int_PRIORITY = -1"
        + " WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + l[5] + "'"));
      const avant = lignes(), actifs = avant.filter((l) => l[1] === 'enable'), principale = actifs.find((l) => l[3] === '1');
      const nouvelle = alea(3) === 0 ? orgs[alea(4)] : principale[0], taux = 1 + alea(100);
      const complementaires = [];
      for (const o of orgs) {
        const lien = actifs.find((l) => l[0] === o);
        if (o === nouvelle) { continue; }
        if (lien && lien[3] !== '1') { complementaires.push({ compteTp: lien[5], lgTIERSPAYANTID: o, order: Number(lien[2]), taux: 1 + alea(100), numSecurity: 'S' + n }); }
        else if (!lien && alea(2) === 0 && complementaires.length < 3) {
          const prises = actifs.map((l) => Number(l[2])).concat(complementaires.map((c) => c.order));
          let ordre = 2; while (prises.indexOf(ordre) >= 0) { ordre++; }
          if (avant.some((l) => l[0] === o)) { remises++; }
          complementaires.push({ compteTp: '', lgTIERSPAYANTID: o, order: ordre, taux: 1 + alea(100), numSecurity: 'S' + n });
        }
      }
      const corps = { lgCLIENTID: cas.RR4.clientId, strFIRSTNAME: 'ESSAI', strLASTNAME: MARQUE + ' RR4', strNUMEROSECURITESOCIAL: MARQUE + '-RR4', strSEXE: 'M', lgTYPECLIENTID: '1', dtNAISSANCE: '',
        lgTIERSPAYANTID: nouvelle, intPOURCENTAGE: taux, intPRIORITY: 1, compteTp: principale[5], dbPLAFONDENCOURS: 0, dblQUOTACONSOMENSUELLE: 0, bIsAbsolute: false,
        tiersPayants: complementaires.map((c) => Object.assign({ bIsAbsolute: false, dbPLAFONDENCOURS: 0, tpFullName: c.lgTIERSPAYANTID }, c)) };
      const r = await p.evaluate(async (c) => (await fetch('../api/v1/client/add/assurance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json(), corps);
      const apres = lignes(), act = apres.filter((l) => l[1] === 'enable'), de = (o) => act.find((l) => l[0] === o);
      const faute = !(r && r.success) ? 'refus ' + JSON.stringify(r).slice(0, 90)
        : new Set(apres.map((l) => l[0])).size !== apres.length ? 'organisme en double'
          : act.filter((l) => l[3] === '1').length !== 1 || !de(nouvelle) || de(nouvelle)[3] !== '1' || de(nouvelle)[2] !== '1' || de(nouvelle)[4] !== String(taux) ? 'principale fausse'
            : new Set(act.map((l) => l[2])).size !== act.length || act.some((l) => Number(l[2]) < 1) ? 'priorités en double ou invalides'
              : complementaires.some((c) => !de(c.lgTIERSPAYANTID) || de(c.lgTIERSPAYANTID)[4] !== String(c.taux)) ? 'complémentaire absente ou taux faux'
                : avant.some((l) => !apres.some((x) => x[5] === l[5])) ? 'ligne perdue'
                  : avant.some((l) => apres.find((x) => x[5] === l[5])[6] !== l[6] && l[0] === apres.find((x) => x[5] === l[5])[0]) ? 'consommation changée' : '';
      if (faute) { fautes.push('n° ' + n + ' ' + faute + ' : ' + act.map((l) => l.slice(0, 5).join('/')).join(',')); if (fautes.length > 4) { break; } }
    }
    ok('Cas 4 : ' + TIRAGES + ' enregistrements tirés au hasard, dont ' + remises + ' assurances remises : toutes les règles tenues', fautes.length === 0 && remises > 15, fautes.join(' | '));

    /* 5 et 6 : par le service de la fiche (contre-verification du 25/12) */
    const fiche = (cl, nom, comp) => p.evaluate(async (c) => (await fetch('../api/v1/client/add/assurance', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })).json(),
      { lgCLIENTID: cl.clientId, strFIRSTNAME: 'ESSAI', strLASTNAME: MARQUE + ' ' + nom, strNUMEROSECURITESOCIAL: MARQUE + '-' + nom, strSEXE: 'M', lgTYPECLIENTID: '1', dtNAISSANCE: '', lgTIERSPAYANTID: A, intPOURCENTAGE: 80,
        intPRIORITY: 1, compteTp: cl.clientId + '-L0', dbPLAFONDENCOURS: 0, dblQUOTACONSOMENSUELLE: 0, bIsAbsolute: false, tiersPayants: [Object.assign({ order: 2, taux: 15, numSecurity: 'S5', bIsAbsolute: false, dbPLAFONDENCOURS: 0 }, comp)] });
    const utilisable = () => q("SELECT CONCAT_WS('/', str_STATUT, b_CANBEUSE + 0, ROUND(db_PLAFOND_ENCOURS)) FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + cas.RR5.clientId + "-L1'");
    await fiche(cas.RR5, 'RR5', { compteTp: '', lgTIERSPAYANTID: TC, dbPLAFONDENCOURS: 10000 });
    const sous = utilisable();
    exec("UPDATE t_compte_client_tiers_payant SET str_STATUT = 'delete', int_PRIORITY = -1 WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + cas.RR5.clientId + "-L1'");
    await fiche(cas.RR5, 'RR5', { compteTp: '', lgTIERSPAYANTID: TC, dbPLAFONDENCOURS: 20000 });
    ok('Cas 5 : remise avec 12 345 F déjà consommés : plafond 10 000 F, bloquée ; plafond 20 000 F, utilisable', sous === 'enable/0/10000' && utilisable() === 'enable/1/20000', sous + ' puis ' + utilisable());
    await fiche(cas.RR6, 'RR6', { compteTp: cas.RR6.clientId + '-L1', lgTIERSPAYANTID: D });
    ok('Cas 6 : ancien identifiant de C envoyé avec l\'organisme D : D est ajoutée, C reste retirée', /C\/delete\/-1\/0\/20\/12345/.test(liens(cas.RR6)) && /D\/enable\/2\/0\/15\/0/.test(liens(cas.RR6)), liens(cas.RR6));

    ok('Bilan : aucun client créé, aucune ligne de vente touchée', nbClients() === clients0 && nbVentes() === ventes0, [nbClients(), clients0, nbVentes(), ventes0].join(' '));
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
