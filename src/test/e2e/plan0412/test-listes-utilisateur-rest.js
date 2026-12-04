/* PLAN DU 04/12, POINT 7 : listes « Profil » et « Lieu de travail » de la fenetre « Ajouter Utilisateur » en REST.
 * Test de rapprochement JSP / REST / base, ligne par ligne :
 *   - Profil : webservices/sm_user/role/ws_data.jsp  <->  api/v1/utilisateurs/profils  <->  t_role ;
 *   - Lieu de travail : webservices/configmanagement/emplacement/ws_data.jsp?lg_TYPEDEPOT_ID=2
 *                       <->  api/v1/utilisateurs/lieux-travail?lg_TYPEDEPOT_ID=2  <->  t_emplacement.
 * Memes lignes, meme ordre, memes champs (tous ceux de la JSP), meme total, pour trois personnes connectees (les
 * exclusions de profils dependent du profil actif) : administrateur (e2e), super administrateur (e2e-sa) et une
 * caissiere d'essai ZZE2E. Recherches variees (vide, « Ca », « ZZE2E », sans resultat), page 2.
 * Jeu d'essai ZZE2E, retire a la fin : un profil actif, un profil desactive (absent partout) ; emplacements de depot
 * extension actifs (deux, pour l'ordre par nom), desactive, de type depot agree (hors filtre), sans aucun libelle
 * (exclu par la JSP : ses quatre colonnes de recherche sont nulles) ; l'officine (id 1) reste exclue.
 * Sans session : la REST repond « deconnecte », sans liste.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, BASE } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const lignes = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };

const P = 'ZZE2E-P0412-';
const U_CAISSE = 'ZZE2E-U0412-CAISSE', LOGIN_CAISSE = 'zze2e-caisse-0412';
/* la connexion de la caissiere d'essai ecrit son journal (t_event_log) et sa session (t_session_utilisateur) */
const nettoyer = () => q(`DELETE FROM t_event_log WHERE lg_USER_ID = '${U_CAISSE}';
  DELETE FROM t_session_utilisateur WHERE lg_USER_ID = '${U_CAISSE}';
  DELETE FROM t_role_user WHERE lg_USER_ID = '${U_CAISSE}';
  DELETE FROM t_user WHERE lg_USER_ID = '${U_CAISSE}';
  DELETE FROM t_role WHERE lg_ROLE_ID LIKE '${P}%';
  DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID LIKE '${P}%';`);

(async () => {
  nettoyer();
  const avant = q("SELECT CONCAT((SELECT COUNT(*) FROM t_role), '/', (SELECT COUNT(*) FROM t_emplacement), '/', (SELECT COUNT(*) FROM t_user), '/', (SELECT COUNT(*) FROM t_role_user))");
  const compte = q("SELECT lg_COMPTE_CLIENT_ID FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '1'");
  const emp = (id, nom, desc, statut, type) => `('${P}${id}', '${compte}', ${nom === null ? 'NULL' : `'${nom}'`}, ${desc === null ? 'NULL' : `'${desc}'`}, ${desc === null ? 'NULL' : "'Abidjan'"}, NULL, NULL, NULL, NOW(), NOW(), '${statut}', '${type}', ${id === 'E1' ? 1 : 0})`;
  q(`INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES
      ('${P}R1', 'ZZE2E profil actif', 'ZZE2E profil activé à l''essai', 'CUSTOMER', 'enable', NOW(), NOW()),
      ('${P}R2', 'ZZE2E profil desactive', 'ZZE2E profil desactive', 'CUSTOMER', 'disable', NOW(), NOW());
    INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME, str_PHONE, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION) VALUES
      ${emp('E1', 'ZZE2E Depot B', 'ZZE2E depot extension B', 'enable', '2')},
      ${emp('E2', 'ZZE2E Depot A', 'ZZE2E depot extension A', 'enable', '2')},
      ${emp('E3', 'ZZE2E Depot desactive', 'ZZE2E depot desactive', 'disable', '2')},
      ${emp('E4', 'ZZE2E Depot agree', 'ZZE2E depot agree', 'enable', '1')},
      ${emp('E5', 'ZZE2E Depot sans libelle', null, 'enable', '2')};
    INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED, str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID, str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD)
      SELECT '${U_CAISSE}', '1', '${LOGIN_CAISSE}', a.str_TYPE, MD5('e2etest'), NOW(), NOW(), 'ZZE2E', 'Caisse', a.lg_Language_ID, a.lg_SKIN_ID, 'enable', 'Tests e2e', 0 FROM t_user a WHERE a.str_LOGIN = 'admin';
    INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED)
      SELECT '${U_CAISSE}', lg_ROLE_ID, '${U_CAISSE}', NOW(), NOW() FROM t_role WHERE str_NAME = 'Caissiere' AND str_STATUT = 'enable' LIMIT 1;`);

  /* attendu en base : profils actifs par designation, moins les profils marques selon le profil connecte */
  const marques = (noms) => lignes(`SELECT DISTINCT rp.lg_ROLE_ID FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
      WHERE p.str_STATUT = 'enable' AND p.str_NAME IN (${noms.map((n) => `'${n}'`).join(',')})`).map((l) => l[0]);
  const SA = marques(['P_PROFIL_SUPER_ADMIN']), ADM = marques(['P_PROFIL_SUPER_ADMIN', 'P_PROFIL_ADMIN']);
  const roleActif = (login) => q(`SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID JOIN t_role r ON r.lg_ROLE_ID = ru.lg_ROLE_ID
      WHERE u.str_LOGIN = '${login}' AND u.str_STATUT = 'enable' AND r.str_STATUT = 'enable' LIMIT 1`);
  const profilsBase = (login, recherche) => {
    const r = roleActif(login), exclus = SA.includes(r) ? [] : (ADM.includes(r) ? SA : ADM);
    const like = (recherche || '') + '%';
    return lignes(`SELECT lg_ROLE_ID, CONCAT(str_NAME, '|', IFNULL(str_DESIGNATION, '')) FROM t_role WHERE str_STATUT = 'enable' AND (str_NAME LIKE '${like}' OR str_DESIGNATION LIKE '${like}')
        ${exclus.length ? `AND lg_ROLE_ID NOT IN (${exclus.map((x) => `'${x}'`).join(',')})` : ''} ORDER BY str_DESIGNATION`).map((l) => l[0] + '|' + l[1]);
  };
  const lieuxBase = (recherche) => {
    const like = (recherche || '') + '%';
    return lignes(`SELECT t.lg_EMPLACEMENT_ID, t.str_NAME FROM t_emplacement t JOIN t_typedepot d ON d.lg_TYPEDEPOT_ID = t.lg_TYPEDEPOT_ID
        WHERE (t.str_DESCRIPTION LIKE '${like}' OR t.str_FIRST_NAME LIKE '${like}' OR t.str_LOCALITE LIKE '${like}' OR t.str_LAST_NAME LIKE '${like}')
        AND t.lg_EMPLACEMENT_ID NOT LIKE '1' AND t.str_STATUT = 'enable' AND t.lg_TYPEDEPOT_ID = '2' ORDER BY t.str_NAME`).map((l) => l[0] + '|' + l[1]);
  };

  const b = await ENV_E2E.lancer(chromium);
  try {
    /* sans session */
    const anon = await (await b.newContext()).newPage();
    for (const route of ['profils', 'lieux-travail?lg_TYPEDEPOT_ID=2']) {
      const r = await anon.request.get(BASE + '/api/v1/utilisateurs/' + route);
      const t = await r.text();
      ok('Sans session : ' + route.split('?')[0] + ' ne donne aucune liste', !/"results"\s*:\s*\[\s*\{/.test(t), r.status() + ' ' + t.slice(0, 120));
    }

    for (const [login, nom] of [[ENV_E2E.LOGIN, 'administrateur'], [ENV_E2E.LOGIN_SUPPORT, 'super administrateur'], [LOGIN_CAISSE, 'caissière ZZE2E']]) {
      const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
      await connexion(p, login, 'e2etest');
      /* chaque reponse decodee avec son propre encodage : la JSP ecrit en ISO-8859-1 sans l'annoncer (ExtJS, qui lit en
         UTF-8, y voyait « � » a la place des accents de str_DESIGNATION) ; la REST ecrit en UTF-8 */
      const lire = (url) => p.evaluate((u) => fetch(u, { credentials: 'same-origin' }).then((r) => r.arrayBuffer())
        .then((b) => new TextDecoder(/\.jsp/.test(u) ? 'iso-8859-1' : 'utf-8').decode(b)), url);
      const entete = await p.evaluate(() => fetch('../api/v1/utilisateurs/profils?start=0', { credentials: 'same-origin' }).then((r) => r.headers.get('content-type')));
      ok(`${nom} — REST : réponse JSON`, /application\/json/i.test(entete || ''), entete);
      const accent = await p.evaluate(() => fetch('../api/v1/utilisateurs/profils?start=0&query=ZZE2E', { credentials: 'same-origin' }).then((r) => r.json()));
      ok(`${nom} — REST : accents lus correctement par le navigateur (« ZZE2E profil activé à l'essai »)`,
        (accent.results || []).some((x) => x.str_DESIGNATION === "ZZE2E profil activé à l'essai"), JSON.stringify((accent.results || []).map((x) => x.str_DESIGNATION)));
      /* la JSP ecrit des commentaires HTML avant « ({...}) » (ExtJS les passe par eval) */
      const json = (t) => { const s = t.replace(/<!--[\s\S]*?-->/g, '').trim().replace(/^\(/, '').replace(/\)$/, ''); try { return JSON.parse(s); } catch (e) { return { erreur: t.slice(0, 200) }; } };
      const comparer = (libelle, jsp, rest, base, cle) => {
        const J = json(jsp), R = json(rest);
        ok(`${nom} — ${libelle} : JSON lisible des deux côtés`, Array.isArray(J.results) && Array.isArray(R.results), (J.erreur || '') + ' ' + (R.erreur || ''));
        if (!Array.isArray(J.results) || !Array.isArray(R.results)) { return; }
        ok(`${nom} — ${libelle} : même total (${String(J.total).trim()})`, Number(String(J.total).trim()) === Number(R.total), J.total + ' / ' + R.total);
        ok(`${nom} — ${libelle} : même nombre de lignes (${J.results.length})`, J.results.length === R.results.length, J.results.length + ' / ' + R.results.length);
        const ecarts = [];
        J.results.forEach((l, i) => {
          const r = R.results[i] || {};
          const champs = Array.from(new Set(Object.keys(l).concat(Object.keys(r))));
          champs.forEach((c) => { if (JSON.stringify(l[c]) !== JSON.stringify(r[c])) { ecarts.push(`ligne ${i + 1} ${c}`); } });
        });
        ok(`${nom} — ${libelle} : JSP = REST ligne par ligne, tous les champs`, ecarts.length === 0, ecarts.slice(0, 6).join(' ; '));
        if (base) {
          /* profils : identifiant, libelle et designation (accents compris) ; lieux : identifiant et nom */
          const vus = R.results.map((x) => x[cle] + '|' + x.str_NAME + (cle === 'lg_ROLE_ID' ? '|' + (x.str_DESIGNATION || '') : ''));
          ok(`${nom} — ${libelle} : REST = base, même ordre`, JSON.stringify(vus) === JSON.stringify(base.slice(0, 20)) && Number(R.total) === base.length,
            vus.length + ' / ' + base.length + ' ' + vus.filter((v, i) => v !== base[i]).slice(0, 3).join(' ; '));
        }
      };
      for (const recherche of ['', 'Ca', 'ZZE2E', 'XQZW']) {
        const qs = 'start=0&limit=20&page=1&query=' + encodeURIComponent(recherche);
        comparer('Profil « ' + recherche + ' »', await lire('../webservices/sm_user/role/ws_data.jsp?' + qs),
          await lire('../api/v1/utilisateurs/profils?' + qs), profilsBase(login, recherche), 'lg_ROLE_ID');
        comparer('Lieu de travail « ' + recherche + ' »', await lire('../webservices/configmanagement/emplacement/ws_data.jsp?lg_TYPEDEPOT_ID=2&' + qs),
          await lire('../api/v1/utilisateurs/lieux-travail?lg_TYPEDEPOT_ID=2&' + qs), lieuxBase(recherche), 'lg_EMPLACEMENT_ID');
      }
      const qs2 = 'start=20&limit=20&page=2&query=';
      comparer('Profil page 2', await lire('../webservices/sm_user/role/ws_data.jsp?' + qs2), await lire('../api/v1/utilisateurs/profils?' + qs2), null);
      comparer('Lieu de travail page 2', await lire('../webservices/configmanagement/emplacement/ws_data.jsp?lg_TYPEDEPOT_ID=2&' + qs2),
        await lire('../api/v1/utilisateurs/lieux-travail?lg_TYPEDEPOT_ID=2&' + qs2), null);

      /* cas cibles du jeu d'essai, sur la reponse REST */
      const R = json(await lire('../api/v1/utilisateurs/profils?start=0&limit=20&query='));
      const ids = (R.results || []).map((x) => x.lg_ROLE_ID);
      ok(`${nom} — Profil : profil ZZE2E actif présent, profil désactivé absent`, ids.includes(P + 'R1') && !ids.includes(P + 'R2'), ids.length);
      const L = json(await lire('../api/v1/utilisateurs/lieux-travail?lg_TYPEDEPOT_ID=2&start=0&limit=20&query='));
      const li = (L.results || []).map((x) => x.lg_EMPLACEMENT_ID);
      ok(`${nom} — Lieu : dépôts A puis B, ni désactivé, ni dépôt agréé, ni sans libellé, ni officine`,
        li.indexOf(P + 'E2') >= 0 && li.indexOf(P + 'E2') < li.indexOf(P + 'E1') && !li.includes(P + 'E3') && !li.includes(P + 'E4') && !li.includes(P + 'E5') && !li.includes('1'), li.join(','));
      await p.context().close();
    }
  } catch (e) {
    ok('Déroulement du test', false, e.stack || e);
  } finally {
    await b.close();
    nettoyer();
    const apres = q("SELECT CONCAT((SELECT COUNT(*) FROM t_role), '/', (SELECT COUNT(*) FROM t_emplacement), '/', (SELECT COUNT(*) FROM t_user), '/', (SELECT COUNT(*) FROM t_role_user))");
    ok('Jeu d\'essai retiré : profils, emplacements, utilisateurs et liens comme avant', apres === avant, avant + ' -> ' + apres);
    const k = res.filter((x) => x.c).length;
    console.log('\n' + k + '/' + res.length + (k === res.length ? ' OK' : ' ECHEC'));
    process.exit(k === res.length ? 0 : 1);
  }
})();
