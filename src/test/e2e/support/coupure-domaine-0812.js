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
  /* un reglage par appel (22/12) : une valeur vide refusee annulait toute la remise, le pool gardait les reglages d'essai */
  for (const k of Object.keys(m)) { try { poser({ [k]: m[k] }); } catch (e) { /* ecart releve ensuite par ecarts() */ } }
  try { vider(); } catch (e) { /* pool deja vide */ }
}
function ecarts(initial) {
  const fin = lirePool();
  return CLES.filter((k) => (fin[k] || '') !== (initial[k] || '')).map((k) => k + '=' + fin[k] + ' au lieu de ' + initial[k]);
}
/* Photographies des fils (22/12) : une par incident. Un incident finit quand plus aucune requete n'est bloquee : chaque
 * requete signalee a alors son avis de fin. Rend les photographies de trop : prises alors qu'une requete deja signalee
 * etait toujours bloquee. Avant le 22/12, horloge/etat bloquee sans arret reliait toute la coupure en un seul incident. */
function photosDeTrop(recs) {
  const cle = (r) => { const m = /\b(GET|POST|PUT|DELETE|PATCH) (\S+?)(\]\]|\s|$)/.exec(r.texte); return m ? m[1] + ' ' + m[2] : '?'; };
  const ouvertes = [], trop = [];
  for (const r of [...recs].sort((a, b) => a.t - b.t)) {
    if (/BLOCAGE DETECTE/.test(r.texte)) { if (ouvertes.length) { trop.push(r); } ouvertes.push(cle(r)); }
    else if (/BLOCAGE \(incident en cours/.test(r.texte)) { ouvertes.push(cle(r)); }
    else if (/FIN DE BLOCAGE/.test(r.texte)) { const i = ouvertes.indexOf(cle(r)); if (i >= 0) { ouvertes.splice(i, 1); } }
  }
  return trop;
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

/* Relais TCP local vers MariaDB, ferme ou ouvert a volonte : coupe la base comme un cable debranche, sans toucher au
 * pool pendant que le domaine tourne (un reglage du pool change a chaud lui fait perdre son mot de passe, « No password
 * credential found », et la base ne revient plus avant un redemarrage). */
/* relais TCP coupable de la base, dans un processus a part (voir relais-tcp-0812.js) */
function relais(portCible, hoteCible) {
  const { spawn } = require('child_process');
  const etat = path.join(require('os').tmpdir(), 'relais-e2e0812-' + process.pid + '.etat');
  const ecrire = (e) => fs.writeFileSync(etat, e);
  const r = { port: 0, enfant: null };
  r.demarrer = () => new Promise((ok, ko) => {
    ecrire('coupe');
    r.enfant = spawn(process.execPath, [path.join(__dirname, 'relais-tcp-0812.js'), String(portCible), hoteCible || '127.0.0.1', etat],
      { stdio: ['pipe', 'pipe', 'inherit'] });
    let tampon = '';
    r.enfant.stdout.on('data', (d) => { tampon += d; const m = /(\d+)\n/.exec(tampon); if (m && !r.port) { r.port = +m[1]; ok(r.port); } });
    r.enfant.on('error', ko);
    r.enfant.on('exit', () => { if (!r.port) { ko(new Error('relais arrete avant d\'ecouter')); } });
  });
  /* le relais relit l'etat toutes les 200 ms */
  r.ouvrir = () => ecrire('ouvert');
  r.couper = () => ecrire('coupe');
  r.arreter = () => new Promise((ok) => {
    if (!r.enfant || r.enfant.exitCode !== null) { ok(); return; }
    r.enfant.on('exit', () => { try { fs.unlinkSync(etat); } catch (e) { /* deja retire */ } ok(); });
    r.enfant.kill();
  });
  return r;
}

/* arret propre du domaine : sur une machine chargee, asadmin rend la main au bout de 60 s alors que l'arret se
 * poursuit ; on attend alors sa fin reelle (5 min au plus) */
/* processus Java du domaine (fichier config/pid), ou null */
function pidDomaine() {
  try { return fs.readFileSync(path.join(DOSSIER_DOMAINE, 'config', 'pid'), 'utf8').trim() || null; } catch (e) { return null; }
}
function processusVivant(pid) {
  if (!pid) { return false; }
  try { return new RegExp('\\b' + pid + '\\b').test(execFileSync('tasklist', ['/FI', 'PID eq ' + pid, '/NH'], { encoding: 'latin1' })); } catch (e) { return false; }
}
/* 08/12 : stop-domain peut rendre la main (succes) alors que la JVM s'arrete encore plusieurs minutes ; le demarrage
 * suivant trouvait l'ancien serveur, puis le domaine s'eteignait. On attend la fin reelle du processus. */
async function arreterDomaine() {
  const pid = pidDomaine();
  try { asadminSansPort('stop-domain', DOMAINE); } catch (e) { /* arret plus long que le delai d'asadmin */ }
  for (let i = 0; i < 120 && (enMarche() || processusVivant(pid)); i++) { await attendre(5000); }
  if (enMarche() || processusVivant(pid)) { throw new Error('domaine ' + DOMAINE + ' toujours en marche 10 min apres stop-domain'); }
}
/* demarrage : idem, asadmin peut rendre la main en erreur pendant que le domaine finit de demarrer */
async function demarrerDomaine() {
  if (enMarche() || processusVivant(pidDomaine())) { throw new Error('domaine ' + DOMAINE + ' encore en marche avant start-domain'); }
  try { asadminSansPort('start-domain', DOMAINE); return; } catch (e) { /* demarrage plus long que le delai d'asadmin */ }
  for (let i = 0; i < 60 && !enMarche(); i++) { await attendre(5000); }
  if (!enMarche()) { throw new Error('domaine ' + DOMAINE + ' toujours arrete 5 min apres start-domain'); }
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

module.exports = { photosDeTrop, ADMIN, DOMAINE, POOL, DOSSIER_DOMAINE, CLES, CAPITALE, attendre, asadmin, asadminSansPort, lirePool, poser,
  vider, remettreDepuis, ecarts, repond, enMarche, journal, relais, arreterDomaine, demarrerDomaine, pidDomaine };
