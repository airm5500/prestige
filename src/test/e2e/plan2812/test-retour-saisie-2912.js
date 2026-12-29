/* RETOUR FOURNISSEUR : SAISIE DANS LA FENETRE (29/12, remarques sur la premiere version).
 *  1. Un motif par ligne, aucun motif general ; le produit suivant reprend le dernier motif choisi, modifiable.
 *  2. « Changer de BL » est un vrai bouton.
 *  3. Tout au clavier : BL, produit, quantite, motif, produit suivant ; fleches dans la liste.
 *  4. Aucun champ grise dans une ligne : sans reserve ni lot, l'information est ecrite ; rayon et reserve se saisissent.
 *  5. Coherence : rayon + reserve = quantite, ou une faute est signalee (2 000 tirages, graine fixe).
 *  6. Rapprochement : ecran = base, ligne par ligne, apres la mise en attente. Jeu d'essai retire.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const privilegeEssai = require('../support/privilege-essai');
const { connexion, ouvrirMenu } = require('../outils/vues');
const V = require('../support/fenetre-retour');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 420) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = q;
const rangs = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const NOTE = 'E2E-SAISIE-RETOUR';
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
const LOT = ['E2E-SR-LOT', 'E2ESRLOT1'];
const poserLot = () => q(`DELETE FROM t_lot WHERE lg_LOT_ID = '${LOT[0]}'; INSERT INTO t_lot (lg_LOT_ID, lg_USER_ID, lg_FAMILLE_ID, int_NUM_LOT, int_NUMBER, int_NUMBER_GRATUIT, str_STATUT, dt_CREATED, dt_UPDATED, dt_PEREMPTION, int_QTY_VENDUE, current_stock, str_REF_LIVRAISON, lg_GROSSISTE_ID)
  SELECT '${LOT[0]}', lg_USER_ID, '${A.id}', '${LOT[1]}', 9, 0, 'enable', NOW(), NOW(), CURDATE() + INTERVAL 1 YEAR, 0, 9, '${REF}', NULL FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const MOTIFS = rangs("SELECT lg_MOTIF_RETOUR, str_LIBELLE FROM t_motif_retour WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE");
const RETRAIT = MOTIFS.find((m) => /retrait.*lot/i.test(m[1])) || [], AUTRE = MOTIFS.find((m) => m !== RETRAIT);
const rayon = (x) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable' LIMIT 1`));
const reserve = (x) => Number(q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '2'`));
function fixer(x, r, v) {
  q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${r}, int_NUMBER = ${r} WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable';
    UPDATE t_type_stock_famille SET int_NUMBER = ${r} WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '1';
    INSERT IGNORE INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, str_STATUT, int_NUMBER, dt_CREATED)
      SELECT CONCAT('E2ESR-', '${x.id}'), '${x.id}', '2', '1', 'E2E', '${NOTE}', 'enable', 0, NOW() FROM DUAL WHERE NOT EXISTS (SELECT 1 FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${x.id}' AND lg_EMPLACEMENT_ID = '1' AND lg_TYPE_STOCK_ID = '2');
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
  q(`    DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE entity_ref IN (${r}));
    DELETE FROM notification WHERE entity_ref IN (${r});
    DELETE FROM t_annulation_stock WHERE operation_id IN (${r});
    DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${r});
    DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${r});
    DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${r});`
    + (refs.length ? `DELETE FROM t_event_log WHERE dt_CREATED >= '${debut}' AND (${refs.map((x) => `str_DESCRIPTION LIKE '%${x}%'`).join(' OR ')});` : ''));
}
const droits = ['P_VALIDER_RETOUR_FRS'].map((d) => privilegeEssai(q, exec, ENV_E2E.LOGIN, d));

(async () => {
  let b = null;
  const err = [];
  try {
    ok('Jeu d\'essai : BL clos, deux produits', !!A && !!B && MOTIFS.length > 1, JSON.stringify([REF, A, B]));
    droits.forEach((d) => d.accorder());
    fixer(A, 5, 4); fixer(B, 3, 0);
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.setDefaultTimeout(15000);
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { err.push('dialogue : ' + d.message()); d.dismiss().catch(() => {}); });
    const photo = (n) => p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/saisie-retour-' + n + '.png' });
    const actif = (a) => p.waitForFunction((x) => document.activeElement && document.activeElement.hasAttribute(x), a, { timeout: 8000 }).then(() => true).catch(() => false);
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Retour fournisseur');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager').pop(); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await V.nouveau(p);
    ok('À l\'ouverture : seul le BL est demandé', (await p.locator(V.F + ' .rf-haut input, ' + V.F + ' .rf-haut select').count()) === 1);
    await p.waitForTimeout(600); // ExtJS place son propre curseur apres l'ouverture
    ok('À l\'ouverture : le curseur est dans le champ du BL', await p.evaluate(() => document.activeElement.hasAttribute('data-bl')), await p.evaluate(() => document.activeElement.outerHTML.slice(0, 140)));

    /* au clavier, de bout en bout */
    await p.keyboard.type(REF);
    await p.keyboard.press('Enter');
    ok('BL tapé puis Entrée : le curseur attend le produit', await actif('data-recherche'));
    ok('Aucun motif général', !(await p.locator(V.F + ' .rf-haut select').count()));
    const taille = await p.locator(V.bouton('changerBl')).boundingBox();
    ok('« Changer de BL » : bouton d\'au moins 30 px de haut et 100 de large', taille.height >= 30 && taille.width >= 100, JSON.stringify(taille));
    await p.keyboard.press('ArrowDown');
    ok('Flèche bas : le premier produit de la liste', await p.evaluate(() => document.activeElement === document.querySelector('.rf-produit:not(:disabled)')));
    await p.keyboard.press('ArrowUp');
    ok('Flèche haut : retour à la recherche', await actif('data-recherche'));
    await p.keyboard.type(A.cip);
    await p.keyboard.press('Enter');
    ok('Produit trouvé, Entrée : le curseur est dans la quantité', await actif('data-q'));
    await p.keyboard.type('7');
    let e = await V.etat(p);
    const entoure = await p.evaluate(() => { const c = (s) => getComputedStyle(document.querySelector('.rf-ligne ' + s)).borderColor; return [c('[data-q]'), c('[data-m]')]; });
    ok('Motif manquant : c\'est le motif qui est entouré, pas la quantité', entoure[1] === 'rgb(166, 27, 27)' && entoure[0] !== entoure[1], entoure.join(' / '));
    await p.keyboard.press('Enter');
    ok('Entrée sur la quantité : le curseur passe au motif manquant', await actif('data-m'));
    await p.selectOption(V.F + ' [data-m]', RETRAIT[0]);
    await p.keyboard.press('Enter');
    ok('Entrée sur le motif : produit suivant, recherche vidée', await actif('data-recherche') && (await p.inputValue(V.F + ' [data-recherche]')) === '' && (await V.etat(p)).produits.length === recus.length);
    await p.keyboard.type(B.cip);
    await p.keyboard.press('Enter');
    await actif('data-q');
    e = await V.etat(p);
    ok('Le produit suivant reprend le dernier motif choisi', e.lignes.length === 2 && e.lignes[1].motif === RETRAIT[1], JSON.stringify(e.lignes.map((l) => l.motif)));
    await p.keyboard.press('Enter');
    ok('Motif déjà là : Entrée passe droit au produit suivant', await actif('data-recherche'));
    await p.locator(V.F + ' [data-m]').nth(1).selectOption(AUTRE[0]);
    e = await V.etat(p);
    ok('Changer le motif d\'une ligne ne touche pas l\'autre', e.lignes[0].motif === RETRAIT[1] && e.lignes[1].motif === AUTRE[1], JSON.stringify(e.lignes.map((l) => l.motif)));

    /* zones grisees */
    const gris = await p.evaluate(() => [...document.querySelectorAll('.rf-ligne input, .rf-ligne select, .rf-ligne output')].filter((x) => x.disabled || x.readOnly || x.tagName === 'OUTPUT').map((x) => x.outerHTML.slice(0, 80)));
    ok('Aucun champ grisé dans les lignes', !gris.length, gris.join(' '));
    const lb = p.locator(V.F + ' .rf-ligne').nth(1), sansLot = !B.lots;
    ok('Produit sans réserve : pas de champ, « Du rayon » est écrit', !(await lb.locator('[data-r], [data-rayon]').count()) && /Du rayon/.test(await lb.textContent()));
    ok('Lot : liste seulement si le BL en porte un', (await lb.locator('[data-lot]').count()) === (sansLot ? 0 : 1) && (!sansLot || /Aucun lot saisi sur ce BL/.test(await lb.textContent())), B.lots);
    const la = p.locator(V.F + ' .rf-ligne').first();
    await la.locator('[data-rayon]').fill('4');
    e = await V.etat(p);
    ok('Rayon saisi à 4 sur 7 : la réserve passe à 3', e.lignes[0].rayon === '4' && e.lignes[0].reserve === '3' && !e.lignes[0].faute, JSON.stringify(e.lignes[0]));
    await la.locator('[data-r]').fill('2');
    e = await V.etat(p);
    ok('Réserve saisie à 2 : le rayon passe à 5', e.lignes[0].rayon === '5' && e.lignes[0].reserve === '2' && !e.lignes[0].faute);
    await la.locator('[data-rayon]').fill('8');
    e = await V.etat(p);
    ok('Rayon supérieur à la quantité : faute, rien à valider', !!e.lignes[0].faute && e.boutons.valider === 'inactif', e.lignes[0].faute);
    await la.locator('[data-m]').selectOption(AUTRE[0]);
    e = await V.etat(p);
    ok('Rayon fautif puis motif changé : la valeur tapée reste, jamais de réserve négative', e.lignes[0].rayon === '8' && Number(e.lignes[0].reserve) >= 0 && !!e.lignes[0].faute, JSON.stringify([e.lignes[0].rayon, e.lignes[0].reserve]));
    await la.locator('[data-r]').fill('2a');
    await la.locator('[data-m]').selectOption(RETRAIT[0]);
    e = await V.etat(p);
    ok('Réserve illisible puis motif changé : la valeur tapée reste', e.lignes[0].reserve === '2a' && !!e.lignes[0].faute, e.lignes[0].reserve);
    await la.locator('[data-rayon]').fill('abc');
    await lb.locator('[data-q]').fill('1');
    e = await V.etat(p);
    ok('Rayon illisible puis quantité d\'une autre ligne : le texte fautif reste visible', e.lignes[0].rayon === 'abc' && !!e.lignes[0].faute, JSON.stringify([e.lignes[0].rayon, e.lignes[0].faute]));
    await la.locator('[data-rayon]').fill('3');
    const cadre = await p.evaluate(() => { const f = document.querySelector('.rf-fenetre').getBoundingClientRect(), bas = [...document.querySelectorAll('.rf-fenetre .rf-liste')];
      const c = [...document.querySelectorAll('.rf-ligne input, .rf-ligne select, .rf-ligne button, .rf-haut input, .rf-haut button, [data-pied] button')].map((x) => x.getBoundingClientRect());
      return { hors: c.filter((r) => r.right > f.right || r.width < 20).length, large: bas.some((x) => x.scrollWidth > x.clientWidth + 1), haut: Math.min(...bas.map((x) => x.clientHeight)) }; });
    ok('1280 × 600 : rien ne déborde, listes utilisables', !cadre.hors && !cadre.large && cadre.haut >= 250, JSON.stringify(cadre));
    const gauche = await p.evaluate(() => [...document.querySelectorAll('.rf-ligne [data-m]')].map((x) => Math.round(x.getBoundingClientRect().left)));
    ok('Les motifs sont alignés d\'une ligne à l\'autre, avec ou sans réserve', gauche.length === 2 && Math.abs(gauche[0] - gauche[1]) <= 1, gauche.join());
    await photo('1280x600');

    /* coherence, sur les regles de la fenetre elle-meme */
    const hasard = await p.evaluate(() => {
      const w = Ext.ComponentQuery.query('retourfournisseurfenetre')[0], l = w.lignes[0], x = w.parLigneBl[l.ligneBlId], garde = [x.rayon, x.reserve, x.recue, l.quantite, l.reserve];
      let g = 291226; const n = (m) => { g = (g * 1103515245 + 12345) % 2147483648; return Math.floor(g / 65536) % (m + 1); };
      const saisir = (s, v) => { const c = document.querySelector('.rf-ligne ' + s); c.focus(); c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); };
      const lire = (s) => Number(document.querySelector('.rf-ligne ' + s).value), ko = []; let bons = 0;
      for (let i = 0; i < 2000; i++) {
        x.rayon = n(12); x.reserve = 1 + n(8); x.recue = 1 + n(15);
        saisir('[data-q]', String(n(16)));
        const geste = n(2); if (geste) { saisir(geste === 1 ? '[data-rayon]' : '[data-r]', String(n(12))); }
        const Q = lire('[data-q]'), R = lire('[data-rayon]'), V = lire('[data-r]'), faute = document.querySelector('.rf-ligne [data-faute]').textContent;
        const juste = Q > 0 && Q <= x.recue - x.deja && R + V === Q && R <= x.rayon && V <= x.reserve;
        if (juste) { bons++; }
        if (juste !== !faute || (!faute && l.quantite - l.reserve !== R)) { ko.push([x.rayon, x.reserve, x.recue, Q, R, V, faute].join()); }
      }
      [x.rayon, x.reserve, x.recue] = garde; saisir('[data-q]', String(garde[3])); saisir('[data-r]', String(garde[4]));
      return { ko: ko.length, exemple: ko[0], bons };
    });
    ok('2 000 tirages : saisie acceptée si et seulement si rayon + réserve = quantité, dans les limites', !hasard.ko && hasard.bons > 200, JSON.stringify(hasard));

    /* rapprochement */
    await p.fill(V.F + ' [data-commentaire]', NOTE);
    const vu = (await V.etat(p)).lignes.map((l) => [l.nom, l.quantite, l.reserve, l.motif].join('|')).sort().join(' / ');
    await V.confirmer(p, 'attente');
    await V.fermee(p);
    const base = enBase().map((l) => l.slice(0, 4).join('|')).sort().join(' / ');
    ok('Écran = base : 7 dont 4 de la réserve, 1 du rayon, chacun son motif', vu === base && /\|7\|4\|/.test(base), vu + ' ; ' + base);
    ok('Stock intact, aucun mouvement', rayon(A) === 5 && reserve(A) === 4 && rayon(B) === 3 && !mvtStock().length && !mvtReserve().length);
    /* lot enregistre puis mis hors service : il reste visible et peut etre retire */
    const id = q(`SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${mesRetours()})`);
    poserLot();
    q(`UPDATE t_lot SET str_STATUT = 'delete' WHERE lg_LOT_ID = '${LOT[0]}'; UPDATE t_retour_fournisseur_detail SET lg_LOT_ID = '${LOT[0]}', num_lot = '${LOT[1]}' WHERE lg_RETOUR_FRS_ID = '${id}' AND lg_FAMILLE_ID = '${A.id}'`);
    await V.ouvrir(p, id);
    e = await V.etat(p);
    const l7 = e.lignes.findIndex((l) => l.quantite === '7');
    ok('Lot enregistré puis hors service : affiché sur sa ligne', (e.lignes[l7].lot || '').includes(LOT[1]), e.lignes[l7].texte);
    const choix = p.locator(V.F + ' .rf-ligne').nth(l7).locator('[data-lot]');
    if (await choix.count()) { await choix.selectOption(''); await V.confirmer(p, 'enregistrer'); await V.fermee(p); }
    ok('Il se retire : plus aucun lot en base', enBase().every((l) => !l[4]), JSON.stringify(enBase()));
    ok('Aucune erreur JavaScript', !err.length, err.join(' | '));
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
