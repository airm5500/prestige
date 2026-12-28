/* BULLE DU TABLEAU DE BORD SUR L'ACCUEIL (METRO) - demande du 11/12, proposition 2 retenue : « la 2, qui ouvre le
 * tableau auquel l'utilisateur a droit mais avec la pastille d'alertes avec son nombre » ; « cela ne doit pas deranger
 * le metro pour ceux qui ont assez de menu » ; « elle doit etre animee grossissante et retrecissante ».
 *
 * Par les gestes de l'utilisateur (connexion, logo de l'en-tete pour le Metro, clic sur la bulle), trois profils :
 *  A. compte du test (administrateur : tableau de bord de l'accueil) : la bulle montre le CA du jour et ouvre
 *     « Tableau de bord » ;
 *  B. compte d'essai au role « Commande/Stock » (droit P_CEC_TDB_COMMANDE, sans le tableau de l'accueil) : achats du
 *     jour, ouvre « Tableau de bord commande » ;
 *  C. compte d'essai au role « Vendeur » (aucun des deux) : pas de bulle.
 * Rapprochement : chiffre de la bulle = tuile du tableau ouvert (CA du jour, achats TTC) ; pastille = nombre de lignes
 * de la carte « Alertes » du tableau ouvert dont le nombre n'est pas nul.
 * Ergonomie a 1280x600, 1366x768 et 1920x1080 : bulle visible et entiere, jamais sur une tuile (aucun recouvrement),
 * c'est elle qui recoit le clic, elle grossit et retrecit (deux mesures differentes), agrandie au survol ; cachee
 * dans un menu ouvert, de retour a l'accueil (Echap).
 * Bilan : preferences de l'utilisateur inchangees (la bulle ne fait que lire) ; comptes d'essai retires.
 * Lancement seul : node src/test/e2e/retours/test-bulle-tableau-bord-1112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const TAILLES = [[1280, 600], [1366, 768], [1920, 1080]];
const COMPTES = [
  { id: 'E2E-BULLE-CMD', login: 'e2e-bulle-cmd', mdp: 'E2e-Bulle-7', role: 'Commande/Stock' },
  { id: 'E2E-BULLE-VDR', login: 'e2e-bulle-vdr', mdp: 'E2e-Bulle-7', role: 'Vendeur' }
];
const IDS = COMPTES.map((c) => `'${c.id}'`).join(',');
const nettoyer = () => q(`DELETE FROM t_role_user WHERE lg_USER_ID IN (${IDS}); DELETE FROM t_event_log WHERE lg_USER_ID IN (${IDS});
  DELETE FROM t_session_utilisateur WHERE lg_USER_ID IN (${IDS}); DELETE FROM t_preference_utilisateur WHERE lg_USER_ID IN (${IDS});
  DELETE FROM t_user WHERE lg_USER_ID IN (${IDS})`);
const prefs = () => q(`SELECT GROUP_CONCAT(CONCAT(p.lg_USER_ID, ':', p.str_CLE, ':', MD5(p.txt_VALEUR)) ORDER BY p.lg_USER_ID, p.str_CLE) FROM t_preference_utilisateur p
  JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}'`);
const nombre = (t) => parseInt(String(t || '').replace(/[^\d-]/g, ''), 10) || 0;

async function metro(p) {
  await p.click('.hdr-brand');
  await p.waitForFunction(() => document.querySelectorAll('#mainmenumanager .prestige-metro .mt-tuile').length > 0, null, { timeout: 60000 });
  await p.waitForTimeout(1200);
}
const bulle = (p) => p.evaluate(() => {
  const b = document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)');
  if (!b) { return null; }
  const r = b.getBoundingClientRect(), m = b.closest('.prestige-metro').getBoundingClientRect();
  const recouvre = Array.from(document.querySelectorAll('.prestige-metro .mt-tuile')).filter((t) => { const x = t.getBoundingClientRect();
    return !(x.right <= r.left || x.left >= r.right || x.bottom <= r.top || x.top >= r.bottom); }).map((t) => t.getAttribute('aria-label') || t.textContent.trim().slice(0, 20));
  const dessus = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const p = b.querySelector('.mt-bulle-pastille');
  return { cachee: b.classList.contains('mt-bulle-cachee') || r.width === 0, pilule: b.classList.contains('mt-bulle-pilule'), attente: b.classList.contains('mt-bulle-attente'),
    composant: b.getAttribute('data-composant'), valeur: b.getAttribute('data-valeur'), alertes: b.getAttribute('data-alertes'),
    texte: b.querySelector('.mt-bulle-v').textContent, legende: b.querySelector('.mt-bulle-t').textContent, pastille: p ? p.textContent : null,
    entiere: r.left >= m.left && r.right <= m.right && r.top >= m.top && r.bottom <= m.bottom && r.bottom <= window.innerHeight && r.right <= window.innerWidth,
    recouvre, libre: !!dessus && b.contains(dessus), anim: getComputedStyle(b).animationName, l: Math.round(r.width), h: Math.round(r.height) };
});
const echelle = (p) => p.evaluate(() => { const m = getComputedStyle(document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)')).transform; const v = m.match(/matrix\(([^,]+)/); return v ? Math.round(parseFloat(v[1]) * 1000) / 1000 : 1; });

/* ergonomie et animation de la bulle a chaque taille ; rend l'etat a la derniere taille */
async function ergonomie(p, nom) {
  let e = null;
  for (const [w, h] of TAILLES) {
    await p.setViewportSize({ width: w, height: h });
    await p.waitForTimeout(1500);
    await p.waitForFunction(() => Array.from(document.querySelectorAll('.prestige-metro .mt-tuile')).every((t) => t.classList.contains('mt-posee')), null, { timeout: 20000 });
    await p.waitForFunction(() => { const b = document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)'); return b && !b.classList.contains('mt-bulle-attente'); }, null, { timeout: 60000 });
    e = await bulle(p);
    const t = `${nom} [${w}x${h}]`;
    ok(`${t} Bulle visible et entière, ${e && e.pilule ? 'en pilule dans l\'en-tête' : 'dans la marge gauche'}, sur aucune tuile, c'est elle qui reçoit le clic`,
      e && !e.cachee && e.entiere && e.recouvre.length === 0 && e.libre, JSON.stringify(e));
    /* grossit et retrecit : plusieurs mesures de l'echelle pendant un cycle */
    const ech = [];
    for (let i = 0; i < 8; i++) { ech.push(await echelle(p)); await p.waitForTimeout(300); }
    ok(`${t} Animée : elle grossit et rétrécit (échelles ${Math.min(...ech)} à ${Math.max(...ech)})`, e.anim === 'mt-bulle-souffle' && Math.max(...ech) - Math.min(...ech) >= 0.05, ech.join(','));
    const r = await p.evaluate(() => { const x = document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)').getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
    await p.mouse.move(r.x, r.y);
    await p.waitForTimeout(500);
    const survol = await echelle(p);
    ok(`${t} Au survol : agrandie et immobile`, survol >= 1.1, survol);
    await p.mouse.move(5, h - 5);
  }
  return e;
}

/* clic reel sur la bulle, attente du tableau ouvert ; rend le chiffre de la tuile et les lignes d'alertes non nulles */
async function ouvrirParLaBulle(p, xtype, tuile) {
  const r = await p.evaluate(() => { const x = document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)').getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; });
  await p.mouse.click(r.x, r.y);
  await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true) && c.body && c.body.dom.querySelector('[data-corps="alertes"] table')), xtype, { timeout: 120000 });
  await p.waitForFunction(([x, t]) => { const c = Ext.ComponentQuery.query(x).find((y) => y.isVisible(true)); const z = c.body.dom.querySelector('[data-tuile="' + t + '"] .tb-v'); return z && /\d/.test(z.textContent); }, [xtype, tuile], { timeout: 120000 });
  return p.evaluate(([x, t]) => {
    const c = Ext.ComponentQuery.query(x).find((y) => y.isVisible(true)).body.dom;
    const v = c.querySelector('[data-tuile="' + t + '"] .tb-v').textContent;
    const lignes = Array.from(c.querySelectorAll('[data-corps="alertes"] table tr')).map((tr) => { const b = tr.querySelector('td:nth-child(2) b'); return { l: tr.querySelector('.tb-pastille') ? tr.querySelector('.tb-pastille').textContent : '', n: b ? b.textContent : '0' }; });
    return { v, lignes };
  }, [xtype, tuile]);
}

(async () => {
  nettoyer();
  const prefsAvant = prefs();
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  try {
    for (const c of COMPTES) {
      const role = q(`SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = '${c.role}'`);
      q(`INSERT INTO t_user (lg_USER_ID, str_LOGIN, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_FUNCTION, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, int_CONNEXION)
         VALUES ('${c.id}', '${c.login}', MD5('${c.mdp}'), 'E2E', 'BULLE', '${c.role}', 'enable', '1', NOW(), 0);
         INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('${c.id}', '${role}', '${c.id}', NOW())`);
    }
    const droitCmd = q(`SELECT COUNT(*) FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID JOIN t_role r ON r.lg_ROLE_ID = rp.lg_ROLE_ID
      WHERE p.str_NAME = 'P_CEC_TDB_COMMANDE' AND r.str_NAME IN ('Commande/Stock', 'Vendeur') GROUP BY r.str_NAME ORDER BY r.str_NAME`);
    ok('Précondition : « Commande/Stock » a le droit du tableau commande, « Vendeur » ne l\'a pas', droitCmd === '1', droitCmd);

    /* ---------- A. compte du test : tableau de bord de l'accueil ---------- */
    const pA = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    pA.on('pageerror', (e) => erreurs.push('A ' + e.message));
    await connexion(pA, ENV_E2E.LOGIN, 'e2etest');
    ok('A. Profil avec le tableau de bord de l\'accueil (retour au tableau de bord)', await pA.evaluate(() => window.PRESTIGE_RETOUR_TB === true));
    await metro(pA);
    const eA = await ergonomie(pA, 'A.');
    ok('A. La bulle vise le tableau de bord de l\'accueil, chiffre « CA du jour »', eA.composant === 'dashboard' && eA.legende === 'CA du jour', JSON.stringify(eA));
    /* cachee dans un menu, de retour a l'accueil */
    await pA.locator('.prestige-metro .mt-tuile').first().click();
    await pA.waitForTimeout(1200);
    ok('A. Menu ouvert depuis le Metro : bulle cachée', (await bulle(pA)).cachee);
    await pA.keyboard.press('Escape');
    /* tuiles posees (fin de leur arrivee) : leur vraie place, pour le controle de recouvrement */
    await pA.waitForFunction(() => Array.from(document.querySelectorAll('.prestige-metro .mt-tuile')).every((t) => t.classList.contains('mt-posee')), null, { timeout: 20000 });
    await pA.waitForTimeout(300);
    const retourA = await bulle(pA), titreA = await pA.evaluate(() => document.querySelector('.prestige-metro .mt-titre-texte').textContent);
    ok('A. Échap, retour à l\'accueil : bulle de retour, sur aucune tuile', titreA === 'Accueil' && !retourA.cachee && retourA.recouvre.length === 0, titreA + ' ' + JSON.stringify(retourA));
    const vA = await ouvrirParLaBulle(pA, 'tableaubord', 'ca');
    const nA = vA.lignes.filter((x) => nombre(x.n) > 0).length;
    ok('A. Clic sur la bulle : « Tableau de bord » ouvert ; CA de la bulle = tuile CA du jour', nombre(vA.v) === nombre(eA.valeur), vA.v + ' / ' + eA.valeur);
    ok('A. Pastille = lignes d\'alertes non nulles de la carte « Alertes »', Number(eA.alertes) === nA && (nA === 0 ? eA.pastille === null : eA.pastille === String(nA > 99 ? '99+' : nA)),
      eA.alertes + ' / ' + nA + ' ' + JSON.stringify(vA.lignes));

    /* ---------- B. role Commande/Stock : tableau du charge de commande ---------- */
    const pB = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    pB.on('pageerror', (e) => erreurs.push('B ' + e.message));
    await connexion(pB, COMPTES[0].login, COMPTES[0].mdp);
    ok('B. Profil sans le tableau de l\'accueil', await pB.evaluate(() => window.PRESTIGE_RETOUR_TB !== true));
    await metro(pB);
    const eB = await ergonomie(pB, 'B.');
    ok('B. La bulle vise le tableau de bord commande, chiffre « achats du jour »', eB.composant === 'tableaubordcommande' && eB.legende === 'achats du jour', JSON.stringify(eB));
    const vB = await ouvrirParLaBulle(pB, 'tableaubordcommande', 'achats');
    const nB = vB.lignes.filter((x) => nombre(x.n) > 0).length;
    ok('B. Clic sur la bulle : « Tableau de bord commande » ouvert ; achats de la bulle = tuile Achats du jour (TTC)', nombre(vB.v) === nombre(eB.valeur), vB.v + ' / ' + eB.valeur);
    ok('B. Pastille = lignes d\'alertes non nulles de la carte « Alertes »', Number(eB.alertes) === nB, eB.alertes + ' / ' + nB + ' ' + JSON.stringify(vB.lignes));

    /* B2 (retour Codex 5) : carte « Alertes » retiree du tableau par l'utilisateur -> le tableau ne montre aucune
       alerte, la bulle n'en compte donc aucune (pas de pastille). Preference du compte d'essai, retiree au nettoyage. */
    q(`REPLACE INTO t_preference_utilisateur (lg_USER_ID, str_CLE, txt_VALEUR, dt_UPDATED) VALUES ('${COMPTES[0].id}', 'tableau-bord-commande', '{"retires":["alertes"]}', NOW())`);
    await metro(pB);
    await pB.waitForFunction(() => { const x = document.querySelector('.prestige-metro .mt-bulle:not(.mt-bulle-vente)'); return x && !x.classList.contains('mt-bulle-attente'); }, null, { timeout: 60000 });
    const eB2 = await bulle(pB);
    ok('B. Carte « Alertes » retirée du tableau : la bulle ne compte aucune alerte, pas de pastille (il y en avait ' + eB.alertes + ')',
      Number(eB.alertes) > 0 && eB2.alertes === '0' && eB2.pastille === null, JSON.stringify(eB2));

    /* ---------- C. role Vendeur : aucun tableau, aucune bulle ---------- */
    const pC = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    pC.on('pageerror', (e) => erreurs.push('C ' + e.message));
    await connexion(pC, COMPTES[1].login, COMPTES[1].mdp);
    await metro(pC);
    await pC.waitForTimeout(2500);
    ok('C. Profil sans aucun tableau de bord : pas de bulle, Metro intact', (await bulle(pC)) === null && await pC.evaluate(() => document.querySelectorAll('.prestige-metro .mt-tuile').length > 0));

    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    await b.close().catch(() => {});
    nettoyer();
    ok('Bilan : préférences du compte du test inchangées (la bulle ne fait que lire), comptes d\'essai retirés',
      prefs() === prefsAvant && q(`SELECT COUNT(*) FROM t_user WHERE lg_USER_ID IN (${IDS})`) === '0', prefs() + ' / ' + prefsAvant);
    const r = res.filter((x) => x.c).length;
    console.log(`${r}/${res.length} PASS`);
    process.exit(r === res.length ? 0 : 1);
  }
})();
