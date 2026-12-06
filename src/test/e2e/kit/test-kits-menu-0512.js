/* VENTE PAR KIT (05/12/2026), lot 2 : MENU « KITS » (GESTION DU STOCK), joue a la souris et au clavier.
 *
 *  - ouverture par le volet du menu ; « Nouveau kit » ; code et nom tapes ; deux produits cherches par leur CIP dans
 *    « Ajouter », quantites differentes (2 et 3) ; « Enregistrer » ;
 *  - RAPPROCHEMENT : fiche (prix du kit, disponibles) = liste = base (kit, kit_composant) = calcul (somme des prix x
 *    quantites, min(stock / quantite)) ;
 *  - refus serveur affiches : code deja pris, code d'un produit (CIP), un seul produit en une boite ;
 *  - kit jamais vendu : modifie sur place (meme id, version 1) ; « Supprimer » confirme dans le bouton ;
 *  - kit deja utilise (trace kit_vente posee en base pour le test) : « Enregistrer » demande « Nouvelle version ? »
 *    dans le bouton ; version 2 creee, version 1 archivee, lisible dans « Versions », en lecture seule ; et
 *    « Supprimer » (retour du 06/12 : propose, droit P_KIT_MODIFIER) ; « Désactiver » confirme dans le bouton ;
 *  - « Achetés ensemble » : periode Du / Au, recherche, « Créer le kit » sur une paire : fiche remplie des deux
 *    produits, enregistree avec l'origine PAIRE ;
 *  - ERGONOMIE a 1280 x 600, 1366 x 768 et 1920 x 1080 : boutons du bas de la fiche, « Nouveau kit » et
 *    « Rechercher » visibles et non recouverts ; molette jusqu'a la derniere ligne de la liste.
 * Jeu d'essai retire : kits ZZK..., stocks remis (A.nettoyer).
 *   BASE=http://localhost:17090/prestige node src/test/e2e/kit/test-kits-menu-0512.js
 */
const K = require('./commun-kit');
const { L, A, q, exec, ok, vues } = K;

const ECRAN = 'kitsmanager';
const fiche = (s) => ECRAN + ' #kitFiche ' + s;

async function taper(p, requete, texte) {
  await vues.cliquer(p, requete);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(texte), { delay: 25 });
}
async function ajouterProduit(p, produit, qte) {
  const cip = L.cip(produit);
  await taper(p, fiche('#kitProduit'), cip);
  const item = p.locator('.x-boundlist-item:visible').filter({ hasText: cip }).first();
  await item.waitFor({ timeout: 20000 });
  await item.click();
  await taper(p, fiche('#kitQuantite'), qte);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
}
/* clic sur « Enregistrer » ; attend la reponse du serveur et la renvoie */
async function enregistrer(p, deuxClics) {
  if (deuxClics) {
    await vues.cliquer(p, fiche('#kitEnregistrer'));
    await p.waitForTimeout(700);
  }
  const rep = p.waitForResponse((r) => /\/api\/v1\/kits(\/\d+)?$/.test(r.url().split('?')[0]) && ['POST', 'PUT'].includes(r.request().method()), { timeout: 30000 });
  await vues.cliquer(p, fiche('#kitEnregistrer'));
  const o = await (await rep).json().catch(() => ({}));
  await p.waitForTimeout(1200);
  return o;
}
const texteBouton = (p, s) => p.evaluate((r) => { const b = Ext.ComponentQuery.query(r)[0]; return b ? b.getText() : null; }, s);
const visibleBouton = (p, s) => p.evaluate((r) => { const b = Ext.ComponentQuery.query(r)[0]; return !!b && b.isVisible(true); }, s);
const ficheEcran = (p) => p.evaluate(() => {
  const f = Ext.ComponentQuery.query('kitsmanager')[0];
  return { code: f.down('#kitCode').getValue(), libelle: f.down('#kitLibelle').getValue(), prix: f.down('#kitPrix').getValue(),
    etat: f.down('#kitEtat').el.dom.textContent, composants: f.composants.getRange().map((r) => r.get('produitId') + 'x' + r.get('quantite')).sort().join(';'),
    versions: f.versions.getRange().map((r) => r.get('version') + ':' + r.get('statut')).join(';'), kit: f.kit };
});
const ligneListe = (p, code) => p.evaluate((c) => { const r = Ext.ComponentQuery.query('kitsmanager')[0].kits.findRecord('code', c, 0, false, true, true);
  return r ? r.getData() : null; }, code);
const kitBase = (code) => q(`SELECT CONCAT_WS('|', id, version, statut, IFNULL(code_actif, 'NULL'), libelle, origine) FROM kit WHERE code = '${code}' ORDER BY version DESC LIMIT 1`);
const composantsBase = (id) => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', quantite) ORDER BY lg_FAMILLE_ID SEPARATOR ';') FROM kit_composant WHERE kit_id = ${id}`);

(async () => {
  let sess = null;
  try {
    K.nettoyerKits();
    K.accorderDroits();
    /* deux produits : stocks 50 et 40, quantites 2 et 3 : disponibles = min(25, 13) = 13 */
    const P = [L.produitSimple(51), L.produitSimple(52)];
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 40, int_NUMBER = 40 WHERE lg_FAMILLE_ID = '${P[1].id}' AND lg_EMPLACEMENT_ID = '1'`);
    const prixAttendu = 2 * P[0].pu + 3 * P[1].pu;
    const suffixe = Date.now().toString().slice(-5);
    const CODE = K.PREFIXE + '-' + suffixe, CODE2 = K.PREFIXE + '-P' + suffixe;

    sess = await A.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await L.ouvrirEcran(p, ECRAN);
    await L.visible(p, ECRAN + ' #kitNouveau');
    ok('Menu « Kits » ouvert par le volet, « Nouveau kit » affiché (droit de gérer)', await visibleBouton(p, ECRAN + ' #kitNouveau'));

    /* ---------------- creation a la main ---------------- */
    await vues.cliquer(p, ECRAN + ' #kitNouveau');
    await taper(p, fiche('#kitCode'), CODE.toLowerCase());
    await taper(p, fiche('#kitLibelle'), 'Kit essai ' + suffixe);
    await ajouterProduit(p, P[0], 2);
    await ajouterProduit(p, P[1], 3);
    const avant = await ficheEcran(p);
    ok('Fiche : deux produits, quantités 2 et 3, prix du kit = somme des prix × quantités', avant.composants === [P[0].id + 'x2', P[1].id + 'x3'].sort().join(';')
      && L.chiffres(avant.prix) === prixAttendu, JSON.stringify(avant) + ' attendu ' + prixAttendu);
    const r1 = await enregistrer(p);
    ok('« Enregistrer » : kit créé', r1.success === true, JSON.stringify(r1));
    const b1 = kitBase(CODE).split('|');
    ok('Base : kit v1 actif, code en majuscules réservé, origine MAIN', b1[1] === '1' && b1[2] === 'ACTIF' && b1[3] === CODE && b1[5] === 'MAIN', b1.join('|'));
    ok('Base : composants = fiche (produit × quantité)', composantsBase(b1[0]) === [P[0].id + 'x2', P[1].id + 'x3'].sort().join(';'), composantsBase(b1[0]));
    await p.waitForTimeout(800);
    const l1 = await ligneListe(p, CODE);
    ok('Liste = base = calcul : prix du kit, 13 disponibles (min(50/2, 40/3)), 0 vendu, 2 produits', l1 && l1.prixKit === prixAttendu && l1.disponible === 13 && l1.vendus === 0 && l1.nbComposants === 2, JSON.stringify(l1));
    const f1 = await ficheEcran(p);
    ok('Fiche rouverte : version 1, « Disponibles : 13 »', /version 1/.test(f1.etat) && /Disponibles : 13/.test(f1.etat), f1.etat);

    /* ---------------- refus ---------------- */
    await vues.cliquer(p, ECRAN + ' #kitNouveau');
    await taper(p, fiche('#kitCode'), CODE);
    await taper(p, fiche('#kitLibelle'), 'Doublon');
    await ajouterProduit(p, P[0], 2);
    const r2 = await enregistrer(p);
    ok('Refus : code déjà pris par un autre kit', r2.success === false && /déjà celui d'un autre kit/.test(r2.msg), JSON.stringify(r2));
    await taper(p, fiche('#kitCode'), L.cip(P[0]));
    const r3 = await enregistrer(p);
    ok('Refus : code d\'un produit (CIP), il serait masqué à la vente', r3.success === false && /celui d'un produit/.test(r3.msg), JSON.stringify(r3));
    await taper(p, fiche('#kitCode'), K.PREFIXE + '-UN' + suffixe);
    await p.evaluate(() => { const f = Ext.ComponentQuery.query('kitsmanager')[0]; f.composants.getAt(0).set('quantite', 1); });
    const r4 = await enregistrer(p);
    ok('Refus : un seul produit en une boîte n\'est pas un kit', r4.success === false && /au moins deux boîtes/.test(r4.msg), JSON.stringify(r4));
    ok('Refus : rien n\'est écrit en base', q(`SELECT COUNT(*) FROM kit WHERE code LIKE '${K.PREFIXE}%'`) === '1');

    /* ---------------- modification d'un kit jamais vendu : sur place ---------------- */
    await p.evaluate((c) => { const f = Ext.ComponentQuery.query('kitsmanager')[0]; f.ouvrirKit(f.kits.findRecord('code', c).get('id')); }, CODE);
    await p.waitForTimeout(1200);
    /* la quantite se modifie dans la cellule (clic, saisie, Entree) */
    const cellule = p.locator('.x-grid-row', { hasText: L.cip(P[1]) }).filter({ visible: true }).locator('td').nth(2);
    await cellule.click();
    await p.keyboard.press('Control+A');
    await p.keyboard.type('4', { delay: 30 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(400);
    const r5 = await enregistrer(p);
    const b5 = kitBase(CODE).split('|');
    ok('Kit jamais vendu : modifié sur place (même id, version 1, quantité 4)', r5.success === true && b5[0] === b1[0] && b5[1] === '1'
      && composantsBase(b1[0]) === [P[0].id + 'x2', P[1].id + 'x4'].sort().join(';'), JSON.stringify(r5) + ' ' + b5.join('|') + ' ' + composantsBase(b1[0]));
    ok('Kit jamais vendu : « Supprimer » proposé', await visibleBouton(p, fiche('#kitSupprimer')));

    /* ---------------- kit deja utilise : nouvelle version ---------------- */
    const venteFictive = 'ZZK-VENTE-' + suffixe;
    exec(`INSERT INTO kit_vente (id, lg_PREENREGISTREMENT_ID, kit_id, nombre, montant, statut, ajoute_le, vendu_le) VALUES ('${venteFictive}', '${venteFictive}', ${b1[0]}, 1, 0, 'VENDU', NOW(), NOW())`);
    await p.evaluate((id) => Ext.ComponentQuery.query('kitsmanager')[0].ouvrirKit(id), Number(b1[0]));
    await p.waitForTimeout(1200);
    /* retour du 06/12 (point 3) : un kit deja vendu se supprime aussi (droit P_KIT_MODIFIER, etat « Supprimé ») */
    ok('Kit déjà vendu : « Supprimer » proposé (droit de modifier), état annonçant une nouvelle version', await visibleBouton(p, fiche('#kitSupprimer')) && /nouvelle version/.test((await ficheEcran(p)).etat), (await ficheEcran(p)).etat);
    await taper(p, fiche('#kitLibelle'), 'Kit essai ' + suffixe + ' v2');
    await vues.cliquer(p, fiche('#kitEnregistrer'));
    await p.waitForTimeout(600);
    ok('Premier clic : le bouton demande « Nouvelle version ? », rien n\'est écrit', /Nouvelle version/.test(await texteBouton(p, fiche('#kitEnregistrer'))) && kitBase(CODE).split('|')[1] === '1', await texteBouton(p, fiche('#kitEnregistrer')));
    const r6 = await enregistrer(p, false);
    const b6 = kitBase(CODE).split('|');
    const v1 = q(`SELECT CONCAT_WS('|', statut, IFNULL(code_actif, 'NULL'), libelle) FROM kit WHERE id = ${b1[0]}`).split('|');
    ok('Second clic : version 2 créée (même code, actif), version 1 archivée (code libéré), composants recopiés', r6.success === true && b6[1] === '2' && b6[2] === 'ACTIF'
      && b6[3] === CODE && v1[0] === 'ARCHIVE' && v1[1] === 'NULL' && composantsBase(b6[0]) === composantsBase(b1[0]), JSON.stringify(r6) + ' ' + b6.join('|') + ' / ' + v1.join('|'));
    ok('La vente déjà faite garde la version 1', q(`SELECT kit_id FROM kit_vente WHERE id = '${venteFictive}'`) === b1[0]);
    const f6 = await ficheEcran(p);
    ok('Fiche : version 2 ouverte, « Versions » liste v2 active et v1 archivée', /version 2/.test(f6.etat) && f6.versions === '2:ACTIF;1:ARCHIVE', JSON.stringify(f6.versions) + ' ' + f6.etat);
    /* retour du 06/12 (point 1) : « Versions » est un onglet de la fiche */
    await p.locator('.x-tab:visible').filter({ hasText: /^\s*Versions/ }).first().click();
    await p.waitForTimeout(500);
    await p.locator('.x-grid-row', { hasText: 'Archivé' }).filter({ visible: true }).first().click();
    await p.waitForTimeout(1200);
    const f7 = await ficheEcran(p);
    const lectureSeule = await p.evaluate(() => { const f = Ext.ComponentQuery.query('kitsmanager')[0]; return f.down('#kitCode').readOnly && !f.down('#kitEnregistrer').isVisible(true); });
    ok('Version 1 lisible depuis « Versions » : ancien nom, lecture seule', f7.libelle === 'Kit essai ' + suffixe && f7.kit.statut === 'ARCHIVE' && lectureSeule, JSON.stringify({ l: f7.libelle, s: f7.kit && f7.kit.statut, lectureSeule }));
    await p.evaluate((id) => Ext.ComponentQuery.query('kitsmanager')[0].ouvrirKit(id), Number(b6[0]));
    await p.waitForTimeout(1200);
    await vues.cliquer(p, fiche('#kitActiver'));
    await p.waitForTimeout(500);
    const t1 = await texteBouton(p, fiche('#kitActiver'));
    const rep = p.waitForResponse((r) => /\/activer/.test(r.url()), { timeout: 30000 });
    await vues.cliquer(p, fiche('#kitActiver'));
    await rep;
    await p.waitForTimeout(1200);
    ok('« Désactiver » : confirmation dans le bouton, puis kit désactivé (code toujours réservé)', /Désactiver \?/.test(t1) && kitBase(CODE).split('|')[2] === 'INACTIF'
      && kitBase(CODE).split('|')[3] === CODE, t1 + ' ' + kitBase(CODE));
    await vues.cliquer(p, fiche('#kitActiver'));
    await p.waitForTimeout(1500);
    ok('« Activer » : kit réactivé en un clic', kitBase(CODE).split('|')[2] === 'ACTIF', kitBase(CODE));

    /* ---------------- suppression d'un kit jamais vendu ---------------- */
    await vues.cliquer(p, ECRAN + ' #kitNouveau');
    await taper(p, fiche('#kitCode'), CODE2 + 'S');
    await taper(p, fiche('#kitLibelle'), 'A supprimer');
    await ajouterProduit(p, P[0], 1);
    await ajouterProduit(p, P[1], 1);
    const r8 = await enregistrer(p);
    ok('Kit à supprimer créé', r8.success === true, JSON.stringify(r8));
    await vues.cliquer(p, fiche('#kitSupprimer'));
    await p.waitForTimeout(500);
    const t8 = await texteBouton(p, fiche('#kitSupprimer'));
    const rep8 = p.waitForResponse((r) => r.request().method() === 'DELETE', { timeout: 30000 });
    await vues.cliquer(p, fiche('#kitSupprimer'));
    await rep8;
    await p.waitForTimeout(1000);
    ok('« Supprimer » confirmé dans le bouton : kit et composants retirés', /Supprimer \?/.test(t8) && q(`SELECT COUNT(*) FROM kit WHERE code = '${CODE2}S'`) === '0', t8);

    /* ---------------- depuis « Achetés ensemble » ---------------- */
    await p.locator('.x-tab', { hasText: 'Achetés ensemble' }).filter({ visible: true }).first().click();
    await p.waitForTimeout(600);
    /* periode tapee au clavier dans le champ unique (3 mois avant la derniere vente de la base), Entree lance la recherche */
    const fin = q("SELECT DATE_FORMAT(MAX(dt_UPDATED), '%d/%m/%Y') FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND dt_UPDATED <= NOW()");
    const debut = q("SELECT DATE_FORMAT(MAX(dt_UPDATED) - INTERVAL 3 MONTH, '%d/%m/%Y') FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND dt_UPDATED <= NOW()");
    await taper(p, ECRAN + ' #kitPairesAuPeriode', debut + ' → ' + fin);
    const repP = p.waitForResponse((r) => /analyse-article\/paires/.test(r.url()), { timeout: 120000 });
    await p.keyboard.press('Enter');
    const paires = await (await repP).json().catch(() => ({}));
    await p.waitForTimeout(800);
    const nPaires = (paires.data || []).length;
    console.log('NOTE  paires trouvées sur la période : ' + nPaires);
    if (nPaires > 0) {
      const p0 = paires.data[0];
      const vuePaires = await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager #kitPaires')[0].getView().getId());
      await p.locator('#' + vuePaires + ' .x-grid-row').first().locator('img.x-action-col-icon').click();
      await p.waitForTimeout(2500);
      const f9 = await ficheEcran(p);
      ok('« Créer le kit » sur une paire : fiche remplie des deux produits (1 + 1), onglet « Kits »', f9.composants === [p0.produit1Id + 'x1', p0.produit2Id + 'x1'].sort().join(';')
        && f9.libelle.indexOf(p0.libelle1) === 0, JSON.stringify(f9));
      await taper(p, fiche('#kitCode'), CODE2);
      const r9 = await enregistrer(p);
      ok('Kit depuis une paire enregistré, origine PAIRE', r9.success === true && kitBase(CODE2).split('|')[5] === 'PAIRE', JSON.stringify(r9) + ' ' + kitBase(CODE2));
    } else {
      ok('Précondition : au moins une paire « Achetés ensemble » sur le mois', false, JSON.stringify(paires).slice(0, 200));
    }

    /* ---------------- ergonomie ---------------- */
    await p.locator('.x-tab', { hasText: /^\s*Kits\s*$/ }).filter({ visible: true }).first().click();
    await p.waitForTimeout(600);
    await p.evaluate((id) => Ext.ComponentQuery.query('kitsmanager')[0].ouvrirKit(id), Number(b6[0]));
    await p.waitForTimeout(1200);
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      for (const [nom, s] of [['Enregistrer', fiche('#kitEnregistrer')], ['Désactiver', fiche('#kitActiver')], ['Fermer la fiche', fiche('#kitFermer')],
        ['Nouveau kit', ECRAN + ' #kitNouveau'], ['Rechercher', ECRAN + ' #kitChercher'], ['Ajouter (produit)', fiche('#kitAjouter')]]) {
        const c = await K.cliquable(p, s);
        ok(`[${w}x${h}] « ${nom} » visible, dans l'écran, non recouvert`, c.present && c.dedans && c.recoit, JSON.stringify(c));
      }
      const g = await p.evaluate(() => { const v = Ext.ComponentQuery.query('kitsmanager #kitComposants')[0].getView().el.dom.getBoundingClientRect(); return v.height; });
      ok(`[${w}x${h}] grille des produits du kit d'au moins 2 lignes de haut`, g >= 40, g);
      /* molette jusqu'a la derniere ligne de la liste des kits */
      const grille = await p.evaluate(() => { const v = Ext.ComponentQuery.query('kitsmanager #kitGrille')[0].getView(); const b = v.el.dom.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + Math.min(40, b.height / 2), n: v.getStore().getCount() }; });
      await p.mouse.move(grille.x, grille.y);
      for (let i = 0; i < 15; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(60); }
      const derniere = await p.evaluate(() => { const v = Ext.ComponentQuery.query('kitsmanager #kitGrille')[0].getView(); const n = v.getNodes(); if (!n.length) { return { vide: true }; }
        const d = n[n.length - 1].getBoundingClientRect(), b = v.el.dom.getBoundingClientRect(); return { visible: d.bottom <= b.bottom + 1 && d.top >= b.top - 1 }; });
      ok(`[${w}x${h}] molette : la dernière ligne de la liste des kits est atteinte`, derniere.vide || derniere.visible, JSON.stringify(derniere) + ' lignes ' + grille.n);
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { K.nettoyerKits(); } catch (e) { console.log('nettoyage des kits : ' + e.message); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
