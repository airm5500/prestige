/* RETOUR DU 03/12, POINT 1 : FENETRE « CLIENT(S) CORRESPONDANT(S) A LA RECHERCHE » (vente assurance).
 * « la fenetre est trop petite » : 400 px de haut quelle que soit la taille de l'ecran, 6 a 7 clients visibles.
 * Correction : la fenetre prend la hauteur de l'ecran (marge 40 px) et 80 % de sa largeur.
 *
 * Jeu d'essai : 30 clients assures (E2EZLCA, retires a la fin), taux varies (50 a 100 %), deux organismes en
 * alternance. Par l'ecran, a 1280 x 600, 1366 x 768 et 1920 x 1080 : SERVICE CLIENT > Ventes, « Nouvelle vente »,
 * « Assurance », prefixe tape dans la recherche du client, Entree. Controles :
 *  - la fenetre tient dans l'ecran et en occupe presque toute la hauteur ; elle montre au moins
 *    (hauteur de l'ecran - 220) / hauteur d'une ligne clients d'un coup (10 a 600 px, contre 6 avant) ;
 *  - molette jusqu'a la derniere ligne : le 30e client devient visible ; « Annuler » visible et c'est lui qui recoit le
 *    clic ; le compteur dit « 30 clients trouves » ;
 *  - rapprochement : ecran (identifiant, organisme, taux de chaque ligne) = base.
 * Lancement seul : node src/test/e2e/vente/test-liste-clients-assurance-0312.js
 */
const C = require('../audits/commun');
const { ok, q } = C;
const { ouvrirMenu, cliquer } = require('../outils/vues');

const P = 'E2EZLCA';
const N = 30;
const nettoyer = () => q(`DELETE FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '${P}%';
  DELETE FROM t_compte_client WHERE lg_COMPTE_CLIENT_ID LIKE '${P}%'; DELETE FROM t_client WHERE lg_CLIENT_ID LIKE '${P}%'`);

(async () => {
  nettoyer();
  const [T1, T2] = q(`SELECT lg_TIERS_PAYANT_ID FROM t_tiers_payant WHERE str_STATUT = 'enable' ORDER BY lg_TIERS_PAYANT_ID LIMIT 2`).split(/\r?\n/);
  const sql = [];
  for (let n = 1; n <= N; n++) {
    const c = `${P}-C${n}`, k = `${P}-K${n}`, taux = 50 + ((n * 7) % 51);
    sql.push(`INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_NUMERO_SECURITE_SOCIAL, lg_TYPE_CLIENT_ID,
      dt_CREATED, dt_UPDATED, str_STATUT) VALUES ('${c}', '${P}${n}', '${P}', 'ESSAI ${n}', '${P}MAT${n}', '1', NOW(), NOW(), 'enable')`);
    sql.push(`INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, lg_CLIENT_ID, str_STATUT, dt_CREATED, dt_UPDATED, dbl_PLAFOND, dbl_QUOTA_CONSO_MENSUELLE)
      VALUES ('${k}', '${c}', 'enable', NOW(), NOW(), 0, 0)`);
    sql.push(`INSERT INTO t_compte_client_tiers_payant (lg_COMPTE_CLIENT_TIERS_PAYANT_ID, lg_COMPTE_CLIENT_ID, lg_TIERS_PAYANT_ID, dt_CREATED, dt_UPDATED,
      str_STATUT, int_POURCENTAGE, int_PRIORITY, dbl_PLAFOND, dbl_QUOTA_CONSO_MENSUELLE, str_NUMERO_SECURITE_SOCIAL, db_PLAFOND_ENCOURS,
      db_CONSOMMATION_MENSUELLE, b_IsAbsolute, b_CANBEUSE) VALUES ('${P}-L${n}', '${k}', '${n % 2 ? T1 : T2}', NOW(), NOW(), 'enable', ${taux}, 1, 0, 0,
      '${P}MAT${n}', 0, 0, 0, 1)`);
  }
  q(sql.join(';\n'));
  /* base : client -> organisme|taux */
  const base = {};
  q(`SELECT c.lg_CLIENT_ID, t.str_FULLNAME, o.int_POURCENTAGE FROM t_client c JOIN t_compte_client k ON k.lg_CLIENT_ID = c.lg_CLIENT_ID
     JOIN t_compte_client_tiers_payant o ON o.lg_COMPTE_CLIENT_ID = k.lg_COMPTE_CLIENT_ID JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID = o.lg_TIERS_PAYANT_ID
     WHERE c.lg_CLIENT_ID LIKE '${P}%'`).split(/\r?\n/).filter(Boolean).forEach((l) => { const [c, tp, taux] = l.split('\t'); base[c] = tp.trim() + '|' + String(taux).trim(); });

  let sess = null;
  const erreurs = [];
  try {
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      if (sess) { erreurs.push(...sess.erreurs); await sess.b.close().catch(() => {}); }
      sess = await C.connecter();
      const p = sess.p, t = l + '×' + h + ' : ';
      await p.setViewportSize({ width: l, height: h });
      await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
      await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
      await cliquer(p, 'cloturerventemanager #addBtn');
      await p.waitForFunction(() => Ext.ComponentQuery.query('doventemanager #typeVente').some((x) => x.isVisible(true)), null, { timeout: 60000 });
      await p.waitForTimeout(1500);
      await p.locator('text=/^\\s*Assurance\\s*$/').filter({ visible: true }).first().click();
      await p.waitForTimeout(1500);
      const reponse = p.waitForResponse((r) => r.url().includes('/api/v1/client/all'), { timeout: 60000 });
      await cliquer(p, 'doventemanager #contenu #clientSearchTextField');
      await p.keyboard.type(P, { delay: 20 });
      await p.keyboard.press('Enter');
      await reponse;
      await p.waitForFunction(() => Ext.ComponentQuery.query('assuranceClient').some((w) => w.isVisible()), null, { timeout: 20000 });
      await p.waitForTimeout(1200);
      const m = await p.evaluate(() => {
        const w = Ext.ComponentQuery.query('assuranceClient').filter((x) => x.isVisible())[0], r = w.getEl().dom.getBoundingClientRect();
        const vue = w.down('gridpanel').getView().getEl().dom, rv = vue.getBoundingClientRect();
        const lignes = Array.from(vue.querySelectorAll('.x-grid-row'));
        const entieres = lignes.filter((x) => { const a = x.getBoundingClientRect(); return a.top >= rv.top - 1 && a.bottom <= rv.bottom + 1; }).length;
        return { haut: Math.round(r.top), bas: Math.round(r.bottom), gauche: Math.round(r.left), droite: Math.round(r.right), hauteur: Math.round(r.height),
          ligne: lignes.length ? Math.round(lignes[0].getBoundingClientRect().height) : 0, visibles: entieres, total: lignes.length,
          compteur: w.down('#nbClientsTrouves').text,
          ecran: w.down('gridpanel').getStore().getRange().map((x) => { const tp = (x.get('tiersPayants') || []).filter((y) => y.principal)[0] || (x.get('tiersPayants') || [])[0] || {};
            return x.get('lgCLIENTID') + '=' + String(tp.tpFullName || '').trim() + '|' + tp.taux; }) };
      });
      const minimum = Math.floor((h - 220) / (m.ligne || 30));
      ok(t + 'fenêtre dans l\'écran, presque toute la hauteur (' + m.hauteur + ' px)', m.haut >= 0 && m.bas <= h && m.gauche >= 0 && m.droite <= l && m.hauteur >= h - 60, JSON.stringify(m).slice(0, 300));
      ok(t + 'au moins ' + minimum + ' clients visibles d\'un coup (' + m.visibles + ')', m.visibles >= minimum && m.visibles >= 10, JSON.stringify({ visibles: m.visibles, ligne: m.ligne }));
      ok(t + 'compteur « ' + N + ' clients trouvés »', m.compteur === N + ' clients trouvés', m.compteur);
      const ecarts = m.ecran.filter((x) => { const [id, v] = x.split('='); return base[id] !== v; });
      ok(t + 'rapprochement écran = base (organisme, taux) pour les ' + N + ' clients', m.ecran.length === N && ecarts.length === 0, ecarts.slice(0, 5).join(' ; '));
      /* molette jusqu'a la derniere ligne */
      const vueBox = await p.evaluate(() => { const r = Ext.ComponentQuery.query('assuranceClient').filter((x) => x.isVisible())[0].down('gridpanel').getView().getEl().dom.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
      await p.mouse.move(vueBox[0], vueBox[1]);
      for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(100); }
      await p.waitForTimeout(500);
      const fin = await p.evaluate((n) => {
        const w = Ext.ComponentQuery.query('assuranceClient').filter((x) => x.isVisible())[0], vue = w.down('gridpanel').getView().getEl().dom, rv = vue.getBoundingClientRect();
        const lignes = vue.querySelectorAll('.x-grid-row'), der = lignes[lignes.length - 1].getBoundingClientRect();
        const b = w.down('#btnCancelClient').getEl().dom, rb = b.getBoundingClientRect(), cible = document.elementFromPoint(rb.left + rb.width / 2, rb.top + rb.height / 2);
        return { derniere: lignes.length === n && der.bottom <= rv.bottom + 1 && der.top >= rv.top - 1, annuler: rb.bottom <= window.innerHeight && !!cible && b.contains(cible) };
      }, N);
      ok(t + 'molette : la dernière ligne devient visible', fin.derniere, JSON.stringify(fin));
      ok(t + '« Annuler » visible et c\'est lui qui reçoit le clic', fin.annuler, JSON.stringify(fin));
      await cliquer(p, 'assuranceClient{isVisible()} #btnCancelClient');
      await p.waitForTimeout(600);
      ok(t + 'Annuler ferme la fenêtre', await p.evaluate(() => !Ext.ComponentQuery.query('assuranceClient').some((w) => w.isVisible())));
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0 && sess.erreurs.length === 0, erreurs.concat(sess.erreurs).join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    nettoyer();
    C.nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID LIKE '${P}%'`) === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
