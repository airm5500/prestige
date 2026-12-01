/* POINT 1 DU 30/11 : DECONNEXION LENTE (capitale).
 * Constat du 01/12 : le serveur traite user/logout en 6 a 18 ms ; a la capitale, le 30/11 a 12:08, le poste a mesure
 * 6 010 ms alors que le serveur n'a releve aucune requete lente (seuil 5 s), et le 29/11 la deconnexion etait lente
 * pendant que horloge/etat et retourfournisseur l'etaient aussi depuis le meme poste.
 * Hypothese : un navigateur n'ouvre que 6 connexions a la fois vers un meme serveur. Si 6 requetes de la page sont
 * bloquees (attente du pool, verrou, liaison lente), la demande de deconnexion attend son tour sans partir.
 *
 * Par le vrai chemin, sur le vrai serveur :
 *  1. temoin : deconnexion sans requete en cours, page de connexion en moins de 3 s ;
 *  2. 6 battements de vente (POST vente-saisie/{id}/signal, comme ceux de l'ecran de vente) restent bloques par un
 *     verrou tenu en base sur la vente (comme les battements de 50 s de la capitale) ; clic sur « Se deconnecter »,
 *     confirmation : la page de connexion s'affiche en moins de 3 s, la session est fermee au serveur (une requete
 *     authentifiee apres coup rend 401) ;
 *  3. bilan : la vente verrouillee est inchangee, son journal de saisie aussi.
 * Preconditions : Payara avec un pool HTTP comme en officine (la capitale a 100 fils). Avec le pool par defaut (5 fils),
 * les 6 requetes bloquees saturent le serveur lui-meme et aucun code du navigateur ne peut aider : le test le signale.
 * Resultats du 01/12 (domain3, 8 a 100 fils) : ancien Header.js, pas de page de connexion en 90 s et session restee
 * ouverte (200) ; avec Ext.Ajax.abortAll() avant la demande de deconnexion, 202 ms et 401.
 * Lancement seul : node src/test/e2e/connexion/test-deconnexion-requetes-bloquees-0112.js
 */
const { spawn } = require('child_process');
const C = require('../audits/commun');
const vues = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const { ok, q } = C;
const PLAFOND_MS = 3000;
const BASE_URL = process.env.BASE || 'http://localhost:8080/prestige';

/* verrou tenu en base sur une vente pendant `secondes` (session mariadb a part, transaction annulee) */
const verrouiller = (vente, secondes) => {
  const pr = spawn('mariadb', [...ENV_E2E.MARIADB, '-sN', ENV_E2E.BASE]);
  pr.stdin.end(`START TRANSACTION; SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${vente}' FOR UPDATE; SELECT SLEEP(${secondes}); ROLLBACK;`);
  return pr;
};

/* requete d'un autre client, sur une connexion neuve, hors du navigateur */
const horsNavigateur = () => new Promise((fini) => {
  const t0 = Date.now();
  const rq = require('http').get(BASE_URL + '/api/v1/app/info', { agent: false, timeout: 10000 }, (r) => {
    r.resume(); r.on('end', () => fini({ ms: Date.now() - t0, http: r.statusCode }));
  });
  rq.on('timeout', () => { rq.destroy(); fini({ ms: null, http: 'delai 10 s' }); });
  rq.on('error', (e) => fini({ ms: null, http: e.message }));
});

async function deconnecter(p) {
  await p.locator('.hdr-logout').first().click();
  await p.waitForTimeout(400);
  const t0 = Date.now();
  await vues.repondre(p, 'yes');
  const arrivee = await p.waitForFunction(() => /\/security\/index\.(html|jsp)/.test(location.href) && document.readyState !== 'loading', null, { timeout: 90000 })
    .then(() => Date.now() - t0).catch(() => null);
  return arrivee;
}

(async () => {
  const VENTE = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' ORDER BY dt_UPDATED DESC LIMIT 1 OFFSET 50");
  const empreinte = () => q(`SELECT CONCAT_WS('|', str_STATUT, int_PRICE, IFNULL(etat_saisie, ''), IFNULL(saisie_poste, ''), dt_UPDATED,
    (SELECT COUNT(*) FROM vente_journal_saisie WHERE vente_id = '${VENTE}')) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${VENTE}'`);
  const avant = empreinte();
  let verrou = null;
  try {
    /* ---- 1. temoin ---- */
    let s = await C.connecter();
    await s.p.waitForTimeout(3000);
    const temoin = await deconnecter(s.p);
    ok(`Témoin : sans requête en cours, page de connexion en moins de ${PLAFOND_MS} ms`, temoin !== null && temoin < PLAFOND_MS, temoin + ' ms');
    await s.b.close();

    /* ---- 2. six requetes bloquees, puis deconnexion ---- */
    s = await C.connecter();
    const { p } = s;
    await p.waitForTimeout(3000);
    verrou = verrouiller(VENTE, 60);
    await p.waitForTimeout(1500);
    await p.evaluate((v) => { window.E2E_BLOQUEES = 0;
      for (let i = 0; i < 6; i++) {
        Ext.Ajax.request({ url: '../api/v1/vente-saisie/' + v + '/signal', method: 'POST', timeout: 120000,
          callback: () => { window.E2E_BLOQUEES++; } });
      } }, VENTE);
    await p.waitForTimeout(2000);
    const enCours = await p.evaluate(() => 6 - window.E2E_BLOQUEES);
    ok('Précondition : 6 requêtes de la page bloquées par le verrou', enCours === 6, enCours);
    /* le serveur doit rester libre pour un autre client : avec le pool par defaut de Payara (5 fils), c'est le serveur
       qui est sature et non le navigateur ; la capitale a 100 fils (regler http-thread-pool, 8 a 100) */
    const autre = await horsNavigateur();
    ok('Précondition : le serveur répond à un autre client pendant le blocage (pool HTTP comme en officine)', autre.ms !== null && autre.ms < 1000, JSON.stringify(autre));
    const duree = await deconnecter(p);
    ok(`Avec 6 requêtes bloquées : page de connexion en moins de ${PLAFOND_MS} ms`, duree !== null && duree < PLAFOND_MS, duree === null ? 'pas de page de connexion en 90 s' : duree + ' ms');
    const apres = await p.evaluate(async () => (await fetch('../api/v1/user/account')).status).catch((e) => 'erreur ' + e.message);
    ok('Session fermée au serveur : une requête authentifiée rend 401', apres === 401 || apres === 403, apres);
    ok('Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
    await s.b.close();
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (verrou) { verrou.kill(); }
    await new Promise((r) => setTimeout(r, 1500));
    ok('Bilan : la vente verrouillée et son journal de saisie sont inchangés', empreinte() === avant, empreinte() + ' / ' + avant);
    process.exit(C.bilan() ? 1 : 0);
  }
})();
