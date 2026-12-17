/* Test de la garde de l'essai des gels (sans base, sans navigateur) : un envoi encore actif ou une impression sans
   question doit arreter l'essai avant la premiere vente. Usage : node gels-serveur/test-garde-essai.js */
const { PARAMS_ENVOI, controlerEnvois, lireParametres } = require('./garde-essai');

let echecs = 0;
const verifier = (nom, c, d) => { console.log((c ? 'PASS' : 'FAIL') + '  ' + nom + (d ? '  [' + d + ']' : '')); if (!c) { echecs++; } };

/* base simulee : table des parametres */
const base = (valeurs) => (sql) => {
  if (/GROUP_CONCAT/.test(sql)) { return PARAMS_ENVOI.filter((k) => valeurs[k] !== undefined && valeurs[k] !== '0').join(','); }
  const k = (sql.match(/str_KEY = '([A-Z_]+)'/) || [])[1];
  if (/IFNULL\(MAX\(str_VALUE\), '__ABSENT__'\)/.test(sql)) { return valeurs[k] === undefined ? '__ABSENT__' : valeurs[k]; }
  return valeurs[k] === undefined ? '' : valeurs[k];
};
const sur = Object.fromEntries(PARAMS_ENVOI.map((k) => [k, '0']).concat([['KEY_IMPRIMER_TICKET_CAISSE', '1']]));

/* une preparation d'essai : garde, puis ventes ; rend le nombre de ventes faites et les controles */
function essai(valeurs) {
  const controles = []; let ventes = 0; let arret = null;
  try {
    controlerEnvois(base(valeurs), (n, c) => controles.push([n, c]));
    ventes = 3; // les ventes ne doivent commencer que si la garde passe
  } catch (e) { arret = e.message; }
  return { ventes, controles, arret };
}

const cas = [
  ['tout coupe, question d\'impression posee', sur, true],
  ['un SMS encore actif (KEY_SMS_AVOIR_IMMEDIAT = 1)', { ...sur, KEY_SMS_AVOIR_IMMEDIAT: '1' }, false],
  ['campagnes automatiques actives', { ...sur, KEY_CAMPAGNE_AUTO_ACTIF: '1' }, false],
  ['deux envois actifs (mail et rappels)', { ...sur, KEY_MAIL_CLOTURE_CAISSE: '1', KEY_RAPPEL_HABITUDE_ACTIF: '1' }, false],
  ['impression directe sans question (KEY_IMPRIMER_TICKET_CAISSE = 0)', { ...sur, KEY_IMPRIMER_TICKET_CAISSE: '0' }, false],
  ['parametre d\'impression absent', (() => { const x = { ...sur }; delete x.KEY_IMPRIMER_TICKET_CAISSE; return x; })(), false],
];
cas.forEach(([nom, valeurs, sain]) => {
  const r = essai(valeurs);
  if (sain) { verifier(nom + ' : l\'essai continue', r.ventes === 3 && r.controles.every((x) => x[1]), JSON.stringify(r.controles)); }
  else { verifier(nom + ' : l\'essai s\'arrete avant la premiere vente', r.ventes === 0 && !!r.arret, 'ventes ' + r.ventes); }
});

/* bilan avant / apres : lecture des parametres, absent distingue de vide */
const lu = lireParametres(base({ KEY_SMS_CLOTURE_CAISSE: '1' }), ['KEY_SMS_CLOTURE_CAISSE', 'KEY_INCONNU']);
verifier('lecture des parametres pour le bilan', lu.KEY_SMS_CLOTURE_CAISSE === '1' && lu.KEY_INCONNU === '__ABSENT__', JSON.stringify(lu));

console.log(echecs ? '\n' + echecs + ' echec(s)' : '\nOK');
process.exit(echecs ? 1 : 0);
