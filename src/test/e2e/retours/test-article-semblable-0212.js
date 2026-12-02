/* DEMANDE DU 02/12 : A LA CREATION D'UN ARTICLE, NOM OU CIP SEMBLABLE SIGNALE, CREATION CONFIRMEE DANS LE BOUTON.
 *
 * Mots de l'utilisateur : « cip et nom si et seulement si il n'y a pas de cout de lenteur pour l'operation ».
 *
 * Par l'ecran Fiche article > « Créer un Article » (clics et frappes ; tout ce qui est cree est retire a la fin) :
 *  1. article R cree normalement (nom « ZZE2E SEMBL <n> 500MG CPR », CIP 0xxxxxx) : un clic, pas de bandeau, cree ;
 *     duree du clic a la fermeture mesuree (plafond) ;
 *  2. nouvelle fiche, nom ecrit autrement (« zze2e sembl <n> 500 mg cpr ») : le bandeau cite R (CIP et nom lus en
 *     base, « nom semblable ») ; « Enregistrer » devient « Créer quand même ? », aucun envoi, aucune fenetre surgissante,
 *     rien de cree ; le nom change : la question s'efface, le bouton redevient « Enregistrer » ; « Retour » : rien de
 *     cree ;
 *  3. nouvelle fiche, nom tape puis clic aussitot (sans attendre le bandeau) : la question est quand meme posee ;
 *  4. nouvelle fiche, autre nom, CIP de R sans son zero de tete (6 chiffres : l'enregistrement ajoute la cle) : bandeau
 *     « CIP semblable » ; « Créer quand même ? » puis second clic : l'article C est cree (CIP avec cle, nom) ;
 *  5. delais : recherche des semblables (requete) et creation sans semblable sous leurs plafonds ;
 *  7. creation rapide (« Créer un produit » de l'ecran de commande) : meme bandeau, fenetre agrandie, « Créer quand
 *     même ? », second clic : article D cree ;
 *  6. trois creations sans semblable : duree du clic a la fermeture (mediane), a comparer avec l'ancien code ;
 *  bilan : seuls R et C existent ; aucun article au nom de B ; retrait de tout le jeu d'essai.
 * Lancement seul : node src/test/e2e/retours/test-article-semblable-0212.js (RAPIDE_SEULE=1 : etapes 1 et 7 ; MESURE_SEULE=1 : etapes 1 et 6, comparaison
 * des delais avec l'ancien code)
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const N = String(process.pid).slice(-4) + String(Date.now()).slice(-3);
const NOM_R = 'ZZE2E SEMBL ' + N + ' 500MG CPR';
const NOM_B = 'zze2e sembl ' + N + ' 500 mg cpr';
const NOM_C = 'ZZE2E AUTRE ' + N;
const NOM_D = 'ZZE2E-SEMBL ' + N + ' 500 MG CPR'; // la creation rapide range le nom en majuscules
const NOM_E = 'ZZE2E RAPIDE ' + N;
const cle = (c) => { let s = 0; for (let i = 1; i <= 6; i++) s += Number(c[i - 1]) * (i + 1); return c + (s % 11); };
/* CIP du test : aucun article de la base ne doit porter un CIP egal ou semblable (memes chiffres sans zeros de tete),
   ni pour R, B, C, ni pour les trois mesures (sinon le bandeau citerait un vrai article) */
const cipsDe = (c6) => ['0' + c6, '9' + c6, '7' + c6, '00' + c6, cle(c6), c6, ...[1, 2, 3].map((k) => '8' + String(Number(c6) + k).slice(-6))];
const cleSql = "TRIM(LEADING '0' FROM REGEXP_REPLACE(UPPER(int_CIP), '[^A-Z0-9]', ''))";
let CIP6 = null;
for (let essai = 0; essai < 50 && !CIP6; essai++) {
  const c6 = String(100000 + Math.floor(Math.random() * 800000));
  const cles = cipsDe(c6).map((c) => c.replace(/^0+/, ''));
  if (q("SELECT COUNT(*) FROM t_famille WHERE " + cleSql + " IN ('" + cles.join("','") + "')") === '0') { CIP6 = c6; }
}
const CIP_R = '0' + CIP6;
const CIP_B = '9' + CIP6;
const CIP_C = cle(CIP6);
const CIPS_MESURE = [1, 2, 3].map((k) => '8' + String(Number(CIP6) + k).slice(-6));
const CIP_D = '7' + CIP6;
const CIP_E = '00' + CIP6; // R = 0 + CIP6 : CIP semblable (zeros de tete), ni R ni C (CIP6 avec sa cle)
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
process.on('unhandledRejection', (e) => { console.log('attente abandonnée : ' + String(e && e.message).split(String.fromCharCode(10))[0]); });
/* bouton d'enregistrement de la fiche : par son identifiant, ou par son texte sur l'ancien code */
const BOUTON = "(w.down('#btnEnregistrerFiche') || w.query('button').filter((x) => x.text === 'Enregistrer' || x.text === 'Créer quand même ?')[0])";
const PLAFOND_CREATION = 8000, PLAFOND_RECHERCHE = 300, PLAFOND_CLIC = 100;

const articles = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', int_CIP, str_DESCRIPTION, str_STATUT) ORDER BY int_CIP SEPARATOR ' ; '), '')"
  + " FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E%" + N + "%'");

function nettoyer() {
  const ids = q("SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E%" + N + "%'"
).split(',').filter(Boolean); // seulement les articles crees par le test (nom marque), jamais par CIP
  if (!ids.length) { return; }
  const liste = ids.map((x) => "'" + x + "'").join(',');
  const base = q('SELECT DATABASE()');
  const tables = q("SELECT GROUP_CONCAT(TABLE_NAME) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '" + base + "' AND COLUMN_NAME = 'lg_FAMILLE_ID' AND TABLE_NAME <> 't_famille'"
    + " AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '" + base + "' AND TABLE_TYPE = 'BASE TABLE')").split(',');
  let sql = 'SET FOREIGN_KEY_CHECKS = 0;';
  tables.forEach((t) => { sql += ' DELETE FROM `' + t + '` WHERE lg_FAMILLE_ID IN (' + liste + ');'; });
  sql += " DELETE FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND (str_TYPE_LOG IN (" + liste + ",'" + CIP_R + "','" + CIP_C + "','" + CIP_D + "') OR str_DESCRIPTION LIKE '%ZZE2E%" + N + "%');";
  sql += ' DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (' + liste + '); SET FOREIGN_KEY_CHECKS = 1;';
  exec(sql);
}

(async () => {
  const sess = await A.connecter();
  const { p } = sess;
  const recherches = [];
  p.on('requestfinished', async (r) => { if (/fichearticle\/semblables/.test(r.url())) { const t = r.timing(); recherches.push(t.responseEnd); } });
  let envoisEnregistrer = 0;
  p.on('request', (r) => { if (/fichearticle\/enregistrer/.test(r.url())) envoisEnregistrer++; });
  const fenetre = () => p.evaluate(() => { const w = window.winModifArticleOuverte; return !!(w && !w.isDestroyed && w.isVisible()); });
  const etat = () => p.evaluate((bouton) => {
    const w = window.winModifArticleOuverte;
    if (!w || w.isDestroyed) { return null; }
    const bd = w.down('#banniereSemblables'), b = eval(bouton);
    return { bandeau: bd && bd.isVisible(true) ? bd.getEl().dom.innerText.replace(/\s+/g, ' ').trim() : '', bouton: b ? b.getText() : null,
      surgie: Ext.Msg.isVisible(), bandeauDansFenetre: !bd || !bd.isVisible(true) || bd.getEl().dom.getBoundingClientRect().width > 0 };
  }, BOUTON);
  const ouvrirCreation = async () => {
    await p.locator('.x-btn').filter({ visible: true, hasText: 'Créer un Article' }).first().click();
    await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.isVisible() && w.down('#int_CIP'); }, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
  };
  const taper = async (itemId, texte) => {
    const id = await p.evaluate((i) => window.winModifArticleOuverte.down('#' + i).inputEl.dom.id, itemId);
    await p.click('#' + id);
    await p.waitForTimeout(400);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    if (texte) { await p.keyboard.type(texte, { delay: 15 }); }
    const lu = await p.evaluate((i) => window.winModifArticleOuverte.down('#' + i).getValue(), itemId);
    if (String(lu) !== texte) { throw new Error('saisie ' + itemId + ' : tapé « ' + texte + ' », lu « ' + lu + ' »'); }
  };
  const choisirPremier = async (itemId) => {
    const vide = await p.evaluate((i) => !window.winModifArticleOuverte.down('#' + i).getValue(), itemId);
    if (!vide) { return; }
    const id = await p.evaluate((i) => window.winModifArticleOuverte.down('#' + i).id, itemId);
    await p.locator('#' + id + ' .x-form-trigger').first().click();
    await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 });
    await p.waitForTimeout(300);
  };
  const remplir = async (cip, nom) => {
    await taper('int_CIP', cip);
    await taper('str_DESCRIPTION', nom);
    await taper('int_PAF', '1000');
    await taper('int_PRICE', '1500');
    for (const c of ['lg_FAMILLEARTICLE_ID', 'lg_GROSSISTE_ID', 'lg_ZONE_GEO_ID', 'lg_CODE_TVA_ID']) { await choisirPremier(c); }
  };
  const attendreBandeau = async () => { await p.click('body', { position: { x: 5, y: 5 } }).catch(() => {}); await p.waitForTimeout(1800); };
  const cliquerEnregistrer = async () => {
    const id = await p.evaluate((bouton) => { const w = window.winModifArticleOuverte; return eval(bouton).btnEl.dom.id; }, BOUTON);
    await p.click('#' + id);
  };
  const enregistrerEtAttendre = async () => {
    const debut = Date.now();
    let envoye = 0, autres = 0;
    const suivi = (q2) => { if (/fichearticle\/enregistrer/.test(q2.url())) { envoye = Date.now(); } else if (/\/api\/|\.jsp/.test(q2.url())) { autres++; if (process.env.DETAIL_DELAI) { console.log('AUTRE ' + (Date.now() - debut) + ' ms ' + q2.url().replace(/^.*prestige/, '').slice(0, 90)); } } };
    p.on('request', suivi);
    const rep = p.waitForResponse((r) => /fichearticle\/enregistrer/.test(r.url()), { timeout: 20000 }).catch(() => null);
    /* dans la page : du clic (mousedown) au depart de la requete d'enregistrement, sans le pilotage du navigateur */
    await p.evaluate(() => {
      window.__mesure = {};
      if (!window.__mesureArmee) {
        window.__mesureArmee = true;
        document.addEventListener('mousedown', () => { window.__mesure.clic = performance.now(); }, true);
        const ouvrir = XMLHttpRequest.prototype.open, envoyer = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open = function (m, u) { this.__u = u; return ouvrir.apply(this, arguments); };
        XMLHttpRequest.prototype.send = function () { if (/fichearticle\/enregistrer/.test(this.__u || '')) { window.__mesure.envoi = performance.now(); } return envoyer.apply(this, arguments); };
      }
    });
    await cliquerEnregistrer();
    const reponse = await rep;
    const recu = Date.now();
    const r = reponse ? await reponse.json().catch(() => ({})) : { envoi: 'aucun' };
    await p.waitForFunction(() => !window.winModifArticleOuverte || window.winModifArticleOuverte.isDestroyed || !window.winModifArticleOuverte.isVisible(), null, { timeout: 60000 }).catch(() => {});
    p.off('request', suivi);
    const fin = Date.now();
    const dansPage = await p.evaluate(() => (window.__mesure && window.__mesure.envoi ? Math.round(window.__mesure.envoi - window.__mesure.clic) : -1));
    if (process.env.DETAIL_DELAI) { console.log('DANS_PAGE clic -> envoi ' + dansPage + ' ms'); }
    if (process.env.DETAIL_DELAI) { console.log('DETAIL avant envoi ' + (envoye - debut) + ' ms, serveur ' + (recu - envoye) + ' ms, apres ' + (fin - recu) + ' ms, autres requetes ' + autres); }
    return { r, duree: fin - debut, dansPage };
  };
  try {
    ok('Préparation : aucun article du jeu d\'essai ; CIP du test libres (ni égaux ni semblables à un article)', articles() === '' && !!CIP6, articles() + ' ' + CIP6);
    if (!CIP6) { throw new Error('aucun CIP libre'); }
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await C.ouvrirEcran(p, 'famillemanager');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });

    /* 1. article de reference */
    await ouvrirCreation();
    await remplir(CIP_R, NOM_R);
    await attendreBandeau();
    const e1 = await etat();
    const c1 = await enregistrerEtAttendre();
    const r1 = q("SELECT IFNULL(CONCAT_WS('|', int_CIP, str_DESCRIPTION, str_STATUT), '') FROM t_famille WHERE int_CIP = '" + CIP_R + "'");
    ok('1. Article R sans semblable : pas de bandeau, un seul clic, créé (CIP, nom, actif)', e1 && e1.bandeau === '' && r1 === CIP_R + '|' + NOM_R + '|enable' && !(await fenetre()),
      JSON.stringify(e1) + ' / ' + r1 + ' / ' + articles() + ' / ' + JSON.stringify(c1.r));
    ok('1. Délai : clic « Enregistrer » → fenêtre fermée ≤ ' + PLAFOND_CREATION + ' ms (mesuré ' + c1.duree + ' ms)', c1.duree <= PLAFOND_CREATION, c1.duree);

    /* MESURE_SEULE=1 : etapes 1 et 6 seulement (meme mesure sur l'ancien code, pour la comparaison des delais) */
    if (!process.env.MESURE_SEULE) {
    const rBase = q("SELECT CONCAT(int_CIP, ' ', str_DESCRIPTION) FROM t_famille WHERE int_CIP = '" + CIP_R + "'");
    /* RAPIDE_SEULE=1 : etapes 1 et 7 (creation rapide seule, pour la voir echouer sur l'ancien code) */
    if (!process.env.RAPIDE_SEULE) {
    /* 2. nom semblable : question, rien de cree */
    await ouvrirCreation();
    await remplir(CIP_B, NOM_B);
    await attendreBandeau();
    const e2 = await etat();
    ok('2. Nom semblable : bandeau dans la fenêtre, avec le CIP et le nom de R lus en base, « nom semblable »',
      e2 && e2.bandeau.indexOf(rBase) >= 0 && /nom semblable/.test(e2.bandeau) && e2.bandeauDansFenetre && !e2.surgie, JSON.stringify(e2) + ' / ' + rBase);
    const avant2 = envoisEnregistrer;
    await cliquerEnregistrer();
    await p.waitForTimeout(800);
    const e2b = await etat();
    ok('2. « Enregistrer » → « Créer quand même ? » : aucun envoi, pas de fenêtre surgissante, rien de créé',
      e2b && e2b.bouton === 'Créer quand même ?' && envoisEnregistrer === avant2 && !e2b.surgie && q("SELECT COUNT(*) FROM t_famille WHERE int_CIP = '" + CIP_B + "'") === '0', JSON.stringify(e2b));
    await taper('str_DESCRIPTION', NOM_B + ' x');
    await attendreBandeau();
    const e2c = await etat();
    ok('2. Le nom change : la question et le bandeau s\'effacent, le bouton redevient « Enregistrer »', e2c && e2c.bouton === 'Enregistrer' && e2c.bandeau === '', JSON.stringify(e2c));
    await taper('str_DESCRIPTION', NOM_B);
    await attendreBandeau();
    await cliquerEnregistrer();
    await p.waitForTimeout(800);
    const e2d = await etat();
    await p.locator('.x-btn').filter({ visible: true, hasText: /^Retour$/ }).last().click();
    await p.waitForTimeout(800);
    ok('2. Question reposée, puis « Retour » : rien de créé', e2d && e2d.bouton === 'Créer quand même ?' && !(await fenetre())
      && q("SELECT COUNT(*) FROM t_famille WHERE int_CIP = '" + CIP_B + "' OR str_DESCRIPTION = '" + NOM_B + "'") === '0' && envoisEnregistrer === avant2, JSON.stringify(e2d));

    /* 3. clic aussitot apres la frappe */
    await ouvrirCreation();
    await remplir(CIP_B, NOM_C);
    await taper('str_DESCRIPTION', NOM_B);
    const avant3 = envoisEnregistrer;
    await cliquerEnregistrer();
    await p.waitForFunction((bouton) => { const w = window.winModifArticleOuverte; const b = w && eval(bouton); return b && b.getText() === 'Créer quand même ?'; }, BOUTON, { timeout: 10000 }).catch(() => {});
    const e3 = await etat();
    ok('3. Clic aussitôt après la frappe : la question est quand même posée, rien d\'envoyé', e3 && e3.bouton === 'Créer quand même ?' && /nom semblable/.test(e3.bandeau) && envoisEnregistrer === avant3, JSON.stringify(e3));
    await p.locator('.x-btn').filter({ visible: true, hasText: /^Retour$/ }).last().click();
    await p.waitForTimeout(800);

    /* 4. CIP semblable : confirme, cree */
    await ouvrirCreation();
    await remplir(CIP6, NOM_C);
    await attendreBandeau();
    const e4 = await etat();
    ok('4. CIP ' + CIP6 + ' (R = ' + CIP_R + ') : bandeau « CIP semblable » avec R', e4 && e4.bandeau.indexOf(rBase) >= 0 && /CIP semblable/.test(e4.bandeau), JSON.stringify(e4));
    await cliquerEnregistrer();
    await p.waitForTimeout(800);
    const e4b = await etat();
    const c4 = await enregistrerEtAttendre();
    const r4 = q("SELECT IFNULL(CONCAT_WS('|', int_CIP, str_DESCRIPTION, str_STATUT), '') FROM t_famille WHERE str_DESCRIPTION = '" + NOM_C + "'");
    ok('4. « Créer quand même ? » puis second clic : article C créé (CIP avec sa clé ' + CIP_C + ', nom), fenêtre fermée',
      e4b && e4b.bouton === 'Créer quand même ?' && r4 === CIP_C + '|' + NOM_C + '|enable' && !(await fenetre()), JSON.stringify(e4b) + ' / ' + r4 + ' / ' + JSON.stringify(c4.r));

    /* 5. delais */
    const pire = recherches.length ? Math.max(...recherches) : -1;
    ok('5. Recherche des semblables : ' + recherches.length + ' requêtes, la plus lente ≤ ' + PLAFOND_RECHERCHE + ' ms (mesuré ' + Math.round(pire) + ' ms)',
      recherches.length > 0 && pire <= PLAFOND_RECHERCHE, JSON.stringify(recherches.map(Math.round)));
    }

    /* 7 et 8. creation rapide (add2), depuis la commande puis depuis la suggestion : meme controle */
    const taperRapide = async (id, texte) => {
      await p.click('#' + id + '-inputEl');
      await p.waitForTimeout(400);
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Backspace');
      await p.keyboard.type(texte, { delay: 15 });
      const lu = await p.evaluate((i) => Ext.getCmp(i).getValue(), id);
      if (String(lu) !== texte) { throw new Error('saisie ' + id + ' : tapé « ' + texte + ' », lu « ' + lu + ' »'); }
    };
    const rapide = () => p.evaluate(() => {
      const w = window.winModifArticle2Ouverte;
      if (!w || w.isDestroyed || !w.isVisible()) { return null; }
      const bd = w.down('#banniereSemblables'), b = w.down('#btnEnregistrerFiche') || w.query('button').filter((x) => x.text === 'Enregistrer' || x.text === 'Créer quand même ?')[0];
      const rw = w.getEl().dom.getBoundingClientRect(), rb = b.getEl().dom.getBoundingClientRect(), rp = Ext.getCmp('int_PRICE').getEl().dom.getBoundingClientRect();
      return { bandeau: bd && bd.isVisible(true) ? bd.getEl().dom.innerText.replace(/\s+/g, ' ').trim() : '', bouton: b.getText(), surgie: Ext.Msg.isVisible(),
        boutonDansFenetre: rb.bottom <= rw.bottom && rw.bottom <= window.innerHeight, prixVisible: rp.bottom <= rb.top, id: b.btnEl.dom.id };
    });
    const creationRapide = async (et, ecran, cip, nom, paf, prix, motif) => {
      await p.waitForFunction(() => window.winModifArticle2Ouverte && winModifArticle2Ouverte.isVisible() && Ext.getCmp('int_CIP'), null, { timeout: 20000 });
      await p.waitForTimeout(2500);
      await taperRapide('int_CIP', cip);
      await taperRapide('str_DESCRIPTION', nom);
      await taperRapide('int_PAF', paf);
      await taperRapide('int_PRICE', prix);
      for (const c of ['lg_ZONE_GEO_ID', 'lg_FAMILLEARTICLE_ID', 'lg_GROSSISTE_QUICK_ID', 'lg_CODE_TVA_ID']) {
        if (await p.evaluate((i) => !Ext.getCmp(i).getValue(), c)) {
          await p.locator('#' + c + ' .x-form-trigger').first().click();
          await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 });
          await p.waitForTimeout(300);
        }
      }
      await attendreBandeau();
      const e = await rapide();
      ok(et + '. Création rapide (' + ecran + ') : bandeau avec R (CIP et nom lus en base, « ' + motif + ' ») ; fenêtre agrandie, champs et boutons visibles',
        e && e.bandeau.indexOf(rBase) >= 0 && new RegExp(motif).test(e.bandeau) && e.boutonDansFenetre && e.prixVisible, JSON.stringify(e));
      const avant = envoisEnregistrer;
      if (e) { await p.click('#' + e.id); }
      await p.waitForTimeout(800);
      const eb = await rapide();
      ok(et + '. « Enregistrer » → « Créer quand même ? » : aucun envoi, pas de fenêtre surgissante, rien de créé',
        eb && eb.bouton === 'Créer quand même ?' && !eb.surgie && envoisEnregistrer === avant && q("SELECT COUNT(*) FROM t_famille WHERE int_CIP = '" + cip + "'") === '0', JSON.stringify(eb));
      const rep = p.waitForResponse((r) => /fichearticle\/enregistrer/.test(r.url()), { timeout: 20000 }).catch(() => null);
      if (eb) { await p.click('#' + eb.id); }
      const r = await rep;
      await p.waitForTimeout(1500);
      const d = q("SELECT IFNULL(CONCAT_WS('|', int_CIP, str_DESCRIPTION, str_STATUT, int_PAF, int_PRICE), '') FROM t_famille WHERE int_CIP = '" + cip + "'");
      ok(et + '. Second clic : article créé (CIP ' + cip + ', nom, PAF ' + paf + ', prix ' + prix + '), un seul envoi, fenêtre fermée',
        d === [cip, nom, 'enable', paf, prix].join('|') && envoisEnregistrer === avant + 1 && !(await rapide()),
        d + ' / ' + (r ? (await r.text()).slice(0, 200) : 'aucun envoi'));
      await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.down('button[itemId=ok]').btnEl.dom.click(); } });
      await p.waitForTimeout(500);
    };
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('ordermanagerlist', 'Ajouter les articles a une commande', '0', 'is_Process'));
    await p.waitForFunction(() => Ext.getCmp('btn_add_article') && Ext.getCmp('btn_add_article').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await p.click('#btn_add_article');
    await creationRapide('7', 'commande, « Créer un produit »', CIP_D, NOM_D, '1000', '1500', 'nom semblable');

    /* 8. depuis la suggestion. L'ecran ouvre la fenetre (onbtnaddArticle) quand « Ajouter un nouvel article » est choisi
       dans « Article », mais la recherche recherche-produits ne renvoie plus cette entree (constat du 02/12, hors de ce
       travail) : la fenetre est ouverte par la methode de l'ecran, comme dans test-fiche-article-sans-jsp. */
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('suggerercdemanager', 'Suggestion', '0', {}));
    await p.waitForFunction(() => window.Me_Window && Me_Window.onbtnaddArticle && Ext.getCmp('str_NAME') && Ext.getCmp('str_NAME').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => { Me_Window.onbtnaddArticle(); });
    await creationRapide('8', 'suggestion', CIP_E, NOM_E, '2350', '3100', 'CIP semblable');

    await C.ouvrirEcran(p, 'famillemanager');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
    ok('7 et 8. Aucune commande ni suggestion créée par les écrans de commande et de suggestion',
      q("SELECT (SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '" + DEBUT + "') + (SELECT COUNT(*) FROM t_suggestion_order WHERE dt_CREATED >= '" + DEBUT + "')") === '0');
    }
    ok('Bilan : ' + (process.env.MESURE_SEULE ? 'R seul' : (process.env.RAPIDE_SEULE ? 'seuls R, D et E existent' : 'seuls R, C, D et E existent ; aucun article B')), articles() === (process.env.MESURE_SEULE ? [CIP_R + '|' + NOM_R + '|enable'] : [CIP_R + '|' + NOM_R + '|enable', CIP_D + '|' + NOM_D + '|enable', CIP_E + '|' + NOM_E + '|enable'].concat(process.env.RAPIDE_SEULE ? [] : [CIP_C + '|' + NOM_C + '|enable'])).sort().join(' ; '), articles());

    /* 6. condition de l'utilisateur : pas de lenteur. Trois creations sans semblable, saisie faite puis clic ;
       duree du clic a la fenetre fermee (a comparer avec la meme mesure sur l'ancien code) */
    const durees = [], clics = [];
    for (let k = 1; k <= 3; k++) {
      await ouvrirCreation();
      await remplir(CIPS_MESURE[k - 1], 'ZZE2E MESURE ' + N + ' ' + 'ABC'[k - 1]);
      await attendreBandeau();
      const m = await enregistrerEtAttendre();
      durees.push(m.duree);
      clics.push(m.dansPage);
    }
    const mediane = durees.slice().sort((x, y) => x - y)[1];
    const medianeClic = clics.slice().sort((x, y) => x - y)[1];
    console.log('MESURE creation sans semblable (ms) : ' + durees.join(', ') + ' ; mediane ' + mediane + ' ; clic -> envoi dans la page : ' + clics.join(', '));
    /* mesure du 02/12 sur domain4, 12 clics par code : ancien code mediane 21,5 ms (16 a 55), nouveau 24 ms (15 a 37) */
    ok('6. Dans la page, du clic au départ de l\'enregistrement : médiane ' + medianeClic + ' ms ≤ ' + PLAFOND_CLIC + ' ms (aucune requête ajoutée)',
      medianeClic >= 0 && medianeClic <= PLAFOND_CLIC, clics.join(', '));
    ok('6. Trois créations sans semblable : un seul clic chacune, médiane ' + mediane + ' ms ≤ ' + PLAFOND_CREATION + ' ms',
      q("SELECT COUNT(*) FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E MESURE " + N + "%'") === '3' && mediane <= PLAFOND_CREATION, durees.join(', '));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    await sess.b.close().catch(() => {});
    nettoyer();
    ok('Jeu d\'essai retiré', articles() === '', articles());
    process.exit(A.bilan() ? 1 : 0);
  }
})();
