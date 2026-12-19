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
 *  1. ecran sain (nouvelle vente, au comptant puis Assurance + Prescription) : en-tete qui contient ses boutons, blocs
 *     dessines, aucun incident pendant 4 s (pas de fausse alerte, aux deux tailles) ;
 *  2. ecran desorganise : en moins de 3 s, bandeau qui contient ses boutons, champ produit et reglement visibles a
 *     leur place (le point au centre est bien le champ), un seul incident WARN ;
 *  3. remise en page sans effet : ERROR « toujours desorganise » une seule fois, pas de nouvelle tentative pendant
 *     30 s, puis reparation des que la remise en page fonctionne de nouveau ;
 *  4. bilan : aucun incident en plus de ceux attendus ; la saisie reste possible (un produit tape apres reparation).
 * Incidents : chaque signalement de la page du test porte en tete la marque de l'execution, seuls ceux-la sont retires.
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q } = L;

const RUN = Array.from({ length: 8 }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[Math.floor(Math.random() * 26)]).join('');
const MARQUE_RUN = 'ZZE2E-' + RUN;
const MOTIF = 'Écran de vente';
const ORPHELINES = "SELECT COUNT(*) FROM t_application_event_occurrence o LEFT JOIN t_application_event e ON e.id = o.event_id WHERE e.id IS NULL";
const orphelinesAvant = q(ORPHELINES);
const incidents = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(niveau, '|', occurrences, '|', REPLACE(message_court, '[${MARQUE_RUN}] ', '')) ORDER BY id SEPARATOR ' ## '), '')
  FROM t_application_event WHERE message_court LIKE '[${MARQUE_RUN}] ${MOTIF}%'`);
async function attendreIncidents(p, nb, delai) {
  const t0 = Date.now(); let r = incidents(), prec = null;
  while (Date.now() - t0 < delai && (r.split(' ## ').filter(Boolean).length < nb || r !== prec)) { prec = r; await p.waitForTimeout(1500); r = incidents(); }
  return r;
}
const idsRun = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", id, "'")), "''") FROM t_application_event WHERE message_court LIKE '%${MARQUE_RUN}%'`);
function nettoyerIncidents() {
  const ids = idsRun();
  q(`DELETE FROM t_application_event_occurrence WHERE event_id IN (${ids}); DELETE FROM t_application_event WHERE id IN (${ids});
     DELETE FROM t_anomalie_employe WHERE message LIKE '%${MARQUE_RUN}%'`);
  return ids;
}

/* etat de l'ecran : bandeau et boutons, et ce qui se trouve reellement au centre du champ produit et du montant recu */
const ecran = (p) => p.evaluate(() => {
  const v = Ext.ComponentQuery.query('doventemanager')[0], hd = v.header;
  const bas = hd.el.getBottom(), maxi = Math.max.apply(null, hd.items.items.filter((i) => i.isVisible()).map((i) => i.el.getBottom()));
  const auPoint = (sel) => { const c = Ext.ComponentQuery.query(sel)[0]; if (!c || !c.rendered) { return false; }
    const r = c.inputEl ? c.inputEl.dom.getBoundingClientRect() : c.el.dom.getBoundingClientRect();
    if (r.width < 20 || r.height < 10 || r.bottom > window.innerHeight || r.right > window.innerWidth) { return false; }
    const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && (c.el.dom === e || c.el.dom.contains(e)); };
  return { bandeau: hd.el.getHeight(), deborde: maxi - bas, titre: v.title, produit: auPoint('doventemanager #contenu #produit'),
    recu: auPoint('doventemanager #contenu #montantRecu'), suspendu: Ext.AbstractComponent.layoutSuspendCount };
});
const saine = (e) => e.deborde <= 0 && e.bandeau >= 40 && e.produit && e.recu && e.suspendu === 0;
const desorganiser = (p) => p.evaluate(() => { const v = Ext.ComponentQuery.query('doventemanager')[0];
  v.el.dom.style.display = 'none'; v.updateLayout(); v.el.dom.style.display = ''; });
async function attendreSaine(p, t0, delai) {
  let e = await ecran(p);
  while (!saine(e) && Date.now() - t0 < delai) { await p.waitForTimeout(100); e = await ecran(p); }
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
        if (corps.messageCourt && corps.messageCourt.indexOf(MARQUE_RUN) < 0) { corps.messageCourt = '[' + MARQUE_RUN + '] ' + corps.messageCourt; }
        return route.continue({ postData: JSON.stringify(corps) });
      } catch (e) { return route.continue(); }
    });
    await p.setViewportSize({ width: 1312, height: 675 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });

    /* 1. ecran sain, aux deux tailles, au comptant puis Assurance + Prescription : aucune fausse alerte */
    await L.nouvelleVente(p);
    const s1 = await ecran(p);
    await L.passerEnAssurance(p);
    await p.locator('text=/^\\s*Prescription\\s*$/').filter({ visible: true }).first().click();
    await p.waitForTimeout(800);
    const s2 = await ecran(p);
    await p.setViewportSize({ width: 1366, height: 700 });
    await p.waitForTimeout(4000);
    const s3 = await ecran(p);
    ok('1. Ecran sain (comptant, Assurance + Prescription, 1312 et 1366 px) : bandeau qui contient ses boutons, champ produit et reglement a leur place',
      [s1, s2, s3].every(saine) && s2.titre === 'VENTE ASSURANCE', JSON.stringify([s1, s2, s3]));
    ok('1. Aucune fausse alerte sur l\'ecran sain', incidents() === '', incidents());
    await p.setViewportSize({ width: 1312, height: 675 });
    await p.waitForTimeout(1500);

    /* 2. ecran desorganise : repare seul en moins de 3 s, un seul incident WARN */
    await desorganiser(p);
    const casse = await ecran(p);
    ok('2. Etat de la photo reproduit : boutons sous le bandeau, champ produit et reglement absents de l\'ecran',
      casse.deborde > 0 && !casse.produit && !casse.recu && casse.suspendu === 0, JSON.stringify(casse));
    const t0 = Date.now();
    const e2 = await attendreSaine(p, t0, 3000);
    ok('2. Ecran remis en page seul en moins de 3 s (bandeau, boutons, champ produit, reglement)', saine(e2) && e2.ms < 3000, JSON.stringify(e2));
    const i2 = await attendreIncidents(p, 1, 15000);
    ok('2. Un seul incident WARN « Écran de vente désorganisé … remis en page automatiquement »',
      /^WARN\|\d+\|Écran de vente désorganisé \(bandeau \d+ px, boutons \d+ px dessous\) : remis en page automatiquement$/.test(i2), i2);

    /* 3. remise en page sans effet : ERROR une fois, attente de 30 s, puis reparation */
    /* ecran desorganise puis remise en page neutralisee, dans la meme tache (avant le releve suivant du filet) */
    await p.evaluate(() => { const v = Ext.ComponentQuery.query('doventemanager')[0];
      v.el.dom.style.display = 'none'; v.updateLayout(); v.el.dom.style.display = '';
      v.__upd = v.updateLayout; v.updateLayout = function () { return this; }; });
    await p.waitForTimeout(6000);
    const i3 = await attendreIncidents(p, 2, 15000);
    const e3 = await ecran(p);
    ok('3. Remise en page sans effet : ERROR « toujours désorganisé » remonte, ecran encore desorganise',
      /ERROR\|\d+\|Écran de vente toujours désorganisé après remise en page/.test(i3) && e3.deborde > 0, i3 + ' ; ' + JSON.stringify(e3));
    await p.evaluate(() => { const v = Ext.ComponentQuery.query('doventemanager')[0]; v.updateLayout = v.__upd; delete v.__upd; });
    await p.waitForTimeout(10000);
    const e3b = await ecran(p);
    ok('3. Pas de nouvelle tentative pendant l\'attente (ecran laisse en l\'etat, aucun incident de plus)', e3b.deborde > 0 && incidents() === i3, JSON.stringify(e3b) + ' ; ' + incidents());
    const e3c = await attendreSaine(p, Date.now(), 30000);
    ok('3. Apres l\'attente, ecran remis en page (remise en page de nouveau active)', saine(e3c), JSON.stringify(e3c));

    /* 4. saisie possible apres reparation (retour au comptant : une vente assurance sans client refuse le produit) */
    await L.choisirType(p, 'Au comptant', '1');
    await L.taperArticle(p, cip);
    const venteId = await L.venteCourante(p); L.noterVente(venteId);
    const lignes = await p.evaluate(() => testextjs.app.getController('VenteCtr').getVnogrid().getStore().getCount());
    ok('4. Saisie possible apres reparation : le produit tape est dans la grille et en base', lignes === 1
      && q(`SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`) === '1', String(lignes));
    await p.waitForTimeout(3000);
    const fin = incidents().split(' ## ').filter(Boolean);
    /* la seconde reparation porte en general le meme message que la premiere : le signalement en double est ecarte par
       la page (un message par ecran) ; deux ou trois incidents selon les mesures, jamais d'autre */
    ok('4. Bilan : seulement les incidents attendus (WARN de reparation, un seul ERROR), rien de plus', fin.length >= 2 && fin.length <= 3
      && fin.some((l) => /^WARN/.test(l)) && fin.filter((l) => /^ERROR\|1\|Écran de vente toujours désorganisé/.test(l)).length === 1
      && fin.every((l) => /^(WARN\|\d+\|Écran de vente désorganisé|ERROR\|1\|Écran de vente toujours)/.test(l)), fin.join(' ## '));
    const autres = sess.erreurs.filter((m) => m.indexOf('ZZE2E') < 0);
    ok('Aucune erreur JavaScript', autres.length === 0, autres.join(' | '));
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    await new Promise((r) => setTimeout(r, 2000));
    const ids = nettoyerIncidents();
    ok('Incidents de l\'execution retires, rien d\'autre', q(`SELECT COUNT(*) FROM t_application_event WHERE message_court LIKE '%${MARQUE_RUN}%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_application_event_occurrence WHERE event_id IN (${ids})`) === '0' && q(ORPHELINES) === orphelinesAvant);
    process.exit(A.bilan() ? 1 : 0);
  }
})();
