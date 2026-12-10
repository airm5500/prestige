/* SUPPORT DU 09/12 (MOAYE) : TRACE DES DOUBLES DEMANDES DE CLOTURE
 *
 * moaye recoit des secondes demandes de cloture (51 le 09/12) dont on ignore l'origine : ni le clavier (test
 * test-double-entree-cloture-0912), ni le reseau (la caisse est sur le serveur). Chaque envoi de cloture porte
 * desormais un identifiant, son numero d'envoi pour la vente et ce qui l'a declenche ; sur une double demande, le
 * serveur ecrit les deux envois cote a cote et conclut.
 *
 * Deux origines jouees sur l'ecran de vente (comptant, question d'impression active comme a moaye) :
 *   A. la MEME requete renvoyee a l'identique juste apres la reponse (ce que ferait le navigateur) :
 *      conclusion attendue « meme envoi recu deux fois », un seul identifiant ;
 *   B. l'ECRAN relance la cloture pendant la question d'impression : ignoree depuis le 10/12 ; trace verifiee sur le
 *      second envoi d'un poste d'avant ;
 *      conclusion attendue « l'ecran a envoye deux fois », envois n° 1 puis n° 2, declencheur nomme.
 * Dans les deux cas : vente encaissee une fois. Tout est retire a la fin.
 * Lancement seul : node src/test/e2e/vente/test-trace-double-cloture-0912.js
 */
const fs = require('fs');
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q, exec } = L;
const ENV = require('../outils/poste');

const FILTRE = " AND f.int_PRICE BETWEEN 1000 AND 9000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
  + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND COALESCE(f.is_scheduled, 0) = 0';

const tailleJournal = () => { try { return fs.statSync(ENV.JOURNAL_SERVEUR).size; } catch (e) { return 0; } };
const journalDepuis = (depuis) => { try { return fs.readFileSync(ENV.JOURNAL_SERVEUR).slice(depuis).toString('utf8'); } catch (e) { return ''; } };

(async () => {
  let sess = null, debutTest = null;
  try {
    A.ouvrirCaisse();
    /* evenements du support crees par le test (retires a la fin) ; ceux qui existaient deja sont seulement comptes */
    debutTest = q('SELECT NOW(3)');
    const evenement = (cat) => q("SELECT IFNULL(MAX(CONCAT(occurrences, '|', payload_json)), '') FROM t_application_event"
      + " WHERE message_court = 'Double demande de cloture (" + cat + ")'");
    A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '1');
    const produits = [0, 1].map((i) => A.produit(70 + i, 50, FILTRE));
    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
    const envois = [];
    p.on('request', (r) => { if (/\/vente\/cloturer\/vno/.test(r.url()) && r.method() === 'POST') { envois.push(r.postData() || ''); } });

    const preparer = async (k) => {
      if (k > 0) { await L.nouvelleVente(p).catch(() => {}); }
      await L.taperArticle(p, L.cip(produits[k]));
      const venteId = await L.venteCourante(p);
      L.noterVente(venteId);
      const net = p.waitForResponse((x) => /\/vente\/net\//.test(x.url()), { timeout: 30000 }).catch(() => null);
      await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
      await net;
      await p.waitForTimeout(1200);
      if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); }
      const montant = Number(q(`SELECT IFNULL(SUM(int_PRICE), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`));
      await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(montant), { delay: 40 });
      await p.waitForTimeout(400);
      return venteId;
    };
    const fermerQuestions = async () => {
      for (let i = 0; i < 4 && await vues.texteMessage(p); i++) {
        const m = await vues.texteMessage(p);
        await vues.repondre(p, /imprimer le ticket/i.test(m) ? 'no' : 'ok').catch(() => {});
        await p.waitForTimeout(600);
      }
    };
    const corps = (venteId) => envois.filter((e) => e.includes(venteId)).map((e) => { try { return JSON.parse(e); } catch (x) { return {}; } });
    const ligneJournal = (texte, venteId) => (texte.split(/\r?\n/).find((l) => l.includes('Double demande de cloture sur la vente ' + venteId)) || '');

    /* A. la meme requete renvoyee a l'identique */
    const debutA = tailleJournal();
    const venteA = await preparer(0);
    const repA = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 60000 });
    await p.keyboard.press('Enter');
    const premiere = await repA;
    const renvoi = await p.evaluate(async (corpsBrut) => (await fetch('../api/v1/vente/cloturer/vno', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: corpsBrut })).json(), premiere.request().postData());
    await p.waitForTimeout(1500);
    await fermerQuestions();
    const cA = corps(venteA);
    ok('A. La demande de clôture porte un identifiant, un numéro d\'envoi et son déclencheur',
      cA.length >= 1 && !!cA[0].essaiCloture && cA[0].envoiCloture === 1 && /keydown/.test(cA[0].declencheurCloture || ''), JSON.stringify(cA.map((c) => [c.essaiCloture, c.envoiCloture, c.declencheurCloture])));
    ok('A. Le renvoi est identique au premier envoi (même identifiant)', cA.length === 2 && !!cA[0].essaiCloture && cA[0].essaiCloture === cA[1].essaiCloture,
      cA.map((c) => c.essaiCloture).join(' / '));
    ok('A. Le renvoi reçoit un succès sans rien rejouer', renvoi && renvoi.success === true, JSON.stringify(renvoi).slice(0, 200));
    const lA = ligneJournal(journalDepuis(debutA), venteA);
    ok('A. Journal du serveur : « même envoi reçu deux fois », un seul identifiant',
      /meme envoi recu deux fois/.test(lA) && cA.length === 2 && lA.split(cA[0].essaiCloture || '§').length - 1 === 2, lA.slice(0, 400));
    const evA = evenement('renvoi du navigateur');
    ok('A. Écran du support : événement « renvoi du navigateur », origine dans son contenu', /meme envoi recu deux fois/.test(evA), evA.slice(0, 300));
    ok('A. Vente encaissée une fois', q(`SELECT COUNT(*) FROM mvttransaction WHERE vente_id = '${venteA}'`) === '1');

    /* B. l'ecran relance la cloture pendant la question d'impression. Depuis le 10/12 (plaque, moaye), l'ecran
     * l'ignore : la vente encaissee est notee jusqu'a la remise a zero (test-vente-double-cloture-question-ticket-1012).
     * La trace du serveur reste verifiee avec le second envoi tel que l'ecran d'avant le faisait partir (n° 2, nouvel
     * identifiant, declencheur doCloture) : les postes pas encore mis a jour continuent d'en envoyer. */
    const debutB = tailleJournal();
    const venteB = await preparer(1);
    const repB = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 60000 });
    await p.keyboard.press('Enter');
    const premiereB = await repB;
    await p.waitForTimeout(600);
    const question = /imprimer le ticket/i.test(await vues.texteMessage(p));
    let relanceEcran = 0;
    const compter = (x) => { if (/\/vente\/cloturer\//.test(x.url())) { relanceEcran++; } };
    p.on('request', compter);
    await p.evaluate(() => testextjs.app.getController('VenteCtr').doCloture());
    await p.waitForTimeout(2000);
    p.off('request', compter);
    ok('B. Relance de l\'écran pendant la question : aucune seconde demande ne part', relanceEcran === 0, relanceEcran + ' demande(s)');
    const second = JSON.parse(premiereB.request().postData());
    second.essaiCloture = 'b2-' + Date.now().toString(36);
    second.envoiCloture = 2;
    second.declencheurCloture = 'keydown:Enter ; doCloture < onMontantRecuVnoKey';
    await p.evaluate(async (c) => (await fetch('../api/v1/vente/cloturer/vno', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: c })).json(), JSON.stringify(second));
    await p.waitForTimeout(1500);
    await fermerQuestions();
    const cB = corps(venteB);
    ok('B. Question d\'impression affichée au moment du second envoi', question);
    ok('B. Second envoi (poste d\'avant) : identifiants différents, n° 1 puis n° 2, second déclencheur nommé (doCloture)',
      cB.length === 2 && cB[0].essaiCloture && cB[0].essaiCloture !== cB[1].essaiCloture && cB[0].envoiCloture === 1 && cB[1].envoiCloture === 2
      && /doCloture/.test(cB[1].declencheurCloture || ''), JSON.stringify(cB.map((c) => [c.essaiCloture, c.envoiCloture, c.declencheurCloture])));
    const lB = ligneJournal(journalDepuis(debutB), venteB);
    ok('B. Journal du serveur : « l\'écran a envoyé deux fois », les deux identifiants et le déclencheur',
      /l'ecran a envoye deux fois/.test(lB) && cB.length === 2 && lB.includes(cB[0].essaiCloture) && lB.includes(cB[1].essaiCloture) && /doCloture/.test(lB), lB.slice(0, 500));
    const evB = evenement("second envoi de l''ecran");
    ok('B. Écran du support : événement « second envoi de l\'écran », origine dans son contenu', /l'ecran a envoye deux fois/.test(evB), evB.slice(0, 300));
    ok('B. Vente encaissée une fois', q(`SELECT COUNT(*) FROM mvttransaction WHERE vente_id = '${venteB}'`) === '1');
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    if (debutTest) try { exec("DELETE FROM t_application_event WHERE message_court LIKE 'Double demande de cloture (%' AND created_at >= '" + debutTest + "'"); } catch (e) { console.log('  (support) ' + e.message.split('\n')[0]); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
