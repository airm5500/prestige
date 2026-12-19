/* ECRAN DE VENTE DESORGANISE (photo du 19/12, seconde lecture de l'utilisateur) : bandeau du titre ecrase, boutons
 * « POINT MOBILE MONEY », zone de scan et « Ventes en attente » qui debordent sous le bandeau et sortent a droite, et
 * rien sous la ligne « Type / Nature / Vendeur ». Sans produit, l'ecran sain montre pourtant les blocs client, produit,
 * grille et reglement : le vide n'est pas du a l'absence de produit.
 *
 * Reproduit le 19/12 sur domain7 : c'est l'ecran obtenu quand sa mise en page est calculee alors qu'il n'a pas sa
 * taille (masque), puis qu'il est reaffiche sans nouvelle mise en page. Rien n'est suspendu : le filet des mises en
 * page suspendues ne le voit pas. Le declencheur exact sur le poste n'est pas connu ; il est simule ici (ecran masque
 * le temps d'une mise en page), seul etat reproductible, et le nouveau filet le repare quel qu'en soit l'origine.
 *
 * Vrai chemin de l'ecran (souris et clavier), a 1312 x 675 (la photo) puis 1366 x 700 :
 *  1. ecran sain (nouvelle vente, au comptant puis Assurance + Prescription) : aucune alerte pendant 4 s aux deux
 *     tailles, ni apres defilement a la molette dans une fenetre basse (bandeau au-dessus de la fenetre : Codex 1.1) ;
 *  2. remise en page sans effet (premier incident de la page) : ERROR « toujours desorganise », aucun WARN annoncant
 *     une reparation (Codex 1.3), pas de nouvelle tentative pendant la pause de 30 s ;
 *  3. nouvelle vente ouverte pendant cette pause, desorganisee : reparee en moins de 3 s, la pause de l'ecran precedent
 *     ne la retarde pas (Codex 1.2) ; un WARN ;
 *  4. defaut qui revient 200 ms apres chaque remise en page : au plus 3 remises en page en 20 s, puis ERROR « a nouveau
 *     apres chaque remise en page » (Codex 1.4) ; repare une fois le defaut disparu ;
 *  5. ecran desorganise pendant une suspension locale de ses mises en page : aucune tentative pendant la suspension
 *     (Codex 1.5), repare a sa fin ;
 *  6. une seule demande WARN envoyee par la page malgre plusieurs reparations aux mesures differentes (quota du support,
 *     Codex 4.1) ; vente en depot : meme filet ;
 *  7. bilan en base : exactement les incidents attendus ; saisie possible apres reparation (produit tape, ligne en base).
 * Incidents : chaque signalement de la page du test porte en tete la marque de l'execution, seuls ceux-la sont retires.
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q } = L;

const RUN = Array.from({ length: 8 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]).join('');
const MARQUE_RUN = 'ZZE2E-' + RUN;
const MOTIF = 'Écran de vente';
const ORPHELINES = "SELECT COUNT(*) FROM t_application_event_occurrence o LEFT JOIN t_application_event e ON e.id = o.event_id WHERE e.id IS NULL";
const orphelinesAvant = q(ORPHELINES);
const PREFIXE = '[' + MARQUE_RUN + '] ';
const incidents = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(niveau, '|', occurrences, '|', REPLACE(message_court, '${PREFIXE}', '')) ORDER BY niveau, message_court SEPARATOR ' ## '), '')
  FROM t_application_event WHERE message_court LIKE '${PREFIXE}${MOTIF}%'`);
const idsRun = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", id, "'")), "''") FROM t_application_event WHERE LEFT(message_court, ${PREFIXE.length}) = '${PREFIXE}'`);
function nettoyerIncidents() {
  const ids = idsRun();
  q(`DELETE FROM t_application_event_occurrence WHERE event_id IN (${ids}); DELETE FROM t_application_event WHERE id IN (${ids})`);
  return ids;
}
/* demandes envoyees par la page (avant le serveur) : niveau|message */
const envois = [], instants = [];
const envoisDe = (re) => envois.filter((x) => re.test(x));

const ecran = (p, x) => p.evaluate((sel) => {
  const v = Ext.ComponentQuery.query(sel).filter((c) => c.isVisible(true))[0], hd = v.header;
  const bas = hd.el.getBottom(), maxi = Math.max.apply(null, hd.items.items.filter((i) => i.isVisible()).map((i) => i.el.getBottom()));
  const auPoint = (q2) => { const c = Ext.ComponentQuery.query(q2).filter((k) => k.isVisible(true))[0]; if (!c || !c.rendered) { return false; }
    const r = c.inputEl ? c.inputEl.dom.getBoundingClientRect() : c.el.dom.getBoundingClientRect();
    if (r.width < 20 || r.height < 10 || r.top < 0 || r.bottom > window.innerHeight || r.right > window.innerWidth) { return false; }
    const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (c.el.dom === e || c.el.dom.contains(e)); };
  return { id: v.id, bandeau: hd.el.getHeight(), haut: Math.round(hd.el.dom.getBoundingClientRect().top), deborde: maxi - bas, titre: v.title,
    produit: auPoint(sel + ' #contenu #produit'), suspendu: Ext.AbstractComponent.layoutSuspendCount, appels: (window.__niv || {}).v || 0 };
}, x || 'doventemanager');
const saine = (e) => e.deborde <= 0 && e.bandeau >= 40 && e.produit && e.suspendu === 0;
/* mise en page calculee ecran masque puis reaffiche ; compteur des remises en page sur l'instance */
const desorganiser = (p, x) => p.evaluate((sel) => { const v = Ext.ComponentQuery.query(sel).filter((c) => c.isVisible(true))[0];
  v.el.dom.style.display = 'none'; Ext.Component.prototype.updateLayout.call(v); v.el.dom.style.display = ''; }, x || 'doventemanager');
/* remises en page comptees sur les trois niveaux (ecran, en-tete, racine) ; « sansEffet » les neutralise, « revient »
   redesorganise l'ecran 200 ms apres chaque remise en page de l'ecran, « normal » laisse faire et compte */
const compter = (p, mode, x) => p.evaluate(([m, sel]) => {
  const v = Ext.ComponentQuery.query(sel).filter((c) => c.isVisible(true))[0];
  let racine = v; while (racine.ownerCt) { racine = racine.ownerCt; }
  window.__niv = { v: 0, h: 0, r: 0, msRacine: 0 };
  const poser = (c, cle) => { c.updateLayout = function () { window.__niv[cle]++; if (m === 'sansEffet') { return this; }
    const t0 = performance.now(); const res = Ext.Component.prototype.updateLayout.apply(this, arguments);
    if (cle === 'r') { window.__niv.msRacine = Math.max(window.__niv.msRacine, performance.now() - t0); }
    if (m === 'revient' && cle === 'v') { setTimeout(() => { v.el.dom.style.display = 'none'; Ext.Component.prototype.updateLayout.call(v); v.el.dom.style.display = ''; }, 200); }
    return res; }; };
  poser(v, 'v'); poser(v.header, 'h'); poser(racine, 'r');
}, [mode, x || 'doventemanager']);
const retirer = (p, x) => p.evaluate((sel) => { const v = Ext.ComponentQuery.query(sel).filter((c) => c.isVisible(true))[0];
  let racine = v; while (racine.ownerCt) { racine = racine.ownerCt; } delete v.updateLayout; delete v.header.updateLayout; delete racine.updateLayout; }, x || 'doventemanager');
const niveaux = (p) => p.evaluate(() => window.__niv || {});
async function attendreSaine(p, t0, delai, x, test) {
  const t = test || saine;
  let e = await ecran(p, x);
  while (!t(e) && Date.now() - t0 < delai) { await p.waitForTimeout(100); e = await ecran(p, x); }
  e.ms = Date.now() - t0; return e;
}

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const x = L.produitSimple(81), cip = L.cip(x);
    ok('Precondition : un produit a CIP', !!cip, cip);
    sess = await A.connecter();
    const { p } = sess;
    await p.route('**/api/v1/support/events', (route) => {
      const r = route.request();
      if (r.method() !== 'POST') { return route.continue(); }
      try {
        const corps = JSON.parse(r.postData() || '{}');
        if (String(corps.messageCourt || '').indexOf(MOTIF) === 0) { envois.push(corps.niveau + '|' + corps.messageCourt); instants.push(Date.now()); }
        if (corps.messageCourt && corps.messageCourt.indexOf(MARQUE_RUN) < 0) { corps.messageCourt = PREFIXE + corps.messageCourt; }
        return route.continue({ postData: JSON.stringify(corps) });
      } catch (e) { return route.continue(); }
    });
    await p.setViewportSize({ width: 1312, height: 675 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });

    /* 1. ecran sain : aucune alerte, aux deux tailles et apres defilement */
    await L.nouvelleVente(p);
    const s1 = await ecran(p);
    await L.passerEnAssurance(p);
    await p.locator('text=/^\\s*Prescription\\s*$/').filter({ visible: true }).first().click();
    await p.waitForTimeout(800);
    const s2 = await ecran(p);
    await p.setViewportSize({ width: 1366, height: 700 });
    await p.waitForTimeout(4000);
    const s3 = await ecran(p);
    ok('1. Ecran sain (comptant, Assurance + Prescription, 1312 et 1366 px) : bandeau qui contient ses boutons, champ produit a sa place',
      [s1, s2, s3].every(saine) && s2.titre === 'VENTE ASSURANCE', JSON.stringify([s1, s2, s3]));
    await p.setViewportSize({ width: 1312, height: 420 });
    await p.waitForTimeout(1000);
    await p.mouse.move(500, 380);
    for (let i = 0; i < 20 && (await ecran(p)).haut >= 0; i++) { await p.mouse.wheel(0, 200); await p.waitForTimeout(150); }
    await p.waitForTimeout(4500);
    const s4 = await ecran(p);
    ok('1. Precondition : bandeau passe au-dessus de la fenetre par le defilement', s4.haut < 0, JSON.stringify(s4));
    ok('1. Apres defilement a la molette (bandeau au-dessus de la fenetre) : aucune alerte, aucune remise en page (Codex 1.1)',
      s4.haut < 0 && s4.deborde <= 0 && envois.length === 0, JSON.stringify(s4) + ' ; ' + envois.join(' / '));
    for (let i = 0; i < 20; i++) { await p.mouse.wheel(0, -200); await p.waitForTimeout(50); }
    await p.setViewportSize({ width: 1312, height: 675 });
    await p.waitForTimeout(1500);
    ok('1. Aucune fausse alerte sur l\'ecran sain', envois.length === 0 && incidents() === '', envois.join(' / ') + ' ; ' + incidents());

    /* 2. remise en page sans effet, premier incident de la page : ERROR, aucun WARN de reparation, pause */
    await desorganiser(p);
    await compter(p, 'sansEffet');
    const idA = (await ecran(p)).id;
    await p.waitForTimeout(6000);
    const e2 = await ecran(p);
    ok('2. Etat de la photo reproduit et laisse en l\'etat : boutons sous le bandeau, champ produit absent', e2.deborde > 0 && !e2.produit && e2.suspendu === 0, JSON.stringify(e2));
    ok('2. Remise en page sans effet : ERROR « toujours désorganisé », aucun WARN annonçant une réparation (Codex 1.3)',
      envoisDe(/^ERROR\|Écran de vente toujours désorganisé/).length === 1 && envoisDe(/^WARN/).length === 0, envois.join(' / '));
    const appels2 = e2.appels;
    await p.waitForTimeout(8000);
    const e2b = await ecran(p);
    ok('2. Pause : aucune nouvelle tentative ni signalement pendant 8 s', e2b.appels === appels2 && envois.length === 1, JSON.stringify(e2b) + ' ; ' + envois.join(' / '));

    /* 3. nouvelle vente pendant la pause de la precedente */
    await retirer(p);
    await L.nouvelleVente(p);
    const idB = (await ecran(p)).id;
    await desorganiser(p);
    const e3 = await attendreSaine(p, Date.now(), 3000);
    ok('3. Nouvelle vente desorganisee pendant la pause de la precedente : reparee en moins de 3 s (Codex 1.2)', idB !== idA && saine(e3) && e3.ms < 3000,
      JSON.stringify({ idA, idB, e3 }));
    ok('3. Un WARN de reparation envoye', envoisDe(/^WARN\|Écran de vente désorganisé : remis en page automatiquement$/).length === 1, envois.join(' / '));

    /* 4. defaut qui revient apres chaque remise en page (apres 11 s saines : la reparation du cas 3 ne compte plus) */
    await p.waitForTimeout(11000);
    await compter(p, 'revient');
    await desorganiser(p);
    await p.waitForTimeout(20000);
    const e4 = await ecran(p);
    ok('4. Defaut qui revient : au plus 3 remises en page en 20 s, puis ERROR « à nouveau après chaque remise en page » (Codex 1.4)',
      e4.appels === 3 && envoisDe(/^ERROR\|Écran de vente désorganisé à nouveau après chaque remise en page/).length === 1, JSON.stringify(e4) + ' ; ' + envois.join(' / '));
    await retirer(p);
    /* fin de la pause engagee par l'ERROR (30 s) avant la suite, pour que les cas suivants ne la subissent pas */
    const finPause = (instants[envois.length - 1] || Date.now()) + 31000;
    const e4b = await attendreSaine(p, Date.now(), 40000);
    ok('4. Repare une fois le defaut disparu', saine(e4b), JSON.stringify(e4b));
    while (Date.now() < finPause) { await p.waitForTimeout(500); }

    /* 4 bis. quatre desorganisations espacees de periodes saines (12 s) : chacune reparee (Codex 2, 1.4.2) */
    await p.waitForTimeout(11000);
    const espacees = [];
    for (let i = 0; i < 4; i++) {
      await desorganiser(p);
      const r = await attendreSaine(p, Date.now(), 3000);
      espacees.push(saine(r) ? r.ms : 'KO');
      await p.waitForTimeout(12000);
    }
    ok('4 bis. Quatre desorganisations espacees de periodes saines : toutes reparees en moins de 3 s (Codex 2, 1.4.2)',
      espacees.every((t) => t !== 'KO' && t < 3000), JSON.stringify(espacees) + ' ; ' + envois.join(' / '));

    /* 6. quota : mesures differentes, une seule demande WARN ; vente en depot */
    await p.setViewportSize({ width: 1000, height: 675 });
    await p.waitForTimeout(1500);
    await vues.cliquer(p, 'doventemanager #contenu #produit');
    await p.keyboard.type('ZQX', { delay: 30 });
    await p.waitForTimeout(300);
    await compter(p, 'normal');
    await desorganiser(p);
    const e6 = await attendreSaine(p, Date.now(), 3000);
    const n6 = await niveaux(p);
    const saisie6 = await p.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager #contenu #produit')[0];
      return { texte: c.inputEl.dom.value, focus: document.activeElement === c.inputEl.dom }; });
    console.log('   niveaux 6 : ' + JSON.stringify(n6));
    ok('6. A 1000 px : reparee par la racine apres l\'ecran et l\'en-tete (en-tete et racine une fois chacun), en moins de 100 ms pour la racine (Codex 2, 3.3 et 2.2)',
      saine(e6) && n6.v >= 1 && n6.h === 1 && n6.r === 1 && n6.msRacine < 100, JSON.stringify(n6));
    ok('6. Saisie en cours conservee : texte tape et focus dans le champ produit (Codex 2, 2.3)', saisie6.texte === 'ZQX' && saisie6.focus, JSON.stringify(saisie6));
    await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.keyboard.press('Escape');
    await p.setViewportSize({ width: 1312, height: 675 });
    ok('6. Reparations aux mesures differentes : reparee, une seule demande WARN envoyee par la page (Codex 4.1)',
      saine(e6) && envoisDe(/^WARN/).length === 1, JSON.stringify(e6) + ' ; ' + envois.join(' / '));
    await p.waitForTimeout(1500);

    /* 5. suspension locale */
    await compter(p, 'normal');
    await desorganiser(p);
    await p.evaluate(() => Ext.ComponentQuery.query('doventemanager')[0].suspendLayouts());
    await p.waitForTimeout(5000);
    const e5 = await ecran(p);
    await p.evaluate(() => Ext.ComponentQuery.query('doventemanager')[0].resumeLayouts(false));
    const e5b = await attendreSaine(p, Date.now(), 4000);
    ok('5. Suspension locale : aucune tentative pendant la suspension (Codex 1.5), reparee a sa fin', e5.appels === 0 && e5.deborde > 0 && saine(e5b),
      JSON.stringify({ e5, e5b }));
    await retirer(p);

    /* 7. saisie apres reparation ; bilan */
    await L.choisirType(p, 'Au comptant', '1');
    await L.taperArticle(p, cip);
    const venteId = await L.venteCourante(p); L.noterVente(venteId);
    const lignes = await p.evaluate(() => testextjs.app.getController('VenteCtr').getVnogrid().getStore().getCount());
    ok('7. Saisie possible apres reparation : le produit tape est dans la grille et en base', lignes === 1
      && q(`SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`) === '1', String(lignes));

    /* vente en depot (onglet « Saisir vente dépôt » de la gestion du depot extension) : meme filet, et passage par
       un autre onglet puis retour sans fausse alerte */
    await L.ouvrirEcran(p, 'depotextension');
    await require('../support/fenetre-vente-en-cours').repondre(p, 4000).catch(() => {});
    const pret = await p.waitForFunction(() => Ext.ComponentQuery.query('doventeendepot').some((c) => c.isVisible(true)), null, { timeout: 30000 }).then(() => true).catch(() => false);
    await p.waitForTimeout(2000);
    await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').forEach((m) => m.close()));
    if (pret) {
      const nAvant = envois.length;
      await p.locator('.x-tab').filter({ visible: true }).nth(1).click();
      await p.waitForTimeout(1500);
      await p.locator('.x-tab').filter({ visible: true, hasText: 'Saisir vente' }).first().click();
      await p.waitForTimeout(3500);
      const d00 = await ecran(p, 'doventeendepot');
      ok('6. Vente en depot : autre onglet puis retour, ecran sain et aucune alerte', d00.deborde <= 0 && d00.bandeau >= 40 && envois.length === nAvant, JSON.stringify(d00) + ' ; ' + envois.join(' / '));
      await desorganiser(p, 'doventeendepot');
      const d0 = await ecran(p, 'doventeendepot');
      const d1 = await attendreSaine(p, Date.now(), 3000, 'doventeendepot', (e) => e.deborde <= 0 && e.bandeau >= 40);
      ok('6. Vente en depot desorganisee : reparee en moins de 3 s', d0.deborde > 0 && d1.deborde <= 0 && d1.bandeau >= 40 && d1.ms < 3000, JSON.stringify({ d0, d1 }));
      /* pause conservee quand l'onglet est quitte puis repris (Codex 2, 1.2) */
      await p.waitForTimeout(11000);
      await desorganiser(p, 'doventeendepot');
      await compter(p, 'sansEffet', 'doventeendepot');
      const nErr = envoisDe(/^ERROR\|Écran de vente toujours/).length;
      const tErr = Date.now();
      while (envoisDe(/^ERROR\|Écran de vente toujours/).length === nErr && Date.now() - tErr < 10000) { await p.waitForTimeout(250); }
      const tPause = Date.now();
      const avantOnglet = (await niveaux(p)).v;
      await p.locator('.x-tab').filter({ visible: true }).nth(1).click();
      await p.waitForTimeout(2000);
      await p.locator('.x-tab').filter({ visible: true, hasText: 'Saisir vente' }).first().click();
      await p.waitForTimeout(8000);
      const apresOnglet = (await niveaux(p)).v;
      ok('6. Vente en depot : pause conservee apres un passage par un autre onglet, aucune tentative avant sa fin (Codex 2, 1.2)',
        envoisDe(/^ERROR\|Écran de vente toujours/).length === nErr + 1 && avantOnglet === 1 && apresOnglet === 1, JSON.stringify({ avantOnglet, apresOnglet, s: Math.round((Date.now() - tPause) / 1000) }));
      await retirer(p, 'doventeendepot');
      const d2 = await attendreSaine(p, Date.now(), 35000, 'doventeendepot', (e) => e.deborde <= 0 && e.bandeau >= 40);
      ok('6. Vente en depot : reparee a la fin de la pause', d2.deborde <= 0 && d2.bandeau >= 40, JSON.stringify(d2));
    } else { ok('6. Vente en depot ouverte par le menu', false); }

    await p.waitForTimeout(4000);
    const fin = incidents();
    /* un WARN par ecran (vente, puis vente en depot) : le serveur les distingue par l'ecran */
    ok('7. Bilan en base : exactement ERROR « à nouveau », ERROR « toujours » et WARN « remis en page » par écran (vente, dépôt), rien de plus',
      /^ERROR\|1\|Écran de vente désorganisé à nouveau après chaque remise en page ## ERROR\|1\|Écran de vente toujours désorganisé après remise en page ## ERROR\|1\|Écran de vente toujours désorganisé après remise en page ## WARN\|1\|Écran de vente désorganisé : remis en page automatiquement ## WARN\|1\|Écran de vente désorganisé : remis en page automatiquement$/.test(fin)
      && q(`SELECT COUNT(DISTINCT url_ou_ecran) FROM t_application_event WHERE message_court = '${PREFIXE}Écran de vente désorganisé : remis en page automatiquement'`) === '2', fin);
    const autres = sess.erreurs.filter((m) => m.indexOf('ZZE2E') < 0);
    ok('Aucune erreur JavaScript', autres.length === 0, autres.join(' | '));
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    await new Promise((r) => setTimeout(r, 2000));
    const ids = nettoyerIncidents();
    ok('Incidents de l\'execution retires, rien d\'autre', q(`SELECT COUNT(*) FROM t_application_event WHERE LEFT(message_court, ${PREFIXE.length}) = '${PREFIXE}'`) === '0'
      && q(`SELECT COUNT(*) FROM t_application_event_occurrence WHERE event_id IN (${ids})`) === '0' && q(ORPHELINES) === orphelinesAvant);
    process.exit(A.bilan() ? 1 : 0);
  }
})();
