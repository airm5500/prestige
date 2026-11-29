/* PLAN DU 29/11, POINT 5 : Fiche article, saisie des dates de péremption et des lots, par le vrai écran.
 *  - menu GESTION DU STOCK > Fiche Article ; CIP tapé, Entrée ; action « Modifier la date de péremption » ;
 *  - même saisie que la commande en cours : 0130 = 31/01/2030, 010128 = 01/01/2028, 01/27 = 31/01/2027 ; la date
 *    comprise s'affiche sous le champ ; date passée (0126) et impossible (13/27) refusées, motif sous le champ, fenêtre
 *    ouverte, rien d'enregistré, aucune fenêtre surgissante ;
 *  - « Voir les lots / péremptions » : les 3 lots saisis y sont TOUS, y compris celui à plus de 24 mois (2030), qui était
 *    caché (cas d'appaul du 20/11) ; dates, quantités saisies et restantes, numéros = base ; ordre par date ;
 *  - « Imprimer » de cette fenêtre : le PDF porte les mêmes lots, mêmes dates ;
 *  - bilan : exactement 3 lots de plus pour ce produit (quantité 3, 1 par défaut, 2), stock du produit inchangé ;
 *  - ergonomie à 1280×600 : fenêtre et motif de refus visibles ; aucune erreur JavaScript ; jeu d'essai retiré.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const C = require('../audits/commun');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ok, q, exec, MARQUE } = C;
/* corps du PDF ; quelques essais si le fichier n'est pas encore servi (banc a plusieurs domaines : le PDF est ecrit dans le
 * dossier de la configuration du poste, puis recopie dans celui du domaine d'essai) */
const lirePdf = async (ctx, url) => {
  for (let i = 0; ; i++) {
    const corps = await (await ctx.request.get(url)).body();
    if (corps.slice(0, 4).toString() === '%PDF' || i >= 20) { return corps; }
    await new Promise((r) => setTimeout(r, 300));
  }
};
const textePdf = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });

(async () => {
  const P = C.produit(11, 40, "AND NOT EXISTS (SELECT 1 FROM t_lot l WHERE l.lg_FAMILLE_ID = f.lg_FAMILLE_ID) AND f.int_CIP REGEXP '^[0-9]{7}$'");
  /* lots d'essai du produit, y compris un numero tape incomplet */
  C.etat.restaurations.push("DELETE FROM t_lot WHERE lg_FAMILLE_ID = '" + P.id + "' AND int_NUM_LOT LIKE '%-P5-%' AND dt_CREATED >= CURDATE()");
  const cip = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + P.id + "'");
  const stockAvant = q("SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + P.id + "' AND lg_EMPLACEMENT_ID = '1'");
  const lotsAvant = Number(q("SELECT COUNT(*) FROM t_lot WHERE lg_FAMILLE_ID = '" + P.id + "'"));
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'p5-'));
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
  const p = await ctx.newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  const action = async (texte) => {
    const ligne = p.locator('.x-grid-row').filter({ visible: true, hasText: cip }).first();
    await ligne.waitFor({ timeout: 60000 });
    const icone = ligne.locator('img[data-qtip="' + texte + '"]');
    if (await icone.count() && await icone.first().isVisible()) {
      await icone.first().click();
    } else {
      await ligne.locator('img[data-qtip="Autres actions"]').click();
      const entree = p.locator('.x-menu-item').filter({ visible: true, hasText: texte }).first();
      await entree.waitFor({ timeout: 10000 });
      await entree.click();
    }
  };
  const fenetreSaisie = () => p.locator('.x-window').filter({ visible: true, hasText: 'Ajouter date de péremption' }).first();
  const apercu = () => p.evaluate(() => Ext.getCmp('apercuPeremption').getEl().dom.textContent.trim());
  const erreurDate = () => p.evaluate(() => { const f = Ext.getCmp('dt_peremption'); const w = f.up('window').el.getBox();
    if (!f.errorEl || !f.errorEl.isVisible()) { return null; } const e = f.errorEl.getBox(); return { t: f.errorEl.dom.textContent, dedans: e.bottom <= w.bottom + 1 && e.right <= w.right + 1 }; });
  const taper = async (id, texte) => { await p.click('#' + await p.evaluate((x) => Ext.getCmp(x).inputEl.dom.id, id));
    await p.waitForTimeout(250); /* le champ selectionne son texte juste apres la prise du focus */
    await p.keyboard.press('Control+A'); await p.keyboard.type(texte, { delay: 15 });
    await p.waitForTimeout(300); /* l'apercu suit la valeur du champ, mise a jour 50 ms apres la derniere touche */ };
  const valider = () => cliquer(p, 'window button[text=Valider]');
  const lotsProduit = () => q("SELECT CONCAT(int_NUM_LOT, '|', DATE_FORMAT(dt_PEREMPTION, '%d/%m/%Y'), '|', int_NUMBER, '|', current_stock) FROM t_lot WHERE lg_FAMILLE_ID = '" + P.id + "' AND int_NUM_LOT LIKE '" + MARQUE + "-P5-%' ORDER BY dt_PEREMPTION").split(/\r?\n/).filter(Boolean);
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await cliquer(p, 'famillemanager #rechecher');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(cip, { delay: 20 });
    await p.keyboard.press('Enter');

    /* refus : date passee puis impossible */
    await action('Modifier la date de péremption');
    await fenetreSaisie().waitFor({ timeout: 30000 });
    const champType = await p.evaluate(() => Ext.getCmp('dt_peremption').getXType());
    ok('Champ « Date de péremption » en saisie libre (comme la commande en cours)', champType === 'textfield', champType);
    await taper('numLot', MARQUE + '-P5-A');
    await taper('dt_peremption', '0126');
    ok('Aperçu de 0126 : « Date passée : 31/01/2026. »', (await apercu()) === 'Date passée : 31/01/2026.', await apercu());
    await valider();
    let e = await erreurDate();
    ok('0126 refusée : motif sous le champ, dans la fenêtre ; fenêtre ouverte ; rien d\'enregistré ; aucune fenêtre surgissante',
      e && e.t.indexOf('Date passée : 31/01/2026.') >= 0 && e.dedans && await fenetreSaisie().isVisible() && lotsProduit().length === 0
      && await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())), JSON.stringify(e));
    await taper('dt_peremption', '13/27');
    await valider();
    e = await erreurDate();
    ok('13/27 refusée : « Date impossible »', e && /Date impossible/.test(e.t) && lotsProduit().length === 0, JSON.stringify(e));

    /* 3 lots varies */
    const saisies = [['A', '0130', '3', '31/01/2030'], ['B', '010128', '', '01/01/2028'], ['C', '01/27', '2', '31/01/2027']];
    for (const [s, d, n, attendu] of saisies) {
      if (!(await fenetreSaisie().isVisible())) {
        await action('Modifier la date de péremption');
        await fenetreSaisie().waitFor({ timeout: 30000 });
      }
      await taper('numLot', MARQUE + '-P5-' + s);
      await taper('dt_peremption', d);
      ok(`Aperçu de ${d} : « → ${attendu} »`, (await apercu()) === '→ ' + attendu, await apercu());
      if (n) { await taper('quantity', n); }
      await valider();
      await fenetreSaisie().waitFor({ state: 'hidden', timeout: 30000 });
      await p.waitForTimeout(800);
    }
    const attendus = [`${MARQUE}-P5-C|31/01/2027|2|2`, `${MARQUE}-P5-B|01/01/2028|1|1`, `${MARQUE}-P5-A|31/01/2030|3|3`];
    ok('Base : les 3 lots, dates lues comme à la commande, quantités 3 / 1 par défaut / 2', JSON.stringify(lotsProduit()) === JSON.stringify(attendus), JSON.stringify(lotsProduit()));
    ok('Bilan : exactement 3 lots de plus pour ce produit, stock inchangé', Number(q("SELECT COUNT(*) FROM t_lot WHERE lg_FAMILLE_ID = '" + P.id + "'")) === lotsAvant + 3
      && q("SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + P.id + "' AND lg_EMPLACEMENT_ID = '1'") === stockAvant);

    /* fenetre des lots : tous visibles, y compris a plus de 24 mois */
    await action('Voir les lots / péremptions');
    const fen = p.locator('.x-window').filter({ visible: true, hasText: 'Date péremption' }).first();
    await fen.waitFor({ timeout: 30000 });
    await fen.locator('.x-grid-row').filter({ hasText: MARQUE + '-P5-' }).first().waitFor({ timeout: 30000 });
    const entetes = (await fen.locator('.x-column-header-text').allTextContents()).map((t) => t.trim()).filter(Boolean);
    const lignes = [];
    for (const l of await fen.locator('.x-grid-row').filter({ hasText: MARQUE + '-P5-' }).all()) {
      const c = (await l.locator('td').allTextContents()).map((t) => t.trim());
      lignes.push([c[entetes.indexOf('N° Lot')], c[entetes.indexOf('Date péremption')], c[entetes.indexOf('Quantité saisie')], c[entetes.indexOf('Quantité restante lot')]].join('|'));
    }
    ok('Fenêtre des lots : les 3 lots, y compris 31/01/2030 (plus de 24 mois), par date, quantités = base', JSON.stringify(lignes) === JSON.stringify(attendus), JSON.stringify(lignes));

    /* PDF de la fenetre */
    const [popup] = await Promise.all([ctx.waitForEvent('page', { timeout: 60000 }), fen.locator('.x-btn').filter({ hasText: 'Imprimer' }).first().click()]);
    await popup.waitForURL(/\.pdf/, { timeout: 60000 });
    const f = path.join(dossier, 'lots.pdf');
    fs.writeFileSync(f, await lirePdf(ctx, popup.url()));
    await popup.close();
    const t = textePdf(f);
    const dansPdf = attendus.map((x) => x.split('|')).filter((x) => t.split('\n').some((y) => y.indexOf(x[0]) >= 0 && y.indexOf(x[1]) >= 0));
    ok('PDF de la fenêtre : les 3 lots avec leur date, comme l\'écran', dansPdf.length === 3, t.split('\n').filter((y) => y.indexOf(MARQUE) >= 0).join(' / '));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack + ' ' + erreurs.join(' | '));
  } finally {
    await b.close();
    fs.rmSync(dossier, { recursive: true, force: true });
    C.nettoyer();
    ok('Jeu d\'essai retiré', q("SELECT COUNT(*) FROM t_lot WHERE int_NUM_LOT LIKE '" + MARQUE + "-P5-%'") === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
