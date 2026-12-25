/* 22/12 : la remise a l'identique (outils/remise-identique.js, essai de pic) rend exactement les lignes d'origine : prix
 * moyen pondere, dates, ligne supprimee, lots ; aucune ligne d'historique en plus ; les autres produits ne bougent pas.
 * ANCIENNE=1 : joue l'ancienne remise (INSERT ... ON DUPLICATE KEY UPDATE), qui doit echouer ; la bonne remise est
 * toujours faite a la fin. Lancement : DB_TEST=... node src/test/e2e/outils/test-remise-identique.js */
const { q, exec, ok, fin } = require('../mobile/commun-8788');
const { remettre, remettreTout, existe } = require('./remise-identique');
const TABLES = ['t_famille', 't_famille_grossiste', 't_lot'], K = (t) => 'zze2e_rem_' + t;
const ids = q("SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.dbl_PRIX_MOYEN_PONDERE > 0 AND f.dt_UPDATED < NOW() - INTERVAL 1 DAY AND f.dt_LAST_MOUVEMENT IS NOT NULL"
  + ' AND EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID) ORDER BY EXISTS (SELECT 1 FROM t_lot l WHERE l.lg_FAMILLE_ID = f.lg_FAMILLE_ID) DESC, f.lg_FAMILLE_ID LIMIT 46').split('\n').filter(Boolean);
const LISTE = ids.map((x) => "'" + x + "'").join(',') || "'-'";
const cols = {}; TABLES.forEach((t) => { cols[t] = q("SELECT GROUP_CONCAT(CONCAT('IFNULL(`', COLUMN_NAME, '`, ''<N>'')') ORDER BY ORDINAL_POSITION) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "'"); });
const empreinte = (t, ou) => q("SET SESSION group_concat_max_len = 1000000000; SELECT CONCAT(COUNT(*), ' ', IFNULL(MD5(GROUP_CONCAT(MD5(CONCAT_WS('|', " + cols[t] + ')) ORDER BY MD5(CONCAT_WS("|", ' + cols[t] + ')))), 0)) FROM ' + t + ' WHERE lg_FAMILLE_ID ' + ou + ' (' + LISTE + ')');
const lignes = (t) => q("SELECT MD5(CONCAT_WS('|', " + cols[t] + ')) x FROM ' + t + ' WHERE lg_FAMILLE_ID IN (' + LISTE + ') ORDER BY x');
const histo = () => q('SELECT CONCAT(COUNT(*), "/", IFNULL(MAX(lg_ID), 0)) FROM t_famille_history');
function ancienne(t) {
  const c = q("SELECT GROUP_CONCAT(CONCAT('`', COLUMN_NAME, '` = VALUES(`', COLUMN_NAME, '`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + t + "'");
  exec('INSERT INTO ' + t + ' SELECT * FROM ' + K(t) + ' ON DUPLICATE KEY UPDATE ' + c);
}
(async () => {
  ok('Précondition : 46 produits (taille de l\'essai de pic) au prix moyen non nul', ids.length === 46, ids.length);
  if (ids.length !== 46) { return fin(); }
  if (TABLES.some((t) => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + K(t) + "'") !== '0')) {
    ok('Précondition : aucune copie d\'un essai coupé (à remettre avant tout nouvel essai)', false); return fin();
  }
  const avant = TABLES.map(lignes), autres = TABLES.map((t) => empreinte(t, 'NOT IN')), h0 = histo();
  try {
    TABLES.forEach((t) => exec('CREATE TABLE ' + K(t) + ' AS SELECT * FROM ' + t + ' WHERE lg_FAMILLE_ID IN (' + LISTE + ')'));
    /* ce que fait un essai : prix, prix moyen, dates, code grossiste ; une ligne grossiste supprimee ; lots modifies */
    exec('SET @h = (SELECT IFNULL(MAX(lg_ID), 0) FROM t_famille_history); UPDATE t_famille SET int_PRICE = int_PRICE + 7, dbl_PRIX_MOYEN_PONDERE = 1, dt_LAST_MOUVEMENT = NOW() WHERE lg_FAMILLE_ID IN (' + LISTE + ');'
      + ' DELETE FROM t_famille_history WHERE lg_ID > @h AND lg_FAMILLE_ID IN (' + LISTE + ');'
      + " UPDATE t_famille_grossiste SET str_CODE_ARTICLE = CONCAT('Z', LEFT(IFNULL(str_CODE_ARTICLE, ''), 5)) WHERE lg_FAMILLE_ID IN (" + LISTE + ");"
      + ' DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID = ' + "'" + ids[0] + "'; UPDATE t_lot SET int_NUMBER = int_NUMBER + 3 WHERE lg_FAMILLE_ID IN (" + LISTE + ')');
    ok('L\'essai a bien modifié les fiches et les lignes grossiste', lignes('t_famille') !== avant[0] && lignes('t_famille_grossiste') !== avant[1]);
    TABLES.forEach((t, i) => {
      let reste = '';
      if (process.env.ANCIENNE === '1') { ancienne(t); } else { reste = remettre({ q, exec }, t, K(t)); }
      ok(t + ' : lignes identiques à l\'origine, toutes colonnes', lignes(t) === avant[i] && reste === '', avant[i].split('\n').filter(Boolean).length + ' lignes ' + reste);
    });
    if (process.env.ANCIENNE !== '1') {
      /* coupure pendant la remise : les copies restent toutes, puis la reprise remet tout */
      const paires = TABLES.map((t) => [t, K(t)]);
      exec('SET @h = (SELECT IFNULL(MAX(lg_ID), 0) FROM t_famille_history); UPDATE t_famille SET dbl_PRIX_MOYEN_PONDERE = 2 WHERE lg_FAMILLE_ID IN (' + LISTE + '); DELETE FROM t_famille_history WHERE lg_ID > @h AND lg_FAMILLE_ID IN (' + LISTE + ');'
        + ' UPDATE t_lot SET int_NUMBER = int_NUMBER + 3 WHERE lg_FAMILLE_ID IN (' + LISTE + ')');
      let n = 0;
      const coupee = remettreTout({ q, exec: (s) => { if (++n > 3) { throw new Error('coupure'); } return exec(s); } }, paires);
      ok('Coupure pendant la remise : signalée, toutes les copies gardées, aucune ligne d\'historique', /coupure/.test(coupee) && TABLES.every((t) => existe(q, K(t))) && histo() === h0, coupee);
      ok('Coupure : la remise était bien incomplète', JSON.stringify(TABLES.map(lignes)) !== JSON.stringify(avant));
      const reprise = remettreTout({ q, exec }, paires);
      ok('Reprise : tout est remis et les copies sont retirées', reprise === '' && JSON.stringify(TABLES.map(lignes)) === JSON.stringify(avant) && !TABLES.some((t) => existe(q, K(t))), reprise);
    }
    ok('Historique des fiches : aucune ligne en plus ni en moins', histo() === h0, h0 + ' => ' + histo());
    ok('Autres produits inchangés', JSON.stringify(TABLES.map((t) => empreinte(t, 'NOT IN'))) === JSON.stringify(autres));
  } catch (x) { ok('Déroulé sans erreur', false, x.stack); } finally {
    const restes = remettreTout({ q, exec }, TABLES.map((t) => [t, K(t)]));
    if (process.env.ANCIENNE === '1') { const [n, m] = h0.split('/'); exec('DELETE FROM t_famille_history WHERE lg_ID > ' + m + ' AND lg_FAMILLE_ID IN (' + LISTE + ')'); console.log('   historique ' + n + '/' + m + ' => ' + histo()); }
    ok('Bilan : base identique, copies retirées', restes === '' && JSON.stringify(TABLES.map(lignes)) === JSON.stringify(avant) && histo() === h0, restes);
    fin();
  }
})();
