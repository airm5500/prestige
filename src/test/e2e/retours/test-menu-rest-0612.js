/* MENU DE NAVIGATION PAR L'API REST (retour du 06/12/2026 : « pourquoi le tree est encore en jsp ? »).
 * Le menu de gauche lisait webservices/menumanagement/ws_tree_menu.jsp ; il lit maintenant api/v1/menu-navigation.
 * La JSP reste en place (anciens appels) : elle sert de reference.
 *
 * Vrai chemin : connexion par le formulaire, menu charge par l'ecran. Controles :
 *  1. rapprochement JSP = REST, menu par menu et sous-menu par sous-menu (id, text, aide, leaf, iconCls), pour six
 *     profils differents (Administrateur, Super Administrateur, Caissiere, Vendeur, Comptable, Pharmacien) ; menus sans
 *     sous-menu permis compris ;
 *  2. ecran = JSP : l'arbre du menu de l'ecran est celui de la JSP apres retrait des menus masques
 *     (correctifs-affichage.js) ;
 *  3. l'ecran lit la route REST une seule fois et ne lit plus la JSP ;
 *  4. modification du menu vue tout de suite (aucun cache) : sous-menu desactive, libelle et aide changes, sous-menu
 *     reactive ; JSP = REST a chaque etape ;
 *  5. sans session : 401, comme la JSP ;
 *  6. ergonomie : a 1280x600, 1366x768 et 1920x1080, l'entree la plus basse du plus long menu s'ouvre par de vrais clics ;
 *     aucune erreur JavaScript.
 * Donnees : un compte d'essai ZZE2E (profil change d'un passage a l'autre), retire a la fin ; le sous-menu modifie est
 * remis a l'identique.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sNr', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const LOGIN_ESSAI = 'zze2e-menu';
const PROFILS = ['Caissiere', 'Vendeur', 'Comptable', 'Pharmacien'];

/* lecture des deux sources depuis la page connectee */
const lire = (p) => p.evaluate(async () => {
  /* decodage selon le jeu de caracteres annonce, comme l'ecran (XMLHttpRequest) : la JSP repond en ISO-8859-1 */
  const un = async (u) => { const r = await fetch(u, { credentials: 'same-origin', cache: 'no-store' });
    const cs = ((r.headers.get('content-type') || '').match(/charset=([^;]+)/i) || [])[1] || 'utf-8';
    const t = new TextDecoder(cs.trim()).decode(await r.arrayBuffer()); return { statut: r.status, t, type: r.headers.get('content-type') }; };
  return { jsp: await un('../webservices/menumanagement/ws_tree_menu.jsp?node=root'), rest: await un('../api/v1/menu-navigation?node=root') };
});
const analyser = (t) => { try { return JSON.parse(t.trim()); } catch (e) { return null; } };
const cle = (o) => JSON.stringify(Object.keys(o).sort().reduce((a, k) => { a[k] = o[k]; return a; }, {}));
/* priorite de chaque sous-menu actif (par menu et composant), pour verifier l'ordre : entre priorites differentes
   l'ordre doit etre celui de la JSP ; a priorite egale il n'est garanti ni par la JSP ni par REST (l'ecran trie par libelle) */
let PRIO = {};
const lirePriorites = () => { PRIO = {}; q("SELECT CONCAT(m.str_DESCRIPTION, CHAR(1), IFNULL(s.str_COMPOSANT, ''), CHAR(1), s.int_PRIORITY) FROM t_sous_menu s JOIN t_menu m ON m.lg_MENU_ID = s.lg_MENU_ID WHERE s.str_Status = 'enable' AND m.str_Status = 'enable' AND m.lg_MODULE_ID = '1'")
  .split('\n').filter(Boolean).forEach((l) => { const [m, c, pr] = l.split('\u0001'); PRIO[m + '\u0001' + c] = Number(pr); }); };
const ordrePrioritesRespecte = (arbre) => (arbre || []).every((m) => (m.children || []).every((c, i, t) => i === 0
  || PRIO[m.text + '\u0001' + (t[i - 1].id || '')] <= PRIO[m.text + '\u0001' + (c.id || '')]));
/* comparaison champ par champ ; l'ordre des menus compte ; sous-menus : meme multiensemble, et chacun des deux arbres
   range par priorite (controle a part) */
function comparer(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) { return 'reponse illisible'; }
  if (a.length !== b.length) { return 'menus : ' + a.length + ' / ' + b.length; }
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (x.text !== y.text || x.iconCls !== y.iconCls) { return 'menu ' + i + ' : ' + x.text + ' / ' + y.text; }
    const kx = Object.keys(x).sort().join(), ky = Object.keys(y).sort().join();
    if (kx !== ky) { return 'champs du menu ' + x.text + ' : ' + kx + ' / ' + ky; }
    const cx = (x.children || []).map(cle).sort(), cy = (y.children || []).map(cle).sort();
    if (cx.join('\n') !== cy.join('\n')) { return 'sous-menus de ' + x.text + ' : ' + cx.filter((c) => cy.indexOf(c) < 0).concat(cy.filter((c) => cx.indexOf(c) < 0)).join(' | '); }
  }
  return '';
}
const resume = (a) => (a || []).reduce((s, m) => ({ menus: s.menus + 1, sous: s.sous + (m.children || []).length, vides: s.vides + ((m.children || []).length ? 0 : 1),
  aides: s.aides + (m.children || []).filter((c) => c.aide).length }), { menus: 0, sous: 0, vides: 0, aides: 0 });

async function session(b, login, taille) {
  const ctx = await b.newContext();
  const p = await ctx.newPage();
  await p.setViewportSize(taille || { width: 1366, height: 768 });
  const erreurs = []; p.on('pageerror', (x) => erreurs.push(String(x.message)));
  const appels = { jsp: 0, rest: 0 };
  p.on('request', (r) => { const u = r.url(); if (u.indexOf('ws_tree_menu.jsp') >= 0) { appels.jsp++; } if (u.indexOf('api/v1/menu-navigation') >= 0) { appels.rest++; } });
  await V.connexion(p, login, 'e2etest');
  const ecran = { jsp: appels.jsp, rest: appels.rest };
  return { ctx, p, erreurs, ecran };
}

/* arbre de l'ecran, et arbre de la JSP passe par le meme retrait des menus masques */
const arbres = (p, jsp) => p.evaluate((donnees) => {
  const plat = (racine) => racine.childNodes.map((m) => ({ text: m.get('text'), enfants: m.childNodes.map((c) => c.get('id') + '|' + c.get('text')).sort() }));
  const s = Ext.create('Ext.data.TreeStore', { root: { expanded: true, children: donnees } });
  if (window.PrestigeAffichage && window.PrestigeAffichage.masquerMenus) { window.PrestigeAffichage.masquerMenus(s.getRootNode()); }
  return { ecran: plat(Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()), jsp: plat(s.getRootNode()) };
}, jsp);

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const SOUS = q("SELECT s.lg_SOUS_MENU_ID FROM t_sous_menu s JOIN t_menu m ON m.lg_MENU_ID = s.lg_MENU_ID WHERE s.str_Status = 'enable' AND m.str_Status = 'enable' AND m.lg_MODULE_ID = '1' AND s.str_COMPOSANT IS NOT NULL ORDER BY s.lg_SOUS_MENU_ID LIMIT 1");
  /* etat d'origine en hexadecimal (NULL distingue), restaure tel quel */
  const ETAT = `SELECT CONCAT_WS(',', IFNULL(HEX(str_DESCRIPTION), 'NULL'), IFNULL(HEX(str_VALUE), 'NULL'), IFNULL(HEX(str_Status), 'NULL')) FROM t_sous_menu WHERE lg_SOUS_MENU_ID = '${SOUS}'`;
  const origine = q(ETAT);
  /* traces laissees par les connexions du compte d'essai (journal, etc.) : toutes les tables qui le referencent */
  const REFS = q("SELECT CONCAT(TABLE_NAME, '.', COLUMN_NAME) FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME = 't_user' AND REFERENCED_COLUMN_NAME = 'lg_USER_ID'").split(/\s+/).filter(Boolean);
  const retirerCompte = () => q(REFS.map((r) => { const [t, c] = r.split('.'); return `DELETE FROM ${t} WHERE ${c} = 'ZZE2E-MENU'`; }).join('; ') + `; DELETE FROM t_user WHERE lg_USER_ID = 'ZZE2E-MENU'`);
  try {
    lirePriorites();
    retirerCompte();
    /* 5. sans session */
    {
      const ctx = await b.newContext(); const p = await ctx.newPage();
      await p.goto(V.BASE + '/security/index.html', { waitUntil: 'domcontentloaded' });
      const r = await lire(p);
      ok('Sans session : JSP 401, REST 401', r.jsp.statut === 401 && r.rest.statut === 401, r.jsp.statut + ' / ' + r.rest.statut);
      await ctx.close();
    }

    /* 1 a 3 : comptes existants (Administrateur, Super Administrateur), puis un compte d'essai par profil */
    const comptes = [{ login: ENV_E2E.LOGIN, profil: 'Administrateur' }, { login: ENV_E2E.LOGIN_SUPPORT, profil: 'Super Administrateur' }]
      .concat(PROFILS.map((profil) => ({ login: LOGIN_ESSAI, profil })));
    let vides = 0, aides = 0;
    for (const c of comptes) {
      if (c.login === LOGIN_ESSAI) {
        retirerCompte();
        q(`INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_STATUT, lg_Language_ID, lg_SKIN_ID, b_CHANGE_PASSWORD, dt_CREATED, dt_UPDATED)
           SELECT 'ZZE2E-MENU', lg_EMPLACEMENT_ID, '${LOGIN_ESSAI}', str_TYPE, str_PASSWORD, 'ZZE2E', 'Menu', 'enable', lg_Language_ID, lg_SKIN_ID, 0, NOW(), NOW() FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';
           INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) SELECT 'ZZE2E-MENU', lg_ROLE_ID, 'ZZE2E-MENU', NOW() FROM t_role WHERE str_NAME = '${c.profil}' AND str_STATUT = 'enable' LIMIT 1`);
      }
      const s = await session(b, c.login);
      const r = await lire(s.p);
      const jsp = analyser(r.jsp.t), rest = analyser(r.rest.t);
      const ecart = comparer(jsp, rest), rs = resume(rest);
      vides += rs.vides; aides += rs.aides;
      ok(`${c.profil} : REST = JSP, champ par champ (${rs.menus} menus, ${rs.sous} sous-menus, ${rs.vides} sans sous-menu permis, ${rs.aides} aides)`,
        r.rest.statut === 200 && !ecart && rs.menus > 0, ecart || r.rest.statut + ' ' + r.rest.t.slice(0, 120));
      ok(`${c.profil} : sous-menus rangés par priorité, dans la JSP comme dans REST (ordre libre seulement à priorité égale)`,
        ordrePrioritesRespecte(jsp) && ordrePrioritesRespecte(rest) && Object.keys(PRIO).length > 0);
      ok(`${c.profil} : JSP en 200`, r.jsp.statut === 200, r.jsp.statut);
      const a = await arbres(s.p, jsp || []);
      ok(`${c.profil} : menu de l'écran = JSP après retrait des menus masqués`, JSON.stringify(a.ecran) === JSON.stringify(a.jsp) && a.ecran.length > 0,
        a.ecran.length + ' / ' + a.jsp.length + ' ' + (() => { for (let i = 0; i < a.ecran.length; i++) { const x = JSON.stringify(a.ecran[i]), y = JSON.stringify(a.jsp[i]);
          if (x !== y) { const ex = a.ecran[i].enfants, ey = (a.jsp[i] || { enfants: [] }).enfants; return a.ecran[i].text + ' : ' + ex.filter((e) => ey.indexOf(e) < 0).join(';') + ' // ' + ey.filter((e) => ex.indexOf(e) < 0).join(';'); } } return ''; })());
      ok(`${c.profil} : l'écran lit la route REST une fois et plus la JSP`, s.ecran.rest === 1 && s.ecran.jsp === 0, JSON.stringify(s.ecran));
      ok(`${c.profil} : aucune erreur JavaScript`, s.erreurs.length === 0, s.erreurs.join(' | '));
      await s.ctx.close();
    }
    ok('Jeux variés : menus sans sous-menu permis et aides rencontrés', vides > 0 && aides > 0, `${vides} menus vides, ${aides} aides`);
    retirerCompte();

    /* 4. modification du menu vue tout de suite */
    {
      const s = await session(b, ENV_E2E.LOGIN);
      const etape = async (nom, sql, attendu) => {
        q(sql);
        const r = await lire(s.p); const jsp = analyser(r.jsp.t), rest = analyser(r.rest.t);
        const trouve = (rest || []).some((m) => (m.children || []).some(attendu));
        ok(nom + ' : REST = JSP et modification vue tout de suite', !comparer(jsp, rest) && trouve, comparer(jsp, rest) || 'trouvé=' + trouve);
      };
      const id = q(`SELECT str_COMPOSANT FROM t_sous_menu WHERE lg_SOUS_MENU_ID = '${SOUS}'`);
      const r0 = analyser((await lire(s.p)).rest.t);
      ok('Précondition : le sous-menu modifié est visible du compte avant le changement', (r0 || []).some((m) => (m.children || []).some((x) => x.id === id)), id);
      await etape('Sous-menu désactivé', `UPDATE t_sous_menu SET str_Status = 'disable' WHERE lg_SOUS_MENU_ID = '${SOUS}'`, (x) => true);
      const r1 = analyser((await lire(s.p)).rest.t);
      ok('Sous-menu désactivé : absent de la route REST', !(r1 || []).some((m) => (m.children || []).some((x) => x.id === id)), id);
      await etape('Sous-menu réactivé, libellé et aide changés', `UPDATE t_sous_menu SET str_Status = 'enable', str_DESCRIPTION = 'ZZE2E libelle', str_VALUE = 'ZZE2E explication assez longue du menu' WHERE lg_SOUS_MENU_ID = '${SOUS}'`,
        (x) => x.id === id && x.text.indexOf('ZZE2E ') === 0 && x.aide === 'ZZE2E explication assez longue du menu');
      await etape('Aide plus courte que le libellé', `UPDATE t_sous_menu SET str_VALUE = 'ZZE2E' WHERE lg_SOUS_MENU_ID = '${SOUS}'`, (x) => x.id === id && x.aide === undefined);
      await s.ctx.close();
    }

    /* 6. ergonomie : entree la plus basse du plus long menu, par de vrais clics */
    for (const taille of [{ width: 1280, height: 600 }, { width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
      const s = await session(b, ENV_E2E.LOGIN, taille);
      const cible = await s.p.evaluate(() => {
        const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode();
        const m = r.childNodes.slice().sort((a, b) => b.childNodes.length - a.childNodes.length)[0];
        const e = m.childNodes.map((c) => c.get('text')).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base', numeric: true }));
        const n = m.childNodes.filter((c) => c.get('text') === e[e.length - 1])[0];
        return { parent: m.get('text'), entree: e[e.length - 1], n: e.length, xtype: n.get('id') };
      });
      let ouvert = false, err = '';
      try {
        const avant = await s.p.evaluate((x) => Ext.ComponentQuery.query(x).length, cible.xtype);
        await V.ouvrirMenu(s.p, cible.parent, cible.entree);
        await s.p.waitForFunction(([x, n]) => Ext.ComponentQuery.query(x).length > n, [cible.xtype, avant], { timeout: 60000 });
        ouvert = true;
      } catch (e) { err = e.message; }
      ok(`${taille.width}×${taille.height} : « ${cible.entree} » (dernière des ${cible.n} entrées de « ${cible.parent} ») ouverte par de vrais clics (écran ${cible.xtype})`, ouvert && !err, err);
      ok(`${taille.width}×${taille.height} : aucune erreur JavaScript`, s.erreurs.length === 0, s.erreurs.join(' | '));
      await s.ctx.close();
    }
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    try {
      const [lib, val, st] = origine.split(',').map((h) => (h === 'NULL' ? 'NULL' : `UNHEX('${h}')`));
      q(`UPDATE t_sous_menu SET str_DESCRIPTION = ${lib}, str_VALUE = ${val}, str_Status = ${st} WHERE lg_SOUS_MENU_ID = '${SOUS}'`);
      ok('Bilan : sous-menu remis à l\'identique', q(ETAT) === origine);
    } catch (e) { ok('Bilan : sous-menu', false, e.message); }
    try {
      retirerCompte();
      ok('Bilan : compte d\'essai retiré', q(`SELECT COUNT(*) FROM t_user WHERE str_LOGIN = '${LOGIN_ESSAI}'`) === '0'
        && REFS.every((r) => { const [t, c] = r.split('.'); return q(`SELECT COUNT(*) FROM ${t} WHERE ${c} = 'ZZE2E-MENU'`) === '0'; }));
    } catch (e) { ok('Bilan', false, e.message); }
    await b.close();
    const n = res.filter((r) => r.c).length;
    console.log(`\n${n}/${res.length} ${n === res.length ? 'OK' : 'ECHEC'}`);
    process.exitCode = n === res.length ? 0 : 1;
  }
})();
