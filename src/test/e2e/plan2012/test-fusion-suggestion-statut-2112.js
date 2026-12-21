/* PLAN DU 20/12, POINT 2 : FUSION DE SUGGESTIONS DE REAPPRO, STATUT DE LA CIBLE ET BULLE (i) DE PROVENANCE.
 *
 * Demande : deux clôturées -> « CLÔTURÉE » + (i) « suggestion R1 et R2 fusionné et clôturé » ; deux commandées ->
 * « CLÔTURÉE » + (i) « suggestion R1 et R2 commandé et fusionné » ; deux commandées CSV -> « ... commandé.csv et
 * fusionné » (même logique pour PHARMAML et MANUEL). Décisions : la cible issue de clôturées / commandées est
 * VERROUILLÉE (plus de saisie, de CSV, de PharmaML, de « marquer commandée », de réouverture) ; cas mélangés :
 * « MANUELLE » dès qu'une source est encore modifiable, la bulle dit la provenance de chaque source ; trois sources :
 * « suggestion R1, R2 et R3 ... » ; les sources sont GARDÉES au statut « fusionnée dans R » (hors de la liste par
 * défaut, retrouvées par le filtre « Fusionnée »). Défaut ancien : rouvrir une clôturée la repassait « EN COURS ».
 *
 * Parcours réel (liste des suggestions, vrais clics : cases, FUSIONNER confirmé dans le bouton, choix du grossiste,
 * filtre, survol de l'icône (i), icônes de ligne), jeu d'essai marqué ZZE2E-F21 retiré à la fin :
 *  A. deux clôturées (même produit dans les deux)            -> CLÔTURÉE verrouillée, « fusionné et clôturé » ;
 *  B. deux commandées sans mode                              -> CLÔTURÉE verrouillée, « commandé et fusionné » ;
 *  C. deux commandées CSV de deux grossistes (choix du 2e)   -> CLÔTURÉE, « commandé.csv et fusionné », lignes au 2e ;
 *  D. clôturée + commandée PHARMAML + commandée MANUEL       -> CLÔTURÉE, provenance de chaque source ;
 *  E. en cours + commandée CSV                               -> MANUELLE, non verrouillée, provenance de chaque source ;
 *  H. trois commandées PHARMAML                              -> « suggestion R1, R2 et R3 commandé.pharmaml et fusionné » ;
 *  F. une clôturée seule, « Modifier »                       -> reste clôturée (défaut ancien : EN COURS).
 * Rapprochement : bulle à l'écran = texte attendu = provenance relue en base ; contenu (consultation) = base ;
 * fichier CSV de la cible non verrouillée = base. Cohérence : quantités de la cible = somme des sources par produit.
 * Bilan : aucune suggestion supprimée, sources gardées sans ligne, quantité totale inchangée, aucun mouvement de stock,
 * stock inchangé, une trace au journal par source commandée, aucune ligne « retirée ». Ergonomie : 1280x600.
 * Lancement seul : node src/test/e2e/plan2012/test-fusion-suggestion-statut-2112.js
 */
const A = require('../audits/commun');
const { ok, q, exec } = A;

const M = 'ZZE2E-F21-';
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
  A: { cible: 'A1', statut: 'cloturee', verrou: true, bulle: `suggestion ${M}A1 et ${M}A2 fusionné et clôturé` },
  B: { cible: 'B1', statut: 'cloturee', verrou: true, bulle: `suggestion ${M}B1 et ${M}B2 commandé et fusionné` },
  C: { cible: 'C2', statut: 'cloturee', verrou: true, bulle: `suggestion ${M}C2 et ${M}C1 commandé.csv et fusionné`, grossiste: 2 },
  D: { cible: 'D1', statut: 'cloturee', verrou: true, bulle: `suggestion ${M}D1 (clôturé), ${M}D2 (commandé.pharmaml) et ${M}D3 (commandé.manuel) fusionné` },
  E: { cible: 'E1', statut: 'is_Process', verrou: false, bulle: `suggestion ${M}E1 (en cours) et ${M}E2 (commandé.csv) fusionné` },
  H: { cible: 'H1', statut: 'cloturee', verrou: true, bulle: `suggestion ${M}H1, ${M}H2 et ${M}H3 commandé.pharmaml et fusionné` }
};
const id = (k) => M + 'S' + k;
const ref = (k) => M + k;
const TOUS = Object.values(GROUPES).flat().map((s) => s[0]);
const IDS = TOUS.map((k) => "'" + id(k) + "'").join(',');
const REFS = TOUS.map((k) => "'" + ref(k) + "'").join(',');

function nettoyer() {
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
    + ` DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
    + ` DELETE FROM t_suggestion_fusion WHERE lg_CIBLE_ID IN (${IDS}) OR lg_SOURCE_ID IN (${IDS});`
    + ` DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${IDS});`
    + ` DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${REFS}) AND str_DESCRIPTION LIKE 'Fusion d''une suggestion commandée dans ${M}%';`);
}
function nettoyerSansTable() {
  /* ancien code : la table de provenance n'existe pas encore */
  try { nettoyer(); } catch (e) {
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

(async () => {
  nettoyerSansTable();
  const empl = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${require('../outils/poste').LOGIN}'`);
  const P = q(`SELECT GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID SEPARATOR '|') FROM (SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${empl}'`
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.int_CIP IS NOT NULL AND f.int_CIP <> ''"
    + " ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'f21')) LIMIT 6) x").split('|');
  const G = q("SELECT GROUP_CONCAT(lg_GROSSISTE_ID ORDER BY str_LIBELLE SEPARATOR '|') FROM (SELECT lg_GROSSISTE_ID, str_LIBELLE FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 2) x").split('|');
  const libG = G.map((g) => q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = '${g}'`));
  let rang = 0;
  Object.values(GROUPES).flat().forEach(([k, st, mode, g]) => {
    rang++;
    exec('INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED, str_MODE_COMMANDE, dt_COMMANDEE, dt_CLOTURE) VALUES'
      + ` ('${id(k)}', '${ref(k)}', '${G[g - 1]}', '${st}', NOW() - INTERVAL ${rang} MINUTE, NOW() - INTERVAL ${rang} MINUTE, ${mode ? "'" + mode + "'" : 'NULL'},`
      + ` ${st === 'commandee' ? 'NOW()' : 'NULL'}, ${st === 'cloturee' || st === 'commandee' ? 'NOW()' : 'NULL'})`);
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
      eclater: vis('eclaterLigne'), cloner: vis('clonerLigne'), voir: vis('voirLigne') };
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
      if (at.verrou) {
        ok(`${gk}. Verrouillée : ni Modifier, ni CSV, ni PharmaML, ni « Marquer commandée », ni Éclater, ni Cloner ; Voir reste`,
          l && !l.modifier && !l.csv && !l.pharmaml && !l.marquer && !l.eclater && !l.cloner && l.voir === true, JSON.stringify(l));
      } else {
        ok(`${gk}. Non verrouillée : Modifier, CSV et « Marquer commandée » restent`, l && l.modifier === true && l.csv === true && l.marquer === true, JSON.stringify(l));
      }
    }

    /* Rapprochement du contenu : consultation de la cible A1 (fenêtre en lecture seule) = base */
    await chercher(M + 'A');
    await cliquerIcone(ref('A1'), 'voirLigne').catch(() => {});
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /consultation seule/.test(w.title || '') && !w.down('grid').getStore().isLoading()), null, { timeout: 20000 }).catch(() => {});
    const vue = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /consultation seule/.test(x.title || ''))[0];
      if (!w) { return null; } const st = w.down('grid').getStore(); const r = st.getRange().map((x) => x.get('str_FAMILLE_CIP') + '=' + x.get('int_NUMBER')).sort().join('|'); w.close(); return r; });
    const baseA1 = q(`SELECT GROUP_CONCAT(CONCAT(f.int_CIP, '=', d.int_NUMBER) ORDER BY CONCAT(f.int_CIP, '=', d.int_NUMBER) SEPARATOR '|') FROM t_suggestion_order_details d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_SUGGESTION_ORDER_ID = '${id('A1')}'`);
    ok('Rapprochement : consultation de la cible = base, ligne par ligne', vue === baseA1, vue + ' // ' + baseA1);

    /* Rapprochement : fichier CSV de la cible non verrouillée (E1) = base ; refusé pour une verrouillée */
    const csvE = await p.evaluate(async (i) => { const r = await fetch('../api/v1/suggestion/csv?id=' + encodeURIComponent(i)); return { s: r.status, t: await r.text() }; }, id('E1'));
    /* le code d'article du fichier suit le format commande (EAN, code grossiste ou CIP) : on rapproche les quantités,
       ligne par ligne, triées */
    const lignesCsv = csvE.t.split(/\r?\n/).slice(1).filter(Boolean).map((x) => Number(x.split(';')[1])).sort((a, b) => a - b).join('|');
    const baseE1 = q(`SELECT GROUP_CONCAT(d.int_NUMBER ORDER BY d.int_NUMBER SEPARATOR '|') FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = '${id('E1')}'`);
    ok('Rapprochement : fichier CSV de la cible MANUELLE = base (une ligne par produit, mêmes quantités)', csvE.s === 200 && lignesCsv === baseE1, lignesCsv + ' // ' + baseE1);

    /* Codex 21/12, point 4.1 : la fusion mixte (MANUELLE) se clôture puis se commande normalement (CSV) */
    const cloE = await api('POST', '../api/v1/suggestion/' + id('E1') + '/cloturer', null, { 'Content-Type': 'application/x-www-form-urlencoded' });
    const cmdE = await api('POST', '../api/v1/suggestion/' + id('E1') + '/commandee?mode=CSV', null, { 'Content-Type': 'application/x-www-form-urlencoded' });
    const csvE2 = await p.evaluate(async (i) => (await fetch('../api/v1/suggestion/csv?id=' + encodeURIComponent(i))).status, id('E1'));
    ok('Fusion mixte clôturée ensuite : reste commandable (commandée CSV, fichier servi)', cloE.success === true && cmdE.success === true
      && q(`SELECT CONCAT(str_STATUT, '|', IFNULL(str_MODE_COMMANDE, '')) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('E1')}'`) === 'commandee|CSV' && csvE2 === 200,
      JSON.stringify(cmdE) + ' / ' + csvE2);
    /* remise en manuelle pour la suite (cible modifiable des essais de verrou) */
    exec(`UPDATE t_suggestion_order SET str_STATUT = 'is_Process', str_MODE_COMMANDE = NULL, dt_COMMANDEE = NULL, lg_USER_COMMANDE_ID = NULL WHERE lg_SUGGESTION_ORDER_ID = '${id('E1')}'`);

    /* Verrou côté serveur (A1) : aucune route ne la modifie ni ne la commande */
    const avantA1 = statut('A1') + '|' + qteParProduit('A1');
    const csvA = await p.evaluate(async (i) => (await fetch('../api/v1/suggestion/csv?id=' + encodeURIComponent(i))).status, id('A1'));
    const marq = await api('POST', '../api/v1/suggestion/' + id('A1') + '/commandee?mode=MANUEL', null, { 'Content-Type': 'application/x-www-form-urlencoded' });
    await api('GET', '../api/v1/suggestion/set-pending/' + id('A1'));
    const ligneA1 = q(`SELECT lg_SUGGESTION_ORDER_DETAILS_ID FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}' LIMIT 1`);
    const qte = await api('POST', '../api/v1/suggestion/item/update-qte-cmde', { itemId: ligneA1, qte: 99, suggestionId: id('A1') });
    const pml = await api('POST', '../api/v1/suggestion-pharmaml/' + id('A1'));
    const ecl = await api('POST', '../api/v1/suggestion/eclater?suggestionId=' + id('A1') + '&nombre=2', null, { 'Content-Type': 'application/x-www-form-urlencoded' });
    const ajout = await api('POST', '../api/v1/suggestion/item/add', { suggestionId: id('A1'), familleId: P[3], qte: 1 });
    const refusSource = await api('POST', '../api/v1/suggestion/merge-selection', { suggestionId: [id('E1'), id('A2')], grossisteId: '' });
    ok('Verrou serveur : CSV refusé', csvA === 409, csvA);
    ok('Verrou serveur : « marquer commandée » refusé', marq.success === false, JSON.stringify(marq));
    ok('Verrou serveur : PharmaML refusé pour le verrou (motif « lecture seule »)', pml.success === false && /lecture seule/.test(pml.msg || ''), JSON.stringify(pml));
    ok('Verrou serveur : éclatement refusé', ecl.success === false, JSON.stringify(ecl));
    ok('Verrou serveur : quantité et ajout refusés (400)', qte.http === 400 && ajout.http === 400, qte.http + '/' + ajout.http);
    ok('Verrou serveur : réouverture sans effet, rien n\'a changé', statut('A1') + '|' + qteParProduit('A1') === avantA1, statut('A1'));
    /* Codex 21/12, point 4.2 : une cible verrouillée ne rentre pas dans un résultat « manuelle » */
    const refusCible = await api('POST', '../api/v1/suggestion/merge-selection', { suggestionId: [id('E1'), id('A1')], grossisteId: '' });
    ok('Une cible verrouillée ne se fusionne pas avec une suggestion modifiable', refusCible.success === false && statut('A1') === 'cloturee'
      && statut('E1') === 'is_Process' && qteParProduit('A1') === sommes.A, JSON.stringify(refusCible));
    /* Codex 21/12, point 4.5 : retraits et nettoyage refusés ; « clôturer » ne change pas la date */
    const cloAvant = q(`SELECT dt_CLOTURE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}'`);
    await p.waitForTimeout(1500);
    await api('POST', '../api/v1/suggestion/' + id('A1') + '/cloturer', null, { 'Content-Type': 'application/x-www-form-urlencoded' });
    const retDeja = await api('POST', '../api/v1/suggestion/' + id('A1') + '/retirer-deja-en-suggestion?attendu=1', null, { 'Content-Type': 'application/x-www-form-urlencoded' });
    await api('POST', '../api/v1/suggestion/clean?suggestionId=' + id('A1'), null, { 'Content-Type': 'application/x-www-form-urlencoded' });
    ok('Verrou serveur : « retirer déjà en suggestion » refusé, nettoyage sans effet, date de clôture gardée', retDeja.success === false
      && qteParProduit('A1') === sommes.A && q(`SELECT dt_CLOTURE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id('A1')}'`) === cloAvant, JSON.stringify(retDeja));
    ok('Une source déjà fusionnée ne se fusionne plus', refusSource.success === false && statut('A2') === 'fusionnee' && statut('E1') === 'is_Process', JSON.stringify(refusSource));

    /* Filtre « Fusionnée » : les sources se retrouvent, avec leur provenance */
    const fus = await chercher(M, 'Fusionnée');
    const sourcesAttendues = Object.keys(ATTENDU).flatMap((gk) => GROUPES[gk].map((s) => s[0]).filter((k) => k !== ATTENDU[gk].cible)).map(ref).sort();
    ok('Filtre « Fusionnée » : toutes les sources, et elles seules', JSON.stringify(fus.slice().sort()) === JSON.stringify(sourcesAttendues), JSON.stringify(fus));
    const lA2 = await ligne(ref('A2'));
    ok('Source : « FUSIONNÉE », bulle « fusionnée dans A1 », statut d\'origine', lA2 && /FUSIONNÉE/.test(lA2.statut) && lA2.info && lA2.info.indexOf('Fusionnée dans ' + ref('A1')) >= 0
      && /clôturé/.test(lA2.info), JSON.stringify(lA2));
    const lC1 = await ligne(ref('C1'));
    ok('Source commandée CSV : bulle « fusionnée dans C2 », « commandé.csv »', lC1 && lC1.info && lC1.info.indexOf('Fusionnée dans ' + ref('C2')) >= 0 && /commandé\.csv/.test(lC1.info), JSON.stringify(lC1));
    ok('Source : verrouillée aussi (ni Modifier, ni CSV, ni PharmaML, ni Marquer)', lA2 && !lA2.modifier && !lA2.csv && !lA2.pharmaml && !lA2.marquer, JSON.stringify(lA2));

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
    ok('Bilan : quantité totale inchangée (aucune ligne perdue ni doublée)', q(`SELECT SUM(int_NUMBER) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${IDS})`) === qteTotaleAvant, qteTotaleAvant);
    ok('Bilan : aucun mouvement de stock, stock inchangé', q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${LISTE_P})`) === mvtAvant
      && q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID, lg_EMPLACEMENT_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${LISTE_P})`) === stockAvant);
    ok('Bilan : aucune ligne « retirée » écrite par la fusion', q(`SELECT COUNT(*) FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${IDS})`) === '0');
    const traces = q(`SELECT IFNULL(GROUP_CONCAT(str_TYPE_LOG ORDER BY str_TYPE_LOG), '') FROM t_event_log WHERE str_TYPE_LOG IN (${REFS}) AND str_DESCRIPTION LIKE 'Fusion d''une suggestion commandée dans ${M}%'`);
    ok('Bilan : une trace au journal par source commandée, et elles seules', traces === ['B2', 'C1', 'D2', 'D3', 'E2', 'H2', 'H3'].map(ref).join(','), traces);
    ok('Bilan : provenance écrite pour les seules cibles (2+2+2+3+2+3 lignes)', tableProvenance() && q(`SELECT COUNT(*) FROM t_suggestion_fusion WHERE lg_CIBLE_ID IN (${IDS})`) === '14');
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
