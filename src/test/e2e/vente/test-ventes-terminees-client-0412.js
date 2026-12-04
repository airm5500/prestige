/* « VENTE TERMINEES » : COLONNE « CLIENT » (demande du 04/12, suite du point 4 : le client associe a une vente au
 * comptant n'etait visible que sur le ticket et dans l'historique du client ; la liste le recevait sans l'afficher).
 *
 * Jeu d'essai, par l'API de l'ecran de vente (memes appels que les boutons), quatre ventes du jour aux montants differents :
 *   V0 : comptant, 1 article, sans client ;
 *   V1 : comptant, 2 articles, client standard au nom court ;
 *   V2 : comptant, 3 articles, client standard au nom long avec « & » et « < > » (coupe et encodage) ;
 *   V3 : assurance (tiers-payant d'essai 70 %), 1 article, client assure.
 * Ecran ouvert par le menu (SERVICE CLIENT -> Vente terminees), periode du jour, puis :
 * RAPPROCHEMENT, ligne par ligne : case « Client » = nom du client en base (prenom + nom de t_client, par
 *   lg_CLIENT_ID de la vente) = clientFullName de la liste ; infobulle = nom entier ; V0 : case vide, sans infobulle ;
 *   reference et montant de la ligne = base. Toutes les autres lignes affichees : case = donnee de la liste (aucun nom
 *   relu en base ni ecrit dans le journal pour ces lignes).
 * EXPORT EXCEL (bouton de l'ecran, memes filtres) : colonne « Client » de chaque vente = ecran = base, une ligne par vente.
 * PRESENTATION : colonne entre « Type.Vente » et « Montant » ; nom long coupe (points de suspension), « & » et
 *   « <FILS> » ecrits tels quels (aucune balise interpretee).
 * ERGONOMIE de l'ecran complet a 1280 x 600, 1366 x 768 et 1920 x 1080, sur 60 jours : pas de defilement horizontal,
 *   colonne d'actions entiere, molette jusqu'a la derniere ligne, page suivante puis precedente par les boutons de la
 *   barre du bas (visibles, non recouverts : ce sont eux qui recoivent le clic), cases « Client » relues apres chaque page.
 * Jeu d'essai retire par A.nettoyer() (ventes, clients ZZAUDIT, tiers-payant, stock, caisse).
 *   BASE=http://localhost:15090/prestige node src/test/e2e/vente/test-ventes-terminees-client-0412.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const V = require('../outils/vues');
const { ok, q } = A;

const libelle = (composant, defaut) => q(`SELECT str_DESCRIPTION FROM t_sous_menu WHERE str_COMPOSANT = '${composant}' AND str_Status = 'enable' LIMIT 1`) || defaut;
const nomEnBase = (venteId) => q(`SELECT IFNULL(CONCAT(c.str_FIRST_NAME, ' ', c.str_LAST_NAME), '') FROM t_preenregistrement p LEFT JOIN t_client c ON c.lg_CLIENT_ID = p.lg_CLIENT_ID`
  + ` WHERE p.lg_PREENREGISTREMENT_ID = '${venteId}'`).trim();
const jour = (decalage) => q(`SELECT DATE_FORMAT(CURDATE() - INTERVAL ${decalage} DAY, '%d/%m/%Y')`);

/* lignes affichees : par vente, cases lues dans le DOM et donnee de la liste */
const lireGrille = (p) => p.evaluate(() => {
  const g = Ext.ComponentQuery.query('ventemanager gridpanel').find((x) => x.isVisible(true));
  if (!g) { return null; }
  const v = g.getView(), cols = g.headerCt.getGridColumns().filter((c) => !c.hidden);
  const col = g.down('#colClient');
  const lignes = [];
  g.getStore().each((r) => {
    const n = v.getNode(r);
    const td = n && col ? n.querySelector('.x-grid-cell-colClient') : null;
    const inner = td ? td.querySelector('.x-grid-cell-inner') : null;
    lignes.push({ id: r.get('lgPREENREGISTREMENTID'), ref: r.get('strREF'), montant: r.get('intPRICE'), donnee: Ext.String.trim(r.get('clientFullName') || ''),
      texte: inner ? inner.textContent.trim() : null, qtip: td ? td.getAttribute('data-qtip') : null, balises: inner ? inner.children.length : null,
      ellipse: inner ? getComputedStyle(inner).textOverflow : null, coupe: inner ? inner.scrollWidth > inner.clientWidth : null });
  });
  const tb = g.down('pagingtoolbar');
  return { entetes: cols.map((c) => (c.text || '').replace(/&#160;/g, '').trim()), largeurClient: col ? col.getWidth() : null, lignes,
    page: tb ? tb.getPageData() : null };
});

/* le bouton recoit-il le clic a son centre ? (visible dans la fenetre et non recouvert) */
const cliquable = (p, requete) => p.evaluate((r) => {
  const c = Ext.ComponentQuery.query(r).find((x) => x.isVisible(true));
  if (!c) { return { present: false }; }
  const b = c.el.dom.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  const dessus = document.elementFromPoint(x, y);
  return { present: true, dansFenetre: b.top >= 0 && b.bottom <= window.innerHeight && b.left >= 0 && b.right <= window.innerWidth,
    nonRecouvert: !!dessus && c.el.dom.contains(dessus), actif: !c.isDisabled() };
}, requete);

const attendreChargement = (p) => p.waitForFunction(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel').find((x) => x.isVisible(true));
  return g && !g.getStore().isLoading(); }, null, { timeout: 60000 });

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const P = [L.produitSimple(45), L.produitSimple(46)];
    sess = await A.connecter();
    const { p, api } = sess;
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    const s = Date.now().toString().slice(-6);
    const clients = [];
    for (const [nom, prenom, tel] of [['ZZVT' + s, A.MARQUE + 'COURT', '0741' + s],
      ['ZZVT' + s + ' DE LA FONTAINE-MONTMORENCY & <FILS>', A.MARQUE + 'NOMTRESLONGPOURLACOLONNECLIENT', '0542' + s]]) {
      const r = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: nom, strLASTNAME: prenom, strADRESSE: tel, lgTYPECLIENTID: '6' });
      clients.push({ id: r.data && r.data.lgCLIENTID, nom: nom + ' ' + prenom });
    }
    ok('Précondition : deux clients standard d\'essai créés', clients.every((c) => !!c.id), JSON.stringify(clients.map((c) => c.id)));
    const TP = A.tiersPayant('VT0412', '1');
    const assure = await A.clientAssure(api, 'VT0412', [{ tp: TP, taux: 70 }]);
    const tps = [{ lien: assure.lien(TP), taux: 70, bon: 'ZZVT' + s }];

    const VC = A.venteComptant(api), VA = A.venteAssurance(api);
    const ventes = [];
    ventes.push({ cas: 'V0 sans client', id: await VC.vendre(P[0], 1), attendu: '' });
    ventes.push({ cas: 'V1 client court', id: await VC.vendre(P[0], 2, { clientId: clients[0].id }), attendu: clients[0].nom });
    ventes.push({ cas: 'V2 client long', id: await VC.vendre(P[1], 3, { clientId: clients[1].id }), attendu: clients[1].nom });
    ventes.push({ cas: 'V3 assurance', id: (await VA.vendre(assure, tps, P[1], 1)).v, attendu: null });
    ok('Jeu d\'essai : quatre ventes clôturées', ventes.every((v) => !!v.id), JSON.stringify(ventes.map((v) => v.id)));
    /* le client en base de chaque vente, tel que la vente l'a enregistre (V3 : le client assure) */
    for (const v of ventes) { v.base = nomEnBase(v.id); }
    ok('Base : V0 sans client, V1 et V2 portent leur client standard, V3 son client assuré',
      ventes[0].base === '' && ventes[1].base === clients[0].nom && ventes[2].base === clients[1].nom && ventes[3].base === 'ESSAI ' + A.MARQUE + ' VT0412',
      JSON.stringify(ventes.map((v) => v.cas + ' = ' + v.base)));

    /* ecran par le menu, periode du jour */
    await p.setViewportSize({ width: 1366, height: 768 });
    await V.ouvrirMenu(p, 'SERVICE CLIENT', libelle('ventemanager', 'Vente terminées'));
    await p.waitForFunction(() => Ext.ComponentQuery.query('ventemanager').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await attendreChargement(p);
    await V.saisirPeriode(p, 'ventemanager #dtEnd', jour(0), jour(0));
    await V.cliquer(p, 'ventemanager #rechercher');
    await p.waitForTimeout(300);
    await attendreChargement(p);
    let g = await lireGrille(p);
    ok('Colonne « Client » entre « Type.Vente » et « Montant »', g && g.entetes.indexOf('Client') === g.entetes.indexOf('Type.Vente') + 1
      && g.entetes.indexOf('Montant') === g.entetes.indexOf('Client') + 1, g && g.entetes.join(' | '));
    for (const v of ventes) {
      const l = g && g.lignes.find((x) => x.id === v.id);
      const ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v.id}'`);
      const montant = q(`SELECT CAST(int_PRICE AS SIGNED) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v.id}'`);
      if (!l) { ok(v.cas + ' : ligne affichée', false, 'absente de la page 1 du jour'); continue; }
      ok(v.cas + ' : référence et montant de la ligne = base', l.ref === ref && String(l.montant) === montant, `${l.ref}/${l.montant} - base ${ref}/${montant}`);
      ok(v.cas + ' : case « Client » = base = liste', l.texte === v.base && l.donnee === v.base, JSON.stringify({ ecran: l.texte, liste: l.donnee, base: v.base }));
      if (v.base) {
        ok(v.cas + ' : infobulle = nom entier', l.qtip === Ext_encode(v.base), JSON.stringify({ qtip: l.qtip }));
      } else {
        ok(v.cas + ' : case vide, sans infobulle', l.texte === '' && !l.qtip, JSON.stringify({ texte: l.texte, qtip: l.qtip }));
      }
    }
    const l2 = g && g.lignes.find((x) => x.id === ventes[2].id);
    ok('V2 : « & » et « <FILS> » écrits tels quels, aucune balise dans la case', !!l2 && l2.balises === 0 && l2.texte.indexOf('& <FILS>') > 0, l2 && JSON.stringify({ b: l2.balises }));
    const autres = (g ? g.lignes : []).filter((x) => !ventes.some((v) => v.id === x.id));
    ok('Autres lignes du jour : case « Client » = donnée de la liste', autres.every((x) => x.texte === x.donnee), autres.length + ' ligne(s), écarts : '
      + autres.filter((x) => x.texte !== x.donnee).length);

    /* export Excel par le bouton de l'ecran (memes filtres) : colonne « Client » = ecran = base, vente par vente */
    await p.evaluate(() => { Ext.ComponentQuery.query('ventemanager #exporterExcel')[0].btnEl.dom.setAttribute('data-e2e', 'xls'); });
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('[data-e2e=xls]')]);
    const xls = require('child_process').execFileSync('python3', ['-c', "import sys,xlrd;s=xlrd.open_workbook(sys.argv[1]).sheet_by_index(0);"
      + "print('\\n'.join('\\t'.join(str(c.value) for c in s.row(r)) for r in range(s.nrows)))", await dl.path()], { encoding: 'utf8' }).split(/\r?\n/);
    const entXls = (xls.find((l) => l.indexOf('Reference') === 0) || '').split('\t');
    const iRef = entXls.indexOf('Reference'), iCli = entXls.indexOf('Client');
    ok('Export Excel : colonne « Client » en en-tête', iRef === 0 && iCli > 0, entXls.join(' | '));
    for (const v of ventes) {
      const ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v.id}'`);
      const lignesXls = xls.map((l) => l.split('\t')).filter((c) => c[iRef] === ref);
      const ecran = (g.lignes.find((x) => x.id === v.id) || {}).texte;
      ok(v.cas + ' : export Excel, une ligne, client = écran = base', lignesXls.length === 1 && lignesXls[0][iCli] === v.base && ecran === v.base,
        JSON.stringify({ lignes: lignesXls.length, export: lignesXls[0] && lignesXls[0][iCli], ecran, base: v.base }));
    }

    /* ergonomie de l'ecran complet, sur 60 jours (plusieurs pages) */
    await V.saisirPeriode(p, 'ventemanager #dtEnd', jour(60), jour(0));
    await V.cliquer(p, 'ventemanager #rechercher');
    await p.waitForTimeout(300);
    await attendreChargement(p);
    for (const [lg, ht] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      const t = `${lg}×${ht}`;
      await p.setViewportSize({ width: lg, height: ht });
      await p.waitForTimeout(700);
      const mise = await p.evaluate(() => {
        const g = Ext.ComponentQuery.query('ventemanager gridpanel').find((x) => x.isVisible(true));
        const body = g.getView().getEl().dom, act = g.down('#actionsVente'), col = g.down('#colClient');
        return { debord: body.scrollWidth - body.clientWidth, actions: act.getEl().getBox().right <= g.getEl().getBox().right + 1,
          client: col.getWidth(), ref: g.headerCt.getGridColumns()[0].getWidth() };
      });
      ok(`${t} : pas de défilement horizontal, actions entières, colonne Client ≥ 70 px`, mise.debord <= 0 && mise.actions && mise.client >= 70, JSON.stringify(mise));
      /* molette jusqu'a la derniere ligne */
      const boite = await p.evaluate(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel').find((x) => x.isVisible(true));
        const b = g.getView().getEl().dom.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + Math.min(40, b.height / 2) }; });
      await p.mouse.move(boite.x, boite.y);
      for (let i = 0; i < 15; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(60); }
      const fin = await p.evaluate(() => {
        const g = Ext.ComponentQuery.query('ventemanager gridpanel').find((x) => x.isVisible(true));
        const v = g.getView(), n = v.getNodes(), der = n[n.length - 1];
        if (!der) { return { lignes: 0 }; }
        const b = der.getBoundingClientRect(), vb = v.getEl().dom.getBoundingClientRect();
        const dessus = document.elementFromPoint(b.left + 20, b.top + b.height / 2);
        return { lignes: n.length, visible: b.bottom <= vb.bottom + 1 && b.top >= vb.top - 1 && b.bottom <= window.innerHeight, atteinte: !!dessus && der.contains(dessus) };
      });
      ok(`${t} : molette jusqu'à la dernière ligne, visible et atteinte`, fin.lignes > 0 && fin.visible && fin.atteinte, JSON.stringify(fin));
      g = await lireGrille(p);
      const total = g.page ? g.page.total : 0;
      if (total > 15) {
        const suivant = await cliquable(p, 'ventemanager pagingtoolbar #next');
        ok(`${t} : « page suivante » visible, non recouverte, active`, suivant.present && suivant.dansFenetre && suivant.nonRecouvert && suivant.actif, JSON.stringify(suivant));
        await V.cliquer(p, 'ventemanager pagingtoolbar #next');
        await p.waitForTimeout(300); await attendreChargement(p);
        const g2 = await lireGrille(p);
        ok(`${t} : page 2 affichée, cases « Client » = liste`, g2.page.currentPage === 2 && g2.lignes.length > 0 && g2.lignes.every((x) => x.texte === x.donnee),
          JSON.stringify({ page: g2.page.currentPage, lignes: g2.lignes.length, ecarts: g2.lignes.filter((x) => x.texte !== x.donnee).length }));
        const prec = await cliquable(p, 'ventemanager pagingtoolbar #prev');
        ok(`${t} : « page précédente » visible, non recouverte, active`, prec.present && prec.dansFenetre && prec.nonRecouvert && prec.actif, JSON.stringify(prec));
        await V.cliquer(p, 'ventemanager pagingtoolbar #prev');
        await p.waitForTimeout(300); await attendreChargement(p);
      } else {
        ok(`${t} : plus d'une page sur 60 jours (pagination jouée)`, false, 'total ' + total);
      }
      const g1 = await lireGrille(p);
      ok(`${t} : retour page 1, cases « Client » = liste`, g1.page.currentPage === 1 && g1.lignes.length > 0 && g1.lignes.every((x) => x.texte === x.donnee),
        JSON.stringify({ page: g1.page.currentPage, lignes: g1.lignes.length, ecarts: g1.lignes.filter((x) => x.texte !== x.donnee).length }));
    }
    /* sur 60 jours la page 1 n'est pas forcement celle des ventes du jour : nom long relu sur la periode du jour */
    await V.saisirPeriode(p, 'ventemanager #dtEnd', jour(0), jour(0));
    await V.cliquer(p, 'ventemanager #rechercher');
    await p.waitForTimeout(300);
    await attendreChargement(p);
    for (const [lg, ht] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: lg, height: ht });
      await p.waitForTimeout(700);
      const g1 = await lireGrille(p);
      const v2 = g1.lignes.find((x) => x.id === ventes[2].id);
      ok(`${lg}×${ht} : V2 et son client relus, nom long coupé proprement (points de suspension)`, !!v2 && v2.texte === ventes[2].base
        && v2.ellipse === 'ellipsis' && v2.coupe, v2 ? JSON.stringify({ ellipse: v2.ellipse, coupe: v2.coupe }) : 'V2 absente');
      await p.screenshot({ path: (process.env.E2E_TMP || A.ENV_E2E.TMP) + `/ventes-terminees-client-${lg}.png` }).catch(() => {});
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();

/* infobulle attendue : le nom encode une fois pour l'attribut (ExtJS l'affiche en HTML) */
function Ext_encode(t) { return t.replace(/&/g, '&amp;').replace(/>/g, '&gt;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }
