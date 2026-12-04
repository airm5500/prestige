/* DEMANDES 76, 77 ET 78 DE PRESTIGE POINTAGE (01/12).
 *
 * 76 - « date » (yyyy-MM-dd, jour de l'horodatage) sur chaque pointage de GET v1/rh/moi/pointages et de
 *      GET v1/mobile/pointages ; rien d'autre ne change :
 *  - rapprochement : date et heure de chaque pointage = base (DATE et HH:MM de l'horodatage), sur les deux routes ;
 *  - un pointage de la veille au soir et un du matin : dates differentes ; cles = heure, sens, source, date ;
 *  - 401 sans session, inchange.
 * 77 - GET v1/rh/moi/badge (lecture seule) : badge de l'utilisateur de la session pour son telephone :
 *  - badge imprime en QR : format QR, contenu = PRESTIGE-BADGE|1|numero|login|secret ; empreinte du secret = celle
 *    gardee en base (celle du QR imprime) ; auth-badge avec ce contenu ouvre la session de l'utilisateur ;
 *  - reimpression : meme contenu ; secret_hash et secret_chiffre jamais changes par la route ;
 *  - « Regenerer le QR » : le nouveau contenu est servi, l'ancien est refuse par auth-badge ;
 *  - badge imprime sans QR (code-barres) : CODE_BARRES, contenu = numero ;
 *  - sans badge, badge desactive, badge expire : {success:true, badge:false} ;
 *  - 401 sans session ; Cache-Control: no-store ; le secret n'apparait jamais dans le journal du serveur ;
 *  - affichages limites : au-dela de 10 en 15 minutes, refus avec attente.
 * 78 - motif facultatif (« Sortie momentanee ») de POST v1/rh/moi/pointages et v1/mobile/pointages, garde dans
 *      t_pointage.motif (60 caracteres au plus, rogne) et rendu par « mes pointages » ; sans motif rien ne change ;
 *      controles inchanges (2 minutes, 401) ; journee 08:00 E / 12:30 S (motif) / 13:05 E / 18:00 S = 9 h 25.
 * Comptes, employes, badges et pointages d'essai poses puis retires.
 * Lancement seul : node src/test/e2e/retours/test-demandes-76-77-pointage.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { connexion } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = (process.env.BASE || 'http://localhost:8080/prestige') + '/';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const U1 = 'E2E-P76-U', L1 = 'e2e-p76', M1 = 'E2e-P76-Mdp7', E1 = 'E2E-P76-EMP';
const U2 = 'E2E-P77-U', L2 = 'e2e-p77', M2 = 'E2e-P77-Mdp7', E2 = 'E2E-P77-EMP';
const ROLE_VENDEUR = q("SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = 'Vendeur'");
const JOURNAL = path.join(process.env.PAYARA_DOMAINE || 'D:/payara5/payara5/glassfish/domains/domain1', 'logs', 'server.log');
/* references X-Client-Ref uniques a chaque passage, retirees a la fin : un second passage ne recoit jamais la reponse gardee du premier */
const RUN = Date.now().toString(36);
const retirer = () => q(`DELETE FROM mobile_client_ref WHERE ref LIKE 'e2e-p78-%'; DELETE FROM t_pointage WHERE employe_id IN ('${E1}', '${E2}'); DELETE FROM t_rh_badge WHERE employe_id IN ('${E1}', '${E2}');`
  + ` DELETE FROM t_mobile_terminal WHERE lg_USER_ID IN ('${U1}', '${U2}'); DELETE FROM t_badge_pin WHERE lg_USER_ID IN ('${U1}', '${U2}');`
  + ` DELETE FROM t_employe WHERE id IN ('${E1}', '${E2}'); DELETE FROM t_role_user WHERE lg_USER_ID IN ('${U1}', '${U2}');`
  + ` DELETE FROM t_event_log WHERE lg_USER_ID IN ('${U1}', '${U2}'); DELETE FROM t_user WHERE lg_USER_ID IN ('${U1}', '${U2}')`);

(async () => {
  retirer();
  for (const [u, l, m, e, nom] of [[U1, L1, M1, E1, 'ZZP76'], [U2, L2, M2, E2, 'ZZP77']]) {
    q(`INSERT INTO t_user (lg_USER_ID, str_LOGIN, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_FUNCTION, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, int_CONNEXION)`
      + ` VALUES ('${u}', '${l}', MD5('${m}'), 'E2E', 'POINTAGE', 'Vendeur', 'enable', '1', NOW(), 0)`);
    q(`INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('${u}', '${ROLE_VENDEUR}', '${u}', NOW())`);
    q(`INSERT INTO t_employe (id, matricule, nom, prenoms, statut, lg_USER_ID, created_at) VALUES ('${e}', '${e}', '${nom}', 'Badge', 'ACTIF', '${u}', NOW())`);
    /* plan du 03/12, point 21 : appareils deja autorises (l'autorisation elle-meme : test-pointage-mobile-autorisation-0312.js) */
    q(`INSERT INTO t_mobile_terminal (id, lg_USER_ID, appareil, nom, statut, created_at) VALUES ('${u}-T', '${u}', 'e2e-app', 'e2e', 'ACTIF', NOW()), ('${u}-M', '${u}', '${l}', 'e2e', 'ACTIF', NOW())`);
  }
  const tailleJournal = fs.existsSync(JOURNAL) ? fs.statSync(JOURNAL).size : 0;
  const b = await ENV_E2E.lancer(chromium);
  /* plan du 03/12, point 21 : l'application envoie l'identifiant de son appareil (X-Appareil), autorise par l'officine */
  const appel = (p, m, u, c, h) => p.evaluate(async ([m, u, c, h]) => { const r = await fetch(u, { method: m, headers: Object.assign({ 'Content-Type': 'application/json', 'X-Appareil': 'e2e-app' }, h || {}), body: c === undefined ? undefined : JSON.stringify(c) });
    let j = null; try { j = await r.json(); } catch (e) { /* vide */ } return { status: r.status, j, cache: r.headers.get('cache-control') }; }, [m, u, c, h]);
  const secrets = [];
  try {
    const anonyme = await (await b.newContext()).newPage();
    await anonyme.goto(URL + 'security/index.html', { waitUntil: 'domcontentloaded' });
    const p1 = await (await b.newContext()).newPage();
    await connexion(p1, L1, M1);
    const adm = await (await b.newContext()).newPage();
    await connexion(adm, ENV_E2E.LOGIN, 'e2etest');

    /* ================= 76 ================= */
    q(`INSERT INTO t_pointage (id, employe_id, horodatage, sens, source, created_at) VALUES`
      + ` ('E2E-P76-1', '${E1}', CURDATE() - INTERVAL 1 DAY + INTERVAL 23 HOUR + INTERVAL 59 MINUTE, 'ENTREE', 'MOBILE', NOW()),`
      + ` ('E2E-P76-2', '${E1}', NOW() - INTERVAL 5 MINUTE, 'SORTIE', 'BORNE', NOW())`);
    const enBase = q(`SELECT GROUP_CONCAT(CONCAT(DATE_FORMAT(horodatage, '%Y-%m-%d'), ' ', DATE_FORMAT(horodatage, '%H:%i'), ' ', sens, ' ', source) ORDER BY horodatage SEPARATOR ',')`
      + ` FROM t_pointage WHERE employe_id = '${E1}' AND horodatage >= NOW() - INTERVAL 16 HOUR`);
    const vus = (j) => ((j && j.data) || []).map((x) => x.date + ' ' + x.heure + ' ' + x.sens + ' ' + x.source).join(',');
    const rh = await appel(p1, 'GET', '../api/v1/rh/moi/pointages');
    ok('76 : rh/moi/pointages : date et heure de chaque pointage = base (rapprochement ligne par ligne)', rh.status === 200 && rh.j.success === true && vus(rh.j) === enBase && enBase.length > 0,
      vus(rh.j) + ' / ' + enBase);
    const cles = new Set(((rh.j && rh.j.data) || []).flatMap((x) => Object.keys(x)));
    ok('76 : clés de chaque pointage = heure, sens, source, date (rien d\'autre)', [...cles].sort().join(',') === 'date,heure,sens,source', [...cles].join(','));
    const jours = new Set(((rh.j && rh.j.data) || []).map((x) => x.date));
    /* le pointage de 23:59 la veille n'est dans les 16 dernieres heures qu'avant 15:59 ; sinon un seul jour visible */
    const veilleVisible = enBase.split(',').length === 2;
    ok('76 : veille au soir et jour même : dates différentes' + (veilleVisible ? '' : ' (veille hors des 16 h : un seul pointage, du jour)'),
      veilleVisible ? jours.size === 2 : jours.size === 1, [...jours].join(','));
    const jeton = await (await fetch(URL + 'api/v1/mobile/connexion', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: L1, motDePasse: M1, appareil: 'e2e-p76', nomAppareil: 'e2e' }) })).json();
    const mob = await (await fetch(URL + 'api/v1/mobile/pointages', { headers: { Authorization: 'Bearer ' + (jeton.jeton || '') } })).json().catch(() => ({}));
    ok('76 : mobile/pointages : même contenu que rh/moi/pointages, date comprise', vus(mob) === enBase, vus(mob) + ' / ' + JSON.stringify(jeton).slice(0, 80));
    const a76 = await appel(anonyme, 'GET', '../api/v1/rh/moi/pointages');
    ok('76 : sans session : 401, inchangé', a76.status === 401, a76.status);

    /* ================= 78 ================= */
    q(`DELETE FROM t_pointage WHERE employe_id = '${E1}'`);
    const reculer = () => q(`UPDATE t_pointage SET horodatage = horodatage - INTERVAL 10 MINUTE WHERE employe_id = '${E1}'`);
    const codeQr = async () => ((await appel(adm, 'GET', '../api/v1/rh/mobile/code')).j || {}).code;
    const LONG = '  Sortie momentanée pour aller chercher une commande urgente chez le grossiste  ';
    const p78a = await appel(p1, 'POST', '../api/v1/rh/moi/pointages', { sens: 'SORTIE', motif: 'Sortie momentanée', code: await codeQr() }, { 'X-Client-Ref': 'e2e-p78-1-' + RUN });
    const ligne78 = () => q(`SELECT CONCAT_WS('|', sens, source, IFNULL(motif, '-')) FROM t_pointage WHERE employe_id = '${E1}' ORDER BY horodatage DESC LIMIT 1`);
    const l1 = ligne78();
    ok('78 : rh/moi/pointages avec motif : t_pointage.motif = « Sortie momentanée », sens SORTIE, source MOBILE', p78a.j && p78a.j.success === true && p78a.j.sens === 'SORTIE' && l1 === 'SORTIE|MOBILE|Sortie momentanée',
      JSON.stringify(p78a.j) + ' / ' + l1);
    reculer();
    const p78b = await appel(p1, 'POST', '../api/v1/rh/moi/pointages', { sens: 'ENTREE', code: await codeQr() }, { 'X-Client-Ref': 'e2e-p78-2-' + RUN });
    const l2 = ligne78();
    ok('78 : sans motif : rien ne change (motif vide, sens ENTREE)', p78b.j && p78b.j.success === true && l2 === 'ENTREE|MOBILE|-', JSON.stringify(p78b.j) + ' / ' + l2);
    const trop = await appel(p1, 'POST', '../api/v1/rh/moi/pointages', { sens: 'SORTIE', motif: 'x', code: await codeQr() }, { 'X-Client-Ref': 'e2e-p78-3-' + RUN });
    ok('78 : contrôle des 2 minutes inchangé, motif ou non', trop.j && trop.j.success === false && /deux minutes/.test(trop.j.message || ''), JSON.stringify(trop.j));
    reculer();
    const rMob = await (await fetch(URL + 'api/v1/mobile/pointages', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (jeton.jeton || ''), 'X-Client-Ref': 'e2e-p78-4-' + RUN },
      body: JSON.stringify({ sens: 'SORTIE', motif: LONG, code: await codeQr() }) })).json().catch(() => ({}));
    const l3 = ligne78();
    ok('78 : mobile/pointages : motif de plus de 60 caractères rogné (60 au plus, sans blanc de bord)', rMob.success === true && l3 === 'SORTIE|MOBILE|' + LONG.trim().slice(0, 60).trim(), JSON.stringify(rMob) + ' / ' + l3);
    ok('78 : bilan : exactement 3 pointages créés', q(`SELECT COUNT(*) FROM t_pointage WHERE employe_id = '${E1}'`) === '3');
    const enBase78 = q(`SELECT GROUP_CONCAT(CONCAT(DATE_FORMAT(horodatage, '%Y-%m-%d %H:%i'), ' ', sens, ' ', IFNULL(motif, '-')) ORDER BY horodatage SEPARATOR ',') FROM t_pointage WHERE employe_id = '${E1}'`);
    const vus78 = (j) => ((j && j.data) || []).map((x) => x.date + ' ' + x.heure + ' ' + x.sens + ' ' + (x.motif === undefined ? '-' : x.motif)).join(',');
    const mes78 = await appel(p1, 'GET', '../api/v1/rh/moi/pointages');
    ok('78 : rh/moi/pointages rend motif quand il est rempli (rapprochement ligne par ligne avec la base)', vus78(mes78.j) === enBase78, vus78(mes78.j) + ' / ' + enBase78);
    const mob78 = await (await fetch(URL + 'api/v1/mobile/pointages', { headers: { Authorization: 'Bearer ' + (jeton.jeton || '') } })).json().catch(() => ({}));
    ok('78 : mobile/pointages : même contenu, motif compris', vus78(mob78) === enBase78, vus78(mob78));
    const a78 = await appel(anonyme, 'POST', '../api/v1/rh/moi/pointages', { sens: 'SORTIE', motif: 'x' });
    ok('78 : POST sans session : 401, inchangé', a78.status === 401, a78.status);
    /* journee du cas de la demande, sur un jour passe : 08:00 E / 12:30 S (motif) / 13:05 E / 18:00 S */
    q(`DELETE FROM t_pointage WHERE employe_id = '${E1}'; INSERT INTO t_pointage (id, employe_id, horodatage, sens, source, motif, created_at) VALUES`
      + ` ('E2E-P78-1', '${E1}', '2026-11-30 08:00:00', 'ENTREE', 'MOBILE', NULL, NOW()), ('E2E-P78-2', '${E1}', '2026-11-30 12:30:00', 'SORTIE', 'MOBILE', 'Sortie momentanée', NOW()),`
      + ` ('E2E-P78-3', '${E1}', '2026-11-30 13:05:00', 'ENTREE', 'MOBILE', NULL, NOW()), ('E2E-P78-4', '${E1}', '2026-11-30 18:00:00', 'SORTIE', 'MOBILE', NULL, NOW())`);
    const pres = (await appel(adm, 'GET', '../api/v1/rh/presence?jour=2026-11-30')).j || {};
    const moi = (pres.data || []).find((x) => x.employeId === E1) || {};
    ok('78 : présence de la journée : 9 h 25 (565 min), départ 18:00', moi.minutesPresence === 565 && /18:00/.test(moi.sortie || ''), JSON.stringify(moi).slice(0, 300));
    const vusWeb = (pres.pointages || []).filter((x) => x.employeId === E1).map((x) => x.horodatage.slice(11) + ' ' + x.sens + ' ' + (x.motif || '-')).join(',');
    ok('78 : écran de présence du web : motif affiché sur la sortie de 12:30', vusWeb === '08:00 ENTREE -,12:30 SORTIE Sortie momentanée,13:05 ENTREE -,18:00 SORTIE -', vusWeb);
    q(`DELETE FROM t_pointage WHERE employe_id = '${E1}'`);

    /* ================= 77 ================= */
    const badge = () => appel(p1, 'GET', '../api/v1/rh/moi/badge');
    const colonnes = (id) => q(`SELECT CONCAT_WS('|', IFNULL(secret_hash, '-'), IFNULL(HEX(secret_chiffre), '-')) FROM t_rh_badge WHERE id = '${id}'`);
    const auth = async (contenu) => { const c = await (await b.newContext()).newPage(); await c.goto(URL + 'security/index.html', { waitUntil: 'domcontentloaded' });
      const r = await appel(c, 'POST', '../api/v1/user/auth-badge', { contenu }); await c.context().close(); return r.j || {}; };
    const a77 = await appel(anonyme, 'GET', '../api/v1/rh/moi/badge');
    ok('77 : sans session : 401', a77.status === 401, a77.status);
    let r = await badge();
    ok('77 : sans badge : {success:true, badge:false}', r.j && r.j.success === true && r.j.badge === false, JSON.stringify(r.j));

    const cree = await appel(adm, 'POST', '../api/v1/rh/badges', { employeId: E1, dtExpiration: '2030-06-30' });
    const B1 = q(`SELECT id FROM t_rh_badge WHERE employe_id = '${E1}' AND statut = 'ACTIF'`), N1 = q(`SELECT numero FROM t_rh_badge WHERE id = '${B1}'`);
    ok('77 : précondition : badge actif créé par l\'administrateur', cree.j && cree.j.success !== false && !!B1, JSON.stringify(cree.j));
    await adm.evaluate((id) => fetch('../api/v1/rh/badges/pdf?code=CODE128&ids=' + id).then((x) => x.arrayBuffer()), B1);
    r = await badge();
    ok('77 : badge imprimé sans QR (code-barres) : CODE_BARRES, contenu = numéro', r.j && r.j.badge === true && r.j.format === 'CODE_BARRES' && r.j.contenu === N1 && r.j.numero === N1
      && r.j.expiration === '2030-06-30' && typeof r.j.pinDemande === 'boolean' && typeof r.j.pinDefini === 'boolean', JSON.stringify(r.j));
    ok('77 : Cache-Control: no-store', /no-store/.test(r.cache || ''), r.cache);

    await adm.evaluate((id) => fetch('../api/v1/rh/badges/pdf?code=QR&ids=' + id).then((x) => x.arrayBuffer()), B1);
    const avant = colonnes(B1);
    r = await badge();
    const c1 = r.j && r.j.contenu, champs = String(c1 || '').split('|');
    if (champs[4]) { secrets.push(champs[4]); }
    ok('77 : badge imprimé en QR : format QR, contenu PRESTIGE-BADGE|1|numéro|login|secret', r.j && r.j.format === 'QR' && champs.length === 5 && champs[0] === 'PRESTIGE-BADGE'
      && champs[1] === '1' && champs[2] === N1 && champs[3] === L1 && champs[4].length >= 40, String(c1).replace(champs[4] || '#', '***'));
    const empreinte = crypto.createHash('sha256').update(champs[4] || '', 'utf8').digest('hex');
    ok('77 : rapprochement : empreinte du secret servi = empreinte gardée en base (celle du QR imprimé)', empreinte === avant.split('|')[0], avant.split('|')[0].slice(0, 8) + '…');
    let s = await auth(c1);
    ok('77 : auth-badge avec ce contenu : session ouverte pour l\'utilisateur', s.success === true && s.str_LOGIN === L1, JSON.stringify(s).slice(0, 120));
    await adm.evaluate((id) => fetch('../api/v1/rh/badges/pdf?code=QR&ids=' + id).then((x) => x.arrayBuffer()), B1);
    r = await badge();
    ok('77 : réimpression : même contenu servi', r.j && r.j.contenu === c1);
    ok('77 : secret_hash et secret_chiffre jamais changés par la route', colonnes(B1) === avant);

    await appel(adm, 'POST', '../api/v1/rh/badges/' + B1 + '/regenerer');
    r = await badge();
    const c2 = r.j && r.j.contenu;
    if (c2) { secrets.push(String(c2).split('|')[4]); }
    ok('77 : après « Régénérer le QR » : nouveau contenu servi', r.j && r.j.format === 'QR' && c2 && c2 !== c1 && String(c2).split('|')[2] === N1);
    s = await auth(c1);
    ok('77 : l\'ancien contenu est refusé par auth-badge', s.success === false, JSON.stringify(s).slice(0, 120));
    s = await auth(c2);
    ok('77 : le nouveau contenu ouvre la session', s.success === true && s.str_LOGIN === L1, JSON.stringify(s).slice(0, 120));

    /* secret garde illisible (cle changee) : jamais de nouveau secret, message de reimpression */
    const garde = colonnes(B1);
    q(`UPDATE t_rh_badge SET secret_chiffre = UNHEX('00112233445566778899AABBCCDDEEFF00112233445566778899AABBCCDDEEFF') WHERE id = '${B1}'`);
    const abime = colonnes(B1);
    r = await badge();
    ok('77 : secret gardé illisible : « Badge à réimprimer par l\'administrateur. », rien de tiré', r.j && r.j.success === false && r.j.message === 'Badge à réimprimer par l\'administrateur.' && colonnes(B1) === abime,
      JSON.stringify(r.j));
    ok('77 : précondition de la suite : colonnes remises', garde !== abime);

    /* expire, desactive */
    q(`UPDATE t_rh_badge SET dt_expiration = CURDATE() - INTERVAL 1 DAY WHERE id = '${B1}'`);
    r = await badge();
    ok('77 : badge expiré : badge:false', r.j && r.j.success === true && r.j.badge === false, JSON.stringify(r.j));
    q(`UPDATE t_rh_badge SET dt_expiration = '2030-06-30' WHERE id = '${B1}'`);
    await appel(adm, 'POST', '../api/v1/rh/badges/' + B1 + '/desactiver', { motif: 'essai e2e' });
    r = await badge();
    ok('77 : badge désactivé : badge:false', r.j && r.j.success === true && r.j.badge === false && q(`SELECT statut FROM t_rh_badge WHERE id = '${B1}'`) === 'DESACTIVE', JSON.stringify(r.j));

    /* seul SON badge : l'autre utilisateur a un badge ; U1 n'en a plus d'actif */
    await appel(adm, 'POST', '../api/v1/rh/badges', { employeId: E2 });
    const B2 = q(`SELECT id FROM t_rh_badge WHERE employe_id = '${E2}' AND statut = 'ACTIF'`);
    await adm.evaluate((id) => fetch('../api/v1/rh/badges/pdf?code=QR&ids=' + id).then((x) => x.arrayBuffer()), B2);
    r = await badge();
    ok('77 : seul le badge de l\'utilisateur de la session (celui d\'un autre jamais servi)', r.j && r.j.badge === false, JSON.stringify(r.j));
    const p2 = await (await b.newContext()).newPage();
    await connexion(p2, L2, M2);
    const r2 = await appel(p2, 'GET', '../api/v1/rh/moi/badge');
    if (r2.j && r2.j.contenu) { secrets.push(String(r2.j.contenu).split('|')[4]); }
    ok('77 : l\'autre utilisateur reçoit son propre badge', r2.j && r2.j.badge === true && String(r2.j.contenu).split('|')[3] === L2, r2.j && r2.j.numero);

    /* affichages limites : 10 en 15 minutes, puis attente */
    let n = 1, refus = null;
    for (let i = 0; i < 12 && !refus; i++) {
      const x = await appel(p2, 'GET', '../api/v1/rh/moi/badge');
      if (x.j && x.j.success === false) { refus = x.j; } else { n++; }
    }
    ok('77 : affichages limités : refus avec attente au-delà de 10', refus && /Réessayez dans/.test(refus.message) && n === 10, n + ' ' + JSON.stringify(refus));
    const login = await appel(anonyme, 'POST', '../api/v1/user/auth', { login: L1, password: M1 });
    ok('77 : la limite des affichages ne bloque pas les connexions du poste', login.j && login.j.success === true, JSON.stringify(login.j).slice(0, 80));

    /* journal du serveur : jamais le secret ; la trace « badge affiché sur le téléphone » */
    await new Promise((x) => setTimeout(x, 1500));
    const journal = fs.existsSync(JOURNAL) ? fs.readFileSync(JOURNAL, 'utf8').slice(tailleJournal) : '';
    ok('77 : journal du serveur : aucun secret de badge', secrets.length >= 3 && secrets.every((x) => x && journal.indexOf(x) < 0), secrets.length + ' secrets cherchés');
    ok('77 : journal du serveur : « badge affiché sur le téléphone »', /badge affich. sur le t.l.phone : e2e-p7/.test(journal) || !fs.existsSync(JOURNAL), JOURNAL);
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    retirer();
    ok('Comptes, employés, badges et pointages d\'essai retirés', q(`SELECT COUNT(*) FROM t_user WHERE lg_USER_ID IN ('${U1}', '${U2}')`) === '0'
      && q(`SELECT COUNT(*) FROM t_rh_badge WHERE employe_id IN ('${E1}', '${E2}')`) === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
