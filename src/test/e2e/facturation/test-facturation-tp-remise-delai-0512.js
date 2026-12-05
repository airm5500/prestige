/* FACTURATION PAR TIERS PAYANT (hors groupe), 05/12/2026 : meme lenteur que la facturation des groupes.
 *
 * factureManagement.createInvoices relisait les lignes de chaque vente par une requete JPQL, une par bon (bons a 100 %
 * d'un organisme avec remise) ; avant chaque requete, EclipseLink ecrit tout ce qui est en attente (lignes de facture,
 * parts deja traitees) et compare tous les objets suivis : le cout croit comme le carre du nombre de bons.
 * (Defaut latent, verifie par FactureTiersPayantRemiseCoherenceTest : la remise d'un bon a 100 % dont la vente porte
 * deja une remise n'etait pas remise a zero et reprenait celle du bon precedent. Par l'ecran, une vente a 100 % n'a
 * jamais de remise de vente, elle porte sur la part client, nulle : le cas ne se construit pas ici.)
 *
 * Par le vrai ecran (FACTURATION > Factures, « Creer », « Filtrer par : Par tiers payant », organisme, dates,
 * « Rechercher », « Generer facture », « Non » a l'impression), en 1366x768, trois organismes :
 *   A : taux 100 %, remise 10 % sur la fiche, NB_BONS bons (600 par defaut) : remise = arrondi(somme des lignes dont
 *       l'article a un code remise ni vide, ni 2, ni 3, x 10 %) ; quantites 1 a 3, une vente sur trois a deux lignes
 *       (article avec code remise « 0 » et article sans) ;
 *   B : taux 80 %, remise 10 % sur la fiche, 24 bons : remise = arrondi(part x 10 %) ;
 *   C : taux 100 %, sans remise (cas de capitale et des officines aujourd'hui), 24 bons : remise 0.
 *  - delai de A : du clic sur « Generer facture » a la question « Voulez-vous imprimer ? », plafond DELAI_MAX_MS (3 s :
 *    600 bons sur domain6, 5,6 s avant correction, 1,4 s apres) ;
 *  - rapprochement, ligne par ligne : ligne de facture = part (brut), remise attendue, net = brut - remise, reste = net,
 *    taux ; facture = somme de ses lignes (dossiers, brut, remise, montant, reste) ; ecran avant generation = base ;
 *  - bilan avant / apres : exactement 3 factures, NB_BONS + 48 lignes, chaque part « charged » une seule fois, aucune
 *    autre facture touchee.
 * Le jeu d'essai est retire a la fin, le compteur des numeros de facture remis.
 * Lancement seul : node src/test/e2e/facturation/test-facturation-tp-remise-delai-0512.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, MARQUE } = C;
const NB_BONS = Number(process.env.NB_BONS || 600);
const NB_B = 24;
const DELAI_MAX_MS = Number(process.env.DELAI_MAX_MS || 3000);
const fmt = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
const liste = (ids) => ids.map((x) => "'" + x + "'").join(',');
const lignes = (sql) => q(sql).split(/\r?\n/).map((x) => x.replace(/\r$/, '')).filter(Boolean).map((x) => x.split('\t'));

(async () => {
  C.ouvrirCaisse();
  const compteur = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CODE_FACTURE'");
  C.etat.restaurations.push("UPDATE t_parameters SET str_VALUE = '" + compteur + "' WHERE str_KEY = 'KEY_CODE_FACTURE'");
  const TVA0 = "AND f.lg_CODE_TVA_ID IN (SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 0)";
  const PRS = [], PNS = [];
  for (let k = 0; k < 10; k++) {
    PRS.push(C.produit(3 + k, 5000, TVA0 + " AND f.str_CODE_REMISE = '0'"));
    PNS.push(C.produit(3 + k, 5000, TVA0 + " AND IFNULL(f.str_CODE_REMISE, '') = ''"));
  }
  const sess = await C.connecter();
  const { api, p } = sess;
  const VO = C.venteAssurance(api);
  const partDe = (v) => lignes("SELECT lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID, int_PRICE, int_PERCENT FROM t_preenregistrement_compte_client_tiers_payent"
    + " WHERE lg_PREENREGISTREMENT_ID = '" + v + "'")[0];
  try {
    p.setViewportSize({ width: 1366, height: 768 });
    const ORG = [
      { nom: 'FTA', taux: 100, n: NB_BONS, remise: 10 },
      { nom: 'FTB', taux: 80, n: NB_B, remise: 10 },
      { nom: 'FTC', taux: 100, n: NB_B, remise: 0 },
    ];
    for (const o of ORG) {
      o.tp = C.tiersPayant(o.nom, '1', 'dbl_POURCENTAGE_REMISE = ' + o.remise + ', int_NBREBONS = 0, int_MONTANTFAC = 0');
      o.libelle = MARQUE + '-TP-' + o.nom;
      o.cl = await C.clientAssure(api, o.nom, [{ tp: o.tp, taux: o.taux }]);
      o.bons = [];
    }

    /* ---- ventes ---- */
    const t0 = Date.now();
    for (const o of ORG) {
      for (let i = 0; i < o.n; i++) {
        const qte = 1 + (i % 3 === 0 ? (i / 3) % 3 : (i + 1) % 3);
        const tps = [{ lien: o.cl.lien(o.tp), taux: o.taux, bon: MARQUE + '-' + o.nom + '-' + i }];
        const PR = PRS[i % 10], PN = PNS[(i * 7) % 10];
        const premier = (i % 2 === 0) ? PR : PN;
        const v = await VO.ajouter(o.cl, tps, premier, qte);
        if (i % 3 === 1) { await VO.ajouter(o.cl, tps, premier === PN ? PR : PN, 1 + (i % 2), v); }
        const c = await VO.cloturer(o.cl, v, tps);
        if (!c.success) { throw new Error('clôture VO ' + o.nom + ' ' + i + ' : ' + JSON.stringify(c).slice(0, 300)); }
        const part = partDe(v);
        if (!part) { throw new Error('vente ' + i + ' ' + v + ' sans part tiers payant'); }
        o.bons.push({ v, id: part[0], prix: Number(part[1]), taux: Number(part[2]) });
      }
    }
    const tous = ORG.flatMap((o) => o.bons);
    console.log('  ' + tous.length + ' ventes créées en ' + Math.round((Date.now() - t0) / 1000) + ' s');
    ok('Jeu d\'essai : ' + NB_BONS + ' bons à 100 % avec remise, ' + NB_B + ' à 80 % avec remise, ' + NB_B + ' à 100 % sans remise, montants variés',
      ORG.every((o) => o.bons.length === o.n && o.bons.every((b) => b.taux === o.taux && b.prix > 0)) && new Set(tous.map((b) => b.prix)).size >= 4,
      ORG.map((o) => o.nom + ' ' + o.bons.length).join(', ') + ' ; montants distincts ' + new Set(tous.map((b) => b.prix)).size);

    /* remise attendue */
    const remisables = {};
    for (const r of lignes("SELECT d.lg_PREENREGISTREMENT_ID, SUM(d.int_PRICE) FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
      + " WHERE d.lg_PREENREGISTREMENT_ID IN (" + liste(ORG[0].bons.map((b) => b.v)) + ") AND IFNULL(f.str_CODE_REMISE, '') NOT IN ('', '2', '3') GROUP BY d.lg_PREENREGISTREMENT_ID")) {
      remisables[r[0]] = Number(r[1]);
    }
    for (const b of ORG[0].bons) { b.remise = Math.round((remisables[b.v] || 0) * 0.10); }
    for (const b of ORG[1].bons) { b.remise = Math.round(b.prix * 0.10); }
    for (const b of ORG[2].bons) { b.remise = 0; }
    const avecRemise = ORG[0].bons.filter((b) => b.remise > 0).length;
    ok('Jeu d\'essai : des bons de A avec remise d\'organisme et d\'autres sans (lignes non remisables seules)', avecRemise > 0 && avecRemise < ORG[0].bons.length,
      avecRemise + ' / ' + ORG[0].bons.length);

    const avant = {
      factures: Number(q('SELECT COUNT(*) FROM t_facture')), lignes: Number(q('SELECT COUNT(*) FROM t_facture_detail')),
      empreinte: q("SELECT IFNULL(SUM(CRC32(CONCAT_WS('|', lg_FACTURE_ID, dbl_MONTANT_CMDE, dbl_MONTANT_RESTANT, int_NB_DOSSIER, str_STATUT))), 0) FROM t_facture")
    };

    /* ---- ecran, un organisme apres l'autre ---- */
    const hier = new Date(Date.now() - 86400000), demain = new Date(Date.now() + 86400000);
    await V.ouvrirMenu(p, 'FACTURATION', 'Factures');
    await p.waitForFunction(() => Ext.ComponentQuery.query('facturemanager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    for (const o of ORG) {
      await V.cliquer(p, 'facturemanager button[iconCls=addicon]');
      await p.waitForFunction(() => { const c = Ext.getCmp('MODE_SELECTION'); return c && c.isVisible(true); }, null, { timeout: 30000 });
      await V.choisir(p, '#MODE_SELECTION', 'Par tiers payant');
      await V.cliquer(p, '#cmb_fact_TIERS_PAYANT');
      await p.keyboard.type(o.libelle, { delay: 20 });
      const picker = await p.evaluate(() => Ext.getCmp('cmb_fact_TIERS_PAYANT').getPicker().getId());
      const prop = p.locator('#' + picker + ' .x-boundlist-item').filter({ hasText: o.libelle }).first();
      await prop.waitFor({ timeout: 20000 });
      await prop.click();
      await V.saisir(p, '#dt_debut', fmt(hier));
      await V.saisir(p, '#dt_fin', fmt(demain));
      await V.cliquer(p, '#btn_add');
      await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelID'); return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 })
        .catch(() => {});
      const aLEcran = await p.evaluate(() => Ext.getCmp('gridpanelID').getStore().getRange().map((r) => r.getData()));
      const somme = o.bons.reduce((t, b) => t + b.prix, 0);
      const ligneTp = aLEcran[0];
      ok(o.nom + ' : écran avant génération = base (' + o.bons.length + ' dossiers, ' + somme + ')', aLEcran.length === 1 && ligneTp
        && Object.values(ligneTp).some((v) => Number(v) === o.bons.length) && Object.values(ligneTp).some((v) => Math.round(Number(v)) === somme),
        JSON.stringify(aLEcran).slice(0, 400));

      const debut = Date.now();
      await V.cliquer(p, '#btn_create_facture');
      const non = p.locator('.x-message-box .x-btn').filter({ hasText: /^\s*(Non|No)\s*$/ }).filter({ visible: true }).first();
      await non.waitFor({ timeout: 600000 });
      o.delai = Date.now() - debut;
      await non.click();
      await p.waitForTimeout(500);
      const croix = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window[itemId=fenetreCreerFacture]').filter((x) => x.isVisible())[0];
        return w && w.tools && w.tools.close ? w.tools.close.getId() : (w ? w.down('tool[type=close]').getId() : null); });
      if (croix) { await p.click('#' + croix); }
      await p.waitForTimeout(800);
    }
    ok('Délai : facturation de ' + NB_BONS + ' bons de A en ' + ORG[0].delai + ' ms (plafond ' + DELAI_MAX_MS + ' ms)', ORG[0].delai <= DELAI_MAX_MS,
      'B : ' + ORG[1].delai + ' ms, C : ' + ORG[2].delai + ' ms');

    /* ---- rapprochement ligne par ligne ---- */
    const nouvelles = [];
    for (const o of ORG) {
      const factures = lignes("SELECT lg_FACTURE_ID, int_NB_DOSSIER, ROUND(dbl_MONTANT_BRUT), ROUND(dbl_MONTANT_REMISE), ROUND(dbl_MONTANT_CMDE), ROUND(dbl_MONTANT_RESTANT), ROUND(dbl_MONTANT_FOFETAIRE)"
        + " FROM t_facture WHERE tiersPayant = '" + o.tp + "'");
      factures.forEach((f) => nouvelles.push(f[0]));
      ok(o.nom + ' : une seule facture', factures.length === 1, factures.map((f) => f.join('/')).join(' ; '));
      const f = factures[0];
      const detail = {};
      for (const r of lignes('SELECT str_REF, lg_FACTURE_ID, ROUND(dbl_MONTANT_BRUT), ROUND(dbl_MONTANT_REMISE), ROUND(dbl_MONTANT), ROUND(dbl_MONTANT_RESTANT), taux'
        + ' FROM t_facture_detail WHERE lg_FACTURE_ID IN (' + (factures.length ? liste(factures.map((x) => x[0])) : "''") + ')')) {
        (detail[r[0]] = detail[r[0]] || []).push(r);
      }
      const ecarts = [];
      for (const b of o.bons) {
        const d = detail[b.id] || [];
        if (d.length !== 1) { ecarts.push(b.id + ' : ' + d.length + ' ligne(s)'); continue; }
        const [, fac, brut, remise, net, reste, taux] = d[0].map((x, k) => (k >= 2 ? Number(x) : x));
        if (!f || fac !== f[0] || brut !== b.prix || remise !== b.remise || net !== b.prix - b.remise || reste !== net || taux !== o.taux) {
          ecarts.push('brut ' + brut + ' remise ' + remise + ' net ' + net + ' reste ' + reste + ' taux ' + taux + ' (attendu brut ' + b.prix + ' remise ' + b.remise + ')');
        }
      }
      ok(o.nom + ' (taux ' + o.taux + ' %, remise ' + o.remise + ' %) : chaque bon a une seule ligne ; brut = part, remise = attendue, net = brut - remise, reste = net',
        ecarts.length === 0, ecarts.slice(0, 5).join(' ; ') || (o.bons.length + ' lignes conformes'));
      const brut = o.bons.reduce((t, b) => t + b.prix, 0), remise = o.bons.reduce((t, b) => t + b.remise, 0);
      const s = Object.values(detail).flat().reduce((a, r) => [a[0] + 1, a[1] + Number(r[2]), a[2] + Number(r[3]), a[3] + Number(r[4]), a[4] + Number(r[5])], [0, 0, 0, 0, 0]);
      ok(o.nom + ' : facture = somme de ses lignes (' + o.bons.length + ' dossiers, brut ' + brut + ', remise ' + remise + ', net ' + (brut - remise) + ')',
        f && Number(f[1]) === o.bons.length && Number(f[1]) === s[0] && Number(f[2]) === brut && Number(f[2]) === s[1] && Number(f[3]) === remise && Number(f[3]) === s[2]
        && Number(f[4]) === s[3] && Number(f[5]) === s[4] && Number(f[4]) === brut - remise - Number(f[6]),
        f ? f.slice(1).join(' / ') + ' ; lignes ' + s.join(' / ') : 'absente');
    }

    /* ---- bilan avant / apres ---- */
    const statuts = lignes("SELECT str_STATUT_FACTURE, COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN ("
      + liste(tous.map((b) => b.id)) + ') GROUP BY str_STATUT_FACTURE');
    ok('Bilan : toutes les parts « charged »', statuts.length === 1 && statuts[0][0] === 'charged' && Number(statuts[0][1]) === tous.length, JSON.stringify(statuts));
    const apres = {
      factures: Number(q('SELECT COUNT(*) FROM t_facture')), lignes: Number(q('SELECT COUNT(*) FROM t_facture_detail')),
      empreinte: q("SELECT IFNULL(SUM(CRC32(CONCAT_WS('|', lg_FACTURE_ID, dbl_MONTANT_CMDE, dbl_MONTANT_RESTANT, int_NB_DOSSIER, str_STATUT))), 0) FROM t_facture"
        + (nouvelles.length ? ' WHERE lg_FACTURE_ID NOT IN (' + liste(nouvelles) + ')' : ''))
    };
    ok('Bilan : exactement 3 factures et ' + tous.length + ' lignes en plus ; autres factures intactes',
      apres.factures - avant.factures === 3 && apres.lignes - avant.lignes === tous.length && apres.empreinte === avant.empreinte,
      JSON.stringify({ factures: apres.factures - avant.factures, lignes: apres.lignes - avant.lignes, autres: apres.empreinte === avant.empreinte }));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close();
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
