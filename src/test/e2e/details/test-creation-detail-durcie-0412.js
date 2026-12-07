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
 *     1b. contenance 1 puis 0 validee par Entree : cause sous le champ, aucune boite (avant : « Valeur incorrecte ») ;
 *  3. « CIP + D » deja porte par un code grossiste actif d'un autre produit : le serveur refuse, le message s'affiche
 *     en clair (et non « undefined »), aucune fiche. Decision du 06/12 (« Oui, sans boîte ») : tout refus de la
 *     creation du detail s'ecrit dans la fenetre, sous la contenance, a l'ecran, et aucune boite de message ne s'ouvre :
 *     3 refus du serveur, mot pour mot ; 3b echec HTTP 500 (la page HTML renvoyee n'est ni affichee ni executee) ;
 *     3c prix d'achat superieur au prix de vente ; 3d prix de vente vide (formulaire incomplet) ;
 *  4. appels directs a produit/create-detail (defaut n° 4, Codex 06/12 : seul l'ecran appliquait les regles) :
 *     prix 0 et 10 000 001 refuses ; sans le droit P_UPDATE_PAF (retire au profil le temps de l'etape) : prix d'achat
 *     detail different de la partie entiere refuse, egal accepte (rapprochement fiche = code grossiste) ; avec le droit :
 *     prix d'achat modifie accepte, comme avant (pas de regression) ;
 *     4a. emplacement secondaire (07/12) : depot et utilisateur d'essai ; a l'ecran, « Créer le détail » n'est pas
 *     proposee ; le corps de l'ecran envoye depuis le depot (contenances 3 et 12) est refuse, motif exact, aucune fiche,
 *     aucun code, aucun stock ; depot, utilisateur et traces de connexion retires.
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
  /* 07/12 (Codex, 3e passage) : toute ecriture envoyee au serveur (methode autre que GET), quelle que soit la route */
  const ecritures = [];
  /* 4e passage Codex (07/12) : seule la mesure d'audience elle-meme est exceptee (chemin exact, pas un parametre) */
  p.on('request', (r) => { if (r.method() !== 'GET' && !/\/api\/v1\/support\/rum$/.test(new URL(r.url()).pathname)) { ecritures.push(r.method() + ' ' + r.url().replace(/^.*\/prestige\//, '')); } });
  const fichesCip = (cip) => q("SELECT COUNT(*) FROM t_famille WHERE int_CIP = '" + cip + "D'");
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
  /* decision du 06/12 (« Oui, sans boîte ») : tout refus de la creation du detail s'ecrit dans la fenetre. Compteur
     pose sur la boite de message et alert(), le masque d'attente (cfg.wait) excepte : une boite ouverte puis refermee
     aussitot est comptee. */
  const poserCompteur = () => p.evaluate(() => {
    if (window.e2eBoites) { return; }
    window.e2eBoites = [];
    const noter = (t) => window.e2eBoites.push(String(t || '?').replace(/<[^>]*>/g, '').slice(0, 120));
    const proto = Ext.window.MessageBox.prototype, show = proto.show;
    proto.show = function (cfg) { if (!(cfg && cfg.wait)) { noter(cfg && (cfg.msg || cfg.title)); } return show.apply(this, arguments); };
    if (Ext.Msg && Ext.Msg.hasOwnProperty('show')) { const s2 = Ext.Msg.show; Ext.Msg.show = function (cfg) { if (!(cfg && cfg.wait)) { noter(cfg && (cfg.msg || cfg.title)); } return s2.apply(this, arguments); }; }
    const al = window.alert;
    window.alert = function (t) { noter(t); return al.apply(this, arguments); };
  });
  const boitesComptees = () => p.evaluate(() => (window.e2eBoites || []).slice());
  /* une boite comptee (ancien code) est refermee, pour juger le cas suivant seul */
  const fermerBoites = async () => {
    for (let i = 0; i < 3; i++) {
      const okBtn = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first();
      if (await okBtn.count() === 0) { return; }
      await okBtn.click().catch(() => {});
      await p.waitForTimeout(400);
    }
  };
  /* texte reellement visible dans la fenetre, a l'ecran (zone dans la hauteur de la page) */
  const messageFenetre = () => p.evaluate(() => {
    const w = window.winModifArticleOuverte, z = w && !w.isDestroyed ? w.down('#messageCreationDetail') : null;
    if (!z || !z.isVisible(true) || !z.getEl()) { return { texte: '', html: '', aLEcran: false }; }
    const r = z.getEl().dom.getBoundingClientRect();
    const corps = z.inputEl || z.bodyEl || z.getEl();
    return { texte: corps.dom.textContent.trim(), html: corps.dom.innerHTML, aLEcran: r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight };
  });
  const taperChamp = async (itemId, texte) => {
    const id = await p.evaluate((i) => window.winModifArticleOuverte.down('#' + i).inputEl.dom.id, itemId);
    await p.locator('#' + id).scrollIntoViewIfNeeded();
    await p.click('#' + id);
    /* selectOnFocus selectionne le texte en differe : attendre, sinon le 1er chiffre tape est remplace par le 2e */
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    if (texte) { await p.keyboard.type(texte, { delay: 40 }); }
    await p.waitForTimeout(400);
  };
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
    /* 3e passage Codex (point 5) : compteur pose avant le 1er clic, une boite ouverte puis refermee est comptee */
    await poserCompteur();
    const b1 = (await boitesComptees()).length;
    const r1 = await enregistrer();
    const f1 = await lireFenetre();
    const boites1 = (await boitesComptees()).slice(b1);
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
    ok('1. Cause écrite sous le champ « ' + sous1 + ' », aucune boîte de message (option a, 06/12)', !msg1 && boites1.length === 0 && /contenance/i.test(sous1) && /2 à 5000/.test(sous1), 'boîte : ' + msg1 + ' / comptées : ' + boites1.join(' | ') + ' / champ : ' + sous1);
    if (msg1) {
      await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click();
      await p.waitForTimeout(500);
    }
    /* 1b. contenance 1 validee par Entree (decision du 06/12, « Oui, sans boîte ») : avant, boite « Valeur incorrecte » */
    await poserCompteur();
    for (const valeur of ['1', '0']) {
      await taperContenance(valeur);
      const b = (await boitesComptees()).length;
      await p.keyboard.press('Enter');
      await p.waitForTimeout(800);
      const bx = (await boitesComptees()).slice(b);
      const sous = await p.evaluate(() => {
        const f = window.winModifArticleOuverte.down('#int_NUMBERDETAIL');
        const el = f.errorEl;
        return { vu: el && el.isVisible(true) && el.dom.getBoundingClientRect().height > 0 ? el.dom.textContent.trim() : '', focus: !!f.hasFocus };
      });
      ok('1b. Contenance ' + valeur + ' + Entrée : cause sous le champ (« ' + sous.vu + ' »), curseur resté dans le champ, aucune boîte, aucune requête',
        bx.length === 0 && /2 à 5000/.test(sous.vu) && sous.focus && creations.length === 0, JSON.stringify({ bx, sous }));
      if (bx.length) {
        await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click().catch(() => {});
        await p.waitForTimeout(500);
      }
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
    /* 07/12, decision de l'utilisateur : PAF et PAT ne sont pas independants ; le detail cree porte un PAT egal a son PAF */
    const pat2 = d2.length === 1 ? q("SELECT CONCAT_WS('|', int_PAF, int_PAT) FROM t_famille WHERE lg_FAMILLE_ID = '" + d2[0] + "'") : '';
    ok('2. PAT lié au PAF : fiche détail, PAT = PAF = ' + pafAttendu + ' (PAF boîte ' + PAFX + ')', pat2 === pafAttendu + '|' + pafAttendu, pat2);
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
    await poserCompteur();
    const b3 = (await boitesComptees()).length;
    const r3 = await enregistrer();
    await p.waitForTimeout(1000);
    const msg3 = await messageFenetre();
    const boites3 = (await boitesComptees()).slice(b3);
    ok('3. CIP ' + CIPY + 'D déjà utilisé : refus du serveur', r3 && r3.success === false && /déjà utilisé/.test(r3.errors || ''), JSON.stringify(r3));
    /* decision du 06/12 : le refus s'ecrit dans la fenetre, en clair et a l'ecran, aucune boite de message */
    ok('3. Refus écrit dans la fenêtre, à l\'écran, mot pour mot : « ' + msg3.texte + ' »', msg3.aLEcran && r3 && msg3.texte === String(r3.errors || '').trim() && !/undefined/.test(msg3.texte),
      JSON.stringify(msg3) + ' / serveur : ' + (r3 && r3.errors));
    ok('3. Aucune boîte de message', boites3.length === 0, boites3.join(' | '));
    await fermerBoites();
    ok('3. Aucune fiche détail pour cette boîte, boîte inchangée, fenêtre ouverte', details(IDY).length === 0 && (await lireFenetre()).ouverte
      && q("SELECT CONCAT_WS('|', IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + IDY + "'") === avant[IDY].exist + '|' + avant[IDY].nb);

    /* 3b. echec HTTP (page HTML renvoyee) : cause dans la fenetre, la page HTML n'est pas affichee. 4e passage Codex
       (07/12) : deux codes, 500 puis 503, et la phrase entiere comparee a la ligne d'etat recue par le navigateur (un
       message constant passait) */
    for (const code of [500, 503]) {
      let appels3b = 0;
      await p.route('**/produit/create-detail', (rt) => { appels3b++; return rt.fulfill({ status: code, contentType: 'text/html', body: '<html><body><h1>Erreur interne ZZ</h1><script>window.e2eInjecte=1</script></body></html>' }); });
      let msg3b, boites3b, etat3b = '';
      try {
        const b = (await boitesComptees()).length;
        const rep = p.waitForResponse((r) => /produit\/create-detail/.test(r.url()), { timeout: 8000 }).catch(() => null);
        await enregistrer();
        const r3b = await rep;
        etat3b = r3b ? r3b.statusText() : '';
        await p.waitForTimeout(1000);
        msg3b = await messageFenetre();
        boites3b = (await boitesComptees()).slice(b);
      } finally {
        await p.unroute('**/produit/create-detail');
      }
      const attendu3b = "Le détail n'a pas été créé : le serveur a répondu " + code + (etat3b ? ' (' + etat3b + ')' : '') + '.';
      ok('3b. Échec HTTP ' + code + " : cause écrite dans la fenêtre, à l'écran, mot pour mot (« " + msg3b.texte + ' »), sans la page HTML', appels3b === 1 && msg3b.aLEcran
        && msg3b.texte === attendu3b && !/Erreur interne ZZ|<h1|déjà utilisé/.test(msg3b.html) && !(await p.evaluate(() => window.e2eInjecte)), JSON.stringify(msg3b) + ' / attendu ' + attendu3b);
      ok('3b. ' + code + ' : aucune boîte de message, aucune fiche, fenêtre ouverte', boites3b.length === 0 && details(IDY).length === 0 && (await lireFenetre()).ouverte, boites3b.join(' | '));
      await fermerBoites();
    }

    /* 3f (3e passage Codex, points 4 et 5) : refus JSON contenant des balises et une entite, rendu a la lettre */
    const motif3f = 'Refus <b>ZZ</b> &amp; <i>fin</i>';
    let appels3f = 0;
    await p.route('**/produit/create-detail', (rt) => { appels3f++; return rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: false, errors: motif3f }) }); });
    let msg3f, boites3f, balises3f;
    try {
      const b = (await boitesComptees()).length;
      await enregistrer();
      await p.waitForTimeout(800);
      msg3f = await messageFenetre();
      boites3f = (await boitesComptees()).slice(b);
      balises3f = await p.evaluate(() => { const z = window.winModifArticleOuverte.down('#messageCreationDetail'); return z && z.getEl() ? z.getEl().dom.querySelectorAll('b, i').length : -1; });
    } finally {
      await p.unroute('**/produit/create-detail');
    }
    ok('3f. Refus avec balises écrit à la lettre (« ' + msg3f.texte + ' »), aucune balise interprétée, aucune boîte', appels3f === 1 && msg3f.aLEcran
      && msg3f.texte === motif3f && balises3f === 0 && boites3f.length === 0, JSON.stringify({ msg3f, balises3f, boites3f }));
    await fermerBoites();

    /* 3c. prix d'achat superieur au prix de vente, puis 3d. prix de vente vide : refus a l'ecran, sans requete */
    for (const [cas, paf, prix, motif] of [['3c', '50', '10', /prix d'achat doit etre inferieur au prix de vente/i], ['3d', '50', '', /champs obligatoires/i]]) {
      await taperChamp('int_PAF', paf);
      await taperChamp('int_PRICE', prix);
      const n = creations.length, b = (await boitesComptees()).length, e = ecritures.length;
      const avantClic = await lireFenetre();
      const r = await enregistrer();
      const m = await messageFenetre();
      const bx = (await boitesComptees()).slice(b);
      ok(cas + '. Prix d\'achat ' + paf + ', prix de vente « ' + prix + ' » : refus dans la fenêtre, à l\'écran (« ' + m.texte + ' »), aucune requête, aucune boîte',
        r === null && creations.length === n && ecritures.length === e && fichesCip(CIPY) === '0' && m.aLEcran && motif.test(m.texte) && bx.length === 0 && details(IDY).length === 0 && (await lireFenetre()).ouverte,
        JSON.stringify({ avantClic, r, m, bx, ecritures: ecritures.slice(e) }));
      await fermerBoites();
    }
    /* 3e (3e passage Codex, point 3) : un refus ancien ne reste pas affiche quand la contenance est refusee ensuite,
       au clic comme par Entree (la zone porte encore le refus du cas 3d) */
    for (const voie of ['clic', 'Entrée']) {
      if (voie === 'Entrée') {
        await taperContenance('5');
        await enregistrer();
        const prep = await messageFenetre();
        ok('3e. Préparation : un refus est affiché dans la fenêtre (« ' + prep.texte + ' »)', prep.texte !== '' && details(IDY).length === 0);
      }
      await taperContenance('1');
      const b = (await boitesComptees()).length, n = creations.length, e = ecritures.length;
      if (voie === 'clic') { await enregistrer(); } else { await p.keyboard.press('Enter'); await p.waitForTimeout(800); }
      const m = await messageFenetre();
      const sous = await p.evaluate(() => { const f = window.winModifArticleOuverte.down('#int_NUMBERDETAIL'); return f.errorEl && f.errorEl.isVisible(true) ? f.errorEl.dom.textContent.trim() : ''; });
      const bx = (await boitesComptees()).slice(b);
      ok('3e. Contenance 1 (' + voie + ') après un autre refus : seule la cause de la contenance est affichée (zone : « ' + m.texte + ' », champ : « ' + sous + ' »)',
        m.texte === '' && /2 à 5000/.test(sous) && bx.length === 0 && creations.length === n && ecritures.length === e && fichesCip(CIPY) === '0', JSON.stringify({ m, sous, bx, ecritures: ecritures.slice(e) }));
      await fermerBoites();
    }
    /* 3g (07/12, Codex 3e passage) : designation faite d'espaces, puis reserve activee sans seuils ; si l'ecran de
       creation du detail les rend modifiables, le refus s'ecrit dans la fenetre, sans requete ni boite ; sinon, ils ne
       sont pas proposes (la creation reprend les valeurs de la boite) */
    await taperContenance('5');
    await taperChamp('int_PAF', '1');
    await taperChamp('int_PRICE', '50');
    const acces = await p.evaluate(() => {
      const w = window.winModifArticleOuverte, f = (i) => w.down('#' + i);
      const ouvert = (c) => !!(c && c.isVisible(true) && !c.isDisabled() && !c.readOnly);
      return { nom: ouvert(f('str_NAME')), reserve: ouvert(f('bool_RESERVE')), seuil: ouvert(f('int_SEUIL_RESERVE')), mini: ouvert(f('int_SEUIL_MINI_RAYON')) };
    });
    const essai3g = async (libelle, preparer, motif) => {
      await preparer();
      const n = creations.length, b = (await boitesComptees()).length, e = ecritures.length;
      const r = await enregistrer();
      const m = await messageFenetre();
      const bx = (await boitesComptees()).slice(b);
      ok('3g. ' + libelle + ' : refus dans la fenêtre (« ' + m.texte + ' »), aucune écriture envoyée, aucune boîte, aucune fiche ' + CIPY + 'D',
        r === null && creations.length === n && ecritures.length === e && m.aLEcran && motif.test(m.texte) && bx.length === 0 && fichesCip(CIPY) === '0' && (await lireFenetre()).ouverte,
        JSON.stringify({ r, m, bx, ecritures: ecritures.slice(e) }));
      await fermerBoites();
    };
    if (acces.nom) {
      const nomAvant = await p.evaluate(() => window.winModifArticleOuverte.down('#str_NAME').getValue());
      await essai3g("Désignation faite d'espaces", () => taperChamp('str_NAME', '   '), /designation de l'article est obligatoire/i);
      await p.evaluate((v) => window.winModifArticleOuverte.down('#str_NAME').setValue(v), nomAvant);
    } else {
      ok("3g. Désignation non modifiable à la création du détail (reprise de la boîte) : aucun refus possible à l'écran", true, JSON.stringify(acces));
    }
    /* 4e passage Codex (07/12) : la case est proposee a la creation du detail ; sans elle, les refus de seuil ne seraient
       pas joues et le cas passerait */
    ok('3g. Préparation : la case « réserve » est proposée à la création du détail', acces.reserve, JSON.stringify(acces));
    if (acces.reserve) {
      /* case cochee par un vrai clic, comme l'utilisateur ; les seuils apparaissent alors */
      const idRes = await p.evaluate(() => { const c = window.winModifArticleOuverte.down('#bool_RESERVE'); return (c.inputEl || c.getEl()).dom.id; });
      await p.locator('#' + idRes).scrollIntoViewIfNeeded();
      await p.click('#' + idRes);
      await p.waitForTimeout(600);
      Object.assign(acces, await p.evaluate(() => {
        const w = window.winModifArticleOuverte, f = (i) => w.down('#' + i);
        const ouvert = (c) => !!(c && c.isVisible(true) && !c.isDisabled() && !c.readOnly);
        return { seuil: ouvert(f('int_SEUIL_RESERVE')), mini: ouvert(f('int_SEUIL_MINI_RAYON')) };
      }));
      ok('3g. Réserve cochée par le clic : seuil réserve et seuil mini rayon modifiables', acces.seuil && acces.mini, JSON.stringify(acces));
    }
    if (acces.reserve && acces.seuil && acces.mini) {
      await essai3g('Réserve activée, seuils à 0', async () => {
        await taperChamp('int_SEUIL_RESERVE', '0');
        await taperChamp('int_SEUIL_MINI_RAYON', '0');
      }, /seuil reserve et le seuil mini rayon/i);
      await essai3g('Réserve activée, seuil réserve 4, seuil mini rayon vide', async () => {
        await taperChamp('int_SEUIL_RESERVE', '4');
        await taperChamp('int_SEUIL_MINI_RAYON', '');
      }, /seuil mini rayon doit etre renseigne/i);
      await essai3g('Réserve activée, seuil réserve 0, seuil mini rayon 3', async () => {
        await taperChamp('int_SEUIL_RESERVE', '0');
        await taperChamp('int_SEUIL_MINI_RAYON', '3');
      }, /seuil reserve doit etre renseigne/i);
      ok('3g. Préparation : la case « réserve » a bien été cochée par le clic', await p.evaluate(() => window.winModifArticleOuverte.down('#bool_RESERVE').getValue() === true));
      await p.evaluate(() => { window.winModifArticleOuverte.down('#bool_RESERVE').setValue(false); });
    } else {
      ok("3g. Réserve non modifiable à la création du détail : aucun refus de seuil possible à l'écran", true, JSON.stringify(acces));
    }
    /* ---- 4. appels directs (defaut n° 4) ---- */
    const corps = (z, c, prix, paf) => ({ lgFamilleId: z[0], intCip: z[1], strDescription: z[4], intQteDetail: c, intNumberDetail: c, intPrice: prix, intPriceTips: prix,
      intPaf: paf, intPat: paf, intTauxMarque: 0, boolReserve: false, intSeuilReserve: 0, intStockReaprovisonement: 0, intQteReapprovisionnement: 0,
      boolDeconditionne: 1, boolDeconditionneExist: 1 });
    const creer = (api, b) => api('POST', '../api/v1/produit/create-detail', b);
    const [Z1, Z2] = Z;
    const c4 = 3, paf1 = Math.floor(Number(Z1[2]) / c4), paf2 = Math.floor(Number(Z2[2]) / c4);

    /* 4a. emplacement secondaire (Codex, 2e passage : une ressource qui transmettrait toujours « 1 » au controle laissait
       le test unitaire vert). Un depot et un utilisateur d'essai (copie du compte e2e, meme profil, rattache au depot),
       retires a la fin. Par l'ecran : connexion, Fiche article, recherche de la boite : « Créer le détail » n'est pas
       proposee. Puis le corps que l'ecran enverrait, depuis cette session, pour deux boites (contenances 3 et 12) :
       refus « emplacement principal », aucune fiche, aucun code, aucun stock, boite inchangee. Un corps semblable (sans parentFamilleId), depuis
       l'emplacement principal, est accepte plus bas (Z1, prix d'achat juste, droit P_UPDATE_PAF retire le temps de l'appel) :
       le refus tient a l'emplacement (le meme compte n'est pas rejoue depuis le principal). */
    {
      const sfx = String(Date.now()).slice(-9);
      const DEP = 'ZZE2E-DEP-' + sfx, UDEP = 'ZZE2E-U-' + sfx, LDEP = 'zze2e_dep_' + sfx;
      const refsUser = q("SELECT GROUP_CONCAT(CONCAT(c.TABLE_NAME, '.', c.COLUMN_NAME) SEPARATOR ',') FROM information_schema.COLUMNS c JOIN information_schema.TABLES t"
        + " ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME AND t.TABLE_TYPE = 'BASE TABLE' WHERE c.TABLE_SCHEMA = DATABASE()"
        + " AND c.COLUMN_NAME IN ('lg_USER_ID', 'user_id', 'lg_CREATED_BY', 'lg_UPDATED_BY') AND c.TABLE_NAME NOT IN ('t_user', 't_role_user')").split(',');
      const tracesUser = () => q('SELECT ' + refsUser.map((tc) => { const [t, c] = tc.split('.'); return '(SELECT COUNT(*) FROM `' + t + '` WHERE `' + c + "` = '" + UDEP + "')"; }).join(' + '));
      const zones = (z) => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_famille WHERE int_CIP = '" + z[1] + "D'), (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE = '" + z[1] + "D'),"
        + " (SELECT COUNT(*) FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID WHERE f.int_CIP = '" + z[1] + "D'),"
        + " (SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_PARENT_ID = '" + z[0] + "' AND dt_CREATED >= '" + DEBUT + "'))");
      const resteZ = () => q("SELECT GROUP_CONCAT(" + RESTE + " ORDER BY lg_FAMILLE_ID SEPARATOR '#') FROM t_famille WHERE lg_FAMILLE_ID IN ('" + Z1[0] + "', '" + Z2[0] + "')");
      const resteZAvant = resteZ();
      let sdep = null;
      try {
        exec("INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME, str_PHONE, dt_CREATED, dt_UPDATED,"
          + " str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION) SELECT '" + DEP + "', lg_COMPTE_CLIENT_ID, 'DEPOT ZZE2E DETAIL', 'ZZE2E', 'ESSAI', 'ZZE2E', 'Depot', '0700000000', NOW(), NOW(),"
          + " 'enable', '2', 0 FROM t_compte_client LIMIT 1;"
          + " CREATE TEMPORARY TABLE zze2e_u AS SELECT * FROM t_user WHERE str_LOGIN = '" + require('../outils/poste').LOGIN + "';"
          + " UPDATE zze2e_u SET lg_USER_ID = '" + UDEP + "', str_LOGIN = '" + LDEP + "', lg_EMPLACEMENT_ID = '" + DEP + "', str_FIRST_NAME = 'ZZE2E', str_LAST_NAME = 'Depot';"
          + " INSERT INTO t_user SELECT * FROM zze2e_u; DROP TEMPORARY TABLE zze2e_u;"
          + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) SELECT CONCAT('ZZE2E-RU-', '" + sfx + "'), lg_ROLE_ID, '" + UDEP + "', NOW(), NOW()"
          + " FROM t_role_user WHERE lg_USER_ID = (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + require('../outils/poste').LOGIN + "') LIMIT 1;");
        ok('4a. Préparation : dépôt ' + DEP + ' et utilisateur d\'essai rattaché au dépôt', q("SELECT CONCAT_WS('|', u.lg_EMPLACEMENT_ID, (SELECT COUNT(*) FROM t_role_user r WHERE r.lg_USER_ID = u.lg_USER_ID))"
          + " FROM t_user u WHERE u.lg_USER_ID = '" + UDEP + "'") === DEP + '|1');
        sdep = await A.connecter(LDEP);
        const pd = sdep.p;
        await pd.setViewportSize({ width: 1280, height: 600 });
        await pd.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
        await C.ouvrirEcran(pd, 'famillemanager');
        await pd.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
        await C.vues.cliquer(pd, '#rechecher');
        await pd.keyboard.press('Control+A');
        await pd.keyboard.type(Z1[1], { delay: 20 });
        const repDep = pd.waitForResponse((r) => /produit-search\/fiche/.test(r.url()), { timeout: 30000 }).catch(() => null);
        await pd.keyboard.press('Enter');
        await repDep;
        await pd.waitForTimeout(1500);
        const ligneDep = pd.locator('.x-grid-row').filter({ visible: true, hasText: Z1[1] }).first();
        const lignes = await pd.locator('.x-grid-row').filter({ visible: true, hasText: Z1[1] }).count();
        let iconeDep = 0, menuDep = [];
        if (lignes > 0) {
          iconeDep = await ligneDep.locator('.fa-action-detail').count();
          if (await ligneDep.locator('.fa-action-plus').count() > 0) {
            await ligneDep.locator('.fa-action-plus').first().click({ timeout: 10000 });
            await pd.waitForTimeout(600);
            menuDep = await pd.locator('.x-menu-item').filter({ visible: true }).allTextContents();
            await pd.keyboard.press('Escape');
          }
        }
        ok('4a. Dépôt, Fiche article, boîte ' + Z1[1] + ' (' + lignes + ' ligne(s) affichée(s)) : « Créer le détail » non proposé (icône ' + iconeDep + ', menu « ' + menuDep.join(' / ') + ' »)',
          iconeDep === 0 && !menuDep.some((t) => /Créer le détail/.test(t)));
        for (const [z, c] of [[Z1, c4], [Z2, 12]]) {
          const pafz = Math.floor(Number(z[2]) / c);
          const avantZ = zones(z);
          const r = await creer(sdep.api, Object.assign(corps(z, c, Number(z[3]), pafz), { parentFamilleId: z[0] }));
          ok('4a. Dépôt, boîte ' + z[1] + ', contenance ' + c + ' : refus « emplacement principal », aucune fiche, aucun code ' + z[1] + 'D, aucun stock',
            r.success === false && (r.errors || '') === "La création des fiches détail se fait uniquement depuis l'emplacement principal." && zones(z) === avantZ && avantZ === '0|0|0|0',
            JSON.stringify(r).slice(0, 200) + ' / ' + zones(z));
        }
        ok('4a. Boîtes inchangées après les refus', resteZ() === resteZAvant);
        ok('4a. Aucune erreur JavaScript (dépôt)', sdep.erreurs.length === 0, sdep.erreurs.join(' | '));
      } finally {
        if (sdep) { await require('./commun-deconditionnement').fermer(sdep.b); }
        /* fiche creee a tort (code faux) : retiree, pour juger la suite seule */
        if (IDS.flatMap(details).length) { nettoyer(avant); }
        const effacer = refsUser.map((tc) => { const [t, c] = tc.split('.'); return 'DELETE FROM `' + t + '` WHERE `' + c + "` = '" + UDEP + "';"; }).join(' ');
        exec(effacer + " DELETE FROM t_role_user WHERE lg_USER_ID = '" + UDEP + "'; DELETE FROM t_user WHERE lg_USER_ID = '" + UDEP + "';"
          + " DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '" + DEP + "';");
        ok('4a. Nettoyage : dépôt, utilisateur d\'essai et ses traces (connexion, journal) retirés', tracesUser() === '0'
          && q("SELECT (SELECT COUNT(*) FROM t_user WHERE lg_USER_ID = '" + UDEP + "') + (SELECT COUNT(*) FROM t_role_user WHERE lg_USER_ID = '" + UDEP + "')"
            + " + (SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '" + DEP + "')") === '0');
      }
    }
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
    /* 07/12 (PAF et PAT lies, decision de l'utilisateur) : le corps porte le PAT que l'ecran envoyait (PAF de la boite) ;
       la fiche doit porter PAT = PAF */
    const modifie = await creer(sess.api, Object.assign(corps(Z2, c4, Number(Z2[3]), paf2 + 3), { intPat: Number(Z2[2]) }));
    const dz2 = details(Z2[0]);
    const fiche2 = dz2.length ? q("SELECT CONCAT_WS('|', f.int_PAF, (SELECT MAX(g.int_PAF) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID), f.int_PAT) FROM t_famille f WHERE f.lg_FAMILLE_ID = '" + dz2[0] + "'") : '';
    ok('4. Avec le droit P_UPDATE_PAF, prix d\'achat modifié ' + (paf2 + 3) + ' : accepté comme avant, fiche = code grossiste ; PAT envoyé ' + Z2[2] + ' (PAF boîte), PAT en base = PAF', modifie.success === true && dz2.length === 1 && fiche2 === [paf2 + 3, paf2 + 3, paf2 + 3].join('|'),
      JSON.stringify(modifie).slice(0, 150) + ' / ' + fiche2);

    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    await require("./commun-deconditionnement").fermer(sess.b); /* 07/12 (Codex) : une fermeture en echec n'empeche plus le nettoyage */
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
