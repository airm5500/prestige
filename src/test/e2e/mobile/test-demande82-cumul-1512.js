/* DEMANDE 82 (Prestige Inventaire V3 5.2.0, 15/12) : cumul de quantite de l'inventaire fait par le serveur.
 *
 * Par les routes des terminaux, avec une vraie session, sur un inventaire ouvert du banc (lignes touchees remises a
 * l'identique, parametre remis a sa valeur, cles retirees) :
 *  A. POST v1/inventaire/ligne/quantite
 *     - sans mode : remplace (non-regression des terminaux actuels et de l'ecran de saisie) ;
 *     - mode « ajouter » + cle : ligne jamais comptee = saisie ; ligne a 5 + 3 = 8 ; auteur et date renseignes ;
 *     - meme cle renvoyee : 8 (pas 11), dejaTraite ; meme cle pour une autre saisie : 409 CLE_REUTILISEE ;
 *     - deux saisies simultanees (3 et 4) sur une ligne a 5 : 12 ;
 *     - mode inconnu : 400 MODE_INVALIDE ; « ajouter » sans cle valable : 400 CLE_INVALIDE ; rien d'ecrit ;
 *  B. parametre KEY_INVENTAIRE_CUMUL_QUANTITE : « OUI », « o », « true », « 1 » = cumul ; « 0 », « non », vide = non ;
 *  C. GET v1/user/droits : droitsInventaire.cumulQuantite suit le parametre sans reconnexion ;
 *     POST v1/user/auth : capacites.cumulServeur = true.
 *  Bilan : seules les lignes de l'essai ont change ; une cle enregistree par saisie « ajouter », aucune pour un refus.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const CLE = 'e2e-demande82-cle-';
const PARAM = 'KEY_INVENTAIRE_CUMUL_QUANTITE';

(async () => {
  exec("DELETE FROM t_inventaire_versement WHERE cle LIKE '" + CLE + "%'");
  const paramAvant = q("SELECT IFNULL((SELECT CONCAT('V', IFNULL(str_VALUE, '')) FROM t_parameters WHERE str_KEY = '" + PARAM + "'), 'ABSENT')");
  const INV = q("SELECT i.lg_INVENTAIRE_ID FROM t_inventaire i JOIN t_inventaire_famille f ON f.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID"
    + " WHERE i.str_STATUT = 'enable' GROUP BY i.lg_INVENTAIRE_ID ORDER BY COUNT(*) DESC LIMIT 1");
  const L = q("SELECT CONCAT_WS('|', i.lg_INVENTAIRE_FAMILLE_ID, i.int_NUMBER, IFNULL(i.dt_UPDATED, 'NULL'), IFNULL(i.str_UPDATED_ID, 'NULL'))"
    + " FROM t_inventaire_famille i WHERE i.lg_INVENTAIRE_ID = '" + INV + "' AND i.bool_INVENTAIRE = 1"
    + " AND IFNULL(i.str_STATUT, '') <> 'is_Closed' ORDER BY i.lg_INVENTAIRE_FAMILLE_ID LIMIT 4").split(/\r?\n/).map((l) => l.split('|'));
  const [A, B, C, D] = L;
  const nombre = (l) => q("SELECT int_NUMBER FROM t_inventaire_famille WHERE lg_INVENTAIRE_FAMILLE_ID = '" + l[0] + "'");
  const instantane = () => q("SELECT MD5(GROUP_CONCAT(CONCAT_WS('|', lg_INVENTAIRE_FAMILLE_ID, int_NUMBER, IFNULL(dt_UPDATED, ''), IFNULL(str_UPDATED_ID, ''))"
    + " ORDER BY lg_INVENTAIRE_FAMILLE_ID SEPARATOR ';')) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '" + INV + "'"
    + " AND lg_INVENTAIRE_FAMILLE_ID NOT IN (" + L.map((l) => "'" + l[0] + "'").join(',') + ")");
  const autresAvant = instantane();
  ok('Jeu d\'essai : inventaire ouvert, quatre lignes', L.length === 4, INV);
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1400, height: 900 } });
  const appel = (methode, route, corps) => p.evaluate(async ([m, r, c]) => {
    const o = { method: m, headers: { 'Content-Type': 'application/json' } };
    if (c !== null) o.body = typeof c === 'string' ? c : JSON.stringify(c);
    const x = await fetch('../api/v1/' + r, o); return { s: x.status, j: await x.json().catch(() => null) };
  }, [methode, route, corps === undefined ? null : corps]);
  const saisir = (corps) => appel('POST', 'inventaire/ligne/quantite', corps);
  const param = (v) => exec(v === null ? "DELETE FROM t_parameters WHERE str_KEY = '" + PARAM + "'"
    : "INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + PARAM + "', '" + v + "',"
      + " 'Inventaire : cumul de quantité (produit déjà compté : Remplacer ou Ajouter)', 'CUSTOMER', 'enable', NOW(), NOW())"
      + " ON DUPLICATE KEY UPDATE str_VALUE = '" + v + "'");
  try {
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 40000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    const admin = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");

    /* A. sans mode : remplace */
    exec("UPDATE t_inventaire_famille SET int_NUMBER = 5, dt_UPDATED = NOW() WHERE lg_INVENTAIRE_FAMILLE_ID = '" + A[0] + "'");
    const r0 = await saisir({ lg_INVENTAIRE_FAMILLE_ID: A[0], int_NUMBER: 3 });
    ok('Sans mode : la quantité remplace (5 → 3), réponse inchangée', r0.s === 200 && r0.j.success === 1 && r0.j.int_NUMBER === 3 && nombre(A) === '3', JSON.stringify(r0.j));
    const r0b = await saisir({ lg_INVENTAIRE_FAMILLE_ID: A[0], int_NUMBER: 4, mode: 'remplacer' });
    ok('Mode « remplacer » : la quantité remplace (3 → 4)', r0b.s === 200 && r0b.j.success === 1 && nombre(A) === '4', JSON.stringify(r0b.j));

    /* A. ajouter sur une ligne jamais comptee, puis sur une ligne a 5 */
    exec("UPDATE t_inventaire_famille SET int_NUMBER = 17, dt_UPDATED = NULL WHERE lg_INVENTAIRE_FAMILLE_ID = '" + B[0] + "'");
    const r1 = await saisir({ lg_INVENTAIRE_FAMILLE_ID: B[0], int_NUMBER: 6, mode: 'ajouter', cle: CLE + 'b-0001' });
    ok('Ajouter sur une ligne jamais comptée : 6 (pas 17 + 6)', r1.s === 200 && r1.j.success === 1 && r1.j.quantite === 6 && r1.j.ajoute === 6 && r1.j.dejaTraite === false && nombre(B) === '6', JSON.stringify(r1.j));
    exec("UPDATE t_inventaire_famille SET int_NUMBER = 5, dt_UPDATED = NOW() - INTERVAL 1 HOUR, str_UPDATED_ID = NULL WHERE lg_INVENTAIRE_FAMILLE_ID = '" + C[0] + "'");
    const corps = { lg_INVENTAIRE_FAMILLE_ID: C[0], int_NUMBER: 3, mode: 'ajouter', cle: CLE + 'c-0001' };
    const r2 = await saisir(corps);
    ok('Ajouter 3 sur une ligne à 5 : 8', r2.s === 200 && r2.j.quantite === 8 && r2.j.id === Number(C[0]) && nombre(C) === '8', JSON.stringify(r2.j));
    ok('Auteur et date de saisie renseignés', q("SELECT CONCAT_WS('|', str_UPDATED_ID, dt_UPDATED > NOW() - INTERVAL 5 MINUTE) FROM t_inventaire_famille WHERE lg_INVENTAIRE_FAMILLE_ID = '" + C[0] + "'") === admin + '|1');
    const r3 = await saisir(corps);
    ok('Même clé renvoyée : 8 (pas 11), dejaTraite', r3.s === 200 && r3.j.quantite === 8 && r3.j.dejaTraite === true && nombre(C) === '8', JSON.stringify(r3.j));
    const r4 = await saisir({ ...corps, int_NUMBER: 9 });
    ok('Même clé pour une autre saisie : 409 CLE_REUTILISEE, rien d\'écrit', r4.s === 409 && r4.j.code === 'CLE_REUTILISEE' && nombre(C) === '8', r4.s + ' ' + JSON.stringify(r4.j));

    /* A. deux terminaux en meme temps */
    exec("UPDATE t_inventaire_famille SET int_NUMBER = 5, dt_UPDATED = NOW() WHERE lg_INVENTAIRE_FAMILLE_ID = '" + D[0] + "'");
    const [x, y] = await Promise.all([saisir({ lg_INVENTAIRE_FAMILLE_ID: D[0], int_NUMBER: 3, mode: 'ajouter', cle: CLE + 'd-0001' }),
      saisir({ lg_INVENTAIRE_FAMILLE_ID: D[0], int_NUMBER: 4, mode: 'ajouter', cle: CLE + 'd-0002' })]);
    ok('Deux saisies simultanées (3 et 4) sur une ligne à 5 : 12', x.s === 200 && y.s === 200 && nombre(D) === '12' && Math.max(x.j.quantite, y.j.quantite) === 12 && [8, 9].includes(Math.min(x.j.quantite, y.j.quantite)), nombre(D) + ' ' + JSON.stringify([x.j, y.j]));

    /* A. refus */
    const avantRefus = nombre(D);
    const m1 = await saisir({ lg_INVENTAIRE_FAMILLE_ID: D[0], int_NUMBER: 1, mode: 'multiplier', cle: CLE + 'd-0003' });
    ok('Mode inconnu : 400 MODE_INVALIDE, rien d\'écrit', m1.s === 400 && m1.j.code === 'MODE_INVALIDE' && nombre(D) === avantRefus, m1.s + ' ' + JSON.stringify(m1.j));
    const m2 = await saisir({ lg_INVENTAIRE_FAMILLE_ID: D[0], int_NUMBER: 1, mode: 'ajouter' });
    const m3 = await saisir({ lg_INVENTAIRE_FAMILLE_ID: D[0], int_NUMBER: 1, mode: 'ajouter', cle: 'court' });
    ok('Ajouter sans clé ou avec une clé trop courte : 400 CLE_INVALIDE, rien d\'écrit', m2.s === 400 && m2.j.code === 'CLE_INVALIDE' && m3.s === 400 && m3.j.code === 'CLE_INVALIDE' && nombre(D) === avantRefus, JSON.stringify([m2, m3]));
    const m4 = await saisir({ lg_INVENTAIRE_FAMILLE_ID: D[0], int_NUMBER: -2, mode: 'ajouter', cle: CLE + 'd-0004' });
    ok('Quantité négative : refusée, rien d\'écrit', m4.j && m4.j.success === 0 && nombre(D) === avantRefus, JSON.stringify(m4.j));

    /* B et C : parametre tolerant, relu sans reconnexion */
    const lecture = async () => { const r = await appel('GET', 'user/droits'); return r.j && r.j.droitsInventaire ? r.j.droitsInventaire.cumulQuantite : 'absent'; };
    const vus = {};
    for (const v of ['OUI', 'o', 'true', '1', ' Yes ', '0', 'non', '']) { param(v); vus[JSON.stringify(v)] = await lecture(); }
    param(null); vus.absent = await lecture();
    ok('GET user/droits : cumulQuantite suit le paramètre sans reconnexion (OUI, o, true, 1, Yes = oui ; 0, non, vide, absent = non)',
      vus['"OUI"'] === true && vus['"o"'] === true && vus['"true"'] === true && vus['"1"'] === true && vus['" Yes "'] === true
      && vus['"0"'] === false && vus['"non"'] === false && vus['""'] === false && vus.absent === false, JSON.stringify(vus));
    const dr = await appel('GET', 'user/droits');
    ok('GET user/droits : droitsInventaire a la forme de la connexion, la liste des droits reste', dr.j && dr.j.droitsInventaire
      && Object.keys(dr.j.droitsInventaire).sort().join() === 'creerInventaire,cumulQuantite,voirDejaCompte,voirStockTheorique' && Array.isArray(dr.j.droits), JSON.stringify(dr.j).slice(0, 300));
    param('OUI');
    const au = await appel('POST', 'user/auth', { login: ENV_E2E.LOGIN, password: 'e2etest' });
    ok('POST user/auth : capacites.cumulServeur = true, droits.cumulQuantite = true pour « OUI »', au.s === 200 && au.j.capacites && au.j.capacites.cumulServeur === true && au.j.droits.cumulQuantite === true, JSON.stringify((au.j || {}).capacites) + ' ' + JSON.stringify((au.j || {}).droits));

    /* bilan */
    ok('Bilan : les autres lignes de l\'inventaire n\'ont pas bougé', instantane() === autresAvant);
    ok('Bilan : une clé par saisie « ajouter » acceptée (4), aucune pour les refus', q("SELECT GROUP_CONCAT(cle ORDER BY cle) FROM t_inventaire_versement WHERE cle LIKE '" + CLE + "%'")
      === [CLE + 'b-0001', CLE + 'c-0001', CLE + 'd-0001', CLE + 'd-0002'].sort().join(','), q("SELECT GROUP_CONCAT(cle ORDER BY cle) FROM t_inventaire_versement WHERE cle LIKE '" + CLE + "%'"));
  } catch (e) {
    ok('Parcours sans exception', false, e.message);
  } finally {
    await b.close();
    L.forEach(([id, n, dt, u]) => exec("UPDATE t_inventaire_famille SET int_NUMBER = " + n + ", dt_UPDATED = " + (dt === 'NULL' ? 'NULL' : "'" + dt + "'")
      + ", str_UPDATED_ID = " + (u === 'NULL' ? 'NULL' : "'" + u + "'") + " WHERE lg_INVENTAIRE_FAMILLE_ID = '" + id + "'"));
    exec("DELETE FROM t_inventaire_versement WHERE cle LIKE '" + CLE + "%'");
    if (paramAvant === 'ABSENT') param(null); else param(paramAvant.slice(1).replace(/'/g, "''"));
    const paramApres = q("SELECT IFNULL((SELECT CONCAT('V', IFNULL(str_VALUE, '')) FROM t_parameters WHERE str_KEY = '" + PARAM + "'), 'ABSENT')");
    ok('Lignes remises à l\'identique, clés retirées, paramètre remis', L.every(([id, n, dt, u]) => q("SELECT CONCAT_WS('|', int_NUMBER, IFNULL(dt_UPDATED, 'NULL'), IFNULL(str_UPDATED_ID, 'NULL')) FROM t_inventaire_famille WHERE lg_INVENTAIRE_FAMILLE_ID = '" + id + "'") === [n, dt, u].join('|'))
      && q("SELECT COUNT(*) FROM t_inventaire_versement WHERE cle LIKE '" + CLE + "%'") === '0' && paramApres === paramAvant, paramAvant + ' / ' + paramApres);
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
