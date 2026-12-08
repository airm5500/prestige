/* SURVEILLANT DE CRASH APRES UN DEMARRAGE SANS BASE (journaux des postes de capitale, 08/12, defaut F).
 *
 * CAISSE6 a demarre le 07/12 a 07:07 sans base. Le surveillant (SupportWatchdog) lit un parametre en base avant de
 * fixer son temoin : l'echec l'a laisse muet toute la journee (aucun battement), le temoin du 06/12 n'a ete ni relu ni
 * efface a l'arret propre du soir, et le 08/12 CAISSE6 a annonce un « arret brutal ~2002 min » qui n'avait pas eu lieu.
 *
 * Parcours reel, sur un domaine d'essai :
 *  1. arret propre du domaine : le temoin est efface ;
 *  2. un temoin d'il y a 10 min est remis (le domaine s'est arrete brutalement a cette heure-la) ;
 *  3. le domaine demarre sans base (port du pool coupe), puis la base revient ;
 *  4. attendu : au retour de la base, le surveillant reprend (temoin reecrit en moins de 5 min) et signale l'arret
 *     brutal, compte jusqu'au demarrage (une dizaine de minutes) et non jusqu'au retour de la base ;
 *  5. redemarrage propre : aucun nouvel « arret brutal » (BILAN : un seul signalement pour un seul arret).
 * Retires a la fin : port du pool d'origine (relu), lignes « crash » du journal du support creees par le test.
 * Lancement : BASE=http://localhost:17090/prestige DOMAINE_ADMIN=17048 DOMAINE=domain10 node src/test/e2e/support/test-surveillant-sans-base-0812.js
 */
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const D = require('./coupure-domaine-0812');
const fs = require('fs');
const { execFileSync } = require('child_process');

const TEMOIN = process.env.TEMOIN || `D:/prestige/support/watchdog/heartbeat-${D.DOMAINE}.flag`;
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sNr', '-e', s], { encoding: 'utf8' }).trim();
const deuxChiffres = (n) => String(n).padStart(2, '0');
const horodatage = (d) => `${d.getFullYear()}-${deuxChiffres(d.getMonth() + 1)}-${deuxChiffres(d.getDate())} ${deuxChiffres(d.getHours())}:${deuxChiffres(d.getMinutes())}:${deuxChiffres(d.getSeconds())}`;
const lireTemoin = () => { try { return fs.readFileSync(TEMOIN, 'utf8'); } catch (e) { return null; } };
const heureTemoin = (t) => { const m = /horodatage=(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/.exec(t || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; };
const crashs = (depuis, jusqua) => D.journal(depuis, jusqua).filter((r) => /Crash serveur detecte/.test(r.texte));

let PORT = '';
async function remettre() {
  if (!PORT) { return; }
  try {
    if (!D.enMarche()) { D.asadminSansPort('start-domain', D.DOMAINE); }
    if (D.lirePool()['property.portNumber'] !== PORT) { D.poser({ 'property.portNumber': PORT }); D.vider(); }
  } catch (e) { console.log('REMISE DU POOL A FAIRE A LA MAIN : ' + e.message); }
}

(async () => {
  const DEBUT = q('SELECT NOW()');
  const EXISTANTS = q("SELECT IFNULL(GROUP_CONCAT(QUOTE(id)), '') FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:crash-%'");
  PORT = D.lirePool()['property.portNumber'];
  ok('Précondition : port du pool lu, domaine en marche, témoin présent', /^[0-9]+$/.test(PORT || '') && !!lireTemoin(), PORT + ' / ' + TEMOIN);
  try {
    /* 1. arret propre */
    D.poser({ 'property.portNumber': '1' }); /* pris en compte au prochain demarrage */
    D.asadminSansPort('stop-domain', D.DOMAINE);
    ok('Arrêt propre : le témoin est effacé', lireTemoin() === null);
    /* 2. arret brutal simule il y a 10 min */
    const arret = new Date(Date.now() - 10 * 60000);
    fs.writeFileSync(TEMOIN, `horodatage=${horodatage(arret)}\nmemoireUtiliseeMo=400\nmemoireMaxMo=2048\ndisqueLibreMo=14000\nrequetesEnCours=0\nversion=essai e2e 0812\n`);
    /* 3. demarrage sans base */
    const tDemarrage = Date.now();
    D.asadminSansPort('start-domain', D.DOMAINE);
    ok('Le domaine démarre sans base', await D.repond(vues.BASE));
    await D.attendre(30000);
    ok('Sans base : aucun « arret brutal » ne peut encore être écrit, le témoin n\'est pas relu', crashs(tDemarrage, Date.now()).length === 0
      && heureTemoin(lireTemoin()) && heureTemoin(lireTemoin()).getTime() === Math.floor(arret.getTime() / 1000) * 1000, (lireTemoin() || '').split('\n')[0]);
    D.poser({ 'property.portNumber': PORT });
    D.vider();
    const tRetour = Date.now();
    /* 4. reprise du surveillant au retour de la base */
    let reecrit = null;
    for (let i = 0; i < 33 && !reecrit; i++) {
      await D.attendre(10000);
      const h = heureTemoin(lireTemoin());
      if (h && h.getTime() >= tRetour - 60000) { reecrit = h; }
    }
    ok('Retour de la base : le surveillant reprend, le témoin est réécrit en moins de 5 min', !!reecrit, reecrit ? Math.round((Date.now() - tRetour) / 1000) + ' s' : 'témoin : ' + (lireTemoin() || '').split('\n')[0]);
    const c1 = crashs(tDemarrage, Date.now());
    const minutes = c1.length ? +((/indisponibilite ~(\d+) min/.exec(c1[0].texte) || [])[1]) : NaN;
    const attendu = (tDemarrage - arret.getTime()) / 60000;
    ok('L\'arrêt brutal est signalé une fois, au retour de la base', c1.length === 1, c1.length);
    ok('Indisponibilité comptée jusqu\'au démarrage (' + attendu.toFixed(0) + ' min), pas jusqu\'au retour de la base', minutes >= attendu - 1 && minutes <= attendu + 2, minutes + ' min');
    const ev = q(`SELECT IFNULL(GROUP_CONCAT(message_court SEPARATOR ' | '), '') FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:crash-%' AND last_seen_at >= '${DEBUT}'${EXISTANTS ? ` AND id NOT IN (${EXISTANTS})` : ''}`);
    if (ev) { ok('RAPPROCHEMENT : journal du support = server.log (même durée)', ev.includes('~' + minutes + ' min'), ev.slice(0, 200)); }
    /* 5. redemarrage propre : pas de faux arret */
    const tRedemarrage = Date.now();
    D.asadmin('restart-domain', D.DOMAINE);
    ok('Redémarrage propre', await D.repond(vues.BASE));
    await D.attendre(30000);
    const c2 = crashs(tRedemarrage, Date.now());
    ok('BILAN : aucun faux « arrêt brutal » au redémarrage propre qui suit', c2.length === 0, c2.map((r) => (/indisponibilite ~\d+ min/.exec(r.texte) || [''])[0]).join(', '));
    const h2 = heureTemoin(lireTemoin());
    ok('Témoin réécrit après le redémarrage', !!h2 && h2.getTime() >= tRedemarrage - 60000, (lireTemoin() || '').split('\n')[0]);
  } catch (e) {
    ok('Déroulement sans erreur', false, e.message);
  } finally {
    await remettre();
    ok('Domaine en marche, port du pool d\'origine (relu)', D.enMarche() && D.lirePool()['property.portNumber'] === PORT && await D.repond(vues.BASE), PORT);
    const nouveaux = q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(id)), '') FROM t_application_event WHERE url_ou_ecran LIKE 'serveur:crash-%' AND last_seen_at >= '${DEBUT}'${EXISTANTS ? ` AND id NOT IN (${EXISTANTS})` : ''}`);
    if (nouveaux) {
      q(`DELETE FROM t_application_event_occurrence WHERE event_id IN (${nouveaux})`);
      q(`DELETE FROM t_application_event WHERE id IN (${nouveaux})`);
    }
    console.log('INFO  lignes « crash » retirées : ' + (nouveaux ? nouveaux.split(',').length : 0));
    const n = res.filter(Boolean).length;
    console.log(`${n}/${res.length} ${n === res.length ? 'OK' : '— constat(s) reproduit(s) ou précondition(s) en échec'}`);
    process.exit(n === res.length ? 0 : 1);
  }
})();
