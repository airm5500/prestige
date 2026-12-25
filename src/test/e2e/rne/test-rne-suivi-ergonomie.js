/* SUIVI DES TICKETS RNE : ergonomie de l'ecran complet (regle CLAUDE.md), a 1280 x 600, 1366 x 768 et 1920 x 1080.
 * 70 lignes de suivi marquees ZZE2E-RNE (aucune vente touchee), etat « Toutes » choisi dans la liste, molette jusqu'a
 * la derniere ligne, boutons du bas visibles et non recouverts (c'est eux qui recoivent le clic), selection d'une
 * ligne a la souris, confirmation de l'avoir dans le bouton lui-meme puis Echap qui l'annule (aucun envoi).
 *
 * Lancement : BASE=http://localhost:11090/prestige DB_TEST=clementine E2E_BASE_LIBRE=1 node src/test/e2e/rne/test-rne-suivi-ergonomie.js
 */
const L = require('../ligne-comptant/commun');
const { ok, q, exec, A } = L;

const N = 70;
const nettoyer = () => exec("DELETE FROM t_rne_vente WHERE vente_id LIKE 'ZZE2E-RNE-%'");

(async () => {
  nettoyer();
  const valeurs = [];
  for (let i = 0; i < N; i++) {
    const st = i % 7 === 0 ? 'AVOIR_ECHEC' : (i % 3 === 0 ? 'CERTIFIE' : 'NON_CERTIFIE');
    valeurs.push("('ZZE2E-RNE-" + String(i).padStart(3, '0') + "', '" + st + "', " + (100 + i * 35) + ", 'cash', "
      + (st === 'NON_CERTIFIE' ? 'NULL' : "'ZZREF" + i + "'") + ", 'essai ergonomie', " + (1 + i % 3)
      + ", NOW() - INTERVAL " + i + " MINUTE, NOW())");
  }
  exec('INSERT INTO t_rne_vente (vente_id, statut, montant, moyen_paiement, reference, message, essais, created_at, updated_at) VALUES ' + valeurs.join(','));
  const { b, p, erreurs } = await A.connecter();
  try {
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await L.ouvrirEcran(p, 'suivirne');
      await L.visible(p, 'suivirne #rneGrille');
      // etat « Toutes » choisi a la souris dans la liste
      const combo = await p.evaluate(() => { const c = Ext.ComponentQuery.query('suivirne #rneStatut')[0]; return c.inputEl.dom.id; });
      await p.click('#' + combo);
      await p.click('.x-boundlist-item:has-text("Toutes")');
      await p.waitForFunction((n) => { const s = Ext.ComponentQuery.query('suivirne #rneGrille')[0].getStore(); return !s.isLoading() && s.getCount() >= n; }, N, { timeout: 30000 });
      const nos = await p.evaluate(() => { const s = Ext.ComponentQuery.query('suivirne #rneGrille')[0].getStore(); let n = 0; s.each((r) => { if (/^ZZE2E-RNE-/.test(r.get('venteId'))) { n++; } }); return n; });
      ok(w + 'x' + h + ' : les ' + N + ' lignes d\'essai sont listées', nos === N, nos);
      // molette jusqu'a la derniere ligne
      const corps = await p.evaluate(() => { const g = Ext.ComponentQuery.query('suivirne #rneGrille')[0]; const r = g.getView().getEl().dom.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
      await p.mouse.move(corps.x, corps.y);
      for (let i = 0; i < 60; i++) { await p.mouse.wheel(0, 400); }
      await p.waitForTimeout(400);
      const derniere = await p.evaluate(() => {
        const g = Ext.ComponentQuery.query('suivirne #rneGrille')[0]; const v = g.getView();
        const n = v.getNode(g.getStore().getCount() - 1); if (!n) { return null; }
        const r = n.getBoundingClientRect(); const c = v.getEl().dom.getBoundingClientRect();
        return { visible: r.bottom <= c.bottom + 1 && r.top >= c.top - 1, x: r.left + 40, y: r.top + r.height / 2 };
      });
      ok(w + 'x' + h + ' : molette jusqu\'à la dernière ligne, visible', !!derniere && derniere.visible, derniere);
      // boutons du bas visibles et non recouverts
      const boutons = await p.evaluate(() => ['rneRelancer', 'rneReimprimer', 'rneAvoir'].map((id) => {
        const el = Ext.ComponentQuery.query('suivirne #' + id)[0].getEl().dom; const r = el.getBoundingClientRect();
        const cible = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { id, dansEcran: r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && r.width > 0, recoit: !!cible && el.contains(cible) };
      }));
      ok(w + 'x' + h + ' : boutons du bas visibles et non recouverts', boutons.every((x) => x.dansEcran && x.recoit), boutons);
      // ligne AVOIR_ECHEC cliquee a la souris : confirmation dans le bouton, Echap l'annule
      const cible = await p.evaluate(() => {
        const g = Ext.ComponentQuery.query('suivirne #rneGrille')[0]; const i = g.getStore().findExact('venteId', 'ZZE2E-RNE-000');
        g.getView().focusRow(i); const r = g.getView().getNode(i).getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height / 2 };
      });
      await p.mouse.click(cible.x, cible.y);
      const bouton = await p.evaluate(() => Ext.ComponentQuery.query('suivirne #rneAvoir')[0].getEl().dom.id);
      const etat0 = await p.evaluate(() => { const bt = Ext.ComponentQuery.query('suivirne #rneAvoir')[0]; return { actif: !bt.isDisabled(), texte: bt.getText() }; });
      await p.click('#' + bouton);
      const texte1 = await p.evaluate(() => Ext.ComponentQuery.query('suivirne #rneAvoir')[0].getText());
      await p.keyboard.press('Escape');
      const texte2 = await p.evaluate(() => Ext.ComponentQuery.query('suivirne #rneAvoir')[0].getText());
      const fenetres = await p.evaluate(() => Ext.ComponentQuery.query('window[hidden=false]').filter((x) => x.isVisible()).length);
      ok(w + 'x' + h + ' : avoir confirmé dans le bouton (pas de fenêtre), Échap annule',
        etat0.actif && texte1 === 'Confirmer l\'avoir ?' && texte2 === 'Émettre l\'avoir' && fenetres === 0, { etat0, texte1, texte2, fenetres });
      const essais = q("SELECT essais FROM t_rne_vente WHERE vente_id = 'ZZE2E-RNE-000'");
      ok(w + 'x' + h + ' : aucun envoi pendant l\'essai', essais === '1', essais);
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs);
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    nettoyer();
    ok('Jeu d\'essai retiré', q("SELECT COUNT(*) FROM t_rne_vente WHERE vente_id LIKE 'ZZE2E-RNE-%'") === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})().catch((e) => { console.error(e); nettoyer(); process.exit(1); });
