/* GESTION DES DETAILS, LOT 5 (05/12/2026) : DECONDITIONNER DEPUIS L'ONGLET « SUGGESTION DÉTAIL » (UN BOUTON PAR LIGNE).
 *
 * Decisions : un bouton par ligne (Q4), confirmation dans le bouton (aucune fenetre), aucun droit propre (Q7), stock
 * de l'emplacement de l'utilisateur (Q8), stock apres au-dessus du seuil (Q12). Tout par les clics, a 1280×600 ;
 * concurrence et relance par la page (meme session).
 * Jeu d'essai (paires de laborex_v1_db, remises a l'identique) ; c = contenance reelle de la boite :
 *  A : detail 2, seuil 2c+1, boites en nombre -> 2 boites, +2c ; B : detail 0, seuil 3c, 1 boite -> 1 boite
 *  (insuffisantes) ; S : detail 1, seuil c -> 1 boite, stock de la boite change entre l'affichage et la confirmation ;
 *  W : double clics ; C : aucune boite -> pas de bouton ; Q : detail 0, seuil c-1 -> 1 boite, envois simultanes.
 *  1. A : premier clic sur l'icone -> « 2 boîtes → +2c u ? » a sa place, aucun envoi, rien d'ecrit ; second clic ->
 *     bandeau « ✔ … », delai plafonne ; bilan exact (stocks, deconditionnements, hmvtproduit, mouvements, journal,
 *     operation « suggestion ») ; la ligne disparait (stock au-dessus du seuil) ;
 *  2. rapprochement : bandeau = onglet « Historique des déconditionnements » = « Liste des Produits détaillés » = base ;
 *  3. B : boites insuffisantes, 1 boite deconditionnee ; la ligne devient « aucune boîte » sans bouton ;
 *  4. S : stock modifie entre l'affichage et la confirmation -> refus en clair, rien d'ecrit, liste recalculee ; un
 *     nouveau clic sur la ligne recalculee passe ;
 *  5. C : ligne « aucune boîte » sans bouton ; aucune icone dans la liste des anomalies ;
 *  6. W : double clic sur l'icone puis double clic sur la confirmation : une seule operation ;
 *  7. Q : meme cle envoyee deux fois en meme temps : une operation, la seconde reponse la rend (rejoue) ; deux cles en
 *     meme temps : un succes, un refus en clair ;
 *  8. ergonomie 1280×600 : colonne d'action visible, en-tetes entiers, confirmation dans l'ecran ; aucune erreur JS.
 * Lancement seul : node src/test/e2e/details/test-deconditionner-suggestion-0512.js
 */
const C = require('../prix-reference/commun');
const { ok, A, exec } = C;
const D = require('./commun-deconditionnement');

const P = D.paires(6, 'ASC');
const [PA, PB, PS, PW, PC, PQ] = P;

(async () => {
  if (P.length < 6) {
    ok('Préparation : 6 paires boîte / détail', false, P.length);
    process.exit(1);
  }
  const sauve = new D.Sauvegarde(P);
  const stock = (id, v) => exec('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + v + ', int_NUMBER = ' + v + " WHERE lg_FAMILLE_ID = '" + id + "';");
  const seuil = (x, v) => exec('UPDATE t_famille SET int_SEUILDETAIL = ' + v + " WHERE lg_FAMILLE_ID = '" + x.d + "';");
  try {
    seuil(PA, 2 * PA.c + 1); stock(PA.d, 2); stock(PA.b, PA.seuilMin + 30);
    /* B : la boite tombe a 0, sous son seuil de commande : suggestion de commande coupee le temps du test */
    seuil(PB, 3 * PB.c); stock(PB.d, 0); stock(PB.b, 1); exec("UPDATE t_famille SET bool_SUGGERABLE = 0 WHERE lg_FAMILLE_ID = '" + PB.b + "';");
    seuil(PS, PS.c); stock(PS.d, 1); stock(PS.b, PS.seuilMin + 30);
    seuil(PW, PW.c - 1); stock(PW.d, 0); stock(PW.b, PW.seuilMin + 30);
    seuil(PC, PC.c); stock(PC.d, 0); stock(PC.b, 0);
    /* Q : seuil c - 1, detail 0 -> 1 boite (stock apres c, au-dessus du seuil) */
    seuil(PQ, PQ.c - 1); stock(PQ.d, 0); stock(PQ.b, PQ.seuilMin + 30);
  } catch (err) {
    sauve.remettre();
    throw err;
  }

  /* connexion en echec (serveur pas pret) : les donnees preparees sont remises quand meme */
  let sess;
  try {
    sess = await A.connecter();
  } catch (err) {
    ok('Connexion', false, err.message);
    ok("Nettoyage : fiches, stocks, mouvements du jour remis à l'identique, traces du test retirées", sauve.remettre());
    A.bilan();
    return;
  }
  const { p } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const envois = [];
  p.on('request', (r) => { if (/suggestions\/deconditionner/.test(r.url())) { envois.push(r.url()); } });
  const chercher = async (texte) => {
    const id = await p.evaluate(() => Ext.ComponentQuery.query('suggestiondetail')[0].down('#sgRech').inputEl.dom.id);
    await p.click('#' + id);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Delete');
    if (texte) { await p.keyboard.type(texte, { delay: 10 }); }
    const rep = p.waitForResponse((r) => /details\/suggestions\?/.test(r.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(500);
  };
  /* ligne du detail dans la grille (marquee pour les clics), ou null */
  const ligne = (x) => p.evaluate((id) => {
    const o = Ext.ComponentQuery.query('suggestiondetail')[0], g = o.down('#sgGrille'), v = g.getView(), i = o.store.findExact('detailId', id);
    document.querySelectorAll('[data-e2e]').forEach((n) => n.removeAttribute('data-e2e'));
    if (i < 0) { return null; }
    const r = o.store.getAt(i), n = v.getNode(i);
    n.setAttribute('data-e2e', 'ligne');
    const img = n.querySelector('img.sg-deco');
    return { etat: r.get('etat'), proposees: r.get('proposees'), unites: r.get('unites'), stockBoite: r.get('stockBoite'), stockDetail: r.get('stockDetail'),
      icone: !!img, bulle: img ? img.getAttribute('data-qtip') : null };
  }, x.d);
  const confirmation = () => p.evaluate(() => {
    const b = document.querySelector('.prestige-confirmer-icone');
    if (!b) { return null; }
    const r = b.getBoundingClientRect();
    return { texte: b.textContent, dansEcran: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight };
  });
  const bandeau = () => p.evaluate(() => {
    const o = Ext.ComponentQuery.query('suggestiondetail')[0], b = o.down('#sgBandeau');
    return b && b.isVisible() ? o.down('#sgResultat').getEl().dom.textContent.trim() : null;
  });
  const icone = () => p.locator('[data-e2e=ligne] img.sg-deco').first();
  /* clic sur l'icone, puis (apres la garde de 400 ms) sur la confirmation ; rend le bandeau et le delai */
  const deconditionner = async (avantConfirmation) => {
    await icone().click();
    await p.waitForTimeout(700);
    const conf = await confirmation();
    if (avantConfirmation) { await avantConfirmation(conf); }
    const rep = p.waitForResponse((r) => /suggestions\/deconditionner/.test(r.url()), { timeout: 15000 }).catch(() => null);
    const t = Date.now();
    await p.locator('.prestige-confirmer-icone').first().click();
    await rep;
    await p.waitForFunction(() => { const o = Ext.ComponentQuery.query('suggestiondetail')[0]; return o.down('#sgBandeau').isVisible() && !o.store.isLoading(); }, null, { timeout: 15000 }).catch(() => {});
    const delai = Date.now() - t;
    await p.waitForTimeout(500);
    return { conf, bandeau: await bandeau(), delai };
  };
  const poster = (corps) => p.evaluate(async (liste) => Promise.all(liste.map((c) => fetch('../api/v1/details/suggestions/deconditionner', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).then(async (r) => ({ statut: r.status, texte: await r.text() })))), corps);
  const json = (t) => { try { return JSON.parse(t); } catch (e) { return null; } };
  const lib = (k, u) => k + ' boîte' + (k > 1 ? 's' : '') + ' → +' + u + ' u';

  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await C.ouvrirEcran(p, 'detailsmanager');
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('detailsmanager')[0]; return e && e.isVisible(true); }, null, { timeout: 30000 });
    await p.locator('.x-tab').filter({ visible: true, hasText: 'Suggestion détail' }).first().click();
    await p.waitForFunction(() => { const o = Ext.ComponentQuery.query('suggestiondetail')[0]; return o && o.isVisible(true) && !o.store.isLoading() && o.store.getCount() > 0; }, null, { timeout: 30000 });

    /* ---- 1. A : confirmation dans l'icone, puis operation ---- */
    let av = D.releve(PA);
    await chercher(PA.dcip);
    let l = await ligne(PA);
    ok('1. A : icône sur la ligne, info-bulle « Déconditionner ' + lib(2, 2 * PA.c) + ' »', l && l.icone && l.proposees === 2 && l.bulle === 'Déconditionner ' + lib(2, 2 * PA.c), JSON.stringify(l));
    let r = await deconditionner(async (conf) => {
      ok('1. Premier clic : « ' + lib(2, 2 * PA.c) + ' ? » à la place de l\'icône, dans l\'écran ; aucun envoi, rien d\'écrit',
        conf && conf.texte === lib(2, 2 * PA.c) + ' ?' && conf.dansEcran && envois.length === 0 && D.ecarts(D.releve(PA), av).length === 0, JSON.stringify(conf) + ' ' + envois.length);
    });
    let lu = D.releve(PA), ec = D.ecarts(lu, D.attendu(PA, av, 2, 'suggestion'));
    const bandA = '✔ ' + PA.dcip;
    ok('1. Second clic : bandeau « ' + lib(2, 2 * PA.c) + ' ; stock boîte ' + av.sb + ' → ' + (av.sb - 2) + ', stock détail 2 → ' + (2 + 2 * PA.c) + ' » en ' + r.delai + ' ms (plafond 5 s)',
      r.bandeau && r.bandeau.startsWith(bandA) && r.bandeau.includes(lib(2, 2 * PA.c) + ' ; stock boîte ' + av.sb + ' → ' + (av.sb - 2) + ', stock détail 2 → ' + (2 + 2 * PA.c) + '.') && r.delai < 5000, r.bandeau);
    ok('1. Bilan : boîte −2, détail +' + 2 * PA.c + ', 2 déconditionnements, hmvtproduit 06 / 05, mouvements du jour, journal, une opération « suggestion »', ec.length === 0, ec.join(' ; '));
    l = await ligne(PA);
    ok('1. Liste recalculée : A n\'y est plus (stock ' + (2 + 2 * PA.c) + ' au-dessus du seuil ' + (2 * PA.c + 1) + ')', l === null, JSON.stringify(l));

    /* ---- 2. rapprochement : historique, liste des produits detailles, base ---- */
    await p.locator('.x-tab').filter({ visible: true, hasText: 'Historique des déconditionnements' }).first().click();
    await p.waitForTimeout(500);
    const idH = await p.evaluate(() => Ext.ComponentQuery.query('detailsmanager')[0].down('#histoRech').inputEl.dom.id);
    await p.click('#' + idH);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(PA.bcip, { delay: 10 });
    let rep = p.waitForResponse((x) => /details\/historique/.test(x.url()), { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('detailsmanager')[0].down('#btnHistoRechercher').getId()));
    await rep;
    await p.waitForTimeout(600);
    const histo = await p.evaluate((cip) => {
      const g = Ext.ComponentQuery.query('detailsmanager')[0].down('#grilleHistorique');
      return g.getStore().getRange().filter((x) => x.get('codeCh') === cip).map((x) => x.getData());
    }, PA.bcip);
    const h = histo[0] || {};
    ok('2. Historique : une ligne, 2 boîtes, contenance ' + PA.c + ', boîte ' + av.sb + ' → ' + (av.sb - 2) + ', détail ' + av.sd + ' → ' + (av.sd + 2 * PA.c) + ' = base',
      histo.length === 1 && h.qteDet === 2 && h.contenance === PA.c && h.stockAvant === av.sb && h.stockApres === av.sb - 2 && h.stockAvantDet === av.sd && h.stockApresDet === av.sd + 2 * PA.c
      && h.codeDet === PA.dcip && lu.sb === h.stockApres && lu.sd === h.stockApresDet, JSON.stringify(histo));
    await p.locator('.x-tab').filter({ visible: true, hasText: 'Liste des Produits détaillés' }).first().click();
    await p.waitForTimeout(500);
    const idL = await p.evaluate(() => Ext.ComponentQuery.query('detailsmanager')[0].down('#rech').inputEl.dom.id);
    await p.click('#' + idL);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(PA.bcip, { delay: 10 });
    rep = p.waitForResponse((x) => /details\/produits/.test(x.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(600);
    const listeP = await p.evaluate((cip) => Ext.ComponentQuery.query('detailsmanager')[0].down('#grilleProduits').getStore().getRange().filter((x) => x.get('cipPP') === cip).map((x) => x.getData()), PA.bcip);
    ok('2. Liste des produits détaillés : stock boîte ' + lu.sb + ', stock détail ' + lu.sd + ', contenance ' + PA.c + ' = base = bandeau',
      listeP.length === 1 && listeP[0].stockPP === lu.sb && listeP[0].stockPD === lu.sd && listeP[0].contenance === PA.c, JSON.stringify(listeP));
    await p.locator('.x-tab').filter({ visible: true, hasText: 'Suggestion détail' }).first().click();
    await p.waitForTimeout(500);

    /* ---- 3. B : boites insuffisantes ---- */
    av = D.releve(PB);
    await chercher(PB.dcip);
    l = await ligne(PB);
    const nB = Math.ceil((3 * PB.c + 1) / PB.c);
    ok('3. B : boîtes insuffisantes, ' + nB + ' nécessaires, 1 proposée, icône présente', l && l.etat === 'BOITES_INSUFFISANTES' && l.proposees === 1 && l.icone, JSON.stringify(l));
    r = await deconditionner();
    ec = D.ecarts(D.releve(PB), D.attendu(PB, av, 1, 'suggestion'));
    ok('3. B : 1 boîte → +' + PB.c + ' u, bilan exact', r.bandeau && r.bandeau.startsWith('✔') && r.bandeau.includes(lib(1, PB.c)) && ec.length === 0, r.bandeau + ' ' + ec.join(' ; '));
    l = await ligne(PB);
    ok('3. B : la ligne devient « aucune boîte disponible », sans icône', l && l.etat === 'AUCUNE_BOITE' && !l.icone && l.stockDetail === PB.c, JSON.stringify(l));

    /* ---- 4. S : stock modifie entre l'affichage et la confirmation ---- */
    av = D.releve(PS);
    await chercher(PS.dcip);
    l = await ligne(PS);
    r = await deconditionner(async () => { stock(PS.b, av.sb + 1); });
    ec = D.ecarts(D.releve(PS), Object.assign({}, av, { sb: av.sb + 1, nb: av.sb + 1 }));
    ok('4. S : stock de la boîte changé avant la confirmation : refus « Stock modifié depuis l\'affichage (boîte ' + av.sb + ' → ' + (av.sb + 1) + ' … »), rien d\'écrit',
      r.bandeau && r.bandeau.startsWith('⛔') && r.bandeau.includes('Stock modifié depuis l\'affichage (boîte ' + av.sb + ' → ' + (av.sb + 1)) && ec.length === 0, r.bandeau + ' ' + ec.join(' ; '));
    l = await ligne(PS);
    ok('4. S : liste recalculée avec le nouveau stock (' + (av.sb + 1) + ')', l && l.stockBoite === av.sb + 1 && l.icone, JSON.stringify(l));
    const av2 = D.releve(PS);
    r = await deconditionner();
    ec = D.ecarts(D.releve(PS), D.attendu(PS, av2, 1, 'suggestion'));
    ok('4. S : nouveau clic sur la ligne recalculée : 1 boîte déconditionnée, bilan exact', r.bandeau && r.bandeau.startsWith('✔') && ec.length === 0, r.bandeau + ' ' + ec.join(' ; '));

    /* ---- 5. C : aucune boite, anomalies ---- */
    await chercher(PC.dcip);
    l = await ligne(PC);
    ok('5. C : « aucune boîte disponible », sans icône', l && l.etat === 'AUCUNE_BOITE' && !l.icone, JSON.stringify(l));
    rep = p.waitForResponse((x) => /details\/suggestions\?/.test(x.url()), { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('suggestiondetail')[0].down('#sgFiltreAnomalies').getId()));
    await rep;
    await p.waitForTimeout(500);
    const icAno = await p.evaluate(() => { const o = Ext.ComponentQuery.query('suggestiondetail')[0]; return { lignes: o.store.getCount(), icones: o.down('#sgGrille').getView().getEl().dom.querySelectorAll('img.sg-deco').length }; });
    ok('5. Anomalies : aucune icône (' + icAno.lignes + ' ligne(s))', icAno.icones === 0, JSON.stringify(icAno));
    rep = p.waitForResponse((x) => /details\/suggestions\?/.test(x.url()), { timeout: 30000 });
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('suggestiondetail')[0].down('#sgFiltreSuggestions').getId()));
    await rep;
    await p.waitForTimeout(500);

    /* ---- 6. W : double clics ---- */
    av = D.releve(PW);
    await chercher(PW.dcip);
    await ligne(PW);
    const n0 = envois.length;
    await icone().dblclick();
    await p.waitForTimeout(150);
    const confW = await confirmation();
    ok('6. W : double clic sur l\'icône : confirmation affichée, aucun envoi', confW && envois.length === n0, JSON.stringify(confW));
    await p.waitForTimeout(500);
    rep = p.waitForResponse((x) => /suggestions\/deconditionner/.test(x.url()), { timeout: 15000 }).catch(() => null);
    await p.locator('.prestige-confirmer-icone').first().dblclick();
    await rep;
    await p.waitForTimeout(3000);
    ec = D.ecarts(D.releve(PW), D.attendu(PW, av, 1, 'suggestion'));
    ok('6. W : double clic sur la confirmation : une seule opération (' + (envois.length - n0) + ' envoi(s))', ec.length === 0 && envois.length - n0 >= 1, ec.join(' ; '));

    /* ---- 7. Q : envois simultanes ---- */
    av = D.releve(PQ);
    const cle = 'e2e-q-' + Date.now();
    const corps = { cle, detailId: PQ.d, boites: 1, stockBoiteVu: av.sb, stockDetailVu: av.sd };
    let rs = await poster([corps, corps]);
    let js = rs.map((x) => json(x.texte));
    ec = D.ecarts(D.releve(PQ), D.attendu(PQ, av, 1, 'suggestion'));
    ok('7. Q : même clé, deux envois simultanés : une seule opération, les deux réponses la rendent (dont une « rejoue »)',
      ec.length === 0 && js.every((j) => j && j.success === true) && js.filter((j) => j.rejoue === true).length === 1 && js[0].stockBoiteApres === js[1].stockBoiteApres,
      ec.join(' ; ') + ' / ' + rs.map((x) => x.statut + ' ' + x.texte.slice(0, 110)).join(' | '));
    /* la ligne repasse sous son seuil (detail remis a 0) pour les deux envois suivants */
    stock(PQ.d, 0);
    const av3 = D.releve(PQ);
    const c2 = { detailId: PQ.d, boites: 1, stockBoiteVu: av3.sb, stockDetailVu: av3.sd };
    rs = await poster([Object.assign({ cle: 'e2e-q1-' + Date.now() }, c2), Object.assign({ cle: 'e2e-q2-' + Date.now() }, c2)]);
    js = rs.map((x) => json(x.texte));
    ec = D.ecarts(D.releve(PQ), D.attendu(PQ, av3, 1, 'suggestion'));
    ok('7. Q : deux clés simultanées sur la même ligne : un succès, un refus « Stock modifié » (statuts ' + rs.map((x) => x.statut).join('/') + '), une seule opération',
      ec.length === 0 && rs.every((x) => x.statut === 200) && js.filter((j) => j && j.success === true).length === 1 && js.filter((j) => j && j.success === false && /Stock modifié/.test(j.msg)).length === 1,
      ec.join(' ; ') + ' / ' + rs.map((x) => x.statut + ' ' + x.texte.slice(0, 140)).join(' | '));

    /* ---- 8. ergonomie ---- */
    /* Q repasse sous son seuil : la premiere page a au moins une ligne a deconditionner (rangees en tete) */
    stock(PQ.d, 0);
    await chercher('');
    const ergo = await p.evaluate(() => {
      const o = Ext.ComponentQuery.query('suggestiondetail')[0], g = o.down('#sgGrille'), v = g.getView();
      const act = g.down('#sgAction').getEl().dom.getBoundingClientRect();
      const coupes = g.columns.filter((c) => !c.hidden).filter((c) => { const t = c.getEl().dom.querySelector('.x-column-header-inner'); return t && t.scrollWidth > t.clientWidth + 1; }).map((c) => c.dataIndex);
      const icones = Array.from(v.getEl().dom.querySelectorAll('img.sg-deco')).map((i) => i.getBoundingClientRect()).filter((x) => x.width > 0);
      return { coupes, action: act.right <= window.innerWidth && act.width >= 30, icones: icones.length, iconesDansEcran: icones.every((x) => x.right <= window.innerWidth),
        defileHorizontal: v.getEl().dom.scrollWidth > v.getEl().dom.clientWidth + 2 };
    });
    ok('8. 1280×600 : colonne d\'action visible, icônes dans l\'écran, en-têtes entiers, sans défilement horizontal', ergo.coupes.length === 0 && ergo.action && ergo.icones > 0 && ergo.iconesDansEcran && !ergo.defileHorizontal, JSON.stringify(ergo));
    ok('8. Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulement sans exception', false, err.stack);
  } finally {
    await D.fermer(sess.b); /* 07/12 (Codex) : une fermeture en echec n'empeche plus le nettoyage */
    ok('Nettoyage : fiches, stocks, mouvements du jour remis à l\'identique, traces du test retirées', sauve.remettre());
    A.bilan();
  }
})();
