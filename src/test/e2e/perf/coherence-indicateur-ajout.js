/* COHERENCE DE L'ETAT DE COMMANDE DE LA FICHE (V8.4.8, interblocages du 10/12).
 *
 * A l'insertion d'une ligne de commande ou de suggestion, l'etat de la fiche (t_famille.int_ORERSTATUS,
 * b_CODEINDICATEUR) n'est plus recalcule par la lecture de toutes les lignes du produit : il devient le plus haut de
 * l'etat present et de celui de la nouvelle ligne (proc_indicateur_ajout). Les autres changements (modification,
 * suppression, en-tetes) gardent le recalcul complet de V8.4.2.
 *
 * Regle verifiee apres CHAQUE operation, sur chaque fiche : etat stocke = regle complete (celle de
 * R__proc_indicateur_sugges.sql, recalculee ici par une lecture simple) :
 *   ligne passee ou envoyee (passed, pharma) d'une commande non recue et non supprimee  -> 3 / 1
 *   sinon ligne en cours (is_Process)                                                    -> 2 / 1
 *   sinon ligne a entrer en stock (ENTREE_STOCK)                                         -> 4 / 3
 *   sinon ligne d'une suggestion ouverte (auto, pending, is_Process)                     -> 1 / 1
 *   sinon                                                                                -> 0 / 0
 * OPERATIONS operations tirees au hasard (graine GRAINE fixe) : ajout de ligne de commande (tous statuts, commande
 * ouverte, recue, supprimee, recu NULL), ajout de ligne de suggestion (suggestion ouverte ou non), plusieurs lignes du
 * meme produit, changement de statut d'une ligne, suppression d'une ligne, changement de statut ou de « recu » d'une
 * commande, de statut d'une suggestion. Plusieurs produits, dont des fiches sans aucune ligne.
 *
 * Trois passages : V8.4.2 seule (reference d'avant), V8.4.8 par-dessus (la correction), et une variante FAUSSEE de
 * V8.4.8 (rangs 2 et 4 echanges) qui doit etre detectee (le test sait echouer).
 *
 * Base jetable essai_coherence_indicateur creee puis supprimee, sur l'instance MariaDB d'essai (options du client dans
 * MARIADB_OPTIONS, defaut %USERPROFILE%\.prestige-e2e.cnf). Jamais sur la base d'une officine.
 *   node src/test/e2e/perf/coherence-indicateur-ajout.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const OPERATIONS = Number(process.env.OPERATIONS || 4000);
const GRAINE = Number(process.env.GRAINE || 20261210);
const DB = 'essai_coherence_indicateur';
const MIG = path.join(__dirname, '../../../main/resources/db/migration');
const OPTIONS = process.env.MARIADB_OPTIONS || path.join(os.homedir(), '.prestige-e2e.cnf');
const client = ['--defaults-extra-file=' + OPTIONS];

function mariadb(sql, base) {
  const r = spawnSync('mariadb', [...client, '-N', '-B', ...(base ? [base] : [])], { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) { throw new Error((r.stderr || '').slice(0, 2000)); }
  return r.stdout.replace(/\r/g, '').trim();
}

/* generateur pseudo-aleatoire a graine fixe (mulberry32) */
function hasard(graine) {
  let a = graine >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const SCHEMA = `
CREATE TABLE t_famille (lg_FAMILLE_ID VARCHAR(40) NOT NULL PRIMARY KEY, int_ORERSTATUS INT NULL, b_CODEINDICATEUR INT NULL) ENGINE=InnoDB;
CREATE TABLE t_order (lg_ORDER_ID VARCHAR(40) NOT NULL PRIMARY KEY, str_STATUT VARCHAR(20), recu TINYINT NULL) ENGINE=InnoDB;
CREATE TABLE t_order_detail (lg_ORDERDETAIL_ID VARCHAR(40) NOT NULL PRIMARY KEY, lg_ORDER_ID VARCHAR(40), lg_FAMILLE_ID VARCHAR(40),
  str_STATUT VARCHAR(20), KEY lg_FAMILLE_ID (lg_FAMILLE_ID), KEY lg_ORDER_ID (lg_ORDER_ID), KEY t_order_detailIdex (str_STATUT),
  CONSTRAINT fk_odf FOREIGN KEY (lg_FAMILLE_ID) REFERENCES t_famille (lg_FAMILLE_ID),
  CONSTRAINT fk_odo FOREIGN KEY (lg_ORDER_ID) REFERENCES t_order (lg_ORDER_ID)) ENGINE=InnoDB;
CREATE TABLE t_suggestion_order (lg_SUGGESTION_ORDER_ID VARCHAR(40) NOT NULL PRIMARY KEY, str_STATUT VARCHAR(20)) ENGINE=InnoDB;
CREATE TABLE t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID VARCHAR(40) NOT NULL PRIMARY KEY, lg_SUGGESTION_ORDER_ID VARCHAR(40),
  lg_FAMILLE_ID VARCHAR(40), str_STATUT VARCHAR(20), KEY lg_FAMILLE_ID (lg_FAMILLE_ID), KEY lg_SUGGESTION_ORDER_ID (lg_SUGGESTION_ORDER_ID),
  CONSTRAINT fk_sds FOREIGN KEY (lg_SUGGESTION_ORDER_ID) REFERENCES t_suggestion_order (lg_SUGGESTION_ORDER_ID),
  CONSTRAINT fk_sdf FOREIGN KEY (lg_FAMILLE_ID) REFERENCES t_famille (lg_FAMILLE_ID)) ENGINE=InnoDB;
CREATE TABLE ecarts (etape INT, operation VARCHAR(200), famille VARCHAR(40), stocke VARCHAR(20), attendu VARCHAR(20));
CREATE TABLE compte_ops (genre VARCHAR(40), n INT);
CREATE TABLE etats_vus (etat VARCHAR(20), n INT);
`;

/* regle complete par une lecture simple (aucun declencheur, aucun verrou) */
const REGLE = `
CREATE VIEW v_regle AS SELECT f.lg_FAMILLE_ID,
  CASE WHEN EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID
         AND d.str_STATUT IN ('passed','pharma') AND COALESCE(o.recu,0) = 0 AND o.str_STATUT <> 'delete') THEN '3/1'
       WHEN EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID
         AND d.str_STATUT = 'is_Process' AND COALESCE(o.recu,0) = 0 AND o.str_STATUT <> 'delete') THEN '2/1'
       WHEN EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID
         AND d.str_STATUT = 'ENTREE_STOCK' AND COALESCE(o.recu,0) = 0 AND o.str_STATUT <> 'delete') THEN '4/3'
       WHEN EXISTS (SELECT 1 FROM t_suggestion_order_details d JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID
         WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT IN ('auto','pending','is_Process')) THEN '1/1'
       ELSE '0/0' END AS attendu,
  CONCAT(COALESCE(f.int_ORERSTATUS,'NULL'), '/', COALESCE(f.b_CODEINDICATEUR,'NULL')) AS stocke
FROM t_famille f;
`;

const PRODUITS = Array.from({ length: 12 }, (_, i) => 'P' + String(i + 1).padStart(2, '0'));
const STATUTS_LIGNE = ['passed', 'pharma', 'is_Process', 'ENTREE_STOCK', 'is_Closed', 'autre'];
const STATUTS_CMD = ['is_Process', 'passed', 'pharma', 'is_Closed', 'delete'];
const RECUS = ['0', '1', 'NULL'];
const STATUTS_SUGG = ['auto', 'pending', 'is_Process', 'is_Closed', 'commande'];

function scenario() {
  const r = hasard(GRAINE);
  const choix = (t) => t[Math.floor(r() * t.length)];
  const cmds = Array.from({ length: 6 }, (_, i) => 'C' + i);
  const suggs = Array.from({ length: 5 }, (_, i) => 'S' + i);
  const lignesCmd = [];
  const lignesSugg = [];
  const lignes = [];
  lignes.push('INSERT INTO t_famille VALUES ' + PRODUITS.map((p) => `('${p}', 0, 0)`).join(', ') + ';');
  lignes.push('INSERT INTO t_order VALUES ' + cmds.map((c) => `('${c}', '${choix(STATUTS_CMD)}', ${choix(RECUS)})`).join(', ') + ';');
  lignes.push('INSERT INTO t_suggestion_order VALUES ' + suggs.map((s) => `('${s}', '${choix(STATUTS_SUGG)}')`).join(', ') + ';');
  lignes.push('CALL tout_recalculer();');
  for (let k = 1; k <= OPERATIONS; k++) {
    /* nombre de lignes borne : les fiches passent par tous les etats, pas seulement par 3/1 */
    const x = lignesCmd.length > 10 ? 0.70 : lignesSugg.length > 8 ? 0.78 : r();
    let op;
    if (x < 0.30 || !lignesCmd.length) {
      const id = 'od' + k;
      lignesCmd.push(id);
      op = `INSERT INTO t_order_detail VALUES ('${id}', '${choix(cmds)}', '${choix(PRODUITS)}', '${choix(STATUTS_LIGNE)}')`;
    } else if (x < 0.55 || !lignesSugg.length) {
      const id = 'sd' + k;
      lignesSugg.push(id);
      op = `INSERT INTO t_suggestion_order_details VALUES ('${id}', '${choix(suggs)}', '${choix(PRODUITS)}', 'is_Process')`;
    } else if (x < 0.67) {
      op = `UPDATE t_order_detail SET str_STATUT = '${choix(STATUTS_LIGNE)}' WHERE lg_ORDERDETAIL_ID = '${choix(lignesCmd)}'`;
    } else if (x < 0.75) {
      const id = lignesCmd.splice(Math.floor(r() * lignesCmd.length), 1)[0];
      op = `DELETE FROM t_order_detail WHERE lg_ORDERDETAIL_ID = '${id}'`;
    } else if (x < 0.82) {
      const id = lignesSugg.splice(Math.floor(r() * lignesSugg.length), 1)[0];
      op = `DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '${id}'`;
    } else if (x < 0.91) {
      op = r() < 0.5 ? `UPDATE t_order SET str_STATUT = '${choix(STATUTS_CMD)}' WHERE lg_ORDER_ID = '${choix(cmds)}'`
        : `UPDATE t_order SET recu = ${choix(RECUS)} WHERE lg_ORDER_ID = '${choix(cmds)}'`;
    } else {
      op = `UPDATE t_suggestion_order SET str_STATUT = '${choix(STATUTS_SUGG)}' WHERE lg_SUGGESTION_ORDER_ID = '${choix(suggs)}'`;
    }
    const genre = op.split(' ').slice(0, 3).join(' ');
    lignes.push(op + ';');
    lignes.push(`INSERT INTO compte_ops VALUES ('${genre.replace(/'/g, '')}', 1);`);
    lignes.push(`INSERT INTO etats_vus SELECT attendu, 1 FROM v_regle;`);
    lignes.push(`INSERT INTO ecarts SELECT ${k}, '${op.replace(/'/g, '').slice(0, 190)}', lg_FAMILLE_ID, stocke, attendu FROM v_regle WHERE stocke <> attendu;`);
  }
  return lignes.join('\n');
}

const RECALCUL = `DELIMITER @@
CREATE PROCEDURE tout_recalculer() BEGIN
  DECLARE fini INT DEFAULT 0; DECLARE f VARCHAR(40);
  DECLARE c CURSOR FOR SELECT lg_FAMILLE_ID FROM t_famille; DECLARE CONTINUE HANDLER FOR NOT FOUND SET fini = 1;
  OPEN c; b: LOOP FETCH c INTO f; IF fini = 1 THEN LEAVE b; END IF; CALL proc_indicateur_sugges(f); END LOOP; CLOSE c;
END @@
DELIMITER ;
`;

function passage(nom, migrations, doitEchouer) {
  mariadb(`DROP DATABASE IF EXISTS ${DB}; CREATE DATABASE ${DB} CHARACTER SET utf8mb3;`);
  try {
    mariadb(SCHEMA + REGLE, DB);
    for (const m of migrations) { mariadb(m, DB); }
    mariadb(RECALCUL, DB);
    mariadb(scenario(), DB);
    const n = Number(mariadb('SELECT COUNT(*) FROM ecarts', DB));
    const etapes = Number(mariadb('SELECT COUNT(DISTINCT etape) FROM ecarts', DB));
    const ops = mariadb('SELECT genre, SUM(n) FROM compte_ops GROUP BY genre ORDER BY genre', DB).split('\n').map((l) => l.replace('\t', ' : ')).join(', ');
    const etats = mariadb('SELECT etat, SUM(n) FROM etats_vus GROUP BY etat ORDER BY etat', DB).split('\n').map((l) => l.replace('\t', ' x')).join(', ');
    const premier = n ? mariadb('SELECT CONCAT(etape, \' : \', operation, \' -> \', famille, \' stocke \', stocke, \', attendu \', attendu) FROM ecarts ORDER BY etape LIMIT 1', DB) : '';
    const varies = ['0/0', '1/1', '2/1', '3/1', '4/3'].every((e) => etats.includes(e + ' x'));
    const ok = (doitEchouer ? n > 0 : n === 0) && varies;
    console.log((ok ? 'PASS' : 'FAIL') + '  ' + nom + ' : ' + n + ' ecart(s) sur ' + etapes + ' etape(s), ' + OPERATIONS + ' operations ('
      + ops + ') ; etats des fiches au fil des etapes : ' + etats + (premier ? ' ; premier ecart : ' + premier : ''));
    return ok;
  } finally {
    mariadb(`DROP DATABASE IF EXISTS ${DB};`);
  }
}

const v842 = fs.readFileSync(path.join(MIG, 'V8.4.2__etat_commande_fiche.sql'), 'utf8');
const v848 = fs.readFileSync(path.join(MIG, 'V8.4.8__indicateur_ajout_sans_verrou_intervalle.sql'), 'utf8');
const faussee = v848.replace('WHEN 2 THEN 3 WHEN 4 THEN 2', 'WHEN 2 THEN 2 WHEN 4 THEN 3').replace('WHEN 2 THEN 3 WHEN 4 THEN 2', 'WHEN 2 THEN 2 WHEN 4 THEN 3');
if (faussee === v848) { console.log('FAIL  variante faussee non construite (texte de V8.4.8 change ?)'); process.exit(1); }
const res = [
  passage('V8.4.2 seule (avant)', [v842], false),
  passage('V8.4.2 + V8.4.8 (correction)', [v842, v848], false),
  passage('V8.4.8 faussee (rangs 2 et 4 echanges) : ecart attendu', [v842, faussee], true)
];
const ko = res.filter((x) => !x).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
