/* PLAN DU 23/12, POINT 1 : GROUPES ET COMPAGNIES, FENETRE « GERER LES TIERS-PAYANT », LISTES EN API REST.
 *
 * Vrai chemin : icone « Gérer les tiers-payant » de la ligne d'un groupe d'essai (cree et retire par le test).
 *  1. la fenetre n'appelle plus aucune JSP ; ses deux listes viennent de v1/groupe-tierspayant/tiers-payants ;
 *  2. rapprochement ancienne page = route REST : memes lignes, meme ordre, memes totaux (associes ou non, recherches,
 *     pages) ; ecran = base ;
 *  3. « Tout basculer » a droite puis a gauche, avec une recherche : seuls les organismes trouves changent de groupe ;
 *  4. recherche lancee depuis la page 2 : la liste repart de la page 1 ;
 *  5. sans session : la route ne donne aucune donnee ; bilan : repartition des groupes identique a la fin.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirEcran, menuParent } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const base = (s, plus) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, ...plus, '-e', s], { encoding: 'utf8', maxBuffer: 1 << 27 }).replace(/\r/g, '').replace(/\n$/, '');
const q = (s) => base(s, ['-sN', '--raw']);
const exec = (s) => base(s, []);
const finir = () => { const ko = res.filter((x) => !x.c).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0); };
const NOM = 'ZZE2E GROUPE 2312';
const repartition = () => q("SET SESSION group_concat_max_len = 100000000; SELECT MD5(GROUP_CONCAT(CONCAT(lg_TIERS_PAYANT_ID, ':', IFNULL(lg_GROUPE_ID, '')) ORDER BY lg_TIERS_PAYANT_ID)) FROM t_tiers_payant");
const LIBRES = "FROM t_tiers_payant WHERE lg_GROUPE_ID IS NULL AND str_STATUT = 'enable'";

(async () => {
  exec(`DELETE FROM t_groupe_tierspayant WHERE str_LIBELLE = '${NOM}'`);
  const avant = repartition();
  /* ceux que le test peut rattacher : organismes sans groupe, peu nombreux a commencer par ces lettres */
  const mot = q(`SELECT LEFT(str_FULLNAME, 4) m ${LIBRES} AND str_FULLNAME REGEXP '^[A-Z]{4}' GROUP BY m HAVING COUNT(*) BETWEEN 2 AND 12 ORDER BY COUNT(*) DESC, m LIMIT 1`);
  exec(`INSERT INTO t_groupe_tierspayant (str_LIBELLE, str_ADRESSE, str_TELEPHONE) VALUES ('${NOM}', '', '')`);
  const G = q(`SELECT lg_GROUPE_ID FROM t_groupe_tierspayant WHERE str_LIBELLE = '${NOM}'`);
  const sauve = q(`SELECT lg_TIERS_PAYANT_ID ${LIBRES}`).split('\n');
  const b = await ENV_E2E.lancer(chromium);
  const err = [], jsp = [], rest = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirEcran(p, await menuParent(p, 'groupetierspayant'), q("SELECT str_VALUE FROM t_sous_menu WHERE str_COMPOSANT = 'groupetierspayant' LIMIT 1"), 'groupetierspayant');
    await p.waitForFunction(() => { const g = Ext.getCmp('groupetierspayantGrid'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    const vue = await p.evaluate(() => Ext.getCmp('groupetierspayantGrid').down('toolbar textfield').inputEl.id);
    await p.click('#' + vue); await p.keyboard.type(NOM, { delay: 10 }); await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
    const ligne = p.locator('#groupetierspayantGrid .x-grid-row').filter({ hasText: NOM }).first();
    await ligne.waitFor({ timeout: 20000 });
    p.on('request', (r) => { if (/\.jsp/.test(r.url())) { jsp.push(r.url()); } if (/groupe-tierspayant\/tiers-payants/.test(r.url())) { rest.push(r.url()); } });
    /* les deux listes du premier affichage, recues avant toute lecture */
    const deux = Promise.all(['associes=true|ws_groupe_tierspayant', 'associes=false|ws_groupe_notein'].map((m) => p.waitForResponse((r) => new RegExp(m).test(r.url()), { timeout: 60000 })));
    await ligne.locator('[data-qtip="Gérer les tiers-payant"]').first().click();
    await deux;
    const pret = () => p.waitForFunction(() => ['INGrid', 'notINGrid'].every((i) => Ext.getCmp(i) && Ext.getCmp(i).isVisible(true) && !Ext.getCmp(i).getStore().isLoading()), null, { timeout: 60000 }).then(() => p.waitForTimeout(600));
    await pret();
    const lire = (i) => p.evaluate((x) => { const s = Ext.getCmp(x).getStore(); return { total: s.getTotalCount(), page: s.currentPage, ids: s.getRange().map((r) => r.get('lgTIERSPAYANTID')) }; }, i);
    ok('1. Fenêtre ouverte : aucune JSP, deux listes par la route REST', jsp.length === 0 && rest.length >= 2, jsp.map((u) => u.split('/').pop()).join(' ') + ' / REST ' + rest.length);
    ok('2. Groupe neuf : aucun associé ; non associés affichés', (await lire('INGrid')).total === 0 && (await lire('notINGrid')).ids.length > 0, JSON.stringify([(await lire('INGrid')).total, (await lire('notINGrid')).total]));

    /* 2. ancienne page = route, sur un groupe reel et sur le groupe d'essai */
    const reel = q('SELECT lg_GROUPE_ID FROM t_tiers_payant WHERE lg_GROUPE_ID IS NOT NULL GROUP BY lg_GROUPE_ID ORDER BY COUNT(*) DESC LIMIT 1');
    const ecarts = []; let compares = 0;
    for (const g of [reel, G]) { for (const a of [true, false]) { for (const s of ['', mot, 'MU', '%', "O'"]) { for (const st of [0, 15]) {
      const r = await p.evaluate(async ([gr, as, rech, debut]) => {
        const params = 'lg_GROUPE_ID=' + gr + '&search_value=' + encodeURIComponent(rech) + '&start=' + debut + '&limit=15';
        const lire1 = async (u) => { const x = await fetch(u); try { const j = JSON.parse((await x.text()).trim()); return { total: Number(j.total), l: j.data.map((d) => d.lgTIERSPAYANTID + '#' + d.str_LIB + '#' + (d.str_GROUPE_LIB || '')) }; } catch (e) { return { total: 'illisible ' + x.status, l: [] }; } };
        return [await lire1('../webservices/configmanagement/groupe/' + (as ? 'ws_groupe_tierspayant.jsp' : 'ws_groupe_notein.jsp') + '?' + params), await lire1('../api/v1/groupe-tierspayant/tiers-payants?associes=' + as + '&' + params)];
      }, [g, a, s, st]);
      compares += r[1].l.length;
      if (JSON.stringify(r[0]) !== JSON.stringify(r[1])) { ecarts.push([g, a, s, st, r[0].total, r[1].total, r[0].l.length, r[1].l.length].join('/')); }
    } } } }
    ok('2. Ancienne page = route REST : 40 demandes identiques, ligne par ligne (' + compares + ' lignes)', ecarts.length === 0 && compares > 50, ecarts.join(' | '));

    /* 3. bascule avec recherche */
    const attendus = q(`SELECT lg_TIERS_PAYANT_ID FROM t_tiers_payant WHERE str_FULLNAME LIKE '${mot}%'`).split('\n');
    const chercher = async (champ, t) => { await p.click('#' + champ + '-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type(t, { delay: 30 });
      const rep = p.waitForResponse((r) => /tiers-payants|ws_groupe_/.test(r.url()), { timeout: 30000 }); await p.keyboard.press('Enter'); await rep; await pret(); };
    const suivante = p.waitForResponse((r) => /tiers-payants|ws_groupe_/.test(r.url()) && /page=2/.test(r.url()), { timeout: 30000 });
    await p.locator('#notINGrid .x-tbar-page-next').click(); await suivante; await pret();
    const page2 = await lire('notINGrid');
    await chercher('rechercher', mot);
    const trouve = await lire('notINGrid');
    ok('4. Recherche « ' + mot + ' » lancée depuis la page 2 : liste affichée depuis la page 1', page2.page === 2 && trouve.page === 1 && trouve.ids.length > 0 && trouve.ids.length === Math.min(15, trouve.total), JSON.stringify([page2.page, trouve.page, trouve.total, trouve.ids.length]));
    const autresGroupes = q(`SELECT COUNT(*) FROM t_tiers_payant WHERE lg_GROUPE_ID IS NOT NULL AND lg_TIERS_PAYANT_ID IN (${trouve.ids.map((x) => "'" + x + "'").join(',') || "''"})`);
    if (autresGroupes === '0' && trouve.total <= 15 && trouve.ids.length) {
      const basculer = async (texte) => { const rep = p.waitForResponse((r) => /groupe-tierspayant\/transaction/.test(r.url()), { timeout: 60000 });
        await p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first().click(); await rep; await p.waitForTimeout(800); await pret(); };
      await basculer('Tout basculer à droite');
      const dans = q(`SELECT lg_TIERS_PAYANT_ID FROM t_tiers_payant WHERE lg_GROUPE_ID = '${G}' ORDER BY 1`).split('\n');
      const ecran = await lire('INGrid');
      ok('3. Tout basculer à droite : exactement les organismes trouvés, écran = base', JSON.stringify(dans) === JSON.stringify([...trouve.ids].sort()) && JSON.stringify([...ecran.ids].sort()) === JSON.stringify(dans), dans.length + ' / ' + trouve.total + ' / écran ' + ecran.total);
      ok('3. Ils ne sont plus dans la liste des non associés', (await lire('notINGrid')).total === 0, (await lire('notINGrid')).total);
      await chercher('rechercherIN', mot);
      await basculer('Tout basculer à gauche');
      ok('3. Tout basculer à gauche : groupe vide, répartition d\'origine', q(`SELECT COUNT(*) FROM t_tiers_payant WHERE lg_GROUPE_ID = '${G}'`) === '0' && repartition() === avant && (await lire('INGrid')).total === 0);
    } else { ok('3. Jeu d\'essai de bascule (organismes sans groupe)', false, autresGroupes + ' ' + trouve.total + ' ' + attendus.length); }
    ok('1. Tout le parcours : aucune JSP appelée par l\'écran', jsp.filter((u) => !/ws_groupe_(tierspayant|notein)\.jsp\?lg_GROUPE_ID=\d+&search_value=[^&]*&start=/.test(u)).length === 0, jsp.length);
    const anonyme = await (await b.newContext()).request.get((process.env.BASE || 'http://localhost:8080/prestige') + '/api/v1/groupe-tierspayant/tiers-payants?associes=false&lg_GROUPE_ID=1');
    const ta = await anonyme.text();
    ok('5. Sans session : aucune donnée', !/lgTIERSPAYANTID/.test(ta), anonyme.status() + ' ' + ta.slice(0, 100));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally {
    await b.close().catch(() => {});
    exec(`UPDATE t_tiers_payant SET lg_GROUPE_ID = NULL WHERE lg_GROUPE_ID = '${G}' AND lg_TIERS_PAYANT_ID IN (${sauve.map((x) => "'" + x + "'").join(',')}); DELETE FROM t_groupe_tierspayant WHERE str_LIBELLE = '${NOM}'`);
  }
  ok('Bilan : répartition des groupes identique, groupe d\'essai retiré', repartition() === avant && q(`SELECT COUNT(*) FROM t_groupe_tierspayant WHERE str_LIBELLE = '${NOM}'`) === '0');
  finir();
})();
