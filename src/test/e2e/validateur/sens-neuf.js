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

/* types a sens fixe (invariants-base.js) : chacun a sa regle « Sens ... type XX » ; 04, 10 et 13 n'en ont pas */
const SENS_FIXE = ['01', '03', '05', '08', '14', '02', '06', '07', '09', '11', '12'];

/* options.ventes : le test a clos des ventes, les regles « Ventes closes » doivent avoir ete jouees */
function verifierSens(ok, debut, articles, typesAttendus, script, options) {
  const r = spawnSync(process.execPath, [script || path.join(__dirname, 'invariants-base.js')], {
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
  if (!regles.length) { ok('Sens des mouvements (donnees neuves) : regles jouees', false, (r.stderr || r.stdout || 'aucune sortie').slice(0, 400)); return; }
  /* retour Codex du 07/12 : un controle qui sort en erreur sans FAIL ecrit (interrompu apres un PASS) n'a pas tout prouve */
  if ((r.status !== 0 || r.error) && regles.every((l) => /^PASS/.test(l))) {
    ok('Sens des mouvements (donnees neuves) : controle termine sans erreur', false, 'code ' + (r.error ? r.error.code : r.status) + ' ; ' + String(r.stderr || '').slice(0, 300));
  }
  /* retour Codex du 07/12 (4e passage) : un controle qui sort avec le code 0 apres une partie seulement de ses regles
     n'a pas tout prouve. Le bilan final doit compter exactement les regles affichees, et les regles attendues pour ce
     test doivent toutes y etre. */
  const bilan = lignes.map((l) => /^(\d+)\/(\d+) (OK|ECHEC)\s*$/.exec(l)).filter(Boolean).pop();
  const nbPass = regles.filter((l) => /^PASS/.test(l)).length;
  if (!bilan || Number(bilan[2]) !== regles.length || Number(bilan[1]) !== nbPass) {
    ok('Sens des mouvements (donnees neuves) : bilan final = regles affichees', false, bilan ? bilan[0] + ' pour ' + nbPass + '/' + regles.length + ' affichees' : 'aucun bilan final');
  }
  const attendues = [['periode a juger', /^(PASS|FAIL)\s+La periode contient des mouvements/], ['chaine', /^(PASS|FAIL)\s+Chaine :/], ['stock negatif', /^(PASS|FAIL)\s+Aucun stock negatif/]];
  if ((typesAttendus || []).length) { attendues.push(['types attendus en base', /^(PASS|FAIL)\s+Tous les sens joues/]); }
  (typesAttendus || []).filter((t) => SENS_FIXE.includes(t)).forEach((t) => attendues.push(['sens du type ' + t, new RegExp('^(PASS|FAIL)\\s+Sens \\S+ type ' + t + ' :')]));
  if (options && options.ventes) { attendues.push(['ventes closes', /^(PASS|FAIL)\s+Ventes closes/]); }
  const absentes = attendues.filter(([, re]) => !regles.some((l) => re.test(l))).map(([n]) => n);
  if (absentes.length) { ok('Sens des mouvements (donnees neuves) : toutes les regles attendues jouees', false, 'absentes : ' + absentes.join(', ')); }
}

module.exports = { verifierSens };
