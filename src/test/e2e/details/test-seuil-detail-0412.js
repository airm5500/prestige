/* GESTION DES DETAILS, LOT 1 (04/12/2026) : SEUIL DE SUGGESTION DE DECONDITIONNEMENT SUR LA FICHE DETAIL.
 *
 * Decisions de l'utilisateur (04/12) : pas de droit propre pour le seuil (« juste creation en serie ») ; bornes
 * proposees acceptees (seuil de 0 a 100 000 unites de detail). Le seuil est porte par la fiche du produit detail
 * (t_famille.int_SEUILDETAIL), 0 ou jamais renseigne : « 0 — Suggestion désactivée ».
 *
 * Par les ecrans, a 1280×600 (compte de test ; le produit detail choisi est remis a l'identique a la fin) :
 *  1. Fiche article > recherche du CIP d'un detail > « Modifier » : champ « Seuil sugg. détail » visible, a 0, avec
 *     « 0 — Suggestion désactivée » ; sur la fiche de sa BOITE, le champ n'apparait pas ;
 *  2. taper 20, « Enregistrer » : 20 en base ; reouverture : 20 reaffiche ;
 *  3. rapprochement : Details > « Liste des Produits détaillés », recherche du CIP : colonne « Seuil sugg. détail » = 20
 *     (visible sans defilement) ; « Historique de la fiche » : une ligne « Seuil de suggestion détail : 0 — Suggestion
 *     désactivée → 20 » ; base = ecran = API de la liste ;
 *  4. refus du serveur (appel direct) : -1, 2.5, « dix », 100001 -> message, rien d'ecrit (la borne 100 000 est verifiee par SeuilDetailCoherenceTest) ;
 *  5. remise a 0 par l'ecran : « 0 — désactivée » dans la liste, trace 20 → 0 ;
 *  bilan avant / apres : seule int_SEUILDETAIL a bouge sur la fiche (la quantite detail de la fiche detail n'est plus
 *  remise a 0 par « Enregistrer », defaut constate le 04/12 sur l'ancien code) ; aucun stock, aucun mouvement (hmvtproduit,
 *  t_mouvement, t_mouvement_snapshot, t_deconditionnement) pour la boite ni pour le detail ; exactement une trace de
 *  fiche par enregistrement qui change le seuil, aucune pour un enregistrement qui ne le change pas.
 * Lancement seul : node src/test/e2e/details/test-seuil-detail-0412.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const LIBELLE = 'Seuil de suggestion détail';
const DESACTIVE = '0 — Suggestion désactivée';
/* un detail actif, de boite active, a CIP lisible, jamais renseigne (le test le remet a NULL) */
const choix = q("SELECT CONCAT_WS('|', d.lg_FAMILLE_ID, d.int_CIP, p.lg_FAMILLE_ID, p.int_CIP) FROM t_famille d"
  + " JOIN t_famille p ON p.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID AND p.str_STATUT = 'enable'"
  + " WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable' AND d.int_SEUILDETAIL IS NULL AND d.int_CIP REGEXP '^[0-9]{6,8}D$'"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = d.int_CIP) = 1 AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = p.int_CIP) = 1"
  + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.str_STATUT = 'enable')"
  + " ORDER BY d.int_CIP LIMIT 1");
const [ID, CIP, ID_BOITE, CIP_BOITE] = choix.split('|');
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');

const seuil = () => q("SELECT IFNULL(int_SEUILDETAIL, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '" + ID + "'");
/* tout le reste de la fiche (hors dates mises a jour par le declencheur) */
const RESTE = "CONCAT_WS('|', str_NAME, str_DESCRIPTION, int_CIP, int_PRICE, int_PAF, int_PAT, IFNULL(int_EAN13, ''), lg_ZONE_GEO_ID, lg_GROSSISTE_ID,"
  + " IFNULL(int_NUMBERDETAIL, ''), IFNULL(int_SEUIL_MIN, ''), IFNULL(int_STOCK_REAPROVISONEMENT, ''), IFNULL(int_SEUIL_RESERVE, ''), bool_DECONDITIONNE,"
  + " bool_DECONDITIONNE_EXIST, IFNULL(lg_FAMILLE_PARENT_ID, ''), str_STATUT)";
const reste = (id) => q('SELECT ' + RESTE + " FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'");
const liste = (ids) => "('" + ids.join("','") + "')";
const traces = () => q("SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND str_TYPE_LOG = '" + ID + "' AND str_DETAIL LIKE '%" + LIBELLE + "%'");
/* stocks et mouvements de la boite et du detail */
const stockEtMouvements = () => [
  q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', lg_FAMILLE_ID, lg_EMPLACEMENT_ID, int_NUMBER_AVAILABLE, int_NUMBER) ORDER BY lg_FAMILLE_ID, lg_EMPLACEMENT_ID), '') FROM t_famille_stock WHERE lg_FAMILLE_ID IN " + liste([ID, ID_BOITE])),
  q('SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN ' + liste([ID, ID_BOITE])),
  q('SELECT COUNT(*) FROM t_mouvement WHERE lg_FAMILLE_ID IN ' + liste([ID, ID_BOITE])),
  q('SELECT COUNT(*) FROM t_mouvement_snapshot WHERE lg_FAMILLE_ID IN ' + liste([ID, ID_BOITE])),
  q('SELECT COUNT(*) FROM t_deconditionnement WHERE lg_FAMILLE_ID IN ' + liste([ID, ID_BOITE]))
].join(' ; ');

(async () => {
  if (!ID) {
    ok('Préparation : un produit détail jamais renseigné', false, 'aucun');
    process.exit(1);
  }
  const resteAvant = reste(ID), resteBoiteAvant = reste(ID_BOITE), mvtAvant = stockEtMouvements();
  const sess = await A.connecter();
  const { p } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const rechercherFiche = async (texte) => {
    await C.vues.cliquer(p, '#rechecher');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(texte, { delay: 20 });
    const rep = p.waitForResponse((r) => /produit-search\/fiche/.test(r.url()), { timeout: 30000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(1200);
  };
  const ouvrirModifier = async (cip) => {
    const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: cip }).first();
    await ligne.waitFor({ timeout: 30000 });
    if (await ligne.locator('.fa-action-edit').count() > 0) {
      await ligne.locator('.fa-action-edit').first().click({ timeout: 10000 });
    } else {
      await ligne.locator('.fa-action-plus').first().click({ timeout: 10000 });
      await p.locator('.x-menu-item').filter({ visible: true, hasText: 'Modifier' }).first().click({ timeout: 10000 });
    }
    await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.isVisible() && w.down('#int_CIP') && w.down('#int_CIP').getValue(); }, null, { timeout: 30000 });
    await p.waitForTimeout(1200);
  };
  const champ = () => p.evaluate(() => {
    const w = window.winModifArticleOuverte, f = w && w.down('#int_SEUILDETAIL'), info = w && w.down('#seuilDetailInfo');
    return f ? { id: f.inputEl ? f.inputEl.dom.id : null, valeur: f.getValue(), libelle: f.fieldLabel, visible: f.isVisible(true),
      info: info && info.isVisible(true) ? info.getValue() : null } : null;
  });
  const taperSeuil = async (texte) => {
    const c = await champ();
    /* le champ est dans la partie basse de la fenetre : il est amene a l'ecran avant le clic */
    await p.locator('#' + c.id).scrollIntoViewIfNeeded();
    await p.click('#' + c.id);
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    await p.keyboard.type(texte, { delay: 30 });
    await p.waitForTimeout(300);
  };
  const enregistrer = async () => {
    const id = await p.evaluate(() => window.winModifArticleOuverte.query('button').filter((x) => x.text === 'Enregistrer')[0].getId());
    const rep = p.waitForResponse((r) => /fichearticle\/enregistrer/.test(r.url()), { timeout: 30000 });
    await p.click('#' + id);
    const r = await rep;
    await p.waitForFunction(() => !window.winModifArticleOuverte || window.winModifArticleOuverte.isDestroyed, null, { timeout: 30000 }).catch(() => {});
    await p.waitForTimeout(1200);
    return r.json().catch(() => ({}));
  };
  const fermerFiche = async () => {
    await p.locator('.x-btn').filter({ visible: true, hasText: /^Retour$/ }).last().click();
    await p.waitForTimeout(800);
  };
  const ouvrirFicheArticle = async () => {
    await C.ouvrirEcran(p, 'famillemanager');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
  };
  /* Details > Liste des Produits detailles : recherche tapee puis Entree ; cellule « Seuil sugg. détail » de la ligne */
  const lireListe = async () => {
    await C.ouvrirEcran(p, 'detailsmanager');
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('detailsmanager')[0]; return e && e.down('#rech') && e.down('#rech').isVisible(true); }, null, { timeout: 60000 });
    const idRech = await p.evaluate(() => Ext.ComponentQuery.query('detailsmanager')[0].down('#rech').inputEl.dom.id);
    await p.click('#' + idRech);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(CIP, { delay: 20 });
    const rep = p.waitForResponse((r) => /api\/v1\/details\/produits/.test(r.url()), { timeout: 30000 });
    await p.keyboard.press('Enter');
    const api = await (await rep).json().catch(() => ({}));
    await p.waitForTimeout(800);
    const ecran = await p.evaluate((cip) => {
      const g = Ext.ComponentQuery.query('detailsmanager #grilleProduits')[0];
      const col = g.columns.filter((c) => c.text === 'Seuil sugg. détail')[0];
      if (!col) { return { colonne: false }; }
      const rang = g.getStore().findBy((r) => r.get('cipPD') === cip);
      const node = rang >= 0 ? g.getView().getNode(rang) : null;
      const td = node ? node.querySelector('td.x-grid-cell-' + col.id) : null;
      const b = td ? td.getBoundingClientRect() : null;
      return { colonne: true, texte: td ? td.textContent.trim() : null, visible: !!b && b.width > 0 && b.right <= window.innerWidth };
    }, CIP);
    const ligneApi = (api.data || []).filter((l) => l.cipPD === CIP)[0];
    return { ecran, api: ligneApi ? ligneApi.seuilPD : null };
  };
  /* Historique de la fiche : lignes portant le seuil */
  const lireHistorique = async () => {
    await ouvrirFicheArticle();
    await rechercherFiche(CIP);
    const ligne = p.locator('.x-grid-row:visible').filter({ hasText: CIP }).first();
    await ligne.locator('.fa-action-historique').first().click();
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#historiqueFicheFenetre')[0]; return w && w.isVisible() && !w.down('#historiqueFiche').getStore().isLoading(); }, null, { timeout: 30000 });
    await p.waitForTimeout(600);
    const lignes = await p.evaluate((lib) => {
      const w = Ext.ComponentQuery.query('#historiqueFicheFenetre')[0];
      return Array.from(w.down('#historiqueFiche').getEl().dom.querySelectorAll('.histo-champ')).map((d) => d.textContent.replace(/\s+/g, ' ').trim())
        .filter((t) => t.indexOf(lib) === 0);
    }, LIBELLE);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(500);
    return lignes;
  };
  try {
    ok('Préparation : un détail actif jamais renseigné (seuil NULL), CIP unique', seuil() === 'NULL', choix);
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });

    /* 1. champ sur la fiche detail, absent de la fiche boite */
    await ouvrirFicheArticle();
    await rechercherFiche(CIP_BOITE);
    await ouvrirModifier(CIP_BOITE);
    const cBoite = await champ();
    ok('1. Fiche de la boîte : pas de champ de seuil de suggestion', !cBoite || !cBoite.visible, JSON.stringify(cBoite));
    await fermerFiche();
    await rechercherFiche(CIP);
    await ouvrirModifier(CIP);
    const c1 = await champ();
    ok('1. Fiche du détail : champ « Seuil sugg. détail » visible, à 0, « ' + DESACTIVE + ' »',
      c1 && c1.visible && /Seuil sugg/.test(c1.libelle) && c1.valeur === 0 && c1.info === DESACTIVE, JSON.stringify(c1));
    /* enregistrer sans toucher au seuil : rien d'ecrit, aucune trace de seuil */
    await enregistrer();
    ok('1. Enregistrer sans changer le seuil : la fiche jamais renseignée le reste, aucune trace', seuil() === 'NULL' && traces() === '0', seuil() + ' / ' + traces());

    /* 2. saisie de 20 */
    await ouvrirModifier(CIP);
    await taperSeuil('20');
    const c2a = await champ();
    ok('2. Pendant la saisie : « unités de détail (suggestion active) »', c2a && /suggestion active/.test(c2a.info || ''), JSON.stringify(c2a));
    const r2 = await enregistrer();
    ok('2. 20 tapé, « Enregistrer » : 20 en base', seuil() === '20', seuil() + ' ' + JSON.stringify(r2));
    await ouvrirModifier(CIP);
    const c2 = await champ();
    ok('2. Réouverture : 20 réaffiché', c2 && c2.valeur === 20, JSON.stringify(c2));
    await fermerFiche();

    /* 3. rapprochement : liste des produits detailles et historique de la fiche */
    const l3 = await lireListe();
    ok('3. Liste des Produits détaillés : colonne « Seuil sugg. détail » = 20, visible à 1280×600 ; écran = API = base',
      l3.ecran.colonne && l3.ecran.texte === '20' && l3.ecran.visible && l3.api === 20 && seuil() === '20', JSON.stringify(l3));
    /* la trace de fiche est ecrite en differe (journaliserFicheDifferee) : on l'attend avant de la lire */
    const attendreTraces = async (n) => { for (let i = 0; i < 60 && traces() !== String(n); i++) { await p.waitForTimeout(250); } };
    await attendreTraces(1);
    const h3 = await lireHistorique();
    ok('3. Historique de la fiche : une ligne « ' + LIBELLE + ' : ' + DESACTIVE + ' → 20 » ; une seule trace en base',
      h3.length === 1 && h3[0] === LIBELLE + ' : ' + DESACTIVE + ' → 20' && traces() === '1', JSON.stringify(h3) + ' / ' + traces());

    /* 4. refus du serveur (appel direct, fenetre fermee) */
    const envoi = (valeur) => p.evaluate(async (a) => {
      const r = await fetch('../api/v1/fichearticle/enregistrer?mode=update&lg_FAMILLE_ID=' + a.id, { method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'int_SEUILDETAIL=' + encodeURIComponent(a.v) });
      return r.json();
    }, { id: ID, v: valeur });
    const refus = [];
    for (const v of ['-1', '2.5', 'dix', '100001']) { refus.push(await envoi(v)); }
    await p.waitForTimeout(2000); /* une trace ecrite a tort aurait le temps d'arriver */
    ok('4. -1, 2.5, « dix », 100001 : refusés avec un message nommant le seuil, rien d\'écrit',
      refus.every((r) => r.success !== '1' && /Seuil de suggestion/.test(r.errors)) && seuil() === '20' && traces() === '1', JSON.stringify(refus) + ' / ' + seuil());

    /* 5. remise a 0 par l'ecran */
    await ouvrirFicheArticle();
    await rechercherFiche(CIP);
    await ouvrirModifier(CIP);
    await taperSeuil('0');
    const c5 = await champ();
    ok('5. 0 tapé : « ' + DESACTIVE + ' »', c5 && c5.info === DESACTIVE, JSON.stringify(c5));
    await enregistrer();
    const l5 = await lireListe();
    ok('5. Remis à 0 : 0 en base, « 0 — désactivée » dans la liste', seuil() === '0' && l5.ecran.texte === '0 — désactivée' && l5.api === 0, seuil() + ' ' + JSON.stringify(l5));
    await attendreTraces(2);
    const h5 = await lireHistorique();
    ok('5. Historique : 0 → 20 puis 20 → 0 ; deux traces en base', h5.length === 2 && h5.indexOf(LIBELLE + ' : 20 → ' + DESACTIVE) >= 0 && traces() === '2',
      JSON.stringify(h5) + ' / ' + traces());

    /* bilan */
    ok('Bilan : le reste de la fiche détail et la fiche boîte sont inchangés', reste(ID) === resteAvant && reste(ID_BOITE) === resteBoiteAvant,
      reste(ID) + ' || ' + reste(ID_BOITE));
    ok('Bilan : aucun stock ni mouvement pour la boîte et le détail (stocks, hmvtproduit, t_mouvement, snapshot, déconditionnement)',
      stockEtMouvements() === mvtAvant, mvtAvant + ' => ' + stockEtMouvements());
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    await sess.b.close().catch(() => {});
    /* remise a l'identique : seuil NULL ; traces du test et lignes d'historique de prix ecrites par le declencheur */
    exec("UPDATE t_famille SET int_SEUILDETAIL = NULL WHERE lg_FAMILLE_ID = '" + ID + "';"
      + " DELETE FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND str_TYPE_LOG IN ('" + ID + "', '" + ID_BOITE + "');"
      + " DELETE FROM t_famille_history WHERE dt_CREATED >= '" + DEBUT + "' AND lg_FAMILLE_ID IN ('" + ID + "', '" + ID_BOITE + "');");
    ok('Produit remis à l\'identique (seuil NULL, reste de la fiche, traces du test retirées)',
      seuil() === 'NULL' && reste(ID) === resteAvant && traces() === '0', seuil() + ' ' + traces());
    process.exit(A.bilan() ? 1 : 0);
  }
})();
