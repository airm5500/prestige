/* REGULARISATION A DATE PASSEE : profils autorises (demande du 17/12/2026).
 *
 * Avant : seul le super administrateur ouvrait ou refermait la regularisation. Demande : l'administrateur et le
 * pharmacien aussi ; tous les autres profils restent refuses (403), refus trace. Chaque ouverture et fermeture est
 * tracee avec l'utilisateur, son profil et le poste.
 *
 * Cinq navigateurs, chacun connecte avec un compte d'essai a un profil reel de la base : super administrateur,
 * administrateur, pharmacien (acceptes), caisse et pharmacien assistant (refuses). Chaque profil accepte ouvre puis
 * referme ; les refuses tentent d'ouvrir et de refermer pendant qu'elle est ouverte. Bilan : les traces creees sont
 * exactement celles attendues (evenement, utilisateur, poste, profil), ni plus ni moins.
 * Nettoyage : seules les traces des comptes d'essai (E2E-RP-*) et ces comptes sont retires ; la regularisation est
 * toujours refermee.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const vues = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const MDP = 'E2e-Regul-8';
/* [identifiant, login, profil en base, accepte] */
const COMPTES = [
  ['E2E-RP-SA', 'e2e-rp-super', 'Super Administrateur', true],
  ['E2E-RP-AD', 'e2e-rp-admin', 'Administrateur', true],
  ['E2E-RP-PH', 'e2e-rp-pharma', 'Pharmacien', true],
  ['E2E-RP-CA', 'e2e-rp-caisse', 'Caisse/Commande/Stock', false],
  ['E2E-RP-PA', 'e2e-rp-assist', 'Pharmacien Assistant', false],
  /* relecture Codex : plusieurs profils, le profil qui donne le droit n'est pas le premier ; c'est lui qui est trace */
  ['E2E-RP-M1', 'e2e-rp-multi1', 'Vendeur+Pharmacien', true],
  ['E2E-RP-M2', 'e2e-rp-multi2', 'Vendeur+Super Administrateur', true],
];
const PROFIL_TRACE = (role) => role.split('+').pop();
const T0 = Number(q('SELECT IFNULL(MAX(id), 0) FROM horloge_trace'));
const nosTraces = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', evenement, utilisateur_id, IF(IFNULL(poste, '') = '', 'sans-poste', 'poste'), IFNULL(detail, '-')) ORDER BY id SEPARATOR ' ; '), '')"
  + ' FROM horloge_trace WHERE id > ' + T0 + " AND utilisateur_id LIKE 'E2E-RP-%' AND evenement LIKE 'REGULARISATION%'");
const regul = () => q("SELECT CONCAT_WS('|', regularisation, IFNULL(regularisation_par, '-')) FROM horloge_repere WHERE id = 1").split('|');

function nettoyer() {
  q("UPDATE horloge_repere SET regularisation = 0, regularisation_ouverture_ms = NULL, regularisation_par = NULL WHERE id = 1 AND (regularisation_par LIKE 'E2E-RP-%' OR regularisation = 0);"
    + ' DELETE FROM horloge_trace WHERE id > ' + T0 + " AND utilisateur_id LIKE 'E2E-RP-%';"
    + " DELETE FROM t_role_user WHERE lg_USER_ID LIKE 'E2E-RP-%'; DELETE FROM t_event_log WHERE lg_USER_ID LIKE 'E2E-RP-%'; DELETE FROM t_user WHERE lg_USER_ID LIKE 'E2E-RP-%'");
}

async function poste(login) {
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  await vues.connexion(p, login, MDP);
  const post = (u) => p.evaluate(async (uu) => { const r = await fetch(uu, { method: 'POST' }); const t = await r.text();
    let j; try { j = JSON.parse(t); } catch (e) { j = { brut: t.slice(0, 300) }; } j.http = r.status; return j; }, u);
  return { b, p, post, erreurs };
}

(async () => {
  const etat0 = regul();
  if (etat0[0] !== '0') {
    ok('Précondition : régularisation fermée avant le test', false, etat0.join('|'));
    process.exit(1);
  }
  nettoyer();
  for (const [id, login, role] of COMPTES) {
    q("INSERT INTO t_user (lg_USER_ID, str_LOGIN, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_FUNCTION, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, int_CONNEXION)"
      + " VALUES ('" + id + "', '" + login + "', MD5('" + MDP + "'), 'E2E', '" + id + "', 'Essai', 'enable', '1', NOW(), 0)");
    role.split('+').forEach((r, k) => q("INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) SELECT '" + id + '-' + k + "', lg_ROLE_ID, '" + id + "', NOW() - INTERVAL " + (10 - k) + " MINUTE FROM t_role WHERE str_NAME = '" + r + "' AND str_STATUT = 'enable' LIMIT 1"));
  }
  const postes = {};
  const attendu = [];
  try {
    ok('Préparation : sept comptes d\'essai (dont deux à deux profils), avec leurs profils réels', q("SELECT COUNT(*) FROM t_role_user WHERE lg_USER_ID LIKE 'E2E-RP-%'") === '9');
    for (const [id, login] of COMPTES) { postes[id] = await poste(login); }

    for (const [id, , role, accepte] of COMPTES.filter((c) => c[3])) {
      const r1 = await postes[id].post('../api/v1/horloge/regularisation/1');
      const e1 = regul();
      ok(role + ' : ouverture acceptée, à son nom', r1.http === 200 && r1.success === true && e1[0] === '1' && e1[1] === id, JSON.stringify(r1) + ' ' + e1.join('|'));
      attendu.push('REGULARISATION_OUVERTE/' + id + '/poste/profil : ' + PROFIL_TRACE(role));
      /* pendant qu'elle est ouverte, les profils refuses ne peuvent pas la refermer */
      for (const [rid, , rrole] of COMPTES.filter((c) => !c[3])) {
        const rr = await postes[rid].post('../api/v1/horloge/regularisation/0');
        ok(rrole + ' : fermeture refusée (403) pendant l\'ouverture par ' + role + ', elle reste ouverte', rr.http === 403 && rr.interdit === true && regul()[0] === '1', JSON.stringify(rr));
        attendu.push('REGULARISATION_REFUSEE/' + rid + '/poste/fermeture demandée par le profil ' + rrole + ' (non autorisé)');
      }
      const r2 = await postes[id].post('../api/v1/horloge/regularisation/0');
      const e2 = regul();
      ok(role + ' : fermeture acceptée', r2.http === 200 && r2.success === true && e2[0] === '0' && e2[1] === '-', JSON.stringify(r2) + ' ' + e2.join('|'));
      attendu.push('REGULARISATION_FERMEE_MANUELLEMENT/' + id + '/poste/profil : ' + PROFIL_TRACE(role));
      void accepte;
    }
    for (const [id, , role] of COMPTES.filter((c) => !c[3])) {
      const r = await postes[id].post('../api/v1/horloge/regularisation/1');
      ok(role + ' : ouverture refusée (403), elle reste fermée', r.http === 403 && r.interdit === true && regul()[0] === '0', JSON.stringify(r));
      attendu.push('REGULARISATION_REFUSEE/' + id + '/poste/ouverture demandée par le profil ' + role + ' (non autorisé)');
    }
    const t = nosTraces();
    ok('Bilan des traces : chaque ouverture, fermeture et refus, avec utilisateur, poste et profil — ni plus ni moins', t === attendu.join(' ; '),
      '\n  obtenu  : ' + t + '\n  attendu : ' + attendu.join(' ; '));
    ok('Aucune erreur JavaScript', Object.values(postes).every((s) => s.erreurs.length === 0), Object.values(postes).map((s) => s.erreurs.join(' | ')).join(' || '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    for (const s of Object.values(postes)) { await s.b.close().catch(() => {}); }
    nettoyer();
    ok('Nettoyage : régularisation refermée, traces et comptes d\'essai retirés', regul()[0] === '0'
      && q('SELECT COUNT(*) FROM horloge_trace WHERE id > ' + T0 + " AND utilisateur_id LIKE 'E2E-RP-%'") === '0'
      && q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID LIKE 'E2E-RP-%'") === '0');
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' contrôles réussis');
    process.exit(ko ? 1 : 0);
  }
})();
