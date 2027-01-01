/* AUDIT DU 24/12 : ARTICLES, VALEUR « TOUS » ET RECHERCHES CHANGEES AU PASSAGE EN REST.
 *
 * 1. Produits, onglet Liste : emplacement « Tous », grossiste « Tous », les deux, combines a une recherche ; « Cocher
 *    tout le resultat » porte sur la meme liste (nombre annonce, puis « Non » : rien ne change) ;
 * 2. Gestion des reserves : recherche par EAN et par code grossiste, onglets TOUT, REAPPRO et REASSORT ;
 * 3. Evaluation des ventes : « Suggerer » ne prend que les produits de la recherche affichee ;
 * 4. Pilotage, onglet Achats : famille et emplacement « Tous » = sans filtre.
 * Rapprochement ecran = base. Les suggestions creees par le point 3 sont retirees, les lignes existantes remises.
 */
const { ok, q, lignes, nombre, exec, sql, ouvrir, prete, lire, recharger, jouer, section, finir, vues } = require('./jsp-rest-2412-commun');
const T = ['t_suggestion_order', 't_suggestion_order_details'], CLE = { t_suggestion_order: 'lg_SUGGESTION_ORDER_ID', t_suggestion_order_details: 'lg_SUGGESTION_ORDER_DETAILS_ID' };
const existe = () => nombre("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'e2e_2412_t_suggestion_order_details'") === 1;
const garder = () => { remettre(); exec(T.map((t) => `CREATE TABLE e2e_2412_${t} AS SELECT * FROM ${t}`).join('; ')); };
/* lignes creees retirees, lignes existantes remises telles quelles : seulement celles ecrites dans les trois minutes qui
   suivent la copie (une copie laissee par un essai coupe ne defait donc pas un travail plus recent) */
function remettre() {
  if (!existe()) { return; }
  const cols = (t) => q(`SELECT GROUP_CONCAT(CONCAT('a.', column_name, ' = s.', column_name)) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = '${t}' AND column_name <> '${CLE[t]}'`);
  const pris = q("SELECT create_time FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'e2e_2412_t_suggestion_order'");
  const pendant = (c) => `${c} BETWEEN '${pris}' - INTERVAL 1 SECOND AND '${pris}' + INTERVAL 3 MINUTE`;
  exec([...T].reverse().map((t) => `DELETE FROM ${t} WHERE ${pendant('dt_CREATED')} AND ${CLE[t]} NOT IN (SELECT ${CLE[t]} FROM e2e_2412_${t})`).join('; '));
  exec(T.map((t) => `UPDATE ${t} a JOIN e2e_2412_${t} s ON s.${CLE[t]} = a.${CLE[t]} SET ${cols(t)} WHERE ${pendant('a.dt_UPDATED')}`).join('; '));
  exec(T.map((t) => `DROP TABLE e2e_2412_${t}`).join('; '));
}
const empreinte = () => q("SELECT CONCAT_WS('/', (SELECT COUNT(*) FROM t_suggestion_order), (SELECT CONCAT(COUNT(*), ':', SUM(int_NUMBER), ':', SUM(CRC32(CONCAT_WS('|', lg_SUGGESTION_ORDER_DETAILS_ID, int_NUMBER, dt_UPDATED)))) FROM t_suggestion_order_details), (SELECT SUM(bool_ACCOUNT) FROM t_famille))");

(async () => {
  const avant = empreinte();
  await jouer(async (p) => {
    await section('1. Produits, liste', async () => {
      const G = '#produitsxxID', R = /fichearticle\/account\?/, CH = ['lgFAMILLEID'];
      await ouvrir(p, 'produitsxx', G);
      const n = (plus) => nombre(`SELECT COUNT(*) FROM t_famille f JOIN t_famille_stock s USING (lg_FAMILLE_ID) WHERE f.str_STATUT = 'enable' AND s.str_STATUT = 'enable' AND s.lg_EMPLACEMENT_ID = '1' ${plus || ''}`);
      const tout = await lire(p, G, CH);
      ok('1. Produits, sans filtre : total écran = base', tout.total === n() && tout.rangs > 0, tout.total + ' / ' + n());
      const choix = (c, i) => recharger(p, R, G, () => vues.choisir(p, G + ' #' + c, i), CH);
      const t1 = await choix('rayons', 'Tous');
      ok('1. Produits, emplacement « Tous » : tous les articles', t1.total === n() && t1.rangs > 0, t1.total + ' / ' + n());
      const t2 = await choix('grossiste', 'Tous');
      ok('1. Produits, emplacement et grossiste « Tous » : tous les articles', t2.total === n() && t2.rangs > 0, t2.total + ' / ' + n());
      const debut = 'DOLI';
      const t3 = await recharger(p, R, G, async () => { await vues.cliquer(p, G + ' #recherche'); await p.keyboard.type(debut, { delay: 30 }); await p.waitForTimeout(200); await p.keyboard.press('Enter'); }, CH);
      ok('1. Produits, « Tous » + recherche : total écran = base', t3.total === n(`AND (f.str_NAME LIKE '${debut}%' OR f.int_CIP LIKE '${debut}%')`) && t3.total > 0, t3.total);
      await vues.cliquer(p, G + ' #btnCocherTout');
      const m = await vues.attendreMessage(p, 'article', 15000);
      ok('1. Produits, « Cocher tout le résultat » : même nombre que la liste', !!m && m.replace(/\s/g, '').includes('les' + t3.total + 'article'), m && m.slice(0, 120));
      await vues.repondre(p, /Aucun/.test(m || '') ? 'ok' : 'no');
      /* un emplacement precis : regle inchangee */
      await recharger(p, R, G, async () => { await vues.cliquer(p, G + ' #recherche'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.waitForTimeout(200); await p.keyboard.press('Enter'); }, CH);
      const t4 = await choix('rayons', 3), z = await p.evaluate((g) => Ext.ComponentQuery.query(g + ' #rayons')[0].getValue(), G);
      ok('1. Produits, un emplacement précis : seulement ses articles', z !== 'ALL' && t4.total === n(`AND f.lg_ZONE_GEO_ID = '${sql(z)}'`), t4.total + ' / ' + n(`AND f.lg_ZONE_GEO_ID = '${sql(z)}'`));
    });

    await section('2. Gestion des réserves', async () => {
      await ouvrir(p, 'reservemanager', 'reservegrid[gridmode=ALL]');
      for (const mode of ['ALL', 'REAPPRO', 'REASSORT']) {
        const G = `reservegrid[gridmode=${mode}]`;
        const tab = await p.evaluate((g) => { const c = Ext.ComponentQuery.query(g)[0]; return c.tab ? c.tab.getEl().id : null; }, G);
        if (tab) { await p.click('#' + tab); } else { await vues.cliquer(p, `button[text^=${mode === 'ALL' ? 'TOUT' : mode}]`).catch(() => {}); }
        await prete(p, G);
        const vus = await lire(p, G, ['lg_FAMILLE_ID']);
        if (!vus.l.length) { console.log('SANS OBJET  2. Réserve ' + mode + ' : aucune ligne dans cette base'); continue; }
        const [id, ean, cip] = lignes(`SELECT lg_FAMILLE_ID, int_EAN13, int_CIP FROM t_famille WHERE lg_FAMILLE_ID IN (${vus.l.map((r) => `'${sql(r[0])}'`).join(',')}) ORDER BY (CHAR_LENGTH(int_EAN13) = 13 AND int_EAN13 NOT LIKE CONCAT(int_CIP, '%')) DESC LIMIT 1`)[0];
        const code = q(`SELECT g.str_CODE_ARTICLE FROM t_famille_grossiste g JOIN t_famille f USING (lg_FAMILLE_ID) WHERE g.str_STATUT = 'enable' AND g.lg_FAMILLE_ID IN (${vus.l.map((r) => `'${sql(r[0])}'`).join(',')}) AND CHAR_LENGTH(g.str_CODE_ARTICLE) > 4 AND INSTR(f.int_CIP, g.str_CODE_ARTICLE) = 0 AND INSTR(f.str_NAME, g.str_CODE_ARTICLE) = 0 LIMIT 1`);
        for (const [quoi, t] of [['CIP', cip], ['EAN', ean], ['code grossiste', code]].filter((x) => x[1])) {
          const e = await recharger(p, /reserve\/(articles|suggestions)/, G, async () => { await vues.cliquer(p, G + ' #rechFld'); await p.keyboard.press('Control+A'); await p.keyboard.type(t, { delay: 15 }); await p.waitForTimeout(100); await p.keyboard.press('Enter'); }, ['lg_FAMILLE_ID']);
          const bons = new Set(lignes(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_NAME LIKE '%${sql(t)}%' OR f.int_CIP LIKE '%${sql(t)}%' OR f.int_EAN13 LIKE '${sql(t)}%' OR EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.str_STATUT = 'enable' AND g.str_CODE_ARTICLE LIKE '${sql(t)}%')`).map((x) => x[0]));
          const cible = quoi === 'EAN' || quoi === 'CIP' ? e.l.some((r) => r[0] === id) : e.l.length > 0;
          ok(`2. Réserve ${mode}, recherche par ${quoi} : le produit est trouvé, une seule fois`, cible && e.l.every((r) => bons.has(r[0])) && new Set(e.l.map((r) => r[0])).size === e.l.length && e.total === e.l.length, JSON.stringify([e.total, e.l.length]));
        }
      }
    });

    await section('3. Évaluation des ventes', async () => {
      const G = '#GridSuiviStockVenteID', R = /evaluation-vente\/data/;
      await ouvrir(p, 'evaluationventemoyenne', G);
      await vues.choisir(p, '#filtre', 'Superieur ou egal');
      await vues.saisir(p, '#filtreValue', '0');
      const large = await recharger(p, R, G, async () => { await vues.cliquer(p, '#rechecher'); await p.keyboard.press('Enter'); }, ['id', 'codeCip', 'quantiteVendue']);
      const choisi = large.l.find((r) => Number(r[2]) > 0 && nombre(`SELECT COUNT(*) FROM t_famille f JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable' WHERE f.lg_FAMILLE_ID = '${sql(r[0])}'`) > 0);
      ok('3. Jeu d\'essai : plusieurs produits vendus', large.total > 3 && !!choisi, large.total);
      const e = await recharger(p, R, G, async () => { await vues.cliquer(p, '#rechecher'); await p.keyboard.type(String(choisi[1]), { delay: 25 }); await p.waitForTimeout(200); await p.keyboard.press('Enter'); }, ['id']);
      ok('3. Évaluation, recherche d\'un CIP : ce produit seul', e.total === 1 && e.l[0][0] === choisi[0], e.total);
      garder();
      const rep = p.waitForResponse((r) => /evaluation-vente\/suggerer/.test(r.url()), { timeout: 120000 });
      await vues.cliquer(p, 'button[text=Suggerer]');
      const o = await (await rep).json();
      const touches = lignes(`SELECT DISTINCT d.lg_FAMILLE_ID FROM t_suggestion_order_details d LEFT JOIN e2e_2412_t_suggestion_order_details s USING (lg_SUGGESTION_ORDER_DETAILS_ID) WHERE s.lg_SUGGESTION_ORDER_DETAILS_ID IS NULL OR s.int_NUMBER <> d.int_NUMBER OR s.dt_UPDATED <> d.dt_UPDATED`).map((x) => x[0]);
      ok('3. « Suggérer » : seul le produit de la recherche est suggéré', Number(o.count) === 1 && touches.length === 1 && touches[0] === choisi[0], JSON.stringify([o.count, touches.length]));
      const m = await vues.attendreMessage(p, 'Nombre de produits', 10000); if (m) { await vues.repondre(p, 'ok'); }
      ok('3. « Suggérer » : le message annonce ce nombre', !!m && /: 1\D*$/.test(m.trim()), m && m.slice(0, 80));
      remettre();
    });

    await section('4. Pilotage, achats', async () => {
      const m = await vues.menuParent(p, 'pilotage');
      const nomE = await p.evaluate(() => { let t = ''; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'pilotage') { t = n.get('text'); } }); return t; });
      await vues.ouvrirMenu(p, m, nomE);
      await p.waitForFunction(() => Ext.ComponentQuery.query('pilotage #onglet-achats')[0], null, { timeout: 60000 });
      await p.waitForLoadState('networkidle').catch(() => {});
      /* au debut d'un mois, « Mois en cours » n'a encore aucun achat : douze mois complets */
      await vues.choisir(p, 'pilotage #barrePeriode #axe', 'Glissant 12 mois'); await p.waitForTimeout(500); await p.waitForLoadState('networkidle').catch(() => {});
      const R = /pilotage\/onglet\/achats/;
      const charge = async (action) => { const rep = p.waitForResponse((r) => R.test(r.url()), { timeout: 120000 }); await action(); const r = await rep, j = await r.json(); await p.waitForTimeout(1200); return { url: new URL(r.url()).searchParams, t: JSON.stringify((j.data || j).tuiles || j).length, somme: await p.evaluate(() => { const s = Ext.ComponentQuery.query('pilotage')[0].storeRepartition; return Math.round(s.getRange().reduce((a, x) => a + x.get('montant'), 0)); }) }; };
      const sans = await charge(() => p.evaluate(() => Ext.ComponentQuery.query('pilotage #onglet-achats')[0].tab.getEl().dom.scrollIntoView()).then(async () => p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('pilotage #onglet-achats')[0].tab.getEl().id))));
      ok('4. Pilotage, achats sans filtre : une répartition par grossiste', sans.somme > 0, sans.somme);
      const F = 'pilotage #filtresAchats ';
      const pe = await charge(() => vues.choisir(p, F + '#emplacement', 'Tous'));
      ok('4. Pilotage, achats, emplacement « Tous » = sans filtre', pe.somme > 0 && Math.abs(pe.somme - sans.somme) <= sans.somme * 0.001, pe.somme + ' / ' + sans.somme);
      const pf = await charge(() => vues.choisir(p, F + '#famille', 'Tous'));
      ok('4. Pilotage, achats, famille et emplacement « Tous » = sans filtre', pf.somme > 0 && Math.abs(pf.somme - sans.somme) <= sans.somme * 0.001, pf.somme + ' / ' + sans.somme);
    });
  }, remettre);
  ok('Bilan : suggestions et coches d\'articles identiques', empreinte() === avant, avant + ' / ' + empreinte());
  finir();
})();
