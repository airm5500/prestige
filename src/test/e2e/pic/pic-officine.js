/* ESSAI DE PIC D'UNE OFFICINE : TOUTE L'ACTIVITE EN MEME TEMPS, SUR LE MEME SERVEUR ET LA MEME BASE (13/12).
 *
 * Constat de l'utilisateur (sanwi) : la caisse est fluide le matin, puis la lenteur revient au fil de la journee ; une
 * officine peut faire 1 200 ventes par jour. Cet essai rejoue une officine entiere, rythmee sur la carte d'affluence de
 * Ferke (pic/profil-ferke.json, releve en lecture seule par pic/profil-ferke.js) :
 *  - CAISSES caisses (6), chacune dans son navigateur, au clavier, par le vrai chemin de l'ecran (pic/poste-caisse.js) :
 *    comptant, assurance a deux organismes, quantites superieures a 1, retrait de ligne, annulations, avoirs, ticket
 *    monnaie ; chaque vente imprime son ticket (demande de l'ecran captee, ticket construit par le serveur, spouleur
 *    simule) ;
 *  - TERMINAUX terminaux Prestige Vente App (6) sur un wifi a latence variable avec coupures breves
 *    (pic/poste-terminal.js) ;
 *  - des postes multimedias (pic/poste-multimedia.js) : entrees de BL, commandes, fiche article, suivi des mouvements,
 *    inventaire, tableau de bord, Ticket Z, ventes terminees, recapitulatif, edition PDF.
 * Formes (pic/rythme.js) : FORME=pic (version courte pour le validateur : reprise apres inactivite puis ~VENTES=200 ventes
 * enchainees sans temps mort) ; FORME=journee (campagne de nuit : VENTES=1200 au rythme heure par heure de Ferke, acceleree
 * ACCELERATION fois, creux et pointes compris).
 *
 * Mesures : par caisse, delai de chaque touche (touche -> image), taches qui tiennent le fil principal, liste produit,
 * ajout de ligne, cloture, validation -> ticket pret, compteurs du navigateur toutes les PAS ventes ; par poste, temps de
 * reponse par type de requete ; serveur toutes les 5 s : processeur et memoire de la JVM (Payara), tas et ramasse-miettes
 * (jstat), connexions et requetes en cours de MariaDB, attentes de verrous (et la plus longue), interblocages, poste de
 * test (processeur, memoire libre), journal du serveur (SEVERE).
 *
 * Criteres (lignes PASS / FAIL) :
 *  1. les caisses restent sous les plafonds pendant tout l'essai, quelle que soit la charge des autres postes : frappe
 *     (mediane 34 ms, 9e decile 50 ms, maximum 150 ms, comme test-frappe-affichage-1212), plus longue tache du fil
 *     principal, liste produit, ajout, cloture, ticket pret ; aucune derive au fil des ventes (pentes) ;
 *  2. aucun verrou bloquant (attente de verrou au plus VERROU_MAX_S, aucun interblocage), aucune erreur (5xx, requete
 *     echouee, erreur JavaScript, vente ou geste en echec, SEVERE du serveur), aucun ticket perdu ni en double, aucune vente
 *     en double malgre les coupures des terminaux ;
 *  3. rapprochement d'un echantillon de tickets avec la vente en base : lignes, montants, parts des organismes, monnaie
 *     rendue ;
 *  4. bilan avant / apres : stock de chaque produit = stock pose - quantites servies + entrees de BL, egal au suivi des
 *     mouvements (stock pose + somme des mouvements) ; un mouvement de caisse, une recette et un reglement par vente ;
 *     apres le nettoyage, chaque table revenue a son nombre de lignes d'avant l'essai et chaque stock a sa valeur.
 *
 * Regles : verrou global des tests d'ecran pris pendant tout l'essai (mesures de temps), domaine E2E_DOMAINE (domain2) et
 * sa base (DB_TEST, copie de travail, E2E_BASE_LIBRE=1) ; 15 postes au plus ; toutes les donnees creees portent la marque
 * de l'essai (ZZAUDIT, ZZPIC, comptes e2e-cNN) et sont retirees a la fin, meme en cas d'echec.
 *
 * Lancement :
 *   version courte : BASE=http://localhost:9080/prestige E2E_DOMAINE=domain2 DB_TEST=leana E2E_BASE_LIBRE=1 node src/test/e2e/pic/pic-officine.js
 *   journee        : ... FORME=journee VENTES=1200 [ACCELERATION=3] node src/test/e2e/pic/pic-officine.js
 * Compte rendu : SORTIE (dossier ; par defaut D:/projet/p3/pic-officine/<date-heure>) : rapport.html (courbes, criteres)
 * et resultats.json.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fork, execFile, spawn } = require('child_process');

process.env.E2E_DOMAINE = process.env.E2E_DOMAINE || 'domain2';
process.env.BASE = process.env.BASE || 'http://localhost:9080/prestige';
process.env.E2E_CAPTURES = '0';
/* date de debut de l'essai, lue AVANT de charger audits/commun.js et passee par AUDIT_DEBUT : sinon le module la lit
   sans ligne temoin et ses suppressions (A.nettoyer, ventesDuTest) peuvent partir avec « >= '' » (Codex, 13/12) */
const FORMAT_DATE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const DEBUT = (() => {
  if (process.env.NETTOYER_SEUL === '1') { return String(process.env.DEBUT_ESSAI || ''); }
  const P = require('../outils/poste');
  for (let essai = 1; essai <= 8; essai++) {
    try {
      const out = require('child_process').execFileSync('mariadb', [...P.MARIADB, '--default-character-set=utf8mb4', '-sN', P.BASE,
        '-e', "SELECT NOW() - INTERVAL 1 SECOND; SELECT '#FIN-DEBUT#'"], { encoding: 'utf8' }).split(/\r?\n/);
      if (out.includes('#FIN-DEBUT#') && FORMAT_DATE.test(out[0])) { return out[0]; }
    } catch (e) { /* rejeu */ }
  }
  return '';
})();
if (!FORMAT_DATE.test(DEBUT) || !(Date.parse(DEBUT.replace(' ', 'T')) > Date.parse('2026-01-01'))) {
  console.log('FAIL  Debut de l\'essai illisible ou impossible (' + JSON.stringify(DEBUT) + ') : rien n\'est modifie'); process.exit(2);
}
process.env.AUDIT_DEBUT = DEBUT;
const G = require('../gels-vente/commun-gels');
const { A, L } = G;
const { ok, exec } = A;
const C = require('./commun-pic');
const q = C.lectureSure(A.q); // jamais A.q directement : voir lectureSure
const R = require('./rythme');
const RAPPORT = require('./rapport-pic');
const remiseIdentique = require('../outils/remise-identique');

const FORME = process.env.FORME || 'pic';
const VENTES = Number(process.env.VENTES || (FORME === 'journee' ? 1200 : 200));
const NB_CAISSES = Number(process.env.CAISSES || 6);
const NB_TERMINAUX = Number(process.env.TERMINAUX || 6);
const ROLES_MM = (process.env.MULTIMEDIA === undefined ? 'achats,stock,gestion' : process.env.MULTIMEDIA).split(',').filter(Boolean);
const PART_TERMINAUX = Number(process.env.PART_TERMINAUX || 0.15);
const ACCELERATION = Number(process.env.ACCELERATION || 3);
const REPRISE = Number(process.env.REPRISE || 120);
const SPOULEUR_MS = Number(process.env.SPOULEUR_MS || 1200);
const PAS = Number(process.env.PAS || (FORME === 'journee' ? 25 : 10));
const NAVS = (process.env.NAVS || 'chromium,firefox').split(',');
const GRAINE = Number(process.env.GRAINE || 1312);
const NB_PRODUITS = Number(process.env.NB_PRODUITS || 40);
const STOCK_POSE = Number(process.env.STOCK_POSE || 5000);
const NB_BL = Number(process.env.NB_BL || (FORME === 'journee' ? 12 : 3));
const LIGNES_BL = Number(process.env.LIGNES_BL || 10);
const ECHANTILLON = Number(process.env.ECHANTILLON || 24);
const DUREE_MAX_MIN = Number(process.env.DUREE_MAX_MIN || (FORME === 'journee' ? 720 : 60));
const PLAFOND = {
  frappeMed: Number(process.env.PLAFOND_MEDIANE || 34), frappeD9: Number(process.env.PLAFOND || 50), frappeMax: Number(process.env.PLAFOND_MAX || 150),
  tache: Number(process.env.PLAFOND_TACHE || 300), liste: Number(process.env.PLAFOND_LISTE || 1000), ajout: Number(process.env.PLAFOND_AJOUT || 1000),
  cloture: Number(process.env.PLAFOND_CLOTURE || 2500), ticket: Number(process.env.PLAFOND_TICKET || 3000), validationTicket: Number(process.env.PLAFOND_VALIDATION_TICKET || 6000),
  pdf: Number(process.env.PLAFOND_PDF || 15000), bl: Number(process.env.PLAFOND_BL || 15000), requeteD9: Number(process.env.PLAFOND_REQUETE_D9 || 3000),
};
const PENTE_FRAPPE = Number(process.env.PENTE_FRAPPE || 5); // ms de 9e decile pour 100 ventes d'une caisse
const PENTE = { composants: 5, magasins: 1, noeuds: 300, ecouteurs: 60, memoireKo: 1500, intervalles: 0.5, attentes: 2 };
const VERROU_MAX_S = Number(process.env.VERROU_MAX_S || 2);
const MARQUE_PIC = 'ZZPIC';
const quand = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
const SORTIE = process.env.SORTIE || path.join('D:/projet/p3/pic-officine', FORME + '-' + quand);
fs.mkdirSync(SORTIE, { recursive: true });
const PAYARA = process.env.PAYARA_DOMAINE || ('D:/payara5/payara5/glassfish/domains/' + process.env.E2E_DOMAINE);
const JDK_BIN = process.env.JDK_BIN || 'C:/Program Files/Eclipse Adoptium/jdk-17.0.20.101-hotspot/bin';
const DB = C.ENV_E2E.BASE;

/* MESURE=0 : mise au point du banc, sans valeur de mesure (verrou du domaine seul, peut tourner a cote d'un test d'un
   autre domaine sur une autre base) ; les criteres de temps ne valent alors rien */
const MESURE = process.env.MESURE !== '0';
G.verrouiller('essai de pic d\'une officine (' + FORME + ', ' + VENTES + ' ventes)' + (MESURE ? '' : ' [mise au point]'), MESURE);
if (!MESURE) { console.log('   MESURE=0 : mise au point, temps sans valeur (verrou du domaine seul)'); }

/* debut de l'essai : lu par la lecture sure et verifie. Toute suppression filtree par date en depend ; une date vide
   (13/12 : DEBUT lu vide) a efface de l'historique anterieur a l'essai. NETTOYER_SEUL=1 + DEBUT_ESSAI : reprise du
   nettoyage d'un essai interrompu, sans rien jouer. */
if (A.DEBUT !== DEBUT) { console.log('FAIL  Date de debut du module commun differente (' + JSON.stringify(A.DEBUT) + ' / ' + DEBUT + ') : rien n\'est modifie'); process.exit(2); }

/* ---------- comptes, caisses ---------- */
const login = (i) => 'e2e-c' + String(i + 1).padStart(2, '0');
const idUser = (i) => '900000000000000001' + String(i + 10).padStart(2, '0');
const comptesCrees = [];
function preparerComptes(n) {
  const existants = new Set(q("SELECT IFNULL(GROUP_CONCAT(str_LOGIN), '') FROM t_user WHERE str_LOGIN LIKE 'e2e-c%'").split(',').filter(Boolean));
  for (let i = 0; i < n; i++) {
    if (!existants.has(login(i))) { comptesCrees.push(i); }
    exec("INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED, str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID,"
      + " str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD) SELECT '" + idUser(i) + "', a.lg_EMPLACEMENT_ID, '" + login(i) + "', a.str_TYPE, MD5('e2etest'), NOW(), NOW(), 'Poste',"
      + " '" + MARQUE_PIC + ' ' + login(i).toUpperCase() + "', a.lg_Language_ID, a.lg_SKIN_ID, 'enable', 'Essai de pic', 0 FROM t_user a WHERE a.str_LOGIN = 'admin'"
      + " ON DUPLICATE KEY UPDATE str_PASSWORD = MD5('e2etest'), str_STATUT = 'enable', b_CHANGE_PASSWORD = 0;"
      + "DELETE FROM t_role_user WHERE lg_USER_ID = '" + idUser(i) + "';"
      + "INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) SELECT CONCAT('ZZPIC-R', '" + i + "-', ru.lg_ROLE_ID), ru.lg_ROLE_ID,"
      + " '" + idUser(i) + "', NOW(), NOW() FROM t_role_user ru JOIN t_user a ON a.lg_USER_ID = ru.lg_USER_ID WHERE a.str_LOGIN = 'admin'");
  }
}
const caissesOuvertes = [];
function ouvrirCaisse(i) {
  if (q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + idUser(i) + "' AND str_STATUT = 'is_Using'") !== '0') { return; }
  exec("INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED, lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)"
    + " VALUES ('" + MARQUE_PIC + '-' + login(i) + "', '" + idUser(i) + "', 0, 0, CURDATE(), NOW(), '" + idUser(i) + "', NOW(), '" + idUser(i) + "', 'is_Using')");
  caissesOuvertes.push(MARQUE_PIC + '-' + login(i));
}

/* ---------- bilan global : lignes de chaque table touchee, avant et apres ---------- */
const TABLES = ['t_preenregistrement', 't_preenregistrement_detail', 't_preenregistrement_compte_client_tiers_payent', 't_preenregistrement_compte_client', 'mvttransaction',
  'hmvtproduit', 't_recettes', 'vente_reglement', 't_mvt_caisse', 't_reglement', 't_resume_caisse', 'ticket_monnaie', 'ticket_monnaie_mouvement', 'ticket_monnaie_impression',
  't_order', 't_order_detail', 't_bon_livraison', 't_bon_livraison_detail', 't_lot', 't_warehouse', 't_etiquette', 'notification', 'notification_client', 't_event_log',
  't_user', 't_role_user', 't_client', 't_compte_client', 't_compte_client_tiers_payant', 't_ayant_droit', 't_tiers_payant', 'mobile_client_ref', 't_session_utilisateur',
  'annulation_snapshot', 'annulation_recette', 'vente_motif', 'vente_modifiee', 'vente_exclu', 't_suggestion_reserve', 't_suggestion_reserve_detail', 't_parameters', 't_famille_history']
  .filter((t) => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "'") === '1');
const compter = () => { const o = {}; const sortie = q(TABLES.map((t) => "SELECT '" + t + "', COUNT(*) FROM " + t).join(' UNION ALL '));
  if (!sortie) { console.log('  (comptage des tables : sortie vide, ' + TABLES.length + ' tables)'); }
  const l = (sortie || q(TABLES.map((t) => "SELECT '" + t + "', COUNT(*) FROM " + t).join(' UNION ALL '))).split(/\r?\n/);
  l.forEach((x) => { const [t, n] = x.split('\t'); o[t] = Number(n); }); return o; };

/* ---------- produits ---------- */
const FILTRE = " AND f.int_PRICE BETWEEN 300 AND 6000 AND f.int_CIP REGEXP '^[0-9]{7}$' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID) AND COALESCE(f.is_scheduled, 0) = 0 AND COALESCE(f.bool_RESERVE, 0) = 0'
  + " AND (SELECT COUNT(*) FROM t_famille_stock y WHERE y.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND y.lg_EMPLACEMENT_ID = '1') = 1 AND f.int_PAF > 0";
/* lots : une vente inscrit son vendeur et sa quantite sur les lots existants (13/12, 16 lots touches) */
const SAUVE = ['t_famille', 't_famille_grossiste', 't_lot'];
/* produits et parametres de l'essai : lus par la lecture sure, remis par remettre() (pas par audits/commun.js, dont la
   lecture peut revenir vide) ; un etat d'origine illisible arrete l'essai avant toute modification */
const produitsPoses = [], parametresPoses = [];
function produit(rang, stock) {
  const id = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND f.int_PRICE BETWEEN 500 AND 5000 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = ''"
    + ' AND f.bool_ACCOUNT = 1 AND s.int_NUMBER_AVAILABLE >= 0 ' + FILTRE + ' ORDER BY f.str_NAME LIMIT 1 OFFSET ' + rang);
  const origine = q("SELECT CONCAT(IFNULL(int_NUMBER_AVAILABLE, 'NULL'), '|', IFNULL(int_NUMBER, 'NULL'), '|', IFNULL(int_UG, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'").split('|');
  if (!id || origine.length !== 3 || !origine.every((x) => /^(-?\d+|NULL)$/.test(x))) { throw new Error('produit ' + rang + ' : etat d\'origine illisible (' + id + ' ' + origine.join('|') + ')'); }
  const pu = Number(q("SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'"));
  if (!(pu > 0)) { throw new Error('produit ' + id + ' : prix illisible'); }
  const p = { id, origine, pu };
  produitsPoses.push(p);
  exec('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + stock + ', int_NUMBER = ' + stock + " WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
  return p;
}
function parametre(cle, valeur) {
  const avant = q("SELECT IFNULL(MAX(str_VALUE), '__ABSENT__') FROM t_parameters WHERE str_KEY = '" + cle + "'");
  if (!avant) { throw new Error('parametre ' + cle + ' illisible'); }
  parametresPoses.push([cle, avant]);
  exec(avant === '__ABSENT__' ? "INSERT INTO t_parameters (str_KEY, str_VALUE, str_STATUT) VALUES ('" + cle + "', '" + valeur + "', 'enable')"
    : "UPDATE t_parameters SET str_VALUE = '" + valeur + "' WHERE str_KEY = '" + cle + "'");
}
/* chaque remise est tentee meme si une autre echoue */
function remettre() {
  const echecs = [];
  produitsPoses.forEach((p) => { try { exec('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + p.origine[0] + ', int_NUMBER = ' + p.origine[1] + ', int_UG = ' + p.origine[2]
    + " WHERE lg_FAMILLE_ID = '" + p.id + "' AND lg_EMPLACEMENT_ID = '1'"); } catch (e) { echecs.push(p.id); } });
  parametresPoses.forEach(([cle, avant]) => { try { exec(avant === '__ABSENT__' ? "DELETE FROM t_parameters WHERE str_KEY = '" + cle + "'"
    : "UPDATE t_parameters SET str_VALUE = '" + avant + "' WHERE str_KEY = '" + cle + "'"); } catch (e) { echecs.push(cle); } });
  const fausses = produitsPoses.filter((p) => q("SELECT CONCAT(IFNULL(int_NUMBER_AVAILABLE, 'NULL'), '|', IFNULL(int_NUMBER, 'NULL'), '|', IFNULL(int_UG, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '"
    + p.id + "' AND lg_EMPLACEMENT_ID = '1'") !== p.origine.join('|')).map((p) => p.id);
  ok('Stocks des ' + produitsPoses.length + ' produits et ' + parametresPoses.length + ' parametres remis a leur valeur d\'origine', !echecs.length && !fausses.length,
    'echecs ' + echecs.join(',') + ' ; stocks differents ' + fausses.join(','));
}

/* ---------- surveillance du serveur (asynchrone : ne bloque jamais la distribution) ---------- */
const releves = [];
const qa = C.lectureAsync(DB);
let pid = null, cpuJvm = null;
function trouverPid() {
  return new Promise((okk) => execFile('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"name='java.exe'\" | ? { $_.CommandLine -match 'domains[\\\\/]"
    + process.env.E2E_DOMAINE + "([\\\\/ \"]|$)' } | Select -Expand ProcessId"], { encoding: 'utf8' }, (e, out) => okk(e ? null : (String(out).trim().split(/\s+/)[0] || null))));
}
function suivreCpuJvm() {
  /* un seul PowerShell, qui ecrit le temps processeur et la memoire de la JVM toutes les 5 s */
  const ps = spawn('powershell', ['-NoProfile', '-Command', 'while ($true) { $p = Get-Process -Id ' + pid + ' -ErrorAction SilentlyContinue; if ($p) { "{0} {1} {2} {3}" -f [DateTimeOffset]::Now.ToUnixTimeMilliseconds(), [math]::Round($p.TotalProcessorTime.TotalMilliseconds), $p.WorkingSet64, $p.Threads.Count }; Start-Sleep -Seconds 5 }']);
  let reste = '', prec = null;
  ps.stdout.on('data', (d) => {
    reste += d; const l = reste.split(/\r?\n/); reste = l.pop();
    l.forEach((x) => { const [t, cpu, ws, fils] = x.trim().split(' ').map(Number); if (!t) { return; }
      if (prec) { cpuJvm = { t, cpu: Math.round(100 * (cpu - prec.cpu) / (t - prec.t) / os.cpus().length), memMo: Math.round(ws / 1048576), fils }; }
      prec = { t, cpu }; });
  });
  return ps;
}
let cpuAvant = os.cpus().map((c) => c.times);
function cpuPoste() {
  const apres = os.cpus().map((c) => c.times); let occupe = 0, total = 0;
  apres.forEach((t, i) => { const a = cpuAvant[i]; const d = (k) => t[k] - a[k]; const tt = d('user') + d('nice') + d('sys') + d('idle') + d('irq'); total += tt; occupe += tt - d('idle'); });
  cpuAvant = apres; return total ? Math.round(100 * occupe / total) : null;
}
const STATUT = ['Threads_connected', 'Threads_running', 'Innodb_row_lock_waits', 'Innodb_row_lock_time', 'Innodb_deadlocks', 'Questions', 'Innodb_row_lock_current_waits'];
async function relever() {
  const r = { t: Date.now(), cpuPoste: cpuPoste(), memLibreGo: Math.round(os.freemem() / 1e8) / 10, jvm: cpuJvm };
  (await qa("SHOW GLOBAL STATUS WHERE Variable_name IN ('" + STATUT.join("','") + "')")).split(/\r?\n/).filter(Boolean).forEach((l) => { const [k, v] = l.split('\t'); r[k] = Number(v); });
  const [connexionsBase, enCours, longues, attente] = (await qa("SELECT (SELECT COUNT(*) FROM information_schema.processlist WHERE db = '" + DB + "'),"
    + " (SELECT COUNT(*) FROM information_schema.processlist WHERE db = '" + DB + "' AND command = 'Query'),"
    + " (SELECT COUNT(*) FROM information_schema.processlist WHERE db = '" + DB + "' AND command = 'Query' AND time >= 5 AND info NOT LIKE '%processlist%'),"
    + ' (SELECT IFNULL(MAX(TIMESTAMPDIFF(MICROSECOND, trx_wait_started, NOW())) / 1000, 0) FROM information_schema.innodb_trx WHERE trx_wait_started IS NOT NULL)')).split('\t').map(Number);
  Object.assign(r, { connexionsBase, enCours, longues, attenteVerrouMs: Math.round(attente || 0) });
  if (pid) {
    const g = await new Promise((okk) => execFile(path.join(JDK_BIN, 'jstat.exe'), ['-gc', pid], { encoding: 'utf8' }, (e, out) => okk(e ? '' : out)));
    const [tete, val] = g.trim().split(/\r?\n/).map((l) => l.trim().split(/\s+/));
    if (tete && val) { const v = (k) => Number(String(val[tete.indexOf(k)]).replace(',', '.'));
      r.tasMo = Math.round((v('S0U') + v('S1U') + v('EU') + v('OU')) / 1024); r.vieuxMo = Math.round(v('OU') / 1024); r.gcS = v('GCT'); r.gcComplets = v('FGC'); }
  }
  releves.push(r);
}
/* lignes graves du journal du serveur ecrites pendant l'essai */
const JOURNAL = path.join(PAYARA, 'logs', 'server.log');
const tailleJournal0 = fs.existsSync(JOURNAL) ? fs.statSync(JOURNAL).size : 0;
function journalGrave() {
  if (!fs.existsSync(JOURNAL)) { return { lu: false, graves: [] }; }
  const taille = fs.statSync(JOURNAL).size;
  if (taille < tailleJournal0) { return { lu: false, graves: ['journal tourne pendant l\'essai'] }; }
  const fd = fs.openSync(JOURNAL, 'r'); const buf = Buffer.alloc(Math.min(taille - tailleJournal0, 64 * 1024 * 1024));
  fs.readSync(fd, buf, 0, buf.length, tailleJournal0); fs.closeSync(fd);
  /* lignes SEVERE et exceptions, texte coupe (aucune donnee de patient dans ces journaux techniques, valeurs entre quotes masquees) */
  const graves = buf.toString('utf8').split(/\r?\n/).filter((l) => /SEVERE|OutOfMemoryError|Deadlock|Lock wait timeout/i.test(l))
    .map((l) => l.replace(/'[^']*'/g, "'…'").slice(0, 300));
  return { lu: true, graves };
}

/* ---------- postes ---------- */
const postes = [];
const ventes = [], tickets = [], compteurs = [], gestes = [], erreurs = [], evenements = [], pannes = [], pdfs = [], bls = [], ouvertes = [];
const requetes = {}; // type -> [[ms, serveur, debut, poste]]
function lancer(fichier, cfg) {
  const enfant = fork(path.join(__dirname, fichier), [], { env: Object.assign({}, process.env, { E2E_CAPTURES: '0', VALIDATEUR_DEBUT: process.env.VALIDATEUR_DEBUT || '1' }), stdio: ['ignore', 'pipe', 'pipe', 'ipc'] });
  const poste = { cfg, enfant, pret: false, libre: false, fini: false, depuis: 0, nom: cfg.genre + cfg.poste };
  enfant.stdout.on('data', (d) => fs.appendFileSync(path.join(SORTIE, 'poste-' + poste.nom + '.log'), d));
  enfant.stderr.on('data', (d) => fs.appendFileSync(path.join(SORTIE, 'poste-' + poste.nom + '.log'), d));
  enfant.on('exit', (code) => { poste.fini = true; if (code && code !== 0) { pannes.push({ poste: poste.nom, detail: 'sortie ' + code }); } });
  enfant.on('message', (m) => {
    if (m.type === 'pret') { poste.pret = true; poste.libre = true; poste.depuis = Date.now(); }
    else if (m.type === 'libre') { poste.libre = true; poste.depuis = Date.now(); }
    else if (m.type === 'vente') { m.genre = cfg.genre; m.type = m.typeVente; delete m.typeVente; ventes.push(m); }
    else if (m.type === 'vente-ouverte') { ouvertes.push(m); }
    else if (m.type === 'ticket') { tickets.push(m); }
    else if (m.type === 'compteurs') { compteurs.push(m); }
    else if (m.type === 'geste') { gestes.push(m); }
    else if (m.type === 'pdf') { pdfs.push(m); }
    else if (m.type === 'bl') { bls.push(m); }
    else if (m.type === 'erreur') { erreurs.push(m); }
    else if (m.type === 'panne') { pannes.push({ poste: poste.nom, detail: m.detail }); }
    else if (m.type === 'requetes') {
      Object.entries(m.requetes || {}).forEach(([k, v]) => { (requetes[k] = requetes[k] || []).push(...v.map((x) => x.concat(poste.nom))); });
      erreurs.push(...(m.erreurs || []).map((e) => Object.assign(e, { poste: poste.nom })));
      evenements.push(...(m.evenements || []));
    }
  });
  enfant.send({ cmd: 'init', cfg });
  postes.push(poste);
  return poste;
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

if (process.env.NETTOYER_SEUL === '1') {
  /* reprise : comptes de l'essai encore la (nom ZZPIC) retires ; BL et commandes par la marque ; ventes, mouvements,
     tickets monnaie, journaux et sessions des comptes de l'essai depuis DEBUT_ESSAI */
  q("SELECT lg_USER_ID FROM t_user WHERE str_LAST_NAME LIKE 'ZZPIC%' AND lg_USER_ID LIKE '900000000000000001__'")
    .split(/\r?\n/).filter(Boolean).forEach((u) => { const i = Number(u.slice(-2)) - 10; if (i >= 0 && !comptesCrees.includes(i)) { comptesCrees.push(i); } });
  q("SELECT ld_CAISSE_ID FROM t_resume_caisse WHERE ld_CAISSE_ID LIKE '" + MARQUE_PIC + "-%'").split(/\r?\n/).filter(Boolean).forEach((c) => caissesOuvertes.push(c));
  /* BL de l'essai (marque), produits sauvegardes (zzpic_t_famille), stock d'origine = dernier mouvement anterieur au debut
     de l'essai (STOCKS_PAR_HISTORIQUE=1 : l'essai interrompu a perdu la liste en memoire), parametres d'origine fournis
     (PARAMETRES_ORIGINE=CLE=VALEUR,...) */
  const bons = q("SELECT CONCAT(lg_BON_LIVRAISON_ID, '|', str_REF_LIVRAISON) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '" + MARQUE_PIC + "-BL-%'")
    .split(/\r?\n/).filter(Boolean).map((l) => { const [BL, REF] = l.split('|'); return { BL, REF }; });
  const sauve = q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'zzpic_t_famille'") === '1';
  const produits = sauve ? q('SELECT lg_FAMILLE_ID FROM zzpic_t_famille').split(/\r?\n/).filter(Boolean).map((id) => ({ id })) : [];
  if (process.env.STOCKS_PAR_HISTORIQUE === '1') {
    produits.forEach((p) => {
      const v = q("SELECT h.qteFinale FROM hmvtproduit h WHERE h.lg_FAMILLE_ID = '" + p.id + "' AND h.lg_EMPLACEMENT_ID = '1' AND h.createdAt < '" + (process.env.HISTORIQUE_AVANT || DEBUT) + "' ORDER BY h.createdAt DESC LIMIT 1");
      const ug = q("SELECT IFNULL(int_UG, 'NULL') FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + p.id + "' AND lg_EMPLACEMENT_ID = '1'");
      if (/^-?\d+$/.test(v) && /^(-?\d+|NULL)$/.test(ug)) { produitsPoses.push({ id: p.id, origine: [v, v, ug] }); } else { console.log('  (stocks) origine introuvable : ' + p.id); }
    });
  }
  String(process.env.PARAMETRES_ORIGINE || '').split(',').filter(Boolean).forEach((x) => { const [k, v] = x.split('='); parametresPoses.push([k, v]); });
  console.log('Nettoyage seul depuis ' + DEBUT + ' : ' + comptesCrees.length + ' comptes, ' + caissesOuvertes.length + ' caisses, ' + bons.length + ' BL, '
    + produits.length + ' produits sauvegardes, ' + produitsPoses.length + ' stocks par l\'historique, ' + parametresPoses.length + ' parametres');
  nettoyer({ produits, produitsAvoir: [], bons }, null);
  G.leverVerrous();
  A.bilan();
} else if (SAUVE.some((t) => remiseIdentique.existe(q, 'zzpic_' + t))) {
  /* un nouvel essai ecraserait la seule copie des valeurs d'origine */
  console.log('FAIL  Copies zzpic_* d\'un essai interrompu encore en base ' + DB + ' : le reprendre d\'abord (NETTOYER_SEUL=1, DEBUT_ESSAI) ; rien n\'est modifie');
  G.leverVerrous();
  process.exit(2);
} else (async () => {
  let ps = null, minuteur = null;
  const etat = { produits: [], produitsAvoir: [], bons: [], debutPic: null, finPic: null };
  let avant = null;
  try {
    console.log('Essai de pic : forme ' + FORME + ', ' + VENTES + ' ventes, ' + NB_CAISSES + ' caisses, ' + NB_TERMINAUX + ' terminaux, multimedia ' + ROLES_MM.join('+')
      + ', serveur ' + C.URL_BASE + ', base ' + DB + ', sortie ' + SORTIE);
    ok('Precondition : copie de travail (pas laborex_v1_db ni une base de production) et au plus 15 postes',
      DB !== 'laborex_v1_db' && process.env.E2E_BASE_LIBRE === '1' && NB_CAISSES + NB_TERMINAUX + ROLES_MM.length <= 15, DB);
    const profil = require('./profil-ferke.json');
    avant = compter();
    const nbComptes = NB_CAISSES + NB_TERMINAUX + ROLES_MM.length;
    preparerComptes(nbComptes);
    for (let i = 0; i < NB_CAISSES + NB_TERMINAUX; i++) { ouvrirCaisse(i); }
    /* produits vendus : stock large ; produits d'avoir : stock 2, vendus par 3 (une par caisse) */
    for (let k = 0; k < NB_PRODUITS; k++) { etat.produits.push(produit(200 + k * 3, STOCK_POSE)); }
    for (let k = 0; k < NB_CAISSES; k++) { etat.produitsAvoir.push(produit(400 + k * 3, 2)); }
    const tous = etat.produits.concat(etat.produitsAvoir);
    tous.forEach((x) => { x.cip = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + x.id + "'"); });
    ok('Precondition : ' + tous.length + ' produits distincts a CIP unique', new Set(tous.map((x) => x.id)).size === tous.length && tous.every((x) => /^\d{7}$/.test(x.cip)),
      tous.map((x) => x.id + ':' + JSON.stringify(x.cip)).join(' '));
    const liste = tous.map((x) => "'" + x.id + "'").join(',');
    SAUVE.forEach((t) => exec('DROP TABLE IF EXISTS zzpic_' + t + '; CREATE TABLE zzpic_' + t + ' AS SELECT * FROM ' + t + ' WHERE lg_FAMILLE_ID IN (' + liste + ')'));
    /* assurance : deux organismes, trois clients a taux differents */
    const TP1 = A.tiersPayant('PIC1', '1'), TP2 = A.tiersPayant('PIC2', '1');
    const clients = [[70, 20], [80, 15], [60, 30]].map(([a, b], k) => { A.clientAssure(null, 'PICA' + k, [{ tp: TP1, taux: a }, { tp: TP2, taux: b }]); return { nom: A.MARQUE + ' PICA' + k, complementaire: TP2 }; });
    const nbTp = q("SELECT COUNT(*) FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID IN ('" + TP1 + "', '" + TP2 + "')");
    const nbLiens = q("SELECT COUNT(*) FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '" + A.MARQUE + "-CL-PICA%'");
    if (nbTp !== '2' || nbLiens !== '6') { throw new Error('jeu d\'essai assurance incomplet : ' + nbTp + ' organismes, ' + nbLiens + ' liens client-organisme'); }
    /* ticket monnaie : creation active, plafond 1 000 F par ticket, plafond de session large (journee entiere) */
    parametre('KEY_TICKET_MONNAIE_CREATION_ACTIF', '1');
    parametre('KEY_TICKET_MONNAIE_PLAFOND', '1000');
    parametre('KEY_TICKET_MONNAIE_PLAFOND_SESSION', '100000000');
    /* bons de livraison a entrer par le poste achats : lignes sur des produits vendus aux caisses (contention reelle) */
    const iAchats = NB_CAISSES + NB_TERMINAUX + ROLES_MM.indexOf('achats');
    const grossiste = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1");
    if (ROLES_MM.includes('achats')) {
      for (let k = 0; k < NB_BL; k++) {
        const bl = { BL: MARQUE_PIC + '-BL-' + k, ORD: MARQUE_PIC + '-ORD-' + k, REF: MARQUE_PIC + String(Date.now()).slice(-5) + k };
        const lignesBl = Array.from({ length: LIGNES_BL }, (_, j) => etat.produits[(k * 3 + j) % etat.produits.length].id).map((x) => "'" + x + "'").join(',');
        exec("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
          + " VALUES ('" + bl.ORD + "', '" + bl.REF + "', " + LIGNES_BL + ", '" + grossiste + "', '" + idUser(iAchats) + "', 'is_Process', NOW(), NOW(), 0, 0, 0);"
          + "INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)"
          + " SELECT '" + bl.BL + "', '" + bl.REF + "', NOW(), SUM(2 * f.int_PAF), 0, SUM(2 * f.int_PAF), '" + bl.ORD + "', 'enable', NOW(), NOW(), '" + idUser(iAchats) + "' FROM t_famille f WHERE f.lg_FAMILLE_ID IN (" + lignesBl + ");"
          + "INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE,"
          + " int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)"
          + " SELECT CONCAT('" + bl.BL + "-D', f.lg_FAMILLE_ID), '" + grossiste + "', f.lg_FAMILLE_ID, '" + bl.BL + "', 2, 0, 0, f.int_PRICE, f.int_PRICE, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID,"
          + " 'enable', NOW(), NOW(), 0, 0, s.int_NUMBER_AVAILABLE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
          + ' WHERE f.lg_FAMILLE_ID IN (' + lignesBl + ')');
        etat.bons.push(bl);
      }
    }

    /* ---- surveillance ---- */
    pid = await trouverPid();
    ok('Precondition : processus Java de ' + process.env.E2E_DOMAINE + ' trouve (mesures processeur, memoire, tas)', !!pid, pid);
    if (pid) { ps = suivreCpuJvm(); }
    minuteur = setInterval(() => { relever().catch(() => {}); }, 5000);

    /* ---- CIBLE=creation : test cible de l'interblocage a la creation de vente (13/12) ----
       Les comptes des terminaux creent en meme temps des ventes avec l'en-tete anti-doublon X-Client-Ref (chemin de
       l'ecran de vente et de Prestige Vente App : SalesRessource.creerVente -> MobileClientRefService). Attendu : aucune
       creation refusee, aucun interblocage au journal. Constat de l'essai de pic : « Deadlock » sur la mise a jour de
       mobile_client_ref (creerDansUneTransaction), vente refusee a l'ecran (« Produit non ajoute »). */
    if (process.env.CIBLE === 'creation') {
      const TOURS = Number(process.env.CREATIONS_TOURS || 15), PAR = Number(process.env.CREATIONS_PAR_COMPTE || 3);
      const sessions = [];
      for (let i = NB_CAISSES; i < NB_CAISSES + NB_TERMINAUX; i++) {
        const r = await fetch(C.URL_BASE + '/api/v1/user/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: login(i), password: 'e2etest' }) });
        const cookie = (r.headers.get('set-cookie') || '').split(';')[0];
        if (r.status !== 200 || !cookie) { throw new Error('connexion ' + login(i) + ' : HTTP ' + r.status); }
        sessions.push({ i, cookie });
      }
      const refuses = [], http = {}, ids = new Set(), clotureKo = [], clotureesIds = []; let creees = 0, envoyees = 0, cloturees = 0, aCloturer = [];
      /* compteur du jour des comptes de l'essai (emplacement de numerotation) et stock des produits, avant les operations */
      const empl = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + idUser(sessions[0].i) + "'");
      const jour = q("SELECT DATE_FORMAT(CURDATE(), '%Y%m%d')");
      const compteur = () => { const c = q("SELECT CONCAT(last_int_value, '|', last_int_tmp_value) FROM reference WHERE id = '" + jour + "' AND emplacement_id = '" + empl + "' AND devis = 0");
        return c ? c.split('|').map(Number) : [0, 0]; };
      const stocks = () => new Map(q("SELECT lg_FAMILLE_ID, int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '1' AND lg_FAMILLE_ID IN ("
        + etat.produits.map((x) => "'" + x.id + "'").join(',') + ')').split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')).map(([a, b]) => [a, Number(b)]));
      /* COMPTEUR_NEUF=1 : premiere vente du jour (constat du 14/12 00:12, 29 creations refusees sur 30 : erreur 1467 a la
         creation simultanee de la ligne du compteur du jour) ; la ligne du jour est retiree, Prestige la recree depuis le
         plus grand numero deja donne ce jour (compteurDuJour) */
      let compteurAvant = compteur();
      if (process.env.COMPTEUR_NEUF === '1') {
        exec("DELETE FROM reference WHERE id = '" + jour + "' AND emplacement_id = '" + empl + "' AND devis = 0");
        const max = q("SELECT COALESCE(MAX(CAST(SUBSTRING(p.str_REF, 8) AS SIGNED)), 0) FROM t_preenregistrement p JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID"
          + " WHERE p.dt_UPDATED >= CURDATE() AND p.str_REF LIKE CONCAT(DATE_FORMAT(CURDATE(), '%y%m%d'), '\\_%') AND p.str_STATUT = 'is_Closed' AND u.lg_EMPLACEMENT_ID = '" + empl + "'");
        console.log('   compteur du jour retire (etait ' + compteurAvant.join('/') + ') : recree a ' + max + '/0 par la premiere creation');
        compteurAvant = [Number(max), 0];
      }
      const stocksAvant = stocks();
      const poster = (se, url, corps, ent) => fetch(C.URL_BASE + '/api/' + url, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Cookie: se.cookie,
        'X-Prestige-Utilisateur': idUser(se.i) }, ent || {}), body: JSON.stringify(corps) }).then(async (r) => { let o = {}; const t = await r.text(); try { o = JSON.parse(t); } catch (e) { o = { brut: t.slice(0, 120) }; } o.http = r.status; return o; })
        .catch((e) => ({ http: 0, msg: String(e) }));
      /* cloture d'une vente du tour precedent, en meme temps que les creations du tour : meme chemin que le terminal */
      const dureesCreation = [], dureesCloture = [];
      const cloturer = async (v) => {
        const tc = Date.now();
        const n = (await poster(v.se, 'v1/vente/net/vno', { venteId: v.id, remiseId: '', checkUg: false })).data || {};
        const net = n.montantNet;
        const c = await poster(v.se, 'v1/vente/cloturer/vno', { venteId: v.id, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '', userVendeurId: idUser(v.se.i), montantRecu: net,
          montantRemis: 0, montantPaye: net, totalRecap: net, partTP: 0, typeRegleId: '1', clientId: '', nom: '', commentaire: '', banque: '', lieux: '', marge: n.marge || 0, data: n,
          reglements: [{ typeReglement: '1', montant: net, montantAttentu: net }] }, {});
        if (c.http === 200 && c.success === true) { cloturees++; clotureesIds.push(v); dureesCloture.push(Date.now() - tc); } else { clotureKo.push({ compte: login(v.se.i), http: c.http, msg: String(c.msg || c.brut || '').slice(0, 120) }); }
      };
      const t0 = Date.now();
      for (let tour = 0; tour <= TOURS; tour++) {
        const precedentes = aCloturer; aCloturer = [];
        await Promise.all(precedentes.map(cloturer).concat(tour === TOURS ? [] : sessions.flatMap((se) => Array.from({ length: PAR }, async (_, j) => {
          const pr = etat.produits[(tour * 7 + se.i * 3 + j) % etat.produits.length];
          const corps = { typeVenteId: '1', natureVenteId: '1', produitId: pr.id, itemPu: pr.pu, qte: 1, qteServie: 1, devis: false, prevente: false, remiseId: '', userVendeurId: idUser(se.i), venteId: null };
          envoyees++;
          const tk = Date.now();
          const o = await poster(se, 'v1/vente/add/vno', corps, { 'X-Client-Ref': MARQUE_PIC + '-RAF-' + Date.now().toString(36) + '-' + tour + '-' + se.i + '-' + j });
          http[o.http] = (http[o.http] || 0) + 1;
          if (o.http === 200 && o.data && o.data.lgPREENREGISTREMENTID) { dureesCreation.push(Date.now() - tk); creees++; ids.add(o.data.lgPREENREGISTREMENTID); if (j === 0) { aCloturer.push({ se, id: o.data.lgPREENREGISTREMENTID, produit: pr.id }); } }
          else { refuses.push({ tour, compte: login(se.i), http: o.http, msg: String(o.msg || o.brut || '').slice(0, 120) }); }
        }))));
      }
      const resume = (d) => { const t = d.slice().sort((a, b) => a - b); const c = (q) => t.length ? t[Math.min(t.length - 1, Math.floor(q * t.length))] : 0;
        return 'mediane ' + c(0.5) + ' ms, 9e decile ' + c(0.9) + ' ms, max ' + (t[t.length - 1] || 0) + ' ms (' + t.length + ')'; };
      console.log('   durees (sans valeur de mesure si MESURE=0) : creations reussies ' + resume(dureesCreation) + ' ; clotures reussies ' + resume(dureesCloture));
      const jr = journalGrave();
      const graves = jr.graves.filter((l) => /Deadlock|Lock wait timeout/i.test(l));
      console.log('   creations simultanees : ' + envoyees + ' envoyees en ' + TOURS + ' tours de ' + sessions.length * PAR + ', ' + creees + ' creees, ' + refuses.length + ' refusees, HTTP ' + JSON.stringify(http)
        + ', ' + cloturees + ' cloturees, ' + clotureKo.length + ' clotures refusees, ' + (Date.now() - t0) + ' ms');
      const enBase = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_USER_ID IN (" + sessions.map((se) => "'" + idUser(se.i) + "'").join(',') + ") AND dt_CREATED >= '" + DEBUT + "'")
        .split(/\r?\n/).filter(Boolean);
      const memes = enBase.length === ids.size && enBase.every((x) => ids.has(x));
      ok('Creation de vente simultanee avec X-Client-Ref : aucune creation refusee (' + envoyees + ' envoyees)', envoyees > 0 && envoyees === TOURS * sessions.length * PAR && refuses.length === 0 && creees === envoyees,
        JSON.stringify(refuses.slice(0, 5)));
      ok('Clotures simultanees aux creations : aucune refusee (' + (cloturees + clotureKo.length) + ', une par compte et par tour)', cloturees === TOURS * sessions.length && clotureKo.length === 0,
        JSON.stringify(clotureKo.slice(0, 5)));
      ok('Creation de vente simultanee : ventes en base = ventes creees, une a une (' + creees + ')', memes, 'base ' + enBase.length + ' / creees ' + ids.size);
      /* coherence des numeros : definitifs uniques et consecutifs, le compteur avance d'autant que de clotures (et de
         creations pour les numeros provisoires) ; aucun numero perdu ni donne deux fois */
      const compteurApres = compteur();
      const refs = clotureesIds.length ? q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (" + clotureesIds.map((v) => "'" + v.id + "'").join(',') + ')')
        .split(/\r?\n/).filter(Boolean) : [];
      const nums = refs.map((r) => Number((r.match(/^\d{6}_(\d{5})$/) || [])[1])).sort((a, b) => a - b);
      const attendus = Array.from({ length: cloturees }, (_, k) => compteurAvant[0] + 1 + k);
      ok('Numeros des ventes cloturees : uniques, consecutifs, du compteur du jour (' + cloturees + ', de ' + (compteurAvant[0] + 1) + ' a ' + compteurApres[0] + ')',
        refs.length === cloturees && JSON.stringify(nums) === JSON.stringify(attendus) && compteurApres[0] - compteurAvant[0] === cloturees,
        'compteur ' + compteurAvant.join('/') + ' -> ' + compteurApres.join('/') + ' ; numeros ' + nums.slice(0, 5).join(',') + '... (' + refs.length + ')');
      ok('Numeros provisoires : le compteur avance d\'autant que de ventes creees (' + creees + ')', compteurApres[1] - compteurAvant[1] === creees,
        compteurAvant[1] + ' -> ' + compteurApres[1]);
      /* bilan : stock de chaque produit = avant - ventes cloturees de ce produit ; une transaction de caisse, une recette,
         un reglement et un mouvement de stock par vente cloturee, ni plus ni moins */
      const stocksApres = stocks();
      const ecartsStock = etat.produits.filter((x) => stocksAvant.get(x.id) - clotureesIds.filter((v) => v.produit === x.id).length !== stocksApres.get(x.id))
        .map((x) => x.id + ' ' + stocksAvant.get(x.id) + '->' + stocksApres.get(x.id) + ' (' + clotureesIds.filter((v) => v.produit === x.id).length + ' vendus)');
      ok('Bilan du stock : avant - ventes cloturees = apres, produit par produit (' + etat.produits.length + ' produits)', ecartsStock.length === 0, ecartsStock.slice(0, 5).join(' ; '));
      const listeC = clotureesIds.length ? clotureesIds.map((v) => "'" + v.id + "'").join(',') : "''";
      const parVente = (sql) => q(sql).split(/\r?\n/).filter(Boolean).length;
      const mvtKo = parVente("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID IN (" + listeC + ") AND (SELECT COUNT(*) FROM mvttransaction m WHERE m.pkey = p.lg_PREENREGISTREMENT_ID) <> 1");
      const recKo = parVente("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID IN (" + listeC + ") AND (SELECT COUNT(*) FROM t_recettes r WHERE r.str_REF_FACTURE = p.lg_PREENREGISTREMENT_ID) <> 1");
      const regKo = parVente("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID IN (" + listeC + ") AND (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID) <> 1");
      const hmvtKo = parVente("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID IN (" + listeC + ") AND (SELECT COUNT(*) FROM hmvtproduit h JOIN t_preenregistrement_detail d"
        + " ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID) <> 1");
      const fermeesKo = parVente("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (" + listeC + ") AND str_STATUT <> 'is_Closed'");
      ok('Bilan des clotures : chaque vente cloturee fermee en base, avec une transaction de caisse, une recette, un reglement et un mouvement de stock (' + cloturees + ')',
        cloturees > 0 && fermeesKo + mvtKo + recKo + regKo + hmvtKo === 0, 'non fermees ' + fermeesKo + ', transactions ' + mvtKo + ', recettes ' + recKo + ', reglements ' + regKo + ', mouvements ' + hmvtKo);
      ok('Journal du serveur : lu, aucun interblocage ni attente de verrou depassee pendant les creations', jr.lu && graves.length === 0, (jr.lu ? '' : 'journal non lu ; ') + graves.length + ' : ' + graves.slice(0, 3).join(' | '));
      return;
    }

    /* ---- postes ---- */
    const dossier = SORTIE;
    const produitsCfg = etat.produits.map((x) => ({ id: x.id, cip: x.cip, pu: x.pu }));
    for (let i = 0; i < NB_CAISSES; i++) {
      lancer('poste-caisse.js', { genre: 'caisse', poste: i + 1, login: login(i), nav: NAVS[i % NAVS.length], produits: produitsCfg,
        produitAvoir: { id: etat.produitsAvoir[i].id, cip: etat.produitsAvoir[i].cip }, qteAvoir: 3, clientsAssures: clients, spouleurMs: SPOULEUR_MS, pas: PAS, dossier, garderTickets: true });
      await pause(4000); // connexions etalees, comme une ouverture de pharmacie
    }
    for (let i = 0; i < NB_TERMINAUX; i++) {
      const k = NB_CAISSES + i;
      lancer('poste-terminal.js', { genre: 'terminal', poste: i + 1, login: login(k), userId: idUser(k), produits: produitsCfg, pas: PAS, graine: GRAINE,
        latenceMin: Number(process.env.LATENCE_MIN || 30), latenceMoy: Number(process.env.LATENCE_MOY || 150), coupureToutes: Number(process.env.COUPURE_TOUTES || 90),
        coupureMin: Number(process.env.COUPURE_MIN || 2), coupureMax: Number(process.env.COUPURE_MAX || 12) });
    }
    ROLES_MM.forEach((role, j) => {
      const k = NB_CAISSES + NB_TERMINAUX + j;
      lancer('poste-multimedia.js', { genre: 'multimedia', poste: j + 1, role, login: login(k), produits: produitsCfg, grossiste, dossier,
        bons: role === 'achats' ? etat.bons.map((x) => x.BL) : [], pauseMs: FORME === 'journee' ? 20000 : 5000 });
    });
    const limitePrets = Date.now() + 8 * 60000;
    while (postes.some((x) => !x.pret && !x.fini) && Date.now() < limitePrets) { await pause(500); }
    const nonPrets = postes.filter((x) => !x.pret).map((x) => x.nom);
    ok('Tous les postes connectes et prets (' + postes.length + ')', nonPrets.length === 0, nonPrets.join(', ') + ' ' + JSON.stringify(pannes).slice(0, 400));
    if (nonPrets.length) { throw new Error('postes non prets : ' + nonPrets.join(', ')); }

    /* ---- distribution des clients ---- */
    const nTerm = NB_TERMINAUX ? Math.round(VENTES * PART_TERMINAUX) : 0;
    const opts = { forme: FORME, acceleration: ACCELERATION, reprise: REPRISE, ecartMs: Number(process.env.ECART_MS || 800) };
    const suiteCaisse = R.arrivees(profil, Object.assign({ ventes: VENTES - nTerm, graine: GRAINE }, opts));
    const suiteTerm = nTerm ? R.arrivees(profil, Object.assign({}, opts, { ventes: nTerm, graine: GRAINE + 7, ecartMs: (opts.ecartMs * (VENTES - nTerm)) / nTerm })) : [];
    fs.writeFileSync(path.join(SORTIE, 'arrivees.json'), JSON.stringify({ caisse: R.resume(suiteCaisse), terminaux: R.resume(suiteTerm) }, null, 1));
    console.log('   arrivees : caisses ' + JSON.stringify(R.resume(suiteCaisse)) + ' ; terminaux ' + JSON.stringify(R.resume(suiteTerm)));
    etat.debutPic = Date.now();
    postes.filter((x) => x.cfg.genre === 'multimedia').forEach((x) => x.enfant.send({ cmd: 'go' }));
    const files = { caisse: suiteCaisse.slice(), terminal: suiteTerm.slice() };
    const limite = etat.debutPic + DUREE_MAX_MIN * 60000;
    while ((files.caisse.length || files.terminal.length) && Date.now() < limite) {
      const ecoule = Date.now() - etat.debutPic;
      for (const genre of ['caisse', 'terminal']) {
        while (files[genre].length && files[genre][0].t <= ecoule) {
          /* file unique au comptoir : le poste libre depuis le plus longtemps sert le client suivant */
          const libre = postes.filter((x) => x.cfg.genre === genre && x.libre && !x.fini).sort((a, b) => a.depuis - b.depuis)[0];
          if (!libre) { break; }
          const client = files[genre].shift();
          client.arrivee = etat.debutPic + client.t;
          libre.libre = false;
          libre.enfant.send({ cmd: 'client', client });
        }
      }
      await pause(100);
    }
    ok('Tous les clients servis dans la duree maximale (' + DUREE_MAX_MIN + ' min)', !files.caisse.length && !files.terminal.length, files.caisse.length + ' + ' + files.terminal.length + ' restants');
    /* dernieres ventes en cours, puis fin des postes */
    const limiteFin = Date.now() + 5 * 60000;
    while (postes.some((x) => x.cfg.genre !== 'multimedia' && !x.libre && !x.fini) && Date.now() < limiteFin) { await pause(200); }
    etat.finPic = Date.now();
    postes.forEach((x) => { if (!x.fini) { x.enfant.send({ cmd: 'fin' }); } });
    const limiteSortie = Date.now() + 12 * 60000;
    while (postes.some((x) => !x.fini) && Date.now() < limiteSortie) { await pause(500); }
    postes.filter((x) => !x.fini).forEach((x) => { try { x.enfant.kill(); } catch (e) { /* */ } });
    clearInterval(minuteur); minuteur = null;
    await relever().catch(() => {});

    /* ---- analyse : criteres, rapprochement, bilan ---- */
    const analyse = require('./analyse-pic').analyser({ q, ok, A, L, etat, ventes, tickets, compteurs, gestes, erreurs, evenements, pannes, pdfs, bls, ouvertes, requetes, releves,
      journal: journalGrave(), DEBUT, sansMultimedia: ROLES_MM.length === 0, PLAFOND, PENTE, PENTE_FRAPPE, VERROU_MAX_S, ECHANTILLON, SPOULEUR_MS, comptes: { login, idUser, caisses: NB_CAISSES, terminaux: NB_TERMINAUX },
      nbComptes, idsComptes: Array.from({ length: nbComptes }, (_, i) => idUser(i)) });
    fs.writeFileSync(path.join(SORTIE, 'resultats.json'), JSON.stringify({ forme: FORME, ventes: VENTES, serveur: C.URL_BASE, base: DB, debut: etat.debutPic, fin: etat.finPic,
      plafonds: PLAFOND, analyse, releves, compteurs, gestes, ventes: ventes.map((v) => Object.assign({}, v, { frappe: undefined, taches: undefined, documents: undefined })),
      tickets: tickets.map((t) => Object.assign({}, t, { documents: undefined })), erreurs, evenements, pannes }, null, 1));
    RAPPORT.ecrire(path.join(SORTIE, 'rapport.html'), { forme: FORME, ventesDemandees: VENTES, base: DB, serveur: C.URL_BASE, debut: etat.debutPic, fin: etat.finPic, plafonds: PLAFOND,
      analyse, releves, compteurs, ventes, requetes, gestes, spouleurMs: SPOULEUR_MS, verrouMaxS: VERROU_MAX_S });
    console.log('   compte rendu : ' + path.join(SORTIE, 'rapport.html'));
  } catch (e) {
    ok('Deroulement sans exception', false, String(e && e.stack || e).slice(0, 800));
  } finally {
    if (minuteur) { clearInterval(minuteur); }
    if (ps) { try { ps.kill(); } catch (e) { /* */ } }
    postes.filter((x) => !x.fini).forEach((x) => { try { x.enfant.kill(); } catch (e) { /* */ } });
    await pause(2000);
    nettoyer(etat, avant);
    G.leverVerrous();
    const ko = A.bilan();
    process.exit(ko ? 1 : 0);
  }
})();

/* ---------- nettoyage : tout ce que l'essai a cree, par sa marque ---------- */
function nettoyer(etat, avant) {
  const ids = Array.from({ length: NB_CAISSES + NB_TERMINAUX + ROLES_MM.length }, (_, i) => "'" + idUser(i) + "'").join(',');
  const debut = DEBUT;
  if (!FORMAT_DATE.test(debut)) { console.log('  (nettoyage) debut illisible, aucune suppression'); return; }
  try {
    /* ventes des comptes de l'essai (et leurs descendantes) : nettoyees par audits/commun.js */
    q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_USER_ID IN (" + ids + ") AND dt_CREATED >= '" + debut + "'").split(/\r?\n/).filter(Boolean)
      .forEach((v) => { if (!A.etat.ventes.includes(v)) { A.etat.ventes.push(v); } });
    const bons = etat.bons.length ? etat.bons : [];
    const etapes = [
      /* ticket monnaie des ventes de l'essai */
      "CREATE TEMPORARY TABLE zp_tm AS SELECT id FROM ticket_monnaie WHERE createur_id IN (" + ids + ") AND created_at >= '" + debut + "'",
      'DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM zp_tm)',
      "DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM zp_tm) OR (user_id IN (" + ids + ") AND created_at >= '" + debut + "')",
      'DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM zp_tm)',
      /* anti-doublon des terminaux */
      "DELETE FROM mobile_client_ref WHERE (ref LIKE 'PIC-T%' OR ref LIKE '" + MARQUE_PIC + "-RAF-%') AND created_at >= '" + debut + "'",
      /* references anti-doublon posees par l'ecran de vente (web-...) pour les ventes de l'essai et leurs descendantes */
      'DELETE FROM mobile_client_ref WHERE entity_id IN (' + (A.ventesDuTest().map((x) => "'" + x + "'").join(',') || "'-'") + ')',
      /* mouvements de caisse, journal, notifications, sessions des comptes de l'essai */
      "CREATE TEMPORARY TABLE zp_mc AS SELECT lg_MVT_CAISSE_ID id FROM t_mvt_caisse WHERE lg_USER_ID IN (" + ids + ") AND dt_CREATED >= '" + debut + "'",
      'DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM zp_mc)',
      'DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM zp_mc)',
      'DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM zp_mc)',
      "DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE user_id IN (" + ids + ") AND created_at >= '" + debut + "')",
      "DELETE FROM notification WHERE user_id IN (" + ids + ") AND created_at >= '" + debut + "'",
      "DELETE FROM t_event_log WHERE lg_USER_ID IN (" + ids + ") AND dt_CREATED >= '" + debut + "'",
      "DELETE FROM t_session_utilisateur WHERE lg_USER_ID IN (" + ids + ") AND debut >= '" + debut + "'",
      /* commandes passees par le poste achats */
      "CREATE TEMPORARY TABLE zp_o AS SELECT lg_ORDER_ID id FROM t_order WHERE (lg_USER_ID IN (" + ids + ") AND dt_CREATED >= '" + debut + "') OR lg_ORDER_ID LIKE '" + MARQUE_PIC + "-ORD-%'",
      ...bons.map((b) => "DELETE FROM hmvtproduit WHERE pkey LIKE '" + b.BL + "-D%'"),
      ...bons.map((b) => "DELETE FROM mvttransaction WHERE pkey = '" + b.BL + "'"),
      ...bons.map((b) => "DELETE e FROM t_etiquette e JOIN t_warehouse w ON w.str_CODE_ETIQUETTE = e.str_CODE AND w.lg_FAMILLE_ID = e.lg_FAMILLE_ID"
        + " AND ABS(TIMESTAMPDIFF(SECOND, w.dt_CREATED, e.dt_CREATED)) <= 2 WHERE w.str_REF_LIVRAISON = '" + b.REF + "'"),
      ...bons.map((b) => "DELETE FROM t_warehouse WHERE str_REF_LIVRAISON = '" + b.REF + "'"),
      ...bons.map((b) => "DELETE FROM t_lot WHERE str_REF_LIVRAISON = '" + b.REF + "'"),
      ...bons.map((b) => "DELETE FROM notification WHERE entity_ref = '" + b.BL + "'"),
      "DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID LIKE '" + MARQUE_PIC + "-BL-%'",
      "DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '" + MARQUE_PIC + "-BL-%'",
      'DELETE FROM t_order_detail WHERE lg_ORDER_ID IN (SELECT id FROM zp_o)',
      'DELETE FROM t_order WHERE lg_ORDER_ID IN (SELECT id FROM zp_o)',
    ];
    const sortie = require('child_process').spawnSync('mariadb', [...C.ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--force', DB], { input: etapes.join(';\n') + ';', encoding: 'utf8' });
    (sortie.stderr || '').split(/\r?\n/).filter((l) => /ERROR/.test(l)).forEach((l) => console.log('  (nettoyage) ' + l.slice(0, 300)));
  } catch (e) { console.log('  (nettoyage) ' + String(e.message).slice(0, 300)); }
  /* ventes, clients, organismes, stocks des produits, parametres */
  /* audits/commun.js lit les ventes a retirer sans temoin : repris tant qu'il en reste (lecture sure) */
  const restantes = () => Number(q('SELECT COUNT(*) FROM t_preenregistrement WHERE lg_USER_ID IN (' + ids + ") AND dt_CREATED >= '" + debut + "'"));
  for (let tour = 1; tour <= 4; tour++) {
    q('SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_USER_ID IN (' + ids + ") AND dt_CREATED >= '" + debut + "'").split(/\r?\n/).filter(Boolean)
      .forEach((v) => { if (!A.etat.ventes.includes(v)) { A.etat.ventes.push(v); } });
    try { A.nettoyer(); } catch (e) { console.log('  (nettoyage des ventes) ' + String(e.message).slice(0, 300)); }
    if (!restantes()) { break; }
    console.log('  (nettoyage des ventes) ventes de l\'essai encore en base, tour ' + (tour + 1));
  }
  remettre();
  try {
    const tous = (etat.produits || []).concat(etat.produitsAvoir || []);
    if (tous.length && q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'zzpic_t_famille'") === '1') {
      /* les copies ne partent que si TOUT est remis : sinon elles restent pour reprendre (NETTOYER_SEUL=1) */
      const reste = remiseIdentique.remettreTout({ q, exec }, SAUVE.map((t) => [t, 'zzpic_' + t]));
      ok('Fiches, codes grossiste et lots des ' + tous.length + ' produits remis a l\'identique', !reste, reste);
      const liste = tous.map((x) => "'" + x.id + "'").join(',');
      exec("DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (" + liste + ") AND dt_CREATED >= '" + DEBUT + "'");
      exec("DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN (" + liste + ") AND dt_CREATED >= '" + DEBUT + "'");
    }
    /* caisses ouvertes et comptes crees par l'essai */
    if (caissesOuvertes.length) { exec('DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID IN (' + caissesOuvertes.map((x) => "'" + x + "'").join(',') + ')'); }
    /* chaque compte a part, en une transaction : un compte encore reference (lot, vente) reste, les autres partent */
    const gardes = [];
    comptesCrees.forEach((i) => { try { exec("START TRANSACTION; DELETE FROM t_role_user WHERE lg_USER_ID = '" + idUser(i) + "'; DELETE FROM t_user WHERE lg_USER_ID = '" + idUser(i) + "'; COMMIT"); }
      catch (e) { gardes.push(login(i)); } });
    if (gardes.length) { console.log('  (comptes) encore references, gardes : ' + gardes.join(', ')); }
  } catch (e) { console.log('  (remise des produits) ' + String(e.message).slice(0, 300)); }
  if (avant) {
    const apres = compter();
    const ecarts = Object.keys(avant).filter((t) => apres[t] !== avant[t]).map((t) => t + ' ' + avant[t] + ' -> ' + apres[t]);
    ok('Bilan apres nettoyage : chaque table revenue a son nombre de lignes d\'avant l\'essai (' + Object.keys(avant).length + ' tables)', ecarts.length === 0, ecarts.join(' ; '));
    fs.writeFileSync(path.join(SORTIE, 'bilan-tables.json'), JSON.stringify({ avant, apres, ecarts }, null, 1));
  }
}
