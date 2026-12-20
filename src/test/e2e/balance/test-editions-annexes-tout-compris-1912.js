/* MENUS PAR PAIRE, EDITIONS ANNEXES (reponse du 19/12 : « Oui, ajouter ») : sur la copie « Balance Vente/Caisse2 tout
 * compris », les editions des onglets annexes disent « tout compris » dans leur titre ; sur l'ecran d'origine, leur
 * titre reste celui d'avant. Meme chose pour la fenetre « Évolution du CA » du tableau de bord.
 *
 * Avant : le chiffre des editions de la copie comptait bien les produits coches (sansCoches=false), mais rien ne le
 * disait dans le titre : un PDF de la copie ne se distinguait pas d'un PDF de l'ecran d'origine.
 *
 * Parcours (par les clics) : la copie est ouverte, puis l'ecran d'origine (les deux onglets restent ouverts : chaque
 * bouton doit agir sur SON ecran). Dans chacun, onglets « Analyse comparative », « Evolution par mode » et « Suivi panier
 * moyen » : periode « 3 derniers mois », rechercher, puis Imprimer et Exporter ; l'adresse ouverte par le clic est
 * relue dans la meme session, le PDF par pdftotext, le classeur par openpyxl.
 * Controles, pour chaque edition : la demande porte sansCoches=false (copie) / true (origine) ; le titre (PDF : « SUIVI
 * DU PANIER MOYEN », ligne « Période : » de l'analyse ; Excel : titre du classeur) porte « TOUT COMPRIS » sur la copie
 * et ne le porte pas sur l'origine. « Balance (ancienne) » : controlee si l'onglet est visible (parametre du poste).
 * Tableau de bord : bouton « Évolution du CA » de la copie et de l'origine, titre de la fenetre.
 * Bilan : lecture seule (aucune requete d'ecriture vers l'API).
 * Lancement seul : DB_TEST=capitale E2E_BASE_LIBRE=1 BASE=... node src/test/e2e/balance/test-editions-annexes-tout-compris-1912.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const TMP = path.join(ENV_E2E.TMP, 'editions-annexes-1912'); fs.mkdirSync(TMP, { recursive: true });
const lireXlsx = (f) => JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `import json,sys,openpyxl
wb=openpyxl.load_workbook(sys.argv[1])
print(json.dumps({ws.title:[[c.value for c in r] for r in ws.iter_rows()] for ws in wb.worksheets},ensure_ascii=False,default=str))`, f], { encoding: 'utf8' }));
/* classeur ancien format (.xls, export de l'analyse comparative) */
const lireXls = (f) => JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `import json,sys,xlrd
wb=xlrd.open_workbook(sys.argv[1])
print(json.dumps({s.name:[s.row_values(i) for i in range(s.nrows)] for s in wb.sheets()},ensure_ascii=False,default=str))`, f], { encoding: 'utf8' }));
const pdfTexte = (f) => { try { return execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { return ''; } };
const TC = /TOUT COMPRIS/i;
/* contre-verification Codex du 20/12 (D2) : titres compares EN ENTIER, espaces ramenes a un seul */
const norm = (l) => String(l).replace(/[\s\u00a0\u202f]+/g, ' ').trim();
const echap = (s) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const DATE = '\\d{2}/\\d{2}/\\d{4}';
/* (D1) controles non verifies comptes a part : un passage qui en a n'est pas « OK » */
const nonVerifies = [];

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 950 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const err = [];
  p.on('pageerror', (e) => err.push(String(e.message)));
  /* chaque demande d'edition (PDF ou classeur) avec son heure : apres un clic, la premiere demande emise APRES le clic
     est la sienne (un servlet redirige ensuite vers le fichier, et sa fenetre peut s'ouvrir en retard : on ne se fie
     ni a l'ordre des fenetres ni a leur adresse d'arrivee) */
  const demandes = [];
  ctx.on('request', (r) => { if (/BalancePdfServlet|TvaServlet|\/(pdf|excel)\?/.test(r.url())) { demandes.push({ t: Date.now(), url: r.url() }); } });
  const ouvertes = [];
  ctx.on('page', (x) => ouvertes.push(x));
  const ecritures = [];
  p.on('request', (r) => { if (r.method() !== 'GET' && /\/api\//.test(r.url()) && !/support|journal|evenement|user\/auth|connexion/.test(r.url())) { ecritures.push(r.method() + ' ' + r.url()); } });
  const sansMasque = () => p.waitForFunction(() => !Array.from(document.querySelectorAll('.x-mask')).some((m) => m.offsetParent !== null && m.offsetWidth > 0 && m.offsetHeight > 0
    && getComputedStyle(m).visibility !== 'hidden'), null, { timeout: 600000, polling: 100 });
  const menuDe = (id) => p.evaluate((x) => { let t = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === x) { t = [n.parentNode.get('text'), n.get('text')]; } }); return t; }, id);
  /* le composant VISIBLE de cet xtype exact (la copie herite de l'origine : 'balancesalecahs' les trouve tous deux) */
  const idDe = (xtype, sel) => p.evaluate(([x, s]) => { const e = Ext.ComponentQuery.query(x).filter((c) => c.getXType() === x && c.isVisible(true))[0];
    const c = e ? (s ? e.down(s) : e) : null; return c ? c.getId() : null; }, [xtype, sel]);
  const cliquer = async (xtype, sel) => { const id = await idDe(xtype, sel); if (!id) { throw new Error('absent : ' + xtype + ' ' + sel); } await p.click('#' + id); };
  const ouvrir = async (xtype, libelle) => {
    const m = await menuDe(xtype);
    ok(`Menu « ${libelle} » présent`, !!m && m[1] === libelle, JSON.stringify(m));
    await vues.ouvrirMenu(p, m[0], libelle);
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.getXType() === x && c.isVisible(true)), xtype, { timeout: 60000 });
    await sansMasque();
    await p.waitForTimeout(800);
  };
  /* clic d'un bouton qui ouvre une adresse (PDF en flux ou classeur en piece jointe) : adresse relevee puis relue */
  const telecharger = async (xtype, bouton, nom) => {
    const t0 = Date.now(), avant = ouvertes.length;
    await cliquer(xtype, '#' + bouton);
    const sienne = () => demandes.find((d) => d.t >= t0);
    for (let i = 0; i < 150 && !sienne(); i++) { await p.waitForTimeout(200); }
    await p.waitForTimeout(2500);
    const url = sienne() ? sienne().url : '';
    const apres = demandes.filter((d) => d.t >= t0 && !/data\/reports/.test(d.url));
    /* une seule edition demandee par le clic (le nombre de fenetres, variable selon le telechargement, est affiche) */
    ok(`${nom} : une seule édition demandée par le clic`, apres.length === 1, (ouvertes.length - avant) + ' fenêtre(s) ; ' + apres.map((d) => d.url.replace(/^.*\/prestige\//, '')).join(' | '));
    ouvertes.slice(avant).forEach((x) => x.close().catch(() => {}));
    if (!url || url === 'about:blank') { return { url: '', s: 0, texte: '', feuille: [] }; }
    const r = await p.evaluate(async (u) => { const x = await fetch(u, { credentials: 'same-origin' }); const a = new Uint8Array(await x.arrayBuffer()); let s = '';
      for (let i = 0; i < a.length; i += 8192) { s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); }
      return { s: x.status, t: x.headers.get('content-type') || '', b64: btoa(s) }; }, url);
    const pdf = /pdf/.test(r.t), xls = /ms-excel/.test(r.t);
    const fichier = path.join(TMP, nom + (pdf ? '.pdf' : (xls ? '.xls' : '.xlsx')));
    fs.writeFileSync(fichier, Buffer.from(r.b64, 'base64'));
    let texte = '', feuille = [];
    if (pdf) { texte = pdfTexte(fichier); } else if (xls || /spreadsheetml/.test(r.t)) { try { feuille = Object.values((xls ? lireXls : lireXlsx)(fichier))[0] || []; texte = feuille.slice(0, 6).map((l) => l.filter((v) => v !== null).join(' ')).join('\n'); } catch (e) { texte = ''; } }
    fs.writeFileSync(path.join(TMP, nom + '.txt'), texte);
    return { url, s: r.s, t: r.t, texte };
  };
  const premieres = (t) => t.split('\n').filter((l) => l.trim()).slice(0, 4).join(' | ').replace(/\s+/g, ' ');

  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const ecrans = [['tout', 'balancesalecahstoutcompris', 'Balance Vente/Caisse2 tout compris'], ['sans', 'balancesalecahs', 'Balance Vente/Caisse2']];
    /* les deux ecrans ouverts l'un apres l'autre ; chacun reste ouvert */
    for (const [mode, xtype, libelle] of ecrans) {
      await ouvrir(xtype, libelle);
      const attendu = mode === 'sans' ? 'true' : 'false';
      /* suffixe attendu : seulement sur la copie ; titre attendu EN ENTIER (D2) ; adresse et format attendus du bouton (D3) */
      const S = mode === 'tout' ? ' (TOUT COMPRIS)' : '';
      const periodePdf = new RegExp('^Période : trois mois, du ' + DATE + ' au ' + DATE + echap(S) + ' - (écart d\'une période à la précédente|une seule période : chiffres bruts, sans écart)$');
      const exact = (t) => new RegExp('^' + echap(t) + '$');
      const onglets = [
        ['Analyse comparative', 'Analyse', 'typePeriode', [['analyseImprimer', 'analyse-pdf', periodePdf, /\/analyse\/pdf\?/, /pdf/],
          ['analyseExporter', 'analyse-excel', exact('ANALYSE COMPARATIVE BALANCE VENTE / CAISSE - trois mois' + S), /\/analyse\/excel\?/, /excel|spreadsheetml/]]],
        ['volution par mode', 'Modes', 'typePeriodeModes', [['modesImprimer', 'modes-pdf', periodePdf, /\/analyse\/pdf\?/, /pdf/],
          ['modesExporter', 'modes-excel', exact('ÉVOLUTION PAR MODE DE PAIEMENT' + S), /\/analyse\/modes\/excel\?/, /excel|spreadsheetml/]]],
        ['Suivi panier moyen', 'Panier', 'typePeriodePanier', [['panierImprimer', 'panier-pdf', exact('SUIVI DU PANIER MOYEN' + S), /\/panier\/pdf\?/, /pdf/],
          ['panierExporter', 'panier-excel', exact('SUIVI DU PANIER MOYEN' + S), /\/panier\/excel\?/, /excel|spreadsheetml/]]]
      ];
      for (const [titreOnglet, suffixe, combo, boutons] of onglets) {
        const idEcran = await idDe(xtype, null);
        await p.locator('#' + idEcran + ' .x-tab:visible').filter({ hasText: titreOnglet }).first().click();
        await sansMasque();
        /* periode « 3 derniers mois » (par la liste deroulante), puis rechercher */
        const idc = await idDe(xtype, '#' + combo);
        await p.locator('#' + idc + '-trigger-picker, #' + idc + ' .x-form-trigger').first().click();
        await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: '3 derniers mois' }).first().click();
        await sansMasque();
        await cliquer(xtype, '#rechercher' + suffixe);
        await sansMasque();
        await p.waitForTimeout(600);
        for (const [bouton, nom, titre, adresse, format] of boutons) {
          const d = await telecharger(xtype, bouton, mode + '-' + nom);
          ok(`${libelle} / ${titreOnglet} / ${bouton} : l'édition de CE bouton (${adresse.source.replace(/\\/g, '')}), au bon format, demandée avec sansCoches=${attendu}`,
            d.s === 200 && adresse.test(d.url) && format.test(d.t) && new RegExp('[?&]sansCoches=' + attendu + '(&|$)').test(d.url), d.url.replace(/^.*\/prestige\//, '') + ' ' + d.s + ' ' + d.t);
          const ligne = d.texte.split('\n').map(norm).find((l) => titre.test(l)) || '';
          ok(`${libelle} / ${titreOnglet} / ${bouton} : titre exact ${mode === 'tout' ? 'avec' : 'sans'} « (TOUT COMPRIS) »`, ligne !== '' && (mode === 'tout' || !TC.test(d.texte)),
            ligne || ('attendu ' + titre.source + ' ; lu : ' + premieres(d.texte)));
        }
      }
      /* onglet cache « Balance (ancienne) » : seulement s'il est affiche sur ce poste */
      const idEcran = await idDe(xtype, null);
      const ancienne = await p.locator('#' + idEcran + ' .x-tab:visible').filter({ hasText: 'ancienne' }).count();
      if (ancienne) {
        await p.locator('#' + idEcran + ' .x-tab:visible').filter({ hasText: 'ancienne' }).first().click();
        /* l'onglet ne charge rien a l'ouverture : courte pause (pas d'attente de masque) */
        await p.waitForTimeout(1500);
        const d = await telecharger(xtype, 'imprimerAncienne', mode + '-ancienne');
        /* (D4) le mode exact BALANCE, pas BALANCE_CARNET */
        let parametres = null; try { parametres = new URL(d.url).searchParams; } catch (e) { parametres = null; }
        ok(`${libelle} / Balance (ancienne) : BalancePdfServlet, mode exactement BALANCE, sansCoches=${attendu}`, /\/BalancePdfServlet\?/.test(d.url) && !!parametres
          && parametres.get('mode') === 'BALANCE' && parametres.get('sansCoches') === attendu, d.url.replace(/^.*\/prestige\//, ''));
        if (d.s === 200 && d.texte.trim()) {
          const titre = new RegExp('^BALANCE VENTE/CAISSE DU ' + DATE + ' AU ' + DATE + echap(mode === 'tout' ? ' (TOUT COMPRIS)' : '') + '$');
          const ligne = d.texte.split('\n').map(norm).find((l) => titre.test(l)) || '';
          ok(`${libelle} / Balance (ancienne) : titre exact ${mode === 'tout' ? 'avec' : 'sans'} « (TOUT COMPRIS) »`, ligne !== '', ligne || premieres(d.texte));
        } else {
          nonVerifies.push(`${libelle} / Balance (ancienne) : titre du PDF`);
          console.log(`NON VÉRIFIÉ  ${libelle} / Balance (ancienne) : PDF du servlet non lu (${d.s}) sur ce domaine`);
        }
        /* retour sur l'onglet « Balance » */
        await p.locator('#' + idEcran + ' .x-tab:visible').filter({ hasText: /^Balance$/ }).first().click();
        await p.waitForTimeout(500);
      } else {
        console.log(`NOTE  ${libelle} : onglet « Balance (ancienne) » caché sur ce poste (paramètre P_BALANCE_ANCIENNE_PRESENTATION), non contrôlé ici`);
      }
    }

    /* tableau de bord : fenetre « Évolution du CA » */
    for (const [mode, xtype, libelle] of [['tout', 'tableauPhamaToutCompris', 'Tableau bord pharmacien tout compris'], ['sans', 'tableauPhama', 'Tableau bord pharmacien']]) {
      await ouvrir(xtype, libelle);
      const rep = p.waitForResponse((r) => /tableau-board\/evolution-ca/.test(r.url()), { timeout: 600000 }).catch(() => null);
      await cliquer(xtype, '#btnEvolutionCa');
      await p.waitForFunction(() => Ext.ComponentQuery.query('evolutionca').some((w) => w.isVisible(true)), null, { timeout: 60000 });
      const r = await rep;
      /* fenetre modale : son masque reste tant qu'elle est ouverte ; la reponse suffit */
      await p.waitForTimeout(800);
      const titre = await p.evaluate(() => { const w = Ext.ComponentQuery.query('evolutionca').filter((x) => x.isVisible(true))[0]; return w ? w.title : ''; });
      const attendu = mode === 'sans' ? 'true' : 'false';
      ok(`${libelle} / Évolution du CA : demandée avec sansCoches=${attendu}`, !!r && new RegExp('[?&]sansCoches=' + attendu + '(&|$)').test(r.url()), r ? r.url().replace(/^.*\?/, '') : 'aucune demande');
      ok(`${libelle} / Évolution du CA : titre de la fenêtre ${mode === 'tout' ? 'avec' : 'sans'} « tout compris »`, titre === (mode === 'tout' ? 'Évolution du CA tout compris' : 'Évolution du CA'), titre);
      await p.evaluate(() => Ext.ComponentQuery.query('evolutionca').forEach((w) => w.close()));
      await p.waitForTimeout(300);
    }

    ok('Bilan : aucune requête d\'écriture vers l\'API', ecritures.length === 0, ecritures.slice(0, 5).join(' | '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || e.message);
    await ENV_E2E.capture(p, 'exception-editions-annexes').catch(() => null);
  } finally {
    await b.close();
  }
  const ko = res.filter((x) => !x.c).length;
  console.log(`${res.length - ko}/${res.length} ${ko ? 'ECHEC' : (nonVerifies.length ? 'INCOMPLET (' + nonVerifies.length + ' non vérifiés)' : 'OK')}`);
  process.exit(ko ? 1 : (nonVerifies.length ? 3 : 0));
})();
