/* RETRAIT DES LIGNES DE JOURNAL D'UN TEST SANS ROMPRE LA CHAINE (01/12).
 *
 * Defaut : les tests retiraient leurs lignes de vente_journal_saisie par vente_id ; une ligne ecrite entre-temps par
 * une autre vente (la veille, un autre poste) restait chainee a une ligne disparue, et le journal annoncait « CHAINE
 * ROMPUE » a tous les tests suivants (rupture a la ligne 1366 le 01/12).
 * Cas : lignes du test melees a celles d'une autre vente ; lignes du test en queue ; plusieurs ventes ; motif accentue
 * avec une barre « | » ; aucune ligne a retirer ; ancre du nettoyage de nuit rendue caduque.
 * Chaque cas : chaine intacte selon le contrôle du test ET selon le serveur (POST journal/controle-complet) ; lignes de
 * l'autre vente gardees, contenu inchange ; lignes du test toutes retirees.
 * ANCIEN=1 rejoue l'ancienne methode (DELETE par vente_id) : le test doit echouer.
 * Lancement seul : node src/test/e2e/vente/test-journal-retrait-chaine-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const JS = require('../outils/journal-saisie');
const { connexion } = require('../outils/vues');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const ANCIEN = process.env.ANCIEN === '1';
const retirer = ANCIEN ? (v) => q('DELETE FROM vente_journal_saisie WHERE vente_id IN (' + v.map((x) => "'" + x + "'").join(',') + ')') : JS.retirer;
const PREFIXE = 'E2E-JRC-';

/* une ligne ajoutee en queue, scellee comme le serveur (cree_le a la seconde) */
function ajouter(vente, geste, motif, montant) {
  const der = q('SELECT IFNULL((SELECT empreinte FROM vente_journal_saisie ORDER BY id DESC LIMIT 1), \'' + JS.ORIGINE + '\')');
  const c = q("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s')");
  const l = { c, v: vente, n: 'JRC', d: 0, g: geste, ea: 'EN_COURS', ep: 'EN_ATTENTE', a: 1, m: motif, ca: null, u: 'E2E-JRC', p: 'E2E', nb: 2, mt: montant };
  const e = JS.calculer(l, der);
  const s = (x) => (x === null ? 'NULL' : "'" + String(x).replace(/'/g, "''") + "'");
  q('INSERT INTO vente_journal_saisie (cree_le, vente_id, numero, depot, geste, etat_avant, etat_apres, admis, motif, cause, utilisateur_id, poste, nb_lignes, montant,'
    + ` empreinte_precedente, empreinte) VALUES ('${c}', ${s(vente)}, 'JRC', 0, ${s(geste)}, 'EN_COURS', 'EN_ATTENTE', 1, ${s(motif)}, NULL, 'E2E-JRC', 'E2E', 2, ${montant}, '${der}', '${e}')`);
  return Number(q('SELECT MAX(id) FROM vente_journal_saisie'));
}
const contenu = (v) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', id, geste, IFNULL(motif, '-'), montant) ORDER BY id SEPARATOR ' ; '), '') FROM vente_journal_saisie WHERE vente_id = '${v}'`);
const restants = () => q(`SELECT COUNT(*) FROM vente_journal_saisie WHERE vente_id LIKE '${PREFIXE}%'`);

(async () => {
  const intacteAvant = JS.rupture();
  ok('Précondition : chaîne intacte avant le test', intacteAvant < 0, intacteAvant);
  const ancreAvant = q("SELECT IFNULL((SELECT CONCAT(dernier_id, '|', empreinte) FROM vente_journal_controle WHERE cle = 'ANCRE'), '')");
  const b = await ENV_E2E.lancer(chromium);
  try {
    const p = await (await b.newContext()).newPage();
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const serveur = async () => p.evaluate(async () => { const r = await fetch('../api/v1/vente-saisie/journal/controle-complet', { method: 'POST' }); return r.json(); });

    /* 1. lignes du test melees a celles d'une autre vente (le cas du 01/12) */
    const A = PREFIXE + 'A', B = PREFIXE + 'B', C = PREFIXE + 'C';
    ajouter(A, 'DEBUT_SAISIE', null, 1200);
    ajouter(B, 'INTERROMPRE', 'Veille : plus de signal', 0);
    ajouter(A, 'METTRE_EN_ATTENTE', null, 3450);
    ajouter(B, 'SUPPRIMER_ATTENTE', 'Barre | et accents éèà µ', 999);
    const bAvant = contenu(B);
    retirer([A]);
    let r = JS.rupture();
    let s = await serveur();
    ok('1. Lignes du test mêlées à une autre vente : chaîne intacte (contrôle du test)', r < 0, r);
    ok('1. Chaîne intacte selon le serveur (contrôle complet)', s.intact === true, JSON.stringify(s));
    ok('1. Lignes de l\'autre vente gardées, contenu inchangé ; celles du test retirées', contenu(B) === bAvant && contenu(A) === '', contenu(B) + ' / ' + bAvant);

    /* 2. plusieurs ventes, dont l'autre ; puis lignes du test seules en queue */
    ajouter(C, 'DEBUT_SAISIE', null, 10);
    ajouter(A, 'DEBUT_SAISIE', null, 20);
    ajouter(C, 'CLOTURER', null, 30);
    retirer([B, C]);
    r = JS.rupture(); s = await serveur();
    ok('2. Plusieurs ventes retirées d\'un coup : chaîne intacte (test et serveur)', r < 0 && s.intact === true, r + ' ' + JSON.stringify(s));
    ok('2. Seule la ligne de la vente gardée reste', contenu(A).split(' ; ').length === 1 && contenu(B) === '' && contenu(C) === '', contenu(A));
    retirer([A]);
    r = JS.rupture(); s = await serveur();
    ok('3. Lignes du test seules en queue : chaîne intacte (test et serveur)', r < 0 && s.intact === true, r + ' ' + JSON.stringify(s));

    /* 4. aucune ligne : rien ne change */
    const derniere = q('SELECT MAX(id) FROM vente_journal_saisie');
    const n = retirer([PREFIXE + 'ABSENTE']);
    ok('4. Aucune ligne à retirer : rien ne change', (ANCIEN || n === 0) && q('SELECT MAX(id) FROM vente_journal_saisie') === derniere && JS.rupture() < 0);

    /* 5. ancre du nettoyage de nuit sur une ligne resscellee : retiree (sinon le serveur verrait une rupture) */
    ajouter(A, 'DEBUT_SAISIE', null, 5);
    const idB = ajouter(B, 'DEBUT_SAISIE', null, 6);
    if (!ancreAvant) {
      q(`INSERT INTO vente_journal_controle (cle, dernier_id, empreinte, lignes, complet_le, maj_le) VALUES ('ANCRE', ${idB},`
        + ` (SELECT empreinte_precedente FROM vente_journal_saisie WHERE id = ${idB}), 0, NULL, NOW())`);
      retirer([A]);
      r = JS.rupture(); s = await serveur();
      ok('5. Ancre de nuit sur une ligne rescellée : retirée, chaîne intacte (test et serveur)',
        r < 0 && s.intact === true && q("SELECT COUNT(*) FROM vente_journal_controle WHERE cle = 'ANCRE'") === '0', r + ' ' + JSON.stringify(s));
    } else {
      retirer([A]);
      ok('5. (ancre déjà présente en base : cas non rejoué)', JS.rupture() < 0);
    }
    retirer([B]);
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    if (restants() !== '0') { JS.retirer(q(`SELECT GROUP_CONCAT(DISTINCT vente_id) FROM vente_journal_saisie WHERE vente_id LIKE '${PREFIXE}%'`).split(',')); }
    if (!ancreAvant) { q("DELETE FROM vente_journal_controle WHERE cle = 'ANCRE'"); }
    if (ANCIEN) { const d = JS.rupture(); if (d >= 0) { JS.resceller(d); } }
    ok('Lignes d\'essai retirées, chaîne remise intacte, ancre comme avant', restants() === '0' && JS.rupture() < 0
      && q("SELECT IFNULL((SELECT CONCAT(dernier_id, '|', empreinte) FROM vente_journal_controle WHERE cle = 'ANCRE'), '')") === ancreAvant);
    const ko = res.filter((x) => !x.c).length;
    console.log((res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
