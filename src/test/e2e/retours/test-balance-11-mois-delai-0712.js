/* SUPPORT D'APPAUL DU 07/12, POINT 3 : le PDF de la balance (« Balance Vente/Caisse2 », « imprimer ») sur 11 mois
 * aurait mis 43 s chez l'officine (suspecte).
 *
 * MESURE DE TEMPS : a lancer seul sur le poste (verrou global D:/projet/p3/verrou-tests-ecran, aucun autre test).
 *
 * Parcours a la souris et au clavier (1366 x 768), periode de 11 mois finissant hier (MOIS pour en changer) :
 *  - « rechercher » : delai d'affichage de l'ecran ;
 *  - « imprimer » juste apres : PDF des donnees de l'ecran (en-tete X-Donnees-Ecran = 1) ;
 *  - debut change d'un jour sans relancer la recherche, « imprimer » : PDF recalcule (en-tete 0), le cas d'une
 *    impression sans recherche prealable ;
 *  - une autre session, menu ouvert, dates tapees, « imprimer » sans rechercher : recalcule, a froid pour la session.
 * Plafonds : ecran PLAFOND_ECRAN_MS (defaut 15 000 ms), chaque PDF PLAFOND_PDF_MS (defaut 15 000 ms, regle du 15/11 sur
 * les impressions).
 * Lecture seule : aucune donnee posee.
 * Lancement seul : node src/test/e2e/retours/test-balance-11-mois-delai-0712.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, cliquer, saisir } = require('../outils/vues');

const MOIS = Number(process.env.MOIS || 11);
const PLAFOND_ECRAN_MS = Number(process.env.PLAFOND_ECRAN_MS || 15000), PLAFOND_PDF_MS = Number(process.env.PLAFOND_PDF_MS || 15000);
const TAILLE_MIN_PDF = Number(process.env.TAILLE_MIN_PDF || 3000);
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const sansMasque = (p) => p.waitForFunction(() => !Array.from(document.querySelectorAll('.x-mask')).some((m) => m.offsetParent !== null), null, { timeout: 120000 });
const jj = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();

async function ouvrir(ctx) {
  const p = await ctx.newPage();
  await connexion(p, ENV_E2E.LOGIN, 'e2etest');
  await ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2');
  await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs #balanceGrid').length > 0, null, { timeout: 20000 });
  await p.waitForFunction(() => !Ext.ComponentQuery.query('balancesalecahs #balanceGrid')[0].getStore().isLoading(), null, { timeout: 120000 });
  await sansMasque(p);
  return p;
}
async function imprimer(ctx, p) {
  const t0 = Date.now();
  const reponse = ctx.waitForEvent('response', { predicate: (r) => r.url().includes('/balancesalecash/pdf'), timeout: 300000 });
  /* l'ecoute est posee avant le clic, sur l'ecran et sur l'onglet qui s'ouvre (Chromium rattache le telechargement a
     l'un ou a l'autre) : il part avec la reponse, avant tout await */
  const telechargement = new Promise((ok) => {
    p.once('download', ok);
    const onglet = (pg) => { ctx.off('page', onglet); pg.once('download', ok); };
    ctx.on('page', onglet);
  });
  await cliquer(p, 'balancesalecahs #imprimer');
  const r = await reponse;
  /* le serveur repond une fois le PDF ecrit (fichier en flux, longueur connue) : le delai est pris a la reponse.
     Chromium sans affichage fait du PDF un telechargement et annule la requete (ERR_ABORTED) : r.finished() ne se
     resout alors jamais, le test du 08/12 est reste fige plus de 3 h sur cette ligne. Le telechargement ouvert dans
     l'onglet, nomme en .pdf et sans echec, confirme que le fichier arrive. Chaque attente est bornee. */
  const ms = Date.now() - t0;
  const borne = (promesse, valeur) => Promise.race([promesse, new Promise((ok) => setTimeout(() => ok(valeur), 30000))]);
  const d = await borne(telechargement, null);
  const echec = d ? await borne(d.failure().catch((e) => String(e)), 'délai') : 'aucun téléchargement';
  const nom = d ? d.suggestedFilename() : '';
  const taille = Number(r.headers()['content-length'] || 0);
  /* retour de Codex : un PDF vide passait. La balance editee fait environ 6,6 Ko (en-tete, indicateurs, lignes) ; sous
     TAILLE_MIN_PDF octets ce n'est pas une balance */
  return { statut: r.status(), entete: r.headers()['x-donnees-ecran'], type: r.headers()['content-type'] || '', taille, ms,
    recu: r.status() === 200 && taille >= TAILLE_MIN_PDF && /\.pdf$/i.test(nom) && echec === null, nom, echec };
}

/* garde-fou : le 08/12 un passage est reste fige plus de 3 h (PDF jamais recu, fermeture du navigateur bloquee) en
   gardant le verrou global ; au-dela de DUREE_MAX_MS le test s'arrete en echec */
const DUREE_MAX_MS = Number(process.env.DUREE_MAX_MS || 20 * 60000);
setTimeout(() => {
  ok('Test terminé en moins de ' + Math.round(DUREE_MAX_MS / 60000) + ' min (sinon : figé)', false);
  console.log('\n' + res.filter(Boolean).length + '/' + res.length + ' ECHEC (arrêt forcé)');
  process.exit(2);
}, DUREE_MAX_MS).unref();

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const hier = new Date(Date.now() - 86400000);
    const debut = new Date(hier.getFullYear(), hier.getMonth() - MOIS + 1, 1);
    const periode = jj(debut) + ' → ' + jj(hier);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ouvrir(ctx);
    p.on('pageerror', (e) => err.push(String(e.message)));
    await saisir(p, 'balancesalecahs #dtStart', jj(debut));
    await saisir(p, 'balancesalecahs #dtEnd', jj(hier));
    const t0 = Date.now();
    const chargement = p.waitForResponse((r) => /\/balancesalecash\?/.test(r.url()), { timeout: 300000 });
    await cliquer(p, 'balancesalecahs #rechercher');
    await chargement;
    await p.waitForFunction(() => !Ext.ComponentQuery.query('balancesalecahs #balanceGrid')[0].getStore().isLoading(), null, { timeout: 300000 });
    const ecranMs = Date.now() - t0;
    const lignes = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #balanceGrid')[0].getStore().getCount());
    ok('Écran, ' + MOIS + ' mois (' + periode + ') : affiché en ' + ecranMs + ' ms (plafond ' + PLAFOND_ECRAN_MS + ')', ecranMs <= PLAFOND_ECRAN_MS && lignes > 0, lignes + ' lignes');

    const a = await imprimer(ctx, p);
    ok('PDF après « rechercher » (données de l\'écran) : ' + a.ms + ' ms (plafond ' + PLAFOND_PDF_MS + ')', a.entete === '1' && a.recu && a.type.includes('pdf') && a.ms <= PLAFOND_PDF_MS,
      JSON.stringify(a));
    const lendemain = new Date(debut.getTime() + 86400000);
    await saisir(p, 'balancesalecahs #dtStart', jj(lendemain));
    const c = await imprimer(ctx, p);
    ok('PDF sans nouvelle recherche (recalculé) : ' + c.ms + ' ms (plafond ' + PLAFOND_PDF_MS + ')', c.entete === '0' && c.recu && c.type.includes('pdf') && c.ms <= PLAFOND_PDF_MS,
      JSON.stringify(c));

    const ctx2 = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p2 = await ouvrir(ctx2);
    await saisir(p2, 'balancesalecahs #dtStart', jj(debut));
    await saisir(p2, 'balancesalecahs #dtEnd', jj(hier));
    const d = await imprimer(ctx2, p2);
    ok('Autre session, « imprimer » sans rechercher : ' + d.ms + ' ms (plafond ' + PLAFOND_PDF_MS + ')', d.entete === '0' && d.recu && d.type.includes('pdf') && d.ms <= PLAFOND_PDF_MS,
      JSON.stringify(d));
    console.log('Durées : écran ' + ecranMs + ' ms ; PDF repris ' + a.ms + ' ms ; recalculé ' + c.ms + ' ms ; autre session ' + d.ms + ' ms');
    ok('Aucune erreur de page', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    const ko = res.filter((x) => !x).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
