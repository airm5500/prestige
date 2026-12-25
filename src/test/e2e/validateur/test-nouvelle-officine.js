/* VALIDATEUR DE PRODUCTION : UNE NOUVELLE OFFICINE SIMULEE (demande du 06/12 : « construire tes donnees a analyser
 * comme si c'est une nouvelle pharmacie simulant une activite normale d'officine »).
 *
 * 1. Ouverture : ARTICLES articles neufs (copies d'articles simples de la base, marque ZZNO, CIP neufs en 98xxxxx,
 *    prix varies), stock 0 : aucune histoire, tout ce qui suit est connu.
 * 2. Premiere livraison PAR L'ECRAN (menu Bon de livraison, « Detail livraison », « ENTREE EN STOCK », Oui, Oui, Non) :
 *    un BL d'une ligne par article, quantites tirees au hasard.
 * 3. JOURS d'activite tires au hasard avec une graine fixe (GRAINE) : chaque jour, des ventes au comptant (1 a 3 lignes,
 *    quantites 1 a 3) par trois vendeurs differents, dont une partie jouee a l'ecran (CIP tape, montant recu tape,
 *    « TERMINER LA VENTE ») et le reste par l'API de l'ecran ; des ventes assurance (tiers payant d'essai a 70 %) ;
 *    des annulations ; un ajustement positif et un negatif ; un retour fournisseur ; une saisie de perimes ; une
 *    seconde livraison a mi-parcours.
 *    Le simulateur tient son GRAND LIVRE attendu : pour chaque article, entrees, ventes, annulations, ajustements,
 *    retours, perimes et stock ; pour la caisse, le montant de chaque vente et son vendeur.
 * 4. Rapprochement, ligne par ligne, du grand livre avec :
 *    - le stock de chaque article en base (t_famille_stock) ;
 *    - ses mouvements (hmvtproduit) : nombre et somme par type, chaine debut/fin, dernier stock = stock ;
 *    - la fiche article A L'ECRAN (GESTION DU STOCK > Fiche Article, CIP tape) : stock affiche ;
 *    - la caisse : une transaction par vente, montant = grand livre ; total et nombre de ventes par vendeur ;
 *    - les ventes assurance : part du tiers payant = 70 % de la base, part client = reste.
 * 5. Retrait de toute la nouvelle officine (CONSERVER=1 pour la garder et l'explorer a l'ecran).
 *
 * Variables : ARTICLES (12), JOURS (5), VENTES_JOUR (8), VENTES_ECRAN (4 ventes a l'ecran en tout), GRAINE (20261206).
 */
const L = require('../ligne-comptant/commun');
const K = require('../kit/vente-kit');
const vues = require('../outils/vues');
const A = L.A;
const { ok, q, exec } = L;
const ENV_E2E = A.ENV_E2E;

const NB_ART = Number(process.env.ARTICLES || 12);
const JOURS = Number(process.env.JOURS || 5);
const VENTES_JOUR = Number(process.env.VENTES_JOUR || 8);
const VENTES_ECRAN = Number(process.env.VENTES_ECRAN || 4);
let graine = Number(process.env.GRAINE || 20261206);
const alea = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const entre = (a, b) => a + Math.floor(alea() * (b - a + 1));
const SUF = String(Date.now()).slice(-6);
const MQ = 'ZZNO' + SUF;
const debut = q('SELECT NOW()');
const nb = (s) => Number(s || 0);

/* ---------- 1. ouverture : articles neufs ---------- */
const CANDIDATS = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND f.int_PRICE BETWEEN 500 AND 8000 AND f.int_PAF > 0"
  + " AND COALESCE(f.bool_CHECKEXPIRATIONDATE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0"
  + " AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = '' AND (f.int_T IS NULL OR f.int_T = '') AND COALESCE(f.is_scheduled, 0) = 0 AND f.bool_ACCOUNT = 1"
  + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1";
const G = q('SELECT f.lg_GROSSISTE_ID' + CANDIDATS + ' AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY f.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1');
const MODELES = q('SELECT f.lg_FAMILLE_ID' + CANDIDATS + " AND f.lg_GROSSISTE_ID = '" + G + "' ORDER BY f.lg_FAMILLE_ID LIMIT " + NB_ART).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
const ART = [];
function ouvrir() {
  const cipsPris = new Set(q("SELECT int_CIP FROM t_famille WHERE int_CIP LIKE '98_____'").split(/\r?\n/).map((x) => x.trim()));
  MODELES.forEach((m, i) => {
    let cip;
    do { cip = '98' + String(entre(0, 99999)).padStart(5, '0'); } while (cipsPris.has(cip));
    cipsPris.add(cip);
    const id = MQ + '-' + String(i + 1).padStart(2, '0');
    const prix = entre(5, 80) * 100;
    const paf = Math.round(prix * 0.7);
    exec(`CREATE TEMPORARY TABLE zz_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${m}';`
      + `UPDATE zz_f SET lg_FAMILLE_ID = '${id}', int_CIP = '${cip}', int_CIP2 = NULL, int_CIP3 = NULL, int_CIP4 = NULL, int_EAN13 = NULL, code_ean_fabriquant = NULL,`
      + ` str_NAME = '${MQ} ARTICLE ${String(i + 1).padStart(2, '0')}', str_DESCRIPTION = '${MQ} ARTICLE ${String(i + 1).padStart(2, '0')}', int_PRICE = ${prix}, int_PAF = ${paf},`
      + ` int_PAT = ${paf}, dbl_PRIX_MOYEN_PONDERE = ${paf}, dbl_LAST_PRIX_ACHAT = ${paf}, int_NOMBRE_VENTES = 0, str_CODE_REMISE = NULL, lg_REMISE_ID = NULL, bool_REMISE = 0,`
      + ' dt_CREATED = NOW(), dt_UPDATED = NOW(), dt_DATE_LAST_ENTREE = NULL, dt_DATE_LAST_SORTIE = NULL, dt_LAST_MOUVEMENT = NULL, dt_PEREMPTION = NULL;'
      + 'INSERT INTO t_famille SELECT * FROM zz_f; DROP TEMPORARY TABLE zz_f;'
      + `CREATE TEMPORARY TABLE zz_s AS SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${m}' AND lg_EMPLACEMENT_ID = '1';`
      + `UPDATE zz_s SET lg_FAMILLE_STOCK_ID = '${id}-S', lg_FAMILLE_ID = '${id}', int_NUMBER_AVAILABLE = 0, int_NUMBER = 0, int_UG = 0, dt_CREATED = NOW(), dt_UPDATED = NOW();`
      + 'INSERT INTO t_famille_stock SELECT * FROM zz_s; DROP TEMPORARY TABLE zz_s;'
      /* fiche creee avec son fournisseur (la recherche au code de la vente joint t_famille_grossiste) */
      + `INSERT INTO t_famille_grossiste (lg_FAMILLE_GROSSISTE_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, str_CODE_ARTICLE, int_PRICE, int_PAF, bl_RUPTURE, int_NBRE_RUPTURE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${id}-G', '${G}', '${id}', '${cip}', ${prix}, ${paf}, 0, 0, 'enable', NOW(), NOW());`);
    ART.push({ id, cip, pu: prix, paf, nom: MQ + ' ARTICLE ' + String(i + 1).padStart(2, '0'),
      livre: { stock: 0, entrees: 0, ventes: 0, annulations: 0, ajustPlus: 0, ajustMoins: 0, retours: 0, perimes: 0 }, mvts: {} });
  });
}
const noter = (a, type, qte) => { a.mvts[type] = a.mvts[type] || { n: 0, q: 0 }; a.mvts[type].n++; a.mvts[type].q += Math.abs(qte); };
const stockBase = (a) => nb(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${a.id}' AND lg_EMPLACEMENT_ID = '1'`));

/* ---------- 2. livraison par l'ecran ---------- */
const BLS = [];
function preparerBl(n, quantites) {
  const BL = MQ + '-BL' + n, ORD = MQ + '-CMD' + n, REF = MQ + 'BL' + n;
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${ORD}', '${REF}', ${ART.length}, '${G}', u.lg_USER_ID, 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` SELECT '${BL}', '${REF}', NOW(), 1000, 0, 1000, '${ORD}', 'enable', NOW(), NOW(), u.lg_USER_ID FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + ART.map((a, i) => `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE,`
      + ' int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)'
      + ` SELECT '${BL}-D${i}', '${G}', f.lg_FAMILLE_ID, '${BL}', ${quantites[i]}, 0, 0, f.int_PRICE, f.int_PRICE, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable',`
      + ` NOW() + INTERVAL ${i} SECOND, NOW(), 0, 0, s.int_NUMBER_AVAILABLE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'`
      + ` WHERE f.lg_FAMILLE_ID = '${a.id}';`).join(''));
  BLS.push({ BL, ORD, REF });
  return BL;
}
async function entrerBl(p, BL) {
  await L.ouvrirEcran(p, 'bonlivraisonmanager');
  await p.waitForFunction((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', bl) >= 0; }, BL, { timeout: 120000 });
  const icone = await p.evaluate((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], v = g.getView();
    const n = v.getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', bl)); n.scrollIntoView();
    const img = n.querySelector('img.x-action-col-0'); img.id = img.id || ('e2e-detail-' + bl); return img.id; }, BL);
  await p.click('#' + icone);
  await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true), null, { timeout: 120000 });
  await p.waitForTimeout(1500);
  await vues.cliquer(p, '#btn_enterstock');
  if (await vues.attendreMessage(p, 'UNITÉS GRATUITES', 8000)) { await vues.repondre(p, 'yes'); }
  if (!await vues.attendreMessage(p, "Confirmer l'entrée en stock", 20000)) { throw new Error('confirmation de l\'entree absente : ' + await vues.texteMessage(p)); }
  await vues.repondre(p, 'yes');
  await p.waitForFunction(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0
    || Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /impression des entrées/.test(m.el.dom.textContent)), null, { timeout: 120000 }).catch(() => {});
  if (await p.evaluate(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0)) {
    await p.waitForFunction(() => /vc-tableau|vc-vide/.test(Ext.ComponentQuery.query('avoirsbonfenetre')[0].getEl().dom.innerHTML), null, { timeout: 60000 });
    await p.click('.vc-pied [data-action=fermer]');
  }
  if (await vues.attendreMessage(p, 'impression des entrées', 60000)) { await vues.repondre(p, 'no'); }
  if (await vues.attendreMessage(p, 'imprimer les étiquettes', 15000)) { await vues.repondre(p, 'no'); }
  await p.waitForTimeout(1500);
  return q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`);
}
async function livrer(p, n) {
  const quantites = ART.map(() => entre(15, 45));
  const BL = preparerBl(n, quantites);
  const statut = await entrerBl(p, BL);
  ok('Livraison ' + n + ' entree en stock par l\'ecran (BL de ' + ART.length + ' lignes, ' + quantites.reduce((s, x) => s + x, 0) + ' boites)', statut === 'is_Closed', 'statut ' + statut);
  ART.forEach((a, i) => { a.livre.entrees += quantites[i]; a.livre.stock += quantites[i]; noter(a, '01', quantites[i]); });
}

/* ---------- 3. activite ---------- */
const VENTES = []; // { id, montant, vendeur, type, annulee, lignes:[{a,q}] }
function choisirLignes(max) {
  const lignes = [];
  const n = entre(1, 3);
  for (let k = 0; k < n; k++) {
    const a = ART[entre(0, ART.length - 1)];
    if (lignes.some((l) => l.a === a)) { continue; }
    const qte = Math.min(entre(1, 3), a.livre.stock - (max ? 0 : 2));
    if (qte > 0) { lignes.push({ a, q: qte }); }
  }
  return lignes;
}
const sortir = (lignes) => lignes.forEach((l) => { l.a.livre.stock -= l.q; l.a.livre.ventes += l.q; noter(l.a, '02', l.q); });

(async () => {
  let sess = null;
  const debutMs = Date.now();
  try {
    ok('Precondition : ' + NB_ART + ' articles modeles simples d\'un meme grossiste', MODELES.length === NB_ART, MODELES.length + ' modeles, grossiste ' + G);
    if (MODELES.length !== NB_ART) { return; }
    A.ouvrirCaisse();
    A.parametre('FORCER_STOCK_VENTE', '0');
    ouvrir();
    const aZero = q(`SELECT COUNT(*) FROM t_famille_stock WHERE lg_FAMILLE_ID LIKE '${MQ}-%' AND int_NUMBER_AVAILABLE = 0`);
    const nbMvt = q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID LIKE '${MQ}-%'`);
    const nbFour = q(`SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID LIKE '${MQ}-%'`);
    ok('Ouverture : ' + ART.length + ' articles neufs a stock 0, avec leur fournisseur, sans aucun mouvement',
      aZero === String(ART.length) && nbFour === String(ART.length) && nbMvt === '0',
      'a stock 0 ' + aZero + ', fournisseurs ' + nbFour + ', mouvements ' + nbMvt + ' ; ' + ART.map((a) => a.cip + '=' + a.pu + ' F').join(' '));
    sess = await L.connecterEtOuvrirVente();
    const { p, api } = sess;
    const V = A.venteComptant(api);
    const VENDEURS = q("SELECT lg_USER_ID FROM t_user WHERE str_STATUT = 'enable' ORDER BY lg_USER_ID LIMIT 3").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    await livrer(p, 1);
    /* tiers payant et client assure d'essai (marque ZZAUDIT, retires par A.nettoyer) */
    const TP = A.tiersPayant('NO' + SUF, '1');
    const CL = await A.clientAssure(api, 'NO' + SUF, [{ tp: TP, taux: 70 }]);
    const VA = A.venteAssurance(api);
    let ecran = 0;
    for (let j = 1; j <= JOURS; j++) {
      for (let k = 0; k < VENTES_JOUR; k++) {
        const lignes = choisirLignes();
        if (!lignes.length) { continue; }
        const vendeur = VENDEURS[entre(0, VENDEURS.length - 1)];
        const assurance = alea() < 0.25;
        if (!assurance && ecran < VENTES_ECRAN && k === 0) {
          /* vente jouee a l'ecran : CIP tape (un scan par boite), montant recu tape, « TERMINER LA VENTE » */
          ecran++;
          const codes = lignes.flatMap((l) => Array(l.q).fill({ code: l.a.cip }));
          const r = await K.vendre(p, codes);
          const v = L.vente(r.id);
          const attendu = lignes.reduce((s, l) => s + l.q * l.a.pu, 0);
          ok('Jour ' + j + ', vente a l\'ecran ' + ecran + ' (' + lignes.map((l) => l.q + ' x ' + l.a.cip).join(', ') + ') : close, montant = ' + attendu + ' F',
            v.statut === 'is_Closed' && v.prix === attendu, 'statut ' + v.statut + ', prix ' + v.prix + ', cloture ' + JSON.stringify(r.cloture).slice(0, 120));
          if (v.statut === 'is_Closed') { sortir(lignes); VENTES.push({ id: r.id, montant: v.prix, vendeur: A.ADMIN, type: 'ecran', lignes }); }
          continue;
        }
        if (assurance) {
          const tps = [{ lien: CL.lien(TP), taux: 70, bon: MQ + '-' + j + '-' + k }];
          let id = null;
          for (const l of lignes) { id = await VA.ajouter(CL, tps, { id: l.a.id, pu: l.a.pu }, l.q, id); }
          const c = await VA.cloturer(CL, id, tps);
          if (c.success) { sortir(lignes); VENTES.push({ id, montant: lignes.reduce((s, l) => s + l.q * l.a.pu, 0), vendeur: A.ADMIN, type: 'assurance', lignes }); }
          else { ok('Jour ' + j + ', vente assurance close', false, JSON.stringify(c).slice(0, 200)); }
          continue;
        }
        let id = null;
        for (const l of lignes) { id = await V.ajouter({ id: l.a.id, pu: l.a.pu }, l.q, id); }
        const c = await V.cloturer(id, { vendeur });
        if (c.success) { sortir(lignes); VENTES.push({ id, montant: lignes.reduce((s, l) => s + l.q * l.a.pu, 0), vendeur, type: 'comptant', lignes }); }
        else { ok('Jour ' + j + ', vente au comptant close', false, JSON.stringify(c).slice(0, 200)); }
      }
      /* annulation d'une vente au comptant du jour */
      const annulable = VENTES.filter((v) => v.type === 'comptant' && !v.annulee);
      if (annulable.length) {
        const v = annulable[entre(0, annulable.length - 1)];
        const r = await api('GET', '../api/v1/vente/annulation/' + v.id);
        if (r.success) { v.annulee = true; v.lignes.forEach((l) => { l.a.livre.stock += l.q; l.a.livre.annulations += l.q; noter(l.a, '03', l.q); }); }
        else { ok('Jour ' + j + ', annulation acceptee', false, JSON.stringify(r).slice(0, 200)); }
      }
      if (j === Math.ceil(JOURS / 2)) { await livrer(p, 2); }
    }
    /* ajustements : un positif, un negatif */
    for (const [signe, type] of [[1, '08'], [-1, '07']]) {
      const a = ART[entre(0, ART.length - 1)];
      const qte = entre(1, 4);
      const c = await api('POST', '../api/v1/ajustement/creeation', { refParent: null, value: signe * qte, description: MQ + ' ajustement', refTwo: a.id,
        valueTwo: stockBase(a), valueFour: '1', zone: 'RAYON' });
      const id = c.data && c.data.lgAJUSTEMENTID;
      const f = id ? await api('PUT', '../api/v1/ajustement/' + id, { description: MQ + ' ajustement' }) : c;
      ok('Ajustement ' + (signe > 0 ? 'positif' : 'negatif') + ' de ' + qte + ' sur ' + a.cip + ' accepte', !!id && f.success !== false, JSON.stringify(f).slice(0, 160));
      if (id && f.success !== false) { a.livre.stock += signe * qte; a.livre[signe > 0 ? 'ajustPlus' : 'ajustMoins'] += qte; noter(a, type, qte); }
    }
    /* retour fournisseur sur la premiere livraison */
    {
      const a = ART[entre(0, ART.length - 1)];
      const qte = entre(1, 3);
      const MOTIF = q('SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1');
      const c = await api('POST', '../api/v1/retourfournisseur/new', { lgBONLIVRAISONID: BLS[0].REF, strCOMMENTAIRE: MQ + ' retour', items: [{ produitId: a.id, lgMOTIFRETOUR: MOTIF, intNUMBERRETURN: qte }] });
      const id = c.data && c.data.lgRETOURFRSID;
      const v = id ? await api('POST', '../api/v1/produit/validerretourfour', { ref: id, refTwo: '', description: MQ + ' retour' }) : c;
      ok('Retour fournisseur de ' + qte + ' boite(s) de ' + a.cip + ' valide', !!id && v.success === true, JSON.stringify(v).slice(0, 160));
      if (id && v.success === true) { a.livre.stock -= qte; a.livre.retours += qte; noter(a, '09', qte); }
    }
    /* saisie de perimes : seulement si aucune autre saisie n'est en cours dans l'emplacement (la cloture les prendrait) */
    {
      const autres = q("SELECT COUNT(*) FROM t_warehouse w JOIN t_user u ON u.lg_USER_ID = w.lg_USER_ID WHERE w.str_STATUT NOT IN ('enable', 'is_Closed', 'delete', 'disable') AND u.lg_EMPLACEMENT_ID = '1'");
      if (autres === '0') {
        const a = ART[entre(0, ART.length - 1)];
        const qte = entre(1, 2);
        const r = await api('POST', '../api/v1/gestionperime/add', { ref: a.id, value: qte, refTwo: MQ + 'LOT', refParent: q('SELECT CURDATE() - INTERVAL 1 DAY') });
        const c = r.success !== false ? await api('PUT', '../api/v1/gestionperime/close/' + MQ) : r;
        ok('Saisie de ' + qte + ' perime(s) de ' + a.cip + ' cloturee', r.success !== false && c.success !== false, JSON.stringify(r).slice(0, 120) + ' / ' + JSON.stringify(c).slice(0, 120));
        if (r.success !== false && c.success !== false) { a.livre.stock -= qte; a.livre.perimes += qte; noter(a, '11', qte); }
      } else {
        console.log('  (perimes non saisis : ' + autres + ' ligne(s) d\'une autre saisie en cours dans l\'emplacement)');
      }
    }

    /* ---------- 4. rapprochements ---------- */
    console.log('\nGrand livre de la nouvelle officine (' + VENTES.length + ' ventes, ' + VENTES.filter((v) => v.annulee).length + ' annulees) :');
    for (const a of ART) {
      const l = a.livre;
      console.log('  ' + a.cip + ' : entrees ' + l.entrees + ' - ventes ' + l.ventes + ' + annulations ' + l.annulations + ' + ajust ' + l.ajustPlus + ' - ajust ' + l.ajustMoins
        + ' - retours ' + l.retours + ' - perimes ' + l.perimes + ' = ' + l.stock);
      ok('Stock de ' + a.cip + ' en base = grand livre (' + l.stock + ')', stockBase(a) === l.stock, 'base ' + stockBase(a));
      const parType = {};
      q(`SELECT typeMvt, COUNT(*), SUM(ABS(qteMvt)) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${a.id}' GROUP BY typeMvt`).split(/\r?\n/).map((x) => x.trim()).filter(Boolean)
        .forEach((x) => { const [t, n, s] = x.split('\t').map((y) => y.trim()); parType[t] = { n: nb(n), q: nb(s) }; });
      const attendu = Object.keys(a.mvts).sort().map((t) => t + ':' + a.mvts[t].n + 'x' + a.mvts[t].q).join(' ');
      const lu = Object.keys(parType).sort().map((t) => t + ':' + parType[t].n + 'x' + parType[t].q).join(' ');
      ok('Mouvements de ' + a.cip + ' : nombre et quantite par type = grand livre', attendu === lu, 'attendu ' + attendu + ' ; base ' + lu);
      /* createdAt est a la seconde : deux mouvements d'une meme seconde sont remis dans l'ordre ou ils s'enchainent
         (debut de l'un = fin de l'autre) ; d'une seconde a l'autre, l'ordre de la base est garde */
      const lus = q(`SELECT CONCAT(createdAt, '|', qteDebut, '>', qteFinale) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${a.id}' ORDER BY createdAt, uuid`)
        .split(/\r?\n/).map((x) => x.trim()).filter(Boolean).map((x) => x.split('|'));
      const chaine = [];
      let cour = '0';
      for (let i = 0; i < lus.length;) {
        const seconde = lus.filter((x) => x[0] === lus[i][0]).map((x) => x[1]);
        i += seconde.length;
        while (seconde.length) {
          const k = Math.max(0, seconde.findIndex((x) => x.split('>')[0] === cour));
          const [m] = seconde.splice(k, 1);
          chaine.push(m);
          cour = m.split('>')[1];
        }
      }
      const rompue = chaine.some((x, i) => i > 0 && x.split('>')[0] !== chaine[i - 1].split('>')[1]);
      const dernier = chaine.length ? nb(chaine[chaine.length - 1].split('>')[1]) : 0;
      ok('Chaine des mouvements de ' + a.cip + ' : debut de chaque mouvement = fin du precedent, de 0 au stock final', chaine.length && chaine[0].split('>')[0] === '0' && !rompue && dernier === l.stock,
        chaine.join(' '));
    }
    /* sens de chaque mouvement neuf (entree, vente, annulation, ajustements, retour, perimes), avant le retrait */
    require('./sens-neuf').verifierSens(ok, debut, ART.map((a) => a.id), [...new Set(ART.flatMap((a) => Object.keys(a.mvts)))].sort(), undefined, { ventes: true });
    /* fiche article a l'ecran : stock affiche */
    await L.ouvrirEcran(p, 'famillemanager');
    await p.waitForTimeout(2000);
    for (const a of [ART[0], ART[Math.floor(ART.length / 2)], ART[ART.length - 1]]) {
      /* apres Entree, l'ecran reselectionne le champ 100 ms plus tard : un code retape avant perdrait ses premiers
         chiffres (« article introuvable » une fois sur trois ; jamais des 60 ms d'attente, mesure du 23/12) */
      await p.waitForTimeout(300);
      await vues.cliquer(p, 'famillemanager #rechecher');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(a.cip, { delay: 30 });
      await p.keyboard.press('Enter');
      await p.waitForFunction((c) => { const g = Ext.ComponentQuery.query('famillemanager{isVisible(true)}, famillemanager gridpanel{isVisible(true)}').filter((x) => x.columns && x.columns.some((k) => k.dataIndex === 'int_CIP'))[0]; return g && !g.getStore().isLoading() && g.getStore().getCount() > 0
        && g.getStore().getRange().some((r) => String(r.get('int_CIP')).trim() === c); }, a.cip, { timeout: 30000 }).catch(() => {});
      const affiche = await p.evaluate((c) => { const g = Ext.ComponentQuery.query('famillemanager{isVisible(true)}, famillemanager gridpanel{isVisible(true)}').filter((x) => x.columns && x.columns.some((k) => k.dataIndex === 'int_CIP'))[0];
        if (!g) { return { absent: 'aucune grille visible' }; }
        const r = g.getStore().getRange().find((x) => String(x.get('int_CIP')).trim() === c);
        if (!r) { return { absent: g.getStore().getCount() + ' ligne(s) : ' + g.getStore().getRange().slice(0, 3).map((x) => x.get('int_CIP')).join(', ') }; }
        const n = g.getView().getNode(r); return { texte: n ? n.innerText.replace(/\s+/g, ' ') : '', stock: r.get('int_NUMBER_AVAILABLE') }; }, a.cip);
      ok('Fiche article a l\'ecran, ' + a.cip + ' : stock affiche = grand livre (' + a.livre.stock + ')', !affiche.absent && Number(affiche.stock) === a.livre.stock,
        !affiche.absent ? 'stock de la ligne ' + affiche.stock + ' ; ligne « ' + affiche.texte.slice(0, 160) + ' »' : 'article introuvable a l\'ecran (' + affiche.absent + ')');
    }
    /* caisse */
    const closes = VENTES.filter((v) => !v.annulee);
    const caisse = closes.map((v) => ({ v, lu: q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(montant), 0)) FROM mvttransaction WHERE pkey = '${v.id}'`).split('|').map(Number) }));
    const ecarts = caisse.filter((x) => x.lu[0] !== 1 || x.lu[1] !== x.v.montant);
    ok('Caisse : chaque vente (' + closes.length + ') a une seule transaction, de son montant', ecarts.length === 0,
      ecarts.slice(0, 5).map((x) => x.v.id + ' attendu ' + x.v.montant + ' lu ' + x.lu.join('/')).join(' ; ') || 'total ' + closes.reduce((s, v) => s + v.montant, 0) + ' F');
    for (const u of [...new Set(VENTES.filter((v) => v.type === 'comptant').map((v) => v.vendeur))]) {
      const mes = VENTES.filter((v) => v.type === 'comptant' && v.vendeur === u);
      const lu = q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_USER_VENDEUR_ID = '" + u + "' AND lg_PREENREGISTREMENT_ID IN (" + mes.map((v) => "'" + v.id + "'").join(',') + ')');
      ok('Vendeur ' + u + ' : ses ' + mes.length + ' ventes au comptant portent son nom', Number(lu) === mes.length, lu + ' / ' + mes.length);
    }
    const assu = closes.filter((v) => v.type === 'assurance');
    const parts = assu.map((v) => ({ v, tp: nb(q(`SELECT IFNULL(SUM(int_PRICE), 0) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '${v.id}'`)),
      client: nb(q(`SELECT int_CUST_PART FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v.id}'`)) }));
    const pk = parts.filter((x) => x.tp !== Math.round(x.v.montant * 0.7) || x.tp + x.client !== x.v.montant);
    ok('Ventes assurance (' + assu.length + ') : part du tiers payant = 70 % de la base, part client = reste', assu.length > 0 && pk.length === 0,
      pk.slice(0, 5).map((x) => x.v.id + ' base ' + x.v.montant + ' tp ' + x.tp + ' client ' + x.client).join(' ; ') || parts.map((x) => x.v.montant + '=' + x.tp + '+' + x.client).join(' '));
    ok('Activite simulee', VENTES.length >= JOURS * 2, VENTES.length + ' ventes (' + VENTES.filter((v) => v.type === 'ecran').length + ' a l\'ecran, '
      + assu.length + ' assurance), ' + VENTES.filter((v) => v.annulee).length + ' annulees, 2 livraisons, en ' + Math.round((Date.now() - debutMs) / 1000) + ' s');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.slice(0, 3).join(' | '));
  } catch (e) {
    ok('Deroule sans erreur', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    if (process.env.CONSERVER === '1') {
      console.log('  CONSERVER=1 : nouvelle officine gardee (articles ' + MQ + '-xx, BL ' + BLS.map((b) => b.REF).join(', ') + ')');
    } else {
      retirer();
      A.nettoyer();
      ok('Nouvelle officine retiree (articles, livraisons, lots, mouvements, retours, perimes, ajustements)',
        q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${MQ}-%'`) === '0' && q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID LIKE '${MQ}-%'`) === '0');
    }
    process.exit(A.bilan() ? 1 : 0);
  }
})();

function retirer() {
  const f = `(SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_FAMILLE_ID LIKE '${MQ}-%')`;
  const bls = BLS.map((b) => "'" + b.BL + "'").join(',') || "'-'";
  const etapes = [
    `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur WHERE str_COMMENTAIRE = '${MQ} retour')`,
    `DELETE FROM t_retour_fournisseur WHERE str_COMMENTAIRE = '${MQ} retour'`,
    `CREATE TEMPORARY TABLE zz_aj AS SELECT DISTINCT lg_AJUSTEMENT_ID id FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN ${f}`,
    `DELETE FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID IN (SELECT id FROM zz_aj)`,
    `DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (SELECT id FROM zz_aj)`,
    `DELETE FROM t_warehousedetail WHERE lg_WAREHOUSE_ID IN (SELECT lg_WAREHOUSE_ID FROM t_warehouse WHERE lg_FAMILLE_ID IN ${f})`,
    `DELETE FROM t_etiquette WHERE lg_FAMILLE_ID IN ${f}`,
    `DELETE FROM t_warehouse WHERE lg_FAMILLE_ID IN ${f}`,
    `DELETE FROM t_lot WHERE lg_FAMILLE_ID IN ${f}`,
    `DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN ${f}`,
    `DELETE FROM mvttransaction WHERE pkey IN (${bls})`,
    `DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE entity_ref IN (${bls}))`,
    `DELETE FROM notification WHERE entity_ref IN (${bls})`,
    `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID IN (${bls})`,
    `DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID IN (${bls})`,
    `DELETE FROM t_order_detail WHERE lg_ORDER_ID LIKE '${MQ}-CMD%'`,
    `DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${MQ}-CMD%'`,
    `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${MQ}%'`,
    `DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ${f}`,
    `DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN ${f}`,
    `DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID IN ${f}`,
    `DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN ${f}`,
  ];
  /* les ventes et leurs mouvements sont retires d'abord par A.nettoyer() (appele apres) ; on retire ici le reste, puis
     les articles une fois leurs ventes parties */
  const sortie = require('child_process').spawnSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--force', ENV_E2E.BASE],
    { input: etapes.join(';\n') + ';', encoding: 'utf8' });
  (sortie.stderr || '').split(/\r?\n/).map((x) => x.trim()).filter((l) => /ERROR/.test(l) && !/doesn't exist|Unknown column/.test(l)).forEach((l) => console.log('  (retrait) ' + l.slice(0, 250)));
  /* toute autre table qui pointe vers les articles de la marque (statistiques, instantanes...) : seules leurs lignes
     a eux sont retirees */
  const filles = q(`SELECT CONCAT(TABLE_NAME, ' ', COLUMN_NAME) FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = DATABASE()`
    + " AND REFERENCED_TABLE_NAME = 't_famille' AND REFERENCED_COLUMN_NAME = 'lg_FAMILLE_ID'").split(/\r?\n/).map((x) => x.trim()).filter(Boolean)
    .map((x) => x.split(' ')).filter(([t]) => !/^t_famille$/.test(t));
  const fin = () => require('child_process').spawnSync('mariadb', [...ENV_E2E.MARIADB, '--force', ENV_E2E.BASE],
    { input: `DELETE FROM t_preenregistrement_detail WHERE lg_FAMILLE_ID IN ${f}; DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN ${f};`
      + filles.map(([t, c]) => ` DELETE FROM \`${t}\` WHERE \`${c}\` LIKE '${MQ}-%';`).join('')
      + ` DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN ${f}; DELETE FROM t_famille WHERE lg_FAMILLE_ID LIKE '${MQ}-%';`, encoding: 'utf8' });
  retirer.fin = fin;
}
const nettoyerOrigine = A.nettoyer;
A.nettoyer = function () { nettoyerOrigine(); if (retirer.fin) { retirer.fin(); } };
