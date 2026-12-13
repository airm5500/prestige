/* Adaptations Windows de child_process.execFileSync, sorties d'outils/poste.js (13/12) pour etre posees aussi par le
   prechargement du validateur (outils/lecture-sure-precharge.js), avant les modules du test. Une seule fois par processus. */
const WINDOWS = process.platform === 'win32';
function installer() {
  const cp = require('child_process');
  if (cp.adaptationsWindowsInstallees) { return; }
  cp.adaptationsWindowsInstallees = true;
  /* Sous Windows, le client mariadb lit ses arguments dans la page de codes du systeme : une requete « -e » avec des
     accents arrive fausse (« Incorrect string value: '\xE9' », melange de collations). La requete passe alors par
     l'entree standard, en UTF-8. Les requetes en ASCII ne changent pas. */
  if (WINDOWS) {
    const execFileSyncOrigine = cp.execFileSync;
    cp.execFileSync = function (fichier, args, options) {
      if (/(^|[\\/])mariadb(\.exe)?$/i.test(String(fichier)) && Array.isArray(args)) {
        const i = args.indexOf('-e');
        if (i >= 0 && /[^\x00-\x7f]/.test(String(args[i + 1])) && !(options && options.input !== undefined)) {
          const reste = args.slice(0, i).concat(args.slice(i + 2));
          if (!reste.some((a) => /^--default-character-set=/.test(a))) {
            reste.splice(/^--defaults-extra-file=/.test(reste[0] || '') ? 1 : 0, 0, '--default-character-set=utf8mb4');
          }
          return execFileSyncOrigine.call(this, fichier, reste, Object.assign({}, options, { input: String(args[i + 1]) }));
        }
      }
      return execFileSyncOrigine.apply(this, arguments);
    };
  }
  /* Sous Windows, Python ecrit dans la page de codes du systeme quand sa sortie est lue par le test : les accents des
     classeurs lus par python3 arriveraient faux. Il est lance en mode UTF-8 (« -X utf8 », que « -I » n'ignore pas,
     contrairement a PYTHONUTF8 ; la variable sert aux appels par execSync). */
  if (WINDOWS) {
    if (!process.env.PYTHONUTF8) { process.env.PYTHONUTF8 = '1'; }
    const cp = require('child_process');
    const execFileSyncPrecedent = cp.execFileSync;
    cp.execFileSync = function (fichier, args, options) {
      if (/(^|[\\/])python3?(\.exe)?$/i.test(String(fichier)) && Array.isArray(args) && args[0] !== '-X') {
        return execFileSyncPrecedent.call(this, fichier, ['-X', 'utf8'].concat(args), options);
      }
      return execFileSyncPrecedent.apply(this, arguments);
    };
  }
}
module.exports = { installer };
