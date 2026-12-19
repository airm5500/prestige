/* ETAT DE L'HORLOGE : la requete des « operations futures » ne relit plus toute la table des mouvements de caisse
 * (rapport du jour du 18/12, SERVEUR : GET api/v1/horloge/etat a 8,4 s, MariaDB 8,39 s sur mvttransaction,
 * 1,33 million de lignes examinees). Cause : filtre sur createdAt, colonne sans index propre (seulement en second
 * dans l'index emplacement + createdAt), donc parcours complet a chaque appel du bandeau, sur chaque poste.
 *
 * Controles :
 *  1. la requete du service (relue dans HorlogeService.java, pour rester liee au code ; ordinal de ACHAT relu dans
 *     TypeTransaction.java) passe par un index (EXPLAIN : pas de parcours complet) ;
 *  2. meme resultat par la requete du service et par un comptage ligne par ligne qui ne peut pas utiliser d'index,
 *     pour des bornes variees : il y a 10 ans (presque toute la table), 30 jours, 1 jour, maintenant + 5 min (la
 *     borne reelle), dans un an ;
 *  3. rapprochement : operationsFutures rendu par api/v1/horloge/etat (session ouverte par la page de connexion)
 *     = le meme comptage en base, a la borne du service ;
 *  4. jeu d'essai varie (lignes marquees ZZE2E-HORLOGE, copiees d'un mouvement existant) : vente comptant a J+2,
 *     vente credit a J+10, achat a J+3 (jamais compte), entree de caisse a +1 min (dans la marge de 5 min, pas
 *     comptee) : l'ecran doit montrer exactement 2 operations de plus et le message « 2 operations de caisse sont
 *     datees » ; la requete passe toujours par l'index ;
 *  5. bilan : apres retrait du jeu d'essai, plus aucune ligne ZZE2E-HORLOGE et l'ecran revient au compte d'avant.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (sql) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--batch', '--raw', '-N', ENV_E2E.BASE, '-e', sql], { encoding: 'utf8' }).replace(/\r/g, '').trim();

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage();
  try {
    const src = fs.readFileSync(path.join(__dirname, '../../../main/java/rest/service/impl/HorlogeService.java'), 'utf8');
    const m = src.match(/createNativeQuery\("(SELECT COUNT\(\*\) FROM mvttransaction[^"]*)"\s*\+\s*"([^"]*)"\)/);
    ok('Requete des operations futures retrouvee dans HorlogeService.java', !!m, m ? m[1] + m[2] : 'introuvable');
    const enums = fs.readFileSync(path.join(__dirname, '../../../main/java/dal/enumeration/TypeTransaction.java'), 'utf8');
    const constantes = (enums.match(/enum\s+TypeTransaction\s*\{([^;]*);/) || [, ''])[1].split(/\)\s*,/).map((x) => x.trim().split('(')[0].trim());
    const achat = constantes.indexOf('ACHAT');
    ok('Ordinal de ACHAT relu dans TypeTransaction.java', achat >= 0, constantes.join(',') + ' -> ' + achat);
    const sqlService = (borne) => (m[1] + m[2]).replace('?1', "'" + borne + "'").replace('?2', String(achat));

    /* 1. plan d'execution */
    const borneReelle = q("SELECT DATE_FORMAT(NOW() + INTERVAL 5 MINUTE, '%Y-%m-%d %H:%i:%s')");
    const plan = q('EXPLAIN ' + sqlService(borneReelle)).split('\t');
    // colonnes : id select_type table type possible_keys key key_len ref rows Extra
    ok('La requete passe par un index (pas de parcours complet de mvttransaction)', plan[3] !== 'ALL' && plan[5] && plan[5] !== 'NULL',
      'type=' + plan[3] + ' cle=' + plan[5] + ' lignes estimees=' + plan[8]);

    /* 2. meme resultat que le comptage ligne par ligne */
    const total = Number(q('SELECT COUNT(*) FROM mvttransaction'));
    const bornes = ['NOW() - INTERVAL 10 YEAR', 'NOW() - INTERVAL 30 DAY', 'NOW() - INTERVAL 1 DAY', 'NOW() + INTERVAL 5 MINUTE', 'NOW() + INTERVAL 1 YEAR'];
    const ecarts = [], detail = [];
    for (const expr of bornes) {
      const bo = q(`SELECT DATE_FORMAT(${expr}, '%Y-%m-%d %H:%i:%s')`);
      const service = Number(q(sqlService(bo)));
      const brut = Number(q(`SELECT COALESCE(SUM(createdAt > '${bo}' AND typeTransaction <> ${achat}), 0) FROM mvttransaction`));
      detail.push(expr + ' : ' + service);
      if (service !== brut) ecarts.push(expr + ' : service ' + service + ' / ligne par ligne ' + brut);
    }
    ok('Meme comptage par la requete du service et ligne par ligne, 5 bornes, table de ' + total + ' lignes',
      !ecarts.length, ecarts.join(' ; ') || detail.join(' ; '));

    /* 3. rapprochement ecran / base */
    await p.goto(process.env.BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    const t0 = Date.now();
    const etat = await p.evaluate(async () => (await fetch('../api/v1/horloge/etat', { credentials: 'same-origin' })).json());
    const duree = Date.now() - t0;
    const enBase = Number(q(sqlService(borneReelle)));
    ok('Ecran = base : operationsFutures de horloge/etat = comptage en base (borne : maintenant + 5 min)',
      etat.operationsFutures !== undefined && Number(etat.operationsFutures) === enBase,
      'ecran=' + etat.operationsFutures + ' base=' + enBase + ' duree=' + duree + ' ms');

    /* 4. jeu d'essai : operations futures */
    const etatEcran = async () => p.evaluate(async () => (await fetch('../api/v1/horloge/etat', { credentials: 'same-origin' })).json());
    const avant = Number((await etatEcran()).operationsFutures);
    const modele = q("SELECT uuid FROM mvttransaction WHERE reference NOT LIKE 'ZZE2E%' ORDER BY createdAt DESC LIMIT 1");
    const lignes = [['1', 0, 'NOW() + INTERVAL 2 DAY'], ['2', 1, 'NOW() + INTERVAL 10 DAY'], ['3', achat, 'NOW() + INTERVAL 3 DAY'], ['4', constantes.indexOf('ENTREE'), 'NOW() + INTERVAL 1 MINUTE']];
    try {
      for (const [n, type, quand] of lignes) {
        q(`INSERT INTO mvttransaction (uuid, categorie, createdAt, mvtdate, pkey, reference, typeTransaction, caisse, lg_EMPLACEMENT_ID, lg_USER_ID, montant)
           SELECT 'ZZE2E-HORLOGE-${n}', categorie, ${quand}, DATE(${quand}), 'ZZE2E-HORLOGE-${n}', 'ZZE2E-HORLOGE', ${type}, caisse, lg_EMPLACEMENT_ID, lg_USER_ID, 1000 * ${n}
           FROM mvttransaction WHERE uuid = '${modele}'`);
      }
      const apres = await etatEcran();
      const borne2 = q("SELECT DATE_FORMAT(NOW() + INTERVAL 5 MINUTE, '%Y-%m-%d %H:%i:%s')");
      const enBase2 = Number(q(sqlService(borne2)));
      const msg = (apres.anomalies || []).map((a) => a.message).join(' | ');
      ok('Jeu d\'essai (comptant J+2, credit J+10, achat J+3, entree +1 min) : 2 operations de plus a l\'ecran, = base, message affiche',
        Number(apres.operationsFutures) === avant + 2 && enBase2 === avant + 2 && /2 op.rations de caisse sont dat.es/.test(msg),
        'avant=' + avant + ' ecran=' + apres.operationsFutures + ' base=' + enBase2 + ' message=' + msg);
      const plan2 = q('EXPLAIN ' + sqlService(borne2)).split('\t');
      ok('Avec des operations futures, la requete passe toujours par l\'index', plan2[3] !== 'ALL' && plan2[5] !== 'NULL', 'type=' + plan2[3] + ' cle=' + plan2[5]);
    } finally {
      q("DELETE FROM mvttransaction WHERE uuid LIKE 'ZZE2E-HORLOGE-%' AND reference = 'ZZE2E-HORLOGE'");
    }
    /* 5. bilan */
    const reste = Number(q("SELECT COUNT(*) FROM mvttransaction WHERE uuid LIKE 'ZZE2E-HORLOGE-%'"));
    const fin = Number((await etatEcran()).operationsFutures);
    ok('Bilan : jeu d\'essai retire, ecran revenu au compte d\'avant', reste === 0 && fin === avant, 'reste=' + reste + ' avant=' + avant + ' fin=' + fin);
  } catch (e) {
    ok('Deroulement du test', false, e.stack || e);
  } finally {
    await b.close();
    const f = res.filter((r) => !r.c).length;
    console.log(`\nBILAN : ${res.length - f}/${res.length}`);
    process.exit(f ? 1 : 0);
  }
})();
