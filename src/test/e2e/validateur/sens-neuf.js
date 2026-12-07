/* VALIDATEUR DE PRODUCTION : SENS DES MOUVEMENTS SUR DES DONNEES NEUVES (demande du 06/12 : « laissons les donnees
 * passees et faisons-en de nouvelles pour confirmer dans tous les sens »).
 *
 * Un test qui vient d'ecrire des mouvements sur ses propres articles appelle verifierSens AVANT de les retirer :
 * les regles d'invariants-base.js (portee « articles ») sont rejouees sur ces seuls articles, depuis le debut du test :
 * sens de chaque type (stockage : fin = debut + |quantite| ; destockage : fin = debut - |quantite|), chaine debut / fin,
 * ventes closes (caisse, lignes, reglements), aucun stock negatif, et chaque sens joue present en base.
 * Chaque regle devient une assertion du test appelant.
 */
const path = require('path');
const { spawnSync } = require('child_process');

function verifierSens(ok, debut, articles, typesAttendus) {
  const r = spawnSync(process.execPath, [path.join(__dirname, 'invariants-base.js')], {
    encoding: 'utf8',
    env: { ...process.env, PORTEE: 'articles', DEBUT: debut, ARTICLES: articles.join(','), TYPES_ATTENDUS: (typesAttendus || []).join(',') },
    maxBuffer: 64 * 1024 * 1024
  });
  const lignes = String(r.stdout || '').split(/\r?\n/);
  const regles = lignes.filter((l) => /^(PASS|FAIL)\b/.test(l));
  regles.forEach((l) => {
    const m = /^(PASS|FAIL)\s+(.*?)(?:\s{2}\[(.*)\])?$/.exec(l);
    ok('Sens des mouvements (donnees neuves) : ' + (m ? m[2] : l), /^PASS/.test(l), m && m[3] !== undefined ? m[3] : undefined);
  });
  if (!regles.length) { ok('Sens des mouvements (donnees neuves) : regles jouees', false, (r.stderr || r.stdout || 'aucune sortie').slice(0, 400)); }
}

module.exports = { verifierSens };
