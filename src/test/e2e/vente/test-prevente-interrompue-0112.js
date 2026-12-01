/* PREVENTE « NON RETROUVEE » AU SCAN (retour du 01/12, point 3) : une prevente chargee a la caisse, puis l'ecran quitte
 * sans la remettre en attente (navigateur ferme, coupure, poste redemarre), passait en « saisie interrompue » apres
 * 2 minutes sans signal. Elle n'etait plus « en attente » : le scan de sa reference repondait « Aucune vente en attente
 * avec ce numero » (en rouge), et le bandeau de son auteur l'abandonnait au bout de 30 s.
 * Choix du 01/12 : une vente reprise de la file (prevente scannee, vente en attente rappelee) dont la saisie est coupee
 * RETOURNE EN ATTENTE ; elle n'est jamais abandonnee et se rappelle par son numero d'un autre poste.
 * Par les vues (admin), SERVICE CLIENT > Ventes > Nouvelle vente, champ « N° ticket / scan » :
 *  0. prevente P (quantite 2) scannee et chargee sur le poste 1 (etat « en cours ») ; le poste 1 est ferme sans mise en
 *     attente ; le signal est date de 3 minutes (temps ecoule) : le serveur la remet lui-meme « en attente », journal
 *     « RETOUR_EN_ATTENTE » (cause SIGNAL_PERDU), chaine du journal intacte, verrou de rappel leve ;
 *  1. poste 2 : scan de la reference de P -> P est chargee ; 35 s plus tard, jamais abandonnee ;
 *  2. poste 2 : P remise en attente par le bouton de l'ecran ; puis scan de son QR -> chargee ;
 *  3. rapprochement ecran = base (quantite, montant) a chaque chargement ; P jamais abandonnee ni retiree ;
 *  4. une prevente ouverte et active sur un autre poste n'est pas chargee : message « en cours de saisie sur un poste »
 *     avec son numero (et non « Aucune vente en attente ») ;
 *  5. reseau coupe puis revenu sur le poste qui tient A : A retourne en attente, puis le poste la retrouve a son signal
 *     suivant (« en cours » sur ce poste, sans rien ressaisir) ;
 *  6. vente rappelee puis onglet ferme : retour en attente tout de suite (cause FERMETURE), jamais « interrompue » ;
 *  aucune erreur JavaScript, aucune fenetre du navigateur ; preventes d'essai retirees.
 * Lancement seul : node src/test/e2e/vente/test-prevente-interrompue-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, texteMessage, repondre } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const produits = q("SELECT f.lg_FAMILLE_ID, f.int_PRICE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE > 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = ''"
  + ' ORDER BY f.int_CIP LIMIT 2').split(/\r?\n/).map((l) => l.split('\t'));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const etat = (id) => q(`SELECT CONCAT_WS('|', IFNULL(etat_saisie, '-'), str_STATUT, b_IS_CANCEL) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const journal = (id) => q(`SELECT CONCAT_WS('|', geste, IFNULL(etat_avant, '-'), IFNULL(etat_apres, '-'), admis, IFNULL(cause, '-')) FROM vente_journal_saisie WHERE vente_id = '${id}' ORDER BY id DESC LIMIT 1`);
/* chaine du journal : chaque ligne des ventes d'essai reprend l'empreinte de la ligne qui la precede */
const chaineCassee = (ids) => q(`SELECT COUNT(*) FROM vente_journal_saisie j JOIN vente_journal_saisie k ON k.id = (SELECT MAX(x.id) FROM vente_journal_saisie x WHERE x.id < j.id) WHERE j.vente_id IN (${ids}) AND j.empreinte_precedente <> k.empreinte`);
const lignes = (id) => q(`SELECT CONCAT_WS('|', p.int_PRICE, (SELECT GROUP_CONCAT(d.int_QUANTITY ORDER BY d.int_QUANTITY) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`);

async function poste(b) {
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  p.erreurs = []; p.dialogues = [];
  p.on('pageerror', (e) => p.erreurs.push(e.message));
  p.on('dialog', (d) => { p.dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  await connexion(p, ENV_E2E.LOGIN, 'e2etest');
  return p;
}
const champ = 'doventemanager #preventeSearchField';
async function nouvelleVente(p) {
  await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
  await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
  await cliquer(p, 'cloturerventemanager #addBtn');
  await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), champ, { timeout: 60000 });
  await p.waitForTimeout(1500);
}
async function scanner(p, texte, nouvelle) {
  if (nouvelle !== false) { await nouvelleVente(p); }
  await cliquer(p, champ);
  await p.waitForTimeout(300);
  await p.keyboard.type(texte, { delay: 10 });
  await p.keyboard.press('Enter');
  await p.waitForTimeout(3500);
  const msg = await texteMessage(p);
  if (msg) { await repondre(p, 'ok').catch(() => {}); }
  const chargee = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID; });
  const statut = await p.evaluate(() => { const x = Ext.ComponentQuery.query('doventemanager #preventeStatut')[0]; return x && x.getEl() ? x.getEl().dom.innerText : ''; });
  const grille = await p.evaluate(() => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
    const l = []; if (g) { g.getStore().each((r) => l.push(Number(r.get('intQUANTITY') || 0))); } return l.sort((x, y) => x - y).join(','); });
  return { chargee, msg, statut, grille };
}
async function enAttente(p, id) {
  await cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnStandBy');
  const fin = Date.now() + 15000;
  while (Date.now() < fin && !etat(id).startsWith('EN_ATTENTE')) { await pause(500); }
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const preventes = [];
  let p1, p2;
  try {
    p1 = await poste(b);
    const api = (m, u, c) => p1.evaluate(([m2, u2, c2]) => new Promise((r) => Ext.Ajax.request({ url: u2, method: m2, jsonData: c2 || undefined,
      success: (x) => { try { r(JSON.parse(x.responseText)); } catch (e) { r({}); } }, failure: (x) => r({ success: false, status: x.status }) })), [m, u, c]);
    const creer = async (k, qte) => {
      const [fid, pu] = produits[k % produits.length];
      const add = await api('POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: fid, itemPu: parseInt(pu, 10), qte, qteServie: qte,
        devis: false, prevente: true, remiseId: '', userVendeurId: ADMIN });
      const id = add.data && add.data.lgPREENREGISTREMENTID;
      preventes.push(id);
      await api('PUT', '../api/v1/vente/terminerprevente/' + id);
      return { id, ref: q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`) };
    };
    const P = await creer(0, 2), A = await creer(1, 3);
    const lignesP = lignes(P.id), lignesA = lignes(A.id);

    /* ---- 0. P chargee sur le poste 1, poste 1 ferme sans mise en attente ---- */
    let r = await scanner(p1, P.ref);
    ok('0. Poste 1 : P scannée et chargée (en cours)', r.chargee === P.id && etat(P.id).startsWith('EN_COURS'), JSON.stringify(r) + ' ' + etat(P.id));
    await p1.context().close();
    p1 = null;
    q(`UPDATE t_preenregistrement SET saisie_signal = NOW() - INTERVAL 3 MINUTE WHERE lg_PREENREGISTREMENT_ID = '${P.id}'`);
    let fin = Date.now() + 90000;
    while (Date.now() < fin && !/^(EN_ATTENTE|INTERROMPUE)/.test(etat(P.id))) { await pause(2000); }
    ok('0. Poste 1 fermé : le serveur remet P « en attente » (jamais « interrompue »)', etat(P.id).startsWith('EN_ATTENTE'), etat(P.id));
    ok('0. Journal : RETOUR_EN_ATTENTE admis, EN_COURS -> EN_ATTENTE, cause FERMETURE ou SIGNAL_PERDU ; chaîne intacte',
      /^RETOUR_EN_ATTENTE\|EN_COURS\|EN_ATTENTE\|1\|(FERMETURE|SIGNAL_PERDU)$/.test(journal(P.id)) && chaineCassee(`'${P.id}'`) === '0', journal(P.id));
    ok('0. Bilan : P inchangée (lignes, quantités, montant), verrou de rappel levé', lignes(P.id) === lignesP
      && q(`SELECT IFNULL(str_RAPPEL_PAR, '') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${P.id}'`) === '', lignes(P.id));

    /* ---- 1. poste 2 : scan de la reference ---- */
    p2 = await poste(b);
    r = await scanner(p2, P.ref);
    ok('1. Poste 2 : scan de la référence de P (retournée en attente) -> P chargée', r.chargee === P.id && etat(P.id).startsWith('EN_COURS'), JSON.stringify(r));
    ok('1. Rapprochement : quantités à l\'écran = base', r.grille === lignesP.split('|')[1], r.grille + ' / ' + lignesP);
    await pause(35000); /* le bandeau « Saisie interrompue » laisse 30 s : P ne doit jamais etre abandonnee */
    ok('1. P jamais abandonnée ni retirée', !/ABANDONNEE|\|1$/.test(etat(P.id)) && lignes(P.id) === lignesP, etat(P.id) + ' ' + lignes(P.id));

    /* ---- 2. remise en attente puis scan du QR ---- */
    if (r.chargee === P.id) {
      await enAttente(p2, P.id);
    }
    r = await scanner(p2, P.id);
    ok('2. Poste 2 : P remise en attente, scan de son QR -> chargée', r.chargee === P.id && r.grille === lignesP.split('|')[1], JSON.stringify(r) + ' ' + etat(P.id));
    if (r.chargee === P.id) {
      await enAttente(p2, P.id);
    }

    /* ---- 4. prevente active sur un autre poste ---- */
    const p3 = await poste(b);
    r = await scanner(p3, A.ref);
    ok('4. Précondition : A ouverte et active sur le poste 3', r.chargee === A.id && etat(A.id).startsWith('EN_COURS'), JSON.stringify(r));
    r = await scanner(p2, A.ref);
    ok('4. Poste 2 : A, active ailleurs, non chargée ; message « en cours de saisie sur un poste », avec son numéro',
      r.chargee !== A.id && /en cours de saisie sur un poste/.test(r.statut) && r.statut.includes(A.ref) && !r.msg, JSON.stringify(r));
    ok('4. Rien n\'a changé pour A (toujours en cours sur le poste 3)', etat(A.id).startsWith('EN_COURS') && lignes(A.id) === lignesA, etat(A.id));

    /* ---- 5. reseau coupe puis revenu sur le poste 3 ---- */
    await p3.route('**/vente-saisie/**/signal', (x) => x.abort());
    q(`UPDATE t_preenregistrement SET saisie_signal = NOW() - INTERVAL 3 MINUTE WHERE lg_PREENREGISTREMENT_ID = '${A.id}'`);
    fin = Date.now() + 90000;
    while (Date.now() < fin && !/^(EN_ATTENTE|INTERROMPUE)/.test(etat(A.id))) { await pause(2000); }
    ok('5. Réseau coupé : A retourne en attente', etat(A.id).startsWith('EN_ATTENTE'), etat(A.id) + ' ' + journal(A.id));
    await p3.unroute('**/vente-saisie/**/signal');
    fin = Date.now() + 45000;
    while (Date.now() < fin && !etat(A.id).startsWith('EN_COURS')) { await pause(1000); }
    const tenueA = await p3.evaluate(() => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID; });
    ok('5. Réseau revenu : le poste 3 retrouve A à son signal suivant (en cours, même vente à l\'écran)',
      etat(A.id).startsWith('EN_COURS') && tenueA === A.id && journal(A.id) === 'SIGNAL_RETROUVE|EN_ATTENTE|EN_COURS|1|-', etat(A.id) + ' ' + journal(A.id));
    await enAttente(p3, A.id);

    /* ---- 6. vente rappelee puis onglet ferme (F5, onglet ou navigateur ferme) ---- */
    const p4 = await poste(b);
    r = await scanner(p4, P.ref);
    ok('6. Poste 4 : P rappelée', r.chargee === P.id && etat(P.id).startsWith('EN_COURS'), JSON.stringify(r));
    await p4.close();
    fin = Date.now() + 20000;
    while (Date.now() < fin && !/^(EN_ATTENTE|INTERROMPUE)/.test(etat(P.id))) { await pause(1000); }
    ok('6. Onglet fermé : P retourne en attente tout de suite (cause FERMETURE), jamais « interrompue »', etat(P.id).startsWith('EN_ATTENTE')
      && journal(P.id) === 'RETOUR_EN_ATTENTE|EN_COURS|EN_ATTENTE|1|FERMETURE', etat(P.id) + ' ' + journal(P.id));
    await p4.context().close();
    ok('Journal : chaîne intacte sur les lignes des ventes d\'essai', chaineCassee(`'${P.id}','${A.id}'`) === '0');
    ok('Bilan : P et A remises en attente, montants et quantités inchangés',
      etat(P.id).startsWith('EN_ATTENTE') && etat(A.id).startsWith('EN_ATTENTE') && lignes(P.id) === lignesP && lignes(A.id) === lignesA,
      etat(P.id) + ' ' + etat(A.id) + ' ' + lignes(P.id) + ' ' + lignes(A.id));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', [p2, p3].every((x) => x.erreurs.length === 0 && x.dialogues.length === 0),
      [p2, p3].map((x) => x.erreurs.concat(x.dialogues).join(' | ')).join(' ; '));
    await p3.context().close();
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    const pr = p2 || await poste(b);
    for (const id of preventes.filter(Boolean)) {
      if (etat(id).startsWith('EN_COURS') || etat(id).startsWith('INTERROMPUE')) { q(`UPDATE t_preenregistrement SET etat_saisie = 'EN_ATTENTE' WHERE lg_PREENREGISTREMENT_ID = '${id}'`); }
      await pr.evaluate((x) => fetch('../api/v1/ventestats/remove/' + x, { method: 'POST' }), id).catch(() => {});
    }
    await b.close();
    const restantes = preventes.filter(Boolean).map((x) => `'${x}'`).join(',') || "''";
    ok('Préventes d\'essai retirées', q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${restantes}) AND str_STATUT IN ('is_Process', 'pending') AND b_IS_CANCEL = 0`) === '0');
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
