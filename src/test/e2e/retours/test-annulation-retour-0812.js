/* PLAN DU 08/12, POINT 10 : ANNULER UN RETOUR FOURNISSEUR VALIDE REND LE STOCK (mouvement inverse). Par la liste
 * « Retours fournisseurs », compte e2e, en cliquant comme l'utilisateur.
 *
 * Defaut reproduit (ancien code) : « Supprimer » un retour valide le passait a delete sans rendre le stock, et la
 * liste n'avait pas d'icone « Annuler ». Ce test echoue donc sur l'ancien code (icone absente, JSP qui supprime).
 *
 *  1. Retour de 2 lignes (quantites 2 et 3, deux produits) valide : la liste montre « Annuler », pas « Supprimer ».
 *     Menu des motifs ancre sur l'icone (aucune fenetre) ; « Autre » sans texte est refuse sur place ; un motif arme
 *     le bouton (« Annuler le retour (…) ? »), le second clic annule.
 *  2. Bilan avant / apres : stock et lots revenus exactement a leur valeur d'avant la validation ; un seul mouvement
 *     09 de plus par ligne, de quantite opposee (somme nulle) ; une trace d'annulation (2 lignes, 5 boites, motif,
 *     operateur) ; historique ANNULATION ; journal des fiches ; statut « cancel » (en-tete et lignes). Rien d'autre.
 *  3. Rapprochement : liste (« Annulé », infobulle avec le motif et l'auteur), filtre « Annulés », suivi des
 *     mouvements du produit (quantite retournee du jour, stock final) = base.
 *  4. Deuxieme annulation refusee (stock inchange). Avoir recu : refus explicite, rien ne change. Inventaire cloture
 *     apres le retour : refus qui nomme le produit, rien ne change.
 *  5. Retour en saisie : « Supprimer » (confirmation dans l'icone) le passe a delete, sans mouvement.
 *  6. Sans le droit P_ANNULER_RETOUR_FRS : pas d'icone, le serveur refuse. L'ancienne JSP refuse de supprimer un
 *     retour valide.
 * Tout ce que le test a cree (marque ZZE2E-ANNUL-RETOUR) est retire ; stocks et lots remis a leur valeur de depart.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const privilegeEssai = require('../support/privilege-essai');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
/* le client mariadb de Windows finit ses lignes par \r\n : retire, sinon les identifiants gardent un \r */
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const NOTE = 'ZZE2E-ANNUL-RETOUR';
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_ANNULER_RETOUR_FRS');
/* la validation d'un retour efface son commentaire (comportement existant) : la marque NOTE ne suffit pas, les
   identifiants crees sont notes dans un fichier, relu au nettoyage (et au lancement suivant si le test a ete coupe) */
const FICHIER_IDS = path.join(ENV_E2E.TMP, 'e2e-annulation-retour-0812-ids.txt');
const idsCrees = () => (fs.existsSync(FICHIER_IDS) ? fs.readFileSync(FICHIER_IDS, 'utf8').split(/\s+/).filter((x) => /^[0-9a-f-]{36}$/.test(x)) : []);
const listeIds = (l) => l.length ? l.map((x) => "'" + x + "'").join(',') : "''";

/* un bon de livraison du banc a numero unique, avec au moins 3 produits recus et en stock au rayon (> 6) */
const BL_ID = q("SELECT b.lg_BON_LIVRAISON_ID FROM t_bon_livraison b"
  + " JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE > 6"
  + " WHERE d.int_QTE_RECUE >= 3 AND b.str_STATUT <> 'delete'"
  + " AND (SELECT COUNT(*) FROM t_bon_livraison x WHERE x.str_REF_LIVRAISON = b.str_REF_LIVRAISON) = 1"
  + " GROUP BY b.lg_BON_LIVRAISON_ID HAVING COUNT(DISTINCT d.lg_FAMILLE_ID) >= 3 ORDER BY MAX(b.dt_CREATED) DESC LIMIT 1");
const PRODUITS = q(`SELECT DISTINCT d.lg_FAMILLE_ID FROM t_bon_livraison_detail d JOIN t_famille_stock s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID
  AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE > 6 WHERE d.lg_BON_LIVRAISON_ID = '${BL_ID}' AND d.int_QTE_RECUE >= 3 ORDER BY d.lg_FAMILLE_ID LIMIT 3`).split('\n').filter(Boolean);
const [P1, P2, P3] = PRODUITS;
/* la creation d'un retour attend le numero du BL */
const BL = q(`SELECT str_REF_LIVRAISON FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL_ID}'`);
const MOTIF_RETOUR = q("SELECT lg_MOTIF_RETOUR FROM t_motif_retour ORDER BY lg_MOTIF_RETOUR LIMIT 1");
const stock = (f) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1'`));
const stockTotal = (f) => q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '/', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1'`);
const lots = (f) => Number(q(`SELECT COALESCE(SUM(current_stock), 0) FROM t_lot WHERE lg_FAMILLE_ID = '${f}'`));
const mvts = (f) => Number(q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${f}'`));
const statut = (id) => q(`SELECT str_STATUT FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${id}'`);
const details = (id) => q(`SELECT lg_RETOUR_FRS_DETAIL FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID = '${id}' ORDER BY int_NUMBER_RETURN`).split('\n').filter(Boolean);
const traces = (id) => Number(q(`SELECT COUNT(*) FROM t_annulation_stock WHERE type_operation = 'RETOUR_FRS' AND operation_id = '${id}'`));

/* etat de depart des produits (stock du rayon, lots), remis a la fin quoi qu'il arrive */
const DEPART = {};
const LOTS_DEPART = q(`SELECT CONCAT(lg_LOT_ID, '|', COALESCE(current_stock, 'NULL')) FROM t_lot WHERE lg_FAMILLE_ID IN (${listeIds(PRODUITS)})`).split('\n').filter(Boolean);
PRODUITS.forEach((f) => { DEPART[f] = q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1'`); });

function retirer() {
  const cible = `(str_COMMENTAIRE = '${NOTE}' OR lg_RETOUR_FRS_ID IN (${listeIds(idsCrees())}))`;
  const ids = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_RETOUR_FRS_ID, "'")), "''") FROM t_retour_fournisseur WHERE ${cible}`);
  const refs = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", str_REF_RETOUR_FRS, "'")), "''") FROM t_retour_fournisseur WHERE ${cible}`);
  const det = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", lg_RETOUR_FRS_DETAIL, "'")), "''") FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${ids})`);
  const cles = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'ANNUL-", lg_RETOUR_FRS_DETAIL, "'")), "''") FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${ids})`);
  let sql = `DELETE FROM hmvtproduit WHERE pkey IN (${det}) OR pkey IN (${cles}) OR pkey = 'ZZE2E-INVENTAIRE';`
    + `DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${ids});`
    + `DELETE FROM t_annulation_stock WHERE operation_id IN (${ids});`
    + `DELETE FROM notification WHERE entity_ref IN (${ids});`
    + `DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${ids});`
    + `DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${ids});`;
  if (refs !== "''") {
    sql += q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("DELETE FROM t_event_log WHERE dt_CREATED >= CURDATE() AND str_DESCRIPTION LIKE '%", str_REF_RETOUR_FRS, "%';") SEPARATOR ''), '') FROM t_retour_fournisseur WHERE ${cible}`);
  }
  exec(sql);
  if (fs.existsSync(FICHIER_IDS)) { fs.unlinkSync(FICHIER_IDS); }
}
function remettreStocks() {
  let sql = '';
  PRODUITS.forEach((f) => { const [a, n] = DEPART[f].split('|'); sql += `UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${a}, int_NUMBER = ${n} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1';`; });
  LOTS_DEPART.forEach((l) => { const [id, c] = l.split('|'); sql += `UPDATE t_lot SET current_stock = ${c} WHERE lg_LOT_ID = '${id}';`; });
  if (sql) { exec(sql); }
}

(async () => {
  droit.remettre();
  retirer();
  const b = await ENV_E2E.lancer(chromium);
  const err = [], dialogues = [];
  const connecter = async () => {
    const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    return p;
  };
  const api = (p, url, methode, corps) => p.evaluate(async ([u, m, c]) => {
    const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c === undefined ? undefined : JSON.stringify(c) });
    const t = await r.text(); try { return Object.assign({ http: r.status }, JSON.parse(t)); } catch (e) { return { http: r.status, texte: t.slice(0, 200) }; }
  }, [url, methode, corps]);
  /* preparation (hors du chemin teste) : retour cree puis valide comme le fait l'ecran de saisie */
  const creerRetour = async (p, lignes, valider) => {
    const cree = await api(p, '../api/v1/retourfournisseur/new', 'POST', { lgBONLIVRAISONID: BL, strCOMMENTAIRE: NOTE,
      items: lignes.map(([f, n]) => ({ produitId: f, lgMOTIFRETOUR: MOTIF_RETOUR, intNUMBERRETURN: n })) });
    const id = cree.data && cree.data.lgRETOURFRSID;
    if (!id) { console.log('Création refusée : ' + JSON.stringify(cree).slice(0, 300)); } else { fs.appendFileSync(FICHIER_IDS, id + ' '); }
    if (id && valider) {
      await api(p, '../api/v1/produit/validerretourfour', 'POST', { ref: id });
    }
    return id;
  };
  /* liste des retours (filtre d'etat choisi par l'utilisateur), ligne du retour */
  const ouvrirListe = async (p, id, etat) => {
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('retourfrsmanager', {}));
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; return g && g.getStore() && !g.getStore().isLoading(); }, null, { timeout: 30000 });
    if (etat !== undefined) {
      await p.evaluate((e) => { const c = Ext.getCmp('retourFrsEtat'); c.setValue(e); c.fireEvent('select', c, [c.getStore().findRecord('ID', e)]); }, etat);
      await p.waitForTimeout(300);
      await p.waitForFunction(() => !Ext.ComponentQuery.query('retourfrsmanager')[0].getStore().isLoading(), null, { timeout: 30000 });
    }
    await p.waitForTimeout(800);
    return p.evaluate((rid) => {
      const g = Ext.ComponentQuery.query('retourfrsmanager')[0], st = g.getStore(), i = st.findExact('lg_RETOUR_FRS_ID', rid);
      if (i < 0) { return { present: false }; }
      const n = g.getView().getNode(st.getAt(i)), vis = (sel) => { const el = n.querySelector(sel); return !!el && !el.classList.contains('x-hide-display') && el.offsetWidth > 0; };
      const annuler = n.querySelector('img.retour-annuler'), supprimer = n.querySelector('.act-supprimer, .unpaid');
      if (annuler) { annuler.id = 'e2e-annuler-' + rid; }
      if (supprimer) { supprimer.id = 'e2e-supprimer-' + rid; }
      const cellule = n.querySelector('[data-qtip]');
      return { present: true, texte: n.textContent.replace(/\s+/g, ' '), annuler: vis('img.retour-annuler'), supprimer: vis('.act-supprimer, .unpaid'),
        infobulle: [...n.querySelectorAll('[data-qtip]')].map((c) => c.getAttribute('data-qtip')).join(' | ') || (cellule ? cellule.getAttribute('data-qtip') : '') };
    }, id);
  };
  const avis = async (p) => {
    await p.waitForSelector('.prestige-toast', { timeout: 20000 }).catch(() => {});
    const t = await p.evaluate(() => { const el = document.querySelector('.prestige-toast'); return el ? { niveau: el.getAttribute('data-niveau'), texte: el.textContent } : null; });
    await p.evaluate(() => document.querySelectorAll('.prestige-toast').forEach((e) => e.remove()));
    return t || {};
  };
  /* clic reel sur l'icone « Annuler », puis le motif, puis la confirmation dans le meme element du menu */
  const annulerParLEcran = async (p, id, libelle) => {
    await p.click('#e2e-annuler-' + id);
    await p.waitForSelector('.prestige-motif-vente .x-menu-item-text', { timeout: 10000 });
    const item = p.locator('.prestige-motif-vente .x-menu-item', { hasText: libelle });
    await item.click();
    await p.waitForTimeout(150);
    const arme = await item.textContent();
    const boite = await p.evaluate(() => Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible()));
    await p.waitForTimeout(450);
    await p.locator('.prestige-motif-vente .x-menu-item', { hasText: 'Annuler le retour (' }).click();
    return { arme, boite, avis: await avis(p) };
  };
  let p;
  try {
    ok('Précondition : un BL du banc avec 3 produits en stock, un motif de retour', !!BL && PRODUITS.length === 3 && !!MOTIF_RETOUR, BL + ' ' + PRODUITS.join(','));
    droit.remettre();
    p = await connecter();

    /* ----- 1. retour de 2 lignes valide, annule par l'ecran ----- */
    const s0 = { [P1]: stock(P1), [P2]: stock(P2) }, l0 = { [P1]: lots(P1), [P2]: lots(P2) }, t0 = { [P1]: stockTotal(P1), [P2]: stockTotal(P2) };
    const r1 = await creerRetour(p, [[P1, 2], [P2, 3]], true);
    const d1 = details(r1);
    ok('Préparation : retour de 2 lignes (2 et 3 boîtes) validé, 5 boîtes sorties', !!r1 && statut(r1) === 'enable' && d1.length === 2
      && stock(P1) === s0[P1] - 2 && stock(P2) === s0[P2] - 3, r1 + ' ' + statut(r1) + ' ' + stock(P1) + '/' + stock(P2));
    const s1 = { [P1]: stock(P1), [P2]: stock(P2) }, m1 = { [P1]: mvts(P1), [P2]: mvts(P2) };
    const lg1 = await ouvrirListe(p, r1, '');
    ok('Liste : retour validé → icône « Annuler », pas « Supprimer »', lg1.present && lg1.annuler && !lg1.supprimer, JSON.stringify(lg1));
    /* « Autre » sans texte : refuse sur place, aucune requete */
    await p.click('#e2e-annuler-' + r1);
    await p.waitForSelector('.prestige-motif-vente .x-menu-item-text', { timeout: 10000 });
    const motifsMenu = await p.$$eval('.prestige-motif-vente .x-menu-item-text', (l) => l.map((e) => e.textContent));
    ok('Menu des motifs ancré sur l\'icône : les 5 motifs paramétrés', ['Erreur de saisie', 'Mauvais produit', 'Mauvaise quantité', 'Opération en double', 'Autre'].every((m) => motifsMenu.includes(m)), motifsMenu.join(', '));
    await p.locator('.prestige-motif-vente .x-menu-item', { hasText: /^Autre$/ }).click();
    await p.waitForTimeout(300);
    const autre = await p.locator('.prestige-motif-vente .x-menu-item', { hasText: 'Précisez' }).count();
    ok('« Autre » sans texte : « Précisez le motif », rien d\'envoyé', autre === 1 && statut(r1) === 'enable' && traces(r1) === 0, autre);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    await ouvrirListe(p, r1);
    const a1 = await annulerParLEcran(p, r1, 'Erreur de saisie');
    ok('Premier clic sur le motif : « Annuler le retour (Erreur de saisie) ? », aucune fenêtre', /Annuler le retour \(Erreur de saisie\) \?/.test(a1.arme) && !a1.boite, JSON.stringify(a1));
    ok('Second clic : avis « Retour annulé : 5 boîte(s) rendue(s) au stock »', a1.avis.niveau === 'ok' && /5 boîte/.test(a1.avis.texte), JSON.stringify(a1.avis));

    /* ----- 2. bilan avant / apres ----- */
    ok('Bilan : statut « cancel » (en-tête et lignes)', statut(r1) === 'cancel'
      && q(`SELECT COUNT(*) FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID = '${r1}' AND str_STATUT <> 'cancel'`) === '0');
    ok('Bilan : stock du rayon revenu exactement (disponible et total)', stock(P1) === s0[P1] && stock(P2) === s0[P2] && stockTotal(P1) === t0[P1] && stockTotal(P2) === t0[P2],
      P1 + ' ' + s0[P1] + '→' + s1[P1] + '→' + stock(P1) + ' ; ' + P2 + ' ' + s0[P2] + '→' + s1[P2] + '→' + stock(P2));
    ok('Bilan : lots revenus exactement', lots(P1) === l0[P1] && lots(P2) === l0[P2], l0[P1] + '→' + lots(P1) + ' ; ' + l0[P2] + '→' + lots(P2));
    ok('Bilan : un seul mouvement de plus par produit', mvts(P1) === m1[P1] + 1 && mvts(P2) === m1[P2] + 1, (mvts(P1) - m1[P1]) + ' / ' + (mvts(P2) - m1[P2]));
    const mv = q(`SELECT CONCAT_WS(':', typeMvt, qteMvt, qteDebut, qteFinale) FROM hmvtproduit WHERE pkey IN (${listeIds(d1.concat(d1.map((x) => 'ANNUL-' + x)))}) ORDER BY lg_FAMILLE_ID = '${P2}', createdAt`).split('\n');
    ok('Bilan : mouvements 09 +q puis −q par ligne (somme nulle), stock avant/après justes', mv.length === 4
      && mv[0] === `09:2:${s0[P1]}:${s0[P1] - 2}` && mv[1] === `09:-2:${s0[P1] - 2}:${s0[P1]}` && mv[2] === `09:3:${s0[P2]}:${s0[P2] - 3}` && mv[3] === `09:-3:${s0[P2] - 3}:${s0[P2]}`, mv.join(' '));
    const tr = q(`SELECT CONCAT_WS('|', a.lignes, a.quantite, a.motif_id, a.motif_libelle, u.str_LOGIN) FROM t_annulation_stock a JOIN t_user u ON u.lg_USER_ID = a.operateur_id WHERE a.type_operation = 'RETOUR_FRS' AND a.operation_id = '${r1}'`);
    ok('Bilan : une trace d\'annulation (2 lignes, 5 boîtes, motif, opérateur)', tr === `2|5|MAS_SAISIE|Erreur de saisie|${ENV_E2E.LOGIN}`, tr);
    ok('Bilan : historique du retour « ANNULATION » avec le motif', q(`SELECT CONCAT(COUNT(*), '|', MAX(motif)) FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID = '${r1}' AND action = 'ANNULATION'`) === '1|Erreur de saisie');
    const ref1 = q(`SELECT str_REF_RETOUR_FRS FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${r1}'`);
    ok('Bilan : journal des fiches, une ligne par produit', q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= CURDATE() AND str_DESCRIPTION LIKE 'Annulation du retour fournisseur ${ref1} %'`) === '2');

    /* ----- 3. rapprochement : liste, filtre, suivi des mouvements = base ----- */
    const lg2 = await ouvrirListe(p, r1, '');
    ok('Rapprochement : la liste montre « Annulé », plus d\'icône Annuler ni Supprimer', lg2.present && /Annulé/.test(lg2.texte) && !lg2.annuler && !lg2.supprimer, JSON.stringify(lg2));
    ok('Rapprochement : infobulle « Annulé le … par … : Erreur de saisie · stock rendu »', /Annulé le .+ par .+ : Erreur de saisie · stock rendu/.test(lg2.infobulle), lg2.infobulle);
    const fAnnules = await ouvrirListe(p, r1, 'ANNULE'), fValides = await ouvrirListe(p, r1, 'VALIDE');
    ok('Rapprochement : filtre « Annulés » le montre, « Validés » non', fAnnules.present && !fValides.present);
    for (const f of [P1, P2]) {
      const jour = q('SELECT CURDATE()');
      const suivi = await api(p, `../api/v1/produit/monitoringproduct?dtStart=${jour}&dtEnd=${jour}&produitId=${f}&start=0&limit=50`, 'GET');
      const ligne = (suivi.data || []).find((x) => String(x.dateOperation || '').startsWith(jour)) || {};
      const base09 = Number(q(`SELECT COALESCE(SUM(qteMvt), 0) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${f}' AND typeMvt = '09' AND mvtdate = CURDATE() AND lg_EMPLACEMENT_ID = '1'`));
      ok('Rapprochement suivi des mouvements = base (' + f + ') : retours du jour et stock final', Number(ligne.qtyRetour) === base09 && Number(ligne.stockFinal) === stock(f),
        JSON.stringify({ qtyRetour: ligne.qtyRetour, base09, stockFinal: ligne.stockFinal, stock: stock(f) }));
    }

    /* ----- 4. refus ----- */
    const deux = await api(p, '../api/v1/annulation-stock/retour/' + r1, 'POST', { motifId: 'MAS_SAISIE' });
    ok('Deuxième annulation refusée (déjà annulé), stock inchangé', deux.success === false && /déjà été annulé/.test(deux.msg) && stock(P1) === s0[P1] && traces(r1) === 1, JSON.stringify(deux));

    const s3a = stock(P3);
    const r2 = await creerRetour(p, [[P3, 1]], true);
    exec(`UPDATE t_retour_fournisseur SET str_REF_AVOIR = 'ZZE2E-AVOIR' WHERE lg_RETOUR_FRS_ID = '${r2}'`);
    const s3b = stock(P3), m3b = mvts(P3);
    await ouvrirListe(p, r2, '');
    const a2 = await annulerParLEcran(p, r2, 'Mauvais produit');
    ok('Avoir reçu : refus explicite (« avoir »), rien ne change', a2.avis.niveau === 'erreur' && /avoir du fournisseur est reçu/.test(a2.avis.texte) && /Rien n'a été modifié/.test(a2.avis.texte)
      && statut(r2) === 'enable' && stock(P3) === s3b && mvts(P3) === m3b && traces(r2) === 0 && s3b === s3a - 1, JSON.stringify(a2.avis));

    exec(`UPDATE t_retour_fournisseur SET str_REF_AVOIR = NULL WHERE lg_RETOUR_FRS_ID = '${r2}';`
      + `INSERT INTO hmvtproduit (uuid, checked, createdAt, mvtdate, pkey, prixAchat, prixUn, qteDebut, qteFinale, qteMvt, valeurTva, lg_EMPLACEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, typeMvt, ug)`
      + ` SELECT 'ZZE2E-INVENTAIRE', 1, NOW() + INTERVAL 1 SECOND, CURDATE(), 'ZZE2E-INVENTAIRE', 0, 0, ${s3b}, ${s3b}, 0, 0, '1', '${P3}', lg_USER_ID, '04', 0 FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
    await p.waitForTimeout(1200);
    await ouvrirListe(p, r2, '');
    const a3 = await annulerParLEcran(p, r2, 'Mauvais produit');
    const nomP3 = q(`SELECT str_DESCRIPTION FROM t_famille WHERE lg_FAMILLE_ID = '${P3}'`);
    ok('Inventaire clôturé après le retour : refus qui nomme le produit, rien ne change', a3.avis.niveau === 'erreur' && /inventorié le/.test(a3.avis.texte)
      && a3.avis.texte.includes(nomP3.slice(0, 12)) && statut(r2) === 'enable' && stock(P3) === s3b && traces(r2) === 0, JSON.stringify(a3.avis));
    exec("DELETE FROM hmvtproduit WHERE pkey = 'ZZE2E-INVENTAIRE'");

    /* ----- 5. retour en attente de validation : suppression par l'icone (REST), sans mouvement. La liste ne montre
       pas les retours en saisie (filtre d'etat existant) : on part d'un retour en attente. ----- */
    const r3 = await creerRetour(p, [[P3, 2]], false);
    exec(`UPDATE t_retour_fournisseur SET str_STATUT = 'is_Waiting' WHERE lg_RETOUR_FRS_ID = '${r3}'`);
    const s3c = stock(P3), m3c = mvts(P3);
    const lg3 = await ouvrirListe(p, r3, '');
    ok('Retour en attente : icône « Supprimer », pas « Annuler »', lg3.present && lg3.supprimer && !lg3.annuler, JSON.stringify(lg3));
    await p.click('#e2e-supprimer-' + r3);
    await p.waitForTimeout(200);
    const confirmer = await p.evaluate(() => [...document.body.children].some((e) => /Supprimer \?/.test(e.textContent || '') && e.style.position === 'fixed'));
    const boite5 = await p.evaluate(() => Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible()));
    await p.waitForTimeout(450);
    await p.evaluate(() => { const e = [...document.body.children].find((x) => /Supprimer \?/.test(x.textContent || '') && x.style.position === 'fixed'); if (e) { e.click(); } });
    const av5 = await avis(p);
    ok('Suppression : confirmation dans l\'icône (« Supprimer ? »), aucune fenêtre', confirmer && !boite5);
    ok('Suppression : retour « delete », aucun mouvement, stock inchangé, historique SUPPRESSION', av5.niveau === 'ok' && statut(r3) === 'delete' && stock(P3) === s3c && mvts(P3) === m3c
      && q(`SELECT COUNT(*) FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID = '${r3}' AND action = 'SUPPRESSION'`) === '1', JSON.stringify(av5));
    const supValide = await api(p, '../api/v1/annulation-stock/retour/' + r2, 'DELETE');
    ok('Suppression d\'un retour validé refusée par le serveur (il faut l\'annuler)', supValide.success === false && /Annulez-le/.test(supValide.msg) && statut(r2) === 'enable', JSON.stringify(supValide));

    /* ----- 5b. retour Codex du 08/12 (point 9) : un retour des manquants annule ne compte plus comme « existant » ----- */
    const r4 = await creerRetour(p, [[P3, 1]], false);
    exec(`UPDATE t_retour_fournisseur SET str_STATUT = 'cancel', bool_SANS_SORTIE_STOCK = 1 WHERE lg_RETOUR_FRS_ID = '${r4}'`);
    const manq = await api(p, '../api/v1/reception/' + encodeURIComponent(BL_ID) + '/retour-manquants', 'POST');
    if (manq.retourId && manq.retourId !== r4) { fs.appendFileSync(FICHIER_IDS, manq.retourId + ' '); }
    ok('Retour des manquants annulé : il ne bloque plus un nouveau retour des manquants (pas « existe déjà »)',
      manq.deja !== true && manq.retourId !== r4, JSON.stringify(manq).slice(0, 250));

    /* ----- 6. droits et ancienne JSP ----- */
    const jsp = await p.evaluate(async (id) => (await fetch('../webservices/commandemanagement/retourfournisseur/ws_transaction.jsp?mode=delete', { method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'lg_RETOUR_FRS_ID=' + encodeURIComponent(id) })).text(), r2);
    ok('Ancienne JSP : la suppression d\'un retour validé est refusée, rien ne change', statut(r2) === 'enable' && stock(P3) === s3b, jsp.replace(/\s+/g, ' ').slice(0, 200));
    await p.context().close();
    droit.retirer();
    p = await connecter();
    const lg6 = await ouvrirListe(p, r2, '');
    const sansDroit = await api(p, '../api/v1/annulation-stock/retour/' + r2, 'POST', { motifId: 'MAS_SAISIE' });
    ok('Sans le droit : pas d\'icône « Annuler », le serveur refuse', lg6.present && !lg6.annuler && sansDroit.success !== true && statut(r2) === 'enable' && stock(P3) === s3b, JSON.stringify(sansDroit).slice(0, 200));
    droit.remettre();
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', dialogues.length === 0 && err.length === 0, dialogues.concat(err).join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    droit.remettre();
    try { retirer(); remettreStocks(); } catch (e) { console.log('Nettoyage : ' + e.message); }
    const restes = q(`SELECT COUNT(*) FROM t_retour_fournisseur r JOIN t_user u ON u.lg_USER_ID = r.lg_USER_ID WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}'
      AND r.lg_BON_LIVRAISON_ID = '${BL_ID}' AND r.dt_CREATED >= CURDATE()`);
    const stocks = PRODUITS.every((f) => q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1'`) === DEPART[f]);
    ok('Nettoyage : rien ne reste, stocks remis', restes === '0' && stocks, restes);
    await b.close();
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' PASS');
    process.exit(ko ? 1 : 0);
  }
})();
