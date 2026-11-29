/* Anomalies d'employes : un emoji dans le fil des actions ne fait plus perdre l'anomalie (journal support du 28/11,
 * capitale, J28-5).
 *
 * Le 28/11, 8 anomalies ont ete refusees par MariaDB : « Incorrect string value: '\xF0\x9F\x93\xA6 C...' for column
 * t_anomalie_employe.fil ». Le fil garde le libelle des boutons cliques ; « Creer bon de livraison » des commandes
 * commence par un emoji de colis (4 octets). Les connexions de Prestige a MariaDB parlent en utf8 sur 3 octets : MariaDB
 * refusait toute la ligne. Correctif : le nettoyage de l'anomalie (AnomalieRegles) retire les caracteres de 4 octets ;
 * V7.6.42 passe aussi la table en utf8mb4.
 *
 * Chemin : connexion, ouverture d'un menu (« Mode de règlements » ou « Avis clients »), CLIC SOURIS sur un bouton ExtJS au libelle exact du bouton des commandes
 * (pose dans la page : le vrai bouton demande une commande en cours), puis un refus affiche par Ext.Msg. Le clic passe
 * par l'enregistreur du fil (app.js), le refus par la capture des messages, puis POST /api/v1/anomalies et la base.
 * Rapprochement : fil relu en base = fil envoye par le navigateur, ligne par ligne, emojis retires et espaces
 * resserres ; message identique.
 * Bilan : une ligne et une seule de plus pour l'employe, retiree a la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r?\n$/, '');
const LIBELLE = '📦 Créer bon de livraison';
const MARQUE = 'J28-5 essai ' + Date.now();
/* regle du serveur : caracteres de 4 octets retires, espaces resserres */
const nettoye = (s) => [...s].filter((c) => c.codePointAt(0) <= 0xFFFF).join('').replace(/\s+/g, ' ').trim();

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  let userId = '';
  try {
    const jeu = q("SELECT CHARACTER_SET_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()"
      + " AND TABLE_NAME = 't_anomalie_employe' AND COLUMN_NAME = 'fil'");
    ok('Colonne fil en utf8mb4', jeu === 'utf8mb4', jeu);

    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    userId = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN_SUPPORT + "'");
    const avant = Number(q("SELECT COUNT(*) FROM t_anomalie_employe WHERE lg_USER_ID = '" + userId + "'"));
    /* un ecran simple, selon les menus de la base (PARAMETRAGES sur laborex_v1_db, AVIS CLIENTS sur les copies
       d'officine) */
    const parents = await p.evaluate(() => Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().childNodes.map((n) => n.get('text')));
    if (parents.indexOf('PARAMETRAGES') >= 0) { await ouvrirMenu(p, 'PARAMETRAGES', 'Mode de règlements'); } else { await ouvrirMenu(p, 'AVIS CLIENTS', 'Avis clients'); }

    await p.evaluate((libelle) => {
      Ext.create('Ext.button.Button', { id: 'btn_essai_j28_5', text: libelle, renderTo: Ext.getBody(),
        style: 'position:absolute;left:20px;top:20px;z-index:99999' });
    }, LIBELLE);
    await p.click('#btn_essai_j28_5');
    const envoi = p.waitForResponse((r) => r.url().includes('/api/v1/anomalies') && r.request().method() === 'POST', { timeout: 30000 });
    await p.evaluate((m) => { Ext.Msg.show({ title: 'Commande', msg: m + ' : création du bon de livraison impossible',
      icon: Ext.Msg.ERROR, buttons: Ext.Msg.OK }); }, MARQUE);
    const r = await envoi;
    const corpsEnvoye = JSON.parse(r.request().postData() || '{}');
    const reponse = await r.text();
    ok('Envoi de l\'anomalie accepté par le serveur', r.status() === 200 && /"success"\s*:\s*true/.test(reponse), r.status() + ' ' + reponse.slice(0, 200));
    const filEnvoye = corpsEnvoye.fil || [];
    ok('Le fil envoyé contient le clic sur le bouton à emoji', filEnvoye.some((e) => e.endsWith('BOUTON ' + LIBELLE)), JSON.stringify(filEnvoye.slice(-3)));

    const lignes = q("SELECT CONCAT(message, '\t', fil) FROM t_anomalie_employe WHERE lg_USER_ID = '" + userId + "' AND message LIKE '" + MARQUE + "%'");
    const nb = lignes ? lignes.split('\n').length : 0;
    ok('Bilan : une anomalie et une seule en base', nb === 1, nb);
    let filBase = [];
    const [messageBase, filJson] = (lignes.split('\n')[0] || '').split('\t');
    try { filBase = JSON.parse(filJson); } catch (e) { /* ligne absente */ }
    const attendu = filEnvoye.map(nettoye).filter(Boolean);
    ok('Rapprochement : fil en base = fil envoyé, ligne par ligne (émojis retirés)',
      filBase.length > 0 && JSON.stringify(filBase) === JSON.stringify(attendu.slice(-filBase.length)),
      JSON.stringify(filBase.slice(-2)) + ' / ' + JSON.stringify(attendu.slice(-2)));
    ok('Rapprochement : le clic sur le bouton est gardé, libellé lisible',
      filBase.some((e) => e.endsWith('BOUTON ' + nettoye(LIBELLE))), nettoye(LIBELLE));
    ok('Aucun caractère de 4 octets en base', [...(filJson || '')].every((c) => c.codePointAt(0) <= 0xFFFF));
    ok('Rapprochement : message en base = message affiché', messageBase === MARQUE + ' : création du bon de livraison impossible', messageBase);
    const apres = Number(q("SELECT COUNT(*) FROM t_anomalie_employe WHERE lg_USER_ID = '" + userId + "'"));
    ok('Bilan : le compte de l\'employé augmente de 1 exactement', apres === avant + 1, avant + ' -> ' + apres);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (userId) {
      q("DELETE FROM t_anomalie_employe WHERE lg_USER_ID = '" + userId + "' AND message LIKE '" + MARQUE + "%'");
    }
    await b.close();
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
