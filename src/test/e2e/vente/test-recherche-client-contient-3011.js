/* RECHERCHE DES CLIENTS UNIQUEMENT PAR « CONTIENT » (retour du 30/11).
 * « retirer commence par / contient, la recherche est uniquement par contient, ainsi nouveau client ne sera pas tronque ».
 * Avant : un choix « Commence par » (defaut) / « Contient » a cote des champs de recherche des clients, memorise sur le
 * poste ; dans la fenetre « Ajouter un client a la vente » il poussait « Nouveau client » hors de la fenetre a 1280 px.
 *
 * Par l'ecran, a 1280×600, avec l'ancien reglage du poste « Commence par » encore en memoire :
 *  1. vente au comptant, mode ORANGE -> fenetre client : aucun bouton « Commence par » ni « Contient » ; « Nouveau
 *     client » entier, dans la fenetre ; saisie au clavier d'un morceau du milieu du nom (« RCHKOUASS ») puis
 *     « rechercher » : le client d'essai est trouve ; un debut de nom (« ZZRCHKOU ») le trouve aussi ; un morceau
 *     absent ne trouve rien ;
 *  2. Entree dans le champ : meme resultat ;
 *  0. d'abord, gestion des clients : aucun choix, la recherche par un morceau du milieu trouve le client ;
 *  4. toutes les demandes de clients de l'ecran partent en « contient ».
 * Client d'essai et ventes retires a la fin. Lancement seul : node src/test/e2e/vente/test-recherche-client-contient-3011.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const vues = require('../outils/vues');
const { ok, q } = C;
const CS = 'E2E-CONT-3011';

const retirerClient = () => q(`DELETE FROM t_compte_client WHERE lg_CLIENT_ID = '${CS}'; DELETE FROM t_client WHERE lg_CLIENT_ID = '${CS}'`);

(async () => {
  retirerClient();
  q(`INSERT INTO t_client (lg_CLIENT_ID, str_FIRST_NAME, str_LAST_NAME, str_TELEPHONE, str_STATUT, dt_CREATED, lg_TYPE_CLIENT_ID)
     VALUES ('${CS}', 'ZZRCHKOUASSI', 'Adjoua', '07 08 09 10 12', 'enable', NOW(), '6');
     INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, lg_CLIENT_ID, str_STATUT, dt_CREATED) VALUES ('${CS}-c', '${CS}', 'enable', NOW())`);
  C.ouvrirCaisse();
  const P = C.produit(9, 300);
  P.cip = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + P.id + "'");
  const sess = await C.connecter();
  const { p } = sess;
  p.on('pageerror', (x) => console.log('ERREUR JS  ' + String(x.stack).split(String.fromCharCode(10)).slice(0, 6).join(' / ')));
  const modes = [];
  p.on('request', (r) => { if (/\/api\/v1\/client\/(lambda|all|bytype\/|gestion)/.test(r.url())) { const m = /[?&]mode=([^&]*)/.exec(r.url()) || /(?:^|&)mode=([^&]*)/.exec(r.postData() || ''); modes.push(m ? m[1] : '(aucun)'); } });
  try {
    await p.setViewportSize({ width: 1280, height: 600 });
    /* ancien reglage du poste : « Commence par » memorise */
    await p.evaluate(() => localStorage.setItem('prestige.rechercheClient.mode', 'commence'));
    await p.reload(); await p.waitForFunction(() => window.testextjs && testextjs.app, null, { timeout: 60000 }); await p.waitForTimeout(1500);

    /* gestion des clients */
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('clientmanager', {}));
    await p.waitForFunction(() => Ext.ComponentQuery.query('clientgestion').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2000);
    const choix = await p.evaluate(() => { const g = Ext.ComponentQuery.query('clientgestion')[0];
      return { selecteur: !!g.down('#modeRechercheClient'), textes: Array.from(g.getEl().dom.querySelectorAll('.x-btn')).filter((b) => b.offsetParent !== null).map((b) => b.textContent.trim()) }; });
    ok('Gestion des clients : ni « Commence par » ni « Contient »', !choix.selecteur && !choix.textes.some((t) => /^(Commence par|Contient)$/.test(t)), JSON.stringify(choix));
    await vues.cliquer(p, '#rechecher');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('RCHKOUASS', { delay: 30 });
    const gestion = p.evaluate(() => new Promise((ok) => { Ext.ComponentQuery.query('clientgestion')[0].getStore().on('load', (s) => ok(s.collect('lg_CLIENT_ID')), null, { single: true }); setTimeout(() => ok(null), 15000); }));
    await p.keyboard.press('Enter');
    const g = (await gestion) || [];
    ok('Gestion : un morceau du milieu du nom trouve le client', g.includes(CS), JSON.stringify(g).slice(0, 200));

    await L.nouvelleVente(p);
    await L.taperArticle(p, P.cip);
    const v = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').getCurrent(); return c && c.lgPREENREGISTREMENTID; });
    if (v) { C.etat.ventes.push(v); }
    await vues.choisir(p, 'doventemanager #typeReglement', 'ORANGE');
    await p.waitForFunction(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()), null, { timeout: 20000 });
    await p.waitForTimeout(1500);
    const barre = await p.evaluate(() => {
      const w = Ext.ComponentQuery.query('clientLambda').filter((x) => x.isVisible())[0], r = w.getEl().dom.getBoundingClientRect();
      const boutons = Array.from(w.getEl().dom.querySelectorAll('.x-btn')).filter((b) => b.offsetParent !== null);
      const nouveau = boutons.find((b) => /Nouveau client/.test(b.textContent));
      const inner = nouveau && nouveau.querySelector('.x-btn-inner');
      return { textes: boutons.map((b) => b.textContent.trim()),
        nouveau: nouveau ? { droite: Math.round(nouveau.getBoundingClientRect().right), fenetre: Math.round(r.right), entier: inner.scrollWidth <= inner.clientWidth + 1, texte: inner.textContent.trim() } : null };
    });
    ok('Fenêtre client de la vente : ni « Commence par » ni « Contient »', !barre.textes.some((t) => /^(Commence par|Contient)$/.test(t)), JSON.stringify(barre.textes));
    ok('« Nouveau client » entier et dans la fenêtre à 1280×600', !!barre.nouveau && barre.nouveau.entier && barre.nouveau.texte === 'Nouveau client' && barre.nouveau.droite <= barre.nouveau.fenetre, JSON.stringify(barre.nouveau));

    const champ = 'clientLambda{isVisible()} #queryClientLambda';
    const chercher = async (texte, parEntree) => {
      await vues.cliquer(p, champ);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(texte, { delay: 30 });
      const charge = p.evaluate(() => new Promise((ok) => { const g = Ext.ComponentQuery.query('clientLambda{isVisible()} gridpanel')[0];
        g.getStore().on('load', (s) => ok(s.getRange().map((x) => x.get('lgCLIENTID') || x.get('id') || x.get('lg_CLIENT_ID'))), null, { single: true }); setTimeout(() => ok(null), 15000); }));
      if (parEntree) { await p.keyboard.press('Enter'); } else { await vues.cliquer(p, 'clientLambda{isVisible()} #btnRechercheLambda'); }
      return (await charge) || [];
    };
    let ids = await chercher('RCHKOUASS');
    ok('Vente : un morceau du milieu du nom (« RCHKOUASS ») trouve le client', ids.includes(CS), JSON.stringify(ids).slice(0, 200));
    ids = await chercher('ZZRCHKOU');
    ok('Vente : un début de nom (« ZZRCHKOU ») le trouve aussi', ids.includes(CS), JSON.stringify(ids).slice(0, 200));
    ids = await chercher('QXZRCHW');
    ok('Vente : un morceau absent ne trouve rien', ids.length === 0, JSON.stringify(ids).slice(0, 200));
    ids = await chercher('HKOUASS', true);
    ok('Vente : Entrée dans le champ, même recherche par « contient »', ids.includes(CS), JSON.stringify(ids).slice(0, 200));
    await vues.cliquer(p, 'clientLambda{isVisible()} button[text=Annuler]').catch(() => {});
    await p.waitForTimeout(600);

    ok('Toutes les recherches de clients sont parties en « contient » (' + modes.length + ' demandes)', modes.length >= 5 && modes.every((m) => m === 'contient'), JSON.stringify(modes));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await p.evaluate(() => localStorage.removeItem('prestige.rechercheClient.mode')).catch(() => {});
    await sess.b.close().catch(() => {});
    C.nettoyer();
    retirerClient();
    ok('Client d\'essai retiré', q(`SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID = '${CS}'`) === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
