/* PRODUITS « HORS CHIFFRE D'AFFAIRES » VENDUS AVEC DES PRODUITS COMPTES (analyse du 18/12, verification sur capitale).
 *
 * Menu « produits » : un article coche ne compte pas dans le chiffre d'affaires (t_famille.bool_ACCOUNT = 0, recopie
 * sur la ligne de vente, t_preenregistrement_detail.bool_ACCOUNT). Regle commune (retour du 05/12, test
 * plan0512/test-ticketz-balance-especes-0512.js) : le CA exclut ces lignes, quel que soit le type de vente.
 *
 * Lecture seule, sur les ventes deja en base (rien n'est ecrit). Periode : le dernier mois complet qui contient a la fois
 * des ventes mixtes, des ventes entierement hors CA et des lignes hors CA en vente carnet (choisi en base).
 * Par les clics (compte e2e) :
 *  1. ecran « Balance Vente/Caisse2 sans produits cochés » (periode, « rechercher ») : CA (montantTTC) et nombre de ventes ;
 *  2. ecran « Tableau bord pharmacien sans produits cochés » (periode, par jour, « rechercher ») : colonnes « C.A Net » et « Nbre Clients », jour par
 *     jour et au total ;
 *  3. base : somme des lignes comptees (bool_ACCOUNT = 1) moins leurs remises, par jour, memes filtres que la balance.
 * Rapprochements : balance = base ; tableau de bord = base, jour par jour ; nombre de ventes tableau de bord = balance.
 * Ecarts attendus sur l'ancien code (mesures du 18/12 sur novembre) : une vente ENTIEREMENT hors CA n'entre pas dans
 * le tableau de bord, mais son montant hors CA est quand meme retire (CA trop bas, vente non comptee) ; une ligne hors
 * CA en vente carnet n'est jamais retiree (CA trop haut).
 * Lancement seul : DB_TEST=capitale E2E_BASE_LIBRE=1 BASE=... node src/test/e2e/balance/test-hors-ca-rapprochement-1812.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').replace(/\n$/, '');
const lignes = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };

const U = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const E = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${U}'`);
const VENTES = `FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID
  JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID WHERE p.str_STATUT = 'is_Closed' AND p.imported = 0 AND p.lg_TYPE_VENTE_ID <> '5' AND u.lg_EMPLACEMENT_ID = '${E}'`;

/* dernier mois complet avec les trois cas : ventes mixtes, ventes entierement hors CA, hors CA en carnet */
const MOIS = q(`SELECT m FROM (SELECT DATE_FORMAT(x.j, '%Y-%m') m, SUM(x.mixte) mixtes, SUM(x.toutHors) toutHors, SUM(x.carnet) carnets FROM
  (SELECT DATE(p.dt_UPDATED) j, MAX(d.bool_ACCOUNT) > 0 AND MIN(d.bool_ACCOUNT) = 0 mixte, MAX(d.bool_ACCOUNT) = 0 toutHors,
   MIN(d.bool_ACCOUNT) = 0 AND p.lg_TYPE_VENTE_ID = '3' carnet ${VENTES} AND p.dt_UPDATED < DATE_FORMAT(CURDATE(), '%Y-%m-01')
   AND p.dt_UPDATED >= DATE_FORMAT(CURDATE(), '%Y-%m-01') - INTERVAL 6 MONTH GROUP BY p.lg_PREENREGISTREMENT_ID) x GROUP BY m) t
  WHERE mixtes > 0 AND toutHors > 0 AND carnets > 0 ORDER BY m DESC LIMIT 1`);
const DU = MOIS + '-01';
const AU = q(`SELECT LAST_DAY('${DU}')`);
const fr = (iso) => iso.split('-').reverse().join('/');

/* base : CA par jour = lignes comptees moins leurs remises */
function caBase() {
  const r = {};
  for (const [j, ca, hors] of lignes(`SELECT DATE_FORMAT(p.dt_UPDATED, '%d/%m/%Y'), SUM(CASE WHEN d.bool_ACCOUNT THEN d.int_PRICE - IFNULL(d.int_PRICE_REMISE, 0) ELSE 0 END),
      SUM(CASE WHEN d.bool_ACCOUNT THEN 0 ELSE d.int_PRICE END) ${VENTES} AND p.dt_UPDATED >= '${DU}' AND p.dt_UPDATED < DATE_ADD('${AU}', INTERVAL 1 DAY) GROUP BY 1`)) {
    r[j] = { ca: Math.round(Number(ca)), hors: Math.round(Number(hors)) };
  }
  return r;
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
  const err = [];
  p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    ok('Période choisie en base : un mois complet avec ventes mixtes, ventes entièrement hors CA et hors CA en carnet', /^\d{4}-\d{2}$/.test(MOIS), DU + ' → ' + AU);
    const base = caBase();
    const caTotal = Object.values(base).reduce((s, x) => s + x.ca, 0);
    const horsTotal = Object.values(base).reduce((s, x) => s + x.hors, 0);
    const [nbMixtes, nbToutHors, toutHorsMt, carnetHors] = q(`SELECT SUM(mixte), SUM(toutHors), SUM(CASE WHEN toutHors THEN tot ELSE 0 END), SUM(carnetHors) FROM
      (SELECT MAX(d.bool_ACCOUNT) > 0 AND MIN(d.bool_ACCOUNT) = 0 mixte, MAX(d.bool_ACCOUNT) = 0 toutHors, SUM(d.int_PRICE) tot,
       SUM(CASE WHEN p.lg_TYPE_VENTE_ID = '3' AND NOT d.bool_ACCOUNT THEN d.int_PRICE ELSE 0 END) carnetHors
       ${VENTES} AND p.dt_UPDATED >= '${DU}' AND p.dt_UPDATED < DATE_ADD('${AU}', INTERVAL 1 DAY) GROUP BY p.lg_PREENREGISTREMENT_ID) x`).split('\t').map(Number);
    ok('Jeu varié (base) : ventes mixtes, ventes entièrement hors CA, hors CA en carnet, plusieurs jours', nbMixtes > 0 && nbToutHors > 0 && carnetHors > 0 && Object.keys(base).length > 20,
      `CA compté ${caTotal} ; hors CA ${horsTotal} ; ${nbMixtes} ventes mixtes ; ${nbToutHors} ventes entièrement hors CA (${toutHorsMt}) ; hors CA carnet ${carnetHors} ; ${Object.keys(base).length} jours`);

    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* 1. balance */
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2 sans produits cochés');
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahssanscoches #balanceGrid').length > 0, null, { timeout: 60000 });
    await vues.saisir(p, 'balancesalecahssanscoches #dtStart', fr(DU));
    await vues.saisir(p, 'balancesalecahssanscoches #dtEnd', fr(AU));
    const repB = p.waitForResponse((r) => /balancesalecash/.test(r.url()) && !/pdf/.test(r.url()) && r.request().method() === 'GET', { timeout: 300000 });
    await vues.cliquer(p, 'balancesalecahssanscoches #rechercher');
    const rb = await repB;
    const jb = await rb.json();
    const bal = { ca: (jb.metaData || {}).montantTTC, ventes: (jb.metaData || {}).nbreVente };
    ok('Balance : la demande porte sur le mois choisi', rb.url().includes('dtStart=' + DU) && rb.url().includes('dtEnd=' + AU), rb.url().replace(/^.*\?/, ''));
    ok('Rapprochement balance = base : CA sans les lignes hors CA', bal.ca === caTotal, `balance ${bal.ca} / base ${caTotal}`);

    /* 2. tableau de bord, par jour */
    const menu = await p.evaluate(() => { let t = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'tableauPhamaSansCoches') { t = [n.parentNode.get('text'), n.get('text')]; } }); return t; });
    ok('Menu du tableau de bord trouvé', !!menu, JSON.stringify(menu));
    await vues.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('tableauPhamaSansCoches #dtEnd')[0]; return f && f.champPeriode && f.champPeriode.isVisible(true); }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await vues.saisirPeriode(p, 'tableauPhamaSansCoches #dtEnd', fr(DU), fr(AU));
    if (await p.evaluate(() => Ext.ComponentQuery.query('tableauPhamaSansCoches #monthly')[0].getValue())) { await vues.cliquer(p, 'tableauPhamaSansCoches #monthly'); }
    const repT = p.waitForResponse((r) => r.url().includes('/api/v1/tableau-board/tableau') && r.url().includes('dtStart=' + DU), { timeout: 300000 });
    await vues.cliquer(p, 'tableauPhamaSansCoches #rechercher');
    const rt = await repT;
    ok('Tableau de bord : la demande porte sur le mois choisi, par jour', rt.url().includes('dtEnd=' + AU) && !/monthly=true/.test(rt.url()), rt.url().replace(/^.*\?/, ''));
    await p.waitForTimeout(1000);
    const ecran = await p.evaluate(() => Ext.ComponentQuery.query('tableauPhamaSansCoches #tableauBoardGrid')[0].getStore().getRange()
      .map((x) => ({ jour: x.get('dateOperation'), ca: x.get('Ca net'), clients: x.get('Nbre Clients') })));
    const ecranCa = ecran.reduce((s, x) => s + (x.ca || 0), 0);
    const ecranClients = ecran.reduce((s, x) => s + (x.clients || 0), 0);
    const ecarts = [];
    for (const [j, v] of Object.entries(base)) {
      const e = ecran.find((x) => x.jour === j) || { ca: 0 };
      if (e.ca !== v.ca) { ecarts.push(`${j} : écran ${e.ca} / base ${v.ca} (hors CA du jour ${v.hors})`); }
    }
    ok('Rapprochement tableau de bord = base, jour par jour : « C.A Net » sans les lignes hors CA', ecarts.length === 0 && ecran.length > 0,
      `${ecarts.length} jour(s) en écart sur ${Object.keys(base).length} : ` + ecarts.slice(0, 8).join(' | '));
    ok('Rapprochement total : « C.A Net » du tableau de bord = CA de la balance = base', ecranCa === caTotal && ecranCa === bal.ca,
      `tableau de bord ${ecranCa} / balance ${bal.ca} / base ${caTotal} ; écart ${ecranCa - caTotal}`);
    ok('Rapprochement : « Nbre Clients » du tableau de bord = nombre de ventes de la balance (une vente entièrement hors CA est une vente)',
      ecranClients === bal.ventes, `tableau de bord ${ecranClients} / balance ${bal.ventes} ; écart ${ecranClients - bal.ventes} ; ventes entièrement hors CA ${nbToutHors}`);
    ok('Aucun « C.A Net » négatif', ecran.every((x) => (x.ca || 0) >= 0));
    ok('Bilan : lecture seule, aucune vente écrite pendant le test', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE dt_CREATED >= NOW() - INTERVAL 10 MINUTE AND lg_USER_ID = '${U}'`) === '0');
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || e.message);
  } finally {
    await b.close();
  }
  const ko = res.filter((x) => !x.c).length;
  console.log(`${res.length - ko}/${res.length} ${ko ? 'ECHEC' : 'OK'}`);
  process.exit(ko ? 1 : 0);
})();
