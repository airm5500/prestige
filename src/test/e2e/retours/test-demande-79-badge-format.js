/* DEMANDE 79 DE PRESTIGE POINTAGE (04/12) : LE BADGE DU TELEPHONE SUIT LE FORMAT CHOISI SUR LE WEB.
 *
 * Constat du pharmacien : badge imprime en QR sur le web, affiche en code-barres sur le telephone. Cause : la route
 * GET v1/rh/moi/badge devinait le format d'apres la presence d'un secret (tire seulement a la premiere impression en
 * QR) ; le format de l'impression n'etait garde nulle part.
 * Attendu (t_rh_badge.code_impression = format de la DERNIERE impression ; champ « imprime » de la reponse) :
 *  - badge cree, jamais imprime : QR (format par defaut du web), imprime null ; le premier secret est tire comme a la
 *    premiere impression en QR ; deux appels simultanes donnent le meme contenu (un seul secret) ;
 *  - impression en QR ensuite : meme secret, donc le QR imprime = le contenu servi avant ; auth-badge ouvre la session ;
 *  - reimpression en code-barres : CODE_BARRES, contenu = numero, imprime CODE128 ; secret inchange ;
 *  - reimpression en QR : QR, meme contenu qu'avant ;
 *  - badge imprime seulement en code-barres : CODE_BARRES ;
 *  - badge remplace (« Nouveau », puis numero change dans la fiche de l'employe) : nouveau badge en QR, nouveau
 *    secret ; l'ancien contenu est refuse par auth-badge, le nouveau ouvre la session ;
 *  - secret garde illisible : « Badge a reimprimer par l'administrateur. », aucun secret tire ni change ;
 *  - reprise : aucun badge imprime en QR (secret garde, deja imprime) sans code_impression ;
 *  - web : la grille « Badges » montre le format de la derniere impression (rapprochement ecran = API = base) ;
 *  - inchanges : 401 sans session, badge:false sans badge, Cache-Control: no-store, secret jamais journalise.
 * Comptes, employes et badges d'essai poses puis retires.
 * Lancement seul : node src/test/e2e/retours/test-demande-79-badge-format.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = (process.env.BASE || 'http://localhost:8080/prestige') + '/';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const U = 'E2E-P79-U', L = 'e2e-p79', M = 'E2e-P79-Mdp7', E = 'E2E-P79-EMP', U2 = 'E2E-P79-V', L2 = 'e2e-p79v', M2 = 'E2e-P79-Mdp8', E2 = 'E2E-P79-EMV';
const ROLE_VENDEUR = q("SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = 'Vendeur'");
const JOURNAL = path.join(process.env.PAYARA_DOMAINE ? (/[\\/]/.test(process.env.PAYARA_DOMAINE) ? process.env.PAYARA_DOMAINE
  : 'D:/payara5/payara5/glassfish/domains/' + process.env.PAYARA_DOMAINE) : 'D:/payara5/payara5/glassfish/domains/domain1', 'logs', 'server.log');
/* ancien code : la colonne n'existe pas encore, le test doit echouer sur le comportement et non sur la requete */
const AVEC = q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_rh_badge' AND COLUMN_NAME = 'code_impression'") === '1';
const CODE = AVEC ? "IFNULL(code_impression, '-')" : "'-'";
const retirer = () => q(`DELETE FROM t_rh_badge WHERE employe_id IN ('${E}', '${E2}'); DELETE FROM t_mobile_terminal WHERE lg_USER_ID IN ('${U}', '${U2}');`
  + ` DELETE FROM t_badge_pin WHERE lg_USER_ID IN ('${U}', '${U2}'); DELETE FROM t_employe WHERE id IN ('${E}', '${E2}');`
  + ` DELETE FROM t_role_user WHERE lg_USER_ID IN ('${U}', '${U2}'); DELETE FROM t_event_log WHERE lg_USER_ID IN ('${U}', '${U2}');`
  + ` DELETE FROM t_user WHERE lg_USER_ID IN ('${U}', '${U2}')`);

(async () => {
  retirer();
  for (const [u, l, m, e, nom] of [[U, L, M, E, 'ZZP79'], [U2, L2, M2, E2, 'ZZP79V']]) {
    q(`INSERT INTO t_user (lg_USER_ID, str_LOGIN, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_FUNCTION, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, int_CONNEXION)`
      + ` VALUES ('${u}', '${l}', MD5('${m}'), 'E2E', 'POINTAGE', 'Vendeur', 'enable', '1', NOW(), 0)`);
    q(`INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('${u}', '${ROLE_VENDEUR}', '${u}', NOW())`);
    q(`INSERT INTO t_employe (id, matricule, nom, prenoms, statut, lg_USER_ID, created_at) VALUES ('${e}', '${e}', '${nom}', 'Badge', 'ACTIF', '${u}', NOW())`);
    q(`INSERT INTO t_mobile_terminal (id, lg_USER_ID, appareil, nom, statut, created_at) VALUES ('${u}-T', '${u}', 'e2e-app', 'e2e', 'ACTIF', NOW())`);
  }
  const tailleJournal = fs.existsSync(JOURNAL) ? fs.statSync(JOURNAL).size : 0;
  const b = await ENV_E2E.lancer(chromium);
  const appel = (p, m, u, c) => p.evaluate(async ([m, u, c]) => { const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json', 'X-Appareil': 'e2e-app' }, body: c === undefined ? undefined : JSON.stringify(c) });
    let j = null; try { j = await r.json(); } catch (e) { /* vide */ } return { status: r.status, j, cache: r.headers.get('cache-control') }; }, [m, u, c]);
  const secrets = [];
  const garder = (r) => { const s = String((r && r.j && r.j.contenu) || '').split('|')[4]; if (s) { secrets.push(s); } };
  try {
    const anonyme = await (await b.newContext()).newPage();
    await anonyme.goto(URL + 'security/index.html', { waitUntil: 'domcontentloaded' });
    const p1 = await (await b.newContext()).newPage();
    await connexion(p1, L, M);
    const adm = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    await connexion(adm, ENV_E2E.LOGIN, 'e2etest');
    const badge = async () => { const r = await appel(p1, 'GET', '../api/v1/rh/moi/badge'); garder(r);
      if (r.j && /Trop d'affichages/.test(r.j.message || '')) { throw new Error('limite de 10 affichages en 15 min atteinte : relancer le test 15 min apres le precedent'); } return r; };
    const colonnes = (id) => q(`SELECT CONCAT_WS('|', IFNULL(secret_hash, '-'), IFNULL(HEX(secret_chiffre), '-'), ${CODE}) FROM t_rh_badge WHERE id = '${id}'`);
    const hash = (id) => colonnes(id).split('|')[0];
    const imprimer = (id, code) => adm.evaluate(([id, code]) => fetch('../api/v1/rh/badges/pdf?code=' + code + '&ids=' + id).then((x) => x.arrayBuffer()).then((x) => x.byteLength), [id, code]);
    const auth = async (contenu) => { const c = await (await b.newContext()).newPage(); await c.goto(URL + 'security/index.html', { waitUntil: 'domcontentloaded' });
      const r = await appel(c, 'POST', '../api/v1/user/auth-badge', { contenu }); await c.context().close(); return r.j || {}; };
    const empreinte = (contenu) => crypto.createHash('sha256').update(String(contenu || '').split('|')[4] || '', 'utf8').digest('hex');
    const actif = (e) => q(`SELECT id FROM t_rh_badge WHERE employe_id = '${e}' AND statut = 'ACTIF'`);

    /* inchanges */
    const a = await appel(anonyme, 'GET', '../api/v1/rh/moi/badge');
    ok('Inchangé : sans session, 401', a.status === 401, a.status);
    let r = await badge();
    ok('Inchangé : sans badge, {success:true, badge:false}', r.j && r.j.success === true && r.j.badge === false, JSON.stringify(r.j));

    /* 1. badge cree, jamais imprime */
    await appel(adm, 'POST', '../api/v1/rh/badges', { employeId: E, dtExpiration: '2030-06-30' });
    const B1 = actif(E), N1 = q(`SELECT numero FROM t_rh_badge WHERE id = '${B1}'`);
    ok('Précondition : badge créé, jamais imprimé, sans secret', !!B1 && colonnes(B1) === '-|-|-', colonnes(B1));
    const [x1, x2] = await Promise.all([badge(), badge()]);
    const c0 = x1.j && x1.j.contenu, ch = String(c0 || '').split('|');
    ok('Jamais imprimé : format QR (format par défaut du web), « imprime » null', x1.j && x1.j.success === true && x1.j.format === 'QR' && x1.j.imprime === null
      && ch.length === 5 && ch[0] === 'PRESTIGE-BADGE' && ch[2] === N1 && ch[3] === L, JSON.stringify(x1.j && Object.assign({}, x1.j, { contenu: '***' })));
    ok('Deux appels simultanés : même contenu, un seul secret tiré (empreinte = base)', x2.j && x2.j.contenu === c0 && empreinte(c0) === hash(B1), hash(B1).slice(0, 8));
    ok('Inchangé : Cache-Control: no-store', /no-store/.test(x1.cache || ''), x1.cache);
    let s = await auth(c0);
    ok('Le contenu servi avant toute impression ouvre la session (auth-badge)', s.success === true && s.str_LOGIN === L, JSON.stringify(s).slice(0, 120));

    /* 2. impression en QR : meme secret */
    const avantQr = hash(B1);
    const taille = await imprimer(B1, 'QR');
    r = await badge();
    ok('Impression en QR : le secret ne change pas, le QR imprimé = le contenu servi avant', taille > 1000 && hash(B1) === avantQr && r.j.contenu === c0 && r.j.format === 'QR',
      taille + ' octets');
    ok('Impression en QR : code_impression = QR en base, « imprime » = QR', colonnes(B1).split('|')[2] === 'QR' && r.j.imprime === 'QR', colonnes(B1).split('|')[2] + ' / ' + r.j.imprime);

    /* 3. reimpression en code-barres */
    await imprimer(B1, 'CODE128');
    r = await badge();
    ok('Réimpression en code-barres : CODE_BARRES, contenu = numéro, « imprime » = CODE128', r.j.format === 'CODE_BARRES' && r.j.contenu === N1 && r.j.imprime === 'CODE128'
      && colonnes(B1).split('|')[2] === 'CODE128', JSON.stringify(r.j));
    ok('Réimpression en code-barres : secret inchangé', hash(B1) === avantQr);

    /* 4. reimpression en QR */
    await imprimer(B1, 'QR');
    r = await badge();
    ok('Réimpression en QR : QR, même contenu qu\'avant (secret inchangé)', r.j.format === 'QR' && r.j.contenu === c0 && hash(B1) === avantQr && r.j.imprime === 'QR');

    /* 5. remplacement par « Nouveau » */
    await appel(adm, 'POST', '../api/v1/rh/badges', { employeId: E, dtExpiration: '2030-06-30' });
    const B2 = actif(E);
    r = await badge();
    const c2 = r.j && r.j.contenu;
    ok('Badge remplacé (« Nouveau ») : nouveau badge servi en QR, nouveau secret', B2 && B2 !== B1 && r.j.format === 'QR' && r.j.imprime === null && c2 !== c0
      && String(c2).split('|')[2] === q(`SELECT numero FROM t_rh_badge WHERE id = '${B2}'`) && empreinte(c2) === hash(B2), B2);
    s = await auth(c0);
    ok('Badge remplacé : l\'ancien contenu est refusé par auth-badge', s.success === false, JSON.stringify(s).slice(0, 120));
    s = await auth(c2);
    ok('Badge remplacé : le nouveau contenu ouvre la session', s.success === true && s.str_LOGIN === L, JSON.stringify(s).slice(0, 120));

    /* 6. remplacement par la fiche de l'employe (numero change) */
    const NUM = 'E2E-P79-' + Date.now().toString(36).toUpperCase().slice(-5);
    const fiche = await appel(adm, 'POST', '../api/v1/rh/employes', { id: E, matricule: E, nom: 'ZZP79', prenoms: 'Badge', badge: NUM, statut: 'ACTIF', userId: U });
    const B3 = actif(E);
    r = await badge();
    const c3 = r.j && r.j.contenu;
    ok('Badge remplacé depuis la fiche de l\'employé : nouveau numéro servi en QR, nouveau secret', fiche.j && fiche.j.success !== false && B3 && B3 !== B2
      && r.j.format === 'QR' && String(c3).split('|')[2] === NUM && c3 !== c2, JSON.stringify(fiche.j).slice(0, 150) + ' ' + (r.j && r.j.numero));
    s = await auth(c2);
    ok('Fiche de l\'employé : l\'ancien contenu est refusé', s.success === false);

    /* 7. badge imprime seulement en code-barres (autre employe) */
    await appel(adm, 'POST', '../api/v1/rh/badges', { employeId: E2 });
    const V1 = actif(E2), NV = q(`SELECT numero FROM t_rh_badge WHERE id = '${V1}'`);
    await imprimer(V1, 'CODE128');
    const p2 = await (await b.newContext()).newPage();
    await connexion(p2, L2, M2);
    const rv = await appel(p2, 'GET', '../api/v1/rh/moi/badge');
    ok('Badge imprimé seulement en code-barres : CODE_BARRES, contenu = numéro, aucun secret tiré', rv.j && rv.j.format === 'CODE_BARRES' && rv.j.contenu === NV
      && rv.j.imprime === 'CODE128' && colonnes(V1) === '-|-|CODE128', JSON.stringify(rv.j) + ' ' + colonnes(V1));

    /* 8. web : colonne « Code » de la grille Badges, rapprochee de l'API et de la base */
    const lib = await adm.evaluate(() => { let t = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
      if (!t && n.isLeaf() && n.get('id') === 'rhmanager') { t = [n.parentNode.get('text'), n.get('text'), n.get('id')]; } }); return t; });
    let vue = null;
    if (lib) {
      await ouvrirMenu(adm, lib[0], lib[1]);
      await adm.waitForFunction(() => Ext.ComponentQuery.query('rhmanager').some((x) => x.isVisible(true)), null, { timeout: 60000 }).catch(() => {});
    }
    if (!(await adm.evaluate(() => Ext.ComponentQuery.query('rhmanager').some((x) => x.isVisible(true))))) {
      await adm.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('rhmanager', 'Ressources humaines', ''));
    }
    await adm.waitForFunction(() => Ext.ComponentQuery.query('rhmanager').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    const onglet = await adm.evaluate(() => { const o = Ext.ComponentQuery.query('#ongletBadges')[0]; return o && o.tab ? o.tab.getEl().dom.id : null; });
    if (onglet) { await adm.locator('#' + onglet).click(); }
    await adm.waitForFunction(() => { const g = Ext.ComponentQuery.query('#grilleBadges')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await adm.waitForTimeout(800);
    vue = await adm.evaluate((ids) => { const g = Ext.ComponentQuery.query('#grilleBadges')[0], col = g.down('gridcolumn[text=Code]');
      const out = { colonne: !!col, lignes: {} };
      ids.forEach((id) => { const rec = g.getStore().getById(id); if (rec && col) { const node = g.getView().getNode(rec); const cell = node && node.querySelector('.' + col.getCellSelector().replace(/^\./, ''));
        out.lignes[id] = { api: rec.get('codeImpression'), ecran: cell ? cell.textContent.trim() : null }; } });
      return out; }, [B3, V1]);
    const attendu = { QR: 'QR code', CODE128: 'Code-barres' };
    const base = (id) => colonnes(id).split('|')[2];
    ok('Web : colonne « Code » dans la grille Badges', vue && vue.colonne, JSON.stringify(vue));
    await imprimer(B3, 'QR');
    const ecr2 = await adm.evaluate(async (ids) => { const g = Ext.ComponentQuery.query('#grilleBadges')[0]; await new Promise((ok) => g.getStore().load({ callback: ok }));
      const col = g.down('gridcolumn[text=Code]'); const o = {};
      ids.forEach((id) => { const rec = g.getStore().getById(id); const node = rec && g.getView().getNode(rec); const cell = node && col && node.querySelector(col.getCellSelector());
        o[id] = { api: rec ? rec.get('codeImpression') : undefined, ecran: cell ? cell.textContent.trim() : null }; }); return o; }, [B3, V1]);
    ok('Web : rapprochement écran = API = base (QR code / Code-barres)', ecr2[B3] && ecr2[B3].api === base(B3) && ecr2[B3].ecran === attendu[base(B3)]
      && ecr2[V1] && ecr2[V1].api === base(V1) && ecr2[V1].ecran === attendu[base(V1)], JSON.stringify(ecr2) + ' base ' + base(B3) + '/' + base(V1));

    /* 9. secret garde illisible */
    const garde = colonnes(B3);
    q(`UPDATE t_rh_badge SET secret_chiffre = UNHEX('00112233445566778899AABBCCDDEEFF00112233445566778899AABBCCDDEEFF') WHERE id = '${B3}'`);
    const abime = colonnes(B3);
    r = await badge();
    ok('Secret gardé illisible : « Badge à réimprimer par l\'administrateur. », rien de tiré ni changé', r.j && r.j.success === false
      && r.j.message === 'Badge à réimprimer par l\'administrateur.' && colonnes(B3) === abime && garde !== abime, JSON.stringify(r.j));
    if (AVEC) { q(`UPDATE t_rh_badge SET code_impression = NULL WHERE id = '${B3}'`); }
    const abime2 = colonnes(B3);
    r = await badge();
    ok('Secret illisible, badge sans format gardé : même message, aucun nouveau secret', r.j && r.j.success === false && r.j.message === 'Badge à réimprimer par l\'administrateur.'
      && colonnes(B3) === abime2, JSON.stringify(r.j));

    /* 10. reprise */
    ok('Reprise : aucun badge déjà imprimé avec un secret gardé sans format d\'impression', q('SELECT COUNT(*) FROM t_rh_badge WHERE secret_hash IS NOT NULL AND nb_impressions > 0 AND code_impression IS NULL'
      + ` AND employe_id NOT IN ('${E}', '${E2}')`) === '0');

    /* journal */
    await new Promise((x) => setTimeout(x, 1500));
    const journal = fs.existsSync(JOURNAL) ? fs.readFileSync(JOURNAL, 'utf8').slice(tailleJournal) : '';
    ok('Journal du serveur : aucun secret de badge', secrets.length >= 2 && secrets.every((x) => journal.indexOf(x) < 0), secrets.length + ' secrets cherchés, ' + JOURNAL);
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    retirer();
    ok('Comptes, employés et badges d\'essai retirés', q(`SELECT COUNT(*) FROM t_user WHERE lg_USER_ID IN ('${U}', '${U2}')`) === '0'
      && q(`SELECT COUNT(*) FROM t_rh_badge WHERE employe_id IN ('${E}', '${E2}')`) === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
