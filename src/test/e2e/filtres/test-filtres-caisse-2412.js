/* AUDIT DU 24/12 : CAISSE, FILTRES CHANGES AU PASSAGE DE LA JSP A LA ROUTE REST.
 *
 * 1. Liste de caisse : bornes d'heures, heure videe (reprend sa valeur, periode gardee) ; le type de
 *    reglement garde les entrees, sorties et fonds de caisse regles dans ce mode ; filtres combines ; page suivante ;
 *    total d'un mode en bas = somme des mouvements ;
 * 2. Gestion de caisse : « Au » seul (« Du » vide) est respecte ;
 * 3. Attribution fonds de caisse : recherche « Nom Prenom » tel qu'affiche dans la colonne.
 * Rapprochement ecran = base. Lecture seule. Aucun nom affiche dans la sortie.
 */
const { ok, q, lignes, nombre, sql, ouvrir, prete, lire, recharger, jouer, section, finir, vues, ENV_E2E } = require('./jsp-rest-2412-commun');
const fr = (d) => d.split('-').reverse().join('/');

(async () => {
  await jouer(async (p) => {
    /* jour le plus recent qui a des ventes ET des mouvements hors vente */
    const J = q("SELECT mvtdate FROM mvttransaction WHERE typeTransaction <> 2 GROUP BY mvtdate HAVING SUM(typeTransaction IN (3, 4) AND typeReglementId = '1') > 0 AND SUM(typeTransaction IN (0, 1) AND HOUR(createdAt) >= 18) > 5 AND SUM(HOUR(createdAt) < 12) > 5 ORDER BY mvtdate DESC LIMIT 1");
    await section('1. Liste de caisse', async () => {
      const G = 'listecaissemanager gridpanel', R = /caisse\/listecaisse/;
      await ouvrir(p, 'listecaissemanager', G);
      const C = (i) => 'listecaissemanager #' + i;
      let envoye = '';
      p.on('request', (r) => { if (R.test(r.url())) { const u = new URL(r.url()).searchParams; envoye = u.get('startH') + ' à ' + u.get('endH'); } });
      const go = () => recharger(p, R, G, () => vues.cliquer(p, C('rechercher')), ['reference']);
      const attendu = (o) => nombre(`SELECT COUNT(*) FROM mvttransaction m WHERE m.typeTransaction <> 2 AND m.createdAt BETWEEN '${J} ${o.h1 || '00:00'}' AND '${J} ${o.h2 || '23:59'}' ${o.r ? `AND (m.pkey IN (SELECT r.vente_id FROM vente_reglement r WHERE r.type_regelement = '${o.r}') OR (m.typeTransaction NOT IN (0, 1) AND m.typeReglementId = '${o.r}'))` : ''} ${o.u ? `AND m.caisse = '${sql(o.u)}'` : ''}`);
      await vues.saisir(p, C('startDate'), fr(J)); await vues.saisir(p, C('endDate'), fr(J));
      const verifier = async (nom, o) => { const e = await go(), n = attendu(o); return ok(`1. Liste de caisse, ${nom} : total écran = base`, n > 0 && e.total === n && e.rangs > 0, e.total + ' / ' + n + ', heures envoyées : ' + envoye); };
      await verifier('un jour, heures par défaut', {});
      /* une heure videe reprend sa derniere valeur a l'ecran : l'heure affichee est celle envoyee, la periode est gardee */
      const affiche = () => p.evaluate((l) => l.map((r) => Ext.ComponentQuery.query(r)[0].getRawValue()).join(' à '), [C('startH'), C('endH')]);
      await vues.saisir(p, C('startH'), '');
      await verifier('« de » vidé', {});
      ok('1. Heure « de » vidée : l\'heure affichée est celle envoyée', await affiche() === envoye, await affiche());
      await vues.saisir(p, C('endH'), '12:00');
      await verifier('« à » 12:00', { h2: '12:00' });
      await vues.saisir(p, C('startH'), '18:00'); await vues.saisir(p, C('endH'), '23:59');
      await verifier('« de » 18:00', { h1: '18:00' });
      await vues.saisir(p, C('endH'), '');
      await verifier('« de » 18:00, « à » vidé', { h1: '18:00' });
      ok('1. Heure « à » vidée : l\'heure affichée est celle envoyée', await affiche() === envoye, await affiche());
      await vues.saisir(p, C('startH'), '00:00'); await vues.saisir(p, C('endH'), '23:59');
      const lib = q("SELECT str_NAME FROM t_type_reglement WHERE lg_TYPE_REGLEMENT_ID = '1'");
      await vues.choisir(p, C('reglement'), lib);
      await verifier('type de règlement espèces : ventes et mouvements hors vente', { r: '1' });
      const horsVente = nombre(`SELECT COUNT(*) FROM mvttransaction WHERE mvtdate = '${J}' AND typeTransaction IN (3, 4) AND typeReglementId = '1'`);
      ok('1. Jeu d\'essai : ce jour a des mouvements hors vente en espèces', horsVente > 0, horsVente);
      /* barre des totaux : le mode choisi affiche la somme de ses mouvements, ventes (montant du) et hors vente */
      const especes = nombre(`SELECT IFNULL(SUM(x.m), 0) FROM (SELECT r.montant_attentu m FROM mvttransaction t JOIN vente_reglement r ON r.vente_id = t.pkey AND r.type_regelement = '1' WHERE t.typeTransaction IN (0, 1) AND t.createdAt BETWEEN '${J} 00:00' AND '${J} 23:59' UNION ALL SELECT t.montant FROM mvttransaction t WHERE t.typeTransaction NOT IN (0, 1, 2) AND t.typeReglementId = '1' AND t.createdAt BETWEEN '${J} 00:00' AND '${J} 23:59') x`);
      const nu = (t) => t.normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase();
      const barre = await p.evaluate(() => Ext.ComponentQuery.query('listecaissemanager #caisseTotauxBar component').map((c) => c.getEl().dom.innerText.replace(/\u00a0/g, ' ')));
      ok('1. Liste de caisse, espèces : total en bas = somme des mouvements', barre.some((t) => nu(t.split(':')[0]) === nu(lib) && Number(t.split(':').pop().replace(/[^0-9-]/g, '')) === especes && especes !== 0), barre.join(' | ') + ' / ' + especes);
      /* derniere page : les lignes se suivent jusqu'au total */
      const derniere = await recharger(p, R, G, () => p.locator('.x-tbar-page-last').filter({ visible: true }).first().click(), ['reference']);
      ok('1. Liste de caisse, dernière page : lignes présentes', derniere.page > 1 && derniere.rangs > 0 && derniere.total === attendu({ r: '1' }), JSON.stringify([derniere.page, derniere.rangs, derniere.total]));
      const u = q(`SELECT caisse FROM mvttransaction WHERE mvtdate = '${J}' AND typeTransaction IN (3, 4) AND typeReglementId = '1' GROUP BY caisse ORDER BY COUNT(*) DESC LIMIT 1`);
      await p.evaluate(([r, id]) => { const c = Ext.ComponentQuery.query(r)[0]; c.getStore().load({ params: { limit: 500 }, callback: () => c.setValue(id) }); }, [C('user'), u]);
      await p.waitForFunction(([r, id]) => Ext.ComponentQuery.query(r)[0].getValue() === id && !Ext.Ajax.isLoading(), [C('user'), u], { timeout: 20000 });
      await verifier('espèces + caissier', { r: '1', u });
    });

    await section('2. Gestion de caisse', async () => {
      const G = 'gestcaissemanager gridpanel', R = /caisse\/resumecaisse/;
      await vues.ouvrirMenu(p, await vues.menuParent(p, 'gestcaissemanager'), await p.evaluate(() => { let t = ''; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'gestcaissemanager') { t = n.get('text'); } }); return t; }));
      await prete(p, G);
      const jour = q("SELECT DATE(dt_CREATED) j FROM t_resume_caisse GROUP BY j HAVING COUNT(*) > 2 ORDER BY j DESC LIMIT 1 OFFSET 3");
      const go = () => recharger(p, R, G, () => vues.cliquer(p, 'gestcaissemanager #rechercher'), ['ldCAISSEID']);
      const n = (a, b) => nombre(`SELECT COUNT(*) FROM t_resume_caisse WHERE DATE(dt_CREATED) BETWEEN '${a}' AND '${b}'`);
      const vide = await lire(p, G, ['ldCAISSEID']);
      ok('2. Gestion de caisse à l\'ouverture : aujourd\'hui seulement', vide.total === n(q('SELECT CURDATE()'), q('SELECT CURDATE()')), vide.total);
      /* « Du » efface par l'utilisateur (il porte la date du jour a l'ouverture), « Au » tape */
      await vues.saisir(p, 'gestcaissemanager #dtStart', ''); await vues.saisir(p, 'gestcaissemanager #dtEnd', fr(jour));
      if (await p.evaluate(() => !!Ext.ComponentQuery.query('gestcaissemanager #dtStart')[0].getValue())) { await vues.cliquer(p, 'gestcaissemanager #dtStart'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.keyboard.press('Tab'); }
      const dates = await p.evaluate(() => ['dtStart', 'dtEnd'].map((i) => Ext.ComponentQuery.query('gestcaissemanager #' + i)[0].getSubmitValue() || ''));
      ok('2. Gestion de caisse : « Du » vide, « Au » saisi', dates[0] === '' && dates[1] === jour, dates.join(' / '));
      const e = await go();
      ok('2. Gestion de caisse, « Au » seul : les caisses de ce jour', n(jour, jour) > 2 && e.total === n(jour, jour), e.total + ' / ' + n(jour, jour));
      /* l'edition suit la meme periode que l'ecran. Le serveur peut ecrire ses PDF hors du domaine d'essai (dossier du
         poste) : E2E_DOSSIER_EDITIONS donne alors ce dossier ; le fichier produit par le test est retire. */
      const [rep] = await Promise.all([p.context().waitForEvent('response', { predicate: (r) => /mode=GESTION_CAISSE/.test(r.url()), timeout: 60000 }), vues.cliquer(p, 'gestcaissemanager #imprimer')]);
      const path = require('path'), fs = require('fs');
      const lien = new URL(rep.headers().location, rep.url()).href, dossier = process.env.E2E_DOSSIER_EDITIONS;
      const ici = dossier && path.join(dossier, path.basename(lien));
      const corps = ici && fs.existsSync(ici) ? fs.readFileSync(ici) : await (await p.context().request.get(lien)).body();
      if (corps.slice(0, 4).toString() !== '%PDF') { console.log('SANS OBJET  2. Édition de la gestion de caisse : PDF hors de portée (E2E_DOSSIER_EDITIONS)'); } else {
        const f1 = path.join(ENV_E2E.TMP, 'e2e-gestion-caisse-2412.pdf'); fs.writeFileSync(f1, corps);
        const texte = require('child_process').execFileSync('pdftotext', ['-layout', f1, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' '); fs.unlinkSync(f1);
        ok('2. Gestion de caisse, « Au » seul : l\'édition porte ce jour, comme l\'écran', texte.includes('PERIODE DU ' + fr(jour)) && !texte.includes('PERIODE DU ' + fr(jour) + ' AU'), (texte.match(/PERIODE DU [0-9/ AU]+/) || [''])[0]);
      }
      if (ici && fs.existsSync(ici)) { fs.unlinkSync(ici); }
      for (const x of p.context().pages()) { if (x !== p) { await x.close(); } }
      await vues.saisirPeriode(p, 'gestcaissemanager #dtEnd', fr(jour), fr(jour)).catch(() => vues.saisir(p, 'gestcaissemanager #dtStart', fr(jour)));
      const f = await go();
      ok('2. Gestion de caisse, « Du » et « Au » : même jour', f.total === n(jour, jour), f.total + ' / ' + n(jour, jour));
    });

    await section('3. Attribution fonds de caisse', async () => {
      const G = '#Grid_Prevente_ID', R = /billetage\/list-fond-caisse/;
      await ouvrir(p, 'ouverturecaisseempmanager', G);
      const jour = q("SELECT DATE(dt_CREATED) j FROM t_coffre_caisse GROUP BY j HAVING COUNT(DISTINCT lg_USER_ID) > 2 ORDER BY j DESC LIMIT 1");
      await vues.saisir(p, '#dt_debut', fr(jour)); await vues.saisir(p, '#dt_fin', fr(jour)); await p.waitForTimeout(400); await prete(p, G);
      const [nom, prenom] = lignes(`SELECT u.str_FIRST_NAME, u.str_LAST_NAME FROM t_coffre_caisse c JOIN t_user u USING (lg_USER_ID) WHERE DATE(c.dt_CREATED) = '${jour}' AND CHAR_LENGTH(TRIM(u.str_LAST_NAME)) > 2 AND CHAR_LENGTH(TRIM(u.str_FIRST_NAME)) > 1 ORDER BY u.lg_USER_ID LIMIT 1`)[0];
      for (const [quoi, t] of [['sans texte', ''], ['première partie du nom', nom], ['seconde partie du nom', prenom], ['nom complet affiché', nom + ' ' + prenom]]) {
        const e = await recharger(p, R, G, async () => { await vues.cliquer(p, '#rechecher'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); if (t) { await p.keyboard.type(t, { delay: 25 }); } await p.waitForTimeout(200); await p.keyboard.press('Enter'); }, ['userFullName']);
        const n = nombre(`SELECT COUNT(*) FROM t_coffre_caisse c JOIN t_user u USING (lg_USER_ID) WHERE DATE(c.dt_CREATED) = '${jour}' AND (u.str_FIRST_NAME LIKE '${sql(t)}%' OR u.str_LAST_NAME LIKE '${sql(t)}%' OR CONCAT(u.str_FIRST_NAME, ' ', u.str_LAST_NAME) LIKE '${sql(t)}%')`);
        ok(`3. Attribution fonds de caisse, ${quoi} : total écran = base`, n > 0 && e.total === n, e.total + ' / ' + n);
      }
    });
  });
  finir();
})();
