/* GESTION DES DETAILS, LOT 2 (04/12/2026) : CREATION INDIVIDUELLE D'UN DETAIL DURCIE (« Créer le détail »).
 *
 * Decisions de l'utilisateur (04/12) : durcir la creation individuelle ; prix d'achat detail = partie entiere, aucun
 * arrondi ; contenance de 2 a 5 000.
 * Par l'ecran, a 1280×600 : Fiche article > recherche du CIP > action « Créer le détail » > contenance tapee >
 * « Enregistrer ».
 *  0. sur la ligne d'un produit detail, « Créer le détail » n'est proposee ni en icone ni dans le menu « ... » (un
 *     detail n'a pas de detail : le serveur le refusait seulement a l'enregistrement, 05/12) ;
 *  1. contenance 1 : refusee a l'ecran (champ en erreur, cause ecrite sous le champ), aucune requete de creation,
 *     aucune fiche, aucune boite de message (option a, 06/12 : l'alerte « champs obligatoires » s'ouvrait) ;
 *  2. contenance 7 : le prix d'achat affiche est la partie entiere de PAF boite / 7 (la boite est choisie pour que
 *     l'arrondi au plus proche donne un autre nombre) ; « Enregistrer » cree le detail ; rapprochement ecran = fiche en
 *     base = code grossiste = liste des produits detailles (contenance 7) ; bilan : une fiche, un code, un stock a 0,
 *     aucun mouvement ;
 *  3. « CIP + D » deja porte par un code grossiste actif d'un autre produit : le serveur refuse, le message s'affiche
 *     en clair (et non « undefined »), aucune fiche ;
 *  4. appels directs a produit/create-detail (defaut n° 4, Codex 06/12 : seul l'ecran appliquait les regles) :
 *     prix 0 et 10 000 001 refuses ; sans le droit P_UPDATE_PAF (retire au profil le temps de l'etape) : prix d'achat
 *     detail different de la partie entiere refuse, egal accepte (rapprochement fiche = code grossiste) ; avec le droit :
 *     prix d'achat modifie accepte, comme avant (pas de regression). L'emplacement principal est verifie par
 *     ControleCreationDetailCoherenceTest (une seule emplacement dans la base d'essai).
 * Nettoyage : fiches creees, leurs codes, stocks, traces ; boites remises a l'identique ; code grossiste d'essai retire.
 * Lancement seul : node src/test/e2e/details/test-creation-detail-durcie-0412.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const MARQUE = 'ZZE2E-DET-' + Date.now();
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const liste = (ids) => "('" + ids.join("','") + "')";
const LIBRE = " f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0"
  + " AND f.int_CIP REGEXP '^[0-9]{7}$' AND f.int_PAF > 0 AND f.int_PRICE > f.int_PAF AND CHAR_LENGTH(f.str_NAME) <= 50"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille x WHERE x.int_CIP = CONCAT(f.int_CIP, 'D'))"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.str_CODE_ARTICLE = CONCAT(f.int_CIP, 'D'))"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille d WHERE d.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID AND d.bool_DECONDITIONNE = 1)"
  + " AND EXISTS (SELECT 1 FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1')";
/* X : PAF / 7 de reste >= 4 (l'arrondi au plus proche monterait d'une unite) ; Y : une autre boite libre */
const X = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.int_PAF, f.int_PRICE) FROM t_famille f WHERE" + LIBRE + ' AND MOD(f.int_PAF, 7) >= 4 ORDER BY f.int_CIP LIMIT 1').split('|');
const Y = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.lg_GROSSISTE_ID) FROM t_famille f WHERE" + LIBRE + " AND f.lg_FAMILLE_ID <> '" + X[0] + "' ORDER BY f.int_CIP DESC LIMIT 1").split('|');
/* Z1, Z2 : deux autres boites libres pour les appels directs (etape 4) */
const Z = q("SELECT GROUP_CONCAT(CONCAT_WS('|', f.lg_FAMILLE_ID, f.int_CIP, f.int_PAF, f.int_PRICE, f.str_NAME) ORDER BY f.int_CIP SEPARATOR '#') FROM (SELECT f.* FROM t_famille f WHERE" + LIBRE
  + " AND f.lg_FAMILLE_ID NOT IN ('" + X[0] + "', '" + Y[0] + "') AND MOD(f.int_PAF, 3) <> 0 ORDER BY f.int_CIP LIMIT 2) f").split('#').map((l) => l.split('|'));
const IDS = [X[0], Y[0]].concat(Z.map((z) => z[0]));
/* un produit detail actif, de CIP unique, pour l'etape 0 */
/* indicateur « détail existant » mis a 0 le temps du test : seul cas ou l'ancien ecran proposait l'action sur un detail */
const DET_ID_CIP = q("SELECT CONCAT_WS('|', d.lg_FAMILLE_ID, d.int_CIP, IFNULL(d.bool_DECONDITIONNE_EXIST, 'NULL')) FROM t_famille d WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable' AND d.int_CIP REGEXP '^[0-9]{6,8}D$'"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = d.int_CIP) = 1 ORDER BY d.int_CIP LIMIT 1").split('|');
const [DET_ID, DET, DET_EXIST] = DET_ID_CIP;
const RESTE = "CONCAT_WS('|', str_NAME, int_CIP, int_PRICE, int_PAF, int_PAT, IFNULL(int_NUMBERDETAIL, 'NULL'), IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), str_STATUT)";
const reste = () => q('SELECT GROUP_CONCAT(' + RESTE + " ORDER BY lg_FAMILLE_ID SEPARATOR '#') FROM t_famille WHERE lg_FAMILLE_ID IN " + liste(IDS));
const details = (id) => q("SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE bool_DECONDITIONNE = 1 AND lg_FAMILLE_PARENT_ID = '" + id + "'"
  + " AND dt_CREATED >= '" + DEBUT + "'").split(',').filter(Boolean);
const mouvements = (ids) => Number(q('SELECT (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN ' + liste(ids) + ') + (SELECT COUNT(*) FROM t_mouvement WHERE lg_FAMILLE_ID IN '
  + liste(ids) + ') + (SELECT COUNT(*) FROM t_deconditionnement WHERE lg_FAMILLE_ID IN ' + liste(ids) + ')'));

function nettoyer(avant) {
  const d = IDS.flatMap(details);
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
  exec("DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN " + liste(IDS) + " AND dt_CREATED >= '" + DEBUT + "';"
    + " DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_GROSSISTE_ID LIKE '" + MARQUE + "%';");
}

(async () => {
  if (X.length < 4 || Y.length < 3 || Z.length < 2 || Z.some((z) => z.length < 5)) {
    ok('Préparation : deux boîtes sans détail', false, X.join('|') + ' / ' + Y.join('|'));
    process.exit(1);
  }
  const [IDX, CIPX, PAFX] = [X[0], X[1], Number(X[2])];
  const [IDY, CIPY] = [Y[0], Y[1]];
  const avant = {};
  for (const id of IDS) {
    const r = q("SELECT CONCAT_WS('|', IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
    avant[id] = { exist: r[0], nb: r[1] };
  }
  ok('Préparation : état des deux boîtes relevé', IDS.every((id) => avant[id] && avant[id].nb !== undefined), JSON.stringify(avant));
  const resteAvant = reste(), mvtAvant = mouvements(IDS);
  /* code « CIP Y + D » pose sur un autre produit (X), comme un code grossiste deja saisi */
  exec("INSERT INTO t_famille_grossiste (lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, str_CODE_ARTICLE, int_PAF, int_PRICE, str_STATUT, dt_CREATED)"
    + " SELECT '" + MARQUE + "', '" + IDX + "', lg_GROSSISTE_ID, '" + CIPY + "D', 1, 1, 'enable', NOW() FROM t_famille WHERE lg_FAMILLE_ID = '" + IDX + "'");
  const sess = await A.connecter();
  const { p } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const creations = [];
  p.on('request', (r) => { if (/produit\/create-detail/.test(r.url())) { creations.push(r.url()); } });
  const rechercher = async (texte) => {
    await C.vues.cliquer(p, '#rechecher');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(texte, { delay: 20 });
    const rep = p.waitForResponse((r) => /produit-search\/fiche/.test(r.url()), { timeout: 30000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(1200);
  };
  const ouvrirCreation = async (cip) => {
    const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: cip }).first();
    await ligne.waitFor({ timeout: 30000 });
    if (await ligne.locator('.fa-action-detail').count() > 0) {
      await ligne.locator('.fa-action-detail').first().click({ timeout: 10000 });
    } else {
      await ligne.locator('.fa-action-plus').first().click({ timeout: 10000 });
      await p.locator('.x-menu-item').filter({ visible: true, hasText: 'Créer le détail' }).first().click({ timeout: 10000 });
    }
    await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.isVisible() && w.down('#int_NUMBERDETAIL') && w.down('#int_NUMBERDETAIL').isVisible(true); }, null, { timeout: 30000 });
    await p.waitForTimeout(1000);
  };
  const taperContenance = async (texte) => {
    const id = await p.evaluate(() => window.winModifArticleOuverte.down('#int_NUMBERDETAIL').inputEl.dom.id);
    await p.locator('#' + id).scrollIntoViewIfNeeded();
    await p.click('#' + id);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    await p.keyboard.type(texte, { delay: 40 });
    await p.waitForTimeout(500);
  };
  const lireFenetre = () => p.evaluate(() => {
    const w = window.winModifArticleOuverte, f = w && !w.isDestroyed ? w.down('#int_NUMBERDETAIL') : null;
    return f ? { ouverte: w.isVisible(), paf: w.down('#int_PAF').getValue(), prix: w.down('#int_PRICE').getValue(), valide: f.isValid(), erreur: f.getActiveError() } : { ouverte: false };
  });
  const enregistrer = async () => {
    const id = await p.evaluate(() => window.winModifArticleOuverte.query('button').filter((x) => x.text === 'Enregistrer')[0].getId());
    const rep = p.waitForResponse((r) => /produit\/create-detail/.test(r.url()), { timeout: 8000 }).catch(() => null);
    await p.click('#' + id);
    const r = await rep;
    await p.waitForTimeout(1500);
    return r ? r.json().catch(() => ({})) : null;
  };
  const messageAffiche = () => p.evaluate(() => {
    const m = Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible())[0];
    return m ? m.msg.getEl().dom.textContent.trim() : null;
  });
  try {
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await C.ouvrirEcran(p, 'famillemanager');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });

    /* 0. pas de « Créer le détail » sur un produit detail */
    exec("UPDATE t_famille SET bool_DECONDITIONNE_EXIST = 0 WHERE lg_FAMILLE_ID = '" + DET_ID + "'");
    await rechercher(DET);
    const ligneDet = p.locator('.x-grid-row').filter({ visible: true, hasText: DET }).first();
    await ligneDet.waitFor({ timeout: 30000 });
    const icone = await ligneDet.locator('.fa-action-detail').count();
    let menu = [];
    if (await ligneDet.locator('.fa-action-plus').count() > 0) {
      await ligneDet.locator('.fa-action-plus').first().click({ timeout: 10000 });
      await p.waitForTimeout(600);
      menu = await p.locator('.x-menu-item').filter({ visible: true }).allTextContents();
      await p.keyboard.press('Escape');
      await p.waitForTimeout(400);
    }
    ok('0. Produit détail ' + DET + ' : « Créer le détail » absent de la ligne (icône et menu)', icone === 0 && !menu.some((t) => /Créer le détail/.test(t)),
      'icône ' + icone + ', menu ' + menu.join(' / '));
    const boiteX = p.locator('.x-grid-row').filter({ visible: true, hasText: CIPX }).first();
    await rechercher(CIPX);
    await boiteX.waitFor({ timeout: 30000 });
    ok('0. Boîte sans détail : « Créer le détail » toujours proposé', await boiteX.locator('.fa-action-detail').count() === 1);

    /* 1. contenance 1 refusee a l'ecran */
    await rechercher(CIPX);
    await ouvrirCreation(CIPX);
    await taperContenance('1');
    const r1 = await enregistrer();
    const f1 = await lireFenetre();
    ok('1. Contenance 1 : aucune requête de création, champ en erreur, fenêtre ouverte', r1 === null && creations.length === 0 && f1.ouverte && f1.valide === false,
      JSON.stringify({ r1, f1, creations }));
    ok('1. Aucune fiche détail créée', details(IDX).length === 0, details(IDX).join(','));
    const msg1 = await messageAffiche();
    /* texte reellement affiche sous le champ (errorEl visible), pas seulement l'etat du champ */
    const sous1 = await p.evaluate(() => {
      const f = window.winModifArticleOuverte.down('#int_NUMBERDETAIL');
      const el = f.errorEl || (f.getEl() && f.getEl().down('.x-form-error-msg'));
      const vu = el && el.isVisible(true) && el.dom.getBoundingClientRect().height > 0 ? el.dom.textContent.trim() : '';
      return vu + (vu ? '' : ' [non affiché ; msgTarget ' + f.msgTarget + ', erreur active : ' + f.getActiveError() + ']');
    });
    ok('1. Cause écrite sous le champ « ' + sous1 + ' », aucune boîte de message (option a, 06/12)', !msg1 && /contenance/i.test(sous1) && /2 à 5000/.test(sous1), 'boîte : ' + msg1 + ' / champ : ' + sous1);
    if (msg1) {
      await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click();
      await p.waitForTimeout(500);
    }

    /* 2. contenance 7 : prix d'achat en partie entiere, creation, rapprochement */
    await taperContenance('7');
    const f2 = await lireFenetre();
    const pafAttendu = Math.floor(PAFX / 7);
    ok('2. Prix d\'achat affiché = partie entière de ' + PAFX + ' / 7 = ' + pafAttendu + ' (l\'arrondi donnerait ' + Math.round(PAFX / 7) + ')', Number(f2.paf) === pafAttendu, JSON.stringify(f2));
    const r2 = await enregistrer();
    ok('2. « Enregistrer » crée le détail', r2 && r2.success === true, JSON.stringify(r2));
    const d2 = details(IDX);
    const fiche = d2.length === 1 ? q("SELECT CONCAT_WS('|', int_CIP, int_PAF, int_PRICE, int_NUMBERDETAIL) FROM t_famille WHERE lg_FAMILLE_ID = '" + d2[0] + "'") : '';
    ok('2. Fiche en base = écran (CIP + D, prix d\'achat ' + pafAttendu + ', prix ' + f2.prix + ', quantité 1)', fiche === [CIPX + 'D', pafAttendu, f2.prix, 1].join('|'), fiche);
    ok('2. Boîte marquée, contenance 7', q("SELECT CONCAT_WS('|', bool_DECONDITIONNE_EXIST, int_NUMBERDETAIL) FROM t_famille WHERE lg_FAMILLE_ID = '" + IDX + "'") === '1|7');
    const gros = d2.length ? q("SELECT CONCAT_WS('|', COUNT(*), MAX(str_CODE_ARTICLE), MAX(int_PAF)) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = '" + d2[0] + "'") : '';
    const stock = d2.length ? q("SELECT CONCAT_WS('|', COUNT(*), MAX(lg_EMPLACEMENT_ID), MAX(int_NUMBER_AVAILABLE)) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + d2[0] + "'") : '';
    ok('2. Bilan : un code grossiste au prix d\'achat détail, un stock à 0 sur l\'emplacement 1, aucun mouvement',
      gros === ['1', CIPX + 'D', pafAttendu].join('|') && stock === '1|1|0' && mouvements(IDS.concat(d2)) === mvtAvant, gros + ' / ' + stock);
    const li = ((await sess.api('GET', '../api/v1/details/produits?rech=' + CIPX + '&limit=20')).data || []).find((x) => x.familleIdPP === IDX) || {};
    ok('2. Liste des produits détaillés : CIP détail et contenance 7', li.cipPD === CIPX + 'D' && Number(li.contenance) === 7, JSON.stringify(li));

    /* 3. CIP + D deja pris */
    await rechercher(CIPY);
    await ouvrirCreation(CIPY);
    await taperContenance('5');
    const r3 = await enregistrer();
    const msg3 = await messageAffiche();
    ok('3. CIP ' + CIPY + 'D déjà utilisé : refus du serveur', r3 && r3.success === false && /déjà utilisé/.test(r3.errors || ''), JSON.stringify(r3));
    ok('3. Message affiché en clair', !!msg3 && /déjà utilisé/.test(msg3) && !/undefined/.test(msg3), msg3);
    ok('3. Aucune fiche détail pour cette boîte, boîte inchangée', details(IDY).length === 0
      && q("SELECT CONCAT_WS('|', IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + IDY + "'") === avant[IDY].exist + '|' + avant[IDY].nb);
    /* ---- 4. appels directs (defaut n° 4) ---- */
    const corps = (z, c, prix, paf) => ({ lgFamilleId: z[0], intCip: z[1], strDescription: z[4], intQteDetail: c, intNumberDetail: c, intPrice: prix, intPriceTips: prix,
      intPaf: paf, intPat: paf, intTauxMarque: 0, boolReserve: false, intSeuilReserve: 0, intStockReaprovisonement: 0, intQteReapprovisionnement: 0,
      boolDeconditionne: 1, boolDeconditionneExist: 1 });
    const creer = (api, b) => api('POST', '../api/v1/produit/create-detail', b);
    const [Z1, Z2] = Z;
    const c4 = 3, paf1 = Math.floor(Number(Z1[2]) / c4), paf2 = Math.floor(Number(Z2[2]) / c4);
    for (const prix of [0, 10000001]) {
      const r = await creer(sess.api, corps(Z1, c4, prix, paf1));
      /* Codex 06/12 (2e passage) : motif exact de la borne, un refus generique ne suffit plus */
      const motifPrix = 'Prix de vente du détail ' + prix + ' refusé : de 1 à 10000000 F.';
      ok('4. Appel direct, prix ' + prix + ' : refus « ' + motifPrix + ' », aucune fiche', r.success === false && (r.errors || '').includes(motifPrix) && details(Z1[0]).length === 0, JSON.stringify(r).slice(0, 200));
      /* ancien code : la fiche creee a tort est retiree, pour juger le cas suivant seul */
      if (details(Z1[0]).length) { nettoyer(avant); }
    }
    const droitPaf = q("SELECT CONCAT_WS('|', rp.lg_ROLE_PRIVILEGE, p.lg_PRIVELEGE_ID) FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID"
      + " WHERE p.str_NAME = 'P_UPDATE_PAF' AND rp.lg_ROLE_ID = (SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = 'e2e') LIMIT 1)").split('|');
    ok('4. Préparation : le compte d\'essai a le droit P_UPDATE_PAF par son profil', droitPaf.length === 2, droitPaf.join('|'));
    if (droitPaf.length === 2) {
      /* Codex 06/12 (2e passage) : la ligne de droit est remise a l'identique, colonne par colonne (avant : dates NOW()) */
      const ligneDroit = () => q("SELECT CONCAT_WS('|', lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, IFNULL(dt_CREATED, 'NULL'), IFNULL(str_CREATED_BY, 'NULL'), IFNULL(dt_UPDATED, 'NULL'), IFNULL(str_UPDATED_BY, 'NULL'))"
        + " FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '" + droitPaf[0] + "'");
      const droitAvant = ligneDroit();
      const v = droitAvant.split('|');
      const val = (x) => (x === 'NULL' ? 'NULL' : "'" + String(x).replace(/'/g, "''") + "'");
      const role = v[1];
      exec("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '" + droitPaf[0] + "'");
      try {
        const s4 = await A.connecter();
        try {
          const faux = await creer(s4.api, corps(Z1, c4, Number(Z1[3]), paf1 + 1));
          ok('4. Sans le droit P_UPDATE_PAF, prix d\'achat ' + (paf1 + 1) + ' au lieu de ' + paf1 + ' (partie entière de ' + Z1[2] + ' / ' + c4 + ') : refus « il vaut ' + paf1 + ' », aucune fiche',
            faux.success === false && new RegExp('il vaut ' + paf1 + ' ').test(faux.errors || '') && details(Z1[0]).length === 0, JSON.stringify(faux).slice(0, 220));
          if (details(Z1[0]).length) { nettoyer(avant); }
          const juste = await creer(s4.api, corps(Z1, c4, Number(Z1[3]), paf1));
          const dz1 = details(Z1[0]);
          const fiche1 = dz1.length ? q("SELECT CONCAT_WS('|', f.int_PAF, f.int_PAT, (SELECT MAX(g.int_PAF) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID), f.int_CIP) FROM t_famille f WHERE f.lg_FAMILLE_ID = '" + dz1[0] + "'") : '';
          ok('4. Sans le droit, prix d\'achat = ' + paf1 + ' : accepté ; fiche = code grossiste = ' + paf1, juste.success === true && dz1.length === 1 && fiche1 === [paf1, paf1, paf1, Z1[1] + 'D'].join('|'), JSON.stringify(juste).slice(0, 150) + ' / ' + fiche1);
        } finally {
          await s4.b.close();
        }
      } finally {
        exec('INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, str_CREATED_BY, dt_UPDATED, str_UPDATED_BY) VALUES ('
          + v.map(val).join(', ') + ')');
      }
      const droitApres = ligneDroit();
      ok('4. Droit P_UPDATE_PAF remis au profil à l\'identique (ligne complète, dates comprises)', droitApres === droitAvant,droitApres + ' / avant ' + droitAvant);
    }
    const modifie = await creer(sess.api, corps(Z2, c4, Number(Z2[3]), paf2 + 3));
    const dz2 = details(Z2[0]);
    const fiche2 = dz2.length ? q("SELECT CONCAT_WS('|', f.int_PAF, (SELECT MAX(g.int_PAF) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID)) FROM t_famille f WHERE f.lg_FAMILLE_ID = '" + dz2[0] + "'") : '';
    ok('4. Avec le droit P_UPDATE_PAF, prix d\'achat modifié ' + (paf2 + 3) + ' : accepté comme avant, fiche = code grossiste', modifie.success === true && dz2.length === 1 && fiche2 === (paf2 + 3) + '|' + (paf2 + 3),
      JSON.stringify(modifie).slice(0, 150) + ' / ' + fiche2);

    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    await sess.b.close();
    if (DET_ID) {
      exec('UPDATE t_famille SET bool_DECONDITIONNE_EXIST = ' + DET_EXIST + " WHERE lg_FAMILLE_ID = '" + DET_ID + "' AND NOT (bool_DECONDITIONNE_EXIST <=> " + DET_EXIST + ');'
        + " DELETE FROM t_famille_history WHERE lg_FAMILLE_ID = '" + DET_ID + "' AND dt_CREATED >= '" + DEBUT + "';");
      ok('Nettoyage : indicateur du produit détail remis à ' + DET_EXIST, q("SELECT IFNULL(bool_DECONDITIONNE_EXIST, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '" + DET_ID + "'") === DET_EXIST);
    }
    nettoyer(avant);
    ok('Nettoyage : boîtes remises à l\'identique, fiches et code d\'essai retirés', reste() === resteAvant && IDS.flatMap(details).length === 0
      && q("SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_GROSSISTE_ID LIKE '" + MARQUE + "%'") === '0' && mouvements(IDS) === mvtAvant);
    A.bilan();
  }
})();
