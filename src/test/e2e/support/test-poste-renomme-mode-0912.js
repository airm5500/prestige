/* DEMANDE DU 09/12, POINT 4 (STABILITE DU SERVEUR, ONGLET « POSTES ») : L'ALERTE « CONFIGURÉ EN SERVEUR » RESTE.
 *
 * Constat de l'utilisateur : « DESKTOP-1S2UVH4 est configuré en serveur alors que la base est sur SERVEUR » reste
 * affiché, avec le même nom de poste, après correction de application.mode et redémarrage de Payara, et même quand
 * il change le nom du poste. Chaque Payara écrit sa ligne (machine, domaine) ; une machine renommée en écrit une
 * nouvelle, et l'ancienne, configurée en serveur, continue de déclencher l'alerte pendant deux jours. L'alerte ne dit
 * ni quel fichier le poste a lu (Documents du compte, ou D:\…\config si Payara tourne en service) ni quand il a été
 * relevé : on ne peut pas savoir si la correction a été prise en compte.
 *
 * Attendu, par les vrais clics (connexion, menu « Stabilité du serveur », onglet « Postes ») :
 *  1. renommage : une ligne d'essai sous un ancien nom, même machine (empreinte) et même domaine que ce poste, relevée
 *     AVANT la première apparition de son nouveau nom : plus d'alerte « configuré en serveur » pour elle, une ligne
 *     « renommé » qui nomme les deux noms ; ligne grisée, état « Renommé en … » ;
 *  2. machine clonée (même empreinte, mais relevée APRÈS l'apparition de l'autre nom : deux postes vivants) : elle
 *     reste signalée « configuré en serveur » ;
 *  3. caisse configurée en serveur : l'alerte donne le fichier lu par ce poste et la date de son relevé (= base) ;
 *  4. rapprochement : pour « (ce poste) », fichier affiché (info-bulle du rôle) = fichier en base = fichier que Payara
 *     lit sur ce poste ; empreinte non vide ; nom réel, jamais « ? » ;
 *  5. bilan : seules les lignes d'essai ajoutées puis retirées ; la ligne de ce poste reste unique ; aucune fenêtre,
 *     aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/support/test-poste-renomme-mode-0912.js
 */
const path = require('path');
const os = require('os');
const fs = require('fs');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const privilegeEssai = require('./privilege-essai');
const { connexion, ouvrirMenu } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '--raw', '-sN', '-e', s], { encoding: 'utf8' }).trim().replace(/\r/g, '');
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const essai = (s) => { try { return q(s); } catch (e) { return null; } };
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN_SUPPORT, 'P_SM_SUPPORT_SERVEUR');
/* seulement les postes de ce test : une ligne E2E- d'un autre scenario reste (retour de Codex du 09/12) */
const NOMS = "('E2E-ANCIEN-NOM', 'E2E-CLONE', 'E2E-CAISSE-ZZ')";
const retirer = () => exec("DELETE FROM t_serveur_poste WHERE hote IN " + NOMS);
const lignesBase = () => q("SELECT CONCAT(hote, '/', domaine) FROM t_serveur_poste ORDER BY hote, domaine").split('\n').filter(Boolean);
const DOMAINE = path.basename(process.env.PAYARA_DOMAINE || 'domain1');
const FICHIER_CAISSE = 'D:\\prestige\\config\\dicisms.properties';
const jour = (d) => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) + ' à ' + d.slice(11, 16);

(async () => {
  droit.remettre();
  const dialogues = [], err = [];
  let b = null;
  try {
    /* droit, donnees et navigateur DANS le bloc protege : un echec au lancement remet tout (retour de Codex n° 2) */
    droit.accorder();
    retirer();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    p.on('pageerror', (e) => err.push(String(e.message)));
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Stabilité du serveur');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    const onglet = (titre) => p.locator('.supportserveur .x-tab').filter({ hasText: titre }).first();

    /* ce poste se releve a l'ouverture de « Reglages conseilles » (vrai chemin : clic sur l'onglet) */
    const reglages = p.waitForResponse((r) => /support\/serveur\/reglages(\?|$)/.test(r.url()), { timeout: 60000 });
    await onglet('Réglages conseillés').click();
    await reglages;
    await p.waitForTimeout(800);
    const ici = await p.evaluate(() => fetch('../api/v1/support/serveur/machines', { credentials: 'same-origin' }).then((r) => r.json()))
      .then((r) => (r.data || []).find((x) => x.courant) || null);
    ok('Préparation : la ligne de ce poste existe (' + DOMAINE + ')', !!ici, JSON.stringify(ici).slice(0, 200));
    const hote = ici ? ici.hote : '?';
    const machine = essai(`SELECT IFNULL(machine, '') FROM t_serveur_poste WHERE hote = '${hote}' AND domaine = '${DOMAINE}'`);
    const premier = essai(`SELECT DATE_FORMAT(premier_releve, '%Y-%m-%d %H:%i:%s') FROM t_serveur_poste WHERE hote = '${hote}' AND domaine = '${DOMAINE}'`);
    const colonnes = machine !== null;
    /* ancien nom : releve 5 min avant la premiere apparition du nom actuel ; clone : releve maintenant */
    const avantPremier = premier ? `'${premier}' - INTERVAL 5 MINUTE` : 'NOW() - INTERVAL 20 MINUTE';
    exec(`INSERT INTO t_serveur_poste (hote, domaine, serveur, mariadb_locale, releve_at, ram_mo, heap_mo, processeurs, pool_max, fils_http, a_ajuster, critiques, reglages)
          VALUES ('E2E-ANCIEN-NOM', '${DOMAINE}', 1, 0, ${avantPremier}, 8192, 2048, 4, 32, 50, 0, 0, '[]'),
                 ('E2E-CLONE', '${DOMAINE}', 1, 0, NOW(), 8192, 2048, 4, 32, 50, 0, 0, '[]'),
                 ('E2E-CAISSE-ZZ', 'domain1', 1, 0, NOW() - INTERVAL 30 MINUTE, 8192, 2048, 4, 32, 50, 0, 0, '[]')`);
    if (colonnes) {
      exec(`UPDATE t_serveur_poste SET machine = '${machine}', premier_releve = releve_at - INTERVAL 30 DAY WHERE hote IN ('E2E-ANCIEN-NOM', 'E2E-CLONE');
            UPDATE t_serveur_poste SET fichier_config = '${FICHIER_CAISSE.replace(/\\/g, '\\\\')}', premier_releve = releve_at - INTERVAL 30 DAY WHERE hote = 'E2E-CAISSE-ZZ';`);
    }
    const releveCaisse = q("SELECT DATE_FORMAT(releve_at, '%Y-%m-%d %H:%i') FROM t_serveur_poste WHERE hote = 'E2E-CAISSE-ZZ'");
    const avant = lignesBase();

    /* ---------------------------------------------------------------- onglet Postes */
    const machines = p.waitForResponse((r) => /support\/serveur\/machines/.test(r.url()), { timeout: 60000 });
    await onglet('Postes').click();
    await machines;
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur #postesPayara')[0].getStore().getCount() > 0, null, { timeout: 15000 });
    await p.waitForTimeout(500);
    const vue = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #postesPayara')[0].getView().getEl().id);
    const ligne = (h) => p.locator('#' + vue + ' tr.x-grid-row').filter({ hasText: h }).first();
    const alertes = await p.locator('#' + await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #alertesPostes')[0].getEl().id)).innerText();

    ok('1. Poste renommé : plus d\'alerte « configuré en serveur » sous l\'ancien nom', !/« E2E-ANCIEN-NOM » est configuré en serveur/.test(alertes), alertes);
    ok('1. Poste renommé : une alerte qui nomme l\'ancien et le nouveau nom (même machine)',
      new RegExp('« E2E-ANCIEN-NOM » \\(' + DOMAINE + '\\) porte maintenant le nom « ' + hote + ' » \\(même machine\\)').test(alertes), alertes);
    ok('1. Ligne de l\'ancien nom grisée, état « Renommé en « ' + hote + ' » »', /srv-ancien/.test(await ligne('E2E-ANCIEN-NOM').getAttribute('class'))
      && new RegExp('Renommé en « ' + hote + ' »').test(await ligne('E2E-ANCIEN-NOM').innerText()), await ligne('E2E-ANCIEN-NOM').innerText());
    ok('2. Machine clonée (deux postes vivants) : toujours signalée « configuré en serveur »', /« E2E-CLONE » est configuré en serveur/.test(alertes)
      && !/« E2E-CLONE » \([^)]*\) porte maintenant/.test(alertes), alertes);
    const zz = (alertes.split('\n').find((l) => /« E2E-CAISSE-ZZ » est configuré en serveur/.test(l)) || '');
    ok('3. Caisse configurée en serveur : l\'alerte donne le fichier lu par ce poste', zz.indexOf('fichier lu : ' + FICHIER_CAISSE) >= 0, zz);
    ok('3. … et la date de son relevé (= base : ' + jour(releveCaisse) + ')', zz.indexOf('relevé du ' + jour(releveCaisse)) >= 0, zz);
    ok('3. … et dit quoi faire après correction (redémarrer son Payara)', /redémarrez son Payara/.test(zz), zz);

    /* rapprochement : fichier de ce poste, ecran = base = fichier lu par Payara */
    const lu = essai(`SELECT IFNULL(fichier_config, '') FROM t_serveur_poste WHERE hote = '${hote}' AND domaine = '${DOMAINE}'`);
    /* profil de Payara : option -Duser.home du domaine si elle est posee (profil d'essai), sinon celui du poste ;
       sans Documents (service Windows), le dossier de configuration */
    const optHome = (fs.readFileSync(ENV_E2E.PAYARA_DOMAINE + '/config/domain.xml', 'utf8').match(/<jvm-options>-Duser\.home=([^<]+)<\/jvm-options>/) || [])[1];
    const documents = path.join(optHome ? path.resolve(optHome) : os.homedir(), 'Documents', 'dicisms.properties');
    const attendu = fs.existsSync(documents) ? documents : 'D:\\prestige\\config\\dicisms.properties';
    const bulle = await p.evaluate(() => { const g = Ext.ComponentQuery.query('supportserveur #postesPayara')[0], v = g.getView();
      const i = g.getStore().findBy((r) => r.get('courant')), col = g.columns.find((c) => c.dataIndex === 'serveur'), n = v.getNode(i);
      const s = n && n.querySelector('.x-grid-cell-' + col.getItemId() + ' [data-qtip]'); return s ? s.getAttribute('data-qtip') : null; });
    ok('4. Rapprochement « (ce poste) » : fichier en base = fichier lu par Payara (' + attendu + ')', !!lu && (!attendu || path.resolve(lu).toLowerCase() === attendu.toLowerCase()), lu);
    ok('4. Rapprochement « (ce poste) » : info-bulle du rôle = fichier en base', !!bulle && !!lu && bulle.indexOf(lu) >= 0, bulle);
    ok('4. Empreinte de la machine relevée, nom réel (jamais « ? »)', !!machine && machine.length >= 16 && hote !== '?', machine + ' / ' + hote);

    /* bilan */
    const apres = lignesBase();
    ok('5. Bilan : la consultation n\'ajoute ni ne retire aucune ligne', JSON.stringify(apres) === JSON.stringify(avant), apres.join(','));
    ok('5. Bilan : une seule ligne pour ce poste', q(`SELECT COUNT(*) FROM t_serveur_poste WHERE hote = '${hote}' AND domaine = '${DOMAINE}'`) === '1');
    const ecran = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #postesPayara')[0].getStore().getRange().map((r) => r.get('hote') + '/' + r.get('domaine')).sort());
    ok('5. Rapprochement : écran = base, ligne par ligne', JSON.stringify(ecran) === JSON.stringify([...apres].sort()), ecran.join(',') + ' | ' + apres.join(','));
    ok('Aucune fenêtre surgissante', dialogues.length === 0, dialogues.join(' | '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack || e.message);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    retirer();
    droit.reprendre();
    droit.remettre();
    ok('Données d\'essai retirées', q("SELECT COUNT(*) FROM t_serveur_poste WHERE hote IN " + NOMS) === '0');
  }
  const nOk = res.filter((r) => r.c).length;
  console.log('\n' + nOk + '/' + res.length + (nOk === res.length ? ' OK' : ' ECHEC'));
  process.exit(nOk === res.length ? 0 : 1);
})();
