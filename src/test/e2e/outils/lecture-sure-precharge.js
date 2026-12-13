/* Prechargement (node --require) : pose la parade des lectures SQL sures (outils/lecture-sure.js) avant tout module du
   test, y compris pour les tests qui prennent execFileSync avant de charger outils/poste.js. Pose par le validateur.
   Les adaptations Windows d'outils/poste.js (accents, python) sont posees d'abord, comme dans poste.js (Codex 13/12) :
   une reference prise tot a ainsi la meme chaine qu'apres un chargement normal. poste.js n'est pas charge ici : ses
   reglages (base, compte...) doivent rester lus apres les variables que le test pose lui-meme. */
require('./adaptations-windows').installer();
require('./lecture-sure').installer();
