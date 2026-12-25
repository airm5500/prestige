/* 22/12 : outils des tests des demandes mobiles 86, 87 et 88 : comptes jetables ZZE2E, sessions HTTP, appels en
   parallele. Les routes sont celles des applications ; aucun ecran web ne les appelle. */
const E = require('../outils/poste');
const { execFileSync, execFile } = require('child_process'); // apres poste.js, qui corrige les accents sous Windows
const API = (process.env.BASE || 'http://localhost:8080/prestige') + '/api/';
const sql = (s, a) => execFileSync('mariadb', [...E.MARIADB, '--default-character-set=utf8mb4', E.BASE, ...(a || []), '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 });
/* sur le poste Windows, une lecture du client mariadb revient parfois vide sans erreur (1 sur 100 environ) : chaque
   lecture finit par un temoin ; absent, elle est refaite */
const FIN = '__FIN_LECTURE__';
const q = (s) => {
  for (let i = 0; i < 5; i++) {
    const r = sql(s.replace(/;\s*$/, '') + `; SELECT '${FIN}'`, ['-sN', '--raw']).replace(/\r/g, '').trimEnd();
    if (r.endsWith(FIN)) { return r.slice(0, -FIN.length).trim(); }
  }
  throw new Error('lecture vide cinq fois : ' + s.slice(0, 80));
};
const exec = (s) => sql(s);
/* requete lancee sans attendre (transaction tenue pendant un appel) */
const sqlEnFond = (s) => new Promise((oui, non) => execFile('mariadb', [...E.MARIADB, E.BASE, '-e', s], (e) => (e ? non(e) : oui())));
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
function fin() { const ko = res.filter((x) => !x).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0); }

function retirerComptes(prefixe) {
  exec(`DELETE FROM t_role_user WHERE lg_USER_ID LIKE '${prefixe}%'; DELETE FROM t_event_log WHERE lg_USER_ID LIKE '${prefixe}%'; DELETE FROM t_user WHERE lg_USER_ID LIKE '${prefixe}%';`);
}
/* copie du compte de test (memes droits) sous un nom d'essai */
function creerCompte(id, login, prenom, nom, statut) {
  exec(`INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED, str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID, str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD, int_CONNEXION)
    SELECT '${id}', a.lg_EMPLACEMENT_ID, '${login}', a.str_TYPE, MD5('e2etest'), NOW(), NOW(), '${prenom}', '${nom}', a.lg_Language_ID, a.lg_SKIN_ID, '${statut || 'enable'}', 'Tests e2e', 0, 0 FROM t_user a WHERE a.str_LOGIN = '${E.LOGIN}';
    INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED)
    SELECT '${id}', ru.lg_ROLE_ID, '${id}', NOW() FROM t_role_user ru JOIN t_user a ON a.lg_USER_ID = ru.lg_USER_ID WHERE a.str_LOGIN = '${E.LOGIN}' LIMIT 1;`);
}
async function appeler(cookie, m, u, corps, entetes) {
  const r = await fetch(API + u, { method: m, headers: Object.assign({}, corps === undefined ? {} : { 'Content-Type': 'application/json' }, cookie ? { Cookie: cookie } : {}, entetes || {}),
    body: corps === undefined ? undefined : JSON.stringify(corps) });
  const brut = await r.text(); let j = {}; try { j = JSON.parse(brut) || {}; } catch (e) { /* corps vide */ }
  return { http: r.status, j, brut };
}
async function connexion(login) {
  const r = await fetch(API + 'v1/user/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login, password: 'e2etest' }) });
  const cookie = (r.headers.get('set-cookie') || '').split(';')[0], j = await r.json();
  if (!j.success) { throw new Error('connexion refusée : ' + login + ' ' + JSON.stringify(j).slice(0, 200)); }
  return (m, u, corps, entetes) => appeler(cookie, m, u, corps, entetes);
}
/* generateur a graine fixe */
function hasard(graine) { let a = graine; return (n) => { a = (a * 1103515245 + 12345) & 0x7fffffff; return (a >> 8) % n; }; }
module.exports = { E, API, q, exec, sqlEnFond, ok, fin, retirerComptes, creerCompte, appeler, connexion, hasard };
