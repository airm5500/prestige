/* GESTION DES DETAILS, 07/12 : SCRIPT MANUEL DE CORRECTION DU PAT DES FICHES DETAIL, ET SON RETOUR ARRIERE.
 *
 * outils/scripts-manuels/correction_pat_detail_2026-12-07.sql et retour_correction_pat_detail_2026-12-07.sql, lances
 * comme l'utilisateur les lancera (client mariadb, fichier en entree), sur la copie de travail laborex_v1_db.
 *  1. attendu calcule ICI, sans le SQL du script : fiches detail actives, rattachees a leur boite, PAT = PAF de la boite
 *     et PAT <> PAF ; l'apercu du script liste exactement ces fiches (CIP, PAF, PAT actuel, PAT apres) ;
 *  2. avant : ecran (Fiche article > CIP > « Détail sur l'article », champ PAT) = base, sur un echantillon de contenances
 *     variees ;
 *  3. correction : les fiches visees ont PAT = PAF ; toutes les autres fiches de t_famille sont identiques, colonne par
 *     colonne (dt_UPDATED a part) ; sur les fiches visees seul le PAT change ; une ligne d'historique par fiche
 *     corrigee, au nouveau PAT, rien d'autre ; sauvegarde = une ligne par fiche (ancien et nouveau PAT) ;
 *  4. ecran apres correction : PAT affiche = PAF pour CHAQUE fiche corrigee ;
 *  5. deuxieme execution : rien de vise, rien d'ecrit (fiches, historique, sauvegarde) ;
 *  6. retour arriere : fiches identiques a l'avant (dt_UPDATED a part), sauvegarde vide, une ligne d'historique de plus
 *     par fiche ; ecran = avant ; deuxieme execution sans effet.
 * Fin : historique ecrit par le test retire, table de sauvegarde retiree si le test l'a creee. dt_UPDATED des fiches
 * visees reste date du test (le declencheur de t_famille l'impose a chaque mise a jour).
 * Lancement seul : node src/test/e2e/details/test-correction-pat-detail-0712.js
 */
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;
const ENV_E2E = require('../outils/poste');

const DOSSIER = path.join(__dirname, '..', '..', '..', '..', 'outils', 'scripts-manuels');
/* PAT_CORRECTION : script fautif remis a l'essai (preuve que le test le prend en defaut) */
const CORRECTION = process.env.PAT_CORRECTION || path.join(DOSSIER, 'correction_pat_detail_2026-12-07.sql');
const RETOUR = path.join(DOSSIER, 'retour_correction_pat_detail_2026-12-07.sql');
const SAUVE = 'sauvegarde_pat_detail_20261207';
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');

/* le script lance comme l'utilisateur : client mariadb, fichier en entree, sortie tabulee */
const lancer = (fichier) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE], { input: fs.readFileSync(fichier), encoding: 'utf8' });
const tableExiste = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + SAUVE + "'") === '1';

/* empreinte de chaque fiche : toutes les colonnes de t_famille sauf dt_UPDATED */
const COLONNES = q("SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_famille' AND COLUMN_NAME <> 'dt_UPDATED'").split(',');
const SANS_PAT = COLONNES.filter((c) => c !== 'int_PAT');
const empreintes = (cols) => {
  const m = new Map();
  for (const l of q("SELECT lg_FAMILLE_ID, MD5(CONCAT_WS('|', " + cols.map((c) => "IFNULL(`" + c + "`, '<null>')").join(', ') + ')) FROM t_famille').split(/\r?\n/)) {
    const [id, h] = l.split('\t');
    if (id) { m.set(id, h); }
  }
  return m;
};
const differences = (a, b) => { const d = []; for (const [id, h] of a) { if (b.get(id) !== h) { d.push(id); } } for (const id of b.keys()) { if (!a.has(id)) { d.push(id); } } return d.sort(); };
/* historique ecrit depuis le debut du test sur les fiches visees (les autres fiches sont couvertes par les empreintes) */
let VISEES = [];
const historique = () => (VISEES.length ? q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_PAT) ORDER BY lg_FAMILLE_ID, int_PAT), '') FROM t_famille_history WHERE dt_CREATED >= '" + DEBUT + "' AND lg_FAMILLE_ID IN ('" + VISEES.join("','") + "')") : '');
const sauvegarde = () => (tableExiste() ? q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS(':', lg_FAMILLE_ID, int_CIP, int_PAF, ancien_PAT, nouveau_PAT, paf_boite) ORDER BY lg_FAMILLE_ID), '') FROM " + SAUVE) : 'absente');
const pat = (id) => q("SELECT int_PAT FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'");

(async () => {
  const tableAvant = tableExiste();
  ok('Préparation : table de sauvegarde absente avant le test', !tableAvant);
  /* Codex (07/12) : une sauvegarde deja presente serait consommee par le test : arret */
  if (tableAvant) { A.bilan(); process.exit(1); }
  /* 1. attendu, calcule ici a partir des fiches brutes */
  const fiches = q("SELECT d.lg_FAMILLE_ID, d.int_CIP, IFNULL(d.int_PAF, 'NULL'), IFNULL(d.int_PAT, 'NULL'), d.str_STATUT, IFNULL(d.bool_DECONDITIONNE, 'NULL'), IFNULL(b.int_PAF, 'NULL'), IFNULL(b.int_NUMBERDETAIL, 'NULL')"
    + ' FROM t_famille d LEFT JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID WHERE d.lg_FAMILLE_PARENT_ID IS NOT NULL OR d.bool_DECONDITIONNE = 1')
    .split(/\r?\n/).filter(Boolean).map((l) => { const c = l.split('\t'); return { id: c[0], cip: c[1], paf: c[2], pat: c[3], statut: c[4], deco: c[5], pafBoite: c[6], c: c[7] }; });
  const visees = fiches.filter((f) => f.deco === '1' && f.statut === 'enable' && f.pafBoite !== 'NULL' && f.paf !== 'NULL' && f.pat === f.pafBoite && f.pat !== f.paf);
  const autres = fiches.filter((f) => f.deco === '1' && f.pat !== f.paf && !visees.includes(f));
  console.log('Fiches visées : ' + visees.length + ' ; autres écarts PAT / PAF sur des détails, non touchés : ' + autres.length
    + ' (' + autres.map((f) => f.cip + ' ' + f.statut + ' PAF ' + f.paf + ' PAT ' + f.pat + ' boîte ' + f.pafBoite).join(' ; ') + ')');
  ok('Préparation : au moins une fiche visée', visees.length > 0, visees.length);
  const ids = visees.map((f) => f.id).sort();
  VISEES = ids;
  const avantTout = empreintes(COLONNES), avantSansPat = empreintes(SANS_PAT);
  const patsAvant = new Map(visees.map((f) => [f.id, f.pat]));
  /* echantillon a contenances variees pour l'ecran avant / apres retour */
  const parC = new Map(); for (const f of visees) { if (!parC.has(f.c)) { parC.set(f.c, f); } }
  const echantillon = [...parC.values()].slice(0, 6);

  let sess;
  let tableCreee = false;
  try {
    sess = await A.connecter();
    const { p } = sess;
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    await C.ouvrirEcran(p, 'famillemanager');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
    /* Fiche article > recherche du CIP > « Détail sur l'article » > valeur du champ PAT de la fenetre */
    const patEcran = async (cip) => {
      await C.vues.cliquer(p, '#rechecher');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(cip, { delay: 20 });
      const rep = p.waitForResponse((r) => /produit-search\/fiche/.test(r.url()), { timeout: 30000 }).catch(() => null);
      await p.keyboard.press('Enter');
      await rep;
      await p.waitForTimeout(1000);
      const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: cip }).first();
      await ligne.waitFor({ timeout: 30000 });
      const charge = p.waitForResponse((r) => /produit-search\/produits\//.test(r.url()), { timeout: 30000 }).catch(() => null);
      await ligne.locator('.fa-action-plus').first().click({ timeout: 10000 });
      const item = p.locator('.x-menu-item').filter({ visible: true, hasText: 'Détail sur l\'article' }).first();
      if (await item.count()) { await item.click({ timeout: 10000 }); }
      await charge;
      await p.waitForFunction(() => { const c = Ext.getCmp('int_PAT'), f = Ext.getCmp('int_PAF'); return c && f && c.up('window') && c.up('window').isVisible() && String(f.getValue() || '') !== ''; }, null, { timeout: 30000 });
      await p.waitForTimeout(300);
      const v = await p.evaluate(() => String(Ext.getCmp('int_PAT').getValue()));
      const id = await p.evaluate(() => Ext.getCmp('int_PAT').up('window').getEl().dom.id);
      await p.locator('#' + id + ' .x-tool-close').first().click();
      await p.waitForFunction(() => !Ext.getCmp('int_PAT') || !Ext.getCmp('int_PAT').up('window') || !Ext.getCmp('int_PAT').up('window').isVisible(), null, { timeout: 15000 });
      return v;
    };

    /* 2. ecran avant = base */
    const ecranAvant = [];
    for (const f of echantillon) { ecranAvant.push(f.cip + ' ' + (await patEcran(f.cip)) + '/' + f.pat); }
    ok('Avant : PAT affiché (« Détail sur l\'article ») = base, ' + echantillon.length + ' fiches de contenances ' + echantillon.map((f) => f.c).join(', '),
      ecranAvant.every((x) => { const [, v] = x.split(' '); const [e, b] = v.split('/'); return e === b; }), ecranAvant.join(' ; '));

    /* 3. correction */
    const sortie = lancer(CORRECTION);
    tableCreee = !tableAvant && tableExiste();
    const lignesApercu = sortie.split(/\r?\n/).filter((l) => /^\S+D\t/.test(l)).map((l) => l.split('\t'));
    const apercu = lignesApercu.map((c) => [c[0], c[2], c[3], c[4]].join(':')).sort();
    const apercuAttendu = visees.map((f) => [f.cip, f.paf, f.pat, f.paf].join(':')).sort();
    ok('Aperçu du script = fiches attendues (CIP, PAF, PAT actuel, PAT après), ' + visees.length + ' fiches', JSON.stringify(apercu) === JSON.stringify(apercuAttendu),
      apercu.length + ' lignes / ' + apercuAttendu.length + ' attendues');
    ok('Sortie du script : ' + visees.length + ' fiches corrigées, 0 encore visée', new RegExp('fiches_corrigees\\s+' + visees.length + '\\b').test(sortie) && /fiches_encore_visees\s+0\b/.test(sortie),
      sortie.replace(/\s+/g, ' ').slice(-120));
    const apresTout = empreintes(COLONNES), apresSansPat = empreintes(SANS_PAT);
    ok('Bilan : seules les fiches visées changent', JSON.stringify(differences(avantTout, apresTout)) === JSON.stringify(ids), differences(avantTout, apresTout).length + ' fiches changées');
    ok('Bilan : sur les fiches visées, seul le PAT change (toutes les autres colonnes identiques)', differences(avantSansPat, apresSansPat).length === 0, differences(avantSansPat, apresSansPat).join(','));
    const corriges = visees.map((f) => f.id + ':' + pat(f.id) + '/' + f.paf);
    ok('Fiches visées : PAT = PAF en base', corriges.every((x) => { const [a, b] = x.split(':')[1].split('/'); return a === b; }), corriges.filter((x) => { const [a, b] = x.split(':')[1].split('/'); return a !== b; }).join(' '));
    const histo1 = historique();
    const histoAttendu1 = visees.map((f) => f.id + ':' + f.paf).sort().join(',');
    ok('Historique : une ligne par fiche corrigée, au nouveau PAT, rien d\'autre', histo1.split(',').sort().join(',') === histoAttendu1, histo1.split(',').length + ' lignes');
    const sauv1 = sauvegarde();
    const sauvAttendue = visees.map((f) => [f.id, f.cip, f.paf, f.pat, f.paf, f.pafBoite].join(':')).sort().join(',');
    ok('Sauvegarde : une ligne par fiche (CIP, PAF, ancien PAT, nouveau PAT, PAF boîte)', sauv1 === sauvAttendue, sauv1.split(',').length + ' lignes');

    /* 4. ecran apres : chaque fiche corrigee */
    const ecranApres = [];
    for (const f of visees) { ecranApres.push([f.cip, await patEcran(f.cip), f.paf]); }
    const ko = ecranApres.filter((x) => x[1] !== x[2]);
    ok('Après : PAT affiché = PAF pour les ' + visees.length + ' fiches corrigées (rapprochement écran / base)', ko.length === 0, ko.map((x) => x.join(' ')).join(' ; '));

    /* 5. deuxieme execution */
    const sortie2 = lancer(CORRECTION);
    ok('Deuxième exécution : aucune fiche visée, rien d\'écrit (fiches, historique, sauvegarde)',
      !/^\S+D\t/m.test(sortie2) && /fiches_corrigees\s+0\b/.test(sortie2) && differences(apresTout, empreintes(COLONNES)).length === 0 && historique() === histo1 && sauvegarde() === sauv1,
      sortie2.replace(/\s+/g, ' ').slice(-100));

    /* 6. retour arriere */
    const sortie3 = lancer(RETOUR);
    ok('Retour arrière : ' + visees.length + ' fiches remises', new RegExp('fiches_remises\\s+' + visees.length + '\\b').test(sortie3), sortie3.replace(/\s+/g, ' ').slice(-120));
    const retourTout = empreintes(COLONNES);
    ok('Retour arrière : toutes les fiches identiques à l\'avant (dt_UPDATED à part)', differences(avantTout, retourTout).length === 0, differences(avantTout, retourTout).join(','));
    ok('Retour arrière : ancien PAT de chaque fiche', visees.every((f) => pat(f.id) === patsAvant.get(f.id)));
    const histo2 = historique();
    ok('Retour arrière : une ligne d\'historique de plus par fiche, à l\'ancien PAT ; sauvegarde vide',
      histo2.split(',').sort().join(',') === visees.map((f) => f.id + ':' + f.paf).concat(visees.map((f) => f.id + ':' + f.pat)).sort().join(',') && sauvegarde() === '',
      histo2.split(',').length + ' lignes / sauvegarde « ' + sauvegarde() + ' »');
    const ecranRetour = [];
    for (const f of echantillon) { ecranRetour.push([f.cip, await patEcran(f.cip), f.pat]); }
    ok('Retour arrière : écran = avant sur l\'échantillon', ecranRetour.every((x) => x[1] === x[2]), ecranRetour.map((x) => x.join(' ')).join(' ; '));
    const sortie4 = lancer(RETOUR);
    ok('Retour arrière rejoué : sans effet', /fiches_remises\s+0\b/.test(sortie4) && differences(retourTout, empreintes(COLONNES)).length === 0 && historique() === histo2,
      sortie4.replace(/\s+/g, ' ').slice(-100));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    if (sess) { await require('./commun-deconditionnement').fermer(sess.b); }
    /* filet : si le test s'est arrete entre la correction et le retour, le retour est joue */
    try { if (tableExiste() && sauvegarde() !== '') { lancer(RETOUR); } } catch (e) { ok('Retour arrière de secours', false, e.message); }
    const finTout = empreintes(COLONNES);
    exec("DELETE FROM t_famille_history WHERE dt_CREATED >= '" + DEBUT + "' AND lg_FAMILLE_ID IN ('" + ids.join("','") + "')");
    if (!tableAvant && tableExiste()) { exec('DROP TABLE ' + SAUVE); }
    ok('Fin : copie dans son état d\'origine (fiches identiques hors dt_UPDATED, historique du test retiré, table de sauvegarde retirée)',
      differences(avantTout, finTout).length === 0 && historique() === '' && tableExiste() === tableAvant, 'créée par le test : ' + tableCreee);
    /* Codex (07/12) : code de sortie non nul si un controle echoue */
    process.exit(A.bilan() ? 1 : 0);
  }
})();
