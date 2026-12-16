/* PLAN DU 15/12, POINT 4 : ANNULATION D'UNE VENTE, LE TICKET S'IMPRIME DIRECTEMENT.
 * Demande : après la confirmation de l'annulation (second clic dans le motif), ne plus demander « Confirmer
 * l'impression du ticket » : imprimer directement.
 * Jeu d'essai (retiré à la fin, stock remis) : trois ventes au comptant d'un produit, quantités 1, 2 et 3. L'impression
 * est interceptée (rien ne sort sur l'imprimante du poste) et relevée. Par l'écran « Ventes terminées » :
 *  - A (Erreur de saisie) : aucune question après la confirmation ; un seul appel d'impression, pour la vente
 *    d'annulation de A (rapprochement : ticket demandé = vente d'annulation en base) ; aucune fenêtre restée ouverte ;
 *  - B (Confusion de produit) : idem, ticket de la vente d'annulation de B ;
 *  - C : menu ouvert puis Échap : rien n'est annulé, aucune impression ;
 *  - impression refusée par le serveur (vente de test D, réponse « success: false ») : le pourquoi est affiché ;
 *  - bilan : A, B, D annulées, C non ; stock rendu (1 + 2 + 1) ; un motif par annulation ; trois impressions, ni plus
 *    ni moins.
 * Lancement seul : node src/test/e2e/vente/test-annulation-impression-directe-1512.js
 */
const { chromium } = require('playwright-core');
/* ventes creees par cette execution : le nettoyage ne retire qu'elles, jamais celles d'un autre test (12/12) */
const VENTES_CREEES = require('../outils/ventes-creees');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const privilegeEssai = require('../support/privilege-essai');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, BASE, '-e', s], { encoding: 'utf8' });
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const CAISSE = 'e2e-p4-1512-caisse';
const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
let produit = null, stockOrigine = null, caisseCreee = false;
const droitAnnul = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_BT_ANNULER_VENTE');

const ventesDuTest = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT('''', lg_PREENREGISTREMENT_ID, '''')), '''-''') FROM t_preenregistrement"
  + " WHERE dt_CREATED >= '" + DEBUT + "' AND lg_USER_ID = '" + ADMIN + "' AND " + VENTES_CREEES.filtreSql() + "");
function nettoyer() {
  const v = ventesDuTest();
  exec("CREATE TEMPORARY TABLE e2e_p4_l AS SELECT lg_PREENREGISTREMENT_DETAIL_ID id FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (" + v + ");"
    + "CREATE TEMPORARY TABLE e2e_p4_r AS SELECT lg_REGLEMENT_ID id FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (" + v + ") AND lg_REGLEMENT_ID IS NOT NULL;"
    + "DELETE FROM vente_motif WHERE vente_id IN (" + v + ");"
    + "DELETE FROM vente_reglement WHERE vente_id IN (" + v + ");"
    + "DELETE FROM annulation_recette WHERE preenregistrement_id IN (" + v + ");"
    + "DELETE FROM hmvtproduit WHERE pkey IN (SELECT id FROM e2e_p4_l);"
    + "DELETE FROM mvttransaction WHERE pkey IN (" + v + ") OR vente_id IN (" + v + ");"
    + "DELETE FROM t_recettes WHERE str_REF_FACTURE IN (" + v + ");"
    + "DELETE FROM t_preenregistrement_compte_client WHERE lg_PREENREGISTREMENT_ID IN (" + v + ");"
    + "DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (" + v + ");"
    + "UPDATE t_preenregistrement SET lg_PREENGISTREMENT_ANNULE_ID = NULL, lg_PARENT_ID = NULL, lg_REGLEMENT_ID = NULL WHERE lg_PREENREGISTREMENT_ID IN (" + v + ");"
    + "DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (" + v + ");"
    + "DELETE FROM t_reglement WHERE lg_REGLEMENT_ID IN (SELECT id FROM e2e_p4_r);"
    + "DROP TEMPORARY TABLE IF EXISTS e2e_p4_l; DROP TEMPORARY TABLE IF EXISTS e2e_p4_r;");
  if (produit && stockOrigine !== null) {
    exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + stockOrigine[0] + ", int_NUMBER = " + stockOrigine[1] + " WHERE lg_FAMILLE_ID = '" + produit.id + "' AND lg_EMPLACEMENT_ID = '1'");
  }
}

(async () => {
  const a = q("SELECT CONCAT(f.lg_FAMILLE_ID, ':', f.int_PRICE) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND f.int_PRICE BETWEEN 500 AND 20000 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = ''"
    + " AND f.bool_ACCOUNT = 1 AND s.int_NUMBER_AVAILABLE >= 0 ORDER BY f.str_NAME LIMIT 1 OFFSET 3").split(':');
  produit = { id: a[0], pu: parseInt(a[1], 10) };
  stockOrigine = q("SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + produit.id + "' AND lg_EMPLACEMENT_ID = '1'").split('|');
  exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 100, int_NUMBER = 100 WHERE lg_FAMILLE_ID = '" + produit.id + "' AND lg_EMPLACEMENT_ID = '1'");
  if (q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + ADMIN + "' AND str_STATUT = 'is_Using'") === '0') {
    exec("INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED, lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)"
      + " VALUES ('" + CAISSE + "', '" + ADMIN + "', 0, 0, CURDATE(), NOW(), '" + ADMIN + "', NOW(), '" + ADMIN + "', 'is_Using')");
    caisseCreee = true;
  }
  droitAnnul.accorder();
  const stock = () => Number(q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + produit.id + "' AND lg_EMPLACEMENT_ID = '1'"));
  const annulee = (id) => q("SELECT b_IS_CANCEL FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'") === '1';
  const motifs = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', type_operation, statut, motif_libelle, IFNULL(commentaire, ''), montant, IFNULL(vendeur_id, ''), operateur_id) SEPARATOR ';'), '')"
    + " FROM vente_motif WHERE vente_id = '" + id + "'");
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  const api = (methode, url, corps) => p.evaluate(async ([m, u, c]) => {
    const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c ? JSON.stringify(c) : undefined });
    const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { success: false, brut: t.slice(0, 200) }; }
  }, [methode, url, corps]);
  const appels = []; p.on('request', (r) => { if (/vente-motifs\/annulation|vente\/annulation/.test(r.url())) { appels.push(r.url()); } });
  const vendre = async (qte) => {
    const add = await api('POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: produit.id, itemPu: produit.pu, qte, qteServie: qte,
      devis: false, prevente: false, remiseId: '', userVendeurId: ADMIN });
    const vente = add.data && add.data.lgPREENREGISTREMENTID;
    const net = await api('POST', '../api/v1/vente/net/vno', { venteId: vente, remiseId: '', checkUg: false });
    const data = net.data || {}, montant = data.montantNet || produit.pu * qte;
    await api('POST', '../api/v1/vente/cloturer/vno', { venteId: vente, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '', userVendeurId: ADMIN,
      montantRecu: montant, montantRemis: 0, montantPaye: montant, totalRecap: montant, partTP: 0, typeRegleId: '1', clientId: '', nom: '', commentaire: '', banque: '', lieux: '',
      marge: data.marge || 0, data, reglements: [{ typeReglement: '1', montant, montantAttentu: montant }] });
    const l = q("SELECT CONCAT(str_REF, '|', int_PRICE, '|', str_STATUT) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + vente + "'").split('|');
    return { id: vente, ref: l[0], prix: Number(l[1]), statut: l[2], qte };
  };
  /* « Ventes terminées » : recherche de la reference, clic sur l'icone « Annuler » de la ligne */
  const ouvrirMenuAnnulation = async (v) => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('ventemanager', 'Ventes terminées', ''));
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(1200);
    await p.evaluate((r) => { const c = Ext.ComponentQuery.query('ventemanager #query')[0]; c.setValue(r); testextjs.app.getController('VenteFinisCtr').doSearch(); }, v.ref);
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0], s = g.getStore();
      if (s.isLoading()) { return false; }
      const i = s.findExact('lgPREENREGISTREMENTID', id), n = i >= 0 ? g.getView().getNode(i) : null;
      const img = n && Array.from(n.querySelectorAll('[data-qtip="Annuler.Vente"]')).find((x) => !/x-hide-display/.test(x.className));
      if (!img) { return false; }
      img.id = 'e2e-annuler-' + id; return true; }, v.id, { timeout: 60000 });
    await p.click('#e2e-annuler-' + v.id);
    await p.waitForSelector('.prestige-motif-vente .x-menu-item', { state: 'visible', timeout: 15000 });
  };
  const item = (texte) => p.locator('.prestige-motif-vente .x-menu-item').filter({ hasText: texte }).first();
  /* impression interceptee et relevee ; « refuser » simule un refus du serveur (vente incomplete, imprimante) */
  const impressions = [];
  let refuser = false;
  let panne = false; // contre-verification de Codex : erreur HTTP de l'impression
  await p.context().route(/\/api\/v1\/vente\/ticket\//, (r) => {
    impressions.push(r.request().url());
    if (panne) { return r.fulfill({ status: 500, contentType: 'text/html', body: '<html><body>Internal Server Error</body></html>' }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(refuser ? { success: false, msg: 'Imprimante du poste indisponible (essai)' } : { success: true }) });
  });
  /* fenetres (x-window, boites) visibles : aucune ne doit rester apres une annulation (attente d'impression comprise) */
  /* visibles au sens d'ExtJS : une boite masquee reste dans le DOM, poussee hors de l'ecran */
  const fenetres = () => p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible()).length);
  let F0 = 0;
  const fenetre = async () => (await fenetres()) > F0;
  /* fenetres visibles, decrites (identifiant et debut du texte) pour le detail d'un echec */
  const quellesFenetres = () => p.evaluate(() => Ext.ComponentQuery.query('window').filter((w) => w.isVisible())
    .map((w) => w.getId() + ':' + (w.getEl().dom.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60)));
  /* questions et messages affiches apres la confirmation */
  const relever = () => p.evaluate(() => {
    window.__vus = [];
    const regarder = () => document.querySelectorAll('.x-message-box').forEach((x) => {
      if (x.offsetParent !== null) { const t = x.innerText.replace(/\s+/g, ' ').trim(); if (t && !window.__vus.includes(t)) { window.__vus.push(t); } }
    });
    if (window.__obsA) { window.__obsA.disconnect(); }
    window.__obsA = new MutationObserver(regarder);
    window.__obsA.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class'] });
  });
  const vus = () => p.evaluate(() => window.__vus.slice());
  const annulation = (id) => q("SELECT IFNULL(GROUP_CONCAT(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '" + id + "'");
  const annuler = async (v, motif) => {
    await ouvrirMenuAnnulation(v);
    await item(motif).click();
    await p.waitForTimeout(500);
    await relever();
    await item('Confirmer').click();
    for (let k = 0; k < 40 && !annulee(v.id); k++) { await p.waitForTimeout(500); }
    await p.waitForTimeout(2500);
    return vus();
  };
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const A = await vendre(1), B = await vendre(2), C = await vendre(3), D = await vendre(1), E = await vendre(1);
    ok('Préparation : cinq ventes au comptant clôturées', [A, B, C, D, E].every((v) => v.statut === 'is_Closed' && v.prix > 0) && stock() === 92, JSON.stringify([A, B, C, D, E]) + ' stock ' + stock());
    F0 = await fenetres();

    /* ----- A ----- */
    const mA = await annuler(A, 'Erreur de saisie');
    ok('A : annulée', annulee(A.id));
    ok('A : aucune question « Confirmer l\'impression du ticket » après la confirmation', !mA.some((t) => /impression/i.test(t)), JSON.stringify(mA));
    const annA = annulation(A.id);
    ok('A : un seul appel d\'impression, pour la vente d\'annulation de A (rapprochement écran = base)', impressions.length === 1 && !!annA && impressions[0].includes(annA),
      JSON.stringify(impressions) + ' / ' + annA);
    ok('A : aucune fenêtre restée ouverte', !(await fenetre()), JSON.stringify(await quellesFenetres()) + ' avant ' + F0);

    /* ----- B ----- */
    const mB = await annuler(B, 'Confusion de produit');
    const annB = annulation(B.id);
    ok('B : annulée, aucune question, ticket de la vente d\'annulation de B', annulee(B.id) && !mB.some((t) => /impression/i.test(t)) && impressions.length === 2
      && !!annB && impressions[1].includes(annB), JSON.stringify(mB) + ' ' + JSON.stringify(impressions) + ' / ' + annB);
    ok('B : aucune fenêtre restée ouverte', !(await fenetre()), JSON.stringify(await quellesFenetres()) + ' avant ' + F0);

    /* ----- C : Echap ----- */
    await ouvrirMenuAnnulation(C);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(1500);
    ok('C : menu fermé par Échap, rien n\'est annulé, aucune impression', !annulee(C.id) && impressions.length === 2 && appels.length === 2, JSON.stringify(impressions));

    /* ----- D : impression refusee par le serveur ----- */
    refuser = true;
    const mD = await annuler(D, 'Erreur client');
    refuser = false;
    ok('D : annulée, impression demandée une fois sans question', annulee(D.id) && impressions.length === 3 && !mD.some((t) => /Confirmer l'impression/i.test(t)), JSON.stringify(mD));
    ok('D : impression refusée, le pourquoi est affiché', mD.some((t) => /Imprimante du poste indisponible/.test(t)), JSON.stringify(mD));
    await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.hide(); } });

    /* ----- E : impression en erreur HTTP (serveur ou reseau) : le pourquoi est affiche, plus de silence ----- */
    panne = true;
    const mE = await annuler(E, 'Erreur de saisie');
    panne = false;
    ok('E : annulée, impression demandée une fois', annulee(E.id) && impressions.length === 4, JSON.stringify(impressions));
    ok('E : erreur d\'impression, le pourquoi est affiché (ticket non imprimé, erreur du serveur)', mE.some((t) => /ticket n'a pas pu être imprimé/i.test(t) && /500/.test(t)), JSON.stringify(mE));
    await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.hide(); } });
    ok('E : aucune fenêtre d\'attente restée ouverte', !(await fenetre()), JSON.stringify(await quellesFenetres()) + ' avant ' + F0);

    /* ----- bilan ----- */
    ok('Bilan stock : A, B, D, E rendent 1 + 2 + 1 + 1, C non (100 − 3)', stock() === 97, stock());
    ok('Bilan : un motif par annulation (A, B, D, E), aucun pour C', motifs(A.id).startsWith('ANNULATION|VALIDEE|Erreur de saisie') && motifs(B.id).startsWith('ANNULATION|VALIDEE|Confusion de produit')
      && motifs(D.id).startsWith('ANNULATION|VALIDEE|Erreur client') && motifs(E.id).startsWith('ANNULATION|VALIDEE|Erreur de saisie') && motifs(C.id) === '' && q("SELECT COUNT(*) FROM vente_motif WHERE created_at >= '" + DEBUT + "'") === '4',
      JSON.stringify([motifs(A.id), motifs(B.id), motifs(C.id), motifs(D.id), motifs(E.id)]));
    ok('Bilan : quatre appels d\'annulation et quatre impressions, ni plus ni moins', appels.length === 4 && impressions.length === 4, JSON.stringify(appels));
    /* ergonomie de l'ecran complet des ventes terminees (liste entiere du jour) a 1280 x 600, 1366 x 768, 1920 x 1080 */
    await p.evaluate(() => { const c = Ext.ComponentQuery.query('ventemanager #query')[0]; c.setValue(''); testextjs.app.getController('VenteFinisCtr').doSearch(); });
    await p.waitForFunction(() => !Ext.ComponentQuery.query('ventemanager gridpanel')[0].getStore().isLoading(), null, { timeout: 30000 });
    await require('../outils/ergonomie-ecran').controler(p, ok, { racine: 'ventemanager', libelle: 'Ventes terminées', zones: { corpsMin: 25 },
      /* le plan du 15/12 ne change que le controleur (VenteFinisCtr), pas la disposition */
      connus: [{ re: 'titre de colonne coupe « Type\\.Vente »', tailles: ['1280x600', '1366x768'], pourquoi: 'préexistant, disposition non touchée par le plan du 15/12 (titre tronqué)' }] });
    ok('Aucune erreur JavaScript ni fenêtre du navigateur', err.length === 0 && dialogues.length === 0, err.concat(dialogues).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    nettoyer();
    if (caisseCreee) { exec("DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID = '" + CAISSE + "'"); }
    droitAnnul.reprendre();
    ok('Jeu d\'essai retiré, stock remis', q("SELECT COUNT(*) FROM t_preenregistrement WHERE dt_CREATED >= '" + DEBUT + "' AND lg_USER_ID = '" + ADMIN + "' AND " + VENTES_CREEES.filtreSql() + "") === '0'
      && q("SELECT COUNT(*) FROM vente_motif WHERE created_at >= '" + DEBUT + "'") === '0'
      && q("SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + produit.id + "' AND lg_EMPLACEMENT_ID = '1'") === stockOrigine.join('|'));
  }
  const k = res.filter((x) => x.c).length;
  console.log('\n' + k + '/' + res.length + ' OK');
  process.exit(k === res.length ? 0 : 1);
})();
