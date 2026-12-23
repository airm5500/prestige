/* DETAIL D'UNE FACTURE DE GROUPE (demande du 23/12) : recherche, pagination et suppression dans la fenetre
 * « Voir les différentes factures » de « Factures Compagnies Ass ».
 *
 * Par les vrais clics : recherche par numero (Entree et bouton), par organisme, les deux ensemble, page 2, suppression
 * (confirmation dans le bouton). A chaque etape : lignes affichees = nombre annonce = base, et jamais une facture d'un
 * autre groupe portant le meme numero. Bilan exact de chaque suppression. Aucun appel a la FNE. Donnees ZZE2E creees
 * puis retirees par le test.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const E = require('../outils/ergonomie-ecran');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 900) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const lignes = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const M = 'ZZE2E-DET-' + process.pid, ZG = 'ZH' + process.pid, Z = 'ZD' + process.pid, Y = 'ZE' + process.pid;
const TABLES = ['t_facture', 't_facture_detail', 't_groupe_factures', 't_preenregistrement_compte_client_tiers_payent', 't_dossier_reglement', 't_reglement', 't_mvt_caisse', 't_event_log'];
const compter = () => TABLES.map((t) => Number(q('SELECT COUNT(*) FROM ' + t)));
const retirer = () => q(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${M}-DROIT'; DELETE FROM t_groupe_factures WHERE lg_FACTURES_ID LIKE '${M}-%'; DELETE FROM t_facture_detail WHERE lg_FACTURE_ID LIKE '${M}-%';
  DELETE FROM t_facture WHERE lg_FACTURE_ID LIKE '${M}-%'; DELETE FROM t_event_log WHERE dt_CREATED >= CURDATE() - INTERVAL 1 DAY AND str_DESCRIPTION REGEXP '${Z}[AB][0-9][0-9]|${Y}C[0-9]'`);

(async () => {
  const depart = compter(), droits0 = q('SELECT COUNT(*) FROM t_role_privelege');
  const [g1, g2] = lignes('SELECT lg_GROUPE_ID FROM t_groupe_tierspayant ORDER BY lg_GROUPE_ID LIMIT 2').map((l) => l[0]);
  /* deux organismes dont le nom ne designe qu'eux dans la liste deroulante */
  const orgs = lignes(`SELECT t.lg_TIERS_PAYANT_ID, t.str_FULLNAME FROM t_tiers_payant t WHERE t.str_STATUT = 'enable' AND t.str_FULLNAME REGEXP '^[A-Z][A-Z ]{4,18}[A-Z]$'
    AND (SELECT COUNT(*) FROM t_tiers_payant x WHERE x.str_FULLNAME LIKE CONCAT('%', t.str_FULLNAME, '%')) = 1 ORDER BY t.str_FULLNAME LIMIT 2`);
  if (!g2 || orgs.length < 2) { console.log('FAIL  Jeu d\'essai : deux groupes et deux organismes nécessaires'); process.exit(1); }
  const val = [];
  const f = (code, org, grp, paye) => val.push({ id: `${M}-${code}`, code: (code[0] === 'C' ? Y : Z) + code, org, grp, montant: 1000 + 37 * val.length, paye });
  const n2 = (n) => String(n).padStart(2, '0');
  /* 25 factures dans le groupe : 13 « A » du premier organisme, 8 « B » du second dont une soldee, 4 « C » d'un autre prefixe */
  for (let i = 1; i <= 13; i++) { f('A' + n2(i), orgs[0][0], g1, false); }
  for (let i = 1; i <= 8; i++) { f('B' + n2(i), orgs[1][0], g1, i === 8); }
  for (let i = 1; i <= 4; i++) { f('C' + i, orgs[1][0], g1, false); }
  /* meme numero de facture de groupe, autre groupe : ne doit jamais apparaitre */
  for (let i = 1; i <= 3; i++) { f('A9' + i, orgs[0][0], g2, false); }
  const b = await ENV_E2E.lancer(chromium), err = [];
  try {
    val.forEach((x) => q(`INSERT INTO t_facture (lg_FACTURE_ID, dt_DATE_FACTURE, dbl_MONTANT_CMDE, str_CODE_FACTURE, dbl_MONTANT_PAYE, dt_DEBUT_FACTURE, dt_FIN_FACTURE, int_NB_DOSSIER, str_CUSTOMER, tiersPayant, dbl_MONTANT_RESTANT, str_STATUT, dt_CREATED, dt_UPDATED, lg_TYPE_FACTURE_ID, dbl_MONTANT_Brut, montantVente, template)
        VALUES ('${x.id}', NOW(), ${x.montant}, '${x.code}', ${x.paye ? x.montant : 0}, CURDATE(), CURDATE(), 1, '${x.org}', '${x.org}', ${x.paye ? 0 : x.montant}, '${x.paye ? 'paid' : 'enable'}', NOW(), NOW(), '3', ${x.montant}, ${x.montant}, 0);
      INSERT INTO t_facture_detail (lg_FACTURE_DETAIL_ID, str_REF, dbl_MONTANT, dbl_MONTANT_PAYE, dbl_MONTANT_RESTANT, lg_FACTURE_ID, str_STATUT, dt_CREATED, dt_UPDATED, P_KEY, dbl_MONTANT_Brut, montantVente, dateOperation, taux)
        VALUES ('${x.id}-L', '${x.id}-D', ${x.montant}, 0, ${x.montant}, '${x.id}', 'enable', NOW(), NOW(), '${x.id}', ${x.montant}, ${x.montant}, NOW(), 80);
      INSERT INTO t_groupe_factures (int_AMOUNT, lg_GROUPE_ID, lg_FACTURES_ID, dt_DEBUT_FACTURE, dt_FIN_FACTURE, int_NB_DOSSIER, str_CODE_FACTURE, dt_CREATED, dt_UPDATED, int_PAYE)
        VALUES (${x.montant}, ${x.grp}, '${x.id}', CURDATE(), CURDATE(), 1, '${ZG}', NOW(), NOW(), 0);`));
    q(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED) SELECT '${M}-DROIT', ru.lg_ROLE_ID, p.lg_PRIVELEGE_ID, NOW() FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID JOIN t_privilege p ON p.str_NAME = 'P_SM_GROUPINVOICES'
       WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}' AND NOT EXISTS (SELECT 1 FROM t_role_privelege r WHERE r.lg_ROLE_ID = ru.lg_ROLE_ID AND r.lg_PRIVILEGE_ID = p.lg_PRIVELEGE_ID) LIMIT 1`);

    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await V.ouvrirMenu(p, 'FACTURATION', 'Factures Compagnies Ass');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('groupeInvoices')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(1000);
    await V.saisir(p, 'groupeInvoices #groupeSearch', ZG);
    await V.cliquer(p, 'groupeInvoices button[text=rechercher]');
    await p.waitForFunction((c) => { const s = Ext.ComponentQuery.query('groupeInvoices')[0].getStore(); return !s.isLoading() && s.getCount() === 2 && s.getAt(0).get('CODEFACTURE') === c; }, ZG, { timeout: 60000 });

    /* ANCIEN=fichier : rejoue le test sur une version anterieure de la fenetre, redefinie dans la page, sans redeployer */
    if (process.env.ANCIEN) {
      await p.addScriptTag({ path: process.env.ANCIEN });
      console.log('version antérieure en place : ' + await p.evaluate(() => /search_value/.test(String(testextjs.view.tierspayantmanagement.groupetierspayant.action.facturegroupe.prototype.onRechClick))));
    }
    const calme = async () => { await p.waitForTimeout(400); await p.waitForFunction(() => { const g = Ext.getCmp('goupInvoiceGRIDID'); return g && !g.getStore().isLoading(); }, null, { timeout: 60000 }); await p.waitForTimeout(300); };
    const ouvrir = async (grp) => {
      const h = await p.evaluateHandle((grp) => { const g = Ext.ComponentQuery.query('groupeInvoices')[0], s = g.getStore(), c = g.columns.filter((x) => x.isXType('actioncolumn'))[2];
        return g.getView().getNode(s.findBy((r) => String(r.get('lg_GROUPE_ID')) === grp)).querySelector('.x-grid-cell-' + c.id + ' img'); }, String(grp));
      await h.asElement().click();
      await p.waitForFunction(() => { const g = Ext.getCmp('goupInvoiceGRIDID'); return g && g.isVisible(true); }, null, { timeout: 30000 });
      await calme();
    };
    const fermer = async () => { await p.locator('.x-window .x-btn').filter({ visible: true, hasText: 'Fermer' }).first().click(); await p.waitForTimeout(300); };
    /* ce que l'utilisateur voit : numeros des lignes affichees, total et page annonces par la barre du bas */
    const vu = () => p.evaluate(() => { const g = Ext.getCmp('goupInvoiceGRIDID'), c = g.columns.filter((x) => x.dataIndex === 'str_CODE_FACTURE')[0], t = g.down('pagingtoolbar');
      return { codes: Array.from(g.getView().el.dom.querySelectorAll('.x-grid-cell-' + c.id)).map((e) => e.textContent.trim()).filter((t) => /\w/.test(t)), total: g.getStore().getTotalCount(), page: Number(t.down('#inputItem').getValue()) }; });
    const base = (filtre, org) => lignes(`SELECT t.str_CODE_FACTURE FROM t_facture t JOIN t_groupe_factures g ON g.lg_FACTURES_ID = t.lg_FACTURE_ID WHERE g.str_CODE_FACTURE = '${ZG}' AND g.lg_GROUPE_ID = ${g1} AND t.str_CODE_FACTURE LIKE '${filtre || ''}%' ${org ? `AND t.str_CUSTOMER = '${org}'` : ''}`).map((l) => l[0]).sort();
    const egal = (v, attendu) => v.total === attendu.length && v.codes.slice().sort().join() === attendu.join();
    const dire = (v, a) => `écran ${v.codes.length} lignes, total ${v.total}, page ${v.page} ; base ${a.length} ; ${v.codes.slice(0, 4).join(' ')}`;
    const suivante = async () => { await p.click('#' + await p.evaluate(() => Ext.getCmp('goupInvoiceGRIDID').down('pagingtoolbar').down('#next').getId())); await calme(); };
    const chercher = async (texte, bouton) => {
      await p.click('#rechecherFactureGroupe-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); if (texte) { await p.keyboard.type(texte); }
      if (bouton) { await V.cliquer(p, 'facturegroupe button[text=rechercher]'); } else { await p.keyboard.press('Enter'); }
      await calme();
    };
    const organisme = async (nom) => {
      await p.click('#lgTIERSPAYANTID-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete');
      if (nom) { await p.keyboard.type(nom, { delay: 20 }); await p.locator('.x-boundlist-item').filter({ visible: true, hasText: nom }).first().click({ timeout: 20000 }); } else { await p.keyboard.press('Tab'); }
      await calme();
    };
    const boutonSupprimer = async (code) => (await p.evaluateHandle((code) => { const g = Ext.getCmp('goupInvoiceGRIDID'), c = g.columns.filter((x) => x.isXType('actioncolumn'))[3];
      return g.getView().getNode(g.getStore().findExact('str_CODE_FACTURE', code)).querySelector('.x-grid-cell-' + c.id + ' img'); }, code)).asElement();
    const supprimer = async (code) => {
      await (await boutonSupprimer(code)).click(); await p.waitForTimeout(600);
      await p.click('.prestige-confirmer-icone', { timeout: 5000 });
      await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible() && m.down('#ok').isVisible()), null, { timeout: 60000 });
      const t = await V.texteMessage(p); await V.cliquer(p, 'messagebox{isVisible()} button[itemId=ok]'); await calme();
      return t;
    };

    /* --- ouverture et pagination --- */
    await ouvrir(g1);
    let v = await vu(), a = base(); const page1 = v;
    ok('Ouverture : 20 lignes sur 25, toutes du groupe', a.length === 25 && v.total === 25 && v.codes.length === 20 && v.codes.every((c) => a.includes(c)), dire(v, a));
    await suivante(); v = await vu();
    ok('Page 2 : les deux pages réunies = la base, sans doublon', v.page === 2 && page1.codes.concat(v.codes).sort().join() === a.join(), dire(v, a));

    /* --- recherche --- */
    await chercher(Z + 'B'); v = await vu(); a = base(Z + 'B');
    ok('Recherche lancée de la page 2 (Entrée) : lignes trouvées = base, retour en page 1', a.length === 8 && egal(v, a) && v.page === 1, dire(v, a));
    await chercher(Z + 'A', true); v = await vu(); a = base(Z + 'A');
    ok('Recherche par le bouton : lignes = base, sans les factures de l\'autre groupe', a.length === 13 && egal(v, a), dire(v, a));
    await chercher(Z + 'A07'); v = await vu();
    ok('Recherche d\'un numéro exact : une seule ligne', v.codes.join() === Z + 'A07' && v.total === 1, dire(v, [1]));
    await chercher(Z + 'X'); v = await vu();
    ok('Recherche sans résultat : liste vide', v.codes.length === 0 && v.total === 0, dire(v, []));
    await chercher(Z + 'B'); await organisme(orgs[0][1]); v = await vu();
    ok('Numéro et organisme sans facture commune : liste vide', v.codes.length === 0 && v.total === 0, dire(v, []));
    await chercher(''); v = await vu(); a = base('', orgs[0][0]);
    ok('Organisme seul : lignes = base', a.length === 13 && egal(v, a), dire(v, a));
    await organisme(''); await chercher('', true); v = await vu(); a = base();
    ok('Critères effacés : tout le groupe revient', v.total === 25 && v.codes.length === 20, dire(v, a));
    await chercher(Z); const r1 = await vu(); await suivante(); v = await vu(); a = base(Z);
    ok('Recherche conservée en page 2 : 21 trouvées sur 25, les deux pages = base', a.length === 21 && v.page === 2 && v.total === 21 && r1.codes.concat(v.codes).sort().join() === a.join(), dire(v, a));
    await E.controler(p, ok, { racine: 'facturegroupe', libelle: 'Détail du groupe', connus: [{ re: '^goupInvoiceGRIDID : titre de colonne coupe', tailles: ['1280x600', '1366x768', '1920x1080'], pourquoi: 'largeurs de colonnes du detail, non touchees par ce travail' }] });
    await fermer();

    /* --- suppression --- */
    let bilan = compter();
    const traces = (n) => { const c = compter(), d = c.map((x, i) => x - bilan[i]); bilan = c; return { ok: d.join() === [-n, -n, -n, 0, 0, 0, 0, n].join(), d: d.join() }; };
    await ouvrir(g1);
    const c1 = (await vu()).codes.find((c) => /A\d\d$/.test(c)); let m = await supprimer(c1), t = traces(1); v = await vu(); a = base();
    ok('Suppression dès l\'ouverture : les 24 autres factures du groupe restent, 20 affichées', /supprim/.test(m) && a.length === 24 && !a.includes(c1) && v.total === 24 && v.codes.length === 20 && v.codes.every((c) => a.includes(c)), m + ' ; ' + dire(v, a));
    ok('Bilan : facture, ligne et rattachement retirés une fois, une trace au journal, rien d\'autre', t.ok, t.d);
    await chercher(Z + 'B'); m = await supprimer(Z + 'B03'); t = traces(1); v = await vu(); a = base(Z + 'B');
    ok('Suppression pendant une recherche : la recherche reste appliquée', a.length === 7 && egal(v, a) && t.ok, dire(v, a) + ' ; ' + t.d);
    await (await boutonSupprimer(Z + 'B08')).click(); await p.waitForTimeout(600);
    ok('Facture soldée : aucune suppression proposée', await p.locator('.prestige-confirmer-icone').count() === 0 && base(Z + 'B08').length === 1);
    await fermer();

    /* derniere ligne de la derniere page : deux factures deplacees pour passer de 23 a 21, B08 rendue supprimable */
    q(`UPDATE t_groupe_factures SET lg_GROUPE_ID = ${g2} WHERE lg_FACTURES_ID IN ('${M}-C1','${M}-C2'); UPDATE t_facture SET str_STATUT = 'enable', dbl_MONTANT_PAYE = 0, dbl_MONTANT_RESTANT = dbl_MONTANT_CMDE WHERE lg_FACTURE_ID = '${M}-B08'`); bilan = compter();
    await ouvrir(g1); await suivante(); v = await vu();
    const c2 = v.codes[0], seule = v.codes.length === 1;
    if (seule) { await supprimer(c2); t = traces(1); v = await vu(); a = base(); }
    ok('Suppression de la seule ligne de la page 2 : retour aux 20 lignes de la page 1', seule && egal(v, a) && v.page === 1 && t.ok, dire(v, a) + ' ; ' + t.d);
    await fermer();
    ok('Autre groupe de même numéro : intact', q(`SELECT COUNT(*) FROM t_groupe_factures WHERE str_CODE_FACTURE = '${ZG}' AND lg_GROUPE_ID = ${g2} AND lg_FACTURES_ID LIKE '${M}-A9%'`) === '3');
    /* vrais groupes de plus d'une page (lecture seule) : chaque facture une fois et une seule sur l'ensemble des pages */
    const grands = lignes(`SELECT g.str_CODE_FACTURE, g.lg_GROUPE_ID, COUNT(*) FROM t_groupe_factures g JOIN t_facture t ON t.lg_FACTURE_ID = g.lg_FACTURES_ID WHERE g.str_CODE_FACTURE <> '${ZG}' GROUP BY 1, 2 HAVING COUNT(*) > 20 ORDER BY 3 DESC LIMIT 15`);
    const ecarts = await p.evaluate(async (gs) => { const r = []; for (const [c, g, n] of gs) { const ids = []; for (let s = 0; s < n; s += 20) { (await (await fetch(`../api/v1/groupe-tierspayant/invoice-details?CODEFACTURE=${encodeURIComponent(c)}&lg_GROUPE_ID=${g}&start=${s}&limit=20`)).json()).data.forEach((x) => ids.push(x.lg_FACTURE_ID)); }
      if (ids.length !== Number(n) || new Set(ids).size !== Number(n)) { r.push(c + '/' + g + ' : ' + new Set(ids).size + ' sur ' + n); } } return r; }, grands);
    ok('Vrais groupes de plus de 20 factures : pages sans doublon ni oubli', grands.length > 0 && ecarts.length === 0, grands.length + ' groupes ; écarts : ' + ecarts.join(' | '));
    ok('Aucune erreur JavaScript', err.length === 0, err.slice(0, 3).join(' | '));
  } catch (e) { ok('Déroulé sans erreur', false, String(e.stack).slice(0, 900) + ' ; page : ' + err.slice(0, 3).join(' | ')); } finally {
    await b.close();
    retirer();
    const fin = compter();
    ok('Remise en état : aucune donnée d\'essai restante, droits comme au départ', fin.slice(0, 7).join() === depart.slice(0, 7).join() && q('SELECT COUNT(*) FROM t_role_privelege') === droits0
      && q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= CURDATE() - INTERVAL 1 DAY AND str_DESCRIPTION REGEXP '${Z}[AB][0-9][0-9]|${Y}C[0-9]'`) === '0', fin.join('/'));
  }
  const bons = res.filter((r) => r.c).length;
  console.log(`${bons}/${res.length} controles au vert`);
  process.exit(bons === res.length ? 0 : 1);
})();
