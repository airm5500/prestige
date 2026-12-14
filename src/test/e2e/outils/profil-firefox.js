/* PROFILEUR DE FIREFOX DANS LES TESTS D'ECRAN (12/12).
 *
 * options(fichier) : variables d'environnement a passer au lancement de Firefox pour qu'il s'enregistre lui-meme des le
 *   demarrage (MOZ_PROFILER_STARTUP) et ecrive son profil dans `fichier` a la fermeture (MOZ_PROFILER_SHUTDOWN) :
 *   intervalle de 10 ms (reglable), tampon circulaire, fonctions JavaScript et piles seulement, fil principal.
 * lire(fichier, fenetres) : pour chaque fenetre [debut, fin] en millisecondes depuis l'epoque (Date.now() de la page),
 *   les fonctions les plus presentes sur le fil principal du processus de contenu : propres (en haut de pile) et totales
 *   (presentes dans la pile), avec le nombre d'echantillons ; les regles CSS et mises en page apparaissent sous les
 *   libelles de Firefox (Styles, Reflow, Paint...).
 * Le profil contient des adresses de scripts du serveur : aucune donnee de la page (ni saisie ni nom) n'y est ecrite,
 * seulement des noms de fonctions et des adresses de fichiers ; resumer() n'en garde que le nom de fichier.
 */
const fs = require('fs');

function options(fichier, intervalle) {
  return {
    MOZ_PROFILER_STARTUP: '1',
    MOZ_PROFILER_STARTUP_INTERVAL: String(intervalle || 10),
    MOZ_PROFILER_STARTUP_ENTRIES: String(16 * 1024 * 1024),
    MOZ_PROFILER_STARTUP_FEATURES: 'js,stackwalk',
    MOZ_PROFILER_STARTUP_FILTERS: 'GeckoMain',
    MOZ_PROFILER_SHUTDOWN: fichier,
  };
}

/* nom court d'une case de pile : fonction et fichier, sans le chemin ni les parametres de l'adresse */
const court = (s) => String(s).replace(/\(?(https?|moz-extension|resource|chrome):\/\/[^ )]*\/([^/?# )]+)(\?[^ )]*)?(:\d+:\d+|:\d+)?\)?/g, '($2$4)').slice(0, 160);

/* fil principal de chaque processus de contenu (l'onglet de la page) */
function fils(profil) {
  const r = [];
  const parcourir = (p) => {
    (p.threads || []).forEach((t) => { if (t.name === 'GeckoMain' && (t.processType === 'tab' || /content|tab/i.test(t.processName || '') || p !== profil)) { r.push({ t, debut: p.meta.startTime }); } });
    (p.processes || []).forEach(parcourir);
  };
  parcourir(profil);
  return r;
}

function lire(fichier, fenetres) {
  const profil = JSON.parse(fs.readFileSync(fichier, 'utf8'));
  return fenetres.map(([a, b]) => {
    const propres = {}, totales = {}; let n = 0;
    fils(profil).forEach(({ t, debut }) => {
      const sch = t.samples.schema, st = t.stackTable.schema, fr = t.frameTable.schema;
      t.samples.data.forEach((e) => {
        const quand = debut + e[sch.time];
        if (quand < a || quand > b) { return; }
        n++;
        let s = e[sch.stack]; let haut = true; const vus = new Set();
        while (s !== null && s !== undefined) {
          const ligne = t.stackTable.data[s];
          const nom = court(t.stringTable[t.frameTable.data[ligne[st.frame]][fr.location]]);
          if (haut && !/^0x[0-9a-f]+$/.test(nom)) { propres[nom] = (propres[nom] || 0) + 1; haut = false; }
          if (!vus.has(nom)) { vus.add(nom); totales[nom] = (totales[nom] || 0) + 1; }
          s = ligne[st.prefix];
        }
      });
    });
    const tri = (o) => Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, 12);
    return { debut: a, fin: b, echantillons: n, propres: tri(propres), totales: tri(totales).filter(([k]) => /\.js|Styles|Reflow|Layout|Paint|CSS|GC/i.test(k)) };
  });
}

module.exports = { options, lire, court };
