/* GESTION DES DETAILS, LOT 3 (05/12/2026) : ONGLET « CRÉATEUR MASSIF » DU MENU DÉTAILS, PAR L'ÉCRAN.
 *
 * Decisions de l'utilisateur (04/12) : deux onglets dans le menu Détails ; onglet soumis au droit
 * P_DETAIL_CREER_SERIE ; prix d'achat detail = partie entiere ; prix propose aux 5 F superieurs ; prix saisi non
 * multiple de 5 accepte avec une alerte ; tout ou rien en disant ce qui bloque ; un bouton par ligne (lot 4).
 * Tout passe par les clics et la frappe, a 1280×600 ; la base sert a preparer et a verifier.
 *  1. sans le droit, l'onglet n'existe pas (droit retire au profil le temps de l'etape, puis remis a l'identique) ;
 *  2. avec le droit : onglet affiche, delai plafonne ;
 *  3. recherche par designation, double-clic : ajout, contenance 1 « à corriger », curseur dans la contenance,
 *     contenu selectionne ; 10 + Entree : prix de vente propose ; Entree sur la derniere ligne : rien n'est cree ;
 *  4. meme boite une seconde fois, produit detail, boite qui a deja son detail : grises, avec leur raison, pas d'ajout ;
 *  5. 30 boites ajoutees par CIP + Entree, contenances variees, un prix saisi a la main (non multiple de 5) ;
 *  6. Entree sur plusieurs lignes : contenance -> prix -> champ de recherche, contenu selectionne (demande du 09/12 :
 *     plus de retour a la souris apres chaque boite) ; des la 3e boite, le CIP est tape sans clic ;
 *  7. prix manuel puis contenance changee : « prix manuel, nouveau calcul : X F », prix garde ; « Appliquer » ;
 *  8. seuil saisi au clic sur une ligne ;
 *  9. une contenance laissee a 1 : rien n'est envoye, message avec CIP et designation, curseur sur la cellule, saisies
 *     gardees ;
 * 10. correction tapee sans Entree puis clic direct sur « Créer » : la valeur est prise ; controle, puis « Créer 30
 *     fiches ? » dans le bouton ; double clic sur le bouton : une seule creation ;
 * 11. rapprochement ligne par ligne : ecran = fiche detail en base = boite = historique du lot ; bilan : 30 fiches,
 *     30 codes, 30 stocks a 0, aucun mouvement ; boites hors panier inchangees ;
 * 12. ergonomie a 1280×600 : bouton visible, derniere ligne du panier atteinte par defilement ; delais plafonnes.
 * Nettoyage : fiches creees (par boite et par date), codes, stocks, traces, historique des prix, lots ; boites remises
 * a l'identique.
 * Lancement seul : node src/test/e2e/details/test-createur-massif-0512.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ROLE_ADMIN = '52141734344386747478';
const liste = (ids) => "('" + ids.join("','") + "')";
const N = 30;
const BOITES = q("SELECT GROUP_CONCAT(x.id ORDER BY x.cip SEPARATOR ',') FROM (SELECT f.lg_FAMILLE_ID id, f.int_CIP cip FROM t_famille f"
  + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0"
  + " AND f.int_CIP REGEXP '^[0-9]{7}$' AND f.int_PAF > 0 AND f.int_PRICE > f.int_PAF AND f.int_PRICE BETWEEN 500 AND 200000 AND CHAR_LENGTH(f.str_NAME) BETWEEN 8 AND 50"
  + " AND f.str_NAME NOT LIKE '%''%' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.str_NAME = f.str_NAME) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille x WHERE x.int_CIP = CONCAT(f.int_CIP, 'D'))"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.str_CODE_ARTICLE = CONCAT(f.int_CIP, 'D'))"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille d WHERE d.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID AND d.bool_DECONDITIONNE = 1)"
  + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')"
  + ' ORDER BY f.int_CIP LIMIT ' + (N + 2) + ') x').split(',').filter(Boolean);
const DETAIL = q("SELECT d.int_CIP FROM t_famille d WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable' AND d.int_CIP REGEXP '^[0-9]{6,8}D$'"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = d.int_CIP) = 1 AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1') ORDER BY d.int_CIP LIMIT 1");
const AVEC_DETAIL = q("SELECT p.int_CIP FROM t_famille p WHERE p.str_STATUT = 'enable' AND p.bool_DECONDITIONNE_EXIST = 1 AND COALESCE(p.bool_DECONDITIONNE, 0) = 0"
  + " AND p.int_CIP REGEXP '^[0-9]{7}$' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = p.int_CIP) = 1"
  + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = p.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1') ORDER BY p.int_CIP LIMIT 1");
const boite = (id) => {
  const r = q("SELECT CONCAT_WS('|', int_CIP, str_NAME, int_PAF, int_PRICE) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
  return { id, cip: r[0], nom: r[1], paf: Number(r[2]), prix: Number(r[3]) };
};
const pafDetail = (paf, c) => Math.floor(paf / c);
const propose = (prix, c) => Math.floor((prix + 5 * c - 1) / (5 * c)) * 5;
const RESTE = "CONCAT_WS('|', str_NAME, int_CIP, int_PRICE, int_PAF, IFNULL(int_NUMBERDETAIL, 'NULL'), IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), str_STATUT)";
const reste = (ids) => q('SELECT GROUP_CONCAT(' + RESTE + " ORDER BY lg_FAMILLE_ID SEPARATOR '#') FROM t_famille WHERE lg_FAMILLE_ID IN " + liste(ids));
const detailsDe = (ids) => q("SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE bool_DECONDITIONNE = 1 AND lg_FAMILLE_PARENT_ID IN " + liste(ids)
  + " AND dt_CREATED >= '" + DEBUT + "'").split(',').filter(Boolean);
const mouvements = (ids) => Number(q('SELECT (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN ' + liste(ids) + ') + (SELECT COUNT(*) FROM t_mouvement WHERE lg_FAMILLE_ID IN '
  + liste(ids) + ') + (SELECT COUNT(*) FROM t_mouvement_snapshot WHERE lg_FAMILLE_ID IN ' + liste(ids) + ') + (SELECT COUNT(*) FROM t_deconditionnement WHERE lg_FAMILLE_ID IN ' + liste(ids) + ')'));
const lotsDuTest = () => q("SELECT IFNULL(GROUP_CONCAT(DISTINCT l.id), '') FROM t_detail_creation_lot l JOIN t_detail_creation_ligne g ON g.lot_id = l.id"
  + " WHERE l.dt_CREATED >= '" + DEBUT + "' AND g.lg_FAMILLE_BOITE_ID IN " + liste(BOITES)).split(',').filter(Boolean);

function nettoyer(avant) {
  const d = detailsDe(BOITES);
  if (d.length) {
    exec('DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN ' + liste(d) + '; DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN ' + liste(d)
      + '; DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ' + liste(d) + '; DELETE FROM notification WHERE entity_ref IN ' + liste(d)
      + '; DELETE FROM t_event_log WHERE str_TYPE_LOG IN ' + liste(d) + '; DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN ' + liste(d)
      + '; DELETE FROM t_famille WHERE lg_FAMILLE_ID IN ' + liste(d) + ';');
  }
  for (const [id, v] of Object.entries(avant)) {
    if (!/^(0|1|NULL)$/.test(String(v.exist)) || !/^(-?[0-9]+|NULL)$/.test(String(v.nb))) { continue; }
    exec('UPDATE t_famille SET bool_DECONDITIONNE_EXIST = ' + v.exist + ', int_NUMBERDETAIL = ' + v.nb + " WHERE lg_FAMILLE_ID = '" + id + "'"
      + ' AND (bool_DECONDITIONNE_EXIST <=> ' + v.exist + ' AND int_NUMBERDETAIL <=> ' + v.nb + ') = 0;');
  }
  const lots = lotsDuTest();
  exec("DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN " + liste(BOITES) + " AND dt_CREATED >= '" + DEBUT + "';"
    + (lots.length ? ' DELETE FROM t_detail_creation_ligne WHERE lot_id IN (' + lots.join(',') + '); DELETE FROM t_detail_creation_lot WHERE id IN (' + lots.join(',') + ');' : ''));
}

(async () => {
  if (BOITES.length < N + 2 || !DETAIL || !AVEC_DETAIL) {
    ok('Préparation : ' + (N + 2) + ' boîtes sans détail, un produit détail, une boîte avec détail', false, BOITES.length + ' / ' + DETAIL + ' / ' + AVEC_DETAIL);
    process.exit(1);
  }
  const B = BOITES.slice(0, N).map(boite);
  const HORS = BOITES.slice(N);
  const avant = {};
  for (const id of BOITES) {
    const r = q("SELECT CONCAT_WS('|', IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
    avant[id] = { exist: r[0], nb: r[1] };
  }
  const resteAvant = reste(BOITES), resteHorsAvant = reste(HORS), mvtAvant = mouvements(BOITES);
  const privilege = q("SELECT CONCAT_WS('|', rp.lg_ROLE_PRIVILEGE, p.lg_PRIVELEGE_ID) FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID"
    + " WHERE p.str_NAME = 'P_DETAIL_CREER_SERIE' AND rp.lg_ROLE_ID = '" + ROLE_ADMIN + "'").split('|');
  ok('Préparation : droit P_DETAIL_CREER_SERIE au profil Administrateur', privilege.length === 2);

  const ouvrirDetails = async (p) => {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    const t0 = Date.now();
    await C.ouvrirEcran(p, 'detailsmanager');
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('detailsmanager')[0]; return e && e.isVisible(true); }, null, { timeout: 60000 });
    return t0;
  };
  const ongletPresent = (p) => p.evaluate(() => { const e = Ext.ComponentQuery.query('detailsmanager')[0]; return !!(e && e.down('#ongletCreateur')); });

  /* ---- 1. sans le droit ---- */
  exec("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '" + privilege[0] + "'");
  try {
    const s0 = await A.connecter();
    await s0.p.setViewportSize({ width: 1280, height: 600 });
    await ouvrirDetails(s0.p);
    await s0.p.waitForTimeout(3000);
    const onglets = await s0.p.locator('.x-tab').filter({ visible: true }).allTextContents();
    ok('1. Sans le droit : pas d\'onglet « Créateur massif »', !(await ongletPresent(s0.p)) && !onglets.some((t) => /Créateur massif/.test(t)), onglets.join(' / '));
    await s0.b.close();
  } finally {
    exec("INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('" + privilege[0] + "', '" + ROLE_ADMIN
      + "', '" + privilege[1] + "', NOW(), NOW())");
  }
  ok('1. Droit remis au profil à l\'identique', q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '" + privilege[0] + "'") === '1');

  const sess = await A.connecter();
  const { p } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const requetes = { controle: 0, creer: 0 };
  p.on('request', (r) => {
    if (/createur\/controle/.test(r.url())) { requetes.controle++; }
    if (/createur\/creer/.test(r.url())) { requetes.creer++; }
  });
  const etat = () => p.evaluate(() => {
    const o = Ext.ComponentQuery.query('createurmassifdetail')[0], ed = o.editeur, ctx = ed && ed.editing ? ed.context : null;
    const champ = ctx ? ed.getActiveEditor && ed.getActiveEditor() ? ed.getActiveEditor().field : null : null;
    const sel = champ && champ.inputEl ? champ.inputEl.dom : null;
    return {
      lignes: o.storePanier.getRange().map((r) => ({ boiteId: r.get('boiteId'), cip: r.get('cip'), contenance: r.get('contenance'), pafDetail: r.get('pafDetail'),
        prixVente: r.get('prixVente'), prixManuel: r.get('prixManuel'), nouveauCalcul: r.get('nouveauCalcul'), seuil: r.get('seuil'), etat: r.get('etat'),
        libelle: r.get('libelleEtat'), detailId: r.get('detailId') })),
      edition: ctx ? { rang: o.storePanier.indexOf(ctx.record), champ: ctx.field, valeur: sel ? sel.value : null,
        toutSelectionne: sel ? sel.selectionStart === 0 && sel.selectionEnd === sel.value.length && sel.value.length > 0 : false, focus: document.activeElement === sel } : null,
      message: o.down('#cmMessage').el.dom.textContent,
      bouton: o.down('#cmBtnCreer').getText(),
      resultats: o.storeResultats.getRange().map((r) => ({ cip: r.get('int_CIP'), raison: o.raisonNonAjoutable(r) }))
    };
  });
  const rechercher = async (texte) => {
    const id = await p.evaluate(() => Ext.ComponentQuery.query('createurmassifdetail')[0].down('#cmRech').inputEl.dom.id);
    await p.click('#' + id);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(texte, { delay: 10 });
    const rep = p.waitForResponse((r) => /produit-search\/fiche/.test(r.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(500);
  };
  const rechercheActive = () => p.evaluate(() => {
    const d = Ext.ComponentQuery.query('createurmassifdetail')[0].down('#cmRech').inputEl.dom;
    return { focus: document.activeElement === d, valeur: d.value,
      toutSelectionne: d.value.length > 0 && d.selectionStart === 0 && d.selectionEnd === d.value.length };
  });
  const resultat = async (cip) => {
    const id = await p.evaluate(() => Ext.ComponentQuery.query('createurmassifdetail')[0].down('#cmResultats').getView().el.dom.id);
    return p.locator('#' + id + ' .x-grid-row').filter({ hasText: cip }).first();
  };
  const cellule = async (rang, itemId) => {
    const sel = await p.evaluate(([i, col]) => {
      const o = Ext.ComponentQuery.query('createurmassifdetail')[0], g = o.down('#cmPanier'), c = g.down(col) || g.columns.filter((x) => x.dataIndex === col)[0];
      g.getView().focusRow(i);
      const node = g.getView().getNode(i);
      const td = node ? node.querySelector('td.x-grid-cell-' + c.getItemId()) : null;
      return td ? '#' + node.id + ' td.x-grid-cell-' + c.getItemId() : null;
    }, [rang, itemId]);
    return sel;
  };
  const cliquerCellule = async (rang, col) => {
    const sel = await cellule(rang, col);
    await p.locator(sel).scrollIntoViewIfNeeded();
    await p.click(sel);
    await p.waitForTimeout(300);
  };
  const cliquerBouton = async (itemId, double) => {
    const id = await p.evaluate((i) => Ext.ComponentQuery.query('createurmassifdetail')[0].down(i).getId(), itemId);
    if (double) { await p.dblclick('#' + id); } else { await p.click('#' + id); }
  };

  try {
    /* ---- 2. onglet ---- */
    const t0 = await ouvrirDetails(p);
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('detailsmanager')[0]; return e && e.down('#ongletCreateur'); }, null, { timeout: 15000 }).catch(() => {});
    const dOnglet = Date.now() - t0;
    ok('2. Avec le droit : onglet « Créateur massif » présent (' + dOnglet + ' ms, plafond 8 s)', await ongletPresent(p) && dOnglet < 8000, dOnglet);
    await p.locator('.x-tab').filter({ visible: true, hasText: 'Créateur massif' }).first().click();
    await p.waitForFunction(() => { const o = Ext.ComponentQuery.query('createurmassifdetail')[0]; return o && o.isVisible(true); }, null, { timeout: 15000 });

    /* ---- 3. recherche par designation, double-clic ---- */
    await rechercher(B[0].nom);
    await (await resultat(B[0].cip)).dblclick();
    await p.waitForTimeout(500);
    let e = await etat();
    ok('3. Ajout par la désignation : 1 ligne, contenance 1 « à corriger », curseur dans la contenance, contenu sélectionné',
      e.lignes.length === 1 && e.lignes[0].contenance === 1 && /corriger/.test(e.lignes[0].libelle) && e.edition && e.edition.champ === 'contenance' && e.edition.focus && e.edition.toutSelectionne,
      JSON.stringify(e).slice(0, 400));
    await p.keyboard.type('10');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(300);
    e = await etat();
    ok('3. 10 + Entrée : prix d\'achat détail ' + pafDetail(B[0].paf, 10) + ', prix proposé ' + propose(B[0].prix, 10) + ', curseur dans le prix de vente',
      e.lignes[0].contenance === 10 && e.lignes[0].pafDetail === pafDetail(B[0].paf, 10) && e.lignes[0].prixVente === propose(B[0].prix, 10)
      && e.edition && e.edition.champ === 'prixVente' && e.edition.toutSelectionne, JSON.stringify(e.lignes[0]) + ' ' + JSON.stringify(e.edition));
    await p.keyboard.press('Enter');
    await p.waitForTimeout(500);
    e = await etat();
    ok('3. Entrée sur la dernière ligne : rien n\'est créé ni contrôlé', requetes.controle === 0 && requetes.creer === 0 && !e.edition, JSON.stringify(requetes) + ' ' + e.message);
    const r3 = await rechercheActive();
    ok('3. Entrée sur le prix : curseur dans la recherche, contenu sélectionné (prêt pour la boîte suivante)', r3.focus && r3.toutSelectionne, JSON.stringify(r3));

    /* ---- 4. refus d'ajout ---- */
    await rechercher(B[0].cip);
    await (await resultat(B[0].cip)).dblclick();
    await p.waitForTimeout(300);
    e = await etat();
    ok('4. Même boîte une seconde fois : grisée « Déjà dans le panier », pas d\'ajout', e.lignes.length === 1 && e.resultats.some((r) => /Déjà dans le panier/.test(r.raison || '')), e.message);
    await rechercher(DETAIL);
    await (await resultat(DETAIL)).dblclick();
    await p.waitForTimeout(300);
    e = await etat();
    ok('4. Produit détail : grisé avec sa raison, pas d\'ajout', e.lignes.length === 1 && e.resultats.some((r) => /Produit détail/.test(r.raison || '')), JSON.stringify(e.resultats));
    await rechercher(AVEC_DETAIL);
    await (await resultat(AVEC_DETAIL)).dblclick();
    await p.waitForTimeout(300);
    e = await etat();
    ok('4. Boîte qui a déjà son détail : grisée avec sa raison, pas d\'ajout', e.lignes.length === 1 && e.resultats.some((r) => /déjà un détail/.test(r.raison || '')), JSON.stringify(e.resultats));

    /* ---- 5. 29 boites par CIP + Entree ---- */
    const contenances = [10];
    const sansClic = [];
    for (let i = 1; i < N; i++) {
      if (i === 1) { /* par la designation : fleches jusqu'a la bonne ligne, puis Entree */
        await rechercher(B[1].nom);
        const rang = await p.evaluate((cip) => { const o = Ext.ComponentQuery.query('createurmassifdetail')[0]; return o.storeResultats.findExact('int_CIP', cip); }, B[1].cip);
        for (let k = 0; k < rang; k++) { await p.keyboard.press('ArrowDown'); }
        await p.keyboard.press('Enter');
      } else if (i === 2) { /* CIP tape (ou scanne) + Entree : ajout direct */
        await rechercher(B[i].cip);
      } else { /* 09/12 : apres le prix, le curseur est dans la recherche, contenu selectionne : CIP tape sans clic */
        const r = await rechercheActive();
        if (!r.focus || !r.toutSelectionne) { sansClic.push(i + ':' + JSON.stringify(r)); }
        const rep = p.waitForResponse((x) => /produit-search\/fiche/.test(x.url()), { timeout: 30000 });
        await p.keyboard.type(B[i].cip, { delay: 10 });
        await p.keyboard.press('Enter');
        await rep.catch(() => {});
        await p.waitForTimeout(500);
      }
      await p.waitForTimeout(250);
      if (i === N - 1) { /* derniere : contenance laissee a 1 */
        await p.keyboard.press('Escape');
        contenances.push(1);
        continue;
      }
      const c = 2 + ((i * 7) % 60);
      contenances.push(c);
      await p.keyboard.type(String(c));
      await p.keyboard.press('Enter');
      await p.waitForTimeout(150);
      if (i === 3) {
        await p.keyboard.type(String(propose(B[3].prix, c) + 3));
      }
      await p.keyboard.press('Enter');
      await p.waitForTimeout(150);
    }
    e = await etat();
    ok('5. ' + N + ' lignes au panier, contenances saisies', e.lignes.length === N && e.lignes.every((l, i) => l.contenance === contenances[i]), e.lignes.map((l) => l.contenance).join(','));
    ok('5. Prix saisi à la main ligne 4 : gardé, marqué manuel', !!e.lignes[3] && e.lignes[3].prixManuel === true && e.lignes[3].prixVente === propose(B[3].prix, contenances[3]) + 3, JSON.stringify(e.lignes[3]));
    ok('5. Ajout par CIP + Entrée sans passer par la grille, ajout aux flèches + Entrée par la désignation', e.lignes[1].cip === B[1].cip && e.lignes[2].cip === B[2].cip);
    ok('5. Après chaque prix, curseur dans la recherche, contenu sélectionné : ' + (N - 4) + ' boîtes ajoutées au clavier seul', sansClic.length === 0
      && e.lignes.slice(3, N).every((l, k) => l.cip === B[k + 3].cip), sansClic.slice(0, 3).join(' | '));
    ok('5. Aucun contrôle ni création pendant la saisie', requetes.controle === 0 && requetes.creer === 0, JSON.stringify(requetes));

    /* ---- 6. Entree sur plusieurs lignes ---- */
    await cliquerCellule(5, '#colContenance');
    await p.keyboard.type('12');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(250);
    const e6a = (await etat()).edition;
    await p.keyboard.press('Enter');
    await p.waitForTimeout(250);
    const e6b = (await etat()).edition, r6 = await rechercheActive();
    contenances[5] = 12;
    ok('6. Entrée : contenance ligne 6 -> prix ligne 6 -> champ de recherche (contenu sélectionné), plus aucune cellule en saisie',
      e6a && e6a.rang === 5 && e6a.champ === 'prixVente' && !e6b && r6.focus && r6.toutSelectionne, JSON.stringify([e6a, e6b, r6]));

    /* ---- 7. prix manuel puis contenance changee ---- */
    const prixManuel = propose(B[3].prix, contenances[3]) + 3;
    await cliquerCellule(3, '#colContenance');
    await p.keyboard.type('4');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(250);
    await p.keyboard.press('Escape');
    contenances[3] = 4;
    e = await etat();
    const sel7 = await cellule(3, '#colPrix');
    const texte7 = await p.locator(sel7).textContent();
    ok('7. Contenance changée après un prix manuel : prix gardé, « nouveau calcul : ' + propose(B[3].prix, 4) + ' F » affiché',
      e.lignes[3].prixVente === prixManuel && e.lignes[3].nouveauCalcul === propose(B[3].prix, 4) && /prix manuel, nouveau calcul/.test(texte7), texte7 + ' ' + JSON.stringify(e.lignes[3]));
    const app = await cellule(3, '#colAppliquer');
    await p.locator(app + ' .cm-appliquer').click();
    await p.waitForTimeout(300);
    e = await etat();
    ok('7. « Appliquer » : prix = nouveau calcul, marque retirée', e.lignes[3].prixVente === propose(B[3].prix, 4) && e.lignes[3].nouveauCalcul === null && !e.lignes[3].prixManuel, JSON.stringify(e.lignes[3]));
    /* un autre prix manuel non multiple de 5, garde jusqu'a la creation */
    await cliquerCellule(8, '#colPrix');
    const prix8 = propose(B[8].prix, contenances[8]) + 2;
    await p.keyboard.type(String(prix8));
    await p.keyboard.press('Tab');
    await p.waitForTimeout(250);
    await p.keyboard.press('Escape');

    /* ---- 8. seuil au clic ---- */
    const seuilCol = await p.evaluate(() => Ext.ComponentQuery.query('createurmassifdetail')[0].down('#cmPanier').columns.filter((c) => c.dataIndex === 'seuil')[0].getItemId());
    const selSeuil = await p.evaluate(([i, col]) => { const g = Ext.ComponentQuery.query('createurmassifdetail')[0].down('#cmPanier'); g.getView().focusRow(i); return '#' + g.getView().getNode(i).id + ' td.x-grid-cell-' + col; }, [2, seuilCol]);
    await p.locator(selSeuil).scrollIntoViewIfNeeded();
    await p.click(selSeuil);
    await p.waitForTimeout(250);
    await p.keyboard.type('20');
    await p.keyboard.press('Enter');
    await p.waitForTimeout(250);
    e = await etat();
    ok('8. Seuil 20 saisi au clic ligne 3 ; les autres à 0 « désactivée »', e.lignes[2].seuil === 20 && e.lignes.filter((l, i) => i !== 2).every((l) => l.seuil === 0), e.lignes.map((l) => l.seuil).join(','));

    /* ---- 9. contenance a 1 : blocage ---- */
    await cliquerBouton('#cmBtnCreer');
    await p.waitForTimeout(600);
    e = await etat();
    ok('9. Contenance 1 : rien envoyé au serveur', requetes.controle === 0 && requetes.creer === 0, JSON.stringify(requetes));
    ok('9. Message avec le CIP et la désignation de la ligne en cause', e.message.includes(B[N - 1].cip) && e.message.includes(B[N - 1].nom), e.message);
    ok('9. Curseur sur la contenance à corriger, saisies gardées', e.edition && e.edition.rang === N - 1 && e.edition.champ === 'contenance'
      && e.lignes[2].seuil === 20 && e.lignes[8].prixVente === prix8 && e.lignes[3].contenance === 4, JSON.stringify(e.edition));

    /* ---- 10. correction sans Entree puis clic direct ; controle ; confirmation dans le bouton ; double clic ---- */
    await p.keyboard.press('Control+A');
    await p.keyboard.type('6');
    contenances[N - 1] = 6;
    let t = Date.now();
    await cliquerBouton('#cmBtnCreer');
    await p.waitForFunction(() => /fiche/.test(Ext.ComponentQuery.query('createurmassifdetail')[0].down('#cmBtnCreer').getText()) && /Créer \d+ fiche/.test(Ext.ComponentQuery.query('createurmassifdetail')[0].down('#cmBtnCreer').getText()), null, { timeout: 30000 }).catch(() => {});
    const dControle = Date.now() - t;
    e = await etat();
    ok('10. Dernière cellule prise sans Entrée (contenance 6)', e.lignes[N - 1].contenance === 6, JSON.stringify(e.lignes[N - 1]));
    ok('10. Contrôle (' + dControle + ' ms, plafond 5 s), puis « Créer ' + N + ' fiches ? » dans le bouton, aucune fenêtre',
      requetes.controle === 1 && requetes.creer === 0 && e.bouton === 'Créer ' + N + ' fiches ?' && dControle < 5000
      && (await p.locator('.x-message-box').filter({ visible: true }).count()) === 0, e.bouton + ' ' + e.message);
    ok('10. Toutes les lignes « Prêt » avec le prix du serveur', e.lignes.every((l) => l.etat === 'PRET'), e.lignes.map((l) => l.etat).join(','));
    await p.waitForTimeout(600);
    t = Date.now();
    await cliquerBouton('#cmBtnCreer', true);
    await p.waitForFunction(() => /créée/.test(Ext.ComponentQuery.query('createurmassifdetail')[0].down('#cmMessage').el.dom.textContent), null, { timeout: 60000 }).catch(() => {});
    const dCreation = Date.now() - t;
    await p.waitForTimeout(1000);
    e = await etat();
    ok('10. Double clic : une seule création (' + dCreation + ' ms, plafond 20 s)', requetes.creer === 1 && dCreation < 20000, JSON.stringify(requetes) + ' ' + e.message);
    ok('10. Toutes les lignes « Créé : CIP détail »', e.lignes.every((l, i) => l.etat === 'CREE' && l.libelle === 'Créé : ' + B[i].cip + 'D' && l.detailId), e.lignes.map((l) => l.libelle).join(' | '));

    /* ---- 11. rapprochement et bilan ---- */
    const ecarts = [];
    e.lignes.forEach((l, i) => {
      const b = B[i], c = contenances[i];
      const prix = i === 8 ? prix8 : propose(b.prix, c), seuil = i === 2 ? 20 : 0;
      const fiche = q("SELECT CONCAT_WS('|', int_CIP, str_NAME, int_PAF, int_PRICE, IFNULL(int_SEUILDETAIL, 'NULL'), lg_FAMILLE_PARENT_ID) FROM t_famille WHERE lg_FAMILLE_ID = '" + l.detailId + "'");
      const attendu = [b.cip + 'D', b.nom.replace(/\s+/g, ' ').trim() + ' DET', pafDetail(b.paf, c), prix, seuil, b.id].join('|');
      if (fiche !== attendu) { ecarts.push('fiche ' + (i + 1) + ' : ' + fiche + ' <> ' + attendu); }
      if (l.contenance !== c || l.pafDetail !== pafDetail(b.paf, c) || l.prixVente !== prix || l.seuil !== seuil) { ecarts.push('écran ' + (i + 1) + ' : ' + JSON.stringify(l)); }
      const parent = q("SELECT CONCAT_WS('|', bool_DECONDITIONNE_EXIST, int_NUMBERDETAIL) FROM t_famille WHERE lg_FAMILLE_ID = '" + b.id + "'");
      if (parent !== '1|' + c) { ecarts.push('boîte ' + (i + 1) + ' : ' + parent); }
      const lot = q("SELECT CONCAT_WS('|', g.etat, g.contenance, g.paf_detail, g.prix_final, g.prix_saisi, g.seuil) FROM t_detail_creation_ligne g JOIN t_detail_creation_lot l ON l.id = g.lot_id"
        + " WHERE l.statut = 'cree' AND l.dt_CREATED >= '" + DEBUT + "' AND g.lg_FAMILLE_DETAIL_ID = '" + l.detailId + "'");
      if (lot !== ['CREE', c, pafDetail(b.paf, c), prix, i === 8 ? 1 : 0, seuil].join('|')) { ecarts.push('historique ' + (i + 1) + ' : ' + lot); }
    });
    ok('11. Rapprochement écran = fiche détail = boîte = historique du lot (' + N + ' lignes)', ecarts.length === 0, ecarts.slice(0, 5).join(' ; '));
    const liste30 = await p.evaluate(async (cips) => {
      const r = [];
      for (const cip of cips) {
        const j = await (await fetch('../api/v1/produit-search/fiche?search_value=' + encodeURIComponent(cip) + '&start=0&limit=10')).json();
        const f = (j.results || []).filter((x) => x.int_CIP === cip)[0];
        r.push(f ? [f.int_PAF, f.int_PRICE, f.bool_DECONDITIONNE, f.int_NUMBER_AVAILABLE].join('|') : 'absent');
      }
      return r;
    }, B.map((b) => b.cip + 'D'));
    const ecartsListe = liste30.map((v, i) => [i + 1, v, [e.lignes[i].pafDetail, e.lignes[i].prixVente, 1, 0].join('|')]).filter((x) => x[1] !== x[2]).map((x) => x[0] + ' : ' + x[1] + ' <> ' + x[2]);
    ok('11. Rapprochement écran = liste des produits (recherche de fiche) : PA, PV, détail, stock 0', ecartsListe.length === 0, ecartsListe.slice(0, 5).join(' ; '));
    const d = detailsDe(B.map((b) => b.id));
    ok('11. Bilan : ' + N + ' fiches, ' + N + ' codes grossiste, ' + N + ' stocks à 0, aucun mouvement de plus',
      d.length === N && q('SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ' + liste(d)) === String(N)
      && q('SELECT COUNT(*) FROM t_famille_stock WHERE int_NUMBER_AVAILABLE = 0 AND lg_EMPLACEMENT_ID = \'1\' AND lg_FAMILLE_ID IN ' + liste(d)) === String(N)
      && mouvements(BOITES.concat(d)) === mvtAvant, d.length);
    ok('11. Un seul lot créé', q("SELECT COUNT(*) FROM t_detail_creation_lot WHERE statut = 'cree' AND id IN (" + (lotsDuTest().join(',') || '0') + ')') === '1');
    ok('11. Boîtes hors panier inchangées', reste(HORS) === resteHorsAvant);

    /* ---- 12. ergonomie a 1280×600 ---- */
    const ergo = await p.evaluate(() => {
      const o = Ext.ComponentQuery.query('createurmassifdetail')[0], g = o.down('#cmPanier'), v = g.getView();
      const b = o.down('#cmBtnCreer').getEl().dom.getBoundingClientRect();
      v.focusRow(v.getStore().getCount() - 1);
      const der = v.getNode(v.getStore().getCount() - 1).getBoundingClientRect(), corps = v.getEl().dom.getBoundingClientRect();
      return { bouton: b.bottom <= window.innerHeight && b.right <= window.innerWidth && b.width > 0, defile: v.getEl().dom.scrollHeight > v.getEl().dom.clientHeight,
        derniere: der.top >= corps.top - 1 && der.bottom <= corps.bottom + 1, hauteurPanier: Math.round(corps.height) };
    });
    ok('12. 1280×600 : bouton « Créer » visible, panier qui défile, dernière ligne atteinte', ergo.bouton && ergo.defile && ergo.derniere && ergo.hauteurPanier >= 120, JSON.stringify(ergo));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulement sans exception', false, err.stack);
  } finally {
    await sess.b.close();
    nettoyer(avant);
    ok('Nettoyage : boîtes remises à l\'identique, fiches, codes, stocks, traces et lots du test retirés', reste(BOITES) === resteAvant
      && detailsDe(BOITES).length === 0 && lotsDuTest().length === 0 && mouvements(BOITES) === mvtAvant);
    A.bilan();
  }
})();
