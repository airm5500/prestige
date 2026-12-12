/* GELS DU 11/12, POINT 3 : ANIMATIONS CSS SANS FIN (analyse du 12/12, § 3.3 et § 5 defaut 3).
 *
 * Constat (profil Firefox de moaye) : au repos, sur l'ecran de vente, le navigateur redessine toute la page 100 fois par
 * seconde (21 a 29 % du fil principal), pour des animations sans fin sur filter, text-shadow ou box-shadow, que le
 * navigateur ne confie pas a la carte graphique : vague des lettres de l'en-tete (hdrLetterWave), cloche (hdrBellBeat),
 * point du type de vente (seg-clignote), champ actif (vp-focus-beat).
 * Attendu : au repos, plus aucune animation qui tourne ; les signaux restent visibles (rejoues, puis fixes).
 *
 * Vrai chemin : connexion, menu Ventes, nouvelle vente, curseur pose dans « Produit » par un clic, puis repos.
 *  A. Firefox : releve des animations qui tournent (document.getAnimations), toutes les 200 ms pendant 8 s de repos :
 *     aucune animation sans fin, part du temps avec une animation en cours au plus PLAFOND_ANIME, jamais une animation
 *     de filter, text-shadow ou box-shadow au repos ;
 *  B. Chromium : recalculs de style et duree des taches du navigateur par seconde (compteurs Performance de Chromium),
 *     8 s de repos : au plus PLAFOND_STYLES recalculs par seconde (l'horloge de l'en-tete en fait un par seconde) ;
 *  C. signaux toujours visibles (Firefox) : champ actif colore avec son halo fixe ; cloche jaune s'il y a des
 *     notifications, qui bat au rejeu ; vague des lettres rejouee (position et lueur seulement) ; point du type de
 *     vente affiche ; poste regle pour limiter les animations (prefers-reduced-motion) : rien ne tourne, le halo reste ;
 *  D. captures de l'en-tete et de l'ecran de vente pour l'ergonomie (dossier E2E_CAPTURES ou captures/).
 * Aucune donnee ecrite en base.
 *
 * Lancement seul (mesure de temps : verrou global), par exemple :
 *   BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 [E2E_SOURCES=<webapp de la branche>]
 *   node src/test/e2e/gels-vente/test-animations-repos-1212.js
 */
const fs = require('fs');
const path = require('path');
const G = require('./commun-gels');
G.verrouiller('animations au repos', true);
const { A, L } = G;
const { ok } = A;

const PLAFOND_ANIME = Number(process.env.PLAFOND_ANIME || 0.1);   // part du temps de repos avec une animation en cours
const PLAFOND_STYLES = Number(process.env.PLAFOND_STYLES || 5);   // recalculs de style par seconde au repos
const REPOS_MS = 8000;
const PEINTURE = /filter|textShadow|boxShadow|backgroundColor|color|background/;
const DOSSIER = path.join(process.env.E2E_CAPTURES && process.env.E2E_CAPTURES !== '0' ? process.env.E2E_CAPTURES : path.join(__dirname, '../../../../captures'),
  'animations-repos-' + new Date().toISOString().replace(/[:.]/g, '-'));

const animations = (p) => p.evaluate((motif) => document.getAnimations().filter((a) => a.playState === 'running').map((a) => {
  const kf = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : [];
  const props = [...new Set([].concat(...kf.map((k) => Object.keys(k).filter((x) => ['offset', 'computedOffset', 'easing', 'composite'].indexOf(x) < 0))))];
  const t = a.effect && a.effect.target;
  return { nom: a.animationName || '?', sansFin: a.effect.getComputedTiming().iterations === Infinity, props: props.join(','),
    peinture: new RegExp(motif).test(props.join(',')), cible: t ? t.tagName + '.' + String(t.className).slice(0, 40) : '' };
}), PEINTURE.source);
async function attendreRepos(p, maxMs) {
  const t = Date.now();
  while (Date.now() - t < maxMs) { if ((await animations(p)).length === 0) { return Date.now() - t; } await p.waitForTimeout(250); }
  return null;
}
async function releverRepos(p) {
  const echantillons = [];
  for (let t = 0; t < REPOS_MS; t += 200) { echantillons.push(await animations(p)); await p.waitForTimeout(200); }
  const anime = echantillons.filter((e) => e.length > 0).length / echantillons.length;
  const toutes = [].concat(...echantillons);
  const noms = [...new Set(toutes.map((a) => a.nom + (a.sansFin ? ' (sans fin)' : '') + ' [' + a.props + ']'))];
  return { anime: Math.round(anime * 100) / 100, sansFin: toutes.filter((a) => a.sansFin).length, peinture: toutes.filter((a) => a.peinture).length, noms };
}
async function ouvrirVenteEtProduit(p) {
  await L.nouvelleVente(p);
  await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
  await p.waitForTimeout(300);
}

(async () => {
  let ff = null, ch = null;
  try {
    fs.mkdirSync(DOSSIER, { recursive: true });
    /* ---------- A et C : Firefox ---------- */
    ff = await G.connecter({ width: 1500, height: 900 }, 'firefox');
    const p = ff.p;
    /* Firefox sans fenetre se dit regle pour limiter les animations : on joue le poste de caisse ordinaire */
    await p.emulateMedia({ reducedMotion: 'no-preference' });
    /* C. juste apres l'ouverture : la vague des lettres est jouee (position et lueur seulement) */
    await p.waitForTimeout(1200);
    const debut = await animations(p);
    const vague = debut.filter((a) => /hdrLetter/.test(a.nom));
    console.log('   a l\'ouverture : ' + JSON.stringify([...new Set(debut.map((a) => a.nom + ' [' + a.props + ']' + (a.sansFin ? ' sans fin' : '')))]));
    ok('C. vague des lettres jouee a l\'ouverture, sans filter ni text-shadow anime', vague.length > 0 && vague.every((a) => !a.peinture), JSON.stringify(vague.slice(0, 3)));
    await p.screenshot({ path: path.join(DOSSIER, 'firefox-entete-vague.png'), clip: { x: 0, y: 0, width: 1500, height: 60 } });

    await ouvrirVenteEtProduit(p);
    const focus = await p.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a);
      return { id: a.id, fond: s.backgroundColor, halo: s.boxShadow, anim: s.animationName, nb: s.animationIterationCount }; });
    console.log('   champ actif : ' + JSON.stringify(focus));
    const pointSeg = await p.evaluate(() => { const x = document.querySelector('.seg-bouton.seg-actif .seg-point') || document.querySelector('.seg-point');
      if (!x) { return null; } const r = x.getBoundingClientRect(), s = getComputedStyle(x); return { l: Math.round(r.width), h: Math.round(r.height), fond: s.backgroundColor, vis: s.visibility, op: s.opacity }; });
    const attente = await attendreRepos(p, 20000);
    console.log('   repos atteint apres ' + attente + ' ms');
    const rFF = await releverRepos(p);
    console.log('   A. Firefox, repos de ' + REPOS_MS + ' ms : ' + JSON.stringify(rFF));
    ok('A. au repos : aucune animation sans fin', rFF.sansFin === 0, rFF.noms.join(' | '));
    ok('A. au repos : animation en cours au plus ' + Math.round(PLAFOND_ANIME * 100) + ' % du temps', rFF.anime <= PLAFOND_ANIME, rFF.anime + ' ; ' + rFF.noms.join(' | '));
    ok('A. au repos : aucune animation de filter, text-shadow, box-shadow ou couleur', rFF.peinture === 0, rFF.noms.join(' | '));
    const focusRepos = await p.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a);
      return { id: a.id, fond: s.backgroundColor, halo: s.boxShadow }; });
    ok('C. champ actif toujours signale au repos : fond turquoise et halo fixe', focusRepos.id === focus.id && /13, 233, 202/.test(focusRepos.fond)
      && /13, 233, 202/.test(focusRepos.halo), JSON.stringify(focusRepos));
    ok('C. point du type de vente affiche (8 x 8, vert, visible)', !!pointSeg && pointSeg.l === 8 && pointSeg.h === 8 && /46, 230, 168/.test(pointSeg.fond)
      && pointSeg.vis === 'visible' && Number(pointSeg.op) > 0.3, JSON.stringify(pointSeg));
    const cloche = await p.evaluate(() => { const b = document.querySelector('#notif-bell .hdr-bell'), i = b && b.querySelector('i.fa-bell');
      return b ? { notif: b.classList.contains('has-notif'), couleur: getComputedStyle(i).color } : null; });
    if (cloche && cloche.notif) {
      ok('C. cloche jaune tant qu\'il y a des notifications', /241, 196, 15/.test(cloche.couleur), JSON.stringify(cloche));
      await p.evaluate(() => { if (window.prestigeHeaderRejouer) { prestigeHeaderRejouer(); } });
      await p.waitForTimeout(300);
      const bat = (await animations(p)).filter((a) => a.nom === 'hdrBellBeat');
      ok('C. la cloche bat au rejeu (transformation seule, nombre de battements limite)', bat.length === 1 && !bat[0].sansFin && !bat[0].peinture, JSON.stringify(bat));
    } else {
      console.log('   (pas de notification dans cette base : controle de la cloche saute) ' + JSON.stringify(cloche));
    }
    await p.screenshot({ path: path.join(DOSSIER, 'firefox-vente-repos.png') });
    /* poste regle pour limiter les animations */
    await p.emulateMedia({ reducedMotion: 'reduce' });
    await p.evaluate(() => { if (window.prestigeHeaderRejouer) { prestigeHeaderRejouer(); } });
    await p.click(await G.selecteur(p, G.CHAMP_QTE)); await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
    await p.waitForTimeout(500);
    const reduit = await animations(p);
    const haloReduit = await p.evaluate(() => getComputedStyle(document.activeElement).boxShadow);
    ok('C. prefers-reduced-motion : rien ne tourne, le halo du champ actif reste', reduit.length === 0 && /13, 233, 202/.test(haloReduit),
      JSON.stringify(reduit.map((a) => a.nom)) + ' ' + haloReduit);
    ok('Firefox : aucune erreur JavaScript', ff.erreurs.length === 0, ff.erreurs.join(' | '));
    await ff.b.close(); ff = null;

    /* ---------- B : Chromium, compteurs du navigateur ---------- */
    ch = await G.connecter({ width: 1500, height: 900 }, 'chromium');
    const q2 = ch.p;
    await q2.emulateMedia({ reducedMotion: 'no-preference' });
    await ouvrirVenteEtProduit(q2);
    await attendreRepos(q2, 20000);
    const cdp = await q2.context().newCDPSession(q2);
    await cdp.send('Performance.enable');
    const mesure = async () => { const m = {}; (await cdp.send('Performance.getMetrics')).metrics.forEach((x) => { m[x.name] = x.value; }); return m; };
    const m0 = await mesure();
    await q2.waitForTimeout(REPOS_MS);
    const m1 = await mesure();
    const s = REPOS_MS / 1000;
    const rCH = { stylesParS: Math.round((m1.RecalcStyleCount - m0.RecalcStyleCount) / s * 10) / 10, misesEnPageParS: Math.round((m1.LayoutCount - m0.LayoutCount) / s * 10) / 10,
      tachesMsParS: Math.round((m1.TaskDuration - m0.TaskDuration) / s * 1000) };
    console.log('   B. Chromium, repos de ' + REPOS_MS + ' ms : ' + JSON.stringify(rCH));
    ok('B. au repos : au plus ' + PLAFOND_STYLES + ' recalculs de style par seconde', rCH.stylesParS <= PLAFOND_STYLES, JSON.stringify(rCH));
    await q2.screenshot({ path: path.join(DOSSIER, 'chromium-vente-repos.png') });
    ok('Chromium : aucune erreur JavaScript', ch.erreurs.length === 0, ch.erreurs.join(' | '));
    console.log('   captures : ' + DOSSIER);
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (ff) { await ff.b.close().catch(() => {}); }
    if (ch) { await ch.b.close().catch(() => {}); }
    A.nettoyer();
    G.leverVerrous();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
