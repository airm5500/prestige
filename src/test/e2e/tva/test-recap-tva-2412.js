/* RECAP TVA D'UNE ANNEE (plan du 24/12, point 8), par ANALYSE DE GESTION > Statistique sur TVA2, onglet « Récap TVA »,
 * et par ANALYSE DE GESTION > Statistiques sur TVA, bouton « Récap TVA ».
 *
 *  A. l'année choisie, « État annuel » : 12 mois et TOTAL ; chaque mois = onglet TVA sur la même période = base ;
 *     déductible = bons de livraison entrés en stock du mois (date de livraison) ; à payer = exigible − déductible ;
 *  B. « Par taux » (bouton à bascule) : lignes de l'onglet TVA de chaque mois, sous-totaux, totaux de l'année ;
 *     égal à « État annuel » mois par mois ; total de l'année par taux = onglet du 01/01 au 31/12 aux arrondis près
 *     (la somme des mois est retenue ; l'écart est affiché) ;
 *  C. PDF des deux présentations = écran, ligne par ligne ; délai plafonné ;
 *  D. année sans données ; année avec des bons seulement (à payer négatif, bon supprimé ignoré) ; mois à venir à 0 ;
 *  E. ergonomie à 1280 × 600 ; second écran ; années non valides.
 * Lecture seule, sauf deux bons de livraison d'essai (ZZE2E, 2019), retirés à la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, ouvrirEcran, cliquer } = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { fichierEdition } = require('../support/editions');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); };
const PLAFOND_ECRAN = Number(process.env.PLAFOND_ECRAN || 20000), PLAFOND_PDF = Number(process.env.PLAFOND_PDF || 25000);
const ANNEE = new Date().getFullYear();
const BL = 'ZZE2E-RECAP-TVA';
const retirer = () => q("DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '" + BL + "%'");
const fin = (a, m) => a + '-' + String(m).padStart(2, '0') + '-' + String(new Date(a, m, 0).getDate()).padStart(2, '0');
const debut = (a, m) => a + '-' + String(m).padStart(2, '0') + '-01';

/* sur plaque, le role du compte d'essai n'a pas le menu « Statistique sur TVA2 » : compte super administrateur d'essai */
const LOGIN = Number(q(`SELECT COUNT(*) FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID JOIN t_role_privelege rp ON rp.lg_ROLE_ID = ru.lg_ROLE_ID
  JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}' AND p.str_NAME = 'P_SM_TVASTATS'`)) ? ENV_E2E.LOGIN : ENV_E2E.LOGIN_SUPPORT;
(async () => {
  retirer();
  const user = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + LOGIN + "'");
  const empl = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + user + "'");
  q("INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID) VALUES"
    + " ('" + BL + "-1', 'ZZE2E1', '2019-05-31 00:00:00', 1000, 12345, 13345, 'is_Closed', NOW(), NOW(), '" + user + "'),"
    + " ('" + BL + "-2', 'ZZE2E2', '2019-05-12 00:00:00', 1000, 999, 1999, 'enable', NOW(), NOW(), '" + user + "')");
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const p = await ctx.newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  const api = (u) => p.evaluate(async (x) => { const r = await fetch(x); const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { brut: t.slice(0, 200) }; } j.http = r.status; return j; }, u);
  const lire = () => p.evaluate(() => { const r = Ext.ComponentQuery.query('recaptva').filter((x) => x.isVisible(true))[0];
    const d = (s) => s.getRange().map((x) => Object.assign({}, x.raw || x.data));
    return { etat: d(r.storeEtat), taux: d(r.storeTaux), actif: r.getLayout().getActiveItem().itemId, vide: r.down('#recapVide').isVisible(),
      texte: r.getLayout().getActiveItem().getView().getEl().dom.innerText }; });
  const choisirAnnee = async (a) => {
    const t0 = Date.now();
    const id = await p.evaluate(() => Ext.ComponentQuery.query('recaptva #recapAnnee').filter((x) => x.isVisible(true))[0].getId());
    await p.click('#' + id + ' .x-form-trigger');
    await Promise.all([p.waitForResponse((r) => new RegExp('recap-annuel\\?.*annee=' + a).test(r.url()), { timeout: 120000 }),
      p.locator('.x-boundlist-item:visible').getByText(String(a), { exact: true }).click()]);
    await p.waitForFunction(() => { const r = Ext.ComponentQuery.query('recaptva').filter((x) => x.isVisible(true))[0]; return r.storeEtat.getCount() === 13 && !r.getEl().isMasked(); }, null, { timeout: 60000 });
    return Date.now() - t0;
  };
  const pdf = async () => {
    const t0 = Date.now();
    const [r] = await Promise.all([p.waitForResponse((x) => /recap-annuel\/print/.test(x.url()), { timeout: 120000 }), cliquer(p, 'recaptva #recapImprimer')]);
    const j = await r.json();
    /* fichier relu sur le disque : hors du domaine principal, l'edition est ecrite dans le dossier configure du poste */
    const corps = fs.readFileSync(fichierEdition(j.msg));
    const ms = Date.now() - t0;
    const f = path.join(ENV_E2E.TMP, 'e2e-recap-' + process.pid + '.pdf'); fs.writeFileSync(f, corps);
    if (process.env.GARDER_PDF) { fs.copyFileSync(f, path.join(process.env.GARDER_PDF, path.basename(j.msg).replace(/_?\d.*$/, '') + '-' + process.pid + '.pdf')); }
    const texte = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', f, '-'], { encoding: 'utf8' }); fs.unlinkSync(f);
    await p.waitForTimeout(400);
    for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
    /* « 1 234 » et « 1 234 » (espaces insécables) : chiffres recollés, colonnes séparées par deux espaces ou plus */
    return { ms, texte, lignes: texte.split('\n').map((l) => l.replace(/ | /g, ' ').replace(/(\d) (?=\d{3}(?!\d))/g, '$1').trim().replace(/\s+/g, ' ')) };
  };
  const parMois = async (a) => { const v = [];
    for (let m = 1; m <= 12; m++) {
      const futur = new Date(a, m - 1, 1) > new Date();
      const d = futur ? [] : (await api('../api/v3/tvas?typeVente=TOUT&dtStart=' + debut(a, m) + '&dtEnd=' + fin(a, m))).data;
      v.push(d.map((x) => ({ taux: x.TAUX, ht: x['Total HT'], tva: x['Total TVA'], ttc: x['Total TTC'] })).sort((x, y) => x.taux - y.taux));
    } return v; };
  const somme = (l, k) => l.reduce((s, x) => s + x[k], 0);
  const verifier = async (a) => {
    const e = await lire();
    const onglet = await parMois(a);
    const mauvais = [];
    onglet.forEach((d, i) => { const l = e.etat[i];
      const ex = somme(d.filter((x) => x.taux === 0), 'ht'), tax = somme(d.filter((x) => x.taux > 0), 'ht'), z = somme(d, 'tva');
      if (l.ht !== ex + tax || l.exonere !== ex || l.taxable !== tax || l.exigible !== z) { mauvais.push(JSON.stringify([l, ex, tax, z])); } });
    ok('A. ' + a + ' : HT, exonéré, taxable et exigible de chaque mois = onglet TVA du même mois', e.etat.length === 13 && mauvais.length === 0 && (a === 2019 || e.etat[12].ht > 0), mauvais[0] || JSON.stringify(e.etat[12]));
    const blBase = {};
    q("SELECT MONTH(b.dt_DATE_LIVRAISON), SUM(b.int_TVA) FROM t_bon_livraison b, t_user u WHERE u.lg_USER_ID = b.lg_USER_ID AND u.lg_EMPLACEMENT_ID = '" + empl + "' AND b.str_STATUT = 'is_Closed' AND YEAR(b.dt_DATE_LIVRAISON) = " + a + ' GROUP BY 1')
      .split(/\r?\n/).filter(Boolean).forEach((l) => { const [m, t] = l.split('\t'); blBase[m] = Number(t); });
    ok('A. ' + a + ' : déductible = TVA des bons entrés en stock, à payer = exigible − déductible (négatif gardé)',
      e.etat.slice(0, 12).every((l) => l.deductible === (blBase[l.mois] || 0)) && e.etat.every((l) => l.tvaAPayer === l.exigible - l.deductible), JSON.stringify(e.etat.map((l) => [l.exigible, l.deductible, l.tvaAPayer])));
    /* base : TTC des lignes comptées par mois et par taux (hors dépôt d'extension, ventes exclues et importées) */
    const reglages = q("SELECT COUNT(*) FROM mvttransaction WHERE (flag IS TRUE OR flag_id IS NOT NULL) AND YEAR(mvtdate) = " + a) === '0';
    const ttcBase = q('SELECT MONTH(p.dt_UPDATED), d.valeurTva, SUM(d.int_PRICE) FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID'
      + " WHERE p.str_STATUT = 'is_Closed' AND p.imported = 0 AND p.lg_TYPE_VENTE_ID <> '5' AND d.bool_ACCOUNT AND u.lg_EMPLACEMENT_ID = '" + empl + "' AND p.dt_UPDATED >= '" + a + "-01-01' AND p.dt_UPDATED < '" + (a + 1) + "-01-01'"
      + ' AND EXISTS (SELECT 1 FROM mvttransaction m WHERE m.pkey = p.lg_PREENREGISTREMENT_ID) AND NOT EXISTS (SELECT 1 FROM vente_exclu v WHERE v.preenregistrement_id = p.lg_PREENREGISTREMENT_ID) GROUP BY 1, 2 ORDER BY 1, 2').split(/\r?\n/).filter(Boolean).map((l) => l.split('\t').map(Number).join('/'));
    const ttcEcran = e.taux.filter((l) => l.type === 'TAUX').map((l) => [l.mois, l.taux, l.montantTtc].join('/'));
    const memes = ttcBase.join('|') === ttcEcran.join('|');
    /* des UG ou des montants retirés par paramètre expliqueraient un écart au taux 0 : seuls 9 et 18 sont alors exigés */
    const sansZero = (l) => l.filter((x) => x.split('/')[1] !== '0').join('|');
    ok('A. ' + a + ' : TTC par mois et par taux = base' + (memes ? '' : ' (taux 9 et 18 ; le taux 0 suit les paramètres UG / montants retirés)'), memes || (sansZero(ttcBase) === sansZero(ttcEcran)), JSON.stringify({ reglages, memes, base: ttcBase.slice(0, 4), ecran: ttcEcran.slice(0, 4) }));
    /* B */
    const tauxMauvais = [];
    onglet.forEach((d, i) => { const l = e.taux.filter((x) => x.type === 'TAUX' && x.mois === i + 1);
      if (l.length !== d.length || l.some((x, k) => x.taux !== d[k].taux || x.montantHt !== d[k].ht || x.montantTva !== d[k].tva || x.montantTtc !== d[k].ttc)) { tauxMauvais.push(i + 1); }
      const st = e.taux.filter((x) => x.type === 'SOUS_TOTAL' && x.mois === i + 1)[0];
      if (d.length ? !st || st.montantHt !== e.etat[i].ht || st.montantTva !== e.etat[i].exigible || st.montantTtc !== st.montantHt + st.montantTva : !!st) { tauxMauvais.push('sous-total ' + (i + 1)); } });
    ok('B. ' + a + ' : « Par taux » = onglet TVA ligne par ligne ; sous-totaux = « État annuel »', tauxMauvais.length === 0, tauxMauvais.join(','));
    const tot = e.taux.filter((x) => x.type === 'TOTAL_TAUX'), gen = e.taux.filter((x) => x.type === 'TOTAL')[0];
    ok('B. ' + a + ' : totaux par taux = somme des mois ; total général = somme des taux = TOTAL de l\'état annuel',
      tot.every((t) => ['montantHt', 'montantTva', 'montantTtc'].every((k) => t[k] === somme(e.taux.filter((x) => x.type === 'TAUX' && x.taux === t.taux), k)))
      && ['montantHt', 'montantTva', 'montantTtc'].every((k) => gen[k] === somme(tot, k)) && gen.montantHt === e.etat[12].ht && gen.montantTva === e.etat[12].exigible, JSON.stringify([tot, gen]));
    const an = (await api('../api/v3/tvas?typeVente=TOUT&dtStart=' + a + '-01-01&dtEnd=' + a + '-12-31')).data;
    const ecarts = tot.map((t) => { const x = an.filter((y) => y.TAUX === t.taux)[0] || {}; return { taux: t.taux, ht: t.montantHt - x['Total HT'], tva: t.montantTva - x['Total TVA'], ttc: t.montantTtc - x['Total TTC'] }; });
    ok('B. ' + a + ' : total annuel par taux = onglet TVA du 01/01 au 31/12 (TTC égal, HT et TVA à 12 F près : arrondi de chaque mois)',
      an.length === tot.length && ecarts.every((x) => x.ttc === 0 && Math.abs(x.ht) <= 12 && x.ht === -x.tva), 'écarts somme des mois − année : ' + JSON.stringify(ecarts));
    return e;
  };
  const nb = (v) => String(v);
  const controlerPdf = async (a, e, taux) => {
    const d = await pdf();
    const attendues = taux ? e.taux.map((l) => l.type === 'MOIS' ? l.libelle : [l.type === 'TAUX' ? l.libelle + ' %' : l.libelle, nb(l.montantHt), nb(l.montantTva), nb(l.montantTtc)].join(' '))
      : e.etat.map((l) => [l.libelle, l.ht, l.exonere, l.taxable, l.exigible, l.deductible, l.tvaAPayer].join(' '));
    /* pdftotext colle parfois « 0 % » en « 0% » */
    d.lignes = d.lignes.map((l) => l.replace(/(\d) ?%/g, '$1 %'));
    let rang = -1; const manque = attendues.filter((l) => { const i = d.lignes.indexOf(l, rang + 1); if (i < 0) { return true; } rang = i; return false; });
    ok('C. ' + a + ', PDF « ' + (taux ? 'Par taux' : 'État annuel') + ' » = écran, ligne par ligne et dans l\'ordre', manque.length === 0, JSON.stringify({ manque: manque.slice(0, 3), lu: d.lignes.filter(Boolean).slice(0, 12) }));
    ok('C. ' + a + ', titre, officine et ' + (taux ? 'colonnes de l\'onglet TVA' : 'note des retours') + ' sur le PDF', d.texte.includes(String(a)) && d.texte.replace(/\s+/g, ' ').includes(q('SELECT str_NOM_ABREGE FROM t_officine LIMIT 1').replace(/\s+/g, ' '))
      && (taux ? /TAUX\s+Total H\.T\s+Total TVA\s+Total TTC/.test(d.texte) : /ETAT\s+ANNUEL\s+DES\s+TAXES/.test(d.texte) && /Retours fournisseurs non déduits/.test(d.texte)));
    ok('C. ' + a + ', délai du PDF « ' + (taux ? 'Par taux' : 'État annuel') + ' » sous ' + PLAFOND_PDF + ' ms', d.ms <= PLAFOND_PDF, d.ms + ' ms');
  };
  const visibles = () => p.evaluate(() => { const r = Ext.ComponentQuery.query('recaptva').filter((x) => x.isVisible(true))[0]; const g = r.getLayout().getActiveItem();
    const b = (c) => { const x = (c.getEl ? c.getEl().dom : c).getBoundingClientRect(); return [Math.round(x.right), Math.round(x.bottom)]; };
    const v = g.getView().getEl().dom;
    const cols = g.query('gridcolumn').filter((c) => !c.items || !c.items.length).map((c) => Math.round(c.getEl().dom.getBoundingClientRect().right));
    const teinte = (i) => { const e = r.down(i).getEl(); return getComputedStyle(e.dom).backgroundColor + ' ' + getComputedStyle(e.down('.x-btn-inner').dom).color; };
    const hauteurs = Array.from(v.querySelectorAll('tr.x-grid-row')).slice(0, 5).map((t) => new Set(Array.from(t.children).map((c) => (c.firstElementChild || c).getBoundingClientRect().height)).size);
    return { etat: teinte('#recapEtat'), taux: teinte('#recapTaux'), hauteurs, outils: r.query('toolbar button, toolbar combobox').map(b), note: b(r.down('#recapNote')), grille: b(g), cols: Math.max.apply(null, cols), defilement: v.scrollHeight <= v.clientHeight || /auto|scroll/.test(getComputedStyle(v).overflowY),
      periode: Ext.ComponentQuery.query('tvastat #barrePeriode').some((x) => x.isVisible(true)) }; });
  /* toute la largeur est occupee, la presentation affichee se distingue, les cases d'une ligne ont la meme hauteur */
  const soigne = (x, actif, autre) => x.cols >= x.grille[0] - 40 && x[actif] !== x[autre] && /rgb\(31, 59, 90\) rgb\(255, 255, 255\)/.test(x[actif]) && x.hauteurs.every((h) => h === 1);
  try {
    /* pastille « gels / lentes » affichee comme en officine, quel que soit le reglage de la base ; aucun releve envoye */
    await p.route(/\/support\/sonde-gels(\/etat)?(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"actif":true,"success":true}' }));
    await connexion(p, LOGIN, 'e2etest');
    await ouvrirMenu(p, 'ANALYSE DE GESTION', 'Statistique sur TVA2');
    await p.waitForFunction(() => Ext.ComponentQuery.query('tvastat #tvaGrid')[0], null, { timeout: 60000 });
    const t0 = Date.now();
    await p.locator('.x-tab:visible').getByText('Récap TVA', { exact: true }).click();
    await p.waitForFunction(() => { const r = Ext.ComponentQuery.query('recaptva')[0]; return r && r.storeEtat.getCount() === 13 && !r.getEl().isMasked(); }, null, { timeout: 120000 });
    const premier = Date.now() - t0;
    ok('Ouverture : année en cours (' + ANNEE + ') chargée en « État annuel », délai sous ' + PLAFOND_ECRAN + ' ms', (await lire()).actif === 'recapGrilleEtat' && premier <= PLAFOND_ECRAN, premier + ' ms');
    let v = await visibles();
    ok('E. 1280 × 600 : outils, note et toutes les colonnes visibles, barre de période masquée', v.outils.every((x) => x[0] <= 1280 && x[1] <= 600) && v.note[1] <= 600 && v.cols <= 1280 && v.defilement && !v.periode, JSON.stringify(v));
    await ENV_E2E.capture(p, 'recap-etat').catch(() => {});
    /* la pastille « gels / lentes » (coin gauche du bas) ne cache pas le debut de la note */
    const cache = await p.evaluate(() => { const n = Ext.ComponentQuery.query('recaptva #recapNote').filter((x) => x.isVisible(true))[0].getEl().dom, s = document.getElementById('sondeGelsPastille');
      const g = document.createRange(); g.selectNodeContents(n); const t = g.getBoundingClientRect(), z = s && s.getBoundingClientRect();
      return { pastille: !!z && z.width > 0, texte: [t.left, t.top, t.right, t.bottom], z: z && [z.left, z.top, z.right, z.bottom], libre: !z || !z.width || t.left >= z.right || t.bottom <= z.top }; });
    ok('E. 1280 × 600 : la note se lit en entier, à côté de la pastille « gels / lentes »', cache.pastille && cache.libre && cache.texte[2] <= 1280, JSON.stringify(cache));
    let e = await verifier(ANNEE);
    await controlerPdf(ANNEE, e, false);
    await cliquer(p, 'recaptva #recapTaux'); await p.waitForTimeout(500);
    e = await lire();
    ok('B. bouton « Par taux » : présentation changée sans nouveau calcul, lignes lisibles', e.actif === 'recapGrilleTaux' && /18 %/.test(e.texte) && /Total JANVIER/.test(e.texte), e.texte.slice(0, 200));
    v = await visibles();
    ok('E. « Par taux » à 1280 × 600 : colonnes visibles, pleine largeur, bouton actif distinct, liste défilante', soigne(v, 'taux', 'etat') && v.cols <= 1280 && v.defilement && v.note[1] <= 600, JSON.stringify(v));
    await ENV_E2E.capture(p, 'recap-taux').catch(() => {});
    await controlerPdf(ANNEE, e, true);
    for (const a of [ANNEE - 1, ANNEE - 2]) {
      const ms = await choisirAnnee(a);
      ok('A. année ' + a + ' choisie dans la liste, délai sous ' + PLAFOND_ECRAN + ' ms, présentation gardée', ms <= PLAFOND_ECRAN && (await lire()).actif === 'recapGrilleTaux', ms + ' ms');
      e = await verifier(a);
      if (a === ANNEE - 1) { await controlerPdf(a, e, true); await cliquer(p, 'recaptva #recapEtat'); await p.waitForTimeout(300); await controlerPdf(a, e, false); await cliquer(p, 'recaptva #recapTaux'); }
    }
    await cliquer(p, 'recaptva #recapEtat');
    /* D */
    await choisirAnnee(2018);
    e = await lire();
    const attendu18 = q("SELECT (SELECT COUNT(*) FROM t_preenregistrement WHERE YEAR(dt_UPDATED) = 2018 AND str_STATUT = 'is_Closed') + (SELECT COUNT(*) FROM t_bon_livraison WHERE YEAR(dt_DATE_LIVRAISON) = 2018)");
    ok('D. année sans données : 12 mois et total à 0, message affiché', attendu18 === '0' && e.vide && e.etat.length === 13 && e.etat.every((l) => l.ht === 0 && l.tvaAPayer === 0), JSON.stringify(e.etat[12]));
    await controlerPdf(2018, e, false);
    await choisirAnnee(2019);
    e = await lire();
    ok('D. bons sans vente : mai déductible 12 345 (bon non entré ignoré), à payer −12 345, pas de message « aucune »',
      e.etat[4].deductible === 12345 && e.etat[4].tvaAPayer === -12345 && e.etat[12].tvaAPayer === -12345 && !e.vide && /-12/.test(e.texte), JSON.stringify([e.etat[4], e.vide]));
    await controlerPdf(2019, e, false);
    /* bon modifié pendant que l'écran est affiché (demande du 26/12) : le PDF reprend les chiffres de l'écran, sans
       recalcul ; « Actualiser » compte la nouvelle valeur, à l'écran puis sur le PDF */
    q("UPDATE t_bon_livraison SET int_TVA = 12400 WHERE int_TVA = 12345 AND YEAR(dt_DATE_LIVRAISON) = 2019 AND lg_BON_LIVRAISON_ID LIKE 'ZZE2E%'");
    const neuf = await pdf();
    const garde = (await lire()).etat[4].deductible;
    await cliquer(p, 'recaptva #recapActualiser');
    const suivi = await p.waitForFunction(() => Ext.ComponentQuery.query('recaptva')[0].storeEtat.getAt(4).get('deductible') === 12400, null, { timeout: 15000 }).then(() => true).catch(() => false);
    const apres = await pdf();
    ok('C. donnée changée entre l\'affichage et l\'impression : le PDF garde le montant de l\'écran', neuf.lignes.some((l) => /^MAI 0 0 0 0 12345 -12345$/.test(l)) && garde === 12345, neuf.lignes.filter((l) => /^MAI/.test(l)).join());
    ok('C. « Actualiser » : écran puis PDF à la nouvelle valeur', suivi && apres.lignes.some((l) => /^MAI 0 0 0 0 12400 -12400$/.test(l)), apres.lignes.filter((l) => /^MAI/.test(l)).join());
    const futurs = await lire();
    ok('E. années non valides : refus lisible', (await Promise.all(['abc', '1990', ANNEE + 1].map((a) => api('../api/v3/tvas/recap-annuel?annee=' + a)))).every((r) => r.http === 200 && r.success === false), futurs.actif);
    /* l'onglet existant, comme l'utilisateur : un mois saisi, comparé au récap */
    await p.locator('.x-tab:visible').getByText('Résultat par TVA', { exact: true }).click();
    ok('E. retour à l\'onglet TVA : la barre de période revient', await p.evaluate(() => Ext.ComponentQuery.query('tvastat #barrePeriode')[0].isVisible(true)));
    const mois = 3;
    await p.evaluate(([d, f]) => { const t = Ext.ComponentQuery.query('tvastat')[0]; t.down('#dtStart').setValue(new Date(d + 'T00:00')); t.down('#dtEnd').setValue(new Date(f + 'T00:00')); }, [debut(ANNEE - 1, mois), fin(ANNEE - 1, mois)]);
    await Promise.all([p.waitForResponse((r) => /v3\/tvas/.test(r.url()) && r.url().includes(debut(ANNEE - 1, mois)), { timeout: 60000 }), cliquer(p, 'tvastat #rechercher')]);
    await p.waitForTimeout(700);
    const onglet = await p.evaluate(() => Ext.ComponentQuery.query('tvastat #tvaGrid')[0].getStore().getRange().map((r) => [r.get('TAUX'), r.get('Total HT'), r.get('Total TVA'), r.get('Total TTC')].join('/')).sort());
    const recap = (await api('../api/v3/tvas/recap-annuel?annee=' + (ANNEE - 1))).parTaux.filter((l) => l.type === 'TAUX' && l.mois === mois).map((l) => [l.taux, l.montantHt, l.montantTva, l.montantTtc].join('/')).sort();
    ok('A. mars ' + (ANNEE - 1) + ' affiché dans l\'onglet TVA = récap', onglet.length > 0 && onglet.join('|') === recap.join('|'), JSON.stringify([onglet, recap]));
    /* second écran : Statistiques sur TVA */
    await ouvrirEcran(p, 'ANALYSE DE GESTION', 'Statistiques sur TVA', 'statistiqueTVA');
    await p.waitForFunction(() => Ext.ComponentQuery.query('statistiqueTVA')[0], null, { timeout: 60000 });
    await cliquer(p, 'statistiqueTVA #voirRecapTva');
    await p.waitForFunction(() => { const r = Ext.ComponentQuery.query('statistiqueTVA recaptva')[0]; return r && r.storeEtat.getCount() === 13 && !r.getEl().isMasked(); }, null, { timeout: 120000 });
    v = await visibles();
    const barre = () => p.evaluate(() => Ext.ComponentQuery.query('statistiqueTVA > toolbar')[0].query('datefield, button').filter((c) => c.isVisible(true)).map((c) => c.text || c.id));
    const b1 = await barre();
    ok('E. écran « Statistiques sur TVA » : récap affiché, commandes de période cachées, tout visible à 1280 × 600', soigne(v, 'etat', 'taux') && b1.join() === 'Voir tableau,Voir graphes,Récap TVA' && v.outils.every((x) => x[0] <= 1280 && x[1] <= 600) && v.cols <= 1280 && v.defilement, JSON.stringify([b1, v]));
    await ENV_E2E.capture(p, 'recap-statistiques').catch(() => {});
    e = await lire();
    const attenduApi = await api('../api/v3/tvas/recap-annuel?annee=' + ANNEE);
    ok('E. mêmes chiffres dans les deux écrans', JSON.stringify(e.etat[12]) === JSON.stringify(attenduApi.total));
    await p.locator('.x-btn:visible').getByText('Voir tableau', { exact: true }).click();
    ok('E. « Voir tableau » : le tableau et ses commandes reviennent', (await barre()).length === 7 && await p.evaluate(() => Ext.getCmp('tvaGrid').isVisible(true)), (await barre()).join());
    /* mesure seulement : l'ancien tableau de cet écran vient d'une page JSP qui a son propre calcul */
    const jsp = await api('../webservices/Report/statistictva/ws_data.jsp?dt_start_vente=' + debut(ANNEE - 1, mois) + '&dt_end_vente=' + fin(ANNEE - 1, mois));
    console.log('INFO  ancien tableau (JSP), mars ' + (ANNEE - 1) + ' : ' + JSON.stringify(jsp).slice(0, 500));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await ENV_E2E.capture(p, 'recap-fin').catch(() => {});
    await b.close();
    retirer();
    ok('Bons d\'essai retirés', q("SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '" + BL + "%'") === '0');
    const ko = res.filter((r) => !r).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
