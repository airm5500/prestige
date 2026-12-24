/* PLAN DU 23/12, POINT 2 : GESTION DES EMPLACEMENTS, BOUTON « BASCULER », LA RECHERCHE DE PRODUIT NE DONNAIT RIEN.
 *
 * Regression du passage en REST (13/09/2026) : sans emplacement d'origine, l'ancienne page cherchait dans tous les
 * emplacements ; la route REST cherchait les produits « de l'emplacement vide ».
 * Vrai chemin : menu Emplacement, bouton « Basculer » du haut, recherche au clavier.
 *  1. rapprochement ecran = base : total, page affichee, emplacement de chaque produit, plusieurs debuts de nom, CIP ;
 *  2. recherche lancee depuis la page 2 : la liste repart de la page 1 ; page suivante = suite de la base ;
 *  3. avec un emplacement d'origine : seulement ses produits (regle inchangee) ;
 *  4. bilan : un produit coche puis bascule change seul d'emplacement ; il est remis ;
 *  5. « tout » sans origine ni recherche : refuse par le serveur, rien ne change.
 */
const { chromium } = require('playwright-core');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, menuParent, cliquer } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const base = (s, plus) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, ...plus, '-e', s], { encoding: 'utf8', maxBuffer: 1 << 27 }).replace(/\r/g, '').replace(/\n$/, '');
const q = (s) => base(s, ['-sN', '--raw']);
const exec = (s) => base(s, []);
const finir = () => { const ko = res.filter((x) => !x.c).length; console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK')); process.exit(ko ? 1 : 0); };
const repartition = () => q("SET SESSION group_concat_max_len = 100000000; SELECT MD5(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', IFNULL(lg_ZONE_GEO_ID, '')) ORDER BY lg_FAMILLE_ID)) FROM t_famille");
/* la bascule ecrit la fiche ET le lien t_famille_zonegeo : les deux sont gardes puis remis tels quels */
const garder = (id) => exec(`DROP TABLE IF EXISTS e2e_2312_zf; DROP TABLE IF EXISTS e2e_2312_zl; CREATE TABLE e2e_2312_zf AS SELECT lg_FAMILLE_ID, lg_ZONE_GEO_ID FROM t_famille WHERE lg_FAMILLE_ID = '${id}';
  CREATE TABLE e2e_2312_zl AS SELECT * FROM t_famille_zonegeo WHERE lg_FAMILLE_ID = '${id}'`);
const remettre = (id) => exec(`UPDATE t_famille f JOIN e2e_2312_zf s USING (lg_FAMILLE_ID) SET f.lg_ZONE_GEO_ID = s.lg_ZONE_GEO_ID; DELETE FROM t_famille_zonegeo WHERE lg_FAMILLE_ID = '${id}';
  INSERT INTO t_famille_zonegeo SELECT * FROM e2e_2312_zl; DROP TABLE e2e_2312_zf; DROP TABLE e2e_2312_zl`);
const liens = () => q("SELECT CONCAT_WS('/', COUNT(*), SUM(CRC32(CONCAT_WS(':', lg_FAMILLE_ZONEGEO_ID, lg_FAMILLE_ID, lg_ZONE_GEO_ID)))) FROM t_famille_zonegeo");
const texteSql = (s) => s.replace(/'/g, "''");
/* debuts de nom de 3 lettres : un petit, un de plusieurs pages, un sur plusieurs emplacements */
const DEBUTS = q(`SELECT d FROM (SELECT LEFT(str_NAME, 3) d, COUNT(*) n, COUNT(DISTINCT lg_ZONE_GEO_ID) z FROM t_famille WHERE str_STATUT = 'enable' AND lg_ZONE_GEO_ID IS NOT NULL AND str_NAME REGEXP '^[A-Z]{3}'
  GROUP BY d HAVING n BETWEEN 32 AND 200 AND z > 1 ORDER BY n DESC LIMIT 2) x UNION SELECT 'DOL'`).split('\n');

(async () => {
  const avant = repartition(), liensAvant = liens();
  let remis = null;
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, await menuParent(p, 'zonegeographiquemanager'), 'Emplacement');
    await p.waitForFunction(() => { const g = Ext.getCmp('zonegeographiquegridID'); return g && g.isVisible(true) && g.getStore().getCount() > 0 && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await cliquer(p, 'button[text=Basculer]');
    const pret = () => p.waitForFunction(() => { const g = Ext.getCmp('basculID'); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 }).then(() => p.waitForTimeout(500));
    await pret();
    const lire = () => p.evaluate(() => { const s = Ext.getCmp('basculID').getStore(); return { total: s.getTotalCount(), page: s.currentPage, ids: s.getRange().map((r) => r.get('lg_FAMILLE_ID')), lib: s.getRange().map((r) => r.get('str_DESCRIPTION')), rangs: Ext.getCmp('basculID').getView().getNodes().length }; });
    const chercher = async (t) => {
      await p.click('#rechercher-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type(t, { delay: 30 });
      const rep = p.waitForResponse((r) => /zones-geographiques\/produits/.test(r.url()), { timeout: 30000 });
      await p.keyboard.press('Enter'); await rep; await pret();
      return lire();
    };
    const filtre = (t, zone) => `f.str_STATUT = 'enable' AND f.lg_ZONE_GEO_ID IS NOT NULL AND (f.str_NAME LIKE '${texteSql(t)}%' OR f.int_CIP LIKE '${t}%' OR f.int_EAN13 LIKE '${t}%')` + (zone ? ` AND f.lg_ZONE_GEO_ID = '${zone}'` : '');
    const nb = (t, z) => Number(q('SELECT COUNT(*) FROM t_famille f WHERE ' + filtre(t, z)));
    const ids = (t, z) => new Set(q('SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE ' + filtre(t, z)).split('\n'));
    const cip = q("SELECT int_CIP FROM t_famille WHERE str_STATUT = 'enable' AND lg_ZONE_GEO_ID IS NOT NULL AND LENGTH(int_CIP) = 7 ORDER BY lg_FAMILLE_ID LIMIT 1 OFFSET 40");
    for (const t of [...DEBUTS, cip]) {
      const e = await chercher(t.toLowerCase()), n = nb(t), tous = ids(t);
      ok('1. Recherche « ' + t.toLowerCase() + ' » : total de l\'écran = base (' + n + '), chaque ligne attendue', n > 0 && e.total === n && e.ids.length === Math.min(15, n) && e.rangs === e.ids.length && e.ids.every((x) => tous.has(x)), JSON.stringify([e.total, e.page, e.ids.length]));
      const zones = e.ids.map((x) => q(`SELECT z.str_LIBELLEE FROM t_famille f JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID WHERE f.lg_FAMILLE_ID = '${x}'`));
      ok('1. Recherche « ' + t.toLowerCase() + ' » : emplacement affiché = base', e.ids.length > 0 && zones.every((z, i) => z.trim() === String(e.lib[i]).trim()), JSON.stringify(e.lib.slice(0, 3)));
    }
    /* 2. pagination */
    const grand = DEBUTS[0];
    const p1 = await chercher(grand);
    await p.locator('#basculID .x-tbar-page-next').click(); await p.waitForTimeout(400); await pret();
    const p2 = await lire();
    ok('2. Page 2 : autres produits du même résultat', p2.page === 2 && p2.total === p1.total && p2.ids.length > 0 && p2.ids.every((x) => !p1.ids.includes(x) && ids(grand).has(x)), JSON.stringify([p2.page, p2.total, p2.ids.length]));
    const autre = await chercher('DOL');
    ok('2. Recherche lancée depuis la page 2 : liste affichée depuis la page 1', autre.page === 1 && autre.ids.length === Math.min(15, nb('DOL')) && autre.ids.length > 0, JSON.stringify([autre.page, autre.ids.length]));
    /* 4. bascule d'un seul produit trouve par la recherche */
    const cible = autre.ids[0];
    const origine = q(`SELECT lg_ZONE_GEO_ID FROM t_famille WHERE lg_FAMILLE_ID = '${cible}'`);
    const id0 = await p.evaluate(() => Ext.getCmp('basculID').getView().getNode(0).id);
    await p.locator('#' + id0 + ' .x-grid-checkcolumn').click();
    const choisirDestination = async (o1) => {
      await p.click('#' + await p.evaluate(() => Ext.getCmp('zoneDESID').getEl().down('.x-form-trigger').id));
      await p.waitForFunction(() => { const c = Ext.getCmp('zoneDESID'); return c.isExpanded && !c.getStore().isLoading() && c.getStore().getCount() > 1; }, null, { timeout: 20000 });
      const dest = await p.evaluate((o) => { const c = Ext.getCmp('zoneDESID'); const i = c.getStore().findBy((r) => r.get('lg_ZONE_GEO_ID') !== o && !!r.get('lg_ZONE_GEO_ID')); return { i, id: c.getStore().getAt(i).get('lg_ZONE_GEO_ID') }; }, o1);
      await p.locator('.x-boundlist-item').filter({ visible: true }).nth(dest.i).click();
      return dest;
    };
    const dest = await choisirDestination(origine);
    garder(cible); remis = [cible];
    const rep = p.waitForResponse((r) => /zones-geographiques\/basculer/.test(r.url()), { timeout: 60000 });
    await p.locator('.x-window .x-toolbar-footer .x-btn').filter({ visible: true, hasText: 'Basculer' }).click();
    const o = await (await rep).json();
    ok('4. Produit coché puis basculé : son emplacement change', o.status === 1 && q(`SELECT lg_ZONE_GEO_ID FROM t_famille WHERE lg_FAMILLE_ID = '${cible}'`) === dest.id, JSON.stringify(o));
    remettre(cible); remis = null;
    ok('4. Bilan : ce produit seul avait changé (répartition identique une fois remis)', repartition() === avant);
    /* 3 et 5 : route, memes parametres que l'ecran */
    const appel = (u) => p.evaluate(async (x) => (await fetch(x)).json(), u);
    const zr = await appel('../api/v1/zones-geographiques/produits?zoneID=' + encodeURIComponent(origine) + '&search_value=dol&page=1&start=0&limit=15');
    ok('3. Avec un emplacement d\'origine : seulement ses produits', zr.total === nb('DOL', origine) && zr.data.every((x) => ids('DOL', origine).has(x.lg_FAMILLE_ID)), zr.total + ' / ' + nb('DOL', origine));
    const tout = await p.evaluate(async (d) => (await fetch('../api/v1/zones-geographiques/basculer', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ MODE_SELECTION: 'ALL', zoneID: d, zoneIDO: '', search_value: '', uncheckedList: '[]', recordsToSend: '[]' }).toString() })).text(), dest.id);
    ok('5. « Tout » sans origine ni recherche : rien ne change', repartition() === avant && !/"status":1/.test(tout), tout.slice(0, 200));
    /* 6. recherche faite seulement de jokers = recherche vide. Tous les autres produits sont exclus de la demande : si le
       refus manque, un seul produit bouge, et il est remis. */
    const exclus = JSON.stringify(q("SELECT lg_FAMILLE_ID FROM t_famille").split('\n').filter((x) => x !== cible));
    garder(cible); remis = [cible];
    const jokers = [];
    for (const s of ['%', '%%', '_', ' % ', '_%_']) {
      const r = await p.evaluate(async ([d, r1, ex]) => (await fetch('../api/v1/zones-geographiques/basculer', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ MODE_SELECTION: 'ALL', zoneID: d, zoneIDO: '', search_value: r1, uncheckedList: ex, recordsToSend: '[]' }).toString() })).text(), [dest.id, s, exclus]);
      if (/"status":1/.test(r) || repartition() !== avant) { jokers.push(s + ' ' + r.slice(0, 80)); remettre(cible); garder(cible); }
    }
    remettre(cible); remis = null;
    ok('6. « Tout » avec une recherche de jokers (% ou _) : refusé, rien ne change', jokers.length === 0 && repartition() === avant, jokers.join(' | '));
    /* 7. texte modifie sans relancer la recherche : la bascule porte sur la liste affichee (demande lue, pas envoyee) */
    /* message de fin de la bascule precedente : ferme comme l'utilisateur */
    const okMsg = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' });
    if (await okMsg.count()) { await okMsg.first().click(); await p.waitForTimeout(500); await pret(); }
    await chercher('dol');
    await p.click('#selectALL-inputEl');
    await choisirDestination(origine);
    await p.click('#rechercher-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type('d');
    let envoye = null;
    await p.route(/zones-geographiques\/basculer/, async (r) => { envoye = new URLSearchParams(r.request().postData()); /* serveur lent : le message arrive apres la demande */ await new Promise((f) => setTimeout(f, 800)); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"status":0,"message":"essai"}' }); });
    await p.locator('.x-window .x-toolbar-footer .x-btn').filter({ visible: true, hasText: 'Basculer' }).click();
    for (let i = 0; i < 40 && !envoye; i++) { await p.waitForTimeout(150); }
    ok('7. Recherche modifiée sans être relancée : la bascule porte sur la liste affichée (« dol »)', !!envoye && envoye.get('MODE_SELECTION') === 'ALL' && envoye.get('search_value') === 'dol', envoye && envoye.toString().slice(0, 160));
    /* 8. recherche coupee par le reseau : la liste d'avant reste affichee, la bascule porte sur elle */
    await okMsg.first().waitFor({ timeout: 15000 }); await okMsg.first().click(); await p.waitForTimeout(500); await pret();
    const l1 = await chercher('dol');
    await p.route(/zones-geographiques\/produits/, (r) => r.abort());
    await p.click('#rechercher-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type('para');
    await p.keyboard.press('Enter'); await p.waitForTimeout(1500);
    await p.unroute(/zones-geographiques\/produits/);
    const l2 = await lire();
    if (await okMsg.count()) { await okMsg.first().click(); await p.waitForTimeout(300); }
    if (!(await p.evaluate(() => Ext.getCmp('selectALL').getValue()))) { await p.click('#selectALL-inputEl'); }
    if (!(await p.evaluate(() => Ext.getCmp('zoneDESID').getValue()))) { await choisirDestination(origine); }
    envoye = null;
    await p.locator('.x-window .x-toolbar-footer .x-btn').filter({ visible: true, hasText: 'Basculer' }).click();
    for (let i = 0; i < 40 && !envoye; i++) { await p.waitForTimeout(150); }
    ok('8. Recherche en échec : la bascule porte sur la liste restée affichée (« dol »)', l2.ids.join() === l1.ids.join() && !!envoye && envoye.get('search_value') === 'dol', JSON.stringify([l1.ids.length, l2.ids.length, envoye && envoye.get('search_value')]));
    /* 8 bis. emplacement d'origine choisi, liste coupee par le reseau : l'origine envoyee reste celle de la liste affichee */
    await okMsg.first().waitFor({ timeout: 15000 }); await okMsg.first().click(); await p.waitForTimeout(500); await pret();
    const l3 = await chercher('dol');
    const zoneAvant = await p.evaluate(() => Ext.getCmp('zoneID').getValue() || '');
    await p.route(/zones-geographiques\/produits/, (r) => r.abort());
    await p.click('#' + await p.evaluate(() => Ext.getCmp('zoneID').getEl().down('.x-form-trigger').id));
    await p.waitForFunction(() => { const c = Ext.getCmp('zoneID'); return c.isExpanded && !c.getStore().isLoading() && c.getStore().getCount() > 1; }, null, { timeout: 20000 });
    await p.locator('.x-boundlist-item').filter({ visible: true }).nth(1).click();
    await p.waitForTimeout(1500);
    await p.unroute(/zones-geographiques\/produits/);
    const l4 = await lire();
    if (await okMsg.count()) { await okMsg.first().click(); await p.waitForTimeout(300); }
    if (!(await p.evaluate(() => Ext.getCmp('selectALL').getValue()))) { await p.click('#selectALL-inputEl'); }
    if (!(await p.evaluate(() => Ext.getCmp('zoneDESID').getValue()))) { await choisirDestination(origine); }
    envoye = null;
    await p.locator('.x-window .x-toolbar-footer .x-btn').filter({ visible: true, hasText: 'Basculer' }).click();
    for (let i = 0; i < 40 && !envoye; i++) { await p.waitForTimeout(150); }
    ok('8. Changement d\'emplacement en échec : l\'origine envoyée reste celle de la liste affichée', l4.ids.join() === l3.ids.join() && !!envoye && (envoye.get('zoneIDO') || '') === zoneAvant, JSON.stringify([zoneAvant, envoye && envoye.get('zoneIDO')]));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally {
    await b.close().catch(() => {});
    if (remis) { remettre(remis[0]); }
  }
  ok('Répartition des emplacements et liens produit/emplacement identiques à la fin', repartition() === avant && liens() === liensAvant, liensAvant + ' / ' + liens());
  finir();
})();
