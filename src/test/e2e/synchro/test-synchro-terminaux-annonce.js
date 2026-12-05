/* SYNCHRONISATIONS DES TERMINAUX (05/12/2026), lot 2 : annonce de la file par le terminal et lectures du menu.
 * Par l'API, comme le telephone (session habituelle) :
 *  - POST v1/app-vente/synchronisation/etat : une ligne par terminal, relue en base champ par champ ; une seconde
 *    annonce REMPLACE la premiere (toujours une ligne) ; 0 en attente garde ; detail par type filtre (cles invalides,
 *    valeurs negatives ecartees) ; X-Officine d'une autre officine : memeOfficine false, garde tel quel ;
 *  - requetes invalides (ni appareil ni poste, enAttente absent, negatif, decimal, trop grand) : 400, rien d'ecrit ;
 *  - l'annonce n'est ni refusee ni journalisee comme une operation de la file, meme avec un X-Officine different ;
 *  - lectures du menu : terminaux = base (en attente, detail, autre officine), journal = base (total, compteurs) ;
 *  - sans session : lectures et annonce refusees.
 * Donnees retirees a la fin (lignes E2E-SYA*).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r\n/g, '\n').trim();
const qs = (s, d) => { try { return q(s); } catch (e) { return d; } };
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const OFFICINE = qs("SELECT COALESCE((SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_OFFICINE_IDENTIFIANT'), '')", '');
const E1 = 'e2ea0001'.repeat(8), E2 = 'e2ea0002'.repeat(8), POSTE = 'E2E-SYA tel', POSTE3 = 'E2E-SYA sans empreinte';
const AUTRE = 'abcdefabcdefabcdefabcdefabcdef99';
const nettoyer = () => { qs("DELETE FROM t_synchro_terminal_etat WHERE poste LIKE 'E2E-SYA%'", ''); qs("DELETE FROM t_synchro_terminal WHERE poste LIKE 'E2E-SYA%'", ''); };
const ligne = (terminal) => qs("SELECT CONCAT_WS('|', terminal, IFNULL(appareil, ''), IFNULL(poste, ''), IFNULL(utilisateur_id, ''), en_attente,"
  + " IFNULL(DATE_FORMAT(plus_ancienne, '%Y-%m-%d %H:%i:%s'), ''), IFNULL(par_type, ''), IFNULL(officine_annoncee, '')) FROM t_synchro_terminal_etat WHERE terminal = '" + terminal + "'", '');
const nbEtat = () => Number(qs("SELECT COUNT(*) FROM t_synchro_terminal_etat WHERE poste LIKE 'E2E-SYA%'", '-1'));
const deux = (n) => String(n).padStart(2, '0');
const local = (d) => d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate()) + 'T' + deux(d.getHours()) + ':' + deux(d.getMinutes()) + ':' + deux(d.getSeconds());

(async () => {
  nettoyer();
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext()).newPage();
  const anonyme = await (await b.newContext()).newPage();
  const appel = (page, methode, url, corps, h) => page.evaluate(async ([methode, url, corps, h]) => {
    const r = await fetch(url, { method: methode, headers: Object.assign({ 'Content-Type': 'application/json' }, h || {}), body: corps === undefined ? undefined : JSON.stringify(corps) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { j = null; }
    return { s: r.status, t, j };
  }, [methode, url, corps, h]);
  const annonce = (corps, h) => appel(p, 'POST', '../api/v1/app-vente/synchronisation/etat', corps, h);
  try {
    await p.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 }); await p.waitForLoadState('networkidle'); await p.waitForTimeout(1000);
    await anonyme.goto(URL + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });

    const journal0 = qs('SELECT COUNT(*) FROM t_synchro_terminal', '?');
    const ancienne = local(new Date(Date.now() - 3 * 3600000));
    const a1 = await annonce({ enAttente: 5, plusAncienne: ancienne, parType: { VENTE: 3, RETOUR_FRS: 2, 'mauvaise cle': 4, AJUSTEMENT: -1 } },
      { 'X-Appareil': E1, 'X-Poste': POSTE, 'X-Officine': OFFICINE });
    ok('Annonce : 200, même officine', a1.s === 200 && a1.j.success === true && a1.j.memeOfficine === true && a1.j.officine.id === OFFICINE, a1.t);
    const l1 = ligne(E1.slice(0, 12)).split('|'), d1 = (() => { try { return JSON.parse(l1[6]); } catch (e) { return null; } })();
    ok('… une ligne relue en base : appareil tronqué, poste, utilisateur, 5, plus ancienne, détail filtré, officine',
      [l1[0], l1[1], l1[2], l1[3], l1[4], l1[5], l1[7]].join('|') === [E1.slice(0, 12), E1.slice(0, 12), POSTE, USER, 5, ancienne.replace('T', ' '), OFFICINE].join('|')
      && !!d1 && Object.keys(d1).length === 2 && d1.VENTE === 3 && d1.RETOUR_FRS === 2, l1.join('|'));
    const a2 = await annonce({ enAttente: 0 }, { 'X-Appareil': E1, 'X-Poste': POSTE, 'X-Officine': OFFICINE });
    ok('Seconde annonce du même terminal : remplace (toujours une ligne), 0 en attente gardé, détail et plus ancienne effacés', a2.s === 200 && nbEtat() === 1
      && ligne(E1.slice(0, 12)) === [E1.slice(0, 12), E1.slice(0, 12), POSTE, USER, 0, '', '', OFFICINE].join('|'), ligne(E1.slice(0, 12)));
    const a3 = await annonce({ enAttente: 2, parType: { VENTE: 2 } }, { 'X-Appareil': E2, 'X-Poste': POSTE + ' 2', 'X-Officine': AUTRE });
    ok('Annonce d\'une file d\'une autre officine : 200, memeOfficine false, gardée telle quelle, non refusée', a3.s === 200 && a3.j.memeOfficine === false
      && ligne(E2.slice(0, 12)).split('|')[7] === AUTRE, a3.t);
    const a4 = await annonce({ enAttente: 1 }, { 'X-Poste': POSTE3 });
    ok('Sans empreinte : terminal reconnu par son poste', a4.s === 200 && ligne('poste:' + POSTE3).split('|')[4] === '1', ligne('poste:' + POSTE3));
    ok('L\'annonce n\'est jamais journalisée comme une opération de la file', qs('SELECT COUNT(*) FROM t_synchro_terminal', '!') === journal0);

    const avant = nbEtat();
    const invalides = [
      ['ni appareil ni poste', { enAttente: 1 }, {}],
      ['enAttente absent', {}, { 'X-Appareil': 'e2ea0003'.repeat(8) }],
      ['enAttente négatif', { enAttente: -1 }, { 'X-Appareil': 'e2ea0003'.repeat(8) }],
      ['enAttente décimal', { enAttente: 1.5 }, { 'X-Appareil': 'e2ea0003'.repeat(8) }],
      ['enAttente trop grand', { enAttente: 100001 }, { 'X-Appareil': 'e2ea0003'.repeat(8) }],
      ['enAttente en texte', { enAttente: '3' }, { 'X-Appareil': 'e2ea0003'.repeat(8) }]];
    for (const [n, c, h] of invalides) {
      const r = await annonce(c, h['X-Appareil'] ? Object.assign({ 'X-Poste': 'E2E-SYA invalide' }, h) : h);
      ok('Invalide (' + n + ') : 400 REQUETE_INVALIDE', r.s === 400 && r.j && r.j.code === 'REQUETE_INVALIDE', r.s + ' ' + r.t.slice(0, 120));
    }
    const apres = nbEtat(), e3 = qs("SELECT COUNT(*) FROM t_synchro_terminal_etat WHERE terminal = '" + 'e2ea0003'.repeat(8).slice(0, 12) + "'", '?');
    ok('… rien d\'écrit pour les annonces invalides', apres === avant && e3 === '0',
      avant + ' / ' + apres + ' / ' + e3 + ' / ' + qs("SELECT GROUP_CONCAT(CONCAT(terminal, ':', poste)) FROM t_synchro_terminal_etat WHERE poste LIKE 'E2E-SYA%'", '?'));

    /* lectures du menu */
    const t = await appel(p, 'GET', '../api/v1/synchro-terminaux/terminaux');
    const enBase = Number(qs('SELECT COALESCE(SUM(en_attente), 0) FROM t_synchro_terminal_etat', '-1'));
    const deE2 = t.j && t.j.data.find((x) => x.appareil === E2.slice(0, 12));
    ok('Lecture des terminaux : en attente total = base, officine et âge maximal annoncés', t.s === 200 && t.j.enAttente === enBase && t.j.officine.id === OFFICINE
      && typeof t.j.ageMaxHeures === 'number', t.t.slice(0, 200));
    ok('… terminal d\'une autre officine signalé, détail relu', !!deE2 && deE2.autreOfficine === true && deE2.enAttente === 2 && deE2.parType.VENTE === 2, JSON.stringify(deE2));
    /* une operation refusee (autre officine), pour que le journal du jour ait au moins une ligne */
    const refusee = await appel(p, 'POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: 'E2E-SYA', itemPu: 1, qte: 1, qteServie: 1, devis: false, prevente: true },
      { 'X-Officine': AUTRE, 'X-Poste': POSTE, 'X-Appareil': E1, 'X-Client-Ref': 'E2E-SYA-R1' });
    ok('Envoi d\'une autre officine : refusé (409), journalisé', refusee.s === 409 && qs("SELECT COUNT(*) FROM t_synchro_terminal WHERE client_ref = 'E2E-SYA-R1'", '?') === '1', refusee.s);
    const jour = local(new Date()).slice(0, 10);
    const j = await appel(p, 'GET', '../api/v1/synchro-terminaux/journal?du=' + jour + '&au=' + jour + '&limit=5');
    const totalBase = Number(qs('SELECT COUNT(*) FROM t_synchro_terminal WHERE recu_le >= CURDATE()', '-1'));
    const parRes = qs("SELECT IFNULL(GROUP_CONCAT(CONCAT(resultat, '=', n) ORDER BY resultat), '') FROM (SELECT resultat, COUNT(*) n FROM t_synchro_terminal WHERE recu_le >= CURDATE() GROUP BY resultat) x", '');
    const parResApi = j.j ? Object.keys(j.j.compteurs).filter((k) => j.j.compteurs[k] > 0).sort().map((k) => k + '=' + j.j.compteurs[k]).join(',') : '?';
    ok('Lecture du journal du jour : total et compteurs = base, 5 lignes au plus', j.s === 200 && j.j.total === totalBase && parResApi === (parRes || '') && j.j.data.length <= 5 && totalBase > 0,
      j.j ? j.j.total + ' / ' + totalBase + ' ; ' + parResApi + ' / ' + parRes : j.t);
    const mauvaise = await appel(p, 'GET', '../api/v1/synchro-terminaux/journal?du=2026-12-05&au=2026-11-01');
    ok('Période inversée : 400', mauvaise.s === 400, mauvaise.s);

    const sans1 = await appel(anonyme, 'GET', '../api/v1/synchro-terminaux/terminaux');
    const sans2 = await appel(anonyme, 'POST', '../api/v1/app-vente/synchronisation/etat', { enAttente: 1 }, { 'X-Poste': 'E2E-SYA anonyme' });
    ok('Sans session : lecture et annonce refusées, rien d\'écrit', !(sans1.j && sans1.j.success === true) && !(sans2.j && sans2.j.success === true)
      && qs("SELECT COUNT(*) FROM t_synchro_terminal_etat WHERE poste = 'E2E-SYA anonyme'", '?') === '0', sans1.s + ' ' + sans2.s);
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await b.close();
    nettoyer();
    ok('Données d\'essai retirées', nbEtat() === 0);
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
