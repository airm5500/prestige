/* Deconnexion lente ou sans reponse (journal support du 28/11, capitale, J28-8).
 *
 * Signale par l'officine : sur les postes clients, la deconnexion tarde parfois jusqu'a la fenetre « Le serveur ne
 * répond pas : la déconnexion n'a pas été faite ». Cause : coupures du reseau local (J28-1), la demande restait sans
 * reponse jusqu'au delai d'ExtJS (30 s). Correctif (Header.js) : attente montree sur le bouton rond, demande refaite
 * une fois apres 15 s sans reponse, echec porte par le bouton (cliquable pour recommencer, aucune fenetre), et une note
 * envoyee au journal support (module DECONNEXION) pour mesurer ces lenteurs.
 *
 * Chemin reel : formulaire de connexion, clic sur le bouton rond, « Se déconnecter » dans la boite, le reseau etant
 * simule par l'interception de POST /api/v1/user/logout (le serveur, lui, est reel).
 *  A. premiere demande sans reponse (retenue au-dela de 15 s), seconde transmise au serveur : deconnexion faite, aucune
 *     fenetre, session fermee en base (DECONNEXION) ; note gardee sur le poste, envoyee a la connexion suivante
 *     (« Déconnexion lente », une occurrence de plus) puis effacee du poste.
 *  B. les deux demandes refusees : echec lisible sur le bouton, aucune fenetre, on reste connecte (session ouverte en
 *     base), deux demandes exactement ; note envoyee tout de suite (« Déconnexion sans réponse », une de plus). Clic sur
 *     l'echec, reseau revenu : deconnexion faite, session fermee.
 *  C. deconnexion normale : une demande, aucune note, aucun envoi au journal.
 * Rapprochement : detail envoye au journal = tentatives vues par le reseau (nombre, statuts) ; sessions fermees en base
 * = deconnexions faites a l'ecran. Bilan : exactement les envois attendus par message, ni plus ni moins ; journal
 * support remis en l'etat a la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion } = require('../outils/vues');
const JD = require('../outils/journal-deconnexion');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' });
const q = (s) => sql(s).replace(/\r?\n$/, '');
const exec = (s) => { sql(s); };
const CLE = 'prestige.deconnexion.notes';
const LENTE = 'Déconnexion lente (> 5 s)';
const SANS = 'Déconnexion sans réponse du serveur';

(async () => {
  const releve = JD.releve(q);
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  const userId = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN_SUPPORT + "'");
  const fermees = () => Number(q("SELECT COUNT(*) FROM t_session_utilisateur WHERE lg_USER_ID = '" + userId
    + "' AND fin_par = 'DECONNEXION' AND fin >= '" + releve.debut + "'"));
  const ouvertes = () => Number(q("SELECT COUNT(*) FROM t_session_utilisateur WHERE lg_USER_ID = '" + userId + "' AND fin IS NULL"));
  const notes = () => p.evaluate((k) => JSON.parse(window.localStorage.getItem(k) || '[]'), CLE).catch(() => null);
  const fenetres = () => p.locator('.x-message-box').filter({ visible: true }).count();
  const envoisJournal = [];
  p.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/api/v1/support/events')) {
    try { const c = JSON.parse(r.postData() || '{}'); if (c.module === 'DECONNEXION') { envoisJournal.push(c); } } catch (e) { /* autre envoi */ } } });
  /* interception de la deconnexion : chaque demande appelle la regle du moment */
  let regle = (route) => route.continue();
  const demandes = [];
  await p.route('**/api/v1/user/logout', async (route) => { demandes.push(Date.now()); try { await regle(route, demandes.length); } catch (e) { /* demande abandonnee par le navigateur */ } });
  const seDeconnecter = async () => {
    await p.click('.hdr-logout');
    const bouton = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'Se déconnecter' }).first();
    await bouton.waitFor({ timeout: 10000 });
    await bouton.click();
  };
  const versConnexion = () => p.waitForURL(/index\.jsp\?content=panelInfos\.jsp&lng=fr&action=logout/, { timeout: 45000 }).then(() => true).catch(() => false);
  try {
    /* ---- A : premiere demande sans reponse, seconde transmise ---- */
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    const fA = fermees();
    demandes.length = 0;
    regle = (route, n) => (n === 1 ? new Promise((r) => setTimeout(r, 20000)).then(() => route.abort('timedout')) : route.continue());
    const t0 = Date.now();
    await seDeconnecter();
    await p.waitForFunction(() => { const e = document.getElementById('hdr-logout-etat'); return e && /Déconnexion/.test(e.textContent); }, null, { timeout: 5000 }).catch(() => {});
    const attente = await p.evaluate(() => { const e = document.getElementById('hdr-logout-etat');
      return { texte: e ? e.textContent : '', roue: !!document.querySelector('#hdr-logout-btn .fa-spin') }; }).catch(() => ({}));
    ok('A : attente montrée sur le bouton (roue et « Déconnexion… »)', attente.roue && /^Déconnexion…$/.test(attente.texte), JSON.stringify(attente));
    await p.waitForFunction(() => { const e = document.getElementById('hdr-logout-etat'); return e && /nouvel essai/.test(e.textContent); }, null, { timeout: 25000 }).catch(() => {});
    const fenetreA = await fenetres();
    const partiA = await versConnexion();
    const dureeA = Date.now() - t0;
    ok('A : seconde demande après 15 s sans réponse, puis écran de connexion, sans fenêtre', partiA && demandes.length === 2 && fenetreA === 0
      && demandes[1] - demandes[0] >= 15000 && demandes[1] - demandes[0] < 22000, JSON.stringify({ partiA, n: demandes.length, ecart: demandes[1] - demandes[0], fenetreA, dureeA }));
    ok('A : session fermée en base (DECONNEXION), une seule', fermees() === fA + 1, fA + ' -> ' + fermees());
    const nA = await notes();
    ok('A : note gardée sur le poste (faite, 2 tentatives, durée > 15 s)', nA && nA.length === 1 && nA[0].resultat === 'faite'
      && nA[0].essais.length === 2 && nA[0].essais[0].delaiDepasse === true && nA[0].essais[1].statut === 200 && nA[0].dureeMs >= 15000, JSON.stringify(nA));
    ok('A : rien envoyé au journal avant la connexion suivante', envoisJournal.length === 0, envoisJournal.length);

    regle = (route) => route.continue();
    const envoiA = p.waitForResponse((r) => r.url().includes('/api/v1/support/events') && r.request().method() === 'POST', { timeout: 30000 }).catch(() => null);
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    const rA = await envoiA;
    await p.waitForTimeout(1500);
    const corpsA = envoisJournal[0] || {};
    ok('A : note envoyée à la connexion suivante, acceptée, effacée du poste', rA && rA.status() === 200 && envoisJournal.length === 1
      && corpsA.messageCourt === LENTE && (await notes()).length === 0, JSON.stringify({ statut: rA && rA.status(), envois: envoisJournal.length, corpsA }));
    ok('Rapprochement A : détail envoyé = tentatives vues par le réseau (2 : sans réponse puis HTTP 200)',
      /Tentatives : 1 : \d+ ms, sans réponse \(délai dépassé\) ; 2 : \d+ ms, HTTP 200$/.test(corpsA.stack || '') && /Résultat : déconnexion faite/.test(corpsA.stack || ''), corpsA.stack);
    ok('A : aucun texte saisi ni nom dans la note (heure, durées, statuts)', !/e2e|@/.test(JSON.stringify(corpsA)), JSON.stringify(corpsA));
    ok('Bilan A : journal support, une occurrence de plus pour « Déconnexion lente »', JSON.stringify(JD.envoisDepuis(q, releve)) === JSON.stringify({ [LENTE]: 1 }), JSON.stringify(JD.envoisDepuis(q, releve)));

    /* ---- B : les deux demandes refusees ---- */
    envoisJournal.length = 0; demandes.length = 0;
    const fB = fermees(), oB = ouvertes();
    regle = (route) => route.abort('connectionrefused');
    const envoiB = p.waitForResponse((r) => r.url().includes('/api/v1/support/events') && r.request().method() === 'POST', { timeout: 30000 }).catch(() => null);
    await seDeconnecter();
    await p.locator('#hdr-logout-etat.echec').waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
    const texteB = await p.locator('#hdr-logout-etat').innerText().catch(() => '');
    const rB = await envoiB;
    await p.waitForTimeout(1000);
    ok('B : échec lisible sur le bouton, sans fenêtre, on reste connecté', /ne répond pas.*Cliquer pour réessayer/.test(texteB) && await fenetres() === 0
      && /\/general\//.test(p.url()), JSON.stringify({ texteB, url: p.url() }));
    ok('B : deux demandes exactement, la seconde après la pause', demandes.length === 2 && demandes[1] - demandes[0] >= 1800, JSON.stringify(demandes.map((d) => d - demandes[0])));
    ok('B : session toujours ouverte en base', fermees() === fB && ouvertes() === oB, fB + '/' + oB + ' -> ' + fermees() + '/' + ouvertes());
    const corpsB = envoisJournal[0] || {};
    ok('B : note envoyée tout de suite, acceptée, effacée du poste', rB && rB.status() === 200 && envoisJournal.length === 1 && corpsB.messageCourt === SANS
      && (await notes()).length === 0, JSON.stringify({ statut: rB && rB.status(), envois: envoisJournal.length, corpsB }));
    ok('Rapprochement B : détail envoyé = 2 tentatives sans réponse (liaison coupée)',
      /Tentatives : 1 : \d+ ms, sans réponse \(liaison coupée\) ; 2 : \d+ ms, sans réponse \(liaison coupée\)$/.test(corpsB.stack || '') && /déconnexion non faite/.test(corpsB.stack || ''), corpsB.stack);
    /* reseau revenu : un clic sur l'echec recommence */
    regle = (route) => route.continue(); demandes.length = 0; envoisJournal.length = 0;
    await p.click('#hdr-logout-etat');
    const partiB = await versConnexion();
    ok('B : clic sur l\'échec, réseau revenu : une demande, écran de connexion, session fermée', partiB && demandes.length === 1 && fermees() === fB + 1, JSON.stringify({ partiB, n: demandes.length, f: fermees() }));
    ok('B : déconnexion rapide après le clic : aucune note', ((await notes()) || []).length === 0, JSON.stringify(await notes()));

    /* ---- C : deconnexion normale ---- */
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    await p.waitForTimeout(4000);
    demandes.length = 0; envoisJournal.length = 0;
    const fC = fermees();
    await seDeconnecter();
    const partiC = await versConnexion();
    ok('C : deconnexion normale : une demande, écran de connexion, session fermée', partiC && demandes.length === 1 && fermees() === fC + 1, JSON.stringify({ partiC, n: demandes.length }));
    ok('C : aucune note, aucun envoi au journal', ((await notes()) || []).length === 0 && envoisJournal.length === 0, JSON.stringify({ notes: await notes(), envois: envoisJournal.length }));
    ok('Bilan : journal support, exactement 1 « lente » et 1 « sans réponse »', JSON.stringify(JD.envoisDepuis(q, releve)) === JSON.stringify({ [LENTE]: 1, [SANS]: 1 })
      || JSON.stringify(JD.envoisDepuis(q, releve)) === JSON.stringify({ [SANS]: 1, [LENTE]: 1 }), JSON.stringify(JD.envoisDepuis(q, releve)));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    ok('Nettoyage : journal support des déconnexions remis en état', JD.remettre(q, exec, releve));
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
