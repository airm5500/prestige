/* RETOUR FOURNISSEUR, FENETRE « DEUX VOLETS » ET RETRAIT DE LOT (28/12). Par l'ecran, menu « Retour fournisseur ».
 *  1. « NOUVEAU RETOUR » ouvre une fenetre au-dessus de la liste (delai mesure) ; BL cherche par une partie du numero ;
 *     produits, quantites recues, rayon et reserve = base ; 1280 x 600 : tout le pied est visible.
 *  2. Rayon d'abord, reserve ensuite : 5 au rayon, 4 en reserve, 7 a retourner = 5 + 2 ; plafonds ; motif obligatoire ;
 *     autre motif sur une 2e ligne ; lot ; rien en base avant l'enregistrement ; Echap demande dans la fenetre.
 *  3. Mise en attente : ecran = base, ligne par ligne ; stock intact. Rouvert : memes lignes. PDF : part de la reserve.
 *  4. Validation : bilan du rayon, de la reserve, des mouvements (stock et reserve), du lot, un par ligne.
 *  5. Annulation : tout revient, la reserve en reserve.
 *  6. Refus du serveur, tout ou rien : trop de boites, reserve insuffisante, BL d'un autre, deux postes.
 * Jeu d'essai retire ; stocks et lots remis.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const privilegeEssai = require('../support/privilege-essai');
const { fichierEdition } = require('../support/editions');
const { connexion, ouvrirMenu } = require('../outils/vues');
const V = require('../support/fenetre-retour');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 420) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = q;
const rangs = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const NOTE = 'E2E-DEUX-VOLETS';
const DELAI_OUVERTURE = 4000;
const debut = q('SELECT NOW()');
const [BL, REF] = q("SELECT CONCAT_WS('|', b.lg_BON_LIVRAISON_ID, b.str_REF_LIVRAISON) FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID"
  + ' JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID'
  + " WHERE b.str_STATUT = 'is_Closed' AND (SELECT COUNT(*) FROM t_bon_livraison x WHERE x.str_REF_LIVRAISON LIKE CONCAT('%', b.str_REF_LIVRAISON, '%')) = 1"
  + ' AND NOT EXISTS (SELECT 1 FROM t_retour_fournisseur r WHERE r.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID)'
  + ' GROUP BY b.lg_BON_LIVRAISON_ID HAVING COUNT(*) BETWEEN 4 AND 80 AND SUM(d.int_QTE_RECUE BETWEEN 9 AND 60) > 0 ORDER BY b.dt_CREATED DESC LIMIT 1').split('|');
const recus = rangs('SELECT d.lg_BON_LIVRAISON_DETAIL, d.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, d.int_QTE_RECUE, d.int_PAF,'
  + ` (SELECT COUNT(*) FROM t_lot l WHERE l.str_REF_LIVRAISON = '${REF}' AND l.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND COALESCE(l.int_NUM_LOT, '') <> '')`
  + ` FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_BON_LIVRAISON_ID = '${BL}' ORDER BY f.str_NAME`)
  .map((r) => ({ ligne: r[0], id: r[1], cip: r[2], nom: r[3], recue: Number(r[4]), paf: Number(r[5]), lots: Number(r[6]) }));
const A = recus.find((r) => r.recue >= 9 && r.recue <= 60), B = recus.find((r) => r !== A && r.id !== (A || {}).id && r.recue >= 1 && r.cip);
const ids = [A, B].filter(Boolean).map((r) => `'${r.id}'`).join(',') || "''";
const FS0 = rangs(`SELECT lg_FAMILLE_STOCK_ID, int_NUMBER_AVAILABLE, int_NUMBER FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids})`);
const TS0 = rangs(`SELECT lg_TYPE_STOCK_FAMILLE_ID, IFNULL(int_NUMBER, 'NULL') FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids})`);
const LOTS0 = rangs(`SELECT lg_LOT_ID, IFNULL(current_stock, 'NULL'), IFNULL(str_STATUT, 'NULL') FROM t_lot WHERE lg_FAMILLE_ID IN (${ids})`);
const LOT = ['E2E-DV-LOT', 'E2EDVLOT1'];
const poserLot = () => q(`DELETE FROM t_lot WHERE lg_LOT_ID = '${LOT[0]}'; INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, int_NUMBER_GRATUIT, str_STATUT, dt_CREATED, dt_UPDATED, dt_PEREMPTION, int_QTY_VENDUE, current_stock, str_REF_LIVRAISON, lg_GROSSISTE_ID)
  SELECT '${LOT[0]}', lg_USER_ID, '${A.id}', '${LOT[1]}', 9, 0, 'enable', NOW(), NOW(), CURDATE() + INTERVAL 1 YEAR, 0, 9, '${REF}', NULL FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MOTIFS = rangs("SELECT lg_MOTIF_RETOUR, str_LIBELLE FROM t_motif_retour WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE");
const RETRAIT = MOTIFS.find((m) => /retrait.*lot/i.test(m[1])) || [], AUTRE = MOTIFS.find((m) => m !== RETRAIT);
const rayon = (x) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable' LIMIT 1`));
const reserve = (x) => Number(q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '2'`));
const lot = () => Number(q(`SELECT IFNULL(current_stock, 0) FROM t_lot WHERE lg_LOT_ID = '${LOT[0]}'`));
function fixer(x, r, v) {
  q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${r}, int_NUMBER = ${r} WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable';
    UPDATE t_type_stock_famille SET int_NUMBER = ${r} WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1';
    INSERT IGNORE INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, str_STATUT, int_NUMBER, dt_CREATED)
      SELECT CONCAT('E2EDV-', '${x.id}'), '${x.id}', '2', '1', 'E2E', '${NOTE}', 'enable', 0, NOW() FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '2');
    UPDATE t_type_stock_famille SET int_NUMBER = ${v} WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '2';`);
}
const mesRetours = () => q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(lg_RETOUR_FRS_ID)), "''") FROM t_retour_fournisseur WHERE lg_BON_LIVRAISON_ID = '${BL}' AND dt_CREATED >= '${debut}'`);
const mesLignes = () => q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(lg_RETOUR_FRS_DETAIL)), "''") FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${mesRetours()})`);
const enBase = () => rangs('SELECT f.str_NAME, d.int_NUMBER_RETURN, d.int_QTE_RESERVE, m.str_LIBELLE, IFNULL(d.lg_LOT_ID, \'\'), d.int_PAF FROM t_retour_fournisseur_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID'
  + ` JOIN t_motif_retour m ON m.lg_MOTIF_RETOUR = d.lg_MOTIF_RETOUR WHERE d.lg_RETOUR_FRS_ID IN (${mesRetours()}) ORDER BY d.dt_CREATED, d.lg_RETOUR_FRS_DETAIL`);
const statut = () => q(`SELECT IFNULL(GROUP_CONCAT(str_STATUT), '') FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${mesRetours()})`);
const mvtReserve = () => rangs(`SELECT str_TYPE, int_QTE, int_STOCK_RAYON_AVANT, int_STOCK_RESERVE_AVANT, int_STOCK_RAYON_APRES, int_STOCK_RESERVE_APRES, str_ORIGINE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids}) AND dt_CREATED >= '${debut}' ORDER BY dt_CREATED`);
const mvtStock = () => rangs(`SELECT pkey, qteMvt, qteDebut, qteFinale, lg_FAMILLE_ID FROM HMvtProduit WHERE pkey IN (${mesLignes()}) ORDER BY createdAt, qteDebut DESC`);
function retirer() {
  const r = mesRetours(), d = mesLignes(), refs = rangs(`SELECT str_REF_RETOUR_FRS FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${r})`).map((x) => x[0]);
  q(`DELETE FROM HMvtProduit WHERE lg_FAMILLE_ID IN (${ids}) AND createdAt >= '${debut}';
    DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${ids}) AND dt_CREATED >= '${debut}';
    DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE entity_ref IN (${r}));
    DELETE FROM notification WHERE entity_ref IN (${r});
    DELETE FROM t_annulation_stock WHERE operation_id IN (${r});
    DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${r});
    DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${r});
    DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${r});`
    + (refs.length ? `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND (${refs.map((x) => `str_DESCRIPTION LIKE '%${x}%'`).join(' OR ')});` : ''));
}
const droits = ['P_VALIDER_RETOUR_FRS', 'P_ANNULER_RETOUR_FRS'].map((d) => privilegeEssai(q, exec, ENV_E2E.LOGIN, d));

(async () => {
  let b = null;
  const err = [];
  try {
    ok('Jeu d\'essai : BL clos, un produit reçu en 9 boîtes ou plus avec un lot, un second produit, motif « retrait de lots »', !!A && !!B && !!RETRAIT[0], JSON.stringify([REF, A, B, LOT, RETRAIT]));
    droits.forEach((d) => d.accorder());
    fixer(A, 5, 4); fixer(B, 3, 0);
    poserLot();
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { err.push('dialogue : ' + d.message()); d.dismiss().catch(() => {}); });
    const api = (m, u, c) => p.evaluate(async ([m, u, c]) => { const r = await fetch('../api/v1/' + u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c ? JSON.stringify(c) : undefined });
      const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { brut: r.status + ' ' + t.slice(0, 160) }; } }, [m, u, c]);
    const photo = (n) => p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/deux-volets-' + n + '.png' });
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const liste = async () => {
      await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Retour fournisseur');
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager').pop(); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
      await p.waitForTimeout(500);
    };
    await liste();

    /* 1. ouverture et choix du BL */
    let t = Date.now();
    await p.getByText('NOUVEAU RETOUR', { exact: true }).click();
    await V.attendre(p);
    t = Date.now() - t;
    ok('« NOUVEAU RETOUR » : fenêtre modale au-dessus de la liste, en moins de ' + DELAI_OUVERTURE + ' ms', t < DELAI_OUVERTURE
      && await p.evaluate(() => Ext.ComponentQuery.query('retourfournisseurfenetre')[0].modal && Ext.ComponentQuery.query('retourfrsmanager')[0].isVisible(true)), t + ' ms');
    t = Date.now();
    await V.choisirBl(p, REF);
    t = Date.now() - t;
    let e = await V.etat(p);
    const attendus = recus.map((r) => r.ligne).sort().join();
    ok('Produits du BL : tous présents, une fois chacun (= base)', e.produits.map((x) => x.id).sort().join() === attendus, e.produits.length + ' affichés, ' + recus.length + ' en base, ' + t + ' ms');
    const ecarts = recus.filter((r) => { const x = e.produits.find((y) => y.id === r.ligne); return !x || x.nom !== r.nom || x.detail !== `Reçu ${r.recue} · rayon ${rayon(r)}, réserve ${reserve(r)}`; });
    ok('Chaque produit : reçu, rayon et réserve = base', !ecarts.length, JSON.stringify(ecarts.slice(0, 2)));
    ok('Rien à valider : boutons inactifs', e.boutons.valider === 'inactif' && e.boutons.attente === 'inactif' && e.boutons.pharmaml === 'inactif', JSON.stringify(e.boutons));

    /* 2. saisie */
    await V.ajouter(p, A.cip);
    await p.waitForFunction(() => document.activeElement && document.activeElement.hasAttribute('data-q'));
    await p.keyboard.type('7');
    e = await V.etat(p);
    ok('7 à retourner, 5 au rayon, 4 en réserve : 5 du rayon, 2 de la réserve, maximum 9', e.lignes.length === 1 && e.lignes[0].quantite === '7' && e.lignes[0].rayon === '5' && e.lignes[0].reserve === '2' && e.lignes[0].max === '9', JSON.stringify(e.lignes));
    ok('Sans motif : la ligne le demande, validation inactive', /motif/.test(e.lignes[0].faute) && e.boutons.valider === 'inactif', e.lignes[0].faute);
    await p.fill(V.F + ' [data-q]', '10');
    e = await V.etat(p);
    ok('10 à retourner : refusé, avec la raison', !!e.lignes[0].faute && !/motif/.test(e.lignes[0].faute) && e.boutons.valider === 'inactif', e.lignes[0].faute);
    await p.fill(V.F + ' [data-q]', '6');
    await p.selectOption(V.F + ' [data-motif-tout]', RETRAIT[0]);
    await p.selectOption(V.F + ' [data-lot]', LOT[0]);
    await V.ajouter(p, B.cip);
    await p.waitForFunction(() => document.querySelectorAll('.rf-ligne').length === 2);
    await p.locator(V.F + ' [data-action="autre"]').first().click();
    await p.waitForFunction(() => document.querySelectorAll('.rf-ligne').length === 3);
    e = await V.etat(p);
    const autre = e.lignes[2];
    ok('Autre motif : 2e ligne du même produit, prise sur ce que la 1re laisse (rayon épuisé : réserve)', autre && autre.nom === A.nom && autre.rayon === '0' && autre.reserve === '1' && autre.max === '3', JSON.stringify(autre));
    await p.locator(V.F + ' [data-m]').nth(2).selectOption(AUTRE[0]);
    await p.fill(V.F + ' [data-commentaire]', NOTE);
    e = await V.etat(p);
    const boites = 6 + 1 + 1, valeur = 7 * A.paf + B.paf;
    ok('Pied : 3 lignes, 8 boîtes dont 2 de la réserve, valeur = quantités × PAF', e.total.replace(/\s/g, ' ').includes('3 lignes, ' + boites + ' boîtes') && /dont 2 de la réserve/.test(e.total)
      && Number(e.total.split('·')[1].replace(/\D/g, '')) === valeur && e.lignes.reduce((s, l) => s + l.valeur, 0) === valeur, e.total + ' attendu ' + valeur);
    ok('Tout est complet : validation, attente et PharmaML actifs', e.boutons.valider === 'actif' && e.boutons.attente === 'actif' && e.boutons.pharmaml === 'actif', JSON.stringify([e.boutons, e.lignes.map((l) => l.faute)]));
    const cadre = await p.evaluate(() => { const v = (s) => [...document.querySelectorAll(s)].map((x) => x.getBoundingClientRect()); const f = document.querySelector('.rf-fenetre').getBoundingClientRect();
      const hors = v('.rf-fenetre [data-pied] button, .rf-fenetre .rf-haut input, .rf-fenetre .rf-haut select').filter((r) => r.right > f.right || r.bottom > f.bottom || r.bottom > innerHeight || r.width < 20).length;
      const bas = [...document.querySelectorAll('.rf-fenetre .rf-liste')]; return { hors, largeur: bas.some((x) => x.scrollWidth > x.clientWidth + 1), hauteur: Math.min(...bas.map((x) => x.clientHeight)) }; });
    ok('1280 × 600 : boutons et champs dans la fenêtre, pas de défilement horizontal, listes utilisables', cadre.hors === 0 && !cadre.largeur && cadre.hauteur >= 250, JSON.stringify(cadre));
    await photo('1280x600');
    ok('Rien en base pendant la saisie', mesRetours() === "''");
    await p.keyboard.press('Escape');
    await p.waitForTimeout(300);
    e = await V.etat(p);
    ok('Échap : la question est posée dans la fenêtre', e && e.boutons.continuer === 'actif' && e.boutons.quitter === 'actif', JSON.stringify(e && e.boutons));
    await p.click(V.bouton('continuer'));
    ok('« Continuer la saisie » : rien n\'est perdu', (await V.etat(p)).lignes.map((l) => l.quantite).join() === '6,1,1');

    /* 3. mise en attente */
    const vu = (await V.etat(p)).lignes;
    const arme = await V.confirmer(p, 'attente');
    await V.fermee(p);
    const base = enBase();
    ok('Mise en attente confirmée dans le bouton ; retour « en attente » en base', /Confirmer/.test(arme) && statut() === 'is_Waiting', arme + ' ' + statut());
    const tri = (x) => x.map((y) => y.join('|')).sort().join(' / ');
    ok('Écran = base, ligne par ligne (quantité, réserve, motif, valeur)', tri(vu.map((l) => [l.nom, l.quantite, l.reserve, l.motif, l.valeur])) === tri(base.map((l) => [l[0], l[1], l[2], l[3], l[1] * l[5]])), tri(base));
    ok('Lot choisi enregistré sur sa ligne seulement', base.filter((l) => l[4] === LOT[0]).length === 1 && base.filter((l) => l[4]).length === 1);
    ok('Mise en attente : stock, réserve et mouvements intacts', rayon(A) === 5 && reserve(A) === 4 && rayon(B) === 3 && !mvtStock().length && !mvtReserve().length);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('retourfrsmanager').pop().getStore().isLoading());
    const id = q(`SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${mesRetours()})`);
    const crayon = await p.evaluate((i) => { const g = Ext.ComponentQuery.query('retourfrsmanager').pop(), s = g.getStore(), k = s.findExact('lg_RETOUR_FRS_ID', i); if (k < 0) { return false; }
      const n = [...g.getView().getNode(s.getAt(k)).querySelectorAll('img')].find((x) => /page_white_edit/.test(x.src) || x.classList.contains('act-modifier')); n.id = 'e2e-crayon'; return true; }, id);
    ok('La liste montre le retour sans être rechargée à la main', crayon);
    await p.click('#e2e-crayon');
    await V.attendre(p);
    e = await V.etat(p);
    ok('Rouvert : mêmes lignes, même état, « Refuser » et « Valider » proposés', tri(e.lignes.map((l) => [l.nom, l.quantite, l.reserve, l.motif])) === tri(vu.map((l) => [l.nom, l.quantite, l.reserve, l.motif])) && /attente/i.test(e.titre) && e.boutons.refuser === 'actif' && e.boutons.valider === 'actif', JSON.stringify([e.titre, e.boutons]));
    await photo('attente');

    /* deux postes : la version lue ici est depassee */
    const lu = await api('GET', 'retourfournisseur/saisie?id=' + id);
    const corps = (r, l) => ({ id, blId: BL, version: r.version, commentaire: NOTE, reponse: '', lignes: l || r.lignes });
    await api('POST', 'retourfournisseur/saisie', corps(lu.retour, lu.retour.lignes.map((l) => (l.quantite === 6 ? Object.assign({}, l, { quantite: 7, reserve: 2 }) : l))));
    const depasse = await api('POST', 'retourfournisseur/saisie', corps(lu.retour));
    ok('Modifié sur un autre poste : l\'ancienne version est refusée', depasse.success === false && /autre poste/.test(depasse.msg) && enBase().some((l) => l[1] === '7' && l[2] === '2'), depasse.msg);
    const frais = (await api('GET', 'retourfournisseur/saisie?id=' + id)).retour, avant = tri(enBase());
    const etranger = q(`SELECT lg_BON_LIVRAISON_DETAIL FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID <> '${BL}' LIMIT 1`);
    const essais = [['plus que reçu', { quantite: A.recue + 1, reserve: 0 }], ['plus que la réserve', { quantite: 7, reserve: 6 }], ['plus que le rayon', { quantite: 7, reserve: 0 }], ['réserve négative', { quantite: 3, reserve: -1 }],
      ['quantité nulle', { quantite: 0, reserve: 0 }], ['motif vide', { motif: '' }], ['produit d\'un autre BL', { ligneBlId: etranger }], ['lot d\'un autre BL', { lotId: 'ZZE2E' }]];
    for (const [nom, change] of essais) {
      const r = await api('POST', 'retourfournisseur/saisie', corps(frais, frais.lignes.map((l) => (l.quantite === 7 ? Object.assign({}, l, change) : Object.assign({}, l, { motif: AUTRE[0] })))));
      ok('Serveur, ' + nom + ' : refusé, aucune ligne changée', r.success === false && !!r.msg && tri(enBase()) === avant, r.msg || JSON.stringify(r));
    }
    /* second produit : 3 au rayon, BR recues ; le stock suffirait, pas la quantite recue (aucun autre retour) */
    fixer(B, B.recue + 5, 0);
    const trop = await api('POST', 'retourfournisseur/saisie', corps(frais, frais.lignes.map((l) => (l.ligneBlId === B.ligne ? Object.assign({}, l, { quantite: B.recue + 1 }) : l))));
    ok('Serveur, plus que reçu alors que le stock suffirait : refusé', trop.success === false && /reçue/.test(trop.msg) && tri(enBase()) === avant, trop.msg || JSON.stringify(trop));
    fixer(B, 3, 0);
    const vide = await api('POST', 'retourfournisseur/saisie', { blId: BL, lignes: [{ ligneBlId: A.ligne, quantite: 1, reserve: 0, motif: AUTRE[0] }, { ligneBlId: B.ligne, quantite: 99999, reserve: 0, motif: AUTRE[0] }] });
    ok('Nouveau retour dont une ligne est refusée : aucun retour créé', vide.success === false && statut() === 'is_Waiting', vide.msg);

    /* 4. validation par la fenetre rouverte (7 + 1 + 1 : 5 du rayon, 3 de la reserve) */
    await p.keyboard.press('Escape');
    await V.fermee(p);
    await p.evaluate(() => { Ext.ComponentQuery.query('retourfrsmanager').pop().onRechClick(); });
    await p.waitForTimeout(400);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('retourfrsmanager').pop().getStore().isLoading());
    await p.evaluate((i) => { const g = Ext.ComponentQuery.query('retourfrsmanager').pop(), s = g.getStore(); [...g.getView().getNode(s.getAt(s.findExact('lg_RETOUR_FRS_ID', i))).querySelectorAll('img')].find((x) => /page_white_edit/.test(x.src) || x.classList.contains('act-modifier')).id = 'e2e-crayon2'; }, id);
    await p.click('#e2e-crayon2');
    await V.attendre(p);
    const armeV = await V.confirmer(p, 'valider');
    await V.fermee(p).catch(async () => ok('La fenêtre se ferme après la validation', false, await V.message(p)));
    ok('Bouton armé : nombre de boîtes à sortir', /sortir 9 boîtes/.test(armeV), armeV);
    ok('Validé ; rayon 5 → 0, réserve 4 → 1, second produit 3 → 2', statut() === 'enable' && rayon(A) === 0 && reserve(A) === 1 && rayon(B) === 2, [statut(), rayon(A), reserve(A), rayon(B)].join());
    const ms = mvtStock(), mr = mvtReserve();
    ok('Un mouvement de stock par ligne : quantités et stocks enchaînés', ms.length === 3 && ms.reduce((s, m) => s + Number(m[1]), 0) === 9 && ms.every((m) => Number(m[2]) - Number(m[1]) === Number(m[3])), JSON.stringify(ms.map((m) => m.slice(1, 4))));
    ok('Sortie de réserve : 3 boîtes, origine « RETOUR_FRS », stocks enchaînés', mr.length && mr.reduce((s, m) => s + Number(m[1]), 0) === 3 && mr.every((m) => m[6] === 'RETOUR_FRS' && Number(m[3]) - Number(m[1]) === Number(m[5]) && Number(m[2]) + Number(m[1]) === Number(m[4])), JSON.stringify(mr));
    ok('Rayon + réserve : avant − retourné = après', 9 - 8 === rayon(A) + reserve(A));
    const lien = await p.evaluate(async (u) => (await fetch(u)).url, '../api/v1/editions/retour-fournisseur/' + id);
    let pdf = '';
    try { pdf = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', fichierEdition(lien), '-'], { encoding: 'utf8' }).replace(/\s+/g, ' '); } catch (x) { pdf = String(lien); }
    ok('PDF : la part de la réserve est écrite sur les deux lignes concernées', (pdf.match(/dont [12] de la/g) || []).sort().join() === 'dont 1 de la,dont 2 de la', pdf.slice(0, 700));
    ok('Lot choisi : baissé d\'au moins ses 7 boîtes, jamais négatif', lot() >= 0 && lot() <= 2, lot());

    /* 5. annulation */
    const motifA = q("SELECT * FROM t_motif_annulation_stock LIMIT 1").split('\t')[0];
    const an = await api('POST', 'annulation-stock/retour/' + id, { motifId: motifA, commentaire: NOTE });
    ok('Annulation : rayon 5, réserve 4, second produit 3 comme avant', an.success === true && rayon(A) === 5 && reserve(A) === 4 && rayon(B) === 3, JSON.stringify([an.msg || an, rayon(A), reserve(A), rayon(B)]));
    const re = await api('GET', 'retourfournisseur/saisie?id=' + id);
    ok('Retour annulé : lecture seule', re.retour && re.retour.modifiable === false, re.retour && re.retour.etat);
    ok('Aucune erreur JavaScript, aucune boîte du navigateur', !err.length, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    if (b) { await b.close(); }
    retirer();
    droits.forEach((d) => d.remettre());
    q(`DELETE FROM t_lot WHERE lg_LOT_ID = '${LOT[0]}'; DELETE FROM t_type_stock_famille WHERE str_DESCRIPTION = '${NOTE}';`);
    FS0.forEach((r) => q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${r[1]}, int_NUMBER = ${r[2]} WHERE lg_FAMILLE_STOCK_ID = '${r[0]}'`));
    TS0.forEach((r) => q(`UPDATE t_type_stock_famille SET int_NUMBER = ${r[1]} WHERE lg_TYPE_STOCK_FAMILLE_ID = '${r[0]}'`));
    LOTS0.forEach((r) => q(`UPDATE t_lot SET current_stock = ${r[1]}, str_STATUT = ${r[2] === 'NULL' ? 'NULL' : "'" + r[2] + "'"} WHERE lg_LOT_ID = '${r[0]}'`));
    ok('Jeu d\'essai retiré, stocks et lots remis', mesRetours() === "''" && rangs(`SELECT lg_FAMILLE_STOCK_ID, int_NUMBER_AVAILABLE, int_NUMBER FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids})`).join('|') === FS0.join('|'));
  }
  const ko = res.filter((c) => !c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
