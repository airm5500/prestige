/* Retour fournisseur du 10/12, relecture : la regle de style ajoutee pour le bouton vert (btn-valider-vert) dans un
 * ecran habille ne doit rien changer aux deux autres ecrans qui portent ce bouton :
 *  - « Modèles de facture » (facturation), bouton « Affecter ce modèle » de la fenetre d'affectation (icone de ligne) ;
 *  - reglement d'une facture de groupe, bouton « Régler la facture », ouvert par l'icone de la liste des factures de
 *    groupe (premiere facture non reglee).
 * Releve, pour chaque bouton : fond, couleur du texte, bord, taille, ecran habille ou non. A lancer avant et apres :
 * les deux releves doivent etre identiques (ligne RELEVE). Lecture seule : rien n'est cree ni regle.
 * Lancement seul : node src/test/e2e/retours/test-bouton-vert-autres-ecrans-1012.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const SORTIE = process.env.SORTIE || ENV_E2E.TMP;
const SUFFIXE = process.env.RELEVE || 'apres';
const q = (x) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', x], { encoding: 'utf8' }).trim();
const exec = (x) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-e', x], { encoding: 'utf8' });
const NOM = 'ZZE2E-BOUTON-VERT';
/* modele d'essai pose en base comme un modele existant de l'officine (meme procede que test-cachet-facture), retire a la fin */
const retirer = () => exec(`DELETE FROM model_facture_dynamique_colonne WHERE model_id IN (SELECT id FROM model_facture_dynamique WHERE str_NOM = '${NOM}');`
  + `DELETE FROM t_model_facture WHERE model_facture_dynamique_id IN (SELECT id FROM model_facture_dynamique WHERE str_NOM = '${NOM}');`
  + `DELETE FROM model_facture_dynamique WHERE str_NOM = '${NOM}';`);
const VERT = 'rgb(46, 125, 50)', BLANC = 'rgb(255, 255, 255)';

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  const releve = () => p.evaluate(() => [...document.querySelectorAll('.btn-valider-vert')].map((e) => { const s = getComputedStyle(e), i = e.querySelector('.x-btn-inner'), r = e.getBoundingClientRect();
    return { texte: e.textContent.trim(), fond: s.backgroundColor, image: s.backgroundImage, bord: s.borderTopColor + ' ' + s.borderTopWidth, texteCouleur: i ? getComputedStyle(i).color : '', graisse: i ? getComputedStyle(i).fontWeight : '',
      taille: Math.round(r.width) + 'x' + Math.round(r.height), habille: !!e.closest('.mv-panneau'), visible: r.width > 0 && r.height > 0 }; }));
  const tout = {};
  try {
    retirer();
    exec("INSERT INTO model_facture_dynamique (str_NOM, str_DESCRIPTION, str_MODE_TRI, str_STATUT, dt_CREATED, dt_UPDATED, b_AFFICHER_ENTETE,"
      + ` b_AFFICHER_PIED_PAGE, b_DETAILLER_PRODUITS, int_TAILLE_POLICE, int_NB_BONS_PAR_PAGE) VALUES ('${NOM}', 'essai', 'ALPHABETIQUE', 'enable', NOW(), NOW(), 1, 1, 0, 8, 0)`);
    const modele = q(`SELECT id FROM model_facture_dynamique WHERE str_NOM = '${NOM}'`);
    exec(`INSERT INTO model_facture_dynamique_colonne (model_id, str_CHAMP, str_LIBELLE, int_ORDRE, str_NIVEAU) VALUES (${modele}, 'NOM_COMPLET', 'Nom', 1, 'BON');`
      + "INSERT INTO t_model_facture (lg_MODEL_FACTURE_ID, str_VALUE, str_DESCRIPTION, str_STATUT, dt_CREATED, dt_UPDATED, model_facture_dynamique_id, nomFichier, nomFichierRemiseTierspayant)"
      + ` SELECT CAST(MAX(CAST(lg_MODEL_FACTURE_ID AS UNSIGNED)) + 1 AS CHAR), 'DYN${modele}', 'Modèle dynamique : ${NOM}', 'enable', NOW(), NOW(), ${modele}, '', '' FROM t_model_facture`);
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);

    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('modelfacturedynamique', 'Modèles de facture', ''));
    await p.waitForFunction(() => Ext.ComponentQuery.query('modelfacturedynamique #grilleModeles').length > 0
      && Ext.ComponentQuery.query('modelfacturedynamique #grilleModeles')[0].getStore().getCount() > 0, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    /* icone « Tiers payants rattachés au modèle » de la premiere ligne : la fenetre d'affectation porte le bouton */
    await p.evaluate((nom) => { const g = Ext.ComponentQuery.query('modelfacturedynamique #grilleModeles')[0];
      g.getView().getNode(g.getStore().findRecord('nom', nom)).querySelector('[data-qtip*="rattach"]').id = 'e2e-affecter'; }, NOM);
    await p.click('#e2e-affecter');
    await p.waitForFunction(() => document.querySelectorAll('.btn-valider-vert').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2500);
    tout.facturation = await releve();
    await p.screenshot({ path: SORTIE + '/bouton-vert-facturation-' + SUFFIXE + '.png' });
    ok('Modèles de facture : bouton « Affecter ce modèle » vert, texte blanc', tout.facturation.length >= 1 && tout.facturation.every((x) => x.fond === VERT && x.texteCouleur === BLANC), JSON.stringify(tout.facturation));

    await p.evaluate(() => Ext.WindowManager.each((w) => { if (w.isXType('window') && w.isVisible() && w !== Ext.MessageBox) { w.close(); } }));
    await p.waitForTimeout(800);
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('groupeInvoices', 'Factures de groupe', ''));
    await p.waitForFunction(() => Ext.ComponentQuery.query('groupeInvoices').length > 0, null, { timeout: 60000 });
    await p.waitForTimeout(4000);
    const ligne = await p.evaluate(() => { const e = Ext.ComponentQuery.query('groupeInvoices')[0], g = e.down('gridpanel') || e, st = g.getStore();
      const i = st.findBy((r) => r.get('STATUT') !== 'paid' && r.get('ACTION_REGLER_FACTURE'));
      if (i < 0) { return { n: st.getCount(), i: -1 }; }
      e.onPaidFactureClick(g, i); return { n: st.getCount(), i }; });
    if (ligne.i < 0) {
      ok('Règlement de groupe : une facture de groupe non réglée existe sur cette base', false, JSON.stringify(ligne));
    } else {
      await p.waitForFunction(() => !!Ext.getCmp('btn_create_facture') && Ext.getCmp('btn_create_facture').rendered, null, { timeout: 60000 });
      await p.waitForTimeout(2500);
      tout.reglement = (await releve()).filter((x) => /gler la facture/.test(x.texte));
      await p.screenshot({ path: SORTIE + '/bouton-vert-reglement-groupe-' + SUFFIXE + '.png' });
      ok('Règlement de groupe : bouton « Régler la facture » vert, texte blanc', tout.reglement.length === 1 && tout.reglement[0].fond === VERT && tout.reglement[0].texteCouleur === BLANC && tout.reglement[0].visible, JSON.stringify(tout.reglement));
    }
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    await b.close();
    retirer();
    ok('Modèle de test retiré', q(`SELECT COUNT(*) FROM model_facture_dynamique WHERE str_NOM = '${NOM}'`) === '0');
  }
  console.log('RELEVE ' + JSON.stringify(tout));
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
