/* RETOURS DU 14/12, SAISIE DE COMMANDE : FORMULAIRE « PRODUIT INCONNU » OUVERT PAR LE SCAN D'UNE ETIQUETTE.
 *
 * Meme regle que la creation rapide (correction du 14/12) : avant d'enregistrer, les fiches semblables (actives et
 * desactivees : nom semblable, CIP semblable, meme CIP) sont listees sous le formulaire (desactivees a part : « Ce
 * produit existe probablement, mais désactivé », avec la raison) ; le bouton demande « Créer quand même ? », le second
 * clic cree ; toute modification d'un champ remet le bouton a son texte d'origine ; aucune fenetre surgissante ; aucun
 * semblable : un seul clic, comme avant.
 * Par l'ecran Nouvelle commande, une etiquette QR+ (EP1) tapee comme une douchette dans « Article » puis Entree :
 *  a. nom semblable a une fiche active : liste « actif », question, rien de cree ; un champ modifie : le bouton
 *     revient a « Créer la fiche et ajouter » ; « Annuler » : rien de cree ;
 *  b. nom semblable a une fiche desactivee : liste « désactivé, nom semblable », question, « Annuler » : rien ;
 *  c. meme CIP qu'une fiche desactivee (autre nom) : liste « désactivé, même CIP », question, second clic : fiche
 *     creee et ligne ajoutee a la commande ;
 *  d. aucun semblable : pas de liste, un seul clic : fiche creee et ligne ajoutee.
 *  e. clic puis « Annuler » pendant la recherche des semblables (reponse retardee) : rien ne part apres l'annulation.
 * Bilan avant / apres : exactement deux fiches creees (c et d), deux lignes de commande, fiches d'essai inchangees.
 * Jeu d'essai marque ZZE2E (deux fiches copiees d'une fiche existante), retire a la fin avec la commande du test.
 * Lancement : node src/test/e2e/commande/test-retours-1412-scan-inconnu.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const N = String(process.pid).slice(-4) + String(Date.now()).slice(-3);
const NOM_ACTIF = 'ZZE2E SCACT ' + N + ' 250MG GEL';
const NOM_DESACT = 'ZZE2E SCDES ' + N + ' 100MG SIROP';
const NOM_C = 'ZZE2E SCMEME ' + N;
const NOM_D = 'ZZE2E SCNEUF ' + N;
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const TEXTE_BOUTON = 'Créer la fiche et ajouter';
const cleSql = "TRIM(LEADING '0' FROM REGEXP_REPLACE(UPPER(int_CIP), '[^A-Z0-9]', ''))";
const pris = [];
const cipLibre = () => {
  for (let essai = 0; essai < 80; essai++) {
    const c = String(3000000 + Math.floor(Math.random() * 6000000));
    if (pris.indexOf(c) < 0 && q("SELECT COUNT(*) FROM t_famille WHERE " + cleSql + " = '" + c + "' OR int_CIP LIKE '" + c + "%'"
      + " OR int_EAN13 LIKE '%" + c + "%'") === '0'
      && q("SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '%" + c + "%'") === '0') { pris.push(c); return c; }
  }
  throw new Error('aucun CIP libre');
};
const CIP_ACTIF = cipLibre(), CIP_DESACT = cipLibre(), CIP_A = cipLibre(), CIP_B = cipLibre(), CIP_D = cipLibre(), CIP_E = cipLibre();
const NOM_E = 'ZZE2E SCANNUL ' + N;

const articles = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', int_CIP, str_DESCRIPTION, str_STATUT) ORDER BY str_DESCRIPTION SEPARATOR ' ; '), '')"
  + " FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E%" + N + "%'");
/* commande creee par CE test : identifiant lu dans l'ecran, jamais toutes les commandes du compte (base partagee) */
const commandes = new Set();
const commandesDuTest = () => (commandes.size ? Array.from(commandes).map((x) => "'" + x.replace(/'/g, '') + "'").join(',') : "'-'");
const lignes = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', f.str_DESCRIPTION, d.int_NUMBER) ORDER BY f.str_DESCRIPTION SEPARATOR ' ; '), '') FROM t_order_detail d"
  + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_ORDER_ID IN (" + commandesDuTest() + ")");

function nettoyer() {
  const cdes = commandesDuTest();
  exec('DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (' + cdes + '); DELETE FROM t_order WHERE lg_ORDER_ID IN (' + cdes + ');');
  const ids = q("SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E%" + N + "%'").split(',').filter(Boolean);
  if (!ids.length) { return; }
  const liste = ids.map((x) => "'" + x + "'").join(',');
  const base = q('SELECT DATABASE()');
  const tables = q("SELECT GROUP_CONCAT(TABLE_NAME) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '" + base + "' AND COLUMN_NAME = 'lg_FAMILLE_ID' AND TABLE_NAME <> 't_famille'"
    + " AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '" + base + "' AND TABLE_TYPE = 'BASE TABLE')").split(',');
  let sql = 'SET FOREIGN_KEY_CHECKS = 0;';
  tables.forEach((t) => { sql += ' DELETE FROM `' + t + '` WHERE lg_FAMILLE_ID IN (' + liste + ');'; });
  sql += " DELETE FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND (str_TYPE_LOG IN (" + liste + ") OR str_DESCRIPTION LIKE '%ZZE2E%" + N + "%');";
  sql += ' DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (' + liste + '); SET FOREIGN_KEY_CHECKS = 1;';
  exec(sql);
}

function preparer() {
  const modele = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' ORDER BY lg_FAMILLE_ID LIMIT 1");
  const copie = (id, cip, nom, statut) => 'DROP TEMPORARY TABLE IF EXISTS zz_copie; CREATE TEMPORARY TABLE zz_copie AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = \'' + modele + '\';'
    + " UPDATE zz_copie SET lg_FAMILLE_ID = '" + id + "', int_CIP = '" + cip + "', str_NAME = '" + nom + "', str_DESCRIPTION = '" + nom + "', str_STATUT = '" + statut + "',"
    + " int_EAN13 = NULL, str_PSCODE = NULL, lg_FAMILLE_PARENT_ID = '" + id + "'; INSERT INTO t_famille SELECT * FROM zz_copie;";
  exec(copie('ZZE2E-SA-' + N, CIP_ACTIF, NOM_ACTIF, 'enable') + copie('ZZE2E-SD-' + N, CIP_DESACT, NOM_DESACT, 'disable'));
}

(async () => {
  const sess = await A.connecter();
  const { p } = sess;
  let envoisEnregistrer = 0;
  p.on('request', (r) => { if (/fichearticle\/enregistrer/.test(r.url())) envoisEnregistrer++; });
  if (process.env.DETAIL) { p.on('response', async (r) => { if (/scan-etiquette/.test(r.url())) { console.log('SCAN -> ' + (await r.text()).slice(0, 300)); } }); }
  const qrPlus = (o) => 'EP1|' + Object.entries(o).map(([k, v]) => k + ':' + v).join('|');
  const etatScan = () => p.evaluate(() => Ext.getCmp('scanEtat').getEl().dom.textContent);
  const formulaire = () => p.evaluate(() => {
    const f = Ext.getCmp('scanCreation'), b = Ext.getCmp('scanCreer'), z = Ext.getCmp('scanCreationEtat');
    return { visible: f.isVisible(), cip: Ext.getCmp('scanCip').getValue(), nom: Ext.getCmp('scanNom').getValue(), bouton: b.getText(),
      liste: z.getEl() ? z.getEl().dom.innerText.replace(/\s+/g, ' ').trim() : '', surgie: Ext.Msg.isVisible(),
      fenetres: Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && !w.isXType('messagebox')).length };
  });
  /* une douchette tape le contenu puis Entree, dans le champ « Article » */
  const scanner = async (texte) => {
    /* le champ prend le focus avant la frappe ; texte relu et retape une fois s'il a ete melange */
    for (let essai = 0; essai < 2; essai++) {
      await p.click('#str_NAME-inputEl'); await p.waitForTimeout(500);
      await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.waitForTimeout(300);
      await p.keyboard.type(texte, { delay: 2 });
      if (await p.evaluate(() => Ext.getCmp('str_NAME').getRawValue()) === texte) { break; }
    }
    if (process.env.DETAIL) { console.log('BRUT « ' + await p.evaluate(() => Ext.getCmp('str_NAME').getRawValue()) + ' » focus ' + await p.evaluate(() => document.activeElement && document.activeElement.id)); }
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => Ext.getCmp('scanCreation').isVisible(), null, { timeout: 20000 }).catch(() => {});
    await p.waitForFunction(() => Ext.getCmp('scanFamille').getValue() && Ext.getCmp('scanEmplacement').getValue() && Ext.getCmp('scanTva').getValue(), null, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(1800); // recherche des semblables pendant la saisie
  };
  const ouvert = () => p.evaluate(() => Ext.getCmp('scanCreation').isVisible());
  const taperPaf = async (v) => { if (!(await ouvert())) { return; } await p.click('#scanPaf-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.keyboard.type(v); await p.waitForTimeout(300); };
  const nbCip = (cip) => q("SELECT COUNT(*) FROM t_famille WHERE int_CIP = '" + cip + "' AND str_DESCRIPTION LIKE 'ZZE2E%" + N + "%' AND lg_FAMILLE_ID NOT LIKE 'ZZE2E-%'");
  const question = async (et, cip) => {
    const avant = envoisEnregistrer;
    if (await ouvert()) { await p.click('#scanCreer'); }
    await p.waitForTimeout(1500);
    const f = await formulaire();
    ok(et + ' « ' + TEXTE_BOUTON + ' » → « Créer quand même ? » : aucun envoi, pas de fenêtre surgissante, rien de créé',
      f.bouton === 'Créer quand même ?' && envoisEnregistrer === avant && !f.surgie && f.fenetres === 0 && nbCip(cip) === '0', JSON.stringify(f));
  };
  const annuler = async () => { if (await ouvert()) { await p.click('#scanAnnuler'); } await p.waitForTimeout(600); };
  const noterCommande = async () => {
    const id = await p.evaluate(() => Ext.ComponentQuery.query('ordermanagerlist')[0].getNameintern());
    if (id && id !== '0') { commandes.add(String(id)); }
  };
  try {
    ok('Préparation : aucun article du jeu d\'essai', articles() === '', articles());
    preparer();
    const fichesAvant = q("SELECT COUNT(*) FROM t_famille");
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('ordermanagerlist', 'Ajouter les articles a une commande', '0', 'is_Process'));
    await p.waitForFunction(() => Ext.getCmp('str_NAME') && Ext.getCmp('str_NAME').rendered && Ext.getCmp('scanMode') && Ext.getCmp('lgGROSSISTEID'), null, { timeout: 30000 });
    await p.waitForTimeout(1000);
    /* grossiste de la commande : liste ouverte au clic, premier grossiste choisi */
    await p.locator('#lgGROSSISTEID .x-form-trigger').first().click();
    await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 });
    await p.waitForFunction(() => !!Ext.getCmp('lgGROSSISTEID').getValue(), null, { timeout: 15000 });

    /* a. nom semblable a une fiche active */
    await scanner(qrPlus({ CIP: CIP_A, NOM: 'ZZE2E SCACT ' + N + ' 250 MG GEL', PRIX: 1500, LOT: 'ZZE2EA', PER: '31/12/2028' }));
    let f = await formulaire();
    ok('a. Étiquette au CIP inconnu : formulaire « Produit inconnu » pré-rempli, aucune fenêtre', f.visible && f.cip === CIP_A && f.fenetres === 0, JSON.stringify(f));
    ok('a. Liste sous le formulaire : fiche active citée (CIP, nom), « nom semblable », aucun désactivé',
      /actif ressemble/.test(f.liste) && f.liste.indexOf(CIP_ACTIF + ' ' + NOM_ACTIF) >= 0 && /nom semblable/.test(f.liste) && !/désactivé/.test(f.liste), f.liste);
    await taperPaf('1000');
    await question('a.', CIP_A);
    await taperPaf('1100');
    f = await formulaire();
    ok('a. Prix d\'achat modifié : le bouton revient à « ' + TEXTE_BOUTON + ' »', f.bouton === TEXTE_BOUTON, JSON.stringify(f));
    await question('a. (question reposée)', CIP_A);
    await annuler();
    ok('a. « Annuler » : formulaire fermé, rien de créé', !(await formulaire()).visible && nbCip(CIP_A) === '0');

    /* b. nom semblable a une fiche desactivee */
    await scanner(qrPlus({ CIP: CIP_B, NOM: 'ZZE2E SCDES ' + N + ' 100 MG SIROP', PRIX: 1500, LOT: 'ZZE2EB', PER: '31/12/2028' }));
    f = await formulaire();
    ok('b. Nom semblable à une fiche désactivée : « Ce produit existe probablement, mais désactivé », fiche citée, « désactivé, nom semblable »',
      /existe probablement, mais désactivé/.test(f.liste) && f.liste.indexOf(CIP_DESACT + ' ' + NOM_DESACT) >= 0 && /désactivé, nom semblable/.test(f.liste), f.liste);
    ok('b. Le bouton garde son texte d\'origine au nouveau scan', f.bouton === TEXTE_BOUTON, f.bouton);
    await taperPaf('1000');
    await question('b.', CIP_B);
    await annuler();
    ok('b. « Annuler » : rien de créé', nbCip(CIP_B) === '0');

    /* c. meme CIP qu'une fiche desactivee, autre nom : creation au second clic */
    await scanner(qrPlus({ CIP: CIP_DESACT, NOM: NOM_C, PRIX: 1500, LOT: 'ZZE2EC', PER: '31/12/2028' }));
    f = await formulaire();
    ok('c. Même CIP qu\'une fiche désactivée : formulaire ouvert, « désactivé, même CIP », fiche citée',
      f.visible && /existe probablement, mais désactivé/.test(f.liste) && /désactivé, même CIP/.test(f.liste) && f.liste.indexOf(CIP_DESACT + ' ' + NOM_DESACT) >= 0, JSON.stringify(f) + ' / ' + await etatScan());
    await taperPaf('1000');
    await question('c.', CIP_DESACT);
    const avantC = envoisEnregistrer;
    if (await ouvert()) { await p.click('#scanCreer'); }
    await p.waitForFunction(() => /✓ 1 ×/.test(Ext.getCmp('scanEtat').getEl().dom.textContent), null, { timeout: 20000 }).catch(() => {});
    await noterCommande();
    const fc = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', int_CIP, str_DESCRIPTION, str_STATUT, int_PAF, int_PRICE)), '') FROM t_famille WHERE str_DESCRIPTION = '" + NOM_C + "'");
    ok('c. Second clic : un seul envoi, fiche créée (même CIP, nom, actif, PAF 1000, prix 1500), ligne ajoutée, formulaire fermé',
      fc === [CIP_DESACT, NOM_C, 'enable', '1000', '1500'].join('|') && envoisEnregistrer === avantC + 1 && !(await formulaire()).visible && lignes().indexOf(NOM_C + '|1') >= 0,
      fc + ' / ' + lignes() + ' / ' + await etatScan());

    /* d. aucun semblable : un seul clic */
    await scanner(qrPlus({ CIP: CIP_D, NOM: NOM_D, PRIX: 1500, LOT: 'ZZE2ED', PER: '31/12/2028' }));
    f = await formulaire();
    ok('d. Aucun semblable : aucune liste, bouton « ' + TEXTE_BOUTON + ' »', f.visible && f.liste === '' && f.bouton === TEXTE_BOUTON, JSON.stringify(f));
    await taperPaf('1000');
    const avantD = envoisEnregistrer;
    if (await ouvert()) { await p.click('#scanCreer'); }
    await p.waitForFunction(() => /✓ 1 ×/.test(Ext.getCmp('scanEtat').getEl().dom.textContent) && !Ext.getCmp('scanCreation').isVisible(), null, { timeout: 20000 }).catch(() => {});
    await noterCommande();
    const fd = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', int_CIP, str_DESCRIPTION, str_STATUT, int_PAF, int_PRICE)), '') FROM t_famille WHERE str_DESCRIPTION = '" + NOM_D + "'");
    ok('d. Un seul clic : un envoi, fiche créée, ligne ajoutée', fd === [CIP_D, NOM_D, 'enable', '1000', '1500'].join('|') && envoisEnregistrer === avantD + 1 && lignes().indexOf(NOM_D + '|1') >= 0,
      fd + ' / ' + lignes() + ' / ' + await etatScan());

    /* e. « Annuler » pendant que la recherche des semblables est en cours (reponse du serveur retardee) : rien ne
       doit partir apres l'annulation */
    await p.route('**/fichearticle/semblables**', async (route) => { await new Promise((r) => setTimeout(r, 9000)); await route.continue().catch(() => {}); });
    const avantE = envoisEnregistrer;
    const texteE = qrPlus({ CIP: CIP_E, NOM: NOM_E, PRIX: 1500, LOT: 'ZZE2EE', PER: '31/12/2028' });
    for (let essai = 0; essai < 2; essai++) {
      await p.click('#str_NAME-inputEl'); await p.waitForTimeout(500);
      await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.waitForTimeout(300);
      await p.keyboard.type(texteE, { delay: 2 });
      if (await p.evaluate(() => Ext.getCmp('str_NAME').getRawValue()) === texteE) { break; }
    }
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => Ext.getCmp('scanCreation').isVisible() && Ext.getCmp('scanFamille').getValue() && Ext.getCmp('scanEmplacement').getValue() && Ext.getCmp('scanTva').getValue(), null, { timeout: 8000 }).catch(() => {});
    await taperPaf('1000');
    if (await ouvert()) { await p.click('#scanCreer'); }
    await p.waitForTimeout(300);
    await annuler();
    await p.waitForTimeout(11000);
    await p.unroute('**/fichearticle/semblables**');
    ok('e. Clic puis « Annuler » pendant la recherche des semblables : formulaire fermé, aucun envoi, aucune fiche créée',
      !(await formulaire()).visible && envoisEnregistrer === avantE && q("SELECT COUNT(*) FROM t_famille WHERE str_DESCRIPTION = '" + NOM_E + "'") === '0',
      'envois ' + (envoisEnregistrer - avantE) + ', fiches ' + q("SELECT COUNT(*) FROM t_famille WHERE str_DESCRIPTION = '" + NOM_E + "'"));
    await noterCommande();

    /* bilan avant / apres */
    const attendu = [CIP_DESACT + '|' + NOM_DESACT + '|disable', CIP_ACTIF + '|' + NOM_ACTIF + '|enable', CIP_DESACT + '|' + NOM_C + '|enable', CIP_D + '|' + NOM_D + '|enable']
      .sort((x, y) => (x.split('|')[1] < y.split('|')[1] ? -1 : 1)).join(' ; ');
    ok('Bilan : exactement deux fiches créées (' + (Number(q('SELECT COUNT(*) FROM t_famille')) - Number(fichesAvant)) + '), celles de c et d ; fiches d\'essai inchangées',
      articles() === attendu && Number(q('SELECT COUNT(*) FROM t_famille')) - Number(fichesAvant) === 2, articles() + ' // attendu ' + attendu);
    ok('Bilan : une commande, deux lignes (c et d, quantité 1)', commandes.size === 1 && q("SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (" + commandesDuTest() + ")") === '1'
      && lignes() === [NOM_C + '|1', NOM_D + '|1'].sort().join(' ; '), lignes());
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    await noterCommande().catch(() => {}); // commande de l'ecran, meme si le parcours s'est arrete avant
    await sess.b.close().catch(() => {});
    nettoyer();
    ok('Jeu d\'essai retiré (fiches et commande du test)', articles() === '' && q('SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID IN (' + commandesDuTest() + ')') === '0', articles() + ' ' + commandesDuTest());
    process.exit(A.bilan() ? 1 : 0);
  }
})();
