/* JOURNAL SUPPORT, MODULE DECONNEXION (J28-8, 28/11) : releve avant un test puis remise en l'etat.
 *
 * Une deconnexion lente ou sans reponse est notee sur le poste puis envoyee au journal support (t_application_event,
 * module DECONNEXION, une occurrence par envoi). Les tests de deconnexion en creent : avant le test, on releve les
 * evenements du module ; a la fin, les occurrences vues depuis le debut sont retirees, les evenements crees depuis le
 * debut supprimes, et ceux qui existaient retrouvent leur compte et leurs dates.
 *
 * q : fonction (sql) -> texte (une ligne par enregistrement, colonnes separees par une tabulation).
 */
const MODULE = 'DECONNEXION';

function releve(q) {
  const debut = q('SELECT NOW()');
  const lignes = q("SELECT id, occurrences, DATE_FORMAT(last_seen_at, '%Y-%m-%d %H:%i:%s.%f'), DATE_FORMAT(modified_at, '%Y-%m-%d %H:%i:%s.%f')"
    + " FROM t_application_event WHERE module = '" + MODULE + "'");
  const evenements = (lignes ? lignes.split('\n') : []).filter(Boolean).map((l) => {
    const [id, occurrences, vu, modifie] = l.split('\t');
    return { id, occurrences: Number(occurrences), vu, modifie };
  });
  return { debut, evenements };
}

/* evenements du module et leurs occurrences vues depuis le debut : { id, message, occurrences, vuesDepuis } */
function depuis(q, r) {
  const lignes = q("SELECT e.id, e.message_court, e.occurrences, (SELECT COUNT(*) FROM t_application_event_occurrence o"
    + " WHERE o.event_id = e.id AND o.seen_at >= '" + r.debut + "') FROM t_application_event e WHERE e.module = '" + MODULE + "'");
  return (lignes ? lignes.split('\n') : []).filter(Boolean).map((l) => {
    const [id, message, occurrences, vuesDepuis] = l.split('\t');
    return { id, message, occurrences: Number(occurrences), vuesDepuis: Number(vuesDepuis) };
  });
}

/* nombre d'envois recus depuis le debut, par message : compte de l'evenement - compte releve avant */
function envoisDepuis(q, r) {
  const avant = new Map(r.evenements.map((e) => [e.id, e.occurrences]));
  const parMessage = {};
  for (const e of depuis(q, r)) {
    const n = e.occurrences - (avant.get(e.id) || 0);
    if (n) { parMessage[e.message] = (parMessage[e.message] || 0) + n; }
  }
  return parMessage;
}

function remettre(q, exec, r) {
  const ids = "(SELECT id FROM t_application_event WHERE module = '" + MODULE + "')";
  let sql = "DELETE FROM t_application_event_occurrence WHERE seen_at >= '" + r.debut + "' AND event_id IN " + ids + ';'
    + " DELETE o FROM t_application_event_occurrence o JOIN t_application_event e ON e.id = o.event_id"
    + " WHERE e.module = '" + MODULE + "' AND e.created_at >= '" + r.debut + "';"
    + " DELETE FROM t_application_event WHERE module = '" + MODULE + "' AND created_at >= '" + r.debut + "';";
  for (const e of r.evenements) {
    const date = (d) => (!d || d === 'NULL' ? 'NULL' : "'" + d + "'");
    sql += " UPDATE t_application_event SET occurrences = " + e.occurrences + ", last_seen_at = " + date(e.vu)
      + ", modified_at = " + date(e.modifie) + " WHERE id = '" + e.id + "';";
  }
  exec(sql);
  const reste = q("SELECT COUNT(*) FROM t_application_event WHERE module = '" + MODULE + "' AND created_at >= '" + r.debut + "'");
  return reste === '0';
}

module.exports = { MODULE, releve, depuis, envoisDepuis, remettre };
