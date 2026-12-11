/* CLOCHE DE L'EN-TETE : MEME COMPTE, MEMES NOTIFICATIONS SUR TOUS LES POSTES (question du 11/12 : « peut-il arriver
 * que la cloche affiche des notifs sur certains postes et d'autres non ? »).
 *
 * Meme compte (celui du test), plusieurs « postes » (contextes de navigateur), par les gestes de l'utilisateur
 * (connexion, clic sur la cloche) :
 *  - poste de reference : categories demandees au serveur une fois le menu charge, chiffre de la cloche ;
 *  - poste lent (menu de navigation servi 5 s plus tard) : la premiere demande des compteurs porte deja sur les memes
 *    categories, et la cloche montre le meme chiffre peu apres l'arrivee du menu (sans attendre le cycle de 60 s) ;
 *  - reseau instable (premier appel des compteurs coupe) : meme chiffre que la reference ;
 *  - page ouverte la veille puis restee ouverte (horloge du poste avancee jusqu'a aujourd'hui), et poste a la date
 *    fausse (40 jours de retard) : la liste des avoirs du panneau porte sur la meme periode que le chiffre (celle du
 *    serveur : du meme jour du mois precedent + 1 jour a aujourd'hui).
 * Rapprochement : categories et chiffre identiques d'un poste a l'autre ; periode du panneau = periode du serveur.
 * Bilan : lecture seule (aucune preference de la cloche ecrite).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const prefsCloche = () => q(`SELECT IFNULL(MD5(GROUP_CONCAT(p.txt_VALEUR)), '-') FROM t_preference_utilisateur p JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID
  WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}' AND p.str_CLE = 'cloche'`);
const ID_AVOIR = 'ZZE2E-CLOCHE-AV-' + Date.now();
const cles = (u) => (new URL(u).searchParams.get('cles') || '').split(',').filter(Boolean).sort().join(',');
/* chiffre affiche par la cloche et total exact derriere (« 99+ » masquerait un ecart) */
const badge = (p) => p.evaluate(() => { const b = document.getElementById('notif-badge'); let t = 0;
  Object.values(PrestigeNotif.getCache()).forEach((v) => { t += v.total || 0; });
  return (b && b.style.display !== 'none' ? b.textContent : '0') + ' (' + t + ')'; });
const menuCharge = (p) => p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return !!(n && n.getStore && n.getStore()._menuCharge); });

/* un poste : contexte neuf, options de reseau ; rend la page et la liste des demandes de compteurs (instant, cles) */
async function poste(b, opts) {
  const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  const p = await ctx.newPage();
  const demandes = [], t0 = Date.now();
  if (opts.horloge) { await p.clock.install({ time: opts.horloge }); }
  if (opts.menuLent) {
    await p.route('**/api/v1/menu-navigation**', async (r) => { await new Promise((ok2) => setTimeout(ok2, opts.menuLent)); r.continue(); });
  }
  let coupes = 0;
  const etat = {};
  await p.route('**/api/v1/notifications-centre/compteurs**', (r) => {
    demandes.push({ t: Date.now() - t0, cles: cles(r.request().url()) });
    if (opts.couper && coupes < opts.couper) { coupes++; r.abort(); return; }
    /* premiere demande retenue jusqu'a ce que le test la libere (clic avant la premiere reponse) */
    if (opts.retenirPremiere && !etat.retenue) { etat.retenue = r; return; }
    /* serveur des compteurs muet : aucune demande ne recoit de reponse */
    if (opts.compteursMuets) { (etat.muettes = etat.muettes || []).push(r); return; }
    r.continue();
  });
  /* premiere reponse des compteurs, attendue des avant la connexion (elle peut arriver pendant) */
  const premiereReponse = p.waitForResponse((r) => /notifications-centre\/compteurs/.test(r.url()), { timeout: 90000 }).catch(() => null);
  await connexion(p, ENV_E2E.LOGIN, 'e2etest');
  return { p, ctx, demandes, premiereReponse, etat };
}

(async () => {
  const avant = prefsCloche();
  const b = await ENV_E2E.lancer(chromium);
  try {
    /* ---------- reference ---------- */
    const R = await poste(b, {});
    await R.p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore()._menuCharge; }, null, { timeout: 60000 });
    await R.p.evaluate(() => refreshNotificationBadge());
    await R.p.waitForTimeout(4000);
    const clesRef = R.demandes[R.demandes.length - 1].cles, badgeRef = await badge(R.p);
    ok('Référence : catégories demandées une fois le menu chargé, chiffre de la cloche', clesRef.length > 0, clesRef + ' -> ' + badgeRef);

    /* ---------- poste lent : menu servi 5 s plus tard ---------- */
    const L = await poste(b, { menuLent: 5000 });
    await L.p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore()._menuCharge; }, null, { timeout: 60000 });
    for (let i = 0; i < 100 && !L.demandes.length; i++) { await L.p.waitForTimeout(100); }
    const premiere = L.demandes[0] ? L.demandes[0].cles : '(aucune)';
    await L.p.waitForTimeout(6000);
    const badgeL = await badge(L.p);
    ok('Poste lent : la première demande des compteurs porte sur les mêmes catégories que la référence', premiere === clesRef, premiere + ' / ' + clesRef);
    ok('Poste lent : 6 s après l\'arrivée du menu, la cloche montre le même chiffre que la référence', badgeL === badgeRef,
      badgeL + ' / ' + badgeRef + ' ' + JSON.stringify(L.demandes));

    /* ---------- reseau instable : premier appel des compteurs coupe ---------- */
    const I = await poste(b, { couper: 1 });
    await I.p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore()._menuCharge; }, null, { timeout: 60000 });
    await I.p.waitForTimeout(8000);
    const badgeI = await badge(I.p);
    ok('Réseau instable (premier appel des compteurs coupé) : même chiffre que la référence', badgeI === badgeRef, badgeI + ' / ' + badgeRef);

    /* ---------- periode des avoirs du panneau ---------- */
    const [fin, debut] = q("SELECT CURDATE(), DATE_ADD(DATE_SUB(CURDATE(), INTERVAL 1 MONTH), INTERVAL 1 DAY)").split('\t');
    const periodePanneau = async (P) => {
      const attente = P.p.waitForRequest((r) => /ventestats\?onlyAvoir=true/.test(r.url()), { timeout: 60000 });
      await P.p.click('#notif-bell .hdr-bell');
      const u = new URL((await attente).url());
      return u.searchParams.get('dtStart') + ' .. ' + u.searchParams.get('dtEnd');
    };
    /* page ouverte la veille a 18 h, restee ouverte jusqu'a maintenant */
    const hier = new Date(Date.now() - 86400000); hier.setHours(18, 0, 0, 0);
    const V = await poste(b, { horloge: hier });
    await V.p.clock.setSystemTime(new Date());
    await V.p.waitForTimeout(1500);
    const pV = await periodePanneau(V);
    ok('Page ouverte la veille, restée ouverte : la liste des avoirs du panneau porte sur la période du serveur', pV === debut + ' .. ' + fin, pV + ' / ' + debut + ' .. ' + fin);
    /* poste a la date fausse (40 jours de retard) */
    const F = await poste(b, { horloge: new Date(Date.now() - 40 * 86400000) });
    const pF = await periodePanneau(F);
    ok('Poste à la date fausse (40 jours de retard) : la liste des avoirs porte sur la période du serveur', pF === debut + ' .. ' + fin, pF + ' / ' + debut + ' .. ' + fin);
    /* A (retour Codex 6) : clic sur la cloche avant la premiere reponse des compteurs, poste a la date fausse */
    const A = await poste(b, { horloge: new Date(Date.now() - 40 * 86400000), retenirPremiere: true });
    const repondu = await A.p.evaluate(() => !!(PrestigeNotif.periodeServeur && PrestigeNotif.periodeServeur()));
    const pA = await periodePanneau(A);
    if (A.etat.retenue) { await A.etat.retenue.continue().catch(() => {}); }
    ok('Clic sur la cloche avant la première réponse des compteurs (poste à la date fausse) : période du serveur', !repondu && pA === debut + ' .. ' + fin, 'deja repondu=' + repondu + ' ' + pA + ' / ' + debut + ' .. ' + fin);

    /* Codex 7 : route des compteurs muette (serveur bloque) : le panneau s'ouvre quand meme vite, comme avant */
    const M = await poste(b, { compteursMuets: true });
    await M.p.waitForTimeout(2000);
    const tm0 = Date.now();
    await M.p.click('#notif-bell .hdr-bell');
    const ouvert = await M.p.waitForSelector('#notif-center-win', { state: 'visible', timeout: 40000 }).then(() => true).catch(() => false);
    const dm = Date.now() - tm0;
    ok('Compteurs sans réponse : le panneau de la cloche s\'ouvre en moins de 8 s', ouvert && dm < 8000, (ouvert ? 'ouvert' : 'jamais ouvert') + ' en ' + dm + ' ms');
    for (const r of (M.etat.muettes || [])) { await r.abort().catch(() => {}); }
    await M.ctx.close();

    /* E (retour Codex 6) : nombre des avoirs de la cloche = total de la liste du panneau, y compris avec une vente en
       avoir ANNULEE (la liste l'exclut depuis le 22/11). Vente d'essai marquee ZZE2E, retiree a la fin. */
    const avoirsPoste = async () => {
      const P = await poste(b, {});
      const rc = await P.premiereReponse;
      const compteur = (await rc.json()).compteurs.avoirs;
      const rl = P.p.waitForResponse((r) => /ventestats\?onlyAvoir=true/.test(r.url()), { timeout: 60000 });
      await P.p.click('#notif-bell .hdr-bell');
      const liste = (await (await rl).json()).total;
      await P.ctx.close();
      return { compteur, liste };
    };
    const e0 = await avoirsPoste();
    ok('Avoirs : chiffre de la cloche = total de la liste du panneau', Number(e0.compteur) === Number(e0.liste), JSON.stringify(e0));
    q(`INSERT INTO t_preenregistrement (lg_PREENREGISTREMENT_ID, str_REF, str_STATUT, b_IS_AVOIR, b_IS_CANCEL, dt_CREATED, dt_UPDATED, lg_USER_ID)
       VALUES ('${ID_AVOIR}', 'ZZE2E-AV-ANNULE', 'is_Closed', 1, 1, NOW(), NOW(), (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'))`);
    const e1 = await avoirsPoste();
    ok('Vente en avoir annulée : le chiffre de la cloche ne bouge pas et reste égal à la liste', Number(e1.compteur) === Number(e0.compteur) && Number(e1.compteur) === Number(e1.liste),
      JSON.stringify(e0) + ' -> ' + JSON.stringify(e1));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    q(`DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${ID_AVOIR}'`);
    const reste = q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${ID_AVOIR}'`);
    ok('Bilan : préférences de la cloche inchangées (lecture seule), vente d\'essai retirée', prefsCloche() === avant
      && reste === '0', prefsCloche() + ' / ' + avant + ' ; vente d\'essai restante : ' + JSON.stringify(reste));
    const r = res.filter((x) => x.c).length;
    console.log(`${r}/${res.length} PASS`);
    process.exit(r === res.length ? 0 : 1);
  }
})();
