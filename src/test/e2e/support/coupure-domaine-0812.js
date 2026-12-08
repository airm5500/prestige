/* Outils communs des essais de coupure de la base sur un domaine d'essai (journaux des postes de capitale, 08/12) :
 * reglages du pool (lus, poses, remis et verifies), redemarrage, coupure par le port du pool, lecture du server.log du
 * domaine sur une periode (enregistrements Payara, horodatage timeMillis). Jamais sur domain1. */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ADMIN = process.env.DOMAINE_ADMIN || '17048';
const DOMAINE = process.env.DOMAINE || 'domain10';
const POOL = process.env.POOL || 'laborex_pool';
const DOSSIER_DOMAINE = process.env.DOSSIER_DOMAINE || ('D:/payara5/payara5/glassfish/domains/' + DOMAINE);
if (ADMIN === '4848' || DOMAINE === 'domain1') { console.log('Refus : jamais sur domain1'); process.exit(2); }
const P = `resources.jdbc-connection-pool.${POOL}.`;
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const asadmin = (...a) => execFileSync('asadmin', ['--port', ADMIN, ...a], { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] });
const asadminSansPort = (...a) => execFileSync('asadmin', a, { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'pipe'] });

/* les reglages touches par les essais */
const CLES = ['fail-all-connections', 'connection-creation-retry-attempts', 'connection-creation-retry-interval-in-seconds',
  'connection-validation-method', 'validation-classname', 'is-connection-validation-required',
  'property.connectTimeout', 'property.socketTimeout', 'property.tcpKeepAlive', 'property.portNumber'];
/* le pool des postes de capitale le 08/12 (delais en place, reprise de l'ancien conseil) */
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
function vider() { asadmin('flush-connection-pool', POOL); }
function remettreDepuis(initial) {
  const m = {};
  for (const k of CLES) { m[k] = initial[k] === undefined ? '' : initial[k]; }
  poser(m);
  try { vider(); } catch (e) { /* pool deja vide */ }
}
function ecarts(initial) {
  const fin = lirePool();
  return CLES.filter((k) => (fin[k] || '') !== (initial[k] || '')).map((k) => k + '=' + fin[k] + ' au lieu de ' + initial[k]);
}
async function repond(base) {
  for (let i = 0; i < 180; i++) {
    try { const r = await fetch(base + '/security/index.html'); if (r.status === 200) { return true; } } catch (e) { /* attente */ }
    await attendre(5000);
  }
  return false;
}
function enMarche() {
  try { return new RegExp(DOMAINE + '\\s+running').test(asadminSansPort('list-domains')); } catch (e) { return false; }
}

/* enregistrements du server.log (et des fichiers tournes) entre deux instants (ms) */
function journal(depuisMs, jusquaMs) {
  const dossier = path.join(DOSSIER_DOMAINE, 'logs');
  const fichiers = fs.readdirSync(dossier).filter((f) => /^server\.log/.test(f))
    .map((f) => path.join(dossier, f)).filter((f) => fs.statSync(f).mtimeMs >= depuisMs - 1000);
  const recs = [];
  for (const f of fichiers) {
    const texte = fs.readFileSync(f, 'latin1');
    for (const r of texte.split(/\r?\n(?=\[\d{4}-\d\d-\d\dT)/)) {
      const t = /\[timeMillis: (\d+)\]/.exec(r);
      const n = /\[levelValue: (\d+)\]/.exec(r);
      if (t && +t[1] >= depuisMs && +t[1] <= jusquaMs) { recs.push({ t: +t[1], niveau: n ? +n[1] : 0, texte: r }); }
    }
  }
  return recs.sort((a, b) => a.t - b.t);
}

module.exports = { ADMIN, DOMAINE, POOL, DOSSIER_DOMAINE, CLES, CAPITALE, attendre, asadmin, asadminSansPort, lirePool, poser,
  vider, remettreDepuis, ecarts, repond, enMarche, journal };
