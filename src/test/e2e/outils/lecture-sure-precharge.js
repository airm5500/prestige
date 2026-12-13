/* Prechargement (node --require) : pose la parade des lectures SQL sures (outils/lecture-sure.js) avant tout module du
   test, y compris pour les tests qui prennent execFileSync avant de charger outils/poste.js. Pose par le validateur. */
require('./lecture-sure').installer();
