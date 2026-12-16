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
 *  F. retour dans le champ : le texte present est selectionne, la frappe suivante le remplace ;
 *  G, H, I (contre-verification Codex) : selection a la souris respectee, douchette pendant le clic sans chiffre perdu,
 *     libelle exact remis apres une recherche sans resultat : l'article reste choisi ;
 *  G3, J, K, L (quatrieme passe Codex) : double clic au premier focus = le mot seul ; Maj enfoncee pendant le clic, la
 *     majuscule remplace le libelle ; sortie pendant une recherche lente = champ, stock et rayon vides ; echec tardif
 *     de la peremption de l'ancien article sans effet sur celle du nouveau (reponses reseau simulees) ;
 *  M, N, O (cinquieme passe Codex) : A, B puis A, l'echec de la premiere demande de A n'efface rien ; peremption
 *     arrivee apres l'ajout, elle ne reapparait pas ; glisser puis frappe avant le relachement, seule la partie
 *     selectionnee est remplacee ;
 *  P (sixieme passe Codex) : B tape par-dessus A, la peremption de A disparait pendant le chargement de B ;
 *  Q (septieme passe Codex) : Entree sur l'article deja choisi, sa peremption reste affichee (pas de clignotement) ;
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
  const rep = p.waitForResponse((r) => /\/api\/v1\/vente\/search/.test(r.url()) && r.request().method() === 'GET', { timeout: 30000 }).catch(() => null);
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
/* Stock et Rayon affiches sous le champ (retour du 14/12 : ils restaient ceux de l'article efface) */
const infos = (p) => p.evaluate(() => {
  const lire = (id) => { const c = Ext.ComponentQuery.query('doventemanager #' + id)[0]; return c ? String(c.getValue() == null ? '' : c.getValue()) : null; };
  return { stock: lire('stockField'), rayon: lire('emplacementId'), peremption: lire('peremptionProcheId') };
});
const infosVides = (i) => (i.stock === '' || i.stock === '0') && i.rayon === '' && !i.peremption;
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
    const ia0 = await infos(p);
    ok('A. Article choisi : Stock et Rayon affichés (précondition)', !infosVides(ia0), JSON.stringify(ia0));
    ok('A. Article choisi dans la liste : il est dans le champ', !!a0.valeur && a0.texte.length > 0, JSON.stringify(a0));
    await effacer(p);
    const a1 = await etat(p);
    ok('A. Texte effacé : champ vide', a1.texte === '', JSON.stringify(a1));
    await cliquerAilleurs(p);
    const a2 = await etat(p);
    ok('A. Clic ailleurs : le champ reste vide, aucun article choisi', vide(a2), JSON.stringify(a2));
    const ia2 = await infos(p);
    ok('A. Clic ailleurs : Stock et Rayon de l\'article effacé ne sont plus affichés', infosVides(ia2), JSON.stringify(ia2));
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
    const id2 = await infos(p);
    ok('D. Clic ailleurs : Stock et Rayon de l\'ancien article ne sont plus affichés', infosVides(id2), JSON.stringify(id2));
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

    /* G. contre-verification Codex du 14/12 : au premier clic, une selection a la souris (glisser, double clic) est
     *    respectee, la selection automatique ne l'ecrase pas */
    const selection = () => p.evaluate((sel) => { const i = Ext.ComponentQuery.query(sel)[0].inputEl.dom;
      return { texte: i.value, debut: i.selectionStart, fin: i.selectionEnd }; }, C.CHAMP_PRODUIT);
    const boiteSaisie = async () => p.locator('#' + await p.evaluate((sel) => Ext.ComponentQuery.query(sel)[0].inputEl.dom.id, C.CHAMP_PRODUIT)).boundingBox();
    await choisirDansLaListe(p, P.cip); // le curseur passe dans la quantite
    let bs = await boiteSaisie();
    await p.mouse.move(bs.x + 4, bs.y + bs.height / 2);
    await p.mouse.down();
    await p.mouse.move(bs.x + 40, bs.y + bs.height / 2, { steps: 5 });
    await p.mouse.up();
    await p.waitForTimeout(300);
    const g1 = await selection();
    ok('G. Premier clic en glissant sur une partie du libellé : seule cette partie est sélectionnée', g1.fin > g1.debut && g1.fin - g1.debut < g1.texte.length, JSON.stringify(g1));
    await cliquerAilleurs(p);
    bs = await boiteSaisie();
    await p.mouse.dblclick(bs.x + 12, bs.y + bs.height / 2);
    await p.waitForTimeout(300);
    const g2 = await selection();
    ok('G. Double clic sur le premier mot : ce mot seul est sélectionné', g2.fin > g2.debut && g2.fin - g2.debut < g2.texte.length, JSON.stringify(g2));

    /* H. contre-verification Codex du 14/12 : douchette qui envoie le premier chiffre avant le relachement du clic :
     *    aucun chiffre perdu */
    await cliquerAilleurs(p);
    bs = await boiteSaisie();
    await p.mouse.move(bs.x + bs.width / 2, bs.y + bs.height / 2);
    await p.mouse.down();
    await p.keyboard.type(P2.cip.slice(0, 1));
    await p.mouse.up();
    await p.keyboard.type(P2.cip.slice(1));
    await p.waitForTimeout(300);
    const h1 = await etat(p);
    ok('H. Douchette pendant le clic : le CIP saisi est complet, l\'ancien texte remplacé', h1.texte === P2.cip, JSON.stringify(h1));
    await effacer(p);
    await cliquerAilleurs(p);

    /* I. contre-verification Codex du 14/12 : libelle exact de l'article choisi remis apres une recherche sans
     *    resultat, sortie du champ avant la nouvelle recherche : l'article reste choisi (comme avant) */
    await choisirDansLaListe(p, P.cip);
    const i0 = await etat(p);
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    const repI = p.waitForResponse((r) => /\/api\/v1\/vente\/search/.test(r.url()) && r.request().method() === 'GET', { timeout: 30000 }).catch(() => null);
    await p.keyboard.type('zzqqzw', { delay: 30 });
    await repI;
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+A');
    await p.keyboard.insertText(i0.texte);
    await cliquerAilleurs(p);
    const i1 = await etat(p);
    ok('I. Libellé exact remis puis sortie du champ : l\'article reste choisi', i1.valeur === P.id && i1.texte === i0.texte, JSON.stringify({ i0, i1 }));
    await effacer(p);
    await cliquerAilleurs(p);

    /* G3. quatrieme passe Codex : double clic des le premier focus (curseur dans la quantite) : le mot seul */
    await choisirDansLaListe(p, P.cip);
    bs = await boiteSaisie();
    await p.mouse.dblclick(bs.x + 12, bs.y + bs.height / 2);
    await p.waitForTimeout(300);
    const g3 = await selection();
    ok('G. Double clic au premier focus : le premier mot seul est sélectionné', g3.debut === 0 && g3.fin > 0 && g3.fin < g3.texte.length, JSON.stringify(g3));
    await cliquerAilleurs(p);

    /* J. quatrieme passe Codex : majuscule tapee pendant le clic (Maj enfoncee avant le relachement) : le libelle est
     *    remplace, rien n'est insere au milieu */
    bs = await boiteSaisie();
    await p.mouse.move(bs.x + 12, bs.y + bs.height / 2); // dans le libelle, comme la contre-verification
    await p.mouse.down();
    await p.keyboard.down('Shift');
    await p.keyboard.press('KeyZ');
    await p.keyboard.up('Shift');
    await p.mouse.up();
    await p.keyboard.type('q');
    await p.waitForTimeout(300);
    const j1 = await etat(p);
    ok('J. Maj enfoncée pendant le clic : « Zq » remplace le libellé', j1.texte === 'Zq', JSON.stringify(j1));
    await effacer(p);
    await cliquerAilleurs(p);

    /* K. quatrieme passe Codex : sortie du champ pendant une recherche lente (reponse retardee) : ni le texte tape, ni
     *    le stock et le rayon de l'ancien article ne restent, avant comme apres la reponse */
    await choisirDansLaListe(p, P.cip);
    const retarder = async (r) => { await new Promise((ok2) => setTimeout(ok2, 1800)); r.continue().catch(() => {}); };
    await p.route('**/api/v1/vente/search**', retarder);
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('zqzzqqz', { delay: 30 });
    await p.waitForTimeout(500); // la recherche est partie, sa reponse n'est pas arrivee
    await cliquerAilleurs(p);
    const k1 = await etat(p);
    const ik1 = await infos(p);
    ok('K. Sortie pendant une recherche lente : champ vide, Stock et Rayon vidés', vide(k1) && infosVides(ik1), JSON.stringify({ k1, ik1 }));
    await p.waitForTimeout(2500);
    const k2 = await etat(p);
    const ik2 = await infos(p);
    ok('K. Après la réponse retardée : toujours vide, aucune liste ouverte', vide(k2) && k2.liste.length === 0 && infosVides(ik2), JSON.stringify({ k2, ik2 }));
    await p.unroute('**/api/v1/vente/search**', retarder);
    await effacer(p);
    await cliquerAilleurs(p);

    /* L. quatrieme passe Codex : echec tardif de la peremption de l'ancien article : la peremption du nouvel article,
     *    deja affichee, reste (reponses simulees : la base d'essai n'a pas forcement de lot date) */
    const peremptionSimulee = async (r) => {
      if (r.request().url().indexOf('/' + P.id) >= 0) {
        await new Promise((ok2) => setTimeout(ok2, 4000));
        r.fulfill({ status: 500, body: '' }).catch(() => {});
      } else {
        r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ date: '01/01/2031', lot: 'ZZL', qte: 3 }) }).catch(() => {});
      }
    };
    await p.route('**/api/v1/vente/peremption-proche/**', peremptionSimulee);
    await choisirDansLaListe(p, P.cip); // la peremption de P est en route (echec dans 4 s)
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(P2.cip, { delay: 30 });
    const ligneL = p.locator('.vente-recherche-produit .x-boundlist-item', { hasText: P2.cip }).first();
    await ligneL.waitFor({ state: 'visible', timeout: 15000 });
    await ligneL.click();
    await p.waitForTimeout(800);
    const il1 = await infos(p);
    await p.waitForTimeout(4500); // l'echec de P est arrive
    const il2 = await infos(p);
    const l2 = await etat(p);
    ok('L. Échec tardif de la péremption de l\'ancien article : celle du nouvel article reste affichée', il1.peremption.indexOf('01/01/2031') >= 0 && il2.peremption.indexOf('01/01/2031') >= 0 && l2.valeur === P2.id, JSON.stringify({ il1, il2, l2 }));
    await p.unroute('**/api/v1/vente/peremption-proche/**', peremptionSimulee);
    await effacer(p);
    await cliquerAilleurs(p);

    /* M. cinquieme passe Codex : A, puis B, puis A de nouveau ; l'echec tardif de la premiere demande de A n'efface pas
     *    la peremption affichee par la seconde */
    let demandesP = 0;
    let libererPremierA;
    const premierARetenu = new Promise((ok2) => { libererPremierA = ok2; });
    const peremptionABA = async (r) => {
      if (r.request().url().indexOf('/' + P.id) >= 0 && ++demandesP === 1) {
        await premierARetenu; // retenue jusqu'apres le second choix de A (contre-verification Codex, 6e passe)
        r.fulfill({ status: 500, body: '' }).catch(() => {});
      } else {
        r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ date: '02/02/2032', lot: 'ZZM', qte: 2 }) }).catch(() => {});
      }
    };
    await p.route('**/api/v1/vente/peremption-proche/**', peremptionABA);
    await choisirDansLaListe(p, P.cip);
    await choisirDansLaListe(p, P2.cip);
    await choisirDansLaListe(p, P.cip);
    const im1 = await infos(p);
    libererPremierA();
    await p.waitForTimeout(1500); // l'echec de la premiere demande de A est arrive
    const im2 = await infos(p);
    const m2 = await etat(p);
    ok('M. A, B puis A : l\'échec tardif de la première demande de A n\'efface pas la péremption affichée', im1.peremption.indexOf('02/02/2032') >= 0 && im2.peremption.indexOf('02/02/2032') >= 0 && m2.valeur === P.id, JSON.stringify({ demandesP, im1, im2, m2 }));
    await p.unroute('**/api/v1/vente/peremption-proche/**', peremptionABA);
    await effacer(p);
    await cliquerAilleurs(p);

    /* P. sixieme passe Codex : passage direct de A a B : pendant le chargement de la peremption de B, celle de A
     *    n'est plus affichee ; celle de B l'est ensuite */
    let libererB;
    const bRetenu = new Promise((ok2) => { libererB = ok2; });
    const peremptionAB = async (r) => {
      if (r.request().url().indexOf('/' + P2.id) >= 0) {
        await bRetenu;
        r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ date: '05/05/2035', lot: 'ZZB', qte: 5 }) }).catch(() => {});
      } else {
        r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ date: '04/04/2034', lot: 'ZZA', qte: 4 }) }).catch(() => {});
      }
    };
    await p.route('**/api/v1/vente/peremption-proche/**', peremptionAB);
    await choisirDansLaListe(p, P.cip);
    const ip0 = await infos(p);
    /* B tape directement par-dessus A, sans passer par le champ vide (septieme passe Codex) */
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(P2.cip, { delay: 30 });
    const ligneP = p.locator('.vente-recherche-produit .x-boundlist-item', { hasText: P2.cip }).first();
    await ligneP.waitFor({ state: 'visible', timeout: 15000 });
    await ligneP.click();
    await p.waitForTimeout(800); // la peremption de B est retenue
    const ip1 = await infos(p);
    const pp1 = await etat(p);
    libererB();
    await p.waitForTimeout(1500);
    const ip2 = await infos(p);
    ok('P. A puis B : pendant le chargement de B, la péremption de A n\'est plus affichée', ip0.peremption.indexOf('04/04/2034') >= 0 && pp1.valeur === P2.id && ip1.peremption.indexOf('04/04/2034') < 0, JSON.stringify({ ip0, ip1, pp1 }));
    ok('P. Puis la péremption de B est affichée', ip2.peremption.indexOf('05/05/2035') >= 0, JSON.stringify(ip2));
    await p.unroute('**/api/v1/vente/peremption-proche/**', peremptionAB);
    await effacer(p);
    await cliquerAilleurs(p);

    /* Q. septieme passe Codex : retour dans « Produit » et Entree sur l'article deja choisi : sa peremption reste
     *    affichee pendant la nouvelle demande (pas de clignotement) */
    let demandesQ = 0;
    const peremptionQ = async (r) => {
      if (++demandesQ > 1) { await new Promise((ok2) => setTimeout(ok2, 1500)); }
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ date: '06/06/2036', lot: 'ZZQ', qte: 6 }) }).catch(() => {});
    };
    await p.route('**/api/v1/vente/peremption-proche/**', peremptionQ);
    await choisirDansLaListe(p, P.cip);
    const iq0 = await infos(p);
    await vues.cliquer(p, C.CHAMP_PRODUIT);
    await p.waitForTimeout(300);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(400); // la nouvelle demande est en route
    const iq1 = await infos(p);
    await p.waitForTimeout(1800);
    const iq2 = await infos(p);
    const q2 = await etat(p);
    ok('Q. Entrée sur l\'article déjà choisi : sa péremption reste affichée pendant la nouvelle demande', demandesQ >= 2 && [iq0, iq1, iq2].every((i) => i.peremption.indexOf('06/06/2036') >= 0) && q2.valeur === P.id, JSON.stringify({ demandesQ, iq0, iq1, iq2, q2 }));
    await p.unroute('**/api/v1/vente/peremption-proche/**', peremptionQ);
    await effacer(p);
    await cliquerAilleurs(p);

    /* O. cinquieme passe Codex : glisser sur une partie du libelle puis taper avant de relacher : seule la partie
     *    selectionnee est remplacee */
    await choisirDansLaListe(p, P.cip); // le curseur passe dans la quantite
    bs = await boiteSaisie();
    const o0 = await etat(p);
    await p.mouse.move(bs.x + 40, bs.y + bs.height / 2);
    await p.mouse.down();
    await p.mouse.move(bs.x + 80, bs.y + bs.height / 2, { steps: 5 });
    await p.keyboard.type('z');
    await p.mouse.up();
    await p.waitForTimeout(300);
    const o1 = await etat(p);
    ok('O. Glisser puis frappe avant le relâchement : seule la partie sélectionnée est remplacée', o1.texte.indexOf('z') >= 0 && o1.texte.length > 1 && o1.texte.length < o0.texte.length, JSON.stringify({ o0: o0.texte, o1 }));
    await effacer(p);
    await cliquerAilleurs(p);

    /* C. temoin : ajout normal */
    await effacer(p);
    await cliquerAilleurs(p);
    /* N. cinquieme passe Codex : la peremption de l'article (reponse retardee de 3 s) arrive apres son ajout */
    const peremptionLente = async (r) => {
      await new Promise((ok2) => setTimeout(ok2, 3000));
      r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ date: '03/03/2033', lot: 'ZZN', qte: 4 }) }).catch(() => {});
    };
    await p.route('**/api/v1/vente/peremption-proche/**', peremptionLente);
    await choisirDansLaListe(p, P.cip);
    const rep = p.waitForResponse((r) => /\/vente\/add\/(assurance|item|vno)/.test(r.url()), { timeout: 60000 });
    await p.keyboard.press('Enter'); // le curseur est dans la quantite apres le choix
    await rep;
    await p.waitForTimeout(1500);
    const v = await C.venteCourante(p); C.noterVente(v);
    const lignes = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => String(r.get('intCIP'))), C.GRILLE);
    const c1 = await etat(p);
    const ic1 = await infos(p);
    await p.waitForTimeout(3000); // N : la peremption retardee de l'article ajoute est arrivee
    const ic1b = await infos(p);
    await p.unroute('**/api/v1/vente/peremption-proche/**', peremptionLente);
    ok('N. Péremption arrivée après l\'ajout : elle ne réapparaît pas, le champ « Produit » étant vide', !ic1b.peremption && vide(await etat(p)), JSON.stringify(ic1b));
    ok('C. Témoin : après l\'ajout, Stock, Rayon et Péremption sont vidés', infosVides(ic1), JSON.stringify(ic1));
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
