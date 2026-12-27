/* PLAN DU 27/12, POINT 6 : VENTES AVEC AVOIR.
 *
 *  A. avoir jamais negatif : quantite 2 -> 1 dans la grille de vente, puis prix ou quantite renvoyes avec l'ancienne
 *     quantite servie (2), comme une saisie faite avant le rechargement : base servi 1, avoir 0 (avant : 2 et -1) ;
 *  B. ticket de la vente (apercu, sans impression) : « EN AVOIR : x sur y » sous la seule ligne concernee ; nombre de
 *     tickets KEY_NOMBRE_TICKETS_AVOIR 2, 3, 1, 0 ; vente sans avoir : toujours un ticket, sans mention ; exemplaires
 *     identiques, net = base ;
 *  C. validation de l'avoir par l'ecran (« Liste des avoirs », Rappeler, Terminer) : le ticket est demande une fois
 *     pour la bonne vente ; son contenu (produits remis, quantites, total) = base ; un echec d'impression est annonce
 *     sans defaire la validation ; vente sans avoir valide : refus en clair ;
 *  D. bilan : le ticket ne change ni stock ni vente. Ventes retirees (marque ZZE2E / ZZAUDIT).
 */
const C = require('../ligne-comptant/commun');
const V = require('../outils/vues');
const { ok, q, exec, A } = C;
const CLE = 'KEY_NOMBRE_TICKETS_AVOIR';
const texte = (t) => t.blocs.map((b) => b.elements.map((e) => [e.a, e.b, e.c, e.d].filter((x) => x !== undefined && x !== null).join(' ')).join('\n')).join('\n');
const ligneBase = (v, f) => q(`SELECT CONCAT_WS('/', int_QUANTITY, int_QUANTITY_SERVED, int_AVOIR, int_PRICE_UNITAIR) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${v}' AND lg_FAMILLE_ID = '${f}'`);

(async () => {
  A.parametre('KEY_PRIX_REF_CAISSE', '0'); A.parametre('KEY_LIGNE_COMPTANT_VO', '1'); A.parametre('KEY_NOMBRE_TICKETS_VNO', '1');
  A.parametre(CLE, '2');
  const fixer = (v) => exec(`UPDATE t_parameters SET str_VALUE = '${v}' WHERE str_KEY = '${CLE}'`);
  const P = [C.produitSimple(110), C.produitSimple(111)];
  A.ouvrirCaisse();
  const sess = await C.connecterEtOuvrirVente();
  const { p, api, erreurs } = sess;
  const impressions = []; let echouer = false;
  await p.context().route((u) => /\/api\/v1\/vente\/ticket\//.test(u.href) && !/apercu|image/.test(u.href), (r) => { impressions.push(r.request().url()); return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(echouer ? { success: false, msg: 'imprimante introuvable' } : { success: true }) }); });
  try {
    /* ---------------- A ---------------- */
    await C.nouvelleVente(p);
    await C.taperArticle(p, C.cip(P[0])); await C.taperArticle(p, C.cip(P[1]));
    const va = await C.venteCourante(p); C.noterVente(va);
    const cellule = (cip, champ) => p.evaluate(([g, c, f]) => { const x = Ext.ComponentQuery.query(g)[0]; const r = x.getStore().findRecord('intCIP', c, 0, false, true, true); const col = x.headerCt.getGridColumns().filter((k) => k.dataIndex === f)[0]; const d = x.getView().getCell(r, col).dom; d.id = d.id || 'e2e-av-' + Math.random().toString(36).slice(2); return '#' + d.id; }, [C.GRILLE, cip, champ]);
    const qd = async (n) => { await p.click(await cellule(C.cip(P[0]), 'intQUANTITY')); await p.waitForTimeout(400); await p.keyboard.press('Control+A'); await p.keyboard.type(String(n)); const envoi = p.waitForRequest((r) => /\/vente\/update\/item/.test(r.url()), { timeout: 20000 }); await p.keyboard.press('Enter'); const r = await envoi; await (await r.response()).finished(); await p.waitForTimeout(1300); return r; };
    await qd(2);
    const env = await qd(1);
    ok('A. Quantité 2 → 1 par la grille : servi 1, avoir 0', /^1\/1\/0\//.test(ligneBase(va, P[0].id)), ligneBase(va, P[0].id));
    const corps = JSON.parse(env.postData());
    await qd(2);
    const url = env.url().replace(/^.*\/api\//, '../api/');
    await api(env.method(), url, Object.assign({}, corps, { qte: 1, qteServie: 2 }));
    ok('A. Ancien servi (2) renvoyé avec la quantité 1 : jamais plus servi que demandé, avoir jamais négatif', /^1\/1\/0\//.test(ligneBase(va, P[0].id)), ligneBase(va, P[0].id));
    await api(env.method(), url, Object.assign({}, corps, { qte: 3, qteServie: -1 }));
    ok('A. Servi négatif envoyé : jamais moins de 0 servi, avoir au plus égal à la demande', /^3\/0\/3\//.test(ligneBase(va, P[0].id)), ligneBase(va, P[0].id));
    await api(env.method(), url, Object.assign({}, corps, { qte: 5, qteServie: 3 }));
    ok('A. Avoir réel gardé : 5 demandés, 3 servis, 2 en avoir', /^5\/3\/2\//.test(ligneBase(va, P[0].id)), ligneBase(va, P[0].id));

    /* ---------------- B ---------------- */
    const vno = A.venteComptant(api);
    const cree = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: 'ZZAV', strLASTNAME: C.MARQUE + 'AV', strADRESSE: '', lgTYPECLIENTID: '6', consentSms: 'false' });
    const clientId = cree.data && cree.data.lgCLIENTID;
    const vendre = async (servi0) => {
      const v = await vno.ajouter(P[0], 3, null); await vno.ajouter(P[1], 2, v);
      /* comme a l'ecran : la ligne entre servie en entier, puis le servi est baisse */
      if (servi0 < 3) { await api('POST', '../api/v1/vente/update/item/vno', { itemId: q(`SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${v}' AND lg_FAMILLE_ID = '${P[0].id}'`), itemPu: P[0].pu, qte: 3, qteServie: servi0, produitId: P[0].id }); }
      await api('POST', '../api/v1/vente/update/client', { venteId: v, clientId });
      const data = await vno.net(v), m = data.montantNet;
      const c = { venteId: v, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '', userVendeurId: A.ADMIN, montantRecu: m, montantRemis: 0, montantPaye: m, totalRecap: m, partTP: 0, typeRegleId: '1', clientId, nom: '', commentaire: '', banque: '', lieux: '', marge: 0, data, reglements: [{ typeReglement: '1', montant: m, montantAttentu: m, montantVerse: m }] };
      const r = await api('POST', '../api/v1/vente/cloturer/vno', c);
      return { v, c, m, ok: r.success === true, r };
    };
    const enTete = (v) => q(`SELECT b_IS_AVOIR + 0 FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v}'`);
    const avec = await vendre(1), sans = await vendre(3);
    ok('B. Vente avec avoir (3 demandés, 1 servi) et vente sans avoir enregistrées', avec.ok && sans.ok && /^3\/1\/2\//.test(ligneBase(avec.v, P[0].id)) && /^3\/3\/0\//.test(ligneBase(sans.v, P[0].id)) && enTete(avec.v) === '1' && enTete(sans.v) === '0', [enTete(avec.v), ligneBase(avec.v, P[0].id), q(`SELECT GROUP_CONCAT(b_IS_AVOIR + 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${avec.v}'`), JSON.stringify(avec.r).slice(0, 200)].join(' '));
    const tickets = async (x) => (await api('POST', '../api/v1/vente/ticket/vno/apercu-cloture', x.c)).tickets || [];
    for (const [n, attendu] of [[2, 2], [3, 3], [1, 1], [0, 1]]) {
      fixer(n);
      const a = await tickets(avec), s = await tickets(sans);
      ok(`B. Paramètre ${n} : ${attendu} ticket(s) pour l'avoir, 1 sans avoir ; exemplaires identiques, net = base`, a.length === attendu && s.length === 1 && a.every((t) => C.lireTicket(t).net === avec.m && texte(t).replace(/\d\d:\d\d(:\d\d)?/g, '') === texte(a[0]).replace(/\d\d:\d\d(:\d\d)?/g, '')) && C.lireTicket(s[0]).net === sans.m, [a.length, s.length, a.map((t) => C.lireTicket(t).net), avec.m].join(' '));
    }
    fixer(2);
    const ta = await tickets(avec), ts = await tickets(sans);
    ok('B. « EN AVOIR : 2 sur 3 » une seule fois, sur la ligne concernée ; rien sur la vente sans avoir', ta.every((t) => (texte(t).match(/EN AVOIR/g) || []).length === 1 && /EN AVOIR : 2 sur 3/.test(texte(t))) && !/EN AVOIR/.test(texte(ts[0])), texte(ta[0] || { blocs: [] }).split('\n').filter((l) => /AVOIR/.test(l)).join('|'));

    /* assurance + ligne au comptant (deux ventes liees, ticket combine) : total demande atteint aussi */
    const TP = A.tiersPayant('AV', '1'); await A.clientAssure(api, 'AVL', [{ tp: TP, taux: 70 }]);
    await C.nouvelleVente(p); await C.passerEnAssurance(p); await C.choisirClient(p, C.MARQUE + ' AVL'); await C.saisirBon(p, 1, C.MARQUE + '-B-AVL');
    for (const x of P) { await C.taperArticle(p, C.cip(x)); }
    const vl = await C.venteCourante(p); C.noterVente(vl);
    await C.cocher(p, C.cip(P[1]));
    const envoiL = p.waitForRequest((r) => /\/vente\/cloturer\/assurance/.test(r.url()), { timeout: 120000 });
    const cl = await C.terminerVente(p, false), corpsL = Object.assign(JSON.parse((await envoiL).postData()), { venteId: vl });
    if (cl.venteLiee) { C.noterVente(cl.venteLiee); }
    const nbL = async () => ((await api('POST', '../api/v1/vente/ticket/vo/apercu-cloture', corpsL)).tickets || []).length;
    fixer(3); const sansA = await nbL();
    exec(`UPDATE t_preenregistrement_detail SET int_QUANTITY_SERVED = 0, int_AVOIR = int_QUANTITY, b_IS_AVOIR = 1 WHERE lg_PREENREGISTREMENT_ID = '${vl}'; UPDATE t_preenregistrement SET b_IS_AVOIR = 1 WHERE lg_PREENREGISTREMENT_ID = '${vl}'`);
    const nL = []; for (const n of [3, 4, 0]) { fixer(n); nL.push(await nbL()); }
    /* ticket unique (KEY_NOMBRE_TICKETS_VNO a 0) : recus + ticket combine = total demande, jamais un de plus */
    A.parametre('KEY_NOMBRE_TICKETS_VNO', '0'); fixer(3); const nU = await nbL(); A.parametre('KEY_NOMBRE_TICKETS_VNO', '1');
    ok('B. Vente liée en ticket unique : 3 tickets pour 3 demandés', nU === 3, nU);
    fixer(2);
    ok('B. Vente liée (organisme + ticket combiné) : 2 tickets sans avoir ; avec avoir 3, 4 puis 2 pour 3, 4 et 0 demandés', cl.success === true && !!cl.venteLiee && sansA === 2 && nL.join() === '3,4,2', sansA + ' ; ' + nL.join());

    /* ---------------- C ---------------- */
    const stock = () => q(`SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN ('${P[0].id}','${P[1].id}') AND lg_EMPLACEMENT_ID = '1'`);
    const imageTexte = (v) => p.evaluate(async (x) => { const r = await fetch('../api/v1/vente/ticket/avoir/' + x + '/image/texte?largeur=80'); return r.text(); }, v);
    const valider = async (v) => {
      /* menu « Liste des avoirs », ligne de la vente, icone « Rappeler avoir » */
      const pere = await V.menuParent(p, 'venteavoirmanager');
      await V.ouvrirMenu(p, pere, 'Liste des avoirs');
      await p.waitForFunction((x) => { const m = Ext.ComponentQuery.query('venteavoirmanager')[0]; const g = m && (m.is('gridpanel') ? m : m.down('gridpanel')); return g && !g.getStore().isLoading() && g.getStore().findExact('lgPREENREGISTREMENTID', x) >= 0; }, v, { timeout: 40000 });
      await p.waitForTimeout(600);
      const ic = await p.evaluate((x) => { const m = Ext.ComponentQuery.query('venteavoirmanager')[0]; const g = m.is('gridpanel') ? m : m.down('gridpanel'); const n = g.getView().getNode(g.getStore().findExact('lgPREENREGISTREMENTID', x)); const i = Array.from(n.querySelectorAll('.x-action-col-icon')).filter((k) => /appeler/.test(k.getAttribute('data-qtip') || ''))[0]; if (!i) { return null; } document.querySelectorAll('#e2e-rappel').forEach((k) => k.removeAttribute('id')); i.id = 'e2e-rappel'; return '#e2e-rappel'; }, v);
      if (!ic) { throw new Error('icône « Rappeler avoir » introuvable'); }
      await p.click(ic);
      await p.waitForFunction(() => Ext.ComponentQuery.query('doAvoir #btnCloture').length > 0 && Ext.ComponentQuery.query('doAvoir #venteGrid')[0].getStore().getCount() > 0, null, { timeout: 40000 });
      await p.waitForTimeout(1200);
      const avant = impressions.length;
      await V.cliquer(p, 'doAvoir #btnCloture');
      await p.waitForTimeout(3500);
      const msg = await V.texteMessage(p);
      const toast = await p.evaluate(() => Array.from(document.querySelectorAll('[class*=toast]')).map((e) => e.textContent).join(' '));
      if (await p.evaluate(() => Ext.MessageBox.isVisible())) { await p.keyboard.press('Enter'); await p.waitForTimeout(1200); }
      return { appels: impressions.slice(avant), msg, toast };
    };
    /* la vente de A est laissee : ecran de vente vide, plus de question « Quitter la vente en cours ? » */
    await C.nouvelleVente(p);
    const s0 = stock();
    const r1 = await valider(avec.v);
    ok('C. Avoir validé par l\'écran : ticket demandé une fois, pour cette vente', r1.appels.length === 1 && r1.appels[0].endsWith('/vente/ticket/avoir/' + avec.v), JSON.stringify(r1));
    ok('C. Base : avoir soldé, quantité remise gardée', q(`SELECT CONCAT_WS('/', b_IS_AVOIR, dt_CLOTURE_AVOIR IS NOT NULL) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${avec.v}'`) === '0/1' && q(`SELECT GROUP_CONCAT(IFNULL(int_AVOIR_INITIAL, 0) ORDER BY int_QUANTITY DESC) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${avec.v}'`) === '2,0', q(`SELECT GROUP_CONCAT(CONCAT_WS('/', int_AVOIR, IFNULL(int_AVOIR_INITIAL, 'N'))) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${avec.v}'`));
    const im = (await imageTexte(avec.v)).replace(/\\n/g, ' ').replace(/\s+/g, ' '), nomP = q(`SELECT UPPER(str_DESCRIPTION) FROM t_famille WHERE lg_FAMILLE_ID = '${P[0].id}'`), nomQ = q(`SELECT UPPER(str_DESCRIPTION) FROM t_famille WHERE lg_FAMILLE_ID = '${P[1].id}'`);
    const mots = (n) => n.replace(/\s+/g, ' ').slice(0, 12);
    ok('C. Ticket « Avoir validé » : seul le produit remis, quantité 2, total 2', /avoir valid/i.test(im) && im.includes(mots(nomP)) && !im.includes(mots(nomQ)) && /Total remis au client\s*:?\s*\D{0,12}2\b/.test(im), im.slice(0, 700));
    ok('C. Vente sans avoir validé : aucun ticket d\'avoir', /"success":false/.test(await imageTexte(sans.v)) && /Aucun avoir validé/.test(await imageTexte(sans.v)), (await imageTexte(sans.v)).slice(0, 150));
    echouer = true;
    const autre = await vendre(0);
    const r2 = await valider(autre.v);
    echouer = false;
    ok('C. Imprimante absente : l\'avoir reste validé, l\'utilisateur est prévenu', r2.appels.length === 1 && /Avoir validé, mais le ticket n'est pas sorti : imprimante introuvable/.test(r2.toast) && q(`SELECT dt_CLOTURE_AVOIR IS NOT NULL FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${autre.v}'`) === '1', JSON.stringify(r2));
    ok('D. Le ticket relu ne change rien : stock identique avant et après', stock() === (await imageTexte(avec.v), stock()), s0 + ' → ' + stock());
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/avoir-2712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close();
    A.nettoyer();
  }
  process.exit(A.bilan() ? 1 : 0);
})();
