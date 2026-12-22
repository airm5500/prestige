/* 15/12 : MESSAGES ENTRE COLLEGUES, GROUPES ET TOASTS (menu « Tâches en attente », onglet « Messages »).
 *
 * Par les vrais clics, dans plusieurs navigateurs et comptes d'essai (ZZE2E, retires a la fin) :
 *   A « ZZE2E Awa » (Vendeur, simple utilisateur), B « ZZE2E Bintou » (Caissiere), P « ZZE2E Pharma » (Pharmacien),
 *   et le compte de test (administrateur) pour le parametrage.
 *  1. A ouvre l'enveloppe de l'en-tete : seul l'onglet « Messages » (pas le droit des taches), bandeau « Messages » ;
 *  2. A : « Nouveau message », B choisie par recherche de nom, texte, « Envoyer » : le bouton demande « Confirmer
 *     l'envoi ? » (rien en base), second clic : 1 message, 1 destinataire (B), non signale, non lu ;
 *  3. B, connectee : toast « Message de ZZE2E Awa » avec le texte, pastille 1 ; le toast reste 45 s (parametre par
 *     defaut) : present a 40 s, parti a 50 s ; signale une seule fois (base), toujours non lu ;
 *  4. A envoie un second message ; clic de B sur son toast : marque lu (base), onglet « Messages » ouvert sur le fil
 *     avec A ; fil ecran = base, ligne par ligne, et texte affiche ; lu / non lu ; pastille 0 ;
 *  5. B repond dans le fil (confirmation dans le bouton) : A recoit le toast ; le fil de A = base ;
 *  6. groupes : A cree « ZZE2E Caisse » (B et P coches, recherche par nom) ; envoi au groupe : 1 message, 2
 *     destinataires (B, P), jamais A ; B recoit le toast « groupe ZZE2E Caisse » ;
 *  7. P n'etait pas connecte : a sa connexion, il recoit le toast du groupe ; B deconnectee recoit a sa reconnexion le
 *     message envoye pendant son absence, et pas les anciens ;
 *  8. visibilite : B (simple) n'a pas « Échanges de » et le serveur lui refuse les echanges de A ; P (pharmacien) choisit
 *     A dans « Échanges de » : conversations et fil A-B = base, lecture seule, rien n'est marque lu ; l'administrateur
 *     voit aussi les echanges de A ;
 *  9. duree : Parametrage general (compte de test) : 601, -1 et « abc » refuses (rien en base) ; 1 : toast parti en
 *     moins de 3 s ; 0 : toast toujours la apres 50 s, ferme par la croix (message toujours non lu) ; valeur illisible
 *     posee en base : 45 s ; parametre remis ;
 * 10. le texte des messages n'apparait pas dans le journal du serveur ; ergonomie de l'onglet aux trois tailles ;
 * 11. bilan avant / apres : exactement les lignes attendues, puis tout est retire.
 *
 * Lancement : node src/test/e2e/messages/test-messages-collegues-1512.js
 */
const fs = require('fs');
const A = require('../audits/commun');
const vues = require('../outils/vues');
const E = require('../outils/ergonomie-ecran');
const M = require('./commun-messages');
const { ok, q, exec } = A;
const { COMPTES, nomComplet, TABLES_OK, retirer, creerComptes, compte, filBase, filEcran, filAffiche, toasts, espionnerToasts, toastsVus, attendreToast,
  pastilleMessages, ouvrirMessages, choisirDestinataire, confirmerBouton, taperDans, etatEcran } = M;
const { A: CA, B: CB, P: CP } = COMPTES;

const JOURNAL = process.env.SERVER_LOG || '';
const ETIQ = 'ZZE2E-' + Date.now().toString(36);
const T1 = ETIQ + ' T1 Bonjour, il faut 2 boîtes à la caisse 1';
const T2 = ETIQ + ' T2 Rappel : réserve à traiter avant midi';
const R1 = ETIQ + ' R1 Bien reçu, j\'apporte les boîtes';
const T3 = ETIQ + ' T3 Au groupe : fermeture de la caisse à 20 h';
const T4 = ETIQ + ' T4 Pendant ton absence';
const T5 = ETIQ + ' T5 Durée 1 s';
const T6 = ETIQ + ' T6 Durée 0';
const T7 = ETIQ + ' T7 Valeur illisible';
const GROUPE = 'ZZE2E Caisse ' + ETIQ.slice(-4);
const CLE = 'KEY_NOTIFICATION_DUREE_TOAST';
const valeurParam = () => q(`SELECT IFNULL(MAX(str_VALUE), 'ABSENT') FROM t_parameters WHERE str_KEY = '${CLE}'`);
const dest = (msg) => q(`SELECT CONCAT_WS('|', d.destinataire_id, IF(d.signale_le IS NULL, 'NS', 'S'), IF(d.lu_le IS NULL, 'NL', 'LU')) FROM t_message_interne_dest d JOIN t_message_interne m ON m.id = d.message_id
  WHERE m.texte = '${msg.replace(/'/g, "''")}' ORDER BY d.destinataire_id`).split(/\r?\n/).filter(Boolean);
const idMessage = (msg) => q(`SELECT id FROM t_message_interne WHERE texte = '${msg.replace(/'/g, "''")}'`);

(async () => {
  retirer();
  const PARAM_AVANT = valeurParam();
  ok('Précondition : tables des messages présentes (migration V8.7.1)', TABLES_OK());
  ok('Précondition : paramètre ' + CLE + ' présent, 45 par défaut', PARAM_AVANT === '45', PARAM_AVANT);
  if (PARAM_AVANT !== 'ABSENT') { exec(`UPDATE t_parameters SET str_VALUE = '45' WHERE str_KEY = '${CLE}'`); }
  const AVANT = compte();
  creerComptes(['A', 'B', 'P']);
  const tailleJournal = JOURNAL && fs.existsSync(JOURNAL) ? fs.statSync(JOURNAL).size : 0;
  const sessions = [];
  const ouvrir = async (login) => {
    const s = await A.connecter(login);
    const dialogues = [];
    s.p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    s.dialogues = dialogues;
    await s.p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && !n.getStore().isLoading() && document.getElementById('msg-btn'); }, null, { timeout: 120000 });
    await espionnerToasts(s.p);
    sessions.push(s);
    return s;
  };
  try {
    /* 1. A ouvre les messages */
    const sa = await ouvrir(CA.login);
    const pa = sa.p;
    const sb = await ouvrir(CB.login);
    let pb = sb.p;
    await ouvrirMessages(pa);
    const onglets = await pa.evaluate(() => { const t = Ext.ComponentQuery.query('tachesinternes')[0];
      return { taches: t.down('#ongletTaches').tab.isVisible(), rapport: t.down('#ongletRapport').tab.isVisible(), actif: t.getActiveTab().getItemId(),
        bandeau: testextjs.app.getController('App').getContentPanel().title }; });
    ok('1. Vendeur : seul l\'onglet « Messages » est montré, bandeau « Messages »', !onglets.taches && !onglets.rapport && onglets.actif === 'ongletMessages' && onglets.bandeau === 'Messages', JSON.stringify(onglets));
    ok('1. Vendeur : pas de choix « Échanges de »', !(await pa.evaluate(() => Ext.ComponentQuery.query('messagesinternes #echangesDe')[0].isVisible())));

    /* 2. nouveau message a B, confirme dans le bouton */
    await vues.cliquer(pa, 'messagesinternes #btnNouveau');
    await choisirDestinataire(pa, 'ZZE2E Bin', nomComplet(CB));
    await taperDans(pa, 'messagesinternes #texteNouveau', T1);
    await vues.cliquer(pa, 'messagesinternes #btnEnvoyer');
    await pa.waitForTimeout(500);
    const arme = await pa.evaluate(() => Ext.ComponentQuery.query('messagesinternes #btnEnvoyer')[0].getText());
    ok('2. Premier clic sur « Envoyer » : le bouton demande « Confirmer l\'envoi ? », rien en base, aucune fenêtre', /Confirmer l.envoi/.test(arme) && dest(T1).length === 0
      && (await pa.locator('.x-window:visible, .x-message-box:visible').count()) === 0, arme);
    const rep1 = pa.waitForResponse((x) => /messages-internes\/envoyer/.test(x.url()), { timeout: 20000 });
    await vues.cliquer(pa, 'messagesinternes #btnEnvoyer');
    await rep1;
    await pa.waitForTimeout(1500);
    ok('2. Second clic : 1 message, 1 destinataire (B), non signalé, non lu', JSON.stringify(dest(T1)) === JSON.stringify([CB.id + '|NS|NL']), JSON.stringify(dest(T1)));
    ok('2. Message de confirmation dans la page : « Message envoyé à ZZE2E Bintou. »', /Message envoyé à ZZE2E Bintou/.test(await etatEcran(pa)), await etatEcran(pa));
    let e = await filEcran(pa), b2 = filBase(CA.id, CB.id);
    ok('2. Fil de A avec B : écran = base, ligne par ligne (1 ligne, non lu)', JSON.stringify(e) === JSON.stringify(b2) && b2.length === 1 && /\|NL$/.test(b2[0]), JSON.stringify({ e, b2 }));

    /* 3. toast chez B, duree par defaut */
    const t1 = await attendreToast(pb, (t) => t.type === 'message' && t.texte.indexOf(T1) >= 0, 30000);
    ok('3. B reçoit le toast « Message de ZZE2E Awa » avec le texte', !!t1 && /Message de ZZE2E Awa/.test(t1.titre), JSON.stringify(t1));
    ok('3. Durée du toast = 45 s (paramètre par défaut)', t1 && t1.duree === 45, t1 && t1.duree);
    ok('3. Pastille des messages de B = 1', await pastilleMessages(pb) === '1', await pastilleMessages(pb));
    ok('3. Base : signalé une seule fois, toujours non lu', JSON.stringify(dest(T1)) === JSON.stringify([CB.id + '|S|NL']), JSON.stringify(dest(T1)));
    const vu1 = (await toastsVus(pb)).find((x) => x.id === idMessage(T1));
    await pb.waitForTimeout(Math.max(0, vu1.apparu + 40000 - await pb.evaluate(() => Date.now())));
    ok('3. Toast toujours affiché à 40 s', (await toasts(pb)).some((t) => t.texte.indexOf(T1) >= 0));
    await pb.waitForTimeout(Math.max(0, vu1.apparu + 50000 - await pb.evaluate(() => Date.now())));
    ok('3. Toast parti à 50 s, sans clic', !(await toasts(pb)).some((t) => t.texte.indexOf(T1) >= 0));
    await pb.waitForTimeout(11000);
    ok('3. Pas de second toast pour le même message', (await toastsVus(pb)).filter((x) => x.id === idMessage(T1)).length === 1, JSON.stringify(await toastsVus(pb)));

    /* 4. second message ; clic de B sur son toast */
    await vues.cliquer(pa, 'messagesinternes #btnNouveau');
    await choisirDestinataire(pa, 'Bintou', nomComplet(CB));
    await taperDans(pa, 'messagesinternes #texteNouveau', T2);
    await confirmerBouton(pa, 'messagesinternes #btnEnvoyer', /Confirmer/, /messages-internes\/envoyer/);
    const t2 = await attendreToast(pb, (t) => t.type === 'message' && t.texte.indexOf(T2) >= 0, 30000);
    ok('4. B reçoit le toast du second message', !!t2, JSON.stringify(await toasts(pb)));
    ok('4. Pastille des messages de B = 2 (deux non lus)', await pastilleMessages(pb) === '2', await pastilleMessages(pb));
    const repLu = pb.waitForResponse((x) => /messages-internes\/.+\/lu$/.test(x.url()), { timeout: 20000 }).catch(() => null);
    await pb.locator('#pmt-pile .pmt-toast[data-id="' + t2.id + '"] .pmt-titre').click();
    await repLu;
    await pb.waitForFunction(() => { const m = Ext.ComponentQuery.query('messagesinternes')[0]; return m && m.isVisible(true) && m.avec && !m.down('#fil').getStore().isLoading(); }, null, { timeout: 30000 });
    await pb.waitForTimeout(2000);
    ok('4. Clic sur le toast : il disparaît, onglet « Messages » ouvert sur le fil avec A', !(await toasts(pb)).some((t) => t.id === t2.id)
      && await pb.evaluate((a) => Ext.ComponentQuery.query('messagesinternes')[0].avec === a && Ext.ComponentQuery.query('tachesinternes')[0].getActiveTab().getItemId() === 'ongletMessages', CA.id));
    ok('4. Base : les deux messages de A sont lus (toast cliqué, fil ouvert)', dest(T1)[0] === CB.id + '|S|LU' && dest(T2)[0] === CB.id + '|S|LU', JSON.stringify(dest(T1).concat(dest(T2))));
    e = await filEcran(pb); b2 = filBase(CB.id, CA.id);
    ok('4. Fil de B avec A : écran = base, ligne par ligne (2 lignes, lues)', JSON.stringify(e) === JSON.stringify(b2) && b2.length === 2, JSON.stringify({ e, b2 }));
    const aff = await filAffiche(pb);
    ok('4. Fil affiché : textes, expéditeur et « Lu le » visibles', aff.length === 2 && aff[0].indexOf(T1) >= 0 && aff[1].indexOf(T2) >= 0 && aff.every((x) => /ZZE2E Awa/.test(x) && /Lu le/.test(x)), JSON.stringify(aff));
    ok('4. Pastille des messages de B = 0', await pastilleMessages(pb) === '', await pastilleMessages(pb));

    /* 5. reponse de B ; toast chez A */
    await taperDans(pb, 'messagesinternes #reponse', R1);
    const c5 = await confirmerBouton(pb, 'messagesinternes #btnRepondre', /Confirmer/, /messages-internes\/envoyer/);
    ok('5. Réponse confirmée dans le bouton, envoyée', /Confirmer l.envoi/.test(c5.arme) && c5.corps.success === true && JSON.stringify(dest(R1)) === JSON.stringify([CA.id + '|NS|NL']), c5.arme + ' ' + JSON.stringify(dest(R1)));
    const tr = await attendreToast(pa, (t) => t.type === 'message' && t.texte.indexOf(R1) >= 0, 30000);
    ok('5. A reçoit le toast de la réponse de B', !!tr && /ZZE2E Bintou/.test(tr.titre), JSON.stringify(tr));
    await pa.waitForTimeout(2500);
    e = await filEcran(pa); b2 = filBase(CA.id, CB.id);
    ok('5. Fil de A (ouvert, mis à jour seul) = base : 3 lignes, dans l\'ordre', JSON.stringify(e) === JSON.stringify(b2) && b2.length === 3, JSON.stringify({ e, b2 }));

    /* 6. groupe et envoi au groupe */
    await vues.cliquer(pa, 'messagesinternes #btnGroupes');
    await pa.waitForFunction(() => !Ext.ComponentQuery.query('messagesinternes #membresGroupe')[0].getStore().isLoading(), null, { timeout: 20000 });
    await taperDans(pa, 'messagesinternes #nomGroupe', GROUPE);
    await taperDans(pa, 'messagesinternes #filtreMembres', 'ZZE2E');
    await pa.waitForTimeout(600);
    for (const c of [CB, CP]) {
      const sel = await pa.evaluate((n) => { const g = Ext.ComponentQuery.query('messagesinternes #membresGroupe')[0]; const r = g.getStore().findRecord('nom', n, 0, false, true, true);
        if (!r) { return null; } const node = g.getView().getNode(r); const ch = node.querySelector('.x-grid-row-checker'); ch.id = ch.id || 'e2e-ch-' + r.get('id'); return '#' + ch.id; }, nomComplet(c));
      ok('6. ' + nomComplet(c) + ' trouvé par la recherche', !!sel);
      if (sel) { await pa.click(sel); await pa.waitForTimeout(200); }
    }
    const cg = await confirmerBouton(pa, 'messagesinternes #btnEnregistrerGroupe', /Confirmer/, /messages-internes\/groupes$/);
    const membresBase = q(`SELECT GROUP_CONCAT(m.user_id ORDER BY m.user_id) FROM t_groupe_utilisateur g JOIN t_groupe_utilisateur_membre m ON m.groupe_id = g.id WHERE g.nom = '${GROUPE}'`);
    ok('6. Groupe créé (confirmé dans le bouton) avec B et P', cg.corps.success === true && membresBase === [CB.id, CP.id].sort().join(','), cg.arme + ' ' + membresBase);
    await pa.waitForTimeout(800);
    const ligneGroupe = await pa.evaluate((g) => { const r = Ext.ComponentQuery.query('messagesinternes #grilleGroupes')[0].getStore().findRecord('nom', g, 0, false, true, true); return r ? r.get('noms') : null; }, GROUPE);
    ok('6. Grille des groupes = base (noms des membres)', ligneGroupe === 'ZZE2E Bintou, ZZE2E Pharma', ligneGroupe);
    await vues.cliquer(pa, 'messagesinternes #btnNouveau');
    await choisirDestinataire(pa, 'Caisse ' + ETIQ.slice(-4), 'Groupe ' + GROUPE);
    await taperDans(pa, 'messagesinternes #texteNouveau', T3);
    const c6 = await confirmerBouton(pa, 'messagesinternes #btnEnvoyer', /Confirmer/, /messages-internes\/envoyer/);
    ok('6. Envoi au groupe : 1 message, 2 destinataires (B et P), jamais A', c6.corps.success === true && c6.corps.destinataires === 2
      && JSON.stringify(dest(T3)) === JSON.stringify([CB.id + '|NS|NL', CP.id + '|NS|NL'].sort()), JSON.stringify(dest(T3)));
    ok('6. Base : le message porte le groupe et son nom', q(`SELECT CONCAT_WS('|', IF(groupe_id IS NULL, 'SANS', 'AVEC'), groupe_nom) FROM t_message_interne WHERE texte = '${T3}'`) === 'AVEC|' + GROUPE);
    ok('6. Message dans la page : envoyé au groupe, 2 destinataires', /groupe .*\(2 destinataires\)/.test(await etatEcran(pa)), await etatEcran(pa));
    const t3 = await attendreToast(pb, (t) => t.type === 'message' && t.texte.indexOf(T3) >= 0, 30000);
    ok('6. B reçoit le toast du groupe (« groupe ' + GROUPE + ' »)', !!t3 && t3.titre.indexOf('groupe ' + GROUPE) >= 0, JSON.stringify(t3));

    /* 7. P se connecte apres coup ; B deconnectee puis reconnectee */
    ok('7. P pas encore connecté : message du groupe non signalé', dest(T3).indexOf(CP.id + '|NS|NL') >= 0, JSON.stringify(dest(T3)));
    const sp = await ouvrir(CP.login);
    const pp = sp.p;
    const t3p = await attendreToast(pp, (t) => t.type === 'message' && t.texte.indexOf(T3) >= 0, 30000);
    ok('7. P reçoit à sa connexion le toast du message du groupe', !!t3p, JSON.stringify(await toasts(pp)));
    await sb.b.close();
    sessions.splice(sessions.indexOf(sb), 1);
    await vues.cliquer(pa, 'messagesinternes #btnNouveau');
    await choisirDestinataire(pa, 'Bintou', nomComplet(CB));
    await taperDans(pa, 'messagesinternes #texteNouveau', T4);
    await confirmerBouton(pa, 'messagesinternes #btnEnvoyer', /Confirmer/, /messages-internes\/envoyer/);
    await pa.waitForTimeout(12000);
    ok('7. B déconnectée : message non signalé', JSON.stringify(dest(T4)) === JSON.stringify([CB.id + '|NS|NL']), JSON.stringify(dest(T4)));
    const sb2 = await ouvrir(CB.login);
    pb = sb2.p;
    const t4 = await attendreToast(pb, (t) => t.type === 'message' && t.texte.indexOf(T4) >= 0, 30000);
    await pb.waitForTimeout(12000);
    const vusB = await toastsVus(pb);
    ok('7. B reconnectée : toast du message envoyé pendant son absence', !!t4, JSON.stringify(await toasts(pb)));
    const presentsB = await toasts(pb);
    ok('7. B reconnectée : aucun toast pour les messages déjà signalés', vusB.every((x) => x.id === idMessage(T4)) && presentsB.every((x) => x.id === idMessage(T4)), JSON.stringify({ vusB, presentsB }));

    /* 8. visibilite */
    await ouvrirMessages(pb);
    ok('8. B (simple utilisateur) : pas de choix « Échanges de »', !(await pb.evaluate(() => Ext.ComponentQuery.query('messagesinternes #echangesDe')[0].isVisible())));
    const refus = await sb2.api('GET', '../api/v1/messages-internes/conversations?de=' + CA.id);
    const refusFil = await sb2.api('GET', '../api/v1/messages-internes/fil?avec=' + CP.id + '&de=' + CA.id);
    ok('8. B : le serveur refuse les échanges de A (conversations et fil)', refus.success === false && refus.interdit === true && refusFil.success === false && !refusFil.data, JSON.stringify(refus).slice(0, 160));
    const luAvant = q(`SELECT GROUP_CONCAT(CONCAT(d.message_id, ':', IFNULL(d.lu_le, 'NL')) ORDER BY d.message_id) FROM t_message_interne_dest d WHERE d.destinataire_id IN ('${CA.id}', '${CB.id}', '${CP.id}')`);
    await ouvrirMessages(pp);
    ok('8. P (pharmacien) : choix « Échanges de » visible', await pp.evaluate(() => Ext.ComponentQuery.query('messagesinternes #echangesDe')[0].isVisible()));
    await vues.cliquer(pp, 'messagesinternes #echangesDe');
    await pp.keyboard.press('Control+A');
    await pp.keyboard.type('ZZE2E Awa', { delay: 40 });
    const itemA = pp.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: nomComplet(CA) }).first();
    await itemA.waitFor({ timeout: 15000 });
    await itemA.click();
    await pp.waitForFunction(() => !Ext.ComponentQuery.query('messagesinternes #conversations')[0].getStore().isLoading(), null, { timeout: 20000 });
    await pp.waitForTimeout(800);
    const convP = await pp.evaluate(() => Ext.ComponentQuery.query('messagesinternes #conversations')[0].getStore().getRange().map((r) => r.get('avec') + '|' + r.get('total')).sort());
    const convBase = q(`SELECT CONCAT(x.autre, '|', COUNT(*)) FROM (SELECT d.destinataire_id autre FROM t_message_interne m JOIN t_message_interne_dest d ON d.message_id = m.id WHERE m.expediteur_id = '${CA.id}'
      UNION ALL SELECT m.expediteur_id FROM t_message_interne m JOIN t_message_interne_dest d ON d.message_id = m.id WHERE d.destinataire_id = '${CA.id}') x GROUP BY x.autre ORDER BY 1`).split(/\r?\n/).filter(Boolean).sort();
    ok('8. P voit les conversations de A : écran = base (collègue | nombre d\'échanges)', JSON.stringify(convP) === JSON.stringify(convBase) && convBase.length === 2, JSON.stringify({ convP, convBase }));
    const idB = await pp.evaluate((b) => { const g = Ext.ComponentQuery.query('messagesinternes #conversations')[0]; const r = g.getStore().findRecord('avec', b, 0, false, true, true);
      const n = g.getView().getNode(r); n.id = n.id || 'e2e-conv-b'; return '#' + n.id + ' .x-grid-cell'; }, CB.id);
    await pp.locator(idB).first().click();
    await pp.waitForFunction(() => { const m = Ext.ComponentQuery.query('messagesinternes')[0]; return m.avec && !m.down('#fil').getStore().isLoading(); }, null, { timeout: 20000 });
    await pp.waitForTimeout(1200);
    e = await filEcran(pp); b2 = filBase(CA.id, CB.id);
    ok('8. P lit le fil A-B : écran = base, ligne par ligne', JSON.stringify(e) === JSON.stringify(b2) && b2.length === 5, JSON.stringify({ e, b2 }));
    const titreFil = await pp.evaluate(() => Ext.ComponentQuery.query('messagesinternes #filTitre')[0].getEl().dom.innerText);
    ok('8. P : fil en lecture seule (titre, pas de zone de réponse)', /lecture seule/.test(titreFil) && !(await pp.evaluate(() => Ext.ComponentQuery.query('messagesinternes #barreReponse')[0].isVisible())), titreFil);
    const luApres = q(`SELECT GROUP_CONCAT(CONCAT(d.message_id, ':', IFNULL(d.lu_le, 'NL')) ORDER BY d.message_id) FROM t_message_interne_dest d WHERE d.destinataire_id IN ('${CA.id}', '${CB.id}', '${CP.id}')`);
    ok('8. La lecture par le pharmacien ne marque rien lu', luAvant === luApres, luAvant + ' / ' + luApres);
    const sad = await ouvrir(A.ENV_E2E.LOGIN);
    const voitAdmin = await sad.api('GET', '../api/v1/messages-internes/conversations?de=' + CA.id);
    ok('8. Administrateur : voit aussi les échanges de A', voitAdmin.success === true && (voitAdmin.data || []).length === 2, JSON.stringify(voitAdmin).slice(0, 200));
    await ouvrirMessages(sad.p);
    ok('8. Administrateur : choix « Échanges de » visible', await sad.p.evaluate(() => Ext.ComponentQuery.query('messagesinternes #echangesDe')[0].isVisible()));

    /* 9. duree reglee par le Parametrage general */
    const pad = sad.p;
    /* le menu parent n'a pas le meme libelle dans toutes les bases (GESTION DES FICHIERS, PARAMETRAGES) */
    const menuParam = A.q("SELECT m.str_VALUE FROM t_sous_menu s JOIN t_menu m ON m.lg_MENU_ID = s.lg_MENU_ID WHERE s.str_COMPOSANT = 'parametermanager' AND s.str_Status = 'enable' AND m.str_Status = 'enable' LIMIT 1");
    await vues.ouvrirEcran(pad, menuParam, 'Paramétrage général', 'parametermanager');
    await pad.waitForFunction(() => { const g = Ext.ComponentQuery.query('parametermanager')[0]; return g && g.rendered && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    await pad.waitForTimeout(800);
    const chercher = async () => {
      await pad.click('#rechecher input', { clickCount: 3 });
      await pad.keyboard.type('DUREE_TOAST', { delay: 20 });
      const charge = pad.evaluate(() => new Promise((fin) => { const g = Ext.ComponentQuery.query('parametermanager')[0]; g.getStore().on('load', () => fin(true), null, { single: true }); setTimeout(() => fin(false), 20000); }));
      await pad.keyboard.press('Enter');
      await charge;
      await pad.waitForTimeout(600);
    };
    const messagesPage = () => pad.evaluate(() => Array.from(document.querySelectorAll('.x-message-box')).filter((e2) => e2.getBoundingClientRect().width > 0).map((e2) => e2.innerText.replace(/\s+/g, ' ').trim()).join(' | '));
    const regler = async (valeur) => {
      await chercher();
      const id = await pad.evaluate((cle) => { const g = Ext.ComponentQuery.query('parametermanager')[0], r = g.getStore().findRecord('str_KEY', cle, 0, false, true, true);
        if (!r) { return null; } const i = g.getView().getNode(r).querySelector('img[data-qtip="Editer une parametre"]'); i.id = i.id || 'e2e-crayon'; return i.id; }, CLE);
      if (!id) { return 'paramètre absent de la liste'; }
      await pad.click('#' + id);
      await pad.waitForFunction(() => Ext.getCmp('str_VALUE') && Ext.getCmp('str_VALUE').isVisible(true), null, { timeout: 15000 });
      await taperDans(pad, '#str_VALUE', valeur);
      await pad.locator('.x-window:visible .x-btn:has-text("Enregistrer")').last().click();
      await pad.waitForTimeout(2500);
      const m = await messagesPage();
      const bt = pad.locator('.x-message-box .x-btn:visible').first();
      if (await bt.count()) { await bt.click().catch(() => {}); }
      await pad.waitForTimeout(300);
      const fen = pad.locator('.x-window:visible .x-tool-close').first();
      if (await fen.count()) { await fen.click().catch(() => {}); }
      return m;
    };
    for (const v of ['601', '-1', 'abc']) {
      const m = await regler(v);
      ok('9. Paramétrage général : « ' + v + ' » refusé (message lisible), rien en base', /0 .*à 600/.test(m) && valeurParam() === '45', m + ' / ' + valeurParam());
    }
    await chercher();
    const ligneParam = await pad.evaluate((cle) => { const g = Ext.ComponentQuery.query('parametermanager')[0], r = g.getStore().findRecord('str_KEY', cle, 0, false, true, true); return r ? String(r.get('str_VALUE')) + '|' + r.get('rubrique') : null; }, CLE);
    ok('9. Écran des paramètres = base (45), rubrique des messages', ligneParam === '45|MESSAGE', ligneParam);
    let m9 = await regler('1');
    ok('9. Valeur 1 acceptée, base = 1', valeurParam() === '1', m9 + ' / ' + valeurParam());
    await vues.cliquer(pa, 'messagesinternes #btnNouveau');
    await choisirDestinataire(pa, 'Bintou', nomComplet(CB));
    await taperDans(pa, 'messagesinternes #texteNouveau', T5);
    await confirmerBouton(pa, 'messagesinternes #btnEnvoyer', /Confirmer/, /messages-internes\/envoyer/);
    const fin5 = Date.now() + 30000;
    let v5 = null;
    while (Date.now() < fin5 && !(v5 && v5.retire)) { await pb.waitForTimeout(500); v5 = (await toastsVus(pb)).find((x) => x.id === idMessage(T5)); }
    ok('9. Durée 1 : le toast apparaît (durée 1) puis part seul en moins de 3 s', !!v5 && v5.duree === 1 && v5.retire && v5.retire - v5.apparu >= 900 && v5.retire - v5.apparu < 3000, JSON.stringify(v5));
    m9 = await regler('0');
    ok('9. Valeur 0 acceptée, base = 0', valeurParam() === '0', m9 + ' / ' + valeurParam());
    await vues.cliquer(pa, 'messagesinternes #btnNouveau');
    await choisirDestinataire(pa, 'Bintou', nomComplet(CB));
    await taperDans(pa, 'messagesinternes #texteNouveau', T6);
    await confirmerBouton(pa, 'messagesinternes #btnEnvoyer', /Confirmer/, /messages-internes\/envoyer/);
    const t6 = await attendreToast(pb, (t) => t.texte.indexOf(T6) >= 0, 30000);
    ok('9. Durée 0 : toast affiché (durée 0)', !!t6 && t6.duree === 0, JSON.stringify(t6));
    await pb.waitForTimeout(50000);
    ok('9. Durée 0 : toast toujours là après 50 s', (await toasts(pb)).some((t) => t.texte.indexOf(T6) >= 0));
    await pb.locator('#pmt-pile .pmt-toast[data-id="' + t6.id + '"] .pmt-fermer').click();
    await pb.waitForTimeout(800);
    ok('9. Croix : toast fermé, message toujours non lu (base)', !(await toasts(pb)).some((t) => t.texte.indexOf(T6) >= 0) && dest(T6)[0] === CB.id + '|S|NL', JSON.stringify(dest(T6)));
    exec(`UPDATE t_parameters SET str_VALUE = '9999' WHERE str_KEY = '${CLE}'`);
    await vues.cliquer(pa, 'messagesinternes #btnNouveau');
    await choisirDestinataire(pa, 'Bintou', nomComplet(CB));
    await taperDans(pa, 'messagesinternes #texteNouveau', T7);
    await confirmerBouton(pa, 'messagesinternes #btnEnvoyer', /Confirmer/, /messages-internes\/envoyer/);
    const t7 = await attendreToast(pb, (t) => t.texte.indexOf(T7) >= 0, 30000);
    ok('9. Valeur illisible en base (9999) : toast à 45 s', !!t7 && t7.duree === 45, JSON.stringify(t7));
    m9 = await regler('45');
    ok('9. Paramètre remis à 45 par l\'écran', valeurParam() === '45', m9 + ' / ' + valeurParam());

    /* 10. journal et ergonomie */
    const ajout = JOURNAL && fs.existsSync(JOURNAL) ? fs.readFileSync(JOURNAL, 'utf8').slice(tailleJournal) : null;
    ok('10. Journal du serveur lu', ajout !== null, JOURNAL);
    ok('10. Aucun texte de message dans le journal du serveur', ajout !== null && ajout.indexOf(ETIQ) < 0, ajout ? 'occurrences : ' + (ajout.split(ETIQ).length - 1) : '');
    await ouvrirMessages(pa);
    await pa.evaluate((b) => Ext.ComponentQuery.query('messagesinternes')[0].ouvrirFil(b), CB.id);
    await pa.waitForTimeout(1500);
    await E.controler(pa, ok, { racine: 'tachesinternes', grille: 'messagesinternes #fil', libelle: '10. Messages (fil)', boutons: ['messagesinternes #btnRepondre', 'messagesinternes #btnNouveau', 'messagesinternes #btnGroupes'] });
    await vues.cliquer(pa, 'messagesinternes #btnNouveau');
    await E.controler(pa, ok, { racine: 'tachesinternes', grille: 'messagesinternes #conversations', libelle: '10. Messages (nouveau message)', boutons: ['messagesinternes #btnEnvoyer'] });
    await vues.cliquer(pa, 'messagesinternes #btnGroupes');
    await pa.waitForTimeout(1000);
    await E.controler(pa, ok, { racine: 'tachesinternes', grille: 'messagesinternes #membresGroupe', libelle: '10. Messages (groupes)', boutons: ['messagesinternes #btnEnregistrerGroupe'] });
    const erreurs = sessions.reduce((t, s) => t.concat(s.erreurs || []), []), dialogues = sessions.reduce((t, s) => t.concat(s.dialogues || []), []);
    ok('10. Aucune erreur JS, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, JSON.stringify(erreurs.concat(dialogues)).slice(0, 400));

    /* 11. bilan : lignes creees par le test, exactement */
    const nb = q(`SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_message_interne WHERE texte LIKE '${ETIQ}%'),
      (SELECT COUNT(*) FROM t_message_interne_dest d JOIN t_message_interne m ON m.id = d.message_id WHERE m.texte LIKE '${ETIQ}%'),
      (SELECT COUNT(*) FROM t_groupe_utilisateur WHERE nom LIKE 'ZZE2E%'), (SELECT COUNT(*) FROM t_tache_interne_signal WHERE user_id IN (${M.IDS})))`);
    ok('11. Bilan : 8 messages, 9 destinataires (8 + 1 du groupe), 1 groupe, aucun signalement de tâche', nb === '8|9|1|0', nb);
  } catch (err) {
    ok('Parcours sans exception', false, String(err && err.stack || err).slice(0, 500));
  } finally {
    for (const s of sessions) { await s.b.close().catch(() => {}); }
    retirer();
    if (PARAM_AVANT !== 'ABSENT') { exec(`UPDATE t_parameters SET str_VALUE = '${PARAM_AVANT}' WHERE str_KEY = '${CLE}'`); }
    ok('11. Bilan après retrait : tables, comptes et paramètre comme avant', compte() === AVANT && valeurParam() === PARAM_AVANT, compte() + ' / ' + AVANT);
    /* code de sortie : 1 s'il reste un echec (lanceurs et validateur) */
    process.exit(A.bilan() ? 1 : 0);
  }
})();
