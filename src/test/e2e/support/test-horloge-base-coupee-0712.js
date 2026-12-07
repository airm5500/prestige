/* HORLOGE QUAND LA BASE EST COUPEE (journal du support de capitale, 07/12, defaut A).
 *
 * Constat : pendant les coupures du 07/12 (07:22 et 11:03), « horloge/etat » a repondu 500 sur CAISSE4. La fenetre
 * « Prestige est bloque » et le rappel d'heure lisent cette route : une erreur 500 les prive de toute reponse.
 * Parcours : connexion par l'ecran (session ouverte, comme une caisse en service), puis le pool de Payara perd la base
 * (port du pool mis a 1 et pool vide, comme un poste qui perd le chemin vers MariaDB), puis la page appelle
 * « horloge/etat » et « horloge/public » comme le fait l'ecran.
 * Attendu : reponse 200 lisible (pas de 500), l'etat de l'horloge reste rendu ; apres le retour de la base, la route
 * repond comme avant. Le pool est TOUJOURS remis (port 3306, pool vide), meme en cas d'erreur.
 * Domaine d'essai seulement (DOMAINE_ADMIN : port d'administration de Payara, POOL : nom du pool).
 * Lancement : BASE=http://localhost:17090/prestige DOMAINE_ADMIN=17048 node src/test/e2e/support/test-horloge-base-coupee-0712.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');

const ADMIN = process.env.DOMAINE_ADMIN || '17048';
const POOL = process.env.POOL || 'laborex_pool';
const PORT_BASE = process.env.PORT_BASE || '3306';
if (ADMIN === '4848') { console.log('Refus : jamais sur domain1 (port 4848)'); process.exit(2); }
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 300) + ']' : '')); }
const asadmin = (...a) => execFileSync('asadmin', ['--port', ADMIN, ...a], { encoding: 'utf8', shell: true });
const portDuPool = (p) => asadmin('set', `resources.jdbc-connection-pool.${POOL}.property.portNumber=${p}`);
const vider = () => asadmin('flush-connection-pool', POOL);
let coupe = false;
function remettre() {
  if (!coupe) { return; }
  try { portDuPool(PORT_BASE); vider(); coupe = false; } catch (e) { console.log('REMISE DU POOL A FAIRE A LA MAIN : ' + e.message); }
}
process.on('exit', remettre);

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  try {
    const p = await (await b.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const appel = (route) => p.evaluate(async (r) => { const x = await fetch('../api/v1/horloge/' + r);
      const t = await x.text(); let j = null; try { j = JSON.parse(t); } catch (e) { j = null; } return { http: x.status, json: j, debut: t.slice(0, 160) }; }, route);

    const avant = await appel('etat');
    ok('Base joignable : horloge/etat répond 200 avec l\'état du blocage', avant.http === 200 && avant.json && avant.json.blocage, avant.http + ' ' + avant.debut);

    coupe = true;
    portDuPool('1');
    vider();
    const t0 = Date.now();
    const pendant = await appel('etat');
    ok('Base coupée : horloge/etat ne répond pas 500', pendant.http !== 500, `HTTP ${pendant.http} en ${Date.now() - t0} ms : ${pendant.debut}`);
    ok('Base coupée : horloge/etat rend un JSON lisible avec l\'état du blocage', pendant.http === 200 && pendant.json && pendant.json.blocage !== undefined, pendant.debut);
    const pub = await appel('public');
    ok('Base coupée : horloge/public (page de connexion) répond 200', pub.http === 200 && pub.json && pub.json.etat, `HTTP ${pub.http} : ${pub.debut}`);

    remettre();
    await p.waitForTimeout(1500);
    const apres = await appel('etat');
    ok('Base revenue : horloge/etat répond 200 comme avant', apres.http === 200 && apres.json && apres.json.blocage, apres.http + ' ' + apres.debut);
  } catch (e) {
    ok('Déroulement sans erreur', false, e.message);
  } finally {
    remettre();
    await b.close();
  }
  const n = res.filter(Boolean).length;
  console.log(`${n}/${res.length} OK`);
  process.exit(n === res.length ? 0 : 1);
})();
