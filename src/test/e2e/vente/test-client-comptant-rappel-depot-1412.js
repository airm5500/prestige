/* PLAN DU 14/12, POINT 1 : « vente comptant, parfois le client associé ne s'affiche pas ».
 *
 * Le défaut a été corrigé le 10/12 dans l'écran de vente (VenteCtr.appliquerVenteRelue : me.client remis à zéro au
 * rappel) ; l'écran de vente en dépôt (GESTION DES TIERS-PAYANTS > Gestion dépôts extensions), clone de l'écran de vente,
 * ne l'a pas reçu : au rappel d'une vente sans client, le client de la vente quittée reste en mémoire (et à l'écran),
 * et le bouton « ASSOCIER UN CLIENT » est caché.
 *
 * Jeu d'essai (préparé par l'API ; les gestes testés passent par l'écran) : dépôt d'extension d'essai et son stock,
 * client standard d'essai ; A : vente du dépôt (P1 x2) AVEC le client, en attente ; B : vente du dépôt (P2 x3) SANS
 * client, en attente.
 *  1. numéro de A tapé dans « N° ticket / scan » de l'écran du dépôt : A ouverte, client affiché (= base) ;
 *  2. numéro de B tapé : « Mettre la vente actuelle en attente » ; B ouverte SANS client à l'écran (nom, prénom,
 *     téléphone vides ou masqués), bouton « ASSOCIER UN CLIENT » visible, dans l'écran et non recouvert
 *     (1280 x 600, 1366 x 768, 1920 x 1080) ;
 *  3. numéro de A tapé à nouveau : son client réapparaît (= base) ;
 *  4. bilan : B sans client en base, A avec le sien ; lignes et stock du dépôt et de l'officine inchangés ; aucune
 *     erreur JavaScript ; tout est retiré.
 * Lancement seul : BASE=... DB_TEST=... E2E_BASE_LIBRE=1 node src/test/e2e/vente/test-client-comptant-rappel-depot-1412.js
 */
const C = require('../audits/commun');
const { ok, q } = C;
const vues = require('../outils/vues');

const DEPOT = 'E2E-CCD-DEPOT', MARQUE = 'E2E-CCD-STOCK';
const CHAMP = 'doventeendepot #preventeSearchField';
const BOUTON = 'doventeendepot #contenu #btnClientComptant';
const etat = (id) => q("SELECT IFNULL(etat_saisie, '-') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
const lignes = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_QUANTITY) ORDER BY lg_FAMILLE_ID), '') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
const clientEnBase = (id) => q(`SELECT IFNULL(lg_CLIENT_ID, 'NULL') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const refDe = (id) => q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const stockDe = (pid, empl) => q(`SELECT IFNULL(SUM(int_NUMBER_AVAILABLE), 0) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${pid}' AND lg_EMPLACEMENT_ID = '${empl}'`);
const attendre = async (f, delai) => { const fin = Date.now() + delai; let v; while (Date.now() < fin) { v = f(); if (v) { return v; } await new Promise((r) => setTimeout(r, 400)); } return f(); };

function nettoyerDepot() {
  C.exec(`DELETE FROM hmvtproduit WHERE lg_EMPLACEMENT_ID = '${DEPOT}'; DELETE FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID LIKE '${MARQUE}%';`
    + ` DELETE FROM reference WHERE emplacement_id = '${DEPOT}'; DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}';`);
}
const ecranClient = (p) => p.evaluate((r) => {
  const v = (s) => { const x = Ext.ComponentQuery.query('doventeendepot #contenu ' + s)[0]; return x ? x.getValue() : null; };
  const infos = Ext.ComponentQuery.query('doventeendepot #contenu #nomClient')[0];
  const b = Ext.ComponentQuery.query(r)[0];
  const c = testextjs.app.getController('VenteEnDepotCtr').client;
  return { nom: v('#nomClient'), prenom: v('#prenomClient'), tel: v('#telephoneClient'), infosVisibles: !!infos && infos.isVisible(true),
    bouton: !!b && b.isVisible(true), texteBouton: b ? b.getText() : null, memoire: c ? (c.get ? c.get('lgCLIENTID') : 'objet') : null };
}, BOUTON);
const cliquable = (p) => p.evaluate((r) => {
  const c = Ext.ComponentQuery.query(r).find((x) => x.isVisible(true));
  if (!c) { return { present: false }; }
  const b = c.el.dom.getBoundingClientRect();
  const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return { present: true, dedans: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, recoit: !!e && c.el.dom.contains(e) };
}, BOUTON);
const courante = (p) => p.evaluate(() => { const c = testextjs.app.getController('VenteEnDepotCtr').current; return c ? c.lgPREENREGISTREMENTID : null; });

async function ecranDepot(p) {
  await vues.ouvrirMenu(p, 'GESTION DES TIERS-PAYANTS', 'Gestion dépôts extensions').catch(() => vues.ouvrirMenu(p, 'GESTION DES TIERS-PAYANTS', 'Gestion depots extensions'));
  await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), CHAMP, { timeout: 60000 });
  await p.waitForTimeout(2000);
}
/* numéro tapé dans « N° ticket / scan » ; si la vente ouverte a des produits : « Mettre la vente actuelle en attente » */
async function rappeler(p, id) {
  await vues.cliquer(p, CHAMP);
  await p.waitForTimeout(300);
  await p.keyboard.press('Control+A');
  await p.keyboard.press('Backspace');
  await p.keyboard.type(refDe(id), { delay: 30 });
  await p.keyboard.press('Enter');
  const choix = p.locator('#psv-choix-attente');
  if (await choix.waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false)) {
    await choix.click();
  }
  await p.waitForFunction((v) => { const c = testextjs.app.getController('VenteEnDepotCtr').current; return c && c.lgPREENREGISTREMENTID === v; }, id, { timeout: 30000 });
  await p.waitForLoadState('networkidle').catch(() => {});
  await p.waitForTimeout(2500);
}

(async () => {
  nettoyerDepot();
  const { b, p, api, erreurs } = await C.connecter();
  let clientId = null;
  try {
    C.ouvrirCaisse();
    await require('../support/fenetre-vente-en-cours').mettreEnAttente(p).catch(() => {});
    const compte = q('SELECT lg_COMPTE_CLIENT_ID FROM t_compte_client LIMIT 1');
    C.exec("INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME,"
      + ` str_PHONE, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION) VALUES ('${DEPOT}', '${compte}', 'DEPOT E2E CLIENT',`
      + " 'E2E', 'ABOBO', 'KOFFI', 'Jean', '0700000000', NOW(), NOW(), 'enable', '2', 0)");
    const pa = C.produit(0, 40), pb = C.produit(1, 40);
    [pa, pb].forEach((x, i) => C.exec("INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED,"
      + ` dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION) VALUES ('${MARQUE}-${i}', '${x.id}', 30, 30, NOW(), NOW(), '${DEPOT}', 'enable', 0, 0)`));
    const stocks = () => [stockDe(pa.id, DEPOT), stockDe(pb.id, DEPOT), C.stock(pa), C.stock(pb)].join('|');

    const suffixe = Date.now().toString().slice(-6);
    const NOM = 'ZZCCD' + suffixe, PRENOM = 'ZZAUDITDEPOT', TEL = '0746' + suffixe;
    const cree = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: NOM, strLASTNAME: PRENOM, strADRESSE: TEL, lgTYPECLIENTID: '6' });
    clientId = cree.data && cree.data.lgCLIENTID;
    ok('0. Client standard d\'essai créé', !!clientId, JSON.stringify(cree).slice(0, 160));

    const v = C.venteComptant(api);
    const idA = await v.ajouter(pa, 2, null, { depotVenteId: DEPOT });
    const rc = await api('POST', '../api/v1/vente/update/client', { clientId, venteId: idA });
    await api('POST', '../api/v1/vente-saisie/' + idA + '/attente');
    const idB = await v.ajouter(pb, 3, null, { depotVenteId: DEPOT });
    await api('POST', '../api/v1/vente-saisie/' + idB + '/attente');
    const lA = lignes(idA), lB = lignes(idB), stocks0 = stocks();
    ok('0. Jeu d\'essai : A (dépôt, P1 x2, avec client) et B (dépôt, P2 x3, sans client) en attente',
      rc.success !== false && clientEnBase(idA) === clientId && clientEnBase(idB) === 'NULL'
      && etat(idA).startsWith('EN_ATTENTE') && etat(idB).startsWith('EN_ATTENTE') && lA === pa.id + 'x2' && lB === pb.id + 'x3',
      JSON.stringify({ rc, a: clientEnBase(idA), b: clientEnBase(idB), eA: etat(idA), eB: etat(idB), lA, lB }));

    await ecranDepot(p);
    /* 1. A rappelée : son client */
    await rappeler(p, idA);
    const e1 = await ecranClient(p);
    ok('1. A rappelée dans l\'écran du dépôt : son client affiché (nom, prénom, téléphone = base)',
      e1.infosVisibles && e1.nom === NOM && e1.prenom === PRENOM && e1.tel === TEL && !(e1.bouton && e1.texteBouton === 'ASSOCIER UN CLIENT'), JSON.stringify(e1));

    /* 2. B rappelée depuis A : aucun client, bouton visible */
    await rappeler(p, idB);
    const e2 = await ecranClient(p);
    ok('2. B rappelée : aucun client à l\'écran ni en mémoire (pas celui de A)', !e2.infosVisibles && !e2.nom && !e2.prenom && !e2.tel && !e2.memoire, JSON.stringify(e2));
    ok('2. B rappelée : bouton « ASSOCIER UN CLIENT » affiché', e2.bouton && e2.texteBouton === 'ASSOCIER UN CLIENT', JSON.stringify(e2));
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const c = await cliquable(p);
      ok(`2. [${w}x${h}] B rappelée : bouton visible, dans l'écran, non recouvert`, c.present && c.dedans && c.recoit, JSON.stringify(c));
    }
    await p.setViewportSize({ width: 1500, height: 900 });

    /* 3. A rappelée de nouveau */
    await rappeler(p, idA);
    const e3 = await ecranClient(p);
    ok('3. A rappelée de nouveau : son client réapparaît (= base)', e3.infosVisibles && e3.nom === NOM && e3.prenom === PRENOM && e3.tel === TEL, JSON.stringify(e3));
    ok('3. Écran = base : vente ouverte = A', (await courante(p)) === idA, await courante(p));

    /* 4. bilan */
    await attendre(() => clientEnBase(idB) === 'NULL', 2000);
    ok('4. Bilan : B sans client en base, A avec le sien', clientEnBase(idB) === 'NULL' && clientEnBase(idA) === clientId, clientEnBase(idB) + ' / ' + clientEnBase(idA));
    ok('4. Bilan : lignes de A et B, stock du dépôt et de l\'officine inchangés ; aucune vente close',
      lignes(idA) === lA && lignes(idB) === lB && stocks() === stocks0
      && q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('${idA}', '${idB}') AND str_STATUT = 'is_Closed'`) === '0',
      JSON.stringify({ lA: lignes(idA), lB: lignes(idB), stocks: stocks(), stocks0 }));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await Promise.race([b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]);
    const ids = C.ventesDuTest();
    require('../outils/journal-saisie').retirer(ids);
    C.nettoyer();
    nettoyerDepot();
    if (clientId) {
      /* client ZZAUDIT... retiré par C.nettoyer (comptes et liens compris) */
    }
    ok('Jeu d\'essai retiré : ventes, journal, client, dépôt et son stock',
      q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${C.liste(ids)})`) === '0'
      && (!clientId || q(`SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID = '${clientId}'`) === '0')
      && q(`SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}'`) === '0');
  }
  process.exit(C.bilan() ? 1 : 0);
})();
