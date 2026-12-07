/* VALIDATEUR DE PRODUCTION : regles qui disent si un test a passe, a partir de sa sortie (tests node) ou de son rapport
 * Surefire (tests Java). Partagees par le lanceur et verifiees par test-jugement.js.
 */

/* test node : code de sortie, erreur de lancement, sortie complete */
function etatE2e(r, sortie) {
  const lignes = sortie.split(/\r?\n/);
  const bilans = sortie.match(/^[\s=]*\d+\/\d+\b.*$/gm) || [];
  const bilan = bilans.length ? bilans[bilans.length - 1].replace(/=+/g, '').trim() : null;
  const n = bilan ? bilan.match(/(\d+)\/(\d+)/) : null;
  const cas = lignes.filter((l) => /^(PASS|FAIL|OK|KO|ECHEC)\b/.test(l)).map((l) => ({ ok: /^(PASS|OK)\b/.test(l), texte: l.replace(/^(PASS|FAIL|OK|KO|ECHEC)\s*[:-]?\s*/, '').slice(0, 1500) }));
  const echecs = cas.filter((c) => !c.ok);
  const erreur = r.error ? 'interrompu : ' + r.error.code : (!bilan && r.status !== 0 ? (lignes.filter((l) => /Error|erreur/i.test(l)).slice(0, 3).join(' | ').slice(0, 600) || 'code ' + r.status) : null);
  return {
    /* au moins une preuve : une assertion ou un bilan ; un test muet n'a rien prouve (retour Codex du 06/12) */
    ok: r.status === 0 && echecs.length === 0 && (!n || n[1] === n[2]) && !r.error && (cas.length > 0 || !!n),
    interrompu: !bilan && !cas.length,
    bilan: bilan || (r.error ? 'interrompu : ' + r.error.code : 'pas de bilan (code ' + r.status + ')'),
    cas, echecs, erreur
  };
}

/* classe Java : contenu du rapport TEST-*.xml de Surefire */
function etatJava(x) {
  const a = (n) => Number((x.match(new RegExp('<testsuite[^>]*\\s' + n + '="(\\d+)"')) || [])[1] || 0);
  const tests = a('tests'), echecs = a('failures') + a('errors'), sautes = a('skipped');
  const details = [...x.matchAll(/<testcase[^>]*name="([^"]+)"[^>]*>\s*<(failure|error)[^>]*message="([^"]*)"/g)].map((m) => m[1] + ' : ' + m[3].slice(0, 300));
  /* au moins un cas joue : une classe dont tous les cas sont sautes n'a rien verifie (retour Codex du 06/12) */
  return { ok: echecs === 0 && tests - sautes > 0, bilan: (tests - echecs - sautes) + '/' + tests + (sautes ? ' (' + sautes + ' sautes)' : ''), echecs: details };
}

module.exports = { etatE2e, etatJava };
