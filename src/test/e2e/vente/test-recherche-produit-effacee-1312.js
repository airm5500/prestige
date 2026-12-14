/* RETOUR DU 13/12 : A LA VENTE, UN PRODUIT CHERCHE PUIS EFFACE REVIENT DANS LE CHAMP « PRODUIT ».
 *
 * Par l'ecran (compte de test, vente au comptant), comme a la caisse :
 *  A. article choisi dans la liste (CIP tape, clic sur la ligne), retour dans « Produit », texte efface (Ctrl+A, Retour
 *     arriere), clic ailleurs (grille), puis clic dans « Produit ». Attendu : le champ reste vide a chaque etape, aucun
 *     article choisi, la liste ne repropose pas l'article ;
 *  B. meme debut, mais d'autres lettres tapees par-dessus puis effacees avant le clic ailleurs. Attendu : champ vide ;
 *  C. temoin (parcours qui marche) : article choisi puis ajoute (Entree dans la quantite) : la ligne est dans la grille,
 *     le champ est vide, et il le reste apres un clic ailleurs puis un clic dedans ;
 *  bilan : aucun mouvement de caisse ni de stock pour la vente ouverte.
 * Tout est retire a la fin (audits/commun.js). Lancement seul : node src/test/e2e/vente/test-recherche-produit-effacee-1312.js
 */
const C = require('../ligne-comptant/commun');
const vues = require('../outils/vues');
const { ok, A } = C;

const etat = (p) => p.evaluate((sel) => {
  const c = Ext.ComponentQuery.query(sel)[0];
  const pk = c.picker;
  const liste = pk && pk.isVisible() ? pk.getNodes().map((n) => n.textContent.trim().slice(0, 60)) : [];
  return { texte: c.getRawValue(), valeur: c.getValue() || null, liste };
}, C.CHAMP_PRODUIT);

async function choisirDansLaListe(p, cipProduit) {
  await vues.cliquer(p, C.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.press('Backspace');
  const rep = p.waitForResponse((r) => /produit|famille|article/i.test(r.url()) && r.request().method() === 'GET', { timeout: 30000 }).catch(() => null);
  await p.keyboard.type(cipProduit, { delay: 30 });
  await rep;
  const ligne = p.locator('.vente-recherche-produit .x-boundlist-item', { hasText: cipProduit }).first();
  await ligne.waitFor({ state: 'visible', timeout: 15000 });
  await ligne.click();
  await p.waitForTimeout(800);
}
async function effacer(p, autresLettres) {
  await vues.cliquer(p, C.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  if (autresLettres) {
    await p.keyboard.type(autresLettres, { delay: 30 });
    await p.waitForTimeout(400);
    for (let i = 0; i < autresLettres.length; i++) { await p.keyboard.press('Backspace'); }
  } else {
    await p.keyboard.press('Backspace');
  }
  await p.waitForTimeout(400);
}
/* clic ailleurs : corps de la grille de la vente (zone neutre, aucune action) */
async function cliquerAilleurs(p) {
  const id = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getView().el.dom.id, C.GRILLE);
  const box = await p.locator('#' + id).boundingBox();
  await p.mouse.click(box.x + box.width / 2, box.y + box.height - 15);
  await p.waitForTimeout(800);
}
async function revenir(p) {
  await vues.cliquer(p, C.CHAMP_PRODUIT);
  await p.waitForTimeout(1200);
}
const vide = (e) => e.texte === '' && !e.valeur;
const sansArticle = (e, cipProduit) => !e.liste.some((l) => l.indexOf(cipProduit) >= 0);

(async () => {
  const P = C.produitSimple(41); P.cip = C.cip(P);
  A.ouvrirCaisse();
  const s = await C.connecterEtOuvrirVente();
  const { p } = s;
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  try {
    /* A. choisi, efface, clic ailleurs, retour */
    await choisirDansLaListe(p, P.cip);
    const a0 = await etat(p);
    ok('A. Article choisi dans la liste : il est dans le champ', !!a0.valeur && a0.texte.length > 0, JSON.stringify(a0));
    await effacer(p);
    const a1 = await etat(p);
    ok('A. Texte effacé : champ vide', a1.texte === '', JSON.stringify(a1));
    await cliquerAilleurs(p);
    const a2 = await etat(p);
    ok('A. Clic ailleurs : le champ reste vide, aucun article choisi', vide(a2), JSON.stringify(a2));
    await revenir(p);
    const a3 = await etat(p);
    ok('A. Clic dans « Produit » : le champ reste vide et la liste ne repropose pas l\'article', vide(a3) && sansArticle(a3, P.cip), JSON.stringify(a3));

    /* B. d'autres lettres par-dessus, effacees */
    await choisirDansLaListe(p, P.cip);
    await effacer(p, 'zq');
    await cliquerAilleurs(p);
    const b1 = await etat(p);
    ok('B. Autres lettres tapées puis effacées, clic ailleurs : champ vide', vide(b1), JSON.stringify(b1));
    await revenir(p);
    const b2 = await etat(p);
    ok('B. Clic dans « Produit » : champ vide, l\'article n\'est pas reproposé', vide(b2) && sansArticle(b2, P.cip), JSON.stringify(b2));

    /* C. temoin : ajout normal */
    await effacer(p);
    await cliquerAilleurs(p);
    await choisirDansLaListe(p, P.cip);
    const rep = p.waitForResponse((r) => /\/vente\/add\/(assurance|item|vno)/.test(r.url()), { timeout: 60000 });
    await p.keyboard.press('Enter'); // le curseur est dans la quantite apres le choix
    await rep;
    await p.waitForTimeout(1500);
    const v = await C.venteCourante(p); C.noterVente(v);
    const lignes = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => String(r.get('intCIP'))), C.GRILLE);
    const c1 = await etat(p);
    ok('C. Témoin : article ajouté (ligne dans la grille), champ vidé', lignes.includes(P.cip) && vide(c1), JSON.stringify({ lignes, c1 }));
    await cliquerAilleurs(p);
    await revenir(p);
    const c2 = await etat(p);
    ok('C. Témoin : clic ailleurs puis dans « Produit » : champ toujours vide', vide(c2), JSON.stringify(c2));

    ok('Bilan : aucun mouvement de caisse ni de stock pour la vente ouverte', C.mouvements(v) === 'aucun' && C.mouvementsStock(v) === 'aucun', C.mouvements(v) + '/' + C.mouvementsStock(v));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', s.erreurs.length === 0 && dialogues.length === 0, s.erreurs.concat(dialogues).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + s.erreurs.join(' | '));
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    await s.b.close();
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
