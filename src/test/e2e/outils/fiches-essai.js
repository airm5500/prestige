/* Fiches d'essai copiees d'une vraie fiche, retirees par leur marque (plan du 24/12).
 * F = fichesEssai(marque) ; F.creer(k, {rayon, reserve, enReserve, capacite, seuil, nom}) ; F.retirer() ; F.restes().
 * L'identifiant est <marque>-<k> ; le CIP est tire libre. Rien d'autre que ces identifiants et ces CIP n'est supprime. */
const { execFileSync } = require('child_process');
const ENV_E2E = require('./poste');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'],
  { input: s, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').replace(/\n$/, '');

module.exports = function fichesEssai(marque) {
  if (!/^ZZE2E[A-Z0-9]+$/.test(marque)) { throw new Error('marque refusee : ' + marque); }
  const tables = q("SELECT GROUP_CONCAT(c.TABLE_NAME) FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE'"
    + " WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID'").split(',').filter((t) => t && t !== 't_famille');
  const cle = (t) => q(`SELECT COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND CONSTRAINT_NAME = 'PRIMARY' LIMIT 1`);
  const modele = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 0 AND IFNULL(f.bool_DECONDITIONNE_EXIST, 0) = 0
    AND (f.lg_FAMILLE_PARENT_ID IS NULL OR f.lg_FAMILLE_PARENT_ID = '') AND f.int_PRICE > 100 AND f.int_PAF > 0 AND f.lg_FAMILLEARTICLE_ID IS NOT NULL AND COALESCE(f.bool_RESERVE, 0) = 0
    AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND f.lg_ZONE_GEO_ID IS NOT NULL AND f.lg_CODE_TVA_ID IS NOT NULL AND f.lg_GROSSISTE_ID IS NOT NULL
    AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable') = 1
    AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')
    AND EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable')
    ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
  const cips = [];
  const cipLibre = () => {
    for (let i = 0; i < 200; i++) {
      const c = '93' + String(Math.floor(Math.random() * 100000)).padStart(5, '0');
      if (!cips.includes(c) && q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP = '${c}' OR int_EAN13 = '${c}') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE = '${c}') + (SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = '${c}')`) === '0') { return c; }
    }
    throw new Error('aucun CIP libre');
  };
  const journal = () => ` OR str_TYPE_LOG LIKE '${marque}-%'` + (cips.length ? ` OR str_TYPE_LOG IN (${cips.map((c) => `'${c}'`).join(',')})` : '');
  return {
    q, modele, tables,
    id: (k) => marque + '-' + k,
    creer(k, o) {
      const id = marque + '-' + k, cip = cipLibre(), nom = o.nom || (marque + ' PRODUIT ' + k);
      cips.push(cip);
      let s = `SET FOREIGN_KEY_CHECKS = 0; CREATE TEMPORARY TABLE e2e_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modele}';
        UPDATE e2e_f SET lg_FAMILLE_ID = '${id}', int_CIP = '${cip}', int_EAN13 = NULL, str_NAME = '${nom}', str_DESCRIPTION = '${nom}', str_STATUT = 'enable',
          dt_CREATED = NOW() - INTERVAL 90 DAY, dt_UPDATED = NOW(), bool_DECONDITIONNE_EXIST = 0, bool_RESERVE = ${o.enReserve ? 1 : 0},
          int_SEUIL_RESERVE = ${o.capacite === undefined ? 'NULL' : o.capacite}, int_SEUIL_MINI_RAYON = ${o.seuil === undefined ? 'NULL' : o.seuil};
        INSERT INTO t_famille SELECT * FROM e2e_f;\n`;
      for (const t of ['t_famille_stock', 't_famille_grossiste', 't_famille_zonegeo', 't_type_stock_famille']) {
        const c = cle(t);
        s += `DROP TEMPORARY TABLE IF EXISTS e2e_t; CREATE TEMPORARY TABLE e2e_t AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID = '${modele}'${t === 't_famille_stock' ? " AND lg_EMPLACEMENT_ID = '1'" : ''};
          UPDATE e2e_t SET ${c} = CONCAT('${id}-', RIGHT(${c}, 18)), lg_FAMILLE_ID = '${id}'${t === 't_famille_grossiste' ? `, str_CODE_ARTICLE = '${cip}'` : ''}${t === 't_famille_stock' ? `, int_NUMBER = ${o.rayon}, int_NUMBER_AVAILABLE = ${o.rayon}` : ''};
          INSERT INTO ${t} SELECT * FROM e2e_t;\n`;
      }
      if (o.enReserve) {
        s += `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)
          VALUES ('${id}-R', '${id}', '2', '1', 'E2E', 'E2E', NOW(), NOW(), 'enable', ${o.reserve || 0});\n`;
      }
      q(s);
      return { k, id, cip, nom };
    },
    retirer() {
      q(`SET FOREIGN_KEY_CHECKS = 0; ${tables.map((t) => `DELETE FROM ${t} WHERE lg_FAMILLE_ID LIKE '${marque}-%';`).join('\n')}
        DELETE FROM t_famille WHERE lg_FAMILLE_ID LIKE '${marque}-%'; DELETE FROM t_event_log WHERE lg_EVENT_LOG_ID LIKE '${marque}-%'${journal()};`);
    },
    restes: () => q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${marque}-%') + ${tables.map((x) => `(SELECT COUNT(*) FROM ${x} WHERE lg_FAMILLE_ID LIKE '${marque}-%')`).join(' + ')}
      + (SELECT COUNT(*) FROM t_event_log WHERE lg_EVENT_LOG_ID LIKE '${marque}-%'${journal()})`),
  };
};
