/* TICKET MONNAIE, LOT 0 : GARDE DE NON-REGRESSION DE LA CAISSE (analyse du 02/12/2026, aucune fonctionnalite).
 *
 * Fige, par le vrai chemin des ecrans, les chiffres que la caisse donne aujourd'hui, avant tout changement du ticket
 * monnaie. Chaque lot suivant rejoue ce test : sans ticket, les chiffres doivent rester identiques au franc pres.
 *
 * Parcours (compte d'essai, une session) :
 *  - « Ouverture/clôture caisse » : fond de caisse tape (FOND), « Ouvrir la caisse », « Non » au ticket ;
 *  - trois ventes au comptant (menu Ventes, CIP tape, montant recu tape, « TERMINER LA VENTE », « Non » au ticket) :
 *      A : 1 produit, le client tend le billet rond superieur (monnaie rendue) ;
 *      B : 1 produit tape deux fois (quantite 2), montant exact (pas de monnaie) ;
 *      C : 2 produits, le client tend net + 1 350 (monnaie rendue) ;
 *  - « Mouvements de caisse » : une entree de 1 350 et une sortie de 850 en especes ;
 *  - « Clôturer la caisse » (deux clics), billetage tape, « VALIDER ».
 * Lecteurs compares (memes appels que les ecrans) :
 *  - ecran de vente (monnaie affichee) = ticket reimprime (apercu VNO : especes versees, monnaie rendue, net) = base ;
 *  - Ticket Z (« ALL » et ventes seules, caissier du test) ;
 *  - balance vente caisse (metaData et ventilation) ;
 *  - gestion de caisse (resumecaisse : especes attendues a la cloture, billetage, ecart) ;
 *  - mouvements de caisse (mvtcaisses) et liste de caisse (listecaisse) ;
 *  - recapitulatif recette (stats-recette-caisse/data et /modes).
 * Bilan par vente : un seul mvttransaction, un seul vente_reglement, une seule recette, aucun t_mvt_caisse.
 * Delais : cloture d'une vente <= PLAFOND_CLOTURE_MS (3 000, comme test-vente-delais-ajout-cloture-0212.js).
 *
 * Base : copie de travail (DB_TEST, E2E_BASE_LIBRE=1 pour une autre copie que laborex_v1_db), BASE = adresse de
 * Prestige. Tout ce que le test ecrit est retire. Lancement seul : node src/test/e2e/ticket-monnaie/test-lot0-garde-caisse.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;
const vues = L.vues;

const FOND = 5000;
const ENTREE = 1350;
const SORTIE = 850;
const PLAFOND_CLOTURE_MS = Number(process.env.PLAFOND_CLOTURE_MS || 3000);
const ECRAN_CAISSE = 'caisseouverturecloture';
const U = C.ADMIN;
const MARQUE_MVT = 'ZZE2E-TM0-' + String(Date.now()).slice(-6);
const n = (s) => Number(String(s === undefined || s === null ? '' : s).replace(/[^\d-]/g, '')) || 0;
const auJour = () => q("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d')");
const heure = (decalage) => q("SELECT DATE_FORMAT(NOW() + INTERVAL " + (decalage || 0) + " MINUTE, '%H:%i')");

/* caisses deja ouvertes et fonds en attente du compte d'essai : mis de cote le temps du test, puis rendus */
const deCote = q("SELECT IFNULL(GROUP_CONCAT(ld_CAISSE_ID), '') FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "' AND str_STATUT = 'is_Using'").split(',').filter(Boolean);
const fondsDeCote = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(ID_COFFRE_CAISSE, '=', str_STATUT)), '') FROM t_coffre_caisse WHERE lg_USER_ID = '" + U
  + "' AND str_STATUT IN ('is_Waiting_validation', 'is_Assign')").split(',').filter(Boolean).map((x) => x.split('='));
const caisseAvant = q("SELECT IFNULL(MAX(CONCAT_WS('|', lg_CAISSE_ID, int_SOLDE, dt_UPDATED, IFNULL(lg_UPDATED_BY, ''))), '') FROM t_caisse WHERE lg_USER_ID = '" + U + "'");
const depuis = (table, col) => "FROM " + table + " WHERE lg_USER_ID = '" + U + "' AND " + col + " >= '" + C.DEBUT + "'";

function nettoyerCaisse() {
  q("CREATE TEMPORARY TABLE e2e_tm_r AS SELECT ld_CAISSE_ID id " + depuis('t_resume_caisse', 'dt_CREATED') + ";"
    + " DELETE FROM t_billetage_details WHERE lg_BILLETAGE_ID IN (SELECT lg_BILLETAGE_ID FROM t_billetage WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_tm_r));"
    + " DELETE FROM t_billetage WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_tm_r);"
    + " DELETE FROM ligne_resume_caisse WHERE resume_caisse_id IN (SELECT id FROM e2e_tm_r);"
    + " DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_tm_r);"
    + " DELETE FROM t_coffre_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + C.DEBUT + "';"
    + " DROP TEMPORARY TABLE e2e_tm_r");
  if (caisseAvant) {
    const [id, solde, maj, par] = caisseAvant.split('|');
    q("UPDATE t_caisse SET int_SOLDE = " + solde + ", dt_UPDATED = '" + maj + "', lg_UPDATED_BY = " + (par ? "'" + par + "'" : 'NULL') + " WHERE lg_CAISSE_ID = '" + id + "'");
  } else {
    q("DELETE FROM t_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + C.DEBUT + "'");
  }
  if (deCote.length) { q("UPDATE t_resume_caisse SET str_STATUT = 'is_Using' WHERE ld_CAISSE_ID IN ('" + deCote.join("','") + "')"); }
  fondsDeCote.forEach(([id, st]) => q("UPDATE t_coffre_caisse SET str_STATUT = '" + st + "' WHERE ID_COFFRE_CAISSE = '" + id + "'"));
}

/* ---- ecran « Ouverture/clôture caisse » ---- */
async function attendreCaisse(p, ouverte) {
  return p.waitForFunction(([e, o]) => {
    const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
    return v && v.down('#ocOuverture').isDisabled() === o && v.down('#ocCloture').isDisabled() === !o && /ferm|ouvert/.test(v.down('#ocEtat').getEl().dom.textContent);
  }, [ECRAN_CAISSE, ouverte], { timeout: 30000 }).then(() => true).catch(() => false);
}
async function ecranCaisse(p) {
  await L.ouvrirEcran(p, ECRAN_CAISSE);
  await L.visible(p, ECRAN_CAISSE + ' #ocBtnOuvrir');
}
async function ouvrirCaisse(p) {
  await ecranCaisse(p);
  if (!(await attendreCaisse(p, false))) { throw new Error('La caisse du compte d\'essai n\'est pas fermée'); }
  const champ = await p.evaluate((e) => Ext.ComponentQuery.query(e)[0].down('#ocMontant').inputEl.id, ECRAN_CAISSE);
  await p.click('#' + champ, { clickCount: 3 });
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(FOND), { delay: 30 });
  await vues.cliquer(p, ECRAN_CAISSE + ' #ocBtnOuvrir');
  if (await vues.attendreMessage(p, 'impression', 20000)) { await vues.repondre(p, 'no'); }
  if (!(await attendreCaisse(p, true))) { throw new Error('Ouverture de caisse non confirmée par l\'écran'); }
}
/* billetage : [nombre de 10 000, 5 000, 500] */
async function cloturerCaisse(p, billets) {
  await ecranCaisse(p);
  await attendreCaisse(p, true);
  await vues.cliquer(p, ECRAN_CAISSE + ' #ocBtnCloturer');
  await p.waitForTimeout(300);
  await vues.cliquer(p, ECRAN_CAISSE + ' #ocBtnCloturer');
  await p.waitForFunction(() => { const c = Ext.getCmp('int_NB_DIX'); return c && c.isVisible(true); }, null, { timeout: 30000 });
  for (const [id, nb] of [['int_NB_DIX', billets[0]], ['int_NB_CINQ', billets[1]], ['int_NB_CINQ_CENT', billets[2]]]) {
    if (!nb) { continue; }
    await p.click('#' + (await p.evaluate((x) => Ext.getCmp(x).inputEl.id, id)));
    await p.keyboard.type(String(nb));
  }
  await p.keyboard.press('Tab');
  await vues.cliquer(p, 'window[title=BILLETAGE] button[text=VALIDER]');
  const info = await vues.attendreMessage(p, 'succès', 30000);
  if (info) { await vues.repondre(p, 'ok'); }
  return !!info && await attendreCaisse(p, false);
}

/* ---- ecran de vente ---- */
const empreinte = (p) => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getRange()
  .map((r) => r.get('intCIP') + ':' + r.get('intQUANTITY') + ':' + r.get('intPRICE')).join(',') : ''; }, L.GRILLE);
async function ajouter(p, cip) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 15 });
  const avant = await empreinte(p);
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  const r = await rep;
  await p.waitForFunction(([g, a]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getRange()
    .map((y) => y.get('intCIP') + ':' + y.get('intQUANTITY') + ':' + y.get('intPRICE')).join(',') !== a; }, [L.GRILLE, avant], { timeout: 60000, polling: 20 });
  await p.waitForTimeout(400);
  if (r.status() !== 200) { throw new Error('Ajout refusé (' + r.status() + ') : ' + cip); }
}
/* verse(net) : ce que le client tend ; renvoie net, recu et monnaie affiches par l'ecran, duree de la cloture */
async function terminer(p, verse) {
  const net = await p.evaluate(() => testextjs.app.getController('VenteCtr').current.intPRICE);
  const tendu = verse(net);
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(tendu), { delay: 40 });
    await p.waitForTimeout(300);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
    if (saisi === tendu) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(600);
  const monnaieEcran = await p.evaluate(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldset] [xtype=container] #montantRemis')[0];
    return f ? Number(String(f.getValue()).replace(/[^\d]/g, '')) || 0 : null; });
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 120000 });
  rep.catch(() => {});
  const t0 = Date.now();
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const x = await rep;
  await p.waitForFunction((g) => { const b = Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible());
    const y = Ext.ComponentQuery.query(g)[0]; return b || (y && y.getStore().getCount() === 0); }, L.GRILLE, { timeout: 60000, polling: 20 });
  const ms = Date.now() - t0;
  await p.waitForTimeout(500);
  for (let i = 0; i < 5 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  return { http: x.status(), net, tendu, monnaieEcran, ms };
}

/* ---- ecran « Mouvements de caisse » : entree (5) ou sortie (4) en especes ---- */
async function mouvementCaisse(p, sens, montant, commentaire) {
  await L.ouvrirEcran(p, 'mvtcaissemanager');
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('mvtcaissemanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  await vues.cliquer(p, 'mvtcaissemanager button[text=Créer]');
  await p.waitForFunction(() => Ext.getCmp('paydebtID') && Ext.getCmp('paydebtID').isVisible(true), null, { timeout: 20000 });
  await p.waitForTimeout(600);
  await vues.choisir(p, '#lg_TYPE_MVT_CAISSE_ID', sens === 'entree' ? /^\s*Entr/i : /^\s*Sorties? de caisse/i);
  const type = await p.evaluate(() => Ext.getCmp('lg_TYPE_MVT_CAISSE_ID').getValue());
  await p.waitForTimeout(600);
  await vues.saisir(p, '#int_MONTANT_Add_MvtCaisse', String(montant));
  await vues.saisir(p, '#str_COMMENTAIRE_MOUVEMENT', commentaire);
  await vues.cliquer(p, '#btn_clt_saveID');
  const msg = await vues.attendreMessage(p, 'imprimer le ticket', 15000);
  if (!msg) { throw new Error('Mouvement de caisse refusé : ' + (await vues.texteMessage(p))); }
  await vues.repondre(p, 'cancel');
  await p.waitForTimeout(800);
  return type;
}

/* ---- lecteurs ---- */
const lire = (p, url) => p.evaluate(async (u) => { const r = await fetch(u); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { brut: t.slice(0, 300) }; } }, url);
const poster = (p, url, corps) => p.evaluate(async ([u, c]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { brut: t.slice(0, 300) }; } }, [url, corps]);
/* lignes [libelle, montant] d'un tableau du Z */
const paires = (t) => { const o = {}; (t || []).forEach((x) => { o[x.modeLibelle] = n(x.montant); }); return o; };
async function ticketZ(p, description, debut, fin) {
  const j = await poster(p, '../api/v1/caisse/fetch-tickez', { dtStart: auJour(), dtEnd: auJour(), hrStart: debut, hrEnd: fin, userId: U, description });
  const d = (j.data && j.data.datas) || [];
  return { caissiers: d.length, modes: paires(d[0] && d[0].modePaymentAmounts), totaux: paires(d[0] && d[0].totaux), general: paires(j.data && j.data.totaux) };
}
const cle = (o, re) => Object.keys(o).find((k) => re.test(k));
const val = (o, re) => { const k = cle(o, re); return k === undefined ? 0 : o[k]; };

(async () => {
  let sess = null;
  const ventes = [];
  try {
    if (deCote.length) { q("UPDATE t_resume_caisse SET str_STATUT = 'E2ETM0' WHERE ld_CAISSE_ID IN ('" + deCote.join("','") + "')"); }
    fondsDeCote.forEach(([id]) => q("UPDATE t_coffre_caisse SET str_STATUT = 'E2ETM0' WHERE ID_COFFRE_CAISSE = '" + id + "'"));
    const P = [0, 1, 2, 3].map((i) => L.produitSimple(70 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : quatre produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 4 && cips.every(Boolean), cips.join(','));
    const debut = heure(-1);

    sess = await C.connecter();
    const p = sess.p;
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });

    await ouvrirCaisse(p);
    ok('Caisse ouverte par l\'écran, fond ' + FOND, q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', str_STATUT, CAST(int_SOLDE_MATIN AS SIGNED))), '') " + depuis('t_resume_caisse', 'dt_CREATED')) === 'is_Using/' + FOND);

    const SCENARIOS = [
      { nom: 'A (billet rond, monnaie rendue)', saisies: [0], verse: (net) => Math.ceil((net + 1) / 5000) * 5000 },
      { nom: 'B (quantité 2, montant exact)', saisies: [1, 1], verse: (net) => net },
      { nom: 'C (deux produits, net + 1 350)', saisies: [2, 3], verse: (net) => net + 1350 },
    ];
    for (const s of SCENARIOS) {
      await L.nouvelleVente(p);
      for (const i of s.saisies) { await ajouter(p, cips[i]); }
      const id = await L.venteCourante(p);
      L.noterVente(id);
      const r = await terminer(p, s.verse);
      ventes.push(Object.assign({ id, nom: s.nom }, r));
    }

    const typeEntree = await mouvementCaisse(p, 'entree', ENTREE, MARQUE_MVT + '-E');
    const typeSortie = await mouvementCaisse(p, 'sortie', SORTIE, MARQUE_MVT + '-S');
    ok('Mouvements de caisse : entrée de type 5, sortie de type 4', typeEntree === '5' && typeSortie === '4', typeEntree + ' / ' + typeSortie);

    /* ---- vente par vente : ecran = ticket reimprime = base, bilan ---- */
    for (const v of ventes) {
      const monnaie = v.tendu - v.net;
      ok('Vente ' + v.nom + ' : clôturée (200), écran prêt <= ' + PLAFOND_CLOTURE_MS + ' ms', v.http === 200 && v.ms <= PLAFOND_CLOTURE_MS, v.ms + ' ms');
      ok('Vente ' + v.nom + ' : monnaie affichée à l\'écran = reçu - net (' + monnaie + ')', v.monnaieEcran === monnaie, JSON.stringify(v));
      const t = await lire(p, '../api/v1/vente/ticket/vno/' + v.id + '/apercu');
      const tk = t.tickets && t.tickets[0] ? L.lireTicket(t.tickets[0]) : { paires: {}, net: null };
      const verseTicket = n(tk.paires['Espèces versées'] !== undefined ? tk.paires['Espèces versées'] : tk.paires['Montant versé']);
      const rendueTicket = tk.paires['Monnaie rendue'] === undefined ? 0 : n(tk.paires['Monnaie rendue']);
      ok('Vente ' + v.nom + ' : ticket réimprimé = écran (net, espèces versées, monnaie rendue)',
        tk.net === v.net && verseTicket === v.tendu && rendueTicket === monnaie, JSON.stringify({ net: tk.net, paires: tk.paires }));
      const mvt = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', typeTransaction, CAST(montant AS SIGNED), CAST(montantVerse AS SIGNED), CAST(montantPaye AS SIGNED), CAST(montantRegle AS SIGNED), IFNULL(typeReglementId, 'NULL'), IFNULL(typeMvtCaisseId, 'NULL')) SEPARATOR ' ; '), 'aucun') FROM mvttransaction WHERE pkey = '" + v.id + "'");
      const regl = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', type_regelement, CAST(montant AS SIGNED), CAST(montant_attentu AS SIGNED), IFNULL(CAST(montant_verse AS SIGNED), 'NULL')) SEPARATOR ' ; '), 'aucun') FROM vente_reglement WHERE vente_id = '" + v.id + "'");
      const rec = q("SELECT IFNULL(GROUP_CONCAT(CAST(int_AMOUNT AS SIGNED) SEPARATOR ' ; '), 'aucune') FROM t_recettes WHERE str_REF_FACTURE = '" + v.id + "'");
      const mc = q("SELECT COUNT(*) FROM t_mvt_caisse WHERE str_REF_TICKET = '" + v.id + "' OR str_NUM_PIECE_COMPTABLE = '" + v.id + "'");
      const m = mvt.split('/');
      ok('Vente ' + v.nom + ' : base = écran (un mouvement : versé ' + v.tendu + ', payé = réglé = net ' + v.net + ', espèces)',
        mvt.indexOf(';') < 0 && n(m[2]) === v.tendu && n(m[3]) === v.net && n(m[4]) === v.net && m[5] === '1', mvt);
      ok('Vente ' + v.nom + ' : bilan, un seul règlement espèces au net, une seule recette au net, aucun mouvement de caisse',
        regl === '1/' + v.net + '/' + v.net + '/' + v.tendu && rec === String(v.net) && mc === '0', regl + ' | ' + rec + ' | t_mvt_caisse ' + mc);
    }
    const netTotal = ventes.reduce((s, v) => s + v.net, 0);
    const monnaieTotale = ventes.reduce((s, v) => s + v.tendu - v.net, 0);
    const especesAttendues = netTotal + ENTREE - SORTIE;

    /* ---- Ticket Z ---- */
    const fin = heure(2);
    const zAll = await ticketZ(p, 'ALL', debut, fin);
    const zVente = await ticketZ(p, 'VENTE', debut, fin);
    /* CONSTAT DU 03/12 (defaut suspecte, anterieur au ticket monnaie, fige tel quel) : en « ALL », la ligne « Espèce
       Sortie » vaut fond - sortie (le fond de caisse, type 1 enregistre en SORTIE, y est compte en positif) et le
       « Total espèce » inclut donc le fond : net + entree + fond - sortie. */
    ok('Ticket Z « ALL » (chiffres actuels figés) : espèces des ventes = net (' + netTotal + '), entrée ' + ENTREE + ', « Espèce Sortie » = fond - sortie ('
      + (FOND - SORTIE) + '), total espèce = net + entrée + fond - sortie (' + (netTotal + ENTREE + FOND - SORTIE) + ')',
      zAll.caissiers === 1 && val(zAll.modes, /^Esp[eè]ce\(vno/i) === netTotal && val(zAll.modes, /Entr/i) === ENTREE
      && val(zAll.modes, /Sortie/i) === FOND - SORTIE && val(zAll.totaux, /^Total esp/i) === netTotal + ENTREE + FOND - SORTIE
      && val(zAll.general, /^TOTAL ESP/i) === netTotal + ENTREE + FOND - SORTIE && Object.keys(zAll.modes).length === 3, JSON.stringify(zAll));
    ok('Ticket Z ventes seules : espèces = net, aucune entrée ni sortie, total espèce = net',
      zVente.caissiers === 1 && val(zVente.modes, /^Esp[eè]ce\(vno/i) === netTotal && cle(zVente.modes, /Entr|Sortie/i) === undefined
      && val(zVente.totaux, /^Total esp/i) === netTotal, JSON.stringify(zVente));
    ok('Ticket Z : la monnaie rendue (' + monnaieTotale + ') n\'apparaît nulle part', !JSON.stringify([zAll, zVente]).includes(':' + (netTotal + monnaieTotale) + ','), '');

    /* ---- balance vente caisse ---- */
    const bal = await lire(p, '../api/v1/balance/balancesalecash?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const md = bal.metaData || {};
    const vt = bal.ventilation || {};
    ok('Balance : CA = espèces = net (' + netTotal + '), fond ' + FOND + ', entrée ' + ENTREE + ', sortie -' + SORTIE + ', ' + ventes.length + ' ventes',
      n(md.montantTTC) === netTotal && n(md.montantEsp) === netTotal && n(md.fondCaisse) === FOND && n(md.montantEntre) === ENTREE
      && n(md.montantSortie) === -SORTIE && n(md.nbreVente) === ventes.length,
      JSON.stringify({ montantTTC: md.montantTTC, montantNet: md.montantNet, montantEsp: md.montantEsp, fondCaisse: md.fondCaisse, montantEntre: md.montantEntre, montantSortie: md.montantSortie, nbreVente: md.nbreVente }));
    const caisseV = vt.caisse || {};
    ok('Balance, ventilation : CA et espèces = net, entrée ' + ENTREE + ', sortie -' + SORTIE + ', fond ' + FOND + ', mouvements ' + (ENTREE + SORTIE) + ' (chiffres actuels figés)',
      n(vt.chiffreAffaires) === netTotal && n(vt.especes && vt.especes.montant) === netTotal
      && n(caisseV.entrees && caisseV.entrees.montant) === ENTREE && n(caisseV.sorties && caisseV.sorties.montant) === -SORTIE
      && n(caisseV.fondCaisse && caisseV.fondCaisse.montant) === FOND && n(caisseV.mouvements && caisseV.mouvements.montant) === ENTREE + SORTIE,
      JSON.stringify({ ca: vt.chiffreAffaires, especes: vt.especes, caisse: caisseV }));

    /* ---- recapitulatif recette ---- */
    const rr = await lire(p, '../api/v1/stats-recette-caisse/data?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const ligne = ((rr.data || [])[0]) || {};
    /* CONSTAT DU 03/12 (defaut suspecte, fige) : montantSolde = especes + entree - montantSortie, avec une sortie deja
       negative : la sortie est ajoutee (net + entree + sortie). */
    ok('Récapitulatif recette (chiffres actuels figés) : espèces = TTC = net, entrée ' + ENTREE + ', sortie -' + SORTIE
      + ', mouvements ' + (ENTREE + SORTIE) + ', solde = net + entrée + sortie (' + (netTotal + ENTREE + SORTIE) + ')',
      (rr.data || []).length === 1 && n(ligne.montantEspece) === netTotal && n(ligne.montantTtc) === netTotal
      && n(ligne.montantEntre) === ENTREE && n(ligne.montantSortie) === -SORTIE
      && n(ligne.montantMouvements) === ENTREE + SORTIE && n(ligne.montantSolde) === netTotal + ENTREE + SORTIE,
      JSON.stringify({ montantEspece: ligne.montantEspece, montantTtc: ligne.montantTtc, montantEntre: ligne.montantEntre, montantSortie: ligne.montantSortie, montantSolde: ligne.montantSolde, montantMouvements: ligne.montantMouvements }));
    const modes = await lire(p, '../api/v1/stats-recette-caisse/modes?dtStart=' + auJour() + '&dtEnd=' + auJour());
    const esp = (modes.data || []).find((x) => String(x.modeId) === '1') || {};
    ok('Récapitulatif des modes : CA = net, espèces = net, ' + ventes.length + ' opérations',
      n(modes.chiffreAffaires) === netTotal && n(esp.montant) === netTotal && n(esp.operations) === ventes.length,
      JSON.stringify({ ca: modes.chiffreAffaires, especes: esp }));

    /* ---- mouvements de caisse et liste de caisse ---- */
    const mv = await lire(p, '../api/v1/caisse/mvtcaisses?start=0&limit=50&user=' + U + '&dtStart=' + auJour() + '&dtEnd=' + auJour());
    const mvEsp = (mv.metaData || []).find((x) => /esp/i.test(String(x.modeReglement))) || {};
    ok('Mouvements de caisse : fond + entrée - sortie en espèces (' + (FOND + ENTREE - SORTIE) + '), 3 mouvements',
      n(mvEsp.amount) === FOND + ENTREE - SORTIE && (mv.data || []).length === 3, JSON.stringify({ metaData: mv.metaData, lignes: (mv.data || []).length }));
    const lc = await lire(p, '../api/v1/caisse/listecaisse?start=0&limit=50&page=1&user=' + U + '&startDate=' + auJour() + '&endDate=' + auJour() + '&startH=' + debut + '&endH=' + fin);
    const lcEsp = (lc.metaData || []).find((x) => /esp/i.test(String(x.modeReglement))) || {};
    /* CONSTAT DU 03/12 (fige) : comme le Z, la liste de caisse compte le fond dans les especes, et la sortie apparait
       aussi en ligne « Annulation ». */
    const lcAnn = (lc.metaData || []).find((x) => /annul/i.test(String(x.modeReglement))) || {};
    ok('Liste de caisse (chiffres actuels figés) : espèces = net + entrée + fond - sortie (' + (netTotal + ENTREE + FOND - SORTIE) + '), « Annulation » = -' + SORTIE,
      n(lcEsp.amount) === netTotal + ENTREE + FOND - SORTIE && n(lcAnn.amount) === -SORTIE, JSON.stringify(lc.metaData));

    /* ---- cloture de caisse et gestion de caisse ---- */
    const billets = [Math.floor(especesAttendues / 10000), Math.floor((especesAttendues % 10000) / 5000), 1];
    const compte = billets[0] * 10000 + billets[1] * 5000 + billets[2] * 500;
    ok('Clôture de caisse par l\'écran (billetage ' + compte + ')', await cloturerCaisse(p, billets), '');
    const rc = await lire(p, '../api/v1/caisse/resumecaisse?dtStart=' + auJour() + '&dtEnd=' + auJour() + '&userId=' + U + '&start=0&limit=20');
    const res = (rc.data || []).find((x) => n(x.intSOLDEMATIN) === FOND && /Process|Clôtur|Ferm/i.test(String(x.strSTATUT) + String(x.statut))) || (rc.data || [])[0] || {};
    ok('Gestion de caisse : espèces attendues à la clôture = net + entrée - sortie (' + especesAttendues + '), fond exclu ; billetage ' + compte + ' ; écart = billetage - attendu',
      n(res.intSOLDESOIR) === especesAttendues && n(res.intSOLDEMATIN) === FOND && n(res.billetage) === compte && n(res.ecart) === compte - especesAttendues
      /* lignes de la cloture : ventes en especes = net ; « REGLEMENT » en especes = entree - sortie */
      && JSON.stringify((res.ligneResumeCaisses || []).map((x) => [x.typeLigne, String(x.idRegelement), n(x.montant)])) === JSON.stringify([['VENTE', '1', netTotal]])
      && JSON.stringify((res.ligneReglements || []).map((x) => [x.typeLigne, String(x.idRegelement), n(x.montant)])) === JSON.stringify([['REGLEMENT', '1', ENTREE - SORTIE]]),
      JSON.stringify({ soir: res.intSOLDESOIR, matin: res.intSOLDEMATIN, billetage: res.billetage, ecart: res.ecart, statut: res.strSTATUT, lignes: res.ligneResumeCaisses, reglements: res.ligneReglements }));
    const soldeBase = q("SELECT IFNULL(GROUP_CONCAT(CAST(int_SOLDE_SOIR AS SIGNED)), '') " + depuis('t_resume_caisse', 'dt_CREATED'));
    ok('Gestion de caisse = base (t_resume_caisse.int_SOLDE_SOIR)', n(soldeBase) === n(res.intSOLDESOIR), soldeBase);

    /* ---- bilan global : rien d'autre que ce que le parcours a fait ---- */
    const mvtsCaisse = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', lg_TYPE_MVT_CAISSE_ID, CAST(int_AMOUNT AS SIGNED)) ORDER BY lg_TYPE_MVT_CAISSE_ID), '') " + depuis('t_mvt_caisse', 'dt_CREATED'));
    ok('Bilan : trois mouvements de caisse seulement (fond, sortie, entrée), aucun pour les ventes', mvtsCaisse === '1/' + FOND + ',4/-' + SORTIE + ',5/' + ENTREE, mvtsCaisse);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
    console.log('CHIFFRES ' + JSON.stringify({ netTotal, monnaieTotale, especesAttendues, ventes: ventes.map((v) => [v.net, v.tendu, v.ms]) }));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    nettoyerCaisse();
    ok('Caisse du test retirée, caisses mises de côté rendues',
      q("SELECT COUNT(*) " + depuis('t_resume_caisse', 'dt_CREATED')) === '0' && q("SELECT COUNT(*) " + depuis('t_mvt_caisse', 'dt_CREATED')) === '0'
      && q("SELECT COUNT(*) FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "' AND str_STATUT = 'is_Using'") === String(deCote.length));
    process.exit(C.bilan() ? 1 : 0);
  }
})();
