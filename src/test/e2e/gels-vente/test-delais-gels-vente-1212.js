/* GELS DU 11/12 : DELAIS D'AFFICHAGE AVEC PLAFOND (points 1, 2 et 4 de l'analyse du 12/12).
 *
 * Mesure de temps : verrou global, aucun autre test d'ecran en meme temps. Chromium, processeur ralenti RALENTI fois
 * (4 par defaut : une caisse plus lente que le poste de test, comme celles de capitale), meme base, memes gestes.
 * Pour chaque geste : temps bloque du fil principal (somme des taches de plus de 50 ms) et delai jusqu'a l'ecran a jour
 * (du geste a la premiere image affichee apres le changement attendu).
 *  1. Entree dans la quantite sans produit choisi (seconde Entree de moaye) : bloque au plus PLAFOND_1 ms ; et seconde
 *     Entree aussitot apres un ajout : au plus PLAFOND_1 ms de plus qu'un ajout simple.
 *  2. Vente assurance : segment Carnet, segment Au comptant, segment Assurance, choix du client, reprise d'une vente
 *     assurance en attente : bloque au plus PLAFOND_2_SEGMENT, PLAFOND_2_CLIENT et PLAFOND_2_REPRISE ms ; ecran a jour
 *     au plus PLAFOND_2_DELAI ms apres le clic sur un segment.
 *  4. Montant recu : 5000 tape a 34 ms par touche, puis 40 chiffres : calcul cumule au plus PLAFOND_4_CALCUL ms par
 *     rafale, aucune tache de plus de PLAFOND_4_TACHE ms, monnaie affichee au plus PLAFOND_4_DELAI ms apres la derniere
 *     touche.
 * Mesures du 12/12 (poste de test, Chromium ralenti 4 fois), ancien code (integration a893fafff) -> corrige :
 *   1. seconde Entree : +1 252 ms -> 0 ; Entree sans produit : 1 131 ms -> 0 ;
 *   2. segments Carnet, Au comptant, Assurance : 1 413, 1 281, 1 415 ms -> 129, 198, 129 ; choix du client : 1 694 -> 791 ;
 *      reprise : 3 788 -> 1 863 (le reste : ouverture de l'ecran de vente et chargement des lignes) ;
 *   4. calcul pendant la rafale : 500 et 801 ms -> 54 et 64 ; 40 chiffres : 34 chiffres perdus et alerte ouverte -> aucun.
 * Bilan : ventes du test retirees (jeu d'essai ZZAUDIT), stock inchange (aucune vente cloturee).
 *
 * Lancement seul :
 *   BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 [E2E_SOURCES=<webapp de la branche>]
 *   node src/test/e2e/gels-vente/test-delais-gels-vente-1212.js
 */
const G = require('./commun-gels');
G.verrouiller('delais des gels de la vente', true);
const { A, L, vues } = G;
const { ok, q } = A;

const RALENTI = Number(process.env.RALENTI || 4);
const PL = {
  1: Number(process.env.PLAFOND_1 || 150),
  segment: Number(process.env.PLAFOND_2_SEGMENT || 200),
  client: Number(process.env.PLAFOND_2_CLIENT || 1100),
  reprise: Number(process.env.PLAFOND_2_REPRISE || 2600),
  delai2: Number(process.env.PLAFOND_2_DELAI || 400),
  calcul4: Number(process.env.PLAFOND_4_CALCUL || 100),
  tache4: Number(process.env.PLAFOND_4_TACHE || 100),
  delai4: Number(process.env.PLAFOND_4_DELAI || 400),
};
const METHODES = ['recoverVenteView', 'loadVenteData', 'loadClientAssurance', 'showAssureContainer', 'hideAssureContainer', 'choisirClientAssurance',
  'montantRecuChangeListener'];
const ms = (r, m) => (r.appels[m] ? r.appels[m].ms : 0);

async function taperQte(p, qte) { await p.keyboard.press('Control+A'); await p.keyboard.type(String(qte), { delay: 30 }); }
async function attendreGrille(p, avant) {
  await p.waitForFunction(([g, a]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getRange()
    .map((y) => y.get('intCIP') + ':' + y.get('intQUANTITY')).join(',') !== a; }, [L.GRILLE, avant], { timeout: 60000, polling: 5 });
}
/* geste chronometre : t0 pose dans la page, geste, condition attendue a chaque image, delai jusqu'a l'image suivante */
async function chrono(p, geste, condition, arg) {
  await G.zero(p);
  await p.evaluate(() => { window.__t0 = performance.now(); });
  await geste();
  await p.waitForFunction(condition, arg, { timeout: 60000, polling: 'raf' });
  const delai = await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(Math.round(performance.now() - window.__t0)))));
  await p.waitForTimeout(2000);
  const r = await G.releve(p);
  r.delai = delai;
  return r;
}

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const TP1 = A.tiersPayant('DEL1', '1');
    const P = [0, 1, 2].map((i) => L.produitSimple(100 + i));
    const cips = P.map((x) => L.cip(x));
    const PM = A.produit(110, 50, " AND f.int_PRICE BETWEEN 1000 AND 4000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
      + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
      + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND COALESCE(f.is_scheduled, 0) = 0');
    const cipM = L.cip(PM);
    const stockAvant = [...P, PM].map((x) => A.stock(x));
    ok('Precondition : produits distincts a CIP unique', new Set([...P, PM].map((x) => x.id)).size === 4 && [...cips, cipM].every(Boolean), cips.concat(cipM).join(','));

    sess = await G.connecter({ width: 1500, height: 900 }, 'chromium');
    const { p, api } = sess;
    await A.clientAssure(api, 'DEL', [{ tp: TP1, taux: 80 }]);
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: RALENTI });
    console.log('   processeur ralenti ' + RALENTI + ' fois');

    /* ---------- 1. Entree sur la quantite ---------- */
    await L.nouvelleVente(p);
    await G.instrumenter(p, METHODES);
    await G.choisirProduit(p, cips[0]);
    await taperQte(p, 1);
    let avant = await G.empreinte(p);
    await G.zero(p);
    await p.keyboard.press('Enter');
    await attendreGrille(p, avant);
    await p.waitForTimeout(2500);
    const simple = await G.releve(p);
    L.noterVente(await L.venteCourante(p));
    await G.choisirProduit(p, cips[1]);
    await taperQte(p, 2);
    avant = await G.empreinte(p);
    await G.zero(p);
    await p.keyboard.press('Enter');
    await attendreGrille(p, avant);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(2500);
    const double = await G.releve(p);
    console.log('   1. ajout simple ' + JSON.stringify({ bloque: simple.bloque, pire: simple.pire }) + ' ; ajout + seconde Entree ' + JSON.stringify({ bloque: double.bloque, pire: double.pire, appels: double.appels }));
    ok('1. seconde Entree aussitot apres un ajout : au plus ' + PL[1] + ' ms bloques de plus qu\'un ajout simple', double.bloque - simple.bloque <= PL[1],
      (double.bloque - simple.bloque) + ' ms (double ' + double.bloque + ', simple ' + simple.bloque + ')');
    await p.click(await G.selecteur(p, G.CHAMP_QTE));
    await G.zero(p);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(2500);
    const vide = await G.releve(p);
    console.log('   1. Entree dans la quantite sans produit : ' + JSON.stringify(vide));
    ok('1. Entree dans la quantite sans produit : au plus ' + PL[1] + ' ms bloques', vide.bloque <= PL[1], vide.bloque + ' ms, pire tache ' + vide.pire + ' ms');

    /* ---------- 4. montant recu ---------- */
    await L.nouvelleVente(p);
    await G.instrumenter(p, METHODES);
    await L.taperArticle(p, cipM);
    L.noterVente(await L.venteCourante(p));
    await p.waitForFunction(() => { const d = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return d && d.montantNet > 0; }, null, { timeout: 20000 });
    const net = await p.evaluate(() => testextjs.app.getController('VenteCtr').getNetAmountToPay().montantNet);
    for (const [nom, texte, attendu] of [['5000 en rafale', '5000', (e) => e.monnaie === 5000 - net], ['40 chiffres en rafale', '3617453201174521698400123456789012345678', (e) => e.cloture === false]]) {
      await p.click(await G.selecteur(p, 'doventemanager #contenu #montantRecu'));
      await p.keyboard.press('Control+A'); await p.keyboard.press('Delete');
      await p.waitForTimeout(800);
      if (await vues.texteMessage(p)) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(500); }
      await G.zero(p);
      await p.keyboard.type(texte, { delay: 34 });
      await p.evaluate(() => { window.__t0 = performance.now(); });
      const lire = () => p.evaluate(() => { const v = testextjs.app.getController('VenteCtr'), b = v.getVnobtnCloture();
        return { monnaie: Number(String(v.getMonnaie().getValue()).replace(/[^\d-]/g, '')) || 0, cloture: b ? !b.isDisabled() : null, brut: v.getMontantRecu().getRawValue() }; });
      let delai = null;
      for (let i = 0; i < 60; i++) { const e = await lire(); if (attendu(e)) { delai = await p.evaluate(() => Math.round(performance.now() - window.__t0)); break; } await p.waitForTimeout(20); }
      await p.waitForTimeout(1500);
      const r = await G.releve(p);
      const e = await lire();
      console.log('   4. ' + nom + ' : ' + JSON.stringify({ calcul: ms(r, 'montantRecuChangeListener'), appels: r.appels.montantRecuChangeListener, pire: r.pire, bloque: r.bloque, delai, e }));
      ok('4. ' + nom + ' : calcul cumule au plus ' + PL.calcul4 + ' ms', ms(r, 'montantRecuChangeListener') <= PL.calcul4, ms(r, 'montantRecuChangeListener') + ' ms ; ' + JSON.stringify(r.appels));
      ok('4. ' + nom + ' : aucune tache de plus de ' + PL.tache4 + ' ms pendant la rafale', r.pire <= PL.tache4, r.pire + ' ms');
      ok('4. ' + nom + ' : ecran juste au plus ' + PL.delai4 + ' ms apres la derniere touche', delai !== null && delai <= PL.delai4 && e.brut.replace(/\D/g, '') === texte,
        'delai ' + delai + ' ms ; ' + JSON.stringify(e));
    }
    if (await vues.texteMessage(p)) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(500); }

    /* ---------- 2. vente assurance ---------- */
    await L.nouvelleVente(p);
    await G.instrumenter(p, METHODES);
    const segment = async (nom, libelle, valeur, cond) => {
      const r = await chrono(p, () => p.locator('text=/^\\s*' + libelle + '\\s*$/').filter({ visible: true }).first().click(), cond, valeur);
      console.log('   2. ' + nom + ' : ' + JSON.stringify({ bloque: r.bloque, pire: r.pire, delai: r.delai, runs: r.runs }));
      ok('2. ' + nom + ' : au plus ' + PL.segment + ' ms bloques', r.bloque <= PL.segment, r.bloque + ' ms, pire tache ' + r.pire);
      ok('2. ' + nom + ' : ecran a jour au plus ' + PL.delai2 + ' ms apres le clic', r.delai <= PL.delai2, r.delai + ' ms');
    };
    const assure = (v) => { const c = testextjs.app.getController('VenteCtr'); return c.getSafeComboValue('getTypeVenteCombo', '?') === v
      && c.getAssureContainer().isVisible(true) === (v !== '1'); };
    await segment('segment Carnet', 'Carnet', '3', assure);
    await segment('segment Au comptant', 'Au comptant', '1', assure);
    await segment('segment Assurance', 'Assurance', '2', assure);
    const rc = await chrono(p, () => L.choisirClient(p, A.MARQUE + ' DEL'), () => { const c = testextjs.app.getController('VenteCtr'); return c.getNomAssure().getValue() === 'ESSAI'; });
    console.log('   2. choix du client : ' + JSON.stringify({ bloque: rc.bloque, pire: rc.pire, runs: rc.runs }));
    ok('2. choix du client : au plus ' + PL.client + ' ms bloques', rc.bloque <= PL.client, rc.bloque + ' ms, pire tache ' + rc.pire);
    await L.saisirBon(p, 1, A.MARQUE + '-BON-DEL');
    await L.taperArticle(p, cips[2]);
    const venteA = await L.venteCourante(p); L.noterVente(venteA);
    const ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteA}'`);
    await vues.cliquer(p, 'doventemanager #btnStandBy');
    await p.waitForTimeout(2500);
    await vues.ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager gridpanel').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
    await rangee.waitFor({ timeout: 30000 });
    await G.instrumenter(p, METHODES);
    const rr = await chrono(p, () => rangee.locator('.act-modifier').first().click(), (id) => { try { const c = testextjs.app.getController('VenteCtr');
      return c.current && c.current.lgPREENREGISTREMENTID === id && c.getNomAssure().getValue() === 'ESSAI' && c.getVnogrid().getStore().getCount() === 1; } catch (e) { return false; } }, venteA);
    console.log('   2. reprise de la vente assurance : ' + JSON.stringify({ bloque: rr.bloque, pire: rr.pire, delai: rr.delai, runs: rr.runs }));
    ok('2. reprise d\'une vente assurance en attente : au plus ' + PL.reprise + ' ms bloques', rr.bloque <= PL.reprise, rr.bloque + ' ms, pire tache ' + rr.pire + ', ecran a jour en ' + rr.delai + ' ms');

    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    ok('Bilan : stock des produits inchange (aucune vente cloturee)', [...P, PM].every((x, i) => A.stock(x) === stockAvant[i]), JSON.stringify(stockAvant));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    G.leverVerrous();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
