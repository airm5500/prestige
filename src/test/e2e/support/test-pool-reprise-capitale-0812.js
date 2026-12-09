/* REPRISE DU POOL APRES UNE COUPURE (journaux des postes de capitale, 08/12, defaut H).
 *
 * Cinq postes de capitale gardaient le reglage du 30/11 : 6 essais de connexion toutes les 10 s, tout le pool jete sur
 * une connexion morte. Payara fait ces essais pendant la requete de la caissiere : une coupure de quelques secondes
 * figeait la caisse 2 a 5 min. Le controle du demarrage (journal du support) ne le disait pas, et le script conseille
 * aux postes (1-configurer-payara.ps1 -PoolSeulement) ne le corrigeait pas.
 *
 * Parcours reel, sur un domaine d'essai :
 *  1. pool regle comme a capitale (verification, delais, tcpKeepAlive en place ; 6 essais x 10 s ; fail-all) ; domaine
 *     redemarre ;
 *  2. journal du support : le controle du demarrage leve une anomalie qui nomme la reprise du pool et la commande a
 *     passer ; RAPPROCHEMENT avec l'onglet Reglages de « Stabilite du serveur » (meme verdict, memes valeurs) ;
 *  3. coupure de la base (port du pool) : une requete d'ecran reste figee plus de 30 s ;
 *  4. script des postes passe tel quel (-PoolSeulement -Redemarrer) : reprise remise au defaut de Payara (asadmin) ;
 *  5. journal : plus d'anomalie du pool au demarrage ; onglet Reglages : OK ;
 *  6. meme coupure : la requete echoue en moins de 5 s, et la suivante repasse des le retour de la base.
 * Retires a la fin : reglages du pool d'origine (relus et verifies), lignes du journal creees par le test ; les lignes
 * de controle deja presentes sont mises de cote pendant l'essai puis rendues telles quelles.
 * Lancement : BASE=http://localhost:17090/prestige DOMAINE_ADMIN=17048 DOMAINE=domain10 node src/test/e2e/support/test-pool-reprise-capitale-0812.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const path = require('path');
const { execFileSync } = require('child_process');
const JOURNAL = require('./coupure-domaine-0812').journal;

const ADMIN = process.env.DOMAINE_ADMIN || '17048';
const DOMAINE = process.env.DOMAINE || 'domain10';
const POOL = process.env.POOL || 'laborex_pool';
const ASADMIN_BAT = process.env.ASADMIN_BAT || 'D:\\payara5\\payara5\\bin\\asadmin.bat';
const SCRIPT = process.env.SCRIPT_POOL || path.join(__dirname, '..', '..', '..', '..', 'outils', 'officine', '1-configurer-payara.ps1');
if (ADMIN === '4848') { console.log('Refus : jamais sur domain1 (port 4848)'); process.exit(2); }
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sNr', '-e', s], { encoding: 'utf8' }).trim();
const asadmin = (...a) => execFileSync('asadmin', ['--port', ADMIN, ...a], { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const P = `resources.jdbc-connection-pool.${POOL}.`;
const CLES = ['fail-all-connections', 'connection-creation-retry-attempts', 'connection-creation-retry-interval-in-seconds',
  'connection-validation-method', 'validation-classname', 'is-connection-validation-required',
  'property.connectTimeout', 'property.socketTimeout', 'property.tcpKeepAlive', 'property.portNumber'];
const CAPITALE = { 'connection-validation-method': 'custom-validation',
  'validation-classname': 'org.glassfish.api.jdbc.validation.MySQLConnectionValidation', 'is-connection-validation-required': 'true',
  'property.connectTimeout': '5000', 'property.socketTimeout': '600000', 'property.tcpKeepAlive': 'true',
  'fail-all-connections': 'true', 'connection-creation-retry-attempts': '6', 'connection-creation-retry-interval-in-seconds': '10' };

function lirePool() {
  const m = {};
  for (const l of asadmin('get', P + '*').split(/\r?\n/)) {
    const x = /^resources\.jdbc-connection-pool\.[^.]+\.(.+?)=(.*)$/.exec(l.trim());
    if (x && !/password/i.test(x[1])) { m[x[1]] = x[2]; }
  }
  return m;
}
function poser(m) {
  const args = Object.keys(m).map((k) => `${P}${k}=${m[k]}`);
  if (args.length) { asadmin('set', ...args); }
}
async function demarre(url) {
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(url + '/security/index.html'); if (r.status === 200) { return true; } } catch (e) { /* attente */ }
    await attendre(5000);
  }
  return false;
}
async function redemarrer() {
  asadmin('restart-domain', DOMAINE);
  return demarre(vues.BASE);
}

let INITIAL = null;
let remis = false;
function remettre() {
  if (!INITIAL || remis) { return; }
  remis = true;
  const m = {};
  for (const k of CLES) {
    m[k] = INITIAL[k] === undefined ? '' : INITIAL[k];
  }
  try { poser(m); asadmin('flush-connection-pool', POOL); } catch (e) { console.log('REMISE DU POOL A FAIRE A LA MAIN : ' + e.message); }
}

let PARQUES = '';
let SIGNATURES = [];
const SAUVEGARDE = path.join(ENV_E2E.TMP || require('os').tmpdir(), 'signatures-preflight-e2e0812.json');
let DEBUT;
function parquer() {
  const l = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(id, '=', signature)), '') FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:preflight-%'");
  SIGNATURES = l ? l.split(',').map((x) => x.split('=')) : [];
  require('fs').writeFileSync(SAUVEGARDE, JSON.stringify(SIGNATURES));
  PARQUES = SIGNATURES.map((x) => "'" + x[0] + "'").join(',');
  /* signature changee le temps de l'essai : le controle du demarrage cree une ligne neuve, avec son propre detail */
  if (PARQUES) { q(`UPDATE t_application_event SET signature = CONCAT('e2e0812-', LEFT(signature, 50)) WHERE id IN (${PARQUES})`); }
}
function rendre() {
  const nouveaux = q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(id)), '') FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:preflight-%'${PARQUES ? ` AND id NOT IN (${PARQUES})` : ''}`);
  if (nouveaux) {
    q(`DELETE FROM t_application_event_occurrence WHERE event_id IN (${nouveaux})`);
    q(`DELETE FROM t_application_event WHERE id IN (${nouveaux})`);
  }
  return nouveaux;
}

/* une requete d'ecran (liste des gardes) pendant la coupure : duree jusqu'a la reponse ou l'echec */
async function dureeRequete(p) {
  return p.evaluate(async () => {
    const t = Date.now(); let http = 0;
    try { const c = new AbortController(); const h = setTimeout(() => c.abort(), 200000);
      const r = await fetch('../api/v1/gardes', { signal: c.signal }); http = r.status; clearTimeout(h); } catch (e) { http = -1; }
    return { ms: Date.now() - t, http };
  });
}
async function couperEtMesurer(p) {
  poser({ 'property.portNumber': '1' });
  asadmin('flush-connection-pool', POOL);
  await attendre(1000);
  const m = await dureeRequete(p);
  poser({ 'property.portNumber': INITIAL['property.portNumber'] });
  asadmin('flush-connection-pool', POOL);
  return m;
}
async function reglagesEcran(p) {
  return p.evaluate(async () => { const r = await fetch('../api/v1/support/serveur/reglages'); const j = await r.json();
    const x = (j.data || []).find((l) => l.cle === 'pool-reprise'); return x ? { niveau: x.niveau, actuel: x.actuel } : { erreur: JSON.stringify(j).slice(0, 200) }; });
}
async function controleDemarrage(depuis) {
  for (let i = 0; i < 24; i++) {
    const l = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('§', url_ou_ecran, REPLACE(IFNULL(stack_extrait, ''), '\\n', ' ')) SEPARATOR '¤'), '') FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:preflight-%' AND last_seen_at >= '${depuis}'${PARQUES ? ` AND id NOT IN (${PARQUES})` : ''}`);
    if (l) { return l.split('¤').map((x) => { const [url, detail] = x.split('§'); return { url, detail }; }); }
    await attendre(5000);
  }
  return [];
}

process.on('exit', remettre);
(async () => {
  DEBUT = q('SELECT NOW()');
  INITIAL = lirePool();
  ok('Précondition : réglages du pool lus sur le domaine', /^[0-9]+$/.test(INITIAL['property.portNumber'] || ''), JSON.stringify(INITIAL).slice(0, 200));
  let b;
  try {
    parquer();
    /* 1. pool regle comme a capitale */
    poser(CAPITALE);
    const R1 = q('SELECT NOW()');
    ok('Domaine redémarré avec le pool de capitale', await redemarrer());
    const lu1 = lirePool();
    ok('asadmin : 6 essais toutes les 10 s, fail-all, délais en place', lu1['fail-all-connections'] === 'true' && lu1['connection-creation-retry-attempts'] === '6' && lu1['property.socketTimeout'] === '600000', JSON.stringify(lu1).slice(0, 200));
    /* 2. journal du support : controle du demarrage */
    const c1 = (await controleDemarrage(R1)).find((x) => /POOL/.test(x.url));
    ok('Journal du support : le contrôle du démarrage lève une anomalie du pool', !!c1, c1 && c1.url);
    ok("Journal : l'anomalie nomme la reprise du pool (6 essais toutes les 10 s, pool jeté)", !!c1 && /reprise du pool \(6 essais toutes les 10 s.*tout le pool jete/.test(c1.detail), c1 && c1.detail.slice(c1.detail.indexOf('manque'), c1.detail.indexOf('manque') + 200));
    ok('Journal : la commande à passer sur le poste est donnée', !!c1 && c1.detail.includes('1-configurer-payara.ps1 -PoolSeulement'), '');
    b = await ENV_E2E.lancer(chromium);
    const ps = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
    await vues.connexion(ps, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    const e1 = await reglagesEcran(ps);
    const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const m0 = await dureeRequete(p);
    ok("Précondition : la requête d'écran répond tant que la base est là", m0.http === 200 && m0.ms < 5000, m0.ms + ' ms, http ' + m0.http);
    ok('RAPPROCHEMENT : onglet Réglages « à ajuster », mêmes valeurs que le journal', e1.niveau === 'A_AJUSTER' && /6 essais toutes les 10 s/.test(e1.actuel || ''), JSON.stringify(e1));
    /* 3. coupure : requete figee */
    const m1 = await couperEtMesurer(p);
    ok('Réglage de capitale : une coupure fige la requête plus de 30 s', m1.ms > 30000, m1.ms + ' ms, http ' + m1.http);
    /* 4. script des postes, tel que conseille */
    const R2 = q('SELECT DATE_ADD(NOW(), INTERVAL 1 SECOND)');
    const tScript = Date.now();
    let sortie = '';
    try {
      sortie = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', SCRIPT, '-Asadmin', ASADMIN_BAT,
        '-PortAdmin', ADMIN, '-Domaine', DOMAINE, '-Pool', POOL, '-PoolSeulement', '-Redemarrer'], { encoding: 'utf8', timeout: 900000 });
    } catch (e) { sortie = 'ECHEC ' + e.message; }
    ok('Script des postes passé sans erreur', !/ECHEC|Exception/.test(sortie), sortie.split(/\r?\n/).filter((l) => /pool/i.test(l)).join(' | ').slice(0, 250));
    ok('Domaine redémarré par le script', await demarre(vues.BASE));
    const lu2 = lirePool();
    ok('asadmin : aucun essai pendant la requête, pool conservé (défaut de Payara)', lu2['fail-all-connections'] === 'false' && lu2['connection-creation-retry-attempts'] === '0', JSON.stringify({ f: lu2['fail-all-connections'], n: lu2['connection-creation-retry-attempts'] }));
    ok('asadmin : délais et vérification toujours en place', lu2['property.socketTimeout'] === '600000' && lu2['property.connectTimeout'] === '5000' && lu2['is-connection-validation-required'] === 'true', '');
    /* 5. plus d'anomalie du pool */
    await attendre(20000);
    const c2 = (await controleDemarrage(R2)).find((x) => /POOL/.test(x.url));
    /* retour de Codex (point 10) : « plus d'anomalie » ne vaut que si le controle du demarrage a bien tourne */
    const diag = JOURNAL(tScript, Date.now()).filter((r) => /Auto-diagnostic du support/.test(r.texte));
    ok('Précondition : le contrôle du démarrage a tourné après le script (server.log)', diag.length >= 1, diag.length);
    ok("Journal : plus d'anomalie du pool au démarrage", !c2, c2 && c2.detail.slice(0, 200));
    await vues.connexion(ps, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    const e2 = await reglagesEcran(ps);
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    ok('RAPPROCHEMENT : onglet Réglages OK, comme le journal', e2.niveau === 'OK', JSON.stringify(e2));
    /* 6. meme coupure : echec rapide, puis reprise */
    const m2 = await couperEtMesurer(p);
    ok('Réglage corrigé : la requête échoue en moins de 5 s pendant la coupure', m2.ms < 5000 && (m2.http >= 500 || m2.http === -1), m2.ms + ' ms, http ' + m2.http);
    await attendre(2000);
    const m3 = await dureeRequete(p);
    ok('Retour de la base : la requête suivante repasse, sans redémarrage', m3.http === 200 && m3.ms < 5000, m3.ms + ' ms, http ' + m3.http);
  } catch (e) {
    ok('Déroulement sans erreur', false, e.message);
  } finally {
    if (b) { await b.close(); }
    remettre();
    ok('Domaine redémarré avec les réglages d\'origine', await redemarrer());
    const fin = lirePool();
    const ecarts = CLES.filter((k) => (fin[k] || '') !== (INITIAL[k] || ''));
    ok('Réglages du pool d\'origine remis (relus sur le domaine)', ecarts.length === 0, ecarts.map((k) => k + '=' + fin[k] + ' au lieu de ' + INITIAL[k]).join(', '));
    const retires = rendre();
    for (const [id, sig] of SIGNATURES) { q(`UPDATE t_application_event SET signature = '${sig}' WHERE id = '${id}'`); }
    const restes = q(`SELECT COUNT(*) FROM t_application_event WHERE signature LIKE 'e2e0812-%'`);
    const rendues = SIGNATURES.every(([id, sig]) => q(`SELECT signature FROM t_application_event WHERE id = '${id}'`) === sig);
    if (restes === '0' && rendues) { require('fs').unlinkSync(SAUVEGARDE); }
    ok('Journal rendu : lignes du test retirées, lignes existantes rendues', restes === '0' && rendues, 'retirées : ' + (retires ? retires.split(',').length : 0));
    const n = res.filter(Boolean).length;
    console.log(`${n}/${res.length} ${n === res.length ? 'OK' : '— constat(s) reproduit(s) ou précondition(s) en échec'}`);
    process.exit(n === res.length ? 0 : 1);
  }
})();
