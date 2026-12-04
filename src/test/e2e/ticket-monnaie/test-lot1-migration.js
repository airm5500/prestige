/* TICKET MONNAIE, LOT 1 : MIGRATION V8.0.4 (modele seul, rien d'active).
 *
 * 1. Sur une base d'essai jetable (zz_ticket_migration, tables de reference copiees de la copie de travail) :
 *    - la migration passe et ecrit exactement : type et mode de reglement 21 « Ticket monnaie » (disable, categorie
 *      TICKET_MONNAIE), types de mouvement 11 et 12 (hidden, entree et sortie), quatre parametres a 0, huit droits
 *      donnes aux seuls profils super administrateur, quatre tables ;
 *    - les contraintes refusent un ticket ou un mouvement incoherent (solde negatif ou au-dela de l'initial, montant
 *      nul, solde apres different de avant + sens x montant, type inconnu) et acceptent un jeu coherent ;
 *    - rejouee, elle ne change rien (aucun doublon) ;
 *    - si l'identifiant 21 porte deja un autre libelle, elle echoue avant toute ecriture ;
 *    - les listes « enable » des modes et des types de mouvement sont identiques avant et apres.
 * 2. Sur Prestige deploye (BASE, base DB_TEST migree au demarrage) : V8.0.4 appliquee, et aucune liste des ecrans
 *    (modes de la vente, des mouvements de caisse, des ventes terminees, de la liste de caisse) ne propose 21, 11 ou 12.
 * La base d'essai est supprimee a la fin. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot1-migration.js
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const C = require('../audits/commun');
const { ok, q } = C;

const SOURCE = C.ENV_E2E.BASE;
const ESSAI = 'zz_ticket_migration';
const FICHIER = path.join(__dirname, '..', '..', '..', 'main', 'resources', 'db', 'migration', 'V8.0.4__ticket_monnaie_modele.sql');
const TABLES = ['t_type_reglement', 't_mode_reglement', 't_type_mvt_caisse', 't_parameters', 't_privilege', 't_role_privelege'];

function sql(base, texte) {
  const r = spawnSync('mariadb', [...C.ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '-sN', base], { input: texte, encoding: 'utf8' });
  return { code: r.status, sortie: (r.stdout || '').replace(/\r/g, '').trim(), erreur: (r.stderr || '').trim() };
}
const qe = (texte) => { const r = sql(ESSAI, texte); if (r.code) { throw new Error(r.erreur); } return r.sortie; };
function preparer() {
  sql(SOURCE, 'DROP DATABASE IF EXISTS ' + ESSAI + '; CREATE DATABASE ' + ESSAI + ' CHARACTER SET utf8mb4');
  for (const t of TABLES) {
    const r = sql(SOURCE, 'CREATE TABLE ' + ESSAI + '.' + t + ' LIKE ' + SOURCE + '.' + t + '; INSERT INTO ' + ESSAI + '.' + t + ' SELECT * FROM ' + SOURCE + '.' + t
      /* l'etat d'avant la migration, meme si la copie de travail est deja migree */
      + (t === 't_type_reglement' || t === 't_mode_reglement' ? " WHERE " + (t === 't_type_reglement' ? 'lg_TYPE_REGLEMENT_ID' : 'lg_MODE_REGLEMENT_ID') + " <> '21'" : '')
      + (t === 't_type_mvt_caisse' ? " WHERE lg_TYPE_MVT_CAISSE_ID NOT IN ('11', '12')" : '')
      + (t === 't_parameters' ? " WHERE str_KEY NOT LIKE 'KEY\\_TICKET\\_MONNAIE\\_%'" : '')
      + (t === 't_privilege' ? " WHERE str_NAME NOT LIKE 'P\\_TICKET\\_MONNAIE\\_%'" : '')
      + (t === 't_role_privelege' ? " WHERE lg_PRIVILEGE_ID NOT IN (SELECT lg_PRIVELEGE_ID FROM " + SOURCE + ".t_privilege WHERE str_NAME LIKE 'P\\_TICKET\\_MONNAIE\\_%')" : ''));
    if (r.code) { throw new Error('Préparation ' + t + ' : ' + r.erreur); }
  }
}
const migrer = () => sql(ESSAI, fs.readFileSync(FICHIER, 'utf8'));
const listes = () => qe("SELECT CONCAT('T', GROUP_CONCAT(lg_TYPE_REGLEMENT_ID ORDER BY lg_TYPE_REGLEMENT_ID)) FROM t_type_reglement WHERE str_STATUT = 'enable';"
  + " SELECT CONCAT('M', GROUP_CONCAT(lg_MODE_REGLEMENT_ID ORDER BY lg_MODE_REGLEMENT_ID)) FROM t_mode_reglement WHERE str_STATUT = 'enable';"
  + " SELECT CONCAT('C', GROUP_CONCAT(lg_TYPE_MVT_CAISSE_ID ORDER BY lg_TYPE_MVT_CAISSE_ID)) FROM t_type_mvt_caisse WHERE str_STATUT = 'enable'");
const compte = () => qe("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_type_reglement), (SELECT COUNT(*) FROM t_mode_reglement), (SELECT COUNT(*) FROM t_type_mvt_caisse),"
  + " (SELECT COUNT(*) FROM t_parameters), (SELECT COUNT(*) FROM t_privilege), (SELECT COUNT(*) FROM t_role_privelege))");

(async () => {
  let sess = null;
  try {
    ok('Le fichier de migration V8.0.4 existe', fs.existsSync(FICHIER), FICHIER);
    preparer();
    const avant = listes();
    const compteAvant = compte().split('|').map(Number);
    const r1 = migrer();
    ok('Migration sur la base d\'essai : sans erreur', r1.code === 0, r1.erreur);
    const compteApres = compte().split('|').map(Number);
    const superAdmins = Number(qe("SELECT COUNT(DISTINCT sa.lg_ROLE_ID) FROM t_role_privelege sa JOIN t_privilege m ON m.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID WHERE m.str_NAME = 'P_PROFIL_SUPER_ADMIN'"));
    const ecarts = compteApres.map((x, i) => x - compteAvant[i]);
    ok('Bilan : +1 type et +1 mode de règlement, +2 types de mouvement, +4 paramètres, +8 droits, 8 droits × ' + superAdmins + ' profil(s) super administrateur',
      JSON.stringify(ecarts) === JSON.stringify([1, 1, 2, 4, 8, 8 * superAdmins]), JSON.stringify(ecarts));
    ok('Type et mode 21 « Ticket monnaie » : désactivés, catégorie TICKET_MONNAIE',
      qe("SELECT CONCAT_WS('|', t.str_NAME, t.str_STATUT, t.str_CATEGORIE, m.str_NAME, m.str_STATUT, m.lg_TYPE_REGLEMENT_ID) FROM t_type_reglement t JOIN t_mode_reglement m ON m.lg_MODE_REGLEMENT_ID = '21' WHERE t.lg_TYPE_REGLEMENT_ID = '21'")
        === 'Ticket monnaie|disable|TICKET_MONNAIE|Ticket monnaie|disable|21');
    ok('Types de mouvement 11 (entrée) et 12 (sortie), masqués',
      qe("SELECT GROUP_CONCAT(CONCAT_WS('/', lg_TYPE_MVT_CAISSE_ID, str_STATUT, categorie) ORDER BY lg_TYPE_MVT_CAISSE_ID) FROM t_type_mvt_caisse WHERE lg_TYPE_MVT_CAISSE_ID IN ('11', '12')") === '11/hidden/1,12/hidden/2');
    ok('Quatre paramètres, tous à 0 (rien d\'activé)',
      qe("SELECT GROUP_CONCAT(CONCAT(str_KEY, '=', str_VALUE) ORDER BY str_KEY) FROM t_parameters WHERE str_KEY LIKE 'KEY\\_TICKET\\_MONNAIE\\_%'")
        === 'KEY_TICKET_MONNAIE_CREATION_ACTIF=0,KEY_TICKET_MONNAIE_PLAFOND=0,KEY_TICKET_MONNAIE_PLAFOND_SESSION=0,KEY_TICKET_MONNAIE_UTILISATION_ACTIF=0');
    ok('Droits donnés aux seuls profils super administrateur',
      qe("SELECT COUNT(*) FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME LIKE 'P\\_TICKET\\_MONNAIE\\_%'"
        + " AND rp.lg_ROLE_ID NOT IN (SELECT sa.lg_ROLE_ID FROM t_role_privelege sa JOIN t_privilege m ON m.lg_PRIVELEGE_ID = sa.lg_PRIVILEGE_ID WHERE m.str_NAME = 'P_PROFIL_SUPER_ADMIN')") === '0');
    ok('Listes « enable » des modes et des types de mouvement inchangées', listes() === avant, avant + ' / ' + listes());
    ok('Quatre tables créées', qe("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = '" + ESSAI + "' AND TABLE_NAME LIKE 'ticket\\_monnaie%'") === '4');

    /* contraintes : un jeu coherent passe, chaque incoherence est refusee */
    const ticket = (id, recu, du, remis, initial, solde) => "INSERT INTO ticket_monnaie (id, numero, montant_recu, montant_du, montant_remis, montant_initial, solde, emplacement_id, createur_id)"
      + " VALUES ('" + id + "', '" + id + "', " + recu + ', ' + du + ', ' + remis + ', ' + initial + ', ' + solde + ", '1', 'u')";
    const mvt = (id, type, montant, sens, av, ap) => "INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant, solde_apres, cle_idempotence, user_id)"
      + " VALUES ('" + id + "', 'T1', '" + type + "', " + montant + ', ' + sens + ', ' + av + ', ' + ap + ", '" + id + "', 'u')";
    const bons = sql(ESSAI, ticket('T1', 10000, 2350, 1000, 1350, 1350) + ';' + mvt('M1', 'CREATION', 1350, 1, 0, 1350) + ';' + mvt('M2', 'UTILISATION', 350, -1, 1350, 1000));
    ok('Contraintes : un ticket et des mouvements cohérents sont acceptés', bons.code === 0, bons.erreur);
    const refus = [
      ['solde au-delà de l\'initial', ticket('T2', 10000, 2350, 1000, 1350, 1400)],
      ['solde négatif', ticket('T3', 10000, 2350, 1000, 1350, -1)],
      ['dû ≠ initial + remis', ticket('T4', 10000, 2350, 900, 1350, 1350)],
      ['reçu < dû', ticket('T5', 2000, 2350, 1000, 1350, 1350)],
      ['initial nul', ticket('T6', 10000, 1000, 1000, 0, 0)],
      ['mouvement de montant nul', mvt('M3', 'UTILISATION', 0, -1, 1000, 1000)],
      ['solde après ≠ avant + sens × montant', mvt('M4', 'UTILISATION', 100, -1, 1000, 950)],
      ['solde après négatif', mvt('M5', 'UTILISATION', 1100, -1, 1000, -100)],
      ['type inconnu', mvt('M6', 'CADEAU', 100, -1, 1000, 900)],
      ['clé d\'idempotence en double', mvt('M7', 'UTILISATION', 100, -1, 1000, 900).replace("'M7', 'u')", "'M2', 'u')")],
      ['mouvement d\'un ticket inexistant', mvt('M8', 'UTILISATION', 100, -1, 1000, 900).replace("'T1'", "'TX'")],
    ].map(([nom, s]) => [nom, sql(ESSAI, s).code !== 0]);
    ok('Contraintes : chaque incohérence est refusée', refus.every(([, r]) => r), JSON.stringify(refus.filter(([, r]) => !r)));
    qe("DELETE FROM ticket_monnaie_mouvement; DELETE FROM ticket_monnaie");

    /* rejouee : rien ne change */
    const r2 = migrer();
    ok('Migration rejouée : sans erreur et sans doublon', r2.code === 0 && compte() === compteApres.join('|'), r2.erreur + ' ' + compte());

    /* identifiant 21 deja pris par un autre mode : echec avant toute ecriture */
    preparer();
    qe("INSERT INTO t_type_reglement (lg_TYPE_REGLEMENT_ID, str_NAME, str_STATUT, str_CATEGORIE, bool_CLIENT_REQUIS) VALUES ('21', 'Autre mode', 'enable', 'STANDARD', 0)");
    const avantConflit = compte();
    const r3 = migrer();
    ok('Identifiant 21 déjà pris par un autre libellé : la migration échoue, rien n\'est écrit',
      r3.code !== 0 && /DEJA PRIS/.test(r3.erreur) && compte() === avantConflit
      && qe("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = '" + ESSAI + "' AND TABLE_NAME LIKE 'ticket\\_monnaie%'") === '0', r3.erreur);

    /* Prestige deploye : migration appliquee au demarrage, aucune liste des ecrans ne propose le ticket monnaie */
    ok('Prestige déployé : V8.0.4 appliquée avec succès sur ' + SOURCE,
      q("SELECT IFNULL(MAX(CONCAT(version, '/', success)), 'absente') FROM flyway_schema_history WHERE version = '8.0.4'") === '8.0.4/1');
    sess = await C.connecter();
    const lire = (u) => sess.p.evaluate(async (x) => { const r = await fetch(x); return r.text(); }, u);
    const urls = ['../api/v1/common/reglement', '../api/v1/common/type-reglements', '../api/v1/type-reglements', '../api/v1/type-reglements/mobile-money',
      '../api/v1/type-reglements/client-requis', '../api/v1/caisse/mvt-caisse/modes', '../api/v1/common/reglement-differes'];
    const vus = [];
    for (const u of urls) {
      const t = await lire(u);
      if (/Ticket monnaie|Monnaie conservee|Remboursement ticket/i.test(t)) { vus.push(u); }
    }
    ok('Aucune liste des écrans ne propose « Ticket monnaie » ni les mouvements 11 et 12', vus.length === 0, vus.join(', '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    sql(SOURCE, 'DROP DATABASE IF EXISTS ' + ESSAI);
    C.nettoyer();
    ok('Base d\'essai supprimée', q("SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '" + ESSAI + "'") === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
