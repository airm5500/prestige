/* DEMANDE DU 10/12, POINT 4 : vente assurance, « Veuillez ajouter un tiers-payant à la vente » alors que la vente en
 * porte deja un.
 *
 * Parcours de la pharmacie, par le vrai chemin de l'ecran : menu Ventes, bouton « Assurance », client assure (deux
 * tiers-payants A 70 % et B 20 %) tape puis Entree, numero de bon, « Ajouter une Assurance complémentaire » (B) AVANT
 * tout produit, 1er produit tape par son CIP, icone « Supprimer le produit » de cette seule ligne, puis 2e produit.
 * Attendu a chaque etape : aucun message « ajouter un tiers-payant », les deux blocs A et B a l'ecran, et la vente en
 * base porte A et B (t_preenregistrement_compte_client_tiers_payent, et la reponse net/assurance du serveur).
 * Joue avec KEY_PRIX_REF_CAISSE a 0 puis a 1 (la pharmacie l'a a 1 : colonnes P.REF | TAUX), et une variante ou B est
 * ajoute apres le 1er produit. Tout est retire a la fin (ventes, client, tiers-payants), parametres remis.
 * Lancement seul : node src/test/e2e/vente/test-tp-retrait-derniere-ligne-1012.js
 */
const C = require('../prix-reference/commun');
const { ok, q, A, vues } = C;

/* numero de bon court (colonne str_REF_BON limitee) */
const court = (cas) => String(Math.abs([...cas].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % 100000);
/* TP_A, TP_B (identifiants) et TP_A_NOM, TP_B_NOM : organismes reels d'une copie d'officine, utilises sans etre modifies */
const NOMS_TP = {};
if (process.env.TP_A) { NOMS_TP[process.env.TP_A] = process.env.TP_A_NOM; NOMS_TP[process.env.TP_B] = process.env.TP_B_NOM; }
const MESSAGE = /ajouter un tiers-payant/i;

/* tous les messages affiches par Ext.Msg depuis le debut (alert et show) */
const espionnerMessages = (p) => p.evaluate(() => {
  if (window.__msgs1012) { return; }
  window.__msgs1012 = [];
  const alerte = Ext.Msg.alert, montrer = Ext.Msg.show;
  Ext.Msg.alert = function (t, m) { window.__msgs1012.push(String(m)); return alerte.apply(this, arguments); };
  Ext.Msg.show = function (o) { window.__msgs1012.push(String(o && o.msg)); return montrer.apply(this, arguments); };
});
const messages = (p) => p.evaluate(() => window.__msgs1012.slice());
const fermerMessages = async (p) => {
  for (let i = 0; i < 3; i++) {
    const ouvert = await p.evaluate(() => Ext.Msg.isVisible());
    if (!ouvert) { return; }
    await p.evaluate(() => { const b = Ext.Msg.down('button[itemId=ok]'); if (b && b.isVisible()) { b.btnEl.dom.click(); } else { Ext.Msg.hide(); } });
    await p.waitForTimeout(300);
  }
};
/* comptes tiers-payants des blocs affiches (champ cache compteTp de chaque bloc) */
const blocsTp = (p) => p.evaluate(() => {
  const c = testextjs.app.getController('VenteCtr');
  return c.buildAssuranceData().map((t) => t.compteTp).join(',');
});

/* « Ajouter une Assurance complémentaire » par l'ecran, avec ou sans vente en cours */
async function ajouterTp(p, tpId, avecVente) {
  await p.locator('text=/Ajouter une Assurance compl/').filter({ visible: true }).first().click();
  const COMBO = 'window[title="TIERS-PAYANTS ASSOCIES"] combobox[name=compteTp]';
  await p.waitForFunction((c) => Ext.ComponentQuery.query(c).some((x) => x.isVisible(true)), COMBO, { timeout: 15000 });
  await vues.cliquer(p, COMBO);
  await p.keyboard.type(tpId, { delay: 25 });
  const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: tpId }).first();
  await item.waitFor({ timeout: 20000 });
  await item.click();
  const rep = avecVente ? p.waitForResponse((r) => /vente\/addtp\//.test(r.url()), { timeout: 30000 }) : null;
  await p.locator('.x-window').filter({ visible: true, hasText: 'TIERS-PAYANTS ASSOCIES' }).getByText('Valider', { exact: true }).click();
  if (rep) { await rep; }
  await p.waitForTimeout(1500);
}

/* icone « Supprimer le produit » de la ligne du produit, attente du retrait */
async function retirerLigne(p, produitId) {
  const icone = await p.evaluate((id) => {
    const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
    const i = g.getStore().findBy((r) => r.get('lgFAMILLEID') === id || r.get('produitId') === id);
    const n = i >= 0 ? g.getView().getNode(i) : null;
    const ic = n && n.querySelector('.x-action-col-icon');
    document.querySelectorAll('[data-e2e=suppr1012]').forEach((x) => x.removeAttribute('data-e2e'));
    if (ic) { ic.setAttribute('data-e2e', 'suppr1012'); }
    return !!ic;
  }, produitId);
  if (!icone) { return false; }
  const rep = p.waitForResponse((r) => /vente\/remove\/vno\/item\//.test(r.url()), { timeout: 30000 });
  await p.click('[data-e2e=suppr1012]');
  await rep;
  await p.waitForTimeout(2000);
  return true;
}
const lignesGrille = (p) => p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0].getStore().getCount());

/* liste deroulante a recherche distante : frappe du nom, clic sur l'element de ce nom */
async function choisirParFrappe(p, requete, texte) {
  await vues.cliquer(p, requete);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(texte, { delay: 25 });
  const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: texte }).first();
  await item.waitFor({ timeout: 20000 });
  await item.click();
}
async function taperDans(p, requete, texte) {
  await vues.cliquer(p, requete);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(texte, { delay: 15 });
}
/* parcours de la video du 10/12 : nom inconnu tape dans la recherche, « Voulez-vous ajouter un nouveau client ? » Oui,
   fenetre « Information sur le client » : nom, prenom, matricule, assurance principale TA a 70 %, puis « Associer une
   assurance » TB a 30 %, « Enregistrer » */
async function creerClientDansLaVente(p, nom, TA, TB, recherche, prenom) {
  await vues.cliquer(p, 'doventemanager #contenu #clientSearchTextField');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(recherche || nom, { delay: 20 });
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox{isVisible()} button[itemId=yes]').some((b) => b.isVisible()), null, { timeout: 30000 });
  await vues.repondre(p, 'yes');
  await p.waitForFunction(() => Ext.ComponentQuery.query('addaddclientwindow{isVisible()}').length > 0, null, { timeout: 30000 });
  await p.waitForTimeout(800);
  await taperDans(p, 'addaddclientwindow #strFIRSTNAME', nom);
  await taperDans(p, 'addaddclientwindow #strLASTNAME', prenom || 'ESSAI');
  await taperDans(p, 'addaddclientwindow #strNUMEROSECURITESOCIAL', C.MARQUE + '-NC' + String(Date.now()).slice(-6));
  await choisirParFrappe(p, 'addaddclientwindow #tiersvo', NOMS_TP[TA] || TA);
  await taperDans(p, 'addaddclientwindow #intPOURCENTAGE', '70');
  await vues.cliquer(p, 'addaddclientwindow #associertps');
  const ASSOC = 'window[title="Associer tiers-payant"]';
  await p.waitForFunction((x) => Ext.ComponentQuery.query(x + '{isVisible()}').length > 0, ASSOC, { timeout: 15000 });
  await choisirParFrappe(p, ASSOC + ' combobox[name=lgTIERSPAYANTID]', NOMS_TP[TB] || TB);
  await taperDans(p, ASSOC + ' numberfield[name=taux]', '30');
  await p.locator('.x-window').filter({ visible: true, hasText: 'Associer tiers-payant' }).getByText('Enregistrer', { exact: true }).click();
  await p.waitForTimeout(800);
  const rep = p.waitForResponse((r) => r.url().includes('client/add/assurance'), { timeout: 30000 });
  await vues.cliquer(p, 'addaddclientwindow #btnAddClientAssurance');
  let r = await (await rep).json();
  if (r && r.doublonClient) {
    /* « Doublon possible » : Oui, l'envoi est rejoue avec l'accord */
    const rep2 = p.waitForResponse((x) => x.url().includes('client/add/assurance'), { timeout: 30000 });
    await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox{isVisible()} button[itemId=yes]').some((b) => b.isVisible()), null, { timeout: 30000 });
    await vues.repondre(p, 'yes');
    r = await (await rep2).json();
    r.doublonConfirme = true;
  }
  await p.waitForTimeout(1500);
  return r;
}
/* produit choisi dans la liste deroulante (nom tape, clic sur la ligne), puis Entree dans QD */
async function choisirArticleDansLaListe(p, produitId) {
  const nom = q("SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '" + produitId + "'");
  await vues.cliquer(p, C.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(nom.slice(0, 12), { delay: 25 });
  const item = p.locator('.x-boundlist-item').filter({ visible: true, hasText: nom.slice(0, 12) }).first();
  await item.waitFor({ timeout: 20000 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(assurance|item|vno)/.test(r.url()), { timeout: 60000 });
  await p.locator('.x-boundlist-item').filter({ visible: true }).filter({ hasText: nom }).first().click();
  await p.waitForTimeout(600);
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
}

/* tiers-payants de la vente en base */
const tpEnBase = (venteId) => q("SELECT IFNULL(GROUP_CONCAT(c.lg_TIERS_PAYANT_ID ORDER BY c.lg_TIERS_PAYANT_ID), '') FROM t_preenregistrement_compte_client_tiers_payent x"
  + " JOIN t_compte_client_tiers_payant c ON c.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = x.lg_COMPTE_CLIENT_TIERS_PAYANT_ID WHERE x.lg_PREENREGISTREMENT_ID = '" + venteId + "'");

async function scenario(sess, cas, prixRef, tpAvantProduit, TA, TB, P1, P2) {
  const { p } = sess;
  await espionnerMessages(p);
  const debut = (await messages(p)).length;
  await C.passerEnAssurance(p);
  if (tpAvantProduit === 'client-apres') {
    /* le 1er produit avant le client, puis le client et son 2e tiers-payant */
    await C.taperArticle(p, C.cip(P1));
    await fermerMessages(p);
    await C.choisirClient(p, C.MARQUE + ' TPR12');
    await C.saisirBon(p, 1, C.MARQUE + '-B1-' + court(cas));
    await ajouterTp(p, TB, true);
    await C.saisirBon(p, 2, C.MARQUE + '-B2-' + court(cas));
    tpAvantProduit = true;
  } else {
    await C.choisirClient(p, C.MARQUE + ' TPR12');
    await C.saisirBon(p, 1, C.MARQUE + '-B1-' + court(cas));
    if (tpAvantProduit) { await ajouterTp(p, TB, false); await C.saisirBon(p, 2, C.MARQUE + '-B2-' + court(cas)); }
    await C.taperArticle(p, C.cip(P1));
  }
  await fermerMessages(p);
  const vente = await C.venteCourante(p);
  C.noterVente(vente);
  if (!tpAvantProduit) { await ajouterTp(p, TB, true); await C.saisirBon(p, 2, C.MARQUE + '-B2-' + court(cas)); }
  const blocs1 = await blocsTp(p);
  ok(cas + ' : après le 1er produit, deux blocs tiers-payants à l\'écran', blocs1.split(',').filter(Boolean).length === 2, blocs1);
  ok(cas + ' : après le 1er produit, la vente porte A et B en base', !!vente && tpEnBase(vente) === [TA, TB].sort().join(','), vente + ' ' + (vente && tpEnBase(vente)));

  const retire = await retirerLigne(p, P1.id);
  await fermerMessages(p);
  ok(cas + ' : la ligne du 1er produit est retirée par l\'écran, grille vide', retire && await lignesGrille(p) === 0, retire);
  const blocs2 = await blocsTp(p);
  ok(cas + ' : après le retrait de la dernière ligne, les deux blocs restent', blocs2 === blocs1, blocs2 + ' (avant ' + blocs1 + ')');

  await C.taperArticle(p, C.cip(P2));
  await p.waitForTimeout(1500);
  const venteApres = await C.venteCourante(p);
  C.noterVente(venteApres);
  const msgs = (await messages(p)).slice(debut);
  await fermerMessages(p);
  ok(cas + ' : nouveau produit ajouté sans « Veuillez ajouter un tiers-payant à la vente »', !msgs.some((m) => MESSAGE.test(m)), msgs.join(' | '));
  ok(cas + ' : nouveau produit dans la grille (1 ligne)', await lignesGrille(p) === 1, await lignesGrille(p));
  const blocs3 = await blocsTp(p);
  ok(cas + ' : après le nouveau produit, les deux blocs restent', blocs3 === blocs1, blocs3);
  ok(cas + ' : la vente porte toujours A et B en base', !!venteApres && tpEnBase(venteApres) === [TA, TB].sort().join(','), venteApres + ' ' + (venteApres && tpEnBase(venteApres)));
  /* le net du serveur repartit bien entre les deux organismes */
  const s = venteApres ? await C.netServeur(sess, venteApres) : null;
  const comptes = s && s.data ? (s.data.tierspayants || []).length : 0;
  ok(cas + ' : le net du serveur compte deux organismes', comptes === 2, JSON.stringify(s && s.data && s.data.tierspayants));
}

const clientsCrees = [];
/* parcours de la video : client cree dans la vente, 1er produit en stock insuffisant force, retire, 2e choisi dans la liste */
async function scenarioCreation(sess, cas, TA, TB, P1, P2, forcer, doublon, generer) {
  const { p } = sess;
  await espionnerMessages(p);
  const debut = (await messages(p)).length;
  await C.passerEnAssurance(p);
  const nom = doublon ? C.MARQUE + ' TPR12' : C.MARQUE + ' NC' + String(Date.now()).slice(-6);
  /* doublon : le client d'essai « ESSAI <MARQUE> TPR12 » existe ; la recherche porte sur un texte introuvable */
  const r = await creerClientDansLaVente(p, doublon ? 'ESSAI' : nom, TA, TB, doublon ? C.MARQUE + ' INTROUVABLE' : null, doublon ? C.MARQUE + ' TPR12' : null);
  if (doublon) { ok(cas + ' : « Doublon possible » affiché puis accepté', r && r.doublonConfirme, JSON.stringify(r).slice(0, 200)); }
  if (r && r.data && r.data.lgCLIENTID) { clientsCrees.push(r.data.lgCLIENTID); }
  ok(cas + ' : client créé par la fenêtre de la vente, avec deux assurances', r && r.success && (r.data.tiersPayants || []).length === 2,
    JSON.stringify(r && r.data && (r.data.tiersPayants || []).map((t) => t.lgTIERSPAYANTID + '/' + t.taux + '/' + t.order)));
  await fermerMessages(p);
  const blocs0 = await blocsTp(p);
  if (generer) {
    /* numero de bon par « Générer » (capture du 10/12 : 2612090018) */
    const rep = p.waitForResponse((x) => /vente\/numero-bon\//.test(x.url()), { timeout: 30000 });
    await p.locator('text=/^\s*Générer\s*$/').filter({ visible: true }).first().click();
    const rg = await (await rep).json().catch(() => ({}));
    await p.waitForTimeout(800);
    ok(cas + ' : numéro de bon généré par le bouton', rg && rg.success, JSON.stringify(rg).slice(0, 120));
  } else {
    await C.saisirBon(p, 1, C.MARQUE + '-B1-' + court(cas));
  }
  if (forcer) {
    C.exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 0, int_NUMBER = 0 WHERE lg_FAMILLE_ID = '" + P1.id + "' AND lg_EMPLACEMENT_ID = '1'");
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(C.cip(P1), { delay: 15 });
    const rep = p.waitForResponse((x) => /\/vente\/add\/(assurance|item|vno)/.test(x.url()), { timeout: 60000 });
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /forcer le stock/.test(m.getEl().dom.textContent)
      && m.down('button[itemId=yes]').isVisible()), null, { timeout: 30000 });
    await vues.repondre(p, 'yes');
    await rep;
    await p.waitForTimeout(1500);
  } else {
    /* le stock du produit a pu etre vide par les parcours precedents : la demande « forcer le stock » est acceptee */
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(C.cip(P1), { delay: 15 });
    const rep = p.waitForResponse((x) => /\/vente\/add\/(assurance|item|vno)/.test(x.url()), { timeout: 60000 });
    await p.keyboard.press('Enter');
    const force = p.waitForFunction(() => Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /forcer le stock/.test(m.getEl().dom.textContent)
      && m.down('button[itemId=yes]').isVisible()), null, { timeout: 60000 }).then(() => 'force');
    if (await Promise.race([rep.then(() => 'ok'), force]) === 'force') { await vues.repondre(p, 'yes'); await rep; }
    await p.waitForTimeout(1200);
  }
  await fermerMessages(p);
  const vente = await C.venteCourante(p);
  C.noterVente(vente);
  const blocs1 = await blocsTp(p);
  const enBase1 = vente ? tpEnBase(vente) : '';
  ok(cas + ' : 1er produit ajouté, vente créée avec les tiers-payants affichés', !!vente && enBase1.split(',').filter(Boolean).length === blocs1.split(',').filter(Boolean).length && blocs1 !== '',
    'écran ' + blocs1 + ' (après création ' + blocs0 + ') | base ' + enBase1);
  const retire = await retirerLigne(p, P1.id);
  await fermerMessages(p);
  ok(cas + ' : ligne du 1er produit retirée, grille vide', retire && await lignesGrille(p) === 0, retire);
  const blocs2 = await blocsTp(p);
  ok(cas + ' : après le retrait, les blocs tiers-payants restent', blocs2 === blocs1, blocs2 + ' (avant ' + blocs1 + ')');
  await choisirArticleDansLaListe(p, P2.id);
  const venteApres = await C.venteCourante(p);
  C.noterVente(venteApres);
  const msgs = (await messages(p)).slice(debut);
  await fermerMessages(p);
  ok(cas + ' : 2e produit choisi dans la liste sans « Veuillez ajouter un tiers-payant à la vente »', !msgs.some((m) => MESSAGE.test(m)), msgs.join(' | ').replace(/<[^>]+>/g, '').slice(-700));
  ok(cas + ' : 2e produit dans la grille (1 ligne)', await lignesGrille(p) === 1, await lignesGrille(p));
  const s2 = venteApres ? await C.netServeur(sess, venteApres) : null;
  const partTp = s2 && s2.data ? s2.data.montantTp : null;
  ok(cas + ' : part assurance du 2e produit non nulle (serveur)', partTp > 0, JSON.stringify(s2 && s2.data && { montantTp: s2.data.montantTp, net: s2.data.montantNet, msg: s2.msg }));
  /* net demande par l'ecran : Entree dans le champ Produit vide */
  await vues.cliquer(p, C.CHAMP_PRODUIT);
  const repNet = p.waitForResponse((x) => /vente\/net\/assurance/.test(x.url()), { timeout: 30000 }).catch(() => null);
  await p.keyboard.press('Enter');
  /* retour Codex du 10/12 : la reponse du recalcul est exigee (un delai depasse ne passe plus pour un succes) */
  const rNet = await repNet;
  let corpsNet = null;
  try { corpsNet = rNet ? await rNet.json() : null; } catch (e) { corpsNet = null; }
  const tpsNet = corpsNet && corpsNet.data ? (corpsNet.data.tierspayants || []) : [];
  ok(cas + ' : l\'écran a reçu la réponse du recalcul (vente/net/assurance), avec les organismes affichés (le 2e TP d\'un client créé dans la vente n\'est pas repris : voulu, 10/12)',
    !!rNet && rNet.ok() && tpsNet.length === blocs1.split(',').filter(Boolean).length && tpsNet.length > 0 && corpsNet.data.montantTp === partTp,
    JSON.stringify({ statut: rNet && rNet.status(), organismes: tpsNet.length, montantTp: corpsNet && corpsNet.data && corpsNet.data.montantTp, serveur: partTp }));
  await p.waitForTimeout(1200);
  const msgsNet = (await messages(p)).slice(debut);
  await fermerMessages(p);
  ok(cas + ' : net demandé par l\'écran sans « ajouter un tiers-payant »', !msgsNet.some((m) => MESSAGE.test(m)), msgsNet.slice(-2).join(' | ').replace(/<[^>]+>/g, ''));
  const a2 = await C.netAffiche(p);
  ok(cas + ' : part assurance affichée = serveur', a2.partTp === partTp && partTp > 0, JSON.stringify(a2) + ' serveur ' + partTp);
}

const erreurs = [];
/* une session de navigateur par cas : l'ecran relit KEY_PRIX_REF_CAISSE a son ouverture */
async function cas(nom, prixRef, tpAvantProduit, TA, TB, P1, P2, ligneC) {
  A.parametre('KEY_PRIX_REF_CAISSE', prixRef);
  A.parametre('KEY_LIGNE_COMPTANT_VO', ligneC);
  if (process.env.EFFET_1012) { A.parametre('VENTE_EFFET_CHARGEMENT', process.env.EFFET_1012); }
  const sess = await C.connecterEtOuvrirVente();
  try {
    if (String(tpAvantProduit).startsWith('creation')) {
      await scenarioCreation(sess, nom, TA, TB, P1, P2, /forcee/.test(tpAvantProduit), /doublon/.test(tpAvantProduit), /generer/.test(tpAvantProduit));
    } else {
      await scenario(sess, nom, prixRef, tpAvantProduit, TA, TB, P1, P2);
    }
  } catch (e) {
    ok(nom + ' : parcours sans exception', false, e.stack);
  } finally {
    C.noterVente(await C.venteCourante(sess.p).catch(() => null));
    erreurs.push(...sess.erreurs);
    await sess.b.close();
  }
}

(async () => {
  const TA = process.env.TP_A || A.tiersPayant('T12A', '1'), TB = process.env.TP_B || A.tiersPayant('T12B', '1');
  const P1 = C.produitSansReference(3), P2 = C.produitSansReference(4);
  A.ouvrirCaisse();
  try {
    const sess0 = await C.connecterEtOuvrirVente();
    await A.clientAssure(sess0.api, 'TPR12', [{ tp: TA, taux: 70 }, { tp: TB, taux: 20 }]);
    await sess0.b.close();
    const filtre = process.env.CAS_1012 ? Number(process.env.CAS_1012) : 0;
    /* nom, KEY_PRIX_REF_CAISSE, B avant le 1er produit, KEY_LIGNE_COMPTANT_VO (reglage de la pharmacie : 1, 1, 1) */
    const liste = [['P.REF 1, colonne C 1, B avant le produit', '1', true, '1'], ['P.REF 1, colonne C 0, B avant le produit', '1', true, '0'],
      ['P.REF 0, colonne C 1, B avant le produit', '0', true, '1'], ['P.REF 0, colonne C 0, B avant le produit', '0', true, '0'],
      ['P.REF 1, colonne C 1, B après le 1er produit', '1', false, '1'], ['P.REF 0, colonne C 0, B après le 1er produit', '0', false, '0'],
      ['vidéo : client créé dans la vente, 1er produit forcé, P.REF 1, colonne C 1', '1', 'creation-forcee', '1'],
      ['client créé dans la vente, 1er produit en stock, P.REF 1, colonne C 1', '1', 'creation', '1'],
      ['client créé dans la vente, 1er produit forcé, P.REF 0, colonne C 0', '0', 'creation-forcee', '0'],
      ['vidéo : client créé dans la vente (doublon accepté), 1er produit forcé, P.REF 1, colonne C 1', '1', 'creation-forcee-doublon', '1'],
      ['vidéo : client créé (doublon), bon généré, 1er produit forcé, P.REF 1, colonne C 1', '1', 'creation-forcee-doublon-generer', '1']];
    let joues = 0;
    for (let i = 0; i < liste.length; i++) {
      if (!filtre || filtre === i + 1) { joues++; await cas(liste[i][0], liste[i][1], liste[i][2], TA, TB, P1, P2, liste[i][3]); }
    }
    /* retour Codex du 10/12 : un filtre qui ne retient aucun parcours ne passe pas pour un succes */
    ok('Au moins un parcours joué (filtre CAS_1012 = ' + (filtre || 'aucun') + ')', joues > 0, joues + ' / ' + liste.length);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    C.nettoyer();
    /* clients crees par la fenetre de la vente (identifiants tires par le serveur) */
    clientsCrees.forEach((id) => C.exec("DELETE FROM t_ayant_droit WHERE lg_CLIENT_ID = '" + id + "';"
      + " DELETE l FROM t_compte_client_tiers_payant l JOIN t_compte_client c ON c.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID WHERE c.lg_CLIENT_ID = '" + id + "';"
      + " DELETE FROM t_compte_client WHERE lg_CLIENT_ID = '" + id + "'; DELETE FROM t_client WHERE lg_CLIENT_ID = '" + id + "'"));
    ok('Clients créés par la vente retirés', clientsCrees.every((id) => q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID = '" + id + "'") === '0'), clientsCrees.join(','));
    process.exit(A.bilan() ? 1 : 0);
  }
})();
