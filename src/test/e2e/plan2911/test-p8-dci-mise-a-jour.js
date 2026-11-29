/* PLAN DU 29/11, POINT 8 : Gestion DCI > onglet « Mise à jour des produits ».
 * Un fichier (PICODE, PSACIP, PSLIBPSLIBC, PBDCIC, DCLIB) met à jour la DCI des produits existants : produit reconnu
 * par son CIP (ou EAN), sinon son ancien code, sinon son libellé ; DCI trouvée par son code, sinon par son nom, sinon
 * créée ; une seule DCI par produit. Aperçu d'abord, mise à jour confirmée dans le bouton, annulation possible.
 *
 * A. Jeu d'essai varié (fichier CSV choisi par le bouton, comme l'utilisateur) :
 *    CIP qui remplace une DCI existante, EAN en double ligne, ancien code, libellé (casse et accents différents),
 *    produit ambigu (deux DCI), DCI reprise par son nom, DCI créée (nom accentué, deux produits), code sans nom,
 *    DCI supprimée réactivée, ligne sans produit ;
 *    - rapprochement : écran (résumé, grilles) = réponse du serveur = votre script recup_dci_produits.sql rejoué sur la
 *      même base = base après mise à jour = fiche article (liste des DCI du produit) = liste des DCI ;
 *    - bilan : exactement les liens et DCI attendus, un lot et sa sauvegarde, rien d'autre ;
 *    - refus si la base change entre l'analyse et la mise à jour ; second passage du fichier : rien à faire ;
 *    - annulation par l'historique (confirmation dans l'icône) : liens et DCI exactement comme avant ;
 *    - fichier sans les bonnes colonnes : refus en rouge ; aucune fenêtre surgissante ; 1280×600 ; aucune erreur JS.
 * B. Le vrai fichier (19 304 lignes, recupDCI) : aperçu = script SQL produit par produit, mise à jour puis
 *    annulation, délais plafonnés, base rendue à l'identique.
 * Lancement seul : node src/test/e2e/plan2911/test-p8-dci-mise-a-jour.js
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const C = require('../ordonnancier/commun');

const ENV = C.ENV_E2E;
const q = C.q;
const exec = (sql) => execFileSync('mariadb', [...ENV.MARIADB, '--default-character-set=utf8mb4', ENV.BASE], { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 });
const sqlTexte = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const sans = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-dci-'));
const lots = [];
let sauvegarde = false;
const PLAFOND_APERCU_REEL = 30000, PLAFOND_MAJ_REEL = 120000, PLAFOND_ANNULATION_REEL = 120000;

/* ------------------------------------------------------------------ base */

/* liens produit -> DCI : tout sauf dt_UPDATED, que le declencheur de mise a jour de t_famille_dci pose a chaque
   modification (une annulation le date donc du jour) ; « complete » : avec dt_UPDATED, pour le bilan final */
const empreinteDe = (table, complete) => q("SELECT CONCAT(COUNT(*), ':', IFNULL(MD5(GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, IFNULL(str_STATUT, '~'), IFNULL(dt_CREATED, '~')"
  + (complete ? ", IFNULL(dt_UPDATED, '~')" : '') + ") ORDER BY lg_FAMILLE_DCI_ID SEPARATOR ';')), '-')) FROM " + table);
const empreinteLiens = (complete) => empreinteDe('t_famille_dci', complete);
const etape = (t) => console.log('--- ' + t);
const empreinteDci = () => q("SELECT CONCAT(COUNT(*), ':', MD5(GROUP_CONCAT(CONCAT_WS('|', lg_DCI_ID, IFNULL(str_CODE, '~'), IFNULL(str_NAME, '~'), IFNULL(str_STATUT, '~')) ORDER BY lg_DCI_ID SEPARATOR ';'))) FROM t_dci");
const liensDe = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_DCI_ID, '/', IFNULL(str_STATUT, '')) ORDER BY lg_DCI_ID), '') FROM t_famille_dci WHERE lg_FAMILLE_ID = " + sqlTexte(id));
const SET_SESSION = 'SET SESSION group_concat_max_len = 100000000;';
const sansAccent = (s) => s.normalize('NFD').replace(/\p{M}/gu, '');
const idMd5 = (prefixe, texte) => q("SELECT CONCAT(" + sqlTexte(prefixe) + ", LPAD(CONV(LEFT(MD5(" + sqlTexte(texte) + "), 14), 16, 10), 18, '0'))");
/* definition du declencheur de mise a jour de t_famille_dci (comparee a la fin : le test peut le recreer) */
const DECLENCHEUR = "SELECT CONCAT_WS('#@#', SQL_MODE, DEFINER, ACTION_TIMING, EVENT_MANIPULATION, REPLACE(REPLACE(REPLACE(ACTION_STATEMENT, '\\\\', '<BS>'), CHAR(10), '<NL>'), CHAR(9), '<TAB>')) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = 't_famille_dci_before_upd_tr'";
const declencheur = () => q(DECLENCHEUR);
const corpsDeclencheur = (c) => c.replace(/<NL>/g, '\n').replace(/<TAB>/g, '\t').replace(/<BS>/g, '\\');

/* L'annulation d'un vidage repose tous les liens : le declencheur de mise a jour de t_famille_dci (dt_UPDATED = NOW(),
   sans condition) les date du jour. Pour rendre la base exactement comme avant le test, dt_UPDATED d'avant est remis,
   declencheur retire puis recree a l'identique ; le droit de le recreer est verifie avant de le retirer. */
function remettreDtUpdated() {
  const n = Number(q('SELECT COUNT(*) FROM t_famille_dci fd JOIN e2e_p8_liens s USING (lg_FAMILLE_DCI_ID) WHERE NOT (fd.dt_UPDATED <=> s.dt_UPDATED)'));
  if (!n) { return; }
  const [mode, definer, , , corps] = declencheur().split('#@#');
  const [u, h] = definer.split('@');
  const creer = (nom) => `CREATE DEFINER=\`${u}\`@\`${h}\` TRIGGER ${nom} BEFORE UPDATE ON t_famille_dci FOR EACH ROW ${corpsDeclencheur(corps)}//`;
  exec(`SET SESSION sql_mode = '${mode}';\nDELIMITER //\n${creer('e2e_p8_essai_tr')}\nDELIMITER ;\nDROP TRIGGER e2e_p8_essai_tr;`);
  console.log('dt_UPDATED de ' + n + ' lien(s) remis comme avant le test (déclencheur recréé à l\'identique)');
  exec(`SET SESSION sql_mode = '${mode}';\nDROP TRIGGER t_famille_dci_before_upd_tr;\nUPDATE t_famille_dci fd JOIN e2e_p8_liens s USING (lg_FAMILLE_DCI_ID) SET fd.dt_UPDATED = s.dt_UPDATED WHERE NOT (fd.dt_UPDATED <=> s.dt_UPDATED);\nDELIMITER //\n${creer('t_famille_dci_before_upd_tr')}\nDELIMITER ;`);
}

function sauver() {
  exec('DROP TABLE IF EXISTS e2e_p8_liens; DROP TABLE IF EXISTS e2e_p8_dci; CREATE TABLE e2e_p8_liens AS SELECT * FROM t_famille_dci; CREATE TABLE e2e_p8_dci AS SELECT * FROM t_dci;');
  sauvegarde = true;
}

function nettoyer() {
  try {
    if (lots.length) {
      const l = lots.map(sqlTexte).join(',');
      exec(`DELETE FROM t_dci_maj_produit WHERE lg_LOT_ID IN (${l}); DELETE FROM t_dci_maj_lien WHERE lg_LOT_ID IN (${l}); DELETE FROM t_dci_maj_dci WHERE lg_LOT_ID IN (${l}); DELETE FROM t_dci_maj_dci_avant WHERE lg_LOT_ID IN (${l}); DELETE FROM t_dci_maj_lot WHERE lg_LOT_ID IN (${l});`);
    }
    /* DCI d'abord : les liens d'avant pointent vers elles (cle etrangere) */
    if (sauvegarde && empreinteDci() !== q("SELECT CONCAT(COUNT(*), ':', MD5(GROUP_CONCAT(CONCAT_WS('|', lg_DCI_ID, IFNULL(str_CODE, '~'), IFNULL(str_NAME, '~'), IFNULL(str_STATUT, '~')) ORDER BY lg_DCI_ID SEPARATOR ';'))) FROM e2e_p8_dci")) {
      console.log('Filet : DCI remises comme avant le test');
      exec(`SET FOREIGN_KEY_CHECKS = 0; START TRANSACTION; DELETE FROM t_dci WHERE lg_DCI_ID NOT IN (SELECT lg_DCI_ID FROM e2e_p8_dci);
        REPLACE INTO t_dci SELECT * FROM e2e_p8_dci; COMMIT; SET FOREIGN_KEY_CHECKS = 1;`);
    }
    if (sauvegarde && Number(q('SELECT COUNT(*) FROM t_dci d JOIN e2e_p8_dci s USING (lg_DCI_ID) WHERE NOT (d.dt_CREATED <=> s.dt_CREATED AND d.dt_UPDATED <=> s.dt_UPDATED)')) > 0) {
      console.log('Filet : dates des DCI remises comme avant le test');
      exec('UPDATE t_dci d JOIN e2e_p8_dci s USING (lg_DCI_ID) SET d.dt_CREATED = s.dt_CREATED, d.dt_UPDATED = s.dt_UPDATED;');
    }
    if (sauvegarde && empreinteLiens() !== empreinteDe('e2e_p8_liens')) {
      /* filet, seulement si le test s'est arrete avant l'annulation : liens d'avant (le declencheur d'insertion impose
         « enable » et la date du jour, d'ou la remise du statut et de la date de creation) */
      console.log('Filet : liens produit-DCI remis comme avant le test');
      exec(`START TRANSACTION;
        DELETE FROM t_famille_dci WHERE lg_FAMILLE_DCI_ID NOT IN (SELECT lg_FAMILLE_DCI_ID FROM e2e_p8_liens);
        INSERT INTO t_famille_dci SELECT s.* FROM e2e_p8_liens s WHERE s.lg_FAMILLE_DCI_ID NOT IN (SELECT lg_FAMILLE_DCI_ID FROM t_famille_dci);
        UPDATE t_famille_dci fd JOIN e2e_p8_liens s USING (lg_FAMILLE_DCI_ID) SET fd.lg_FAMILLE_ID = s.lg_FAMILLE_ID, fd.lg_DCI_ID = s.lg_DCI_ID, fd.str_STATUT = s.str_STATUT, fd.dt_CREATED = s.dt_CREATED
          WHERE NOT (fd.lg_FAMILLE_ID <=> s.lg_FAMILLE_ID AND fd.lg_DCI_ID <=> s.lg_DCI_ID AND fd.str_STATUT <=> s.str_STATUT AND fd.dt_CREATED <=> s.dt_CREATED);
        COMMIT;`);
    }
    if (sauvegarde) { remettreDtUpdated(); }
    /* liens de depart crees par le test */
    exec("DELETE FROM t_famille_dci WHERE lg_FAMILLE_DCI_ID IN ('E2EP8L1', 'E2EP8L2', 'E2EP8INTRUS')");
    if (sauvegarde) { exec('DROP TABLE e2e_p8_liens; DROP TABLE e2e_p8_dci;'); }
    exec('DROP TABLE IF EXISTS e2e_recup_dci; DROP TABLE IF EXISTS e2e_recup_dci_codes; DROP TABLE IF EXISTS e2e_recup_dci_candidats; DROP TABLE IF EXISTS e2e_recup_dci_produits;');
  } catch (e) { console.log('Nettoyage incomplet : ' + String(e.message).split('\n').slice(-2).join(' ')); }
}

/* Votre script recup_dci_produits.sql, etapes 1 a 3 (rien n'est modifie dans le logiciel), rejoue sur les memes lignes
   dans des tables de travail e2e_recup_* ; renvoie, par produit reconnu, sa regle, son nombre de DCI et sa DCI, et,
   par code du fichier, son origine. */
function scriptSql(lignes, brut) {
  /* ecart voulu : le logiciel ignore les espaces de bord des codes du produit (un EAN saisi « 3401... » precede d'une
     espace est reconnu) ; le script compare le code brut (brut = true : le script tel quel) */
  const T = (c) => brut ? c : 'TRIM(' + c + ')';
  const valeurs = lignes.map((l, i) => '(' + (i + 1) + ', ' + l.map(sqlTexte).join(', ') + ')');
  let sql = `SET NAMES utf8;
DROP TABLE IF EXISTS e2e_recup_dci;
CREATE TABLE e2e_recup_dci AS
SELECT 0 AS ligne, f.int_CIP AS picode, f.int_CIP AS psacip, f.str_NAME AS libelle,
       d.str_CODE AS dci_code, d.str_NAME AS dci_libelle
FROM t_famille f, t_dci d WHERE 1 = 0;
ALTER TABLE e2e_recup_dci ADD INDEX recup_picode (picode), ADD INDEX recup_psacip (psacip),
                      ADD INDEX recup_libelle (libelle), ADD INDEX recup_code (dci_code);
`;
  for (let i = 0; i < valeurs.length; i += 1000) {
    sql += 'INSERT INTO e2e_recup_dci (ligne, picode, psacip, libelle, dci_code, dci_libelle) VALUES\n' + valeurs.slice(i, i + 1000).join(',\n') + ';\n';
  }
  sql += `
DROP TABLE IF EXISTS e2e_recup_dci_codes;
CREATE TABLE e2e_recup_dci_codes AS
SELECT r.dci_code, MAX(r.dci_libelle) AS dci_libelle, MIN(r.ligne) AS premiere_ligne,
       d.lg_DCI_ID AS lg_DCI_ID, CAST('code' AS CHAR(10)) AS origine
FROM e2e_recup_dci r LEFT JOIN t_dci d ON d.str_CODE = r.dci_code
GROUP BY r.dci_code, d.lg_DCI_ID;
UPDATE e2e_recup_dci_codes c
SET c.lg_DCI_ID = (SELECT d.lg_DCI_ID FROM t_dci d
                   WHERE REPLACE(d.str_NAME, ' ', '') = REPLACE(c.dci_libelle, ' ', '')
                   ORDER BY (d.str_STATUT = 'enable') DESC, d.dt_CREATED, d.lg_DCI_ID LIMIT 1),
    c.origine = 'nom'
WHERE c.lg_DCI_ID IS NULL AND c.dci_libelle <> '';
UPDATE e2e_recup_dci_codes SET origine = 'a creer' WHERE lg_DCI_ID IS NULL AND dci_libelle <> '';
UPDATE e2e_recup_dci_codes SET origine = 'sans nom' WHERE lg_DCI_ID IS NULL AND dci_libelle = '';
DROP TABLE IF EXISTS e2e_recup_dci_candidats;
CREATE TABLE e2e_recup_dci_candidats AS
SELECT f.lg_FAMILLE_ID, 1 AS rang, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.picode = ${T('f.int_CIP')}
UNION SELECT f.lg_FAMILLE_ID, 1, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.picode = ${T('f.int_EAN13')}
UNION SELECT f.lg_FAMILLE_ID, 1, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.picode = ${T('f.int_CIP2')}
UNION SELECT f.lg_FAMILLE_ID, 1, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.picode = ${T('f.int_CIP3')}
UNION SELECT f.lg_FAMILLE_ID, 1, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.picode = ${T('f.int_CIP4')}
UNION SELECT f.lg_FAMILLE_ID, 2, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.psacip = ${T('f.int_CIP')} WHERE r.psacip <> ''
UNION SELECT f.lg_FAMILLE_ID, 2, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.psacip = ${T('f.int_EAN13')} WHERE r.psacip <> ''
UNION SELECT f.lg_FAMILLE_ID, 2, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.psacip = ${T('f.int_CIP2')} WHERE r.psacip <> ''
UNION SELECT f.lg_FAMILLE_ID, 2, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.psacip = ${T('f.int_CIP3')} WHERE r.psacip <> ''
UNION SELECT f.lg_FAMILLE_ID, 2, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.psacip = ${T('f.int_CIP4')} WHERE r.psacip <> ''
UNION SELECT f.lg_FAMILLE_ID, 3, r.dci_code FROM t_famille f JOIN e2e_recup_dci r ON r.libelle = TRIM(f.str_NAME) WHERE r.libelle <> '';
DROP TABLE IF EXISTS e2e_recup_dci_produits;
CREATE TABLE e2e_recup_dci_produits AS
SELECT c.lg_FAMILLE_ID, c.rang, COUNT(DISTINCT c.dci_code) AS nb_dci, MIN(c.dci_code) AS dci_code
FROM e2e_recup_dci_candidats c
JOIN (SELECT lg_FAMILLE_ID, MIN(rang) AS rang FROM e2e_recup_dci_candidats GROUP BY lg_FAMILLE_ID) m
  ON m.lg_FAMILLE_ID = c.lg_FAMILLE_ID AND m.rang = c.rang
GROUP BY c.lg_FAMILLE_ID, c.rang;
`;
  exec(sql);
  const produits = new Map();
  q(SET_SESSION + "SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', p.lg_FAMILLE_ID, p.rang, p.nb_dci, p.dci_code, IFNULL(c.origine, ''), IFNULL(c.lg_DCI_ID, '')) SEPARATOR '#@#'), '') FROM e2e_recup_dci_produits p LEFT JOIN e2e_recup_dci_codes c ON c.dci_code = p.dci_code")
    .split('#@#').filter(Boolean).forEach((x) => { const [id, rang, nb, code, origine, dci] = x.split('|'); produits.set(id, { rang: Number(rang), nb: Number(nb), code, origine, dci }); });
  const codes = new Map();
  q(SET_SESSION + "SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', dci_code, origine, IFNULL(lg_DCI_ID, '')) SEPARATOR '#@#'), '') FROM e2e_recup_dci_codes")
    .split('#@#').filter(Boolean).forEach((x) => { const [code, origine, dci] = x.split('|'); codes.set(code, { origine, dci }); });
  return { produits, codes };
}

/* produits « a mettre a jour » selon le script : DCI unique a son niveau, connue ou creee, et pas deja seule et active */
function attenduDuScript(s) {
  const liens = new Map();
  q(SET_SESSION + "SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_ID, lg_DCI_ID, IFNULL(str_STATUT, '')) SEPARATOR '#@#'), '') FROM t_famille_dci")
    .split('#@#').filter(Boolean).forEach((x) => { const [f, d, st] = x.split('|'); if (!liens.has(f)) { liens.set(f, []); } liens.get(f).push({ d, st }); });
  const supprimees = new Set(q(SET_SESSION + "SELECT IFNULL(GROUP_CONCAT(lg_DCI_ID), '') FROM t_dci WHERE IFNULL(str_STATUT, '') <> 'enable'").split(',').filter(Boolean));
  const aModifier = new Map(), ambigus = new Set();
  const parRegle = { 1: [0, 0, 0, 0], 2: [0, 0, 0, 0], 3: [0, 0, 0, 0] };
  for (const [id, x] of s.produits) {
    parRegle[x.rang][0]++;
    if (x.nb > 1) { ambigus.add(id); parRegle[x.rang][3]++; continue; }
    if (x.origine === 'sans nom') { continue; }
    const l = liens.get(id) || [];
    const deja = x.dci && !supprimees.has(x.dci) && l.length === 1 && l[0].d === x.dci && (l[0].st === '' || l[0].st === 'enable');
    if (deja) { parRegle[x.rang][2]++; continue; }
    aModifier.set(id, x.code);
    parRegle[x.rang][1]++;
  }
  return { aModifier, ambigus, parRegle };
}

/* ------------------------------------------------------------------ ecran */

const etat = (p) => p.evaluate(() => { const t = Ext.ComponentQuery.query('dcionglets #etatDci')[0]; return t.el.dom.textContent; });
const etatRouge = (p) => p.evaluate(() => /C62828/i.test(Ext.ComponentQuery.query('dcionglets #etatDci')[0].el.dom.innerHTML));
const texteBouton = (p) => p.evaluate(() => Ext.ComponentQuery.query('dcionglets #appliquerDci')[0].getText());
const boutonActif = (p) => p.evaluate(() => !Ext.ComponentQuery.query('dcionglets #appliquerDci')[0].isDisabled());
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && !w.isXType('tooltip') && !w.isXType('quicktip')).map((w) => w.title || w.getId()));
const donneesGrille = (p, id) => p.evaluate((g) => { const s = Ext.ComponentQuery.query('dcionglets #' + g)[0].getStore(); return { total: s.getTotalCount(), toutes: (s.getProxy().data || []).slice(), page: s.getRange().map((r) => r.data) }; }, id);
const lignesAffichees = (p, id) => p.evaluate((g) => { const v = Ext.ComponentQuery.query('dcionglets #' + g)[0].getView(); return Array.prototype.map.call(v.getEl().dom.querySelectorAll('.x-grid-row'), (tr) => Array.prototype.map.call(tr.querySelectorAll('.x-grid-cell'), (td) => td.textContent.trim())); }, id);

async function choisirFichier(p, fichier) {
  const id = await p.evaluate(() => Ext.ComponentQuery.query('dcionglets #fichierDci')[0].button.getId());
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#' + id)]);
  const [rep] = await Promise.all([p.waitForResponse((r) => /dci-mise-a-jour\/apercu/.test(r.url()), { timeout: 180000 }), chooser.setFiles(fichier)]);
  const o = JSON.parse(await rep.text());
  await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('dcionglets #majDci')[0]; return !m.loadMask || !m.loadMask.isVisible(); }, null, { timeout: 60000 });
  return o;
}

async function appliquer(p, attendus, vider) {
  await C.vues.cliquer(p, 'dcionglets #appliquerDci');
  const arme = await texteBouton(p);
  C.ok('Premier clic : le bouton demande la confirmation' + (vider ? ' du vidage' : '') + ', rien n\'est encore écrit', arme === 'Confirmer : ' + (vider ? 'vider les DCI et ' : '') + 'mettre à jour ' + attendus + ' produit' + (attendus > 1 ? 's' : '') + ' ?', arme);
  const fen = await fenetres(p);
  C.ok('Aucune fenêtre surgissante pour confirmer', fen.length === 0, fen.join(','));
  await p.waitForTimeout(600);
  const t0 = Date.now();
  const [rep] = await Promise.all([p.waitForResponse((r) => /dci-mise-a-jour\/appliquer/.test(r.url()), { timeout: 600000 }), C.vues.cliquer(p, 'dcionglets #appliquerDci')]);
  const o = JSON.parse(await rep.text());
  await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('dcionglets #majDci')[0]; return !m.loadMask || !m.loadMask.isVisible(); }, null, { timeout: 60000 });
  if (o.lot) { lots.push(o.lot); }
  return { o, duree: Date.now() - t0 };
}

async function ouvrirHistoriqueEtAnnuler(p, lot) {
  const onglet = await p.evaluate(() => { const d = Ext.ComponentQuery.query('dcionglets #detailsDci')[0]; return d.getTabBar().items.getAt(d.items.indexOf(d.down('#historiqueDci'))).getId(); });
  await p.click('#' + onglet);
  await p.waitForFunction((l) => Ext.ComponentQuery.query('dcionglets #historiqueDci')[0].getStore().findExact('lot', l) >= 0, lot, { timeout: 30000 });
  const icone = await p.evaluate((l) => { const g = Ext.ComponentQuery.query('dcionglets #historiqueDci')[0]; const i = g.getStore().findExact('lot', l);
    const tr = g.getView().getNode(i); const img = tr && tr.querySelector('.x-action-col-icon:not(.x-hide-display)'); if (img) { img.id = img.id || 'e2e-annuler-dci'; } return img ? img.id : null; }, lot);
  C.ok('Historique : l\'icône « Annuler » est sur la dernière mise à jour', !!icone);
  await p.click('#' + icone);
  await p.waitForSelector('.prestige-confirmer-icone', { timeout: 5000 });
  const texte = await p.textContent('.prestige-confirmer-icone');
  C.ok('Premier clic sur l\'icône : « Annuler ? » à confirmer, sans fenêtre', texte === 'Annuler ?' && (await fenetres(p)).length === 0, texte);
  await p.waitForTimeout(600);
  const t0 = Date.now();
  const [rep] = await Promise.all([p.waitForResponse((r) => /dci-mise-a-jour\/annuler/.test(r.url()), { timeout: 600000 }), p.click('.prestige-confirmer-icone')]);
  const o = JSON.parse(await rep.text());
  await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('dcionglets #majDci')[0]; return !m.loadMask || !m.loadMask.isVisible(); }, null, { timeout: 60000 });
  return { o, duree: Date.now() - t0 };
}

/* clic sur la case « Vider les DCI existantes » : nouvelle analyse du fichier deja lu */
async function cocherVider(p, valeur) {
  const avant = await p.evaluate(() => Ext.ComponentQuery.query('dcionglets #viderDci')[0].getValue());
  if (avant === valeur) { return null; }
  const id = await p.evaluate(() => Ext.ComponentQuery.query('dcionglets #viderDci')[0].inputEl.id);
  const [rep] = await Promise.all([p.waitForResponse((r) => /dci-mise-a-jour\/reanalyser/.test(r.url()), { timeout: 180000 }), p.click('#' + id)]);
  const o = JSON.parse(await rep.text());
  await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('dcionglets #majDci')[0]; return !m.loadMask || !m.loadMask.isVisible(); }, null, { timeout: 60000 });
  return o;
}
const ongletVisible = (p, id) => p.evaluate((g) => !Ext.ComponentQuery.query('dcionglets #' + g)[0].tab.isHidden(), id);

const ecrireCsv = (nom, lignes, entete) => { const f = path.join(DOSSIER, nom);
  fs.writeFileSync(f, '﻿' + [entete || 'PICODE;PSACIP;PSLIBPSLIBC;PBDCIC;DCLIB'].concat(lignes.map((l) => l.join(';'))).join('\r\n') + '\r\n', 'utf8'); return f; };

/* ------------------------------------------------------------------ jeu d'essai */

function jeuEssai() {
  /* produits actifs sans DCI, CIP et nom uniques, qu'aucun autre produit ne porte en EAN */
  const libres = q(SET_SESSION + `SELECT GROUP_CONCAT(CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, IFNULL(f.int_EAN13, ''), f.str_NAME) ORDER BY f.lg_FAMILLE_ID SEPARATOR '#@#') FROM (
      SELECT * FROM t_famille WHERE str_STATUT = 'enable' AND int_CIP REGEXP '^[0-9]{7,13}$' AND str_NAME REGEXP '^[A-Z0-9 /,.-]{8,}$'
      AND lg_FAMILLE_ID NOT IN (SELECT lg_FAMILLE_ID FROM t_famille_dci) ORDER BY lg_FAMILLE_ID LIMIT 400) f
      WHERE (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP OR x.int_EAN13 = f.int_CIP OR x.int_CIP2 = f.int_CIP) = 1
        AND (SELECT COUNT(*) FROM t_famille x WHERE TRIM(x.str_NAME) = TRIM(f.str_NAME)) = 1`).split('#@#').map((x) => { const [id, cip, ean, nom] = x.split('|'); return { id, cip, ean, nom }; });
  const avecEan = libres.filter((x) => /^[0-9]{13}$/.test(x.ean) && x.ean !== x.cip
    && Number(q('SELECT COUNT(*) FROM t_famille WHERE int_CIP = ' + sqlTexte(x.ean) + ' OR int_EAN13 = ' + sqlTexte(x.ean))) === 1);
  const sansEan = libres.filter((x) => !avecEan.includes(x));
  const dcis = q(SET_SESSION + `SELECT GROUP_CONCAT(CONCAT_WS('|', d.lg_DCI_ID, d.str_CODE, d.str_NAME) ORDER BY d.lg_DCI_ID SEPARATOR '#@#') FROM (
      SELECT * FROM t_dci WHERE str_STATUT = 'enable' AND str_CODE REGEXP '^[A-Z][A-Z0-9]{2,6}$' AND str_NAME REGEXP '^[A-Z]{6,}$' ORDER BY lg_DCI_ID LIMIT 200) d
      WHERE (SELECT COUNT(*) FROM t_dci x WHERE REPLACE(x.str_NAME, ' ', '') = REPLACE(d.str_NAME, ' ', '')) = 1`).split('#@#').map((x) => { const [id, code, nom] = x.split('|'); return { id, code, nom }; })
;
  const supprimee = q("SELECT CONCAT_WS('|', lg_DCI_ID, str_CODE, str_NAME) FROM t_dci WHERE str_STATUT = 'delete' AND str_CODE <> '' AND (SELECT COUNT(*) FROM t_dci x WHERE REPLACE(x.str_NAME, ' ', '') = REPLACE(t_dci.str_NAME, ' ', '')) = 1 ORDER BY lg_DCI_ID LIMIT 1").split('|');
  return { avecEan, sansEan, dcis, supprimee: supprimee[0] ? { id: supprimee[0], code: supprimee[1], nom: supprimee[2] } : null };
}

(async () => {
  const j = jeuEssai();
  const [P2] = j.avecEan;
  const [P1o, P3, P4, P5, P6, P7, P8, P9, P10] = j.sansEan;
  const [DA, DB, DC, DN] = j.dcis;
  C.ok('Jeu d\'essai : un produit qui a déjà une DCI, un produit avec EAN, 8 autres, 4 DCI, une DCI supprimée',
    P2 && P10 && DN && j.supprimee, [P2 && P2.cip, P10 && P10.cip, DN && DN.code, j.supprimee && j.supprimee.code].join(','));
  const liensInitiaux = empreinteLiens(true), dciInitiales = empreinteDci();
  /* P1 a deja deux DCI : DC (active) et DA (desactivee) ; le fichier lui donne DA : le lien DA est garde et reactive,
     le lien DC retire. Liens crees par le test, retires a la fin. */
  j.P1 = P1o.id;
  exec(`INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT, dt_CREATED) VALUES ('E2EP8L1', ${sqlTexte(j.P1)}, ${sqlTexte(DC.id)}, 'enable', NOW()), ('E2EP8L2', ${sqlTexte(j.P1)}, ${sqlTexte(DA.id)}, 'enable', NOW());
    UPDATE t_famille_dci SET str_STATUT = 'disable', dt_CREATED = '2026-01-15 10:00:00' WHERE lg_FAMILLE_DCI_ID = 'E2EP8L2';
    UPDATE t_famille_dci SET dt_CREATED = '2026-02-20 11:00:00' WHERE lg_FAMILLE_DCI_ID = 'E2EP8L1';`);
  const P1cip = P1o.cip;
  const nomMangle = DN.nom.toLowerCase().replace(/^(..)/, '$1 ').replace(/(.)$/, ' $1');
  const LIGNES = [
    [P1cip, '', '', DA.code, DA.nom], // CIP : remplace la DCI actuelle
    [P2.ean, '', '', DB.code, DB.nom], // EAN 13 ...
    [P2.ean, '', 'AUTRE LIBELLE', DB.code, DB.nom], // ... en double ligne : meme DCI, pas ambigu
    ['9999000000001', P3.cip, '', DC.code, DC.nom], // ancien code
    ['9999000000002', '', sans(P4.nom).toLowerCase().replace(/e/, 'é') + '  ', DA.code, DA.nom], // libelle (casse, accent, espaces)
    [P5.cip, '', '', DA.code, DA.nom], [P5.cip, '', '', DB.code, DB.nom], // ambigu
    [P6.cip, '', '', 'E2EN1', nomMangle], // DCI reprise par son nom
    [P7.cip, '', '', 'E2EC1', 'ÉTHER E2E CRÉÉ'], [P8.cip, '', '', 'E2EC1', 'ÉTHER E2E CRÉÉ'], // DCI creee, deux produits
    [P9.cip, '', '', 'E2ES1', ''], // code sans nom : non modifie
    [P10.cip, '', '', j.supprimee.code, j.supprimee.nom], // DCI supprimee : reactivee
    ['9999000000003', '', '', DA.code, DA.nom] // aucune correspondance
  ];
  const attendu = { [j.P1]: DA.id, [P2.id]: DB.id, [P3.id]: DC.id, [P4.id]: DA.id, [P6.id]: DN.id, [P10.id]: j.supprimee.id };
  const idCree = q("SELECT CONCAT('98', LPAD(CONV(LEFT(MD5('E2EC1'), 14), 16, 10), 18, '0'))");
  attendu[P7.id] = idCree; attendu[P8.id] = idCree;
  C.ok('Aucune DCI de code E2EC1 / E2EN1 / E2ES1 avant le test', Number(q("SELECT COUNT(*) FROM t_dci WHERE str_CODE IN ('E2EC1', 'E2EN1', 'E2ES1') OR lg_DCI_ID = " + sqlTexte(idCree))) === 0);

  sauver();
  const liensAvant = empreinteLiens(), dciAvant = empreinteDci();
  const lotsAvant = Number(q('SELECT COUNT(*) FROM t_dci_maj_lot'));
  const declencheurAvant = declencheur();
  const avantP = Object.fromEntries(Object.keys(attendu).concat([P5.id, P9.id]).map((id) => [id, liensDe(id)]));

  const b = await ENV.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const p = await ctx.newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  try {
    etape('connexion');
    await C.vues.connexion(p, ENV.LOGIN, 'e2etest');
    await C.ouvrirEcran(p, 'dcimanager');
    await C.visible(p, 'dcionglets dcimanager');
    C.ok('Le menu « Gerer les DCI » ouvre le conteneur, onglet Liste', await p.evaluate(() => Ext.ComponentQuery.query('dcionglets')[0].getLayout().getActiveItem().isXType('dcimanager')));
    await C.vues.cliquer(p, 'dcionglets #dci-maj');
    await C.visible(p, 'dcionglets #majDci');
    C.ok('Onglet « Mise à jour des produits » : bouton de mise à jour inactif avant l\'analyse', !(await boutonActif(p)));

    etape('A0');
    /* A0. fichier sans les bonnes colonnes */
    const mauvais = ecrireCsv('mauvais.csv', [['3400000', 'X']], 'CODE ARTICLE;NOM');
    const r0 = await choisirFichier(p, mauvais);
    C.ok('Fichier sans code DCI : refus avec les colonnes attendues, en rouge, bouton inactif',
      !r0.success && /Colonnes attendues/.test(await etat(p)) && await etatRouge(p) && !(await boutonActif(p)), await etat(p));

    etape('A1');
    /* A1. analyse du jeu d'essai */
    const fichier = ecrireCsv('jeu-essai.csv', LIGNES);
    const t0 = Date.now();
    const a = await choisirFichier(p, fichier);
    const dureeApercu = Date.now() - t0;
    C.ok('Analyse : rien n\'est modifié', empreinteLiens() === liensAvant && empreinteDci() === dciAvant, dureeApercu + ' ms');
    C.ok('Analyse : ' + LIGNES.length + ' lignes lues, colonnes reconnues', a.success && a.lignes === LIGNES.length && a.colonnes.picode === 'PICODE' && a.colonnes.nomDci === 'DCLIB', JSON.stringify(a.colonnes));
    const ids = new Set((a.produits || []).map((x) => x.id));
    C.ok('8 produits à mettre à jour, exactement ceux attendus', a.aModifier === 8 && ids.size === 8 && Object.keys(attendu).every((id) => ids.has(id)), [...ids].join(','));
    C.ok('Produit ambigu (deux DCI) : listé, non modifié', a.ambigus.length === 1 && a.ambigus[0].id === P5.id && a.ambigus[0].dciPossibles === [DA.code, DB.code].sort().join(', '), JSON.stringify(a.ambigus));
    C.ok('Code sans nom : produit non modifié', !ids.has(P9.id) && a.dci.sansNom === 1);
    const regle = (id) => a.produits.find((x) => x.id === id);
    C.ok('Règles : CIP, EAN, ancien code, libellé (casse, accents, espaces)', regle(j.P1).regle === 'CIP (PICODE)' && regle(P2.id).regle === 'CIP (PICODE)'
      && regle(P3.id).regle === 'Ancien code (PSACIP)' && regle(P4.id).regle === 'Libellé', a.produits.map((x) => x.cip + ':' + x.regle).join(' ; '));
    C.ok('DCI reprise par son nom (espaces et casse différents), DCI créée sans accent, DCI supprimée réactivée',
      regle(P6.id).origine === 'existante (nom)' && regle(P6.id).nomDci === DN.nom && regle(P7.id).origine === 'créée' && regle(P7.id).nomDci === 'ETHER E2E CREE'
      && regle(P10.id).origine === 'existante (code), réactivée' && a.aCreer === 1 && a.aReactiver === 1 && a.dciReprisesParNom.length === 1 && a.dciReprisesParNom[0].codeBase === DN.code,
      [regle(P6.id).origine, regle(P7.id).nomDci, regle(P10.id).origine].join(' | '));
    C.ok('Les DCI actuelles du produit remplacé sont montrées, dont l\'inactive', regle(j.P1).dciActuelle.split(' ; ').sort().join(' ; ')
      === [DC.code + ' - ' + DC.nom, DA.code + ' - ' + DA.nom + ' (inactive)'].sort().join(' ; ') && regle(P2.id).dciActuelle === '', regle(j.P1).dciActuelle);

    /* rapprochement : votre script SQL sur les memes lignes et la meme base */
    const s = scriptSql(LIGNES);
    const att = attenduDuScript(s);
    C.ok('Rapprochement script SQL : mêmes produits à mettre à jour, même DCI',
      att.aModifier.size === ids.size && [...att.aModifier].every(([id, code]) => regle(id) && regle(id).codeDci === code), [...att.aModifier.keys()].join(','));
    C.ok('Rapprochement script SQL : mêmes ambigus', att.ambigus.size === a.ambigus.length && a.ambigus.every((x) => att.ambigus.has(x.id)));
    C.ok('Rapprochement script SQL : mêmes nombres par règle', a.regles.every((x, i) => { const r = att.parRegle[i + 1]; return x.reconnus === r[0] && x.aModifier === r[1] && x.dejaAJour === r[2] && x.ambigus === r[3]; }),
      JSON.stringify(a.regles) + ' / ' + JSON.stringify(att.parRegle));
    C.ok('Rapprochement script SQL : origine de chaque DCI du fichier', ['E2EN1', 'E2EC1', 'E2ES1', DA.code, j.supprimee.code].every((c) => s.codes.get(c))
      && s.codes.get('E2EN1').origine === 'nom' && s.codes.get('E2EN1').dci === DN.id && s.codes.get('E2EC1').origine === 'a creer' && s.codes.get('E2ES1').origine === 'sans nom'
      && s.codes.get(j.supprimee.code).dci === j.supprimee.id && a.dci.parCode === [...s.codes.values()].filter((x) => x.origine === 'code').length
      && a.dci.parNom === 1 && a.dci.aCreer === 1, JSON.stringify(a.dci));

    /* rapprochement : ecran = reponse */
    const g = await donneesGrille(p, 'produitsDci');
    const vus = await lignesAffichees(p, 'produitsDci');
    C.ok('Grille « À mettre à jour » : les 8 lignes de la réponse, même ordre, mêmes valeurs', g.total === 8 && vus.length === 8
      && a.produits.every((x, i) => vus[i][0] === x.cip && vus[i][1] === x.nom.trim() && vus[i][3] === x.codeDci && vus[i][4] === x.nomDci && vus[i][5] === x.regle && vus[i][6] === x.origine),
      vus.length + ' lignes affichées ; ' + JSON.stringify(a.produits.map((x, i) => [i, vus[i], x]).find(([i, v, x]) => !v || v[0] !== x.cip || v[1] !== x.nom.trim() || v[3] !== x.codeDci || v[4] !== x.nomDci || v[5] !== x.regle || v[6] !== x.origine)));
    const resume = await p.evaluate(() => Ext.ComponentQuery.query('dcionglets #resumeDci')[0].el.dom.textContent);
    C.ok('Résumé : lignes et DCI du fichier', resume.includes(LIGNES.length + ' lignes') && resume.includes(a.dci.total + ' (' + a.dci.parCode + ' trouvées par code, 1 par nom, 1 à créer, 1 sans nom)'), resume.slice(0, 200));
    const titres = await p.evaluate(() => Ext.ComponentQuery.query('dcionglets #detailsDci')[0].items.getRange().filter((x) => !x.tab.isHidden()).map((x) => x.title));
    C.ok('Titres des onglets avec leurs nombres', titres[0] === 'À mettre à jour (8)' && titres[1] === 'Ambigus, non modifiés (1)' && titres[2] === 'DCI créées ou reprises par nom (2)', titres.join(' | '));
    C.ok('Message : 8 produits, 1 DCI à créer, rien encore modifié', /^8 produits à mettre à jour, 1 DCI à créer\. Rien n'est encore modifié/.test(await etat(p)) && !(await etatRouge(p)), await etat(p));

    /* ergonomie a 1280 x 600 : bouton et pagination visibles */
    const geo = await p.evaluate(() => { const r = (c) => c.getEl().dom.getBoundingClientRect(); const b = Ext.ComponentQuery.query('dcionglets #appliquerDci')[0];
      const pg = Ext.ComponentQuery.query('dcionglets #produitsDci pagingtoolbar')[0]; return { b: r(b), pg: r(pg), w: window.innerWidth, h: window.innerHeight }; });
    C.ok('1280×600 : bouton de mise à jour et pagination dans la fenêtre', geo.b.right <= geo.w && geo.b.bottom <= geo.h && geo.b.width > 50 && geo.pg.bottom <= geo.h + 1 && geo.pg.height > 10, JSON.stringify(geo));

    etape('A2');
    /* A2. la base change entre l'analyse et la mise a jour : refus */
    exec(`INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT, dt_CREATED) VALUES ('E2EP8INTRUS', ${sqlTexte(P2.id)}, ${sqlTexte(DC.id)}, 'enable', NOW())`);
    const intrus = empreinteLiens();
    const r1 = await appliquer(p, 8);
    C.ok('Base changée depuis l\'analyse : refus, message rouge, rien d\'écrit', !r1.o.success && /relancez l'analyse/.test(await etat(p)) && await etatRouge(p)
      && empreinteLiens() === intrus && empreinteDci() === dciAvant && Number(q('SELECT COUNT(*) FROM t_dci_maj_lot')) === lotsAvant, await etat(p));
    exec("DELETE FROM t_famille_dci WHERE lg_FAMILLE_DCI_ID = 'E2EP8INTRUS'");
    C.ok('Lien intrus retiré : base comme avant', empreinteLiens() === liensAvant);

    etape('A3');
    /* A3. nouvelle analyse, mise a jour */
    await choisirFichier(p, fichier);
    const r2 = await appliquer(p, 8);
    C.ok('Mise à jour : 8 produits, 1 DCI créée, 1 réactivée', r2.o.success && r2.o.produits === 8 && r2.o.dciCreees === 1 && r2.o.dciReactivees === 1, JSON.stringify(r2.o));
    C.ok('Message de fin et bouton inactif', /^8 produits mis à jour, 1 DCI créée\. Annulation possible/.test(await etat(p)) && !(await boutonActif(p)), await etat(p));

    /* bilan : exactement les changements attendus */
    for (const [id, dci] of Object.entries(attendu)) {
      C.ok('Base : produit ' + id + ' a une seule DCI, active, celle du fichier', liensDe(id) === dci + '/enable', liensDe(id));
    }
    C.ok('P1 : le lien existant vers DA est gardé et réactivé, le lien vers DC retiré', q("SELECT GROUP_CONCAT(lg_FAMILLE_DCI_ID) FROM t_famille_dci WHERE lg_FAMILLE_ID = " + sqlTexte(j.P1)) === 'E2EP8L2');
    C.ok('Base : produit ambigu et produit sans nom inchangés', liensDe(P5.id) === avantP[P5.id] && liensDe(P9.id) === avantP[P9.id]);
    const autres = q(`SELECT COUNT(*) FROM (SELECT * FROM t_famille_dci WHERE lg_FAMILLE_ID NOT IN (${Object.keys(attendu).map(sqlTexte).join(',')})) x
      LEFT JOIN e2e_p8_liens s ON s.lg_FAMILLE_DCI_ID = x.lg_FAMILLE_DCI_ID AND s.lg_DCI_ID = x.lg_DCI_ID AND s.lg_FAMILLE_ID = x.lg_FAMILLE_ID WHERE s.lg_FAMILLE_DCI_ID IS NULL`);
    const disparus = q(`SELECT COUNT(*) FROM e2e_p8_liens s WHERE s.lg_FAMILLE_ID NOT IN (${Object.keys(attendu).map(sqlTexte).join(',')}) AND s.lg_FAMILLE_DCI_ID NOT IN (SELECT lg_FAMILLE_DCI_ID FROM t_famille_dci)`);
    C.ok('Bilan : aucun autre lien produit-DCI ajouté ni retiré', autres === '0' && disparus === '0', autres + ' / ' + disparus);
    C.ok('Bilan : DCI créée (code E2EC1, nom sans accent, active), DCI supprimée réactivée, aucune autre DCI changée',
      q('SELECT CONCAT_WS("|", str_CODE, str_NAME, str_STATUT) FROM t_dci WHERE lg_DCI_ID = ' + sqlTexte(idCree)) === 'E2EC1|ETHER E2E CREE|enable'
      && q('SELECT str_STATUT FROM t_dci WHERE lg_DCI_ID = ' + sqlTexte(j.supprimee.id)) === 'enable'
      && q(`SELECT COUNT(*) FROM t_dci d LEFT JOIN e2e_p8_dci s USING (lg_DCI_ID) WHERE d.lg_DCI_ID NOT IN (${sqlTexte(idCree)}, ${sqlTexte(j.supprimee.id)})
        AND (s.lg_DCI_ID IS NULL OR NOT (d.str_CODE <=> s.str_CODE AND d.str_NAME <=> s.str_NAME AND d.str_STATUT <=> s.str_STATUT))`) === '0');
    const lot = r2.o.lot;
    C.ok('Bilan : un lot, ses 8 produits, la sauvegarde des liens d\'avant, la DCI créée et la réactivée',
      Number(q('SELECT COUNT(*) FROM t_dci_maj_lot')) === lotsAvant + 1
      && q('SELECT CONCAT_WS("|", int_LIGNES, int_PRODUITS, int_DCI_CREEES, int_DCI_REACTIVEES, str_FICHIER, IFNULL(dt_ANNULE, "")) FROM t_dci_maj_lot WHERE lg_LOT_ID = ' + sqlTexte(lot)) === LIGNES.length + '|8|1|1|jeu-essai.csv|'
      && q('SELECT COUNT(*) FROM t_dci_maj_produit WHERE lg_LOT_ID = ' + sqlTexte(lot)) === '8'
      && q('SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_DCI_ID, "/", lg_DCI_ID)), "") FROM t_dci_maj_lien WHERE lg_LOT_ID = ' + sqlTexte(lot)) === q('SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_DCI_ID, "/", lg_DCI_ID)), "") FROM e2e_p8_liens WHERE lg_FAMILLE_ID IN (' + Object.keys(attendu).map(sqlTexte).join(',') + ')')
      && q('SELECT GROUP_CONCAT(CONCAT(str_ACTION, "/", IFNULL(str_STATUT_AVANT, "")) ORDER BY str_ACTION) FROM t_dci_maj_dci WHERE lg_LOT_ID = ' + sqlTexte(lot)) === 'creee/,reactivee/delete');

    /* rapprochement : fiche article (liste des DCI du produit) et liste des DCI */
    for (const id of [j.P1, P7.id, P10.id]) {
      const fiche = await p.evaluate(async (f) => (await (await fetch('../api/v1/referentiel-article/dci-famille?lg_FAMILLE_ID=' + encodeURIComponent(f), { credentials: 'same-origin' })).json()).results, id);
      C.ok('Fiche article du produit ' + id + ' : une DCI, celle du fichier', fiche.length === 1 && fiche[0].lg_DCI_ID === attendu[id], JSON.stringify(fiche));
    }
    await C.vues.cliquer(p, 'dcionglets #dci-liste');
    await p.waitForFunction(() => !Ext.ComponentQuery.query('dcionglets dcimanager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(600);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('dcionglets dcimanager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await C.vues.saisir(p, 'dcionglets dcimanager #rechecher', 'ETHER E2E');
    await p.waitForTimeout(400); /* le champ ne prend sa valeur qu'apres la frappe (delai d'ExtJS), comme pour un utilisateur */
    await Promise.all([p.waitForResponse((r) => /configmanagement\/(dci\/ws_data|famillearticle\/ws_data_initial)\.jsp/.test(r.url()) && /search_value=ETHER/.test(r.url()), { timeout: 30000 }), C.vues.cliquer(p, 'dcionglets dcimanager button[text=rechercher]')]);
    await p.waitForTimeout(400);
    const liste = await p.evaluate(() => Ext.ComponentQuery.query('dcionglets dcimanager')[0].getStore().getRange().map((r) => r.get('str_CODE') + '|' + r.get('str_NAME')));
    C.ok('Liste des DCI : la DCI créée y figure', liste.includes('E2EC1|ETHER E2E CREE'), liste.join(','));
    await C.vues.cliquer(p, 'dcionglets #dci-maj');

    /* historique = base */
    await p.waitForFunction((l) => Ext.ComponentQuery.query('dcionglets #historiqueDci')[0].getStore().findExact('lot', l) >= 0, lot, { timeout: 30000 });
    const h = await p.evaluate((l) => { const s = Ext.ComponentQuery.query('dcionglets #historiqueDci')[0].getStore(); return s.getAt(s.findExact('lot', l)).data; }, lot);
    C.ok('Historique : le lot avec ses lignes, produits, DCI créées, fichier et utilisateur', h.lignes === LIGNES.length && h.produits === 8 && h.dciCreees === 1 && h.fichier === 'jeu-essai.csv' && h.annulable && h.annule === ''
      && h.date === q('SELECT DATE_FORMAT(dt_CREATED, "%d/%m/%Y %H:%i") FROM t_dci_maj_lot WHERE lg_LOT_ID = ' + sqlTexte(lot)), JSON.stringify(h));

    etape('A4');
    /* A4. second passage du meme fichier : plus rien a faire */
    const a2 = await choisirFichier(p, fichier);
    C.ok('Second passage du fichier : aucun produit à mettre à jour, bouton inactif', a2.success && a2.aModifier === 0 && a2.aCreer === 0 && !(await boutonActif(p))
      && /Aucun produit à mettre à jour/.test(await etat(p)), await etat(p));
    C.ok('Second passage : les 8 produits comptés « déjà à jour »', a2.regles.reduce((n, x) => n + x.dejaAJour, 0) === 8, JSON.stringify(a2.regles));

    etape('A5');
    /* A5. annulation par l'historique */
    const r3 = await ouvrirHistoriqueEtAnnuler(p, lot);
    C.ok('Annulation : 8 produits rétablis, DCI créée retirée, DCI réactivée remise', r3.o.success && r3.o.produitsRetablis === 8 && r3.o.produitsLaisses === 0 && r3.o.dciRetirees === 2, JSON.stringify(r3.o));
    C.ok('Bilan après annulation : liens (statut et date de création compris) et DCI exactement comme avant', empreinteLiens() === liensAvant && empreinteDci() === dciAvant, empreinteLiens() + ' / ' + liensAvant);
    C.ok('Annulation : P1 retrouve ses deux liens, DA désactivé et DC actif, avec leurs dates de création', q("SELECT GROUP_CONCAT(CONCAT_WS('/', lg_FAMILLE_DCI_ID, lg_DCI_ID, str_STATUT, dt_CREATED) ORDER BY lg_FAMILLE_DCI_ID) FROM t_famille_dci WHERE lg_FAMILLE_ID = " + sqlTexte(j.P1))
      === 'E2EP8L1/' + DC.id + '/enable/2026-02-20 11:00:00,E2EP8L2/' + DA.id + '/disable/2026-01-15 10:00:00');
    C.ok('Lot marqué annulé, plus annulable', q('SELECT CONCAT(dt_ANNULE IS NOT NULL, "|", int_PRODUITS_RETABLIS) FROM t_dci_maj_lot WHERE lg_LOT_ID = ' + sqlTexte(lot)) === '1|8'
      && await p.evaluate((l) => { const s = Ext.ComponentQuery.query('dcionglets #historiqueDci')[0].getStore(); const r = s.getAt(s.findExact('lot', l)); return r.get('annule') !== '' && !r.get('annulable'); }, lot));
    C.ok('Message d\'annulation', /^Mise à jour annulée : 8 produits rétablis\.$/.test(await etat(p)), await etat(p));
    const refusAnnul = await p.evaluate(async (l) => (await (await fetch('../api/v1/dci-mise-a-jour/annuler', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lot: l }) })).json()), lot);
    C.ok('Une mise à jour déjà annulée ne s\'annule pas deux fois', !refusAnnul.success && empreinteLiens() === liensAvant, refusAnnul.msg);

    etape('C1');
    /* C. vidage des DCI existantes (case de l'onglet), sur le jeu d'essai */
    /* DCI au debut de la phase C, dates comprises (la reactivation de A3 puis son annulation ont date une DCI du jour) */
    const dciComplete = (t) => q(SET_SESSION + "SELECT MD5(GROUP_CONCAT(CONCAT_WS('|', lg_DCI_ID, IFNULL(str_CODE, '~'), IFNULL(str_NAME, '~'), IFNULL(str_STATUT, '~'), IFNULL(dt_CREATED, '~'), IFNULL(dt_UPDATED, '~')) ORDER BY lg_DCI_ID SEPARATOR ';')) FROM " + t);
    const dciDebutC = dciComplete('t_dci');
    const nbDciAvant = Number(q('SELECT COUNT(*) FROM e2e_p8_dci')), nbLiensAvant = Number(q('SELECT COUNT(*) FROM e2e_p8_liens'));
    const idN1 = idMd5('98', 'E2EN1');
    C.ok('Vidage : l\'identifiant tiré du code E2EN1 n\'est celui d\'aucune DCI', Number(q('SELECT COUNT(*) FROM t_dci WHERE lg_DCI_ID = ' + sqlTexte(idN1))) === 0);
    const sansDciAttendus = q("SELECT IFNULL(GROUP_CONCAT(DISTINCT lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID), '') FROM e2e_p8_liens WHERE lg_FAMILLE_ID NOT IN (" + Object.keys(attendu).map(sqlTexte).join(',') + ')').split(',').filter(Boolean);
    const c0 = await choisirFichier(p, fichier);
    C.ok('Case « Vider les DCI existantes » décochée par défaut : analyse sans vidage', c0.success && c0.vider === false && c0.aModifier === 8 && !(await ongletVisible(p, 'sansDciDci')), JSON.stringify({ vider: c0.vider, n: c0.aModifier }));
    const t2 = Date.now();
    const c1 = await cocherVider(p, true);
    const dureeVidage = Date.now() - t2;
    const v = c1 && c1.vidage;
    C.ok('Case cochée : nouvelle analyse avec vidage, sans renvoyer le fichier, rien n\'est modifié', c1 && c1.success && c1.vider === true && c1.lignes === LIGNES.length
      && empreinteLiens() === liensAvant && empreinteDci() === dciAvant, dureeVidage + ' ms');
    C.ok('Vidage : ' + nbDciAvant + ' DCI et ' + nbLiensAvant + ' liens avant ; 6 DCI recréées (4 par leur code, 2 nouvelles), 8 liens',
      v && v.dciAvant === nbDciAvant && v.liensAvant === nbLiensAvant && v.dciApres === 6 && v.dciRecreees === 4 && v.dciNouvelles === 2
      && v.dciRetirees === nbDciAvant - 4 && v.liensApres === 8 && v.liensRetires === nbLiensAvant - 1, JSON.stringify(v && Object.assign({}, v, { sansDci: undefined })));
    C.ok('Vidage : les mêmes 8 produits mis à jour, P6 sur la DCI E2EN1 recréée (plus de reprise par nom)', c1.aModifier === 8
      && c1.produits.map((x) => x.id).sort().join(',') === Object.keys(attendu).sort().join(',')
      && c1.produits.find((x) => x.id === P6.id).codeDci === 'E2EN1' && c1.produits.find((x) => x.id === P6.id).origine === 'créée'
      && c1.produits.find((x) => x.id === P3.id).origine === 'recréée (code existant)', JSON.stringify(c1.produits.map((x) => x.codeDci + ':' + x.origine)));
    C.ok('Vidage : produits qui n\'auront plus de DCI = ceux qui en ont une et que le fichier ne donne pas (' + sansDciAttendus.length + ')',
      v.produitsSansDci === sansDciAttendus.length && v.sansDci.map((x) => x.id).sort().join(',') === sansDciAttendus.join(',') && v.sansDci.every((x) => x.raison === 'Absent du fichier' && /\S/.test(x.dciActuelle)), JSON.stringify(v.sansDci));
    const gS = await donneesGrille(p, 'sansDciDci');
    C.ok('Onglet « N\'auront plus de DCI » visible, ses lignes = réponse', await ongletVisible(p, 'sansDciDci') && gS.total === v.produitsSansDci
      && gS.toutes.map((x) => x.id).sort().join(',') === sansDciAttendus.join(','), gS.total);
    const resumeV = await p.evaluate(() => Ext.ComponentQuery.query('dcionglets #resumeDci')[0].el.dom.textContent);
    C.ok('Résumé : avertissement du vidage en rouge, avec les nombres', resumeV.includes('Vidage : les ' + nbDciAvant + ' DCI et les ' + nbLiensAvant + ' liens actuels seront retirés')
      && resumeV.includes(v.dciRetirees + ' DCI et ' + v.liensRetires + ' liens disparaissent') && await p.evaluate(() => /C62828/i.test(Ext.ComponentQuery.query('dcionglets #resumeDci')[0].el.dom.innerHTML)), resumeV.slice(-300));
    C.ok('Message : « Vidage puis 8 produits à mettre à jour »', /^Vidage puis 8 produits à mettre à jour, 6 DCI recréées dont 2 nouvelles\./.test(await etat(p)), await etat(p));
    const geoV = await p.evaluate(() => { const c = Ext.ComponentQuery.query('dcionglets #viderDci')[0].getEl().dom.getBoundingClientRect(), b = Ext.ComponentQuery.query('dcionglets #appliquerDci')[0].getEl().dom.getBoundingClientRect();
      return { c: { l: c.left, r: c.right, t: c.top, b: c.bottom }, b: { l: b.left, r: b.right }, w: window.innerWidth }; });
    C.ok('1280×600 : la case et le bouton tiennent dans la barre, sans se chevaucher', geoV.c.r <= geoV.b.l && geoV.b.r <= geoV.w && geoV.c.b > geoV.c.t, JSON.stringify(geoV));
    const c2 = await cocherVider(p, false);
    C.ok('Case décochée : retour à l\'analyse sans vidage, onglet masqué', c2 && c2.success && c2.vider === false && c2.aModifier === 8 && !c2.vidage && !(await ongletVisible(p, 'sansDciDci')));
    const c3 = await cocherVider(p, true);
    C.ok('Case recochée : vidage de nouveau', c3 && c3.vider === true && c3.empreinte === c1.empreinte);

    etape('C2');
    const r6 = await appliquer(p, 8, true);
    C.ok('Vidage appliqué : 8 produits, ' + (nbDciAvant - 4) + ' DCI et ' + (nbLiensAvant - 1) + ' liens retirés, 2 DCI créées', r6.o.success && r6.o.vider === true && r6.o.produits === 8
      && r6.o.dciRetirees === nbDciAvant - 4 && r6.o.liensRetires === nbLiensAvant - 1 && r6.o.dciCreees === 2 && r6.o.dciRecreees === 4, JSON.stringify(r6.o));
    C.ok('Message de fin du vidage', new RegExp('^DCI vidées \\(' + (nbDciAvant - 4) + ' retirées, ' + (nbLiensAvant - 1) + ' liens retirés\\), puis 8 produits mis à jour, 2 DCI créées\\. Annulation possible').test(await etat(p)), await etat(p));
    const attenduV = Object.assign({}, attendu, { [P6.id]: idN1 });
    const dciV = [[DA.id, DA.code, sansAccent(DA.nom)], [DB.id, DB.code, sansAccent(DB.nom)], [DC.id, DC.code, sansAccent(DC.nom)], [idN1, 'E2EN1', sansAccent(nomMangle).slice(0, 40)],
      [idCree, 'E2EC1', 'ETHER E2E CREE'], [j.supprimee.id, j.supprimee.code.trim().toUpperCase(), sansAccent(j.supprimee.nom.trim()).slice(0, 40)]].map((x) => x.join('|') + '|enable').sort();
    const dciBase = q(SET_SESSION + "SELECT GROUP_CONCAT(CONCAT_WS('|', lg_DCI_ID, str_CODE, str_NAME, str_STATUT) ORDER BY 1 SEPARATOR '#@#') FROM t_dci").split('#@#').sort();
    C.ok('Base : exactement les 6 DCI du fichier, actives, code et nom du fichier sans accent, ancien identifiant pour un code existant', dciBase.join(';') === dciV.join(';'), dciBase.join(';') + ' / ' + dciV.join(';'));
    C.ok('Base : les 4 DCI reprises gardent leur date de création', q('SELECT COUNT(*) FROM t_dci d JOIN e2e_p8_dci s USING (lg_DCI_ID) WHERE d.dt_CREATED <=> s.dt_CREATED') === '4');
    const liensV = Object.entries(attenduV).map(([f, d]) => f + '|' + d + '|enable').sort();
    const liensBase = q(SET_SESSION + "SELECT GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_ID, lg_DCI_ID, str_STATUT) ORDER BY 1 SEPARATOR '#@#') FROM t_famille_dci").split('#@#').sort();
    C.ok('Base : exactement 8 liens, un par produit mis à jour, vers la DCI du fichier', liensBase.join(';') === liensV.join(';'), liensBase.join(';'));
    C.ok('Base : le lien d\'avant de P1 vers DA garde son identifiant et sa date de création', q("SELECT CONCAT_WS('/', lg_FAMILLE_DCI_ID, str_STATUT, dt_CREATED) FROM t_famille_dci WHERE lg_FAMILLE_ID = " + sqlTexte(j.P1)) === 'E2EP8L2/enable/2026-01-15 10:00:00');
    C.ok('Base : les autres liens ont l\'identifiant tiré du produit et de la DCI', Object.entries(attenduV).filter(([f]) => f !== j.P1).every(([f, d]) => q('SELECT lg_FAMILLE_DCI_ID FROM t_famille_dci WHERE lg_FAMILLE_ID = ' + sqlTexte(f)) === idMd5('99', f + '|' + d)));
    const lotV = r6.o.lot;
    C.ok('Bilan : le lot de vidage sauvegarde toutes les DCI et tous les liens d\'avant, et ses 8 produits',
      q('SELECT CONCAT_WS("|", int_VIDAGE, int_PRODUITS, int_DCI_CREEES, int_DCI_RETIREES, int_LIENS_RETIRES, LENGTH(str_EMPREINTE_APRES)) FROM t_dci_maj_lot WHERE lg_LOT_ID = ' + sqlTexte(lotV)) === ['1', 8, 2, nbDciAvant - 4, nbLiensAvant - 1, 32].join('|')
      && empreinteDe('t_dci_maj_lien WHERE lg_LOT_ID = ' + sqlTexte(lotV), true).split(':')[0] === String(nbLiensAvant)
      && dciComplete('t_dci_maj_dci_avant WHERE lg_LOT_ID = ' + sqlTexte(lotV)) === dciDebutC
      && q('SELECT COUNT(*) FROM t_dci_maj_produit WHERE lg_LOT_ID = ' + sqlTexte(lotV)) === '8',
      q('SELECT CONCAT_WS("|", int_VIDAGE, int_PRODUITS, int_DCI_CREEES, int_DCI_RETIREES, int_LIENS_RETIRES, LENGTH(str_EMPREINTE_APRES)) FROM t_dci_maj_lot WHERE lg_LOT_ID = ' + sqlTexte(lotV)));
    for (const id of [j.P1, P6.id, P7.id]) {
      const fiche = await p.evaluate(async (f) => (await (await fetch('../api/v1/referentiel-article/dci-famille?lg_FAMILLE_ID=' + encodeURIComponent(f), { credentials: 'same-origin' })).json()).results, id);
      C.ok('Fiche article du produit ' + id + ' après vidage : une DCI, celle du fichier', fiche.length === 1 && fiche[0].lg_DCI_ID === attenduV[id], JSON.stringify(fiche));
    }
    for (const id of sansDciAttendus) {
      const fiche = await p.evaluate(async (f) => (await (await fetch('../api/v1/referentiel-article/dci-famille?lg_FAMILLE_ID=' + encodeURIComponent(f), { credentials: 'same-origin' })).json()).results, id);
      C.ok('Fiche article du produit ' + id + ' (absent du fichier) : plus de DCI', fiche.length === 0, JSON.stringify(fiche));
    }
    await p.waitForFunction((l) => Ext.ComponentQuery.query('dcionglets #historiqueDci')[0].getStore().findExact('lot', l) >= 0, lotV, { timeout: 30000 });
    const hV = await p.evaluate((l) => { const g = Ext.ComponentQuery.query('dcionglets #historiqueDci')[0], s = g.getStore(), i = s.findExact('lot', l);
      return { d: s.getAt(i).data, cellules: Array.prototype.map.call(g.getView().getNode(i).querySelectorAll('.x-grid-cell'), (td) => td.textContent.trim()) }; }, lotV);
    C.ok('Historique : le vidage affiché « Oui », avec ses DCI retirées, annulable', hV.d.vider === true && hV.d.dciRetirees === nbDciAvant - 4 && hV.d.annulable
      && hV.cellules.includes('Oui') && hV.cellules.includes(String(nbDciAvant - 4)), JSON.stringify(hV.cellules));

    etape('C3');
    /* vidage rejoue : meme resultat, rien a retirer ; sans vidage : plus rien a faire */
    const c4 = await choisirFichier(p, fichier);
    C.ok('Vidage rejoué avec le même fichier : mêmes 6 DCI et 8 liens, rien ne disparaît', c4.success && c4.vider === true && c4.vidage.dciApres === 6 && c4.vidage.dciRetirees === 0
      && c4.vidage.liensRetires === 0 && c4.vidage.produitsSansDci === 0 && c4.vidage.dciRecreees === 6, JSON.stringify(Object.assign({}, c4.vidage, { sansDci: undefined })));
    const c5 = await cocherVider(p, false);
    C.ok('Après le vidage, sans vidage : plus rien à mettre à jour', c5 && c5.aModifier === 0 && c5.aCreer === 0 && !(await boutonActif(p)), c5 && c5.aModifier);

    etape('C4');
    /* annulation : refusee si un lien a change depuis, puis complete */
    exec(`INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID, str_STATUT, dt_CREATED) VALUES ('E2EP8INTRUS', ${sqlTexte(P9.id)}, ${sqlTexte(DA.id)}, 'enable', NOW())`);
    const avantRefus = empreinteLiens() + empreinteDci();
    const r7 = await ouvrirHistoriqueEtAnnuler(p, lotV);
    C.ok('Annulation du vidage refusée si un lien a été ajouté depuis : message rouge, rien d\'écrit', !r7.o.success && /modifiés depuis/.test(await etat(p)) && await etatRouge(p)
      && empreinteLiens() + empreinteDci() === avantRefus && q('SELECT IFNULL(dt_ANNULE, "") FROM t_dci_maj_lot WHERE lg_LOT_ID = ' + sqlTexte(lotV)) === '', r7.o.msg);
    exec("DELETE FROM t_famille_dci WHERE lg_FAMILLE_DCI_ID = 'E2EP8INTRUS'");
    const r8 = await ouvrirHistoriqueEtAnnuler(p, lotV);
    C.ok('Annulation du vidage : les ' + nbDciAvant + ' DCI remises, 8 produits rétablis, 2 DCI créées retirées', r8.o.success && r8.o.vider === true && r8.o.dciRemises === nbDciAvant
      && r8.o.produitsRetablis === 8 && r8.o.dciRetirees === 2, JSON.stringify(r8.o) + ' ' + r8.duree + ' ms');
    C.ok('Bilan après annulation du vidage : liens (statut et date de création compris) et DCI exactement comme avant', empreinteLiens() === liensAvant && empreinteDci() === dciAvant, empreinteLiens() + ' / ' + liensAvant);
    C.ok('Bilan après annulation du vidage : DCI exactement comme avant le vidage, dates de création et de modification comprises', dciComplete('t_dci') === dciDebutC);
    C.ok('Annulation du vidage : P1 retrouve ses deux liens, DA désactivé et DC actif, avec leurs dates de création', q("SELECT GROUP_CONCAT(CONCAT_WS('/', lg_FAMILLE_DCI_ID, lg_DCI_ID, str_STATUT, dt_CREATED) ORDER BY lg_FAMILLE_DCI_ID) FROM t_famille_dci WHERE lg_FAMILLE_ID = " + sqlTexte(j.P1))
      === 'E2EP8L1/' + DC.id + '/enable/2026-02-20 11:00:00,E2EP8L2/' + DA.id + '/disable/2026-01-15 10:00:00');
    C.ok('Message d\'annulation du vidage', new RegExp('^Vidage annulé : les ' + nbDciAvant + ' DCI et les liens d\'avant sont remis ; 8 produit\\(s\\) rétabli\\(s\\)\\.$').test(await etat(p)), await etat(p));
    C.ok('Lot de vidage marqué annulé, plus annulable', q('SELECT CONCAT(dt_ANNULE IS NOT NULL, "|", int_PRODUITS_RETABLIS) FROM t_dci_maj_lot WHERE lg_LOT_ID = ' + sqlTexte(lotV)) === '1|8'
      && await p.evaluate((l) => { const s = Ext.ComponentQuery.query('dcionglets #historiqueDci')[0].getStore(); const r = s.getAt(s.findExact('lot', l)); return r.get('annule') !== '' && !r.get('annulable'); }, lotV));

    etape('B');
    /* B. le vrai fichier (19 304 lignes) */
    const csv = zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'donnees', 'recup_dci.csv.gz'))).toString('utf8');
    const reel = path.join(DOSSIER, 'recupDCI.csv');
    /* sans les lignes des produits qui avaient une DCI avant le test : l'annulation daterait leur lien du jour */
    const dejaLies = q(SET_SESSION + "SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', f.int_CIP, IFNULL(f.int_EAN13, ''), IFNULL(f.int_CIP2, ''), IFNULL(f.int_CIP3, ''), IFNULL(f.int_CIP4, ''), TRIM(f.str_NAME)) SEPARATOR '#@#'), '') FROM t_famille f WHERE f.lg_FAMILLE_ID IN (SELECT lg_FAMILLE_ID FROM e2e_p8_liens) AND f.lg_FAMILLE_ID <> " + sqlTexte(j.P1))
      .split('#@#').filter(Boolean).map((x) => x.split('|'));
    const codesLies = new Set(dejaLies.flatMap((x) => x.slice(0, 5)).filter(Boolean)), nomsLies = new Set(dejaLies.map((x) => sans(x[5])));
    const toutes = csv.split(/\r?\n/).slice(1).filter(Boolean).map((l) => l.split(';'));
    const lignesReelles = toutes.filter((l) => !codesLies.has(l[0]) && !codesLies.has(l[1]) && !nomsLies.has(sans(l[2].trim())));
    fs.writeFileSync(reel, '\ufeffPICODE;PSACIP;PSLIBPSLIBC;PBDCIC;DCLIB\r\n' + lignesReelles.map((l) => l.join(';')).join('\r\n') + '\r\n', 'utf8');
    console.log('Vrai fichier : ' + (toutes.length - lignesReelles.length) + ' ligne(s) retirée(s), celles des ' + dejaLies.length + ' produit(s) qui avaient une DCI avant le test');
    const t1 = Date.now();
    const b1 = await choisirFichier(p, reel);
    const dureeReel = Date.now() - t1;
    C.ok('Vrai fichier : ' + lignesReelles.length + ' lignes analysées en moins de ' + PLAFOND_APERCU_REEL / 1000 + ' s', b1.success && b1.lignes === lignesReelles.length && dureeReel < PLAFOND_APERCU_REEL, dureeReel + ' ms, ' + b1.aModifier + ' à mettre à jour');
    const sr = scriptSql(lignesReelles);
    const attR = attenduDuScript(sr);
    const attBrut = attenduDuScript(scriptSql(lignesReelles, true));
    const parEspace = [...attR.aModifier.keys()].filter((id) => !attBrut.aModifier.has(id));
    C.ok('Écart voulu avec le script brut : ' + parEspace.length + ' produit(s) reconnu(s) seulement parce qu\'un de leurs codes a une espace en bord',
      [...attBrut.aModifier.keys()].every((id) => attR.aModifier.has(id)) && (parEspace.length === 0 || Number(q('SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (' + parEspace.map(sqlTexte).join(',') + ") AND (int_CIP <> TRIM(int_CIP) OR int_EAN13 <> TRIM(int_EAN13) OR int_CIP2 <> TRIM(int_CIP2) OR int_CIP3 <> TRIM(int_CIP3) OR int_CIP4 <> TRIM(int_CIP4) OR int_CIP REGEXP '^ ' OR int_EAN13 REGEXP '^ ' OR int_CIP2 REGEXP '^ ' OR int_CIP3 REGEXP '^ ' OR int_CIP4 REGEXP '^ ')")) === parEspace.length), parEspace.join(','));
    const parId = new Map(b1.produits.map((x) => [x.id, x]));
    const ecarts = [...attR.aModifier].filter(([id, code]) => !parId.has(id) || parId.get(id).codeDci !== code).concat([...parId.keys()].filter((id) => !attR.aModifier.has(id)).map((id) => [id, 'en trop']));
    C.ok('Vrai fichier = script SQL : mêmes produits à mettre à jour et même DCI, produit par produit (' + attR.aModifier.size + ')', ecarts.length === 0 && b1.aModifier === attR.aModifier.size, JSON.stringify(ecarts.slice(0, 5)));
    C.ok('Vrai fichier = script SQL : mêmes ambigus (' + attR.ambigus.size + ')', b1.ambigus.length === attR.ambigus.size && b1.ambigus.every((x) => attR.ambigus.has(x.id)));
    C.ok('Vrai fichier = script SQL : mêmes nombres par règle', b1.regles.every((x, i) => { const r = attR.parRegle[i + 1]; return x.reconnus === r[0] && x.aModifier === r[1] && x.dejaAJour === r[2] && x.ambigus === r[3]; }), JSON.stringify(b1.regles));
    const gR = await donneesGrille(p, 'produitsDci');
    C.ok('Vrai fichier : grille paginée par 100, total = réponse', gR.total === b1.aModifier && gR.page.length === Math.min(100, b1.aModifier) && gR.toutes.length === b1.produits.length, gR.total + ' / ' + gR.page.length);
    if (b1.aModifier > 0) {
      const r4 = await appliquer(p, b1.aModifier);
      C.ok('Vrai fichier : mise à jour de ' + b1.aModifier + ' produits en moins de ' + PLAFOND_MAJ_REEL / 1000 + ' s', r4.o.success && r4.o.produits === b1.aModifier && r4.duree < PLAFOND_MAJ_REEL, r4.duree + ' ms');
      const mal = Number(q(`SELECT COUNT(*) FROM t_dci_maj_produit m WHERE m.lg_LOT_ID = ${sqlTexte(r4.o.lot)} AND (SELECT COUNT(*) FROM t_famille_dci fd WHERE fd.lg_FAMILLE_ID = m.lg_FAMILLE_ID) <> 1
        OR m.lg_LOT_ID = ${sqlTexte(r4.o.lot)} AND NOT EXISTS (SELECT 1 FROM t_famille_dci fd WHERE fd.lg_FAMILLE_ID = m.lg_FAMILLE_ID AND fd.lg_DCI_ID = m.lg_DCI_ID AND IFNULL(fd.str_STATUT, 'enable') IN ('', 'enable'))`));
      C.ok('Vrai fichier : chaque produit a une seule DCI, active, celle du fichier (vérification de votre étape 5)', mal === 0, mal);
      const aR = await choisirFichier(p, reel);
      C.ok('Vrai fichier rejoué : plus rien à mettre à jour', aR.aModifier === 0, aR.aModifier);
      const r5 = await ouvrirHistoriqueEtAnnuler(p, r4.o.lot);
      C.ok('Vrai fichier : annulation en moins de ' + PLAFOND_ANNULATION_REEL / 1000 + ' s, ' + b1.aModifier + ' produits rétablis', r5.o.success && r5.o.produitsRetablis === b1.aModifier && r5.duree < PLAFOND_ANNULATION_REEL, r5.duree + ' ms');
      C.ok('Vrai fichier : liens et DCI exactement comme avant', empreinteLiens() === liensAvant && empreinteDci() === dciAvant);

      etape('B-vidage');
      /* vidage avec le vrai fichier (le cas de la pharmacie) */
      const t3 = Date.now();
      const bv = await cocherVider(p, true);
      const dureeBv = Date.now() - t3;
      C.ok('Vrai fichier avec vidage : analyse en moins de ' + PLAFOND_APERCU_REEL / 1000 + ' s, rien de modifié', bv && bv.success && bv.vider === true && dureeBv < PLAFOND_APERCU_REEL
        && empreinteLiens() === liensAvant && empreinteDci() === dciAvant, dureeBv + ' ms, ' + (bv && bv.aModifier) + ' produits');
      const recon = b1.regles.reduce((n, x) => n + x.reconnus - x.ambigus, 0);
      C.ok('Vrai fichier avec vidage : produits mis à jour = reconnus sans ambiguïté et avec une DCI nommée (' + bv.aModifier + ' ≤ ' + recon + ')',
        bv.aModifier <= recon && bv.aModifier >= b1.aModifier && bv.vidage.liensApres === bv.aModifier && bv.produits.length === bv.aModifier, bv.aModifier + ' / ' + recon);
      const r9 = await appliquer(p, bv.aModifier, true);
      C.ok('Vrai fichier : vidage et mise à jour de ' + bv.aModifier + ' produits en moins de ' + PLAFOND_MAJ_REEL / 1000 + ' s', r9.o.success && r9.o.produits === bv.aModifier && r9.duree < PLAFOND_MAJ_REEL, r9.duree + ' ms');
      const apresV = new Map(q(SET_SESSION + "SELECT IFNULL(GROUP_CONCAT(CONCAT(fd.lg_FAMILLE_ID, '|', d.str_CODE, '|', fd.str_STATUT) SEPARATOR '#@#'), '') FROM t_famille_dci fd JOIN t_dci d USING (lg_DCI_ID)").split('#@#').filter(Boolean).map((x) => { const [f, c, s] = x.split('|'); return [f, c + '|' + s]; }));
      const ecartsV = bv.produits.filter((x) => apresV.get(x.id) !== x.codeDci + '|enable').map((x) => x.id);
      C.ok('Vrai fichier avec vidage : base = analyse, produit par produit (un lien actif vers la DCI de son code, aucun autre)', ecartsV.length === 0 && apresV.size === bv.aModifier
        && Number(q('SELECT COUNT(*) FROM t_famille_dci')) === bv.aModifier && Number(q('SELECT COUNT(*) FROM t_dci')) === bv.vidage.dciApres
        && Number(q('SELECT COUNT(*) FROM t_dci d WHERE NOT EXISTS (SELECT 1 FROM t_famille_dci fd WHERE fd.lg_DCI_ID = d.lg_DCI_ID)')) === 0, JSON.stringify(ecartsV.slice(0, 5)));
      const ecartsScript = [...attR.aModifier].filter(([id, code]) => apresV.get(id) !== code + '|enable');
      C.ok('Vrai fichier avec vidage = script SQL pour les produits qu\'il met à jour (' + attR.aModifier.size + ')', ecartsScript.length === 0, JSON.stringify(ecartsScript.slice(0, 5)));
      const r10 = await ouvrirHistoriqueEtAnnuler(p, r9.o.lot);
      C.ok('Vrai fichier : annulation du vidage en moins de ' + PLAFOND_ANNULATION_REEL / 1000 + ' s', r10.o.success && r10.o.dciRemises === nbDciAvant && r10.duree < PLAFOND_ANNULATION_REEL, r10.duree + ' ms');
      C.ok('Vrai fichier : après annulation du vidage, liens et DCI exactement comme avant', empreinteLiens() === liensAvant && empreinteDci() === dciAvant);
    }

    const fen = await fenetres(p);
    C.ok('Aucune fenêtre surgissante ouverte', fen.length === 0, fen.join(','));
    C.ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    C.ok('Parcours sans exception', false, e.message);
  } finally {
    await b.close();
    nettoyer();
    C.ok('Base rendue : liens (dt_UPDATED compris) et DCI d\'avant le test, aucun lot du test', empreinteLiens(true) === liensInitiaux && empreinteDci() === dciInitiales && Number(q('SELECT COUNT(*) FROM t_dci_maj_lot')) === lotsAvant);
    C.ok('Base rendue : déclencheur de t_famille_dci identique, aucun déclencheur d\'essai', declencheur() === declencheurAvant
      && q("SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME LIKE 'e2e%'") === '0', declencheur());
    fs.rmSync(DOSSIER, { recursive: true, force: true });
  }
  process.exit(C.bilan() ? 1 : 0);
})();
