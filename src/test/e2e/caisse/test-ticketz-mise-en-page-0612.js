/* TICKET Z, retour du 06/12/2026 : « il y a assez de place, je ne veux pas d'infos sur 2 lignes ; je veux que le total
 * general soit en bas, seul, centre, bien visible, en plus grand ; et les caisses restent en haut ».
 * Avant : cartes de 270 px, les libelles longs (« Reglement differe espece »…) passaient sur deux lignes ; le total
 * general etait une carte de plus, a la suite des caisses, sur la meme ligne qu'elles.
 *
 * Parcours : menu Ticket Z, periode d'un jour passe a plusieurs caissiers (lue par l'API de l'ecran), « Afficher ».
 * A 1280 x 600, 1366 x 768 et 1920 x 1080 (ecran rouvert a chaque taille) :
 *  - aucune cellule ni aucun titre de carte sur deux lignes ;
 *  - les caisses en haut ; le total general sous toutes les caisses, seul sur sa ligne, centre (a 3 px pres), en plus
 *    grand (police au moins 1,2 fois celle des caisses) ; atteint a la molette, entier dans la zone ;
 *  - rapprochement : chaque carte (caissier, libelle, montant) et le total general = API du ticket Z, ligne par ligne.
 * Le test ne pose aucune donnee.
 *   BASE=http://localhost:17090/prestige node src/test/e2e/caisse/test-ticketz-mise-en-page-0612.js
 */
const L = require('../ligne-comptant/commun');
const { A, ok } = L;

const ECRAN = 'ticketzmanager';
const fr = (iso) => iso.split('-').reverse().join('/');

async function ouvrir(p, w, h) {
  await p.setViewportSize({ width: w, height: h });
  await p.reload({ waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  await L.ouvrirEcran(p, ECRAN);
  await L.visible(p, ECRAN + ' #recap');
}
async function taperDate(p, champ, valeur) {
  await L.vues.cliquer(p, ECRAN + ' ' + champ);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(valeur, { delay: 15 });
  await p.keyboard.press('Tab');
}
/* mesures de la mise en page */
const mesurer = (p) => p.evaluate(() => {
  const recap = document.querySelector('.ticketz-recap');
  const cartes = Array.from(document.querySelectorAll('.ticketz-carte:not(.total)'));
  const total = document.querySelector('.ticketz-carte.total');
  const lignesDe = (el) => { const r = document.createRange(); r.selectNodeContents(el);
    return new Set(Array.from(r.getClientRects()).filter((x) => x.width > 0).map((x) => Math.round(x.top))).size; };
  const surDeux = Array.from(document.querySelectorAll('.ticketz-carte td, .ticketz-carte th, .ticketz-carte h6')).filter((c) => lignesDe(c) > 1).map((c) => c.textContent.trim());
  const br = (e) => e.getBoundingClientRect();
  const rr = br(recap), rt = total ? br(total) : null;
  const basCartes = Math.max(...cartes.map((c) => br(c).bottom));
  const memeLigne = total ? cartes.filter((c) => br(c).bottom > rt.top + 1).length : -1;
  const police = (s) => { const e = document.querySelector(s); return e ? parseFloat(getComputedStyle(e).fontSize) : 0; };
  const libres = Array.from(document.querySelectorAll('.ticketz-carte td, .ticketz-carte th, .ticketz-carte h6')).filter((c) => getComputedStyle(c).whiteSpace !== 'nowrap').length;
  return { cartes: cartes.length, surDeux, libres, totalSous: !!rt && rt.top >= basCartes, memeLigne,
    ecartCentre: rt ? Math.abs((rt.left + rt.right) / 2 - (rr.left + rr.right) / 2) : 999,
    policeTotal: police('.ticketz-carte.total td'), policeCarte: police('.ticketz-carte:not(.total) td'), dernier: recap.lastElementChild && recap.lastElementChild.contains(total) };
});
const lues = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.ticketz-carte')).map((c) => c.querySelector('h6').textContent.trim() + ' : '
  + Array.from(c.querySelectorAll('tr')).map((tr) => tr.children[0].textContent.trim() + '=' + tr.children[1].textContent.trim()).join(' ; ')));

(async () => {
  let sess = null;
  try {
    sess = await A.connecter();
    const p = sess.p;
    /* jour passe avec le plus de caissiers (au moins 2), lu par l'API de l'ecran */
    const api = (corps) => p.evaluate((c) => fetch('../api/v1/caisse/fetch-tickez', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }).then((r) => r.json()), corps);
    /* parmi les jours a plusieurs caissiers, celui dont les textes sont les plus longs (nom du caissier en titre de
       carte, libelle + montant d'une ligne) : c'est la que l'ancienne carte de 270 px passait a la ligne */
    let jour = null, rep = null, score = -1;
    const longueur = (d) => Math.max(...d.datas.map((u) => ('Récapitulatif de ' + u.user).length),
      ...d.datas.concat([{ modePaymentAmounts: d.totaux }]).map((u) => Math.max(0, ...(u.modePaymentAmounts || []).concat(u.totaux || [])
        .map((l) => String(l.modeLibelle).length + String(l.montant).length))));
    for (let i = 1; i <= 60; i++) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const r = await api({ dtStart: iso, dtEnd: iso, hrStart: '00:00', hrEnd: '23:59', userId: 'ALL', description: 'ALL' });
      if (r.data && Array.isArray(r.data.datas) && r.data.datas.length >= 2 && r.data.totaux && longueur(r.data) > score) { jour = iso; rep = r.data; score = longueur(r.data); }
    }
    ok('Précondition : un jour des 60 derniers avec au moins 2 caissiers (textes les plus longs)', !!jour, jour + ' (' + score + ' caractères)');
    const attendu = rep.datas.map((u) => 'Récapitulatif de ' + u.user + ' : ' + (u.modePaymentAmounts || []).concat(u.totaux || []).map((l) => l.modeLibelle + '=' + l.montant).join(' ; '))
      .concat(['Total général : ' + rep.totaux.map((l) => l.modeLibelle + '=' + l.montant).join(' ; ')]);

    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await ouvrir(p, w, h);
      await taperDate(p, '#dtStart', fr(jour));
      await taperDate(p, '#dtEnd', fr(jour));
      const r = p.waitForResponse((x) => /fetch-tickez/.test(x.url()), { timeout: 60000 });
      await L.vues.cliquer(p, ECRAN + ' #afficher');
      await r;
      await p.waitForTimeout(800);
      const m = await mesurer(p);
      ok(`[${w}x${h}] ${m.cartes} caisses : aucune information sur deux lignes`, m.cartes === rep.datas.length && m.surDeux.length === 0, JSON.stringify(m.surDeux).slice(0, 300));
      ok(`[${w}x${h}] Aucun libellé, montant ni titre de carte ne peut passer à la ligne (quels que soient les noms et libellés de l'officine)`, m.libres === 0, m.libres + ' cellules sans protection');
      ok(`[${w}x${h}] Caisses en haut, total général dessous, seul sur sa ligne, dernier élément`, m.totalSous && m.memeLigne === 0 && m.dernier, JSON.stringify(m));
      ok(`[${w}x${h}] Total général centré (écart ${Math.round(m.ecartCentre)} px)`, m.ecartCentre <= 3, JSON.stringify(m));
      ok(`[${w}x${h}] Total général en plus grand (${m.policeTotal} px pour ${m.policeCarte} px)`, m.policeTotal >= 1.2 * m.policeCarte, JSON.stringify(m));
      /* molette jusqu'au bas : le total general entier dans la zone du recapitulatif */
      const zone = await p.evaluate((s) => { const c = Ext.ComponentQuery.query(s + ' #recap')[0], b = c.el.dom.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; }, ECRAN);
      await p.mouse.move(zone[0], zone[1]);
      for (let i = 0; i < 15; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(60); }
      await p.waitForTimeout(400);
      const vu = await p.evaluate((s) => { const c = Ext.ComponentQuery.query(s + ' #recap')[0], z = c.el.dom.getBoundingClientRect(), t = document.querySelector('.ticketz-carte.total').getBoundingClientRect();
        return { entier: t.top >= z.top - 1 && t.bottom <= z.bottom + 1 && t.bottom <= innerHeight, t: [t.top, t.bottom].map(Math.round), z: [z.top, z.bottom].map(Math.round) }; }, ECRAN);
      ok(`[${w}x${h}] Molette jusqu'au bas : total général entier et visible`, vu.entier, JSON.stringify(vu));
      const ecran = await lues(p);
      ok(`[${w}x${h}] Rapprochement écran = API, carte par carte, ligne par ligne`, JSON.stringify(ecran) === JSON.stringify(attendu), JSON.stringify(ecran).slice(0, 300) + ' / ' + JSON.stringify(attendu).slice(0, 300));
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e && e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
