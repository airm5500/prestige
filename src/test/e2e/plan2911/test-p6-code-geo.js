/* PLAN DU 29/11, POINT 6 : liste des produits par code géo et codes géo uniques, par les vrais écrans.
 *  A. « Produits par code géo » : liste « Tri » (code géo rayon / code géo réserve / emplacement / nom, demande du
 *     29/11 : les deux codes géo) ; ordre affiché = ordre de la base pour les quatre tris, sur 6 produits d'essai aux
 *     codes, emplacements et noms variés (codes saisis dans le désordre, deux codes réserve identiques) ; le tri par
 *     défaut reste le code géo rayon. Tri et « Créer un inventaire » sur la ligne des filtres (une seule barre).
 *  B. « Créer un inventaire » : 1er clic = « Confirmer : inventaire de 6 produit(s) » dans le bouton, 2e clic =
 *     création ; bilan : UN inventaire, exactement les 6 produits du résultat (pas seulement la page), aucun stock
 *     touché ; un rechargement de la liste désarme le bouton.
 *  C. Fiche article > Modifier : un code géo rayon ou réserve déjà porté par un autre produit est refusé (casse et
 *     espaces ignorés), le message « déjà utilisé par CIP désignation » s'affiche sous le champ, la fenêtre reste
 *     ouverte et rien n'est enregistré ; un code libre est enregistré ; un doublon ancien inchangé ne bloque pas
 *     l'enregistrement des autres champs ; l'appel direct au serveur refuse aussi le code pris.
 *  Ergonomie à 1280×600, aucune fenêtre surgissante, aucune erreur JavaScript ; produits remis à l'identique.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const MOI = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${MOI}'`);
/* 6 produits stockes a l'emplacement, de 3 emplacements (zones) differents si possible, CIP a 7 chiffres */
const P = q(`SELECT x.id, x.cip, x.nom FROM (SELECT f.lg_FAMILLE_ID id, CAST(f.int_CIP AS CHAR) cip, TRIM(f.str_NAME) nom, f.lg_ZONE_GEO_ID z,
    ROW_NUMBER() OVER (PARTITION BY f.lg_ZONE_GEO_ID ORDER BY f.lg_FAMILLE_ID) rang FROM t_famille f
    JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.str_STATUT = 'enable'
    JOIN t_zone_geographique zg ON zg.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID
    WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.int_CIP REGEXP '^[0-9]{7}$'
      AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = f.int_CIP) = 1) x ORDER BY x.rang, x.z LIMIT 6`).split('\n').map((l) => l.split('\t'));
const GEO = ['E2EP6-B2', 'E2EP6-A1', 'E2EP6-C3', 'E2EP6-A2', 'E2EP6-B1', 'E2EP6-A3'];
const GEOR = ['E2EP6-R5', 'E2EP6-R1', 'E2EP6-R4', 'E2EP6-DUP', 'E2EP6-DUP', 'E2EP6-R2'];
const COLS = "CONCAT_WS('|', IFNULL(str_CODE_GEO_ARTICLE, '<NULL>'), IFNULL(str_CODE_GEO_ARTICLE_RESERVE, '<NULL>'), IFNULL(int_COLISAGE, '<NULL>'))";
const RESTE = "CONCAT_WS('|', str_NAME, int_CIP, int_PRICE, int_PAF, lg_ZONE_GEO_ID, IFNULL(int_SEUIL_MIN, ''), str_STATUT)";
const lire = (id, c) => q(`SELECT ${c || COLS} FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const ORIGINE = P.map((x) => lire(x[0]));
const RESTE_AVANT = P.map((x) => lire(x[0], RESTE));
const STOCK = () => q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '${EMPL}' AND lg_FAMILLE_ID IN (${P.map((x) => "'" + x[0] + "'").join(',')})`);
const sql = (v) => (v === '<NULL>' ? 'NULL' : "'" + v.replace(/'/g, "''") + "'");
const remettre = () => P.forEach((x, i) => { const o = ORIGINE[i].split('|');
  q(`UPDATE t_famille SET str_CODE_GEO_ARTICLE = ${sql(o[0])}, str_CODE_GEO_ARTICLE_RESERVE = ${sql(o[1])}, int_COLISAGE = ${o[2] === '<NULL>' ? 'NULL' : o[2]} WHERE lg_FAMILLE_ID = '${x[0]}'`); });
const ORDRES = {
  GEO: "COALESCE(NULLIF(f.str_CODE_GEO_ARTICLE, ''), 'ZZZZZZ'), z.str_LIBELLEE, f.str_NAME, f.lg_FAMILLE_ID",
  EMPLACEMENT: "COALESCE(NULLIF(z.str_LIBELLEE, ''), 'ZZZZZZ'), COALESCE(NULLIF(f.str_CODE_GEO_ARTICLE, ''), 'ZZZZZZ'), f.str_NAME, f.lg_FAMILLE_ID",
  GEO_RESERVE: "COALESCE(NULLIF(f.str_CODE_GEO_ARTICLE_RESERVE, ''), 'ZZZZZZ'), COALESCE(NULLIF(f.str_CODE_GEO_ARTICLE, ''), 'ZZZZZZ'), f.str_NAME, f.lg_FAMILLE_ID",
  NOM: 'f.str_NAME, f.lg_FAMILLE_ID' };
const ordreBase = (t) => q(`SELECT f.lg_FAMILLE_ID FROM t_famille f LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID
  WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.str_CODE_GEO_ARTICLE LIKE 'E2EP6-%' ORDER BY ${ORDRES[t]}`).split('\n');
let invId = null;

(async () => {
  let b = null;
  const err = [];
  try {
    ok('Jeu d\'essai : 6 produits stockés, de plusieurs emplacements', P.length === 6 && new Set(P.map((x) => lire(x[0], 'lg_ZONE_GEO_ID'))).size >= 2, JSON.stringify(P.map((x) => x[1])));
    P.forEach((x, i) => q(`UPDATE t_famille SET str_CODE_GEO_ARTICLE = '${GEO[i]}', str_CODE_GEO_ARTICLE_RESERVE = '${GEOR[i]}' WHERE lg_FAMILLE_ID = '${x[0]}'`));
    const stockAvant = STOCK();
    const invAvant = q('SELECT COUNT(*) FROM t_inventaire');

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'produitscodegeo', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    await V.ouvrirEcran(p, menu ? menu[0] : '', menu ? menu[1] : '', 'produitscodegeo');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('produitscodegeo')[0]; return g && g.down('#tri') && !g.getStore().isLoading(); }, null, { timeout: 30000 });
    const ecran = 'produitscodegeo';
    const attendre = () => p.waitForFunction(() => !Ext.ComponentQuery.query('produitscodegeo')[0].getStore().isLoading(), null, { timeout: 30000 });

    /* ergonomie */
    /* demande du 29/11 : une seule barre ; tri et inventaire sur la ligne des filtres, visibles (pas dans le menu « >> ») */
    const barre = await p.evaluate(() => { const g = Ext.ComponentQuery.query('produitscodegeo')[0], t = g.down('#barreFiltres'), tri = g.down('#tri'), inv = g.down('#btnInventaire'), r = g.down('#btnRechercher');
      const bt = t.el.getBox(), bg = g.el.getBox(), barres = g.getDockedItems('toolbar[dock="top"]').length;
      return { ancienne: !!g.down('#barreTri'), barres, memeBarre: tri.ownerCt === t && inv.ownerCt === t && r.ownerCt === t,
        dedans: [tri, inv, r].every((x) => x.el.getBox().right <= bt.right + 1 && x.el.getBox().left >= bt.left - 1) && bt.right <= bg.right + 1,
        uneLigne: Math.abs(tri.el.getBox().top - r.el.getBox().top) < 12 && Math.abs(inv.el.getBox().top - r.el.getBox().top) < 12,
        visibles: tri.isVisible(true) && inv.isVisible(true) && r.isVisible(true) && g.down('#btnExcel').isVisible(true) && g.down('#btnImprimer').isVisible(true),
        defaut: tri.getRawValue(), choix: tri.getStore().getRange().map((x) => x.get('l')), texte: inv.getText() }; });
    ok('Ergonomie 1280×600 : une seule barre ; « Tri » et « Créer un inventaire » sur la ligne des filtres, visibles ; tri par défaut « Code géo rayon »',
      !barre.ancienne && barre.barres === 1 && barre.memeBarre && barre.dedans && barre.uneLigne && barre.visibles && barre.defaut === 'Code géo rayon' && barre.texte === 'Créer un inventaire', JSON.stringify(barre));
    ok('Tri : les deux codes géo proposés (rayon et réserve), puis emplacement et nom',
      JSON.stringify(barre.choix) === JSON.stringify(['Code géo rayon', 'Code géo réserve', 'Emplacement', 'Nom du produit']), JSON.stringify(barre.choix));

    /* A. tris */
    await V.saisir(p, ecran + ' #codeGeo', 'E2EP6-');
    await V.cliquer(p, ecran + ' #btnRechercher');
    await attendre();
    const ordreEcran = () => p.evaluate(() => Ext.ComponentQuery.query('produitscodegeo')[0].getStore().getRange().map((r) => r.get('id')));
    for (const [t, libelle, choisir] of [['GEO', 'Code géo rayon (défaut)', false], ['GEO_RESERVE', 'Code géo réserve', true], ['EMPLACEMENT', 'Emplacement', true], ['NOM', 'Nom du produit', true], ['GEO', 'Code géo rayon', true]]) {
      if (choisir) {
        await V.choisir(p, ecran + ' #tri', libelle.replace(' (défaut)', ''));
        await attendre();
      }
      const e = await ordreEcran(), attendu = ordreBase(t);
      ok(`Tri « ${libelle} » : ordre affiché = ordre de la base (${e.length} produits)`, e.length === 6 && JSON.stringify(e) === JSON.stringify(attendu), JSON.stringify({ e, attendu }));
    }
    await V.choisir(p, ecran + ' #tri', 'Code géo réserve');
    await attendre();
    const parReserve = await p.evaluate(() => Ext.ComponentQuery.query('produitscodegeo')[0].getStore().getRange().map((r) => r.get('codeGeoReserve') + '|' + r.get('codeGeo')));
    const reserveAttendu = GEOR.map((r, i) => r + '|' + GEO[i]).sort();
    ok('Tri par code géo réserve : codes réserve croissants, ex aequo départagés par le code géo rayon', JSON.stringify(parReserve) === JSON.stringify(reserveAttendu), JSON.stringify(parReserve));
    await V.choisir(p, ecran + ' #tri', 'Code géo rayon');
    await attendre();
    const parGeo = await p.evaluate(() => Ext.ComponentQuery.query('produitscodegeo')[0].getStore().getRange().map((r) => r.get('codeGeo')));
    ok('Tri par code géo : codes croissants (saisis dans le désordre)', JSON.stringify(parGeo) === JSON.stringify([...GEO].sort()), JSON.stringify(parGeo));

    /* B. inventaire : confirmation dans le bouton, puis bilan */
    await V.cliquer(p, ecran + ' #btnInventaire');
    let texte = await p.evaluate(() => Ext.ComponentQuery.query('produitscodegeo')[0].down('#btnInventaire').getText());
    ok('1er clic : « Confirmer : 6 produit(s) », rien de créé', texte === 'Confirmer : 6 produit(s)' && q('SELECT COUNT(*) FROM t_inventaire') === invAvant, texte);
    const arme = await p.evaluate(() => { const g = Ext.ComponentQuery.query('produitscodegeo')[0], b = g.down('#btnInventaire'), t = g.down('#barreFiltres').el.getBox(), x = b.el.getBox();
      return { visible: b.isVisible(true), dedans: x.right <= t.right + 1 && x.left >= t.left - 1, excel: g.down('#btnExcel').isVisible(true), imprimer: g.down('#btnImprimer').isVisible(true) }; });
    ok('Bouton armé : toujours dans la barre, Excel et Imprimer aussi (rien dans le menu « >> »)', arme.visible && arme.dedans && arme.excel && arme.imprimer, JSON.stringify(arme));
    await V.cliquer(p, ecran + ' #btnRechercher');
    await attendre();
    texte = await p.evaluate(() => Ext.ComponentQuery.query('produitscodegeo')[0].down('#btnInventaire').getText());
    ok('Rechargement de la liste : le bouton est désarmé', texte === 'Créer un inventaire', texte);
    await V.cliquer(p, ecran + ' #btnInventaire');
    await V.cliquer(p, ecran + ' #btnInventaire');
    await p.waitForFunction(() => /Inventaire créé|refus|Échec/.test(Ext.ComponentQuery.query('produitscodegeo')[0].down('#btnInventaire').getText()), null, { timeout: 120000 });
    texte = await p.evaluate(() => Ext.ComponentQuery.query('produitscodegeo')[0].down('#btnInventaire').getText());
    ok('2e clic : « Inventaire créé : 6 produit(s) » dans le bouton', texte === 'Inventaire créé : 6 produit(s)', texte);
    const nouveaux = q(`SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE lg_USER_ID = '${MOI}' AND dt_CREATED >= NOW() - INTERVAL 5 MINUTE AND str_DESCRIPTION LIKE 'Inventaire issu des produits par code g%'`).split('\n').filter(Boolean);
    invId = nouveaux[0] || null;
    ok('Bilan : un seul inventaire de plus, décrit d\'après le filtre', nouveaux.length === 1 && Number(q('SELECT COUNT(*) FROM t_inventaire')) === Number(invAvant) + 1
      && /code géo rayon E2EP6-/.test(q(`SELECT str_DESCRIPTION FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${invId}'`)), nouveaux.join(','));
    const lignes = invId ? q(`SELECT lg_FAMILLE_ID FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${invId}' ORDER BY lg_FAMILLE_ID`).split('\n') : [];
    ok('Bilan : exactement les 6 produits du résultat, une ligne chacun', JSON.stringify(lignes) === JSON.stringify(P.map((x) => x[0]).sort()), JSON.stringify(lignes));
    ok('Bilan : aucun stock touché', STOCK() === stockAvant);

    /* C. unicite a la fiche article */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('famillemanager', 'Fiche Article', ''));
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager').length > 0 && !Ext.ComponentQuery.query('famillemanager')[0].getStore().isLoading(), null, { timeout: 30000 });
    const ouvrir = async (x) => {
      await p.evaluate((cip) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; g.fmField('rechecher').setValue(cip); g.onRechClick(); }, x[1]);
      await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; return !g.getStore().isLoading() && g.getStore().findExact('lg_FAMILLE_ID', id) >= 0; }, x[0], { timeout: 30000 });
      await p.evaluate((id) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; g.onEditClick(g, g.getStore().findExact('lg_FAMILLE_ID', id)); }, x[0]);
      await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.isVisible() && w.down('#str_CODE_GEO_ARTICLE'); }, null, { timeout: 30000 });
      await p.waitForTimeout(1200);
    };
    const enregistrer = async () => {
      /* apres un refus, le bouton dit « ✕ Code géo déjà utilisé » pendant 6 s, puis redevient « Enregistrer » */
      await p.waitForFunction(() => window.winModifArticleOuverte.query('button').some((x) => x.text === 'Enregistrer'), null, { timeout: 15000 });
      const id = await p.evaluate(() => window.winModifArticleOuverte.query('button').filter((x) => x.text === 'Enregistrer')[0].getEl().dom.id);
      await p.click('#' + id);
    };
    const fenetreOuverte = () => p.evaluate(() => !!window.winModifArticleOuverte && !window.winModifArticleOuverte.isDestroyed && window.winModifArticleOuverte.isVisible());
    const erreur = (champ) => p.evaluate((c) => { const f = window.winModifArticleOuverte.down('#' + c); const e = f.errorEl; const w = window.winModifArticleOuverte.el.getBox();
      if (!e || !e.isVisible()) { return null; } const bx = e.getBox(); return { t: e.dom.textContent, dedans: bx.top >= w.top && bx.bottom <= w.bottom + 1 && bx.right <= w.right + 1 }; }, champ);
    const attendreErreur = (champ) => p.waitForFunction((c) => { const f = window.winModifArticleOuverte && window.winModifArticleOuverte.down('#' + c); return f && f.errorEl && f.errorEl.isVisible() && f.errorEl.dom.textContent; }, champ, { timeout: 20000 }).catch(() => null);

    /* la fiche ouverte, visee par son titre : le composant « addfamille » (sans items, il ouvre sa propre fenetre,
     * depuis 2020) fait echouer toute requete « window <descendant> » */
    const FICHE = 'window[title^="Modification Article"]';
    /* clic dans la zone de saisie (et non au milieu du champ, ou tombe le message d'erreur affiche dessous) */
    const saisirFiche = async (champ, texte) => {
      const id = await p.evaluate(([r]) => Ext.ComponentQuery.query(r)[0].inputEl.dom.id, [FICHE + ' #' + champ]);
      await p.click('#' + id);
      await p.waitForTimeout(250); /* le champ selectionne son texte juste apres la prise du focus */
      await p.keyboard.press('Control+A');
      await p.keyboard.type(texte, { delay: 20 });
      await p.keyboard.press('Tab');
    };
    const A = P[0], B = P[1];
    await ouvrir(A);
    await saisirFiche('str_CODE_GEO_ARTICLE', ' ' + GEO[1].toLowerCase() + ' ');
    await enregistrer();
    await attendreErreur('str_CODE_GEO_ARTICLE');
    let e = await erreur('str_CODE_GEO_ARTICLE');
    ok(`Code géo rayon pris par ${B[1]} (casse et espaces différents) : refusé, message sous le champ`, e && e.t.indexOf('déjà utilisé par ' + B[1] + ' ' + B[2]) >= 0 && e.dedans, JSON.stringify(e));
    ok('Refus : la fenêtre reste ouverte, rien d\'enregistré, aucune fenêtre surgissante', await fenetreOuverte() && lire(A[0]) === `${GEO[0]}|${GEOR[0]}|${ORIGINE[0].split('|')[2]}` && lire(A[0], RESTE) === RESTE_AVANT[0]
      && await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())), lire(A[0]));
    await saisirFiche('str_CODE_GEO_ARTICLE', GEO[0]);
    await saisirFiche('str_CODE_GEO_ARTICLE_RESERVE', GEOR[2]);
    await enregistrer();
    await attendreErreur('str_CODE_GEO_ARTICLE_RESERVE');
    e = await erreur('str_CODE_GEO_ARTICLE_RESERVE');
    ok(`Code géo réserve pris par ${P[2][1]} : refusé, message sous le champ`, e && e.t.indexOf('Code géo réserve « ' + GEOR[2] + ' » déjà utilisé par ' + P[2][1] + ' ' + P[2][2]) >= 0, JSON.stringify(e));
    ok('Refus réserve : rien d\'enregistré', await fenetreOuverte() && lire(A[0]).startsWith(`${GEO[0]}|${GEOR[0]}|`));
    await saisirFiche('str_CODE_GEO_ARTICLE', 'E2EP6-Z9');
    await saisirFiche('str_CODE_GEO_ARTICLE_RESERVE', 'E2EP6-RZ');
    await enregistrer();
    await p.waitForFunction(() => !window.winModifArticleOuverte || window.winModifArticleOuverte.isDestroyed || !window.winModifArticleOuverte.isVisible(), null, { timeout: 30000 }).catch(() => null);
    await p.waitForTimeout(2000);
    ok('Codes libres : enregistrés, fenêtre fermée, reste de la fiche inchangé', !(await fenetreOuverte()) && lire(A[0]).startsWith('E2EP6-Z9|E2EP6-RZ|') && lire(A[0], RESTE) === RESTE_AVANT[0], lire(A[0]));

    /* doublon ancien inchange (P[3] et P[4] partagent E2EP6-DUP) : le colisage s'enregistre */
    await ouvrir(P[3]);
    await saisirFiche('int_COLISAGE', '7');
    await enregistrer();
    await p.waitForFunction(() => !window.winModifArticleOuverte || window.winModifArticleOuverte.isDestroyed || !window.winModifArticleOuverte.isVisible(), null, { timeout: 30000 }).catch(() => null);
    await p.waitForTimeout(2000);
    ok('Doublon ancien inchangé : pas de refus, colisage 7 enregistré, code gardé', !(await fenetreOuverte()) && lire(P[3][0]) === `${GEO[3]}|E2EP6-DUP|7`, lire(P[3][0]));

    /* le serveur refuse aussi (controle d'ecran contourne) */
    const direct = await p.evaluate(async (x) => { const r = await fetch('../api/v1/fichearticle/produit/update-lite-info', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: x.id, codeGeoArticle: x.geo, codeGeoReserve: null, colisage: null }) }); return r.json(); }, { id: P[5][0], geo: GEO[4] });
    ok('Appel direct au serveur : code pris non enregistré, conflit rendu', lire(P[5][0]).startsWith(GEO[5] + '|') && direct.success === false && direct.conflits.length === 1, JSON.stringify(direct));

    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    try {
      if (invId) { q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${invId}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${invId}'`); }
      remettre();
    } catch (x) { ok('Nettoyage', false, x.message); }
    ok('Produits remis à l\'identique, inventaire d\'essai retiré', P.every((x, i) => lire(x[0]) === ORIGINE[i] && lire(x[0], RESTE) === RESTE_AVANT[i])
      && (!invId || q(`SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${invId}'`) === '0'));
    if (b) { await b.close(); }
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
