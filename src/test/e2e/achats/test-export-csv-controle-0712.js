/* SUPPORT D'APPAUL DU 07/12, POINT 1 : « Etat de contrôle Achats », icône « Generer le fichier CSV pour les
 * etiquettes ». Un numero de BL avec « / » (« ABJ/647626 ») faisait du numero un sous-dossier : le CSV n'etait pas
 * ecrit, l'utilisateur recevait une page d'erreur 500 a la place du fichier.
 *
 * Parcours a la souris et au clavier (1366 x 768), pour trois BL clotures reels de la base : un numero avec « / » et
 * deux sans, plusieurs lignes, quantites superieures a 1 :
 *  - periode du BL tapee, numero tape dans « Rechercher un BL », Entree ;
 *  - clic sur l'icone CSV de la ligne, puis « Confirmer ? » dans l'icone (aucune fenetre) ;
 *  - le fichier arrive (pas de 500), nom « LIVRAISON_<numero, / remplace par _>.csv », l'ecran reste sur la liste.
 * Rapprochement : chaque ligne du CSV (CIP ; designation ; prix ; quantite recue) = la ligne du BL en base, ni plus ni
 * moins.
 * Bilan : l'export n'ecrit rien en base (BL, lignes du BL, stock des produits inchanges).
 * Lancement seul : node src/test/e2e/achats/test-export-csv-controle-0712.js
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, cliquer, saisirPeriode } = require('../outils/vues');
const { execFileSync } = require('child_process');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' })
  .replace(/\r/g, '').trim();
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'export-csv-0712-'));

/* BL clotures de 4 a 15 lignes cloturees, dont au moins une quantite > 1 : le plus recent avec « / », les deux plus
   recents sans */
const choisir = (avecBarre, n) => q("SELECT b.lg_BON_LIVRAISON_ID, b.str_REF_LIVRAISON, DATE_FORMAT(b.dt_DATE_LIVRAISON, '%d/%m/%Y')"
  + " FROM t_bon_livraison b JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID AND d.str_STATUT = 'is_Closed'"
  + " WHERE b.str_STATUT = 'is_Closed' AND b.str_REF_LIVRAISON " + (avecBarre ? '' : 'NOT ') + "LIKE '%/%' AND b.dt_DATE_LIVRAISON >= CURDATE() - INTERVAL 60 DAY"
  + " GROUP BY b.lg_BON_LIVRAISON_ID HAVING COUNT(*) BETWEEN 4 AND 15 AND SUM(d.int_QTE_RECUE > 1) > 0"
  + " AND (SELECT COUNT(*) FROM t_bon_livraison x WHERE x.str_REF_LIVRAISON = b.str_REF_LIVRAISON) = 1"
  + " ORDER BY b.dt_DATE_LIVRAISON DESC LIMIT " + n).split('\n').filter(Boolean).map((l) => { const [id, ref, jour] = l.split('\t'); return { id, ref, jour }; });
const BLS = choisir(true, 1).concat(choisir(false, 2));

const lignesBase = (id) => q("SELECT f.int_CIP, f.str_DESCRIPTION, f.int_PRICE, d.int_QTE_RECUE FROM t_bon_livraison_detail d"
  + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_BON_LIVRAISON_ID = '" + id + "' AND d.str_STATUT = 'is_Closed'")
  .split('\n').filter(Boolean).map((l) => l.split('\t'));
/* comparaison de la designation sans tenir compte de l'encodage du fichier (accents) ni des espaces */
const norm = (s) => String(s).normalize('NFD').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
const cle = (l) => [String(l[0]).trim(), norm(l[1]), String(Number(l[2])), String(Number(l[3]))].join(';');
const empreinte = (id) => q("SELECT CONCAT_WS('|', (SELECT CONCAT_WS(',', str_REF_LIVRAISON, str_STATUT, dt_UPDATED, int_MHT) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '" + id + "'),"
  + " (SELECT GROUP_CONCAT(CONCAT_WS(',', lg_BON_LIVRAISON_DETAIL, int_QTE_RECUE, str_STATUT, dt_UPDATED) ORDER BY lg_BON_LIVRAISON_DETAIL) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '" + id + "'),"
  + " (SELECT SUM(s.int_NUMBER_AVAILABLE) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID IN (SELECT lg_FAMILLE_ID FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '" + id + "')))");

(async () => {
  ok('Jeu d\'essai : un BL avec « / » et deux sans, trouvés en base', BLS.length === 3 && BLS[0].ref.indexOf('/') >= 0 && BLS[1].ref.indexOf('/') < 0,
    BLS.map((x) => x.jour).join(', '));
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  const servlet = []; p.on('response', (r) => { if (/DownloadFileServlet/.test(r.url())) { servlet.push(r.status()); } });
  await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const ouverture = p.waitForResponse((r) => /etat-control-bon\/list/.test(r.url()), { timeout: 120000 });
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Etat de contrôle Achats');
    await ouverture;
    await p.waitForTimeout(1000);
    for (const bl of BLS) {
      const nom = bl.ref.indexOf('/') >= 0 ? 'BL avec « / »' : 'BL sans « / »';
      const avant = empreinte(bl.id);
      await saisirPeriode(p, '#datefin', bl.jour, bl.jour);
      const liste = p.waitForResponse((r) => /etat-control-bon\/list/.test(r.url()), { timeout: 120000 });
      await cliquer(p, '#rechecher');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(bl.ref, { delay: 20 });
      await p.keyboard.press('Enter');
      await liste;
      await p.waitForFunction(() => !Ext.ComponentQuery.query('etatscontrolemanager')[0].getStore().isLoading());
      const rang = await p.evaluate((ref) => Ext.ComponentQuery.query('etatscontrolemanager')[0].getStore().findBy((r) => String(r.get('strREFLIVRAISON')) === ref), bl.ref);
      ok(nom + ' : la ligne du BL est dans la liste', rang >= 0, rang);
      if (rang < 0) { continue; }
      const n = servlet.length;
      const grille = await p.evaluate(() => Ext.ComponentQuery.query('etatscontrolemanager')[0].getView().getEl().dom.id);
      const icone = p.locator('#' + grille + ' .act-excel').nth(rang);
      await icone.scrollIntoViewIfNeeded();
      await icone.click();
      const confirmer = p.locator('.prestige-confirmer-icone').first();
      const enLigne = await confirmer.waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false);
      const fenetre = await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length);
      ok(nom + ' : la confirmation se fait dans l\'icône, sans fenêtre', enLigne && fenetre === 0, JSON.stringify({ enLigne, fenetre }));
      await p.waitForTimeout(500);
      const tel = p.waitForEvent('download', { timeout: 60000 }).catch(() => null);
      if (enLigne) { await confirmer.click(); } else { await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()} button[itemId=yes]')[0].btnEl.dom.click()); }
      const d = await tel;
      await p.waitForTimeout(800);
      const statut = servlet.slice(n);
      const surLaListe = await p.evaluate(() => !!(window.Ext && Ext.ComponentQuery.query('etatscontrolemanager')[0])).catch(() => false);
      const attendu = 'LIVRAISON_' + bl.ref.replace(/[\\/:*?"<>|]/g, '_') + '.csv';
      ok(nom + ' : le fichier arrive (pas de 500), nommé ' + attendu + ', l\'écran reste sur la liste',
        !!d && d.suggestedFilename() === attendu && statut.every((s) => s === 200) && surLaListe,
        JSON.stringify({ fichier: d && d.suggestedFilename(), statut, surLaListe }));
      if (!d) {
        if (!surLaListe) { await p.goBack().catch(() => {}); break; }
        continue;
      }
      const chemin = path.join(dossier, 'bl-' + BLS.indexOf(bl) + '.csv');
      await d.saveAs(chemin);
      const brut = fs.readFileSync(chemin);
      let texte = brut.toString('utf8'); if (texte.indexOf('�') >= 0) { texte = brut.toString('latin1'); }
      const csv = texte.split(/\r?\n/).filter((l) => l.trim()).map((l) => cle(l.split(';')));
      const base = lignesBase(bl.id).map(cle);
      /* comparaison en multiensemble (retour de Codex) : une ligne repetee doit l'etre autant de fois des deux cotes */
      const reste = csv.slice(), manquants = [];
      base.forEach((x) => { const i = reste.indexOf(x); if (i < 0) { manquants.push(x); } else { reste.splice(i, 1); } });
      const enTrop = reste;
      ok(nom + ' : rapprochement CSV = base, ligne par ligne (' + base.length + ' lignes, quantités > 1 comprises)',
        csv.length === base.length && manquants.length === 0 && enTrop.length === 0 && base.some((x) => Number(x.split(';')[3]) > 1),
        JSON.stringify({ csv: csv.length, base: base.length, manquants, enTrop }));
      ok(nom + ' : bilan, l\'export n\'écrit rien (BL, lignes, stock)', empreinte(bl.id) === avant, '');
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack + ' ' + erreurs.join(' | '));
  } finally {
    await b.close();
    fs.rmSync(dossier, { recursive: true, force: true });
    const echecs = res.filter((x) => !x).length;
    console.log('\n' + (res.length - echecs) + '/' + res.length + (echecs ? ' ECHEC' : ' OK'));
    process.exit(echecs ? 1 : 0);
  }
})();
