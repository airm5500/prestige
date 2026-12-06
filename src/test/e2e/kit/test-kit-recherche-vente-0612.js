/* RETOUR DU 06/12/2026, KIT, POINT 2 : « j'ai cree un kit, les produits contenus ont du stock, j'ai les droits, mais je
 * ne le retrouve pas a la vente ». La recherche d'article de la vente ne cherchait que les produits : le nom du kit
 * (ou le debut de son code) tape dans le champ produit ne donnait rien ; seul le code complet + Entree passait.
 *
 * Parcours de l'ecran de vente (comptant) : parametre KEY_VENTE_PAR_KIT a 1, kit d'essai actif (2 produits en stock).
 *  1. nom du kit tape dans le champ produit : la liste propose le kit (prix du kit, disponibles) ; clic sur la ligne :
 *     le kit est ajoute (une ligne par produit, pastille du kit), base = grille (kit_vente EN_COURS x1) ;
 *  2. debut du code tape + fleche bas + Entree : le kit est ajoute une seconde fois (x2, QD doublees) ;
 *  3. un produit du kit tape par son nom : il reste propose comme avant (pas de regression de la recherche) ;
 *  4. kit desactive : il n'est plus propose ; parametre a 0 : il n'est plus propose ;
 *  5. l'ecran des composants du kit (menu Kits, « Ajouter ») ne propose jamais de kit (pas de kit dans un kit).
 * Rapprochement : ligne de la liste (prix, disponibles) = calcul (somme pu x qte, min(stock / qte)) = menu Kits.
 * Jeu d'essai retire (kits ZZK, vente du test, stocks et parametres remis).
 *   BASE=http://localhost:17090/prestige node src/test/e2e/kit/test-kit-recherche-vente-0612.js
 */
const K = require('./commun-kit');
const { L, A, q, exec, ok, vues } = K;
const { grille, ligneDe, kitsBase } = require('./vente-kit');

/* texte tape dans le champ produit ; attend la reponse de la recherche ; rend les lignes affichees dans la liste */
async function chercher(p, texte) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.press('Backspace');
  const rep = p.waitForResponse((r) => /\/api\/v1\/vente\/search/.test(r.url()) && decodeURIComponent(r.url()).includes('query=' + texte), { timeout: 30000 });
  rep.catch(() => {});
  await p.keyboard.type(texte, { delay: 40 });
  await rep.catch(() => null);
  await p.waitForTimeout(900);
  return p.evaluate(() => Array.from(document.querySelectorAll('.vente-recherche-produit .x-boundlist-item')).filter((x) => x.offsetParent !== null).map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
}

(async () => {
  let sess = null;
  try {
    K.nettoyerKits();
    K.accorderDroits();
    K.parametreKit(1);
    A.parametre('FORCER_STOCK_VENTE', '0');
    const P = [L.produitSimple(71), L.produitSimple(72)];
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 30, int_NUMBER = 30 WHERE lg_FAMILLE_ID = '${P[1].id}' AND lg_EMPLACEMENT_ID = '1'`);
    A.ouvrirCaisse();
    const suf = Date.now().toString().slice(-5);
    const CODE = K.PREFIXE + 'R' + suf, NOM = 'ZZK COFFRET <RHUME> ' + suf; /* chevrons : contre-verification de Codex (nom du kit injecte en HTML a la vente) */
    const prix = 2 * P[0].pu + 3 * P[1].pu, dispo = Math.min(Math.floor(50 / 2), Math.floor(30 / 3));

    sess = await L.connecterEtOuvrirVente();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1366, height: 768 });
    const c = await api('POST', '../api/v1/kits', { code: CODE, libelle: NOM, composants: [{ produitId: P[0].id, quantite: 2 }, { produitId: P[1].id, quantite: 3 }] });
    ok('Préparation : kit créé (2 produits en stock)', c.success === true, JSON.stringify(c).slice(0, 200));
    const kitId = c.id;

    /* 1. nom du kit */
    const l1 = await chercher(p, 'COFFRET <RHUME> ' + suf);
    const ligneKit = l1.find((x) => x.includes(NOM));
    ok('1. Nom du kit tapé : la liste propose le kit', !!ligneKit, JSON.stringify(l1));
    ok('1. Ligne du kit : code, « KIT », prix du kit = somme des prix × quantités, disponibles = min(stock / quantité)',
      !!ligneKit && ligneKit.includes(CODE) && /KIT/.test(ligneKit) && L.chiffres((ligneKit.match(/\(\s*([\d\s ]+)\s*\)/) || [])[1] || '') === prix
      && new RegExp('dispo[^0-9]*' + dispo).test(ligneKit), ligneKit + ' attendu prix ' + prix + ' dispo ' + dispo);
    const menu = await api('GET', '../api/v1/kits?query=' + CODE);
    const lm = (menu.data || [])[0] || {};
    ok('1. Rapprochement : liste de la vente = menu Kits (prix, disponibles)', lm.prixKit === prix && lm.disponible === dispo, JSON.stringify(lm));
    if (ligneKit) {
      const rep = p.waitForResponse((r) => /\/vente\/kit\/ajouter/.test(r.url()), { timeout: 30000 });
      rep.catch(() => {});
      await p.locator('.vente-recherche-produit .x-boundlist-item:visible').filter({ hasText: NOM }).first().click();
      await rep.catch(() => null);
      await p.waitForTimeout(1800);
    }
    const v = await L.venteCourante(p);
    if (v) { L.noterVente(v); }
    let g = await grille(p);
    ok('1. Clic sur le kit : une ligne par produit (QD 2 et 3), pastille du kit', g.length === 2 && ligneDe(g, P[0]) && ligneDe(g, P[0]).qd === 2
      && ligneDe(g, P[1]).qd === 3 && g.every((x) => x.partKits === x.qd && x.pastilles.length === 1), JSON.stringify(g));
    ok('1. Base = grille : kit_vente EN_COURS x1', !!v && new RegExp('^' + CODE + '/1/1/EN_COURS/').test(kitsBase(v)), v ? kitsBase(v) : 'pas de vente');
    ok('1. Champ produit vidé après l\'ajout', (await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getRawValue(), L.CHAMP_PRODUIT)) === '');

    /* 2. debut du code, fleche bas, Entree */
    const l2 = await chercher(p, CODE.slice(0, 6));
    ok('2. Début du code tapé : le kit est proposé', l2.some((x) => x.includes(NOM)), JSON.stringify(l2));
    const rep2 = p.waitForResponse((r) => /\/vente\/kit\/ajouter/.test(r.url()), { timeout: 30000 });
    rep2.catch(() => {});
    const rang = l2.findIndex((x) => x.includes(NOM));
    for (let i = 0; i <= rang; i++) { await p.keyboard.press('ArrowDown'); await p.waitForTimeout(120); }
    await p.keyboard.press('Enter');
    await rep2.catch(() => null);
    await p.waitForTimeout(1800);
    g = await grille(p);
    ok('2. Flèche bas + Entrée sur le kit : 2 kits (QD 4 et 6)', ligneDe(g, P[0]) && ligneDe(g, P[0]).qd === 4 && ligneDe(g, P[1]).qd === 6, JSON.stringify(g));
    ok('2. Base : kit_vente x2', !!v && new RegExp('^' + CODE + '/1/2/EN_COURS/').test(kitsBase(v)), v ? kitsBase(v) : '');

    /* 3. produit seul : toujours propose */
    const nomP0 = q(`SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '${P[0].id}'`);
    const l3 = await chercher(p, nomP0.slice(0, 8));
    ok('3. Un produit tapé par son nom reste proposé (recherche des produits inchangée)', l3.some((x) => x.includes(nomP0)), JSON.stringify(l3).slice(0, 300));
    await p.keyboard.press('Escape');

    /* 4. kit desactive, parametre a 0 */
    await api('POST', '../api/v1/kits/' + kitId + '/activer?actif=false', {});
    const l4 = await chercher(p, 'COFFRET RHUME ' + suf);
    ok('4. Kit désactivé : plus proposé', !l4.some((x) => x.includes(NOM)), JSON.stringify(l4));
    await p.keyboard.press('Escape');
    await api('POST', '../api/v1/kits/' + kitId + '/activer?actif=true', {});
    exec("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = 'KEY_VENTE_PAR_KIT'");
    const l5 = await chercher(p, 'COFFRET RHUME ' + suf);
    ok('4. Paramètre KEY_VENTE_PAR_KIT à 0 : plus proposé', !l5.some((x) => x.includes(NOM)), JSON.stringify(l5));
    await p.keyboard.press('Escape');
    exec("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = 'KEY_VENTE_PAR_KIT'");

    /* 5. recherche des composants du menu Kits : jamais de kit */
    const comp = await api('GET', '../api/v1/vente/search?query=' + encodeURIComponent('COFFRET RHUME ' + suf) + '&start=0&limit=15');
    ok('5. Recherche des composants (menu Kits) : aucun kit proposé (pas de kit dans un kit)', !(comp.data || []).some((x) => String(x.strNAME || '').includes(NOM)), JSON.stringify(comp).slice(0, 300));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e && e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { K.nettoyerKits(); A.nettoyer(); } catch (e) { console.log('nettoyage : ' + e.message); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
