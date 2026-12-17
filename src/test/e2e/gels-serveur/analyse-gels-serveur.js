/* ANALYSE DE L'ESSAI DES GELS DU POSTE SERVEUR (16/12).
 *
 * Lit les passages d'un dossier (pN-<version>.json, pN-<version>-systeme.csv, pN-<version>-pid-java.txt) et sort, par
 * passage, version et phase (temoin = vendeuse seule ; comptable = vendeuse + comptable), en Markdown :
 *  - vendeuse : ventes, gels reels (fil principal arrete >= 1 050 ms, page visible), temps gele, ecarts >= 250 ms,
 *    images de plus de 1 s, delai de frappe (mediane, 9e decile, pire, > 1 s), durees ajout / net / cloture et leur
 *    part serveur ;
 *  - systeme : processeur du Payara du domaine, de mysqld, du Firefox de la vendeuse, du Chromium du comptable, de la
 *    machine, memoire disponible, disque ;
 *  - comptable : duree de ses actions.
 * La premiere minute du temoin (mise en route) est ecartee.
 *
 *   node gels-serveur/analyse-gels-serveur.js <dossier> [> resultat.md]
 */
const fs = require('fs');
const path = require('path');

const dossier = process.argv[2];
const CHAUFFE = 60000;
const q = (t, x) => { if (!t.length) { return null; } const s = [...t].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(x * s.length))]; };
const moy = (t) => (t.length ? t.reduce((a, b) => a + b, 0) / t.length : null);
const r0 = (x) => (x === null || x === undefined ? '–' : String(Math.round(x)));
const r1 = (x) => (x === null || x === undefined ? '–' : (Math.round(x * 10) / 10).toFixed(1));
const dans = (t, w) => w && t >= w[0] && t < w[1];

function systeme(fichier, pids, w) {
  if (!fs.existsSync(fichier)) { return null; }
  const par = {}; // instant -> { java, mysqld, ff, cr, total, idle, dispo, disqueInactif, file }
  const autres = {}; // programme hors suivi (ligne « autre » : au moins un demi-coeur) -> [nombre de releves, pire %]
  fs.readFileSync(fichier, 'utf8').split(/\r?\n/).forEach((l) => {
    const [t, type, nom, pid, cpu, io, mem, pf] = l.split(';'); const ts = Number(t);
    if (!dans(ts, w)) { return; }
    const x = par[ts] = par[ts] || { java: 0, javaIo: 0, javaAutres: 0, mysqld: 0, mysqldIo: 0, ff: 0, cr: 0, total: 0, idle: 0, dispo: null, inactif: null, file: null, disqueOctets: 0, ffPf: 0, pagesLues: null };
    const c = Number(cpu), p = Number(pid);
    if (type === 'proc') {
      if (nom === '_Total') { x.total = c; } else if (nom === 'Idle') { x.idle = c; }
      else if (p === pids.java) { x.java += c; x.javaIo += Number(io); }
      else if (/^java/.test(nom)) { x.javaAutres += c; }
      else if (/^mysqld/.test(nom)) { x.mysqld += c; x.mysqldIo += Number(io); }
      else if (pids.ff.includes(p)) { x.ff += c; x.ffPf += Number(pf || 0); }
      else if (pids.cr.includes(p)) { x.cr += c; }
    } else if (type === 'memoire') { x.dispo = Number(mem); if (pf !== undefined) { x.pagesLues = c; } }
    else if (type === 'disque') { x.inactif = c; x.disqueOctets = Number(io); x.file = Number(mem); }
    else if (type === 'autre' && c <= 1600) { const a = autres[nom] = autres[nom] || [0, 0]; a[0]++; a[1] = Math.max(a[1], c); }
  });
  const v = Object.values(par);
  if (!v.length) { return null; }
  /* processeur : un releve au-dela de 16 coeurs (1 600 %) est un artefact du compteur WMI quand un processus se ferme */
  const CPU = ['java', 'javaAutres', 'mysqld', 'ff', 'cr'];
  const col = (k) => v.map((x) => x[k]).filter((y) => y !== null && !Number.isNaN(y) && !(CPU.includes(k) && y > 1600));
  const machine = v.map((x) => Math.max(0, x.total - x.idle) / 16); // % de la machine (16 fils)
  return {
    n: v.length,
    java: [moy(col('java')), Math.max(...col('java'))], mysqld: [moy(col('mysqld')), Math.max(...col('mysqld'))],
    ff: [moy(col('ff')), Math.max(...col('ff'))], cr: [moy(col('cr')), Math.max(...col('cr'))], javaAutres: [moy(col('javaAutres')), Math.max(...col('javaAutres'))],
    machine: [moy(machine), Math.max(...machine)], dispo: [Math.min(...col('dispo'))], inactif: [moy(col('inactif')), Math.min(...col('inactif'))],
    file: [Math.max(...col('file'))], mysqldIoMo: moy(col('mysqldIo')) / 1048576,
    autres: Object.keys(autres).sort((a, b) => autres[b][0] - autres[a][0]).slice(0, 4).map((k) => `${k} ${autres[k][0]} releves, jusqu'a ${autres[k][1]} %`),
    ffPf: [moy(col('ffPf')), Math.max(...col('ffPf'))], pagesLues: col('pagesLues').length ? [moy(col('pagesLues')), Math.max(...col('pagesLues'))] : [null, null],
  };
}

function phase(d, w, sys) {
  const ops = (o) => d.ops.filter((x) => x.op === o && dans(x.t1, w));
  const ms = (o) => ops(o).map((x) => x.ms), srv = (o) => ops(o).map((x) => x.serveur).filter((y) => y !== null && y !== undefined);
  const gaps = d.gaps.filter((x) => dans(x[0], w));
  const gels = gaps.filter((x) => x[1] >= 1050);
  const fr = d.frappes.filter((x) => dans(x[0], w)).map((x) => x[1]);
  const minutes = (w[1] - w[0]) / 60000;
  return {
    minutes, ventes: ops('vente').length, gels: gels.length, geleS: gels.reduce((s, x) => s + x[1], 0) / 1000, pireGel: Math.max(0, ...gaps.map((x) => x[1])),
    ecarts250: gaps.filter((x) => x[1] >= 250).length, images1s: d.images.filter((x) => dans(x[0], w) && x[1] >= 1000).length,
    frappes: fr.length, frMed: q(fr, 0.5), frD9: q(fr, 0.9), frPire: fr.length ? Math.max(...fr) : null, fr1s: fr.filter((x) => x > 1000).length,
    ajout: [q(ms('ajout'), 0.5), q(ms('ajout'), 0.9), Math.max(0, ...ms('ajout'))], ajoutSrv: [q(srv('ajout'), 0.5), q(srv('ajout'), 0.9)],
    net: [q(ms('net'), 0.5), q(ms('net'), 0.9), Math.max(0, ...ms('net'))], netSrv: [q(srv('net'), 0.5), q(srv('net'), 0.9)],
    cloture: [q(ms('cloture'), 0.5), q(ms('cloture'), 0.9), Math.max(0, ...ms('cloture'))], clotureSrv: [q(srv('cloture'), 0.5), q(srv('cloture'), 0.9)],
    liste: [q(ms('liste'), 0.5), q(ms('liste'), 0.9)],
    lentes: ['ajout', 'net', 'cloture'].reduce((s, o) => s + ops(o).filter((x) => x.ms >= 1000).length, 0),
    sys,
  };
}

/* un passage n'est compte que s'il est marque fini (pN-<version>.fini, pose par le lanceur apres un passage complet) ;
   un json sans marqueur est celui d'un passage interrompu (retour de Codex du 17/12). Les series anterieures au
   marqueur (aucun .fini dans le dossier) sont lues comme avant. */
const tous = fs.readdirSync(dossier);
const avecMarqueur = tous.some((f) => /^p\d+-.*\.fini$/.test(f));
const ecartes = [];
const fichiers = tous.filter((f) => /^p\d+-.*\.json$/.test(f))
  .filter((f) => { const garde = !avecMarqueur || tous.includes(f.replace(/\.json$/, '.fini')); if (!garde) { ecartes.push(f); } return garde; })
  .sort((a, b) => parseInt(a.slice(1), 10) - parseInt(b.slice(1), 10));
if (ecartes.length) { console.log(`Passages ecartes, non marques finis (interrompus) : ${ecartes.join(', ')}\n`); }
const lignes = [];
const comptables = [];
fichiers.forEach((f) => {
  const d = JSON.parse(fs.readFileSync(path.join(dossier, f), 'utf8'));
  const base = path.join(dossier, f.replace(/\.json$/, ''));
  const pidJava = Number((fs.existsSync(base + '-pid-java.txt') ? fs.readFileSync(base + '-pid-java.txt', 'utf8') : '').trim());
  const pids = { java: pidJava, ff: d.pids.vendeuse || [], cr: d.pids.comptable || [] };
  const wT = [d.phases.temoin[0] + CHAUFFE, d.phases.temoin[1]];
  const wC = d.phases.comptable ? [d.phases.comptable[0], d.phases.comptable[1]] : null;
  const nom = f.replace(/\.json$/, '');
  lignes.push({ nom, version: d.version, phase: 'temoin', ...phase(d, wT, systeme(base + '-systeme.csv', pids, wT)), anomalies: d.anomalies.length, sonde: d.sondePrestige });
  if (wC) { lignes.push({ nom, version: d.version, phase: 'comptable', ...phase(d, wC, systeme(base + '-systeme.csv', pids, wC)), anomalies: d.anomalies.length, sonde: d.sondePrestige }); }
  const parQuoi = {};
  (d.comptable || []).forEach((a) => { const k = a.quoi; const x = parQuoi[k] = parQuoi[k] || { n: 0, err: 0, ms: [], appels: 0 }; x.n++; if (a.erreur) { x.err++; } else { x.ms.push(a.t1 - a.t0); } x.appels += a.appels || 0; });
  comptables.push({ nom, parQuoi, erreurs: (d.comptable || []).filter((a) => a.erreur).slice(0, 3).map((a) => a.quoi + ' : ' + a.erreur) });
});

const out = [];
out.push('### Vendeuse, par passage et par phase (premiere minute du temoin ecartee)\n');
out.push('| Passage | Phase | Min | Ventes | Gels >= 1,05 s | Temps gele (s) | Pire arret (ms) | Arrets >= 250 ms | Frappes | Frappe med / d9 / pire (ms) | Frappes > 1 s | Ajout med / d9 / pire (ms) | Ajout serveur med / d9 | Net med / d9 / pire | Net serveur med / d9 | Cloture med / d9 | Ops >= 1 s |');
out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
lignes.forEach((l) => out.push(`| ${l.nom} | ${l.phase} | ${r1(l.minutes)} | ${l.ventes} | **${l.gels}** | ${r1(l.geleS)} | ${r0(l.pireGel)} | ${l.ecarts250} | ${l.frappes} | ${r0(l.frMed)} / ${r0(l.frD9)} / ${r0(l.frPire)} | ${l.fr1s} | ${l.ajout.map(r0).join(' / ')} | ${l.ajoutSrv.map(r0).join(' / ')} | ${l.net.map(r0).join(' / ')} | ${l.netSrv.map(r0).join(' / ')} | ${l.cloture.slice(0, 2).map(r0).join(' / ')} | ${l.lentes} |`));
out.push('\n### Systeme, par passage et par phase (moyenne / pire ; processeur en % d\'un coeur, machine en % des 16 fils)\n');
out.push('| Passage | Phase | Payara du domaine | mysqld | Firefox vendeuse | Chromium comptable | Autres java (Payara, Maven...) | Machine | Memoire dispo min (Mo) | Disque inactif moy / min (%) | File disque max | mysqld E/S (Mo/s) | Defauts de page Firefox vendeuse /s | Pages lues sur disque /s (machine) |');
out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
lignes.forEach((l) => { const s = l.sys; if (!s) { out.push(`| ${l.nom} | ${l.phase} | releve absent |||||||||`); return; }
  out.push(`| ${l.nom} | ${l.phase} | ${r0(s.java[0])} / ${r0(s.java[1])} | ${r0(s.mysqld[0])} / ${r0(s.mysqld[1])} | ${r0(s.ff[0])} / ${r0(s.ff[1])} | ${r0(s.cr[0])} / ${r0(s.cr[1])} | ${r0(s.javaAutres[0])} / ${r0(s.javaAutres[1])} | ${r1(s.machine[0])} / ${r1(s.machine[1])} | ${r0(s.dispo[0])} | ${r0(s.inactif[0])} / ${r0(s.inactif[1])} | ${r1(s.file[0])} | ${r1(s.mysqldIoMo)} | ${r0(s.ffPf[0])} / ${r0(s.ffPf[1])} | ${r0(s.pagesLues[0])} / ${r0(s.pagesLues[1])} |`); });
const avecAutres = lignes.filter((l) => l.sys && l.sys.autres.length);
if (avecAutres.length) {
  out.push('\nAutres programmes a plus d\'un demi-coeur (hors java, mysqld, navigateurs) :');
  avecAutres.forEach((l) => out.push(`- ${l.nom} ${l.phase} : ${l.sys.autres.join(' ; ')}`));
}
/* synthese par version et phase */
out.push('\n### Synthese par version et par phase (somme des passages)\n');
out.push('| Version | Phase | Passages | Minutes | Ventes | Gels >= 1,05 s | Gels par heure | Temps gele (s) | Arrets >= 250 ms par heure | Frappes > 1 s | Frappe d9 (mediane des passages) | Ajout d9 | Net d9 | Ops >= 1 s |');
out.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
const cles = [...new Set(lignes.map((l) => l.version + '|' + l.phase))];
const synthese = cles.map((k) => {
  const [version, ph] = k.split('|'); const x = lignes.filter((l) => l.version === version && l.phase === ph);
  const min = x.reduce((s, l) => s + l.minutes, 0); const g = x.reduce((s, l) => s + l.gels, 0);
  const sy = { version, phase: ph, passages: x.length, minutes: min, ventes: x.reduce((s, l) => s + l.ventes, 0), gels: g, gelsHeure: g * 60 / min,
    geleS: x.reduce((s, l) => s + l.geleS, 0), e250h: x.reduce((s, l) => s + l.ecarts250, 0) * 60 / min, fr1s: x.reduce((s, l) => s + l.fr1s, 0),
    frD9: q(x.map((l) => l.frD9).filter((y) => y !== null), 0.5), ajoutD9: q(x.map((l) => l.ajout[1]).filter((y) => y !== null), 0.5),
    netD9: q(x.map((l) => l.net[1]).filter((y) => y !== null), 0.5), lentes: x.reduce((s, l) => s + l.lentes, 0), parPassage: x.map((l) => l.gels) };
  out.push(`| ${version} | ${ph} | ${sy.passages} | ${r1(min)} | ${sy.ventes} | **${g}** (${sy.parPassage.join(', ')}) | ${r1(sy.gelsHeure)} | ${r1(sy.geleS)} | ${r1(sy.e250h)} | ${sy.fr1s} | ${r0(sy.frD9)} | ${r0(sy.ajoutD9)} | ${r0(sy.netD9)} | ${sy.lentes} |`);
  return sy;
});
out.push('\n### Comptable : duree des actions (mediane / pire, ms ; appels de la reserve)\n');
comptables.forEach((c) => {
  out.push('- ' + c.nom + ' : ' + Object.keys(c.parQuoi).map((k) => { const x = c.parQuoi[k];
    return k + ' ' + x.n + (x.err ? ' (' + x.err + ' erreurs)' : '') + ' ' + r0(q(x.ms, 0.5)) + ' / ' + r0(x.ms.length ? Math.max(...x.ms) : null) + (x.appels ? ', ' + x.appels + ' appels' : ''); }).join(' ; ')
    + (c.erreurs.length ? ' — erreurs : ' + c.erreurs.join(' | ') : ''));
});
const sondes = [...new Set(lignes.map((l) => l.version + ' : ' + JSON.stringify(l.sonde)))];
out.push('\nSonde de Prestige dans la page : ' + sondes.join(' ; '));
console.log(out.join('\n'));
fs.writeFileSync(path.join(dossier, 'synthese.json'), JSON.stringify({ lignes, synthese }, null, 1));
