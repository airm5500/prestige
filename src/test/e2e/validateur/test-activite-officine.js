/* VALIDATEUR DE PRODUCTION : ACTIVITE GLOBALE D'UNE OFFICINE.
 *
 * Plusieurs postes travaillent en meme temps par le vrai chemin de l'ecran (perf/charge-officine.js : caisses qui
 * tapent les CIP et terminent les ventes, poste de recherche dans la fiche article, poste de commande, poste d'etats),
 * avec leurs propres comptes (e2e-c01..) et leurs propres caisses. Paliers PALIERS (defaut 1 puis 4 postes),
 * DUREE_PALIER secondes chacun (defaut 240).
 *
 * Attendu, lu dans la synthese de l'essai :
 *   - des ventes terminees a chaque palier ;
 *   - aucune erreur (reponse 5xx, requete echouee, erreur JavaScript, message d'erreur, geste qui n'aboutit pas) ;
 *   - aucun interblocage MariaDB ;
 *   - aucun geste en echec.
 * Les ventes de la simulation restent dans la copie : c'est l'activite jugee ensuite par validateur/invariants-base.js
 * (sens des mouvements, chaine du stock, caisse = ventes).
 */
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
const ENV_E2E = require('../outils/poste');

const SORTIE = path.join(ENV_E2E.TMP, 'validateur-activite-' + Date.now() + '.json');
const env = Object.assign({}, process.env, { PALIERS: process.env.PALIERS || '1,4', DUREE_PALIER: process.env.DUREE_PALIER || '240',
  CHARGE_COPIE: '1', SORTIE, GESTE_MAX: process.env.GESTE_MAX || '120' });
const r = spawnSync(process.execPath, [path.join(__dirname, '../perf/charge-officine.js')], { env, encoding: 'utf8', timeout: 3600000, maxBuffer: 64 * 1024 * 1024 });
process.stdout.write((r.stdout || '').split('\n').filter((l) => /^(===|   )/.test(l)).join('\n') + '\n');
if (r.stderr) { process.stdout.write(r.stderr.split('\n').slice(-15).join('\n') + '\n'); }

const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); };
let s = null;
try { s = JSON.parse(fs.readFileSync(SORTIE, 'utf8')); } catch (e) { /* aucune synthese */ }
ok('La simulation d\'officine s\'est deroulee jusqu\'au bout (synthese ecrite)', !!s && s.paliers && s.paliers.length > 0, 'code ' + r.status + (r.error ? ' ' + r.error.code : ''));
if (s && s.paliers) {
  for (const p of s.paliers) {
    ok(p.postes + ' poste(s) : des ventes terminees a l\'ecran', p.ventes > 0, p.ventes + ' ventes en ' + p.dureeS + ' s (' + p.ventesParHeure + '/h)');
    const err = (s.erreurs || []).filter((x) => x.palier === p.postes);
    ok(p.postes + ' poste(s) : aucune erreur (5xx, requete echouee, erreur JavaScript, message d\'erreur, geste bloque)', p.erreurs === 0,
      p.erreurs + ' erreur(s) ' + err.slice(0, 5).map((x) => 'poste ' + x.poste + ' ' + x.role + ' ' + x.type + ' : ' + String(x.detail).slice(0, 120)).join(' | '));
    ok(p.postes + ' poste(s) : aucun interblocage MariaDB', !p.serveur.interblocages, 'interblocages ' + p.serveur.interblocages + ', attentes de verrou ' + p.serveur.attentesVerrou);
    const echecs = p.gestes.filter((x) => x.echecs > 0);
    ok(p.postes + ' poste(s) : aucun geste en echec', echecs.length === 0, p.gestes.map((x) => x.nom + ' n=' + x.n + ' echecs ' + x.echecs + ' mediane ' + x.mediane + ' ms max ' + x.max + ' ms').join(' ; '));
  }
}
const ko = res.filter((x) => !x).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
