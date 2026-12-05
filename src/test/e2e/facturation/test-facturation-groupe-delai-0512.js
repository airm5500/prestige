/* CAPITALE, 03/12 a 19 h 03 (CAISSE5) : la facturation d'un groupe a pris 20,5 s. Cause lue dans le code :
 * GroupeTierspayantController.createInvoices relisait les lignes de chaque vente par une requete JPQL, une par bon, dans
 * la transaction de la facture ; avant chaque requete, EclipseLink ecrit tout ce qui est en attente (lignes de facture et
 * parts deja traitees) et compare tous les objets suivis : le cout croit comme le carre du nombre de bons.
 *
 * Par le vrai ecran (FACTURATION > Factures, « Creer », « Filtrer par : Par groupes et compagnies d'assurances », dates,
 * choix du groupe, « Tous selectionner », « Generer facture », « Non » a l'impression), en 1366x768 :
 *  - jeu d'essai varie : un groupe de trois organismes, NB_BONS bons au total (1 000 par defaut, comme a capitale : 634 bons le 01/12, 1 052 le 02/12) ;
 *      A : taux 100 %, remise 10 % sur la fiche -> remise calculee sur les lignes dont l'article a un code remise ;
 *      B : taux 80 %, sans remise ;
 *      C : taux 80 %, remise 10 % sur la fiche -> aucune remise (taux < 100 %) ;
 *    quantites 1 a 3, une vente sur trois a deux lignes (article avec code remise « 0 » et article sans code remise) ;
 *  - delai : du clic sur « Generer facture » a la question « Voulez-vous imprimer ? », plafond DELAI_MAX_MS (3,5 s :
 *    1 000 bons sur domain6, 5,5 s avant correction, 2,4 s apres) ;
 *  - rapprochement, ligne par ligne : chaque ligne de facture = sa part (brut), remise = arrondi(somme des lignes
 *    remisables x 10 %) pour A, 0 sinon ; net = brut - remise ; chaque facture = somme de ses lignes (brut, remise,
 *    montant), nombre de dossiers = nombre de lignes ; une facture par organisme, rattachee au groupe ;
 *  - bilan avant / apres : exactement 3 factures, NB_BONS lignes, 3 rattachements au groupe ; chaque part « charged »,
 *    une seule ligne par part ; aucune autre facture touchee.
 * Le jeu d'essai est retire a la fin, le compteur des numeros de facture remis.
 * Lancement seul : NB_BONS=1000 node src/test/e2e/facturation/test-facturation-groupe-delai-0512.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, MARQUE } = C;
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const NB_BONS = Number(process.env.NB_BONS || 1000);
const DELAI_MAX_MS = Number(process.env.DELAI_MAX_MS || 3500);
const fmt = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
const liste = (ids) => ids.map((x) => "'" + x + "'").join(',');
const lignes = (sql) => q(sql).split(/\r?\n/).map((x) => x.replace(/\r$/, '')).filter(Boolean).map((x) => x.split('\t'));

(async () => {
  C.ouvrirCaisse();
  const compteur = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CODE_FACTURE'");
  C.etat.restaurations.push("UPDATE t_parameters SET str_VALUE = '" + compteur + "' WHERE str_KEY = 'KEY_CODE_FACTURE'");
  const TVA0 = "AND f.lg_CODE_TVA_ID IN (SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 0)";
  /* deux articles : l'un remisable (code remise « 0 »), l'autre non (code remise vide) */
  /* dix articles de chaque sorte : comme a l'officine, des lignes d'articles differents d'un bon a l'autre */
  const PRS = [], PNS = [];
  for (let k = 0; k < 10; k++) {
    PRS.push(C.produit(3 + k, 5000, TVA0 + " AND f.str_CODE_REMISE = '0'"));
    PNS.push(C.produit(3 + k, 5000, TVA0 + " AND IFNULL(f.str_CODE_REMISE, '') = ''"));
  }
  const sess = await C.connecter();
  const { api, p } = sess;
  const VO = C.venteAssurance(api);
  const lignesTpDe = (v) => q("SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + v + "'") + ' part(s), statut ' + q("SELECT CONCAT_WS('/', str_STATUT, int_PRICE) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
  const partDe = (v) => lignes("SELECT lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID, int_PRICE, int_PERCENT FROM t_preenregistrement_compte_client_tiers_payent"
    + " WHERE lg_PREENREGISTREMENT_ID = '" + v + "'")[0];
  try {
    p.setViewportSize({ width: 1366, height: 768 });
    const ORG = [
      { nom: 'FGA', taux: 100, reglages: 'dbl_POURCENTAGE_REMISE = 10', remise: 0.10 },
      { nom: 'FGB', taux: 80, reglages: 'dbl_POURCENTAGE_REMISE = 0', remise: 0 },
      { nom: 'FGC', taux: 80, reglages: 'dbl_POURCENTAGE_REMISE = 10', remise: 0 },
    ];
    for (const o of ORG) {
      o.tp = C.tiersPayant(o.nom, '1', o.reglages);
      o.cl = await C.clientAssure(api, o.nom, [{ tp: o.tp, taux: o.taux }]);
      o.bons = [];
    }
    /* ---- ventes : repartition tournante entre les organismes, quantites 1 a 3, une vente sur trois a deux lignes ---- */
    const t0 = Date.now();
    for (let i = 0; i < NB_BONS; i++) {
      const o = ORG[i % 3];
      const qte = 1 + (i % 3 === 0 ? (i / 3) % 3 : (i + 1) % 3);
      const tps = [{ lien: o.cl.lien(o.tp), taux: o.taux, bon: MARQUE + '-' + o.nom + '-' + i }];
      const PR = PRS[i % 10], PN = PNS[(i * 7) % 10];
      const premier = (i % 2 === 0) ? PR : PN;
      const v = await VO.ajouter(o.cl, tps, premier, qte).catch((e) => {
        throw new Error('vente ' + i + ' (' + o.nom + ', lien ' + tps[0].lien + ' : '
          + q("SELECT COUNT(*) FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + tps[0].lien + "'") + ' en base ; client '
          + q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID = '" + MARQUE + "-CL-" + o.nom + "'") + ', liens '
          + q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', l.str_STATUT, l.dt_UPDATED, l.lg_TIERS_PAYANT_ID)), 'aucun') FROM t_compte_client_tiers_payant l JOIN t_compte_client c"
            + " ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID WHERE c.lg_CLIENT_ID = '" + MARQUE + "-CL-" + o.nom + "'") + ', tp '
          + q("SELECT IFNULL(MAX(CONCAT_WS('/', str_STATUT, b_CANBEUSE)), 'absent') FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '" + o.tp + "'") + ') : ' + e.message);
      });
      if (i % 3 === 1) { await VO.ajouter(o.cl, tps, premier === PR ? PN : PR, 1 + (i % 2), v); }
      const c = await VO.cloturer(o.cl, v, tps);
      if (!c.success) { throw new Error('clôture VO ' + i + ' : ' + JSON.stringify(c).slice(0, 300)); }
      const part = partDe(v);
      if (!part) { throw new Error('vente ' + i + ' ' + v + ' sans part tiers payant : ' + lignesTpDe(v)); }
      o.bons.push({ v, id: part[0], prix: Number(part[1]), taux: Number(part[2]) });
    }
    console.log('  ' + NB_BONS + ' ventes créées en ' + Math.round((Date.now() - t0) / 1000) + ' s');
    const tous = ORG.flatMap((o) => o.bons);
    ok('Jeu d\'essai : ' + NB_BONS + ' bons répartis sur 3 organismes, taux 100 / 80 / 80, montants variés',
      tous.length === NB_BONS && ORG.every((o) => o.bons.every((b) => b.taux === o.taux && b.prix > 0)) && new Set(tous.map((b) => b.prix)).size >= 4,
      ORG.map((o) => o.nom + ' ' + o.bons.length).join(', ') + ' ; montants distincts ' + new Set(tous.map((b) => b.prix)).size);

    /* remise attendue, calculee depuis la base : lignes de la vente dont l'article a un code remise ni vide, ni 2, ni 3 */
    const remisables = {};
    for (const r of lignes("SELECT d.lg_PREENREGISTREMENT_ID, SUM(d.int_PRICE) FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID"
      + " WHERE d.lg_PREENREGISTREMENT_ID IN (" + liste(tous.map((b) => b.v)) + ") AND IFNULL(f.str_CODE_REMISE, '') NOT IN ('', '2', '3') GROUP BY d.lg_PREENREGISTREMENT_ID")) {
      remisables[r[0]] = Number(r[1]);
    }
    for (const o of ORG) { for (const b of o.bons) { b.remise = Math.round((remisables[b.v] || 0) * o.remise); } }
    const avecRemise = ORG[0].bons.filter((b) => b.remise > 0).length;
    ok('Jeu d\'essai : des bons de A avec remise et d\'autres sans (lignes non remisables seules)',
      avecRemise > 0 && avecRemise < ORG[0].bons.length, avecRemise + ' / ' + ORG[0].bons.length);

    await api('POST', '../api/v1/groupe-tierspayant/transaction', { mode: '0', str_LIBELLE: MARQUE + ' FG0512', str_ADRESSE: '', str_TELEPHONE: '', str_MODE_TRI_FACTURE: 'ALPHABETIQUE' }, FORM);
    const g = q("SELECT MAX(lg_GROUPE_ID) FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + MARQUE + " FG0512'");
    await api('POST', '../api/v1/groupe-tierspayant/transaction', { mode: '3', lg_GROUPE_ID: g, listtp: JSON.stringify(ORG.map((o) => o.tp)) }, FORM);

    const avant = {
      factures: Number(q('SELECT COUNT(*) FROM t_facture')), lignes: Number(q('SELECT COUNT(*) FROM t_facture_detail')),
      groupes: Number(q('SELECT COUNT(*) FROM t_groupe_factures')),
      empreinte: q("SELECT IFNULL(SUM(CRC32(CONCAT_WS('|', lg_FACTURE_ID, dbl_MONTANT_CMDE, dbl_MONTANT_RESTANT, int_NB_DOSSIER, str_STATUT))), 0) FROM t_facture")
    };

    /* ---- ecran ---- */
    const hier = new Date(Date.now() - 86400000), demain = new Date(Date.now() + 86400000);
    await V.ouvrirMenu(p, 'FACTURATION', 'Factures');
    await p.waitForFunction(() => Ext.ComponentQuery.query('facturemanager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await V.cliquer(p, 'facturemanager button[iconCls=addicon]');
    await p.waitForFunction(() => { const c = Ext.getCmp('MODE_SELECTION'); return c && c.isVisible(true); }, null, { timeout: 30000 });
    await V.choisir(p, '#MODE_SELECTION', 'Par groupes et compagnies d\'assurances');
    await V.saisir(p, '#dt_debut', fmt(hier));
    await V.saisir(p, '#dt_fin', fmt(demain));
    await V.cliquer(p, '#cmb_fact_GROUPECOMPAGNIES');
    await p.keyboard.type(MARQUE + ' FG0512', { delay: 20 });
    const picker = await p.evaluate(() => Ext.getCmp('cmb_fact_GROUPECOMPAGNIES').getPicker().getId());
    const prop = p.locator('#' + picker + ' .x-boundlist-item').filter({ hasText: MARQUE + ' FG0512' }).first();
    await prop.waitFor({ timeout: 20000 });
    await prop.click();
    await p.waitForFunction(() => { const s = Ext.getCmp('INGridGROUPE').getStore(); return !s.isLoading() && s.getCount() > 0; }, null, { timeout: 60000 });
    const aLEcran = await p.evaluate(() => Ext.getCmp('INGridGROUPE').getStore().getRange().map((r) => r.getData()));
    const attenduEcran = ORG.map((o) => ({ tp: o.tp, n: o.bons.length, m: o.bons.reduce((t, b) => t + b.prix, 0) }));
    ok('Écran avant génération : une ligne par organisme, nombre de bons et montant = base',
      aLEcran.length === 3 && attenduEcran.every((a) => aLEcran.some((r) => r.lgTIERSPAYANTID === a.tp && Number(r.NBBONS) === a.n && Math.round(Number(r.AMOUNT)) === a.m)),
      JSON.stringify(attenduEcran) + ' ; ' + JSON.stringify(aLEcran).slice(0, 500));
    await V.cliquer(p, '#selectGROUPSELECT');
    const coches = await p.evaluate(() => Ext.getCmp('selectGROUPSELECT').getValue());
    ok('« Tous sélectionner » coché', coches === true);

    const bouton = await p.evaluate(() => Ext.ComponentQuery.query('#myWizard button[text=Générer facture]').filter((b) => b.isVisible(true)).map((b) => b.getId())[0]);
    const debut = Date.now();
    await p.click('#' + bouton);
    const non = p.locator('.x-message-box .x-btn').filter({ hasText: /^\s*(Non|No)\s*$/ }).filter({ visible: true }).first();
    await non.waitFor({ timeout: 600000 });
    const delai = Date.now() - debut;
    const question = await p.evaluate(() => { const m = Ext.Msg; return m && m.msg ? m.msg.getEl().dom.textContent : ''; }).catch(() => '');
    await non.click();
    ok('Délai : facturation de ' + NB_BONS + ' bons en ' + delai + ' ms (plafond ' + DELAI_MAX_MS + ' ms)', delai <= DELAI_MAX_MS, question);

    /* ---- rapprochement ligne par ligne ---- */
    const factures = lignes("SELECT f.lg_FACTURE_ID, f.tiersPayant, f.int_NB_DOSSIER, f.dbl_MONTANT_BRUT, f.dbl_MONTANT_REMISE, f.dbl_MONTANT_CMDE, f.dbl_MONTANT_RESTANT, f.dbl_MONTANT_FOFETAIRE"
      + " FROM t_facture f JOIN t_groupe_factures gf ON gf.lg_FACTURES_ID = f.lg_FACTURE_ID WHERE gf.lg_GROUPE_ID = " + g);
    ok('Une facture par organisme, rattachée au groupe', factures.length === 3 && ORG.every((o) => factures.filter((f) => f[1] === o.tp).length === 1),
      factures.map((f) => f[1]).join(', '));
    const detail = {};
    if (factures.length) {
      for (const r of lignes('SELECT d.str_REF, d.lg_FACTURE_ID, ROUND(d.dbl_MONTANT_BRUT), ROUND(d.dbl_MONTANT_REMISE), ROUND(d.dbl_MONTANT), ROUND(d.dbl_MONTANT_RESTANT), d.taux'
        + ' FROM t_facture_detail d WHERE d.lg_FACTURE_ID IN (' + liste(factures.map((f) => f[0])) + ')')) {
        (detail[r[0]] = detail[r[0]] || []).push(r);
      }
    }
    for (const o of ORG) {
      const f = factures.find((x) => x[1] === o.tp);
      const ecarts = [];
      for (const b of o.bons) {
        const d = detail[b.id] || [];
        if (d.length !== 1) { ecarts.push(b.id + ' : ' + d.length + ' ligne(s)'); continue; }
        const [, fac, brut, remise, net, reste, taux] = d[0].map((x, k) => (k >= 2 ? Number(x) : x));
        if (!f || fac !== f[0] || brut !== b.prix || remise !== b.remise || net !== b.prix - b.remise || reste !== net || taux !== o.taux) {
          ecarts.push(b.id + ' : ' + d[0].join('/') + ' attendu brut ' + b.prix + ' remise ' + b.remise);
        }
      }
      ok(o.nom + ' (taux ' + o.taux + ' %) : chaque bon a une seule ligne ; brut = part, remise = attendue, net = brut - remise',
        ecarts.length === 0, ecarts.slice(0, 5).join(' ; ') || (o.bons.length + ' lignes conformes'));
      const brut = o.bons.reduce((t, b) => t + b.prix, 0), remise = o.bons.reduce((t, b) => t + b.remise, 0);
      ok(o.nom + ' : facture = somme de ses lignes (' + o.bons.length + ' dossiers, brut ' + brut + ', remise ' + remise + ', net ' + (brut - remise) + ')',
        f && Number(f[2]) === o.bons.length && Math.round(Number(f[3])) === brut && Math.round(Number(f[4])) === remise
        && Math.round(Number(f[5])) === brut - remise - Math.round(Number(f[7])) && Math.round(Number(f[6])) === Math.round(Number(f[5])),
        f ? f.slice(2).join(' / ') : 'absente');
    }

    /* ---- bilan avant / apres ---- */
    const statuts = lignes("SELECT str_STATUT_FACTURE, COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID IN ("
      + liste(tous.map((b) => b.id)) + ') GROUP BY str_STATUT_FACTURE');
    ok('Bilan : toutes les parts « charged »', statuts.length === 1 && statuts[0][0] === 'charged' && Number(statuts[0][1]) === NB_BONS, JSON.stringify(statuts));
    const apres = {
      factures: Number(q('SELECT COUNT(*) FROM t_facture')), lignes: Number(q('SELECT COUNT(*) FROM t_facture_detail')),
      groupes: Number(q('SELECT COUNT(*) FROM t_groupe_factures')),
      empreinte: q("SELECT IFNULL(SUM(CRC32(CONCAT_WS('|', lg_FACTURE_ID, dbl_MONTANT_CMDE, dbl_MONTANT_RESTANT, int_NB_DOSSIER, str_STATUT))), 0) FROM t_facture"
        + (factures.length ? ' WHERE lg_FACTURE_ID NOT IN (' + liste(factures.map((f) => f[0])) + ')' : ''))
    };
    ok('Bilan : exactement 3 factures, ' + NB_BONS + ' lignes et 3 rattachements de groupe en plus ; autres factures intactes',
      apres.factures - avant.factures === 3 && apres.lignes - avant.lignes === NB_BONS && apres.groupes - avant.groupes === 3 && apres.empreinte === avant.empreinte,
      JSON.stringify({ factures: apres.factures - avant.factures, lignes: apres.lignes - avant.lignes, groupes: apres.groupes - avant.groupes, autres: apres.empreinte === avant.empreinte }));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close();
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
