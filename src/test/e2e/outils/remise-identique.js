/* REMISE A L'IDENTIQUE des lignes d'une table a partir de sa copie (CREATE TABLE copie AS SELECT * FROM table WHERE ...).
 *
 * Jamais par INSERT ... ON DUPLICATE KEY UPDATE : le declencheur d'insertion passe d'abord et change les valeurs relues par
 * VALUES() ; sur t_famille il remet le prix moyen pondere a 0 et change dt_LAST_MOUVEMENT (defaut constate le 22/12).
 * Ici : la ligne disparue est recreee, puis toute ligne est remise par UPDATE. Quand un declencheur de mise a jour pose
 * dt_UPDATED = NOW(), chaque ligne est ecrite a l'heure de sa derniere mise a jour d'origine (SET TIMESTAMP) ; l'historique
 * des fiches ecrit par la remise porte alors une date ancienne : il est retire par son identifiant, pas par sa date.
 * Les lignes absentes de la copie ne sont pas touchees. Rend les colonnes encore differentes (vide : tout est remis). */
function remettre({ q, exec }, table, copie) {
  const ici = " WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + table + "'";
  const lire = (s) => q(s).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
  const nombre = (s) => Number(q(s));
  const colonnes = lire('SELECT COLUMN_NAME FROM information_schema.COLUMNS' + ici + ' ORDER BY ORDINAL_POSITION');
  const cles = lire('SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE' + ici + " AND CONSTRAINT_NAME = 'PRIMARY'");
  if (!colonnes.length || cles.length !== 1) { throw new Error('remise de ' + table + ' : colonnes ou cle primaire illisibles, rien n\'est modifie'); }
  const pk = '`' + cles[0] + '`';
  const declencheur = nombre("SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND EVENT_OBJECT_TABLE = '" + table + "' AND EVENT_MANIPULATION = 'UPDATE'") > 0;
  const aLHeure = declencheur && colonnes.includes('dt_UPDATED');
  const avecHistorique = table === 't_famille';
  const manquantes = 'INSERT INTO ' + table + ' SELECT b.* FROM ' + copie + ' b WHERE NOT EXISTS (SELECT 1 FROM ' + table + ' x WHERE x.' + pk + ' = b.' + pk + ')';
  const maj = 'UPDATE ' + table + ' a JOIN ' + copie + ' b ON b.' + pk + ' = a.' + pk + ' SET ' + colonnes.map((c) => 'a.`' + c + '` = b.`' + c + '`').join(', ');
  /* par lots : une seule commande pour 46 fiches depasse la longueur permise par Windows (ENAMETOOLONG) */
  let lot = '';
  const vider = () => { if (lot) { exec(lot); lot = ''; } };
  const ajouter = (s) => { if (lot.length + s.length > 20000) { vider(); } lot += s + ';\n'; };
  if (aLHeure || avecHistorique) {
    /* une transaction par ligne : ligne remise et historique de la remise retire ensemble, ou rien (coupure) */
    lire('SELECT ' + pk + ' FROM ' + copie).forEach((id) => {
      const v = "'" + id.replace(/'/g, "''") + "'", ici1 = 'b.' + pk + ' = ' + v;
      ajouter(['START TRANSACTION', avecHistorique ? 'SET @h = (SELECT IFNULL(MAX(lg_ID), 0) FROM t_famille_history)' : '',
        aLHeure ? 'SET TIMESTAMP = IFNULL((SELECT UNIX_TIMESTAMP(b.dt_UPDATED) FROM ' + copie + ' b WHERE ' + ici1 + '), UNIX_TIMESTAMP())' : '',
        manquantes + ' AND ' + ici1, maj + ' WHERE ' + ici1, aLHeure ? 'SET TIMESTAMP = DEFAULT' : '',
        avecHistorique ? 'DELETE FROM t_famille_history WHERE lg_ID > @h AND lg_FAMILLE_ID = ' + v : '', 'COMMIT'].filter(Boolean).join(';\n'));
    });
  } else { ajouter(manquantes); ajouter(maj); }
  vider();
  const ecarts = q('SELECT CONCAT(\'lu:\', CONCAT_WS(\',\', ' + colonnes.map((c) => 'IF(SUM(NOT (BINARY a.`' + c + '` <=> BINARY b.`' + c + "`)) > 0, '" + c + "', NULL)").join(', ')
    + ", IF(COUNT(*) <> (SELECT COUNT(*) FROM " + copie + "), 'lignes manquantes', NULL))) FROM " + table + ' a JOIN ' + copie + ' b ON b.' + pk + ' = a.' + pk);
  /* lecture vide (vue sur ce poste) : jamais prise pour une remise reussie */
  return ecarts.startsWith('lu:') ? ecarts.slice(3) : 'controle illisible';
}

const existe = (q, copie) => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + copie + "'") === '1';

/* remet toutes les tables ([[table, copie], ...], la table mere en premier), puis retire les copies SEULEMENT si tout est
 * remis ; la copie de la premiere table part en dernier : tant qu'elle est la, la reprise retrouve les produits. Une copie
 * deja retiree (reprise d'un retrait coupe) est passee. Rend les ecarts ('' : tout est remis). */
function remettreTout(acces, tables) {
  const presentes = tables.filter(([, copie]) => existe(acces.q, copie));
  const ecarts = [];
  presentes.forEach(([table, copie]) => {
    try { const r = remettre(acces, table, copie); if (r) { ecarts.push(table + ' : ' + r); } } catch (e) { ecarts.push(table + ' : ' + String(e.message).slice(0, 200)); }
  });
  if (!ecarts.length) { presentes.slice().reverse().forEach(([, copie]) => acces.exec('DROP TABLE ' + copie)); }
  return ecarts.join(' ; ');
}
module.exports = { remettre, remettreTout, existe };
