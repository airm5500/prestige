/* ETAT DE L'HORLOGE : le comptage des « operations futures » ne relit plus toute la table des mouvements de caisse
 * (rapport du jour du 18/12, SERVEUR : GET api/v1/horloge/etat a 8,4 s, MariaDB 8,39 s sur mvttransaction,
 * 1,33 million de lignes examinees). Cause : filtre sur createdAt seul, colonne indexee seulement en second derriere
 * l'emplacement (indexMvtEmplCreatedAt). Correction : comptage emplacement par emplacement, sans nouvel index (un
 * index sur createdAt seul faisait basculer la liste de caisse sur un mois vers une lecture de tout l'emplacement).
 *
 * Controles :
 *  1. les deux requetes du service (relues dans HorlogeService.java ; ordinaux relus dans TypeTransaction.java) :
 *     liste des emplacements par saut d'index, puis pour chaque emplacement une plage de indexMvtEmplCreatedAt ;
 *  2. meme resultat par le calcul du service et par un comptage ligne par ligne, pour des bornes variees : il y a
 *     10 ans (presque toute la table), 30 jours, 1 jour, maintenant + 5 min (la borne reelle), dans un an ;
 *  2b. coherence : 300 bornes tirees au hasard (graine fixe 20261219) entre le plus ancien et le plus recent mouvement,
 *     a la seconde pres : somme par emplacement = comptage ligne par ligne, en une seule requete par borne et par mode ;
 *  3. garde-fou : la liste de caisse sur un mois garde sa lecture par plage (pas d'index qui la fasse basculer) ;
 *  4. requetes reellement envoyees par le serveur pendant l'appel (journal general de MariaDB, active le temps de
 *     l'appel, filtre sur mvttransaction, vide ensuite) : plus aucun comptage sur createdAt sans emplacement ;
 *  4b. rapprochement : operationsFutures rendu par api/v1/horloge/etat (session ouverte par la page de connexion,
 *     reponse JSON lue ; le rendu du bandeau n'est pas controle ici) = le meme calcul en base, sans operation proche
 *     du seuil (sinon l'ecart entre l'horloge du service et celle de MariaDB rendrait la comparaison ambigue) ;
 *  5. jeu d'essai varie (lignes marquees ZZE2E-HORLOGE-<execution>, copiees d'un mouvement existant) : vente comptant
 *     a J+2, vente credit a J+10, achat a J+3 (jamais compte), entree de caisse a +1 min (dans la marge de 5 min, pas
 *     comptee), et vente comptant a J+5 sur un second emplacement d'essai (copie du premier, statut desactive) : la
 *     reponse doit compter exactement 3 operations de plus, message FUTUR avec ce total ;
 *  6. bilan : apres retrait du jeu d'essai (mouvements et emplacement), plus aucune de ses lignes et la reponse revient au compte d'avant.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (sql) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--batch', '--raw', '-N', ENV_E2E.BASE, '-e', sql], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const plan = (sql) => q('EXPLAIN ' + sql).split('\n').map((l) => l.split('\t'));
// colonnes d'EXPLAIN : id select_type table type possible_keys key key_len ref rows Extra

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage();
  let liste = null, marque = null, emplEssai = null;
  try {
    const src = fs.readFileSync(path.join(__dirname, '../../../main/java/rest/service/impl/HorlogeService.java'), 'utf8');
    const mE = src.match(/createNativeQuery\("(SELECT DISTINCT lg_EMPLACEMENT_ID FROM mvttransaction)"\)/);
    const mC = src.match(/createNativeQuery\("(SELECT COUNT\(\*\) FROM mvttransaction WHERE lg_EMPLACEMENT_ID = \?1)"\s*\+\s*"([^"]*)"\)/);
    ok('Requetes du service retrouvees dans HorlogeService.java (liste des emplacements, comptage par emplacement)', !!(mE && mC),
      mE && mC ? mE[1] + ' ; ' + mC[1] + mC[2] : 'introuvables');
    const enums = fs.readFileSync(path.join(__dirname, '../../../main/java/dal/enumeration/TypeTransaction.java'), 'utf8');
    const constantes = (enums.match(/enum\s+TypeTransaction\s*\{([^;]*);/) || [, ''])[1].split(/\)\s*,/).map((x) => x.trim().split('(')[0].trim());
    const achat = constantes.indexOf('ACHAT');
    ok('Ordinal de ACHAT relu dans TypeTransaction.java', achat >= 0, constantes.join(',') + ' -> ' + achat);
    const sqlParEmplacement = (e, borne) => (mC[1] + mC[2]).replace('?1', "'" + e + "'").replace('?2', "'" + borne + "'").replace('?3', String(achat));
    const emplacements = () => q(mE[1]).split('\n').filter(Boolean);
    const service = (borne) => emplacements().reduce((t, e) => t + Number(q(sqlParEmplacement(e, borne))), 0);
    const maintenantPlus5 = () => q("SELECT DATE_FORMAT(NOW() + INTERVAL 5 MINUTE, '%Y-%m-%d %H:%i:%s')");

    /* 1. plans d'execution */
    const pe = plan(mE[1])[0];
    ok('Liste des emplacements lue par saut d\'index (pas de parcours de la table)', /Using index for group-by/.test(pe[9] || ''), 'type=' + pe[3] + ' cle=' + pe[5] + ' ' + pe[9]);
    const borneReelle = maintenantPlus5();
    const plans = emplacements().map((e) => { const r = plan(sqlParEmplacement(e, borneReelle))[0]; return e + ':' + r[3] + '/' + r[5] + '/' + r[8]; });
    ok('Comptage de chaque emplacement par plage de indexMvtEmplCreatedAt (borne reelle)', plans.length > 0 && plans.every((x) => /:range\/indexMvtEmplCreatedAt\//.test(x)), plans.join(' ; '));

    /* 2. meme resultat que le comptage ligne par ligne */
    const total = Number(q('SELECT COUNT(*) FROM mvttransaction'));
    const bornes = ['NOW() - INTERVAL 10 YEAR', 'NOW() - INTERVAL 30 DAY', 'NOW() - INTERVAL 1 DAY', 'NOW() + INTERVAL 5 MINUTE', 'NOW() + INTERVAL 1 YEAR'];
    const ecarts = [], detail = [];
    for (const expr of bornes) {
      const bo = q(`SELECT DATE_FORMAT(${expr}, '%Y-%m-%d %H:%i:%s')`);
      const s = service(bo);
      const brut = Number(q(`SELECT COALESCE(SUM(createdAt > '${bo}' AND typeTransaction <> ${achat}), 0) FROM mvttransaction`));
      detail.push(expr + ' : ' + s);
      if (s !== brut) ecarts.push(expr + ' : service ' + s + ' / ligne par ligne ' + brut);
    }
    ok('Meme comptage par le calcul du service et ligne par ligne, 5 bornes, table de ' + total + ' lignes', !ecarts.length, ecarts.join(' ; ') || detail.join(' ; '));

    /* 2b. coherence sur 300 bornes tirees au hasard, graine fixe */
    const [tMin, tMax] = q('SELECT UNIX_TIMESTAMP(MIN(createdAt)), UNIX_TIMESTAMP(MAX(createdAt)) FROM mvttransaction').split('\t').map(Number);
    let graine = 20261219;
    const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
    const tirees = Array.from({ length: 300 }, () => Math.floor(tMin - 86400 + hasard() * (tMax - tMin + 2 * 86400)));
    const parEmpl = tirees.map((t) => `(SELECT COALESCE(SUM(c), 0) FROM (SELECT (SELECT COUNT(*) FROM mvttransaction m WHERE m.lg_EMPLACEMENT_ID = d.e`
      + ` AND m.createdAt > FROM_UNIXTIME(${t}) AND m.typeTransaction <> ${achat}) c FROM (${mE[1].replace('SELECT DISTINCT lg_EMPLACEMENT_ID', 'SELECT DISTINCT lg_EMPLACEMENT_ID AS e')}) d) x)`);
    const parLigne = tirees.map((t) => `SUM(createdAt > FROM_UNIXTIME(${t}) AND typeTransaction <> ${achat})`);
    const a = [], bb = [];
    for (let i = 0; i < tirees.length; i += 50) {
      a.push(...q('SELECT ' + parEmpl.slice(i, i + 50).join(', ')).split('\t').map(Number));
      bb.push(...q('SELECT ' + parLigne.slice(i, i + 50).join(', ') + ' FROM mvttransaction').split('\t').map(Number));
    }
    const diff = tirees.map((t, i) => (a[i] !== bb[i] ? t + ':' + a[i] + '/' + bb[i] : null)).filter(Boolean);
    ok('Coherence : 300 bornes au hasard (graine 20261219), somme par emplacement = comptage ligne par ligne', a.length === 300 && !diff.length,
      diff.slice(0, 5).join(' ; ') || 'min=' + Math.min(...a) + ' max=' + Math.max(...a) + ' (' + new Set(a).size + ' valeurs distinctes)');

    /* 3. garde-fou : liste de caisse sur un mois (requete de ListCaisseServiceImpl, relevee au journal general) */
    const pl = emplacements().map((e) => {
      const r = plan(`select count(m.uuid) from MvtTransaction m where m.lg_EMPLACEMENT_ID='${e}' and m.typeTransaction<>${achat}
        and (m.createdAt between DATE_FORMAT(NOW() - INTERVAL 30 DAY, '%Y-%m-%d 00:00:00') and DATE_FORMAT(NOW(), '%Y-%m-%d 23:59:00'))`)[0];
      return e + ':' + r[3] + '/' + r[5];
    });
    ok('Liste de caisse sur un mois : toujours une plage de indexMvtEmplCreatedAt (aucun index ne la fait basculer)', pl.every((x) => /:range\/indexMvtEmplCreatedAt$/.test(x)), pl.join(' ; '));

    /* 4. rapprochement reponse / base */
    await p.goto(process.env.BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    const etatEcran = async () => p.evaluate(async () => (await fetch('../api/v1/horloge/etat', { credentials: 'same-origin' })).json());
    const proches = Number(q(`SELECT COUNT(*) FROM mvttransaction WHERE createdAt BETWEEN NOW() - INTERVAL 10 MINUTE AND NOW() + INTERVAL 15 MINUTE AND typeTransaction <> ${achat}`));
    ok('Aucune operation proche du seuil (de -10 a +15 min) : le rapprochement ne depend pas de l\'ecart entre les horloges', proches === 0, 'proches=' + proches);
    /* requetes reellement executees par le serveur deploye (pas seulement celles du source) */
    const journalAvant = q("SELECT @@general_log, @@log_output").split('\t');
    let envoyees = [];
    try {
      q("SET GLOBAL log_output = 'TABLE'"); q('TRUNCATE mysql.general_log'); q('SET GLOBAL general_log = 1');
      await etatEcran();
    } finally {
      q('SET GLOBAL general_log = ' + journalAvant[0]); q("SET GLOBAL log_output = '" + journalAvant[1] + "'");
      envoyees = q("SELECT DISTINCT CONVERT(argument USING utf8mb4) FROM mysql.general_log WHERE command_type IN ('Query','Execute')"
        + " AND argument LIKE '%mvttransaction%' AND argument LIKE '%createdAt >%'").split('\n').filter(Boolean);
      q('TRUNCATE mysql.general_log');
    }
    const sansEmplacement = envoyees.filter((x) => !/lg_EMPLACEMENT_ID\s*=/.test(x));
    ok('Serveur deploye : le comptage envoye a MariaDB porte sur un emplacement (aucun comptage sur createdAt seul)',
      envoyees.length > 0 && !sansEmplacement.length, (sansEmplacement.length ? 'sans emplacement : ' + sansEmplacement.join(' | ') : envoyees.join(' | ')) || 'aucune requete relevee');
    const t0 = Date.now();
    const etat = await etatEcran();
    const duree = Date.now() - t0;
    const enBase = service(maintenantPlus5());
    ok('Reponse = base : operationsFutures de horloge/etat = calcul en base (borne : maintenant + 5 min)',
      etat.operationsFutures !== undefined && Number(etat.operationsFutures) === enBase, 'api=' + etat.operationsFutures + ' base=' + enBase + ' duree=' + duree + ' ms');

    /* 5. jeu d'essai : operations futures */
    const avant = Number((await etatEcran()).operationsFutures);
    const modele = q("SELECT uuid FROM mvttransaction WHERE reference NOT LIKE 'ZZE2E%' ORDER BY createdAt DESC LIMIT 1");
    ok('Mouvement modele trouve pour copier caisse, emplacement et utilisateur', !!modele, modele);
    marque = 'ZZE2E-HORLOGE-' + Date.now().toString(36);
    const ids = ['1', '2', '3', '4', '5'].map((n) => marque + '-' + n);
    emplEssai = marque + '-E';
    liste = ids.map((x) => "'" + x + "'").join(',');
    const lignes = [[ids[0], constantes.indexOf('VENTE_COMPTANT'), 'NOW() + INTERVAL 2 DAY'], [ids[1], constantes.indexOf('VENTE_CREDIT'), 'NOW() + INTERVAL 10 DAY'],
      [ids[2], achat, 'NOW() + INTERVAL 3 DAY'], [ids[3], constantes.indexOf('ENTREE'), 'NOW() + INTERVAL 1 MINUTE'],
      [ids[4], constantes.indexOf('VENTE_COMPTANT'), 'NOW() + INTERVAL 5 DAY', emplEssai]];
    try {
      q(`INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, lg_TYPEDEPOT_ID, str_NAME, str_DESCRIPTION, str_STATUT)
         SELECT '${emplEssai}', lg_COMPTE_CLIENT_ID, lg_TYPEDEPOT_ID, '${emplEssai}', '${emplEssai}', 'disable'
         FROM t_emplacement WHERE lg_EMPLACEMENT_ID = (SELECT lg_EMPLACEMENT_ID FROM mvttransaction WHERE uuid = '${modele}')`);
      for (const [id, type, quand, empl] of lignes) {
        q(`INSERT INTO mvttransaction (uuid, categorie, createdAt, mvtdate, pkey, reference, typeTransaction, caisse, lg_EMPLACEMENT_ID, lg_USER_ID, montant)
           SELECT '${id}', categorie, ${quand}, DATE(${quand}), '${id}', '${marque}', ${type}, caisse, ${empl ? "'" + empl + "'" : 'lg_EMPLACEMENT_ID'}, lg_USER_ID, 1000
           FROM mvttransaction WHERE uuid = '${modele}'`);
      }
      const inserees = Number(q(`SELECT COUNT(*) FROM mvttransaction WHERE uuid IN (${liste}) AND reference = '${marque}'`));
      const nbEmpl = emplacements().length;
      ok('Les 5 mouvements du jeu d\'essai sont bien inseres, sur 2 emplacements', inserees === 5 && nbEmpl >= 2, 'inserees=' + inserees + ' emplacements=' + nbEmpl);
      const apres = await etatEcran();
      const borne2 = maintenantPlus5();
      const enBase2 = service(borne2);
      const msg = (apres.anomalies || []).filter((a) => a.code === 'FUTUR').map((a) => a.message).join(' | ');
      const attendu = avant + 3;
      ok('Jeu d\'essai (comptant J+2, credit J+10, achat J+3, entree +1 min, comptant J+5 sur un 2e emplacement) : 3 operations de plus dans la reponse de horloge/etat, = base, message FUTUR avec le total',
        Number(apres.operationsFutures) === attendu && enBase2 === attendu && msg.startsWith(attendu + (attendu > 1 ? ' opérations de caisse sont datées' : ' opération de caisse est datée')),
        'avant=' + avant + ' api=' + apres.operationsFutures + ' base=' + enBase2 + ' message=' + msg);
      /* un emplacement minuscule (l'emplacement d'essai : 1 ligne) peut etre lu par sa cle ; au-dela de 1 000 mouvements,
         seule une plage (emplacement, createdAt) est admise ; jamais de parcours complet */
      const plans2 = emplacements().map((e) => {
        const r = plan(sqlParEmplacement(e, borne2))[0], n = Number(q(`SELECT COUNT(*) FROM mvttransaction WHERE lg_EMPLACEMENT_ID = '${e}'`));
        return { t: e + ' (' + n + ' mvts):' + r[3] + '/' + r[5], bon: r[3] !== 'ALL' && r[5] !== 'NULL' && (n <= 1000 || (r[3] === 'range' && r[5] === 'indexMvtEmplCreatedAt')) };
      });
      ok('Avec des operations futures sur 2 emplacements : aucun parcours complet, plage de indexMvtEmplCreatedAt au-dela de 1 000 mouvements',
        plans2.every((x) => x.bon), plans2.map((x) => x.t).join(' ; '));
    } finally {
      q(`DELETE FROM mvttransaction WHERE uuid IN (${liste}) AND reference = '${marque}'`);
      q(`DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${emplEssai}' AND str_NAME = '${emplEssai}'`);
    }
    /* 6. bilan */
    const reste = Number(q(`SELECT COUNT(*) FROM mvttransaction WHERE uuid IN (${liste}) OR reference = '${marque}'`))
      + Number(q(`SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${emplEssai}'`));
    const fin = Number((await etatEcran()).operationsFutures);
    ok('Bilan : jeu d\'essai retire, reponse revenue au compte d\'avant', reste === 0 && fin === avant, 'reste=' + reste + ' avant=' + avant + ' fin=' + fin);
  } catch (e) {
    ok('Deroulement du test', false, e.stack || e);
  } finally {
    await b.close();
    const f = res.filter((r) => !r.c).length;
    console.log(`\nBILAN : ${res.length - f}/${res.length}`);
    process.exit(f ? 1 : 0);
  }
})();
