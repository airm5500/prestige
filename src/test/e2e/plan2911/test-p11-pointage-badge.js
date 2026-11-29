/* PLAN DU 29/11, POINT 11 : pointer avec son badge depuis le bouton « Pointage » de la page de connexion.
 *
 * Par la page de connexion, a 1280x600, sans se connecter : clic sur « Pointage », puis le badge « scanne » au clavier
 * comme une douchette (frappe rapide, Entree ou simple silence).
 * Jeu d'essai (marque E2EP11, retire a la fin) :
 *  - E1 : badge actif (QR avec secret) ; E2 : badge desactive (son numero aussi dans la fiche) ; E3 : employe inactif ;
 *    E4 : badge expire hier ; E5 : numero seulement dans la fiche de l'employe (sans badge emis).
 * Controles :
 *  - E1 au code-barres : « Entrée enregistrée », ligne en base (source BADGE, terminal, motif), liste du poste ;
 *  - rescan immediat : « Déjà pointé », aucune ligne de plus ;
 *  - le pointage recule de 3 minutes, puis le QR de E1 : « Sortie enregistrée » ;
 *  - E5 tape par une douchette en QWERTY, sans Entree : « Entrée enregistrée » ;
 *  - refus sans ligne : E2, E3, E4, numero inconnu, QR de E1 avec un autre secret ; numero inconnu 10 fois : « Trop
 *    d'essais », puis E5 pointe encore (le blocage vise le numero) ;
 *  - rapprochement : message affiche = reponse du serveur = base = feuille de presence de l'ecran RH (entree, sortie) ;
 *  - bilan : exactement 3 pointages ecrits, fiches et badges intacts ; le contenu lu jamais affiche ni journalise ;
 *  - KEY_RH_POINTAGE_BADGE = 0 : le serveur refuse, rien n'est ecrit ; parametre remis ;
 *  - ergonomie : fenetre dans l'ecran, curseur dans la zone de lecture apres chaque passage, aucune erreur JavaScript.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const DB = process.env.DB_TEST || ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').replace(/\n$/, '');
const lignes = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const LOG = ENV_E2E.JOURNAL_SERVEUR;
const S = String(Date.now()).slice(-6);
const NUM = { E1: 'P11A-' + S, E2: 'P11B-' + S, E3: 'P11C-' + S, E4: 'P11D-' + S, E5: 'P11E-' + S, X: 'P11X-' + S, Y: 'P11Y-' + S };
const SECRET = crypto.randomBytes(32).toString('base64url');
const AUTRE_SECRET = crypto.randomBytes(32).toString('base64url');
const QR = (s) => 'PRESTIGE-BADGE|1|' + NUM.E1 + '|e2ep11|' + s;
const US = '1234567890-_|aqzwmAQZWM', FR = '&é"\'(-è_çà)°µqawz,QAWZ?';
const enQwerty = (v) => v.split('').map((x) => (US.indexOf(x) < 0 ? x : FR[US.indexOf(x)])).join('');
const EMP = "SELECT id FROM t_employe WHERE matricule LIKE 'E2EP11%'";

function nettoyer() {
  q(`DELETE FROM t_pointage WHERE employe_id IN (${EMP}); DELETE FROM t_rh_badge WHERE employe_id IN (${EMP}); DELETE FROM t_employe WHERE matricule LIKE 'E2EP11%'`);
}
const PARAM = "IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_RH_POINTAGE_BADGE'), 'ABSENT')";
const poserParam = (v) => {
  if (v === 'ABSENT') { q("DELETE FROM t_parameters WHERE str_KEY = 'KEY_RH_POINTAGE_BADGE'"); return; }
  q("INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED) SELECT 'KEY_RH_POINTAGE_BADGE', '" + v + "', 'E2E', 'NUMBER', 'enable', NOW() FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_parameters WHERE str_KEY = 'KEY_RH_POINTAGE_BADGE')");
  q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = 'KEY_RH_POINTAGE_BADGE'");
};

(async () => {
  nettoyer();
  const PARAM_AVANT = q('SELECT ' + PARAM);
  poserParam('1');
  const empreinte = crypto.createHash('sha256').update(SECRET, 'utf8').digest('hex');
  const emp = (k, statut, badgeFiche) => `('E2EP11-${k}-${S}', 'E2EP11${k}${S}', ${badgeFiche ? "'" + NUM[k] + "'" : 'NULL'}, 'ZZP11', '${k} Essai', '${statut}', NOW())`;
  q('INSERT INTO t_employe (id, matricule, badge, nom, prenoms, statut, created_at) VALUES ' + [emp('E1', 'ACTIF'), emp('E2', 'ACTIF', true), emp('E3', 'INACTIF'),
    emp('E4', 'ACTIF'), emp('E5', 'ACTIF', true)].join(', '));
  const badge = (k, statut, exp, h) => `('E2EP11-B${k}-${S}', 'E2EP11-${k}-${S}', '${NUM[k]}', '${statut}', CURDATE() - INTERVAL 30 DAY, ${exp}, ${h ? "'" + h + "'" : 'NULL'}, NOW())`;
  q('INSERT INTO t_rh_badge (id, employe_id, numero, statut, dt_emission, dt_expiration, secret_hash, created_at) VALUES ' + [badge('E1', 'ACTIF', 'NULL', empreinte),
    badge('E2', 'DESACTIVE', 'NULL'), badge('E3', 'ACTIF', 'NULL'), badge('E4', 'ACTIF', 'CURDATE() - INTERVAL 1 DAY')].join(', '));
  const fiches = () => q(`SELECT GROUP_CONCAT(CONCAT_WS('|', e.id, e.badge, e.statut, IFNULL(e.updated_at, '-')) ORDER BY e.id) FROM t_employe e WHERE e.matricule LIKE 'E2EP11%'`)
    + ' / ' + q(`SELECT GROUP_CONCAT(CONCAT_WS('|', numero, statut, nb_impressions, IFNULL(updated_at, '-'), IFNULL(secret_hash, '-')) ORDER BY numero) FROM t_rh_badge WHERE employe_id IN (${EMP})`);
  const FICHES_AVANT = fiches();
  const TOTAL_AVANT = Number(q('SELECT COUNT(*) FROM t_pointage'));
  const lignesE = (k) => lignes(`SELECT sens, source, terminal, IFNULL(saisi_par, '-'), motif, DATE_FORMAT(horodatage, '%H:%i'), DATE_FORMAT(horodatage, '%Y-%m-%d') FROM t_pointage
    WHERE employe_id = 'E2EP11-${k}-${S}' ORDER BY horodatage`);
  const tailleLog = fs.existsSync(LOG) ? fs.statSync(LOG).size : 0;

  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  let affiche = '';
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { err.push('fenêtre ' + d.type()); d.dismiss().catch(() => {}); });
    await p.goto(URL + '/security/index.html', { waitUntil: 'networkidle' });
    await p.click('#pl-pointage');
    await p.waitForSelector('#pl-pf-badge:not([hidden])', { timeout: 10000 });
    await p.waitForTimeout(300);
    const geo = await p.evaluate(() => { const r = document.querySelector('.pl-pf__boite').getBoundingClientRect(); const z = document.getElementById('pl-pfb-zone').getBoundingClientRect();
      return { haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right, zoneBas: z.bottom, focus: document.activeElement && document.activeElement.id }; });
    ok('Fenêtre « Pointage » dans l\'écran 1280×600, zone de lecture visible, curseur dans la zone', geo.haut >= 0 && geo.gauche >= 0 && geo.droite <= 1280 && geo.zoneBas <= 600
      && geo.focus === 'pl-pfb-saisie', JSON.stringify(geo));

    /* une douchette : frappe rapide dans la zone, puis Entree (ou rien : envoi apres un silence) */
    const scanner = async (lu, entree = true) => {
      const [rep] = await Promise.all([
        p.waitForResponse((r) => /pointage-affichage\/badge/.test(r.url()), { timeout: 15000 }),
        (async () => { await p.keyboard.type(lu, { delay: 3 }); if (entree) { await p.keyboard.press('Enter'); } })()]);
      const corps = await rep.json();
      await p.waitForFunction(() => document.getElementById('pl-pfb-zone').getAttribute('data-etat') !== 'lu', null, { timeout: 10000 });
      const ecran = await p.evaluate(() => ({ etat: document.getElementById('pl-pfb-zone').getAttribute('data-etat'), titre: document.getElementById('pl-pfb-titre').textContent,
        texte: document.getElementById('pl-pfb-texte').textContent, saisie: document.getElementById('pl-pfb-saisie').value, focus: document.activeElement && document.activeElement.id,
        liste: Array.from(document.querySelectorAll('#pl-pfb-liste li')).map((li) => Array.from(li.children).map((c) => c.textContent).join('|')) }));
      affiche += ' ' + await p.evaluate(() => document.body.innerText);
      return { rep: corps, ...ecran };
    };
    const nomE = (k) => k + ' Essai ZZP11';

    /* E1 au code-barres : entree */
    const a = await scanner(NUM.E1);
    const lA = lignesE('E1');
    ok('E1, code-barres : « Entrée enregistrée à HH:MM pour E1 Essai ZZP11. »', a.etat === 'ok' && a.titre === 'Entrée enregistrée'
      && a.texte === 'Entrée enregistrée à ' + a.rep.heure + ' pour ' + nomE('E1') + '.', JSON.stringify(a));
    ok('E1 : une ligne en base, ENTREE, source BADGE, terminal « Page de connexion », sans auteur, motif « Badge numéro », heure = écran',
      lA.length === 1 && lA[0].slice(0, 6).join('|') === ['ENTREE', 'BADGE', 'Page de connexion', '-', 'Badge ' + NUM.E1, a.rep.heure].join('|'), JSON.stringify(lA));
    ok('Liste du poste : « heure | Entrée | nom »', a.liste[0] === a.rep.heure + '|Entrée|' + nomE('E1'), JSON.stringify(a.liste));
    ok('Après le passage : zone vidée, curseur dans la zone', a.saisie === '' && a.focus === 'pl-pfb-saisie', a.focus);

    /* rescan immediat : doublon */
    const d = await scanner(NUM.E1);
    ok('Rescan immédiat : « Déjà pointé », aucune ligne de plus', d.etat === 'refus' && d.titre === 'Déjà pointé' && /moins de deux minutes/.test(d.texte)
      && lignesE('E1').length === 1, d.titre + ' — ' + d.texte);

    /* 3 minutes plus tard (pointage recule), le QR de E1 : sortie */
    q(`UPDATE t_pointage SET horodatage = horodatage - INTERVAL 3 MINUTE WHERE employe_id = 'E2EP11-E1-${S}'`);
    const entreeE1 = lignesE('E1')[0][5];
    const s = await scanner(QR(SECRET));
    const lS = lignesE('E1');
    ok('E1, QR : « Sortie enregistrée », sens inverse du pointage précédent', s.etat === 'ok' && s.titre === 'Sortie enregistrée' && s.rep.sens === 'SORTIE'
      && s.texte === 'Sortie enregistrée à ' + s.rep.heure + ' pour ' + nomE('E1') + '.', JSON.stringify(s.rep));
    ok('E1 : deux lignes, ENTREE puis SORTIE, heure de sortie = écran', lS.length === 2 && lS[0][0] === 'ENTREE' && lS[1][0] === 'SORTIE' && lS[1][5] === s.rep.heure
      && lS[1][4] === 'Badge ' + NUM.E1, JSON.stringify(lS));
    ok('Liste du poste : la sortie en tête, l\'entrée dessous', s.liste[0] === s.rep.heure + '|Sortie|' + nomE('E1') && s.liste[1] === a.rep.heure + '|Entrée|' + nomE('E1'), JSON.stringify(s.liste));

    /* E5 : numero de la fiche, douchette en QWERTY, sans Entree */
    const lu5 = enQwerty(NUM.E5);
    const e5 = await scanner(lu5, false);
    const l5 = lignesE('E5');
    ok('E5, douchette en QWERTY (« ' + lu5 + ' »), sans Entrée : « Entrée enregistrée »', lu5 !== NUM.E5 && e5.etat === 'ok' && e5.rep.sens === 'ENTREE' && e5.rep.nom === nomE('E5'), JSON.stringify(e5.rep));
    ok('E5 : une ligne ENTREE, motif avec le numéro remis en ordre', l5.length === 1 && l5[0][0] === 'ENTREE' && l5[0][4] === 'Badge ' + NUM.E5, JSON.stringify(l5));

    /* refus, sans aucune ligne */
    for (const [k, quoi, lu] of [['E2', 'badge désactivé (numéro aussi dans la fiche)', NUM.E2], ['E3', 'employé inactif', NUM.E3], ['E4', 'badge expiré', NUM.E4],
      ['X', 'numéro inconnu', NUM.X], ['E1', 'QR de E1 avec un autre secret', QR(AUTRE_SECRET)]]) {
      const avant = q(`SELECT COUNT(*) FROM t_pointage WHERE employe_id IN (${EMP})`);
      const r = await scanner(lu);
      ok('Refus, ' + quoi + ' : « Pointage refusé », aucune ligne', r.etat === 'refus' && r.titre === 'Pointage refusé' && r.rep.success === false && r.rep.nonReconnu === true
        && q(`SELECT COUNT(*) FROM t_pointage WHERE employe_id IN (${EMP})`) === avant && r.focus === 'pl-pfb-saisie', r.titre + ' — ' + r.texte);
    }
    const illisible = await scanner('PRESTIGE-BADGE|1|' + NUM.E1);
    ok('QR coupé : « Lecture du badge illisible », aucune ligne', illisible.etat === 'refus' && illisible.rep.illisible === true && /illisible/.test(illisible.texte), illisible.texte);

    /* essais limites : le meme numero inconnu, 10 fois */
    let dernier = null;
    for (let i = 0; i < 10; i++) { dernier = await scanner(NUM.Y); }
    ok('Numéro inconnu 10 fois : « Trop d\'essais », attente annoncée', dernier.titre === 'Trop d’essais' && dernier.rep.attente > 0, dernier.titre + ' — ' + dernier.texte);
    q(`UPDATE t_pointage SET horodatage = horodatage - INTERVAL 3 MINUTE WHERE employe_id = 'E2EP11-E5-${S}'`);
    const e5b = await scanner(NUM.E5);
    ok('Après ce blocage, un autre badge pointe encore (le blocage vise le numéro) : E5 sortie', e5b.etat === 'ok' && e5b.rep.sens === 'SORTIE', JSON.stringify(e5b.rep));

    /* rapprochement avec la feuille de presence de l'ecran RH */
    const jour = lignesE('E1')[0][6];
    const p2 = await ctx.newPage();
    p2.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p2, ENV_E2E.LOGIN, 'e2etest');
    await p2.evaluate(() => testextjs.app.getController('App').onRedirectTo('rhmanager', {}));
    await p2.waitForFunction(() => Ext.ComponentQuery.query('rhmanager').length > 0, null, { timeout: 30000 });
    await p2.waitForTimeout(1500);
    await p2.evaluate(() => { const r = Ext.ComponentQuery.query('rhmanager')[0]; r.setActiveTab(r.down('#ongletPresence')); });
    await p2.waitForTimeout(1200);
    await p2.evaluate((j) => { const g = Ext.ComponentQuery.query('rhmanager #ongletPresence')[0]; g.down('#jourPresence').setValue(Ext.Date.parse(j, 'Y-m-d'));
      Ext.ComponentQuery.query('rhmanager')[0].chargerPresence(); }, jour);
    await p2.waitForTimeout(2500);
    const pres = await p2.evaluate(() => Ext.ComponentQuery.query('rhmanager #ongletPresence')[0].getStore().getRange().filter((r) => /ZZP11/.test(r.get('employe')))
      .map((r) => ({ employe: r.get('employe'), entree: r.get('entree'), sortie: r.get('sortie') })));
    const p1 = pres.find((x) => /E1 Essai|ZZP11 E1/.test(x.employe)), p5 = pres.find((x) => /E5 Essai|ZZP11 E5/.test(x.employe));
    const bE5 = lignesE('E5');
    ok('Feuille de présence (écran RH) : E1 entrée et sortie = base = écran de pointage', !!p1 && p1.entree === entreeE1 && p1.sortie === lS[1][5] && p1.sortie === s.rep.heure,
      JSON.stringify({ p1, base: lS.map((x) => x[0] + ' ' + x[5]), entreeE1 }));
    ok('Feuille de présence : E5 entrée et sortie = base', !!p5 && bE5.length === 2 && p5.entree === bE5[0][5] && p5.sortie === bE5[1][5], JSON.stringify({ p5, base: bE5 }));
    ok('Feuille de présence : aucun employé refusé (E2, E3, E4) n\'y pointe', !pres.some((x) => /E[234] Essai|ZZP11 E[234]/.test(x.employe) && (x.entree || x.sortie)), JSON.stringify(pres));

    /* parametre coupe : le serveur refuse */
    poserParam('0');
    const coupe = await p.evaluate(async (c) => (await fetch('../api/v1/pointage-affichage/badge', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contenu: c }) })).json(), NUM.E3);
    const ecrit = q(`SELECT COUNT(*) FROM t_pointage WHERE employe_id IN (${EMP})`);
    ok('KEY_RH_POINTAGE_BADGE = 0 : refus « désactivé », rien d\'écrit', coupe.success === false && /désactivé/.test(coupe.msg) && ecrit === '4', JSON.stringify(coupe));
    poserParam('1');

    /* bilan */
    ok('Bilan : exactement 4 pointages écrits (E1 entrée, sortie ; E5 entrée, sortie), tous source BADGE', Number(q('SELECT COUNT(*) FROM t_pointage')) - TOTAL_AVANT === 4
      && q(`SELECT COUNT(*) FROM t_pointage WHERE employe_id IN (${EMP}) AND source = 'BADGE' AND terminal = 'Page de connexion'`) === '4', q('SELECT COUNT(*) FROM t_pointage') + ' / ' + TOTAL_AVANT);
    ok('Bilan : fiches des employés et badges inchangés', fiches() === FICHES_AVANT);
    ok('Le contenu du QR (secret) n\'est jamais affiché', affiche.indexOf(SECRET.slice(0, 16)) < 0 && affiche.indexOf(AUTRE_SECRET.slice(0, 16)) < 0);
    await p.waitForTimeout(800);
    const ajout = fs.existsSync(LOG) ? fs.readFileSync(LOG).slice(tailleLog).toString('utf8') : '';
    ok('Journal du serveur : ni secret ni contenu du QR', ajout.indexOf(SECRET.slice(0, 16)) < 0 && ajout.indexOf(AUTRE_SECRET.slice(0, 16)) < 0 && ajout.indexOf('PRESTIGE-BADGE|') < 0,
      (ajout.match(/.*pointage par badge.*/g) || []).slice(0, 3).join(' | '));
    ok('Aucune erreur JavaScript, aucune fenêtre surgissante', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    nettoyer();
    poserParam(PARAM_AVANT);
    ok('Jeu d\'essai retiré, paramètre remis', q(`SELECT COUNT(*) FROM t_employe WHERE matricule LIKE 'E2EP11%'`) === '0' && Number(q('SELECT COUNT(*) FROM t_pointage')) === TOTAL_AVANT
      && q('SELECT ' + PARAM) === PARAM_AVANT);
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
