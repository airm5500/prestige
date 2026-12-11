/* MISES EN PAGE DE LA REMISE A ZERO DE L'ECRAN DE VENTE (cloture, mise en attente) - demande du 11/12.
 *
 * Constat (sonde et profil Firefox de moaye, nuit du 10 au 11/12) : apres une cloture, la remise a zero de l'ecran
 * (VenteCtr.resetAll) bloque la caisse jusqu'a 1 s ; chaque champ remis a zero, chaque bloc cache relance une mise en
 * page de tout l'ecran (vider la grille, cacher le bloc assure, remettre le titre, montant recu...).
 *
 * Vrai chemin de l'ecran (navigateur, clavier et clics de la caissiere), cinq parcours varies :
 *  1. vente au comptant, trois produits dont un tape deux fois (quantite 2), terminee (montant recu = net) ;
 *  2. vente assurance (client d'essai, tiers payant a 70 %, bon), deux produits, terminee : retour au comptant ;
 *  3. vente au comptant d'un produit, mise en attente ;
 *  4. ecran de 1280 x 600 : vente au comptant d'un produit, terminee ;
 *  5. VENTE_EFFET_CHARGEMENT = actuel (grille rechargee par le serveur ; 1 a 4 en « mieux », valeur par defaut) : vente
 *     au comptant d'un produit, terminee (parametre remis a la fin).
 * Pour chaque remise a zero : nombre de mises en page d'ExtJS (Ext.layout.Context.run) pendant resetAll, au plus
 * PLAFOND_RESET (2 : la mise en page groupee et le recalcul de la hauteur de la grille) ; ecran remis (grille vide, montants a 0, titre VENTE AU COMPTANT, bloc assure cache, type de vente
 * au comptant, curseur dans le champ produit) ; ergonomie : la grille remplit la hauteur sans barre de defilement, le
 * bas de l'ecran juste au-dessus du bas de la zone visible (comme fitGridToPanel), et rien ne bouge apres coup.
 * Bilan avant / apres : ventes terminees closes, lignes = saisies, un seul reglement et un seul mouvement de caisse ;
 * stock = avant - quantites vendues (la vente en attente ne sort rien) ; aucune erreur JavaScript ; jeu d'essai retire.
 *
 * Verrou du domaine pris et leve. Lancement seul, par exemple sur domain2 (copie capitale) :
 *   DB_TEST=capitale E2E_BASE_LIBRE=1 BASE=http://localhost:9080/prestige E2E_DOMAINE=domain2
 *   [E2E_SOURCES=<webapp de la branche>] node src/test/e2e/vente/test-mises-en-page-cloture-1112.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

/* ---------- verrou du domaine, avant toute ecriture du jeu d'essai ---------- */
const DOMAINE = process.env.E2E_DOMAINE || 'domain1';
const VERROU = path.join('D:/projet/p3', 'verrou-tests-ecran-' + DOMAINE);
let verrouPris = false;
for (;;) {
  try {
    fs.mkdirSync(VERROU);
    fs.writeFileSync(path.join(VERROU, 'qui'), 'mises en page cloture (' + DOMAINE + '), pid ' + process.pid + ', ' + new Date().toISOString());
    verrouPris = true; break;
  } catch (e) {
    if (e.code !== 'EEXIST') { throw e; }
    console.log('   verrou occupe ' + VERROU + ', attente...');
    execFileSync(process.execPath, ['-e', 'setTimeout(()=>{},5000)']);
  }
}
const leverVerrou = () => { if (verrouPris) { try { fs.rmSync(VERROU, { recursive: true, force: true }); } catch (e) { /* */ } verrouPris = false; } };
process.on('exit', leverVerrou);

const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = A;
const vues = L.vues;

/* une mise en page groupee, plus au besoin le recalcul de la hauteur de la grille (fitGridToPanel) */
const PLAFOND_RESET = Number(process.env.PLAFOND_RESET || 2);
const RESERVE = 10; // fitGridToPanel : le bas de l'ecran de vente RESERVE px au-dessus du bas de la zone visible

/* compteur des mises en page et releve de chaque remise a zero (instance du controleur, appels internes compris) */
async function instrumenter(p) {
  await p.evaluate(() => {
    if (window.__reset) { return; }
    const C = Ext.layout.Context.prototype; window.__mep = { runs: 0 };
    const run = C.run; C.run = function () { __mep.runs++; return run.apply(this, arguments); };
    window.__reset = [];
    const v = testextjs.app.getController('VenteCtr'), reset = v.resetAll;
    v.resetAll = function () {
      const a = __mep.runs, t = performance.now();
      try { return reset.apply(this, arguments); } finally {
        window.__geo = function (ctl) {
          const grid = ctl.getVnogrid(), cp = Ext.getCmp('content-panel'), view = ctl.getDoventemanager();
          let ecart = null, defile = null;
          try { ecart = Math.round(cp.body.getViewRegion().bottom - view.getEl().getRegion().bottom); } catch (e) { /* */ }
          let haut = null;
          try { const d = cp.body.dom; defile = d.scrollHeight > d.clientHeight + 1; haut = d.scrollTop; } catch (e) { /* */ }
          return { minH: grid ? grid.minHeight : null, h: grid ? grid.getHeight() : null, ecart, defile, haut, rempli: !!ctl._gridFillMode };
        };
        __reset.push(Object.assign({ runs: __mep.runs - a, ms: Math.round(performance.now() - t) }, __geo(this)));
      }
    };
  });
}
const nbResets = (p) => p.evaluate(() => window.__reset.length);
async function attendreReset(p, n) {
  await p.waitForFunction((x) => window.__reset.length > x, n, { timeout: 60000, polling: 20 });
  const r = await p.evaluate(() => window.__reset[window.__reset.length - 1]);
  await p.waitForTimeout(1800); // differes de l'ecran (curseur, hauteur de la grille, listes)
  const apres = await p.evaluate(() => {
    const v = testextjs.app.getController('VenteCtr'), g = v.getVnogrid(), f = (s) => Ext.ComponentQuery.query(s)[0];
    const num = (c) => (c ? Number(String(c.getValue() === null ? 0 : c.getValue()).replace(/[^\d-]/g, '')) || 0 : null);
    const actif = document.activeElement, produit = v.getVnoproduitCombo();
    return Object.assign({ lignes: g.getStore().getCount(), recu: num(f('doventemanager #contenu #montantRecu')), net: num(v.getMontantNet()),
      total: num(v.getTotalField()), titre: v.getDoventemanager().title, assure: v.getAssureContainer().isVisible(),
      type: v.getSafeComboValue('getTypeVenteCombo', '?'), courant: !!v.current,
      curseurProduit: !!(produit && produit.inputEl && actif === produit.inputEl.dom) }, window.__geo(v));
  });
  return { r, apres };
}
function controler(nom, x, apresAssurance) {
  const { r, apres } = x;
  ok(nom + ' : au plus ' + PLAFOND_RESET + ' mise(s) en page pendant la remise a zero', r.runs <= PLAFOND_RESET, r.runs + ' mise(s) en page, ' + r.ms + ' ms');
  ok(nom + ' : ecran remis (grille vide, montants a 0, VENTE AU COMPTANT, bloc assure cache, type comptant, plus de vente courante)',
    apres.lignes === 0 && apres.recu === 0 && apres.net === 0 && apres.total === 0 && apres.titre === 'VENTE AU COMPTANT' && !apres.assure
    && apres.type === '1' && !apres.courant, JSON.stringify(apres));
  ok(nom + ' : curseur dans le champ produit', apres.curseurProduit, JSON.stringify(apres));
  /* grille etiree : bas de l'ecran a RESERVE px du bas de la zone visible, sans defilement ; grille au plancher (250, petit
     ecran) : le defilement est voulu, mais la grille ne doit pas laisser de place vide sous l'ecran */
  /* Apres une vente assurance, defaut anterieur constate le 11/12, identique avant et apres cette correction : le bas de
     l'ecran reste 86 px au-dessus du bas de la zone visible, la grille agrandie ne le deplace pas (autre bloc qui fixe la
     hauteur). Ce cas ne controle que l'absence de defilement et la stabilite ; le defaut est suivi a part. */
  const bienPlace = (g) => g.rempli && g.ecart !== null && (apresAssurance ? g.defile === false
    : g.minH > 251 ? Math.abs(g.ecart - RESERVE) <= 3 && g.defile === false : g.ecart <= RESERVE + 3);
  ok(nom + (apresAssurance ? ' : grille sans defilement' : ' : grille a pleine hauteur sans defilement') + ', des la fin de la remise a zero',
    bienPlace(r), JSON.stringify(r));
  ok(nom + ' : rien ne bouge apres coup (hauteur, position et defilement identiques)', bienPlace(apres) && Math.abs(apres.h - r.h) <= 1
    && Math.abs(apres.ecart - r.ecart) <= 1 && apres.haut === r.haut, 'fin ' + JSON.stringify(r) + ' ; apres ' + JSON.stringify(apres));
}

/* ---------- gestes de la caissiere ---------- */
const empreinte = (p) => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getRange()
  .map((r) => r.get('intCIP') + ':' + r.get('intQUANTITY')).join(',') : ''; }, L.GRILLE);
async function ajouter(p, cip) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 15 });
  const avant = await empreinte(p);
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  const r = await rep;
  await p.waitForFunction(([g, a]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getRange()
    .map((y) => y.get('intCIP') + ':' + y.get('intQUANTITY')).join(',') !== a; }, [L.GRILLE, avant], { timeout: 60000, polling: 20 });
  await p.waitForTimeout(400);
  if (r.status() !== 200) { throw new Error('Ajout refuse (' + r.status() + ') : ' + cip); }
}
async function terminerComptant(p) {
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
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const x = await rep;
  await p.waitForTimeout(700);
  for (let i = 0; i < 5 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  return { http: x.status(), net };
}

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const TP = A.tiersPayant('MEP', '1');
    const P = [0, 1, 2, 3].map((i) => L.produitSimple(80 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Precondition : quatre produits distincts a CIP unique', new Set(P.map((x) => x.id)).size === 4 && cips.every(Boolean), cips.join(','));
    const stockAvant = P.map((x) => A.stock(x));
    const vendus = P.map(() => 0);
    const closes = [];

    sess = await A.connecter();
    const { p, api } = sess;
    await A.clientAssure(api, 'MEP', [{ tp: TP, taux: 70 }]);
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });

    /* 1. comptant, trois produits dont un en quantite 2, termine */
    await L.nouvelleVente(p);
    await instrumenter(p);
    for (const i of [0, 1, 1, 2]) { await ajouter(p, cips[i]); }
    const v1 = await L.venteCourante(p); L.noterVente(v1);
    let n = await nbResets(p);
    const c1 = await terminerComptant(p);
    controler('1. comptant termine', await attendreReset(p, n));
    [0, 1, 1, 2].forEach((i) => vendus[i]++);
    closes.push({ id: v1, saisies: [0, 1, 1, 2], c: c1 });

    /* 2. assurance, deux produits, terminee */
    await L.nouvelleVente(p);
    await L.passerEnAssurance(p);
    await L.choisirClient(p, A.MARQUE + ' MEP');
    await L.saisirBon(p, 1, A.MARQUE + '-BON-MEP');
    await L.taperArticle(p, cips[3]);
    await L.taperArticle(p, cips[0]);
    const v2 = await L.venteCourante(p); L.noterVente(v2);
    n = await nbResets(p);
    const c2 = await L.terminerVente(p);
    ok('2. assurance : cloture acceptee', c2.http === 200 && c2.success === true, JSON.stringify(c2).slice(0, 200));
    controler('2. assurance terminee (retour au comptant)', await attendreReset(p, n), true);
    [3, 0].forEach((i) => vendus[i]++);
    closes.push({ id: v2, saisies: [3, 0], c: c2 });

    /* 3. comptant, un produit, mis en attente */
    await L.nouvelleVente(p);
    await ajouter(p, cips[2]);
    const v3 = await L.venteCourante(p); L.noterVente(v3);
    n = await nbResets(p);
    await vues.cliquer(p, 'doventemanager #btnStandBy');
    controler('3. mise en attente', await attendreReset(p, n));
    ok('3. vente en attente : aucune sortie de stock', L.mouvementsStock(v3) === 'aucun', L.mouvementsStock(v3));

    /* 4. ecran 1280 x 600, comptant, un produit, termine */
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(800);
    await L.nouvelleVente(p);
    await ajouter(p, cips[3]);
    const v4 = await L.venteCourante(p); L.noterVente(v4);
    n = await nbResets(p);
    const c4 = await terminerComptant(p);
    controler('4. 1280 x 600, comptant termine', await attendreReset(p, n));
    vendus[3]++;
    closes.push({ id: v4, saisies: [3], c: c4 });

    /* 5. VENTE_EFFET_CHARGEMENT = actuel (la grille est rechargee par le serveur au lieu d'etre videe sur place, comme en
       « mieux », valeur par defaut des parcours 1 a 4), ecran 1500 x 900, comptant, un produit, termine */
    A.parametre('VENTE_EFFET_CHARGEMENT', 'actuel');
    await p.setViewportSize({ width: 1500, height: 900 });
    await p.waitForTimeout(800);
    await L.nouvelleVente(p);
    ok('5. parametre relu a l\'ouverture de l\'ecran : mode actuel', await p.evaluate(() => testextjs.app.getController('VenteCtr').modeEffet()) === 'actuel');
    await ajouter(p, cips[1]);
    const v5 = await L.venteCourante(p); L.noterVente(v5);
    n = await nbResets(p);
    const c5 = await terminerComptant(p);
    controler('5. mode actuel, comptant termine', await attendreReset(p, n));
    vendus[1]++;
    closes.push({ id: v5, saisies: [1], c: c5 });

    /* bilan avant / apres, vente par vente */
    closes.forEach((x, k) => {
      const attendu = {};
      x.saisies.forEach((i) => { attendu[P[i].id] = (attendu[P[i].id] || 0) + 1; });
      const attenduTxt = Object.keys(attendu).sort().map((id) => id + ':' + attendu[id]).join(',');
      const base = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', s) ORDER BY lg_FAMILLE_ID), '') FROM (SELECT lg_FAMILLE_ID, SUM(int_QUANTITY) s`
        + ` FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${x.id}' GROUP BY lg_FAMILLE_ID) t`);
      const statut = q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${x.id}'`);
      const regl = q(`SELECT COUNT(*) FROM vente_reglement WHERE vente_id = '${x.id}'`);
      const mvt = q(`SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${x.id}'`);
      ok(`Bilan vente ${k + 1} : close, lignes = saisies, un reglement, un mouvement de caisse`,
        x.c.http === 200 && statut === 'is_Closed' && base === attenduTxt && regl === '1' && mvt === '1',
        JSON.stringify({ statut, base, attendu: attenduTxt, regl, mvt }));
    });
    const stockApres = P.map((x) => A.stock(x));
    ok('Bilan : stock de chaque produit = avant - quantites vendues (attente exclue)', P.every((x, i) => stockApres[i] === stockAvant[i] - vendus[i]),
      JSON.stringify({ avant: stockAvant, vendus, apres: stockApres }));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    leverVerrou();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
