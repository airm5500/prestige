/* VALIDATEUR DE PRODUCTION : CAHIER DE RECETTE ET TABLEAU DE BORD, a partir de resultats.json.
 *
 *   node src/test/e2e/validateur/rapports.js <dossier de sortie>
 *
 * Produit dans le dossier :
 *   CAHIER_RECETTE.md   : chaque cas (module, test, nature, familles), la donnee et le resultat attendu (libelle du cas),
 *                         le resultat obtenu (PASS / FAIL) et la preuve (mesure entre crochets : requete, valeurs) ;
 *   TABLEAU_DE_BORD.html : une ligne par module, sa couleur (vert / orange / rouge), son rapport et ses risques.
 *                         Presentation sobre, en tableau, comme les grilles de Prestige.
 * Lit aussi, s'il existe, constats.json dans le dossier : le classement de chaque echec (confirme, suspecte,
 * precondition, defaut du test), les corrections faites (defaut, correction, test, avant / apres, commit), les tests
 * remis a jour et les notes d'environnement. Un echec n'est « confirme » que prouve par un test qui echoue ou reproduit
 * par Codex.
 * Regles de couleur : voir catalogue.js.
 */
const fs = require('fs');
const path = require('path');
const { MODULES, RAPIDE, estRapide } = require('./catalogue');

const DOSSIER = process.argv[2] || path.resolve(__dirname, '../../../../docs/validateur', new Date().toISOString().slice(0, 10));
const R = JSON.parse(fs.readFileSync(path.join(DOSSIER, 'resultats.json'), 'utf8'));
const cle = (t) => t.fichier + (Object.keys(t.env).length ? ' ' + Object.entries(t.env).map(([k, v]) => k + '=' + v).join(' ') : '');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const CONSTATS = fs.existsSync(path.join(DOSSIER, 'constats.json')) ? JSON.parse(fs.readFileSync(path.join(DOSSIER, 'constats.json'), 'utf8')) : {};
const classement = (fichier) => (CONSTATS.tests || {})[fichier];

/* Les rapports vont dans Git : les noms des utilisateurs de la copie d'officine (vendeurs, caissiers, auteurs) sont
   masques. Ils sont lus dans t_user de la base de test (DB_TEST), sans etre affiches ; les journaux complets restent
   hors du depot. Sans acces a la base, les rapports ne sont pas ecrits. */
const NOMS = (() => {
  const { execFileSync } = require('child_process');
  const ENV_E2E = require('../outils/poste');
  const sortie = execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e',
    "SELECT TRIM(CONCAT_WS(' ', str_FIRST_NAME, str_LAST_NAME)), TRIM(CONCAT_WS(' ', str_LAST_NAME, str_FIRST_NAME)) FROM t_user"],
  { encoding: 'utf8' });
  const n = new Set();
  sortie.split(/\r?\n/).forEach((l) => l.split('\t').map((x) => x.trim()).filter((x) => x.length >= 5 && /\s/.test(x)).forEach((x) => n.add(x)));
  return [...n].sort((a, b) => b.length - a.length);
})();
const masquer = (s) => {
  let t = String(s);
  for (const n of NOMS) { t = t.split(n).join('[nom masque]').split(n.toUpperCase()).join('[nom masque]'); }
  return t;
};
for (const groupe of [R.e2e || {}]) {
  Object.values(groupe).forEach((r) => {
    (r.cas || []).forEach((k) => { k.texte = masquer(k.texte); });
    if (r.erreur) { r.erreur = masquer(r.erreur); }
  });
}
const md = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
/* mode de la campagne (retours du 14/12) : une campagne rapide ne doit jamais passer pour une campagne complete */
const MODE = R.mode || 'complet';
const RAPIDE_MODE = MODE === 'rapide';
const duree = (s) => (s ? Math.floor(s / 3600) + ' h ' + String(Math.floor(s / 60) % 60).padStart(2, '0') + ' min' : '?');
const BANDEAU = RAPIDE_MODE
  ? 'CAMPAGNE RAPIDE (livraison urgente) : ' + RAPIDE.length + ' tests d\'ecran critiques, tests unitaires et balayage d\'ergonomie. Ce n\'est PAS la campagne complete : '
    + 'les modules marques « non joue en mode rapide » n\'ont pas ete verifies ; la campagne complete reste a jouer la nuit.'
  : 'CAMPAGNE COMPLETE : tout le catalogue du validateur.';

/* ---------- jugement par module ---------- */
function juger(m) {
  const choisis = RAPIDE_MODE ? m.e2e.filter(estRapide) : m.e2e;
  const tests = choisis.map((t) => ({ t, r: R.e2e[cle(t)] }));
  const java = m.java.map((c) => ({ c, r: R.java[c] }));
  const joues = tests.filter((x) => x.r);
  const raisons = [];
  let couleur = 'vert';
  const pire = (c) => { if (c === 'rouge' || (c === 'orange' && couleur === 'vert')) { couleur = c; } };
  for (const { t, r } of joues) {
    if (r.ok) { continue; }
    if (r.interrompu) { pire('orange'); raisons.push(t.fichier + ' : interrompu (' + r.bilan + ')'); continue; }
    pire(t.critique ? 'rouge' : 'orange');
    const k = classement(t.fichier);
    raisons.push((k ? '[' + k.classement + '] ' : '') + t.fichier + ' : ' + r.bilan + (r.cas.filter((c) => !c.ok).length ? ' ; ' + r.cas.filter((c) => !c.ok).slice(0, 3).map((c) => c.texte.slice(0, 200)).join(' ; ') : (r.erreur ? ' ; ' + r.erreur : '')));
  }
  for (const { c, r } of java) {
    /* retour Codex du 06/12 : une classe sans resultat n'a rien prouve, le module ne peut pas etre vert */
    if (!r) { pire('orange'); raisons.push(c + ' : non joue'); continue; }
    if (!r.ok) { pire(/non joue/.test(r.bilan) ? 'orange' : 'rouge'); raisons.push(c + ' : ' + r.bilan + (r.echecs.length ? ' ; ' + r.echecs.slice(0, 2).join(' ; ') : '')); }
  }
  if (RAPIDE_MODE && !choisis.length && m.e2e.length) {
    raisons.push('tests d\'ecran non joues en mode rapide (campagne complete la nuit)');
    if (couleur === 'vert') { couleur = 'gris'; }
  }
  const nonJoues = tests.filter((x) => !x.r).map((x) => x.t.fichier);
  if (nonJoues.length) { pire('orange'); raisons.push('non joue(s) : ' + nonJoues.join(', ')); }
  if (!joues.some((x) => x.t.nature === 'ecran' && x.r && !x.r.interrompu) && choisis.some((t) => t.nature === 'ecran')) {
    pire('orange'); raisons.push('aucun test d\'ecran n\'a abouti');
  }
  const nbCas = joues.reduce((s, x) => s + x.r.cas.length, 0);
  const nbKo = joues.reduce((s, x) => s + x.r.cas.filter((c) => !c.ok).length, 0);
  const javaOk = java.filter((x) => x.r && x.r.ok).length;
  return { couleur, raisons, tests, java, nbCas, nbKo, javaOk, nbJoues: joues.length };
}
const J = MODULES.map((m) => Object.assign({ m }, juger(m)));
const decision = J.some((x) => x.couleur === 'rouge') ? 'rouge' : J.some((x) => x.couleur === 'orange') ? 'orange' : 'vert';
const LIB = { vert: 'Vert', orange: 'Orange', rouge: 'Rouge', gris: 'Non joue (mode rapide)' };
const DECISION = { vert: RAPIDE_MODE ? 'Aucun echec sur la campagne rapide : livraison urgente possible ; la campagne complete reste a jouer la nuit.' : 'Aucun echec : passage en production possible.',
  orange: 'Aucun echec critique, mais des points a examiner (tests interrompus, non joues ou non critiques en echec).',
  rouge: 'Au moins un echec critique (argent, stock ou droits) : pas de passage en production avant correction.' };

/* ---------- cahier de recette ---------- */
const env = R.environnement || {};
let c = '# Cahier de recette du validateur de production (campagne ' + MODE + ')\n\n> **' + BANDEAU + '**\n\n';
c += '| Rubrique | Valeur |\n|---|---|\n';
c += '| Version testee | ' + md(env.branche || '?') + ', ' + md(env.commit || '?') + ' |\n';
c += '| Base | ' + md(env.base || '?') + ' (Flyway ' + md(env.flywayBase || '?') + ', depot ' + md(env.flywayDepot || '?') + ') |\n';
c += '| Prestige | ' + md(env.url || '?') + ' |\n';
c += '| Mode | **' + MODE + '** |\n';
c += '| Debut de la campagne | ' + md(R.debut || '?') + ' |\n| Fin | ' + md(R.fin || 'non terminee') + ' |\n| Duree reelle | ' + duree(R.dureeSecondes) + ' |\n';
c += '| Decision | **' + LIB[decision] + '** : ' + DECISION[decision] + ' |\n\n';
c += 'Lecture : chaque ligne PASS ou FAIL est un cas. Le libelle donne la donnee et le resultat attendu ; la preuve (valeurs '
  + 'relues en base, a l\'ecran, sur le ticket ou le PDF) est entre crochets. Chaque test en echec porte son classement : '
  + '**confirme** (prouve par un test qui echoue ou reproduit par Codex), **suspecte**, **precondition** (donnee ou '
  + 'reglage absent de l\'environnement) ou **defaut du test**. Le journal complet de chaque test permet de le rejouer.\n\n';
if ((CONSTATS.corrections || []).length) {
  c += '## Defauts confirmes et corrections\n\n| Defaut | Correction | Test qui le prouve | Avant | Apres | Commit |\n|---|---|---|---|---|---|\n';
  for (const k of CONSTATS.corrections) { c += '| ' + [k.defaut, k.correction, k.test, k.avant, k.apres, k.commit].map(md).join(' | ') + ' |\n'; }
  c += '\n';
}
if ((CONSTATS.suspectes_non_corriges || []).length) {
  c += '## Points suspectes, non corriges (aucun test ne les reproduit)\n\n| Point | Statut |\n|---|---|\n';
  for (const k of CONSTATS.suspectes_non_corriges) { c += '| ' + md(k.point) + ' | ' + md(k.statut) + ' |\n'; }
  c += '\n';
}
if ((CONSTATS.contre_verification || []).length) {
  c += '## Contre-verification par Codex\n\n| Point | Avis de Codex | Reconfirmation | Suite |\n|---|---|---|---|\n';
  for (const k of CONSTATS.contre_verification) { c += '| ' + [k.point, k.avis, k.reconfirmation, k.suite].map(md).join(' | ') + ' |\n'; }
  c += '\n';
}
if ((CONSTATS.tests_adaptes || []).length) {
  c +='## Tests remis a jour (evolution voulue ou donnee d\'une copie reelle, pas un defaut de Prestige)\n\n| Test | Motif |\n|---|---|\n';
  for (const k of CONSTATS.tests_adaptes) { c += '| ' + md(k.test) + ' | ' + md(k.motif) + ' |\n'; }
  c += '\n';
}
if ((CONSTATS.environnement || []).length) { c += '## Environnement\n\n' + CONSTATS.environnement.map((x) => '- ' + md(x)).join('\n') + '\n\n'; }
for (const camp of [...new Set(MODULES.map((m) => m.campagne))]) {
  c += '## Campagne : ' + camp + '\n\n';
  for (const x of J.filter((y) => y.m.campagne === camp)) {
    c += '### ' + x.m.titre + ' : ' + LIB[x.couleur] + '\n\n';
    c += 'Risques couverts : ' + x.m.risques + '\n\n';
    if (x.raisons.length) { c += 'Points :\n' + x.raisons.map((r) => '- ' + md(r)).join('\n') + '\n\n'; }
    for (const { t, r } of x.tests) {
      c += '#### `' + t.fichier + '`' + (Object.keys(t.env).length ? ' (' + Object.entries(t.env).map(([k, v]) => k + '=' + v).join(', ') + ')' : '') + '\n\n';
      c += 'Nature : ' + t.nature + ' ; familles : ' + t.familles.join(', ') + ' ; ' + (t.critique ? 'critique' : 'non critique') + '.\n\n';
      if (!r) { c += '_Non joue._\n\n'; continue; }
      const kl = !r.ok && classement(t.fichier);
      if (kl) { c += 'Classement : **' + kl.classement + '**. ' + md(kl.note || '') + '\n\n'; }
      c += 'Resultat : **' + (r.ok ? 'PASS' : 'FAIL') + '**, bilan ' + md(r.bilan) + ', ' + r.secondes + ' s, le ' + r.date.slice(0, 16).replace('T', ' ') + '.'
        + (r.erreur && !r.ok ? ' Erreur : ' + md(r.erreur) : '') + '\n\n';
      if (r.cas.length) {
        c += '| # | Obtenu | Cas (donnee, attendu) et preuve |\n|---|---|---|\n';
        r.cas.forEach((k, i) => { c += '| ' + (i + 1) + ' | ' + (k.ok ? 'PASS' : '**FAIL**') + ' | ' + md(k.texte) + ' |\n'; });
        c += '\n';
      }
    }
    if (x.java.length) {
      c += '#### Tests unitaires et de coherence (Java)\n\n| Classe | Obtenu | Bilan |\n|---|---|---|\n';
      for (const { c: cl, r } of x.java) { c += '| ' + cl + ' | ' + (r ? (r.ok ? 'PASS' : '**FAIL**') : 'non joue') + ' | ' + md(r ? r.bilan + (r.echecs.length ? ' ; ' + r.echecs.join(' ; ') : '') : '') + ' |\n'; }
      c += '\n';
    }
  }
}
fs.writeFileSync(path.join(DOSSIER, 'CAHIER_RECETTE.md'), c);

/* ---------- tableau de bord ---------- */
const PASTILLE = { vert: '#2e7d32', orange: '#ef6c00', rouge: '#c62828', gris: '#9e9e9e' };
let h = '<!DOCTYPE html>\n<html lang="fr"><head><meta charset="utf-8"><title>Validateur de production ' + esc((R.debut || '').slice(0, 10)) + '</title>\n<style>\n'
  + 'body{font:13px Tahoma,Arial,sans-serif;color:#222;margin:12px 16px;background:#fff}\n'
  + 'h1{font-size:16px;margin:0 0 6px}\n'
  + 'table{border-collapse:collapse;width:100%;margin:8px 0 14px}\n'
  + 'th{background:#dfe8f6;border:1px solid #99bbe8;text-align:left;padding:4px 6px;font-weight:bold}\n'
  + 'td{border:1px solid #d0d0d0;padding:4px 6px;vertical-align:top}\n'
  + 'tr:nth-child(even) td{background:#fafafa}\n'
  + '.p{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:5px;vertical-align:-1px}\n'
  + '.c{white-space:nowrap}\n.pts{margin:0;padding-left:16px}\n.petit{color:#555;font-size:12px}\n'
  + '</style></head><body>\n';
h += '<h1>Validateur de production : campagne ' + (RAPIDE_MODE ? 'RAPIDE' : 'complete') + '</h1>\n';
h += '<div style="padding:8px 10px;margin:6px 0 10px;font-weight:bold;border:1px solid ' + (RAPIDE_MODE ? '#ef6c00;background:#fff3e0;color:#8a3c00' : '#99bbe8;background:#eef3fb;color:#15428b')
  + '">' + esc(BANDEAU) + '</div>\n';
h += '<table><tr><th>Mode</th><th>Version</th><th>Base</th><th>Debut</th><th>Fin</th><th>Duree</th><th>Decision</th></tr><tr><td class="c"><b>' + (RAPIDE_MODE ? 'RAPIDE' : 'Complet') + '</b></td><td>' + esc((env.branche || '?') + ', ' + (env.commit || '?'))
  + '</td><td>' + esc((env.base || '?') + ' (Flyway ' + (env.flywayBase || '?') + ')') + '</td><td>' + esc(R.debut || '') + '</td><td>' + esc(R.fin || 'non terminee') + '</td><td class="c">' + duree(R.dureeSecondes)
  + '</td><td class="c"><span class="p" style="background:' + PASTILLE[decision] + '"></span><b>' + LIB[decision] + '</b> : ' + esc(DECISION[decision]) + '</td></tr></table>\n';
h += '<table><tr><th>Campagne</th><th>Module</th><th>Couleur</th><th>Cas</th><th>Tests</th><th>Unitaires</th><th>Rapport</th><th>Risques</th></tr>\n';
for (const x of J) {
  h += '<tr><td>' + esc(x.m.campagne) + '</td><td>' + esc(x.m.titre) + '</td><td class="c"><span class="p" style="background:' + PASTILLE[x.couleur] + '"></span>' + LIB[x.couleur]
    + '</td><td class="c">' + (x.nbCas - x.nbKo) + ' / ' + x.nbCas + '</td><td class="c">' + x.tests.filter((y) => y.r && y.r.ok).length + ' / ' + x.tests.length
    + '</td><td class="c">' + (x.java.length ? x.javaOk + ' / ' + x.java.length : '-') + '</td><td>'
    + (x.raisons.length ? '<ul class="pts">' + x.raisons.map((r) => '<li>' + esc(r.slice(0, 400)) + '</li>').join('') + '</ul>' : 'Tous les cas passent.')
    + '</td><td class="petit">' + esc(x.m.risques) + '</td></tr>\n';
}
h += '</table>\n';
if ((CONSTATS.corrections || []).length) {
  h += '<table><tr><th>Defaut confirme</th><th>Correction</th><th>Test qui le prouve</th><th>Avant</th><th>Apres</th><th>Commit</th></tr>\n';
  for (const k of CONSTATS.corrections) { h += '<tr>' + [k.defaut, k.correction, k.test, k.avant, k.apres, k.commit].map((v) => '<td>' + esc(v || '') + '</td>').join('') + '</tr>\n'; }
  h += '</table>\n';
}
if ((CONSTATS.suspectes_non_corriges || []).length) {
  h += '<table><tr><th>Point suspecte, non corrige</th><th>Statut</th></tr>\n';
  for (const k of CONSTATS.suspectes_non_corriges) { h += '<tr><td>' + esc(k.point || '') + '</td><td>' + esc(k.statut || '') + '</td></tr>\n'; }
  h += '</table>\n';
}
if ((CONSTATS.contre_verification || []).length) {
  h += '<table><tr><th>Contre-verification Codex</th><th>Avis</th><th>Reconfirmation</th><th>Suite</th></tr>\n';
  for (const k of CONSTATS.contre_verification) { h += '<tr>' + [k.point, k.avis, k.reconfirmation, k.suite].map((v) => '<td>' + esc(v || '') + '</td>').join('') + '</tr>\n'; }
  h += '</table>\n';
}
h += '<p class="petit">Detail de chaque cas, avec sa preuve : CAHIER_RECETTE.md. Rouge : echec critique (argent, stock, droits). '
  + 'Orange : echec non critique, test interrompu ou non joue. Vert : tout passe. Gris : module sans test d\'ecran en mode rapide.</p>\n</body></html>\n';
if (RAPIDE_MODE) {
  h += '<table><tr><th>Test critique de la campagne rapide</th><th>Raison du choix (historique des campagnes)</th><th>Resultat</th></tr>\n';
  for (const x of RAPIDE) { const r = R.e2e[x.fichier + (x.env ? ' ' + Object.entries(x.env).map(([k, v]) => k + '=' + v).join(' ') : '')];
    h += '<tr><td>' + esc(x.fichier) + '</td><td class="petit">' + esc(x.raison) + '</td><td class="c">' + (r ? (r.ok ? 'PASS' : '<b>FAIL</b>') + ', ' + r.secondes + ' s' : 'non joue') + '</td></tr>\n'; }
  h += '</table>\n';
}
fs.writeFileSync(path.join(DOSSIER, 'TABLEAU_DE_BORD.html'), h);
console.log('Rapports (campagne ' + MODE + ') : ' + DOSSIER + ' ; decision ' + LIB[decision] + ' ; ' + J.map((x) => x.m.id + '=' + x.couleur).join(' '));
