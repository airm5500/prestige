/* MINUTEURS @Schedule APRES UNE COUPURE DE LA BASE (suite du defaut F des postes de capitale, 08/12).
 *
 * Constat du 08/12 (domain10, Payara 5.2022.5) : un battement @Schedule dont la transaction du conteneur est marquee en
 * echec est rejoue une fois, puis plus jamais declenche jusqu'au redemarrage. Le surveillant (SupportWatchdog) est
 * corrige ; les autres planificateurs ne l'etaient pas.
 *
 * Parcours reel, sur un domaine d'essai, base coupee comme un cable debranche (relais TCP entre le pool et MariaDB) :
 *  1. le pool passe par le relais (redemarrage, jamais a chaud) ; relais ouvert, la veille de l'horloge ecrit
 *     horloge_repere.maj_le chaque minute ;
 *  2. coupure 1 de 6 min : chaque battement (toutes les minutes et toutes les 5 min) tombe au moins une fois sans base ;
 *  3. retour de la base : attendu, la veille de l'horloge reprend (maj_le reecrit en moins de 4 min) ;
 *  4. coupure 2 de 6 min : un planificateur vivant echoue de nouveau et le dit au server.log ; celui qui s'etait
 *     plaint pendant la coupure 1 et se tait pendant la coupure 2 est mort ;
 *  5. retour de la base : maj_le reecrit de nouveau.
 * Retires a la fin : port du pool d'origine (relu, domaine redemarre dessus), relais ferme. Aucune ligne metier creee.
 * Lancement : BASE=http://localhost:17090/prestige DOMAINE_ADMIN=17048 DOMAINE=domain10 node src/test/e2e/support/test-minuteurs-apres-coupure-0912.js
 */
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const D = require('./coupure-domaine-0812');
const { execFileSync } = require('child_process');

const COUPURE_MS = +(process.env.COUPURE_MS || 6 * 60000);
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sNr', '-e', s], { encoding: 'utf8' }).trim();
/* la base n'est pas coupee pour le client mariadb (port d'origine) : seul le pool du domaine passe par le relais */
const majLe = () => { const v = q('SELECT UNIX_TIMESTAMP(maj_le) * 1000 FROM horloge_repere WHERE id = 1'); return v ? Math.round(+v) : 0; };

/* planificateurs observes par leurs plaintes au server.log pendant une coupure (nom du journal Java, message) */
const PLANIFICATEURS = [
  ['veille de l\'horloge (HorlogeVeille, toutes les minutes)', /\[(?:rest\.service\.impl\.HorlogeVeille|job\.MinuteurVeilleHorloge)\][\s\S]*veille de l'horloge/],
  ['veille des ventes en saisie (VenteSaisieService, toutes les minutes)', /\[(?:rest\.service\.impl\.VenteSaisieService|job\.MinuteurVeilleVentesSaisie)\][\s\S]*veille des ventes en saisie/],
  ['indicatif du pays (PaysOfficineBootstrap, toutes les 5 min)', /\[job\.PaysOfficineBootstrap\][\s\S]*indicatif du pays/],
  ['sauvegarde automatique (SauvegardeScheduler, toutes les 5 min)', /\[job\.SauvegardeScheduler\][\s\S]*Sauvegarde automatique/],
  ['vidage PharmaML (PharmaMlVidageScheduler, NOT_SUPPORTED, toutes les 5 min)', /\[job\.PharmaMlVidageScheduler\][\s\S]*PharmaML : recuperation automatique/],
  ['moniteur de la base (SupportDatabaseMonitor, toutes les 5 min)', /\[job\.SupportDatabaseMonitor\][\s\S]*SupportDatabaseMonitor\.verifier/],
  ['moniteur des ressources (SupportResourceMonitor, toutes les 5 min)', /\[job\.SupportResourceMonitor\]/],
  ['extranets (RafraichissementExtranetsScheduler, toutes les 10 min)', /\[job\.RafraichissementExtranetsScheduler\][\s\S]*lecture des r/],
];
const plaintes = (depuis, jusqua) => {
  const recs = D.journal(depuis, jusqua).filter((r) => r.niveau >= 900);
  return PLANIFICATEURS.map(([nom, re]) => [nom, recs.filter((r) => re.test(r.texte)).length]);
};
async function majApres(t, delaiMs) {
  for (let i = 0; i < delaiMs / 10000; i++) {
    await D.attendre(10000);
    const m = majLe();
    if (m >= t) { return m; }
  }
  return 0;
}

let PORT = '';
let RELAIS = null;
async function remettre() {
  if (!PORT) { return; }
  try {
    if (RELAIS) { RELAIS.ouvrir(); }
    if (!D.enMarche()) { await D.demarrerDomaine(); }
    if (D.lirePool()['property.portNumber'] !== PORT) {
      D.poser({ 'property.portNumber': PORT });
      D.asadmin('restart-domain', D.DOMAINE); /* reglage du pool change : redemarrage, jamais a chaud */
    }
  } catch (e) { console.log('REMISE DU POOL A FAIRE A LA MAIN : ' + e.message); }
  /* retour de Codex (point 8) : le relais reste ouvert tant que le pool n'est pas revenu sur son port d'origine */
  let remis = false;
  try { remis = D.lirePool()['property.portNumber'] === PORT; } catch (e) { /* domaine injoignable */ }
  if (RELAIS && remis) { await RELAIS.arreter(); RELAIS = null; }
  if (RELAIS) { console.log('RELAIS LAISSE OUVERT (port ' + RELAIS.port + ') : pool non remis sur ' + PORT + ', a remettre a la main'); }
}

(async () => {
  PORT = D.lirePool()['property.portNumber'];
  ok('Précondition : port du pool lu, domaine en marche', /^[0-9]+$/.test(PORT || '') && D.enMarche(), PORT);
  try {
    /* 1. le pool passe par le relais, ouvert */
    RELAIS = D.relais(PORT, D.lirePool()['property.serverName']);
    await RELAIS.demarrer();
    RELAIS.ouvrir();
    D.poser({ 'property.portNumber': String(RELAIS.port) });
    await D.arreterDomaine();
    await D.demarrerDomaine();
    ok('Le domaine redémarre sur le relais ouvert', await D.repond(vues.BASE));
    const t0 = Date.now();
    ok('Précondition : la veille de l\'horloge écrit horloge_repere.maj_le chaque minute', !!(await majApres(t0, 150000)));
    /* 2. coupure 1 */
    const tCoupure1 = Date.now();
    RELAIS.couper();
    await D.attendre(COUPURE_MS);
    RELAIS.ouvrir();
    const tRetour1 = Date.now();
    /* 3. reprise */
    const m1 = await majApres(tRetour1, 240000);
    /* retour de Codex (point 7) : journal relu apres l'attente, un message ecrit juste apres la reouverture compte */
    await D.attendre(Math.max(0, tRetour1 + 30000 - Date.now()));
    const p1 = plaintes(tCoupure1, tRetour1 + 30000);
    console.log('INFO  plaintes pendant la coupure 1 : ' + p1.map(([n, c]) => n.split(' (')[0] + '=' + c).join(', '));
    ok('Retour de la base : la veille de l\'horloge reprend (maj_le réécrit en moins de 4 min)', !!m1, m1 ? Math.round((m1 - tRetour1) / 1000) + ' s' : 'maj_le ' + new Date(majLe()).toISOString());
    /* 4. coupure 2 : les planificateurs vivants se plaignent de nouveau */
    await D.attendre(30000);
    const tCoupure2 = Date.now();
    RELAIS.couper();
    await D.attendre(COUPURE_MS);
    RELAIS.ouvrir();
    const tRetour2 = Date.now();
    await D.attendre(30000);
    const p2 = plaintes(tCoupure2, tRetour2 + 30000);
    console.log('INFO  plaintes pendant la coupure 2 : ' + p2.map(([n, c]) => n.split(' (')[0] + '=' + c).join(', '));
    let observes = 0;
    p1.forEach(([nom, c1], i) => {
      if (!c1) { console.log('INFO  non observé (aucune plainte à la coupure 1) : ' + nom); return; }
      observes++;
      ok('Toujours vivant après la coupure 1 : ' + nom, p2[i][1] > 0, 'coupure 1 : ' + c1 + ', coupure 2 : ' + p2[i][1]);
    });
    ok('Au moins trois planificateurs observés', observes >= 3, observes);
    /* 5. reprise apres la coupure 2 */
    const m2 = await majApres(tRetour2, 240000);
    ok('Retour de la base (2e) : la veille de l\'horloge reprend', !!m2, m2 ? Math.round((m2 - tRetour2) / 1000) + ' s' : '');
  } catch (e) {
    ok('Déroulement sans erreur', false, e.message);
  } finally {
    await remettre();
    ok('Domaine en marche, port du pool d\'origine (relu)', D.enMarche() && D.lirePool()['property.portNumber'] === PORT && await D.repond(vues.BASE), PORT);
    const n = res.filter(Boolean).length;
    console.log(`${n}/${res.length} ${n === res.length ? 'OK' : '— constat(s) reproduit(s) ou précondition(s) en échec'}`);
    process.exit(n === res.length ? 0 : 1);
  }
})();
