/* J30-5 (journaux de la capitale du 30/11, 8 erreurs) : NullPointerException dans getAccount.
 * CAISSE5, 19:06-19:07 : la base refusait les connexions (« Host blocked », puis pool plein). getTRoleUser avalait
 * l'erreur et rendait null ; getAccount levait une NullPointerException ; user/account rendait 500 et l'ecran affichait
 * le texte brut de l'erreur dans une fenetre « Error Message ».
 *
 * Vrai serveur, vraie panne : le pool laborex_pool du domaine d'essai est pointe sur un port ferme (asadmin), puis remis.
 *  1. temoin, base joignable : user/account rend 200, nom et profil dans l'en-tete ;
 *  2. base injoignable, session ouverte : user/account rend 503 « indisponible » (et non 500) ;
 *  3. ecran : la page est rechargee pendant la panne, la base revient 8 s plus tard : aucune fenetre « Error Message »,
 *     l'en-tete finit par afficher le nom et le profil (l'ecran a reessaye) ;
 *  4. remise en etat : pool remis sur son port, user/account rend 200.
 * Aucune donnee ecrite (hors la session de connexion), donc pas de bilan en base.
 * Lancement seul (modifie le pool du domaine d'essai le temps du test) :
 *   node src/test/e2e/connexion/test-compte-base-injoignable-j30-5.js
 * Variables : ASADMIN (defaut D:/payara5/payara5/bin/asadmin.bat), ASADMIN_PORT (defaut 10048).
 */
const { execFileSync } = require('child_process');
const C = require('../audits/commun');
const { ok } = C;
const ASADMIN = process.env.ASADMIN || 'D:/payara5/payara5/bin/asadmin.bat';
const PORT_ADMIN = process.env.ASADMIN_PORT || '10048';
const CLE = 'resources.jdbc-connection-pool.laborex_pool.property.portNumber';

const asadmin = (...args) => execFileSync(ASADMIN, ['--port', PORT_ADMIN, ...args], { encoding: 'utf8', shell: true });
const portActuel = () => (asadmin('get', CLE).match(/portNumber=(\d+)/) || [])[1];
const pointerPool = (port) => { asadmin('set', CLE + '=' + port); asadmin('flush-connection-pool', 'laborex_pool'); };

const compte = (p) => p.evaluate(async () => { const r = await fetch('../api/v1/user/account'); const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch (e) { /* texte brut */ } return { http: r.status, json: j, brut: j ? '' : t.slice(0, 120) }; });
const entete = (p) => p.evaluate(() => ({ nom: (document.getElementById('hdr-user-name') || {}).textContent || '',
  role: (document.getElementById('hdr-user-role') || {}).textContent || '' }));
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((m) => m.isVisible())
  .map((m) => (m.title || '') + ' : ' + ((m.msg && m.msg.getEl && m.msg.getEl() ? m.msg.getEl().dom.textContent : '') || '').slice(0, 80)));

(async () => {
  const portOrigine = portActuel();
  let sess = null;
  try {
    ok('Précondition : port du pool lu', !!portOrigine, portOrigine);
    sess = await C.connecter();
    const { p } = sess;
    await p.waitForTimeout(3000);

    /* ---- 1. temoin ---- */
    const t = await compte(p);
    const e0 = await entete(p);
    ok('Témoin : user/account rend 200 avec le compte', t.http === 200 && t.json && t.json.accountInfo && !!t.json.accountInfo.lg_USER_ID, t.http);
    ok('Témoin : nom et profil dans l\'en-tête', e0.nom.trim().length > 0 && e0.role.trim().length > 0, JSON.stringify(e0));

    /* ---- 2. base injoignable ---- */
    pointerPool(3399);
    const panne = await compte(p);
    ok('Base injoignable : user/account rend 503 « indisponible », pas 500', panne.http === 503 && panne.json && panne.json.indisponible === true,
      panne.http + ' ' + (panne.json ? JSON.stringify(panne.json) : panne.brut));

    /* ---- 3. ecran recharge pendant la panne, base revenue 8 s plus tard ---- */
    const appels = [];
    p.on('response', (r) => { if (/\/api\/v1\/user\/account(\?|$)/.test(r.url())) { appels.push(r.status()); } });
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(8000);
    const pendant = await fenetres(p);
    pointerPool(portOrigine);
    await p.waitForFunction(() => ((document.getElementById('hdr-user-name') || {}).textContent || '').trim().length > 0, null, { timeout: 40000 }).catch(() => {});
    await p.waitForTimeout(1500);
    const e1 = await entete(p);
    const apres = await fenetres(p);
    ok('Écran : aucune fenêtre « Error Message » pendant la panne', !pendant.concat(apres).some((m) => /Error Message/i.test(m)), JSON.stringify(pendant.concat(apres)));
    ok('Écran : l\'écran a réessayé (503 puis 200)', appels.includes(503) && appels[appels.length - 1] === 200, appels.join(','));
    ok('Écran : nom et profil affichés une fois la base revenue, identiques au témoin', e1.nom === e0.nom && e1.role === e0.role, JSON.stringify(e1) + ' / ' + JSON.stringify(e0));
    ok('Écran : aucune erreur JavaScript liée au compte', !sess.erreurs.some((e) => /accountInfo|xtypeload/.test(e)), sess.erreurs.join(' | ').slice(0, 300));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (portOrigine && portActuel() !== portOrigine) { pointerPool(portOrigine); }
    if (sess) { await sess.b.close().catch(() => {}); }
    /* ---- 4. remise en etat ---- */
    let fin = null;
    try {
      const s2 = await C.connecter();
      fin = await compte(s2.p);
      await s2.b.close();
    } catch (e) { fin = { http: 'erreur ' + e.message }; }
    ok('Remise en état : pool sur son port, user/account rend 200', portActuel() === portOrigine && fin.http === 200, portActuel() + ' ' + fin.http);
    process.exit(C.bilan() ? 1 : 0);
  }
})();
