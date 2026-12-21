/* PLAN DU 20/12, POINT 2 : FUSION DE SUGGESTIONS DE REAPPRO, STATUT DE LA CIBLE ET BULLE (i) DE PROVENANCE.
 *
 * Demande : deux clôturées -> « CLÔTURÉE » + (i) « suggestion R1 et R2 fusionné et clôturé » ; deux commandées ->
 * « CLÔTURÉE » + (i) « suggestion R1 et R2 commandé et fusionné » ; deux commandées CSV -> « ... commandé.csv et
 * fusionné » (même logique pour PHARMAML et MANUEL). Décision du 21/12 (remplace « verrouillée ») : la cible reste
 * MODIFIABLE ; issue de clôturées seules, elle reste clôturée après modification ; issue de commandées, elle repasse
 * « MANUELLE » à la première modification ; la bulle (i) survit à la modification et à la réouverture. Garde-fou :
 * commander (CSV, PharmaML, « marquer commandée ») une cible qui contient des lignes déjà commandées se fait en deux
 * clics, le premier affichant dans le bouton « Contient des lignes déjà commandées le … (CSV) — cliquer encore pour
 * commander », sans fenêtre ; la commande part au second clic seulement. Cas mélangés :
 * « MANUELLE » dès qu'une source est encore modifiable, la bulle dit la provenance de chaque source ; trois sources :
 * « suggestion R1, R2 et R3 ... » ; les sources sont GARDÉES au statut « fusionnée dans R » (hors de la liste par
 * défaut, retrouvées par le filtre « Fusionnée »). Défaut ancien : rouvrir une clôturée la repassait « EN COURS ».
 *
 * Parcours réel (liste des suggestions, vrais clics : cases, FUSIONNER confirmé dans le bouton, choix du grossiste,
 * filtre, survol de l'icône (i), icônes de ligne), jeu d'essai marqué ZZE2E-F21 retiré à la fin :
 *  A. deux clôturées (même produit dans les deux)            -> CLÔTURÉE, « fusionné et clôturé », sans garde-fou ;
 *  B. deux commandées sans mode, à deux dates                -> CLÔTURÉE, « commandé et fusionné », garde-fou 2 dates ;
 *  C. deux commandées CSV de deux grossistes (choix du 2e)   -> CLÔTURÉE, « commandé.csv et fusionné », lignes au 2e ;
 *  D. clôturée + commandée PHARMAML + commandée MANUEL       -> CLÔTURÉE, provenance de chaque source ;
 *  E. en cours + commandée CSV                               -> MANUELLE, provenance de chaque source, garde-fou ;
 *  H. trois commandées PHARMAML                              -> « suggestion R1, R2 et R3 commandé.pharmaml et fusionné » ;
 *  F. une clôturée seule, « Modifier »                       -> reste clôturée (défaut ancien : EN COURS).
 * Puis, par les vrais clics : saisie d'une quantité dans A1 (reste CLÔTURÉE) et dans B1 (repasse MANUELLE, bulle
 * gardée, puis gardée à la réouverture) ; « Exporter CSV » de B1 en deux clics (garde-fou au premier, rien d'envoyé) ;
 * icônes « Marquer commandée » (H1), CSV (C2) et PharmaML (D1, laissé expirer) et bouton du bas « Commander par
 * PharmaML » (D1, laissé expirer) ; sans garde-fou (A1) la confirmation d'avant ne change pas ; fusion d'une cible qui
 * contient des lignes commandées (E1) avec A1 : le garde-fou est hérité.
 * Rapprochement : bulle à l'écran = texte attendu = provenance relue en base ; contenu (consultation) = base ;
 * garde-fou à l'écran = texte attendu = base ; fichiers CSV = base. Cohérence : quantités de la cible = somme des sources.
 * Bilan : aucune suggestion supprimée, sources gardées sans ligne, quantité totale inchangée, aucun mouvement de stock,
 * stock inchangé, une trace au journal par source commandée, aucune ligne « retirée », aucune commande créée.
 * Ergonomie : 1280x600.
 * Lancement seul : node src/test/e2e/plan2012/test-fusion-suggestion-statut-2112.js
 */
const A = require('../audits/commun');
const { ok, q, exec } = A;

const M = 'ZZE2E-F21-';
/* lecture du garde-fou (ExtJS ajoute ?_dc=… aux GET) */
const ROUTE_GARDE_FOU = /\/garde-fou(\?|$)/;
/* jours avant aujourd'hui de la commande d'origine des commandées (dates variées, deux identiques dans H) */
const JOURS = { B1: 1, B2: 2, C1: 1, C2: 3, D2: 2, D3: 4, E2: 1, H1: 1, H2: 1, H3: 2 };
const GROUPES = {
  A: [['A1', 'cloturee', null, 1], ['A2', 'cloturee', null, 1]],
  B: [['B1', 'commandee', null, 1], ['B2', 'commandee', null, 1]],
  C: [['C1', 'commandee', 'CSV', 1], ['C2', 'commandee', 'CSV', 2]],
  D: [['D1', 'cloturee', null, 1], ['D2', 'commandee', 'PHARMAML', 1], ['D3', 'commandee', 'MANUEL', 1]],
  E: [['E1', 'pending', null, 1], ['E2', 'commandee', 'CSV', 1]],
  H: [['H1', 'commandee', 'PHARMAML', 1], ['H2', 'commandee', 'PHARMAML', 1], ['H3', 'commandee', 'PHARMAML', 1]],
  F: [['F1', 'cloturee', null, 1]]
};
/* lignes : [suggestion, produit (indice), quantité, prix d'achat] ; quantités et prix variés, même produit dans deux sources */
const LIGNES = [['A1', 0, 2, 100], ['A1', 1, 4, 250], ['A2', 0, 3, 100], ['A2', 2, 1, 75],
  ['B1', 3, 7, 40], ['B2', 3, 1, 40], ['B2', 4, 2, 900],
  ['C1', 0, 1, 100], ['C1', 1, 2, 250], ['C2', 1, 3, 250],
  ['D1', 5, 2, 60], ['D2', 5, 1, 60], ['D2', 0, 1, 100], ['D3', 1, 5, 250],
  ['E1', 2, 2, 75], ['E2', 2, 2, 75], ['E2', 3, 1, 40],
  ['H1', 4, 1, 900], ['H2', 4, 2, 900], ['H3', 5, 3, 60],
  ['F1', 0, 2, 100], ['F1', 1, 1, 250]];
const ATTENDU = {
  A: { cible: 'A1', statut: 'cloturee', bulle: `suggestion ${M}A1 et ${M}A2 fusionné et clôturé` },
  B: { cible: 'B1', statut: 'cloturee', bulle: `suggestion ${M}B1 et ${M}B2 commandé et fusionné` },
  C: { cible: 'C2', statut: 'cloturee', bulle: `suggestion ${M}C2 et ${M}C1 commandé.csv et fusionné`, grossiste: 2 },
  D: { cible: 'D1', statut: 'cloturee', bulle: `suggestion ${M}D1 (clôturé), ${M}D2 (commandé.pharmaml) et ${M}D3 (commandé.manuel) fusionné` },
  E: { cible: 'E1', statut: 'is_Process', bulle: `suggestion ${M}E1 (en cours) et ${M}E2 (commandé.csv) fusionné` },
  H: { cible: 'H1', statut: 'cloturee', bulle: `suggestion ${M}H1, ${M}H2 et ${M}H3 commandé.pharmaml et fusionné` }
};
const id = (k) => M + 'S' + k;
const ref = (k) => M + k;
const TOUS = Object.values(GROUPES).flat().map((s) => s[0]);
const IDS = TOUS.map((k) => "'" + id(k) + "'").join(',');
const REFS = TOUS.map((k) => "'" + ref(k) + "'").join(',');

/* suggestions créées pendant le test hors du jeu d'essai (morceaux d'éclatement, copie par clonage) */
const EXTRA = [];
function nettoyerExtra() {
  if (!EXTRA.length) { return; }
  const ex = EXTRA.map((x) => "'" + x + "'").join(',');
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${ex}); DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${ex});`
    + ` DELETE FROM t_suggestion_fusion WHERE lg_CIBLE_ID IN (${ex}) OR lg_SOURCE_ID IN (${ex}); DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${ex});`);
}
function nettoyer() {
  nettoyerExtra();
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
    + ` DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
    + ` DELETE FROM t_suggestion_fusion WHERE lg_CIBLE_ID IN (${IDS}) OR lg_SOURCE_ID IN (${IDS});`
    + ` DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
    + ` DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${REFS}) AND str_DESCRIPTION LIKE 'Fusion d''une suggestion commandée dans ${M}%';`);
}
function nettoyerSansTable() {
  /* ancien code : la table de provenance n'existe pas encore */
  try { nettoyer(); } catch (e) {
    try { nettoyerExtra(); } catch (e2) { /* rien */ }
    exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
      + ` DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
      + ` DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
      + ` DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${REFS}) AND str_DESCRIPTION LIKE 'Fusion d''une suggestion commandée dans ${M}%';`);
  }
}
const tableProvenance = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_suggestion_fusion'") === '1';
const statut = (k) => q(`SELECT IFNULL(str_STATUT, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id(k)}'`);
const nbLignes = (k) => Number(q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${id(k)}'`));
const qteParProduit = (k) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '=', s) ORDER BY lg_FAMILLE_ID SEPARATOR '|'), '') FROM (SELECT lg_FAMILLE_ID, SUM(int_NUMBER) s`
  + ` FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${id(k)}' GROUP BY lg_FAMILLE_ID) x`);
const provenance = (k) => (tableProvenance() ? q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', str_REF, str_STATUT_ORIGINE, IFNULL(str_MODE_ORIGINE, '')) ORDER BY int_ORDRE SEPARATOR ';'), '')`
  + ` FROM t_suggestion_fusion WHERE lg_CIBLE_ID = '${id(k)}'`) : '');

/* Bulle reconstruite depuis la base, selon la règle annoncée (contrôle indépendant du code Java) */
function bulleDepuisBase(prov) {
  if (!prov) { return ''; }
  const lib = (s, m) => (s === 'cloturee' ? 'clôturé' : (s === 'commandee' || s === 'enable') ? (m ? 'commandé.' + m.toLowerCase() : 'commandé')
    : s === 'pending' ? 'en cours' : s === 'auto' ? 'auto' : s === 'is_Process' ? 'manuel' : s);
  const src = prov.split(';').map((x) => x.split('/')).map(([r, s, m]) => ({ r, l: lib(s, m) }));
  const joindre = (t) => (t.length === 1 ? t[0] : t.slice(0, -1).join(', ') + ' et ' + t[t.length - 1]);
  const memes = src.every((x) => x.l === src[0].l);
  if (memes) {
    return 'suggestion ' + joindre(src.map((x) => x.r)) + ' ' + (src[0].l === 'clôturé' ? 'fusionné et clôturé' : src[0].l + ' et fusionné');
  }
  return 'suggestion ' + joindre(src.map((x) => x.r + ' (' + x.l + ')')) + ' fusionné';
}

/* Garde-fou attendu, selon la règle annoncée (contrôle indépendant du code Java) : commandées dans l'ordre de la
   provenance (cible, puis sources dans l'ordre de sélection), une mention par date et mode */
function gardeFouAttendu(ordre, dateDe) {
  const lib = { CSV: 'CSV', PHARMAML: 'PharmaML', MANUEL: 'manuel' };
  const parts = [];
  ordre.forEach(([k, st, mode]) => {
    if (st !== 'commandee') { return; }
    const t = 'le ' + dateDe(k) + (mode ? ' (' + lib[mode] + ')' : '');
    if (parts.indexOf(t) < 0) { parts.push(t); }
  });
  if (!parts.length) { return ''; }
  const j = parts.length === 1 ? parts[0] : parts.slice(0, -1).join(', ') + ' et ' + parts[parts.length - 1];
  return 'Contient des lignes déjà commandées ' + j + ' — cliquer encore pour commander';
}
/* même texte relu depuis la colonne en base (« jj/mm/aaaa US MODE », séparées par RS) */
function gardeFouDepuisBase(v) {
  if (!v) { return ''; }
  const lib = { CSV: 'CSV', PHARMAML: 'PharmaML', MANUEL: 'manuel' };
  const parts = [];
  v.split('\u001e').filter(Boolean).forEach((e) => { const [d, m] = e.split('\u001f');
    const t = (d ? 'le ' + d : '') + (m ? (d ? ' ' : '') + '(' + (lib[m] || m) + ')' : ''); if (t && parts.indexOf(t) < 0) { parts.push(t); } });
  const j = parts.length <= 1 ? (parts[0] || '') : parts.slice(0, -1).join(', ') + ' et ' + parts[parts.length - 1];
  return 'Contient des lignes déjà commandées' + (j ? ' ' + j : '') + ' — cliquer encore pour commander';
}
const colonneGardeFou = () => q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_suggestion_order' AND COLUMN_NAME = 'str_DEJA_COMMANDEE'") === '1';
const dejaCommandee = (k) => (colonneGardeFou() ? q(`SELECT IFNULL(str_DEJA_COMMANDEE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id(k)}'`) : '');

(async () => {
  nettoyerSansTable();
  const empl = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${require('../outils/poste').LOGIN}'`);
  /* deux grossistes actifs, et six produits qui ont un code chez les deux : le fichier CSV ne garde que les produits
     qui ont un code chez le grossiste de la suggestion (règle existante, hors de ce point) */
  /* Codex 21/12 (contre-vérification 4, point 21.4) : jamais un grossiste relié à un vrai serveur PharmaML (aucun envoi
     possible, même en cas de régression) */
  const G = q("SELECT GROUP_CONCAT(lg_GROSSISTE_ID ORDER BY str_LIBELLE SEPARATOR '|') FROM (SELECT g.lg_GROSSISTE_ID, g.str_LIBELLE FROM t_grossiste g WHERE g.str_STATUT = 'enable'"
    + " AND IFNULL(g.str_URL_PHARMAML, '') = '' AND IFNULL(g.str_URL_PHARMAML_SECOURS, '') = ''"
    + " ORDER BY (SELECT COUNT(*) FROM t_famille_grossiste fg WHERE fg.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID) DESC, g.str_LIBELLE LIMIT 2) x").split('|');
  const P = q(`SELECT GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID SEPARATOR '|') FROM (SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${empl}'`
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.int_CIP IS NOT NULL AND f.int_CIP <> ''"
    + ` AND EXISTS (SELECT 1 FROM t_famille_grossiste a WHERE a.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND a.lg_GROSSISTE_ID = '${G[0]}')`
    + ` AND EXISTS (SELECT 1 FROM t_famille_grossiste b WHERE b.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND b.lg_GROSSISTE_ID = '${G[1]}')`
    + " ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'f21')) LIMIT 6) x").split('|');
  const libG = G.map((g) => q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${g}'`));
  let rang = 0;
  Object.values(GROUPES).flat().forEach(([k, st, mode, g]) => {
    rang++;
    exec('INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED, str_MODE_COMMANDE, dt_COMMANDEE, dt_CLOTURE) VALUES'
      + ` ('${id(k)}', '${ref(k)}', '${G[g - 1]}', '${st}', NOW() - INTERVAL ${rang} MINUTE, NOW() - INTERVAL ${rang} MINUTE, ${mode ? "'" + mode + "'" : 'NULL'},`
      + ` ${st === 'commandee' ? 'NOW() - INTERVAL ' + JOURS[k] + ' DAY' : 'NULL'}, ${st === 'cloturee' || st === 'commandee' ? 'NOW()' : 'NULL'})`);
  });
  const dateDe = (k) => q(`SELECT DATE_FORMAT(dt_COMMANDEE, '%d/%m/%Y') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id(k)}'`);
  /* garde-fou attendu de chaque cible, calculé avant la fusion (les sources perdent ensuite leurs lignes) */
  const GARDE = {};
  Object.keys(ATTENDU).forEach((gk) => {
    const at = ATTENDU[gk];
    const ordre = [at.cible].concat(GROUPES[gk].map((x) => x[0]).filter((k) => k !== at.cible)).map((k) => GROUPES[gk].find((x) => x[0] === k));
    GARDE[gk] = gardeFouAttendu(ordre, dateDe);
  });
  LIGNES.forEach(([k, pi, n, paf], i) => exec('INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID,'
    + ' lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)'
    + ` VALUES ('${M}L${i}', '${id(k)}', '${G[GROUPES[k[0]].find((s) => s[0] === k)[3] - 1]}', '${P[pi]}', ${n}, ${n * paf}, ${paf + 50}, ${paf}, NOW(), NOW(), 'is_Process', 0)`));
  /* quantités attendues de chaque cible : somme des sources par produit (règle de cohérence) */
  const sommes = {};
  Object.keys(ATTENDU).forEach((gk) => {
    const m = {};
    LIGNES.filter((l) => l[0][0] === gk).forEach(([, pi, n]) => { m[P[pi]] = (m[P[pi]] || 0) + n; });
    sommes[gk] = Object.keys(m).sort().map((f) => f + '=' + m[f]).join('|');
  });
  const LISTE_P = P.map((x) => "'" + x + "'").join(',');
  const stockAvant = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID, lg_EMPLACEMENT_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE_P})`);
  const mvtAvant = q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${LISTE_P})`);
  const commandesAvant = q('SELECT COUNT(*) FROM t_order');
  const qteTotaleAvant = q(`SELECT SUM(int_NUMBER) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${IDS})`);
  ok(`Jeu d'essai : ${TOUS.length} suggestions, 6 produits, 2 grossistes`, P.length === 6 && G.length === 2 && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${IDS})`) === String(TOUS.length), P.join(',') + ' / ' + G.join(','));

  const sess = await A.connecter();
  const { p, erreurs, api } = sess;
  await require('../support/question-nettoyage-suggestion').garder(p);
  const GR = "Ext.ComponentQuery.query('i_sugg_manager')[0]";
  const attendreListe = async () => {
    await p.waitForFunction(() => !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(400);
  };
  /* recherche au clavier dans le champ, comme l'utilisateur ; filtre de statut par le menu déroulant */
  const choisirFiltre = async (libelle) => {
    const trig = await p.evaluate((g) => { const c = eval(g).down('#filtreStatut'); const t = c.getEl().down('.x-form-trigger'); t.dom.setAttribute('data-e2e', 'filtre-trigger'); return true; }, GR);
    if (trig) { await p.click('[data-e2e=filtre-trigger]'); }
    await p.waitForTimeout(400);
    await p.locator('.x-boundlist:visible li', { hasText: libelle }).first().click();
    await attendreListe();
  };
  const chercher = async (texte, filtre) => {
    await choisirFiltre(filtre || 'Tous les statuts');
    await p.click('input[name=suggestion]');
    await p.fill('input[name=suggestion]', '');
    await p.type('input[name=suggestion]', texte, { delay: 20 });
    /* le champ ExtJS relit sa valeur au fil de la frappe : on laisse passer ce relevé avant Entrée, comme l'utilisateur */
    await p.waitForTimeout(400);
    await p.keyboard.press('Enter');
    await attendreListe();
    return p.evaluate((g) => eval(g).getStore().collect('str_REF'), GR);
  };
  const ligne = (r) => p.evaluate(([g, r]) => {
    const gr = eval(g); const i = gr.getStore().findExact('str_REF', r); if (i < 0) { return null; }
    const n = gr.getView().getNode(i); const col = gr.query('gridcolumn[dataIndex=str_STATUT]')[0];
    const cell = n.querySelector('.x-grid-cell-' + col.getId());
    const info = cell.querySelector('.sugg-fusion-info');
    const vis = (itemId) => { const c = n.querySelector('.x-grid-cell-' + itemId); if (!c) { return 'absente'; }
      return Array.from(c.querySelectorAll('.x-action-col-icon')).some((ic) => !ic.classList.contains('x-hide-display') && ic.offsetWidth > 0); };
    return { statut: (cell.querySelector('.statut-sugg') || cell).textContent.trim(), info: info ? info.getAttribute('data-qtip') : null,
      celluleQtip: cell.getAttribute('data-qtip') || (cell.querySelector('[data-qtip]') || { getAttribute: () => null }).getAttribute('data-qtip'),
      modifier: vis('modifierLigne'), csv: vis('csvLigne'), pharmaml: vis('commanderPharmaMl'), marquer: vis('marquerCommandee'),
      eclater: vis('eclaterLigne'), cloner: vis('clonerLigne'), voir: vis('voirLigne'), garde: gr.getStore().getAt(i).get('str_GARDE_FOU') || '' };
  }, [GR, r]);
  const cocher = async (r) => {
    await p.evaluate(([g, r]) => { const gr = eval(g); const i = gr.getStore().findExact('str_REF', r);
      gr.getView().getNode(i).querySelector('.x-grid-checkcolumn').setAttribute('data-e2e', 'coche-' + r); }, [GR, r]);
    await p.click(`[data-e2e="coche-${r}"]`);
    await p.waitForTimeout(250);
  };
  const cliquerIcone = async (r, itemId) => {
    await p.evaluate(([g, r, itemId]) => { const gr = eval(g); const i = gr.getStore().findExact('str_REF', r);
      const ic = Array.from(gr.getView().getNode(i).querySelectorAll('.x-grid-cell-' + itemId + ' .x-action-col-icon')).filter((x) => !x.classList.contains('x-hide-display'))[0];
      if (ic) { ic.setAttribute('data-e2e', 'icone-' + itemId + '-' + r); } }, [GR, r, itemId]);
    await p.click(`[data-e2e="icone-${itemId}-${r}"]`, { timeout: 5000 });
  };
  /* FUSIONNER : confirmation dans le bouton (nouveau) ; l'ancien code ouvrait une fenêtre « Oui / Non » */
  const fusionner = async (choixGrossiste) => {
    await p.click('text=FUSIONNER');
    await p.waitForTimeout(600);
    if (await p.evaluate(() => Ext.MessageBox.isVisible())) {
      await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.yes.getId()));
    } else {
      await p.click('.prestige-confirmer-bouton');
    }
    if (choixGrossiste) {
      await p.waitForSelector('.x-window:visible >> text=Choisir le grossiste de la fusion', { timeout: 15000 });
      const t = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window[title=Choisir le grossiste de la fusion]')[0]; const c = w.down('#grossisteFusion');
        c.getEl().down('.x-form-trigger').dom.setAttribute('data-e2e', 'choix-g'); return true; });
      if (t) { await p.click('[data-e2e=choix-g]'); }
      await p.locator('.x-boundlist:visible li', { hasText: choixGrossiste }).first().click();
      await p.locator('.x-window:visible .x-btn', { hasText: 'Fusionner' }).first().click();
    }
    await p.waitForTimeout(1500);
    if (await p.evaluate(() => Ext.MessageBox.isVisible())) {
      const msg = await p.evaluate(() => Ext.MessageBox.msg.getEl().dom.textContent);
      await p.click('#' + await p.evaluate(() => (Ext.MessageBox.msgButtons.ok.isVisible() ? Ext.MessageBox.msgButtons.ok : Ext.MessageBox.msgButtons.yes).getId()));
      await p.waitForTimeout(500);
      return msg;
    }
    await attendreListe();
    return '';
  };
  const survolerInfo = async (r) => {
    await p.evaluate(([g, r]) => { const gr = eval(g); const i = gr.getStore().findExact('str_REF', r);
      const ic = gr.getView().getNode(i).querySelector('.sugg-fusion-info'); if (ic) { ic.setAttribute('data-e2e', 'info-' + r); } }, [GR, r]);
    if (!(await p.$(`[data-e2e="info-${r}"]`))) { return null; }
    await p.hover(`[data-e2e="info-${r}"]`);
    await p.waitForTimeout(1300);
    const tip = await p.evaluate(() => Array.from(document.querySelectorAll('.x-tip')).filter((t) => t.offsetParent !== null).map((t) => t.textContent.trim()).join(' '));
    await p.mouse.move(5, 5);
    await p.waitForTimeout(300);
    return tip;
  };
  try {
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(1500);

    /* F. défaut ancien : « Modifier » sur une clôturée ne la repasse plus EN COURS */
    await chercher(ref('F1'));
    await cliquerIcone(ref('F1'), 'modifierLigne').catch(async () => {
      /* ancien code : la colonne n'a pas d'itemId, on clique l'icône « Modifier » par son image */
      await p.evaluate(([g, r]) => { const gr = eval(g); const i = gr.getStore().findExact('str_REF', r);
        const col = gr.query('actioncolumn').filter((c) => c.items && c.items[0] && c.items[0].tooltip === 'Modifier')[0];
        gr.getView().getNode(i).querySelector('.x-grid-cell-' + col.getId() + ' .x-action-col-icon').setAttribute('data-e2e', 'modif-ancien'); }, [GR, ref('F1')]);
      await p.click('[data-e2e=modif-ancien]');
    });
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.isVisible() && !g.getStore().isLoading(); }, null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await require('../support/question-nettoyage-suggestion').repondre(p);
    ok('F. « Modifier » sur une clôturée : elle reste clôturée (avant : EN COURS)', statut('F1') === 'cloturee', statut('F1'));
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(1200);

    /* Fusions, groupe par groupe, par les vrais clics */
    for (const gk of Object.keys(ATTENDU)) {
      const at = ATTENDU[gk];
      const membres = GROUPES[gk].map((s) => s[0]);
      const refs = await chercher(M + gk);
      ok(`${gk}. La liste montre les ${membres.length} suggestions`, membres.every((k) => refs.indexOf(ref(k)) >= 0), JSON.stringify(refs));
      for (const k of membres) { await cocher(ref(k)); }
      const msg = await fusionner(at.grossiste ? libG[at.grossiste - 1] : null);
      ok(`${gk}. Fusion acceptée sans message d'erreur`, !/échou|impossible|introuvable/i.test(msg), msg);
      const sources = membres.filter((k) => k !== at.cible);
      ok(`${gk}. Statut de la cible en base : ${at.statut}`, statut(at.cible) === at.statut, statut(at.cible));
      ok(`${gk}. Sources gardées, statut « fusionnee », sans ligne`, sources.every((k) => statut(k) === 'fusionnee' && nbLignes(k) === 0),
        sources.map((k) => statut(k) + '/' + nbLignes(k)).join(','));
      ok(`${gk}. Cohérence : quantités de la cible = somme des sources par produit (même produit cumulé)`, qteParProduit(at.cible) === sommes[gk],
        qteParProduit(at.cible) + ' // ' + sommes[gk]);
      ok(`${gk}. Une seule ligne par produit dans la cible (aucun doublon)`, q(`SELECT COUNT(*) FROM (SELECT lg_FAMILLE_ID FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${id(at.cible)}'`
        + ' GROUP BY lg_FAMILLE_ID HAVING COUNT(*) > 1) x') === '0' && nbLignes(at.cible) === sommes[gk].split('|').length, nbLignes(at.cible));
      if (at.grossiste) {
        ok(`${gk}. Grossistes différents : la cible et toutes ses lignes au grossiste choisi`, q(`SELECT lg_GROSSISTE_ID FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id(at.cible)}'`) === G[at.grossiste - 1]
          && q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${id(at.cible)}' AND lg_GROSSISTE_ID <> '${G[at.grossiste - 1]}'`) === '0');
      }
      const prov = provenance(at.cible);
      ok(`${gk}. Provenance en base : chaque source avec son statut et son mode d'origine, dans l'ordre`,
        prov === [at.cible].concat(sources).map((k) => { const s = GROUPES[gk].find((x) => x[0] === k); return ref(k) + '/' + s[1] + '/' + (s[2] || ''); }).join(';'), prov);
      ok(`${gk}. Rapprochement : bulle reconstruite depuis la base = texte attendu`, bulleDepuisBase(prov) === at.bulle, bulleDepuisBase(prov));
      const refs2 = await chercher(M + gk);
      ok(`${gk}. Liste par défaut : seule la cible reste visible`, JSON.stringify(refs2) === JSON.stringify([ref(at.cible)]), JSON.stringify(refs2));
      const l = await ligne(ref(at.cible));
      ok(`${gk}. Écran : statut « ${at.statut === 'cloturee' ? 'CLÔTURÉE' : 'MANUELLE'} »`, l && l.statut === (at.statut === 'cloturee' ? 'CLÔTURÉE' : 'MANUELLE'), JSON.stringify(l));
      ok(`${gk}. Rapprochement : bulle (i) à l'écran = texte attendu = base`, l && l.info === at.bulle && l.info === bulleDepuisBase(prov), l && l.info);
      const tip = await survolerInfo(ref(at.cible));
      ok(`${gk}. Le survol de (i) affiche la bulle`, tip && tip.indexOf(at.bulle) >= 0, tip);
      /* décision du 21/12 : modifiable et commandable comme une suggestion normale */
      ok(`${gk}. Modifiable : Modifier, CSV, PharmaML, « Marquer commandée », Cloner et Voir présents`,
        l && l.modifier === true && l.csv === true && l.pharmaml === true && l.marquer === true && l.cloner === true && l.voir === true, JSON.stringify(l));
      ok(`${gk}. Rapprochement : garde-fou en base = texte attendu (${GARDE[gk] ? 'lignes déjà commandées' : 'aucun'})`,
        gardeFouDepuisBase(dejaCommandee(at.cible)) === GARDE[gk] || (!GARDE[gk] && dejaCommandee(at.cible) === ''), dejaCommandee(at.cible) + ' // ' + GARDE[gk]);
      ok(`${gk}. Rapprochement : garde-fou de la ligne à l'écran = attendu = base`, l && l.garde === GARDE[gk], l && l.garde);
    }

    /* Rapprochement du contenu : consultation de la cible A1 (fenêtre en lecture seule) = base */
    await chercher(M + 'A');
    await cliquerIcone(ref('A1'), 'voirLigne').catch(() => {});
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /consultation seule/.test(w.title || '') && !w.down('grid').getStore().isLoading()), null, { timeout: 20000 }).catch(() => {});
    const vue = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /consultation seule/.test(x.title || ''))[0];
      if (!w) { return null; } const st = w.down('grid').getStore(); /* le code affiché est celui du grossiste quand il existe : on rapproche par l'identifiant du produit */
      const r = st.getRange().map((x) => (x.raw.lg_FAMILLE_ID || x.get('lg_FAMILLE_ID')) + '=' + x.get('int_NUMBER')).sort().join('|'); w.close(); return r; });
    const baseA1 = q(`SELECT GROUP_CONCAT(CONCAT(d.lg_FAMILLE_ID, '=', d.int_NUMBER) ORDER BY CONCAT(d.lg_FAMILLE_ID, '=', d.int_NUMBER) SEPARATOR '|') FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = '${id('A1')}'`);
    ok('Rapprochement : consultation de la cible = base, ligne par ligne', vue === baseA1, vue + ' // ' + baseA1);

    /* --- Décision du 21/12 : modification permise, par les vrais clics (Modifier, cellule QTE, saisie, Entrée) --- */
    let commandes = 0, envoisPml = 0;
    p.on('request', (r) => { if (/e2e=direct/.test(r.url())) { return; } if (/suggestion\/[^/]+\/commandee/.test(r.url())) { commandes++; } if (/pharmaml/i.test(r.url()) && r.method() !== 'GET') { envoisPml++; } });
    const ouvrirListe = async () => {
      await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
      await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
      await p.waitForTimeout(1200);
    };
    const ouvrirSuggestion = async (k) => {
      await chercher(ref(k));
      await cliquerIcone(ref(k), 'modifierLigne');
      await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.isVisible() && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
      await p.waitForTimeout(1200);
      await require('../support/question-nettoyage-suggestion').repondre(p);
    };
    const saisirQte = async (famille, v) => {
      const ids = await p.evaluate((f) => { const g = Ext.getCmp('gridpanelSuggestionID'), st = g.getStore();
        const col = g.columns.filter((c) => c.dataIndex === 'int_NUMBER' && c.getEditor && c.getEditor())[0];
        return { ligne: g.getView().getNode(st.getAt(st.findExact('lg_FAMILLE_ID', f))).id, col: col.getId() }; }, famille);
      const cq = p.locator('#' + ids.ligne + ' td.x-grid-cell-' + ids.col);
      await p.waitForTimeout(600);
      const r = await cq.evaluate((td) => { const b = td.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
      await p.mouse.click(r.x, r.y);
      await p.waitForTimeout(400);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(v));
      const rep = p.waitForResponse((x) => x.url().includes('/suggestion/item/update-qte-cmde'), { timeout: 30000 }).catch(() => null);
      await p.keyboard.press('Enter');
      const rr = await rep;
      await p.waitForTimeout(800);
      return rr ? rr.status() : null;
    };
    /* Entrée sur la DERNIÈRE ligne = fin de saisie (clôture puis question du fichier CSV, parcours d'octobre) : la
       modification simple se fait sur la première ligne */
    const familleLigne = (rang) => p.evaluate((n) => { const st = Ext.getCmp('gridpanelSuggestionID').getStore(); return st.getAt(n < 0 ? st.getCount() - 1 : n).get('lg_FAMILLE_ID'); }, rang);
    const qteLigne = (k, f) => Number(q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${id(k)}' AND lg_FAMILLE_ID = '${f}'`));
    let delta = 0;

    /* A1 : cible de clôturées seules -> la saisie passe, elle reste clôturée, la bulle reste */
    await ouvrirSuggestion('A1');
    const fA = await familleLigne(0), qA = qteLigne('A1', fA);
    const hA = await saisirQte(fA, qA + 1);
    delta += 1;
    ok('Modification : saisie d\'une quantité dans A1 (fusion de clôturées) acceptée et enregistrée', hA === 200 && qteLigne('A1', fA) === qA + 1, hA + ' ' + qteLigne('A1', fA));
    ok('Modification : A1 reste « cloturee » (fusion de clôturées seules)', statut('A1') === 'cloturee', statut('A1'));
    /* sans garde-fou, « Exporter CSV » demande comme avant « Exporter : passe Commandée ? » (rien d'envoyé) */
    const c0 = commandes;
    await p.click('#btn_export_csv');
    await p.waitForTimeout(700);
    const texteA = await p.evaluate(() => Ext.getCmp('btn_export_csv').getText());
    ok('Sans lignes déjà commandées : premier clic « Exporter : passe Commandée ? », comme avant, rien d\'envoyé', texteA === 'Exporter : passe Commandée ?' && commandes === c0, texteA);
    await p.waitForTimeout(5500);
    /* Codex 21/12 (contre-vérification 4, point 15.1) : un autre poste fusionne une commandée dans A1 pendant que l'écran
       est ouvert (garde-fou lu vide à l'ouverture) : le serveur refuse l'export confirmé sans garde-fou ; le clic
       suivant relit le garde-fou et le montre (l'utilisateur n'est pas bloqué sur un refus répété) */
    exec(`UPDATE t_suggestion_order SET str_DEJA_COMMANDEE = CONCAT('19/12/2026', CHAR(31), 'CSV') WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}'`);
    await p.click('#btn_export_csv');
    await p.waitForTimeout(700);
    await p.click('#btn_export_csv');
    await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 10000 }).catch(() => {});
    const refusConcurrent = await p.evaluate(() => (Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.textContent : ''));
    if (refusConcurrent) { await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.ok.getId())); }
    await p.waitForTimeout(500);
    ok('Garde-fou apparu entre-temps : export confirmé refusé par le serveur, rien de commandé', /déjà commandées/.test(refusConcurrent)
      && statut('A1') === 'cloturee' && q(`SELECT IFNULL(str_MODE_COMMANDE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}'`) === '', refusConcurrent);
    await p.click('#btn_export_csv');
    await p.waitForTimeout(900);
    const texteRelu = await p.evaluate(() => Ext.getCmp('btn_export_csv').getText());
    ok('Après ce refus, le clic suivant relit le garde-fou et l\'affiche dans le bouton', texteRelu === 'Contient des lignes déjà commandées le 19/12/2026 (CSV) — cliquer encore pour commander', texteRelu);
    await p.waitForTimeout(5500);
    exec(`UPDATE t_suggestion_order SET str_DEJA_COMMANDEE = NULL WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}'`);
    /* Codex 21/12 (contre-vérification 5, point 18) : A1 fusionnée ailleurs pendant que son écran est ouvert (source en
       lecture seule) : l'export est refusé avec un message ; pas de fichier, l'application reste affichée */
    exec(`UPDATE t_suggestion_order SET str_STATUT = 'fusionnee' WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}'`);
    const urlAvant = p.url();
    await p.click('#btn_export_csv');
    await p.waitForTimeout(700);
    await p.click('#btn_export_csv');
    await p.waitForTimeout(2500);
    const etat18 = await p.evaluate(() => ({ app: typeof Ext !== 'undefined', alerte: typeof Ext !== 'undefined' && Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.textContent : '' })).catch(() => ({ app: false, alerte: '' }));
    ok('Suggestion fusionnée entre-temps : export refusé avec un message, pas de fichier, l\'application reste affichée',
      etat18.app && p.url() === urlAvant && /fusionnée/.test(etat18.alerte) && statut('A1') === 'fusionnee', JSON.stringify(etat18) + ' ' + p.url());
    if (etat18.alerte) { await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.ok.getId())); }
    exec(`UPDATE t_suggestion_order SET str_STATUT = 'cloturee' WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}'`);
    /* Codex 21/12 (contre-vérification 5, point 12.3) : demande mobile rejouée (même X-Client-Ref) après l'apparition d'un
       garde-fou : la même demande rend son jeton d'origine (rien n'est relancé) ; grossiste sans lien PharmaML */
    const cle = M + 'REF-' + Date.now();
    const envoi = (k) => p.evaluate(async ([sid, k]) => (await fetch('../api/v1/suggestion-pharmaml/' + encodeURIComponent(sid) + '/envoi?e2e=direct',
      { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Client-Ref': k } })).json(), [id('A1'), k]);
    const e1 = await envoi(cle);
    await p.waitForTimeout(2500);
    exec(`UPDATE t_suggestion_order SET str_DEJA_COMMANDEE = CONCAT('19/12/2026', CHAR(31), 'CSV') WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}'`);
    const e2 = await envoi(cle);
    const e3 = await envoi(cle + '-autre');
    ok('Demande mobile rejouée après un garde-fou : même jeton rendu ; une nouvelle demande est refusée (GARDE_FOU)',
      e1.success === true && !!e1.jeton && e2.jeton === e1.jeton && e3.success === false && e3.code === 'GARDE_FOU' && q('SELECT COUNT(*) FROM t_order') === commandesAvant,
      JSON.stringify([e1, e2, e3]));
    exec(`UPDATE t_suggestion_order SET str_DEJA_COMMANDEE = NULL WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}'; DELETE FROM mobile_client_ref WHERE ref LIKE '${M}REF-%';`);
    await ouvrirListe();
    const lA1 = (await chercher(ref('A1')), await ligne(ref('A1')));
    ok('Modification : A1 « CLÔTURÉE », bulle (i) gardée', lA1 && lA1.statut === 'CLÔTURÉE' && lA1.info === ATTENDU.A.bulle, JSON.stringify(lA1));

    /* B1 : cible de commandées -> la première saisie la repasse MANUELLE ; bulle et garde-fou gardés */
    await ouvrirSuggestion('B1');
    ok('Ouverture de B1 (clôturée) : statut inchangé', statut('B1') === 'cloturee', statut('B1'));
    const fB = await familleLigne(0), qB = qteLigne('B1', fB);
    const hB = await saisirQte(fB, qB + 1);
    delta += 1;
    ok('Modification : saisie dans B1 (fusion de commandées) acceptée et enregistrée', hB === 200 && qteLigne('B1', fB) === qB + 1, hB + ' ' + qteLigne('B1', fB));
    ok('Modification : B1 repasse « is_Process » (MANUELLE) dès la première modification', statut('B1') === 'is_Process', statut('B1'));
    ok('Modification : provenance et garde-fou gardés en base', provenance('B1').split(';').length === 2 && gardeFouDepuisBase(dejaCommandee('B1')) === GARDE.B, provenance('B1') + ' / ' + dejaCommandee('B1'));
    await ouvrirListe();
    await chercher(ref('B1'));
    const lB1 = await ligne(ref('B1'));
    ok('Écran après modification : « MANUELLE », bulle (i) gardée, garde-fou gardé', lB1 && lB1.statut === 'MANUELLE' && lB1.info === ATTENDU.B.bulle && lB1.garde === GARDE.B, JSON.stringify(lB1));
    /* réouverture (MANUELLE -> EN COURS, comme toute manuelle) : la bulle survit */
    await ouvrirSuggestion('B1');
    ok('Réouverture de B1 : bulle (i) et garde-fou toujours en base', provenance('B1').split(';').length === 2 && gardeFouDepuisBase(dejaCommandee('B1')) === GARDE.B, statut('B1'));
    /* fin de saisie (Entrée sur la dernière ligne) : clôture et question d'avant, qui rappelle les lignes déjà commandées ;
       « Non » : clôturée, rien d'envoyé */
    const fB2 = await familleLigne(-1), qB2 = qteLigne('B1', fB2);
    const cFin = commandes;
    await saisirQte(fB2, qB2 + 1);
    delta += 1;
    /* la fenêtre de fin de saisie : celle qui est affichée (boîte dédiée quand il y a un garde-fou) */
    const boite = '(Ext.ComponentQuery.query("messagebox").filter((w) => w.isVisible())[0])';
    const ouiPartage = await p.evaluateHandle(() => Ext.MessageBox.msgButtons.yes.handler);
    await p.waitForFunction((b) => !!eval(b), boite, { timeout: 15000 }).catch(() => {});
    const question = await p.evaluate((b) => { const w = eval(b); return w ? w.msg.getEl().dom.textContent : ''; }, boite);
    ok('Fin de saisie : la question du fichier CSV rappelle les lignes déjà commandées (même fenêtre qu\'avant)', question.indexOf(GARDE.B.replace(' — cliquer encore pour commander', '')) >= 0
      && /générer le fichier CSV/.test(question), question);
    /* Codex 21/12 (contre-vérification 2, point 3.5) : « Oui » se confirme dans le bouton ; le premier clic n'envoie rien */
    if (question) { await p.click('#' + await p.evaluate((b) => eval(b).msgButtons.yes.getId(), boite)); }
    await p.waitForTimeout(700);
    const oui = await p.evaluate((b) => { const w = eval(b); return { visible: !!w, texte: w ? w.msgButtons.yes.getText() : null }; }, boite);
    ok('Fin de saisie : premier clic sur « Oui », le bouton affiche le garde-fou, la fenêtre reste, rien d\'envoyé', oui.visible && oui.texte === GARDE.B && commandes === cFin, JSON.stringify(oui));
    /* Codex 21/12 (contre-vérification 3, point 6.2) : le « Oui » armé ne touche pas la boîte partagée des autres écrans */
    ok('Fin de saisie : la boîte partagée Ext.MessageBox garde son « Oui » d\'origine (autres fenêtres non touchées)',
      await p.evaluate((h) => Ext.MessageBox.msgButtons.yes.handler === h && !Ext.MessageBox.msgButtons.yes.prestigeConfirmation, ouiPartage));
    if (await p.evaluate((b) => !!eval(b), boite)) { await p.click('#' + await p.evaluate((b) => eval(b).msgButtons.no.getId(), boite)); }
    await p.waitForTimeout(1500);
    if (await p.evaluate(() => !Ext.ComponentQuery.query('i_sugg_manager').some((x) => x.isVisible()))) { await ouvrirListe(); }
    ok('Fin de saisie, « Non » : B1 clôturée, rien d\'envoyé', statut('B1') === 'cloturee' && commandes === cFin && qteLigne('B1', fB2) === qB2 + 1, statut('B1'));
    /* Codex 21/12 (contre-vérification 3, point 5.2) : lecture du garde-fou en échec (réseau) : rien n'est commandé, et le
       bouton reste utilisable une fois l'alerte fermée */
    await p.route(ROUTE_GARDE_FOU, (r) => r.fulfill({ status: 500, body: 'erreur' }));
    await ouvrirSuggestion('B1');
    /* Codex 21/12 (contre-vérification 2, point 11) : valider la même quantité n'est pas une modification */
    const fB3 = await familleLigne(0), qB3 = qteLigne('B1', fB3);
    const hB3 = await saisirQte(fB3, qB3);
    ok('Quantité validée sans changement : B1 reste « cloturee »', statut('B1') === 'cloturee' && qteLigne('B1', fB3) === qB3, hB3 + ' ' + statut('B1'));
    const cPanne = commandes;
    await p.click('#btn_export_csv');
    await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 10000 }).catch(() => {});
    const alertePanne = await p.evaluate(() => (Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.textContent : ''));
    if (alertePanne) { await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.ok.getId())); }
    await p.waitForTimeout(400);
    const btnPanne = await p.evaluate(() => ({ actif: !Ext.getCmp('btn_export_csv').isDisabled(), texte: Ext.getCmp('btn_export_csv').getText() }));
    ok('Garde-fou illisible (panne réseau) : alerte, rien de commandé, bouton « Exporter CSV » rendu utilisable', /rien n'a été commandé/.test(alertePanne)
      && btnPanne.actif && commandes === cPanne && statut('B1') === 'cloturee', JSON.stringify(btnPanne) + ' ' + alertePanne);
    await p.unroute(ROUTE_GARDE_FOU);
    /* garde-fou dans « Exporter CSV » : premier clic, le bouton l'affiche, rien n'est envoyé ; second clic, l'export */
    const statutAvantExport = statut('B1');
    const c1 = commandes;
    await p.click('#btn_export_csv');
    await p.waitForTimeout(700);
    const texteB = await p.evaluate(() => Ext.getCmp('btn_export_csv').getText());
    const fenetres = await p.evaluate(() => Ext.ComponentQuery.query('messagebox').some((w) => w.isVisible()));
    ok('Garde-fou « Exporter CSV » : le premier clic affiche le texte attendu dans le bouton, sans fenêtre', texteB === GARDE.B && !fenetres, texteB);
    ok('Garde-fou : au premier clic, aucune commande (aucun appel, statut et mode inchangés)', commandes === c1 && statut('B1') === statutAvantExport
      && q(`SELECT IFNULL(str_MODE_COMMANDE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('B1')}'`) === '', commandes - c1);
    const dlB = p.waitForEvent('download', { timeout: 30000 });
    await p.click('#btn_export_csv');
    const fichierB = require('fs').readFileSync(await (await dlB).path(), 'utf8');
    await p.waitForTimeout(1500);
    ok('Garde-fou : le second clic commande (commandée, mode CSV)', commandes === c1 + 1 && q(`SELECT CONCAT(str_STATUT, '|', IFNULL(str_MODE_COMMANDE, '')) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('B1')}'`) === 'commandee|CSV', commandes - c1);
    const qtesFichier = (t) => t.split(/\r?\n/).slice(1).filter((x) => /;/.test(x)).map((x) => Number(x.split(';')[1])).sort((a, b) => a - b).join('|');
    const qtesBase = (k) => q(`SELECT GROUP_CONCAT(int_NUMBER ORDER BY int_NUMBER SEPARATOR '|') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${id(k)}'`);
    ok('Rapprochement : fichier CSV de B1 = base (mêmes quantités, une ligne par produit)', qtesFichier(fichierB) === qtesBase('B1'), qtesFichier(fichierB) + ' // ' + qtesBase('B1'));
    await ouvrirListe();

    /* icônes de la liste : « Marquer commandée » (H1) */
    const confirmIcone = p.locator('.prestige-confirmer-icone').first();
    await chercher(ref('H1'));
    const c2 = commandes;
    await cliquerIcone(ref('H1'), 'marquerCommandee');
    await confirmIcone.waitFor({ state: 'visible', timeout: 5000 });
    const texteH = (await confirmIcone.textContent()).trim();
    const fenH = await p.evaluate(() => Ext.MessageBox.isVisible());
    ok('Garde-fou « Marquer commandée » : le premier clic affiche le texte attendu dans l\'icône, sans fenêtre, rien d\'envoyé', texteH === GARDE.H && !fenH && commandes === c2 && statut('H1') === 'cloturee', texteH);
    await p.waitForTimeout(600);
    await confirmIcone.click();
    await p.waitForTimeout(1500);
    ok('Garde-fou : le second clic marque H1 commandée (mode MANUEL)', commandes === c2 + 1 && q(`SELECT CONCAT(str_STATUT, '|', IFNULL(str_MODE_COMMANDE, '')) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('H1')}'`) === 'commandee|MANUEL', commandes - c2);

    /* sans garde-fou (A1) : la confirmation d'avant (fenêtre Oui / Non) ne change pas ; « Non » : rien */
    await chercher(ref('A1'));
    await cliquerIcone(ref('A1'), 'marquerCommandee');
    await p.waitForTimeout(700);
    const fenA = await p.evaluate(() => Ext.MessageBox.isVisible());
    if (fenA) { await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.no.getId())); }
    await p.waitForTimeout(500);
    ok('Sans lignes déjà commandées : « Marquer commandée » garde sa confirmation d\'avant ; « Non » ne change rien', fenA && statut('A1') === 'cloturee', String(fenA));

    /* icône CSV (C2) : garde-fou au lieu de « Confirmer ? » */
    await chercher(ref('C2'));
    const c3 = commandes;
    await cliquerIcone(ref('C2'), 'csvLigne');
    await confirmIcone.waitFor({ state: 'visible', timeout: 5000 });
    const texteC = (await confirmIcone.textContent()).trim();
    ok('Garde-fou icône CSV : le premier clic affiche le texte attendu, rien d\'envoyé', texteC === GARDE.C && commandes === c3 && statut('C2') === 'cloturee', texteC);
    await p.waitForTimeout(600);
    const dlC = p.waitForEvent('download', { timeout: 30000 });
    await confirmIcone.click();
    const fichierC = require('fs').readFileSync(await (await dlC).path(), 'utf8');
    await p.waitForTimeout(1500);
    ok('Garde-fou : le second clic commande C2 (CSV) et sert le fichier', commandes === c3 + 1 && q(`SELECT CONCAT(str_STATUT, '|', IFNULL(str_MODE_COMMANDE, '')) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('C2')}'`) === 'commandee|CSV', commandes - c3);
    ok('Rapprochement : fichier CSV de C2 = base', qtesFichier(fichierC) === qtesBase('C2'), qtesFichier(fichierC) + ' // ' + qtesBase('C2'));

    /* Garde-fou côté serveur (21/12) : appels directs des routes de commande, sans l'indicateur du second clic, sur D1
       (lignes déjà commandées) : tous refusés, rien d'écrit (statut, mode, commande, suggestion, envoi) */
    const avantDirect = { st: statut('D1'), mode: q(`SELECT IFNULL(str_MODE_COMMANDE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('D1')}'`),
      ordres: q('SELECT COUNT(*) FROM t_order'), sugg: q('SELECT COUNT(*) FROM t_suggestion_order'), lignes: nbLignes('D1') };
    /* Codex 21/12 (contre-vérification 5, point 21.3) : photo des colonnes métier de D1 et de ses lignes */
    const photoD1 = () => q(`SELECT CONCAT_WS('|', str_STATUT, IFNULL(str_MODE_COMMANDE, ''), IFNULL(dt_COMMANDEE, ''), IFNULL(dt_CLOTURE, ''), IFNULL(dt_UPDATED, ''),`
      + ` IFNULL(lg_USER_COMMANDE_ID, ''), IFNULL(lg_ORDER_ID, ''), IFNULL(HEX(str_DEJA_COMMANDEE), ''), lg_GROSSISTE_ID) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('D1')}'`)
      + ' / ' + q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS(':', lg_SUGGESTION_ORDER_DETAILS_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, IFNULL(dt_UPDATED, ''))`
      + ` ORDER BY lg_SUGGESTION_ORDER_DETAILS_ID SEPARATOR ';'), '') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${id('D1')}'`);
    const photoAvant = photoD1();
    const sansPharmaMl = q(`SELECT COUNT(*) FROM t_suggestion_order o JOIN t_grossiste g ON g.lg_GROSSISTE_ID = o.lg_GROSSISTE_ID WHERE o.lg_SUGGESTION_ORDER_ID = '${id('D1')}'`
      + " AND IFNULL(g.str_URL_PHARMAML, '') = '' AND IFNULL(g.str_URL_PHARMAML_SECOURS, '') = ''") === '1';
    ok('Garde-fou serveur (précondition) : le grossiste de D1 n\'a aucun lien PharmaML (aucun envoi réel possible)', sansPharmaMl);
    const attenteAvant = q("SELECT COUNT(*) FROM t_pharmaml_attente");
    const direct = !sansPharmaMl ? {} : await p.evaluate(async (sid) => {
      const e = encodeURIComponent(sid), b = '../api/v1/';
      const appel = async (m, u) => { const r = await fetch(b + u, { method: m, headers: { 'Content-Type': /\/commandee/.test(u) ? 'application/x-www-form-urlencoded' : 'application/json' } });
        const t = await r.text(); let o = null; try { o = JSON.parse(t); } catch (x) { o = null; } return { s: r.status, code: o && o.code, ok: o && o.success, t: t.slice(0, 160) }; };
      /* du plus anodin au plus lourd ; arrêt au premier appel accepté (ancien code : rien d'irréversible n'est tenté) */
      const routes = [['commandeeManuel', 'POST', 'suggestion/' + e + '/commandee?mode=MANUEL&e2e=direct'],
        ['commandeeCsv', 'POST', 'suggestion/' + e + '/commandee?mode=CSV&e2e=direct'], ['fichierCsv', 'GET', 'suggestion/csv?id=' + e + '&e2e=direct'],
        ['cloner', 'PUT', 'commande/clone-suggestion-order/' + e + '?e2e=direct'], ['commander', 'GET', 'commande/transform-order/' + e + '?e2e=direct'],
        ['pharmaml', 'POST', 'suggestion-pharmaml/' + e + '?e2e=direct'], ['pharmamlEnvoi', 'POST', 'suggestion-pharmaml/' + e + '/envoi?e2e=direct']];
      const res = {};
      for (const [k, m, u] of routes) {
        res[k] = await appel(m, u);
        if (!(res[k].s === 409 || (res[k].ok === false && res[k].code === 'GARDE_FOU'))) { break; }
      }
      return res;
    }, id('D1'));
    /* contrat exact par route : 409 (REST de commande) ; 200 avec success:false et code GARDE_FOU (PharmaML, comme ses
       autres refus) */
    const refuse = (x, k) => x && (/^pharmaml/.test(k) ? x.s === 200 && x.ok === false && x.code === 'GARDE_FOU' : x.s === 409) && /déjà commandées/.test(x.t);
    ok('Garde-fou serveur : sans l\'indicateur du second clic, les 7 appels directs (CSV, marquer, fichier, PharmaML x2, Commander, Cloner) sont refusés',
      Object.keys(direct).length === 7 && Object.keys(direct).every((k) => refuse(direct[k], k)), JSON.stringify(direct));
    ok('Garde-fou serveur : rien d\'écrit (statut, mode, lignes, aucune commande, aucune suggestion créée)', statut('D1') === avantDirect.st
      && q(`SELECT IFNULL(str_MODE_COMMANDE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('D1')}'`) === avantDirect.mode
      && nbLignes('D1') === avantDirect.lignes && q('SELECT COUNT(*) FROM t_order') === avantDirect.ordres && q('SELECT COUNT(*) FROM t_suggestion_order') === avantDirect.sugg
      && q("SELECT COUNT(*) FROM t_pharmaml_attente") === attenteAvant && photoD1() === photoAvant && q(`SELECT IFNULL(lg_ORDER_ID, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('D1')}'`) === '',
      JSON.stringify(avantDirect));

    /* icône PharmaML (D1) : garde-fou au premier clic ; sans second clic, l'icône revient et rien n'est envoyé */
    await chercher(ref('D1'));
    const p0 = envoisPml, c4 = commandes;
    await cliquerIcone(ref('D1'), 'commanderPharmaMl');
    await confirmIcone.waitFor({ state: 'visible', timeout: 5000 });
    const texteD = (await confirmIcone.textContent()).trim();
    ok('Garde-fou icône PharmaML : le premier clic affiche le texte attendu, aucune fenêtre d\'envoi', texteD === GARDE.D
      && !(await p.evaluate(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /PharmaML/i.test(w.title || '')))), texteD);
    await p.waitForTimeout(5600);
    ok('Garde-fou : sans second clic, l\'icône revient ; rien n\'est envoyé ni commandé', !(await confirmIcone.isVisible().catch(() => false)) && envoisPml === p0 && commandes === c4 && statut('D1') === 'cloturee', envoisPml - p0);
    /* bouton du bas « Commander par PharmaML » (D1 cochée) : garde-fou dans le bouton, laissé expirer */
    await cocher(ref('D1'));
    const btnPml = p.locator('.btn-commander-pml').filter({ hasText: 'Commander par PharmaML' }).first();
    await btnPml.click();
    await p.waitForTimeout(700);
    const texteBas = await p.evaluate(() => { const b = Ext.ComponentQuery.query('i_sugg_manager button').filter((x) => /btn-commander-pml/.test(x.cls || ''))[0]; return b ? b.getText() : null; });
    ok('Garde-fou bouton du bas « Commander par PharmaML » : le premier clic affiche le texte attendu', texteBas === GARDE.D
      && !(await p.evaluate(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /PharmaML/i.test(w.title || '')))), texteBas);
    await p.waitForTimeout(5600);
    const texteBasApres = await p.evaluate(() => { const b = Ext.ComponentQuery.query('i_sugg_manager button').filter((x) => /btn-commander-pml/.test(x.cls || ''))[0]; return b ? b.getText() : null; });
    ok('Garde-fou : sans second clic, le bouton revient ; rien n\'est envoyé', texteBasApres === 'Commander par PharmaML' && envoisPml === p0 && statut('D1') === 'cloturee', texteBasApres);
    await cocher(ref('D1'));
    /* Codex 21/12 (contre-vérification 3, point 7.3) : coche changée pendant la lecture du garde-fou de A1 (sans garde-fou)
       pour D1 (avec garde-fou) : rien ne part pour D1 sans son propre garde-fou */
    const listeTout = await chercher(M);
    if (listeTout.indexOf(ref('A1')) >= 0 && listeTout.indexOf(ref('D1')) >= 0) {
      const lectures = [];
      const surRequete = (r) => { if (/suggestion-pharmaml\//.test(r.url())) { lectures.push(r.url()); } };
      p.on('request', surRequete);
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('i_sugg_manager #btnToutDecocher')[0].getId()));
      await p.waitForTimeout(500);
      await p.route(ROUTE_GARDE_FOU, async (r) => { await new Promise((f) => setTimeout(f, 2500)); await r.continue(); });
      await cocher(ref('A1'));
      const cochesDepart = await p.evaluate(() => suggCheckedIds.length);
      await btnPml.click();
      await cocher(ref('A1'));
      await cocher(ref('D1'));
      await p.waitForTimeout(3500);
      const alerte = await p.evaluate(() => (Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.textContent : ''));
      ok('Bouton du bas : coche changée pendant la vérification, rien ne part pour l\'autre suggestion (aucune lecture PharmaML, alerte)',
        cochesDepart === 1 && lectures.length === 0 && /a changé/.test(alerte) && envoisPml === p0, cochesDepart + ' ' + JSON.stringify(lectures) + ' ' + alerte);
      if (alerte) { await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.ok.getId())); }
      /* fenêtre PharmaML ouverte par l'ancien code : refermée (« Non »), rien n'est envoyé */
      for (let i = 0; i < 3 && await p.evaluate(() => Ext.MessageBox.isVisible()); i++) {
        await p.click('#' + await p.evaluate(() => (Ext.MessageBox.msgButtons.no.isVisible() ? Ext.MessageBox.msgButtons.no : Ext.MessageBox.msgButtons.ok).getId()));
        await p.waitForTimeout(400);
      }
      p.off('request', surRequete);
      await p.unroute(ROUTE_GARDE_FOU);
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('i_sugg_manager #btnToutDecocher')[0].getId()));
      await p.waitForTimeout(500);
    } else {
      ok('Bouton du bas : A1 et D1 sur la même page de la liste (précondition)', false, JSON.stringify(listeTout));
    }

    /* Codex 21/12 (contre-vérification 2, point 14) : éclatement de D1 (icône, nombre 2, OK) : le morceau garde le garde-fou */
    const gardeD1 = dejaCommandee('D1');
    await chercher(ref('D1'));
    const repEcl = p.waitForResponse((x) => x.url().includes('/suggestion/eclater'), { timeout: 30000 }).catch(() => null);
    await cliquerIcone(ref('D1'), 'eclaterLigne');
    await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 10000 });
    await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.ok.getId()));
    const rEcl = await repEcl;
    const jEcl = rEcl ? await rEcl.json().catch(() => null) : null;
    const morceaux = jEcl && jEcl.morceaux ? jEcl.morceaux.map((m) => m.suggestionId).filter((x) => x !== id('D1')) : [];
    morceaux.forEach((x) => EXTRA.push(x));
    await p.waitForTimeout(1500);
    if (await p.evaluate(() => Ext.MessageBox.isVisible())) { await p.click('#' + await p.evaluate(() => (Ext.MessageBox.msgButtons.ok.isVisible() ? Ext.MessageBox.msgButtons.ok : Ext.MessageBox.msgButtons.yes).getId())); }
    const gardeMorceau = morceaux.length ? q(`SELECT IFNULL(str_DEJA_COMMANDEE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${morceaux[0]}'`) : '';
    ok('Éclatement : chaque morceau garde le garde-fou de la suggestion éclatée', morceaux.length === 1 && gardeD1 !== '' && gardeMorceau === gardeD1, JSON.stringify(jEcl) + ' / ' + gardeMorceau);

    /* Codex 21/12 (contre-vérification 2, point 3.8) : clonage de C2 (garde-fou dans l'icône, puis la confirmation d'avant) */
    await chercher(ref('C2'));
    const repClone = p.waitForResponse((x) => x.url().includes('/clone-suggestion-order/'), { timeout: 30000 }).catch(() => null);
    await cliquerIcone(ref('C2'), 'clonerLigne');
    await confirmIcone.waitFor({ state: 'visible', timeout: 5000 });
    const texteClone = (await confirmIcone.textContent()).trim();
    ok('Garde-fou icône « Cloner » : le premier clic affiche le texte attendu', texteClone === GARDE.C, texteClone);
    await p.waitForTimeout(600);
    await confirmIcone.click();
    await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 10000 });
    await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.yes.getId()));
    const rClone = await repClone;
    const jClone = rClone ? await rClone.json().catch(() => null) : null;
    const copie = jClone && jClone.data ? jClone.data.lg_SUGGESTION_ORDER_ID : null;
    if (copie) { EXTRA.push(copie); }
    await p.waitForTimeout(1200);
    if (await p.evaluate(() => Ext.MessageBox.isVisible())) { await p.click('#' + await p.evaluate(() => (Ext.MessageBox.msgButtons.ok.isVisible() ? Ext.MessageBox.msgButtons.ok : Ext.MessageBox.msgButtons.yes).getId())); }
    const gardeCopie = copie ? q(`SELECT IFNULL(str_DEJA_COMMANDEE, '') FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${copie}'`) : '';
    ok('Clonage : la copie garde le garde-fou de C2', !!copie && gardeCopie !== '' && gardeCopie === dejaCommandee('C2'), JSON.stringify(jClone && jClone.success) + ' / ' + gardeCopie);

    /* héritage : E1 (contient des lignes commandées) fusionnée avec A1 -> la cible garde le garde-fou de E1 */
    const gardeE1 = dejaCommandee('E1');
    await chercher(M + '%1');
    for (const k of ['E1', 'A1']) { await cocher(ref(k)); }
    const msgH = await fusionner(null);
    const cibleH = statut('E1') === 'fusionnee' ? 'A1' : 'E1', sourceH = cibleH === 'A1' ? 'E1' : 'A1';
    ok('Héritage : fusion d\'une cible qui contient des lignes commandées avec une clôturée acceptée', !/échou|impossible|introuvable/i.test(msgH) && statut(sourceH) === 'fusionnee'
      && statut(cibleH) === 'is_Process', msgH + ' ' + statut(cibleH));
    ok('Héritage : le garde-fou de E1 passe à la nouvelle cible', gardeE1 !== '' && dejaCommandee(cibleH) === gardeE1 && gardeFouDepuisBase(dejaCommandee(cibleH)) === GARDE.E, dejaCommandee(cibleH));
    await chercher(ref(cibleH));
    const lH = await ligne(ref(cibleH));
    ok('Héritage : garde-fou de la ligne à l\'écran = attendu', lH && lH.garde === GARDE.E, lH && lH.garde);

    /* source fusionnée : toujours en lecture seule côté serveur */
    const csvA2 = await p.evaluate(async (i) => (await fetch('../api/v1/suggestion/csv?id=' + encodeURIComponent(i))).status, id('A2'));
    const ajoutA2 = await api('POST', '../api/v1/suggestion/item/add', { suggestionId: id('A2'), familleId: P[3], qte: 1 });
    const refusSource = await api('POST', '../api/v1/suggestion/merge-selection', { suggestionId: [id(cibleH), id('A2')], grossisteId: '' });
    ok('Source fusionnée : CSV refusé (409), ajout refusé (400), aucune ligne', csvA2 === 409 && ajoutA2.http === 400 && nbLignes('A2') === 0, csvA2 + '/' + ajoutA2.http);
    ok('Une source déjà fusionnée ne se fusionne plus', refusSource.success === false && statut('A2') === 'fusionnee', JSON.stringify(refusSource));

    /* Filtre « Fusionnée » : les sources se retrouvent, avec leur provenance */
    const fus = await chercher(M, 'Fusionnée');
    const sourcesAttendues = Object.keys(ATTENDU).flatMap((gk) => GROUPES[gk].map((s) => s[0]).filter((k) => k !== ATTENDU[gk].cible)).concat([sourceH]).map(ref).sort();
    ok('Filtre « Fusionnée » : toutes les sources, et elles seules', JSON.stringify(fus.slice().sort()) === JSON.stringify(sourcesAttendues), JSON.stringify(fus));
    const lA2 = await ligne(ref('A2'));
    ok('Source : « FUSIONNÉE », bulle « fusionnée dans A1 », statut d\'origine', lA2 && /FUSIONNÉE/.test(lA2.statut) && lA2.info && lA2.info.indexOf('Fusionnée dans ' + ref('A1')) >= 0
      && /clôturé/.test(lA2.info), JSON.stringify(lA2));
    const lC1 = await ligne(ref('C1'));
    ok('Source commandée CSV : bulle « fusionnée dans C2 », « commandé.csv »', lC1 && lC1.info && lC1.info.indexOf('Fusionnée dans ' + ref('C2')) >= 0 && /commandé\.csv/.test(lC1.info), JSON.stringify(lC1));
    ok('Source fusionnée : en lecture seule (ni Modifier, ni CSV, ni PharmaML, ni Marquer)', lA2 && !lA2.modifier && !lA2.csv && !lA2.pharmaml && !lA2.marquer, JSON.stringify(lA2));

    /* Ergonomie : 1280x600, l'icône (i) visible dans sa cellule et non recouverte */
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await chercher(M + 'D');
    const ergo = await p.evaluate((g) => { const gr = eval(g); const n = gr.getView().getNode(0); const ic = n && n.querySelector('.sugg-fusion-info');
      if (!ic) { return null; } const r = ic.getBoundingClientRect(); const c = ic.closest('td').getBoundingClientRect();
      return { dansCellule: r.left >= c.left && r.right <= c.right + 1 && r.top >= c.top && r.bottom <= c.bottom + 1, visible: r.width > 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight
        && (document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === ic || ic.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) }; }, GR);
    ok('Ergonomie 1280x600 : (i) visible dans la cellule du statut, non recouverte', ergo && ergo.dansCellule && ergo.visible, JSON.stringify(ergo));

    /* Bilan avant / après */
    ok(`Bilan : aucune suggestion supprimée (${TOUS.length} gardées)`, q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${IDS})`) === String(TOUS.length));
    const idsBilan = IDS + morceaux.map((x) => ",'" + x + "'").join('');
    ok('Bilan : quantité totale = avant + les saisies (aucune ligne perdue ni doublée ; morceaux d\'éclatement compris)', Number(q(`SELECT SUM(int_NUMBER) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${idsBilan})`)) === Number(qteTotaleAvant) + delta, qteTotaleAvant + ' + ' + delta);
    ok('Bilan : aucune commande créée (CSV et « marquer » changent le statut, PharmaML non envoyé)', q('SELECT COUNT(*) FROM t_order') === commandesAvant && envoisPml === 0, commandesAvant);
    ok('Bilan : aucun mouvement de stock, stock inchangé', q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${LISTE_P})`) === mvtAvant
      && q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID, lg_EMPLACEMENT_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE_P})`) === stockAvant);
    ok('Bilan : aucune ligne « retirée » écrite par la fusion', q(`SELECT COUNT(*) FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${IDS})`) === '0');
    const traces = q(`SELECT IFNULL(GROUP_CONCAT(str_TYPE_LOG ORDER BY str_TYPE_LOG), '') FROM t_event_log WHERE str_TYPE_LOG IN (${REFS}) AND str_DESCRIPTION LIKE 'Fusion d''une suggestion commandée dans ${M}%'`);
    ok('Bilan : une trace au journal par source commandée, et elles seules', traces === ['B2', 'C1', 'D2', 'D3', 'E2', 'H2', 'H3'].map(ref).join(','), traces);
    ok('Bilan : provenance écrite pour les seules cibles (2+2+2+3+2+3 lignes, puis 2 pour l\'héritage)', tableProvenance() && q(`SELECT COUNT(*) FROM t_suggestion_fusion WHERE lg_CIBLE_ID IN (${IDS})`) === '16');
    /* Centre de support : une source fusionnée (gardée sans ligne par construction) n'est pas « sans détail » */
    const ctrl = q("SELECT requete_sql FROM t_support_controle WHERE code = 'SUGGESTION_SANS_DETAIL'");
    ok('Bilan : le contrôle « suggestion sans ligne de détail » ne signale aucune source fusionnée',
      ctrl && q(`SELECT COUNT(*) FROM (${ctrl}) x WHERE x.id IN (${IDS})`) === '0', ctrl && q(`SELECT IFNULL(GROUP_CONCAT(x.ctx), '') FROM (${ctrl}) x WHERE x.id IN (${IDS})`));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/fusion-suggestion-2112-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    nettoyerSansTable();
    ok('Jeu d\'essai, provenance et traces retirés', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG IN (${REFS}) AND str_DESCRIPTION LIKE 'Fusion d''une suggestion commandée dans ${M}%'`) === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
