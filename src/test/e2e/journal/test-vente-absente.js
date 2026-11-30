/* `GET ventestats/{id}` sur une vente absente : reponse « introuvable », plus d'erreur 500 (journal support du 28/11,
 * capitale, J28-3).
 *
 * Le 28/11, l'application mobile a recu 12 erreurs 500 « Attempt to generate refresh event with null object » : la
 * vente demandee n'existait plus, et la lecture faisait `refresh(null)`. Le service est appele par l'application mobile
 * et par les ecrans d'avoir, de vente et de vente en depot (rechargement d'une vente).
 *
 * Par la session d'un employe connecte (connexion par l'ecran, appel depuis la page) :
 *  - vente inconnue, puis vente supprimee entre-temps (identifiant d'une vente qui n'existe plus) : HTTP 200,
 *    success false, message « Vente introuvable », aucune donnee ;
 *  - vente existante (la plus recente de la base qui porte un type de vente : une ligne d'essai sans type, laissee
 *    par un autre test, ferait echouer l'ecran pour une autre raison) : success true, et la reponse = la base (identifiant, reference,
 *    montant) ;
 *  - bilan : aucun evenement d'erreur ajoute au journal support (t_application_event), aucune ecriture dans
 *    t_preenregistrement.
 * Lecture seule : rien a retirer.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r?\n$/, '');
const EVENEMENTS = "SELECT COUNT(*), IFNULL(SUM(occurrences), 0) FROM t_application_event WHERE message_court LIKE '%refresh event%'"
  + " OR url_ou_ecran LIKE '%ventestats%'";
const VENTES = 'SELECT COUNT(*), IFNULL(MAX(dt_UPDATED), 0) FROM t_preenregistrement';

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  try {
    const evAvant = q(EVENEMENTS);
    const ventesAvant = q(VENTES);
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    const lire = (id) => p.evaluate(async (i) => {
      const r = await fetch('../api/v1/ventestats/' + encodeURIComponent(i), { credentials: 'same-origin' });
      return { status: r.status, corps: await r.text() };
    }, id);

    const absents = ['J28-3-inconnue-' + Date.now(), String(9203361125175042891n + BigInt(Date.now()))];
    for (const id of absents) {
      ok('Identifiant absent de la base : ' + id, q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'") === '0');
      const r = await lire(id);
      let j = {}; try { j = JSON.parse(r.corps); } catch (e) { /* illisible */ }
      ok('Vente absente : HTTP 200, pas d\'erreur 500', r.status === 200, r.status + ' ' + r.corps.slice(0, 160));
      ok('Vente absente : success false, message « Vente introuvable », aucune donnée',
        j.success === false && /introuvable/i.test(j.msg || '') && j.data === undefined, r.corps.slice(0, 200));
    }

    const [id, ref, montant] = q('SELECT lg_PREENREGISTREMENT_ID, str_REF, int_PRICE FROM t_preenregistrement'
      + " WHERE str_STATUT = 'is_Closed' AND str_TYPE_VENTE IS NOT NULL ORDER BY dt_UPDATED DESC LIMIT 1").split('\t');
    const r = await lire(id);
    let j = {}; try { j = JSON.parse(r.corps); } catch (e) { /* illisible */ }
    const d = j.data || {};
    ok('Vente existante : success true', r.status === 200 && j.success === true, r.status + ' success=' + j.success + (j.msg ? ' ' + j.msg : ''));
    ok('Rapprochement vente existante : identifiant, référence et montant = base',
      (d.id || d.lgPREENREGISTREMENTID) === id && d.strREF === ref && Number(d.intPRICE) === Number(montant),
      [d.id || d.lgPREENREGISTREMENTID, d.strREF, d.intPRICE].join(' / ') + ' ; base ' + [id, ref, montant].join(' / '));

    ok('Bilan : aucun événement d\'erreur ajouté au journal support', q(EVENEMENTS) === evAvant, evAvant + ' -> ' + q(EVENEMENTS));
    ok('Bilan : aucune écriture dans les ventes', q(VENTES) === ventesAvant);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
