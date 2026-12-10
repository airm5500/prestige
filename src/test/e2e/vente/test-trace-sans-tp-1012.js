/* POINT 4 DU 10/12 : trace de diagnostic du message « Veuillez ajouter un tiers-payant à la vente » (défaut suspecté,
 * non reproduit). Le message n'apparaît par l'écran que si aucun bloc TP n'est trouvé : le test l'obtient en vidant
 * les blocs du formulaire des tiers payants (simulation du formulaire vide), puis « AFFICHER NET A PAYER ».
 * Vérifié :
 *   - le message s'affiche exactement comme avant (titre « Message », même texte, un seul bouton OK, aucun calcul du
 *     net envoyé) ;
 *   - une ligne est écrite au journal du serveur (server.log du domaine) et relue : état de la référence
 *     tpContainerForm, blocs TP (formulaire visé, formulaire visible), dernier événement de la grille (ajout), effet de
 *     chargement, heure ; aucune donnée nominative (ni client, ni matricule, ni organisme, ni bon, ni produit) ;
 *   - aucune lenteur : message affiché sans attendre la trace (délai mesuré, plafond 1 s) ;
 *   - au plus 20 lignes par session ;
 *   - le parcours normal (blocs présents) n'écrit aucune trace.
 * Lancement seul : node src/test/e2e/vente/test-trace-sans-tp-1012.js
 */
const fs = require('fs');
const path = require('path');
const C = require('../prix-reference/commun');
const { ok, A } = C;
const JOURNAL = path.join(process.env.PAYARA_DOMAINE || 'D:/payara5/payara5/glassfish/domains/domain1', 'logs', 'server.log');
const lireJournal = () => fs.readFileSync(JOURNAL, 'latin1');
const traces = (depuis) => lireJournal().slice(depuis).split(/\r?\n/).filter((l) => l.includes('Vente sans tiers payant trouve'));

(async () => {
  A.ouvrirCaisse();
  const P1 = C.produitSansReference(13);
  const TP = A.tiersPayant('P4T', '1');
  const sess = await C.connecterEtOuvrirVente();
  const { p, api } = sess;
  const appelsNet = [];
  p.on('request', (r) => { if (/\/vente\/net\/assurance/.test(r.url())) { appelsNet.push(r.url()); } });
  try {
    await A.clientAssure(api, 'P4T', [{ tp: TP, taux: 70 }]);
    await C.passerEnAssurance(p);
    await C.choisirClient(p, C.MARQUE + ' P4T');
    await C.saisirBon(p, 1, C.MARQUE + '-BON-P4T');
    await C.taperArticle(p, C.cip(P1));
    C.noterVente(await C.venteCourante(p));

    /* parcours normal : le net est calcule, aucune trace */
    let depuis = lireJournal().length;
    const net = p.waitForResponse((x) => /\/vente\/net\/assurance/.test(x.url()), { timeout: 30000 });
    await C.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
    await net;
    await p.waitForTimeout(1500);
    if (await C.vues.texteMessage(p)) { await C.vues.repondre(p, 'ok').catch(() => {}); }
    ok('Parcours normal : net calculé, aucune trace au journal', traces(depuis).length === 0, traces(depuis).join(' | '));

    /* retour Codex n 3 : un retrait fait depuis un autre ecran (Devis, meme route) ne doit pas changer le dernier
       evenement de la vente ; ecran de vente masque le temps de la reponse, comme quand Devis est affiche */
    await p.evaluate(() => { const v = Ext.ComponentQuery.query('doventemanager')[0]; v.hide();
      Ext.Ajax.fireEvent('requestcomplete', Ext.Ajax, { status: 200, responseText: '{}' }, { url: '../api/v1/vente/remove/vno/item/ZZE2E-DEVIS-1' });
      v.show(); });
    await p.waitForTimeout(500);

    /* formulaire des TP vide : le message, et sa trace */
    await p.evaluate(() => { const f = testextjs.app.getController('VenteCtr').getTpContainerForm();
      f.items.each((b) => { if (testextjs.app.getController('VenteCtr').champDuBlocTp(b, 'hiddenfield', 'compteTp')) { b.hide(); } });
      f.items.filterBy((b) => b.hidden).each((b) => f.remove(b, true)); });
    depuis = lireJournal().length;
    const nAvant = appelsNet.length;
    const reqTrace = p.waitForRequest((r) => /\/vente\/trace-sans-tp/.test(r.url()), { timeout: 10000 }).catch(() => null);
    const t0 = Date.now();
    await C.vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
    await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible()), null, { timeout: 5000 });
    const delai = Date.now() - t0;
    const boite = await p.evaluate(() => { const m = Ext.ComponentQuery.query('messagebox').find((x) => x.isVisible());
      return { titre: m.title, texte: m.msg ? m.msg.getEl().dom.textContent : m.getEl().dom.textContent,
        boutons: m.query('button').filter((b) => b.isVisible()).map((b) => b.getText()) }; });
    ok('Message inchangé : titre « Message », « Veuillez ajouter un tiers-payant à la vente », un seul bouton OK',
      boite.titre === 'Message' && /Veuillez ajouter un tiers-payant à la vente/.test(boite.texte) && boite.boutons.length === 1 && /ok/i.test(boite.boutons[0]), JSON.stringify(boite));
    ok('Aucun calcul du net envoyé (comportement d\'avant)', appelsNet.length === nAvant, appelsNet.length - nAvant);
    ok('Délai : message affiché sous 1 s, sans attendre la trace', delai < 1000, delai + ' ms');
    const rq = await reqTrace;
    ok('Trace envoyée au serveur', !!rq, rq && rq.url());
    await C.vues.repondre(p, 'ok').catch(() => {});
    let lignes = [];
    for (let i = 0; i < 20 && !lignes.length; i++) { await p.waitForTimeout(500); lignes = traces(depuis); }
    const l = lignes[0] || '';
    ok('Journal : une ligne écrite et relue', lignes.length === 1, lignes.length + ' ligne(s)');
    ok('Journal : référence (détruite, id, visible), blocs TP du formulaire visé et du visible = 0, dernier événement « ajout » (le retrait d’un autre écran ne compte pas), effet, heure',
      /detruite (true|false), id [A-Za-z0-9_-]+, visible (true|false)/.test(l) && /formulaire vise 0, formulaire visible 0/.test(l)
      && /dernier evenement de la grille ajout/.test(l) && /VENTE_EFFET_CHARGEMENT (actuel|simple|mieux|defaut)/.test(l)
      && /heure \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(l), l);
    const interdits = [C.MARQUE + ' P4T', 'ESSAI', C.MARQUE + '-P4T', TP, C.MARQUE + '-BON-P4T', C.cip(P1)];
    ok('Journal : aucune donnée nominative (client, matricule, organisme, bon, produit)', l && interdits.every((x) => !l.includes(x)), l);

    /* plafond : 20 lignes par session au plus */
    depuis = lireJournal().length;
    for (let i = 0; i < 25; i++) { await p.evaluate(() => testextjs.app.getController('VenteCtr').tracerSansTiersPayant()); }
    await p.waitForTimeout(3000);
    ok('Plafond : au plus 20 traces par session (1 déjà écrite, 19 de plus)', traces(depuis).length === 19, traces(depuis).length);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    await sess.b.close();
    C.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
