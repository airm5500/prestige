/* GESTION DES DETAILS, LOT 5 (05/12/2026) : DECONDITIONNEMENT DEPUIS LA FICHE ARTICLE, DEFAUTS D1, D2, D4 (Q11).
 *
 * Par l'ecran, a 1280×600 : Fiche article > recherche du CIP de la boite > « ... » > « Déconditionner l'article » >
 * nombre de boites tape > « Enregistrer ». Concurrence et relance : deux envois par la page (meme session).
 * Option a (decision du 06/12) : la reponse, reussite ou refus, s'affiche DANS la fenetre (#decoMessage) ; aucune boite
 * de message ne s'ouvre apres « Enregistrer » (verifie a chaque envoi et en fin de parcours) ; apres une reussite, la
 * fenetre reste ouverte, « Enregistrer » desactive.
 *  1. cas normal, 3 boites : message « 3 boîte(s) → +N », bilan exact (stocks, 2 t_deconditionnement, 2 hmvtproduit
 *     05/06 sur l'emplacement 1, mouvements du jour, journal, une operation tracee « fiche ») ;
 *  2. D1 : 5 boites pour 2 en stock : refus en clair (« 2 disponible(s), 5 demandée(s) »), fenetre restee ouverte,
 *     rien d'ecrit ; avant : « Le produit a été détaillé » et rien de fait ;
 *  3. D2 : contenance de la boite a 0 : refus, rien d'ecrit ; avant : boites sorties, 0 unite en entree ;
 *  4. 0 boite puis -2 boites : refus, rien d'ecrit ; avant : traces a 0, puis boites rendues et unites retirees ;
 *  5. D4, double clic sur « Enregistrer » : une seule operation ;
 *  6. D4, deux envois simultanes sur une boite qui n'en permet qu'un : un succes, un refus avec sa cause (jamais 500
 *     ni reponse vide), stock jamais negatif ;
 *  7. D4, meme cle envoyee deux fois : une seule operation, la seconde reponse rend la premiere (rejoue) ; la meme cle
 *     presentee par un autre utilisateur (seconde session), puis par le meme pour un autre produit : refus en clair,
 *     aucun stock rendu, rien d'ecrit (defaut n° 3, Codex 06/12 : la cle seule rendait l'operation et ses stocks) ;
 *  8. D3 (option 2, 05/12) : ecran « Suivi mouvement article », ligne et detail du jour, pour la boite et le detail de
 *     N (3 boites) et de R (2 boites) : « Qté.Décon » = variation reelle du stock en base (detail : unites, boite :
 *     boites) et stock de debut + entrees - sorties = stock de fin ; avant : le detail affichait des boites ;
 *  9. cumuls du jour de t_mouvement (Codex 06/12, defaut n° 1, present depuis 2024) : S, le detail a deja sa ligne
 *     DECONDITIONNEMENT du jour et pas la boite (2 boites) ; T, l'inverse (4 boites). Apres l'operation, une seule
 *     ligne du jour par produit, cumul = avant + variation (detail : unites, boite : boites), une transaction de plus ;
 *     avant : la ligne existante etait mise a jour PUIS les deux lignes recreees (entree comptee deux fois) ;
 * 10. instantane du jour t_mouvement_snapshot (Codex 06/12, defaut n° 2, present depuis 2024) : deux operations de
 *     suite (1 puis 2 boites) ; U : instantanes du jour poses avant ; V : crees par la premiere operation. Apres chaque
 *     operation, stock du jour de l'instantane = stock courant en base, pour la boite et le detail ; avant : la boite
 *     AJOUTAIT les boites sorties a son stock du jour ;
 * 11. aucune erreur JavaScript ; nettoyage : tout remis a l'identique.
 * Lancement seul : node src/test/e2e/details/test-deconditionnement-fiche-0512.js
 */
const C = require('../prix-reference/commun');
const { ok, A } = C;
const D = require('./commun-deconditionnement');

const P = D.paires(11, 'DESC');
const [N, D1, D2, Z, W, K, R, S, T, U, V] = P;

(async () => {
  if (P.length < 11) {
    ok('Préparation : 11 paires boîte / détail', false, P.length);
    process.exit(1);
  }
  const sauve = new D.Sauvegarde(P);
  const stock = (id, v) => C.exec('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + v + ', int_NUMBER = ' + v + " WHERE lg_FAMILLE_ID = '" + id + "';");
  /* stocks des boites au-dessus de leur seuil de commande apres l'operation : aucune suggestion automatique */
  const qK = K.seuilMin + 12;
  try {
    stock(N.b, N.seuilMin + 30); stock(N.d, 7);
    stock(D1.b, 2); stock(D1.d, 0);
    stock(D2.b, 10); stock(D2.d, 0); C.exec("UPDATE t_famille SET int_NUMBERDETAIL = 0 WHERE lg_FAMILLE_ID = '" + D2.b + "';");
    stock(Z.b, 10); stock(Z.d, 0);
    stock(W.b, W.seuilMin + 30); stock(W.d, 4);
    stock(K.b, 2 * qK - 1); stock(K.d, 0);
    stock(R.b, R.seuilMin + 30); stock(R.d, 1);
    stock(S.b, S.seuilMin + 30); stock(S.d, 2);
    stock(T.b, T.seuilMin + 30); stock(T.d, 0);
    stock(U.b, U.seuilMin + 30); stock(U.d, 3);
    stock(V.b, V.seuilMin + 30); stock(V.d, 1);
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
  const rechercher = async (texte) => {
    await C.vues.cliquer(p, '#rechecher');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(texte, { delay: 20 });
    const rep = p.waitForResponse((r) => /produit-search\/fiche/.test(r.url()), { timeout: 30000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(1200);
  };
  const boitesOuvertes = [];
  /* Codex 06/12 : compteur pose sur Ext.window.MessageBox.show et window.alert ; une boite ouverte puis refermee
     entre deux regards, ou ouverte en differe, est comptee quand meme (le regard seul la manquait). Le masque
     d'attente de l'application (ShowWaitingProcess = Ext.MessageBox.wait, cfg.wait) n'est pas une boite de message. */
  const poserCompteur = () => p.evaluate(() => {
    if (window.e2eBoites) { return; }
    window.e2eBoites = [];
    const noter = (t) => window.e2eBoites.push(String(t || '?').replace(/<[^>]*>/g, '').slice(0, 120));
    const proto = Ext.window.MessageBox.prototype, show = proto.show;
    proto.show = function (cfg) { if (!(cfg && cfg.wait)) { noter(cfg && (cfg.msg || cfg.title)); } return show.apply(this, arguments); };
    if (Ext.Msg && Ext.Msg.hasOwnProperty('show')) { const s2 = Ext.Msg.show; Ext.Msg.show = function (cfg) { if (!(cfg && cfg.wait)) { noter(cfg && (cfg.msg || cfg.title)); } return s2.apply(this, arguments); }; }
    const alerte = window.alert;
    window.alert = function (t) { noter('alert: ' + t); return alerte.apply(this, arguments); };
  });
  const boitesComptees = () => p.evaluate(() => (window.e2eBoites || []).slice());
  const messageAffiche = () => p.evaluate(() => {
    const m = Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible())[0];
    return m ? m.msg.getEl().dom.textContent.trim() : null;
  });
  const fermerMessage = async () => {
    const b = p.locator('.x-message-box .x-btn').filter({ visible: true }).first();
    if (await b.count()) { await b.click(); await p.waitForTimeout(300); }
  };
  const fenetre = () => p.evaluate(() => { const w = window.winDeconditionOuverte; return !!(w && !w.isDestroyed && w.isVisible()); });
  const fermerFenetre = () => p.evaluate(() => { const w = window.winDeconditionOuverte; if (w && !w.isDestroyed) { w.close(); } });
  /* ouvre « Déconditionner l'article » sur la ligne de la boite (et non celle du detail, dont le CIP contient le sien) */
  const ouvrir = async (x) => {
    await rechercher(x.bcip);
    const marque = await p.evaluate((cip) => {
      const g = Ext.ComponentQuery.query('gridpanel').filter((y) => y.isVisible(true) && y.getStore().findExact && y.getStore().findExact('int_CIP', cip) >= 0)[0];
      if (!g) { return false; }
      const n = g.getView().getNode(g.getStore().findExact('int_CIP', cip));
      if (!n) { return false; }
      n.setAttribute('data-e2e', 'boite');
      return true;
    }, x.bcip);
    if (!marque) { throw new Error('ligne de la boîte ' + x.bcip + ' introuvable'); }
    const ligne = p.locator('[data-e2e=boite]').first();
    /* l'action est une icone ou une entree du menu « Autres actions », selon le reglage des icones */
    const icone = ligne.locator("img[data-qtip=\"Déconditionner l'article\"]");
    if (await icone.count()) {
      await icone.first().click({ timeout: 10000 });
    } else {
      await ligne.locator('img[data-qtip="Autres actions"]').first().click({ timeout: 10000 });
      await p.locator('.x-menu-item').filter({ visible: true, hasText: "Déconditionner l'article" }).first().click({ timeout: 10000 });
    }
    await p.waitForFunction(() => { const w = window.winDeconditionOuverte; return w && !w.isDestroyed && w.isVisible() && Ext.getCmp('int_NUMBER_AVAILABLE'); }, null, { timeout: 30000 });
    await p.waitForTimeout(600);
  };
  const taper = async (texte) => {
    const id = await p.evaluate(() => Ext.getCmp('int_NUMBER_AVAILABLE').inputEl.dom.id);
    await p.click('#' + id);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    await p.keyboard.type(texte, { delay: 30 });
  };
  /* clic (ou double clic) sur « Enregistrer » ; rend {reponses, message, delai} */
  const enregistrer = async (double) => {
    const id = await p.evaluate(() => window.winDeconditionOuverte.query('button').filter((b) => b.text === 'Enregistrer')[0].getId());
    const reponses = [];
    const ecoute = (r) => { if (/decondition\/deconditionner/.test(r.url())) { reponses.push(r); } };
    p.on('response', ecoute);
    await poserCompteur();
    const n0 = (await boitesComptees()).length;
    const t = Date.now();
    if (double) { await p.dblclick('#' + id); } else { await p.click('#' + id); }
    /* option a (06/12) : la reponse s'affiche dans la fenetre (#decoMessage), jamais dans une boite de message */
    await p.waitForFunction(() => { const m = Ext.getCmp('decoMessage'); return (m && m.isVisible() && m.getValue()) || Ext.ComponentQuery.query('messagebox').some((x) => x.isVisible()); },
      null, { timeout: 15000 }).catch(() => {});
    const delai = Date.now() - t;
    await p.waitForTimeout(1500);
    p.off('response', ecoute);
    const corps = [];
    for (const r of reponses) { corps.push({ statut: r.status(), texte: await r.text().catch(() => '') }); }
    const vues = (await boitesComptees()).slice(n0);
    const boite = (await messageAffiche()) || (vues.length ? vues.join(' | ') : null);
    if (boite) { boitesOuvertes.push(boite); }
    const message = await p.evaluate(() => { const m = Ext.getCmp('decoMessage'); return m && !m.isDestroyed && m.isVisible() ? String(m.getValue() || '').replace(/<[^>]*>/g, '') : null; });
    return { reponses: corps, message, boite, delai };
  };
  const poster = (corps) => p.evaluate(async (liste) => Promise.all(liste.map((c) => fetch('../api/v1/decondition/deconditionner', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).then(async (r) => ({ statut: r.status, texte: await r.text() })))), corps);
  const json = (t) => { try { return JSON.parse(t); } catch (e) { return null; } };

  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await C.ouvrirEcran(p, 'famillemanager');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });

    /* ---- 1. cas normal ---- */
    let av = D.releve(N);
    await ouvrir(N);
    await taper('3');
    let e = await enregistrer(false);
    let lu = D.releve(N), ec = D.ecarts(lu, D.attendu(N, av, 3, 'fiche'));
    ok('1. 3 boîtes (contenance ' + N.c + ') : message « 3 boîte(s) → +' + 3 * N.c + ' » dans la fenêtre en ' + e.delai + ' ms (plafond 5 s), aucune boîte de message, « Enregistrer » désactivé',
      e.message && e.message.includes('3 boîte(s) → +' + 3 * N.c) && !e.boite && (await fenetre()) && e.delai < 5000
      && await p.evaluate(() => window.winDeconditionOuverte.query('button').filter((b) => b.text === 'Enregistrer')[0].disabled), e.message + ' / boîte : ' + e.boite);
    ok('1. Bilan : boîte −3, détail +' + 3 * N.c + ', 2 déconditionnements, hmvtproduit 06 / 05, mouvements du jour, journal, opération « fiche »', ec.length === 0, ec.join(' ; '));
    await fermerMessage();
    await fermerFenetre();

    /* ---- 2. D1 : stock insuffisant ---- */
    av = D.releve(D1);
    await ouvrir(D1);
    await taper('5');
    e = await enregistrer(false);
    ec = D.ecarts(D.releve(D1), av);
    ok('2. D1 : 5 boîtes pour 2 en stock : refus « 2 disponible(s), 5 demandée(s) » dans la fenêtre, jamais « détaillé », aucune boîte de message', !e.boite && e.message && /insuffisant : 2 disponible\(s\), 5 demandée\(s\)/.test(e.message) && !/a été détaillé/.test(e.message), e.message);
    await fermerMessage();
    ok('2. D1 : fenêtre restée ouverte, bouton actif (on peut corriger), rien d\'écrit', (await fenetre()) && ec.length === 0
      && await p.evaluate(() => !window.winDeconditionOuverte.query('button').filter((b) => b.text === 'Enregistrer')[0].disabled), ec.join(' ; '));
    await fermerFenetre();

    /* ---- 3. D2 : contenance 0 ---- */
    av = D.releve(D2);
    await ouvrir(D2);
    await taper('2');
    e = await enregistrer(false);
    ec = D.ecarts(D.releve(D2), av);
    ok('3. D2 : contenance de la boîte à 0 : refus « Contenance de la boîte invalide (0) », rien d\'écrit (ni boîte sortie, ni trace), aucune boîte de message', !e.boite && e.message && /Contenance de la boîte invalide \(0\)/.test(e.message) && ec.length === 0, (e.message || '') + ' ' + ec.join(' ; '));
    await fermerMessage();
    await fermerFenetre();

    /* ---- 4. 0 boite, puis -2 ---- */
    av = D.releve(Z);
    await ouvrir(Z);
    await taper('0');
    e = await enregistrer(false);
    ec = D.ecarts(D.releve(Z), av);
    ok('4. 0 boîte : refus « Nombre de boîtes invalide (0) » dans la fenêtre, aucune trace, aucune boîte de message', !e.boite && e.message && /Nombre de boîtes invalide \(0\)/.test(e.message) && ec.length === 0, (e.message || '') + ' ' + ec.join(' ; '));
    await fermerMessage();
    if (!(await fenetre())) { await ouvrir(Z); }
    await taper('-2');
    e = await enregistrer(false);
    ec = D.ecarts(D.releve(Z), av);
    ok('4. −2 boîtes : refus dans la fenêtre, la boîte ne reprend rien et le détail ne perd rien, aucune boîte de message', !e.boite && e.message && /Nombre de boîtes invalide \(-2\)/.test(e.message) && ec.length === 0, (e.message || '') + ' ' + ec.join(' ; '));
    await fermerMessage();
    await fermerFenetre();

    /* ---- 5. D4 : double clic ---- */
    av = D.releve(W);
    await ouvrir(W);
    await taper('1');
    e = await enregistrer(true);
    ec = D.ecarts(D.releve(W), D.attendu(W, av, 1, 'fiche'));
    ok('5. D4 : double clic sur « Enregistrer » : une seule opération (' + e.reponses.length + ' envoi(s))', ec.length === 0, ec.join(' ; ') + ' / ' + JSON.stringify(e.reponses));
    await fermerMessage();
    await fermerFenetre();

    /* ---- 6. D4 : deux envois simultanes, un seul possible ---- */
    av = D.releve(K);
    let rs = await poster([{ produitId: K.d, quantity: qK, cle: 'e2e-k1-' + Date.now() }, { produitId: K.d, quantity: qK, cle: 'e2e-k2-' + Date.now() }]);
    let js = rs.map((r) => json(r.texte));
    const succes = js.filter((j) => j && j.success === true).length, refus = js.filter((j) => j && j.success === false && /insuffisant/.test(j.msg || '')).length;
    ec = D.ecarts(D.releve(K), D.attendu(K, av, qK, 'fiche'));
    ok('6. D4 : deux envois simultanés de ' + qK + ' boîtes pour ' + (2 * qK - 1) + ' : un succès, un refus « insuffisant » (statuts ' + rs.map((r) => r.statut).join('/') + ')',
      succes === 1 && refus === 1 && rs.every((r) => r.statut === 200), rs.map((r) => r.statut + ' ' + r.texte.slice(0, 120)).join(' | '));
    ok('6. Bilan : une seule opération, stock boîte ' + (qK - 1) + ', jamais négatif', ec.length === 0, ec.join(' ; '));

    /* ---- 7. D4 : meme cle, deux fois ---- */
    av = D.releve(R);
    const cle = 'e2e-r-' + Date.now();
    rs = await poster([{ produitId: R.d, quantity: 2, cle }]);
    const rs2 = await poster([{ produitId: R.d, quantity: 2, cle }]);
    js = [json(rs[0].texte), json(rs2[0].texte)];
    ec = D.ecarts(D.releve(R), D.attendu(R, av, 2, 'fiche'));
    ok('7. D4 : même clé envoyée deux fois : une seule opération, la seconde réponse rend la première (rejoue)', ec.length === 0 && js[0] && js[0].success === true && js[1] && js[1].success === true && js[1].rejoue === true
      && js[1].stockBoiteApres === js[0].stockBoiteApres && js[1].stockDetailApres === js[0].stockDetailApres, ec.join(' ; ') + ' / ' + rs[0].texte.slice(0, 100) + ' | ' + rs2[0].texte.slice(0, 100));

    /* ---- 7 bis. la cle d'un autre : ni rejouee, ni lue (defaut n° 3) ---- */
    const avR = D.releve(R), avW = D.releve(W);
    const autre = await A.connecter(require('../outils/poste').LOGIN_SUPPORT);
    let rAutre;
    try {
      rAutre = await autre.api('POST', '../api/v1/decondition/deconditionner', { produitId: R.d, quantity: 2, cle });
    } finally {
      await autre.b.close();
    }
    const rProduit = json((await poster([{ produitId: W.d, quantity: 1, cle }]))[0].texte);
    const fuite = (r) => r && ['stockBoiteAvant', 'stockBoiteApres', 'stockDetailAvant', 'stockDetailApres', 'boiteId'].some((k) => k in r);
    ok('7. Défaut n° 3 : la même clé présentée par un autre utilisateur : refus « déjà servi », aucun stock rendu, rien d\'écrit',
      rAutre && rAutre.success === false && /déjà servi/.test(rAutre.msg || '') && !fuite(rAutre) && D.ecarts(D.releve(R), avR).length === 0, JSON.stringify(rAutre).slice(0, 300));
    ok('7. Défaut n° 3 : la même clé pour un autre produit (même utilisateur) : refus « déjà servi », rien d\'écrit',
      rProduit && rProduit.success === false && /déjà servi/.test(rProduit.msg || '') && !fuite(rProduit) && D.ecarts(D.releve(W), avW).length === 0, JSON.stringify(rProduit).slice(0, 300));

    /* ---- 8. D3 : rapprochement avec « Suivi mouvement article » (ecran = base = variation du stock) ---- */
    await C.ouvrirEcran(p, 'monitoringproduct');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('monitoringproduct gridpanel')[0]; return g && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    const ENTREES = ['qtyEntree', 'qtyAjust', 'qtyDeconEntrant', 'qtyAnnulation', 'qtyRetourDepot'];
    const SORTIES = ['qtyVente', 'qtyRetour', 'qtyPerime', 'qtyAjustSortie', 'qtyDecondSortant'];
    for (const [x, k] of [[N, 3], [R, 2]]) {
      for (const [role, id, cipP, type, champ, attenduU] of [['détail', x.d, x.dcip, '05', 'qtyDeconEntrant', k * x.c], ['boîte', x.b, x.bcip, '06', 'qtyDecondSortant', k]]) {
        /* base : variation reelle du stock portee par les mouvements de deconditionnement du jour */
        const base = C.q("SELECT CONCAT_WS('|', IFNULL(SUM(ABS(qteFinale - qteDebut)), 0), IFNULL(SUM(qteMvt), 0)) FROM hmvtproduit WHERE lg_FAMILLE_ID = '" + id
          + "' AND mvtdate = CURDATE() AND typeMvt = '" + type + "' AND lg_EMPLACEMENT_ID = '1'").split('|').map(Number);
        const avantTest = Number(C.q("SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID = '" + id + "' AND mvtdate = CURDATE() AND createdAt < '" + D.DEBUT + "'"));
        await C.vues.saisir(p, 'monitoringproduct #query', cipP);
        await C.vues.cliquer(p, 'monitoringproduct #rechercher');
        await p.waitForTimeout(800);
        await p.waitForFunction(() => !Ext.ComponentQuery.query('monitoringproduct gridpanel')[0].getStore().isLoading(), null, { timeout: 30000 });
        const ligne = await p.evaluate((pid) => { const st = Ext.ComponentQuery.query('monitoringproduct gridpanel')[0].getStore();
          const r = st.findRecord('produitId', pid, 0, false, true, true); return r ? { rang: st.indexOf(r), entree: r.get('qtyDeconEntrant'), sortie: r.get('qtyDecondSortant') } : null; }, id);
        const lu = ligne ? (champ === 'qtyDeconEntrant' ? ligne.entree : ligne.sortie) : null;
        ok('8. D3 : Suivi, ligne ' + role + ' ' + cipP + ' : « Qté.Décon » = ' + attenduU + ' (variation du stock en base ' + base[0] + ', mouvements ' + base[1] + ')',
          lu === base[0] && base[0] === base[1] && (avantTest > 0 || base[0] === attenduU), JSON.stringify(ligne) + ' base ' + base.join('/') + ' avant test ' + avantTest);
        if (!ligne) { continue; }
        const vue = await p.evaluate(() => Ext.ComponentQuery.query('monitoringproduct gridpanel')[0].getView().getId());
        await p.locator('#' + vue + ' .x-grid-row').nth(ligne.rang).locator('img[data-qtip="Voir détail"]').click();
        const jour = await p.waitForFunction((champs) => {
          for (const w of Ext.ComponentQuery.query('window{isVisible()}')) {
            for (const g of w.query('gridpanel')) {
              const st = g.getStore();
              if (st && !st.isLoading() && st.getCount() && ('dateOp' in st.getAt(0).data)) {
                const d = new Date(), z = (n) => String(n).padStart(2, '0'), auj = z(d.getDate()) + '/' + z(d.getMonth() + 1) + '/' + d.getFullYear();
                const r = st.findRecord('dateOp', auj, 0, false, true, true);
                if (!r) { return { absent: auj }; }
                const o = { init: r.get('stockInit'), fin: r.get('stockFinal'), inv: r.get('qtyInv') || 0, fenetre: w.getId() };
                champs.forEach((c) => { o[c] = r.get(c) || 0; });
                return o;
              }
            }
          }
          return false;
        }, ENTREES.concat(SORTIES), { timeout: 30000, polling: 500 }).then((h) => h.jsonValue()).catch(() => null);
        const somme = (cs) => cs.reduce((a, c) => a + (jour ? jour[c] : 0), 0);
        const stockBase = Number(C.q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'"));
        ok('8. D3 : Suivi, détail du jour ' + role + ' ' + cipP + ' : « Qté.Décon » = base, début + entrées − sorties = fin = stock en base',
          jour && jour[champ] === base[0] && (jour.inv !== 0 || avantTest > 0 || jour.init + somme(ENTREES) - somme(SORTIES) === jour.fin) && jour.fin === stockBase,
          JSON.stringify(jour) + ' base ' + base.join('/') + ' stock ' + stockBase);
        if (jour && jour.fenetre) { await p.click('#' + jour.fenetre + ' .x-tool-close').catch(() => {}); await p.waitForTimeout(300); }
      }
    }

    /* ---- 9. cumuls du jour de t_mouvement, etat asymetrique (une ligne existe pour un seul des deux produits) ---- */
    const lignesJour = (id) => C.q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', str_TYPE_ACTION, int_NUMBER, int_NUMBERTRANSACTION) ORDER BY dt_CREATED), '') FROM t_mouvement"
      + " WHERE lg_FAMILLE_ID = '" + id + "' AND dt_DAY = CURDATE() AND str_ACTION = 'DECONDITIONNEMENT' AND lg_EMPLACEMENT_ID = '1'");
    const poser = (id, sens, n, tr) => C.exec("INSERT INTO t_mouvement (lg_MOUVEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, P_KEY, str_TYPE_ACTION, str_ACTION, dt_DAY, dt_CREATED, dt_UPDATED,"
      + " str_STATUT, int_NUMBER, int_NUMBERTRANSACTION, lg_EMPLACEMENT_ID) SELECT CONCAT('E2E-MVT-', REPLACE(UUID(), '-', '')), '" + id + "', lg_USER_ID, '', '" + sens + "', 'DECONDITIONNEMENT',"
      + " CURDATE(), NOW(), NOW(), 'enable', " + n + ', ' + tr + ", '1' FROM t_user WHERE str_LOGIN = 'e2e';");
    await C.ouvrirEcran(p, 'famillemanager');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
    for (const [x, k, cote] of [[S, 2, 'détail'], [T, 4, 'boîte']]) {
      const vide = [x.d, x.b].every((id) => lignesJour(id) === '');
      ok('9. Préparation ' + x.bcip + ' : aucune ligne DECONDITIONNEMENT du jour, puis une seule posée côté ' + cote, vide);
      if (!vide) { continue; }
      if (cote === 'détail') { poser(x.d, 'ADD', 5, 3); } else { poser(x.b, 'REMOVE', 3, 2); }
      const avD = lignesJour(x.d), avB = lignesJour(x.b);
      await ouvrir(x);
      await taper(String(k));
      const e9 = await enregistrer(false);
      await fermerMessage();
      await fermerFenetre();
      const u = k * x.c, apD = lignesJour(x.d), apB = lignesJour(x.b);
      const attD = cote === 'détail' ? 'ADD/' + (5 + u) + '/4' : 'ADD/' + u + '/1';
      const attB = cote === 'boîte' ? 'REMOVE/' + (3 + k) + '/3' : 'REMOVE/' + k + '/1';
      ok('9. ' + k + ' boîtes de ' + x.c + ', ligne du jour existante côté ' + cote + ' : une ligne par produit, détail ' + attD + ', boîte ' + attB + ' (type/cumul/transactions)',
        e9.message && e9.message.includes(k + ' boîte(s)') && apD === attD && apB === attB,
        'avant détail [' + avD + '] boîte [' + avB + '] / après détail [' + apD + '] boîte [' + apB + '] / ' + e9.message);
      const st = C.q("SELECT CONCAT_WS('/', (SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + x.b + "'), (SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + x.d + "'))");
      ok('9. Rapprochement ' + x.bcip + ' : variation des cumuls du jour = variation des stocks (boîte −' + k + ', détail +' + u + ')',
        st === (x.seuilMin + 30 - k) + '/' + ((cote === 'détail' ? 2 : 0) + u), st);
    }

    /* ---- 10. instantane du jour : stock du jour = stock courant apres chaque operation ---- */
    const instant = (id) => C.q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', int_STOCK_JOUR, int_NUMBERTRANSACTION) ORDER BY dt_CREATED), '') FROM t_mouvement_snapshot"
      + " WHERE lg_FAMILLE_ID = '" + id + "' AND dt_DAY = CURDATE() AND str_STATUT = 'enable' AND lg_EMPLACEMENT_ID = '1'");
    const stockDe = (id) => Number(C.q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "'"));
    for (const [x, pose] of [[U, true], [V, false]]) {
      const vide = [x.d, x.b].every((id) => instant(id) === '');
      ok('10. Préparation ' + x.bcip + ' : aucun instantané du jour' + (pose ? ', puis un posé pour la boîte et le détail au stock courant' : ''), vide);
      if (!vide) { continue; }
      if (pose) {
        for (const id of [x.b, x.d]) {
          C.exec("INSERT INTO t_mouvement_snapshot (lg_MOUVEMENT_SNAPSHOT_ID, lg_FAMILLE_ID, dt_DAY, dt_CREATED, dt_UPDATED, str_STATUT, int_STOCK_JOUR, int_STOCK_DEBUT, int_NUMBERTRANSACTION, lg_EMPLACEMENT_ID)"
            + " VALUES (CONCAT('E2E-SNP-', REPLACE(UUID(), '-', '')), '" + id + "', CURDATE(), NOW(), NOW(), 'enable', " + stockDe(id) + ', ' + stockDe(id) + ", 2, '1');");
        }
      }
      let tr = pose ? 2 : 0;
      for (const k of [1, 2]) {
        await ouvrir(x);
        await taper(String(k));
        const e10 = await enregistrer(false);
        await fermerMessage();
        await fermerFenetre();
        tr = tr === 0 ? 1 : tr + 1;
        const attB = stockDe(x.b) + '/' + tr, attD = stockDe(x.d) + '/' + tr, luB = instant(x.b), luD = instant(x.d);
        ok('10. ' + x.bcip + (pose ? ' (instantané posé avant)' : " (instantané créé par l'opération)") + ', après ' + k + ' boîte(s) : stock du jour = stock courant, boîte ' + attB + ', détail ' + attD + ' (stock/transactions)',
          e10.message && e10.message.includes(k + ' boîte(s)') && luB === attB && luD === attD, 'boîte [' + luB + '] détail [' + luD + '] / ' + e10.message);
      }
    }

    ok('11. Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
    await p.waitForTimeout(2500);
    const toutes = await boitesComptees();
    ok('11. Aucune boîte de message ouverte après « Enregistrer », sur tout le parcours, même refermée aussitôt ou ouverte en différé (option a, 06/12 ; compteur sur Ext.window.MessageBox.show et window.alert)',
      boitesOuvertes.length === 0 && toutes.length === 0, boitesOuvertes.concat(toutes).join(' | '));
  } catch (err) {
    ok('Déroulement sans exception', false, err.stack);
  } finally {
    await D.fermer(sess.b); /* 07/12 (Codex) : une fermeture en echec n'empeche plus le nettoyage */
    ok('Nettoyage : fiches, stocks, mouvements du jour remis à l\'identique, traces du test retirées', sauve.remettre());
    A.bilan();
  }
})();
