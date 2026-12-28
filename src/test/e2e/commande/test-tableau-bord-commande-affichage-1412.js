/* RETOUR DU 14/12 : « Tableau de bord commande », mauvais affichage.
 *
 * Constat de l'utilisateur (profil charge de commande) : le panneau « Tableau de bord du chargé de commande » s'affiche
 * en etroite bande au milieu de l'image de fond, au lieu d'occuper la zone de contenu ; il ne redevient normal qu'apres
 * un clic sur « Prestige navigation ». Le defaut persiste apres vidage des caches.
 *
 * Parcours reel, par les gestes de l'utilisateur, avec un compte d'essai au role « Commande/Stock » (droit
 * P_CEC_TDB_COMMANDE, sans le tableau de bord de l'accueil) : connexion, accueil (Metro), puis
 *  1. clic sur la bulle du tableau de bord (achats du jour) ;
 *  2. de retour a l'accueil, GESTION DES COMMANDES puis « Tableau de bord commande » dans le volet.
 * A 1280x600 et 1366x768, aussitot le tableau ouvert puis 3 s plus tard (aucun clic entre les deux) :
 *  - le panneau occupe la zone de contenu (corps du panneau central) : largeur et hauteur a 95 % au moins, colle en
 *    haut a gauche (ecart de 12 px au plus), jamais plus grand que la zone ;
 *  - les tuiles « Achats du jour » et « Ruptures » sont visibles, entieres dans la fenetre, et ce sont elles qui
 *    recoivent le clic (rien par-dessus) ;
 *  - la molette fait defiler le tableau jusqu'a sa derniere carte, qui devient visible.
 * Non-regression : le tableau de bord de l'accueil (compte du test) occupe toujours la zone de contenu.
 * Bilan : compte d'essai, ses roles, sessions, journaux et preferences retires ; preferences du compte du test
 * inchangees.
 * Lancement seul : node src/test/e2e/commande/test-tableau-bord-commande-affichage-1412.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const V = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const TAILLES = [[1280, 600], [1366, 768]];
/* role charge de commande : « Commande/Stock » (capitale, laborex_v1_db) ou « Stock/Caisse » (autres copies), le premier
   qui a le droit du tableau de bord commande */
const ROLES_COMMANDE = ['Commande/Stock', 'Stock/Caisse'];
const COMPTE = { id: 'E2E-TDBC-AFF', login: 'e2e-tdbc-aff', mdp: 'E2e-Tdbc-14' };
const nettoyer = () => q(`DELETE FROM t_role_user WHERE lg_USER_ID = '${COMPTE.id}'; DELETE FROM t_event_log WHERE lg_USER_ID = '${COMPTE.id}';
  DELETE FROM t_session_utilisateur WHERE lg_USER_ID = '${COMPTE.id}'; DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '${COMPTE.id}';
  DELETE FROM t_user WHERE lg_USER_ID = '${COMPTE.id}'`);
const prefs = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(p.str_CLE, ':', MD5(IFNULL(p.txt_VALEUR, ''))) ORDER BY p.str_CLE), '') FROM t_preference_utilisateur p
  JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}'`);

async function accueil(p) {
  if (await p.locator('#mainmenumanager .prestige-metro .mt-tuile').count() === 0) { await p.click('.hdr-brand'); }
  await p.waitForFunction(() => document.querySelectorAll('#mainmenumanager .prestige-metro .mt-tuile').length > 0, null, { timeout: 60000 });
  await p.waitForFunction(() => { const b = document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)'); return b && !b.classList.contains('mt-bulle-attente'); }, null, { timeout: 60000 });
  await p.waitForTimeout(800);
}

/* place du tableau ouvert par rapport au corps du panneau central, tuiles visibles et cliquables */
const mesure = (p, xtype) => p.evaluate((x) => {
  const c = Ext.ComponentQuery.query(x).find((y) => y.isVisible(true));
  if (!c) { return null; }
  const z = Ext.getCmp('content-panel').body.dom.getBoundingClientRect(), r = c.getEl().dom.getBoundingClientRect();
  const tuiles = Array.from(c.body.dom.querySelectorAll('[data-tuile]')).map((t) => {
    const b = t.getBoundingClientRect(), d = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height / 2, 20));
    return { id: t.getAttribute('data-tuile'), l: Math.round(b.width), h: Math.round(b.height),
      entiere: b.width > 0 && b.height > 0 && b.top >= z.top - 1 && b.bottom <= Math.min(z.bottom, window.innerHeight) + 1 && b.left >= z.left - 1 && b.right <= z.right + 1,
      libre: !!d && t.contains(d) };
  });
  return { zone: { l: Math.round(z.width), h: Math.round(z.height), x: Math.round(z.left), y: Math.round(z.top) },
    panneau: { l: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top) }, tuiles };
}, xtype);

function controler(t, m, ids) {
  const z = m && m.zone, pn = m && m.panneau;
  ok(`${t} le panneau occupe la zone de contenu (largeur et hauteur >= 95 %, collé en haut à gauche, pas plus grand)`,
    m && pn.l >= z.l * 0.95 && pn.h >= z.h * 0.95 && pn.l <= z.l + 2 && pn.h <= z.h + 2 && Math.abs(pn.x - z.x) <= 12 && Math.abs(pn.y - z.y) <= 12, JSON.stringify(m && { zone: z, panneau: pn }));
  const vues = m ? m.tuiles.filter((x) => ids.includes(x.id)) : [];
  ok(`${t} tuiles ${ids.join(' et ')} visibles, entières et sans rien par-dessus`,
    vues.length === ids.length && vues.every((x) => x.entiere && x.libre && x.h >= 40), JSON.stringify(m && m.tuiles));
}

/* molette sur le tableau jusqu'a la derniere carte */
async function moletteJusquAuBout(p, xtype, t) {
  const r = await p.evaluate((x) => { const b = Ext.ComponentQuery.query(x).find((y) => y.isVisible(true)).body.dom.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + Math.min(120, b.height / 2) }; }, xtype);
  await p.mouse.move(r.x, r.y);
  for (let i = 0; i < 25; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(50); }
  await p.waitForTimeout(400);
  const fin = await p.evaluate((x) => {
    const c = Ext.ComponentQuery.query(x).find((y) => y.isVisible(true)), z = Ext.getCmp('content-panel').body.dom.getBoundingClientRect();
    const cartes = c.body.dom.querySelectorAll('.tb-carte'), d = cartes[cartes.length - 1];
    if (!d) { return null; }
    const b = d.getBoundingClientRect();
    return { haut: Math.round(b.top), bas: Math.round(b.bottom), zoneBas: Math.round(Math.min(z.bottom, window.innerHeight)), defile: c.body.dom.scrollTop };
  }, xtype);
  ok(`${t} la molette amène la dernière carte dans la zone`, fin && fin.defile > 0 && fin.haut < fin.zoneBas && fin.bas <= fin.zoneBas + 2, JSON.stringify(fin));
}

async function attendreTableau(p, xtype) {
  await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true) && c.body && c.body.dom.querySelector('.tb-carte')
    && /\d/.test((c.body.dom.querySelector('[data-tuile] .tb-v') || {}).textContent || '')), xtype, { timeout: 120000 });
}

(async () => {
  nettoyer();
  const prefsAvant = prefs();
  const erreurs = [];
  let b = null;
  try {
    const trouve = q(`SELECT CONCAT(r.lg_ROLE_ID, '|', r.str_NAME) FROM t_role r JOIN t_role_privelege rp ON rp.lg_ROLE_ID = r.lg_ROLE_ID JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
      WHERE p.str_NAME = 'P_CEC_TDB_COMMANDE' AND r.str_NAME IN (${ROLES_COMMANDE.map((x) => `'${x}'`).join(',')}) ORDER BY FIELD(r.str_NAME, ${ROLES_COMMANDE.map((x) => `'${x}'`).join(',')}) LIMIT 1`);
    const [role, nomRole] = trouve.split('|');
    COMPTE.role = nomRole;
    ok('Précondition : un rôle de chargé de commande a le droit du tableau de bord commande', !!role, trouve);
    if (!role) { throw new Error('aucun rôle de chargé de commande'); }
    q(`INSERT INTO t_user (lg_USER_ID, str_LOGIN, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_FUNCTION, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, int_CONNEXION)
       VALUES ('${COMPTE.id}', '${COMPTE.login}', MD5('${COMPTE.mdp}'), 'E2E', 'TDBC', '${COMPTE.role}', 'enable', '1', NOW(), 0);
       INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('${COMPTE.id}', '${role}', '${COMPTE.id}', NOW())`);
    b = await ENV_E2E.lancer(chromium);

    for (const [w, h] of TAILLES) {
      const T = `[${w}x${h}]`;
      const ctx = await b.newContext({ viewport: { width: w, height: h } });
      const p = await ctx.newPage();
      p.on('pageerror', (e) => erreurs.push(T + ' ' + e.message));
      await V.connexion(p, COMPTE.login, COMPTE.mdp);
      await accueil(p);

      /* 1. bulle de l'accueil */
      const r = await p.evaluate(() => { const x = document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)').getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
      const composant = await p.evaluate(() => document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)').getAttribute('data-composant'));
      ok(`${T} Bulle de l'accueil : elle ouvre le tableau de bord commande (profil ${COMPTE.role})`, composant === 'tableaubordcommande', composant);
      await p.mouse.click(r.x, r.y);
      await attendreTableau(p, 'tableaubordcommande');
      controler(`${T} Bulle, à l'ouverture :`, await mesure(p, 'tableaubordcommande'), ['achats', 'ruptures']);
      await p.waitForTimeout(3000);
      controler(`${T} Bulle, 3 s plus tard :`, await mesure(p, 'tableaubordcommande'), ['achats', 'ruptures']);
      await moletteJusquAuBout(p, 'tableaubordcommande', `${T} Bulle :`);

      /* 2. menu GESTION DES COMMANDES > Tableau de bord commande, depuis l'accueil */
      await accueil(p);
      await V.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tableau de bord commande');
      await attendreTableau(p, 'tableaubordcommande');
      controler(`${T} Menu, à l'ouverture :`, await mesure(p, 'tableaubordcommande'), ['achats', 'ruptures']);
      await p.waitForTimeout(3000);
      controler(`${T} Menu, 3 s plus tard :`, await mesure(p, 'tableaubordcommande'), ['achats', 'ruptures']);
      await moletteJusquAuBout(p, 'tableaubordcommande', `${T} Menu :`);
      await ctx.close();
    }

    /* non-regression, compte du test (tableau de l'accueil et tableau commande), meme session sans recharger :
       accueil -> bulle -> tableau de l'accueil ; menu -> tableau commande ; icone « Accueil » -> tableau de l'accueil
       (retour direct de la disposition « fit » a celle d'origine) ; menu -> tableau commande -> menu ordinaire non colle */
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push('accueil ' + e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await accueil(p);
    const r = await p.evaluate(() => { const x = document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)').getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
    await p.mouse.click(r.x, r.y);
    await attendreTableau(p, 'tableaubord');
    await p.waitForTimeout(1500);
    const accueilOk = (m) => m && m.panneau.l >= m.zone.l * 0.95 && m.panneau.h >= m.zone.h * 0.9 && m.tuiles.filter((x) => x.entiere && x.libre).length >= 2;
    const geo = (m) => JSON.stringify(m && { zone: m.zone, panneau: m.panneau });
    const disposition = () => p.evaluate(() => Ext.getCmp('content-panel').getLayout().type);
    let m = await mesure(p, 'tableaubord');
    const avant = { m, d: await disposition() };
    ok('[1366x768] Tableau de bord de l\'accueil par sa bulle : toujours sur toute la zone, tuiles visibles (non-régression)', accueilOk(m), geo(m) + ' ' + avant.d);
    await V.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tableau de bord commande');
    await attendreTableau(p, 'tableaubordcommande');
    controler('[1366x768] Compte du test, menu :', await mesure(p, 'tableaubordcommande'), ['achats', 'ruptures']);
    await p.click('.hdr-metro');
    await p.waitForFunction(() => !Ext.ComponentQuery.query('tableaubordcommande').length, null, { timeout: 30000 });
    await attendreTableau(p, 'tableaubord');
    await p.waitForTimeout(1500);
    m = await mesure(p, 'tableaubord');
    const d2 = await disposition();
    ok('[1366x768] Tableau commande puis icône « Accueil » : tableau de l\'accueil à la même place qu\'avant, disposition d\'origine rendue',
      accueilOk(m) && d2 === avant.d && Math.abs(m.panneau.h - avant.m.panneau.h) <= 2 && Math.abs(m.panneau.l - avant.m.panneau.l) <= 2, geo(m) + ' ' + d2 + ' / avant ' + geo(avant.m) + ' ' + avant.d);
    await p.mouse.move(700, 400);
    await p.waitForTimeout(1500);
    await V.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tableau de bord commande');
    await attendreTableau(p, 'tableaubordcommande');
    await p.mouse.move(700, 400);
    await p.waitForTimeout(1500);
    await V.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Commande en cours');
    await p.waitForFunction(() => Ext.ComponentQuery.query('commandesencours').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    const suivant = await p.evaluate(() => { const c = Ext.ComponentQuery.query('commandesencours').find((y) => y.isVisible(true)); const z = Ext.getCmp('content-panel').body.dom.getBoundingClientRect(), x = c.getEl().dom.getBoundingClientRect();
      return { zone: { l: Math.round(z.width), h: Math.round(z.height) }, ecran: { l: Math.round(x.width), h: Math.round(x.height), x: Math.round(x.left - z.left), y: Math.round(x.top - z.top) }, d: Ext.getCmp('content-panel').getLayout().type }; });
    ok('[1366x768] Tableau commande puis « Commande en cours » : l\'écran suivant occupe toujours la zone', suivant.ecran.l >= suivant.zone.l * 0.95 && suivant.ecran.h >= suivant.zone.h * 0.9 && suivant.ecran.x <= 12 && suivant.ecran.y <= 12, JSON.stringify(suivant));
    await ctx.close();

    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    nettoyer();
    ok('Bilan : compte d\'essai retiré (rôle, sessions, journaux, préférences), préférences du compte du test inchangées',
      q(`SELECT (SELECT COUNT(*) FROM t_user WHERE lg_USER_ID = '${COMPTE.id}') + (SELECT COUNT(*) FROM t_role_user WHERE lg_USER_ID = '${COMPTE.id}')
        + (SELECT COUNT(*) FROM t_session_utilisateur WHERE lg_USER_ID = '${COMPTE.id}') + (SELECT COUNT(*) FROM t_event_log WHERE lg_USER_ID = '${COMPTE.id}')
        + (SELECT COUNT(*) FROM t_preference_utilisateur WHERE lg_USER_ID = '${COMPTE.id}')`) === '0'
      && prefs() === prefsAvant, prefs() + ' / ' + prefsAvant);
    const n = res.filter((x) => x.c).length;
    console.log(`${n}/${res.length} PASS`);
    process.exit(n === res.length ? 0 : 1);
  }
})();
