/* ENDURANCE DE L'ECRAN DE VENTE : 500 VENTES DANS LE MEME ONGLET (13/12).
 *
 * Constat de l'utilisateur (sanwi, 12/12) : apres la premiere correction (montant recu), tout est fluide le matin, puis la
 * lenteur revient au fil de la journee. Signature d'une accumulation dans le navigateur (composants ExtJS, magasins,
 * ecouteurs, minuteurs, noeuds du document ou memoire gardes a chaque vente), pas d'un defaut ponctuel.
 *
 * Parcours de la caissiere, au clavier, sans jamais recharger ni rouvrir l'ecran : CIP tape, Entree, quantite, Entree,
 * ligne suivante ; Entree sur « Produit » vide (net a payer), montant recu tape, Entree ; « Imprimer le ticket ? » Non ;
 * la vente suivante commence dans le meme ecran. Ventes variees : 1 a 4 lignes, quantites 1 a 3, articles tournants ;
 * une vente sur SUPPR (7 par defaut) retire sa derniere ligne (touche Suppr de la grille) avant d'encaisser.
 *
 * Toutes les PAS ventes (50 par defaut), releve :
 *  - composants ExtJS vivants (Ext.ComponentManager), magasins (Ext.data.StoreManager), elements en cache (Ext.cache) ;
 *  - noeuds du document et ecouteurs JavaScript (Chromium : Memory.getDOMCounters) ;
 *  - memoire JavaScript utilisee apres un ramasse-miettes force (HeapProfiler.collectGarbage, Runtime.getHeapUsage) ;
 *  - minuteurs actifs (setInterval non arretes, setTimeout en attente) ;
 *  - delai de frappe dans « Produit » (touche -> image dessinee), 7 lettres tapees ;
 *  - duree d'une vente (premiere touche -> reponse de la cloture).
 * Pente = droite des moindres carres sur les releves faits apres la periode de chauffe (premier releve exclu), ramenee a
 * 100 ventes. Elle doit rester sous les plafonds (PENTE_* ci-dessous) : une accumulation fait monter la courbe.
 * Delai de frappe et duree : bloquants seulement en mesure de temps (MESURE=1 : verrou global) ; sinon constat.
 *
 * Jeu d'essai : produits ZZAUDIT a stock force puis rendu, ventes du compte d'essai retirees par A.nettoyer().
 * Courbe ecrite dans ENDURANCE_SORTIE (JSON) si demande.
 *
 * Lancement seul :
 *   BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 [VENTES=500] [PAS=50] [MESURE=1] node gels-vente/test-endurance-vente-1312.js
 */
const fs = require('fs');
const G = require('./commun-gels');
const MESURE = process.env.MESURE === '1';
G.verrouiller('endurance de la vente', MESURE);
const { A, L } = G;
const { ok, q } = A;

const VENTES = Number(process.env.VENTES || 500);
const PAS = Number(process.env.PAS || 50);
const SUPPR = Number(process.env.SUPPR || 7);
const NB_PRODUITS = Number(process.env.NB_PRODUITS || 12);
const RYTHME = Number(process.env.RYTHME || 60);
const RALENTI = Number(process.env.RALENTI || 1);
const EFFET = process.env.EFFET || 'mieux';
/* plafonds de pente, pour 100 ventes (une vente laisse au plus une trace passagere, jamais une trace qui s'ajoute) */
const PENTE = {
  composants: Number(process.env.PENTE_COMPOSANTS || 5),
  magasins: Number(process.env.PENTE_MAGASINS || 1),
  cache: Number(process.env.PENTE_CACHE || 50),
  noeuds: Number(process.env.PENTE_NOEUDS || 300),
  ecouteurs: Number(process.env.PENTE_ECOUTEURS || 60),
  memoireKo: Number(process.env.PENTE_MEMOIRE_KO || 1500),
  intervalles: Number(process.env.PENTE_INTERVALLES || 0.5),
  attentes: Number(process.env.PENTE_ATTENTES || 2),
};
const PENTE_FRAPPE = Number(process.env.PENTE_FRAPPE || 5); // ms de 9e decile pour 100 ventes
const PENTE_DUREE = Number(process.env.PENTE_DUREE || 300); // ms de duree de vente pour 100 ventes

const quantile = (t, x) => { if (!t.length) { return 0; } const s = [...t].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(x * s.length))]; };
/* pente des moindres carres de y selon x, pour 100 unites de x */
function pente(pts) {
  if (pts.length < 2) { return 0; }
  const n = pts.length, mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  const num = pts.reduce((s, p) => s + (p[0] - mx) * (p[1] - my), 0), den = pts.reduce((s, p) => s + (p[0] - mx) ** 2, 0);
  return den ? Math.round(100 * num / den * 100) / 100 : 0;
}

/* minuteurs comptes des le premier chargement : intervalles actifs, attentes posees et pas encore declenchees */
const COMPTER_MINUTEURS = () => {
  const actifs = new Set(), attentes = new Set();
  const si = window.setInterval, ci = window.clearInterval, st = window.setTimeout, ct = window.clearTimeout;
  window.setInterval = function () { const id = si.apply(this, arguments); actifs.add(id); return id; };
  window.clearInterval = function (id) { actifs.delete(id); return ci.apply(this, arguments); };
  window.setTimeout = function (f) {
    const args = Array.prototype.slice.call(arguments);
    if (typeof f === 'function') { args[0] = function () { attentes.delete(id); return f.apply(this, arguments); }; }
    const id = st.apply(this, args); attentes.add(id); return id;
  };
  window.clearTimeout = function (id) { attentes.delete(id); return ct.apply(this, arguments); };
  window.__minuteurs = () => ({ intervalles: actifs.size, attentes: attentes.size });
};

const poserMesure = (p) => p.evaluate(() => {
  if (window.__frappe) { return; }
  const f = window.__frappe = { delais: [], derniere: null };
  document.addEventListener('keydown', (e) => { if (e.key.length === 1) { f.derniere = e.timeStamp; } }, true);
  document.addEventListener('input', () => {
    const t = f.derniere;
    if (t === null) { return; }
    f.derniere = null;
    requestAnimationFrame((img) => { f.delais.push(Math.round(Math.max(img, performance.now()) - t)); });
  }, true);
});
const lireDelais = (p) => p.evaluate(() => { const f = window.__frappe; const d = f.delais.splice(0); f.derniere = null; return d; });
const champProduit = (p) => p.evaluate((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x ? x.getRawValue() : null; }, L.CHAMP_PRODUIT);
const curseurProduit = (p, ms) => p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0];
  return x && x.inputEl && document.activeElement === x.inputEl.dom; }, L.CHAMP_PRODUIT, { timeout: ms || 15000, polling: 30 });
const nbLignes = (p) => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getCount() : -1; }, L.GRILLE);

(async () => {
  let sess = null;
  const courbe = [];
  try {
    ok('Precondition : caisse ouverte pour le compte d\'essai (le test n\'en ouvre pas)',
      q("SELECT COUNT(*) FROM t_resume_caisse r JOIN t_user u ON u.lg_USER_ID = r.lg_USER_ID WHERE u.str_LOGIN = '"
        + G.ENV_E2E.LOGIN + "' AND r.str_STATUT = 'is_Using'") !== '0');
    const [cipNom, nom] = q("SELECT CONCAT(f.int_CIP, '|', LEFT(REGEXP_REPLACE(f.str_NAME, '[^A-Za-z]', ''), 7)) FROM t_famille f"
      + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
      + " WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 5 AND f.int_CIP REGEXP '^[0-9]{7}$'"
      + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND COALESCE(f.is_scheduled, 0) = 0"
      + " AND LENGTH(REGEXP_REPLACE(f.str_NAME, '[^A-Za-z]', '')) >= 7 ORDER BY f.int_CIP LIMIT 1 OFFSET 20").split('|');
    ok('Precondition : debut de nom pour la mesure de frappe', !!cipNom && nom.length >= 5, nom);
    A.parametre('VENTE_EFFET_CHARGEMENT', EFFET);
    /* stock large : chaque article sert environ VENTES * 2.5 * 2 / NB_PRODUITS fois */
    const stockPose = Math.max(500, Math.ceil(VENTES * 12 / NB_PRODUITS)); // repartition inegale des articles : marge large
    const produits = Array.from({ length: NB_PRODUITS }, (_, i) => A.produit(130 + i, stockPose, " AND f.int_PRICE BETWEEN 1000 AND 6000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
      + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
      + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1'
      + " AND COALESCE(f.is_scheduled, 0) = 0")).map((x) => ({ x, cip: L.cip(x) }));
    ok('Precondition : ' + NB_PRODUITS + ' produits distincts a CIP unique, stock ' + stockPose,
      new Set(produits.map((y) => y.cip)).size === NB_PRODUITS && produits.every((y) => /^\d{7}$/.test(y.cip)));

    sess = await G.connecter({ width: 1500, height: 900 }, 'chromium', (p) => p.addInitScript(COMPTER_MINUTEURS));
    const { p, erreurs } = sess;
    const cdp = await p.context().newCDPSession(p);
    if (RALENTI > 1) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: RALENTI }); }
    await cdp.send('HeapProfiler.enable');

    const releverCompteurs = async () => {
      await cdp.send('HeapProfiler.collectGarbage');
      await p.waitForTimeout(300);
      await cdp.send('HeapProfiler.collectGarbage');
      const dom = await cdp.send('Memory.getDOMCounters');
      const tas = await cdp.send('Runtime.getHeapUsage');
      const ext = await p.evaluate(() => ({
        composants: Ext.ComponentManager.all.getCount(),
        magasins: Ext.data.StoreManager.getCount(),
        cache: Object.keys(Ext.cache || {}).length,
        fenetres: Ext.ComponentQuery.query('window').length,
        ...(window.__minuteurs ? window.__minuteurs() : { intervalles: -1, attentes: -1 }),
      }));
      return { ...ext, noeuds: dom.nodes, ecouteurs: dom.jsEventListeners, documents: dom.documents, memoireKo: Math.round(tas.usedSize / 1024) };
    };
    /* 7 lettres tapees dans « Produit » (liste de recherche ouverte), puis Echap et champ vide */
    const mesurerFrappe = async () => {
      await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
      await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
      await p.waitForTimeout(600); await lireDelais(p);
      await p.keyboard.type(nom, { delay: 110 });
      await p.waitForTimeout(1500);
      const d = await lireDelais(p);
      await p.keyboard.press('Escape'); await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
      await p.waitForTimeout(800);
      return d;
    };

    await L.nouvelleVente(p);
    await poserMesure(p);
    const rel0 = await releverCompteurs();
    const frappe0 = await mesurerFrappe();
    courbe.push({ vente: 0, ...rel0, frappeD9: quantile(frappe0, 0.9), frappeMed: quantile(frappe0, 0.5), duree: null });
    console.log('   depart ' + JSON.stringify(courbe[0]));

    let lignesTotal = 0, ventesFaites = 0, suppressions = 0; const idsEcran = [];
    const durees = [];
    const anomalies = [], netSansEffet = [];
    for (let v = 1; v <= VENTES; v++) {
      const nLignes = 1 + ((v * 7) % 4);
      await curseurProduit(p, 20000);
      const t0 = Date.now();
      for (let i = 0; i < nLignes; i++) {
        const pr = produits[(v * 3 + i * 5) % NB_PRODUITS];
        if (await champProduit(p)) { await p.keyboard.press('Control+A'); }
        await p.keyboard.type(pr.cip, { delay: RYTHME });
        await p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x && x.isExpanded && x.getStore().getCount() === 1
          && !x.getStore().isLoading(); }, L.CHAMP_PRODUIT, { timeout: 20000, polling: 30 }).catch(async (e) => {
          throw new Error('vente ' + v + ', ligne ' + (i + 1) + ', liste du produit ' + pr.cip + ' : ' + JSON.stringify(await p.evaluate((c) => { const x = Ext.ComponentQuery.query(c)[0];
            return { brut: x.getRawValue(), ouverte: x.isExpanded, n: x.getStore().getCount(), actif: document.activeElement && document.activeElement.id }; }, L.CHAMP_PRODUIT))
            + ' ; stock ' + q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + pr.x.id + "' AND lg_EMPLACEMENT_ID = '1'") + ' ; ' + e.message.split('\n')[0]);
        });
        await p.waitForTimeout(120);
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => { const a = document.activeElement; const c = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0];
          return c && c.inputEl && a === c.inputEl.dom; }, null, { timeout: 15000, polling: 20 });
        await p.waitForTimeout(150);
        await p.keyboard.press('Control+A');
        await p.keyboard.type(String(1 + ((v + i) % 3)), { delay: RYTHME });
        await p.waitForTimeout(150);
        await p.keyboard.press('Enter');
        await p.waitForTimeout(250);
      }
      /* toutes les lignes arrivees avant le net */
      await p.waitForFunction(([g, n]) => { const x = Ext.ComponentQuery.query(g)[0]; const c = testextjs.app.getController('VenteCtr');
        return x && x.getStore().getCount() === n && !c.ajoutEnCours && !c.creationVenteEnCours; }, [L.GRILLE, nLignes], { timeout: 30000, polling: 50 })
        .catch(async () => { anomalies.push({ vente: v, quoi: 'lignes', attendu: nLignes, vu: await nbLignes(p) }); });
      L.noterVente(await L.venteCourante(p));
      let lignesVente = await nbLignes(p), retireIci = false;
      if (SUPPR > 0 && v % SUPPR === 0 && lignesVente > 1) {
        /* retrait de la derniere ligne : clic de souris sur l'icone de suppression de la ligne (comme test-vente-modif-ligne-0212) */
        const avant = lignesVente;
        const rep = p.waitForResponse((x) => /remove\/vno\/item\//.test(x.url()), { timeout: 20000 }).catch(() => null);
        const idSuppr = await p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; const st = x.getStore(); const r = st.getAt(st.getCount() - 1);
          const col = x.columns.filter((k) => k.xtype === 'actioncolumn')[0];
          if (!r || !col) { return null; } const cell = x.getView().getCell(r, col); const el = cell.down('img', true) || cell.dom;
          el.id = el.id || ('e2e-suppr-' + Math.random().toString(36).slice(2)); return el.id; }, L.GRILLE);
        if (idSuppr) { await p.click('#' + idSuppr, { timeout: 5000 }); }
        await rep;
        await p.waitForTimeout(600);
        lignesVente = await nbLignes(p);
        if (lignesVente === avant - 1) { suppressions++; retireIci = true; } else { anomalies.push({ vente: v, quoi: 'suppression', avant, apres: lignesVente }); }
        await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
      }
      /* Entree sur « Produit » vide : net a payer, curseur dans le montant recu */
      await curseurProduit(p, 15000).catch(async () => { await p.click(await G.selecteur(p, L.CHAMP_PRODUIT)); });
      await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
      /* le net peut etre deja a jour (recalcule a chaque ajout au comptant) : on attend le curseur dans le montant recu,
         et une seconde Entree est donnee une fois si la premiere est tombee pendant une mise a jour (constat note) */
      const dansMontant = () => p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr').getMontantRecu();
        return c && c.inputEl && document.activeElement === c.inputEl.dom; }, null, { timeout: 10000, polling: 30 }).then(() => true, () => false);
      await p.keyboard.press('Enter');
      if (!await dansMontant()) {
        /* constat (13/12) : apres le retrait d'une ligne, la premiere Entree sur « Produit » vide reste sans effet ; note a part */
        netSansEffet.push({ vente: v, apresRetrait: retireIci, actif: await G.actif(p), lignes: await nbLignes(p) });
        await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
        await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
        await p.keyboard.press('Enter');
        if (!await dansMontant()) { throw new Error('vente ' + v + ' : curseur jamais dans le montant recu (' + await G.actif(p) + ')'); }
      }
      await p.waitForTimeout(300);
      const aPayer = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); const d = c.getNetAmountToPay ? c.getNetAmountToPay() : null;
        return d ? Number(d.net !== undefined ? d.net : d.montantNet) : null; });
      const montant = aPayer && aPayer > 0 ? aPayer : 0;
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(montant), { delay: RYTHME });
      await p.waitForTimeout(250);
      const clot = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 60000 });
      await p.keyboard.press('Enter');
      const rc = await clot;
      durees.push(Date.now() - t0);
      /* identifiant de la vente encaissee, pour le rapprochement ecran = base vente par vente (retour de Codex du 13/12) */
      try { const id = JSON.parse(rc.request().postData() || '{}').venteId; if (id) { idsEcran.push(String(id)); } } catch (x) { /* */ }
      if (rc.status() !== 200) { anomalies.push({ vente: v, quoi: 'cloture http', http: rc.status() }); }
      /* « Imprimer le ticket ? » : Non (touche Echap ou bouton Non), la vente suivante commence dans le meme ecran */
      for (let i = 0; i < 20; i++) {
        const m = await G.vues.texteMessage(p).catch(() => '');
        if (m && /imprimer le ticket/i.test(m)) { await G.vues.repondre(p, 'no'); break; }
        if (m) { anomalies.push({ vente: v, quoi: 'message', m: m.slice(0, 120) }); await G.vues.repondre(p, 'ok').catch(() => G.vues.repondre(p, 'no')).catch(() => {}); break; }
        await p.waitForTimeout(150);
      }
      await p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getCount() === 0; }, L.GRILLE, { timeout: 15000 })
        .catch(() => anomalies.push({ vente: v, quoi: 'grille non videe' }));
      ventesFaites++; lignesTotal += lignesVente;
      if (v % PAS === 0 || v === VENTES) {
        const rel = await releverCompteurs();
        const fr = await mesurerFrappe();
        const dur = durees.splice(0);
        const point = { vente: v, ...rel, frappeD9: quantile(fr, 0.9), frappeMed: quantile(fr, 0.5), duree: quantile(dur, 0.5) };
        courbe.push(point);
        console.log('   ' + JSON.stringify(point));
        if (process.env.ENDURANCE_SORTIE) { fs.writeFileSync(process.env.ENDURANCE_SORTIE, JSON.stringify({ courbe, anomalies }, null, 1)); }
      }
    }
    const nVentesBase = Number(q("SELECT COUNT(*) FROM t_preenregistrement p JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID WHERE u.str_LOGIN = '" + G.ENV_E2E.LOGIN
      + "' AND p.dt_CREATED >= '" + A.DEBUT + "' AND p.str_STATUT = 'is_Closed' AND COALESCE(p.b_IS_CANCEL, 0) = 0"));
    ok('Ventes encaissees au clavier : ' + VENTES + ' ecran = base', ventesFaites === VENTES && nVentesBase === VENTES, 'ecran ' + ventesFaites + ', base ' + nVentesBase);
    /* vente par vente : chaque vente encaissee a l'ecran est close en base, une seule fois, et aucune autre */
    const uniques = [...new Set(idsEcran)];
    const closes = uniques.length ? Number(q("SELECT COUNT(*) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND COALESCE(b_IS_CANCEL, 0) = 0 AND lg_PREENREGISTREMENT_ID IN ('"
      + uniques.map((x) => x.replace(/'/g, '')).join("','") + "')")) : 0;
    ok('Rapprochement vente par vente : identifiants encaisses a l\'ecran = ventes closes en base', uniques.length === VENTES && idsEcran.length === VENTES
      && closes === VENTES && nVentesBase === closes, 'ids ' + idsEcran.length + ' (uniques ' + uniques.length + '), closes ' + closes);
    ok('Aucune anomalie de parcours (lignes, cloture, message inattendu, grille)', anomalies.length === 0, JSON.stringify(anomalies.slice(0, 5)));
    if (SUPPR > 0) { ok('Lignes retirees en cours de vente', suppressions > 0, suppressions); }
    console.log('   constat : Entree vers le net sans effet ' + netSansEffet.length + ' fois (' + netSansEffet.filter((x) => x.apresRetrait).length
      + ' apres un retrait de ligne) ' + JSON.stringify(netSansEffet.slice(0, 5)));

    /* pentes apres la chauffe : releve de depart (0 vente) exclu ; au moins 3 releves, sinon une pente ne prouve rien
       (retour de Codex du 13/12 : un seul point donnait une pente nulle) */
    const apres = courbe.filter((x) => x.vente >= PAS);
    ok('Au moins 3 releves pour les pentes', apres.length >= 3, apres.length + ' releves (VENTES ' + VENTES + ', PAS ' + PAS + ')');
    Object.keys(PENTE).forEach((k) => {
      const s = pente(apres.map((x) => [x.vente, x[k]]));
      ok('Pente ' + k + ' : au plus ' + PENTE[k] + ' pour 100 ventes', s <= PENTE[k], s + ' (' + apres.map((x) => x[k]).join(', ') + ')');
    });
    const sF = pente(apres.map((x) => [x.vente, x.frappeD9])), sD = pente(apres.filter((x) => x.duree !== null).map((x) => [x.vente, x.duree]));
    const txtF = 'Pente du delai de frappe (9e decile) : au plus ' + PENTE_FRAPPE + ' ms pour 100 ventes';
    const txtD = 'Pente de la duree d\'une vente : au plus ' + PENTE_DUREE + ' ms pour 100 ventes';
    if (MESURE) {
      ok(txtF, sF <= PENTE_FRAPPE, sF + ' (' + apres.map((x) => x.frappeD9).join(', ') + ')');
      ok(txtD, sD <= PENTE_DUREE, sD + ' (' + apres.map((x) => x.duree).join(', ') + ')');
    } else {
      console.log('   constat (sans verrou global) : ' + txtF + ' -> ' + sF + ' ; ' + txtD + ' -> ' + sD);
    }
    ok('Une seule fenetre a la fin (aucune boite oubliee)', courbe[courbe.length - 1].fenetres <= courbe[0].fenetres, courbe.map((x) => x.fenetres).join(', '));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
    console.log('   lignes encaissees ' + lignesTotal + ', retraits ' + suppressions);
  } catch (e) {
    ok('Deroulement sans exception', false, String(e && e.stack || e).slice(0, 600));
  } finally {
    if (process.env.ENDURANCE_SORTIE) { try { fs.writeFileSync(process.env.ENDURANCE_SORTIE, JSON.stringify({ courbe }, null, 1)); } catch (x) { /* */ } }
    if (sess) { await sess.b.close().catch(() => {}); }
    await A.nettoyer();
    G.leverVerrous();
    A.bilan();
  }
})();
