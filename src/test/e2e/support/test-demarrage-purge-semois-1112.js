/* DEMARRAGE BLOQUE : PURGE DES SUGGESTIONS PUIS SEMOIS DANS LA MEME TRANSACTION (constat du 11/12, copie leana).
 *
 * Constat : au premier demarrage du mois (SEMOIS du), avec des suggestions de plus d'un mois a purger, le demarrage
 * ne finit jamais : l'application reste en 404, « Lock wait timeout exceeded » toutes les 50 s.
 * Cause : le @PostConstruct de StartupOrchestrationService tourne dans une transaction du conteneur qui englobe tout
 * le pipeline. L'etape « Calendrier et nettoyage » y purge les suggestions anciennes ; depuis V8.4.2 (09/12) chaque
 * ligne supprimee appelle proc_indicateur_sugges, qui met a jour la fiche (t_famille) et la garde verrouillee jusqu'a la
 * validation. SEMOIS (transactions gerees par le bean, autre connexion) met ensuite a jour les memes fiches : il attend
 * une transaction suspendue qui ne sera validee qu'apres lui.
 *
 * Parcours reel, sur un domaine d'essai et sa copie :
 *  1. releve avant : date du dernier SEMOIS, indicateurs de quatre fiches, suggestions anciennes et recentes ;
 *  2. jeu d'essai marque ZZE2E : deux suggestions de plus d'un mois (statuts differents, quantites 1, 3 et 2, une fiche
 *     presente dans les deux) et une suggestion recente qui doit survivre ; SEMOIS rendu du (date du mois precedent) ;
 *  3. arret puis demarrage du domaine (le vrai chemin du demarrage) ;
 *  4. attendu : pipeline termine sous le plafond, aucune attente de verrou sur t_famille, aucun « Lock wait timeout »,
 *     purge faite (suggestions anciennes et leurs lignes retirees, recente gardee), SEMOIS fait (date du jour, fin de
 *     traitement au journal), indicateurs des fiches purgees revenus a leur valeur d'avant, application qui repond ;
 *  5. retire a la fin : jeu ZZE2E, date du dernier SEMOIS remise ; indicateurs relus egaux a ceux d'avant.
 * En cas de blocage (code avant correction), la transaction du demarrage est tuee sur la copie pour que le domaine
 * finisse de demarrer, puis le nettoyage a lieu.
 * Lancement : DB_TEST=clementine E2E_BASE_LIBRE=1 DOMAINE=domain4 DOMAINE_ADMIN=11048 BASE=http://localhost:11090/prestige
 *             node src/test/e2e/support/test-demarrage-purge-semois-1112.js
 */
const ENV_E2E = require('../outils/poste');
const D = require('./coupure-domaine-0812');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BASE_URL = (process.env.BASE || 'http://localhost:11090/prestige').replace(/\/$/, '');
const PLAFOND_MS = +(process.env.PLAFOND_MS || 30000);
const ABANDON_MS = +(process.env.ABANDON_MS || 360000);
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sNr'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const lignes = (s) => { const v = q(s); return v ? v.split('\n').map((l) => l.split('\t')) : []; };
const esc = (v) => String(v).replace(/'/g, "''");

/* verrou du domaine : un seul test d'ecran a la fois sur ce domaine */
const VERROU = path.join('D:/projet/p3', 'verrou-tests-ecran-' + D.DOMAINE);
let verrouPris = false;
async function prendre() {
  for (;;) {
    try { fs.mkdirSync(VERROU); fs.writeFileSync(path.join(VERROU, 'qui'), 'demarrage purge semois, pid ' + process.pid + ', ' + new Date().toISOString()); verrouPris = true; return; } catch (e) {
      console.log('   verrou occupe ' + VERROU + ', attente...'); await D.attendre(10000);
    }
  }
}
function lever() { if (verrouPris) { try { fs.rmSync(VERROU, { recursive: true, force: true }); } catch (e) { /* */ } verrouPris = false; } }

const MARQUE = 'ZZE2E-DPS-' + process.pid;
const S_VIEILLE1 = MARQUE + '-S1';
const S_VIEILLE2 = MARQUE + '-S2';
const S_RECENTE = MARQUE + '-S3';
const indicateurs = (ids) => {
  const m = {};
  for (const [id, st, ind] of lignes(`SELECT lg_FAMILLE_ID, IFNULL(int_ORERSTATUS,'null'), IFNULL(b_CODEINDICATEUR,'null') FROM t_famille WHERE lg_FAMILLE_ID IN (${ids.map((i) => "'" + esc(i) + "'").join(',')})`)) { m[id] = st + '/' + ind; }
  return m;
};
const cleSemois = () => q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_DAY_SEUIL_REAPPRO'");
const aujourdhui = () => q('SELECT CURDATE()');
/* attentes de verrou de la base d'essai dont la requete en attente met a jour t_famille */
const attentesFamille = () => lignes(`SELECT t.trx_mysql_thread_id, t.trx_wait_started, LEFT(t.trx_query, 90)
  FROM information_schema.innodb_trx t JOIN information_schema.processlist p ON p.id = t.trx_mysql_thread_id
  WHERE p.db = DATABASE() AND t.trx_state = 'LOCK WAIT' AND t.trx_query LIKE 'update t_famille set int_SEUIL_MIN%'`);

/* journal du domaine (server.log et fichiers tournes), sans le fichier de verrou server.log.lck que Payara tient,
 * recree et supprime au redemarrage (ENOENT, EBUSY pendant la lecture) */
function journal(depuisMs, jusquaMs) {
  const dossier = path.join(D.DOSSIER_DOMAINE, 'logs');
  const recs = [];
  for (const f of fs.readdirSync(dossier).filter((x) => /^server\.log(_|$)/.test(x)).map((x) => path.join(dossier, x))) {
    let texte = '';
    try { if (fs.statSync(f).mtimeMs < depuisMs - 1000) { continue; } texte = fs.readFileSync(f, 'latin1'); } catch (e) { continue; }
    for (const r of texte.split(/\r?\n(?=\[\d{4}-\d\d-\d\dT)/)) {
      const t = /\[timeMillis: (\d+)\]/.exec(r);
      if (t && +t[1] >= depuisMs && +t[1] <= jusquaMs) { recs.push({ t: +t[1], texte: r }); }
    }
  }
  return recs.sort((a, b) => a.t - b.t);
}

let avant = null;
let cleAvant = null;
let cleDtAvant = null;
let seuilsAvant = null;
let fiches = [];
const SENTINELLE = 987654;
const seuils = (ids) => {
  const m = {};
  for (const [id, a, b, c] of lignes(`SELECT lg_FAMILLE_ID, IFNULL(int_SEUIL_MIN,'null'), IFNULL(int_STOCK_REAPROVISONEMENT,'null'), IFNULL(int_QTE_REAPPROVISIONNEMENT,'null') FROM t_famille WHERE lg_FAMILLE_ID IN (${ids.map((i) => "'" + esc(i) + "'").join(',')})`)) { m[id] = [a, b, c]; }
  return m;
};
const sqlVal = (v) => (v === 'null' ? 'NULL' : String(+v));

async function nettoyer() {
  const essayer = (nom, f) => { try { f(); } catch (e) { console.log('NETTOYAGE A FAIRE A LA MAIN (' + nom + ') : ' + e.message); } };
  essayer('suggestions ZZE2E', () => q(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID LIKE '${MARQUE}%';
       DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID LIKE '${MARQUE}%';`));
  if (cleAvant !== null) {
    essayer('date du dernier SEMOIS', () => q(`UPDATE t_parameters SET str_VALUE = '${esc(cleAvant)}', dt_UPDATED = ${cleDtAvant === 'NULL' ? 'NULL' : "'" + esc(cleDtAvant) + "'"} WHERE str_KEY = 'KEY_DAY_SEUIL_REAPPRO'`));
  }
  if (seuilsAvant) {
    for (const id of Object.keys(seuilsAvant)) {
      const [a, b, c] = seuilsAvant[id];
      essayer('seuils ' + id, () => q(`UPDATE t_famille SET int_SEUIL_MIN = ${sqlVal(a)}, int_STOCK_REAPROVISONEMENT = ${sqlVal(b)}, int_QTE_REAPPROVISIONNEMENT = ${sqlVal(c)} WHERE lg_FAMILLE_ID = '${esc(id)}'`));
    }
  }
}

/* debloque un demarrage pris dans l'auto-blocage : la transaction du demarrage est en Sleep, verrous tenus */
function tuerTransactionDuDemarrage() {
  const t = lignes(`SELECT DISTINCT b.trx_mysql_thread_id FROM information_schema.innodb_lock_waits w
    JOIN information_schema.innodb_trx r ON r.trx_id = w.requesting_trx_id
    JOIN information_schema.innodb_trx b ON b.trx_id = w.blocking_trx_id
    JOIN information_schema.processlist p ON p.id = b.trx_mysql_thread_id
    WHERE p.db = DATABASE() AND p.command = 'Sleep' AND r.trx_query LIKE 'update t_famille set int_SEUIL_MIN%'`);
  for (const [id] of t) { try { q('KILL ' + id); } catch (e) { /* deja finie */ } }
  return t.length;
}

(async () => {
  await prendre();
  try {
    ok('Précondition : domaine en marche, pool sur la base d\'essai', D.enMarche() && D.lirePool()['property.databaseName'] === ENV_E2E.BASE,
      D.DOMAINE + ' / ' + D.lirePool()['property.databaseName'] + ' / ' + ENV_E2E.BASE);
    ok('Précondition : SEMOIS actif sur la copie', q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SEMOIS'") === '1');
    if (res.includes(false)) { throw new Error('précondition en échec : aucune écriture faite'); }
    [cleAvant, cleDtAvant] = lignes("SELECT str_VALUE, IFNULL(dt_UPDATED, 'NULL') FROM t_parameters WHERE str_KEY = 'KEY_DAY_SEUIL_REAPPRO'")[0];

    /* 1. releve avant */
    /* fiches vendues sur les trois derniers mois : SEMOIS (standard comme ABC) ecrit leur seuil, donc demande leur verrou */
    fiches = lignes(`SELECT d.lg_FAMILLE_ID FROM t_preenregistrement p
      JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
      JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
      WHERE p.str_STATUT = 'is_Closed' AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID <> '5' AND f.str_STATUT = 'enable' AND IFNULL(f.bool_CALCUL_SEUIL, 1) = 1
        AND IFNULL(f.bool_DECONDITIONNE, 0) = 0
        AND p.dt_UPDATED >= DATE_FORMAT(CURDATE() - INTERVAL 2 MONTH, '%Y-%m-01') AND p.dt_UPDATED < DATE_FORMAT(CURDATE(), '%Y-%m-01')
      GROUP BY d.lg_FAMILLE_ID ORDER BY COUNT(*) DESC, d.lg_FAMILLE_ID LIMIT 4`).map((l) => l[0]);
    ok('Précondition : quatre fiches actives non déconditionnées, calcul du seuil autorisé, vendues sur les deux mois clos précédents', fiches.length === 4, fiches.join(','));
    if (fiches.length !== 4) { throw new Error('précondition en échec : aucune écriture faite'); }
    avant = indicateurs(fiches);
    seuilsAvant = seuils(fiches.slice(0, 3));
    const recentesAvant = q(`SELECT COUNT(*) FROM t_suggestion_order WHERE DATE(dt_CREATED) >= CURDATE() - INTERVAL 1 MONTH`);
    const anciennesHorsJeu = q(`SELECT COUNT(*) FROM t_suggestion_order WHERE DATE(dt_CREATED) < CURDATE() - INTERVAL 1 MONTH`);

    /* 2. jeu d'essai : la fiche 0 est dans les deux suggestions anciennes ; la fiche 3 seulement dans la recente */
    q(`INSERT INTO t_suggestion_order(lg_SUGGESTION_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES
         ('${S_VIEILLE1}', 'is_Process', NOW() - INTERVAL 2 MONTH, NOW()),
         ('${S_VIEILLE2}', 'auto', NOW() - INTERVAL 40 DAY, NOW()),
         ('${S_RECENTE}', 'is_Process', NOW() - INTERVAL 5 DAY, NOW());
       INSERT INTO t_suggestion_order_details(lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_FAMILLE_ID, int_NUMBER, str_STATUT, dt_CREATED, dt_UPDATED) VALUES
         ('${MARQUE}-D1', '${S_VIEILLE1}', '${fiches[0]}', 1, 'is_Process', NOW(), NOW()),
         ('${MARQUE}-D2', '${S_VIEILLE1}', '${fiches[1]}', 3, 'is_Process', NOW(), NOW()),
         ('${MARQUE}-D3', '${S_VIEILLE2}', '${fiches[0]}', 2, 'auto', NOW(), NOW()),
         ('${MARQUE}-D4', '${S_VIEILLE2}', '${fiches[2]}', 2, 'auto', NOW(), NOW()),
         ('${MARQUE}-D5', '${S_RECENTE}', '${fiches[3]}', 3, 'is_Process', NOW(), NOW());
       UPDATE t_parameters SET str_VALUE = DATE_FORMAT(CURDATE() - INTERVAL 1 MONTH, '%Y-%m-01') WHERE str_KEY = 'KEY_DAY_SEUIL_REAPPRO';
       UPDATE t_famille SET int_SEUIL_MIN = ${SENTINELLE} WHERE lg_FAMILLE_ID IN ('${fiches[0]}','${fiches[1]}','${fiches[2]}');`);
    ok('Jeu d\'essai posé : 3 suggestions, 5 lignes, SEMOIS dû',
      q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID LIKE '${MARQUE}%'`) === '5' && cleSemois().slice(0, 7) !== aujourdhui().slice(0, 7),
      'SEMOIS au ' + cleSemois() + ', anciennes hors jeu ' + anciennesHorsJeu);

    /* 3. arret puis demarrage du domaine */
    await D.arreterDomaine();
    const t0 = Date.now();
    /* start-domain ne rend la main qu'une fois l'application chargee, donc apres le pipeline : il est lance sans
     * attendre, pour relever les attentes de verrou pendant le demarrage lui-meme */
    const { exec } = require('child_process');
    let lancement = '';
    const demarrage = new Promise((r) => exec('asadmin start-domain ' + D.DOMAINE, { encoding: 'utf8', timeout: ABANDON_MS + 240000 },
      (e, out) => { lancement = e ? 'start-domain en erreur : ' + String(e.message).slice(0, 160) : 'start-domain ok'; r(); }));
    let fini = 0;
    let attenteVue = [];
    let tue = 0;
    while (Date.now() - t0 < ABANDON_MS) {
      const a = attentesFamille();
      if (a.length && !attenteVue.length) { attenteVue = a; }
      if (journal(t0, Date.now() + 60000).some((r) => /\[PIPELINE-STARTUP\] Termine/.test(r.texte))) { fini = Date.now() - t0; break; }
      await D.attendre(1000);
    }
    if (!fini) {
      /* code avant correction : on debloque la copie pour que le domaine finisse de demarrer */
      tue = tuerTransactionDuDemarrage();
      for (let i = 0; i < 90 && !fini; i++) {
        if (journal(t0, Date.now() + 60000).some((r) => /\[PIPELINE-STARTUP\] Termine/.test(r.texte))) { fini = Date.now() - t0; }
        await D.attendre(2000);
      }
    }
    await demarrage;
    console.log('   ' + lancement);

    /* 4. attendus */
    const recs = journal(t0, Date.now() + 60000);
    /* duree du pipeline lui-meme (Demarrage -> Termine au journal), hors demarrage de Payara et deploiement */
    const deb = recs.find((r) => /\[PIPELINE-STARTUP\] Demarrage/.test(r.texte));
    const fin = recs.find((r) => /\[PIPELINE-STARTUP\] Termine/.test(r.texte));
    const duree = deb && fin ? fin.t - deb.t : -1;
    ok('Démarrage : pipeline terminé sous le plafond de ' + (PLAFOND_MS / 1000) + ' s, sans déblocage forcé',
      fini > 0 && duree >= 0 && duree <= PLAFOND_MS && tue === 0,
      'pipeline ' + (duree >= 0 ? (duree / 1000).toFixed(1) + ' s' : 'jamais terminé') + ', domaine prêt en ' + (fini ? (fini / 1000).toFixed(1) + ' s' : 'jamais')
      + (tue ? ', transaction du démarrage tuée (' + tue + ')' : ''));
    ok('Aucune attente de verrou sur t_famille pendant le démarrage', attenteVue.length === 0, JSON.stringify(attenteVue).slice(0, 300));
    ok('Aucun « Lock wait timeout » au journal du démarrage', !recs.some((r) => /Lock wait timeout/.test(r.texte)),
      recs.filter((r) => /Lock wait timeout/.test(r.texte)).length + ' fois');
    ok('SEMOIS fait : fin de traitement au journal', recs.some((r) => /FIN TRAITEMENT\s+SEMOIS/.test(r.texte)));
    ok('SEMOIS fait : date du dernier calcul = aujourd\'hui (relue en base)', cleSemois() === aujourdhui(), cleSemois());
    ok('Purge faite : suggestions anciennes du jeu et leurs lignes retirées',
      q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${S_VIEILLE1}','${S_VIEILLE2}')`) === '0'
      && q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN ('${S_VIEILLE1}','${S_VIEILLE2}')`) === '0');
    ok('Purge faite : plus aucune suggestion de plus d\'un mois', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE DATE(dt_CREATED) < CURDATE() - INTERVAL 1 MONTH`) === '0');
    ok('Purge limitée : suggestion récente du jeu gardée avec sa ligne, autres récentes intactes',
      q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S_RECENTE}'`) === '1'
      && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE DATE(dt_CREATED) >= CURDATE() - INTERVAL 1 MONTH`) === String(+recentesAvant + 1),
      'récentes ' + recentesAvant + ' + 1');
    const reecrits = seuils(fiches.slice(0, 3));
    ok('SEMOIS a recalculé les trois fiches purgées (seuil sentinelle ' + SENTINELLE + ' remplacé)',
      fiches.slice(0, 3).every((f) => reecrits[f] && reecrits[f][0] !== String(SENTINELLE)), JSON.stringify(reecrits));
    const apres = indicateurs(fiches);
    ok('Indicateurs des fiches purgées revenus à leur valeur d\'avant (fiches 0, 1 et 2)',
      [0, 1, 2].every((i) => apres[fiches[i]] === avant[fiches[i]]), JSON.stringify({ avant, apres }));
    ok('Application qui répond après le démarrage', await D.repond(BASE_URL));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || e.message);
  } finally {
    /* 5. nettoyage et bilan */
    await nettoyer();
    try {
      ok('Nettoyage : aucune donnée ZZE2E restante', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID LIKE '${MARQUE}%'`) === '0'
        && q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID LIKE '${MARQUE}%'`) === '0');
      if (cleAvant !== null) { ok('Nettoyage : date du dernier SEMOIS remise', cleSemois() === cleAvant, cleSemois() + ' / ' + cleAvant); }
      if (seuilsAvant) { const s2 = seuils(Object.keys(seuilsAvant)); ok('Nettoyage : seuils des trois fiches remis', Object.keys(seuilsAvant).every((f) => JSON.stringify(s2[f]) === JSON.stringify(seuilsAvant[f])), JSON.stringify(s2)); }
      if (cleAvant !== null) { ok('Nettoyage : date de modification de la clé SEMOIS remise', q("SELECT IFNULL(dt_UPDATED, 'NULL') FROM t_parameters WHERE str_KEY = 'KEY_DAY_SEUIL_REAPPRO'") === cleDtAvant); }
      if (avant) { const fin = indicateurs(fiches); ok('Bilan : indicateurs des quatre fiches égaux à ceux d\'avant', fiches.every((f) => fin[f] === avant[f]), JSON.stringify({ avant, fin })); }
    } catch (e) { ok('Bilan relu', false, e.message); }
    lever();
    const n = res.filter(Boolean).length;
    console.log(n + '/' + res.length + (n === res.length ? ' OK' : ' ECHEC'));
    process.exit(n === res.length ? 0 : 1);
  }
})();
