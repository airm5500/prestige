/* CURSEUR PERDU SUR L'ECRAN DE VENTE, RACCOURCIS AFFICHES (retour du 05/12).
 *
 * Demande : quand le curseur n'est dans aucun champ (apres un clic sur le fond, une fenetre fermee...), Entree ramene le
 * curseur dans « Produit » ; un article scanne a ce moment (douchette : rafale rapide + Entree) est ajoute comme s'il
 * avait ete scanne dans « Produit » ; le scan d'un ticket de prevente garde la priorite ; les raccourcis sont affiches
 * dans les boutons.
 * Gestes reels au clavier et a la souris. A jouer dans les trois modes de VENTE_EFFET_CHARGEMENT (MODE=actuel, simple,
 * mieux ; mieux par defaut). Controles :
 *  R. raccourcis : etiquette dans TERMINER LA VENTE (Entree), AFFICHER NET A PAYER (Entree), CLOTURER LA PRE-VENTE (F2),
 *     Monnaie manquante (F7), zone de scan (F3) ; etiquettes entieres dans le bouton a 1280x600 ; l'etiquette survit au
 *     changement de texte du bouton ; F3 met bien le curseur dans la zone de scan ;
 *  1. curseur perdu, Entree : curseur dans « Produit », rien d'autre (aucun appel, aucune fenetre, aucun net demande) ;
 *  2. touche Entree tenue (repetition) : idem, un seul effet ;
 *  3. saisie lente a la main de chiffres (120 ms entre touches) puis Entree, curseur perdu : rien n'est ajoute ;
 *  4. CIP scanne curseur perdu (vente vide) : vente creee, une ligne de cet article, quantite 1, ecran = base ;
 *  5. second CIP scanne curseur perdu (vente en cours) : ajoute a la meme vente (deux lignes) ;
 *  6. code inconnu scanne curseur perdu : meme reponse que le meme code scanne dans « Produit », rien n'est ajoute ;
 *  7. fenetre ouverte : Entree lui revient (elle se ferme comme avant), rien d'autre ;
 *  8. Entree dans la grille (quantite modifiee) : la ligne prend la quantite, le curseur n'est pas vole ;
 *  9. Entree sur le bouton AFFICHER NET A PAYER (focus clavier) : le net est demande, comme avant ;
 * 10. Entree dans « Produit » vide : le net est demande, comme avant ;
 * 11. ticket de prevente scanne curseur perdu : la prevente est chargee (priorite au scan de ticket) ;
 * 12. bilan a la cloture de la vente 4-5 : statut, un reglement, stock = avant - quantite par article, rapprochement net
 *     affiche = base = reglement ;
 * 13. vente en depot : curseur perdu + Entree -> « Produit » ; code scanne curseur perdu = meme reponse qu'un scan dans
 *     « Produit » ;
 * 13b. vente en depot, ajout reel : depot d'essai choisi a la souris en haut de l'ecran ; CIP scanne curseur perdu
 *     (vente creee sur ce depot, ecran = base), temoin scanne dans « Produit », premier CIP rescanne curseur perdu
 *     (quantite 2) ; validation : un reglement, net affiche = base = reglement ; stock du depot - 2 et - 1, stock de
 *     l'officine inchange ;
 *  aucune erreur JavaScript. Jeu d'essai retire.
 *   MODE=simple BASE=http://localhost:11090/prestige PAYARA_DOMAINE=domain4 node src/test/e2e/vente/test-vente-curseur-perdu-0512.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;
const vues = L.vues;

const RECU = 'doventemanager #contenu #montantRecu';
const NET = 'doventemanager #contenu #montantNet';
const PREV = 'doventemanager #preventeSearchField';
const GRILLE = L.GRILLE;

const actif = (p) => p.evaluate(() => { const a = document.activeElement; return !a || a === document.body || a === document.documentElement ? 'FOND'
  : (a.id || a.tagName) + (a.name ? ':' + a.name : ''); });
const dansProduit = (p, ecran) => p.evaluate((s) => { const f = Ext.ComponentQuery.query(s)[0]; return !!(f && f.inputEl && document.activeElement === f.inputEl.dom); },
  (ecran || 'doventemanager') + ' #contenu [xtype=fieldcontainer] #produit');
const lignesBase = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, 'x', int_QUANTITY) ORDER BY lg_FAMILLE_ID), '') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const stock = (id) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${id}' AND lg_EMPLACEMENT_ID = '1'`));
const DEPOT = 'E2E-CPD-DEPOT', NOM_DEPOT = 'DEPOT E2E CURSEUR';
const stockDepot = (id) => Number(q(`SELECT IFNULL(SUM(int_NUMBER_AVAILABLE), 0) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${id}' AND lg_EMPLACEMENT_ID = '${DEPOT}'`));
function nettoyerDepot() {
  C.exec(`DELETE FROM hmvtproduit WHERE lg_EMPLACEMENT_ID = '${DEPOT}'; DELETE FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '${DEPOT}';`
    + ` DELETE FROM reference WHERE emplacement_id = '${DEPOT}'; DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}';`);
}

/* journal des appels et des fenetres, remis a zero a chaque cas */
async function espion(p) {
  await p.evaluate(() => {
    window.__vu = { msgs: [], appels: [] };
    if (window.__espion) { return; }
    window.__espion = true;
    const orig = Ext.MessageBox.show;
    Ext.MessageBox.show = function (cfg) { if (!(cfg && cfg.wait)) { window.__vu.msgs.push(String(cfg && cfg.msg || '').replace(/<[^>]+>/g, ' ').slice(0, 120)); } return orig.apply(this, arguments); };
    Ext.Ajax.on('beforerequest', (c, o) => { const u = String(o && o.url || ''); if (/\/vente\/|\/produit|famille|findone|douchette/i.test(u)) { window.__vu.appels.push(u.replace(/\?.*$/, '')); } });
  });
}
const lireVu = (p) => p.evaluate(() => { const v = window.__vu; window.__vu = { msgs: [], appels: [] }; return v; });

/* le curseur quitte tout champ : clic sur un fond non saisissable de l'ecran (barre du haut, a gauche) */
async function perdreCurseur(p, ecran) {
  const pt = await p.evaluate((e) => {
    const v = Ext.ComponentQuery.query(e)[0];
    const cands = [];
    const tb = v.getDockedItems ? v.getDockedItems('toolbar[dock=top]')[0] : null;
    if (tb) { cands.push(tb.getEl().dom); }
    cands.push(v.getEl().dom);
    for (const el of cands) {
      const r = el.getBoundingClientRect();
      for (let x = r.left + 3; x < r.right - 3; x += 7) {
        for (const y of [r.top + 3, r.top + r.height / 2, r.bottom - 3]) {
          const t = document.elementFromPoint(x, y);
          if (t && !t.closest('input,textarea,button,a,.x-btn,.x-grid,.x-grid-view,[tabindex],label,.x-form-trigger')) { return [x, y]; }
        }
      }
    }
    return null;
  }, ecran || 'doventemanager');
  if (!pt) { throw new Error('Aucun fond cliquable trouvé'); }
  await p.mouse.click(pt[0], pt[1]);
  await p.waitForTimeout(300);
  return actif(p);
}
/* douchette : rafale (5 ms entre caracteres) puis Entree */
async function douchette(p, texte) { await p.keyboard.type(texte, { delay: 5 }); await p.keyboard.press('Enter'); }
async function taper(p, sel, texte) { await vues.cliquer(p, sel); await p.keyboard.press('Control+A'); await p.keyboard.type(texte, { delay: 15 }); }

/* etiquette de raccourci d'un bouton : texte (attribut affiche par la feuille de style), entiere dans le bouton */
const etiquette = (p, requete) => p.evaluate((r) => {
  const b = Ext.ComponentQuery.query(r)[0];
  if (!b || !b.rendered) { return { present: false }; }
  const inner = b.btnInnerEl ? b.btnInnerEl.dom : null;
  const valeur = inner ? inner.getAttribute('data-raccourci') : null;
  const apres = inner ? getComputedStyle(inner, '::after').content : '';
  const boite = b.getEl().dom.getBoundingClientRect(), dedans = inner ? inner.getBoundingClientRect() : null;
  return { present: true, visible: b.isVisible(true), valeur, affiche: apres && apres !== 'none' && apres !== 'normal' ? apres.replace(/^"|"$/g, '') : '',
    entier: !!dedans && inner.scrollWidth <= inner.clientWidth + 1 && dedans.right <= boite.right + 1, texte: b.getText() };
}, requete);

(async () => {
  let sess;
  try {
    nettoyerDepot();
    C.ouvrirCaisse();
    const P = [0, 1, 2, 3].map((i) => L.produitSimple(120 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : quatre produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 4 && cips.every(Boolean), cips.join(','));
    /* depot d'extension d'essai : stocks differents d'un article a l'autre */
    const compte = q('SELECT lg_COMPTE_CLIENT_ID FROM t_compte_client LIMIT 1');
    C.exec("INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME,"
      + ` str_PHONE, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION) VALUES ('${DEPOT}', '${compte}', '${NOM_DEPOT}',`
      + " 'E2E', 'E2E', 'E2E', 'E2E', '0000000000', NOW(), NOW(), 'enable', '2', 0)");
    [[P[3], 30], [P[0], 17]].forEach(([x, n], i) => C.exec("INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, dt_CREATED,"
      + ` dt_UPDATED, lg_EMPLACEMENT_ID, str_STATUT, int_UG, VERSION) VALUES ('${DEPOT}-${i}', '${x.id}', ${n}, ${n}, NOW(), NOW(), '${DEPOT}', 'enable', 0, 0)`));
    const MODE = process.env.MODE || 'mieux';
    C.parametre('VENTE_EFFET_CHARGEMENT', MODE);
    console.log('VENTE_EFFET_CHARGEMENT = ' + MODE);
    const ADMIN_ID = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + require('../outils/poste').LOGIN + "'");
    sess = await C.connecter();
    const { p } = sess;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await L.nouvelleVente(p);
    await espion(p);

    /* ---- R. raccourcis affiches ---- */
    const T = 'doventemanager #contenu [xtype=toolbar] ';
    const eCloture = await etiquette(p, T + '#btnCloture'), eNet = await etiquette(p, T + '#netBtn');
    ok('R. « TERMINER LA VENTE » porte l\'étiquette « Entrée », entière à 1280×600', eCloture.valeur === 'Entrée' && eCloture.affiche === 'Entrée' && eCloture.entier, JSON.stringify(eCloture));
    ok('R. « AFFICHER NET A PAYER » porte l\'étiquette « Entrée », entière', eNet.valeur === 'Entrée' && eNet.affiche === 'Entrée' && eNet.entier, JSON.stringify(eNet));
    const ePrev = await p.evaluate((r) => { const b = Ext.ComponentQuery.query(r)[0]; return b && b.raccourci; }, T + '#btnClosePrevente');
    ok('R. « CLOTURER LA PRE-VENTE » déclare F2 (étiquette posée au rendu)', ePrev === 'F2', String(ePrev));
    const eTm = await p.evaluate(() => { const b = Ext.ComponentQuery.query('doventemanager #contenu #tmOuvrir')[0]; return b && b.raccourci; });
    ok('R. « Monnaie manquante » déclare F7', eTm === 'F7', String(eTm));
    const vide = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].emptyText, PREV);
    ok('R. zone de scan : « (F3) » dans son texte d\'invite', /\(F3\)/.test(vide), vide);
    /* l'etiquette survit au changement de texte du bouton (ticket monnaie : « Valider vente + ticket ... ») */
    const survit = await p.evaluate((r) => { const b = Ext.ComponentQuery.query(r)[0]; const t = b.getText(); b.setText('Valider vente + ticket 1 000 F');
      const v = b.btnInnerEl.dom.getAttribute('data-raccourci'); b.setText(t); return v; }, T + '#btnCloture');
    ok('R. l\'étiquette reste après un changement de texte du bouton', survit === 'Entrée', String(survit));
    await perdreCurseur(p);
    await p.keyboard.press('F3');
    await p.waitForTimeout(400);
    ok('R. F3 met le curseur dans la zone de scan', await p.evaluate((s) => document.activeElement === Ext.ComponentQuery.query(s)[0].inputEl.dom, PREV));
    await lireVu(p);

    /* ---- 1. curseur perdu + Entree ---- */
    let ou = await perdreCurseur(p);
    ok('1. Précondition : curseur hors de tout champ', ou === 'FOND', ou);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1200);
    let vu = await lireVu(p);
    ok('1. Entrée, curseur perdu : curseur dans « Produit », aucun appel, aucune fenêtre', await dansProduit(p) && vu.appels.length === 0 && vu.msgs.length === 0, JSON.stringify(vu) + ' ' + await actif(p));

    /* ---- 2. Entree tenue ---- */
    await perdreCurseur(p);
    await p.keyboard.down('Enter'); await p.keyboard.down('Enter'); await p.keyboard.down('Enter');
    await p.keyboard.up('Enter');
    await p.waitForTimeout(1200);
    vu = await lireVu(p);
    ok('2. Entrée tenue (répétition) : curseur dans « Produit », aucun net demandé, aucun appel', await dansProduit(p) && vu.appels.length === 0 && vu.msgs.length === 0, JSON.stringify(vu));

    /* ---- 3. saisie lente a la main ---- */
    await perdreCurseur(p);
    await p.keyboard.type(cips[0], { delay: 120 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1500);
    vu = await lireVu(p);
    ok('3. Chiffres tapés à la main (120 ms) puis Entrée, curseur perdu : rien d\'ajouté, curseur dans « Produit »',
      !(await L.venteCourante(p)) && vu.appels.length === 0 && await dansProduit(p), JSON.stringify(vu));

    /* ---- 4. CIP scanne curseur perdu, vente vide ---- */
    await perdreCurseur(p);
    await douchette(p, cips[0]);
    await p.waitForFunction(() => !!testextjs.app.getController('VenteCtr').current, null, { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(2500);
    const id = await L.venteCourante(p);
    L.noterVente(id);
    const ecran4 = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => r.get('lgFAMILLEID') + 'x' + r.get('intQUANTITY')).sort().join(','), GRILLE);
    ok('4. CIP scanné curseur perdu (vente vide) : vente créée, 1 ligne de l\'article, quantité 1, écran = base',
      !!id && lignesBase(id) === P[0].id + 'x1' && ecran4 === lignesBase(id), `${id} base ${id && lignesBase(id)} écran ${ecran4}`);

    /* ---- 5. second CIP scanne curseur perdu ---- */
    await perdreCurseur(p);
    await douchette(p, cips[1]);
    await p.waitForTimeout(3000);
    const attendu5 = [P[0].id + 'x1', P[1].id + 'x1'].sort().join(',');
    ok('5. Second CIP scanné curseur perdu : ajouté à la même vente (2 lignes)', (await L.venteCourante(p)) === id && lignesBase(id) === attendu5, lignesBase(id));

    /* sans vente aux cas 4-5 (ancien code), les cas 6 a 12 n'ont pas de sens : constat en echec, on va jusqu'au depot */
    if (!id) {
      ok('6-12. Non joués : aucune vente créée aux cas 4-5', false);
    } else {
    /* ---- 6. code inconnu ---- */
    await lireVu(p);
    await taper(p, L.CHAMP_PRODUIT, '');
    await douchette(p, '9999999999991');
    await p.waitForTimeout(2500);
    const dansChamp = await lireVu(p);
    const texteChamp = await vues.texteMessage(p);
    if (texteChamp) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(600); }
    await perdreCurseur(p);
    await douchette(p, '9999999999991');
    await p.waitForTimeout(2500);
    const perdu = await lireVu(p);
    const textePerdu = await vues.texteMessage(p);
    if (textePerdu) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(600); }
    ok('6. Code inconnu scanné curseur perdu : même réponse que dans « Produit », rien d\'ajouté',
      JSON.stringify(perdu.msgs) === JSON.stringify(dansChamp.msgs) && texteChamp === textePerdu
      && perdu.appels.filter((u) => /findone/.test(u)).join() === dansChamp.appels.filter((u) => /findone/.test(u)).join()
      && dansChamp.appels.some((u) => /findone\/9999999999991/.test(u)) && lignesBase(id) === attendu5,
      JSON.stringify({ champ: dansChamp, perdu }) + ' ' + lignesBase(id));

    /* ---- 7. fenetre ouverte : Entree lui revient ---- */
    await lireVu(p);
    await p.evaluate(() => { Ext.MessageBox.show({ title: 'Essai', msg: 'Fenêtre d\'essai', buttons: Ext.MessageBox.OK }); return null; });
    await p.waitForTimeout(500);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(800);
    const encore = await vues.texteMessage(p);
    vu = await lireVu(p);
    ok('7. Fenêtre ouverte : Entrée la ferme comme avant, aucun appel', !encore && vu.appels.length === 0, JSON.stringify({ encore, vu }));

    /* ---- 8. Entree dans la grille ---- */
    const r8 = await p.evaluate((g) => { const grille = Ext.ComponentQuery.query(g)[0]; const col = grille.headerCt.getGridColumns().find((c) => c.dataIndex === 'intQUANTITY');
      const n = grille.getView().getNode(0); const cel = n && n.querySelector('.x-grid-cell-' + col.id); const r = cel.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, GRILLE);
    /* ligne visee relevee AVANT la modification : la grille peut se retrier apres l'enregistrement */
    const premiere = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getAt(0).get('lgFAMILLEID'), GRILLE);
    await p.mouse.click(r8[0], r8[1]);
    await p.waitForTimeout(600);
    await p.keyboard.press('Control+A');
    await p.keyboard.type('3', { delay: 30 });
    const maj = p.waitForResponse((x) => /\/vente\/update\/item/.test(x.url()), { timeout: 30000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await maj;
    await p.waitForTimeout(2000);
    const ecran8 = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((r) => r.get('lgFAMILLEID') + 'x' + r.get('intQUANTITY')).sort().join(','), GRILLE);
    ok('8. Entrée dans la grille : la ligne prend la quantité 3 (écran = base)', lignesBase(id).split(',').includes(premiere + 'x3') && ecran8 === lignesBase(id), `${premiere} base ${lignesBase(id)} écran ${ecran8}`);
    if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); }
    await lireVu(p);

    /* ---- 9. Entree sur le bouton AFFICHER NET (focus clavier) ---- */
    await p.evaluate((r) => { Ext.ComponentQuery.query(r)[0].focus(); return null; }, T + '#netBtn');
    await p.waitForTimeout(300);
    const net9 = p.waitForResponse((x) => /\/vente\/net\//.test(x.url()), { timeout: 15000 }).then(() => true).catch(() => false);
    await p.keyboard.press('Enter');
    ok('9. Entrée sur le bouton « AFFICHER NET A PAYER » : le net est demandé comme avant', await net9);
    await p.waitForTimeout(1000);

    /* ---- 10. Entree dans Produit vide ---- */
    await taper(p, L.CHAMP_PRODUIT, '');
    const net10 = p.waitForResponse((x) => /\/vente\/net\//.test(x.url()), { timeout: 15000 }).then(() => true).catch(() => false);
    await p.keyboard.press('Enter');
    ok('10. Entrée dans « Produit » vide : le net est demandé comme avant', await net10);
    await p.waitForTimeout(1500);

    /* ---- 12. bilan a la cloture (vente 4-5, quantite 3 + 1) ---- */
    const avant = [stock(P[0].id), stock(P[1].id)];
    const qte = Object.fromEntries(lignesBase(id).split(',').map((x) => x.split('x')));
    await vues.cliquer(p, RECU);
    await p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr'); return c.netAmountToPay && !c.toRecalculate; }, null, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(500);
    const netAffiche = await p.evaluate((s) => Number(String(Ext.ComponentQuery.query(s)[0].getValue()).replace(/\D/g, '')), NET);
    await taper(p, RECU, String(netAffiche));
    await p.waitForTimeout(500);
    const clo = p.waitForResponse((x) => /\/vente\/cloturer/.test(x.url()), { timeout: 60000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await clo;
    await p.waitForTimeout(4000);
    if (await vues.texteMessage(p)) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(800); }
    const b = q(`SELECT CONCAT_WS('|', p.str_STATUT, p.int_PRICE, (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),
      (SELECT IFNULL(SUM(r.montant), 0) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`).split('|');
    ok('12. Bilan : vente close, un règlement ; rapprochement net affiché = base = règlement', b[0] === 'is_Closed' && b[2] === '1' && Number(b[1]) === netAffiche && Number(b[3]) === netAffiche,
      b.join('|') + ' / ' + netAffiche);
    const apres = [stock(P[0].id), stock(P[1].id)];
    ok('12. Stock = avant - quantité, par article', apres[0] === avant[0] - Number(qte[P[0].id]) && apres[1] === avant[1] - Number(qte[P[1].id]),
      `avant ${avant} après ${apres} qté ${JSON.stringify(qte)}`);

    }

    /* ---- 11. ticket de prevente scanne curseur perdu ---- */
    const api = (m, u, c2) => p.evaluate(([m2, u2, c3]) => new Promise((r) => Ext.Ajax.request({ url: u2, method: m2, jsonData: c3 || undefined,
      success: (x) => { try { r(JSON.parse(x.responseText)); } catch (e) { r({}); } }, failure: (x) => r({ success: false, status: x.status }) })), [m, u, c2]);
    const pu = Number(q(`SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '${P[2].id}'`));
    const add = await api('POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: P[2].id, itemPu: pu, qte: 2, qteServie: 2,
      devis: false, prevente: true, remiseId: '', userVendeurId: ADMIN_ID });
    const pv = add.data && add.data.lgPREENREGISTREMENTID;
    L.noterVente(pv);
    await api('PUT', '../api/v1/vente/terminerprevente/' + pv);
    const ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${pv}'`);
    await L.nouvelleVente(p);
    await espion(p);
    await perdreCurseur(p);
    await douchette(p, ref);
    await p.waitForFunction((v) => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID === v; }, pv, { timeout: 20000 }).catch(() => {});
    ok('11. Ticket de prévente scanné curseur perdu : la prévente est chargée', (await L.venteCourante(p)) === pv && lignesBase(pv) === P[2].id + 'x2', `${await L.venteCourante(p)} / ${pv}`);
    ok('Aucune erreur JavaScript (écran de vente)', sess.erreurs.length === 0, sess.erreurs.join(' | '));

    /* ---- 13. vente en depot ---- */
    const D = 'doventeendepot';
    const ouvert = await vues.ouvrirMenu(p, 'GESTION DES TIERS-PAYANTS', 'Gestion dépôts extensions').then(() => true)
      .catch(() => vues.ouvrirMenu(p, 'GESTION DES TIERS-PAYANTS', 'Gestion depots extensions').then(() => true).catch(() => false));
    const sortie = p.locator('#psv-choix-attente');
    if (await sortie.waitFor({ state: 'visible', timeout: 3000 }).then(() => true).catch(() => false)) { await sortie.click(); }
    const pret = ouvert && await p.waitForFunction((s) => Ext.ComponentQuery.query(s).some((x) => x.isVisible(true)), D + ' #contenu [xtype=fieldcontainer] #produit', { timeout: 60000 }).then(() => true).catch(() => false);
    if (!pret) {
      ok('13. Écran de vente en dépôt ouvert (champ « Produit » visible)', false, 'menu ' + ouvert);
    } else {
      await p.waitForTimeout(1500);
      await espion(p);
      ou = await perdreCurseur(p, D);
      await p.keyboard.press('Enter');
      await p.waitForTimeout(1000);
      vu = await lireVu(p);
      ok('13. Dépôt : curseur perdu + Entrée -> « Produit », aucun appel', ou === 'FOND' && await dansProduit(p, D) && vu.appels.length === 0, JSON.stringify({ ou, vu }));
      const ctr = 'VenteEnDepotCtr';
      const ventesAvant = await p.evaluate((c) => !!testextjs.app.getController(c).current, ctr);
      await taper(p, D + ' #contenu [xtype=fieldcontainer] #produit', '');
      await douchette(p, '9999999999991');
      await p.waitForTimeout(2500);
      const dChamp = await lireVu(p); const tChamp = await vues.texteMessage(p);
      if (tChamp) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(600); }
      await perdreCurseur(p, D);
      await douchette(p, '9999999999991');
      await p.waitForTimeout(2500);
      const dPerdu = await lireVu(p); const tPerdu = await vues.texteMessage(p);
      if (tPerdu) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(600); }
      ok('13. Dépôt : code scanné curseur perdu = même réponse qu\'un scan dans « Produit »',
        /* fenetre encore ouverte ou non : dans « Produit », la fenetre s'ouvre des la frappe et l'Entree de la douchette
         * la ferme ; curseur perdu, elle s'ouvre a l'Entree. Le message, lui, doit etre le meme. */
        JSON.stringify(dPerdu.msgs) === JSON.stringify(dChamp.msgs)
        && dPerdu.appels.filter((u) => /findone/.test(u)).join() === dChamp.appels.filter((u) => /findone/.test(u)).join()
        /* seuls les appels de recherche d'article comptent : la liste deroulante de « Produit » se recharge pendant la
         * frappe (vente/search sans article), selon le moment, et n'est pas le traitement du scan */
        && dChamp.msgs.length > 0,
        JSON.stringify({ dChamp, dPerdu, tChamp, tPerdu, ventesAvant }));

      /* ---- 13b. ajout reel en depot : depot d'essai choisi en haut de l'ecran, a la souris ---- */
      await vues.choisir(p, 'depotextension #depotEcran', NOM_DEPOT);
      const choisi = await p.waitForFunction((d) => testextjs.app.getController('VenteEnDepotCtr').depotIdDeVente() === d, DEPOT, { timeout: 15000 }).then(() => true).catch(() => false);
      ok('13b. Précondition : dépôt d\'essai choisi en haut de l\'écran, aucune vente en cours', choisi && !(await p.evaluate(() => !!testextjs.app.getController('VenteEnDepotCtr').current)));
      const venteD = () => p.evaluate(() => { const c = testextjs.app.getController('VenteEnDepotCtr').current; return c ? c.lgPREENREGISTREMENTID : null; });
      const GD = D + ' #contenu gridpanel';
      const ecranD = () => p.evaluate((g) => { const gr = Ext.ComponentQuery.query(g).find((x) => x.isVisible(true) && x.getStore().getCount() >= 0 && x.headerCt.getGridColumns().some((c) => c.dataIndex === 'intQUANTITY'));
        return gr ? gr.getStore().getRange().map((r) => r.get('lgFAMILLEID') + 'x' + r.get('intQUANTITY')).sort().join(',') : null; }, GD);
      const stocksD = () => [stockDepot(P[3].id), stockDepot(P[0].id), stock(P[3].id), stock(P[0].id)];
      const avantD = stocksD();
      await lireVu(p);
      /* scan curseur perdu, depot choisi, vente vide */
      await perdreCurseur(p, D);
      await douchette(p, cips[3]);
      await p.waitForFunction(() => !!testextjs.app.getController('VenteEnDepotCtr').current, null, { timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(2500);
      const idD = await venteD();
      L.noterVente(idD);
      const lieu = idD ? q(`SELECT IFNULL(lg_EMPLACEMENT_VENTE_ID, '?') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${idD}'`) : '';
      ok('13b. Dépôt : CIP scanné curseur perdu : vente créée sur le dépôt d\'essai, 1 ligne de l\'article, quantité 1, écran = base',
        !!idD && lieu === DEPOT && lignesBase(idD) === P[3].id + 'x1' && (await ecranD()) === lignesBase(idD), `${idD} lieu ${lieu} base ${idD && lignesBase(idD)} écran ${await ecranD()}`);
      /* temoin : scan dans « Produit », chemin habituel */
      await taper(p, D + ' #contenu [xtype=fieldcontainer] #produit', '');
      await douchette(p, cips[0]);
      await p.waitForTimeout(3000);
      if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(600); }
      /* le premier article rescanne curseur perdu : quantite 2 sur la meme ligne */
      await perdreCurseur(p, D);
      await douchette(p, cips[3]);
      await p.waitForTimeout(3000);
      const attenduD = [P[3].id + 'x2', P[0].id + 'x1'].sort().join(',');
      ok('13b. Dépôt : témoin scanné dans « Produit » puis premier CIP rescanné curseur perdu : même vente, quantités 2 et 1, écran = base',
        (await venteD()) === idD && lignesBase(idD) === attenduD && (await ecranD()) === attenduD, `${await venteD()} base ${lignesBase(idD)} écran ${await ecranD()}`);
      ok('13b. Dépôt : rien n\'est encore sorti des stocks avant la validation', JSON.stringify(stocksD()) === JSON.stringify(avantD), `${avantD} -> ${stocksD()}`);
      /* validation et bilan */
      const RECU_D = D + ' #contenu #montantRecu', NET_D = D + ' #contenu #montantNet';
      await vues.cliquer(p, RECU_D);
      await p.waitForFunction(() => { const c = testextjs.app.getController('VenteEnDepotCtr'); return c.netAmountToPay && !c.toRecalculate; }, null, { timeout: 15000 }).catch(() => {});
      await p.waitForTimeout(500);
      const netD = await p.evaluate((s) => Number(String(Ext.ComponentQuery.query(s)[0].getValue()).replace(/\D/g, '')), NET_D);
      await taper(p, RECU_D, String(netD));
      await p.waitForTimeout(500);
      const cloD = p.waitForResponse((x) => /\/vente\/cloturer/.test(x.url()), { timeout: 60000 }).catch(() => null);
      await p.keyboard.press('Enter');
      await cloD;
      await p.waitForTimeout(4000);
      if (await vues.texteMessage(p)) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(800); }
      const bD = q(`SELECT CONCAT_WS('|', p.str_STATUT, p.int_PRICE, (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),
        (SELECT IFNULL(SUM(r.montant), 0) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${idD}'`).split('|');
      ok('13b. Dépôt, bilan : vente close, un règlement ; rapprochement net affiché = base = règlement',
        bD[0] === 'is_Closed' && bD[2] === '1' && netD > 0 && Number(bD[1]) === netD && Number(bD[3]) === netD, bD.join('|') + ' / ' + netD);
      const apresD = stocksD();
      ok('13b. Dépôt, bilan : stock du dépôt = avant - quantité (2 et 1), stock de l\'officine inchangé',
        apresD[0] === avantD[0] - 2 && apresD[1] === avantD[1] - 1 && apresD[2] === avantD[2] && apresD[3] === avantD[3], `avant ${avantD} après ${apresD}`);
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || String(e));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    nettoyerDepot();
    ok('Dépôt d\'essai et son stock retirés', q(`SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}'`) === '0'
      && q(`SELECT COUNT(*) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '${DEPOT}'`) === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
