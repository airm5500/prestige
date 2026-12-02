/* DELAIS DE LA VENTE AU COMPTANT : AJOUT D'UN PRODUIT ET CLOTURE (question du 02/12, avant le paquet officine).
 *
 * Vrai chemin de l'ecran de vente : menu Ventes, « Nouvelle vente », CIP tape dans le champ produit puis Entree,
 * montant recu tape, « TERMINER LA VENTE », question du ticket : Non.
 * Trois ventes variees : 3 produits differents ; 4 saisies dont un produit tape deux fois (quantite 2) ; 1 produit.
 *
 * Mesures (temps vu par la caissiere, mesure dans le test) :
 *  - ajout : de la touche Entree jusqu'a la grille mise a jour (ligne ajoutee ou quantite changee) ;
 *  - cloture : du clic « TERMINER LA VENTE » jusqu'a la reponse du serveur, puis jusqu'a l'ecran pret (question du
 *    ticket affichee ou nouvelle saisie) ;
 *  plafonds : chaque ajout <= PLAFOND_AJOUT_MS (1 500), mediane <= PLAFOND_AJOUT_MEDIANE_MS (700) ;
 *             chaque cloture (ecran pret) <= PLAFOND_CLOTURE_MS (3 000).
 * Bilan avant / apres, vente par vente : statut clos, lignes et quantites = saisies, montant = somme des lignes ;
 *  un seul reglement et un seul mouvement de caisse, au net ; stock de chaque produit = avant - quantites vendues.
 * Donnees retirees a la fin (ventes, stocks remis). Lancement seul : node src/test/e2e/vente/test-vente-delais-ajout-cloture-0212.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;
const vues = L.vues;

const PLAFOND_AJOUT_MS = Number(process.env.PLAFOND_AJOUT_MS || 1500);
const PLAFOND_AJOUT_MEDIANE_MS = Number(process.env.PLAFOND_AJOUT_MEDIANE_MS || 700);
const PLAFOND_CLOTURE_MS = Number(process.env.PLAFOND_CLOTURE_MS || 3000);
const mediane = (t) => { const s = [...t].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

/* empreinte de la grille de vente : CIP, quantite, montant de chaque ligne */
const empreinte = (p) => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getRange()
  .map((r) => r.get('intCIP') + ':' + r.get('intQUANTITY') + ':' + r.get('intPRICE')).join(',') : ''; }, L.GRILLE);

async function ajouter(p, cip) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 15 });
  const avant = await empreinte(p);
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  const t0 = Date.now();
  await p.keyboard.press('Enter');
  const r = await rep;
  await p.waitForFunction(([g, a]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getRange()
    .map((y) => y.get('intCIP') + ':' + y.get('intQUANTITY') + ':' + y.get('intPRICE')).join(',') !== a; }, [L.GRILLE, avant], { timeout: 60000, polling: 20 });
  const ms = Date.now() - t0;
  await p.waitForTimeout(400);
  return { ms, http: r.status() };
}

async function cloturer(p) {
  const net = await p.evaluate(() => testextjs.app.getController('VenteCtr').current.intPRICE);
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
    if (saisi === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(600);
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 120000 });
  rep.catch(() => {});
  const t0 = Date.now();
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const x = await rep;
  const msServeur = Date.now() - t0;
  /* ecran pret : question du ticket affichee, ou grille videe pour la vente suivante */
  await p.waitForFunction((g) => { const b = Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible());
    const x = Ext.ComponentQuery.query(g)[0]; return b || (x && x.getStore().getCount() === 0); }, L.GRILLE, { timeout: 60000, polling: 20 });
  const msEcran = Date.now() - t0;
  await p.waitForTimeout(500);
  for (let i = 0; i < 5 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  return { http: x.status(), net, msServeur, msEcran };
}

(async () => {
  let sess = null;
  const ajouts = [], clotures = [];
  try {
    C.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4, 5].map((i) => L.produitSimple(60 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : six produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 6 && cips.every(Boolean), cips.join(','));
    const stockAvant = P.map((x) => C.stock(x));
    /* saisies : indices des produits, un produit tape deux fois dans la deuxieme vente */
    const VENTES = [[0, 1, 2], [3, 4, 4, 5], [1]];
    const vendus = P.map(() => 0);

    sess = await C.connecter();
    const p = sess.p;
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    const resultats = [];
    for (let v = 0; v < VENTES.length; v++) {
      await L.nouvelleVente(p);
      for (const i of VENTES[v]) {
        const a = await ajouter(p, cips[i]);
        ajouts.push(a.ms);
        vendus[i]++;
        if (a.http !== 200) { throw new Error('Ajout refusé (' + a.http + ') : ' + cips[i]); }
      }
      const id = await L.venteCourante(p);
      L.noterVente(id);
      const ecranLignes = await empreinte(p);
      const c = await cloturer(p);
      clotures.push(c.msEcran);
      resultats.push({ id, saisies: VENTES[v], c, ecranLignes });
    }

    const maxAjout = Math.max(...ajouts), medAjout = mediane(ajouts);
    ok('Ajout d\'un produit : chaque ajout <= ' + PLAFOND_AJOUT_MS + ' ms, médiane <= ' + PLAFOND_AJOUT_MEDIANE_MS + ' ms',
      maxAjout <= PLAFOND_AJOUT_MS && medAjout <= PLAFOND_AJOUT_MEDIANE_MS, 'médiane ' + medAjout + ' ms, max ' + maxAjout + ' ms, mesures ' + ajouts.join('/'));
    ok('Clôture : écran prêt <= ' + PLAFOND_CLOTURE_MS + ' ms à chaque vente', Math.max(...clotures) <= PLAFOND_CLOTURE_MS,
      'écran ' + clotures.join('/') + ' ms ; serveur ' + resultats.map((r) => r.c.msServeur).join('/') + ' ms');

    /* bilan et rapprochement, vente par vente */
    resultats.forEach((r, n) => {
      const attendu = {};
      r.saisies.forEach((i) => { attendu[P[i].id] = (attendu[P[i].id] || 0) + 1; });
      const lignesBase = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', s) ORDER BY lg_FAMILLE_ID), '') FROM (SELECT lg_FAMILLE_ID, SUM(int_QUANTITY) s`
        + ` FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${r.id}' GROUP BY lg_FAMILLE_ID) t`);
      const attenduTxt = Object.keys(attendu).sort().map((k) => k + ':' + attendu[k]).join(',');
      const v = q(`SELECT CONCAT_WS('|', str_STATUT, int_PRICE, (SELECT SUM(int_PRICE) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID))`
        + ` FROM t_preenregistrement p WHERE lg_PREENREGISTREMENT_ID = '${r.id}'`).split('|');
      const regl = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', type_regelement, montant) SEPARATOR ' ; '), 'aucun') FROM vente_reglement WHERE vente_id = '${r.id}'`);
      const mvt = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', IFNULL(typeReglementId, 'NULL'), montantRegle) SEPARATOR ' ; '), 'aucun') FROM mvttransaction WHERE pkey = '${r.id}'`);
      const ecranTotal = r.ecranLignes.split(',').filter(Boolean).reduce((s, x) => s + Number(x.split(':')[2]), 0);
      ok(`Vente ${n + 1} : close (200), lignes et quantités = saisies, montant = somme des lignes = écran = net`,
        r.c.http === 200 && v[0] === 'is_Closed' && lignesBase === attenduTxt && Number(v[1]) === Number(v[2]) && Number(v[1]) === ecranTotal && Number(v[1]) === r.c.net,
        JSON.stringify({ base: lignesBase, attendu: attenduTxt, vente: v, ecranTotal, net: r.c.net }));
      ok(`Vente ${n + 1} : un seul règlement et un seul mouvement de caisse, au net`, regl === '1/' + r.c.net && mvt === '1/' + r.c.net, regl + ' | ' + mvt);
    });
    const stockApres = P.map((x) => C.stock(x));
    ok('Stock de chaque produit = avant - quantités vendues', P.every((x, i) => stockApres[i] === stockAvant[i] - vendus[i]),
      JSON.stringify({ avant: stockAvant, vendus, apres: stockApres }));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
