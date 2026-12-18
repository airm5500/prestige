/* PLAN DU 17/12, POINT 5 : LISTE DES ARTICLES INVENDUS, « DÉSACTIVER » ET « ANNULER UNE DÉSACTIVATION ».
 *
 * Vrai chemin : menu > Articles invendus, recherche par le nom, bouton « Désactiver » (confirmation dans le bouton),
 * bouton « Annuler une désactivation » (liste des desactivations sous le bouton, confirmation dans la ligne).
 * Jeu d'essai : 6 fiches clonees, marquees ZZE2EINV<suffixe>, chacune avec deux liens grossiste :
 *   A stock 0  -> desactivee (lot 1)          B stock 0 -> desactivee (lot 1)
 *   C stock 7  -> gardee (avec stock) ; mise a 0 ensuite -> desactivee (lot 2)
 *   D stock -2 -> gardee (stock negatif)      E stock 0 -> desactivee (lot 1), puis reactivee a la main entre-temps
 *   F deja desactivee avant -> hors recherche, n'entre dans aucun lot, ne bouge jamais
 * Regles verifiees :
 *   - garde du nombre : un nombre different de celui annonce ne desactive rien ;
 *   - lot 1 = exactement A, B, E ; « Désactiver 3 produits ? (2 avec stock gardés) » ; C et D gardes ;
 *   - chaque produit desactive : fiche, liens grossiste et lignes de stock « disable », une trace au journal ;
 *   - aucun mouvement de stock, quantites inchangees ;
 *   - annuler le lot 1 (le plus ancien, alors qu'un lot 2 existe) reactive A et B, pas E (deja reactive), pas C (lot 2) ;
 *     un lot annule ne s'annule plus ; annuler le lot 2 rend C ;
 *   - rapprochement : grille = base ; liste des desactivations (nombres, auteur) = base ;
 *   - droit : un profil Vendeur ne voit pas les boutons et le serveur repond 403 ;
 *   - bilan : a la fin, statuts identiques au depart, exactement 2 lots, 3 + 1 lignes de lot, 4 + 3 traces au journal ;
 *   - ergonomie de l'ecran complet a 1280x600, 1366x768, 1920x1080 (boutons visibles et non recouverts, y compris le
 *     bouton arme, derniere ligne, page suivante et precedente).
 * Limite : la base d'essai n'a qu'un emplacement ; le cas « stock nul ici, stock ailleurs » est couvert par le test de
 * coherence (le stock compte est la somme de tous les emplacements).
 * Lancement seul : node src/test/e2e/plan1712/test-desactivation-invendus-1712.js
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { connexion } = vues;

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const DB = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-e', s], { encoding: 'utf8' });

const SUF = String(Date.now()).slice(-6);
const MARQUE = 'ZZE2EINV' + SUF;
const NOMS = ['A', 'B', 'C', 'D', 'E', 'F'];
const STOCKS = [0, 0, 7, -2, 0, 0];
const ID = NOMS.map((n) => 'ZZE2EINV' + SUF + n);
const LISTE = ID.map((x) => `'${x}'`).join(',');
const debut = q('SELECT NOW()');
const MOI = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const ROLE_MOI = q(`SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${MOI}' LIMIT 1`);
const VENDEUR = q("SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = 'Vendeur' AND str_STATUT = 'enable' LIMIT 1");
/* modele : une fiche active ordinaire avec une seule ligne de stock (emplacement 1) et au moins un lien grossiste */
const MODELE = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID) >= 1 ORDER BY f.lg_FAMILLE_ID LIMIT 1");

function statuts() {
  return q(`SELECT GROUP_CONCAT(CONCAT_WS(':', f.lg_FAMILLE_ID, f.str_STATUT, (SELECT GROUP_CONCAT(s.str_STATUT, '/', s.int_NUMBER_AVAILABLE) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID),`
    + ` (SELECT GROUP_CONCAT(g.str_STATUT ORDER BY g.lg_FAMILLE_GROSSISTE_ID) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID)) ORDER BY f.lg_FAMILLE_ID SEPARATOR ';') FROM t_famille f WHERE f.lg_FAMILLE_ID IN (${LISTE})`);
}
const statut = (i) => q(`SELECT str_STATUT FROM t_famille WHERE lg_FAMILLE_ID = '${ID[i]}'`);
const liens = (i) => q(`SELECT CONCAT((SELECT GROUP_CONCAT(DISTINCT str_STATUT) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = '${ID[i]}'), '|', (SELECT GROUP_CONCAT(DISTINCT str_STATUT) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${ID[i]}'))`);
const lots = () => q(`SELECT id FROM t_desactivation_invendus_lot WHERE id IN (SELECT lot_id FROM t_desactivation_invendus_produit WHERE famille_id IN (${LISTE})) ORDER BY dt_created`).split('\n').filter(Boolean);
const mvts = () => q(`SELECT (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${LISTE}))`);

function retirer() {
  const ids = lots().map((x) => `'${x}'`).join(',') || "''";
  exec(`DELETE FROM t_desactivation_invendus_produit WHERE lot_id IN (${ids}); DELETE FROM t_desactivation_invendus_lot WHERE id IN (${ids});`
    + `DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE entity_ref IN (${LISTE}));`
    + `DELETE FROM notification WHERE entity_ref IN (${LISTE});`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${MARQUE}%';`
    + `DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${LISTE}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE});`
    + `DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${LISTE});`);
  if (ROLE_MOI) { exec(`UPDATE t_role_user SET lg_ROLE_ID = '${ROLE_MOI}' WHERE lg_USER_ID = '${MOI}'`); }
}
function creer() {
  exec(`DROP TEMPORARY TABLE IF EXISTS e2e_inv_f; CREATE TEMPORARY TABLE e2e_inv_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `DROP TEMPORARY TABLE IF EXISTS e2e_inv_s; CREATE TEMPORARY TABLE e2e_inv_s AS SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${MODELE}';`
    + `DROP TEMPORARY TABLE IF EXISTS e2e_inv_g; CREATE TEMPORARY TABLE e2e_inv_g AS SELECT * FROM t_famille_grossiste WHERE lg_FAMILLE_ID = '${MODELE}' LIMIT 1;`
    + NOMS.map((n, i) => `UPDATE e2e_inv_f SET lg_FAMILLE_ID = '${ID[i]}', int_CIP = '${'9' + SUF + i}', str_NAME = '${MARQUE} ${n}', str_DESCRIPTION = '${MARQUE} ${n}',`
      + ` str_STATUT = '${n === 'F' ? 'disable' : 'enable'}', dt_CREATED = NOW() - INTERVAL 2 YEAR, dt_UPDATED = NOW() - INTERVAL 2 YEAR;`
      + `INSERT INTO t_famille SELECT * FROM e2e_inv_f;`
      + `UPDATE e2e_inv_s SET lg_FAMILLE_STOCK_ID = '${ID[i]}S', lg_FAMILLE_ID = '${ID[i]}', int_NUMBER_AVAILABLE = ${STOCKS[i]}, int_NUMBER = ${STOCKS[i]},`
      + ` str_STATUT = '${n === 'F' ? 'disable' : 'enable'}';`
      + `INSERT INTO t_famille_stock SELECT * FROM e2e_inv_s;`
      + [1, 2].map((k) => `UPDATE e2e_inv_g SET lg_FAMILLE_GROSSISTE_ID = '${ID[i]}G${k}', lg_FAMILLE_ID = '${ID[i]}', str_CODE_ARTICLE = '${'Z' + SUF + i + k}',`
        + ` str_STATUT = '${n === 'F' ? 'disable' : 'enable'}'; INSERT INTO t_famille_grossiste SELECT * FROM e2e_inv_g;`).join('')).join(''));
}

(async () => {
  let b;
  try {
    if (!MODELE || !ROLE_MOI || !VENDEUR) { throw new Error('jeu d\'essai impossible : modele ' + MODELE + ', profil ' + ROLE_MOI + ', vendeur ' + VENDEUR); }
    creer();
    const depart = statuts();
    const mvtDepart = mvts();
    const journal0 = q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${MARQUE}%'`);
    ok('Jeu d\'essai : 6 fiches, 12 liens grossiste, F déjà désactivée', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${LISTE})`) === '6'
      && q(`SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${LISTE})`) === '12' && statut(5) === 'disable', depart);

    b = await chromium.launch({ headless: true });
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const ouvrir = async (page) => {
      const lib = await page.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'stockmort', true); return n ? [n.parentNode.get('text'), n.get('text')] : null; });
      if (lib) { await vues.ouvrirMenu(page, lib[0], lib[1]); } else { await page.evaluate(() => testextjs.app.getController('App').onRedirectTo('stockmort', {})); }
      await page.waitForFunction(() => { const g = Ext.ComponentQuery.query('stockmort #grilleInvendus')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 120000 });
      await page.waitForTimeout(1200);
      return !!lib;
    };
    const parMenu = await ouvrir(p);
    ok('Écran ouvert par le menu « Articles invendus »', parMenu);
    await p.waitForFunction(() => Ext.ComponentQuery.query('stockmort #btnDesactiverInvendus')[0].isVisible(true), null, { timeout: 30000 });
    ok('Administrateur : les deux boutons sont affichés', await p.evaluate(() => ['#btnDesactiverInvendus', '#btnAnnulerDesactivation'].every((s) => Ext.ComponentQuery.query('stockmort ' + s)[0].isVisible(true))));

    const chercher = async () => {
      await vues.cliquer(p, 'stockmort #query');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(MARQUE, { delay: 15 });
      const lecture = p.waitForResponse((x) => /\/api\/v1\/datareporting\/articleInvendus\?/.test(x.url()), { timeout: 120000 });
      await p.keyboard.press('Enter');
      await lecture;
      await p.waitForFunction(() => !Ext.ComponentQuery.query('stockmort #grilleInvendus')[0].getStore().isLoading(), null, { timeout: 60000 });
      await p.waitForTimeout(600);
      return p.evaluate(() => Ext.ComponentQuery.query('stockmort #grilleInvendus')[0].getStore().getRange().map((r) => r.get('libelle') + '=' + r.get('stock')).sort().join(','));
    };
    let grille = await chercher();
    ok('Recherche : A, B, C, D, E (F désactivée absente) ; stocks affichés = base', grille === [0, 1, 2, 3, 4].map((i) => MARQUE + ' ' + NOMS[i] + '=' + STOCKS[i]).join(','), grille);

    /* garde : un nombre different de celui annonce ne desactive rien */
    const garde = await p.evaluate(async () => { const c = testextjs.app.getController('ArticleInvendusCtr'); const f = c.filtresDesactivation(); f.attendu = 2;
      const r = await fetch('../api/v1/invendus-desactivation/desactiver?' + Ext.Object.toQueryString(f), { method: 'POST' }); return r.json(); });
    ok('Garde : nombre annoncé différent (2 au lieu de 3) -> rien n\'est désactivé', garde.success === false && garde.change === true && garde.aDesactiver === 3 && statuts() === depart && lots().length === 0, JSON.stringify(garde));

    /* lot 1 : premier clic = compte, le bouton s'arme ; second clic = desactivation */
    const btnD = 'stockmort #btnDesactiverInvendus';
    const apercu = p.waitForResponse((x) => /invendus-desactivation\/apercu/.test(x.url()), { timeout: 120000 });
    await vues.cliquer(p, btnD);
    await apercu;
    await p.waitForFunction(() => Ext.ComponentQuery.query('stockmort #btnDesactiverInvendus')[0].hasCls('prestige-confirmer-bouton'), null, { timeout: 10000 });
    const texteArme = await p.evaluate(() => Ext.ComponentQuery.query('stockmort #btnDesactiverInvendus')[0].getText());
    ok('Bouton armé : « Désactiver 3 produits ? (2 avec stock gardés) »', texteArme === 'Désactiver 3 produits ? (2 avec stock gardés)', texteArme);
    /* le bouton arme reste entierement visible et recoit le clic, meme a 1280 x 600 */
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(500);
    const arme1280 = await p.evaluate(() => { const b = Ext.ComponentQuery.query('stockmort #btnDesactiverInvendus')[0].getEl().dom, r = b.getBoundingClientRect();
      return r.width > 0 && r.right <= window.innerWidth && b.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); });
    ok('Bouton armé visible et non recouvert à 1280x600', arme1280);
    await p.waitForTimeout(450);
    const fait = p.waitForResponse((x) => /invendus-desactivation\/desactiver/.test(x.url()), { timeout: 120000 });
    await vues.cliquer(p, btnD);
    const rep1 = await (await fait).json();
    ok('Désactivation : 3 désactivés, 2 gardés avec stock', rep1.success && rep1.desactives === 3 && rep1.avecStock === 2, JSON.stringify(rep1));
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.waitForTimeout(1500);
    const toast1 = await p.evaluate(() => document.body.innerText.includes('3 produit(s) désactivé(s), 2 gardé(s) avec stock.'));
    ok('Message affiché : « 3 produit(s) désactivé(s), 2 gardé(s) avec stock. »', toast1);
    grille = await chercher();
    ok('Grille rechargée : restent C et D (avec stock)', grille === `${MARQUE} C=7,${MARQUE} D=-2`, grille);
    const l1 = lots();
    ok('Base : un lot, exactement A, B, E, avec CIP et nom', l1.length === 1 && q(`SELECT GROUP_CONCAT(famille_id ORDER BY famille_id) FROM t_desactivation_invendus_produit WHERE lot_id = '${l1[0]}'`) === [ID[0], ID[1], ID[4]].join(',')
      && q(`SELECT CONCAT_WS('|', nb_desactives, nb_avec_stock, user_id, filtres LIKE '%${MARQUE}%') FROM t_desactivation_invendus_lot WHERE id = '${l1[0]}'`) === `3|2|${MOI}|1`
      && q(`SELECT COUNT(*) FROM t_desactivation_invendus_produit WHERE lot_id = '${l1[0]}' AND nom LIKE '${MARQUE}%' AND cip LIKE '9${SUF}%'`) === '3');
    ok('A, B, E : fiche, liens grossiste et stock « disable » ; C, D, F inchangés', [0, 1, 4].every((i) => statut(i) === 'disable' && liens(i) === 'disable|disable')
      && [2, 3].every((i) => statut(i) === 'enable' && liens(i) === 'enable|enable') && statut(5) === 'disable', [0, 1, 2, 3, 4, 5].map((i) => statut(i) + '/' + liens(i)).join(' '));
    ok('Journal : une trace « Désactivation » par produit désactivé (3)', q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE 'D_sactivation%${MARQUE}%'`) === '3');
    /* Q4 bis : date-heure, utilisateur et poste, en base et a l'ecran */
    const traceBase = (i, type) => q(`SELECT CONCAT_WS('|', DATE_FORMAT(l.dt_CREATED, '%d/%m/%Y %H:%i'), TRIM(CONCAT_WS(' ', u.str_FIRST_NAME, u.str_LAST_NAME)), COALESCE(NULLIF(l.remote_host, ''), l.remote_addr))`
      + ` FROM t_event_log l LEFT JOIN t_user u ON u.lg_USER_ID = l.lg_USER_ID WHERE l.dt_CREATED >= '${debut}' AND l.str_DESCRIPTION LIKE '${type}%${MARQUE} ${NOMS[i]}%' ORDER BY l.dt_CREATED DESC LIMIT 1`).split('|').join(' · ');
    const posteLot = q(`SELECT IFNULL(poste, '') FROM t_desactivation_invendus_lot WHERE id = '${l1[0]}'`);
    ok('Q4 bis : le lot garde son poste ; chaque désactivation au journal a date-heure, utilisateur et poste', posteLot !== ''
      && [0, 1, 4].every((i) => traceBase(i, 'D_sactivation').split(' · ').length === 3 && traceBase(i, 'D_sactivation').split(' · ')[2] !== ''), posteLot + ' / ' + [0, 1, 4].map((i) => traceBase(i, 'D_sactivation')).join(' / '));
    ok('Aucun mouvement de stock, quantités inchangées', mvts() === mvtDepart && q(`SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE})`) === STOCKS.join(','));

    /* lot 2 : C passe a 0, nouvelle desactivation ; puis E est reactivee a la main entre-temps */
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 0, int_NUMBER = 0 WHERE lg_FAMILLE_ID = '${ID[2]}'`);
    grille = await chercher();
    const ap2 = p.waitForResponse((x) => /invendus-desactivation\/apercu/.test(x.url()), { timeout: 120000 });
    await vues.cliquer(p, btnD);
    await ap2;
    await p.waitForFunction(() => Ext.ComponentQuery.query('stockmort #btnDesactiverInvendus')[0].hasCls('prestige-confirmer-bouton'), null, { timeout: 10000 });
    const texte2 = await p.evaluate(() => Ext.ComponentQuery.query('stockmort #btnDesactiverInvendus')[0].getText());
    await p.waitForTimeout(450);
    const fait2 = p.waitForResponse((x) => /invendus-desactivation\/desactiver/.test(x.url()), { timeout: 120000 });
    await vues.cliquer(p, btnD);
    const rep2 = await (await fait2).json();
    ok('Second lot : « Désactiver 1 produit ? (1 avec stock gardé) », C seule', texte2 === 'Désactiver 1 produit ? (1 avec stock gardé)' && rep2.success && rep2.desactives === 1 && statut(2) === 'disable', texte2 + ' ' + JSON.stringify(rep2));
    /* « Produits désactivés » : lecteur de la date, de l'utilisateur et du poste ; E réactivée produit par produit */
    const lib = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'familledisablemanager', true); return n ? [n.parentNode.get('text'), n.get('text')] : null; });
    if (lib) { await vues.ouvrirMenu(p, lib[0], lib[1]); } else { await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('familledisablemanager', {})); }
    await p.waitForFunction(() => { const v = Ext.ComponentQuery.query('familledisablemanager')[0]; return v && v.isVisible(true); }, null, { timeout: 60000 });
    await p.waitForTimeout(1000);
    await vues.cliquer(p, 'familledisablemanager #query');
    await p.keyboard.type(MARQUE, { delay: 15 });
    const lpd = p.waitForResponse((x) => /produit\/produit-desactives/.test(x.url()), { timeout: 60000 });
    await p.keyboard.press('Enter');
    await lpd;
    await p.waitForTimeout(1000);
    const pd = await p.evaluate(() => { const g = Ext.ComponentQuery.query('familledisablemanager gridpanel')[0];
      return g.getStore().getRange().map((r) => r.get('strNAME') + '=' + r.get('desactivation')).sort(); });
    const pdBase = [0, 1, 2, 4, 5].map((i) => MARQUE + ' ' + NOMS[i] + '=' + (i === 5 ? '' : traceBase(i, 'D_sactivation'))).sort();
    ok('Produits désactivés : A, B, C, E, F ; « Désactivé le · par · poste » = journal, ligne par ligne (F : désactivée hors Prestige, vide)', JSON.stringify(pd) === JSON.stringify(pdBase), JSON.stringify(pd) + ' // ' + JSON.stringify(pdBase));
    await p.evaluate((nom) => { const g = Ext.ComponentQuery.query('familledisablemanager gridpanel')[0]; const i = g.getStore().findExact('strNAME', nom);
      const n = g.getView().getNode(i); n.querySelector('img[data-qtip="Activer le produit"], img.x-action-col-icon').setAttribute('data-e2e', 'activer-e'); }, MARQUE + ' E');
    const act = p.waitForResponse((x) => /enable-desactives/.test(x.url()), { timeout: 60000 });
    await p.click('[data-e2e=activer-e]');
    await act;
    await p.waitForTimeout(1200);
    ok('E réactivée produit par produit : fiche, liens et stock « enable » ; activation au journal avec date-heure, utilisateur et poste', statut(4) === 'enable' && liens(4) === 'enable|enable'
      && traceBase(4, 'Activation').split(' · ').length === 3 && traceBase(4, 'Activation').split(' · ')[2] !== '', statut(4) + ' ' + liens(4) + ' ' + traceBase(4, 'Activation'));
    await ouvrir(p);

    /* lot 3 : E (reactivee, stock 0) est desactivee de nouveau ; annuler le lot 1 ne doit pas defaire cette decision
       (contre-verification Codex du 18/12) */
    grille = await chercher();
    const ap3 = p.waitForResponse((x) => /invendus-desactivation\/apercu/.test(x.url()), { timeout: 120000 });
    await vues.cliquer(p, btnD);
    await ap3;
    await p.waitForFunction(() => Ext.ComponentQuery.query('stockmort #btnDesactiverInvendus')[0].hasCls('prestige-confirmer-bouton'), null, { timeout: 10000 });
    const texte3 = await p.evaluate(() => Ext.ComponentQuery.query('stockmort #btnDesactiverInvendus')[0].getText());
    await p.waitForTimeout(450);
    const fait3 = p.waitForResponse((x) => /invendus-desactivation\/desactiver/.test(x.url()), { timeout: 120000 });
    await vues.cliquer(p, btnD);
    const rep3 = await (await fait3).json();
    ok('Troisième lot : E seule de nouveau désactivée', /^Désactiver 1 produit \?/.test(texte3) && rep3.success && rep3.desactives === 1 && statut(4) === 'disable', texte3 + ' ' + JSON.stringify(rep3));

    /* annulation du lot 1 (le plus ancien) par la liste sous le bouton */
    const l2 = lots();
    const ouvrirListe = async () => {
      const lu = p.waitForResponse((x) => /invendus-desactivation\/lots(\?|$)/.test(x.url()), { timeout: 60000 });
      await vues.cliquer(p, 'stockmort #btnAnnulerDesactivation');
      await lu;
      await p.waitForFunction(() => Ext.ComponentQuery.query('menu#invendusLots').some((m) => m.isVisible()), null, { timeout: 10000 });
      return p.evaluate((ids) => { const m = Ext.ComponentQuery.query('menu#invendusLots').filter((x) => x.isVisible())[0];
        return m.query('menuitem').filter((i) => ids.includes(i.lot.id)).map((i) => ({ id: i.lot.id, texte: i.text, inactif: i.disabled, desactives: i.lot.desactives, encore: i.lot.encoreDesactives, par: i.lot.par, poste: i.lot.poste || '' })); }, l2);
    };
    let liste = await ouvrirListe();
    const nomMoi = q(`SELECT CONCAT_WS(' ', str_FIRST_NAME, str_LAST_NAME) FROM t_user WHERE lg_USER_ID = '${MOI}'`);
    ok('Liste des désactivations : lot 3, lot 2 puis lot 1, nombres et auteur = base', liste.length === 3 && liste[0].id === l2[2] && liste[1].id === l2[1] && liste[2].id === l2[0]
      && liste[2].desactives === 3 && liste[2].encore === 2 && liste[1].desactives === 1 && liste[1].encore === 1 && liste[0].desactives === 1 && liste[0].encore === 1
      && liste.every((x) => x.par === nomMoi && !x.inactif) && /2 encore désactivé\(s\)/.test(liste[2].texte) && liste.every((x) => x.poste !== '' && x.texte.includes(x.poste)), JSON.stringify(liste));
    const ligne = async (id) => p.evaluate((i) => { const m = Ext.ComponentQuery.query('menu#invendusLots').filter((x) => x.isVisible())[0];
      const it = m.query('menuitem').filter((x) => x.lot.id === i)[0]; it.getEl().dom.id = it.getEl().dom.id || 'e2e-lot'; return '#' + it.getEl().dom.id; }, id);
    let sel = await ligne(l2[0]);
    await p.click(sel);
    await p.waitForTimeout(300);
    const arme = await p.evaluate((s) => document.querySelector(s).innerText, sel);
    ok('Ligne armée : « Confirmer : réactiver 2 produits ? » (E reprise par le lot 3 ne compte plus)', /Confirmer : réactiver 2 produits \?/.test(arme), arme);
    await p.waitForTimeout(450);
    const ann = p.waitForResponse((x) => /\/annuler$/.test(x.url()), { timeout: 120000 });
    await p.click(sel);
    const repA = await (await ann).json();
    ok('Annulation du lot 1 : A et B réactivés, E gardée (désactivée depuis par le lot 3)', repA.success && repA.reactives === 2 && repA.ignores === 1
      && repA.msg === '2 produit(s) réactivé(s), 1 déjà réactivé(s), supprimé(s) ou désactivé(s) depuis par une désactivation plus récente.', JSON.stringify(repA));
    ok('A et B réactivés (fiche, liens, stock) ; C (lot 2) et E (lot 3) restent désactivées ; F inchangée', [0, 1].every((i) => statut(i) === 'enable' && liens(i) === 'enable|enable')
      && statut(2) === 'disable' && statut(4) === 'disable' && liens(4) === 'disable|disable' && statut(5) === 'disable');
    ok('Base : lot 1 annulé (date, auteur, poste, 2 réactivés)', q(`SELECT CONCAT_WS('|', dt_annule IS NOT NULL, annule_par, IFNULL(annule_poste, '') <> '', nb_reactives) FROM t_desactivation_invendus_lot WHERE id = '${l2[0]}'`) === `1|${MOI}|1|2`);
    await p.waitForTimeout(1200);
    liste = await ouvrirListe();
    ok('Lot 1 grisé, « annulée le … » ; une seconde annulation est refusée par le serveur', liste[2].inactif && /annulée le/.test(liste[2].texte)
      && (await p.evaluate(async (i) => (await (await fetch('../api/v1/invendus-desactivation/lots/' + i + '/annuler', { method: 'POST' })).json()).msg, l2[0])) === 'Cette désactivation a déjà été annulée.');
    sel = await ligne(l2[1]);
    await p.click(sel);
    await p.waitForTimeout(450);
    const ann2 = p.waitForResponse((x) => /\/annuler$/.test(x.url()), { timeout: 120000 });
    await p.click(sel);
    const repB = await (await ann2).json();
    ok('Annulation du lot 2 : C réactivée', repB.success && repB.reactives === 1 && statut(2) === 'enable');
    await p.waitForTimeout(1200);
    await ouvrirListe();
    sel = await ligne(l2[2]);
    await p.click(sel);
    await p.waitForTimeout(450);
    const ann3 = p.waitForResponse((x) => /\/annuler$/.test(x.url()), { timeout: 120000 });
    await p.click(sel);
    const repC = await (await ann3).json();
    ok('Annulation du lot 3 : E réactivée', repC.success && repC.reactives === 1 && statut(4) === 'enable' && liens(4) === 'enable|enable', JSON.stringify(repC));
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 7, int_NUMBER = 7 WHERE lg_FAMILLE_ID = '${ID[2]}'`);

    /* bilan avant / apres */
    ok('Bilan : statuts (fiches, stocks, liens) identiques au départ', statuts() === depart, statuts() + ' // ' + depart);
    ok('Bilan : exactement 3 lots, 3 + 1 + 1 lignes de lot, aucun mouvement de stock', lots().length === 3
      && q(`SELECT COUNT(*) FROM t_desactivation_invendus_produit WHERE famille_id IN (${LISTE})`) === '5' && mvts() === mvtDepart);
    ok('Bilan : journal = 5 désactivations + 5 activations (A, B, C, E par les lots, E à l\'écran)', q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE 'D_sactivation%${MARQUE}%'`) === '5'
      && q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE 'Activation%${MARQUE}%'`) === '5'
      && String(Number(journal0) + 10) === q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${MARQUE}%'`));

    /* ergonomie de l'ecran complet (liste generale, sans filtre de nom) */
    await vues.cliquer(p, 'stockmort #query');
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    const lect = p.waitForResponse((x) => /\/api\/v1\/datareporting\/articleInvendus\?/.test(x.url()), { timeout: 240000 });
    await p.keyboard.press('Enter');
    await lect;
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      const e = await p.evaluate(() => { const v = Ext.ComponentQuery.query('stockmort')[0];
        const boutons = ['#rechercher', '#imprimer', '#btnExportCsv', '#btnCreateInventaire', '#btnDesactiverInvendus', '#btnAnnulerDesactivation'].map((s) => { const b = v.down(s); const r = b.getEl().dom.getBoundingClientRect();
          const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return s + ':' + (r.width > 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight && b.getEl().dom.contains(x)); });
        const g = v.down('#grilleInvendus'), vue = g.getView(), el = vue.getEl().dom; el.scrollTop = el.scrollHeight; const n = vue.getNodes(); const cadre = el.getBoundingClientRect();
        const der = n.length ? n[n.length - 1].getBoundingClientRect() : null;
        const pt = g.down('pagingtoolbar'), suiv = pt.down('#next').getEl().dom.getBoundingClientRect();
        return { boutons, derniere: !n.length || (der.bottom <= cadre.bottom + 1 && der.bottom <= window.innerHeight), suivant: suiv.bottom <= window.innerHeight && suiv.right <= window.innerWidth }; });
      ok(`Ergonomie ${w}x${h} : boutons visibles et non recouverts, dernière ligne atteinte, pagination visible`, e.boutons.every((x) => /:true$/.test(x)) && e.derniere && e.suivant, JSON.stringify(e));
    }
    const pages = await p.evaluate(async () => { const g = Ext.ComponentQuery.query('stockmort #grilleInvendus')[0], s = g.getStore();
      const tot = Math.ceil(s.getTotalCount() / s.pageSize); if (tot < 2) { return 'une page'; }
      const pt = g.down('pagingtoolbar'); pt.down('#next').btnEl.dom.click(); await new Promise((r) => setTimeout(r, 200));
      while (s.isLoading()) { await new Promise((r) => setTimeout(r, 200)); } const p2 = s.currentPage;
      pt.down('#prev').btnEl.dom.click(); await new Promise((r) => setTimeout(r, 200)); while (s.isLoading()) { await new Promise((r) => setTimeout(r, 200)); }
      return p2 + '>' + s.currentPage; });
    ok('Page suivante puis précédente', pages === '2>1' || pages === 'une page', pages);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
    await ctx.close();

    /* droit : profil Vendeur, boutons absents et serveur fermé */
    exec(`UPDATE t_role_user SET lg_ROLE_ID = '${VENDEUR}' WHERE lg_USER_ID = '${MOI}'`);
    const ctx2 = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p2 = await ctx2.newPage();
    await connexion(p2, ENV_E2E.LOGIN, 'e2etest');
    await p2.evaluate(() => testextjs.app.getController('App').onRedirectTo('stockmort', {}));
    await p2.waitForFunction(() => { const g = Ext.ComponentQuery.query('stockmort #grilleInvendus')[0]; return g && !g.getStore().isLoading(); }, null, { timeout: 120000 });
    await p2.waitForTimeout(2500);
    const vendeur = await p2.evaluate(async () => ({ caches: ['#btnDesactiverInvendus', '#btnAnnulerDesactivation'].every((s) => !Ext.ComponentQuery.query('stockmort ' + s)[0].isVisible(true)),
      lots: (await fetch('../api/v1/invendus-desactivation/lots')).status,
      desactiver: (await fetch('../api/v1/invendus-desactivation/desactiver?dtStart=2020-01-01&dtEnd=2020-01-02&attendu=1', { method: 'POST' })).status }));
    ok('Profil Vendeur : boutons absents, serveur 403 (liste et désactivation)', vendeur.caches && vendeur.lots === 403 && vendeur.desactiver === 403, JSON.stringify(vendeur));
    await ctx2.close();
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    retirer();
    ok('Jeu d\'essai retiré, profil remis', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${LISTE})`) === '0' && lots().length === 0
      && q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${MARQUE}%'`) === '0'
      && q(`SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${MOI}' LIMIT 1`) === ROLE_MOI);
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
