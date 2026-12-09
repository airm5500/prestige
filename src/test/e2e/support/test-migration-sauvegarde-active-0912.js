/* DEMANDE DU 09/12, POINT 5, CHOIX « GARDER LÀ OÙ ELLE MARCHE » : MIGRATION V8.4.4.
 *
 * À la mise à jour, KEY_SAUVEGARDE_ACTIVE est figé : 1 là où une sauvegarde AUTOMATIQUE a déjà réussi, 0 ailleurs ;
 * une valeur 0 ou 1 déjà posée est gardée ; une valeur vide ou autre (lue « active » par l'ancien code) suit la règle
 * de l'absence.
 * Chaque cas est joué dans UNE transaction annulée à la fin (rien ne reste en base) : état de départ (réglage et
 * historique t_sauvegarde), migration lue dans src/main/resources/db/migration, relecture, deuxième passage
 * (rejouable), bilan des autres réglages (inchangés).
 * Cas : réglage absent, '0', '1', ' 1 ', '', 'oui', NULL, tabulations autour de 1 et de 0, '1' + retour à la ligne,
 * '10' ; historique vide, automatique réussie, automatique en échec, automatique en cours, manuelle réussie seule,
 * automatique réussie + échecs ; 66 cas.
 * Lancement seul : node src/test/e2e/support/test-migration-sauvegarde-active-0912.js
 */
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '--raw', '-sN', '-e', s], { encoding: 'utf8' }).trim().replace(/\r/g, '');
const DOSSIER = path.resolve(__dirname, '../../../main/resources/db/migration');
const fichier = fs.readdirSync(DOSSIER).find((f) => /^V8\.4\.4__/.test(f));
ok('Migration V8.4.4 présente', !!fichier, fichier);
const migration = fichier ? fs.readFileSync(path.join(DOSSIER, fichier), 'utf8') : 'SELECT 1;';

/* valeurs ecrites en SQL brut ; garde = ce que SauvegardeService.estActive lit deja comme 0 ou 1 (trimToEmpty : espaces,
   tabulations, retours a la ligne) : la migration doit les laisser telles quelles (retour de Codex n° 2) */
const REGLAGES = [['absent', null], ['0', "'0'"], ['1', "'1'"], ['« 1 »', "' 1 '"], ['vide', "''"], ['oui', "'oui'"], ['NULL', 'NULL'],
  ['tab 1 tab', "CONCAT(CHAR(9), '1', CHAR(9))"], ['tab 0 tab', "CONCAT(CHAR(9), '0', CHAR(9))"], ['1 + retour', "CONCAT('1', CHAR(13), CHAR(10))"],
  ['« 10 »', "'10'"]];
const LU_PAR_JAVA = { "'0'": '0', "'1'": '1', "' 1 '": '1', "CONCAT(CHAR(9), '1', CHAR(9))": '1', "CONCAT(CHAR(9), '0', CHAR(9))": '0', "CONCAT('1', CHAR(13), CHAR(10))": '1' };
const HISTORIQUES = [
  ['historique vide', [], false],
  ['automatique réussie', [['AUTOMATIQUE', 'REUSSIE']], true],
  ['automatique en échec', [['AUTOMATIQUE', 'ECHEC']], false],
  ['automatique en cours', [['AUTOMATIQUE', 'EN_COURS']], false],
  ['manuelle réussie seule', [['MANUELLE', 'REUSSIE'], ['MANUELLE', 'REUSSIE']], false],
  ['automatique réussie + échecs', [['AUTOMATIQUE', 'ECHEC'], ['MANUELLE', 'ECHEC'], ['AUTOMATIQUE', 'REUSSIE'], ['AUTOMATIQUE', 'ECHEC']], true]
];
/* toutes les colonnes de tous les autres reglages, sans troncature (retour de Codex n° 2) */
const COLONNES = q("SELECT GROUP_CONCAT(CONCAT('IFNULL(HEX(', column_name, \"), '~')\") ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 't_parameters'");
const autres = "SELECT MD5(IFNULL(GROUP_CONCAT(CONCAT_WS('|', " + COLONNES + ") ORDER BY str_KEY SEPARATOR '\n'), '')) FROM t_parameters WHERE str_KEY <> 'KEY_SAUVEGARDE_ACTIVE'";
const lecture = "SELECT CONCAT_WS('#', COUNT(*), IFNULL(HEX(MAX(str_VALUE)), '~'), IFNULL(MAX(str_TYPE), '~')) FROM t_parameters WHERE str_KEY = 'KEY_SAUVEGARDE_ACTIVE'";
const avant = { autres: q('SET SESSION group_concat_max_len = 67108864; ' + autres), cle: q(lecture), sauv: q('SELECT COUNT(*) FROM t_sauvegarde') };

for (const [nomR, valeur] of REGLAGES) {
  for (const [nomH, lignes, autoReussie] of HISTORIQUES) {
    const prep = ["DELETE FROM t_sauvegarde;", "DELETE FROM t_parameters WHERE str_KEY = 'KEY_SAUVEGARDE_ACTIVE';"];
    if (valeur !== null) {
      prep.push("INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT) VALUES ('KEY_SAUVEGARDE_ACTIVE', "
        + valeur + ", 'essai', 'SYSTEME', 'enable');");
    }
    lignes.forEach(([o, s], i) => prep.push(`INSERT INTO t_sauvegarde (debut, origine, statut) VALUES (NOW() - INTERVAL ${i + 1} HOUR, '${o}', '${s}');`));
    const sortie = q('SET SESSION group_concat_max_len = 67108864; START TRANSACTION; ' + prep.join(' ') + ' SELECT CONCAT(\'AUTRES:\', (' + autres + '));\n'
      + migration + '\nSELECT CONCAT(\'P1:\', (' + lecture + '));\n' + migration + '\nSELECT CONCAT(\'P2:\', (' + lecture + ')); SELECT CONCAT(\'AUTRES:\', (' + autres + ')); ROLLBACK;');
    const l = sortie.split('\n');
    const p1 = (l.find((x) => x.startsWith('P1:')) || '').slice(3).split('#');
    const p2 = (l.find((x) => x.startsWith('P2:')) || '').slice(3);
    const a = l.filter((x) => x.startsWith('AUTRES:'));
    const garde = valeur !== null && LU_PAR_JAVA[valeur] !== undefined;
    /* garde : octets d'origine ; sinon '1' ou '0' */
    const attendu = garde ? q('SELECT HEX(' + valeur + ')') : Buffer.from(autoReussie ? '1' : '0').toString('hex').toUpperCase();
    ok(`Réglage ${nomR}, ${nomH} : ${garde ? 'gardé tel quel (lu ' + LU_PAR_JAVA[valeur] + ')' : 'figé à « ' + (autoReussie ? 1 : 0) + ' »'}, une seule ligne`, p1[0] === '1' && p1[1] === attendu && (valeur !== null || p1[2] === 'SYSTEME'), p1.join('#') + ' / ' + attendu);
    ok(`Réglage ${nomR}, ${nomH} : rejouable, autres réglages inchangés`, p2 === p1.join('#') && a.length === 2 && a[0] === a[1], p2 + ' ; ' + a.join(' / '));
  }
}

/* lecture par le code : ce que l'écran affichera (SauvegardeService.estActive : seule la valeur 1, rognée, active) */
ok('Bilan : base inchangée après les 66 cas (réglages, historique des sauvegardes)',
  q('SET SESSION group_concat_max_len = 67108864; ' + autres) === avant.autres && q(lecture) === avant.cle && q('SELECT COUNT(*) FROM t_sauvegarde') === avant.sauv);
const nOk = res.filter((r) => r.c).length;
console.log('\n' + nOk + '/' + res.length + (nOk === res.length ? ' OK' : ' ECHEC'));
process.exit(nOk === res.length ? 0 : 1);
