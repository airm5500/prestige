/* PLAN DU 29/11, POINT 1 : balance vente / caisse et CA par emplacement sur 3 ans, « comme le menu pilotage » : les
 * mois deja passes sont calcules une fois, puis repris tant qu'aucune de leurs ventes n'a change (journal des mois
 * modifies, declencheurs de la migration V7.6.48).
 *
 * Par le vrai chemin des ecrans (Balance Vente/Caisse2 > Analyse comparative ; CA emplacement / famille), periode
 * « 3 dernieres annees » :
 *  - premier calcul, puis second (6 mois, puis 3 ans de nouveau) : memes chiffres, tranche par tranche, graphique
 *    compris ; le serveur dit combien de mois il a repris ; second calcul plus rapide (delai plafonne) ;
 *  - une vente d'un mois passe modifiee en base (reste du mouvement de caisse + 777, ligne de vente + 777 : ce que font une
 *    annulation, une ponction, une correction, quel que soit l'ecran) : le mois est relu, la tranche qui le contient
 *    change d'exactement 777, toutes les autres sont identiques ; remise en etat : chiffres d'origine ;
 *  - un libelle de rayon renomme (« * ») : le CA par zone montre le nouveau nom tout de suite ;
 *  - bilan : une vente du jour (copie d'une vente, retiree ensuite) n'ecrit rien dans le journal ; les modifications
 *    du test y ecrivent exactement les lignes attendues (mois et nombre), retirees a la fin avec le jeu d'essai ;
 *  - aucune fenetre d'erreur, aucune erreur JavaScript.
 * Variables : BASE, DB_TEST, PAYARA_DOMAINE (journal du serveur).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu } = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const DB = process.env.DB_TEST || ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '--raw', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').replace(/\n$/, '');
const LOG = ENV_E2E.JOURNAL_SERVEUR;
const DELTA = 777;
const PLAFOND_REPRISE_MS = 4000;
const DECLENCHEURS = ['t_preenregistrement_mois_ins', 't_preenregistrement_mois_upd', 't_preenregistrement_mois_del', 't_preenregistrement_detail_mois_ins',
  't_preenregistrement_detail_mois_upd', 't_preenregistrement_detail_mois_del', 'mvttransaction_mois_ins', 'mvttransaction_mois_upd', 'mvttransaction_mois_del',
  'vente_reglement_mois_ins', 'vente_reglement_mois_upd', 'vente_reglement_mois_del', 'vente_exclu_mois_ins', 'vente_exclu_mois_upd', 'vente_exclu_mois_del',
  't_type_reglement_mois_upd', 't_type_reglement_mois_del', 't_famille_mois_upd', 't_famille_mois_del', 't_zone_geographique_mois_upd', 't_famillearticle_mois_upd',
  'gamme_produit_mois_upd', 'laboratoire_mois_upd', 't_user_mois_upd'];

const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
/* une vente comptant d'il y a 14 a 20 mois, ordinaire (ni signalee, ni exclue), du magasin du compte d'essai */
const VENTE = q(`SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID
  JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID WHERE p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.imported = 0 AND m.typeTransaction = 0
  AND m.flag_id IS NULL AND IFNULL(m.flag, 0) = 0 AND m.lg_EMPLACEMENT_ID = '${EMPL}' AND u.lg_EMPLACEMENT_ID = '${EMPL}'
  AND p.dt_UPDATED BETWEEN CURDATE() - INTERVAL 20 MONTH AND CURDATE() - INTERVAL 14 MONTH
  AND p.lg_PREENREGISTREMENT_ID NOT IN (SELECT preenregistrement_id FROM vente_exclu)
  AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID
    WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID AND d.int_PRICE > 0 AND TRIM(IFNULL(z.str_LIBELLEE, '')) <> '')
  ORDER BY p.dt_UPDATED LIMIT 1`);
const JOUR_VENTE = q(`SELECT DATE(dt_UPDATED) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${VENTE}'`);
const MOIS_VENTE = JOUR_VENTE.slice(0, 7);
const LIGNE = q(`SELECT d.lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
  JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID WHERE d.lg_PREENREGISTREMENT_ID = '${VENTE}' AND d.int_PRICE > 0 AND TRIM(IFNULL(z.str_LIBELLEE, '')) <> ''
  ORDER BY d.lg_PREENREGISTREMENT_DETAIL_ID LIMIT 1`);
const [ZONE, ZONE_NOM] = q(`SELECT z.lg_ZONE_GEO_ID, z.str_LIBELLEE FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
  JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID WHERE d.lg_PREENREGISTREMENT_DETAIL_ID = '${LIGNE}'`).split('\t');
/* un autre produit du meme rayon, absent de la vente : une vente ne porte qu'une ligne par produit (un_vente_produit) */
const FAMILLE_AUTRE = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.lg_ZONE_GEO_ID = '${ZONE}'
  AND f.lg_FAMILLE_ID NOT IN (SELECT lg_FAMILLE_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${VENTE}') ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
const ZONE_ESSAI = ('E2EP1 ' + ZONE_NOM).slice(0, 40);
const journalMax = () => Number(q('SELECT IFNULL(MAX(id), 0) FROM t_journal_mois_modifie'));
const journalDepuis = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(mois, ':', n) ORDER BY mois), '') FROM (SELECT mois, COUNT(*) n FROM t_journal_mois_modifie WHERE id > ${id} GROUP BY mois) x`);
const SUFFIXE = 'E2EP1' + String(Date.now()).slice(-6);

(async () => {
  /* ------------------------------------------------ migration */
  const presents = q(`SELECT GROUP_CONCAT(TRIGGER_NAME) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME LIKE '%\\_mois\\_%'`).split(',');
  ok('Migration : journal des mois et ' + DECLENCHEURS.length + ' déclencheurs posés', q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_journal_mois_modifie'") === '1'
    && DECLENCHEURS.every((d) => presents.includes(d)), DECLENCHEURS.filter((d) => !presents.includes(d)).join(', '));
  ok('Jeu d\'essai : une vente de ' + MOIS_VENTE + ', une ligne d\'un rayon nommé', !!VENTE && !!LIGNE && !!ZONE && !!FAMILLE_AUTRE, VENTE + ' / ' + LIGNE + ' / ' + ZONE_NOM);

  /* ------------------------------------------------ bilan : une vente du jour n'ecrit rien dans le journal */
  const avantJour = journalMax();
  /* une copie de ligne existante (colonnes obligatoires remplies) ; ligne « en cours » : le declencheur d'avant
     (instantane des ventes par famille) ne s'applique qu'aux lignes cloturees modifiees */
  const cloner = (table, cle, id, ou, champs) => q(`CREATE TEMPORARY TABLE tmp_p1 AS SELECT * FROM ${table} WHERE ${ou} LIMIT 1; UPDATE tmp_p1 SET ${cle} = '${id}', ${champs};
    INSERT INTO ${table} SELECT * FROM tmp_p1; DROP TEMPORARY TABLE tmp_p1;`);
  cloner('t_preenregistrement', 'lg_PREENREGISTREMENT_ID', SUFFIXE, `lg_PREENREGISTREMENT_ID = '${VENTE}'`, `dt_UPDATED = NOW(), dt_CREATED = NOW(), str_REF = '${SUFFIXE}', str_STATUT = 'is_Process'`);
  cloner('t_preenregistrement_detail', 'lg_PREENREGISTREMENT_DETAIL_ID', SUFFIXE, `lg_PREENREGISTREMENT_DETAIL_ID = '${LIGNE}'`, `lg_PREENREGISTREMENT_ID = '${SUFFIXE}', str_STATUT = 'is_Process'`);
  q(`UPDATE t_preenregistrement SET int_PRICE = int_PRICE WHERE lg_PREENREGISTREMENT_ID = '${SUFFIXE}'; UPDATE t_preenregistrement_detail SET int_QUANTITY = int_QUANTITY WHERE lg_PREENREGISTREMENT_DETAIL_ID = '${SUFFIXE}';
    DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID = '${SUFFIXE}'; DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${SUFFIXE}';`);
  ok('Bilan : une vente du jour (création, modification, suppression) n\'écrit rien dans le journal', journalMax() === avantJour, journalDepuis(avantJour));

  /* le journal du serveur tourne (server.log_AAAA-MM-JJ...) : on lit, depuis la taille du depart, le fichier qui etait
     en cours au depart, puis ceux ecrits apres lui */
  const tailleLog = fs.existsSync(LOG) ? fs.statSync(LOG).size : 0;
  const debutLog = Date.now();
  const texteLog = () => {
    const dossier = require('path').dirname(LOG);
    const tournes = fs.existsSync(dossier) ? fs.readdirSync(dossier).filter((n) => /^server\.log_/.test(n)).map((n) => dossier + '/' + n)
      .filter((c) => fs.statSync(c).mtimeMs >= debutLog).sort((x, y) => fs.statSync(x).mtimeMs - fs.statSync(y).mtimeMs) : [];
    const fichiers = tournes.concat(fs.existsSync(LOG) ? [LOG] : []);
    return fichiers.map((c, i) => fs.readFileSync(c).slice(i === 0 ? tailleLog : 0).toString('utf8')).join('\n');
  };
  const reprisesLog = () => { const t = texteLog();
    return (t.match(/analyse de la balance : (\d+) sous-periodes, (\d+) reprises/g) || []).map((x) => x.match(/(\d+) sous-periodes, (\d+)/).slice(1).map(Number)); };
  const idDepart = journalMax();
  /* depart a froid, meme si le serveur a deja garde des mois (passage precedent) : un « * » change l'empreinte de
     toutes les periodes ; il est retire avec le reste du journal du test */
  q(`INSERT INTO t_journal_mois_modifie (mois) VALUES ('*')`);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  let modifie = { mvt: false, ligne: false, zone: false };
  try {
    const p = await (await b.newContext({ viewport: { width: 1500, height: 950 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    const sansMasque = () => p.waitForFunction(() => !Array.from(document.querySelectorAll('.x-mask')).some((m) => m.offsetParent !== null), null, { timeout: 600000, polling: 50 });
    async function choisir(requete, libelle) {
      const id = await p.evaluate((r) => Ext.ComponentQuery.query(r)[0].getId(), requete);
      await p.click('#' + id + ' .x-form-trigger');
      const l = p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: libelle }).first();
      await l.waitFor({ timeout: 10000 });
      await l.click();
    }
    const boite = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((m) => m.isVisible()).length);
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* ------------------------------------------------ balance */
    await ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2');
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs').length > 0, null, { timeout: 60000 });
    await sansMasque();
    await p.locator('.x-tab:visible').filter({ hasText: 'Analyse comparative' }).first().click();
    await sansMasque();
    async function analyse3Ans() {
      if (await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #typePeriode')[0].getRawValue()) === '3 dernières années') {
        const r6 = p.waitForResponse((r) => /balancesalecash\/analyse/.test(r.url()), { timeout: 600000 });
        await choisir('balancesalecahs #typePeriode', '6 derniers mois');
        await r6; await sansMasque();
      }
      const t0 = Date.now();
      const rep = p.waitForResponse((r) => /balancesalecash\/analyse/.test(r.url()), { timeout: 600000 });
      await choisir('balancesalecahs #typePeriode', '3 dernières années');
      const j = await (await rep).json();
      await sansMasque();
      const ms = Date.now() - t0;
      const ecran = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #grilleAnalyse')[0].getStore().getRange().map((r) => r.getData()).filter((l) => l.cle));
      return { j, ms, ecran };
    }
    const champs = (t) => { const c = Object.assign({}, t); delete c.ecart; return JSON.stringify(c); };
    const comparer = (a, b2) => a.j.data.map((t, i) => (champs(t) === champs(b2.j.data[i]) ? null : t.libelle)).filter(Boolean);

    const a1 = await analyse3Ans();
    const l1 = reprisesLog();
    ok('Balance 3 ans, premier calcul : ' + a1.j.data.length + ' tranches à l\'écran, aucun mois repris', a1.j.success && a1.j.data.length >= 3 && a1.ecran.length === a1.j.data.length
      && l1.length >= 1 && l1[l1.length - 1][1] === 0, a1.ms + ' ms, journal ' + JSON.stringify(l1));
    const a2 = await analyse3Ans();
    const l2 = reprisesLog();
    const [sous, reprises] = l2[l2.length - 1] || [0, 0];
    ok('Balance 3 ans, second calcul : mêmes chiffres, tranche par tranche, et même graphique', comparer(a1, a2).length === 0
      && JSON.stringify(a1.j.graphique) === JSON.stringify(a2.j.graphique), comparer(a1, a2).join(', '));
    ok('Balance 3 ans, second calcul : les mois passés repris (' + reprises + ' sur ' + sous + '), seul le mois en cours (et le précédent) relu',
      reprises >= sous - 2 && reprises >= 30, JSON.stringify(l2.slice(-1)));
    ok('Balance 3 ans, second calcul sous ' + PLAFOND_REPRISE_MS + ' ms et plus rapide que le premier', a2.ms < PLAFOND_REPRISE_MS && a2.ms < a1.ms, a1.ms + ' ms puis ' + a2.ms + ' ms');

    /* une vente du mois passe modifiee : seul son mois est relu */
    const trancheDe = (a) => a.j.data.findIndex((t) => t.debut <= JOUR_VENTE && JOUR_VENTE <= t.fin);
    q(`UPDATE mvttransaction SET montantRestant = montantRestant + ${DELTA} WHERE pkey = '${VENTE}'`);
    modifie.mvt = true;
    const a3 = await analyse3Ans();
    const l3 = reprisesLog();
    const it = trancheDe(a3);
    /* la tranche qui suit la tranche modifiee a son taux d'evolution calcule sur elle : seul celui du differe bouge */
    const sansEvolDiff = (t) => { const c = JSON.parse(champs(t)); if (c.evolutions) { delete c.evolutions.montantDiff; } return JSON.stringify(c); };
    const autres = a3.j.data.filter((t, i) => i !== it && (i === it + 1 ? sansEvolDiff(t) !== sansEvolDiff(a1.j.data[i]) : champs(t) !== champs(a1.j.data[i])))
      .map((t) => t.libelle);
    ok('Vente de ' + MOIS_VENTE + ' modifiée (+' + DELTA + ') : la tranche ' + (a3.j.data[it] || {}).libelle + ' change d\'exactement ' + DELTA + ' (différé)',
      it >= 0 && Number(a3.j.data[it].montantDiff) - Number(a1.j.data[it].montantDiff) === DELTA, it >= 0 ? a1.j.data[it].montantDiff + ' → ' + a3.j.data[it].montantDiff : 'tranche introuvable');
    ok('… les autres tranches sont identiques, et un seul mois de plus est relu', autres.length === 0 && (l3[l3.length - 1] || [])[1] === reprises - 1, 'autres ' + autres.join(', ') + ' ; ' + JSON.stringify(l3.slice(-1)));
    q(`UPDATE mvttransaction SET montantRestant = montantRestant - ${DELTA} WHERE pkey = '${VENTE}'`);
    modifie.mvt = false;
    const a4 = await analyse3Ans();
    ok('Remise en état : chiffres d\'origine', comparer(a1, a4).length === 0, comparer(a1, a4).join(', '));
    ok('Balance : aucune fenêtre d\'erreur', (await boite()) === 0);

    /* ------------------------------------------------ CA par emplacement, par zone */
    await ouvrirMenu(p, 'ANALYSE DE GESTION', 'Analyse du CA par emplacement et famille');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cazonegeomanager').length > 0, null, { timeout: 60000 });
    await sansMasque();
    if (await p.evaluate(() => Ext.ComponentQuery.query('cazonegeomanager #regroupement')[0].getRawValue()) !== 'Par zone géographique') {
      const r0 = p.waitForResponse((r) => /\/api\/v1\/ca-zone-geo\?/.test(r.url()), { timeout: 600000 });
      await choisir('cazonegeomanager #regroupement', 'Par zone géographique');
      await r0; await sansMasque();
    }
    async function ca3Ans() {
      if (await p.evaluate(() => Ext.ComponentQuery.query('cazonegeomanager #typePeriode')[0].getRawValue()) === '3 dernières années') {
        const r6 = p.waitForResponse((r) => /\/api\/v1\/ca-zone-geo\?/.test(r.url()), { timeout: 600000 });
        await choisir('cazonegeomanager #typePeriode', '6 derniers mois');
        await r6; await sansMasque();
      }
      const t0 = Date.now();
      const rep = p.waitForResponse((r) => /\/api\/v1\/ca-zone-geo\?/.test(r.url()), { timeout: 600000 });
      await choisir('cazonegeomanager #typePeriode', '3 dernières années');
      const j = await (await rep).json();
      await sansMasque();
      const ecran = await p.evaluate(() => Ext.ComponentQuery.query('cazonegeomanager #grille')[0].getStore().getRange().map((r) => r.getData()));
      return { j, ms: Date.now() - t0, ecran };
    }
    const lignesCa = (c) => c.j.data.map((l) => JSON.stringify(l)).sort();
    const memeCa = (a, b2) => JSON.stringify(lignesCa(a)) === JSON.stringify(lignesCa(b2)) && JSON.stringify(a.j.tranches) === JSON.stringify(b2.j.tranches);
    const c1 = await ca3Ans();
    const c2 = await ca3Ans();
    ok('CA par zone, 3 ans : second calcul = premier, ligne par ligne (' + c1.j.data.length + ' zones), écran = réponse', c1.j.success && c1.j.data.length > 0 && memeCa(c1, c2)
      && c2.ecran.length === c2.j.data.length, c1.ms + ' ms puis ' + c2.ms + ' ms');
    ok('CA par zone, 3 ans : second calcul sous ' + PLAFOND_REPRISE_MS + ' ms', c2.ms < PLAFOND_REPRISE_MS, c2.ms + ' ms');

    /* une ligne de 777 ajoutee a la vente ancienne (autre produit du meme rayon, sans remise), retiree ensuite */
    cloner('t_preenregistrement_detail', 'lg_PREENREGISTREMENT_DETAIL_ID', SUFFIXE + 'L', `lg_PREENREGISTREMENT_DETAIL_ID = '${LIGNE}'`, `lg_FAMILLE_ID = '${FAMILLE_AUTRE}', int_PRICE = ${DELTA}, int_PRICE_REMISE = 0`);
    modifie.ligne = true;
    const c3 = await ca3Ans();
    const cle = (c1.j.tranches.find((t) => t.debut <= JOUR_VENTE && JOUR_VENTE <= t.fin) || {}).cle;
    const zAvant = c1.j.data.find((l) => l.zoneId === ZONE), zApres = c3.j.data.find((l) => l.zoneId === ZONE);
    const autresCa = c3.j.data.filter((l) => l.zoneId !== ZONE).map((l) => JSON.stringify(l)).filter((s) => !c1.j.data.some((x) => JSON.stringify(x) === s));
    ok('Ligne de ' + DELTA + ' ajoutée à une vente de ' + MOIS_VENTE + ' : le rayon « ' + ZONE_NOM + ' » change d\'exactement ' + DELTA + ' (total et tranche)',
      !!zAvant && !!zApres && !!cle && zApres.total - zAvant.total === DELTA && zApres['t_' + cle] - zAvant['t_' + cle] === DELTA,
      zAvant && zApres ? zAvant.total + ' → ' + zApres.total + ', tranche ' + cle : 'rayon introuvable');
    ok('… les autres rayons sont identiques', autresCa.length === 0, autresCa.slice(0, 2).join(' | '));
    q(`DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID = '${SUFFIXE}L'`);
    modifie.ligne = false;

    /* « * » : un rayon renomme se voit tout de suite, sur 3 ans */
    q(`UPDATE t_zone_geographique SET str_LIBELLEE = '${ZONE_ESSAI.replace(/'/g, "''")}' WHERE lg_ZONE_GEO_ID = '${ZONE}'`);
    modifie.zone = true;
    const c4 = await ca3Ans();
    ok('Rayon renommé : le CA par zone sur 3 ans montre le nouveau nom, à l\'écran', c4.ecran.some((l) => l.zoneId === ZONE && l.zone === ZONE_ESSAI),
      JSON.stringify((c4.ecran.find((l) => l.zoneId === ZONE) || {}).zone));
    q(`UPDATE t_zone_geographique SET str_LIBELLEE = '${ZONE_NOM.replace(/'/g, "''")}' WHERE lg_ZONE_GEO_ID = '${ZONE}'`);
    modifie.zone = false;
    const c5 = await ca3Ans();
    ok('Remise en état : CA d\'origine, ligne par ligne', memeCa(c1, c5));
    ok('CA : aucune fenêtre d\'erreur', (await boite()) === 0);

    /* bilan du journal : exactement les lignes attendues */
    const ecrit = journalDepuis(idDepart);
    /* caisse : 2 mises a jour x (mois du mouvement + mois de la vente) ; ligne : ajout + retrait ; rayon : 2 x « * » ; depart a froid : 1 x « * » */
    ok('Bilan : journal = ' + MOIS_VENTE + ' 6 fois (caisse 2 × 2, ligne ajoutée puis retirée), « * » 3 fois (départ à froid, rayon renommé puis remis), rien d\'autre', ecrit === '*:3,' + MOIS_VENTE + ':6', ecrit);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    if (modifie.mvt) { q(`UPDATE mvttransaction SET montantRestant = montantRestant - ${DELTA} WHERE pkey = '${VENTE}'`); }
    q(`DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID = '${SUFFIXE}L'`);

    if (modifie.zone) { q(`UPDATE t_zone_geographique SET str_LIBELLEE = '${ZONE_NOM.replace(/'/g, "''")}' WHERE lg_ZONE_GEO_ID = '${ZONE}'`); }
    q(`DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID = '${SUFFIXE}'; DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${SUFFIXE}';`);
    /* les lignes du journal ecrites par le test : les donnees sont remises, leurs mois seront simplement relus */
    q(`DELETE FROM t_journal_mois_modifie WHERE id > ${avantJour}`);
    ok('Jeu d\'essai retiré : vente remise, rayon renommé à l\'origine, journal du test retiré', q(`SELECT str_LIBELLEE FROM t_zone_geographique WHERE lg_ZONE_GEO_ID = '${ZONE}'`) === ZONE_NOM
      && q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${SUFFIXE}'`) === '0' && journalMax() === avantJour);
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
