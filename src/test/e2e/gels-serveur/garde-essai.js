/* GARDE DE L'ESSAI DES GELS : aucun envoi reel (SMS, mail, campagnes, rappels) et aucune impression sans question.
   Un controle en echec doit arreter l'essai avant la premiere vente (retour de la contre-verification du 17/12). */
const PARAMS_ENVOI = ['KEY_SMS_AVOIR_IMMEDIAT', 'KEY_SMS_CLOTURE_CAISSE', 'KEY_SMS_MODIF_PRIX_VENTE', 'KEY_SMS_RAPPEL_RENOUVELLEMENT',
  'KEY_MAIL_CLOTURE_CAISSE', 'KEY_CAMPAGNE_AUTO_ACTIF', 'KEY_RAPPEL_HABITUDE_ACTIF'];
const liste = (t) => t.map((k) => "'" + k + "'").join(', ');

/* controle bloquant : enregistre le resultat, puis arrete l'essai s'il est en echec */
function exiger(ok, nom, condition, detail) {
  ok(nom, condition, detail);
  if (!condition) { throw new Error('Essai arrete avant toute vente : ' + nom + (detail ? ' [' + detail + ']' : '')); }
}

/* q : requete SQL qui rend une valeur ; ok : enregistre PASS / FAIL */
function controlerEnvois(q, ok) {
  const actifs = q('SELECT IFNULL(GROUP_CONCAT(str_KEY), \'\') FROM t_parameters WHERE str_KEY IN (' + liste(PARAMS_ENVOI) + ") AND str_VALUE <> '0'");
  exiger(ok, 'Aucun envoi actif (SMS, mail, campagnes, rappels a 0)', actifs === '', actifs);
  const imp = q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = 'KEY_IMPRIMER_TICKET_CAISSE'");
  exiger(ok, 'Impression : la question est posee (KEY_IMPRIMER_TICKET_CAISSE = 1), la vendeuse repond Non', imp === '1', imp);
}

/* valeurs actuelles des parametres, pour le bilan avant / apres */
function lireParametres(q, cles) {
  const o = {};
  cles.forEach((k) => { o[k] = q("SELECT IFNULL(MAX(str_VALUE), '__ABSENT__') FROM t_parameters WHERE str_KEY = '" + k + "'"); });
  return o;
}

module.exports = { PARAMS_ENVOI, exiger, controlerEnvois, lireParametres };
