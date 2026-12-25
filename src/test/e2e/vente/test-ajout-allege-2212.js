/* AJOUT D'UN ARTICLE A LA VENTE : MISES EN PAGE INUTILES RETIREES (22/12, sonde de mai comparee a la version actuelle).
 *
 * Constat : chaque article ajoute relancait 5 mises en page de tout l'ecran, dont une pour vider le bandeau des
 * contre-indications deja vide, et deux au lieu d'une pour le net a payer et la remise.
 *
 * Par l'ecran, au clavier (CIP, Entree, quantite, Entree), quantites differentes :
 *  A. comptant, puis avec une remise de 5 % ;
 *  B. assurance, client d'essai a deux organismes.
 * Apres chaque ajout :
 *  - ECONOMIE : au plus 3 mises en page (comptant, a partir du 2e article ; 5 avant) ;
 *  - NON-REGRESSION : l'ecran (place, taille, texte et valeur de chaque element visible) est identique a ce qu'il
 *    devient apres une mise en page complete forcee : rien n'est reste mal place ;
 *  - RAPPROCHEMENT : net et remise affiches = net recu du serveur = lignes en base (somme des lignes - remise) ;
 *    part client + part des organismes = total ;
 *  - BILAN : autant de lignes en base que d'articles tapes, avec leurs quantites ; aucune erreur JavaScript.
 *  C. paiement en deux modes : especes sous le net, WAVE pour la difference, puis un article de plus (complement
 *     recalcule) ; reglement par cheque (montant recu force au net) ; mise en attente et rappel, puis un article.
 *  - COMPARAISON AVEC L'ANCIEN ECRAN (Codex, 22/12) : E2E_PHOTOS=<fichier> enregistre l'ecran de chaque etape ;
 *    E2E_REFERENCE=<fichier> d'une execution sur l'ancien code : chaque etape doit etre identique, element par element
 *    (place, taille, valeur, couleurs, lecture seule), hors numero de vente, dates et heures.
 * Jeu d'essai ZZAUDIT, retire a la fin. Lancement par avec-verrou.sh.
 */
const G = require('../gels-vente/commun-gels');
const { A, L } = G;
const { ok, q } = A;
const PLAFOND = Number(process.env.PLAFOND || 3);

const fs = require('fs');
const REFERENCE = process.env.E2E_REFERENCE ? JSON.parse(fs.readFileSync(process.env.E2E_REFERENCE, 'utf8')) : null;
const photos = {};
const photo = (p) => p.evaluate(() => {
  const v = Ext.ComponentQuery.query('doventemanager')[0];
  const rang = {};
  return v.query('*').filter((c) => c.rendered && c.el && c.el.dom && c.isVisible(true)).map((c) => {
    const r = c.el.dom.getBoundingClientRect(), nom = c.itemId || c.xtype || ''; rang[nom] = (rang[nom] || 0) + 1;
    const st = getComputedStyle(c.inputEl ? c.inputEl.dom : c.el.dom);
    return [nom + '#' + rang[nom], r.left.toFixed(1), r.top.toFixed(1), r.width.toFixed(1), r.height.toFixed(1),
      c.getRawValue ? String(c.getRawValue()) : '', c.readOnly ? 'lecture' : '', c.disabled ? 'inactif' : '', st.color, st.backgroundColor,
      c.items && c.items.length ? '' : c.el.dom.textContent.replace(/\s+/g, ' ').trim()].join('|')
      .replace(/\d{2}[/:]\d{2}([/:]\d{2,4})?/g, '<date>').replace(/\b\d{6,}_?\d*\b/g, '<num>');
  });
});
const ecartsEntre = (x, y) => y.filter((e) => !x.includes(e)).map((e) => '+ ' + e).concat(x.filter((e) => !y.includes(e)).map((e) => '- ' + e));
async function memeQueComplete(p, nom) {
  await p.waitForTimeout(400);
  const avant = await photo(p);
  photos[nom] = avant;
  await p.evaluate(() => { Ext.ComponentQuery.query('viewport')[0].updateLayout(); Ext.ComponentQuery.query('doventemanager')[0].query('container').forEach((c) => c.updateLayout()); Ext.AbstractComponent.flushLayouts(); });
  await p.waitForTimeout(300);
  const ecarts = ecartsEntre(avant, await photo(p));
  ok(nom + ' : écran identique après une mise en page complète (' + avant.length + ' éléments)', avant.length > 40 && !ecarts.length, ecarts.slice(0, 4).join(' ; '));
  if (REFERENCE) {
    const e = REFERENCE[nom] ? ecartsEntre(REFERENCE[nom], avant) : ['étape absente de la référence'];
    ok(nom + ' : écran identique à celui de l\'ancien code', !e.length, e.length + ' : ' + e.slice(0, 4).join(' ; '));
  }
}
/* assurance : le net n'est calcule qu'au clic sur « AFFICHER NET A PAYER » */
async function ajouterEtAfficherNet(p, cip, qte) {
  await G.choisirProduit(p, cip);
  await G.zero(p);
  const ajoutee = p.waitForResponse((r) => /\/vente\/(add|update)/.test(r.url()) && r.request().method() !== 'GET', { timeout: 30000 });
  await p.keyboard.press('Control+A'); await p.keyboard.type(String(qte)); await p.keyboard.press('Enter');
  await ajoutee; await p.waitForTimeout(1500); await fermer(p);
  L.noterVente(await L.venteCourante(p));
  const net = p.waitForResponse((r) => /\/vente\/net\/assurance/.test(r.url()), { timeout: 30000 });
  await L.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
  await net; await p.waitForTimeout(1200); await fermer(p);
}
async function ajouter(p, cip, qte) {
  await G.choisirProduit(p, cip);
  await G.zero(p);
  const net = p.waitForResponse((r) => /\/vente\/net\/(vno|assurance)/.test(r.url()), { timeout: 30000 });
  await p.keyboard.press('Control+A'); await p.keyboard.type(String(qte)); await p.keyboard.press('Enter');
  await net;
  await p.waitForTimeout(1200);
  L.noterVente(await L.venteCourante(p));
  return (await G.releve(p)).runs;
}
const lignes = (id) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(f.int_CIP, 'x', d.int_QUANTITY) ORDER BY f.int_CIP), '') FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '" + id + "'");
const somme = (id) => Number(q("SELECT COALESCE(SUM(int_PRICE), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'"));
async function rapprocher(p, nom, assurance) {
  const r = await L.rail(p), id = await L.venteCourante(p), s = somme(id);
  const remise = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldset] [xtype=container] #montantRemise')[0].getValue()).replace(/\D/g, '')) || 0);
  ok(nom + ' : net et remise affichés = réponse du serveur', r.net.valeur === Number(r.montantNet) && remise === Number(r.remise || 0), JSON.stringify({ net: r.net.valeur, serveur: r.montantNet, remise, remiseServeur: r.remise }));
  if (assurance) {
    ok(nom + ' : part client + organismes + remise = lignes en base, organismes affichés = serveur',
      Math.abs(r.net.valeur + Number(r.montantTp) + remise - s) <= 5 && r.tp && r.tp.valeur === Number(r.montantTp), JSON.stringify({ net: r.net.valeur, tp: r.montantTp, remise, base: s }));
  } else {
    ok(nom + ' : net + remise = lignes en base', Math.abs(r.net.valeur + remise - s) <= 5, JSON.stringify({ net: r.net.valeur, remise, base: s }));
  }
  return { net: r.net.valeur, remise };
}

const lire = (p, champ) => p.evaluate((c) => { const f = Ext.ComponentQuery.query('doventemanager #contenu #' + c)[0];
  return { visible: !!(f && f.isVisible(true)), v: f ? Number(String(f.getValue()).replace(/\D/g, '')) || 0 : 0, lecture: !!(f && f.readOnly) }; }, champ);
async function fermer(p) { for (let i = 0; i < 3 && await L.vues.texteMessage(p).catch(() => ''); i++) { await L.vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); } }

/* C. la vente comptant de A : deux modes, cheque, attente et rappel */
async function suiteReglements(p, P, idA, tri) {
  const vues = L.vues, MODE = 'doventemanager #contenu [xtype=fieldset] [xtype=container] #typeReglement';
  const net = (await L.rail(p)).net.valeur;
  await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
  await p.keyboard.press('Control+A'); await p.keyboard.type(String(net - 100), { delay: 60 }); await p.keyboard.press('Enter');
  await vues.attendreMessage(p, 'associer un autre mode', 15000);
  await vues.repondre(p, 'yes');
  await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid')[0]; return w && w.isVisible() && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
  await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /^\s*\d*\s*WAVE\s*$/ }).first().click();
  await p.waitForTimeout(1500);
  if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
    await p.evaluate((nom) => { const st = Ext.ComponentQuery.query('clientLambda #lambdaClientGrid')[0].getStore();
      st.getProxy().extraParams = Ext.apply(st.getProxy().extraParams || {}, { query: nom }); st.load(); }, 'ZZALLEGE');
    const l = p.locator('.x-window:visible .x-grid-row').filter({ hasText: 'ZZALLEGE' }).first();
    await l.waitFor({ timeout: 20000 }); await l.locator('.x-action-col-icon').first().click();
    await p.waitForTimeout(1500); await fermer(p);
  }
  await ajouter(p, P[5].cip, 3); await fermer(p);
  const r = await rapprocher(p, 'C1. deux modes, un article de plus');
  const recu = await lire(p, 'montantRecu'), extra = await lire(p, 'montantExtra');
  ok('C1. le complément mobile est visible et recalculé : espèces + mobile = nouveau net', extra.visible && recu.v + extra.v === r.net && r.net > net,
    JSON.stringify({ recu: recu.v, extra: extra.v, net: r.net }));
  await memeQueComplete(p, 'C1. deux modes');

  /* rappel apres mise en attente */
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnStandBy');
  await p.waitForTimeout(2500);
  if (await vues.texteMessage(p)) { await vues.repondre(p, 'yes').catch(() => vues.repondre(p, 'ok').catch(() => {})); }
  await p.waitForTimeout(1500);
  const ref = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + idA + "'");
  await L.ouvrirEcran(p, 'cloturerventemanager'); await L.visible(p, 'cloturerventemanager #addBtn'); await p.waitForTimeout(2000);
  const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
  await rangee.waitFor({ timeout: 30000 }); await rangee.locator('.act-modifier').first().click();
  await L.visible(p, L.CHAMP_PRODUIT); await p.waitForTimeout(3500);
  ok('C2. la vente rappelée est bien celle mise en attente', (await L.venteCourante(p)) === idA);
  await ajouter(p, P[6].cip, 2); await fermer(p);
  await rapprocher(p, 'C2. vente rappelée, un article de plus');
  await memeQueComplete(p, 'C2. vente rappelée');

  /* cheque : montant recu force au net, y compris apres un ajout */
  await vues.choisir(p, MODE, 'Cheques'); await p.waitForTimeout(1500); await fermer(p);
  await ajouter(p, P[7].cip, 4); await fermer(p);
  const r3 = await rapprocher(p, 'C3. chèque, un article de plus');
  ok('C3. chèque : montant reçu = net', (await lire(p, 'montantRecu')).v === r3.net, JSON.stringify([await lire(p, 'montantRecu'), r3]));
  await memeQueComplete(p, 'C3. chèque');
  const attendu = tri([[P[0], 1], [P[1], 2], [P[2], 3], [P[3], 12], [P[4], 2], [P[5], 3], [P[6], 2], [P[7], 4]]);
  ok('C. bilan : une ligne par article, bonnes quantités, une seule vente', lignes(idA) === attendu, lignes(idA));
}

(async () => {
  let s = null;
  try {
    A.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => L.produitSimple(130 + i)); P.forEach((x) => { x.cip = L.cip(x); });
    const tri = (l) => l.map(([x, n]) => x.cip + 'x' + n).sort().join(',');
    L.remiseEssai(5, P);
    s = await G.connecter({ width: 1500, height: 900 }, process.env.NAV || 'chromium');
    const { p, api, erreurs } = s;

    /* A. comptant */
    /* client standard (type 6), seul type propose par la fenetre du paiement mobile */
    await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: 'ZZALLEGE', strLASTNAME: A.MARQUE + ' ALLEGECPT', strADRESSE: '', lgTYPECLIENTID: '6', consentSms: 'false' });
    await L.nouvelleVente(p);
    await G.instrumenter(p, []);
    const qtes = [1, 2, 3, 12]; let r;
    for (let i = 0; i < 4; i++) {
      const n = await ajouter(p, P[i].cip, qtes[i]);
      if (i) { ok('A' + (i + 1) + '. comptant : au plus ' + PLAFOND + ' mises en page par article ajouté', n >= 1 && n <= PLAFOND, n); }
      await rapprocher(p, 'A' + (i + 1));
      await memeQueComplete(p, 'A' + (i + 1));
    }
    await L.choisirRemise(p, A.MARQUE + ' 5');
    await p.waitForTimeout(1200);
    const n5 = await ajouter(p, P[4].cip, 2);
    ok('A5. comptant avec remise : au plus ' + PLAFOND + ' mises en page', n5 >= 1 && n5 <= PLAFOND, n5);
    r = await rapprocher(p, 'A5. remise 5 %');
    ok('A5. la remise est bien appliquée', r.remise > 0, r.remise);
    await memeQueComplete(p, 'A5. remise 5 %');
    const idA = await L.venteCourante(p);
    ok('A. bilan : une ligne par article, bonnes quantités', lignes(idA) === tri([[P[0], 1], [P[1], 2], [P[2], 3], [P[3], 12], [P[4], 2]]), lignes(idA));

    await suiteReglements(p, P, idA, tri);

    /* B. assurance (plusieurs organismes : test-detail-tp-reglement-1012, joue aussi sur ce front) */
    const tp1 = A.tiersPayant('AL1', '1');
    await A.clientAssure(api, 'ALLEGE', [{ tp: tp1, taux: 70 }]);
    await L.nouvelleVente(p);
    await L.passerEnAssurance(p);
    await L.choisirClient(p, A.MARQUE + ' ALLEGE');
    await L.saisirBon(p, 1, 'ZZALLEGE1');
    for (let i = 0; i < 3; i++) {
      await ajouterEtAfficherNet(p, P[i].cip, qtes[i]);
      await rapprocher(p, 'B' + (i + 1), true);
      await memeQueComplete(p, 'B' + (i + 1) + '. assurance');
    }
    const idB = await L.venteCourante(p);
    ok('B. bilan : une ligne par article, bonnes quantités', idB !== idA && lignes(idB) === tri([[P[0], 1], [P[1], 2], [P[2], 3]]), lignes(idB));
    ok('Aucune erreur JavaScript', !erreurs.length, erreurs.slice(0, 2).join(' | '));
  } catch (e) { ok('Déroulement sans erreur', false, e.message.slice(0, 500)); }
  finally { try { if (s) { await s.b.close(); } } finally { A.nettoyer(); } }
  if (process.env.E2E_PHOTOS) { fs.writeFileSync(process.env.E2E_PHOTOS, JSON.stringify(photos)); }
  A.bilan();
})();
