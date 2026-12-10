/* VALIDATEUR DE PRODUCTION : LENTEUR AU REVEIL D'UN POSTE (demande du 10/12).
 *
 * Constat des officines : un poste reste 2, 3 ou 10 minutes sans activite ; la recherche de produit (ou le geste) qui
 * suit est lente, comme si l'application sortait de veille ; ensuite tout redevient normal. La cause n'est pas
 * forcement le serveur : on mesure donc ou passe le temps.
 *
 * Deroule, par le vrai chemin de l'ecran (ecran 1366 x 768), un seul poste :
 *   - connexion, Fiche article ouverte par le menu ;
 *   - la meme recherche tapee deux fois a chaud (« #rechecher », Entree) : la seconde est la reference ;
 *   - pour chaque pause de PAUSES (minutes, defaut 2,3,10) : aucune activite sur le poste, page laissee ouverte, puis
 *     la meme recherche, chronometree du clavier jusqu'au repos de la page (aucune requete en vol depuis 400 ms, aucun
 *     masque de chargement) ; puis une seconde recherche, pour voir si la lenteur ne touche que la premiere.
 * Pour la requete la plus longue de chaque recherche, le temps est reparti : etablissement de la connexion (DNS, TCP :
 * le poste rouvre-t-il sa connexion ?), attente du serveur (envoi -> premier octet), reception ; le reste du geste est
 * le temps du navigateur du poste (scripts, dessin de la grille).
 *
 * Attendu, pour chaque pause :
 *   - la session est toujours valide (pas de retour a la connexion, aucune reponse 401/403/5xx) ;
 *   - premiere recherche apres la pause : au plus 3 s, et au plus 1 s de plus que la reference a chaud.
 * Le detail dit qui porte l'ecart : connexion (poste ou reseau), serveur (pool de connexions a la base rouvert apres
 * idle-timeout, caches), ou navigateur.
 *
 * MESURE DE TEMPS : verrou global (le nom du fichier contient « lenteur ») ; dure la somme des pauses (15 min par
 * defaut) plus 2 min. LECTURE SEULE apres la connexion : aucune ecriture partie de la page.
 *
 * Variables : BASE, DB_TEST + E2E_BASE_LIBRE, PAUSES (minutes, separees par des virgules), MOT (defaut PARA).
 *   node src/test/e2e/validateur/test-lenteur-reveil.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');

const PAUSES = (process.env.PAUSES || '2,3,10').split(',').map(Number).filter((x) => x > 0);
const MOT = process.env.MOT || 'PARA';
const PLAFOND = { absolu: 3000, ecart: 1000 };

const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); };

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  /* suivi des requetes : en vol, repartition du temps, erreurs */
  let enVol = 0, derniere = Date.now();
  const faites = [];
  const erreurs = [];
  /* mesures de delai envoyees par le poste lui-meme (mesures-rum.js, POST support/rum, sans donnee metier) : laissees
     passer comme sur un vrai poste, hors chronometrage (essai du 10/12 : leur refus etait compte comme une erreur) */
  const estRum = (u) => /\/support\/rum/.test(u);
  const suivi = (r) => ['xhr', 'fetch', 'document', 'script'].includes(r.resourceType()) && !estRum(r.url());
  const departs = new Map();
  p.on('request', (r) => { if (suivi(r)) { enVol++; derniere = Date.now(); departs.set(r, Date.now()); } });
  const finReq = (r, echec) => {
    if (!suivi(r)) { return; }
    enVol = Math.max(0, enVol - 1); derniere = Date.now();
    const d = departs.get(r); departs.delete(r);
    let t = {}; try { t = r.timing(); } catch (e) { /* sans mesure */ }
    const ms = (a, z) => (t[a] >= 0 && t[z] >= 0 ? Math.round(t[z] - t[a]) : 0);
    faites.push({ url: r.method() + ' ' + r.url().replace(/^.*\/prestige/, '').split('?')[0].slice(0, 80), debut: d, ms: Date.now() - d, echec,
      connexion: ms('domainLookupStart', 'domainLookupEnd') + ms('connectStart', 'connectEnd'), serveur: ms('requestStart', 'responseStart'), reception: ms('responseStart', 'responseEnd') });
  };
  p.on('requestfinished', (r) => finReq(r, false));
  p.on('requestfailed', (r) => { finReq(r, true); erreurs.push('requete echouee ' + r.url().replace(/^.*\/prestige/, '').split('?')[0]); });
  p.on('response', (r) => { if (r.status() >= 500 || r.status() === 401 || r.status() === 403) { erreurs.push('HTTP ' + r.status() + ' ' + r.url().replace(/^.*\/prestige/, '').split('?')[0]); } });
  p.on('pageerror', (e) => erreurs.push('erreur JavaScript ' + String(e.message).slice(0, 120)));

  async function repos() {
    const t0 = Date.now();
    while (Date.now() - t0 < 120000) {
      const masque = await p.evaluate(() => Ext.ComponentQuery.query('loadmask').some((m) => m.isVisible())).catch(() => false);
      if (enVol === 0 && !masque && Date.now() - derniere >= 400) { return derniere; }
      await p.waitForTimeout(50);
    }
    throw new Error('page jamais au repos en 120 s');
  }
  async function rechercher(libelle) {
    const t0 = Date.now();
    await vues.saisir(p, 'famillemanager #rechecher', MOT);
    const tClavier = Date.now();
    await p.keyboard.press('Enter');
    await p.waitForTimeout(100);
    const fin = await repos();
    const req = faites.filter((x) => x.debut >= tClavier);
    const pire = req.sort((a, c) => c.ms - a.ms)[0] || { ms: 0, connexion: 0, serveur: 0, reception: 0, url: '-' };
    const total = Math.max(0, fin - tClavier);
    const r = { libelle, total, saisie: tClavier - t0, requetes: req.length, pire, navigateur: Math.max(0, total - pire.ms) };
    console.log('   ' + libelle.padEnd(34) + ' ' + String(total).padStart(6) + ' ms  (requete ' + pire.url + ' ' + pire.ms + ' ms : connexion ' + pire.connexion
      + ', serveur ' + pire.serveur + ', reception ' + pire.reception + ' ; navigateur ' + r.navigateur + ' ms ; ' + req.length + ' requete(s))');
    return r;
  }
  const dansConnexion = () => /\/security\//.test(p.url());

  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    /* Fiche article par le menu : libelles lus dans l'arbre de l'utilisateur */
    const lib = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()
      .cascadeBy((n) => { if (!r && n.get('id') === 'famillemanager' && n.parentNode) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; });
    if (!lib) { throw new Error('Fiche article absente du menu'); }
    await vues.ouvrirMenu(p, lib[0], lib[1]);
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager #rechecher').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await repos();
    /* LECTURE SEULE : toute ecriture partie de la page est refusee sans atteindre le serveur */
    let ecritures = 0;
    await p.route('**/*', (route) => { const m = route.request().method();
      if (m !== 'GET' && !estRum(route.request().url()) && !/\/(search|list|liste|find|rechercher)/i.test(route.request().url())) { ecritures++; return route.abort(); } return route.continue(); });
    await rechercher('a chaud, 1re (chauffe)');
    const chaud = await rechercher('a chaud, reference');
    ok('A chaud : la recherche est bien partie au serveur (produit-search/fiche)', /produit-search\/fiche/.test(chaud.pire.url), chaud.pire.url);
    for (const min of PAUSES) {
      console.log('   ... ' + min + ' min sans activite');
      erreurs.length = 0;
      await p.waitForTimeout(min * 60000);
      const apres = await rechercher('apres ' + min + ' min, 1re recherche');
      const suite = await rechercher('apres ' + min + ' min, 2e recherche');
      /* retour Codex du 10/12 : une recherche qui ne part pas mesurerait 0 ms et passerait au vert */
      ok('Apres ' + min + ' min sans activite : la recherche est bien partie au serveur (produit-search/fiche)',
        [apres, suite].every((x) => /produit-search\/fiche/.test(x.pire.url)), apres.pire.url + ' ; ' + suite.pire.url);
      ok('Apres ' + min + ' min sans activite : session toujours valide, aucune erreur', !dansConnexion() && erreurs.length === 0,
        dansConnexion() ? 'retour a la page de connexion' : erreurs.slice(0, 4).join(' | ') || 'aucune');
      const ecart = apres.total - chaud.total;
      const qui = apres.pire.connexion > 300 ? 'connexion rouverte (' + apres.pire.connexion + ' ms : poste ou reseau)'
        : apres.pire.serveur - chaud.pire.serveur > 500 ? 'serveur (' + apres.pire.serveur + ' ms contre ' + chaud.pire.serveur + ' a chaud)'
          : apres.navigateur - chaud.navigateur > 500 ? 'navigateur du poste (' + apres.navigateur + ' ms contre ' + chaud.navigateur + ' a chaud)' : 'aucun ecart notable';
      ok('Apres ' + min + ' min sans activite : 1re recherche au plus ' + PLAFOND.absolu / 1000 + ' s et au plus ' + PLAFOND.ecart / 1000 + ' s de plus qu\'a chaud',
        apres.total <= PLAFOND.absolu && ecart <= PLAFOND.ecart,
        apres.total + ' ms contre ' + chaud.total + ' ms a chaud (ecart ' + ecart + ' ms ; 2e recherche ' + suite.total + ' ms) ; ecart porte par : ' + qui);
    }
    ok('Aucune ecriture partie de la page pendant la mesure', ecritures === 0, ecritures + ' ecriture(s) refusee(s)');
  } catch (e) {
    ok('Le parcours s\'est deroule jusqu\'au bout', false, String(e.message).split('\n')[0]);
  } finally {
    await b.close().catch(() => {});
  }
  const ko = res.filter((x) => !x).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
