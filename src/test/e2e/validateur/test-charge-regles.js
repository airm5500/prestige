/* VALIDATEUR : regles de l'essai de charge a 15 postes (charge-regles.js), sans serveur ni navigateur.
 * Retour Codex du 10/12 : garde du domaine (point 1), rotation du journal du serveur (point 9), plafond sur une mesure
 * absente (point 12), etats lourds qui n'ont pas tourne (point 11), comptes des erreurs du pool (point 10), adresses
 * des requetes sans leurs parametres (point 8).
 * Lancement : node src/test/e2e/validateur/test-charge-regles.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { garde, lireJournalDepuis, reperesJournal, depassements, lourdsJoues, compter, MOTIFS_POOL, sansParametres } = require('./charge-regles');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + d + ']' : '')); }

/* point 1 : garde */
const g0 = { nomDomaine: 'domain2', base: 'capitale', autorisee: false, basePool: 'capitale', portUrl: '9080', portDomaine: '9080' };
ok('Garde : domain2, base du pool, URL du domaine : joue', garde(g0).jouer && garde(g0).coherent);
ok('Garde : domain11 sans accord ni _perf : non joue', !garde(Object.assign({}, g0, { nomDomaine: 'domain11', base: 'capitale_propre', basePool: 'capitale_propre', portUrl: '18090', portDomaine: '18090' })).jouer);
ok('Garde : copie _perf sur un autre domaine : joue', garde(Object.assign({}, g0, { nomDomaine: 'domain7', base: 'laborex_perf', basePool: 'laborex_perf', portUrl: '9090', portDomaine: '9090' })).jouer);
ok('Garde (point 1) : domain2 declare mais URL d\'un autre domaine : incoherent, rien n\'est lance',
  garde(Object.assign({}, g0, { portUrl: '18090' })).coherent === false, garde(Object.assign({}, g0, { portUrl: '18090' })).detail);
ok('Garde : base des tests differente de celle du pool : incoherent', garde(Object.assign({}, g0, { base: 'laborex_v1_db' })).coherent === false);
ok('Garde : domaine illisible (pas de port ni de base) : incoherent', garde(Object.assign({}, g0, { basePool: null, portDomaine: null })).coherent === false);

/* point 9 : journal du serveur, fenetre exacte de l'essai, avec ou sans rotation */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'journal-'));
const ecrire = (f, t, mtime) => { fs.writeFileSync(path.join(dir, f), t); if (mtime) { fs.utimesSync(path.join(dir, f), mtime / 1000, mtime / 1000); } };
const AVANT = 'RAR5117 avant essai\n'.repeat(3), PENDANT = 'RAR5117 pendant essai\n';
ecrire('server.log', AVANT, Date.now() - 3600000);
ecrire('server.log_2026-12-01T00-00-00', 'RAR5117 vieille archive\n', Date.now() - 86400000);
const rep = reperesJournal(dir);
/* sans rotation */
fs.appendFileSync(path.join(dir, 'server.log'), PENDANT);
ok('Journal sans rotation : seule la ligne de l\'essai', lireJournalDepuis(dir, rep) === PENDANT, JSON.stringify(lireJournalDepuis(dir, rep)));
/* rotation, nouveau fichier plus GRAND que l'ancien (point 9 : rotation inapercue) */
fs.renameSync(path.join(dir, 'server.log'), path.join(dir, 'server.log_2026-12-10T01-20-00'));
ecrire('server.log', 'x'.repeat(AVANT.length + 50) + '\n' + 'RAR5114 apres rotation\n');
const t9 = lireJournalDepuis(dir, rep);
ok('Rotation, nouveau journal plus grand : fin de l\'ancien et tout le nouveau, rien d\'avant l\'essai',
  t9 !== null && /pendant essai/.test(t9) && /apres rotation/.test(t9) && !/avant essai/.test(t9) && !/vieille archive/.test(t9), JSON.stringify(compter(t9 || '', MOTIFS_POOL)));
/* rotation, nouveau fichier plus petit */
fs.writeFileSync(path.join(dir, 'server.log'), 'RAR5114 apres rotation\n');
const t9b = lireJournalDepuis(dir, rep);
ok('Rotation, nouveau journal plus petit : rien d\'avant l\'essai', t9b !== null && /pendant essai/.test(t9b) && !/avant essai/.test(t9b) && !/vieille archive/.test(t9b));
ok('Releve initial impossible : journal juge illisible (pas d\'offset zero)', lireJournalDepuis(dir, null) === null && reperesJournal(path.join(dir, 'absent')) === null);
fs.rmSync(dir, { recursive: true, force: true });

/* point 10 : comptes */
ok('Erreurs du pool comptees par motif', JSON.stringify(compter('RAR5117 x\nIn-use connections equal max-pool-size\nRAR5117 y\n', MOTIFS_POOL).map((x) => x.n)) === '[2,1]');

/* point 12 : plafonds */
const pl = { mediane: 3000, p90: 5000, max: 15000 };
ok('Plafond : sous les seuils', depassements({ mediane: 1900, p90: 2200, max: 9000 }, pl).length === 0);
ok('Plafond : egal au seuil accepte, une ms de plus refusee', depassements({ mediane: 3000, p90: 5000, max: 15000 }, pl).length === 0 && depassements({ mediane: 3001, p90: 5000, max: 15000 }, pl).join() === 'mediane');
ok('Plafond (point 12) : mesure absente ou nulle refusee', depassements({ mediane: null, p90: 2000 }, pl).length === 2, depassements({ mediane: null, p90: 2000 }, pl).join());

/* point 11 : etats lourds */
ok('Etats lourds : 3 demandes, 3 joues', lourdsJoues([{ nom: 'état lourd : suggestion 30 j', n: 3 }], 3).ok);
ok('Etats lourds (point 11) : 3 demandes, aucun joue : refuse', !lourdsJoues([{ nom: 'caisse : vente terminée', n: 40 }], 3).ok);
ok('Etats lourds : 0 demande : rien a exiger', lourdsJoues([], 0).ok);

/* point 8 : adresses sans parametres */
ok('Adresses des requetes sans leurs parametres', sansParametres('GET /api/v1/produit/search?query=NOM&x=1 echec') === 'GET /api/v1/produit/search echec');

const k = res.filter((x) => !x).length;
console.log('\n' + (res.length - k) + '/' + res.length + (k ? ' ECHEC' : ' OK'));
process.exit(k ? 1 : 0);
