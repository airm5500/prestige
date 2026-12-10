/* VALIDATEUR DE PRODUCTION : ESSAI DE CHARGE MULTI-POSTES (constats de Moaye et Capitale, 07 et 08/12).
 *
 * Le validateur joue un utilisateur a la fois : il ne voyait ni un domaine reste a 5 fils, ni les erreurs du pool, ni
 * les interblocages de plusieurs caisses en meme temps. Cet essai lance POSTES postes (15 par defaut) EN MEME TEMPS par
 * le vrai chemin de l'ecran (perf/charge-officine.js : 9 caisses qui tapent les CIP et terminent les ventes,
 * 2 postes de recherche dans la fiche article, 2 de commande, 1 d'etats du jour, 1 de facturation), plus LOURDS etats
 * lourds (suggestion sur 30 jours, 3 par defaut) qui occupent chacun un fil du serveur, comme a Moaye quand un etat
 * long tourne pendant les ventes. DUREE secondes (360 par defaut).
 *
 * Attendu :
 *   - des ventes terminees ;
 *   - plafonds de delai (rapport de charge du 29/10, 15 postes : vente terminee mediane 1,9 s, 90 % 2,2 s) :
 *       article ajoute en caisse : 90 % <= 2 s, max <= 8 s ;
 *       vente terminee           : mediane <= 3 s, 90 % <= 5 s, max <= 15 s ;
 *       recherche fiche article  : 90 % <= 3 s, max <= 10 s ;
 *       etats du jour (Ticket Z, ventes terminees du jour) : 90 % <= 10 s ;
 *       connexion                : max <= 20 s ;
 *   - aucune erreur des postes juges (5xx, requete echouee, erreur JavaScript, message d'erreur, geste qui n'aboutit
 *     pas), aucun geste juge en echec ; les etats lourds ne sont que la charge, leurs propres erreurs sont donnees ;
 *   - aucune erreur du pool de connexions au journal du serveur pendant l'essai (RAR5xxx, « In-use connections equal
 *     max-pool-size », PoolingException, Communications link failure) : seuls les comptes sont affiches, jamais les
 *     lignes (elles peuvent porter des donnees) ;
 *   - aucun interblocage MariaDB (Innodb_deadlocks) ni « Deadlock found » / « Lock wait timeout » au journal.
 *
 * MESURE DE TEMPS : le lanceur la joue sous le verrou global (aucun autre test d'ecran en meme temps).
 * PLUSIEURS POSTES EN MEME TEMPS : autorise seulement sur domain2 et les copies de mesure (base en _perf), ou avec
 * CHARGE_AUTORISEE=1 ; ailleurs l'essai n'est pas joue (module orange, « non joue »). La base DB_TEST doit etre celle
 * du pool du domaine. Les ventes, comptes e2e-c01.. et commandes restent dans la copie (activite jugee ensuite par les
 * invariants de la base).
 *
 * Variables : BASE, DB_TEST + E2E_BASE_LIBRE=1, PAYARA_DOMAINE, POSTES (15), LOURDS (3), DUREE (360), CHARGE_AUTORISEE.
 *   node src/test/e2e/validateur/test-charge-postes.js
 */
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
const ENV_E2E = require('../outils/poste');

const DOMAINE = process.env.PAYARA_DOMAINE || '';
const POSTES = Number(process.env.POSTES || 15);
const LOURDS = Number(process.env.LOURDS || 3);
const DUREE = Number(process.env.DUREE || 360);
const PLAFONDS = [
  { geste: 'caisse : article ajouté', p90: 2000, max: 8000 },
  { geste: 'caisse : vente terminée', mediane: 3000, p90: 5000, max: 15000 },
  { geste: 'fiche article : recherche', p90: 3000, max: 10000 },
  { geste: 'états : Ticket Z du jour', p90: 10000 },
  { geste: 'états : ventes terminées du jour', p90: 10000 },
  { geste: 'connexion', max: 20000 }
];
const MOTIFS_POOL = [/RAR5\d{3}/, /In-use connections equal max-pool-size/i, /PoolingException/, /Error in allocating a connection/i, /Communications link failure/i];
const MOTIFS_VERROU = [/Deadlock found when trying to get lock/i, /Lock wait timeout exceeded/i];

const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 900) + ']' : '')); };

/* ---------- garde : ou l'essai a plusieurs postes est permis ---------- */
const nomDomaine = path.basename(DOMAINE);
if (!(nomDomaine === 'domain2' || /_perf$/.test(ENV_E2E.BASE) || process.env.CHARGE_AUTORISEE === '1')) {
  console.log('NON JOUE : essai a ' + POSTES + ' postes en meme temps permis seulement sur domain2, une copie en _perf ou avec CHARGE_AUTORISEE=1 (domaine '
    + (nomDomaine || '?') + ', base ' + ENV_E2E.BASE + ')');
  process.exit(2);
}
let basePool = null;
try { basePool = (fs.readFileSync(path.join(DOMAINE, 'config/domain.xml'), 'utf8').match(/name="databaseName" value="([^"]+)"/) || [])[1]; } catch (e) { /* sans domaine */ }
ok('La base des tests est celle du pool du domaine', !DOMAINE || basePool === ENV_E2E.BASE, 'DB_TEST ' + ENV_E2E.BASE + ', pool ' + basePool);
if (res.some((x) => !x)) { console.log('\n0/1 ECHEC'); process.exit(1); }

/* ---------- journal du serveur : position avant l'essai ---------- */
const JOURNAL = DOMAINE ? path.join(DOMAINE, 'logs') : null;
const tailleAvant = (() => { try { return fs.statSync(path.join(JOURNAL, 'server.log')).size; } catch (e) { return 0; } })();
const debut = Date.now();
function journalDepuis() {
  if (!JOURNAL) { return null; }
  let texte = '';
  try {
    const courant = path.join(JOURNAL, 'server.log');
    const taille = fs.statSync(courant).size;
    /* journal tourne pendant l'essai : les fichiers tournes depuis le debut, puis le nouveau server.log en entier */
    if (taille < tailleAvant) {
      for (const f of fs.readdirSync(JOURNAL).filter((x) => /^server\.log_/.test(x))) {
        const p = path.join(JOURNAL, f);
        if (fs.statSync(p).mtimeMs >= debut) { texte += fs.readFileSync(p, 'utf8'); }
      }
      texte += fs.readFileSync(courant, 'utf8');
    } else {
      const fd = fs.openSync(courant, 'r'); const b = Buffer.alloc(taille - tailleAvant); fs.readSync(fd, b, 0, b.length, tailleAvant); fs.closeSync(fd);
      texte = b.toString('utf8');
    }
  } catch (e) { return null; }
  return texte;
}
const compter = (texte, motifs) => motifs.map((m) => ({ motif: m.source, n: (texte.match(new RegExp(m.source, 'g' + (m.flags.includes('i') ? 'i' : ''))) || []).length })).filter((x) => x.n);

/* processus Java du domaine, pour les releves de memoire du serveur (jstat) */
function pidDomaine() {
  if (!DOMAINE) { return ''; }
  const ps = 'Get-CimInstance Win32_Process -Filter "Name=\'java.exe\'" | ForEach-Object { $_.ProcessId.ToString() + [char]9 + $_.CommandLine }';
  const r = spawnSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  const cible = path.resolve(DOMAINE).toLowerCase().replace(/\\/g, '/');
  for (const l of (r.stdout || '').split(/\r?\n/)) {
    const [pid, cmd] = l.split('\t');
    const m = (cmd || '').match(/-Dcom\.sun\.aas\.instanceRoot=("?)([^" ]+)\1/);
    if (m && path.resolve(m[2]).toLowerCase().replace(/\\/g, '/') === cible) { return pid; }
  }
  return '';
}

/* ---------- l'essai ---------- */
const SORTIE = path.join(ENV_E2E.TMP, 'validateur-charge-' + Date.now() + '.json');
const env = Object.assign({}, process.env, { PALIERS: String(POSTES), DUREE_PALIER: String(DUREE), LOURDS: String(LOURDS), CHARGE_COPIE: '1', SORTIE,
  GESTE_MAX: process.env.GESTE_MAX || '120', SERVEUR_PID: process.env.SERVEUR_PID || pidDomaine() });
console.log('Essai : ' + POSTES + ' postes + ' + LOURDS + ' etat(s) lourd(s), ' + DUREE + ' s, domaine ' + nomDomaine + ', base ' + ENV_E2E.BASE + ', processus ' + env.SERVEUR_PID);
const r = spawnSync(process.execPath, [path.join(__dirname, '../perf/charge-officine.js')], { env, encoding: 'utf8', timeout: (DUREE + 900) * 1000, maxBuffer: 64 * 1024 * 1024 });
process.stdout.write((r.stdout || '').split('\n').filter((l) => /^(===|   [^l! ])/.test(l)).join('\n') + '\n');
if (r.status !== 0 && r.stderr) { process.stdout.write(r.stderr.split('\n').slice(-12).join('\n') + '\n'); }

let s = null;
try { s = JSON.parse(fs.readFileSync(SORTIE, 'utf8')); } catch (e) { /* aucune synthese */ }
const p = s && s.paliers && s.paliers.find((x) => x.postes === POSTES);
ok('L\'essai a ' + POSTES + ' postes s\'est deroule jusqu\'au bout (synthese ecrite)', !!p, 'code ' + r.status + (r.error ? ' ' + r.error.code : ''));
if (p) {
  ok('Des ventes terminees a l\'ecran', p.ventes > 0, p.ventes + ' ventes en ' + p.dureeS + ' s (' + p.ventesParHeure + '/h)');
  /* erreurs des postes juges ; celles des etats lourds sont donnees a part */
  const toutes = (s.erreurs || []).filter((x) => x.palier === POSTES);
  const jugees = toutes.filter((x) => x.role !== 'suggestion');
  const lourdes = toutes.filter((x) => x.role === 'suggestion');
  ok('Aucune erreur des postes (5xx, requete echouee, erreur JavaScript, message d\'erreur, geste bloque)', jugees.length === 0,
    jugees.length + ' erreur(s) ' + jugees.slice(0, 6).map((x) => 'poste ' + x.poste + ' ' + x.role + ' ' + x.type + ' : ' + String(x.detail).slice(0, 120)).join(' | '));
  console.log('INFO  etats lourds : ' + lourdes.length + ' erreur(s) ' + lourdes.slice(0, 3).map((x) => x.type + ' : ' + String(x.detail).slice(0, 100)).join(' | '));
  const echecs = p.gestes.filter((x) => x.echecs > 0 && !/^état lourd/.test(x.nom));
  ok('Aucun geste en echec', echecs.length === 0, echecs.map((x) => x.nom + ' : ' + x.echecs + ' echec(s) sur ' + x.n).join(' ; ') || 'aucun');
  for (const pl of PLAFONDS) {
    const g = p.gestes.find((x) => x.nom === pl.geste);
    if (!g) { ok('Geste « ' + pl.geste + ' » mesure', false, 'aucune mesure'); continue; }
    const depasse = ['mediane', 'p90', 'max'].filter((k) => pl[k] !== undefined && g[k] > pl[k]);
    ok('Delai « ' + pl.geste + ' » sous ses plafonds (' + ['mediane', 'p90', 'max'].filter((k) => pl[k] !== undefined).map((k) => k + ' ' + pl[k] / 1000 + ' s').join(', ') + ')',
      depasse.length === 0, 'n=' + g.n + ', mediane ' + g.mediane + ' ms, 90 % ' + g.p90 + ' ms, max ' + g.max + ' ms' + (depasse.length ? ' ; depasse : ' + depasse.join(', ') : ''));
  }
  const ilb = p.serveur.interblocages;
  ok('Aucun interblocage MariaDB (Innodb_deadlocks)', ilb === 0, 'interblocages ' + ilb + ', attentes de verrou ' + p.serveur.attentesVerrou);
}
const journal = journalDepuis();
ok('Journal du serveur lu pendant l\'essai', journal !== null, JOURNAL || 'PAYARA_DOMAINE absent');
if (journal !== null) {
  const pool = compter(journal, MOTIFS_POOL), verrous = compter(journal, MOTIFS_VERROU);
  ok('Aucune erreur du pool de connexions au journal du serveur', pool.length === 0, pool.map((x) => x.motif + ' x' + x.n).join(', ') || 'aucune');
  ok('Aucun interblocage ni attente de verrou depassee au journal du serveur', verrous.length === 0, verrous.map((x) => x.motif + ' x' + x.n).join(', ') || 'aucun');
}
const ko = res.filter((x) => !x).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
