/* RATTRAPAGE DES JOBS DE NUIT APRES UN DEMARRAGE SANS BASE (suite du defaut F des postes de capitale, 09/12, point 11
 * de Codex).
 *
 * SupportNightlyCatchUp ne passe qu'une fois, 5 min apres le demarrage. Base absente a ce moment-la, il concluait
 * « rien a faire » et ne revenait plus : la purge du Centre de Support attendait la nuit suivante ou un redemarrage.
 *
 * Parcours reel, sur un domaine d'essai :
 *  1. la purge du support est en retard (dernier passage recule de 3 jours) ;
 *  2. le domaine demarre sans base (pool par un relais TCP ferme) ; le rattrapage passe pendant la coupure ;
 *  3. la base revient : attendu, la purge est rattrapee en moins de 9 min (server.log du domaine et t_support_job_run) ;
 *  4. BILAN : un seul rattrapage de la purge, et plus de reprogrammation une fois fait.
 * Retires a la fin : port du pool d'origine (relu, domaine redemarre dessus), relais ferme ; dernier passage de la purge
 * remis a sa valeur si elle n'a pas ete rattrapee (sinon il vaut l'heure du rattrapage, qui a bien eu lieu).
 * Lancement : BASE=http://localhost:17090/prestige DOMAINE_ADMIN=17048 DOMAINE=domain10 node src/test/e2e/support/test-rattrapage-apres-coupure-0912.js
 */
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const D = require('./coupure-domaine-0812');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sNr', '-e', s], { encoding: 'utf8' }).trim();
const passagePurge = () => { const v = q("SELECT IFNULL(UNIX_TIMESTAMP(last_run_at) * 1000, 0) FROM t_support_job_run WHERE code = 'PURGE_SUPPORT'"); return v ? Math.round(+v) : 0; };
const lignes = (depuis, re) => D.journal(depuis, Date.now() + 60000).filter((r) => /\[job\.SupportNightlyCatchUp\]/.test(r.texte) && re.test(r.texte));
const LECTURE_SANS_BASE = /aBesoinDeRattrapage PURGE_SUPPORT/;
const PURGE_RATTRAPEE = /Rattrapage au demarrage : purge du Centre de Support/;
const REPRIS = /base injoignable, repris dans/;

let PORT = '';
let RELAIS = null;
let ORIGINE = null;
let TOUCHE = false;
async function remettre() {
  /* retour de Codex (3e relecture, point 5) : rien n'a ete touche, rien n'est remis (pas de demarrage force) */
  if (!PORT || !TOUCHE) { return; }
  try {
    if (RELAIS) { RELAIS.ouvrir(); }
    if (!D.enMarche()) { await D.demarrerDomaine(); }
    if (D.lirePool()['property.portNumber'] !== PORT) {
      D.poser({ 'property.portNumber': PORT });
      D.asadmin('restart-domain', D.DOMAINE); /* reglage du pool change : redemarrage, jamais a chaud */
    }
  } catch (e) { console.log('REMISE DU POOL A FAIRE A LA MAIN : ' + e.message); }
  let remis = false;
  try { remis = D.lirePool()['property.portNumber'] === PORT; } catch (e) { /* domaine injoignable */ }
  if (RELAIS && remis) { await RELAIS.arreter(); RELAIS = null; }
  if (RELAIS) { console.log('RELAIS LAISSE OUVERT (port ' + RELAIS.port + ') : pool non remis sur ' + PORT + ', a remettre a la main'); }
}

(async () => {
  PORT = D.lirePool()['property.portNumber'];
  ORIGINE = q("SELECT IFNULL(last_run_at, '') FROM t_support_job_run WHERE code = 'PURGE_SUPPORT'");
  ok('Précondition : port du pool lu, domaine en marche, dernier passage de la purge lu', /^[0-9]+$/.test(PORT || '') && D.enMarche() && !!ORIGINE, PORT + ' / ' + ORIGINE);
  let rattrapee = false;
  let injecte = null; /* valeur exacte posee par le test : seule celle-la est remise a l'origine */
  try {
    /* retour de Codex (2e lot, point 10) : precondition en echec, rien n'est touche */
    if (!res.every(Boolean)) { throw new Error('précondition en échec : pool et témoin non touchés'); }
    /* 1. relais ferme ; le domaine redemarrera sans base */
    TOUCHE = true;
    RELAIS = D.relais(PORT, D.lirePool()['property.serverName']);
    await RELAIS.demarrer();
    D.poser({ 'property.portNumber': String(RELAIS.port) });
    await D.arreterDomaine();
    q("UPDATE t_support_job_run SET last_run_at = NOW() - INTERVAL 3 DAY WHERE code = 'PURGE_SUPPORT'");
    injecte = q("SELECT last_run_at FROM t_support_job_run WHERE code = 'PURGE_SUPPORT'");
    /* 2. demarrage sans base */
    const tDemarrage = Date.now();
    await D.demarrerDomaine();
    ok('Le domaine démarre sans base', await D.repond(vues.BASE));
    let lu = [];
    for (let i = 0; i < 90 && !lu.length; i++) { await D.attendre(10000); lu = lignes(tDemarrage, LECTURE_SANS_BASE); }
    ok('Le rattrapage passe pendant la coupure (lecture des derniers passages en échec)', lu.length > 0, Math.round((Date.now() - tDemarrage) / 1000) + ' s après le démarrage');
    ok('Sans base : la purge n\'est pas rattrapée', lignes(tDemarrage, PURGE_RATTRAPEE).length === 0);
    /* 3. retour de la base ; d'autres domaines du poste (domain7, domain9) partagent la base et font aussi leur
     * rattrapage : la purge est remise en retard juste avant, et une ecriture venue d'ailleurs est signalee */
    const courant = q("SELECT last_run_at FROM t_support_job_run WHERE code = 'PURGE_SUPPORT'");
    if (courant !== injecte) { console.log('INFO  témoin changé entre-temps (' + courant + ') par un autre domaine sur la même base : remis en retard'); }
    q("UPDATE t_support_job_run SET last_run_at = NOW() - INTERVAL 3 DAY WHERE code = 'PURGE_SUPPORT'");
    injecte = q("SELECT last_run_at FROM t_support_job_run WHERE code = 'PURGE_SUPPORT'");
    RELAIS.ouvrir();
    const tRetour = Date.now();
    let fait = [];
    for (let i = 0; i < 54 && !fait.length; i++) { await D.attendre(10000); fait = lignes(tRetour, PURGE_RATTRAPEE); }
    rattrapee = fait.length > 0;
    ok('Retour de la base : la purge du support est rattrapée en moins de 9 min', rattrapee, rattrapee ? Math.round((fait[0].t - tRetour) / 1000) + ' s' : 'aucun rattrapage au server.log');
    /* le journal annonce la purge avant de la faire : le temoin est attendu jusqu'a 2 min apres l'annonce */
    let p = passagePurge();
    for (let i = 0; i < 12 && rattrapee && p < fait[0].t - 1000; i++) { await D.attendre(10000); p = passagePurge(); }
    /* retour de Codex (2e lot, point 9) : la ligne du server.log precede le travail ; le temoin est ecrit apres elle */
    ok('RAPPROCHEMENT : t_support_job_run.PURGE_SUPPORT daté du rattrapage (server.log = base)', rattrapee && p >= Math.floor(fait[0].t / 1000) * 1000 && p - fait[0].t < 120000, new Date(p).toISOString());
    /* 4. bilan : un seul rattrapage, plus de reprogrammation ensuite */
    if (rattrapee) { await D.attendre(6 * 60000); }
    ok('BILAN : la purge est rattrapée une seule fois', lignes(tDemarrage, PURGE_RATTRAPEE).length === 1, lignes(tDemarrage, PURGE_RATTRAPEE).length);
    ok('BILAN : plus de reprogrammation après le rattrapage', rattrapee && lignes(fait[0].t, REPRIS).length === 0, rattrapee ? lignes(fait[0].t, REPRIS).length : '');
  } catch (e) {
    ok('Déroulement sans erreur', false, e.message);
  } finally {
    await remettre();
    /* remis seulement si le temoin vaut encore la date reculee par le test (un passage reel n'est pas ecrase) */
    if (injecte && ORIGINE) {
      const n = q(`UPDATE t_support_job_run SET last_run_at = '${ORIGINE}' WHERE code = 'PURGE_SUPPORT' AND last_run_at = '${injecte}'; SELECT ROW_COUNT()`);
      console.log('INFO  dernier passage de la purge ' + (n === '1' ? 'remis à ' + ORIGINE : 'non remis (écrit entre-temps par un passage réel)'));
    }
    ok('Domaine en marche, port du pool d\'origine (relu)', D.enMarche() && D.lirePool()['property.portNumber'] === PORT && await D.repond(vues.BASE), PORT);
    const n = res.filter(Boolean).length;
    console.log(`${n}/${res.length} ${n === res.length ? 'OK' : '— constat(s) reproduit(s) ou précondition(s) en échec'}`);
    process.exit(n === res.length ? 0 : 1);
  }
})();
