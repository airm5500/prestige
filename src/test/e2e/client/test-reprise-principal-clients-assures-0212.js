/* SCRIPT DE REPRISE DE L'ASSURANCE PRINCIPALE (capitale, journal du 02/12) :
 * outils/officine/reprendre-principal-clients-assures.sql, a lancer a la main, hors Flyway.
 *
 * Jeu d'essai (retire a la fin, graine fixe) : 400 clients ZZAUDIT tires au hasard, 1 a 4 liens chacun, de statuts
 * (actif, supprime, desactive), priorites (1, 2, 3, 0, -1, absente), RO (oui, non, absent), organismes (trois
 * assurances, un carnet, un seul lien par organisme) et dates de creation varies, avec des egalites de date ; 15 % de clients desactives.
 *  - apercu (@ecrire = 0) : nombre de clients a reprendre = reference ; rien d'ecrit dans toute la table des liens ;
 *  - coherence avec l'ecran : pour chaque client vise, le lien repris par le script = celui que reprend l'ecran
 *    (ClientServiceImpl.principalDeRepli, appele en Java sur les memes lignes) ;
 *  - reprise (@ecrire = 1) : le lien repris passe en priorite 1 ; RO seulement s'il n'est pas un carnet et que le
 *    client n'avait aucun RO actif ; un seul lien actif en priorite 1 par client vise ; aucune autre ligne de la table
 *    ne change (clients desactives, clients deja en ordre, liens supprimes, autres liens du client) ;
 *    clients repris = apercu = lignes de sauvegarde = lignes modifiees ; plus aucun client vise sans principale ;
 *  - aucun nom, aucun matricule affiche par le script ;
 *  - relance : rien de plus ; retour arriere du script : la table revient exactement a son etat de depart.
 * Lancement seul : node src/test/e2e/client/test-reprise-principal-clients-assures-0212.js
 */
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const C = require('../audits/commun');
const { ok, MARQUE } = C;
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN'], { input: s, encoding: 'utf8', maxBuffer: 64 << 20 }).trim();
const qTable = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-t'], { input: s, encoding: 'utf8', maxBuffer: 64 << 20 });
const RACINE = path.join(__dirname, '../../../..');
const SCRIPT = fs.readFileSync(path.join(RACINE, 'outils/officine/reprendre-principal-clients-assures.sql'), 'utf8').replace(/\r\n/g, '\n');
const JAVA = process.env.JAVA11 || 'C:\\Program Files\\AdoptOpenJDK\\jdk-11.0.9.101-hotspot\\bin\\java.exe';
const PREFIXE = MARQUE + '-CL-RP';
const TABLE_SAUVEGARDE = 't_compte_client_tiers_payant_reprise_principal';

let graine = 20261202;
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const choix = (t) => t[Math.floor(hasard() * t.length)];

const lancer = (ecrire) => {
  let s = SCRIPT.replace("SET @clients = '%';", "SET @clients = '" + PREFIXE + "%';");
  if (ecrire) { s = s.replace('SET @ecrire = 0;', 'SET @ecrire = 1;'); }
  return qTable(s);
};
const valeur = (sortie, colonne) => {
  const lignes = sortie.split(/\r?\n/).filter((l) => l.startsWith('|'));
  for (let i = 0; i < lignes.length - 1; i++) {
    const tetes = lignes[i].split('|').map((x) => x.trim());
    const k = tetes.indexOf(colonne);
    if (k >= 0) { return lignes[i + 1].split('|').map((x) => x.trim())[k]; }
  }
  return undefined;
};
/* toute la table des liens (somme de controle) et les liens du jeu d'essai, ligne par ligne */
const empreinteTable = () => q('CHECKSUM TABLE t_compte_client_tiers_payant').split('\t')[1];
const liensEssai = () => {
  const m = new Map();
  q("SELECT l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID, CONCAT_WS('/', l.str_STATUT, IFNULL(l.int_PRIORITY, '-'), IFNULL(l.b_IS_RO, '-'), IFNULL(l.dt_UPDATED, '-'), l.int_POURCENTAGE, l.lg_TIERS_PAYANT_ID)"
    + " FROM t_compte_client_tiers_payant l WHERE l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '" + PREFIXE + "%'").split(/\r?\n/).filter(Boolean)
    .forEach((l) => { const [id, v] = l.split('\t'); m.set(id, v); });
  return m;
};

(async () => {
  const sauvegardeExistait = q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + TABLE_SAUVEGARDE + "'") === '1';
  try {
    /* ---------- jeu d'essai ---------- */
    /* un client n'a qu'un lien par organisme (cle unique un_compte_client_tp) : quatre organismes, tires sans remise */
    const A = C.tiersPayant('RPA', '1'), B = C.tiersPayant('RPB', '1'), D = C.tiersPayant('RPD', '1'), K = C.tiersPayant('RPK', '2');
    const typeTp = {};
    [A, B, D, K].forEach((t) => { typeTp[t] = q("SELECT lg_TYPE_TIERS_PAYANT_ID FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '" + t + "'"); });
    ok('Organismes d\'essai : trois assurances et un carnet', typeTp[A] === '1' && typeTp[B] === '1' && typeTp[D] === '1' && typeTp[K] === '2', JSON.stringify(typeTp));
    const clients = [], comptes = [], liens = [];
    const lettres = 'ABCDEFGH';
    for (let i = 0; i < 400; i++) {
      const n = String(i).padStart(3, '0'), id = PREFIXE + '-' + n, cpt = id + '-cpt';
      clients.push("('" + id + "', 'ESSAI', '" + MARQUE + ' RP' + n + "', '" + MARQUE + '-RP' + n + "', 'M', '1', '" + (hasard() < 0.15 ? 'disable' : 'enable') + "', NOW(), NOW())");
      comptes.push("('" + cpt + "', '" + id + "', '', '', '', 'enable', 0, -1, -1, 0, 0, NOW(), NOW())");
      const nb = 1 + Math.floor(hasard() * 4);
      const organismes = [A, B, D, K].map((t) => [hasard(), t]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
      for (let j = 0; j < nb; j++) {
        const statut = choix(['enable', 'enable', 'enable', 'delete', 'disable']);
        const prio = choix(['1', '1', '2', '2', '3', '0', '-1', 'NULL']);
        const ro = choix(['1', '0', '0', 'NULL']);
        const tp = organismes[j];
        const cree = choix(["'2025-01-01 10:00:00'", "'2025-01-01 10:00:00'", "'2025-06-15 08:30:00'", "'2026-03-12 18:27:57'"]);
        const lien = id + '-L' + choix(lettres.split('')) + j;
        liens.push("('" + lien + "', '" + cpt + "', '" + tp + "', " + cree + ", '2025-02-02 02:02:02', '" + statut + "', " + (20 + j * 10) + ", " + prio + ", " + ro
          + ", 0, 0, 0, 0, 0, '" + MARQUE + '-RP' + n + '-' + j + "', 0, 0, 0, 1, 0)");
      }
    }
    q('INSERT INTO t_client (lg_CLIENT_ID, str_FIRST_NAME, str_LAST_NAME, str_NUMERO_SECURITE_SOCIAL, str_SEXE, lg_TYPE_CLIENT_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ' + clients.join(',') + ';'
      + 'INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, lg_CLIENT_ID, str_CODE_COMPTE_CLIENT, P_KEY, str_TYPE, str_STATUT, dbl_QUOTA_CONSO_MENSUELLE, dbl_PLAFOND, dbl_CAUTION,'
      + ' dec_Balance_InDisponible, dec_balance_Disponible, dt_CREATED, dt_UPDATED) VALUES ' + comptes.join(',') + ';'
      + 'INSERT INTO t_compte_client_tiers_payant (lg_COMPTE_CLIENT_TIERS_PAYANT_ID, lg_COMPTE_CLIENT_ID, lg_TIERS_PAYANT_ID, dt_CREATED, dt_UPDATED, str_STATUT, int_POURCENTAGE,'
      + ' int_PRIORITY, b_IS_RO, b_IS_RC1, b_IS_RC2, dbl_PLAFOND, dbl_QUOTA_CONSO_MENSUELLE, dbl_QUOTA_CONSO_VENTE, str_NUMERO_SECURITE_SOCIAL, db_PLAFOND_ENCOURS,'
      + ' db_CONSOMMATION_MENSUELLE, b_IsAbsolute, b_CANBEUSE, isCapped) VALUES ' + liens.join(',') + ';');

    /* ---------- reference : regle de l'ecran, en Java, sur les lignes lues en base ---------- */
    const lignes = q("SELECT l.lg_COMPTE_CLIENT_ID, l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID, l.str_STATUT, IFNULL(l.int_PRIORITY, '-'), IFNULL(l.b_IS_RO, '-'),"
      + " IFNULL(t.lg_TYPE_TIERS_PAYANT_ID, '-'), IFNULL(UNIX_TIMESTAMP(l.dt_CREATED) * 1000, '-'), c.str_STATUT"
      + " FROM t_compte_client_tiers_payant l JOIN t_compte_client cc ON cc.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID JOIN t_client c ON c.lg_CLIENT_ID = cc.lg_CLIENT_ID"
      + " LEFT JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID = l.lg_TIERS_PAYANT_ID WHERE c.lg_CLIENT_ID LIKE '" + PREFIXE + "%' ORDER BY l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID")
      .split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
    const entree = lignes.map((c) => c.slice(0, 7).map((x) => x.replace(/\.0+$/, '')).join('\t')).join('\n') + '\n';
    const java = execFileSync(JAVA, ['-cp', [path.join(RACINE, 'target/classes'), path.join(RACINE, 'target/prestige/WEB-INF/lib/*')].join(path.delimiter),
      path.join(__dirname, '../outils/PrincipalDeRepliLot.java')], { input: entree, encoding: 'utf8', maxBuffer: 64 << 20 });
    const repliEcran = new Map(java.split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')));
    const parCompte = new Map();
    lignes.forEach((c) => { if (!parCompte.has(c[0])) { parCompte.set(c[0], []); } parCompte.get(c[0]).push(c); });
    const attendu = new Map(); /* compte -> { lien, ro } pour les clients vises */
    let carnets = 0, deviennentRo = 0, parRo = 0;
    parCompte.forEach((ls, cpt) => {
      if (ls[0][7] !== 'enable') { return; }
      const actifs = ls.filter((c) => c[2] === 'enable');
      if (!actifs.length || actifs.some((c) => c[3] === '1')) { return; }
      const lien = repliEcran.get(cpt);
      const c = ls.find((x) => x[1] === lien);
      const aUnRo = actifs.some((x) => x[4] === '1' && x[5] !== '2');
      const carnet = c[5] === '2';
      attendu.set(cpt, { lien, ro: aUnRo || carnet ? c[4] : '1' });
      if (carnet) { carnets++; }
      if (!aUnRo && !carnet) { deviennentRo++; }
      if (aUnRo) { parRo++; }
    });
    ok('Jeu d\'essai varié : clients à reprendre par leur RO, devenant RO, sur un carnet ; clients déjà en ordre et désactivés',
      attendu.size > 40 && parRo > 5 && deviennentRo > 5 && carnets > 2 && attendu.size < parCompte.size - 100,
      [attendu.size, parRo, deviennentRo, carnets, parCompte.size].join(' / '));

    /* ---------- apercu ---------- */
    const t0 = empreinteTable(), e0 = liensEssai();
    const s0 = lancer(false);
    ok('Aperçu : nombre de clients à reprendre = référence de l\'écran (et répartition)',
      valeur(s0, 'clients_a_reprendre') === String(attendu.size) && valeur(s0, 'repris_par_leur_ro') === String(parRo)
      && valeur(s0, 'repris_et_devenant_ro') === String(deviennentRo) && valeur(s0, 'repris_sur_un_carnet') === String(carnets),
      [valeur(s0, 'clients_a_reprendre'), valeur(s0, 'repris_par_leur_ro'), valeur(s0, 'repris_et_devenant_ro'), valeur(s0, 'repris_sur_un_carnet')].join(' / ')
      + ' attendu ' + [attendu.size, parRo, deviennentRo, carnets].join(' / '));
    ok('Aperçu : rien n\'est écrit dans la table des liens', empreinteTable() === t0, t0 + ' / ' + empreinteTable());
    ok('Aucun nom ni matricule affiché par le script', !/ZZAUDIT|ESSAI/.test(s0), s0.slice(0, 300));

    /* ---------- reprise ---------- */
    const s1 = lancer(true);
    const e1 = liensEssai();
    const date = q('SELECT MAX(dt_reprise) FROM ' + TABLE_SAUVEGARDE);
    const sauvegardes = Number(q('SELECT COUNT(*) FROM ' + TABLE_SAUVEGARDE + " WHERE dt_reprise = '" + date + "' AND lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '" + PREFIXE + "%'"));
    ok('Reprise : clients repris = aperçu = lignes de sauvegarde', valeur(s1, 'clients_repris') === String(attendu.size) && sauvegardes === attendu.size,
      [valeur(s1, 'clients_repris'), attendu.size, sauvegardes].join(' / '));
    ok('Reprise : plus aucun client visé sans principale', valeur(s1, 'encore_sans_principal') === '0', valeur(s1, 'encore_sans_principal'));
    const repris = new Map([...attendu.values()].map((a) => [a.lien, a]));
    const ecarts = [];
    e0.forEach((v0, id) => {
      const v1 = e1.get(id), a = repris.get(id);
      if (!a) { if (v1 !== v0) { ecarts.push('touché à tort ' + id + ' ' + v0 + ' -> ' + v1); } return; }
      const [st, , , , pct, tp] = v0.split('/');
      const x = v1.split('/');
      if (x[0] !== st || x[1] !== '1' || x[2] !== a.ro || x[3] !== date || x[4] !== pct || x[5] !== tp) { ecarts.push('mal repris ' + id + ' ' + v0 + ' -> ' + v1 + ' attendu RO ' + a.ro); }
    });
    ok('Rapprochement script = écran : chaque lien repris est celui de l\'écran, en priorité 1, RO selon la règle, daté de la reprise ; aucune autre ligne du jeu d\'essai ne change',
      ecarts.length === 0 && e1.size === e0.size, ecarts.slice(0, 5).join(' | ') + ' (' + ecarts.length + ')');
    const doublons = q("SELECT COUNT(*) FROM (SELECT l.lg_COMPTE_CLIENT_ID FROM t_compte_client_tiers_payant l WHERE l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '" + PREFIXE + "%'"
      + " AND l.str_STATUT = 'enable' AND l.int_PRIORITY = 1 AND l.lg_COMPTE_CLIENT_ID IN (" + [...attendu.keys()].map((k) => "'" + k + "'").join(',') + ")"
      + " GROUP BY l.lg_COMPTE_CLIENT_ID HAVING COUNT(*) <> 1) x");
    ok('Bilan : chaque client repris a exactement un lien actif en priorité 1', doublons === '0', doublons);
    const autres = q("SELECT COUNT(*) FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID NOT LIKE '" + PREFIXE + "%' AND dt_UPDATED = '" + date + "'");
    ok('Bilan : aucun lien hors du jeu d\'essai touché', autres === '0', autres);

    /* ---------- relance ---------- */
    const t1 = empreinteTable();
    const s2 = lancer(true);
    ok('Relance : plus rien à reprendre, rien n\'est écrit', valeur(s2, 'clients_a_reprendre') === '0' && valeur(s2, 'clients_repris') === '0' && empreinteTable() === t1,
      valeur(s2, 'clients_a_reprendre') + ' / ' + valeur(s2, 'clients_repris'));

    /* ---------- retour arriere du script ---------- */
    const retour = SCRIPT.slice(SCRIPT.indexOf('-- UPDATE t_compte_client_tiers_payant l JOIN')).split('\n').map((l) => l.replace(/^-- ?/, '')).join('\n').replace("'<date>'", "'" + date + "'");
    q(retour);
    ok('Retour arrière : la table des liens revient exactement à son état de départ', empreinteTable() === t0, t0 + ' / ' + empreinteTable());
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '" + TABLE_SAUVEGARDE + "'") === '1') {
      q(sauvegardeExistait ? 'DELETE FROM ' + TABLE_SAUVEGARDE + " WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '" + PREFIXE + "%'" : 'DROP TABLE ' + TABLE_SAUVEGARDE);
    }
    C.nettoyer();
    const reste = q("SELECT COUNT(*) FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '" + PREFIXE + "%'");
    ok('Jeu d\'essai et table de sauvegarde retirés', reste === '0', reste);
    process.exit(C.bilan() ? 1 : 0);
  }
})();
