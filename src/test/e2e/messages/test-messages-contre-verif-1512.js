/* 15/12 : MESSAGES ENTRE COLLEGUES, points de la contre-verification (Codex), chacun par les vrais clics.
 *
 * Comptes d'essai (ZZE2E, retires a la fin) : A « ZZE2E Awa », B « ZZE2E Bintou », P « ZZE2E Pharma » (pharmacien,
 * droit des taches : onglets Taches / Rapport / Messages), X « ZZE2E Xavier <i>gras</i> » (nom porteur de balises).
 *  1. onglet masque : P a le fil avec A ouvert puis passe sur « Rapport » ; A ecrit : le message reste NON LU tant que
 *     P n'a pas l'onglet « Messages » sous les yeux ; retour sur « Messages » : marque lu, ecran = base ;
 *  2. message arrive entre l'affichage du fil et son marquage lu : seul ce qui etait affiche est marque lu ;
 *  3. changement rapide de collegue (reponse du premier fil lente) : le fil affiche, son titre et les marques lues
 *     sont ceux du dernier collegue clique ; les messages de l'autre restent non lus ;
 *  4. P consulte les « Echanges de » A ; clic sur le toast d'un message recu par P : fil P-B, a lui, avec la reponse ;
 *  5. nom porteur de balises : affiche tel quel dans « Echanges de », la liste des destinataires, la grille des
 *     collegues et le toast (jamais interprete) ;
 *  6. session perdue (cookie retire) : l'interrogation des toasts s'arrete au premier refus (401) ;
 *  7. bilan avant / apres.
 *
 * Lancement : node src/test/e2e/messages/test-messages-contre-verif-1512.js
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const M = require('./commun-messages');
const { ok, q } = A;
const { COMPTES, nomComplet, TABLES_OK, retirer, creerComptes, compte, filBase, filEcran, toasts, espionnerToasts, attendreToast, ouvrirMessages } = M;
const { A: CA, B: CB, P: CP, X: CX } = COMPTES;

const ETIQ = 'ZZE2E-' + Date.now().toString(36);
const etat = (texte) => q(`SELECT IFNULL(GROUP_CONCAT(IF(d.lu_le IS NULL, 'NL', 'LU')), 'ABSENT') FROM t_message_interne_dest d JOIN t_message_interne m ON m.id = d.message_id
  WHERE m.texte = '${texte.replace(/'/g, "''")}'`);
/* envoi de mise en place par l'expediteur (son ecran est teste ailleurs) : c'est la lecture chez le destinataire qui est verifiee ici */
const envoyerApi = (p, cle, texte) => p.evaluate(async ([c, t]) => (await fetch('../api/v1/messages-internes/envoyer', { method: 'POST', credentials: 'same-origin',
  headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ destinataire: c, texte: t }) })).json(), [cle, texte]);
const ecran = (p) => p.evaluate(() => { const m = Ext.ComponentQuery.query('messagesinternes')[0];
  return { de: m.de, moi: m.profil && m.profil.moi, avec: m.avec, titre: m.down('#filTitre').getEl() ? m.down('#filTitre').getEl().dom.innerText.trim() : '',
    reponse: m.down('#barreReponse').isVisible(true), carte: m.down('#zone').getLayout().getActiveItem().getItemId() }; });
async function cliquerConversation(p, nom) {
  const id = await p.evaluate(() => Ext.ComponentQuery.query('messagesinternes #conversations')[0].getView().getEl().dom.id);
  await p.locator('#' + id + ' .x-grid-row', { hasText: nom }).first().click();
}
async function cliquerOnglet(p, itemId) {
  const id = await p.evaluate((i) => Ext.ComponentQuery.query('tachesinternes')[0].down('#' + i).tab.getEl().dom.id, itemId);
  await p.click('#' + id);
  await p.waitForTimeout(600);
}
async function attendreConversation(p, nom, ms) {
  const fin = Date.now() + (ms || 30000);
  while (Date.now() < fin) {
    if (await p.evaluate((n) => Ext.ComponentQuery.query('messagesinternes #conversations')[0].getStore().getRange().some((r) => r.get('nom') === n), nom)) { return true; }
    await p.waitForTimeout(500);
  }
  return false;
}
/* liste deroulante « Echanges de » ouverte par la frappe : textes et balises des elements */
async function listeEchangesDe(p, frappe) {
  await vues.cliquer(p, 'messagesinternes #echangesDe');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(frappe, { delay: 40 });
  await p.waitForTimeout(800);
  return p.evaluate(() => Array.from(document.querySelectorAll('.x-boundlist')).filter((b) => b.offsetParent !== null)
    .reduce((t, b) => t.concat(Array.from(b.querySelectorAll('.x-boundlist-item')).map((i) => ({ texte: i.innerText.trim(), balises: i.querySelectorAll('i,b').length,
      html: i.innerHTML }))), []));
}

(async () => {
  retirer();
  ok('Précondition : tables des messages présentes (migration V8.7.1)', TABLES_OK());
  const AVANT = compte();
  creerComptes(['A', 'B', 'P', 'X']);
  const sessions = [];
  const ouvrir = async (login) => {
    const s = await A.connecter(login);
    s.dialogues = [];
    s.p.on('dialog', (d) => { s.dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await s.p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && !n.getStore().isLoading() && document.getElementById('msg-btn'); }, null, { timeout: 120000 });
    await espionnerToasts(s.p);
    sessions.push(s);
    return s;
  };
  try {
    const pa = (await ouvrir(CA.login)).p;
    const pb = (await ouvrir(CB.login)).p;
    const sp = await ouvrir(CP.login);
    const pp = sp.p;

    /* 1. onglet masque */
    const M1 = ETIQ + ' M1 premier', M2 = ETIQ + ' M2 pendant le rapport';
    await envoyerApi(pa, 'u:' + CP.id, M1);
    await ouvrirMessages(pp);
    ok('1. Précondition : P voit les onglets Tâches, Rapport et Messages', await pp.evaluate(() => { const t = Ext.ComponentQuery.query('tachesinternes')[0];
      return t.down('#ongletRapport').tab.isVisible() && t.down('#ongletMessages').tab.isVisible(); }));
    ok('1. Précondition : la conversation avec A apparaît', await attendreConversation(pp, nomComplet(CA)));
    await cliquerConversation(pp, nomComplet(CA));
    await pp.waitForTimeout(2500);
    ok('1. Fil ouvert à l\'écran : M1 marqué lu', etat(M1) === 'LU', etat(M1));
    await cliquerOnglet(pp, 'ongletRapport');
    await envoyerApi(pa, 'u:' + CP.id, M2);
    const t2 = await attendreToast(pp, (t) => t.texte.indexOf(M2) >= 0, 30000);
    await pp.waitForTimeout(4000);
    ok('1. P sur « Rapport » : toast reçu, mais M2 reste NON LU (fil caché)', !!t2 && etat(M2) === 'NL', etat(M2));
    await cliquerOnglet(pp, 'ongletMessages');
    await pp.waitForTimeout(3000);
    let e = await filEcran(pp), b = filBase(CP.id, CA.id);
    ok('1. Retour sur « Messages » : M2 marqué lu, écran = base ligne par ligne', etat(M2) === 'LU' && JSON.stringify(e) === JSON.stringify(b) && b.length === 2, JSON.stringify({ e, b }));
    await pp.locator('#pmt-pile .pmt-toast .pmt-fermer').evaluateAll((l) => l.forEach((x) => x.click()));

    /* 2. message arrive entre l'affichage et le marquage */
    const M3 = ETIQ + ' M3 affiche', M4 = ETIQ + ' M4 arrive pendant le marquage';
    await envoyerApi(pb, 'u:' + CP.id, M3);
    ok('2. Précondition : la conversation avec B apparaît', await attendreConversation(pp, nomComplet(CB)));
    let retenu = null;
    const reponsesLus = [];
    await pp.route('**/messages-internes/lus', async (r) => {
      if (!retenu) { retenu = true; await envoyerApi(pb, 'u:' + CP.id, M4); await new Promise((x) => setTimeout(x, 500)); }
      await r.continue();
    });
    pp.on('response', async (x) => { if (/messages-internes\/lus$/.test(x.url())) { reponsesLus.push(await x.json().catch(() => ({}))); } });
    await cliquerConversation(pp, nomComplet(CB));
    await pp.waitForTimeout(4000);
    await pp.unroute('**/messages-internes/lus');
    ok('2. Premier marquage : seul M3 (affiché) est marqué, pas M4 arrivé entre-temps', reponsesLus.length > 0 && reponsesLus[0].marques === 1, JSON.stringify(reponsesLus));
    await pp.waitForTimeout(3000);
    e = await filEcran(pp); b = filBase(CP.id, CB.id);
    ok('2. Puis le fil relu affiche M4 et l\'écran = base, ligne par ligne', JSON.stringify(e) === JSON.stringify(b) && b.length === 2, JSON.stringify({ e, b }));
    await pp.locator('#pmt-pile .pmt-toast .pmt-fermer').evaluateAll((l) => l.forEach((x) => x.click()));

    /* 3. changement rapide de collegue */
    const M5 = ETIQ + ' M5 de A', M6 = ETIQ + ' M6 de B';
    /* P quitte le fil (liste des groupes) : aucun fil sous les yeux quand M5 et M6 arrivent */
    await vues.cliquer(pp, 'messagesinternes #btnGroupes');
    await pp.waitForTimeout(800);
    await envoyerApi(pa, 'u:' + CP.id, M5);
    await envoyerApi(pb, 'u:' + CP.id, M6);
    await attendreToast(pp, (t) => t.texte.indexOf(M6) >= 0, 30000);
    await pp.waitForTimeout(2500);
    await pp.route(/messages-internes\/fil\?/, async (r) => {
      if (r.request().url().indexOf(encodeURIComponent(CA.id)) >= 0 || r.request().url().indexOf(CA.id) >= 0) { await new Promise((x) => setTimeout(x, 4000)); }
      await r.continue();
    });
    await vues.cliquer(pp, 'messagesinternes #btnGroupes');
    await pp.waitForTimeout(800);
    const etatM5 = etat(M5), etatM6 = etat(M6);
    await cliquerConversation(pp, nomComplet(CA));
    await pp.waitForTimeout(300);
    await cliquerConversation(pp, nomComplet(CB));
    await pp.waitForTimeout(8000);
    await pp.unroute(/messages-internes\/fil\?/);
    const ec = await ecran(pp);
    const rangees = await pp.evaluate((ids) => Ext.ComponentQuery.query('messagesinternes #fil')[0].getStore().getRange()
      .every((r) => ids.indexOf(r.get('expediteur')) >= 0 && ids.indexOf(r.get('destinataire')) >= 0), [CP.id, CB.id]);
    ok('3. Précondition : M5 et M6 non lus avant les clics', etatM5 === 'NL' && etatM6 === 'NL', etatM5 + '/' + etatM6);
    ok('3. Clic A puis B (A lent) : titre « Échanges avec ZZE2E Bintou » et lignes du fil P-B seulement', ec.avec === CB.id && /Bintou/.test(ec.titre) && rangees, JSON.stringify(ec) + ' rangees=' + rangees);
    ok('3. M6 (B) marqué lu, M5 (A, jamais affiché) reste non lu', etat(M6) === 'LU' && etat(M5) === 'NL', etat(M6) + '/' + etat(M5));
    e = await filEcran(pp); b = filBase(CP.id, CB.id);
    ok('3. Fil affiché = base P-B, ligne par ligne', JSON.stringify(e) === JSON.stringify(b), JSON.stringify({ e, b }));

    /* 4. P consulte les echanges de A ; clic sur le toast d'un message a lui */
    const M7 = ETIQ + ' M7 pour P';
    await listeEchangesDe(pp, 'Awa');
    await pp.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: nomComplet(CA) }).first().click();
    await pp.waitForTimeout(1500);
    ok('4. Précondition : P consulte les échanges de A', (await ecran(pp)).de === CA.id);
    await envoyerApi(pb, 'u:' + CP.id, M7);
    const t7 = await attendreToast(pp, (t) => t.texte.indexOf(M7) >= 0, 30000);
    ok('4. Toast de M7 reçu', !!t7);
    if (t7) { await pp.locator('#pmt-pile .pmt-toast[data-id="' + t7.id + '"] .pmt-titre').click(); }
    await pp.waitForTimeout(3000);
    const e4 = await ecran(pp);
    ok('4. Clic sur le toast : fil de P avec B (à lui), réponse possible, M7 lu', e4.de === e4.moi && e4.avec === CB.id && e4.reponse && /Échanges avec ZZE2E Bintou/.test(e4.titre) && etat(M7) === 'LU',
      JSON.stringify(e4) + ' ' + etat(M7));
    const valeurCombo = await pp.evaluate(() => Ext.ComponentQuery.query('messagesinternes #echangesDe')[0].getValue());
    ok('4. « Échanges de » revenu sur P', valeurCombo === CP.id, valeurCombo);

    /* 5. nom porteur de balises */
    const M8 = ETIQ + ' M8 de X';
    const px = (await ouvrir(CX.login)).p;
    await envoyerApi(px, 'u:' + CP.id, M8);
    const t8 = await attendreToast(pp, (t) => t.texte.indexOf(M8) >= 0, 30000);
    ok('5. Toast : nom affiché tel quel « ZZE2E Xavier <i>gras</i> »', !!t8 && t8.titre.indexOf('<i>gras</i>') >= 0, t8 && t8.titre);
    const liste = await listeEchangesDe(pp, 'Xavier');
    const elt = liste.find((x) => x.texte.indexOf('Xavier') >= 0);
    ok('5. « Échanges de » : nom affiché tel quel, aucune balise interprétée', !!elt && elt.balises === 0 && elt.texte.indexOf('<i>gras</i>') >= 0, JSON.stringify(liste).slice(0, 300));
    await pp.keyboard.press('Escape');
    await pp.waitForTimeout(400);
    const grille = await pp.evaluate(() => { const v = Ext.ComponentQuery.query('messagesinternes #conversations')[0].getView();
      return v.getNodes().map((n) => ({ t: n.innerText, b: n.querySelectorAll('i').length })).filter((x) => x.t.indexOf('Xavier') >= 0); });
    ok('5. Grille des collègues : nom affiché tel quel', grille.length === 1 && grille[0].b === 0 && grille[0].t.indexOf('<i>gras</i>') >= 0, JSON.stringify(grille));
    await vues.cliquer(pp, 'messagesinternes #btnNouveau');
    await vues.cliquer(pp, 'messagesinternes #destinataire');
    await pp.keyboard.type('Xavier', { delay: 40 });
    await pp.waitForTimeout(1500);
    const dests = await pp.evaluate(() => Array.from(document.querySelectorAll('.x-boundlist')).filter((x) => x.offsetParent !== null)
      .reduce((t, x) => t.concat(Array.from(x.querySelectorAll('.x-boundlist-item')).map((i) => ({ t: i.innerText.trim(), b: i.querySelectorAll('i:not(.fa)').length }))), []));
    ok('5. Liste des destinataires : nom affiché tel quel', dests.some((x) => x.t.indexOf('<i>gras</i>') >= 0 && x.b === 0), JSON.stringify(dests).slice(0, 300));
    await pp.keyboard.press('Escape');

    /* 6. session perdue */
    let appels = 0;
    pp.on('request', (r) => { if (/messages-internes\/a-signaler/.test(r.url())) { appels++; } });
    await pp.context().clearCookies();
    await pp.waitForTimeout(12000);
    const apresPremier = appels;
    await pp.waitForTimeout(25000);
    ok('6. Session perdue : l\'interrogation s\'arrête après le premier refus', apresPremier >= 1 && appels === apresPremier, 'appels ' + apresPremier + ' puis ' + appels);
    const erreurs = sessions.reduce((t, s) => t.concat(s.erreurs || []), []), dialogues = sessions.reduce((t, s) => t.concat(s.dialogues || []), []);
    ok('Aucune fenêtre du navigateur', dialogues.length === 0, JSON.stringify(dialogues).slice(0, 300));
    ok('Aucune erreur JS avant la perte de session', erreurs.filter((x) => !/401|Unauthorized/i.test(String(x))).length === 0, JSON.stringify(erreurs).slice(0, 400));

    /* 7. bilan */
    const nb = q(`SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_message_interne WHERE texte LIKE '${ETIQ}%'),
      (SELECT COUNT(*) FROM t_message_interne_dest d JOIN t_message_interne m ON m.id = d.message_id WHERE m.texte LIKE '${ETIQ}%'))`);
    ok('7. Bilan : 8 messages, 8 destinataires (un par message)', nb === '8|8', nb);
  } catch (err) {
    ok('Parcours sans exception', false, String(err && err.stack || err).slice(0, 500));
  } finally {
    for (const s of sessions) { await s.b.close().catch(() => {}); }
    retirer();
    ok('7. Bilan après retrait : tables et comptes comme avant', compte() === AVANT, compte() + ' / ' + AVANT);
    process.exit(A.bilan() ? 1 : 0);
  }
})();
