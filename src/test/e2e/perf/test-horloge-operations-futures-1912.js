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
 *  2b. coherence : 300 bornes tirees au hasard (graine fixe 20261219) entre le plus ancien et le plus recent mouvement :
 *     somme par emplacement = comptage ligne par ligne (requete de controle, pas celle du service) ;
 *  2c. bornes serrees : une seconde avant, exactement a, une seconde apres chacun des 20 derniers mouvements, par les
 *     requetes memes du service ;
 *  3. garde-fou : la liste de caisse sur un mois garde sa lecture par plage (pas d'index qui la fasse basculer) ;
 *  4. rapprochement : operationsFutures rendu par api/v1/horloge/etat (session ouverte par la page de connexion,
 *     reponse JSON lue ; le rendu du bandeau n'est pas controle ici) = le meme calcul en base, sans operation proche
 *     du seuil (sinon l'ecart entre l'horloge du service et celle de MariaDB rendrait la comparaison ambigue) ;
 *  5. jeu d'essai varie (lignes marquees ZZE2E-HORLOGE-<execution>, copiees d'un mouvement existant) : vente comptant
 *     a J+2, vente credit a J+10, achat a J+3 (jamais compte), entree de caisse a +1 min (dans la marge de 5 min, pas
 *     comptee), et vente comptant a J+5 sur un second emplacement d'essai (copie du premier, statut desactive) : la
 *     reponse doit compter exactement 3 operations de plus, message FUTUR avec ce total ; requetes reellement envoyees
 *     par le serveur pendant cet appel (journal general dans un fichier propre au test, active le temps de l'appel puis
 *     supprime ; refuse si le journal est deja actif) : liste des emplacements, un comptage par emplacement (les deux),
 *     aucun comptage sur createdAt sans emplacement ; bornes serrees autour des mouvements d'essai ;
 *  6. bilan : apres retrait du jeu d'essai (mouvements et emplacement), plus aucune de ses lignes et la reponse revient au compte d'avant.
 */
const { chromium } = require('playwright-core');
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 500) + ']' : '')); }
/* toute lecture (SELECT, EXPLAIN) doit rendre quelque chose : une sortie vide (constatee juste apres un deploiement, le
   19/12) est relancee jusqu'a deux fois, avec sa sortie d'erreur, et comptee au bilan ; jamais prise pour une valeur */
const relances = [];
function q(sql) {
  const lecture = /^\s*(SELECT|EXPLAIN)/i.test(sql);
  for (let i = 0; i < 3; i++) {
    const r = spawnSync('mariadb', [...ENV_E2E.MARIADB, '--batch', '--raw', '-N', ENV_E2E.BASE, '-e', sql], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error('mariadb code ' + r.status + ' : ' + (r.stderr || '').slice(0, 300));
    const out = (r.stdout || '').replace(/\r/g, '').trim();
    if (!lecture || out !== '') return out;
    relances.push('vide (code ' + r.status + ', erreur ' + JSON.stringify((r.stderr || '').slice(0, 120)) + ') <- ' + sql.replace(/\s+/g, ' ').slice(0, 100));
  }
  throw new Error('Lecture vide trois fois de suite : ' + sql.slice(0, 200));
}
/* lecture numerique stricte : une reponse vide ou non numerique n'est jamais prise pour 0 (lecture vide constatee une fois
   le 19/12, non reproduite sur 400 essais) ; relance jusqu'a deux fois, relances comptees et affichees au bilan */
function qn(sql) {
  for (let i = 0; i < 3; i++) {
    const out = q(sql);
    if (/^-?\d+(\.\d+)?$/.test(out)) return Number(out);
    relances.push(JSON.stringify(out) + ' <- ' + sql.replace(/\s+/g, ' ').slice(0, 120));
  }
  throw new Error('Lecture non numerique trois fois de suite : ' + sql.slice(0, 200));
}
const plan = (sql) => q('EXPLAIN ' + sql).split('\n').map((l) => l.split('\t'));
// colonnes d'EXPLAIN : id select_type table type possible_keys key key_len ref rows Extra
/* plan lu en JSON : type d'acces, index et colonnes de l'index reellement utilisees (contre-verification Codex 2) */
function planJ(sql) {
  const j = JSON.parse(q('EXPLAIN FORMAT=JSON ' + sql).replace(/\\n/g, '\n'));
  let t = null;
  (function walk(o) { if (t || !o || typeof o !== 'object') return; if (o.table && o.table.table_name) { t = o.table; return; } Object.values(o).forEach(walk); })(j);
  return t ? { type: t.access_type, key: t.key || null, parts: t.used_key_parts || [] } : { type: '?', key: null, parts: [] };
}
/* un emplacement de 1 000 mouvements au plus peut etre lu par sa cle ; au-dela, seule une plage (emplacement, createdAt)
   est admise ; jamais de parcours complet de la table ni de l'index */
function planBon(e, sql) {
  const r = planJ(sql), n = qn(`SELECT COUNT(*) FROM mvttransaction WHERE lg_EMPLACEMENT_ID = '${e}'`);
  const bon = !['ALL', 'index', '?'].includes(r.type) && !!r.key && r.parts.includes('lg_EMPLACEMENT_ID')
    && (n <= 1000 || (r.type === 'range' && r.key === 'indexMvtEmplCreatedAt' && r.parts.includes('createdAt')));
  return { bon, t: e + ' (' + n + ' mvts):' + r.type + '/' + r.key + '[' + r.parts.join('+') + ']' };
}
/* requetes envoyees a MariaDB pendant action() : journal general dirige vers un fichier propre au test, puis remis a son
   reglage d'origine ; le fichier est lu puis supprime. Aucun TRUNCATE ; refuse si le journal est deja actif. */
async function capturer(action) {
  const [gl, lo, gf, dd] = q('SELECT @@general_log, @@log_output, @@general_log_file, @@datadir').split('\t');
  if (gl !== '0') return { refus: 'journal general deja actif (' + lo + ') : non modifie' };
  const nom = 'zze2e-horloge-' + Date.now().toString(36) + '.log';
  let resultat;
  try {
    q(`SET GLOBAL general_log_file = '${nom}'`); q("SET GLOBAL log_output = 'FILE'"); q('SET GLOBAL general_log = 1');
    resultat = await action();
  } finally {
    q('SET GLOBAL general_log = 0'); q(`SET GLOBAL log_output = '${lo}'`); q(`SET GLOBAL general_log_file = '${gf.replace(/\\/g, '\\\\')}'`);
  }
  const f = path.join(dd, nom);
  const texte = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  try { fs.unlinkSync(f); } catch (e) { /* deja absent */ }
  const requetes = texte.split(/\r?\n/).map((l) => (l.match(/\s(?:Query|Execute)\t(.*)$/) || [])[1]).filter((x) => x && /mvttransaction/i.test(x));
  return { resultat, requetes, fichierRetire: !fs.existsSync(f) };
}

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
    const service = (borne) => emplacements().reduce((t, e) => t + qn(sqlParEmplacement(e, borne)), 0);
    const maintenantPlus5 = () => q("SELECT DATE_FORMAT(NOW() + INTERVAL 5 MINUTE, '%Y-%m-%d %H:%i:%s')");

    /* 1. plans d'execution */
    const pe = plan(mE[1])[0];
    ok('Liste des emplacements lue par saut d\'index (pas de parcours de la table)', /Using index for group-by/.test(pe[9] || ''), 'type=' + pe[3] + ' cle=' + pe[5] + ' ' + pe[9]);
    const borneReelle = maintenantPlus5();
    const plans = emplacements().map((e) => planBon(e, sqlParEmplacement(e, borneReelle)));
    ok('Comptage de chaque emplacement : plage (emplacement, createdAt) au-dela de 1 000 mouvements, jamais de parcours complet (borne reelle)',
      plans.length > 0 && plans.every((x) => x.bon), plans.map((x) => x.t).join(' ; '));

    /* 2. meme resultat que le comptage ligne par ligne */
    const total = qn('SELECT COUNT(*) FROM mvttransaction');
    const bornes = ['NOW() - INTERVAL 10 YEAR', 'NOW() - INTERVAL 30 DAY', 'NOW() - INTERVAL 1 DAY', 'NOW() + INTERVAL 5 MINUTE', 'NOW() + INTERVAL 1 YEAR'];
    const ecarts = [], detail = [];
    for (const expr of bornes) {
      const bo = q(`SELECT DATE_FORMAT(${expr}, '%Y-%m-%d %H:%i:%s')`);
      const s = service(bo);
      const brut = qn(`SELECT COALESCE(SUM(createdAt > '${bo}' AND typeTransaction <> ${achat}), 0) FROM mvttransaction`);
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
      const strict = (sql) => { const v = q(sql).split('\t'); if (v.length !== Math.min(50, tirees.length - i) || v.some((x) => !/^\d+$/.test(x))) throw new Error('Lecture des 300 bornes incomplete'); return v.map(Number); };
      a.push(...strict('SELECT ' + parEmpl.slice(i, i + 50).join(', ')));
      bb.push(...strict('SELECT ' + parLigne.slice(i, i + 50).join(', ') + ' FROM mvttransaction'));
    }
    const diff = tirees.map((t, i) => (a[i] !== bb[i] ? t + ':' + a[i] + '/' + bb[i] : null)).filter(Boolean);
    ok('Coherence : 300 bornes au hasard (graine 20261219), somme par emplacement = comptage ligne par ligne', a.length === 300 && !diff.length,
      diff.slice(0, 5).join(' ; ') || 'min=' + Math.min(...a) + ' max=' + Math.max(...a) + ' (' + new Set(a).size + ' valeurs distinctes)');

    /* 2c. bornes serrees autour des 20 derniers mouvements, par les requetes du service */
    const recents = q("SELECT DISTINCT DATE_FORMAT(createdAt, '%Y-%m-%d %H:%i:%s') FROM mvttransaction ORDER BY createdAt DESC LIMIT 20").split('\n').filter(Boolean);
    const serrees = (instants) => {
      const ec = [];
      for (const t of instants) for (const d of [-1, 0, 1]) {
        const bo = q(`SELECT DATE_FORMAT('${t}' + INTERVAL ${d} SECOND, '%Y-%m-%d %H:%i:%s')`);
        const sv = service(bo), br = qn(`SELECT COALESCE(SUM(createdAt > '${bo}' AND typeTransaction <> ${achat}), 0) FROM mvttransaction`);
        if (sv !== br) ec.push(bo + ':' + sv + '/' + br);
      }
      return ec;
    };
    const ecS = serrees(recents);
    ok('Bornes serrees (-1 s, exact, +1 s) autour des ' + recents.length + ' derniers mouvements : service = ligne par ligne', recents.length > 0 && !ecS.length, ecS.join(' ; ') || recents.length * 3 + ' bornes');

    /* 3. garde-fou : liste de caisse sur un mois (requete de ListCaisseServiceImpl, relevee au journal general) */
    const pl = emplacements().map((e) => {
      const r = plan(`select count(m.uuid) from MvtTransaction m where m.lg_EMPLACEMENT_ID='${e}' and m.typeTransaction<>${achat}
        and (m.createdAt between DATE_FORMAT(NOW() - INTERVAL 30 DAY, '%Y-%m-%d 00:00:00') and DATE_FORMAT(NOW(), '%Y-%m-%d 23:59:00'))`)[0];
      return e + ':' + r[3] + '/' + r[5];
    });
    const pp = emplacements().map((e) => {
      const r = planJ(`select m.uuid from MvtTransaction m where m.lg_EMPLACEMENT_ID='${e}' and m.typeTransaction<>${achat}
        and (m.createdAt between DATE_FORMAT(NOW() - INTERVAL 30 DAY, '%Y-%m-%d 00:00:00') and DATE_FORMAT(NOW(), '%Y-%m-%d 23:59:00')) order by m.createdAt desc limit 20`);
      return e + ':' + r.type + '/' + r.key + '[' + r.parts.join('+') + ']';
    });
    ok('Liste de caisse sur un mois (comptage et premiere page) : plage de indexMvtEmplCreatedAt sur emplacement + createdAt (aucun index ne la fait basculer)',
      pl.every((x) => /:range\/indexMvtEmplCreatedAt$/.test(x)) && pp.every((x) => /:range\/indexMvtEmplCreatedAt\[lg_EMPLACEMENT_ID\+createdAt\]$/.test(x)), pl.concat(pp).join(' ; '));

    /* 4. rapprochement reponse / base */
    await p.goto(process.env.BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    const etatEcran = async () => p.evaluate(async () => (await fetch('../api/v1/horloge/etat', { credentials: 'same-origin' })).json());
    const proches = qn(`SELECT COUNT(*) FROM mvttransaction WHERE createdAt BETWEEN NOW() - INTERVAL 10 MINUTE AND NOW() + INTERVAL 15 MINUTE AND typeTransaction <> ${achat}`);
    ok('Aucune operation proche du seuil (de -10 a +15 min) : le rapprochement ne depend pas de l\'ecart entre les horloges', proches === 0, 'proches=' + proches);
    const t0 = Date.now();
    const etat = await etatEcran();
    const duree = Date.now() - t0;
    /* l'heure reelle retenue par le service (blocage.heureReelle, a la minute) doit etre proche de NOW() de MariaDB, sinon
       la borne du test et celle du service ne sont pas comparables */
    const hr = (etat.blocage && etat.blocage.heureReelle) || '';
    const m2 = hr.match(/^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d)/);
    const ecartMin = m2 ? Math.abs(qn(`SELECT TIMESTAMPDIFF(MINUTE, NOW(), '${m2[3]}-${m2[2]}-${m2[1]} ${m2[4]}:${m2[5]}:00')`)) : null;
    ok('Heure reelle du service proche de celle de MariaDB (moins de 5 min) : bornes comparables', ecartMin !== null && ecartMin < 5, 'heureReelle=' + hr + ' ecart=' + ecartMin + ' min');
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
      const inserees = qn(`SELECT COUNT(*) FROM mvttransaction WHERE uuid IN (${liste}) AND reference = '${marque}'`);
      const nbEmpl = emplacements().length;
      ok('Les 5 mouvements du jeu d\'essai sont bien inseres, sur 2 emplacements', inserees === 5 && nbEmpl >= 2, 'inserees=' + inserees + ' emplacements=' + nbEmpl);
      const cap = await capturer(() => etatEcran());
      const apres = cap.resultat || await etatEcran();
      const empls = emplacements();
      const distincts = (cap.requetes || []).filter((x) => /SELECT DISTINCT lg_EMPLACEMENT_ID FROM mvttransaction/i.test(x));
      const comptes = (cap.requetes || []).filter((x) => /COUNT\(\*\) FROM mvttransaction/i.test(x) && /createdAt >/.test(x));
      const sansEmpl = comptes.filter((x) => !/lg_EMPLACEMENT_ID\s*=/.test(x));
      const vus = new Set(comptes.map((x) => (x.match(/lg_EMPLACEMENT_ID\s*=\s*'([^']*)'/) || [])[1]).filter(Boolean));
      ok('Serveur deploye, 2 emplacements : liste des emplacements envoyee, un comptage par emplacement (tous), aucun comptage sur createdAt seul, achats exclus',
        !cap.refus && cap.fichierRetire && distincts.length >= 1 && !sansEmpl.length && empls.every((e) => vus.has(e)) && comptes.every((x) => new RegExp('typeTransaction <> ' + achat).test(x)),
        cap.refus || ('emplacements=' + empls.join(',') + ' comptes vus=' + [...vus].join(',') + ' liste=' + distincts.length + (sansEmpl.length ? ' SANS EMPLACEMENT : ' + sansEmpl.join(' | ') : '') + ' fichier retire=' + cap.fichierRetire));
      const ecE = serrees(q(`SELECT DATE_FORMAT(createdAt, '%Y-%m-%d %H:%i:%s') FROM mvttransaction WHERE uuid IN (${liste})`).split('\n').filter(Boolean));
      ok('Bornes serrees (-1 s, exact, +1 s) autour des 5 mouvements d\'essai, 2 emplacements : service = ligne par ligne', !ecE.length, ecE.join(' ; ') || '15 bornes');
      const borne2 = maintenantPlus5();
      const enBase2 = service(borne2);
      const msg = (apres.anomalies || []).filter((a) => a.code === 'FUTUR').map((a) => a.message).join(' | ');
      const attendu = avant + 3;
      ok('Jeu d\'essai (comptant J+2, credit J+10, achat J+3, entree +1 min, comptant J+5 sur un 2e emplacement) : 3 operations de plus dans la reponse de horloge/etat, = base, message FUTUR avec le total',
        Number(apres.operationsFutures) === attendu && enBase2 === attendu && msg.startsWith(attendu + (attendu > 1 ? ' opérations de caisse sont datées' : ' opération de caisse est datée')),
        'avant=' + avant + ' api=' + apres.operationsFutures + ' base=' + enBase2 + ' message=' + msg);
      const plans2 = emplacements().map((e) => planBon(e, sqlParEmplacement(e, borne2)));
      ok('Avec des operations futures sur 2 emplacements : meme regle de plan (plage au-dela de 1 000 mouvements, jamais de parcours complet)',
        plans2.every((x) => x.bon), plans2.map((x) => x.t).join(' ; '));
    } finally {
      q(`DELETE FROM mvttransaction WHERE uuid IN (${liste}) AND reference = '${marque}'`);
      q(`DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${emplEssai}' AND str_NAME = '${emplEssai}'`);
    }
    /* 6. bilan */
    const reste = qn(`SELECT COUNT(*) FROM mvttransaction WHERE uuid IN (${liste}) OR reference = '${marque}'`)
      + qn(`SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${emplEssai}'`);
    const fin = Number((await etatEcran()).operationsFutures);
    ok('Bilan : jeu d\'essai retire, reponse revenue au compte d\'avant', reste === 0 && fin === avant, 'reste=' + reste + ' avant=' + avant + ' fin=' + fin);
  } catch (e) {
    ok('Deroulement du test', false, e.stack || e);
  } finally {
    await b.close();
    console.log((relances.length ? 'NOTE' : 'PASS') + '  Lectures sans relance' + (relances.length ? ' : ' + relances.length + ' relance(s) [' + relances.join(' | ').slice(0, 600) + ']' : ''));
    const f = res.filter((r) => !r.c).length;
    console.log(`\nBILAN : ${res.length - f}/${res.length}`);
    process.exit(f ? 1 : 0);
  }
})();
