/* DEMANDE DU 10/12, POINT 5 : dans le panneau RÈGLEMENT de la vente, sous « PART ASSURANCE », la part de CHAQUE tiers
 * payant avec son taux (« MUGEF-CI ELECTRONIQUE 70 % : 1 197 ; MUPEMENET-CI 30 % : 513 »), reprise telle quelle du
 * calcul du net (réponse de vente/net/assurance), sans calcul à l'écran ni changement du moment du calcul.
 *
 * Trois cas, chacun : client assuré posé (marque ZZE2E), vente assurance par l'écran, deux articles (quantités 1 et 2),
 * TP complémentaires ajoutés par le bouton « Ajouter une Assurance complémentaire », numéros de bon, net demandé
 * (« AFFICHER NET A PAYER »), puis clôture par « TERMINER LA VENTE » sans impression :
 *   cas 1 : deux TP, 70 % + 30 %      -> part client 0 ;
 *   cas 2 : deux TP, 70 % + 20 %, plafond vente du 1er organisme atteint (avertissement plafond, réponse OK) ;
 *   cas 3 : trois TP, 60 % + 20 % + 10 % (ergonomie à 3 lignes).
 * Rapprochement, par organisme : écran (ligne du détail) = réponse du net = ticket (bloc de l'organisme) = base
 * (t_preenregistrement_compte_client_tiers_payent : part et taux) — la facture de l'organisme reprend cette ligne de base.
 * Cohérence : somme des parts affichées = PART ASSURANCE affichée = montantTp ; jamais négatif ; taux affiché = taux de la
 * réponse. Ergonomie à 1 280 × 600 : chaque ligne visible, rien de rogné, aucun chevauchement avec PART ASSURANCE, le
 * type de règlement, le montant reçu ; « TERMINER LA VENTE » reste atteignable. Vente comptant : détail masqué.
 * Délai : clic « AFFICHER NET A PAYER » -> PART ASSURANCE posée (plafond 5 s).
 * Tout est retiré à la fin (marque). Lancement seul : node src/test/e2e/vente/test-detail-tp-reglement-1012.js
 */
const C = require('../prix-reference/commun');
const L = require('../ligne-comptant/commun');
const { ok, q, A } = C;

const CAS = [
  { nom: 'P5A', tps: [['P5A1', 70], ['P5A2', 30]], clientZero: true },
  { nom: 'P5B', plafondLien: 1500, tps: [['P5B1', 70], ['P5B2', 20]], plafond: true },
  { nom: 'P5C', tps: [['P5C1', 60], ['P5C2', 20], ['P5C3', 10]] }
];

const detail = (p) => p.evaluate(() => {
  const c = Ext.ComponentQuery.query('doventemanager #contenu #detailTp')[0];
  if (!c) { return { existe: false, visible: false, lignes: [] }; }
  const el = c.getEl() ? c.getEl().dom : null;
  const lignes = el ? Array.from(el.querySelectorAll('.vente-detail-tp-ligne')).map((l) => {
    const nom = l.querySelector('.vente-detail-tp-nom'), r = l.getBoundingClientRect();
    return { compte: l.getAttribute('data-compte'), texte: nom.textContent, valeur: Number(l.querySelector('.vente-detail-tp-val').textContent.replace(/\D/g, '')),
      rogne: nom.scrollWidth > nom.clientWidth + 1, haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right };
  }) : [];
  return { existe: true, visible: c.isVisible(true), lignes };
});

/* ergonomie : rectangles du detail et de ses voisins du panneau, fenetre 1 280 x 600 */
const geometrie = (p) => p.evaluate(() => {
  const rect = (sel) => { const x = Ext.ComponentQuery.query(sel)[0]; if (!x || !x.isVisible(true)) { return null; } const r = x.getEl().dom.getBoundingClientRect();
    return { haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right }; };
  const d = rect('doventemanager #contenu #detailTp');
  const panneau = Ext.ComponentQuery.query('doventemanager #contenu #detailTp')[0].up('fieldset') || Ext.ComponentQuery.query('doventemanager #contenu #detailTp')[0].up('panel');
  const zone = panneau ? panneau.getEl().dom.getBoundingClientRect() : null;
  return { detail: d, tp: rect('doventemanager #contenu #montantTp'), net: rect('doventemanager #contenu #montantNet'), type: rect('doventemanager #contenu #typeReglement'),
    recu: rect('doventemanager #contenu #montantRecu'), cloture: rect('doventemanager #contenu [xtype=toolbar] #btnCloture'),
    zone: zone ? { haut: zone.top, bas: zone.bottom, gauche: zone.left, droite: zone.right } : null, hauteur: window.innerHeight, largeur: window.innerWidth };
});
const chevauche = (a, b) => !!a && !!b && a.haut < b.bas - 1 && b.haut < a.bas - 1 && a.gauche < b.droite - 1 && b.gauche < a.droite - 1;

async function demanderNet(p) {
  const t0 = Date.now();
  const net = p.waitForResponse((x) => /\/vente\/net\/assurance/.test(x.url()), { timeout: 30000 });
  await C.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
  const rep = await (await net).json();
  await p.waitForFunction((v) => { const f = Ext.ComponentQuery.query('doventemanager #contenu #montantTp')[0];
    return f && Number(String(f.getValue()).replace(/\D/g, '')) === v; }, rep.data.montantTp, { timeout: 5000 }).catch(() => {});
  const delai = Date.now() - t0;
  await p.waitForTimeout(800);
  const avertissement = await C.vues.texteMessage(p);
  if (avertissement) { await C.vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(500); }
  return { rep, delai, avertissement };
}

(async () => {
  A.ouvrirCaisse();
  const P1 = C.produitSansReference(11), P2 = C.produitSansReference(12);
  const CIP1 = C.cip(P1), CIP2 = C.cip(P2);
  const sess = await C.connecterEtOuvrirVente();
  const { p, api } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const delais = [];
  try {
    for (let k = 0; k < CAS.length; k++) {
      const cas = CAS[k];
      const ids = cas.tps.map((t) => A.tiersPayant(t[0], '1', t[2]));
      const cl = await A.clientAssure(api, cas.nom, cas.tps.map((t, i) => ({ tp: ids[i], taux: t[1] })));
      /* plafond par vente du 1er organisme du client (comme audits/repro-vo-remise, regle 3) */
      if (cas.plafondLien) { A.exec("UPDATE t_compte_client_tiers_payant SET dbl_PLAFOND = " + cas.plafondLien + " WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + cl.lien(ids[0]) + "'"); }
      if (k > 0) { await C.nouvelleVente(p); }
      await C.passerEnAssurance(p);
      await C.choisirClient(p, C.MARQUE + ' ' + cas.nom);
      await C.saisirBon(p, 1, C.MARQUE + '-BON-' + cas.nom + '-1');
      await C.taperArticle(p, CIP1);
      await C.taperArticle(p, CIP2);
      const venteId = await C.venteCourante(p);
      C.noterVente(venteId);
      await C.saisirQuantite(p, CIP2, 2);
      for (let i = 1; i < ids.length; i++) {
        await C.ajouterTiersPayant(p, ids[i]);
        await C.saisirBon(p, i + 1, C.MARQUE + '-BON-' + cas.nom + '-' + (i + 1));
      }
      const pre = '[' + cas.nom + ', ' + ids.length + ' TP] ';
      const { rep, delai, avertissement } = await demanderNet(p);
      delais.push(delai);
      const tps = (rep.data && rep.data.tierspayants) || [];
      const d = await detail(p);
      const r = await L.rail(p);
      ok(pre + 'Réponse du net : une part par organisme', rep.success === true && tps.length === ids.length, JSON.stringify(tps));
      ok(pre + 'Écran : une ligne par organisme dans RÈGLEMENT, sous PART ASSURANCE', d.existe && d.visible && d.lignes.length === ids.length, JSON.stringify(d));
      const parCompte = {}; tps.forEach((t) => { parCompte[t.compteTp] = t; });
      let memes = true; const vus = [];
      d.lignes.forEach((l, i) => {
        const t = parCompte[l.compte]; const tpId = ids[cas.tps.findIndex((_, j) => cl.lien(ids[j]) === l.compte)];
        vus.push(l.texte + ' : ' + l.valeur);
        if (!t || l.valeur !== t.tpnet || !l.texte.includes(tpId || '#') || !new RegExp('\\b' + t.taux + '\\s*%').test(l.texte)) { memes = false; }
      });
      ok(pre + 'Écran = réponse : nom, taux et part de chaque organisme repris tels quels', memes, vus.join(' ; ') + ' | ' + JSON.stringify(tps.map((t) => [t.taux, t.tpnet])));
      const somme = d.lignes.reduce((s, l) => s + l.valeur, 0);
      ok(pre + 'Cohérence : somme des parts = PART ASSURANCE affichée = montantTp', somme === r.tp.valeur && somme === rep.data.montantTp, somme + ' / ' + r.tp.valeur + ' / ' + rep.data.montantTp);
      ok(pre + 'Cohérence : aucune part négative ; part client = net >= 0', d.lignes.every((l) => l.valeur >= 0) && r.net.valeur >= 0, JSON.stringify(r));
      if (cas.clientZero) { ok(pre + 'Part client à 0 : net à payer 0', rep.data.montantNet === 0 && r.net.valeur === 0, JSON.stringify(r)); }
      if (cas.plafond) {
        ok(pre + 'Plafond atteint : avertissement du serveur, part du 1er organisme bornée au plafond (1 500)', rep.data.restructuring === true && !!avertissement
          && parCompte[cl.lien(ids[0])].tpnet === 1500, JSON.stringify({ restructuring: rep.data.restructuring, avertissement, tps }));
      }
      /* ergonomie 1 280 x 600 */
      const g = await geometrie(p);
      const dl = (await detail(p)).lignes;
      ok(pre + 'Ergonomie 1 280 × 600 : aucun nom rogné, lignes dans le panneau', dl.every((l) => !l.rogne) && !!g.zone
        && dl.every((l) => l.gauche >= g.zone.gauche - 1 && l.droite <= g.zone.droite + 1), JSON.stringify({ dl, zone: g.zone }));
      ok(pre + 'Ergonomie : le détail ne recouvre ni PART ASSURANCE, ni le net, ni le type de règlement, ni le montant reçu',
        !chevauche(g.detail, g.tp) && !chevauche(g.detail, g.net) && !chevauche(g.detail, g.type) && !chevauche(g.detail, g.recu) && g.detail.haut >= g.tp.bas - 1,
        JSON.stringify(g));
      ok(pre + 'Ergonomie : « TERMINER LA VENTE » visible dans la fenêtre', !!g.cloture && g.cloture.bas <= g.hauteur && g.cloture.haut >= 0, JSON.stringify(g.cloture));
      ok(pre + 'Délai : PART ASSURANCE posée sous 5 s après le clic', delai < 5000, delai + ' ms');

      /* cloture par l'ecran, puis ticket et base */
      const clot = await L.terminerVente(p, false);
      ok(pre + 'TERMINER LA VENTE : succès', clot.http === 200 && clot.success === true, JSON.stringify(clot).slice(0, 300));
      const base = {}; q("SELECT CONCAT_WS('|', lg_COMPTE_CLIENT_TIERS_PAYANT_ID, int_PERCENT, int_PRICE) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '"
        + venteId + "'").split('\n').filter(Boolean).forEach((x) => { const c = x.split('|'); base[c[0]] = { taux: Number(c[1]), part: Number(c[2]) }; });
      const apercu = await C.apercuTicket(p, venteId);
      const t = apercu.success && apercu.tickets.length ? C.lireTicket(apercu.tickets[0]) : { paires: {} };
      let rappro = true; const lu = [];
      d.lignes.forEach((l) => {
        const tpId = ids.find((x) => cl.lien(x) === l.compte);
        const bt = base[l.compte] || {};
        /* le ticket imprime « NOM [taux%] : part » dans son recapitulatif */
        const cle = Object.keys(t.paires).find((x) => x.indexOf(tpId + ' [') === 0) || '';
        const tk = C.chiffres(t.paires[cle]); const tkTaux = Number((cle.match(/\[(\d+)%\]/) || [])[1]);
        lu.push(tpId + ' écran ' + l.valeur + ' / base ' + bt.part + ' (' + bt.taux + ' %) / ticket ' + tk + ' (' + tkTaux + ' %)');
        if (bt.part !== l.valeur || tk !== l.valeur || tkTaux !== bt.taux || !new RegExp('\\b' + bt.taux + '\\s*%').test(l.texte)) { rappro = false; }
      });
      ok(pre + 'Rapprochement par organisme : écran = base = ticket (part et taux)', rappro && Object.keys(base).length === ids.length, lu.join(' ; ') + ' | ticket ' + JSON.stringify(t.paires).slice(0, 400) + ' ' + JSON.stringify(apercu).slice(0, 200));
      ok(pre + 'Bilan base : une seule ligne par organisme, aucun doublon', Object.keys(base).length === ids.length
        && q("SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + venteId + "'") === String(ids.length), JSON.stringify(base));
    }

    /* retour Codex n° 2 : « Retirer » un tiers payant apres le calcul du net ne laisse pas sa part affichee */
    {
      const ids = [A.tiersPayant('P5D1', '1'), A.tiersPayant('P5D2', '1')];
      await A.clientAssure(api, 'P5D', [{ tp: ids[0], taux: 70 }, { tp: ids[1], taux: 20 }]);
      await C.nouvelleVente(p);
      /* nouvelle vente apres une vente assurance close : elle s'ouvre en comptant, sans detail des tiers payants */
      await C.taperArticle(p, CIP1);
      C.noterVente(await C.venteCourante(p));
      const dc = await detail(p);
      const typeVente = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #typeVente')[0].getValue());
      ok('Vente comptant : détail des tiers payants masqué', typeVente === '1' && dc.existe && !dc.visible, JSON.stringify({ typeVente, dc }));
      await C.passerEnAssurance(p);
      await C.choisirClient(p, C.MARQUE + ' P5D');
      await C.saisirBon(p, 1, C.MARQUE + '-BON-P5D-1');
      await C.ajouterTiersPayant(p, ids[1]);
      await C.saisirBon(p, 2, C.MARQUE + '-BON-P5D-2');
      await demanderNet(p);
      const avant = await detail(p);
      const repRetrait = p.waitForResponse((r) => /vente\/removetp\//.test(r.url()), { timeout: 30000 });
      await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*Retirer\s*$/ }).nth(1).click();
      const confirmation = await C.vues.texteMessage(p);
      if (confirmation) { await C.vues.repondre(p, 'yes').catch(() => C.vues.repondre(p, 'ok').catch(() => {})); }
      await repRetrait;
      await p.waitForTimeout(1500);
      const apres = await detail(p);
      ok('[P5D] Retrait du 2e TP après le net : sa part ne reste pas affichée dans RÈGLEMENT', avant.lignes.length === 2
        && !apres.lignes.some((l) => l.texte.includes(ids[1])), JSON.stringify({ avant: avant.lignes.map((l) => l.texte), apres: apres.lignes.map((l) => l.texte), visible: apres.visible }));
      const { rep } = await demanderNet(p);
      const d2 = await detail(p);
      ok('[P5D] Net redemandé : une seule ligne, celle du 1er TP, = PART ASSURANCE', d2.visible && d2.lignes.length === 1 && d2.lignes[0].texte.includes(ids[0])
        && d2.lignes[0].valeur === rep.data.montantTp, JSON.stringify(d2.lignes) + ' / ' + rep.data.montantTp);
    }

    console.log('Délais (clic -> PART ASSURANCE) : ' + delais.join(' / ') + ' ms');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    await sess.b.close();
    C.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
