/* RETOUR DU 13/12 : A LA VENTE, UN PRODUIT CHERCHE PUIS EFFACE REVIENT DANS LE CHAMP « PRODUIT ».
 *
 * Par l'ecran (compte de test, vente au comptant), comme a la caisse :
 *  A. article choisi dans la liste (CIP tape, clic sur la ligne), retour dans « Produit », texte efface (Ctrl+A, Retour
 *     arriere), clic ailleurs (grille), puis clic dans « Produit ». Attendu : le champ reste vide a chaque etape, aucun
 *     article choisi, la liste ne repropose pas l'article ;
 *  B. meme debut, mais d'autres lettres tapees par-dessus puis effacees avant le clic ailleurs. Attendu : champ vide ;
 *  D. article choisi, lettres tapees par-dessus sans passer par le vide, clic ailleurs puis retour. Attendu : l article
 *     ne revient pas ;
 *  E. temoin : autre CIP tape par-dessus et choisi dans la liste : le nouvel article est choisi ;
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
  const P2 = C.produitSimple(42); P2.cip = C.cip(P2);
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

    /* D. lettres tapees par-dessus l'article, sans passer par le vide (retour du 14/12 : l'article revenait aussi) */
    await choisirDansLaListe(p, P.cip);
    const d0 = await etat(p);
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('zq', { delay: 30 });
    await p.waitForTimeout(400);
    const d1 = await etat(p);
    ok('D. Lettres tapées par-dessus : elles sont dans le champ, l\'article n\'est plus choisi', d1.texte === 'zq' && d1.valeur !== P.id, JSON.stringify(d1));
    await cliquerAilleurs(p);
    const d2 = await etat(p);
    ok('D. Clic ailleurs : l\'article ne revient pas, aucun article choisi', d2.valeur !== P.id && d2.texte.indexOf(d0.texte) < 0, JSON.stringify(d2));
    await revenir(p);
    const d3 = await etat(p);
    ok('D. Clic dans « Produit » : l\'article ne revient pas', d3.valeur !== P.id && d3.texte.indexOf(d0.texte) < 0 && sansArticle(d3, P.cip), JSON.stringify(d3));

    /* E. temoin : article choisi, un autre CIP tape par-dessus et choisi dans la liste : c'est le nouvel article */
    await choisirDansLaListe(p, P.cip);
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(P2.cip, { delay: 30 });
    const ligne2 = p.locator('.vente-recherche-produit .x-boundlist-item', { hasText: P2.cip }).first();
    await ligne2.waitFor({ state: 'visible', timeout: 15000 });
    await ligne2.click();
    await p.waitForTimeout(800);
    const e1 = await etat(p);
    ok('E. Témoin : autre CIP tapé par-dessus puis choisi dans la liste : le nouvel article est choisi', e1.valeur === P2.id && e1.texte.length > 0 && e1.texte !== d0.texte, JSON.stringify(e1));
    await effacer(p);
    await cliquerAilleurs(p);

    /* F. retour du 14/12 : retour dans « Produit » alors qu'un texte y est affiche : il est selectionne en entier et la
     *    frappe suivante le remplace (sans Ctrl+A) */
    await choisirDansLaListe(p, P.cip); // le curseur passe dans la quantite
    await revenir(p);
    const f1 = await p.evaluate((sel) => { const i = Ext.ComponentQuery.query(sel)[0].inputEl.dom;
      return { texte: i.value, debut: i.selectionStart, fin: i.selectionEnd, actif: document.activeElement === i }; }, C.CHAMP_PRODUIT);
    ok('F. Retour dans « Produit » avec un article affiché : tout le texte est sélectionné', f1.actif && f1.texte.length > 0 && f1.debut === 0 && f1.fin === f1.texte.length, JSON.stringify(f1));
    await p.keyboard.type(P2.cip, { delay: 30 });
    const ligneF = p.locator('.vente-recherche-produit .x-boundlist-item', { hasText: P2.cip }).first();
    const listeF = await ligneF.waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false);
    const f2 = await etat(p);
    ok('F. Frappe directe : le texte affiché est remplacé par la saisie, la liste propose le nouvel article', f2.texte === P2.cip && listeF, JSON.stringify(f2));
    await effacer(p);
    await cliquerAilleurs(p);
    /* F2. texte tape sans choix (ex. reste d'une recherche), clic ailleurs puis retour : s'il reste du texte, il est selectionne */
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.keyboard.type('dol', { delay: 30 });
    await p.waitForTimeout(600);
    await cliquerAilleurs(p);
    await revenir(p);
    const f3 = await p.evaluate((sel) => { const i = Ext.ComponentQuery.query(sel)[0].inputEl.dom;
      return { texte: i.value, debut: i.selectionStart, fin: i.selectionEnd }; }, C.CHAMP_PRODUIT);
    ok('F. Texte resté dans le champ au retour : vide, ou sélectionné en entier', f3.texte === '' || (f3.debut === 0 && f3.fin === f3.texte.length), JSON.stringify(f3));
    await effacer(p);
    await cliquerAilleurs(p);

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
