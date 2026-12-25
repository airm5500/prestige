/* JOURNAL DU SERVEUR PENDANT UNE PANNE DE LA BASE (journaux des postes de capitale, 08/12, defaut G).
 *
 * CAISSE6 a perdu la base du 06/12 13:57 au 07/12 11:13 : son server.log grossissait d'environ 6 Mo par heure. Les
 * premieres minutes de l'incident etaient noyees sous :
 *  - une photographie de tous les fils (80 Ko) toutes les 5 min, pour un seul et meme incident ;
 *  - des lignes GRAVE du support avec la pile entiere (« getParameterValue », « record »), a chaque essai.
 *
 * Parcours reel, sur un domaine d'essai : pool regle comme a capitale, utilisateur connecte, base coupee 11 minutes
 * (port du pool) pendant que l'ecran interroge le serveur toutes les 30 s (liste des gardes, horloge), puis base rendue.
 * Le test lit le server.log du domaine sur la periode.
 * Attendu :
 *  - le blocage est signale (precondition) ;
 *  - UNE photographie des fils par incident (fini quand plus rien n'est bloque) ; les blocages suivants du meme incident : une ligne chacun ;
 *  - aucune pile du support ; « base injoignable » : au plus une ligne par endroit et par minute, et au moins une ;
 *  - BILAN : au retour de la base, l'ecran repond de nouveau.
 * Retires a la fin : reglages du pool d'origine (relus), lignes du journal du support creees par le test.
 * Lancement : BASE=http://localhost:17090/prestige DOMAINE_ADMIN=17048 DOMAINE=domain10 node src/test/e2e/support/test-journal-sans-base-0812.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const D = require('./coupure-domaine-0812');
const { execFileSync } = require('child_process');

const DUREE_COUPURE = Number(process.env.DUREE_COUPURE_MS || 11 * 60000);
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sNr', '-e', s], { encoding: 'utf8' }).trim();

let INITIAL = null;
let remis = false;
function remettre() { if (INITIAL && !remis) { remis = true; try { D.remettreDepuis(INITIAL); } catch (e) { console.log('REMISE DU POOL A FAIRE A LA MAIN : ' + e.message); } } }
process.on('exit', remettre);

(async () => {
  const DEBUT = q('SELECT NOW()');
  const EXISTANTS = q("SELECT IFNULL(GROUP_CONCAT(QUOTE(id)), '') FROM t_application_event WHERE last_seen_at >= CURDATE() - INTERVAL 1 DAY");
  INITIAL = D.lirePool();
  ok('Précondition : réglages du pool lus sur le domaine', /^[0-9]+$/.test(INITIAL['property.portNumber'] || ''), INITIAL['property.portNumber']);
  let b;
  try {
    D.poser(D.CAPITALE);
    D.asadmin('restart-domain', D.DOMAINE);
    ok('Domaine redémarré avec le pool de capitale', await D.repond(vues.BASE));
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const t0 = Date.now();
    D.poser({ 'property.portNumber': '1' });
    D.vider();
    /* l'ecran interroge le serveur toutes les 30 s, sans attendre les reponses (comme la page laissee ouverte) */
    let appels = 0;
    for (let t = 0; t < DUREE_COUPURE; t += 30000) {
      await p.evaluate(() => { fetch('../api/v1/gardes').catch(() => 0); fetch('../api/v1/horloge/public').catch(() => 0); });
      appels += 2;
      await D.attendre(30000);
    }
    D.poser({ 'property.portNumber': INITIAL['property.portNumber'] });
    D.vider();
    const t1 = Date.now();
    await D.attendre(120000); /* fin des requetes encore en attente, avis de fin de blocage */
    const retour = await p.evaluate(async () => { const t = Date.now(); const r = await fetch('../api/v1/gardes'); return { http: r.status, ms: Date.now() - t }; });
    ok('BILAN : base rendue, l\'écran répond de nouveau', retour.http === 200, JSON.stringify(retour));

    const recs = D.journal(t0, t1 + 60000);
    const photos = recs.filter((r) => /BLOCAGE DETECTE/.test(r.texte));
    const suites = recs.filter((r) => /BLOCAGE \(incident en cours/.test(r.texte));
    const support = recs.filter((r) => /SupportEventServiceImpl/.test(r.texte.slice(0, 400)));
    const piles = support.filter((r) => /\n\s*at [a-zA-Z_$][\w$.]*\(/.test(r.texte));
    const base = recs.filter((r) => /: base injoignable \(/.test(r.texte));
    const parMinute = {};
    for (const r of base) {
      const endroit = (/\[\[\s*(.+?) : base injoignable/.exec(r.texte) || [])[1] || '?';
      const k = endroit + '|' + Math.floor((r.t - t0) / 60000);
      parMinute[k] = (parMinute[k] || 0) + 1;
    }
    const maxParMinute = Math.max(0, ...Object.values(parMinute));
    const octets = recs.reduce((s, r) => s + r.texte.length, 0);
    const minutes = (t1 - t0) / 60000;
    console.log(`INFO  ${appels} appels de l'écran ; ${recs.length} enregistrements, ${Math.round(octets / 1024)} Ko en ${minutes.toFixed(1)} min `
      + `(${Math.round(octets / 1024 / minutes)} Ko/min) ; photographies ${photos.length}, suites ${suites.length}, lignes du support ${support.length} dont ${piles.length} avec pile, « base injoignable » ${base.length}`);
    ok('Précondition : le blocage est signalé pendant la coupure', photos.length + suites.length >= 1, photos.length + suites.length);
    ok('Une seule photographie des fils par incident (' + minutes.toFixed(0) + ' min de coupure)', photos.length >= 1 && D.photosDeTrop(recs).length === 0, photos.length + ' photographie(s), dont de trop : ' + D.photosDeTrop(recs).length);
    ok('Les blocages suivants du même incident restent signalés, une ligne chacun, sans photographie', suites.every((r) => r.texte.length < 1500), suites.length);
    ok('Aucune pile du support pendant la coupure', piles.length === 0, piles.length + ' piles sur ' + support.length + ' lignes du support');
    if (piles.length) { console.log('INFO  premiere pile : ' + piles[0].texte.split('\n').slice(0, 14).join(' | ').slice(0, 1500)); }
    ok('« base injoignable » : au moins une ligne, au plus une par endroit et par minute', base.length >= 1 && maxParMinute <= 1, base.length + ' lignes, max ' + maxParMinute + ' par minute');
  } catch (e) {
    ok('Déroulement sans erreur', false, e.message);
  } finally {
    if (b) { await b.close(); }
    remettre();
    D.asadmin('restart-domain', D.DOMAINE);
    ok('Domaine redémarré avec les réglages d\'origine', await D.repond(vues.BASE));
    const e = D.ecarts(INITIAL);
    ok('Réglages du pool d\'origine remis (relus sur le domaine)', e.length === 0, e.join(', '));
    const nouveaux = q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(id)), '') FROM t_application_event WHERE last_seen_at >= '${DEBUT}' AND (module = 'BLOCAGE' OR url_ou_ecran LIKE 'serveur:%')${EXISTANTS ? ` AND id NOT IN (${EXISTANTS})` : ''}`);
    if (nouveaux) {
      q(`DELETE FROM t_application_event_occurrence WHERE event_id IN (${nouveaux})`);
      q(`DELETE FROM t_application_event WHERE id IN (${nouveaux})`);
    }
    console.log('INFO  lignes du journal du support retirées : ' + (nouveaux ? nouveaux.split(',').length : 0));
    const n = res.filter(Boolean).length;
    console.log(`${n}/${res.length} ${n === res.length ? 'OK' : '— constat(s) reproduit(s) ou précondition(s) en échec'}`);
    process.exit(n === res.length ? 0 : 1);
  }
})();
