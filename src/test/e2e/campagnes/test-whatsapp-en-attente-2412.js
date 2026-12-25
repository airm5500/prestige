/* WHATSAPP WEB : UN MESSAGE EN FILE EST « EN ATTENTE », PAS « ENVOYÉ » (demande du 24/12).
 *
 * Constat du 24/12 : trois messages demandes a 22 h 30 etaient affiches « Envoyé », alors que le service les gardait
 * jusqu'a 8 h. Le test joue le meme deroule avec le service d'essai (WHATSAPP_FAUX=1, aucun message reel), un client
 * FICTIF et des heures d'envoi d'abord fermees :
 *  - par les clics : menu Journal des messages, echec renvoye par WhatsApp (confirmation dans le bouton) ;
 *  - heures fermees : ligne « En attente » avec son depart prevu, sans bouton « Renvoyer » ; compteurs, filtre
 *    « En attente », CSV, onglet des derniers envois et base disent la meme chose ;
 *  - heures ouvertes : le service envoie, son rapport arrive par le vrai webhook, la ligne passe a « Envoyé » ;
 *  - accuse « distribue » puis refus tardif : l'etat ne recule pas ;
 *  - 1280 x 600 : le depart prevu tient dans sa colonne ;
 *  - bilan : un seul nouveau message, une seule trace, un seul envoi ; compte et reglages remis.
 */
const { chromium } = require('playwright-core');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const jusqua = async (f, ms = 30000) => { const t = Date.now(); for (;;) { const v = await f(); if (v || Date.now() - t > ms) { return v; } await attendre(300); } };
const lit = (s) => (s === undefined || s === 'NULL' ? 'NULL' : "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "''") + "'");

const URL_P = process.env.BASE || 'http://localhost:8080/prestige';
const PFX = 'E2E-WAF', C1 = PFX + '-C1', TEL = '0100990601', PORT = 3014, JETON = 'jeton-essai-file-' + Date.now();
const DOSSIER = fs.mkdtempSync(path.join(ENV_E2E.TMP, 'wa-file-')), TRACE = path.join(DOSSIER, 'trace.jsonl');
const NOUVEAU = `SELECT w.id FROM whatsapp_message w WHERE w.client_id = '${C1}' AND w.id NOT LIKE '${PFX}%'`;
const retirer = () => q(`DELETE FROM whatsapp_message WHERE client_id = '${C1}' OR id LIKE '${PFX}%';`
  + `DELETE FROM notification_client WHERE client_id = '${C1}'; DELETE FROM notification WHERE entity_ref = '${PFX}-BL'; DELETE FROM t_client WHERE lg_CLIENT_ID = '${C1}';`);

(async () => {
  retirer();
  const compte = () => q("SELECT CONCAT_WS('#~#', actif, mode_test, IFNULL(web_url, 'NULL'), IFNULL(web_jeton, 'NULL'), IFNULL(web_regles, 'NULL')) FROM whatsapp_compte WHERE mode = 'WEB'");
  const avant = compte(), sauve = avant.split('#~#');
  const modeAvant = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_WHATSAPP_MODE_DEFAUT'");
  const srv = spawn(process.execPath, [path.join(__dirname, '../../../../outils/whatsapp-web/src/serveur.js')], { stdio: 'ignore',
    env: Object.assign({}, process.env, { WHATSAPP_CONFIG: path.join(DOSSIER, 'absent.json'), WHATSAPP_FAUX: '1', WHATSAPP_FAUX_CONNECTE: '1', WHATSAPP_FAUX_TRACE: TRACE, JETON, PORT: String(PORT), DOSSIER, PRESTIGE_WEBHOOK: URL_P + '/api/v1/whatsapp/webhook-web' }) });
  const service = (m, r, c) => fetch('http://127.0.0.1:' + PORT + r, { method: m, headers: { Authorization: 'Bearer ' + JETON, 'Content-Type': 'application/json' }, body: c ? JSON.stringify(c) : undefined }).then((x) => x.json());
  const rapport = (id, statut) => fetch(URL_P + '/api/v1/whatsapp/webhook-web', { method: 'POST', headers: { Authorization: 'Bearer ' + JETON, 'Content-Type': 'application/json' }, body: JSON.stringify({ statuts: [{ id, statut, erreur: '' }] }) });
  const envois = () => (fs.existsSync(TRACE) ? fs.readFileSync(TRACE, 'utf8').split('\n').filter(Boolean).length : 0);
  const erreurs = []; let b = null;
  try {
    await jusqua(() => service('GET', '/qr').then(() => true, () => false), 15000);
    /* heures d'envoi fermees maintenant, quelle que soit l'heure de l'essai */
    const h = new Date().getHours(), ferme = h < 22 ? { heureDebut: h + 2 > 23 ? 23 : h + 2, heureFin: 24 } : { heureDebut: 8, heureFin: 9 };
    const prevu = 'Départ ' + (h >= ferme.heureFin ? 'demain ' : '') + 'à partir de ' + ferme.heureDebut + ' h';
    await service('PUT', '/regles', ferme);
    const cat = q("SELECT id FROM categorie_notification WHERE name = 'AVOIR_PRODUIT'");
    q(`UPDATE whatsapp_compte SET actif = 1, mode_test = 0, web_url = 'http://127.0.0.1:${PORT}', web_jeton = '${JETON}', web_regles = '${JSON.stringify(ferme)}' WHERE mode = 'WEB';`
      + "UPDATE t_parameters SET str_VALUE = 'WEB' WHERE str_KEY = 'KEY_WHATSAPP_MODE_DEFAUT';"
      + `INSERT INTO t_client (lg_CLIENT_ID, str_FIRST_NAME, str_LAST_NAME, str_TELEPHONE, str_SEXE, lg_TYPE_CLIENT_ID, str_STATUT, dt_CREATED, dt_UPDATED, bool_CONSENT_WHATSAPP, bool_CONSENT_SMS) VALUES ('${C1}', 'ZZWAF', 'ESSAI', '${TEL}', 'F', '6', 'enable', NOW(), NOW(), 1, 1);`
      + `INSERT INTO notification (id, created_at, modfied_at, user_id, message, statut, type_notification, number_attempt, entity_ref) VALUES ('${PFX}-N1', NOW(), NOW(), (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'), 'Essai e2e', 'NOT_SEND', ${cat}, 0, '${PFX}-BL');`
      + `INSERT INTO whatsapp_message (id, notification_id, client_id, telephone, mode, simule, statut, erreur, repli_sms, created_at, updated_at, origine) VALUES ('${PFX}-W1', '${PFX}-N1', '${C1}', '${TEL}', 'WEB', 0, 'ECHEC', 'bad-request', 0, NOW() - INTERVAL 1 SECOND, NOW(), 'AVOIR');`);

    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'CAMPAGNES SMS / WHATSAPP', 'Journal des messages');
    const calme = () => p.waitForFunction(() => { const g = Ext.ComponentQuery.query('#jmJournal')[0]; return g && g.isVisible(true) && g.getStore().lastOptions && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await calme();
    let api = null;
    const rechercher = async () => {
      const id = await p.evaluate(() => Ext.ComponentQuery.query('#jmRecherche')[0].inputEl.id);
      await p.fill('#' + id, TEL);
      const [r] = await Promise.all([p.waitForResponse((x) => /api\/v1\/journal-messages\?/.test(x.url()) && x.url().includes('query=' + TEL), { timeout: 30000 }), p.press('#' + id, 'Enter')]);
      api = await r.json(); await calme(); await p.waitForTimeout(400);
    };
    /* lignes telles qu'affichees : etat, texte de la colonne du motif, boutons de renvoi */
    const lire = () => p.evaluate(() => { const g = Ext.ComponentQuery.query('#jmJournal')[0], v = g.getView(), cols = g.columns;
      const cel = (n, d) => n.querySelector(v.getCellSelector(cols.filter((c) => c.dataIndex === d)[0]));
      return g.getStore().getRange().map((r) => { const n = v.getNode(r), m = cel(n, 'motif'), t = m.querySelector('.x-grid-cell-inner');
        return { id: r.get('id'), etat: cel(n, 'etat').textContent.trim(), motif: m.textContent.trim(), entier: t.scrollWidth <= t.clientWidth + 1, boutons: n.querySelectorAll('.jm-renvoi').length }; }); });
    const csv = () => p.evaluate(async (tel) => { const j = new Date(), f = j.getFullYear() + '-' + String(j.getMonth() + 1).padStart(2, '0') + '-' + String(j.getDate()).padStart(2, '0');
      return (await fetch('../api/v1/journal-messages/csv?dtStart=' + f + '&dtEnd=' + f + '&query=' + tel)).text(); }, TEL);
    const derniers = () => p.evaluate(async (tel) => (await (await fetch('../api/v1/whatsapp/journal')).json()).data.filter((x) => x.telephone === tel).map((x) => x.etat + ':' + x.etapes), TEL);

    await rechercher();
    const cle = 'W' + PFX + '-W1', bouton = `.jm-renvoi[data-id="${cle}"][data-renvoi="WHATSAPP"]`;
    await p.click(bouton); await p.waitForTimeout(300);
    const [r1] = await Promise.all([p.waitForResponse((x) => /journal-messages\/renvoyer/.test(x.url()), { timeout: 60000 }), p.click(bouton)]);
    const o1 = await r1.json(); await calme();
    ok('Renvoi accepté : le message dit « en attente » et le départ prévu, pas « envoyé »', o1.success === true && o1.msg === `Message en attente d'envoi. ${prevu}.`, o1.msg);
    const id = q(NOUVEAU), statut = () => q(`SELECT statut FROM whatsapp_message WHERE id = '${id}'`), mid = q(`SELECT message_id FROM whatsapp_message WHERE id = '${id}'`);
    ok('Base : le message est en attente et rien n\'est parti', statut() === 'EN_ATTENTE' && envois() === 0, statut() + ' / ' + envois());

    await rechercher();
    let l = (await lire()).find((x) => x.id === 'W' + id) || {};
    ok('Écran : « En attente », départ prévu affiché, aucun bouton « Renvoyer »', l.etat === 'En attente' && l.motif === prevu && l.boutons === 0, JSON.stringify(l));
    const c1 = api.compteurs;
    ok('Compteurs : 2 messages, 1 en attente, 0 envoyé, 1 échec ; taux d\'envoi 0 %', c1.total === 2 && c1.attente === 1 && c1.envoyes === 0 && c1.echecs === 1 && api.analyse.ensemble.tauxEnvoi === 0, JSON.stringify(c1));
    const t1 = await csv(), d1 = await derniers();
    ok('CSV et derniers envois : même état que l\'écran', /En attente/.test(t1) && !/Envoyé/.test(t1.split('\n').slice(1).join('\n')) && d1.includes('En attente:1'), JSON.stringify(d1));
    const filtre = await p.evaluate(async (tel) => (await (await fetch('../api/v1/journal-messages?etat=' + encodeURIComponent('En attente') + '&query=' + tel)).json()).data.map((x) => x.id), TEL);
    ok('Filtre « En attente » : ce message et lui seul', filtre.length === 1 && filtre[0] === 'W' + id, filtre.join(','));
    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(700);
    l = (await lire()).find((x) => x.id === 'W' + id) || {};
    ok('1280 x 600 : le départ prévu se lit en entier', l.entier === true && l.motif === prevu, JSON.stringify(l));

    /* ouverture des heures : le service envoie et le rapporte */
    await service('PUT', '/regles', { heureDebut: 0, heureFin: 24 });
    await jusqua(() => statut() === 'ENVOYE', 75000);
    await rechercher();
    l = (await lire()).find((x) => x.id === 'W' + id) || {};
    ok('Heures ouvertes : départ réel, puis « Envoyé » à l\'écran et en base', statut() === 'ENVOYE' && envois() === 1 && l.etat === 'Envoyé' && l.motif === '', statut() + ' ' + envois() + ' ' + JSON.stringify(l));
    ok('Compteurs après le départ : 0 en attente, 1 envoyé', api.compteurs.attente === 0 && api.compteurs.envoyes === 1, JSON.stringify(api.compteurs));
    await rapport(mid, 'delivered'); await rapport(mid, 'failed'); await rapport(mid, 'sent');
    await rechercher();
    l = (await lire()).find((x) => x.id === 'W' + id) || {};
    ok('Accusés dans le désordre : « Distribué » ne recule pas', statut() === 'DELIVRE' && l.etat === 'Distribué', statut());
    ok('Bilan : un nouveau message, une trace, un envoi ; la ligne d\'origine reste en échec', q(`SELECT COUNT(*) FROM whatsapp_message WHERE client_id = '${C1}'`) === '2'
      && q(`SELECT COUNT(*) FROM notification WHERE entity_ref = '${PFX}-BL'`) === '2' && envois() === 1 && q(`SELECT statut FROM whatsapp_message WHERE id = '${PFX}-W1'`) === 'ECHEC');
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || e);
  } finally {
    if (b) { await b.close(); }
    srv.kill();
    q(`UPDATE whatsapp_compte SET actif = ${sauve[0]}, mode_test = ${sauve[1]}, web_url = ${lit(sauve[2])}, web_jeton = ${lit(sauve[3])}, web_regles = ${lit(sauve[4])} WHERE mode = 'WEB';`
      + `UPDATE t_parameters SET str_VALUE = ${lit(modeAvant)} WHERE str_KEY = 'KEY_WHATSAPP_MODE_DEFAUT';`);
    retirer();
    ok('Compte WhatsApp et données d\'essai remis', compte() === avant && q(`SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID = '${C1}'`) === '0' && q(`SELECT COUNT(*) FROM whatsapp_message WHERE client_id = '${C1}'`) === '0');
    fs.rmSync(DOSSIER, { recursive: true, force: true });
  }
  const ko = res.filter((y) => !y.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
