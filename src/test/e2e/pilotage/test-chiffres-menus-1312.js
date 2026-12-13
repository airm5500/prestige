/* DEMANDE DU 12/12 (ferke, point 2) : fiabilité des chiffres des menus. Rapprochement écran = base, avec la règle
 * commune au reste du logiciel.
 *
 *  1. Tableau de bord, carte Valorisation, encart « Entrés il y a plus d'un mois, jamais vendus depuis » : une vente
 *     ANNULÉE ou NON CLÔTURÉE n'est pas une vente (règle des Articles dormants, du Pilotage et de tous les états :
 *     vente clôturée, non annulée). Avant correction, un produit dont la seule « vente » depuis son entrée est annulée
 *     ou en attente était compté « entré et vendu » au lieu de « dormant ».
 *  2. Pilotage, onglet Exploitation, tuile « En stock sans prix » : un ARTICLE sans prix d'achat ni prix de vente
 *     compte une fois. Avant correction, il comptait deux fois (somme des deux compteurs).
 *
 *  3. Décision de l'utilisateur du 13/12 (« actifs seuls ») : les compteurs du Pilotage ne prennent que les produits
 *     ACTIFS, comme la valeur du stock : onglet Stock (références en rupture, sous le seuil et « sans seuil paramétré »,
 *     stock négatif, stock dormant 12 mois), onglet Exploitation (stock négatif, « En stock sans seuil »), et les listes
 *     ouvertes au clic sur une tuile (même total que la tuile). Jeu : 4 produits désactivés (rupture, négatif, sous le
 *     seuil, sans seuil et dormant) et 2 actifs (rupture ; sans seuil et dormant).
 *
 * Jeu d'essai varié (produits ZZAUDIT-CHM-*) : dormant avec une vente annulée et une vente en attente, vendu pour de
 * bon, sans aucun des deux prix, sans prix d'achat seul, avec ses deux prix ; chaque chiffre est lu à l'écran après
 * « Actualiser » et comparé à la base (requête indépendante, même règle), puis au même chiffre sans le jeu d'essai
 * (écart attendu exact). Le test retire tout ce qu'il a créé.
 */
const C = require('../audits/commun');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = C;

const EMPL = '1';
const ID = (k) => 'ZZAUDIT-CHM-' + k;
const IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map((k) => "'" + ID(k) + "'").join(',');
const VENTES = ['ZZAUDIT-CHM-V1', 'ZZAUDIT-CHM-V2', 'ZZAUDIT-CHM-V3'];
const VIDS = VENTES.map((v) => "'" + v + "'").join(',');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function retirer() {
  exec(`DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (${VIDS}); DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${VIDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS});`);
}

/* regles de la base (independantes de l'ecran) */
const dormantsBase = () => q(`SELECT CONCAT_WS('|', COALESCE(SUM(x.v = 0), 0), COALESCE(SUM(CASE WHEN x.v = 0 THEN x.valeur ELSE 0 END), 0), COALESCE(SUM(x.v), 0)) FROM (`
  + ` SELECT s.int_NUMBER_AVAILABLE * f.int_PAF AS valeur, EXISTS (SELECT 1 FROM t_preenregistrement_detail d JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID`
  + `   WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND d.dt_CREATED >= f.dt_DATE_LAST_ENTREE) AS v`
  + ` FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.int_NUMBER_AVAILABLE > 0`
  + ` AND f.str_STATUT = 'enable' AND f.dt_DATE_LAST_ENTREE < CURDATE() - INTERVAL 1 MONTH) x`);
const sansPrixBase = () => Number(q(`SELECT COUNT(*) FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID`
  + ` WHERE s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.int_NUMBER_AVAILABLE > 0 AND (f.int_PAF IS NULL OR f.int_PAF = 0 OR f.int_PRICE IS NULL OR f.int_PRICE = 0)`));

/* compteurs du Pilotage, regle du 13/12 : produits actifs seulement (actifs = false : sans le filtre, pour le controle) */
const stockBase = (actifs) => {
  const f = actifs ? " AND f.str_STATUT = 'enable'" : '';
  const r = q(`SELECT CONCAT_WS('|', SUM(s.int_NUMBER_AVAILABLE = 0), SUM(s.int_NUMBER_AVAILABLE < 0),`
    + ` SUM(f.int_SEUIL_MIN > 0 AND s.int_NUMBER_AVAILABLE < f.int_SEUIL_MIN), SUM(f.int_SEUIL_MIN IS NULL OR f.int_SEUIL_MIN = 0),`
    + ` SUM(s.int_NUMBER_AVAILABLE > 0 AND (f.int_SEUIL_MIN IS NULL OR f.int_SEUIL_MIN = 0)), COUNT(*))`
    + ` FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE s.lg_EMPLACEMENT_ID = '${EMPL}'${f}`).split('|').map(Number);
  const d = q(`SELECT CONCAT_WS('|', COUNT(*), COALESCE(SUM(s.int_NUMBER_AVAILABLE * f.int_PAF), 0)) FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID`
    + ` WHERE s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.int_NUMBER_AVAILABLE > 0${f} AND NOT EXISTS (SELECT 1 FROM t_preenregistrement_detail d`
    + ` JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID WHERE d.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND p.str_STATUT = 'is_Closed'`
    + ` AND p.b_IS_CANCEL = 0 AND p.dt_UPDATED >= CURDATE() - INTERVAL 12 MONTH)`).split('|').map(Number);
  return { ruptures: r[0], negatifs: r[1], sousSeuil: r[2], sansSeuil: r[3], sansSeuilEnStock: r[4], lignes: r[5], dormantLignes: d[0], dormantValeur: d[1] };
};

(async () => {
  retirer();
  const sansJeu = { dormants: dormantsBase(), sansPrix: sansPrixBase() };
  const stock0 = stockBase(true);
  const modele = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  /* k : stock, PAF, prix, derniere entree (jours) */
  const jeu = [[1, 5, 100, 150, 60], [2, 4, 50, 80, 60], [3, 3, 0, 0, 5], [4, 2, 0, 90, 5], [5, 6, 30, 45, 5]];
  for (const [k, stock, paf, prix, jours] of jeu) {
    exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modele}';`
      + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${ID(k)}', int_CIP = 'ZZCHM${k}', int_EAN13 = NULL, str_NAME = 'ZZAUDIT CHM ${k}', str_DESCRIPTION = 'ZZAUDIT CHM ${k}',`
      + ` lg_FAMILLE_PARENT_ID = '${ID(k)}', str_STATUT = 'enable', int_PAF = ${paf}, int_PRICE = ${prix}, dt_DATE_LAST_ENTREE = NOW() - INTERVAL ${jours} DAY;`
      + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
      + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modele}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
      + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${ID(k)}-S', lg_FAMILLE_ID = '${ID(k)}', int_NUMBER = ${stock}, int_NUMBER_AVAILABLE = ${stock}, str_STATUT = 'enable';`
      + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`);
  }
  /* produits du point 3 : k, statut, stock, seuil (prix d'achat 40, de vente 60, entree il y a 400 jours, aucune vente) */
  for (const [k, statut, stock, seuil] of [[6, 'disable', 0, 2], [7, 'disable', -2, 2], [8, 'disable', 1, 5], [9, 'disable', 3, 0], [10, 'enable', 0, 2], [11, 'enable', 2, 0], [12, 'disable', 4, 'NULL'], [13, 'enable', 1, 'NULL']]) {
    exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modele}';`
      + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${ID(k)}', int_CIP = 'ZZCHM${k}', int_EAN13 = NULL, str_NAME = 'ZZAUDIT CHM ${k}', str_DESCRIPTION = 'ZZAUDIT CHM ${k}',`
      + ` lg_FAMILLE_PARENT_ID = '${ID(k)}', str_STATUT = '${statut}', int_PAF = 40, int_PRICE = 60, int_SEUIL_MIN = ${seuil}, dt_DATE_LAST_ENTREE = NOW() - INTERVAL 400 DAY;`
      + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
      + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modele}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
      + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${ID(k)}-S', lg_FAMILLE_ID = '${ID(k)}', int_NUMBER = ${stock}, int_NUMBER_AVAILABLE = ${stock}, str_STATUT = 'enable';`
      + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`);
  }
  /* ventes depuis l'entree : Z1 annulee (V1) et en attente (V2) ; Z2 cloturee (V3) */
  const venteModele = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 ORDER BY dt_UPDATED DESC LIMIT 1");
  const detailModele = q(`SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${venteModele}' LIMIT 1`);
  for (const [v, famille, statut, annule] of [[VENTES[0], ID(1), 'is_Closed', 1], [VENTES[1], ID(1), 'pending', 0], [VENTES[2], ID(2), 'is_Closed', 0]]) {
    exec(`CREATE TEMPORARY TABLE tmp_p SELECT * FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteModele}';`
      + ` UPDATE tmp_p SET lg_PREENREGISTREMENT_ID = '${v}', str_REF = '${v}', str_STATUT = '${statut}', b_IS_CANCEL = ${annule}, dt_CREATED = NOW() - INTERVAL 10 DAY, dt_UPDATED = NOW() - INTERVAL 10 DAY;`
      + ` INSERT INTO t_preenregistrement SELECT * FROM tmp_p; DROP TEMPORARY TABLE tmp_p;`
      + ` CREATE TEMPORARY TABLE tmp_d SELECT * FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID = '${detailModele}';`
      + ` UPDATE tmp_d SET lg_PREENREGISTREMENT_DETAIL_ID = '${v}-D', lg_PREENREGISTREMENT_ID = '${v}', lg_FAMILLE_ID = '${famille}', int_QUANTITY = 1, dt_CREATED = NOW() - INTERVAL 10 DAY, dt_UPDATED = NOW() - INTERVAL 10 DAY;`
      + ` INSERT INTO t_preenregistrement_detail SELECT * FROM tmp_d; DROP TEMPORARY TABLE tmp_d;`);
  }
  const avecJeu = { dormants: dormantsBase(), sansPrix: sansPrixBase() };
  const [d0, v0, s0] = sansJeu.dormants.split('|').map(Number);
  const [d1, v1, s1] = avecJeu.dormants.split('|').map(Number);
  ok('Jeu d\'essai : la base compte exactement Z1, Z11 et Z13 dormants (5 × 100 + 2 × 40 + 1 × 40 ; les désactivés n\'y sont pas), Z2 vendu, et 2 articles sans prix (Z3 sans aucun, Z4 sans PAF)',
    d1 === d0 + 3 && v1 === v0 + 620 && s1 === s0 + 1 && avecJeu.sansPrix === sansJeu.sansPrix + 2, JSON.stringify({ sansJeu, avecJeu }));

  const stockA = stockBase(true), stockT = stockBase(false);
  /* Z1..Z5 sont actifs (seuil du produit modele) : l'ecart actifs / tous vient des seuls produits desactives 6 a 9 */
  ok('Jeu d\'essai (point 3) : sans le filtre, les 4 produits désactivés feraient +1 rupture, +1 négatif, +1 sous le seuil, +1 sans seuil, +1 dormant (120 FCFA)',
    stockT.ruptures - stockA.ruptures >= 1 && stockT.negatifs - stockA.negatifs >= 1 && stockT.sousSeuil - stockA.sousSeuil >= 1
    && stockT.sansSeuilEnStock - stockA.sansSeuilEnStock >= 1 && stockT.dormantLignes - stockA.dormantLignes >= 1 && stockA.ruptures >= stock0.ruptures + 1,
    JSON.stringify({ stock0, stockA, stockT }));

  /* pourcentage des ruptures, meme format que le serveur (« 45,1 % ») : sur les lignes actives (regle du 13/12) */
  const pct = (n, d) => (n / d * 100).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' %';
  const pctActifs = pct(stockA.ruptures, stockA.lignes), pctTous = pct(stockA.ruptures, stockT.lignes);
  ok('Jeu d\'essai : le pourcentage des ruptures diffère selon qu\'on divise par les lignes actives ou par toutes les lignes, et les seuils vides (NULL) comptent comme « sans seuil »',
    pctActifs !== pctTous && stockA.sansSeuilEnStock >= stock0.sansSeuilEnStock + 2 && stockT.sansSeuilEnStock - stockA.sansSeuilEnStock >= 2, pctActifs + ' / ' + pctTous);

  let s = null;
  try {
    s = await C.connecter(ENV_E2E.LOGIN);
    const p = s.p;
    await p.setViewportSize({ width: 1366, height: 768 });
    /* ---- 1. tableau de bord ---- */
    await p.waitForFunction(() => window.testextjs && testextjs.view.tableaubord && Ext.ComponentQuery.query('tableaubord').length && document.querySelector('[data-carte="valorisation"] .tb-encart'), null, { timeout: 120000 });
    const attendreValo = p.waitForResponse((r) => /tableau-bord\/valorisation\?.*frais=1/.test(r.url()), { timeout: 120000 });
    await p.click('button[data-tb="actualiser"]');
    await attendreValo;
    await pause(1500);
    const encart = await p.evaluate(() => document.querySelector('[data-carte="valorisation"] .tb-encart').innerText.replace(/\s+/g, ' '));
    const nb = (re) => { const m = encart.match(re); return m ? Number(m[1].replace(/[^\d]/g, '')) : NaN; };
    /* valeur affichee abregee au-dela du million (« 11,7 M ») : comparee a la base arrondie de la meme facon */
    const mv = encart.match(/([\d\s  ,]+)(\s*M)? FCFA \(achat\)/);
    const valeurEcran = mv ? (mv[1].trim() + (mv[2] ? ' M' : '')).replace(/\s+/g, ' ') : '?';
    const [bd, bv, bs] = avecJeu.dormants.split('|').map(Number);
    /* meme format que la carte : millions a une decimale, a la francaise */
    const valeurBase = ((Math.round(bv / 1e5) / 10).toLocaleString('fr-FR') + ' M').replace(/\s+/g, ' ');
    const ecran = [nb(/([\d\s  ]+) produits/), valeurEcran, nb(/à comparer : ([\d\s  ]+) produits entrés et vendus/)].join('|');
    const attendu = [bd, valeurBase, bs].join('|');
    ok('1. Tableau de bord, produits dormants : écran = base (une vente annulée ou en attente n\'est pas une vente)', ecran === attendu, ecran + ' / base ' + attendu + ' — ' + encart);

    /* ---- 2. pilotage, onglet Exploitation ---- */
    const lib = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'pilotage', true); return n ? [n.parentNode.get('text'), n.get('text')] : null; });
    await require('../outils/vues').ouvrirMenu(p, lib[0], lib[1]);
    await p.waitForFunction(() => Ext.ComponentQuery.query('pilotage')[0], null, { timeout: 60000 });
    const ongletQualite = await p.evaluate(() => { const o = Ext.ComponentQuery.query('pilotage')[0].down('panel[cls~=pilotage-onglet-qualite]') || Ext.ComponentQuery.query('pilotage')[0].query('panel').find((x) => x.cle === 'qualite');
      return o && o.tab ? o.tab.getId() : null; });
    const attendreQualite = p.waitForResponse((r) => /pilotage\/onglet\/qualite/.test(r.url()), { timeout: 120000 });
    await p.click('#' + ongletQualite);
    const rep = await (await attendreQualite).json().catch(() => null);
    await pause(1500);
    const tuile = await p.evaluate(() => { const els = Array.from(document.querySelectorAll('.pilotage-onglet-qualite *')).filter((e) => e.children.length === 0 && /En stock sans prix/i.test(e.textContent));
      if (!els.length) { return null; } let n = els[0]; for (let i = 0; i < 5 && n && !/\d/.test(n.innerText.replace(/En stock sans prix/i, '')); i++) { n = n.parentElement; } return n ? n.innerText.replace(/\s+/g, ' ') : null; });
    const valeurTuile = tuile ? Number((tuile.replace(/En stock sans prix/i, '').match(/\d[\d  ]*/) || [''])[0].replace(/[^\d]/g, '')) : NaN;
    const valeurApi = rep && rep.tuiles ? (rep.tuiles.find((t) => t.cle === 'sansPrix') || {}).valeur : undefined;
    ok('2. Pilotage, « En stock sans prix » : écran = réponse = base, un article sans aucun prix compte une fois', valeurTuile === avecJeu.sansPrix && Number(valeurApi) === avecJeu.sansPrix,
      'écran ' + valeurTuile + ' (' + tuile + '), réponse ' + valeurApi + ', base ' + avecJeu.sansPrix);
    const valeurQualite = (cle) => rep && rep.tuiles ? Number((rep.tuiles.find((t) => t.cle === cle) || {}).valeur) : NaN;
    const ecranQualite = await p.evaluate(() => { const o = {}; document.querySelectorAll('.pilotage-onglet-qualite .pilotage-tuile[data-cle]').forEach((e) => { o[e.getAttribute('data-cle')] = e.innerText.replace(/\s+/g, ' '); }); return o; });
    /* premier nombre affiche apres le libelle, milliers separes par un point ou une espace fine (« 4.809 45,1 % » : 4809) */
    const chiffre = (t, libelle) => Number(((t || '').replace(libelle, '').match(/-?\d{1,3}(?:[.  ]\d{3})*(?!\d)/) || [''])[0].replace(/[^\d-]/g, ''));
    ok('3. Exploitation : « Stock négatif » et « En stock sans seuil » ne comptent que les produits actifs (écran = réponse = base)',
      valeurQualite('negatifs') === stockA.negatifs && valeurQualite('sansSeuil') === stockA.sansSeuilEnStock
      && chiffre(ecranQualite.negatifs, /Stock négatif/i) === stockA.negatifs && chiffre(ecranQualite.sansSeuil, /En stock sans seuil/i) === stockA.sansSeuilEnStock,
      'réponse ' + valeurQualite('negatifs') + ' / ' + valeurQualite('sansSeuil') + ' ; écran ' + JSON.stringify(ecranQualite) + ' ; base ' + JSON.stringify(stockA));

    /* ---- 3. pilotage, onglet Stock : tuiles et listes ---- */
    const ongletStock = await p.evaluate(() => { const o = Ext.ComponentQuery.query('pilotage')[0].down('panel[cls~=pilotage-onglet-stock]'); return o && o.tab ? o.tab.getId() : null; });
    const attendreStock = p.waitForResponse((r) => /pilotage\/onglet\/stock/.test(r.url()), { timeout: 120000 });
    await p.click('#' + ongletStock);
    const repStock = await (await attendreStock).json().catch(() => null);
    await pause(2000);
    const tuilesStock = await p.evaluate(() => { const o = {}; document.querySelectorAll('.pilotage-onglet-stock .pilotage-tuile[data-cle]').forEach((e) => { o[e.getAttribute('data-cle')] = e.innerText.replace(/\s+/g, ' '); }); return o; });
    const t = (cle) => (repStock && repStock.tuiles ? repStock.tuiles.find((x) => x.cle === cle) : null) || {};
    const sansSeuilSous = Number(((t('sousSeuil').sousTitre || '').match(/(\d[\d  .]*) article/) || ['', 'NaN'])[1].replace(/[^\d]/g, ''));
    const dormantRefs = Number(((t('dormant').sousTitre || '').match(/(\d[\d  .]*) référence/) || ['', 'NaN'])[1].replace(/[^\d]/g, ''));
    ok('3. Stock : ruptures, sous le seuil (et « sans seuil »), négatifs, dormant 12 mois : réponse = base, produits actifs seulement',
      Number(t('ruptures').valeur) === stockA.ruptures && Number(t('sousSeuil').valeur) === stockA.sousSeuil && sansSeuilSous === stockA.sansSeuil
      && Number(t('negatifs').valeur) === stockA.negatifs && dormantRefs === stockA.dormantLignes && Math.abs(Number(t('dormant').valeur) - stockA.dormantValeur) <= 1,
      JSON.stringify({ ruptures: t('ruptures').valeur, sousSeuil: t('sousSeuil').valeur, sansSeuil: sansSeuilSous, negatifs: t('negatifs').valeur, dormant: [dormantRefs, t('dormant').valeur] }) + ' / base ' + JSON.stringify(stockA));
    const sousTitreRuptures = (t('ruptures').sousTitre || '').replace(/\s+/g, ' ');
    ok('3. Stock : « % du stock » des ruptures calculé sur les seules lignes actives (réponse et écran)',
      sousTitreRuptures === pctActifs.replace(/\s+/g, ' ') + ' du stock' && (tuilesStock.ruptures || '').replace(/\s+/g, ' ').includes(pctActifs.replace(/\s+/g, ' ') + ' du stock'),
      'réponse « ' + sousTitreRuptures + ' », écran « ' + tuilesStock.ruptures + ' », attendu ' + pctActifs + ' (toutes lignes : ' + pctTous + ')');
    ok('3. Stock : les tuiles affichées portent les mêmes nombres que la réponse',
      chiffre(tuilesStock.ruptures, /Références en rupture/i) === stockA.ruptures && chiffre(tuilesStock.negatifs, /Stock négatif \(anomalie\)/i) === stockA.negatifs
      && chiffre(tuilesStock.sousSeuil, /Sous le seuil de réappro/i) === stockA.sousSeuil, JSON.stringify(tuilesStock));
    /* clic sur la tuile des ruptures : liste dans la page, total = tuile ; autres listes : meme lecture que l'ecran */
    await p.click('.pilotage-onglet-stock .pilotage-tuile[data-cle="ruptures"]');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('pilotage #listeStock')[0]; return g && g.isVisible() && /produit\(s\)/.test(g.title); }, null, { timeout: 60000 });
    const liste = await p.evaluate(() => { const g = Ext.ComponentQuery.query('pilotage #listeStock')[0]; return { titre: g.title, ids: g.getStore().getRange().map((r) => r.get('id')) }; });
    const api = (u) => p.evaluate(async (x) => (await fetch(x)).json(), u);
    const listes = {};
    for (const ty of ['ruptures', 'negatifs', 'sousSeuil', 'dormant']) { listes[ty] = await api('../api/v1/pilotage/stock/produits?type=' + ty + '&mois=12'); }
    const nbTitre = Number(((liste.titre || '').match(/— ([\d.  ]+) produit/) || ['', 'NaN'])[1].replace(/[^\d]/g, ''));
    const desactivesListes = ['ruptures', 'negatifs', 'sousSeuil', 'dormant'].map((ty) => (listes[ty].produits || []).filter((x) => x.statut !== 'enable').length);
    ok('3. Listes des tuiles : même total que la tuile (actifs seuls), aucun produit désactivé ; la liste des ruptures affichée a ce total',
      listes.ruptures.total === stockA.ruptures && listes.negatifs.total === stockA.negatifs && listes.sousSeuil.total === stockA.sousSeuil
      && listes.dormant.total === stockA.dormantLignes && Math.abs(listes.dormant.valeurAchat - stockA.dormantValeur) <= 1 && nbTitre === stockA.ruptures
      && desactivesListes.every((n) => n === 0) && !liste.ids.includes(ID(6)) && (stockA.ruptures > 200 || liste.ids.includes(ID(10))),
      JSON.stringify({ titre: liste.titre, totaux: ['ruptures', 'negatifs', 'sousSeuil', 'dormant'].map((ty) => listes[ty].total), desactivesListes, base: stockA }));
    ok('Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (s) { await s.b.close().catch(() => {}); }
    retirer();
    ok('Nettoyage : produits et ventes d\'essai retirés', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${VIDS})`) === '0' && dormantsBase() === sansJeu.dormants);
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
