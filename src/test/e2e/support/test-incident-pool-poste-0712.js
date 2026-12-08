/* INCIDENT DU POOL : POSTE, DETAIL ET HEURE (journal du support de capitale, 07/12, defauts B et C).
 *
 * Parcours reel : le pool de Payara perd la base (port du pool mis a 1, pool vide : MariaDB injoignable pour ce poste,
 * comme une caisse qui perd le chemin vers le serveur) pendant 3 minutes, puis la retrouve. La surveillance du pool
 * (PoolReparation, chaque minute a la seconde 30) note « MariaDB ne repond pas » et le publie quand le pool sert de
 * nouveau. Le test lit ensuite l'incident en base (t_application_event) et dans l'export du journal du support
 * (route de l'ecran « Exporter »).
 * Attendu (BILAN, ni plus ni moins) : UNE ligne « base-injoignable » pour ce poste et ce jour ; son code et sa colonne
 * Utilisateur portent le nom du poste ; son detail est en base et dit quand et sur quel poste l'incident a ete
 * constate (heure de la coupure, pas de la publication) ; l'export montre le meme poste et le meme detail que la base.
 * Retire a la fin : l'incident cree (et ses occurrences). Domaine d'essai seulement.
 * Lancement : BASE=http://localhost:17090/prestige DOMAINE_ADMIN=17048 node src/test/e2e/support/test-incident-pool-poste-0712.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const os = require('os');
const { execFileSync } = require('child_process');

const ADMIN = process.env.DOMAINE_ADMIN || '17048';
const POOL = process.env.POOL || 'laborex_pool';
let PORT_BASE = process.env.PORT_BASE || '';
if (ADMIN === '4848') { console.log('Refus : jamais sur domain1 (port 4848)'); process.exit(2); }
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sNr', '-e', s], { encoding: 'utf8' }).trim();
const asadmin = (...a) => execFileSync('asadmin', ['--port', ADMIN, ...a], { encoding: 'utf8', shell: true });
const portDuPool = (p) => asadmin('set', `resources.jdbc-connection-pool.${POOL}.property.portNumber=${p}`);
const vider = () => asadmin('flush-connection-pool', POOL);
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
/* port initial lu sur le domaine (contre-verification Codex 08/12, point 13) */
function lirePort() {
  const m = /portNumber=([0-9]+)/.exec(asadmin('get', `resources.jdbc-connection-pool.${POOL}.property.portNumber`));
  return m ? m[1] : '';
}
let coupe = false;
function remettre() {
  if (!coupe) { return; }
  try { portDuPool(PORT_BASE); vider(); coupe = false; if (lirePort() !== PORT_BASE) { throw new Error('port du pool non remis a ' + PORT_BASE); } } catch (e) { console.log('REMISE DU POOL A FAIRE A LA MAIN : ' + e.message); }
}
process.on('exit', remettre);

const POSTE = (process.env.COMPUTERNAME || os.hostname()).trim();
const JOUR = q('SELECT CURDATE()');
/* ce poste seulement ; le nettoyage ne retire que les lignes creees par le test (Codex 08/12, point 11) */
const LIKE = `serveur:base-injoignable-${POSTE}-${JOUR}`;
let EXISTANTS = '';
let NOUVEAUX = '';
let DEBUT;

(async () => {
  DEBUT = q('SELECT NOW()');
  EXISTANTS = q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(id) ORDER BY id), '') FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:base-injoignable-%'`);
  const avant = Number(q(`SELECT COUNT(*) FROM t_application_event WHERE url_ou_ecran = '${LIKE}'`));
  ok('Précondition : aucun incident « base injoignable » du jour pour ce poste', avant === 0, avant);
  if (avant !== 0) { console.log(`0/${res.length} OK`); process.exit(1); }
  PORT_BASE = PORT_BASE || lirePort();
  ok('Port initial du pool lu sur le domaine', /^[0-9]+$/.test(PORT_BASE), PORT_BASE);
  const b = await ENV_E2E.lancer(chromium);
  try {
    /* coupure de 3 minutes : au moins deux passages de la surveillance */
    coupe = true;
    const debutCoupure = new Date();
    portDuPool('1');
    vider();
    await attendre(185000);
    remettre();
    /* publication au passage suivant, quand le pool sert de nouveau */
    let ids = '';
    for (let i = 0; i < 30 && !ids; i++) {
      await attendre(5000);
      ids = q(`SELECT IFNULL(GROUP_CONCAT(id), '') FROM t_application_event WHERE url_ou_ecran = '${LIKE}' AND last_seen_at >= '${DEBUT}'`);
    }
    NOUVEAUX = ids ? ids.split(',').map((i) => "'" + i + "'").join(',') : '';
    /* plusieurs passages de la surveillance pendant la coupure, puis plusieurs apres la reprise : une seule alerte */
    await attendre(65000);
    const autres = q(`SELECT IFNULL(GROUP_CONCAT(id), '') FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:base-injoignable-%' AND last_seen_at >= '${DEBUT}' AND url_ou_ecran <> '${LIKE}'`);
    ok('BILAN : aucune autre ligne « base injoignable » créée', autres === '', autres);
    const n = ids ? ids.split(',').length : 0;
    ok('BILAN : une seule ligne « MariaDB ne répond pas » pour ce poste et ce jour', n === 1, ids);
    if (n >= 1) {
      const id = ids.split(',')[0];
      const occ = q(`SELECT occurrences FROM t_application_event WHERE id = '${id}'`);
      ok('BILAN : une seule alerte notée pendant la coupure (occurrences = 1)', occ === '1', occ);
      const [url, util, stack, niveau] = q(`SELECT CONCAT_WS('§', url_ou_ecran, utilisateur, REPLACE(IFNULL(stack_extrait, ''), '\n', ' '), niveau) FROM t_application_event WHERE id = '${id}'`).split('§');
      ok('Le code de l\'incident porte le poste', url.includes(POSTE), url);
      ok('La colonne Utilisateur porte le poste', util.includes(POSTE), util);
      ok('Niveau ERROR', niveau === 'ERROR', niveau);
      ok('Le détail est gardé en base (hôte et port du pool)', /Hote .*port 1/.test(stack), stack.slice(0, 200));
      const m = stack.match(/Constaté le (\d\d)\/(\d\d)\/(\d{4}) (\d\d):(\d\d):(\d\d) sur le poste ([^ .]+)/);
      ok('Le détail dit sur quel poste l\'incident a été constaté', !!m && m[7] === POSTE, m && m[0]);
      if (m) {
        const constate = new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +m[6]);
        const ecart = (constate - debutCoupure) / 1000;
        ok('Le détail donne l\'heure de la coupure (moins de 2 min 30 après son début), pas celle de la publication', ecart >= -5 && ecart <= 150, ecart + ' s');
      }
      /* RAPPROCHEMENT : export du journal (route du bouton « Exporter » de l'ecran du support) = base */
      const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
      await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
      const b64 = await p.evaluate(async () => { const r = await fetch('../api/v1/support/events/export/excel?niveau=TOUS&query=base-injoignable&limit=50');
        const a = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return btoa(s); });
      const fichier = require('path').join(ENV_E2E.TMP || os.tmpdir(), 'journal-support-e2e-0712.xls');
      require('fs').writeFileSync(fichier, Buffer.from(b64, 'base64'));
      const lu = execFileSync('python', ['-I', '-c', [
        'import sys, xlrd, json',
        'f = xlrd.open_workbook(sys.argv[1]).sheet_by_index(0)',
        'print(json.dumps([[str(c.value) for c in f.row(i)] for i in range(f.nrows)]))'].join(String.fromCharCode(10)), fichier], { encoding: 'utf8' });
      require('fs').unlinkSync(fichier);
      const rangs = JSON.parse(lu);
      const ent = rangs.findIndex((r) => r.includes('Utilisateur'));
      const cU = rangs[ent].indexOf('Utilisateur'), cE = rangs[ent].indexOf('Écran / URL'), cD = rangs[ent].indexOf('Détail (début)');
      const ligne = rangs.slice(ent + 1).find((r) => r[cE] === url);
      ok("RAPPROCHEMENT : l'export du journal contient l'incident", !!ligne, url);
      if (ligne) {
        ok("RAPPROCHEMENT : colonne Utilisateur de l'export = base (poste lisible)", ligne[cU] === util, ligne[cU] + ' / ' + util);
        ok("RAPPROCHEMENT : le détail de l'export dit l'heure et le poste constatés, comme la base", !!m && ligne[cD].includes(m[0]), ligne[cD].slice(0, 160));
      }
    }
  } catch (e) {
    ok('Déroulement sans erreur', false, e.message);
  } finally {
    remettre();
    await b.close();
    if (NOUVEAUX) {
      q(`DELETE FROM t_application_event_occurrence WHERE event_id IN (${NOUVEAUX}); DELETE FROM t_application_event WHERE id IN (${NOUVEAUX})`);
    }
    const restants = q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(id) ORDER BY id), '') FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:base-injoignable-%'`);
    ok('Nettoyage : seules les lignes du test sont retirées (les autres restent)', restants === EXISTANTS, restants + ' / ' + EXISTANTS);
  }
  const n = res.filter(Boolean).length;
  console.log(`${n}/${res.length} OK`);
  process.exit(n === res.length ? 0 : 1);
})();
