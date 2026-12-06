/* VENTE PAR KIT (05/12/2026) : outils communs des tests du menu « Kits » et de la vente par kit.
 * Jeu d'essai marque : kits de code « ZZK... » (et leurs traces kit_vente), retires par nettoyerKits() avant
 * A.nettoyer() (ventes du test, stocks et parametres remis). Base de travail seulement (outils/poste.js).
 */
const L = require('../ligne-comptant/commun');
const { A, q, exec, ok, vues } = L;

const PREFIXE = 'ZZK';
const kitsDuTest = "(SELECT id FROM kit WHERE code LIKE '" + PREFIXE + "%')";

/* droits du menu accordes au role du compte de test le temps du test (lignes marquees ZZK-DROIT, retirees a la fin) ;
   avant la connexion : les droits sont lus a l'ouverture de la session */
function accorderDroits(noms) {
  for (const n of noms || ['P_SM_KITS', 'P_KIT_GERER', 'P_KIT_MODIFIER']) {
    exec("INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED)"
      + " SELECT CONCAT('ZZK-DROIT-', p.str_NAME), ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW(), NOW()"
      + " FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID JOIN t_privilege p ON p.str_NAME = '" + n + "'"
      + " WHERE u.str_LOGIN = '" + A.ENV_E2E.LOGIN + "' AND NOT EXISTS (SELECT 1 FROM t_role_privelege x WHERE x.lg_ROLE_ID = ru.lg_ROLE_ID"
      + " AND x.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID)");
  }
}
const retirerDroits = () => exec("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE LIKE 'ZZK-DROIT-%'");

function nettoyerKits() {
  retirerDroits();
  /* retour du 06/12 : lignes de journal des kits du test (reference = code ZZK...) */
  /* contre-verification de Codex : seulement le journal des kits (typeLog = TypeLog.KIT, 37, dernier de l'enum) */
  exec("DELETE FROM t_event_log WHERE typeLog = 37 AND str_TYPE_LOG LIKE '" + PREFIXE + "%'");
  exec('DELETE FROM kit_vente_ligne WHERE kit_vente_id IN (SELECT id FROM kit_vente WHERE kit_id IN ' + kitsDuTest + ')');
  exec('DELETE FROM kit_vente WHERE kit_id IN ' + kitsDuTest);
  exec('DELETE FROM kit_composant WHERE kit_id IN ' + kitsDuTest);
  exec("DELETE FROM kit WHERE code LIKE '" + PREFIXE + "%'");
}

/* element ExtJS dans l'ecran et non recouvert en son milieu (c'est lui qui recevra le clic) */
const cliquable = (p, requete) => p.evaluate((r) => {
  const c = Ext.ComponentQuery.query(r).find((x) => x.isVisible(true));
  if (!c) { return { present: false }; }
  const b = c.el.dom.getBoundingClientRect();
  const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return { present: true, dedans: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, recoit: !!e && c.el.dom.contains(e), b: [b.left, b.top, b.right, b.bottom].map(Math.round) };
}, requete);

/* parametre KEY_VENTE_PAR_KIT, remis a sa valeur d'origine par A.nettoyer() */
const parametreKit = (v) => A.parametre('KEY_VENTE_PAR_KIT', String(v));

/* toast affiche en dernier (PrestigeToast) */
const dernierToast = (p) => p.evaluate(() => { const t = Array.from(document.querySelectorAll('.prestige-toast, .vente-toast, [class*=toast]')).filter((x) => x.offsetParent !== null);
  return t.length ? t[t.length - 1].textContent : ''; });

module.exports = { L, A, q, exec, ok, vues, PREFIXE, nettoyerKits, accorderDroits, retirerDroits, cliquable, parametreKit, dernierToast };
