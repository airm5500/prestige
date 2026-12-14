/* RETOURS DU 14/12, SAISIE DE COMMANDE (« Nouvelle commande »).
 *
 * 1. Recherche d'article par « contient » (avant : « commence par ») : un mot pris au milieu des noms est tape dans le
 *    champ « Article », la liste affichee est rapprochee, ligne par ligne, de la requete en base (meme filtre que le
 *    serveur, en « contient ») ; un debut de CIP (tout en chiffres) reste en « commence par », rapproche de meme.
 * 2. Creation d'un produit depuis la commande (« Créer un produit », creation rapide) : la comparaison avec l'existant
 *    porte aussi sur les produits DESACTIVES (« Ce produit existe probablement, mais désactivé »). Cas varies :
 *    a. nom semblable a un actif : bandeau « actif », « Créer quand même ? », rien de cree, puis « Annuler » ;
 *    b. nom semblable a un desactive : bandeau « désactivé », « Créer quand même ? », rien de cree, puis « Annuler » ;
 *    c. CIP identique a un desactive (autre nom) : bandeau « désactivé, même CIP », « Créer quand même ? », second
 *       clic : creation (un seul envoi) ;
 *    d. aucun semblable : pas de bandeau, un seul clic, creation.
 *    Fiche article (« Créer un Article ») : nom semblable a un desactive : meme bandeau, puis « Retour ».
 * Jeu d'essai marque ZZE2E (deux fiches copiees d'une fiche existante : une active, une desactivee), retire a la fin
 * avec tout ce que le test a cree (par la marque, jamais par CIP).
 * Lancement : node src/test/e2e/commande/test-retours-1412-commande.js (RECHERCHE_SEULE=1 / CREATION_SEULE=1)
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;

const N = String(process.pid).slice(-4) + String(Date.now()).slice(-3);
const NOM_ACTIF = 'ZZE2E ACTIF ' + N + ' 250MG GEL';
const NOM_DESACT = 'ZZE2E DESACT ' + N + ' 100MG SIROP';
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const cleSql = "TRIM(LEADING '0' FROM REGEXP_REPLACE(UPPER(int_CIP), '[^A-Z0-9]', ''))";
const cipLibre = (pris) => {
  for (let essai = 0; essai < 80; essai++) {
    const c = String(3000000 + Math.floor(Math.random() * 6000000));
    if (pris.indexOf(c) < 0 && q("SELECT COUNT(*) FROM t_famille WHERE " + cleSql + " = '" + c + "' OR int_CIP LIKE '" + c + "%'") === '0') { return c; }
  }
  throw new Error('aucun CIP libre');
};
const CIP_ACTIF = cipLibre([]);
const CIP_DESACT = cipLibre([CIP_ACTIF]);
const CIP_A = cipLibre([CIP_ACTIF, CIP_DESACT]);
const CIP_B = cipLibre([CIP_ACTIF, CIP_DESACT, CIP_A]);
const CIP_D = cipLibre([CIP_ACTIF, CIP_DESACT, CIP_A, CIP_B]);
const NOM_C = 'ZZE2E MEMECIP ' + N;
const NOM_D = 'ZZE2E NEUF ' + N;

const articles = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', int_CIP, str_DESCRIPTION, str_STATUT) ORDER BY str_DESCRIPTION SEPARATOR ' ; '), '')"
  + " FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E%" + N + "%'");

function nettoyer() {
  const ids = q("SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE str_DESCRIPTION LIKE 'ZZE2E%" + N + "%'").split(',').filter(Boolean);
  if (!ids.length) { return; }
  const liste = ids.map((x) => "'" + x + "'").join(',');
  const base = q('SELECT DATABASE()');
  const tables = q("SELECT GROUP_CONCAT(TABLE_NAME) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '" + base + "' AND COLUMN_NAME = 'lg_FAMILLE_ID' AND TABLE_NAME <> 't_famille'"
    + " AND TABLE_NAME IN (SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '" + base + "' AND TABLE_TYPE = 'BASE TABLE')").split(',');
  let sql = 'SET FOREIGN_KEY_CHECKS = 0;';
  tables.forEach((t) => { sql += ' DELETE FROM `' + t + '` WHERE lg_FAMILLE_ID IN (' + liste + ');'; });
  sql += " DELETE FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND (str_TYPE_LOG IN (" + liste + ") OR str_DESCRIPTION LIKE '%ZZE2E%" + N + "%');";
  sql += ' DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (' + liste + '); SET FOREIGN_KEY_CHECKS = 1;';
  exec(sql);
}

/* deux fiches d'essai copiees d'une fiche active existante (t_famille seulement : les semblables ne lisent qu'elle) */
function preparer() {
  const modele = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' ORDER BY lg_FAMILLE_ID LIMIT 1");
  const copie = (id, cip, nom, statut) => 'DROP TEMPORARY TABLE IF EXISTS zz_copie; CREATE TEMPORARY TABLE zz_copie AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = \'' + modele + '\';'
    + " UPDATE zz_copie SET lg_FAMILLE_ID = '" + id + "', int_CIP = '" + cip + "', str_NAME = '" + nom + "', str_DESCRIPTION = '" + nom + "', str_STATUT = '" + statut + "',"
    + " int_EAN13 = NULL, str_PSCODE = NULL, lg_FAMILLE_PARENT_ID = '" + id + "'; INSERT INTO t_famille SELECT * FROM zz_copie;";
  exec(copie('ZZE2E-A-' + N, CIP_ACTIF, NOM_ACTIF, 'enable') + copie('ZZE2E-D-' + N, CIP_DESACT, NOM_DESACT, 'disable'));
}

/* requete de la recherche de commande, en base : meme filtre que SearchProduitServcieImpl (getAll, applyFilters) */
function rechercheBase(motif, empl) {
  const m = motif.replace(/'/g, "''");
  return q("SELECT IFNULL(GROUP_CONCAT(x.int_CIP ORDER BY x.str_DESCRIPTION, x.int_CIP SEPARATOR ','), '') FROM (SELECT t.int_CIP, t.str_DESCRIPTION FROM t_famille t"
    + " JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = t.lg_FAMILLE_ID WHERE t.str_STATUT = 'enable' AND fs.lg_EMPLACEMENT_ID = '" + empl + "'"
    + " AND EXISTS (SELECT 1 FROM t_famille_grossiste fg WHERE fg.lg_FAMILLE_ID = t.lg_FAMILLE_ID)"
    + " AND (t.int_CIP LIKE '" + m + "' OR EXISTS (SELECT 1 FROM t_famille_grossiste fgc WHERE fgc.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND fgc.str_CODE_ARTICLE LIKE '" + m + "')"
    + " OR t.int_EAN13 LIKE '" + m + "' OR t.str_NAME LIKE '" + m + "' OR t.code_ean_fabriquant LIKE '" + m + "' OR t.str_PSCODE LIKE '" + m + "')"
    + " AND t.bool_DECONDITIONNE = 0) x");
}

(async () => {
  const sess = await A.connecter();
  const { p } = sess;
  let envoisEnregistrer = 0;
  p.on('request', (r) => { if (/fichearticle\/enregistrer/.test(r.url())) envoisEnregistrer++; });
  if (process.env.DETAIL) { p.on('response', async (r) => { if (/semblables/.test(r.url())) { console.log('SEMBLABLES ' + r.url().replace(/^.*semblables/, '') + ' -> ' + (await r.text()).slice(0, 300)); } }); }
  const empl = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '" + A.ENV_E2E.LOGIN + "'");
  try {
    ok('Préparation : aucun article du jeu d\'essai', articles() === '', articles());
    preparer();
    ok('Préparation : une fiche active et une fiche désactivée ZZE2E', articles() === [CIP_DESACT + '|' + NOM_DESACT + '|disable', CIP_ACTIF + '|' + NOM_ACTIF + '|enable'].sort((x, y) => x.split('|')[1] < y.split('|')[1] ? -1 : 1).join(' ; '), articles());
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('ordermanagerlist', 'Ajouter les articles a une commande', '0', 'is_Process'));
    await p.waitForFunction(() => Ext.getCmp('btn_add_article') && Ext.getCmp('btn_add_article').isVisible(true) && Ext.getCmp('str_NAME'), null, { timeout: 30000 });
    await p.waitForTimeout(1500);

    /* ---------------------------------------------------------------- 1. recherche par « contient » */
    if (!process.env.CREATION_SEULE) {
      /* un mot du milieu des noms : present dans 2 a 20 articles de l'ecran, dont au moins un qui ne commence pas par lui */
      const mots = q("SELECT GROUP_CONCAT(m SEPARATOR ',') FROM (SELECT DISTINCT UPPER(SUBSTRING_INDEX(SUBSTRING_INDEX(t.str_NAME, ' ', 2), ' ', -1)) m FROM t_famille t"
        + " JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND fs.lg_EMPLACEMENT_ID = '" + empl + "' WHERE t.str_STATUT = 'enable' AND t.bool_DECONDITIONNE = 0"
        + " AND t.str_NAME LIKE '% %' ORDER BY t.lg_FAMILLE_ID LIMIT 400) z WHERE m REGEXP '^[A-Z]{5,}$'").split(',').filter(Boolean);
      let mot = null, attendu = null;
      for (const m of mots) {
        const l = rechercheBase('%' + m + '%', empl).split(',').filter(Boolean);
        const prefixe = rechercheBase(m + '%', empl).split(',').filter(Boolean);
        if (l.length >= 2 && l.length <= 20 && prefixe.length < l.length) { mot = m; attendu = l; break; }
      }
      ok('1. Mot de recherche trouvé au milieu des noms (' + mot + ', ' + (attendu || []).length + ' articles en base)', !!mot, mots.slice(0, 10).join(','));
      const chercher = async (texte) => {
        const rep = p.waitForResponse((r) => /produit-search\/produits/.test(r.url()) && r.url().indexOf(encodeURIComponent(texte).slice(0, 3)) >= 0, { timeout: 20000 }).catch(() => null);
        await p.click('#str_NAME-inputEl');
        await p.keyboard.press('Control+A');
        await p.keyboard.press('Backspace');
        const debut = Date.now();
        await p.keyboard.type(texte, { delay: 40 });
        let r = await rep;
        /* la derniere frappe declenche la recherche du texte complet */
        await p.waitForFunction((t) => { const c = Ext.getCmp('str_NAME'); return c.lastQuery === t && !c.getStore().isLoading(); }, texte, { timeout: 20000 }).catch(() => {});
        await p.waitForTimeout(600);
        const liste = await p.evaluate(() => {
          const c = Ext.getCmp('str_NAME'), pk = c.getPicker();
          if (!pk || !pk.isVisible()) { return null; }
          /* colonne CIP de chaque ligne affichee (span de 100 px, colle au nom) */
          return Array.prototype.map.call(pk.getNodes(), (n) => { const c = n.querySelector('span[style*="width:100px"]'); return (c ? c.innerText : n.innerText).trim(); });
        });
        return { liste, duree: Date.now() - debut, url: r ? r.url() : '' };
      };
      if (mot) {
        const t1 = Date.now();
        const r1 = await chercher(mot.toLowerCase());
        ok('1. « ' + mot.toLowerCase() + ' » tapé dans « Article » : la liste affichée = la requête en base en « contient », ligne par ligne (' + attendu.length + ')',
          r1.liste && r1.liste.join(',') === attendu.join(','), 'écran ' + JSON.stringify(r1.liste) + ' / base ' + attendu.join(','));
        console.log('MESURE recherche « ' + mot.toLowerCase() + ' » : ' + (Date.now() - t1) + ' ms frappe comprise');
      }
      /* un debut de CIP (tout en chiffres) reste en « commence par » */
      /* debut de CIP d'un article que la recherche de l'ecran peut rendre (grossiste, stock de l'emplacement) */
      const cip6 = q("SELECT LEFT(t.int_CIP, 5) FROM t_famille t JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = t.lg_FAMILLE_ID AND fs.lg_EMPLACEMENT_ID = '" + empl + "'"
        + " WHERE t.str_STATUT = 'enable' AND t.bool_DECONDITIONNE = 0 AND t.int_CIP REGEXP '^[1-9][0-9]{6}$'"
        + " AND EXISTS (SELECT 1 FROM t_famille_grossiste fg WHERE fg.lg_FAMILLE_ID = t.lg_FAMILLE_ID) ORDER BY t.lg_FAMILLE_ID LIMIT 1");
      const attenduCip = rechercheBase(cip6 + '%', empl).split(',').filter(Boolean).slice(0, 20);
      ok('1. Début de CIP choisi (' + cip6 + ') : au moins un article en base', attenduCip.length > 0);
      const r2 = await chercher(cip6);
      ok('1. Début de CIP « ' + cip6 + ' » : la liste affichée = la requête en base en « commence par » (' + attenduCip.length + ' premières lignes)',
        r2.liste && r2.liste.join(',') === attenduCip.join(','), 'écran ' + JSON.stringify(r2.liste) + ' / base ' + attenduCip.join(','));
      await p.keyboard.press('Escape');
      await p.click('#str_NAME-inputEl');
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Backspace');
      await p.waitForTimeout(500);
    }

    /* ---------------------------------------------------------------- 2. creation depuis la commande */
    if (!process.env.RECHERCHE_SEULE) {
      const taper = async (id, texte) => {
        await p.click('#' + id + '-inputEl');
        await p.waitForTimeout(300);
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
        const an = w.query('button').filter((x) => x.text === 'Annuler')[0];
        return { bandeau: bd && bd.isVisible(true) ? bd.getEl().dom.innerText.replace(/\s+/g, ' ').trim() : '', bouton: b.getText(), surgie: Ext.Msg.isVisible(),
          id: b.btnEl.dom.id, annuler: an ? an.btnEl.dom.id : null };
      });
      const ouvrir = async () => {
        await p.click('#btn_add_article');
        await p.waitForFunction(() => window.winModifArticle2Ouverte && winModifArticle2Ouverte.isVisible() && Ext.getCmp('int_CIP'), null, { timeout: 20000 });
        await p.waitForTimeout(2000);
      };
      const remplir = async (cip, nom) => {
        await taper('int_CIP', cip);
        await taper('str_DESCRIPTION', nom);
        await taper('int_PAF', '1000');
        await taper('int_PRICE', '1500');
        for (const c of ['lg_ZONE_GEO_ID', 'lg_FAMILLEARTICLE_ID', 'lg_GROSSISTE_QUICK_ID', 'lg_CODE_TVA_ID']) {
          if (await p.evaluate((i) => !Ext.getCmp(i).getValue(), c)) {
            await p.locator('#' + c + ' .x-form-trigger').first().click();
            await p.locator('.x-boundlist-item').filter({ visible: true }).first().click({ timeout: 15000 });
            await p.waitForTimeout(300);
          }
        }
        await p.click('body', { position: { x: 5, y: 5 } }).catch(() => {});
        await p.waitForTimeout(1800);
      };
      const nb = (cip, nom) => q("SELECT COUNT(*) FROM t_famille WHERE int_CIP = '" + cip + "' AND str_DESCRIPTION = '" + nom + "'");
      const questionSansCreation = async (et, cip, nom, attendus) => {
        const e = await rapide();
        ok(et + ' Bandeau : ' + attendus.map(String).join(' + '), e && attendus.every((x) => x.test(e.bandeau)) && !e.surgie, JSON.stringify(e));
        const avant = envoisEnregistrer;
        if (e) { await p.click('#' + e.id); }
        await p.waitForTimeout(900);
        const eb = await rapide();
        ok(et + ' « Enregistrer » → « Créer quand même ? » : aucun envoi, pas de fenêtre surgissante, rien de créé',
          eb && eb.bouton === 'Créer quand même ?' && !eb.surgie && envoisEnregistrer === avant && nb(cip, nom) === '0', JSON.stringify(eb) + ' / créés ' + nb(cip, nom));
        return eb;
      };
      const fermerSiOuverte = async () => {
        const e = await rapide();
        if (e && e.annuler) { await p.click('#' + e.annuler); await p.waitForTimeout(800); }
        await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.down('button[itemId=ok]').btnEl.dom.click(); } });
        await p.waitForTimeout(400);
      };
      const creer = async (et, cip, nom, eb) => {
        const avant = envoisEnregistrer;
        const rep = p.waitForResponse((r) => /fichearticle\/enregistrer/.test(r.url()), { timeout: 20000 }).catch(() => null);
        if (eb) { await p.click('#' + eb.id); }
        const r = await rep;
        await p.waitForTimeout(1500);
        const d = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', int_CIP, str_DESCRIPTION, str_STATUT, int_PAF, int_PRICE)), '') FROM t_famille WHERE str_DESCRIPTION = '" + nom + "'");
        ok(et + ' Création : un seul envoi, article créé (CIP ' + cip + ', nom, actif, PAF 1000, prix 1500), fenêtre fermée',
          d === [cip, nom, 'enable', '1000', '1500'].join('|') && envoisEnregistrer === avant + 1 && !(await rapide()), d + ' / ' + (r ? (await r.text()).slice(0, 160) : 'aucun envoi'));
        await p.evaluate(() => { if (Ext.Msg.isVisible()) { Ext.Msg.down('button[itemId=ok]').btnEl.dom.click(); } });
        await p.waitForTimeout(500);
      };

      /* a. nom semblable a un actif */
      await ouvrir();
      await remplir(CIP_A, 'ZZE2E ACTIF ' + N + ' 250 MG GEL');
      await questionSansCreation('2a. Nom semblable à un actif :', CIP_A, 'ZZE2E ACTIF ' + N + ' 250 MG GEL', [/actif ressemble/, new RegExp(CIP_ACTIF + ' ' + NOM_ACTIF), /nom semblable/]);
      const ea = await rapide();
      ok('2a. Aucun désactivé cité pour un actif semblable', ea && !/désactivé/.test(ea.bandeau), JSON.stringify(ea));
      await fermerSiOuverte();

      /* b. nom semblable a un desactive */
      await ouvrir();
      await remplir(CIP_B, 'ZZE2E DESACT ' + N + ' 100 MG SIROP');
      await questionSansCreation('2b. Nom semblable à un désactivé :', CIP_B, 'ZZE2E DESACT ' + N + ' 100 MG SIROP',
        [/existe probablement, mais désactivé/, new RegExp(CIP_DESACT + ' ' + NOM_DESACT), /désactivé, nom semblable/]);
      await fermerSiOuverte();
      ok('2b. « Annuler » : rien de créé', q("SELECT COUNT(*) FROM t_famille WHERE int_CIP = '" + CIP_B + "'") === '0');

      /* c. CIP identique a un desactive, autre nom : question, puis creation au second clic */
      await ouvrir();
      await remplir(CIP_DESACT, NOM_C);
      const ec = await questionSansCreation('2c. CIP identique à un désactivé :', CIP_DESACT, NOM_C,
        [/existe probablement, mais désactivé/, new RegExp(CIP_DESACT + ' ' + NOM_DESACT), /désactivé, même CIP/]);
      await creer('2c. Second clic sur « Créer quand même ? » :', CIP_DESACT, NOM_C, ec);
      await fermerSiOuverte();

      /* d. aucun semblable : un seul clic */
      await ouvrir();
      await remplir(CIP_D, NOM_D);
      const ed = await rapide();
      ok('2d. Aucun semblable : pas de bandeau, bouton « Enregistrer »', ed && ed.bandeau === '' && ed.bouton === 'Enregistrer', JSON.stringify(ed));
      await creer('2d. Un seul clic :', CIP_D, NOM_D, ed);
      await fermerSiOuverte();

      /* fiche article : nom semblable a un desactive */
      await C.ouvrirEcran(p, 'famillemanager');
      await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
      await p.locator('.x-btn').filter({ visible: true, hasText: 'Créer un Article' }).first().click();
      await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.isVisible() && w.down('#str_DESCRIPTION'); }, null, { timeout: 30000 });
      await p.waitForTimeout(1500);
      const idNom = await p.evaluate(() => window.winModifArticleOuverte.down('#str_DESCRIPTION').inputEl.dom.id);
      await p.click('#' + idNom);
      await p.waitForTimeout(500);
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Backspace');
      await p.keyboard.type('Zze2e Desact ' + N + ' 100mg sirop', { delay: 15 });
      const luNom = await p.evaluate(() => window.winModifArticleOuverte.down('#str_DESCRIPTION').getValue());
      if (luNom !== 'Zze2e Desact ' + N + ' 100mg sirop') { throw new Error('saisie du nom : lu « ' + luNom + ' »'); }
      await p.click('body', { position: { x: 5, y: 5 } }).catch(() => {});
      await p.waitForTimeout(1800);
      if (process.env.DETAIL) { console.log(JSON.stringify(await p.evaluate(() => { const w = window.winModifArticleOuverte; return { nom: w.down('#str_DESCRIPTION').getValue(), bd: !!w.down('#banniereSemblables') }; }))); }
      const ef = await p.evaluate(() => { const w = window.winModifArticleOuverte, bd = w.down('#banniereSemblables');
        return bd && bd.isVisible(true) ? bd.getEl().dom.innerText.replace(/\s+/g, ' ').trim() : ''; });
      ok('Fiche article : nom semblable à un désactivé : bandeau « existe probablement, mais désactivé » avec la fiche (CIP, nom)',
        /existe probablement, mais désactivé/.test(ef) && ef.indexOf(CIP_DESACT + ' ' + NOM_DESACT) >= 0, ef);
      await p.locator('.x-btn').filter({ visible: true, hasText: /^Retour$/ }).last().click();
      await p.waitForTimeout(800);

      /* bilan avant / apres : seules les fiches de 2c et 2d sont creees, les deux fiches d'essai inchangees */
      const attendu = [CIP_DESACT + '|' + NOM_DESACT + '|disable', CIP_ACTIF + '|' + NOM_ACTIF + '|enable', CIP_DESACT + '|' + NOM_C + '|enable', CIP_D + '|' + NOM_D + '|enable']
        .sort((x, y) => (x.split('|')[1] < y.split('|')[1] ? -1 : 1)).join(' ; ');
      ok('Bilan : seuls les articles de 2c et 2d ont été créés ; fiches d\'essai inchangées', articles() === attendu, articles() + ' // attendu ' + attendu);
      ok('Aucune commande créée par l\'ouverture de l\'écran', q("SELECT COUNT(*) FROM t_order WHERE dt_CREATED >= '" + DEBUT + "' AND lg_USER_ID = '" + A.ADMIN + "'") === '0');
    }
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
