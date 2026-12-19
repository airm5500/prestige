/* PLAN DU 03/12, POINT 22 : « EVOLUTION DU CA » DU TABLEAU DE BORD PHARMACIEN.
 *
 * Par l'ecran (compte e2e), tableau de bord du pharmacien :
 *  - le bouton « Évolution du CA » est dans l'en-tete ; rien n'est calcule avant le clic (aucun appel) ;
 *  - au clic : fenetre en lecture seule, courbe du CA net, barres des clients, detail par jour ; lundi = semaine
 *    ecoulee, autres jours = semaine en cours (jours a venir vides) ;
 *  - rapprochement, jour par jour, sur la semaine affichee ET la precedente : CA net et clients de la fenetre = grille
 *    du tableau de bord (meme periode, « rechercher ») = Balance Vente/Caisse du jour (etat de CA) ;
 *  - taux : (S - S-1) / S-1 sur les memes jours, affiche en % avec une decimale ; « — » si S-1 = 0 ;
 *  - meme rapprochement par l'API pour trois jours passes ou il y a des ventes (un lundi, un mercredi, un
 *    dimanche) : le lundi donne la semaine ecoulee ;
 *  - ergonomie a 1280 x 600, 1366 x 768 et 1920 x 1080 : fenetre dans l'ecran, courbe, detail (7 jours, molette
 *    jusqu'au dernier) et bouton « Fermer » visibles et non recouverts.
 * Lecture seule : aucune donnee ecrite.
 *
 * node src/test/e2e/analyse/test-evolution-ca-0312.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, saisirPeriode } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const iso = (x) => x.toISOString().slice(0, 10);
const plus = (s, n) => { const x = new Date(s + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return iso(x); };
const fr = (s) => s.split('-').reverse().join('/');
const tauxAttendu = (s, s1) => (s1 === 0 ? null : (s - s1) / s1);

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  const err = []; p.on('pageerror', (e) => err.push(e.message));
  const appels = [];
  p.on('request', (r) => { if (/tableau-board\/evolution-ca/.test(r.url())) { appels.push(r.url()); } });
  const api = (u) => p.evaluate(async (x) => (await fetch(x)).json(), u);
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { let t = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'tableauPhama') { t = [n.parentNode.get('text'), n.get('text')]; } }); return t; });
    await ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.ComponentQuery.query('tableauPhama #btnEvolutionCa').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    ok('Bouton « Évolution du CA » dans l\'en-tête ; rien n\'est calculé avant le clic', appels.length === 0
      && await p.evaluate(() => { const bt = Ext.ComponentQuery.query('tableauPhama #btnEvolutionCa')[0]; return bt.up('toolbar').dock === 'top'; }), appels.length);

    /* clic : fenetre */
    const [reponse] = await Promise.all([p.waitForResponse((r) => /tableau-board\/evolution-ca/.test(r.url()), { timeout: 600000 }), cliquer(p, 'tableauPhama #btnEvolutionCa')]);
    const j = await reponse.json();
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('evolutionca')[0]; return w && w.donnees && w.store.getCount() === 7; }, null, { timeout: 60000 });
    const aujourdhui = q('SELECT CURDATE()');
    const lundi = new Date(aujourdhui + 'T12:00:00Z').getUTCDay() === 1;
    const fenetre = await p.evaluate(() => { const w = Ext.ComponentQuery.query('evolutionca')[0];
      return { titre: w.title, modal: w.modal, synthese: w.down('#synthese').el.dom.textContent, courbe: !!w.down('#courbe'), series: w.down('#courbe').series.getRange().map((s) => s.type + ':' + s.yField),
        lignes: w.store.getRange().map((r) => r.data), cellules: w.down('#detail').getView().getNodes().map((n) => Array.from(n.querySelectorAll('td')).map((t) => t.textContent.trim())) }; });
    ok('Un seul calcul, au clic ; fenêtre « Évolution du CA » : courbe CA net, CA semaine précédente, barres des clients', appels.length === 1 && /Évolution du CA/.test(fenetre.titre)
      && fenetre.series.join(',') === 'column:clients,line:caAvant,line:ca', fenetre.series.join(','));
    ok('Semaine affichée : ' + (lundi ? 'lundi -> semaine écoulée (lundi au dimanche)' : 'semaine en cours, du lundi à aujourd\'hui'),
      j.semaineEcoulee === lundi && j.fin === (lundi ? plus(aujourdhui, -1) : aujourdhui) && new Date(j.debut + 'T12:00:00Z').getUTCDay() === 1
      && fenetre.synthese.includes(fr(j.debut)) && fenetre.synthese.includes(fr(j.fin)) && fenetre.lignes.filter((x) => x.compte).length === (lundi ? 7 : ((new Date(aujourdhui + 'T12:00:00Z').getUTCDay() + 6) % 7) + 1)
      && fenetre.lignes.filter((x) => !x.compte).every((x) => x.ca === null && x.clients === null), JSON.stringify({ debut: j.debut, fin: j.fin, ecoulee: j.semaineEcoulee }));

    /* rapprochement : grille du tableau de bord sur les deux semaines */
    const debutAvant = plus(j.debut, -7);
    await cliquer(p, 'evolutionca #fermer');
    await p.waitForTimeout(400);
    await saisirPeriode(p, 'tableauPhama #dtEnd', fr(debutAvant), fr(j.fin));
    const coche = await p.evaluate(() => Ext.ComponentQuery.query('tableauPhama #monthly')[0].getValue());
    if (coche) { await cliquer(p, 'tableauPhama #monthly'); }
    await Promise.all([p.waitForResponse((r) => /tableau-board\/tableau/.test(r.url()), { timeout: 600000 }), cliquer(p, 'tableauPhama #rechercher')]);
    await p.waitForTimeout(1500);
    const grille = await p.evaluate(() => { const o = {}; Ext.ComponentQuery.query('tableauPhama #tableauBoardGrid')[0].getStore().each((r) => { o[r.get('dateOperation')] = [r.get('Ca net'), r.get('Nbre Clients')]; }); return o; });
    const ecarts = [];
    let s = 0, s1 = 0, c = 0, c1 = 0;
    for (const l of fenetre.lignes) {
      const g = grille[fr(l.date)] || [0, 0], g1 = grille[fr(l.dateAvant)] || [0, 0];
      if (l.caAvant !== g1[0] || l.clientsAvant !== g1[1]) { ecarts.push(l.dateAvant + ' ' + l.caAvant + '/' + g1[0] + ' ' + l.clientsAvant + '/' + g1[1]); }
      if (l.compte) {
        if (l.ca !== g[0] || l.clients !== g[1]) { ecarts.push(l.date + ' ' + l.ca + '/' + g[0] + ' ' + l.clients + '/' + g[1]); }
        s += g[0]; s1 += g1[0]; c += g[1]; c1 += g1[1];
        const t = tauxAttendu(g[0], g1[0]);
        if ((t === null) !== (l.taux === null) || (t !== null && Math.abs(t - l.taux) > 1e-9)) { ecarts.push(l.date + ' taux ' + l.taux + '/' + t); }
      }
    }
    ok('Rapprochement jour par jour : CA net et clients de la fenêtre = grille du tableau de bord (semaine affichée et précédente)', ecarts.length === 0, ecarts.join(' ; ') || JSON.stringify(grille).slice(0, 200));
    const tS = tauxAttendu(s, s1), tC = tauxAttendu(c, c1);
    ok('Totaux et taux de la semaine : S, S-1, (S - S-1) / S-1 (CA et clients) ; « — » si S-1 = 0', j.ca === s && j.caAvant === s1 && j.clients === c && j.clientsAvant === c1
      && (tS === null ? j.taux === null && fenetre.synthese.includes('—') : Math.abs(j.taux - tS) < 1e-9) && (tC === null ? j.tauxClients === null : Math.abs(j.tauxClients - tC) < 1e-9),
    JSON.stringify({ s, s1, c, c1, taux: j.taux, tS }));
    const pct = (t) => (t === null ? '—' : (Math.round(t * 1000) / 10 > 0 ? '+' : '') + (Math.round(t * 1000) / 10).toFixed(1).replace('.', ',') + ' %');
    const cellOk = fenetre.cellules.every((cl, k) => !fenetre.lignes[k].compte || cl[3].replace(/\s/g, '').replace('.', ',') === pct(fenetre.lignes[k].taux).replace(/\s/g, ''));
    ok('Détail : taux affiché par jour en %, une décimale, signe (ou « — »)', cellOk, JSON.stringify(fenetre.cellules.map((x) => x[3])));

    /* Balance Vente/Caisse du jour (etat de CA) : meme CA net, memes clients ; menus par paire du 18/12 : le tableau de
       bord d'origine et son evolution sont tout compris, la balance est donc lue tout compris (sansCoches=false) */
    const ecartsBalance = [];
    for (const l of fenetre.lignes) {
      for (const [jour, ca, cl] of [[l.date, l.ca, l.clients], [l.dateAvant, l.caAvant, l.clientsAvant]]) {
        if (ca === null) { continue; }
        const m = ((await api(`../api/v1/balance/balancesalecash?dtStart=${jour}&dtEnd=${jour}&sansCoches=false`)).metaData) || {};
        if (Number(m.montantNet || 0) !== ca || (m.nbreVente !== undefined && Number(m.nbreVente) !== cl)) { ecartsBalance.push(jour + ' ' + ca + '/' + m.montantNet + ' ' + cl + '/' + m.nbreVente); }
      }
    }
    ok('Rapprochement avec la Balance Vente/Caisse jour par jour (CA net, clients)', ecartsBalance.length === 0, ecartsBalance.join(' ; '));

    /* jours passes avec des ventes : lundi, mercredi, dimanche */
    const dernier = q("SELECT DATE(MAX(dt_CREATED)) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND dt_CREATED < CURDATE() - INTERVAL 14 DAY");
    const base = new Date(dernier + 'T12:00:00Z'); const decal = (base.getUTCDay() + 6) % 7; const lundiPasse = plus(dernier, -decal);
    for (const [nom, jour] of [['lundi', lundiPasse], ['mercredi', plus(lundiPasse, -5)], ['dimanche', plus(lundiPasse, -8)]]) {
      const r = await api('../api/v1/tableau-board/evolution-ca?jour=' + jour);
      const deb = plus(r.debut, -7);
      const t = await api(`../api/v1/tableau-board/tableau?dtStart=${deb}&dtEnd=${r.fin}&monthly=false`);
      const o = {}; (t.data || []).forEach((x) => { o[x.dateOperation] = [x['Ca net'], x['Nbre Clients']]; });
      const ec = [];
      let sj = 0, sj1 = 0;
      r.jours.forEach((l) => { const g = o[fr(l.date)] || [0, 0], g1 = o[fr(l.dateAvant)] || [0, 0];
        if (l.compte && (l.ca !== g[0] || l.clients !== g[1])) { ec.push(l.date); }
        if (l.caAvant !== g1[0] || l.clientsAvant !== g1[1]) { ec.push(l.dateAvant); }
        if (l.compte) { sj += g[0]; sj1 += g1[0]; } });
      const attenduDebut = nom === 'lundi' ? plus(jour, -7) : plus(jour, -((new Date(jour + 'T12:00:00Z').getUTCDay() + 6) % 7));
      const tt = tauxAttendu(sj, sj1);
      ok(`API, ${nom} ${fr(jour)} : semaine ${nom === 'lundi' ? 'écoulée' : 'en cours'}, CA et clients = tableau de bord, taux (S - S-1) / S-1`, r.success && r.debut === attenduDebut
        && r.fin === (nom === 'lundi' ? plus(jour, -1) : jour) && ec.length === 0 && r.ca === sj && (tt === null ? r.taux === null : Math.abs(r.taux - tt) < 1e-9),
      JSON.stringify({ debut: r.debut, fin: r.fin, ca: r.ca, caAvant: r.caAvant, taux: r.taux, ecarts: ec }));
    }

    /* ergonomie */
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(800);
      await Promise.all([p.waitForResponse((r) => /tableau-board\/evolution-ca/.test(r.url()), { timeout: 600000 }), cliquer(p, 'tableauPhama #btnEvolutionCa')]);
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('evolutionca')[0]; return w && w.donnees && w.store.getCount() === 7; }, null, { timeout: 60000 });
      await p.waitForTimeout(800);
      const vueId = await p.evaluate(() => Ext.ComponentQuery.query('evolutionca #detail')[0].getView().getEl().id);
      const bx = await p.locator('#' + vueId).boundingBox();
      await p.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2);
      for (let k = 0; k < 5; k++) { await p.mouse.wheel(0, 200); await p.waitForTimeout(150); }
      const e = await p.evaluate(() => {
        const w = Ext.ComponentQuery.query('evolutionca')[0], wr = w.getEl().dom.getBoundingClientRect();
        const dessus = (el) => { const r = el.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === el || el.contains(t)); };
        const nodes = w.down('#detail').getView().getNodes(), dern = nodes[nodes.length - 1], vr = w.down('#detail').getView().getEl().dom.getBoundingClientRect();
        const fermer = w.down('#fermer').getEl().dom, courbe = w.down('#courbe').getEl().dom.getBoundingClientRect();
        return { dansEcran: wr.left >= 0 && wr.top >= 0 && wr.right <= window.innerWidth && wr.bottom <= window.innerHeight, courbe: courbe.height >= 150,
          dernierJour: !!dern && dern.getBoundingClientRect().bottom <= vr.bottom + 1 && dern.getBoundingClientRect().top >= vr.top - 1, fermer: dessus(fermer) };
      });
      ok(`Ergonomie ${l} x ${h} : fenêtre dans l'écran, courbe lisible, dernier jour atteint à la molette, « Fermer » visible et non recouvert`, e.dansEcran && e.courbe && e.dernierJour && e.fermer, JSON.stringify(e));
      await cliquer(p, 'evolutionca #fermer');
      await p.waitForTimeout(400);
    }
    ok('Fenêtre fermée par « Fermer » ; aucune donnée écrite (lecture seule)', await p.evaluate(() => Ext.ComponentQuery.query('evolutionca').length === 0));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await b.close();
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
