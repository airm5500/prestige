/* VENTE AU COMPTANT : BOUTON « ASSOCIER UN CLIENT » ET CLIENT D'UNE VENTE RAPPELEE (retours du 10/12, points 1 et 2).
 *
 * Point 1 (capture : vente au comptant, nature Prescription, 3 lignes, le bouton « ASSOCIER UN CLIENT » absent).
 * Point 2 (prevente avec un client associe : au rappel, le client ne s'affiche pas, « aleatoire »).
 *
 * Parcours de la caissiere, par les vues (menu Ventes, articles tapes au clavier, boutons cliques) :
 *  1. vente B au comptant (P1 x2) sans client, mise en attente ;
 *  2. vente A au comptant (P0 x1), client standard d'essai associe par « ASSOCIER UN CLIENT » ;
 *  3. numero de B tape dans « N° ticket / scan » : « Mettre la vente actuelle en attente et rappeler l'autre » ;
 *     B ouverte : SANS client (ecran et base), bouton « ASSOCIER UN CLIENT » visible et cliquable ;
 *  4. numero de A tape a son tour : A ouverte AVEC son client (nom, prenom, telephone = base), sans le bouton
 *     d'association (« CHANGER LE CLIENT » n'est propose que pour le client associe dans la vente en cours) ;
 *  5. meme rappel de A depuis une vente neuve vide, trois fois de suite : le client s'affiche a chaque fois ;
 *  6. ergonomie a 1280 x 600 et 1366 x 768 : bouton dans l'ecran et non recouvert (B rappelee).
 * Bilan : aucune vente cloturee, aucun mouvement de stock ni de caisse ; B sans client en base, A avec le sien.
 * Jeu d'essai retire par A.nettoyer() (ventes, client ZZAUDIT, stocks).
 *   BASE=http://localhost:12080/prestige DB_TEST=moaye E2E_BASE_LIBRE=1 node src/test/e2e/vente/test-client-comptant-rappel-1012.js
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q } = L;
const BOUTON = 'doventemanager #contenu #btnClientComptant';

const cliquable = (p, requete) => p.evaluate((r) => {
  const c = Ext.ComponentQuery.query(r).find((x) => x.isVisible(true));
  if (!c) { return { present: false }; }
  const b = c.el.dom.getBoundingClientRect();
  const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  return { present: true, texte: c.getText ? c.getText() : '', dedans: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, recoit: !!e && c.el.dom.contains(e) };
}, requete);
/* ce que la caissiere voit du client : champs nom / prenom / telephone (affiches ou non) et bouton */
const ecranClient = (p) => p.evaluate((r) => {
  const v = (s) => { const x = Ext.ComponentQuery.query('doventemanager #contenu ' + s)[0]; return x ? x.getValue() : null; };
  const infos = Ext.ComponentQuery.query('doventemanager #contenu #nomClient')[0];
  const b = Ext.ComponentQuery.query(r)[0];
  return { nom: v('#nomClient'), prenom: v('#prenomClient'), tel: v('#telephoneClient'), infosVisibles: !!infos && infos.isVisible(true),
    bouton: !!b && b.isVisible(true), texteBouton: b ? b.getText() : null };
}, BOUTON);
const clientEnBase = (id) => q(`SELECT IFNULL(lg_CLIENT_ID, 'NULL') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const refDe = (id) => q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const etatSaisie = (id) => q(`SELECT IFNULL(etat_saisie, '-') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const attendre = async (f, delai) => { const fin = Date.now() + delai; let v; while (Date.now() < fin) { v = f(); if (v) { return v; } await new Promise((r) => setTimeout(r, 400)); } return f(); };

async function ajouter(p, produit, qte) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(L.cip(produit), { delay: 30 });
  await p.locator('.x-boundlist-item:visible').filter({ hasText: L.cip(produit) }).first().click();
  await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 15000 }).catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #qtyField');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
  for (let i = 0; i < 3 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); }
}
async function associerClient(p, nom) {
  await vues.cliquer(p, BOUTON);
  await p.waitForFunction(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()), null, { timeout: 15000 });
  await p.waitForTimeout(700);
  await p.keyboard.type(nom, { delay: 40 });
  const ligne = p.locator('.x-window .x-grid-row').filter({ visible: true, hasText: nom }).first();
  await ligne.waitFor({ timeout: 20000 });
  const maj = p.waitForResponse((r) => /\/vente\/update\/client/.test(r.url()), { timeout: 30000 });
  await ligne.locator('img.x-action-col-icon').first().click();
  const r = await (await maj).json().catch(() => ({}));
  await p.waitForTimeout(1200);
  return r;
}
async function mettreEnAttente(p, id) {
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnStandBy');
  await attendre(() => etatSaisie(id).startsWith('EN_ATTENTE'), 15000);
  for (let i = 0; i < 3 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); }
  await p.waitForTimeout(1000);
}
/* numero tape dans « N° ticket / scan » ; si la vente ouverte a des produits : « Mettre la vente actuelle en attente » */
async function rappeler(p, ref, id) {
  await vues.cliquer(p, 'doventemanager #preventeSearchField');
  await p.waitForTimeout(300);
  await p.keyboard.type(ref, { delay: 40 });
  await p.keyboard.press('Enter');
  const choix = p.locator('#psv-choix-attente');
  if (await choix.waitFor({ state: 'visible', timeout: 4000 }).then(() => true).catch(() => false)) {
    await choix.click();
  }
  await p.waitForFunction((v) => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID === v; }, id, { timeout: 30000 });
  await p.waitForLoadState('networkidle').catch(() => {});
  await p.waitForTimeout(2500);
}

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    A.parametre('VENTE_EFFET_CHARGEMENT', 'mieux');
    const P = [L.produitSimple(43), L.produitSimple(44)];
    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    const suffixe = Date.now().toString().slice(-6);
    const NOM = 'ZZRC' + suffixe, PRENOM = A.MARQUE + 'RAPPEL', TEL = '0745' + suffixe;
    const cree = await p.evaluate(async (a) => JSON.parse(await (await fetch('../api/v1/client/add/lambda', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strFIRSTNAME: a.nom, strLASTNAME: a.prenom, strADRESSE: a.tel, lgTYPECLIENTID: '6' }) })).text()), { nom: NOM, prenom: PRENOM, tel: TEL });
    const clientId = cree.data && cree.data.lgCLIENTID;
    ok('Précondition : client standard d\'essai créé', !!clientId, JSON.stringify(cree).slice(0, 160));
    const stock0 = P.map((x) => A.stock(x));
    const caisse0 = q('SELECT COUNT(*) FROM mvttransaction');

    /* 1. vente B sans client, mise en attente */
    await ajouter(p, P[1], 2);
    const idB = await L.venteCourante(p);
    L.noterVente(idB);
    const e0 = await ecranClient(p);
    ok('1. Vente B (comptant, sans client) : bouton « ASSOCIER UN CLIENT » affiché', e0.bouton && e0.texteBouton === 'ASSOCIER UN CLIENT', JSON.stringify(e0));
    await mettreEnAttente(p, idB);
    ok('1. Vente B mise en attente', etatSaisie(idB).startsWith('EN_ATTENTE'), etatSaisie(idB));

    /* 2. vente A, client associe par le bouton */
    await L.nouvelleVente(p);
    await ajouter(p, P[0], 1);
    const idA = await L.venteCourante(p);
    L.noterVente(idA);
    const r = await associerClient(p, NOM);
    const e1 = await ecranClient(p);
    ok('2. Vente A : client associé (serveur, base, écran)', r.success === true && clientEnBase(idA) === clientId && e1.nom === NOM && e1.prenom === PRENOM && e1.tel === TEL,
      JSON.stringify({ r, base: clientEnBase(idA), e1 }));

    /* 3. rappel de B depuis A : B est sans client, le bouton doit y etre */
    await rappeler(p, refDe(idB), idB);
    const e2 = await ecranClient(p);
    ok('3. B rappelée : aucun client à l\'écran (nom, prénom, téléphone vides ou masqués)', !e2.infosVisibles && !e2.nom && !e2.prenom && !e2.tel, JSON.stringify(e2));
    ok('3. B rappelée : bouton « ASSOCIER UN CLIENT » affiché', e2.bouton && e2.texteBouton === 'ASSOCIER UN CLIENT', JSON.stringify(e2));
    ok('3. B en base : toujours sans client ; A garde le sien', clientEnBase(idB) === 'NULL' && clientEnBase(idA) === clientId, clientEnBase(idB) + ' / ' + clientEnBase(idA));
    for (const [w, h] of [[1280, 600], [1366, 768]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const c = await cliquable(p, BOUTON);
      ok(`6. [${w}x${h}] B rappelée : bouton visible, dans l'écran, non recouvert`, c.present && c.dedans && c.recoit, JSON.stringify(c));
    }
    await p.setViewportSize({ width: 1500, height: 900 });

    /* 4. rappel de A depuis B : A porte son client */
    await rappeler(p, refDe(idA), idA);
    const e3 = await ecranClient(p);
    ok('4. A rappelée : son client affiché (nom, prénom, téléphone = base)', e3.infosVisibles && e3.nom === NOM && e3.prenom === PRENOM && e3.tel === TEL, JSON.stringify(e3));
    /* associe par le bouton dans cette session : « CHANGER LE CLIENT » reste propose (retour du 04/12) ; jamais « ASSOCIER » */
    ok('4. A rappelée : jamais « ASSOCIER UN CLIENT » (client déjà porté par la vente)', !e3.bouton || e3.texteBouton === 'CHANGER LE CLIENT', JSON.stringify(e3));

    /* 5. A remise en attente puis rappelee depuis une vente neuve vide, trois fois */
    for (let i = 1; i <= 3; i++) {
      await mettreEnAttente(p, idA);
      await L.nouvelleVente(p);
      await rappeler(p, refDe(idA), idA);
      const e = await ecranClient(p);
      ok(`5. Rappel ${i} de A depuis une vente vide : client affiché`, e.infosVisibles && e.nom === NOM && e.prenom === PRENOM && e.tel === TEL && (!e.bouton || e.texteBouton === 'CHANGER LE CLIENT'), JSON.stringify(e));
    }

    /* 7. preventes avec client (ecran Pre-vente, « ASSOCIER UN CLIENT », « Fermer la prévente »), rappelees a la caisse
     *    par leur numero : depuis une vente vide, depuis une vente qui a des produits, apres une vente sans client */
    const preventes = [];
    for (let i = 0; i < 3; i++) {
      await L.ouvrirEcran(p, 'preenregistrementmanager');
      const sortie = p.locator('#psv-choix-attente');
      if (await sortie.waitFor({ state: 'visible', timeout: 3000 }).then(() => true).catch(() => false)) { await sortie.click(); }
      await L.visible(p, 'preenregistrementmanager #addBtn');
      await vues.cliquer(p, 'preenregistrementmanager #addBtn');
      await L.visible(p, L.CHAMP_PRODUIT);
      await p.waitForTimeout(1500);
      await ajouter(p, P[i % 2], i + 1);
      const id = await L.venteCourante(p);
      L.noterVente(id);
      const rp = await associerClient(p, NOM);
      const termine = p.waitForResponse((r) => /\/vente\/terminerprevente\//.test(r.url()), { timeout: 30000 });
      await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnClosePrevente');
      await termine;
      await p.waitForTimeout(1200);
      for (let k = 0; k < 3 && await vues.texteMessage(p); k++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(400); }
      preventes.push(id);
      ok(`7. Prévente ${i + 1} : client associé et enregistré, prévente fermée`, rp.success === true && clientEnBase(id) === clientId, JSON.stringify({ rp, base: clientEnBase(id) }));
    }
    const depart = ['une vente vide', 'une vente qui a des produits', 'une vente rappelée sans client'];
    for (let i = 0; i < preventes.length; i++) {
      await L.nouvelleVente(p);
      if (i === 1) { await ajouter(p, P[0], 1); L.noterVente(await L.venteCourante(p)); }
      if (i === 2) { await rappeler(p, refDe(idB), idB); }
      await rappeler(p, refDe(preventes[i]), preventes[i]);
      const e = await ecranClient(p);
      ok(`7. Prévente ${i + 1} rappelée à la caisse depuis ${depart[i]} : client affiché (= base)`, e.infosVisibles && e.nom === NOM && e.prenom === PRENOM && e.tel === TEL, JSON.stringify(e));
      if (i < preventes.length - 1) { await mettreEnAttente(p, preventes[i]); }
    }

    /* bilan : rien de cloture, ni stock ni caisse */
    ok('Bilan : aucune vente close, stock des produits inchangé, aucun mouvement de caisse',
      q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('${idA}', '${idB}') AND str_STATUT = 'is_Closed'`) === '0'
      && P.every((x, i) => A.stock(x) === stock0[i]) && q('SELECT COUNT(*) FROM mvttransaction') === caisse0,
      JSON.stringify({ stock: P.map((x) => A.stock(x)), stock0, caisse: q('SELECT COUNT(*) FROM mvttransaction'), caisse0 }));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await Promise.race([sess.b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]); }
    A.nettoyer();
    process.exitCode = A.bilan() ? 1 : 0;
  }
})();
