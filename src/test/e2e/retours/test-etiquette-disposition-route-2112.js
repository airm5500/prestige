/* ETIQUETTE PERSONNALISEE A L'IMPRESSION APRES UNE ENTREE EN STOCK (plan du 20/12, point 5). Par l'ecran, admin.
 * Defaut : « si a la fin d'une entree en stock je personnalise mon etiquette (je retire le grossiste) et que j'imprime,
 * il garde le grossiste ». La disposition du code-barres (Etiquettage Pro > Personnalisation) etait ignoree par /Etiquete.
 * Deroule :
 *  A. sans disposition du code-barres 38 x 21,2 : vraie entree d'un BL d'essai (ZZE2E), « imprimer les etiquettes » Oui,
 *     Impression Prestige, « Generer le PDF » : dessin d'origine (grossiste - date), texte et positions identiques a la
 *     reference relevee sur l'ancien code (EDR_REF : fichier ecrit au 1er passage, compare ensuite) ;
 *  B. Personnalisation : type Code-barres, planche 38 x 21,2, Grossiste decoche, Valider (enregistre en base) ;
 *  C. 2e vraie entree de BL, « Generer le PDF » : le grossiste n'y est plus ; pharmacie, designation, CIP, prix, date y
 *     sont ; le code-barres se lit (decodeur independant) et donne le CIP ; delai d'affichage plafonne ;
 *  D. panier (Impression Prestige, source panier) et ligne de la gestion des etiquettes : meme contenu ;
 *  E. impression interne d'Etiquettage Pro (assistant) pour le meme produit : meme contenu ;
 *  F. bilan : la ligne t_etiquette_disposition remise exactement, BL, commandes, lots, mouvements, etiquettes retires,
 *     produit et stock remis.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { ouvrirMenu } = require('../outils/vues');
const fs = require('fs');
const os = require('os');
const path = require('path');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const DOSSIER = fs.mkdtempSync(path.join(os.tmpdir(), 'edr-'));
const PLAFOND_MS = 6000;
const CLE = 'CODE128|38.0x21.2';
const ID = 'ZZE2E-EDR';
const ETQ = ID + '-ETQ';
const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
const STAMP = String(Date.now()).slice(-6);
const BLS = [1, 2].map((n) => ({ BL: `${ID}-BL${n}`, DET: `${ID}-BLD${n}`, ORD: `${ID}-ORD${n}`, REF: `ZZE2E${n}${STAMP}` }));
const [P, G, STOCK, CIP, GNOM, PNOM, PPRIX] = q("SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.lg_GROSSISTE_ID, s.int_NUMBER_AVAILABLE, f.int_CIP, g.str_LIBELLE, f.str_DESCRIPTION, f.int_PRICE) FROM t_famille f"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_LIBELLE REGEXP '^[A-Z][A-Z]{3,9}$'"
  + " LEFT JOIN t_typeetiquette t ON t.lg_TYPEETIQUETTE_ID = f.lg_TYPEETIQUETTE_ID"
  + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 0 AND f.int_PRICE > 0 AND f.int_PAF > 0 AND s.int_NUMBER_AVAILABLE BETWEEN 3 AND 50"
  + " AND (t.str_CODE IS NULL OR t.str_CODE = 'CODE128') AND f.int_CIP REGEXP '^[0-9]{7}$' AND f.str_DESCRIPTION REGEXP '^[A-Z]{4}'"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " ORDER BY f.lg_FAMILLE_ID LIMIT 1").split('|');
const SAUVE = ['t_famille', 't_famille_stock', 't_famille_grossiste'];
const DISPOS_AVANT = q('SELECT IFNULL(GROUP_CONCAT(CONCAT(cle, MD5(contenu), IFNULL(modifie_par, \'\'), dt_UPDATED) ORDER BY cle), \'\') FROM t_etiquette_disposition');

function sauver() {
  q('DROP TABLE IF EXISTS e2e_edr_disposition; CREATE TABLE e2e_edr_disposition AS SELECT * FROM t_etiquette_disposition;');
  /* panier d'un autre (s'il y en a) : statut et date remis exactement, l'impression du panier les solde */
  q("DROP TABLE IF EXISTS e2e_edr_panier; CREATE TABLE e2e_edr_panier AS SELECT lg_ETIQUETTE_ID, str_STATUT, dt_UPDATED FROM t_etiquette WHERE str_STATUT = 'is_Process';");
  SAUVE.forEach((t) => q(`DROP TABLE IF EXISTS e2e_edr_${t}; CREATE TABLE e2e_edr_${t} AS SELECT * FROM ${t} WHERE lg_FAMILLE_ID = '${P}';`));
}
function remettre() {
  BLS.forEach(({ BL, DET, ORD, REF }) => {
    q(`DELETE FROM HMvtProduit WHERE pkey = '${DET}'; DELETE FROM MvtTransaction WHERE pkey = '${BL}';`
      + `DELETE FROM t_lot WHERE str_REF_LIVRAISON = '${REF}'; DELETE FROM notification WHERE entity_ref = '${BL}';`
      + `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND str_DESCRIPTION LIKE '%${REF}%';`
      + `DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}';`
      + `DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${ORD}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${ORD}';`);
  });
  if (P) {
    const susp = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", s.lg_SUGGESTION_RESERVE_ID, "'")), "''") FROM t_suggestion_reserve s WHERE s.dt_CREATED >= '${debut}' AND s.str_ORIGINE = 'AUTOMATIQUE'`
      + ` AND NOT EXISTS (SELECT 1 FROM t_suggestion_reserve_detail d WHERE d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID AND d.lg_FAMILLE_ID <> '${P}')`);
    q(`DELETE FROM t_suggestion_reserve_detail WHERE lg_FAMILLE_ID = '${P}' AND dt_CREATED >= '${debut}'; DELETE FROM t_suggestion_reserve WHERE lg_SUGGESTION_RESERVE_ID IN (${susp});`);
  }
  q(`DELETE FROM t_etiquette WHERE lg_ETIQUETTE_ID LIKE '${ID}%';`);
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e2e_edr_panier'") === '1') {
    q('UPDATE t_etiquette t JOIN e2e_edr_panier s ON s.lg_ETIQUETTE_ID = t.lg_ETIQUETTE_ID SET t.str_STATUT = s.str_STATUT, t.dt_UPDATED = s.dt_UPDATED; DROP TABLE e2e_edr_panier;');
  }
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e2e_edr_disposition'") === '1') {
    /* table globale : remise exacte de toutes ses lignes */
    q('DELETE FROM t_etiquette_disposition; INSERT INTO t_etiquette_disposition SELECT * FROM e2e_edr_disposition; DROP TABLE e2e_edr_disposition;');
  }
  if (q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'e2e_edr_t_famille'") === '1') {
    SAUVE.forEach((t) => {
      const cols = q(`SELECT GROUP_CONCAT(CONCAT('\`', COLUMN_NAME, '\` = VALUES(\`', COLUMN_NAME, '\`)')) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}'`);
      q(`INSERT INTO ${t} SELECT * FROM e2e_edr_${t} ON DUPLICATE KEY UPDATE ${cols}; DROP TABLE e2e_edr_${t};`);
    });
  }
}
function creerBL({ BL, DET, ORD, REF }) {
  q(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
    + ` SELECT '${ORD}', '${REF}', 1, '${G}', u.lg_USER_ID, 'is_Process', NOW(), NOW(), 0, 0, 0 FROM t_user u WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID)`
    + ` SELECT '${BL}', '${REF}', NOW(), 2 * f.int_PAF, 0, 2 * f.int_PAF, '${ORD}', 'enable', NOW(), NOW(), u.lg_USER_ID FROM t_famille f, t_user u WHERE f.lg_FAMILLE_ID = '${P}' AND u.str_LOGIN = '${ENV_E2E.LOGIN}';`
    + `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)`
    + ` SELECT '${DET}', '${G}', f.lg_FAMILLE_ID, '${BL}', 2, 0, 0, f.int_PRICE, f.int_PRICE, f.int_PAF, f.int_PAF, f.lg_ZONE_GEO_ID, 'enable', NOW(), NOW(), 0, 0, (SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = f.lg_FAMILLE_ID AND lg_EMPLACEMENT_ID = '1') FROM t_famille f WHERE f.lg_FAMILLE_ID = '${P}';`);
}
function ecrirePdf(binaire, nom) {
  const f = path.join(DOSSIER, nom + '-' + Date.now() + '.pdf');
  fs.writeFileSync(f, Buffer.from(binaire, 'latin1'));
  return f;
}
const texteDuPdf = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-raw', '-f', '1', '-l', '1', f, '-'], { encoding: 'utf8' });
/* mots de la 1re page avec leur position (pdftotext -bbox), pour comparer au dessin d'origine */
function motsPositions(f) {
  const h = execFileSync('pdftotext', ['-enc', 'UTF-8', '-bbox', '-f', '1', '-l', '1', f, '-'], { encoding: 'utf8' });
  return [...h.matchAll(/<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)<\/word>/g)].map((m) => [m[5], m[1], m[2], m[3], m[4]].join(' '));
}
function decoder(f) {
  execFileSync('pdftoppm', ['-r', '600', '-png', '-f', '1', '-l', '1', f, f.replace('.pdf', '')]);
  const png = fs.readdirSync(DOSSIER).filter((x) => x.startsWith(path.basename(f, '.pdf') + '-') && x.endsWith('.png')).map((x) => path.join(DOSSIER, x))[0];
  return JSON.parse(execFileSync('python3', ['-I', '-c', 'import sys, json, zxingcpp\nfrom PIL import Image\nprint(json.dumps([{"format": str(x.format), "texte": x.text}'
    + ' for x in zxingcpp.read_barcodes(Image.open(sys.argv[1]))]))', png], { encoding: 'utf8' }));
}

(async () => {
  remettre();
  ok('Précondition : produit en stock, CIP unique à 7 chiffres, grossiste au nom distinctif, type code-barres', !!P && !!GNOM && Number(STOCK) >= 3, [P, CIP, GNOM, PNOM].join(' / '));
  if (!P) { process.exit(1); }
  const err = [];
  let b = null;
  try {
    sauver();
    /* A : pas de disposition du code-barres 38 x 21,2 (les autres restent) */
    q(`DELETE FROM t_etiquette_disposition WHERE cle = '${CLE}'`);
    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    /* resumes de l'apercu (impression/resume), dans l'ordre d'arrivee des reponses */
    const resumes = [];
    p.on('response', async (r) => { if (/impression\/resume/.test(r.url())) { try { const o = await r.json(); resumes.push({ demande: JSON.parse(r.request().postData() || '{}'), total: o.total }); } catch (e) { /* rien */ } } });
    let capture = null, tCapture = 0;
    await ctx.route('**/Etiquete?**', (route) => { if (route.request().resourceType() === 'document') { capture = route.request().url(); tCapture = Date.now(); return route.abort(); } return route.continue(); });
    ctx.on('page', (pop) => { if (pop !== p) { pop.close().catch(() => {}); } });
    const attendre = async () => { await p.waitForTimeout(250); await p.waitForFunction(() => !Ext.Ajax.isLoading(), null, { timeout: 60000 }); await p.waitForTimeout(300); };
    /* vrai clic sur un bouton ExtJS */
    const cliquer = async (sel) => {
      const id = await p.evaluate((s) => { const x = Ext.ComponentQuery.query(s).filter((c) => c.isVisible(true))[0]; return x ? x.getEl().id : null; }, sel);
      if (!id) { throw new Error('bouton introuvable : ' + sel); }
      await p.click('#' + id); await attendre();
    };
    /* PDF ouvert par l'ecran : requete capturee, puis lue ; delai = clic -> PDF recu */
    const pdfApres = async (action, nom, urlDirecte) => {
      capture = urlDirecte || null;
      const t0 = Date.now();
      await action();
      for (let i = 0; i < 100 && !capture; i++) { await p.waitForTimeout(100); }
      const r = await p.evaluate(async (u) => { const x = await fetch(u); const t = new Uint8Array(await x.arrayBuffer()); let s = ''; for (let i = 0; i < t.length; i++) { s += String.fromCharCode(t[i]); } return s; }, capture || 'about:blank');
      const delai = Date.now() - t0;
      const estPdf = r.startsWith('%PDF');
      const f = estPdf ? ecrirePdf(r, nom) : null;
      return { url: capture, pdf: estPdf, delai, f, texte: f ? texteDuPdf(f) : r.slice(0, 300) };
    };
    const repondre = async (motif, bouton) => {
      await p.waitForFunction((m) => Ext.Msg.isVisible() && new RegExp(m).test(Ext.Msg.msg.getEl().dom.innerText), motif, { timeout: 60000 });
      const id = await p.evaluate((x) => Ext.Msg.down('button[itemId=' + x + ']').getEl().id, bouton);
      await p.click('#' + id);
      await p.waitForTimeout(300);
    };
    const entreeEnStock = async ({ BL }) => {
      await p.evaluate(() => { Ext.ComponentQuery.query('etiquetagepro').forEach((c) => c.destroy()); testextjs.app.getController('App').onLoadNewComponent('bonlivraisonmanager', 'Bon de livraison', ''); });
      await p.waitForFunction((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', bl) >= 0; }, BL, { timeout: 60000 });
      await p.evaluate((bl) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; g.onManageDetailsClick(g, g.getStore().findExact('lg_BON_LIVRAISON_ID', bl)); }, BL);
      await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('int_NUMBER_ETIQUETTE'), null, { timeout: 30000 });
      await p.waitForTimeout(1500);
      await p.evaluate(() => { if (!Ext.getCmp('int_NUMBER_ETIQUETTE').getValue()) { Ext.getCmp('int_NUMBER_ETIQUETTE').setValue(1); } });
      await p.click('#' + await p.evaluate(() => Ext.getCmp('btn_enterstock').getEl().id));
      await repondre('UNITÉS GRATUITES', 'yes');
      await repondre("Confirmer l'entrée en stock", 'yes');
      await repondre('impression des entrées', 'yes');
      /* ordre maitrise (cas de plaque) : le resume du panier, demande a l'ouverture avant le choix du bon, est retenu
         jusqu'a ce que celui du bon soit affiche, puis libere ; l'ecran doit garder le resume du bon */
      const retenues = [];
      await ctx.route('**/impression/resume', (route) => {
        const d = JSON.parse(route.request().postData() || '{}');
        if (d.source === 'PANIER') { retenues.push(route); } else { route.continue(); }
      });
      await repondre('imprimer les étiquettes', 'yes');
      await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('etiquetagepro')[0]; return e && e.isVisible(true) && e.down('#cartes').getLayout().getActiveItem().itemId === 'impressionPrestige'; }, null, { timeout: 60000 });
      await p.waitForFunction((bl) => { const v = Ext.ComponentQuery.query('etiquetagepro #impressionPrestige')[0];
        return v && v.etat && v.etat.pourSource === 'BL' && v.etat.pourId === bl && v.etat.total === 2; }, BL, { timeout: 60000 });
      panierRetenus.push(retenues.length);
      await ctx.unroute('**/impression/resume');
      retenues.forEach((r) => r.continue());
      /* toutes les reponses traitees par l'ecran (registre des requetes Ext vide), sans delai fixe */
      await p.waitForFunction(() => Object.keys(Ext.Ajax.requests || {}).length === 0, null, { timeout: 60000 });
      await attendre();
    };
    const panierRetenus = [];
    const genererBL = async (nom, bl) => {
      const etat = await p.evaluate(() => { const i = Ext.ComponentQuery.query('etiquetagepro #impressionPrestige')[0]; return { source: i.source(), bon: i.down('#impBon').getValue(), code: i.down('#impCode').getValue().impcode, modele: i.down('#impModele').getValue(), date: i.down('#impDate').getValue() }; });
      ok(nom + ' : Impression Prestige préremplie (bon, code-barres, 38 × 21,2)', etat.source === 'BL' && etat.bon === bl && etat.modele === 'CARRE_38X21_2', JSON.stringify(etat));
      /* ce que voit l'utilisateur : le resume du bon choisi (2 etiquettes) et « Generer le PDF » actif, quel que soit
         l'ordre d'arrivee des resumes demandes a l'ouverture (panier par defaut, puis bon) */
      const vu = await p.evaluate(() => { const i = Ext.ComponentQuery.query('etiquetagepro #impressionPrestige')[0]; return { total: i.etat && i.etat.total, resume: i.down('#impResume').getEl().dom.textContent, actif: !i.down('#impPdf').isDisabled() }; });
      ok(nom + ' : résumé du panier demandé à l\'ouverture et rendu après celui du bon (ordre de plaque reproduit)', panierRetenus[panierRetenus.length - 1] > 0, panierRetenus.join(','));
      ok(nom + ' : résumé du bon affiché (2 étiquettes), « Générer le PDF » actif', vu.total === 2 && vu.actif && /^2 étiquette/.test(vu.resume.trim()), JSON.stringify(vu));
      if (vu.total !== 2) { console.log('  resumes reçus : ' + resumes.map((x) => x.demande.source + ':' + x.demande.id + '=' + x.total).join(' , ')); }
      resumes.splice(0);
      return Object.assign(await pdfApres(() => cliquer('etiquetagepro #impPdf'), nom), { date: etat.date });
    };

    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    await p.waitForTimeout(1500);

    /* ---------------------------------------------------------------- A. sans disposition */
    creerBL(BLS[0]);
    await entreeEnStock(BLS[0]);
    ok('A : entrée en stock faite (bon clôturé)', q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BLS[0].BL}'`) === 'is_Closed');
    const a = await genererBL('A', BLS[0].BL);
    ok('A : sans disposition, PDF du dessin d\'origine avec « grossiste - date »', a.pdf && a.texte.includes(a.date ? GNOM + ' - ' + a.date : GNOM) && a.texte.includes(CIP), a.texte.slice(0, 200));
    ok('A : délai d\'affichage du PDF sous ' + PLAFOND_MS + ' ms', a.pdf && a.delai < PLAFOND_MS, a.delai + ' ms');
    if (a.pdf && process.env.EDR_REF) {
      /* positions des mots de la 1re etiquette (2 exemplaires identiques) ; la date du jour est la meme d'un passage a l'autre */
      const mots = motsPositions(a.f).join('\n');
      if (!fs.existsSync(process.env.EDR_REF)) {
        fs.writeFileSync(process.env.EDR_REF, mots);
        ok('A : référence du dessin d\'origine relevée (' + process.env.EDR_REF + ')', mots.length > 0);
      } else {
        const ref = fs.readFileSync(process.env.EDR_REF, 'utf8');
        ok('A : sans disposition, texte et positions identiques à la référence de l\'ancien code', ref === mots, ref === mots ? '' : ref.slice(0, 200) + ' <> ' + mots.slice(0, 200));
      }
    }

    /* ---------------------------------------------------------------- B. personnalisation (Etiquettage Pro du menu :
       apres une entree en stock, l'ecran n'affiche que l'impression) */
    await p.evaluate(() => Ext.ComponentQuery.query('etiquetagepro').forEach((x) => x.destroy()));
    await ouvrirMenu(p, 'GESTION DU STOCK', 'Étiquettage Pro');
    await p.waitForFunction(() => { const x = Ext.ComponentQuery.query('etiquetagepro')[0]; return x && x.isVisible(true) && x.cfg; }, null, { timeout: 30000 });
    await attendre();
    await cliquer('etiquetagepro #outilPerso');
    await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('etqpersonnalisation')[0]; return c && c.isVisible(true) && c.disp; }, null, { timeout: 30000 });
    const choisir = async (sel, libelle) => {
      const id = await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].triggerEl.first().id, sel);
      await p.click('#' + id);
      await p.waitForTimeout(400);
      await p.locator('.x-boundlist:visible .x-boundlist-item', { hasText: libelle }).first().click();
      await attendre();
    };
    await choisir('etqpersonnalisation #persoType', 'Code-barres');
    const libPlanche = await p.evaluate(() => { const s = Ext.ComponentQuery.query('etiquetagepro')[0].modelesStore; const r = s.findRecord('id', 'CARRE_38X21_2'); return r.get('libelle'); });
    await choisir('etqpersonnalisation #persoModele', libPlanche);
    let s = await p.evaluate(() => { const c = Ext.ComponentQuery.query('etqpersonnalisation')[0]; return { type: c.down('#persoType').getValue(), modele: c.down('#persoModele').getValue(), source: c.down('#persoSource').getEl().dom.textContent,
      gro: c.disp.elements.find((x) => x.element === 'GROSSISTE').imprime }; });
    ok('B : Personnalisation sur Code-barres 38 × 21,2, sans disposition enregistrée, grossiste coché', s.type === 'CODE128' && s.modele === 'CARRE_38X21_2' && /Aucune disposition enregistrée/.test(s.source) && s.gro, JSON.stringify(s));
    await p.evaluate(() => { const c = Ext.ComponentQuery.query('etqpersonnalisation')[0], g = c.down('#persoElements');
      g.getView().getNode(c.elementsStore.findRecord('id', 'GROSSISTE')).querySelector('.x-grid-cell-colImprime').setAttribute('data-e2e', 'imp-GROSSISTE'); });
    await p.click('[data-e2e=imp-GROSSISTE] .x-grid-checkcolumn'); await attendre();
    await cliquer('etqpersonnalisation #persoValider');
    const enBase = q(`SELECT contenu FROM t_etiquette_disposition WHERE cle = '${CLE}'`);
    const groBase = enBase ? JSON.parse(enBase).elements.find((x) => x.element === 'GROSSISTE') : null;
    ok('B : « Valider » enregistre la disposition du code-barres, grossiste décoché', !!groBase && groBase.imprime === false, enBase.slice(0, 200));

    /* ---------------------------------------------------------------- C. 2e entree de BL */
    creerBL(BLS[1]);
    await entreeEnStock(BLS[1]);
    ok('C : 2e entrée en stock faite', q(`SELECT str_STATUT FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BLS[1].BL}'`) === 'is_Closed');
    const c = await genererBL('C', BLS[1].BL);
    ok('C : grossiste décoché, il n\'est plus sur l\'étiquette du BL', c.pdf && !c.texte.includes(GNOM), c.texte.slice(0, 300));
    const contenuOk = (t, date) => t.includes(CIP) && t.includes(PNOM.split(' ')[0]) && (!date || t.includes(date)) && /CFA/.test(t);
    ok('C : pharmacie, désignation, CIP, prix et date toujours imprimés', c.pdf && contenuOk(c.texte, c.date), c.texte.replace(/\n/g, ' | ').slice(0, 300));
    ok('C : 2 étiquettes (quantité reçue)', c.pdf && c.texte.split(CIP).length - 1 === 2, c.texte.split(CIP).length - 1);
    const lus = c.pdf ? decoder(c.f) : [];
    ok('C : le code-barres se lit (décodeur indépendant) et donne le CIP, sur chaque étiquette', lus.filter((x) => x.texte === CIP).length === 2, JSON.stringify(lus));
    ok('C : délai d\'affichage du PDF sous ' + PLAFOND_MS + ' ms', c.pdf && c.delai < PLAFOND_MS, c.delai + ' ms');

    /* ---------------------------------------------------------------- D. panier et ligne */
    q(`INSERT INTO t_etiquette (lg_ETIQUETTE_ID, str_CODE, str_NAME, str_STATUT, int_NUMBER, dt_CREATED, dt_UPDATED, lg_FAMILLE_ID, lg_EMPLACEMENT_ID)`
      + ` VALUES ('${ETQ}1', '${CIP}', 'ZZE2E', 'is_Process', '2', NOW(), NOW(), '${P}', '1'), ('${ETQ}2', '${CIP}', 'ZZE2E', 'enable', '2', NOW(), NOW(), '${P}', '1')`);
    /* panier : Etiquettage Pro du menu, onglet « Impression Prestige » (apres une entree en stock, la source est figee sur le BL) */
    await p.evaluate(() => Ext.ComponentQuery.query('etiquetagepro').forEach((x) => x.destroy()));
    await ouvrirMenu(p, 'GESTION DU STOCK', 'Étiquettage Pro');
    await p.waitForFunction(() => { const x = Ext.ComponentQuery.query('etiquetagepro')[0]; return x && x.isVisible(true) && x.cfg; }, null, { timeout: 30000 });
    await attendre();
    await cliquer('etiquetagepro #outilImpression');
    await p.evaluate((dt) => { const i = Ext.ComponentQuery.query('etiquetagepro #impressionPrestige')[0]; i.down('#impModele').setValue('CARRE_38X21_2'); i.down('#impDate').setValue(dt); }, c.date);
    const idPanier = await p.evaluate(() => Ext.ComponentQuery.query('radiofield').filter((r) => r.name === 'source' && r.inputValue === 'PANIER' && r.isVisible(true))[0].inputEl.id);
    await p.click('#' + idPanier); await attendre();
    const d = await pdfApres(() => cliquer('etiquetagepro #impPdf'), 'panier');
    ok('D : panier — grossiste absent, même contenu que le BL', d.pdf && !d.texte.includes(GNOM) && contenuOk(d.texte, c.date), d.texte.replace(/\n/g, ' | ').slice(0, 300));
    ok('D : panier soldé (ligne éditée)', q(`SELECT str_STATUT FROM t_etiquette WHERE lg_ETIQUETTE_ID = '${ETQ}1'`) === 'Read');
    /* ligne de la gestion des etiquettes : meme route, memes reglages que l'ecran */
    const urlLigne = c.url.replace(/lg_BON_LIVRAISON_ID=[^&]*/, 'lg_ETIQUETTE_ID=' + encodeURIComponent(ETQ + '2')).replace(/int_NUMBER=/, 'begin=');
    const l = await pdfApres(async () => {}, 'ligne', urlLigne);
    ok('D : ligne de la gestion des étiquettes — grossiste absent, même contenu', l.pdf && !l.texte.includes(GNOM) && contenuOk(l.texte, c.date), l.texte.replace(/\n/g, ' | ').slice(0, 300));
    const sansDate = (t) => t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    ok('D : BL, panier et ligne : textes identiques ligne à ligne', JSON.stringify(sansDate(c.texte)) === JSON.stringify(sansDate(d.texte)) && JSON.stringify(sansDate(c.texte)) === JSON.stringify(sansDate(l.texte)),
      JSON.stringify([sansDate(c.texte), sansDate(d.texte), sansDate(l.texte)]).slice(0, 400));

    /* ---------------------------------------------------------------- E. impression interne d'Etiquettage Pro */
    await p.evaluate(() => Ext.ComponentQuery.query('etiquetagepro').forEach((x) => x.destroy()));
    await ouvrirMenu(p, 'GESTION DU STOCK', 'Étiquettage Pro');
    await p.waitForFunction(() => { const x = Ext.ComponentQuery.query('etiquetagepro')[0]; return x && x.isVisible(true) && x.cfg; }, null, { timeout: 30000 });
    await attendre();
    await cliquer('etiquetagepro #etape0');
    await cliquer('etiquetagepro #saisie');
    await p.evaluate(() => Ext.ComponentQuery.query('etiquetagepro #grilleProduits')[0].getPlugin('editionProduits').cancelEdit());
    await p.evaluate((cip) => { const r = Ext.ComponentQuery.query('etiquetagepro #grilleProduits')[0].getStore().getAt(0); r.set('CIP', cip); }, CIP);
    await cliquer('etiquetagepro #completer');
    await cliquer('etiquetagepro #suivant');
    await p.evaluate((dt) => { Ext.ComponentQuery.query('etiquetagepro #code')[0].setValue({ code: 'CODE128' }); Ext.ComponentQuery.query('etiquetagepro #modele')[0].setValue('CARRE_38X21_2');
      Ext.ComponentQuery.query('etiquetagepro #date')[0].setValue(dt); }, c.date);
    let interne = null;
    await ctx.route('**/etiquetage-pro/pdf', (route) => { interne = route.request(); return route.abort(); });
    await cliquer('etiquetagepro #imprimer').catch(() => {});
    for (let i = 0; i < 50 && !interne; i++) { await p.waitForTimeout(100); }
    await ctx.unroute('**/etiquetage-pro/pdf');
    const ri = interne ? await p.evaluate(async (a) => { const x = await fetch(a.url, { method: 'POST', headers: { 'Content-Type': a.type }, body: a.corps }); const t = new Uint8Array(await x.arrayBuffer()); let s = ''; for (let i = 0; i < t.length; i++) { s += String.fromCharCode(t[i]); } return s; },
      { url: interne.url(), corps: interne.postData() || '', type: interne.headers()['content-type'] || 'application/json' }) : '';
    const ti = ri.startsWith('%PDF') ? texteDuPdf(ecrirePdf(ri, 'interne')) : ri.slice(0, 200);
    ok('E : impression interne d\'Étiquettage Pro du même produit : grossiste absent, même contenu que la route', ri.startsWith('%PDF') && !ti.includes(GNOM) && contenuOk(ti, c.date), ti.replace(/\n/g, ' | ').slice(0, 300));
    const sansPharmacie = (t) => [...new Set(sansDate(t).filter((x) => x.includes(CIP) || (c.date && x.includes(c.date)) || /CFA/.test(x)))];
    ok('E : CIP, date, prix : mêmes lignes que la route', JSON.stringify(sansPharmacie(ti)) === JSON.stringify(sansPharmacie(c.texte)), JSON.stringify([sansPharmacie(ti), sansPharmacie(c.texte)]));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    remettre();
    ok('F : bilan — dispositions remises exactement, BL, commandes, lots, mouvements, étiquettes retirés, stock remis',
      q('SELECT IFNULL(GROUP_CONCAT(CONCAT(cle, MD5(contenu), IFNULL(modifie_par, \'\'), dt_UPDATED) ORDER BY cle), \'\') FROM t_etiquette_disposition') === DISPOS_AVANT
      && q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${ID}%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID LIKE '${ID}%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_lot WHERE str_REF_LIVRAISON LIKE 'ZZE2E_${STAMP}'`) === '0'
      && q(`SELECT COUNT(*) FROM t_etiquette WHERE lg_ETIQUETTE_ID LIKE '${ID}%'`) === '0'
      && q(`SELECT COUNT(*) FROM HMvtProduit WHERE pkey LIKE '${ID}%'`) === '0'
      && q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${P}' AND lg_EMPLACEMENT_ID = '1'`) === STOCK);
    fs.rmSync(DOSSIER, { recursive: true, force: true });
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
