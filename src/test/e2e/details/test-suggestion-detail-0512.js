/* GESTION DES DETAILS, LOT 4 (05/12/2026) : ONGLET « SUGGESTION DÉTAIL » DU MENU DÉTAILS, PAR L'ÉCRAN.
 *
 * Cahier, 10.1 a 10.5 ; decisions du 04/12 : stock lu sur l'emplacement de l'utilisateur, aucun droit propre, un
 * stock negatif ou un lien rompu est une anomalie signalee, jamais masquee (Q5, proposition a).
 * Tout passe par les clics, a 1280×600 ; la base sert a preparer et a verifier.
 * Jeu d'essai (39 details de laborex_v1_db, remis a l'identique a la fin) :
 *  - 30 details « courants » : seuil = stock + 0 a 60 (tirage a graine fixe), stocks et contenances reels ;
 *  - A 20/3/10/5 -> 2 boites, 23 u (10.4) ; B 20/3/10/1 -> 1 boite, 13 u, alerte (10.5) ; C 20/3/10/0 -> aucune
 *    boite, impossible ; D stock = seuil -> 1 boite ; E stock > seuil -> absent ; F seuil 0 -> absent ;
 *  - anomalies : G stock detail -2, H contenance 1, I boite desactivee, L stock boite -1 (Q5, option a confirmee le 06/12 :
 *    un stock negatif est signale, jamais compte comme 0) ;
 *  - Q12 (05/12, stock apres strictement au-dessus du seuil) : J 20/10/10/5 -> 2 boites, 30 u (et non 1 boite, 20 u) ;
 *    K 20/10/10/1 -> 1 boite sur 2 necessaires, 20 u = seuil, alerte.
 *  1. onglet « Suggestion détail » present pour tous, apres « Liste des Produits détaillés » ; ouverture plafonnee ;
 *  2. premier affichage : delai plafonne, compteurs « Suggestions (n) » et « Anomalies (n) » = base ;
 *  3. recherche par CIP (Entree) : valeurs de A, B, C, D telles que le cahier les donne ; E et F absents ;
 *  4. sans recherche : toutes les pages parcourues par la pagination de l'ecran, chaque ligne affichee recalculee
 *     depuis la base (rapprochement ecran = base, colonne par colonne) ; ordre : a deconditionner, insuffisantes,
 *     aucune boite ;
 *  5. « Anomalies » : G, H, I, L avec leur cause, aucune proposition ; rapprochement de toute la liste ;
 *  6. bilan : afficher n'ecrit rien (stocks, fiches, mouvements, deconditionnements identiques) ;
 *  7. ergonomie 1280×600 : pagination visible, derniere ligne atteinte par defilement ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/details/test-suggestion-detail-0512.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const liste = (ids) => "('" + ids.join("','") + "')";
const N = 30;
const SPECIAUX = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
const LIGNES = q("SELECT GROUP_CONCAT(CONCAT(d.lg_FAMILLE_ID, ':', b.lg_FAMILLE_ID) ORDER BY d.int_CIP SEPARATOR ',') FROM (SELECT d.lg_FAMILLE_ID, d.int_CIP, d.lg_FAMILLE_PARENT_ID FROM t_famille d"
  + " JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID"
  + " WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable' AND b.str_STATUT = 'enable' AND b.int_NUMBERDETAIL BETWEEN 2 AND 5000"
  + " AND COALESCE(d.int_SEUILDETAIL, 0) = 0 AND d.int_CIP REGEXP '^[0-9A-Z]{4,12}$' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = d.int_CIP) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE BETWEEN 0 AND 100000) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = b.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE BETWEEN 0 AND 100000) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = b.lg_FAMILLE_ID) = 1"
  + ' ORDER BY d.int_CIP LIMIT ' + (N + SPECIAUX.length) + ') d JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID').split(',').filter(Boolean)
  .map((x) => ({ d: x.split(':')[0], b: x.split(':')[1] }));
const DETAILS = LIGNES.map((l) => l.d), BOITES = LIGNES.map((l) => l.b), TOUS = DETAILS.concat(BOITES);

const FICHE = "CONCAT_WS('|', lg_FAMILLE_ID, IFNULL(int_SEUILDETAIL, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL'), str_STATUT, int_PRICE, int_PAF, str_NAME, int_CIP)";
/* IFNULL partout : CONCAT_WS saute les valeurs NULL, et une sauvegarde ou une empreinte amputee d'un champ ne se relit
   plus (int_NUMBER peut etre NULL : le detail I, 2264453D, est reste au seuil et au stock du test le 05/12). */
const STOCK = "CONCAT_WS('|', lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, IFNULL(int_NUMBER_AVAILABLE, 'NULL'), IFNULL(int_NUMBER, 'NULL'))";
const fiches = () => q('SELECT GROUP_CONCAT(' + FICHE + " ORDER BY lg_FAMILLE_ID SEPARATOR '#') FROM t_famille WHERE lg_FAMILLE_ID IN " + liste(TOUS));
const stocks = () => q('SELECT GROUP_CONCAT(' + STOCK + " ORDER BY lg_FAMILLE_STOCK_ID SEPARATOR '#') FROM t_famille_stock WHERE lg_FAMILLE_ID IN " + liste(TOUS));
const traces = () => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM hmvtproduit), (SELECT COUNT(*) FROM t_mouvement), (SELECT COUNT(*) FROM t_mouvement_snapshot),"
  + ' (SELECT COUNT(*) FROM t_deconditionnement), (SELECT COUNT(*) FROM t_famille), (SELECT COUNT(*) FROM t_famille_stock))');

/* Calcul attendu, ecrit a part a partir du cahier (10.3) : sert au rapprochement ecran = base. */
function attendu(x) {
  const seuil = x.seuil || 0;
  let anomalie = null;
  if (!x.bid) { anomalie = 'introuvable'; } else if (x.bstatut !== 'enable') { anomalie = 'désactivée'; } else if (x.c === null || x.c <= 1) { anomalie = 'Contenance'; }
  else if (x.nsd > 1 || x.nsb > 1) { anomalie = 'double'; } else if (x.nsb === 0) { anomalie = 'sans stock'; } else if (x.sd < 0 || x.sb < 0) { anomalie = 'négatif'; }
  if (seuil <= 0) { return { etat: 'SANS' }; }
  if (anomalie) { return { etat: 'ANOMALIE', cause: anomalie }; }
  if (x.sd > seuil) { return { etat: 'SANS' }; }
  const besoin = seuil - x.sd;
  let nec = 1;
  while (nec * x.c <= besoin) { nec++; } /* Q12 (05/12) : stock apres strictement au-dessus du seuil */
  const prop = Math.min(nec, x.sb), unites = prop * x.c;
  return { etat: x.sb === 0 ? 'AUCUNE_BOITE' : prop < nec ? 'BOITES_INSUFFISANTES' : 'A_DECONDITIONNER', besoin, nec, prop, unites, apres: x.sd + unites };
}
const ORDRE = { A_DECONDITIONNER: 0, BOITES_INSUFFISANTES: 1, AUCUNE_BOITE: 2 };
function baseEmplacement() {
  const brut = q("SELECT GROUP_CONCAT(CONCAT_WS('|', d.lg_FAMILLE_ID, d.int_CIP, IFNULL(d.int_SEUILDETAIL, 0), IFNULL(b.lg_FAMILLE_ID, ''), IFNULL(b.int_CIP, ''), IFNULL(b.str_STATUT, ''),"
    + " IFNULL(b.int_NUMBERDETAIL, 'NULL'), IFNULL((SELECT SUM(s.int_NUMBER_AVAILABLE) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'), 'NULL'),"
    + " (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'),"
    + " IFNULL((SELECT SUM(s.int_NUMBER_AVAILABLE) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = b.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'), 'NULL'),"
    + " (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = b.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')) SEPARATOR '#')"
    + " FROM t_famille d LEFT JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable'"
    + " AND COALESCE(d.int_SEUILDETAIL, 0) > 0 AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')");
  const n = (v) => (v === 'NULL' ? null : Number(v));
  return (brut ? brut.split('#') : []).map((l) => {
    const c = l.split('|');
    const x = { did: c[0], dcip: c[1], seuil: Number(c[2]), bid: c[3], bcip: c[4], bstatut: c[5], c: n(c[6]), sd: n(c[7]), nsd: Number(c[8]), sb: n(c[9]), nsb: Number(c[10]) };
    x.a = attendu(x);
    return x;
  });
}

(async () => {
  if (LIGNES.length < N + SPECIAUX.length) {
    ok('Préparation : ' + (N + SPECIAUX.length) + ' détails à seuil 0, boîte active, un stock chacun', false, LIGNES.length);
    process.exit(1);
  }
  const fichesAvant = fiches(), stocksAvant = stocks();
  const sauve = {};
  for (const id of TOUS) {
    const f = q("SELECT CONCAT_WS('|', IFNULL(int_SEUILDETAIL, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL'), str_STATUT) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
    const s = q("SELECT CONCAT_WS('|', IFNULL(int_NUMBER_AVAILABLE, 'NULL'), IFNULL(int_NUMBER, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
    sauve[id] = { seuil: f[0], nb: f[1], statut: f[2], dispo: s[0], nombre: s[1] };
  }
  const majFiche = (id, set) => exec('UPDATE t_famille SET ' + set + " WHERE lg_FAMILLE_ID = '" + id + "';");
  const majStock = (id, v) => exec('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + v + ', int_NUMBER = ' + v + " WHERE lg_FAMILLE_ID = '" + id + "';");
  const ignores = [];
  function remettre() {
    for (const id of TOUS) {
      const v = sauve[id];
      if (!/^(NULL|-?[0-9]+)$/.test(v.seuil) || !/^(NULL|-?[0-9]+)$/.test(v.nb) || !/^[a-z]+$/.test(v.statut) || !/^(NULL|-?[0-9]+)$/.test(v.dispo) || !/^(NULL|-?[0-9]+)$/.test(v.nombre)) {
        ignores.push(id + ' ' + JSON.stringify(v)); /* sauvegarde illisible : signale au nettoyage, jamais tu */
        continue;
      }
      exec('UPDATE t_famille SET int_SEUILDETAIL = ' + v.seuil + ', int_NUMBERDETAIL = ' + v.nb + ", str_STATUT = '" + v.statut + "' WHERE lg_FAMILLE_ID = '" + id + "'"
        + ' AND (int_SEUILDETAIL <=> ' + v.seuil + ' AND int_NUMBERDETAIL <=> ' + v.nb + " AND str_STATUT = '" + v.statut + "') = 0;"
        + ' UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + v.dispo + ', int_NUMBER = ' + v.nombre + " WHERE lg_FAMILLE_ID = '" + id + "'"
        + ' AND (int_NUMBER_AVAILABLE <=> ' + v.dispo + ' AND int_NUMBER <=> ' + v.nombre + ') = 0;');
    }
    exec('DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN ' + liste(TOUS) + " AND dt_CREATED >= '" + DEBUT + "';");
  }

  /* ---- preparation ---- */
  let graine = 20261205;
  const hasard = (n) => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine % n; };
  const cas = {};
  try {
    for (let i = 0; i < N; i++) {
      const sd = Number(sauve[DETAILS[i]].dispo);
      majFiche(DETAILS[i], 'int_SEUILDETAIL = ' + (sd + hasard(61)));
    }
    const spec = { A: [20, 3, 10, 5], B: [20, 3, 10, 1], C: [20, 3, 10, 0], D: [15, 15, 6, 4], E: [10, 11, 10, 5], F: [0, 0, 10, 5], G: [10, -2, 10, 5], H: [10, 3, 1, 5], I: [10, 3, 10, 5], J: [20, 10, 10, 5], K: [20, 10, 10, 1], L: [10, 3, 10, -1] };
    SPECIAUX.forEach((k, j) => {
      const i = N + j, d = DETAILS[i], b = BOITES[i], [seuil, sd, c, sb] = spec[k];
      cas[k] = { d, b, cip: q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + d + "'"), seuil, sd, c, sb };
      majFiche(d, 'int_SEUILDETAIL = ' + seuil);
      majFiche(b, 'int_NUMBERDETAIL = ' + c + (k === 'I' ? ", str_STATUT = 'disable'" : ''));
      majStock(d, sd);
      majStock(b, sb);
    });
  } catch (err) {
    remettre();
    throw err;
  }
  const base = baseEmplacement();
  const sugBase = base.filter((x) => ORDRE[x.a.etat] !== undefined), anoBase = base.filter((x) => x.a.etat === 'ANOMALIE');
  ok('Préparation : ' + sugBase.length + ' suggestions et ' + anoBase.length + ' anomalies attendues sur l\'emplacement 1', sugBase.length >= N && anoBase.length >= 4);
  const fichesPrep = fiches(), stocksPrep = stocks(), tracesPrep = traces();

  const sess = await A.connecter();
  const { p } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const appels = [];
  p.on('response', (r) => { if (/details\/suggestions/.test(r.url())) { appels.push(r.url()); } });
  const ecran = () => p.evaluate(() => {
    const o = Ext.ComponentQuery.query('suggestiondetail')[0], g = o.down('#sgGrille'), v = g.getView(), cols = g.columns.filter((c) => !c.hidden);
    const lignes = Array.from(v.getEl().dom.querySelectorAll('.x-grid-data-row')).map((tr) => {
      const r = v.getRecord(tr), cel = {}, bulle = {};
      cols.forEach((c) => {
        const td = tr.querySelector('td.x-grid-cell-' + c.getItemId());
        cel[c.dataIndex] = td ? td.textContent.trim() : null;
        bulle[c.dataIndex] = td ? td.getAttribute('data-qtip') || '' : null;
      });
      return { detailId: r.get('detailId'), etat: r.get('etat'), cel, bulle, classe: tr.className };
    });
    return { lignes, total: o.store.getTotalCount(), page: o.store.currentPage, sugg: o.down('#sgFiltreSuggestions').getText(), ano: o.down('#sgFiltreAnomalies').getText(),
      vide: v.getEl().dom.textContent.indexOf('Aucune ligne') >= 0, empl: o.down('#sgEmplacement').el.dom.textContent };
  });
  const nombre = (t) => (t === null || t === '' ? null : Number(String(t).replace(/[^0-9-]/g, '')));
  const comparer = (lignes, parId) => {
    const ecarts = [];
    for (const l of lignes) {
      const x = parId[l.detailId];
      if (!x) { ecarts.push(l.detailId + ' : affichée, absente de la base attendue'); continue; }
      const a = x.a, c = l.cel;
      const att = { cipDetail: x.dcip, cipBoite: x.bcip, seuil: x.seuil, contenance: x.c, stockDetail: x.sd, stockBoite: x.sb };
      for (const [k, v] of Object.entries(att)) {
        const lu = k.startsWith('cip') ? c[k] : nombre(c[k]);
        if (String(lu) !== String(v)) { ecarts.push(x.dcip + ' ' + k + ' : écran ' + c[k] + ' / base ' + v); }
      }
      if (a.etat === 'ANOMALIE') {
        if (l.etat !== 'ANOMALIE' || !(l.bulle.alerte || '').includes(a.cause) || !(c.alerte || '').includes(a.cause) || c.proposees !== '') { ecarts.push(x.dcip + ' anomalie : ' + l.etat + ' ' + c.alerte + ' / ' + a.cause); }
        continue;
      }
      const calc = { besoin: a.besoin, necessaires: a.nec, proposees: a.prop, unites: a.unites, stockApres: a.apres };
      for (const [k, v] of Object.entries(calc)) {
        if (nombre(c[k]) !== v) { ecarts.push(x.dcip + ' ' + k + ' : écran ' + c[k] + ' / calcul ' + v); }
      }
      if (l.etat !== a.etat) { ecarts.push(x.dcip + ' état : écran ' + l.etat + ' / calcul ' + a.etat); }
      const court = { A_DECONDITIONNER: '', BOITES_INSUFFISANTES: '⚠ Boîtes insuffisantes', AUCUNE_BOITE: '⛔ Aucune boîte disponible' }[a.etat];
      if (c.alerte !== court) { ecarts.push(x.dcip + ' alerte : écran « ' + c.alerte + ' » / attendu « ' + court + ' »'); }
      if (a.etat === 'BOITES_INSUFFISANTES' && !l.bulle.alerte.includes(a.nec + ' nécessaire(s), ' + x.sb + ' disponible(s) ; seuil non dépassé après l')) { ecarts.push(x.dcip + ' bulle : ' + l.bulle.alerte); }
      if (a.etat === 'AUCUNE_BOITE' && !l.bulle.alerte.includes('impossible, ' + a.nec + ' boîte(s)')) { ecarts.push(x.dcip + ' bulle : ' + l.bulle.alerte); }
    }
    return ecarts;
  };
  const parId = {};
  base.forEach((x) => { parId[x.did] = x; });

  try {
    /* ---- 1. onglet ---- */
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    let t = Date.now();
    await C.ouvrirEcran(p, 'detailsmanager');
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('detailsmanager')[0]; return e && e.isVisible(true) && e.down('#ongletCreateur'); }, null, { timeout: 30000 }).catch(() => {});
    const dMenu = Date.now() - t;
    const onglets = await p.locator('.x-tab').filter({ visible: true }).allTextContents();
    const iListe = onglets.findIndex((x) => /Liste des Produits/.test(x)), iSug = onglets.findIndex((x) => /Suggestion détail/.test(x));
    ok('1. Onglet « Suggestion détail » présent, après la liste et le créateur (' + dMenu + ' ms, plafond 8 s)', iSug > iListe && iListe >= 0 && dMenu < 8000, onglets.join(' / '));
    ok('1. Ouvrir le menu ne charge pas les suggestions', appels.length === 0, appels.join(' '));

    /* ---- 2. premier affichage ---- */
    t = Date.now();
    await p.locator('.x-tab').filter({ visible: true, hasText: 'Suggestion détail' }).first().click();
    await p.waitForFunction(() => { const o = Ext.ComponentQuery.query('suggestiondetail')[0]; return o && o.isVisible(true) && o.store.getCount() > 0 && !o.store.isLoading(); }, null, { timeout: 30000 }).catch(() => {});
    const dAffichage = Date.now() - t;
    let e = await ecran();
    ok('2. Premier affichage (' + dAffichage + ' ms, plafond 5 s), emplacement indiqué', dAffichage < 5000 && /emplacement/.test(e.empl) && e.lignes.length > 0, e.empl);
    ok('2. Compteurs = base : Suggestions (' + sugBase.length + '), Anomalies (' + anoBase.length + ')', e.sugg === 'Suggestions (' + sugBase.length + ')' && e.ano === 'Anomalies (' + anoBase.length + ')'
      && e.total === sugBase.length, e.sugg + ' / ' + e.ano + ' / ' + e.total);

    /* ---- 3. recherche par CIP ---- */
    const chercher = async (texte) => {
      const id = await p.evaluate(() => Ext.ComponentQuery.query('suggestiondetail')[0].down('#sgRech').inputEl.dom.id);
      await p.click('#' + id);
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Delete');
      if (texte) { await p.keyboard.type(texte, { delay: 10 }); }
      const rep = p.waitForResponse((r) => /details\/suggestions/.test(r.url()), { timeout: 30000 });
      await p.keyboard.press('Enter');
      await rep;
      await p.waitForTimeout(500);
      return ecran();
    };
    const une = async (k) => { const r = await chercher(cas[k].cip); return r.lignes.filter((l) => l.detailId === cas[k].d); };
    let l = await une('A');
    ok('3. A (seuil 20, stock 3, contenance 10, 5 boîtes) : besoin 17, 2 nécessaires, 2 proposées, +20 u, 23 après, sans alerte',
      l.length === 1 && l[0].etat === 'A_DECONDITIONNER' && [l[0].cel.besoin, l[0].cel.necessaires, l[0].cel.proposees, l[0].cel.unites, l[0].cel.stockApres].join('|') === '17|2|2|20|23' && l[0].cel.alerte === '',
      JSON.stringify(l));
    l = await une('B');
    ok('3. B (1 boîte) : 2 nécessaires, 1 proposée, 13 après, alerte « seuil non dépassé », ligne colorée', l.length === 1 && l[0].etat === 'BOITES_INSUFFISANTES'
      && [l[0].cel.necessaires, l[0].cel.proposees, l[0].cel.stockApres].join('|') === '2|1|13' && l[0].cel.alerte === '⚠ Boîtes insuffisantes' && /seuil non dépassé après l.*\(13 \/ 20\)/.test(l[0].bulle.alerte) && /sg-insuffisant/.test(l[0].classe), JSON.stringify(l));
    l = await une('C');
    ok('3. C (0 boîte) : 2 nécessaires, 0 proposée, stock inchangé (3), « impossible »', l.length === 1 && l[0].etat === 'AUCUNE_BOITE'
      && [l[0].cel.necessaires, l[0].cel.proposees, l[0].cel.stockApres].join('|') === '2|0|3' && l[0].cel.alerte === '⛔ Aucune boîte disponible' && /impossible, 2 boîte/.test(l[0].bulle.alerte) && /sg-aucune/.test(l[0].classe), JSON.stringify(l));
    l = await une('D');
    ok('3. D (stock = seuil = 15, contenance 6) : 1 boîte, 21 après', l.length === 1 && [l[0].cel.besoin, l[0].cel.necessaires, l[0].cel.proposees, l[0].cel.stockApres].join('|') === '0|1|1|21', JSON.stringify(l));
    l = await une('J');
    ok('3. J (seuil 20, stock 10, contenance 10, 5 boîtes) : 2 nécessaires, 30 après, strictement au-dessus du seuil (Q12)', l.length === 1 && l[0].etat === 'A_DECONDITIONNER'
      && [l[0].cel.besoin, l[0].cel.necessaires, l[0].cel.proposees, l[0].cel.unites, l[0].cel.stockApres].join('|') === '10|2|2|20|30' && l[0].cel.alerte === '', JSON.stringify(l));
    l = await une('K');
    ok('3. K (même cas, 1 boîte) : 2 nécessaires, 1 proposée, 20 après = seuil, alerte « seuil non dépassé »', l.length === 1 && l[0].etat === 'BOITES_INSUFFISANTES'
      && [l[0].cel.necessaires, l[0].cel.proposees, l[0].cel.stockApres].join('|') === '2|1|20' && /seuil non dépassé après l.*\(20 \/ 20\)/.test(l[0].bulle.alerte), JSON.stringify(l));
    const rE = await chercher(cas.E.cip), rF = await chercher(cas.F.cip);
    ok('3. E (stock au-dessus du seuil) et F (seuil 0) : aucune ligne', rE.lignes.length === 0 && rF.lignes.length === 0 && rE.vide && rF.vide, rE.lignes.length + ' / ' + rF.lignes.length);

    /* ---- 4. toutes les pages, sans recherche ---- */
    e = await chercher('');
    const vues = [];
    let pages = 0;
    for (;;) {
      pages++;
      vues.push(...e.lignes);
      const suivant = await p.evaluate(() => { const b = Ext.ComponentQuery.query('suggestiondetail')[0].down('pagingtoolbar').down('#next'); return b && !b.disabled && b.isVisible(true) ? b.getId() : null; });
      if (!suivant || pages > 20) { break; }
      const rep = p.waitForResponse((r) => /details\/suggestions/.test(r.url()), { timeout: 30000 });
      await p.click('#' + suivant);
      await rep;
      await p.waitForTimeout(500);
      e = await ecran();
    }
    ok('4. Pagination de l\'écran : ' + pages + ' pages, ' + vues.length + ' lignes = ' + sugBase.length + ' attendues, sans doublon',
      pages >= 2 && vues.length === sugBase.length && new Set(vues.map((x) => x.detailId)).size === vues.length, pages + ' / ' + vues.length);
    let ecarts = comparer(vues, parId);
    ok('4. Rapprochement écran = base, colonne par colonne, sur toutes les pages', ecarts.length === 0, ecarts.slice(0, 6).join(' ; '));
    const rangs = vues.map((x) => ORDRE[x.etat]);
    ok('4. Ordre : à déconditionner, puis boîtes insuffisantes, puis aucune boîte', rangs.every((r, i) => i === 0 || rangs[i - 1] <= r), rangs.join(''));
    ok('4. Nos 30 détails courants présents', DETAILS.slice(0, N).every((d) => vues.some((v) => v.detailId === d) || !sugBase.some((x) => x.did === d)));

    /* ---- 5. anomalies ---- */
    const idA = await p.evaluate(() => Ext.ComponentQuery.query('suggestiondetail')[0].down('#sgFiltreAnomalies').getId());
    let rep = p.waitForResponse((r) => /details\/suggestions/.test(r.url()) && /filtre=anomalies/.test(r.url()), { timeout: 30000 });
    await p.click('#' + idA);
    await rep;
    await p.waitForTimeout(500);
    const anos = [];
    for (let k = 0; k < 20; k++) {
      e = await ecran();
      anos.push(...e.lignes);
      const suivant = await p.evaluate(() => { const b = Ext.ComponentQuery.query('suggestiondetail')[0].down('pagingtoolbar').down('#next'); return b && !b.disabled ? b.getId() : null; });
      if (!suivant) { break; }
      rep = p.waitForResponse((r) => /details\/suggestions/.test(r.url()), { timeout: 30000 });
      await p.click('#' + suivant);
      await rep;
      await p.waitForTimeout(400);
    }
    const ano = (k) => anos.filter((x) => x.detailId === cas[k].d)[0];
    ok('5. G : « Stock du détail négatif (-2) », aucune proposition', ano('G') && ano('G').cel.alerte === 'Stock du détail négatif (-2)' && /à régulariser/.test(ano('G').bulle.alerte) && ano('G').cel.proposees === '', JSON.stringify(ano('G')));
    ok('5. L : « Stock de la boîte négatif (-1) », aucune proposition, pas compté comme 0 (Q5, option a)', ano('L') && ano('L').etat === 'ANOMALIE'
      && ano('L').cel.alerte === 'Stock de la boîte négatif (-1)' && /à régulariser/.test(ano('L').bulle.alerte) && ano('L').cel.stockBoite === '-1' && ano('L').cel.proposees === ''
      && ano('L').cel.necessaires === '', JSON.stringify(ano('L')));
    ok('5. H : contenance 1 signalée', ano('H') && ano('H').cel.alerte === 'Contenance de la boîte invalide (1)' && /supérieure à 1/.test(ano('H').bulle.alerte), JSON.stringify(ano('H')));
    ok('5. I : boîte désactivée signalée', ano('I') && ano('I').cel.alerte === 'Boîte désactivée' && /plus valide/.test(ano('I').bulle.alerte), JSON.stringify(ano('I')));
    ecarts = comparer(anos, parId);
    ok('5. Liste des anomalies = base (' + anoBase.length + ' lignes), lignes colorées', anos.length === anoBase.length && ecarts.length === 0 && anos.every((x) => /sg-anomalie/.test(x.classe)), anos.length + ' ' + ecarts.slice(0, 4).join(' ; '));

    /* ---- 6. bilan ---- */
    ok('6. Afficher n\'écrit rien : fiches, stocks, mouvements et déconditionnements identiques', fiches() === fichesPrep && stocks() === stocksPrep && traces() === tracesPrep);

    /* ---- 7. ergonomie ---- */
    const idS = await p.evaluate(() => Ext.ComponentQuery.query('suggestiondetail')[0].down('#sgFiltreSuggestions').getId());
    rep = p.waitForResponse((r) => /details\/suggestions/.test(r.url()), { timeout: 30000 });
    await p.click('#' + idS);
    await rep;
    await p.waitForTimeout(500);
    const ergo = await p.evaluate(() => {
      const o = Ext.ComponentQuery.query('suggestiondetail')[0], g = o.down('#sgGrille'), v = g.getView(), pg = o.down('pagingtoolbar').getEl().dom.getBoundingClientRect();
      const n = v.getStore().getCount();
      v.focusRow(n - 1);
      const der = v.getNode(n - 1).getBoundingClientRect(), corps = v.getEl().dom.getBoundingClientRect();
      const larg = g.getEl().dom.getBoundingClientRect();
      const coupes = g.columns.filter((c) => !c.hidden).filter((c) => { const t = c.getEl().dom.querySelector('.x-column-header-inner'); return t && t.scrollWidth > t.clientWidth + 1; }).map((c) => c.dataIndex);
      return { coupes, pagination: pg.bottom <= window.innerHeight && pg.height > 0, derniere: der.top >= corps.top - 1 && der.bottom <= corps.bottom + 1, lignes: n,
        dansEcran: larg.right <= window.innerWidth + 1, defileHorizontal: v.getEl().dom.scrollWidth > v.getEl().dom.clientWidth + 2 };
    });
    ok('7. 1280×600 : pagination visible, dernière ligne de la page atteinte, grille dans l\'écran sans défilement horizontal', ergo.coupes.length === 0 && ergo.pagination && ergo.derniere && ergo.dansEcran && !ergo.defileHorizontal && ergo.lignes === 25, JSON.stringify(ergo));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulement sans exception', false, err.stack);
  } finally {
    await require("./commun-deconditionnement").fermer(sess.b); /* 07/12 (Codex) : une fermeture en echec n'empeche plus le nettoyage */
    remettre();
    ok('Nettoyage : fiches et stocks remis à l\'identique, traces de fiche du test retirées', fiches() === fichesAvant && stocks() === stocksAvant
      && q('SELECT COUNT(*) FROM t_famille_history WHERE lg_FAMILLE_ID IN ' + liste(TOUS) + " AND dt_CREATED >= '" + DEBUT + "'") === '0', (fiches() === fichesAvant ? '' : 'fiches différentes : ' + fiches().split('#').filter((l) => !fichesAvant.split('#').includes(l)).join(' ; ')
      + ' / avant : ' + fichesAvant.split('#').filter((l) => !fiches().split('#').includes(l)).join(' ; ')) + (ignores.length ? ' / non remis : ' + ignores.join(' ; ') : ''));
    A.bilan();
  }
})();
