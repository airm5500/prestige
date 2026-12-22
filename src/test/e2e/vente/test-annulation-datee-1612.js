/* DEMANDE DU 16/12 : « ANNULER À LA DATE DE LA VENTE » (Ventes terminées), sans changer l'horloge du serveur.
 *
 * Jeu d'essai (preparation, par l'API de l'ecran de vente) : trois ventes au comptant de montants differents
 *  - A : produit 1, quantite 3, ramenee a J-2 (10:00) : annulee par l'ecran, a la date de la vente ;
 *  - B : produit 2, quantite 2, du jour : l'annulation datee est refusee (« du jour ») ;
 *  - C : produit 2, quantite 1, ramenee a J-10 : refusee au-dela du recul (7 jours), puis avec un recul a 0.
 * Le compte d'essai recoit le droit P_BT_ANNULER_VENTE_DATEE le temps du test.
 *
 * Parcours de l'ecran (clics de l'utilisateur) : menu SERVICE CLIENT > Vente terminées, periode depuis J-2, reference de
 * A ; l'icone « Annuler à la date de la vente » est visible sur A (et absente sur B) ; clic : menu ancre sur l'icone
 * avec l'avis « états déjà édités … vont changer » ; motif « Erreur de saisie » (1er clic : « Annuler au … ? »), 2nd
 * clic : annulation ; aucune fenetre surgissante.
 *
 * Controles :
 *  - bilan avant / apres (base) : exactement une vente d'annulation, une ligne, un mouvement de caisse, une recette, un
 *    reglement, un mouvement de stock, une trace ; tous dates de J-2 ; montants opposes a A ; aucune ecriture datee du
 *    jour, aucun instantane d'« annulation anterieure » ; stock du produit 1 = avant + 3 sur l'emplacement 1 ;
 *  - neutralisation comme une annulation du jour meme : A et son annulation hors statistiques (checked = 0) ;
 *  - rapprochement : Ticket Z de J-2 (API de l'ecran) = avant - montant de A ; ecran « Vente terminées » de J-2 = base
 *    (A annulee, annulation a J-2) ; ticket de l'annulation rendu ; trace relue par l'API des traces = base ;
 *  - suivi des mouvements du produit 1 : stock initial + entrees - sorties = stock actuel (mouvements du test) ;
 *  - refus : deja annulee, du jour, au-dela du recul, recul 0, sans motif ;
 *  - aucune erreur JavaScript.
 * Tout le jeu d'essai est retire (ventes, annulations, motifs, traces, droit), stocks remis.
 * Lancement : node src/test/e2e/vente/test-annulation-datee-1612.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec, ADMIN } = C;

const jourDecale = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const fr = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
const J2 = jourDecale(-2), J10 = jourDecale(-10), AUJ = new Date();
const DROIT = 'P_BT_ANNULER_VENTE_DATEE';

/* vente ramenee a un jour passe, a 10:00 (vente, lignes, caisse, reglement, recette, mouvements de stock) */
function versJour(id, jour) {
  const t = iso(jour) + ' 10:00:00';
  exec(`UPDATE t_preenregistrement SET dt_CREATED = '${t}', dt_UPDATED = '${t}', completion_date = '${t}' WHERE lg_PREENREGISTREMENT_ID = '${id}';`
    + `UPDATE t_preenregistrement_detail SET dt_CREATED = '${t}', dt_UPDATED = '${t}' WHERE lg_PREENREGISTREMENT_ID = '${id}';`
    + `UPDATE mvttransaction SET mvtdate = '${iso(jour)}', createdAt = '${t}', checked = 1 WHERE pkey = '${id}';`
    + `UPDATE vente_reglement SET mvtDate = '${t}' WHERE vente_id = '${id}';`
    + `UPDATE t_recettes SET dt_CREATED = '${t}', dt_UPDATED = '${t}' WHERE str_REF_FACTURE = '${id}';`
    + `UPDATE hmvtproduit h JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID`
    + ` SET h.mvtdate = '${iso(jour)}', h.createdAt = '${t}' WHERE d.lg_PREENREGISTREMENT_ID = '${id}';`
    + `UPDATE t_preenregistrement SET checked = 1 WHERE lg_PREENREGISTREMENT_ID = '${id}';`);
}
const annulationDe = (id) => q(`SELECT IFNULL(MAX(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '${id}'`);
/* traces d'une vente et de son annulation, par table : nombre, somme, dates distinctes */
function traces(id, a) {
  const l = `(SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${a}')`;
  return {
    vente: q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(int_PRICE), 0), '|', IFNULL(GROUP_CONCAT(DISTINCT DATE(dt_UPDATED)), ''), '|', IFNULL(SUM(checked), 0)) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${a}'`),
    lignes: q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(int_QUANTITY), 0), '|', IFNULL(GROUP_CONCAT(DISTINCT DATE(dt_CREATED)), '')) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${a}'`),
    caisse: q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(montantNet), 0), '|', IFNULL(GROUP_CONCAT(DISTINCT mvtdate), ''), '|', IFNULL(GROUP_CONCAT(DISTINCT DATE(createdAt)), ''), '|', IFNULL(SUM(checked), 0)) FROM mvttransaction WHERE pkey = '${a}'`),
    caisseVente: q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(checked), 0)) FROM mvttransaction WHERE pkey = '${id}'`),
    recette: q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(int_AMOUNT), 0), '|', IFNULL(GROUP_CONCAT(DISTINCT DATE(dt_CREATED)), '')) FROM t_recettes WHERE str_REF_FACTURE = '${a}'`),
    reglement: q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(montant), 0), '|', IFNULL(GROUP_CONCAT(DISTINCT DATE(mvtDate)), '')) FROM vente_reglement WHERE vente_id = '${a}'`),
    stock: q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(qteMvt), 0), '|', IFNULL(GROUP_CONCAT(DISTINCT mvtdate), ''), '|', IFNULL(GROUP_CONCAT(DISTINCT lg_EMPLACEMENT_ID), '')) FROM hmvtproduit WHERE lg_PREENREGISTREMENT_DETAIL_ID IN ${l}`),
    instantane: q(`SELECT COUNT(*) FROM annulation_snapshot WHERE idVente = '${id}'`),
    trace: q(`SELECT CONCAT(COUNT(*), '|', IFNULL(GROUP_CONCAT(DISTINCT DATE(date_effet)), ''), '|', IFNULL(GROUP_CONCAT(DISTINCT DATE(dt_saisie)), ''), '|', IFNULL(GROUP_CONCAT(DISTINCT user_id), '')) FROM t_annulation_datee WHERE vente_id = '${id}'`),
    venteA: q(`SELECT CONCAT(IFNULL(b_IS_CANCEL, 0), '|', IFNULL(DATE(dt_ANNULER), ''), '|', IFNULL(checked, 0)) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`),
  };
}

(async () => {
  C.ouvrirCaisse();
  const P1 = C.produit(10, 40), P2 = C.produit(11, 30);
  const roles = q(`SELECT GROUP_CONCAT(lg_ROLE_ID) FROM t_role_user WHERE lg_USER_ID = '${ADMIN}'`).split(',').filter(Boolean);
  const droitId = q(`SELECT IFNULL(MAX(lg_PRIVELEGE_ID), '') FROM t_privilege WHERE str_NAME = '${DROIT}'`);
  const ajoutes = [];
  /* Codex 17/12 : droit retire meme si le test s'arrete avant son bloc protege (connexion en echec, exception) */
  process.on('exit', () => { if (ajoutes.length) { try { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('${ajoutes.join("','")}')`); } catch (e) { /* deja retire */ } } });
  for (const r of roles) {
    if (droitId && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '${r}' AND lg_PRIVILEGE_ID = '${droitId}'`) === '0') {
      const id = 'ZZAUDIT-' + Date.now() + '-' + r.slice(0, 8);
      exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('${id}', '${r}', '${droitId}', NOW(), NOW())`);
      ajoutes.push(id);
    }
  }
  C.parametre('KEY_ANNULATION_DATEE_RECUL_J', '7');
  C.parametre('KEY_IMPRIMER_TICKET_CAISSE', '0');
  const sess = await C.connecter();
  const { p, api } = sess;
  const venteIds = [];
  try {
    ok('Précondition : droit dédié déclaré en base', !!droitId, droitId || 'absent');
    const VC = C.venteComptant(api);
    const A = await VC.vendre(P1, 3), B = await VC.vendre(P2, 2), Cc = await VC.vendre(P2, 1), D = await VC.vendre(P2, 4);
    venteIds.push(A, B, Cc, D);
    versJour(A, J2); versJour(Cc, J10); versJour(D, J2);
    /* D a cree un ticket monnaie intact (pose en base) : sa contre-passation se ferait au jour reel (regle D10) */
    exec(`INSERT INTO ticket_monnaie (id, numero, vente_origine_id, montant_recu, montant_du, montant_remis, montant_initial, solde, emplacement_id, createur_id, statut)`
      + ` VALUES ('ZZAUDIT-TM-${Date.now()}', 'ZZTM${String(Date.now()).slice(-8)}', '${D}', 1000, 50, 0, 50, 50, '1', '${ADMIN}', 'EN_COURS')`);
    const prix = (id) => Number(q(`SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`));
    const netA = Number(q(`SELECT montantNet FROM mvttransaction WHERE pkey = '${A}'`));
    ok('Précondition : 3 ventes de montants différents, A à J-2, C à J-10', A && B && Cc && new Set([prix(A), prix(B), prix(Cc)]).size === 3
      && q(`SELECT DATE(dt_UPDATED) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${A}'`) === iso(J2), [prix(A), prix(B), prix(Cc)].join(' / '));

    /* avant : Ticket Z de J-2, stock du produit 1, suivi */
    const ticketZ = async () => {
      const r = await api('POST', '../api/v1/caisse/fetch-tickez', { dtStart: iso(J2), dtEnd: iso(J2), hrStart: '00:00', hrEnd: '23:59', userId: 'ALL', description: 'ALL' });
      const t = (r.data && r.data.totaux) || [];
      const lu = (lib) => { const x = t.find((y) => y.modeLibelle === lib); return x ? Number(String(x.montant).replace(/[^0-9-]/g, '')) : NaN; };
      return { brut: JSON.stringify(t).slice(0, 300), total: lu('CHIFFRE D\'AFFAIRES TOTAL GLOBAL'), esp: lu('TOTAL ESP') };
    };
    const z0 = await ticketZ();
    const stock0 = C.stock(P1);

    /* ecran : Vente terminées, periode depuis J-2, reference de A */
    await V.ouvrirMenu(p, 'SERVICE CLIENT', 'Vente terminées');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    const chercher = async (ref, id) => {
      await V.saisirPeriode(p, 'ventemanager #dtEnd', fr(J2), fr(AUJ));
      await V.cliquer(p, 'ventemanager #query');
      await p.keyboard.press('Control+A'); await p.keyboard.type(ref, { delay: 20 }); await p.keyboard.press('Enter');
      await p.waitForFunction((x) => { const s = Ext.ComponentQuery.query('ventemanager gridpanel')[0].getStore(); return !s.isLoading() && s.findExact('lgPREENREGISTREMENTID', x) >= 0; }, id, { timeout: 60000 });
      await p.waitForTimeout(800);
      return p.evaluate((x) => { const g = Ext.ComponentQuery.query('ventemanager gridpanel')[0], s = g.getStore(); return g.getView().getNode(s.getAt(s.findExact('lgPREENREGISTREMENTID', x))).id; }, id);
    };
    const icone = (ligne) => p.locator(`#${ligne} img[data-qtip="Annuler à la date de la vente"]`).filter({ visible: true });
    const refDe = (id) => q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
    const ligneB = await chercher(refDe(B), B);
    ok('Icône absente sur une vente du jour (B)', await icone(ligneB).count() === 0);
    const ligneA = await chercher(refDe(A), A);
    ok('Icône « Annuler à la date de la vente » visible sur la vente de J-2 (A)', await icone(ligneA).count() === 1);
    const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await icone(ligneA).first().click();
    const avis = p.locator('.prestige-motif-vente .prestige-motif-avis').first();
    await avis.waitFor({ state: 'visible', timeout: 10000 });
    const texteAvis = (await avis.textContent()).trim();
    ok('Avis dans le menu : date d\'effet et états déjà édités qui vont changer', texteAvis.includes(fr(J2)) && /ticket Z/.test(texteAvis) && /vont changer/.test(texteAvis), texteAvis);
    const motif = p.locator('.prestige-motif-vente .prestige-motif-item').filter({ hasText: 'Erreur de saisie' }).first();
    await motif.click();
    await p.waitForTimeout(600);
    const confirmer = p.locator('.prestige-motif-vente .prestige-motif-item').filter({ hasText: 'Annuler au ' + fr(J2) }).first();
    ok('Premier clic : la confirmation s\'affiche dans le motif (« Annuler au … ? »)', await confirmer.isVisible(), await confirmer.textContent().catch(() => ''));
    ok('Rien n\'est annulé au premier clic', annulationDe(A) === '');
    /* plan du 21/12, point 5 : ticket d'annulation imprime automatiquement ; appel intercepte (rien ne sort de l'imprimante) */
    const impressions = [];
    const ticket = (route) => { impressions.push(route.request().url().split('/ticket/').pop().split('?')[0]); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); };
    await p.route(/\/api\/v1\/vente\/ticket\//, ticket);
    await confirmer.click();
    const fin = Date.now() + 60000;
    while (Date.now() < fin && !annulationDe(A)) { await p.waitForTimeout(500); }
    const AA = annulationDe(A);
    ok('Second clic : vente A annulée', !!AA);
    await p.waitForTimeout(1500);
    await p.unroute(/\/api\/v1\/vente\/ticket\//, ticket);
    ok('Ticket d\'annulation imprimé automatiquement, une seule fois, pour l\'annulation (pas pour la vente)', impressions.length === 1 && impressions[0] === 'vno/' + AA, JSON.stringify({ impressions, AA }));
    ok('Aucune fenêtre surgissante (ni boîte ExtJS, ni dialogue du navigateur)', dialogues.length === 0 && (await V.texteMessage(p)) === '', dialogues.join(' | ') + (await V.texteMessage(p)));
    const toast = await p.evaluate(() => Array.from(document.querySelectorAll('body *')).filter((e) => e.children.length === 0 && /annulée au/.test(e.textContent)).map((e) => e.textContent).join(' | '));
    ok('Message discret : « Vente … annulée au J-2 »', toast.includes(fr(J2)), toast);

    /* bilan avant / apres */
    const t = traces(A, AA);
    const [vN, vP, vD, vC] = t.vente.split('|');
    ok('Bilan : une vente d\'annulation, montant opposé, datée de J-2, hors statistiques', vN === '1' && Number(vP) === -prix(A) && vD === iso(J2) && vC === '0', t.vente);
    ok('Bilan : une ligne, quantité -3, datée de J-2', t.lignes === `1|-3|${iso(J2)}`, t.lignes);
    const [cN, cM, cD, cCr, cChk] = t.caisse.split('|');
    ok('Bilan : un mouvement de caisse, montant -net de A, mvtdate et création à J-2, hors statistiques', cN === '1' && Number(cM) === -netA && cD === iso(J2) && cCr === iso(J2) && cChk === '0', t.caisse + ' / net ' + netA);
    ok('Bilan : mouvement de caisse de A neutralisé (checked 0), comme une annulation du jour', t.caisseVente === '1|0', t.caisseVente);
    const sommes = q(`SELECT CONCAT(SUM(montant), '|', SUM(montantNet), '|', SUM(montantPaye), '|', SUM(montantRegle), '|', SUM(IFNULL(montantVerse, 0)), '|', SUM(montantRestant), '|', SUM(montantRemise)) FROM mvttransaction WHERE pkey IN ('${A}', '${AA}')`);
    ok('Caisse : vente + annulation = 0 sur chaque montant (montant, net, payé, réglé, versé, restant, remise)', /^0\|0\|0\|0\|0\|0\|0$/.test(sommes), sommes + ' ; versé de A ' + q(`SELECT IFNULL(montantVerse, 0) FROM mvttransaction WHERE pkey = '${A}'`));
    const [rN, rM, rD] = t.recette.split('|');
    ok('Bilan : une recette, montant opposé à celle de A, datée de J-2', rN === '1' && Number(rM) === -Number(q(`SELECT int_AMOUNT FROM t_recettes WHERE str_REF_FACTURE = '${A}'`)) && rD === iso(J2), t.recette);
    const [gN, , gD] = t.reglement.split('|');
    ok('Bilan : un règlement d\'annulation, montant opposé à celui de A, daté de J-2', gN === '1' && gD === iso(J2)
      && Number(t.reglement.split('|')[1]) === -Number(q(`SELECT SUM(montant) FROM vente_reglement WHERE vente_id = '${A}'`)), t.reglement);
    ok('Bilan : un mouvement de stock, -3, daté de J-2, emplacement 1', t.stock === `1|-3|${iso(J2)}|1`, t.stock);
    ok('Bilan : aucun instantané d\'« annulation antérieure »', t.instantane === '0', t.instantane);
    ok('Bilan : vente A annulée, date d\'annulation = J-2, hors statistiques', t.venteA === `1|${iso(J2)}|0`, t.venteA);
    ok('Trace : une ligne, effet J-2, saisie du jour, utilisateur = opérateur', t.trace === `1|${iso(J2)}|${iso(AUJ)}|${ADMIN}`, t.trace);
    ok('Aucune écriture de l\'annulation datée du jour (caisse, recette, stock)', q(`SELECT (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${AA}' AND mvtdate = CURDATE())`
      + ` + (SELECT COUNT(*) FROM t_recettes WHERE str_REF_FACTURE = '${AA}' AND DATE(dt_CREATED) = CURDATE())`
      + ` + (SELECT COUNT(*) FROM hmvtproduit h JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID WHERE d.lg_PREENREGISTREMENT_ID = '${AA}' AND h.mvtdate = CURDATE())`) === '0');
    ok('Stock du produit 1 = avant + 3 (emplacement 1)', C.stock(P1) === stock0 + 3, C.stock(P1) + ' / ' + (stock0 + 3));
    /* suivi : mouvements de A et de son annulation : stock final de l'annulation = debut + quantite rendue */
    const suivi = q(`SELECT CONCAT(h.qteDebut, '|', h.qteMvt, '|', h.qteFinale) FROM hmvtproduit h JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID WHERE d.lg_PREENREGISTREMENT_ID = '${AA}'`).split('|').map(Number);
    ok('Suivi du mouvement d\'annulation : début - (-3) = fin, fin = stock actuel', suivi[0] - suivi[1] === suivi[2] && suivi[2] === C.stock(P1), suivi.join(' / ') + ' ; stock ' + C.stock(P1));

    /* rapprochement */
    const z1 = await ticketZ();
    ok('Ticket Z de J-2 : chiffre d\'affaires total = avant - montant de A', z1.total === z0.total - netA, `avant ${z0.total}, après ${z1.total}, A ${netA}`);
    ok('Ticket Z de J-2 : total espèces = avant - montant de A', z1.esp === z0.esp - netA, `avant ${z0.esp}, après ${z1.esp}, A ${netA}`);
    const ecran = await p.evaluate(([a, aa]) => { const s = Ext.ComponentQuery.query('ventemanager gridpanel')[0].getStore();
      const r = s.findRecord('lgPREENREGISTREMENTID', a, 0, false, true, true), x = s.findRecord('lgPREENREGISTREMENTID', aa, 0, false, true, true);
      return { annulee: r ? r.get('cancel') : null, dateAnnulation: x ? x.get('mvdate') : null, prixAnnulation: x ? x.get('intPRICE') : null }; }, [A, AA]);
    if (ecran.annulee === null) { await chercher(refDe(A), A); }
    const ecran2 = await p.evaluate((a) => { const s = Ext.ComponentQuery.query('ventemanager gridpanel')[0].getStore();
      const r = s.findRecord('lgPREENREGISTREMENTID', a, 0, false, true, true); return r ? { annulee: r.get('cancel'), icone: testextjs.app.getController('VenteFinisCtr').annulationDateePossible(r) } : null; }, A);
    ok('Écran « Vente terminées » : A affichée annulée, plus d\'icône d\'annulation datée', ecran2 && ecran2.annulee === true && ecran2.icone === false, JSON.stringify(ecran2));
    const liste = await api('GET', `../api/v1/ventestats?query=${encodeURIComponent(refDe(AA))}&dtStart=${iso(J2)}&dtEnd=${iso(J2)}&start=0&limit=20&page=1`);
    const ligne = ((liste.data || liste.liste || [])).find((x) => x.lgPREENREGISTREMENTID === AA);
    ok('Liste des ventes de J-2 : l\'annulation y figure au jour J-2, montant = base', !!ligne && (ligne.dtUPDATED === fr(J2) && Number(ligne.intPRICE) === -prix(A)), ligne ? ligne.dtUPDATED + ' ' + ligne.intPRICE : 'route de liste non lue (' + liste.http + ')');
    const image = await api('GET', '../api/v1/vente/ticket/vno/' + AA + '/image');
    ok('Ticket de l\'annulation rendu', image.success === true && image.tickets && image.tickets.length > 0, image.msg || image.http);
    const lus = await api('GET', `../api/v1/vente-motifs/annulation-datee/traces?dtStart=${iso(AUJ)}&dtEnd=${iso(AUJ)}`);
    const tr = (lus.data || []).find((x) => x.venteId === A);
    ok('Traces relues par l\'API = base (vente, annulation, utilisateur, effet, motif)', tr && tr.annulationId === AA && tr.effet.startsWith(fr(J2)) && tr.motif === 'Erreur de saisie'
      && tr.utilisateur === q(`SELECT str_LOGIN FROM t_user WHERE lg_USER_ID = '${ADMIN}'`), JSON.stringify(tr || lus).slice(0, 400));

    /* refus */
    const refus = async (id, corps) => api('POST', '../api/v1/vente-motifs/annulation-datee/' + id, corps || { motifId: 'MVA_SAISIE', commentaire: '' });
    let r = await refus(A);
    ok('Refus : vente déjà annulée', r.success === false && /déjà annulée/.test(r.msg), r.msg);
    r = await refus(B);
    ok('Refus : vente du jour', r.success === false && /du jour/.test(r.msg), r.msg);
    r = await refus(Cc);
    ok('Refus : au-delà du recul (7 jours)', r.success === false && /7 jour/.test(r.msg), r.msg);
    r = await refus(Cc, { motifId: '', commentaire: '' });
    ok('Refus : motif absent', r.success === false && !!r.msg, r.msg);
    const mvtCaisse0 = q(`SELECT COUNT(*) FROM t_mvt_caisse WHERE DATE(dt_CREATED) = CURDATE()`);
    r = await refus(D);
    ok('Refus : vente avec ticket monnaie (contre-passation impossible à la date de la vente)', r.success === false && /ticket monnaie/i.test(r.msg || ''), r.msg || JSON.stringify(r).slice(0, 200));
    ok('Refus ticket monnaie : vente D intacte, ticket intact, aucun mouvement de caisse', annulationDe(D) === ''
      && q(`SELECT CONCAT(statut, '|', solde) FROM ticket_monnaie WHERE vente_origine_id = '${D}'`) === 'EN_COURS|50'
      && q(`SELECT COUNT(*) FROM t_mvt_caisse WHERE DATE(dt_CREATED) = CURDATE()`) === mvtCaisse0);
    exec("UPDATE t_parameters SET str_VALUE = '0' WHERE str_KEY = 'KEY_ANNULATION_DATEE_RECUL_J'");
    r = await refus(Cc);
    ok('Refus : recul paramétré à 0', r.success === false && /0 jour/.test(r.msg), r.msg);
    ok('Aucune écriture après les refus (B et C intactes)', annulationDe(B) === '' && annulationDe(Cc) === '' && q(`SELECT COUNT(*) FROM t_annulation_datee WHERE vente_id IN ('${B}', '${Cc}')`) === '0');
    ok('Aucune erreur JavaScript à l\'écran', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    if (venteIds.length && q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_annulation_datee'") === '1') {
      exec(`DELETE FROM t_annulation_datee WHERE vente_id IN ('${venteIds.filter(Boolean).join("','")}')`);
    }
    if (venteIds.length) {
      const ids = `'${venteIds.filter(Boolean).join("','")}'`;
      exec(`DELETE m FROM ticket_monnaie_mouvement m JOIN ticket_monnaie t ON t.id = m.ticket_id WHERE t.vente_origine_id IN (${ids}); DELETE FROM ticket_monnaie WHERE vente_origine_id IN (${ids})`);
    }
    if (ajoutes.length) { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('${ajoutes.join("','")}')`); }
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
