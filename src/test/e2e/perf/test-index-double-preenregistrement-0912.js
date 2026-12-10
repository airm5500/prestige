/*
 * Migration V8.4.6 : retrait des trois index en double de t_preenregistrement (rapport du 09/12 sur la lenteur de
 * l'annulation d'un ticket).
 *
 * La migration est jouee telle quelle (fichier SQL du depot) sur des copies de la STRUCTURE de t_preenregistrement,
 * dans une base d'essai creee puis supprimee par le test (aucune ligne de vente copiee). Cas couverts :
 *   1. structure de la base : les trois copies partent, tout le reste demeure (bilan exact des index) ;
 *   2. rejouee une seconde fois : rien ne bouge ;
 *   3. index vise seul sur lg_REGLEMENT_ID (lg_REGLEMENT_ID retire avant) : garde, la cle etrangere aussi ;
 *   4. sans cle primaire : l'index unique lg_PREENREGISTREMENT_ID reste (c'est lui qui garantit l'unicite) ;
 *   5. index unique double d'un index NON unique : garde ;
 *   6. copie sur un prefixe (SUB_PART) differente : gardee ;
 *   7. base reelle (laborex_v1_db), apres deploiement : plus aucun index en double sur la table ;
 *   8. index vise unique dont la copie ne l'est pas : garde ;
 *   9. copie d'un autre type (FULLTEXT) : l'index vise reste, la migration passe, la cle etrangere aussi.
 * Le cas 7 echoue sur l'ancien code (trois paires en double) ; les cas 8 et 9 echouaient sur la premiere version de
 * la migration (contre-verification Codex du 09/12).
 * La base d'essai n'est creee que si elle n'existe pas, et n'est supprimee que par l'execution qui l'a creee.
 *
 * Usage : node src/test/e2e/perf/test-index-double-preenregistrement-0912.js
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');

const BASE = process.env.BASE || 'laborex_v1_db';
const ESSAI = 'zze2e_idx_preenr_0912';
const MIGRATION = path.join(__dirname, '../../../main/resources/db/migration/V8.4.6__preenregistrement_index_en_double.sql');

function sql(base, requete) {
  return execFileSync('mariadb', [...ENV_E2E.MARIADB, '--batch', '--skip-column-names', '--raw', base, '-e', requete],
    { encoding: 'utf8' }).replace(/\r/g, '').trim();
}
function jouerMigration() {
  execFileSync('mariadb', [...ENV_E2E.MARIADB, ESSAI], { input: fs.readFileSync(MIGRATION, 'utf8'), encoding: 'utf8' });
}
function index(base) {
  const lignes = sql(base, `SELECT INDEX_NAME, NON_UNIQUE, GROUP_CONCAT(COLUMN_NAME, ':', IFNULL(SUB_PART, '')
      ORDER BY SEQ_IN_INDEX) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = '${base}'
      AND TABLE_NAME = 't_preenregistrement' GROUP BY INDEX_NAME, NON_UNIQUE`);
  const m = new Map();
  for (const l of lignes.split('\n').filter(Boolean)) {
    const [nom, nonUnique, cols] = l.split('\t');
    m.set(nom, { unique: nonUnique === '0', cols });
  }
  return m;
}
function doubles(m) {
  const parCols = new Map();
  for (const [nom, v] of m) (parCols.get(v.cols) || parCols.set(v.cols, []).get(v.cols)).push(nom);
  return [...parCols.values()].filter((n) => n.length > 1).map((n) => n.sort().join(' = '));
}
function fkReglement() {
  return Number(sql(ESSAI, `SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS
      WHERE CONSTRAINT_SCHEMA = '${ESSAI}' AND TABLE_NAME = 't_preenregistrement'
      AND REFERENCED_TABLE_NAME = 't_reglement'`));
}
// Table d'essai : structure de la base reelle (index compris), aucune ligne ; cle etrangere vers t_reglement.
let creee = false;
function preparer() {
  if (!creee) {
    // Base d'essai propre au test : si elle existe deja (autre execution en cours, ou base etrangere), on s'arrete.
    if (sql(BASE, `SHOW DATABASES LIKE '${ESSAI}'`)) throw new Error(`${ESSAI} existe deja : test arrete, rien supprime`);
    sql(BASE, `CREATE DATABASE ${ESSAI}`);
    creee = true;
  } else {
    sql(ESSAI, 'DROP TABLE IF EXISTS t_preenregistrement, t_reglement');
  }
  sql(ESSAI, `CREATE TABLE t_reglement LIKE ${BASE}.t_reglement;
      CREATE TABLE t_preenregistrement LIKE ${BASE}.t_preenregistrement;
      ALTER TABLE t_preenregistrement ADD CONSTRAINT zz_fk_reglement FOREIGN KEY (lg_REGLEMENT_ID)
        REFERENCES t_reglement (lg_REGLEMENT_ID)`);
  // Structure d'avant V8.4.6 (la base reelle a pu deja passer la migration) : les trois copies sont remises.
  sql(ESSAI, `ALTER TABLE t_preenregistrement
      ADD INDEX IF NOT EXISTS idx_preenregistrement_dt_updated (dt_UPDATED),
      ADD INDEX IF NOT EXISTS t_preenregistrement_dtUPDATE (dt_UPDATED),
      ADD INDEX IF NOT EXISTS lg_REGLEMENT_ID (lg_REGLEMENT_ID),
      ADD INDEX IF NOT EXISTS t_preenregistrement_lgREGLEMENT_ID (lg_REGLEMENT_ID),
      ADD UNIQUE INDEX IF NOT EXISTS lg_PREENREGISTREMENT_ID (lg_PREENREGISTREMENT_ID)`);
}

const echecs = [];
function verifier(cond, msg) {
  console.log(`${cond ? 'OK  ' : 'ECHEC'} ${msg}`);
  if (!cond) echecs.push(msg);
}
const RETIRES = ['t_preenregistrement_dtUPDATE', 't_preenregistrement_lgREGLEMENT_ID', 'lg_PREENREGISTREMENT_ID'];

try {
  // --- 1. Structure de la base : bilan exact
  preparer();
  const avant = index(ESSAI);
  jouerMigration();
  const apres = index(ESSAI);
  const attendus = [...avant.keys()].filter((n) => !RETIRES.includes(n)).sort();
  for (const n of RETIRES) verifier(avant.has(n) && !apres.has(n), `1. ${n} present avant, retire apres`);
  verifier(JSON.stringify([...apres.keys()].sort()) === JSON.stringify(attendus),
    `1. tous les autres index demeurent (${attendus.length}), aucun autre retire`);
  for (const n of attendus) {
    if (JSON.stringify(avant.get(n)) !== JSON.stringify(apres.get(n))) verifier(false, `1. ${n} inchange`);
  }
  verifier(apres.has('PRIMARY') && apres.get('PRIMARY').cols === 'lg_PREENREGISTREMENT_ID:', '1. cle primaire intacte');
  verifier(apres.has('idx_preenregistrement_dt_updated'), '1. idx_preenregistrement_dt_updated (entite) garde');
  verifier(apres.has('lg_REGLEMENT_ID'), '1. lg_REGLEMENT_ID garde');
  verifier(fkReglement() === 1, '1. cle etrangere vers t_reglement intacte');
  verifier(doubles(apres).length === 0, `1. plus aucun double (${doubles(apres).join(' ; ') || 'aucun'})`);

  // --- 2. Rejouee : rien ne bouge
  jouerMigration();
  verifier(JSON.stringify([...index(ESSAI)]) === JSON.stringify([...apres]), '2. rejouee : index identiques');

  // --- 3. lg_REGLEMENT_ID seul (sa copie seule existe) : gardee, cle etrangere aussi
  preparer();
  sql(ESSAI, 'ALTER TABLE t_preenregistrement DROP INDEX lg_REGLEMENT_ID');
  jouerMigration();
  const m3 = index(ESSAI);
  verifier(m3.has('t_preenregistrement_lgREGLEMENT_ID'), '3. index seul sur lg_REGLEMENT_ID garde');
  verifier(fkReglement() === 1, '3. cle etrangere intacte');

  // --- 4. Sans cle primaire : l'index unique reste
  preparer();
  sql(ESSAI, 'ALTER TABLE t_preenregistrement DROP PRIMARY KEY');
  jouerMigration();
  const m4 = index(ESSAI);
  verifier(m4.has('lg_PREENREGISTREMENT_ID') && m4.get('lg_PREENREGISTREMENT_ID').unique,
    '4. sans cle primaire : index unique lg_PREENREGISTREMENT_ID garde');
  verifier(!m4.has('t_preenregistrement_dtUPDATE'), '4. les autres copies partent quand meme');

  // --- 5. Index unique double par un index NON unique : garde (l'unicite ne repose que sur lui)
  preparer();
  sql(ESSAI, `ALTER TABLE t_preenregistrement DROP PRIMARY KEY, ADD INDEX zz_non_unique (lg_PREENREGISTREMENT_ID)`);
  jouerMigration();
  verifier(index(ESSAI).has('lg_PREENREGISTREMENT_ID'), '5. index unique double d\'un index non unique : garde');

  // --- 6. Prefixe different : pas une copie
  preparer();
  sql(ESSAI, `ALTER TABLE t_preenregistrement DROP INDEX lg_REGLEMENT_ID, ADD INDEX lg_REGLEMENT_ID (lg_REGLEMENT_ID(10))`);
  jouerMigration();
  verifier(index(ESSAI).has('t_preenregistrement_lgREGLEMENT_ID'), '6. copie sur un prefixe different : gardee');

  // --- 8. Index vise UNIQUE, sa copie non unique : garde (l'unicite ne repose que sur lui)
  preparer();
  sql(ESSAI, `ALTER TABLE t_preenregistrement DROP INDEX t_preenregistrement_lgREGLEMENT_ID,
      ADD UNIQUE INDEX t_preenregistrement_lgREGLEMENT_ID (lg_REGLEMENT_ID)`);
  jouerMigration();
  const m8 = index(ESSAI);
  verifier(m8.has('t_preenregistrement_lgREGLEMENT_ID') && m8.get('t_preenregistrement_lgREGLEMENT_ID').unique,
    '8. index vise unique, copie non unique : garde');

  // --- 9. Copie d'un autre type (FULLTEXT) : pas une copie, l'index vise reste et la migration passe
  preparer();
  sql(ESSAI, 'ALTER TABLE t_preenregistrement DROP INDEX lg_REGLEMENT_ID, ADD FULLTEXT INDEX lg_REGLEMENT_ID (lg_REGLEMENT_ID)');
  let passe9 = true;
  try { jouerMigration(); } catch (e) { passe9 = false; }
  verifier(passe9, '9. copie FULLTEXT : la migration passe');
  verifier(index(ESSAI).has('t_preenregistrement_lgREGLEMENT_ID'), '9. copie FULLTEXT : index vise garde');
  verifier(fkReglement() === 1, '9. cle etrangere intacte');
} finally {
  if (creee) sql(BASE, `DROP DATABASE IF EXISTS ${ESSAI}`);
}

// --- 7. Base reelle, apres deploiement (Flyway) : plus aucun double, migration passee
const reels = doubles(index(BASE));
verifier(reels.length === 0, `7. ${BASE} : aucun index en double sur t_preenregistrement (${reels.join(' ; ') || 'aucun'})`);
const passee = sql(BASE, `SELECT COUNT(*) FROM flyway_schema_history WHERE version = '8.4.6' AND success = 1`);
verifier(passee === '1', `7. ${BASE} : migration 8.4.6 passee`);

console.log(echecs.length ? `\n${echecs.length} echec(s)` : '\nTout est vert');
process.exit(echecs.length ? 1 : 0);
