/* VALIDATEUR : regles de l'essai de charge a 15 postes (test-charge-postes.js), verifiees par test-charge-regles.js.
 * Retour Codex du 10/12 : points 1, 8, 9, 10, 11 et 12.
 */
const fs = require('fs');
const path = require('path');

const MOTIFS_POOL = [/RAR5\d{3}/, /In-use connections equal max-pool-size/i, /PoolingException/, /Error in allocating a connection/i, /Communications link failure/i];
const MOTIFS_VERROU = [/Deadlock found when trying to get lock/i, /Lock wait timeout exceeded/i];

/* ou l'essai a plusieurs postes est permis (domain2, copie _perf, accord explicite), et coherence de la cible : la base
   des tests est celle du pool ET l'URL jouee est servie par ce domaine (sinon les ecritures partiraient ailleurs) */
function garde(o) {
  const jouer = o.nomDomaine === 'domain2' || /_perf$/.test(o.base || '') || !!o.autorisee;
  const coherent = !!o.basePool && o.basePool === o.base && !!o.portDomaine && o.portUrl === o.portDomaine;
  return { jouer, coherent, detail: 'DB_TEST ' + o.base + ', pool ' + o.basePool + ' ; port de l\'URL ' + o.portUrl + ', port du domaine ' + o.portDomaine };
}

/* reperes pris avant l'essai : taille de server.log et archives deja la ; null si le journal est illisible */
function reperesJournal(dir) {
  try {
    return { taille: fs.statSync(path.join(dir, 'server.log')).size, archives: fs.readdirSync(dir).filter((f) => /^server\.log_/.test(f)) };
  } catch (e) { return null; }
}
const lireDe = (f, depuis) => { const t = fs.statSync(f).size; if (t <= depuis) { return ''; }
  const fd = fs.openSync(f, 'r'); const b = Buffer.alloc(t - depuis); fs.readSync(fd, b, 0, b.length, depuis); fs.closeSync(fd); return b.toString('utf8'); };
/* texte ecrit au journal depuis les reperes : sans rotation, la suite de server.log ; avec rotation (archive nouvelle),
   la suite de la premiere archive nouvelle (l'ancien server.log), les autres archives nouvelles, puis tout server.log */
function lireJournalDepuis(dir, reperes) {
  if (!reperes) { return null; }
  try {
    const nouvelles = fs.readdirSync(dir).filter((f) => /^server\.log_/.test(f) && !reperes.archives.includes(f)).sort();
    const courant = path.join(dir, 'server.log');
    if (!nouvelles.length) { return lireDe(courant, reperes.taille); }
    let texte = lireDe(path.join(dir, nouvelles[0]), reperes.taille);
    for (const f of nouvelles.slice(1)) { texte += fs.readFileSync(path.join(dir, f), 'utf8'); }
    return texte + (fs.existsSync(courant) ? fs.readFileSync(courant, 'utf8') : '');
  } catch (e) { return null; }
}
const compter = (texte, motifs) => motifs.map((m) => ({ motif: m.source, n: (texte.match(new RegExp(m.source, 'g' + (m.flags.includes('i') ? 'i' : ''))) || []).length })).filter((x) => x.n);

/* plafonds : une mesure absente ou non numerique compte comme un depassement */
function depassements(g, pl) {
  return ['mediane', 'p90', 'max'].filter((k) => pl[k] !== undefined && !(Number.isFinite(g[k]) && g[k] <= pl[k]));
}
/* les etats lourds demandes ont-ils vraiment tourne ? (au moins un geste par etat lourd) */
function lourdsJoues(gestes, demandes) {
  const n = gestes.filter((x) => /^état lourd/.test(x.nom)).reduce((s, x) => s + x.n, 0);
  return { ok: n >= demandes, n };
}
/* adresses sans parametres (une recherche peut porter un nom) */
const sansParametres = (t) => String(t).replace(/\?[^\s]*/g, '');

module.exports = { garde, reperesJournal, lireJournalDepuis, compter, depassements, lourdsJoues, sansParametres, MOTIFS_POOL, MOTIFS_VERROU };
