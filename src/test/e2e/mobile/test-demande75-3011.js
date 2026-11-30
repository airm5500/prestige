/* DEMANDE 75 DES APPLICATIONS (30/11) : reglages du controle des BL et de l'inventaire definis sur le serveur.
 *
 * Partie A (Prestige Mobile 5.7.0, PrestigePOS 1.20.0), par les routes du mobile avec une vraie session (v1/user/auth) :
 *  - GET v1/reception/parametres : comparaisonStockBl = MACHINE pour KEY_BL_COMPARAISON_STOCK = 1 (et « 1 » entoure
 *    d'espaces), THEORIQUE pour 0, vide, 2, texte et parametre absent ; controleBlCentralise = true ; les champs
 *    d'avant inchanges ;
 *  - migration 7.6.50 : chaque role des menus de reception / pointage des BL (et pharmacien, administrateurs) a les deux
 *    droits, aucun autre role ; meme regle pour les deux droits d'inventaire ; chaque privilege cree une seule fois ;
 *  - POST v1/commande/item/checked-quantities (P_BL_MODIFIER_CONTROLE_LIVRAISON) et
 *    POST v1/commande/bon/items/checked-quantities (P_BL_MODIFIER_POINTAGE) : 202 avec le droit et quantite en base
 *    (0, 1, 7, 35), 403 sans lui avec le message exact et la quantite inchangee, 401 sans session ; chaque droit ne
 *    garde que sa route ;
 *  - GET v1/user/droits liste les deux droits quand le profil les a, plus quand ils sont retires.
 * Partie B (Prestige Inventaire V3) :
 *  - POST v1/user/auth : droits.{creerInventaire, voirStockTheorique, voirDejaCompte, cumulQuantite} selon le profil et
 *    KEY_INVENTAIRE_CUMUL_QUANTITE (0 et 1) ;
 *  - lectures des lignes (7 routes ws/inventaires/details*) : rapprochement quantiteInitiale = int_NUMBER_INIT et
 *    quantiteSaisie = int_NUMBER en base avec les droits ; sans un droit, son champ est absent, les autres identiques.
 * Bilan : droits du role, parametres et lignes remis a l'identique (CHECKSUM des tables avant / apres).
 * Lancement seul : node src/test/e2e/mobile/test-demande75-3011.js
 */
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const API = (process.env.BASE || 'http://localhost:8080/prestige') + '/api/';
const sqlv = (v) => (v === 'NULL' ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const EMPREINTE = () => q('CHECKSUM TABLE t_role_privelege, t_parameters, t_order_detail, t_bon_livraison_detail, t_inventaire_famille')
  .split('\n').map((l) => l.split('\t')[1]).join(',');

const BL_DROITS = ['P_BL_MODIFIER_CONTROLE_LIVRAISON', 'P_BL_MODIFIER_POINTAGE'];
const INV_DROITS = ['P_INVENTAIRE_VOIR_STOCK_THEORIQUE', 'P_INVENTAIRE_VOIR_DEJA_COMPTE'];
const ADMINS = "'Pharmacien', 'Administrateur', 'Super Administrateur', 'SYSTEM_USER'";
const MENUS_BL = "'P_BL_MOBILE_SCANNER', 'P_SM_BL', 'P_SM_COMMANDE_PROCESS', 'P_SM_FAMILLE', 'P_SM_ETAT_STOCK', 'P_ENTREE_EN_STOCK', 'P_SM_POINTAGE_BL', 'P_SM_PRESAISIE_BL'";
const MENUS_INV = "'P_SM_INVENTAIRE', 'P_SM_ECART_INVENTAIRE', 'P_CREER_INVENTAIRE', 'P_CLOTURER_INVENTAIRE', 'P_SHOW_INVENTAIRE'";

const ROLE = q(`SELECT ru.lg_ROLE_ID FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}' LIMIT 1`);
/* lignes de droits du role du compte d'essai, gardees telles quelles pour les remettre */
const DROITS_ROLE = q(`SELECT CONCAT_WS('|', rp.lg_ROLE_PRIVILEGE, rp.lg_ROLE_ID, rp.lg_PRIVILEGE_ID, IFNULL(rp.dt_CREATED, 'NULL'), IFNULL(rp.dt_UPDATED, 'NULL'), p.str_NAME)
  FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
  WHERE rp.lg_ROLE_ID = '${ROLE}' AND p.str_NAME IN ('${BL_DROITS.concat(INV_DROITS).join("','")}')`).split('\n').filter(Boolean).map((l) => l.split('|'));
const retirer = (noms) => q(`DELETE rp FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
  WHERE rp.lg_ROLE_ID = '${ROLE}' AND p.str_NAME IN ('${noms.join("','")}')`);
const rendreDroits = () => {
  retirer(BL_DROITS.concat(INV_DROITS));
  for (const [id, r, p, c, u] of DROITS_ROLE) {
    q(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES (${sqlv(id)}, ${sqlv(r)}, ${sqlv(p)}, ${sqlv(c)}, ${sqlv(u)})`);
  }
};
/* parametres d'avant (ligne complete), pour les remettre */
const PARAM = (k) => q(`SELECT CONCAT_WS('|', str_KEY, IFNULL(str_VALUE, 'NULL'), IFNULL(str_DESCRIPTION, 'NULL'), IFNULL(str_TYPE, 'NULL'), IFNULL(str_STATUT, 'NULL'), IFNULL(dt_CREATED, 'NULL'), IFNULL(dt_UPDATED, 'NULL')) FROM t_parameters WHERE str_KEY = '${k}'`).split('|');
const P_BL = PARAM('KEY_BL_COMPARAISON_STOCK');
const P_CUMUL = PARAM('KEY_INVENTAIRE_CUMUL_QUANTITE');
/* remise de la valeur seule (libelle accentue jamais passe en ligne de commande : le client MariaDB de Windows le
   refuse) ; « parametre absent » = cle renommee le temps d'un appel, puis rendue */
const ABSENT = 'ZZ_E2E_D75_ABSENT';
const remettreParam = (p) => {
  q(`UPDATE t_parameters SET str_KEY = '${p[0]}' WHERE str_KEY = '${ABSENT}' AND NOT EXISTS (SELECT 1 FROM (SELECT str_KEY FROM t_parameters WHERE str_KEY = '${p[0]}') x)`);
  q(`UPDATE t_parameters SET str_VALUE = ${sqlv(p[1])}, str_TYPE = ${sqlv(p[3])}, str_STATUT = ${sqlv(p[4])}, dt_UPDATED = ${sqlv(p[6])} WHERE str_KEY = '${p[0]}'`);
};
const valeur = (k, v) => q(`UPDATE t_parameters SET str_VALUE = ${sqlv(v)} WHERE str_KEY = '${k}'`);

/* une ligne de commande et une ligne de BL, etat de controle garde pour le remettre */
const OD = q(`SELECT CONCAT_WS('|', lg_ORDERDETAIL_ID, IFNULL(checked, 'NULL'), IFNULL(quantite_controle, 'NULL')) FROM t_order_detail ORDER BY dt_CREATED DESC LIMIT 1`).split('|');
const BD = q(`SELECT CONCAT_WS('|', lg_BON_LIVRAISON_DETAIL, IFNULL(checked, 'NULL'), IFNULL(quantite_controle, 'NULL'), IFNULL(dt_CONTROLE, 'NULL'), IFNULL(lg_CONTROLE_USER, 'NULL'))
  FROM t_bon_livraison_detail ORDER BY dt_CREATED DESC LIMIT 1`).split('|');
const remettreLignes = () => {
  q(`UPDATE t_order_detail SET checked = ${sqlv(OD[1])}, quantite_controle = ${sqlv(OD[2])} WHERE lg_ORDERDETAIL_ID = '${OD[0]}'`);
  q(`UPDATE t_bon_livraison_detail SET checked = ${sqlv(BD[1])}, quantite_controle = ${sqlv(BD[2])}, dt_CONTROLE = ${sqlv(BD[3])}, lg_CONTROLE_USER = ${sqlv(BD[4])} WHERE lg_BON_LIVRAISON_DETAIL = '${BD[0]}'`);
};
const qteOD = () => q(`SELECT IFNULL(quantite_controle, 'NULL') FROM t_order_detail WHERE lg_ORDERDETAIL_ID = '${OD[0]}'`);
const qteBD = () => q(`SELECT IFNULL(quantite_controle, 'NULL') FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_DETAIL = '${BD[0]}'`);

/* inventaire ouvert avec des lignes comptees et des stocks theoriques varies */
const INV = q(`SELECT f.lg_INVENTAIRE_ID FROM t_inventaire i JOIN t_inventaire_famille f ON f.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID
  WHERE i.str_STATUT = 'enable' GROUP BY f.lg_INVENTAIRE_ID HAVING COUNT(DISTINCT f.int_NUMBER_INIT) >= 3 AND SUM(f.bool_INVENTAIRE = 1) >= 2
  ORDER BY COUNT(*) LIMIT 1`);

(async () => {
  const avant = EMPREINTE();
  let cookie = '', auth = null;
  const appel = async (u, m, corps, sansSession) => {
    const r = await fetch(API + u, { method: m || 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, sansSession ? {} : { Cookie: cookie }),
      body: corps === undefined ? undefined : JSON.stringify(corps) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* vide ou texte */ }
    return { http: r.status, brut: t, j };
  };
  const connexion = async () => {
    const r = await fetch(API + 'v1/user/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: ENV_E2E.LOGIN, password: 'e2etest' }) });
    cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    auth = await r.json();
    return auth;
  };
  try {
    ok('Préconditions : paramètres, droits du rôle d\'essai, lignes de commande et de BL, inventaire ouvert',
      P_BL[0] === 'KEY_BL_COMPARAISON_STOCK' && P_CUMUL[0] === 'KEY_INVENTAIRE_CUMUL_QUANTITE' && DROITS_ROLE.length === 4 && OD[0] && BD[0] && INV,
      JSON.stringify({ P_BL, P_CUMUL, droits: DROITS_ROLE.length, OD: OD[0], BD: BD[0], INV }));

    /* ---------------- migration */
    ok('Migration : paramètres créés en type CUSTOMER (écran des paramètres), valeur 0, libellés demandés',
      P_BL[1] === '0' && P_BL[3] === 'CUSTOMER' && P_BL[4] === 'enable' && P_BL[2] === 'Comparaison stock BL (0 : Théorique, 1 : Machine)'
        && P_CUMUL[1] === '0' && P_CUMUL[3] === 'CUSTOMER' && P_CUMUL[2] === 'Inventaire : cumul de quantité (produit déjà compté : Remplacer ou Ajouter)',
      JSON.stringify([P_BL, P_CUMUL]));
    for (const n of BL_DROITS.concat(INV_DROITS)) {
      ok('Migration : ' + n + ' créé une seule fois', q(`SELECT COUNT(*) FROM t_privilege WHERE str_NAME = '${n}'`) === '1');
    }
    const roles = (noms, menus) => noms.map((n) => {
      const attendus = q(`SELECT r.lg_ROLE_ID FROM t_role r WHERE r.str_NAME IN (${ADMINS})
          OR EXISTS (SELECT 1 FROM t_role_privelege rp JOIN t_privilege m ON m.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE rp.lg_ROLE_ID = r.lg_ROLE_ID AND m.str_NAME IN (${menus}))
          OR r.lg_ROLE_ID IN (SELECT ru.lg_ROLE_ID FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID WHERE u.str_LOGIN = 'admin')
          ORDER BY 1`);
      const reels = q(`SELECT DISTINCT rp.lg_ROLE_ID FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = '${n}' ORDER BY 1`);
      return [n, attendus, reels];
    });
    for (const [n, a, r] of roles(BL_DROITS, MENUS_BL).concat(roles(INV_DROITS, MENUS_INV))) {
      ok('Migration : ' + n + ' donné à chaque rôle concerné (' + a.split('\n').filter(Boolean).length + '), à aucun autre', a === r && a.length > 0,
        'attendus ' + a.replace(/\n/g, ',') + ' / réels ' + r.replace(/\n/g, ','));
    }

    /* ---------------- A1 parametres de reception */
    await connexion();
    for (const [k, lib] of [['KEY_BL_COMPARAISON_STOCK', 'Comparaison stock BL (0 : Théorique, 1 : Machine)'],
      ['KEY_INVENTAIRE_CUMUL_QUANTITE', 'Inventaire : cumul de quantité (produit déjà compté : Remplacer ou Ajouter)']]) {
      const l = await appel('v1/app-params/liste?search_value=' + k + '&limit=20');
      const r = ((l.j && l.j.results) || []).find((x) => x.str_KEY === k);
      ok('Écran des paramètres du web : ' + k + ' listé, valeur 0, type CUSTOMER (modifiable), libellé demandé',
        !!r && r.str_VALUE === '0' && r.str_TYPE === 'CUSTOMER' && r.str_DESCRIPTION === lib, JSON.stringify(r));
    }
    const reference = await appel('v1/reception/parametres');
    const ANCIENS = ['peremptionObligatoire', 'moisPeremptionCourte', 'motifObligatoirePeremptionCourte', 'scansRepetesActifs', 'clotureRecu', 'retourManquants'];
    ok('parametres : champs d\'avant présents, controleBlCentralise = true',
      reference.http === 200 && ANCIENS.every((k) => k in reference.j) && reference.j.controleBlCentralise === true, reference.brut);
    for (const [v, attendu] of [['0', 'THEORIQUE'], ['1', 'MACHINE'], [' 1 ', 'MACHINE'], ['', 'THEORIQUE'], ['2', 'THEORIQUE'], ['MACHINE', 'THEORIQUE'], ['10', 'THEORIQUE'], [null, 'THEORIQUE']]) {
      if (v === null) { q(`UPDATE t_parameters SET str_KEY = '${ABSENT}' WHERE str_KEY = 'KEY_BL_COMPARAISON_STOCK'`); } else { valeur('KEY_BL_COMPARAISON_STOCK', v); }
      const r = await appel('v1/reception/parametres');
      const memes = ANCIENS.every((k) => JSON.stringify(r.j[k]) === JSON.stringify(reference.j[k]));
      ok('parametres avec KEY_BL_COMPARAISON_STOCK ' + (v === null ? 'absent' : '« ' + v + ' »') + ' : comparaisonStockBl = ' + attendu + ', le reste inchangé',
        r.http === 200 && r.j.comparaisonStockBl === attendu && r.j.controleBlCentralise === true && memes, r.brut);
      if (v === null) { remettreParam(P_BL); }
    }
    const sansSessionP = await appel('v1/reception/parametres', 'GET', undefined, true);
    ok('parametres sans session : 401', sansSessionP.http === 401, sansSessionP.http);

    /* ---------------- A2 ecritures checked-quantities */
    const routes = [
      ['v1/commande/item/checked-quantities', OD[0], qteOD, 'Vous n\'avez pas le droit de modifier le contrôle livraison.', 'P_BL_MODIFIER_CONTROLE_LIVRAISON'],
      ['v1/commande/bon/items/checked-quantities', BD[0], qteBD, 'Vous n\'avez pas le droit de modifier le pointage BL.', 'P_BL_MODIFIER_POINTAGE'],
    ];
    for (const [route, id, lire] of routes) {
      for (const qte of [0, 1, 7, 35]) {
        const r = await appel(route, 'POST', { id, checked: true, checkedQuantity: qte });
        ok(route + ' avec le droit, quantité ' + qte + ' : 202 et base = ' + qte, r.http === 202 && lire() === String(qte), r.http + ' base ' + lire());
      }
      const s = await appel(route, 'POST', { id, checked: true, checkedQuantity: 3 }, true);
      ok(route + ' sans session : 401, quantité inchangée (35)', s.http === 401 && lire() === '35', s.http + ' base ' + lire());
    }
    const droitsAvec = await appel('v1/user/droits');
    ok('user/droits liste les deux droits BL (et les deux droits d\'inventaire)',
      droitsAvec.http === 200 && BL_DROITS.concat(INV_DROITS).every((n) => droitsAvec.j.droits.includes(n)), JSON.stringify(droitsAvec.j && droitsAvec.j.droits).slice(0, 200));
    /* chaque droit retire seul : seule sa route refuse */
    for (let i = 0; i < routes.length; i++) {
      rendreDroits(); retirer([routes[i][4]]);
      await connexion();
      const d = await appel('v1/user/droits');
      ok('user/droits sans ' + routes[i][4] + ' : absent, l\'autre droit BL présent',
        !d.j.droits.includes(routes[i][4]) && d.j.droits.includes(routes[1 - i][4]), JSON.stringify(d.j.droits).slice(0, 200));
      const [route, id, lire, msg] = routes[i];
      const r = await appel(route, 'POST', { id, checked: true, checkedQuantity: 12 });
      ok(route + ' sans ' + routes[i][4] + ' : 403, message exact, quantité inchangée (35)',
        r.http === 403 && r.j && r.j.success === false && r.j.msg === msg && lire() === '35', r.http + ' ' + r.brut + ' base ' + lire());
      const [route2, id2, lire2] = routes[1 - i];
      const r2 = await appel(route2, 'POST', { id: id2, checked: true, checkedQuantity: 9 });
      ok('  l\'autre route reste permise : ' + route2 + ' 202, base = 9', r2.http === 202 && lire2() === '9', r2.http + ' base ' + lire2());
      await appel(route2, 'POST', { id: id2, checked: true, checkedQuantity: 35 });
    }
    rendreDroits();

    /* ---------------- B1 droits de la connexion */
    for (const [retires, cumul] of [[[], '0'], [[], '1'], [['P_INVENTAIRE_VOIR_STOCK_THEORIQUE'], '1'], [['P_INVENTAIRE_VOIR_DEJA_COMPTE'], '0'], [INV_DROITS, '1']]) {
      rendreDroits(); retirer(retires); valeur('KEY_INVENTAIRE_CUMUL_QUANTITE', cumul);
      const a = await connexion();
      const attendu = { creerInventaire: true, voirStockTheorique: !retires.includes(INV_DROITS[0]), voirDejaCompte: !retires.includes(INV_DROITS[1]), cumulQuantite: cumul === '1' };
      ok('auth sans [' + retires.join(', ') + '], cumul ' + cumul + ' : droits = ' + JSON.stringify(attendu) + ', reste de la réponse présent',
        a.success === true && Object.keys(a.droits).sort().join(',') === Object.keys(attendu).sort().join(',')
          && Object.keys(attendu).every((k) => a.droits[k] === attendu[k]) && a.role && Array.isArray(a.privileges), JSON.stringify(a.droits));
    }
    valeur('KEY_INVENTAIRE_CUMUL_QUANTITE', '0');

    /* ---------------- B2 lectures des lignes d'inventaire */
    rendreDroits();
    await connexion();
    const rayons = await appel('v1/ws/inventaires/rayons?idInventaire=' + INV + '&page=0&maxResult=50');
    const rayon = rayons.j && rayons.j[0] && rayons.j[0].id;
    const LECTURES = ['details?idRayon=' + rayon + '&', 'detailsUntouchedRayon?idRayon=' + rayon + '&', 'detailsTouchedRayon?idRayon=' + rayon + '&',
      'detailsAll?', 'detailsAllUntouched?', 'detailsAllTouched?', 'detailsAllEcarts?'].map((x) => 'v1/ws/inventaires/' + x + 'idInventaire=' + INV + '&page=0&maxResult=500');
    const lire = async () => { const o = {}; for (const u of LECTURES) { o[u] = (await appel(u)).j; } return o; };
    const base = {};
    q(`SELECT CONCAT_WS('|', lg_INVENTAIRE_FAMILLE_ID, int_NUMBER_INIT, int_NUMBER) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${INV}'`)
      .split('\n').forEach((l) => { const [id, i, n] = l.split('|'); base[id] = [Number(i), Number(n)]; });
    const avec = await lire();
    let lignes = 0, ecarts = [];
    for (const u of LECTURES) {
      for (const l of avec[u] || []) {
        lignes++;
        const b = base[String(l.id)];
        if (!b || l.quantiteInitiale !== b[0] || l.quantiteSaisie !== b[1]) { ecarts.push(u.split('?')[0] + ' ' + l.id + ' ' + l.quantiteInitiale + '/' + l.quantiteSaisie + ' base ' + b); }
      }
    }
    ok('Avec les droits : ' + lignes + ' lignes lues sur 7 routes, stock théorique et déjà compté = base ligne par ligne',
      lignes > 0 && ecarts.length === 0 && LECTURES.every((u) => Array.isArray(avec[u])), ecarts.slice(0, 5).join(' ; '));
    for (const retires of [['P_INVENTAIRE_VOIR_STOCK_THEORIQUE'], ['P_INVENTAIRE_VOIR_DEJA_COMPTE'], INV_DROITS]) {
      rendreDroits(); retirer(retires);
      await connexion();
      const sans = await lire();
      const champs = retires.map((n) => (n === INV_DROITS[0] ? 'quantiteInitiale' : 'quantiteSaisie'));
      const restes = [];
      for (const u of LECTURES) {
        const a = avec[u] || [], s = sans[u] || [];
        if (a.length !== s.length) { restes.push(u + ' : ' + a.length + ' / ' + s.length + ' lignes'); continue; }
        s.forEach((l, k) => {
          if (champs.some((c) => c in l)) { restes.push(u.split('?')[0] + ' ' + l.id + ' garde ' + champs.filter((c) => c in l)); }
          const attendu = Object.assign({}, a[k]); champs.forEach((c) => delete attendu[c]);
          if (JSON.stringify(attendu) !== JSON.stringify(l)) { restes.push(u.split('?')[0] + ' ' + l.id + ' autres champs changés'); }
        });
      }
      ok('Sans [' + retires.join(', ') + '] : ' + champs.join(' et ') + ' absent(s) des 7 routes, autres champs identiques', restes.length === 0, restes.slice(0, 5).join(' ; '));
    }
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    rendreDroits();
    if (P_BL[0]) { remettreParam(P_BL); }
    if (P_CUMUL[0]) { remettreParam(P_CUMUL); }
    if (OD[0] && BD[0]) { remettreLignes(); }
    const apres = EMPREINTE();
    ok('Bilan : droits du rôle, paramètres, lignes de commande, de BL et d\'inventaire remis à l\'identique (CHECKSUM)', apres === avant, avant + ' / ' + apres);
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' contrôles réussis');
    process.exit(ko ? 1 : 0);
  }
})();
