/* VENTE PAR KIT (05/12/2026), lot 5 : ÉTAT DES VENTES PAR KIT (menu « Kits », onglet « État des ventes ») et exclusion
 * des kits dans « Achetés ensemble ».
 *
 * Jeu d'essai varie, fait a l'ecran de vente (code tape + Entree) : trois produits, kit K1 = P0 x 2 + P1 x 3, kit
 * K2 = P1 x 1 + P2 x 2 (prix differents d'une ligne a l'autre) ;
 *   V1 comptant : K1 x 2 + K2 x 1 + P2 hors kit (une ligne porte deux kits, une autre un kit et une boite hors kit) ;
 *   V2 comptant : K2 x 3 (vente faite d'un seul kit) ;
 *   V3 carnet   : K1 x 1 ;
 *   V4 comptant : K2 x 1, annulee (« Ventes terminées ») ;
 *   V5 comptant : K1 x 1, modifiee : « + » dans la copie (K1 x 2), copie close -> kit d'origine REMPLACE ;
 *   V6 comptant : P0 + P1 hors kit (paire vraie « achetés ensemble ») ;
 *   V7          : K1 x 1 laissee en cours.
 *  - RAPPROCHEMENT ligne par ligne : grille de l'etat = base (kit_vente, kit, references des ventes, ventes liees,
 *    kit d'origine) pour chaque filtre (par defaut, En cours, Annulés, Tous) ; detail d'un kit (clic) = base
 *    (kit_vente_ligne) = calcul (quantite x prix de la fiche) ; montant des parts = montant du kit ; quantite de la
 *    ligne = base ; ticket (apercu) de V2 = parts du kit, ticket de V1 : chaque ligne >= parts de ses kits ;
 *  - totaux de l'ecran (kits vendus, ventes, montant, annules, remplaces) = somme de la base = calcul du test ;
 *  - « Achetés ensemble » (ecran, periode du jour, au moins 1 ticket), avant / apres : P0-P1 +1 (V6 seulement : sur
 *    V1, V3 et la copie de V5 le kit K1 les impose), P1-P2 +0 (K2 sur V1 et V2), P0-P2 +1 (V1 : kits differents) ;
 *  - ERGONOMIE a 1280 x 600, 1366 x 768 et 1920 x 1080 (118 kits : traces posees en base sur le kit du test) :
 *    « Rechercher », filtre, pages suivante / precedente visibles et non recouverts ; molette jusqu'a la derniere
 *    ligne ; page 2 puis page 1 ; grille du detail d'au moins 2 lignes.
 * Base de travail seulement ; jeu d'essai retire (kits ZZK..., ventes, client carnet, stocks et parametres).
 *   BASE=http://localhost:17090/prestige node src/test/e2e/kit/test-etat-ventes-kit-0512.js
 */
const K = require('./commun-kit');
const { L, A, q, exec, ok, vues } = K;
const V = require('./vente-kit');

const ECRAN = 'kitsmanager';
const fcfa = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

async function onglet(p, titre) {
  await p.locator('.x-tab').filter({ hasText: titre }).filter({ visible: true }).first().click();
  await p.waitForTimeout(700);
}
async function ouvrirKits(p) {
  await L.ouvrirEcran(p, ECRAN);
  /* V7 laissee en cours : fenetre « Quitter la vente en cours ? » (voulue), la vente est mise en attente */
  const sortie = p.locator('#psv-choix-attente');
  if (await sortie.waitFor({ state: 'visible', timeout: 3000 }).then(() => true).catch(() => false)) {
    await sortie.click();
  }
  await L.visible(p, ECRAN);
  await p.waitForTimeout(800);
}
/* « Rechercher » de l'etat ; attend la reponse et la rend */
async function chercherEtat(p) {
  const rep = p.waitForResponse((r) => /\/api\/v1\/kits\/ventes\?/.test(r.url()), { timeout: 60000 });
  await vues.cliquer(p, ECRAN + ' #kitVentesChercher');
  const o = await (await rep).json().catch(() => ({}));
  await p.waitForTimeout(700);
  return o;
}
async function filtre(p, texte) {
  await vues.cliquer(p, ECRAN + ' #kitVentesStatut');
  await p.locator('.x-boundlist-item:visible').filter({ hasText: new RegExp('^' + texte + '$') }).first().click();
  await p.waitForTimeout(300);
}
const grilleEtat = (p) => p.evaluate(() => Ext.ComponentQuery.query('kitsmanager')[0].ventesKit.getRange().map((r) => r.getData()));
const totauxEcran = (p) => p.evaluate(() => Ext.ComponentQuery.query('kitsmanager #kitVentesTotaux')[0].el.dom.textContent);
/* clic sur la ligne d'un kit de l'etat ; attend le detail */
async function cliquerKit(p, id) {
  const rep = p.waitForResponse((r) => r.url().indexOf('/api/v1/kits/ventes/' + id) >= 0, { timeout: 30000 });
  const dom = await p.evaluate((x) => { const g = Ext.ComponentQuery.query('kitsmanager #kitVentes')[0]; const s = g.getStore();
    const n = g.getView().getNode(s.getAt(s.findExact('id', x))); n.id = n.id || ('e2e-kv-' + Math.random().toString(36).slice(2)); return n.id; }, id);
  await p.locator('#' + dom + ' td').nth(5).click();
  const o = await (await rep).json().catch(() => ({}));
  await p.waitForTimeout(600);
  return { o, parts: await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager')[0].partsKit.getRange().map((r) => r.getData())),
    texte: await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager #kitVenteDetail')[0].el.dom.textContent) };
}
/* « Achetés ensemble » a l'ecran, periode du jour, au moins 1 ticket : tickets communs par paire (ids tries) */
async function paires(p) {
  await onglet(p, 'Achetés ensemble');
  await p.evaluate(() => { const f = Ext.ComponentQuery.query('kitsmanager')[0], d = new Date();
    f.down('#kitPairesDu').setValue(d); f.down('#kitPairesAu').setValue(d); f.down('#kitPairesAu').fireEvent('select', f.down('#kitPairesAu'), d); });
  await vues.cliquer(p, ECRAN + ' #kitPairesMinimum');
  await p.keyboard.press('Control+A');
  await p.keyboard.type('1');
  const rep = p.waitForResponse((r) => /analyse-article\/paires/.test(r.url()), { timeout: 120000 });
  await vues.cliquer(p, ECRAN + ' #kitPairesChercher');
  await rep;
  await p.waitForTimeout(800);
  const l = await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager')[0].paires.getRange().map((r) => r.getData()));
  const m = {};
  for (const x of l) { m[[x.produit1Id, x.produit2Id].sort().join('|')] = x.tickets; }
  return { m, n: l.length, plancher: l.length ? Math.min(...l.map((x) => x.tickets)) : 0 };
}
/* Base (09/12) : tickets communs d'UNE paire, du jour, emplacement 1, avec les regles de l'ecran (ventes closes, non
 * annulees, hors depot et hors exclues ; deux produits d'un meme kit ne comptent pas). L'ecran rend au plus 100 paires :
 * sur une base d'essai chargee par les campagnes du jour, les paires du test peuvent tomber hors de la liste. */
function paireBase(a, b) {
  return Number(q(`SELECT COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID) FROM t_preenregistrement p
    JOIN t_user up ON up.lg_USER_ID = p.lg_USER_ID
    JOIN t_preenregistrement_detail a ON a.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID AND a.lg_FAMILLE_ID = '${a.id}'
    JOIN t_preenregistrement_detail b ON b.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID AND b.lg_FAMILLE_ID = '${b.id}'
    WHERE p.dt_UPDATED >= CURDATE() AND p.dt_UPDATED < CURDATE() + INTERVAL 1 DAY
      AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID <> '5'
      AND up.lg_EMPLACEMENT_ID = '1' AND p.imported = 0
      AND p.lg_PREENREGISTREMENT_ID NOT IN (SELECT v.preenregistrement_id FROM vente_exclu v)
      AND NOT EXISTS (SELECT 1 FROM kit_vente_ligne ka JOIN kit_vente_ligne kb ON kb.kit_vente_id = ka.kit_vente_id
        AND kb.lg_PREENREGISTREMENT_DETAIL_ID = b.lg_PREENREGISTREMENT_DETAIL_ID
        WHERE ka.lg_PREENREGISTREMENT_DETAIL_ID = a.lg_PREENREGISTREMENT_DETAIL_ID)`)) || 0;
}
/* Ecran = base pour une paire : presente, elle porte le compte de la base ; absente, la base est a 0, ou la liste est
 * pleine (100) et la paire n'a pas plus de tickets que la derniere ligne affichee (tri par tickets decroissants). */
function paireEcranConforme(pa, a, b, base) {
  const cle = [a.id, b.id].sort().join('|');
  if (cle in pa.m) return pa.m[cle] === base;
  return base === 0 || (pa.n >= 100 && base <= pa.plancher);
}

/* base : une ligne de l'etat telle que l'ecran doit la montrer */
const nomUser = (col) => `IFNULL((SELECT TRIM(CONCAT(IFNULL(u.str_FIRST_NAME, ''), ' ', IFNULL(u.str_LAST_NAME, ''))) FROM t_user u WHERE u.lg_USER_ID = kv.${col}), '')`;
function etatBase(suf, condition) {
  const r = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', kv.id, p.str_REF, p.lg_TYPE_VENTE_ID, k.code, k.version, kv.nombre, kv.montant, kv.statut,
      ${nomUser('vendu_par')}, ${nomUser('annule_par')}, IFNULL(pa.str_REF, ''), IFNULL(po.str_REF, ''),
      (SELECT COUNT(*) FROM kit_vente_ligne l WHERE l.kit_vente_id = kv.id), (SELECT COALESCE(SUM(l.quantite), 0) FROM kit_vente_ligne l WHERE l.kit_vente_id = kv.id))
      ORDER BY kv.id SEPARATOR ' ;; '), '')
    FROM kit_vente kv JOIN kit k ON k.id = kv.kit_id JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = kv.lg_PREENREGISTREMENT_ID
    LEFT JOIN t_preenregistrement pa ON pa.lg_PREENREGISTREMENT_ID = kv.vente_annulation_id
    LEFT JOIN kit_vente ko ON ko.id = kv.kit_vente_origine_id LEFT JOIN t_preenregistrement po ON po.lg_PREENREGISTREMENT_ID = ko.lg_PREENREGISTREMENT_ID
    WHERE k.code LIKE '%${suf}' AND DATE(COALESCE(kv.vendu_le, kv.ajoute_le)) = CURDATE() AND ${condition}`);
  return r ? r.split(' ;; ') : [];
}
const TYPE = { 1: 'Comptant', 3: 'Carnet' };
const etatEcran = (rows) => rows.map((r) => [r.id, r.venteRef, Object.keys(TYPE).find((k) => TYPE[k] === r.typeVente) || r.typeVente, r.code, r.version, r.nombre,
  r.montant, r.statut, r.venduPar, r.annulePar, r.venteLieeRef, r.origineRef, r.produits, r.boites].join('|')).sort();
const partsBase = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', l.lg_FAMILLE_ID, l.quantite, l.prix_unitaire, l.quantite * l.prix_unitaire, IFNULL(d.int_QUANTITY, ''))
  ORDER BY l.lg_FAMILLE_ID SEPARATOR ' ; '), 'aucune') FROM kit_vente_ligne l LEFT JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = l.lg_PREENREGISTREMENT_DETAIL_ID
  WHERE l.kit_vente_id = '${id}'`);
const partsEcran = (parts) => parts.map((x) => [x.produitId, x.quantite, x.prixUnitaire, x.montant, x.quantiteLigne].join('/')).sort().join(' ; ');

(async () => {
  let sess = null;
  try {
    K.nettoyerKits();
    K.accorderDroits(['P_SM_KITS', 'P_KIT_GERER', 'P_BT_MODIFICATION_DE_VENTE', 'P_BT_ANNULER_VENTE']);
    K.parametreKit(1);
    A.parametre('FORCER_STOCK_VENTE', '0');
    /* point 12 du 16/12 : trois prix differents (le ticket est rapproche des parts par le prix ; sur plaque, deux
       produits a 2 500 faisaient prendre la mauvaise ligne) ; les produits ecartes sont remis comme les autres */
    const P = [];
    for (let r = 70; P.length < 3 && r < 100; r++) { const x = L.produitSimple(r); if (P.every((y) => y.pu !== x.pu)) { P.push(x); } }
    for (const x of P) {
      exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 60, int_NUMBER = 60 WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1'`);
    }
    const CIP = P.map(L.cip);
    A.ouvrirCaisse();
    const suf = Date.now().toString().slice(-5);
    const K1 = K.PREFIXE + 'E1-' + suf, K2 = K.PREFIXE + 'E2-' + suf;
    const prixK1 = 2 * P[0].pu + 3 * P[1].pu, prixK2 = P[1].pu + 2 * P[2].pu;

    sess = await L.connecterEtOuvrirVente();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1366, height: 768 });
    const c1 = await api('POST', '../api/v1/kits', { code: K1, libelle: 'Kit etat un ' + suf, composants: [{ produitId: P[0].id, quantite: 2 }, { produitId: P[1].id, quantite: 3 }] });
    const c2 = await api('POST', '../api/v1/kits', { code: K2, libelle: 'Kit etat deux ' + suf, composants: [{ produitId: P[1].id, quantite: 1 }, { produitId: P[2].id, quantite: 2 }] });
    ok('Préparation : deux kits créés (prix différents, quantités 1, 2 et 3)', c1.success && c2.success, JSON.stringify([c1, c2]).slice(0, 200));

    /* « Achetés ensemble » avant les ventes */
    await ouvrirKits(p);
    const pa0 = await paires(p);
    const COUPLES = [[P[0], P[1]], [P[1], P[2]], [P[0], P[2]]];
    const base0 = COUPLES.map(([a, b]) => paireBase(a, b));

    /* ---------------- ventes a l'ecran ---------------- */
    const v1 = await V.vendre(p, [{ code: K1, kit: true }, { code: K1, kit: true }, { code: K2, kit: true }, { code: CIP[2] }]);
    const v2 = await V.vendre(p, [{ code: K2, kit: true }, { code: K2, kit: true }, { code: K2, kit: true }]);
    /* V3 carnet */
    const CARNET = A.tiersPayant('KEC', '2');
    await A.clientAssure(api, 'KECA', [{ tp: CARNET, taux: 100 }]);
    exec("UPDATE t_client SET lg_TYPE_CLIENT_ID = '2' WHERE lg_CLIENT_ID = '" + L.MARQUE + "-CL-KECA'");
    await L.nouvelleVente(p);
    await L.choisirType(p, 'Carnet', '3');
    await V.choisirClientListe(p, 'KECA');
    await L.saisirBon(p, 1, L.MARQUE + '-BON-E' + suf);
    await V.taperCode(p, K1);
    const v3 = await L.venteCourante(p);
    L.noterVente(v3);
    const cl3 = await V.terminerCarnet(p);
    const v4 = await V.vendre(p, [{ code: K2, kit: true }]);
    const h4 = await L.annulerVente(p, v4.ref);
    const annul4 = q(`SELECT IFNULL(MAX(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '${v4.id}'`);
    L.noterVente(annul4);
    const v5 = await V.vendre(p, [{ code: K1, kit: true }]);
    const copie5 = await V.modifier(p, v5.id, v5.ref);
    const kc5 = q(`SELECT id FROM kit_vente WHERE lg_PREENREGISTREMENT_ID = '${copie5}'`);
    const plus5 = await V.pastille(p, kc5, 'plus');
    const cl5 = await V.terminerComptant(p);
    const v6 = await V.vendre(p, [{ code: CIP[0] }, { code: CIP[1] }]);
    await L.nouvelleVente(p);
    await V.taperCode(p, K1);
    const v7 = await L.venteCourante(p);
    L.noterVente(v7);
    ok('Ventes faites à l\'écran : V1, V2 et V6 closes, V3 carnet close, V4 annulée, V5 modifiée (copie à 2 kits close), V7 en cours',
      v1.cloture.success && v2.cloture.success && cl3.success === true && h4 === 200 && !!annul4 && plus5.success && cl5.success === true && v6.cloture.success && !!v7,
      JSON.stringify([v1.cloture.success, v2.cloture.success, cl3.success, h4, annul4, plus5.success, cl5.success, v6.cloture.success, v7]));

    /* ---------------- etat des ventes : filtre par defaut ---------------- */
    await ouvrirKits(p);
    await onglet(p, 'État des ventes');
    await vues.cliquer(p, ECRAN + ' #kitVentesRecherche');
    await p.keyboard.type(suf);
    const r0 = await chercherEtat(p);
    let rows = await grilleEtat(p);
    const attendus = etatBase(suf, "kv.statut <> 'EN_COURS'").sort();
    ok('E1. Par défaut (vendus, annulés, remplacés) : grille = base ligne par ligne (vente, type, kit, version, nombre, montant, état, qui, vente liée, origine, parts)',
      r0.success && attendus.length === 7 && etatEcran(rows).join(' ;; ') === attendus.join(' ;; '), etatEcran(rows).join(' ;; ') + ' || ' + attendus.join(' ;; '));
    const nbK = (code, statut) => rows.filter((r) => r.code === code && r.statut === statut).map((r) => r.nombre + 'x' + r.montant).sort().join(',');
    ok('E2. Calcul : nombres et montants (= nombre × prix des composants à la fiche) ; V1 K1 ×2, K2 ×1 ; V2 K2 ×3 ; V3 carnet K1 ×1 ; V4 K2 annulé ; V5 K1 remplacé, copie K1 ×2',
      nbK(K1, 'VENDU') === [`1x${prixK1}`, `2x${2 * prixK1}`, `2x${2 * prixK1}`].sort().join(',') && nbK(K2, 'VENDU') === [`1x${prixK2}`, `3x${3 * prixK2}`].sort().join(',')
      && nbK(K2, 'ANNULE') === `1x${prixK2}` && nbK(K1, 'REMPLACE') === `1x${prixK1}`
      && rows.find((r) => r.venteId === v3).typeVente === 'Carnet' && rows.find((r) => r.venteId === copie5).origineRef === v5.ref
      && rows.find((r) => r.venteId === v4.id).venteLieeRef === L.vente(annul4).ref && rows.find((r) => r.venteId === v5.id).venteLieeRef === L.vente(copie5).ref,
      JSON.stringify(rows.map((r) => [r.code, r.statut, r.nombre, r.montant, r.typeVente, r.venteLieeRef, r.origineRef])));
    const vendus = rows.filter((r) => r.statut === 'VENDU');
    const tot = { kits: vendus.reduce((s, r) => s + r.nombre, 0), montant: vendus.reduce((s, r) => s + r.montant, 0), ventes: new Set(vendus.map((r) => r.venteId)).size };
    const totBase = q(`SELECT CONCAT_WS('|', SUM(kv.nombre), SUM(kv.montant), COUNT(DISTINCT kv.lg_PREENREGISTREMENT_ID)) FROM kit_vente kv JOIN kit k ON k.id = kv.kit_id
      WHERE k.code LIKE '%${suf}' AND kv.statut = 'VENDU'`);
    const tEcran = await totauxEcran(p);
    const attenduTot = `Kits vendus : ${tot.kits} sur ${tot.ventes} vente(s), montant ${fcfa(tot.montant)} F · annulés : 1 · remplacés : 1`;
    ok('E3. Totaux de l\'écran = somme de la base = calcul (9 kits vendus, 4 ventes, montant 5 × K1 + 4 × K2)',
      tEcran.replace(/\s+/g, ' ').trim() === attenduTot && totBase === `${tot.kits}|${tot.montant}|${tot.ventes}` && tot.kits === 9 && tot.ventes === 4
      && tot.montant === 5 * prixK1 + 4 * prixK2 && r0.totaux.montantVendus === tot.montant,
      tEcran + ' || ' + attenduTot + ' || base ' + totBase);

    /* detail d'un kit : V1 K1 (ligne P1 portant aussi K2) */
    const kv1 = rows.find((r) => r.venteId === v1.id && r.code === K1);
    const d1 = await cliquerKit(p, kv1.id);
    const pb1 = partsBase(kv1.id);
    const attenduParts = [`${P[0].id}/4/${P[0].pu}/${4 * P[0].pu}/4`, `${P[1].id}/6/${P[1].pu}/${6 * P[1].pu}/7`].sort().join(' ; ');
    ok('E4. Détail (clic) de V1 K1 : parts = base = calcul (P0 4, P1 6 ; ligne P1 = 7 avec la part de K2) ; montant des parts = montant du kit',
      partsEcran(d1.parts) === pb1 && pb1 === attenduParts && d1.o.data.montantParts === kv1.montant && new RegExp(fcfa(kv1.montant) + ' F').test(d1.texte)
      && d1.texte.indexOf(v1.ref) >= 0, partsEcran(d1.parts) + ' || ' + pb1 + ' || ' + attenduParts + ' || ' + d1.texte);
    const kv2 = rows.find((r) => r.venteId === v2.id);
    const d2 = await cliquerKit(p, kv2.id);
    ok('E5. Détail de V2 K2 ×3 : parts = base (P1 3, P2 6)', partsEcran(d2.parts) === partsBase(kv2.id) && partsBase(kv2.id) === [`${P[1].id}/3/${P[1].pu}/${3 * P[1].pu}/3`, `${P[2].id}/6/${P[2].pu}/${6 * P[2].pu}/6`].sort().join(' ; '),
      partsEcran(d2.parts) + ' || ' + partsBase(kv2.id));
    /* tickets */
    const art = async (v) => { const t = await p.evaluate(async (x) => (await fetch('../api/v1/vente/ticket/vno/' + x + '/apercu')).json(), v);
      return t && t.tickets && t.tickets[0] ? L.lireTicket(t.tickets[0]).articles : []; };
    const t2 = await art(v2.id);
    const cle = (a) => a.map((x) => x.quantite + 'x' + x.pu).sort().join(',');
    ok('E6. Ticket de V2 = parts du kit (quantités, prix) ; montant du ticket = montant du kit à l\'état',
      cle(t2) === cle(d2.parts.map((x) => ({ quantite: x.quantite, pu: x.prixUnitaire }))) && t2.reduce((s, a) => s + a.montant, 0) === kv2.montant, JSON.stringify(t2));
    const t1 = await art(v1.id);
    const partsV1 = {};
    q(`SELECT GROUP_CONCAT(CONCAT(l.prix_unitaire, ':', l.quantite)) FROM kit_vente_ligne l JOIN kit_vente kv ON kv.id = l.kit_vente_id WHERE kv.lg_PREENREGISTREMENT_ID = '${v1.id}'`)
      .split(',').forEach((x) => { const [pu, n] = x.split(':').map(Number); partsV1[pu] = (partsV1[pu] || 0) + n; });
    ok('E7. Ticket de V1 : chaque ligne porte au moins les parts de ses kits (P2 : 2 du kit + 1 hors kit = 3)',
      t1.length === 3 && t1.every((a) => a.quantite >= (partsV1[a.pu] || 0)) && t1.find((a) => a.pu === P[2].pu).quantite === 3, JSON.stringify(t1) + ' ' + JSON.stringify(partsV1));

    /* autres filtres */
    await filtre(p, 'En cours');
    await chercherEtat(p);
    rows = await grilleEtat(p);
    ok('E8. Filtre « En cours » : seulement V7 (K1 ×1), = base', etatEcran(rows).join(' ;; ') === etatBase(suf, "kv.statut = 'EN_COURS'").sort().join(' ;; ') && rows.length === 1 && rows[0].venteId === v7,
      etatEcran(rows).join(' ;; '));
    await filtre(p, 'Annulés');
    await chercherEtat(p);
    rows = await grilleEtat(p);
    ok('E9. Filtre « Annulés » : V4, vente liée = la vente d\'annulation, qui = l\'utilisateur', rows.length === 1 && rows[0].venteId === v4.id && rows[0].annulePar !== ''
      && etatEcran(rows).join() === etatBase(suf, "kv.statut = 'ANNULE'").join(), etatEcran(rows).join());
    await filtre(p, 'Tous');
    await chercherEtat(p);
    rows = await grilleEtat(p);
    ok('E10. Filtre « Tous » : 8 kits = base', rows.length === 8 && etatEcran(rows).join(' ;; ') === etatBase(suf, '1 = 1').sort().join(' ;; '), rows.length);

    /* ---------------- « Achetés ensemble » apres ---------------- */
    const pa1 = await paires(p);
    /* 09/12 : le controle « moins de 100 paires » echouait sur une base chargee par les campagnes du jour (100 -> 100)
     * alors que les ecarts etaient justes. Chaque paire du test est desormais comparee a la base, avant et apres. */
    const base1 = COUPLES.map(([a, b]) => paireBase(a, b));
    const ecarts = base1.map((x, i) => x - base0[i]);
    const conformes = COUPLES.map(([a, b], i) => paireEcranConforme(pa0, a, b, base0[i]) && paireEcranConforme(pa1, a, b, base1[i]));
    const vu = (pa, [a, b]) => { const c = [a.id, b.id].sort().join('|'); return c in pa.m ? pa.m[c] : '-'; };
    ok('E11. « Achetés ensemble » : P0-P1 +1 (V6 seule, le kit K1 ne compte pas), P1-P2 +0 (K2), P0-P2 +1 (V1, kits différents) ; écran = base pour chaque paire',
      ecarts[0] === 1 && ecarts[1] === 0 && ecarts[2] === 1 && conformes.every(Boolean),
      `base ${base0.join('/')} -> ${base1.join('/')}, écran ${COUPLES.map((c) => vu(pa0, c)).join('/')} -> ${COUPLES.map((c) => vu(pa1, c)).join('/')}`
      + ` (paires ${pa0.n} -> ${pa1.n}, plancher ${pa1.plancher}, conformes ${conformes.join('/')})`);

    /* ---------------- ergonomie : 118 kits ---------------- */
    exec(`INSERT INTO kit_vente (id, lg_PREENREGISTREMENT_ID, kit_id, nombre, montant, statut, ajoute_par, ajoute_le, vendu_par, vendu_le)
      SELECT CONCAT('ZZK-ERGO-', seq), '${v2.id}', ${c1.id}, 1, ${prixK1}, 'VENDU', NULL, NOW(), NULL, NOW() FROM seq_1_to_110`);
    await onglet(p, 'État des ventes');
    await chercherEtat(p);
    const total = await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager')[0].ventesKit.getTotalCount());
    ok('Ergonomie : 118 kits sur la période (3 pages de 50)', total === 118, total);
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      for (const [nom, s] of [['Rechercher', ECRAN + ' #kitVentesChercher'], ['Filtre', ECRAN + ' #kitVentesStatut'], ['Page suivante', ECRAN + ' #kitVentesPages #next'],
        ['Page précédente', ECRAN + ' #kitVentesPages #prev']]) {
        const c = await K.cliquable(p, s);
        ok(`[${w}x${h}] « ${nom} » visible, dans l'écran, non recouvert`, c.present && c.dedans && c.recoit, JSON.stringify(c));
      }
      const zone = await p.evaluate(() => { const v = Ext.ComponentQuery.query('kitsmanager #kitVentes')[0].getView(); const b = v.el.dom.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + Math.min(40, b.height / 2) }; });
      await p.mouse.move(zone.x, zone.y);
      for (let i = 0; i < 25; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(50); }
      const derniere = await p.evaluate(() => { const v = Ext.ComponentQuery.query('kitsmanager #kitVentes')[0].getView(); const n = v.getNodes();
        const d = n[n.length - 1].getBoundingClientRect(), b = v.el.dom.getBoundingClientRect(); return { n: n.length, visible: d.bottom <= b.bottom + 1 && d.top >= b.top - 1 }; });
      ok(`[${w}x${h}] molette : la 50e ligne de la page est atteinte`, derniere.n === 50 && derniere.visible, JSON.stringify(derniere));
      const rep = p.waitForResponse((r) => /\/api\/v1\/kits\/ventes\?/.test(r.url()), { timeout: 30000 });
      await vues.cliquer(p, ECRAN + ' #kitVentesPages #next');
      await rep;
      await p.waitForTimeout(600);
      const page2 = await p.evaluate(() => { const s = Ext.ComponentQuery.query('kitsmanager')[0].ventesKit; return s.currentPage + '/' + s.getCount(); });
      const rep2 = p.waitForResponse((r) => /\/api\/v1\/kits\/ventes\?/.test(r.url()), { timeout: 30000 });
      await vues.cliquer(p, ECRAN + ' #kitVentesPages #prev');
      await rep2;
      await p.waitForTimeout(600);
      const page1 = await p.evaluate(() => { const s = Ext.ComponentQuery.query('kitsmanager')[0].ventesKit; return s.currentPage + '/' + s.getCount(); });
      ok(`[${w}x${h}] page suivante (2 : 50 kits) puis précédente (1 : 50 kits)`, page2 === '2/50' && page1 === '1/50', page2 + ' ' + page1);
      const kvx = (await grilleEtat(p))[0];
      await cliquerKit(p, kvx.id);
      const hd = await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager #kitVenteParts')[0].getView().el.dom.getBoundingClientRect().height);
      ok(`[${w}x${h}] détail du kit : grille d'au moins 2 lignes de haut`, hd >= 44, hd);
    }
    await p.setViewportSize({ width: 1366, height: 768 });
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + (sess ? sess.erreurs.join(' | ') : ''));
  } finally {
    if (sess) {
      await sess.b.close().catch(() => {});
    }
    try { K.nettoyerKits(); } catch (e) { console.log('nettoyage des kits : ' + e.message); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
