/* RETOUR DU 13/12 : CONSULTER UN INVENTAIRE CLOTURE SANS POUVOIR LE MODIFIER.
 *
 * Constat : une fois l'inventaire cloture, l'icone « Ouvrir » disparait ; il faut imprimer pour en voir le contenu.
 * Attendu : une icone « Consulter » sur la ligne d'un inventaire cloture ouvre la fiche en lecture seule :
 *  - lignes = base (rapprochement ligne par ligne : quantite comptee, stock machine, ecart, pastille « Compté ») ;
 *  - bandeau « consultation » visible ; ni saisie (clic, frappe), ni « Actualiser le stock », ni import, ni cloture ;
 *  - les impressions restent possibles (liste des ecarts) ;
 *  - le serveur refuse aussi les ecritures (client trafique) : quantite, actualisation du stock, import ;
 *  - l'inventaire en cours garde « Ouvrir » et pas « Consulter ».
 * Jeu d'essai : inventaire cloture ZZE2E-CONS de 8 lignes (ecarts positifs, negatifs, nuls ; comptees et non comptees ;
 * quantites differentes) et inventaire en cours ZZE2E-CONS-EC. Bilan : aucune ligne d'inventaire ni aucun stock
 * modifies. Aucune erreur JavaScript, aucune fenetre.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const ID = 'ZZE2E-CONS', ID_EC = 'ZZE2E-CONS-EC';
const PRODUITS = q(`SELECT f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID
  FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
  WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7,}$' AND s.int_NUMBER_AVAILABLE BETWEEN 3 AND 200
  ORDER BY f.int_CIP DESC LIMIT 8`).split('\n').filter(Boolean).map((x) => x.split('\t'));
/* ecart, comptee */
const PLAN = [[3, 1], [-2, 1], [0, 1], [5, 1], [-1, 1], [0, 0], [0, 0], [2, 1]];
const nettoyer = () => q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN ('${ID}', '${ID_EC}'); DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID IN ('${ID}', '${ID_EC}');`);
const lignes = () => q(`SELECT CONCAT(f.int_CIP, ':', i.int_NUMBER, ':', i.int_NUMBER_INIT, ':', IF(i.dt_UPDATED IS NULL, 0, 1), ':', i.str_STATUT) FROM t_inventaire_famille i
  JOIN t_famille f ON f.lg_FAMILLE_ID = i.lg_FAMILLE_ID WHERE i.lg_INVENTAIRE_ID IN ('${ID}', '${ID_EC}') ORDER BY i.lg_INVENTAIRE_ID, f.int_CIP`);
const stocks = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, ':', int_NUMBER_AVAILABLE) ORDER BY 1), '') FROM t_famille_stock
  WHERE lg_FAMILLE_STOCK_ID IN ('${PRODUITS.map((x) => x[3]).join("','")}')`);

(async () => {
  let b = null;
  const err = [], dialogues = [];
  try {
    ok('Jeu d\'essai : 8 produits', PRODUITS.length === 8, PRODUITS.length);
    nettoyer();
    q(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)
      SELECT '${ID}', 'ZZE2E consultation cloture', 'ZZE2E consultation cloture', 'emplacement', 'is_Closed', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';
      INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID)
      SELECT '${ID_EC}', 'ZZE2E consultation en cours', 'ZZE2E consultation en cours', 'emplacement', 'enable', NOW(), NOW(), lg_USER_ID, '1' FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}';`
      + PRODUITS.map((x, i) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
        VALUES ('${ID}', '${x[0]}', ${Number(x[2]) + PLAN[i][0]}, ${x[2]}, 'is_Closed', NOW(), ${PLAN[i][1] ? 'NOW()' : 'NULL'}, 1, '', '${x[3]}');`).join('')
      + PRODUITS.slice(0, 2).map((x) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID)
        VALUES ('${ID_EC}', '${x[0]}', ${x[2]}, ${x[2]}, 'enable', NOW(), NULL, 1, '', '${x[3]}');`).join(''));
    const avant = lignes(), stocksAvant = stocks();
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'inventaire', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction((ids) => { const g = Ext.ComponentQuery.query('inventaire')[0]; return g && g.isVisible(true) && !g.getStore().isLoading()
      && ids.every((id) => g.getStore().findExact('lg_INVENTAIRE_ID', id) >= 0); }, [ID, ID_EC], { timeout: 60000 });
    /* icones visibles sur chaque ligne (Ouvrir / Consulter) */
    const icones = (id) => p.evaluate((x) => { const g = Ext.ComponentQuery.query('inventaire')[0]; const n = g.getView().getNode(g.getStore().findExact('lg_INVENTAIRE_ID', x));
      return Array.from(n.querySelectorAll('.x-action-col-icon')).filter((i) => !i.classList.contains('x-hide-display') && i.offsetWidth > 0)
        .map((i) => i.getAttribute('data-qtip') || ''); }, id);
    const icCl = await icones(ID), icEc = await icones(ID_EC);
    ok('Liste : inventaire clôturé : icône « Consulter l\'inventaire », pas « Ouvrir »', icCl.some((t) => /^Consulter/.test(t)) && !icCl.some((t) => /^Ouvrir/.test(t)), JSON.stringify(icCl));
    ok('Liste : inventaire en cours : « Ouvrir », pas « Consulter »', icEc.some((t) => /^Ouvrir/.test(t)) && !icEc.some((t) => /^Consulter/.test(t)), JSON.stringify(icEc));
    const consulter = await p.evaluate((x) => { const g = Ext.ComponentQuery.query('inventaire')[0]; const n = g.getView().getNode(g.getStore().findExact('lg_INVENTAIRE_ID', x));
      const i = Array.from(n.querySelectorAll('.x-action-col-icon')).find((e) => /^Consulter/.test(e.getAttribute('data-qtip') || '') && !e.classList.contains('x-hide-display'));
      if (!i) { return null; } i.id = 'e2e-consulter'; return '#e2e-consulter'; }, ID);
    if (!consulter) { throw new Error('icône Consulter absente'); }
    const t0 = Date.now();
    await p.click(consulter);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    ok('Consultation : la fiche s\'ouvre en moins de 15 s', Date.now() - t0 < 15000, Date.now() - t0);
    /* rapprochement ecran = base */
    const ecran = await p.evaluate(() => { const g = Ext.getCmp('gridpanelInventaireID'); const v = g.getView();
      return g.getStore().getRange().map((r) => { const n = v.getNode(r); return { cip: r.get('int_CIP'), compte: Number(r.get('int_NUMBER_AVAILABLE')), ecart: Number(r.get('int_QTE_SORTIE')),
        pastille: !!(n && n.querySelector('.inv-pastille-compte')) }; }); });
    const base = PRODUITS.map((x, i) => ({ cip: x[1], compte: Number(x[2]) + PLAN[i][0], ecart: PLAN[i][0], pastille: !!PLAN[i][1] }));
    const ecartsRappr = base.filter((x) => { const e = ecran.find((y) => y.cip === x.cip); return !e || e.compte !== x.compte || e.ecart !== x.ecart || e.pastille !== x.pastille; });
    ok('Consultation : rapprochement écran = base ligne par ligne (quantité comptée, écart, pastille « Compté »), 8 lignes', ecran.length === 8 && ecartsRappr.length === 0, JSON.stringify({ ecarts: ecartsRappr, ecran }));
    /* bandeau et boutons */
    const etat = await p.evaluate(() => { const vis = (id) => { const c = Ext.getCmp(id); return !!(c && c.isVisible(true)); };
      const imp = Ext.ComponentQuery.query('button[text=Importer csv]').filter((x) => x.isVisible(true)).length;
      const ban = document.querySelector('.inv-bandeau-consultation'); const r = ban && ban.getBoundingClientRect();
      return { bandeau: ban ? ban.textContent.trim() : null, bandeauVisible: !!(r && r.width > 0 && r.top >= 0 && r.bottom <= window.innerHeight),
        actualiser: vis('btn_actualise'), cloturer: vis('btn_loturer'), importer: imp, ecarts: vis('btn_print_ecart'), filtre: vis('btn_print_filtre') }; });
    ok('Consultation : bandeau « consultation, aucune modification » visible à 1280×600', etat.bandeau && /consultation/i.test(etat.bandeau) && etat.bandeauVisible, JSON.stringify(etat));
    ok('Consultation : ni « Actualiser le stock », ni « Importer csv », ni « Clôturer »', !etat.actualiser && !etat.importer && !etat.cloturer, JSON.stringify(etat));
    ok('Consultation : impressions disponibles (liste des écarts, filtre courant)', etat.ecarts && etat.filtre, JSON.stringify(etat));
    /* clic sur la quantite puis frappe : aucune saisie */
    const colStock = await p.evaluate(() => Ext.getCmp('gridpanelInventaireID').headerCt.getVisibleGridColumns().findIndex((c) => c.dataIndex === 'int_NUMBER_AVAILABLE'));
    const cel = await p.evaluate((c) => { const g = Ext.getCmp('gridpanelInventaireID'); const col = g.headerCt.getVisibleGridColumns()[c];
      const n = g.getView().getNode(2); const td = n && n.querySelector('.x-grid-cell-' + col.getId()); td.id = 'e2e-cons-cel'; return '#e2e-cons-cel'; }, colStock);
    const nQuantite = [];
    p.on('request', (r) => { if (/inventaire\/ligne\/quantite/.test(r.url())) { nQuantite.push(r.url()); } });
    await p.click(cel); await p.waitForTimeout(400);
    await p.keyboard.type('99'); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    const edition = await p.evaluate(() => { const pl = Ext.getCmp('gridpanelInventaireID').getPlugin('inventaireEditor'); const champs = Array.from(document.querySelectorAll('#gridpanelInventaireID .x-editor input')).filter((i) => i.offsetWidth > 0 && i.offsetHeight > 0).length;
      return { editing: champs > 0 || !!pl.activeEditor, champsVisibles: champs, consultation: (typeof Me !== 'undefined') ? Me.consultation : 'Me?', champ: pl.activeEditor ? pl.activeEditor.field.getValue() : null, col: pl.activeColumn ? pl.activeColumn.dataIndex : null }; });
    ok('Consultation : clic sur la quantité puis frappe et Entrée : aucun champ de saisie, aucune requête d\'enregistrement', !edition.editing && nQuantite.length === 0, JSON.stringify({ edition, requetes: nQuantite.length }));
    /* impression des ecarts : toujours possible */
    const [rep] = await Promise.all([
      ctx.waitForEvent('response', { predicate: (r) => /ws_generate_pdf\.jsp\?|inventaire\/ecarts\/pdf\?/.test(r.url()), timeout: 30000 }).catch(() => null),
      V.cliquer(p, '#btn_print_ecart')]);
    ok('Consultation : « Imprimer liste des écarts » part (édition demandée pour cet inventaire)', rep && rep.url().indexOf('lg_INVENTAIRE_ID=' + ID) >= 0, rep ? rep.url() : null);
    /* client trafique : le serveur refuse */
    const idLigne = q(`SELECT MIN(lg_INVENTAIRE_FAMILLE_ID) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'`);
    const refus = await p.evaluate(async ([id, idLigne]) => {
      const r1 = await fetch('../api/v1/inventaire/refreshStockLigneInventaire/' + encodeURIComponent(id));
      const t1 = await r1.text();
      const fd = new FormData(); fd.append('str_FILE', new Blob(['CIP;QTE\n0000000;1\n'], { type: 'text/csv' }), 'e2e.csv');
      const r2 = await fetch('../ImportInventaire?lg_INVENTAIRE_ID=' + encodeURIComponent(id) + '&mode_import=ECRASEMENT', { method: 'POST', body: fd });
      const t2 = await r2.text();
      const r3 = await fetch('../api/v1/inventaire/ligne/supprimer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lg_INVENTAIRE_FAMILLE_ID: idLigne }) });
      const t3 = await r3.text();
      return { actualiser: [r1.status, t1.slice(0, 200)], importer: [r2.status, t2.slice(0, 200)], supprimer: [r3.status, t3.slice(0, 200)] }; }, [ID, idLigne]);
    ok('Serveur : « Actualiser le stock » d\'un inventaire clôturé refusé (409, motif)', refus.actualiser[0] === 409 && /clôtur/i.test(refus.actualiser[1]), JSON.stringify(refus.actualiser));
    ok('Serveur : suppression d\'une ligne d\'un inventaire clôturé refusée (motif, ligne toujours là)', /clôtur/i.test(refus.supprimer[1]) && !/"success":1/.test(refus.supprimer[1])
      && q(`SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_FAMILLE_ID = ${idLigne}`) === '1', JSON.stringify(refus.supprimer));
    ok('Serveur : import CSV dans un inventaire clôturé refusé (motif, rien importé)', /clôtur/i.test(refus.importer[1]) && !/produits mis à jour/.test(refus.importer[1]), JSON.stringify(refus.importer));
    /* bilan */
    ok('Bilan : aucune ligne d\'inventaire modifiée (clôturé et en cours)', lignes() === avant, JSON.stringify(lignes().split('\n').filter((x) => avant.split('\n').indexOf(x) < 0)));
    ok('Bilan : stocks des produits inchangés', stocks() === stocksAvant);
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', err.length === 0 && dialogues.length === 0, JSON.stringify({ err, dialogues }));
    /* fichiers ecrits par l'edition d'avant : retires */
    if (rep && /ws_generate_pdf/.test(rep.url())) {
      const doms = [ENV_E2E.PAYARA_DOMAINE, path.join(path.dirname(ENV_E2E.PAYARA_DOMAINE || '.'), 'domain1')].filter(Boolean);
      doms.forEach((d) => { const dir = path.join(d, 'applications', 'prestige', 'data', 'reports', 'pdf');
        if (fs.existsSync(dir)) { fs.readdirSync(dir).filter((f) => /ZZE2E_consultation/.test(f)).forEach((f) => { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* deja retire */ } }); } });
    }
  } catch (x) {
    ok('Parcours sans exception', false, String(x.message).replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 6).join(' | '));
  } finally {
    if (b) { await b.close().catch(() => {}); }
    nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID IN ('${ID}', '${ID_EC}')`) === '0');
    const n = res.filter((x) => x.c).length;
    console.log(`\n${n}/${res.length} ${n === res.length ? 'OK' : 'ECHEC'}`);
    process.exit(n === res.length ? 0 : 1);
  }
})();
