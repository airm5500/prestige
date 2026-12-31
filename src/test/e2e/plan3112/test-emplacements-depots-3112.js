/* PLAN DU 31/12, POINT 1 : MENU « Emplacements/Depot » (GESTION DES TIERS-PAYANTS), presentation refaite.
 * Par les vues, 1280 x 600 : ecran colle au panneau, liste sur toute la largeur, fiche dans l'ecran (aucune fenetre) ;
 *  creation (agree puis extension), refus (champ vide, nom deja pris), modification, recherche et type (seuls, ensemble,
 *  vides), suppression confirmee sur l'icone (un clic sans second : rien), depot qui contient du stock : c'est dit.
 * Rapprochement : ligne de la liste = fiche rouverte = base. Bilan : un depot, un client et un compte par creation, un
 * rayon par depot d'extension ; un refus ne laisse rien ; sans le droit, le serveur refuse. */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const privilegeEssai = require('../support/privilege-essai');
const vues = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 320) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '--raw', '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const M = 'ZZE2E3112';
const droit = privilegeEssai(q, q, ENV_E2E.LOGIN, 'P_SM_EMPLACEMENT');
const compter = () => ['t_emplacement', 't_client', 't_compte_client', 't_zone_geographique'].map((t) => Number(q('SELECT COUNT(*) FROM ' + t)));
const base = (d) => q("SELECT CONCAT_WS('|', str_NAME, str_DESCRIPTION, lg_TYPEDEPOT_ID, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME, str_PHONE, IF(bool_SAME_LOCATION, 1, 0), str_STATUT) FROM t_emplacement WHERE str_DESCRIPTION = '" + d + "'");
function nettoyer() {
  const e = q("SELECT IFNULL(GROUP_CONCAT(CONCAT('''', lg_EMPLACEMENT_ID, '''')), '''-''') FROM t_emplacement WHERE str_DESCRIPTION LIKE '" + M + "%'");
  const c = q("SELECT IFNULL(GROUP_CONCAT(CONCAT('''', lg_CLIENT_ID, '''')), '''-''') FROM t_client WHERE str_FIRST_NAME LIKE '" + M + "%'");
  q("DELETE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID IN (" + e + '); DELETE FROM t_zone_geographique WHERE lg_EMPLACEMENT_ID IN (' + e + ');'
    + ' DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID IN (' + e + '); DELETE FROM t_compte_client WHERE lg_CLIENT_ID IN (' + c + '); DELETE FROM t_client WHERE lg_CLIENT_ID IN (' + c + ')');
}
(async () => {
  droit.remettre(); droit.reprendre(); nettoyer();
  const depart = compter();
  droit.accorder();
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1280, height: 600 } });
  const err = []; p.on('pageerror', (e) => err.push(e.message));
  const X = 'emplacement ';
  const pret = () => p.waitForFunction(() => { const g = Ext.ComponentQuery.query('emplacement #empGrille')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 30000 });
  const lignes = () => p.evaluate(() => Ext.ComponentQuery.query('emplacement #empGrille')[0].getStore().getRange().map((r) => r.getData()));
  const remplir = async (v) => { for (const [k, t] of Object.entries(v)) {
    if (k === 'typeDepotId') { await vues.choisir(p, X + '#emp_typeDepotId', t); } else if (k === 'memeLieu') { await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('emplacement #emp_memeLieu')[0].inputEl.id)); } else { await vues.saisir(p, X + '#emp_' + k, t); } } };
  const enregistrer = async (attendu) => { const r = attendu ? p.waitForResponse((x) => /emplacement-depot/.test(x.url()) && /POST|PUT/.test(x.request().method()), { timeout: 30000 }) : null;
    await vues.cliquer(p, X + '#empEnregistrer'); const j = r ? await (await r).json() : null; await p.waitForTimeout(700); await pret(); return j; };
  const erreur = () => p.evaluate(() => Ext.ComponentQuery.query('emplacement #empErreur')[0].el.dom.textContent);
  const fiche = () => p.evaluate(() => Ext.ComponentQuery.query('emplacement #empFiche')[0].isVisible());
  const fenetres = () => p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && !w.isXType('messagebox')).length + Ext.ComponentQuery.query('messagebox').filter((w) => w.isVisible()).length);
  const rangee = (t) => p.locator('[id^=emplacement] .x-grid-row').filter({ hasText: t }).filter({ visible: true }).first();
  const chercher = async (t) => { await vues.saisir(p, X + '#empRecherche', t); await p.waitForTimeout(700); await pret(); };
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirMenu(p, 'GESTION DES TIERS-PAYANTS', 'Emplacements/Depot');
    await p.mouse.click(1000, 33);
    await pret(); await p.waitForTimeout(600);
    const geo = await p.evaluate(() => { const r = (c) => { const x = Ext.ComponentQuery.query(c)[0].el.dom.getBoundingClientRect(); return { g: x.left, d: x.right, h: x.top, b: x.bottom }; }; return { e: r('emplacement'), g: r('emplacement #empGrille'), large: window.innerWidth }; });
    ok('Présentation : écran collé, liste sur toute la largeur, dans la fenêtre 1280 x 600', geo.e.d >= geo.large - 12 && geo.g.d - geo.g.g >= geo.e.d - geo.e.g - 24 && geo.g.b <= 601, JSON.stringify(geo));
    const actifs = Number(q("SELECT COUNT(*) FROM t_emplacement WHERE str_STATUT = 'enable' AND lg_EMPLACEMENT_ID <> '1'"));
    ok('Filtres vides : tous les dépôts actifs, jamais l\'officine', (await lignes()).length === Math.min(20, actifs) && !(await lignes()).some((l) => l.id === '1'), actifs);

    await vues.cliquer(p, X + '#empNouveau'); await p.waitForTimeout(400);
    await enregistrer(false);
    ok('Fiche vide : refus dans la fiche, champs nommés, rien d\'écrit, aucune fenêtre', /À renseigner : Libellé, Désignation, Type de dépôt/.test(await erreur()) && await fenetres() === 0 && String(compter()) === String(depart), await erreur());
    const A = { libelle: M + ' A', designation: M + ' DEPOT A', typeDepotId: 'DEPOT AGRE', localite: 'ABOBO', nom: M + 'KOFFI', prenom: "N'Dri", telephone: '0700000001' };
    await remplir(A);
    if (ENV_E2E.CAPTURES || process.env.E2E_CAPTURES) { await p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/emplacements-fiche-3112.png' }); }
    const r1 = await enregistrer(true);
    ok('Dépôt agréé créé : fiche refermée, base = saisie', r1.success && !(await fiche()) && base(A.designation) === [A.libelle, A.designation, '1', A.localite, A.nom, A.prenom, A.telephone, 0, 'enable'].join('|'), base(A.designation) + ' ' + JSON.stringify(r1));
    let c = compter();
    ok('Bilan : un dépôt, un client, un compte, aucun rayon', c[0] - depart[0] === 1 && c[1] - depart[1] === 1 && c[2] - depart[2] === 1 && c[3] === depart[3], c.map((x, i) => x - depart[i]));

    await vues.cliquer(p, X + '#empNouveau'); await p.waitForTimeout(400);
    const B = { libelle: M + ' B', designation: M + ' DEPOT A', typeDepotId: 'DEPOT EXTENSION', localite: 'YOPOUGON', nom: M + 'YAO', prenom: 'Awa', telephone: '0500000002', memeLieu: 1 };
    await remplir(B);
    const r2 = await enregistrer(true);
    ok('Nom déjà pris : refus nommé, saisie gardée, aucun client orphelin', r2.success === false && /s'appelle déjà/.test(await erreur()) && await fiche() && String(compter()) === String(c), await erreur());
    await vues.saisir(p, X + '#emp_designation', M + ' DEPOT B'); B.designation = M + ' DEPOT B';
    const r3 = await enregistrer(true);
    const d = compter();
    ok('Dépôt d\'extension créé, mêmes locaux, son rayon par défaut', r3.success && base(B.designation) === [B.libelle, B.designation, '2', B.localite, B.nom, B.prenom, B.telephone, 1, 'enable'].join('|') && d[0] - c[0] === 1 && d[1] - c[1] === 1 && d[2] - c[2] === 1 && d[3] - c[3] === 1, base(B.designation) + ' ' + d.map((x, i) => x - c[i]));

    await chercher(M);
    ok('Recherche seule : les deux', (await lignes()).length === 2);
    await vues.choisir(p, X + '#empFiltreType', 'DEPOT EXTENSION'); await p.waitForTimeout(500); await pret();
    ok('Recherche et type : le seul dépôt d\'extension', (await lignes()).map((l) => l.designation).join() === B.designation);
    await chercher('');
    const ext = Number(q("SELECT COUNT(*) FROM t_emplacement WHERE str_STATUT = 'enable' AND lg_TYPEDEPOT_ID = '2' AND lg_EMPLACEMENT_ID <> '1'"));
    ok('Type seul', (await lignes()).length === Math.min(20, ext) && (await lignes()).every((l) => l.typeDepotId === '2'), ext);
    await vues.cliquer(p, X + '#empTout'); await p.waitForTimeout(500); await pret();
    await chercher('%'); ok('« % » est un caractère, pas « tout »', (await lignes()).length === Number(q("SELECT COUNT(*) FROM t_emplacement WHERE str_STATUT = 'enable' AND lg_EMPLACEMENT_ID <> '1' AND CONCAT_WS(' ', str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME, str_PHONE) LIKE '%\\%%'")));
    await chercher(M);

    await rangee(A.designation).locator('img[data-qtip="Modifier ce dépôt"]').click(); await p.waitForTimeout(500);
    const lue = await p.evaluate(() => Ext.ComponentQuery.query('emplacement #empFiche')[0].getForm().getFieldValues());
    ok('Rapprochement : fiche rouverte = base', [lue.libelle, lue.designation, lue.typeDepotId, lue.localite, lue.nom, lue.prenom, lue.telephone, lue.memeLieu ? 1 : 0, 'enable'].join('|') === base(A.designation), JSON.stringify(lue));
    await vues.saisir(p, X + '#emp_localite', 'COCODY'); await vues.saisir(p, X + '#emp_telephone', '0100000003');
    const r4 = await enregistrer(true);
    ok('Modification : base et liste à jour, aucun client de plus', r4.success && /COCODY\|/.test(base(A.designation)) && (await rangee(A.designation).innerText()).includes('COCODY') && (await rangee(A.designation).innerText()).includes('0100000003') && String(compter()) === String(d), base(A.designation));

    const prod = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' LIMIT 1"), idB = q("SELECT lg_EMPLACEMENT_ID FROM t_emplacement WHERE str_DESCRIPTION = '" + B.designation + "'");
    q("INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED, dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION) VALUES ('" + M + "-S', '" + prod + "', 7, 7, NOW(), NOW(), '" + idB + "', 'enable', 0, 0)");
    await chercher(M); await vues.cliquer(p, X + '#empRecherche'); await p.keyboard.press('Enter'); await p.waitForTimeout(700); await pret(); /* meme texte : « Entrée » actualise */
    ok('Stock du dépôt affiché : 1 produit, 7 boîtes', /1 produit\s+7 boîtes/.test((await rangee(B.designation).innerText()).replace(/\s+/g, ' ')), (await rangee(B.designation).innerText()).replace(/\s+/g, ' '));
    if (process.env.E2E_CAPTURES) { await p.screenshot({ path: process.env.E2E_CAPTURES + '/emplacements-liste-3112.png' }); }
    await rangee(B.designation).locator('img[data-qtip="Supprimer ce dépôt"]').click(); await p.waitForTimeout(500);
    const conf = p.locator('.prestige-confirmer-icone'); const t = await conf.innerText();
    const boite = await conf.boundingBox();
    ok('Suppression : la confirmation dit ce que le dépôt contient, dans l\'écran', /ZZE2E3112 DEPOT B/.test(t) && /1 produit\(s\) en stock/.test(t) && boite.x >= 0 && boite.x + boite.width <= 1280, t);
    await p.waitForTimeout(5200);
    ok('Un seul clic : rien n\'est supprimé', /enable$/.test(base(B.designation)) && await conf.count() === 0);
    await rangee(A.designation).locator('img[data-qtip="Supprimer ce dépôt"]').click(); await p.waitForTimeout(600); await conf.click(); await p.waitForTimeout(1200); await pret();
    ok('Confirmée : dépôt A retiré de la liste, gardé en base (delete), dépôt B intact', /delete$/.test(base(A.designation)) && /enable$/.test(base(B.designation)) && (await lignes()).map((l) => l.designation).join() === B.designation, base(A.designation));

    droit.reprendre(); droit.retirer();
    /* les droits sont lus a la connexion : nouvelle session */
    const p2 = await (await b.newContext()).newPage(); await vues.connexion(p2, ENV_E2E.LOGIN, 'e2etest');
    const sans = await p2.evaluate(async () => { const f = async (m, u, c) => { const r = await fetch('../api/v1/emplacement-depot' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c }); return r.status + ' ' + (await r.text()).slice(0, 80); };
      return [await f('GET', ''), await f('POST', '', '{}'), await f('DELETE', '/1')]; });
    ok('Sans le droit : lecture, création et suppression refusées', sans.every((x) => /^40[13]|"success":false/.test(x) && !/Renseignez/.test(x)), sans.join(' ; '));
    ok('Aucune erreur JavaScript, aucune fenêtre', err.length === 0 && await fenetres() === 0, err.join(' | '));
  } catch (x) { ok('Parcours sans exception', false, x.stack); await p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/emplacements-erreur-3112.png' }).catch(() => {}); } finally {
    await b.close(); droit.reprendre(); droit.remettre(); nettoyer();
    ok('Retrait complet', String(compter()) === String(depart), compter() + ' / ' + depart);
  }
  const ko = res.filter((x) => !x.c).length; console.log((res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0);
})();
