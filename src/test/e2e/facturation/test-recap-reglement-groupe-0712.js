/* SUPPORT D'APPAUL DU 07/12, POINT 2 : « Factures Compagnies Ass », icône « Récapitulatif de règlement ». Le modele
 * rp_recap_reglement_groupe.jrxml n'etait dans aucun commit : absent du dossier REPORTS de l'officine, l'edition
 * echouait sans message et l'onglet s'ouvrait sur un PDF inexistant.
 *
 * Parcours a la souris (1366 x 768), sur trois factures de groupe reglees de la base (sous-factures soldees ou non) :
 *  - la premiere avec le modele present dans REPORTS (il reste prioritaire) ;
 *  - les deux autres avec le modele retire de REPORTS le temps du test (cas d'appaul), puis remis ;
 *  - periode de la facture de groupe tapee, « rechercher », clic sur l'icone de la ligne : l'onglet montre le PDF.
 * Rapprochement : chaque sous-facture reglee du PDF (numero, montant, verse, restant) = base ; totaux = sommes ; total
 * verse en lettres, montant entre parentheses = base ; aucune sous-facture non reglee dans le PDF.
 * Bilan : l'edition n'ecrit rien en base (factures, groupe).
 * Lancement seul : node src/test/e2e/facturation/test-recap-reglement-groupe-0712.js
 */
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const editions = require('../support/editions');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');

const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 })
  .replace(/\r/g, '').trim();
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }

const MODELE = process.env.REPORTS_MODELES || 'D:\\CONF\\LABOREX\\REPORTS';
const FICHIER = path.join(MODELE, 'rp_recap_reglement_groupe.jrxml');
const MIS_DE_COTE = FICHIER + '.e2e0712';
const remettre = () => { if (fs.existsSync(MIS_DE_COTE) && !fs.existsSync(FICHIER)) { fs.renameSync(MIS_DE_COTE, FICHIER); } };
process.on('exit', remettre);

/* factures de groupe : 2 a 12 sous-factures reglees ; une soldee, une avec reste, une autre */
const CAS = q("SELECT g.lg_GROUPE_ID, g.str_CODE_FACTURE, DATE_FORMAT(MAX(g.dt_CREATED), '%d/%m/%Y'), SUM(f.dbl_MONTANT_RESTANT) > 0"
  + " FROM t_groupe_factures g JOIN t_facture f ON f.lg_FACTURE_ID = g.lg_FACTURES_ID"
  + " GROUP BY g.lg_GROUPE_ID, g.str_CODE_FACTURE HAVING SUM(f.dbl_MONTANT_PAYE > 0) BETWEEN 2 AND 12 ORDER BY MAX(g.dt_CREATED) DESC LIMIT 40")
  .split('\n').filter(Boolean).map((l) => { const [groupe, code, jour, reste] = l.split('\t'); return { groupe, code, jour, reste: reste === '1' }; });
const JEU = [CAS.find((c) => !c.reste), CAS.find((c) => c.reste), CAS.filter((c) => !c.reste)[1]].filter(Boolean);

const lignes = (c) => q("SELECT f.str_CODE_FACTURE, ROUND(f.dbl_MONTANT_CMDE), ROUND(f.dbl_MONTANT_PAYE), ROUND(f.dbl_MONTANT_RESTANT), f.dbl_MONTANT_PAYE > 0"
  + " FROM t_groupe_factures g JOIN t_facture f ON f.lg_FACTURE_ID = g.lg_FACTURES_ID"
  + " JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID = f.str_CUSTOMER"
  + " WHERE g.lg_GROUPE_ID = " + c.groupe + " AND g.str_CODE_FACTURE = '" + c.code + "'")
  .split('\n').filter(Boolean).map((l) => { const x = l.split('\t'); return { code: x[0], montant: +x[1], verse: +x[2], reste: +x[3], reglee: x[4] === '1' }; });
const empreinte = (c) => q("SELECT CONCAT_WS('|', COUNT(*), SUM(f.dbl_MONTANT_PAYE), SUM(f.dbl_MONTANT_RESTANT), MAX(f.dt_UPDATED), MAX(g.dt_UPDATED), SUM(g.int_PAYE))"
  + " FROM t_groupe_factures g JOIN t_facture f ON f.lg_FACTURE_ID = g.lg_FACTURES_ID WHERE g.lg_GROUPE_ID = " + c.groupe + " AND g.str_CODE_FACTURE = '" + c.code + "'");
/* montants comme le PDF les ecrit (\u00ab #,##0 \u00bb : milliers separes par une espace) ; espaces insecables ramenees a des
   espaces */
const fmt = (n) => String(Math.round(+n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const espaces = (t) => String(t).replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const montants = (a, b, c) => ' ' + fmt(a) + ' ' + fmt(b) + ' ' + fmt(c);

(async () => {
  ok('Jeu d\'essai : trois factures de groupe réglées (soldées et avec reste)', JEU.length === 3 && JEU.some((c) => c.reste) && JEU.some((c) => !c.reste),
    JEU.map((c) => c.jour + (c.reste ? ' avec reste' : ' soldée')).join(', '));
  ok('Le modèle est présent dans REPORTS au départ', fs.existsSync(FICHIER), FICHIER);
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
  try {
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await V.ouvrirMenu(p, 'FACTURATION', 'Factures Compagnies Ass');
    await p.waitForFunction(() => Ext.ComponentQuery.query('groupeInvoices').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    for (let i = 0; i < JEU.length; i++) {
      const c = JEU[i];
      const sansModele = i > 0;
      const nom = 'Cas ' + (i + 1) + (sansModele ? ' (modèle absent de REPORTS)' : ' (modèle dans REPORTS)') + (c.reste ? ', avec reste' : ', soldée');
      if (sansModele && fs.existsSync(FICHIER)) { fs.renameSync(FICHIER, MIS_DE_COTE); }
      const avant = empreinte(c);
      await V.saisir(p, 'groupeInvoices #dt_start', c.jour);
      await V.saisir(p, 'groupeInvoices #dt_end', c.jour);
      await V.saisir(p, '#groupeSearch', c.code);
      await V.cliquer(p, 'groupeInvoices button[text=rechercher]');
      await p.waitForFunction(() => !Ext.getCmp('invoiceGRID').getStore().isLoading(), null, { timeout: 30000 });
      await p.waitForTimeout(300);
      const rang = await p.evaluate(([g, code]) => Ext.getCmp('invoiceGRID').getStore().findBy((r) => String(r.get('lg_GROUPE_ID')) === g && String(r.get('CODEFACTURE')) === code), [c.groupe, c.code]);
      ok(nom + ' : la facture de groupe est dans la liste', rang >= 0, rang);
      if (rang < 0) { remettre(); continue; }
      const vue = await p.evaluate(() => Ext.getCmp('invoiceGRID').getView().getEl().dom.id);
      const icone = p.locator('#' + vue + ' .x-grid-row, #' + vue + ' tr.x-grid-data-row').nth(rang).locator('.recu').first();
      const [onglet] = await Promise.all([ctx.waitForEvent('page', { timeout: 60000 }), icone.click()]);
      let statut = null; onglet.on('response', (r) => { if (/ws_rp_recap|data\/reports\/pdf/.test(r.url())) { statut = r.status(); } });
      await onglet.waitForLoadState('load', { timeout: 120000 }).catch(() => {});
      await onglet.waitForTimeout(500);
      const adresse = onglet.url();
      const nomPdf = /data\/reports\/pdf\/([^?#]+\.pdf)/.exec(adresse);
      const fichier = nomPdf ? editions.fichierEdition(decodeURIComponent(nomPdf[1])) : null;
      const present = !!fichier && fs.existsSync(fichier);
      const page = present ? '' : await onglet.evaluate(() => document.body ? document.body.innerText : '').catch(() => '');
      ok(nom + ' : l\'onglet s\'ouvre sur le PDF écrit', present, JSON.stringify({ adresse: adresse.replace(/^.*\/prestige/, ''), statut, page: page.slice(0, 160) }));
      if (!present) {
        /* sans PDF : un message lisible dans l'onglet (accents justes), jamais une page blanche ou un fichier absent */
        ok(nom + ' : sans PDF, l\'onglet dit lisiblement que le récapitulatif n\'a pas pu être édité',
          /Le récapitulatif du règlement n'a pas pu être édité/.test(page) && !/Ã/.test(page), page.slice(0, 160));
      }
      await onglet.close().catch(() => {});
      if (sansModele) { remettre(); }
      if (!present) { continue; }
      const texte = execFileSync('pdftotext', ['-enc', 'UTF-8', '-raw', fichier, '-'], { encoding: 'utf8' });
      /* fusion du 09/12 : « Bodoni MT Black » (police d'Office) manque sur certains postes ; le PDF ne doit dependre d'aucune police du poste */
      const polices = execFileSync('pdffonts', [fichier], { encoding: 'utf8' }).split(/\r?\n/).slice(2).filter(Boolean)
        .map((l) => { const x = l.trim().split(/\s+/); return { nom: x[0].replace(/^[A-Z]{6}\+/, ''), integree: x[x.length - 5] === 'yes' }; });
      /* polices standard du PDF (Courier pour Monospaced...) : toujours disponibles au lecteur, jamais integrees */
      const standard = (p) => /^(Courier|Helvetica|Times-|Symbol|ZapfDingbats)/.test(p.nom);
      /*
       * modele de repli du WAR (REPORTS sans le modele) : il nommait « Bodoni MT Black », police d'Office non livree.
       * Sur ce poste Bodoni est installee et Jasper ecrivait ces textes en Helvetica ; sur une caisse sans Bodoni, il
       * refuse le PDF (« Font is not available to the JVM »). Ces textes sortent en Times New Roman gras, livree par le
       * WAR (DejaVuSerif-Bold), integree au PDF. Le modele de REPORTS est celui de l'officine : hors de ce controle,
       * comme les factures de groupe qui nomment aussi Bodoni.
       */
      if (sansModele) {
        ok(nom + ' : modèle du WAR, polices du PDF intégrées, titres en DejaVuSerif-Bold livrée dans le WAR',
          polices.some((p) => p.nom === 'DejaVuSerif-Bold' && p.integree)
          && polices.every((p) => (p.integree || standard(p)) && !/Bodoni/i.test(p.nom)), polices.map((p) => p.nom + (p.integree ? '' : ' (non intégrée)')).join(', '));
      }
      const lignesPdf = texte.split(/\r?\n/).map(espaces).filter(Boolean);
      const base = lignes(c);
      const reglees = base.filter((x) => x.reglee), autres = base.filter((x) => !x.reglee);
      /* ligne : numero, organisme, puis les trois montants en fin de ligne (le nom peut finir par des chiffres) */
      const absentes = reglees.filter((x) => !lignesPdf.some((l) => l.startsWith(x.code + ' ') && l.endsWith(montants(x.montant, x.verse, x.reste))));
      const enTrop = autres.filter((x) => lignesPdf.some((l) => l.startsWith(x.code + ' ')));
      ok(nom + ' : rapprochement PDF = base, ' + reglees.length + ' sous-factures réglées (numéro, montant, versé, restant), aucune non réglée',
        reglees.length >= 2 && absentes.length === 0 && enTrop.length === 0, JSON.stringify({ absentes: absentes.map((x) => x.code), enTrop: enTrop.map((x) => x.code) }));
      const t = reglees.reduce((a, x) => [a[0] + x.montant, a[1] + x.verse, a[2] + x.reste], [0, 0, 0]);
      ok(nom + ' : totaux du PDF = sommes de la base (' + t.join(' / ') + ')', lignesPdf.indexOf('TOTAL' + montants(t[0], t[1], t[2])) >= 0, '');
      ok(nom + ' : total versé en lettres, montant entre parenthèses = base', espaces(texte).indexOf('(' + fmt(t[1]) + ' FCFA)') >= 0, fmt(t[1]));
      ok(nom + ' : bilan, l\'édition n\'écrit rien en base', empreinte(c) === avant, '');
    }
    ok('Le modèle est remis dans REPORTS', fs.existsSync(FICHIER) && !fs.existsSync(MIS_DE_COTE), '');
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack + ' ' + erreurs.join(' | '));
  } finally {
    remettre();
    await b.close();
    const echecs = res.filter((x) => !x).length;
    console.log('\n' + (res.length - echecs) + '/' + res.length + (echecs ? ' ECHEC' : ' OK'));
    process.exit(echecs ? 1 : 0);
  }
})();
