/* LISTES DEROULANTES « LABORATOIRE » ET « GAMME » : LIBELLE AFFICHE EN TEXTE (10/12).
 * Defaut : la liste ouverte d'un champ « Laboratoire » ou « Gamme » rendait le libelle en HTML (un libelle a chevrons
 * creait une balise au lieu de s'afficher tel quel). Ecrans : « Stats produits / labo », « Stats produits / gamme »
 * (ANALYSE), « Fiche Article » (GESTION DU STOCK, fenetre « Créer un Article » : memes champs qu'en modification).
 *
 * Par le vrai chemin de l'ecran : connexion, menu, frappe dans le champ (recherche a distance, 2 caracteres minimum),
 * clic sur l'element de la liste ouverte. Pour chaque liste :
 *  - rapprochement : le texte de l'element affiche = libelle en base, aucune balise creee dans la liste ;
 *  - le champ, une fois la valeur choisie, montre le meme libelle et transmet le bon identifiant (base) ;
 *  - cas varies : chevrons, apostrophe, accent, esperluette, entite « &amp; » ecrite telle quelle en base ; un second libelle ordinaire dans la meme liste reste
 *    affiche tel quel ; l'element « Tous » ajoute par le serveur est admis ;
 *  - bilan avant / apres : seules les lignes marquees ZZE2E LH sont creees (par SQL, donnees d'essai), puis retirees ;
 *    aucun produit cree ni modifie (la fiche est fermee par « Retour », sans enregistrer).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const { execFileSync } = require('child_process');
const crypto = require('crypto');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const sql = (t) => "'" + String(t).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";

const LIGNES = {
  labo: [{ id: crypto.randomUUID(), libelle: "ZZE2E LH LABO <i>CHEVRON</i> L'ÉCLAT & CIE" }, { id: crypto.randomUUID(), libelle: 'ZZE2E LH LABO ORDINAIRE &amp; FILS' }],
  gamme: [{ id: crypto.randomUUID(), code: 'ZZE2ELH1', libelle: "ZZE2E LH GAMME <b>GRAS</b> D'ÉTÉ & CO" }, { id: crypto.randomUUID(), code: 'ZZE2ELH2', libelle: 'ZZE2E LH GAMME ORDINAIRE' }],
};
const LISTES = [
  { nom: 'Stats produits / labo', xtype: 'statislaboratoireproduits', champ: 'statislaboratoireproduits #laboratoire', param: 'laboratoireId', rechercher: 'statislaboratoireproduits #rechercher', lignes: LIGNES.labo, frappe: 'zze2e lh labo' },
  { nom: 'Stats produits / gamme', xtype: 'statisgammeproduits', champ: 'statisgammeproduits #gamme', param: 'gammeId', rechercher: 'statisgammeproduits #rechercher', lignes: LIGNES.gamme, frappe: 'zze2e lh gamme' },
  { nom: 'Fiche article, champ « Laboratoire »', fiche: true, champ: 'window[title="Ajouter Article"] #laboratoireId', lignes: LIGNES.labo, frappe: 'zze2e lh labo' },
  { nom: 'Fiche article, champ « Gamme »', fiche: true, champ: 'window[title="Ajouter Article"] #gammeId', lignes: LIGNES.gamme, frappe: 'zze2e lh gamme' },
];

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const erreursPage = [];
  const empreinteProduits = () => q("SELECT CONCAT_WS('|', COUNT(*), MD5(GROUP_CONCAT(lg_FAMILLE_ID, IFNULL(laboratoire_id, ''), IFNULL(gamme_id, ''), IFNULL(str_DESCRIPTION, '') ORDER BY lg_FAMILLE_ID))) FROM t_famille");
  const nettoyer = () => { q("DELETE FROM laboratoire WHERE TRIM(libelle) LIKE 'ZZE2E LH %'"); q("DELETE FROM gamme_produit WHERE TRIM(libelle) LIKE 'ZZE2E LH %' OR code LIKE 'ZZE2ELH%'"); };
  const reste = () => +q("SELECT (SELECT COUNT(*) FROM laboratoire WHERE TRIM(libelle) LIKE 'ZZE2E LH %') + (SELECT COUNT(*) FROM gamme_produit WHERE TRIM(libelle) LIKE 'ZZE2E LH %' OR code LIKE 'ZZE2ELH%')");
  if (reste() > 0) { nettoyer(); }
  const avant = { labos: q('SELECT COUNT(*) FROM laboratoire'), gammes: q('SELECT COUNT(*) FROM gamme_produit'), produits: empreinteProduits() };
  try {
    /* retour Codex (point 7) : insertions dans le bloc protege, le nettoyage final les retire meme en cas d'echec */
    LIGNES.labo.forEach((l) => q(`INSERT INTO laboratoire (id, libelle, status, created_at, modified_at) VALUES (${sql(l.id)}, ${sql(l.libelle)}, 'ENABLE', NOW(), NOW())`));
    LIGNES.gamme.forEach((l) => q(`INSERT INTO gamme_produit (id, code, libelle, status, created_at, modified_at) VALUES (${sql(l.id)}, ${sql(l.code)}, ${sql(l.libelle)}, 'ENABLE', NOW(), NOW())`));
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreursPage.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* menu d'un ecran : parent et entree lus dans le volet de navigation, puis vrais clics */
    const ouvrirParXtype = async (xtype) => {
      const m = await p.evaluate((x) => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
        if (!r && n.get('id') === x) { r = { parent: n.parentNode.get('text'), entree: n.get('text') }; } }); return r; }, xtype);
      if (!m) { throw new Error('Menu introuvable : ' + xtype); }
      const texte = (h) => h.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').trim();
      await ouvrirMenu(p, texte(m.parent), texte(m.entree));
      await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), xtype, { timeout: 30000 });
    };

    for (const L of LISTES) {
      if (L.fiche) {
        const ouverte = await p.evaluate(() => { const w = window.winModifArticleOuverte; return !!(w && !w.isDestroyed && w.isVisible()); });
        if (!ouverte) {
          await ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
          await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager').some((c) => c.isVisible(true)), null, { timeout: 30000 });
          await cliquer(p, 'famillemanager button[text="Créer un Article"]');
          await p.waitForFunction(() => { const w = window.winModifArticleOuverte; return w && !w.isDestroyed && w.isVisible() && w.down('#laboratoireId'); }, null, { timeout: 30000 });
          await p.waitForTimeout(800);
        }
      } else {
        await ouvrirParXtype(L.xtype);
      }
      /* frappe dans le champ : la liste s'ouvre sur les lignes trouvees par le serveur */
      const ids = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; return c ? { input: c.inputEl.dom.id, picker: c.getPicker().getId() } : null; }, L.champ);
      if (!ids) { ok(`${L.nom} : champ trouvé`, false); continue; }
      await p.click('#' + ids.input);
      await p.waitForTimeout(300); /* le champ selectionne son texte juste apres la prise du focus */
      await p.keyboard.type(L.frappe, { delay: 30 });
      const items = p.locator('#' + ids.picker + ' .x-boundlist-item');
      await p.waitForFunction(([pk, n]) => document.querySelectorAll('#' + pk + ' .x-boundlist-item').length >= n + 1
        && Array.from(document.querySelectorAll('#' + pk + ' .x-boundlist-item')).every((e) => e.offsetParent !== null), [ids.picker, L.lignes.length], { timeout: 20000 }).catch(() => ok(`${L.nom} : liste ouverte dans les 20 s`, false));
      const liste = await p.evaluate((pk) => Array.from(document.querySelectorAll('#' + pk + ' .x-boundlist-item')).map((e) => ({ texte: e.textContent.trim(), balises: e.querySelectorAll('*').length })), ids.picker);
      const attendu = L.lignes.map((l) => l.libelle).sort();
      /* le serveur ajoute toujours l'element « Tous » en fin de liste */
      const affiche = liste.map((x) => x.texte).filter((t) => t !== 'Tous').sort();
      ok(`${L.nom} : liste ouverte = base, libellés affichés en texte ligne par ligne (aucune balise créée)`,
        JSON.stringify(affiche) === JSON.stringify(attendu) && liste.every((x) => x.balises === 0) && liste.filter((x) => x.texte === 'Tous').length === 1, JSON.stringify(liste));
      /* clic sur le libelle a chevrons */
      const cible = L.lignes[0];
      const n = liste.findIndex((x) => x.texte === cible.libelle);
      if (n < 0) { ok(`${L.nom} : libellé à chevrons présent dans la liste`, false, JSON.stringify(liste)); await p.keyboard.press('Escape'); continue; }
      const rang = await p.evaluate(([pk, t]) => Array.from(document.querySelectorAll('#' + pk + ' .x-boundlist-item')).findIndex((e) => e.textContent.trim() === t), [ids.picker, cible.libelle]);
      const requetes = [];
      const espion = (r) => { if (L.param && r.url().includes(L.param + '=')) { requetes.push(new URL(r.url()).searchParams.get(L.param)); } };
      p.on('request', espion);
      await items.nth(rang).click();
      await p.waitForTimeout(400);
      const champ = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0];
        return { saisi: c.inputEl.dom.value, valeur: c.getValue(), liste: c.getPicker().isVisible() }; }, L.champ);
      const enBase = q(`SELECT libelle FROM ${L.lignes === LIGNES.labo ? 'laboratoire' : 'gamme_produit'} WHERE id = ${sql(champ.valeur || '')}`);
      ok(`${L.nom} : valeur choisie, le champ montre le libellé tel qu'en base et transmet son identifiant`,
        champ.saisi === cible.libelle && champ.valeur === cible.id && enBase === cible.libelle && !champ.liste, JSON.stringify(champ) + ' / base ' + enBase);
      if (L.param) {
        /* retour Codex (point 3) : la recherche des Stats envoie l'identifiant choisi */
        await cliquer(p, L.rechercher);
        await p.waitForTimeout(1500);
        ok(`${L.nom} : « Rechercher » envoie ${L.param} = identifiant de la ligne choisie`, requetes.length > 0 && requetes[requetes.length - 1] === cible.id, JSON.stringify(requetes));
      }
      p.off('request', espion);
    }
    /* fiche fermee par « Retour », sans enregistrer */
    const w = await p.evaluate(() => { const x = window.winModifArticleOuverte; return x && !x.isDestroyed && x.isVisible(); });
    if (w) { await cliquer(p, 'window[title="Ajouter Article"] button[text="Retour"]'); await p.waitForTimeout(500); }
    ok('Fiche article fermée par « Retour », sans enregistrement', !(await p.evaluate(() => { const x = window.winModifArticleOuverte; return x && !x.isDestroyed && x.isVisible(); })));
    ok('Aucune erreur JavaScript dans la page', erreursPage.length === 0, erreursPage.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    nettoyer();
    ok('Bilan : lignes d\'essai ZZE2E LH retirées, nombre de laboratoires et de gammes revenu à l\'état d\'avant',
      reste() === 0 && q('SELECT COUNT(*) FROM laboratoire') === avant.labos && q('SELECT COUNT(*) FROM gamme_produit') === avant.gammes,
      JSON.stringify(avant) + ' -> ' + q('SELECT COUNT(*) FROM laboratoire') + '/' + q('SELECT COUNT(*) FROM gamme_produit'));
    ok('Bilan : produits (t_famille) inchangés, aucun créé', empreinteProduits() === avant.produits);
    await b.close();
    const ko = res.filter((x) => !x.c);
    console.log(`\n${res.length - ko.length}/${res.length} PASS`);
    process.exit(ko.length ? 1 : 0);
  }
})();
