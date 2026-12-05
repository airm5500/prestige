/* ENTREE DE TROP APRES LA VALIDATION D'UNE VENTE (retour du 05/12).
 *
 * Constat : vente au comptant ou prevente reprise, validee par Entree sur « montant recu ». Un second Entree (double
 * appui, touche tenue, Entree de la douchette, double clic sur « Terminer la vente ») arrive sur l'ecran deja vide :
 * fenetre « Le net a payer sera recalculer », alors que la vente est close et le ticket parti ; apres OK, le curseur
 * ne revient pas dans « Produit ».
 * Cause : doCloture / doClotureCore relancent la validation sans verifier qu'une vente est ouverte.
 *
 * Cas varies (produits et prix differents, quantite 1, 2 et 3, une ou deux lignes) :
 *  1. comptant, 1 ligne, deux Entree a 60 ms ;
 *  2. comptant, 2 lignes, trois Entree : 60 ms puis 800 ms (ecran deja vide) ;
 *  3. comptant, 1 ligne, double clic sur « Terminer la vente » ;
 *  4. prevente reprise (quantite 2) par le scan de sa reference, deux Entree a 60 ms ;
 *  5. prevente reprise (quantite 3), Entree puis Entree une seconde apres ;
 *  6. temoin : comptant, un seul Entree.
 * Controles par cas : aucune fenetre ; curseur dans « Produit » ; aucune nouvelle vente ouverte par les Entree de trop ;
 * bilan : la vente close une seule fois (statut, un reglement, une recette, une transaction), stock du produit = avant
 * - quantite, une seule fois ; rapprochement : net affiche avant validation = montant en base = montant du reglement ;
 * aucune erreur JavaScript. Jeu d'essai retire a la fin.
 * A jouer dans les trois modes de VENTE_EFFET_CHARGEMENT (MODE=actuel, simple, mieux ; mieux par defaut) :
 *   MODE=simple BASE=http://localhost:11090/prestige PAYARA_DOMAINE=domain4 node src/test/e2e/vente/test-vente-entree-apres-validation-0512.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;
const vues = L.vues;

const RECU = 'doventemanager #contenu #montantRecu';
const NET = 'doventemanager #contenu #montantNet';
const PREV = 'doventemanager #preventeSearchField';

const stock = (id) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${id}' AND lg_EMPLACEMENT_ID = '1'`));
const bilan = (id) => q(`SELECT CONCAT_WS('|', p.str_STATUT, p.int_PRICE,
  (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),
  (SELECT IFNULL(SUM(r.montant), 0) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM t_recettes x WHERE x.str_REF_FACTURE = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM mvttransaction m WHERE m.vente_id = p.lg_PREENREGISTREMENT_ID))
  FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`);
const ventesOuvertesAdmin = () => Number(q(`SELECT COUNT(*) FROM t_preenregistrement WHERE str_STATUT = 'is_Process' AND lg_USER_ID = '${C.etat.admin || ''}' AND dt_CREATED >= NOW() - INTERVAL 1 HOUR`));

async function espion(p) {
  await p.evaluate(() => {
    window.__msgs = window.__msgs || [];
    if (window.__espion) { return; }
    window.__espion = true;
    const orig = Ext.MessageBox.show;
    /* la boite d'attente du mode « actuel » (« Veuillez patienter ») n'est pas une fenetre de message */
    Ext.MessageBox.show = function (cfg) { if (!(cfg && cfg.wait)) { window.__msgs.push(String(cfg && cfg.msg || '').replace(/<[^>]+>/g, ' ').slice(0, 120)); } return orig.apply(this, arguments); };
  });
}
const vider = (p) => p.evaluate(() => window.__msgs.splice(0));

async function taper(p, sel, texte) {
  await vues.cliquer(p, sel);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(texte, { delay: 15 });
}

/* produit choisi dans la liste, quantite tapee dans son champ, Entree (comme test-comptant-associer-client-0412) */
const QTE = 'doventemanager #contenu [xtype=fieldcontainer] #qtyField';
async function ajouter(p, cip, qte) {
  await taper(p, L.CHAMP_PRODUIT, cip);
  await p.locator('.x-boundlist-item:visible').filter({ hasText: cip }).first().click();
  await p.waitForFunction((s) => { const f = Ext.ComponentQuery.query(s)[0]; return f && document.activeElement === f.inputEl.dom; }, QTE, { timeout: 15000 }).catch(() => {});
  await vues.cliquer(p, QTE);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
  const r = p.waitForResponse((x) => /\/vente\/add\/(vno|item)/.test(x.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await r;
  await p.waitForTimeout(1500);
  for (let i = 0; i < 3 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); }
}

/* montant recu tape apres l'arrivee du net (le geste rapide est un autre sujet, note a part), puis la validation */
async function valider(p, geste) {
  await vues.cliquer(p, RECU);
  await p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr'); return c.netAmountToPay && !c.toRecalculate; }, null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(500);
  const net = await p.evaluate((s) => Number(String(Ext.ComponentQuery.query(s)[0].getValue()).replace(/\D/g, '')), NET);
  await taper(p, RECU, String(net));
  await p.waitForTimeout(600);
  await vider(p);
  const clotures = [];
  const ecoute = (x) => { if (/\/vente\/cloturer/.test(x.url())) { clotures.push(x.status()); } };
  p.on('response', ecoute);
  const tickets = [];
  const ecouteT = (x) => { if (/\/vente\/ticket/.test(x.url())) { tickets.push(x.status()); } };
  p.on('response', ecouteT);
  await geste(p);
  await p.waitForTimeout(5000);
  p.off('response', ecoute);
  p.off('response', ecouteT);
  const msgs = await vider(p);
  const visible = await vues.texteMessage(p);
  if (visible) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(800); }
  const focus = await p.evaluate((s) => { const f = Ext.ComponentQuery.query(s)[0]; return !!(f && f.inputEl && document.activeElement === f.inputEl.dom); }, L.CHAMP_PRODUIT);
  return { net, msgs, visible: visible.slice(0, 100), focus, clotures, tickets: tickets.length };
}

const entrees = (...attentes) => async (p) => { await p.keyboard.press('Enter'); for (const ms of attentes) { await p.waitForTimeout(ms); await p.keyboard.press('Enter'); } };
const doubleClic = async (p) => { await p.locator('.x-btn').filter({ visible: true }).filter({ hasText: /TERMINER LA VENTE/i }).first().dblclick(); };

(async () => {
  let sess;
  try {
    C.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4, 5, 6].map((i) => L.produitSimple(100 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : sept produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 7 && cips.every(Boolean), cips.join(','));
    C.etat.admin = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + require('../outils/poste').LOGIN + "'");
    /* mode de l'effet de chargement (VENTE_EFFET_CHARGEMENT, V8.0.3 du 02/12), relu a l'ouverture de l'ecran : actuel = boite
     * modale pendant la cloture (les Entree de trop y tombent) ; simple / mieux = sans boite (constat du 05/12) */
    const MODE = process.env.MODE || 'mieux';
    C.parametre('VENTE_EFFET_CHARGEMENT', MODE);
    console.log('VENTE_EFFET_CHARGEMENT = ' + MODE);
    sess = await C.connecter();
    const { p } = sess;
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    const api = (m, u, c) => p.evaluate(([m2, u2, c2]) => new Promise((r) => Ext.Ajax.request({ url: u2, method: m2, jsonData: c2 || undefined,
      success: (x) => { try { r(JSON.parse(x.responseText)); } catch (e) { r({}); } }, failure: (x) => r({ success: false, status: x.status }) })), [m, u, c]);

    const CAS = [
      { nom: '1. comptant, 1 ligne (qté 1), deux Entrée à 60 ms', lignes: [[0, 1]], geste: entrees(60) },
      { nom: '2. comptant, 2 lignes (qté 2 et 3), trois Entrée (60 ms puis 800 ms)', lignes: [[1, 2], [2, 3]], geste: entrees(60, 800) },
      { nom: '3. comptant, 1 ligne (qté 2), double clic sur « Terminer la vente »', lignes: [[3, 2]], geste: doubleClic },
      { nom: '4. prévente reprise (qté 2), deux Entrée à 60 ms', prevente: [4, 2], geste: entrees(60) },
      { nom: '5. prévente reprise (qté 3), Entrée puis Entrée 1 s après', prevente: [5, 3], geste: entrees(1000) },
      { nom: '6. témoin : comptant, 1 ligne (qté 1), un seul Entrée', lignes: [[6, 1]], geste: entrees() }
    ];
    for (const cas of CAS) {
      await L.nouvelleVente(p);
      await espion(p);
      const produits = cas.prevente ? [cas.prevente] : cas.lignes;
      const avant = produits.map(([k]) => stock(P[k].id));
      let id;
      if (cas.prevente) {
        const [k, qte] = cas.prevente;
        const pu = Number(q(`SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '${P[k].id}'`));
        const add = await api('POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: P[k].id, itemPu: pu, qte, qteServie: qte,
          devis: false, prevente: true, remiseId: '', userVendeurId: C.etat.admin });
        id = add.data && add.data.lgPREENREGISTREMENTID;
        L.noterVente(id);
        await api('PUT', '../api/v1/vente/terminerprevente/' + id);
        const ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
        await taper(p, PREV, ref);
        await p.keyboard.press('Enter');
        await p.waitForFunction((v) => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID === v; }, id, { timeout: 20000 });
        await p.waitForTimeout(1500);
      } else {
        for (const [k, qte] of cas.lignes) { await ajouter(p, cips[k], qte); }
        id = await L.venteCourante(p);
        L.noterVente(id);
        await p.keyboard.press('Enter'); /* champ produit vide : net */
        await p.waitForTimeout(1500);
      }
      const ouvertesAvant = ventesOuvertesAdmin();
      const r = await valider(p, cas.geste);
      const b = bilan(id).split('|');
      const apres = produits.map(([k]) => stock(P[k].id));
      const attendu = produits.map(([, qte], i) => avant[i] - qte);
      ok(`${cas.nom} : aucune fenêtre`, r.msgs.length === 0 && !r.visible, JSON.stringify(r.msgs) + ' ' + r.visible);
      ok(`${cas.nom} : curseur dans « Produit »`, r.focus, JSON.stringify(r));
      ok(`${cas.nom} : une seule clôture envoyée, réussie ; un ticket`, r.clotures.length === 1 && r.clotures[0] === 200 && r.tickets === 1, JSON.stringify({ c: r.clotures, t: r.tickets }));
      ok(`${cas.nom} : bilan, vente close une fois (1 règlement, 1 recette, 1 transaction)`, b[0] === 'is_Closed' && b[2] === '1' && b[4] === '1' && b[5] === '1', b.join('|'));
      ok(`${cas.nom} : rapprochement net affiché = montant en base = règlement`, Number(b[1]) === r.net && Number(b[3]) === r.net, `${r.net} / ${b[1]} / ${b[3]}`);
      ok(`${cas.nom} : stock = avant - quantité, une seule fois`, JSON.stringify(apres) === JSON.stringify(attendu), `avant ${avant} après ${apres} attendu ${attendu}`);
      ok(`${cas.nom} : aucune vente ouverte par les Entrée de trop`, ventesOuvertesAdmin() <= ouvertesAvant, `${ouvertesAvant} -> ${ventesOuvertesAdmin()}`);
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || String(e));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
